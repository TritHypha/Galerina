import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkScalarReplacement, verifyScalarReplacementCertificate, SCALAR_REPLACEMENT_WASM_PIN } from "../host/index.mjs";
import { solveScalarReplacement } from "../host/solver.mjs";
import { buildScalarReplacement } from "../wasm/build-wasm.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "scalar_replacement.fungi.mutations.json"), "utf8"));
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const authorize = () => 1;
const MIN = -2147483648;
const MAX = 2147483647;

const basic = () => ({
  inputs: 2,
  localBudget: 4,
  nodes: [
    { op: "input", index: 0 },                 // 0
    { op: "input", index: 1 },                 // 1
    { op: "record", fields: [0, 1], promotion: 1 }, // 2
    { op: "alias", ref: 2 },                   // 3
    { op: "get", ref: 2, field: 0 },           // 4
    { op: "set", ref: 3, field: 0, value: 1 }, // 5
    { op: "get", ref: 2, field: 0 },           // 6
    { op: "guard", ref: 6, lower: -10, upper: 10 }, // 7
    { op: "add", left: 4, right: 6 },          // 8
    { op: "release", ref: 3 },                 // 9
  ],
  outputs: [6, 8],
});
const run = (problem = basic(), extra = {}) => checkScalarReplacement({ problem, authorize, ...extra });
function certificate(problem = basic()) {
  let saved;
  checkScalarReplacement({ problem, authorize, solve: (p, b) => { saved = solveScalarReplacement(p, b); return saved; } });
  assert.ok(saved);
  return structuredClone(saved);
}
const verify = (problem, cert, extra = {}) => verifyScalarReplacementCertificate({ problem, certificate: cert, authorize, ...extra });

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
  assert.equal(r.reason, "scalar-replacement-verified");
  assert.equal(r.runtimeGuard, "retain");
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildScalarReplacement();
  const b = await buildScalarReplacement();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "scalar_replacement.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, SCALAR_REPLACEMENT_WASM_PIN.bytes);
  assert.equal(sha256(bytes), SCALAR_REPLACEMENT_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "scalar_replacement.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("non-escaping record is split into locals and aliases share writes", () => {
  const r = run();
  accepted(r);
  assert.deepEqual(r.report.records, [{ node: 2, mode: "promoted", locals: [0, 1], reason: "promoted" }]);
  assert.deepEqual(r.report.lowered, [
    { op: "input", index: 0 },
    { op: "input", index: 1 },
    { op: "split", locals: [0, 1], fields: [0, 1] },
    { op: "erase" },
    { op: "local.get", local: 0, source: 0 },
    { op: "local.set", local: 0, value: 1 },
    { op: "local.get", local: 0, source: 1 },
    { op: "guard", ref: 6, lower: -10, upper: 10 },
    { op: "add", left: 4, right: 6 },
    { op: "clear", locals: [0, 1] },
  ]);
  assert.deepEqual(r.report.outputs, [6, 8]);
  assert.equal(r.report.localsUsed, 2);
  assert.equal(Object.isFrozen(r), true);
  assert.equal(Object.isFrozen(r.report), true);
  assert.equal(Object.isFrozen(r.report.lowered[2]), true);
  assert.equal(Object.isFrozen(r.report.lowered[2].locals), true);
  accepted(verify(basic(), certificate()));
});

