// autoprize.mjs - Zero-trust AutoPrize pre-benchmark admission host.
// Related R&D: RD-1119, RD-1122, RD-1126, RD-3998.
// The context must be supplied by the trusted caller, separately from the candidate.
// Every evaluation reloads and verifies the pinned artifacts; no authorization is cached.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";

export const AUTOPRIZE_WASM_PIN = Object.freeze({
  file: "compiler_autoprize_policy.wasm",
  bytes: 3957,
  sha256: "c7d69de5ef5d385c69eeedb9ab9d90a13a4d698e6d7aa9160e28f03dffa9017c",
  imports: 0,
});

const ARTIFACT_PINS = Object.freeze([
  Object.freeze({ path: "src/compiler_autoprize_policy.fungi", bytes: 19540, sha256: "5d58f70a25412986e70c32b866e306ec3ef20003b8f07552b62d98e3b8111a98" }),
  Object.freeze({ path: "wasm/compiler_autoprize_policy.wat", bytes: 40003, sha256: "3e2587865265a67b7b6e725fcbc8355a9ef87d85339e5457226557116db776c4" }),
  Object.freeze({ path: "wasm/compiler_autoprize_policy.wasm", bytes: AUTOPRIZE_WASM_PIN.bytes, sha256: AUTOPRIZE_WASM_PIN.sha256 }),
]);
const MANIFEST_SHA256 = "e89d8d8ca0760d42aa968866964bd8d99ddfcad4052431d49fd58b1f62ff1b27";

const REASON_NAMES = ["NUMERICAL_ULP","NUMERICAL_ERROR_BUDGET","NUMERICAL_CANCELLATION","NUMERICAL_OVERFLOW","NUMERICAL_DENORMAL","NUMERICAL_NONFINITE","NUMERICAL_MODEL","FORMAL_PROOF","FORMAL_INVARIANT","FORMAL_WITNESS","FORMAL_EPOCH","COMPILER_IR","COMPILER_LOOP","COMPILER_REGISTER","COMPILER_SPILL","COMPILER_INSTRUCTIONS","COMPILER_DETERMINISM","COMPILER_IMPORTS","COMPILER_UB","MEMORY_ALIGNMENT","MEMORY_SIMD_CACHE","MEMORY_STRIDE","MEMORY_BUFFER","MEMORY_BOUNDS","MEMORY_UNALIGNED","MEMORY_PAGES","AUTHORIZATION","HOST_INVALID_INPUT","HOST_MISSING_INPUT","HOST_INTEGRITY","HOST_EXECUTION"];
const reasonTable = Object.create(null);
for (let i = 0; i < REASON_NAMES.length; i++) {
  reasonTable[REASON_NAMES[i]] = 2 ** i;
}
export const AUTOPRIZE_REASONS = Object.freeze(reasonTable);
const R = AUTOPRIZE_REASONS;

const PILLARS = Object.freeze(["numerical", "formal", "compiler", "memory"]);
const CHECKS = {
  "numerical": [
    ["NUMERICAL_ULP", "apUlpsK3", ["operations", "ulpPerOperation", "ulpBudget"]],
    ["NUMERICAL_ERROR_BUDGET", "apErrorBudgetK3", ["operations", "ulpPerOperation", "fixedPointError", "errorBudget"]],
    ["NUMERICAL_CANCELLATION", "apCancellationK3", ["sumAbsMagnitude", "resultMagnitude", "maxAmplification"]],
    ["NUMERICAL_OVERFLOW", "apOverflowK3", ["peakMagnitude", "magnitudeLimit"]],
    ["NUMERICAL_DENORMAL", "apEvidenceK3", ["denormalK3"]],
    ["NUMERICAL_NONFINITE", "apEvidenceK3", ["finiteK3"]],
    ["NUMERICAL_MODEL", "apNumericalModelK3", ["format", "formatK3", "roundingK3", "residualK3"]]
  ],
  "formal": [
    ["FORMAL_PROOF", "apEvidenceK3", ["proofK3"]],
    ["FORMAL_INVARIANT", "apInvariantK3", ["invariantK3", "executableProofK3"]],
    ["FORMAL_WITNESS", "apWitnessK3", ["witnessK3", "subjectK3"]],
    ["FORMAL_EPOCH", "apEpochK3", ["proofEpoch", "currentEpoch", "expiresEpoch"]]
  ],
  "compiler": [
    ["COMPILER_IR", "apIrK3", ["irNodes", "irBudget"]],
    ["COMPILER_LOOP", "apLoopK3", ["loopIterations", "loopBudget", "boundedK3"]],
    ["COMPILER_REGISTER", "apRegisterK3", ["registers", "registerBudget"]],
    ["COMPILER_SPILL", "apSpillK3", ["spills", "spillBudget"]],
    ["COMPILER_INSTRUCTIONS", "apInstructionK3", ["instructions", "instructionBudget"]],
    ["COMPILER_DETERMINISM", "apEvidenceK3", ["deterministicK3"]],
    ["COMPILER_IMPORTS", "apImportK3", ["importCount"]],
    ["COMPILER_UB", "apEvidenceK3", ["noUbK3"]]
  ],
  "memory": [
    ["MEMORY_ALIGNMENT", "apBaseAlignmentK3", ["alignment", "baseOffset"]],
    ["MEMORY_SIMD_CACHE", "apVectorCacheK3", ["alignment", "simdBytes", "cacheLineBytes"]],
    ["MEMORY_STRIDE", "apStrideK3", ["alignment", "structStride", "structBytes"]],
    ["MEMORY_BUFFER", "apBufferK3", ["alignment", "structStride", "bufferBytes"]],
    ["MEMORY_BOUNDS", "apBoundsK3", ["baseOffset", "bufferBytes", "accessOffset", "accessBytes", "linearMemoryBytes", "boundsK3"]],
    ["MEMORY_UNALIGNED", "apAccessAlignmentK3", ["accessOffset", "simdBytes", "alignedAccessK3"]],
    ["MEMORY_PAGES", "apPagesK3", ["bufferBytes", "pageBudgetBytes"]]
  ]
};

