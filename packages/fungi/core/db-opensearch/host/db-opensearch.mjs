// db-opensearch.mjs - Thin ESM host adapter for Galerina db-opensearch (@galerina/db-opensearch, Product Packages Wave, Batch 3).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// the legacy TypeScript package galerina-db-opensearch. This adapter has 0 imports from the legacy TypeScript packages.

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

const contractPolicy = loadWasm("db_opensearch_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// OpenSearch adapter boundary contracts.
//
// This package is the contract for a future OpenSearch adapter — no client,
// no network code lives here. It mirrors the galerina-data-db boundary
// vocabulary BY NAME: the three non-negotiables (parameterised-only access,
// raw-SQL denial, mandatory response mapping) are literal `true` in the type
// and re-checked at runtime, and the adapter must name the typed data-family
// contracts it consumes (model, query, response) as reference strings —
// vocabulary, never imports.
//
// OpenSearch-specific invariants: every index operation and every query must
// carry a searchIndexPolicyRef naming the galerina-data-search PII-allowlist
// policy it runs under — an unpoliced index write or read is rejected, not
// defaulted. Endpoints require TLS for any non-localhost host and may never
// embed userinfo. Every query carries a positive integer limit (the
// galerina-data-search bounded-result rule): unbounded result sets are
// unsafe. Credentials travel only as external references.
export const KNOWN_OPENSEARCH_OPERATION_KINDS = [
    "index",
    "update",
    "delete",
];
export const OPENSEARCH_ADAPTER_CHECKS = [
    "declaration",
    "nonNegotiables",
    "typedContracts",
    "connection",
    "tls",
    "searchIndexPolicy",
    "operations",
    "queryBounds",
    "credentials",
];
const KNOWN_OPERATION_KINDS = new Set(KNOWN_OPENSEARCH_OPERATION_KINDS);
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
        "Galerina_DB_OPENSEARCH_ADAPTER_NAME_REQUIRED",
        "Galerina_DB_OPENSEARCH_PROVIDER_MISMATCH",
    ],
    nonNegotiables: [
        "Galerina_DB_OPENSEARCH_PARAMETERISED_ONLY_REQUIRED",
        "Galerina_DB_OPENSEARCH_RAW_SQL_DENIAL_REQUIRED",
        "Galerina_DB_OPENSEARCH_RESPONSE_MAPPING_REQUIRED",
    ],
    typedContracts: [
        "Galerina_DB_OPENSEARCH_MODEL_CONTRACT_REF_REQUIRED",
        "Galerina_DB_OPENSEARCH_QUERY_CONTRACT_REF_REQUIRED",
        "Galerina_DB_OPENSEARCH_RESPONSE_CONTRACT_REF_REQUIRED",
    ],
    connection: [
        "Galerina_DB_OPENSEARCH_ENDPOINT_REQUIRED",
        "Galerina_DB_OPENSEARCH_ENDPOINT_SCHEME_INVALID",
    ],
    tls: ["Galerina_DB_OPENSEARCH_TLS_REQUIRED"],
    searchIndexPolicy: ["Galerina_DB_OPENSEARCH_SEARCH_INDEX_POLICY_REQUIRED"],
    operations: [
        "Galerina_DB_OPENSEARCH_INDEX_NAME_REQUIRED",
        "Galerina_DB_OPENSEARCH_OPERATION_KIND_UNKNOWN",
    ],
    queryBounds: ["Galerina_DB_OPENSEARCH_QUERY_LIMIT_REQUIRED"],
    credentials: [
        "Galerina_DB_OPENSEARCH_CREDENTIAL_KIND_INVALID",
        "Galerina_DB_OPENSEARCH_CREDENTIAL_REF_REQUIRED",
        "Galerina_DB_OPENSEARCH_INLINE_CREDENTIALS_FORBIDDEN",
    ],
};
function openSearchDiagnostic(code, severity, message, path) {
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
function endpointHost(endpoint) {
    const afterScheme = endpoint.replace(/^https?:\/\//i, "");
    const authority = afterScheme.split("/")[0] ?? "";
    if (k3if(authority.startsWith("["))) {
        const closing = authority.indexOf("]");
        return closing === -1 ? authority : authority.slice(1, closing);
    }
    return authority.split(":")[0] ?? "";
}
function isLocalhostHost(host) {
    return LOCALHOST_HOSTS.has(host.trim().toLowerCase());
}
// Untyped callers can hand us an inline secret where the type says
// external reference; the contract re-checks and fails closed.
export function validateOpenSearchCredentialRef(credential, path = "credential") {
    const diagnostics = [];
    if (k3if(credential.kind !== "external_ref")) {
        diagnostics.push(openSearchDiagnostic("Galerina_DB_OPENSEARCH_CREDENTIAL_KIND_INVALID", "error", "Credential kind is not \"external_ref\"; inline credentials are unrepresentable (value withheld).", `${path}.kind`));
    }
    if (k3if(credential.ref.trim().length === 0)) {
        diagnostics.push(openSearchDiagnostic("Galerina_DB_OPENSEARCH_CREDENTIAL_REF_REQUIRED", "error", "Credential reference must be a non-empty external reference.", `${path}.ref`));
    }
    else if (k3if(CONNECTION_STRING_CREDENTIALS.test(credential.ref))) {
        diagnostics.push(openSearchDiagnostic("Galerina_DB_OPENSEARCH_INLINE_CREDENTIALS_FORBIDDEN", "error", "Credential reference contains an inline user:password connection string; credentials never travel inline.", `${path}.ref`));
    }
    return diagnostics;
}
export function validateOpenSearchConnection(connection, path = "connection") {
    const diagnostics = [];
    const endpoint = connection.endpoint.trim();
    if (k3if(endpoint.length === 0)) {
        diagnostics.push(openSearchDiagnostic("Galerina_DB_OPENSEARCH_ENDPOINT_REQUIRED", "error", "OpenSearch connection requires an endpoint.", `${path}.endpoint`));
    }
    else if (k3if(endpoint.includes("@"))) {
        // Userinfo in a URL is an inline credential, whatever the scheme.
        diagnostics.push(openSearchDiagnostic("Galerina_DB_OPENSEARCH_INLINE_CREDENTIALS_FORBIDDEN", "error", "Endpoint carries userinfo; credentials travel only as external references.", `${path}.endpoint`));
    }
    else if (k3if(!/^https?:\/\//i.test(endpoint))) {
        // Unknown schemes are rejected, never defaulted.
        diagnostics.push(openSearchDiagnostic("Galerina_DB_OPENSEARCH_ENDPOINT_SCHEME_INVALID", "error", 
        // Zero-trust: a refused endpoint may carry a token in its query string; never echoed.
        "Endpoint must be an http(s) URL (value withheld).", `${path}.endpoint`));
    }
    else if (k3if(/^http:\/\//i.test(endpoint) && !isLocalhostHost(endpointHost(endpoint)))) {
        diagnostics.push(openSearchDiagnostic("Galerina_DB_OPENSEARCH_TLS_REQUIRED", "error", "TLS is required for any non-localhost endpoint; plain http is only acceptable for localhost.", `${path}.endpoint`));
    }
    diagnostics.push(...validateOpenSearchCredentialRef(connection.credential, `${path}.credential`));
    return diagnostics;
}
// The data-search privacy mandate made checkable: an index operation that
// names no PII-allowlist policy is an unpoliced write and is rejected.
export function validateOpenSearchIndexOperation(operation, path = "operation") {
    const diagnostics = [];
    if (k3if(operation.index.trim().length === 0)) {
        diagnostics.push(openSearchDiagnostic("Galerina_DB_OPENSEARCH_INDEX_NAME_REQUIRED", "error", "Index operation requires an index name.", `${path}.index`));
    }
    if (k3if(!KNOWN_OPERATION_KINDS.has(operation.kind))) {
        diagnostics.push(openSearchDiagnostic("Galerina_DB_OPENSEARCH_OPERATION_KIND_UNKNOWN", "error", "Index operation kind is not a known kind (index/update/delete) (value withheld).", `${path}.kind`));
    }
    if (k3if(operation.searchIndexPolicyRef.trim().length === 0)) {
        diagnostics.push(openSearchDiagnostic("Galerina_DB_OPENSEARCH_SEARCH_INDEX_POLICY_REQUIRED", "error", "Index operation requires a galerina-data-search index policy reference; unpoliced index writes are rejected.", `${path}.searchIndexPolicyRef`));
    }
    return diagnostics;
}
// The data-search bounded-result rule: a missing or non-positive limit asks
// the provider for an unbounded result set.
export function validateOpenSearchQuery(query, path = "query") {
    const diagnostics = [];
    if (k3if(query.index.trim().length === 0)) {
        diagnostics.push(openSearchDiagnostic("Galerina_DB_OPENSEARCH_INDEX_NAME_REQUIRED", "error", "Query requires an index name.", `${path}.index`));
    }
    if (k3if(!isPositiveSafeInteger(query.limit))) {
        diagnostics.push(openSearchDiagnostic("Galerina_DB_OPENSEARCH_QUERY_LIMIT_REQUIRED", "error", "Query requires a positive integer limit; unbounded result sets are unsafe.", `${path}.limit`));
    }
    if (k3if(query.searchIndexPolicyRef.trim().length === 0)) {
        diagnostics.push(openSearchDiagnostic("Galerina_DB_OPENSEARCH_SEARCH_INDEX_POLICY_REQUIRED", "error", "Query requires a galerina-data-search index policy reference; unpoliced reads are rejected.", `${path}.searchIndexPolicyRef`));
    }
    return diagnostics;
}
export function validateOpenSearchAdapterRequirements(requirements, path = "requirements") {
    const diagnostics = [];
    if (k3if(requirements.parameterisedOnly !== true)) {
        diagnostics.push(openSearchDiagnostic("Galerina_DB_OPENSEARCH_PARAMETERISED_ONLY_REQUIRED", "error", "The OpenSearch adapter requires parameterised (typed-argument) access; this is not configurable.", `${path}.parameterisedOnly`));
    }
    if (k3if(requirements.rawSqlDenied !== true)) {
        diagnostics.push(openSearchDiagnostic("Galerina_DB_OPENSEARCH_RAW_SQL_DENIAL_REQUIRED", "error", "The OpenSearch adapter denies raw query strings; this is not configurable.", `${path}.rawSqlDenied`));
    }
    if (k3if(requirements.responseMappingRequired !== true)) {
        diagnostics.push(openSearchDiagnostic("Galerina_DB_OPENSEARCH_RESPONSE_MAPPING_REQUIRED", "error", "The OpenSearch adapter requires model-to-response mapping; this is not configurable.", `${path}.responseMappingRequired`));
    }
    return diagnostics;
}
// "Must consume typed contracts" made checkable: an adapter that names no
// model/query/response contract is bypassing the typed data family.
export function validateOpenSearchContractRefs(contractRefs, path = "contractRefs") {
    const diagnostics = [];
    if (k3if(contractRefs.modelContractRef.trim().length === 0)) {
        diagnostics.push(openSearchDiagnostic("Galerina_DB_OPENSEARCH_MODEL_CONTRACT_REF_REQUIRED", "error", "Adapter requires a galerina-data-model contract reference.", `${path}.modelContractRef`));
    }
    if (k3if(contractRefs.queryContractRef.trim().length === 0)) {
        diagnostics.push(openSearchDiagnostic("Galerina_DB_OPENSEARCH_QUERY_CONTRACT_REF_REQUIRED", "error", "Adapter requires a galerina-data-query contract reference.", `${path}.queryContractRef`));
    }
    if (k3if(contractRefs.responseContractRef.trim().length === 0)) {
        diagnostics.push(openSearchDiagnostic("Galerina_DB_OPENSEARCH_RESPONSE_CONTRACT_REF_REQUIRED", "error", "Adapter requires a galerina-data-response contract reference.", `${path}.responseContractRef`));
    }
    return diagnostics;
}
export function validateOpenSearchAdapterDeclaration(declaration) {
    const diagnostics = [];
    if (k3if(declaration.adapter.trim().length === 0)) {
        diagnostics.push(openSearchDiagnostic("Galerina_DB_OPENSEARCH_ADAPTER_NAME_REQUIRED", "error", "Adapter declaration requires a name.", "adapter"));
    }
    if (k3if(declaration.provider !== "opensearch")) {
        diagnostics.push(openSearchDiagnostic("Galerina_DB_OPENSEARCH_PROVIDER_MISMATCH", "error", "Adapter provider is not \"opensearch\" (value withheld).", "provider"));
    }
    diagnostics.push(...validateOpenSearchAdapterRequirements(declaration.requirements));
    diagnostics.push(...validateOpenSearchContractRefs(declaration.contractRefs));
    diagnostics.push(...validateOpenSearchConnection(declaration.connection));
    return diagnostics;
}
// Status is arithmetic, not assertion: derived from the diagnostics the
// validators actually produced, never accepted from the caller.
export function deriveOpenSearchAdapterStatus(diagnostics) {
    if (k3if(diagnostics.some((diagnostic) => diagnostic.severity === "error"))) {
        return "failed";
    }
    if (k3if(diagnostics.some((diagnostic) => diagnostic.severity === "warning"))) {
        return "partial";
    }
    return "success";
}
export function createOpenSearchAdapterReport(input) {
    const indexOperations = input.indexOperations ?? [];
    const queries = input.queries ?? [];
    const diagnostics = [...validateOpenSearchAdapterDeclaration(input.declaration)];
    indexOperations.forEach((operation, position) => {
        diagnostics.push(...validateOpenSearchIndexOperation(operation, `indexOperations.${position}`));
    });
    queries.forEach((query, position) => {
        diagnostics.push(...validateOpenSearchQuery(query, `queries.${position}`));
    });
    const errorCodes = new Set(diagnostics
        .filter((diagnostic) => diagnostic.severity === "error")
        .map((diagnostic) => diagnostic.code));
    const checks = {};
    for (const check of OPENSEARCH_ADAPTER_CHECKS) {
        checks[check] = CHECK_CODES[check].some((code) => errorCodes.has(code))
            ? "fail"
            : "pass";
    }
    return {
        adapter: input.declaration.adapter,
        provider: "opensearch",
        status: deriveOpenSearchAdapterStatus(diagnostics),
        checks,
        indexOperationCount: indexOperations.length,
        queryCount: queries.length,
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => diagnostic.severity === "warning")
            .map((diagnostic) => diagnostic.message),
    };
}
