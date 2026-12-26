// optargus.mjs - Zero-trust FrontierOR OptArgus model and benchmark admission host.
// Source checklists: arXiv 2605.11738 and arXiv 1705.06058 (not ingested RDs).
// The context must be supplied by the trusted caller, separately from the candidate.
// Every evaluation reloads and verifies the pinned artifacts; no authorization is cached.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";

export const OPTARGUS_WASM_PIN = Object.freeze({
  file: "compiler_optargus_policy.wasm",
  bytes: 2564,
  sha256: "1a6f0324ca091f3de707e32378736831f850154fcb5aa6eb83157fce20492962",
  imports: 0,
});

const ARTIFACT_PINS = Object.freeze([
  Object.freeze({ path: "src/compiler_optargus_policy.fungi", bytes: 11667, sha256: "524c0aa3792e5b5047ce84c4e6b1a22ea22d6d740f4dc5ab50807668e8c92521" }),
  Object.freeze({ path: "wasm/compiler_optargus_policy.wat", bytes: 25295, sha256: "94e61fab7420cf367074564fdb377d86c87b3cbfabbaedffd2a8785a25755b8c" }),
  Object.freeze({ path: "wasm/compiler_optargus_policy.wasm", bytes: OPTARGUS_WASM_PIN.bytes, sha256: OPTARGUS_WASM_PIN.sha256 }),
]);
const MANIFEST_SHA256 = "d023a432270f5b2c3ca320fefdd25f3c8e5d9efb09511a4214ab08324e949b0d";

const REASON_NAMES = [
  "MODEL_OBJECTIVE", "MODEL_VARIABLES", "MODEL_CONSTRAINTS", "MODEL_IMPLEMENTATION",
  "MODEL_FEASIBILITY", "MODEL_AUDIT", "MODEL_EPOCH", "BENCHMARK_BINDING",
  "BENCHMARK_SPLIT", "BENCHMARK_SEEDS", "BENCHMARK_FREEZE", "BENCHMARK_RUNS",
  "BENCHMARK_IMPROVEMENT", "AUTHORIZATION", "CORRECTION_WITNESS",
  "HOST_INVALID_INPUT", "HOST_MISSING_INPUT", "HOST_INTEGRITY", "HOST_EXECUTION",
];
const reasonTable = Object.create(null);
for (let i = 0; i < REASON_NAMES.length; i++) reasonTable[REASON_NAMES[i]] = 2 ** i;
export const OPTARGUS_REASONS = Object.freeze(reasonTable);
const R = OPTARGUS_REASONS;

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
  const wasm = readArtifact("wasm/compiler_optargus_policy.wasm");
  if (!matchesPin(wasm, OPTARGUS_WASM_PIN)) throw new Error("optargus: WASM integrity mismatch");
  const mod = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(mod).length !== 0) throw new Error("optargus: WASM imports are forbidden");
  const manifestBytes = readArtifact("wasm/optargus-manifest.json");
  if (sha256(manifestBytes) !== MANIFEST_SHA256) throw new Error("optargus: manifest integrity mismatch");
  const manifest = JSON.parse(manifestBytes.toString("utf8"));
  for (const pin of ARTIFACT_PINS) {
    const entry = manifest.artifacts[pin.path];
    if (entry.bytes !== pin.bytes || entry.sha256 !== pin.sha256) throw new Error("optargus: manifest pin mismatch");
    if (pin.path !== "wasm/compiler_optargus_policy.wasm") {
      if (!matchesPin(readArtifact(pin.path), pin)) throw new Error("optargus: source integrity mismatch");
    }
  }
  return new WebAssembly.Instance(mod).exports;
}

function isI32(v) {
  return typeof v === "number" && Number.isInteger(v) && !Object.is(v, -0) && v >= -2147483648 && v <= 2147483647;
}

function isK3(v) {
  return v === -1 || v === 0 || v === 1;
}

