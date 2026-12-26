import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkSoaScratch, verifySoaScratchCertificate, SOA_SCRATCH_WASM_PIN } from "../host/index.mjs";
import { solveSoaScratch } from "../host/solver.mjs";
import { buildSoaScratch } from "../wasm/build-wasm.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "soa_scratch.fungi.mutations.json"), "utf8"));
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const authorize = () => 1;
const MIN = -2147483648;
const MAX = 2147483647;

const lease = (worker, rows, columns, begin, end, reuse = 1) => ({ worker, rows, columns, begin, end, reuse });
function operation(p, op, index, column, row, time, value) {
  const l = p.leases[index];
  const generation = p.leases.slice(0, index + 1).filter(x => x.worker === l.worker).length;
  const o = { op, lease: index, worker: l.worker, generation, column, row, time };
  if (op === "write") o.value = value;
  return o;
}
function basic() {
  const p = {
    workers: 2,
    capacity: 16,
    leases: [
      lease(0, 3, ["i8", "i16", "i32"], 0, 2),
      lease(1, 1, ["i32"], 0, 4),
      lease(0, 2, ["i32", "i8"], 2, 4),
    ],
    operations: [],
  };
  p.operations = [
    operation(p, "write", 0, 0, 0, 0, -128),
    operation(p, "write", 0, 1, 2, 0, 32767),
    operation(p, "write", 0, 2, 1, 1, MIN),
    operation(p, "write", 1, 0, 0, 1, MAX),
    operation(p, "read", 0, 0, 0, 1),
    operation(p, "read", 0, 1, 2, 1),
    operation(p, "read", 0, 2, 1, 1),
    operation(p, "write", 2, 1, 1, 2, 7),
    operation(p, "read", 2, 1, 1, 3),
    operation(p, "read", 1, 0, 0, 3),
  ];
  return p;
}
const run = (problem = basic(), extra = {}) => checkSoaScratch({ problem, authorize, ...extra });
function certificate(problem = basic()) {
  let saved;
  checkSoaScratch({ problem, authorize, solve: (p, b) => { saved = solveSoaScratch(p, b); return saved; } });
  assert.ok(saved);
  return structuredClone(saved);
}
const verify = (problem, cert, extra = {}) => verifySoaScratchCertificate({ problem, certificate: cert, authorize, ...extra });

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
  assert.equal(r.reason, "soa-scratch-verified");
  assert.equal(r.runtimeGuard, "retain");
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildSoaScratch();
  const b = await buildSoaScratch();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "soa_scratch.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, SOA_SCRATCH_WASM_PIN.bytes);
  assert.equal(sha256(bytes), SOA_SCRATCH_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "soa_scratch.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("aligned columns reuse released cells in private worker pools", () => {
  const p = basic();
  const r = run(p);
  accepted(r);
  assert.deepEqual(r.report.layouts, [
    { mode: "reuse", worker: 0, generation: 1, offset: 0, stride: 4, length: 12 },
    { mode: "reuse", worker: 1, generation: 1, offset: 0, stride: 4, length: 4 },
    { mode: "reuse", worker: 0, generation: 2, offset: 0, stride: 4, length: 8 },
  ]);
  assert.deepEqual(r.report.addresses, [0, 6, 9, 0, 0, 6, 9, 5, 5, 0]);
  assert.deepEqual(r.report.reads.map(x => x.value), [-128, 32767, MIN, 7, MAX]);
  assert.equal(r.report.reused, 1);
  assert.deepEqual(r.report.highWater, [12, 4]);
  assert.equal(r.report.requestedCells, 24);
  assert.equal(r.report.clearedCells, 24);
  assert.equal(Object.isFrozen(r), true);
  assert.equal(Object.isFrozen(r.report), true);
  assert.equal(Object.isFrozen(r.report.layouts), true);
  assert.equal(Object.isFrozen(r.report.layouts[0]), true);
  assert.deepEqual(verify(p, certificate(p)), r);
});

