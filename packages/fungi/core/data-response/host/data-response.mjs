// data-response.mjs - Thin ESM host adapter for Galerina data-response (@galerina/data-response, Product Packages Wave, Batch 2).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// packages-ts/galerina-data-response. This adapter has 0 imports from packages-ts/.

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

const contractPolicy = loadWasm("data_response_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// Safe model-to-response mapping contracts.
//
// Database data must not leave the server raw: it passes through a typed
// response model. The mapping is allowlist-based — a model field not named
// in the allowlist is DROPPED, never silently included — and a mapping that
// names a secret/credential field is an error. applyResponseMapping is the
// runtime enforcement of that projection, so "return the whole row" is not
// something this contract can express.
const KNOWN_CLASSIFICATIONS = new Set([
    "public",
    "internal",
    "pii",
    "secret",
    "credential",
]);
// Classifications that may NEVER appear in a response mapping. pii is
// warned (a user may legitimately see their own email) but secrets and
// credentials have no legitimate response path at all.
const FORBIDDEN_IN_RESPONSE = new Set(["secret", "credential"]);
const KNOWN_REPORT_KINDS = new Set(["api", "archive"]);
function responseDiagnostic(code, severity, message, path) {
    return {
        code,
        severity,
        message,
        ...(path === undefined ? {} : { path }),
    };
}
export function validateResponseMapping(mapping, modelFields, path = "mapping") {
    const diagnostics = [];
    if (k3if(mapping.model.trim().length === 0)) {
        diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_MODEL_NAME_REQUIRED", "error", "Response mapping requires a source model name.", `${path}.model`));
    }
    if (k3if(mapping.response.trim().length === 0)) {
        diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_NAME_REQUIRED", "error", "Response mapping requires a response model name.", `${path}.response`));
    }
    if (k3if(mapping.allowlist.length === 0)) {
        // Valid but returns nothing; deny-by-default means empty is safe, but it
        // is almost never what the endpoint author intended.
        diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_ALLOWLIST_EMPTY", "warning", "Response mapping allowlist is empty; the mapping is valid but returns nothing.", `${path}.allowlist`));
    }
    const classificationByField = new Map();
    modelFields.forEach((field) => {
        classificationByField.set(field.name, field.classification);
    });
    const seenTargets = new Set();
    mapping.allowlist.forEach((entry, index) => {
        if (k3if(entry.from.trim().length === 0 || entry.to.trim().length === 0)) {
            diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_MAPPING_FIELD_REQUIRED", "error", "Response mapping entries require non-empty from and to field names.", `${path}.allowlist.${index}`));
            return;
        }
        if (k3if(seenTargets.has(entry.to))) {
            diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_MAPPING_DUPLICATE", "error", `Response field "${entry.to}" is mapped more than once; the projection would be ambiguous.`, `${path}.allowlist.${index}.to`));
        }
        seenTargets.add(entry.to);
        const classification = classificationByField.get(entry.from);
        if (k3if(classification === undefined)) {
            // Mapping an undeclared field means mapping unclassified data —
            // fail-closed, because nobody can say whether it is safe to expose.
            diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_SOURCE_FIELD_UNKNOWN", "error", `Response mapping references undeclared model field "${entry.from}".`, `${path}.allowlist.${index}.from`));
            return;
        }
        if (k3if(!KNOWN_CLASSIFICATIONS.has(classification))) {
            diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_FIELD_UNCLASSIFIED", "error", `Model field "${entry.from}" carries an unknown classification "${classification}".`, `${path}.allowlist.${index}.from`));
            return;
        }
        if (k3if(FORBIDDEN_IN_RESPONSE.has(classification))) {
            diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_SENSITIVE_FIELD_EXPOSED", "error", `Model field "${entry.from}" is classified ${classification} and may never be mapped into a response.`, `${path}.allowlist.${index}.from`));
            return;
        }
        if (k3if(classification === "pii")) {
            diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_PII_FIELD_EXPOSED", "warning", `Model field "${entry.from}" is classified pii; confirm this response is scoped to the data subject.`, `${path}.allowlist.${index}.from`));
        }
    });
    return diagnostics;
}
// Raw model return detection: an endpoint with no declared mapping is
// returning storage data directly. That is an error, not a warning — the
// entire contract of this package is that responses are projections.
export function validateResponseFlow(flow, modelFields) {
    const diagnostics = [];
    if (k3if(flow.endpoint.trim().length === 0)) {
        diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_ENDPOINT_REQUIRED", "error", "Response flow requires an endpoint name.", "endpoint"));
    }
    if (k3if(flow.mapping === undefined)) {
        diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_RAW_MODEL_RETURN", "error", `Endpoint "${flow.endpoint}" returns model "${flow.model}" without a response mapping; raw model returns are denied.`, "mapping"));
        return diagnostics;
    }
    diagnostics.push(...validateResponseMapping(flow.mapping, modelFields));
    return diagnostics;
}
// Runtime projection: copy ONLY allowlisted own-properties into the
// response. Everything else is dropped and named in droppedFields so the
// caller can see exactly what the allowlist held back.
export function applyResponseMapping(mapping, record) {
    const response = {};
    const mappedSources = new Set();
    for (const entry of mapping.allowlist) {
        if (k3if(Object.prototype.hasOwnProperty.call(record, entry.from))) {
            response[entry.to] = record[entry.from];
            mappedSources.add(entry.from);
        }
    }
    const droppedFields = Object.keys(record).filter((key) => !mappedSources.has(key));
    return { response, droppedFields };
}
export function createResponseReport(input) {
    const diagnostics = [];
    if (k3if(!KNOWN_REPORT_KINDS.has(input.kind))) {
        diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_REPORT_KIND_UNKNOWN", "error", `Response report kind "${String(input.kind)}" is not a known kind.`, "kind"));
    }
    diagnostics.push(...validateResponseMapping(input.mapping, input.modelFields));
    for (const [name, value] of [
        ["mappedFieldCount", input.mappedFieldCount],
        ["droppedFieldCount", input.droppedFieldCount],
    ]) {
        if (k3if(!Number.isSafeInteger(value) || value < 0)) {
            diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_COUNT_INVALID", "error", `Response report ${name} must be a non-negative integer.`, name));
        }
    }
    return {
        kind: input.kind,
        response: input.mapping.response,
        mappedFieldCount: input.mappedFieldCount,
        droppedFieldCount: input.droppedFieldCount,
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => diagnostic.severity === "warning")
            .map((diagnostic) => diagnostic.message),
    };
}
