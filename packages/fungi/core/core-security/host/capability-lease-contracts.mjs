// capability-lease-contracts.mjs - Zero-trust capability lease, attenuation & approver-chain adapter backed by WASM K3.
import {
  authorityCapabilityWasm,
  evalSliceK3,
  isSafeI64,
  snapshotArray,
  snapshotRecord,
  strictlyAscending,
  tokenValidators,
} from "./_k3.mjs";

export const FUNGI_SEC_CLA_001 = "FUNGI-SEC-CLA-001";
export const FUNGI_SEC_CLA_002 = "FUNGI-SEC-CLA-002";
export const FUNGI_SEC_CLA_003 = "FUNGI-SEC-CLA-003";
export const FUNGI_SEC_CLA_004 = "FUNGI-SEC-CLA-004";
export const FUNGI_SEC_CLA_005 = "FUNGI-SEC-CLA-005";

export const CAPABILITY_LEASE_SCHEMA = "galerina.security.capability-lease/v1";
export const CAPABILITY_ATTENUATION_SCHEMA = "galerina.security.capability-attenuation/v1";
export const APPROVER_CHAIN_SCHEMA = "galerina.security.approver-chain/v1";

export const CAPABILITY_LEASE_STATUSES = Object.freeze(["active", "denied", "expired", "revoked"]);
export const CAPABILITY_LEASE_PARENT_NONE = "none";
export const APPROVER_CHAIN_DECISIONS = Object.freeze(["abstain", "allow", "deny"]);

export const CAPABILITY_LEASE_FIELDS = Object.freeze([
  "schema", "leaseId", "boundaryId", "subjectId", "capabilities", "status",
  "issuedAtEpochSec", "expiresAtEpochSec", "parentLeaseId", "diagnostics",
]);

export const CAPABILITY_ATTENUATION_FIELDS = Object.freeze([
  "schema", "attenuationId", "parentLeaseId", "childLeaseId",
  "parentCapabilities", "childCapabilities", "complete", "diagnostics",
]);

export const APPROVER_CHAIN_FIELDS = Object.freeze([
  "schema", "chainId", "leaseId", "subjectId", "approverIds", "decision", "complete", "diagnostics",
]);

const MAX_LIST = 4096;
const MAX_KEYS = 32;
const STATUS_CODE = new Map([["active", 0], ["denied", 1], ["expired", 2], ["revoked", 3]]);
const DECISION_CODE = new Map([["abstain", 0], ["allow", 1], ["deny", 2]]);
const FIELD_SET = new Set([
  "record", "schema", "leaseId", "boundaryId", "subjectId", "capabilities", "status",
  "issuedAtEpochSec", "expiresAtEpochSec", "parentLeaseId", "complete", "diagnostics",
  "attenuationId", "childLeaseId", "parentCapabilities", "childCapabilities",
  "chainId", "approverIds", "decision",
]);

const diag = (code, message, field) => Object.freeze({ code, severity: "error", message, field });

function requireKeysSubset(snap, allowed, required, field, out) {
  const allowSet = new Set(allowed);
  for (const key of snap.values.keys()) {
    if (!allowSet.has(key)) {
      out.push(diag(FUNGI_SEC_CLA_001, "Record contains an unknown field.", field));
      return false;
    }
  }
  for (const key of required) {
    if (!snap.values.has(key)) {
      out.push(diag(FUNGI_SEC_CLA_001, "Record is missing a required field.", field));
      return false;
    }
  }
  return true;
}

function readIdToken(value, field, out) {
  if (typeof value !== "string" || evalSliceK3(tokenValidators, "isIdToken64K3", value, 64) !== 1) {
    out.push(diag(FUNGI_SEC_CLA_002, "Identifier is outside the closed token domain.", field));
    return undefined;
  }
  return value;
}

function readParentLeaseId(value, field, out) {
  if (value === CAPABILITY_LEASE_PARENT_NONE) return value;
  return readIdToken(value, field, out);
}

