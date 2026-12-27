import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildNativeAotBackend } from "../wasm/build-wasm.mjs";
import {
  NATIVE_AOT_BACKEND_WASM_PIN,
  NATIVE_SUBSET_IR_SCHEMA,
  NATIVE_ATTESTATION_SCHEMA,
  computeCanonicalNativeModuleSha256,
  nativeAotPolicyWasm,
  getNativeBinaryPath,
  mintNativeVerifiedUnit,
  lowerVerifiedGirV2ToNativeSubset,
  runReferenceInterpreterFlow,
  compileVerifiedGirV2ToNative,
  executeVerifiedNativeFlow,
  verifyThreeWayNativeParity,
} from "../host/index.mjs";
import { runCompilerPipeline } from "../../core-compiler/host/pipeline.mjs";
import { upgradeGirV1ToV2 } from "../../core-compiler/host/gir-v2.mjs";
import { applyCfgLoweringToGirFlow } from "../../core-compiler/host/gir-cfg-lowering.mjs";
import { validatePostOptGirV2Rewrite } from "../../post-opt-gir-validator/host/index.mjs";
import { compilePure } from "../../mutation-testing/wasm/build-passive-mutation.mjs";

const PKG_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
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
  assert.equal(m1.exports.length, 14);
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
  const proc = spawnSync(getNativeBinaryPath(), [], {
    input: JSON.stringify({ mode: "compile_and_run", module: ovfModule, flow_name: "ovfOps", vectors, attestation: att }),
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
      find: "if left == -1 { return -1 } else {\n            if right == -1 { return -1 } else {",
      replace: "if left == 0 { return 0 } else {\n            if right == -1 { return -1 } else {",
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
      find: "if cost > remaining { return 0 }",
      replace: "if cost >= remaining { return 0 }",
      check: exp => exp.nabFuelChargeK3(1, 1) === 1,
    },
    {
      name: "M5: nabFuelChargeK3 admits negative remaining fuel",
      find: "if remaining < 0 { return -1 }",
      replace: "if remaining < -5 { return -1 }",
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
      find: "if noWritableGuestPtr != 1 { return -1 }",
      replace: "if noWritableGuestPtr < -1 { return -1 }",
      check: exp => exp.nabTrampolineBoundaryK3(1, 0, 1, 1, 65536, 1048576, 256, 65536) === -1,
    },
    {
      name: "M8: nabTrampolineBoundaryK3 allows missing W^X",
      find: "if wxEnforced != 1 { return -1 }",
      replace: "if wxEnforced < -1 { return -1 }",
      check: exp => exp.nabTrampolineBoundaryK3(0, 1, 1, 1, 65536, 1048576, 256, 65536) === -1,
    },
    {
      name: "M9: nabThreeWayParityK3 ignores native mismatch",
      find: "if wasmNativeMismatch > 0 { return -1 }",
      replace: "if wasmNativeMismatch > 999 { return -1 }",
      check: exp => exp.nabThreeWayParityK3(5, 0, 1, 0, 0, 0) === -1,
    },
    {
      name: "M10: nabVerifiedUnitGateK3 skips program binding",
      find: "if unitProgramBound != 1 { return -1 }",
      replace: "if unitProgramBound < -5 { return -1 }",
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
      replace: "if moduleHashMatch < -5 { return -1 }",
      check: exp => exp.nabNativeSelfVerifyGateK3(1, 1, 1, 1, 0, 1, 1) === -1,
    },
    {
      name: "M13: nabNativeSelfVerifyGateK3 ignores rustSelfVerifyOk failure",
      find: "if rustSelfVerifyOk != 1 { return -1 }",
      replace: "if rustSelfVerifyOk < -5 { return -1 }",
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
      replace: "if secretBranchCount > 99 { return -1 }",
      check: exp => exp.nabSecretTaintGateK3(1, 1, 1, 0) === -1,
    },
    {
      name: "M16: nabSecretScrubGateK3 allows unscrubbed exit (< requiredExitCount)",
      find: "if scrubbedExitCount < requiredExitCount { return -1 }",
      replace: "if scrubbedExitCount < 0 { return -1 }",
      check: exp => exp.nabSecretScrubGateK3(1, 2, 2, 3, 1) === -1,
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
  const proc = spawnSync(getNativeBinaryPath(), [], {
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
