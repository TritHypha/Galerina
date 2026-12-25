// owasp-cwe-mapping.mjs - Zero-trust OWASP Top 10 / CWE mapping adapter backed by WASM K3.
import {
  evalSliceK3,
  policyComplianceWasm,
  snapshotArray,
  snapshotRecord,
  tokenValidators,
} from "./_k3.mjs";

export const FUNGI_SEC_OWC_001 = "FUNGI-SEC-OWC-001";
export const FUNGI_SEC_OWC_002 = "FUNGI-SEC-OWC-002";
export const FUNGI_SEC_OWC_003 = "FUNGI-SEC-OWC-003";
export const FUNGI_SEC_OWC_004 = "FUNGI-SEC-OWC-004";
export const FUNGI_SEC_OWC_005 = "FUNGI-SEC-OWC-005";

export const OWASP_CWE_MAPPING_SCHEMA = "galerina.security.owasp-cwe-mapping/v1";
export const OWASP_TOP10_EDITION = "2021";

export const OWASP_TOP10_2021_IDS = Object.freeze([
  "A01:2021", "A02:2021", "A03:2021", "A04:2021", "A05:2021",
  "A06:2021", "A07:2021", "A08:2021", "A09:2021", "A10:2021",
]);

export const OWASP_CWE_MAPPING_STATUSES = Object.freeze(["mapped", "unmapped"]);
export const OWASP_CWE_MAPPING_FIELDS = Object.freeze([
  "schema", "owaspEdition", "entries", "complete", "diagnostics",
]);
export const OWASP_CWE_ENTRY_FIELDS = Object.freeze(["code", "status", "owasp", "cwe"]);

const MAX_ENTRIES = 512;
const MAX_IDS = 16;
const MAX_KEYS = 16;
const OWASP_SET = new Set(OWASP_TOP10_2021_IDS);
const STATUS_CODE = new Map([["mapped", 0], ["unmapped", 1]]);
const FIELD_SET = new Set([
  "record", "schema", "owaspEdition", "entries", "complete", "diagnostics",
  "code", "status", "owasp", "cwe",
]);

const diag = (code, message, field) => Object.freeze({ code, severity: "error", message, field });

function requireExactKeys(snap, keys, field, out) {
  const allow = new Set(keys);
  for (const key of snap.values.keys()) {
    if (!allow.has(key)) {
      out.push(diag(FUNGI_SEC_OWC_001, "Record contains an unknown field.", field));
      return false;
    }
  }
  for (const key of keys) {
    if (!snap.values.has(key)) {
      out.push(diag(FUNGI_SEC_OWC_001, "Record is missing a required field.", field));
      return false;
    }
  }
  return true;
}

function readOwaspList(value, out) {
  const items = snapshotArray(value, MAX_IDS);
  if (items === undefined) {
    out.push(diag(FUNGI_SEC_OWC_004, "OWASP list must be a dense array within bounds.", "owasp"));
    return undefined;
  }
  const list = [];
  for (const item of items) {
    if (typeof item !== "string" || !OWASP_SET.has(item)) {
      out.push(diag(FUNGI_SEC_OWC_002, "OWASP id is outside the closed 2021 set.", "owasp"));
      return undefined;
    }
    const prev = list[list.length - 1];
    if (prev !== undefined && !(prev < item)) {
      out.push(diag(FUNGI_SEC_OWC_003, "OWASP ids must be unique and strictly ascending.", "owasp"));
      return undefined;
    }
    list.push(item);
  }
  return Object.freeze(list);
}

function readCweList(value, out) {
  const items = snapshotArray(value, MAX_IDS);
  if (items === undefined) {
    out.push(diag(FUNGI_SEC_OWC_004, "CWE list must be a dense array within bounds.", "cwe"));
    return undefined;
  }
  const list = [];
  let prev = 0;
  for (const item of items) {
    if (typeof item !== "string" || evalSliceK3(tokenValidators, "isCweTokenK3", item, 10) !== 1) {
      out.push(diag(FUNGI_SEC_OWC_002, "CWE id is outside the closed token format.", "cwe"));
      return undefined;
    }
    const n = evalSliceK3(tokenValidators, "parseCweNumber", item, 10);
    if (!Number.isSafeInteger(n) || n <= prev) {
      out.push(diag(FUNGI_SEC_OWC_003, "CWE ids must be unique and numerically ascending.", "cwe"));
      return undefined;
    }
    prev = n;
    list.push(item);
  }
  return Object.freeze(list);
}

