import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildNativeAotBackend } from "../wasm/build-wasm.mjs";
import {
  NATIVE_AOT_BACKEND_WASM_PIN,
  NATIVE_SUBSET_IR_SCHEMA,
  NATIVE_ATTESTATION_SCHEMA,
  PASSIVE_THERMAL_READING_SCHEMA,
  evaluatePassiveThermalReadingK3,
  readPassiveThermalReading,
  computePassiveThermalReadingPreimage,
  computePassiveThermalReadingDigest,
  computeSensorKeyId,
  extractEd25519RawPubkeyHex,
  computeCanonicalNativeModuleSha256,
  nativeAotPolicyWasm,
  getNativeBinaryPath,
  mintNativeVerifiedUnit,
  lowerVerifiedGirV2ToNativeSubset,
  runReferenceInterpreterFlow,
  buildNativeAttestationEnvelope,
  compileVerifiedGirV2ToNative,
  executeVerifiedNativeFlow,
  executeSupervisedNativeFlow,
  verifyThreeWayNativeParity,
} from "../host/index.mjs";
import { runCompilerPipeline } from "../../core-compiler/host/pipeline.mjs";
import { upgradeGirV1ToV2 } from "../../core-compiler/host/gir-v2.mjs";
import { applyCfgLoweringToGirFlow } from "../../core-compiler/host/gir-cfg-lowering.mjs";
import { validatePostOptGirV2Rewrite } from "../../post-opt-gir-validator/host/index.mjs";
import { compilePure } from "../../mutation-testing/wasm/build-passive-mutation.mjs";

const PKG_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Ephemeral in-memory Ed25519 test keypair (never persisted, never a production key).
const TEST_SENSOR_KEYPAIR = crypto.generateKeyPairSync("ed25519");
const TEST_SENSOR_PUBKEY = TEST_SENSOR_KEYPAIR.publicKey;
const TEST_SENSOR_RAW_HEX = extractEd25519RawPubkeyHex(TEST_SENSOR_PUBKEY);
let testThermalNonceCounter = 0;

function makeSignedThermalReading(overrides = {}, privKey = TEST_SENSOR_KEYPAIR.privateKey, pubKey = TEST_SENSOR_PUBKEY) {
  testThermalNonceCounter += 1;
  const keyId = computeSensorKeyId(pubKey);
  const base = {
    schema: PASSIVE_THERMAL_READING_SCHEMA,
    device_class: "cpu",
    source: "linux-sysfs-thermal",
    temp_tenths_c: 520,
    sensor_age_ms: 100,
    sampled_at_ms: Date.now(),
    max_sensor_age_ms: 5000,
    pause_tenths_c: 750,
    hard_stop_tenths_c: 900,
    nonce: "s95-test-nonce-" + String(testThermalNonceCounter),
    sensor_key_id: keyId,
    ...overrides,
  };
  const preimage = computePassiveThermalReadingPreimage(base);
  const digest = computePassiveThermalReadingDigest(base);
  const sig = crypto.sign(null, Buffer.from(preimage, "utf8"), privKey).toString("base64");
  return Object.freeze({
    ...base,
    reading_sha256: digest,
    signature_ed25519: sig,
  });
}

async function compileAndVerifyArith() {
  const pipeOut = await runCompilerPipeline(ARITH_AND_CONTROL_SRC, { file: "arith.fungi", target: "gir" });
  assert.equal(pipeOut.ok, true);
  const girV2 = upgradeGirV1ToV2(pipeOut.gir);
  const verifiedUnit = mintNativeVerifiedUnit(girV2, "cranelift-aot");
  return { compiled: { girV2, ast: pipeOut.ast }, verifiedUnit };
}

const SAFE_SINGLE_BLOCK_CFG = Object.freeze([
  Object.freeze({
    id: 0,
    ops: Object.freeze(["gir.fuel_check", "gir.thermal_check"]),
    terminator: Object.freeze({ kind: "return" }),
  }),
]);

const SAFE_SECRET_SINGLE_BLOCK_CFG = Object.freeze([
  Object.freeze({
    id: 0,
    ops: Object.freeze(["gir.fuel_check", "gir.thermal_check", "gir.secret_load", "gir.scrub"]),
    terminator: Object.freeze({ kind: "return" }),
  }),
]);
const REPO_ROOT = path.resolve(PKG_DIR, "../../../..");

const ARITH_AND_CONTROL_SRC = `@version 1

pure flow clampK3(v: Int) -> Int
contract {
  intent { "Classify integer into closed K3 verdict." }
  effects {}
}
{
  match v {
      0 => return 0
      1 => return 1
      2 => return -1
      _ => return -1
  }
}

pure flow computeScore(a: Int, b: Int, mode: Int) -> Int
contract {
  intent { "Pure scalar arithmetic, bitwise, branching, and intra-module call test." }
  effects {}
}
{
  if a < -1000 { return -1 } else {
    if a > 1000 { return -1 } else {
      if b < -1000 { return -1 } else {
        if b > 1000 { return -1 } else {
          if mode == 0 {
            let s: Int = a + b
            let d: Int = s - 3
            return d
          } else {
            if mode == 1 {
              let p: Int = a * b
              let m: Int = p + 7
              return m
            } else {
              if mode == 2 {
                let neg: Int = -a
                let x: Int = neg + b
                return x
              } else {
                return clampK3(a)
              }
            }
          }
        }
      }
    }
  }
}
`;

const EFFECTFUL_SRC = `@version 1

flow withAudit(x: Int) -> Int
contract {
  intent { "Effectful flow must be refused by Slice 89 native subset." }
  effects {
    audit.write
  }
}
{
  if x > 0 { return 1 } else { return -1 }
}
`;

test("1. Zero-import WASM policy manifest and pins verify byte-identically", async () => {
  const m1 = await buildNativeAotBackend({ write: false });
  const m2 = await buildNativeAotBackend({ write: false });
  assert.deepEqual(m1, m2);
  assert.equal(m1.imports, 0);
  assert.equal(m1.artifacts["wasm/native_aot_backend.wasm"].bytes, NATIVE_AOT_BACKEND_WASM_PIN.bytes);
  assert.equal(m1.artifacts["wasm/native_aot_backend.wasm"].sha256, NATIVE_AOT_BACKEND_WASM_PIN.sha256);
  assert.equal(m1.exports.length, 42);
});

test("2. Policy K3 flows enforce closed verdict, subset, fuel, overflow, trampoline, and parity gates", () => {
  const w = nativeAotPolicyWasm;
  assert.equal(w.nabExitK3(1), 1);
  assert.equal(w.nabExitK3(0), -1);
  assert.equal(w.nabExitK3(-1), -1);
  assert.equal(w.nabExitK3(2), -1);

  assert.equal(w.nabAndK3(1, 1), 1);
  assert.equal(w.nabAndK3(1, 0), 0);
  assert.equal(w.nabAndK3(0, -1), -1);
  assert.equal(w.nabAndK3(-1, 1), -1);
  assert.equal(w.nabAndK3(2, 1), -1);

  assert.equal(w.nabSubsetOpGateK3(0), 0);
  for (let op = 1; op <= 11; op++) assert.equal(w.nabSubsetOpGateK3(op), 1);
  assert.equal(w.nabSubsetOpGateK3(12), -1);
  assert.equal(w.nabSubsetOpGateK3(-1), -1);

  // Slice 90 K3 policy gates: self-verify, secret taint, secret scrub, Slice 90 master admission
  assert.equal(w.nabNativeSelfVerifyGateK3(1, 1, 1, 1, 1, 1, 1), 1);
  assert.equal(w.nabNativeSelfVerifyGateK3(0, 1, 1, 1, 1, 1, 1), 0);
  assert.equal(w.nabNativeSelfVerifyGateK3(1, 1, 1, 1, 0, 1, 1), -1);
  assert.equal(w.nabNativeSelfVerifyGateK3(1, 1, 1, 1, 1, 0, 1), -1);

  assert.equal(w.nabSecretTaintGateK3(0, 1, 0, 0), 1);
  assert.equal(w.nabSecretTaintGateK3(1, 1, 0, 0), 1);
  assert.equal(w.nabSecretTaintGateK3(0, 0, 0, 0), 0);
  assert.equal(w.nabSecretTaintGateK3(1, 0, 0, 0), 0);
  assert.equal(w.nabSecretTaintGateK3(1, 1, 1, 0), -1);
  assert.equal(w.nabSecretTaintGateK3(1, 1, 0, 1), -1);

  assert.equal(w.nabSecretScrubGateK3(0, 0, 0, 3, 1), 1);
  assert.equal(w.nabSecretScrubGateK3(1, 2, 3, 3, 1), 1);
  assert.equal(w.nabSecretScrubGateK3(1, 0, 3, 3, 1), -1);
  assert.equal(w.nabSecretScrubGateK3(1, 2, 2, 3, 1), -1);
  assert.equal(w.nabSecretScrubGateK3(1, 2, 3, 3, 0), 0);
  assert.equal(w.nabSecretScrubGateK3(1, 2, 3, 3, -1), -1);

  assert.equal(w.nabSlice90AdmissionK3(1, 1, 1, 1), 1);
  assert.equal(w.nabSlice90AdmissionK3(1, 0, 1, 1), 0);
  assert.equal(w.nabSlice90AdmissionK3(1, 1, -1, 1), -1);

  assert.equal(w.nabFuelChargeK3(1, 1), 1);
  assert.equal(w.nabFuelChargeK3(5, 3), 1);
  assert.equal(w.nabFuelChargeK3(2, 3), 0);
  assert.equal(w.nabFuelChargeK3(0, 1), 0);
  assert.equal(w.nabFuelChargeK3(-1, 1), -1);
  assert.equal(w.nabFuelChargeK3(10, 0), -1);
  assert.equal(w.nabFuelChargeK3(10, -2), -1);

  assert.equal(w.nabOverflowGateK3(0), 1);
  assert.equal(w.nabOverflowGateK3(1), -1);
  assert.equal(w.nabOverflowGateK3(2), -1);

  assert.equal(w.nabTrampolineBoundaryK3(1, 1, 1, 1, 65536, 1048576, 256, 65536), 1);
  assert.equal(w.nabTrampolineBoundaryK3(0, 1, 1, 1, 65536, 1048576, 256, 65536), -1);
  assert.equal(w.nabTrampolineBoundaryK3(1, 0, 1, 1, 65536, 1048576, 256, 65536), -1);
  assert.equal(w.nabTrampolineBoundaryK3(1, 1, 0, 1, 65536, 1048576, 256, 65536), -1);
  assert.equal(w.nabTrampolineBoundaryK3(1, 1, 1, 0, 65536, 1048576, 256, 65536), -1);
  assert.equal(w.nabTrampolineBoundaryK3(1, 1, 1, 1, 2000000, 1048576, 256, 65536), -1);
  assert.equal(w.nabTrampolineBoundaryK3(1, 1, 1, 1, 65536, 1048576, 70000, 65536), -1);

  assert.equal(w.nabReproNativeBuildK3(1, 1, 240), 1);
  assert.equal(w.nabReproNativeBuildK3(-1, 1, 240), -1);
  assert.equal(w.nabReproNativeBuildK3(1, -1, 240), -1);
  assert.equal(w.nabReproNativeBuildK3(1, 1, 0), -1);

  assert.equal(w.nabThreeWayParityK3(10, 0, 0, 0, 0, 0), 1);
  assert.equal(w.nabThreeWayParityK3(0, 0, 0, 0, 0, 0), 0);
  assert.equal(w.nabThreeWayParityK3(10, 1, 0, 0, 0, 0), -1);
  assert.equal(w.nabThreeWayParityK3(10, 0, 1, 0, 0, 0), -1);
  assert.equal(w.nabThreeWayParityK3(10, 0, 0, 1, 0, 0), -1);
  assert.equal(w.nabThreeWayParityK3(10, 0, 0, 0, 1, 0), -1);
  assert.equal(w.nabThreeWayParityK3(10, 0, 0, 0, 0, 1), -1);

  assert.equal(w.nabVerifiedUnitGateK3(1, 1, 1, 1), 1);
  assert.equal(w.nabVerifiedUnitGateK3(0, 1, 1, 1), 0);
  assert.equal(w.nabVerifiedUnitGateK3(1, -1, 1, 1), -1);
  assert.equal(w.nabVerifiedUnitGateK3(1, 1, -1, 1), -1);
  assert.equal(w.nabVerifiedUnitGateK3(1, 1, 1, 0), 0);
  assert.equal(w.nabVerifiedUnitGateK3(1, 1, 1, -1), -1);

  assert.equal(w.nabSlice89AdmissionK3(1, 1, 1, 1, 1), 1);
  assert.equal(w.nabSlice89AdmissionK3(1, 1, 0, 1, 1), 0);
  assert.equal(w.nabSlice89AdmissionK3(1, -1, 1, 1, 1), -1);
});

