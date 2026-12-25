import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import * as legacy from "../../../../../archive-ts-packages/galerina-cpu-kernels/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "..", "..", "..", "..", "..", "archive-ts-packages", "galerina-cpu-kernels", "tests");

const LEGACY_TEST_FILES = [
  "cpu-kernel-contracts.test.mjs",
];

test("cpu-kernels WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.cpu-kernels.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), ["cpu_kernels_contract_policy"]);
  for (const name of Object.keys(manifest.modules)) {
    const mod = new WebAssembly.Module(fs.readFileSync(path.join(WASM_DIR, name + ".wasm")));
    assert.equal(WebAssembly.Module.imports(mod).length, 0, name + " must have 0 imports");
  }
});

test("cpu-kernels WASM K3 fail-closed verdicts", () => {
  for (const mod of Object.values(fungi.wasmModules)) {
    assert.equal(mod.isBinaryFlag(0), 1);
    assert.equal(mod.isBinaryFlag(1), 1);
    for (const bad of [-1, 2, 7, 2147483647, -2147483648]) {
      assert.equal(mod.isBinaryFlag(bad), 0);
    }
    assert.equal(mod.conditionVerdictK3(1), 1);
    assert.equal(mod.conditionVerdictK3(0), -1);
    for (const bad of [-1, 2, 9, -2147483648]) {
      assert.equal(mod.conditionVerdictK3(bad), 0);
    }
  }
  const admit = fungi.wasmModules.contractPolicy.cpukernelsContractAdmissionK3;
  assert.equal(admit(0), 1);
  assert.equal(admit(1), -1);
  assert.equal(admit(5), -1);
  assert.equal(admit(-1), 0);
  assert.equal(admit(-2147483648), 0);
});

function normalize(v, seen = new Map()) {
  if (typeof v === "function") return { __fn: v.name };
  if (v === null || typeof v !== "object") {
    if (typeof v === "number" && Number.isNaN(v)) return { __nan: true };
    if (typeof v === "bigint") return { __bigint: v.toString() };
    if (v === undefined) return { __undefined: true };
    return v;
  }
  if (seen.has(v)) return seen.get(v);
  if (!Array.isArray(v) && typeof v.generatedAt === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v.generatedAt) && Math.abs(Date.parse(v.generatedAt) - Date.now()) < 60000) {
    // generatedAt defaults to the wall clock; when it is the current wall clock, compare validity rather than the instant.
    v = { ...v, generatedAt: "<valid-timestamp>" };
  }
  if (v instanceof Uint8Array) return { __bytes: Array.from(v) };
  const out = Array.isArray(v) ? [] : {};
  seen.set(v, out);
  for (const k of Object.keys(v)) out[k] = normalize(v[k], seen);
  if (!Array.isArray(v)) out.__frozen = Object.isFrozen(v);
  return out;
}

function outcome(fn, args) {
  try {
    return { ok: true, value: normalize(fn(...structuredClone(args))) };
  } catch (e) {
    return { ok: false, name: e && e.name, message: e && e.message };
  }
}

// Deterministic probe corpus: primitives, hostile shapes, and nested records.
const PROBES = [
  undefined, null, true, false, 0, 1, -1, 1.5, "", " ", "public", "secret", "tainted", "clean",
  [], [""], {}, { kind: "null" }, { kind: "object", fields: [] },
  { maxDocumentBytes: 1, maxBufferBytes: 1, maxConcurrentStreams: 1 },
  { entries: [] }, { entries: [], generatedAt: "2026-01-01T00:00:00.000Z" },
];

test("differential parity: cpu-kernels export surface covers every legacy runtime export", () => {
  const missing = Object.keys(legacy).filter((k) => !(k in fungi));
  assert.deepEqual(missing, []);
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] !== "function") {
      assert.deepEqual(normalize(fungi[k]), normalize(legacy[k]), "constant " + k);
    }
  }
});

test("differential parity: cpu-kernels exported functions agree with packages-ts dist on probe inputs", () => {
  let compared = 0;
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] !== "function") continue;
    assert.equal(typeof fungi[k], "function", k + " exported by host");
    for (const a of PROBES) {
      assert.deepEqual(outcome(fungi[k], [a]), outcome(legacy[k], [a]), k + " " + String(a));
      for (const b of PROBES) {
        assert.deepEqual(outcome(fungi[k], [a, b]), outcome(legacy[k], [a, b]), k + " " + String(a) + "," + String(b));
        compared += 1;
      }
      compared += 1;
    }
  }
  assert.equal(compared > 0, true);
});

