// gir-v2.mjs - Zero-import .fungi/WASM-backed GIR v2 schema gate (BK-4/A4 dual v1/v2),
// 7-family node-invariant validator, hardware/thermal/fuel budget envelope K3 gate,
// lossless gir_v1_to_v2 upgrader / v2-to-v1 downgrader, and canonical SHA-256 hasher (Slice V2-1).
// Pure zero-trust host adapter: 0 JS regexes, 0 internal Set/Map, null-prototype tables, no legacy TS imports.
import { createHash } from "node:crypto";
import { createGirContractContentUpgradeCheck } from "../../gir-contract-content/host/index.mjs";
import {
  POST_OPT_WITNESS_KIND,
  VERIFIED_UNIT_BACKEND,
  VERIFIED_UNIT_SCHEMA,
  validatePostOptGirV2Rewrite as validatePostOptGirV2RewriteCore,
  verifyBackendGirV2Unit,
  checkPostOptGirV2 as checkPostOptGirV2Core,
  admitBoundBackendGirV2 as admitBoundBackendGirV2Core,
  verifyReleasedBackendGirV2,
  SLIDE_VOK_GIR_V2_HANDOFF_SCHEMA,
  evaluateSlideVokGirV2Admission as evaluateSlideVokGirV2AdmissionCore,
} from "../../post-opt-gir-validator/host/index.mjs";
import { assertNoModuleAccessInGir, hasUnscopedGirAccess } from "../../module-access-scope/host/index.mjs";
import { copyModuleTypeDeclarations as copyTypeDeclarations, validModuleTypeDeclarations } from "../../record-enum-integrity/host/index.mjs";
import { copyApiDeclarations, validApiDeclarations } from "../../api-declaration-integrity/host/index.mjs";
import { copyPolicyDeclarations, validPolicyDeclarations, checkStoredPolicies } from "../../policy-declaration-integrity/host/index.mjs";
import { girV2Policy, withStagedUtf16, isMapSnapshot, mapSnapshot, b } from "./_k3.mjs";
import {
  GIR_SCHEMA_VERSION,
  validateGirSchemaVersionK3,
  validateGirProgramInvariantsK3,
  computeGIRHash,
} from "../../post-opt-gir-validator/host/gir-v1-base.mjs";

export const GIR_V2_SCHEMA_VERSION = "fungi.gir.v2";

export const SUPPORTED_GIR_SCHEMA_VERSIONS = Object.freeze([
  GIR_SCHEMA_VERSION,
  GIR_V2_SCHEMA_VERSION,
]);

export const GIR_V2_NODE_FAMILIES = Object.freeze([
  "region_cap",
  "k3_control",
  "refined_arith_bitops",
  "ct_pq",
  "budget_hw",
  "simd_hw",
  "link_table",
]);

const FAMILY_ID_BY_NAME = Object.create(null);
FAMILY_ID_BY_NAME.region_cap = 1;
FAMILY_ID_BY_NAME.k3_control = 2;
FAMILY_ID_BY_NAME.refined_arith_bitops = 3;
FAMILY_ID_BY_NAME.ct_pq = 4;
FAMILY_ID_BY_NAME.budget_hw = 5;
FAMILY_ID_BY_NAME.simd_hw = 6;
FAMILY_ID_BY_NAME.link_table = 7;

export const DEFAULT_GIR_V2_BUDGET_ENVELOPE = Object.freeze({
  fuel: 100000,
  memBytes: 67108864,
  tempResumeC: 65,
  tempPauseC: 75,
  tempHardStopC: 85,
  cpuCapPct: 100,
  telemetryMaxAgeMs: 5000,
  isDefault: true,
});

// --- 1. BK-4/A4 Dual Schema Version Gate ---

export function classifyGirSchemaVersion(schemaVersion) {
  if (typeof schemaVersion !== "string") return "absent";
  if (schemaVersion.length === 0) return "absent";
  if (schemaVersion.length > 128) return "unsupported";
  const cls = withStagedUtf16(girV2Policy, schemaVersion, (len) =>
    girV2Policy.girSchemaVersionClass(0, len),
  );
  if (cls === 1) return "v1";
  if (cls === 2) return "v2";
  if (cls === 0) return "absent";
  return "unsupported";
}

