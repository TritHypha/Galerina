// ai-lowbit.mjs - Thin ESM host adapter for Galerina ai-lowbit (Product Packages Wave, Batch 1).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// packages-ts/galerina-ai-lowbit. This adapter has 0 imports from packages-ts/.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");

function loadWasm(name) {
  const bytes = fs.readFileSync(path.join(WASM_DIR, name + ".wasm"));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(name + ".wasm must have 0 imports");
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasmModules = Object.freeze({
  lowBitPolicy: loadWasm("lowbit_policy"),
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return wasmModules.lowBitPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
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
        ...(options.fallbackReason === undefined
            ? {}
            : { fallbackReason: options.fallbackReason }),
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
        fallback: plan.fallbackReason !== undefined,
        diagnostics,
    };
}
export function validateLowBitAiModel(model) {
    const diagnostics = [];
    if (k3if(model.path.trim().length === 0)) {
        diagnostics.push({
            code: "Galerina_LOWBIT_AI_MODEL_PATH_REQUIRED",
            severity: "error",
            message: "Low-bit AI inference requires an explicit local model path.",
            path: "model.path",
        });
    }
    if (k3if(model.format === "gguf" && !model.path.toLowerCase().endsWith(".gguf"))) {
        diagnostics.push({
            code: "Galerina_LOWBIT_AI_GGUF_EXTENSION_REQUIRED",
            severity: "error",
            message: "GGUF low-bit AI model paths must reference a GGUF file.",
            path: "model.path",
        });
    }
    if (k3if(model.maxContextTokens <= 0)) {
        diagnostics.push({
            code: "Galerina_LOWBIT_AI_CONTEXT_TOKENS_REQUIRED",
            severity: "error",
            message: "Low-bit AI model requires a positive max context token limit.",
            path: "model.maxContextTokens",
        });
    }
    if (k3if(model.maxOutputTokens <= 0)) {
        diagnostics.push({
            code: "Galerina_LOWBIT_AI_OUTPUT_TOKENS_REQUIRED",
            severity: "error",
            message: "Low-bit AI model requires a positive max output token limit.",
            path: "model.maxOutputTokens",
        });
    }
    if (k3if(model.memoryEstimateBytes <= 0)) {
        diagnostics.push({
            code: "Galerina_LOWBIT_AI_MEMORY_ESTIMATE_REQUIRED",
            severity: "error",
            message: "Low-bit AI model requires a positive memory estimate.",
            path: "model.memoryEstimateBytes",
        });
    }
    return {
        model,
        valid: wasmModules.lowBitPolicy.lowBitModelValidK3(diagnostics.filter((diagnostic) => diagnostic.severity === "error").length) === 1,
        diagnostics,
    };
}
export function validateLowBitAiBackendAdapter(adapter, plan) {
    const diagnostics = [];
    if (k3if(!adapter.supportedWeightFormats.includes(plan.model.weightFormat))) {
        diagnostics.push({
            code: "Galerina_LOWBIT_AI_BACKEND_WEIGHT_FORMAT_UNSUPPORTED",
            severity: "error",
            message: "Low-bit AI backend does not support the model weight format.",
            path: "backend.supportedWeightFormats",
        });
    }
    if (k3if(!adapter.supportedQuantizations.includes(plan.model.quantization))) {
        diagnostics.push({
            code: "Galerina_LOWBIT_AI_BACKEND_QUANTIZATION_UNSUPPORTED",
            severity: "error",
            message: "Low-bit AI backend does not support the model quantization.",
            path: "backend.supportedQuantizations",
        });
    }
    if (k3if(!adapter.supportedEmbeddingQuantizations.includes(plan.model.embeddingQuantization))) {
        diagnostics.push({
            code: "Galerina_LOWBIT_AI_BACKEND_EMBEDDING_QUANTIZATION_UNSUPPORTED",
            severity: "error",
            message: "Low-bit AI backend does not support the embedding quantization.",
            path: "backend.supportedEmbeddingQuantizations",
        });
    }
    if (k3if(plan.kernelFamily !== "auto" &&
        !adapter.supportedKernelFamilies.includes(plan.kernelFamily))) {
        diagnostics.push({
            code: "Galerina_LOWBIT_AI_BACKEND_KERNEL_UNSUPPORTED",
            severity: "error",
            message: "Low-bit AI backend does not support the requested kernel.",
            path: "backend.supportedKernelFamilies",
        });
    }
    return diagnostics;
}
export function validateLowBitAiInferencePlan(plan) {
    const diagnostics = [
        ...validateLowBitAiModel(plan.model).diagnostics,
    ];
    if (k3if(plan.target === "ternary_ai" &&
        plan.model.weightFormat !== "ternary_b1_58")) {
        diagnostics.push({
            code: "Galerina_LOWBIT_AI_TERNARY_TARGET_REQUIRES_TERNARY_WEIGHTS",
            severity: "error",
            message: "The ternary_ai target requires a ternary model weight format.",
            path: "model.weightFormat",
        });
    }
    if (k3if(plan.limits.maxOutputTokens <= 0)) {
        diagnostics.push({
            code: "Galerina_LOWBIT_AI_MAX_OUTPUT_TOKENS_REQUIRED",
            severity: "error",
            message: "Low-bit AI inference requires a positive max output token limit.",
            path: "limits.maxOutputTokens",
        });
    }
    if (k3if(plan.limits.threads <= 0)) {
        diagnostics.push({
            code: "Galerina_LOWBIT_AI_THREAD_LIMIT_REQUIRED",
            severity: "error",
            message: "Low-bit AI inference requires a positive thread limit.",
            path: "limits.threads",
        });
    }
    if (k3if(plan.limits.timeoutMs <= 0)) {
        diagnostics.push({
            code: "Galerina_LOWBIT_AI_TIMEOUT_REQUIRED",
            severity: "error",
            message: "Low-bit AI inference requires a positive timeout.",
            path: "limits.timeoutMs",
        });
    }
    if (k3if(plan.model.memoryEstimateBytes > plan.limits.memoryLimitBytes)) {
        diagnostics.push({
            code: "Galerina_LOWBIT_AI_MEMORY_LIMIT_EXCEEDED",
            severity: "error",
            message: "Low-bit AI model memory estimate exceeds the configured limit.",
            path: "limits.memoryLimitBytes",
        });
    }
    if (k3if(plan.model.maxOutputTokens > plan.limits.maxOutputTokens)) {
        diagnostics.push({
            code: "Galerina_LOWBIT_AI_MODEL_OUTPUT_LIMIT_EXCEEDS_RUNTIME_LIMIT",
            severity: "warning",
            message: "Low-bit AI model output capacity is higher than the runtime output limit.",
            path: "model.maxOutputTokens",
        });
    }
    if (k3if(plan.limits.maxPromptTokens > plan.model.maxContextTokens)) {
        diagnostics.push({
            code: "Galerina_LOWBIT_AI_PROMPT_LIMIT_EXCEEDS_CONTEXT",
            severity: "error",
            message: "Low-bit AI prompt token limit exceeds the model context window.",
            path: "limits.maxPromptTokens",
        });
    }
    return diagnostics;
}
const LOWBIT_REVIEW_MAX_OUTPUT_TOKENS = 4096;
const LOWBIT_REVIEW_MAX_TIMEOUT_MS = 120_000;
function lowBitError(code, message, path) {
    return { code, severity: "error", message, path };
}
export function validateLowBitAiReviewAdapterContract(contract) {
    const diagnostics = [];
    const { adapter } = contract;
    if (k3if(adapter.runtime === "remote-runtime")) {
        diagnostics.push(lowBitError("Galerina_LOWBIT_AI_REVIEW_REMOTE_RUNTIME", "Report explanation adapters must run locally.", "adapter.runtime"));
    }
    if (k3if(adapter.runtime === "plan-only" || adapter.device === "plan-only" || adapter.id === "plan_only")) {
        diagnostics.push(lowBitError("Galerina_LOWBIT_AI_REVIEW_PLAN_ONLY", "A plan-only backend cannot produce explanations.", "adapter.runtime"));
    }
    if (k3if(contract.purpose !== "report-explanation")) {
        diagnostics.push(lowBitError("Galerina_LOWBIT_AI_REVIEW_PURPOSE_INVALID", "The review adapter only explains reports.", "purpose"));
    }
    if (k3if(contract.network !== "denied")) {
        diagnostics.push(lowBitError("Galerina_LOWBIT_AI_REVIEW_NETWORK_DENIED", "Report explanation never has network access.", "network"));
    }
    if (k3if(contract.outputTrust !== "untrusted" || contract.changesVerdict !== false)) {
        diagnostics.push(lowBitError("Galerina_LOWBIT_AI_REVIEW_AUTHORITY_CLAIM", "Explanations are untrusted and never change a verdict.", "outputTrust"));
    }
    if (k3if(!Number.isSafeInteger(contract.maxOutputTokens) || contract.maxOutputTokens <= 0 || contract.maxOutputTokens > LOWBIT_REVIEW_MAX_OUTPUT_TOKENS)) {
        diagnostics.push(lowBitError("Galerina_LOWBIT_AI_REVIEW_OUTPUT_LIMIT_INVALID", `maxOutputTokens must be an integer in 1..${LOWBIT_REVIEW_MAX_OUTPUT_TOKENS}.`, "maxOutputTokens"));
    }
    if (k3if(!Number.isSafeInteger(contract.timeoutMs) || contract.timeoutMs <= 0 || contract.timeoutMs > LOWBIT_REVIEW_MAX_TIMEOUT_MS)) {
        diagnostics.push(lowBitError("Galerina_LOWBIT_AI_REVIEW_TIMEOUT_INVALID", `timeoutMs must be an integer in 1..${LOWBIT_REVIEW_MAX_TIMEOUT_MS}.`, "timeoutMs"));
    }
    return diagnostics;
}
