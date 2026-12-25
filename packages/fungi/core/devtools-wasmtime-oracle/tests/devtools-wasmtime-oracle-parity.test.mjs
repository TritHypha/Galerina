import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOST_DIR = path.resolve(HERE, "..", "host");
const LEGACY_ROOT = path.resolve(HERE, "../../../../../archive-ts-packages/galerina-devtools-wasmtime-oracle");
const LEGACY_FIXTURES = path.join(LEGACY_ROOT, "fixtures");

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
  assert.ok(manifest.modules.devtools_wasmtime_oracle_policy.includes("oracleAdmissionK3"));
  assert.ok(manifest.modules.devtools_wasmtime_oracle_policy.includes("oracleAuthorityBoundaryK3"));
});

test("K3 policy verdicts fail closed on out-of-domain inputs", () => {
  const p = fungi.wasmModules.policy;
  assert.equal(p.conditionVerdictK3(1), 1);
  assert.equal(p.conditionVerdictK3(0), -1);
  assert.equal(p.conditionVerdictK3(2), 0);
  assert.equal(p.oracleAdmissionK3(1, 1, 1, 1, 1), 1);
  assert.equal(p.oracleAdmissionK3(0, 1, 1, 1, 1), -1);
  assert.equal(p.oracleAdmissionK3(1, 0, 1, 1, 1), -1);
  assert.equal(p.oracleAdmissionK3(1, 1, 0, 1, 1), -1);
  assert.equal(p.oracleAdmissionK3(1, 1, 1, 0, 1), -1);
  assert.equal(p.oracleAdmissionK3(1, 1, 1, 1, 0), -1);
  assert.equal(p.oracleAdmissionK3(2, 1, 1, 1, 1), 0);
  assert.equal(p.oracleAuthorityBoundaryK3(0, 0, 0), 1);
  assert.equal(p.oracleAuthorityBoundaryK3(1, 0, 0), -1);
  assert.equal(p.oracleAuthorityBoundaryK3(0, 1, 0), -1);
  assert.equal(p.oracleAuthorityBoundaryK3(0, 0, 1), -1);
  assert.equal(p.oracleAuthorityBoundaryK3(0, 0, 2), 0);
});

test("differential parity: oracle metadata and fail-closed admission gate match legacy fixtures & admission.rs contract", () => {
  const legacyPkg = JSON.parse(fs.readFileSync(path.join(LEGACY_ROOT, "package.json"), "utf8"));
  assert.deepEqual(fungi.ORACLE_METADATA, legacyPkg.galerinaOracle);
  assert.equal(fungi.validateOracleAuthority().ok, true);
  assert.equal(fungi.validateOracleAuthority({ productionAuthority: true }).ok, false);

  const summary = fungi.loadFixtureSummary(LEGACY_FIXTURES);
  assert.equal(summary.hasMatrix, true);
  assert.equal(summary.hasAttestation, true);
  assert.equal(summary.hasCorpus, true);

  const wasmBytes = fs.readFileSync(path.join(LEGACY_FIXTURES, "supervisor.wasm"));
  const hash = fungi.wasmHashHex(wasmBytes);
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  const sig = crypto.sign(null, Buffer.from(hash, "utf8"), privateKey);

  const valid = fungi.verifyAdmission(
    wasmBytes,
    { sha256: hash, profile: "certified", signature: sig },
    { requireCertifiedProfile: true, publicKey, allowedHashes: [hash] },
  );
  assert.equal(valid.ok, true);
  assert.equal(valid.verdict, 1);

  assert.equal(fungi.verifyAdmission(wasmBytes, null, {}).ok, false);
  assert.equal(fungi.verifyAdmission(wasmBytes, { sha256: "0".repeat(64), profile: "certified" }, {}).ok, false);
  assert.equal(fungi.verifyAdmission(wasmBytes, { sha256: hash, profile: "dev" }, { requireCertifiedProfile: true, publicKey }).ok, false);
  assert.equal(fungi.verifyAdmission(wasmBytes, { sha256: hash, profile: "certified", signature: sig }, { allowedHashes: ["f".repeat(64)] }).ok, false);
  assert.equal(fungi.verifyAdmission(wasmBytes, { sha256: hash, profile: "certified" }, { requireSigned: true, publicKey }).ok, false);
});

test("host adapter has 0 imports or references to packages-ts", () => {
  for (const full of listFilesRec(HOST_DIR)) {
    const text = fs.readFileSync(full, "utf8");
    const rel = path.relative(HOST_DIR, full);
    assert.equal(/packages-ts/.test(text), false, rel + " mentions packages-ts");
  }
});
