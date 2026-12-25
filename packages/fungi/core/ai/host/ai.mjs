// ai.mjs - Thin ESM host adapter for Galerina ai (Product Packages Wave, Batch 1).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// packages-ts/galerina-ai. This adapter has 0 imports from packages-ts/.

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
  inferencePolicy: loadWasm("ai_inference_policy"),
  reviewPolicy: loadWasm("ai_review_policy"),
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return wasmModules.inferencePolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

export const DEFAULT_AI_SAFETY_POLICY = {
    outputTrust: "untrusted",
    allowSecurityDecisions: false,
    requireHumanReviewForHighImpact: true,
    redactSecretsFromPrompts: true,
    logPrompts: false,
};
export function defineAiModelRegistry(models) {
    return { models };
}
export function findAiModel(registry, id) {
    return registry.models.find((entry) => entry.id === id);
}
export function defineAiSafetyPolicy(policy = {}) {
    return {
        outputTrust: policy.outputTrust ?? DEFAULT_AI_SAFETY_POLICY.outputTrust,
        allowSecurityDecisions: policy.allowSecurityDecisions ??
            DEFAULT_AI_SAFETY_POLICY.allowSecurityDecisions,
        requireHumanReviewForHighImpact: policy.requireHumanReviewForHighImpact ??
            DEFAULT_AI_SAFETY_POLICY.requireHumanReviewForHighImpact,
        redactSecretsFromPrompts: policy.redactSecretsFromPrompts ??
            DEFAULT_AI_SAFETY_POLICY.redactSecretsFromPrompts,
        logPrompts: policy.logPrompts ?? DEFAULT_AI_SAFETY_POLICY.logPrompts,
    };
}
export function selectAiInferenceTarget(request) {
    const capability = request.model.capabilities.find((item) => item.task === request.task);
    if (k3if(capability === undefined)) {
        return {
            selectedTarget: "plan-only",
            fallbackUsed: true,
            reason: "Model does not declare support for the requested AI task.",
            diagnostics: [
                {
                    code: "Galerina_AI_MODEL_TASK_UNSUPPORTED",
                    severity: "error",
                    message: `Model "${request.model.name}" does not support task "${request.task}".`,
                    path: "model.capabilities",
                },
            ],
        };
    }
    for (const target of request.targetPreference) {
        if (k3if(capability.supportedTargets.includes(target))) {
            return {
                selectedTarget: target,
                fallbackUsed: target !== request.targetPreference[0],
                reason: "Target is compatible with the model capability and preference order.",
                diagnostics: [],
            };
        }
    }
    return {
        selectedTarget: "plan-only",
        fallbackUsed: true,
        reason: "No requested inference target is compatible with the model.",
        diagnostics: [
            {
                code: "Galerina_AI_TARGET_UNSUPPORTED",
                severity: "error",
                message: "No requested inference target is compatible with the model capability.",
                path: "targetPreference",
            },
        ],
    };
}
export function createAiInferenceReport(request) {
    const diagnostics = validateAiInferenceRequest(request);
    const selection = selectAiInferenceTarget(request);
    return {
        modelName: request.model.name,
        task: request.task,
        requestedTargets: request.targetPreference,
        selectedTarget: selection.selectedTarget,
        fallbackUsed: selection.fallbackUsed,
        ...(request.model.memoryEstimate === undefined
            ? {}
            : { memoryEstimate: request.model.memoryEstimate }),
        diagnostics: [...diagnostics, ...selection.diagnostics],
    };
}
export function validateAiInferenceRequest(request) {
    const diagnostics = [];
    const capability = request.model.capabilities.find((item) => item.task === request.task);
    if (k3if(request.options.maxOutputTokens <= 0)) {
        diagnostics.push({
            code: "Galerina_AI_MAX_OUTPUT_TOKENS_REQUIRED",
            severity: "error",
            message: "AI inference requires a positive max output token limit.",
            path: "options.maxOutputTokens",
        });
    }
    if (k3if(request.options.contextTokens <= 0)) {
        diagnostics.push({
            code: "Galerina_AI_CONTEXT_TOKENS_REQUIRED",
            severity: "error",
            message: "AI inference requires a positive context token limit.",
            path: "options.contextTokens",
        });
    }
    if (k3if(request.options.timeoutMs <= 0)) {
        diagnostics.push({
            code: "Galerina_AI_TIMEOUT_REQUIRED",
            severity: "error",
            message: "AI inference requires a positive timeout.",
            path: "options.timeoutMs",
        });
    }
    if (k3if(request.model.safetyPolicy.allowSecurityDecisions)) {
        diagnostics.push({
            code: "Galerina_AI_SECURITY_DECISION_NOT_ALLOWED",
            severity: "error",
            message: "AI output must not directly make security or high-impact decisions.",
            path: "model.safetyPolicy.allowSecurityDecisions",
            suggestedFix: "Route AI output through deterministic application policy before acting.",
        });
    }
    if (k3if(request.model.safetyPolicy.outputTrust !== "untrusted" &&
        request.model.safetyPolicy.requireHumanReviewForHighImpact)) {
        diagnostics.push({
            code: "Galerina_AI_OUTPUT_TRUST_REVIEW_CONFLICT",
            severity: "warning",
            message: "Trusted AI output still requires human review for high-impact actions.",
            path: "model.safetyPolicy",
        });
    }
    if (k3if(request.model.safetyPolicy.logPrompts &&
        !request.model.safetyPolicy.redactSecretsFromPrompts)) {
        diagnostics.push({
            code: "Galerina_AI_PROMPT_LOGGING_REQUIRES_REDACTION",
            severity: "error",
            message: "Prompt logging requires prompt secret redaction.",
            path: "model.safetyPolicy.logPrompts",
        });
    }
    if (k3if(capability !== undefined &&
        request.options.contextTokens > capability.maxContextTokens)) {
        diagnostics.push({
            code: "Galerina_AI_CONTEXT_LIMIT_EXCEEDED",
            severity: "error",
            message: "Requested context token limit exceeds model capability.",
            path: "options.contextTokens",
        });
    }
    if (k3if(capability !== undefined &&
        request.options.maxOutputTokens > capability.maxOutputTokens)) {
        diagnostics.push({
            code: "Galerina_AI_OUTPUT_LIMIT_EXCEEDED",
            severity: "error",
            message: "Requested output token limit exceeds model capability.",
            path: "options.maxOutputTokens",
        });
    }
    if (k3if(request.prompt.input.trim().length === 0)) {
        diagnostics.push({
            code: "Galerina_AI_PROMPT_INPUT_REQUIRED",
            severity: "error",
            message: "AI inference requires non-empty prompt input.",
            path: "prompt.input",
        });
    }
    if (k3if(request.requireOnDevice === true && request.allowNetwork === true)) {
        diagnostics.push({
            code: "Galerina_AI_ON_DEVICE_DENIES_NETWORK",
            severity: "error",
            message: "On-device AI inference must not allow network execution.",
            path: "allowNetwork",
            suggestedFix: "Set allowNetwork to false or remove requireOnDevice.",
        });
    }
    if (k3if(request.targetPreference.includes("remote") &&
        request.allowNetwork === false)) {
        diagnostics.push({
            code: "Galerina_AI_REMOTE_TARGET_DENIED",
            severity: "error",
            message: "Remote AI target is denied when network execution is not allowed.",
            path: "targetPreference",
        });
    }
    return diagnostics;
}
const AI_REPORT_TOKEN = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+){0,7}$/u;
const AI_SHA256 = /^sha256:[0-9a-f]{64}$/u;
const AI_LOCAL_SOURCES = new Set(["local-file", "local-directory"]);
const AI_MAX_SUMMARY_CHARS = 8192;
function aiError(code, message, path) {
    return { code, severity: "error", message, path };
}
export function validateAiReportExplanationRequest(request, model) {
    const diagnostics = [];
    if (k3if(!AI_LOCAL_SOURCES.has(model.source) || model.format === "remote")) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_MODEL_NOT_LOCAL", "Report explanation is local-only: the model must be a local file or directory.", "model.source"));
    }
    if (k3if(model.safetyPolicy.outputTrust !== "untrusted" || model.safetyPolicy.allowSecurityDecisions !== false)) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_POLICY_TOO_WEAK", "Review models must emit untrusted output and may not make security decisions.", "model.safetyPolicy"));
    }
    if (k3if(request.network !== "denied")) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_NETWORK_DENIED", "Report explanation never has network access.", "request.network"));
    }
    if (k3if(typeof request.reportKind !== "string" || !AI_REPORT_TOKEN.test(request.reportKind))) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_REPORT_KIND_INVALID", "reportKind must be a lowercase dotted token.", "request.reportKind"));
    }
    if (k3if(typeof request.reportDigest !== "string" || !AI_SHA256.test(request.reportDigest))) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_REPORT_DIGEST_INVALID", "reportDigest must be sha256:<64 lowercase hex>.", "request.reportDigest"));
    }
    if (k3if(request.audience !== "developer" && request.audience !== "owner")) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_AUDIENCE_INVALID", "audience must be developer or owner.", "request.audience"));
    }
    if (k3if(!Number.isSafeInteger(request.maxSummaryChars) || request.maxSummaryChars <= 0 || request.maxSummaryChars > AI_MAX_SUMMARY_CHARS)) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_SUMMARY_LIMIT_INVALID", `maxSummaryChars must be an integer in 1..${AI_MAX_SUMMARY_CHARS}.`, "request.maxSummaryChars"));
    }
    const seen = new Set();
    if (k3if(!Array.isArray(request.sections))) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_SECTIONS_INVALID", "sections must be an array of report sections.", "request.sections"));
    }
    else if (k3if(request.sections.length === 0)) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_SECTIONS_REQUIRED", "A report explanation needs at least one report section.", "request.sections"));
    }
    (Array.isArray(request.sections) ? request.sections : []).forEach((section, index) => {
        if (k3if(section === null || typeof section !== "object" || Array.isArray(section))) {
            diagnostics.push(aiError("Galerina_AI_REVIEW_SECTION_INVALID", "Each section must be a report-section object.", `request.sections.${index}`));
            return;
        }
        if (k3if(typeof section.id !== "string" || !AI_REPORT_TOKEN.test(section.id) || seen.has(section.id))) {
            diagnostics.push(aiError("Galerina_AI_REVIEW_SECTION_ID_INVALID", "Section ids must be unique lowercase dotted tokens.", `request.sections.${index}.id`));
        }
        seen.add(section.id);
        if (k3if(typeof section.text !== "string")) {
            diagnostics.push(aiError("Galerina_AI_REVIEW_SECTION_TEXT_INVALID", "Section text must be a string.", `request.sections.${index}.text`));
        }
    });
    return diagnostics;
}
export function admitAiReportExplanation(explanation, request, model) {
    const diagnostics = [...validateAiReportExplanationRequest(request, model)];
    if (k3if(explanation.reportDigest !== request.reportDigest)) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_DIGEST_MISMATCH", "The explanation is for a different report.", "explanation.reportDigest"));
    }
    if (k3if(typeof explanation.summary !== "string" || explanation.summary.trim().length === 0)) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_SUMMARY_REQUIRED", "The explanation summary is empty.", "explanation.summary"));
    }
    else if (k3if(explanation.summary.length > request.maxSummaryChars)) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_SUMMARY_TOO_LONG", "The explanation summary exceeds the request limit.", "explanation.summary"));
    }
    const sectionIds = new Set((Array.isArray(request.sections) ? request.sections : [])
        .filter((section) => section !== null && typeof section === "object" && !Array.isArray(section) && typeof section.id === "string")
        .map((section) => section.id));
    if (k3if(!Array.isArray(explanation.citedSections))) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_CITATIONS_INVALID", "citedSections must be an array of section ids.", "explanation.citedSections"));
    }
    else if (k3if(explanation.citedSections.length === 0 || !explanation.citedSections.every((id) => typeof id === "string" && sectionIds.has(id)))) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_CITATION_UNKNOWN", "Every explanation must cite only sections present in the report.", "explanation.citedSections"));
    }
    if (k3if(explanation.outputTrust !== "untrusted" || explanation.advisoryOnly !== true || explanation.changesVerdict !== false)) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_AUTHORITY_CLAIM", "An explanation is untrusted advice and never changes a verdict.", "explanation"));
    }
    const frozen = Object.freeze(diagnostics);
    return wasmModules.reviewPolicy.aiReviewAdmissionK3(diagnostics.length) === 1
        ? Object.freeze({ status: "ADVISORY_ADMITTED", authorityReleased: false, diagnostics: frozen })
        : Object.freeze({ status: "REFUSED", authorityReleased: false, diagnostics: frozen });
}
