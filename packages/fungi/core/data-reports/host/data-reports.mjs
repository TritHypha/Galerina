// data-reports.mjs - Thin ESM host adapter for Galerina data-reports (@galerina/data-reports, Product Packages Wave, Batch 2).
//
// The known data report kind, report status, and diagnostic severity vocabularies, status and
// severity literal comparisons, blank-after-trim checks (full ECMAScript trim set), unparseable
// generatedAt decisions, non-negative safe-integer count bounds, the status/evidence invariants,
// and status derivation live in zero-import .fungi WASM modules under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by a WASM K3 policy
// (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken, fail closed). Public API shapes,
// diagnostics, and edge-case semantics match archive-ts-packages/galerina-data-reports.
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

// Strict equality with a string literal never matches non-strings; strings are compared in WASM.
function literalK3(fnName, value) {
  if (typeof value !== "string") return -1;
  return callByteValidator(tv, fnName, value);
}

// Blank-after-trim decisions are evaluated inline at each call site: non-strings run the native
// "<expr>.trim()" on the original expression so hostile-input TypeError messages keep the legacy receiver text.

// Shared data-processing report shape and status vocabulary.
//
// Owning data packages produce the facts; this package defines the envelope
// they travel in. The core invariant: STATUS IS ARITHMETIC, NOT ASSERTION.
// A report claiming "success" while carrying error diagnostics is rejected,
// and the builder derives status from the diagnostics instead of accepting a
// caller's claim in the first place.
export const KNOWN_DATA_REPORT_KINDS = [
    "app.data-processing-report.json",
    "app.html-processing-report.json",
    "app.search-index-report.json",
    "app.archive-report.json",
    "app.archive-integrity-report.json",
    "app.json-archive-report.json",
    "app.database-archive-report.json",
    "app.pipeline-report.json",
];
function reportDiagnostic(code, severity, message, path) {
    return {
        code,
        severity,
        message,
        ...(path === undefined ? {} : { path }),
    };
}
// Status derivation shared by the whole family: any error means "failed",
// warnings alone mean "partial", a clean run is "success". Using this helper
// makes a dishonest status impossible to construct.
export function deriveDataReportStatus(diagnostics) {
    const hasError = diagnostics.some((diagnostic) => literalK3("isErrorSeverityK3", diagnostic.severity) === 1);
    if (hasError) {
        // Legacy short-circuit: the warning scan is skipped once an error is found.
        if (cp.deriveStatusCode(1, 0) === 3) {
            return "failed";
        }
    }
    const hasWarning = diagnostics.some((diagnostic) => literalK3("isWarningSeverityK3", diagnostic.severity) === 1);
    const code = cp.deriveStatusCode(b(hasError), b(hasWarning));
    if (code === 3) {
        return "failed";
    }
    if (code === 2) {
        return "partial";
    }
    return "success";
}
export function validateDataReportEnvelope(envelope) {
    const diagnostics = [];
    if (k3if(cp.vocabularyUnknownK3(vocabK3("isKnownDataReportKindK3", envelope.kind)) === 1)) {
        diagnostics.push(reportDiagnostic("Galerina_DATA_REPORTS_KIND_UNKNOWN", "error", `Report kind "${String(envelope.kind)}" is not a known data report kind.`, "kind"));
    }
    if (k3if(cp.requiredTextBlankK3(typeof envelope.producer !== "string" ? (envelope.producer.trim().length === 0 ? -1 : 1) : isNonBlankWasmK3(envelope.producer)) === 1)) {
        diagnostics.push(reportDiagnostic("Galerina_DATA_REPORTS_PRODUCER_REQUIRED", "error", "Report envelope requires a producer package name.", "producer"));
    }
    if (k3if(cp.timestampInvalidK3(b(Number.isNaN(Date.parse(envelope.generatedAt)))) === 1)) {
        diagnostics.push(reportDiagnostic("Galerina_DATA_REPORTS_TIMESTAMP_INVALID", "error", "Report envelope generatedAt must be a parseable timestamp.", "generatedAt"));
    }
    if (k3if(cp.vocabularyUnknownK3(vocabK3("isKnownDataReportStatusK3", envelope.status)) === 1)) {
        diagnostics.push(reportDiagnostic("Galerina_DATA_REPORTS_STATUS_UNKNOWN", "error", `Report status "${String(envelope.status)}" is not in the shared vocabulary.`, "status"));
    }
    let carriesError = false;
    envelope.diagnostics.forEach((carried, index) => {
        if (k3if(cp.requiredTextBlankK3(typeof carried.code !== "string" ? (carried.code.trim().length === 0 ? -1 : 1) : isNonBlankWasmK3(carried.code)) === 1)) {
            diagnostics.push(reportDiagnostic("Galerina_DATA_REPORTS_DIAGNOSTIC_CODE_REQUIRED", "error", "Carried diagnostics require a non-empty code.", `diagnostics.${index}.code`));
        }
        if (k3if(cp.vocabularyUnknownK3(vocabK3("isKnownDiagnosticSeverityK3", carried.severity)) === 1)) {
            diagnostics.push(reportDiagnostic("Galerina_DATA_REPORTS_SEVERITY_UNKNOWN", "error", `Carried diagnostic severity "${String(carried.severity)}" is not warning or error.`, `diagnostics.${index}.severity`));
        }
        if (k3if(literalK3("isErrorSeverityK3", carried.severity) === 1)) {
            carriesError = true;
        }
    });
    // The family invariant: a report may not claim success past its own
    // evidence. Error diagnostics + "success" is a contradiction, an error.
    if (k3if(cp.statusContradictionK3(literalK3("isSuccessStatusK3", envelope.status), b(carriesError)) === 1)) {
        diagnostics.push(reportDiagnostic("Galerina_DATA_REPORTS_STATUS_CONTRADICTION", "error", "Report claims success while carrying error diagnostics.", "status"));
    }
    // The inverse gap is surfaced too: a "failed" report that explains nothing
    // is unauditable, though not itself dishonest — warning, not error.
    if (k3if(cp.failureUnexplainedK3(literalK3("isFailedStatusK3", envelope.status), b(carriesError)) === 1)) {
        diagnostics.push(reportDiagnostic("Galerina_DATA_REPORTS_FAILURE_UNEXPLAINED", "warning", "Report claims failure but carries no error diagnostics explaining it.", "status"));
    }
    for (const [name, value] of Object.entries(envelope.counts)) {
        if (k3if(cp.countInvalidK3(b(isSafeI64(value)), toI64(value)) === 1)) {
            diagnostics.push(reportDiagnostic("Galerina_DATA_REPORTS_COUNT_INVALID", "error", `Report count "${name}" must be a non-negative integer.`, `counts.${name}`));
        }
    }
    return diagnostics;
}
// Envelope builder: status is derived from the carried diagnostics, never
// accepted from the caller. generatedAt defaults to now.
export function createDataReportEnvelope(input) {
    const diagnostics = input.diagnostics ?? [];
    return {
        kind: input.kind,
        producer: input.producer,
        generatedAt: input.generatedAt ?? new Date().toISOString(),
        status: deriveDataReportStatus(diagnostics),
        diagnostics,
        counts: input.counts ?? {},
    };
}