for (const p of PILLARS) {
  for (const c of CHECKS[p]) {
    Object.freeze(c[2]);
    Object.freeze(c);
  }
  Object.freeze(CHECKS[p]);
}
Object.freeze(CHECKS);

const DERIVED = Object.freeze(["witnessK3", "subjectK3", "currentEpoch"]);

function fieldsOf(p) {
  const fields = [];
  for (const c of CHECKS[p]) {
    for (const f of c[2]) {
      if (p === "formal" && DERIVED.includes(f)) continue;
      if (!fields.includes(f)) fields.push(f);
    }
  }
  if (p === "formal") fields.push("witnessHash", "subjectHash");
  return fields;
}

function isI32(v) {
  return typeof v === "number" && Number.isInteger(v) && !Object.is(v, -0) && v >= -2147483648 && v <= 2147483647;
}

function isK3(v) {
  return v === -1 || v === 0 || v === 1;
}

function validValue(field, v) {
  if (field === "witnessHash" || field === "subjectHash" || field === "expectedWitnessHash" || field === "expectedSubjectHash") {
    return typeof v === "string";
  }
  if (!isI32(v)) return false;
  if (field.endsWith("K3")) return isK3(v);
  return true;
}

// Capture own data descriptors exactly once. state: +1 valid, 0 missing, -1 invalid.
function capture(obj, keys) {
  const values = Object.create(null);
  const states = Object.create(null);
  let state = 1;
  const fill = (s) => {
    for (const k of keys) states[k] = s;
    return { state: s, values, states };
  };
  if (obj === undefined) return fill(0);
  if (obj === null || typeof obj !== "object" || isProxy(obj) || Array.isArray(obj)) return fill(-1);
  const proto = Object.getPrototypeOf(obj);
  if (proto !== Object.prototype && proto !== null) return fill(-1);
  for (const k of Reflect.ownKeys(obj)) {
    if (typeof k !== "string" || !keys.includes(k)) state = -1;
  }
  for (const k of keys) {
    const d = Object.getOwnPropertyDescriptor(obj, k);
    if (d === undefined) {
      states[k] = 0;
    } else if (!("value" in d) || d.enumerable !== true || !validValue(k, d.value)) {
      states[k] = -1;
    } else {
      states[k] = 1;
      values[k] = d.value;
    }
  }
  return { state, values, states };
}

// Top-level and section records are captured separately so nested sections remain objects.
function captureTop(obj, keys) {
  const values = Object.create(null);
  if (obj === undefined) return { state: 0, values };
  if (obj === null || typeof obj !== "object" || isProxy(obj) || Array.isArray(obj)) return { state: -1, values };
  const proto = Object.getPrototypeOf(obj);
  if (proto !== Object.prototype && proto !== null) return { state: -1, values };
  let state = 1;
  for (const k of Reflect.ownKeys(obj)) {
    if (typeof k !== "string" || !keys.includes(k)) state = -1;
  }
  for (const k of keys) {
    const d = Object.getOwnPropertyDescriptor(obj, k);
    if (d === undefined) continue;
    if (!("value" in d) || d.enumerable !== true || d.value === undefined) {
      values[k] = null;
    } else {
      values[k] = d.value;
    }
  }
  return { state, values };
}

