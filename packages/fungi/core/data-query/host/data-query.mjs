// data-query.mjs - Thin ESM host adapter for Galerina data-query (@galerina/data-query, Product Packages Wave, Batch 2).
//
// Pure query vocabularies (parameter types, cardinalities, command effects), parameter-name
// identifier checks, template placeholder scanning, raw interpolation marker detection,
// stacked-statement detection, blank-string trimming (full ECMAScript trim set), Option kind
// "some" matching, diagnostic warning-severity matching, the raw-SQL denial resting state,
// unreviewed raw-SQL exceptions, and unparseable exception expiry live in zero-import .fungi
// WASM modules under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by a WASM K3 policy
// (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken, fail closed). Public API shapes,
// diagnostics, and edge-case semantics match archive-ts-packages/galerina-data-query.
// This adapter has 0 imports from packages-ts/, 0 JS regexes, and 0 JS vocabulary tables/Sets.

import {
  wasm,
  b,
  callByteValidator,
  callTwoStringEqualK3,
  isNonBlankWasmK3,
  isParameterIdentifierWasm,
  containsInterpolationMarkerWasm,
  hasStackedStatementWasm,
  scanPlaceholdersWasm,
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

// Blank-after-trim decisions are evaluated inline at each call site: non-strings run the native
// "<expr>.trim()" on the original expression so hostile-input TypeError messages keep the legacy receiver text.

// Set.prototype.has never coerces: non-string values are simply not members.
function vocabK3(fnName, value) {
  if (typeof value !== "string") return -1;
  return callByteValidator(tv, fnName, value);
}

// Legacy RegExp.prototype.test stringifies its argument (ToString), so non-strings are coerced.
function isIdentifierName(name) {
  if (typeof name === "string") return isParameterIdentifierWasm(name);
  return isParameterIdentifierWasm(String(name));
}

// SameValueZero membership, matching Set.prototype.has (NaN equals NaN, +0 equals -0).
// Used for declared/seen/used parameter-name bookkeeping only; this is not a vocabulary table.
function sameValueZeroIncludes(list, value) {
  for (const item of list) {
    if (typeof item === "string" && typeof value === "string") {
      if (callTwoStringEqualK3(tv, item, value) === 1) return true;
    } else {
      if (item === value) return true;
      if (item !== item && value !== value) return true;
    }
  }
  return false;
}

function isWarningSeverity(severity) {
  if (typeof severity !== "string") return false;
  return callByteValidator(tv, "isWarningSeverityK3", severity) === 1;
}

function kindIsSome(kind) {
  if (typeof kind !== "string") return kind === "some";
  return callByteValidator(tv, "isSomeKindK3", kind) === 1;
}

// Typed query/command declarations, parameterised access policy, raw-SQL
// denial policy, Option result handling and query report contracts.
//
// The goal is to make injection unrepresentable at the contract level:
// values reach a query ONLY through declared, typed, named parameters. A
// template carrying raw interpolation markers, stacked statements or
// undeclared placeholders is rejected, and raw SQL is denied by default —
// an exception exists only as an explicit, reviewed, expiring record.
export function optionSome(value) {
    return { kind: "some", value };
}
export function optionNone() {
    return { kind: "none" };
}
export function isSome(option) {
    return kindIsSome(option.kind);
}
export function unwrapOr(option, fallback) {
    return kindIsSome(option.kind) ? option.value : fallback;
}
function queryDiagnostic(code, severity, message, path) {
    return {
        code,
        severity,
        message,
        ...(path === undefined ? {} : { path }),
    };
}
function validateParameters(parameters, path) {
    const diagnostics = [];
    const seen = [];
    parameters.forEach((parameter, index) => {
        // An empty or non-identifier parameter name cannot be bound safely by
        // any driver, and empty names are how "anonymous" concatenation sneaks
        // back in — error, not warning.
        if (k3if(!isIdentifierName(parameter.name))) {
            diagnostics.push(queryDiagnostic("Galerina_DATA_QUERY_PARAMETER_NAME_INVALID", "error", "Query parameter name \"" + parameter.name + "\" must be a non-empty identifier.", path + "." + index + ".name"));
            return;
        }
        if (k3if(sameValueZeroIncludes(seen, parameter.name))) {
            diagnostics.push(queryDiagnostic("Galerina_DATA_QUERY_PARAMETER_DUPLICATE", "error", "Query parameter \"" + parameter.name + "\" is declared more than once.", path + "." + index + ".name"));
        }
        seen.push(parameter.name);
        if (k3if(vocabK3("isKnownParameterTypeK3", parameter.type) !== 1)) {
            diagnostics.push(queryDiagnostic("Galerina_DATA_QUERY_PARAMETER_TYPE_UNKNOWN", "error", "Query parameter type \"" + String(parameter.type) + "\" is not a known type.", path + "." + index + ".type"));
        }
    });
    return diagnostics;
}
function templateIsBlank(template) {
    if (typeof template !== "string") return template.trim().length === 0;
    return isNonBlankWasmK3(template) !== 1;
}
function templateHasInterpolation(template) {
    if (typeof template !== "string") return template.includes("${");
    return containsInterpolationMarkerWasm(template);
}
function templateHasStackedStatement(template) {
    if (typeof template !== "string") {
        const semicolonIndex = template.indexOf(";");
        return semicolonIndex !== -1 && template.slice(semicolonIndex + 1).trim().length > 0;
    }
    return hasStackedStatementWasm(template);
}
// Legacy: for (const match of template.matchAll(PLACEHOLDER_PATTERN)). For non-string receivers
// (e.g. boxed String objects) the native matchAll lookup happens first, so a missing matchAll
// throws the legacy TypeError; the receiver is then stringified exactly as matchAll does.
function templatePlaceholders(template) {
    if (typeof template === "string") return scanPlaceholdersWasm(template);
    if (typeof template.matchAll !== "function") {
        template.matchAll();
    }
    return scanPlaceholdersWasm(String(template));
}
function validateTemplate(template, parameters, path) {
    const diagnostics = [];
    if (k3if(templateIsBlank(template))) {
        diagnostics.push(queryDiagnostic("Galerina_DATA_QUERY_TEMPLATE_REQUIRED", "error", "Query template must be non-empty.", path));
        return diagnostics;
    }
    // Raw interpolation markers mean values are spliced into the text instead
    // of bound as parameters — the exact thing this contract exists to forbid.
    if (k3if(templateHasInterpolation(template))) {
        diagnostics.push(queryDiagnostic("Galerina_DATA_QUERY_RAW_INTERPOLATION", "error", "Query template contains a raw interpolation marker (\"${\"); values must flow through declared parameters.", path));
    }
    // A ";" followed by more text is a stacked statement — the classic
    // injection escalation. One statement per declaration.
    if (k3if(templateHasStackedStatement(template))) {
        diagnostics.push(queryDiagnostic("Galerina_DATA_QUERY_STACKED_STATEMENTS", "error", "Query template contains multiple statements; one statement per declaration.", path));
    }
    const declared = parameters.map((parameter) => parameter.name);
    const used = [];
    for (const placeholder of templatePlaceholders(template)) {
        used.push(placeholder);
        if (k3if(!sameValueZeroIncludes(declared, placeholder))) {
            diagnostics.push(queryDiagnostic("Galerina_DATA_QUERY_PLACEHOLDER_UNDECLARED", "error", "Template placeholder \":" + placeholder + "\" has no declared parameter.", path));
        }
    }
    // A declared-but-unused parameter is not exploitable, but it usually means
    // the template and the declaration drifted apart — surface it.
    for (const parameter of parameters) {
        if (k3if(isIdentifierName(parameter.name) && !sameValueZeroIncludes(used, parameter.name))) {
            diagnostics.push(queryDiagnostic("Galerina_DATA_QUERY_PARAMETER_UNUSED", "warning", "Declared parameter \"" + parameter.name + "\" is not used by the template.", path));
        }
    }
    return diagnostics;
}
export function validateTypedQuery(query) {
    const diagnostics = [];
    if (k3if(typeof query.name !== "string" ? query.name.trim().length === 0 : isNonBlankWasmK3(query.name) !== 1)) {
        diagnostics.push(queryDiagnostic("Galerina_DATA_QUERY_NAME_REQUIRED", "error", "Typed query requires a name.", "name"));
    }
    if (k3if(typeof query.model !== "string" ? query.model.trim().length === 0 : isNonBlankWasmK3(query.model) !== 1)) {
        diagnostics.push(queryDiagnostic("Galerina_DATA_QUERY_MODEL_REQUIRED", "error", "Typed query requires a target model.", "model"));
    }
    if (k3if(typeof query.resultType !== "string" ? query.resultType.trim().length === 0 : isNonBlankWasmK3(query.resultType) !== 1)) {
        diagnostics.push(queryDiagnostic("Galerina_DATA_QUERY_RESULT_TYPE_REQUIRED", "error", "Typed query requires a result type.", "resultType"));
    }
    if (k3if(vocabK3("isKnownCardinalityK3", query.cardinality) !== 1)) {
        diagnostics.push(queryDiagnostic("Galerina_DATA_QUERY_CARDINALITY_UNKNOWN", "error", "Query cardinality \"" + String(query.cardinality) + "\" is not a known cardinality.", "cardinality"));
    }
    diagnostics.push(...validateParameters(query.parameters, "parameters"));
    diagnostics.push(...validateTemplate(query.template, query.parameters, "template"));
    return diagnostics;
}
export function validateTypedCommand(command) {
    const diagnostics = [];
    if (k3if(typeof command.name !== "string" ? command.name.trim().length === 0 : isNonBlankWasmK3(command.name) !== 1)) {
        diagnostics.push(queryDiagnostic("Galerina_DATA_QUERY_NAME_REQUIRED", "error", "Typed command requires a name.", "name"));
    }
    if (k3if(typeof command.model !== "string" ? command.model.trim().length === 0 : isNonBlankWasmK3(command.model) !== 1)) {
        diagnostics.push(queryDiagnostic("Galerina_DATA_QUERY_MODEL_REQUIRED", "error", "Typed command requires a target model.", "model"));
    }
    if (k3if(vocabK3("isKnownCommandEffectK3", command.effect) !== 1)) {
        diagnostics.push(queryDiagnostic("Galerina_DATA_QUERY_COMMAND_EFFECT_UNKNOWN", "error", "Command effect \"" + String(command.effect) + "\" is not a known effect.", "effect"));
    }
    diagnostics.push(...validateParameters(command.parameters, "parameters"));
    diagnostics.push(...validateTemplate(command.template, command.parameters, "template"));
    return diagnostics;
}
// Raw SQL denial is the resting state. A policy object whose rawSqlDenied is
// anything but literal true (possible from untyped callers) fails closed,
// and every exception must be reviewed, justified and expiring.
export function validateDatabaseAccessPolicy(policy) {
    const diagnostics = [];
    if (k3if(typeof policy.name !== "string" ? policy.name.trim().length === 0 : isNonBlankWasmK3(policy.name) !== 1)) {
        diagnostics.push(queryDiagnostic("Galerina_DATA_QUERY_POLICY_NAME_REQUIRED", "error", "Database access policy requires a name.", "name"));
    }
    if (k3if(cp.rawSqlDenialMissingK3(b(policy.rawSqlDenied === true)) === 1)) {
        diagnostics.push(queryDiagnostic("Galerina_DATA_QUERY_RAW_SQL_DENIAL_REQUIRED", "error", "Database access policy must deny raw SQL by default; the denial is not configurable.", "rawSqlDenied"));
    }
    policy.exceptions.forEach((exception, index) => {
        if (k3if(exceptionUnreviewed(exception))) {
            diagnostics.push(queryDiagnostic("Galerina_DATA_QUERY_EXCEPTION_UNREVIEWED", "error", "Raw SQL exception requires a query name, a reviewer and a justification.", "exceptions." + index));
        }
        if (k3if(cp.exceptionExpiryMissingK3(b(Number.isNaN(Date.parse(exception.expiresAt)))) === 1)) {
            diagnostics.push(queryDiagnostic("Galerina_DATA_QUERY_EXCEPTION_EXPIRY_REQUIRED", "error", "Raw SQL exception requires a parseable expiry timestamp; open-ended overrides are not allowed.", "exceptions." + index + ".expiresAt"));
        }
    });
    return diagnostics;
}
// Legacy short-circuit: exception.queryName.trim().length === 0 || reviewedBy.trim()... || justification.trim()...
// Later receivers are only read when earlier fields are non-blank.
function exceptionUnreviewed(exception) {
    const queryNameNonBlank = (typeof exception.queryName !== "string" ? (exception.queryName.trim().length === 0 ? -1 : 1) : isNonBlankWasmK3(exception.queryName));
    if (queryNameNonBlank !== 1) {
        return cp.exceptionUnreviewedK3(queryNameNonBlank, 1, 1) === 1;
    }
    const reviewedByNonBlank = (typeof exception.reviewedBy !== "string" ? (exception.reviewedBy.trim().length === 0 ? -1 : 1) : isNonBlankWasmK3(exception.reviewedBy));
    if (reviewedByNonBlank !== 1) {
        return cp.exceptionUnreviewedK3(queryNameNonBlank, reviewedByNonBlank, 1) === 1;
    }
    const justificationNonBlank = (typeof exception.justification !== "string" ? (exception.justification.trim().length === 0 ? -1 : 1) : isNonBlankWasmK3(exception.justification));
    return cp.exceptionUnreviewedK3(queryNameNonBlank, reviewedByNonBlank, justificationNonBlank) === 1;
}
export function createQueryReport(input) {
    const diagnostics = [];
    if (k3if(typeof input.flow !== "string" ? input.flow.trim().length === 0 : isNonBlankWasmK3(input.flow) !== 1)) {
        diagnostics.push(queryDiagnostic("Galerina_DATA_QUERY_FLOW_REQUIRED", "error", "Query report requires a flow name.", "flow"));
    }
    input.queries.forEach((query) => {
        diagnostics.push(...validateTypedQuery(query));
    });
    input.commands.forEach((command) => {
        diagnostics.push(...validateTypedCommand(command));
    });
    diagnostics.push(...validateDatabaseAccessPolicy(input.policy));
    // Active raw-SQL exceptions are legitimate but never invisible: each one
    // surfaces as a warning in every report that carries the policy.
    input.policy.exceptions.forEach((exception, index) => {
        diagnostics.push(queryDiagnostic("Galerina_DATA_QUERY_RAW_SQL_EXCEPTION_ACTIVE", "warning", "Raw SQL exception active for \"" + exception.queryName + "\" (expires " + exception.expiresAt + ").", "policy.exceptions." + index));
    });
    return {
        flow: input.flow,
        queries: input.queries.map((query) => query.name),
        commands: input.commands.map((command) => command.name),
        rawSqlExceptionCount: input.policy.exceptions.length,
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => isWarningSeverity(diagnostic.severity))
            .map((diagnostic) => diagnostic.message),
    };
}
