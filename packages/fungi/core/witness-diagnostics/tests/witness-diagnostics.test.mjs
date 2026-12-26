import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkWitnessDiagnostics, verifyWitnessCertificate, WITNESS_DIAGNOSTICS_WASM_PIN } from "../host/index.mjs";
import { solveWitnessDiagnostics } from "../host/solver.mjs";
import { buildWitnessDiagnostics } from "../wasm/build-wasm.mjs";
import { compilePure } from "../../mutation-testing/wasm/build-passive-mutation.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "witness_diagnostics.fungi.mutations.json"), "utf8"));
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const authorize = () => 1;
const MIN = -2147483648;
const MAX = 2147483647;

function flow(name, depends = [], lower = 0, upper = 5, obligations = [{ kind: "require", value: 0, lower: 0, upper: 9 }]) {
  return { name, depends, values: [{ name: "index", lower, upper, taint: 1, capability: 1 }], obligations };
}
const basic = () => ({
  flows: [
    flow("helper"),
    flow("middle", [0]),
    flow("checkIndex", [1]),
    flow("checkOther"),
    flow("unrelated", [], 20, 30),
  ],
});
const run = (problem = basic(), extra = {}) => checkWitnessDiagnostics({ problem, only: "checkIndex", authorize, ...extra });
function certificate(problem = basic(), only = "checkIndex") {
  let saved;
  checkWitnessDiagnostics({ problem, only, authorize, solve: (p, b) => { saved = solveWitnessDiagnostics(p, b); return saved; } });
  assert.ok(saved);
  return structuredClone(saved);
}
const verify = (problem, cert, extra = {}) => verifyWitnessCertificate({ problem, only: "checkIndex", certificate: cert, authorize, ...extra });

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
  assert.equal(r.reason, "selected-obligations-verified");
  assert.equal(r.runtimeGuard, "retain");
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildWitnessDiagnostics();
  const b = await buildWitnessDiagnostics();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "witness_diagnostics.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, WITNESS_DIAGNOSTICS_WASM_PIN.bytes);
  assert.equal(sha256(bytes), WITNESS_DIAGNOSTICS_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with independent reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "witness_diagnostics.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("prefix selection checks the transitive dependency closure only", () => {
  const r = run();
  accepted(r);
  assert.deepEqual(r.report.checked, ["helper", "middle", "checkIndex"]);
  assert.equal(r.report.obligations, 3);
  assert.equal(r.report.scope, "selected-flows");
  assert.deepEqual(r.report.diagnostics, []);
  assert.equal(Object.isFrozen(r), true);
  assert.equal(Object.isFrozen(r.report), true);
  assert.equal(Object.isFrozen(r.report.checked), true);
  accepted(verify(basic(), certificate()));

  const prefix = run(basic(), { only: "check" });
  accepted(prefix);
  assert.deepEqual(prefix.report.checked, ["helper", "middle", "checkIndex", "checkOther"]);

  const all = run(basic(), { only: "*" });
  assert.equal(all.verdict, -1);
  assert.equal(all.exit, -1);
  assert.equal(all.reason, "selected-obligations-denied");
  assert.equal(all.report.scope, "all-flows");
  assert.deepEqual(all.report.diagnostics.map(d => d.flow), ["unrelated"]);
});

test("unknown obligations produce only the missing facts and corresponding stubs", () => {
  const p = { flows: [flow("checkIndex", [], -2, 12, [
    { kind: "require", value: 0, lower: 0, upper: 12 },
    { kind: "ensure", value: 0, lower: -2, upper: 9 },
    { kind: "bounds", value: 0, length: 10 },
  ])] };
  const r = run(p);
  assert.equal(r.verdict, 0);
  assert.equal(r.exit, -1);
  assert.equal(r.reason, "selected-obligations-unknown");
  assert.equal(r.runtimeGuard, "retain");
  assert.equal(r.report.advisory, 1);
  const d = r.report.diagnostics;
  assert.deepEqual(d[0].facts, [{ fact: "lower", actual: -2, required: 0 }]);
  assert.deepEqual(d[0].stubs, ["require (index >= 0) {\n  deny: { return -1 }\n  ambig: { return 0 }\n}"]);
  assert.deepEqual(d[1].facts, [{ fact: "upper", actual: 12, required: 9 }]);
  assert.deepEqual(d[1].stubs, ["ensure index <= 9"]);
  assert.deepEqual(d[2].facts, [
    { fact: "lower", actual: -2, required: 0 },
    { fact: "upper", actual: 12, required: 10 },
  ]);
  assert.equal(d[2].stubs[1], "require (index < 10) {\n  deny: { return -1 }\n  ambig: { return 0 }\n}");
  assert.equal(Object.isFrozen(d[0]), true);
  assert.equal(Object.isFrozen(d[0].facts[0]), true);
});

