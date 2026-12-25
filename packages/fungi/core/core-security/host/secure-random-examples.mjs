// secure-random-examples.mjs - Zero-trust SecureRandom vs Random diagnostic catalog adapter backed by WASM K3.
import {
  policyComplianceWasm,
  snapshotArray,
  snapshotRecord,
} from "./_k3.mjs";

export const FUNGI_SEC_SRN_001 = "FUNGI-SEC-SRN-001";
export const FUNGI_SEC_SRN_002 = "FUNGI-SEC-SRN-002";
export const FUNGI_SEC_SRN_003 = "FUNGI-SEC-SRN-003";
export const FUNGI_SEC_SRN_004 = "FUNGI-SEC-SRN-004";
export const FUNGI_SEC_SRN_005 = "FUNGI-SEC-SRN-005";

export const SECURE_RANDOM_EXAMPLES_SCHEMA = "galerina.security.secure-random-examples/v1";

export const SECURE_RANDOM_PURPOSES = Object.freeze([
  "key", "nonce", "salt", "secret", "token",
]);
export const RANDOMNESS_SOURCES = Object.freeze(["Random", "SecureRandom"]);
export const SECURE_RANDOM_VERDICTS = Object.freeze(["allowed", "denied"]);
export const SECURE_RANDOM_SEVERITIES = Object.freeze(["error", "info"]);
export const SECURE_RANDOM_EXAMPLE_CODES = Object.freeze([
  "example.random.forbidden", "example.secure-random.required",
]);
export const SECURE_RANDOM_EXAMPLES_FIELDS = Object.freeze([
  "schema", "examples", "complete", "diagnostics",
]);
export const SECURE_RANDOM_EXAMPLE_FIELDS = Object.freeze([
  "purpose", "source", "verdict", "severity", "code", "safeMessage",
]);

const MAX_EXAMPLES = 64;
const MAX_KEYS = 16;
const PURPOSE_SET = new Set(SECURE_RANDOM_PURPOSES);
const SOURCE_CODE = new Map([["Random", 0], ["SecureRandom", 1]]);
const VERDICT_CODE = new Map([["allowed", 0], ["denied", 1]]);
const SEVERITY_CODE = new Map([["error", 0], ["info", 1]]);
const CODE_SET = new Set(SECURE_RANDOM_EXAMPLE_CODES);
const FIELD_SET = new Set([
  "record", "schema", "examples", "complete", "diagnostics",
  "purpose", "source", "verdict", "severity", "code", "safeMessage",
]);

const DENIED_MESSAGE = "Random must not be used for secrets, keys, tokens, salts or nonces.";
const ALLOWED_MESSAGE = "SecureRandom is required for security randomness.";

const diag = (code, message, field) => Object.freeze({ code, severity: "error", message, field });

function requireExactKeys(snap, keys, field, out) {
  const allow = new Set(keys);
  for (const key of snap.values.keys()) {
    if (!allow.has(key)) {
      out.push(diag(FUNGI_SEC_SRN_001, "Record contains an unknown field.", field));
      return false;
    }
  }
  for (const key of keys) {
    if (!snap.values.has(key)) {
      out.push(diag(FUNGI_SEC_SRN_001, "Record is missing a required field.", field));
      return false;
    }
  }
  return true;
}

function exampleKey(e) {
  return `${e.purpose}\0${e.source}`;
}

function expectedFor(source) {
  if (source === "Random") {
    return {
      verdict: "denied",
      severity: "error",
      code: "example.random.forbidden",
      safeMessage: DENIED_MESSAGE,
    };
  }
  return {
    verdict: "allowed",
    severity: "info",
    code: "example.secure-random.required",
    safeMessage: ALLOWED_MESSAGE,
  };
}

const REFUSAL_MESSAGES = {
  1: ["Verdict contradicts the SecureRandom versus Random rule.", "verdict"],
  2: ["Severity contradicts the SecureRandom versus Random rule.", "severity"],
  3: ["Example code contradicts the SecureRandom versus Random rule.", "code"],
  4: ["Safe message contradicts the SecureRandom versus Random rule.", "safeMessage"],
};

