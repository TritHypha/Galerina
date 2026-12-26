import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  proveRelationalProblem, verifyRelationalCertificate, RELATIONAL_PROOF_WASM_PIN,
} from "../host/index.mjs";
import { solveRelationalProblem } from "../host/solver.mjs";
import { buildRelationalProof } from "../wasm/build-wasm.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "relational_proof.fungi.mutations.json"), "utf8"));
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const e = (from, to, bound) => ({ from, to, bound });
const authorize = () => 1;

function problem(changes = {}) {
  return {
    variables: 3,
    constraints: [e(1, 2, 2), e(2, 3, 3)],
    branches: [{ variable: 1, relation: "lt", bound: 5 }],
    goal: e(0, 3, 9),
    ...changes,
  };
}

function capture(p = problem()) {
  let certificate;
  proveRelationalProblem({
    problem: p, authorize,
    solve: (captured, binding) => {
      certificate = solveRelationalProblem(captured, binding);
      return certificate;
    },
  });
  assert.ok(certificate);
  return certificate;
}

function verify(certificate, p = problem(), extra = {}) {
  return verifyRelationalCertificate({ problem: p, certificate, authorize, ...extra });
}

function refused(r, verdict, reason) {
  assert.equal(r.exit, -1);
  assert.notEqual(r.verdict, 1);
  if (verdict !== undefined) assert.equal(r.verdict, verdict, JSON.stringify(r));
  if (reason !== undefined) assert.equal(r.reason, reason, JSON.stringify(r));
  assert.equal(r.runtimeGuard, "retain");
  assert.equal(Object.hasOwn(r, "path"), false);
  assert.equal(Object.hasOwn(r, "derivedBound"), false);
  assert.equal(Object.hasOwn(r, "binding"), false);
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildRelationalProof();
  const b = await buildRelationalProof();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "relational_proof.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, RELATIONAL_PROOF_WASM_PIN.bytes);
  assert.equal(sha256(bytes), RELATIONAL_PROOF_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with independent reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "relational_proof.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  for (const t of catalogue.targets[0].tests) {
    assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
  }
});

test("transitive constraints and strict integer branches prove a relational goal", () => {
  const r = proveRelationalProblem({ problem: problem(), authorize });
  assert.equal(r.verdict, 1, JSON.stringify(r));
  assert.equal(r.exit, 1);
  assert.equal(r.reason, "entailment-verified");
  assert.deepEqual(r.path, [2, 0, 1]);
  assert.equal(r.derivedBound, 9);
  assert.equal(r.runtimeGuard, "retain");
  assert.equal(Object.isFrozen(r), true);
  assert.equal(Object.isFrozen(r.path), true);
  assert.deepEqual(verify(capture()), r);
});

test("all four branch relations use integer semantics", () => {
  const cases = [
    ["lt", e(0, 1, 4), e(0, 1, 3)],
    ["le", e(0, 1, 5), e(0, 1, 4)],
    ["gt", e(1, 0, -6), e(1, 0, -7)],
    ["ge", e(1, 0, -5), e(1, 0, -6)],
  ];
  for (const [relation, good, bad] of cases) {
    const p = problem({ variables: 1, constraints: [], branches: [{ variable: 1, relation, bound: 5 }], goal: good });
    assert.equal(proveRelationalProblem({ problem: p, authorize }).verdict, 1, relation);
    refused(proveRelationalProblem({ problem: { ...p, goal: bad }, authorize }), -1, "verified-counterexample");
  }
});

test("counterexamples and inconsistent assumptions deny the goal", () => {
  refused(proveRelationalProblem({ problem: problem({ goal: e(0, 3, 8) }), authorize }), -1, "verified-counterexample");
  refused(proveRelationalProblem({ problem: problem({ constraints: [], branches: [] }), authorize }), -1, "verified-counterexample");
  const inconsistent = problem({ constraints: [e(1, 2, 1), e(2, 1, -2)] });
  refused(proveRelationalProblem({ problem: inconsistent, authorize }), -1, "verified-inconsistent-assumptions");
  const self = problem({ constraints: [e(3, 3, -1)] });
  refused(proveRelationalProblem({ problem: self, authorize }), -1, "verified-inconsistent-assumptions");
});

test("empty paths prove only reflexive goals and zero cycles are not contradictions", () => {
  const p = problem({ constraints: [e(1, 2, 0), e(2, 1, 0)], branches: [], goal: e(1, 1, 0) });
  const r = proveRelationalProblem({ problem: p, authorize });
  assert.equal(r.verdict, 1);
  assert.deepEqual(r.path, []);
  assert.equal(r.derivedBound, 0);
  refused(proveRelationalProblem({ problem: { ...p, goal: e(1, 1, -1) }, authorize }), -1, "verified-counterexample");
  const c = capture();
  refused(verify({ ...c, path: [] }), -1, "certificate-denied");
  refused(verify({ ...c, kind: "inconsistent", path: [] }), -1, "certificate-denied");
  const z = capture(p);
  refused(verify({ ...z, kind: "inconsistent", path: [0, 1] }, p), -1, "certificate-denied");
});