test("unknown or forbidden reuse requires fresh cells", () => {
  for (const evidence of [0, -1]) {
    const p = basic();
    p.leases[2].reuse = evidence;
    refused(run(p), -1, "layout-denied");
    p.capacity = 20;
    const r = run(p);
    assert.equal(r.verdict, 0, JSON.stringify(r));
    assert.equal(r.exit, -1);
    assert.equal(r.reason, "no-scratch-reuse");
    assert.equal(r.runtimeGuard, "retain");
    assert.equal(r.report.layouts[2].mode, "fresh");
    assert.equal(r.report.layouts[2].offset, 12);
    assert.equal(r.report.reused, 0);
    const c = certificate(p);
    c.layouts[2].mode = "reuse";
    c.layouts[2].offset = 0;
    refused(verify(p, c), -1, "layout-denied");
  }
});

test("first fit fills released holes and refuses overlapping live leases", () => {
  const p = {
    workers: 1,
    capacity: 12,
    leases: [
      lease(0, 4, ["i32"], 0, 1),
      lease(0, 4, ["i32"], 0, 5),
      lease(0, 4, ["i32"], 0, 2),
      lease(0, 4, ["i32"], 1, 3),
      lease(0, 8, ["i32"], 5, 6),
    ],
    operations: [],
  };
  const r = run(p);
  accepted(r);
  assert.deepEqual(r.report.layouts.map(l => l.offset), [0, 4, 8, 0, 0]);

  const c = certificate(p);
  c.layouts[1].offset = 0;
  refused(verify(p, c), -1, "layout-denied");
  const d = certificate(p);
  d.layouts[2].offset = 4;
  refused(verify(p, d), -1, "layout-denied");

  const q = { workers: 1, capacity: 12, leases: [lease(0, 1, ["i32"], 0, 3), lease(0, 1, ["i32"], 0, 3)], operations: [] };
  const e = certificate(q);
  e.layouts[1].offset = 8;
  refused(verify(q, e), -1, "layout-denied");
  q.leases.push(lease(0, 1, ["i32"], 0, 3), lease(0, 1, ["i32"], 0, 3));
  refused(run(q), -1, "layout-denied");
});

test("forged layouts, generations and addresses are denied", () => {
  const changes = [
    c => { c.layouts[0].worker = 1; },
    c => { c.layouts[2].generation = 1; },
    c => { c.layouts[0].offset = 4; },
    c => { c.layouts[0].offset = 1; },
    c => { c.layouts[0].offset = -4; },
    c => { c.layouts[0].stride = 3; },
    c => { c.layouts[0].stride = 8; },
    c => { c.layouts[0].length = 8; },
    c => { c.layouts[0].mode = "fresh"; },
    c => { c.layouts[0].mode = "other"; },
    c => { c.layouts[0].extra = 1; },
    c => { c.layouts.reverse(); },
    c => { c.layouts.push(structuredClone(c.layouts[0])); },
    c => { c.layouts[0] = 1; },
    c => { c.addresses[0] = 1; },
    c => { c.addresses[0] = 16; },
    c => { c.addresses[0] = "0"; },
    c => { c.addresses.push(0); },
  ];
  for (const change of changes) {
    const c = certificate();
    change(c);
    refused(verify(basic(), c), -1);
  }
  const c = certificate();
  c.layouts.pop();
  refused(verify(basic(), c), 0, "certificate-incomplete");
  const d = certificate();
  d.addresses.pop();
  refused(verify(basic(), d), 0, "certificate-incomplete");
});

test("certificates are bound to the complete problem", () => {
  const c = certificate();
  const p = basic();
  p.capacity = 17;
  refused(verify(p, c), -1, "binding-mismatch");
  const q = basic();
  q.operations[0].value = 1;
  refused(verify(q, c), -1, "binding-mismatch");
  refused(verify(basic(), { ...c, schema: "other" }), -1, "binding-mismatch");
  refused(verify(basic(), { ...c, binding: "0".repeat(64) }), -1, "binding-mismatch");
});