export function validateGirV2SchemaVersionK3(schemaVersion) {
  if (typeof schemaVersion !== "string") return 0;
  if (schemaVersion.length === 0) return 0;
  if (schemaVersion.length > 128) return -1;
  return withStagedUtf16(girV2Policy, schemaVersion, (len) =>
    girV2Policy.girDualSchemaVersionK3(0, len),
  );
}

export function validateGirV2StrictSchemaVersionK3(schemaVersion) {
  if (typeof schemaVersion !== "string") return 0;
  if (schemaVersion.length === 0) return 0;
  if (schemaVersion.length > 128) return -1;
  return withStagedUtf16(girV2Policy, schemaVersion, (len) =>
    girV2Policy.girV2StrictSchemaVersionK3(0, len),
  );
}

export function assertGirV2OrV1SchemaVersion(schemaVersion, caller = "validateGIRV2") {
  const verdict = validateGirV2SchemaVersionK3(schemaVersion);
  if (verdict !== 1) {
    throw new Error(
      caller +
        ": " +
        (schemaVersion === undefined ? "MISSING" : "unsupported") +
        " GIR schemaVersion " +
        JSON.stringify(schemaVersion) +
        ' — expected "fungi.gir.v1" or "fungi.gir.v2" (BK-4/A4 fail-closed)',
    );
  }
}

// --- 2. GIR v2 7-Family Opcode Classification & Invariant Validation ---

export function classifyGirV2OpcodeFamily(opcode) {
  if (typeof opcode !== "string" || opcode.length === 0 || opcode.length > 128) {
    return null;
  }
  const id = withStagedUtf16(girV2Policy, opcode, (len) =>
    girV2Policy.classifyGirV2OpcodeFamily(0, len),
  );
  if (id >= 1 && id <= 7) {
    return Object.freeze({ id, name: GIR_V2_NODE_FAMILIES[id - 1] });
  }
  return null;
}

function toK3Int(val, defaultVal) {
  if (val === undefined) return defaultVal;
  if (val === true || val === 1) return 1;
  if (val === false || val === -1) return -1;
  if (val === 0) return 0;
  return -1;
}

export function validateGirV2NodeFamilyK3(spec) {
  if (!spec || typeof spec !== "object") return -1;
  let familyId = 0;
  if (typeof spec.opcode === "string") {
    const cls = classifyGirV2OpcodeFamily(spec.opcode);
    familyId = cls ? cls.id : -1;
  } else if (typeof spec.family === "string") {
    familyId = spec.family in FAMILY_ID_BY_NAME ? FAMILY_ID_BY_NAME[spec.family] : -1;
  } else if (Number.isInteger(spec.familyId)) {
    familyId = spec.familyId;
  } else {
    return -1;
  }
  if (familyId < 1 || familyId > 7) return -1;

  const isPureOnly = toK3Int(spec.isPureOnly, 1);
  const hasRequiredProof = toK3Int(spec.hasRequiredProof, 0);
  const hasScrubOnAllExits = toK3Int(spec.hasScrubOnAllExits, 0);
  const hasValidBudget = toK3Int(spec.hasValidBudget, 0);
  const isAcyclicLink = toK3Int(spec.isAcyclicLink, 0);

  return girV2Policy.validateGirV2NodeFamilyK3(
    familyId,
    isPureOnly,
    hasRequiredProof,
    hasScrubOnAllExits,
    hasValidBudget,
    isAcyclicLink,
  );
}

// --- 3. Hardware, Thermal & Fuel Budget Envelope K3 Validator ---

function readBoundedInt(obj, camelKey, snakeKey) {
  const raw = obj[camelKey] !== undefined ? obj[camelKey] : obj[snakeKey];
  if (typeof raw !== "number" || !Number.isInteger(raw)) return null;
  if (raw < -2147483648 || raw > 2147483647) return null;
  return raw;
}

