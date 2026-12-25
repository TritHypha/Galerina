import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadDtsSchemaPolicy } from "./_k3.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST_PATH = path.resolve(HERE, "..", "dts-schemas.manifest.json");

export const SCHEMA_CATEGORIES = Object.freeze({
  "node-host-shim": 1,
  "webassembly-host-shim": 2,
  "compiler-build-evidence": 3,
  "secret-boundary-shim": 4,
});

export { loadDtsSchemaPolicy };

export function loadSchemaManifest() {
  return JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
}

export function getSchemaBySourcePath(sourcePath) {
  const manifest = loadSchemaManifest();
  return manifest.schemas.find((s) => s.sourcePath === sourcePath) ?? null;
}

export function listSchemasByCategory(category) {
  const manifest = loadSchemaManifest();
  return manifest.schemas.filter((s) => s.category === category);
}

export function validateSchemaEntry(entry, zeroTsImports = true) {
  const policy = loadDtsSchemaPolicy();
  const hasSourcePath = typeof entry?.sourcePath === "string" && entry.sourcePath.length > 0 ? 1 : 0;
  const hasDeclarations = Number.isInteger(entry?.declarationCount) && entry.declarationCount > 0 ? 1 : 0;
  const categoryCode = Number.isInteger(entry?.categoryCode) ? entry.categoryCode : 0;
  const zeroTsFlag = zeroTsImports === true ? 1 : zeroTsImports === false ? 0 : 2;
  const verdict = policy.schemaContractAdmissionK3(
    hasSourcePath,
    hasDeclarations,
    categoryCode,
    zeroTsFlag,
  );
  return {
    verdict,
    admitted: verdict === 1,
    status: verdict === 1 ? "ADMITTED" : verdict === 0 ? "UNKNOWN" : "REFUSED",
  };
}

export function validateFullSchemaManifest(manifest = loadSchemaManifest()) {
  const policy = loadDtsSchemaPolicy();
  const schemas = Array.isArray(manifest?.schemas) ? manifest.schemas : [];
  let mismatchCount = 0;
  for (const entry of schemas) {
    const expectedCode = SCHEMA_CATEGORIES[entry.category] ?? 0;
    const res = validateSchemaEntry(entry, true);
    if (!res.admitted || entry.categoryCode !== expectedCode) {
      mismatchCount += 1;
    }
  }
  const expectedTotal = Number.isInteger(manifest?.totalTrackedDts) ? manifest.totalTrackedDts : schemas.length;
  const verdict = policy.schemaCoverageGateK3(schemas.length, expectedTotal, mismatchCount);
  return {
    verdict,
    admitted: verdict === 1,
    status: verdict === 1 ? "ADMITTED" : verdict === 0 ? "UNKNOWN" : "REFUSED",
    coveredCount: schemas.length,
    totalCount: expectedTotal,
    mismatchCount,
  };
}
