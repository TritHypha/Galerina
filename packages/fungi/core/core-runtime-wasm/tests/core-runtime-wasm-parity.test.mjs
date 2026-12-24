import test from "node:test";
import assert from "node:assert/strict";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import * as oracle from "../../../../../packages-ts/galerina-core-runtime-wasm/dist/index.js";

test("WASM build-manifest byte identity holds", async () => {
  const manifest = await buildAll({ write: false });
  assert.deepEqual(Object.keys(manifest.modules), [
    "decimal_policy",
    "record_abi_policy",
    "seam_admission_policy",
    "wasm_runtime_policy",
  ]);
});

test("K3 verdicts fail closed on +1 ALLOW, -1 DENY, and 0 UNKNOWN", () => {
  const { decimal, recordAbi, seamAdmission, wasmRuntime } = fungi.wasm;

  // decimal_policy
  assert.equal(decimal.decScaleVerdictK3(0), 1);
  assert.equal(decimal.decScaleVerdictK3(100), 1);
  assert.equal(decimal.decScaleVerdictK3(-1), -1);
  assert.equal(decimal.decScaleVerdictK3(101), -1);
  assert.equal(decimal.decDigitsVerdictK3(1), 1);
  assert.equal(decimal.decDigitsVerdictK3(256), 1);
  assert.equal(decimal.decDigitsVerdictK3(257), -1);
  assert.equal(decimal.decDigitsVerdictK3(-1), 0);
  assert.equal(decimal.roundModeVerdictK3(1), 1);
  assert.equal(decimal.roundModeVerdictK3(0), -1);
  assert.equal(decimal.roundModeVerdictK3(2), 0);
  assert.equal(decimal.decDivVerdictK3(1, 1, 0, 2, 1), 1);
  assert.equal(decimal.decDivVerdictK3(1, 1, 1, 2, 1), -1);
  assert.equal(decimal.decDivVerdictK3(1, 1, 0, 101, 1), -1);
  assert.equal(decimal.decDivVerdictK3(2, 1, 0, 2, 1), 0);
  assert.equal(decimal.admitMoneyVerdictK3(1, 2, 1, 2), 1);
  assert.equal(decimal.admitMoneyVerdictK3(1, 2, 1, 3), -1);
  assert.equal(decimal.admitMoneyVerdictK3(0, 2, 1, 2), -1);
  assert.equal(decimal.admitMoneyVerdictK3(2, 2, 1, 2), 0);

  // record_abi_policy
  assert.equal(recordAbi.watHeapBase(), 1024);
  assert.equal(recordAbi.watRecFieldSize(), 4);
  assert.equal(recordAbi.recordHandleVerdictK3(1, 1024, 256, 4, 512), 1);
  assert.equal(recordAbi.recordHandleVerdictK3(1, 1020, 255, 4, 512), -1);
  assert.equal(recordAbi.recordHandleVerdictK3(0, 1025, 256, 4, 512), -1);
  assert.equal(recordAbi.recordHandleVerdictK3(1, 1024, 256, 65, 512), -1);
  assert.equal(recordAbi.recordHandleVerdictK3(2, 1024, 256, 4, 512), 0);

  // seam_admission_policy
  assert.equal(seamAdmission.attestationWireVerdictK3(1, 1, 1, 1), 1);
  assert.equal(seamAdmission.attestationWireVerdictK3(1, 0, 1, 1), -1);
  assert.equal(seamAdmission.attestationWireVerdictK3(2, 1, 1, 1), 0);
  assert.equal(seamAdmission.seamExportGateVerdictK3(1, 1, 1, 1), 1);
  assert.equal(seamAdmission.seamExportGateVerdictK3(0, 1, 1, 1), -1);
  assert.equal(seamAdmission.seamExportGateVerdictK3(1, 1, 0, 1), -1);
  assert.equal(seamAdmission.seamExportGateVerdictK3(2, 1, 1, 1), 0);

  // wasm_runtime_policy (RD-0236 #11: certified forces requireSigned)
  assert.equal(wasmRuntime.effectiveRequireSigned(0, 1), 1);
  assert.equal(wasmRuntime.effectiveRequireSigned(0, 0), 0);
  assert.equal(wasmRuntime.effectiveRequireSigned(2, 0), -1);
  assert.equal(wasmRuntime.verifyWasmVerdictK3(1, 1, 1, 1, 0, 0, 0, 0, 0, 0), -1); // unsigned certified refused
  assert.equal(wasmRuntime.verifyWasmVerdictK3(1, 1, 1, 1, 0, 0, 0, 1, 1, 1), 1);
  assert.equal(wasmRuntime.verifyWasmVerdictK3(0, 0, 0, 0, 0, 0, 0, 0, 0, 0), -1);
  assert.equal(wasmRuntime.verifyWasmVerdictK3(2, 1, 0, 0, 0, 0, 0, 0, 0, 0), 0);
  assert.equal(wasmRuntime.hostResourceQuotaVerdictK3(4096, 4096, 4096, 8, 4096), 1);
  assert.equal(wasmRuntime.hostResourceQuotaVerdictK3(4097, 0, 0, 0, 0), -1);
  assert.equal(wasmRuntime.hostResourceQuotaVerdictK3(-1, 0, 0, 0, 0), 0);
  assert.equal(wasmRuntime.secretCopyVerdictK3(0, 0, 0, 0), 1);
  assert.equal(wasmRuntime.secretCopyVerdictK3(1, 1, 4, 16), 1);
  assert.equal(wasmRuntime.secretCopyVerdictK3(1, 1, 65, 100), -1);
  assert.equal(wasmRuntime.secretCopyVerdictK3(2, 1, 4, 16), 0);
});

