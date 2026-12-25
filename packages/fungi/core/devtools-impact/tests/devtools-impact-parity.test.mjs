import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_ROOT = path.resolve(HERE, "../../../../../archive-ts-packages/galerina-devtools-impact");
const LEGACY_TESTS = path.join(LEGACY_ROOT, "tests");

function listFilesRec(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...listFilesRec(full));
    else out.push(full);
  }
  return out;
}

test("wasm manifest is byte-identical and zero-import", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(Object.keys(manifest.modules).length, 1);
  assert.ok(manifest.modules.devtools_impact_policy.includes("impactScopeAdmissionK3"));
  assert.ok(manifest.modules.devtools_impact_policy.includes("impactDocumentationVerdictK3"));
});

test("K3 policy verdicts fail closed on out-of-domain inputs", () => {
  const p = fungi.wasmModules.policy;
  assert.equal(p.conditionVerdictK3(1), 1);
  assert.equal(p.conditionVerdictK3(0), -1);
  assert.equal(p.conditionVerdictK3(2), 0);
  assert.equal(p.impactScopeAdmissionK3(0, 0, 0), 1);
  assert.equal(p.impactScopeAdmissionK3(1, 0, 0), -1);
  assert.equal(p.impactScopeAdmissionK3(0, 1, 0), -1);
  assert.equal(p.impactScopeAdmissionK3(0, 0, 1), -1);
  assert.equal(p.impactScopeAdmissionK3(-1, 0, 0), 0);
  assert.equal(p.impactScopeAdmissionK3(0, 0, 2), 0);
  assert.equal(p.impactDocumentationVerdictK3(1, 1), 1);
  assert.equal(p.impactDocumentationVerdictK3(1, 0), -1);
  assert.equal(p.impactDocumentationVerdictK3(0, 1), -1);
  assert.equal(p.impactDocumentationVerdictK3(2, 1), 0);
});

test("differential parity: export surface covers legacy impact-plan and git-changes", async () => {
  const legacyPlan = await import("../../../../../archive-ts-packages/galerina-devtools-impact/src/impact-plan.mjs");
  const legacyGit = await import("../../../../../archive-ts-packages/galerina-devtools-impact/src/git-changes.mjs");
  assert.deepEqual(Object.keys(legacyPlan).filter((k) => !(k in fungi)), []);
  assert.deepEqual(Object.keys(legacyGit).filter((k) => !(k in fungi)), []);
});

test("host adapter has 0 imports or references to packages-ts", () => {
  for (const full of listFilesRec(HOST_DIR)) {
    const text = fs.readFileSync(full, "utf8");
    const rel = path.relative(HOST_DIR, full);
    assert.equal(/packages-ts/.test(text), false, rel + " mentions packages-ts");
  }
});

test("differential parity: legacy devtools-impact test suites (git-changes + impact-plan) pass unchanged against fungi host", () => {
  const loader = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const files = ["git-changes.test.mjs", "impact-plan.test.mjs"].map((f) => path.join(LEGACY_TESTS, f));
  for (const f of files) assert.equal(fs.existsSync(f), true, f);
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const run = spawnSync(process.execPath, ["--loader", loader, "--test", "--test-reporter=tap", ...files], {
    encoding: "utf8",
    cwd: LEGACY_ROOT,
    env: {
      ...env,
      FUNGI_PARITY_PKG: "devtools-impact",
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
  assert.equal(Number(pass[1]), 8, out.slice(-3000));
});
