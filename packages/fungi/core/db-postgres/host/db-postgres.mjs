// db-postgres.mjs - Thin ESM host adapter for Galerina db-postgres (@galerina/db-postgres, Product Packages Wave, Batch 3).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// the legacy TypeScript package galerina-db-postgres. This adapter has 0 imports from the legacy TypeScript packages.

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

const contractPolicy = loadWasm("db_postgres_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// PostgreSQL adapter boundary contracts.
//
// This package is the contract for a future PostgreSQL adapter — no driver,
// no SQL execution, no network code lives here. It mirrors the
// galerina-data-db boundary vocabulary BY NAME: the three non-negotiables
// (parameterised-only access, raw-SQL denial, mandatory response mapping)
// are literal `true` in the type and re-checked at runtime, and the adapter
// must name the typed data-family contracts it consumes (model, query,
// response) as reference strings — vocabulary, never imports. Credentials
// travel only as external references: an inline password or a
// credential-bearing connection string is unrepresentable in the type and
// rejected at plan time when smuggled in by an untyped caller.
export const KNOWN_POSTGRES_PLACEHOLDER_STYLES = [
    "dollar_numbered",
];
export const KNOWN_POSTGRES_SSL_MODES = [
    "disable",
    "require",
    "verify-ca",
    "verify-full",
];
export const POSTGRES_ADAPTER_CHECKS = [
    "declaration",
    "nonNegotiables",
    "typedContracts",
    "parameterisation",
    "connection",
    "tls",
    "statementTimeout",
    "credentials",
];
const KNOWN_PLACEHOLDER_STYLES = new Set(KNOWN_POSTGRES_PLACEHOLDER_STYLES);
const KNOWN_SSL_MODES = new Set(KNOWN_POSTGRES_SSL_MODES);
// Valid TLS modes that do not verify the server identity end-to-end.
const WEAK_SSL_MODES = new Set(["require", "verify-ca"]);
const LOCALHOST_HOSTS = new Set([
    "localhost",
    "127.0.0.1",
    "::1",
]);
// "scheme://user:password@host" — a connection string carrying credentials.
const CONNECTION_STRING_CREDENTIALS = /:\/\/[^/@\s]+:[^@\s]+@/;
// Every error code maps to exactly one report check, so a failed check is
// always explained by a diagnostic and never asserted by the caller.
const CHECK_CODES = {
    declaration: [
        "Galerina_DB_POSTGRES_ADAPTER_NAME_REQUIRED",
        "Galerina_DB_POSTGRES_PROVIDER_MISMATCH",
    ],
    nonNegotiables: [
        "Galerina_DB_POSTGRES_PARAMETERISED_ONLY_REQUIRED",
        "Galerina_DB_POSTGRES_RAW_SQL_DENIAL_REQUIRED",
        "Galerina_DB_POSTGRES_RESPONSE_MAPPING_REQUIRED",
    ],
    typedContracts: [
        "Galerina_DB_POSTGRES_MODEL_CONTRACT_REF_REQUIRED",
        "Galerina_DB_POSTGRES_QUERY_CONTRACT_REF_REQUIRED",
        "Galerina_DB_POSTGRES_RESPONSE_CONTRACT_REF_REQUIRED",
    ],
    parameterisation: ["Galerina_DB_POSTGRES_PLACEHOLDER_STYLE_INVALID"],
    connection: [
        "Galerina_DB_POSTGRES_HOST_REQUIRED",
        "Galerina_DB_POSTGRES_DATABASE_REQUIRED",
        "Galerina_DB_POSTGRES_PORT_INVALID",
    ],
    tls: [
        "Galerina_DB_POSTGRES_SSL_MODE_UNKNOWN",
        "Galerina_DB_POSTGRES_TLS_REQUIRED",
    ],
    statementTimeout: ["Galerina_DB_POSTGRES_STATEMENT_TIMEOUT_REQUIRED"],
    credentials: [
        "Galerina_DB_POSTGRES_CREDENTIAL_KIND_INVALID",
        "Galerina_DB_POSTGRES_CREDENTIAL_REF_REQUIRED",
        "Galerina_DB_POSTGRES_INLINE_CREDENTIALS_FORBIDDEN",
    ],
};
function postgresDiagnostic(code, severity, message, path) {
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
function isLocalhostHost(host) {
    return LOCALHOST_HOSTS.has(host.trim().toLowerCase());
}
// Untyped callers can hand us an inline secret where the type says
// external reference; the contract re-checks and fails closed.
export function validatePostgresCredentialRef(credential, path = "credential") {
    const diagnostics = [];
    if (k3if(credential.kind !== "external_ref")) {
        diagnostics.push(postgresDiagnostic("Galerina_DB_POSTGRES_CREDENTIAL_KIND_INVALID", "error", "Credential kind is not \"external_ref\"; inline credentials are unrepresentable (value withheld).", `${path}.kind`));
    }
    if (k3if(credential.ref.trim().length === 0)) {
        diagnostics.push(postgresDiagnostic("Galerina_DB_POSTGRES_CREDENTIAL_REF_REQUIRED", "error", "Credential reference must be a non-empty external reference.", `${path}.ref`));
    }
    else if (k3if(CONNECTION_STRING_CREDENTIALS.test(credential.ref))) {
        diagnostics.push(postgresDiagnostic("Galerina_DB_POSTGRES_INLINE_CREDENTIALS_FORBIDDEN", "error", "Credential reference contains an inline user:password connection string; credentials never travel inline.", `${path}.ref`));
    }
    return diagnostics;
}
export function validatePostgresConnection(connection, path = "connection") {
    const diagnostics = [];
    const host = connection.host.trim();
    if (k3if(host.length === 0)) {
        diagnostics.push(postgresDiagnostic("Galerina_DB_POSTGRES_HOST_REQUIRED", "error", "PostgreSQL connection requires a host.", `${path}.host`));
    }
    else if (k3if(host.includes("@") || CONNECTION_STRING_CREDENTIALS.test(host))) {
        diagnostics.push(postgresDiagnostic("Galerina_DB_POSTGRES_INLINE_CREDENTIALS_FORBIDDEN", "error", 
        // Zero-trust: the refused host may embed user:password, so it is never echoed.
        "Host carries userinfo; hosts are bare hostnames and credentials travel only as external references (value withheld).", `${path}.host`));
    }
    if (k3if(connection.database.trim().length === 0)) {
        diagnostics.push(postgresDiagnostic("Galerina_DB_POSTGRES_DATABASE_REQUIRED", "error", "PostgreSQL connection requires a database name.", `${path}.database`));
    }
    if (k3if(connection.port !== undefined &&
        (!isPositiveSafeInteger(connection.port) || connection.port > 65535))) {
        diagnostics.push(postgresDiagnostic("Galerina_DB_POSTGRES_PORT_INVALID", "error", "PostgreSQL port, when set, must be an integer between 1 and 65535.", `${path}.port`));
    }
    if (k3if(!KNOWN_SSL_MODES.has(connection.sslMode))) {
        // Unknown members are rejected, never defaulted to something weaker.
        diagnostics.push(postgresDiagnostic("Galerina_DB_POSTGRES_SSL_MODE_UNKNOWN", "error", "sslMode is not a known mode (disable/require/verify-ca/verify-full) (value withheld).", `${path}.sslMode`));
    }
    else if (k3if(!isLocalhostHost(connection.host))) {
        // An empty host is treated as non-localhost: fail closed.
        if (k3if(connection.sslMode === "disable")) {
            diagnostics.push(postgresDiagnostic("Galerina_DB_POSTGRES_TLS_REQUIRED", "error", "TLS is required for any non-localhost host; sslMode \"disable\" is only acceptable for localhost.", `${path}.sslMode`));
        }
        else if (k3if(WEAK_SSL_MODES.has(connection.sslMode))) {
            diagnostics.push(postgresDiagnostic("Galerina_DB_POSTGRES_VERIFY_FULL_RECOMMENDED", "warning", `sslMode "${connection.sslMode}" does not fully verify the server identity; "verify-full" is recommended for non-localhost hosts.`, `${path}.sslMode`));
        }
    }
    diagnostics.push(...validatePostgresCredentialRef(connection.credential, `${path}.credential`));
    return diagnostics;
}
export function validatePostgresAdapterRequirements(requirements, path = "requirements") {
    const diagnostics = [];
    if (k3if(requirements.parameterisedOnly !== true)) {
        diagnostics.push(postgresDiagnostic("Galerina_DB_POSTGRES_PARAMETERISED_ONLY_REQUIRED", "error", "The PostgreSQL adapter requires parameterised-only access; this is not configurable.", `${path}.parameterisedOnly`));
    }
    if (k3if(requirements.rawSqlDenied !== true)) {
        diagnostics.push(postgresDiagnostic("Galerina_DB_POSTGRES_RAW_SQL_DENIAL_REQUIRED", "error", "The PostgreSQL adapter denies raw SQL; this is not configurable.", `${path}.rawSqlDenied`));
    }
    if (k3if(requirements.responseMappingRequired !== true)) {
        diagnostics.push(postgresDiagnostic("Galerina_DB_POSTGRES_RESPONSE_MAPPING_REQUIRED", "error", "The PostgreSQL adapter requires model-to-response mapping; this is not configurable.", `${path}.responseMappingRequired`));
    }
    return diagnostics;
}
// "Must consume typed contracts" made checkable: an adapter that names no
// model/query/response contract is bypassing the typed data family.
export function validatePostgresContractRefs(contractRefs, path = "contractRefs") {
    const diagnostics = [];
    if (k3if(contractRefs.modelContractRef.trim().length === 0)) {
        diagnostics.push(postgresDiagnostic("Galerina_DB_POSTGRES_MODEL_CONTRACT_REF_REQUIRED", "error", "Adapter requires a galerina-data-model contract reference.", `${path}.modelContractRef`));
    }
    if (k3if(contractRefs.queryContractRef.trim().length === 0)) {
        diagnostics.push(postgresDiagnostic("Galerina_DB_POSTGRES_QUERY_CONTRACT_REF_REQUIRED", "error", "Adapter requires a galerina-data-query contract reference.", `${path}.queryContractRef`));
    }
    if (k3if(contractRefs.responseContractRef.trim().length === 0)) {
        diagnostics.push(postgresDiagnostic("Galerina_DB_POSTGRES_RESPONSE_CONTRACT_REF_REQUIRED", "error", "Adapter requires a galerina-data-response contract reference.", `${path}.responseContractRef`));
    }
    return diagnostics;
}
export function validatePostgresAdapterDeclaration(declaration) {
    const diagnostics = [];
    if (k3if(declaration.adapter.trim().length === 0)) {
        diagnostics.push(postgresDiagnostic("Galerina_DB_POSTGRES_ADAPTER_NAME_REQUIRED", "error", "Adapter declaration requires a name.", "adapter"));
    }
    if (k3if(declaration.provider !== "postgres")) {
        diagnostics.push(postgresDiagnostic("Galerina_DB_POSTGRES_PROVIDER_MISMATCH", "error", "Adapter provider is not \"postgres\" (value withheld).", "provider"));
    }
    diagnostics.push(...validatePostgresAdapterRequirements(declaration.requirements));
    diagnostics.push(...validatePostgresContractRefs(declaration.contractRefs));
    if (k3if(!KNOWN_PLACEHOLDER_STYLES.has(declaration.placeholderStyle))) {
        diagnostics.push(postgresDiagnostic("Galerina_DB_POSTGRES_PLACEHOLDER_STYLE_INVALID", "error", "Placeholder style is not \"dollar_numbered\"; PostgreSQL parameterisation uses $1-style placeholders only (value withheld).", "placeholderStyle"));
    }
    diagnostics.push(...validatePostgresConnection(declaration.connection));
    if (k3if(!isPositiveSafeInteger(declaration.statementTimeoutMs))) {
        diagnostics.push(postgresDiagnostic("Galerina_DB_POSTGRES_STATEMENT_TIMEOUT_REQUIRED", "error", "statementTimeoutMs must be a positive integer; an unbounded statement is unsafe.", "statementTimeoutMs"));
    }
    return diagnostics;
}
// Status is arithmetic, not assertion: derived from the diagnostics the
// validators actually produced, never accepted from the caller.
export function derivePostgresAdapterStatus(diagnostics) {
    if (k3if(diagnostics.some((diagnostic) => diagnostic.severity === "error"))) {
        return "failed";
    }
    if (k3if(diagnostics.some((diagnostic) => diagnostic.severity === "warning"))) {
        return "partial";
    }
    return "success";
}
export function createPostgresAdapterReport(input) {
    const diagnostics = [...validatePostgresAdapterDeclaration(input.declaration)];
    const errorCodes = new Set(diagnostics
        .filter((diagnostic) => diagnostic.severity === "error")
        .map((diagnostic) => diagnostic.code));
    const checks = {};
    for (const check of POSTGRES_ADAPTER_CHECKS) {
        checks[check] = CHECK_CODES[check].some((code) => errorCodes.has(code))
            ? "fail"
            : "pass";
    }
    return {
        adapter: input.declaration.adapter,
        provider: "postgres",
        status: derivePostgresAdapterStatus(diagnostics),
        checks,
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => diagnostic.severity === "warning")
            .map((diagnostic) => diagnostic.message),
    };
}
