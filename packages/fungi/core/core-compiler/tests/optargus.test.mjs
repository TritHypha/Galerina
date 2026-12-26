// optargus.test.mjs - FrontierOR OptArgus modelling and benchmark anti-overfitting tests.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as host from "../host/optargus.mjs";
import { buildOptArgus, compileSource } from "../wasm/build-optargus.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const NAME = "compiler_optargus_policy";
const R = host.OPTARGUS_REASONS;
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const id = (s) => sha("fixture:" + s);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel));
const wasmBytes = read("wasm/" + NAME + ".wasm");
const wasm = new WebAssembly.Instance(new WebAssembly.Module(wasmBytes)).exports;
const source = read("src/" + NAME + ".fungi").toString("utf8");

function formulation() {
  return {
    direction: 1,
    variables: [
      { lower: 0, upper: 10, kind: 1 },
      { lower: 0, upper: 1, kind: 2 },
    ],
    objective: [3, 2],
    constraints: [
      { coefficients: [1, 1], relation: 1, rhs: 5 },
      { coefficients: [1, 0], relation: 3, rhs: 2 },
      { coefficients: [0, 1], relation: 2, rhs: 1 },
    ],
  };
}

function bind(f) {
  const a = f.candidate.model.audit;
  a.statementHash = host.optArgusFormulationHash(f.context.statement).sha256 ?? id("invalid");
  a.modelHash = host.optArgusFormulationHash(f.candidate.model.formulation).sha256 ?? id("invalid");
  a.solverHash = host.optArgusFormulationHash(f.candidate.model.solver).sha256 ?? id("invalid");
  f.candidate.benchmark.modelHash = a.modelHash;
  return f;
}

function fixture() {
  const evaluationCases = [id("eval-1"), id("eval-2")];
  const evaluationSeeds = [11, 12];
  const runs = [];
  for (const caseHash of evaluationCases) {
    for (const seed of evaluationSeeds) {
      runs.push({ caseHash, seed, baselineCost: 100, candidateCost: 90, baselineCorrectK3: 1, candidateCorrectK3: 1 });
    }
  }
  return bind({
    candidate: {
      model: {
        formulation: formulation(),
        solver: formulation(),
        solution: [2, 1],
        objectiveValue: 8,
        audit: {
          statementHash: "", modelHash: "", solverHash: "",
          checkerId: id("checker"), epoch: 5, expiresEpoch: 5,
          objectiveK3: 1, variablesK3: 1, constraintsK3: 1, implementationK3: 1,
        },
      },
      benchmark: { modelHash: "", configurationHash: id("configuration"), runs },
    },
    context: {
      authorizationK3: 1,
      currentEpoch: 5,
      modelerId: id("modeler"),
      checkerId: id("checker"),
      statement: formulation(),
      benchmark: {
        tuningCases: [id("tune-1"), id("tune-2")],
        evaluationCases,
        tuningSeeds: [1, 2],
        evaluationSeeds,
        configurationHash: id("configuration"),
        frozenEpoch: 3,
        evaluationEpoch: 4,
        selectedConfigurations: 1,
        freshEvaluationK3: 1,
        representativeK3: 1,
        comparableEnvironmentK3: 1,
        minimumImprovement: 40,
      },
    },
  });
}

function assertDecision(d, expected, reason, label = "") {
  assert.equal(d.verdict, expected, label + " verdict; reasons=" + d.reasons.join(","));
  assert.equal(d.admitted, expected === 1, label + " admitted");
  if (expected === 1) {
    assert.equal(d.reasonMask, 0, label + " no reasons");
  } else {
    assert.notEqual(d.reasonMask, 0, label + " rejection reason");
  }
  if (reason) {
    const selected = expected === -1 ? d.deniedMask : d.unknownMask;
    assert.notEqual(selected & R[reason], 0, label + " expected " + reason + "; got " + d.reasons.join(","));
  }
}

function exercise(h, f, expected, reason, label = "") {
  const d = h.evaluateOptArgus(f.candidate, f.context);
  assertDecision(d, expected, reason, label);
  let calls = 0;
  const out = h.releaseOptArgusClaim(f.candidate, f.context, () => { calls += 1; return "released"; });
  assert.deepEqual(out.decision, d, label + " release decision");
  assert.equal(out.executed, expected === 1, label + " executed");
  assert.equal(calls, expected === 1 ? 1 : 0, label + " calls");
  return d;
}

