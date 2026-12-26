// RD-3999 solver input isolation and checkpoint recovery.
// The caller supplies fresh authorization. Every operation reloads the pinned policy.
// A released solution is feasible only; this module makes no optimality claim.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import { isProxy } from "node:util/types";
import { CHECKPOINT_LIMIT, sha256, encodeSolverCheckpoint } from "./checkpoint.mjs";

export { encodeSolverCheckpoint };

export const SOLVER_RECOVERY_WASM_PIN = Object.freeze({
  bytes: 695,
  sha256: "bbc0fd4404599c4b2b307864abc13b06fe5982416e53415f31e2fd69721e4ee0",
  imports: 0,
});
const PINS = Object.freeze({
  "src/solver_recovery.fungi": "cbc024495758555456d75b21ddb01712459fc2aa56430a0910fa6580e29ce4ba",
  "wasm/solver_recovery.wat": "d43ba8389d324eed985a5762976c1c4732d4bb08a5edc6479912be601a861b15",
  "wasm/solver_recovery.wasm": SOLVER_RECOVERY_WASM_PIN.sha256,
});

export const SOLVER_ORIGIN = Object.freeze({ UNKNOWN: 0, PROBLEM: 1, CHECKPOINT: 2, ARCHIVE: 3 });
export const WORKER_STATE = Object.freeze({ UNKNOWN: 0, RUNNING: 1, COMPLETED: 2, INTERRUPTED: 3 });

const integer = (v, lo, hi) => typeof v === "number" && Number.isInteger(v) && !Object.is(v, -0) && v >= lo && v <= hi;
const k3 = v => v === 1 || v === 0 || v === -1;

function result(verdict, reason, data = {}) {
  const v = k3(verdict) ? verdict : -1;
  return Object.freeze({ verdict: v, exit: v === 1 ? 1 : -1, reason, ...(v === 1 ? data : {}) });
}

function loadPolicy() {
  const captured = Object.create(null);
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (sha256(bytes) !== pin) throw new Error("solver recovery artifact pin mismatch");
    captured[name] = bytes;
  }
  const wasm = captured["wasm/solver_recovery.wasm"];
  if (wasm.length !== SOLVER_RECOVERY_WASM_PIN.bytes) throw new Error("solver recovery artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("solver recovery WASM imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

function record(value, required, optional = []) {
  if (value === undefined) return { state: 0 };
  if (value === null || typeof value !== "object" || isProxy(value) || Array.isArray(value)) return { state: -1 };
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return { state: -1 };
  const out = Object.create(null);
  let state = 1;
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string" || (!required.includes(key) && !optional.includes(key))) return { state: -1 };
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !("value" in d) || !d.enumerable) return { state: -1 };
    out[key] = d.value;
  }
  for (const key of required) if (!Object.hasOwn(out, key) || out[key] === undefined) state = 0;
  return { state, value: out };
}

function list(value, min, max) {
  if (!Array.isArray(value) || isProxy(value) || Object.getPrototypeOf(value) !== Array.prototype) return undefined;
  const length = Object.getOwnPropertyDescriptor(value, "length").value;
  if (length < min || length > max || Reflect.ownKeys(value).length !== length + 1) return undefined;
  const out = [];
  for (let i = 0; i < length; i++) {
    const d = Object.getOwnPropertyDescriptor(value, String(i));
    if (!d || !("value" in d) || !d.enumerable) return undefined;
    out.push(d.value);
  }
  return out;
}

function captureProblem(input) {
  const r = record(input, ["costs", "requiredCount"]);
  if (r.state !== 1) return { state: r.state };
  const costs = list(r.value.costs, 1, 64);
  if (!costs || !costs.every(c => integer(c, 0, 1000000)) || !integer(r.value.requiredCount, 1, costs.length)) return { state: -1 };
  return { state: 1, value: Object.freeze({ costs: Object.freeze(costs), requiredCount: r.value.requiredCount }) };
}

function verifySolution(problem, input) {
  const solution = list(input, problem.requiredCount, problem.requiredCount);
  if (!solution) return undefined;
  let cost = 0;
  for (let i = 0; i < solution.length; i++) {
    const index = solution[i];
    if (!integer(index, 0, problem.costs.length - 1)) return undefined;
    for (let j = 0; j < i; j++) if (solution[j] === index) return undefined;
    cost += problem.costs[index];
  }
  return { solution: Object.freeze(solution), cost };
}

function authorization(authorize, action) {
  try {
    const value = authorize(action);
    if (value === undefined) return 0;
    return k3(value) ? value : -1;
  } catch {
    return 0;
  }
}

