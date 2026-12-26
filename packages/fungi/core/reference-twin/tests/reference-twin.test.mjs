import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkReferenceTwin, verifyReferenceTwinCertificate, REFERENCE_TWIN_WASM_PIN } from "../host/index.mjs";
import { solveReferenceTwin } from "../host/solver.mjs";
import { buildReferenceTwin } from "../wasm/build-wasm.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "reference_twin.fungi.mutations.json"), "utf8"));
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const authorize = () => 1;
const MIN = -2147483648;
const MAX = 2147483647;

function pair(inputs, reference, candidate, extra = {}) {
  const contract = { inputs, require: extra.require ?? [], ensure: extra.ensure ?? [MIN, MAX] };
  const program = nodes => ({ contract: structuredClone(contract), nodes, result: inputs.length + nodes.length - 1 });
  return {
    reference: program(reference),
    candidate: program(candidate),
    mode: extra.mode ?? "exhaustive",
    budget: extra.budget ?? 256,
  };
}
function basic() {
  return pair([[-3, 3]],
    [{ op: "add", left: 0, right: 0 }],
    [{ op: "const", value: 2 }, { op: "mul", left: 0, right: 1 }]);
}
const run = (problem = basic(), extra = {}) => checkReferenceTwin({ problem, authorize, ...extra });
function certificate(problem = basic()) {
  let saved;
  checkReferenceTwin({ problem, authorize, solve: (p, b) => { saved = solveReferenceTwin(p, b); return saved; } });
  assert.ok(saved);
  return structuredClone(saved);
}
const verify = (problem, cert, extra = {}) => verifyReferenceTwinCertificate({ problem, certificate: cert, authorize, ...extra });

function refused(r, verdict, reason) {
  assert.equal(r.exit, -1, JSON.stringify(r));
  assert.notEqual(r.verdict, 1);
  if (verdict !== undefined) assert.equal(r.verdict, verdict, JSON.stringify(r));
  if (reason !== undefined) assert.equal(r.reason, reason, JSON.stringify(r));
  assert.equal(r.runtimeGuard, "retain");
  assert.equal(Object.hasOwn(r, "report"), false, JSON.stringify(r));
}
function accepted(r) {
  assert.equal(r.verdict, 1, JSON.stringify(r));
  assert.equal(r.exit, 1);
  assert.equal(r.reason, "reference-twin-verified");
  assert.equal(r.runtimeGuard, "retain");
}
function withheld(r, reason) {
  assert.equal(r.verdict, 0, JSON.stringify(r));
  assert.equal(r.exit, -1);
  assert.equal(r.reason, reason);
  assert.equal(r.runtimeGuard, "retain");
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildReferenceTwin();
  const b = await buildReferenceTwin();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "reference_twin.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, REFERENCE_TWIN_WASM_PIN.bytes);
  assert.equal(sha256(bytes), REFERENCE_TWIN_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "reference_twin.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("different programs with identical exhaustive behaviour are verified", () => {
  const p = basic();
  const r = run(p);
  accepted(r);
  assert.equal(r.report.coverage, "exhaustive");
  assert.equal(r.report.checked, 7);
  assert.equal(r.report.admitted, 7);
  assert.equal(r.report.excluded, 0);
  assert.equal(Object.isFrozen(r), true);
  assert.equal(Object.isFrozen(r.report), true);
  assert.deepEqual(verify(p, certificate(p)), r);
});

test("conditional programs and shared preconditions are checked", () => {
  const absolute = [
    { op: "const", value: 0 },
    { op: "lt", left: 0, right: 1 },
    { op: "sub", left: 1, right: 0 },
    { op: "select", condition: 2, left: 3, right: 0 },
  ];
  const negative = [
    { op: "const", value: -1 },
    { op: "mul", left: 0, right: 1 },
    { op: "max", left: 0, right: 2 },
  ];
  accepted(run(pair([[-5, 5]], absolute, negative, { ensure: [0, 5] })));

  const p = pair([[-2, 2], [-2, 2]],
    [{ op: "min", left: 0, right: 1 }],
    [{ op: "const", value: 0 }, { op: "add", left: 0, right: 2 }],
    { require: [[0, 1]] });
  const r = run(p);
  accepted(r);
  assert.equal(r.report.checked, 25);
  assert.equal(r.report.admitted, 15);
  assert.equal(r.report.excluded, 10);

  const empty = pair([[0, 1], [2, 3]],
    [{ op: "min", left: 0, right: 1 }],
    [{ op: "min", left: 1, right: 0 }],
    { require: [[1, 0]] });
  withheld(run(empty), "no-admitted-inputs");
});

