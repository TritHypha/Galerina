// data.mjs - Thin ESM host adapter for Galerina data (@galerina/data).
//
// Pure token/vocabulary validation, Int64 bounds, violation bitmasks, coverage-gap masks,
// and family overall-status derivation live in zero-import .fungi WASM modules under ../wasm/.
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

function k3if(condition) {
  return wasm.contractPolicy.conditionVerdictK3(b(condition)) === 1;
}

// Umbrella contracts for the Galerina data-processing family.
export const DATA_FAMILY_PACKAGES = [
  "@galerina/data-html",
  "@galerina/data-search",
  "@galerina/data-archive",
  "@galerina/data-json",
  "@galerina/data-database",
  "@galerina/data-pipeline",
  "@galerina/data-reports",
];

function dataDiagnostic(code, severity, message, path) {
  return {
    code,
    severity,
    message,
    ...(path === undefined ? {} : { path }),
  };
}

export function validateDataMemoryLimits(limits, path = "limits") {
  const diagnostics = [];
  const mask = wasm.contractPolicy.memoryLimitsViolationMask(
    b(isSafeI64(limits.maxDocumentBytes)),
    toI64(limits.maxDocumentBytes),
    b(isSafeI64(limits.maxBufferBytes)),
    toI64(limits.maxBufferBytes),
    b(isSafeI64(limits.maxConcurrentStreams)),
    toI64(limits.maxConcurrentStreams)
  );
  if (mask < 0 || (mask & 1) !== 0) {
    diagnostics.push(
      dataDiagnostic(
        "Galerina_DATA_MEMORY_LIMIT_REQUIRED",
        "error",
        "Data memory limits require a positive integer maxDocumentBytes.",
        `${path}.maxDocumentBytes`
      )
    );
  }
  if (mask < 0 || (mask & 2) !== 0) {
    diagnostics.push(
      dataDiagnostic(
        "Galerina_DATA_MEMORY_LIMIT_REQUIRED",
        "error",
        "Data memory limits require a positive integer maxBufferBytes.",
        `${path}.maxBufferBytes`
      )
    );
  }
  if (mask < 0 || (mask & 4) !== 0) {
    diagnostics.push(
      dataDiagnostic(
        "Galerina_DATA_STREAM_LIMIT_REQUIRED",
        "error",
        "Data memory limits require a positive integer maxConcurrentStreams.",
        `${path}.maxConcurrentStreams`
      )
    );
  }
  return diagnostics;
}

export function validateDataBoundaryDeclaration(declaration, path = "boundary") {
  const diagnostics = [];
  const knownBoundaryVerdict = callByteValidator(
    wasm.tokenValidators,
    "isKnownSecurityBoundaryK3",
    declaration.boundary
  );
  const knownOwnerVerdict = callByteValidator(
    wasm.tokenValidators,
    "isKnownFamilyPackageK3",
    declaration.ownerPackage
  );
  const mask = wasm.contractPolicy.boundaryViolationMask(
    knownBoundaryVerdict,
    knownOwnerVerdict,
    b(declaration.failClosed === true)
  );
  if (mask < 0 || (mask & 1) !== 0) {
    diagnostics.push(
      dataDiagnostic(
        "Galerina_DATA_BOUNDARY_UNKNOWN",
        "error",
        `Security boundary "${String(declaration.boundary)}" is not a known family boundary.`,
        `${path}.boundary`
      )
    );
  }
  if (mask < 0 || (mask & 2) !== 0) {
    diagnostics.push(
      dataDiagnostic(
        "Galerina_DATA_OWNER_UNKNOWN",
        "error",
        `Boundary owner "${String(declaration.ownerPackage)}" is not a coordinated family package.`,
        `${path}.ownerPackage`
      )
    );
  }
  if (mask < 0 || (mask & 4) !== 0) {
    diagnostics.push(
      dataDiagnostic(
        "Galerina_DATA_FAIL_CLOSED_REQUIRED",
        "error",
        "Family security boundaries must fail closed; this is not configurable.",
        `${path}.failClosed`
      )
    );
  }
  return diagnostics;
}

