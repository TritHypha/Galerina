import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkWgslBackend, verifyWgslBackendCertificate, verifyWgslResult, WGSL_BACKEND_WASM_PIN } from "../host/index.mjs";
import { solveWgslBackend } from "../host/solver.mjs";
import { buildWgslBackend } from "../wasm/build-wasm.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "wgsl_backend.fungi.mutations.json"), "utf8"));
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const authorize = () => 1;

const routing = () => ({
  estCpuUs: 10000, estGpuTotalUs: 1000, hasSimd: 1, hasGpuShader: 1,
  gpuTempC: 50, gpuSlowdownTempC: 90, gpuPowerW: 60, gpuBoardLimitW: 160,
  gpuUtilPct: 30, gpuThrottleFlags: 0, cpuTempC: 50, telemetryAgeMs: 10, gpuPresent: 1,
});
const common = kernel => ({
  schema: "fungi.gir.v2", kernel,
  purity: 1, effectCount: 0, uniform: 1, bounded: 1,
  storage: "transient", publicData: 1, generation: 7, currentGeneration: 7,
  byteBudget: 41943040, routing: routing(),
});
const basic = (length = 1048576) => common({
  kind: "k3", encoding: "internal", length, inputCount: 2,
  nodes: [
    { op: "meet", left: 0, right: 1 },
    { op: "join", left: 0, right: 1 },
    { op: "negate", value: 2 },
    { op: "meet", left: 3, right: 4 },
  ],
  result: 5,
});
const matrix = (rows = 128, inner = 128, cols = 128) => common({ kind: "matmul", rows, inner, cols });
const run = (problem = basic(), extra = {}) => checkWgslBackend({ problem, authorize, ...extra });
function certificate(problem = basic()) {
  let saved;
  checkWgslBackend({ problem, authorize, solve: (p, b, tier) => { saved = solveWgslBackend(p, b, tier); return saved; } });
  assert.ok(saved);
  return structuredClone(saved);
}
const verify = (problem, cert, extra = {}) => verifyWgslBackendCertificate({ problem, certificate: cert, authorize, ...extra });
const telemetry = () => ({
  gpuTempC: 50, gpuSlowdownTempC: 90, gpuPowerW: 60, gpuBoardLimitW: 160,
  gpuUtilPct: 30, gpuThrottleFlags: 0, cpuTempC: 50, telemetryAgeMs: 10,
});

function refused(r, verdict, reason) {
  assert.equal(r.exit, -1, JSON.stringify(r).slice(0, 1000));
  assert.notEqual(r.verdict, 1);
  if (verdict !== undefined) assert.equal(r.verdict, verdict, JSON.stringify(r).slice(0, 1000));
  if (reason !== undefined) assert.equal(r.reason, reason, JSON.stringify(r).slice(0, 1000));
  assert.equal(r.runtimeGuard, "retain");
  assert.equal(Object.hasOwn(r, "report"), false);
}
function accepted(r) {
  assert.equal(r.verdict, 1, JSON.stringify(r).slice(0, 1000));
  assert.equal(r.exit, 1);
  assert.equal(r.reason, "wgsl-backend-verified");
  assert.equal(r.runtimeGuard, "retain");
}