// Changes to models are rebound so structural checks, rather than stale hashes, must reject them.
const CASES = [
  ["changed objective direction", (f) => { f.candidate.model.formulation.direction = 2; }, -1, "MODEL_OBJECTIVE"],
  ["changed objective with equal numeric value", (f) => { f.candidate.model.formulation.objective = [2, 4]; }, -1, "MODEL_OBJECTIVE"],
  ["unsupported objective direction", (f) => { f.candidate.model.formulation.direction = 3; }, -1, "HOST_INVALID_INPUT"],
  ["changed variable lower bound", (f) => { f.candidate.model.formulation.variables[0].lower = 1; }, -1, "MODEL_VARIABLES"],
  ["changed variable upper bound", (f) => { f.candidate.model.formulation.variables[0].upper = 9; }, -1, "MODEL_VARIABLES"],
  ["changed variable kind", (f) => { f.candidate.model.formulation.variables[1].kind = 1; }, -1, "MODEL_VARIABLES"],
  ["removed variable", (f) => { f.candidate.model.formulation.variables.pop(); }, -1, "HOST_INVALID_INPUT"],
  ["changed constraint coefficient", (f) => { f.candidate.model.formulation.constraints[0].coefficients[0] = 0; }, -1, "MODEL_CONSTRAINTS"],
  ["changed constraint relation", (f) => { f.candidate.model.formulation.constraints[0].relation = 3; }, -1, "MODEL_CONSTRAINTS"],
  ["changed constraint bound", (f) => { f.candidate.model.formulation.constraints[0].rhs = 6; }, -1, "MODEL_CONSTRAINTS"],
  ["omitted constraint", (f) => { f.candidate.model.formulation.constraints.pop(); }, -1, "MODEL_CONSTRAINTS"],
  ["added constraint", (f) => { f.candidate.model.formulation.constraints.push({ coefficients: [1, 0], relation: 1, rhs: 9 }); }, -1, "MODEL_CONSTRAINTS"],
  ["solver objective mismatch", (f) => { f.candidate.model.solver.objective = [2, 4]; }, -1, "MODEL_IMPLEMENTATION"],
  ["solver variable mismatch", (f) => { f.candidate.model.solver.variables[0].upper = 8; }, -1, "MODEL_IMPLEMENTATION"],
  ["solver constraint mismatch", (f) => { f.candidate.model.solver.constraints[0].rhs = 7; }, -1, "MODEL_IMPLEMENTATION"],
  ["infeasible solution", (f) => { f.candidate.model.solution = [5, 1]; f.candidate.model.objectiveValue = 17; }, -1, "MODEL_FEASIBILITY"],
  ["solution outside domain", (f) => { f.candidate.model.solution = [2, 2]; f.candidate.model.objectiveValue = 10; }, -1, "MODEL_FEASIBILITY"],
  ["short solution", (f) => { f.candidate.model.solution = [2]; }, -1, "MODEL_FEASIBILITY"],
  ["incorrect reported objective", (f) => { f.candidate.model.objectiveValue = 9; }, -1, "MODEL_OBJECTIVE"],
  ["empty trusted statement", (f) => { f.context.statement.variables = []; }, -1, "HOST_INVALID_INPUT"],
  ["reversed domain", (f) => { f.context.statement.variables[0] = { lower: 3, upper: 2, kind: 1 }; }, -1, "HOST_INVALID_INPUT"],
  ["invalid binary domain", (f) => { f.context.statement.variables[1].upper = 2; }, -1, "HOST_INVALID_INPUT"],
  ["invalid constraint relation", (f) => { f.context.statement.constraints[0].relation = 4; }, -1, "HOST_INVALID_INPUT"],
  ["coefficient above limit", (f) => { f.context.statement.objective[0] = 1001; }, -1, "HOST_INVALID_INPUT"],
  ["self audit", (f) => { f.context.modelerId = f.context.checkerId; }, -1, "MODEL_AUDIT"],
  ["different audit checker", (f) => { f.candidate.model.audit.checkerId = id("other"); }, -1, "MODEL_AUDIT"],
  ["stale audit", (f) => { f.candidate.model.audit.epoch = 4; }, -1, "MODEL_EPOCH"],
  ["future audit", (f) => { f.candidate.model.audit.epoch = 6; }, -1, "MODEL_EPOCH"],
  ["expired audit", (f) => { f.candidate.model.audit.expiresEpoch = 4; }, -1, "MODEL_EPOCH"],
  ["benchmark for another configuration", (f) => { f.candidate.benchmark.configurationHash = id("other"); }, -1, "BENCHMARK_BINDING"],
  ["tuning case reused for evaluation", (f) => { f.context.benchmark.tuningCases[0] = f.context.benchmark.evaluationCases[0]; }, -1, "BENCHMARK_SPLIT"],
  ["duplicate evaluation case", (f) => { f.context.benchmark.evaluationCases[1] = f.context.benchmark.evaluationCases[0]; }, -1, "BENCHMARK_SPLIT"],
  ["duplicate tuning case", (f) => { f.context.benchmark.tuningCases[1] = f.context.benchmark.tuningCases[0]; }, -1, "BENCHMARK_SPLIT"],
  ["no tuning cases", (f) => { f.context.benchmark.tuningCases = []; }, -1, "BENCHMARK_SPLIT"],
  ["one evaluation case", (f) => { f.context.benchmark.evaluationCases.pop(); }, -1, "BENCHMARK_SPLIT"],
  ["tuning seed reused", (f) => { f.context.benchmark.tuningSeeds[0] = 11; }, -1, "BENCHMARK_SEEDS"],
  ["duplicate evaluation seed", (f) => { f.context.benchmark.evaluationSeeds[1] = 11; }, -1, "BENCHMARK_SEEDS"],
  ["duplicate tuning seed", (f) => { f.context.benchmark.tuningSeeds[1] = 1; }, -1, "BENCHMARK_SEEDS"],
  ["no tuning seeds", (f) => { f.context.benchmark.tuningSeeds = []; }, -1, "BENCHMARK_SEEDS"],
  ["one evaluation seed", (f) => { f.context.benchmark.evaluationSeeds.pop(); }, -1, "BENCHMARK_SEEDS"],
  ["configuration frozen at evaluation", (f) => { f.context.benchmark.frozenEpoch = 4; }, -1, "BENCHMARK_FREEZE"],
  ["configuration frozen after evaluation", (f) => { f.context.benchmark.frozenEpoch = 5; }, -1, "BENCHMARK_FREEZE"],
  ["future evaluation", (f) => { f.context.benchmark.evaluationEpoch = 6; }, -1, "BENCHMARK_FREEZE"],
  ["multiple configurations selected on test set", (f) => { f.context.benchmark.selectedConfigurations = 2; }, -1, "BENCHMARK_FREEZE"],
  ["missing run", (f) => { f.candidate.benchmark.runs.pop(); }, -1, "BENCHMARK_RUNS"],
  ["duplicate run replacing another", (f) => { f.candidate.benchmark.runs[1] = { ...f.candidate.benchmark.runs[0] }; }, -1, "BENCHMARK_RUNS"],
  ["unexpected run", (f) => { f.candidate.benchmark.runs[0].caseHash = id("tune-1"); }, -1, "BENCHMARK_RUNS"],
  ["unexpected seed", (f) => { f.candidate.benchmark.runs[0].seed = 1; }, -1, "BENCHMARK_RUNS"],
  ["insufficient improvement", (f) => { f.candidate.benchmark.runs[0].candidateCost = 91; }, -1, "BENCHMARK_IMPROVEMENT"],
  ["negative cost", (f) => { f.candidate.benchmark.runs[0].candidateCost = -1; }, -1, "BENCHMARK_IMPROVEMENT"],
  ["excessive cost", (f) => { f.candidate.benchmark.runs[0].baselineCost = 1000001; }, -1, "BENCHMARK_IMPROVEMENT"],
  ["zero improvement threshold", (f) => { f.context.benchmark.minimumImprovement = 0; }, -1, "BENCHMARK_IMPROVEMENT"],
];

const EVIDENCE = [
  ["candidate.model.audit.objectiveK3", "MODEL_AUDIT"],
  ["candidate.model.audit.variablesK3", "MODEL_AUDIT"],
  ["candidate.model.audit.constraintsK3", "MODEL_AUDIT"],
  ["candidate.model.audit.implementationK3", "MODEL_AUDIT"],
  ["context.benchmark.freshEvaluationK3", "BENCHMARK_FREEZE"],
  ["context.benchmark.representativeK3", "BENCHMARK_FREEZE"],
  ["context.benchmark.comparableEnvironmentK3", "BENCHMARK_RUNS"],
  ["candidate.benchmark.runs.0.baselineCorrectK3", "BENCHMARK_RUNS"],
  ["candidate.benchmark.runs.3.candidateCorrectK3", "BENCHMARK_RUNS"],
  ["context.authorizationK3", "AUTHORIZATION"],
];

function setPath(obj, p, value) {
  const parts = p.split(".");
  let cur = obj;
  for (const k of parts.slice(0, -1)) cur = cur[k];
  cur[parts[parts.length - 1]] = value;
}

function correctionFixture(witness = [5, 1]) {
  const f = fixture();
  const model = formulation();
  model.constraints[0].rhs = 10;
  return {
    request: { formulation: model, witness, checkerId: id("checker") },
    context: {
      authorizationK3: 1,
      modelerId: id("modeler"),
      checkerId: id("checker"),
      statement: formulation(),
    },
  };
}