test("taint and capability evidence cannot be replaced by numeric stubs", () => {
  for (const field of ["taint", "capability"]) {
    const p = { flows: [flow("checkIndex")] };
    p.flows[0].values[0][field] = 0;
    const r = run(p);
    assert.equal(r.verdict, 0);
    assert.equal(r.exit, -1);
    assert.deepEqual(r.report.diagnostics[0].facts, [{ fact: field, actual: 0 }]);
    assert.deepEqual(r.report.diagnostics[0].stubs, []);
    for (const denied of [-1, -128, 2]) {
      p.flows[0].values[0][field] = denied;
      const d = run(p);
      assert.equal(d.verdict, -1);
      assert.equal(d.exit, -1);
      assert.equal(d.report.diagnostics[0].denied, 1);
      assert.deepEqual(d.report.diagnostics[0].stubs, []);
    }
  }
});

test("dependency failures propagate and empty selections remain unknown", () => {
  const p = basic();
  p.flows[0].values[0].upper = 20;
  const r = run(p);
  assert.equal(r.verdict, 0);
  assert.deepEqual(r.report.diagnostics.map(d => d.flow), ["helper"]);
  for (const only of ["missing", "CheckIndex", "checkIndexLonger"]) {
    const missing = run(basic(), { only });
    assert.equal(missing.verdict, 0);
    assert.equal(missing.exit, -1);
    assert.deepEqual(missing.report.checked, []);
  }
  const empty = { flows: [{ name: "checkIndex", depends: [], values: [], obligations: [] }] };
  const e = run(empty);
  assert.equal(e.verdict, 0);
  assert.equal(e.exit, -1);
  const emptyArray = run({ flows: [flow("checkIndex", [], -1, 0, [{ kind: "bounds", value: 0, length: 0 }])] });
  assert.equal(emptyArray.verdict, -1);
  assert.equal(emptyArray.exit, -1);
});

test("forged scope and obligation certificates are denied", () => {
  const p = basic();
  const changes = [
    c => { c.scope[0] = 2; c.results[0] = []; },
    c => { c.scope[2] = 2; c.results[2] = []; },
    c => { c.scope[4] = 1; c.results[4] = [-1]; },
    c => { c.scope[0] = 0; },
    c => { c.results[0] = [0]; },
    c => { c.results[4] = [1]; },
    c => { c.results[0].push(1); },
    c => { c.scope.push(2); },
    c => { c.extra = 1; },
    c => { c.schema = "other"; },
  ];
  for (const change of changes) {
    const c = certificate(p);
    change(c);
    refused(verify(p, c), -1);
  }
  const partial = certificate(p);
  partial.results[0] = [];
  refused(verify(p, partial), 0, "certificate-incomplete");
  const short = certificate(p);
  short.scope.pop();
  refused(verify(p, short), 0, "certificate-incomplete");
  refused(run(p, { solve: () => undefined }), 0);
});

test("certificates are bound to the problem and selector", () => {
  const p = basic();
  const c = certificate(p);
  refused(verify(p, c, { only: "check" }), -1, "binding-mismatch");
  const changed = basic();
  changed.flows[4].values[0].lower = 19;
  refused(verify(changed, c), -1, "binding-mismatch");
});