function decide(policy, verdict, reason, data = {}) {
  const v = policy.srEvidenceK3(integer(verdict, -2147483648, 2147483647) ? verdict : -2);
  if (policy.srExitK3(v) !== 1) return result(v === 1 ? -1 : v, v === 0 ? reason + "-unknown" : reason);
  return result(1, reason, data);
}

function decodeCheckpoint(bytes) {
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  const parts = text.split("\n");
  if (parts.length !== 4 || parts[0] !== "GALERINA-SOLVER-CHECKPOINT-1" || parts[3] !== "") return undefined;
  if (parts[2] !== "END " + sha256(parts[1])) return undefined;
  const value = JSON.parse(parts[1]);
  const r = record(value, ["runId", "problemHash", "sequence", "solution", "objective"]);
  if (r.state !== 1) return undefined;
  if (typeof r.value.runId !== "string" || typeof r.value.problemHash !== "string") return undefined;
  if (!integer(r.value.sequence, 1, 2147483647) || !integer(r.value.objective, 0, 2147483647)) return undefined;
  if (!encodeSolverCheckpoint(r.value).equals(bytes)) return undefined;
  return r.value;
}

/**
 * Create a bounded solver session.
 * Origins are provenance labels supplied by the trusted caller.
 * The optional clock is a trusted monotonic millisecond clock.
 */
