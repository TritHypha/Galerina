// crypto-inventory.mjs - Zero-trust crypto inventory & PQ readiness adapter backed by WASM K3.
import {
  policyComplianceWasm,
  snapshotArray,
  snapshotRecord,
} from "./_k3.mjs";

export const FUNGI_SEC_CIV_001 = "FUNGI-SEC-CIV-001";
export const FUNGI_SEC_CIV_002 = "FUNGI-SEC-CIV-002";
export const FUNGI_SEC_CIV_003 = "FUNGI-SEC-CIV-003";
export const FUNGI_SEC_CIV_004 = "FUNGI-SEC-CIV-004";
export const FUNGI_SEC_CIV_005 = "FUNGI-SEC-CIV-005";

export const CRYPTO_INVENTORY_SCHEMA = "galerina.security.crypto-inventory/v1";

export const CRYPTO_INVENTORY_ALGORITHMS = Object.freeze([
  "3des", "aes-256-gcm", "argon2id", "chacha20-poly1305", "des", "ed25519",
  "md5", "ml-dsa-65", "rc4", "rsa-pkcs1-v1_5", "sha-1", "sha-256", "sha-512", "x25519",
]);

export const CRYPTO_INVENTORY_PURPOSES = Object.freeze([
  "data_encryption", "integrity_digest", "key_agreement", "manifest_signature",
  "other", "package_signature", "password_hashing", "token_signature", "transport",
]);

export const CRYPTO_INVENTORY_STATUSES = Object.freeze([
  "legacy_weak", "post_quantum", "quantum_vulnerable", "symmetric_or_hash", "unassessed",
]);

export const CRYPTO_POLICY_DECISIONS = Object.freeze(["approved", "denied", "review"]);

export const CRYPTO_MIGRATION_PATHS = Object.freeze([
  "hybrid_planned", "none", "not_applicable", "post_quantum_planned",
]);

export const POST_QUANTUM_READINESS_STATES = Object.freeze(["not_assessed", "not_ready", "ready"]);

export const CRYPTO_INVENTORY_FIELDS = Object.freeze([
  "schema", "uses", "postQuantumReadiness", "complete", "diagnostics",
]);

export const CRYPTO_INVENTORY_USE_FIELDS = Object.freeze([
  "purpose", "algorithm", "status", "policyDecision", "hardCoded", "migrationPath",
]);

export const CRYPTO_ALGORITHM_BASELINE_LABELS = Object.freeze({
  "3des": "legacy_weak",
  "aes-256-gcm": "symmetric_or_hash",
  "argon2id": "symmetric_or_hash",
  "chacha20-poly1305": "symmetric_or_hash",
  "des": "legacy_weak",
  "ed25519": "quantum_vulnerable",
  "md5": "legacy_weak",
  "ml-dsa-65": "post_quantum",
  "rc4": "legacy_weak",
  "rsa-pkcs1-v1_5": "legacy_weak",
  "sha-1": "legacy_weak",
  "sha-256": "symmetric_or_hash",
  "sha-512": "symmetric_or_hash",
  "x25519": "quantum_vulnerable",
});

const MAX_USES = 256;
const MAX_KEYS = 16;
const ALGORITHM_SET = new Set(CRYPTO_INVENTORY_ALGORITHMS);
const PURPOSE_SET = new Set(CRYPTO_INVENTORY_PURPOSES);
const STATUS_CODE = new Map([
  ["symmetric_or_hash", 0], ["quantum_vulnerable", 1], ["post_quantum", 2],
  ["legacy_weak", 3], ["unassessed", 4],
]);
const DECISION_CODE = new Map([["approved", 0], ["review", 1], ["denied", 2]]);
const MIGRATION_CODE = new Map([
  ["not_applicable", 0], ["hybrid_planned", 1], ["post_quantum_planned", 2], ["none", 3],
]);
const READINESS_CODE = new Map([["not_ready", 0], ["not_assessed", 1], ["ready", 2]]);
const READY_STATUSES = new Set(["post_quantum", "symmetric_or_hash"]);
const FIELD_SET = new Set([
  "record", "schema", "uses", "postQuantumReadiness", "complete", "diagnostics",
  "purpose", "algorithm", "status", "policyDecision", "hardCoded", "migrationPath",
]);

const diag = (code, message, field) => Object.freeze({ code, severity: "error", message, field });

