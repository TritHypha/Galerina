// ai-authority-contracts.mjs - Zero-trust AI authority & trust-root modification adapter backed by WASM K3.
import {
  authorityCapabilityWasm,
  evalSliceK3,
  snapshotArray,
  snapshotRecord,
  strictlyAscending,
  tokenValidators,
} from "./_k3.mjs";

export const FUNGI_SEC_ASG_001 = "FUNGI-SEC-ASG-001";
export const FUNGI_SEC_ASG_002 = "FUNGI-SEC-ASG-002";
export const FUNGI_SEC_ASG_003 = "FUNGI-SEC-ASG-003";
export const FUNGI_SEC_ASG_004 = "FUNGI-SEC-ASG-004";
export const FUNGI_SEC_ASG_005 = "FUNGI-SEC-ASG-005";

export const AI_AUTHORITY_REQUEST_SCHEMA = "galerina.security.ai-authority-request/v1";
export const TRUST_ROOT_MODIFICATION_SCHEMA = "galerina.security.trust-root-modification/v1";

export const AI_ACTOR_TYPES = Object.freeze(["human", "service", "ai_agent", "tool"]);
export const AI_AUTHORITY_DECISIONS = Object.freeze(["abstain", "allow", "deny"]);
export const TRUST_ROOT_OPERATIONS = Object.freeze([
  "add_key", "rotate_key", "revoke_key", "replace_root", "set_delegate",
]);
export const TRUST_ROOT_ALLOW_ACTOR_TYPES = Object.freeze(["human", "service"]);

export const AI_AUTHORITY_REQUEST_FIELDS = Object.freeze([
  "schema", "requestId", "actorId", "actorType", "requestedCapabilities",
  "requestedEffects", "decision", "selfGrantAttempt", "complete", "diagnostics",
]);

export const TRUST_ROOT_MODIFICATION_FIELDS = Object.freeze([
  "schema", "modificationId", "actorId", "actorType", "trustRootId",
  "operation", "decision", "externalGovernance", "complete", "diagnostics",
]);

const MAX_LIST = 4096;
const MAX_KEYS = 32;
const ACTOR_CODE = new Map([["human", 0], ["service", 1], ["ai_agent", 2], ["tool", 3]]);
const DECISION_CODE = new Map([["abstain", 0], ["allow", 1], ["deny", 2]]);
const OP_SET = new Set(TRUST_ROOT_OPERATIONS);
const FIELD_SET = new Set([
  "record", "schema", "requestId", "actorId", "actorType",
  "requestedCapabilities", "requestedEffects", "decision", "selfGrantAttempt",
  "complete", "diagnostics", "modificationId", "trustRootId", "operation",
  "externalGovernance",
]);

const diag = (code, message, field) => Object.freeze({ code, severity: "error", message, field });

function requireKeysSubset(snap, allowed, required, field, out) {
  const allowSet = new Set(allowed);
  for (const key of snap.values.keys()) {
    if (!allowSet.has(key)) {
      out.push(diag(FUNGI_SEC_ASG_001, "Record contains an unknown field.", field));
      return false;
    }
  }
  for (const key of required) {
    if (!snap.values.has(key)) {
      out.push(diag(FUNGI_SEC_ASG_001, "Record is missing a required field.", field));
      return false;
    }
  }
  return true;
}

function readIdToken(value, field, out) {
  if (typeof value !== "string" || evalSliceK3(tokenValidators, "isIdToken64K3", value, 64) !== 1) {
    out.push(diag(FUNGI_SEC_ASG_002, "Identifier is outside the closed token domain.", field));
    return undefined;
  }
  return value;
}

function readTokenList(value, field, requireNonEmpty, out) {
  const items = snapshotArray(value, MAX_LIST);
  if (items === undefined) {
    out.push(diag(FUNGI_SEC_ASG_004, "List must be a dense array within bounds.", field));
    return undefined;
  }
  if (requireNonEmpty && items.length === 0) {
    out.push(diag(FUNGI_SEC_ASG_003, "List must be non-empty.", field));
    return undefined;
  }
  const seen = new Set();
  const outList = [];
  for (const item of items) {
    if (typeof item !== "string" || evalSliceK3(tokenValidators, "isIdToken64K3", item, 64) !== 1) {
      out.push(diag(FUNGI_SEC_ASG_002, "List entry is outside the closed token domain.", field));
      return undefined;
    }
    if (seen.has(item)) {
      out.push(diag(FUNGI_SEC_ASG_003, "List entries must be unique.", field));
      return undefined;
    }
    seen.add(item);
    outList.push(item);
  }
  if (!strictlyAscending(outList)) {
    out.push(diag(FUNGI_SEC_ASG_002, "List must be strictly ascending.", field));
    return undefined;
  }
  return Object.freeze(outList);
}