export function createSolverSession(options) {
  try {
    const r = record(options, ["problem", "deadlineMs", "authorize"], ["clock"]);
    if (r.state !== 1) return result(r.state, "invalid-session");
    const o = r.value;
    const captured = captureProblem(o.problem);
    if (captured.state !== 1) return result(captured.state, "invalid-problem");
    if (!integer(o.deadlineMs, 1, 2147483647)) return result(-1, "invalid-deadline");
    if (typeof o.authorize !== "function" || isProxy(o.authorize)) return result(-1, "invalid-authorizer");
    if (o.clock !== undefined && (typeof o.clock !== "function" || isProxy(o.clock))) return result(-1, "invalid-clock");

    const problem = captured.value;
    const deadline = o.deadlineMs;
    const authorize = o.authorize;
    const originTime = performance.now();
    const clock = o.clock ?? (() => Math.floor(performance.now() - originTime));
    const runId = randomUUID();
    const problemHash = sha256("galerina.solver-recovery.problem.v1:" + JSON.stringify(problem));
    let incumbent;
    let closed = false;
    let terminalState = WORKER_STATE.UNKNOWN;
    let busy = false;
    let lastTime = 0;
    let clockInvalid = false;

    const now = () => {
      const t = clock();
      if (!integer(t, 0, 2147483647) || t < lastTime) {
        clockInvalid = true;
        throw new Error("invalid monotonic clock");
      }
      if (clockInvalid) throw new Error("invalid monotonic clock");
      lastTime = t;
      return t;
    };

    const initial = loadPolicy();
    const start = decide(initial, initial.srSolverInputK3(SOLVER_ORIGIN.PROBLEM, 1, authorization(authorize, "start")), "start");
    if (start.exit !== 1) return start;
    now();

    const run = (action, body) => {
      if (busy) return result(-1, "reentrant-operation");
      busy = true;
      try {
        const policy = loadPolicy();
        const auth = authorization(authorize, action);
        return body(policy, auth);
      } catch {
        return result(0, "operation-unresolved");
      } finally {
        busy = false;
      }
    };

    const identity = Object.freeze({ runId, problemHash, deadlineMs: deadline });

    const session = {
      identity,

      solverInput(origins = [SOLVER_ORIGIN.PROBLEM]) {
        return run("solver-input", (policy, auth) => {
          const entries = list(origins, 1, 8);
          if (!entries) return result(-1, "invalid-solver-input");
          const time = now();
          const open = !closed && time < deadline ? 1 : -1;
          let verdict = 1;
          let resume = false;
          for (const entry of entries) {
            let origin = integer(entry, -2147483648, 2147483647) ? entry : -2;
            let v = policy.srSolverInputK3(origin, open, auth);
            if (origin === SOLVER_ORIGIN.CHECKPOINT) {
              resume = true;
              if (!incumbent) v = policy.srAndK3(v, 0);
            }
            verdict = policy.srAndK3(verdict, v);
          }
          const data = { problem, identity };
          if (resume && incumbent) data.checkpoint = incumbent;
          return decide(policy, verdict, "solver-input", data);
        });
      },

      acceptCheckpoint(input) {
        return run("checkpoint", (policy, auth) => {
          const writtenAt = now();
          if (input === undefined) return decide(policy, policy.srAndK3(auth, 0), "checkpoint-missing");
          if (!Buffer.isBuffer(input) || isProxy(input) || input.length > CHECKPOINT_LIMIT) {
            return decide(policy, -1, "checkpoint-invalid");
          }
          const bytes = Buffer.from(input);
          let checkpoint;
          try { checkpoint = decodeCheckpoint(bytes); } catch { checkpoint = undefined; }
          const complete = checkpoint ? 1 : -1;
          let binding = 0, independent = 0, feasible = 0, objective = 0, progress = 0;
          let verified;
          if (checkpoint) {
            binding = checkpoint.runId === runId && checkpoint.problemHash === problemHash ? 1 : -1;
            verified = verifySolution(problem, checkpoint.solution);
            independent = 1;
            feasible = verified ? 1 : -1;
            objective = verified ? (verified.cost === checkpoint.objective ? 1 : -1) : 0;
            progress = verified
              ? policy.srProgressK3(incumbent ? incumbent.sequence : 0, checkpoint.sequence,
                  incumbent ? incumbent.objective : 2147483647, verified.cost)
              : 0;
          }
          const verifiedAt = now();
          // Authorization is checked again immediately before the incumbent can change.
          const freshAuth = policy.srAndK3(auth, authorization(authorize, "checkpoint-commit"));
          const admittedAt = now();
          const timing = policy.srTimeK3(writtenAt, verifiedAt, admittedAt, deadline);
          const verdict = policy.srCheckpointK3(freshAuth, closed ? -1 : 1, complete, binding,
            independent, feasible, objective, timing, progress);
          if (policy.srExitK3(verdict) !== 1) return decide(policy, verdict, "checkpoint-refused");
          incumbent = Object.freeze({
            runId, problemHash,
            sequence: checkpoint.sequence,
            solution: verified.solution,
            objective: verified.cost,
            verifiedAt,
            admittedAt,
            sha256: sha256(bytes),
            claim: "feasible",
          });
          return decide(policy, verdict, "checkpoint-admitted", { checkpoint: incumbent });
        });
      },

      // Only the trusted supervisor calls this, after observing that the worker stopped.
      close(workerState, workerStopped) {
        return run("close", (policy, auth) => {
          if (closed) return result(-1, "already-closed");
          const state = integer(workerState, -2147483648, 2147483647) ? workerState : -2;
          const stopped = integer(workerStopped, -2147483648, 2147483647) ? workerStopped : -2;
          const verdict = policy.srAndK3(auth, policy.srAndK3(policy.srStoppedK3(state), policy.srEvidenceK3(stopped)));
          if (policy.srExitK3(verdict) !== 1) return decide(policy, verdict, "close-refused");
          closed = true;
          terminalState = state;
          return decide(policy, verdict, "closed");
        });
      },

      recover() {
        return run("recover", (policy, auth) => {
          const verdict = policy.srRecoverK3(auth, terminalState, closed ? 1 : 0, incumbent ? 1 : 0);
          return decide(policy, verdict, "recovery", incumbent ? { checkpoint: incumbent, workerState: terminalState } : {});
        });
      },

      diagnoseArchive(loadArchive) {
        return run("archive-diagnosis", (policy, auth) => {
          const verdict = policy.srDiagnosisK3(SOLVER_ORIGIN.ARCHIVE, closed ? 1 : -1, closed ? 1 : 0, auth);
          if (policy.srExitK3(verdict) !== 1) return decide(policy, verdict, "archive-refused");
          if (typeof loadArchive !== "function" || isProxy(loadArchive)) return result(-1, "invalid-archive-loader");
          const archived = verifySolution(problem, loadArchive());
          if (!archived) return result(-1, "invalid-archive");
          const fresh = policy.srDiagnosisK3(SOLVER_ORIGIN.ARCHIVE, closed ? 1 : -1, closed ? 1 : 0,
            authorization(authorize, "archive-diagnosis-release"));
          return decide(policy, fresh, "archive-diagnosis", {
            diagnosticOnly: true,
            archivedObjective: archived.cost,
            ...(incumbent ? { solverObjective: incumbent.objective, difference: incumbent.objective - archived.cost } : {}),
          });
        });
      },
    };
    return result(1, "session-created", { session: Object.freeze(session) });
  } catch {
    return result(0, "session-unresolved");
  }
}

function readCheckpointFile(file) {
  let st;
  try { st = fs.lstatSync(file); }
  catch (error) { if (error.code === "ENOENT") return undefined; throw error; }
  if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1 || st.size > CHECKPOINT_LIMIT) throw new Error("unsafe checkpoint file");
  const bytes = fs.readFileSync(file);
  if (bytes.length > CHECKPOINT_LIMIT) throw new Error("checkpoint file too large");
  return bytes;
}

function workerEnvironment() {
  const env = {};
  for (const key of ["SystemRoot", "SYSTEMROOT", "WINDIR", "PATH", "Path", "TEMP", "TMP", "TMPDIR"]) {
    if (typeof process.env[key] === "string") env[key] = process.env[key];
  }
  return env;
}

