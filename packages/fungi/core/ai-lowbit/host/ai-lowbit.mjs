// ai-lowbit.mjs - ESM host adapter for Galerina ai-lowbit (@galerina/ai-lowbit).
//
// Pure decisions live in zero-import .fungi WASM modules under ../wasm/:
//   lowbit_token_validators - closed literals ("gguf", "ternary_ai", "ternary_b1_58", "auto",
//                             "remote-runtime", "plan-only", "plan_only", "report-explanation",
//                             "denied", "untrusted"), the ".gguf" suffix, string byte equality
//   lowbit_bounds_policy    - positive-limit and ordering verdicts (safe Int64 operands decided
//                             in WASM, coercing JS comparisons observed as binary flags),
//                             trimmed-blank check, review safe-integer limits 1..4096 / 1..120000
//   lowbit_policy           - K3 diagnostic conditions combining the verdicts above
// Full ECMAScript trim and lone-surrogate-safe string equality come from
// @galerina/core-helpers via ./_k3.mjs. The host marshals values, iterates arrays, and
// builds result objects. Public API shapes, diagnostics, and edge-case semantics match
// archive-ts-packages/galerina-ai-lowbit.
// 0 imports from packages-ts/, 0 JS regexes, 0 JS Sets.

import {
  wasm,
  b,
  isSafeI64,
  toI64,
  literalK3,
  loweredEndsWithGgufK3,
  stringSameValueZeroK3,
  trimJsWhitespace,
} from "./_k3.mjs";

const tv = wasm.tokenValidators;
const bp = wasm.boundsPolicy;
const lp = wasm.policy;

export const wasmModules = Object.freeze({
  tokenValidators: tv,
  boundsPolicy: bp,
  policy: lp,
});

const LITERAL = Object.freeze({
  gguf: 1,
  ternaryAi: 2,
  ternaryWeights: 3,
  auto: 4,
  remoteRuntime: 5,
  planDashOnly: 6,
  planUnderscoreOnly: 7,
  reportExplanation: 8,
  denied: 9,
  untrusted: 10,
});

// A diagnostic condition holds only on +1. UNKNOWN (0) fails closed as a violation.
function holds(v) {
  return v === 1;
}

// Legacy String.prototype.trim with the full ECMAScript whitespace set.
// Non-strings and String objects go through the native method so TypeError text is unchanged.
function trimmedBlankK3(model) {
  let trimmed;
  if (typeof model.path === "string") {
    trimmed = trimJsWhitespace(model.path);
    if (trimmed === null) trimmed = model.path.trim();
  } else {
    trimmed = model.path.trim();
  }
  const length = trimmed.length;
  const safe = isSafeI64(length);
  return bp.trimmedBlankK3(b(safe), safe ? BigInt(length) : 0n);
}

// Legacy: model.format === "gguf" && !model.path.toLowerCase().endsWith(".gguf")
function ggufExtensionViolationK3(model) {
  const formatIsGguf = literalK3(model.format, LITERAL.gguf);
  if (formatIsGguf !== 1) return lp.ggufExtensionViolationK3(formatIsGguf, -1);
  const lowered = model.path.toLowerCase();
  let ends;
  if (typeof lowered === "string") {
    ends = loweredEndsWithGgufK3(lowered);
  } else {
    ends = lowered.endsWith(".gguf") ? 1 : -1;
  }
  return lp.ggufExtensionViolationK3(formatIsGguf, ends);
}

// Legacy coercing comparison value <= 0. Safe integers are decided in WASM.
function notPositiveViolationK3(value) {
  if (isSafeI64(value)) return bp.notPositiveViolationK3(1, toI64(value), 0);
  return bp.notPositiveViolationK3(0, 0n, b(value <= 0));
}

// Legacy coercing comparison left > right. Safe integers are decided in WASM.
function greaterThanViolationK3(left, right) {
  if (isSafeI64(left) && isSafeI64(right)) {
    return bp.greaterThanViolationK3(1, toI64(left), toI64(right), 0);
  }
  return bp.greaterThanViolationK3(0, 0n, 0n, b(left > right));
}

function sameValueZeroK3(a, c) {
  if (typeof a === "string" && typeof c === "string") return stringSameValueZeroK3(a, c);
  if (a === c) return 1;
  if (a !== a && c !== c) return 1;
  return -1;
}

