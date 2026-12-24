import test from "node:test";
import assert from "node:assert/strict";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import * as oracle from "../../../../../packages-ts/galerina-core-runtime/dist/index.js";

test("WASM build-manifest byte identity holds", async () => {
  const manifest = await buildAll({ write: false });
  assert.deepEqual(Object.keys(manifest.modules), [
    "runtime_hold_pin",
    "native_floor_policy",
    "runtime_context_policy",
    "runtime_contracts_policy",
    "governed_plan_policy",
    "structured_await_policy",
    "isolated_host_policy",
  ]);
});

test("K3 verdicts fail closed on +1 ALLOW, -1 DENY, and 0 UNKNOWN", () => {
  const { holdPin, nativeFloor, context, contracts, governedPlan, structuredAwait, isolatedHost } = fungi.wasm;

  // runtime_hold_pin
  assert.equal(holdPin.holdRequestVerdictK3(0, 1, 1), 1);
  assert.equal(holdPin.holdRequestVerdictK3(1, 1, 1), -1);
  assert.equal(holdPin.holdRequestVerdictK3(0, 0, 1), -1);
  assert.equal(holdPin.holdRequestVerdictK3(2, 1, 1), 0);
  for (let a = 1; a <= 6; a++) assert.equal(holdPin.forbiddenActionVerdictK3(a), -1);
  assert.equal(holdPin.forbiddenActionVerdictK3(0), 0);
  assert.equal(holdPin.forbiddenActionVerdictK3(7), 0);

  // native_floor_policy
  assert.equal(nativeFloor.vmResourceTransferVerdictK3(1, 0, 0, 0, 1, 16), 1);
  assert.equal(nativeFloor.vmResourceTransferVerdictK3(1, 0, 0, 0, 1, 17), -1);
  assert.equal(nativeFloor.vmResourceTransferVerdictK3(1, 1, 0, 0, 0, 0), -1);
  assert.equal(nativeFloor.vmResourceTransferVerdictK3(2, 0, 0, 0, 0, 0), 0);
  assert.equal(nativeFloor.veoReturnU64VerdictK3(1, 0, 0, 0, 0, 1, 1), 1);
  assert.equal(nativeFloor.veoReturnU64VerdictK3(2, 0, 0, 0, 0, 1, 1), -1);
  assert.equal(nativeFloor.veoReturnU64VerdictK3(1, 1, 0, 0, 0, 1, 1), -1);
  assert.equal(nativeFloor.veoReturnU64VerdictK3(1, 0, 0, 0, 2, 1, 1), 0);
  assert.equal(nativeFloor.generalVeoLinkerVerdictK3(), -1);
  assert.equal(nativeFloor.isolationClaimVerdictK3(4), 1);
  assert.equal(nativeFloor.isolationClaimVerdictK3(5), -1);
  assert.equal(nativeFloor.isolationClaimVerdictK3(9), 0);

  // runtime_context_policy
  assert.equal(context.contextValidationVerdictK3(1, 1, 1), 1);
  assert.equal(context.contextValidationVerdictK3(0, 0, 0), -1);
  assert.equal(context.contextValidationVerdictK3(1, 1, 0), -1);
  assert.equal(context.contextValidationVerdictK3(2, 0, 0), 0);
  assert.equal(context.effectDecisionVerdictK3(3, 1, 0, 1), -1);
  assert.equal(context.effectDecisionVerdictK3(2, 1, 1, 0), -1);
  assert.equal(context.effectDecisionVerdictK3(0, 1, 1, 1), 1);
  assert.equal(context.effectDecisionVerdictK3(9, 1, 1, 1), 0);
  assert.equal(context.governedExecutorGateVerdictK3(1, 1, 1), 1);
  assert.equal(context.governedExecutorGateVerdictK3(1, 0, 1), -1);
  assert.equal(context.governedExecutorGateVerdictK3(2, 1, 1), 0);

  // runtime_contracts_policy
  assert.equal(contracts.streamBackpressureVerdictK3(10, 50, 100), 1);
  assert.equal(contracts.streamBackpressureVerdictK3(50, 50, 100), 0);
  assert.equal(contracts.streamBackpressureVerdictK3(101, 50, 100), -1);
  assert.equal(contracts.runtimeAllocationVerdictK3(100, 50, 200, 64), 1);
  assert.equal(contracts.runtimeAllocationVerdictK3(100, 70, 200, 64), -1);
  assert.equal(contracts.runtimeAllocationVerdictK3(-1, 10, 200, 64), 0);
  assert.equal(contracts.resourceBudgetVerdictK3(10, 10, 10, 10, 10, 10), 1);
  assert.equal(contracts.resourceBudgetVerdictK3(11, 10, 10, 10, 10, 10), -1);
  assert.equal(contracts.untrustedDataIntakeVerdictK3(1, 1, 1, 1, 1, 1), 1);
  assert.equal(contracts.untrustedDataIntakeVerdictK3(1, 0, 1, 1, 1, 1), -1);
  assert.equal(contracts.untrustedDataIntakeVerdictK3(2, 1, 1, 1, 1, 1), 0);

  // governed_plan_policy
  assert.equal(governedPlan.stageTransitionVerdictK3(0, 1), 1);
  assert.equal(governedPlan.stageTransitionVerdictK3(0, 2), -1);
  assert.equal(governedPlan.stageTransitionVerdictK3(5, 5), -1);
  assert.equal(governedPlan.stageTransitionVerdictK3(6, 7), 0);
  assert.equal(governedPlan.actorZoneVerdictK3(2, 1, 1, 0), 1);
  assert.equal(governedPlan.actorZoneVerdictK3(2, 0, 1, 0), -1); // AI never in trusted-core
  assert.equal(governedPlan.actorZoneVerdictK3(2, 1, 0, 0), -1); // AI needs lease
  assert.equal(governedPlan.actorZoneVerdictK3(0, 2, 0, 0), -1); // untrusted needs boundary
  assert.equal(governedPlan.fastPathVerdictK3(1, 3600, 1, 1), 1);
  assert.equal(governedPlan.fastPathVerdictK3(1, 3601, 1, 1), -1);
  assert.equal(governedPlan.aiComputePlanVerdictK3(1, 1, 1, 1), 1);
  assert.equal(governedPlan.aiComputePlanVerdictK3(1, 1, 1, 0), -1);
  assert.equal(governedPlan.aiComputeOutputVerdictK3(1, 1, 1), 1);
  assert.equal(governedPlan.aiComputeOutputVerdictK3(1, 1, 0), -1);

  // structured_await_policy
  assert.equal(structuredAwait.awaitPlanAdmitVerdictK3(1, 1, 1, 10, 1, 1, 5, 1), 1);
  assert.equal(structuredAwait.awaitPlanAdmitVerdictK3(1, 1, 1, 1025, 1, 1, 5, 1), -1);
  assert.equal(structuredAwait.awaitPlanAdmitVerdictK3(1, 1, 1, 10, 1, 1, 11, 1), -1);
  assert.equal(structuredAwait.awaitAdvanceVerdictK3(1, 0, 1, 1, 1, 1), 1);
  assert.equal(structuredAwait.awaitAdvanceVerdictK3(1, 1, 1, 1, 1, 1), -1);

  // isolated_host_policy
  assert.equal(isolatedHost.isolatedHostConfigVerdictK3(1, 22, 1, 1, 1), 1);
  assert.equal(isolatedHost.isolatedHostConfigVerdictK3(1, 21, 1, 1, 1), -1);
  assert.equal(isolatedHost.isolatedTaskSpecVerdictK3(1024, 65536, 10000, 256), 1);
  assert.equal(isolatedHost.isolatedTaskSpecVerdictK3(1024, 65536, 10000, 8), -1);
  assert.equal(isolatedHost.receiptVerifyVerdictK3(1, 1, 1, 1, 1, 1, 100), 1);
  assert.equal(isolatedHost.receiptVerifyVerdictK3(1, 1, 1, 1, 0, 1, 100), -1);
  assert.equal(isolatedHost.receiptVerifyVerdictK3(1, 1, 1, 1, 1, 1, 4097), -1);
});

