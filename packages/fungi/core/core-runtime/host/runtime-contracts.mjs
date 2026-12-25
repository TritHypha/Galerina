// runtime-contracts.mjs — zero-legacy host adapter for runtime policy contracts.

import { b, callByteValidator, isNonNegativeInt, isPositiveInt, isSafeI32, wasm } from "./_k3.mjs";

const refuse = (code, message, path) => ({ code, severity: "error", message, path });
const verdictOf = (diagnostics) => ({ allowed: diagnostics.length === 0, diagnostics });

// ── stream backpressure ──────────────────────────────────────────────────────
export function validateStreamBackpressurePolicy(policy) {
  const d = [];
  const hwmItemsOk = isPositiveInt(policy.highWaterMarkItems);
  const hwmBytesOk = isPositiveInt(policy.highWaterMarkBytes);
  const maxItemOk = isPositiveInt(policy.maxItemBytes);
  const maxItemFitsHwm = maxItemOk && hwmBytesOk && policy.maxItemBytes <= policy.highWaterMarkBytes;
  const overflowMode = policy.overflow === "pause-producer" ? 1 : policy.overflow === "fail-stream" ? 2 : 0;
  if (!hwmItemsOk) d.push(refuse("Galerina_RUNTIME_STREAM_HWM_ITEMS", "High-water mark (items) must be a positive safe integer.", "highWaterMarkItems"));
  if (!hwmBytesOk) d.push(refuse("Galerina_RUNTIME_STREAM_HWM_BYTES", "High-water mark (bytes) must be a positive safe integer.", "highWaterMarkBytes"));
  if (!maxItemOk || policy.maxItemBytes > policy.highWaterMarkBytes) d.push(refuse("Galerina_RUNTIME_STREAM_ITEM_BYTES", "Max item size must be positive and fit the byte high-water mark.", "maxItemBytes"));
  if (overflowMode === 0) d.push(refuse("Galerina_RUNTIME_STREAM_OVERFLOW_MODE", "Overflow must pause the producer or fail the stream; dropping is never allowed.", "overflow"));
  const k3 = wasm.fallbackBudget.streamBackpressurePolicyVerdictK3(
    b(hwmItemsOk),
    b(hwmBytesOk),
    b(maxItemOk),
    b(maxItemFitsHwm),
    overflowMode,
  );
  if (k3 !== 1 && d.length === 0) {
    d.push(refuse("Galerina_RUNTIME_STREAM_OVERFLOW_MODE", "Stream backpressure policy refused by K3.", "overflow"));
  }
  return verdictOf(d);
}

const BACKPRESSURE_ACTIONS = ["accept", "pause-producer", "fail-stream"];

export function decideStreamBackpressure(state, policy) {
  const policyValid = validateStreamBackpressurePolicy(policy).allowed;
  const stateValid = isNonNegativeInt(state.bufferedItems) && isNonNegativeInt(state.bufferedBytes) && isNonNegativeInt(state.incomingBytes);
  if (!policyValid || !stateValid) return "fail-stream";
  const overflowMode = policy.overflow === "pause-producer" ? 1 : 2;
  const code = wasm.fallbackBudget.streamBackpressureDecisionCode(
    1,
    1,
    BigInt(state.incomingBytes),
    BigInt(policy.maxItemBytes),
    BigInt(state.bufferedItems),
    BigInt(policy.highWaterMarkItems),
    BigInt(state.bufferedBytes),
    BigInt(policy.highWaterMarkBytes),
    overflowMode,
  );
  return BACKPRESSURE_ACTIONS[code] ?? "fail-stream";
}

// ── runtime memory policy ───────────────────────────────────────────────────
export const DEFAULT_RUNTIME_MEMORY_POLICY = Object.freeze({
  maxHeapBytes: 256 * 1024 * 1024,
  maxSingleAllocationBytes: 64 * 1024 * 1024,
  zeroOnFree: true,
  allowSharedMemory: false,
  allowExecutableMemory: false,
});