export function validateBudgetEnvelopeK3(envelope) {
  if (envelope === null || envelope === undefined) return 0;
  if (typeof envelope !== "object" || Array.isArray(envelope)) return -1;

  const fuel = readBoundedInt(envelope, "fuel", "fuel");
  const memBytes = readBoundedInt(envelope, "memBytes", "mem_bytes");
  const tempResumeC = readBoundedInt(envelope, "tempResumeC", "temp_resume_c");
  const tempPauseC = readBoundedInt(envelope, "tempPauseC", "temp_pause_c");
  const tempHardStopC = readBoundedInt(envelope, "tempHardStopC", "temp_hard_stop_c");
  const cpuCapPct = readBoundedInt(envelope, "cpuCapPct", "cpu_cap_pct");
  const telemetryMaxAgeMs = readBoundedInt(envelope, "telemetryMaxAgeMs", "telemetry_max_age_ms");

  if (
    fuel === null ||
    memBytes === null ||
    tempResumeC === null ||
    tempPauseC === null ||
    tempHardStopC === null ||
    cpuCapPct === null ||
    telemetryMaxAgeMs === null
  ) {
    return -1;
  }

  const innerK3 = girV2Policy.validateBudgetEnvelopeK3(
    fuel,
    memBytes,
    tempResumeC,
    tempPauseC,
    tempHardStopC,
    cpuCapPct,
    telemetryMaxAgeMs,
  );
  return girV2Policy.validateBudgetPresenceK3(1, innerK3);
}

function isDefaultBudgetEnvelope(envelope) {
  if (!envelope || typeof envelope !== "object") return false;
  const d = DEFAULT_GIR_V2_BUDGET_ENVELOPE;
  const fuel = readBoundedInt(envelope, "fuel", "fuel");
  const memBytes = readBoundedInt(envelope, "memBytes", "mem_bytes");
  const tempResumeC = readBoundedInt(envelope, "tempResumeC", "temp_resume_c");
  const tempPauseC = readBoundedInt(envelope, "tempPauseC", "temp_pause_c");
  const tempHardStopC = readBoundedInt(envelope, "tempHardStopC", "temp_hard_stop_c");
  const cpuCapPct = readBoundedInt(envelope, "cpuCapPct", "cpu_cap_pct");
  const telemetryMaxAgeMs = readBoundedInt(envelope, "telemetryMaxAgeMs", "telemetry_max_age_ms");
  return (
    fuel === d.fuel &&
    memBytes === d.memBytes &&
    tempResumeC === d.tempResumeC &&
    tempPauseC === d.tempPauseC &&
    tempHardStopC === d.tempHardStopC &&
    cpuCapPct === d.cpuCapPct &&
    telemetryMaxAgeMs === d.telemetryMaxAgeMs
  );
}

// --- 4. GIR v2 Program Invariants K3 Validator ---

function countV2NodesOnProgram(girV2) {
  let total = 0;
  let invalid = 0;
  const checkList = (list) => {
    if (!Array.isArray(list)) return;
    for (let i = 0; i < list.length; i++) {
      total += 1;
      const v = validateGirV2NodeFamilyK3(list[i]);
      if (v !== 1) invalid += 1;
    }
  };
  checkList(girV2.v2Nodes);
  if (Array.isArray(girV2.flows)) {
    for (let i = 0; i < girV2.flows.length; i++) {
      const f = girV2.flows[i];
      if (f && typeof f === "object") checkList(f.v2Nodes);
    }
  }
  return { total, invalid };
}

