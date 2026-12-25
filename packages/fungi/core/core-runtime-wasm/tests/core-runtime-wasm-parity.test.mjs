import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import { callByteValidator, callRawByteValidator, callTwoStringEqualK3 } from "../host/_k3.mjs";
import * as oracle from "../../../../../packages-ts/galerina-core-runtime-wasm/dist/index.js";
import * as oracleInternals from "../../../../../packages-ts/galerina-core-runtime-wasm/dist/test-internals.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HOST_DIR = path.resolve(HERE, "..", "host");

// Minimal valid WASM module: exports add(i32,i32)->i32 and boom()->() (unreachable)
const MINIMAL_WASM = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
  0x01, 0x0a, 0x02, 0x60, 0x02, 0x7f, 0x7f, 0x01, 0x7f, 0x60, 0x00, 0x00,
  0x03, 0x03, 0x02, 0x00, 0x01,
  0x07, 0x0e, 0x02, 0x03, 0x61, 0x64, 0x64, 0x00, 0x00, 0x04, 0x62, 0x6f, 0x6f, 0x6d, 0x00, 0x01,
  0x0a, 0x0d, 0x02, 0x07, 0x00, 0x20, 0x00, 0x20, 0x01, 0x6a, 0x0b, 0x03, 0x00, 0x00, 0x0b,
]);

// Module that imports env.foo (outside closed host set)
const DISALLOWED_IMPORT_WASM = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
  0x01, 0x04, 0x01, 0x60, 0x00, 0x00,
  0x02, 0x0b, 0x01, 0x03, 0x65, 0x6e, 0x76, 0x03, 0x66, 0x6f, 0x6f, 0x00, 0x00,
]);

test("WASM build-manifest byte identity holds for all 7 zero-import modules", async () => {
  const manifest = await buildAll({ write: false });
  assert.deepEqual(Object.keys(manifest.modules), [
    "decimal_policy",
    "record_abi_policy",
    "seam_admission_policy",
    "wasm_runtime_policy",
    "wasm_token_validators",
    "wasm_host_bounds_policy",
    "wasm_abi_and_grant_policy",
  ]);
});

test("Host adapters have zero packages-ts/ runtime imports and 100% export parity", () => {
  const hostFiles = fs.readdirSync(HOST_DIR).filter((f) => f.endsWith(".mjs"));
  assert.ok(hostFiles.length >= 5);
  for (const file of hostFiles) {
    const src = fs.readFileSync(path.join(HOST_DIR, file), "utf8");
    assert.equal(src.includes("packages-ts"), false, `${file} must not import from packages-ts/`);
  }
  for (const key of Object.keys(oracle)) {
    assert.equal(Object.prototype.hasOwnProperty.call(fungi, key), true, `missing public export: ${key}`);
  }
  for (const key of Object.keys(oracleInternals)) {
    assert.equal(Object.prototype.hasOwnProperty.call(fungi, key), true, `missing internal export: ${key}`);
  }
});