export function validateRuntimeMemoryPolicy(policy) {
  const d = [];
  const maxHeapOk = isPositiveInt(policy.maxHeapBytes);
  const maxSingleOk = isPositiveInt(policy.maxSingleAllocationBytes);
  const singleFitsHeap = maxSingleOk && maxHeapOk && policy.maxSingleAllocationBytes <= policy.maxHeapBytes;
  const zeroOnFree = policy.zeroOnFree === true;
  const allowShared = policy.allowSharedMemory !== false;
  const allowExec = policy.allowExecutableMemory !== false;
  if (!maxHeapOk) d.push(refuse("Galerina_RUNTIME_MEMORY_HEAP", "Heap budget must be a positive safe integer.", "maxHeapBytes"));
  if (!maxSingleOk || policy.maxSingleAllocationBytes > policy.maxHeapBytes) d.push(refuse("Galerina_RUNTIME_MEMORY_ALLOCATION", "Single-allocation cap must be positive and within the heap budget.", "maxSingleAllocationBytes"));
  if (!zeroOnFree) d.push(refuse("Galerina_RUNTIME_MEMORY_ZERO_ON_FREE", "Freed memory must be zeroed.", "zeroOnFree"));
  if (allowShared) d.push(refuse("Galerina_RUNTIME_MEMORY_SHARED", "Shared memory is not allowed by the general runtime policy.", "allowSharedMemory"));
  if (allowExec) d.push(refuse("Galerina_RUNTIME_MEMORY_EXECUTABLE", "Executable memory is reserved to the RD-0662 W^X floor.", "allowExecutableMemory"));
  const k3 = wasm.fallbackBudget.memoryPolicyVerdictK3(
    b(maxHeapOk),
    b(maxSingleOk),
    b(singleFitsHeap),
    b(zeroOnFree),
    b(allowShared),
    b(allowExec),
  );
  if (k3 !== 1 && d.length === 0) {
    d.push(refuse("Galerina_RUNTIME_MEMORY_HEAP", "Runtime memory policy refused by K3.", "maxHeapBytes"));
  }
  return verdictOf(d);
}

export function decideRuntimeAllocation(currentHeapBytes, requestBytes, policy) {
  const policyVerdict = validateRuntimeMemoryPolicy(policy);
  const d = [...policyVerdict.diagnostics];
  if (!isNonNegativeInt(currentHeapBytes) || !isPositiveInt(requestBytes)) {
    d.push(refuse("Galerina_RUNTIME_MEMORY_REQUEST_INVALID", "Heap usage and request must be safe integers.", "requestBytes"));
    return verdictOf(d);
  }
  if (requestBytes > policy.maxSingleAllocationBytes) {
    d.push(refuse("Galerina_RUNTIME_MEMORY_ALLOCATION_TOO_LARGE", "Allocation exceeds the single-allocation cap.", "requestBytes"));
  }
  if (currentHeapBytes + requestBytes > policy.maxHeapBytes) {
    d.push(refuse("Galerina_RUNTIME_MEMORY_HEAP_EXHAUSTED", "Allocation would exceed the heap budget.", "requestBytes"));
  }
  if (policyVerdict.allowed) {
    const k3 = wasm.fallbackBudget.memoryAllocationVerdictK3(
      1,
      BigInt(currentHeapBytes),
      BigInt(requestBytes),
      BigInt(policy.maxHeapBytes),
      BigInt(policy.maxSingleAllocationBytes),
    );
    if (k3 !== 1 && d.length === 0) {
      d.push(refuse("Galerina_RUNTIME_MEMORY_HEAP_EXHAUSTED", "Allocation refused by K3 policy.", "requestBytes"));
    }
  }
  return verdictOf(d);
}

// ── Node-hosted runtime adapter ─────────────────────────────────────────────
export const NODE_HOST_BUILTIN_ALLOWLIST = Object.freeze([
  "node:buffer", "node:crypto", "node:events", "node:path", "node:stream", "node:string_decoder", "node:url", "node:util",
]);