function hashState(h) {
  if (h.length === 0) return 0;
  if (h.length !== 64) return -1;
  let nonzero = false;
  for (let i = 0; i < h.length; i++) {
    const c = h.charCodeAt(i);
    const digit = c >= 48 && c <= 57;
    const alpha = c >= 97 && c <= 102;
    if (!digit && !alpha) return -1;
    if (c !== 48) nonzero = true;
  }
  return nonzero ? 1 : -1;
}

function compareHash(a, aState, b, bState) {
  if (aState === -1 || bState === -1) return -1;
  const ah = aState === 1 ? hashState(a) : 0;
  const bh = bState === 1 ? hashState(b) : 0;
  if (ah === -1 || bh === -1) return -1;
  if (ah === 0 || bh === 0) return 0;
  if (a !== b) return -1;
  return 1;
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function readArtifact(rel) {
  return fs.readFileSync(new URL("../" + rel, import.meta.url));
}

function matchesPin(bytes, pin) {
  if (bytes.length !== pin.bytes) return false;
  if (sha256(bytes) !== pin.sha256) return false;
  return true;
}

function loadPolicy() {
  const wasm = readArtifact("wasm/compiler_autoprize_policy.wasm");
  if (!matchesPin(wasm, AUTOPRIZE_WASM_PIN)) throw new Error("autoprize: WASM integrity mismatch");
  const mod = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(mod).length !== 0) throw new Error("autoprize: WASM imports are forbidden");
  const manifestBytes = readArtifact("wasm/autoprize-manifest.json");
  if (sha256(manifestBytes) !== MANIFEST_SHA256) throw new Error("autoprize: manifest integrity mismatch");
  const manifest = JSON.parse(manifestBytes.toString("utf8"));
  for (const pin of ARTIFACT_PINS) {
    const entry = manifest.artifacts[pin.path];
    if (entry.bytes !== pin.bytes || entry.sha256 !== pin.sha256) throw new Error("autoprize: manifest pin mismatch");
    if (pin.path !== "wasm/compiler_autoprize_policy.wasm") {
      if (!matchesPin(readArtifact(pin.path), pin)) throw new Error("autoprize: source integrity mismatch");
    }
  }
  return new WebAssembly.Instance(mod).exports;
}

function callK3(ex, name, args) {
  const fn = ex[name];
  if (typeof fn !== "function" || fn.length !== args.length) throw new Error("autoprize: policy export mismatch");
  const out = fn(...args);
  if (!isK3(out)) throw new Error("autoprize: invalid K3 output");
  return out;
}

function callMask(ex, name, args) {
  const fn = ex[name];
  if (typeof fn !== "function" || fn.length !== args.length) throw new Error("autoprize: policy export mismatch");
  const out = fn(...args);
  if (!isI32(out) || out < 0) throw new Error("autoprize: invalid reason output");
  return out;
}

function decode(mask) {
  const names = [];
  for (let i = 0; i < REASON_NAMES.length; i++) {
    if (Math.floor(mask / (2 ** i)) % 2 === 1) names.push(REASON_NAMES[i]);
  }
  return Object.freeze(names);
}

function result(verdict, pillars, deniedMask, unknownMask) {
  const reasonMask = (deniedMask | unknownMask) >>> 0;
  return Object.freeze({
    verdict,
    admitted: verdict === 1,
    pillars: Object.freeze(pillars),
    reasonMask,
    deniedMask,
    unknownMask,
    reasons: decode(reasonMask),
  });
}

function failure(reason) {
  return result(-1, { numerical: -1, formal: -1, compiler: -1, memory: -1 }, R[reason], 0);
}

function capitalize(p) {
  return p[0].toUpperCase() + p.slice(1);
}