test("stale, cross-worker, out-of-range and uninitialized accesses are refused", () => {
  const changes = [
    p => { p.workers = 0; },
    p => { p.workers = 5; },
    p => { p.capacity = -1; },
    p => { p.capacity = 257; },
    p => { p.leases = []; },
    p => { p.leases = Array.from({ length: 17 }, () => lease(0, 1, ["i8"], 0, 1)); },
    p => { p.leases[0].worker = 2; },
    p => { p.leases[0].rows = 0; },
    p => { p.leases[0].rows = 33; },
    p => { p.leases[0].columns = []; },
    p => { p.leases[0].columns = Array(9).fill("i8"); },
    p => { p.leases[0].columns[0] = "f32"; },
    p => { p.leases[0].columns[0] = "__proto__"; },
    p => { p.leases[0].columns[0] = "toString"; },
    p => { p.leases[0].end = 0; },
    p => { p.leases[0].end = 65; },
    p => { p.leases[0].reuse = 2; },
    p => { p.leases[0].begin = 1; },
    p => { p.operations[0].lease = 3; },
    p => { p.operations[0].worker = 1; },
    p => { p.operations[0].generation = 2; },
    p => { p.operations[7].generation = 1; },
    p => { p.operations[0].column = 3; },
    p => { p.operations[0].row = 3; },
    p => { p.operations[0].value = 128; },
    p => { p.operations[0].value = -129; },
    p => { p.operations[1].value = 32768; },
    p => { p.operations[0].value = -0; },
    p => { p.operations[0].value = 1.5; },
    p => { p.operations[0].value = 2147483648; },
    p => { p.operations[4].value = 1; },
    p => { p.operations[0].op = "delete"; },
    p => { p.operations[6].time = 2; },
    p => { p.operations[9].time = 4; },
    p => { p.operations[9].time = 0; },
    p => { p.operations = Array.from({ length: 129 }, () => structuredClone(p.operations[0])); },
    p => { p.extra = 1; },
  ];
  for (const change of changes) {
    const p = basic();
    change(p);
    refused(run(p), -1, "invalid-problem");
  }
  const p = basic();
  p.operations[7] = operation(p, "read", 2, 0, 0, 2);
  refused(run(p), -1, "uninitialized-read");

  const early = basic();
  early.operations = [operation(early, "write", 2, 0, 0, 1, 1)];
  refused(run(early), -1, "invalid-problem");

  const missing = basic();
  delete missing.leases[0].reuse;
  refused(run(missing), 0, "invalid-problem");
  const missingOp = basic();
  delete missingOp.operations[0].op;
  refused(run(missingOp), -1, "invalid-problem");
  const missingReadOp = basic();
  delete missingReadOp.operations[4].op;
  refused(run(missingReadOp), 0, "invalid-problem");
  const missingWrite = basic();
  delete missingWrite.operations[0].value;
  refused(run(missingWrite), 0, "invalid-problem");
  refused(run({ ...basic(), operations: undefined }), 0, "invalid-problem");
  const zero = basic();
  zero.capacity = 0;
  refused(run(zero), -1, "layout-denied");
});

