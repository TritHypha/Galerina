// data-model.mjs - Thin ESM host adapter for Galerina data-model (@galerina/data-model, Product Packages Wave, Batch 2).
//
// Pure field-classification, field-type, secret-storage-mode, key-kind, storage-kind and
// permission-action vocabularies, the response-safe classification decision, blank-string
// trimming (full ECMAScript trim set), secret non-plaintext storage admission, optional
// archive/retention reference validity, empty-collection checks and primary-key cardinality
// live in zero-import .fungi WASM modules under ../wasm/. Every Boolean branch condition
// observed by this adapter is decided by a WASM K3 policy (+1 holds, -1 does not hold,
// 0 UNKNOWN -> branch not taken, fail closed). Public API shapes, diagnostics, and edge-case
// semantics match archive-ts-packages/galerina-data-model.
// This adapter has 0 imports from packages-ts/, 0 JS regexes, and 0 JS vocabulary tables/Sets.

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

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return wasm.contractPolicy.conditionVerdictK3(b(condition)) === 1;
}

// Blank-after-trim decision for string inputs. Call sites evaluate the native
// `<expr>.trim()` themselves for non-strings so hostile-input TypeError messages
// keep the legacy receiver text (e.g. "field.name.trim is not a function").
function isBlankString(value) {
  return isNonBlankWasmK3(value) !== 1;
}

// Set.prototype.has never coerces: non-string values are simply not members.
function vocabCode(fnName, value) {
  if (typeof value !== "string") return -1;
  return callByteValidator(wasm.tokenValidators, fnName, value);
}

// Strict equality against one vocabulary member (legacy `x === "literal"`): non-strings are never equal.
function equalsVocabCode(fnName, value, code) {
  return vocabCode(fnName, value) === code;
}

// SameValueZero membership, matching Set.prototype.has (NaN equals NaN, +0 equals -0).
// Used for declared-field-name bookkeeping only; this is not a vocabulary table.
function sameValueZeroIncludes(list, value) {
  for (const item of list) {
    if (item === value) return true;
    if (item !== item && value !== value) return true;
  }
  return false;
}

function lengthIsZero(length) {
  return wasm.contractPolicy.isZeroLengthK3(b(isSafeI64(length)), toI64(length)) === 1;
}