export function validateArchiveIntegrityRef(ref, path = "archiveRef") {
  const diagnostics = [];
  if (typeof ref.archive !== "string") {
    ref.archive.trim();
  }
  const archiveNonBlankVerdict = isNonBlankWasmK3(ref.archive);
  const checksumAlgVerdict = callByteValidator(
    wasm.tokenValidators,
    "isKnownChecksumAlgorithmK3",
    ref.checksumAlgorithm
  );
  const reportKindVerdict = callByteValidator(
    wasm.tokenValidators,
    "isArchiveIntegrityReportKindK3",
    ref.reportKind
  );
  const mask = wasm.contractPolicy.archiveIntegrityRefViolationMask(
    archiveNonBlankVerdict,
    checksumAlgVerdict,
    reportKindVerdict
  );
  if (mask < 0 || (mask & 1) !== 0) {
    diagnostics.push(
      dataDiagnostic(
        "Galerina_DATA_ARCHIVE_NAME_REQUIRED",
        "error",
        "Archive integrity reference requires an archive name.",
        `${path}.archive`
      )
    );
  }
  if (mask < 0 || (mask & 2) !== 0) {
    diagnostics.push(
      dataDiagnostic(
        "Galerina_DATA_CHECKSUM_ALGORITHM_UNKNOWN",
        "error",
        `Checksum algorithm "${String(ref.checksumAlgorithm)}" is not in the known set.`,
        `${path}.checksumAlgorithm`
      )
    );
  }
  if (mask < 0 || (mask & 4) !== 0) {
    diagnostics.push(
      dataDiagnostic(
        "Galerina_DATA_ARCHIVE_REPORT_KIND_INVALID",
        "error",
        "Archive integrity references must point at app.archive-integrity-report.json.",
        `${path}.reportKind`
      )
    );
  }
  return diagnostics;
}

export function validateDataFamilyReportEntry(entry, path = "entry") {
  const diagnostics = [];
  const kindVerdict = callByteValidator(
    wasm.tokenValidators,
    "isReportKindTokenK3",
    entry.kind
  );
  if (typeof entry.producer !== "string") {
    entry.producer.trim();
  }
  const producerNonBlankVerdict = isNonBlankWasmK3(entry.producer);
  const producerKnownVerdict = callByteValidator(
    wasm.tokenValidators,
    "isKnownFamilyPackageK3",
    entry.producer
  );
  const statusCode = callByteValidator(
    wasm.tokenValidators,
    "classifyReportStatusK3",
    entry.status
  );
  const mask = wasm.contractPolicy.reportEntryViolationMask(
    kindVerdict,
    producerNonBlankVerdict,
    producerKnownVerdict,
    statusCode,
    b(isSafeI64(entry.errorCount)),
    toI64(entry.errorCount),
    b(isSafeI64(entry.warningCount)),
    toI64(entry.warningCount)
  );

  if (mask < 0 || (mask & 1) !== 0) {
    diagnostics.push(
      dataDiagnostic(
        "Galerina_DATA_REPORT_KIND_INVALID",
        "error",
        `Report kind "${entry.kind}" must match app.<name>.json.`,
        `${path}.kind`
      )
    );
  }
  if (mask < 0 || (mask & 2) !== 0) {
    diagnostics.push(
      dataDiagnostic(
        "Galerina_DATA_PRODUCER_REQUIRED",
        "error",
        "Report entry requires a producer package name.",
        `${path}.producer`
      )
    );
  } else if ((mask & 4) !== 0) {
    diagnostics.push(
      dataDiagnostic(
        "Galerina_DATA_PRODUCER_UNKNOWN",
        "warning",
        `Report producer "${entry.producer}" is not a coordinated family package.`,
        `${path}.producer`
      )
    );
  }
  if (mask < 0 || (mask & 8) !== 0) {
    diagnostics.push(
      dataDiagnostic(
        "Galerina_DATA_REPORT_STATUS_UNKNOWN",
        "error",
        `Report status "${String(entry.status)}" is not in the shared vocabulary.`,
        `${path}.status`
      )
    );
  }
  if (mask < 0 || (mask & 16) !== 0) {
    diagnostics.push(
      dataDiagnostic(
        "Galerina_DATA_REPORT_COUNT_INVALID",
        "error",
        "Report entry errorCount must be a non-negative integer.",
        `${path}.errorCount`
      )
    );
  }
  if (mask < 0 || (mask & 32) !== 0) {
    diagnostics.push(
      dataDiagnostic(
        "Galerina_DATA_REPORT_COUNT_INVALID",
        "error",
        "Report entry warningCount must be a non-negative integer.",
        `${path}.warningCount`
      )
    );
  }
  if (mask >= 0 && (mask & 64) !== 0) {
    diagnostics.push(
      dataDiagnostic(
        "Galerina_DATA_STATUS_CONTRADICTION",
        "error",
        `Report entry from "${entry.producer}" claims success while carrying ${entry.errorCount} errors.`,
        `${path}.status`
      )
    );
  }
  if (mask >= 0 && (mask & 128) !== 0) {
    diagnostics.push(
      dataDiagnostic(
        "Galerina_DATA_FAILURE_UNEXPLAINED",
        "warning",
        `Report entry from "${entry.producer}" claims failure but carries no errors.`,
        `${path}.status`
      )
    );
  }
  return diagnostics;
}

