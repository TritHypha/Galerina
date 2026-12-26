// property-testing.mjs — RD-3981 deterministic property-based testing runner paired
// with @galerina/mutation-testing.
// Pure pinned zero-import property_testing.wasm K3 policy + deterministic seeded
// SplitMix32 / Mulberry32 generators (no Math.random) + deterministic shrinking to
// minimal counterexamples + reproducible seed replay receipts + live cross-slice
// K3 property verification against the pinned Slices 1-4 WASM artifacts.
// Zero external deps, zero packages-ts imports, zero JS regexes, zero Set/Map.

import crypto from "node:crypto";
import fs from "node:fs";

export const K3_ALLOW = 1;
export const K3_UNKNOWN = 0;
export const K3_DENY = -1;

// Pinned property_testing.wasm identity (size + SHA-256), verified on every load.
export const PROPERTY_WASM_PIN = Object.freeze({
  file: "property_testing.wasm",
  bytes: 1334,
  sha256: "5843c1559754decdfffa13c3b2bf476dea4f9cb0d470296ae36ac60001297531",
  imports: 0,
});

// Pinned Slices 1-4 zero-import WASM artifacts (packages/fungi/memory/wasm).
export const SLICE_WASM_PINS = Object.freeze({
  owner_journal: Object.freeze({
    slice: "Slice 1 (RD-3976 WAL crash recovery + RD-3979 hash-chained journal)",
    url: "../../../memory/wasm/owner_journal.wasm",
    bytes: 2355,
    sha256: "9ce9b3929ee7e29a499ff4f7b9437271ee323aa0b19f28d8796eb5ef51d705b7",
  }),
  unified_allocation_ownership: Object.freeze({
    slice: "Slice 2 (RD-3978 fencing tokens + RD-3980 idempotency)",
    url: "../../../memory/wasm/unified_allocation_ownership.wasm",
    bytes: 2888,
    sha256: "d8c8f32e435a833d0ec338cc3257eed8a56d80862a646278ec0d8f2b456ba1aa",
  }),
  secret_zeroization: Object.freeze({
    slice: "Slice 3 (RD-3986 runtime secret zeroization)",
    url: "../../../memory/wasm/secret_zeroization.wasm",
    bytes: 1915,
    sha256: "4c8145a3fd5b31d77cb3502e01fac655dce4f193b10bdee6308c2d4eab6c3d56",
  }),
  two_phase_commit: Object.freeze({
    slice: "Slice 4 (RD-3977 two-phase commit in-doubt refusal)",
    url: "../../../memory/wasm/two_phase_commit.wasm",
    bytes: 3024,
    sha256: "1b560376578b261e9a75800cba7f77b4b97fe47a541a71f9bc815decb96be217",
  }),
});

const I32_MIN = -2147483648;
const I32_MAX = 2147483647;

