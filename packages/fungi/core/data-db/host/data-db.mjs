// data-db.mjs - Thin ESM host adapter for Galerina data-db (@galerina/data-db, Product Packages Wave, Batch 2).
//
// Pure operation-kind vocabulary, app.<name>.json report-kind validation, blank-string
// trimming, report-location path safety, boundary requirement re-checks, permission and
// response-boundary warnings, and per-kind counting admission live in zero-import .fungi
// WASM modules under ../wasm/. Public API shapes, diagnostics, and edge-case semantics
// match archive-ts-packages/galerina-data-db.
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

function isBlankString(value) {
  if (typeof value !== "string") {
    // Preserve native TypeError on non-string hostile inputs for differential parity.
    return value.trim().length === 0;
  }
  return isNonBlankWasmK3(value) !== 1;
}

// RegExp.prototype.test coerces its argument with ToString; mirror that for report kinds.
function regexSubject(value) {
  if (typeof value === "string") return value;
  return `${value}`;
}

// Umbrella typed database boundary contracts.
//
// The database is a typed, validated, permissioned and reportable boundary.
// Every operation crossing it declares its kind — model, query, command,
// response, archive or report — and an unknown kind is rejected outright:
// an operation the boundary cannot classify is an operation it cannot
// police. The boundary's standing requirements (parameterised-only access,
// raw-SQL denial, mandatory response mapping) are literal `true` in the
// type and re-checked at runtime so untyped callers cannot switch them off.
// No engine, ORM, migration tool or provider adapter lives here.
export const KNOWN_DB_OPERATION_KINDS = [
    "model",
    "query",
    "command",
    "response",
    "archive",
    "report",
];

// Operation kind codes from classifyDbOperationKind: 1 model, 2 query, 3 command,
// 4 response, 5 archive, 6 report, -1 unknown, 0 UNKNOWN.
function operationKindCode(kind) {
    if (typeof kind !== "string") return -1;
    return callByteValidator(wasm.tokenValidators, "classifyDbOperationKind", kind);
}