export function validateGirV2ProgramInvariantsK3(girV2) {
  if (!girV2 || typeof girV2 !== "object") return 0;
  if (!validModuleTypeDeclarations(girV2)) return -1;
  if (!validApiDeclarations(girV2)) return -1;
  if (!validPolicyDeclarations(girV2)) return -1;
  if (hasUnscopedGirAccess(girV2)) return -1;
  const schemaK3 = validateGirV2StrictSchemaVersionK3(girV2.schemaVersion);
  const hasFlows = Array.isArray(girV2.flows);
  const hasEntryPoints = Array.isArray(girV2.entryPoints);
  let invalidFlowCount = 0;
  if (hasFlows) {
    for (let i = 0; i < girV2.flows.length; i++) {
      const f = girV2.flows[i];
      if (!f || typeof f !== "object" || typeof f.name !== "string" || f.name.length === 0) {
        invalidFlowCount += 1;
      } else if (!f.effects || (f.effects.status !== "compliant" && f.effects.status !== "violation")) {
        invalidFlowCount += 1;
      }
    }
  }
  const hasRegionsArray = Array.isArray(girV2.regions);
  const hasLinkTableArray = Array.isArray(girV2.linkTable);
  const budgetK3 = validateBudgetEnvelopeK3(girV2.budgetEnvelope);
  const nodeCounts = countV2NodesOnProgram(girV2);

  return girV2Policy.validateGirV2ProgramInvariantsK3(
    schemaK3,
    b(hasFlows),
    b(hasEntryPoints),
    invalidFlowCount,
    b(hasRegionsArray),
    b(hasLinkTableArray),
    budgetK3,
    nodeCounts.invalid,
  );
}

// --- 5. Lossless gir_v1_to_v2 Upgrader & v2-to-v1 Downgrader ---

function cloneFlowPreservingSnapshots(flow) {
  const cloned = JSON.parse(
    JSON.stringify(flow, (_k, v) => {
      if (isMapSnapshot(v)) {
        const plain = Object.create(null);
        for (const [mk, mv] of v) plain[String(mk)] = mv;
        return plain;
      }
      return v;
    }),
  );
  if (flow && isMapSnapshot(flow.capabilities)) {
    const entries = [];
    for (const [k, v] of flow.capabilities) entries.push([k, v]);
    cloned.capabilities = mapSnapshot(entries);
  }
  return cloned;
}

export function upgradeGirV1ToV2(v1Gir) {
  if (!v1Gir || typeof v1Gir !== "object") {
    throw new Error("upgradeGirV1ToV2: input GIR object is missing (K3 0)");
  }
  if (v1Gir.typeDeclarations !== undefined) copyTypeDeclarations(v1Gir.typeDeclarations);
  if (v1Gir.apiDeclarations !== undefined) copyApiDeclarations(v1Gir.apiDeclarations);
  checkStoredPolicies(v1Gir);
  const v1SchemaK3 = validateGirSchemaVersionK3(v1Gir.schemaVersion);
  const v1ProgramK3 = validateGirProgramInvariantsK3(v1Gir);
  const sourceV1Hash = v1SchemaK3 === 1 && v1ProgramK3 === 1 ? computeGIRHash(v1Gir) : "";
  const eligK3 = girV2Policy.validateUpgradeEligibilityK3(
    v1SchemaK3,
    v1ProgramK3,
    b(sourceV1Hash.length === 71 && sourceV1Hash.startsWith("sha256:")),
  );
  if (eligK3 !== 1) {
    throw new Error(
      "upgradeGirV1ToV2: input is not a valid fungi.gir.v1 program (K3 verdict " + eligK3 + ")",
    );
  }

  assertNoModuleAccessInGir(v1Gir);
  const checkContractContent = createGirContractContentUpgradeCheck();
  const upgradedFlows = v1Gir.flows.map((f) => {
    const cloned = cloneFlowPreservingSnapshots(f);
    checkContractContent(f, cloned);
    return cloned;
  });
  const upgradedEntryPoints = [...v1Gir.entryPoints];

  const v2Gir = {
    schemaVersion: GIR_V2_SCHEMA_VERSION,
    upgradedFrom: GIR_SCHEMA_VERSION,
    sourceV1Hash,
    ...(v1Gir.generatedAt !== undefined ? { generatedAt: v1Gir.generatedAt } : {}),
    ...(v1Gir.sourceHash !== undefined ? { sourceHash: v1Gir.sourceHash } : {}),
    flows: upgradedFlows,
    entryPoints: upgradedEntryPoints,
    ...(v1Gir.typeDeclarations !== undefined ? { typeDeclarations: copyTypeDeclarations(v1Gir.typeDeclarations) } : {}),
    ...(v1Gir.apiDeclarations !== undefined ? { apiDeclarations: copyApiDeclarations(v1Gir.apiDeclarations) } : {}),
    ...(v1Gir.policyDeclarations !== undefined ? { policyDeclarations: copyPolicyDeclarations(v1Gir.policyDeclarations) } : {}),
    regions: [],
    linkTable: [],
    budgetEnvelope: { ...DEFAULT_GIR_V2_BUDGET_ENVELOPE },
  };

  // Verify lossless preservation without capability widening or posture drift
  let capabilityWidened = 0;
  let postureChanged = 0;
  for (let i = 0; i < v1Gir.flows.length; i++) {
    const f1 = v1Gir.flows[i];
    const f2 = upgradedFlows[i];
    if (f1.qualifier !== f2.qualifier || f1.allowedEffectsMask !== f2.allowedEffectsMask) {
      postureChanged = 1;
    }
    const c1 = f1.effects?.declared?.length ?? 0;
    const c2 = f2.effects?.declared?.length ?? 0;
    if (c2 > c1) capabilityWidened = 1;
  }

  const presK3 = girV2Policy.validateUpgradePreservationK3(
    v1Gir.flows.length,
    v2Gir.flows.length,
    v1Gir.entryPoints.length,
    v2Gir.entryPoints.length,
    capabilityWidened,
    postureChanged,
    b(v2Gir.sourceV1Hash === sourceV1Hash),
  );
  if (presK3 !== 1) {
    throw new Error("upgradeGirV1ToV2: preservation invariant failed (K3 verdict " + presK3 + ")");
  }
  assertNoModuleAccessInGir(v2Gir);
  return v2Gir;
}

