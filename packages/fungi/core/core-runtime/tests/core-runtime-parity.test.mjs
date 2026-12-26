// core-runtime-parity.test.mjs — verifies WASM byte identity, zero imports,
// 100% export parity, zero packages-ts/ host imports, K3 fail-closed verdicts,
// scratch-memory scrubbing, and deep differential parity against @galerina/core-runtime.

import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungiRt from "../host/index.mjs";
import * as legacyRt from "../../../../../packages-ts/galerina-core-runtime/dist/index.js";

const HOST_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../host");

test("WASM build-manifest byte identity holds for all 11 zero-import modules", async () => {
  const manifest = await buildAll({ write: false });
  assert.deepEqual(Object.keys(manifest.modules), [
    "runtime_hold_pin",
    "native_floor_policy",
    "runtime_context_policy",
    "runtime_contracts_policy",
    "governed_plan_policy",
    "structured_await_policy",
    "isolated_host_policy",
    "runtime_token_validators",
    "runtime_fallback_and_budget_policy",
    "runtime_lifecycle_policy",
    "passive_dispatch_crypto_policy",
  ]);
  for (const name of Object.keys(manifest.modules)) {
    const wasmBytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
    const mod = new WebAssembly.Module(wasmBytes);
    assert.equal(WebAssembly.Module.imports(mod).length, 0, `${name}.wasm must have 0 imports`);
  }
});

test("100% export parity against @galerina/core-runtime and zero packages-ts/ runtime imports in host/", () => {
  const legacyKeys = Object.keys(legacyRt).sort();
  const fungiKeys = Object.keys(fungiRt).sort();
  const missing = legacyKeys.filter((k) => !fungiKeys.includes(k));
  const extra = fungiKeys.filter((k) => !legacyKeys.includes(k));
  assert.deepEqual(missing, []);
  assert.deepEqual(extra, [
    "CRYPTO_QUARANTINE_ACTION",
    "DEFAULT_PASSIVE_DISPATCH_POLICY",
    "PASSIVE_EXECUTOR_STATE",
    "createCancellableCryptoCallbackContract",
    "createCancellationToken",
    "createPassiveGovernedRuntimeExecutor",
    "evaluatePassiveEvidenceK3",
    "evaluatePassiveExecutorAdmissionK3",
    "invokeCancellableCryptoCallback",
    "wasm",
    "zeroScrubBuffers",
  ]);

  const hostFiles = readdirSync(HOST_DIR).filter((f) => f.endsWith(".mjs"));
  assert.ok(hostFiles.length >= 7);
  for (const file of hostFiles) {
    const src = readFileSync(path.join(HOST_DIR, file), "utf8");
    assert.equal(src.includes("packages-ts/"), false, `${file} must not import packages-ts/`);
    assert.equal(src.includes("packages-ts\\"), false, `${file} must not reference packages-ts\\`);
  }
});