test("forged, disconnected and mismatched certificates are denied", () => {
  const c = capture();
  for (const change of [
    { path: [2, 1, 0] },
    { path: [0, 1] },
    { path: [2, 0] },
    { path: [3] },
    { path: [-1] },
    { path: [0.5] },
    { path: Array(18).fill(0) },
    { kind: "unknown" },
    { schema: "other" },
    { binding: "0".repeat(64) },
    { values: [0, 0, 0] },
    { verified: 1 },
  ]) refused(verify({ ...c, ...change }), -1);

  refused(verify(c, problem({ goal: e(0, 3, 8) })), -1, "certificate-denied");
  refused(verify(c, problem({ branches: [{ variable: 1, relation: "le", bound: 5 }] })), -1, "certificate-denied");
  const p = problem({ goal: e(0, 3, 8) });
  const counter = capture(p);
  assert.equal(counter.kind, "counterexample");
  refused(verify({ ...counter, values: [0, 0, 0] }, p), -1, "certificate-denied");
  refused(verify({ ...counter, values: [0, 0, 100001] }, p), -1, "certificate-denied");
  refused(verify({ ...counter, values: [0, 0] }, p), -1, "certificate-denied");
});

test("missing evidence and solver failures remain unknown", () => {
  refused(verify(undefined), 0);
  const c = capture();
  const missing = { schema: c.schema, binding: c.binding, kind: c.kind };
  refused(verify(missing), 0, "certificate-unknown");
  refused(proveRelationalProblem({ problem: problem(), authorize, solve: () => undefined }), 0);
  refused(proveRelationalProblem({ problem: problem(), authorize, solve: () => { throw new Error("solver failed"); } }), 0, "operation-unresolved");
  refused(proveRelationalProblem({ problem: undefined, authorize }), 0);
});

test("authorization is fresh and cancellation withholds release", () => {
  const calls = [];
  const r = proveRelationalProblem({ problem: problem(), authorize: action => { calls.push(action); return 1; } });
  assert.equal(r.verdict, 1);
  assert.deepEqual(calls, ["relational-proof-start", "relational-proof-release"]);
  for (const [value, expected] of [[-1, -1], [0, 0], [-128, -1], [2, -1], [undefined, 0], [true, -1]]) {
    let solved = 0;
    refused(proveRelationalProblem({
      problem: problem(), authorize: () => value,
      solve: () => { solved++; return undefined; },
    }), expected);
    assert.equal(solved, 0);
    refused(proveRelationalProblem({
      problem: problem(),
      authorize: action => action === "relational-proof-release" ? value : 1,
    }), expected);
  }
  const controller = new AbortController();
  controller.abort();
  refused(proveRelationalProblem({ problem: problem(), authorize, signal: controller.signal }), -1);
  const later = new AbortController();
  refused(proveRelationalProblem({
    problem: problem(), authorize, signal: later.signal,
    solve: (p, binding) => { later.abort(); return solveRelationalProblem(p, binding); },
  }), -1);
  refused(proveRelationalProblem({ problem: problem(), authorize, signal: { aborted: false } }), -1);
  refused(proveRelationalProblem({ problem: problem(), authorize: () => { throw new Error("unavailable"); } }), 0);
});

test("malformed inputs, accessors, proxies and reserved keys are refused", () => {
  for (const p of [
    problem({ variables: 0 }),
    problem({ variables: 17 }),
    problem({ constraints: [e(0, 4, 1)] }),
    problem({ constraints: [e(0, 1, 1001)] }),
    problem({ constraints: [e(0, 1, -0)] }),
    problem({ constraints: [e(0, 1, 1.5)] }),
    problem({ constraints: Array(65).fill(e(0, 1, 0)) }),
    problem({ constraints: new Array(1) }),
    problem({ branches: [{ variable: 0, relation: "lt", bound: 1 }] }),
    problem({ branches: [{ variable: 1, relation: "eq", bound: 1 }] }),
    problem({ branches: [{ variable: 1, relation: "lt", bound: 1000 }] }),
    problem({ extra: 1 }),
    JSON.parse('{"__proto__":{},"variables":1,"constraints":[],"branches":[],"goal":{"from":0,"to":1,"bound":0}}'),
  ]) refused(proveRelationalProblem({ problem: p, authorize }), -1);

  let reads = 0;
  const accessor = problem();
  Object.defineProperty(accessor, "variables", { enumerable: true, get() { reads++; return 3; } });
  refused(proveRelationalProblem({ problem: accessor, authorize }), -1);
  assert.equal(reads, 0);
  refused(proveRelationalProblem({ problem: new Proxy(problem(), {}), authorize }), -1);
  const c = capture();
  refused(verify(new Proxy(c, {})), -1);
  refused(verify({ ...c, path: new Proxy(c.path, {}) }), -1);
});

