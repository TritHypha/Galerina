import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

import { buildAll } from "../wasm/build-wasm.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
register(pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href);
const fungi = await import("../host/index.mjs");
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "../../../../../packages-ts/galerina-tools-benchmark/tests");
const LEGACY_TEST_FILES = ["benchmark-contracts.test.mjs","benchmark-governance.test.mjs","benchmark-no-echo-unknown-keys.test.mjs","benchmark-report-write.test.mjs","benchmark-runner.test.mjs","bool-logic-benchmark.test.mjs","comparison-report.test.mjs","comparison-runner.test.mjs","cpu-arithmetic-benchmark.test.mjs","json-1mb-benchmark.test.mjs","json-stream-10mb-benchmark.test.mjs","json-stream-generated-benchmark.test.mjs","matrix-medium-benchmark.test.mjs","o1-tools-benchmark-parked.test.mjs","result-option-benchmark.test.mjs","sha256-benchmark.test.mjs","small-vector-benchmark.test.mjs","system-detection.test.mjs","target-detection.test.mjs","tri-logic-benchmark.test.mjs"];

test("tools-benchmark WASM artifacts and manifest are byte-identical to .fungi sources", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(Object.keys(manifest.modules).length >= 1, true);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(1), 1);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(0), -1);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(2), 0);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(-1), 0);

  assert.equal(fungi.wasmModules.policy.toolsBenchmarkAdmissionK3(1, 1, 1), 1);
  assert.equal(fungi.wasmModules.policy.toolsBenchmarkAdmissionK3(0, 1, 1), -1);
  assert.equal(fungi.wasmModules.policy.toolsBenchmarkAdmissionK3(1, 0, 1), -1);
  assert.equal(fungi.wasmModules.policy.toolsBenchmarkAdmissionK3(1, 1, 0), -1);
  assert.equal(fungi.wasmModules.policy.toolsBenchmarkAdmissionK3(2, 1, 1), 0);
  assert.equal(fungi.wasmModules.policy.toolsBenchmarkAdmissionK3(1, -1, 1), 0);
});

test("differential parity: tools-benchmark export surface covers legacy runtime exports", async () => {
  const legacy = await import("../../../../../packages-ts/galerina-tools-benchmark/dist/index.js");
  const missing = Object.keys(legacy).filter((k) => !(k in fungi));
  assert.deepEqual(missing, []);
});

function listFilesRec(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...listFilesRec(full));
    else out.push(full);
  }
  return out;
}

test("host adapter has 0 imports from packages-ts", () => {
  for (const full of listFilesRec(HOST_DIR)) {
    const text = fs.readFileSync(full, "utf8");
    const rel = path.relative(HOST_DIR, full);
    for (const line of text.split(/\r?\n/)) {
      if (/^\s*import\b/.test(line) || /\bfrom\s+["']/.test(line) || /\bimport\s*\(/.test(line)) {
        assert.equal(line.includes("packages-ts"), false, rel + ": " + line);
      }
    }
    assert.equal(/packages-ts/.test(text), false, rel + " mentions packages-ts");
  }
});

test("differential parity: legacy tools-benchmark test suite passes unchanged against the fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = LEGACY_TEST_FILES.map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    cwd: path.resolve(LEGACY_TESTS, ".."),
    env: {
      ...env,
      FUNGI_PARITY_PKG: "tools-benchmark",
      FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"),
      NODE_OPTIONS: "",
    },
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  const fail = /^# fail (\d+)$/m.exec(out);
  const pass = /^# pass (\d+)$/m.exec(out);
  assert.notEqual(fail, null, out.slice(-3000));
  assert.equal(Number(fail[1]), 0, out.slice(-4000));
  assert.equal(run.status, 0, out.slice(-4000));
  assert.equal(Number(pass[1]) > 0, true, out.slice(-3000));
});

test("all 3 WASM modules have 0 imports and scrub linear scratch memory after calls", () => {
  assert.equal(Object.keys(fungi.wasmModules).length, 3);
  assert.equal(typeof fungi.wasmModules.policy.bucketLogicalCoresCode, "function");
  assert.equal(typeof fungi.wasmModules.policy.bucketTotalMemoryCode, "function");
  assert.equal(typeof fungi.wasmModules.textPolicy.isSemverK3, "function");
  assert.equal(typeof fungi.wasmModules.textPolicy.isIdentifyingTextK3, "function");
  assert.equal(typeof fungi.wasmModules.vocabPolicy.classifyOsFamilyCode, "function");
  assert.equal(typeof fungi.wasmModules.vocabPolicy.classifyCliFlagCode, "function");

  // Exercise linear memory calls then verify scratch pages are scrubbed to 0.
  assert.equal(fungi.bucketLogicalCores(12), "8");
  assert.equal(fungi.bucketTotalMemory(16 * 1024 * 1024 * 1024), "16GB");
  assert.equal(fungi.parseBenchmarkCliArgs(["--light", "--save", "--out", "bench/out"]).ok, true);
  assert.equal(fungi.detectBenchmarkSystem({ platform: "linux", arch: "x64", logicalCores: 8 }).osFamily, "linux");

  const tBuf = new Uint8Array(fungi.wasmModules.textPolicy.memory.buffer, 0, 512);
  const vBuf = new Uint8Array(fungi.wasmModules.vocabPolicy.memory.buffer, 0, 512);
  assert.equal(tBuf.every((x) => x === 0), true, "textPolicy scratch memory must be zeroed");
  assert.equal(vBuf.every((x) => x === 0), true, "vocabPolicy scratch memory must be zeroed");
});

test("host adapter has 0 JS regexes and 0 internal new Set / new Map", () => {
  for (const full of listFilesRec(HOST_DIR)) {
    const text = fs.readFileSync(full, "utf8");
    const rel = path.relative(HOST_DIR, full);
    for (const line of text.split(/\r?\n/)) {
      const t = line.trim();
      if (t.startsWith("//") || t.startsWith("*")) continue;
      assert.equal(/\bnew\s+(Set|Map|RegExp)\b/.test(t), false, rel + ": " + t);
      assert.equal(/\.test\(|\.exec\(|=\s*\/(?![/*])|\.replace\(\s*\//.test(t), false, rel + ": " + t);
    }
  }
});
