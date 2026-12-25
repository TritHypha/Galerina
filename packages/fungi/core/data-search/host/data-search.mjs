// data-search.mjs - Thin ESM host adapter for Galerina data-search (@galerina/data-search, Product Packages Wave, Batch 2).
//
// The search field kind vocabulary (text, keyword, number, boolean, date), the filter operator
// vocabulary (eq, neq, lt, lte, gt, gte, in, prefix), the ranking strategy vocabulary
// (relevance, recency, field_boost), the "field_boost" strategy and warning-severity literal
// comparisons, blank-after-trim checks (full ECMAScript trim set), empty/non-empty collection
// lengths, the searchable-field requirement, duplicate field names, declared-PII allowlisting,
// the no-indexable-fields warning, positive safe-integer query limits, optional non-negative
// safe-integer offsets, missing boosts, invalid field boosts (legacy short-circuit order over
// host-observed factor flags), and non-negative safe-integer report counts live in zero-import
// .fungi WASM modules under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by a WASM K3 policy
// (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken, fail closed). Public API shapes,
// diagnostics, and edge-case semantics match archive-ts-packages/galerina-data-search.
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

// Strict-equality literal check (ranking.strategy === "field_boost"): non-strings are never equal.
function literalK3(fnName, value) {
  if (typeof value !== "string") return -1;
  return callByteValidator(tv, fnName, value);
}

// Blank-after-trim verdict for one receiver. Non-strings run the native "<expr>.trim()" on the
// original expression (passed as a thunk) so hostile-input TypeError messages keep the legacy receiver text.
function nonBlankK3(value, nativeTrim) {
  if (typeof value !== "string") return nativeTrim().length === 0 ? -1 : 1;
  return isNonBlankWasmK3(value);
}

function blankRequired(value, nativeTrim) {
  return cp.requiredTextBlankK3(nonBlankK3(value, nativeTrim)) === 1;
}

// SameValueZero membership, matching Set.prototype.has (NaN equals NaN, +0 equals -0).
// Used for seen-name, PII and allowlist bookkeeping only; this is not a vocabulary table.
function sameValueZeroIncludes(list, value) {
  for (const item of list) {
    if (item === value) return true;
    if (item !== item && value !== value) return true;
  }
  return false;
}

// Snapshot an iterable with the legacy Set-constructor semantics:
// null and undefined yield an empty collection; other non-iterables throw the same TypeError text.
function iterableDescription(value) {
  if (value === null) return "null";
  if (value === undefined) return "undefined";
  const t = typeof value;
  if (t === "symbol" || t === "bigint") return t;
  if (t === "object" || t === "function") return t;
  if (t === "string") return "string " + JSON.stringify(value.length > 20 ? value.slice(0, 20) + "..." : value);
  return t + " " + String(value);
}

function setSnapshot(iterable) {
  if (iterable === undefined || iterable === null) return [];
  const iterator = iterable[Symbol.iterator];
  if (typeof iterator !== "function") {
    throw new TypeError(iterableDescription(iterable) + " is not iterable (cannot read property Symbol(Symbol.iterator))");
  }
  const out = [];
  for (const item of iterable) out.push(item);
  return out;
}

// Legacy "length === 0" is an exact JS comparison, so the host observes it and passes the flag.
function lengthIsZero(length) {
  return cp.isZeroLengthK3(1, length === 0 ? 0n : 1n) === 1;
}

// Legacy "length > 0" (e.g. "2" > 0 is true): observed on the host, returned as a K3 verdict (+1 / -1).
function lengthPositiveK3(length) {
  return cp.isPositiveLengthK3(1, length > 0 ? 1n : 0n);
}

