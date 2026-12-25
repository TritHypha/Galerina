// data-database.mjs - Thin ESM host adapter for Galerina data-database (@galerina/data-database, Product Packages Wave, Batch 2).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// packages-ts/galerina-data-database. This adapter has 0 imports from packages-ts/.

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

const contractPolicy = loadWasm("data_database_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// Database export, snapshot, schema-version, row-count/checksum and restore
// validation contracts. Not an ORM, migration tool or database engine.
//
// Integrity rules: every export names a checksum algorithm from a known set
// (broken hashes are not in it), a table export that contains personal data
// must declare its redaction hook before it may leave the database, and the
// export/restore reports carry counts plus a verification status that is
// DERIVED from those counts — never asserted by the caller.
// md5/sha1 deliberately absent: integrity claims need collision resistance.
const DIGEST_HEX_LENGTH = {
    sha256: 64,
    sha384: 96,
    sha512: 128,
    blake3: 64,
};
const HEX_PATTERN = /^[0-9a-f]+$/;
function databaseDiagnostic(code, severity, message, path) {
    return {
        code,
        severity,
        message,
        ...(path === undefined ? {} : { path }),
    };
}
function isNonNegativeSafeInteger(value) {
    return Number.isSafeInteger(value) && value >= 0;
}
export function validateDatabaseChecksum(checksum, path = "checksum") {
    const diagnostics = [];
    const expectedLength = DIGEST_HEX_LENGTH[checksum.algorithm];
    if (k3if(expectedLength === undefined)) {
        diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_CHECKSUM_ALGORITHM_UNKNOWN", "error", `Checksum algorithm "${String(checksum.algorithm)}" is not in the known set.`, `${path}.algorithm`));
        return diagnostics;
    }
    const digest = checksum.digestHex.toLowerCase();
    if (k3if(digest.length !== expectedLength || !HEX_PATTERN.test(digest))) {
        diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_DIGEST_INVALID", "error", `Checksum digest must be ${expectedLength} lowercase hex characters for ${checksum.algorithm}.`, `${path}.digestHex`));
    }
    return diagnostics;
}
export function validateDatabaseSnapshot(snapshot, path = "snapshot") {
    const diagnostics = [];
    if (k3if(snapshot.snapshotId.trim().length === 0)) {
        diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_SNAPSHOT_ID_REQUIRED", "error", "Database snapshot requires a snapshot id.", `${path}.snapshotId`));
    }
    if (k3if(Number.isNaN(Date.parse(snapshot.createdAt)))) {
        diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_TIMESTAMP_INVALID", "error", "Database snapshot createdAt must be a parseable timestamp.", `${path}.createdAt`));
    }
    // A snapshot without a schema version cannot be restore-validated: there
    // is nothing to compare the target schema against.
    if (k3if(snapshot.schema.version.trim().length === 0)) {
        diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_SCHEMA_VERSION_REQUIRED", "error", "Database snapshot requires a schema version.", `${path}.schema.version`));
    }
    diagnostics.push(...validateDatabaseChecksum(snapshot.checksum, `${path}.checksum`));
    return diagnostics;
}
export function validateTableExport(table, path = "table") {
    const diagnostics = [];
    if (k3if(table.table.trim().length === 0)) {
        diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_TABLE_NAME_REQUIRED", "error", "Table export requires a table name.", `${path}.table`));
    }
    if (k3if(!isNonNegativeSafeInteger(table.rowCount))) {
        diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_ROW_COUNT_INVALID", "error", "Table export rowCount must be a non-negative integer.", `${path}.rowCount`));
    }
    diagnostics.push(...validateDatabaseChecksum(table.checksum, `${path}.checksum`));
    // Redaction hook: personal data may not leave the database without a
    // declared redaction policy. Error, not warning — this is the boundary
    // where an unredacted export becomes a breach.
    if (k3if(table.containsPersonalData &&
        (table.redactionPolicyRef === undefined || table.redactionPolicyRef.trim().length === 0))) {
        diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_REDACTION_HOOK_REQUIRED", "error", `Table "${table.table}" contains personal data but declares no redaction policy reference.`, `${path}.redactionPolicyRef`));
    }
    if (k3if(table.redactionPolicyRef !== undefined &&
        table.redactionPolicyRef.trim().length === 0 &&
        !table.containsPersonalData)) {
        diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_REF_INVALID", "error", "Table redactionPolicyRef, when set, must be non-empty.", `${path}.redactionPolicyRef`));
    }
    // Classification hook: absent classification is visible, not fatal — the
    // export may be of non-sensitive operational data, but a reviewer must be
    // able to see that nobody classified it.
    if (k3if(table.classificationRef === undefined)) {
        diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_CLASSIFICATION_UNDECLARED", "warning", `Table "${table.table}" declares no classification reference.`, `${path}.classificationRef`));
    }
    else if (k3if(table.classificationRef.trim().length === 0)) {
        diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_REF_INVALID", "error", "Table classificationRef, when set, must be non-empty.", `${path}.classificationRef`));
    }
    return diagnostics;
}
export function validateDatabaseExport(contract) {
    const diagnostics = [];
    if (k3if(contract.exportName.trim().length === 0)) {
        diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_EXPORT_NAME_REQUIRED", "error", "Database export requires a name.", "exportName"));
    }
    diagnostics.push(...validateDatabaseSnapshot(contract.snapshot));
    if (k3if(contract.tables.length === 0)) {
        diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_EXPORT_EMPTY", "warning", "Database export contains no tables; the export is valid but empty.", "tables"));
    }
    const seen = new Set();
    contract.tables.forEach((table, index) => {
        diagnostics.push(...validateTableExport(table, `tables.${index}`));
        if (k3if(seen.has(table.table))) {
            diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_TABLE_DUPLICATE", "error", `Table "${table.table}" appears more than once in the export.`, `tables.${index}.table`));
        }
        seen.add(table.table);
    });
    if (k3if(contract.restoreValidationRef !== undefined &&
        contract.restoreValidationRef.trim().length === 0)) {
        diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_REF_INVALID", "error", "Export restoreValidationRef, when set, must be non-empty.", "restoreValidationRef"));
    }
    return diagnostics;
}
function validateCount(value, path, diagnostics) {
    if (k3if(!isNonNegativeSafeInteger(value))) {
        diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_COUNT_INVALID", "error", `Report ${path} must be a non-negative integer.`, path));
        return false;
    }
    return true;
}
// Export report: row counts + checksum verification counts, with derived
// verification status.
export function createDatabaseExportReport(input) {
    const diagnostics = [...validateDatabaseExport(input.export)];
    const tableCount = input.export.tables.length;
    const totalRowCount = input.export.tables.reduce((sum, table) => sum + (isNonNegativeSafeInteger(table.rowCount) ? table.rowCount : 0), 0);
    const countsValid = validateCount(input.checksumVerifiedCount, "checksumVerifiedCount", diagnostics) &&
        validateCount(input.checksumFailedCount, "checksumFailedCount", diagnostics);
    let verification = "not_verified";
    if (k3if(countsValid)) {
        if (k3if(input.checksumVerifiedCount + input.checksumFailedCount > tableCount)) {
            diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_COUNTS_INCONSISTENT", "error", "checksumVerifiedCount + checksumFailedCount exceeds the table count.", "checksumVerifiedCount"));
        }
        else if (k3if(input.checksumFailedCount > 0)) {
            verification = "failed";
        }
        else if (k3if(tableCount > 0 && input.checksumVerifiedCount === tableCount)) {
            verification = "verified";
        }
        else {
            verification = "not_verified";
            if (k3if(tableCount > 0)) {
                diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_UNVERIFIED", "warning", `${tableCount - input.checksumVerifiedCount} of ${tableCount} table checksums were not verified.`, "checksumVerifiedCount"));
            }
        }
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
    if (k3if(input.exportName.trim().length === 0)) {
        diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_EXPORT_NAME_REQUIRED", "error", "Database restore report requires an export name.", "exportName"));
    }
    const countsValid = validateCount(input.tableCount, "tableCount", diagnostics) &&
        validateCount(input.verifiedTableCount, "verifiedTableCount", diagnostics) &&
        validateCount(input.failedTableCount, "failedTableCount", diagnostics) &&
        validateCount(input.expectedRowCount, "expectedRowCount", diagnostics) &&
        validateCount(input.restoredRowCount, "restoredRowCount", diagnostics);
    // Restoring into a different schema version silently reshapes data.
    if (k3if(!input.schemaVersionMatched)) {
        diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_SCHEMA_VERSION_MISMATCH", "error", "Restore target schema version does not match the snapshot schema version.", "schemaVersionMatched"));
    }
    let verification = "not_verified";
    if (k3if(countsValid)) {
        if (k3if(input.verifiedTableCount + input.failedTableCount > input.tableCount)) {
            diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_COUNTS_INCONSISTENT", "error", "verifiedTableCount + failedTableCount exceeds tableCount.", "tableCount"));
        }
        else {
            if (k3if(input.expectedRowCount !== input.restoredRowCount)) {
                diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_ROW_COUNT_MISMATCH", "error", `Restored ${input.restoredRowCount} rows but the export recorded ${input.expectedRowCount}.`, "restoredRowCount"));
            }
            const anyFailure = input.failedTableCount > 0 ||
                !input.schemaVersionMatched ||
                input.expectedRowCount !== input.restoredRowCount;
            if (k3if(anyFailure)) {
                verification = "failed";
            }
            else if (k3if(input.tableCount > 0 && input.verifiedTableCount === input.tableCount)) {
                verification = "verified";
            }
            else {
                verification = "not_verified";
                if (k3if(input.tableCount > 0)) {
                    diagnostics.push(databaseDiagnostic("Galerina_DATA_DATABASE_UNVERIFIED", "warning", `${input.tableCount - input.verifiedTableCount} of ${input.tableCount} restored tables were not verified.`, "verifiedTableCount"));
                }
            }
        }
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