// Closed input schema. Capture own data descriptors exactly once.
const INT = "int";
const K3 = "k3";
const HASH = "hash";
const SEED = "seed";
const FORMULATION = {
  direction: INT,
  variables: { array: { lower: INT, upper: INT, kind: INT }, max: 16 },
  objective: { array: INT, max: 16 },
  constraints: { array: { coefficients: { array: INT, max: 16 }, relation: INT, rhs: INT }, max: 32 },
};
const SOLUTION = { array: INT, max: 16 };
const MODEL = {
  formulation: FORMULATION,
  solver: FORMULATION,
  solution: SOLUTION,
  objectiveValue: INT,
  audit: {
    statementHash: HASH,
    modelHash: HASH,
    solverHash: HASH,
    checkerId: HASH,
    epoch: INT,
    expiresEpoch: INT,
    objectiveK3: K3,
    variablesK3: K3,
    constraintsK3: K3,
    implementationK3: K3,
  },
};
const BENCHMARK = {
  modelHash: HASH,
  configurationHash: HASH,
  runs: {
    array: {
      caseHash: HASH,
      seed: SEED,
      baselineCost: INT,
      candidateCost: INT,
      baselineCorrectK3: K3,
      candidateCorrectK3: K3,
    },
    max: 128,
  },
};
const TRUSTED_BENCHMARK = {
  tuningCases: { array: HASH, max: 64 },
  evaluationCases: { array: HASH, max: 16 },
  tuningSeeds: { array: SEED, max: 64 },
  evaluationSeeds: { array: SEED, max: 8 },
  configurationHash: HASH,
  frozenEpoch: INT,
  evaluationEpoch: INT,
  selectedConfigurations: INT,
  freshEvaluationK3: K3,
  representativeK3: K3,
  comparableEnvironmentK3: K3,
  minimumImprovement: INT,
};
const CANDIDATE = { model: MODEL, benchmark: BENCHMARK };
const CONTEXT = {
  authorizationK3: K3,
  currentEpoch: INT,
  modelerId: HASH,
  checkerId: HASH,
  statement: FORMULATION,
  benchmark: TRUSTED_BENCHMARK,
};
const CORRECTION = { formulation: FORMULATION, witness: SOLUTION, checkerId: HASH };
const CORRECTION_CONTEXT = {
  authorizationK3: K3,
  modelerId: HASH,
  checkerId: HASH,
  statement: FORMULATION,
};

function hashValid(h) {
  if (typeof h !== "string" || h.length !== 64) return false;
  let nonzero = false;
  for (let i = 0; i < h.length; i++) {
    const c = h.charCodeAt(i);
    const digit = c >= 48 && c <= 57;
    const alpha = c >= 97 && c <= 102;
    if (!digit && !alpha) return false;
    if (c !== 48) nonzero = true;
  }
  return nonzero;
}

function meet(a, b) {
  if (a === -1 || b === -1) return -1;
  if (a === 0 || b === 0) return 0;
  return 1;
}

function capture(value, schema) {
  if (value === undefined) return { state: 0, value: undefined };
  if (typeof schema === "string") {
    if (schema === HASH) {
      if (value === "") return { state: 0, value: undefined };
      return hashValid(value) ? { state: 1, value } : { state: -1, value: undefined };
    }
    if (!isI32(value)) return { state: -1, value: undefined };
    if (schema === K3 && !isK3(value)) return { state: -1, value: undefined };
    if (schema === SEED && value < 0) return { state: -1, value: undefined };
    return { state: 1, value };
  }
  if (value === null || typeof value !== "object" || isProxy(value)) return { state: -1, value: undefined };

  let state = 1;
  const read = (key, child) => {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (d === undefined) {
      state = meet(state, 0);
      return undefined;
    }
    if (!("value" in d) || d.enumerable !== true) {
      state = -1;
      return undefined;
    }
    const c = capture(d.value, child);
    state = meet(state, c.state);
    return c.value;
  };

  if (Object.prototype.hasOwnProperty.call(schema, "array")) {
    if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) return { state: -1, value: undefined };
    const length = Object.getOwnPropertyDescriptor(value, "length").value;
    if (length > schema.max) return { state: -1, value: undefined };
    const out = [];
    const keys = Reflect.ownKeys(value);
    for (const k of keys) {
      if (k === "length") continue;
      if (typeof k !== "string") {
        state = -1;
        continue;
      }
      const i = Number(k);
      if (!Number.isInteger(i) || i < 0 || i >= length || String(i) !== k) state = -1;
    }
    for (let i = 0; i < length; i++) out.push(read(String(i), schema.array));
    return { state, value: out };
  }

  if (Array.isArray(value)) return { state: -1, value: undefined };
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return { state: -1, value: undefined };
  const keys = Object.keys(schema);
  for (const k of Reflect.ownKeys(value)) {
    if (typeof k !== "string" || !keys.includes(k)) state = -1;
  }
  const out = Object.create(null);
  for (const k of keys) out[k] = read(k, schema[k]);
  return { state, value: out };
}

