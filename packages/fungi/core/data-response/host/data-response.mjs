// data-response.mjs - Thin ESM host adapter for Galerina data-response (@galerina/data-response, Product Packages Wave, Batch 2).
//
// The response field classification vocabulary (public, internal, pii, secret, credential), the
// forbidden-in-response classifications (secret, credential), the pii literal, the response report
// kind vocabulary (api, archive), the warning-severity literal, blank-after-trim checks (full
// ECMAScript trim set), the short-circuit from/to mapping-entry name check, empty allowlist checks,
// raw-model-return detection, duplicate-target and undeclared-source decisions, projection
// inclusion, dropped-field detection, and non-negative safe-integer report counts live in
// zero-import .fungi WASM modules under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by a WASM K3 policy
// (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken, fail closed). Public API shapes,
// diagnostics, and edge-case semantics match archive-ts-packages/galerina-data-response.
// This adapter has 0 imports from packages-ts/, 0 JS regexes, and 0 JS vocabulary Sets.

import {
  wasm,
  b,
  isSafeI64,
  toI64,
  callByteValidator,
  isNonBlankWasmK3,
} from "./_k3.mjs";

export const wasmModules = Object.freeze({
  tokenValidators: wasm.tokenValidators,
  contractPolicy: wasm.contractPolicy,
});

const cp = wasm.contractPolicy;
const tv = wasm.tokenValidators;

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return cp.conditionVerdictK3(b(condition)) === 1;
}

// Set.prototype.has never coerces: non-string values are simply not members.
function vocabK3(fnName, value) {
  if (typeof value !== "string") return -1;
  return callByteValidator(tv, fnName, value);
}

// Blank-after-trim verdict for one receiver. Non-strings run the native "<expr>.trim()" on the
// original expression (passed as a thunk) so hostile-input TypeError messages keep the legacy receiver text.
function nonBlankK3(value, nativeTrim) {
  if (typeof value !== "string") return nativeTrim().length === 0 ? -1 : 1;
  return isNonBlankWasmK3(value);
}

// SameValueZero membership, matching Set.prototype.has (NaN equals NaN, +0 equals -0).
// Used for seen-target and mapped-source bookkeeping only; this is not a vocabulary table.
function sameValueZeroIncludes(list, value) {
  for (const item of list) {
    if (item === value) return true;
    if (item !== item && value !== value) return true;
  }
  return false;
}

function lengthIsZero(length) {
  return cp.isZeroLengthK3(b(isSafeI64(length)), toI64(length)) === 1;
}

