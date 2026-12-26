import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkK3Bitplane, verifyK3BitplaneCertificate, K3_BITPLANE_WASM_PIN } from "../host/index.mjs";
import { solveK3Bitplane } from "../host/solver.mjs";
import { buildK3Bitplane } from "../wasm/build-wasm.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "k3_bitplane.fungi.mutations.json"), "utf8"));
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const authorize = () => 1;
const MIN = -2147483648;
const MAX = 2147483647;

const basic = () => ({
  schema: "fungi.gir.v2",
  encoding: "internal",
  inputs: [[1, 0, -1, 1], [1, 1, 0, -1]],
  nodes: [
    { op: "meet", left: 0, right: 1 },
    { op: "join", left: 0, right: 1 },
    { op: "negate", value: 2 },
    { op: "meet", left: 3, right: 4 },
  ],
  result: 5,
  purity: 1,
  effectCount: 0,
  uniform: 1,
  bounded: 1,
  simd: 1,
  storage: "transient",
  publicData: 1,
  generation: 7,
  currentGeneration: 7,
  byteBudget: 768,
});
const run = (problem = basic(), extra = {}) => checkK3Bitplane({ problem, authorize, ...extra });
function certificate(problem = basic()) {
  let saved;
  checkK3Bitplane({ problem, authorize, solve: (p, b) => { saved = solveK3Bitplane(p, b); return saved; } });
  assert.ok(saved);
  return structuredClone(saved);
}
const verify = (problem, cert, extra = {}) => verifyK3BitplaneCertificate({ problem, certificate: cert, authorize, ...extra });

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
  assert.equal(r.reason, "k3-bitplane-verified");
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

// Independent truth tables, ordered by -1, 0, +1.
const MEET = [[-1,-1,-1],[-1,0,0],[-1,0,1]];
const JOIN = [[-1,0,1],[0,0,1],[1,1,1]];
function reference(p) {
  const decode = v => p.encoding === "wire" && v === -128 ? 0 : v;
  return p.inputs[0].map((_, lane) => {
    const v = p.inputs.map(input => decode(input[lane]));
    for (const n of p.nodes) {
      if (n.op === "negate") v.push([1, 0, -1][v[n.value] + 1]);
      else v.push((n.op === "meet" ? MEET : JOIN)[v[n.left] + 1][v[n.right] + 1]);
    }
    return v[p.result];
  });
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildK3Bitplane();
  const b = await buildK3Bitplane();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "k3_bitplane.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, K3_BITPLANE_WASM_PIN.bytes);
  assert.equal(sha256(bytes), K3_BITPLANE_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "k3_bitplane.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("K3 loops lower to verified flat bitplanes and executable WASM SIMD", () => {
  const p = basic();
  const r = run(p);
  accepted(r);
  assert.equal(r.report.mode, "bitplane");
  assert.equal(r.report.tag, "lockstep-pure");
  assert.equal(r.report.reason, "lockstep-pure");
  assert.deepEqual(r.report.values, [-1, 0, 0, 1]);
  assert.deepEqual(r.report.wire, [-1, -128, -128, 1]);
  assert.equal(r.report.layout.alignment, 16);
  assert.equal(r.report.layout.planeBytes, 16);
  assert.equal(r.report.layout.totalBytes, 192);
  assert.deepEqual(r.report.layout.columns, Array.from({ length: 6 }, (_, i) => ({ positive: i * 32, negative: i * 32 + 16 })));
  assert.equal(r.report.buffer[0], 0b1001);
  assert.equal(r.report.buffer[16], 0b0100);
  assert.equal(r.report.advisory, 1);
  const ex = instantiate(r);
  const memory = new Uint8Array(ex.memory.buffer);
  memory.set(r.report.buffer.slice(0, 64));
  assert.equal(ex.run(), 1);
  assert.deepEqual([...memory.slice(0, 192)], r.report.buffer);
  assert.equal(Object.isFrozen(r), true);
  assert.equal(Object.isFrozen(r.report), true);
  assert.equal(Object.isFrozen(r.report.layout.columns[0]), true);
  assert.deepEqual(verify(p, certificate(p)), r);
});

test("generated SIMD kernel refuses invalid input pairs before writing outputs", () => {
  const r = run();
  accepted(r);
  for (const input of [0, 1]) {
    const ex = instantiate(r);
    const memory = new Uint8Array(ex.memory.buffer);
    memory.set(r.report.buffer.slice(0, 64));
    memory[input * 32] |= 1;
    memory[input * 32 + 16] |= 1;
    assert.equal(ex.run(), -1);
    assert.equal(memory.slice(64, 192).every(b => b === 0), true);
  }
});

