// capability-contracts.mjs - Zero-trust capability boundary & grant report adapter backed by WASM K3.
import {
  authorityCapabilityWasm,
  evalSliceK3,
  snapshotArray,
  snapshotRecord,
  strictlyAscending,
  tokenValidators,
} from "./_k3.mjs";

export const FUNGI_SEC_CAP_001 = "FUNGI-SEC-CAP-001";
export const FUNGI_SEC_CAP_002 = "FUNGI-SEC-CAP-002";
export const FUNGI_SEC_CAP_003 = "FUNGI-SEC-CAP-003";
export const FUNGI_SEC_CAP_004 = "FUNGI-SEC-CAP-004";
export const FUNGI_SEC_CAP_005 = "FUNGI-SEC-CAP-005";

export const CAPABILITY_BOUNDARY_SCHEMA = "galerina.security.capability-boundary/v1";
export const CAPABILITY_GRANT_REPORT_SCHEMA = "galerina.security.capability-grant-report/v1";

export const CAPABILITY_DEFAULT_EFFECTS = Object.freeze(["deny"]);
export const CAPABILITY_GRANT_DECISIONS = Object.freeze(["abstain", "allow", "deny"]);

export const CAPABILITY_BOUNDARY_FIELDS = Object.freeze([
  "schema", "boundaryId", "subjectId", "admittedCapabilities", "deniedCapabilities",
  "defaultEffect", "diagnostics",
]);

export const CAPABILITY_GRANT_REPORT_FIELDS = Object.freeze([
  "schema", "reportId", "boundaryId", "subjectId", "decision",
  "grantedCapabilities", "refusedCapabilities", "complete", "diagnostics",
]);

const MAX_LIST = 4096;
const MAX_KEYS = 32;
const DEFAULT_SET = new Set(CAPABILITY_DEFAULT_EFFECTS);
const DECISION_CODE = new Map([["abstain", 0], ["allow", 1], ["deny", 2]]);
const FIELD_SET = new Set([
  "record", "schema", "boundaryId", "subjectId", "admittedCapabilities",
  "deniedCapabilities", "defaultEffect", "diagnostics", "reportId",
  "decision", "grantedCapabilities", "refusedCapabilities", "complete",
]);

const diag = (code, message, field) => Object.freeze({ code, severity: "error", message, field });

function requireKeysSubset(snap, allowed, required, field, out) {
  const allowSet = new Set(allowed);
  for (const key of snap.values.keys()) {
    if (!allowSet.has(key)) {
      out.push(diag(FUNGI_SEC_CAP_001, "Record has a key outside the closed shape.", field));
      return false;
    }
  }
  for (const key of required) {
    if (!snap.values.has(key)) {
      out.push(diag(FUNGI_SEC_CAP_001, "Record is missing a required key.", field));
      return false;
    }
  }
  return true;
}

function readIdToken(value, field, out) {
  if (typeof value !== "string" || evalSliceK3(tokenValidators, "isIdToken64K3", value, 64) !== 1) {
    out.push(diag(FUNGI_SEC_CAP_002, "Identifier is outside the closed token domain.", field));
    return undefined;
  }
  return value;
}

function readTokenList(value, field, requireNonEmpty, out) {
  const items = snapshotArray(value, MAX_LIST);
  if (items === undefined) {
    out.push(diag(FUNGI_SEC_CAP_004, "List must be a dense array within bounds.", field));
    return undefined;
  }
  if (requireNonEmpty && items.length === 0) {
    out.push(diag(FUNGI_SEC_CAP_003, "List must be non-empty.", field));
    return undefined;
  }
  const seen = new Set();
  const outList = [];
  for (const item of items) {
    if (typeof item !== "string" || evalSliceK3(tokenValidators, "isIdToken64K3", item, 64) !== 1) {
      out.push(diag(FUNGI_SEC_CAP_002, "List entry is outside the closed token domain.", field));
      return undefined;
    }
    if (seen.has(item)) {
      out.push(diag(FUNGI_SEC_CAP_003, "List entries must be unique.", field));
      return undefined;
    }
    seen.add(item);
    outList.push(item);
  }
  if (!strictlyAscending(outList)) {
    out.push(diag(FUNGI_SEC_CAP_002, "List must be strictly ascending.", field));
    return undefined;
  }
  return Object.freeze(outList);
}

function listsDisjoint(left, right, field, out) {
  const set = new Set(left);
  for (const item of right) {
    if (set.has(item)) {
      out.push(diag(FUNGI_SEC_CAP_003, "Capability lists must be disjoint.", field));
      return false;
    }
  }
  return true;
}

function snapshotDiagnostics(value, out) {
  const items = snapshotArray(value, MAX_LIST);
  if (items === undefined) {
    out.push(diag(FUNGI_SEC_CAP_001, "Diagnostics must be a dense array within bounds.", "diagnostics"));
    return undefined;
  }
  const outDiags = [];
  for (const item of items) {
    const snap = snapshotRecord(item, 8);
    if (!snap.ok) {
      out.push(diag(FUNGI_SEC_CAP_004, "Diagnostic entry must be a closed data object.", "diagnostics"));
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
      out.push(diag(FUNGI_SEC_CAP_002, "Diagnostic fields are outside the closed domain.", "diagnostics"));
      return undefined;
    }
    outDiags.push(Object.freeze({ code, severity: "error", message, field }));
  }
  return Object.freeze(outDiags);
}

function fail(out) {
  return Object.freeze({ ok: false, diagnostics: Object.freeze([...out]) });
}