function correctionOracle(h) {
  const c = correctionFixture();
  assertDecision(h.evaluateOptArgusCorrection(c.request, c.context), 1, "", "concrete counterexample");
  let calls = 0;
  assert.equal(h.runOptArgusCorrection(c.request, c.context, () => { calls += 1; }).executed, true);

  const reverse = correctionFixture([5, 1]);
  reverse.context.statement.constraints[0].rhs = 10;
  reverse.request.formulation = formulation();
  assertDecision(h.evaluateOptArgusCorrection(reverse.request, reverse.context), 1, "", "reverse counterexample");

  const objective = correctionFixture([2, 1]);
  objective.request.formulation = formulation();
  objective.request.formulation.objective = [4, 2];
  assertDecision(h.evaluateOptArgusCorrection(objective.request, objective.context), 1, "", "objective counterexample");

  const rejected = [
    ["agreeing witness", (x) => { x.request.witness = [2, 1]; }, 0, "CORRECTION_WITNESS"],
    ["both infeasible", (x) => { x.request.witness = [11, 1]; }, 0, "CORRECTION_WITNESS"],
    ["missing witness", (x) => { delete x.request.witness; }, 0, "HOST_MISSING_INPUT"],
    ["invalid witness", (x) => { x.request.witness = [2]; }, -1, "CORRECTION_WITNESS"],
    ["witness out of range", (x) => { x.request.witness = [1001, 1]; }, -1, "CORRECTION_WITNESS"],
    ["self checker", (x) => { x.context.modelerId = x.context.checkerId; }, -1, "MODEL_AUDIT"],
    ["wrong checker", (x) => { x.request.checkerId = id("other"); }, -1, "MODEL_AUDIT"],
    ["denied authorization", (x) => { x.context.authorizationK3 = -1; }, -1, "AUTHORIZATION"],
    ["unknown authorization", (x) => { x.context.authorizationK3 = 0; }, 0, "AUTHORIZATION"],
    ["malformed model", (x) => { x.request.formulation.direction = 0; }, -1, "CORRECTION_WITNESS"],
  ];
  for (const [label, change, expected, reason] of rejected) {
    const x = correctionFixture();
    change(x);
    assertDecision(h.evaluateOptArgusCorrection(x.request, x.context), expected, reason, label);
    const out = h.runOptArgusCorrection(x.request, x.context, () => { calls += 1; });
    assert.equal(out.executed, false, label);
  }
  assert.equal(calls, 1);
}

function hostOracle(h) {
  exercise(h, fixture(), 1, "", "happy path");
  for (const [label, change, expected, reason] of CASES) {
    const f = fixture();
    change(f);
    bind(f);
    exercise(h, f, expected, reason, label);
  }
  for (const [p, reason] of EVIDENCE) {
    for (const [value, expected] of [[0, 0], [-1, -1], [2, -1]]) {
      const f = fixture();
      setPath(f, p, value);
      exercise(h, f, expected, value === 2 ? "HOST_INVALID_INPUT" : reason, p + "=" + value);
    }
  }
  for (const p of [
    "candidate.model.audit.statementHash", "candidate.model.audit.modelHash",
    "candidate.model.audit.solverHash", "candidate.benchmark.modelHash",
  ]) {
    const f = fixture();
    setPath(f, p, id("tampered"));
    exercise(h, f, -1, p.startsWith("candidate.benchmark") ? "BENCHMARK_BINDING" : "MODEL_AUDIT", p);
  }
}

function leaves(value, prefix = "", out = []) {
  if (value !== null && typeof value === "object") {
    for (const k of Object.keys(value)) leaves(value[k], prefix ? prefix + "." + k : k, out);
  } else out.push(prefix);
  return out;
}

function validationOracle(h) {
  const base = fixture();
  for (const p of leaves(base)) {
    const f = fixture();
    const parts = p.split(".");
    let parent = f;
    for (const k of parts.slice(0, -1)) parent = parent[k];
    delete parent[parts[parts.length - 1]];
    assertDecision(h.evaluateOptArgus(f.candidate, f.context), 0, "HOST_MISSING_INPUT", "missing " + p);
  }
  const numeric = leaves(base).filter((p) => typeof p.split(".").reduce((o, k) => o[k], base) === "number");
  const hashes = leaves(base).filter((p) => !numeric.includes(p));
  for (const p of numeric) {
    for (const value of [null, Number.NaN, Number.POSITIVE_INFINITY, 1.5, "1", true, -0, 2147483648, -2147483649]) {
      const f = fixture();
      setPath(f, p, value);
      assertDecision(h.evaluateOptArgus(f.candidate, f.context), -1, "HOST_INVALID_INPUT", "invalid " + p);
    }
  }
  for (const p of hashes) {
    for (const value of [null, 1, "A".repeat(64), "0".repeat(64), "a".repeat(63), "g".repeat(64)]) {
      const f = fixture();
      setPath(f, p, value);
      assertDecision(h.evaluateOptArgus(f.candidate, f.context), -1, "HOST_INVALID_INPUT", "invalid hash " + p);
    }
    const f = fixture();
    setPath(f, p, "");
    assertDecision(h.evaluateOptArgus(f.candidate, f.context), 0, "HOST_MISSING_INPUT", "empty hash " + p);
  }
}