// Array.prototype.includes membership (SameValueZero). Non-array receivers, and arrays
// whose includes method was replaced, keep the native method call and its errors.
function includesK3(list, value, nativeIncludes) {
  if (Array.isArray(list) && list.includes === Array.prototype.includes) {
    let found = -1;
    for (let i = 0; i < list.length; i += 1) {
      if (sameValueZeroK3(list[i], value) === 1) found = 1;
    }
    return found;
  }
  return nativeIncludes() ? 1 : -1;
}

export function createLowBitAiInferencePlan(model, limits, options = {}) {
  return {
    target: options.target ?? "low_bit_ai",
    model,
    backend: options.backend ?? "plan_only",
    device: options.device ?? "plan-only",
    runtime: options.runtime ?? "plan-only",
    kernelFamily: options.kernelFamily ?? "auto",
    limits,
    ...(lp.optionalFieldPresentK3(b(options.fallbackReason === undefined)) === 1
      ? { fallbackReason: options.fallbackReason }
      : {}),
    report: true,
  };
}

export function createLowBitAiInferenceReport(plan) {
  const diagnostics = validateLowBitAiInferencePlan(plan);
  return {
    modelName: plan.model.name,
    target: plan.target,
    backend: plan.backend,
    device: plan.device,
    runtime: plan.runtime,
    weightFormat: plan.model.weightFormat,
    quantization: plan.model.quantization,
    embeddingQuantization: plan.model.embeddingQuantization,
    threads: plan.limits.threads,
    fallback: lp.reportFallbackK3(b(plan.fallbackReason === undefined)) === 1,
    diagnostics,
  };
}

export function validateLowBitAiModel(model) {
  const diagnostics = [];

  if (holds(trimmedBlankK3(model))) {
    diagnostics.push({
      code: "Galerina_LOWBIT_AI_MODEL_PATH_REQUIRED",
      severity: "error",
      message: "Low-bit AI inference requires an explicit local model path.",
      path: "model.path",
    });
  }

  if (holds(ggufExtensionViolationK3(model))) {
    diagnostics.push({
      code: "Galerina_LOWBIT_AI_GGUF_EXTENSION_REQUIRED",
      severity: "error",
      message: "GGUF low-bit AI model paths must reference a GGUF file.",
      path: "model.path",
    });
  }

  if (holds(notPositiveViolationK3(model.maxContextTokens))) {
    diagnostics.push({
      code: "Galerina_LOWBIT_AI_CONTEXT_TOKENS_REQUIRED",
      severity: "error",
      message: "Low-bit AI model requires a positive max context token limit.",
      path: "model.maxContextTokens",
    });
  }

  if (holds(notPositiveViolationK3(model.maxOutputTokens))) {
    diagnostics.push({
      code: "Galerina_LOWBIT_AI_OUTPUT_TOKENS_REQUIRED",
      severity: "error",
      message: "Low-bit AI model requires a positive max output token limit.",
      path: "model.maxOutputTokens",
    });
  }

  if (holds(notPositiveViolationK3(model.memoryEstimateBytes))) {
    diagnostics.push({
      code: "Galerina_LOWBIT_AI_MEMORY_ESTIMATE_REQUIRED",
      severity: "error",
      message: "Low-bit AI model requires a positive memory estimate.",
      path: "model.memoryEstimateBytes",
    });
  }

  let errorCount = 0;
  for (const diagnostic of diagnostics) {
    if (stringOrStrictEqualError(diagnostic.severity)) errorCount += 1;
  }

  return {
    model,
    valid: bp.lowBitModelValidK3(errorCount) === 1,
    diagnostics,
  };
}

function stringOrStrictEqualError(severity) {
  if (typeof severity === "string") return stringSameValueZeroK3(severity, "error") === 1;
  return severity === "error";
}