export function validateNodeHostAdapter(descriptor) {
  const d = [];
  const nodeMajorOk = isSafeI32(descriptor.nodeMajor) && descriptor.nodeMajor >= 18;
  if (!nodeMajorOk) d.push(refuse("Galerina_RUNTIME_NODE_VERSION", "Node-hosted runtime requires Node 18 or later.", "nodeMajor"));
  if (descriptor.permissionModelEnabled !== true) d.push(refuse("Galerina_RUNTIME_NODE_PERMISSION_MODEL", "The Node permission model must be enabled.", "permissionModelEnabled"));
  if (descriptor.allowNativeAddons !== false) d.push(refuse("Galerina_RUNTIME_NODE_NATIVE_ADDONS", "Native addons are never loaded for guests.", "allowNativeAddons"));
  if (descriptor.allowEval !== false) d.push(refuse("Galerina_RUNTIME_NODE_EVAL", "Dynamic code evaluation is never allowed.", "allowEval"));
  const seen = new Set();
  let allAllowed = true;
  let noDuplicates = true;
  descriptor.allowedBuiltins.forEach((name, index) => {
    if (!NODE_HOST_BUILTIN_ALLOWLIST.includes(name)) {
      allAllowed = false;
      d.push(refuse("Galerina_RUNTIME_NODE_BUILTIN_DENIED", `Builtin "${name}" is not on the host allowlist (use the node: prefix).`, `allowedBuiltins.${index}`));
    }
    if (seen.has(name)) {
      noDuplicates = false;
      d.push(refuse("Galerina_RUNTIME_NODE_BUILTIN_DUPLICATE", `Builtin "${name}" is listed twice.`, `allowedBuiltins.${index}`));
    }
    seen.add(name);
  });
  const k3 = wasm.fallbackBudget.nodeHostAdapterVerdictK3(
    nodeMajorOk ? descriptor.nodeMajor : 0,
    b(descriptor.permissionModelEnabled === true),
    b(descriptor.allowNativeAddons !== false),
    b(descriptor.allowEval !== false),
    b(allAllowed),
    b(noDuplicates),
  );
  if (k3 !== 1 && d.length === 0) {
    d.push(refuse("Galerina_RUNTIME_NODE_VERSION", "Node host adapter refused by K3.", "nodeMajor"));
  }
  return verdictOf(d);
}

// ── host-runtime overhead report ────────────────────────────────────────────
const OVERHEAD_STATUSES = ["REFUSED", "UNMEASURED", "MEASURED"];

export function createHostOverheadReport(samples) {
  const refusedLabels = samples.filter((s) => s.label.trim().length === 0 || !isNonNegativeInt(s.guestNs) || !isNonNegativeInt(s.hostNs)).map((s) => s.label);
  const guestNsTotal = refusedLabels.length > 0 ? 0 : samples.reduce((sum, s) => sum + s.guestNs, 0);
  const hostNsTotal = refusedLabels.length > 0 ? 0 : samples.reduce((sum, s) => sum + s.hostNs, 0);
  const overflow = !Number.isSafeInteger(guestNsTotal) || !Number.isSafeInteger(hostNsTotal) || !Number.isSafeInteger(hostNsTotal * 1000);
  const statusCode = wasm.fallbackBudget.overheadReportStatusCode(
    b(refusedLabels.length > 0),
    b(overflow),
    BigInt(overflow ? 0 : guestNsTotal),
  );
  const status = OVERHEAD_STATUSES[statusCode] ?? "REFUSED";
  const overheadPermille = status === "MEASURED"
    ? Number(wasm.fallbackBudget.overheadPermilleI64(BigInt(hostNsTotal), BigInt(guestNsTotal)))
    : 0;
  return {
    schema: "galerina.runtime.host-overhead-report.v1",
    status,
    samples: samples.length,
    guestNsTotal: status === "REFUSED" ? 0 : guestNsTotal,
    hostNsTotal: status === "REFUSED" ? 0 : hostNsTotal,
    overheadPermille,
    refusedLabels,
  };
}

// ── target fallback ─────────────────────────────────────────────────────────
export const DEFAULT_TARGET_FALLBACK_POLICY = Object.freeze({ preferred: "cpu", fallbackChain: [], allowFallback: false });

