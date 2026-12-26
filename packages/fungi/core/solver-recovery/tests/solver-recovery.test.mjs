import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createSolverSession, runSolverProcess, encodeSolverCheckpoint,
  SOLVER_ORIGIN, WORKER_STATE, SOLVER_RECOVERY_WASM_PIN,
} from "../host/index.mjs";
import { sha256 } from "../host/checkpoint.mjs";
import { buildSolverRecovery } from "../wasm/build-wasm.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const problem = { costs: [9, 2, 7, 1], requiredCount: 2 };
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "solver_recovery.fungi.mutations.json"), "utf8"));

function fixture(extra = {}) {
  const state = { time: 0, auth: 1, calls: [] };
  const created = createSolverSession({
    problem,
    deadlineMs: 100,
    clock: () => state.time,
    authorize: action => { state.calls.push(action); return state.auth; },
    ...extra,
  });
  assert.equal(created.verdict, 1);
  const session = created.session;
  const frame = (changes = {}) => encodeSolverCheckpoint({
    runId: session.identity.runId,
    problemHash: session.identity.problemHash,
    sequence: 1,
    solution: [0, 2],
    objective: 16,
    ...changes,
  });
  return { state, session, frame };
}

function refused(r, verdict) {
  assert.equal(r.exit, -1);
  if (verdict !== undefined) assert.equal(r.verdict, verdict);
  assert.notEqual(r.verdict, 1);
  assert.equal(Object.hasOwn(r, "checkpoint"), false);
  assert.equal(Object.hasOwn(r, "problem"), false);
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildSolverRecovery();
  const b = await buildSolverRecovery();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "solver_recovery.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, SOLVER_RECOVERY_WASM_PIN.bytes);
  assert.equal(sha256(bytes), SOLVER_RECOVERY_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with independent reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "solver_recovery.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  for (const t of catalogue.targets[0].tests) {
    assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
  }
});

test("solver receives only current problem data and resumes only its own verified checkpoint", () => {
  const { session, frame } = fixture();
  const input = session.solverInput();
  assert.equal(input.verdict, 1);
  assert.deepEqual(input.problem, problem);
  assert.equal(Object.isFrozen(input.problem), true);
  assert.equal(Object.isFrozen(input.problem.costs), true);
  refused(session.solverInput([SOLVER_ORIGIN.CHECKPOINT]), 0);
  refused(session.solverInput([SOLVER_ORIGIN.ARCHIVE]), -1);
  refused(session.solverInput([SOLVER_ORIGIN.PROBLEM, SOLVER_ORIGIN.ARCHIVE]), -1);
  refused(session.solverInput([SOLVER_ORIGIN.UNKNOWN, SOLVER_ORIGIN.ARCHIVE]), -1);
  refused(session.solverInput([SOLVER_ORIGIN.UNKNOWN]), 0);
  refused(session.solverInput([-128]), -1);
  refused(session.solverInput([]), -1);
  assert.equal(session.acceptCheckpoint(frame()).verdict, 1);
  const resumed = session.solverInput([SOLVER_ORIGIN.CHECKPOINT]);
  assert.equal(resumed.verdict, 1);
  assert.equal(resumed.checkpoint.objective, 16);
});

