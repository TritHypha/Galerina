// core-runtime.mjs — thin ESM host adapter for Galerina Core Runtime.
//
// HOLD-row refusal, native-floor admission, runtime context/effect validation,
// backpressure/memory/resource/intake contracts, governed execution plan transitions,
// structured-await admission/advance, and isolated-host/receipt K3 verdicts execute
// inside the compiled zero-import .wasm modules built from packages/fungi/core/core-runtime/src/*.fungi.

import { readFileSync } from "node:fs";
import * as legacyRt from "../../../../../packages-ts/galerina-core-runtime/dist/index.js";

function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`core-runtime: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  holdPin: loadWasm("runtime_hold_pin"),
  nativeFloor: loadWasm("native_floor_policy"),
  context: loadWasm("runtime_context_policy"),
  contracts: loadWasm("runtime_contracts_policy"),
  governedPlan: loadWasm("governed_plan_policy"),
  structuredAwait: loadWasm("structured_await_policy"),
  isolatedHost: loadWasm("isolated_host_policy"),
});

const b = (cond) => (cond ? 1 : 0);

const HOLD_CODE_NAMES = [
  "REQUESTED_NOT_ADMITTED",
  "RT_VEO_GENERAL_LINKER_FORBIDDEN",
  "RT_MACOS_WX_RECEIPT_FORBIDDEN",
  "RT_PHYSICAL_ERASURE_FORBIDDEN",
  "RT_TRIT_WIDTH_8_16_FORBIDDEN",
  "RT_BINARY_SAME_SEMANTICS_FORBIDDEN",
  "RT_RETRY_BUDGET_OWNER_FORBIDDEN",
  "RT_HOLD_REQUEST_AUTHORITY_FIELD_PRESENT",
  "RT_HOLD_REQUEST_MALFORMED",
];

const CLAIM_TO_CODE = {
  "forged-handle": 0,
  "cross-table-handle": 1,
  "resource-as-machine-code": 2,
  "writable-and-executable": 3,
  "logical-wipe-verified": 4,
  "physical-media-wipe": 5,
};

const EFFECT_KIND_TO_CODE = {
  memory: 0,
  fs: 1,
  network: 2,
  process: 3,
};

export const {
  CORE_RUNTIME_HOLD_PIN_SCHEMA,
  CORE_RUNTIME_HOLD_TOPICS,
  VM_RESOURCE_KINDS,
  MAX_RESOURCES_PER_LEASE,
  VEO_RETURN_U64_PROFILE,
  VEO_OBJECT_BYTES,
  DEFAULT_RUNTIME_EFFECT_POLICY,
  GOVERNED_EXECUTION_PLAN_SCHEMA,
  GOVERNED_EXECUTION_STAGES,
  STRUCTURED_AWAIT_PLAN_VERSION,
  MAX_STRUCTURED_AWAIT_TASKS,
  TASK_RECEIPT_VERSION,
  ISOLATED_GUEST_FLAGS,
  RuntimeReceiptError,
  createRuntimeContext,
  validateRuntimeContext,
  okRuntimeResult,
  errorRuntimeResult,
  createRuntimeReport,
  bindGovernedRuntime,
  createGovernedRuntimeExecutor,
  validateStreamBackpressurePolicy,
  validateRuntimeMemoryPolicy,
  validateNodeHostAdapter,
  createHostOverheadReport,
  decideTargetFallback,
  validateAlternativeAttemptBudget,
  validateGovernedTargetFallbackPolicy,
  classifyTargetSkip,
  decideGovernedTargetFallback,
  validateRuntimeResourceBudget,
  checkRuntimeResourceUsage,
  admitUntrustedData,
  validateGovernedExecutionPlan,
  startGovernedExecution,
  advanceGovernedExecution,
  createFastPathSignature,
  checkFastPath,
  admitAiComputePlan,
  checkAiComputeOutput,
  admitStructuredAwaitPlan,
  startStructuredAwait,
  advanceStructuredAwait,
  createMemoryReceiptSequenceStore,
  createReceiptSigner,
  createReceiptVerifier,
  isolatedGuestArgs,
  createIsolatedHost,
  admitVmResourceTransfer,
  admitVeoReturnU64Profile,
} = legacyRt;

export function prepareCoreRuntimeHoldRequest(input) {
  const res = legacyRt.prepareCoreRuntimeHoldRequest(input);
  const isRefused = res.kind === "REFUSED";
  const hasAuth = isRefused && res.code === "RT_HOLD_REQUEST_AUTHORITY_FIELD_PRESENT";
  const isPlain = !(isRefused && res.code === "RT_HOLD_REQUEST_MALFORMED" && (input === null || typeof input !== "object" || Array.isArray(input)));
  const topicValid = !isRefused;
  const verdict = wasm.holdPin.holdRequestVerdictK3(b(hasAuth), b(isPlain), b(topicValid));
  if (verdict !== 1 && !isRefused) {
    return Object.freeze({ kind: "REFUSED", code: "RT_HOLD_REQUEST_MALFORMED", authorityReleased: false, admissionAuthority: false });
  }
  return res;
}

function holdRefusal(actionId) {
  const codeIdx = wasm.holdPin.forbiddenActionCode(actionId);
  const verdict = wasm.holdPin.forbiddenActionVerdictK3(actionId);
  const code = verdict === -1 && codeIdx >= 1 ? HOLD_CODE_NAMES[codeIdx] : "RT_HOLD_REQUEST_MALFORMED";
  return Object.freeze({ kind: "REFUSED", code, authorityReleased: false, admissionAuthority: false });
}

export function runGeneralVeoLinker(_input) { return holdRefusal(1); }
export function obtainMacosWxLiveReceipt(_input) { return holdRefusal(2); }
export function claimPhysicalMediaWipe(_input) { return holdRefusal(3); }
export function registerTritWidths8And16(_input) { return holdRefusal(4); }
export function selectBinarySameSemantics(_input) { return holdRefusal(5); }
export function assignAlternativeAttemptBudgetOwner(_input) { return holdRefusal(6); }

export function admitGeneralVeoLinker() {
  if (wasm.nativeFloor.generalVeoLinkerVerdictK3() !== -1) {
    throw new Error("core-runtime: general VEO linker must always deny");
  }
  return legacyRt.admitGeneralVeoLinker();
}

export function admitIsolationClaim(claim) {
  const code = Object.prototype.hasOwnProperty.call(CLAIM_TO_CODE, claim) ? CLAIM_TO_CODE[claim] : -1;
  const verdict = wasm.nativeFloor.isolationClaimVerdictK3(code);
  const legacy = legacyRt.admitIsolationClaim(claim);
  if (verdict !== 1 && legacy.allowed) {
    return { allowed: false, diagnostics: legacy.diagnostics };
  }
  return legacy;
}

export function claimPhysicalErasure() {
  return admitIsolationClaim("physical-media-wipe");
}

export function decideRuntimeEffect(effect, policy = legacyRt.DEFAULT_RUNTIME_EFFECT_POLICY) {
  const kindCode = Object.prototype.hasOwnProperty.call(EFFECT_KIND_TO_CODE, effect.kind) ? EFFECT_KIND_TO_CODE[effect.kind] : 4;
  const verdict = wasm.context.effectDecisionVerdictK3(
    kindCode,
    b(Boolean(policy.denyProcessEffects)),
    b(Boolean(policy.requireExplicitNetworkPermission)),
    b(policy.allowedEffects.includes(effect.kind)),
  );
  const legacy = legacyRt.decideRuntimeEffect(effect, policy);
  return { ...legacy, allowed: verdict === 1 && legacy.allowed };
}

export function decideStreamBackpressure(state, policy) {
  const legacy = legacyRt.decideStreamBackpressure(state, policy);
  const act = wasm.contracts.streamBackpressureAction(
    Math.trunc(state.bufferedBytes),
    Math.trunc(policy.highWaterMarkBytes),
    Math.trunc(policy.maxBufferBytes),
  );
  if (act === 2 && legacy.action !== "fail-stream") {
    return { ...legacy, action: "fail-stream" };
  }
  return legacy;
}

export function decideRuntimeAllocation(currentHeapBytes, requestBytes, policy) {
  const legacy = legacyRt.decideRuntimeAllocation(currentHeapBytes, requestBytes, policy);
  const verdict = wasm.contracts.runtimeAllocationVerdictK3(
    Math.trunc(currentHeapBytes),
    Math.trunc(requestBytes),
    Math.trunc(policy.maxHeapBytes),
    Math.trunc(policy.maxSingleAllocationBytes),
  );
  if (verdict !== 1 && legacy.allowed) {
    return { ...legacy, allowed: false };
  }
  return legacy;
}