// Translate the restricted WGSL subset emitted here into JavaScript for CPU testing.
function simulate(wgsl, inputs, outputLength) {
  const start = wgsl.indexOf("fn main(");
  assert.ok(start >= 0);
  const bodyStart = wgsl.indexOf("{\n", start) + 2;
  const body = wgsl.slice(bodyStart, wgsl.lastIndexOf("}"));
  const js = body
    .replace(/\bvar\b/g, "let")
    .replace(/: (i32|u32)/g, "")
    .replace(/\b(\d+)u\b/g, "$1")
    .replace(/arrayLength\(&(\w+)\)/g, "$1.length")
    .replace(/\b(min|max)\(/g, "Math.$1(")
    .replace(/let row = index \/ (\d+);/g, "let row = Math.floor(index / $1);");
  const dst = Array(outputLength).fill(123456);
  const fn = new Function("id", "src0", "src1", "src2", "src3", "dst", js);
  for (let x = 0; x < outputLength + 3; x++) fn({ x }, inputs[0], inputs[1], inputs[2], inputs[3], dst);
  return dst.map(v => v === 0 ? 0 : v);
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildWgslBackend();
  const b = await buildWgslBackend();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "wgsl_backend.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, WGSL_BACKEND_WASM_PIN.bytes);
  assert.equal(sha256(bytes), WGSL_BACKEND_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "wgsl_backend.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("parallel K3 kernels lower to hash-pinned Tier 2 WGSL", () => {
  const p = basic(1048577);
  const r = run(p);
  accepted(r);
  assert.equal(r.report.tier, 2);
  assert.equal(r.report.tag, "lockstep-pure");
  assert.deepEqual(r.report.dispatch, [16385, 1, 1]);
  assert.deepEqual(r.report.workgroupSize, [64, 1, 1]);
  assert.equal(r.report.totalBytes, 1048577 * 12);
  assert.deepEqual(r.report.bindings.map(b => [b.binding, b.access]), [[0, "read"], [1, "read"], [2, "read_write"]]);
  assert.equal(r.report.wgslSha256, sha256(r.report.wgsl));
  assert.equal(r.report.advisory, 1);
  assert.equal(Object.isFrozen(r.report), true);
  assert.equal(Object.isFrozen(r.report.bindings[0]), true);
  accepted(verify(p, certificate(p), { shaderPin: r.report.wgslSha256 }));
  refused(verify(p, certificate(p), { shaderPin: "0".repeat(64) }), -1, "shader-pin-mismatch");
  refused(verify(p, certificate(p), { shaderPin: "bad" }), -1, "invalid-shader-pin");
  accepted(run(basic(2097152)));
  accepted(run(matrix(1024, 1024, 1024)));
});

test("generated K3 shaders preserve internal and wire semantics and reject invalid lanes", () => {
  const values = [-1, 0, 1];
  const a = [], b = [];
  for (const x of values) for (const y of values) { a.push(x); b.push(y); }
  for (const encoding of ["internal", "wire"]) {
    for (const selected of [0, 2, 3, 4, 5]) {
      const p = basic(10);
      p.kernel.encoding = encoding;
      p.kernel.result = selected;
      // Obtain the shader from the generator to exercise small inputs; large kernels use the same lowering.
      const c = solveWgslBackend(p, "test", 2);
      const enc = v => encoding === "wire" && v === 0 ? -128 : v;
      const left = [...a, 7].map(enc);
      const right = [...b, 1].map(enc);
      const expected = a.map((x, i) => {
        const y = b[i];
        const meet = Math.min(x, y), join = Math.max(x, y);
        const neg = meet === 0 ? 0 : -meet;
        return [x, y, meet, join, neg, Math.min(join, neg)][selected];
      });
      assert.deepEqual(simulate(c.wgsl, [left, right], 10), [...expected, -128]);
      const short = simulate(c.wgsl, [left.slice(1), right], 10);
      assert.ok(short.every(v => v === 123456));
    }
  }
});

test("matrix shaders compute rectangular products and reject out-of-range inputs", () => {
  const p = matrix(2, 3, 4);
  const c = solveWgslBackend(p, "test", 2);
  const a = [1, -2, 3, 255, 0, -255];
  const b = [1, 2, 3, 4, 5, 6, 7, 8, -1, -2, -3, 255];
  const expected = [];
  for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) {
    let sum = 0;
    for (let k = 0; k < 3; k++) sum += a[i * 3 + k] * b[k * 4 + j];
    expected.push(sum);
  }
  assert.deepEqual(simulate(c.wgsl, [a, b], 8), expected);
  const bad = [...a]; bad[0] = 256;
  assert.deepEqual(simulate(c.wgsl, [bad, b], 8), [2147483647, 2147483647, 2147483647, 2147483647, ...expected.slice(4)]);

  const r = run(matrix());
  accepted(r);
  assert.equal(r.report.tier, 2);
  assert.deepEqual(r.report.bindings.map(x => x.elements), [16384, 16384, 16384]);
  assert.equal(r.report.workUnitsK, 4194);
});