// Typed storage model contracts: table/collection mapping, field types, key
// metadata, field classification, permissions and archive/retention refs.
//
// The zero-trust core: EVERY field must be classified (public / internal /
// pii / secret) — an unclassified field is an error because nothing
// downstream (responses, search, archive) can decide how to treat it — and a
// secret field must declare a non-plaintext storage mode. Storage models are
// not automatically safe API responses; only "public" is response-safe here.
function modelDiagnostic(code, severity, message, path) {
    return {
        code,
        severity,
        message,
        ...(path === undefined ? {} : { path }),
    };
}
// Storage models are not automatically safe API responses: only "public"
// survives a default response mapping. Everything else needs an explicit,
// reviewed allowlist entry in the response layer.
export function isResponseSafeClassification(classification) {
    return equalsVocabCode("isResponseSafeClassificationK3", classification, 1);
}
export function validateModelField(field, path = "field") {
    const diagnostics = [];
    if (k3if((typeof field.name === "string" ? isBlankString(field.name) : field.name.trim().length === 0))) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_FIELD_NAME_REQUIRED", "error", "Model field requires a name.", `${path}.name`));
    }
    if (k3if(vocabCode("classifyModelFieldType", field.type) < 1)) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_FIELD_TYPE_UNKNOWN", "error", `Model field type "${String(field.type)}" is not a known type.`, `${path}.type`));
    }
    // Unclassified data cannot be handled safely by ANY downstream consumer,
    // so a missing or unknown classification is an error, never a default.
    if (k3if(vocabCode("classifyModelFieldClassification", field.classification) < 1)) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_FIELD_UNCLASSIFIED", "error", `Model field "${field.name}" has no valid classification (public/internal/pii/secret).`, `${path}.classification`));
    }
    // A secret with no declared non-plaintext storage mode IS plaintext.
    const isSecretK3 = typeof field.classification === "string"
        ? callByteValidator(wasm.tokenValidators, "isSecretClassificationK3", field.classification)
        : -1;
    const storagePresent = field.secretStorage !== undefined;
    const storageKnownK3 = vocabCode("isKnownSecretStorageModeK3", field.secretStorage);
    if (k3if(wasm.contractPolicy.secretPlaintextK3(isSecretK3, b(storagePresent), storageKnownK3) === 1)) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_SECRET_PLAINTEXT", "error", `Secret field "${field.name}" must declare a non-plaintext storage mode (hashed/encrypted/external_ref).`, `${path}.secretStorage`));
    }
    return diagnostics;
}
export function validateDataModel(model) {
    const diagnostics = [];
    if (k3if((typeof model.name === "string" ? isBlankString(model.name) : model.name.trim().length === 0))) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_NAME_REQUIRED", "error", "Data model requires a name.", "name"));
    }
    if (k3if(vocabCode("classifyStorageKind", model.storage.kind) < 1)) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_STORAGE_KIND_UNKNOWN", "error", `Storage kind "${String(model.storage.kind)}" is not a known kind.`, "storage.kind"));
    }
    if (k3if((typeof model.storage.name === "string" ? isBlankString(model.storage.name) : model.storage.name.trim().length === 0))) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_STORAGE_NAME_REQUIRED", "error", "Storage mapping requires a table or collection name.", "storage.name"));
    }
    if (k3if(lengthIsZero(model.fields.length))) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_FIELDS_REQUIRED", "error", "Data model requires at least one field.", "fields"));
    }
    const fieldNames = [];
    model.fields.forEach((field, index) => {
        diagnostics.push(...validateModelField(field, `fields.${index}`));
        if (k3if(sameValueZeroIncludes(fieldNames, field.name))) {
            diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_FIELD_DUPLICATE", "error", `Model field "${field.name}" is declared more than once.`, `fields.${index}.name`));
        }
        fieldNames.push(field.name);
    });
    // Addressability: a storage model needs exactly one primary key so
    // archive, restore and response mapping can identify rows unambiguously.
    // Legacy used model.keys.filter(...): keep that call so hostile non-array keys raise the same TypeError text.
    const primaryKeys = model.keys.filter((key) => equalsVocabCode("isPrimaryKeyKindK3", key.kind, 1));
    const primaryCount = primaryKeys.length;
    const primarySafe = b(isSafeI64(primaryCount));
    if (k3if(wasm.contractPolicy.primaryKeyMissingK3(primarySafe, toI64(primaryCount)) === 1)) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_PRIMARY_KEY_REQUIRED", "error", "Data model requires a primary key.", "keys"));
    }
    else if (k3if(wasm.contractPolicy.primaryKeyDuplicateK3(primarySafe, toI64(primaryCount)) === 1)) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_PRIMARY_KEY_DUPLICATE", "error", "Data model declares more than one primary key.", "keys"));
    }
    model.keys.forEach((key, index) => {
        if (k3if(vocabCode("classifyModelKeyKind", key.kind) < 1)) {
            diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_KEY_KIND_UNKNOWN", "error", `Model key kind "${String(key.kind)}" is not a known kind.`, `keys.${index}.kind`));
        }
        if (k3if(lengthIsZero(key.fields.length))) {
            diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_KEY_FIELDS_REQUIRED", "error", "Model key requires at least one field.", `keys.${index}.fields`));
        }
        key.fields.forEach((fieldName, fieldIndex) => {
            if (k3if(!sameValueZeroIncludes(fieldNames, fieldName))) {
                diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_KEY_FIELD_UNKNOWN", "error", `Model key references undeclared field "${fieldName}".`, `keys.${index}.fields.${fieldIndex}`));
            }
        });
    });
    model.permissions.forEach((permission, index) => {
        if (k3if((typeof permission.role === "string" ? isBlankString(permission.role) : permission.role.trim().length === 0))) {
            diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_PERMISSION_ROLE_REQUIRED", "error", "Model permission requires a role.", `permissions.${index}.role`));
        }
        permission.actions.forEach((action, actionIndex) => {
            if (k3if(vocabCode("classifyModelPermissionAction", action) < 1)) {
                diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_PERMISSION_ACTION_UNKNOWN", "error", `Model permission action "${String(action)}" is not a known action.`, `permissions.${index}.actions.${actionIndex}`));
            }
        });
    });
    // Optional references must be real references when present; a blank ref
    // reads as "configured" while pointing at nothing.
    if (k3if(wasm.contractPolicy.optionalRefInvalidK3(b(model.archiveRef !== undefined), model.archiveRef === undefined ? 1 : (typeof model.archiveRef === "string" ? isNonBlankWasmK3(model.archiveRef) : (model.archiveRef.trim().length === 0 ? -1 : 1))) === 1)) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_ARCHIVE_REF_INVALID", "error", "Model archiveRef, when set, must be non-empty.", "archiveRef"));
    }
    if (k3if(wasm.contractPolicy.optionalRefInvalidK3(b(model.retentionRef !== undefined), model.retentionRef === undefined ? 1 : (typeof model.retentionRef === "string" ? isNonBlankWasmK3(model.retentionRef) : (model.retentionRef.trim().length === 0 ? -1 : 1))) === 1)) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_RETENTION_REF_INVALID", "error", "Model retentionRef, when set, must be non-empty.", "retentionRef"));
    }
    return diagnostics;
}
// Convenience partition used by response/search layers: which declared
// fields are response-safe by default. Secret/pii/internal fields are only
// exposable via an explicit allowlist elsewhere — never by this helper.
export function listResponseSafeFields(model) {
    return model.fields
        .filter((field) => isResponseSafeClassification(field.classification))
        .map((field) => field.name);
}