test("first divergence is reported as a verified counterexample", () => {
  const p = basic();
  p.candidate.nodes = [{ op: "max", left: 0, right: 0 }];
  p.candidate.result = 1;
  const r = run(p);
  assert.equal(r.verdict, -1);
  assert.equal(r.exit, -1);
  assert.equal(r.reason, "counterexample-found");
  assert.equal(r.runtimeGuard, "retain");
  assert.deepEqual(r.report.counterexample, {
    index: 0,
    inputs: [-3],
    reference: { status: "value", value: -6 },
    candidate: { status: "value", value: -3 },
  });
  assert.equal(Object.isFrozen(r.report.counterexample), true);

  const q = basic();
  q.candidate = structuredClone(q.reference);
  q.candidate.nodes.push({ op: "const", value: 1 });
  q.candidate.result = 2;
  const full = certificate(q);
  assert.equal(full.cases.length, 1);
  const later = basic();
  later.candidate.nodes.push({ op: "const", value: 3 }, { op: "min", left: 2, right: 3 });
  later.candidate.result = 4;
  assert.deepEqual(run(later).report.counterexample.inputs, [2]);
});

test("overflow and guard failures must match in kind", () => {
  const overflow = pair([[MAX - 1, MAX]],
    [{ op: "const", value: 1 }, { op: "add", left: 0, right: 1 }],
    [{ op: "const", value: -1 }, { op: "sub", left: 0, right: 1 }]);
  accepted(run(overflow));
  assert.equal(certificate(overflow).cases[1].reference.status, 2);

  const different = structuredClone(overflow);
  different.candidate.nodes = [
    { op: "ensure", value: 0, lower: MIN, upper: MAX - 1 },
  ];
  different.candidate.result = 1;
  different.candidate.nodes.push({ op: "const", value: 1 }, { op: "add", left: 0, right: 2 });
  different.candidate.result = 3;
  const r = run(different);
  assert.equal(r.reason, "counterexample-found");
  assert.equal(r.report.counterexample.reference.status, "overflow");
  assert.equal(r.report.counterexample.candidate.status, "ensure-failed");

  const bounds = pair([[-2, 4]],
    [{ op: "bounds", value: 0, length: 3 }],
    [{ op: "const", value: 0 }, { op: "add", left: 0, right: 1 }, { op: "bounds", value: 2, length: 3 }]);
  accepted(run(bounds));
  bounds.candidate.nodes[2].length = 4;
  assert.equal(run(bounds).reason, "counterexample-found");

  const extremes = pair([[MIN, MIN + 1], [MIN, MIN + 1]],
    [{ op: "sub", left: 0, right: 1 }],
    [{ op: "mul", left: 0, right: 1 }, { op: "sub", left: 0, right: 1 }]);
  assert.equal(run(extremes).reason, "counterexample-found");
  extremes.candidate = structuredClone(extremes.reference);
  accepted(run(extremes));
});

test("postcondition violations and unknown selections never verify", () => {
  const post = basic();
  post.reference.contract.ensure = [0, 10];
  post.candidate.contract.ensure = [0, 10];
  const r = run(post);
  assert.equal(r.verdict, -1);
  assert.equal(r.reason, "counterexample-found");
  assert.equal(r.report.counterexample.reference.status, "postcondition-failed");
  assert.equal(r.report.counterexample.candidate.status, "postcondition-failed");

  const select = [{ op: "select", condition: 0, left: 0, right: 0 }];
  withheld(run(pair([[-1, 1]], select, structuredClone(select))), "execution-unknown");
  accepted(run(pair([[-1, -1]], select, structuredClone(select))));
  accepted(run(pair([[2, 3]], select, structuredClone(select))));
  const mismatch = run(pair([[2, 3]], select, [{ op: "const", value: 0 }]));
  assert.equal(mismatch.report.counterexample.reference.status, "selection-denied");
});