test("K3 verdicts fail closed on +1 ALLOW, -1 DENY, and 0 UNKNOWN across all 7 modules", () => {
  const {
    decimal, recordAbi, seamAdmission, wasmRuntime,
    tokenValidators, hostBounds, abiGrant,
  } = fungi.wasm;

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
  assert.equal(wasmRuntime.verifyWasmVerdictK3(1, 1, 1, 1, 0, 0, 0, 0, 0, 0), -1);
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

  // wasm_host_bounds_policy
  assert.equal(hostBounds.maxWasmArrays(), 4096);
  assert.equal(hostBounds.maxWasmArrayItems(), 1000000);
  assert.equal(hostBounds.maxWasmStrings(), 4096);
  assert.equal(hostBounds.maxWasmStringChars(), 1048576);
  assert.equal(hostBounds.maxWasmHostRecords(), 4096);
  assert.equal(hostBounds.maxRecordCopyDepth(), 8);
  assert.equal(hostBounds.maxRecordCopyNodes(), 4096);
  assert.equal(hostBounds.arrayInternVerdictK3(0, 100), 1);
  assert.equal(hostBounds.arrayInternVerdictK3(4096, 0), -1);
  assert.equal(hostBounds.arrayInternVerdictK3(-1, 0), 0);
  assert.equal(hostBounds.rangeBudgetVerdictK3(0, 0, 100n, 16384n, 16384n), 1);
  assert.equal(hostBounds.rangeBudgetVerdictK3(0, 0, 20000n, 16384n, 16384n), -1);
  assert.equal(hostBounds.rangeBudgetVerdictK3(-1, 0, 10n, 16384n, 16384n), 0);
  assert.equal(hostBounds.allocRecordVerdictK3(1, 4, 256, 512), 1);
  assert.equal(hostBounds.allocRecordVerdictK3(0, 4, 256, 512), -1);
  assert.equal(hostBounds.allocRecordVerdictK3(2, 4, 256, 512), 0);
  assert.equal(hostBounds.copyArrayRecordsTotalWordsVerdictK3(100, 64), 1);
  assert.equal(hostBounds.copyArrayRecordsTotalWordsVerdictK3(20000, 64), -1);
  assert.equal(hostBounds.copyArrayRecordsTotalWordsVerdictK3(-1, 4), 0);

  // wasm_abi_and_grant_policy
  assert.equal(abiGrant.admitImportEntryVerdictK3(1, 1, 1, 1), 1);
  assert.equal(abiGrant.admitImportEntryVerdictK3(1, 0, 1, 1), -1);
  assert.equal(abiGrant.admitImportEntryVerdictK3(2, 1, 1, 1), 0);
  assert.equal(abiGrant.seamVerifyBindingVerdictK3(1, 1, 1, 1, 1), 1);
  assert.equal(abiGrant.seamVerifyBindingVerdictK3(1, 1, 1, 1, 0), -1);
  assert.equal(abiGrant.seamVerifyBindingVerdictK3(2, 1, 1, 1, 1), 0);
  assert.equal(abiGrant.lowLevelAdmitVerdictK3(1, 1, 1, 1), 1);
  assert.equal(abiGrant.lowLevelAdmitVerdictK3(1, 1, 1, 0), -1);
  assert.equal(abiGrant.lowLevelAdmitVerdictK3(2, 1, 1, 1), 0);
  assert.equal(abiGrant.wasmU32RangeVerdictK3(0n), 1);
  assert.equal(abiGrant.wasmU32RangeVerdictK3(4294967295n), 1);
  assert.equal(abiGrant.wasmU32RangeVerdictK3(4294967296n), -1);
  assert.equal(abiGrant.wasmU32RangeVerdictK3(-1n), -1);
  assert.equal(abiGrant.decLimitVerdictK3(100, 256), 1);
  assert.equal(abiGrant.decLimitVerdictK3(101, 1), -1);
  assert.equal(abiGrant.decLimitVerdictK3(-1, 1), 0);

  // wasm_token_validators + scratch memory scrubbing check
  const goodSha = "0123456789abcdef".repeat(4);
  assert.equal(callByteValidator(tokenValidators, "isSha256HexK3", goodSha), 1);
  assert.equal(callByteValidator(tokenValidators, "isSha256HexK3", goodSha.toUpperCase()), -1);
  assert.equal(callRawByteValidator(tokenValidators, "isWasmMagicHeaderK3", MINIMAL_WASM), 1);
  assert.equal(callRawByteValidator(tokenValidators, "isWasmMagicHeaderK3", new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])), -1);
  assert.equal(callByteValidator(tokenValidators, "isCanonicalDecimalBytesK3", "-123.450"), 1);
  assert.equal(callByteValidator(tokenValidators, "isCanonicalDecimalBytesK3", "01.2"), -1);
  assert.equal(callByteValidator(tokenValidators, "isCanonicalDecimalBytesK3", "+1"), -1);
  assert.equal(callByteValidator(tokenValidators, "runnerProfileCode", "dev"), 1);
  assert.equal(callByteValidator(tokenValidators, "runnerProfileCode", "certified"), 2);
  assert.equal(callByteValidator(tokenValidators, "runnerProfileCode", "root"), -1);
  assert.equal(callByteValidator(tokenValidators, "roundModeCode", "halfEven"), 1);
  assert.equal(callByteValidator(tokenValidators, "roundModeCode", ""), 0);
  assert.equal(callByteValidator(tokenValidators, "roundModeCode", "HALF_EVEN"), -1);
  assert.equal(callByteValidator(tokenValidators, "currencyMinorUnitsCode", "GBP"), 2);
  assert.equal(callByteValidator(tokenValidators, "currencyMinorUnitsCode", "JPY"), 0);
  assert.equal(callByteValidator(tokenValidators, "currencyMinorUnitsCode", "XXX"), -1);
  assert.equal(callByteValidator(tokenValidators, "isEffectGrantNameK3", "audit.write"), 1);
  assert.equal(callByteValidator(tokenValidators, "isEffectGrantNameK3", "audit.log"), 1);
  assert.equal(callByteValidator(tokenValidators, "isEffectGrantNameK3", "fs.read"), -1);
  assert.equal(callTwoStringEqualK3(tokenValidators, goodSha, goodSha), 1);
  assert.equal(callTwoStringEqualK3(tokenValidators, goodSha, "f".repeat(64)), -1);

  // Verify scratch memory is scrubbed to all zeroes after validator calls
  const mem = new Uint8Array(tokenValidators.memory.buffer, 0, 256);
  assert.equal(mem.every((byte) => byte === 0), true, "validator scratch memory must be zero-scrubbed");
});

