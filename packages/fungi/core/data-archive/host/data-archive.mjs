// data-archive.mjs - Thin ESM host adapter for Galerina data-archive (@galerina/data-archive).
//
// Pure checksum/signature vocabularies, hex digest validation, archive zip-slip path safety,
// blank-string trimming, Int64 numeric bounds, and derived integrity/restore status policies
// live in zero-import .fungi WASM modules under ../wasm/.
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

function archiveDiagnostic(code, severity, message, path) {
  return {
    code,
    severity,
    message,
    ...(path === undefined ? {} : { path }),
  };
}

export function validateChecksumRef(checksum, path = "checksum") {
  const diagnostics = [];
  const expectedLength = callByteValidator(
    wasm.tokenValidators,
    "checksumAlgorithmExpectedHexLen",
    checksum.algorithm
  );
  if (k3if(expectedLength <= 0)) {
    diagnostics.push(
      archiveDiagnostic(
        "Galerina_DATA_ARCHIVE_CHECKSUM_ALGORITHM_UNKNOWN",
        "error",
        `Checksum algorithm "${String(checksum.algorithm)}" is not in the known set.`,
        `${path}.algorithm`
      )
    );
    return diagnostics;
  }
  if (typeof checksum.digestHex !== "string") {
    checksum.digestHex.toLowerCase();
  }
  const digestVerdict = callByteValidator(
    wasm.tokenValidators,
    "validateChecksumDigestK3",
    checksum.digestHex,
    expectedLength
  );
  if (k3if(digestVerdict !== 1)) {
    diagnostics.push(
      archiveDiagnostic(
        "Galerina_DATA_ARCHIVE_DIGEST_INVALID",
        "error",
        `Checksum digest must be ${expectedLength} lowercase hex characters for ${checksum.algorithm}.`,
        `${path}.digestHex`
      )
    );
  }
  return diagnostics;
}

// Archive paths are logical, relative paths inside the archive. Absolute
// paths, drive-letter paths and ".." segments are rejected: a manifest must
// never be able to direct a restore outside its own root.
export function validateArchiveItem(item, path = "item") {
  const diagnostics = [];
  if (k3if(isBlankString(item.path))) {
    diagnostics.push(
      archiveDiagnostic(
        "Galerina_DATA_ARCHIVE_ITEM_PATH_REQUIRED",
        "error",
        "Archive item requires a path.",
        `${path}.path`
      )
    );
  } else {
    const pathVerdict = callByteValidator(
      wasm.tokenValidators,
      "isSafeArchivePathK3",
      item.path
    );
    if (k3if(pathVerdict !== 1)) {
      diagnostics.push(
        archiveDiagnostic(
          "Galerina_DATA_ARCHIVE_ITEM_PATH_UNSAFE",
          "error",
          `Archive item path "${item.path}" must be relative and must not traverse upward.`,
          `${path}.path`
        )
      );
    }
  }
  const sizeVerdict = wasm.contractPolicy.isNonNegativeSafeI64K3(
    b(isSafeI64(item.content.sizeBytes)),
    toI64(item.content.sizeBytes)
  );
  if (k3if(sizeVerdict !== 1)) {
    diagnostics.push(
      archiveDiagnostic(
        "Galerina_DATA_ARCHIVE_SIZE_INVALID",
        "error",
        "Archive item sizeBytes must be a non-negative integer.",
        `${path}.content.sizeBytes`
      )
    );
  }
  diagnostics.push(...validateChecksumRef(item.content.checksum, `${path}.content.checksum`));
  return diagnostics;
}