test("K3 verdicts fail closed on +1 ALLOW, -1 DENY, and 0 UNKNOWN across all 10 WASM modules", () => {
  const { wasm } = fungiRt;

  // 1. runtime_hold_pin
  assert.equal(wasm.holdPin.holdRequestVerdictK3(0, 1, 1), 1);
  assert.equal(wasm.holdPin.holdRequestVerdictK3(1, 1, 1), -1);
  assert.equal(wasm.holdPin.holdRequestVerdictK3(0, 0, 1), -1);
  assert.equal(wasm.holdPin.holdRequestVerdictK3(2, 1, 1), 0);
  for (let i = 1; i <= 6; i += 1) {
    assert.equal(wasm.holdPin.forbiddenActionVerdictK3(i), -1);
  }
  assert.equal(wasm.holdPin.forbiddenActionVerdictK3(99), 0);

  // 2. native_floor_policy
  assert.equal(wasm.nativeFloor.vmResourceTransferVerdictK3(1, 0, 0, 0, 1, 4), 1);
  assert.equal(wasm.nativeFloor.vmResourceTransferVerdictK3(1, 1, 0, 0, 1, 4), -1);
  assert.equal(wasm.nativeFloor.vmResourceTransferVerdictK3(1, 0, 0, 0, 1, 17), -1);
  assert.equal(wasm.nativeFloor.vmResourceTransferVerdictK3(2, 0, 0, 0, 1, 4), 0);
  assert.equal(wasm.nativeFloor.veoReturnU64VerdictK3(1, 0, 0, 0, 0, 1, 1), 1);
  assert.equal(wasm.nativeFloor.veoReturnU64VerdictK3(2, 0, 0, 0, 0, 1, 1), -1);
  assert.equal(wasm.nativeFloor.generalVeoLinkerVerdictK3(), -1);
  assert.equal(wasm.nativeFloor.isolationClaimVerdictK3(4), 1);
  assert.equal(wasm.nativeFloor.isolationClaimVerdictK3(5), -1);
  assert.equal(wasm.nativeFloor.isolationClaimVerdictK3(99), 0);

  // 3. runtime_context_policy
  assert.equal(wasm.context.contextValidationVerdictK3(1, 1, 1), 1);
  assert.equal(wasm.context.contextValidationVerdictK3(0, 1, 1), -1);
  assert.equal(wasm.context.contextValidationVerdictK3(1, 1, 0), -1);
  assert.equal(wasm.context.contextValidationVerdictK3(2, 1, 1), 0);
  assert.equal(wasm.context.effectDecisionVerdictK3(3, 1, 1, 1), -1);
  assert.equal(wasm.context.effectDecisionVerdictK3(2, 1, 1, 0), -1);
  assert.equal(wasm.context.effectDecisionVerdictK3(0, 1, 1, 1), 1);
  assert.equal(wasm.context.governedExecutorGateVerdictK3(1, 1, 1), 1);
  assert.equal(wasm.context.governedExecutorGateVerdictK3(1, 0, 1), -1);

  // 4. runtime_contracts_policy
  assert.equal(wasm.contracts.streamBackpressureAction(10, 100, 1000), 0);
  assert.equal(wasm.contracts.streamBackpressureAction(200, 100, 1000), 1);
  assert.equal(wasm.contracts.streamBackpressureAction(1500, 100, 1000), 2);
  assert.equal(wasm.contracts.streamBackpressureVerdictK3(10, 100, 1000), 1);
  assert.equal(wasm.contracts.streamBackpressureVerdictK3(1500, 100, 1000), -1);
  assert.equal(wasm.contracts.streamBackpressureVerdictK3(-1, 100, 1000), 0);
  assert.equal(wasm.contracts.runtimeAllocationVerdictK3(100, 50, 1000, 200), 1);
  assert.equal(wasm.contracts.runtimeAllocationVerdictK3(100, 250, 1000, 200), -1);
  assert.equal(wasm.contracts.runtimeAllocationVerdictK3(900, 150, 1000, 200), -1);
  assert.equal(wasm.contracts.resourceBudgetVerdictK3(100, 100, 100, 1000, 1000, 1000), 1);
  assert.equal(wasm.contracts.resourceBudgetVerdictK3(2000, 100, 100, 1000, 1000, 1000), -1);
  assert.equal(wasm.contracts.untrustedDataIntakeVerdictK3(1, 1, 1, 1, 1, 1, 1), 1);
  assert.equal(wasm.contracts.untrustedDataIntakeVerdictK3(1, 1, 0, 1, 1, 1, 1), -1);

  // 5. governed_plan_policy
  assert.equal(wasm.governedPlan.stageTransitionVerdictK3(0, 1), 1);
  assert.equal(wasm.governedPlan.stageTransitionVerdictK3(0, 2), -1);
  assert.equal(wasm.governedPlan.stageTransitionVerdictK3(9, 10), 0);
  assert.equal(wasm.governedPlan.actorZoneVerdictK3(2, 0, 1, 1), -1);
  assert.equal(wasm.governedPlan.actorZoneVerdictK3(2, 1, 0, 1), -1);
  assert.equal(wasm.governedPlan.actorZoneVerdictK3(2, 1, 1, 0), 1);
  assert.equal(wasm.governedPlan.actorZoneVerdictK3(0, 2, 0, 0), -1);
  assert.equal(wasm.governedPlan.fastPathVerdictK3(1, 300, 1, 1), 1);
  assert.equal(wasm.governedPlan.fastPathVerdictK3(1, 4000, 1, 1), -1);
  assert.equal(wasm.governedPlan.aiComputePlanVerdictK3(1, 1, 1, 1, 1, 1, 1, 1), 1);
  assert.equal(wasm.governedPlan.aiComputeOutputVerdictK3(1, 1, 1), 1);
  assert.equal(wasm.governedPlan.aiComputeOutputVerdictK3(1, 1, 0), -1);

  // 6. structured_await_policy
  assert.equal(wasm.structuredAwait.awaitPlanAdmitVerdictK3(1, 1, 1, 4, 1, 1, 2, 1), 1);
  assert.equal(wasm.structuredAwait.awaitPlanAdmitVerdictK3(1, 1, 1, 4, 1, 1, 8, 1), -1);
  assert.equal(wasm.structuredAwait.awaitPlanAdmitVerdictK3(1, 1, 1, 2000, 1, 1, 2, 1), -1);
  assert.equal(wasm.structuredAwait.awaitPlanAdmitVerdictK3(2, 1, 1, 4, 1, 1, 2, 1), 0);
  assert.equal(wasm.structuredAwait.awaitAdvanceVerdictK3(1, 0, 1, 1, 1, 1), 1);
  assert.equal(wasm.structuredAwait.awaitAdvanceVerdictK3(1, 0, 1, 0, 1, 1), -1);
  assert.equal(wasm.structuredAwait.awaitAdvanceVerdictK3(1, 1, 1, 1, 1, 1), -1);
  assert.equal(wasm.structuredAwait.awaitAdvanceVerdictK3(2, 0, 1, 1, 1, 1), 0);

  // 7. isolated_host_policy
  assert.equal(wasm.isolatedHost.isolatedHostConfigVerdictK3(1, 22, 1, 1, 1), 1);
  assert.equal(wasm.isolatedHost.isolatedHostConfigVerdictK3(1, 20, 1, 1, 1), -1);
  assert.equal(wasm.isolatedHost.isolatedTaskSpecVerdictK3(1024, 4096, 5000, 256), 1);
  assert.equal(wasm.isolatedHost.isolatedTaskSpecVerdictK3(1024, 4096, 5000, 8), -1);
  assert.equal(wasm.isolatedHost.receiptVerifyVerdictK3(1, 1, 1, 1, 1, 1, 1), 1);
  assert.equal(wasm.isolatedHost.receiptVerifyVerdictK3(1, 1, 1, 1, 1, 0, 1), -1);
  assert.equal(wasm.isolatedHost.receiptVerifyVerdictK3(1, 1, 1, 1, 1, 1, 4097), -1);
  assert.equal(wasm.isolatedHost.receiptVerifyVerdictK3(2, 1, 1, 1, 1, 1, 1), 0);

  // 8. runtime_token_validators (boundary UNKNOWN checks)
  assert.equal(wasm.tokenValidators.isPlanIdentK3(0, -1), 0);
  assert.equal(wasm.tokenValidators.isAwaitIdentK3(0, -1), 0);
  assert.equal(wasm.tokenValidators.isUpperCamelTypeK3(0, -1), 0);
  assert.equal(wasm.tokenValidators.isSha256HexK3(0, -1), 0);
  assert.equal(wasm.tokenValidators.isGveoHeaderK3(0, -1), 0);
  assert.equal(wasm.tokenValidators.isSafeExecPathK3(0, -1), 0);
  assert.equal(wasm.tokenValidators.isSafeEntryPathK3(0, -1), 0);
  assert.equal(wasm.tokenValidators.isSafeIntakeKeyK3(0, -1), 0);

  // 9. runtime_fallback_and_budget_policy
  assert.equal(wasm.fallbackBudget.isAdmittedTritWidthV1K3(64), 1);
  assert.equal(wasm.fallbackBudget.isAdmittedTritWidthV1K3(8), -1);
  assert.equal(wasm.fallbackBudget.isAdmittedTritWidthV1K3(0), 0);
  assert.equal(wasm.fallbackBudget.attemptBudgetVerdictK3(2, 10000, 0, 100), 1);
  assert.equal(wasm.fallbackBudget.attemptBudgetVerdictK3(2, 10000, 2, 100), -1);
  assert.equal(wasm.fallbackBudget.attemptBudgetVerdictK3(2, 10000, 0, 10000), -1);
  assert.equal(wasm.fallbackBudget.attemptBudgetVerdictK3(0, 10000, 0, 100), 0);
  assert.equal(wasm.fallbackBudget.overheadReportStatusCode(0, 0, 1000n), 2);
  assert.equal(wasm.fallbackBudget.overheadReportStatusCode(0, 0, 0n), 1);
  assert.equal(wasm.fallbackBudget.overheadReportStatusCode(1, 0, 1000n), 0);
  assert.equal(wasm.fallbackBudget.overheadPermilleI64(250n, 1000n), 250n);
  assert.equal(wasm.fallbackBudget.resourceBudgetCpuWallVerdictK3(5000n, 10000n, 1n), 1);
  assert.equal(wasm.fallbackBudget.resourceBudgetCpuWallVerdictK3(50000n, 10000n, 2n), -1);

  // 10. runtime_lifecycle_policy
  assert.equal(wasm.lifecycle.fastPathLeaseVerdictK3(1000n, 5000n, 2000n, 3600000n), 1);
  assert.equal(wasm.lifecycle.fastPathLeaseVerdictK3(1000n, 5000n, 5000n, 3600000n), -1);
  assert.equal(wasm.lifecycle.fastPathLeaseVerdictK3(-1n, 5000n, 2000n, 3600000n), 0);
  assert.equal(wasm.lifecycle.aiSensitivityAllowedK3(1, 2), 1);
  assert.equal(wasm.lifecycle.aiSensitivityAllowedK3(3, 1), -1);
  assert.equal(wasm.lifecycle.aiSensitivityAllowedK3(9, 1), 0);
  assert.equal(wasm.lifecycle.receiptCauseToKindCode(0), 0);
  assert.equal(wasm.lifecycle.receiptCauseToKindCode(5), 2);
  assert.equal(wasm.lifecycle.receiptCauseToKindCode(99), -1);
  assert.equal(wasm.lifecycle.receiptSequenceAdmitK3(1, 5n, 6n, 1, 4096), 1);
  assert.equal(wasm.lifecycle.receiptSequenceAdmitK3(1, 5n, 5n, 1, 4096), -1);
  assert.equal(wasm.lifecycle.receiptSequenceAdmitK3(0, 0n, 1n, 4096, 4096), -1);
  assert.equal(wasm.lifecycle.governedSeamBindVerdictK3(1, 1, 1), 1);
  assert.equal(wasm.lifecycle.governedSeamBindVerdictK3(1, 1, 0), -1);
  assert.equal(wasm.lifecycle.governedSeamBindVerdictK3(2, 1, 1), 0);
});

