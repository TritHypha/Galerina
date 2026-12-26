import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { proveGuards, verifyGuardCertificate, GUARD_PROOF_WASM_PIN } from "../host/index.mjs";
import { solveGuardProof } from "../host/solver.mjs";
import { buildGuardProof } from "../wasm/build-wasm.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "guard_proof.fungi.mutations.json"), "utf8"));
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const authorize = () => 1;
const MIN = -2147483648;
const MAX = 2147483647;
const program = (inputs, nodes, immutable = 1) => ({ inputs, nodes, immutable });
const basic = () => program([[0, 5], [1, 3]], [
  { op: "add", left: 0, right: 1 },
  { op: "bounds", value: 2, length: 9 },
  { op: "mul", left: 3, right: 1 },
  { op: "ensure", value: 4, lower: 0, upper: 24 },
]);
const run = (problem = basic(), extra = {}) => proveGuards({ problem, authorize, ...extra });
function certificate(problem = basic()) {
  let saved;
  proveGuards({ problem, authorize, solve: (p, b) => { saved = solveGuardProof(p, b); return saved; } });
  assert.ok(saved);
  return structuredClone(saved);
}
const verify = (problem, cert, extra = {}) => verifyGuardCertificate({ problem, certificate: cert, authorize, ...extra });

function refused(r, verdict, reason) {
  assert.equal(r.exit, -1, JSON.stringify(r));
  assert.notEqual(r.verdict, 1);
  if (verdict !== undefined) assert.equal(r.verdict, verdict, JSON.stringify(r));
  if (reason !== undefined) assert.equal(r.reason, reason, JSON.stringify(r));
  assert.equal(r.runtimeGuard, "retain");
  for (const key of ["binding", "ranges", "checked", "guards"]) assert.equal(Object.hasOwn(r, key), false);
}
function accepted(r) {
  assert.equal(r.verdict, 1, JSON.stringify(r));
  assert.equal(r.exit, 1);
  assert.equal(r.reason, "guards-verified");
  assert.equal(r.runtimeGuard, "retain");
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildGuardProof();
  const b = await buildGuardProof();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "guard_proof.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, GUARD_PROOF_WASM_PIN.bytes);
  assert.equal(sha256(bytes), GUARD_PROOF_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with independent reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "guard_proof.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("safe program releases immutable verified intervals and retains guards", () => {
  const r = run();
  accepted(r);
  assert.deepEqual(r.ranges, [[0, 5], [1, 3], [1, 8], [1, 8], [1, 24], [1, 24]]);
  assert.equal(r.checked, 4);
  assert.equal(r.guards, 4);
  assert.equal(Object.isFrozen(r), true);
  assert.equal(Object.isFrozen(r.ranges), true);
  assert.equal(r.ranges.every(Object.isFrozen), true);
  accepted(verify(basic(), certificate()));
});

test("all supported operations cover signed 32-bit endpoints", () => {
  const p = program([[MIN, MAX]], [
    { op: "const", value: MIN },
    { op: "min", left: 0, right: 1 },
    { op: "max", left: 0, right: 1 },
    { op: "const", value: 0 },
    { op: "add", left: 0, right: 4 },
    { op: "sub", left: 5, right: 4 },
    { op: "const", value: 1 },
    { op: "mul", left: 6, right: 7 },
    { op: "ensure", value: 8, lower: MIN, upper: MAX },
  ]);
  const r = run(p);
  accepted(r);
  assert.deepEqual(r.ranges.at(-1), [MIN, MAX]);
  const negative = run(program([[-5, -2], [-4, 3]], [{ op: "mul", left: 0, right: 1 }]));
  accepted(negative);
  assert.deepEqual(negative.ranges[2], [-15, 20]);
});

