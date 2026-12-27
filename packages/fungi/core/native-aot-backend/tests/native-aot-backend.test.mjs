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
  assert.equal(m1.exports.length, 10);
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
  for (let op = 1; op <= 10; op++) assert.equal(w.nabSubsetOpGateK3(op), 1);
  assert.equal(w.nabSubsetOpGateK3(11), -1);
  assert.equal(w.nabSubsetOpGateK3(-1), -1);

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
  g2.flows[0].protected_values = ["secret_key"];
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
  const ovfModule = {
    schema: NATIVE_SUBSET_IR_SCHEMA,
    gir_v2_hash: "sha256:overflow-defense-in-depth",
    flows: [
      {
        name: "ovfOps",
        params: ["a", "b", "op"],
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
  const proc = spawnSync(getNativeBinaryPath(), [], {
    input: JSON.stringify({ mode: "compile_and_run", module: ovfModule, flow_name: "ovfOps", vectors }),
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
      find: "      10 => return 1\n      _ => return -1",
      replace: "      10 => return 1\n      _ => return 1",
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
