// policy-contracts.mjs - Zero-trust policy definition, effective policy & conflict adapter backed by WASM K3.
import {
  evalSliceK3,
  isSafeI32,
  policyComplianceWasm,
  snapshotArray,
  snapshotRecord,
  strictlyAscending,
  tokenValidators,
} from "./_k3.mjs";

export const FUNGI_SEC_POL_001 = "FUNGI-SEC-POL-001";
export const FUNGI_SEC_POL_002 = "FUNGI-SEC-POL-002";
export const FUNGI_SEC_POL_003 = "FUNGI-SEC-POL-003";
export const FUNGI_SEC_POL_004 = "FUNGI-SEC-POL-004";
export const FUNGI_SEC_POL_005 = "FUNGI-SEC-POL-005";

export const POLICY_DEFINITION_SCHEMA = "galerina.security.policy-definition/v1";
export const EFFECTIVE_POLICY_SCHEMA = "galerina.security.effective-policy/v1";
export const POLICY_CONFLICT_SCHEMA = "galerina.security.policy-conflict/v1";

export const SECURITY_POLICY_KINDS = Object.freeze(["capability", "data", "effect", "network", "runtime"]);
export const SECURITY_POLICY_DEFAULT_DECISIONS = Object.freeze(["deny"]);
export const SECURITY_EFFECTIVE_DECISIONS = Object.freeze(["abstain", "allow", "deny"]);
export const SECURITY_POLICY_CONFLICT_KINDS = Object.freeze([
  "contradictory_decision", "duplicate_id", "priority_tie", "unknown_reference",
]);

export const POLICY_DEFINITION_FIELDS = Object.freeze([
  "schema", "policyId", "kind", "defaultDecision", "priority", "fieldNames", "diagnostics",
]);
export const EFFECTIVE_POLICY_FIELDS = Object.freeze([
  "schema", "subjectId", "policyId", "decision", "appliedPolicyIds", "complete", "diagnostics",
]);
export const POLICY_CONFLICT_FIELDS = Object.freeze([
  "schema", "conflictId", "kind", "policyIds", "diagnosticCodes", "diagnostics",
]);

const MAX_LIST = 4096;
const MAX_KEYS = 32;
const KIND_SET = new Set(SECURITY_POLICY_KINDS);
const DEFAULT_SET = new Set(SECURITY_POLICY_DEFAULT_DECISIONS);
const DECISION_SET = new Set(SECURITY_EFFECTIVE_DECISIONS);
const CONFLICT_CODE = new Map([
  ["contradictory_decision", 0], ["duplicate_id", 1], ["priority_tie", 2], ["unknown_reference", 3],
]);
const FIELD_SET = new Set([
  "record", "schema", "policyId", "kind", "defaultDecision", "priority", "fieldNames",
  "diagnostics", "subjectId", "decision", "appliedPolicyIds", "complete", "conflictId",
  "policyIds", "diagnosticCodes",
]);

const diag = (code, message, field) => Object.freeze({ code, severity: "error", message, field });

function requireKeysSubset(snap, allowed, required, field, out) {
  const allowSet = new Set(allowed);
  for (const key of snap.values.keys()) {
    if (!allowSet.has(key)) {
      out.push(diag(FUNGI_SEC_POL_001, "Record contains an unknown field.", field));
      return false;
    }
  }
  for (const key of required) {
    if (!snap.values.has(key)) {
      out.push(diag(FUNGI_SEC_POL_001, "Record is missing a required field.", field));
      return false;
    }
  }
  return true;
}

function readIdToken(value, field, out) {
  if (typeof value !== "string" || evalSliceK3(tokenValidators, "isIdToken64K3", value, 64) !== 1) {
    out.push(diag(FUNGI_SEC_POL_002, "Identifier is outside the closed token domain.", field));
    return undefined;
  }
  return value;
}

function readTokenList(value, field, validatorFn, maxBytes, requireNonEmpty, out) {
  const items = snapshotArray(value, MAX_LIST);
  if (items === undefined) {
    out.push(diag(FUNGI_SEC_POL_004, "List must be a dense array within bounds.", field));
    return undefined;
  }
  if (requireNonEmpty && items.length === 0) {
    out.push(diag(FUNGI_SEC_POL_003, "List must be non-empty.", field));
    return undefined;
  }
  const seen = new Set();
  const outList = [];
  for (const item of items) {
    if (typeof item !== "string" || evalSliceK3(tokenValidators, validatorFn, item, maxBytes) !== 1) {
      out.push(diag(FUNGI_SEC_POL_002, "List entry is outside the closed token domain.", field));
      return undefined;
    }
    if (seen.has(item)) {
      out.push(diag(FUNGI_SEC_POL_003, "List entries must be unique.", field));
      return undefined;
    }
    seen.add(item);
    outList.push(item);
  }
  if (!strictlyAscending(outList)) {
    out.push(diag(FUNGI_SEC_POL_002, "List must be strictly ascending.", field));
    return undefined;
  }
  return Object.freeze(outList);
}