test("concrete overflow, ensure and bounds failures are verified counterexamples", () => {
  const cases = [
    program([[MAX - 1, MAX]], [{ op: "add", left: 0, right: 0 }]),
    program([[MIN, MIN + 1]], [{ op: "sub", left: 0, right: 0 }, { op: "const", value: 1 }, { op: "sub", left: 0, right: 2 }]),
    program([[MIN, MIN]], [{ op: "const", value: -1 }, { op: "mul", left: 0, right: 1 }]),
    program([[0, 10]], [{ op: "ensure", value: 0, lower: 1, upper: 9 }]),
    program([[-1, 3]], [{ op: "bounds", value: 0, length: 4 }]),
    program([[0, 0]], [{ op: "bounds", value: 0, length: 0 }]),
  ];
  for (const p of cases) {
    refused(run(p), -1, "verified-counterexample");
    assert.equal(certificate(p).kind, "counterexample");
  }
});

test("conservative intervals and incomplete certificates remain unknown", () => {
  const correlated = program([[-2, 2]], [
    { op: "sub", left: 0, right: 0 },
    { op: "ensure", value: 1, lower: 0, upper: 0 },
  ]);
  refused(run(correlated), 0, "certificate-unknown");
  const p = basic();
  const c = certificate(p);
  c.steps.pop();
  refused(verify(p, c), 0);
  c.steps = [];
  refused(verify(p, c), 0);
  refused(verify(p, { schema: c.schema, binding: c.binding, kind: "inconclusive" }), 0);
  refused(run(p, { solve: () => undefined }), 0);

  const unsafe = program([[0, 10]], [{ op: "bounds", value: 0, length: 5 }]);
  const b = certificate(unsafe).binding;
  refused(verify(unsafe, { schema: c.schema, binding: b, kind: "safe", steps: [{ range: [0, 10], corners: [] }] }), 0);
});

test("forged safe certificates are denied", () => {
  const p = basic();
  const changes = [
    c => { c.steps[0].corners[0]++; },
    c => { c.steps[0].corners[3]--; },
    c => { c.steps[0].range = [2, 8]; },
    c => { c.steps[0].range = [1, 7]; },
    c => { c.steps[0].range = [0, 8]; },
    c => { c.steps[0].range = [8, 1]; },
    c => { c.steps[1].range = [1, 4]; },
    c => { c.steps[1].corners = [1, 1, 1, 1]; },
    c => { c.steps.push(c.steps[0]); },
    c => { c.steps[0].extra = 1; },
    c => { c.kind = "approved"; },
  ];
  for (const change of changes) {
    const c = certificate(p);
    change(c);
    refused(verify(p, c), -1);
  }
  const overflow = program([[MAX, MAX]], [{ op: "add", left: 0, right: 0 }]);
  const binding = certificate(overflow).binding;
  refused(verify(overflow, {
    schema: "galerina.guard-proof.v1", binding, kind: "safe",
    steps: [{ range: [-2, -2], corners: [-2, -2, -2, -2] }],
  }), -1);
});

test("forged counterexamples are denied", () => {
  const p = program([[0, 10]], [
    { op: "const", value: 1 },
    { op: "add", left: 0, right: 1 },
    { op: "bounds", value: 2, length: 5 },
  ]);
  const original = certificate(p);
  assert.equal(original.kind, "counterexample");
  refused(verify(p, original), -1, "verified-counterexample");
  const changes = [
    c => { c.inputs = [11]; },
    c => { c.inputs = [-1]; },
    c => { c.values[0] = 2; },
    c => { c.values[1]++; },
    c => { c.failure = 0; c.values = []; },
    c => { c.failure = 1; c.values = []; },
    c => { c.failure = 4; },
    c => { c.values.pop(); },
    c => { c.inputs = [0]; c.values = [1, 1]; },
  ];
  for (const change of changes) {
    const c = structuredClone(original);
    change(c);
    refused(verify(p, c), -1);
  }

  const early = program([[0, 10]], [
    { op: "bounds", value: 0, length: 5 },
    { op: "ensure", value: 0, lower: 0, upper: 5 },
  ]);
  const e = certificate(early);
  refused(verify(early, { ...e, inputs: [10], values: [10], failure: 2 }), -1);
});