export function validateDowngradeEligibilityK3(v2Gir) {
  if (!v2Gir || typeof v2Gir !== "object") return 0;
  if (!validModuleTypeDeclarations(v2Gir)) return -1;
  if (!validApiDeclarations(v2Gir)) return -1;
  if (!validPolicyDeclarations(v2Gir)) return -1;
  if (hasUnscopedGirAccess(v2Gir)) return -1;
  const v2SchemaK3 = validateGirV2StrictSchemaVersionK3(v2Gir.schemaVersion);
  const regionCount = Array.isArray(v2Gir.regions) ? v2Gir.regions.length : -1;
  const linkTableCount = Array.isArray(v2Gir.linkTable) ? v2Gir.linkTable.length : -1;
  const hasNonDefaultBudget =
    v2Gir.budgetEnvelope === undefined || isDefaultBudgetEnvelope(v2Gir.budgetEnvelope) ? 0 : 1;
  const v2NodeCounts = countV2NodesOnProgram(v2Gir);

  return girV2Policy.validateDowngradeEligibilityK3(
    v2SchemaK3,
    regionCount,
    linkTableCount,
    hasNonDefaultBudget,
    v2NodeCounts.total,
  );
}

export function downgradeGirV2ToV1(v2Gir) {
  if (v2Gir && typeof v2Gir === "object" && v2Gir.typeDeclarations !== undefined) copyTypeDeclarations(v2Gir.typeDeclarations);
  if (v2Gir && typeof v2Gir === "object" && v2Gir.apiDeclarations !== undefined) copyApiDeclarations(v2Gir.apiDeclarations);
  checkStoredPolicies(v2Gir);
  const eligK3 = validateDowngradeEligibilityK3(v2Gir);
  if (eligK3 !== 1) {
    throw new Error(
      "downgradeGirV2ToV1: GIR v2 program contains v2-only regions, linkTable, non-default budget, or v2 opcodes (K3 verdict " +
        eligK3 +
        ")",
    );
  }

  const v1Flows = v2Gir.flows.map((f) => {
    const cloned = cloneFlowPreservingSnapshots(f);
    delete cloned.v2Nodes;
    return cloned;
  });

  return {
    schemaVersion: GIR_SCHEMA_VERSION,
    ...(v2Gir.generatedAt !== undefined ? { generatedAt: v2Gir.generatedAt } : {}),
    flows: v1Flows,
    entryPoints: [...v2Gir.entryPoints],
    ...(v2Gir.typeDeclarations !== undefined ? { typeDeclarations: copyTypeDeclarations(v2Gir.typeDeclarations) } : {}),
    ...(v2Gir.apiDeclarations !== undefined ? { apiDeclarations: copyApiDeclarations(v2Gir.apiDeclarations) } : {}),
    ...(v2Gir.policyDeclarations !== undefined ? { policyDeclarations: copyPolicyDeclarations(v2Gir.policyDeclarations) } : {}),
    ...(v2Gir.sourceHash !== undefined ? { sourceHash: v2Gir.sourceHash } : {}),
  };
}

