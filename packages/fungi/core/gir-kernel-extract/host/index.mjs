// Independent verification and guarded execution of kernels extracted from the compiler.
import fs from "node:fs";
import { isProxy } from "node:util/types";
import { compileProblem, sha256, integer, MIN, MAX, Refusal, refuse, OP, children, literal, localName } from "./compiler.mjs";
import { solveGirKernelExtract } from "./solver.mjs";
import { verifyCorrespondence, verifyStructure, verifyK3 } from "./verify.mjs";
import { checkWgslBackend } from "../../wgsl-backend/host/index.mjs";
import { solveWgslBackend } from "../../wgsl-backend/host/solver.mjs";

const SCHEMA = "galerina.gir-kernel-extract.v1";
export const GIR_KERNEL_EXTRACT_WASM_PIN = Object.freeze({
  bytes: 1928,
  sha256: "def2b7fc91511d396272ba29f987ceca2ff4f21a2ff15aae1649b05bc59ab89a",
  imports: 0,
});
const PINS = Object.freeze({
  "src/gir_kernel_extract.fungi": "105f08e1b783c957bc3f5fc0fbe4dc2d6be0c20ca941306299c3a1e31c67cb37",
  "wasm/gir_kernel_extract.wat": "5dc0876b6cd053cc57d0cf6ef081513340ba55edca961f71b1ac792c6ccfde28",
  "wasm/gir_kernel_extract.wasm": "def2b7fc91511d396272ba29f987ceca2ff4f21a2ff15aae1649b05bc59ab89a",
});
const GUARD_PINS = Object.freeze({
  "src/guard_proof.fungi": "e689ba9cd72e42d782da94c68f53a8c0c3ad83277218a193892357e0e89f28de",
  "wasm/guard_proof.wat": "cd8bf222a4f9e292e81c76dd87bb7c4da5aa1e2c122d644c776e782cf5a8e125",
  "wasm/guard_proof.wasm": "30ed92945f2aa0d5fef4cefe0ee744025f1ca28e2ffab4adbc0ef56ca3aa5a1e",
});
const k3 = v => v === 1 || v === 0 || v === -1;

function result(verdict, reason, data = {}) {
  const v = k3(verdict) ? verdict : -1;
  return Object.freeze({ verdict: v, exit: v === 1 ? 1 : -1, reason, runtimeGuard: "retain", ...data });
}