function dbDiagnostic(code, severity, message, path) {
    return {
        code,
        severity,
        message,
        ...(path === undefined ? {} : { path }),
    };
}
// The non-negotiable of this package: an operation whose kind the boundary
// does not recognise is rejected, never passed through "just in case".
export function validateDbBoundaryOperation(operation, path = "operation") {
    const diagnostics = [];
    if (k3if(isBlankString(operation.name))) {
        diagnostics.push(dbDiagnostic("Galerina_DATA_DB_OPERATION_NAME_REQUIRED", "error", "Database boundary operation requires a name.", `${path}.name`));
    }
    const kindCode = operationKindCode(operation.kind);
    if (k3if(kindCode < 1)) {
        diagnostics.push(dbDiagnostic("Galerina_DATA_DB_OPERATION_KIND_UNKNOWN", "error", `Operation kind "${String(operation.kind)}" is not a known boundary kind (model/query/command/response/archive/report).`, `${path}.kind`));
    }
    if (k3if(isBlankString(operation.contractRef))) {
        diagnostics.push(dbDiagnostic("Galerina_DATA_DB_CONTRACT_REF_REQUIRED", "error", "Database boundary operation requires a contract reference to its owning package contract.", `${path}.contractRef`));
    }
    const permissionPresent = operation.requiresPermission !== undefined;
    if (permissionPresent && typeof operation.requiresPermission !== "string") {
        operation.requiresPermission.trim();
    }
    const permissionNonBlankK3 = permissionPresent ? isNonBlankWasmK3(operation.requiresPermission) : -1;
    if (k3if(wasm.contractPolicy.optionalRefValidK3(b(permissionPresent), permissionNonBlankK3) !== 1)) {
        diagnostics.push(dbDiagnostic("Galerina_DATA_DB_PERMISSION_REF_INVALID", "error", "Operation requiresPermission, when set, must be non-empty.", `${path}.requiresPermission`));
    }
    return diagnostics;
}
// Untyped callers can hand us `false` where the type says `true`; the
// boundary re-checks at runtime and fails closed.
export function validateDbBoundaryRequirements(requirements, path = "requirements") {
    const diagnostics = [];
    if (k3if(wasm.contractPolicy.requirementSatisfiedK3(b(requirements.parameterisedOnly === true)) !== 1)) {
        diagnostics.push(dbDiagnostic("Galerina_DATA_DB_PARAMETERISED_ONLY_REQUIRED", "error", "The database boundary requires parameterised-only access; this is not configurable.", `${path}.parameterisedOnly`));
    }
    if (k3if(wasm.contractPolicy.requirementSatisfiedK3(b(requirements.rawSqlDenied === true)) !== 1)) {
        diagnostics.push(dbDiagnostic("Galerina_DATA_DB_RAW_SQL_DENIAL_REQUIRED", "error", "The database boundary denies raw SQL by default; this is not configurable.", `${path}.rawSqlDenied`));
    }
    if (k3if(wasm.contractPolicy.requirementSatisfiedK3(b(requirements.responseMappingRequired === true)) !== 1)) {
        diagnostics.push(dbDiagnostic("Galerina_DATA_DB_RESPONSE_MAPPING_REQUIRED", "error", "The database boundary requires model-to-response mapping; this is not configurable.", `${path}.responseMappingRequired`));
    }
    return diagnostics;
}
export function validateDbModelFlow(flow) {
    const diagnostics = [];
    if (k3if(isBlankString(flow.model))) {
        diagnostics.push(dbDiagnostic("Galerina_DATA_DB_MODEL_REQUIRED", "error", "Database model flow requires a model name.", "model"));
    }
    if (k3if(wasm.contractPolicy.isZeroLengthK3(b(isSafeI64(flow.operations.length)), toI64(flow.operations.length)) === 1)) {
        diagnostics.push(dbDiagnostic("Galerina_DATA_DB_OPERATIONS_REQUIRED", "error", "Database model flow requires at least one operation.", "operations"));
    }
    const seen = new Set();
    let hasQuery = false;
    let hasResponse = false;
    flow.operations.forEach((operation, index) => {
        diagnostics.push(...validateDbBoundaryOperation(operation, `operations.${index}`));
        if (k3if(seen.has(operation.name))) {
            diagnostics.push(dbDiagnostic("Galerina_DATA_DB_OPERATION_DUPLICATE", "error", `Operation "${operation.name}" is declared more than once in the flow.`, `operations.${index}.name`));
        }
        seen.add(operation.name);
        const kindCode = operationKindCode(operation.kind);
        if (k3if(kindCode === 2)) {
            hasQuery = true;
        }
        if (k3if(kindCode === 4)) {
            hasResponse = true;
        }
        // Model permission integration: reads and writes that cross the
        // boundary without naming the permission they run under are visible.
        const permissionPresent = operation.requiresPermission !== undefined;
        if (k3if(wasm.contractPolicy.permissionUndeclaredWarningK3(kindCode, b(permissionPresent)) === 1)) {
            diagnostics.push(dbDiagnostic("Galerina_DATA_DB_PERMISSION_UNDECLARED", "warning", `Operation "${operation.name}" (${operation.kind}) declares no required permission.`, `operations.${index}.requiresPermission`));
        }
    });
    diagnostics.push(...validateDbBoundaryRequirements(flow.requirements));
    // Safe response mapping requirement, applied to the flow shape itself: a
    // flow that queries data but declares no response boundary is shipping
    // storage rows somewhere unmapped.
    if (k3if(wasm.contractPolicy.responseOperationMissingK3(b(hasQuery), b(hasResponse)) === 1)) {
        diagnostics.push(dbDiagnostic("Galerina_DATA_DB_RESPONSE_OPERATION_MISSING", "warning", "Flow declares query operations but no response operation; query results have no declared response boundary.", "operations"));
    }
    return diagnostics;
}
export function validateDbReportIndex(index) {
    const diagnostics = [];
    if (k3if(isBlankString(index.flow))) {
        diagnostics.push(dbDiagnostic("Galerina_DATA_DB_FLOW_REQUIRED", "error", "Database report index requires a flow name.", "flow"));
    }
    if (k3if(wasm.contractPolicy.isZeroLengthK3(b(isSafeI64(index.entries.length)), toI64(index.entries.length)) === 1)) {
        diagnostics.push(dbDiagnostic("Galerina_DATA_DB_REPORT_INDEX_EMPTY", "warning", "Database report index has no entries; the index is valid but empty.", "entries"));
    }
    const seen = new Set();
    index.entries.forEach((entry, entryIndex) => {
        const kindVerdict = callByteValidator(wasm.tokenValidators, "isReportKindTokenK3", regexSubject(entry.kind));
        if (k3if(kindVerdict !== 1)) {
            diagnostics.push(dbDiagnostic("Galerina_DATA_DB_REPORT_KIND_INVALID", "error", `Report kind "${entry.kind}" must match app.<name>.json.`, `entries.${entryIndex}.kind`));
        }
        const location = entry.location;
        if (typeof location !== "string") {
            // Preserve native TypeError on non-string hostile inputs for differential parity.
            location.trim();
        }
        const locationVerdict = callByteValidator(wasm.tokenValidators, "isSafeDbReportLocationK3", location);
        if (k3if(locationVerdict !== 1)) {
            diagnostics.push(dbDiagnostic("Galerina_DATA_DB_REPORT_LOCATION_UNSAFE", "error", `Report location "${location}" must be a non-empty relative path without upward traversal.`, `entries.${entryIndex}.location`));
        }
        if (k3if(seen.has(entry.kind))) {
            diagnostics.push(dbDiagnostic("Galerina_DATA_DB_REPORT_DUPLICATE", "error", `Report kind "${entry.kind}" is indexed more than once.`, `entries.${entryIndex}.kind`));
        }
        seen.add(entry.kind);
    });
    return diagnostics;
}
export function createDbBoundaryReport(input) {
    const diagnostics = [...validateDbModelFlow(input.flow)];
    const operationCounts = {
        model: 0,
        query: 0,
        command: 0,
        response: 0,
        archive: 0,
        report: 0,
    };
    for (const operation of input.flow.operations) {
        const kindCode = operationKindCode(operation.kind);
        if (k3if(wasm.contractPolicy.shouldCountKindK3(kindCode) === 1)) {
            if (kindCode === 1) operationCounts.model += 1;
            if (kindCode === 2) operationCounts.query += 1;
            if (kindCode === 3) operationCounts.command += 1;
            if (kindCode === 4) operationCounts.response += 1;
            if (kindCode === 5) operationCounts.archive += 1;
            if (kindCode === 6) operationCounts.report += 1;
        }
    }
    return {
        flow: input.flow.model,
        operationCounts,
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => diagnostic.severity === "warning")
            .map((diagnostic) => diagnostic.message),
    };
}
