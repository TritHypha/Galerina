// data-database.mjs - Thin ESM host adapter for Galerina data-database (@galerina/data-database).
//
// Pure checksum-algorithm vocabulary, hex digest validation, blank-string trimming,
// Int64 numeric bounds, redaction/classification hook governance, and overflow-proof
// export/restore verification policies live in zero-import .fungi WASM modules under ../wasm/.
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

function databaseDiagnostic(code, severity, message, path) {
  return {
    code,
    severity,
    message,
    ...(path === undefined ? {} : { path }),
  };
}

export function validateDatabaseChecksum(checksum, path = "checksum") {
  const diagnostics = [];
  const expectedLength = callByteValidator(
    wasm.tokenValidators,
    "checksumAlgorithmExpectedHexLen",
    checksum.algorithm
  );
  if (k3if(expectedLength <= 0)) {
    diagnostics.push(
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_CHECKSUM_ALGORITHM_UNKNOWN",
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
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_DIGEST_INVALID",
        "error",
        `Checksum digest must be ${expectedLength} lowercase hex characters for ${checksum.algorithm}.`,
        `${path}.digestHex`
      )
    );
  }
  return diagnostics;
}

export function validateDatabaseSnapshot(snapshot, path = "snapshot") {
  const diagnostics = [];
  if (k3if(isBlankString(snapshot.snapshotId))) {
    diagnostics.push(
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_SNAPSHOT_ID_REQUIRED",
        "error",
        "Database snapshot requires a snapshot id.",
        `${path}.snapshotId`
      )
    );
  }
  if (k3if(Number.isNaN(Date.parse(snapshot.createdAt)))) {
    diagnostics.push(
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_TIMESTAMP_INVALID",
        "error",
        "Database snapshot createdAt must be a parseable timestamp.",
        `${path}.createdAt`
      )
    );
  }
  // A snapshot without a schema version cannot be restore-validated: there
  // is nothing to compare the target schema against.
  if (k3if(isBlankString(snapshot.schema.version))) {
    diagnostics.push(
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_SCHEMA_VERSION_REQUIRED",
        "error",
        "Database snapshot requires a schema version.",
        `${path}.schema.version`
      )
    );
  }
  diagnostics.push(...validateDatabaseChecksum(snapshot.checksum, `${path}.checksum`));
  return diagnostics;
}

export function validateTableExport(table, path = "table") {
  const diagnostics = [];
  if (k3if(isBlankString(table.table))) {
    diagnostics.push(
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_TABLE_NAME_REQUIRED",
        "error",
        "Table export requires a table name.",
        `${path}.table`
      )
    );
  }
  const rowCountVerdict = wasm.contractPolicy.isNonNegativeSafeI64K3(
    b(isSafeI64(table.rowCount)),
    toI64(table.rowCount)
  );
  if (k3if(rowCountVerdict !== 1)) {
    diagnostics.push(
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_ROW_COUNT_INVALID",
        "error",
        "Table export rowCount must be a non-negative integer.",
        `${path}.rowCount`
      )
    );
  }
  diagnostics.push(...validateDatabaseChecksum(table.checksum, `${path}.checksum`));

  // Redaction hook: personal data may not leave the database without a
  // declared redaction policy. Error, not warning — this is the boundary
  // where an unredacted export becomes a breach.
  const redactionPresent = table.redactionPolicyRef !== undefined;
  if (redactionPresent && typeof table.redactionPolicyRef !== "string") {
    table.redactionPolicyRef.trim();
  }
  const redactionNonBlankK3 = redactionPresent
    ? isNonBlankWasmK3(table.redactionPolicyRef)
    : -1;
  const redactionOutcome = wasm.contractPolicy.redactionHookOutcome(
    b(Boolean(table.containsPersonalData)),
    b(redactionPresent),
    redactionNonBlankK3
  );
  if (redactionOutcome === 2) {
    diagnostics.push(
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_REDACTION_HOOK_REQUIRED",
        "error",
        `Table "${table.table}" contains personal data but declares no redaction policy reference.`,
        `${path}.redactionPolicyRef`
      )
    );
  } else if (redactionOutcome === 3) {
    diagnostics.push(
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_REF_INVALID",
        "error",
        "Table redactionPolicyRef, when set, must be non-empty.",
        `${path}.redactionPolicyRef`
      )
    );
  }

  // Classification hook: absent classification is visible, not fatal — the
  // export may be of non-sensitive operational data, but a reviewer must be
  // able to see that nobody classified it.
  const classificationPresent = table.classificationRef !== undefined;
  if (classificationPresent && typeof table.classificationRef !== "string") {
    table.classificationRef.trim();
  }
  const classificationNonBlankK3 = classificationPresent
    ? isNonBlankWasmK3(table.classificationRef)
    : -1;
  const classificationOutcome = wasm.contractPolicy.classificationHookOutcome(
    b(classificationPresent),
    classificationNonBlankK3
  );
  if (classificationOutcome === 2) {
    diagnostics.push(
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_CLASSIFICATION_UNDECLARED",
        "warning",
        `Table "${table.table}" declares no classification reference.`,
        `${path}.classificationRef`
      )
    );
  } else if (classificationOutcome === 3) {
    diagnostics.push(
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_REF_INVALID",
        "error",
        "Table classificationRef, when set, must be non-empty.",
        `${path}.classificationRef`
      )
    );
  }

  return diagnostics;
}