test("internal and canonical wire encodings remain distinct", () => {
  const p = basic();
  p.encoding = "wire";
  p.inputs = p.inputs.map(v => v.map(x => x === 0 ? -128 : x));
  const r = run(p);
  accepted(r);
  assert.deepEqual(r.report.values, run().report.values);
  assert.deepEqual(r.report.buffer, run().report.buffer);
  for (const [encoding, value] of [["internal", -128], ["wire", 0], ["internal", 2], ["wire", 127], ["internal", MIN]]) {
    const q = basic();
    q.encoding = encoding;
    q.inputs[0][0] = value;
    refused(run(q), -1, "invalid-problem");
  }
});

test("unverified loop properties and insufficient budgets retain scalar execution", () => {
  const cases = [
    [{ purity: 0 }, "purity-unverified"],
    [{ purity: -1 }, "purity-unverified"],
    [{ effectCount: 1 }, "purity-unverified"],
    [{ uniform: 0 }, "uniformity-unverified"],
    [{ uniform: -1 }, "uniformity-unverified"],
    [{ bounded: 0 }, "bounds-unverified"],
    [{ bounded: -1 }, "bounds-unverified"],
    [{ simd: 0 }, "simd-unverified"],
    [{ simd: -1 }, "simd-unverified"],
    [{ byteBudget: 191 }, "buffer-budget"],
    [{ byteBudget: 0 }, "buffer-budget"],
  ];
  for (const [change, reason] of cases) {
    const p = { ...basic(), ...change };
    const r = run(p);
    assert.equal(r.verdict, 0, JSON.stringify(r));
    assert.equal(r.exit, -1);
    assert.equal(r.reason, "scalar-retained");
    assert.equal(r.runtimeGuard, "retain");
    assert.equal(r.report.mode, "scalar");
    assert.equal(r.report.tag, "scalar");
    assert.equal(r.report.reason, reason);
    assert.deepEqual(r.report.values, reference(p));
    assert.deepEqual(r.report.buffer, []);
    assert.equal(r.report.wasm, "");
    const forged = certificate();
    forged.binding = certificate(p).binding;
    refused(verify(p, forged), -1, "plan-denied");
  }
  accepted(run({ ...basic(), byteBudget: 192 }));
  const p = { ...basic(), simd: 0 };
  const c = certificate(p);
  c.buffer = [0];
  refused(verify(p, c), -1, "layout-denied");
  const d = certificate(p);
  d.values[0] = 1;
  refused(verify(p, d), -1, "values-denied");
});

test("stored governance verdicts, nonpublic data and stale generations are refused", () => {
  refused(run({ ...basic(), storage: "stored" }), -1, "invalid-problem");
  refused(run({ ...basic(), storage: "stored", simd: 0 }), -1, "invalid-problem");
  refused(run({ ...basic(), publicData: -1 }), -1, "invalid-problem");
  refused(run({ ...basic(), publicData: 0 }), 0, "invalid-problem");
  refused(run({ ...basic(), generation: 6 }), -1, "invalid-problem");
  refused(run({ ...basic(), generation: 0, currentGeneration: 0 }), -1, "invalid-problem");
  refused(run({ ...basic(), schema: "fungi.gir.v1" }), -1, "invalid-problem");
  refused(run({ ...basic(), schema: "fungi.gir.v3" }), -1, "invalid-problem");
});

test("forged layouts, packed bits, padding and results are denied", () => {
  const changes = [
    [c => { c.layout.alignment = 8; }, "layout-denied"],
    [c => { c.layout.planeBytes = 32; }, "layout-denied"],
    [c => { c.layout.totalBytes = 160; }, "layout-denied"],
    [c => { c.layout.columns[1].positive = 0; }, "layout-denied"],
    [c => { c.layout.columns[0].negative = 0; }, "layout-denied"],
    [c => { c.layout.columns.pop(); }, "layout-denied"],
    [c => { c.buffer.pop(); }, "layout-denied"],
    [c => { c.buffer[0] = 256; }, "layout-denied"],
    [c => { c.buffer[0] = -1; }, "layout-denied"],
    [c => { c.buffer[16] |= 1; }, "values-denied"],
    [c => { c.buffer[0] ^= 1; }, "values-denied"],
    [c => { c.buffer[15] = 128; }, "values-denied"],
    [c => { c.buffer[191] = 1; }, "values-denied"],
    [c => { c.buffer[64] ^= 1; }, "values-denied"],
    [c => { c.values[0] = 1; }, "values-denied"],
    [c => { c.wire[1] = 0; }, "values-denied"],
    [c => { c.result = 0; }, "lowering-denied"],
    [c => { c.lowered[0].op = "join"; }, "lowering-denied"],
    [c => { c.lowered[0].left = 1; }, "lowering-denied"],
    [c => { c.lowered[2].value = 0; }, "lowering-denied"],
    [c => { c.lowered[0] = 1; }, "lowering-denied"],
    [c => { c.tag = "scalar"; }, "plan-denied"],
    [c => { c.mode = "scalar"; c.tag = "scalar"; }, "plan-denied"],
  ];
  for (const [change, reason] of changes) {
    const c = certificate();
    change(c);
    refused(verify(basic(), c), -1, reason);
  }
  for (const field of ["lowered", "values", "wire"]) {
    const c = certificate();
    c[field].pop();
    refused(verify(basic(), c), 0, "certificate-incomplete");
    const d = certificate();
    d[field].push(d[field][0]);
    refused(verify(basic(), d), -1, "lowering-denied");
  }
});