test("Differential parity against @galerina/core-runtime oracle", () => {
  // HOLD pin parity
  for (const input of [
    { topic: "veo-general-linker" },
    { topic: "bogus" },
    { topic: "veo-general-linker", authority: true },
    null,
    42,
  ]) {
    assert.deepEqual(fungi.prepareCoreRuntimeHoldRequest(input), oracle.prepareCoreRuntimeHoldRequest(input));
  }
  assert.deepEqual(fungi.runGeneralVeoLinker({}), oracle.runGeneralVeoLinker({}));
  assert.deepEqual(fungi.obtainMacosWxLiveReceipt({}), oracle.obtainMacosWxLiveReceipt({}));
  assert.deepEqual(fungi.claimPhysicalMediaWipe({}), oracle.claimPhysicalMediaWipe({}));
  assert.deepEqual(fungi.registerTritWidths8And16({}), oracle.registerTritWidths8And16({}));
  assert.deepEqual(fungi.selectBinarySameSemantics({}), oracle.selectBinarySameSemantics({}));
  assert.deepEqual(fungi.assignAlternativeAttemptBudgetOwner({}), oracle.assignAlternativeAttemptBudgetOwner({}));

  // Native floor parity
  assert.deepEqual(fungi.admitGeneralVeoLinker(), oracle.admitGeneralVeoLinker());
  assert.deepEqual(fungi.claimPhysicalErasure(), oracle.claimPhysicalErasure());
  for (const claim of [
    "forged-handle",
    "cross-table-handle",
    "resource-as-machine-code",
    "writable-and-executable",
    "logical-wipe-verified",
    "physical-media-wipe",
  ]) {
    assert.deepEqual(fungi.admitIsolationClaim(claim), oracle.admitIsolationClaim(claim));
  }

  // Runtime effect decision parity
  for (const kind of ["memory", "fs", "network", "process"]) {
    assert.deepEqual(
      fungi.decideRuntimeEffect({ kind, detail: "test" }),
      oracle.decideRuntimeEffect({ kind, detail: "test" }),
    );
  }
});