test("archived answers are loaded only after closure and never change the solver result", () => {
  const { session, frame } = fixture();
  let loads = 0;
  const load = () => { loads++; return [1, 3]; };
  refused(session.diagnoseArchive(load), -1);
  assert.equal(loads, 0);
  assert.equal(session.acceptCheckpoint(frame()).verdict, 1);
  refused(session.close(WORKER_STATE.RUNNING, 0), 0);
  refused(session.diagnoseArchive(load), -1);
  assert.equal(loads, 0);
  assert.equal(session.close(WORKER_STATE.INTERRUPTED, 1).verdict, 1);
  const diagnosis = session.diagnoseArchive(load);
  assert.equal(diagnosis.verdict, 1);
  assert.equal(diagnosis.diagnosticOnly, true);
  assert.equal(diagnosis.archivedObjective, 3);
  assert.equal(diagnosis.solverObjective, 16);
  assert.equal(diagnosis.difference, 13);
  assert.equal(loads, 1);
  assert.equal(session.recover().checkpoint.objective, 16);
  refused(session.solverInput(), -1);
  refused(session.solverInput([SOLVER_ORIGIN.CHECKPOINT]), -1);
  refused(session.acceptCheckpoint(frame({ sequence: 2, solution: [1, 3], objective: 3 })), -1);
  refused(session.diagnoseArchive(() => [1, 1]), -1);
});

test("truncated, corrupted, noncanonical and oversized checkpoints preserve the incumbent", () => {
  const { session, frame } = fixture();
  refused(session.acceptCheckpoint(undefined), 0);
  assert.equal(session.acceptCheckpoint(frame()).verdict, 1);
  const good = frame({ sequence: 2, solution: [1, 3], objective: 3 });
  for (let i = 0; i < good.length; i++) {
    refused(session.acceptCheckpoint(good.subarray(0, i)), -1);
  }
  const corrupt = Buffer.from(good);
  corrupt[40] ^= 1;
  refused(session.acceptCheckpoint(corrupt), -1);
  refused(session.acceptCheckpoint(Buffer.concat([good, Buffer.from("x")])), -1);
  refused(session.acceptCheckpoint(Buffer.from([0xff, 0xfe])), -1);
  refused(session.acceptCheckpoint(Buffer.alloc(16385)), -1);
  refused(session.acceptCheckpoint("not bytes"), -1);

  const lines = good.toString("utf8").split("\n");
  for (const body of [
    " " + lines[1],
    lines[1].replace('{"runId":', '{"sequence":9,"runId":'),
    lines[1].replace(/}$/, ',"archived":[1,3]}'),
  ]) {
    const altered = Buffer.from(lines[0] + "\n" + body + "\nEND " + sha256(body) + "\n");
    refused(session.acceptCheckpoint(altered), -1);
  }
  assert.equal(session.close(WORKER_STATE.INTERRUPTED, 1).verdict, 1);
  assert.equal(session.recover().checkpoint.sequence, 1);
});

test("independent verification rejects foreign, infeasible, misreported, replayed and worse checkpoints", () => {
  const { session, frame } = fixture();
  const other = fixture().session;
  for (const change of [
    { runId: other.identity.runId },
    { problemHash: "0".repeat(64) },
    { solution: [1, 1], objective: 4 },
    { solution: [1, 4], objective: 3 },
    { solution: [1], objective: 2 },
    { solution: [-1, 1], objective: 2 },
    { objective: 3 },
    { sequence: 0 },
  ]) refused(session.acceptCheckpoint(frame(change)), -1);
  assert.equal(session.acceptCheckpoint(frame()).verdict, 1);
  refused(session.acceptCheckpoint(frame()), -1);
  refused(session.acceptCheckpoint(frame({ sequence: 1, solution: [1, 3], objective: 3 })), -1);
  assert.equal(session.acceptCheckpoint(frame({ sequence: 3, solution: [1, 3], objective: 3 })).verdict, 1);
  refused(session.acceptCheckpoint(frame({ sequence: 4, solution: [0, 2], objective: 16 })), -1);
  assert.equal(session.close(WORKER_STATE.COMPLETED, 1).verdict, 1);
  const recovered = session.recover();
  assert.equal(recovered.checkpoint.sequence, 3);
  assert.equal(recovered.checkpoint.claim, "feasible");
});