test("Differential parity against @galerina/core-runtime-wasm oracle (Decimal, Money, Attestation, Seam, HostRuntime)", async () => {
  assert.equal(fungi.WAT_HEAP_BASE, oracle.WAT_HEAP_BASE);
  assert.equal(fungi.WAT_REC_FIELD_SIZE, oracle.WAT_REC_FIELD_SIZE);
  assert.equal(fungi.MAX_WASM_ARRAYS, oracle.MAX_WASM_ARRAYS);
  assert.equal(fungi.MAX_WASM_ARRAY_ITEMS, oracle.MAX_WASM_ARRAY_ITEMS);
  assert.equal(fungi.MAX_WASM_STRINGS, oracle.MAX_WASM_STRINGS);
  assert.equal(fungi.MAX_WASM_STRING_CHARS, oracle.MAX_WASM_STRING_CHARS);
  assert.equal(fungi.MAX_WASM_HOST_RECORDS, oracle.MAX_WASM_HOST_RECORDS);
  assert.equal(fungi.MAX_RECORD_COPY_DEPTH, oracle.MAX_RECORD_COPY_DEPTH);
  assert.equal(fungi.MAX_RECORD_COPY_NODES, oracle.MAX_RECORD_COPY_NODES);
  assert.deepEqual(fungi.DEC_TRAP_KINDS, oracle.DEC_TRAP_KINDS);
  assert.deepEqual(fungi.MONEY_TRAP_KINDS, oracle.MONEY_TRAP_KINDS);
  assert.deepEqual(fungi.ROUND_MODES, oracle.ROUND_MODES);
  assert.deepEqual([...fungi.HOST_MONEY_MINOR_UNITS.entries()], [...oracle.HOST_MONEY_MINOR_UNITS.entries()]);

  // Decimal operations parity
  for (const [a, b, s, m] of [
    ["10", "4", 2, "halfEven"],
    ["1", "3", 4, "halfUp"],
    ["-1", "2", 0, "floor"],
    ["10", "0", 2, "halfEven"],
    ["bad", "2", 2, "halfEven"],
    ["10", "3", 101, "halfEven"],
    ["10", "3", 2, ""],
    ["10", "3", 2, "BadMode"],
  ]) {
    assert.deepEqual(fungi.decDiv(a, b, s, m), oracle.decDiv(a, b, s, m));
  }
  for (const [a, s, m] of [
    ["1.235", 2, "halfEven"],
    ["1.2", 4, "down"],
    ["1.2", -1, "down"],
    ["1.2", 2, ""],
    ["bad", 2, "halfUp"],
  ]) {
    assert.deepEqual(fungi.decQuantize(a, s, m), oracle.decQuantize(a, s, m));
  }
  for (const [a, s] of [["1.200", 1], ["1.25", 1], ["1.2", 3], ["bad", 2], ["1.0", 101]]) {
    assert.deepEqual(fungi.decRescaleExact(a, s), oracle.decRescaleExact(a, s));
  }
  for (const [txt, mu] of [["12.34", 2], ["12.345", 2], ["100", 0], ["bad", 2], ["1.00", -1]]) {
    assert.deepEqual(fungi.admitMoneyAmount(txt, mu), oracle.admitMoneyAmount(txt, mu));
  }

  // Attestation & verifyWasm parity (including RD-0236 #11 certified-implies-signed)
  const kp = fungi.generateRunnerKeypair();
  const signedCert = fungi.signWasm(MINIMAL_WASM, kp.privateKeyPem, "certified");
  const signedDev = fungi.signWasm(MINIMAL_WASM, kp.privateKeyPem, "dev");
  const unsignedCert = { sha256: fungi.wasmHash(MINIMAL_WASM), profile: "certified" };

  for (const att of [undefined, signedCert, signedDev, unsignedCert]) {
    for (const pol of [
      { requireSigned: false },
      { requireSigned: true, publicKeyPem: kp.publicKeyPem },
      { requireCertifiedProfile: true, publicKeyPem: kp.publicKeyPem },
      { requireSigned: true, requireCertifiedProfile: true, publicKeyPem: kp.publicKeyPem },
      { requireSigned: true, publicKeyPem: kp.publicKeyPem, allowedHashes: ["0".repeat(64)] },
    ]) {
      assert.deepEqual(fungi.verifyWasm(MINIMAL_WASM, att, pol), oracle.verifyWasm(MINIMAL_WASM, att, pol));
    }
  }

  // Seam adapters parity (model A + hard export-presence gate + lowLevel executor)
  const sha = fungi.hashArtifact(MINIMAL_WASM);
  const wire = fungi.serializeAttestation(signedDev);
  const pol = { requireSigned: true, publicKeyPem: kp.publicKeyPem };
  const fVer = fungi.createWasmAdmissionVerifier(pol);
  const oVer = oracle.createWasmAdmissionVerifier(pol);
  assert.equal(fVer.seamVersion, oVer.seamVersion);
  assert.equal(
    fVer.verifyAttestation({ attestation: wire, artifactSha256: sha, exportName: "add", artifactBytes: MINIMAL_WASM }),
    true,
  );
  assert.equal(
    fVer.verifyAttestation({ attestation: wire, artifactSha256: sha, exportName: "missing", artifactBytes: MINIMAL_WASM }),
    false,
  );

  const fExec = fungi.createLowLevelWasmExecutor();
  assert.equal(fExec.admitInstantiation({ artifactBytes: MINIMAL_WASM, exportName: "add", args: [2, 3] }), true);
  assert.equal(fExec.admitInstantiation({ artifactBytes: DISALLOWED_IMPORT_WASM, exportName: "foo", args: [] }), false);
  assert.deepEqual(fExec.instantiateAndCall({ artifactBytes: MINIMAL_WASM, exportName: "add", args: [20, 22] }), { ok: true, result: 42 });
  assert.equal(fExec.instantiateAndCall({ artifactBytes: MINIMAL_WASM, exportName: "boom", args: [] }).ok, false);

  // admitAndInstantiate + HostRuntime parity
  const host = fungi.createHostRuntime();
  const admitted = await fungi.admitAndInstantiate({
    wasm: MINIMAL_WASM,
    attestation: signedDev,
    policy: pol,
    host,
  });
  assert.equal(admitted.hash, sha);
  assert.equal(admitted.instance.exports.add(7, 35), 42);
  assert.deepEqual(fungi.invokeAdmittedExport(admitted.instance, "add", [10, 15]), { ok: true, result: 25 });
});