function requireExactKeys(snap, keys, field, out) {
  const allow = new Set(keys);
  for (const key of snap.values.keys()) {
    if (!allow.has(key)) {
      out.push(diag(FUNGI_SEC_CIV_001, "Record contains an unknown field.", field));
      return false;
    }
  }
  for (const key of keys) {
    if (!snap.values.has(key)) {
      out.push(diag(FUNGI_SEC_CIV_001, "Record is missing a required field.", field));
      return false;
    }
  }
  return true;
}

const USE_REFUSAL_MESSAGES = {
  1: ["Weak algorithm must carry status legacy_weak.", "status"],
  2: ["Status contradicts the algorithm baseline label.", "status"],
  3: ["Weak algorithm use must be denied.", "policyDecision"],
  4: ["Unassessed use must not collapse into approved.", "policyDecision"],
  5: ["Hard-coded crypto choice must be reviewed or denied, not approved.", "hardCoded"],
  6: ["Post-quantum use must carry migration path not_applicable.", "migrationPath"],
  7: ["Vulnerable or weak use must declare a migration path state.", "migrationPath"],
};

function readUse(value, out) {
  const snap = snapshotRecord(value, MAX_KEYS);
  if (!snap.ok) {
    out.push(diag(FUNGI_SEC_CIV_004, "Inventory use must be a closed data object.", "uses"));
    return undefined;
  }
  if (!requireExactKeys(snap, CRYPTO_INVENTORY_USE_FIELDS, "uses", out)) return undefined;
  const purpose = snap.values.get("purpose");
  if (typeof purpose !== "string" || !PURPOSE_SET.has(purpose)) {
    out.push(diag(FUNGI_SEC_CIV_002, "Purpose is outside the closed vocabulary.", "purpose"));
    return undefined;
  }
  const algorithm = snap.values.get("algorithm");
  if (typeof algorithm !== "string" || !ALGORITHM_SET.has(algorithm)) {
    out.push(diag(FUNGI_SEC_CIV_002, "Algorithm is outside the closed vocabulary.", "algorithm"));
    return undefined;
  }
  const status = snap.values.get("status");
  if (typeof status !== "string" || !STATUS_CODE.has(status)) {
    out.push(diag(FUNGI_SEC_CIV_002, "Status is outside the closed vocabulary.", "status"));
    return undefined;
  }
  const policyDecision = snap.values.get("policyDecision");
  if (typeof policyDecision !== "string" || !DECISION_CODE.has(policyDecision)) {
    out.push(diag(FUNGI_SEC_CIV_002, "Policy decision is outside the closed vocabulary.", "policyDecision"));
    return undefined;
  }
  const hardCoded = snap.values.get("hardCoded");
  if (typeof hardCoded !== "boolean") {
    out.push(diag(FUNGI_SEC_CIV_002, "Hard-coded flag must be a boolean.", "hardCoded"));
    return undefined;
  }
  const migrationPath = snap.values.get("migrationPath");
  if (typeof migrationPath !== "string" || !MIGRATION_CODE.has(migrationPath)) {
    out.push(diag(FUNGI_SEC_CIV_002, "Migration path is outside the closed vocabulary.", "migrationPath"));
    return undefined;
  }
  const baseline = CRYPTO_ALGORITHM_BASELINE_LABELS[algorithm];
  const refusalCode = policyComplianceWasm.cryptoInventoryUseRefusalCode(
    STATUS_CODE.get(baseline),
    STATUS_CODE.get(status),
    DECISION_CODE.get(policyDecision),
    hardCoded ? 1 : 0,
    MIGRATION_CODE.get(migrationPath),
  );
  if (refusalCode !== 0) {
    const info = USE_REFUSAL_MESSAGES[refusalCode] ?? ["Status contradicts the algorithm baseline label.", "status"];
    out.push(diag(FUNGI_SEC_CIV_003, info[0], info[1]));
    return undefined;
  }
  return Object.freeze({ purpose, algorithm, status, policyDecision, hardCoded, migrationPath });
}