test("malformed problems and unsafe identifiers are refused", () => {
  const changes = [
    p => { p.flows[0].depends = [0]; },
    p => { p.flows[0].depends = [2]; },
    p => { p.flows[1].depends = [0, 0]; },
    p => { p.flows[1].name = "helper"; },
    p => { p.flows[0].name = "bad\u001b[31m"; },
    p => { p.flows[0].values[0].name = "index\nreturn 1"; },
    p => { p.flows[0].values[0].name = "return"; },
    p => { p.flows[0].values[0].lower = 6; },
    p => { p.flows[0].values[0].upper = MAX + 1; },
    p => { p.flows[0].values[0].lower = -0; },
    p => { p.flows[0].values[0].lower = Number.NaN; },
    p => { p.flows[0].obligations[0].value = 1; },
    p => { p.flows[0].obligations[0].kind = "assume"; },
    p => { p.flows[0].obligations = [{ kind: "bounds", value: 0, length: -1 }]; },
    p => { p.flows[0].values.push({ ...p.flows[0].values[0] }); },
    p => { p.flows = []; },
    p => { p.flows = Array.from({ length: 17 }, (_, i) => flow("f" + i)); },
  ];
  for (const change of changes) {
    const p = basic();
    change(p);
    refused(run(p), -1, "invalid-problem");
  }
  for (const only of ["", "1check", "check*", "check\n", "a".repeat(33), 3]) refused(run(basic(), { only }), -1);
  refused(run(basic(), { only: undefined }), 0);
  const missing = basic();
  delete missing.flows[0].values[0].taint;
  refused(run(missing), 0, "invalid-problem");
});

test("accessors, proxies and inherited or unexpected certificate data are refused", () => {
  let reads = 0;
  const p = basic();
  Object.defineProperty(p.flows[0], "name", { enumerable: true, get() { reads++; return "helper"; } });
  refused(run(p), -1);
  refused(run(new Proxy(basic(), {})), -1);
  const c = certificate();
  const cyclic = { ...c };
  cyclic.scope = [cyclic];
  refused(verify(basic(), cyclic), -1);
  refused(verify(basic(), JSON.parse('{"__proto__":{}}')), -1);
  const sparse = certificate();
  delete sparse.scope[0];
  refused(verify(basic(), sparse), -1);
  const missing = certificate();
  delete missing.results;
  refused(verify(basic(), missing), 0);
  assert.equal(reads, 0);
});

test("maximum sizes and exhaustive small intervals agree with concrete evaluation", () => {
  const maximum = {
    flows: Array.from({ length: 16 }, (_, i) => flow("f" + i, i === 0 ? [] : [i - 1], MIN, MAX,
      Array.from({ length: 16 }, () => ({ kind: "ensure", value: 0, lower: MIN, upper: MAX })))),
  };
  const max = run(maximum, { only: "f15" });
  accepted(max);
  assert.equal(max.report.obligations, 256);

  for (let lower = -2; lower <= 2; lower++) {
    for (let upper = lower; upper <= 2; upper++) {
      for (const kind of ["require", "ensure", "bounds"]) {
        const o = kind === "bounds" ? { kind, value: 0, length: 2 } : { kind, value: 0, lower: -1, upper: 1 };
        const r = run({ flows: [flow("checkIndex", [], lower, upper, [o])] });
        const outcomes = [];
        for (let v = lower; v <= upper; v++) outcomes.push(kind === "bounds" ? v >= 0 && v < 2 : v >= -1 && v <= 1);
        const expected = outcomes.every(Boolean) ? 1 : outcomes.some(Boolean) ? 0 : -1;
        assert.equal(r.verdict, expected, JSON.stringify({ lower, upper, kind, r }));
      }
    }
  }
});

test("generated ensure stubs compile and require stubs parse and type-check", async () => {
  const p = { flows: [flow("checkIndex", [], -2, 12, [
    { kind: "require", value: 0, lower: -1, upper: 9 },
    { kind: "ensure", value: 0, lower: -1, upper: 9 },
  ])] };
  const r = run(p);
  const parser = await import("../../../../../packages-ts/galerina-core-compiler/dist/index.js");
  for (const d of r.report.diagnostics) {
    for (const s of d.stubs) {
      const source = "@version 1\npure flow probe(index: Int) -> Int\ncontract {\n  intent { \"Check a diagnostic stub.\" }\n  effects {}\n}\n{\n" + s + "\nreturn index\n}\n";
      const parsed = parser.parseProgram(source, "probe.fungi", { requireVersionHeader: true });
      assert.deepEqual(parsed.diagnostics.filter(x => x.severity === "error"), []);
      assert.deepEqual(parser.checkTypes(parsed.ast).diagnostics.filter(x => x.severity === "error"), []);
      if (d.kind === "ensure") await compilePure(source, "probe.fungi");
    }
  }
});