test("passive routing retains CPU execution and refuses unsafe telemetry", () => {
  for (const [p, tier] of [
    [basic(3), 0],
    [basic(64000), 1],
    [matrix(2, 3, 4), 0],
  ]) {
    const r = run(p);
    assert.equal(r.verdict, 0, JSON.stringify(r));
    assert.equal(r.exit, -1);
    assert.equal(r.reason, "cpu-retained");
    assert.equal(r.report.tier, tier);
    assert.equal(r.report.wgsl, "");
  }
  for (const change of [
    { gpuPresent: 0 }, { hasGpuShader: 0 }, { gpuTempC: 75 }, { gpuTempC: 60, gpuSlowdownTempC: 75 },
    { gpuPowerW: 105 }, { gpuUtilPct: 66 }, { gpuThrottleFlags: 1 }, { telemetryAgeMs: 2001 },
    { estGpuTotalUs: 5000 },
  ]) {
    const p = basic();
    Object.assign(p.routing, change);
    const r = run(p);
    assert.equal(r.verdict, 0, JSON.stringify(change));
    assert.notEqual(r.report.tier, 2);
    assert.equal(r.report.wgsl, "");
  }
  for (const change of [{ cpuTempC: 75 }, { gpuPresent: 2 }, { gpuUtilPct: 101 }]) {
    const p = basic();
    Object.assign(p.routing, change);
    refused(run(p), -1, "routing-denied");
  }
});

test("unverified loop properties and insufficient budgets retain scalar execution", () => {
  for (const [change, reason] of [
    [{ purity: 0 }, "purity-unverified"], [{ purity: -1 }, "purity-unverified"],
    [{ effectCount: 1 }, "purity-unverified"], [{ uniform: 0 }, "uniformity-unverified"],
    [{ bounded: -1 }, "bounds-unverified"], [{ byteBudget: 0 }, "buffer-budget"],
  ]) {
    const p = { ...basic(), ...change };
    const r = run(p);
    assert.equal(r.verdict, 0);
    assert.equal(r.report.tier, 0);
    assert.equal(r.report.tag, "scalar");
    assert.equal(r.report.reason, reason);
    assert.equal(r.report.wgsl, "");
    const forged = solveWgslBackend(basic(), certificate(p).binding, 2);
    refused(verify(p, forged), -1);
  }
  const p = basic();
  p.byteBudget = p.kernel.length * 12;
  accepted(run(p));
  p.byteBudget--;
  assert.equal(run(p).report.reason, "buffer-budget");
});

test("stored governance verdicts, nonpublic data and stale generations are refused", () => {
  refused(run({ ...basic(), storage: "stored" }), -1);
  refused(run({ ...basic(), publicData: -1 }), -1);
  refused(run({ ...basic(), publicData: 0 }), 0);
  refused(run({ ...basic(), currentGeneration: 8 }), -1);
  refused(run({ ...basic(), generation: 0 }), -1);
});

test("forged layouts, dispatch, lowering and shader text are denied", () => {
  const mutations = [
    c => { c.tier = 1; },
    c => { c.tag = "scalar"; },
    c => { c.bindings[0].access = "read_write"; },
    c => { c.bindings[1].binding = 0; },
    c => { c.bindings[2].bytes += 4; },
    c => { c.bindings.pop(); },
    c => { c.totalBytes -= 4; },
    c => { c.dispatch[0]--; },
    c => { c.dispatch[1] = 2; },
    c => { c.workgroupSize[0] = 256; },
    c => { c.workUnitsK++; },
    c => { c.lowered[0].op = "join"; },
    c => { c.lowered[0].left = 1; },
    c => { c.result = 0; },
    c => { c.runtimeGuard = "remove"; },
    c => { c.wgsl = c.wgsl.replace("if (index >=", "if (index >"); c.wgslSha256 = sha256(c.wgsl); },
    c => { c.wgslSha256 = "0".repeat(64); },
  ];
  for (const mutate of mutations) {
    const c = certificate();
    mutate(c);
    refused(verify(basic(), c), -1);
  }
  const p = basic();
  p.routing.gpuTempC = 74;
  refused(verify(p, certificate()), -1, "binding-mismatch");
});

test("invalid problems and forward or missing references are refused", () => {
  const changes = [
    p => { p.schema = "fungi.gir.v1"; },
    p => { p.kernel.length = 0; },
    p => { p.kernel.length = 2097153; },
    p => { p.kernel.inputCount = 5; },
    p => { p.kernel.encoding = "mixed"; },
    p => { p.kernel.nodes[0].left = 2; },
    p => { p.kernel.result = 6; },
    p => { p.kernel.nodes[0].op = "divide"; },
    p => { p.kernel.length = -0; },
    p => { p.kernel.length = 1.5; },
    p => { p.kernel.kind = "other"; },
  ];
  for (const change of changes) {
    const p = basic(); change(p);
    refused(run(p), -1, "invalid-problem");
  }
  refused(run(matrix(1025, 1, 1)), -1);
  refused(run(matrix(1, 0, 1)), -1);
  refused(run({ ...basic(), kernel: undefined }), 0, "invalid-problem");
  const p = basic(); delete p.routing.gpuTempC;
  refused(run(p), 0, "invalid-problem");
});