test("certificates are bound to the complete problem", () => {
  const c = certificate();
  refused(verify({ ...basic(), byteBudget: 767 }, c), -1, "binding-mismatch");
  refused(verify({ ...basic(), generation: 8, currentGeneration: 8 }, c), -1, "binding-mismatch");
  const q = basic();
  q.inputs[0][0] = -1;
  refused(verify(q, c), -1, "binding-mismatch");
  refused(verify(basic(), { ...c, schema: "other" }), -1, "binding-mismatch");
  refused(verify(basic(), { ...c, binding: "0".repeat(64) }), -1, "binding-mismatch");
});

test("invalid problems and forward or missing vector references are refused", () => {
  const changes = [
    p => { p.inputs = []; },
    p => { p.inputs = Array.from({ length: 5 }, () => [1]); },
    p => { p.inputs = [[], []]; },
    p => { p.inputs[1].pop(); },
    p => { p.inputs = [Array(257).fill(1)]; },
    p => { p.nodes[0].left = 2; },
    p => { p.nodes[0].right = -1; },
    p => { p.nodes[2].value = 4; },
    p => { p.nodes[0].op = "xor"; },
    p => { p.nodes[2].left = 0; },
    p => { p.nodes = Array.from({ length: 9 }, () => ({ op: "negate", value: 0 })); },
    p => { p.result = 6; },
    p => { p.encoding = "other"; },
    p => { p.purity = 2; },
    p => { p.effectCount = -1; },
    p => { p.effectCount = 9; },
    p => { p.byteBudget = 769; },
    p => { p.byteBudget = -0; },
    p => { p.byteBudget = 1.5; },
    p => { p.extra = 1; },
  ];
  for (const change of changes) {
    const p = basic();
    change(p);
    refused(run(p), -1, "invalid-problem");
  }
  const missing = basic();
  delete missing.uniform;
  refused(run(missing), 0, "invalid-problem");
  refused(run({ ...basic(), inputs: undefined }), 0, "invalid-problem");
});

test("accessors, proxies and inherited or unexpected data are refused", () => {
  let reads = 0;
  const p = basic();
  Object.defineProperty(p, "byteBudget", { enumerable: true, get() { reads++; return 16; } });
  refused(run(p), -1);
  const q = basic();
  Object.defineProperty(q.nodes[0], "op", { enumerable: true, get() { reads++; return "meet"; } });
  refused(run(q), -1);
  assert.equal(reads, 0);
  refused(run(new Proxy(basic(), {})), -1);
  const c = certificate();
  Object.defineProperty(c.layout, "alignment", { enumerable: true, get() { reads++; return 16; } });
  refused(verify(basic(), c), -1);
  assert.equal(reads, 0);
  refused(verify(basic(), new Proxy(certificate(), {})), -1);
  refused(verify(basic(), Object.create(certificate())), -1);
  const proto = JSON.parse(JSON.stringify(certificate()));
  proto.lowered[0] = JSON.parse('{"op":"meet","__proto__":{"polluted":1}}');
  refused(verify(basic(), proto), -1);
  const sparse = certificate();
  delete sparse.buffer[0];
  refused(verify(basic(), sparse), -1);
  refused(verify(basic(), { ...certificate(), extra: 1 }), -1);
  refused(verify(basic(), undefined), 0);
});