function instantiatePinned(base, pins, wasmName, size) {
  let wasm;
  for (const [name, pin] of Object.entries(pins)) {
    const bytes = fs.readFileSync(new URL(base + name, import.meta.url));
    if (sha256(bytes) !== pin) throw new Error("kernel extraction artifact pin mismatch");
    if (name === wasmName) wasm = bytes;
  }
  if (!wasm || wasm.length !== size) throw new Error("kernel extraction artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("kernel extraction WASM imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

function loadPolicy() {
  return {
    policy: instantiatePinned("../", PINS, "wasm/gir_kernel_extract.wasm", GIR_KERNEL_EXTRACT_WASM_PIN.bytes),
    guard: instantiatePinned("../../guard-proof/", GUARD_PINS, "wasm/guard_proof.wasm", 2663),
  };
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

function callback(fn, argument) {
  if (typeof fn !== "function" || isProxy(fn)) return -1;
  try {
    const value = fn(argument);
    if (value === undefined) return 0;
    return k3(value) ? value : -1;
  } catch {
    return 0;
  }
}

const abortedGetter = Object.getOwnPropertyDescriptor(AbortSignal.prototype, "aborted").get;

function active(policy, signal) {
  if (signal === undefined) return policy.geActiveK3(0);
  try {
    return policy.geActiveK3(abortedGetter.call(signal) ? 1 : 0);
  } catch {
    return -1;
  }
}




function freeze(value) {
  if (value !== null && typeof value === "object") {
    for (const key of Object.keys(value)) freeze(value[key]);
    Object.freeze(value);
  }
  return value;
}

function requiredRecord(value, required, optional = []) {
  const r = record(value, required, optional);
  if (r.state !== 1) refuse(r.state, "invalid-input");
  return r.value;
}

function captureProblem(policy, input) {
  const p = requiredRecord(input, ["source", "flow", "length", "storage", "publicData",
    "generation", "currentGeneration", "byteBudget"]);
  if (typeof p.source !== "string" || typeof p.flow !== "string") refuse(-1, "invalid-problem");
  if (p.source.length === 0 || Buffer.byteLength(p.source, "utf8") > 65536) refuse(-1, "invalid-source");
  if (p.source.includes("\r") || p.source.charCodeAt(0) === 0xfeff ||
      Buffer.from(p.source, "utf8").toString("utf8") !== p.source) refuse(-1, "invalid-source");
  if (!/^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(p.flow)) refuse(-1, "invalid-problem");
  const num = (v, lo, hi) => {
    if (!integer(v, lo, hi)) refuse(-1, "invalid-problem");
    if (policy.geRangeK3(v, lo, hi) !== 1) refuse(-1, "invalid-problem");
    return v;
  };
  const length = num(p.length, 1, 2097152);
  const publicData = num(p.publicData, -1, 1);
  const generation = num(p.generation, 1, MAX);
  const currentGeneration = num(p.currentGeneration, 1, MAX);
  const byteBudget = num(p.byteBudget, 0, 41943040);
  const custody = policy.geCustodyK3(p.storage === "transient" ? 1 : 0, publicData);
  const current = policy.geGenerationK3(generation, currentGeneration);
  const admitted = policy.geAndK3(custody, current);
  if (admitted !== 1) refuse(admitted, "custody-or-generation-refused");
  const problem = freeze({
    source: p.source, flow: p.flow, length, storage: "transient", publicData,
    generation, currentGeneration, byteBudget,
  });
  return { problem, binding: sha256(JSON.stringify([SCHEMA, problem])) };
}

function snapshot(input) {
  let remaining = 4096;
  function copy(v, depth) {
    remaining--;
    if (remaining < 0 || depth > 5) refuse(-1, "invalid-certificate");
    if (v === undefined) refuse(0, "invalid-certificate");
    if (typeof v === "string") {
      if (v.length > 256) refuse(-1, "invalid-certificate");
      return v;
    }
    if (typeof v === "number") {
      if (!integer(v)) refuse(-1, "invalid-certificate");
      return v;
    }
    if (Array.isArray(v)) {
      const a = list(v, 0, 256);
      if (!a) refuse(-1, "invalid-certificate");
      return a.map(x => copy(x, depth + 1));
    }
    const r = record(v, [], ["schema", "binding", "sourceSha256", "girSha256", "flow", "dependencies",
      "kernel", "runtimeGuard", "tag", "inputCount", "length", "totalBytes", "code", "k3",
      "compatible", "nodes", "result"]);
    if (r.state !== 1) refuse(r.state, "invalid-certificate");
    const out = {};
    for (const key of Object.keys(r.value)) out[key] = copy(r.value[key], depth + 1);
    return out;
  }
  return freeze(copy(input, 0));
}

function exact(value, fields) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === fields.length && fields.every(f => Object.hasOwn(value, f));
}
function tuples(value, min, max, width) {
  return Array.isArray(value) && value.length >= min && value.length <= max &&
    value.every(t => Array.isArray(t) && t.length === width && t.every(x => integer(x)));
}

function verify(policy, context, captured, cert) {
  if (!exact(cert, ["schema", "binding", "sourceSha256", "girSha256", "flow", "dependencies", "kernel", "runtimeGuard"])) {
    refuse(-1, "invalid-certificate");
  }
  const p = captured.problem;
  if (cert.schema !== SCHEMA || cert.binding !== captured.binding ||
      cert.sourceSha256 !== context.sourceSha256 || cert.girSha256 !== context.girSha256 ||
      cert.flow !== p.flow) refuse(-1, "binding-mismatch");
  if (cert.runtimeGuard !== "retain") refuse(-1, "runtime-guard-missing");
  const k = cert.kernel;
  if (!exact(k, ["schema", "tag", "inputCount", "length", "totalBytes", "code", "k3"])) refuse(-1, "invalid-kernel");
  const inputCount = context.root.params.length;
  if (k.schema !== "fungi.gir.v2" || policy.geSameK3(inputCount, k.inputCount) !== 1 ||
      policy.geSameK3(p.length, k.length) !== 1) refuse(-1, "invalid-kernel");
  if (!integer(k.totalBytes) || policy.geLayoutK3(inputCount, p.length, k.totalBytes) !== 1) {
    refuse(-1, "layout-denied");
  }
  if (!tuples(k.code, 1, 256, 4)) refuse(-1, "invalid-kernel");
  const dependencies = verifyCorrespondence(policy, context, k.code);
  const branches = verifyStructure(policy, k.code, inputCount);
  if (!Array.isArray(cert.dependencies) || cert.dependencies.length !== dependencies.length ||
      cert.dependencies.some((d, i) => d !== dependencies[i])) refuse(-1, "dependency-mismatch");
  if (!exact(k.k3, ["compatible", "nodes", "result"]) || !tuples(k.k3.nodes, 0, 8, 3) ||
      !integer(k.k3.compatible, 0, 1) || !integer(k.k3.result, 0, 11)) refuse(-1, "k3-mismatch");
  const compatible = verifyK3(policy, context, k.k3);
  const plan = policy.gePlanK3(branches, compatible, k.totalBytes, p.byteBudget);
  if (plan === -1) refuse(-1, "plan-denied");
  if (cert.kernel.tag !== (plan === 1 ? "lockstep-pure" : "scalar")) refuse(-1, "plan-denied");
  return plan;
}

function captureInputs(inputs, inputCount, length) {
  if (inputs === undefined) refuse(0, "invalid-inputs");
  const outer = list(inputs, inputCount, inputCount);
  if (!outer) refuse(-1, "invalid-inputs");
  return outer.map(v => {
    const a = list(v, length, length);
    if (!a || a.some(x => !integer(x))) refuse(-1, "invalid-inputs");
    return a;
  });
}

// Reference evaluation walks the compiler syntax tree directly.
function referenceLane(context, lane) {
  const returned = Symbol("return");
  let returnedValue = 0;
  const checked = value => {
    if (!integer(value)) refuse(-1, "arithmetic-overflow");
    return value === 0 ? 0 : value;
  };
  function call(f, args) {
    const env = new Map(f.params.map((p, i) => [p, args[i]]));
    try {
      block(f.body, env);
    } catch (e) {
      if (e === returned) return returnedValue;
      throw e;
    }
    return refuse(-1, "reference-missing-exit");
  }
  function expr(n, env) {
    const lit = literal(n);
    if (lit.known) return lit.value;
    const c = children(n);
    if (n.kind === "identifier") {
      if (!env.has(n.value)) refuse(-1, "reference-mismatch");
      return env.get(n.value);
    }
    if (n.kind === "unaryExpr" && n.value === "-") return checked(-expr(c[0], env));
    if (n.kind === "binaryExpr") {
      const a = expr(c[0], env), b = expr(c[1], env);
      switch (n.value) {
        case "+": return checked(a + b);
        case "-": return checked(a - b);
        case "*": return checked(a * b);
        case "<": return Number(a < b);
        case "<=": return Number(a <= b);
        case ">": return Number(a > b);
        case ">=": return Number(a >= b);
        case "==": return Number(a === b);
        case "!=": return Number(a !== b);
        default: return refuse(-1, "reference-mismatch");
      }
    }
    if (n.kind === "callExpr") return call(context.flow(n.value), c.map(a => expr(a, env)));
    return refuse(-1, "reference-mismatch");
  }
  function block(n, env) {
    if (n.kind === "returnStmt") {
      returnedValue = expr(children(n)[0], env);
      throw returned;
    }
    if (n.kind !== "block") refuse(-1, "reference-mismatch");
    for (const s of children(n)) {
      const c = children(s);
      if (s.kind === "letDecl") env.set(localName(s), expr(c[0], env));
      else if (s.kind === "returnStmt") block(s, env);
      else if (s.kind === "ifStmt") {
        if (expr(c[0], env) === 1) block(c[1], new Map(env));
        else if (c.length === 3) block(c[2], new Map(env));
      } else if (s.kind === "matchExpr") {
        const value = expr(c[0], env);
        const selected = c.slice(1).find(a => a.value === "_" || Number(a.value) === value);
        if (!selected) refuse(-1, "reference-mismatch");
        block(children(selected)[0], new Map(env));
      } else refuse(-1, "reference-mismatch");
    }
  }
  return call(context.root, lane);
}

function executeLanes(loaded, context, kernel, inputs) {
  const { policy, guard } = loaded;
  const output = [];
  for (let lane = 0; lane < kernel.length; lane++) {
    const initial = inputs.map(v => v[lane]);
    const values = [...initial];
    let pc = 0;
    let finished = false;
    let value = 0;
    while (pc < kernel.code.length) {
      const [op, a, b, c] = kernel.code[pc];
      const out = kernel.inputCount + pc;
      let next = pc + 1;
      if (op === OP.const) values[out] = a;
      else if (op === OP.copy) values[out] = values[a];
      else if (op === OP.add || op === OP.sub || op === OP.mul || op === OP.neg) {
        const left = op === OP.neg ? 0 : values[a];
        const right = op === OP.neg ? values[a] : values[b];
        const operator = op === OP.add ? 1 : op === OP.mul ? 3 : 2;
        const computed = operator === 1 ? left + right : operator === 2 ? left - right : left * right;
        if (!integer(computed, MIN, MAX)) refuse(-1, "arithmetic-overflow");
        const normalized = computed === 0 ? 0 : computed;
        if (guard.gpOverflowK3(operator, left, right) !== -1 ||
            guard.gpExactK3(operator, left, right, normalized) !== 1) refuse(-1, "arithmetic-overflow");
        values[out] = normalized;
      } else if (op >= OP.lt && op <= OP.ne) {
        const left = values[a], right = values[b];
        let compared;
        switch (op) {
          case OP.lt: compared = left < right; break;
          case OP.le: compared = left <= right; break;
          case OP.gt: compared = left > right; break;
          case OP.ge: compared = left >= right; break;
          case OP.eq: compared = left === right; break;
          default: compared = left !== right;
        }
        const boolean = compared ? 1 : 0;
        if (policy.geCompareK3(op, left, right, boolean) !== 1) refuse(-1, "comparison-mismatch");
        values[out] = boolean;
      } else if (op === OP.branch) {
        next = values[a] === 0 ? b : pc + 1;
        if (policy.geBranchK3(values[a], pc, b, next) !== 1) refuse(-1, "branch-mismatch");
      } else if (op === OP.jump) next = a;
      else if (op === OP.slot) values[out] = 0;
      else if (op === OP.yield) {
        values[a] = values[b];
        next = c;
      } else if (op === OP.ret) {
        value = values[a];
        finished = true;
        break;
      } else refuse(-1, "invalid-kernel");
      if (next <= pc) refuse(-1, "invalid-jump");
      pc = next;
    }
    if (!finished) refuse(-1, "invalid-kernel");
    if (policy.geSameK3(referenceLane(context, initial), value) !== 1) refuse(-1, "reference-mismatch");
    output.push(value);
  }
  if (policy.geCoverageK3(output.length, kernel.length) !== 1) refuse(0, "incomplete-output");
  return output;
}

const ROUTING = ["estCpuUs", "estGpuTotalUs", "hasSimd", "hasGpuShader", "gpuTempC", "gpuSlowdownTempC",
  "gpuPowerW", "gpuBoardLimitW", "gpuUtilPct", "gpuThrottleFlags", "cpuTempC", "telemetryAgeMs", "gpuPresent"];

async function run(input, mode) {
  try {
    const generate = mode === "generate";
    const required = generate ? ["problem", "authorize"] :
      mode === "execute" ? ["problem", "certificate", "inputs", "authorize"] :
      mode === "wgsl" ? ["problem", "certificate", "routing", "authorize"] :
      ["problem", "certificate", "authorize"];
    const o = requiredRecord(input, required, generate ? ["solve", "signal"] : ["signal"]);
    if (typeof o.authorize !== "function" || isProxy(o.authorize)) refuse(-1, "invalid-authorizer");
    const loaded = loadPolicy();
    const policy = loaded.policy;
    const initialAuth = callback(o.authorize, "gir-kernel-extract-start");
    const initial = policy.geAndK3(initialAuth, active(policy, o.signal));
    if (policy.geExitK3(initial) !== 1) refuse(initial, "request-refused");

    const captured = captureProblem(policy, o.problem);
    // Capture caller-owned data before the first asynchronous operation.
    let supplied = generate ? undefined : snapshot(o.certificate);
    let rawInputs;
    if (mode === "execute") {
      if (o.inputs === undefined) refuse(0, "invalid-inputs");
      const outer = list(o.inputs, 1, 4);
      if (!outer) refuse(-1, "invalid-inputs");
      rawInputs = captureInputs(outer, outer.length, captured.problem.length);
    }
    let routing;
    if (mode === "wgsl") {
      const r = requiredRecord(o.routing, ROUTING);
      routing = {};
      for (const key of ROUTING) {
        if (!integer(r[key])) refuse(-1, "invalid-routing");
        routing[key] = r[key];
      }
    }

    const context = await compileProblem(policy, captured.problem);
    if (generate) {
      const solve = Object.hasOwn(o, "solve") ? o.solve : solveGirKernelExtract;
      if (solve === undefined) refuse(0, "solver-missing");
      if (typeof solve !== "function" || isProxy(solve)) refuse(-1, "invalid-solver");
      // Give the generator a separate compiler view so it cannot alter the checker's view.
      const generatorContext = await compileProblem(policy, captured.problem);
      supplied = snapshot(solve(generatorContext, captured.problem, captured.binding));
    }
    const plan = verify(policy, context, captured, supplied);

    let values;
    let wgsl;
    if (mode === "execute") {
      const inputs = captureInputs(rawInputs, supplied.kernel.inputCount, captured.problem.length);
      values = executeLanes(loaded, context, supplied.kernel, inputs);
    }
    if (mode === "wgsl") {
      const k = supplied.kernel;
      if (plan !== 1) refuse(0, "scalar-retained");
      if (k.k3.compatible !== 1) refuse(0, "wgsl-kernel-unsupported");
      const names = ["", "meet", "join", "negate"];
      const problem = {
        schema: "fungi.gir.v2",
        kernel: {
          kind: "k3", encoding: "internal", length: k.length, inputCount: k.inputCount,
          nodes: k.k3.nodes.map(([op, left, right]) => op === 3
            ? { op: "negate", value: left }
            : { op: names[op], left, right }),
          result: k.k3.result,
        },
        purity: 1, effectCount: 0, uniform: 1, bounded: 1,
        storage: captured.problem.storage, publicData: captured.problem.publicData,
        generation: captured.problem.generation, currentGeneration: captured.problem.currentGeneration,
        byteBudget: captured.problem.byteBudget, routing,
      };
      let wgslCertificate;
      const lowered = checkWgslBackend({
        problem,
        solve: (p, binding, tier) => {
          wgslCertificate = solveWgslBackend(p, binding, tier);
          return wgslCertificate;
        },
        authorize: () => callback(o.authorize, "gir-kernel-extract-wgsl"),
        ...(o.signal !== undefined ? { signal: o.signal } : {}),
      });
      if (lowered.verdict !== 1) refuse(lowered.verdict, "wgsl-" + lowered.reason);
      wgsl = { problem, certificate: structuredClone(wgslCertificate) };
    }

    const finalLoaded = loadPolicy();
    const finalPolicy = finalLoaded.policy;
    const finalContext = await compileProblem(finalPolicy, captured.problem);
    const finalPlan = verify(finalPolicy, finalContext, captured, supplied);
    // Reload artifacts after asynchronous compilation and request authorization immediately before release.
    const finalAuth = callback(o.authorize, "gir-kernel-extract-release");
    const releasePolicy = loadPolicy().policy;
    const binding = releasePolicy.geSameK3(
      finalContext.sourceSha256 === context.sourceSha256 && finalContext.girSha256 === context.girSha256 ? 1 : 0, 1);
    const release = releasePolicy.geAdmitK3(
      releasePolicy.geSameK3(plan, finalPlan), binding,
      releasePolicy.geAndK3(initialAuth, finalAuth), active(releasePolicy, o.signal));
    if (releasePolicy.geExitK3(release) !== 1) refuse(release, "release-refused");

    if (mode === "execute") {
      return result(1, "kernel-executed", {
        report: freeze({ binding: captured.binding, tag: supplied.kernel.tag, values, advisory: 1 }),
      });
    }
    if (mode === "wgsl") {
      return result(1, "kernel-wgsl-verified", {
        report: freeze({ binding: captured.binding, ...wgsl, inputDomain: "k3", advisory: 1 }),
      });
    }
    const report = freeze({ ...supplied, advisory: 1 });
    if (plan === 1) return result(1, "kernel-extracted", { report });
    return result(0, supplied.kernel.totalBytes > captured.problem.byteBudget ? "buffer-budget" : "scalar-retained", { report });
  } catch (e) {
    if (e instanceof Refusal) return result(e.verdict, e.reason);
    return result(0, "operation-unresolved");
  }
}

/** Compile the source and generate a verified kernel certificate. */
export function checkGirKernelExtract(input) { return run(input, "generate"); }
/** Recompile the source and verify a supplied kernel certificate. */
export function verifyGirKernelExtractCertificate(input) { return run(input, "verify"); }
/** Execute a verified kernel on the CPU and compare every lane with the compiler syntax tree. */
export function executeGirKernelExtract(input) { return run(input, "execute"); }
/** Pass a verified K3 kernel to the pinned WGSL backend with compiler-derived evidence. */
export function lowerGirKernelToWgsl(input) { return run(input, "wgsl"); }