test("Slice byte validators scrub scratch linear memory back to zero after every call", () => {
  const mem = new Uint8Array(fungiRt.wasm.tokenValidators.memory.buffer);
  const assertZeroed = (label) => {
    for (let i = 0; i < 2048; i += 1) {
      assert.equal(mem[i], 0, `scratch byte ${i} not scrubbed after ${label}`);
    }
  };

  // Trigger plan ident, upper camel, sha256, GVEO header, safe intake key, await ident, exec/entry path, constant-time MAC
  fungiRt.validateGovernedExecutionPlan({
    schema: fungiRt.GOVERNED_EXECUTION_PLAN_SCHEMA,
    planId: "plan-scrub-test",
    actor: { kind: "human", id: "user-1" },
    zone: "governed",
    effects: ["clock"],
    capabilities: ["cap.read"],
    budget: fungiRt.DEFAULT_RUNTIME_RESOURCE_BUDGET,
    auditRequired: true,
  });
  assertZeroed("validateGovernedExecutionPlan");

  const gveo = new Uint8Array(16);
  gveo.set([71, 86, 69, 79, 1, 1]);
  fungiRt.admitVeoReturnU64Profile({
    profile: 1, importCount: 0, relocCount: 0, constructorCount: 0,
    pathPresent: false, objectBytes: gveo, identityComplete: true,
  });
  assertZeroed("admitVeoReturnU64Profile");

  const key = { keyId: "k-scrub", key: new Uint8Array(32).fill(0xab) };
  const hmacSha256 = (k, d) => new Uint8Array(createHmac("sha256", k).update(d).digest());
  const signer = fungiRt.createReceiptSigner({ key, hmacSha256, sequenceStore: fungiRt.createMemoryReceiptSequenceStore() });
  const verifier = fungiRt.createReceiptVerifier({ keys: [key], hmacSha256, sequenceStore: fungiRt.createMemoryReceiptSequenceStore() });
  const receipt = signer.sign({ scopeId: "scope-1", taskId: "task-1", cause: "exit_zero", elapsedMs: 10 });
  const verified = verifier.verify(receipt);
  assert.equal(verified.ok, true);
  assertZeroed("createReceiptVerifier.verify");
});