test("accessors, proxies and inherited or unexpected data are refused", () => {
  let reads = 0;
  const p = basic();
  Object.defineProperty(p, "byteBudget", { enumerable: true, get() { reads++; return 16; } });
  refused(run(p), -1);
  const q = basic();
  Object.defineProperty(q.kernel.nodes[0], "op", { enumerable: true, get() { reads++; return "meet"; } });
  refused(run(q), -1);
  refused(run(new Proxy(basic(), {})), -1);
  const c = certificate();
  Object.defineProperty(c, "wgsl", { enumerable: true, get() { reads++; return ""; } });
  refused(verify(basic(), c), -1);
  assert.equal(reads, 0);
  refused(verify(basic(), new Proxy(certificate(), {})), -1);
  refused(verify(basic(), Object.create(certificate())), -1);
  const proto = certificate();
  proto.lowered[0] = JSON.parse('{"op":"meet","__proto__":{"polluted":1}}');
  refused(verify(basic(), proto), -1);
  const sparse = certificate();
  delete sparse.dispatch[0];
  refused(verify(basic(), sparse), -1);
  refused(verify(basic(), { ...certificate(), extra: 1 }), -1);
  refused(verify(basic(), undefined), 0);
});

test("CPU verification admits only complete exact matrix and K3 results", () => {
  const p = matrix(100, 100, 100);
  const c = certificate(p);
  const a = Array(10000).fill(0), b = Array(10000).fill(0);
  for (let i = 0; i < 100; i++) { a[i * 100 + i] = i - 50; b[i * 100 + i] = 2; }
  const output = Array(10000).fill(0);
  for (let i = 0; i < 100; i++) output[i * 100 + i] = (i - 50) * 2;
  const request = extra => ({
    problem: p, certificate: c, inputs: [a, b], output,
    executedShaderSha256: c.wgslSha256, telemetry: telemetry(), authorize, ...extra,
  });
  const ok = verifyWgslResult(request());
  assert.equal(ok.verdict, 1, JSON.stringify(ok).slice(0, 500));
  assert.deepEqual(ok.report.values, output);
  const wrong = [...output]; wrong[9999] = 1;
  refused(verifyWgslResult(request({ output: wrong })), -1, "result-denied");
  refused(verifyWgslResult(request({ output: output.slice(0, -1) })), 0, "result-denied");
  refused(verifyWgslResult(request({ output: [] })), 0, "result-denied");
  refused(verifyWgslResult(request({ output: output.slice(1) })), -1, "result-denied");
  refused(verifyWgslResult(request({ output: [...output, 0] })), -1, "invalid-data");
  refused(verifyWgslResult(request({ executedShaderSha256: "0".repeat(64) })), -1, "executed-shader-mismatch");
  refused(verifyWgslResult(request({ telemetry: { ...telemetry(), gpuTempC: 75 } })), -1, "result-denied");
  refused(verifyWgslResult(request({ telemetry: { ...telemetry(), telemetryAgeMs: 2001 } })), 0, "result-denied");
  refused(verifyWgslResult(request({ authorize: action => action === "wgsl-backend-result-release" ? -1 : 1 })), -1, "release-refused");
  const bad = [...a]; bad[0] = 256;
  refused(verifyWgslResult(request({ inputs: [bad, b] })), -1, "invalid-data");

  const k = basic();
  k.kernel.encoding = "wire";
  k.kernel.nodes = [{ op: "negate", value: 0 }];
  k.kernel.inputCount = 1;
  k.kernel.result = 2;
  refused(run(k), -1, "invalid-problem");
  k.kernel.result = 1;
  const kc = certificate(k);
  const input = Array(k.kernel.length).fill(-128);
  input[0] = 1; input[1] = -1;
  const out = Array(k.kernel.length).fill(0);
  out[0] = -1; out[1] = 1;
  const kr = { problem: k, certificate: kc, inputs: [input], output: out,
    executedShaderSha256: kc.wgslSha256, telemetry: telemetry(), authorize };
  assert.equal(verifyWgslResult(kr).verdict, 1);
  input[2] = 0;
  refused(verifyWgslResult(kr), -1, "invalid-data");
});