test("escaping, protected, unknown and large records remain on the heap", () => {
  const cases = [
    [p => { p.nodes.splice(9, 0, { op: "escape", ref: 3 }); p.outputs = [6, 8]; }, "escaped"],
    [p => { p.nodes[2].promotion = -1; }, "promotion-forbidden"],
    [p => { p.nodes[2].promotion = 0; }, "promotion-unknown"],
    [p => { p.nodes[2].fields = [0, 1, 0, 1, 0]; p.localBudget = 32; }, "large-record"],
    [p => { p.localBudget = 1; }, "local-budget"],
  ];
  for (const [change, reason] of cases) {
    const p = basic();
    change(p);
    const r = run(p);
    assert.equal(r.verdict, 0, JSON.stringify(r));
    assert.equal(r.exit, -1);
    assert.equal(r.reason, "no-record-promoted");
    assert.equal(r.runtimeGuard, "retain");
    assert.equal(r.report.records[0].reason, reason);
    assert.equal(r.report.records[0].mode, "retained");
    assert.deepEqual(r.report.lowered, p.nodes);
    const c = certificate(p);
    c.records[0] = { node: 2, mode: 1, locals: p.nodes[2].fields.map((_, i) => i) };
    refused(verify(p, c), -1, "record-plan-denied");
  }
});

test("local budget is allocated deterministically across separate records", () => {
  const p = {
    inputs: 0,
    localBudget: 3,
    nodes: [
      { op: "const", value: MIN },
      { op: "record", fields: [0, 0], promotion: 1 },
      { op: "record", fields: [0, 0], promotion: 1 },
      { op: "record", fields: [0], promotion: 1 },
      { op: "get", ref: 1, field: 1 },
      { op: "set", ref: 2, field: 1, value: 0 },
      { op: "get", ref: 3, field: 0 },
    ],
    outputs: [4, 6],
  };
  const r = run(p);
  accepted(r);
  assert.deepEqual(r.report.records.map(x => [x.mode, x.locals, x.reason]), [
    ["promoted", [0, 1], "promoted"],
    ["retained", [], "local-budget"],
    ["promoted", [2], "promoted"],
  ]);
  assert.equal(r.report.localsUsed, 3);
  const scalar = run({ inputs: 0, localBudget: 0, nodes: [{ op: "const", value: MAX }], outputs: [0] });
  assert.equal(scalar.verdict, 0);
  assert.equal(scalar.exit, -1);
});

test("forged record plans, local assignments and lowered instructions are denied", () => {
  const changes = [
    c => { c.records[0].node = 3; },
    c => { c.records[0].mode = 2; c.records[0].locals = []; },
    c => { c.records[0].mode = 0; },
    c => { c.records[0].locals = [0, 0]; },
    c => { c.records[0].locals = [1, 0]; },
    c => { c.records[0].locals = [0]; },
    c => { c.records[0].locals = [0, 1, 2]; },
    c => { c.lowered[2].fields = [1, 0]; },
    c => { c.lowered[2].locals = [1, 0]; },
    c => { c.lowered[3] = { op: "alias", ref: 2 }; },
    c => { c.lowered[4].local = 1; },
    c => { c.lowered[6].source = 0; },
    c => { c.lowered[5].value = 0; },
    c => { c.lowered[5].local = 1; },
    c => { c.lowered[7] = { op: "erase" }; },
    c => { c.lowered[7].upper = 11; },
    c => { c.lowered[8].right = 4; },
    c => { c.lowered[9].locals = [0]; },
    c => { c.lowered[0].index = 1; },
    c => { c.outputs = [8, 6]; },
    c => { c.lowered.push({ op: "erase" }); },
    c => { c.records.push({ node: 2, mode: 1, locals: [0, 1] }); },
  ];
  for (const change of changes) {
    const c = certificate();
    change(c);
    refused(verify(basic(), c), -1);
  }
  for (const key of ["records", "lowered", "outputs"]) {
    const c = certificate();
    c[key].pop();
    refused(verify(basic(), c), 0, "certificate-incomplete");
  }
  const p = basic();
  p.nodes[2].promotion = -1;
  const c = certificate(p);
  c.lowered[5].value = 0;
  refused(verify(p, c), -1, "lowering-denied");
});

test("certificates are bound to the complete problem", () => {
  const c = certificate();
  const p = basic();
  p.localBudget = 5;
  refused(verify(p, c), -1, "binding-mismatch");
  const q = basic();
  q.nodes[7].lower = -9;
  refused(verify(q, c), -1, "binding-mismatch");
  refused(verify(basic(), { ...c, schema: "other" }), -1, "binding-mismatch");
  refused(verify(basic(), { ...c, binding: "0".repeat(64) }), -1, "binding-mismatch");
});

