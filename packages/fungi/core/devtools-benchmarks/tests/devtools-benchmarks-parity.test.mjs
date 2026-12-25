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
const k3 = await import("../host/_k3.mjs");
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "../../../../../packages-ts/galerina-devtools-benchmarks/test");
const LEGACY_TEST_FILES = ["benchmark-interpretation.test.mjs","call-chain-work-equivalence.test.mjs","chart.test.mjs","deno-spawn-spec.test.mjs","framework-pipeline.test.mjs","gpu-detect.test.mjs","measurement-provenance.test.mjs","million-iteration-source-pair.test.mjs","native-compile-spawn.test.mjs","noise-gate.test.mjs","report-model.test.mjs","repository-roots.test.mjs","run-to-graph.test.mjs","runner-output.test.mjs","slide-transition.test.mjs","slide-vade-adapter.test.mjs","slide-vade-audit.test.mjs","slide-wasm-history-report.test.mjs","slide-zero-report.test.mjs","throughput-units.test.mjs","verified-native-operation-adapter.test.mjs","verified-native-operation-controls.test.mjs","verified-native-operation-report.test.mjs"];

test("devtools-benchmarks WASM artifacts and manifest are byte-identical to .fungi sources", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(Object.keys(manifest.modules).length, 2);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(1), 1);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(0), -1);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(2), 0);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(-1), 0);

  assert.equal(fungi.wasmModules.policy.benchmarkRunAdmissionK3(1, 1, 1), 1);
  assert.equal(fungi.wasmModules.policy.benchmarkRunAdmissionK3(0, 1, 1), -1);
  assert.equal(fungi.wasmModules.policy.benchmarkRunAdmissionK3(1, 0, 1), -1);
  assert.equal(fungi.wasmModules.policy.benchmarkRunAdmissionK3(1, 1, 0), -1);
  assert.equal(fungi.wasmModules.policy.benchmarkRunAdmissionK3(2, 1, 1), 0);
  assert.equal(fungi.wasmModules.policy.benchmarkRunAdmissionK3(1, -1, 1), 0);

  assert.equal(fungi.wasmModules.policy.noiseGateVerdictK3(1, 1, 1), 1);
  assert.equal(fungi.wasmModules.policy.noiseGateVerdictK3(1, 0, 1), -1);
  assert.equal(fungi.wasmModules.policy.noiseGateVerdictK3(1, 1, 0), -1);
  assert.equal(fungi.wasmModules.policy.noiseGateVerdictK3(2, 1, 1), 0);
  assert.equal(fungi.wasmModules.policy.signConflictK3(1, 0, 1), 1);
  assert.equal(fungi.wasmModules.policy.signConflictK3(1, 0, 0), -1);
  assert.equal(fungi.wasmModules.policy.signConflictK3(2, 0, 0), 0);
  assert.equal(fungi.wasmModules.policy.positiveSafeIntegerK3(1, 42n), 1);
  assert.equal(fungi.wasmModules.policy.positiveSafeIntegerK3(1, 0n), -1);
  assert.equal(fungi.wasmModules.policy.positiveSafeIntegerK3(2, 42n), 0);
  assert.equal(fungi.wasmModules.policy.uniqueCountValidK3(3, 3), 1);
  assert.equal(fungi.wasmModules.policy.uniqueCountValidK3(2, 3), -1);
  assert.equal(fungi.wasmModules.policy.uniqueCountValidK3(4, 3), 0);

  assert.equal(k3.isLowerHexExact("a".repeat(64), 64), true);
  assert.equal(k3.isLowerHexExact("A".repeat(64), 64), false);
  assert.equal(k3.isUtcStamp("2026-12-25T20:55:00.000Z"), true);
  assert.equal(k3.isUtcStamp("2026-12-25T20:55:00Z"), false);
  assert.equal(k3.extractWebGpuName("gpu (WebGPU — NVIDIA GeForce RTX 2060)"), "NVIDIA GeForce RTX 2060");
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

test("host adapter has 0 packages-ts references, 0 JS regexes, and 0 new Set/Map", () => {
  for (const full of listFilesRec(HOST_DIR)) {
    const text = fs.readFileSync(full, "utf8");
    const rel = path.relative(HOST_DIR, full);
    assert.equal(text.includes("packages-ts"), false, rel + " mentions packages-ts");
    assert.equal(/\bnew\s+(?:Set|Map|WeakSet|WeakMap)\b/.test(text), false, rel + " uses new Set/Map");
    for (const line of text.split(/\r?\n/)) {
      const s = line.trim();
      if (s.startsWith("//") || s.startsWith("*") || s.startsWith("/*") || s.startsWith("#!")) continue;
      assert.equal(/\bRegExp\b/.test(s), false, rel + " uses RegExp: " + s);
    }
  }
});

test("host CLI self-tests pass against zero-import WASM policies", () => {
  for (const script of ["noise-gate.mjs", "bench-guard.mjs", "audit-benchmark-integrity.mjs", "audit-slide-vade.mjs", "run-to-graph.mjs"]) {
    const run = spawnSync(process.execPath, [path.join(HOST_DIR, script), "--self-test"], { encoding: "utf8", cwd: path.resolve(HOST_DIR, "..") });
    assert.equal(run.status, 0, script + ": " + (run.stdout ?? "") + (run.stderr ?? ""));
  }
});

test("differential parity: legacy devtools-benchmarks test suite passes unchanged against the fungi host", () => {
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
      FUNGI_PARITY_PKG: "devtools-benchmarks",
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
