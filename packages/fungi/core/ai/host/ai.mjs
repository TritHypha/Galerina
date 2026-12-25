// ai.mjs - ESM host adapter for Galerina ai (@galerina/ai).
//
// Pure decision policies live in zero-import .fungi WASM modules under ../wasm/:
//   ai_token_validators  - report-token grammar, sha256 report digest, local model
//                          sources, and the "remote"/"untrusted"/"denied"/"developer"/"owner" literals
//   ai_inference_policy  - inference request diagnostics and target-selection decisions
//   ai_review_policy     - local report-explanation request and admission decisions
// Blank-after-trim checks (full ECMAScript trim set), strict string equality, and
// Set-semantics snapshots come from @galerina/core-helpers.
// Every Boolean branch condition observed by this adapter is decided by a WASM K3
// policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken, fail closed).
// Public API shapes, diagnostics, and edge-case semantics match
// archive-ts-packages/galerina-ai. This adapter has 0 imports from packages-ts/,
// 0 JS regexes, and 0 JS Sets.

import {
  wasm,
  b,
  isSafeI64,
  toI64,
  callByteValidator,
  stringsEqualK3,
  isNonBlankTrimmedK3,
  setSnapshot,
  snapshotHas,
} from "./_k3.mjs";
import { isAiReportTokenK3, isAiReportDigestK3 } from "./_k3.mjs";

export const wasmModules = Object.freeze({
  inferencePolicy: wasm.inferencePolicy,
  reviewPolicy: wasm.reviewPolicy,
  tokenValidators: wasm.tokenValidators,
});

const ip = wasm.inferencePolicy;
const rp = wasm.reviewPolicy;
const tv = wasm.tokenValidators;

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return ip.conditionVerdictK3(b(condition)) === 1;
}

// Literal / vocabulary verdict for a value. Strict comparisons and Set.has never
// coerce, so non-strings are simply not equal / not members (-1). Strings longer
// than the slice bound cannot equal a short literal either.
function literalK3(fnName, value) {
  if (typeof value !== "string") return -1;
  return callByteValidator(tv, fnName, value);
}

// Strict equality (+1 equal, -1 unequal) for arbitrary values, with string
// comparison decided by the core-helpers constant-time byte equality.
function strictEqualK3(a, c) {
  if (typeof a === "string" && typeof c === "string") {
    const v = stringsEqualK3(a, c);
    if (v === 1 || v === -1) return v;
  }
  return a === c ? 1 : -1;
}