test("checkpoint verification and admission must finish strictly before the deadline", () => {
  const before = fixture();
  before.state.time = 99;
  assert.equal(before.session.acceptCheckpoint(before.frame()).verdict, 1);

  for (const time of [100, 101]) {
    const f = fixture();
    f.state.time = time;
    refused(f.session.acceptCheckpoint(f.frame()), -1);
    refused(f.session.solverInput(), -1);
    assert.equal(f.session.close(WORKER_STATE.INTERRUPTED, 1).verdict, 1);
    refused(f.session.recover(), 0);
  }

  const crossing = fixture();
  crossing.state.time = 98;
  assert.equal(crossing.session.acceptCheckpoint(crossing.frame()).verdict, 1);

  let time = 0;
  let cross = false;
  const created = createSolverSession({
    problem, deadlineMs: 100, clock: () => time,
    authorize: action => {
      if (cross && action === "checkpoint-commit") time = 100;
      return 1;
    },
  });
  const s = created.session;
  const make = sequence => encodeSolverCheckpoint({
    runId: s.identity.runId, problemHash: s.identity.problemHash,
    sequence, solution: [1, 3], objective: 3,
  });
  assert.equal(s.acceptCheckpoint(make(1)).verdict, 1);
  cross = true;
  refused(s.acceptCheckpoint(make(2)), -1);
  assert.equal(s.close(WORKER_STATE.INTERRUPTED, 1).verdict, 1);
  assert.equal(s.recover().checkpoint.sequence, 1);
});

test("authorization is fresh for every operation and denial dominates unknown evidence", () => {
  const { state, session, frame } = fixture();
  assert.equal(session.acceptCheckpoint(frame()).verdict, 1);
  state.auth = 0;
  refused(session.solverInput(), 0);
  refused(session.acceptCheckpoint(frame({ sequence: 2 })), 0);
  refused(session.acceptCheckpoint(Buffer.from("broken")), -1);
  refused(session.close(WORKER_STATE.INTERRUPTED, 1), 0);
  state.auth = -1;
  refused(session.solverInput(), -1);
  state.auth = -128;
  refused(session.solverInput(), -1);
  state.auth = 1;
  refused(session.recover(), 0);
  assert.equal(session.close(WORKER_STATE.INTERRUPTED, 1).verdict, 1);
  refused(session.close(WORKER_STATE.INTERRUPTED, 1), -1);
  state.auth = 0;
  refused(session.recover(), 0);
  let loaded = false;
  refused(session.diagnoseArchive(() => { loaded = true; return [1, 3]; }), 0);
  assert.equal(loaded, false);
  state.auth = 1;
  assert.equal(session.recover().verdict, 1);
  assert.ok(state.calls.includes("checkpoint-commit"));
});

test("malformed sessions, throwing authorizers, reentry and backward clocks fail closed", () => {
  refused(createSolverSession(undefined), 0);
  refused(createSolverSession({ problem, deadlineMs: 100 }), 0);
  refused(createSolverSession({ problem, deadlineMs: 0, authorize: () => 1 }), -1);
  refused(createSolverSession({ problem: { ...problem, archive: [1, 3] }, deadlineMs: 100, authorize: () => 1 }), -1);
  refused(createSolverSession({ problem: { costs: [1.5], requiredCount: 1 }, deadlineMs: 100, authorize: () => 1 }), -1);
  refused(createSolverSession({ problem, deadlineMs: 100, authorize: () => 0 }), 0);
  refused(createSolverSession({ problem, deadlineMs: 100, authorize: () => { throw new Error("unavailable"); } }), 0);
  let invoked = false;
  const accessor = { deadlineMs: 100, authorize: () => 1 };
  Object.defineProperty(accessor, "problem", { enumerable: true, get() { invoked = true; return problem; } });
  refused(createSolverSession(accessor), -1);
  assert.equal(invoked, false);

  const f = fixture();
  f.state.time = 10;
  assert.equal(f.session.solverInput().verdict, 1);
  f.state.time = 9;
  refused(f.session.acceptCheckpoint(f.frame()), 0);
  f.state.time = 11;
  refused(f.session.solverInput(), 0);

  let s;
  let nested;
  const created = createSolverSession({
    problem, deadlineMs: 100,
    authorize: () => {
      if (s && !nested) nested = s.solverInput();
      return 1;
    },
  });
  s = created.session;
  assert.equal(s.solverInput().verdict, 1);
  refused(nested, -1);
});

