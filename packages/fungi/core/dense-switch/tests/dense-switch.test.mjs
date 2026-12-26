import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkDenseSwitch, verifyDenseSwitchCertificate, DENSE_SWITCH_WASM_PIN } from "../host/index.mjs";
import { solveDenseSwitch } from "../host/solver.mjs";
import { buildDenseSwitch } from "../wasm/build-wasm.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "dense_switch.fungi.mutations.json"), "utf8"));
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const authorize = () => 1;
const MIN = -2147483648;
const MAX = 2147483647;

const k3Switch = () => ({
  kind: "k3",
  cases: [{ key: 1, target: 0 }, { key: 0, target: 1 }, { key: -1, target: 2 }],
  fallback: 2,
  targets: [{ verdict: 1, value: 42 }, { verdict: 0, value: 0 }, { verdict: -1, value: 0 }],
  optimization: 1,
});
const enumSwitch = (keys = [10, 12, 13], optimization = 1) => ({
  kind: "enum",
  cases: keys.map((key, i) => ({ key, target: i % 2 })),
  fallback: 2,
  targets: [{ verdict: 1, value: MIN }, { verdict: 1, value: MAX }, { verdict: 0, value: 0 }],
  optimization,
});
const basic = () => ({ tableBudget: 16, switches: [k3Switch(), enumSwitch()] });
const run = (problem = basic(), extra = {}) => checkDenseSwitch({ problem, authorize, ...extra });
function certificate(problem = basic()) {
  let saved;
  checkDenseSwitch({ problem, authorize, solve: (p, b) => { saved = solveDenseSwitch(p, b); return saved; } });
  assert.ok(saved);
  return structuredClone(saved);
}
const verify = (problem, cert, extra = {}) => verifyDenseSwitchCertificate({ problem, certificate: cert, authorize, ...extra });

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
  assert.equal(r.reason, "dense-switch-verified");
  assert.equal(r.runtimeGuard, "retain");
}
function instantiate(r) {
  assert.ok(r.report, JSON.stringify(r));
  const bytes = Buffer.from(r.report.wasm, "hex");
  assert.equal(sha256(bytes), r.report.wasmSha256);
  const module = new WebAssembly.Module(bytes);
  assert.equal(WebAssembly.Module.imports(module).length, 0);
  return new WebAssembly.Instance(module, {}).exports;
}
function reference(s, input) {
  const c = s.cases.find(c => c.key === input);
  const t = s.targets[c ? c.target : s.fallback];
  return [t.verdict, t.value];
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildDenseSwitch();
  const b = await buildDenseSwitch();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "dense_switch.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, DENSE_SWITCH_WASM_PIN.bytes);
  assert.equal(sha256(bytes), DENSE_SWITCH_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "dense_switch.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("K3 and enum matches lower to executable dense tables", () => {
  const p = basic();
  const r = run(p);
  accepted(r);
  assert.deepEqual(r.report.plans, [{ mode: "br_table", reason: "dense" }, { mode: "br_table", reason: "dense" }]);
  assert.deepEqual(r.report.lowered, [
    { op: "br_table", base: -1, table: [2, 1, 0], fallback: 2, targets: p.switches[0].targets },
    { op: "br_table", base: 10, table: [0, 2, 1, 0], fallback: 2, targets: p.switches[1].targets },
  ]);
  assert.equal(r.report.dense, 2);
  assert.equal(r.report.retained, 0);
  assert.equal(r.report.tableEntries, 7);
  const ex = instantiate(r);
  assert.deepEqual(ex.switch0(1), [1, 42]);
  assert.deepEqual(ex.switch0(0), [0, 0]);
  for (const v of [-1, -128, 2, MIN, MAX]) assert.deepEqual(ex.switch0(v), [-1, 0]);
  assert.deepEqual(ex.switch1(11), [0, 0]);
  assert.deepEqual(ex.switch1(10), [1, MIN]);
  assert.deepEqual(ex.switch1(12), [1, MAX]);
  assert.equal(Object.isFrozen(r), true);
  assert.equal(Object.isFrozen(r.report), true);
  assert.equal(Object.isFrozen(r.report.lowered[0]), true);
  assert.equal(Object.isFrozen(r.report.lowered[0].table), true);
  assert.deepEqual(verify(p, certificate(p)), r);
});