export function sha256Hex(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

export function isSafeI32(value) {
  return typeof value === "number" && Number.isInteger(value) && !Object.is(value, -0) && value >= I32_MIN && value <= I32_MAX;
}

function isK3(v) {
  return v === -1 || v === 0 || v === 1;
}

function instantiateZeroImport(bytes, label) {
  const mod = new WebAssembly.Module(bytes);
  const importCount = WebAssembly.Module.imports(mod).length;
  if (importCount !== 0) {
    throw new Error("property-testing: " + label + " must have zero imports (found " + importCount + ")");
  }
  return new WebAssembly.Instance(mod).exports;
}

function scrub(exportsObj) {
  if (exportsObj && exportsObj.memory instanceof WebAssembly.Memory) {
    new Uint8Array(exportsObj.memory.buffer).fill(0);
  }
}

let policyExports = null;

function loadPolicy() {
  if (policyExports !== null) {
    return policyExports;
  }
  const bytes = fs.readFileSync(new URL("../wasm/property_testing.wasm", import.meta.url));
  if (bytes.length !== PROPERTY_WASM_PIN.bytes) {
    throw new Error("property-testing: property_testing.wasm size pin mismatch");
  }
  if (sha256Hex(bytes) !== PROPERTY_WASM_PIN.sha256) {
    throw new Error("property-testing: property_testing.wasm SHA-256 pin mismatch");
  }
  policyExports = instantiateZeroImport(bytes, "property_testing.wasm");
  return policyExports;
}

export function callPropertyPolicy(fnName, args) {
  const ex = loadPolicy();
  const fn = ex[fnName];
  if (typeof fn !== "function") {
    throw new Error("property-testing: unknown policy export " + String(fnName));
  }
  if (!Array.isArray(args) || fn.length !== args.length) {
    throw new Error("property-testing: arity mismatch for " + String(fnName));
  }
  for (const a of args) {
    if (!isSafeI32(a)) {
      return K3_UNKNOWN;
    }
  }
  try {
    const out = fn(...args);
    if (!isSafeI32(out)) {
      return K3_UNKNOWN;
    }
    return out;
  } finally {
    scrub(ex);
  }
}

export const propertyPolicy = Object.freeze({
  isBinaryFlag: (v) => callPropertyPolicy("ptIsBinaryFlag", [v]),
  isK3Code: (v) => callPropertyPolicy("ptIsK3Code", [v]),
  k3And: (a, b) => callPropertyPolicy("ptK3And", [a, b]),
  runBudgetK3: (seedEvidence, casesRequested, minCases, maxCases) =>
    callPropertyPolicy("ptRunBudgetK3", [seedEvidence, casesRequested, minCases, maxCases]),
  foldCaseK3: (accK3, caseK3) => callPropertyPolicy("ptFoldCaseK3", [accK3, caseK3]),
  propertyVerdictK3: (budgetK3, casesRun, minCases, verifiedCount, falsifiedCount, unknownCount) =>
    callPropertyPolicy("ptPropertyVerdictK3", [budgetK3, casesRun, minCases, verifiedCount, falsifiedCount, unknownCount]),
  shrinkAcceptK3: (originalComplexity, candidateComplexity, candidateVerdictK3, originalFalsified) =>
    callPropertyPolicy("ptShrinkAcceptK3", [originalComplexity, candidateComplexity, candidateVerdictK3, originalFalsified]),
  seedReplayK3: (seedMatch, caseCountMatch, traceDigestMatch) =>
    callPropertyPolicy("ptSeedReplayK3", [seedMatch, caseCountMatch, traceDigestMatch]),
  propertyMutationGateK3: (propertyVerdictK3, mutationAdmissionK3, killRateBps, thresholdBps, survivingCritical) =>
    callPropertyPolicy("ptPropertyMutationGateK3", [propertyVerdictK3, mutationAdmissionK3, killRateBps, thresholdBps, survivingCritical]),
});

// ---------------------------------------------------------------------------
// Deterministic seeded PRNGs (32-bit integer arithmetic only).
// ---------------------------------------------------------------------------

export function splitMix32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x9e3779b9) >>> 0;
    let z = state;
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad) >>> 0;
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97) >>> 0;
    return (z ^ (z >>> 15)) >>> 0;
  };
}

export function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

export function createRng(seed, algorithm) {
  if (!isSafeI32(seed)) {
    throw new Error("property-testing: seed must be a safe i32");
  }
  if (algorithm === "splitmix32") {
    return splitMix32(seed);
  }
  if (algorithm === "mulberry32") {
    return mulberry32(seed);
  }
  throw new Error("property-testing: unknown PRNG algorithm " + String(algorithm));
}

// Uniform integer in [lo, hi] via rejection sampling (deterministic, unbiased).
export function genInt(next, lo, hi) {
  if (!isSafeI32(lo) || !isSafeI32(hi) || lo > hi) {
    throw new Error("property-testing: invalid generator range");
  }
  const span = hi - lo + 1;
  if (span > 4294967296) {
    throw new Error("property-testing: generator range too wide");
  }
  const limit = Math.floor(4294967296 / span) * span;
  let x = next();
  let guard = 0;
  while (x >= limit && guard < 1024) {
    x = next();
    guard = guard + 1;
  }
  if (x >= limit) {
    return lo;
  }
  return lo + (x % span);
}