function readTokenList(value, field, requireNonEmpty, out) {
  const items = snapshotArray(value, MAX_LIST);
  if (items === undefined) {
    out.push(diag(FUNGI_SEC_CLA_004, "List must be a dense array within bounds.", field));
    return undefined;
  }
  if (requireNonEmpty && items.length === 0) {
    out.push(diag(FUNGI_SEC_CLA_003, "List must be non-empty.", field));
    return undefined;
  }
  const seen = new Set();
  const outList = [];
  for (const item of items) {
    if (typeof item !== "string" || evalSliceK3(tokenValidators, "isIdToken64K3", item, 64) !== 1) {
      out.push(diag(FUNGI_SEC_CLA_002, "List entry is outside the closed token domain.", field));
      return undefined;
    }
    if (seen.has(item)) {
      out.push(diag(FUNGI_SEC_CLA_003, "List entries must be unique.", field));
      return undefined;
    }
    seen.add(item);
    outList.push(item);
  }
  if (!strictlyAscending(outList)) {
    out.push(diag(FUNGI_SEC_CLA_002, "List must be strictly ascending.", field));
    return undefined;
  }
  return Object.freeze(outList);
}

function readEpochSec(value, field, out) {
  if (!isSafeI64(value) || authorityCapabilityWasm.leaseEpochBoundsK3(BigInt(value)) !== 1) {
    out.push(diag(FUNGI_SEC_CLA_002, "Epoch second is outside the closed domain.", field));
    return undefined;
  }
  return value;
}

function isSubset(child, parent) {
  const set = new Set(parent);
  return child.every((c) => set.has(c));
}

function snapshotDiagnostics(value, out) {
  const items = snapshotArray(value, MAX_LIST);
  if (items === undefined) {
    out.push(diag(FUNGI_SEC_CLA_001, "Diagnostics must be a dense array within bounds.", "diagnostics"));
    return undefined;
  }
  const outDiags = [];
  for (const item of items) {
    const snap = snapshotRecord(item, 8);
    if (!snap.ok) {
      out.push(diag(FUNGI_SEC_CLA_004, "Diagnostic entry must be a closed data object.", "diagnostics"));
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
      out.push(diag(FUNGI_SEC_CLA_002, "Diagnostic fields are outside the closed domain.", "diagnostics"));
      return undefined;
    }
    outDiags.push(Object.freeze({ code, severity: "error", message, field }));
  }
  return Object.freeze(outDiags);
}

function fail(out) {
  return Object.freeze({ ok: false, diagnostics: Object.freeze([...out]) });
}