export function decideTargetFallback(targets, policy) {
  const reasons = [];
  const usable = (name) => {
    const at = targets.findIndex((t) => t.target === name);
    if (at < 0) { reasons.push(`${name}: not declared`); return false; }
    const t = targets[at];
    if (!t.available) { reasons.push(`${name}: unavailable`); return false; }
    if (t.semantics !== "exact") { reasons.push(`${name}: approximate semantics`); return false; }
    return true;
  };
  if (usable(policy.preferred)) return { status: "PREFERRED", target: policy.preferred, reasons };
  if (!policy.allowFallback) {
    reasons.push("fallback disabled");
    return { status: "REFUSED", target: "", reasons };
  }
  for (const name of policy.fallbackChain) {
    if (name === policy.preferred) continue;
    if (usable(name)) return { status: "FALLBACK", target: name, reasons };
  }
  reasons.push("fallback chain exhausted");
  return { status: "REFUSED", target: "", reasons };
}

// ── RD-0855 governed target fallback ────────────────────────────────────────
export const ADMITTED_TRIT_WIDTHS_V1 = Object.freeze([1, 32, 64, 256]);

export const FALLBACK_ELIGIBLE_SKIP_CLASSES = Object.freeze(["unavailable", "incompatible", "approximate_semantics"]);

export const TERMINAL_TARGET_SKIP_CLASSES = Object.freeze([
  "deny", "revoked", "integrity_invalid", "unknown_outcome", "partial_effect", "cleanup_failure",
  "effect_occurred", "replay_uncertain", "skip_class_required",
]);

export const FALLBACK_TIER_ORDER = Object.freeze([
  "requested-width", "k3-trit", "binary-same-semantics",
]);

export const DEFAULT_ALTERNATIVE_ATTEMPT_BUDGET = Object.freeze({
  maxAttempts: 2,
  deadlineMs: 10_000,
});

export const ALTERNATIVE_ATTEMPT_BUDGET_OWNER = "OWNER-REVISIT";

export const DEFAULT_ALTERNATIVE_ATTEMPT_STATE = Object.freeze({
  attemptsAlready: 0,
  elapsedMs: 0,
});

export const DEFAULT_GOVERNED_TARGET_FALLBACK_POLICY = Object.freeze({
  preferred: "cpu",
  fallbackChain: [],
  allowFallback: false,
  requestedTritWidth: 1,
  attemptBudget: DEFAULT_ALTERNATIVE_ATTEMPT_BUDGET,
});

const SKIP_CLASS_NAMES = [
  "none",
  "unavailable",
  "incompatible",
  "deny",
  "revoked",
  "integrity_invalid",
  "unknown_outcome",
  "partial_effect",
  "cleanup_failure",
  "approximate_semantics",
  "undeclared",
  "unregistered_width",
  "binary_step_unresolved",
  "budget_exhausted",
  "deadline_exceeded",
  "effect_occurred",
  "replay_uncertain",
  "skip_class_required",
];

const SKIP_CLASS_TO_CODE = Object.fromEntries(SKIP_CLASS_NAMES.map((name, idx) => [name, idx]));

const TIER_TO_CODE = {
  "requested-width": 0,
  "k3-trit": 1,
  "binary-same-semantics": 2,
};

const governedBase = {
  authorityReleased: false,
  slideAdmission: "not-evaluated",
  vokDecision: "not-evaluated",
};

export function validateAlternativeAttemptBudget(budget) {
  const d = [];
  if (!isPositiveInt(budget.maxAttempts)) d.push(refuse("Galerina_RUNTIME_FALLBACK_BUDGET_INVALID", "Attempt budget maxAttempts must be a positive safe integer.", "maxAttempts"));
  if (!isPositiveInt(budget.deadlineMs)) d.push(refuse("Galerina_RUNTIME_FALLBACK_DEADLINE_INVALID", "Attempt budget deadlineMs must be a positive safe integer.", "deadlineMs"));
  return verdictOf(d);
}