// Search document, indexing, query, ranking and report contracts.
//
// Typed boundaries for search providers — not a search engine. The zero-trust
// invariants: indexing is allowlist-based (a field not named in the allowlist
// never reaches the index), declared PII may never be allowlisted, and every
// query must carry a bounded limit so no provider is asked for an unbounded
// result set.
function searchDiagnostic(code, severity, message, path) {
    return {
        code,
        severity,
        message,
        ...(path === undefined ? {} : { path }),
    };
}
export function validateSearchDocument(document, path = "document") {
    const diagnostics = [];
    if (k3if(blankRequired(document.id, () => document.id.trim()))) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_DOCUMENT_ID_REQUIRED", "error", "Search document requires an id.", `${path}.id`));
    }
    if (k3if(lengthIsZero(document.fields.length))) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_FIELDS_REQUIRED", "error", "Search document requires at least one field.", `${path}.fields`));
    }
    else if (k3if(cp.noSearchableFieldK3(b(document.fields.some((field) => field.searchable))) === 1)) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_SEARCHABLE_FIELD_REQUIRED", "error", "Search document requires at least one searchable field.", `${path}.fields`));
    }
    const seen = [];
    document.fields.forEach((field, index) => {
        if (k3if(blankRequired(field.name, () => field.name.trim()))) {
            diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_FIELD_NAME_REQUIRED", "error", "Search document field requires a name.", `${path}.fields.${index}.name`));
            return;
        }
        if (k3if(cp.duplicateFieldNameK3(b(sameValueZeroIncludes(seen, field.name))) === 1)) {
            diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_FIELD_DUPLICATE", "error", `Search document field "${field.name}" is declared more than once.`, `${path}.fields.${index}.name`));
        }
        seen.push(field.name);
        if (k3if(cp.vocabularyUnknownK3(vocabK3("isKnownSearchFieldKindK3", field.kind)) === 1)) {
            diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_FIELD_KIND_UNKNOWN", "error", `Search field kind "${String(field.kind)}" is not a known kind.`, `${path}.fields.${index}.kind`));
        }
    });
    return diagnostics;
}
// PII-safe indexing: the allowlist is the only path into the index, and a
// declared PII field inside it is a contradiction resolved fail-closed as an
// error. An empty allowlist is valid but indexes nothing, so it warns.
export function validateSearchIndexPolicy(policy, path = "policy") {
    const diagnostics = [];
    if (k3if(blankRequired(policy.name, () => policy.name.trim()))) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_POLICY_NAME_REQUIRED", "error", "Search index policy requires a name.", `${path}.name`));
    }
    if (k3if(lengthIsZero(policy.fieldAllowlist.length))) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_ALLOWLIST_EMPTY", "warning", "Search index field allowlist is empty; the policy is valid but indexes nothing.", `${path}.fieldAllowlist`));
    }
    const pii = setSnapshot(policy.piiFields);
    policy.fieldAllowlist.forEach((field, index) => {
        if (k3if(blankRequired(field, () => field.trim()))) {
            diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_FIELD_NAME_REQUIRED", "error", "Search allowlist field names must be non-empty.", `${path}.fieldAllowlist.${index}`));
            return;
        }
        if (k3if(cp.piiFieldIndexedK3(b(sameValueZeroIncludes(pii, field))) === 1)) {
            diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_PII_FIELD_INDEXED", "error", `Field "${field}" is declared PII and may never be allowlisted for indexing.`, `${path}.fieldAllowlist.${index}`));
        }
    });
    return diagnostics;
}
export function validateSearchIndexInput(input) {
    const diagnostics = [];
    if (k3if(blankRequired(input.index, () => input.index.trim()))) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_INDEX_NAME_REQUIRED", "error", "Search index input requires an index name.", "index"));
    }
    diagnostics.push(...validateSearchDocument(input.document));
    diagnostics.push(...validateSearchIndexPolicy(input.policy));
    // Deny-by-default consequence made visible: if none of the document's
    // searchable fields survive the allowlist, indexing is a silent no-op —
    // report it instead of letting the caller believe the document is findable.
    const allowlist = setSnapshot(input.policy.fieldAllowlist);
    const indexable = input.document.fields.some((field) => field.searchable && sameValueZeroIncludes(allowlist, field.name));
    if (k3if(cp.noIndexableFieldsK3(lengthPositiveK3(input.document.fields.length), b(indexable)) === 1)) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_NO_INDEXABLE_FIELDS", "warning", "No searchable document field is in the policy allowlist; nothing will be indexed.", "document.fields"));
    }
    return diagnostics;
}
export function validateSearchQuery(query) {
    const diagnostics = [];
    if (k3if(blankRequired(query.index, () => query.index.trim()))) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_INDEX_NAME_REQUIRED", "error", "Search query requires an index name.", "index"));
    }
    if (k3if(cp.queryLimitInvalidK3(b(isSafeI64(query.limit)), toI64(query.limit)) === 1)) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_QUERY_LIMIT_REQUIRED", "error", "Search query requires a positive integer limit; unbounded result sets are unsafe.", "limit"));
    }
    const offsetDefined = query.offset !== undefined;
    const offsetSafe = offsetDefined && isSafeI64(query.offset);
    if (k3if(cp.queryOffsetInvalidK3(b(offsetDefined), b(offsetSafe), offsetSafe ? toI64(query.offset) : 0n) === 1)) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_QUERY_OFFSET_INVALID", "error", "Search query offset, when set, must be a non-negative integer.", "offset"));
    }
    query.filters.forEach((filter, index) => {
        if (k3if(blankRequired(filter.field, () => filter.field.trim()))) {
            diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_FILTER_FIELD_REQUIRED", "error", "Search filter requires a field name.", `filters.${index}.field`));
        }
        if (k3if(cp.vocabularyUnknownK3(vocabK3("isKnownSearchFilterOperatorK3", filter.operator)) === 1)) {
            diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_FILTER_OPERATOR_UNKNOWN", "error", `Search filter operator "${String(filter.operator)}" is not a known operator.`, `filters.${index}.operator`));
        }
    });
    return diagnostics;
}
export function validateSearchRanking(ranking) {
    const diagnostics = [];
    if (k3if(cp.vocabularyUnknownK3(vocabK3("isKnownSearchRankingStrategyK3", ranking.strategy)) === 1)) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_RANKING_STRATEGY_UNKNOWN", "error", `Search ranking strategy "${String(ranking.strategy)}" is not a known strategy.`, "strategy"));
    }
    if (k3if(cp.fieldBoostStrategyK3(literalK3("isFieldBoostStrategyK3", ranking.strategy)) === 1)) {
        const boosts = ranking.boosts ?? [];
        if (k3if(lengthIsZero(boosts.length))) {
            diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_BOOSTS_REQUIRED", "error", "field_boost ranking requires at least one field boost.", "boosts"));
        }
        boosts.forEach((boost, index) => {
            const fieldNonBlank = nonBlankK3(boost.field, () => boost.field.trim());
            // Legacy short-circuit: boost.factor is only read when the field name is non-blank,
            // and Number.isFinite only when the factor is > 0. Raw floats never enter WASM.
            const factorPositive = fieldNonBlank === 1 ? b(boost.factor > 0) : 0;
            const factorFinite = factorPositive === 1 ? b(Number.isFinite(boost.factor)) : 0;
            if (k3if(cp.boostInvalidK3(fieldNonBlank, factorPositive, factorFinite) === 1)) {
                diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_BOOST_INVALID", "error", "Field boosts require a field name and a positive finite factor.", `boosts.${index}`));
            }
        });
    }
    return diagnostics;
}
export function createSearchIndexReport(input) {
    const diagnostics = [];
    if (k3if(blankRequired(input.index, () => input.index.trim()))) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_INDEX_NAME_REQUIRED", "error", "Search index report requires an index name.", "index"));
    }
    diagnostics.push(...validateSearchIndexPolicy(input.policy));
    if (k3if(cp.countInvalidK3(b(isSafeI64(input.documentCount)), toI64(input.documentCount)) === 1)) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_COUNT_INVALID", "error", "Search index documentCount must be a non-negative integer.", "documentCount"));
    }
    if (k3if(cp.countInvalidK3(b(isSafeI64(input.skippedFieldCount)), toI64(input.skippedFieldCount)) === 1)) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_COUNT_INVALID", "error", "Search index skippedFieldCount must be a non-negative integer.", "skippedFieldCount"));
    }
    return {
        index: input.index,
        policy: input.policy.name,
        documentCount: input.documentCount,
        skippedFieldCount: input.skippedFieldCount,
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => vocabK3("isWarningSeverityK3", diagnostic.severity) === 1)
            .map((diagnostic) => diagnostic.message),
    };
}
