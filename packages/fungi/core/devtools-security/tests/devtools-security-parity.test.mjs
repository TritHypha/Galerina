import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { register as registerArchiveBridge } from "node:module";
registerArchiveBridge(pathToFileURL(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../../scripts/lib/archive-bridge-loader.mjs")).href);

import { buildAll } from "../wasm/build-wasm.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
register(pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href);
const fungi = await import("../host/index.mjs");
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_TESTS = path.resolve(HERE, "../../../../../archive-ts-packages/galerina-devtools-security/tests");
const LEGACY_TEST_FILES = ["cli-risk-input.test.mjs","secaudit-indeterminate.test.mjs","security-devtools.test.mjs"];

test("devtools-security WASM artifacts and manifest are byte-identical to .fungi sources", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(Object.keys(manifest.modules).length >= 1, true);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(1), 1);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(0), -1);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(2), 0);
  assert.equal(fungi.wasmModules.policy.conditionVerdictK3(-1), 0);

  assert.equal(fungi.wasmModules.policy.securityAuditAdmissionK3(1, 1, 1), 1);
  assert.equal(fungi.wasmModules.policy.securityAuditAdmissionK3(0, 1, 1), -1);
  assert.equal(fungi.wasmModules.policy.securityAuditAdmissionK3(1, 0, 1), -1);
  assert.equal(fungi.wasmModules.policy.securityAuditAdmissionK3(1, 1, 0), -1);
  assert.equal(fungi.wasmModules.policy.securityAuditAdmissionK3(2, 1, 1), 0);
  assert.equal(fungi.wasmModules.policy.securityAuditAdmissionK3(1, -1, 1), 0);
});

test("differential parity: devtools-security export surface covers legacy runtime exports", async () => {
  const legacy = await import("../../../../../archive-ts-packages/galerina-devtools-security/dist/index.js");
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

test("differential parity: legacy devtools-security test suite passes unchanged against the fungi host", () => {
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
      FUNGI_PARITY_PKG: "devtools-security",
      FUNGI_PARITY_HOST: path.join(HOST_DIR, "index.mjs"),
      NODE_OPTIONS: "--loader " + pathToFileURL(path.resolve(HERE, "../../../../../scripts/lib/archive-bridge-loader.mjs")).href,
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