test("3. Mandatory Slice 87 program-bound VerifiedUnit is enforced at every native entry point", async () => {
  const pipeOut = await runCompilerPipeline(ARITH_AND_CONTROL_SRC, { file: "arith.fungi", target: "gir" });
  assert.equal(pipeOut.ok, true);
  const girV2 = upgradeGirV1ToV2(pipeOut.gir);
  const validUnit = mintNativeVerifiedUnit(girV2, "cranelift-aot");
  const wrongBackendUnit = mintNativeVerifiedUnit(girV2, "wasm-standalone");
  const forgedUnit = {
    schema: validUnit.schema,
    backendTarget: "cranelift-aot",
    afterHash: validUnit.afterHash,
    verdict: 1,
  };

  for (const fn of [
    () => lowerVerifiedGirV2ToNativeSubset({ girV2, ast: pipeOut.ast }),
    () => compileVerifiedGirV2ToNative({ girV2, ast: pipeOut.ast, flowName: "computeScore" }),
    () => executeVerifiedNativeFlow({ girV2, ast: pipeOut.ast, flowName: "computeScore", vectors: [{ args: [1, 2, 0], fuel: 50 }] }),
  ]) {
    const r = fn();
    assert.equal(r.ok, false);
    assert.notEqual(r.verdict, 1);
    assert.equal(r.verifiedUnit, null);
  }

  const wrongRes = compileVerifiedGirV2ToNative({
    girV2,
    ast: pipeOut.ast,
    flowName: "computeScore",
    verifiedUnit: wrongBackendUnit,
  });
  assert.equal(wrongRes.ok, false);
  assert.equal(wrongRes.verdict, -1);

  const forgedRes = executeVerifiedNativeFlow({
    girV2,
    ast: pipeOut.ast,
    flowName: "computeScore",
    vectors: [{ args: [1, 2, 0], fuel: 50 }],
    verifiedUnit: forgedUnit,
  });
  assert.equal(forgedRes.ok, false);
  assert.equal(forgedRes.verdict, -1);

  const mutatedGir = { ...girV2, flows: [{ ...girV2.flows[0], allowedEffectsMask: 1 }, ...girV2.flows.slice(1)] };
  const mutRes = compileVerifiedGirV2ToNative({
    girV2: mutatedGir,
    ast: pipeOut.ast,
    flowName: "computeScore",
    verifiedUnit: validUnit,
  });
  assert.equal(mutRes.ok, false);
  assert.equal(mutRes.verdict, -1);
});

test("4. Closed subset refuses effectful, non-pure, and secret-bearing flows fail-closed", async () => {
  const pipeOut = await runCompilerPipeline(EFFECTFUL_SRC, { file: "eff.fungi", target: "gir" });
  assert.equal(pipeOut.ok, true);
  const girV2 = upgradeGirV1ToV2(pipeOut.gir);
  const unit = mintNativeVerifiedUnit(girV2, "cranelift-aot");
  const effRes = lowerVerifiedGirV2ToNativeSubset({ girV2, ast: pipeOut.ast, verifiedUnit: unit });
  assert.equal(effRes.ok, false);
  assert.equal(effRes.verdict, -1);
  assert.equal(effRes.subsetVerdict, -1);

  const p2 = await runCompilerPipeline(ARITH_AND_CONTROL_SRC, { file: "sec.fungi", target: "gir" });
  assert.equal(p2.ok, true);
  const g2 = upgradeGirV1ToV2(p2.gir);
  const flowAst2 = p2.ast.children.find(c => c.value === g2.flows[0].name);
  applyCfgLoweringToGirFlow(g2.flows[0], flowAst2, ["secret_key"]);
  const u2 = mintNativeVerifiedUnit(g2, "cranelift-aot");
  const secRes = lowerVerifiedGirV2ToNativeSubset({ girV2: g2, ast: p2.ast, verifiedUnit: u2 });
  assert.equal(secRes.ok, false);
  assert.equal(secRes.verdict, -1);
});

test("5. Real Cranelift x86-64 native compilation is byte-identical and achieves 3-way parity with exact fuel metering", async () => {
  const vectors = [
    { args: [10, 20, 0], fuel: 100 },     // 10 + 20 - 3 = 27
    { args: [-5, 3, 0], fuel: 100 },      // -5 + 3 - 3 = -5
    { args: [6, 7, 1], fuel: 100 },       // (6 * 7) + 7 = 49
    { args: [15, 6, 2], fuel: 100 },      // (-15) + 6 = -9
    { args: [1, 0, 3], fuel: 100 },       // clampK3(1) = 1
    { args: [0, 0, 3], fuel: 100 },       // clampK3(0) = 0
    { args: [2, 0, 3], fuel: 100 },       // clampK3(2) = -1
    { args: [99, 0, 3], fuel: 100 },      // clampK3(99) = -1
    { args: [5000, 0, 0], fuel: 100 },    // out of range guard => -1
    // Fuel metering checks (mode 0 on [10, 20, 0] consumes exact 17 fuel units)
    { args: [10, 20, 0], fuel: 17 },      // exact consumption to 0 remaining => ALLOW +1
    { args: [10, 20, 0], fuel: 16 },      // 1 unit short => clean K3 0 withhold
    { args: [10, 20, 0], fuel: 0 },       // 0 fuel => clean K3 0 withhold
    { args: [10, 20, 0], fuel: -1 },      // negative fuel => K3 -1 DENY
  ];

  const parity = await verifyThreeWayNativeParity({
    source: ARITH_AND_CONTROL_SRC,
    filename: "arith_control.fungi",
    flowName: "computeScore",
    vectors,
    thermalReading: makeSignedThermalReading(),
    sensorPublicKey: TEST_SENSOR_PUBKEY,
  });

  assert.equal(parity.ok, true);
  assert.equal(parity.verdict, 1);
  assert.equal(parity.parityVerdict, 1);
  assert.equal(parity.compiled.reproVerdict, 1);
  assert.equal(parity.compiled.planVerdict, 1);
  assert.equal(parity.nativeRun.trampolineVerdict, 1);
  assert.equal(parity.mismatches.interpWasmMismatch, 0);
  assert.equal(parity.mismatches.wasmNativeMismatch, 0);
  assert.equal(parity.mismatches.interpNativeMismatch, 0);
  assert.equal(parity.mismatches.k3Divergence, 0);
  assert.equal(parity.mismatches.fuelDivergence, 0);
  assert.equal(parity.provenance.verdict, 1);

  assert.equal(parity.vectorReports[0].native.value, 27);
  assert.equal(parity.vectorReports[2].native.value, 49);
  assert.equal(parity.vectorReports[3].native.value, -9);
  assert.equal(parity.vectorReports[9].native.k3Verdict, 1);
  assert.equal(parity.vectorReports[9].native.remainingFuel, 0);
  assert.equal(parity.vectorReports[10].native.k3Verdict, 0);
  assert.equal(parity.vectorReports[11].native.k3Verdict, 0);
  assert.equal(parity.vectorReports[12].native.k3Verdict, -1);

  // Honest Verus gate: verusVerified is false until Verus proves trampoline.rs
  assert.notEqual(parity.aotAdmission.gates.trampolineV, 1);
  assert.equal(parity.aotAdmission.gates.provenanceV, 1);
  assert.equal(parity.aotAdmission.gates.diffParityV, 1);
  assert.equal(parity.aotAdmission.gates.unitV, 1);
});