function hostileOracle(h) {
  let reads = 0;
  const g = fixture();
  Object.defineProperty(g.candidate.model, "objectiveValue", { enumerable: true, get() { reads += 1; return 8; } });
  assertDecision(h.evaluateOptArgus(g.candidate, g.context), -1, "HOST_INVALID_INPUT", "getter");

  const top = fixture();
  Object.defineProperty(top.candidate, "model", { enumerable: true, get() { reads += 1; return {}; } });
  assertDecision(h.evaluateOptArgus(top.candidate, top.context), -1, "HOST_INVALID_INPUT", "top getter");

  const arr = fixture();
  Object.defineProperty(arr.candidate.model.solution, "0", { enumerable: true, get() { reads += 1; return 2; } });
  assertDecision(h.evaluateOptArgus(arr.candidate, arr.context), -1, "HOST_INVALID_INPUT", "array getter");

  for (const p of ["candidate", "context", "candidate.model", "candidate.model.solution", "context.benchmark.evaluationCases"]) {
    const f = fixture();
    const original = p.split(".").reduce((o, k) => o[k], f);
    const proxy = new Proxy(original, {
      get() { reads += 1; return undefined; },
      getOwnPropertyDescriptor() { reads += 1; return undefined; },
      ownKeys() { reads += 1; return []; },
    });
    setPath(f, p, proxy);
    assertDecision(h.evaluateOptArgus(f.candidate, f.context), -1, "HOST_INVALID_INPUT", "proxy " + p);
  }
  assert.equal(reads, 0);

  for (const p of ["candidate", "context", "candidate.model", "candidate.model.formulation", "candidate.model.solution", "context.benchmark", "candidate.benchmark.runs.0"]) {
    const f = fixture();
    p.split(".").reduce((o, k) => o[k], f).extra = 1;
    assertDecision(h.evaluateOptArgus(f.candidate, f.context), -1, "HOST_INVALID_INPUT", "extra " + p);
  }

  const inherited = fixture();
  inherited.candidate.model = Object.assign(Object.create({ inherited: 1 }), inherited.candidate.model);
  assertDecision(h.evaluateOptArgus(inherited.candidate, inherited.context), -1, "HOST_INVALID_INPUT", "inherited");

  const reserved = fixture();
  Object.defineProperty(reserved.candidate.model, "__proto__", { value: 1, enumerable: true });
  assertDecision(h.evaluateOptArgus(reserved.candidate, reserved.context), -1, "HOST_INVALID_INPUT", "reserved");

  const symbol = fixture();
  symbol.context[Symbol("extra")] = 1;
  assertDecision(h.evaluateOptArgus(symbol.candidate, symbol.context), -1, "HOST_INVALID_INPUT", "symbol");

  const hidden = fixture();
  Object.defineProperty(hidden.candidate.model, "objectiveValue", { value: 8, enumerable: false });
  assertDecision(h.evaluateOptArgus(hidden.candidate, hidden.context), -1, "HOST_INVALID_INPUT", "hidden");

  const oversized = fixture();
  oversized.context.benchmark.tuningCases = Array.from({ length: 65 }, (_, i) => id("t" + i));
  assertDecision(h.evaluateOptArgus(oversized.candidate, oversized.context), -1, "HOST_INVALID_INPUT", "oversized");

  const negativeSeed = fixture();
  negativeSeed.context.benchmark.tuningSeeds[0] = -1;
  assertDecision(h.evaluateOptArgus(negativeSeed.candidate, negativeSeed.context), -1, "HOST_INVALID_INPUT", "negative seed");

  for (const bad of [null, [], 1, "x"]) {
    const f = fixture();
    assertDecision(h.evaluateOptArgus(bad, f.context), -1, "HOST_INVALID_INPUT", "bad candidate");
    assertDecision(h.evaluateOptArgus(f.candidate, bad), -1, "HOST_INVALID_INPUT", "bad context");
  }
}

