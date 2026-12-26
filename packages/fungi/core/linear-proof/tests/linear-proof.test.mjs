import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  proveLinearProblem, verifyLinearCertificate, LINEAR_PROOF_WASM_PIN,
} from "../host/index.mjs";
import { solveLinearProblem } from "../host/solver.mjs";
import { buildLinearProof } from "../wasm/build-wasm.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "linear_proof.fungi.mutations.json"), "utf8"));
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const c = (coeffs, relation, bound) => ({ coeffs, relation, bound });
const authorize = () => 1;

function problem(changes = {}) {
  return {
    variables: 2,
    constraints: [c([2, 1], "le", 5), c([1, 2], "le", 4)],
    goal: c([3, 3], "le", 9),
    ...changes,
  };
}

function bindingOf(p) {
  let binding;
  proveLinearProblem({
    problem: p, authorize,
    solve: (_, b) => { binding = b; return undefined; },
  });
  assert.equal(typeof binding, "string");
  return binding;
}

function capture(p = problem()) {
  const certificate = solveLinearProblem(p, bindingOf(p));
  assert.ok(certificate, JSON.stringify(p));
  return certificate;
}

function verify(certificate, p = problem(), extra = {}) {
  return verifyLinearCertificate({ problem: p, certificate, authorize, ...extra });
}

function refused(r, verdict, reason) {
  assert.equal(r.exit, -1);
  assert.notEqual(r.verdict, 1);
  if (verdict !== undefined) assert.equal(r.verdict, verdict, JSON.stringify(r));
  if (reason !== undefined) assert.equal(r.reason, reason, JSON.stringify(r));
  assert.equal(r.runtimeGuard, "retain");
  for (const key of ["conclusions", "derivedBounds", "stepCount", "binding"]) {
    assert.equal(Object.hasOwn(r, key), false);
  }
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildLinearProof();
  const b = await buildLinearProof();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "linear_proof.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, LINEAR_PROOF_WASM_PIN.bytes);
  assert.equal(sha256(bytes), LINEAR_PROOF_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with independent reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "linear_proof.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) {
    assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
  }
});

test("general linear combinations prove a goal beyond difference constraints", () => {
  const r = proveLinearProblem({ problem: problem(), authorize });
  assert.equal(r.verdict, 1, JSON.stringify(r));
  assert.equal(r.exit, 1);
  assert.equal(r.reason, "entailment-verified");
  assert.deepEqual(r.derivedBounds, [9]);
  assert.equal(r.runtimeGuard, "retain");
  assert.equal(Object.isFrozen(r), true);
  assert.equal(Object.isFrozen(r.derivedBounds), true);
  assert.deepEqual(verify(capture()), r);
});

test("all five relations use integer semantics", () => {
  const cases = [
    ["lt", 3, c([2], "lt", 5), c([2], "le", 3)],
    ["le", 2, c([1], "le", 2), c([1], "lt", 2)],
    ["gt", -3, c([1], "ge", -2), c([1], "ge", -1)],
    ["ge", -3, c([1], "ge", -3), c([1], "gt", -3)],
    ["eq", -3, c([2], "eq", -6), c([1], "le", -4)],
  ];
  for (const [relation, bound, good, bad] of cases) {
    const p = problem({ variables: 1, constraints: [c([1], relation, bound)], goal: good });
    const r = proveLinearProblem({ problem: p, authorize });
    assert.equal(r.verdict, 1, relation + " " + JSON.stringify(r));
    refused(proveLinearProblem({ problem: { ...p, goal: bad }, authorize }), -1, "verified-counterexample");
  }
});

test("intermediate integer tightening proves goals that a single combination cannot", () => {
  const p = problem({
    constraints: [c([2, 0], "le", 1), c([0, 2], "le", 1)],
    goal: c([1, 1], "le", 0),
  });
  const cert = capture(p);
  assert.equal(cert.kind, "entailment");
  assert.equal(cert.steps.length, 3);
  assert.deepEqual(verify(cert, p).derivedBounds, [0]);

  const negative = problem({
    variables: 1,
    constraints: [c([-2], "ge", 3)],
    goal: c([1], "le", -2),
  });
  const n = capture(negative);
  assert.equal(n.steps[0].bound, -2);
  assert.equal(n.steps[0].remainder, 1);
  assert.equal(verify(n, negative).verdict, 1);
});