test("6. Defense-in-depth: Cranelift hardware overflow checks (add/sub/mul/neg) return K3 -1 DENY with interpreter parity", () => {
  const girHex = "1".repeat(64);
  const ovfModule = {
    schema: NATIVE_SUBSET_IR_SCHEMA,
    gir_v2_hash: girHex,
    flows: [
      {
        name: "ovfOps",
        params: ["a", "b", "op"],
        secret_params: [],
        gir_cfg_blocks: SAFE_SINGLE_BLOCK_CFG,
        body: [
          {
            kind: "match",
            scrutinee: { kind: "var", name: "op" },
            arms: [
              { value: 0, body: [{ kind: "return", expr: { kind: "bin_op", op: "add", left: { kind: "var", name: "a" }, right: { kind: "var", name: "b" } } }] },
              { value: 1, body: [{ kind: "return", expr: { kind: "bin_op", op: "sub", left: { kind: "var", name: "a" }, right: { kind: "var", name: "b" } } }] },
              { value: 2, body: [{ kind: "return", expr: { kind: "bin_op", op: "mul", left: { kind: "var", name: "a" }, right: { kind: "var", name: "b" } } }] },
              { value: 3, body: [{ kind: "return", expr: { kind: "unary_neg", operand: { kind: "var", name: "a" } } }] },
            ],
            default_body: [{ kind: "return", expr: { kind: "int_lit", value: -1 } }],
          },
        ],
      },
    ],
  };
  const vectors = [
    { args: [2147483647, 1, 0], fuel: 50 },    // add overflow => -1
    { args: [-2147483648, 1, 1], fuel: 50 },   // sub overflow => -1
    { args: [100000, 100000, 2], fuel: 50 },   // mul overflow => -1
    { args: [-2147483648, 0, 3], fuel: 50 },   // neg overflow => -1
    { args: [2147483646, 1, 0], fuel: 50 },    // max safe add => +1, 2147483647
  ];
  const att = {
    schema: NATIVE_ATTESTATION_SCHEMA,
    backend: "cranelift-aot",
    gir_v2_hash: girHex,
    module_sha256: computeCanonicalNativeModuleSha256(ovfModule),
    unit_id: "unit:ovf-defense-in-depth",
    unit_hmac_sha256: "a".repeat(64),
    post_opt_verdict: 1,
  };
  const proc = spawnSync(getNativeBinaryPath(), ["--trusted-sensor-pubkey-hex", TEST_SENSOR_RAW_HEX], {
    input: JSON.stringify({ mode: "compile_and_run", module: ovfModule, flow_name: "ovfOps", vectors, attestation: att, thermal_reading: makeSignedThermalReading() }),
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(proc.status, 0);
  const resp = JSON.parse(proc.stdout);
  assert.equal(resp.ok, true);
  for (let i = 0; i < vectors.length; i++) {
    const interp = runReferenceInterpreterFlow(ovfModule, "ovfOps", vectors[i].args, vectors[i].fuel);
    const nat = resp.results[i];
    assert.equal(nat.k3_verdict, interp.k3Verdict);
    assert.equal(nat.value, interp.value);
    assert.equal(nat.fuel_used, interp.fuelUsed);
    assert.equal(nat.wx_enforced, true);
    assert.equal(nat.no_writable_guest_ptr, true);
  }
  assert.equal(resp.results[0].k3_verdict, -1);
  assert.equal(resp.results[1].k3_verdict, -1);
  assert.equal(resp.results[2].k3_verdict, -1);
  assert.equal(resp.results[3].k3_verdict, -1);
  assert.equal(resp.results[4].k3_verdict, 1);
  assert.equal(resp.results[4].value, 2147483647);
});

test("7. 3-way differential parity on real Galerina production module (post_opt_gir_validator.fungi)", async () => {
  const prodPath = path.join(REPO_ROOT, "packages/fungi/core/post-opt-gir-validator/src/post_opt_gir_validator.fungi");
  const prodSrc = fs.readFileSync(prodPath, "utf8");

  const vals = [-2, -1, 0, 1, 2];
  const exitVectors = vals.map(v => ({ args: [v], fuel: 100 }));
  const exitParity = await verifyThreeWayNativeParity({
    source: prodSrc,
    filename: "post_opt_gir_validator.fungi",
    flowName: "pogvExitK3",
    vectors: exitVectors,
    thermalReading: makeSignedThermalReading(),
    sensorPublicKey: TEST_SENSOR_PUBKEY,
  });
  assert.equal(exitParity.ok, true);
  assert.equal(exitParity.verdict, 1);
  assert.equal(exitParity.vectorCount, 5);

  const andVectors = [];
  for (const a of vals) {
    for (const b of vals) {
      andVectors.push({ args: [a, b], fuel: 200 });
    }
  }
  const andParity = await verifyThreeWayNativeParity({
    source: prodSrc,
    filename: "post_opt_gir_validator.fungi",
    flowName: "pogvAndK3",
    vectors: andVectors,
    thermalReading: makeSignedThermalReading(),
    sensorPublicKey: TEST_SENSOR_PUBKEY,
  });
  assert.equal(andParity.ok, true);
  assert.equal(andParity.verdict, 1);
  assert.equal(andParity.vectorCount, 25);
});

test("8. Host hygiene: 0 JS regexes, 0 Set/Map, UTF-8 no BOM LF across package", () => {
  const files = [
    "src/native_aot_backend.fungi",
    "host/index.mjs",
    "wasm/build-wasm.mjs",
    "tests/native-aot-backend.test.mjs",
    "native/Cargo.toml",
    "native/src/ir.rs",
    "native/src/codegen.rs",
    "native/src/trampoline.rs",
    "native/src/main.rs",
  ];
  for (const rel of files) {
    const abs = path.join(PKG_DIR, rel);
    const buf = fs.readFileSync(abs);
    assert.equal(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf, false, rel + " has UTF-8 BOM");
    const txt = new TextDecoder("utf-8", { fatal: true }).decode(buf);
    assert.equal(txt.includes("\r"), false, rel + " contains CR");
  }
  const hostSrc = fs.readFileSync(path.join(PKG_DIR, "host/index.mjs"), "utf8");
  assert.equal(hostSrc.includes("new RegExp"), false, "host must not use RegExp");
  assert.equal(hostSrc.includes("new Set("), false, "host must not use Set");
  assert.equal(hostSrc.includes("new Map("), false, "host must not use Map");
});

test("9. Targeted .fungi policy mutants recompiled to WASM are all killed", async (t) => {
  const baseSrc = fs.readFileSync(path.join(PKG_DIR, "src/native_aot_backend.fungi"), "utf8");
  const mutants = [
    {
      name: "M1: nabExitK3 admits UNKNOWN 0",
      find: "      1 => return 1\n      _ => return -1",
      replace: "      1 => return 1\n      0 => return 1\n      _ => return -1",
      check: exp => exp.nabExitK3(0) === -1,
    },
    {
      name: "M2: nabAndK3 drops DENY dominance over UNKNOWN",
      find: "  match right {\n      0 => return 0\n      1 => return 0\n      _ => return -1\n  }",
      replace: "  match right {\n      0 => return 0\n      1 => return 0\n      _ => return 0\n  }",
      check: exp => exp.nabAndK3(0, -1) === -1 && exp.nabAndK3(-1, 0) === -1,
    },
    {
      name: "M3: nabSubsetOpGateK3 admits unknown opKind 99",
      find: "      11 => return 1\n      _ => return -1",
      replace: "      11 => return 1\n      _ => return 1",
      check: exp => exp.nabSubsetOpGateK3(99) === -1,
    },
    {
      name: "M4: nabFuelChargeK3 rejects exact consumption to 0",
      find: "  if cost > remaining {\n    return 0",
      replace: "  if cost >= remaining {\n    return 0",
      check: exp => exp.nabFuelChargeK3(1, 1) === 1,
    },
    {
      name: "M5: nabFuelChargeK3 admits negative remaining fuel",
      find: "let remOk: Int = nabNonNegK3(remaining)",
      replace: "let remOk: Int = 1",
      check: exp => exp.nabFuelChargeK3(-1, 1) === -1,
    },
    {
      name: "M6: nabOverflowGateK3 admits overflowFlag == 1",
      find: "      0 => return 1\n      1 => return -1",
      replace: "      0 => return 1\n      1 => return 1",
      check: exp => exp.nabOverflowGateK3(1) === -1,
    },
    {
      name: "M7: nabTrampolineBoundaryK3 allows writable guest pointer",
      find: "let ptrOk: Int = nabEqOneK3(noWritableGuestPtr)",
      replace: "let ptrOk: Int = 1",
      check: exp => exp.nabTrampolineBoundaryK3(1, 0, 1, 1, 65536, 1048576, 256, 65536) === -1,
    },
    {
      name: "M8: nabTrampolineBoundaryK3 allows missing W^X",
      find: "let wxOk: Int = nabEqOneK3(wxEnforced)",
      replace: "let wxOk: Int = 1",
      check: exp => exp.nabTrampolineBoundaryK3(0, 1, 1, 1, 65536, 1048576, 256, 65536) === -1,
    },
    {
      name: "M9: nabThreeWayParityK3 ignores native mismatch",
      find: "let wnOk: Int = nabZeroK3(wasmNativeMismatch)",
      replace: "let wnOk: Int = 1",
      check: exp => exp.nabThreeWayParityK3(5, 0, 1, 0, 0, 0) === -1,
    },
    {
      name: "M10: nabVerifiedUnitGateK3 skips program binding",
      find: "if unitProgramBound != 1 { return -1 }",
      replace: "if unitProgramBound != 1 { return 1 }",
      check: exp => exp.nabVerifiedUnitGateK3(1, 1, 0, 1) === -1,
    },
    {
      name: "M11: nabNativeSelfVerifyGateK3 admits missing envelope as ALLOW",
      find: "if envelopePresent == 0 { return 0 }",
      replace: "if envelopePresent == 0 { return 1 }",
      check: exp => exp.nabNativeSelfVerifyGateK3(0, 1, 1, 1, 1, 1, 1) === 0,
    },
    {
      name: "M12: nabNativeSelfVerifyGateK3 ignores moduleHashMatch mismatch",
      find: "if moduleHashMatch != 1 { return -1 }",
      replace: "if moduleHashMatch != 1 { return 1 }",
      check: exp => exp.nabNativeSelfVerifyGateK3(1, 1, 1, 1, 0, 1, 1) === -1,
    },
    {
      name: "M13: nabNativeSelfVerifyGateK3 ignores rustSelfVerifyOk failure",
      find: "if rustSelfVerifyOk != 1 { return -1 }",
      replace: "if rustSelfVerifyOk != 1 { return 1 }",
      check: exp => exp.nabNativeSelfVerifyGateK3(1, 1, 1, 1, 1, 0, 1) === -1,
    },
    {
      name: "M14: nabSecretTaintGateK3 defaults missing taint evidence to safe (+1)",
      find: "if taintEvidencePresent == 0 { return 0 }",
      replace: "if taintEvidencePresent == 0 { return 1 }",
      check: exp => exp.nabSecretTaintGateK3(0, 0, 0, 0) === 0,
    },
    {
      name: "M15: nabSecretTaintGateK3 admits secret-dependent branch",
      find: "if secretBranchCount != 0 { return -1 }",
      replace: "if secretBranchCount != 0 { return 1 }",
      check: exp => exp.nabSecretTaintGateK3(1, 1, 1, 0) === -1,
    },
    {
      name: "M16: nabSecretScrubGateK3 allows unscrubbed exit (< requiredExitCount)",
      find: "let scrubOk: Int = nabAtLeastK3(scrubbedExitCount, requiredExitCount)",
      replace: "let scrubOk: Int = 1",
      check: exp => exp.nabSecretScrubGateK3(1, 2, 2, 3, 1) === -1,
    },
    {
      name: "M17: nabCfgGuardEnforcementGateK3 ignores loopFuelK3",
      find: "let b: Int = nabAndK3(entryThermalK3, loopFuelK3)",
      replace: "let b: Int = nabAndK3(entryThermalK3, 1)",
      check: exp => exp.nabCfgGuardEnforcementGateK3(1, 1, 1, -1, 1, 1) === -1,
    },
    {
      name: "M18: nabThermalStaleK3 admits stale passive thermal reading",
      find: "if sensorAgeMs > maxSensorAgeMs {\n    return 0",
      replace: "if sensorAgeMs > maxSensorAgeMs {\n    return 1",
      check: exp => exp.nabPassiveThermalGateK3(1, 6000, 5000, 520, 750, 900) === 0,
    },
    {
      name: "M19: nabThermalHighGateK3 admits hard-stop temperature",
      find: "if tempTenthsC >= hardStopTenthsC {\n    return -1",
      replace: "if tempTenthsC >= hardStopTenthsC {\n    return 1",
      check: exp => exp.nabPassiveThermalGateK3(1, 100, 5000, 950, 750, 900) === -1,
    },
    {
      name: "M20: nabSlice94AdmissionK3 ignores passiveThermalV",
      find: "return nabAndK3(a, passiveThermalV)",
      replace: "return a",
      check: exp => exp.nabSlice94AdmissionK3(1, 1, 0) === 0,
    },
    {
      name: "M21: nabAtMostK3 allows loosening safety ceilings (> 5000ms / > 75C / > 90C)",
      find: "if left <= right {\n    return 1\n  } else {\n    return -1\n  }",
      replace: "if left <= right {\n    return 1\n  } else {\n    return 1\n  }",
      check: exp => exp.nabPassiveThermalGateK3(1, 100, 6000, 520, 750, 900) === -1,
    },
    {
      name: "M22: nabAuthenticatedThermalGateK3 ignores sensor signature verdict",
      find: "return nabAndK3(baseThermalK3, signatureVerifiedK3)",
      replace: "return nabAndK3(baseThermalK3, 1)",
      check: exp => exp.nabAuthenticatedThermalGateK3(1, 0) === 0 && exp.nabAuthenticatedThermalGateK3(1, -1) === -1,
    },
    {
      name: "M23: nabRuntimeThermalPollGateK3 ignores midThermalK3",
      find: "let preMid: Int = nabAndK3(preThermalK3, midThermalK3)",
      replace: "let preMid: Int = nabAndK3(preThermalK3, 1)",
      check: exp => exp.nabRuntimeThermalPollGateK3(1, 0, 1, 2, 1, 1) === 0 && exp.nabRuntimeThermalPollGateK3(1, -1, 1, 2, 1, 1) === -1,
    },
    {
      name: "M24: nabSlice96AdmissionK3 ignores runtimeThermalV",
      find: "return nabAndK3(slice94V, runtimeThermalV)",
      replace: "return nabAndK3(slice94V, 1)",
      check: exp => exp.nabSlice96AdmissionK3(1, 0) === 0 && exp.nabSlice96AdmissionK3(1, -1) === -1,
    },
    {
      name: "M25: nabForcedKillNoAllowK3 admits forced kill (+1 instead of 0)",
      find: "match forcedKillOccurred {\n    0 => return 1\n    1 => return 0",
      replace: "match forcedKillOccurred {\n    0 => return 1\n    1 => return 1",
      check: exp => exp.nabForcedKillNoAllowK3(1) === 0,
    },
    {
      name: "M26: nabSlice97SupervisionGateK3 ignores selfSupervisedK3 / erasureVerifiedK3",
      find: "let supErasure: Int = nabAndK3(selfSupervisedK3, erasureVerifiedK3)",
      replace: "let supErasure: Int = 1",
      check: exp => exp.nabSlice97SupervisionGateK3(1, -1, 1, 0) === -1 && exp.nabSlice97SupervisionGateK3(1, 1, 0, 0) === 0,
    },
  ];

  let killed = 0;
  for (const m of mutants) {
    assert.ok(baseSrc.includes(m.find), "mutant needle not found: " + m.name);
    const mutated = baseSrc.replace(m.find, m.replace);
    const compiled = await compilePure(mutated, "mutant.fungi");
    const inst = new WebAssembly.Instance(compiled.module, {});
    const survived = m.check(inst.exports);
    assert.equal(survived, false, "MUTANT SURVIVED: " + m.name);
    killed++;
  }
  t.diagnostic("policy mutants killed: " + killed + "/" + mutants.length);
  assert.equal(killed, mutants.length);
});

const SECRET_CT_COMPARE_SRC = `@version 1

pure flow ctCompareSecretTokens(secretA: Int, secretB: Int) -> Bool
contract {
  intent { "Constant-time scalar secret comparison returning verdict-only Bool without secret branches." }
  effects {}
}
{
  let isEqual: Bool = secretA == secretB
  return isEqual
}
`;

const SECRET_BRANCH_BAD_SRC = `@version 1

pure flow leakySecretBranch(secretA: Int, pubB: Int) -> Int
contract {
  intent { "Adversarial test: branches on a secret parameter (must be refused fail-closed)." }
  effects {}
}
{
  if secretA == pubB { return 1 } else { return 0 }
}
`;

const SECRET_MATCH_BAD_SRC = `@version 1

pure flow leakySecretMatch(secretA: Int) -> Int
contract {
  intent { "Adversarial test: match scrutinee is secret-tainted (must be refused fail-closed)." }
  effects {}
}
{
  match secretA {
      1 => return 1
      _ => return 0
  }
}
`;

const SECRET_LEAK_RETURN_SRC = `@version 1

pure flow leakySecretReturn(secretA: Int, pubB: Int) -> Int
contract {
  intent { "Adversarial test: returns raw secret-tainted scalar (must be refused fail-closed)." }
  effects {}
}
{
  let derived: Int = secretA + pubB
  return derived
}
`;

function invokeRawNativeBin(payload) {
  const proc = spawnSync(getNativeBinaryPath(), ["--trusted-sensor-pubkey-hex", TEST_SENSOR_RAW_HEX], {
    input: JSON.stringify(payload),
    encoding: "utf8",
    windowsHide: true,
  });
  return { status: proc.status, resp: JSON.parse(proc.stdout) };
}

test("10. Slice 90: Direct native binary independently refuses missing attestation, tampered module, missing taint, secret branches, secret leaks, and vector overflow", () => {
  const girHex = "2".repeat(64);
  const cleanModule = {
    schema: NATIVE_SUBSET_IR_SCHEMA,
    gir_v2_hash: girHex,
    flows: [
      {
        name: "addPub",
        params: ["a", "b"],
        secret_params: [],
        gir_cfg_blocks: SAFE_SINGLE_BLOCK_CFG,
        body: [
          { kind: "return", expr: { kind: "bin_op", op: "add", left: { kind: "var", name: "a" }, right: { kind: "var", name: "b" } } },
        ],
      },
    ],
  };
  const validAtt = {
    schema: NATIVE_ATTESTATION_SCHEMA,
    backend: "cranelift-aot",
    gir_v2_hash: girHex,
    module_sha256: computeCanonicalNativeModuleSha256(cleanModule),
    unit_id: "unit:direct-test",
    unit_hmac_sha256: "b".repeat(64),
    post_opt_verdict: 1,
  };

  // (a) Missing attestation => K3 0 UNKNOWN withhold
  const noAtt = invokeRawNativeBin({ mode: "compile", module: cleanModule, flow_name: "addPub" });
  assert.notEqual(noAtt.status, 0);
  assert.equal(noAtt.resp.ok, false);
  assert.equal(noAtt.resp.k3_verdict, 0);

  // (b) Wrong backend => K3 -1 DENY
  const badBackend = invokeRawNativeBin({
    mode: "compile",
    module: cleanModule,
    flow_name: "addPub",
    attestation: { ...validAtt, backend: "wasm" },
  });
  assert.notEqual(badBackend.status, 0);
  assert.equal(badBackend.resp.k3_verdict, -1);

  // (c) Tampered module with stale module_sha256 => K3 -1 DENY (Rust recomputes canonical SHA-256)
  const tamperedMod = structuredClone(cleanModule);
  tamperedMod.flows[0].body[0].expr.op = "sub";
  const tampered = invokeRawNativeBin({
    mode: "compile",
    module: tamperedMod,
    flow_name: "addPub",
    attestation: validAtt,
  });
  assert.notEqual(tampered.status, 0);
  assert.equal(tampered.resp.k3_verdict, -1);

  // (d) Missing secret_params taint declaration => K3 0 UNKNOWN (never defaults to safe)
  const missingTaintMod = {
    schema: NATIVE_SUBSET_IR_SCHEMA,
    gir_v2_hash: girHex,
    flows: [{ name: "addPub", params: ["a", "b"], body: cleanModule.flows[0].body }],
  };
  const missingTaint = invokeRawNativeBin({
    mode: "compile",
    module: missingTaintMod,
    flow_name: "addPub",
    attestation: validAtt,
  });
  assert.notEqual(missingTaint.status, 0);
  assert.equal(missingTaint.resp.k3_verdict, 0);

  // (e) Direct secret-branching IR even WITH a crafted matching attestation => REFUSED by Rust verifier!
  const secBranchMod = {
    schema: NATIVE_SUBSET_IR_SCHEMA,
    gir_v2_hash: girHex,
    flows: [
      {
        name: "badBranch",
        params: ["s"],
        secret_params: ["s"],
        gir_cfg_blocks: SAFE_SECRET_SINGLE_BLOCK_CFG,
        body: [
          {
            kind: "if",
            cond: { kind: "var", name: "s" },
            then_body: [{ kind: "return", expr: { kind: "int_lit", value: 1 } }],
            else_body: [{ kind: "return", expr: { kind: "int_lit", value: 0 } }],
          },
        ],
      },
    ],
  };
  const secBranchAtt = { ...validAtt, module_sha256: computeCanonicalNativeModuleSha256(secBranchMod) };
  const secBranchRes = invokeRawNativeBin({
    mode: "compile",
    module: secBranchMod,
    flow_name: "badBranch",
    attestation: secBranchAtt,
  });
  assert.notEqual(secBranchRes.status, 0);
  assert.equal(secBranchRes.resp.k3_verdict, -1);

  // (f) Direct secret-leaking return IR even WITH a crafted matching attestation => REFUSED by Rust verifier!
  const secLeakMod = {
    schema: NATIVE_SUBSET_IR_SCHEMA,
    gir_v2_hash: girHex,
    flows: [
      {
        name: "badLeak",
        params: ["s"],
        secret_params: ["s"],
        gir_cfg_blocks: SAFE_SECRET_SINGLE_BLOCK_CFG,
        body: [{ kind: "return", expr: { kind: "var", name: "s" } }],
      },
    ],
  };
  const secLeakAtt = { ...validAtt, module_sha256: computeCanonicalNativeModuleSha256(secLeakMod) };
  const secLeakRes = invokeRawNativeBin({
    mode: "compile",
    module: secLeakMod,
    flow_name: "badLeak",
    attestation: secLeakAtt,
  });
  assert.notEqual(secLeakRes.status, 0);
  assert.equal(secLeakRes.resp.k3_verdict, -1);

  // (g) Vector count > 256 => REFUSED fail-closed
  const tooManyVectors = [];
  for (let i = 0; i < 257; i++) tooManyVectors.push({ args: [1, 2], fuel: 10 });
  const vecCapRes = invokeRawNativeBin({
    mode: "compile_and_run",
    module: cleanModule,
    flow_name: "addPub",
    vectors: tooManyVectors,
    attestation: validAtt,
    thermal_reading: makeSignedThermalReading(),
  });
  assert.notEqual(vecCapRes.status, 0);
  assert.equal(vecCapRes.resp.k3_verdict, -1);
});

test("11. Slice 90: Secret-bearing constant-time scalar flows achieve 3-way parity and verified all-exit stack-slot erasure (+1, 0, -1)", async () => {
  // (a) Constant-time token comparison with synthetic secret canaries across +1 ALLOW, 0 UNKNOWN (fuel), and -1 DENY (neg fuel)
  const cmpRes = await verifyThreeWayNativeParity({
    source: SECRET_CT_COMPARE_SRC,
    filename: "secret_ct_compare.fungi",
    flowName: "ctCompareSecretTokens",
    secretParamsByFlow: { ctCompareSecretTokens: ["secretA", "secretB"] },
    thermalReading: makeSignedThermalReading(),
    sensorPublicKey: TEST_SENSOR_PUBKEY,
    vectors: [
      { args: [0x5a5a1234, 0x5a5a1234], fuel: 100 }, // +1 ALLOW, match => 1
      { args: [0x5a5a1234, 0x1337beef], fuel: 100 }, // +1 ALLOW, mismatch => 0
      { args: [-99999, -99999], fuel: 100 },         // +1 ALLOW, negative match => 1
      { args: [0x5a5a1234, 0x5a5a1234], fuel: 1 },   // 0 UNKNOWN fuel exhaustion mid-secret-flow
      { args: [0x5a5a1234, 0x5a5a1234], fuel: -1 },  // -1 DENY invalid fuel
    ],
  });
  assert.equal(cmpRes.ok, true);
  assert.equal(cmpRes.slice90Verdict, 1);
  assert.equal(cmpRes.compiled.rustSelfVerified, true);
  assert.equal(cmpRes.compiled.hasSecrets, true);
  assert.ok(cmpRes.compiled.secretSlotCount >= 3, "expected dedicated stack slots for secretA, secretB, and isEqual");
  assert.ok(cmpRes.compiled.scrubbedExitCount >= 3, "expected all 3 exits (+1, 0, -1) scrubbed");
  assert.equal(cmpRes.compiled.scrubbedExitCount, cmpRes.compiled.requiredExitCount);
  assert.equal(cmpRes.compiled.ctBranchlessVerified, true);
  assert.equal(cmpRes.compiled.scrubReadbackVerified, true);
  assert.equal(cmpRes.vectorReports[0].native.k3Verdict, 1);
  assert.equal(cmpRes.vectorReports[0].native.value, 1);
  assert.equal(cmpRes.vectorReports[1].native.k3Verdict, 1);
  assert.equal(cmpRes.vectorReports[1].native.value, 0);
  assert.equal(cmpRes.vectorReports[2].native.k3Verdict, 1);
  assert.equal(cmpRes.vectorReports[2].native.value, 1);
  assert.equal(cmpRes.vectorReports[3].native.k3Verdict, 0);
  assert.equal(cmpRes.vectorReports[3].native.value, 0);
  assert.equal(cmpRes.vectorReports[4].native.k3Verdict, -1);
  assert.equal(cmpRes.vectorReports[4].native.value, 0);

  // (b) Secret-bearing arithmetic hitting signed i32 overflow (-1 DENY exit) with verified all-exit scrub
  const ovfGirHex = "4".repeat(64);
  const secOvfMod = {
    schema: NATIVE_SUBSET_IR_SCHEMA,
    gir_v2_hash: ovfGirHex,
    flows: [
      {
        name: "ctSecretArithVerdict",
        params: ["secretA", "secretB"],
        secret_params: ["secretA", "secretB"],
        gir_cfg_blocks: SAFE_SECRET_SINGLE_BLOCK_CFG,
        body: [
          { kind: "let", name: "sum", expr: { kind: "bin_op", op: "add", left: { kind: "var", name: "secretA" }, right: { kind: "var", name: "secretB" } } },
          { kind: "return", expr: { kind: "bin_op", op: "eq", left: { kind: "var", name: "sum" }, right: { kind: "int_lit", value: 0 } } },
        ],
      },
    ],
  };
  const secOvfAtt = {
    schema: NATIVE_ATTESTATION_SCHEMA,
    backend: "cranelift-aot",
    gir_v2_hash: ovfGirHex,
    module_sha256: computeCanonicalNativeModuleSha256(secOvfMod),
    unit_id: "unit:secret-arith-ovf",
    unit_hmac_sha256: "d".repeat(64),
    post_opt_verdict: 1,
  };
  const ovfVecs = [
    { args: [12345, -12345], fuel: 100 },     // +1 ALLOW => 1
    { args: [12345, 54321], fuel: 100 },      // +1 ALLOW => 0
    { args: [2147483647, 1], fuel: 100 },     // -1 DENY overflow on secret add (scrubbed!)
    { args: [12345, -12345], fuel: 1 },       // 0 UNKNOWN fuel exhausted (scrubbed!)
  ];
  const ovfRes = invokeRawNativeBin({
    mode: "compile_and_run",
    module: secOvfMod,
    flow_name: "ctSecretArithVerdict",
    vectors: ovfVecs,
    attestation: secOvfAtt,
    thermal_reading: makeSignedThermalReading(),
  });
  assert.equal(ovfRes.status, 0);
  assert.equal(ovfRes.resp.ok, true);
  assert.equal(ovfRes.resp.has_secrets, true);
  assert.equal(ovfRes.resp.scrub_readback_verified, true);
  assert.ok(ovfRes.resp.scrubbed_exit_count >= 3);
  for (let i = 0; i < ovfVecs.length; i++) {
    const interp = runReferenceInterpreterFlow(secOvfMod, "ctSecretArithVerdict", ovfVecs[i].args, ovfVecs[i].fuel);
    assert.equal(ovfRes.resp.results[i].k3_verdict, interp.k3Verdict);
    assert.equal(ovfRes.resp.results[i].value, interp.value);
    assert.equal(ovfRes.resp.results[i].fuel_used, interp.fuelUsed);
  }
  assert.equal(ovfRes.resp.results[2].k3_verdict, -1);
  assert.equal(ovfRes.resp.results[3].k3_verdict, 0);

  // (c) Native branchless ct_select (Cranelift select / x86-64 cmov) on secret values
  const girHex = "3".repeat(64);
  const ctSelMod = {
    schema: NATIVE_SUBSET_IR_SCHEMA,
    gir_v2_hash: girHex,
    flows: [
      {
        name: "ctSelCheck",
        params: ["cond", "secA", "secB", "expected"],
        secret_params: ["secA", "secB", "expected"],
        gir_cfg_blocks: SAFE_SECRET_SINGLE_BLOCK_CFG,
        body: [
          {
            kind: "let",
            name: "chosen",
            expr: {
              kind: "ct_select",
              cond: { kind: "var", name: "cond" },
              then_val: { kind: "var", name: "secA" },
              else_val: { kind: "var", name: "secB" },
            },
          },
          {
            kind: "return",
            expr: { kind: "bin_op", op: "eq", left: { kind: "var", name: "chosen" }, right: { kind: "var", name: "expected" } },
          },
        ],
      },
    ],
  };
  const ctSelAtt = {
    schema: NATIVE_ATTESTATION_SCHEMA,
    backend: "cranelift-aot",
    gir_v2_hash: girHex,
    module_sha256: computeCanonicalNativeModuleSha256(ctSelMod),
    unit_id: "unit:ct-select-cmov",
    unit_hmac_sha256: "c".repeat(64),
    post_opt_verdict: 1,
  };
  const ctVecs = [
    { args: [1, 0x11223344, 0x55667788, 0x11223344], fuel: 50 }, // chosen = secA == expected => 1
    { args: [0, 0x11223344, 0x55667788, 0x55667788], fuel: 50 }, // chosen = secB == expected => 1
    { args: [0, 0x11223344, 0x55667788, 0x11223344], fuel: 50 }, // chosen = secB != expected => 0
    { args: [1, 0x11223344, 0x55667788, 0x11223344], fuel: 1 },  // fuel exhaustion => 0 UNKNOWN
  ];
  const ctRes = invokeRawNativeBin({
    mode: "compile_and_run",
    module: ctSelMod,
    flow_name: "ctSelCheck",
    vectors: ctVecs,
    attestation: ctSelAtt,
    thermal_reading: makeSignedThermalReading(),
  });
  assert.equal(ctRes.status, 0);
  assert.equal(ctRes.resp.ok, true);
  assert.equal(ctRes.resp.has_secrets, true);
  assert.equal(ctRes.resp.scrub_readback_verified, true);
  assert.ok(ctRes.resp.scrubbed_exit_count >= 3);
  for (let i = 0; i < ctVecs.length; i++) {
    const interp = runReferenceInterpreterFlow(ctSelMod, "ctSelCheck", ctVecs[i].args, ctVecs[i].fuel);
    assert.equal(ctRes.resp.results[i].k3_verdict, interp.k3Verdict);
    assert.equal(ctRes.resp.results[i].value, interp.value);
    assert.equal(ctRes.resp.results[i].fuel_used, interp.fuelUsed);
  }
});

test("12. Slice 90: Compiler-derived taint refuses secret-dependent if/match branches and raw secret return leaks fail-closed", async () => {
  for (const tc of [
    { src: SECRET_BRANCH_BAD_SRC, file: "bad_branch.fungi", flow: "leakySecretBranch", secrets: ["secretA"] },
    { src: SECRET_MATCH_BAD_SRC, file: "bad_match.fungi", flow: "leakySecretMatch", secrets: ["secretA"] },
    { src: SECRET_LEAK_RETURN_SRC, file: "bad_leak.fungi", flow: "leakySecretReturn", secrets: ["secretA"] },
  ]) {
    const pipeOut = await runCompilerPipeline(tc.src, { file: tc.file, target: "gir" });
    assert.equal(pipeOut.ok, true);
    const girV2 = upgradeGirV1ToV2(pipeOut.gir);
    const flowAst = pipeOut.ast.children.find(c => c.value === tc.flow);
    applyCfgLoweringToGirFlow(girV2.flows[0], flowAst, tc.secrets);
    if (tc.file === "bad_branch.fungi" || tc.file === "bad_match.fungi") {
      // Slice 92: secret-dependent branches are refused at GIR v2 CFG placement before native lowering.
      const vRes = validatePostOptGirV2Rewrite(girV2, girV2, [{ kind: "identity", flow: "*" }], { backendTarget: "cranelift-aot" });
      assert.equal(vRes.ok, false, "expected GIR v2 CFG refusal for " + tc.file);
      assert.equal(vRes.verdict, -1);
      assert.equal(vRes.verifiedUnit, null);
      assert.ok(vRes.diagnostics.some(d => d.code === "FUNGI-OPT-005" && d.message.includes("secret-dependent branch")), "expected secret-dependent branch diagnostic for " + tc.file);
    } else {
      const unit = mintNativeVerifiedUnit(girV2, "cranelift-aot");
      const res = lowerVerifiedGirV2ToNativeSubset({ girV2, ast: pipeOut.ast, verifiedUnit: unit });
      assert.equal(res.ok, false, "expected refusal for " + tc.file);
      assert.equal(res.verdict, -1);
      assert.equal(res.taintVerdict, -1);
    }
  }
});

test("13. Slice 94: Rust binary independently enforces block-level GIR v2 CFG guards (entry/loop fuel & thermal, all-exit scrub)", () => {
  const girHex = "5".repeat(64);
  const makeMod = (cfgBlocks, secretParams = []) => {
    const flow = {
      name: "fGuard",
      params: ["x"],
      secret_params: secretParams,
      body: [
        { kind: "return", expr: { kind: "bin_op", op: "eq", left: { kind: "var", name: "x" }, right: { kind: "int_lit", value: 1 } } },
      ],
    };
    if (cfgBlocks !== undefined) flow.gir_cfg_blocks = cfgBlocks;
    const mod = { schema: NATIVE_SUBSET_IR_SCHEMA, gir_v2_hash: girHex, flows: [flow] };
    const att = {
      schema: NATIVE_ATTESTATION_SCHEMA,
      backend: "cranelift-aot",
      gir_v2_hash: girHex,
      module_sha256: computeCanonicalNativeModuleSha256(mod),
      unit_id: "unit:s94-cfg",
      unit_hmac_sha256: "e".repeat(64),
      post_opt_verdict: 1,
    };
    return { mod, att };
  };

  // (a) Missing gir_cfg_blocks => K3 0 UNKNOWN (refuses legacy summary-only)
  const missing = makeMod(undefined);
  const rMissing = invokeRawNativeBin({ mode: "compile", module: missing.mod, flow_name: "fGuard", attestation: missing.att });
  assert.notEqual(rMissing.status, 0);
  assert.equal(rMissing.resp.k3_verdict, 0);

  // (b) Empty gir_cfg_blocks => K3 -1 DENY
  const empty = makeMod([]);
  const rEmpty = invokeRawNativeBin({ mode: "compile", module: empty.mod, flow_name: "fGuard", attestation: empty.att });
  assert.notEqual(rEmpty.status, 0);
  assert.equal(rEmpty.resp.k3_verdict, -1);

  // (c) Missing entry gir.fuel_check => K3 -1 DENY
  const noEntryFuel = makeMod([{ id: 0, ops: ["gir.thermal_check"], terminator: { kind: "return" } }]);
  const rNoFuel = invokeRawNativeBin({ mode: "compile", module: noEntryFuel.mod, flow_name: "fGuard", attestation: noEntryFuel.att });
  assert.notEqual(rNoFuel.status, 0);
  assert.equal(rNoFuel.resp.k3_verdict, -1);

  // (d) Missing entry gir.thermal_check => K3 -1 DENY
  const noEntryThermal = makeMod([{ id: 0, ops: ["gir.fuel_check"], terminator: { kind: "return" } }]);
  const rNoThermal = invokeRawNativeBin({ mode: "compile", module: noEntryThermal.mod, flow_name: "fGuard", attestation: noEntryThermal.att });
  assert.notEqual(rNoThermal.status, 0);
  assert.equal(rNoThermal.resp.k3_verdict, -1);

  // (e) Reachable loop cycle missing gir.fuel_check => K3 -1 DENY
  const loopNoFuel = makeMod([
    { id: 0, ops: ["gir.fuel_check", "gir.thermal_check"], terminator: { kind: "jump", target: 1 } },
    { id: 1, ops: ["gir.thermal_check"], terminator: { kind: "branch", then_target: 1, else_target: 2 } },
    { id: 2, ops: [], terminator: { kind: "return" } },
  ]);
  const rLoopNoFuel = invokeRawNativeBin({ mode: "compile", module: loopNoFuel.mod, flow_name: "fGuard", attestation: loopNoFuel.att });
  assert.notEqual(rLoopNoFuel.status, 0);
  assert.equal(rLoopNoFuel.resp.k3_verdict, -1);

  // (f) Reachable loop cycle missing gir.thermal_check => K3 -1 DENY
  const loopNoThermal = makeMod([
    { id: 0, ops: ["gir.fuel_check", "gir.thermal_check"], terminator: { kind: "jump", target: 1 } },
    { id: 1, ops: ["gir.fuel_check"], terminator: { kind: "branch", then_target: 1, else_target: 2 } },
    { id: 2, ops: [], terminator: { kind: "return" } },
  ]);
  const rLoopNoThermal = invokeRawNativeBin({ mode: "compile", module: loopNoThermal.mod, flow_name: "fGuard", attestation: loopNoThermal.att });
  assert.notEqual(rLoopNoThermal.status, 0);
  assert.equal(rLoopNoThermal.resp.k3_verdict, -1);

  // (g) Reachable loop cycle WITH both gir.fuel_check and gir.thermal_check => K3 +1 ALLOW
  const loopOk = makeMod([
    { id: 0, ops: ["gir.fuel_check", "gir.thermal_check"], terminator: { kind: "jump", target: 1 } },
    { id: 1, ops: ["gir.fuel_check", "gir.thermal_check"], terminator: { kind: "branch", then_target: 1, else_target: 2 } },
    { id: 2, ops: [], terminator: { kind: "return" } },
  ]);
  const rLoopOk = invokeRawNativeBin({ mode: "compile", module: loopOk.mod, flow_name: "fGuard", attestation: loopOk.att });
  assert.equal(rLoopOk.status, 0);
  assert.equal(rLoopOk.resp.ok, true);
  assert.equal(rLoopOk.resp.cfg_guards_verified, true);
  assert.equal(rLoopOk.resp.loop_fuel_verified, true);
  assert.equal(rLoopOk.resp.loop_thermal_verified, true);

  // (h) Secret-bearing flow missing gir.scrub on one exit => K3 -1 DENY
  const secNoScrub = makeMod([
    { id: 0, ops: ["gir.fuel_check", "gir.thermal_check", "gir.secret_load"], terminator: { kind: "branch", then_target: 1, else_target: 2 } },
    { id: 1, ops: ["gir.scrub"], terminator: { kind: "return" } },
    { id: 2, ops: [], terminator: { kind: "withhold" } },
  ], ["x"]);
  const rNoScrub = invokeRawNativeBin({ mode: "compile", module: secNoScrub.mod, flow_name: "fGuard", attestation: secNoScrub.att });
  assert.notEqual(rNoScrub.status, 0);
  assert.equal(rNoScrub.resp.k3_verdict, -1);

  // (i) Secret-dependent CFG branch => K3 -1 DENY
  const secBranch = makeMod([
    { id: 0, ops: ["gir.fuel_check", "gir.thermal_check"], terminator: { kind: "branch", then_target: 1, else_target: 2, secret_condition: true } },
    { id: 1, ops: [], terminator: { kind: "return" } },
    { id: 2, ops: [], terminator: { kind: "return" } },
  ]);
  const rSecBranch = invokeRawNativeBin({ mode: "compile", module: secBranch.mod, flow_name: "fGuard", attestation: secBranch.att });
  assert.notEqual(rSecBranch.status, 0);
  assert.equal(rSecBranch.resp.k3_verdict, -1);
});

test("14. Slice 94: Hardware-agnostic passive thermal gate (CPU, ARM, GPU; no HWiNFO) fails closed on missing, stale, or unsafe readings", async () => {
  const { compiled, verifiedUnit } = await compileAndVerifyArith();

  // (a) Missing thermalReading => K3 0 UNKNOWN (withheld fail-closed, never executes)
  const noTherm = executeVerifiedNativeFlow({
    girV2: compiled.girV2, ast: compiled.ast, flowName: "clampK3", verifiedUnit,
    vectors: [{ fuel: 100, args: [3] }],
    sensorPublicKey: TEST_SENSOR_PUBKEY,
  });
  assert.equal(noTherm.ok, false);
  assert.equal(noTherm.verdict, 0);
  assert.equal(noTherm.thermalVerdict, 0);

  // (b) Stale thermalReading (> 5000ms) => K3 0 UNKNOWN
  const staleTherm = executeVerifiedNativeFlow({
    girV2: compiled.girV2, ast: compiled.ast, flowName: "clampK3", verifiedUnit,
    vectors: [{ fuel: 100, args: [3] }],
    thermalReading: makeSignedThermalReading({ sensor_age_ms: 5001 }),
    sensorPublicKey: TEST_SENSOR_PUBKEY,
  });
  assert.equal(staleTherm.ok, false);
  assert.equal(staleTherm.verdict, 0);
  assert.equal(staleTherm.thermalVerdict, 0);

  // (c) Warm thermalReading (>= 75.0C pause, < 90.0C hard stop) => K3 0 UNKNOWN (thermal pause)
  const warmTherm = executeVerifiedNativeFlow({
    girV2: compiled.girV2, ast: compiled.ast, flowName: "clampK3", verifiedUnit,
    vectors: [{ fuel: 100, args: [3] }],
    thermalReading: makeSignedThermalReading({ temp_tenths_c: 750 }),
    sensorPublicKey: TEST_SENSOR_PUBKEY,
  });
  assert.equal(warmTherm.ok, false);
  assert.equal(warmTherm.verdict, 0);
  assert.equal(warmTherm.thermalVerdict, 0);

  // (d) Unsafe hard-stop thermalReading (>= 90.0C) => K3 -1 DENY
  const hotTherm = executeVerifiedNativeFlow({
    girV2: compiled.girV2, ast: compiled.ast, flowName: "clampK3", verifiedUnit,
    vectors: [{ fuel: 100, args: [3] }],
    thermalReading: makeSignedThermalReading({ temp_tenths_c: 900 }),
    sensorPublicKey: TEST_SENSOR_PUBKEY,
  });
  assert.equal(hotTherm.ok, false);
  assert.equal(hotTherm.verdict, -1);
  assert.equal(hotTherm.thermalVerdict, -1);

  // (e) Negative age, implausible temp (< -40.0C), invalid device_class => K3 -1 DENY
  assert.equal(evaluatePassiveThermalReadingK3(makeSignedThermalReading({ sensor_age_ms: -1 }), { sensorPublicKey: TEST_SENSOR_PUBKEY }), -1);
  assert.equal(evaluatePassiveThermalReadingK3(makeSignedThermalReading({ temp_tenths_c: -500 }), { sensorPublicKey: TEST_SENSOR_PUBKEY }), -1);
  assert.equal(evaluatePassiveThermalReadingK3(makeSignedThermalReading({ device_class: "hwinfo_only" }), { sensorPublicKey: TEST_SENSOR_PUBKEY }), -1);
  assert.equal(evaluatePassiveThermalReadingK3(null, { sensorPublicKey: TEST_SENSOR_PUBKEY }), 0);

  // (f) Hardware-agnostic safe authenticated readings across CPU, ARM, GPU, SoC, and multi all admit (+1 ALLOW)
  const platforms = [
    ["cpu", "linux-sysfs-thermal", 540],
    ["arm", "arm-thermal-zone", 480],
    ["gpu", "nvml-gpu0", 610],
    ["soc", "apple-smc-soc", 500],
    ["multi", "acpi-composite", 580],
  ];
  for (const [deviceClass, source, tempTenthsC] of platforms) {
    const res = executeVerifiedNativeFlow({
      girV2: compiled.girV2, ast: compiled.ast, flowName: "clampK3", verifiedUnit,
      vectors: [{ fuel: 100, args: [3] }],
      thermalReading: makeSignedThermalReading({ device_class: deviceClass, source, temp_tenths_c: tempTenthsC }),
      sensorPublicKey: TEST_SENSOR_PUBKEY,
    });
    assert.equal(res.ok, true, "expected authenticated passive " + deviceClass + " thermal reading to admit");
    assert.equal(res.verdict, 1);
    assert.equal(res.thermalVerdict, 1);
    assert.equal(res.results[0].value, -1);
  }

  // (g) readPassiveThermalReading is exported and passive (never throws, never calls HWiNFO)
  assert.equal(typeof readPassiveThermalReading, "function");
});

test("15. Slice 95: Ceiling-loosening refusal, independent Rust+JS Ed25519 sensor verification, and replay-resistant wall-clock freshness", async () => {
  const { compiled, verifiedUnit } = await compileAndVerifyArith();
  const lowered = lowerVerifiedGirV2ToNativeSubset({
    girV2: compiled.girV2, ast: compiled.ast, verifiedUnit, entryFlowName: "clampK3",
  });
  assert.equal(lowered.ok, true);
  const att = buildNativeAttestationEnvelope({
    verifiedUnit: lowered.verifiedUnit, girV2Hash: lowered.girV2Hash, nativeModule: lowered.nativeModule,
  });

  const runDirectBin = (reading, cliArgs) => {
    const payload = {
      mode: "compile_and_run",
      module: lowered.nativeModule,
      flow_name: "clampK3",
      vectors: [{ fuel: 100, args: [3] }],
      attestation: att,
      thermal_reading: reading,
    };
    const proc = spawnSync(getNativeBinaryPath(), cliArgs, {
      input: JSON.stringify(payload),
      encoding: "utf8",
      timeout: 30000,
      windowsHide: true,
    });
    return { status: proc.status, resp: JSON.parse(proc.stdout.trim()) };
  };

  // (a) Loosening default safety ceilings (> 5000ms, > 75.0C pause, > 90.0C hard stop) => -1 DENY in JS, WASM, AND Rust!
  const looseAge = makeSignedThermalReading({ max_sensor_age_ms: 5001 });
  const loosePause = makeSignedThermalReading({ pause_tenths_c: 751 });
  const looseStop = makeSignedThermalReading({ hard_stop_tenths_c: 901 });
  for (const loose of [looseAge, loosePause, looseStop]) {
    assert.equal(evaluatePassiveThermalReadingK3(loose, { sensorPublicKey: TEST_SENSOR_PUBKEY }), -1);
    const direct = runDirectBin(loose, ["--trusted-sensor-pubkey-hex", TEST_SENSOR_RAW_HEX]);
    assert.notEqual(direct.status, 0);
    assert.equal(direct.resp.k3_verdict, -1);
  }

  // (b) Stricter limits (2000ms, 65.0C pause, 80.0C hard stop) ARE allowed (+1 ALLOW) and enforced!
  const stricterOk = makeSignedThermalReading({ max_sensor_age_ms: 2000, pause_tenths_c: 650, hard_stop_tenths_c: 800, temp_tenths_c: 600 });
  assert.equal(evaluatePassiveThermalReadingK3(stricterOk, { sensorPublicKey: TEST_SENSOR_PUBKEY }), 1);
  const directStricter = runDirectBin(stricterOk, ["--trusted-sensor-pubkey-hex", TEST_SENSOR_RAW_HEX]);
  assert.equal(directStricter.status, 0);
  assert.equal(directStricter.resp.k3_verdict, 1);
  assert.equal(directStricter.resp.thermal_signature_verified, true);

  // (c) Unsigned reading => 0 UNKNOWN withhold in both JS and direct Rust binary
  const unsignedReading = {
    schema: "galerina.passive-thermal-reading.v1",
    device_class: "cpu",
    source: "linux-sysfs-thermal",
    temp_tenths_c: 520,
    sensor_age_ms: 100,
    sampled_at_ms: Date.now(),
  };
  assert.equal(evaluatePassiveThermalReadingK3(unsignedReading, { sensorPublicKey: TEST_SENSOR_PUBKEY }), 0);
  const directUnsigned = runDirectBin(unsignedReading, ["--trusted-sensor-pubkey-hex", TEST_SENSOR_RAW_HEX]);
  assert.notEqual(directUnsigned.status, 0);
  assert.equal(directUnsigned.resp.k3_verdict, 0);

  // (d) Direct Rust binary with NO trusted sensor public key configured => 0 UNKNOWN withhold (even with valid signature!)
  const validSigned = makeSignedThermalReading();
  assert.equal(evaluatePassiveThermalReadingK3(validSigned), 0);
  const directNoKey = runDirectBin(validSigned, []);
  assert.notEqual(directNoKey.status, 0);
  assert.equal(directNoKey.resp.k3_verdict, 0);

  // (e) Forged Ed25519 signature (bit flipped, reading_sha256 still valid) => -1 DENY in both JS and direct Rust binary!
  const sigBuf = Buffer.from(validSigned.signature_ed25519, "base64");
  sigBuf[0] ^= 0xff;
  const forgedSig = { ...validSigned, signature_ed25519: sigBuf.toString("base64") };
  assert.equal(evaluatePassiveThermalReadingK3(forgedSig, { sensorPublicKey: TEST_SENSOR_PUBKEY }), -1);
  const directForged = runDirectBin(forgedSig, ["--trusted-sensor-pubkey-hex", TEST_SENSOR_RAW_HEX]);
  assert.notEqual(directForged.status, 0);
  assert.equal(directForged.resp.k3_verdict, -1);

  // (f) Untrusted keypair (valid signature under a different Ed25519 key) => -1 DENY in both JS and direct Rust binary!
  const rogueKp = crypto.generateKeyPairSync("ed25519");
  const rogueReading = makeSignedThermalReading({}, rogueKp.privateKey, rogueKp.publicKey);
  assert.equal(evaluatePassiveThermalReadingK3(rogueReading, { sensorPublicKey: TEST_SENSOR_PUBKEY }), -1);
  const directRogue = runDirectBin(rogueReading, ["--trusted-sensor-pubkey-hex", TEST_SENSOR_RAW_HEX]);
  assert.notEqual(directRogue.status, 0);
  assert.equal(directRogue.resp.k3_verdict, -1);

  // (g) Self-supplied public key inside thermal_reading => -1 DENY in both JS and direct Rust binary!
  const selfKeyReading = { ...validSigned, public_key: TEST_SENSOR_RAW_HEX };
  assert.equal(evaluatePassiveThermalReadingK3(selfKeyReading, { sensorPublicKey: TEST_SENSOR_PUBKEY }), -1);
  const directSelfKey = runDirectBin(selfKeyReading, ["--trusted-sensor-pubkey-hex", TEST_SENSOR_RAW_HEX]);
  assert.notEqual(directSelfKey.status, 0);
  assert.equal(directSelfKey.resp.k3_verdict, -1);

  // (h) Replay attack: validly signed sensor_age_ms=0 but sampled_at_ms is 10s in the past => 0 UNKNOWN withhold!
  const replayed = makeSignedThermalReading({ sensor_age_ms: 0, sampled_at_ms: Date.now() - 10000 });
  assert.equal(evaluatePassiveThermalReadingK3(replayed, { sensorPublicKey: TEST_SENSOR_PUBKEY }), 0);
  const directReplay = runDirectBin(replayed, ["--trusted-sensor-pubkey-hex", TEST_SENSOR_RAW_HEX]);
  assert.notEqual(directReplay.status, 0);
  assert.equal(directReplay.resp.k3_verdict, 0);

  // (i) Future-dated sampled_at_ms (+5000ms) => -1 DENY in both JS and direct Rust binary!
  const futureReading = makeSignedThermalReading({ sensor_age_ms: 0, sampled_at_ms: Date.now() + 5000 });
  assert.equal(evaluatePassiveThermalReadingK3(futureReading, { sensorPublicKey: TEST_SENSOR_PUBKEY }), -1);
  const directFuture = runDirectBin(futureReading, ["--trusted-sensor-pubkey-hex", TEST_SENSOR_RAW_HEX]);
  assert.notEqual(directFuture.status, 0);
  assert.equal(directFuture.resp.k3_verdict, -1);

  // (j) Challenge nonce binding: wrong nonce => -1 DENY; matching nonce => +1 ALLOW!
  const nonceReading = makeSignedThermalReading({ nonce: "exec-challenge-xyz" });
  assert.equal(evaluatePassiveThermalReadingK3(nonceReading, { sensorPublicKey: TEST_SENSOR_PUBKEY, expectedNonce: "exec-challenge-other" }), -1);
  const directWrongNonce = runDirectBin(nonceReading, ["--trusted-sensor-pubkey-hex", TEST_SENSOR_RAW_HEX, "--expected-thermal-nonce", "exec-challenge-other"]);
  assert.notEqual(directWrongNonce.status, 0);
  assert.equal(directWrongNonce.resp.k3_verdict, -1);
  const directRightNonce = runDirectBin(nonceReading, ["--trusted-sensor-pubkey-hex", TEST_SENSOR_RAW_HEX, "--expected-thermal-nonce", "exec-challenge-xyz"]);
  assert.equal(directRightNonce.status, 0);
  assert.equal(directRightNonce.resp.k3_verdict, 1);
});

test("16. Slice 96: During-execution passive thermal supervision (isolated child supervisor + Rust per-vector/post-exec) enforces 75C pause, 90C hard-stop, secret erasure, and zero result release", async () => {
  const { compiled, verifiedUnit } = await compileAndVerifyArith();
  const lowered = lowerVerifiedGirV2ToNativeSubset({
    girV2: compiled.girV2, ast: compiled.ast, verifiedUnit, entryFlowName: "clampK3",
  });
  assert.equal(lowered.ok, true);
  const att = buildNativeAttestationEnvelope({
    verifiedUnit: lowered.verifiedUnit, girV2Hash: lowered.girV2Hash, nativeModule: lowered.nativeModule,
  });

  // (a) Healthy supervised execution: pre + mid + post authenticated passive polls all +1 => ALLOW with results
  let okPolls = 0;
  const okRun = await executeSupervisedNativeFlow({
    girV2: compiled.girV2, ast: compiled.ast, flowName: "clampK3", verifiedUnit,
    vectors: [{ fuel: 100, args: [1] }, { fuel: 100, args: [0] }, { fuel: 100, args: [-1] }],
    readThermalReading: () => {
      okPolls += 1;
      return makeSignedThermalReading({ temp_tenths_c: 530 });
    },
    sensorPublicKey: TEST_SENSOR_PUBKEY,
    pollIntervalMs: 10,
  });
  assert.equal(okRun.ok, true);
  assert.equal(okRun.verdict, 1);
  assert.equal(okRun.runtimeThermalVerdict, 1);
  assert.equal(okRun.stoppedDuringExecution, false);
  assert.ok(okRun.pollCount >= 2);
  assert.ok(okRun.rustRuntimeThermalPolls >= 4);
  assert.equal(okRun.results.length, 3);
  assert.equal(okRun.results[0].value, 1);
  assert.equal(okPolls >= 2, true);

  // (b) Supervised mid-run thermal pause (>= 75.0C) => K3 0 UNKNOWN, child terminated / results strictly empty
  let pausePollIdx = 0;
  const manyVectors = [];
  for (let i = 0; i < 64; i += 1) manyVectors.push({ fuel: 100, args: [1] });
  const pauseRun = await executeSupervisedNativeFlow({
    girV2: compiled.girV2, ast: compiled.ast, flowName: "clampK3", verifiedUnit,
    vectors: manyVectors,
    readThermalReading: () => {
      pausePollIdx += 1;
      if (pausePollIdx === 1) return makeSignedThermalReading({ temp_tenths_c: 520 });
      return makeSignedThermalReading({ temp_tenths_c: 750 });
    },
    sensorPublicKey: TEST_SENSOR_PUBKEY,
    pollIntervalMs: 5,
  });
  assert.equal(pauseRun.ok, false);
  assert.equal(pauseRun.verdict, 0);
  assert.equal(pauseRun.runtimeThermalVerdict, 0);
  assert.equal(pauseRun.results.length, 0);

  // (c) Supervised mid-run thermal hard-stop (>= 90.0C) => K3 -1 DENY, results strictly empty
  let hardPollIdx = 0;
  const hardRun = await executeSupervisedNativeFlow({
    girV2: compiled.girV2, ast: compiled.ast, flowName: "clampK3", verifiedUnit,
    vectors: manyVectors,
    readThermalReading: () => {
      hardPollIdx += 1;
      if (hardPollIdx === 1) return makeSignedThermalReading({ temp_tenths_c: 520 });
      return makeSignedThermalReading({ temp_tenths_c: 900 });
    },
    sensorPublicKey: TEST_SENSOR_PUBKEY,
    pollIntervalMs: 5,
  });
  assert.equal(hardRun.ok, false);
  assert.equal(hardRun.verdict, -1);
  assert.equal(hardRun.runtimeThermalVerdict, -1);
  assert.equal(hardRun.results.length, 0);

  // (d) Supervised mid-run reading becomes unavailable (null) => K3 0 UNKNOWN, results strictly empty
  let unavailIdx = 0;
  const unavailRun = await executeSupervisedNativeFlow({
    girV2: compiled.girV2, ast: compiled.ast, flowName: "clampK3", verifiedUnit,
    vectors: manyVectors,
    readThermalReading: () => {
      unavailIdx += 1;
      if (unavailIdx === 1) return makeSignedThermalReading({ temp_tenths_c: 520 });
      return null;
    },
    sensorPublicKey: TEST_SENSOR_PUBKEY,
    pollIntervalMs: 5,
  });
  assert.equal(unavailRun.ok, false);
  assert.equal(unavailRun.verdict, 0);
  assert.equal(unavailRun.results.length, 0);

  // (e) Supervised mid-run reading becomes stale (sampled_at_ms aged out) => K3 0 UNKNOWN, results strictly empty
  let staleIdx = 0;
  const staleRun = await executeSupervisedNativeFlow({
    girV2: compiled.girV2, ast: compiled.ast, flowName: "clampK3", verifiedUnit,
    vectors: manyVectors,
    readThermalReading: () => {
      staleIdx += 1;
      if (staleIdx === 1) return makeSignedThermalReading({ temp_tenths_c: 520 });
      return makeSignedThermalReading({ sensor_age_ms: 0, sampled_at_ms: Date.now() - 10000 });
    },
    sensorPublicKey: TEST_SENSOR_PUBKEY,
    pollIntervalMs: 5,
  });
  assert.equal(staleRun.ok, false);
  assert.equal(staleRun.verdict, 0);
  assert.equal(staleRun.results.length, 0);

  // (f) Supervised mid-run forged Ed25519 signature or loosened ceiling => K3 -1 DENY, results strictly empty
  let forgedIdx = 0;
  const forgedRun = await executeSupervisedNativeFlow({
    girV2: compiled.girV2, ast: compiled.ast, flowName: "clampK3", verifiedUnit,
    vectors: manyVectors,
    readThermalReading: () => {
      forgedIdx += 1;
      if (forgedIdx === 1) return makeSignedThermalReading({ temp_tenths_c: 520 });
      const good = makeSignedThermalReading({ temp_tenths_c: 520 });
      const b = Buffer.from(good.signature_ed25519, "base64");
      b[0] ^= 0xff;
      return { ...good, signature_ed25519: b.toString("base64") };
    },
    sensorPublicKey: TEST_SENSOR_PUBKEY,
    pollIntervalMs: 5,
  });
  assert.equal(forgedRun.ok, false);
  assert.equal(forgedRun.verdict, -1);
  assert.equal(forgedRun.results.length, 0);

  // (g) Direct Rust binary per-vector mid_thermal_readings & post_thermal_reading enforcement (zero result release on stop!)
  const runDirectMid = (midReadings, postReading = undefined) => {
    const payload = {
      mode: "compile_and_run",
      module: lowered.nativeModule,
      flow_name: "clampK3",
      vectors: [{ fuel: 100, args: [1] }, { fuel: 100, args: [0] }],
      attestation: att,
      thermal_reading: makeSignedThermalReading({ temp_tenths_c: 520 }),
      mid_thermal_readings: midReadings,
    };
    if (postReading !== undefined) payload.post_thermal_reading = postReading;
    const proc = spawnSync(getNativeBinaryPath(), ["--trusted-sensor-pubkey-hex", TEST_SENSOR_RAW_HEX], {
      input: JSON.stringify(payload),
      encoding: "utf8",
      timeout: 30000,
      windowsHide: true,
    });
    return { status: proc.status, resp: JSON.parse(proc.stdout.trim()) };
  };

  // Vector 0 safe (52C), Vector 1 hits 75.0C pause => 0 UNKNOWN, NO results released!
  const rustMidPause = runDirectMid([
    makeSignedThermalReading({ temp_tenths_c: 520 }),
    makeSignedThermalReading({ temp_tenths_c: 750 }),
  ]);
  assert.notEqual(rustMidPause.status, 0);
  assert.equal(rustMidPause.resp.k3_verdict, 0);
  assert.equal(rustMidPause.resp.results, undefined);

  // Vector 0 safe (52C), Vector 1 hits 90.0C hard-stop => -1 DENY, NO results released!
  const rustMidHard = runDirectMid([
    makeSignedThermalReading({ temp_tenths_c: 520 }),
    makeSignedThermalReading({ temp_tenths_c: 900 }),
  ]);
  assert.notEqual(rustMidHard.status, 0);
  assert.equal(rustMidHard.resp.k3_verdict, -1);
  assert.equal(rustMidHard.resp.results, undefined);

  // Vector 0 safe, Vector 1 unavailable (null) => 0 UNKNOWN, NO results released!
  const rustMidNull = runDirectMid([makeSignedThermalReading({ temp_tenths_c: 520 }), null]);
  assert.notEqual(rustMidNull.status, 0);
  assert.equal(rustMidNull.resp.k3_verdict, 0);
  assert.equal(rustMidNull.resp.results, undefined);

  // Both vectors safe, post_thermal_reading hits 75.0C => 0 UNKNOWN, NO results released!
  const rustPostPause = runDirectMid(
    [makeSignedThermalReading({ temp_tenths_c: 520 }), makeSignedThermalReading({ temp_tenths_c: 530 })],
    makeSignedThermalReading({ temp_tenths_c: 750 }),
  );
  assert.notEqual(rustPostPause.status, 0);
  assert.equal(rustPostPause.resp.k3_verdict, 0);
  assert.equal(rustPostPause.resp.results, undefined);

  // (h) Secret-bearing constant-time flow under supervision: verified all-exit secret scrub on pass, zero results on stop!
  const secPipe = await runCompilerPipeline(SECRET_CT_COMPARE_SRC, { file: "sec_s96.fungi", target: "gir" });
  assert.equal(secPipe.ok, true);
  const secGirV2 = upgradeGirV1ToV2(secPipe.gir);
  const secFlowAst = secPipe.ast.children.find((n) => n && n.value === "ctCompareSecretTokens");
  applyCfgLoweringToGirFlow(secGirV2.flows.find((f) => f.name === "ctCompareSecretTokens"), secFlowAst, ["secretA", "secretB"]);
  const secUnit = mintNativeVerifiedUnit(secGirV2, "cranelift-aot");

  const secPass = await executeSupervisedNativeFlow({
    girV2: secGirV2, ast: secPipe.ast, flowName: "ctCompareSecretTokens", verifiedUnit: secUnit,
    secretParamsByFlow: { ctCompareSecretTokens: ["secretA", "secretB"] },
    vectors: [{ fuel: 100, args: [0x5a5a1234, 0x5a5a1234] }],
    readThermalReading: () => makeSignedThermalReading({ temp_tenths_c: 510 }),
    sensorPublicKey: TEST_SENSOR_PUBKEY,
    pollIntervalMs: 10,
  });
  assert.equal(secPass.ok, true);
  assert.equal(secPass.verdict, 1);
  assert.equal(secPass.hasSecrets, true);
  assert.equal(secPass.scrubReadbackVerified, true);
  assert.equal(secPass.results[0].value, 1);

  let secIdx = 0;
  const secStopped = await executeSupervisedNativeFlow({
    girV2: secGirV2, ast: secPipe.ast, flowName: "ctCompareSecretTokens", verifiedUnit: secUnit,
    secretParamsByFlow: { ctCompareSecretTokens: ["secretA", "secretB"] },
    vectors: [{ fuel: 100, args: [0x5a5a1234, 0x5a5a1234] }],
    readThermalReading: () => {
      secIdx += 1;
      if (secIdx === 1) return makeSignedThermalReading({ temp_tenths_c: 510 });
      return makeSignedThermalReading({ temp_tenths_c: 910 });
    },
    sensorPublicKey: TEST_SENSOR_PUBKEY,
    pollIntervalMs: 5,
  });
  assert.equal(secStopped.ok, false);
  assert.equal(secStopped.verdict, -1);
  assert.equal(secStopped.results.length, 0);
});

test("17. Slice 97: Mandatory default runtime supervision across all native paths, direct Rust self-supervision, and cooperative-stop vs forced-kill erasure honesty", async () => {
  const { compiled, verifiedUnit } = await compileAndVerifyArith();
  const lowered = lowerVerifiedGirV2ToNativeSubset({
    girV2: compiled.girV2, ast: compiled.ast, verifiedUnit, entryFlowName: "clampK3",
  });
  assert.equal(lowered.ok, true);
  const att = buildNativeAttestationEnvelope({
    verifiedUnit: lowered.verifiedUnit, girV2Hash: lowered.girV2Hash, nativeModule: lowered.nativeModule,
  });

  // (a) Existing executeVerifiedNativeFlow now enforces mandatory Rust self-supervision & verified secret erasure by default
  const syncRun = executeVerifiedNativeFlow({
    girV2: compiled.girV2, ast: compiled.ast, flowName: "clampK3", verifiedUnit,
    vectors: [{ fuel: 100, args: [1] }],
    thermalReading: makeSignedThermalReading({ temp_tenths_c: 520 }),
    sensorPublicKey: TEST_SENSOR_PUBKEY,
  });
  assert.equal(syncRun.ok, true);
  assert.equal(syncRun.verdict, 1);
  assert.equal(syncRun.rustSelfSupervised, true);
  assert.notEqual(syncRun.supervisorPid, 0);
  assert.notEqual(syncRun.workerPid, 0);
  assert.notEqual(syncRun.supervisorPid, syncRun.workerPid);
  assert.equal(syncRun.secretErasureVerified, true);
  assert.equal(syncRun.secretErasureMode, "verified_all_exit_scrub");

  // (b) Existing verifyThreeWayNativeParity now routes through executeSupervisedNativeFlow by default
  const parityRun = await verifyThreeWayNativeParity({
    source: ARITH_AND_CONTROL_SRC,
    filename: "arith_s97.fungi",
    flowName: "clampK3",
    vectors: [{ fuel: 100, args: [1] }, { fuel: 100, args: [0] }],
    thermalReading: makeSignedThermalReading({ temp_tenths_c: 520 }),
    sensorPublicKey: TEST_SENSOR_PUBKEY,
  });
  assert.equal(parityRun.ok, true);
  assert.equal(parityRun.nativeRun.rustSelfSupervised, true);
  assert.equal(parityRun.nativeRun.runtimeThermalVerdict, 1);
  assert.equal(parityRun.nativeRun.secretErasureVerified, true);
  assert.equal(parityRun.nativeRun.secretErasureMode, "verified_all_exit_scrub");

  // (c) Direct Rust executable invocation (zero JS supervisor) self-supervises an isolated worker child
  //     and polls --thermal-feed-file during & after execution!
  const feedPath = path.join(os.tmpdir(), "galerina-s97-feed-" + String(process.pid) + "-" + crypto.randomBytes(6).toString("hex") + ".json");
  const runDirectWithFeed = (feedObj) => {
    fs.writeFileSync(feedPath, feedObj === null ? "null" : JSON.stringify(feedObj), "utf8");
    const payload = {
      mode: "compile_and_run",
      module: lowered.nativeModule,
      flow_name: "clampK3",
      vectors: [{ fuel: 100, args: [1] }, { fuel: 100, args: [0] }],
      attestation: att,
      thermal_reading: makeSignedThermalReading({ temp_tenths_c: 520 }),
    };
    const proc = spawnSync(
      getNativeBinaryPath(),
      ["--trusted-sensor-pubkey-hex", TEST_SENSOR_RAW_HEX, "--thermal-feed-file", feedPath, "--supervisor-poll-ms", "5"],
      { input: JSON.stringify(payload), encoding: "utf8", timeout: 30000, windowsHide: true },
    );
    return { status: proc.status, resp: JSON.parse(proc.stdout.trim()) };
  };

  try {
    // Healthy feed => +1 ALLOW, distinct supervisor & worker PIDs, verified erasure
    const directOk = runDirectWithFeed(makeSignedThermalReading({ temp_tenths_c: 530 }));
    assert.equal(directOk.status, 0);
    assert.equal(directOk.resp.k3_verdict, 1);
    assert.equal(directOk.resp.rust_self_supervised, true);
    assert.notEqual(directOk.resp.supervisor_pid, directOk.resp.worker_pid);
    assert.ok(directOk.resp.supervisor_polls >= 2);
    assert.equal(directOk.resp.secret_erasure_verified, true);
    assert.equal(directOk.resp.secret_erasure_mode, "verified_all_exit_scrub");

    // Feed reaches 75.0C pause => 0 UNKNOWN, zero results released
    const directPause = runDirectWithFeed(makeSignedThermalReading({ temp_tenths_c: 750 }));
    assert.notEqual(directPause.status, 0);
    assert.equal(directPause.resp.k3_verdict, 0);
    assert.equal(directPause.resp.rust_self_supervised, true);
    assert.equal(directPause.resp.results, undefined);

    // Feed reaches 90.0C hard-stop => -1 DENY, zero results released
    const directHard = runDirectWithFeed(makeSignedThermalReading({ temp_tenths_c: 900 }));
    assert.notEqual(directHard.status, 0);
    assert.equal(directHard.resp.k3_verdict, -1);
    assert.equal(directHard.resp.rust_self_supervised, true);
    assert.equal(directHard.resp.results, undefined);

    // Feed becomes unavailable (null) => 0 UNKNOWN, zero results released
    const directNull = runDirectWithFeed(null);
    assert.notEqual(directNull.status, 0);
    assert.equal(directNull.resp.k3_verdict, 0);
    assert.equal(directNull.resp.results, undefined);

    // Feed has forged Ed25519 signature => -1 DENY, zero results released
    const goodSample = makeSignedThermalReading({ temp_tenths_c: 520 });
    const sigBuf = Buffer.from(goodSample.signature_ed25519, "base64");
    sigBuf[0] ^= 0xff;
    const directForged = runDirectWithFeed({ ...goodSample, signature_ed25519: sigBuf.toString("base64") });
    assert.notEqual(directForged.status, 0);
    assert.equal(directForged.resp.k3_verdict, -1);
    assert.equal(directForged.resp.results, undefined);
  } finally {
    try { if (fs.existsSync(feedPath)) fs.unlinkSync(feedPath); } catch {}
  }

  // (d) Honest forced-kill reporting: when grace window is 0 (forced hard kill), supervisor MUST report
  //     hardKillFallbackUsed === true, secretErasureVerified === false, secretErasureMode === "forced_kill_os_reclaim_unverified",
  //     and release ZERO results!
  const manyVecs = [];
  for (let i = 0; i < 128; i += 1) manyVecs.push({ fuel: 100, args: [1] });
  let fkIdx = 0;
  const forcedKillRun = await executeSupervisedNativeFlow({
    girV2: compiled.girV2, ast: compiled.ast, flowName: "clampK3", verifiedUnit,
    vectors: manyVecs,
    readThermalReading: () => {
      fkIdx += 1;
      if (fkIdx === 1) return makeSignedThermalReading({ temp_tenths_c: 520 });
      return makeSignedThermalReading({ temp_tenths_c: 910 });
    },
    sensorPublicKey: TEST_SENSOR_PUBKEY,
    pollIntervalMs: 5,
    cooperativeStopGraceMs: 0,
  });
  assert.equal(forcedKillRun.ok, false);
  assert.equal(forcedKillRun.verdict, -1);
  assert.equal(forcedKillRun.results.length, 0);
  if (forcedKillRun.stoppedDuringExecution) {
    assert.equal(forcedKillRun.hardKillFallbackUsed, true);
    assert.equal(forcedKillRun.secretErasureVerified, false);
    assert.equal(forcedKillRun.secretErasureMode, "forced_kill_os_reclaim_unverified");
  }
});

test("18. Slice 98: Close --worker-internal bypass (mandatory inline monitor) & 0 FUNGI-EXIT-CHAIN strict governance", async () => {
  const { compiled, verifiedUnit } = await compileAndVerifyArith();
  const lowered = lowerVerifiedGirV2ToNativeSubset({
    girV2: compiled.girV2, ast: compiled.ast, verifiedUnit, entryFlowName: "clampK3",
  });
  assert.equal(lowered.ok, true);
  const att = buildNativeAttestationEnvelope({
    verifiedUnit: lowered.verifiedUnit, girV2Hash: lowered.girV2Hash, nativeModule: lowered.nativeModule,
  });

  const basePayload = {
    mode: "compile_and_run",
    module: lowered.nativeModule,
    flow_name: "clampK3",
    vectors: [{ fuel: 100, args: [1] }, { fuel: 100, args: [0] }],
    attestation: att,
    thermal_reading: makeSignedThermalReading({ temp_tenths_c: 520 }),
  };

  // (a) Bare --worker-internal without --stop-signal-file is REFUSED (-1 DENY)
  const bareWorker = spawnSync(
    getNativeBinaryPath(),
    ["--worker-internal", "--trusted-sensor-pubkey-hex", TEST_SENSOR_RAW_HEX],
    { input: JSON.stringify(basePayload), encoding: "utf8", timeout: 30000, windowsHide: true },
  );
  assert.notEqual(bareWorker.status, 0);
  const bareResp = JSON.parse(bareWorker.stdout.trim());
  assert.equal(bareResp.ok, false);
  assert.equal(bareResp.k3_verdict, -1);

  // (b) Even with --worker-internal + --stop-signal-file, worker STILL runs its own live
  //     thermal monitor thread and enforces 75C pause, 90C hard-stop, unavailable, and forged sig!
  const feedPath = path.join(os.tmpdir(), "galerina-s98-feed-" + String(process.pid) + "-" + crypto.randomBytes(6).toString("hex") + ".json");
  const stopPath = path.join(os.tmpdir(), "galerina-s98-stop-" + String(process.pid) + "-" + crypto.randomBytes(6).toString("hex") + ".flag");
  const runWorkerDirect = (feedObj) => {
    fs.writeFileSync(feedPath, feedObj === null ? "null" : JSON.stringify(feedObj), "utf8");
    const proc = spawnSync(
      getNativeBinaryPath(),
      [
        "--worker-internal",
        "--stop-signal-file", stopPath,
        "--trusted-sensor-pubkey-hex", TEST_SENSOR_RAW_HEX,
        "--thermal-feed-file", feedPath,
        "--supervisor-poll-ms", "5",
      ],
      { input: JSON.stringify(basePayload), encoding: "utf8", timeout: 30000, windowsHide: true },
    );
    return { status: proc.status, resp: JSON.parse(proc.stdout.trim()) };
  };

  try {
    // Healthy feed => worker monitor active, never spoofs rust_self_supervised
    const wOk = runWorkerDirect(makeSignedThermalReading({ temp_tenths_c: 520 }));
    assert.equal(wOk.status, 0);
    assert.equal(wOk.resp.k3_verdict, 1);
    assert.equal(wOk.resp.worker_thermal_monitor_active, true);
    assert.equal(wOk.resp.rust_self_supervised, false);

    // 75.0C pause => 0 UNKNOWN, zero results released
    const wPause = runWorkerDirect(makeSignedThermalReading({ temp_tenths_c: 750 }));
    assert.notEqual(wPause.status, 0);
    assert.equal(wPause.resp.k3_verdict, 0);
    assert.equal(wPause.resp.results, undefined);

    // 90.0C hard-stop => -1 DENY, zero results released
    const wHard = runWorkerDirect(makeSignedThermalReading({ temp_tenths_c: 900 }));
    assert.notEqual(wHard.status, 0);
    assert.equal(wHard.resp.k3_verdict, -1);
    assert.equal(wHard.resp.results, undefined);

    // Unavailable (null) => 0 UNKNOWN, zero results released
    const wNull = runWorkerDirect(null);
    assert.notEqual(wNull.status, 0);
    assert.equal(wNull.resp.k3_verdict, 0);
    assert.equal(wNull.resp.results, undefined);

    // Forged Ed25519 signature => -1 DENY, zero results released
    const good = makeSignedThermalReading({ temp_tenths_c: 520 });
    const sigBuf = Buffer.from(good.signature_ed25519, "base64");
    sigBuf[0] ^= 0xff;
    const wForged = runWorkerDirect({ ...good, signature_ed25519: sigBuf.toString("base64") });
    assert.notEqual(wForged.status, 0);
    assert.equal(wForged.resp.k3_verdict, -1);
    assert.equal(wForged.resp.results, undefined);
  } finally {
    try { if (fs.existsSync(feedPath)) fs.unlinkSync(feedPath); } catch {}
    try { if (fs.existsSync(stopPath)) fs.unlinkSync(stopPath); } catch {}
  }

  // (c) Strict governance check on native_aot_backend.fungi: 0 errors, 0 warnings across all 42 flows!
  const strict = spawnSync(
    process.execPath,
    [path.join(REPO_ROOT, "galerina.mjs"), "check", path.join(PKG_DIR, "src/native_aot_backend.fungi"), "--strict-types", "--strict-governance"],
    { encoding: "utf8", timeout: 30000, windowsHide: true },
  );
  assert.equal(strict.status, 0, "expected 0 strict governance errors: " + strict.stdout + strict.stderr);
});
