// tests/post-opt-gir-validator.test.mjs - Slice 85 end-to-end, adversarial K3 grid,
// compiler-wiring, and 10/10 security mutation-kill tests for @galerina/post-opt-gir-validator.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { buildPostOptGirValidator } from "../wasm/build-wasm.mjs";
import {
  POST_OPT_GIR_VALIDATOR_WASM_PIN,
  POST_OPT_WITNESS_KIND,
  VERIFIED_UNIT_BACKEND,
  VERIFIED_UNIT_SCHEMA,
  loadPostOptGirValidatorPolicy,
  computeCanonicalGirV2Digest,
  validatePostOptGirV2Rewrite,
  verifyBackendGirV2Unit,
  checkPostOptGirV2,
  admitBoundBackendGirV2,
  verifyReleasedBackendGirV2,
} from "../host/index.mjs";
import {
  DEFAULT_GIR_V2_BUDGET_ENVELOPE,
  validateGirV2ProgramInvariantsK3,
  runCompilerPipeline,
  auditHostHygiene,
  upgradeGirV1ToV2,
  buildClifLoweringPlan,
  buildVerifiedClifLoweringPlan,
  evaluateNativeAotAdmission,
  evaluateVerifiedNativeAotAdmission,
  emitGIR,
  emitVerifiedUnoptimizedGIR,
} from "../../core-compiler/host/index.mjs";

