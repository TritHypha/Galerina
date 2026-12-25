// data-html.mjs - Thin ESM host adapter for Galerina data-html (@galerina/data-html, Product Packages Wave, Batch 2).
//
// Pure parse-mode, extraction-target, unsafe-kind, and unsafe-action vocabularies, blank-string
// trimming (full ECMAScript trim set), sanitize-allowlist tag/attribute normalisation and
// forbidden executable-tag / on* event-handler checks, diagnostic warning-severity matching,
// positive/non-negative safe-integer bounds, the empty-allowlist warning, and unsafe-finding
// total accumulation live in zero-import .fungi WASM modules under ../wasm/.
// Public API shapes, diagnostics, and edge-case semantics match archive-ts-packages/galerina-data-html.
// This adapter has 0 imports from packages-ts/, 0 JS regexes, and 0 JS vocabulary tables/Sets.

import {
  wasm,
  b,
  isSafeI64,
  toI64,
  callByteValidator,
  isNonBlankWasmK3,
  trimWasm,
  classifyTagWasm,
  classifyAttributeWasm,
} from "./_k3.mjs";

export const wasmModules = Object.freeze({
  tokenValidators: wasm.tokenValidators,
  contractPolicy: wasm.contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return wasm.contractPolicy.conditionVerdictK3(b(condition)) === 1;
}

// Blank-after-trim decision for string inputs; call sites evaluate the native
// `<expr>.trim()` themselves for non-strings so hostile-input TypeError messages
// keep the legacy receiver text (e.g. "plan.name.trim is not a function").
function isBlankString(value) {
  return isNonBlankWasmK3(value) !== 1;
}

// Legacy: tag.trim().toLowerCase(). The trim offsets come from WASM; default case mapping is
// applied for the diagnostic text only (decisions use the WASM ASCII-case-insensitive classifiers).
// Legacy: tag.trim().toLowerCase(). The trim offsets come from WASM; default case mapping is
// applied for the diagnostic text only (decisions use the WASM ASCII-case-insensitive classifiers).
function normaliseName(value) {
  return trimWasm(value).toLowerCase();
}

// Set.prototype.has never coerces: non-string values are simply not members.
function vocabCode(fnName, value) {
  if (typeof value !== "string") return -1;
  return callByteValidator(wasm.tokenValidators, fnName, value);
}

function isPositiveSafeInteger(value) {
  return wasm.contractPolicy.isPositiveSafeI64K3(b(isSafeI64(value)), toI64(value)) === 1;
}

function lengthIsZero(length) {
  return wasm.contractPolicy.isZeroLengthK3(b(isSafeI64(length)), toI64(length)) === 1;
}

function isWarningSeverity(severity) {
  if (typeof severity !== "string") return false;
  return callByteValidator(wasm.tokenValidators, "isWarningSeverityK3", severity) === 1;
}

// HTML parse, sanitize, render, extraction and search-document contracts.
//
// This package defines typed boundaries, not a browser or layout engine.
// Sanitization is deny-by-default: only what an allowlist names may survive,
// executable content may never be allowlisted, and every unsafe finding must
// record what was done about it (removed or escaped — "kept" is not an
// outcome a sanitizer can report).
function htmlDiagnostic(code, severity, message, path) {
    return {
        code,
        severity,
        message,
        ...(path === undefined ? {} : { path }),
    };
}
export function validateHtmlParsePlan(plan) {
    const diagnostics = [];
    if (k3if((typeof plan.name === "string" ? isBlankString(plan.name) : plan.name.trim().length === 0))) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_PLAN_NAME_REQUIRED", "error", "HTML parse plan requires a name.", "name"));
    }
    if (k3if(vocabCode("classifyHtmlParseMode", plan.mode) < 1)) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_PARSE_MODE_UNKNOWN", "error", `HTML parse mode "${String(plan.mode)}" is not a known mode.`, "mode"));
    }
    if (k3if(!isPositiveSafeInteger(plan.maxInputBytes))) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_INPUT_LIMIT_REQUIRED", "error", "HTML parse plan requires a positive integer maxInputBytes; unbounded parse is unsafe.", "maxInputBytes"));
    }
    const nodeCountPresent = plan.maxNodeCount !== undefined;
    if (k3if(wasm.contractPolicy.optionalPositiveSafeI64K3(b(nodeCountPresent), b(isSafeI64(plan.maxNodeCount)), toI64(plan.maxNodeCount)) !== 1)) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_NODE_LIMIT_INVALID", "error", "HTML parse plan maxNodeCount, when set, must be a positive integer.", "maxNodeCount"));
    }
    return diagnostics;
}
// Deny-by-default sanitization. An empty allowlist is safe (nothing renders)
// but almost never intended, so it warns. Executable tags and event-handler
// attributes inside the allowlist are errors: an allowlist that names them
// is not a sanitize policy.
export function validateHtmlSanitizePolicy(policy, path = "sanitize") {
    const diagnostics = [];
    if (k3if((typeof policy.name === "string" ? isBlankString(policy.name) : policy.name.trim().length === 0))) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_POLICY_NAME_REQUIRED", "error", "HTML sanitize policy requires a name.", `${path}.name`));
    }
    const tagsLen = policy.allowedTags.length;
    const attrsLen = policy.allowedAttributes.length;
    if (k3if(wasm.contractPolicy.allowlistEmptyWarningK3(b(isSafeI64(tagsLen)), toI64(tagsLen), b(isSafeI64(attrsLen)), toI64(attrsLen)) === 1)) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_ALLOWLIST_EMPTY", "warning", "HTML sanitize allowlist is empty; the policy is valid but renders nothing.", `${path}.allowedTags`));
    }
    policy.allowedTags.forEach((tag, index) => {
        const normalised = typeof tag === "string" ? normaliseName(tag) : tag.trim().toLowerCase();
        // Boxed String objects reach here via native trim; classify their normalised text.
        const verdict = classifyTagWasm(typeof tag === "string" ? tag : normalised);
        if (k3if(verdict === 2)) {
            diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_TAG_NAME_REQUIRED", "error", "HTML allowlisted tag names must be non-empty.", `${path}.allowedTags.${index}`));
            return;
        }
        if (k3if(verdict === 3)) {
            diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_UNSAFE_TAG_FORBIDDEN", "error", `Tag "${normalised}" is executable content and may never be allowlisted.`, `${path}.allowedTags.${index}`));
        }
    });
    policy.allowedAttributes.forEach((attribute, index) => {
        const normalised = typeof attribute === "string" ? normaliseName(attribute) : attribute.trim().toLowerCase();
        const verdict = classifyAttributeWasm(typeof attribute === "string" ? attribute : normalised);
        if (k3if(verdict === 2)) {
            diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_ATTRIBUTE_NAME_REQUIRED", "error", "HTML allowlisted attribute names must be non-empty.", `${path}.allowedAttributes.${index}`));
            return;
        }
        // Every on* attribute is an inline event handler — script by another
        // name — so the whole namespace is forbidden, not an enumerated list.
        if (k3if(verdict === 3)) {
            diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_EVENT_HANDLER_FORBIDDEN", "error", `Attribute "${normalised}" is an event handler and may never be allowlisted.`, `${path}.allowedAttributes.${index}`));
        }
    });
    return diagnostics;
}
export function validateHtmlRenderPlan(plan) {
    const diagnostics = [];
    if (k3if((typeof plan.name === "string" ? isBlankString(plan.name) : plan.name.trim().length === 0))) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_PLAN_NAME_REQUIRED", "error", "HTML render plan requires a name.", "name"));
    }
    diagnostics.push(...validateHtmlSanitizePolicy(plan.sanitize));
    return diagnostics;
}
export function validateHtmlExtractionPlan(plan) {
    const diagnostics = [];
    if (k3if((typeof plan.source === "string" ? isBlankString(plan.source) : plan.source.trim().length === 0))) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_EXTRACTION_SOURCE_REQUIRED", "error", "HTML extraction plan requires a source.", "source"));
    }
    if (k3if(lengthIsZero(plan.targets.length))) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_EXTRACTION_TARGETS_REQUIRED", "error", "HTML extraction plan requires at least one target.", "targets"));
    }
    plan.targets.forEach((target, index) => {
        if (k3if(vocabCode("classifyHtmlExtractionTarget", target) < 1)) {
            diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_EXTRACTION_TARGET_UNKNOWN", "error", `HTML extraction target "${String(target)}" is not a known target.`, `targets.${index}`));
        }
    });
    return diagnostics;
}
export function validateHtmlSearchDocumentPlan(plan) {
    const diagnostics = [];
    if (k3if((typeof plan.documentId === "string" ? isBlankString(plan.documentId) : plan.documentId.trim().length === 0))) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_SEARCH_DOCUMENT_ID_REQUIRED", "error", "HTML search document requires a document id.", "documentId"));
    }
    if (k3if(lengthIsZero(plan.fields.length))) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_SEARCH_FIELDS_REQUIRED", "error", "HTML search document requires at least one field.", "fields"));
    }
    plan.fields.forEach((field, index) => {
        if (k3if((typeof field.name === "string" ? isBlankString(field.name) : field.name.trim().length === 0))) {
            diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_SEARCH_FIELD_NAME_REQUIRED", "error", "HTML search document field requires a name.", `fields.${index}.name`));
        }
        if (k3if(vocabCode("classifyHtmlExtractionTarget", field.from) < 1)) {
            diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_SEARCH_FIELD_SOURCE_UNKNOWN", "error", `HTML search document field source "${String(field.from)}" is not a known extraction target.`, `fields.${index}.from`));
        }
    });
    return diagnostics;
}
// Unsafe element/attribute report. Fail-closed: a finding whose action is
// not a known safe disposition (removed/escaped) is an error — it means
// unsafe content survived sanitization.
export function createHtmlProcessingReport(input) {
    const diagnostics = [];
    const unsafeFindings = input.unsafeFindings ?? [];
    if (k3if((typeof input.source === "string" ? isBlankString(input.source) : input.source.trim().length === 0))) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_SOURCE_REQUIRED", "error", "HTML processing report requires a source.", "source"));
    }
    diagnostics.push(...validateHtmlSanitizePolicy(input.policy, "policy"));
    let unsafeTotal = 0;
    unsafeFindings.forEach((finding, index) => {
        if (k3if(vocabCode("classifyHtmlUnsafeKind", finding.kind) < 1)) {
            diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_UNSAFE_KIND_UNKNOWN", "error", `Unsafe finding kind "${String(finding.kind)}" is not a known kind.`, `unsafeFindings.${index}.kind`));
        }
        if (k3if(vocabCode("classifyHtmlUnsafeAction", finding.action) < 1)) {
            diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_UNSAFE_ACTION_INVALID", "error", `Unsafe finding action "${String(finding.action)}" is not a safe disposition; unsafe content must be removed or escaped.`, `unsafeFindings.${index}.action`));
        }
        if (k3if(wasm.contractPolicy.isNonNegativeSafeI64K3(b(isSafeI64(finding.count)), toI64(finding.count)) !== 1)) {
            diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_COUNT_INVALID", "error", "Unsafe finding count must be a non-negative integer.", `unsafeFindings.${index}.count`));
        }
        else {
            unsafeTotal = Number(wasm.contractPolicy.addUnsafeCount(BigInt(unsafeTotal), BigInt(finding.count)));
        }
    });
    return {
        source: input.source,
        policy: input.policy.name,
        unsafeFindings,
        unsafeTotal,
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => isWarningSeverity(diagnostic.severity))
            .map((diagnostic) => diagnostic.message),
    };
}