test("equality goals require both directions", () => {
  const p = problem({ constraints: [c([1, 1], "eq", 3)], goal: c([2, 2], "eq", 6) });
  const cert = capture(p);
  assert.equal(cert.conclusions.length, 2);
  assert.equal(verify(cert, p).verdict, 1);
  refused(verify({ ...cert, conclusions: [cert.conclusions[0]] }, p), -1);
  refused(verify({ ...cert, conclusions: [cert.conclusions[1], cert.conclusions[0]] }, p), -1);
  const counter = problem({ constraints: [c([1, 1], "le", 3)], goal: c([1, 1], "eq", 3) });
  refused(proveLinearProblem({ problem: counter, authorize }), -1, "verified-counterexample");
});

test("counterexamples and integer inconsistencies deny the goal", () => {
  refused(proveLinearProblem({ problem: problem({ goal: c([3, 3], "le", 8) }), authorize }), -1, "verified-counterexample");
  const inconsistent = problem({ variables: 1, constraints: [c([2], "eq", 1)], goal: c([1], "le", 0) });
  const cert = capture(inconsistent);
  assert.equal(cert.kind, "inconsistent");
  refused(verify(cert, inconsistent), -1, "verified-inconsistent-assumptions");

  const p = problem({ goal: c([3, 3], "le", 8) });
  const counter = capture(p);
  refused(verify({ ...counter, values: [0, 0] }, p), -1);
  refused(verify({ ...counter, values: [100, 100] }, p), -1);
  refused(verify({ ...counter, values: [1001, 0] }, p), -1);
  refused(verify({ ...counter, values: [0] }, p), -1);
});

test("constant goals and unresolved searches remain bounded", () => {
  const p = problem({ variables: 1, constraints: [], goal: c([0], "le", 0) });
  assert.equal(proveLinearProblem({ problem: p, authorize }).verdict, 1);
  refused(proveLinearProblem({ problem: { ...p, goal: c([0], "lt", 0) }, authorize }), -1, "verified-counterexample");

  // 3x = 1000 has no integer solution, but the bounded search may not find a proof.
  const unresolved = problem({
    variables: 1,
    constraints: [c([3], "eq", 1000)],
    goal: c([1], "le", 0),
  });
  const r = proveLinearProblem({ problem: unresolved, authorize });
  refused(r);
});

test("forged derivations, negative multipliers and invalid references are denied", () => {
  const cert = capture();
  const step = cert.steps[0];
  const changeStep = changes => ({ ...cert, steps: [{ ...step, ...changes }, ...cert.steps.slice(1)] });
  for (const change of [
    changeStep({ terms: [{ index: 0, multiplier: -1 }, { index: 1, multiplier: 1 }] }),
    changeStep({ terms: [{ index: 0, multiplier: 0 }, { index: 1, multiplier: 1 }] }),
    changeStep({ terms: [{ index: 0, multiplier: 17 }] }),
    changeStep({ terms: [{ index: 2, multiplier: 1 }] }),
    changeStep({ terms: [{ index: -1, multiplier: 1 }] }),
    changeStep({ terms: [{ index: 0, multiplier: 1 }, { index: 0, multiplier: 1 }] }),
    changeStep({ terms: [{ index: 1, multiplier: 1 }, { index: 0, multiplier: 1 }] }),
    changeStep({ terms: Array(17).fill({ index: 0, multiplier: 1 }) }),
    changeStep({ divisor: 0 }),
    changeStep({ divisor: -1 }),
    changeStep({ coeffs: [3, 2] }),
    changeStep({ bound: step.bound - 1 }),
    changeStep({ remainder: step.remainder + 1 }),
    changeStep({ remainder: -1 }),
    { ...cert, steps: Array(17).fill(step) },
    { ...cert, conclusions: [99] },
    { ...cert, conclusions: [0] },
    { ...cert, kind: "inconsistent" },
    { ...cert, kind: "unknown" },
    { ...cert, schema: "other" },
    { ...cert, binding: "0".repeat(64) },
    { ...cert, values: [0, 0] },
    { ...cert, verified: 1 },
  ]) refused(verify(change), -1);

  refused(verify(cert, problem({ goal: c([3, 3], "le", 8) })), -1, "certificate-denied");
  refused(verify(cert, problem({ constraints: [c([2, 1], "lt", 5), c([1, 2], "le", 4)] })), -1, "certificate-denied");

  const p = problem({ variables: 1, constraints: [c([-2], "ge", 3)], goal: c([1], "le", -2) });
  const n = capture(p);
  // Rounding toward zero would weaken this bound; a negative remainder is invalid.
  refused(verify({ ...n, steps: [{ ...n.steps[0], bound: -1, remainder: -1 }] }, p), -1);
});