function evaluate(ex, candidate, context) {
  const top = captureTop(candidate, PILLARS);
  const ctx = capture(context, ["authorizationK3", "currentEpoch", "expectedWitnessHash", "expectedSubjectHash"]);
  let deniedMask = 0;
  let unknownMask = 0;
  let hostK3 = 1;

  const markHost = (s) => {
    if (s === -1) {
      deniedMask |= R.HOST_INVALID_INPUT;
      hostK3 = -1;
    } else if (s === 0) {
      unknownMask |= R.HOST_MISSING_INPUT;
      if (hostK3 !== -1) hostK3 = 0;
    }
  };

  markHost(top.state);
  markHost(ctx.state);

  const pillars = Object.create(null);
  for (const p of PILLARS) {
    const section = capture(top.values[p], fieldsOf(p));
    markHost(section.state);
    const values = section.values;
    const states = section.states;

    if (p === "formal") {
      values.witnessK3 = compareHash(values.witnessHash, states.witnessHash, ctx.values.expectedWitnessHash, ctx.states.expectedWitnessHash);
      values.subjectK3 = compareHash(values.subjectHash, states.subjectHash, ctx.values.expectedSubjectHash, ctx.states.expectedSubjectHash);
      states.witnessK3 = 1;
      states.subjectK3 = 1;
      values.currentEpoch = ctx.values.currentEpoch;
      states.currentEpoch = ctx.states.currentEpoch;
      for (const [a, b] of [["witnessHash", "expectedWitnessHash"], ["subjectHash", "expectedSubjectHash"]]) {
        const sa = states[a] === 1 ? hashState(values[a]) : states[a];
        const sb = ctx.states[b] === 1 ? hashState(ctx.values[b]) : ctx.states[b];
        markHost(sa);
        markHost(sb);
      }
    }

    for (const f of fieldsOf(p)) {
      if (f === "witnessHash" || f === "subjectHash") continue;
      markHost(states[f]);
    }

    const verdicts = [];
    for (const [reason, fn, args] of CHECKS[p]) {
      let inputState = 1;
      for (const a of args) {
        if (states[a] === -1) inputState = -1;
        else if (states[a] !== 1 && inputState !== -1) inputState = 0;
      }
      let v = inputState;
      if (inputState === 1) {
        v = callK3(ex, fn, args.map((a) => values[a]));
      }
      verdicts.push(v);
    }

    let pillar = callK3(ex, "ap" + capitalize(p) + "CombineK3", verdicts);
    deniedMask |= callMask(ex, "ap" + capitalize(p) + "Reasons", [...verdicts, -1]);
    unknownMask |= callMask(ex, "ap" + capitalize(p) + "Reasons", [...verdicts, 0]);

    const rawArgs = [];
    let complete = true;
    for (const c of CHECKS[p]) {
      for (const a of c[2]) {
        if (!rawArgs.includes(a)) rawArgs.push(a);
      }
    }
    for (const a of rawArgs) {
      if (states[a] !== 1) complete = false;
    }
    if (complete) {
      const direct = callK3(ex, "ap" + capitalize(p) + "K3", rawArgs.map((a) => values[a]));
      if (direct !== pillar) throw new Error("autoprize: inconsistent policy output");
    }
    pillar = callK3(ex, "apAndK3", [pillar, section.state]);
    pillars[p] = pillar;
  }

  markHost(ctx.states.authorizationK3);
  markHost(ctx.states.currentEpoch);
  const authorization = ctx.states.authorizationK3 === 1 ? ctx.values.authorizationK3 : ctx.states.authorizationK3;
  if (authorization === -1) deniedMask |= R.AUTHORIZATION;
  else if (authorization !== 1) unknownMask |= R.AUTHORIZATION;

  let verdict = callK3(ex, "apCompositeK3", [authorization, pillars.numerical, pillars.formal, pillars.compiler, pillars.memory]);
  verdict = callK3(ex, "apAndK3", [verdict, hostK3]);
  if (verdict === 1 && (deniedMask !== 0 || unknownMask !== 0)) {
    throw new Error("autoprize: inconsistent admission output");
  }
  if (verdict !== 1 && deniedMask === 0 && unknownMask === 0) {
    throw new Error("autoprize: missing rejection reason");
  }
  return result(verdict, { numerical: pillars.numerical, formal: pillars.formal, compiler: pillars.compiler, memory: pillars.memory }, deniedMask, unknownMask);
}

// Evaluate a candidate before benchmarking. +1 admits only the benchmark.
export function evaluateAutoPrize(candidate, context) {
  let ex;
  try {
    ex = loadPolicy();
  } catch {
    return failure("HOST_INTEGRITY");
  }
  try {
    return evaluate(ex, candidate, context);
  } catch {
    return failure("HOST_EXECUTION");
  } finally {
    if (ex.memory instanceof WebAssembly.Memory) {
      new Uint8Array(ex.memory.buffer).fill(0);
    }
  }
}

// Re-evaluate on every invocation and run the benchmark only after a fresh +1.
export function runAutoPrizeBenchmark(candidate, context, benchmark) {
  const decision = evaluateAutoPrize(candidate, context);
  if (decision.verdict !== 1) {
    return Object.freeze({ decision, executed: false });
  }
  if (typeof benchmark !== "function" || isProxy(benchmark)) {
    return Object.freeze({ decision: failure("HOST_INVALID_INPUT"), executed: false });
  }
  return Object.freeze({ decision, executed: true, result: benchmark() });
}