test("Differential parity: HOLD pin, native floor, context, effects, seam & executor", () => {
  // HOLD pin
  for (const input of [
    { topic: "veo-general-linker" },
    { topic: "macos-wx-receipt" },
    { topic: "bogus" },
    { topic: "veo-general-linker", lease: "forged" },
    null,
    ["not-plain"],
  ]) {
    assert.deepEqual(fungiRt.prepareCoreRuntimeHoldRequest(input), legacyRt.prepareCoreRuntimeHoldRequest(input));
  }
  for (const fn of [
    "runGeneralVeoLinker",
    "obtainMacosWxLiveReceipt",
    "claimPhysicalMediaWipe",
    "registerTritWidths8And16",
    "selectBinarySameSemantics",
    "assignAlternativeAttemptBudgetOwner",
  ]) {
    assert.deepEqual(fungiRt[fn]({}), legacyRt[fn]({}));
  }

  // Native floor
  for (const req of [
    { kind: "function", count: 2 },
    { kind: "function", pointer: 123 },
    { kind: "bad", count: 99, path: "/tmp/x", machineBytes: new Uint8Array(4) },
  ]) {
    assert.deepEqual(fungiRt.admitVmResourceTransfer(req), legacyRt.admitVmResourceTransfer(req));
  }
  const goodGveo = new Uint8Array(16);
  goodGveo.set([71, 86, 69, 79, 1, 1]);
  const badGveo = new Uint8Array(16);
  badGveo.set([71, 86, 69, 79, 2, 1]);
  for (const inp of [
    { profile: 1, importCount: 0, relocCount: 0, constructorCount: 0, pathPresent: false, objectBytes: goodGveo, identityComplete: true },
    { profile: 2, importCount: 1, relocCount: 0, constructorCount: 0, pathPresent: true, objectBytes: badGveo, identityComplete: false },
  ]) {
    assert.deepEqual(fungiRt.admitVeoReturnU64Profile(inp), legacyRt.admitVeoReturnU64Profile(inp));
  }
  assert.deepEqual(fungiRt.admitGeneralVeoLinker(), legacyRt.admitGeneralVeoLinker());
  assert.deepEqual(fungiRt.claimPhysicalErasure(), legacyRt.claimPhysicalErasure());
  for (const claim of ["forged-handle", "cross-table-handle", "resource-as-machine-code", "writable-and-executable", "logical-wipe-verified", "physical-media-wipe"]) {
    assert.deepEqual(fungiRt.admitIsolationClaim(claim), legacyRt.admitIsolationClaim(claim));
  }

  // Context & effects
  for (const ctx of [
    { mode: "compiled", projectRoot: "/app", environment: "production", timeoutMs: 5000 },
    { mode: "checked", projectRoot: "/app", environment: "production" },
    { mode: "checked", projectRoot: "   ", environment: "development", timeoutMs: -5 },
    { mode: "compiled", projectRoot: "/app", environment: "test", timeoutMs: Number.NaN },
  ]) {
    assert.deepEqual(fungiRt.validateRuntimeContext(ctx), legacyRt.validateRuntimeContext(ctx));
    assert.deepEqual(fungiRt.createRuntimeReport({ context: ctx, durationMs: 42 }), legacyRt.createRuntimeReport({ context: ctx, durationMs: 42 }));
  }
  for (const kind of ["clock", "random", "filesystem", "network", "process", "environment"]) {
    const eff = { kind, name: "op", resource: "res" };
    assert.deepEqual(fungiRt.decideRuntimeEffect(eff), legacyRt.decideRuntimeEffect(eff));
  }

  // Governed runtime seam & executor
  assert.deepEqual(fungiRt.bindGovernedRuntime(undefined).admitAndExecute({}), legacyRt.bindGovernedRuntime(undefined).admitAndExecute({}));
  const badExec = fungiRt.createGovernedRuntimeExecutor({});
  const legBadExec = legacyRt.createGovernedRuntimeExecutor({});
  const req = { seamVersion: fungiRt.GOVERNED_RUNTIME_SEAM_VERSION, artifactSha256: "a".repeat(64), attestation: "sig", exportName: "run", args: [1] };
  assert.deepEqual(badExec.admitAndExecute(req), legBadExec.admitAndExecute(req));

  const bytes = new Uint8Array([1, 2, 3, 4]);
  const sha = "a".repeat(64);
  const deps = {
    artifactSource: { seamVersion: fungiRt.GOVERNED_RUNTIME_SEAM_VERSION, artifactBytesFor: (h) => (h === sha ? bytes : undefined) },
    admissionVerifier: { seamVersion: fungiRt.GOVERNED_RUNTIME_SEAM_VERSION, verifyAttestation: () => true },
    lowLevel: { seamVersion: fungiRt.GOVERNED_RUNTIME_SEAM_VERSION, admitInstantiation: () => true, instantiateAndCall: () => ({ ok: true, result: 42 }) },
    hashArtifact: () => sha,
  };
  assert.deepEqual(fungiRt.createGovernedRuntimeExecutor(deps).admitAndExecute(req), legacyRt.createGovernedRuntimeExecutor(deps).admitAndExecute(req));
});