export function validateArchiveManifest(manifest) {
  const diagnostics = [];
  if (k3if(isBlankString(manifest.archive))) {
    diagnostics.push(
      archiveDiagnostic(
        "Galerina_DATA_ARCHIVE_NAME_REQUIRED",
        "error",
        "Archive manifest requires an archive name.",
        "archive"
      )
    );
  }
  if (k3if(Number.isNaN(Date.parse(manifest.createdAt)))) {
    diagnostics.push(
      archiveDiagnostic(
        "Galerina_DATA_ARCHIVE_TIMESTAMP_INVALID",
        "error",
        "Archive manifest createdAt must be a parseable timestamp.",
        "createdAt"
      )
    );
  }
  const nonEmptyVerdict = wasm.contractPolicy.isPositiveSafeI64K3(
    b(isSafeI64(manifest.items.length)),
    toI64(manifest.items.length)
  );
  if (k3if(nonEmptyVerdict !== 1)) {
    // Valid but almost never intended: an empty manifest archives nothing.
    diagnostics.push(
      archiveDiagnostic(
        "Galerina_DATA_ARCHIVE_EMPTY",
        "warning",
        "Archive manifest contains no items; the archive is valid but empty.",
        "items"
      )
    );
  }
  const seenPaths = new Set();
  manifest.items.forEach((item, index) => {
    diagnostics.push(...validateArchiveItem(item, `items.${index}`));
    if (k3if(seenPaths.has(item.path))) {
      diagnostics.push(
        archiveDiagnostic(
          "Galerina_DATA_ARCHIVE_ITEM_DUPLICATE",
          "error",
          `Archive item path "${item.path}" appears more than once; restore order would be ambiguous.`,
          `items.${index}.path`
        )
      );
    }
    seenPaths.add(item.path);
  });
  diagnostics.push(...validateChecksumRef(manifest.checksum, "checksum"));
  if (k3if(manifest.signature !== undefined)) {
    const sigAlgVerdict = callByteValidator(
      wasm.tokenValidators,
      "isKnownSignatureAlgorithmK3",
      manifest.signature.algorithm
    );
    if (k3if(sigAlgVerdict !== 1)) {
      diagnostics.push(
        archiveDiagnostic(
          "Galerina_DATA_ARCHIVE_SIGNATURE_ALGORITHM_UNKNOWN",
          "error",
          `Signature algorithm "${String(manifest.signature.algorithm)}" is not in the known set.`,
          "signature.algorithm"
        )
      );
    }
    if (typeof manifest.signature.keyId !== "string") {
      manifest.signature.keyId.trim();
    }
    const keyIdVerdict = isNonBlankWasmK3(manifest.signature.keyId);
    if (keyIdVerdict === 1 && typeof manifest.signature.signatureBase64 !== "string") {
      manifest.signature.signatureBase64.trim();
    }
    const sigBase64Verdict =
      typeof manifest.signature.signatureBase64 === "string"
        ? isNonBlankWasmK3(manifest.signature.signatureBase64)
        : -1;
    const sigMetaVerdict = wasm.contractPolicy.signatureMetadataValidK3(
      keyIdVerdict,
      sigBase64Verdict
    );
    if (k3if(sigMetaVerdict !== 1)) {
      diagnostics.push(
        archiveDiagnostic(
          "Galerina_DATA_ARCHIVE_SIGNATURE_INVALID",
          "error",
          "Signature metadata requires a key id and a signature value.",
          "signature"
        )
      );
    }
  }
  if (k3if(manifest.retention !== undefined)) {
    if (typeof manifest.retention.name !== "string") {
      manifest.retention.name.trim();
    }
    const nameVerdict = isNonBlankWasmK3(manifest.retention.name);
    const retentionVerdict = wasm.contractPolicy.retentionPolicyValidK3(
      nameVerdict,
      b(isSafeI64(manifest.retention.minRetainDays)),
      toI64(manifest.retention.minRetainDays)
    );
    if (k3if(retentionVerdict !== 1)) {
      diagnostics.push(
        archiveDiagnostic(
          "Galerina_DATA_ARCHIVE_RETENTION_INVALID",
          "error",
          "Retention policy reference requires a name and a positive minRetainDays.",
          "retention"
        )
      );
    }
  }
  return diagnostics;
}

function validateCount(value, path, diagnostics) {
  const verdict = wasm.contractPolicy.isNonNegativeSafeI64K3(
    b(isSafeI64(value)),
    toI64(value)
  );
  if (k3if(verdict !== 1)) {
    diagnostics.push(
      archiveDiagnostic(
        "Galerina_DATA_ARCHIVE_COUNT_INVALID",
        "error",
        `Archive report ${path} must be a non-negative integer.`,
        path
      )
    );
    return false;
  }
  return true;
}