// Canonical encoding of a fully captured value; object keys follow the closed schema order.
function digest(domain, value) {
  return sha256("galerina.optargus.v1:" + domain + ":" + JSON.stringify(value));
}

function call(ex, name, args) {
  const fn = ex[name];
  if (typeof fn !== "function" || fn.length !== args.length) throw new Error("optargus: policy export mismatch");
  const out = fn(...args);
  if (!isI32(out)) throw new Error("optargus: invalid policy output");
  return out;
}

function callK3(ex, name, args) {
  const out = call(ex, name, args);
  if (!isK3(out)) throw new Error("optargus: invalid K3 output");
  return out;
}

function and(ex, a, b) {
  return callK3(ex, "oaAndK3", [a, b]);
}

function decode(mask) {
  const names = [];
  for (let i = 0; i < REASON_NAMES.length; i++) {
    if (Math.floor(mask / (2 ** i)) % 2 === 1) names.push(REASON_NAMES[i]);
  }
  return Object.freeze(names);
}

function ledger(ex) {
  const checks = Object.create(null);
  return {
    checks,
    add(reason, verdict) {
      const k = callK3(ex, "oaEvidenceK3", [verdict]);
      const previous = checks[reason] === undefined ? 1 : checks[reason];
      checks[reason] = and(ex, previous, k);
    },
  };
}

function result(ex, verdict, pillars, checks) {
  let deniedMask = 0;
  let unknownMask = 0;
  for (const reason of REASON_NAMES) {
    if (checks[reason] === undefined) continue;
    deniedMask = call(ex, "oaAddReason", [deniedMask, checks[reason], -1, R[reason]]);
    unknownMask = call(ex, "oaAddReason", [unknownMask, checks[reason], 0, R[reason]]);
  }
  if (verdict === 1 && (deniedMask !== 0 || unknownMask !== 0)) throw new Error("optargus: inconsistent admission output");
  if (verdict !== 1 && deniedMask === 0 && unknownMask === 0) throw new Error("optargus: missing rejection reason");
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
  const reasonMask = R[reason];
  return Object.freeze({
    verdict: -1,
    admitted: false,
    pillars: Object.freeze({ model: -1, benchmark: -1 }),
    reasonMask,
    deniedMask: reasonMask,
    unknownMask: 0,
    reasons: decode(reasonMask),
  });
}

function markInput(l, state) {
  if (state === -1) l.add("HOST_INVALID_INPUT", -1);
  else if (state === 0) l.add("HOST_MISSING_INPUT", 0);
}

function equalHash(a, b) {
  if (a !== b) return -1;
  return 1;
}

function independent(modelerId, checkerId) {
  if (modelerId === checkerId) return -1;
  return 1;
}

function linear(ex, coefficients, solution) {
  if (coefficients.length !== solution.length) return 2147483647;
  let acc = 0;
  for (let i = 0; i < coefficients.length; i++) {
    acc = call(ex, "oaAccumulate", [acc, coefficients[i], solution[i]]);
    if (acc === 2147483647) return 2147483647;
  }
  return acc;
}

function wellFormed(ex, f) {
  let k = callK3(ex, "oaShapeK3", [f.variables.length, f.constraints.length, f.direction]);
  if (f.objective.length !== f.variables.length) k = and(ex, k, -1);
  for (const v of f.variables) k = and(ex, k, callK3(ex, "oaDomainK3", [v.lower, v.upper, v.kind]));
  for (const c of f.objective) {
    if (call(ex, "oaAccumulate", [0, c, 0]) === 2147483647) k = and(ex, k, -1);
  }
  for (const c of f.constraints) {
    if (c.coefficients.length !== f.variables.length) k = and(ex, k, -1);
    for (const coefficient of c.coefficients) {
      if (call(ex, "oaAccumulate", [0, coefficient, 0]) === 2147483647) k = and(ex, k, -1);
    }
    if (c.relation < 1 || c.relation > 3 || c.rhs < -100000000 || c.rhs > 100000000) k = and(ex, k, -1);
  }
  return k;
}

function feasible(ex, f, solution) {
  if (solution.length !== f.variables.length) return -1;
  let k = 1;
  for (let i = 0; i < f.variables.length; i++) {
    const v = f.variables[i];
    k = and(ex, k, callK3(ex, "oaVariableK3", [solution[i], v.lower, v.upper, v.kind]));
  }
  for (const c of f.constraints) {
    const lhs = linear(ex, c.coefficients, solution);
    k = and(ex, k, callK3(ex, "oaConstraintK3", [lhs, c.relation, c.rhs]));
  }
  return k;
}