function addSameValueZero(list, value) {
  if (!snapshotHas(list, value)) list.push(value);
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
    return registry.models.find((entry) => strictEqualK3(entry.id, id) === 1);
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

function findCapability(request) {
    return request.model.capabilities.find((item) => strictEqualK3(item.task, request.task) === 1);
}

export function selectAiInferenceTarget(request) {
    const capability = findCapability(request);
    if (k3if(ip.capabilityMissingK3(b(capability !== undefined)) === 1)) {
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
        if (k3if(ip.targetSupportedK3(b(capability.supportedTargets.includes(target))) === 1)) {
            return {
                selectedTarget: target,
                fallbackUsed: ip.fallbackUsedK3(strictEqualK3(target, request.targetPreference[0])) === 1,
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
        ...(ip.memoryEstimatePresentK3(b(request.model.memoryEstimate === undefined)) === 1
            ? { memoryEstimate: request.model.memoryEstimate }
            : {}),
        diagnostics: [...diagnostics, ...selection.diagnostics],
    };
}

// Legacy: request.prompt.input.trim().length === 0. Non-strings run the native trim on
// the original expression so hostile-input TypeError messages keep the legacy receiver text.
function promptBlank(request) {
    const value = request.prompt.input;
    let nonBlank;
    if (typeof value !== "string") {
        nonBlank = request.prompt.input.trim().length === 0 ? -1 : 1;
    } else {
        nonBlank = isNonBlankTrimmedK3(value);
    }
    return ip.requiredTextBlankK3(nonBlank) === 1;
}

export function validateAiInferenceRequest(request) {
    const diagnostics = [];
    const capability = findCapability(request);
    if (k3if(ip.positiveLimitMissingK3(b(request.options.maxOutputTokens <= 0)) === 1)) {
        diagnostics.push({
            code: "Galerina_AI_MAX_OUTPUT_TOKENS_REQUIRED",
            severity: "error",
            message: "AI inference requires a positive max output token limit.",
            path: "options.maxOutputTokens",
        });
    }
    if (k3if(ip.positiveLimitMissingK3(b(request.options.contextTokens <= 0)) === 1)) {
        diagnostics.push({
            code: "Galerina_AI_CONTEXT_TOKENS_REQUIRED",
            severity: "error",
            message: "AI inference requires a positive context token limit.",
            path: "options.contextTokens",
        });
    }
    if (k3if(ip.positiveLimitMissingK3(b(request.options.timeoutMs <= 0)) === 1)) {
        diagnostics.push({
            code: "Galerina_AI_TIMEOUT_REQUIRED",
            severity: "error",
            message: "AI inference requires a positive timeout.",
            path: "options.timeoutMs",
        });
    }
    if (k3if(ip.securityDecisionAllowedK3(b(request.model.safetyPolicy.allowSecurityDecisions)) === 1)) {
        diagnostics.push({
            code: "Galerina_AI_SECURITY_DECISION_NOT_ALLOWED",
            severity: "error",
            message: "AI output must not directly make security or high-impact decisions.",
            path: "model.safetyPolicy.allowSecurityDecisions",
            suggestedFix: "Route AI output through deterministic application policy before acting.",
        });
    }
    if (k3if(outputTrustReviewConflict(request))) {
        diagnostics.push({
            code: "Galerina_AI_OUTPUT_TRUST_REVIEW_CONFLICT",
            severity: "warning",
            message: "Trusted AI output still requires human review for high-impact actions.",
            path: "model.safetyPolicy",
        });
    }
    if (k3if(promptLoggingWithoutRedaction(request))) {
        diagnostics.push({
            code: "Galerina_AI_PROMPT_LOGGING_REQUIRES_REDACTION",
            severity: "error",
            message: "Prompt logging requires prompt secret redaction.",
            path: "model.safetyPolicy.logPrompts",
        });
    }
    if (k3if(capabilityLimitExceeded(capability, () => request.options.contextTokens > capability.maxContextTokens))) {
        diagnostics.push({
            code: "Galerina_AI_CONTEXT_LIMIT_EXCEEDED",
            severity: "error",
            message: "Requested context token limit exceeds model capability.",
            path: "options.contextTokens",
        });
    }
    if (k3if(capabilityLimitExceeded(capability, () => request.options.maxOutputTokens > capability.maxOutputTokens))) {
        diagnostics.push({
            code: "Galerina_AI_OUTPUT_LIMIT_EXCEEDED",
            severity: "error",
            message: "Requested output token limit exceeds model capability.",
            path: "options.maxOutputTokens",
        });
    }
    if (k3if(promptBlank(request))) {
        diagnostics.push({
            code: "Galerina_AI_PROMPT_INPUT_REQUIRED",
            severity: "error",
            message: "AI inference requires non-empty prompt input.",
            path: "prompt.input",
        });
    }
    if (k3if(ip.onDeviceNetworkConflictK3(b(request.requireOnDevice === true), b(request.allowNetwork === true)) === 1)) {
        diagnostics.push({
            code: "Galerina_AI_ON_DEVICE_DENIES_NETWORK",
            severity: "error",
            message: "On-device AI inference must not allow network execution.",
            path: "allowNetwork",
            suggestedFix: "Set allowNetwork to false or remove requireOnDevice.",
        });
    }
    if (k3if(remoteTargetDenied(request))) {
        diagnostics.push({
            code: "Galerina_AI_REMOTE_TARGET_DENIED",
            severity: "error",
            message: "Remote AI target is denied when network execution is not allowed.",
            path: "targetPreference",
        });
    }
    return diagnostics;
}

// Legacy: outputTrust !== "untrusted" && requireHumanReviewForHighImpact (short-circuit).
function outputTrustReviewConflict(request) {
    const untrusted = literalK3("isUntrustedLiteralK3", request.model.safetyPolicy.outputTrust);
    const review = untrusted === -1 ? b(request.model.safetyPolicy.requireHumanReviewForHighImpact) : 0;
    return ip.outputTrustReviewConflictK3(untrusted, review) === 1;
}

// Legacy: logPrompts && !redactSecretsFromPrompts (short-circuit).
function promptLoggingWithoutRedaction(request) {
    const log = b(request.model.safetyPolicy.logPrompts);
    const redact = log === 1 ? b(request.model.safetyPolicy.redactSecretsFromPrompts) : 1;
    return ip.promptLoggingWithoutRedactionK3(log, redact) === 1;
}

// Legacy: capability !== undefined && comparison (short-circuit).
function capabilityLimitExceeded(capability, comparison) {
    const present = b(capability !== undefined);
    const exceeds = present === 1 ? b(comparison()) : 0;
    return ip.capabilityLimitExceededK3(present, exceeds) === 1;
}

// Legacy: targetPreference.includes("remote") && allowNetwork === false (short-circuit).
function remoteTargetDenied(request) {
    const includesRemote = b(request.targetPreference.includes("remote"));
    const networkFalse = includesRemote === 1 ? b(request.allowNetwork === false) : 0;
    return ip.remoteTargetDeniedK3(includesRemote, networkFalse) === 1;
}

const AI_MAX_SUMMARY_CHARS = 8192;
function aiError(code, message, path) {
    return { code, severity: "error", message, path };
}

function reviewModelNotLocal(model) {
    const local = literalK3("isLocalModelSourceK3", model.source);
    const remote = local === 1 ? literalK3("isRemoteLiteralK3", model.format) : -1;
    return rp.reviewModelNotLocalK3(local, remote) === 1;
}

function reviewPolicyTooWeak(model) {
    const untrusted = literalK3("isUntrustedLiteralK3", model.safetyPolicy.outputTrust);
    const allowFalse = untrusted === 1 ? b(model.safetyPolicy.allowSecurityDecisions === false) : 0;
    return rp.reviewPolicyTooWeakK3(untrusted, allowFalse) === 1;
}

function patternInvalid(value, verdict) {
    const isString = typeof value === "string";
    const v = isString ? verdict(value) : -1;
    return rp.stringPatternInvalidK3(b(isString), v) === 1;
}

function audienceInvalid(audience) {
    const developer = literalK3("isDeveloperLiteralK3", audience);
    const owner = developer === 1 ? -1 : literalK3("isOwnerLiteralK3", audience);
    return rp.audienceInvalidK3(developer, owner) === 1;
}

export function validateAiReportExplanationRequest(request, model) {
    const diagnostics = [];
    if (k3if(reviewModelNotLocal(model))) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_MODEL_NOT_LOCAL", "Report explanation is local-only: the model must be a local file or directory.", "model.source"));
    }
    if (k3if(reviewPolicyTooWeak(model))) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_POLICY_TOO_WEAK", "Review models must emit untrusted output and may not make security decisions.", "model.safetyPolicy"));
    }
    if (k3if(rp.reviewNetworkNotDeniedK3(literalK3("isDeniedLiteralK3", request.network)) === 1)) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_NETWORK_DENIED", "Report explanation never has network access.", "request.network"));
    }
    if (k3if(patternInvalid(request.reportKind, isAiReportTokenK3))) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_REPORT_KIND_INVALID", "reportKind must be a lowercase dotted token.", "request.reportKind"));
    }
    if (k3if(patternInvalid(request.reportDigest, isAiReportDigestK3))) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_REPORT_DIGEST_INVALID", "reportDigest must be sha256:<64 lowercase hex>.", "request.reportDigest"));
    }
    if (k3if(audienceInvalid(request.audience))) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_AUDIENCE_INVALID", "audience must be developer or owner.", "request.audience"));
    }
    if (k3if(rp.summaryLimitInvalidK3(b(isSafeI64(request.maxSummaryChars)), toI64(request.maxSummaryChars)) === 1)) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_SUMMARY_LIMIT_INVALID", `maxSummaryChars must be an integer in 1..${AI_MAX_SUMMARY_CHARS}.`, "request.maxSummaryChars"));
    }
    const seen = [];
    const sectionsAreArray = Array.isArray(request.sections);
    if (k3if(rp.sectionsNotArrayK3(b(sectionsAreArray)) === 1)) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_SECTIONS_INVALID", "sections must be an array of report sections.", "request.sections"));
    }
    else if (k3if(rp.sectionsEmptyK3(b(request.sections.length === 0)) === 1)) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_SECTIONS_REQUIRED", "A report explanation needs at least one report section.", "request.sections"));
    }
    (sectionsAreArray ? request.sections : []).forEach((section, index) => {
        if (k3if(rp.sectionInvalidK3(b(section === null || typeof section !== "object" || Array.isArray(section))) === 1)) {
            diagnostics.push(aiError("Galerina_AI_REVIEW_SECTION_INVALID", "Each section must be a report-section object.", `request.sections.${index}`));
            return;
        }
        if (k3if(sectionIdInvalid(section, seen))) {
            diagnostics.push(aiError("Galerina_AI_REVIEW_SECTION_ID_INVALID", "Section ids must be unique lowercase dotted tokens.", `request.sections.${index}.id`));
        }
        addSameValueZero(seen, section.id);
        if (k3if(rp.sectionTextInvalidK3(b(typeof section.text === "string")) === 1)) {
            diagnostics.push(aiError("Galerina_AI_REVIEW_SECTION_TEXT_INVALID", "Section text must be a string.", `request.sections.${index}.text`));
        }
    });
    return diagnostics;
}