function snapshotDiagnostics(value, out) {
  const items = snapshotArray(value, MAX_USES);
  if (items === undefined) {
    out.push(diag(FUNGI_SEC_CIV_001, "Diagnostics must be a dense array within bounds.", "diagnostics"));
    return undefined;
  }
  const outDiags = [];
  for (const item of items) {
    const snap = snapshotRecord(item, 8);
    if (!snap.ok) {
      out.push(diag(FUNGI_SEC_CIV_004, "Diagnostic entry must be a closed data object.", "diagnostics"));
      return undefined;
    }
    if (!requireExactKeys(snap, ["code", "severity", "message", "field"], "diagnostics", out)) return undefined;
    const code = snap.values.get("code");
    const severity = snap.values.get("severity");
    const message = snap.values.get("message");
    const field = snap.values.get("field");
    if (
      typeof code !== "string" || code.length === 0 || code.length > 64 ||
      severity !== "error" ||
      typeof message !== "string" || message.length === 0 || message.length > 256 ||
      typeof field !== "string" || !FIELD_SET.has(field)
    ) {
      out.push(diag(FUNGI_SEC_CIV_002, "Diagnostic fields are outside the closed domain.", "diagnostics"));
      return undefined;
    }
    outDiags.push(Object.freeze({ code, severity: "error", message, field }));
  }
  return Object.freeze(outDiags);
}

function fail(out) {
  return Object.freeze({ ok: false, diagnostics: Object.freeze([...out]) });
}

function useKey(u) {
  return `${u.purpose}\0${u.algorithm}`;
}

export function readCryptoInventory(input) {
  const out = [];
  const snap = snapshotRecord(input, MAX_KEYS);
  if (!snap.ok) {
    out.push(diag(FUNGI_SEC_CIV_001, "Crypto inventory must be a closed data object.", "record"));
    return fail(out);
  }
  if (!requireExactKeys(snap, CRYPTO_INVENTORY_FIELDS, "record", out)) return fail(out);
  if (snap.values.get("schema") !== CRYPTO_INVENTORY_SCHEMA) {
    out.push(diag(FUNGI_SEC_CIV_002, "Schema is outside the closed domain.", "schema"));
    return fail(out);
  }
  const rawUses = snapshotArray(snap.values.get("uses"), MAX_USES);
  if (rawUses === undefined) {
    out.push(diag(FUNGI_SEC_CIV_004, "Uses must be a dense array within bounds.", "uses"));
    return fail(out);
  }
  const uses = [];
  for (const item of rawUses) {
    const use = readUse(item, out);
    if (use === undefined) return fail(out);
    const prev = uses[uses.length - 1];
    if (prev !== undefined && !(useKey(prev) < useKey(use))) {
      out.push(diag(FUNGI_SEC_CIV_003, "Uses must be unique and strictly ascending by purpose then algorithm.", "uses"));
      return fail(out);
    }
    uses.push(use);
  }
  const readiness = snap.values.get("postQuantumReadiness");
  if (typeof readiness !== "string" || !READINESS_CODE.has(readiness)) {
    out.push(diag(FUNGI_SEC_CIV_002, "Post-quantum readiness state is outside the closed vocabulary.", "postQuantumReadiness"));
    return fail(out);
  }
  const complete = snap.values.get("complete");
  if (typeof complete !== "boolean") {
    out.push(diag(FUNGI_SEC_CIV_002, "Complete flag must be a boolean.", "complete"));
    return fail(out);
  }
  const allReady = uses.every((u) => READY_STATUSES.has(u.status)) ? 1 : 0;
  if (policyComplianceWasm.cryptoReadinessConsistencyK3(READINESS_CODE.get(readiness), complete ? 1 : 0, uses.length, allReady) !== 1) {
    out.push(diag(
      FUNGI_SEC_CIV_005,
      "Ready declaration requires a complete inventory with only post-quantum or symmetric/hash uses.",
      "postQuantumReadiness",
    ));
    return fail(out);
  }
  const diagnostics = snapshotDiagnostics(snap.values.get("diagnostics"), out);
  if (diagnostics === undefined) return fail(out);
  if (diagnostics.length !== 0) {
    out.push(diag(FUNGI_SEC_CIV_005, "Successful crypto inventory must carry empty diagnostics.", "diagnostics"));
    return fail(out);
  }
  return Object.freeze({
    ok: true,
    value: Object.freeze({
      schema: CRYPTO_INVENTORY_SCHEMA,
      uses: Object.freeze(uses),
      postQuantumReadiness: readiness,
      complete,
      diagnostics,
    }),
  });
}

export function lookupCryptoAlgorithmLabel(algorithm) {
  if (typeof algorithm !== "string" || !ALGORITHM_SET.has(algorithm)) {
    return Object.freeze({
      ok: false,
      diagnostics: Object.freeze([diag(FUNGI_SEC_CIV_005, "Algorithm has no baseline label entry.", "algorithm")]),
    });
  }
  return Object.freeze({ ok: true, value: CRYPTO_ALGORITHM_BASELINE_LABELS[algorithm] });
}