// Integrity report builder. Status is derived by WASM deriveIntegrityReportOutcome:
// any failure means "failed"; everything verified means "verified"; anything
// left unchecked means "not_verified" plus a warning.
export function createArchiveIntegrityReport(input) {
  const diagnostics = [];
  if (k3if(isBlankString(input.archive))) {
    diagnostics.push(
      archiveDiagnostic(
        "Galerina_DATA_ARCHIVE_NAME_REQUIRED",
        "error",
        "Archive integrity report requires an archive name.",
        "archive"
      )
    );
  }
  validateCount(input.itemCount, "itemCount", diagnostics) &&
    validateCount(input.verifiedCount, "verifiedCount", diagnostics) &&
    validateCount(input.failedCount, "failedCount", diagnostics);

  const outcome = wasm.contractPolicy.deriveIntegrityReportOutcome(
    b(isSafeI64(input.itemCount)),
    toI64(input.itemCount),
    b(isSafeI64(input.verifiedCount)),
    toI64(input.verifiedCount),
    b(isSafeI64(input.failedCount)),
    toI64(input.failedCount)
  );

  let status = "not_verified";
  if (outcome === -1) {
    diagnostics.push(
      archiveDiagnostic(
        "Galerina_DATA_ARCHIVE_COUNTS_INCONSISTENT",
        "error",
        "verifiedCount + failedCount exceeds itemCount.",
        "itemCount"
      )
    );
  } else if (outcome === 2) {
    status = "failed";
  } else if (outcome === 1) {
    status = "verified";
  } else if (outcome === 4) {
    status = "not_verified";
    diagnostics.push(
      archiveDiagnostic(
        "Galerina_DATA_ARCHIVE_UNVERIFIED_ITEMS",
        "warning",
        `${input.itemCount - input.verifiedCount} of ${input.itemCount} items were not verified.`,
        "verifiedCount"
      )
    );
  }

  return {
    archive: input.archive,
    itemCount: input.itemCount,
    verifiedCount: input.verifiedCount,
    failedCount: input.failedCount,
    status,
    diagnostics,
    warnings: diagnostics
      .filter((diagnostic) => diagnostic.severity === "warning")
      .map((diagnostic) => diagnostic.message),
  };
}

// Restore report builder: status derived by WASM deriveRestoreReportOutcome.
export function createArchiveRestoreReport(input) {
  const diagnostics = [];
  if (k3if(isBlankString(input.archive))) {
    diagnostics.push(
      archiveDiagnostic(
        "Galerina_DATA_ARCHIVE_NAME_REQUIRED",
        "error",
        "Archive restore report requires an archive name.",
        "archive"
      )
    );
  }
  validateCount(input.requestedCount, "requestedCount", diagnostics) &&
    validateCount(input.restoredCount, "restoredCount", diagnostics) &&
    validateCount(input.failedCount, "failedCount", diagnostics) &&
    validateCount(input.verifiedCount, "verifiedCount", diagnostics);

  const outcome = wasm.contractPolicy.deriveRestoreReportOutcome(
    b(isSafeI64(input.requestedCount)),
    toI64(input.requestedCount),
    b(isSafeI64(input.restoredCount)),
    toI64(input.restoredCount),
    b(isSafeI64(input.failedCount)),
    toI64(input.failedCount),
    b(isSafeI64(input.verifiedCount)),
    toI64(input.verifiedCount)
  );

  let verification = "not_verified";
  if (outcome === -1) {
    diagnostics.push(
      archiveDiagnostic(
        "Galerina_DATA_ARCHIVE_COUNTS_INCONSISTENT",
        "error",
        "Restore counts are inconsistent (restored+failed exceeds requested, or verified exceeds restored).",
        "requestedCount"
      )
    );
  } else if (outcome === 2) {
    verification = "failed";
  } else if (outcome === 1) {
    verification = "verified";
  } else if (outcome === 4) {
    verification = "not_verified";
    diagnostics.push(
      archiveDiagnostic(
        "Galerina_DATA_ARCHIVE_UNVERIFIED_ITEMS",
        "warning",
        "Restore completed without verifying every restored item.",
        "verifiedCount"
      )
    );
  }

  return {
    archive: input.archive,
    requestedCount: input.requestedCount,
    restoredCount: input.restoredCount,
    failedCount: input.failedCount,
    verifiedCount: input.verifiedCount,
    verification,
    diagnostics,
    warnings: diagnostics
      .filter((diagnostic) => diagnostic.severity === "warning")
      .map((diagnostic) => diagnostic.message),
  };
}