test("sampled and incomplete checks withhold verification", () => {
  const p = basic();
  p.mode = "sampled";
  withheld(run(p), "sampled-only");
  assert.deepEqual(certificate(p), certificate(p));

  const large = pair([[MIN, MAX]],
    [{ op: "min", left: 0, right: 0 }],
    [{ op: "max", left: 0, right: 0 }],
    { budget: 32 });
  const r = run(large);
  withheld(r, "sampled-only");
  assert.equal(r.report.coverage, "partial");
  assert.equal(r.report.checked, 32);
  const c = certificate(large);
  assert.equal(new Set(c.cases.map(x => x.inputs.join(","))).size, 32);
  assert.deepEqual(c.cases[0].inputs, [MIN]);
  assert.deepEqual(c.cases[1].inputs, [MAX]);

  large.candidate.nodes = [{ op: "const", value: 0 }];
  assert.equal(run(large).reason, "counterexample-found");

  const q = basic();
  const partial = certificate(q);
  partial.cases.pop();
  withheld(verify(q, partial), "incomplete-certificate");
  partial.cases = [];
  withheld(verify(q, partial), "incomplete-certificate");
});

test("forged executions inputs and bindings are denied", () => {
  const p = basic();
  const changes = [
    [c => { c.cases[0].reference.values[0]++; }, "reference-execution-denied"],
    [c => { c.cases[0].candidate.values[1]++; }, "candidate-execution-denied"],
    [c => { c.cases[0].reference.value++; }, "reference-execution-denied"],
    [c => { c.cases[0].candidate.status = 2; c.cases[0].candidate.value = 0; }, "candidate-execution-denied"],
    [c => { c.cases[0].candidate.values.pop(); }, "candidate-execution-denied"],
    [c => { c.cases[0].candidate.values.push(0); }, "candidate-execution-denied"],
    [c => { c.cases[0].candidate.status = "1"; }, "candidate-execution-denied"],
    [c => { c.cases[0].inputs = [99]; }, "input-denied"],
    [c => { c.cases.reverse(); }, "input-sequence-denied"],
    [c => { c.cases.splice(1, 1); }, "input-sequence-denied"],
    [c => { c.cases[1] = structuredClone(c.cases[0]); }, "input-sequence-denied"],
    [c => { c.cases.push(structuredClone(c.cases[0])); }, "coverage-denied"],
    [c => { c.binding = "0".repeat(64); }, "binding-mismatch"],
    [c => { c.schema = "other"; }, "invalid-certificate"],
    [c => { c.extra = 1; }, "invalid-certificate"],
  ];
  for (const [change, reason] of changes) {
    const c = certificate(p);
    change(c);
    refused(verify(p, c), -1, reason);
  }
  const changed = basic();
  changed.candidate.nodes[0].value = 4;
  refused(verify(changed, certificate(p)), -1, "binding-mismatch");

  const d = certificate(changed);
  d.cases.push(structuredClone(d.cases[0]));
  refused(verify(changed, d), -1, "cases-after-counterexample");
  refused(verify(p, undefined), 0, "invalid-request");
  refused(run(p, { solve: () => undefined }), 0, "invalid-certificate");
});

test("both programs must declare the same shared contract", () => {
  for (const change of [
    c => { c.inputs = [[-2, 3]]; },
    c => { c.require = [[0, 0]]; },
    c => { c.ensure = [-100, 100]; },
  ]) {
    const p = basic();
    change(p.candidate.contract);
    refused(run(p), -1, "contract-mismatch");
  }
});

