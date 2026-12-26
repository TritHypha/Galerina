import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { proveBranchNarrowing, verifyBranchNarrowingCertificate, BRANCH_NARROWING_WASM_PIN } from "../host/index.mjs";
import { solveBranchNarrowing } from "../host/solver.mjs";
import { buildBranchNarrowing } from "../wasm/build-wasm.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "branch_narrowing.fungi.mutations.json"), "utf8"));
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const authorize = () => 1;
const MIN = -2147483648;
const MAX = 2147483647;
const c = (left, op, value, branch = true) => ({ left, op, right: { constant: value }, branch });
const v = (left, op, right, branch = true) => ({ left, op, right: { variable: right }, branch });
const range = (variable, lower, upper) => ({ kind: "range", variable, lower, upper });
const cmp = (left, op, right) => ({
  kind: "compare", left, op,
  right: typeof right === "number" ? { constant: right } : { variable: right.variable },
});

function problem(changes = {}) {
  return {
    variables: [[-10, 20], [0, 8]],
    paths: [[c(0, ">=", 0), v(0, "<", 1)]],
    obligations: [range(0, 0, 7)],
    immutable: 1,
    ...changes,
  };
}
function capture(p = problem()) {
  let certificate;
  proveBranchNarrowing({
    problem: p, authorize,
    solve: (captured, binding) => {
      certificate = solveBranchNarrowing(captured, binding);
      return certificate;
    },
  });
  assert.ok(certificate);
  return structuredClone(certificate);
}
function verify(certificate, p = problem(), extra = {}) {
  return verifyBranchNarrowingCertificate({ problem: p, certificate, authorize, ...extra });
}
function proved(r) {
  assert.equal(r.verdict, 1, JSON.stringify(r));
  assert.equal(r.exit, 1);
  assert.equal(r.reason, "branch-safety-verified");
  assert.equal(r.runtimeGuard, "retain");
}
function refused(r, verdict, reason) {
  assert.equal(r.exit, -1, JSON.stringify(r));
  assert.notEqual(r.verdict, 1);
  if (verdict !== undefined) assert.equal(r.verdict, verdict, JSON.stringify(r));
  if (reason !== undefined) assert.equal(r.reason, reason, JSON.stringify(r));
  assert.equal(r.runtimeGuard, "retain");
  assert.equal(Object.hasOwn(r, "binding"), false);
  assert.equal(Object.hasOwn(r, "joined"), false);
}
function evaluate(op, a, b) {
  switch (op) {
    case "<": return a < b;
    case "<=": return a <= b;
    case ">": return a > b;
    case ">=": return a >= b;
    case "==": return a === b;
    case "!=": return a !== b;
    default: throw new Error("unknown operator");
  }
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildBranchNarrowing();
  const b = await buildBranchNarrowing();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "branch_narrowing.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, BRANCH_NARROWING_WASM_PIN.bytes);
  assert.equal(sha256(bytes), BRANCH_NARROWING_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with independent reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "branch_narrowing.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.equal(catalogue.targets[0].tests.length, 240);
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("true and false branches narrow both variables", () => {
  const r = proveBranchNarrowing({ problem: problem(), authorize });
  proved(r);
  assert.deepEqual(r.joined, [[0, 7], [1, 8]]);
  assert.equal(Object.isFrozen(r), true);
  assert.equal(Object.isFrozen(r.joined[0]), true);
  assert.deepEqual(verify(capture()), r);

  const negative = problem({
    variables: [[-10, 10]],
    paths: [[c(0, "<", 3, false)]],
    obligations: [range(0, 3, 10)],
  });
  const n = proveBranchNarrowing({ problem: negative, authorize });
  proved(n);
  assert.deepEqual(n.joined, [[3, 10]]);
});

test("equality and disequality narrow endpoints", () => {
  const p = problem({
    variables: [[0, 10], [0, 10]],
    paths: [[c(0, "!=", 0), c(0, "!=", 10), v(1, "==", 0)]],
    obligations: [range(0, 1, 9), range(1, 1, 9)],
  });
  const r = proveBranchNarrowing({ problem: p, authorize });
  proved(r);
  assert.deepEqual(r.joined, [[1, 9], [1, 9]]);
});

test("repeated rounds propagate constraints across a reversed chain", () => {
  const p = problem({
    variables: [[0, 100], [0, 100], [0, 100]],
    paths: [[v(0, "<", 1), v(1, "<", 2), c(2, "<=", 5)]],
    obligations: [range(0, 0, 3), range(1, 1, 4)],
  });
  const cert = capture(p);
  assert.ok(cert.paths[0].steps.length > 3);
  const r = verify(cert, p);
  proved(r);
  assert.deepEqual(r.joined, [[0, 3], [1, 4], [2, 5]]);
});

test("joined branches enclose every reachable path and omit unreachable paths", () => {
  const p = problem({
    variables: [[0, 10]],
    paths: [
      [c(0, "<", 3)],
      [c(0, ">", 7)],
      [c(0, "<", 3), c(0, ">", 7)],
    ],
    obligations: [cmp(0, "!=", 5)],
  });
  const r = proveBranchNarrowing({ problem: p, authorize });
  proved(r);
  assert.deepEqual(r.joined, [[0, 10]]);

  const unsafe = structuredClone(p);
  unsafe.obligations = [range(0, 0, 7)];
  refused(proveBranchNarrowing({ problem: unsafe, authorize }), -1, "verified-counterexample");

  const three = structuredClone(p);
  three.paths[2] = [c(0, "==", 5)];
  three.obligations = [range(0, 0, 10)];
  proved(proveBranchNarrowing({ problem: three, authorize }));
});

test("signed 32-bit boundaries are handled without overflow", () => {
  const cases = [
    [c(0, "<", MIN), "verified-unreachable"],
    [c(0, ">", MAX), "verified-unreachable"],
    [c(0, ">=", MIN, false), "verified-unreachable"],
    [c(0, "<=", MAX, false), "verified-unreachable"],
  ];
  for (const [condition, reason] of cases) {
    const p = problem({ variables: [[MIN, MAX]], paths: [[condition]], obligations: [range(0, MIN, MAX)] });
    refused(proveBranchNarrowing({ problem: p, authorize }), -1, reason);
  }
  const p = problem({
    variables: [[MIN, MAX]],
    paths: [[c(0, "!=", MIN), c(0, "!=", MAX)]],
    obligations: [range(0, MIN + 1, MAX - 1)],
  });
  const r = proveBranchNarrowing({ problem: p, authorize });
  proved(r);
  assert.deepEqual(r.joined, [[MIN + 1, MAX - 1]]);
  for (const value of [MIN, MAX]) {
    const singleton = problem({ variables: [[value, value]], paths: [[c(0, "!=", value)]], obligations: [range(0, MIN, MAX)] });
    refused(proveBranchNarrowing({ problem: singleton, authorize }), -1, "verified-unreachable");
  }
});

test("self-comparisons and unconditional paths are checked", () => {
  for (const op of ["<", ">", "!="]) {
    const p = problem({ paths: [[v(0, op, 0)]] });
    refused(proveBranchNarrowing({ problem: p, authorize }), -1, "verified-unreachable");
  }
  for (const op of ["<=", ">=", "=="]) {
    const p = problem({ variables: [[2, 4]], paths: [[v(0, op, 0)]], obligations: [cmp(0, op, { variable: 0 })] });
    proved(proveBranchNarrowing({ problem: p, authorize }));
  }
  const p = problem({ variables: [[2, 4]], paths: [[]], obligations: [range(0, 2, 4)] });
  proved(proveBranchNarrowing({ problem: p, authorize }));
});

test("imprecise interval evidence remains unknown when no counterexample exists", () => {
  const p = problem({
    variables: [[0, 1], [0, 1]],
    paths: [[v(0, "!=", 1)]],
    obligations: [cmp(0, "!=", { variable: 1 })],
  });
  const cert = capture(p);
  assert.equal(cert.kind, "inconclusive");
  refused(verify(cert, p), 0, "certificate-unknown");
  const forged = { ...cert, kind: "safe" };
  refused(verify(forged, p), 0, "certificate-unknown");
});

test("forged narrowing, ordering, joins and unreachable claims are denied", () => {
  const original = capture();
  const mutations = [
    cert => { cert.paths[0].steps[0].intervals[0][0] = 1; },
    cert => { cert.paths[0].steps[0].intervals[1][1] = 7; },
    cert => { cert.paths[0].steps[1].intervals[0][1] = 8; },
    cert => { cert.paths[0].steps[0].condition = 1; },
    cert => { cert.paths[0].steps.pop(); },
    cert => { cert.paths[0].steps = []; },
    cert => { cert.paths[0].steps[0].intervals = []; },
    cert => { cert.joined[0] = [0, 6]; },
    cert => { cert.paths.push(structuredClone(cert.paths[0])); },
    cert => { cert.kind = "unreachable"; cert.joined = []; },
    cert => { cert.kind = "inconclusive"; },
    cert => { cert.kind = "unknown"; },
    cert => { cert.paths[0].steps[0].intervals[0][0] = MAX + 1; },
  ];
  for (const mutate of mutations) {
    const cert = structuredClone(original);
    mutate(cert);
    refused(verify(cert), -1);
  }
  const changed = problem({ immutable: 1 });
  changed.paths[0][0].branch = false;
  refused(verify(original, changed), -1);

  const unreachable = problem({ paths: [[c(0, ">", 100), c(0, "<", 0)]] });
  const empty = capture(unreachable);
  assert.equal(empty.kind, "unreachable");
  empty.paths[0].steps.push({ condition: 1, intervals: [] });
  refused(verify(empty, unreachable), -1);
});

test("counterexamples must satisfy the initial intervals and the selected path", () => {
  const p = problem({ obligations: [range(0, 0, 3)] });
  const cert = capture(p);
  assert.equal(cert.kind, "counterexample");
  refused(verify(cert, p), -1, "verified-counterexample");
  for (const values of [[-1, 2], [4, 4], [21, 8], [2, 8], [4]]) {
    const forged = structuredClone(cert);
    forged.counterexample.values = values;
    refused(verify(forged, p), -1);
  }
  const falseBranch = problem({
    variables: [[-2, 2], [-2, 2]],
    paths: [[v(1, "!=", 0), v(1, "!=", 0, false)]],
    obligations: [range(0, -1, 1)],
  });
  refused(proveBranchNarrowing({ problem: falseBranch, authorize }), 0, "certificate-unknown");
  const falseOnly = problem({
    variables: [[-2, 2]],
    paths: [[c(0, "<", 0, false)]],
    obligations: [range(0, 0, 1)],
  });
  const falseCertificate = capture(falseOnly);
  assert.deepEqual(falseCertificate.counterexample.values, [2]);
  refused(verify(falseCertificate, falseOnly), -1, "verified-counterexample");
  const forged = structuredClone(cert);
  forged.counterexample.path = 1;
  refused(verify(forged, p), -1);
});

test("missing evidence and solver failures remain unknown", () => {
  refused(verifyBranchNarrowingCertificate({ problem: problem(), certificate: undefined, authorize }), 0);
  refused(proveBranchNarrowing({ problem: problem(), authorize, solve: () => undefined }), 0);
  refused(proveBranchNarrowing({ problem: problem(), authorize, solve: () => { throw new Error("failed"); } }), 0);
  for (const immutable of [0, -1, -128]) {
    refused(proveBranchNarrowing({ problem: problem({ immutable }), authorize }), immutable === 0 ? 0 : -1);
  }
  const p = problem();
  delete p.paths;
  refused(proveBranchNarrowing({ problem: p, authorize }), 0);
});

test("authorization is fresh and cancellation withholds release", () => {
  const calls = [];
  proved(proveBranchNarrowing({ problem: problem(), authorize: action => { calls.push(action); return 1; } }));
  assert.deepEqual(calls, ["branch-narrowing-start", "branch-narrowing-release"]);
  for (const value of [0, -1, -128, undefined, true]) {
    const expected = value === 0 || value === undefined ? 0 : -1;
    refused(proveBranchNarrowing({ problem: problem(), authorize: () => value }), expected);
    refused(proveBranchNarrowing({
      problem: problem(),
      authorize: action => action === "branch-narrowing-release" ? value : 1,
    }), expected);
  }
  const controller = new AbortController();
  refused(proveBranchNarrowing({
    problem: problem(),
    signal: controller.signal,
    authorize: action => {
      if (action === "branch-narrowing-release") controller.abort();
      return 1;
    },
  }), -1);
  refused(proveBranchNarrowing({ problem: problem(), authorize, signal: {} }), -1);
});

test("malformed inputs, accessors, proxies and limits are refused", () => {
  const bad = [
    { variables: [] },
    { variables: [[2, 1]] },
    { variables: [[MIN - 1, 0]] },
    { variables: [[0, MAX + 1]] },
    { variables: [[-0, 1]] },
    { variables: [[0.5, 1]] },
    { variables: [[Number.NaN, 1]] },
    { variables: Array.from({ length: 17 }, () => [0, 1]) },
    { paths: [] },
    { paths: Array.from({ length: 9 }, () => []) },
    { paths: [Array.from({ length: 33 }, () => c(0, "<", 1))] },
    { paths: [[c(2, "<", 1)]] },
    { paths: [[c(0, "=>", 1)]] },
    { paths: [[{ left: 0, op: "<", right: { constant: 1, variable: 1 }, branch: true }]] },
    { paths: [[{ left: 0, op: "<", right: { constant: 1 }, branch: 1 }]] },
    { obligations: [] },
    { obligations: [range(0, 3, 2)] },
    { extra: 1 },
  ];
  for (const change of bad) refused(proveBranchNarrowing({ problem: problem(change), authorize }), -1);
  let accessed = false;
  const accessor = problem();
  Object.defineProperty(accessor, "immutable", { enumerable: true, get() { accessed = true; return 1; } });
  refused(proveBranchNarrowing({ problem: accessor, authorize }), -1);
  assert.equal(accessed, false);
  refused(proveBranchNarrowing({ problem: new Proxy(problem(), {}), authorize }), -1);
  const sparse = problem();
  delete sparse.variables[0];
  refused(proveBranchNarrowing({ problem: sparse, authorize }), -1);
});

test("verification uses the captured problem even if the caller mutates its input", () => {
  const p = problem();
  const r = proveBranchNarrowing({
    problem: p, authorize,
    solve: (captured, binding) => {
      p.variables[0] = [100, 200];
      return solveBranchNarrowing(captured, binding);
    },
  });
  proved(r);
  assert.deepEqual(r.joined, [[0, 7], [1, 8]]);
});

test("generated certificates are sound against exhaustive small integer domains", () => {
  let seed = 22;
  const random = n => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % n;
  };
  const operators = ["<", "<=", ">", ">=", "==", "!="];
  const counts = { safe: 0, counterexample: 0, unreachable: 0, inconclusive: 0 };
  for (let iteration = 0; iteration < 160; iteration++) {
    const paths = [];
    const pathCount = 1 + random(2);
    for (let j = 0; j < pathCount; j++) {
      const conditions = [];
      const count = random(4);
      for (let k = 0; k < count; k++) {
        const left = random(2);
        const op = operators[random(6)];
        const branch = random(2) === 1;
        conditions.push(random(2) === 0 ? c(left, op, random(5) - 2, branch) : v(left, op, random(2), branch));
      }
      paths.push(conditions);
    }
    const obligation = random(2) === 0
      ? range(random(2), -1, 1)
      : cmp(random(2), operators[random(6)], { variable: random(2) });
    const p = problem({ variables: [[-2, 2], [-2, 2]], paths, obligations: [obligation] });
    const cert = capture(p);
    const r = verify(cert, p);
    counts[cert.kind]++;
    let reachable = 0;
    let violations = 0;
    for (let pathIndex = 0; pathIndex < paths.length; pathIndex++) {
      for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) {
        const values = [x, y];
        const rhs = condition => Object.hasOwn(condition.right, "variable") ? values[condition.right.variable] : condition.right.constant;
        const onPath = paths[pathIndex].every(condition => evaluate(condition.op, values[condition.left], rhs(condition)) === condition.branch);
        if (!onPath) continue;
        reachable++;
        for (const step of cert.paths[pathIndex].steps) {
          assert.equal(step.intervals.length, 2);
          for (let i = 0; i < 2; i++) {
            assert.ok(values[i] >= step.intervals[i][0] && values[i] <= step.intervals[i][1]);
          }
        }
        const ok = obligation.kind === "range"
          ? values[obligation.variable] >= obligation.lower && values[obligation.variable] <= obligation.upper
          : evaluate(obligation.op, values[obligation.left], rhs(obligation));
        if (!ok) violations++;
      }
    }
    if (r.verdict === 1) {
      assert.ok(reachable > 0);
      assert.equal(violations, 0);
    } else refused(r);
    if (cert.kind === "counterexample") assert.ok(violations > 0);
    if (cert.kind === "unreachable") assert.equal(reachable, 0);
  }
  assert.ok(counts.safe > 0 && counts.counterexample > 0 && counts.unreachable > 0, JSON.stringify(counts));
});

test("changed policy artifacts withhold verification", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-branch-narrowing-"));
  try {
    for (const name of ["host/index.mjs", "host/solver.mjs", "src/branch_narrowing.fungi", "wasm/branch_narrowing.wat", "wasm/branch_narrowing.wasm"]) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.copyFileSync(path.join(root, name), path.join(dir, name));
    }
    const copy = await import(pathToFileURL(path.join(dir, "host", "index.mjs")).href);
    proved(copy.proveBranchNarrowing({ problem: problem(), authorize }));
    for (const name of ["src/branch_narrowing.fungi", "wasm/branch_narrowing.wat", "wasm/branch_narrowing.wasm"]) {
      const file = path.join(dir, name);
      const original = fs.readFileSync(file);
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(file, changed);
      refused(copy.proveBranchNarrowing({ problem: problem(), authorize }), 0, "operation-unresolved");
      fs.writeFileSync(file, original);
    }
    refused(copy.proveBranchNarrowing({
      problem: problem(),
      authorize: action => {
        if (action === "branch-narrowing-release") fs.appendFileSync(path.join(dir, "wasm", "branch_narrowing.wasm"), Buffer.from([0]));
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
    configName: "branch_narrowing.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 86);
  assert.equal(r.behavioral.killed, 86);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