test("differential parity: cpu-kernels exported functions agree on low-bit kernel routing matrix and structured plans", () => {
  const INPUT_TYPES = ["f32", "f16", "bf16", "i8", "i2_s", "ternary"];
  const OPERATIONS = ["gemm", "gemv", "dot", "matmul", "ternary_matmul", "embedding_lookup", "low_bit_decode"];
  const HOSTILE = [["", ""], ["I2_S", "gemm"], [" i2_s", "gemm"], ["i2_s\u0000", "gemm"], ["f32", "LOW_BIT_DECODE"], ["f32", "low_bit_decode "], ["e\u0301", "\u00e9"], ["__proto__", "constructor"]];
  const plan = (inputType, operation, extra = {}) => ({ name: "slice-29-low-bit-routing", operation, inputType, outputType: "f32", requiredFeatures: [], threads: 1, ...extra });
  const pairs = [...INPUT_TYPES.flatMap((t) => OPERATIONS.map((o) => [t, o])), ...HOSTILE];
  assert.equal(pairs.length, 50);
  let routed = 0;
  for (const [t, o] of pairs) {
    for (const features of [[], ["simd"]]) {
      const p = plan(t, o, { requiredFeatures: features });
      const a = outcome(fungi.requiresLowBitKernel, [p]);
      assert.deepEqual(a, outcome(legacy.requiresLowBitKernel, [p]), "requiresLowBitKernel " + t + " x " + o);
      if (a.value === true) routed += 1;
      assert.deepEqual(outcome(fungi.validateCpuKernelPlan, [p]), outcome(legacy.validateCpuKernelPlan, [p]), "validateCpuKernelPlan " + t + " x " + o);
    }
    const plans = [plan(t, o), plan(t, o, { name: "", threads: 0, tile: { rows: 0, columns: 1, depth: 1 } })];
    assert.deepEqual(outcome(fungi.createCpuKernelReport, [plans]), outcome(legacy.createCpuKernelReport, [plans]), "createCpuKernelReport " + t + " x " + o);
    assert.deepEqual(outcome(fungi.createCpuKernelReport, [plans, [{ name: "b" }], { key: "c" }]), outcome(legacy.createCpuKernelReport, [plans, [{ name: "b" }], { key: "c" }]));
  }
  assert.equal(routed > 0, true);
  for (const abi of [{ symbolName: "k", alignmentBytes: 16 }, { symbolName: "", alignmentBytes: 16 }, { symbolName: "k", alignmentBytes: 0 }, { symbolName: " ", alignmentBytes: -1 }]) {
    assert.deepEqual(outcome(fungi.validateCpuKernelNativeAbi, [abi]), outcome(legacy.validateCpuKernelNativeAbi, [abi]), "validateCpuKernelNativeAbi");
  }
  for (const k of Object.keys(legacy)) {
    if (typeof legacy[k] === "function") assert.equal(typeof fungi[k], "function", k + " exported by host");
  }
});

test("host adapter has 0 imports from packages-ts", () => {
  for (const f of fs.readdirSync(HOST_DIR)) {
    const text = fs.readFileSync(path.join(HOST_DIR, f), "utf8");
    for (const line of text.split("\n")) {
      if (/^\s*import\b/.test(line) || /\bfrom\s+["']/.test(line) || /\bimport\s*\(/.test(line)) {
        assert.equal(line.includes("packages-ts"), false, f + ": " + line);
      }
    }
    assert.equal(/packages-ts/.test(text), false, f + " mentions packages-ts");
  }
});

test("differential parity: legacy cpu-kernels test suite passes unchanged against the fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = LEGACY_TEST_FILES.map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    env: { ...env, FUNGI_PARITY_PKG: "cpu-kernels", FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"), NODE_OPTIONS: "" },
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  const fail = /^# fail (\d+)$/m.exec(out);
  const pass = /^# pass (\d+)$/m.exec(out);
  assert.notEqual(fail, null, out.slice(-3000));
  assert.equal(Number(fail[1]), 0, out.slice(-4000));
  assert.equal(run.status, 0, out.slice(-4000));
  assert.equal(Number(pass[1]) > 0, true, out.slice(-3000));
});