function sameList(ex, a, b) {
  if (a.length !== b.length) return -1;
  let k = 1;
  for (let i = 0; i < a.length; i++) k = and(ex, k, callK3(ex, "oaSameK3", [a[i], b[i]]));
  return k;
}

function compareModels(ex, a, b) {
  let objective = callK3(ex, "oaSameK3", [a.direction, b.direction]);
  objective = and(ex, objective, sameList(ex, a.objective, b.objective));

  let variables = a.variables.length === b.variables.length ? 1 : -1;
  if (a.variables.length === b.variables.length) {
    for (let i = 0; i < a.variables.length; i++) {
      const x = a.variables[i];
      const y = b.variables[i];
      variables = and(ex, variables, callK3(ex, "oaSameK3", [x.lower, y.lower]));
      variables = and(ex, variables, callK3(ex, "oaSameK3", [x.upper, y.upper]));
      variables = and(ex, variables, callK3(ex, "oaSameK3", [x.kind, y.kind]));
    }
  }

  let constraints = a.constraints.length === b.constraints.length ? 1 : -1;
  if (a.constraints.length === b.constraints.length) {
    for (let i = 0; i < a.constraints.length; i++) {
      const x = a.constraints[i];
      const y = b.constraints[i];
      constraints = and(ex, constraints, sameList(ex, x.coefficients, y.coefficients));
      constraints = and(ex, constraints, callK3(ex, "oaSameK3", [x.relation, y.relation]));
      constraints = and(ex, constraints, callK3(ex, "oaSameK3", [x.rhs, y.rhs]));
    }
  }
  return { objective, variables, constraints };
}

function duplicates(list) {
  let count = 0;
  for (let i = 0; i < list.length; i++) {
    if (list.indexOf(list[i]) !== i) count += 1;
  }
  return count;
}

function overlap(a, b) {
  let count = 0;
  for (const x of b) {
    if (a.includes(x)) count += 1;
  }
  return count;
}

function modelChecks(ex, l, model, ctx) {
  const statement = ctx.statement;
  const f = model.formulation;
  const s = model.solver;
  const statementOk = wellFormed(ex, statement);
  const modelOk = wellFormed(ex, f);
  const solverOk = wellFormed(ex, s);

  if (statementOk !== 1 || modelOk !== 1 || solverOk !== 1) {
    l.add("MODEL_IMPLEMENTATION", -1);
    l.add("HOST_INVALID_INPUT", -1);
  } else {
    const cmp = compareModels(ex, statement, f);
    const solverCmp = compareModels(ex, statement, s);
    l.add("MODEL_VARIABLES", cmp.variables);
    l.add("MODEL_CONSTRAINTS", cmp.constraints);
    l.add("MODEL_IMPLEMENTATION", and(ex, solverCmp.objective, and(ex, solverCmp.variables, solverCmp.constraints)));

    let feas = feasible(ex, statement, model.solution);
    feas = and(ex, feas, feasible(ex, f, model.solution));
    feas = and(ex, feas, feasible(ex, s, model.solution));
    l.add("MODEL_FEASIBILITY", feas);
    const objective = callK3(ex, "oaObjectiveK3", [
      linear(ex, statement.objective, model.solution),
      linear(ex, f.objective, model.solution),
      linear(ex, s.objective, model.solution),
      model.objectiveValue,
    ]);
    l.add("MODEL_OBJECTIVE", and(ex, cmp.objective, objective));
  }

  const audit = model.audit;
  let binding = equalHash(audit.statementHash, digest("formulation", statement));
  binding = and(ex, binding, equalHash(audit.modelHash, digest("formulation", f)));
  binding = and(ex, binding, equalHash(audit.solverHash, digest("formulation", s)));
  binding = and(ex, binding, equalHash(audit.checkerId, ctx.checkerId));
  l.add("MODEL_AUDIT", callK3(ex, "oaAuditK3", [
    independent(ctx.modelerId, ctx.checkerId), binding,
    audit.objectiveK3, audit.variablesK3, audit.constraintsK3, audit.implementationK3,
  ]));
  l.add("MODEL_EPOCH", callK3(ex, "oaEpochK3", [audit.epoch, ctx.currentEpoch, audit.expiresEpoch]));
}