test("authorization is fresh at start and release", () => {
  for (const value of [0, -1, -128, true, undefined]) {
    const expected = value === 0 || value === undefined ? 0 : -1;
    let calls = 0;
    refused(run(basic(), { authorize: () => value, solve: () => { calls++; } }), expected, "request-refused");
    assert.equal(calls, 0);
    refused(run(basic(), { authorize: action => action === "wgsl-backend-release" ? value : 1 }), expected, "release-refused");
  }
  const actions = [];
  accepted(run(basic(), { authorize: action => { actions.push(action); return 1; } }));
  assert.deepEqual(actions, ["wgsl-backend-start", "wgsl-backend-release"]);
  refused(run(basic(), { authorize: () => { throw new Error("unavailable"); } }), 0);
  refused(run(basic(), { authorize: undefined }), 0);
  refused(run(basic(), { solve: () => { throw new Error("unavailable"); } }), 0);
});

test("caller changes and cancellation cannot alter or release unverified evidence", () => {
  const p = basic();
  const c = certificate(p);
  const r = verify(p, c, {
    authorize: action => {
      if (action === "wgsl-backend-release") {
        c.wgsl = "";
        p.uniform = -1;
      }
      return 1;
    },
  });
  accepted(r);
  assert.equal(r.report.tier, 2);
  const before = new AbortController();
  before.abort();
  refused(run(basic(), { signal: before.signal }), -1, "request-refused");
  const during = new AbortController();
  refused(run(basic(), {
    signal: during.signal,
    authorize: action => { if (action === "wgsl-backend-release") during.abort(); return 1; },
  }), -1, "release-refused");
  refused(run(basic(), { signal: {} }), -1);
});

test("tampered policy and routing artifacts are refused at start and before release", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-wgsl-backend-"));
  try {
    const own = ["host/index.mjs", "host/solver.mjs", "src/wgsl_backend.fungi", "wasm/wgsl_backend.wat", "wasm/wgsl_backend.wasm"]
      .map(n => "wgsl-backend/" + n);
    const passive = ["src/passive_offload.fungi", "wasm/passive_offload.wat", "wasm/passive_offload.wasm"]
      .map(n => "passive-offload/" + n);
    for (const name of [...own, ...passive]) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.copyFileSync(path.join(root, "..", name), path.join(dir, name));
    }
    const copy = await import(pathToFileURL(path.join(dir, "wgsl-backend", "host", "index.mjs")).href);
    accepted(copy.checkWgslBackend({ problem: basic(), authorize }));
    for (const name of [...own.slice(2), ...passive]) {
      const file = path.join(dir, name);
      const original = fs.readFileSync(file);
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(file, changed);
      refused(copy.checkWgslBackend({ problem: basic(), authorize }), 0, "operation-unresolved");
      fs.writeFileSync(file, original);
    }
    for (const name of ["wgsl-backend/wasm/wgsl_backend.wasm", "passive-offload/wasm/passive_offload.wasm"]) {
      const file = path.join(dir, name);
      const original = fs.readFileSync(file);
      refused(copy.checkWgslBackend({
        problem: basic(),
        authorize: action => {
          if (action === "wgsl-backend-release") fs.appendFileSync(file, Buffer.from([0]));
          return 1;
        },
      }), 0, "operation-unresolved");
      fs.writeFileSync(file, original);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("command line runs WGSL backend and refuses invalid input", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-wgsl-backend-cli-"));
  try {
    const file = path.join(dir, "problem.json");
    const cli = (...args) => spawnSync(process.execPath, [path.join(root, "host", "cli.mjs"), ...args], { encoding: "utf8", timeout: 15000 });
    fs.writeFileSync(file, JSON.stringify(basic()));
    const ok = cli(file);
    assert.equal(ok.status, 0, ok.stderr);
    accepted(JSON.parse(ok.stdout));
    fs.writeFileSync(file, JSON.stringify({ ...basic(), byteBudget: 0 }));
    const unknown = cli(file);
    assert.equal(unknown.status, 1);
    assert.equal(JSON.parse(unknown.stdout).exit, -1);
    assert.equal(cli().status, 2);
    assert.equal(cli(file, "--extra").status, 2);
    fs.writeFileSync(file, '{"kernel":{},"kernel":{}}');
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
    configName: "wgsl_backend.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 228);
  assert.equal(r.behavioral.killed, 228);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