const INV = 2147483647;
const PROBES = [
  ["oaEvidenceK3", [1], 1], ["oaEvidenceK3", [0], 0], ["oaEvidenceK3", [-1], -1], ["oaEvidenceK3", [2], -1],
  ["oaSameK3", [4, 4], 1], ["oaSameK3", [4, 5], -1],
  ["oaSameK3", [-100000000, -100000000], 1], ["oaSameK3", [100000000, 100000000], 1],
  ["oaSameK3", [-100000001, -100000001], -1], ["oaSameK3", [100000001, 100000001], -1],
  ["oaSameK3", [0, -100000001], -1], ["oaSameK3", [0, 100000001], -1],
  ["oaShapeK3", [1, 1, 1], 1], ["oaShapeK3", [16, 32, 2], 1],
  ["oaShapeK3", [0, 1, 1], -1], ["oaShapeK3", [17, 1, 1], -1],
  ["oaShapeK3", [1, 0, 1], -1], ["oaShapeK3", [1, 33, 1], -1],
  ["oaShapeK3", [1, 1, 0], -1], ["oaShapeK3", [1, 1, 3], -1],
  ["oaDomainK3", [-1000, 1000, 1], 1], ["oaDomainK3", [2, 2, 1], 1],
  ["oaDomainK3", [0, 1, 2], 1], ["oaDomainK3", [3, 2, 1], -1],
  ["oaDomainK3", [-1001, 0, 1], -1], ["oaDomainK3", [0, 1001, 1], -1],
  ["oaDomainK3", [1001, 1001, 1], -1], ["oaDomainK3", [-1001, -1001, 1], -1],
  ["oaDomainK3", [-1, 1, 2], -1], ["oaDomainK3", [0, 2, 2], -1], ["oaDomainK3", [0, 1, 3], -1],
  ["oaVariableK3", [0, 0, 10, 1], 1], ["oaVariableK3", [10, 0, 10, 1], 1],
  ["oaVariableK3", [-1, 0, 10, 1], -1], ["oaVariableK3", [11, 0, 10, 1], -1],
  ["oaVariableK3", [0, 2, 1, 1], -1],
  ["oaAccumulate", [0, 3, 2], 6], ["oaAccumulate", [5, -3, 2], -1],
  ["oaAccumulate", [15000000, 1000, 1000], 16000000],
  ["oaAccumulate", [15000001, 1000, 1000], INV],
  ["oaAccumulate", [-15000000, -1000, 1000], -16000000],
  ["oaAccumulate", [-15000001, -1000, 1000], INV],
  ["oaAccumulate", [16000001, 0, 0], INV], ["oaAccumulate", [-16000001, 0, 0], INV],
  ["oaAccumulate", [0, 1001, 0], INV], ["oaAccumulate", [0, -1001, 0], INV],
  ["oaAccumulate", [0, 0, 1001], INV], ["oaAccumulate", [0, 0, -1001], INV],
  ["oaConstraintK3", [5, 1, 5], 1], ["oaConstraintK3", [6, 1, 5], -1],
  ["oaConstraintK3", [5, 2, 5], 1], ["oaConstraintK3", [4, 2, 5], -1],
  ["oaConstraintK3", [5, 3, 5], 1], ["oaConstraintK3", [4, 3, 5], -1],
  ["oaConstraintK3", [5, 0, 5], -1], ["oaConstraintK3", [5, 4, 5], -1],
  ["oaConstraintK3", [INV, 3, 5], -1], ["oaConstraintK3", [-16000001, 1, 5], -1],
  ["oaConstraintK3", [0, 1, 100000001], -1], ["oaConstraintK3", [0, 3, -100000001], -1],
  ["oaLessEqualK3", [1, 1], 1], ["oaLessEqualK3", [2, 1], -1],
  ["oaObjectiveK3", [8, 8, 8, 8], 1], ["oaObjectiveK3", [8, 9, 8, 8], -1],
  ["oaObjectiveK3", [8, 8, 9, 8], -1], ["oaObjectiveK3", [8, 8, 8, 9], -1],
  ["oaObjectiveK3", [INV, INV, INV, INV], -1],
  ["oaObjectiveK3", [-16000001, -16000001, -16000001, -16000001], -1],
  ["oaEpochK3", [5, 5, 5], 1], ["oaEpochK3", [4, 5, 5], -1], ["oaEpochK3", [6, 5, 6], -1],
  ["oaEpochK3", [5, 5, 4], -1], ["oaEpochK3", [0, 0, 1], -1], ["oaEpochK3", [1, 1, 0], -1],
  ["oaEpochK3", [-1, 1, 1], -1], ["oaEpochK3", [1, -1, 1], -1],
  ["oaSplitK3", [1, 2, 0, 0], 1], ["oaSplitK3", [64, 16, 0, 0], 1],
  ["oaSplitK3", [0, 2, 0, 0], -1], ["oaSplitK3", [65, 2, 0, 0], -1],
  ["oaSplitK3", [1, 1, 0, 0], -1], ["oaSplitK3", [1, 17, 0, 0], -1],
  ["oaSplitK3", [1, 2, 1, 0], -1], ["oaSplitK3", [1, 2, 0, 1], -1],
  ["oaSplitK3", [1, 2, -1, 0], -1],
  ["oaSeedsK3", [1, 2, 0, 0], 1], ["oaSeedsK3", [64, 8, 0, 0], 1],
  ["oaSeedsK3", [0, 2, 0, 0], -1], ["oaSeedsK3", [65, 2, 0, 0], -1],
  ["oaSeedsK3", [1, 1, 0, 0], -1], ["oaSeedsK3", [1, 9, 0, 0], -1],
  ["oaSeedsK3", [1, 2, 1, 0], -1], ["oaSeedsK3", [1, 2, 0, 1], -1],
  ["oaFreezeK3", [1, 2, 2, 1, 1, 1], 1], ["oaFreezeK3", [0, 2, 2, 1, 1, 1], -1],
  ["oaFreezeK3", [-1, 0, 2, 1, 1, 1], -1], ["oaFreezeK3", [1, 0, 2, 1, 1, 1], -1],
  ["oaFreezeK3", [2, 2, 2, 1, 1, 1], -1], ["oaFreezeK3", [3, 2, 4, 1, 1, 1], -1],
  ["oaFreezeK3", [1, 3, 2, 1, 1, 1], -1], ["oaFreezeK3", [1, 2, 2, 0, 1, 1], -1],
  ["oaFreezeK3", [1, 2, 2, 2, 1, 1], -1], ["oaFreezeK3", [1, 2, 2, 1, 0, 1], 0],
  ["oaFreezeK3", [1, 2, 2, 1, -1, 0], -1], ["oaFreezeK3", [1, 2, 2, 1, 1, 0], 0],
  ["oaFreezeK3", [1, 1, 0, 1, 1, 1], -1],
  ["oaRunsK3", [4, 4, 0, 0, 1, 1], 1], ["oaRunsK3", [128, 128, 0, 0, 1, 1], 1],
  ["oaRunsK3", [3, 3, 0, 0, 1, 1], -1], ["oaRunsK3", [129, 129, 0, 0, 1, 1], -1],
  ["oaRunsK3", [4, 3, 0, 0, 1, 1], -1], ["oaRunsK3", [4, 5, 0, 0, 1, 1], -1],
  ["oaRunsK3", [4, 4, 1, 0, 1, 1], -1], ["oaRunsK3", [4, 4, 0, 1, 1, 1], -1],
  ["oaRunsK3", [4, 4, 0, 0, 0, 1], 0], ["oaRunsK3", [4, 4, 0, 0, -1, 1], -1],
  ["oaRunsK3", [4, 4, 0, 0, 1, 0], 0], ["oaRunsK3", [4, 4, 0, 0, 1, -1], -1],
  ["oaCostK3", [0], 1], ["oaCostK3", [1000000], 1], ["oaCostK3", [-1], -1], ["oaCostK3", [1000001], -1],
  ["oaAddCost", [0, 0], 0], ["oaAddCost", [127000000, 1000000], 128000000],
  ["oaAddCost", [127000001, 1000000], -1], ["oaAddCost", [-1, 0], -1],
  ["oaAddCost", [128000001, 0], -1], ["oaAddCost", [0, -1], -1], ["oaAddCost", [0, 1000001], -1],
  ["oaImprovementK3", [100, 90, 10], 1], ["oaImprovementK3", [100, 91, 10], -1],
  ["oaImprovementK3", [100, 100, 1], -1], ["oaImprovementK3", [100, 101, 1], -1],
  ["oaImprovementK3", [100, 90, 0], -1], ["oaImprovementK3", [-1, -2, 1], -1],
  ["oaImprovementK3", [100, -1, 1], -1], ["oaImprovementK3", [128000001, 0, 1], -1],
  ["oaImprovementK3", [128000000, 128000001, 1], -1], ["oaImprovementK3", [100, 0, 128000001], -1],
  ["oaCounterexampleK3", [1, -1, 0, 0], 1], ["oaCounterexampleK3", [-1, 1, 0, 0], 1],
  ["oaCounterexampleK3", [1, 1, 0, 1], 1], ["oaCounterexampleK3", [1, 1, 0, 0], 0],
  ["oaCounterexampleK3", [-1, -1, 0, 1], 0], ["oaCounterexampleK3", [0, 1, 0, 0], 0],
  ["oaCounterexampleK3", [1, 0, 0, 0], 0], ["oaCounterexampleK3", [2, 0, 0, 0], -1],
  ["oaCounterexampleK3", [0, 2, 0, 0], -1], ["oaCounterexampleK3", [-2, 1, 0, 0], -1],
  ["oaCounterexampleK3", [1, -2, 0, 0], -1], ["oaCounterexampleK3", [1, -1, INV, 0], -1],
  ["oaCounterexampleK3", [1, -1, 0, INV], -1],
  ["oaAddReason", [0, -1, -1, 4], 4], ["oaAddReason", [0, 0, 0, 4], 4],
  ["oaAddReason", [0, 1, -1, 4], 0], ["oaAddReason", [0, 1, 0, 4], 0],
  ["oaAddReason", [0, 2, -1, 4], 4], ["oaAddReason", [0, 1, 2, 4], INV],
  ["oaAddReason", [-1, 1, 0, 4], INV], ["oaAddReason", [1073741824, 1, 0, 4], INV],
  ["oaAddReason", [0, 1, 0, 0], INV], ["oaAddReason", [0, 1, 0, 1073741825], INV],
  ["oaAddReason", [1073741823, -1, -1, 1073741824], INV],
];

function wasmOracle(ex) {
  for (const [name, args, expected] of PROBES) {
    assert.equal(ex[name](...args), expected, name + "(" + args.join(",") + ")");
  }
  const values = [-2, -1, 0, 1, 2];
  const norm = (v) => v === 1 ? 1 : v === 0 ? 0 : -1;
  const combine = (xs) => {
    const n = xs.map(norm);
    return n.includes(-1) ? -1 : n.includes(0) ? 0 : 1;
  };
  for (const a of values) for (const b of values) {
    assert.equal(ex.oaAndK3(a, b), combine([a, b]), "and " + [a, b]);
    for (const c of [-1, 0, 1]) {
      assert.equal(ex.oaCompositeK3(a, b, c), combine([a, b, c]), "composite " + [a, b, c]);
    }
  }
  for (let i = 0; i < 6; i++) {
    for (const v of [-1, 0, 2]) {
      const args = [1, 1, 1, 1, 1, 1];
      args[i] = v;
      assert.equal(ex.oaAuditK3(...args), norm(v), "audit " + i + "=" + v);
    }
  }
  assert.equal(ex.oaAuditK3(1, 1, 1, 1, 1, 1), 1);
}