function benchmarkChecks(ex, l, b, model, ctx) {
  const t = ctx.benchmark;
  const modelBinding = model === undefined ? 0 : equalHash(b.modelHash, digest("formulation", model.formulation));
  l.add("BENCHMARK_BINDING", and(ex, modelBinding, equalHash(b.configurationHash, t.configurationHash)));

  l.add("BENCHMARK_SPLIT", callK3(ex, "oaSplitK3", [
    t.tuningCases.length, t.evaluationCases.length,
    overlap(t.tuningCases, t.evaluationCases),
    duplicates(t.tuningCases) + duplicates(t.evaluationCases),
  ]));
  l.add("BENCHMARK_SEEDS", callK3(ex, "oaSeedsK3", [
    t.tuningSeeds.length, t.evaluationSeeds.length,
    overlap(t.tuningSeeds, t.evaluationSeeds),
    duplicates(t.tuningSeeds) + duplicates(t.evaluationSeeds),
  ]));
  l.add("BENCHMARK_FREEZE", callK3(ex, "oaFreezeK3", [
    t.frozenEpoch, t.evaluationEpoch, ctx.currentEpoch, t.selectedConfigurations,
    t.freshEvaluationK3, t.representativeK3,
  ]));

  let unexpected = 0;
  let repeated = 0;
  let correctness = 1;
  let baseline = 0;
  let candidate = 0;
  let costs = 1;
  const seen = [];
  for (const run of b.runs) {
    if (!t.evaluationCases.includes(run.caseHash) || !t.evaluationSeeds.includes(run.seed)) unexpected += 1;
    const key = run.caseHash + ":" + String(run.seed);
    if (seen.includes(key)) repeated += 1;
    seen.push(key);
    correctness = and(ex, correctness, callK3(ex, "oaEvidenceK3", [run.baselineCorrectK3]));
    correctness = and(ex, correctness, callK3(ex, "oaEvidenceK3", [run.candidateCorrectK3]));
    baseline = call(ex, "oaAddCost", [baseline, run.baselineCost]);
    candidate = call(ex, "oaAddCost", [candidate, run.candidateCost]);
    if (baseline === -1 || candidate === -1) costs = -1;
  }
  l.add("BENCHMARK_RUNS", callK3(ex, "oaRunsK3", [
    t.evaluationCases.length * t.evaluationSeeds.length,
    b.runs.length, unexpected, repeated, correctness, t.comparableEnvironmentK3,
  ]));
  const improvement = callK3(ex, "oaImprovementK3", [baseline, candidate, t.minimumImprovement]);
  l.add("BENCHMARK_IMPROVEMENT", and(ex, costs, improvement));
}

// Capture a top-level record once, retaining the state of each child.
function split(value, schema) {
  const out = Object.create(null);
  const keys = Object.keys(schema);
  const values = Object.create(null);
  let state = 1;
  let validRecord = true;
  if (value === undefined) {
    state = 0;
    validRecord = false;
  } else if (value === null || typeof value !== "object" || isProxy(value) || Array.isArray(value)) {
    state = -1;
    validRecord = false;
  } else {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      state = -1;
      validRecord = false;
    }
  }
  if (validRecord) {
    for (const k of Reflect.ownKeys(value)) {
      if (typeof k !== "string" || !keys.includes(k)) state = -1;
    }
  }
  for (const k of keys) {
    let child = { state: validRecord ? 0 : state, value: undefined };
    if (validRecord) {
      const d = Object.getOwnPropertyDescriptor(value, k);
      if (d !== undefined) {
        if (!("value" in d) || d.enumerable !== true) child = { state: -1, value: undefined };
        else child = capture(d.value, schema[k]);
      }
    }
    out[k] = child;
    values[k] = child.value;
    state = meet(state, child.state);
  }
  out.state = state;
  out.value = values;
  return out;
}