test("invalid references, types, fields and released records are refused", () => {
  const changes = [
    p => { p.nodes[0].index = 2; },
    p => { p.nodes[0].index = -1; },
    p => { p.nodes[2].fields = []; },
    p => { p.nodes[2].fields = Array(9).fill(0); },
    p => { p.nodes[2].fields = [2]; },
    p => { p.nodes[2].promotion = 2; },
    p => { p.nodes[3].ref = 0; },
    p => { p.nodes[3].ref = 3; },
    p => { p.nodes[4].field = 2; },
    p => { p.nodes[4].field = -1; },
    p => { p.nodes[5].value = 2; },
    p => { p.nodes[8].left = 5; },
    p => { p.nodes[7].lower = 11; },
    p => { p.nodes.push({ op: "get", ref: 2, field: 0 }); },
    p => { p.nodes.push({ op: "alias", ref: 3 }); },
    p => { p.nodes.push({ op: "release", ref: 2 }); },
    p => { p.nodes.push({ op: "escape", ref: 2 }); },
    p => { p.outputs = [2]; },
    p => { p.outputs = []; },
    p => { p.outputs = [10]; },
    p => { p.inputs = 9; },
    p => { p.localBudget = 33; },
    p => { p.localBudget = -1; },
    p => { p.nodes[0] = { op: "const", value: -0 }; },
    p => { p.nodes[0] = { op: "const", value: 2147483648 }; },
    p => { p.nodes[0] = { op: "const", value: 1.5 }; },
    p => { p.nodes[0] = { op: "unknown" }; },
    p => { p.nodes[0].extra = 1; },
    p => { p.nodes[0].value = 1; },
    p => { p.nodes = Array.from({ length: 33 }, () => ({ op: "const", value: 0 })); },
  ];
  for (const change of changes) {
    const p = basic();
    change(p);
    refused(run(p), -1, "invalid-problem");
  }
  const missing = basic();
  delete missing.nodes[2].promotion;
  refused(run(missing), 0, "invalid-problem");
  refused(run({ ...basic(), nodes: undefined }), 0, "invalid-problem");
});

test("accessors, proxies and inherited or unexpected data are refused", () => {
  let reads = 0;
  const p = basic();
  Object.defineProperty(p, "inputs", { enumerable: true, get() { reads++; return 2; } });
  refused(run(p), -1);
  assert.equal(reads, 0);
  refused(run(new Proxy(basic(), {})), -1);
  const c = certificate();
  Object.defineProperty(c.lowered[0], "index", { enumerable: true, get() { reads++; return 0; } });
  refused(verify(basic(), c), -1);
  assert.equal(reads, 0);
  refused(verify(basic(), new Proxy(certificate(), {})), -1);
  refused(verify(basic(), Object.create(certificate())), -1);
  const proto = JSON.parse(JSON.stringify(certificate()));
  proto.lowered[0] = JSON.parse('{"op":"input","index":0,"__proto__":{"polluted":1}}');
  refused(verify(basic(), proto), -1);
  const sparse = certificate();
  delete sparse.lowered[0];
  refused(verify(basic(), sparse), -1);
  refused(verify(basic(), { ...certificate(), extra: 1 }), -1);
  refused(verify(basic(), undefined), 0);
});