test("verification uses the captured problem even if the caller mutates its input", () => {
  const p = problem();
  const r = proveRelationalProblem({
    problem: p, authorize,
    solve: (captured, binding) => {
      assert.equal(Object.isFrozen(captured), true);
      assert.equal(Object.isFrozen(captured.constraints[0]), true);
      p.goal.bound = -100;
      return solveRelationalProblem(captured, binding);
    },
  });
  assert.equal(r.verdict, 1);
  assert.equal(r.derivedBound, 9);
  refused(verify(capture(), p), -1);
});

test("maximum variable count and long paths are checked within bounds", () => {
  const constraints = [e(0, 1, -1000)];
  for (let i = 1; i < 16; i++) constraints.push(e(i, i + 1, -1000));
  const p = problem({ variables: 16, constraints, branches: [], goal: e(0, 16, -1000) });
  const r = proveRelationalProblem({ problem: p, authorize });
  assert.equal(r.verdict, 1, JSON.stringify(r));
  assert.equal(r.path.length, 16);
  assert.equal(r.derivedBound, -16000);
  const cycle = problem({ variables: 16, constraints: [...constraints, e(16, 0, 1000)], branches: [], goal: e(0, 1, 0) });
  const c = capture(cycle);
  assert.equal(c.kind, "inconsistent");
  assert.equal(c.path.length, 17);
  refused(verify(c, cycle), -1, "verified-inconsistent-assumptions");
});

test("generated certificates agree with exhaustive enumeration of bounded integer problems", () => {
  let seed = 19;
  const next = n => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % n;
  };
  const counts = { entailment: 0, counterexample: 0, inconsistent: 0 };
  for (let run = 0; run < 160; run++) {
    const constraints = [e(0, 1, 2), e(1, 0, 2), e(0, 2, 2), e(2, 0, 2)];
    const count = next(4);
    for (let i = 0; i < count; i++) constraints.push(e(next(3), next(3), next(7) - 3));
    const branches = [];
    if (next(2) === 1) branches.push({ variable: 1 + next(2), relation: ["lt", "le", "gt", "ge"][next(4)], bound: next(5) - 2 });
    const goal = e(next(3), next(3), next(7) - 3);
    const p = { variables: 2, constraints, branches, goal };
    let feasible = 0;
    let violations = 0;
    for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) {
      const a = [0, x, y];
      if (!constraints.every(c => a[c.to] - a[c.from] <= c.bound)) continue;
      if (!branches.every(b => {
        const v = a[b.variable];
        if (b.relation === "lt") return v < b.bound;
        if (b.relation === "le") return v <= b.bound;
        if (b.relation === "gt") return v > b.bound;
        return v >= b.bound;
      })) continue;
      feasible++;
      if (a[goal.to] - a[goal.from] > goal.bound) violations++;
    }
    const expected = feasible === 0 ? "inconsistent" : violations === 0 ? "entailment" : "counterexample";
    const c = capture(p);
    assert.equal(c.kind, expected, JSON.stringify(p));
    counts[expected]++;
    const r = verify(c, p);
    if (expected === "entailment") assert.equal(r.verdict, 1, JSON.stringify(p));
    else refused(r, -1, expected === "inconsistent" ? "verified-inconsistent-assumptions" : "verified-counterexample");
  }
  assert.ok(counts.entailment > 0 && counts.counterexample > 0 && counts.inconsistent > 0);
});

test("changed policy artifacts withhold verification", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-relational-proof-"));
  try {
    for (const name of ["host/index.mjs", "host/solver.mjs", "src/relational_proof.fungi", "wasm/relational_proof.wat", "wasm/relational_proof.wasm"]) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.copyFileSync(path.join(root, name), path.join(dir, name));
    }
    const copy = await import(pathToFileURL(path.join(dir, "host", "index.mjs")).href);
    assert.equal(copy.proveRelationalProblem({ problem: problem(), authorize }).verdict, 1);
    for (const name of ["src/relational_proof.fungi", "wasm/relational_proof.wat", "wasm/relational_proof.wasm"]) {
      const file = path.join(dir, name);
      const original = fs.readFileSync(file);
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(file, changed);
      refused(copy.proveRelationalProblem({ problem: problem(), authorize }), 0, "operation-unresolved");
      fs.writeFileSync(file, original);
    }
    refused(copy.proveRelationalProblem({
      problem: problem(),
      authorize: action => {
        if (action === "relational-proof-release") fs.appendFileSync(path.join(dir, "wasm", "relational_proof.wasm"), Buffer.from([0]));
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
    configName: "relational_proof.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 81);
  assert.equal(r.behavioral.killed, 81);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