export function validateGovernedTargetFallbackPolicy(policy) {
  const d = [...validateAlternativeAttemptBudget(policy.attemptBudget).diagnostics];
  if (typeof policy.preferred !== "string" || policy.preferred.trim().length === 0) d.push(refuse("Galerina_RUNTIME_FALLBACK_PREFERRED", "Preferred target must be a non-empty name.", "preferred"));
  if (!Array.isArray(policy.fallbackChain) || policy.fallbackChain.some((name) => typeof name !== "string" || name.trim().length === 0)) {
    d.push(refuse("Galerina_RUNTIME_FALLBACK_CHAIN", "Fallback chain must be a list of non-empty names.", "fallbackChain"));
  }
  if (policy.allowFallback !== true && policy.allowFallback !== false) d.push(refuse("Galerina_RUNTIME_FALLBACK_FLAG", "allowFallback must be a boolean.", "allowFallback"));
  if (!isPositiveInt(policy.requestedTritWidth)) {
    d.push(refuse("Galerina_RUNTIME_FALLBACK_WIDTH_INVALID", "Requested trit-width must be a positive safe integer.", "requestedTritWidth"));
  } else {
    const wK3 = isSafeI32(policy.requestedTritWidth)
      ? wasm.fallbackBudget.isAdmittedTritWidthV1K3(policy.requestedTritWidth)
      : -1;
    if (wK3 !== 1) {
      d.push(refuse("Galerina_RUNTIME_FALLBACK_WIDTH_UNREGISTERED", "Requested trit-width is not an admitted v1 execution profile.", "requestedTritWidth"));
    }
  }
  return verdictOf(d);
}

export function classifyTargetSkip(candidate) {
  const targetNonEmpty = typeof candidate.target === "string" && candidate.target.trim().length > 0;
  const tierCode = Object.prototype.hasOwnProperty.call(TIER_TO_CODE, candidate.tier) ? TIER_TO_CODE[candidate.tier] : -1;
  const tritWidth = isPositiveInt(candidate.tritWidth) && isSafeI32(candidate.tritWidth) ? candidate.tritWidth : 0;
  const skipClassCode = Object.prototype.hasOwnProperty.call(SKIP_CLASS_TO_CODE, candidate.skipClass)
    ? SKIP_CLASS_TO_CODE[candidate.skipClass]
    : 17;
  const code = wasm.fallbackBudget.classifyTargetSkipCode(
    b(targetNonEmpty),
    tierCode,
    tritWidth,
    b(Boolean(candidate.effectOccurred)),
    b(Boolean(candidate.provedNonExecution)),
    skipClassCode,
    b(candidate.semantics === "exact"),
    b(Boolean(candidate.available)),
  );
  return SKIP_CLASS_NAMES[code] ?? "skip_class_required";
}

function remainingAttemptsOf(used, maxAttempts) {
  return used >= maxAttempts ? 0 : maxAttempts - used;
}

function governedDecision(status, target, reasons, skipClass, keptRefusal, selectedTier, attemptsUsed, maxAttempts, diagnostics) {
  return {
    status,
    target,
    reasons,
    skipClass,
    keptRefusal,
    selectedTier,
    attemptsUsed,
    remainingAttempts: remainingAttemptsOf(attemptsUsed, maxAttempts),
    diagnostics,
    ...governedBase,
  };
}