function interpret(problem, program, inputs, lowered) {
  const values = [];
  const heap = new Map();
  const locals = new Map();
  const trace = [];
  const fail = reason => ({ reason, trace });
  for (let i = 0; i < program.length; i++) {
    const n = program[i];
    switch (n.op) {
      case "input": values[i] = inputs[n.index]; break;
      case "const": values[i] = n.value; break;
      case "record": heap.set(i, [...n.fields.map(f => values[f])]); values[i] = i; break;
      case "alias": values[i] = values[n.ref]; break;
      case "get": values[i] = heap.get(values[n.ref])[n.field]; break;
      case "set": heap.get(values[n.ref])[n.field] = values[n.value]; break;
      case "split":
        n.locals.forEach((l, f) => locals.set(l, values[n.fields[f]]));
        break;
      case "erase": break;
      case "local.get":
        assert.equal(locals.has(n.local), true);
        values[i] = locals.get(n.local);
        break;
      case "local.set":
        assert.equal(locals.has(n.local), true);
        locals.set(n.local, values[n.value]);
        break;
      case "add": {
        const sum = values[n.left] + values[n.right];
        if (sum < MIN || sum > MAX) return fail("overflow");
        values[i] = sum;
        break;
      }
      case "guard":
        trace.push(["guard", i, values[n.ref]]);
        if (values[n.ref] < n.lower || values[n.ref] > n.upper) return fail("guard");
        break;
      case "escape":
        trace.push(["escape", i, [...heap.get(values[n.ref])]]);
        break;
      case "release":
        heap.delete(values[n.ref]);
        break;
      case "clear":
        for (const l of n.locals) locals.delete(l);
        break;
      default:
        throw new Error("unexpected operation");
    }
  }
  return { reason: "ok", trace, outputs: problem.outputs.map(o => values[o]) };
}

test("generated programs preserve values, escapes, guards and overflow", () => {
  let seed = 20261226;
  const random = n => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % n;
  };
  let promotions = 0;
  for (let trial = 0; trial < 120; trial++) {
    const nodes = [{ op: "input", index: 0 }, { op: "input", index: 1 }];
    const scalars = [0, 1];
    const refs = [];
    const live = new Map();
    const length = 8 + random(25);
    while (nodes.length < length) {
      const choice = random(10);
      const scalar = () => scalars[random(scalars.length)];
      const activeRefs = refs.filter(r => live.get(r.root));
      const i = nodes.length;
      if (choice <= 1 || activeRefs.length === 0) {
        const fields = Array.from({ length: 1 + random(5) }, scalar);
        const promotion = [1, 1, 1, 0, -1][random(5)];
        nodes.push({ op: "record", fields, promotion });
        live.set(i, true);
        refs.push({ index: i, root: i, fields: fields.length });
        continue;
      }
      const r = activeRefs[random(activeRefs.length)];
      if (choice === 2) {
        nodes.push({ op: "alias", ref: r.index });
        refs.push({ ...r, index: i });
      } else if (choice <= 4) {
        nodes.push({ op: "get", ref: r.index, field: random(r.fields) });
        scalars.push(i);
      } else if (choice === 5) {
        nodes.push({ op: "set", ref: r.index, field: random(r.fields), value: scalar() });
      } else if (choice === 6) {
        nodes.push({ op: "add", left: scalar(), right: scalar() });
        scalars.push(i);
      } else if (choice === 7) {
        nodes.push({ op: "guard", ref: scalar(), lower: -100, upper: 100 });
      } else if (choice === 8) {
        nodes.push({ op: "escape", ref: r.index });
      } else {
        nodes.push({ op: "release", ref: r.index });
        live.set(r.root, false);
      }
    }
    const p = { inputs: 2, localBudget: random(13), nodes, outputs: scalars.slice(-16) };
    const r = run(p);
    assert.ok(r.report, JSON.stringify(r));
    promotions += r.report.promoted;
    const assigned = r.report.records.flatMap(x => x.locals);
    assert.deepEqual(assigned, Array.from({ length: assigned.length }, (_, i) => i));
    assert.ok(assigned.length <= p.localBudget);
    for (const inputs of [[0, 1], [3, -7], [MAX, 1], [101, 2]]) {
      assert.deepEqual(interpret(p, r.report.lowered, inputs, true), interpret(p, p.nodes, inputs, false));
    }
  }
  assert.ok(promotions > 0);
});