test("missing evidence and solver failures remain unknown", () => {
  refused(verify(undefined), 0);
  const c = capture();
  const missing = { schema: c.schema, binding: c.binding, kind: c.kind };
  refused(verify(missing), 0, "certificate-unknown");
  refused(proveLinearProblem({ problem: problem(), authorize, solve: () => undefined }), 0);
  refused(proveLinearProblem({ problem: problem(), authorize, solve: () => { throw new Error("solver failed"); } }), 0, "operation-unresolved");
  refused(proveLinearProblem({ problem: undefined, authorize }), 0);
});

test("authorization is fresh and cancellation withholds release", () => {
  const calls = [];
  const r = proveLinearProblem({ problem: problem(), authorize: action => { calls.push(action); return 1; } });
  assert.equal(r.verdict, 1);
  assert.deepEqual(calls, ["linear-proof-start", "linear-proof-release"]);
  for (const [value, expected] of [[-1, -1], [0, 0], [-128, -1], [2, -1], [undefined, 0], [true, -1]]) {
    let solved = 0;
    refused(proveLinearProblem({
      problem: problem(), authorize: () => value,
      solve: () => { solved++; return undefined; },
    }), expected);
    assert.equal(solved, 0);
    refused(proveLinearProblem({
      problem: problem(),
      authorize: action => action === "linear-proof-release" ? value : 1,
    }), expected);
  }
  const controller = new AbortController();
  controller.abort();
  refused(proveLinearProblem({ problem: problem(), authorize, signal: controller.signal }), -1);
  const later = new AbortController();
  refused(proveLinearProblem({
    problem: problem(), authorize, signal: later.signal,
    solve: (p, binding) => { later.abort(); return solveLinearProblem(p, binding); },
  }), -1);
  refused(proveLinearProblem({ problem: problem(), authorize, signal: { aborted: false } }), -1);
  refused(proveLinearProblem({ problem: problem(), authorize: () => { throw new Error("unavailable"); } }), 0);
});

test("malformed inputs, accessors, proxies and reserved keys are refused", () => {
  for (const p of [
    problem({ variables: 0 }),
    problem({ variables: 9 }),
    problem({ constraints: [c([1], "le", 1)] }),
    problem({ constraints: [c([33, 1], "le", 1)] }),
    problem({ constraints: [c([1, 1], "le", 1001)] }),
    problem({ constraints: [c([1, 1], "le", -0)] }),
    problem({ constraints: [c([1, 1], "le", 1.5)] }),
    problem({ constraints: [c([1, 1], "ne", 1)] }),
    problem({ constraints: [c([1, 1], "toString", 1)] }),
    problem({ constraints: Array(17).fill(c([1, 1], "le", 0)) }),
    problem({ constraints: new Array(1) }),
    problem({ extra: 1 }),
    JSON.parse('{"__proto__":{},"variables":1,"constraints":[],"goal":{"coeffs":[1],"relation":"le","bound":0}}'),
  ]) refused(proveLinearProblem({ problem: p, authorize }), -1);

  let reads = 0;
  const accessor = problem();
  Object.defineProperty(accessor, "variables", { enumerable: true, get() { reads++; return 3; } });
  refused(proveLinearProblem({ problem: accessor, authorize }), -1);
  assert.equal(reads, 0);
  refused(proveLinearProblem({ problem: new Proxy(problem(), {}), authorize }), -1);
  const cert = capture();
  refused(verify(new Proxy(cert, {})), -1);
  refused(verify({ ...cert, steps: new Proxy(cert.steps, {}) }), -1);
});

test("verification uses the captured problem even if the caller mutates its input", () => {
  const p = problem();
  const r = proveLinearProblem({
    problem: p, authorize,
    solve: (captured, binding) => {
      assert.equal(Object.isFrozen(captured), true);
      assert.equal(Object.isFrozen(captured.constraints[0]), true);
      p.goal.bound = -100;
      return solveLinearProblem(captured, binding);
    },
  });
  assert.equal(r.verdict, 1);
  assert.deepEqual(r.derivedBounds, [9]);
  refused(verify(capture(), p), -1);
});