function snapshotDiagnostics(value, out) {
  const items = snapshotArray(value, MAX_LIST);
  if (items === undefined) {
    out.push(diag(FUNGI_SEC_ASG_001, "Diagnostics must be a dense array within bounds.", "diagnostics"));
    return undefined;
  }
  const outDiags = [];
  for (const item of items) {
    const snap = snapshotRecord(item, 8);
    if (!snap.ok) {
      out.push(diag(FUNGI_SEC_ASG_004, "Diagnostic entry must be a closed data object.", "diagnostics"));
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
      out.push(diag(FUNGI_SEC_ASG_002, "Diagnostic fields are outside the closed domain.", "diagnostics"));
      return undefined;
    }
    outDiags.push(Object.freeze({ code, severity: "error", message, field }));
  }
  return Object.freeze(outDiags);
}

function fail(out) {
  return Object.freeze({ ok: false, diagnostics: Object.freeze([...out]) });
}

export function readAiAuthorityRequest(input) {
  const out = [];
  const snap = snapshotRecord(input, MAX_KEYS);
  if (!snap.ok) {
    out.push(diag(FUNGI_SEC_ASG_001, "AI authority request must be a closed data object.", "record"));
    return fail(out);
  }
  if (!requireKeysSubset(snap, AI_AUTHORITY_REQUEST_FIELDS, AI_AUTHORITY_REQUEST_FIELDS, "record", out)) {
    return fail(out);
  }
  if (snap.values.get("schema") !== AI_AUTHORITY_REQUEST_SCHEMA) {
    out.push(diag(FUNGI_SEC_ASG_002, "Schema is outside the closed domain.", "schema"));
    return fail(out);
  }
  const requestId = readIdToken(snap.values.get("requestId"), "requestId", out);
  if (requestId === undefined) return fail(out);
  const actorId = readIdToken(snap.values.get("actorId"), "actorId", out);
  if (actorId === undefined) return fail(out);
  const actorTypeRaw = snap.values.get("actorType");
  if (typeof actorTypeRaw !== "string" || !ACTOR_CODE.has(actorTypeRaw)) {
    out.push(diag(FUNGI_SEC_ASG_002, "Actor type is outside the closed vocabulary.", "actorType"));
    return fail(out);
  }
  const decisionRaw = snap.values.get("decision");
  if (typeof decisionRaw !== "string" || !DECISION_CODE.has(decisionRaw)) {
    out.push(diag(FUNGI_SEC_ASG_002, "Decision is outside the closed vocabulary.", "decision"));
    return fail(out);
  }
  const selfGrantAttempt = snap.values.get("selfGrantAttempt");
  if (typeof selfGrantAttempt !== "boolean") {
    out.push(diag(FUNGI_SEC_ASG_002, "Self-grant flag must be a boolean.", "selfGrantAttempt"));
    return fail(out);
  }
  const decCode = DECISION_CODE.get(decisionRaw);
  const selfGrantFlag = selfGrantAttempt ? 1 : 0;
  if (selfGrantAttempt === true && authorityCapabilityWasm.aiAuthorityRequestConsistencyK3(decCode, selfGrantFlag, 1) !== 1) {
    out.push(diag(FUNGI_SEC_ASG_003, "Self-grant attempt must be recorded as deny.", "decision"));
    return fail(out);
  }
  const requestedCapabilities = readTokenList(
    snap.values.get("requestedCapabilities"),
    "requestedCapabilities",
    decisionRaw === "allow",
    out,
  );
  if (requestedCapabilities === undefined) return fail(out);
  const requestedEffects = readTokenList(snap.values.get("requestedEffects"), "requestedEffects", false, out);
  if (requestedEffects === undefined) return fail(out);
  if (authorityCapabilityWasm.aiAuthorityRequestConsistencyK3(decCode, selfGrantFlag, requestedCapabilities.length > 0 ? 1 : 0) !== 1) {
    out.push(diag(FUNGI_SEC_ASG_003, "Allowed decision cannot be a self-grant.", "selfGrantAttempt"));
    return fail(out);
  }
  const complete = snap.values.get("complete");
  if (typeof complete !== "boolean") {
    out.push(diag(FUNGI_SEC_ASG_002, "Complete flag must be a boolean.", "complete"));
    return fail(out);
  }
  const diagnostics = snapshotDiagnostics(snap.values.get("diagnostics"), out);
  if (diagnostics === undefined) return fail(out);
  if (diagnostics.length !== 0) {
    out.push(diag(FUNGI_SEC_ASG_005, "Successful AI authority request must carry empty diagnostics.", "diagnostics"));
    return fail(out);
  }
  return Object.freeze({
    ok: true,
    value: Object.freeze({
      schema: AI_AUTHORITY_REQUEST_SCHEMA,
      requestId,
      actorId,
      actorType: actorTypeRaw,
      requestedCapabilities,
      requestedEffects,
      decision: decisionRaw,
      selfGrantAttempt,
      complete,
      diagnostics,
    }),
  });
}