export function genTuple(next, ranges) {
  const out = [];
  for (const r of ranges) {
    out.push(genInt(next, r[0], r[1]));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Complexity and deterministic shrinking.
// ---------------------------------------------------------------------------

export function tupleComplexity(tuple) {
  let c = 0;
  for (const v of tuple) {
    const a = v < 0 ? -v : v;
    c = c + (a > 1000000 ? 1000000 : a);
  }
  return c;
}

function shrinkCandidatesFor(v) {
  const out = [];
  if (v === 0) {
    return out;
  }
  out.push(0);
  const half = v < 0 ? -Math.floor(-v / 2) : Math.floor(v / 2);
  if (half !== 0 && half !== v) {
    out.push(half);
  }
  if (v > 0) {
    out.push(v - 1);
  } else {
    out.push(v + 1);
    out.push(-v);
  }
  const uniq = [];
  for (const c of out) {
    if (c !== v && !uniq.includes(c)) {
      uniq.push(c);
    }
  }
  return uniq;
}

// Deterministic greedy shrink. evaluate(tuple) -> K3 case verdict.
// A candidate is accepted only when the pinned WASM shrink gate returns +1.
export function shrinkCounterexample(original, evaluate, maxSteps) {
  let current = original.slice();
  const originalFalsified = evaluate(current) === K3_DENY ? 1 : 0;
  let steps = 0;
  let accepted = 0;
  let improved = true;
  const limit = isSafeI32(maxSteps) && maxSteps > 0 ? maxSteps : 10000;
  while (improved && steps < limit) {
    improved = false;
    for (let i = 0; i < current.length; i++) {
      const candidates = shrinkCandidatesFor(current[i]);
      for (const cand of candidates) {
        if (steps >= limit) {
          break;
        }
        steps = steps + 1;
        const trial = current.slice();
        trial[i] = cand;
        const verdict = evaluate(trial);
        const gate = propertyPolicy.shrinkAcceptK3(
          tupleComplexity(current),
          tupleComplexity(trial),
          isK3(verdict) ? verdict : 0,
          originalFalsified,
        );
        if (gate === K3_ALLOW) {
          current = trial;
          accepted = accepted + 1;
          improved = true;
          break;
        }
      }
    }
  }
  return Object.freeze({
    counterexample: Object.freeze(current.slice()),
    complexity: tupleComplexity(current),
    steps,
    acceptedShrinks: accepted,
    originalFalsified,
  });
}

// ---------------------------------------------------------------------------
// Property runner with seed replay receipts.
// ---------------------------------------------------------------------------

function traceDigest(seed, algorithm, cases) {
  const h = crypto.createHash("sha256");
  h.update(String(seed) + "|" + algorithm);
  for (const c of cases) {
    h.update("|" + c.join(","));
  }
  return h.digest("hex");
}

export function runProperty(spec) {
  const seed = spec.seed;
  const algorithm = spec.algorithm === undefined ? "splitmix32" : spec.algorithm;
  const cases = spec.cases;
  const minCases = spec.minCases;
  const maxCases = spec.maxCases === undefined ? 1000000 : spec.maxCases;
  const seedEvidence = isSafeI32(seed) ? 1 : 0;
  const budgetK3 = propertyPolicy.runBudgetK3(seedEvidence, cases, minCases, maxCases);
  const generated = [];
  let verified = 0;
  let falsified = 0;
  let unknown = 0;
  let fold = 1;
  let firstFailure = null;
  let firstFailureIndex = -1;
  if (budgetK3 === K3_ALLOW) {
    const next = createRng(seed, algorithm);
    for (let i = 0; i < cases; i++) {
      const tuple = spec.generate(next, i);
      generated.push(tuple.slice());
      let verdict = spec.evaluate(tuple);
      if (!isK3(verdict)) {
        verdict = K3_UNKNOWN;
      }
      fold = propertyPolicy.foldCaseK3(fold, verdict);
      if (verdict === K3_ALLOW) {
        verified = verified + 1;
      } else if (verdict === K3_DENY) {
        falsified = falsified + 1;
        if (firstFailure === null) {
          firstFailure = tuple.slice();
          firstFailureIndex = i;
        }
      } else {
        unknown = unknown + 1;
      }
    }
  }
  const casesRun = generated.length;
  const counted = propertyPolicy.propertyVerdictK3(budgetK3, casesRun, minCases, verified, falsified, unknown);
  // Deny-dominant combination of the counted verdict and the per-case fold.
  let verdictK3 = counted;
  if (budgetK3 === K3_ALLOW) {
    verdictK3 = propertyPolicy.k3And(counted, fold);
    if (counted === K3_DENY || fold === K3_DENY) {
      verdictK3 = K3_DENY;
    }
  }
  let shrunk = null;
  if (firstFailure !== null) {
    shrunk = shrinkCounterexample(firstFailure, spec.evaluate, spec.maxShrinkSteps);
  }
  const digest = traceDigest(seed, algorithm, generated);
  const receipt = Object.freeze({
    property: String(spec.name),
    seed,
    algorithm,
    casesRequested: cases,
    casesRun,
    minCases,
    budgetK3,
    verified,
    falsified,
    unknown,
    foldK3: fold,
    verdictK3,
    traceSha256: digest,
    firstFailureIndex,
    counterexample: firstFailure === null ? null : Object.freeze(firstFailure.slice()),
    shrunkCounterexample: shrunk === null ? null : shrunk.counterexample,
    shrunkComplexity: shrunk === null ? null : shrunk.complexity,
    shrinkSteps: shrunk === null ? 0 : shrunk.steps,
  });
  return receipt;
}

// Replay a receipt: regenerate from the recorded seed and compare.
export function replayReceipt(spec, receipt) {
  const again = runProperty(spec);
  const seedMatch = again.seed === receipt.seed ? 1 : -1;
  const countMatch = again.casesRun === receipt.casesRun ? 1 : -1;
  const digestMatch = again.traceSha256 === receipt.traceSha256 && again.verdictK3 === receipt.verdictK3 ? 1 : -1;
  return Object.freeze({
    replayK3: propertyPolicy.seedReplayK3(seedMatch, countMatch, digestMatch),
    replay: again,
  });
}

// ---------------------------------------------------------------------------
// Pinned slice WASM loading.
// ---------------------------------------------------------------------------

export function loadSliceExports(name, overrideBytes) {
  const pin = SLICE_WASM_PINS[name];
  if (!pin) {
    throw new Error("property-testing: unknown slice artifact " + String(name));
  }
  const bytes = overrideBytes === undefined ? fs.readFileSync(new URL(pin.url, import.meta.url)) : overrideBytes;
  if (overrideBytes === undefined) {
    if (bytes.length !== pin.bytes) {
      throw new Error("property-testing: " + name + ".wasm size pin mismatch");
    }
    if (sha256Hex(bytes) !== pin.sha256) {
      throw new Error("property-testing: " + name + ".wasm SHA-256 pin mismatch");
    }
  }
  return instantiateZeroImport(bytes, name + ".wasm");
}

export function loadAllSlices() {
  return Object.freeze({
    owner_journal: loadSliceExports("owner_journal"),
    unified_allocation_ownership: loadSliceExports("unified_allocation_ownership"),
    secret_zeroization: loadSliceExports("secret_zeroization"),
    two_phase_commit: loadSliceExports("two_phase_commit"),
  });
}

function callSlice(exportsObj, fnName, args) {
  const fn = exportsObj[fnName];
  if (typeof fn !== "function" || fn.length !== args.length) {
    return K3_UNKNOWN;
  }
  for (const a of args) {
    if (!isSafeI32(a)) {
      return K3_UNKNOWN;
    }
  }
  try {
    const out = fn(...args);
    return isSafeI32(out) ? out : K3_UNKNOWN;
  } catch {
    return K3_UNKNOWN;
  } finally {
    scrub(exportsObj);
  }
}

// ---------------------------------------------------------------------------
// Cross-slice property catalogue.
// Each property: generate seeded tuples; evaluate returns +1 when the invariant
// holds for that case, -1 when a counterexample is found, 0 when unverifiable.
// ---------------------------------------------------------------------------

const K3S = Object.freeze([-1, 0, 1]);
const WIDE = Object.freeze([-3, 3]);

function holds(cond) {
  return cond ? K3_ALLOW : K3_DENY;
}

function algebraicProperties(label, andFn, orFn) {
  const props = [];
  props.push({
    name: label + ":k3-and-deny-dominance",
    ranges: [WIDE, WIDE],
    evaluate: (t) => {
      const a = t[0];
      const b = t[1];
      if (!isK3(a) || !isK3(b)) {
        return K3_ALLOW;
      }
      if (a === -1 || b === -1) {
        return holds(andFn(a, b) === -1);
      }
      return K3_ALLOW;
    },
  });
  props.push({
    name: label + ":k3-unknown-propagation",
    ranges: [WIDE, WIDE],
    evaluate: (t) => {
      const a = t[0];
      const b = t[1];
      if (!isK3(a) || !isK3(b)) {
        return K3_ALLOW;
      }
      if ((a === 0 && b !== -1) || (b === 0 && a !== -1)) {
        return holds(andFn(a, b) === 0);
      }
      return K3_ALLOW;
    },
  });
  props.push({
    name: label + ":k3-and-idempotence-commutativity",
    ranges: [WIDE, WIDE],
    evaluate: (t) => {
      const a = t[0];
      const b = t[1];
      if (!isK3(a) || !isK3(b)) {
        return K3_ALLOW;
      }
      return holds(andFn(a, a) === a && andFn(a, b) === andFn(b, a));
    },
  });
  props.push({
    name: label + ":k3-and-associativity",
    ranges: [WIDE, WIDE, WIDE],
    evaluate: (t) => {
      const a = t[0];
      const b = t[1];
      const c = t[2];
      if (!isK3(a) || !isK3(b) || !isK3(c)) {
        return K3_ALLOW;
      }
      return holds(andFn(andFn(a, b), c) === andFn(a, andFn(b, c)));
    },
  });
  props.push({
    name: label + ":k3-monotonicity",
    ranges: [WIDE, WIDE, WIDE, WIDE],
    evaluate: (t) => {
      const a = t[0];
      const b = t[1];
      const a2 = t[2];
      const b2 = t[3];
      if (!isK3(a) || !isK3(b) || !isK3(a2) || !isK3(b2)) {
        return K3_ALLOW;
      }
      if (a <= a2 && b <= b2) {
        return holds(andFn(a, b) <= andFn(a2, b2));
      }
      return K3_ALLOW;
    },
  });
  props.push({
    name: label + ":k3-out-of-domain-never-allows",
    ranges: [WIDE, WIDE],
    evaluate: (t) => {
      const a = t[0];
      const b = t[1];
      if (isK3(a) && isK3(b)) {
        return K3_ALLOW;
      }
      const r = andFn(a, b);
      if (orFn !== null && orFn(a, b) === K3_ALLOW) {
        return K3_DENY;
      }
      return holds(r !== K3_ALLOW);
    },
  });
  if (orFn !== null) {
    props.push({
      name: label + ":k3-or-allow-dominance-de-morgan",
      ranges: [WIDE, WIDE],
      evaluate: (t) => {
        const a = t[0];
        const b = t[1];
        if (!isK3(a) || !isK3(b)) {
          return K3_ALLOW;
        }
        if ((a === 1 || b === 1) && orFn(a, b) !== 1) {
          return K3_DENY;
        }
        return holds(orFn(a, b) === orFn(b, a));
      },
    });
  }
  return props;
}

export function buildCrossSliceProperties(slices) {
  const oj = slices.owner_journal;
  const uao = slices.unified_allocation_ownership;
  const sz = slices.secret_zeroization;
  const tpc = slices.two_phase_commit;
  const props = [];

  // Algebraic Kleene K3 laws across the slice K3 combinators.
  for (const p of algebraicProperties("slice1-journal", (a, b) => callSlice(oj, "journalSetCombineK3", [a, b]), null)) props.push(p);
  for (const p of algebraicProperties("slice2-uao", (a, b) => callSlice(uao, "uaoK3And", [a, b]), null)) props.push(p);
  for (const p of algebraicProperties("slice3-sz", (a, b) => callSlice(sz, "szK3And", [a, b]), (a, b) => callSlice(sz, "szK3Or", [a, b]))) props.push(p);
  for (const p of algebraicProperties("slice4-tpc", (a, b) => callSlice(tpc, "tpcK3And", [a, b]), (a, b) => callSlice(tpc, "tpcK3Or", [a, b]))) props.push(p);
  for (const p of algebraicProperties("rd3981-policy", (a, b) => propertyPolicy.k3And(a, b), null)) props.push(p);

  // RD-3978 fencing-token monotonicity and strict non-regression.
  props.push({
    name: "rd3978:fencing-non-regression-always-denies",
    ranges: [[-2, 40], [-2, 40], [-1, 1], [-1, 1], [0, 3], [0, 3], [-1, 1]],
    evaluate: (t) => {
      if (t[2] === 1 && t[3] === 1 && t[0] <= t[1]) {
        return holds(callSlice(uao, "uaoFencingTokenK3", t) === -1);
      }
      return K3_ALLOW;
    },
  });
  props.push({
    name: "rd3978:fencing-allow-requires-strict-increase",
    ranges: [[-2, 40], [-2, 40], [-1, 1], [-1, 1], [0, 3], [0, 3], [-1, 1]],
    evaluate: (t) => {
      const r = callSlice(uao, "uaoFencingTokenK3", t);
      if (r !== 1) {
        return K3_ALLOW;
      }
      return holds(t[0] > t[1] && t[0] >= 1 && t[1] >= 0 && t[2] === 1 && t[3] === 1 && t[4] === t[5] && t[6] === 1);
    },
  });
  props.push({
    name: "rd3978:fencing-monotone-in-high-water",
    ranges: [[1, 40], [0, 40], [0, 40]],
    evaluate: (t) => {
      const token = t[0];
      const hwLow = Math.min(t[1], t[2]);
      const hwHigh = Math.max(t[1], t[2]);
      const low = callSlice(uao, "uaoFencingTokenK3", [token, hwLow, 1, 1, 1, 1, 1]);
      const high = callSlice(uao, "uaoFencingTokenK3", [token, hwHigh, 1, 1, 1, 1, 1]);
      return holds(high <= low);
    },
  });

  // RD-3980 idempotency apply-once conservation.
  props.push({
    name: "rd3980:already-refunded-never-allows-apply",
    ranges: [[-1, 1], [-1, 1], [0, 1], [-1, 2], [-1, 2], [-1, 1], [-1, 1], [-1, 1], [1, 3], [-1, 1], [0, 1]],
    evaluate: (t) => {
      const alreadyRefunded = t[8];
      if (alreadyRefunded === 0) {
        return K3_ALLOW;
      }
      const action = callSlice(uao, "uaoIdempotencyAction", [t[0], t[1], t[2], t[3], t[4], t[5], alreadyRefunded, t[6], t[7]]);
      const apply = callSlice(uao, "uaoIdempotencyApplyK3", [action]);
      const fenced = callSlice(uao, "uaoFencedIdempotentGateK3", [t[9], action]);
      return holds(apply !== 1 && fenced !== 1);
    },
  });
  props.push({
    name: "rd3980:duplicate-replay-never-double-credits",
    ranges: [[-1, 1], [-1, 1], [-2, 2], [-2, 2], [-2, 2], [0, 1], [-1, 1], [0, 1]],
    evaluate: (t) => {
      const action = callSlice(uao, "uaoIdempotencyAction", [t[0], t[1], 1, t[2], t[3], t[4], t[5], t[6], t[7]]);
      const apply = callSlice(uao, "uaoIdempotencyApplyK3", [action]);
      if (action === 1) {
        return K3_DENY;
      }
      return holds(apply !== 1);
    },
  });
  props.push({
    name: "rd3980:apply-once-only-for-action-1",
    ranges: [[-3, 4]],
    evaluate: (t) => {
      const apply = callSlice(uao, "uaoIdempotencyApplyK3", [t[0]]);
      if (apply === 1) {
        return holds(t[0] === 1);
      }
      return K3_ALLOW;
    },
  });

  // RD-3986 secret zeroization invariant.
  props.push({
    name: "rd3986:unverified-or-residual-wipe-never-releases",
    ranges: [[-1, 5], [-1, 2], [-1, 2], [-1, 2]],
    evaluate: (t) => {
      const r = callSlice(sz, "szReleaseReuseGateK3", t);
      if (r !== 1) {
        return K3_ALLOW;
      }
      return holds(t[0] === 3 && t[1] === 1 && t[2] === 1 && t[3] === 1);
    },
  });
  props.push({
    name: "rd3986:residual-or-partial-wipe-verify-denies",
    ranges: [[0, 4], [1, 64], [0, 64], [0, 64], [-1, 4], [-1, 1], [-1, 1], [-1, 1], [-1, 1]],
    evaluate: (t) => {
      const residual = t[4] > 0;
      const partial = (t[5] === 1 && t[2] !== t[1]) || (t[6] === 1 && t[3] !== t[1]);
      if (!residual && !partial) {
        return K3_ALLOW;
      }
      return holds(callSlice(sz, "szWipeVerifyGateK3", t) === -1);
    },
  });
  props.push({
    name: "rd3986:tainted-deny-is-strictly-terminal",
    ranges: [[-1, 6]],
    evaluate: (t) => {
      const transition = callSlice(sz, "szStateTransitionK3", [4, t[0]]);
      const release = callSlice(sz, "szReleaseReuseGateK3", [4, 1, 1, 1]);
      return holds(transition === -1 && release === -1);
    },
  });

  // RD-3977 2PC in-doubt refusal invariant.
  props.push({
    name: "rd3977:missing-vote-or-in-doubt-never-commits",
    ranges: [[1, 8], [0, 8], [0, 2], [0, 3], [0, 3], [0, 3], [-1, 1], [-1, 1], [-1, 1], [0, 1]],
    evaluate: (t) => {
      const incomplete = t[3] > 0 || t[4] > 0 || t[5] > 0 || t[1] !== t[0];
      if (!incomplete) {
        return K3_ALLOW;
      }
      return holds(callSlice(tpc, "tpcPrepareQuorumGateK3", t) !== 1);
    },
  });
  props.push({
    name: "rd3977:in-doubt-state-never-authorizes-unverified-commit",
    ranges: [[2, 3], [0, 5], [-1, 5], [-1, 1], [-1, 1], [-1, 1], [-1, 1], [-1, 1]],
    evaluate: (t) => {
      const r = callSlice(tpc, "tpcInDoubtRefusalK3", t);
      if (r !== 1) {
        return K3_ALLOW;
      }
      const verifiedCommitPath = t[1] === 5 && (t[2] === 4 || t[2] === 5) && t[3] === 1 && t[4] === 1 && t[5] === 1 && t[6] === 1 && t[7] === 1;
      return holds(verifiedCommitPath);
    },
  });
  props.push({
    name: "rd3977:conflicting-decision-always-denies",
    ranges: [[-1, 6], [-1, 6], [0, 4], [0, 4]],
    evaluate: (t) => {
      const valid = (d) => d === 0 || d === 4 || d === 5;
      if (!valid(t[0]) || !valid(t[1]) || t[1] === 0 || t[2] < 1 || t[3] < 1 || t[0] === 0) {
        return K3_ALLOW;
      }
      if (t[0] !== t[1] || t[2] !== t[3]) {
        return holds(callSlice(tpc, "tpcConflictDecisionK3", t) === -1);
      }
      return K3_ALLOW;
    },
  });

  // Slice 1: WAL / hash-chain deny dominance.
  props.push({
    name: "rd3979:hash-chain-mismatch-always-denies",
    ranges: [[0, 6], [0, 6], [-1, 1], [-1, 1], [-1, 1], [-1, 1]],
    evaluate: (t) => {
      if ((t[0] === 0 && t[2] === -1) || t[3] === -1 || t[4] === -1 || t[5] === -1 || t[0] !== t[1]) {
        return holds(callSlice(oj, "journalHashChainStepK3", t) === -1);
      }
      return K3_ALLOW;
    },
  });
  props.push({
    name: "rd3976:torn-or-corrupt-wal-always-denies",
    ranges: [[-1, 6], [-1, 1], [-1, 1], [-1, 1]],
    evaluate: (t) => {
      if (t[0] === 4 || t[0] === 5 || t[0] < 1 || t[0] > 5) {
        return holds(callSlice(oj, "journalWalRecoveryEntryK3", t) === -1);
      }
      return K3_ALLOW;
    },
  });
  // Deterministic boundary corpus: each property first evaluates explicit edge tuples so
  // boundary faults (e.g. fencingToken == highWaterToken) are always exercised, independent
  // of the seeded random stream. Boundary tuples count toward casesRun.
  const boundary = {
    k3: [[-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1], [0, 0], [-2, 1], [1, 3]],
    fencing: [[5, 5, 1, 1, 1, 1, 1], [0, 0, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 1, 1], [6, 5, 1, 1, 1, 1, 1], [5, 6, 1, 1, 1, 1, 1], [5, 5, 1, 1, 1, 2, 1], [5, 5, 0, 1, 1, 1, 1]],
    fencingAllow: [[6, 5, 1, 1, 1, 1, 1], [5, 5, 1, 1, 1, 1, 1], [1, 0, 1, 1, 1, 1, 1]],
    fencingMono: [[5, 5, 5], [5, 4, 5], [5, 0, 6], [7, 7, 8]],
    refunded: [[1, 1, 0, 1, 1, 1, 1, 1, 0, 1, 1], [1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 1], [1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1], [1, 1, 1, 1, 1, 1, 1, 0, 2, 1, 1]],
    duplicate: [[1, 1, 1, 1, 1, 0, 1, 0], [1, 1, 1, 1, 1, 1, 1, 0], [1, 1, -1, 1, 1, 0, 1, 0]],
    apply: [[1], [2], [0], [-1], [3]],
    release: [[3, 1, 1, 1], [4, 1, 1, 1], [2, 1, 1, 1], [3, 0, 1, 1], [3, 1, 0, 1], [3, 1, 1, 0]],
    wipe: [[2, 8, 8, 8, 0, 1, 1, 1, 1], [2, 8, 8, 8, 1, 1, 1, 1, 1], [2, 8, 7, 8, 0, 1, 1, 1, 1], [2, 8, 8, 7, 0, 1, 1, 1, 1]],
    tainted: [[0], [1], [2], [3], [4], [5]],
    quorum: [[3, 3, 0, 0, 0, 0, 1, 1, 1, 0], [3, 2, 0, 0, 1, 0, 1, 1, 1, 0], [3, 2, 0, 1, 0, 0, 1, 1, 1, 0], [3, 2, 0, 0, 0, 1, 1, 1, 1, 0], [3, 2, 1, 0, 0, 0, 1, 1, 1, 0]],
    indoubt: [[3, 0, 0, 0, 0, 0, 0, 0], [3, 3, 4, 1, 1, 1, 1, 1], [3, 5, 0, 1, 1, 1, 1, 1], [3, 5, 4, 1, 1, 1, 1, 1], [3, 5, 4, 0, 1, 1, 1, 1], [2, 5, 5, 1, 1, 1, 1, 1]],
    conflict: [[4, 5, 1, 1], [5, 4, 1, 1], [4, 4, 1, 2], [4, 4, 1, 1], [0, 4, 1, 1]],
    chain: [[0, 0, -1, 1, 1, 1], [1, 1, -1, 1, 1, 1], [1, 2, 1, 1, 1, 1], [1, 1, 1, -1, 1, 1], [1, 1, 1, 1, -1, 1], [1, 1, 1, 1, 1, -1]],
    wal: [[4, 1, 1, 1], [5, 1, 1, 1], [2, 1, 1, 1], [1, 1, 1, 1], [0, 1, 1, 1]],
  };
  const byName = {
    'rd3978:fencing-non-regression-always-denies': boundary.fencing,
    'rd3978:fencing-allow-requires-strict-increase': boundary.fencingAllow,
    'rd3978:fencing-monotone-in-high-water': boundary.fencingMono,
    'rd3980:already-refunded-never-allows-apply': boundary.refunded,
    'rd3980:duplicate-replay-never-double-credits': boundary.duplicate,
    'rd3980:apply-once-only-for-action-1': boundary.apply,
    'rd3986:unverified-or-residual-wipe-never-releases': boundary.release,
    'rd3986:residual-or-partial-wipe-verify-denies': boundary.wipe,
    'rd3986:tainted-deny-is-strictly-terminal': boundary.tainted,
    'rd3977:missing-vote-or-in-doubt-never-commits': boundary.quorum,
    'rd3977:in-doubt-state-never-authorizes-unverified-commit': boundary.indoubt,
    'rd3977:conflicting-decision-always-denies': boundary.conflict,
    'rd3979:hash-chain-mismatch-always-denies': boundary.chain,
    'rd3976:torn-or-corrupt-wal-always-denies': boundary.wal,
  };
  for (const p of props) {
    const b = byName[p.name] === undefined ? boundary.k3 : byName[p.name];
    p.boundary = Object.freeze(b.map((t) => Object.freeze(t.slice())));
  }
  return Object.freeze(props.map((p) => Object.freeze(p)));
}

export function makeSpec(prop, seed, cases, algorithm) {
  return {
    name: prop.name,
    seed,
    algorithm: algorithm === undefined ? "splitmix32" : algorithm,
    cases,
    minCases: Math.min(cases, 100),
    generate: (next, i) => (prop.boundary !== undefined && i < prop.boundary.length ? prop.boundary[i].slice() : genTuple(next, prop.ranges)),
    evaluate: prop.evaluate,
  };
}

export function runCrossSliceSuite(options) {
  const opts = options === undefined ? {} : options;
  const seed = opts.seed === undefined ? 0x5eed3981 : opts.seed;
  const cases = opts.cases === undefined ? 400 : opts.cases;
  const slices = opts.slices === undefined ? loadAllSlices() : opts.slices;
  const props = buildCrossSliceProperties(slices);
  const receipts = [];
  let suiteFold = 1;
  for (let i = 0; i < props.length; i++) {
    const propSeed = (seed + Math.imul(i + 1, 0x9e3779b1)) | 0;
    const receipt = runProperty(makeSpec(props[i], propSeed, cases, i % 2 === 0 ? "splitmix32" : "mulberry32"));
    receipts.push(receipt);
    if (receipt.verdictK3 === K3_DENY || suiteFold === K3_DENY) {
      suiteFold = K3_DENY;
    } else if (receipt.verdictK3 !== K3_ALLOW || suiteFold !== K3_ALLOW) {
      suiteFold = K3_UNKNOWN;
    }
  }
  return Object.freeze({
    seed,
    cases,
    propertyCount: props.length,
    suiteVerdictK3: suiteFold,
    receipts: Object.freeze(receipts),
  });
}