function snapshotDiagnostics(value, out) {
  const items = snapshotArray(value, MAX_LIST);
  if (items === undefined) {
    out.push(diag(FUNGI_SEC_POL_001, "Diagnostics must be a dense array within bounds.", "diagnostics"));
    return undefined;
  }
  const outDiags = [];
  for (const item of items) {
    const snap = snapshotRecord(item, 8);
    if (!snap.ok) {
      out.push(diag(FUNGI_SEC_POL_004, "Diagnostic entry must be a closed data object.", "diagnostics"));
      return undefined;
    }
    if (!requireKeysSubset(snap, ["code", "severity", "message", "field"], ["code", "severity", "message", "field"], "diagnostics", out)) {
      return undefined;
    }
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
      out.push(diag(FUNGI_SEC_POL_002, "Diagnostic fields are outside the closed domain.", "diagnostics"));
      return undefined;
    }
    outDiags.push(Object.freeze({ code, severity: "error", message, field }));
  }
  return Object.freeze(outDiags);
}

function fail(out) {
  return Object.freeze({ ok: false, diagnostics: Object.freeze([...out]) });
}

export function readPolicyDefinition(input) {
  const out = [];
  const snap = snapshotRecord(input, MAX_KEYS);
  if (!snap.ok) {
    out.push(diag(FUNGI_SEC_POL_001, "Policy definition must be a closed data object.", "record"));
    return fail(out);
  }
  if (!requireKeysSubset(snap, POLICY_DEFINITION_FIELDS, POLICY_DEFINITION_FIELDS, "record", out)) {
    return fail(out);
  }
  if (snap.values.get("schema") !== POLICY_DEFINITION_SCHEMA) {
    out.push(diag(FUNGI_SEC_POL_002, "Schema is outside the closed domain.", "schema"));
    return fail(out);
  }
  const policyId = readIdToken(snap.values.get("policyId"), "policyId", out);
  if (policyId === undefined) return fail(out);
  const kind = snap.values.get("kind");
  if (typeof kind !== "string" || !KIND_SET.has(kind)) {
    out.push(diag(FUNGI_SEC_POL_002, "Policy kind is outside the closed vocabulary.", "kind"));
    return fail(out);
  }
  const defaultDecision = snap.values.get("defaultDecision");
  if (typeof defaultDecision !== "string" || !DEFAULT_SET.has(defaultDecision)) {
    out.push(diag(FUNGI_SEC_POL_002, "Default decision must be deny.", "defaultDecision"));
    return fail(out);
  }
  const priority = snap.values.get("priority");
  if (!isSafeI32(priority) || policyComplianceWasm.policyPriorityK3(priority) !== 1) {
    out.push(diag(FUNGI_SEC_POL_002, "Priority is outside the closed numeric domain.", "priority"));
    return fail(out);
  }
  const fieldNames = readTokenList(snap.values.get("fieldNames"), "fieldNames", "isFieldName64K3", 64, false, out);
  if (fieldNames === undefined) return fail(out);
  const diagnostics = snapshotDiagnostics(snap.values.get("diagnostics"), out);
  if (diagnostics === undefined) return fail(out);
  if (diagnostics.length !== 0) {
    out.push(diag(FUNGI_SEC_POL_005, "Successful definition must carry empty diagnostics.", "diagnostics"));
    return fail(out);
  }
  return Object.freeze({
    ok: true,
    value: Object.freeze({
      schema: POLICY_DEFINITION_SCHEMA,
      policyId,
      kind,
      defaultDecision,
      priority,
      fieldNames,
      diagnostics,
    }),
  });
}