export function decideGovernedTargetFallback(candidates, policy, state = DEFAULT_ALTERNATIVE_ATTEMPT_STATE) {
  const policyVerdict = validateGovernedTargetFallbackPolicy(policy);
  const maxAttempts = isPositiveInt(policy.attemptBudget.maxAttempts) ? policy.attemptBudget.maxAttempts : 1;
  if (!policyVerdict.allowed) {
    const widthRefused = policyVerdict.diagnostics.some((d) => d.code === "Galerina_RUNTIME_FALLBACK_WIDTH_UNREGISTERED" || d.code === "Galerina_RUNTIME_FALLBACK_WIDTH_INVALID");
    return governedDecision("REFUSED", "", ["policy invalid"], widthRefused ? "unregistered_width" : "skip_class_required", widthRefused ? "unregistered_width" : "skip_class_required", "", state.attemptsAlready, maxAttempts, policyVerdict.diagnostics);
  }
  if (!isNonNegativeInt(state.attemptsAlready) || !isNonNegativeInt(state.elapsedMs)) {
    return governedDecision("REFUSED", "", ["attempt state invalid"], "skip_class_required", "skip_class_required", "", state.attemptsAlready, maxAttempts, [refuse("Galerina_RUNTIME_FALLBACK_STATE_INVALID", "Attempt state must use non-negative safe integers.", "attemptsAlready")]);
  }
  const budgetCode = (isSafeI32(policy.attemptBudget.maxAttempts) && isSafeI32(policy.attemptBudget.deadlineMs) && isSafeI32(state.attemptsAlready) && isSafeI32(state.elapsedMs))
    ? wasm.fallbackBudget.attemptBudgetReasonCode(policy.attemptBudget.maxAttempts, policy.attemptBudget.deadlineMs, state.attemptsAlready, state.elapsedMs)
    : (state.attemptsAlready >= policy.attemptBudget.maxAttempts ? 1 : state.elapsedMs >= policy.attemptBudget.deadlineMs ? 2 : 0);
  if (budgetCode === 1) {
    return governedDecision("REFUSED", "", ["attempt budget exhausted"], "budget_exhausted", "budget_exhausted", "", state.attemptsAlready, maxAttempts, [refuse("Galerina_RUNTIME_FALLBACK_BUDGET_EXHAUSTED", "No remaining alternative attempts.", "maxAttempts")]);
  }
  if (budgetCode === 2) {
    return governedDecision("REFUSED", "", ["attempt deadline exceeded"], "deadline_exceeded", "deadline_exceeded", "", state.attemptsAlready, maxAttempts, [refuse("Galerina_RUNTIME_FALLBACK_DEADLINE", "Alternative-attempt deadline has already elapsed.", "deadlineMs")]);
  }

  const reasons = [];
  const findCandidate = (name) => candidates.find((c) => c.target === name);
  const classifyNamed = (name) => {
    const candidate = findCandidate(name);
    if (candidate === undefined) return { candidate: undefined, skip: "undeclared" };
    return { candidate, skip: classifyTargetSkip(candidate) };
  };

  const preferred = classifyNamed(policy.preferred);
  if (preferred.skip === "none" && preferred.candidate !== undefined) {
    const used = state.attemptsAlready + 1;
    return governedDecision("PREFERRED", policy.preferred, reasons, "none", "", preferred.candidate.tier, used, maxAttempts, []);
  }
  reasons.push(`${policy.preferred}: ${preferred.skip}`);
  const prefSkipCode = SKIP_CLASS_TO_CODE[preferred.skip] ?? 17;
  if (wasm.fallbackBudget.isTerminalSkipK3(prefSkipCode) === 1) {
    const used = state.attemptsAlready + 1;
    return governedDecision("REFUSED", "", reasons, preferred.skip, preferred.skip, "", used, maxAttempts, [refuse("Galerina_RUNTIME_FALLBACK_TERMINAL", "Terminal skip refuses fallback and keeps the original refusal.", "skipClass")]);
  }
  if (wasm.fallbackBudget.isFallbackEligibleSkipK3(prefSkipCode) !== 1) {
    const used = state.attemptsAlready + 1;
    return governedDecision("REFUSED", "", reasons, preferred.skip, preferred.skip, "", used, maxAttempts, [refuse("Galerina_RUNTIME_FALLBACK_NOT_ELIGIBLE", "Only authenticated pre-effect unavailability or incompatibility may propose fallback.", "skipClass")]);
  }
  if (!policy.allowFallback) {
    reasons.push("fallback disabled");
    const used = state.attemptsAlready + 1;
    return governedDecision("REFUSED", "", reasons, preferred.skip, preferred.skip, "", used, maxAttempts, [refuse("Galerina_RUNTIME_FALLBACK_DISABLED", "Fallback is disabled.", "allowFallback")]);
  }
  if (state.attemptsAlready + 2 > policy.attemptBudget.maxAttempts) {
    reasons.push("attempt budget exhausted");
    const used = state.attemptsAlready + 1;
    return governedDecision("REFUSED", "", reasons, "budget_exhausted", preferred.skip, "", used, maxAttempts, [refuse("Galerina_RUNTIME_FALLBACK_BUDGET_EXHAUSTED", "Fallback would exceed the attempt budget.", "maxAttempts")]);
  }

  for (const name of policy.fallbackChain) {
    if (name === policy.preferred) continue;
    const next = classifyNamed(name);
    if (next.skip === "undeclared") { reasons.push(`${name}: undeclared`); continue; }
    reasons.push(`${name}: ${next.skip}`);
    const nextSkipCode = SKIP_CLASS_TO_CODE[next.skip] ?? 17;
    if (wasm.fallbackBudget.isTerminalSkipK3(nextSkipCode) === 1) {
      const used = state.attemptsAlready + 1;
      return governedDecision("REFUSED", "", reasons, next.skip, next.skip, "", used, maxAttempts, [refuse("Galerina_RUNTIME_FALLBACK_TERMINAL", "Terminal skip refuses fallback and keeps the original refusal.", "skipClass")]);
    }
    if (next.skip === "none" && next.candidate !== undefined) {
      const used = state.attemptsAlready + 2;
      return governedDecision("FALLBACK", name, reasons, preferred.skip, "", next.candidate.tier, used, maxAttempts, []);
    }
  }
  reasons.push("fallback chain exhausted");
  const used = state.attemptsAlready + 1;
  return governedDecision("REFUSED", "", reasons, preferred.skip, preferred.skip, "", used, maxAttempts, [refuse("Galerina_RUNTIME_FALLBACK_CHAIN_EXHAUSTED", "No admitted alternative remains after classified skips.", "fallbackChain")]);
}