test("sparse, protected, unknown and over-budget matches retain linear dispatch", () => {
  const cases = [
    [enumSwitch([10, 12], -1), 16, "optimization-forbidden"],
    [enumSwitch([10, 12], 0), 16, "optimization-unknown"],
    [enumSwitch([10]), 16, "single-case"],
    [enumSwitch([0, 32]), 64, "sparse"],
    [enumSwitch([MIN, MAX]), 64, "sparse"],
    [enumSwitch([10, 12]), 2, "table-budget"],
  ];
  for (const [s, tableBudget, reason] of cases) {
    const p = { tableBudget, switches: [s] };
    const r = run(p);
    assert.equal(r.verdict, 0, JSON.stringify(r));
    assert.equal(r.exit, -1);
    assert.equal(r.reason, "no-dense-switch");
    assert.equal(r.runtimeGuard, "retain");
    assert.deepEqual(r.report.plans, [{ mode: "linear", reason }]);
    assert.deepEqual(r.report.lowered, [{ op: "linear", cases: s.cases, fallback: s.fallback, targets: s.targets }]);
    const ex = instantiate(r);
    for (const v of [MIN, -1, 0, 10, 11, 12, 32, MAX]) assert.deepEqual(ex.switch0(v), reference(s, v));
    const c = certificate(p);
    c.lowered[0] = { op: "br_table", base: s.cases[0].key, table: [0, 1], fallback: s.fallback, targets: s.targets };
    refused(verify(p, c), -1, "plan-denied");
  }
});

test("table budget is allocated deterministically across switches", () => {
  const p = { tableBudget: 5, switches: [enumSwitch([0, 3]), k3Switch(), enumSwitch([7, 8])] };
  const r = run(p);
  accepted(r);
  assert.deepEqual(r.report.plans.map(x => x.reason), ["dense", "table-budget", "table-budget"]);
  p.tableBudget = 6;
  const q = run(p);
  accepted(q);
  assert.deepEqual(q.report.plans.map(x => x.reason), ["dense", "table-budget", "dense"]);
  assert.equal(q.report.tableEntries, 6);
  assert.equal(q.report.retained, 1);
});

test("forged tables, targets, defaults and terminal exits are denied", () => {
  const changes = [
    c => { c.lowered[0].base = 0; },
    c => { c.lowered[0].table = [2, 0, 0]; },
    c => { c.lowered[0].table = [0, 1, 2]; },
    c => { c.lowered[0].table.pop(); },
    c => { c.lowered[0].table.push(2); },
    c => { c.lowered[0].table[0] = 3; },
    c => { c.lowered[0].table[0] = -1; },
    c => { c.lowered[0].fallback = 0; },
    c => { c.lowered[1].table[1] = 0; },
    c => { c.lowered[0].targets[1] = { verdict: 1, value: 42 }; },
    c => { c.lowered[0].targets[0].value = 43; },
    c => { c.lowered[0].targets.pop(); },
    c => { c.lowered[0].op = "unknown"; },
    c => { c.lowered[0].extra = 1; },
    c => { c.lowered[0] = { op: "linear", cases: basic().switches[0].cases, fallback: 2, targets: basic().switches[0].targets }; },
    c => { c.lowered.reverse(); },
    c => { c.lowered.push(structuredClone(c.lowered[0])); },
    c => { c.lowered[0] = 1; },
  ];
  for (const change of changes) {
    const c = certificate();
    change(c);
    refused(verify(basic(), c), -1);
  }
  const c = certificate();
  c.lowered.pop();
  refused(verify(basic(), c), 0, "certificate-incomplete");

  const p = basic();
  p.switches[1].optimization = 0;
  for (const change of [
    c => { c.lowered[1].cases[0].key++; },
    c => { c.lowered[1].cases[0].target = 1; },
    c => { c.lowered[1].cases.pop(); },
    c => { c.lowered[1].fallback = 1; },
    c => { c.lowered[1].cases.reverse(); },
  ]) {
    const d = certificate(p);
    change(d);
    refused(verify(p, d), -1, "lowering-denied");
  }
});

test("certificates are bound to the complete problem", () => {
  const c = certificate();
  const p = basic();
  p.tableBudget = 17;
  refused(verify(p, c), -1, "binding-mismatch");
  const q = basic();
  q.switches[1].cases[0].key = 9;
  refused(verify(q, c), -1, "binding-mismatch");
  refused(verify(basic(), { ...c, schema: "other" }), -1, "binding-mismatch");
  refused(verify(basic(), { ...c, binding: "0".repeat(64) }), -1, "binding-mismatch");
});