export function readCapabilityBoundary(input) {
  const out = [];
  const snap = snapshotRecord(input, MAX_KEYS);
  if (!snap.ok) {
    out.push(diag(FUNGI_SEC_CAP_001, "Capability boundary must be a plain data object.", "record"));
    return fail(out);
  }
  if (!requireKeysSubset(snap, CAPABILITY_BOUNDARY_FIELDS, CAPABILITY_BOUNDARY_FIELDS, "record", out)) {
    return fail(out);
  }
  if (snap.values.get("schema") !== CAPABILITY_BOUNDARY_SCHEMA) {
    out.push(diag(FUNGI_SEC_CAP_002, "Schema is outside the closed domain.", "schema"));
    return fail(out);
  }
  const boundaryId = readIdToken(snap.values.get("boundaryId"), "boundaryId", out);
  if (boundaryId === undefined) return fail(out);
  const subjectId = readIdToken(snap.values.get("subjectId"), "subjectId", out);
  if (subjectId === undefined) return fail(out);
  const admitted = readTokenList(snap.values.get("admittedCapabilities"), "admittedCapabilities", false, out);
  if (admitted === undefined) return fail(out);
  const denied = readTokenList(snap.values.get("deniedCapabilities"), "deniedCapabilities", false, out);
  if (denied === undefined) return fail(out);
  if (!listsDisjoint(admitted, denied, "deniedCapabilities", out)) return fail(out);
  const defaultEffect = snap.values.get("defaultEffect");
  if (typeof defaultEffect !== "string" || !DEFAULT_SET.has(defaultEffect)) {
    out.push(diag(FUNGI_SEC_CAP_002, "Default effect must be deny.", "defaultEffect"));
    return fail(out);
  }
  const diagnostics = snapshotDiagnostics(snap.values.get("diagnostics"), out);
  if (diagnostics === undefined) return fail(out);
  if (diagnostics.length !== 0) {
    out.push(diag(FUNGI_SEC_CAP_005, "Successful boundary must carry empty diagnostics.", "diagnostics"));
    return fail(out);
  }
  return Object.freeze({
    ok: true,
    value: Object.freeze({
      schema: CAPABILITY_BOUNDARY_SCHEMA,
      boundaryId,
      subjectId,
      admittedCapabilities: admitted,
      deniedCapabilities: denied,
      defaultEffect: "deny",
      diagnostics,
    }),
  });
}

export function readCapabilityGrantReport(input) {
  const out = [];
  const snap = snapshotRecord(input, MAX_KEYS);
  if (!snap.ok) {
    out.push(diag(FUNGI_SEC_CAP_001, "Capability grant report must be a plain data object.", "record"));
    return fail(out);
  }
  if (!requireKeysSubset(snap, CAPABILITY_GRANT_REPORT_FIELDS, CAPABILITY_GRANT_REPORT_FIELDS, "record", out)) {
    return fail(out);
  }
  if (snap.values.get("schema") !== CAPABILITY_GRANT_REPORT_SCHEMA) {
    out.push(diag(FUNGI_SEC_CAP_002, "Schema is outside the closed domain.", "schema"));
    return fail(out);
  }
  const reportId = readIdToken(snap.values.get("reportId"), "reportId", out);
  if (reportId === undefined) return fail(out);
  const boundaryId = readIdToken(snap.values.get("boundaryId"), "boundaryId", out);
  if (boundaryId === undefined) return fail(out);
  const subjectId = readIdToken(snap.values.get("subjectId"), "subjectId", out);
  if (subjectId === undefined) return fail(out);
  const decisionRaw = snap.values.get("decision");
  if (typeof decisionRaw !== "string" || !DECISION_CODE.has(decisionRaw)) {
    out.push(diag(FUNGI_SEC_CAP_002, "Decision is outside the closed vocabulary.", "decision"));
    return fail(out);
  }
  const granted = readTokenList(snap.values.get("grantedCapabilities"), "grantedCapabilities", false, out);
  if (granted === undefined) return fail(out);
  const refused = readTokenList(snap.values.get("refusedCapabilities"), "refusedCapabilities", false, out);
  if (refused === undefined) return fail(out);
  if (!listsDisjoint(granted, refused, "refusedCapabilities", out)) return fail(out);
  const reason = authorityCapabilityWasm.capabilityGrantRefusalReason(
    DECISION_CODE.get(decisionRaw),
    granted.length,
    refused.length,
  );
  if (reason === 1) {
    out.push(diag(FUNGI_SEC_CAP_003, "Allow decision requires at least one granted capability.", "grantedCapabilities"));
    return fail(out);
  }
  if (reason === 2 || reason !== 0) {
    out.push(diag(FUNGI_SEC_CAP_003, "Deny decision with grants requires refusedCapabilities.", "refusedCapabilities"));
    return fail(out);
  }
  const complete = snap.values.get("complete");
  if (typeof complete !== "boolean") {
    out.push(diag(FUNGI_SEC_CAP_002, "Complete flag must be a boolean.", "complete"));
    return fail(out);
  }
  const diagnostics = snapshotDiagnostics(snap.values.get("diagnostics"), out);
  if (diagnostics === undefined) return fail(out);
  if (diagnostics.length !== 0) {
    out.push(diag(FUNGI_SEC_CAP_005, "Successful grant report must carry empty diagnostics.", "diagnostics"));
    return fail(out);
  }
  return Object.freeze({
    ok: true,
    value: Object.freeze({
      schema: CAPABILITY_GRANT_REPORT_SCHEMA,
      reportId,
      boundaryId,
      subjectId,
      decision: decisionRaw,
      grantedCapabilities: granted,
      refusedCapabilities: refused,
      complete,
      diagnostics,
    }),
  });
}
