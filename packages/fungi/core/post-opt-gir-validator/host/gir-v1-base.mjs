// gir-v1-base.mjs - Shared GIR v1 validation and canonical hashing.
// Kept independent of gir.mjs and direct emission so both backends use one conversion path without an import cycle.
import { createHash } from "node:crypto";
import { girPolicy, withStagedUtf16, isMapSnapshot, b } from "../../core-compiler/host/_k3.mjs";
import { validModuleTypeDeclarations } from "../../record-enum-integrity/host/index.mjs";
import { validApiDeclarations } from "../../api-declaration-integrity/host/index.mjs";
import { validPolicyDeclarations } from "../../policy-declaration-integrity/host/index.mjs";

export const GIR_SCHEMA_VERSION = "fungi.gir.v1";

export function validateGirSchemaVersionK3(schemaVersion) {
  if (typeof schemaVersion !== "string") return 0;
  if (schemaVersion.length === 0) return 0;
  if (schemaVersion.length > 128) return -1;
  return withStagedUtf16(girPolicy, schemaVersion, (len) => girPolicy.girSchemaVersionK3(0, len));
}

export function assertGirSchemaVersion(schemaVersion, caller = "validateGIR") {
  const verdict = validateGirSchemaVersionK3(schemaVersion);
  if (verdict !== 1) {
    throw new Error(
      caller + ": " + (schemaVersion === undefined ? "MISSING" : "unsupported") +
      " GIR schemaVersion " + JSON.stringify(schemaVersion) +
      ' — expected "fungi.gir.v1" (BK-4/A4 fail-closed)',
    );
  }
}

export function validateGirProgramInvariantsK3(gir) {
  if (!gir || typeof gir !== "object") return 0;
  if (!validModuleTypeDeclarations(gir)) return -1;
  if (!validApiDeclarations(gir)) return -1;
  if (!validPolicyDeclarations(gir)) return -1;
  const schemaK3 = validateGirSchemaVersionK3(gir.schemaVersion);
  const hasFlows = Array.isArray(gir.flows);
  const hasEntryPoints = Array.isArray(gir.entryPoints);
  let invalidFlowCount = 0;
  if (hasFlows) {
    for (const f of gir.flows) {
      if (!f || typeof f !== "object" || typeof f.name !== "string" || f.name.length === 0) {
        invalidFlowCount += 1;
      } else if (!f.effects || (f.effects.status !== "compliant" && f.effects.status !== "violation")) {
        invalidFlowCount += 1;
      }
    }
  }
  return girPolicy.validateGirProgramInvariantsK3(schemaK3, b(hasFlows), b(hasEntryPoints), invalidFlowCount);
}

// --- 5. Canonical GIR Hash ---

function replacer(_key, value) {
  if (value === undefined) return undefined;
  if (value instanceof Map || isMapSnapshot(value)) {
    const plain = {};
    for (const [k, v] of value) {
      plain[String(k)] = v;
    }
    return plain;
  }
  return value;
}

function sortKeys(value) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(sortKeys);
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  const out = {};
  for (const k of keys) out[k] = sortKeys(value[k]);
  return out;
}

function canonicaliseGIR(gir) {
  const obj = JSON.parse(JSON.stringify(gir, replacer));
  delete obj.generatedAt;
  delete obj.girHash;
  return sortKeys(obj);
}

export function computeGIRHash(gir) {
  const canonical = canonicaliseGIR(gir);
  const json = JSON.stringify(canonical);
  return "sha256:" + createHash("sha256").update(json, "utf8").digest("hex");
}