test("invalid matches and unsafe K3 or default exits are refused", () => {
  const changes = [
    p => { p.switches = []; },
    p => { p.switches = Array.from({ length: 9 }, k3Switch); },
    p => { p.tableBudget = -1; },
    p => { p.tableBudget = 65; },
    p => { p.switches[0].kind = "other"; },
    p => { p.switches[0].cases[0].key = 2; },
    p => { p.switches[0].cases.pop(); },
    p => { p.switches[0].cases[1].target = 0; },
    p => { p.switches[0].cases[2].target = 0; },
    p => { p.switches[0].cases[2].target = 1; },
    p => { p.switches[0].fallback = 0; },
    p => { p.switches[0].fallback = 1; },
    p => { p.switches[1].fallback = 0; },
    p => { p.switches[1].fallback = 3; },
    p => { p.switches[1].cases[1].key = 10; },
    p => { p.switches[1].cases[0].target = -1; },
    p => { p.switches[1].cases[0].target = 3; },
    p => { p.switches[1].cases = []; },
    p => { p.switches[1].cases = Array.from({ length: 33 }, (_, i) => ({ key: i, target: 0 })); },
    p => { p.switches[1].targets = []; },
    p => { p.switches[1].targets = Array.from({ length: 33 }, () => ({ verdict: -1, value: 0 })); },
    p => { p.switches[1].targets[2].value = 1; },
    p => { p.switches[1].targets[0].verdict = -128; },
    p => { p.switches[1].optimization = 2; },
    p => { p.switches[1].cases[0].key = -0; },
    p => { p.switches[1].cases[0].key = 2147483648; },
    p => { p.switches[1].cases[0].key = 1.5; },
    p => { p.switches[1].extra = 1; },
  ];
  for (const change of changes) {
    const p = basic();
    change(p);
    refused(run(p), -1, "invalid-problem");
  }
  const missing = basic();
  delete missing.switches[0].fallback;
  refused(run(missing), 0, "invalid-problem");
  refused(run({ ...basic(), switches: undefined }), 0, "invalid-problem");
});

test("accessors, proxies and inherited or unexpected data are refused", () => {
  let reads = 0;
  const p = basic();
  Object.defineProperty(p, "tableBudget", { enumerable: true, get() { reads++; return 16; } });
  refused(run(p), -1);
  assert.equal(reads, 0);
  refused(run(new Proxy(basic(), {})), -1);
  const c = certificate();
  Object.defineProperty(c.lowered[0], "base", { enumerable: true, get() { reads++; return -1; } });
  refused(verify(basic(), c), -1);
  assert.equal(reads, 0);
  refused(verify(basic(), new Proxy(certificate(), {})), -1);
  refused(verify(basic(), Object.create(certificate())), -1);
  const proto = JSON.parse(JSON.stringify(certificate()));
  proto.lowered[0] = JSON.parse('{"op":"linear","__proto__":{"polluted":1}}');
  refused(verify(basic(), proto), -1);
  const sparse = certificate();
  delete sparse.lowered[0];
  refused(verify(basic(), sparse), -1);
  refused(verify(basic(), { ...certificate(), extra: 1 }), -1);
  refused(verify(basic(), undefined), 0);
});

test("generated dense and linear WASM matches preserve every tested result", () => {
  let seed = 20261226;
  const random = n => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % n;
  };
  let dense = 0;
  let linear = 0;
  for (let trial = 0; trial < 120; trial++) {
    const switches = [];
    const count = 1 + random(4);
    for (let j = 0; j < count; j++) {
      if (random(4) === 0) {
        const s = k3Switch();
        s.optimization = [1, 1, 0, -1][random(4)];
        switches.push(s);
        continue;
      }
      const base = [MIN, MIN + 3, -100, -2, 0, 63, 127, MAX - 40, MAX - 39][random(9)];
      const width = [2, 4, 8, 16, 32, 40][random(6)];
      const keys = new Set();
      const n = 1 + random(Math.min(width, 12));
      while (keys.size < n) keys.add(base + random(width));
      const s = enumSwitch([...keys], [1, 1, 1, 0, -1][random(5)]);
      if (random(2)) s.targets[2].verdict = -1;
      switches.push(s);
    }
    const p = { tableBudget: random(65), switches };
    const r = run(p);
    assert.ok(r.report, JSON.stringify(r));
    dense += r.report.dense;
    linear += r.report.retained;
    const ex = instantiate(r);
    switches.forEach((s, i) => {
      const inputs = new Set([MIN, MIN + 1, -128, -1, 0, 1, 127, 128, MAX - 1, MAX]);
      for (const c of s.cases) {
        for (const d of [-1, 0, 1]) {
          const v = c.key + d;
          if (v >= MIN && v <= MAX) inputs.add(v);
        }
      }
      for (const v of inputs) assert.deepEqual(ex["switch" + i](v), reference(s, v));
    });
  }
  assert.ok(dense > 0 && linear > 0);
});