test("malformed and missing programs are refused", () => {
  const changes = [
    p => { p.reference.nodes[0].left = 1; },
    p => { p.reference.nodes[0].left = -1; },
    p => { p.reference.result = 2; },
    p => { p.reference.nodes = []; },
    p => { p.reference.nodes = Array.from({ length: 33 }, () => ({ op: "const", value: 0 })); },
    p => { p.reference.nodes[0] = { op: "divide", left: 0, right: 0 }; },
    p => { p.reference.nodes[0].extra = 1; },
    p => { p.reference.nodes[0] = { op: "ensure", value: 0, lower: 2, upper: 1 }; },
    p => { p.reference.nodes[0] = { op: "bounds", value: 0, length: -1 }; },
    p => { p.reference.contract.inputs = [[1, 0]]; },
    p => { p.reference.contract.inputs = []; },
    p => { p.reference.contract.inputs = Array.from({ length: 5 }, () => [0, 0]); },
    p => { p.reference.contract.require = [[0, 1]]; },
    p => { p.reference.contract.ensure = [2, 1]; },
    p => { p.mode = "automatic"; },
    p => { p.budget = 0; },
    p => { p.budget = 257; },
    p => { p.budget = 1.5; },
    p => { p.budget = -0; },
    p => { p.budget = Number.NaN; },
    p => { p.reference = null; },
    p => { p.extra = 1; },
  ];
  for (const change of changes) {
    const p = basic();
    change(p);
    refused(run(p), -1, "invalid-problem");
  }
  const missing = basic();
  delete missing.reference.result;
  refused(run(missing), 0, "invalid-problem");
  missing.budget = 0;
  refused(run(missing), -1, "invalid-problem");
  refused(checkReferenceTwin({ authorize }), 0, "invalid-request");
});

test("accessors proxies and inherited or unexpected data are refused", () => {
  let reads = 0;
  const p = basic();
  Object.defineProperty(p, "mode", { enumerable: true, get() { reads++; return "exhaustive"; } });
  refused(run(p), -1);
  assert.equal(reads, 0);
  refused(run(new Proxy(basic(), {})), -1);
  refused(run(Object.create(basic())), -1);
  const sparse = basic();
  delete sparse.reference.nodes[0];
  refused(run(sparse), -1);
  const q = basic();
  const c = certificate(q);
  Object.defineProperty(c.cases[0], "inputs", { enumerable: true, get() { reads++; return [0]; } });
  refused(verify(q, c), -1);
  assert.equal(reads, 0);
  refused(verify(q, new Proxy(certificate(q), {})), -1);
  const proto = basic();
  Object.defineProperty(proto, "__proto__", { value: {}, enumerable: true });
  refused(run(proto), -1);
});

test("generated programs agree with an independent arithmetic reference", () => {
  let seed = 31;
  const next = n => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
  const ops = ["add", "sub", "mul", "min", "max", "lt"];
  for (let k = 0; k < 40; k++) {
    const op = ops[next(ops.length)];
    const other = k % 2 === 0 ? op : ops[next(ops.length)];
    const lo = k % 5 === 0 ? MAX - 2 : -2;
    const p = pair([[lo, lo + 2], [-1, 1]],
      [{ op, left: 0, right: 1 }],
      [{ op: other, left: 1, right: 0 }]);
    const calc = (o, a, b) => {
      const x = BigInt(a), y = BigInt(b);
      let v;
      switch (o) {
        case "add": v = x + y; break;
        case "sub": v = x - y; break;
        case "mul": v = x * y; break;
        case "min": v = x < y ? x : y; break;
        case "max": v = x > y ? x : y; break;
        default: v = x < y ? 1n : -1n;
      }
      return v < BigInt(MIN) || v > BigInt(MAX) ? "overflow" : String(v);
    };
    let first;
    for (let a = lo; a <= lo + 2 && !first; a++) {
      for (let b = -1; b <= 1 && !first; b++) {
        if (calc(op, a, b) !== calc(other, b, a)) first = [a, b];
      }
    }
    const r = run(p);
    if (first) {
      assert.equal(r.reason, "counterexample-found", JSON.stringify(r));
      assert.deepEqual(r.report.counterexample.inputs, first);
    } else accepted(r);
  }
});

test("maximum bounded domain and program sizes are supported", () => {
  const nodes = Array.from({ length: 32 }, (_, i) => ({ op: "add", left: i === 0 ? 0 : i + 3, right: 1 }));
  const p = pair([[0, 3], [0, 3], [0, 3], [0, 3]], nodes, structuredClone(nodes));
  const r = run(p);
  accepted(r);
  assert.equal(r.report.checked, 256);
});