function readEntry(value, out) {
  const snap = snapshotRecord(value, MAX_KEYS);
  if (!snap.ok) {
    out.push(diag(FUNGI_SEC_OWC_004, "Mapping entry must be a closed data object.", "entries"));
    return undefined;
  }
  if (!requireExactKeys(snap, OWASP_CWE_ENTRY_FIELDS, "entries", out)) return undefined;
  const code = snap.values.get("code");
  if (typeof code !== "string" || evalSliceK3(tokenValidators, "isCodeToken128K3", code, 128) !== 1) {
    out.push(diag(FUNGI_SEC_OWC_002, "Diagnostic code is outside the closed token domain.", "code"));
    return undefined;
  }
  const status = snap.values.get("status");
  if (typeof status !== "string" || !STATUS_CODE.has(status)) {
    out.push(diag(FUNGI_SEC_OWC_002, "Mapping status is outside the closed vocabulary.", "status"));
    return undefined;
  }
  const owasp = readOwaspList(snap.values.get("owasp"), out);
  if (owasp === undefined) return undefined;
  const cwe = readCweList(snap.values.get("cwe"), out);
  if (cwe === undefined) return undefined;
  const refusal = policyComplianceWasm.owaspCweEntryRefusalCode(STATUS_CODE.get(status), owasp.length, cwe.length);
  if (refusal === 1) {
    out.push(diag(FUNGI_SEC_OWC_003, "Mapped entry requires at least one CWE id.", "cwe"));
    return undefined;
  }
  if (refusal === 2 || refusal !== 0) {
    out.push(diag(FUNGI_SEC_OWC_003, "Unmapped entry must carry empty OWASP and CWE lists.", "status"));
    return undefined;
  }
  return Object.freeze({ code, status, owasp, cwe });
}

function snapshotDiagnostics(value, out) {
  const items = snapshotArray(value, MAX_ENTRIES);
  if (items === undefined) {
    out.push(diag(FUNGI_SEC_OWC_001, "Diagnostics must be a dense array within bounds.", "diagnostics"));
    return undefined;
  }
  const outDiags = [];
  for (const item of items) {
    const snap = snapshotRecord(item, 8);
    if (!snap.ok) {
      out.push(diag(FUNGI_SEC_OWC_004, "Diagnostic entry must be a closed data object.", "diagnostics"));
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
      out.push(diag(FUNGI_SEC_OWC_002, "Diagnostic fields are outside the closed domain.", "diagnostics"));
      return undefined;
    }
    outDiags.push(Object.freeze({ code, severity: "error", message, field }));
  }
  return Object.freeze(outDiags);
}

function fail(out) {
  return Object.freeze({ ok: false, diagnostics: Object.freeze([...out]) });
}

export function readOwaspCweMapping(input) {
  const out = [];
  const snap = snapshotRecord(input, MAX_KEYS);
  if (!snap.ok) {
    out.push(diag(FUNGI_SEC_OWC_001, "OWASP/CWE mapping must be a closed data object.", "record"));
    return fail(out);
  }
  if (!requireExactKeys(snap, OWASP_CWE_MAPPING_FIELDS, "record", out)) return fail(out);
  if (snap.values.get("schema") !== OWASP_CWE_MAPPING_SCHEMA) {
    out.push(diag(FUNGI_SEC_OWC_002, "Schema is outside the closed domain.", "schema"));
    return fail(out);
  }
  if (snap.values.get("owaspEdition") !== OWASP_TOP10_EDITION) {
    out.push(diag(FUNGI_SEC_OWC_002, "OWASP edition must be 2021.", "owaspEdition"));
    return fail(out);
  }
  const rawEntries = snapshotArray(snap.values.get("entries"), MAX_ENTRIES);
  if (rawEntries === undefined) {
    out.push(diag(FUNGI_SEC_OWC_004, "Entries must be a dense array within bounds.", "entries"));
    return fail(out);
  }
  const entries = [];
  for (const item of rawEntries) {
    const entry = readEntry(item, out);
    if (entry === undefined) return fail(out);
    const prev = entries[entries.length - 1];
    if (prev !== undefined && !(prev.code < entry.code)) {
      out.push(diag(FUNGI_SEC_OWC_003, "Entry codes must be unique and strictly ascending.", "entries"));
      return fail(out);
    }
    entries.push(entry);
  }
  const complete = snap.values.get("complete");
  if (typeof complete !== "boolean") {
    out.push(diag(FUNGI_SEC_OWC_002, "Complete flag must be a boolean.", "complete"));
    return fail(out);
  }
  const diagnostics = snapshotDiagnostics(snap.values.get("diagnostics"), out);
  if (diagnostics === undefined) return fail(out);
  if (diagnostics.length !== 0) {
    out.push(diag(FUNGI_SEC_OWC_005, "Successful OWASP/CWE mapping must carry empty diagnostics.", "diagnostics"));
    return fail(out);
  }
  return Object.freeze({
    ok: true,
    value: Object.freeze({
      schema: OWASP_CWE_MAPPING_SCHEMA,
      owaspEdition: OWASP_TOP10_EDITION,
      entries: Object.freeze(entries),
      complete,
      diagnostics,
    }),
  });
}