export function validateLowBitAiBackendAdapter(adapter, plan) {
  const diagnostics = [];

  if (holds(lp.unsupportedMemberViolationK3(includesK3(adapter.supportedWeightFormats, plan.model.weightFormat, () => adapter.supportedWeightFormats.includes(plan.model.weightFormat))))) {
    diagnostics.push({
      code: "Galerina_LOWBIT_AI_BACKEND_WEIGHT_FORMAT_UNSUPPORTED",
      severity: "error",
      message: "Low-bit AI backend does not support the model weight format.",
      path: "backend.supportedWeightFormats",
    });
  }

  if (holds(lp.unsupportedMemberViolationK3(includesK3(adapter.supportedQuantizations, plan.model.quantization, () => adapter.supportedQuantizations.includes(plan.model.quantization))))) {
    diagnostics.push({
      code: "Galerina_LOWBIT_AI_BACKEND_QUANTIZATION_UNSUPPORTED",
      severity: "error",
      message: "Low-bit AI backend does not support the model quantization.",
      path: "backend.supportedQuantizations",
    });
  }

  if (holds(lp.unsupportedMemberViolationK3(includesK3(adapter.supportedEmbeddingQuantizations, plan.model.embeddingQuantization, () => adapter.supportedEmbeddingQuantizations.includes(plan.model.embeddingQuantization))))) {
    diagnostics.push({
      code: "Galerina_LOWBIT_AI_BACKEND_EMBEDDING_QUANTIZATION_UNSUPPORTED",
      severity: "error",
      message: "Low-bit AI backend does not support the embedding quantization.",
      path: "backend.supportedEmbeddingQuantizations",
    });
  }

  const kernelIsAuto = literalK3(plan.kernelFamily, LITERAL.auto);
  if (kernelIsAuto !== 1) {
    const included = includesK3(adapter.supportedKernelFamilies, plan.kernelFamily, () => adapter.supportedKernelFamilies.includes(plan.kernelFamily));
    if (holds(lp.kernelUnsupportedViolationK3(kernelIsAuto, included))) {
      diagnostics.push({
        code: "Galerina_LOWBIT_AI_BACKEND_KERNEL_UNSUPPORTED",
        severity: "error",
        message: "Low-bit AI backend does not support the requested kernel.",
        path: "backend.supportedKernelFamilies",
      });
    }
  }

  return diagnostics;
}

export function validateLowBitAiInferencePlan(plan) {
  const diagnostics = [
    ...validateLowBitAiModel(plan.model).diagnostics,
  ];

  if (holds(lp.ternaryTargetViolationK3(literalK3(plan.target, LITERAL.ternaryAi), literalK3(plan.model.weightFormat, LITERAL.ternaryWeights)))) {
    diagnostics.push({
      code: "Galerina_LOWBIT_AI_TERNARY_TARGET_REQUIRES_TERNARY_WEIGHTS",
      severity: "error",
      message: "The ternary_ai target requires a ternary model weight format.",
      path: "model.weightFormat",
    });
  }

  if (holds(notPositiveViolationK3(plan.limits.maxOutputTokens))) {
    diagnostics.push({
      code: "Galerina_LOWBIT_AI_MAX_OUTPUT_TOKENS_REQUIRED",
      severity: "error",
      message: "Low-bit AI inference requires a positive max output token limit.",
      path: "limits.maxOutputTokens",
    });
  }

  if (holds(notPositiveViolationK3(plan.limits.threads))) {
    diagnostics.push({
      code: "Galerina_LOWBIT_AI_THREAD_LIMIT_REQUIRED",
      severity: "error",
      message: "Low-bit AI inference requires a positive thread limit.",
      path: "limits.threads",
    });
  }

  if (holds(notPositiveViolationK3(plan.limits.timeoutMs))) {
    diagnostics.push({
      code: "Galerina_LOWBIT_AI_TIMEOUT_REQUIRED",
      severity: "error",
      message: "Low-bit AI inference requires a positive timeout.",
      path: "limits.timeoutMs",
    });
  }

  if (holds(greaterThanViolationK3(plan.model.memoryEstimateBytes, plan.limits.memoryLimitBytes))) {
    diagnostics.push({
      code: "Galerina_LOWBIT_AI_MEMORY_LIMIT_EXCEEDED",
      severity: "error",
      message: "Low-bit AI model memory estimate exceeds the configured limit.",
      path: "limits.memoryLimitBytes",
    });
  }

  if (holds(greaterThanViolationK3(plan.model.maxOutputTokens, plan.limits.maxOutputTokens))) {
    diagnostics.push({
      code: "Galerina_LOWBIT_AI_MODEL_OUTPUT_LIMIT_EXCEEDS_RUNTIME_LIMIT",
      severity: "warning",
      message: "Low-bit AI model output capacity is higher than the runtime output limit.",
      path: "model.maxOutputTokens",
    });
  }

  if (holds(greaterThanViolationK3(plan.limits.maxPromptTokens, plan.model.maxContextTokens))) {
    diagnostics.push({
      code: "Galerina_LOWBIT_AI_PROMPT_LIMIT_EXCEEDS_CONTEXT",
      severity: "error",
      message: "Low-bit AI prompt token limit exceeds the model context window.",
      path: "limits.maxPromptTokens",
    });
  }

  return diagnostics;
}