export function readCapabilityLease(input) {
  const out = [];
  const snap = snapshotRecord(input, MAX_KEYS);
  if (!snap.ok) {
    out.push(diag(FUNGI_SEC_CLA_001, "Capability lease must be a closed data object.", "record"));
    return fail(out);
  }
  if (!requireKeysSubset(snap, CAPABILITY_LEASE_FIELDS, CAPABILITY_LEASE_FIELDS, "record", out)) {
    return fail(out);
  }
  if (snap.values.get("schema") !== CAPABILITY_LEASE_SCHEMA) {
    out.push(diag(FUNGI_SEC_CLA_002, "Schema is outside the closed domain.", "schema"));
    return fail(out);
  }
  const leaseId = readIdToken(snap.values.get("leaseId"), "leaseId", out);
  if (leaseId === undefined) return fail(out);
  const boundaryId = readIdToken(snap.values.get("boundaryId"), "boundaryId", out);
  if (boundaryId === undefined) return fail(out);
  const subjectId = readIdToken(snap.values.get("subjectId"), "subjectId", out);
  if (subjectId === undefined) return fail(out);
  const statusRaw = snap.values.get("status");
  if (typeof statusRaw !== "string" || !STATUS_CODE.has(statusRaw)) {
    out.push(diag(FUNGI_SEC_CLA_002, "Lease status is outside the closed vocabulary.", "status"));
    return fail(out);
  }
  const capabilities = readTokenList(snap.values.get("capabilities"), "capabilities", false, out);
  if (capabilities === undefined) return fail(out);
  const statusCode = STATUS_CODE.get(statusRaw);
  const capReason = authorityCapabilityWasm.capabilityLeaseRefusalReason(statusCode, capabilities.length, 1, 0);
  if (capReason === 1) {
    out.push(diag(FUNGI_SEC_CLA_003, "Active lease requires at least one capability.", "capabilities"));
    return fail(out);
  }
  if (capReason === 2) {
    out.push(diag(FUNGI_SEC_CLA_003, "Denied lease must carry an empty capability list.", "capabilities"));
    return fail(out);
  }
  const issuedAtEpochSec = readEpochSec(snap.values.get("issuedAtEpochSec"), "issuedAtEpochSec", out);
  if (issuedAtEpochSec === undefined) return fail(out);
  const expiresAtEpochSec = readEpochSec(snap.values.get("expiresAtEpochSec"), "expiresAtEpochSec", out);
  if (expiresAtEpochSec === undefined) return fail(out);
  const expiryOrderOk = authorityCapabilityWasm.leaseEpochOrderK3(BigInt(issuedAtEpochSec), BigInt(expiresAtEpochSec)) === 1 ? 1 : 0;
  if (expiryOrderOk !== 1) {
    out.push(diag(FUNGI_SEC_CLA_003, "Expiry must not precede issue time.", "expiresAtEpochSec"));
    return fail(out);
  }
  const parentLeaseId = readParentLeaseId(snap.values.get("parentLeaseId"), "parentLeaseId", out);
  if (parentLeaseId === undefined) return fail(out);
  const finalReason = authorityCapabilityWasm.capabilityLeaseRefusalReason(
    statusCode,
    capabilities.length,
    expiryOrderOk,
    parentLeaseId === leaseId ? 1 : 0,
  );
  if (finalReason !== 0) {
    out.push(diag(FUNGI_SEC_CLA_003, "Lease cannot be its own parent.", "parentLeaseId"));
    return fail(out);
  }
  const diagnostics = snapshotDiagnostics(snap.values.get("diagnostics"), out);
  if (diagnostics === undefined) return fail(out);
  if (diagnostics.length !== 0) {
    out.push(diag(FUNGI_SEC_CLA_005, "Successful lease must carry empty diagnostics.", "diagnostics"));
    return fail(out);
  }
  return Object.freeze({
    ok: true,
    value: Object.freeze({
      schema: CAPABILITY_LEASE_SCHEMA,
      leaseId,
      boundaryId,
      subjectId,
      capabilities,
      status: statusRaw,
      issuedAtEpochSec,
      expiresAtEpochSec,
      parentLeaseId,
      diagnostics,
    }),
  });
}

export function readCapabilityAttenuation(input) {
  const out = [];
  const snap = snapshotRecord(input, MAX_KEYS);
  if (!snap.ok) {
    out.push(diag(FUNGI_SEC_CLA_001, "Capability attenuation must be a closed data object.", "record"));
    return fail(out);
  }
  if (!requireKeysSubset(snap, CAPABILITY_ATTENUATION_FIELDS, CAPABILITY_ATTENUATION_FIELDS, "record", out)) {
    return fail(out);
  }
  if (snap.values.get("schema") !== CAPABILITY_ATTENUATION_SCHEMA) {
    out.push(diag(FUNGI_SEC_CLA_002, "Schema is outside the closed domain.", "schema"));
    return fail(out);
  }
  const attenuationId = readIdToken(snap.values.get("attenuationId"), "attenuationId", out);
  if (attenuationId === undefined) return fail(out);
  const parentLeaseId = readIdToken(snap.values.get("parentLeaseId"), "parentLeaseId", out);
  if (parentLeaseId === undefined) return fail(out);
  const childLeaseId = readIdToken(snap.values.get("childLeaseId"), "childLeaseId", out);
  if (childLeaseId === undefined) return fail(out);
  if (authorityCapabilityWasm.capabilityAttenuationConsistencyK3(parentLeaseId === childLeaseId ? 1 : 0, 1) !== 1) {
    out.push(diag(FUNGI_SEC_CLA_003, "Parent and child lease ids must differ.", "childLeaseId"));
    return fail(out);
  }
  const parentCapabilities = readTokenList(snap.values.get("parentCapabilities"), "parentCapabilities", false, out);
  if (parentCapabilities === undefined) return fail(out);
  const childCapabilities = readTokenList(snap.values.get("childCapabilities"), "childCapabilities", false, out);
  if (childCapabilities === undefined) return fail(out);
  if (authorityCapabilityWasm.capabilityAttenuationConsistencyK3(0, isSubset(childCapabilities, parentCapabilities) ? 1 : 0) !== 1) {
    out.push(diag(FUNGI_SEC_CLA_003, "Child capabilities must be a subset of parent capabilities.", "childCapabilities"));
    return fail(out);
  }
  const complete = snap.values.get("complete");
  if (typeof complete !== "boolean") {
    out.push(diag(FUNGI_SEC_CLA_002, "Complete flag must be a boolean.", "complete"));
    return fail(out);
  }
  const diagnostics = snapshotDiagnostics(snap.values.get("diagnostics"), out);
  if (diagnostics === undefined) return fail(out);
  if (diagnostics.length !== 0) {
    out.push(diag(FUNGI_SEC_CLA_005, "Successful attenuation must carry empty diagnostics.", "diagnostics"));
    return fail(out);
  }
  return Object.freeze({
    ok: true,
    value: Object.freeze({
      schema: CAPABILITY_ATTENUATION_SCHEMA,
      attenuationId,
      parentLeaseId,
      childLeaseId,
      parentCapabilities,
      childCapabilities,
      complete,
      diagnostics,
    }),
  });
}