test("certificates are bound to the complete problem", () => {
  const p = basic();
  const c = certificate(p);
  const changed = basic();
  changed.nodes[1].length = 10;
  refused(verify(changed, c), -1, "binding-mismatch");
  refused(verify(p, { ...c, binding: "0".repeat(64) }), -1, "binding-mismatch");
  refused(verify(p, { ...c, schema: "other" }), -1, "binding-mismatch");
});

test("malformed programs and forward references are refused before solving", () => {
  let calls = 0;
  const solve = (p, b) => { calls++; return solveGuardProof(p, b); };
  const bad = [
    null, [], {},
    program([], [{ op: "bounds", value: 0, length: 1 }]),
    program(Array.from({ length: 9 }, () => [0, 0]), [{ op: "bounds", value: 0, length: 1 }]),
    program([[0, 1]], []),
    program([[0, 1]], Array.from({ length: 33 }, () => ({ op: "bounds", value: 0, length: 2 }))),
    program([[2, 1]], [{ op: "bounds", value: 0, length: 1 }]),
    program([[0, 1]], [{ op: "add", left: 0, right: 1 }]),
    program([[0, 1]], [{ op: "add", left: -1, right: 0 }]),
    program([[0, 1]], [{ op: "divide", left: 0, right: 0 }]),
    program([[0, 1]], [{ op: "__proto__", left: 0, right: 0 }]),
    program([[0, 1]], [{ op: "bounds", value: 0, length: -1 }]),
    program([[0, 1]], [{ op: "ensure", value: 0, lower: 2, upper: 1 }]),
    program([[0, 1]], [{ op: "const", value: 1, left: 0 }, { op: "bounds", value: 0, length: 2 }]),
    program([[0, MAX + 1]], [{ op: "bounds", value: 0, length: 2 }]),
    program([[-0, 1]], [{ op: "bounds", value: 0, length: 2 }]),
    program([[0.5, 1]], [{ op: "bounds", value: 0, length: 2 }]),
    program([[0, Number.NaN]], [{ op: "bounds", value: 0, length: 2 }]),
    program(new Array(1), [{ op: "bounds", value: 0, length: 2 }]),
    program([[0, 1]], [{ op: "bounds", value: 0, length: 2 }], -1),
    program([[0, 1]], [{ op: "bounds", value: 0, length: 2 }], -128),
  ];
  for (const p of bad) refused(proveGuards({ problem: p, authorize, solve }));
  refused(run(program([[0, 1]], [{ op: "const", value: 1 }]), { solve }), 0);
  refused(run({ ...basic(), immutable: 0 }, { solve }), 0);
  refused(run({ inputs: basic().inputs, nodes: basic().nodes }, { solve }), 0);
  assert.equal(calls, 0);
});

test("accessors, proxies and malformed certificates are refused without invoking getters", () => {
  let reads = 0;
  const p = basic();
  Object.defineProperty(p, "inputs", { enumerable: true, get() { reads++; return [[0, 1]]; } });
  refused(run(p), -1);
  refused(run(new Proxy(basic(), {})), -1);
  const c = certificate();
  refused(verify(basic(), new Proxy(c, {})), -1);
  const accessor = { ...c };
  Object.defineProperty(accessor, "steps", { enumerable: true, get() { reads++; return c.steps; } });
  refused(verify(basic(), accessor), -1);
  const cyclic = { ...c };
  cyclic.steps = [cyclic];
  refused(verify(basic(), cyclic), -1);
  refused(verify(basic(), JSON.parse('{"__proto__":{}}')), -1);
  const missing = structuredClone(c);
  delete missing.steps[0].range;
  refused(verify(basic(), missing), 0);
  assert.equal(reads, 0);
});