function readExample(value, out) {
  const snap = snapshotRecord(value, MAX_KEYS);
  if (!snap.ok) {
    out.push(diag(FUNGI_SEC_SRN_004, "Example entry must be a closed data object.", "examples"));
    return undefined;
  }
  if (!requireExactKeys(snap, SECURE_RANDOM_EXAMPLE_FIELDS, "examples", out)) return undefined;
  const purpose = snap.values.get("purpose");
  if (typeof purpose !== "string" || !PURPOSE_SET.has(purpose)) {
    out.push(diag(FUNGI_SEC_SRN_002, "Purpose is outside the closed vocabulary.", "purpose"));
    return undefined;
  }
  const source = snap.values.get("source");
  if (typeof source !== "string" || !SOURCE_CODE.has(source)) {
    out.push(diag(FUNGI_SEC_SRN_002, "Randomness source is outside the closed vocabulary.", "source"));
    return undefined;
  }
  const verdict = snap.values.get("verdict");
  if (typeof verdict !== "string" || !VERDICT_CODE.has(verdict)) {
    out.push(diag(FUNGI_SEC_SRN_002, "Verdict is outside the closed vocabulary.", "verdict"));
    return undefined;
  }
  const severity = snap.values.get("severity");
  if (typeof severity !== "string" || !SEVERITY_CODE.has(severity)) {
    out.push(diag(FUNGI_SEC_SRN_002, "Severity is outside the closed vocabulary.", "severity"));
    return undefined;
  }
  const code = snap.values.get("code");
  if (typeof code !== "string" || !CODE_SET.has(code)) {
    out.push(diag(FUNGI_SEC_SRN_002, "Example code is outside the closed vocabulary.", "code"));
    return undefined;
  }
  const safeMessage = snap.values.get("safeMessage");
  if (typeof safeMessage !== "string" || safeMessage.length === 0 || safeMessage.length > 256) {
    out.push(diag(FUNGI_SEC_SRN_002, "Safe message is outside the closed domain.", "safeMessage"));
    return undefined;
  }
  const expected = expectedFor(source);
  const refusal = policyComplianceWasm.secureRandomExampleRefusalCode(
    SOURCE_CODE.get(source),
    VERDICT_CODE.get(verdict),
    SEVERITY_CODE.get(severity),
    code === expected.code ? 1 : 0,
    safeMessage === expected.safeMessage ? 1 : 0,
  );
  if (refusal !== 0) {
    const info = REFUSAL_MESSAGES[refusal] ?? ["Verdict contradicts the SecureRandom versus Random rule.", "verdict"];
    out.push(diag(FUNGI_SEC_SRN_003, info[0], info[1]));
    return undefined;
  }
  return Object.freeze({ purpose, source, verdict, severity, code, safeMessage });
}

function snapshotDiagnostics(value, out) {
  const items = snapshotArray(value, MAX_EXAMPLES);
  if (items === undefined) {
    out.push(diag(FUNGI_SEC_SRN_001, "Diagnostics must be a dense array within bounds.", "diagnostics"));
    return undefined;
  }
  const outDiags = [];
  for (const item of items) {
    const snap = snapshotRecord(item, 8);
    if (!snap.ok) {
      out.push(diag(FUNGI_SEC_SRN_004, "Diagnostic entry must be a closed data object.", "diagnostics"));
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
      out.push(diag(FUNGI_SEC_SRN_002, "Diagnostic fields are outside the closed domain.", "diagnostics"));
      return undefined;
    }
    outDiags.push(Object.freeze({ code, severity: "error", message, field }));
  }
  return Object.freeze(outDiags);
}

function fail(out) {
  return Object.freeze({ ok: false, diagnostics: Object.freeze([...out]) });
}

export const SECURE_RANDOM_DIAGNOSTIC_EXAMPLES = Object.freeze(
  SECURE_RANDOM_PURPOSES.flatMap((purpose) =>
    RANDOMNESS_SOURCES.map((source) => {
      const expected = expectedFor(source);
      return Object.freeze({
        purpose,
        source,
        verdict: expected.verdict,
        severity: expected.severity,
        code: expected.code,
        safeMessage: expected.safeMessage,
      });
    }),
  ).sort((a, b) => (exampleKey(a) < exampleKey(b) ? -1 : exampleKey(a) > exampleKey(b) ? 1 : 0)),
);