test("maximum program size is accepted", () => {
  const nodes = [{ op: "const", value: 1 }];
  for (let i = 0; i < 31; i++) nodes.push({ op: "record", fields: [0], promotion: 1 });
  const r = run({ inputs: 0, localBudget: 32, nodes, outputs: Array(16).fill(0) });
  accepted(r);
  assert.equal(r.report.promoted, 31);
  assert.equal(r.report.localsUsed, 31);
});


test("authorization is fresh at start and release", () => {
  for (const value of [0, -1, -128, true, undefined]) {
    const expected = value === 0 || value === undefined ? 0 : -1;
    let calls = 0;
    refused(run(basic(), { authorize: () => value, solve: (p, b) => { calls++; return solveScalarReplacement(p, b); } }), expected, "request-refused");
    assert.equal(calls, 0);
    refused(run(basic(), { authorize: action => action === "scalar-replacement-release" ? value : 1 }), expected, "release-refused");
  }
  const actions = [];
  accepted(run(basic(), { authorize: action => { actions.push(action); return 1; } }));
  assert.deepEqual(actions, ["scalar-replacement-start", "scalar-replacement-release"]);
  refused(run(basic(), { authorize: () => { throw new Error("unavailable"); } }), 0);
  refused(run(basic(), { authorize: undefined }), 0);
  refused(run(basic(), { solve: () => { throw new Error("unavailable"); } }), 0);
});

test("caller changes and cancellation cannot alter or release unverified evidence", () => {
  const p = basic();
  const c = certificate(p);
  const r = verify(p, c, {
    authorize: action => {
      if (action === "scalar-replacement-release") {
        c.records.length = 0;
        p.nodes[2].promotion = -1;
      }
      return 1;
    },
  });
  accepted(r);
  assert.equal(r.report.promoted, 1);

  const before = new AbortController();
  before.abort();
  refused(run(basic(), { signal: before.signal }), -1, "request-refused");
  const during = new AbortController();
  refused(run(basic(), {
    signal: during.signal,
    authorize: action => { if (action === "scalar-replacement-release") during.abort(); return 1; },
  }), -1, "release-refused");
  refused(run(basic(), { signal: {} }), -1);
});

test("tampered policy artifacts are refused at start and before release", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-scalar-replacement-"));
  try {
    for (const name of ["host/index.mjs", "host/solver.mjs", "src/scalar_replacement.fungi", "wasm/scalar_replacement.wat", "wasm/scalar_replacement.wasm"]) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.copyFileSync(path.join(root, name), path.join(dir, name));
    }
    const copy = await import(pathToFileURL(path.join(dir, "host", "index.mjs")).href);
    accepted(copy.checkScalarReplacement({ problem: basic(), authorize }));
    for (const name of ["src/scalar_replacement.fungi", "wasm/scalar_replacement.wat", "wasm/scalar_replacement.wasm"]) {
      const file = path.join(dir, name);
      const original = fs.readFileSync(file);
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(file, changed);
      refused(copy.checkScalarReplacement({ problem: basic(), authorize }), 0, "operation-unresolved");
      fs.writeFileSync(file, original);
    }
    refused(copy.checkScalarReplacement({
      problem: basic(),
      authorize: action => {
        if (action === "scalar-replacement-release") fs.appendFileSync(path.join(dir, "wasm", "scalar_replacement.wasm"), Buffer.from([0]));
        return 1;
      },
    }), 0, "operation-unresolved");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("command line runs scalar replacement and refuses invalid input", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-scalar-cli-"));
  try {
    const file = path.join(dir, "problem.json");
    const cli = (...args) => spawnSync(process.execPath, [path.join(root, "host", "cli.mjs"), ...args], { encoding: "utf8", timeout: 15000 });
    fs.writeFileSync(file, JSON.stringify(basic()));
    const ok = cli(file);
    assert.equal(ok.status, 0, ok.stderr);
    accepted(JSON.parse(ok.stdout));
    const p = basic();
    p.localBudget = 0;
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
    configName: "scalar_replacement.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 74);
  assert.equal(r.behavioral.killed, 74);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