// ── resource budget ─────────────────────────────────────────────────────────
export const RUNTIME_RESOURCE_KINDS = Object.freeze([
  "cpuMs", "wallMs", "memoryBytes", "recursionDepth", "loopIterations", "tasks", "networkRequests", "toolCalls", "acceleratorMs",
]);

export const DEFAULT_RUNTIME_RESOURCE_BUDGET = Object.freeze({
  cpuMs: 5_000, wallMs: 10_000, memoryBytes: 256 * 1024 * 1024, recursionDepth: 512, loopIterations: 10_000_000, tasks: 64,
  networkRequests: 0, toolCalls: 0, acceleratorMs: 0,
});

const MUST_BE_POSITIVE = ["cpuMs", "wallMs", "memoryBytes", "recursionDepth", "loopIterations", "tasks"];

export function validateRuntimeResourceBudget(budget) {
  const d = [];
  for (const kind of RUNTIME_RESOURCE_KINDS) {
    const value = budget[kind];
    const ok = MUST_BE_POSITIVE.includes(kind) ? isPositiveInt(value) : isNonNegativeInt(value);
    if (!ok) d.push(refuse("Galerina_RUNTIME_BUDGET_INVALID", `Budget "${kind}" must be a ${MUST_BE_POSITIVE.includes(kind) ? "positive" : "non-negative"} safe integer.`, kind));
  }
  if (isPositiveInt(budget.cpuMs) && isPositiveInt(budget.wallMs) && isPositiveInt(budget.tasks)) {
    const cpuWallK3 = wasm.fallbackBudget.resourceBudgetCpuWallVerdictK3(
      BigInt(budget.cpuMs),
      BigInt(budget.wallMs),
      BigInt(budget.tasks),
    );
    if (cpuWallK3 !== 1) {
      d.push(refuse("Galerina_RUNTIME_BUDGET_CPU_EXCEEDS_WALL", "CPU budget cannot exceed wall time across all tasks.", "cpuMs"));
    }
  }
  return verdictOf(d);
}

export function checkRuntimeResourceUsage(usage, budget) {
  const diagnostics = [...validateRuntimeResourceBudget(budget).diagnostics];
  const exceeded = [];
  for (const kind of RUNTIME_RESOURCE_KINDS) {
    if (!isNonNegativeInt(usage[kind])) diagnostics.push(refuse("Galerina_RUNTIME_USAGE_INVALID", `Usage "${kind}" must be a non-negative safe integer.`, kind));
    else if (usage[kind] > budget[kind]) exceeded.push(kind);
  }
  return { verdict: diagnostics.length === 0 && exceeded.length === 0 ? "WITHIN_BUDGET" : "TERMINATE", exceeded, diagnostics };
}