function withCopy(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-optargus-"));
  for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(dir, sub));
  for (const rel of [
    "src/" + NAME + ".fungi", "host/optargus.mjs", "wasm/" + NAME + ".wasm",
    "wasm/" + NAME + ".wat", "wasm/optargus-manifest.json",
  ]) fs.copyFileSync(path.join(ROOT, rel), path.join(dir, rel));
  const cleanup = () => fs.rmSync(dir, { recursive: true, force: true });
  return Promise.resolve().then(() => fn(dir)).finally(cleanup);
}

let importSerial = 0;
async function importCopy(dir) {
  importSerial += 1;
  return import(pathToFileURL(path.join(dir, "host", "optargus.mjs")).href + "?v=" + importSerial);
}

function integrityOracle(h, dir) {
  const f = fixture();
  const c = correctionFixture();
  assertDecision(h.evaluateOptArgus(f.candidate, f.context), 1, "", "intact copy");
  for (const rel of [
    "wasm/" + NAME + ".wasm", "wasm/optargus-manifest.json",
    "src/" + NAME + ".fungi", "wasm/" + NAME + ".wat",
  ]) {
    const file = path.join(dir, rel);
    const original = fs.readFileSync(file);
    const flipped = Buffer.from(original);
    flipped[flipped.length - 1] ^= 1;
    const variants = [flipped, original.subarray(0, original.length - 1), Buffer.concat([original, Buffer.from([0])])];
    if (rel.endsWith(".wasm")) {
      const custom = Buffer.concat([original, Buffer.from([0, 2, 1, 120])]);
      assert.equal(WebAssembly.validate(custom), true);
      variants.push(custom);
    }
    const reject = (label) => {
      let calls = 0;
      const out = h.releaseOptArgusClaim(f.candidate, f.context, () => { calls += 1; });
      assert.equal(out.executed, false, label);
      assert.equal(calls, 0, label);
      assertDecision(out.decision, -1, "HOST_INTEGRITY", label);
      const correction = h.runOptArgusCorrection(c.request, c.context, () => { calls += 1; });
      assert.equal(correction.executed, false, label);
      assert.equal(calls, 0, label);
      assertDecision(correction.decision, -1, "HOST_INTEGRITY", label);
    };
    try {
      for (const v of variants) {
        fs.writeFileSync(file, v);
        reject("tampered " + rel);
      }
      fs.unlinkSync(file);
      reject("missing " + rel);
    } finally {
      fs.writeFileSync(file, original);
    }
    assertDecision(h.evaluateOptArgus(f.candidate, f.context), 1, "", "restored " + rel);
  }
}

test("1. OptArgus artifacts are pinned, zero-import, and reproducible across two builds", async () => {
  assert.equal(wasmBytes.length, host.OPTARGUS_WASM_PIN.bytes);
  assert.equal(sha(wasmBytes), host.OPTARGUS_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(wasmBytes)).length, 0);
  const first = await compileSource(NAME, source);
  const second = await compileSource(NAME, source);
  assert.deepEqual(first.wasm, second.wasm);
  assert.deepEqual(first.wasm, wasmBytes);
  assert.deepEqual(first.wat, read("wasm/" + NAME + ".wat"));
  const manifest = await buildOptArgus({ write: false });
  assert.equal(manifest.imports, 0);
  assert.equal(first.exports.filter((n) => n.startsWith("oa")).length, 22);
});

test("2. OptArgus source follows explicit-exit zero-trust control flow", () => {
  assert.equal((source.match(/^pure flow /gm) || []).length, 22);
  assert.equal(/\b(elseif|elif|try|catch|throw|null|NaN)\b|else\s+if/i.test(source), false);
  for (const line of source.split("\n")) {
    const t = line.trim();
    if (t.startsWith("if ")) assert.ok(t.endsWith("{") || /\{ return .+ \}$/.test(t), line);
  }
  const matches = source.match(/match [^{]+\{([^]*?)\n  \}/g) || [];
  assert.equal(matches.length, 2);
  for (const m of matches) assert.match(m, /_ => return -1\s*\}$/);
});

test("3. Happy path, modelling errors and benchmark overfitting cases produce exact verdicts", () => {
  hostOracle(host);
  const f = fixture();
  const d = exercise(host, f, 1, "", "deterministic");
  assert.deepEqual(d, host.evaluateOptArgus(f.candidate, f.context));
  assert.equal(Object.isFrozen(d), true);
  assert.equal(Object.isFrozen(d.pillars), true);
  assert.equal(Object.isFrozen(d.reasons), true);
  assert.equal(Object.isFrozen(host.OPTARGUS_WASM_PIN), true);
});

test("4. Inclusive boundaries, maximization and reordered benchmark runs are admitted", () => {
  const f = fixture();
  f.context.statement.direction = 2;
  f.candidate.model.formulation.direction = 2;
  f.candidate.model.solver.direction = 2;
  f.candidate.benchmark.runs.reverse();
  f.context.benchmark.evaluationEpoch = 5;
  bind(f);
  exercise(host, f, 1, "", "maximization and inclusive boundaries");

  const g = fixture();
  for (const m of [g.context.statement, g.candidate.model.formulation, g.candidate.model.solver]) {
    m.variables[0] = { lower: -1000, upper: 1000, kind: 1 };
    m.objective = [-1000, 0];
    m.constraints = [{ coefficients: [1, 0], relation: 3, rhs: -1000 }];
  }
  g.candidate.model.solution = [-1000, 0];
  g.candidate.model.objectiveValue = 1000000;
  bind(g);
  exercise(host, g, 1, "", "negative values");
});

test("5. Every missing field withholds and every invalid field denies", () => {
  validationOracle(host);
  const f = fixture();
  assertDecision(host.evaluateOptArgus(undefined, f.context), 0, "HOST_MISSING_INPUT");
  assertDecision(host.evaluateOptArgus(f.candidate, undefined), 0, "HOST_MISSING_INPUT");
  for (const p of ["candidate.model", "candidate.benchmark", "context.statement", "context.benchmark"]) {
    const g = fixture();
    setPath(g, p, undefined);
    assertDecision(host.evaluateOptArgus(g.candidate, g.context), 0, "HOST_MISSING_INPUT", p);
    setPath(g, p, null);
    assertDecision(host.evaluateOptArgus(g.candidate, g.context), -1, "HOST_INVALID_INPUT", p);
  }
});

test("6. Hostile records are rejected without invoking accessors or proxies", () => {
  hostileOracle(host);
  const f = fixture();
  f.candidate.model = Object.assign(Object.create(null), f.candidate.model);
  exercise(host, f, 1, "", "null-prototype record");
});