test("accessors, proxies and inherited or unexpected data are refused", () => {
  let reads = 0;
  const p = basic();
  Object.defineProperty(p, "capacity", { enumerable: true, get() { reads++; return 16; } });
  refused(run(p), -1);
  assert.equal(reads, 0);
  const q = basic();
  Object.defineProperty(q.operations[0], "op", { enumerable: true, get() { reads++; return "write"; } });
  refused(run(q), -1);
  assert.equal(reads, 0);
  refused(run(new Proxy(basic(), {})), -1);
  const r = basic();
  r.operations[0] = new Proxy(r.operations[0], {});
  refused(run(r), -1);
  const c = certificate();
  Object.defineProperty(c.layouts[0], "offset", { enumerable: true, get() { reads++; return 0; } });
  refused(verify(basic(), c), -1);
  assert.equal(reads, 0);
  refused(verify(basic(), new Proxy(certificate(), {})), -1);
  refused(verify(basic(), Object.create(certificate())), -1);
  const proto = JSON.parse(JSON.stringify(certificate()));
  proto.layouts[0] = JSON.parse('{"mode":"reuse","__proto__":{"polluted":1}}');
  refused(verify(basic(), proto), -1);
  const sparse = certificate();
  delete sparse.layouts[0];
  refused(verify(basic(), sparse), -1);
  refused(verify(basic(), { ...certificate(), extra: 1 }), -1);
  refused(verify(basic(), undefined), 0);
});

test("generated schedules agree with an independent cell-by-cell reference", () => {
  let seed = 20261226;
  const random = n => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % n;
  };
  let reused = 0;
  for (let trial = 0; trial < 100; trial++) {
    const p = { workers: 1 + random(4), capacity: 256, leases: [], operations: [] };
    const count = 1 + random(16);
    let time = 0;
    for (let i = 0; i < count; i++) {
      time += random(2);
      const columns = Array.from({ length: 1 + random(3) }, () => ["i8", "i16", "i32"][random(3)]);
      p.leases.push(lease(random(p.workers), 1 + random(8), columns, time, time + 1 + random(5), [1, 1, 1, 0, -1][random(5)]));
    }
    const cells = Array.from({ length: p.workers }, () => Array(256).fill(-1));
    const expected = [];
    for (let i = 0; i < count; i++) {
      const l = p.leases[i];
      const pool = cells[l.worker];
      const stride = Math.ceil(l.rows / 4) * 4;
      const length = stride * l.columns.length;
      let high = 0;
      for (let a = 0; a < pool.length; a++) if (pool[a] !== -1) high = a + 1;
      let chosen = -1;
      for (let start = l.reuse === 1 ? 0 : high; start + length <= pool.length; start += 4) {
        let free = true;
        for (let a = start; a < start + length; a++) {
          if (pool[a] !== -1 && p.leases[pool[a]].end > l.begin) free = false;
        }
        if (free) { chosen = start; break; }
      }
      assert.ok(chosen >= 0);
      for (let a = chosen; a < chosen + length; a++) pool[a] = i;
      expected.push(chosen);
    }
    const values = [];
    for (let t = 0; t <= time + 5; t++) {
      p.leases.forEach((l, i) => {
        if (l.begin !== t) return;
        const column = random(l.columns.length);
        const row = random(l.rows);
        const value = random(200) - 100;
        p.operations.push(operation(p, "write", i, column, row, t, value));
        p.operations.push(operation(p, "read", i, column, row, t));
        values.push(value);
      });
    }
    const r = run(p);
    assert.ok(r.report, JSON.stringify(r));
    assert.deepEqual(r.report.layouts.map(l => l.offset), expected);
    assert.deepEqual(r.report.reads.map(x => x.value), values);
    assert.equal(r.report.clearedCells, r.report.requestedCells);
    reused += r.report.reused;
  }
  assert.ok(reused > 0);
});

test("maximum bounded pools and operation counts are supported", () => {
  const p = { workers: 4, capacity: 256, leases: [], operations: [] };
  for (let i = 0; i < 16; i++) p.leases.push(lease(i % 4, 32, Array(8).fill("i32"), i, i + 1));
  for (let i = 0; i < 64; i++) {
    const index = Math.floor(i / 4);
    p.operations.push(operation(p, "write", index, 7, 31, index, i));
    p.operations.push(operation(p, "read", index, 7, 31, index));
  }
  const r = run(p);
  accepted(r);
  assert.deepEqual(r.report.highWater, [256, 256, 256, 256]);
  assert.equal(r.report.reused, 12);
  assert.equal(r.report.addresses[0], 255);
  assert.deepEqual(r.report.reads.map(x => x.value), Array.from({ length: 64 }, (_, i) => i));
});