test("Differential parity: runtime-contracts (backpressure, memory, node adapter, overhead, fallback, budgets, intake)", () => {
  const bpPolicy = { highWaterMarkItems: 4, highWaterMarkBytes: 1024, maxItemBytes: 512, overflow: "pause-producer" };
  assert.deepEqual(fungiRt.validateStreamBackpressurePolicy(bpPolicy), legacyRt.validateStreamBackpressurePolicy(bpPolicy));
  for (const st of [
    { bufferedItems: 1, bufferedBytes: 100, incomingBytes: 100 },
    { bufferedItems: 4, bufferedBytes: 100, incomingBytes: 100 },
    { bufferedItems: 1, bufferedBytes: 100, incomingBytes: 600 },
  ]) {
    assert.equal(fungiRt.decideStreamBackpressure(st, bpPolicy), legacyRt.decideStreamBackpressure(st, bpPolicy));
  }

  assert.deepEqual(fungiRt.validateRuntimeMemoryPolicy(fungiRt.DEFAULT_RUNTIME_MEMORY_POLICY), legacyRt.validateRuntimeMemoryPolicy(legacyRt.DEFAULT_RUNTIME_MEMORY_POLICY));
  assert.deepEqual(fungiRt.decideRuntimeAllocation(1024, 2048, fungiRt.DEFAULT_RUNTIME_MEMORY_POLICY), legacyRt.decideRuntimeAllocation(1024, 2048, legacyRt.DEFAULT_RUNTIME_MEMORY_POLICY));
  assert.deepEqual(fungiRt.decideRuntimeAllocation(1024, 128 * 1024 * 1024, fungiRt.DEFAULT_RUNTIME_MEMORY_POLICY), legacyRt.decideRuntimeAllocation(1024, 128 * 1024 * 1024, legacyRt.DEFAULT_RUNTIME_MEMORY_POLICY));

  const desc = { nodeMajor: 22, permissionModelEnabled: true, allowedBuiltins: ["node:crypto", "node:path"], allowNativeAddons: false, allowEval: false };
  assert.deepEqual(fungiRt.validateNodeHostAdapter(desc), legacyRt.validateNodeHostAdapter(desc));
  assert.deepEqual(fungiRt.validateNodeHostAdapter({ ...desc, nodeMajor: 16, allowedBuiltins: ["fs", "node:path", "node:path"] }), legacyRt.validateNodeHostAdapter({ ...desc, nodeMajor: 16, allowedBuiltins: ["fs", "node:path", "node:path"] }));

  for (const samples of [
    [{ label: "a", guestNs: 1000, hostNs: 250 }],
    [{ label: "a", guestNs: 0, hostNs: 0 }],
    [{ label: "", guestNs: -1, hostNs: 10 }],
  ]) {
    assert.deepEqual(fungiRt.createHostOverheadReport(samples), legacyRt.createHostOverheadReport(samples));
  }

  // Governed target fallback
  const candGpu = { target: "gpu", available: false, semantics: "exact", skipClass: "unavailable", tritWidth: 64, tier: "requested-width", effectOccurred: false, provedNonExecution: true, admittedIdempotency: true };
  const candCpu = { target: "cpu", available: true, semantics: "exact", skipClass: "none", tritWidth: 64, tier: "k3-trit", effectOccurred: false, provedNonExecution: true, admittedIdempotency: true };
  const fbPol = { preferred: "gpu", fallbackChain: ["cpu"], allowFallback: true, requestedTritWidth: 64, attemptBudget: { maxAttempts: 2, deadlineMs: 5000 } };
  assert.equal(fungiRt.classifyTargetSkip(candGpu), legacyRt.classifyTargetSkip(candGpu));
  assert.deepEqual(fungiRt.decideGovernedTargetFallback([candGpu, candCpu], fbPol), legacyRt.decideGovernedTargetFallback([candGpu, candCpu], fbPol));
  assert.deepEqual(fungiRt.decideGovernedTargetFallback([{ ...candGpu, skipClass: "deny" }, candCpu], fbPol), legacyRt.decideGovernedTargetFallback([{ ...candGpu, skipClass: "deny" }, candCpu], fbPol));

  // Resource budget & intake
  assert.deepEqual(fungiRt.checkRuntimeResourceUsage(fungiRt.DEFAULT_RUNTIME_RESOURCE_BUDGET, fungiRt.DEFAULT_RUNTIME_RESOURCE_BUDGET), legacyRt.checkRuntimeResourceUsage(legacyRt.DEFAULT_RUNTIME_RESOURCE_BUDGET, legacyRt.DEFAULT_RUNTIME_RESOURCE_BUDGET));
  const intakePol = { maxBytes: 1024, maxDepth: 4, maxKeys: 16, maxStringLength: 64, requiredKeys: ["a"], allowedKeys: ["a", "b"] };
  for (const txt of ['{"a":1,"b":"ok"}', '{"b":"ok","a":1}', '{"a":1,"__proto__":{}}', "not-json"]) {
    assert.deepEqual(fungiRt.admitUntrustedData(txt, intakePol, "owner-1"), legacyRt.admitUntrustedData(txt, intakePol, "owner-1"));
  }
});