export function validateDatabaseExport(contract) {
  const diagnostics = [];
  if (k3if(isBlankString(contract.exportName))) {
    diagnostics.push(
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_EXPORT_NAME_REQUIRED",
        "error",
        "Database export requires a name.",
        "exportName"
      )
    );
  }
  diagnostics.push(...validateDatabaseSnapshot(contract.snapshot));
  const nonEmptyVerdict = wasm.contractPolicy.isPositiveSafeI64K3(
    b(isSafeI64(contract.tables.length)),
    toI64(contract.tables.length)
  );
  if (k3if(nonEmptyVerdict !== 1)) {
    diagnostics.push(
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_EXPORT_EMPTY",
        "warning",
        "Database export contains no tables; the export is valid but empty.",
        "tables"
      )
    );
  }
  const seen = new Set();
  contract.tables.forEach((table, index) => {
    diagnostics.push(...validateTableExport(table, `tables.${index}`));
    if (k3if(seen.has(table.table))) {
      diagnostics.push(
        databaseDiagnostic(
          "Galerina_DATA_DATABASE_TABLE_DUPLICATE",
          "error",
          `Table "${table.table}" appears more than once in the export.`,
          `tables.${index}.table`
        )
      );
    }
    seen.add(table.table);
  });
  const restoreRefPresent = contract.restoreValidationRef !== undefined;
  if (restoreRefPresent && typeof contract.restoreValidationRef !== "string") {
    contract.restoreValidationRef.trim();
  }
  const restoreRefNonBlankK3 = restoreRefPresent
    ? isNonBlankWasmK3(contract.restoreValidationRef)
    : -1;
  const restoreRefVerdict = wasm.contractPolicy.optionalRefValidK3(
    b(restoreRefPresent),
    restoreRefNonBlankK3
  );
  if (k3if(restoreRefVerdict !== 1)) {
    diagnostics.push(
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_REF_INVALID",
        "error",
        "Export restoreValidationRef, when set, must be non-empty.",
        "restoreValidationRef"
      )
    );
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
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_COUNT_INVALID",
        "error",
        `Report ${path} must be a non-negative integer.`,
        path
      )
    );
    return false;
  }
  return true;
}

// Export report: row counts + checksum verification counts, with derived
// verification status decided by WASM deriveExportReportOutcome.
export function createDatabaseExportReport(input) {
  const diagnostics = [...validateDatabaseExport(input.export)];
  const tableCount = input.export.tables.length;
  const totalRowCount = input.export.tables.reduce((sum, table) => {
    const rowOk = wasm.contractPolicy.isNonNegativeSafeI64K3(
      b(isSafeI64(table.rowCount)),
      toI64(table.rowCount)
    );
    return sum + (rowOk === 1 ? table.rowCount : 0);
  }, 0);

  validateCount(input.checksumVerifiedCount, "checksumVerifiedCount", diagnostics) &&
    validateCount(input.checksumFailedCount, "checksumFailedCount", diagnostics);

  const outcome = wasm.contractPolicy.deriveExportReportOutcome(
    b(isSafeI64(tableCount)),
    toI64(tableCount),
    b(isSafeI64(input.checksumVerifiedCount)),
    toI64(input.checksumVerifiedCount),
    b(isSafeI64(input.checksumFailedCount)),
    toI64(input.checksumFailedCount)
  );

  let verification = "not_verified";
  if (outcome === -1) {
    diagnostics.push(
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_COUNTS_INCONSISTENT",
        "error",
        "checksumVerifiedCount + checksumFailedCount exceeds the table count.",
        "checksumVerifiedCount"
      )
    );
  } else if (outcome === 2) {
    verification = "failed";
  } else if (outcome === 1) {
    verification = "verified";
  } else if (outcome === 4) {
    verification = "not_verified";
    diagnostics.push(
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_UNVERIFIED",
        "warning",
        `${tableCount - input.checksumVerifiedCount} of ${tableCount} table checksums were not verified.`,
        "checksumVerifiedCount"
      )
    );
  }

  return {
    exportName: input.export.exportName,
    tableCount,
    totalRowCount,
    checksumVerifiedCount: input.checksumVerifiedCount,
    checksumFailedCount: input.checksumFailedCount,
    verification,
    diagnostics,
    warnings: diagnostics
      .filter((diagnostic) => diagnostic.severity === "warning")
      .map((diagnostic) => diagnostic.message),
  };
}