export function readTrustRootModification(input) {
  const out = [];
  const snap = snapshotRecord(input, MAX_KEYS);
  if (!snap.ok) {
    out.push(diag(FUNGI_SEC_ASG_001, "Trust-root modification must be a closed data object.", "record"));
    return fail(out);
  }
  if (!requireKeysSubset(snap, TRUST_ROOT_MODIFICATION_FIELDS, TRUST_ROOT_MODIFICATION_FIELDS, "record", out)) {
    return fail(out);
  }
  if (snap.values.get("schema") !== TRUST_ROOT_MODIFICATION_SCHEMA) {
    out.push(diag(FUNGI_SEC_ASG_002, "Schema is outside the closed domain.", "schema"));
    return fail(out);
  }
  const modificationId = readIdToken(snap.values.get("modificationId"), "modificationId", out);
  if (modificationId === undefined) return fail(out);
  const actorId = readIdToken(snap.values.get("actorId"), "actorId", out);
  if (actorId === undefined) return fail(out);
  const actorTypeRaw = snap.values.get("actorType");
  if (typeof actorTypeRaw !== "string" || !ACTOR_CODE.has(actorTypeRaw)) {
    out.push(diag(FUNGI_SEC_ASG_002, "Actor type is outside the closed vocabulary.", "actorType"));
    return fail(out);
  }
  const trustRootId = readIdToken(snap.values.get("trustRootId"), "trustRootId", out);
  if (trustRootId === undefined) return fail(out);
  const operationRaw = snap.values.get("operation");
  if (typeof operationRaw !== "string" || !OP_SET.has(operationRaw)) {
    out.push(diag(FUNGI_SEC_ASG_002, "Operation is outside the closed vocabulary.", "operation"));
    return fail(out);
  }
  const decisionRaw = snap.values.get("decision");
  if (typeof decisionRaw !== "string" || !DECISION_CODE.has(decisionRaw)) {
    out.push(diag(FUNGI_SEC_ASG_002, "Decision is outside the closed vocabulary.", "decision"));
    return fail(out);
  }
  const externalGovernance = snap.values.get("externalGovernance");
  if (typeof externalGovernance !== "boolean") {
    out.push(diag(FUNGI_SEC_ASG_002, "External governance flag must be a boolean.", "externalGovernance"));
    return fail(out);
  }
  const reason = authorityCapabilityWasm.trustRootRefusalReason(
    ACTOR_CODE.get(actorTypeRaw),
    DECISION_CODE.get(decisionRaw),
    externalGovernance ? 1 : 0,
  );
  if (reason === 1) {
    out.push(diag(FUNGI_SEC_ASG_003, "Allow requires external governance evidence.", "externalGovernance"));
    return fail(out);
  }
  if (reason === 2 || reason !== 0) {
    out.push(diag(FUNGI_SEC_ASG_003, "Allow admits only human or service actors.", "actorType"));
    return fail(out);
  }
  const complete = snap.values.get("complete");
  if (typeof complete !== "boolean") {
    out.push(diag(FUNGI_SEC_ASG_002, "Complete flag must be a boolean.", "complete"));
    return fail(out);
  }
  const diagnostics = snapshotDiagnostics(snap.values.get("diagnostics"), out);
  if (diagnostics === undefined) return fail(out);
  if (diagnostics.length !== 0) {
    out.push(diag(FUNGI_SEC_ASG_005, "Successful trust-root modification must carry empty diagnostics.", "diagnostics"));
    return fail(out);
  }
  return Object.freeze({
    ok: true,
    value: Object.freeze({
      schema: TRUST_ROOT_MODIFICATION_SCHEMA,
      modificationId,
      actorId,
      actorType: actorTypeRaw,
      trustRootId,
      operation: operationRaw,
      decision: decisionRaw,
      externalGovernance,
      complete,
      diagnostics,
    }),
  });
}