export function readEffectivePolicy(input) {
  const out = [];
  const snap = snapshotRecord(input, MAX_KEYS);
  if (!snap.ok) {
    out.push(diag(FUNGI_SEC_POL_001, "Effective policy must be a closed data object.", "record"));
    return fail(out);
  }
  if (!requireKeysSubset(snap, EFFECTIVE_POLICY_FIELDS, EFFECTIVE_POLICY_FIELDS, "record", out)) {
    return fail(out);
  }
  if (snap.values.get("schema") !== EFFECTIVE_POLICY_SCHEMA) {
    out.push(diag(FUNGI_SEC_POL_002, "Schema is outside the closed domain.", "schema"));
    return fail(out);
  }
  const subjectId = readIdToken(snap.values.get("subjectId"), "subjectId", out);
  if (subjectId === undefined) return fail(out);
  const policyId = readIdToken(snap.values.get("policyId"), "policyId", out);
  if (policyId === undefined) return fail(out);
  const decision = snap.values.get("decision");
  if (typeof decision !== "string" || !DECISION_SET.has(decision)) {
    out.push(diag(FUNGI_SEC_POL_002, "Effective decision is outside the closed vocabulary.", "decision"));
    return fail(out);
  }
  const appliedPolicyIds = readTokenList(snap.values.get("appliedPolicyIds"), "appliedPolicyIds", "isIdToken64K3", 64, true, out);
  if (appliedPolicyIds === undefined) return fail(out);
  if (policyComplianceWasm.effectivePolicyConsistencyK3(appliedPolicyIds.includes(policyId) ? 1 : 0) !== 1) {
    out.push(diag(FUNGI_SEC_POL_003, "Primary policyId must appear in appliedPolicyIds.", "appliedPolicyIds"));
    return fail(out);
  }
  const complete = snap.values.get("complete");
  if (typeof complete !== "boolean") {
    out.push(diag(FUNGI_SEC_POL_002, "Complete flag must be a boolean.", "complete"));
    return fail(out);
  }
  const diagnostics = snapshotDiagnostics(snap.values.get("diagnostics"), out);
  if (diagnostics === undefined) return fail(out);
  if (diagnostics.length !== 0) {
    out.push(diag(FUNGI_SEC_POL_005, "Successful effective policy must carry empty diagnostics.", "diagnostics"));
    return fail(out);
  }
  return Object.freeze({
    ok: true,
    value: Object.freeze({
      schema: EFFECTIVE_POLICY_SCHEMA,
      subjectId,
      policyId,
      decision,
      appliedPolicyIds,
      complete,
      diagnostics,
    }),
  });
}

export function readPolicyConflict(input) {
  const out = [];
  const snap = snapshotRecord(input, MAX_KEYS);
  if (!snap.ok) {
    out.push(diag(FUNGI_SEC_POL_001, "Policy conflict must be a closed data object.", "record"));
    return fail(out);
  }
  if (!requireKeysSubset(snap, POLICY_CONFLICT_FIELDS, POLICY_CONFLICT_FIELDS, "record", out)) {
    return fail(out);
  }
  if (snap.values.get("schema") !== POLICY_CONFLICT_SCHEMA) {
    out.push(diag(FUNGI_SEC_POL_002, "Schema is outside the closed domain.", "schema"));
    return fail(out);
  }
  const conflictId = readIdToken(snap.values.get("conflictId"), "conflictId", out);
  if (conflictId === undefined) return fail(out);
  const kind = snap.values.get("kind");
  if (typeof kind !== "string" || !CONFLICT_CODE.has(kind)) {
    out.push(diag(FUNGI_SEC_POL_002, "Conflict kind is outside the closed vocabulary.", "kind"));
    return fail(out);
  }
  const policyIds = readTokenList(snap.values.get("policyIds"), "policyIds", "isIdToken64K3", 64, true, out);
  if (policyIds === undefined) return fail(out);
  if (policyComplianceWasm.policyConflictConsistencyK3(CONFLICT_CODE.get(kind), policyIds.length) !== 1) {
    out.push(diag(FUNGI_SEC_POL_003, "Conflict must reference at least two policy ids.", "policyIds"));
    return fail(out);
  }
  const diagnosticCodes = readTokenList(snap.values.get("diagnosticCodes"), "diagnosticCodes", "isDiagCodeK3", 70, false, out);
  if (diagnosticCodes === undefined) return fail(out);
  const diagnostics = snapshotDiagnostics(snap.values.get("diagnostics"), out);
  if (diagnostics === undefined) return fail(out);
  if (diagnostics.length !== 0) {
    out.push(diag(FUNGI_SEC_POL_005, "Successful conflict must carry empty diagnostics.", "diagnostics"));
    return fail(out);
  }
  return Object.freeze({
    ok: true,
    value: Object.freeze({
      schema: POLICY_CONFLICT_SCHEMA,
      conflictId,
      kind,
      policyIds,
      diagnosticCodes,
      diagnostics,
    }),
  });
}