test("authorization is fresh at start and release", () => {
  for (const value of [0, -1, -128, true, undefined]) {
    const expected = value === 0 || value === undefined ? 0 : -1;
    let calls = 0;
    refused(run(basic(), { authorize: () => value, solve: (p, b) => { calls++; return solveWitnessDiagnostics(p, b); } }), expected, "request-refused");
    assert.equal(calls, 0);
    refused(run(basic(), { authorize: action => action === "witness-diagnostics-release" ? value : 1 }), expected, "release-refused");
  }
  const actions = [];
  accepted(run(basic(), { authorize: action => { actions.push(action); return 1; } }));
  assert.deepEqual(actions, ["witness-diagnostics-start", "witness-diagnostics-release"]);
  refused(run(basic(), { authorize: () => { throw new Error("unavailable"); } }), 0);
  refused(run(basic(), { authorize: undefined }), 0);
  refused(run(basic(), { solve: () => { throw new Error("unavailable"); } }), 0);
});

test("caller changes and cancellation cannot alter or release unverified evidence", () => {
  const p = basic();
  const c = certificate(p);
  const r = verify(p, c, {
    authorize: action => {
      if (action === "witness-diagnostics-release") {
        c.scope.length = 0;
        p.flows[0].values[0].upper = 100;
      }
      return 1;
    },
  });
  accepted(r);
  assert.deepEqual(r.report.checked, ["helper", "middle", "checkIndex"]);

  const before = new AbortController();
  before.abort();
  refused(run(basic(), { signal: before.signal }), -1, "request-refused");
  const during = new AbortController();
  refused(run(basic(), {
    signal: during.signal,
    authorize: action => { if (action === "witness-diagnostics-release") during.abort(); return 1; },
  }), -1, "release-refused");
  refused(run(basic(), { signal: {} }), -1);
});

test("tampered policy artifacts are refused at start and before release", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-witness-diagnostics-"));
  try {
    for (const name of ["host/index.mjs", "host/solver.mjs", "src/witness_diagnostics.fungi", "wasm/witness_diagnostics.wat", "wasm/witness_diagnostics.wasm"]) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.copyFileSync(path.join(root, name), path.join(dir, name));
    }
    const copy = await import(pathToFileURL(path.join(dir, "host", "index.mjs")).href);
    accepted(copy.checkWitnessDiagnostics({ problem: basic(), only: "checkIndex", authorize }));
    for (const name of ["src/witness_diagnostics.fungi", "wasm/witness_diagnostics.wat", "wasm/witness_diagnostics.wasm"]) {
      const file = path.join(dir, name);
      const original = fs.readFileSync(file);
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(file, changed);
      refused(copy.checkWitnessDiagnostics({ problem: basic(), only: "checkIndex", authorize }), 0, "operation-unresolved");
      fs.writeFileSync(file, original);
    }
    refused(copy.checkWitnessDiagnostics({
      problem: basic(), only: "checkIndex",
      authorize: action => {
        if (action === "witness-diagnostics-release") fs.appendFileSync(path.join(dir, "wasm", "witness_diagnostics.wasm"), Buffer.from([0]));
        return 1;
      },
    }), 0, "operation-unresolved");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("command line runs selected checks and refuses invalid input", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-witness-cli-"));
  try {
    const file = path.join(dir, "problem.json");
    const cli = (...args) => spawnSync(process.execPath, [path.join(root, "host", "cli.mjs"), ...args], { encoding: "utf8", timeout: 15000 });
    fs.writeFileSync(file, JSON.stringify(basic()));
    const ok = cli(file, "--only", "checkIndex");
    assert.equal(ok.status, 0, ok.stderr);
    accepted(JSON.parse(ok.stdout));
    const denied = cli(file, "--only", "*");
    assert.equal(denied.status, 1, denied.stderr);
    assert.equal(JSON.parse(denied.stdout).exit, -1);
    assert.equal(cli(file).status, 2);
    fs.writeFileSync(file, '{"flows":[],"flows":[]}');
    assert.equal(cli(file, "--only", "check").status, 2);
    fs.writeFileSync(file, Buffer.from([0xef, 0xbb, 0xbf, 0x7b, 0x7d]));
    assert.equal(cli(file, "--only", "check").status, 2);
    fs.writeFileSync(file, " ".repeat(262145));
    assert.equal(cli(file, "--only", "check").status, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "witness_diagnostics.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 79);
  assert.equal(r.behavioral.killed, 79);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
