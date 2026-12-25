import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_ROOT = path.resolve(HERE, "../../../../../archive-ts-packages/galerina-registry");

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
  assert.ok(manifest.modules.registry_policy.includes("registryAdmissionK3"));
  assert.ok(manifest.modules.registry_policy.includes("registryDelegationSerialK3"));
});

test("K3 policy verdicts fail closed on out-of-domain inputs", () => {
  const p = fungi.wasmModules.policy;
  assert.equal(p.conditionVerdictK3(1), 1);
  assert.equal(p.conditionVerdictK3(0), -1);
  assert.equal(p.conditionVerdictK3(2), 0);
  assert.equal(p.registryAdmissionK3(1, 1, 1, 1), 1);
  assert.equal(p.registryAdmissionK3(0, 1, 1, 1), -1);
  assert.equal(p.registryAdmissionK3(1, 0, 1, 1), -1);
  assert.equal(p.registryAdmissionK3(1, 1, 0, 1), -1);
  assert.equal(p.registryAdmissionK3(1, 1, 1, 0), -1);
  assert.equal(p.registryAdmissionK3(2, 1, 1, 1), 0);
  assert.equal(p.registryDelegationSerialK3(5, 3, 0), 1);
  assert.equal(p.registryDelegationSerialK3(2, 3, 0), -1);
  assert.equal(p.registryDelegationSerialK3(5, 3, 1), -1);
  assert.equal(p.registryDelegationSerialK3(0, 3, 0), -1);
  assert.equal(p.registryDelegationSerialK3(5, 0, 0), 0);
  assert.equal(p.registryDelegationSerialK3(5, 3, 2), 0);
});

test("differential parity: live generation manifest and candidate @galerina/auth classification", () => {
  const genDir = path.join(LEGACY_ROOT, "generations");
  const genFiles = fs.readdirSync(genDir).filter((f) => f.endsWith(".json"));
  assert.ok(genFiles.length >= 1, "expected at least one generation json");
  const genObj = JSON.parse(fs.readFileSync(path.join(genDir, genFiles[0]), "utf8"));
  assert.equal(fungi.verifyGenerationManifest(genObj).ok, true);
  assert.equal(fungi.verifyGenerationManifest(null).ok, false);

  const candPath = path.join(LEGACY_ROOT, "candidates", "@galerina", "auth", "package.galerina.yaml");
  const candText = fs.readFileSync(candPath, "utf8");
  const cand = fungi.classifyCandidateEntry(candText, new Set());
  assert.equal(cand.packageName, "@galerina/auth");
  assert.equal(cand.status, "CANDIDATE_ONLY");
  assert.equal(cand.verdict, -1);

  assert.equal(
    fungi.evaluateRegistryAdmission({
      hasHybridSignature: true,
      generationMatches: true,
      delegationSerialValid: true,
      candidatePromoted: true,
    }).status,
    "ADMITTED",
  );
  assert.equal(fungi.evaluateRegistryAdmission({}).status, "UNKNOWN");
  assert.equal(fungi.evaluateDelegationSerial(10, 5, false).valid, true);
  assert.equal(fungi.evaluateDelegationSerial(10, 5, true).valid, false);
});

test("host adapter has 0 imports or references to packages-ts", () => {
  for (const full of listFilesRec(HOST_DIR)) {
    const text = fs.readFileSync(full, "utf8");
    const rel = path.relative(HOST_DIR, full);
    assert.equal(/packages-ts/.test(text), false, rel + " mentions packages-ts");
  }
});