// --- 6. Deterministic Canonical GIR v2 SHA-256 Hash ---

function replacerV2(_key, value) {
  if (value === undefined) return undefined;
  if (isMapSnapshot(value)) {
    const plain = {};
    for (const [k, v] of value) plain[String(k)] = v;
    return plain;
  }
  return value;
}

function sortKeysCanonical(value) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(sortKeysCanonical);
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  const out = {};
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    out[k] = sortKeysCanonical(value[k]);
  }
  return out;
}

function canonicaliseGIRV2(v2Gir) {
  const obj = JSON.parse(JSON.stringify(v2Gir, replacerV2));
  delete obj.generatedAt;
  delete obj.girHash;
  if (Array.isArray(obj.linkTable)) {
    obj.linkTable = [...obj.linkTable].sort((a, bItem) => {
      const ka = String(a?.digest ?? a?.name ?? "");
      const kb = String(bItem?.digest ?? bItem?.name ?? "");
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
  }
  if (Array.isArray(obj.regions)) {
    obj.regions = [...obj.regions].sort((a, bItem) => {
      const ka = String(a?.id ?? a?.name ?? "");
      const kb = String(bItem?.id ?? bItem?.name ?? "");
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
  }
  return sortKeysCanonical(obj);
}

export function computeGIRV2Hash(v2Gir) {
  const canonical = canonicaliseGIRV2(v2Gir);
  const json = JSON.stringify(canonical);
  return "sha256:" + createHash("sha256").update(json, "utf8").digest("hex");
}

// --- 7. Slice 85 Always-On Post-Optimization GIR v2 Validator & VerifiedUnit Gate ---

export {
  POST_OPT_WITNESS_KIND,
  VERIFIED_UNIT_BACKEND,
  VERIFIED_UNIT_SCHEMA,
  verifyBackendGirV2Unit,
  verifyReleasedBackendGirV2,
  SLIDE_VOK_GIR_V2_HANDOFF_SCHEMA,
};

export function evaluateSlideVokGirV2Admission(options = {}) {
  return evaluateSlideVokGirV2AdmissionCore({
    ...options,
    reverifyGirV2: options?.reverifyGirV2 ?? validateGirV2ProgramInvariantsK3,
  });
}

export function admitBoundBackendGirV2(options = {}) {
  return admitBoundBackendGirV2Core({
    ...options,
    reverifyGirV2: options?.reverifyGirV2 ?? validateGirV2ProgramInvariantsK3,
  });
}

export function validatePostOptGirV2Rewrite(beforeGirV2, afterGirV2, witnesses, options = {}) {
  return validatePostOptGirV2RewriteCore(beforeGirV2, afterGirV2, witnesses, {
    ...options,
    reverifyGirV2: options?.reverifyGirV2 ?? validateGirV2ProgramInvariantsK3,
  });
}

export function checkPostOptGirV2(pair, file = "input.fungi", options = {}) {
  return checkPostOptGirV2Core(pair, file, {
    ...options,
    reverifyGirV2: options?.reverifyGirV2 ?? validateGirV2ProgramInvariantsK3,
  });
}