test("authorization is fresh at start and release", () => {
  for (const value of [0, -1, -128, true, undefined]) {
    const expected = value === 0 || value === undefined ? 0 : -1;
    let calls = 0;
    refused(run(basic(), { authorize: () => value, solve: (p, b) => { calls++; return solveReferenceTwin(p, b); } }), expected, "request-refused");
    assert.equal(calls, 0);
    refused(run(basic(), { authorize: action => action === "reference-twin-release" ? value : 1 }), expected, "release-refused");
  }
  const actions = [];
  accepted(run(basic(), { authorize: action => { actions.push(action); return 1; } }));
  assert.deepEqual(actions, ["reference-twin-start", "reference-twin-release"]);
  refused(run(basic(), { authorize: () => { throw new Error("unavailable"); } }), 0);
  refused(run(basic(), { authorize: undefined }), 0);
  refused(run(basic(), { solve: () => { throw new Error("unavailable"); } }), 0);
});

test("caller changes and cancellation cannot alter or release unverified evidence", () => {
  const p = basic();
  const c = certificate(p);
  const r = verify(p, c, {
    authorize: action => {
      if (action === "reference-twin-release") {
        c.cases.length = 0;
        p.mode = "sampled";
      }
      return 1;
    },
  });
  accepted(r);
  assert.equal(r.report.checked, 7);

  const before = new AbortController();
  before.abort();
  refused(run(basic(), { signal: before.signal }), -1, "request-refused");
  const during = new AbortController();
  refused(run(basic(), {
    signal: during.signal,
    authorize: action => { if (action === "reference-twin-release") during.abort(); return 1; },
  }), -1, "release-refused");
  refused(run(basic(), { signal: {} }), -1);
});

test("tampered policy artifacts are refused at start and before release", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-reference-twin-"));
  try {
    for (const name of ["host/index.mjs", "host/solver.mjs", "src/reference_twin.fungi", "wasm/reference_twin.wat", "wasm/reference_twin.wasm"]) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.copyFileSync(path.join(root, name), path.join(dir, name));
    }
    const copy = await import(pathToFileURL(path.join(dir, "host", "index.mjs")).href);
    accepted(copy.checkReferenceTwin({ problem: basic(), authorize }));
    for (const name of ["src/reference_twin.fungi", "wasm/reference_twin.wat", "wasm/reference_twin.wasm"]) {
      const file = path.join(dir, name);
      const original = fs.readFileSync(file);
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(file, changed);
      refused(copy.checkReferenceTwin({ problem: basic(), authorize }), 0, "operation-unresolved");
      fs.writeFileSync(file, original);
    }
    refused(copy.checkReferenceTwin({
      problem: basic(),
      authorize: action => {
        if (action === "reference-twin-release") fs.appendFileSync(path.join(dir, "wasm", "reference_twin.wasm"), Buffer.from([0]));
        return 1;
      },
    }), 0, "operation-unresolved");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("command line runs reference twin and refuses invalid input", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-reference-twin-cli-"));
  try {
    const file = path.join(dir, "problem.json");
    const cli = (...args) => spawnSync(process.execPath, [path.join(root, "host", "cli.mjs"), ...args], { encoding: "utf8", timeout: 15000 });
    fs.writeFileSync(file, JSON.stringify(basic()));
    const ok = cli(file);
    assert.equal(ok.status, 0, ok.stderr);
    accepted(JSON.parse(ok.stdout));
    const p = basic();
    p.mode = "sampled";
    fs.writeFileSync(file, JSON.stringify(p));
    const unknown = cli(file);
    assert.equal(unknown.status, 1);
    assert.equal(JSON.parse(unknown.stdout).exit, -1);
    assert.equal(cli(file).status, 1);
    assert.equal(cli().status, 2);
    assert.equal(cli(file, "--extra").status, 2);
    fs.writeFileSync(file, '{"nodes":[],"nodes":[]}');
    assert.equal(cli(file).status, 2);
    fs.writeFileSync(file, Buffer.from([0xef, 0xbb, 0xbf, 0x7b, 0x7d]));
    assert.equal(cli(file).status, 2);
    fs.writeFileSync(file, " ".repeat(262145));
    assert.equal(cli(file).status, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "reference_twin.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 143);
  assert.equal(r.behavioral.killed, 143);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