function evaluate(ex, candidate, context) {
  const l = ledger(ex);
  const c = split(candidate, CANDIDATE);
  const t = split(context, CONTEXT);
  markInput(l, c.state);
  markInput(l, t.state);

  const modelReady = c.model.state === 1;
  const benchReady = c.benchmark.state === 1;
  const auditContextReady =
    t.statement.state === 1 && t.currentEpoch.state === 1 &&
    t.modelerId.state === 1 && t.checkerId.state === 1;

  let model = 1;
  let benchmark = 1;
  for (const s of [c.model.state, t.statement.state, t.currentEpoch.state, t.modelerId.state, t.checkerId.state]) {
    model = and(ex, model, s);
  }
  for (const s of [c.benchmark.state, t.benchmark.state, t.currentEpoch.state]) {
    benchmark = and(ex, benchmark, s);
  }

  if (modelReady && auditContextReady) modelChecks(ex, l, c.model.value, t.value);
  if (benchReady && t.benchmark.state === 1 && t.currentEpoch.state === 1) {
    benchmarkChecks(ex, l, c.benchmark.value, modelReady ? c.model.value : undefined, t.value);
  }

  const authorization = t.authorizationK3.state === 1 ? t.authorizationK3.value : t.authorizationK3.state;
  l.add("AUTHORIZATION", authorization);

  for (const reason of REASON_NAMES) {
    if (l.checks[reason] === undefined) continue;
    if (reason.startsWith("MODEL_")) model = and(ex, model, l.checks[reason]);
    if (reason.startsWith("BENCHMARK_")) benchmark = and(ex, benchmark, l.checks[reason]);
  }
  let verdict = callK3(ex, "oaCompositeK3", [authorization, model, benchmark]);
  verdict = and(ex, verdict, c.state);
  verdict = and(ex, verdict, t.state);
  return result(ex, verdict, { model, benchmark }, l.checks);
}

function evaluateCorrection(ex, request, context) {
  const l = ledger(ex);
  const q = capture(request, CORRECTION);
  const t = capture(context, CORRECTION_CONTEXT);
  markInput(l, q.state);
  markInput(l, t.state);
  let verdict = meet(q.state, t.state);

  if (q.state === 1 && t.state === 1) {
    const a = t.value.statement;
    const b = q.value.formulation;
    const w = q.value.witness;
    l.add("AUTHORIZATION", t.value.authorizationK3);
    verdict = and(ex, verdict, t.value.authorizationK3);

    let binding = independent(t.value.modelerId, t.value.checkerId);
    binding = and(ex, binding, equalHash(q.value.checkerId, t.value.checkerId));
    l.add("MODEL_AUDIT", binding);
    verdict = and(ex, verdict, binding);

    let witness = and(ex, wellFormed(ex, a), wellFormed(ex, b));
    if (witness === 1) {
      const sa = linear(ex, a.objective, w);
      const sb = linear(ex, b.objective, w);
      if (sa === 2147483647 || sb === 2147483647) {
        witness = -1;
      } else {
        witness = callK3(ex, "oaCounterexampleK3", [feasible(ex, a, w), feasible(ex, b, w), sa, sb]);
      }
    }
    l.add("CORRECTION_WITNESS", witness);
    verdict = and(ex, verdict, witness);
  }
  return result(ex, verdict, { model: verdict, benchmark: 0 }, l.checks);
}

function guarded(fn) {
  let ex;
  try {
    ex = loadPolicy();
  } catch {
    return failure("HOST_INTEGRITY");
  }
  try {
    return fn(ex);
  } catch {
    return failure("HOST_EXECUTION");
  } finally {
    if (ex.memory instanceof WebAssembly.Memory) {
      new Uint8Array(ex.memory.buffer).fill(0);
    }
  }
}

// Evaluate a mathematical model and its held-out benchmark claim.
export function evaluateOptArgus(candidate, context) {
  return guarded((ex) => evaluate(ex, candidate, context));
}

// Re-evaluate on every invocation and release the claim only after a fresh +1.
export function releaseOptArgusClaim(candidate, context, release) {
  const decision = evaluateOptArgus(candidate, context);
  if (decision.verdict !== 1) {
    return Object.freeze({ decision, executed: false });
  }
  if (typeof release !== "function" || isProxy(release)) {
    return Object.freeze({ decision: failure("HOST_INVALID_INPUT"), executed: false });
  }
  return Object.freeze({ decision, executed: true, result: release() });
}

// A correction may be proposed only when an independent checker supplies a concrete counterexample.
export function evaluateOptArgusCorrection(request, context) {
  return guarded((ex) => evaluateCorrection(ex, request, context));
}

export function runOptArgusCorrection(request, context, correct) {
  const decision = evaluateOptArgusCorrection(request, context);
  if (decision.verdict !== 1) {
    return Object.freeze({ decision, executed: false });
  }
  if (typeof correct !== "function" || isProxy(correct)) {
    return Object.freeze({ decision: failure("HOST_INVALID_INPUT"), executed: false });
  }
  return Object.freeze({ decision, executed: true, result: correct() });
}

// Compute the content binding for a formulation. A digest is not authorization.
export function optArgusFormulationHash(formulation) {
  const c = capture(formulation, FORMULATION);
  if (c.state !== 1) return Object.freeze({ verdict: c.state });
  return Object.freeze({ verdict: 1, sha256: digest("formulation", c.value) });
}
