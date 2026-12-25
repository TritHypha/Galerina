// db-firestore.mjs - Thin ESM host adapter for Galerina db-firestore (@galerina/db-firestore, Product Packages Wave, Batch 3).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// the legacy TypeScript package galerina-db-firestore. This adapter has 0 imports from the legacy TypeScript packages.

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

const contractPolicy = loadWasm("db_firestore_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// Firestore adapter boundary contracts.
//
// This package is the contract for a future Firestore adapter — no SDK, no
// network code lives here. It mirrors the galerina-data-db boundary
// vocabulary BY NAME: the three non-negotiables (parameterised-only access,
// raw-SQL denial, mandatory response mapping) are literal `true` in the type
// and re-checked at runtime, and the adapter must name the typed data-family
// contracts it consumes (model, query, response) as reference strings —
// vocabulary, never imports.
//
// Firestore-specific invariants: a security-rules reference is REQUIRED —
// a Firestore adapter without rules is an open database, so the contract
// refuses to describe one. Paths are relative segment strings ("//" and
// "."/".." segments rejected) whose collection/document meaning is declared
// by kind and checked against segment parity: collection paths have an odd
// number of segments, document paths an even number. Composite indexes must
// name at least two fields. Credentials travel only as external references.
export const KNOWN_FIRESTORE_PATH_KINDS = [
    "collection",
    "document",
];
export const KNOWN_FIRESTORE_INDEX_FIELD_ORDERS = [
    "ascending",
    "descending",
    "array_contains",
];
export const FIRESTORE_ADAPTER_CHECKS = [
    "declaration",
    "nonNegotiables",
    "typedContracts",
    "securityRules",
    "paths",
    "indexes",
    "credentials",
];
const KNOWN_PATH_KINDS = new Set(KNOWN_FIRESTORE_PATH_KINDS);
const KNOWN_INDEX_FIELD_ORDERS = new Set(KNOWN_FIRESTORE_INDEX_FIELD_ORDERS);
// "scheme://user:password@host" — a connection string carrying credentials.
const CONNECTION_STRING_CREDENTIALS = /:\/\/[^/@\s]+:[^@\s]+@/;
// Every error code maps to exactly one report check, so a failed check is
// always explained by a diagnostic and never asserted by the caller.
const CHECK_CODES = {
    declaration: [
        "Galerina_DB_FIRESTORE_ADAPTER_NAME_REQUIRED",
        "Galerina_DB_FIRESTORE_PROVIDER_MISMATCH",
        "Galerina_DB_FIRESTORE_PROJECT_ID_REQUIRED",
    ],
    nonNegotiables: [
        "Galerina_DB_FIRESTORE_PARAMETERISED_ONLY_REQUIRED",
        "Galerina_DB_FIRESTORE_RAW_SQL_DENIAL_REQUIRED",
        "Galerina_DB_FIRESTORE_RESPONSE_MAPPING_REQUIRED",
    ],
    typedContracts: [
        "Galerina_DB_FIRESTORE_MODEL_CONTRACT_REF_REQUIRED",
        "Galerina_DB_FIRESTORE_QUERY_CONTRACT_REF_REQUIRED",
        "Galerina_DB_FIRESTORE_RESPONSE_CONTRACT_REF_REQUIRED",
    ],
    securityRules: ["Galerina_DB_FIRESTORE_SECURITY_RULES_REQUIRED"],
    paths: [
        "Galerina_DB_FIRESTORE_PATH_REQUIRED",
        "Galerina_DB_FIRESTORE_PATH_NOT_RELATIVE",
        "Galerina_DB_FIRESTORE_PATH_SEGMENT_EMPTY",
        "Galerina_DB_FIRESTORE_PATH_SEGMENT_INVALID",
        "Galerina_DB_FIRESTORE_PATH_KIND_UNKNOWN",
        "Galerina_DB_FIRESTORE_PATH_KIND_MISMATCH",
    ],
    indexes: [
        "Galerina_DB_FIRESTORE_INDEX_COLLECTION_REQUIRED",
        "Galerina_DB_FIRESTORE_INDEX_FIELDS_REQUIRED",
        "Galerina_DB_FIRESTORE_INDEX_FIELD_NAME_REQUIRED",
        "Galerina_DB_FIRESTORE_INDEX_FIELD_DUPLICATE",
        "Galerina_DB_FIRESTORE_INDEX_FIELD_ORDER_UNKNOWN",
    ],
    credentials: [
        "Galerina_DB_FIRESTORE_CREDENTIAL_KIND_INVALID",
        "Galerina_DB_FIRESTORE_CREDENTIAL_REF_REQUIRED",
        "Galerina_DB_FIRESTORE_INLINE_CREDENTIALS_FORBIDDEN",
    ],
};
function firestoreDiagnostic(code, severity, message, path) {
    return {
        code,
        severity,
        message,
        ...(path === undefined ? {} : { path }),
    };
}
// Untyped callers can hand us an inline secret where the type says
// external reference; the contract re-checks and fails closed.
export function validateFirestoreCredentialRef(credential, path = "credential") {
    const diagnostics = [];
    if (k3if(credential.kind !== "external_ref")) {
        diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_CREDENTIAL_KIND_INVALID", "error", "Credential kind is not \"external_ref\"; inline credentials are unrepresentable (value withheld).", `${path}.kind`));
    }
    if (k3if(credential.ref.trim().length === 0)) {
        diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_CREDENTIAL_REF_REQUIRED", "error", "Credential reference must be a non-empty external reference.", `${path}.ref`));
    }
    else if (k3if(CONNECTION_STRING_CREDENTIALS.test(credential.ref))) {
        diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_INLINE_CREDENTIALS_FORBIDDEN", "error", "Credential reference contains an inline user:password connection string; credentials never travel inline.", `${path}.ref`));
    }
    return diagnostics;
}
// Paths are relative segment strings; the declared kind is checked against
// segment parity (collection = odd, document = even), never inferred.
export function validateFirestorePath(pathContract, path = "path") {
    const diagnostics = [];
    const kindKnown = KNOWN_PATH_KINDS.has(pathContract.kind);
    if (k3if(!kindKnown)) {
        diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_PATH_KIND_UNKNOWN", "error", "Path kind is not \"collection\" or \"document\" (value withheld).", `${path}.kind`));
    }
    const value = pathContract.path;
    if (k3if(value.trim().length === 0)) {
        diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_PATH_REQUIRED", "error", "Firestore path requires at least one segment.", `${path}.path`));
        return diagnostics;
    }
    if (k3if(value.startsWith("/") || value.startsWith("\\") || /^[A-Za-z]:[\\/]/.test(value))) {
        diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_PATH_NOT_RELATIVE", "error", 
        // Zero-trust: refused path values are never echoed (document ids and local paths stay out of reports).
        "Firestore path must be relative segments, not an absolute or drive-lettered path (value withheld).", `${path}.path`));
        return diagnostics;
    }
    const segments = value.split("/");
    let segmentsValid = true;
    if (k3if(segments.some((segment) => segment.trim().length === 0))) {
        segmentsValid = false;
        diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_PATH_SEGMENT_EMPTY", "error", "Firestore path contains an empty segment (\"//\" or a trailing slash) (value withheld).", `${path}.path`));
    }
    if (k3if(segments.some((segment) => segment === "." || segment === ".."))) {
        segmentsValid = false;
        diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_PATH_SEGMENT_INVALID", "error", "Firestore path contains a \".\" or \"..\" segment; traversal segments are rejected (value withheld).", `${path}.path`));
    }
    // Parity semantics only mean anything once the kind and segments are
    // themselves valid.
    if (k3if(kindKnown && segmentsValid)) {
        const expectOdd = pathContract.kind === "collection";
        const isOdd = segments.length % 2 === 1;
        if (k3if(expectOdd !== isOdd)) {
            diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_PATH_KIND_MISMATCH", "error", `A ${pathContract.kind} path requires an ${expectOdd ? "odd" : "even"} number of segments; the declared path has ${segments.length} (value withheld).`, `${path}.path`));
        }
    }
    return diagnostics;
}
// A composite index that does not name its fields cannot be reasoned about;
// one with fewer than two fields is not composite.
export function validateFirestoreCompositeIndex(index, path = "compositeIndex") {
    const diagnostics = [];
    if (k3if(index.collection.trim().length === 0)) {
        diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_INDEX_COLLECTION_REQUIRED", "error", "Composite index requires a collection name.", `${path}.collection`));
    }
    if (k3if(index.fields.length < 2)) {
        diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_INDEX_FIELDS_REQUIRED", "error", "Composite index must name at least two fields.", `${path}.fields`));
    }
    const firstSeenAt = new Map();
    index.fields.forEach((field, fieldIndex) => {
        if (k3if(field.name.trim().length === 0)) {
            diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_INDEX_FIELD_NAME_REQUIRED", "error", "Composite index fields must be named.", `${path}.fields.${fieldIndex}.name`));
        }
        else if (k3if(firstSeenAt.has(field.name))) {
            diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_INDEX_FIELD_DUPLICATE", "error", `Composite index names the field at fields.${firstSeenAt.get(field.name)} more than once (value withheld).`, `${path}.fields.${fieldIndex}.name`));
        }
        if (k3if(!firstSeenAt.has(field.name)))
            firstSeenAt.set(field.name, fieldIndex);
        if (k3if(!KNOWN_INDEX_FIELD_ORDERS.has(field.order))) {
            diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_INDEX_FIELD_ORDER_UNKNOWN", "error", "Index field order is not a known order (ascending/descending/array_contains) (value withheld).", `${path}.fields.${fieldIndex}.order`));
        }
    });
    return diagnostics;
}
export function validateFirestoreAdapterRequirements(requirements, path = "requirements") {
    const diagnostics = [];
    if (k3if(requirements.parameterisedOnly !== true)) {
        diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_PARAMETERISED_ONLY_REQUIRED", "error", "The Firestore adapter requires parameterised (typed-argument) access; this is not configurable.", `${path}.parameterisedOnly`));
    }
    if (k3if(requirements.rawSqlDenied !== true)) {
        diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_RAW_SQL_DENIAL_REQUIRED", "error", "The Firestore adapter denies raw query strings; this is not configurable.", `${path}.rawSqlDenied`));
    }
    if (k3if(requirements.responseMappingRequired !== true)) {
        diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_RESPONSE_MAPPING_REQUIRED", "error", "The Firestore adapter requires model-to-response mapping; this is not configurable.", `${path}.responseMappingRequired`));
    }
    return diagnostics;
}
// "Must consume typed contracts" made checkable: an adapter that names no
// model/query/response contract is bypassing the typed data family.
export function validateFirestoreContractRefs(contractRefs, path = "contractRefs") {
    const diagnostics = [];
    if (k3if(contractRefs.modelContractRef.trim().length === 0)) {
        diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_MODEL_CONTRACT_REF_REQUIRED", "error", "Adapter requires a galerina-data-model contract reference.", `${path}.modelContractRef`));
    }
    if (k3if(contractRefs.queryContractRef.trim().length === 0)) {
        diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_QUERY_CONTRACT_REF_REQUIRED", "error", "Adapter requires a galerina-data-query contract reference.", `${path}.queryContractRef`));
    }
    if (k3if(contractRefs.responseContractRef.trim().length === 0)) {
        diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_RESPONSE_CONTRACT_REF_REQUIRED", "error", "Adapter requires a galerina-data-response contract reference.", `${path}.responseContractRef`));
    }
    return diagnostics;
}
export function validateFirestoreAdapterDeclaration(declaration) {
    const diagnostics = [];
    if (k3if(declaration.adapter.trim().length === 0)) {
        diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_ADAPTER_NAME_REQUIRED", "error", "Adapter declaration requires a name.", "adapter"));
    }
    if (k3if(declaration.provider !== "firestore")) {
        diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_PROVIDER_MISMATCH", "error", "Adapter provider is not \"firestore\" (value withheld).", "provider"));
    }
    diagnostics.push(...validateFirestoreAdapterRequirements(declaration.requirements));
    diagnostics.push(...validateFirestoreContractRefs(declaration.contractRefs));
    if (k3if(declaration.projectId.trim().length === 0)) {
        diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_PROJECT_ID_REQUIRED", "error", "Firestore adapter requires a project id.", "projectId"));
    }
    else if (k3if(CONNECTION_STRING_CREDENTIALS.test(declaration.projectId))) {
        diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_INLINE_CREDENTIALS_FORBIDDEN", "error", "Project id contains an inline user:password connection string; credentials never travel inline.", "projectId"));
    }
    diagnostics.push(...validateFirestoreCredentialRef(declaration.credential));
    // The open-database refusal: no rules reference, no adapter.
    if (k3if(declaration.securityRulesRef.trim().length === 0)) {
        diagnostics.push(firestoreDiagnostic("Galerina_DB_FIRESTORE_SECURITY_RULES_REQUIRED", "error", "Firestore adapter requires a security rules reference; an adapter without rules is an open database.", "securityRulesRef"));
    }
    declaration.compositeIndexes.forEach((index, indexPosition) => {
        diagnostics.push(...validateFirestoreCompositeIndex(index, `compositeIndexes.${indexPosition}`));
    });
    return diagnostics;
}
// Status is arithmetic, not assertion: derived from the diagnostics the
// validators actually produced, never accepted from the caller.
export function deriveFirestoreAdapterStatus(diagnostics) {
    if (k3if(diagnostics.some((diagnostic) => diagnostic.severity === "error"))) {
        return "failed";
    }
    if (k3if(diagnostics.some((diagnostic) => diagnostic.severity === "warning"))) {
        return "partial";
    }
    return "success";
}
export function createFirestoreAdapterReport(input) {
    const paths = input.paths ?? [];
    const diagnostics = [...validateFirestoreAdapterDeclaration(input.declaration)];
    let collectionPathCount = 0;
    let documentPathCount = 0;
    paths.forEach((pathContract, pathPosition) => {
        diagnostics.push(...validateFirestorePath(pathContract, `paths.${pathPosition}`));
        // Counts only ever include kinds the contract recognises.
        if (k3if(pathContract.kind === "collection")) {
            collectionPathCount += 1;
        }
        else if (k3if(pathContract.kind === "document")) {
            documentPathCount += 1;
        }
    });
    const errorCodes = new Set(diagnostics
        .filter((diagnostic) => diagnostic.severity === "error")
        .map((diagnostic) => diagnostic.code));
    const checks = {};
    for (const check of FIRESTORE_ADAPTER_CHECKS) {
        checks[check] = CHECK_CODES[check].some((code) => errorCodes.has(code))
            ? "fail"
            : "pass";
    }
    return {
        adapter: input.declaration.adapter,
        provider: "firestore",
        status: deriveFirestoreAdapterStatus(diagnostics),
        checks,
        collectionPathCount,
        documentPathCount,
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => diagnostic.severity === "warning")
            .map((diagnostic) => diagnostic.message),
    };
}