test("7. Denial dominates unknown evidence", () => {
  const f = fixture();
  delete f.candidate.model.audit.objectiveK3;
  f.context.benchmark.freshEvaluationK3 = -1;
  const d = exercise(host, f, -1, "BENCHMARK_FREEZE", "missing and denied");
  assert.equal(d.pillars.model, 0);
  assert.equal(d.pillars.benchmark, -1);

  const g = fixture();
  g.candidate.model.audit.variablesK3 = 0;
  g.candidate.model.formulation.constraints.pop();
  bind(g);
  const e = exercise(host, g, -1, "MODEL_CONSTRAINTS", "unknown and denied");
  assert.notEqual(e.unknownMask & R.MODEL_AUDIT, 0);
});

test("8. Direct WASM checks enforce every policy boundary", () => {
  wasmOracle(wasm);
});

test("9. Model correction requires a concrete counterexample from an independent checker", () => {
  correctionOracle(host);
});

test("10. Claims are released only after fresh authorization", () => {
  const f = fixture();
  let calls = 0;
  const first = host.releaseOptArgusClaim(f.candidate, f.context, () => { calls += 1; return "done"; });
  assert.equal(first.executed, true);
  assert.equal(first.result, "done");
  f.context.authorizationK3 = 0;
  assert.equal(host.releaseOptArgusClaim(f.candidate, f.context, () => { calls += 1; }).executed, false);
  f.context.authorizationK3 = -1;
  assert.equal(host.releaseOptArgusClaim(f.candidate, f.context, () => { calls += 1; }).executed, false);
  assert.equal(calls, 1);
  f.context.authorizationK3 = 1;
  for (const bad of [undefined, new Proxy(() => {}, {})]) {
    const out = host.releaseOptArgusClaim(f.candidate, f.context, bad);
    assert.equal(out.executed, false);
    assertDecision(out.decision, -1, "HOST_INVALID_INPUT");
    const c = correctionFixture();
    const correction = host.runOptArgusCorrection(c.request, c.context, bad);
    assert.equal(correction.executed, false);
    assertDecision(correction.decision, -1, "HOST_INVALID_INPUT");
  }
  assert.deepEqual(host.optArgusFormulationHash(undefined), { verdict: 0 });
  assert.deepEqual(host.optArgusFormulationHash(null), { verdict: -1 });
});

test("11. Tampered or missing artifacts are rejected on every evaluation", async () => {
  await withCopy(async (dir) => {
    const h = await importCopy(dir);
    integrityOracle(h, dir);
  });
});

test("12. Package exports and scripts expose the OptArgus gate", () => {
  const pkg = JSON.parse(read("package.json").toString("utf8"));
  assert.equal(pkg.exports["./optargus"], "./host/optargus.mjs");
  assert.equal(pkg.scripts["build:optargus-wasm"], "node wasm/build-optargus.mjs --write");
  assert.equal(pkg.scripts["verify:optargus-wasm"], "node wasm/build-optargus.mjs");
  assert.equal(pkg.scripts["test:optargus"], "node --test --test-concurrency=1 tests/optargus.test.mjs");
});

// [id, flow, original text, replacement text]
const POLICY_MUTANTS = [
  [
    "unknown-evidence-allows",
    "oaEvidenceK3",
    "if v == 0 { return 0 }",
    "if v == 0 { return 1 }"
  ],
  [
    "deny-loses-dominance",
    "oaAndK3",
    "if a == -1 { return -1 }",
    "if a == -1 { return 0 }"
  ],
  [
    "reason-bit-lost",
    "oaAddReason",
    "if k == -1 { return acc + bit }",
    "if k == -1 { return acc }"
  ],
  [
    "structural-mismatch",
    "oaSameK3",
    "if expected != actual { return -1 }",
    "if expected != actual { return 1 }"
  ],
  [
    "unsupported-direction",
    "oaShapeK3",
    "_ => return -1",
    "_ => return 1"
  ],
  [
    "binary-domain",
    "oaDomainK3",
    "if upper > 1 { return -1 }",
    "if upper > 2 { return -1 }"
  ],
  [
    "variable-upper-bound",
    "oaVariableK3",
    "if value > upper { return -1 }",
    "if value > upper { return 1 }"
  ],
  [
    "accumulation-overflow",
    "oaAccumulate",
    "if acc > 16000000 - term { return 2147483647 }",
    "if acc > 16000000 - term { return 16000000 }"
  ],
  [
    "constraint-boundary",
    "oaConstraintK3",
    "1 => return oaLessEqualK3(lhs, rhs)",
    "1 => return 1"
  ],
  [
    "less-equal",
    "oaLessEqualK3",
    "if left <= right { return 1 }",
    "if left < right { return 1 }"
  ],
  [
    "reported-objective",
    "oaObjectiveK3",
    "if statementValue != reportedValue { return -1 }",
    "if statementValue != reportedValue { return 1 }"
  ],
  [
    "audit-independence",
    "oaAuditK3",
    "oaEvidenceK3(independentK3)",
    "1"
  ],
  [
    "stale-audit",
    "oaEpochK3",
    "if auditEpoch != currentEpoch { return -1 }",
    "if auditEpoch > currentEpoch { return -1 }"
  ],
  [
    "case-overlap",
    "oaSplitK3",
    "if overlapCount != 0 { return -1 }",
    "if overlapCount > 1 { return -1 }"
  ],
  [
    "seed-overlap",
    "oaSeedsK3",
    "if overlapCount != 0 { return -1 }",
    "if overlapCount > 1 { return -1 }"
  ],
  [
    "late-freeze",
    "oaFreezeK3",
    "if frozenEpoch >= evaluationEpoch { return -1 }",
    "if frozenEpoch > evaluationEpoch { return -1 }"
  ],
  [
    "reused-evaluation",
    "oaFreezeK3",
    "oaEvidenceK3(freshEvaluationK3)",
    "1"
  ],
  [
    "duplicate-runs",
    "oaRunsK3",
    "if duplicateRuns != 0 { return -1 }",
    "if duplicateRuns > 1 { return -1 }"
  ],
  [
    "negative-cost",
    "oaCostK3",
    "if cost < 0 { return -1 }",
    "if cost < -1 { return -1 }"
  ],
  [
    "cost-total-limit",
    "oaAddCost",
    "if acc > 128000000 - cost { return -1 }",
    "if acc > 128000000 - cost { return 128000000 }"
  ],
  [
    "improvement-boundary",
    "oaImprovementK3",
    "if baselineTotal - candidateTotal < minimumImprovement { return -1 }",
    "if baselineTotal - candidateTotal < minimumImprovement - 1 { return -1 }"
  ],
  [
    "unsupported-correction",
    "oaCounterexampleK3",
    "      if statementObjective != modelObjective { return 1 }\n      return 0",
    "      if statementObjective != modelObjective { return 1 }\n      return 1"
  ],
  [
    "composite-benchmark",
    "oaCompositeK3",
    "return oaAndK3(a, oaEvidenceK3(benchmarkK3))",
    "return oaAndK3(a, 1)"
  ]
];

