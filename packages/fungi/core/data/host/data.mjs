// data.mjs - Thin ESM host adapter for Galerina data (@galerina/data, Product Packages Wave, Batch 2).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// packages-ts/galerina-data. This adapter has 0 imports from packages-ts/.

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

const contractPolicy = loadWasm("data_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// Umbrella contracts for the Galerina data-processing family.
//
// This package owns the vocabulary the family shares — the coordinated
// package list, security boundary names, memory limit shape, archive
// integrity references and the family-wide report index — and enforces the
// umbrella-level invariants itself: every declared boundary fails closed,
// every report entry's status must agree with its error count, and the
// family report index makes coverage gaps (a package that reported nothing)
// visible instead of implying an all-green family. It implements no engine
// of any kind.
export const DATA_FAMILY_PACKAGES = [
    "@galerina/data-html",
    "@galerina/data-search",
    "@galerina/data-archive",
    "@galerina/data-json",
    "@galerina/data-database",
    "@galerina/data-pipeline",
    "@galerina/data-reports",
];
const FAMILY_PACKAGES = new Set(DATA_FAMILY_PACKAGES);
const KNOWN_BOUNDARIES = new Set([
    "parse",
    "sanitize",
    "index",
    "archive",
    "database",
    "pipeline",
]);
const KNOWN_STATUSES = new Set(["success", "partial", "failed"]);
const KNOWN_CHECKSUM_ALGORITHMS = new Set([
    "sha256",
    "sha384",
    "sha512",
    "blake3",
]);
const REPORT_KIND_PATTERN = /^app\.[a-z0-9-]+\.json$/;
function dataDiagnostic(code, severity, message, path) {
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
export function validateDataMemoryLimits(limits, path = "limits") {
    const diagnostics = [];
    if (k3if(!isPositiveSafeInteger(limits.maxDocumentBytes))) {
        diagnostics.push(dataDiagnostic("Galerina_DATA_MEMORY_LIMIT_REQUIRED", "error", "Data memory limits require a positive integer maxDocumentBytes.", `${path}.maxDocumentBytes`));
    }
    if (k3if(!isPositiveSafeInteger(limits.maxBufferBytes))) {
        diagnostics.push(dataDiagnostic("Galerina_DATA_MEMORY_LIMIT_REQUIRED", "error", "Data memory limits require a positive integer maxBufferBytes.", `${path}.maxBufferBytes`));
    }
    if (k3if(!isPositiveSafeInteger(limits.maxConcurrentStreams))) {
        diagnostics.push(dataDiagnostic("Galerina_DATA_STREAM_LIMIT_REQUIRED", "error", "Data memory limits require a positive integer maxConcurrentStreams.", `${path}.maxConcurrentStreams`));
    }
    return diagnostics;
}
export function validateDataBoundaryDeclaration(declaration, path = "boundary") {
    const diagnostics = [];
    if (k3if(!KNOWN_BOUNDARIES.has(declaration.boundary))) {
        diagnostics.push(dataDiagnostic("Galerina_DATA_BOUNDARY_UNKNOWN", "error", `Security boundary "${String(declaration.boundary)}" is not a known family boundary.`, `${path}.boundary`));
    }
    // A boundary owned outside the family is not coordinated by this umbrella
    // and cannot be vouched for here.
    if (k3if(!FAMILY_PACKAGES.has(declaration.ownerPackage))) {
        diagnostics.push(dataDiagnostic("Galerina_DATA_OWNER_UNKNOWN", "error", `Boundary owner "${String(declaration.ownerPackage)}" is not a coordinated family package.`, `${path}.ownerPackage`));
    }
    if (k3if(declaration.failClosed !== true)) {
        diagnostics.push(dataDiagnostic("Galerina_DATA_FAIL_CLOSED_REQUIRED", "error", "Family security boundaries must fail closed; this is not configurable.", `${path}.failClosed`));
    }
    return diagnostics;
}
export function validateArchiveIntegrityRef(ref, path = "archiveRef") {
    const diagnostics = [];
    if (k3if(ref.archive.trim().length === 0)) {
        diagnostics.push(dataDiagnostic("Galerina_DATA_ARCHIVE_NAME_REQUIRED", "error", "Archive integrity reference requires an archive name.", `${path}.archive`));
    }
    if (k3if(!KNOWN_CHECKSUM_ALGORITHMS.has(ref.checksumAlgorithm))) {
        diagnostics.push(dataDiagnostic("Galerina_DATA_CHECKSUM_ALGORITHM_UNKNOWN", "error", `Checksum algorithm "${String(ref.checksumAlgorithm)}" is not in the known set.`, `${path}.checksumAlgorithm`));
    }
    if (k3if(ref.reportKind !== "app.archive-integrity-report.json")) {
        diagnostics.push(dataDiagnostic("Galerina_DATA_ARCHIVE_REPORT_KIND_INVALID", "error", "Archive integrity references must point at app.archive-integrity-report.json.", `${path}.reportKind`));
    }
    return diagnostics;
}
export function validateDataFamilyReportEntry(entry, path = "entry") {
    const diagnostics = [];
    if (k3if(!REPORT_KIND_PATTERN.test(entry.kind))) {
        diagnostics.push(dataDiagnostic("Galerina_DATA_REPORT_KIND_INVALID", "error", `Report kind "${entry.kind}" must match app.<name>.json.`, `${path}.kind`));
    }
    if (k3if(entry.producer.trim().length === 0)) {
        diagnostics.push(dataDiagnostic("Galerina_DATA_PRODUCER_REQUIRED", "error", "Report entry requires a producer package name.", `${path}.producer`));
    }
    else if (k3if(!FAMILY_PACKAGES.has(entry.producer))) {
        // A report from outside the coordinated family is not fatal, but the
        // index must not silently launder it into the family picture.
        diagnostics.push(dataDiagnostic("Galerina_DATA_PRODUCER_UNKNOWN", "warning", `Report producer "${entry.producer}" is not a coordinated family package.`, `${path}.producer`));
    }
    if (k3if(!KNOWN_STATUSES.has(entry.status))) {
        diagnostics.push(dataDiagnostic("Galerina_DATA_REPORT_STATUS_UNKNOWN", "error", `Report status "${String(entry.status)}" is not in the shared vocabulary.`, `${path}.status`));
    }
    for (const [name, value] of [
        ["errorCount", entry.errorCount],
        ["warningCount", entry.warningCount],
    ]) {
        if (k3if(!isNonNegativeSafeInteger(value))) {
            diagnostics.push(dataDiagnostic("Galerina_DATA_REPORT_COUNT_INVALID", "error", `Report entry ${name} must be a non-negative integer.`, `${path}.${name}`));
        }
    }
    // The family invariant, enforced at the umbrella too: success may not
    // coexist with errors.
    if (k3if(entry.status === "success" && isNonNegativeSafeInteger(entry.errorCount) && entry.errorCount > 0)) {
        diagnostics.push(dataDiagnostic("Galerina_DATA_STATUS_CONTRADICTION", "error", `Report entry from "${entry.producer}" claims success while carrying ${entry.errorCount} errors.`, `${path}.status`));
    }
    if (k3if(entry.status === "failed" && entry.errorCount === 0)) {
        diagnostics.push(dataDiagnostic("Galerina_DATA_FAILURE_UNEXPLAINED", "warning", `Report entry from "${entry.producer}" claims failure but carries no errors.`, `${path}.status`));
    }
    return diagnostics;
}
// Family-wide report aggregator. Overall status is derived: any invalid or
// failed entry fails the family; partial entries or coverage gaps cap the
// family at "partial"; only a full, clean sweep is "success".
export function createDataFamilyReportIndex(input) {
    const diagnostics = [];
    const generatedAt = input.generatedAt ?? new Date().toISOString();
    if (k3if(Number.isNaN(Date.parse(generatedAt)))) {
        diagnostics.push(dataDiagnostic("Galerina_DATA_TIMESTAMP_INVALID", "error", "Family report index generatedAt must be a parseable timestamp.", "generatedAt"));
    }
    const seen = new Set();
    input.entries.forEach((entry, index) => {
        diagnostics.push(...validateDataFamilyReportEntry(entry, `entries.${index}`));
        const key = `${entry.producer}::${entry.kind}`;
        if (k3if(seen.has(key))) {
            diagnostics.push(dataDiagnostic("Galerina_DATA_REPORT_DUPLICATE", "error", `Duplicate report entry for ${entry.kind} from ${entry.producer}.`, `entries.${index}`));
        }
        seen.add(key);
    });
    // Coverage: a family package that reported nothing is a gap the index
    // must show, or "everything green" quietly means "everything we heard
    // from was green".
    const producers = new Set(input.entries.map((entry) => entry.producer));
    const missingProducers = DATA_FAMILY_PACKAGES.filter((name) => !producers.has(name));
    for (const missing of missingProducers) {
        diagnostics.push(dataDiagnostic("Galerina_DATA_REPORT_COVERAGE_GAP", "warning", `Family package "${missing}" produced no report entry.`, "entries"));
    }
    const hasErrorDiagnostics = diagnostics.some((diagnostic) => diagnostic.severity === "error");
    const anyFailed = input.entries.some((entry) => entry.status === "failed");
    const anyPartial = input.entries.some((entry) => entry.status === "partial");
    let overallStatus;
    if (k3if(hasErrorDiagnostics || anyFailed)) {
        overallStatus = "failed";
    }
    else if (k3if(anyPartial || missingProducers.length > 0)) {
        overallStatus = "partial";
    }
    else {
        overallStatus = "success";
    }
    return {
        generatedAt,
        overallStatus,
        entries: input.entries,
        missingProducers,
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => diagnostic.severity === "warning")
            .map((diagnostic) => diagnostic.message),
    };
}
