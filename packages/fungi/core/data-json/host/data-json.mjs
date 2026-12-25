// data-json.mjs - Thin ESM host adapter for Galerina data-json (@galerina/data-json, Product Packages Wave, Batch 2).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// packages-ts/galerina-data-json. This adapter has 0 imports from packages-ts/.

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

import { jsonValueWasm } from "./json-value.mjs";

const contractPolicy = loadWasm("data_json_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
  jsonValuePolicy: jsonValueWasm,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// JSON streaming and archive contracts.
//
// Everything here is fail-closed, mirroring the sibling contract packages
// (galerina-ai-neural, galerina-ai-agent): typed contracts plus runtime
// validators that return typed diagnostics. An unbounded decode is a
// denial-of-service primitive, an unknown schema kind must never validate
// silently, and an archive that claims personal data but redacts nothing is
// reported — never assumed safe.
// Runtime sets deliberately typed over `string`: validators receive data that
// may not have passed the TypeScript compiler (config files, wire input), so
// membership is checked instead of trusted.
const KNOWN_DECODE_MODES = new Set([
    "document",
    "stream",
    "json_lines",
]);
const KNOWN_SCHEMA_KINDS = new Set([
    "object",
    "array",
    "string",
    "number",
    "integer",
    "boolean",
    "null",
]);
function jsonDiagnostic(code, severity, message, path) {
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
function isNonNegativeSafeInteger(value) {
    return Number.isSafeInteger(value) && value >= 0;
}
// Every bound a decode must satisfy. Unbounded parse = unsafe, so absent or
// non-positive limits are errors (never defaulted upward).
export function validateJsonMemoryPolicy(policy, path = "memory") {
    const diagnostics = [];
    if (k3if(!isPositiveSafeInteger(policy.maxDepth))) {
        diagnostics.push(jsonDiagnostic("Galerina_DATA_JSON_DEPTH_LIMIT_REQUIRED", "error", "JSON memory policy requires a positive integer maxDepth; unbounded nesting is unsafe.", `${path}.maxDepth`));
    }
    if (k3if(!isPositiveSafeInteger(policy.maxDocumentBytes))) {
        diagnostics.push(jsonDiagnostic("Galerina_DATA_JSON_DOCUMENT_LIMIT_REQUIRED", "error", "JSON memory policy requires a positive integer maxDocumentBytes; unbounded documents are unsafe.", `${path}.maxDocumentBytes`));
    }
    if (k3if(policy.maxStringBytes !== undefined &&
        !isPositiveSafeInteger(policy.maxStringBytes))) {
        diagnostics.push(jsonDiagnostic("Galerina_DATA_JSON_STRING_LIMIT_INVALID", "error", "JSON memory policy maxStringBytes, when set, must be a positive integer.", `${path}.maxStringBytes`));
    }
    return diagnostics;
}
export function validateJsonDecodePlan(plan) {
    const diagnostics = [];
    if (k3if(plan.name.trim().length === 0)) {
        diagnostics.push(jsonDiagnostic("Galerina_DATA_JSON_PLAN_NAME_REQUIRED", "error", "JSON decode plan requires a name.", "name"));
    }
    // Unknown mode is an error, not a fallback: silently treating an unknown
    // mode as "document" would load a stream whole into memory.
    if (k3if(!KNOWN_DECODE_MODES.has(plan.mode))) {
        diagnostics.push(jsonDiagnostic("Galerina_DATA_JSON_DECODE_MODE_UNKNOWN", "error", `JSON decode mode "${String(plan.mode)}" is not a known mode.`, "mode"));
    }
    diagnostics.push(...validateJsonMemoryPolicy(plan.memory));
    return diagnostics;
}
// Schema validation must not silently pass unknown kinds: an unrecognised
// kind means the validator cannot make any claim about the data, and "no
// claim" must surface as an error rather than an implicit pass.
export function validateJsonSchemaContract(schema) {
    const diagnostics = [];
    if (k3if(schema.name.trim().length === 0)) {
        diagnostics.push(jsonDiagnostic("Galerina_DATA_JSON_SCHEMA_NAME_REQUIRED", "error", "JSON schema contract requires a name.", "name"));
    }
    if (k3if(!KNOWN_SCHEMA_KINDS.has(schema.root))) {
        diagnostics.push(jsonDiagnostic("Galerina_DATA_JSON_SCHEMA_KIND_UNKNOWN", "error", `JSON schema root kind "${String(schema.root)}" is not a known kind.`, "root"));
    }
    const seenFieldNames = new Set();
    schema.fields.forEach((field, index) => {
        if (k3if(field.name.trim().length === 0)) {
            diagnostics.push(jsonDiagnostic("Galerina_DATA_JSON_SCHEMA_FIELD_NAME_REQUIRED", "error", "JSON schema field requires a name.", `fields.${index}.name`));
            return;
        }
        if (k3if(seenFieldNames.has(field.name))) {
            diagnostics.push(jsonDiagnostic("Galerina_DATA_JSON_SCHEMA_FIELD_DUPLICATE", "error", `JSON schema field "${field.name}" is declared more than once.`, `fields.${index}.name`));
        }
        seenFieldNames.add(field.name);
        if (k3if(!KNOWN_SCHEMA_KINDS.has(field.kind))) {
            diagnostics.push(jsonDiagnostic("Galerina_DATA_JSON_SCHEMA_KIND_UNKNOWN", "error", `JSON schema field kind "${String(field.kind)}" is not a known kind.`, `fields.${index}.kind`));
        }
    });
    return diagnostics;
}
export function validateJsonExtractionPlan(plan) {
    const diagnostics = [];
    if (k3if(plan.source.trim().length === 0)) {
        diagnostics.push(jsonDiagnostic("Galerina_DATA_JSON_EXTRACTION_SOURCE_REQUIRED", "error", "JSON extraction plan requires a source.", "source"));
    }
    if (k3if(plan.pointers.length === 0)) {
        diagnostics.push(jsonDiagnostic("Galerina_DATA_JSON_EXTRACTION_POINTERS_REQUIRED", "error", "JSON extraction plan requires at least one JSON Pointer; partial extraction cannot be empty.", "pointers"));
    }
    plan.pointers.forEach((pointer, index) => {
        // RFC 6901: a non-root pointer starts with "/". The empty (root) pointer
        // selects the whole document, defeating partial extraction, so it is
        // rejected alongside malformed pointers.
        if (k3if(!pointer.startsWith("/"))) {
            diagnostics.push(jsonDiagnostic("Galerina_DATA_JSON_POINTER_INVALID", "error", `JSON Pointer "${pointer}" must start with "/" and must not select the whole document.`, `pointers.${index}`));
        }
    });
    return diagnostics;
}
export function validateJsonRedactionPolicy(policy, path = "redaction") {
    const diagnostics = [];
    if (k3if(policy.name.trim().length === 0)) {
        diagnostics.push(jsonDiagnostic("Galerina_DATA_JSON_REDACTION_NAME_REQUIRED", "error", "JSON redaction policy requires a name.", `${path}.name`));
    }
    // A policy that claims personal data but lists no fields redacts nothing.
    // Warning (not error) because the claim may be precautionary, but it must
    // never pass silently.
    if (k3if(policy.containsPersonalData && policy.redactFields.length === 0)) {
        diagnostics.push(jsonDiagnostic("Galerina_DATA_JSON_REDACTION_FIELDS_EMPTY", "warning", "JSON redaction policy claims personal data but lists no fields to redact.", `${path}.redactFields`));
    }
    policy.redactFields.forEach((field, index) => {
        if (k3if(field.trim().length === 0)) {
            diagnostics.push(jsonDiagnostic("Galerina_DATA_JSON_REDACTION_FIELD_NAME_REQUIRED", "error", "JSON redaction field names must be non-empty.", `${path}.redactFields.${index}`));
        }
    });
    return diagnostics;
}
// Archive report builder. The report carries its own diagnostics so a caller
// can never archive "cleanly" past a bad plan: validation happens here, not
// in an optional side channel.
export function createJsonArchiveReport(input) {
    const diagnostics = [];
    if (k3if(input.archive.trim().length === 0)) {
        diagnostics.push(jsonDiagnostic("Galerina_DATA_JSON_ARCHIVE_NAME_REQUIRED", "error", "JSON archive report requires an archive name.", "archive"));
    }
    diagnostics.push(...validateJsonDecodePlan(input.plan));
    if (k3if(input.redaction === undefined)) {
        // Redaction-before-archive is the point of this package: an archive with
        // no declared redaction policy is not an error (data may be public) but
        // it must be visible in the report, never implicit.
        diagnostics.push(jsonDiagnostic("Galerina_DATA_JSON_ARCHIVE_REDACTION_UNDECLARED", "warning", "JSON archive declares no redaction policy; confirm the data is safe to archive unredacted.", "redaction"));
    }
    else {
        diagnostics.push(...validateJsonRedactionPolicy(input.redaction));
    }
    if (k3if(!isNonNegativeSafeInteger(input.documentCount))) {
        diagnostics.push(jsonDiagnostic("Galerina_DATA_JSON_COUNT_INVALID", "error", "JSON archive documentCount must be a non-negative integer.", "documentCount"));
    }
    if (k3if(!isNonNegativeSafeInteger(input.redactedFieldCount))) {
        diagnostics.push(jsonDiagnostic("Galerina_DATA_JSON_COUNT_INVALID", "error", "JSON archive redactedFieldCount must be a non-negative integer.", "redactedFieldCount"));
    }
    return {
        archive: input.archive,
        mode: input.plan.mode,
        documentCount: input.documentCount,
        redactedFieldCount: input.redactedFieldCount,
        redactionDeclared: input.redaction !== undefined,
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => diagnostic.severity === "warning")
            .map((diagnostic) => diagnostic.message),
    };
}
export { JSON_VALUE_SCHEMA, FUNGI_JSON_INVALID_TOKEN, FUNGI_JSON_BOUND, FUNGI_JSON_DUPLICATE_KEY, FUNGI_JSON_NUMBER_NOT_INT, FUNGI_JSON_ENCODE_REFUSED, FUNGI_JSON_MEMORY_POLICY, FUNGI_JSON_TRAILING, Json, encodeJsonValue, joinJsonTaint, parseJsonValue, } from "./json-value.mjs";