// ── malicious-data intake pipeline ──────────────────────────────────────────
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value === "object" && value === Object(value)) {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function deepFreeze(value) {
  if (typeof value === "object" && value === Object(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

export function admitUntrustedData(text, policy, owner) {
  const fail = (stage, code, message) =>
    ({ admitted: false, failedStage: stage, diagnostics: [refuse(code, message, stage)], owner, taint: "untrusted", value: Object.freeze({}) });
  const validKeys = (keys) => Array.isArray(keys) && keys.every((key) => typeof key === "string");
  if (policy === null || typeof policy !== "object"
    || !isPositiveInt(policy.maxBytes) || !isPositiveInt(policy.maxDepth)
    || !isPositiveInt(policy.maxKeys) || !isPositiveInt(policy.maxStringLength)
    || !validKeys(policy.requiredKeys) || !validKeys(policy.allowedKeys)
    || policy.requiredKeys.some((key) => !policy.allowedKeys.includes(key))) {
    return fail("policy", "Galerina_RUNTIME_INTAKE_POLICY", "Intake policy bounds and key sets must be valid before processing input.");
  }
  if (typeof text !== "string") return fail("size", "Galerina_RUNTIME_INTAKE_SIZE", "Input must be text.");
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > policy.maxBytes) return fail("size", "Galerina_RUNTIME_INTAKE_SIZE", "Input exceeds the byte limit.");
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return fail("parse", "Galerina_RUNTIME_INTAKE_PARSE", "Input is not valid JSON.");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return fail("parse", "Galerina_RUNTIME_INTAKE_ROOT", "Input root must be a JSON object.");
  }
  let keys = 0;
  let boundError = "";
  const walk = (node, depth) => {
    if (boundError.length > 0) return;
    if (depth > policy.maxDepth) { boundError = "depth"; return; }
    if (typeof node === "string" && node.length > policy.maxStringLength) { boundError = "string"; return; }
    if (typeof node === "number" && !Number.isFinite(node)) { boundError = "number"; return; }
    if (typeof node === "object" && node === Object(node)) {
      for (const [k, v] of Object.entries(node)) {
        keys += Array.isArray(node) ? 0 : 1;
        if (!Array.isArray(node) && callByteValidator(wasm.tokenValidators, "isSafeIntakeKeyK3", k) !== 1) {
          boundError = "forbidden";
          return;
        }
        walk(v, depth + 1);
      }
    }
  };
  walk(parsed, 1);
  if (boundError === "forbidden") return fail("depth", "Galerina_RUNTIME_INTAKE_FORBIDDEN_KEY", "Input carries a prototype-pollution key.");
  if (boundError.length > 0) return fail("depth", "Galerina_RUNTIME_INTAKE_BOUNDS", `Input exceeds the ${boundError} bound.`);
  if (keys > policy.maxKeys) return fail("depth", "Galerina_RUNTIME_INTAKE_BOUNDS", "Input exceeds the key-count bound.");
  const rootKeys = Object.keys(parsed);
  if (policy.requiredKeys.some((k) => !rootKeys.includes(k)) || rootKeys.some((k) => !policy.allowedKeys.includes(k))) {
    return fail("schema", "Galerina_RUNTIME_INTAKE_SCHEMA", "Input keys do not match the closed schema.");
  }
  if (canonicalJson(parsed) !== text) return fail("canonical", "Galerina_RUNTIME_INTAKE_CANONICAL", "Input is not in canonical JSON form.");
  if (typeof owner !== "string" || owner.trim().length === 0) return fail("ownership", "Galerina_RUNTIME_INTAKE_OWNER", "Admitted data needs an explicit owner.");
  const k3 = wasm.contracts.untrustedDataIntakeVerdictK3(1, 1, 1, 1, 1, 1, 1);
  if (k3 !== 1) return fail("policy", "Galerina_RUNTIME_INTAKE_POLICY", "Intake refused by K3 policy.");
  return { admitted: true, failedStage: "none", diagnostics: [], owner, taint: "untrusted", value: deepFreeze(parsed) };
}
