// data-html.mjs - Thin ESM host adapter for Galerina data-html (@galerina/data-html, Product Packages Wave, Batch 2).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// packages-ts/galerina-data-html. This adapter has 0 imports from packages-ts/.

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

const contractPolicy = loadWasm("data_html_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// HTML parse, sanitize, render, extraction and search-document contracts.
//
// This package defines typed boundaries, not a browser or layout engine.
// Sanitization is deny-by-default: only what an allowlist names may survive,
// executable content may never be allowlisted, and every unsafe finding must
// record what was done about it (removed or escaped — "kept" is not an
// outcome a sanitizer can report).
const KNOWN_PARSE_MODES = new Set(["document", "fragment"]);
const KNOWN_EXTRACTION_TARGETS = new Set([
    "links",
    "text",
    "metadata",
    "title",
]);
const KNOWN_UNSAFE_KINDS = new Set([
    "element",
    "attribute",
    "url",
]);
const KNOWN_UNSAFE_ACTIONS = new Set(["removed", "escaped"]);
// Executable or navigation-hijacking elements that no sanitize allowlist may
// contain: allowlisting any of these turns "sanitized" HTML into an XSS
// vector, so their presence is an error rather than a warning.
const FORBIDDEN_TAGS = new Set([
    "script",
    "iframe",
    "object",
    "embed",
    "base",
]);
function htmlDiagnostic(code, severity, message, path) {
    return {
        code,
        severity,
        message,
        ...(path === undefined ? {} : { path }),
    };
}
function isPositiveSafeInteger(value) {
    return Number.isSafeInteger(value) && value > 0;
}
export function validateHtmlParsePlan(plan) {
    const diagnostics = [];
    if (k3if(plan.name.trim().length === 0)) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_PLAN_NAME_REQUIRED", "error", "HTML parse plan requires a name.", "name"));
    }
    if (k3if(!KNOWN_PARSE_MODES.has(plan.mode))) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_PARSE_MODE_UNKNOWN", "error", `HTML parse mode "${String(plan.mode)}" is not a known mode.`, "mode"));
    }
    if (k3if(!isPositiveSafeInteger(plan.maxInputBytes))) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_INPUT_LIMIT_REQUIRED", "error", "HTML parse plan requires a positive integer maxInputBytes; unbounded parse is unsafe.", "maxInputBytes"));
    }
    if (k3if(plan.maxNodeCount !== undefined && !isPositiveSafeInteger(plan.maxNodeCount))) {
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
    if (k3if(policy.name.trim().length === 0)) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_POLICY_NAME_REQUIRED", "error", "HTML sanitize policy requires a name.", `${path}.name`));
    }
    if (k3if(policy.allowedTags.length === 0 && policy.allowedAttributes.length === 0)) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_ALLOWLIST_EMPTY", "warning", "HTML sanitize allowlist is empty; the policy is valid but renders nothing.", `${path}.allowedTags`));
    }
    policy.allowedTags.forEach((tag, index) => {
        const normalised = tag.trim().toLowerCase();
        if (k3if(normalised.length === 0)) {
            diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_TAG_NAME_REQUIRED", "error", "HTML allowlisted tag names must be non-empty.", `${path}.allowedTags.${index}`));
            return;
        }
        if (k3if(FORBIDDEN_TAGS.has(normalised))) {
            diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_UNSAFE_TAG_FORBIDDEN", "error", `Tag "${normalised}" is executable content and may never be allowlisted.`, `${path}.allowedTags.${index}`));
        }
    });
    policy.allowedAttributes.forEach((attribute, index) => {
        const normalised = attribute.trim().toLowerCase();
        if (k3if(normalised.length === 0)) {
            diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_ATTRIBUTE_NAME_REQUIRED", "error", "HTML allowlisted attribute names must be non-empty.", `${path}.allowedAttributes.${index}`));
            return;
        }
        // Every on* attribute is an inline event handler — script by another
        // name — so the whole namespace is forbidden, not an enumerated list.
        if (k3if(normalised.startsWith("on"))) {
            diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_EVENT_HANDLER_FORBIDDEN", "error", `Attribute "${normalised}" is an event handler and may never be allowlisted.`, `${path}.allowedAttributes.${index}`));
        }
    });
    return diagnostics;
}
export function validateHtmlRenderPlan(plan) {
    const diagnostics = [];
    if (k3if(plan.name.trim().length === 0)) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_PLAN_NAME_REQUIRED", "error", "HTML render plan requires a name.", "name"));
    }
    diagnostics.push(...validateHtmlSanitizePolicy(plan.sanitize));
    return diagnostics;
}
export function validateHtmlExtractionPlan(plan) {
    const diagnostics = [];
    if (k3if(plan.source.trim().length === 0)) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_EXTRACTION_SOURCE_REQUIRED", "error", "HTML extraction plan requires a source.", "source"));
    }
    if (k3if(plan.targets.length === 0)) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_EXTRACTION_TARGETS_REQUIRED", "error", "HTML extraction plan requires at least one target.", "targets"));
    }
    plan.targets.forEach((target, index) => {
        if (k3if(!KNOWN_EXTRACTION_TARGETS.has(target))) {
            diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_EXTRACTION_TARGET_UNKNOWN", "error", `HTML extraction target "${String(target)}" is not a known target.`, `targets.${index}`));
        }
    });
    return diagnostics;
}
export function validateHtmlSearchDocumentPlan(plan) {
    const diagnostics = [];
    if (k3if(plan.documentId.trim().length === 0)) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_SEARCH_DOCUMENT_ID_REQUIRED", "error", "HTML search document requires a document id.", "documentId"));
    }
    if (k3if(plan.fields.length === 0)) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_SEARCH_FIELDS_REQUIRED", "error", "HTML search document requires at least one field.", "fields"));
    }
    plan.fields.forEach((field, index) => {
        if (k3if(field.name.trim().length === 0)) {
            diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_SEARCH_FIELD_NAME_REQUIRED", "error", "HTML search document field requires a name.", `fields.${index}.name`));
        }
        if (k3if(!KNOWN_EXTRACTION_TARGETS.has(field.from))) {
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
    if (k3if(input.source.trim().length === 0)) {
        diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_SOURCE_REQUIRED", "error", "HTML processing report requires a source.", "source"));
    }
    diagnostics.push(...validateHtmlSanitizePolicy(input.policy, "policy"));
    let unsafeTotal = 0;
    unsafeFindings.forEach((finding, index) => {
        if (k3if(!KNOWN_UNSAFE_KINDS.has(finding.kind))) {
            diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_UNSAFE_KIND_UNKNOWN", "error", `Unsafe finding kind "${String(finding.kind)}" is not a known kind.`, `unsafeFindings.${index}.kind`));
        }
        if (k3if(!KNOWN_UNSAFE_ACTIONS.has(finding.action))) {
            diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_UNSAFE_ACTION_INVALID", "error", `Unsafe finding action "${String(finding.action)}" is not a safe disposition; unsafe content must be removed or escaped.`, `unsafeFindings.${index}.action`));
        }
        if (k3if(!Number.isSafeInteger(finding.count) || finding.count < 0)) {
            diagnostics.push(htmlDiagnostic("Galerina_DATA_HTML_COUNT_INVALID", "error", "Unsafe finding count must be a non-negative integer.", `unsafeFindings.${index}.count`));
        }
        else {
            unsafeTotal += finding.count;
        }
    });
    return {
        source: input.source,
        policy: input.policy.name,
        unsafeFindings,
        unsafeTotal,
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => diagnostic.severity === "warning")
            .map((diagnostic) => diagnostic.message),
    };
}