function lowBitError(code, message, path) {
  return { code, severity: "error", message, path };
}

export function validateLowBitAiReviewAdapterContract(contract) {
  const diagnostics = [];
  const { adapter } = contract;
  if (holds(literalK3(adapter.runtime, LITERAL.remoteRuntime))) {
    diagnostics.push(lowBitError("Galerina_LOWBIT_AI_REVIEW_REMOTE_RUNTIME", "Report explanation adapters must run locally.", "adapter.runtime"));
  }
  const runtimePlanOnly = literalK3(adapter.runtime, LITERAL.planDashOnly);
  let devicePlanOnly = -1;
  let idPlanOnly = -1;
  if (runtimePlanOnly !== 1) {
    devicePlanOnly = literalK3(adapter.device, LITERAL.planDashOnly);
    if (devicePlanOnly !== 1) idPlanOnly = literalK3(adapter.id, LITERAL.planUnderscoreOnly);
  }
  const planOnly = lp.reviewPlanOnlyViolationK3(runtimePlanOnly, devicePlanOnly, idPlanOnly);
  if (holds(planOnly)) {
    diagnostics.push(lowBitError("Galerina_LOWBIT_AI_REVIEW_PLAN_ONLY", "A plan-only backend cannot produce explanations.", "adapter.runtime"));
  }
  if (holds(lp.notK3(literalK3(contract.purpose, LITERAL.reportExplanation)))) {
    diagnostics.push(lowBitError("Galerina_LOWBIT_AI_REVIEW_PURPOSE_INVALID", "The review adapter only explains reports.", "purpose"));
  }
  if (holds(lp.notK3(literalK3(contract.network, LITERAL.denied)))) {
    diagnostics.push(lowBitError("Galerina_LOWBIT_AI_REVIEW_NETWORK_DENIED", "Report explanation never has network access.", "network"));
  }
  const trustUntrusted = literalK3(contract.outputTrust, LITERAL.untrusted);
  const changesFalse = trustUntrusted === 1 ? b(contract.changesVerdict === false) : 0;
  const authority = lp.reviewAuthorityViolationK3(trustUntrusted, changesFalse);
  if (holds(authority)) {
    diagnostics.push(lowBitError("Galerina_LOWBIT_AI_REVIEW_AUTHORITY_CLAIM", "Explanations are untrusted and never change a verdict.", "outputTrust"));
  }
  const maxOutput = bp.lowbitReviewMaxOutputTokens();
  const outSafe = Number.isSafeInteger(contract.maxOutputTokens);
  if (holds(bp.reviewLimitInvalidK3(b(outSafe), outSafe ? BigInt(contract.maxOutputTokens) : 0n, BigInt(maxOutput)))) {
    diagnostics.push(lowBitError("Galerina_LOWBIT_AI_REVIEW_OUTPUT_LIMIT_INVALID", "maxOutputTokens must be an integer in 1.." + maxOutput + ".", "maxOutputTokens"));
  }
  const maxTimeout = bp.lowbitReviewMaxTimeoutMs();
  const timeSafe = Number.isSafeInteger(contract.timeoutMs);
  if (holds(bp.reviewLimitInvalidK3(b(timeSafe), timeSafe ? BigInt(contract.timeoutMs) : 0n, BigInt(maxTimeout)))) {
    diagnostics.push(lowBitError("Galerina_LOWBIT_AI_REVIEW_TIMEOUT_INVALID", "timeoutMs must be an integer in 1.." + maxTimeout + ".", "timeoutMs"));
  }
  return diagnostics;
}