// Restore validation report: schema version and row counts must line up and
// every table checksum must verify before the restore may claim "verified".
export function createDatabaseRestoreReport(input) {
  const diagnostics = [];
  if (k3if(isBlankString(input.exportName))) {
    diagnostics.push(
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_EXPORT_NAME_REQUIRED",
        "error",
        "Database restore report requires an export name.",
        "exportName"
      )
    );
  }
  validateCount(input.tableCount, "tableCount", diagnostics) &&
    validateCount(input.verifiedTableCount, "verifiedTableCount", diagnostics) &&
    validateCount(input.failedTableCount, "failedTableCount", diagnostics) &&
    validateCount(input.expectedRowCount, "expectedRowCount", diagnostics) &&
    validateCount(input.restoredRowCount, "restoredRowCount", diagnostics);

  // Restoring into a different schema version silently reshapes data.
  const schemaVerdict = wasm.contractPolicy.schemaVersionMatchK3(
    b(Boolean(input.schemaVersionMatched))
  );
  if (k3if(schemaVerdict !== 1)) {
    diagnostics.push(
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_SCHEMA_VERSION_MISMATCH",
        "error",
        "Restore target schema version does not match the snapshot schema version.",
        "schemaVersionMatched"
      )
    );
  }

  const outcome = wasm.contractPolicy.deriveRestoreReportOutcome(
    b(isSafeI64(input.tableCount)),
    toI64(input.tableCount),
    b(isSafeI64(input.verifiedTableCount)),
    toI64(input.verifiedTableCount),
    b(isSafeI64(input.failedTableCount)),
    toI64(input.failedTableCount),
    b(isSafeI64(input.expectedRowCount)),
    toI64(input.expectedRowCount),
    b(isSafeI64(input.restoredRowCount)),
    toI64(input.restoredRowCount),
    b(Boolean(input.schemaVersionMatched))
  );

  let verification = "not_verified";
  if (outcome === -1) {
    diagnostics.push(
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_COUNTS_INCONSISTENT",
        "error",
        "verifiedTableCount + failedTableCount exceeds tableCount.",
        "tableCount"
      )
    );
  } else if (outcome === 5) {
    diagnostics.push(
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_ROW_COUNT_MISMATCH",
        "error",
        `Restored ${input.restoredRowCount} rows but the export recorded ${input.expectedRowCount}.`,
        "restoredRowCount"
      )
    );
    verification = "failed";
  } else if (outcome === 2) {
    verification = "failed";
  } else if (outcome === 1) {
    verification = "verified";
  } else if (outcome === 4) {
    verification = "not_verified";
    diagnostics.push(
      databaseDiagnostic(
        "Galerina_DATA_DATABASE_UNVERIFIED",
        "warning",
        `${input.tableCount - input.verifiedTableCount} of ${input.tableCount} restored tables were not verified.`,
        "verifiedTableCount"
      )
    );
  }

  return {
    exportName: input.exportName,
    tableCount: input.tableCount,
    verifiedTableCount: input.verifiedTableCount,
    failedTableCount: input.failedTableCount,
    expectedRowCount: input.expectedRowCount,
    restoredRowCount: input.restoredRowCount,
    schemaVersionMatched: input.schemaVersionMatched,
    verification,
    diagnostics,
    warnings: diagnostics
      .filter((diagnostic) => diagnostic.severity === "warning")
      .map((diagnostic) => diagnostic.message),
  };
}