// Legacy: typeof section.id !== "string" || !token pattern matches section.id || seen.has(section.id).
function sectionIdInvalid(section, seen) {
    const id = section.id;
    const isString = typeof id === "string";
    const tokenValid = isString ? isAiReportTokenK3(id) : -1;
    const seenFlag = isString && tokenValid === 1 ? b(snapshotHas(seen, id)) : 0;
    return rp.sectionIdInvalidK3(b(isString), tokenValid, seenFlag) === 1;
}

// Legacy summary: typeof explanation.summary !== "string" || explanation.summary.trim().length === 0.
function summaryRequired(explanation) {
    const summary = explanation.summary;
    const isString = typeof summary === "string";
    const nonBlank = isString ? isNonBlankTrimmedK3(summary) : -1;
    return rp.summaryRequiredK3(b(isString), nonBlank) === 1;
}

function authorityClaim(explanation) {
    const untrusted = literalK3("isUntrustedLiteralK3", explanation.outputTrust);
    const advisory = untrusted === 1 ? b(explanation.advisoryOnly === true) : 1;
    const changes = untrusted === 1 && advisory === 1 ? b(explanation.changesVerdict === false) : 0;
    return rp.authorityClaimK3(untrusted, advisory, changes) === 1;
}

export function admitAiReportExplanation(explanation, request, model) {
    const diagnostics = [...validateAiReportExplanationRequest(request, model)];
    if (k3if(rp.digestMismatchK3(strictEqualK3(explanation.reportDigest, request.reportDigest)) === 1)) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_DIGEST_MISMATCH", "The explanation is for a different report.", "explanation.reportDigest"));
    }
    if (k3if(summaryRequired(explanation))) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_SUMMARY_REQUIRED", "The explanation summary is empty.", "explanation.summary"));
    }
    else if (k3if(rp.summaryTooLongK3(b(explanation.summary.length > request.maxSummaryChars)) === 1)) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_SUMMARY_TOO_LONG", "The explanation summary exceeds the request limit.", "explanation.summary"));
    }
    const sectionIds = setSnapshot((Array.isArray(request.sections) ? request.sections : [])
        .filter((section) => section !== null && typeof section === "object" && !Array.isArray(section) && typeof section.id === "string")
        .map((section) => section.id));
    if (k3if(rp.citationsInvalidK3(b(Array.isArray(explanation.citedSections))) === 1)) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_CITATIONS_INVALID", "citedSections must be an array of section ids.", "explanation.citedSections"));
    }
    else if (k3if(rp.citationUnknownK3(b(explanation.citedSections.length === 0), b(explanation.citedSections.every((id) => typeof id === "string" && snapshotHas(sectionIds, id)))) === 1)) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_CITATION_UNKNOWN", "Every explanation must cite only sections present in the report.", "explanation.citedSections"));
    }
    if (k3if(authorityClaim(explanation))) {
        diagnostics.push(aiError("Galerina_AI_REVIEW_AUTHORITY_CLAIM", "An explanation is untrusted advice and never changes a verdict.", "explanation"));
    }
    const frozen = Object.freeze(diagnostics);
    return rp.aiReviewAdmissionK3(diagnostics.length) === 1
        ? Object.freeze({ status: "ADVISORY_ADMITTED", authorityReleased: false, diagnostics: frozen })
        : Object.freeze({ status: "REFUSED", authorityReleased: false, diagnostics: frozen });
}