test("authorization is fresh at start and release", () => {
  for (const value of [0, -1, -128, true, undefined]) {
    const expected = value === 0 || value === undefined ? 0 : -1;
    let calls = 0;
    refused(run(basic(), { authorize: () => value, solve: (p, b) => { calls++; return solveSoaScratch(p, b); } }), expected, "request-refused");
    assert.equal(calls, 0);
    refused(run(basic(), { authorize: action => action === "soa-scratch-release" ? value : 1 }), expected, "release-refused");
  }
  const actions = [];
  accepted(run(basic(), { authorize: action => { actions.push(action); return 1; } }));
  assert.deepEqual(actions, ["soa-scratch-start", "soa-scratch-release"]);
  refused(run(basic(), { authorize: () => { throw new Error("unavailable"); } }), 0);
  refused(run(basic(), { authorize: undefined }), 0);
  refused(run(basic(), { solve: () => { throw new Error("unavailable"); } }), 0);
});

test("caller changes and cancellation cannot alter or release unverified evidence", () => {
  const p = basic();
  const c = certificate(p);
  const r = verify(p, c, {
    authorize: action => {
      if (action === "soa-scratch-release") {
        c.layouts.length = 0;
        p.leases[2].reuse = -1;
      }
      return 1;
    },
  });
  accepted(r);
  assert.equal(r.report.reused, 1);

  const before = new AbortController();
  before.abort();
  refused(run(basic(), { signal: before.signal }), -1, "request-refused");
  const during = new AbortController();
  refused(run(basic(), {
    signal: during.signal,
    authorize: action => { if (action === "soa-scratch-release") during.abort(); return 1; },
  }), -1, "release-refused");
  refused(run(basic(), { signal: {} }), -1);
});

test("tampered policy artifacts are refused at start and before release", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-soa-scratch-"));
  try {
    for (const name of ["host/index.mjs", "host/solver.mjs", "src/soa_scratch.fungi", "wasm/soa_scratch.wat", "wasm/soa_scratch.wasm"]) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.copyFileSync(path.join(root, name), path.join(dir, name));
    }
    const copy = await import(pathToFileURL(path.join(dir, "host", "index.mjs")).href);
    accepted(copy.checkSoaScratch({ problem: basic(), authorize }));
    for (const name of ["src/soa_scratch.fungi", "wasm/soa_scratch.wat", "wasm/soa_scratch.wasm"]) {
      const file = path.join(dir, name);
      const original = fs.readFileSync(file);
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(file, changed);
      refused(copy.checkSoaScratch({ problem: basic(), authorize }), 0, "operation-unresolved");
      fs.writeFileSync(file, original);
    }
    refused(copy.checkSoaScratch({
      problem: basic(),
      authorize: action => {
        if (action === "soa-scratch-release") fs.appendFileSync(path.join(dir, "wasm", "soa_scratch.wasm"), Buffer.from([0]));
        return 1;
      },
    }), 0, "operation-unresolved");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("command line runs SoA scratch and refuses invalid input", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-soa-scratch-cli-"));
  try {
    const file = path.join(dir, "problem.json");
    const cli = (...args) => spawnSync(process.execPath, [path.join(root, "host", "cli.mjs"), ...args], { encoding: "utf8", timeout: 15000 });
    fs.writeFileSync(file, JSON.stringify(basic()));
    const ok = cli(file);
    assert.equal(ok.status, 0, ok.stderr);
    accepted(JSON.parse(ok.stdout));
    const p = basic();
    p.leases[2].reuse = 0;
    p.capacity = 20;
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
    configName: "soa_scratch.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 120);
  assert.equal(r.behavioral.killed, 120);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