/**
 * Run a trusted worker module in a separate process.
 * The worker receives only the current problem and run identity.
 * It writes checkpoint files and notifies the supervisor through IPC.
 */
export async function runSolverProcess(options) {
  let directory;
  let child;
  let outcome = result(0, "process-unresolved");
  try {
    const r = record(options, ["problem", "deadlineMs", "authorize"], ["workerPath", "signal", "clock"]);
    if (r.state !== 1) return result(r.state, "invalid-process-options");
    const o = r.value;
    if (o.signal !== undefined && !(o.signal instanceof AbortSignal)) return result(-1, "invalid-signal");
    if (o.workerPath !== undefined && (typeof o.workerPath !== "string" || !path.isAbsolute(o.workerPath))) {
      return result(-1, "invalid-worker-path");
    }
    const workerPath = o.workerPath ?? fileURLToPath(new URL("./worker.mjs", import.meta.url));
    const created = createSolverSession({
      problem: o.problem, deadlineMs: o.deadlineMs, authorize: o.authorize,
      ...(o.clock !== undefined ? { clock: o.clock } : {}),
    });
    if (created.exit !== 1) return created;
    const session = created.session;
    const input = session.solverInput();
    if (input.exit !== 1) return input;
    if (o.signal?.aborted) return result(0, "cancelled-before-start");

    directory = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-solver-recovery-"));
    const checkpointFile = path.join(directory, "checkpoint.frame");
    const observations = [];
    let lastDigest;

    const inspect = () => {
      try {
        const bytes = readCheckpointFile(checkpointFile);
        if (bytes === undefined) return;
        const digest = sha256(bytes);
        if (digest === lastDigest) return;
        lastDigest = digest;
        const accepted = session.acceptCheckpoint(bytes);
        if (observations.length < 256) observations.push(Object.freeze({ verdict: accepted.verdict, reason: accepted.reason }));
      } catch {
        if (observations.length < 256) observations.push(Object.freeze({ verdict: 0, reason: "checkpoint-read-unresolved" }));
      }
    };

    const ended = await new Promise(resolve => {
      let interrupted = false;
      let settled = false;
      let timer;
      let killTimer;
      const stop = () => {
        interrupted = true;
        if (child && child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      };
      const finish = (code, signal, spawned = true) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearTimeout(killTimer);
        o.signal?.removeEventListener("abort", stop);
        resolve({ code, signal, interrupted, spawned });
      };
      try {
        child = fork(workerPath, [], {
          cwd: directory,
          env: workerEnvironment(),
          execArgv: [],
          stdio: ["ignore", "ignore", "ignore", "ipc"],
          windowsHide: true,
          serialization: "json",
        });
      } catch {
        finish(null, null, false);
        return;
      }
      child.on("message", message => {
        if (!message || typeof message !== "object" || message.type !== "checkpoint") {
          stop();
          return;
        }
        inspect();
        if (child.connected) child.send({ type: "ack" }, () => {});
      });
      child.on("error", () => {
        interrupted = true;
        if (child.pid === undefined) finish(null, null, false);
      });
      child.on("close", (code, signal) => finish(code, signal));
      timer = setTimeout(stop, o.deadlineMs);
      o.signal?.addEventListener("abort", stop, { once: true });
      if (o.signal?.aborted) stop();
      else {
        child.send({ type: "start", ...input.identity, problem: input.problem, checkpointFile }, error => {
          if (error) stop();
        });
      }
      // A worker that cannot be stopped must not release a result.
      killTimer = setTimeout(() => {
        if (!settled) {
          stop();
          finish(null, null, false);
        }
      }, Math.min(2147483647, o.deadlineMs + 5000));
    });

    if (!ended.spawned) {
      outcome = result(0, "worker-stop-unconfirmed");
    } else {
      inspect();
      const state = !ended.interrupted && ended.code === 0 && ended.signal === null
        ? WORKER_STATE.COMPLETED : WORKER_STATE.INTERRUPTED;
      const closed = session.close(state, 1);
      if (closed.exit !== 1) outcome = closed;
      else {
        const recovered = session.recover();
        outcome = recovered.exit === 1
          ? result(1, "process-recovered", {
              checkpoint: recovered.checkpoint,
              workerState: state,
              observations: Object.freeze(observations),
              diagnoseArchive: session.diagnoseArchive,
            })
          : Object.freeze({ ...recovered, workerState: state, observations: Object.freeze(observations) });
      }
    }
  } catch {
    outcome = result(0, "process-unresolved");
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) {
      try { child.kill("SIGKILL"); } catch { outcome = result(0, "worker-stop-unconfirmed"); }
    }
    if (directory !== undefined) {
      try {
        fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      } catch {
        outcome = result(0, "cleanup-unresolved");
      }
    }
  }
  return outcome;
}