const PKG_ROOT = path.resolve(new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

function makeBaseGirV2() {
  return {
    schemaVersion: "fungi.gir.v2",
    flows: [
      {
        name: "computeSafe",
        qualifier: "pure",
        governancePosture: "zero_trust",
        params: [{ name: "x", type: "Int", convention: "read" }],
        returnType: "Int",
        contracts: { intent: "Safe bounded computation." },
        allowedEffectsMask: 0,
        effects: { status: "compliant", declared: [] },
        capabilities: {},
        scrubOnExit: true,
        ownership: { slot0: "maybe", slot1: "init" },
        blocks: [
          { id: 0, ops: ["load_slot0", "add_i32"], terminator: { kind: "jump", target: 1 } },
          { id: 1, ops: ["return_reg0"], terminator: { kind: "return" } },
        ],
        v2Nodes: [
          { opcode: "gir.scrub", family: "region_cap", isPureOnly: 1, hasRequiredProof: 1, hasScrubOnAllExits: 1, hasValidBudget: 1, isAcyclicLink: 1 },
          { family: "budget_hw", guard: "fuel", isPureOnly: 1, hasRequiredProof: 1, hasScrubOnAllExits: 0, hasValidBudget: 1, isAcyclicLink: 1 },
          { family: "budget_hw", guard: "thermal", isPureOnly: 1, hasRequiredProof: 1, hasScrubOnAllExits: 0, hasValidBudget: 1, isAcyclicLink: 1 },
          { family: "ct_pq", isPureOnly: 1, hasRequiredProof: 1, hasScrubOnAllExits: 0, hasValidBudget: 1, isAcyclicLink: 1 },
        ],
        securityGuards: { scrub: 1, fuel: 1, thermal: 1, constantTime: 1 },
      },
      {
        name: "helperPure",
        qualifier: "pure",
        governancePosture: "zero_trust",
        params: [{ name: "y", type: "Int", convention: "read" }],
        returnType: "Int",
        contracts: { intent: "Pure helper." },
        allowedEffectsMask: 0,
        effects: { status: "compliant", declared: [] },
        capabilities: {},
        v2Nodes: [],
      },
    ],
    entryPoints: ["computeSafe"],
    regions: [],
    linkTable: [],
    budgetEnvelope: { ...DEFAULT_GIR_V2_BUDGET_ENVELOPE },
    v2Nodes: [],
  };
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

test("1. Zero-import WASM build is byte-identical and matches pinned manifest", async () => {
  const manifest = await buildPostOptGirValidator({ write: false });
  assert.equal(manifest.imports, 0);
  assert.equal(manifest.artifacts["wasm/post_opt_gir_validator.wasm"].bytes, POST_OPT_GIR_VALIDATOR_WASM_PIN.bytes);
  assert.equal(manifest.artifacts["wasm/post_opt_gir_validator.wasm"].sha256, POST_OPT_GIR_VALIDATOR_WASM_PIN.sha256);
  const pol = loadPostOptGirValidatorPolicy();
  assert.equal(Object.keys(pol).length, 10);
  assert.equal(typeof pol.pogvBoundBackendGateK3, "function");
});

test("2. Adversarial K3 boundary grid across all WASM policy gates has 0 out-of-grid allows", () => {
  const pol = loadPostOptGirValidatorPolicy();
  const tokens = [-2147483648, -2, -1, 0, 1, 2, 6, 7, 8, 2147483647];
  const closed = new Array(-1, 0, 1);

  for (const t of tokens) {
    const e = pol.pogvExitK3(t);
    assert.ok(e === 1 || e === -1);
    assert.equal(e === 1, t === 1);

    const wk = pol.pogvWitnessKindK3(t);
    assert.ok(closed.includes(wk));
    assert.equal(wk === 1, t >= 1 && t <= 6);
    assert.equal(wk === 0, t === 0);
  }

  for (const a of tokens) {
    for (const b of tokens) {
      const r = pol.pogvAndK3(a, b);
      assert.ok(closed.includes(r));
      assert.equal(r === 1, a === 1 && b === 1);
    }
  }

  const k3Vals = [-2, -1, 0, 1, 2];
  for (const a of k3Vals) {
    for (const b of k3Vals) {
      for (const c of k3Vals) {
        for (const d of k3Vals) {
          const p = pol.pogvPostOptPairGateK3(a, b, c, d);
          assert.ok(closed.includes(p));
          assert.equal(p === 1, a === 1 && b === 1 && c === 1 && d === 1);

          const g = pol.pogvBackendAdmissionGateK3(a, b, c, d, 1);
          assert.ok(closed.includes(g));
          assert.equal(g === 1, a === 1 && b === 1 && c === 1 && d === 1);

          for (const e of k3Vals) {
            const bg = pol.pogvBoundBackendGateK3(a, b, c, d, e);
            assert.ok(closed.includes(bg));
            assert.equal(bg === 1, a === 1 && b === 1 && c === 1 && d === 1 && e === 1);
          }
        }
      }
    }
  }
});

test("3. Valid witnessed rewrites mint unforgeable VerifiedUnit across all backends", () => {
  const before = makeBaseGirV2();
  const after = deepClone(before);
  // Witnessed SROA split on computeSafe + monotonic ownership narrowing maybe -> init
  after.flows[0].blocks[0].ops = ["load_slot0_f0", "load_slot0_f1", "add_i32"];
  after.flows[0].ownership.slot0 = "init";

  const backends = ["wasm-standalone", "cranelift-aot", "gir", "slide", "lyth-weaver", "interpreter", "check-only"];
  for (const backendTarget of backends) {
    const res = validatePostOptGirV2Rewrite(
      before,
      after,
      [{ kind: "sroa", flow: "computeSafe", block: 0, slot: "slot0" }],
      { backendTarget, reverifyGirV2: validateGirV2ProgramInvariantsK3 },
    );
    assert.equal(res.ok, true, "expected ok for " + backendTarget);
    assert.equal(res.verdict, 1);
    assert.equal(res.diagnostics.length, 0);
    assert.ok(res.verifiedUnit);
    assert.equal(res.verifiedUnit.schema, VERIFIED_UNIT_SCHEMA);
    assert.equal(res.verifiedUnit.backendTarget, backendTarget);

    const check = verifyBackendGirV2Unit(res.verifiedUnit, {
      expectedAfterHash: res.afterHash,
      expectedBackendTarget: backendTarget,
    });
    assert.equal(check.ok, true);
    assert.equal(check.verdict, 1);

    // Forged HMAC must be denied
    const forged = { ...res.verifiedUnit, hmac: "0".repeat(64) };
    const forgedCheck = verifyBackendGirV2Unit(forged, {
      expectedAfterHash: res.afterHash,
      expectedBackendTarget: backendTarget,
    });
    assert.equal(forgedCheck.ok, false);
    assert.equal(forgedCheck.verdict, -1);

    // Wrong digest must be denied
    const wrongDigest = verifyBackendGirV2Unit(res.verifiedUnit, {
      expectedAfterHash: "sha256:" + "a".repeat(64),
      expectedBackendTarget: backendTarget,
    });
    assert.equal(wrongDigest.ok, false);
    assert.equal(wrongDigest.verdict, -1);

    // Wrong backend target must be denied
    const otherTarget = backendTarget === "gir" ? "cranelift-aot" : "gir";
    const wrongTarget = verifyBackendGirV2Unit(res.verifiedUnit, {
      expectedAfterHash: res.afterHash,
      expectedBackendTarget: otherTarget,
    });
    assert.equal(wrongTarget.ok, false);
    assert.equal(wrongTarget.verdict, -1);
  }

  // Missing VerifiedUnit => 0 UNKNOWN withheld
  const missingCheck = verifyBackendGirV2Unit(undefined, {
    expectedAfterHash: computeCanonicalGirV2Digest(after),
    expectedBackendTarget: "wasm-standalone",
  });
  assert.equal(missingCheck.ok, false);
  assert.equal(missingCheck.verdict, 0);
  assert.equal(missingCheck.exit, -1);
});

test("4. Structural, signature, contract, effect, and CFG mutations are refused (FUNGI-OPT-001)", () => {
  const before = makeBaseGirV2();

  // Signature change
  const badSig = deepClone(before);
  badSig.flows[0].returnType = "Bool";
  const rSig = validatePostOptGirV2Rewrite(before, badSig, [{ kind: "sroa", flow: "computeSafe", block: 0, slot: "slot0" }]);
  assert.equal(rSig.ok, false);
  assert.equal(rSig.verdict, -1);
  assert.ok(rSig.diagnostics.some(d => d.code === "FUNGI-OPT-001"));

  // Contract dropped
  const badContract = deepClone(before);
  badContract.flows[0].contracts = null;
  const rContract = validatePostOptGirV2Rewrite(before, badContract, [{ kind: "sroa", flow: "computeSafe", block: 0, slot: "slot0" }]);
  assert.equal(rContract.ok, false);
  assert.ok(rContract.diagnostics.some(d => d.code === "FUNGI-OPT-001"));

  // Effect widened
  const badEffect = deepClone(before);
  badEffect.flows[0].allowedEffectsMask = 4;
  const rEffect = validatePostOptGirV2Rewrite(before, badEffect, [{ kind: "sroa", flow: "computeSafe", block: 0, slot: "slot0" }]);
  assert.equal(rEffect.ok, false);
  assert.ok(rEffect.diagnostics.some(d => d.code === "FUNGI-OPT-001"));

  // CFG terminator changed without jump_to_match/inline witness
  const badCfg = deepClone(before);
  badCfg.flows[0].blocks[0].terminator = { kind: "return" };
  const rCfg = validatePostOptGirV2Rewrite(before, badCfg, [{ kind: "sroa", flow: "computeSafe", block: 0, slot: "slot0" }]);
  assert.equal(rCfg.ok, false);
  assert.ok(rCfg.diagnostics.some(d => d.code === "FUNGI-OPT-001"));
});

test("5. Removing or weakening scrub, fuel, thermal, ct_pq, or budget invariants is refused (FUNGI-OPT-002)", () => {
  const before = makeBaseGirV2();
  const wit = [{ kind: "branch_narrowing", flow: "computeSafe", block: 0, site: "guard0" }];

  // Remove scrub node
  const noScrub = deepClone(before);
  noScrub.flows[0].v2Nodes = noScrub.flows[0].v2Nodes.filter(n => n.opcode !== "gir.scrub"); noScrub.flows[0].securityGuards.scrub = 0;
  const rScrub = validatePostOptGirV2Rewrite(before, noScrub, wit);
  assert.equal(rScrub.ok, false);
  assert.equal(rScrub.verdict, -1);
  assert.equal(rScrub.verifiedUnit, null);
  assert.ok(rScrub.diagnostics.some(d => d.code === "FUNGI-OPT-002"));

  // Remove fuel check
  const noFuel = deepClone(before);
  noFuel.flows[0].securityGuards.fuel = 0;
  const rFuel = validatePostOptGirV2Rewrite(before, noFuel, wit);
  assert.equal(rFuel.ok, false);
  assert.ok(rFuel.diagnostics.some(d => d.code === "FUNGI-OPT-002"));

  // Remove thermal check
  const noThermal = deepClone(before);
  noThermal.flows[0].securityGuards.thermal = 0;
  const rThermal = validatePostOptGirV2Rewrite(before, noThermal, wit);
  assert.equal(rThermal.ok, false);
  assert.ok(rThermal.diagnostics.some(d => d.code === "FUNGI-OPT-002"));

  // Remove ct_pq node
  const noCt = deepClone(before);
  noCt.flows[0].v2Nodes = noCt.flows[0].v2Nodes.filter(n => n.family !== "ct_pq"); noCt.flows[0].securityGuards.constantTime = 0;
  const rCt = validatePostOptGirV2Rewrite(before, noCt, wit);
  assert.equal(rCt.ok, false);
  assert.ok(rCt.diagnostics.some(d => d.code === "FUNGI-OPT-002"));

  // Loosen budgetEnvelope
  const looseBudget = deepClone(before);
  looseBudget.budgetEnvelope.fuel = before.budgetEnvelope.fuel + 1;
  const rBudget = validatePostOptGirV2Rewrite(before, looseBudget, [{ kind: "branch_narrowing", scope: "program", site: "budget" }]);
  assert.equal(rBudget.ok, false);
  assert.ok(rBudget.diagnostics.some(d => d.code === "FUNGI-OPT-002"));
});

test("6. Witness soundness & monotonic ownership checks refuse unwitnessed or mixed rewrites (FUNGI-OPT-003)", () => {
  const before = makeBaseGirV2();
  const after = deepClone(before);
  after.flows[0].blocks[0].ops = ["load_slot0_f0", "add_i32"];

  // Missing witnesses => 0 UNKNOWN withheld (or -1 because of residual diff)
  const rMissing = validatePostOptGirV2Rewrite(before, after, undefined);
  assert.equal(rMissing.ok, false);

  // Unknown witness kind
  const rBadKind = validatePostOptGirV2Rewrite(before, after, [{ kind: "unchecked_dce", flow: "computeSafe", block: 0, site: "s0" }]);
  assert.equal(rBadKind.ok, false);
  assert.equal(rBadKind.verdict, -1);
  assert.ok(rBadKind.diagnostics.some(d => d.code === "FUNGI-OPT-003"));

  // Mixed witness kinds in one pass
  const rMixed = validatePostOptGirV2Rewrite(before, after, [
    { kind: "sroa", flow: "computeSafe", block: 0, slot: "slot0" },
    { kind: "inline", flow: "computeSafe", block: 0, inst: "call0" },
  ]);
  assert.equal(rMixed.ok, false);
  assert.ok(rMixed.diagnostics.some(d => d.code === "FUNGI-OPT-003"));

  // Duplicate target site
  const rDup = validatePostOptGirV2Rewrite(before, after, [
    { kind: "sroa", flow: "computeSafe", block: 0, slot: "slot0" },
    { kind: "sroa", flow: "computeSafe", block: 0, slot: "slot0" },
  ]);
  assert.equal(rDup.ok, false);
  assert.ok(rDup.diagnostics.some(d => d.code === "FUNGI-OPT-003"));

  // Unwitnessed mutation in helperPure
  const afterBoth = deepClone(after);
  afterBoth.flows[1].v2Nodes.push({ family: "refined_arith_bitops", isPureOnly: 1, hasRequiredProof: 1, hasScrubOnAllExits: 0, hasValidBudget: 1, isAcyclicLink: 1 });
  const rUnwit = validatePostOptGirV2Rewrite(before, afterBoth, [{ kind: "sroa", flow: "computeSafe", block: 0, slot: "slot0" }]);
  assert.equal(rUnwit.ok, false);
  assert.ok(rUnwit.diagnostics.some(d => d.code === "FUNGI-OPT-003"));

  // Non-monotonic ownership transition (init -> uninit)
  const badOwn = deepClone(before);
  badOwn.flows[0].ownership.slot1 = "uninit";
  const rOwn = validatePostOptGirV2Rewrite(before, badOwn, [{ kind: "sroa", flow: "computeSafe", block: 0, slot: "slot1" }]);
  assert.equal(rOwn.ok, false);
  assert.ok(rOwn.diagnostics.some(d => d.code === "FUNGI-OPT-003"));
});

test("7. End-to-end compiler wiring: pipeline.mjs, v2-aot-contract.mjs, direct-gir-provenance, and host hygiene", async () => {
  const sampleSource = [
    "@version 1",
    "pure flow addOne(x: Int) -> Int",
    "contract {",
    '  intent { "Add one." }',
    "  effects {}",
    "}",
    "{",
    "  if x > 0 { return 1 } else { return -1 }",
    "}",
    "",
  ].join("\n");

  // Clean compilation automatically verifies canonical GIR v2 and mints VerifiedUnit
  const clean = await runCompilerPipeline(sampleSource, {
    file: "sample.fungi",
    requireVersionHeader: true,
    strictUnknownAsError: true,
    governanceMode: "production",
    target: "check-only",
  });
  assert.equal(clean.ok, true);
  assert.equal(clean.postOptVerdict, 1);
  assert.ok(clean.verifiedUnit);
  assert.equal(clean.verifiedUnit.backendTarget, "check-only");

  // Pipeline refuses rewrite of a different program (FUNGI-OPT-004)
  const before = makeBaseGirV2();
  const blockedForeign = await runCompilerPipeline(sampleSource, {
    file: "sample.fungi",
    requireVersionHeader: true,
    strictUnknownAsError: true,
    governanceMode: "production",
    target: "check-only",
    postOptRewrite: {
      before,
      after: before,
      witnesses: [{ kind: "identity" }],
    },
  });
  assert.equal(blockedForeign.ok, false);
  assert.equal(blockedForeign.gir, null);
  assert.equal(blockedForeign.wasm, null);
  assert.equal(blockedForeign.verifiedUnit, null);
  assert.ok(blockedForeign.diagnostics.some(d => d.code === "FUNGI-OPT-004"));

  // Pipeline refuses release if postOptRewrite of the actual program weakens budget/guards (FUNGI-OPT-002)
  const canonicalV2 = upgradeGirV1ToV2(clean.gir);
  const blockedBudgetExpand = deepClone(canonicalV2);
  blockedBudgetExpand.flows[0].capabilities = canonicalV2.flows[0].capabilities;
  blockedBudgetExpand.budgetEnvelope.fuel = canonicalV2.budgetEnvelope.fuel + 100;
  const blocked = await runCompilerPipeline(sampleSource, {
    file: "sample.fungi",
    requireVersionHeader: true,
    strictUnknownAsError: true,
    governanceMode: "production",
    target: "check-only",
    postOptRewrite: {
      before: canonicalV2,
      after: blockedBudgetExpand,
      witnesses: [{ kind: "branch_narrowing", scope: "program", site: "budget" }],
    },
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.gir, null);
  assert.equal(blocked.wasm, null);
  assert.equal(blocked.verifiedUnit, null);
  assert.ok(blocked.diagnostics.some(d => d.code === "FUNGI-OPT-002"));

  // Valid non-identity downgradeable rewrite emits the REWRITTEN GIR matching VerifiedUnit
  const rewrittenFlow = deepClone(canonicalV2);
  rewrittenFlow.flows[0].capabilities = canonicalV2.flows[0].capabilities;
  rewrittenFlow.flows[0].sroaSlots = ["slot0"];
  const rewrittenRes = await runCompilerPipeline(sampleSource, {
    file: "sample.fungi",
    requireVersionHeader: true,
    strictUnknownAsError: true,
    governanceMode: "production",
    target: "gir",
    postOptRewrite: {
      before: canonicalV2,
      after: rewrittenFlow,
      witnesses: [{ kind: "sroa", flow: "addOne", site: "slot0" }],
    },
  });
  assert.equal(rewrittenRes.ok, true, JSON.stringify(rewrittenRes.diagnostics));
  assert.deepEqual(rewrittenRes.gir.flows[0].sroaSlots, ["slot0"]);
  assert.equal(
    computeCanonicalGirV2Digest({ ...upgradeGirV1ToV2(rewrittenRes.gir), sourceV1Hash: canonicalV2.sourceV1Hash }),
    rewrittenRes.verifiedUnit.afterHash,
  );

  // Valid GIR v2 budget-tightening rewrite cannot downgrade to GIR v1 -> output MUST be withheld
  const tightenedBudget = deepClone(canonicalV2);
  tightenedBudget.flows[0].capabilities = canonicalV2.flows[0].capabilities;
  tightenedBudget.budgetEnvelope.fuel = canonicalV2.budgetEnvelope.fuel - 1000;
  const withheldBudget = await runCompilerPipeline(sampleSource, {
    file: "sample.fungi",
    requireVersionHeader: true,
    strictUnknownAsError: true,
    governanceMode: "production",
    target: "gir",
    postOptRewrite: {
      before: canonicalV2,
      after: tightenedBudget,
      witnesses: [{ kind: "branch_narrowing", scope: "program", site: "budget" }],
    },
  });
  assert.equal(withheldBudget.ok, false);
  assert.equal(withheldBudget.gir, null);
  assert.equal(withheldBudget.wasm, null);
  assert.equal(withheldBudget.verifiedUnit, null);
  assert.ok(withheldBudget.diagnostics.some(d => d.code === "FUNGI-OPT-004"));

  // Cranelift AOT lowering plan & admission ALWAYS require girV2 + bound VerifiedUnit (no bypass)
  const aotRes = validatePostOptGirV2Rewrite(before, before, [{ kind: "identity" }], {
    backendTarget: "cranelift-aot",
    reverifyGirV2: validateGirV2ProgramInvariantsK3,
  });
  assert.equal(aotRes.ok, true);
  const otherAotRes = validatePostOptGirV2Rewrite(canonicalV2, canonicalV2, [{ kind: "identity" }], {
    backendTarget: "cranelift-aot",
    reverifyGirV2: validateGirV2ProgramInvariantsK3,
  });
  assert.equal(otherAotRes.ok, true);

  const planOk = buildClifLoweringPlan({
    targetTriple: "x86_64-pc-windows-msvc",
    callConv: "windows_fastcall",
    girV2: before,
    girV2Hash: aotRes.afterHash,
    functions: ["computeSafe"],
    verifiedUnit: aotRes.verifiedUnit,
  });
  assert.equal(planOk.admit, true);
  assert.ok(planOk.verifiedUnit);

  const planVerifiedAlias = buildVerifiedClifLoweringPlan({
    targetTriple: "x86_64-pc-windows-msvc",
    callConv: "windows_fastcall",
    girV2: before,
    girV2Hash: aotRes.afterHash,
    functions: ["computeSafe"],
    verifiedUnit: aotRes.verifiedUnit,
  });
  assert.equal(planVerifiedAlias.admit, true);

  // Refuses missing unit, missing girV2, requireVerifiedUnit:false bypass, foreign unit, and forged unit
  assert.equal(buildClifLoweringPlan({
    targetTriple: "x86_64-pc-windows-msvc",
    callConv: "windows_fastcall",
    girV2: before,
    girV2Hash: aotRes.afterHash,
    functions: ["computeSafe"],
    requireVerifiedUnit: false,
  }).admit, false);
  assert.equal(buildClifLoweringPlan({
    targetTriple: "x86_64-pc-windows-msvc",
    callConv: "windows_fastcall",
    girV2Hash: aotRes.afterHash,
    functions: ["computeSafe"],
    verifiedUnit: aotRes.verifiedUnit,
  }).admit, false);
  assert.equal(buildClifLoweringPlan({
    targetTriple: "x86_64-pc-windows-msvc",
    callConv: "windows_fastcall",
    girV2: before,
    functions: ["computeSafe"],
    verifiedUnit: otherAotRes.verifiedUnit,
  }).admit, false);
  const planForged = buildVerifiedClifLoweringPlan({
    targetTriple: "x86_64-pc-windows-msvc",
    callConv: "windows_fastcall",
    girV2: before,
    girV2Hash: aotRes.afterHash,
    functions: ["computeSafe"],
    verifiedUnit: { ...aotRes.verifiedUnit, hmac: "f".repeat(64) },
  });
  assert.equal(planForged.admit, false);
  assert.equal(planForged.verdict, -1);

  // evaluateNativeAotAdmission refuses missing unit, missing girV2, foreign unit, and requireVerifiedUnit:false; admits exact bound unit
  const aotBaseArgs = {
    target: { targetTriple: "x86_64-pc-windows-msvc", callConv: "windows_fastcall" },
    codegen: { optLevel: "speed" },
    trampoline: {
      verusVerified: true, verusErrors: 0, unverifiedUnsafeCount: 0, noUnwindAcrossFfi: true,
      abiHash: "e".repeat(64), expectedAbiHash: "e".repeat(64),
      stackLimitBytes: 1024, maxStackLimitBytes: 1048576, heapLimitBytes: 4096, maxHeapLimitBytes: 67108864,
    },
    provenance: {
      sourceSha256: "a".repeat(64),
      expectedSourceSha256: "a".repeat(64),
      girV2Hash: aotRes.afterHash,
      expectedGirV2Hash: aotRes.afterHash,
      wasmSha256: "b".repeat(64),
      expectedWasmSha256: "b".repeat(64),
      nativeObjSha256: "c".repeat(64),
      expectedNativeObjSha256: "c".repeat(64),
      fixpointBundleHash: "d".repeat(64),
      expectedFixpointBundleHash: "d".repeat(64),
    },
    differential: { vectorCount: 8, mismatchCount: 0, k3DivergenceCount: 0, trapDivergenceCount: 0 },
  };
  assert.equal(evaluateNativeAotAdmission({ ...aotBaseArgs, girV2: before, verifiedUnit: aotRes.verifiedUnit }).admit, true);
  assert.equal(evaluateNativeAotAdmission({ ...aotBaseArgs, girV2: before, requireVerifiedUnit: false }).admit, false);
  assert.equal(evaluateNativeAotAdmission({ ...aotBaseArgs, verifiedUnit: aotRes.verifiedUnit }).admit, false);
  assert.equal(evaluateNativeAotAdmission({ ...aotBaseArgs, girV2: before, verifiedUnit: otherAotRes.verifiedUnit }).admit, false);

  // Direct emitGIR refuses missing unit, foreign unit, foreign rewrite, non-downgradeable rewrite, and bypass flags
  assert.throws(() => emitGIR(clean.ast, clean.flows, clean.effects, { governanceMode: "production" }), { code: "FUNGI-OPT-004" });
  assert.throws(() => emitGIR(clean.ast, clean.flows, clean.effects, { governanceMode: "production", allowFreshIdentity: true, requireVerifiedUnit: false }), { code: "FUNGI-OPT-004" });
  const foreignGirUnit = validatePostOptGirV2Rewrite(before, before, [{ kind: "identity" }], { backendTarget: "gir" }).verifiedUnit;
  assert.throws(() => emitGIR(clean.ast, clean.flows, clean.effects, { governanceMode: "production", verifiedUnit: foreignGirUnit }), { code: "FUNGI-OPT-004" });
  assert.throws(() => emitGIR(clean.ast, clean.flows, clean.effects, {
    governanceMode: "production",
    postOptRewrite: { before, after: before, witnesses: [{ kind: "identity" }] },
  }), { code: "FUNGI-OPT-004" });
  assert.throws(() => emitGIR(clean.ast, clean.flows, clean.effects, {
    governanceMode: "production",
    postOptRewrite: { before: canonicalV2, after: tightenedBudget, witnesses: [{ kind: "branch_narrowing", scope: "program", site: "budget" }] },
  }), { code: "FUNGI-OPT-004" });

  // Direct emitGIR succeeds with bound VerifiedUnit, valid downgradeable rewrite, and emitVerifiedUnoptimizedGIR
  const exactGirUnit = validatePostOptGirV2Rewrite(canonicalV2, canonicalV2, [{ kind: "identity" }], { backendTarget: "gir" }).verifiedUnit;
  const directWithUnit = emitGIR(clean.ast, clean.flows, clean.effects, { governanceMode: "production", verifiedUnit: exactGirUnit });
  assert.ok(directWithUnit.gir);
  assert.ok(directWithUnit.verifiedUnit);
  const directRewritten = emitGIR(clean.ast, clean.flows, clean.effects, {
    governanceMode: "production",
    postOptRewrite: { before: canonicalV2, after: rewrittenFlow, witnesses: [{ kind: "sroa", flow: "addOne", site: "slot0" }] },
  });
  assert.deepEqual(directRewritten.gir.flows[0].sroaSlots, ["slot0"]);
  assert.equal(computeCanonicalGirV2Digest({ ...upgradeGirV1ToV2(directRewritten.gir), sourceV1Hash: canonicalV2.sourceV1Hash }), directRewritten.verifiedUnit.afterHash);
  const directUnopt = emitVerifiedUnoptimizedGIR(clean.ast, clean.flows, clean.effects, { governanceMode: "production" });
  assert.ok(directUnopt.gir);
  assert.ok(directUnopt.verifiedUnit);

  // Cached authorization is always refused
  const cachedRefused = admitBoundBackendGirV2({
    canonicalGirV2: canonicalV2,
    verifiedUnit: exactGirUnit,
    backendTarget: "gir",
    cachedAuthorization: true,
  });
  assert.equal(cachedRefused.ok, false);
  assert.equal(cachedRefused.verdict, -1);

  const aotAdmitNoUnit = evaluateVerifiedNativeAotAdmission({
    target: { targetTriple: "x86_64-pc-windows-msvc", callConv: "windows_fastcall" },
    codegen: { optLevel: "speed" },
    trampoline: { stackLimitBytes: 1024, heapLimitBytes: 4096, ffiReturnCode: 1, memoryOwnerVerified: true, noRawPointerEscape: true },
    provenance: {
      sourceSha256: "a".repeat(64),
      expectedSourceSha256: "a".repeat(64),
      girV2Hash: aotRes.afterHash,
      expectedGirV2Hash: aotRes.afterHash,
      wasmSha256: "b".repeat(64),
      expectedWasmSha256: "b".repeat(64),
      nativeObjSha256: "c".repeat(64),
      expectedNativeObjSha256: "c".repeat(64),
      fixpointBundleHash: "d".repeat(64),
      expectedFixpointBundleHash: "d".repeat(64),
    },
    differential: { vectorCount: 8, mismatchCount: 0, k3DivergenceCount: 0, trapDivergenceCount: 0 },
  });
  assert.equal(aotAdmitNoUnit.admit, false);

  // direct-gir-provenance refuses forged VerifiedUnit
  assert.throws(() => {
    emitGIR(clean.ast, clean.flows, clean.effects, {
      governanceMode: "production",
      backendTarget: "gir",
      expectedAfterHash: aotRes.afterHash,
      verifiedUnit: { ...aotRes.verifiedUnit, hmac: "e".repeat(64) },
    });
  });

  // Host hygiene remains clean
  const hostDir = path.resolve(PKG_ROOT, "..", "core-compiler", "host");
  const hygiene = auditHostHygiene(hostDir);
  assert.equal(hygiene.ok, true);
  assert.equal(hygiene.tsImportCount, 0);
  assert.equal(hygiene.regexCount, 0);
  assert.equal(hygiene.setMapCount, 0);
});

test("8. Security mutation kills: 14/14 critical host & policy mutants go RED (0 survivors)", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-pogv-mut-"));
  try {
    const tmpPkg = path.join(tmpDir, "post-opt-gir-validator");
    fs.cpSync(PKG_ROOT, tmpPkg, { recursive: true });
    const hostPath = path.join(tmpPkg, "host", "index.mjs");
    const originalHost = fs.readFileSync(hostPath, "utf8");

    const before = makeBaseGirV2();
    const validRes = validatePostOptGirV2Rewrite(before, before, [{ kind: "identity" }], { backendTarget: "wasm-standalone" });

    const mutants = [
      {
        name: "M1: skip scrub guard check",
        needle: "if (ga.scrub < gb.scrub || (before.scrubOnExit === true && after.scrubOnExit === false)) {",
        replace: "if (false) {",
        probe: async (mod) => {
          const after = deepClone(before);
          after.flows[0].v2Nodes = after.flows[0].v2Nodes.filter(n => n.opcode !== "gir.scrub"); after.flows[0].securityGuards.scrub = 0;
          return mod.validatePostOptGirV2Rewrite(before, after, [{ kind: "branch_narrowing", flow: "computeSafe", block: 0, site: "g0" }]).ok === false;
        },
      },
      {
        name: "M2: skip fuel guard check",
        needle: "if (ga.fuel < gb.fuel) {",
        replace: "if (false) {",
        probe: async (mod) => {
          const after = deepClone(before);
          after.flows[0].securityGuards.fuel = 0;
          return mod.validatePostOptGirV2Rewrite(before, after, [{ kind: "branch_narrowing", flow: "computeSafe", block: 0, site: "g0" }]).ok === false;
        },
      },
      {
        name: "M3: skip thermal guard check",
        needle: "if (ga.thermal < gb.thermal) {",
        replace: "if (false) {",
        probe: async (mod) => {
          const after = deepClone(before);
          after.flows[0].securityGuards.thermal = 0;
          return mod.validatePostOptGirV2Rewrite(before, after, [{ kind: "branch_narrowing", flow: "computeSafe", block: 0, site: "g0" }]).ok === false;
        },
      },
      {
        name: "M4: skip ct_pq constant-time guard check",
        needle: "if (ga.ct < gb.ct) {",
        replace: "if (false) {",
        probe: async (mod) => {
          const after = deepClone(before);
          after.flows[0].v2Nodes = after.flows[0].v2Nodes.filter(n => n.family !== "ct_pq"); after.flows[0].securityGuards.constantTime = 0;
          return mod.validatePostOptGirV2Rewrite(before, after, [{ kind: "branch_narrowing", flow: "computeSafe", block: 0, site: "g0" }]).ok === false;
        },
      },
      {
        name: "M5: skip budget monotonicity check",
        needle: "ea.fuel > eb.fuel ||",
        replace: "false ||",
        probe: async (mod) => {
          const after = deepClone(before);
          after.budgetEnvelope.fuel = before.budgetEnvelope.fuel + 50;
          return mod.validatePostOptGirV2Rewrite(before, after, [{ kind: "branch_narrowing", scope: "program", site: "budget" }]).ok === false;
        },
      },
      {
        name: "M6: allow unwitnessed flow mutation",
        needle: "if (!sameCanonical(fb, fa) && !witnessedFlows[fb.name]) {",
        replace: "if (false) {",
        probe: async (mod) => {
          const after = deepClone(before);
          after.flows[1].v2Nodes.push({ family: "refined_arith_bitops", isPureOnly: 1, hasRequiredProof: 1, hasScrubOnAllExits: 0, hasValidBudget: 1, isAcyclicLink: 1 });
          return mod.validatePostOptGirV2Rewrite(before, after, [{ kind: "sroa", flow: "computeSafe", block: 0, slot: "slot0" }]).ok === false;
        },
      },
      {
        name: "M7: allow mixed witness kinds in one pass",
        needle: "else if (kindCode !== firstKindCode) {",
        replace: "else if (false) {",
        probe: async (mod) => {
          const after = deepClone(before);
          after.flows[0].blocks[0].ops = ["load_slot0_f0", "add_i32"];
          return mod.validatePostOptGirV2Rewrite(before, after, [
            { kind: "sroa", flow: "computeSafe", block: 0, slot: "slot0" },
            { kind: "inline", flow: "computeSafe", block: 0, inst: "call0" },
          ]).ok === false;
        },
      },
      {
        name: "M8: bypass VerifiedUnit HMAC authenticity check",
        needle: "if (actualBuf.length === 32 && expectedBuf.length === 32 && crypto.timingSafeEqual(actualBuf, expectedBuf)) {",
        replace: "if (true) {",
        probe: async (mod) => {
          const minted = mod.validatePostOptGirV2Rewrite(before, before, [{ kind: "identity" }], { backendTarget: "wasm-standalone" });
          const forged = { ...minted.verifiedUnit, hmac: "0".repeat(64) };
          return mod.verifyBackendGirV2Unit(forged, { expectedAfterHash: minted.afterHash, expectedBackendTarget: "wasm-standalone" }).ok === false;
        },
      },
      {
        name: "M9: bypass VerifiedUnit afterHash binding check",
        needle: "if (isValidSha256Prefixed(expectedAfterHash) && unit.afterHash === expectedAfterHash) {",
        replace: "if (true) {",
        probe: async (mod) => {
          const minted = mod.validatePostOptGirV2Rewrite(before, before, [{ kind: "identity" }], { backendTarget: "wasm-standalone" });
          return mod.verifyBackendGirV2Unit(minted.verifiedUnit, { expectedAfterHash: "sha256:" + "9".repeat(64), expectedBackendTarget: "wasm-standalone" }).ok === false;
        },
      },
      {
        name: "M10: bypass VerifiedUnit backendTarget binding check",
        needle: "if (expectedCode >= 1 && unit.backendTarget === expectedBackendTarget) {",
        replace: "if (true) {",
        probe: async (mod) => {
          const minted = mod.validatePostOptGirV2Rewrite(before, before, [{ kind: "identity" }], { backendTarget: "wasm-standalone" });
          return mod.verifyBackendGirV2Unit(minted.verifiedUnit, { expectedAfterHash: minted.afterHash, expectedBackendTarget: "cranelift-aot" }).ok === false;
        },
      },
      {
        name: "M11: allow missing VerifiedUnit when allowFreshIdentity is false",
        needle: "if (postOptRewrite === undefined && verifiedUnit === undefined && allowFreshIdentity !== true) {",
        replace: "if (false) {",
        probe: async (mod) => {
          return mod.admitBoundBackendGirV2({ canonicalGirV2: before, backendTarget: "gir", allowFreshIdentity: false }).ok === false;
        },
      },
      {
        name: "M12: skip declaredHashes emittedMatchK3 binding in admitBoundBackendGirV2",
        needle: "if (normalizeDeclaredDigest(declared) !== emittedHash) emittedMatchK3 = -1;",
        replace: "if (false) emittedMatchK3 = -1;",
        probe: async (mod) => {
          const minted = mod.validatePostOptGirV2Rewrite(before, before, [{ kind: "identity" }], { backendTarget: "gir" });
          return mod.admitBoundBackendGirV2({
            canonicalGirV2: before,
            verifiedUnit: minted.verifiedUnit,
            declaredHashes: ["sha256:" + "9".repeat(64)],
            backendTarget: "gir",
          }).ok === false;
        },
      },
      {
        name: "M13: allow cachedAuthorization in admitBoundBackendGirV2",
        needle: "const freshVerificationK3 = input.cachedAuthorization ? -1 : checkFreshBackendAuthorizationK3(requestOptions, postOptRewrite);",
        replace: "const freshVerificationK3 = 1;",
        probe: async (mod) => {
          const minted = mod.validatePostOptGirV2Rewrite(before, before, [{ kind: "identity" }], { backendTarget: "gir" });
          return mod.admitBoundBackendGirV2({
            canonicalGirV2: before,
            verifiedUnit: minted.verifiedUnit,
            backendTarget: "gir",
            cachedAuthorization: true,
          }).ok === false;
        },
      },
      {
        name: "M14: bypass verifyReleasedBackendGirV2 final bound gate",
        needle: "const verdict = policy.pogvBoundBackendGateK3(match, check.ok ? 1 : check.verdict, match, 1, 1);",
        replace: "const verdict = 1;",
        probe: async (mod) => {
          const minted = mod.validatePostOptGirV2Rewrite(before, before, [{ kind: "identity" }], { backendTarget: "gir" });
          const altered = deepClone(before);
          altered.flows[0].name = "alteredFlow";
          return mod.verifyReleasedBackendGirV2(minted.verifiedUnit, altered, "gir").ok === false;
        },
      },
    ];

    let killed = 0;
    for (let i = 0; i < mutants.length; i++) {
      const m = mutants[i];
      assert.ok(originalHost.includes(m.needle), "needle missing for " + m.name);
      const mutated = originalHost.replace(m.needle, m.replace);
      fs.writeFileSync(hostPath, mutated, "utf8");
      const modUrl = pathToFileURL(hostPath).href + "?mut=" + i + "-" + Date.now();
      const mod = await import(modUrl);
      const held = await m.probe(mod);
      assert.equal(held, false, "SURVIVING MUTANT: " + m.name);
      killed += 1;
      fs.writeFileSync(hostPath, originalHost, "utf8");
    }
    assert.equal(killed, 14);
    assert.ok(validRes.ok);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