test("maximum program size and generated small programs agree with exhaustive evaluation", () => {
  const nodes = [{ op: "const", value: 1 }];
  for (let i = 1; i < 32; i++) nodes.push({ op: "add", left: 7 + i, right: 8 });
  const maximum = run(program(Array.from({ length: 8 }, () => [0, 1]), nodes));
  accepted(maximum);
  assert.equal(maximum.checked, 32);
  assert.deepEqual(maximum.ranges.at(-1), [32, 32]);

  let seed = 25;
  const next = () => { seed = (seed * 48271) % 2147483647; return seed; };
  const ops = ["add", "sub", "mul", "min", "max"];
  for (let n = 0; n < 60; n++) {
    const lo = next() % 9 - 4;
    const hi = lo + next() % 4;
    const op = ops[next() % ops.length];
    const p = program([[lo, hi], [-2, 2]], [
      { op, left: 0, right: 1 },
      { op: "ensure", value: 2, lower: -8, upper: 8 },
    ]);
    const r = run(p);
    let allSafe = true;
    for (let a = lo; a <= hi; a++) for (let b = -2; b <= 2; b++) {
      const v = { add: a + b, sub: a - b, mul: a * b, min: Math.min(a, b), max: Math.max(a, b) }[op];
      if (v < -8 || v > 8) allSafe = false;
      if (r.verdict === 1) assert.ok(v >= r.ranges[2][0] && v <= r.ranges[2][1]);
    }
    if (r.verdict === 1) assert.equal(allSafe, true);
    if (r.reason === "verified-counterexample") assert.equal(allSafe, false);
  }
});

test("authorization is fresh at start and release", () => {
  for (const value of [0, -1, -128, true, undefined]) {
    const expected = value === 0 || value === undefined ? 0 : -1;
    let calls = 0;
    refused(run(basic(), { authorize: () => value, solve: (p, b) => { calls++; return solveGuardProof(p, b); } }), expected, "request-refused");
    assert.equal(calls, 0);
    refused(run(basic(), { authorize: action => action === "guard-proof-release" ? value : 1 }), expected);
  }
  const actions = [];
  accepted(run(basic(), { authorize: action => { actions.push(action); return 1; } }));
  assert.deepEqual(actions, ["guard-proof-start", "guard-proof-release"]);
  refused(run(basic(), { authorize: () => { throw new Error("unavailable"); } }), 0);
  refused(run(basic(), { authorize: undefined }), 0);
  refused(run(basic(), { solve: () => { throw new Error("unavailable"); } }), 0);
});

test("caller changes and cancellation cannot alter or release unverified evidence", () => {
  const p = basic();
  const c = certificate(p);
  const r = verify(p, c, {
    authorize: action => {
      if (action === "guard-proof-release") {
        c.steps.length = 0;
        p.inputs[0][1] = 100;
      }
      return 1;
    },
  });
  accepted(r);
  assert.deepEqual(r.ranges[0], [0, 5]);

  const before = new AbortController();
  before.abort();
  refused(run(basic(), { signal: before.signal }), -1, "request-refused");
  const during = new AbortController();
  refused(run(basic(), {
    signal: during.signal,
    authorize: action => { if (action === "guard-proof-release") during.abort(); return 1; },
  }), -1);
  refused(run(basic(), { signal: {} }), -1);
});

test("tampered policy artifacts are refused at start and before release", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-guard-proof-"));
  try {
    for (const name of ["host/index.mjs", "host/solver.mjs", "src/guard_proof.fungi", "wasm/guard_proof.wat", "wasm/guard_proof.wasm"]) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.copyFileSync(path.join(root, name), path.join(dir, name));
    }
    const copy = await import(pathToFileURL(path.join(dir, "host", "index.mjs")).href);
    accepted(copy.proveGuards({ problem: basic(), authorize }));
    for (const name of ["src/guard_proof.fungi", "wasm/guard_proof.wat", "wasm/guard_proof.wasm"]) {
      const file = path.join(dir, name);
      const original = fs.readFileSync(file);
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(file, changed);
      refused(copy.proveGuards({ problem: basic(), authorize }), 0, "operation-unresolved");
      fs.writeFileSync(file, original);
    }
    refused(copy.proveGuards({
      problem: basic(),
      authorize: action => {
        if (action === "guard-proof-release") fs.appendFileSync(path.join(dir, "wasm", "guard_proof.wasm"), Buffer.from([0]));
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
    configName: "guard_proof.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 105);
  assert.equal(r.behavioral.killed, 105);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
