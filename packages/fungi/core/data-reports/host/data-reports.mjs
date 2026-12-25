// data-reports.mjs - Thin ESM host adapter for Galerina data-reports (@galerina/data-reports, Product Packages Wave, Batch 2).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// packages-ts/galerina-data-reports. This adapter has 0 imports from packages-ts/.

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

const contractPolicy = loadWasm("data_reports_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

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
const KNOWN_KINDS = new Set(KNOWN_DATA_REPORT_KINDS);
const KNOWN_STATUSES = new Set(["success", "partial", "failed"]);
const KNOWN_SEVERITIES = new Set(["warning", "error"]);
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
    if (k3if(diagnostics.some((diagnostic) => diagnostic.severity === "error"))) {
        return "failed";
    }
    if (k3if(diagnostics.some((diagnostic) => diagnostic.severity === "warning"))) {
        return "partial";
    }
    return "success";
}
export function validateDataReportEnvelope(envelope) {
    const diagnostics = [];
    if (k3if(!KNOWN_KINDS.has(envelope.kind))) {
        diagnostics.push(reportDiagnostic("Galerina_DATA_REPORTS_KIND_UNKNOWN", "error", `Report kind "${String(envelope.kind)}" is not a known data report kind.`, "kind"));
    }
    if (k3if(envelope.producer.trim().length === 0)) {
        diagnostics.push(reportDiagnostic("Galerina_DATA_REPORTS_PRODUCER_REQUIRED", "error", "Report envelope requires a producer package name.", "producer"));
    }
    if (k3if(Number.isNaN(Date.parse(envelope.generatedAt)))) {
        diagnostics.push(reportDiagnostic("Galerina_DATA_REPORTS_TIMESTAMP_INVALID", "error", "Report envelope generatedAt must be a parseable timestamp.", "generatedAt"));
    }
    if (k3if(!KNOWN_STATUSES.has(envelope.status))) {
        diagnostics.push(reportDiagnostic("Galerina_DATA_REPORTS_STATUS_UNKNOWN", "error", `Report status "${String(envelope.status)}" is not in the shared vocabulary.`, "status"));
    }
    let carriesError = false;
    envelope.diagnostics.forEach((carried, index) => {
        if (k3if(carried.code.trim().length === 0)) {
            diagnostics.push(reportDiagnostic("Galerina_DATA_REPORTS_DIAGNOSTIC_CODE_REQUIRED", "error", "Carried diagnostics require a non-empty code.", `diagnostics.${index}.code`));
        }
        if (k3if(!KNOWN_SEVERITIES.has(carried.severity))) {
            diagnostics.push(reportDiagnostic("Galerina_DATA_REPORTS_SEVERITY_UNKNOWN", "error", `Carried diagnostic severity "${String(carried.severity)}" is not warning or error.`, `diagnostics.${index}.severity`));
        }
        if (k3if(carried.severity === "error")) {
            carriesError = true;
        }
    });
    // The family invariant: a report may not claim success past its own
    // evidence. Error diagnostics + "success" is a contradiction, an error.
    if (k3if(envelope.status === "success" && carriesError)) {
        diagnostics.push(reportDiagnostic("Galerina_DATA_REPORTS_STATUS_CONTRADICTION", "error", "Report claims success while carrying error diagnostics.", "status"));
    }
    // The inverse gap is surfaced too: a "failed" report that explains nothing
    // is unauditable, though not itself dishonest — warning, not error.
    if (k3if(envelope.status === "failed" && !carriesError)) {
        diagnostics.push(reportDiagnostic("Galerina_DATA_REPORTS_FAILURE_UNEXPLAINED", "warning", "Report claims failure but carries no error diagnostics explaining it.", "status"));
    }
    for (const [name, value] of Object.entries(envelope.counts)) {
        if (k3if(!Number.isSafeInteger(value) || value < 0)) {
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