test("Differential parity against @galerina/core-runtime-wasm oracle", () => {
  assert.equal(fungi.WAT_HEAP_BASE, oracle.WAT_HEAP_BASE);
  assert.equal(fungi.WAT_REC_FIELD_SIZE, oracle.WAT_REC_FIELD_SIZE);

  // Decimal & money parity
  for (const [a, b, s, m] of [
    ["10", "4", 2, "HalfEven"],
    ["10", "0", 2, "HalfEven"],
    ["bad", "2", 2, "HalfEven"],
    ["10", "3", 101, "HalfEven"],
    ["10", "3", 2, "BadMode"],
  ]) {
    assert.deepEqual(fungi.decDiv(a, b, s, m), oracle.decDiv(a, b, s, m));
  }
  for (const [txt, mu] of [
    ["12.34", 2],
    ["12.345", 2],
    ["100", 0],
    ["bad", 2],
    ["1.00", -1],
  ]) {
    assert.deepEqual(fungi.admitMoneyAmount(txt, mu), oracle.admitMoneyAmount(txt, mu));
  }

  // Attestation & verifyWasm parity (including RD-0236 #11 certified-implies-signed)
  const dummyWasm = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
  const kp = oracle.generateRunnerKeypair();
  const signedCert = oracle.signWasm(dummyWasm, kp.privateKeyPem, "certified");
  const signedDev = oracle.signWasm(dummyWasm, kp.privateKeyPem, "dev");
  const unsignedCert = { sha256: oracle.wasmHash(dummyWasm), profile: "certified" };

  for (const att of [undefined, signedCert, signedDev, unsignedCert]) {
    for (const pol of [
      { requireSigned: false },
      { requireSigned: true, publicKeyPem: kp.publicKeyPem },
      { requireCertifiedProfile: true, publicKeyPem: kp.publicKeyPem },
      { requireSigned: true, requireCertifiedProfile: true, publicKeyPem: kp.publicKeyPem },
    ]) {
      assert.deepEqual(fungi.verifyWasm(dummyWasm, att, pol), oracle.verifyWasm(dummyWasm, att, pol));
    }
  }

  const wire = oracle.serializeAttestation(signedCert);
  assert.deepEqual(fungi.parseAttestation(wire), oracle.parseAttestation(wire));
  assert.equal(fungi.parseAttestation("not-json"), oracle.parseAttestation("not-json"));
});