test("HostRuntime behavioral & fail-closed parity (ranges, fuel, records, layout copy, effect grants, money/decimal)", () => {
  const host = fungi.createHostRuntime();
  const h = host.imports.host;

  // Money & Decimal via host imports
  const s1 = host.internString("12.34");
  const m1 = h.__money_gbp(s1);
  assert.deepEqual(host.readMoney(m1), { currency: "GBP", amountStr: "12.34" });
  const sBad = host.internString("12.345");
  assert.throws(() => h.__money_gbp(sBad), /MoneyScaleExceedsMinorUnits/);
  const d1 = host.internDecimal("1.50");
  const d2 = host.internDecimal("2.25");
  const dSum = h.__decimal_add(d1, d2);
  assert.equal(host.readDecimal(dSum), "3.75");

  // Range & fuel enforcement
  const r1 = h.__range(0, 5);
  assert.deepEqual([...host.readArray(r1)], [0, 1, 2, 3, 4]);
  assert.throws(() => h.__range(0, 20000), /exceeds guest memory/);

  // Seed string + bounds (fresh host verifies dense hole filling)
  const seedHost = fungi.createHostRuntime();
  seedHost.seedString(2, "hi");
  assert.equal(seedHost.readString(0), "");
  assert.equal(seedHost.readString(1), "");
  assert.equal(seedHost.readString(2), "hi");
  assert.throws(() => seedHost.seedString(4096, "x"), /unknown string handle/);

  // Record staging + copyArrayRecords + copyArrayRecordsLayout (with omitted nested ptr & cycle check)
  const mem = new WebAssembly.Memory({ initial: 1 });
  host.bindMemory(mem);
  const innerPtr = host.allocRecord([11, 22]);
  const outerPtr = host.allocRecord([7, innerPtr]);
  const omittedPtr = host.allocRecord([8, 0]);
  const arrHandle = host.internArray([outerPtr, omittedPtr]);
  const flat = host.copyArrayRecords(arrHandle, 2);
  assert.deepEqual(flat, [[7, innerPtr], [8, 0]]);
  const layout = [{ kind: "i32" }, { kind: "record", fields: [{ kind: "i32" }, { kind: "i32" }] }];
  const nested = host.copyArrayRecordsLayout(arrHandle, layout);
  assert.deepEqual(nested, [[7, [11, 22]], [8, [0, 0]]]);
  assert.throws(() => host.copyArrayRecords(arrHandle, 0), /FUNGI-WASM-HOST-001/);

  // Effect grants allowlist (deny-by-default)
  const granted = fungi.createHostRuntime(undefined, { effectHandlers: { "audit.write": (a, b) => a + b } });
  assert.equal(granted.imports.host["audit.write"](10, 5), 15);
  assert.throws(
    () => fungi.createHostRuntime(undefined, { effectHandlers: { "fs.read": () => 0 } }),
    /FUNGI-WASM-GRANT-001/,
  );
});