test("maximum bounded switches and signed extremes are supported", () => {
  const low = enumSwitch(Array.from({ length: 32 }, (_, i) => MIN + i));
  const high = enumSwitch(Array.from({ length: 32 }, (_, i) => MAX - i));
  const single = {
    kind: "enum", cases: [{ key: 0, target: 0 }], fallback: 0,
    targets: [{ verdict: -1, value: 0 }], optimization: 1,
  };
  const p = { tableBudget: 64, switches: [low, high, single, single, single, single, single, single] };
  const r = run(p);
  accepted(r);
  assert.equal(r.report.tableEntries, 64);
  const ex = instantiate(r);
  for (const v of [MIN, MIN + 1, MIN + 31, MIN + 32, -1, 0, MAX - 31, MAX - 1, MAX]) {
    p.switches.forEach((s, i) => assert.deepEqual(ex["switch" + i](v), reference(s, v)));
  }
});

test("authorization is fresh at start and release", () => {
  for (const value of [0, -1, -128, true, undefined]) {
    const expected = value === 0 || value === undefined ? 0 : -1;
    let calls = 0;
    refused(run(basic(), { authorize: () => value, solve: (p, b) => { calls++; return solveDenseSwitch(p, b); } }), expected, "request-refused");
    assert.equal(calls, 0);
    refused(run(basic(), { authorize: action => action === "dense-switch-release" ? value : 1 }), expected, "release-refused");
  }
  const actions = [];
  accepted(run(basic(), { authorize: action => { actions.push(action); return 1; } }));
  assert.deepEqual(actions, ["dense-switch-start", "dense-switch-release"]);
  refused(run(basic(), { authorize: () => { throw new Error("unavailable"); } }), 0);
  refused(run(basic(), { authorize: undefined }), 0);
  refused(run(basic(), { solve: () => { throw new Error("unavailable"); } }), 0);
});

test("caller changes and cancellation cannot alter or release unverified evidence", () => {
  const p = basic();
  const c = certificate(p);
  const r = verify(p, c, {
    authorize: action => {
      if (action === "dense-switch-release") {
        c.lowered.length = 0;
        p.switches[0].optimization = -1;
      }
      return 1;
    },
  });
  accepted(r);
  assert.equal(r.report.dense, 2);

  const before = new AbortController();
  before.abort();
  refused(run(basic(), { signal: before.signal }), -1, "request-refused");
  const during = new AbortController();
  refused(run(basic(), {
    signal: during.signal,
    authorize: action => { if (action === "dense-switch-release") during.abort(); return 1; },
  }), -1, "release-refused");
  refused(run(basic(), { signal: {} }), -1);
});

test("tampered policy artifacts are refused at start and before release", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-dense-switch-"));
  try {
    for (const name of ["host/index.mjs", "host/solver.mjs", "src/dense_switch.fungi", "wasm/dense_switch.wat", "wasm/dense_switch.wasm"]) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.copyFileSync(path.join(root, name), path.join(dir, name));
    }
    const copy = await import(pathToFileURL(path.join(dir, "host", "index.mjs")).href);
    accepted(copy.checkDenseSwitch({ problem: basic(), authorize }));
    for (const name of ["src/dense_switch.fungi", "wasm/dense_switch.wat", "wasm/dense_switch.wasm"]) {
      const file = path.join(dir, name);
      const original = fs.readFileSync(file);
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(file, changed);
      refused(copy.checkDenseSwitch({ problem: basic(), authorize }), 0, "operation-unresolved");
      fs.writeFileSync(file, original);
    }
    refused(copy.checkDenseSwitch({
      problem: basic(),
      authorize: action => {
        if (action === "dense-switch-release") fs.appendFileSync(path.join(dir, "wasm", "dense_switch.wasm"), Buffer.from([0]));
        return 1;
      },
    }), 0, "operation-unresolved");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("command line runs dense switch and refuses invalid input", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-dense-switch-cli-"));
  try {
    const file = path.join(dir, "problem.json");
    const cli = (...args) => spawnSync(process.execPath, [path.join(root, "host", "cli.mjs"), ...args], { encoding: "utf8", timeout: 15000 });
    fs.writeFileSync(file, JSON.stringify(basic()));
    const ok = cli(file);
    assert.equal(ok.status, 0, ok.stderr);
    accepted(JSON.parse(ok.stdout));
    const p = basic();
    p.tableBudget = 0;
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
    configName: "dense_switch.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 82);
  assert.equal(r.behavioral.killed, 82);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