test("maximum dimensions and boundary values are checked within bounds", () => {
  const constraints = Array.from({ length: 16 }, () => c(Array(8).fill(-32), "eq", -1000));
  const p = { variables: 8, constraints, goal: c(Array(8).fill(-32), "le", -1000) };
  const cert = {
    schema: "galerina.linear-proof.v1",
    binding: bindingOf(p),
    kind: "entailment",
    steps: [],
    conclusions: [0],
  };
  assert.equal(verify(cert, p).verdict, 1);

  const terms = Array.from({ length: 16 }, (_, i) => ({ index: i * 2, multiplier: 1 }));
  const large = { ...cert, steps: [{ terms, divisor: 16, coeffs: Array(8).fill(-32), bound: -1000, remainder: 0 }], conclusions: [32] };
  assert.equal(verify(large, p).verdict, 1);

  const counterProblem = {
    variables: 8,
    constraints: [c(Array(8).fill(32), "le", 1000)],
    goal: c(Array(8).fill(-32), "le", 1000),
  };
  const counter = {
    schema: "galerina.linear-proof.v1",
    binding: bindingOf(counterProblem),
    kind: "counterexample",
    values: Array(8).fill(-1000),
  };
  refused(verify(counter, counterProblem), -1, "verified-counterexample");
});

test("generated certificates agree with exhaustive enumeration of bounded integer problems", () => {
  let seed = 23;
  const next = n => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % n;
  };
  const holds = (row, x, y) => {
    const v = row.coeffs[0] * x + row.coeffs[1] * y;
    if (row.relation === "lt") return v < row.bound;
    if (row.relation === "le") return v <= row.bound;
    if (row.relation === "gt") return v > row.bound;
    if (row.relation === "ge") return v >= row.bound;
    return v === row.bound;
  };
  const counts = { entailment: 0, counterexample: 0, inconsistent: 0, unknown: 0 };
  for (let run = 0; run < 120; run++) {
    const constraints = [
      c([1, 0], "ge", -2), c([1, 0], "le", 2),
      c([0, 1], "ge", -2), c([0, 1], "le", 2),
    ];
    const count = 1 + next(3);
    for (let i = 0; i < count; i++) {
      constraints.push(c([next(7) - 3, next(7) - 3], ["lt", "le", "gt", "ge", "eq"][next(5)], next(9) - 4));
    }
    const goal = c([next(7) - 3, next(7) - 3], ["lt", "le", "gt", "ge", "eq"][next(5)], next(9) - 4);
    const p = { variables: 2, constraints, goal };
    let feasible = 0;
    let violations = 0;
    for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) {
      if (!constraints.every(row => holds(row, x, y))) continue;
      feasible++;
      if (!holds(goal, x, y)) violations++;
    }
    const cert = solveLinearProblem(p, bindingOf(p));
    if (cert === undefined) {
      counts.unknown++;
      refused(proveLinearProblem({ problem: p, authorize }), 0);
      continue;
    }
    counts[cert.kind]++;
    const r = verify(cert, p);
    if (cert.kind === "entailment") {
      assert.equal(r.verdict, 1, JSON.stringify({ p, cert, r }));
      assert.equal(violations, 0, JSON.stringify(p));
    } else if (cert.kind === "counterexample") {
      refused(r, -1, "verified-counterexample");
      assert.ok(violations > 0, JSON.stringify(p));
    } else {
      refused(r, -1, "verified-inconsistent-assumptions");
      assert.equal(feasible, 0, JSON.stringify(p));
    }
  }
  assert.ok(counts.entailment > 0 && counts.counterexample > 0 && counts.inconsistent > 0, JSON.stringify(counts));
});

test("changed policy artifacts withhold verification", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-linear-proof-"));
  try {
    for (const name of ["host/index.mjs", "host/solver.mjs", "src/linear_proof.fungi", "wasm/linear_proof.wat", "wasm/linear_proof.wasm"]) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.copyFileSync(path.join(root, name), path.join(dir, name));
    }
    const copy = await import(pathToFileURL(path.join(dir, "host", "index.mjs")).href);
    assert.equal(copy.proveLinearProblem({ problem: problem(), authorize }).verdict, 1);
    for (const name of ["src/linear_proof.fungi", "wasm/linear_proof.wat", "wasm/linear_proof.wasm"]) {
      const file = path.join(dir, name);
      const original = fs.readFileSync(file);
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(file, changed);
      refused(copy.proveLinearProblem({ problem: problem(), authorize }), 0, "operation-unresolved");
      fs.writeFileSync(file, original);
    }
    refused(copy.proveLinearProblem({
      problem: problem(),
      authorize: action => {
        if (action === "linear-proof-release") fs.appendFileSync(path.join(dir, "wasm", "linear_proof.wasm"), Buffer.from([0]));
        return 1;
      },
    }), 0, "operation-unresolved");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "linear_proof.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 58);
  assert.equal(r.behavioral.killed, 58);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