const CATALOG_BY_KEY = new Map(SECURE_RANDOM_DIAGNOSTIC_EXAMPLES.map((e) => [exampleKey(e), e]));

export function readSecureRandomExamples(input) {
  const out = [];
  const snap = snapshotRecord(input, MAX_KEYS);
  if (!snap.ok) {
    out.push(diag(FUNGI_SEC_SRN_001, "SecureRandom examples must be a closed data object.", "record"));
    return fail(out);
  }
  if (!requireExactKeys(snap, SECURE_RANDOM_EXAMPLES_FIELDS, "record", out)) return fail(out);
  if (snap.values.get("schema") !== SECURE_RANDOM_EXAMPLES_SCHEMA) {
    out.push(diag(FUNGI_SEC_SRN_002, "Schema is outside the closed domain.", "schema"));
    return fail(out);
  }
  const raw = snapshotArray(snap.values.get("examples"), MAX_EXAMPLES);
  if (raw === undefined) {
    out.push(diag(FUNGI_SEC_SRN_004, "Examples must be a dense array within bounds.", "examples"));
    return fail(out);
  }
  const examples = [];
  for (const item of raw) {
    const example = readExample(item, out);
    if (example === undefined) return fail(out);
    const prev = examples[examples.length - 1];
    if (prev !== undefined && !(exampleKey(prev) < exampleKey(example))) {
      out.push(diag(FUNGI_SEC_SRN_003, "Examples must be unique and strictly ascending by purpose then source.", "examples"));
      return fail(out);
    }
    examples.push(example);
  }
  const complete = snap.values.get("complete");
  if (typeof complete !== "boolean") {
    out.push(diag(FUNGI_SEC_SRN_002, "Complete flag must be a boolean.", "complete"));
    return fail(out);
  }
  if (complete) {
    if (examples.length !== SECURE_RANDOM_DIAGNOSTIC_EXAMPLES.length) {
      out.push(diag(FUNGI_SEC_SRN_005, "Complete example set must cover the baseline catalog size.", "complete"));
      return fail(out);
    }
    for (let i = 0; i < examples.length; i += 1) {
      const a = examples[i];
      const b = SECURE_RANDOM_DIAGNOSTIC_EXAMPLES[i];
      if (a.purpose !== b.purpose || a.source !== b.source) {
        out.push(diag(FUNGI_SEC_SRN_005, "Complete example set must match the baseline catalog.", "examples"));
        return fail(out);
      }
    }
  }
  const diagnostics = snapshotDiagnostics(snap.values.get("diagnostics"), out);
  if (diagnostics === undefined) return fail(out);
  if (diagnostics.length !== 0) {
    out.push(diag(FUNGI_SEC_SRN_005, "Successful SecureRandom examples must carry empty diagnostics.", "diagnostics"));
    return fail(out);
  }
  return Object.freeze({
    ok: true,
    value: Object.freeze({
      schema: SECURE_RANDOM_EXAMPLES_SCHEMA,
      examples: Object.freeze(examples),
      complete,
      diagnostics,
    }),
  });
}

export function lookupSecureRandomExample(purpose, source) {
  if (typeof purpose !== "string" || !PURPOSE_SET.has(purpose) || typeof source !== "string" || !SOURCE_CODE.has(source)) {
    return Object.freeze({
      ok: false,
      diagnostics: Object.freeze([diag(FUNGI_SEC_SRN_005, "Example has no baseline catalog entry.", "purpose")]),
    });
  }
  const hit = CATALOG_BY_KEY.get(`${purpose}\0${source}`);
  if (hit === undefined) {
    return Object.freeze({
      ok: false,
      diagnostics: Object.freeze([diag(FUNGI_SEC_SRN_005, "Example has no baseline catalog entry.", "purpose")]),
    });
  }
  return Object.freeze({ ok: true, value: hit });
}