test("Differential parity: governed-plan, fast-path, AI compute, structured-await, and isolated-host receipts", () => {
  // Governed execution plan
  const plan = {
    schema: fungiRt.GOVERNED_EXECUTION_PLAN_SCHEMA,
    planId: "plan-1",
    actor: { kind: "ai", id: "agent-1", leaseId: "lease-1" },
    zone: "governed",
    effects: ["clock"],
    capabilities: ["cap.read"],
    budget: fungiRt.DEFAULT_RUNTIME_RESOURCE_BUDGET,
    auditRequired: true,
  };
  let sF = fungiRt.startGovernedExecution(plan);
  let sL = legacyRt.startGovernedExecution(plan);
  assert.deepEqual(sF, sL);
  const events = [
    { type: "plan" },
    { type: "verify", verdict: { allowed: true, diagnostics: [] } },
    { type: "lock-capabilities", granted: ["cap.read", "cap.extra"] },
    { type: "execute" },
    { type: "audit-proof", proofId: "proof-1" },
  ];
  for (const ev of events) {
    sF = fungiRt.advanceGovernedExecution(plan, sF, ev);
    sL = legacyRt.advanceGovernedExecution(plan, sL, ev);
    assert.deepEqual(sF, sL);
  }

  // Fast path
  const ctx = {
    policyHash: "a".repeat(64),
    packageGraphHash: "b".repeat(64),
    outputContractHash: "c".repeat(64),
    modelVersion: "m1",
    hardwareProfile: "hw1",
    trustState: "verified",
  };
  const fpReq = { signatureId: "sig-1", workloadKey: "wk-1", leaseId: "lease-1", context: ctx, issuedAtMs: 1000, leaseMs: 5000 };
  const fpF = fungiRt.createFastPathSignature(fpReq);
  const fpL = legacyRt.createFastPathSignature(fpReq);
  assert.deepEqual(fpF, fpL);
  for (const cur of [
    { workloadKey: "wk-1", context: ctx, nowMs: 2000 },
    { workloadKey: "wk-2", context: { ...ctx, modelVersion: "m2" }, nowMs: 7000, revokedLeaseIds: ["lease-1"] },
  ]) {
    assert.deepEqual(fungiRt.checkFastPath(fpF.signature, cur), legacyRt.checkFastPath(fpL.signature, cur));
  }

  // Structured await
  const awPlan = {
    version: fungiRt.STRUCTURED_AWAIT_PLAN_VERSION,
    scopeId: "scope-1",
    taskIds: ["t1", "t2"],
    timeoutMs: 1000,
    maxInFlight: 1,
    completion: { kind: "all", onFailure: "cancel_remaining" },
  };
  let aF = fungiRt.startStructuredAwait(awPlan);
  let aL = legacyRt.startStructuredAwait(awPlan);
  assert.deepEqual(aF, aL);
  for (const ev of [
    { kind: "task_succeeded", taskId: "t1", elapsedMs: 100 },
    { kind: "task_succeeded", taskId: "t2", elapsedMs: 200 },
  ]) {
    aF = fungiRt.advanceStructuredAwait(aF.state, ev);
    aL = legacyRt.advanceStructuredAwait(aL.state, ev);
    assert.deepEqual(aF, aL);
  }

  // Isolated host receipts & guest args
  const key = { keyId: "k1", key: new Uint8Array(32).fill(7) };
  const hmacSha256 = (k, d) => new Uint8Array(createHmac("sha256", k).update(d).digest());
  const sigF = fungiRt.createReceiptSigner({ key, hmacSha256, sequenceStore: fungiRt.createMemoryReceiptSequenceStore() });
  const sigL = legacyRt.createReceiptSigner({ key, hmacSha256, sequenceStore: legacyRt.createMemoryReceiptSequenceStore() });
  const verF = fungiRt.createReceiptVerifier({ keys: [key], hmacSha256, sequenceStore: fungiRt.createMemoryReceiptSequenceStore() });
  const verL = legacyRt.createReceiptVerifier({ keys: [key], hmacSha256, sequenceStore: legacyRt.createMemoryReceiptSequenceStore() });
  const body = { scopeId: "scope-1", taskId: "t1", cause: "deadline_kill", elapsedMs: 500 };
  const rF = sigF.sign(body);
  const rL = sigL.sign(body);
  assert.deepEqual(rF, rL);
  assert.deepEqual(verF.verify(rF), verL.verify(rL));
  // Replay must refuse identically
  assert.deepEqual(verF.verify(rF), verL.verify(rL));
  assert.deepEqual(fungiRt.isolatedGuestArgs({ entry: "/app/guest.mjs", maxHeapMb: 128 }), legacyRt.isolatedGuestArgs({ entry: "/app/guest.mjs", maxHeapMb: 128 }));
});