export function readApproverChain(input) {
  const out = [];
  const snap = snapshotRecord(input, MAX_KEYS);
  if (!snap.ok) {
    out.push(diag(FUNGI_SEC_CLA_001, "Approver chain must be a closed data object.", "record"));
    return fail(out);
  }
  if (!requireKeysSubset(snap, APPROVER_CHAIN_FIELDS, APPROVER_CHAIN_FIELDS, "record", out)) {
    return fail(out);
  }
  if (snap.values.get("schema") !== APPROVER_CHAIN_SCHEMA) {
    out.push(diag(FUNGI_SEC_CLA_002, "Schema is outside the closed domain.", "schema"));
    return fail(out);
  }
  const chainId = readIdToken(snap.values.get("chainId"), "chainId", out);
  if (chainId === undefined) return fail(out);
  const leaseId = readIdToken(snap.values.get("leaseId"), "leaseId", out);
  if (leaseId === undefined) return fail(out);
  const subjectId = readIdToken(snap.values.get("subjectId"), "subjectId", out);
  if (subjectId === undefined) return fail(out);
  const decisionRaw = snap.values.get("decision");
  if (typeof decisionRaw !== "string" || !DECISION_CODE.has(decisionRaw)) {
    out.push(diag(FUNGI_SEC_CLA_002, "Decision is outside the closed vocabulary.", "decision"));
    return fail(out);
  }
  const approverIds = readTokenList(snap.values.get("approverIds"), "approverIds", decisionRaw === "allow", out);
  if (approverIds === undefined) return fail(out);
  if (authorityCapabilityWasm.approverChainConsistencyK3(DECISION_CODE.get(decisionRaw), approverIds.length) !== 1) {
    out.push(diag(FUNGI_SEC_CLA_003, "List must be non-empty.", "approverIds"));
    return fail(out);
  }
  const complete = snap.values.get("complete");
  if (typeof complete !== "boolean") {
    out.push(diag(FUNGI_SEC_CLA_002, "Complete flag must be a boolean.", "complete"));
    return fail(out);
  }
  const diagnostics = snapshotDiagnostics(snap.values.get("diagnostics"), out);
  if (diagnostics === undefined) return fail(out);
  if (diagnostics.length !== 0) {
    out.push(diag(FUNGI_SEC_CLA_005, "Successful approver chain must carry empty diagnostics.", "diagnostics"));
    return fail(out);
  }
  return Object.freeze({
    ok: true,
    value: Object.freeze({
      schema: APPROVER_CHAIN_SCHEMA,
      chainId,
      leaseId,
      subjectId,
      approverIds,
      decision: decisionRaw,
      complete,
      diagnostics,
    }),
  });
}