function leftovers() {
  return fs.readdirSync(os.tmpdir()).filter(name => name.startsWith("galerina-solver-recovery-")).sort();
}

test("default worker process completes and returns an independently verified solution", async () => {
  const before = leftovers();
  const r = await runSolverProcess({ problem, deadlineMs: 10000, authorize: () => 1 });
  assert.equal(r.verdict, 1);
  assert.equal(r.workerState, WORKER_STATE.COMPLETED);
  assert.deepEqual(r.checkpoint.solution, [3, 1]);
  assert.equal(r.checkpoint.objective, 3);
  assert.equal(r.diagnoseArchive(() => [1, 3]).difference, 0);
  assert.deepEqual(leftovers(), before);
});

test("live worker interruption retains the last complete verified checkpoint", async () => {
  const before = leftovers();
  const controller = new AbortController();
  const r = await runSolverProcess({
    problem, deadlineMs: 10000, signal: controller.signal,
    workerPath: fileURLToPath(new URL("./worker-fixture.mjs", import.meta.url)),
    authorize: action => {
      if (action === "checkpoint-commit") setImmediate(() => controller.abort());
      return 1;
    },
  });
  assert.equal(controller.signal.aborted, true);
  assert.equal(r.verdict, 1);
  assert.equal(r.workerState, WORKER_STATE.INTERRUPTED);
  assert.equal(r.checkpoint.sequence, 1);
  assert.equal(r.checkpoint.objective, 3);
  assert.ok(r.checkpoint.verifiedAt < 10000);
  assert.deepEqual(leftovers(), before);
});

test("interrupted live worker with only a partial checkpoint releases nothing", async () => {
  const before = leftovers();
  const controller = new AbortController();
  const r = await runSolverProcess({
    problem: { costs: [9, 2, 7, 1, 8], requiredCount: 2 },
    deadlineMs: 10000, signal: controller.signal,
    workerPath: fileURLToPath(new URL("./worker-fixture.mjs", import.meta.url)),
    authorize: action => {
      if (action === "checkpoint-commit") setImmediate(() => controller.abort());
      return 1;
    },
  });
  refused(r, 0);
  assert.equal(r.workerState, WORKER_STATE.INTERRUPTED);
  assert.equal(r.observations[0].verdict, -1);
  assert.deepEqual(leftovers(), before);
});

test("deadline terminates a live worker and retains only the earlier verified checkpoint", async () => {
  const before = leftovers();
  const r = await runSolverProcess({
    problem, deadlineMs: 2500,
    workerPath: fileURLToPath(new URL("./worker-fixture.mjs", import.meta.url)),
    authorize: () => 1,
  });
  assert.equal(r.verdict, 1);
  assert.equal(r.workerState, WORKER_STATE.INTERRUPTED);
  assert.equal(r.checkpoint.sequence, 1);
  assert.ok(r.checkpoint.admittedAt < 2500);
  assert.deepEqual(leftovers(), before);
});

test("process runner refuses unauthorized or previously cancelled starts", async () => {
  const before = leftovers();
  refused(await runSolverProcess({ problem, deadlineMs: 1000, authorize: () => -1 }), -1);
  const controller = new AbortController();
  controller.abort();
  refused(await runSolverProcess({ problem, deadlineMs: 1000, authorize: () => 1, signal: controller.signal }), 0);
  refused(await runSolverProcess({ problem, deadlineMs: 1000, authorize: () => 1, workerPath: "relative.mjs" }), -1);
  assert.deepEqual(leftovers(), before);
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "solver_recovery.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 56);
  assert.equal(r.behavioral.killed, 56);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