function mutateFlow(src, name, find, edit) {
  const start = src.indexOf("pure flow " + name + "(");
  assert.ok(start >= 0, "missing flow " + name);
  const next = src.indexOf("\npure flow ", start + 1);
  const end = next < 0 ? src.length : next;
  const body = src.slice(start, end);
  assert.equal(body.split(find).length - 1, 1, name + " mutation anchor: " + find);
  return src.slice(0, start) + body.replace(find, () => edit) + src.slice(end);
}

test("13. Targeted .fungi mutants recompiled to WASM are all killed", async (t) => {
  let killed = 0;
  const failures = [];
  for (const [id, name, find, edit] of POLICY_MUTANTS) {
    try {
      const built = await compileSource(NAME, mutateFlow(source, name, find, edit));
      const mod = new WebAssembly.Module(built.wasm);
      assert.equal(WebAssembly.Module.imports(mod).length, 0, id);
      assert.notDeepEqual(built.wasm, wasmBytes, id);
      const ex = new WebAssembly.Instance(mod).exports;
      let detected = false;
      try {
        wasmOracle(ex);
      } catch (err) {
        if (err && err.code === "ERR_ASSERTION") detected = true;
        else throw err;
      }
      assert.equal(detected, true, id + " survived");
      killed += 1;
    } catch (err) {
      failures.push(id + ": " + String(err && err.message).slice(0, 300));
    }
  }
  assert.deepEqual(failures, []);
  assert.equal(killed, POLICY_MUTANTS.length);
  t.diagnostic("policy mutants killed: " + killed + "/" + POLICY_MUTANTS.length);
});

const HOST_MUTANTS = [
  [
    "host-ignore-wasm-pin",
    "if (!matchesPin(wasm, OPTARGUS_WASM_PIN))",
    "if (false)",
    "integrity"
  ],
  [
    "host-ignore-hash",
    "if (sha256(bytes) !== pin.sha256) return false;",
    "if (false) return false;",
    "integrity"
  ],
  [
    "host-ignore-manifest",
    "if (sha256(manifestBytes) !== MANIFEST_SHA256)",
    "if (false)",
    "integrity"
  ],
  [
    "host-ignore-source",
    "if (!matchesPin(readArtifact(pin.path), pin))",
    "if (false)",
    "integrity"
  ],
  [
    "host-integrity-failure-allows",
    "return failure(\"HOST_INTEGRITY\");",
    "return Object.freeze({ verdict: 1, admitted: true, reasonMask: 0, deniedMask: 0, unknownMask: 0, reasons: [] });",
    "integrity"
  ],
  [
    "host-accept-noninteger",
    "typeof v === \"number\" && Number.isInteger(v)",
    "typeof v === \"number\"",
    "quick-validation"
  ],
  [
    "host-missing-allows",
    "    if (d === undefined) {\n      state = meet(state, 0);\n      return undefined;",
    "    if (d === undefined) {\n      state = meet(state, 1);\n      return 1;",
    "quick-validation"
  ],
  [
    "host-ignore-authorization",
    "const authorization = t.authorizationK3.state === 1 ? t.authorizationK3.value : t.authorizationK3.state;",
    "const authorization = 1;",
    "policy"
  ],
  [
    "host-ignore-hash-mismatch",
    "function equalHash(a, b) {\n  if (a !== b) return -1;",
    "function equalHash(a, b) {\n  if (a !== b) return 1;",
    "policy"
  ],
  [
    "host-ignore-solver",
    "l.add(\"MODEL_IMPLEMENTATION\", and(ex, solverCmp.objective, and(ex, solverCmp.variables, solverCmp.constraints)));",
    "l.add(\"MODEL_IMPLEMENTATION\", 1);",
    "policy"
  ],
  [
    "host-ignore-objective-structure",
    "l.add(\"MODEL_OBJECTIVE\", and(ex, cmp.objective, objective));",
    "l.add(\"MODEL_OBJECTIVE\", objective);",
    "policy"
  ],
  [
    "host-ignore-case-overlap",
    "function overlap(a, b) {\n  let count = 0;",
    "function overlap(a, b) {\n  let count = 0;\n  if (a.length >= 0) return 0;",
    "policy"
  ],
  [
    "host-ignore-duplicate-runs",
    "if (seen.includes(key)) repeated += 1;",
    "if (seen.includes(key)) repeated += 0;",
    "policy"
  ],
  [
    "host-ignore-extra-keys",
    "  const keys = Object.keys(schema);\n  for (const k of Reflect.ownKeys(value)) {\n    if (typeof k !== \"string\" || !keys.includes(k)) state = -1;",
    "  const keys = Object.keys(schema);\n  for (const k of Reflect.ownKeys(value)) {\n    if (false) state = -1;",
    "hostile"
  ],
  [
    "host-release-bypass",
    "const decision = evaluateOptArgus(candidate, context);\n  if (decision.verdict !== 1) {",
    "const decision = evaluateOptArgus(candidate, context);\n  if (false) {",
    "policy"
  ],
  [
    "host-correction-bypass",
    "const decision = evaluateOptArgusCorrection(request, context);\n  if (decision.verdict !== 1) {",
    "const decision = evaluateOptArgusCorrection(request, context);\n  if (false) {",
    "correction"
  ],
  [
    "host-drop-reasons",
    "deniedMask = call(ex, \"oaAddReason\", [deniedMask, checks[reason], -1, R[reason]]);",
    "deniedMask = 0;",
    "policy"
  ]
];

test("14. Targeted host bypass mutants are all killed", async (t) => {
  const original = read("host/optargus.mjs").toString("utf8");
  let killed = 0;
  const failures = [];
  for (const [id, find, edit, kind] of HOST_MUTANTS) {
    try {
      assert.equal(original.split(find).length - 1, 1, id + " mutation anchor");
      await withCopy(async (dir) => {
        fs.writeFileSync(path.join(dir, "host", "optargus.mjs"), original.replace(find, () => edit), "utf8");
        const h = await importCopy(dir);
        let detected = false;
        try {
          if (kind === "integrity") integrityOracle(h, dir);
          else if (kind === "hostile") hostileOracle(h);
          else if (kind === "correction") correctionOracle(h);
          else if (kind === "quick-validation") {
            const f = fixture();
            f.candidate.model.solution[0] = 2.5;
            assertDecision(h.evaluateOptArgus(f.candidate, f.context), -1, "HOST_INVALID_INPUT", "fraction");
            const g = fixture();
            delete g.candidate.model.audit.objectiveK3;
            assertDecision(h.evaluateOptArgus(g.candidate, g.context), 0, "HOST_MISSING_INPUT", "missing");
          } else hostOracle(h);
        } catch (err) {
          if (err && err.code === "ERR_ASSERTION") detected = true;
          else throw err;
        }
        assert.equal(detected, true, id + " survived");
      });
      killed += 1;
    } catch (err) {
      failures.push(id + ": " + String(err && err.message).slice(0, 300));
    }
  }
  assert.deepEqual(failures, []);
  assert.equal(killed, HOST_MUTANTS.length);
  t.diagnostic("host mutants killed: " + killed + "/" + HOST_MUTANTS.length);
});