test("generated kernels agree with scalar truth tables across lane boundaries", () => {
  let seed = 20261226;
  const random = n => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed >>> 8) % n;
  };
  for (const length of [1, 7, 8, 9, 127, 128, 129, 255, 256]) {
    for (let trial = 0; trial < 4; trial++) {
      const p = basic();
      const count = 1 + random(4);
      p.inputs = Array.from({ length: count }, () => Array.from({ length }, () => random(3) - 1));
      const nodeCount = trial === 3 ? 8 : random(9);
      p.nodes = Array.from({ length: nodeCount }, (_, j) => {
        const op = ["meet", "join", "negate"][random(3)];
        if (op === "negate") return { op, value: random(count + j) };
        return { op, left: random(count + j), right: random(count + j) };
      });
      p.result = count + nodeCount - 1;
      if (trial % 2 === 1) {
        p.encoding = "wire";
        p.inputs = p.inputs.map(v => v.map(x => x === 0 ? -128 : x));
      }
      const r = run(p);
      accepted(r);
      assert.deepEqual(r.report.values, reference(p));
      assert.deepEqual(r.report.wire, reference(p).map(v => v === 0 ? -128 : v));
      assert.equal(r.report.layout.planeBytes, length <= 128 ? 16 : 32);
    }
  }
  const maximum = basic();
  maximum.inputs = Array.from({ length: 4 }, () => Array(256).fill(1));
  maximum.nodes = Array.from({ length: 8 }, (_, i) => ({ op: "negate", value: i + 3 }));
  maximum.result = 11;
  const r = run(maximum);
  accepted(r);
  assert.equal(r.report.buffer.length, 768);
  assert.equal(r.report.values.every(v => v === 1), true);

  const identity = { ...basic(), inputs: [[-1, 0, 1]], nodes: [], result: 0 };
  assert.deepEqual(run(identity).report.values, [-1, 0, 1]);
});

test("authorization is fresh at start and release", () => {
  for (const value of [0, -1, -128, true, undefined]) {
    const expected = value === 0 || value === undefined ? 0 : -1;
    let calls = 0;
    refused(run(basic(), { authorize: () => value, solve: (p, b) => { calls++; return solveK3Bitplane(p, b); } }), expected, "request-refused");
    assert.equal(calls, 0);
    refused(run(basic(), { authorize: action => action === "k3-bitplane-release" ? value : 1 }), expected, "release-refused");
  }
  const actions = [];
  accepted(run(basic(), { authorize: action => { actions.push(action); return 1; } }));
  assert.deepEqual(actions, ["k3-bitplane-start", "k3-bitplane-release"]);
  refused(run(basic(), { authorize: () => { throw new Error("unavailable"); } }), 0);
  refused(run(basic(), { authorize: undefined }), 0);
  refused(run(basic(), { solve: () => { throw new Error("unavailable"); } }), 0);
});

test("caller changes and cancellation cannot alter or release unverified evidence", () => {
  const p = basic();
  const c = certificate(p);
  const r = verify(p, c, {
    authorize: action => {
      if (action === "k3-bitplane-release") {
        c.lowered.length = 0;
        p.simd = -1;
      }
      return 1;
    },
  });
  accepted(r);
  assert.equal(r.report.mode, "bitplane");

  const before = new AbortController();
  before.abort();
  refused(run(basic(), { signal: before.signal }), -1, "request-refused");
  const during = new AbortController();
  refused(run(basic(), {
    signal: during.signal,
    authorize: action => { if (action === "k3-bitplane-release") during.abort(); return 1; },
  }), -1, "release-refused");
  refused(run(basic(), { signal: {} }), -1);
});

test("tampered policy artifacts are refused at start and before release", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-k3-bitplane-"));
  try {
    for (const name of ["host/index.mjs", "host/solver.mjs", "src/k3_bitplane.fungi", "wasm/k3_bitplane.wat", "wasm/k3_bitplane.wasm"]) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.copyFileSync(path.join(root, name), path.join(dir, name));
    }
    const copy = await import(pathToFileURL(path.join(dir, "host", "index.mjs")).href);
    accepted(copy.checkK3Bitplane({ problem: basic(), authorize }));
    for (const name of ["src/k3_bitplane.fungi", "wasm/k3_bitplane.wat", "wasm/k3_bitplane.wasm"]) {
      const file = path.join(dir, name);
      const original = fs.readFileSync(file);
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(file, changed);
      refused(copy.checkK3Bitplane({ problem: basic(), authorize }), 0, "operation-unresolved");
      fs.writeFileSync(file, original);
    }
    refused(copy.checkK3Bitplane({
      problem: basic(),
      authorize: action => {
        if (action === "k3-bitplane-release") fs.appendFileSync(path.join(dir, "wasm", "k3_bitplane.wasm"), Buffer.from([0]));
        return 1;
      },
    }), 0, "operation-unresolved");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("command line runs K3 bitplane and refuses invalid input", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-k3-bitplane-cli-"));
  try {
    const file = path.join(dir, "problem.json");
    const cli = (...args) => spawnSync(process.execPath, [path.join(root, "host", "cli.mjs"), ...args], { encoding: "utf8", timeout: 15000 });
    fs.writeFileSync(file, JSON.stringify(basic()));
    const ok = cli(file);
    assert.equal(ok.status, 0, ok.stderr);
    accepted(JSON.parse(ok.stdout));
    const p = basic();
    p.byteBudget = 0;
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
    configName: "k3_bitplane.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 84);
  assert.equal(r.behavioral.killed, 84);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
