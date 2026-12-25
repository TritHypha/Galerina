// data-model.mjs - Thin ESM host adapter for Galerina data-model (@galerina/data-model, Product Packages Wave, Batch 2).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// packages-ts/galerina-data-model. This adapter has 0 imports from packages-ts/.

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

const contractPolicy = loadWasm("data_model_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// Typed storage model contracts: table/collection mapping, field types, key
// metadata, field classification, permissions and archive/retention refs.
//
// The zero-trust core: EVERY field must be classified (public / internal /
// pii / secret) — an unclassified field is an error because nothing
// downstream (responses, search, archive) can decide how to treat it — and a
// secret field must declare a non-plaintext storage mode. Storage models are
// not automatically safe API responses; only "public" is response-safe here.
const KNOWN_CLASSIFICATIONS = new Set([
    "public",
    "internal",
    "pii",
    "secret",
]);
const KNOWN_FIELD_TYPES = new Set([
    "string",
    "integer",
    "float",
    "boolean",
    "timestamp",
    "uuid",
    "json",
    "binary",
]);
const KNOWN_SECRET_MODES = new Set([
    "hashed",
    "encrypted",
    "external_ref",
]);
const KNOWN_KEY_KINDS = new Set(["primary", "unique"]);
const KNOWN_STORAGE_KINDS = new Set(["table", "collection"]);
const KNOWN_PERMISSION_ACTIONS = new Set([
    "read",
    "create",
    "update",
    "delete",
]);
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
    return classification === "public";
}
export function validateModelField(field, path = "field") {
    const diagnostics = [];
    if (k3if(field.name.trim().length === 0)) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_FIELD_NAME_REQUIRED", "error", "Model field requires a name.", `${path}.name`));
    }
    if (k3if(!KNOWN_FIELD_TYPES.has(field.type))) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_FIELD_TYPE_UNKNOWN", "error", `Model field type "${String(field.type)}" is not a known type.`, `${path}.type`));
    }
    // Unclassified data cannot be handled safely by ANY downstream consumer,
    // so a missing or unknown classification is an error, never a default.
    if (k3if(!KNOWN_CLASSIFICATIONS.has(field.classification))) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_FIELD_UNCLASSIFIED", "error", `Model field "${field.name}" has no valid classification (public/internal/pii/secret).`, `${path}.classification`));
    }
    if (k3if(field.classification === "secret")) {
        // A secret with no declared non-plaintext storage mode IS plaintext.
        if (k3if(field.secretStorage === undefined ||
            !KNOWN_SECRET_MODES.has(field.secretStorage))) {
            diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_SECRET_PLAINTEXT", "error", `Secret field "${field.name}" must declare a non-plaintext storage mode (hashed/encrypted/external_ref).`, `${path}.secretStorage`));
        }
    }
    return diagnostics;
}
export function validateDataModel(model) {
    const diagnostics = [];
    if (k3if(model.name.trim().length === 0)) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_NAME_REQUIRED", "error", "Data model requires a name.", "name"));
    }
    if (k3if(!KNOWN_STORAGE_KINDS.has(model.storage.kind))) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_STORAGE_KIND_UNKNOWN", "error", `Storage kind "${String(model.storage.kind)}" is not a known kind.`, "storage.kind"));
    }
    if (k3if(model.storage.name.trim().length === 0)) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_STORAGE_NAME_REQUIRED", "error", "Storage mapping requires a table or collection name.", "storage.name"));
    }
    if (k3if(model.fields.length === 0)) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_FIELDS_REQUIRED", "error", "Data model requires at least one field.", "fields"));
    }
    const fieldNames = new Set();
    model.fields.forEach((field, index) => {
        diagnostics.push(...validateModelField(field, `fields.${index}`));
        if (k3if(fieldNames.has(field.name))) {
            diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_FIELD_DUPLICATE", "error", `Model field "${field.name}" is declared more than once.`, `fields.${index}.name`));
        }
        fieldNames.add(field.name);
    });
    // Addressability: a storage model needs exactly one primary key so
    // archive, restore and response mapping can identify rows unambiguously.
    const primaryKeys = model.keys.filter((key) => key.kind === "primary");
    if (k3if(primaryKeys.length === 0)) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_PRIMARY_KEY_REQUIRED", "error", "Data model requires a primary key.", "keys"));
    }
    else if (k3if(primaryKeys.length > 1)) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_PRIMARY_KEY_DUPLICATE", "error", "Data model declares more than one primary key.", "keys"));
    }
    model.keys.forEach((key, index) => {
        if (k3if(!KNOWN_KEY_KINDS.has(key.kind))) {
            diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_KEY_KIND_UNKNOWN", "error", `Model key kind "${String(key.kind)}" is not a known kind.`, `keys.${index}.kind`));
        }
        if (k3if(key.fields.length === 0)) {
            diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_KEY_FIELDS_REQUIRED", "error", "Model key requires at least one field.", `keys.${index}.fields`));
        }
        key.fields.forEach((fieldName, fieldIndex) => {
            if (k3if(!fieldNames.has(fieldName))) {
                diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_KEY_FIELD_UNKNOWN", "error", `Model key references undeclared field "${fieldName}".`, `keys.${index}.fields.${fieldIndex}`));
            }
        });
    });
    model.permissions.forEach((permission, index) => {
        if (k3if(permission.role.trim().length === 0)) {
            diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_PERMISSION_ROLE_REQUIRED", "error", "Model permission requires a role.", `permissions.${index}.role`));
        }
        permission.actions.forEach((action, actionIndex) => {
            if (k3if(!KNOWN_PERMISSION_ACTIONS.has(action))) {
                diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_PERMISSION_ACTION_UNKNOWN", "error", `Model permission action "${String(action)}" is not a known action.`, `permissions.${index}.actions.${actionIndex}`));
            }
        });
    });
    // Optional references must be real references when present; a blank ref
    // reads as "configured" while pointing at nothing.
    if (k3if(model.archiveRef !== undefined && model.archiveRef.trim().length === 0)) {
        diagnostics.push(modelDiagnostic("Galerina_DATA_MODEL_ARCHIVE_REF_INVALID", "error", "Model archiveRef, when set, must be non-empty.", "archiveRef"));
    }
    if (k3if(model.retentionRef !== undefined && model.retentionRef.trim().length === 0)) {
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