function entry(code, status, owasp, cwe) {
  return Object.freeze({ code, status, owasp: Object.freeze(owasp), cwe: Object.freeze(cwe) });
}

export const OWASP_CWE_BASELINE_MAPPING = Object.freeze({
  schema: OWASP_CWE_MAPPING_SCHEMA,
  owaspEdition: OWASP_TOP10_EDITION,
  entries: Object.freeze([
    entry("Galerina_SECURITY_AUTHENTICATED_ENCRYPTION_REQUIRED", "mapped", ["A02:2021", "A08:2021"], ["CWE-353"]),
    entry("Galerina_SECURITY_CRYPTO_KEY_TOO_SMALL", "mapped", ["A02:2021"], ["CWE-326"]),
    entry("Galerina_SECURITY_PERMISSION_DEFAULT_ALLOW", "mapped", ["A01:2021", "A05:2021"], ["CWE-276", "CWE-1188"]),
    entry("Galerina_SECURITY_PERMISSION_DUPLICATE_GRANT", "unmapped", [], []),
    entry("Galerina_SECURITY_PERMISSION_EMPTY_RESOURCE", "mapped", ["A01:2021"], ["CWE-284"]),
    entry("Galerina_SECURITY_PERMISSION_WILDCARD_ALLOW", "mapped", ["A01:2021"], ["CWE-269", "CWE-732"]),
    entry("Galerina_SECURITY_REDACTION_INPUT_TOO_LARGE", "mapped", ["A04:2021"], ["CWE-400"]),
    entry("Galerina_SECURITY_REDACTION_REPLACEMENT_CAN_LEAK_CONTEXT", "mapped", ["A01:2021", "A09:2021"], ["CWE-200", "CWE-532"]),
    entry("Galerina_SECURITY_REDACTION_RULE_INVALID", "unmapped", [], []),
    entry("Galerina_SECURITY_REDACTION_RULE_NAME_EMPTY", "unmapped", [], []),
    entry("Galerina_SECURITY_REDACTION_RULE_UNSAFE_PATTERN", "mapped", [], ["CWE-400", "CWE-1333"]),
    entry("Galerina_SECURITY_WEAK_CRYPTO_ALLOWED", "mapped", ["A02:2021"], ["CWE-327", "CWE-328"]),
  ]),
  complete: true,
  diagnostics: Object.freeze([]),
});

const BASELINE_BY_CODE = new Map(OWASP_CWE_BASELINE_MAPPING.entries.map((e) => [e.code, e]));

export function lookupOwaspCweBaseline(code) {
  if (typeof code !== "string" || evalSliceK3(tokenValidators, "isCodeToken128K3", code, 128) !== 1) {
    return Object.freeze({
      ok: false,
      diagnostics: Object.freeze([diag(FUNGI_SEC_OWC_002, "Diagnostic code is outside the closed token domain.", "code")]),
    });
  }
  const hit = BASELINE_BY_CODE.get(code);
  if (hit === undefined) {
    return Object.freeze({
      ok: false,
      diagnostics: Object.freeze([diag(FUNGI_SEC_OWC_005, "Diagnostic code has no baseline mapping entry.", "code")]),
    });
  }
  return Object.freeze({ ok: true, value: hit });
}
