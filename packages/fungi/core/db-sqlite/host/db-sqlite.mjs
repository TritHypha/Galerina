// db-sqlite.mjs - Thin ESM host adapter for Galerina db-sqlite (@galerina/db-sqlite, Product Packages Wave, Batch 3).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// the legacy TypeScript package galerina-db-sqlite. This adapter has 0 imports from the legacy TypeScript packages.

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

const contractPolicy = loadWasm("db_sqlite_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// SQLite adapter boundary contracts.
//
// This package is the contract for a future SQLite adapter — no driver, no
// SQL execution lives here. It mirrors the galerina-data-db boundary
// vocabulary BY NAME: the three non-negotiables (parameterised-only access,
// raw-SQL denial, mandatory response mapping) are literal `true` in the type
// and re-checked at runtime, and the adapter must name the typed data-family
// contracts it consumes (model, query, response) as reference strings —
// vocabulary, never imports.
//
// SQLite is not a network database, so this contract has NO host, port or
// TLS field at all: a network setting is unrepresentable, not merely
// discouraged. The database file is a relative path inside the application
// tree (the galerina-data-archive path rule): absolute paths, drive letters
// and ".." traversal are rejected. The only representable credential is an
// optional external reference to an encryption key — an inline key or a
// credential-bearing connection string fails closed at plan time.
export const KNOWN_SQLITE_PLACEHOLDER_STYLES = [
    "question_mark",
    "named_colon",
];
export const KNOWN_SQLITE_JOURNAL_MODES = [
    "wal",
    "delete",
    "truncate",
    "persist",
    "memory",
];
export const SQLITE_ADAPTER_CHECKS = [
    "declaration",
    "nonNegotiables",
    "typedContracts",
    "parameterisation",
    "databasePath",
    "journalMode",
    "credentials",
];
const KNOWN_PLACEHOLDER_STYLES = new Set(KNOWN_SQLITE_PLACEHOLDER_STYLES);
const KNOWN_JOURNAL_MODES = new Set(KNOWN_SQLITE_JOURNAL_MODES);
// "scheme://user:password@host" — a connection string carrying credentials.
const CONNECTION_STRING_CREDENTIALS = /:\/\/[^/@\s]+:[^@\s]+@/;
// Every error code maps to exactly one report check, so a failed check is
// always explained by a diagnostic and never asserted by the caller.
const CHECK_CODES = {
    declaration: [
        "Galerina_DB_SQLITE_ADAPTER_NAME_REQUIRED",
        "Galerina_DB_SQLITE_PROVIDER_MISMATCH",
    ],
    nonNegotiables: [
        "Galerina_DB_SQLITE_PARAMETERISED_ONLY_REQUIRED",
        "Galerina_DB_SQLITE_RAW_SQL_DENIAL_REQUIRED",
        "Galerina_DB_SQLITE_RESPONSE_MAPPING_REQUIRED",
    ],
    typedContracts: [
        "Galerina_DB_SQLITE_MODEL_CONTRACT_REF_REQUIRED",
        "Galerina_DB_SQLITE_QUERY_CONTRACT_REF_REQUIRED",
        "Galerina_DB_SQLITE_RESPONSE_CONTRACT_REF_REQUIRED",
    ],
    parameterisation: ["Galerina_DB_SQLITE_PLACEHOLDER_STYLE_INVALID"],
    databasePath: [
        "Galerina_DB_SQLITE_DATABASE_PATH_REQUIRED",
        "Galerina_DB_SQLITE_DATABASE_PATH_UNSAFE",
    ],
    journalMode: ["Galerina_DB_SQLITE_JOURNAL_MODE_UNKNOWN"],
    credentials: [
        "Galerina_DB_SQLITE_CREDENTIAL_KIND_INVALID",
        "Galerina_DB_SQLITE_CREDENTIAL_REF_REQUIRED",
        "Galerina_DB_SQLITE_INLINE_CREDENTIALS_FORBIDDEN",
    ],
};
function sqliteDiagnostic(code, severity, message, path) {
    return {
        code,
        severity,
        message,
        ...(path === undefined ? {} : { path }),
    };
}
// Untyped callers can hand us an inline secret where the type says
// external reference; the contract re-checks and fails closed.
export function validateSqliteCredentialRef(credential, path = "encryptionKeyRef") {
    const diagnostics = [];
    if (k3if(credential.kind !== "external_ref")) {
        diagnostics.push(sqliteDiagnostic("Galerina_DB_SQLITE_CREDENTIAL_KIND_INVALID", "error", "Credential kind is not \"external_ref\"; inline credentials are unrepresentable (value withheld).", `${path}.kind`));
    }
    if (k3if(credential.ref.trim().length === 0)) {
        diagnostics.push(sqliteDiagnostic("Galerina_DB_SQLITE_CREDENTIAL_REF_REQUIRED", "error", "Credential reference must be a non-empty external reference.", `${path}.ref`));
    }
    else if (k3if(CONNECTION_STRING_CREDENTIALS.test(credential.ref))) {
        diagnostics.push(sqliteDiagnostic("Galerina_DB_SQLITE_INLINE_CREDENTIALS_FORBIDDEN", "error", "Credential reference contains an inline user:password connection string; credentials never travel inline.", `${path}.ref`));
    }
    return diagnostics;
}
// The archive path rule applied to the database file: relative, no drive
// letters, no upward traversal — the adapter may never be pointed outside
// the application tree.
function sqlitePathClass(databaseFile, traversal) {
    const classes = [];
    if (k3if(/^[A-Za-z]:/.test(databaseFile)))
        classes.push("drive-lettered");
    else if (k3if(databaseFile.startsWith("/") || databaseFile.startsWith("\\")))
        classes.push("rooted");
    if (k3if(traversal))
        classes.push("upward-traversing");
    return classes.join(" and ");
}
export function validateSqliteDatabaseFile(databaseFile, path = "databaseFile") {
    const diagnostics = [];
    if (k3if(databaseFile.trim().length === 0)) {
        diagnostics.push(sqliteDiagnostic("Galerina_DB_SQLITE_DATABASE_PATH_REQUIRED", "error", "SQLite adapter requires a database file path.", path));
        return diagnostics;
    }
    if (k3if(CONNECTION_STRING_CREDENTIALS.test(databaseFile))) {
        diagnostics.push(sqliteDiagnostic("Galerina_DB_SQLITE_INLINE_CREDENTIALS_FORBIDDEN", "error", "Database file path contains an inline user:password connection string; credentials never travel inline.", path));
    }
    const traversal = databaseFile
        .split(/[\\/]/)
        .some((segment) => segment === "..");
    if (k3if(databaseFile.startsWith("/") ||
        databaseFile.startsWith("\\") ||
        /^[A-Za-z]:/.test(databaseFile) ||
        traversal)) {
        diagnostics.push(sqliteDiagnostic("Galerina_DB_SQLITE_DATABASE_PATH_UNSAFE", "error", 
        // Zero-trust: name the refused path class, never echo the value (an
        // absolute path can carry a local user or host name into a report).
        `Database file path is ${sqlitePathClass(databaseFile, traversal)}; it must be relative, without drive letters or upward traversal (value withheld).`, path));
    }
    return diagnostics;
}
export function validateSqliteAdapterRequirements(requirements, path = "requirements") {
    const diagnostics = [];
    if (k3if(requirements.parameterisedOnly !== true)) {
        diagnostics.push(sqliteDiagnostic("Galerina_DB_SQLITE_PARAMETERISED_ONLY_REQUIRED", "error", "The SQLite adapter requires parameterised-only access; this is not configurable.", `${path}.parameterisedOnly`));
    }
    if (k3if(requirements.rawSqlDenied !== true)) {
        diagnostics.push(sqliteDiagnostic("Galerina_DB_SQLITE_RAW_SQL_DENIAL_REQUIRED", "error", "The SQLite adapter denies raw SQL; this is not configurable.", `${path}.rawSqlDenied`));
    }
    if (k3if(requirements.responseMappingRequired !== true)) {
        diagnostics.push(sqliteDiagnostic("Galerina_DB_SQLITE_RESPONSE_MAPPING_REQUIRED", "error", "The SQLite adapter requires model-to-response mapping; this is not configurable.", `${path}.responseMappingRequired`));
    }
    return diagnostics;
}
// "Must consume typed contracts" made checkable: an adapter that names no
// model/query/response contract is bypassing the typed data family.
export function validateSqliteContractRefs(contractRefs, path = "contractRefs") {
    const diagnostics = [];
    if (k3if(contractRefs.modelContractRef.trim().length === 0)) {
        diagnostics.push(sqliteDiagnostic("Galerina_DB_SQLITE_MODEL_CONTRACT_REF_REQUIRED", "error", "Adapter requires a galerina-data-model contract reference.", `${path}.modelContractRef`));
    }
    if (k3if(contractRefs.queryContractRef.trim().length === 0)) {
        diagnostics.push(sqliteDiagnostic("Galerina_DB_SQLITE_QUERY_CONTRACT_REF_REQUIRED", "error", "Adapter requires a galerina-data-query contract reference.", `${path}.queryContractRef`));
    }
    if (k3if(contractRefs.responseContractRef.trim().length === 0)) {
        diagnostics.push(sqliteDiagnostic("Galerina_DB_SQLITE_RESPONSE_CONTRACT_REF_REQUIRED", "error", "Adapter requires a galerina-data-response contract reference.", `${path}.responseContractRef`));
    }
    return diagnostics;
}
export function validateSqliteAdapterDeclaration(declaration) {
    const diagnostics = [];
    if (k3if(declaration.adapter.trim().length === 0)) {
        diagnostics.push(sqliteDiagnostic("Galerina_DB_SQLITE_ADAPTER_NAME_REQUIRED", "error", "Adapter declaration requires a name.", "adapter"));
    }
    if (k3if(declaration.provider !== "sqlite")) {
        diagnostics.push(sqliteDiagnostic("Galerina_DB_SQLITE_PROVIDER_MISMATCH", "error", "Adapter provider is not \"sqlite\" (value withheld).", "provider"));
    }
    diagnostics.push(...validateSqliteAdapterRequirements(declaration.requirements));
    diagnostics.push(...validateSqliteContractRefs(declaration.contractRefs));
    if (k3if(!KNOWN_PLACEHOLDER_STYLES.has(declaration.placeholderStyle))) {
        diagnostics.push(sqliteDiagnostic("Galerina_DB_SQLITE_PLACEHOLDER_STYLE_INVALID", "error", "Placeholder style is not \"question_mark\" or \"named_colon\"; SQLite parameterisation uses ? or :name placeholders only (value withheld).", "placeholderStyle"));
    }
    diagnostics.push(...validateSqliteDatabaseFile(declaration.databaseFile));
    if (k3if(!KNOWN_JOURNAL_MODES.has(declaration.journalMode))) {
        // Unknown members are rejected, never defaulted; "off" is not a member.
        diagnostics.push(sqliteDiagnostic("Galerina_DB_SQLITE_JOURNAL_MODE_UNKNOWN", "error", "Journal mode is not in the known set (wal/delete/truncate/persist/memory) (value withheld).", "journalMode"));
    }
    if (k3if(declaration.encryptionKeyRef !== undefined)) {
        diagnostics.push(...validateSqliteCredentialRef(declaration.encryptionKeyRef));
    }
    return diagnostics;
}
// Status is arithmetic, not assertion: derived from the diagnostics the
// validators actually produced, never accepted from the caller.
export function deriveSqliteAdapterStatus(diagnostics) {
    if (k3if(diagnostics.some((diagnostic) => diagnostic.severity === "error"))) {
        return "failed";
    }
    if (k3if(diagnostics.some((diagnostic) => diagnostic.severity === "warning"))) {
        return "partial";
    }
    return "success";
}
export function createSqliteAdapterReport(input) {
    const diagnostics = [...validateSqliteAdapterDeclaration(input.declaration)];
    const errorCodes = new Set(diagnostics
        .filter((diagnostic) => diagnostic.severity === "error")
        .map((diagnostic) => diagnostic.code));
    const checks = {};
    for (const check of SQLITE_ADAPTER_CHECKS) {
        checks[check] = CHECK_CODES[check].some((code) => errorCodes.has(code))
            ? "fail"
            : "pass";
    }
    return {
        adapter: input.declaration.adapter,
        provider: "sqlite",
        status: deriveSqliteAdapterStatus(diagnostics),
        checks,
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => diagnostic.severity === "warning")
            .map((diagnostic) => diagnostic.message),
    };
}
