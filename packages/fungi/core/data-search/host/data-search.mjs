// data-search.mjs - Thin ESM host adapter for Galerina data-search (@galerina/data-search, Product Packages Wave, Batch 2).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// packages-ts/galerina-data-search. This adapter has 0 imports from packages-ts/.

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

const contractPolicy = loadWasm("data_search_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// Search document, indexing, query, ranking and report contracts.
//
// Typed boundaries for search providers — not a search engine. The zero-trust
// invariants: indexing is allowlist-based (a field not named in the allowlist
// never reaches the index), declared PII may never be allowlisted, and every
// query must carry a bounded limit so no provider is asked for an unbounded
// result set.
const KNOWN_FIELD_KINDS = new Set([
    "text",
    "keyword",
    "number",
    "boolean",
    "date",
]);
const KNOWN_FILTER_OPERATORS = new Set([
    "eq",
    "neq",
    "lt",
    "lte",
    "gt",
    "gte",
    "in",
    "prefix",
]);
const KNOWN_RANKING_STRATEGIES = new Set([
    "relevance",
    "recency",
    "field_boost",
]);
function searchDiagnostic(code, severity, message, path) {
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
function isNonNegativeSafeInteger(value) {
    return Number.isSafeInteger(value) && value >= 0;
}
export function validateSearchDocument(document, path = "document") {
    const diagnostics = [];
    if (k3if(document.id.trim().length === 0)) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_DOCUMENT_ID_REQUIRED", "error", "Search document requires an id.", `${path}.id`));
    }
    if (k3if(document.fields.length === 0)) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_FIELDS_REQUIRED", "error", "Search document requires at least one field.", `${path}.fields`));
    }
    else if (k3if(!document.fields.some((field) => field.searchable))) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_SEARCHABLE_FIELD_REQUIRED", "error", "Search document requires at least one searchable field.", `${path}.fields`));
    }
    const seen = new Set();
    document.fields.forEach((field, index) => {
        if (k3if(field.name.trim().length === 0)) {
            diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_FIELD_NAME_REQUIRED", "error", "Search document field requires a name.", `${path}.fields.${index}.name`));
            return;
        }
        if (k3if(seen.has(field.name))) {
            diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_FIELD_DUPLICATE", "error", `Search document field "${field.name}" is declared more than once.`, `${path}.fields.${index}.name`));
        }
        seen.add(field.name);
        if (k3if(!KNOWN_FIELD_KINDS.has(field.kind))) {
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
    if (k3if(policy.name.trim().length === 0)) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_POLICY_NAME_REQUIRED", "error", "Search index policy requires a name.", `${path}.name`));
    }
    if (k3if(policy.fieldAllowlist.length === 0)) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_ALLOWLIST_EMPTY", "warning", "Search index field allowlist is empty; the policy is valid but indexes nothing.", `${path}.fieldAllowlist`));
    }
    const pii = new Set(policy.piiFields);
    policy.fieldAllowlist.forEach((field, index) => {
        if (k3if(field.trim().length === 0)) {
            diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_FIELD_NAME_REQUIRED", "error", "Search allowlist field names must be non-empty.", `${path}.fieldAllowlist.${index}`));
            return;
        }
        if (k3if(pii.has(field))) {
            diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_PII_FIELD_INDEXED", "error", `Field "${field}" is declared PII and may never be allowlisted for indexing.`, `${path}.fieldAllowlist.${index}`));
        }
    });
    return diagnostics;
}
export function validateSearchIndexInput(input) {
    const diagnostics = [];
    if (k3if(input.index.trim().length === 0)) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_INDEX_NAME_REQUIRED", "error", "Search index input requires an index name.", "index"));
    }
    diagnostics.push(...validateSearchDocument(input.document));
    diagnostics.push(...validateSearchIndexPolicy(input.policy));
    // Deny-by-default consequence made visible: if none of the document's
    // searchable fields survive the allowlist, indexing is a silent no-op —
    // report it instead of letting the caller believe the document is findable.
    const allowlist = new Set(input.policy.fieldAllowlist);
    const indexable = input.document.fields.some((field) => field.searchable && allowlist.has(field.name));
    if (k3if(input.document.fields.length > 0 && !indexable)) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_NO_INDEXABLE_FIELDS", "warning", "No searchable document field is in the policy allowlist; nothing will be indexed.", "document.fields"));
    }
    return diagnostics;
}
export function validateSearchQuery(query) {
    const diagnostics = [];
    if (k3if(query.index.trim().length === 0)) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_INDEX_NAME_REQUIRED", "error", "Search query requires an index name.", "index"));
    }
    if (k3if(!isPositiveSafeInteger(query.limit))) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_QUERY_LIMIT_REQUIRED", "error", "Search query requires a positive integer limit; unbounded result sets are unsafe.", "limit"));
    }
    if (k3if(query.offset !== undefined && !isNonNegativeSafeInteger(query.offset))) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_QUERY_OFFSET_INVALID", "error", "Search query offset, when set, must be a non-negative integer.", "offset"));
    }
    query.filters.forEach((filter, index) => {
        if (k3if(filter.field.trim().length === 0)) {
            diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_FILTER_FIELD_REQUIRED", "error", "Search filter requires a field name.", `filters.${index}.field`));
        }
        if (k3if(!KNOWN_FILTER_OPERATORS.has(filter.operator))) {
            diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_FILTER_OPERATOR_UNKNOWN", "error", `Search filter operator "${String(filter.operator)}" is not a known operator.`, `filters.${index}.operator`));
        }
    });
    return diagnostics;
}
export function validateSearchRanking(ranking) {
    const diagnostics = [];
    if (k3if(!KNOWN_RANKING_STRATEGIES.has(ranking.strategy))) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_RANKING_STRATEGY_UNKNOWN", "error", `Search ranking strategy "${String(ranking.strategy)}" is not a known strategy.`, "strategy"));
    }
    if (k3if(ranking.strategy === "field_boost")) {
        const boosts = ranking.boosts ?? [];
        if (k3if(boosts.length === 0)) {
            diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_BOOSTS_REQUIRED", "error", "field_boost ranking requires at least one field boost.", "boosts"));
        }
        boosts.forEach((boost, index) => {
            if (k3if(boost.field.trim().length === 0 || !(boost.factor > 0) || !Number.isFinite(boost.factor))) {
                diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_BOOST_INVALID", "error", "Field boosts require a field name and a positive finite factor.", `boosts.${index}`));
            }
        });
    }
    return diagnostics;
}
export function createSearchIndexReport(input) {
    const diagnostics = [];
    if (k3if(input.index.trim().length === 0)) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_INDEX_NAME_REQUIRED", "error", "Search index report requires an index name.", "index"));
    }
    diagnostics.push(...validateSearchIndexPolicy(input.policy));
    if (k3if(!isNonNegativeSafeInteger(input.documentCount))) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_COUNT_INVALID", "error", "Search index documentCount must be a non-negative integer.", "documentCount"));
    }
    if (k3if(!isNonNegativeSafeInteger(input.skippedFieldCount))) {
        diagnostics.push(searchDiagnostic("Galerina_DATA_SEARCH_COUNT_INVALID", "error", "Search index skippedFieldCount must be a non-negative integer.", "skippedFieldCount"));
    }
    return {
        index: input.index,
        policy: input.policy.name,
        documentCount: input.documentCount,
        skippedFieldCount: input.skippedFieldCount,
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => diagnostic.severity === "warning")
            .map((diagnostic) => diagnostic.message),
    };
}
