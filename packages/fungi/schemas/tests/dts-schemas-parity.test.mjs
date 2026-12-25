import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import * as fungi from "../host/index.mjs";
import { parseDtsContract } from "../generate-schemas.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(HERE, "..");
const REPO_ROOT = path.resolve(PKG_ROOT, "..", "..", "..");
const HOST_DIR = path.join(PKG_ROOT, "host");

function listFilesRec(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFilesRec(full));
    else out.push(full);
  }
  return out;
}

test("dts_schema_policy.wasm has 0 imports and matches build-manifest.json", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(PKG_ROOT, "wasm", "build-manifest.json"), "utf8"),
  );
  assert.equal(manifest.zeroImportWasm, true);
  assert.equal(manifest.modules.length, 1);
  const entry = manifest.modules[0];
  const bytes = fs.readFileSync(path.join(PKG_ROOT, entry.wasm));
  const sha = crypto.createHash("sha256").update(bytes).digest("hex");
  assert.equal(sha, entry.wasmSha256);
  const mod = new WebAssembly.Module(bytes);
  assert.equal(WebAssembly.Module.imports(mod).length, 0);
});

test("pure K3 WASM schema category, contract admission, and coverage gates", () => {
  const p = fungi.loadDtsSchemaPolicy();
  assert.equal(p.schemaCategoryK3(1), 1);
  assert.equal(p.schemaCategoryK3(2), 1);
  assert.equal(p.schemaCategoryK3(3), 1);
  assert.equal(p.schemaCategoryK3(4), 1);
  assert.equal(p.schemaCategoryK3(0), 0);
  assert.equal(p.schemaCategoryK3(-1), -1);
  assert.equal(p.schemaCategoryK3(5), -1);

  assert.equal(p.schemaContractAdmissionK3(1, 1, 1, 1), 1);
  assert.equal(p.schemaContractAdmissionK3(0, 1, 1, 1), -1);
  assert.equal(p.schemaContractAdmissionK3(1, 0, 1, 1), -1);
  assert.equal(p.schemaContractAdmissionK3(1, 1, 9, 1), -1);
  assert.equal(p.schemaContractAdmissionK3(1, 1, 1, 0), -1);
  assert.equal(p.schemaContractAdmissionK3(2, 1, 1, 1), 0);
  assert.equal(p.schemaContractAdmissionK3(1, 1, 0, 1), 0);

  assert.equal(p.schemaCoverageGateK3(27, 27, 0), 1);
  assert.equal(p.schemaCoverageGateK3(26, 27, 0), -1);
  assert.equal(p.schemaCoverageGateK3(27, 27, 1), -1);
  assert.equal(p.schemaCoverageGateK3(0, 0, 0), 0);
});

test("100% live coverage and byte-exact contract parity for all 27 tracked .d.ts files", () => {
  const git = spawnSync("git", ["ls-files", "*.d.ts"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  });
  assert.equal(git.status, 0, git.stderr);
  const tracked = git.stdout
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .sort();
  assert.equal(tracked.length, 27, "expected 27 tracked .d.ts files");

  const manifest = fungi.loadSchemaManifest();
  assert.equal(manifest.totalTrackedDts, tracked.length);
  assert.deepEqual(
    manifest.schemas.map((s) => s.sourcePath),
    tracked,
    "manifest must cover every tracked .d.ts 1:1",
  );

  for (const relPath of tracked) {
    const abs = path.join(REPO_ROOT, ...relPath.split("/"));
    const live = parseDtsContract(relPath, fs.readFileSync(abs, "utf8"));
    const stored = fungi.getSchemaBySourcePath(relPath);
    assert.deepEqual(stored, live, "schema drift for " + relPath);
    assert.equal(fungi.validateSchemaEntry(stored, true).status, "ADMITTED");
  }

  const gate = fungi.validateFullSchemaManifest(manifest);
  assert.equal(gate.verdict, 1);
  assert.equal(gate.status, "ADMITTED");
  assert.equal(gate.coveredCount, 27);
  assert.equal(gate.mismatchCount, 0);
});

test("schema host loader has 0 imports or references to packages-ts", () => {
  for (const full of listFilesRec(HOST_DIR)) {
    const text = fs.readFileSync(full, "utf8");
    const rel = path.relative(HOST_DIR, full);
    assert.equal(/packages-ts/.test(text), false, rel + " mentions packages-ts");
  }
});