// Family-wide report aggregator. Overall status is derived inside WASM: any invalid or
// failed entry fails the family; partial entries or coverage gaps cap the family at
// "partial"; only a full, clean sweep is "success".
export function createDataFamilyReportIndex(input) {
  const diagnostics = [];
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  if (k3if(Number.isNaN(Date.parse(generatedAt)))) {
    diagnostics.push(
      dataDiagnostic(
        "Galerina_DATA_TIMESTAMP_INVALID",
        "error",
        "Family report index generatedAt must be a parseable timestamp.",
        "generatedAt"
      )
    );
  }
  const seen = new Set();
  let presentMask = 0;
  let anyFailed = false;
  let anyPartial = false;
  input.entries.forEach((entry, index) => {
    diagnostics.push(...validateDataFamilyReportEntry(entry, `entries.${index}`));
    const key = `${entry.producer}::${entry.kind}`;
    if (k3if(seen.has(key))) {
      diagnostics.push(
        dataDiagnostic(
          "Galerina_DATA_REPORT_DUPLICATE",
          "error",
          `Duplicate report entry for ${entry.kind} from ${entry.producer}.`,
          `entries.${index}`
        )
      );
    }
    seen.add(key);
    const pkgId = callByteValidator(
      wasm.tokenValidators,
      "classifyDataFamilyPackageK3",
      entry.producer
    );
    if (pkgId >= 1 && pkgId <= 7) {
      presentMask |= 1 << (pkgId - 1);
    }
    const statusCode = callByteValidator(
      wasm.tokenValidators,
      "classifyReportStatusK3",
      entry.status
    );
    if (statusCode === 3) anyFailed = true;
    if (statusCode === 2) anyPartial = true;
  });

  const gapMask = wasm.contractPolicy.familyCoverageGapMask(presentMask);
  const missingProducers = [];
  for (let i = 0; i < DATA_FAMILY_PACKAGES.length; i += 1) {
    if (gapMask < 0 || (gapMask & (1 << i)) !== 0) {
      const missing = DATA_FAMILY_PACKAGES[i];
      missingProducers.push(missing);
      diagnostics.push(
        dataDiagnostic(
          "Galerina_DATA_REPORT_COVERAGE_GAP",
          "warning",
          `Family package "${missing}" produced no report entry.`,
          "entries"
        )
      );
    }
  }

  const hasErrorDiagnostics = diagnostics.some((diagnostic) => diagnostic.severity === "error");
  const statusCode = wasm.contractPolicy.deriveFamilyOverallStatusCode(
    b(hasErrorDiagnostics),
    b(anyFailed),
    b(anyPartial),
    missingProducers.length
  );
  const overallStatus =
    statusCode === 1 ? "success" : statusCode === 2 ? "partial" : "failed";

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