// Safe model-to-response mapping contracts.
//
// Database data must not leave the server raw: it passes through a typed
// response model. The mapping is allowlist-based — a model field not named
// in the allowlist is DROPPED, never silently included — and a mapping that
// names a secret/credential field is an error. applyResponseMapping is the
// runtime enforcement of that projection, so "return the whole row" is not
// something this contract can express.
// Classifications that may NEVER appear in a response mapping. pii is
// warned (a user may legitimately see their own email) but secrets and
// credentials have no legitimate response path at all.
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
    if (k3if(cp.requiredTextBlankK3(nonBlankK3(mapping.model, () => mapping.model.trim())) === 1)) {
        diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_MODEL_NAME_REQUIRED", "error", "Response mapping requires a source model name.", `${path}.model`));
    }
    if (k3if(cp.requiredTextBlankK3(nonBlankK3(mapping.response, () => mapping.response.trim())) === 1)) {
        diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_NAME_REQUIRED", "error", "Response mapping requires a response model name.", `${path}.response`));
    }
    if (k3if(lengthIsZero(mapping.allowlist.length))) {
        // Valid but returns nothing; deny-by-default means empty is safe, but it
        // is almost never what the endpoint author intended.
        diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_ALLOWLIST_EMPTY", "warning", "Response mapping allowlist is empty; the mapping is valid but returns nothing.", `${path}.allowlist`));
    }
    const classificationByField = new Map();
    modelFields.forEach((field) => {
        classificationByField.set(field.name, field.classification);
    });
    const seenTargets = [];
    mapping.allowlist.forEach((entry, index) => {
        // Legacy short-circuit: entry.to.trim() is only evaluated when entry.from is non-blank.
        const fromNonBlank = nonBlankK3(entry.from, () => entry.from.trim());
        const toNonBlank = fromNonBlank === 1 ? nonBlankK3(entry.to, () => entry.to.trim()) : 0;
        if (k3if(cp.mappingEntryNameMissingK3(fromNonBlank, toNonBlank) === 1)) {
            diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_MAPPING_FIELD_REQUIRED", "error", "Response mapping entries require non-empty from and to field names.", `${path}.allowlist.${index}`));
            return;
        }
        if (k3if(cp.duplicateTargetK3(b(sameValueZeroIncludes(seenTargets, entry.to))) === 1)) {
            diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_MAPPING_DUPLICATE", "error", `Response field "${entry.to}" is mapped more than once; the projection would be ambiguous.`, `${path}.allowlist.${index}.to`));
        }
        seenTargets.push(entry.to);
        const classification = classificationByField.get(entry.from);
        if (k3if(cp.sourceFieldUnknownK3(b(classification === undefined)) === 1)) {
            // Mapping an undeclared field means mapping unclassified data —
            // fail-closed, because nobody can say whether it is safe to expose.
            diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_SOURCE_FIELD_UNKNOWN", "error", `Response mapping references undeclared model field "${entry.from}".`, `${path}.allowlist.${index}.from`));
            return;
        }
        if (k3if(cp.vocabularyUnknownK3(vocabK3("isKnownResponseFieldClassificationK3", classification)) === 1)) {
            diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_FIELD_UNCLASSIFIED", "error", `Model field "${entry.from}" carries an unknown classification "${classification}".`, `${path}.allowlist.${index}.from`));
            return;
        }
        if (k3if(cp.sensitiveFieldExposedK3(vocabK3("isForbiddenInResponseK3", classification)) === 1)) {
            diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_SENSITIVE_FIELD_EXPOSED", "error", `Model field "${entry.from}" is classified ${classification} and may never be mapped into a response.`, `${path}.allowlist.${index}.from`));
            return;
        }
        if (k3if(cp.piiFieldExposedK3(vocabK3("isPiiClassificationK3", classification)) === 1)) {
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
    if (k3if(cp.requiredTextBlankK3(nonBlankK3(flow.endpoint, () => flow.endpoint.trim())) === 1)) {
        diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_ENDPOINT_REQUIRED", "error", "Response flow requires an endpoint name.", "endpoint"));
    }
    if (k3if(cp.rawModelReturnK3(b(flow.mapping === undefined)) === 1)) {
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
    const mappedSources = [];
    for (const entry of mapping.allowlist) {
        if (k3if(cp.ownPropertyIncludedK3(b(Object.prototype.hasOwnProperty.call(record, entry.from))) === 1)) {
            response[entry.to] = record[entry.from];
            mappedSources.push(entry.from);
        }
    }
    const droppedFields = Object.keys(record).filter((key) => cp.fieldDroppedK3(b(sameValueZeroIncludes(mappedSources, key))) === 1);
    return { response, droppedFields };
}
export function createResponseReport(input) {
    const diagnostics = [];
    if (k3if(cp.vocabularyUnknownK3(vocabK3("isKnownResponseReportKindK3", input.kind)) === 1)) {
        diagnostics.push(responseDiagnostic("Galerina_DATA_RESPONSE_REPORT_KIND_UNKNOWN", "error", `Response report kind "${String(input.kind)}" is not a known kind.`, "kind"));
    }
    diagnostics.push(...validateResponseMapping(input.mapping, input.modelFields));
    for (const [name, value] of [
        ["mappedFieldCount", input.mappedFieldCount],
        ["droppedFieldCount", input.droppedFieldCount],
    ]) {
        if (k3if(cp.countInvalidK3(b(isSafeI64(value)), toI64(value)) === 1)) {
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
            .filter((diagnostic) => vocabK3("isWarningSeverityK3", diagnostic.severity) === 1)
            .map((diagnostic) => diagnostic.message),
    };
}
