// core-reports.mjs - ESM host adapter for Galerina Core Reports
// (@galerina/core-reports, Stage 4 Batch 8).
//
// Decision policies live in pure .fungi modules compiled to zero-import WASM
// under ../wasm/. This adapter observes host values, passes binary flags
// (0 or 1) into the WASM policies, and rebuilds the exact public API shapes,
// diagnostics, and edge-case semantics of packages-ts/galerina-core-reports.
// Hostile getters that throw are contained exactly as the TypeScript oracle
// contains them.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");

function loadWasm(name) {
    const bytes = fs.readFileSync(path.join(WASM_DIR, name + ".wasm"));
    const mod = new WebAssembly.Module(bytes);
    if (WebAssembly.Module.imports(mod).length !== 0) {
        throw new Error(name + ".wasm must have 0 imports");
    }
    return new WebAssembly.Instance(mod).exports;
}

const statusWasm = loadWasm("reports_status_policy");
const auditWasm = loadWasm("reports_audit_admission");
const contractWasm = loadWasm("reports_contract_admission");

export const wasmModules = Object.freeze({
    statusPolicy: statusWasm,
    auditAdmission: auditWasm,
    contractAdmission: contractWasm,
});

const bit = (value) => (value ? 1 : 0);


// ---- shared/audit-status.ts ----
// RuntimeAuditStatus (TODO pass, Grok 2026-10-05; owner may revisit).
const RUNTIME_AUDIT_STATUSES = Object.freeze(["allowed", "denied", "warning", "error", "executed", "verified"]);
const RUNTIME_AUDIT_STATUSES_V01 = Object.freeze(["started", "running", "completed", "denied", "failed", "fallback", "deferred"]);

// ---- shared/audit-reference.ts ----
// RuntimeAuditReference (TODO pass, Grok 2026-10-05; owner may revisit).
const RUNTIME_AUDIT_REFERENCE_TYPES = Object.freeze(["proof", "denial", "evidence", "manifest", "policy"]);
function isRuntimeAuditReference(value) {
    if (typeof value !== "object" || value === null || Array.isArray(value))
        return false;
    const r = value;
    return Object.keys(r).length === 2 && typeof r.type === "string" && RUNTIME_AUDIT_REFERENCE_TYPES.includes(r.type) && isAuditId(r.id);
}
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
/** Ids: 1..128 chars of [A-Za-z0-9._:-], starting alphanumeric. */
function isAuditId(value) {
    return typeof value === "string" && ID.test(value);
}
/** ISO-8601 UTC timestamps only ("...Z"), and they must parse. */
function isAuditTimestamp(value) {
    return typeof value === "string" && ISO_UTC.test(value) && Number.isFinite(Date.parse(value));
}

// ---- shared/report-codes.ts ----
// FUNGI-REPORT / FUNGI-PROOF / FUNGI-DENIAL / FUNGI-EVIDENCE registries
// (TODO pass, Grok 2026-10-05; owner may revisit: meanings are this pass's proposal).
const freeze = (entries) => Object.freeze(entries.map((e) => Object.freeze({ ...e })));
const FUNGI_REPORT_CODES = freeze([
    { code: "FUNGI-REPORT-001", meaning: "Audit event schemaVersion is not galerina.runtime.audit.v1." },
    { code: "FUNGI-REPORT-002", meaning: "Audit event required field missing or invalid (id, category, status, message, runtime)." },
    { code: "FUNGI-REPORT-003", meaning: "Audit timestamp is not an ISO-8601 UTC timestamp." },
    { code: "FUNGI-REPORT-004", meaning: "Audit event contains secret material (sk_live_/sk_test_ keys, Bearer tokens, private keys)." },
    { code: "FUNGI-REPORT-005", meaning: "Audit metadata or references are malformed (non-string metadata value, bad reference, size limit)." },
]);
const FUNGI_PROOF_CODES = freeze([
    { code: "FUNGI-PROOF-001", meaning: "Execution proof schemaVersion is not galerina.proof.v1." },
    { code: "FUNGI-PROOF-002", meaning: "Execution proof id or generatedAt is invalid." },
    { code: "FUNGI-PROOF-003", meaning: "A proof hash is not 64 lowercase hex characters, or a hash field is missing or extra." },
    { code: "FUNGI-PROOF-004", meaning: "A proof input could not be read; the proof does not validate." },
    { code: "FUNGI-PROOF-005", meaning: "A recomputed hash does not match the proof." },
]);
const FUNGI_DENIAL_CODES = freeze([
    { code: "FUNGI-DENIAL-001", meaning: "Denial report schemaVersion is not galerina.denial.v1." },
    { code: "FUNGI-DENIAL-002", meaning: "Denial category is not one of effect|capability|boundary|secret|network|policy." },
    { code: "FUNGI-DENIAL-003", meaning: "Denial required field missing or invalid (denialId, timestamp, reason, runtimeId, diagnostics, references)." },
    { code: "FUNGI-DENIAL-004", meaning: "Denial report contains secret material." },
]);
const FUNGI_EVIDENCE_CODES = freeze([
    { code: "FUNGI-EVIDENCE-001", meaning: "Evidence schemaVersion is not galerina.evidence.v1." },
    { code: "FUNGI-EVIDENCE-002", meaning: "Evidence field missing or invalid, or contradictory (an effect allowed that was neither declared nor inferred)." },
    { code: "FUNGI-EVIDENCE-003", meaning: "Duplicate evidenceId within one runtime evidence document." },
    { code: "FUNGI-EVIDENCE-004", meaning: "Evidence contains secret material." },
]);

// ---- audit/audit-runtime.ts ----
// RuntimeAuditRuntime (TODO pass, Grok 2026-10-05; owner may revisit).
const REPORT_RUNTIME_TARGETS = Object.freeze(["cpu", "node", "wasm", "browser-wasm", "wasi", "gpu", "optical_io", "photonic", "native", "serverless", "edge"]);

// ---- audit/audit-redaction.ts ----
// Conservative secret-material screening for audit artefacts; acceptance is not proof that data is secret-free.
// Audit logs store hashes, status flags, presence checks and capability names only.
const SECRET_PATTERNS = Object.freeze([
    /sk_(?:live|test)_[A-Za-z0-9]/,
    /\bBearer\s+[A-Za-z0-9._~+/-]{8,}/i,
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
]);
const MAX_DEPTH = 16;
const SENSITIVE_FIELD_PARTS = new Set([
    "password",
    "passwd",
    "passphrase",
    "secret",
    "token",
    "credential",
    "credentials",
    "authorization",
    "bearer",
    "cookie",
    "session",
    "refresh",
    "jwt",
    "otp",
    "pin",
    "nonce",
    "csrf",
    "seed",
]);
const NON_SECRET_FIELD_SUFFIXES = new Set([
    "count",
    "length",
    "present",
    "configured",
    "exists",
    "status",
]);
function isSensitiveFieldName(name, value) {
    const parts = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    if (parts.length === 0)
        return false;
    if (parts.length === 2 && parts[0] === "cookie" && parts[1] === "name" && typeof value === "string")
        return false;
    if (parts.length === 2 && parts[0] === "refresh" && parts[1] === "interval" &&
        (typeof value === "string" || typeof value === "number"))
        return false;
    const suffix = parts[parts.length - 1];
    if ((typeof value === "boolean" || typeof value === "number") && NON_SECRET_FIELD_SUFFIXES.has(suffix))
        return false;
    return parts.some((part) => SENSITIVE_FIELD_PARTS.has(part)) ||
        (parts.includes("connection") && parts.includes("string")) ||
        ((parts.includes("api") || parts.includes("access") || parts.includes("private") || parts.includes("client") ||
            parts.includes("signing") || parts.includes("encryption") || parts.includes("master")) &&
            parts.some((part) => part === "key" || part === "keys"));
}
/** True when any string reachable in `value` (keys included) looks like secret material. Over-deep or cyclic input counts as unsafe. */
function containsSecretMaterial(value, depth = 0, seen = new WeakSet()) {
    if (typeof value === "string")
        return SECRET_PATTERNS.some((p) => p.test(value));
    if (typeof value !== "object" || value === null)
        return false;
    if (depth >= MAX_DEPTH || seen.has(value))
        return true;
    seen.add(value);
    try {
        const isArray = Array.isArray(value);
        if (!isArray) {
            const prototype = Object.getPrototypeOf(value);
            if (prototype !== Object.prototype && prototype !== null)
                return true;
        }
        const descriptors = Object.getOwnPropertyDescriptors(value);
        return Reflect.ownKeys(descriptors).some((key) => {
            if (typeof key !== "string")
                return true;
            const descriptor = descriptors[key];
            if (!("value" in descriptor))
                return true;
            const item = descriptor.value;
            return (isSensitiveFieldName(key, item) && item !== null && item !== undefined) ||
                containsSecretMaterial(key, depth + 1, seen) ||
                containsSecretMaterial(item, depth + 1, seen);
        });
    }
    catch {
        return true;
    }
}
const AUDIT_REDACTED = "[REDACTED]";
/** Returns the string, or the redaction marker when it carries secret material. */
function redactAuditText(text) {
    return auditWasm.secretMaterialVerdictK3(bit(containsSecretMaterial(text))) !== -1 ? AUDIT_REDACTED : text;
}

// ---- audit/audit-events.ts ----
// RuntimeAuditEvent v0.2 (TODO pass, Grok 2026-10-05; owner may revisit).
const RUNTIME_AUDIT_CATEGORIES = Object.freeze(["effect", "capability", "boundary", "secret", "network", "policy", "denial", "proof"]);
const EVENT_KEYS = ["schemaVersion", "eventId", "timestamp", "category", "status", "message", "runtime", "effect", "capability", "destination", "references", "metadata"];
const RUNTIME_KEYS = ["runtimeId", "environment", "target", "processId", "region"];
const AUDIT_MESSAGE_MAX = 2048;
const AUDIT_METADATA_MAX_KEYS = 32;
const isRecord = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const shortText = (v, max = 256) => typeof v === "string" && v.length > 0 && v.length <= max;
function validateRuntimeAuditEvent(event) {
    const out = [];
    const add = (code, message, path) => { out.push(Object.freeze({ code, severity: "error", message, path })); };
    if (auditWasm.recordShapeVerdictK3(bit(isRecord(event))) !== 1) {
        add("FUNGI-REPORT-002", "Audit event must be a plain record.", "event");
        return Object.freeze(out);
    }
    for (const key of Object.keys(event))
        if (!EVENT_KEYS.includes(key))
            add("FUNGI-REPORT-002", `Unknown audit event field ${key}.`, key);
    if (event.schemaVersion !== "galerina.runtime.audit.v1")
        add("FUNGI-REPORT-001", "schemaVersion must be galerina.runtime.audit.v1.", "schemaVersion");
    if (auditWasm.scalarValidityVerdictK3(bit(isAuditId(event.eventId))) !== 1)
        add("FUNGI-REPORT-002", "eventId is invalid.", "eventId");
    if (auditWasm.scalarValidityVerdictK3(bit(isAuditTimestamp(event.timestamp))) !== 1)
        add("FUNGI-REPORT-003", "timestamp must be ISO-8601 UTC.", "timestamp");
    if (auditWasm.closedSetVerdictK3(bit(typeof event.category === "string"), bit(typeof event.category === "string" && RUNTIME_AUDIT_CATEGORIES.includes(event.category))) !== 1)
        add("FUNGI-REPORT-002", "category is invalid.", "category");
    if (auditWasm.closedSetVerdictK3(bit(typeof event.status === "string"), bit(typeof event.status === "string" && RUNTIME_AUDIT_STATUSES.includes(event.status))) !== 1)
        add("FUNGI-REPORT-002", "status must be a v0.2 RuntimeAuditStatus.", "status");
    if (!shortText(event.message, AUDIT_MESSAGE_MAX))
        add("FUNGI-REPORT-002", `message must be 1..${AUDIT_MESSAGE_MAX} characters.`, "message");
    const rt = event.runtime;
    if (auditWasm.recordShapeVerdictK3(bit(isRecord(rt))) !== 1)
        add("FUNGI-REPORT-002", "runtime must be a plain record.", "runtime");
    else {
        for (const key of Object.keys(rt))
            if (!RUNTIME_KEYS.includes(key))
                add("FUNGI-REPORT-002", `Unknown runtime field ${key}.`, `runtime.${key}`);
        if (auditWasm.scalarValidityVerdictK3(bit(isAuditId(rt.runtimeId))) !== 1)
            add("FUNGI-REPORT-002", "runtime.runtimeId is invalid.", "runtime.runtimeId");
        if (!shortText(rt.environment))
            add("FUNGI-REPORT-002", "runtime.environment is required.", "runtime.environment");
        if (auditWasm.closedSetVerdictK3(bit(typeof rt.target === "string"), bit(typeof rt.target === "string" && REPORT_RUNTIME_TARGETS.includes(rt.target))) !== 1)
            add("FUNGI-REPORT-002", "runtime.target is invalid.", "runtime.target");
        if (!shortText(rt.processId))
            add("FUNGI-REPORT-002", "runtime.processId is required.", "runtime.processId");
        if (auditWasm.optionalFieldCode(bit("region" in rt), bit(!("region" in rt) || shortText(rt.region))) === -1)
            add("FUNGI-REPORT-002", "runtime.region must be a short string when present.", "runtime.region");
    }
    for (const key of ["effect", "capability", "destination"]) {
        if (key in event && !shortText(event[key], 512))
            add("FUNGI-REPORT-002", `${key} must be a non-empty short string when present.`, key);
    }
    if ("references" in event && (!Array.isArray(event.references) || !event.references.every(isRuntimeAuditReference)))
        add("FUNGI-REPORT-005", "references must be RuntimeAuditReference values.", "references");
    if ("metadata" in event) {
        const md = event.metadata;
        if (!isRecord(md) || Object.keys(md).length > AUDIT_METADATA_MAX_KEYS || !Object.values(md).every((v) => typeof v === "string" && v.length <= 512)) {
            add("FUNGI-REPORT-005", `metadata must be at most ${AUDIT_METADATA_MAX_KEYS} string values of up to 512 characters.`, "metadata");
        }
    }
    if (auditWasm.secretMaterialVerdictK3(bit(containsSecretMaterial(event))) !== -1)
        add("FUNGI-REPORT-004", "Audit event contains secret material.", "event");
    return Object.freeze(out);
}

// ---- audit/audit-validator.ts ----
// validateAuditSafety (TODO pass, Grok 2026-10-05; owner may revisit).
/** Rejects (false) events that carry raw secrets: sk_live_/sk_test_ keys, Bearer tokens, private-key blocks; anywhere, keys included. */
function validateAuditSafety(event) {
    return auditWasm.auditSafetyVerdictK3(bit(containsSecretMaterial(event))) === 1;
}

// ---- audit/audit-jsonl.ts ----
// JSONL serialisation and append (TODO pass, Grok 2026-10-05; owner may revisit).
// This package performs no I/O: appendAuditEvent hands one complete line to an injected
// appender (for example a wrapper over fs.promises.appendFile with flag "a").
const ORDER = ["schemaVersion", "eventId", "timestamp", "category", "status", "message", "runtime", "effect", "capability", "destination", "references", "metadata"];
const RUNTIME_ORDER = ["runtimeId", "environment", "target", "processId", "region"];
function ordered(source, keys) {
    const out = {};
    for (const key of keys)
        if (key in source)
            out[key] = source[key];
    return out;
}
/** One JSONL line (no trailing newline) in canonical key order. Throws on an invalid or unsafe event. */
function serializeAuditEvent(event) {
    const diagnostics = validateRuntimeAuditEvent(event);
    if (auditWasm.problemFreeVerdictK3(bit(diagnostics.length > 0)) !== 1) {
        throw new Error(`${diagnostics[0]?.code ?? "FUNGI-REPORT-002"}: audit event refused (${diagnostics.map((d) => d.code).join(", ")}).`);
    }
    const record = ordered(event, ORDER);
    record.runtime = ordered(event.runtime, RUNTIME_ORDER);
    if (event.metadata !== undefined) {
        const md = {};
        for (const key of Object.keys(event.metadata).sort())
            md[key] = event.metadata[key];
        record.metadata = md;
    }
    return JSON.stringify(record);
}
/** Validates and serialises first, then appends exactly one "\n"-terminated line. Nothing is written for a refused event. */
async function appendAuditEvent(event, filePath, append) {
    if (auditWasm.auditPathVerdictK3(bit(typeof filePath === "string"), bit(typeof filePath === "string" && filePath.length > 0), bit(typeof filePath === "string" && filePath.includes("\0"))) !== 1)
        throw new Error("FUNGI-REPORT-005: audit file path is invalid.");
    const line = serializeAuditEvent(event);
    await append(filePath, `${line}\n`);
}

// ---- denials/denial-report.ts ----
// DenialReport v0.2 (TODO pass, Grok 2026-10-05; owner may revisit).
// Named DenialReport so no v0.1 consumer type is silently replaced.
const DENIAL_CATEGORIES = Object.freeze(["effect", "capability", "boundary", "secret", "network", "policy"]);

// ---- denials/denial-validator.ts ----
// Denial validation (TODO pass, Grok 2026-10-05; owner may revisit).
const KEYS = ["schemaVersion", "denialId", "timestamp", "category", "reason", "policyId", "runtimeId", "effect", "capability", "destination", "diagnostics", "references"];
const text = (v, max = 512) => typeof v === "string" && v.length > 0 && v.length <= max;
function validateDenialReport(report) {
    const out = [];
    const add = (code, message, path) => { out.push(Object.freeze({ code, severity: "error", message, path })); };
    if (auditWasm.recordShapeVerdictK3(bit(typeof report === "object" && report !== null && !Array.isArray(report))) !== 1) {
        add("FUNGI-DENIAL-003", "Denial report must be a plain record.", "denial");
        return Object.freeze(out);
    }
    const d = report;
    for (const key of Object.keys(d))
        if (!KEYS.includes(key))
            add("FUNGI-DENIAL-003", `Unknown denial field ${key}.`, key);
    if (d.schemaVersion !== "galerina.denial.v1")
        add("FUNGI-DENIAL-001", "schemaVersion must be galerina.denial.v1.", "schemaVersion");
    if (auditWasm.closedSetVerdictK3(bit(typeof d.category === "string"), bit(typeof d.category === "string" && DENIAL_CATEGORIES.includes(d.category))) !== 1)
        add("FUNGI-DENIAL-002", "category is invalid.", "category");
    if (auditWasm.scalarValidityVerdictK3(bit(isAuditId(d.denialId))) !== 1)
        add("FUNGI-DENIAL-003", "denialId is invalid.", "denialId");
    if (auditWasm.scalarValidityVerdictK3(bit(isAuditTimestamp(d.timestamp))) !== 1)
        add("FUNGI-DENIAL-003", "timestamp must be ISO-8601 UTC.", "timestamp");
    if (!text(d.reason, 2048))
        add("FUNGI-DENIAL-003", "reason is required.", "reason");
    if (auditWasm.scalarValidityVerdictK3(bit(isAuditId(d.runtimeId))) !== 1)
        add("FUNGI-DENIAL-003", "runtimeId is invalid.", "runtimeId");
    if (auditWasm.optionalFieldCode(bit("policyId" in d), bit(!("policyId" in d) || isAuditId(d.policyId))) === -1)
        add("FUNGI-DENIAL-003", "policyId is invalid when present.", "policyId");
    for (const key of ["effect", "capability", "destination"])
        if (key in d && !text(d[key]))
            add("FUNGI-DENIAL-003", `${key} must be a non-empty short string when present.`, key);
    if (!Array.isArray(d.diagnostics) || !d.diagnostics.every((x) => text(x, 64)))
        add("FUNGI-DENIAL-003", "diagnostics must be a list of diagnostic codes.", "diagnostics");
    if (!Array.isArray(d.references) || !d.references.every(isRuntimeAuditReference))
        add("FUNGI-DENIAL-003", "references must be RuntimeAuditReference values.", "references");
    if (auditWasm.secretMaterialVerdictK3(bit(containsSecretMaterial(d))) !== -1)
        add("FUNGI-DENIAL-004", "Denial report contains secret material.", "denial");
    return Object.freeze(out);
}

// ---- denials/denial-runtime.ts ----
// Denial construction (TODO pass, Grok 2026-10-05; owner may revisit).
/** Builds a frozen v0.2 denial; throws with the first FUNGI-DENIAL code when the result is invalid or unsafe. */
function createDenialReport(input) {
    const report = {
        schemaVersion: "galerina.denial.v1",
        denialId: input.denialId,
        timestamp: input.timestamp,
        category: input.category,
        reason: input.reason,
        ...(input.policyId === undefined ? {} : { policyId: input.policyId }),
        runtimeId: input.runtimeId,
        ...(input.effect === undefined ? {} : { effect: input.effect }),
        ...(input.capability === undefined ? {} : { capability: input.capability }),
        ...(input.destination === undefined ? {} : { destination: input.destination }),
        diagnostics: Object.freeze([...(input.diagnostics ?? [])]),
        references: Object.freeze((input.references ?? []).map((r) => Object.freeze({ type: r.type, id: r.id }))),
    };
    const problems = validateDenialReport(report);
    if (auditWasm.problemFreeVerdictK3(bit(problems.length > 0)) !== 1)
        throw new Error(`${problems[0]?.code ?? "FUNGI-DENIAL-003"}: denial report refused (${problems.map((p) => p.code).join(", ")}).`);
    return Object.freeze(report);
}

// ---- denials/denial-serializer.ts ----
// Denial serialisation (TODO pass, Grok 2026-10-05; owner may revisit).
const DENIAL_ORDER = ["schemaVersion", "denialId", "timestamp", "category", "reason", "policyId", "runtimeId", "effect", "capability", "destination", "diagnostics", "references"];
/** Canonical, deterministic JSON (two-space indent, trailing newline). Throws on an invalid or unsafe report. */
function serializeDenialReport(report) {
    const problems = validateDenialReport(report);
    if (auditWasm.problemFreeVerdictK3(bit(problems.length > 0)) !== 1)
        throw new Error(`${problems[0]?.code ?? "FUNGI-DENIAL-003"}: denial report refused.`);
    const source = report;
    const out = {};
    for (const key of DENIAL_ORDER)
        if (key in source)
            out[key] = source[key];
    return `${JSON.stringify(out, (_k, v) => v, 2)}\n`;
}

// ---- evidence/capability-evidence.ts ----
// CapabilityEvidence v0.2 (TODO pass, Grok 2026-10-05; owner may revisit).

// ---- evidence/effect-evidence.ts ----
// EffectEvidence v0.2 (TODO pass, Grok 2026-10-05; owner may revisit).

// ---- evidence/evidence-validator.ts ----
// Evidence validation (TODO pass, Grok 2026-10-05; owner may revisit).
const evidenceText = (v, max = 512) => typeof v === "string" && v.length > 0 && v.length <= max;
const evidenceIsRecord = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
function common(e, path, add, keys) {
    for (const key of Object.keys(e))
        if (!keys.includes(key))
            add("FUNGI-EVIDENCE-002", `Unknown evidence field ${key}.`, `${path}.${key}`);
    if (e.schemaVersion !== "galerina.evidence.v1")
        add("FUNGI-EVIDENCE-001", "schemaVersion must be galerina.evidence.v1.", `${path}.schemaVersion`);
    if (auditWasm.scalarValidityVerdictK3(bit(isAuditId(e.evidenceId))) !== 1)
        add("FUNGI-EVIDENCE-002", "evidenceId is invalid.", `${path}.evidenceId`);
    if (auditWasm.scalarValidityVerdictK3(bit(isAuditTimestamp(e.generatedAt))) !== 1)
        add("FUNGI-EVIDENCE-002", "generatedAt must be ISO-8601 UTC.", `${path}.generatedAt`);
    if (!evidenceText(e.reason, 2048))
        add("FUNGI-EVIDENCE-002", "reason is required.", `${path}.reason`);
    if (auditWasm.secretMaterialVerdictK3(bit(containsSecretMaterial(e))) !== -1)
        add("FUNGI-EVIDENCE-004", "Evidence contains secret material.", path);
}
function validateCapabilityEvidence(value, path = "capabilityEvidence") {
    const out = [];
    const add = (code, message, p) => { out.push(Object.freeze({ code, severity: "error", message, path: p })); };
    if (!evidenceIsRecord(value)) {
        add("FUNGI-EVIDENCE-002", "Capability evidence must be a plain record.", path);
        return out;
    }
    common(value, path, add, ["schemaVersion", "evidenceId", "generatedAt", "capability", "decision", "policyId", "reason", "references"]);
    if (!evidenceText(value.capability))
        add("FUNGI-EVIDENCE-002", "capability is required.", `${path}.capability`);
    if (value.decision !== "allow" && value.decision !== "deny")
        add("FUNGI-EVIDENCE-002", "decision must be allow or deny.", `${path}.decision`);
    if ("policyId" in value && !isAuditId(value.policyId))
        add("FUNGI-EVIDENCE-002", "policyId is invalid when present.", `${path}.policyId`);
    if (!Array.isArray(value.references) || !value.references.every(isRuntimeAuditReference))
        add("FUNGI-EVIDENCE-002", "references must be RuntimeAuditReference values.", `${path}.references`);
    return out;
}
function validateEffectEvidence(value, path = "effectEvidence") {
    const out = [];
    const add = (code, message, p) => { out.push(Object.freeze({ code, severity: "error", message, path: p })); };
    if (!evidenceIsRecord(value)) {
        add("FUNGI-EVIDENCE-002", "Effect evidence must be a plain record.", path);
        return out;
    }
    common(value, path, add, ["schemaVersion", "evidenceId", "generatedAt", "effect", "declared", "inferred", "transitive", "allowed", "reason"]);
    if (!evidenceText(value.effect))
        add("FUNGI-EVIDENCE-002", "effect is required.", `${path}.effect`);
    for (const key of ["declared", "inferred", "transitive", "allowed"])
        if (typeof value[key] !== "boolean")
            add("FUNGI-EVIDENCE-002", `${key} must be Boolean.`, `${path}.${key}`);
    if (auditWasm.effectAllowedConsistencyK3(bit(value.allowed === true), bit(value.declared === true), bit(value.inferred === true)) !== -1)
        add("FUNGI-EVIDENCE-002", "An effect cannot be allowed when it was neither declared nor inferred.", `${path}.allowed`);
    if (auditWasm.effectTransitiveConsistencyK3(bit(value.transitive === true), bit(value.inferred === true)) !== -1)
        add("FUNGI-EVIDENCE-002", "A transitive effect must also be inferred.", `${path}.transitive`);
    return out;
}

// ---- evidence/runtime-evidence.ts ----
// RuntimeEvidence v0.2 and buildRuntimeEvidence (TODO pass, Grok 2026-10-05; owner may revisit).
/**
 * Aggregates decisions into one frozen document. Invalid entries are kept OUT of the
 * evidence arrays and recorded as diagnostics, so a consumer can never read a malformed
 * "allow" as evidence. Header problems throw. Async per the v0.2 signature; no I/O.
 */
async function buildRuntimeEvidence(params) {
    if (auditWasm.scalarValidityVerdictK3(bit(isAuditId(params.runtimeId))) !== 1)
        throw new Error("FUNGI-EVIDENCE-002: runtimeId is invalid.");
    if (auditWasm.closedSetVerdictK3(bit(typeof params.target === "string"), bit(REPORT_RUNTIME_TARGETS.includes(params.target))) !== 1)
        throw new Error("FUNGI-EVIDENCE-002: target is invalid.");
    if (typeof params.environment !== "string" || params.environment.length === 0)
        throw new Error("FUNGI-EVIDENCE-002: environment is required.");
    if (auditWasm.scalarValidityVerdictK3(bit(isAuditTimestamp(params.generatedAt))) !== 1)
        throw new Error("FUNGI-EVIDENCE-002: generatedAt must be ISO-8601 UTC.");
    const diagnostics = [];
    const seen = new Set();
    const keep = (items, check, label) => {
        const kept = [];
        items.forEach((item, index) => {
            const problems = check(item, `${label}.${index}`);
            if (auditWasm.problemFreeVerdictK3(bit(problems.length > 0)) !== 1) {
                diagnostics.push(...problems.map((p) => p.code));
                return;
            }
            if (auditWasm.duplicateIdentityVerdictK3(bit(seen.has(item.evidenceId))) !== -1) {
                diagnostics.push("FUNGI-EVIDENCE-003");
                return;
            }
            seen.add(item.evidenceId);
            kept.push(Object.freeze({ ...item }));
        });
        return kept;
    };
    const capabilityEvidence = keep(params.capabilityDecisions, validateCapabilityEvidence, "capabilityDecisions");
    const effectEvidence = keep(params.effectDecisions, validateEffectEvidence, "effectDecisions");
    const refs = (list, type) => {
        const out = [];
        for (const r of list ?? []) {
            if (isRuntimeAuditReference(r) && r.type === type)
                out.push(Object.freeze({ type: r.type, id: r.id }));
            else
                diagnostics.push("FUNGI-EVIDENCE-002");
        }
        return out;
    };
    const denialReferences = refs(params.denialReferences, "denial");
    const proofReferences = refs(params.proofReferences, "proof");
    return Object.freeze({
        schemaVersion: "galerina.evidence.v1",
        runtimeId: params.runtimeId,
        generatedAt: params.generatedAt,
        target: params.target,
        environment: params.environment,
        capabilityEvidence: Object.freeze(capabilityEvidence),
        effectEvidence: Object.freeze(effectEvidence),
        denialReferences: Object.freeze(denialReferences),
        proofReferences: Object.freeze(proofReferences),
        diagnostics: Object.freeze([...new Set(diagnostics)].sort()),
    });
}

// ---- evidence/evidence-aggregator.ts ----
// Evidence summary (TODO pass, Grok 2026-10-05; owner may revisit).
/** Counts plus the effects that were inferred but never declared (the review hot spot). */
function summarizeRuntimeEvidence(evidence) {
    const caps = evidence.capabilityEvidence;
    const effects = evidence.effectEvidence;
    return Object.freeze({
        runtimeId: evidence.runtimeId,
        capabilitiesAllowed: caps.filter((c) => c.decision === "allow").length,
        capabilitiesDenied: caps.filter((c) => c.decision === "deny").length,
        effectsAllowed: effects.filter((e) => e.allowed).length,
        effectsDenied: effects.filter((e) => !e.allowed).length,
        undeclaredInferredEffects: Object.freeze(effects.filter((e) => e.inferred && !e.declared).map((e) => e.effect).sort()),
        clean: evidence.diagnostics.length === 0,
    });
}

// ---- proofs/execution-proof.ts ----
// ExecutionProof v0.2 (TODO pass, Grok 2026-10-05; owner may revisit).

// ---- proofs/proof-runtime.ts ----
// Proof I/O seam (TODO pass, Grok 2026-10-05; owner may revisit).

// ---- proofs/proof-hashing.ts ----
// SHA-256 and execution-proof hashing (TODO pass, Grok 2026-10-05; owner may revisit).
// Pure SHA-256 (no node:crypto: the package border admits no Node core); file reads are
// injected through ProofIo.
const UTF8 = new TextEncoder();
const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
function sha256Bytes(bytes) {
    const padded = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
    padded.set(bytes);
    padded[bytes.length] = 0x80;
    const view = new DataView(padded.buffer);
    const bitLength = bytes.length * 8;
    view.setUint32(padded.length - 8, Math.floor(bitLength / 0x100000000));
    view.setUint32(padded.length - 4, bitLength >>> 0);
    const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const w = new Uint32Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let offset = 0; offset < padded.length; offset += 64) {
        for (let i = 0; i < 16; i += 1)
            w[i] = view.getUint32(offset + i * 4);
        for (let i = 16; i < 64; i += 1) {
            const a = w[i - 15];
            const b = w[i - 2];
            w[i] = (w[i - 16] + (rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3)) + w[i - 7] + (rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10))) >>> 0;
        }
        let a = h[0], b = h[1], c = h[2], d = h[3];
        let e = h[4], f = h[5], g = h[6], hh = h[7];
        for (let i = 0; i < 64; i += 1) {
            const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
            const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
            hh = g;
            g = f;
            f = e;
            e = (d + t1) >>> 0;
            d = c;
            c = b;
            b = a;
            a = (t1 + t2) >>> 0;
        }
        const add = [a, b, c, d, e, f, g, hh];
        for (let i = 0; i < 8; i += 1)
            h[i] = (h[i] + add[i]) >>> 0;
    }
    const out = new Uint8Array(32);
    const outView = new DataView(out.buffer);
    for (let i = 0; i < 8; i += 1)
        outView.setUint32(i * 4, h[i]);
    return out;
}
const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
/** Lowercase hex SHA-256 of the UTF-8 encoding of `input`. */
function sha256(input) {
    return toHex(sha256Bytes(UTF8.encode(input)));
}
function sha256Hex(bytes) {
    return toHex(sha256Bytes(typeof bytes === "string" ? UTF8.encode(bytes) : bytes));
}
const PROOF_HASH_FIELDS = Object.freeze(["manifestSha256", "auditSha256", "evidenceSha256", "denialSha256", "artefactSha256"]);
const PATH_FOR = Object.freeze({
    manifestSha256: "manifest",
    auditSha256: "audit",
    evidenceSha256: "evidence",
    denialSha256: "denials",
    artefactSha256: "artefact",
});
async function hashProofInputs(paths, io) {
    const out = {};
    for (const field of PROOF_HASH_FIELDS) {
        const path = paths[PATH_FOR[field]];
        if (typeof path !== "string" || path.length === 0)
            throw new Error(`FUNGI-PROOF-004: proof input path for ${field} is missing.`);
        let bytes;
        try {
            bytes = await io.readFile(path);
        }
        catch {
            throw new Error(`FUNGI-PROOF-004: proof input for ${field} could not be read.`);
        }
        if (typeof bytes !== "string" && !(bytes instanceof Uint8Array))
            throw new Error(`FUNGI-PROOF-004: proof input for ${field} is not bytes.`);
        out[field] = sha256Hex(bytes);
    }
    return Object.freeze(out);
}
/** Deterministic proof id: "proof-" + first 24 hex of SHA-256 over the five hashes in field order. */
function proofIdFor(hashes) {
    return `proof-${sha256(PROOF_HASH_FIELDS.map((f) => hashes[f]).join("\n")).slice(0, 24)}`;
}
async function buildExecutionProof(paths, io) {
    const hashes = await hashProofInputs(paths, io);
    const generatedAt = io.now();
    return Object.freeze({ schemaVersion: "galerina.proof.v1", proofId: proofIdFor(hashes), generatedAt, hashes });
}

// ---- proofs/proof-validator.ts ----
// validateExecutionProof (TODO pass, Grok 2026-10-05; owner may revisit).
const HEX64 = /^[0-9a-f]{64}$/;
function validateExecutionProofShape(proof) {
    const out = [];
    const add = (code, message, path) => { out.push(Object.freeze({ code, severity: "error", message, path })); };
    if (typeof proof !== "object" || proof === null || Array.isArray(proof)) {
        add("FUNGI-PROOF-001", "Proof must be a plain record.", "proof");
        return Object.freeze(out);
    }
    const p = proof;
    if (p.schemaVersion !== "galerina.proof.v1")
        add("FUNGI-PROOF-001", "schemaVersion must be galerina.proof.v1.", "schemaVersion");
    if (typeof p.proofId !== "string" || !/^proof-[0-9a-f]{24}$/.test(p.proofId))
        add("FUNGI-PROOF-002", "proofId is invalid.", "proofId");
    if (!isAuditTimestamp(p.generatedAt))
        add("FUNGI-PROOF-002", "generatedAt must be ISO-8601 UTC.", "generatedAt");
    const h = p.hashes;
    if (typeof h !== "object" || h === null || Array.isArray(h))
        add("FUNGI-PROOF-003", "hashes must be a plain record.", "hashes");
    else {
        const keys = Object.keys(h);
        if (keys.length !== PROOF_HASH_FIELDS.length || !PROOF_HASH_FIELDS.every((f) => keys.includes(f)))
            add("FUNGI-PROOF-003", "hashes must have exactly the five hash fields.", "hashes");
        for (const f of PROOF_HASH_FIELDS)
            if (!HEX64.test(String(h[f])))
                add("FUNGI-PROOF-003", `${f} must be 64 lowercase hex characters.`, `hashes.${f}`);
    }
    for (const key of Object.keys(p))
        if (!["schemaVersion", "proofId", "generatedAt", "hashes"].includes(key))
            add("FUNGI-PROOF-003", `Unknown proof field ${key}.`, key);
    return Object.freeze(out);
}
/** True only when the proof is well-formed, its id matches its hashes, and every input re-hashes to the recorded value. Any read failure is false. */
async function validateExecutionProof(proof, paths, io) {
    if (auditWasm.problemFreeVerdictK3(bit(validateExecutionProofShape(proof).length > 0)) !== 1)
        return false;
    if (auditWasm.scalarValidityVerdictK3(bit(proof.proofId === proofIdFor(proof.hashes))) !== 1)
        return false;
    let actual;
    try {
        actual = await hashProofInputs(paths, { readFile: io.readFile, now: () => "" });
    }
    catch {
        return false;
    }
    let diff = 0;
    for (const f of PROOF_HASH_FIELDS) {
        const a = actual[f];
        const b = proof.hashes[f];
        for (let i = 0; i < 64; i += 1)
            diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    }
    return auditWasm.proofVerifiedVerdictK3(1, 1, bit(diff === 0)) === 1;
}

// ---- proofs/proof-report.ts ----
// Proof report summary (TODO pass, Grok 2026-10-05; owner may revisit).
/** Summary for build/reports/proofs; `verified` is the caller's validateExecutionProof result, never assumed. */
function createProofReport(proof, verified) {
    const codes = validateExecutionProofShape(proof).map((d) => d.code);
    return Object.freeze({
        schema: "galerina.proof.report.v1",
        proofId: typeof proof?.proofId === "string" ? proof.proofId : "",
        generatedAt: typeof proof?.generatedAt === "string" ? proof.generatedAt : "",
        verified: auditWasm.proofReportVerifiedK3(bit(verified === true), bit(codes.length === 0)) === 1,
        diagnosticCodes: Object.freeze(auditWasm.proofReportAppendUnverifiedK3(bit(verified === true), bit(codes.length === 0)) === 1 ? [...codes, "FUNGI-PROOF-005"] : codes),
    });
}

// ---- ai-digest.ts ----
/**
 * AI-friendly digests (galerina-core TODO L1006-L1009, W01 design G2).
 *
 * Token-efficient, deterministic, redacted summaries that are safe to hand to an
 * AI assistant. Zero-trust defaults (owner may revisit):
 *   - only allow-listed fields are read, so unknown input fields never leak;
 *   - every free-text string is redacted (absolute paths, bearer tokens,
 *     key=value secrets, long opaque blobs) and capped at 200 characters;
 *   - lists are capped at 50 items with an explicit `truncated` count;
 *   - output order is sorted, so the same input gives the same digest;
 *   - no I/O: callers pass data in and decide where the digest goes.
 */
const AI_DIGEST_MAX_TEXT = 200;
const AI_DIGEST_MAX_ITEMS = 50;
const AI_DIGEST_MAX_INPUT = 4096;
const SEVERITY_RANK = {
    critical: 0,
    error: 1,
    warning: 2,
    info: 3,
};
const SEVERITY_LETTER = {
    critical: "C",
    error: "E",
    warning: "W",
    info: "I",
};
const HTTP_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);
const AUTH_VALUES = new Set(["required", "optional", "none"]);
const NAME_RE = /^[A-Za-z0-9@._/:-]{1,64}$/;
/** Redact and bound one free-text string. */
function aiSafeText(input, max = AI_DIGEST_MAX_TEXT) {
    // Bound the work before any regex runs (owner may revisit).
    let text = String(input)
        .slice(0, AI_DIGEST_MAX_INPUT)
        .replace(/[\u0000-\u001f\u007f]+/g, " ")
        .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer <redacted>")
        .replace(/\b(api[_-]?key|token|secret|password|passwd|authorization|cookie)\s*[=:]\s*[^\s,;]+/gi, "$1=<redacted>")
        // SuperGrok C1 #61 NB-1: file: URLs and ~/ home paths too.
        .replace(/\bfile:[^\s"'`<>|]*/gi, "<path>")
        .replace(/(^|[\s"'`(=])~[\\/][^\s"'`<>|]*/g, "$1<path>")
        .replace(/[A-Za-z]:[\\/][^\s"'`<>|]*/g, "<path>")
        .replace(/\\\\[^\s"'`<>|]+/g, "<path>")
        .replace(/(^|[\s"'`(=])\/(?:home|Users|root|var|tmp|etc|opt|mnt|private|srv|workspace)\/[^\s"'`<>|]*/g, "$1<path>")
        // Opaque blobs: 32+ token characters containing both a digit and a letter.
        .replace(/\b(?=[A-Za-z0-9+=_]{0,64}\d)(?=[A-Za-z0-9+=_]{0,64}[A-Za-z])[A-Za-z0-9+=_]{32,}/g, "<blob>")
        .replace(/\s+/g, " ")
        .trim();
    if (text.length > max)
        text = `${text.slice(0, Math.max(0, max - 3))}...`;
    return text;
}
/** Repository-relative path or a placeholder; absolute and escaping paths are refused. */
function aiSafePath(path) {
    const p = String(path).replace(/\\/g, "/");
    if (p === "")
        return "<unknown>";
    if (/^[A-Za-z]:\//.test(p) || p.startsWith("/") || p.startsWith("//"))
        return "<absolute>";
    if (p.startsWith("~") || /^[A-Za-z][A-Za-z0-9+.-]*:/.test(p))
        return "<absolute>";
    if (p.split("/").includes(".."))
        return "<outside>";
    return aiSafeText(p.replace(/^\.\//, ""), 120);
}
function safeName(name) {
    return NAME_RE.test(name) ? name : "<invalid-name>";
}
function bounded(items) {
    return {
        items: items.slice(0, AI_DIGEST_MAX_ITEMS),
        truncated: Math.max(0, items.length - AI_DIGEST_MAX_ITEMS),
    };
}
function render(list, line, header) {
    const lines = [header, ...list.items.map(line)];
    if (list.truncated > 0)
        lines.push(`... ${list.truncated} more`);
    return lines.join("\n");
}
function compareText(a, b) {
    return a < b ? -1 : a > b ? 1 : 0;
}
/** L1006: token-efficient error report, one line per diagnostic. */
function aiErrorDigest(diagnostics) {
    const items = diagnostics
        .map((d) => {
        const path = d.source?.path ?? d.path ?? "";
        const line = d.source?.line;
        const location = path === "" ? "-" : `${aiSafePath(path)}${line === undefined ? "" : `:${line}`}`;
        return {
            severity: SEVERITY_RANK[d.severity] === undefined ? "error" : d.severity,
            code: safeName(d.code),
            location,
            message: d.redacted === true ? "<redacted>" : aiSafeText(d.message),
        };
    })
        .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
        compareText(a.location, b.location) ||
        compareText(a.code, b.code) ||
        compareText(a.message, b.message));
    const json = bounded(items);
    return {
        text: render(json, (i) => `${SEVERITY_LETTER[i.severity]} ${i.code} ${i.location} ${i.message}`, `errors ${items.length}`),
        json,
    };
}
function count(n) {
    const isInteger = typeof n === "number" && Number.isInteger(n);
    return statusWasm.digestCountVerdictK3(bit(isInteger), bit(isInteger && n >= 0)) === 1 ? n : 0;
}
/** L1007: AI-safe project summary built only from names and counts. */
function aiProjectDigest(input) {
    const names = (xs) => bounded([...new Set((xs ?? []).map(safeName))].sort(compareText));
    const json = {
        name: safeName(input.name),
        version: input.version !== undefined && /^[0-9A-Za-z.+-]{1,32}$/.test(input.version) ? input.version : "<unknown>",
        packages: names(input.packages),
        targets: names(input.targets),
        flowCount: count(input.flowCount),
        routeCount: count(input.routeCount),
        errors: count(input.diagnostics?.errors),
        warnings: count(input.diagnostics?.warnings),
    };
    const list = (l) => `${l.items.join(",")}${l.truncated > 0 ? `,+${l.truncated}` : ""}`;
    const text = [
        `project ${json.name}@${json.version}`,
        `packages ${json.packages.items.length + json.packages.truncated}: ${list(json.packages)}`,
        `targets: ${list(json.targets)}`,
        `flows ${json.flowCount} routes ${json.routeCount} errors ${json.errors} warnings ${json.warnings}`,
    ].join("\n");
    return { text, json };
}
/** L1008: route summary (method, path and auth requirement only; query strings dropped). */
function aiRouteDigest(routes) {
    const items = routes
        .map((r) => {
        const method = String(r.method).toUpperCase();
        const rawPath = String(r.path).split(/[?#]/)[0] ?? "";
        const path = rawPath.startsWith("/") && /^[\x21-\x7e]+$/.test(rawPath) ? aiSafeText(rawPath, 120) : "<invalid-path>";
        return {
            method: HTTP_METHODS.has(method) ? method : "INVALID",
            path,
            // Zero-trust: an undeclared auth requirement is reported as unknown, never as "none".
            auth: statusWasm.routeAuthVerdictK3(bit(r.auth !== undefined), bit(r.auth !== undefined && AUTH_VALUES.has(r.auth))) === 1 ? r.auth : "unknown",
        };
    })
        .sort((a, b) => compareText(a.path, b.path) || compareText(a.method, b.method));
    const json = bounded(items);
    return { text: render(json, (i) => `${i.method} ${i.path} auth=${i.auth}`, `routes ${items.length}`), json };
}
/** L1009: type summary; secret fields show as SecureString, never with any value or default. */
function aiTypeDigest(types) {
    const items = types
        .map((t) => ({
        name: safeName(t.name),
        kind: safeName(t.kind),
        fields: bounded((t.fields ?? []).map((f) => `${safeName(f.name)}:${f.secret === true ? "SecureString" : safeName(f.type)}`)),
    }))
        .sort((a, b) => compareText(a.name, b.name));
    const json = bounded(items);
    const line = (i) => `${i.kind} ${i.name}{${i.fields.items.join(",")}${i.fields.truncated > 0 ? `,+${i.fields.truncated}` : ""}}`;
    return { text: render(json, line, `types ${items.length}`), json };
}

// ---- console-policy.ts ----
/**
 * Debug console policy (galerina-core TODO L831-L836, W01 design G4).
 *
 * Policy values and pure renderers only: this module defines no console syntax
 * (L829/L830 and the compiler prototype L837 stay with the language owner) and
 * performs no I/O. A host prints the returned line when `emit` returns one.
 *
 * Defensive debug-output defaults (not a confidentiality boundary):
 *   - production allows `warn` and `error` only; everything else is dropped and
 *     counted, and an unknown mode is treated as production;
 *   - SecureString values and secret-named entries always render as [REDACTED];
 *   - dumps are capped at 4096 bytes, depth 4 and 100 keys, with explicit markers;
 *   - JSON over 4096 bytes is summarised as key paths and types, never values;
 *   - every free-text string goes through the AI-digest redactor.
 */
const CONSOLE_LEVELS = ["log", "info", "warn", "error", "debug", "dump", "scope", "vars"];
const CONSOLE_DUMP_LIMITS = { maxBytes: 4096, maxDepth: 4, maxKeys: 100 };
const CONSOLE_REDACTED = "[REDACTED]";
const CONSOLE_REPORT_SCHEMA = "galerina.console-report.v1";
const INSPECTION_REFUSED = "[inspection refused]";
const SECRET_TERMS = new Set([
    "secret", "password", "passwd", "passphrase", "token", "credential", "credentials",
    "authorization", "bearer", "cookie", "session", "refresh", "jwt", "otp", "pin",
    "nonce", "csrf", "seed", "connectionstring",
]);
const KEY_PREFIX_TERMS = new Set(["api", "access", "private", "client", "signing", "encryption", "master"]);
function isSensitiveName(name) {
    const words = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    if (words.some((word) => SECRET_TERMS.has(word)))
        return true;
    return words.some((word, index) => (KEY_PREFIX_TERMS.has(word) && words[index + 1] === "key") ||
        (word === "connection" && words[index + 1] === "string"));
}
/** L835: production console policy. Unknown modes fail closed to production. */
function consolePolicy(mode) {
    const resolved = statusWasm.consoleModeCode(bit(mode === "debug")) === 1 ? "debug" : "production";
    return {
        mode: resolved,
        allowed: resolved === "debug" ? CONSOLE_LEVELS : ["warn", "error"],
        limits: CONSOLE_DUMP_LIMITS,
    };
}
function isSecureString(value) {
    if (typeof value !== "object" || value === null)
        return false;
    try {
        const descriptor = Object.getOwnPropertyDescriptor(value, "kind");
        return descriptor !== undefined && "value" in descriptor && descriptor.value === "SecureString";
    }
    catch {
        return false;
    }
}
function typeTag(value) {
    try {
        if (Array.isArray(value))
            return "array";
    }
    catch {
        return "unknown";
    }
    if (value === null)
        return "null";
    if (isSecureString(value))
        return "SecureString";
    return typeof value;
}
/** Read only enumerable own data properties; never invoke accessors. */
function safeEntries(value) {
    try {
        const array = Array.isArray(value);
        if (!array) {
            const prototype = Object.getPrototypeOf(value);
            if (prototype !== Object.prototype && prototype !== null)
                return null;
        }
        const allKeys = Object.keys(value);
        const keys = allKeys.slice(0, CONSOLE_DUMP_LIMITS.maxKeys);
        const entries = [];
        for (const key of keys) {
            const descriptor = Object.getOwnPropertyDescriptor(value, key);
            if (descriptor === undefined || !descriptor.enumerable || !("value" in descriptor))
                return null;
            entries.push([key, descriptor.value]);
        }
        for (const symbol of Object.getOwnPropertySymbols(value)) {
            const descriptor = Object.getOwnPropertyDescriptor(value, symbol);
            if (descriptor?.enumerable)
                return null;
        }
        return { entries, total: allKeys.length, array };
    }
    catch {
        return null;
    }
}
function renderValue(value, depth, state, seen) {
    if (state.nodes >= CONSOLE_DUMP_LIMITS.maxKeys)
        return "[truncated]";
    state.nodes++;
    if (isSecureString(value)) {
        state.redacted++;
        return CONSOLE_REDACTED;
    }
    if (typeof value === "string")
        return JSON.stringify(aiSafeText(value, CONSOLE_DUMP_LIMITS.maxBytes));
    if (typeof value === "number" || typeof value === "boolean")
        return String(value);
    if (typeof value === "bigint")
        return `${value}n`;
    if (typeof value !== "object" || value === null)
        return typeTag(value);
    if (seen.has(value))
        return "[circular]";
    if (depth >= CONSOLE_DUMP_LIMITS.maxDepth)
        return "[depth]";
    const inspection = safeEntries(value);
    if (inspection === null)
        return INSPECTION_REFUSED;
    seen.add(value);
    const shown = inspection.entries.map(([k, v]) => {
        const array = inspection.array;
        if (!array && isSensitiveName(k)) {
            state.redacted++;
            return `${JSON.stringify(k)}:${JSON.stringify(CONSOLE_REDACTED)}`;
        }
        const rendered = renderValue(v, depth + 1, state, seen);
        return array ? rendered : `${JSON.stringify(k)}:${rendered}`;
    });
    seen.delete(value);
    const more = inspection.total - shown.length;
    if (more > 0)
        shown.push(JSON.stringify(`+${more} more`));
    return inspection.array ? `[${shown.join(",")}]` : `{${shown.join(",")}}`;
}
/** UTF-8 byte length without Node typings (no Buffer dependency). */
function utf8Length(text) {
    let n = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        if (c < 0x80)
            n += 1;
        else if (c < 0x800)
            n += 2;
        else if (c >= 0xd800 && c <= 0xdbff &&
            i + 1 < text.length &&
            text.charCodeAt(i + 1) >= 0xdc00 && text.charCodeAt(i + 1) <= 0xdfff) {
            n += 4;
            i++;
        }
        else
            n += 3;
    }
    return n;
}
function utf8Prefix(text, maxBytes) {
    let prefix = "";
    let bytes = 0;
    for (const character of text) {
        const size = utf8Length(character);
        if (bytes + size > maxBytes)
            break;
        prefix += character;
        bytes += size;
    }
    return prefix;
}
function capBytes(text) {
    const max = CONSOLE_DUMP_LIMITS.maxBytes;
    const bytes = utf8Length(text);
    if (bytes <= max)
        return text;
    let prefix = utf8Prefix(text, max - 32);
    while (true) {
        const suffix = `...[truncated ${bytes - utf8Length(prefix)} bytes]`;
        const next = utf8Prefix(text, max - utf8Length(suffix));
        if (next === prefix)
            return `${prefix}${suffix}`;
        prefix = next;
    }
}
/**
 * L832/L833: bounded, redacted rendering of inert data. This is not a sandbox:
 * reflective operations on a Proxy may execute its traps, so callers must not
 * pass attacker-controlled live objects as a confidentiality boundary.
 */
function renderConsoleValue(value) {
    const state = { redacted: 0, nodes: 0 };
    return { text: capBytes(renderValue(value, 0, state, new Set())), redacted: state.redacted };
}
/** L834: summary of a large JSON value as key paths, types and counts (never values). */
function summarizeLargeJson(value) {
    const lines = [];
    let total = 0;
    let truncated = 0;
    const walk = (v, path, depth, seen) => {
        if (total >= CONSOLE_DUMP_LIMITS.maxKeys) {
            truncated++;
            return;
        }
        total++;
        const tag = typeTag(v);
        const inspection = typeof v === "object" && v !== null && !isSecureString(v) ? safeEntries(v) : null;
        if (typeof v === "object" && v !== null && !isSecureString(v) && inspection === null)
            throw new Error("inspection refused");
        const size = inspection?.array ? `[${inspection.total}]` : inspection !== null ? `{${inspection.total}}` : "";
        if (lines.length < CONSOLE_DUMP_LIMITS.maxKeys - 1)
            lines.push(`${path || "$"}: ${tag}${size}`);
        if (typeof v !== "object" || v === null || isSecureString(v) || depth >= CONSOLE_DUMP_LIMITS.maxDepth || seen.has(v))
            return;
        seen.add(v);
        const children = inspection?.entries ?? [];
        for (let i = 0; i < children.length; i++) {
            if (total >= CONSOLE_DUMP_LIMITS.maxKeys) {
                truncated += children.length - i;
                break;
            }
            const [k, child] = children[i];
            walk(child, `${path}.${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}`, depth + 1, seen);
        }
        seen.delete(v);
    };
    try {
        walk(value, "$", 0, new Set());
    }
    catch {
        return { text: INSPECTION_REFUSED, paths: 0, truncated: 0 };
    }
    if (truncated > 0)
        lines.push(`... at least ${truncated} more path branches`);
    return { text: capBytes(lines.join("\n")), paths: total, truncated };
}
/** L831: scope/vars rendering: names and type tags; values only for safe primitives. */
function renderConsoleScope(vars) {
    const entries = safeEntries(vars);
    if (entries === null)
        return { text: INSPECTION_REFUSED, redacted: 0 };
    let redacted = 0;
    const names = [...entries.entries].sort(([a], [b]) => a.localeCompare(b));
    const shown = names.map(([name, v]) => {
        const tag = typeTag(v);
        if (isSensitiveName(name) || isSecureString(v)) {
            redacted++;
            return `${name}: ${tag} = ${CONSOLE_REDACTED}`;
        }
        if (typeof v === "number" || typeof v === "boolean")
            return `${name}: ${tag} = ${String(v)}`;
        if (typeof v === "string" && v.length <= 64)
            return `${name}: ${tag} = ${JSON.stringify(aiSafeText(v, 64))}`;
        return `${name}: ${tag}`;
    });
    if (entries.total > shown.length)
        shown.push(`... ${entries.total - shown.length} more`);
    return { text: capBytes(shown.join("\n")), redacted };
}
function createConsoleRecorder(mode) {
    const policy = consolePolicy(mode);
    const counts = new Map(CONSOLE_LEVELS.map((l) => [l, { emitted: 0, dropped: 0, redacted: 0 }]));
    return {
        emit(level, ...values) {
            const c = counts.get(level);
            if (c === undefined)
                throw new Error("unknown console level");
            if (statusWasm.consoleLevelAdmissionK3(1, bit(policy.allowed.includes(level))) !== 1) {
                c.dropped++;
                return "";
            }
            let redacted = 0;
            let body;
            if (level === "scope" || level === "vars") {
                const first = values[0];
                const r = typeof first === "object" && first !== null && !Array.isArray(first)
                    ? renderConsoleScope(first)
                    : { text: typeTag(first), redacted: 0 };
                body = r.text;
                redacted = r.redacted;
            }
            else {
                const parts = values.map((v) => {
                    if (typeof v === "string" && level !== "dump")
                        return { text: aiSafeText(v, CONSOLE_DUMP_LIMITS.maxBytes), redacted: 0 };
                    if (level === "dump" && typeof v === "object" && v !== null) {
                        // Large object dumps never print values (L834).
                        const summary = summarizeLargeJson(v);
                        const inspection = safeEntries(v);
                        const redacted = isSecureString(v) || inspection?.entries.some(([k]) => isSensitiveName(k)) === true ? 1 : 0;
                        return { text: summary.text, redacted };
                    }
                    return renderConsoleValue(v);
                });
                body = capBytes(parts.map((p) => p.text).join(" "));
                redacted = parts.reduce((n, p) => n + p.redacted, 0);
            }
            c.emitted++;
            c.redacted += redacted;
            return capBytes(`[${level}] ${body}`);
        },
        report() {
            const levels = Object.fromEntries(CONSOLE_LEVELS.map((l) => [l, { ...counts.get(l) }]));
            return { schemaVersion: CONSOLE_REPORT_SCHEMA, mode: policy.mode, levels };
        },
    };
}

// ---- index.ts ----
function createReportMetadata(options) {
    const generator = defineReportGenerator(options.generator);
    return {
        schemaVersion: "0.1.0",
        kind: options.kind,
        name: options.name,
        projectName: options.projectName,
        ...(options.projectVersion === undefined
            ? {}
            : { projectVersion: options.projectVersion }),
        generatedAt: options.generatedAt ?? new Date().toISOString(),
        generator,
        ...(options.sourceRoot === undefined ? {} : { sourceRoot: options.sourceRoot }),
        ...(options.buildId === undefined ? {} : { buildId: options.buildId }),
    };
}
function defineReportGenerator(generator = {}) {
    return {
        name: generator.name ?? "galerina-core-reports",
        version: generator.version ?? "0.1.0",
        ...(generator.packageName === undefined
            ? {}
            : { packageName: generator.packageName }),
    };
}
function createReportDiagnostic(code, severity, message, options = {}) {
    return {
        code,
        severity,
        message,
        ...(options.path === undefined ? {} : { path: options.path }),
        ...(options.source === undefined ? {} : { source: options.source }),
        ...(options.packageName === undefined
            ? {}
            : { packageName: options.packageName }),
        ...(options.suggestedFix === undefined
            ? {}
            : { suggestedFix: options.suggestedFix }),
        ...(options.redacted === undefined ? {} : { redacted: options.redacted }),
    };
}
function summarizeDiagnostics(diagnostics) {
    const info = countSeverity(diagnostics, "info");
    const warnings = countSeverity(diagnostics, "warning");
    const errors = countSeverity(diagnostics, "error");
    const critical = countSeverity(diagnostics, "critical");
    return {
        info,
        warnings,
        errors,
        critical,
        total: diagnostics.length,
        status: selectReportStatus({ warnings, errors, critical }),
    };
}
function createBuildReport(input) {
    return {
        kind: "build",
        metadata: normalizeMetadataKind(input.metadata, "build"),
        ...baseReportFields(input.diagnostics ?? []),
        targets: input.targets ?? [],
        artifacts: input.artifacts ?? [],
        ...(input.durationMs === undefined ? {} : { durationMs: input.durationMs }),
    };
}
function createSecurityReport(input) {
    return {
        kind: "security",
        metadata: normalizeMetadataKind(input.metadata, "security"),
        ...baseReportFields(input.diagnostics ?? []),
        checkedPolicies: input.checkedPolicies ?? [],
        blockedOperations: input.blockedOperations ?? [],
        redactedSecrets: input.redactedSecrets ?? 0,
    };
}
function createTargetReport(input) {
    return {
        kind: "target",
        metadata: normalizeMetadataKind(input.metadata, "target"),
        ...baseReportFields(input.diagnostics ?? []),
        requestedTargets: input.requestedTargets ?? [],
        selectedTargets: input.selectedTargets ?? [],
        fallbackUsed: input.fallbackUsed ?? false,
    };
}
function createRuntimeReport(input) {
    return {
        kind: "runtime",
        metadata: normalizeMetadataKind(input.metadata, "runtime"),
        ...baseReportFields(input.diagnostics ?? []),
        mode: input.mode,
        ...(input.startedAt === undefined ? {} : { startedAt: input.startedAt }),
        ...(input.completedAt === undefined
            ? {}
            : { completedAt: input.completedAt }),
        effects: input.effects ?? [],
    };
}
function createAsyncReport(input) {
    return {
        kind: "async",
        metadata: normalizeMetadataKind(input.metadata, "async"),
        ...baseReportFields(input.diagnostics ?? []),
        awaitPoints: input.awaitPoints ?? 0,
        awaitGroups: input.awaitGroups ?? 0,
        raceBlocks: input.raceBlocks ?? 0,
        streamBlocks: input.streamBlocks ?? 0,
        queueAwaits: input.queueAwaits ?? 0,
        networkAwaitWithoutTimeout: input.networkAwaitWithoutTimeout ?? 0,
        databaseAwaitWithoutTimeout: input.databaseAwaitWithoutTimeout ?? 0,
        unscopedTasks: input.unscopedTasks ?? 0,
        backgroundTasks: input.backgroundTasks ?? 0,
        structuredConcurrency: input.structuredConcurrency ?? true,
        awaitSites: input.awaitSites ?? [],
        groups: input.groups ?? [],
    };
}
function createStorageReport(input) {
    return {
        kind: "storage",
        metadata: normalizeMetadataKind(input.metadata, "storage"),
        ...baseReportFields(input.diagnostics ?? []),
        storage: input.storage,
        recommendedCacheMode: input.recommendedCacheMode ??
            (statusWasm.storageUnknownVerdictK3(bit(input.storage.kind === "unknown")) !== -1
                ? "minimal-bounded"
                : "bounded"),
        unknownFallbackUsed: input.unknownFallbackUsed ?? (statusWasm.storageUnknownVerdictK3(bit(input.storage.kind === "unknown")) !== -1),
        conservativeCache: input.conservativeCache ?? true,
    };
}
function createBuildCacheReport(input) {
    return {
        kind: "build-cache",
        metadata: normalizeMetadataKind(input.metadata, "build-cache"),
        ...baseReportFields(input.diagnostics ?? []),
        cacheMode: input.cacheMode ?? "minimal-bounded",
        ...(input.maxSizeBytes === undefined
            ? {}
            : { maxSizeBytes: input.maxSizeBytes }),
        hits: input.hits ?? 0,
        misses: input.misses ?? 0,
        bypasses: input.bypasses ?? 0,
        evictions: input.evictions ?? 0,
        invalidations: input.invalidations ?? 0,
        correctnessRequiredCache: false,
        cachedDataClasses: input.cachedDataClasses ?? [],
        deniedDataClasses: input.deniedDataClasses ?? [
            "SecureString",
            "api_keys",
            "session_tokens",
            "payment_tokens",
            "private_keys",
            "raw_sensitive_payloads",
            "authorization_decisions",
            "non_deterministic_results",
        ],
    };
}
function createTaskReport(input) {
    return {
        kind: "task",
        metadata: normalizeMetadataKind(input.metadata, "task"),
        ...baseReportFields(input.diagnostics ?? []),
        taskName: input.taskName,
        dryRun: input.dryRun ?? false,
        effects: input.effects ?? [],
        changedFiles: input.changedFiles ?? [],
    };
}
function createProcessingReport(input) {
    return {
        kind: "processing",
        metadata: normalizeMetadataKind(input.metadata, "processing"),
        ...baseReportFields(input.diagnostics ?? []),
        flow: input.flow,
        totalItems: input.totalItems,
        successfulItems: input.successfulItems,
        failedItems: input.failedItems,
        retriedItems: input.retriedItems ?? 0,
        quarantinedItems: input.quarantinedItems ?? 0,
        stopped: input.stopped ?? false,
        ...(input.checkpoint === undefined ? {} : { checkpoint: input.checkpoint }),
        failureTypes: input.failureTypes ?? [],
    };
}
function createAiGuideReport(input) {
    return {
        kind: "ai-guide",
        metadata: normalizeMetadataKind(input.metadata, "ai-guide"),
        ...baseReportFields(input.diagnostics ?? []),
        sections: input.sections ?? [],
        ...(input.tokenEstimate === undefined
            ? {}
            : { tokenEstimate: input.tokenEstimate }),
    };
}
function createIntentReport(input) {
    const flows = input.flows ?? [];
    const governedSurfaces = flows.length;
    const missingIntent = flows.filter((f) => f.status === "missing_intent").length;
    const effectMismatches = flows.filter((f) => f.status === "mismatch").length;
    return {
        kind: "intent",
        metadata: normalizeMetadataKind(input.metadata, "intent"),
        ...baseReportFields(input.diagnostics ?? []),
        flows,
        governedSurfaces,
        missingIntent,
        effectMismatches,
    };
}
function createSafetyReport(input) {
    const flows = input.flows ?? [];
    const count = (level) => flows.filter((f) => f.safetyLevel === level).length;
    return {
        kind: "safety",
        metadata: normalizeMetadataKind(input.metadata, "safety"),
        ...baseReportFields(input.diagnostics ?? []),
        flows,
        safeCount: count("safe"),
        guardedCount: count("guarded"),
        privilegedCount: count("privileged"),
        unsafeCount: count("unsafe"),
        experimentalCount: count("experimental"),
        experimentalInProduction: input.experimentalInProduction ?? 0,
    };
}
function createFlowTraceReport(input) {
    return {
        kind: "flow-trace",
        metadata: normalizeMetadataKind(input.metadata, "flow-trace"),
        ...baseReportFields(input.diagnostics ?? []),
        events: input.events ?? [],
        redactedFields: input.redactedFields ?? 0,
    };
}
function createCustomReport(input) {
    return {
        kind: "custom",
        metadata: normalizeMetadataKind(input.metadata, "custom"),
        ...baseReportFields(input.diagnostics ?? []),
        data: input.data ?? {},
    };
}
function validateLoReport(report) {
    const diagnostics = [];
    if (statusWasm.blankTextVerdictK3(bit(report.metadata.name.trim().length === 0)) !== -1) {
        diagnostics.push(createReportDiagnostic("Galerina_REPORT_NAME_REQUIRED", "error", "Report metadata requires a non-empty name.", { path: "metadata.name" }));
    }
    if (statusWasm.blankTextVerdictK3(bit(report.metadata.projectName.trim().length === 0)) !== -1) {
        diagnostics.push(createReportDiagnostic("Galerina_REPORT_PROJECT_NAME_REQUIRED", "error", "Report metadata requires a non-empty project name.", { path: "metadata.projectName" }));
    }
    if (statusWasm.kindMismatchVerdictK3(bit(report.metadata.kind !== report.kind)) !== -1) {
        diagnostics.push(createReportDiagnostic("Galerina_REPORT_KIND_MISMATCH", "error", "Report metadata kind must match the report kind.", { path: "metadata.kind" }));
    }
    for (const [index, diagnostic] of report.diagnostics.entries()) {
        if (statusWasm.blankTextVerdictK3(bit(diagnostic.code.trim().length === 0)) !== -1) {
            diagnostics.push(createReportDiagnostic("Galerina_REPORT_DIAGNOSTIC_CODE_REQUIRED", "error", "Report diagnostic requires a non-empty code.", { path: `diagnostics.${index}.code` }));
        }
    }
    return diagnostics;
}
function serializeReportJson(report) {
    return `${JSON.stringify(report, null, 2)}\n`;
}
function baseReportFields(diagnostics) {
    return {
        summary: summarizeDiagnostics(diagnostics),
        diagnostics,
        warnings: diagnostics
            .filter((diagnostic) => diagnostic.severity === "warning")
            .map((diagnostic) => diagnostic.message),
    };
}
function normalizeMetadataKind(metadata, kind) {
    return {
        ...metadata,
        kind,
    };
}
function countSeverity(diagnostics, severity) {
    return diagnostics.filter((diagnostic) => diagnostic.severity === severity)
        .length;
}
function selectReportStatus(input) {
    const code = statusWasm.reportStatusCode(bit(input.critical > 0), bit(input.errors > 0), bit(input.warnings > 0));
    if (code === 4) {
        return "critical";
    }
    if (code === 3) {
        return "error";
    }
    if (code === 2) {
        return "warning";
    }
    if (code === 1) {
        return "ok";
    }
    return "critical";
}
// Runtime audit v0.2: audit events, proofs, denials and evidence (TODO pass, Grok 2026-10-05).

// ---- reports/evidence-reports.ts ----
// Audit, capability, effect and denial report contracts, plus the capability/effect
// evidence audit-event shapes (TODO pass, Grok 2026-10-05; zero-trust defaults, owner may revisit).
//
// Pure: no I/O. Inputs are untrusted. Every item is validated with the existing v0.2
// validators; an item that fails is counted (by index or line number only, never its
// content) and leaves the report `complete: false`. Reports carry names, ids, counts and
// codes; they never copy audit messages, reasons or metadata values.
/** Upper bound on items one report will read. Anything beyond is not read and the report is incomplete. */
const MAX_REPORT_ITEMS = 100_000;
/** Upper bound on one JSONL line, in UTF-16 code units. */
const MAX_AUDIT_LINE_LENGTH = 65_536;
const firstCode = (problems, fallback) => problems[0]?.code ?? fallback;
const requireTimestamp = (value, code) => {
    if (auditWasm.scalarValidityVerdictK3(bit(isAuditTimestamp(value))) !== 1)
        throw new Error(`${code}: generatedAt must be ISO-8601 UTC.`);
};
const countMap = (keys) => Object.fromEntries(keys.map((k) => [k, 0]));
const frozenSorted = (values) => Object.freeze([...new Set(values)].sort());
function finishEvent(event) {
    const problems = validateRuntimeAuditEvent(event);
    if (auditWasm.problemFreeVerdictK3(bit(problems.length > 0)) !== 1)
        throw new Error(`${firstCode(problems, "FUNGI-REPORT-002")}: audit event refused (${[...new Set(problems.map((p) => p.code))].join(", ")}).`);
    return Object.freeze(event);
}
const evidenceReference = (evidenceId) => Object.freeze({ type: "evidence", id: evidenceId });
/**
 * Copy of the caller's runtime record: every own enumerable key is read once into a fresh,
 * frozen record, so later mutation of the caller's object cannot change the event or its
 * serialised JSONL line. Object.fromEntries defines data properties, so an own "__proto__"
 * key stays a plain (refused) field. Non-record values pass through for the validator to refuse.
 */
function snapshotRuntime(runtime) {
    if (typeof runtime !== "object" || runtime === null || Array.isArray(runtime))
        return runtime;
    let copy;
    try {
        copy = Object.fromEntries(Object.keys(runtime).map((key) => [key, runtime[key]]));
    }
    catch {
        throw new Error("FUNGI-REPORT-002: audit event refused (runtime could not be read).");
    }
    return Object.freeze(copy);
}
/**
 * Capability evidence as a runtime audit event (category "capability"). The message is fixed;
 * the evidence reason is not copied. Throws with the first FUNGI-EVIDENCE / FUNGI-REPORT code.
 */
function capabilityEvidenceAuditEvent(evidence, params) {
    const problems = validateCapabilityEvidence(evidence);
    if (auditWasm.problemFreeVerdictK3(bit(problems.length > 0)) !== 1)
        throw new Error(`${firstCode(problems, "FUNGI-EVIDENCE-002")}: capability evidence refused.`);
    return finishEvent({
        schemaVersion: "galerina.runtime.audit.v1",
        eventId: params?.eventId,
        timestamp: params?.timestamp,
        category: "capability",
        status: evidence.decision === "allow" ? "allowed" : "denied",
        message: evidence.decision === "allow" ? "Capability allowed." : "Capability denied.",
        runtime: snapshotRuntime(params?.runtime),
        capability: evidence.capability,
        references: Object.freeze([evidenceReference(evidence.evidenceId), ...evidence.references.map((r) => Object.freeze({ type: r.type, id: r.id }))]),
        metadata: Object.freeze({ decision: evidence.decision, ...(evidence.policyId === undefined ? {} : { policyId: evidence.policyId }) }),
    });
}
/** Effect evidence as a runtime audit event (category "effect"). Same rules as the capability shape. */
function effectEvidenceAuditEvent(evidence, params) {
    const problems = validateEffectEvidence(evidence);
    if (auditWasm.problemFreeVerdictK3(bit(problems.length > 0)) !== 1)
        throw new Error(`${firstCode(problems, "FUNGI-EVIDENCE-002")}: effect evidence refused.`);
    return finishEvent({
        schemaVersion: "galerina.runtime.audit.v1",
        eventId: params?.eventId,
        timestamp: params?.timestamp,
        category: "effect",
        status: evidence.allowed ? "allowed" : "denied",
        message: evidence.allowed ? "Effect allowed." : "Effect denied.",
        runtime: snapshotRuntime(params?.runtime),
        effect: evidence.effect,
        references: Object.freeze([evidenceReference(evidence.evidenceId)]),
        metadata: Object.freeze({ declared: String(evidence.declared), inferred: String(evidence.inferred), transitive: String(evidence.transitive) }),
    });
}
/**
 * Build audit-report.json from runtime-audit.jsonl lines (the caller splits on "\n"; one
 * trailing empty string is ignored). Lines over MAX_AUDIT_LINE_LENGTH, unparsable JSON,
 * invalid events and repeated eventIds are rejected; lines past MAX_REPORT_ITEMS are not read.
 */
function createAuditReport(lines, generatedAt) {
    requireTimestamp(generatedAt, "FUNGI-REPORT-003");
    if (!Array.isArray(lines))
        throw new Error("FUNGI-REPORT-002: audit lines must be an array of strings.");
    // One trailing empty line is ignored by shortening the read length, not by copying the array.
    const length = lines.length > 0 && lines[lines.length - 1] === "" ? lines.length - 1 : lines.length;
    const byCategory = countMap(RUNTIME_AUDIT_CATEGORIES);
    const byStatus = countMap(RUNTIME_AUDIT_STATUSES);
    const rejectedLines = [];
    const rejectedCodes = new Set();
    const seen = new Set();
    let first;
    let last;
    let eventCount = 0;
    const limit = Math.min(length, MAX_REPORT_ITEMS);
    for (let i = 0; i < limit; i++) {
        const line = lines[i];
        const reject = (code) => { rejectedLines.push(i + 1); rejectedCodes.add(code); };
        if (typeof line !== "string" || line.length === 0 || line.length > MAX_AUDIT_LINE_LENGTH) {
            reject("FUNGI-REPORT-005");
            continue;
        }
        let parsed;
        try {
            parsed = JSON.parse(line);
        }
        catch {
            reject("FUNGI-REPORT-002");
            continue;
        }
        const problems = validateRuntimeAuditEvent(parsed);
        if (auditWasm.problemFreeVerdictK3(bit(problems.length > 0)) !== 1) {
            reject(firstCode(problems, "FUNGI-REPORT-002"));
            continue;
        }
        const event = parsed;
        if (auditWasm.duplicateIdentityVerdictK3(bit(seen.has(event.eventId))) !== -1) {
            reject("FUNGI-REPORT-002");
            continue;
        }
        seen.add(event.eventId);
        eventCount++;
        byCategory[event.category]++;
        byStatus[event.status]++;
        const t = Date.parse(event.timestamp);
        if (first === undefined || t < Date.parse(first))
            first = event.timestamp;
        if (last === undefined || t > Date.parse(last))
            last = event.timestamp;
    }
    const truncated = length > MAX_REPORT_ITEMS;
    return Object.freeze({
        schema: "galerina.report.audit.v1",
        generatedAt,
        eventCount,
        byCategory: Object.freeze(byCategory),
        byStatus: Object.freeze(byStatus),
        ...(first === undefined ? {} : { firstTimestamp: first }),
        ...(last === undefined ? {} : { lastTimestamp: last }),
        rejectedLines: Object.freeze(rejectedLines),
        rejectedCodes: frozenSorted(rejectedCodes),
        truncated,
        complete: auditWasm.reportCompleteVerdictK3(bit(rejectedLines.length !== 0), bit(truncated)) === 1,
    });
}
// ── shared item reader ─────────────────────────────────────────────────────
function readItems(items, validate, label, idOf, malformedCode, duplicateCode) {
    if (!Array.isArray(items))
        throw new Error(`${malformedCode}: ${label} must be an array.`);
    const kept = [];
    const rejectedIndices = [];
    const codes = new Set();
    const seen = new Set();
    const limit = Math.min(items.length, MAX_REPORT_ITEMS);
    for (let i = 0; i < limit; i++) {
        const problems = validate(items[i], `${label}.${i}`);
        if (auditWasm.problemFreeVerdictK3(bit(problems.length > 0)) !== 1) {
            rejectedIndices.push(i);
            codes.add(firstCode(problems, malformedCode));
            continue;
        }
        const id = idOf(items[i]);
        if (auditWasm.duplicateIdentityVerdictK3(bit(seen.has(id))) !== -1) {
            rejectedIndices.push(i);
            codes.add(duplicateCode);
            continue;
        }
        seen.add(id);
        kept.push(items[i]);
    }
    const truncated = items.length > MAX_REPORT_ITEMS;
    return { kept, rejectedIndices: Object.freeze(rejectedIndices), rejectedCodes: frozenSorted(codes), truncated, complete: auditWasm.reportCompleteVerdictK3(bit(rejectedIndices.length !== 0), bit(truncated)) === 1 };
}
function createCapabilityReport(evidence, generatedAt) {
    requireTimestamp(generatedAt, "FUNGI-EVIDENCE-002");
    const read = readItems(evidence, validateCapabilityEvidence, "capabilityEvidence", (e) => e.evidenceId, "FUNGI-EVIDENCE-002", "FUNGI-EVIDENCE-003");
    const rows = new Map();
    for (const e of read.kept) {
        const row = rows.get(e.capability) ?? { allowed: 0, denied: 0 };
        if (e.decision === "allow")
            row.allowed++;
        else
            row.denied++;
        rows.set(e.capability, row);
    }
    const capabilities = [...rows.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([capability, r]) => Object.freeze({ capability, allowed: r.allowed, denied: r.denied }));
    return Object.freeze({
        schema: "galerina.report.capability.v1",
        generatedAt,
        capabilities: Object.freeze(capabilities),
        deniedCapabilities: frozenSorted(capabilities.filter((r) => r.denied > 0).map((r) => r.capability)),
        policyIds: frozenSorted(read.kept.flatMap((e) => (e.policyId === undefined ? [] : [e.policyId]))),
        rejectedIndices: read.rejectedIndices,
        rejectedCodes: read.rejectedCodes,
        truncated: read.truncated,
        complete: read.complete,
    });
}
function createEffectReport(evidence, generatedAt) {
    requireTimestamp(generatedAt, "FUNGI-EVIDENCE-002");
    const read = readItems(evidence, validateEffectEvidence, "effectEvidence", (e) => e.evidenceId, "FUNGI-EVIDENCE-002", "FUNGI-EVIDENCE-003");
    const rows = new Map();
    for (const e of read.kept) {
        const row = rows.get(e.effect) ?? { declared: false, inferred: false, transitive: false, allowed: 0, denied: 0 };
        row.declared = row.declared || e.declared;
        row.inferred = row.inferred || e.inferred;
        row.transitive = row.transitive || e.transitive;
        if (e.allowed)
            row.allowed++;
        else
            row.denied++;
        rows.set(e.effect, row);
    }
    const effects = [...rows.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([effect, r]) => Object.freeze({ effect, ...r }));
    return Object.freeze({
        schema: "galerina.report.effect.v1",
        generatedAt,
        effects: Object.freeze(effects),
        undeclaredInferredEffects: frozenSorted(effects.filter((r) => r.inferred && !r.declared).map((r) => r.effect)),
        deniedEffects: frozenSorted(effects.filter((r) => r.denied > 0).map((r) => r.effect)),
        conflictingEffects: frozenSorted(effects.filter((r) => r.denied > 0 && r.allowed > 0).map((r) => r.effect)),
        rejectedIndices: read.rejectedIndices,
        rejectedCodes: read.rejectedCodes,
        truncated: read.truncated,
        complete: read.complete,
    });
}
const DIAGNOSTIC_CODE = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const validateDenialAt = (value) => validateDenialReport(value);
function createDenialReportSummary(denials, generatedAt) {
    requireTimestamp(generatedAt, "FUNGI-DENIAL-003");
    const read = readItems(denials, validateDenialAt, "denials", (d) => d.denialId, "FUNGI-DENIAL-003", "FUNGI-DENIAL-003");
    const byCategory = countMap(DENIAL_CATEGORIES);
    for (const d of read.kept)
        byCategory[d.category]++;
    return Object.freeze({
        schema: "galerina.report.denial.v1",
        generatedAt,
        denialCount: read.kept.length,
        byCategory: Object.freeze(byCategory),
        denialIds: frozenSorted(read.kept.map((d) => d.denialId)),
        policyIds: frozenSorted(read.kept.flatMap((d) => (d.policyId === undefined ? [] : [d.policyId]))),
        runtimeIds: frozenSorted(read.kept.map((d) => d.runtimeId)),
        // Only code-shaped entries are listed; other diagnostic text is not copied.
        diagnosticCodes: frozenSorted(read.kept.flatMap((d) => d.diagnostics).filter((c) => DIAGNOSTIC_CODE.test(c))),
        rejectedIndices: read.rejectedIndices,
        rejectedCodes: read.rejectedCodes,
        truncated: read.truncated,
        complete: read.complete,
    });
}

// ---- reports/policy-risk-specialist-reports.ts ----
// Policy, risk, and specialist-hardware report contracts (TODO pass, Grok 2026-10-05).
// Zero-trust defaults, owner may revisit. Pure: no I/O. Closed vocabularies only —
// reports carry ids, counts, closed enums and diagnostic codes; never free-text
// reasons, policy bodies, model prompts, payloads, or secret material.
/** Upper bound on items one of these reports will accept. */
const MAX_CONTRACT_ITEMS = 100_000;
const POLICY_ID = /^[A-Za-z][A-Za-z0-9._-]{0,63}$/;
const CODE = /^FUNGI-[A-Z0-9-]{1,48}$/;
function requirePolicyTimestamp(value, code) {
    if (auditWasm.scalarValidityVerdictK3(bit(isAuditTimestamp(value))) !== 1)
        throw new Error(code + ": generatedAt must be ISO-8601 UTC.");
}
function readOwn(value, label) {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        throw new Error("FUNGI-REPORT-002: " + label + " must be a record.");
    }
    try {
        return Object.fromEntries(Object.keys(value).map((k) => [k, value[k]]));
    }
    catch {
        throw new Error("FUNGI-REPORT-002: " + label + " could not be read.");
    }
}
/**
 * Closed-shape read (SuperGrok C15 NB-1, zero-trust default, owner may revisit): the entry may
 * carry only the listed keys. Any other own key (enumerable or not, string or symbol) refuses the
 * whole entry instead of being silently dropped. The refused key is never echoed.
 */
function assertClosedKeys(value, label, allowed) {
    let keys;
    try {
        keys = Reflect.ownKeys(value);
    }
    catch {
        throw new Error("FUNGI-REPORT-002: " + label + " could not be read.");
    }
    for (const k of keys) {
        if (typeof k !== "string" || !allowed.includes(k))
            throw new Error("FUNGI-REPORT-002: " + label + " has a field outside its closed shape.");
    }
}
function readClosed(value, label, allowed) {
    if (typeof value !== "object" || value === null || Array.isArray(value))
        return readOwn(value, label); // throws: not a record
    assertClosedKeys(value, label, allowed); // keys only; no getter runs before the shape is accepted
    return readOwn(value, label);
}
function requireId(value, label) {
    if (typeof value !== "string" || !POLICY_ID.test(value))
        throw new Error("FUNGI-REPORT-002: " + label + " id refused.");
    return value;
}
function requireCode(value, label) {
    if (typeof value !== "string" || !CODE.test(value))
        throw new Error("FUNGI-REPORT-002: " + label + " code refused.");
    return value;
}
function freezeCodes(values, label) {
    if (!Array.isArray(values))
        throw new Error("FUNGI-REPORT-002: " + label + " must be an array.");
    if (values.length > 64)
        throw new Error("FUNGI-REPORT-005: " + label + " too long.");
    const out = [];
    for (const v of values)
        out.push(requireCode(v, label));
    return Object.freeze(out);
}
function boundedList(items, label, mapOne) {
    if (!Array.isArray(items))
        throw new Error("FUNGI-REPORT-002: " + label + " must be an array.");
    const rejectedIndexes = [];
    const accepted = [];
    const limit = Math.min(items.length, MAX_CONTRACT_ITEMS);
    for (let i = 0; i < limit; i++) {
        try {
            const one = mapOne(items[i], i);
            if (one === null)
                rejectedIndexes.push(i);
            else
                accepted.push(one);
        }
        catch {
            rejectedIndexes.push(i);
        }
    }
    const truncated = items.length > MAX_CONTRACT_ITEMS;
    return {
        accepted: Object.freeze(accepted),
        rejectedIndexes: Object.freeze(rejectedIndexes),
        truncated,
        complete: rejectedIndexes.length === 0 && !truncated,
    };
}
// ── Policy family ─────────────────────────────────────────────────────────
const POLICY_KINDS = Object.freeze([
    "network",
    "capability",
    "effect",
    "runtime",
    "data",
    "unknown",
]);
const POLICY_EFFECTIVE_DECISIONS = Object.freeze(["allow", "deny", "abstain"]);
const POLICY_CONFLICT_KINDS = Object.freeze([
    "duplicate_id",
    "contradictory_decision",
    "unknown_reference",
    "priority_tie",
]);
const POLICY_AI_SUMMARY_TOKENS = Object.freeze([
    "deny_default",
    "conflicts_present",
    "unknown_policies",
    "allow_present",
    "empty",
]);
function isPolicyKind(v) {
    return typeof v === "string" && POLICY_KINDS.includes(v);
}
function isDecision(v) {
    return typeof v === "string" && POLICY_EFFECTIVE_DECISIONS.includes(v);
}
function isConflictKind(v) {
    return typeof v === "string" && POLICY_CONFLICT_KINDS.includes(v);
}
function isAiToken(v) {
    return typeof v === "string" && POLICY_AI_SUMMARY_TOKENS.includes(v);
}
const FIELD_NAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
// Closed input shapes (C15 NB-1): an entry with any other key is rejected, not trimmed.
const POLICY_INDEX_KEYS = Object.freeze(["policyId", "kind"]);
const POLICY_DEFINITION_KEYS = Object.freeze(["policyId", "kind", "fieldNames"]);
const POLICY_EFFECTIVE_KEYS = Object.freeze(["subjectId", "policyId", "decision"]);
const POLICY_CONFLICT_KEYS = Object.freeze(["conflictId", "kind", "policyIds", "diagnosticCodes"]);
const POLICY_AI_SUMMARY_KEYS = Object.freeze(["tokens", "policyCount", "conflictCount", "denyCount", "allowCount"]);
function createPolicyIndexReport(items, generatedAt) {
    requirePolicyTimestamp(generatedAt, "FUNGI-REPORT-003");
    const seen = new Set();
    const byKind = Object.fromEntries(POLICY_KINDS.map((k) => [k, 0]));
    const listed = boundedList(items, "policy index", (raw) => {
        const o = readClosed(raw, "policy index entry", POLICY_INDEX_KEYS);
        const policyId = requireId(o.policyId, "policy");
        if (!isPolicyKind(o.kind))
            return null;
        if (seen.has(policyId))
            return null;
        seen.add(policyId);
        byKind[o.kind]++;
        return Object.freeze({ policyId, kind: o.kind });
    });
    return Object.freeze({
        schema: "galerina.report.policy-index.v1",
        generatedAt,
        entries: listed.accepted,
        byKind: Object.freeze({ ...byKind }),
        rejectedIndexes: listed.rejectedIndexes,
        truncated: listed.truncated,
        complete: listed.complete,
    });
}
function createPolicyDefinitionsReport(items, generatedAt) {
    requirePolicyTimestamp(generatedAt, "FUNGI-REPORT-003");
    const seen = new Set();
    const listed = boundedList(items, "policy definitions", (raw) => {
        const o = readClosed(raw, "policy definition", POLICY_DEFINITION_KEYS);
        const policyId = requireId(o.policyId, "policy");
        if (!isPolicyKind(o.kind))
            return null;
        if (seen.has(policyId))
            return null;
        seen.add(policyId);
        if (!Array.isArray(o.fieldNames) || o.fieldNames.length > 64)
            return null;
        const fieldNames = [];
        for (const n of o.fieldNames) {
            if (typeof n !== "string" || !FIELD_NAME.test(n))
                return null;
            fieldNames.push(n);
        }
        return Object.freeze({ policyId, kind: o.kind, fieldNames: Object.freeze(fieldNames) });
    });
    return Object.freeze({
        schema: "galerina.report.policy-definitions.v1",
        generatedAt,
        entries: listed.accepted,
        rejectedIndexes: listed.rejectedIndexes,
        truncated: listed.truncated,
        complete: listed.complete,
    });
}
function createPolicyEffectiveReport(items, generatedAt) {
    requirePolicyTimestamp(generatedAt, "FUNGI-REPORT-003");
    const byDecision = Object.fromEntries(POLICY_EFFECTIVE_DECISIONS.map((k) => [k, 0]));
    const listed = boundedList(items, "policy effective", (raw) => {
        const o = readClosed(raw, "policy effective entry", POLICY_EFFECTIVE_KEYS);
        const subjectId = requireId(o.subjectId, "subject");
        const policyId = requireId(o.policyId, "policy");
        if (!isDecision(o.decision))
            return null;
        byDecision[o.decision]++;
        return Object.freeze({ subjectId, policyId, decision: o.decision });
    });
    return Object.freeze({
        schema: "galerina.report.policy-effective.v1",
        generatedAt,
        entries: listed.accepted,
        byDecision: Object.freeze({ ...byDecision }),
        rejectedIndexes: listed.rejectedIndexes,
        truncated: listed.truncated,
        complete: listed.complete,
    });
}
function createPolicyConflictReport(items, generatedAt) {
    requirePolicyTimestamp(generatedAt, "FUNGI-REPORT-003");
    const seen = new Set();
    const byKind = Object.fromEntries(POLICY_CONFLICT_KINDS.map((k) => [k, 0]));
    const listed = boundedList(items, "policy conflicts", (raw) => {
        const o = readClosed(raw, "policy conflict", POLICY_CONFLICT_KEYS);
        const conflictId = requireId(o.conflictId, "conflict");
        if (seen.has(conflictId))
            return null;
        seen.add(conflictId);
        if (!isConflictKind(o.kind))
            return null;
        if (!Array.isArray(o.policyIds) || o.policyIds.length < 1 || o.policyIds.length > 16)
            return null;
        const policyIds = [];
        for (const id of o.policyIds)
            policyIds.push(requireId(id, "policy"));
        const diagnosticCodes = freezeCodes(o.diagnosticCodes ?? [], "conflict codes");
        byKind[o.kind]++;
        return Object.freeze({ conflictId, kind: o.kind, policyIds: Object.freeze(policyIds), diagnosticCodes });
    });
    return Object.freeze({
        schema: "galerina.report.policy-conflict.v1",
        generatedAt,
        entries: listed.accepted,
        byKind: Object.freeze({ ...byKind }),
        rejectedIndexes: listed.rejectedIndexes,
        truncated: listed.truncated,
        complete: listed.complete,
    });
}
/**
 * AI-summary report: closed tokens + counts only. Never accepts free-text summary
 * strings (those are refused so a model cannot inject prose into the report).
 */
function createPolicyAiSummaryReport(input, generatedAt) {
    requirePolicyTimestamp(generatedAt, "FUNGI-REPORT-003");
    // C16 NB-1 (zero-trust default, owner may revisit): closed-key check before any getter runs.
    assertClosedKeys(input, "policy ai summary", POLICY_AI_SUMMARY_KEYS);
    const o = readOwn(input, "policy ai summary");
    if (o.summaryText !== undefined || o.text !== undefined || o.message !== undefined || o.prompt !== undefined) {
        throw new Error("FUNGI-REPORT-002: free-text AI summary fields refused.");
    }
    if (!Array.isArray(o.tokens) || o.tokens.length > 16)
        throw new Error("FUNGI-REPORT-002: tokens refused.");
    const tokens = [];
    for (const t of o.tokens) {
        if (!isAiToken(t))
            throw new Error("FUNGI-REPORT-002: unknown AI summary token.");
        tokens.push(t);
    }
    const asCount = (v) => {
        const isInteger = typeof v === "number" && Number.isInteger(v);
        if (contractWasm.contractCountVerdictK3(bit(isInteger), bit(isInteger && v >= 0), bit(isInteger && v <= MAX_CONTRACT_ITEMS)) !== 1) {
            throw new Error("FUNGI-REPORT-002: count refused.");
        }
        return v;
    };
    return Object.freeze({
        schema: "galerina.report.policy-ai-summary.v1",
        generatedAt,
        tokens: Object.freeze(tokens),
        policyCount: asCount(o.policyCount ?? 0),
        conflictCount: asCount(o.conflictCount ?? 0),
        denyCount: asCount(o.denyCount ?? 0),
        allowCount: asCount(o.allowCount ?? 0),
        complete: true,
    });
}
// ── Risk / security family ────────────────────────────────────────────────
const RISK_SEVERITIES = Object.freeze(["info", "low", "medium", "high", "critical"]);
const RISK_KINDS = Object.freeze([
    "malicious_data",
    "exploit_resistance",
    "resource_budget",
    "taint_flow",
    "hardware_risk",
]);
// Payload-family keys (payload/sample/raw/message/reason) are outside this shape, so they still refuse the finding.
const RISK_FINDING_KEYS = Object.freeze(["findingId", "kind", "severity", "diagnosticCodes"]);
function isSeverity(v) {
    return typeof v === "string" && RISK_SEVERITIES.includes(v);
}
function createRiskReport(kind, items, generatedAt) {
    requirePolicyTimestamp(generatedAt, "FUNGI-REPORT-003");
    const seen = new Set();
    const bySeverity = Object.fromEntries(RISK_SEVERITIES.map((k) => [k, 0]));
    const listed = boundedList(items, kind, (raw) => {
        const o = readClosed(raw, kind + " finding", RISK_FINDING_KEYS);
        const findingId = requireId(o.findingId, "finding");
        if (seen.has(findingId))
            return null;
        seen.add(findingId);
        if (o.kind !== undefined && o.kind !== kind)
            return null;
        if (!isSeverity(o.severity))
            return null;
        const diagnosticCodes = freezeCodes(o.diagnosticCodes ?? [], "risk codes");
        bySeverity[o.severity]++;
        return Object.freeze({ findingId, kind, severity: o.severity, diagnosticCodes });
    });
    return Object.freeze({
        schema: "galerina.report.risk.v1",
        generatedAt,
        kind,
        findings: listed.accepted,
        bySeverity: Object.freeze({ ...bySeverity }),
        rejectedIndexes: listed.rejectedIndexes,
        truncated: listed.truncated,
        complete: listed.complete,
    });
}
const createMaliciousDataReport = (items, generatedAt) => createRiskReport("malicious_data", items, generatedAt);
const createExploitResistanceReport = (items, generatedAt) => createRiskReport("exploit_resistance", items, generatedAt);
const createResourceBudgetReport = (items, generatedAt) => createRiskReport("resource_budget", items, generatedAt);
const createTaintFlowReport = (items, generatedAt) => createRiskReport("taint_flow", items, generatedAt);
const createHardwareRiskReport = (items, generatedAt) => createRiskReport("hardware_risk", items, generatedAt);
// ── Specialist / accelerator family ───────────────────────────────────────
// Local closed vocabularies (package border admits no @galerina/core-compute).
const SPECIALIST_HARDWARE_CLASSES = Object.freeze([
    "cpu",
    "gpu",
    "npu",
    "tpu",
    "vpu",
    "fpga",
    "asic",
]);
const SPECIALIST_AVAILABILITIES = Object.freeze([
    "available",
    "planning_only",
    "unavailable",
    "unknown",
]);
const SPECIALIST_SENSITIVITIES = Object.freeze([
    "public",
    "internal",
    "confidential",
    "restricted",
    "secret",
]);
const SPECIALIST_PRECISIONS = Object.freeze([
    "fp32",
    "fp16",
    "bf16",
    "int8",
    "int4",
    "binary",
    "ternary",
    "mixed",
]);
const FALLBACK_TARGETS = Object.freeze(["cpu", "wasm", "none"]);
function isHw(v) {
    return typeof v === "string" && SPECIALIST_HARDWARE_CLASSES.includes(v);
}
function isAvail(v) {
    return typeof v === "string" && SPECIALIST_AVAILABILITIES.includes(v);
}
function isSens(v) {
    return typeof v === "string" && SPECIALIST_SENSITIVITIES.includes(v);
}
function isPrec(v) {
    return typeof v === "string" && SPECIALIST_PRECISIONS.includes(v);
}
function isFallback(v) {
    return typeof v === "string" && FALLBACK_TARGETS.includes(v);
}
const SPECIALIST_HARDWARE_KEYS = Object.freeze(["targetId", "hardwareClass", "availability"]);
const ACCELERATOR_CAPABILITY_KEYS = Object.freeze(["targetId", "hardwareClass", "capabilityIds", "admitted"]);
const ACCELERATOR_FALLBACK_KEYS = Object.freeze(["fromClass", "toTarget", "diagnosticCodes"]);
const DATA_SENSITIVITY_KEYS = Object.freeze(["targetId", "maxSensitivity", "requestedSensitivity", "allowed"]);
const PRECISION_COMPATIBILITY_KEYS = Object.freeze(["targetId", "requested", "supported", "compatible"]);
const SENS_RANK = Object.freeze({
    public: 0,
    internal: 1,
    confidential: 2,
    restricted: 3,
    secret: 4,
});
function createSpecialistHardwareReport(items, generatedAt) {
    requirePolicyTimestamp(generatedAt, "FUNGI-REPORT-003");
    const seen = new Set();
    const byClass = Object.fromEntries(SPECIALIST_HARDWARE_CLASSES.map((k) => [k, 0]));
    const listed = boundedList(items, "specialist hardware", (raw) => {
        const o = readClosed(raw, "specialist hardware entry", SPECIALIST_HARDWARE_KEYS);
        const targetId = requireId(o.targetId, "target");
        if (seen.has(targetId))
            return null;
        seen.add(targetId);
        if (!isHw(o.hardwareClass) || !isAvail(o.availability))
            return null;
        // Zero-trust v1 freeze: non-cpu cannot claim available.
        if (contractWasm.nonCpuAvailableClaimK3(bit(o.availability === "available"), bit(o.hardwareClass === "cpu")) !== -1)
            return null;
        const v1Executable = contractWasm.specialistV1ExecutableK3(bit(o.hardwareClass === "cpu"), bit(o.availability === "available")) === 1;
        byClass[o.hardwareClass]++;
        return Object.freeze({ targetId, hardwareClass: o.hardwareClass, availability: o.availability, v1Executable });
    });
    return Object.freeze({
        schema: "galerina.report.specialist-hardware.v1",
        generatedAt,
        entries: listed.accepted,
        byClass: Object.freeze({ ...byClass }),
        rejectedIndexes: listed.rejectedIndexes,
        truncated: listed.truncated,
        complete: listed.complete,
    });
}
function createAcceleratorCapabilityReport(items, generatedAt) {
    requirePolicyTimestamp(generatedAt, "FUNGI-REPORT-003");
    const seen = new Set();
    const listed = boundedList(items, "accelerator capability", (raw) => {
        const o = readClosed(raw, "accelerator capability", ACCELERATOR_CAPABILITY_KEYS);
        const targetId = requireId(o.targetId, "target");
        if (seen.has(targetId))
            return null;
        seen.add(targetId);
        if (!isHw(o.hardwareClass))
            return null;
        if (!Array.isArray(o.capabilityIds) || o.capabilityIds.length > 32)
            return null;
        const capabilityIds = [];
        for (const id of o.capabilityIds)
            capabilityIds.push(requireId(id, "capability"));
        // Zero-trust: non-cpu accelerators are never admitted on this report surface.
        const admitted = contractWasm.acceleratorAdmittedK3(bit(o.hardwareClass === "cpu"), bit(o.admitted === true)) === 1;
        if (contractWasm.nonCpuAdmittedClaimK3(bit(o.admitted === true), bit(o.hardwareClass === "cpu")) !== -1)
            return null;
        if (typeof o.admitted !== "boolean")
            return null;
        return Object.freeze({
            targetId,
            hardwareClass: o.hardwareClass,
            capabilityIds: Object.freeze(capabilityIds),
            admitted,
        });
    });
    return Object.freeze({
        schema: "galerina.report.accelerator-capability.v1",
        generatedAt,
        entries: listed.accepted,
        rejectedIndexes: listed.rejectedIndexes,
        truncated: listed.truncated,
        complete: listed.complete,
    });
}
function createAcceleratorFallbackReport(items, generatedAt) {
    requirePolicyTimestamp(generatedAt, "FUNGI-REPORT-003");
    const listed = boundedList(items, "accelerator fallback", (raw) => {
        const o = readClosed(raw, "accelerator fallback", ACCELERATOR_FALLBACK_KEYS);
        if (!isHw(o.fromClass) || !isFallback(o.toTarget))
            return null;
        // Executable fallback under v1 is always cpu (or none); wasm is advisory only.
        if (contractWasm.fallbackNoneFromCpuK3(bit(o.toTarget === "none"), bit(o.fromClass === "cpu")) !== -1)
            return null;
        const diagnosticCodes = freezeCodes(o.diagnosticCodes ?? [], "fallback codes");
        return Object.freeze({ fromClass: o.fromClass, toTarget: o.toTarget, diagnosticCodes });
    });
    return Object.freeze({
        schema: "galerina.report.accelerator-fallback.v1",
        generatedAt,
        entries: listed.accepted,
        rejectedIndexes: listed.rejectedIndexes,
        truncated: listed.truncated,
        complete: listed.complete,
    });
}
function createDataSensitivityReport(items, generatedAt) {
    requirePolicyTimestamp(generatedAt, "FUNGI-REPORT-003");
    const seen = new Set();
    const listed = boundedList(items, "data sensitivity", (raw) => {
        const o = readClosed(raw, "data sensitivity", DATA_SENSITIVITY_KEYS);
        const targetId = requireId(o.targetId, "target");
        if (seen.has(targetId))
            return null;
        seen.add(targetId);
        if (!isSens(o.maxSensitivity) || !isSens(o.requestedSensitivity))
            return null;
        const allowed = contractWasm.sensitivityAllowedK3(SENS_RANK[o.requestedSensitivity], SENS_RANK[o.maxSensitivity]) === 1;
        // Caller cannot force allowed=true when the ranks forbid it.
        if (o.allowed === true && !allowed)
            return null;
        if (contractWasm.claimedBooleanDisagreesK3(bit(typeof o.allowed === "boolean"), bit(o.allowed !== allowed)) !== -1)
            return null;
        return Object.freeze({
            targetId,
            maxSensitivity: o.maxSensitivity,
            requestedSensitivity: o.requestedSensitivity,
            allowed,
        });
    });
    return Object.freeze({
        schema: "galerina.report.data-sensitivity.v1",
        generatedAt,
        entries: listed.accepted,
        rejectedIndexes: listed.rejectedIndexes,
        truncated: listed.truncated,
        complete: listed.complete,
    });
}
function createPrecisionCompatibilityReport(items, generatedAt) {
    requirePolicyTimestamp(generatedAt, "FUNGI-REPORT-003");
    const seen = new Set();
    const listed = boundedList(items, "precision compatibility", (raw) => {
        const o = readClosed(raw, "precision compatibility", PRECISION_COMPATIBILITY_KEYS);
        const targetId = requireId(o.targetId, "target");
        if (seen.has(targetId))
            return null;
        seen.add(targetId);
        if (!isPrec(o.requested) || !Array.isArray(o.supported) || o.supported.length > 16)
            return null;
        const supported = [];
        for (const p of o.supported) {
            if (!isPrec(p))
                return null;
            supported.push(p);
        }
        const compatible = supported.includes(o.requested);
        if (o.compatible === true && !compatible)
            return null;
        if (contractWasm.claimedBooleanDisagreesK3(bit(typeof o.compatible === "boolean"), bit(o.compatible !== compatible)) !== -1)
            return null;
        return Object.freeze({
            targetId,
            requested: o.requested,
            supported: Object.freeze(supported),
            compatible,
        });
    });
    return Object.freeze({
        schema: "galerina.report.precision-compatibility.v1",
        generatedAt,
        entries: listed.accepted,
        rejectedIndexes: listed.rejectedIndexes,
        truncated: listed.truncated,
        complete: listed.complete,
    });
}

// ---- reports/runtime-health.ts ----
// Runtime health schema (TODO "runtime health schema", Grok 2026-10-06;
// zero-trust defaults, owner may revisit).
//
// Grounded in docs/runtime-audit-log-schema-and-execution-proof.md section 30
// "Runtime Health Schema" (the eight fields below, in that order) and section 33
// (`runtime-health.json` = runtime metrics). The record shape is EXACTLY the
// documented one: no schemaVersion, no extra fields, nothing invented.
//
// OWNER-REVISIT picks (the doc gives an example, not types or ranges; NOT spec):
//  - timestamp: ISO-8601 UTC, same rule as audit events (isAuditTimestamp).
//  - runtime: the package audit id pattern (isAuditId) and no secret material.
//  - cpuLoad: finite number >= 0 (no upper bound: the doc does not say whether
//    it is a 0..1 fraction or a load average).
//  - memoryUsageMb, schedulerQueueDepth, activeExecutions, fallbackCount,
//    denialCount: non-negative safe integers (all examples are integers).
//  - codes reuse FUNGI-REPORT-002 (field missing/invalid/outside the closed
//    shape), FUNGI-REPORT-003 (timestamp) and FUNGI-REPORT-004 (secret), as the
//    #87 report contracts do. No new code family.
//
// Zero-trust: descriptor snapshot (getters never run), closed keys (unknown or
// symbol keys refuse without being echoed), no null/NaN collapse, never throws.
// Pure: no I/O, no clock; the caller supplies the timestamp.
/** Report file name from docs section 33. */
const RUNTIME_HEALTH_REPORT_FILE = "runtime-health.json";
/** The documented fields, in documented order. */
const RUNTIME_HEALTH_FIELDS = Object.freeze([
    "timestamp",
    "runtime",
    "cpuLoad",
    "memoryUsageMb",
    "schedulerQueueDepth",
    "activeExecutions",
    "fallbackCount",
    "denialCount",
]);
const COUNT_FIELDS = Object.freeze([
    "memoryUsageMb",
    "schedulerQueueDepth",
    "activeExecutions",
    "fallbackCount",
    "denialCount",
]);
const diag = (code, message, field) => Object.freeze({ code, severity: "error", message, field });
const refuse = (d) => Object.freeze({ ok: false, diagnostics: Object.freeze([d]) });
function snapshot(value) {
    try {
        if (value === null || typeof value !== "object" || Array.isArray(value))
            return undefined;
        const proto = Object.getPrototypeOf(value);
        if (proto !== Object.prototype && proto !== null)
            return undefined;
        const keys = Reflect.ownKeys(value);
        if (keys.length > RUNTIME_HEALTH_FIELDS.length)
            return undefined;
        const out = new Map();
        for (const key of keys) {
            if (typeof key !== "string" || !RUNTIME_HEALTH_FIELDS.includes(key))
                return undefined;
            const d = Object.getOwnPropertyDescriptor(value, key);
            if (d === undefined || !("value" in d) || d.get !== undefined || d.set !== undefined)
                return undefined;
            out.set(key, d.value);
        }
        return out;
    }
    catch {
        return undefined;
    }
}
/**
 * Validate an untrusted runtime-health record against the documented shape.
 * Returns a detached frozen copy on success. Never throws.
 */
function validateRuntimeHealth(input) {
    try {
        const snap = snapshot(input);
        if (snap === undefined) {
            return refuse(diag("FUNGI-REPORT-002", "Runtime health must be a plain data record with only the documented fields.", "record"));
        }
        const diagnostics = [];
        for (const field of RUNTIME_HEALTH_FIELDS) {
            if (!snap.has(field))
                diagnostics.push(diag("FUNGI-REPORT-002", "Runtime health is missing a required field.", field));
        }
        if (diagnostics.length > 0)
            return Object.freeze({ ok: false, diagnostics: Object.freeze(diagnostics) });
        const timestamp = snap.get("timestamp");
        if (auditWasm.scalarValidityVerdictK3(bit(isAuditTimestamp(timestamp))) !== 1)
            diagnostics.push(diag("FUNGI-REPORT-003", "Runtime health timestamp is not an ISO-8601 UTC timestamp.", "timestamp"));
        const runtime = snap.get("runtime");
        if (typeof runtime !== "string" || containsSecretMaterial(runtime)) {
            diagnostics.push(typeof runtime === "string"
                ? diag("FUNGI-REPORT-004", "Runtime health runtime contains secret material.", "runtime")
                : diag("FUNGI-REPORT-002", "Runtime health runtime is invalid.", "runtime"));
        }
        else if (!isAuditId(runtime)) {
            diagnostics.push(diag("FUNGI-REPORT-002", "Runtime health runtime is invalid.", "runtime"));
        }
        const cpuLoad = snap.get("cpuLoad");
        const cpuLoadIsNumber = typeof cpuLoad === "number";
        if (contractWasm.cpuLoadVerdictK3(bit(cpuLoadIsNumber), bit(cpuLoadIsNumber && Number.isFinite(cpuLoad)), bit(cpuLoadIsNumber && cpuLoad >= 0)) !== 1) {
            diagnostics.push(diag("FUNGI-REPORT-002", "Runtime health cpuLoad must be a finite non-negative number.", "cpuLoad"));
        }
        for (const field of COUNT_FIELDS) {
            const v = snap.get(field);
            const vIsNumber = typeof v === "number";
            if (contractWasm.healthCountVerdictK3(bit(vIsNumber), bit(vIsNumber && Number.isSafeInteger(v)), bit(vIsNumber && v >= 0)) !== 1) {
                diagnostics.push(diag("FUNGI-REPORT-002", "Runtime health count must be a non-negative safe integer.", field));
            }
        }
        if (diagnostics.length > 0)
            return Object.freeze({ ok: false, diagnostics: Object.freeze(diagnostics) });
        const value = Object.freeze({
            timestamp: timestamp,
            runtime: runtime,
            cpuLoad: cpuLoad === 0 ? 0 : cpuLoad, // normalise -0
            memoryUsageMb: snap.get("memoryUsageMb"),
            schedulerQueueDepth: snap.get("schedulerQueueDepth"),
            activeExecutions: snap.get("activeExecutions"),
            fallbackCount: snap.get("fallbackCount"),
            denialCount: snap.get("denialCount"),
        });
        return Object.freeze({ ok: true, value });
    }
    catch {
        return refuse(diag("FUNGI-REPORT-002", "Runtime health refused after an unexpected failure.", "record"));
    }
}
/**
 * Serialize a runtime-health record for `runtime-health.json` in documented
 * field order. Re-validates first; returns undefined on refusal. Never throws.
 */
function serializeRuntimeHealth(input) {
    try {
        const r = validateRuntimeHealth(input);
        if (!r.ok)
            return undefined;
        const v = r.value;
        const ordered = {};
        for (const field of RUNTIME_HEALTH_FIELDS)
            ordered[field] = v[field];
        return JSON.stringify(ordered, null, 2) + "\n";
    }
    catch {
        return undefined;
    }
}

// ---- reports/scheduler-evidence.ts ----
// Scheduler evidence event shape (TODO "scheduler evidence event shape", Grok
// 2026-10-06; zero-trust defaults, owner may revisit).
//
// Grounded in docs/runtime-audit-log-schema-and-execution-proof.md:
//  - section 31 "Scheduler Evidence Example":
//      { category: "scheduler", event: "execution_queued", traceId, queue, priority }
//  - section 17 "Runtime Event Example":
//      { category: "scheduler", event: "task_scheduled", traceId, scheduler, task, target }
// Each documented event has EXACTLY its documented fields: no schemaVersion,
// no timestamp, no extra fields, nothing invented. Only the two documented
// events exist; anything else refuses.
//
// Scheduler evidence is NOT converted into a galerina.runtime.audit.v1 event:
// the frozen v1 RuntimeAuditCategory set has no "scheduler" category, and this
// module does not widen it (that is an owner decision).
//
// OWNER-REVISIT picks (the doc gives examples, not types; NOT spec):
//  - traceId, queue, scheduler, task, priority: the package audit id pattern
//    (isAuditId) and no secret material. priority is NOT a closed vocabulary:
//    the doc shows only "normal" and this module does not invent the others.
//  - target: the existing 11-value REPORT_RUNTIME_TARGETS vocabulary.
//  - codes reuse FUNGI-REPORT-002 (missing/invalid/outside the closed shape)
//    and FUNGI-REPORT-004 (secret), as runtime-health does. No new code family.
//
// Zero-trust: descriptor schedulerSnapshot (getters never run), closed keys (unknown or
// symbol keys refuseScheduler without being echoed), never throws. Pure: no I/O, no clock.
/** The documented scheduler events (sections 17 and 31). */
const SCHEDULER_EVIDENCE_EVENTS = Object.freeze(["execution_queued", "task_scheduled"]);
/** Documented field order per event. */
const SCHEDULER_EVIDENCE_FIELDS = Object.freeze({
    execution_queued: Object.freeze(["category", "event", "traceId", "queue", "priority"]),
    task_scheduled: Object.freeze(["category", "event", "traceId", "scheduler", "task", "target"]),
});
const ALL_FIELDS = Object.freeze([
    "category", "event", "traceId", "queue", "priority", "scheduler", "task", "target",
]);
const schedulerDiag = (code, message, field) => Object.freeze({ code, severity: "error", message, field });
const refuseScheduler = (d) => Object.freeze({ ok: false, diagnostics: Object.freeze([d]) });
function schedulerSnapshot(value) {
    try {
        if (value === null || typeof value !== "object" || Array.isArray(value))
            return undefined;
        const proto = Object.getPrototypeOf(value);
        if (proto !== Object.prototype && proto !== null)
            return undefined;
        const keys = Reflect.ownKeys(value);
        if (keys.length > ALL_FIELDS.length)
            return undefined;
        const out = new Map();
        for (const key of keys) {
            if (typeof key !== "string" || !ALL_FIELDS.includes(key))
                return undefined;
            const d = Object.getOwnPropertyDescriptor(value, key);
            if (d === undefined || !("value" in d) || d.get !== undefined || d.set !== undefined)
                return undefined;
            out.set(key, d.value);
        }
        return out;
    }
    catch {
        return undefined;
    }
}
function checkToken(snap, field, out) {
    const v = snap.get(field);
    const isString = typeof v === "string";
    const code = contractWasm.tokenCheckCode(bit(isString), bit(isString && containsSecretMaterial(v)), bit(isAuditId(v)));
    if (code === 3)
        return;
    if (code === 1) {
        out.push(schedulerDiag("FUNGI-REPORT-004", "Scheduler evidence field contains secret material.", field));
        return;
    }
    out.push(schedulerDiag("FUNGI-REPORT-002", "Scheduler evidence field is invalid.", field));
}
/**
 * Validate an untrusted scheduler evidence record against the documented
 * shape for its event. Returns a detached frozen copy on success. Never throws.
 */
function validateSchedulerEvidence(input) {
    try {
        const snap = schedulerSnapshot(input);
        if (snap === undefined) {
            return refuseScheduler(schedulerDiag("FUNGI-REPORT-002", "Scheduler evidence must be a plain data record with only documented fields.", "record"));
        }
        if (snap.get("category") !== "scheduler") {
            return refuseScheduler(schedulerDiag("FUNGI-REPORT-002", "Scheduler evidence category must be \"scheduler\".", "category"));
        }
        const event = snap.get("event");
        if (typeof event !== "string" || !SCHEDULER_EVIDENCE_EVENTS.includes(event)) {
            return refuseScheduler(schedulerDiag("FUNGI-REPORT-002", "Scheduler evidence event is not a documented scheduler event.", "event"));
        }
        const fields = SCHEDULER_EVIDENCE_FIELDS[event];
        const diagnostics = [];
        // Closed per-event shape: a field documented for the other event refuses.
        for (const key of snap.keys()) {
            if (!fields.includes(key)) {
                return refuseScheduler(schedulerDiag("FUNGI-REPORT-002", "Scheduler evidence has a field outside the documented shape for its event.", "record"));
            }
        }
        for (const field of fields) {
            if (!snap.has(field))
                diagnostics.push(schedulerDiag("FUNGI-REPORT-002", "Scheduler evidence is missing a required field.", field));
        }
        if (diagnostics.length > 0)
            return Object.freeze({ ok: false, diagnostics: Object.freeze(diagnostics) });
        if (event === "execution_queued") {
            for (const field of ["traceId", "queue", "priority"])
                checkToken(snap, field, diagnostics);
            if (diagnostics.length > 0)
                return Object.freeze({ ok: false, diagnostics: Object.freeze(diagnostics) });
            const value = Object.freeze({
                category: "scheduler",
                event: "execution_queued",
                traceId: snap.get("traceId"),
                queue: snap.get("queue"),
                priority: snap.get("priority"),
            });
            return Object.freeze({ ok: true, value });
        }
        for (const field of ["traceId", "scheduler", "task"])
            checkToken(snap, field, diagnostics);
        const target = snap.get("target");
        if (auditWasm.closedSetVerdictK3(bit(typeof target === "string"), bit(typeof target === "string" && REPORT_RUNTIME_TARGETS.includes(target))) !== 1) {
            diagnostics.push(schedulerDiag("FUNGI-REPORT-002", "Scheduler evidence target is not a known runtime target.", "target"));
        }
        if (diagnostics.length > 0)
            return Object.freeze({ ok: false, diagnostics: Object.freeze(diagnostics) });
        const value = Object.freeze({
            category: "scheduler",
            event: "task_scheduled",
            traceId: snap.get("traceId"),
            scheduler: snap.get("scheduler"),
            task: snap.get("task"),
            target: target,
        });
        return Object.freeze({ ok: true, value });
    }
    catch {
        return refuseScheduler(schedulerDiag("FUNGI-REPORT-002", "Scheduler evidence refused after an unexpected failure.", "record"));
    }
}
/**
 * Serialize scheduler evidence as one JSONL line (no trailing newline) in
 * documented field order. Re-validates first; returns undefined on refusal.
 * Never throws.
 */
function serializeSchedulerEvidence(input) {
    try {
        const r = validateSchedulerEvidence(input);
        if (!r.ok)
            return undefined;
        const v = r.value;
        const ordered = {};
        for (const field of SCHEDULER_EVIDENCE_FIELDS[r.value.event])
            ordered[field] = v[field];
        return JSON.stringify(ordered);
    }
    catch {
        return undefined;
    }
}

// ---- hold-pin.ts ----
// hold-pin.ts — package side of the core-reports HOLD row.
//
// This package never mints a new audit-code family, never expands the frozen
// eight-category v1 set, never adds a v1 trace-correlation key, and never
// converts scheduler evidence into a v1 audit event.
const CORE_REPORTS_HOLD_PIN_SCHEMA = "galerina.core-reports.hold-pin.v1";
const CORE_REPORTS_HOLD_TOPICS = Object.freeze([
    "fungi-audit-codes",
    "audit-categories-10",
    "v1-trace-correlation",
    "scheduler-as-v1",
]);
const AUTHORITY_KEYS = new Set([
    "lease", "vokLease", "vokDecision", "decision", "grant", "receipt", "admission",
    "admissionToken", "capabilityToken", "executor", "dispatch", "allow", "authority",
    "kernel", "traceId", "FUNGI_AUDIT", "categoryTen",
]);
const TOPIC_SET = new Set(CORE_REPORTS_HOLD_TOPICS);
function isPlainDataObject(value) {
    if (value === null || typeof value !== "object" || Array.isArray(value))
        return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
}
function hasAuthorityField(value, depth) {
    if (depth > 8 || value === null || typeof value !== "object")
        return false;
    for (const key of Reflect.ownKeys(value)) {
        if (typeof key === "string" && AUTHORITY_KEYS.has(key))
            return true;
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (descriptor === undefined || !("value" in descriptor))
            return true;
        if (hasAuthorityField(descriptor.value, depth + 1))
            return true;
    }
    return false;
}
function refusal(code) {
    return Object.freeze({
        kind: "REFUSED",
        code,
        authorityReleased: false,
        admissionAuthority: false,
    });
}
/**
 * Package a HOLD-row *request*. Never admits the act.
 * Status is always REQUESTED_NOT_ADMITTED.
 */
function prepareCoreReportsHoldRequest(input) {
    const authorityPresent = hasAuthorityField(input, 0);
    if (authorityPresent) {
        contractWasm.holdRequestCode(1, 0, 0);
        return refusal("REPORT_HOLD_REQUEST_AUTHORITY_FIELD_PRESENT");
    }
    const plainObject = isPlainDataObject(input);
    if (!plainObject) {
        contractWasm.holdRequestCode(0, 0, 0);
        return refusal("REPORT_HOLD_REQUEST_MALFORMED");
    }
    const topic = input.topic;
    const topicKnown = typeof topic === "string" && TOPIC_SET.has(topic);
    if (contractWasm.holdRequestCode(0, 1, bit(topicKnown)) !== 3) {
        return refusal("REPORT_HOLD_REQUEST_MALFORMED");
    }
    return Object.freeze({
        kind: "CORE_REPORTS_HOLD_REQUEST",
        schema: CORE_REPORTS_HOLD_PIN_SCHEMA,
        status: "REQUESTED_NOT_ADMITTED",
        topic: topic,
        requires: Object.freeze({
            ownerDecision: true,
            categoryVocabularyOwner: true,
            auditCodeFamilyOwner: true,
        }),
        authorityReleased: false,
        admissionAuthority: false,
    });
}
function mintFungiAuditCodes(_input) {
    contractWasm.holdForbiddenActK3();
    return refusal("REPORT_FUNGI_AUDIT_FORBIDDEN");
}
function expandRuntimeAuditCategoriesToTen(_input) {
    contractWasm.holdForbiddenActK3();
    return refusal("REPORT_AUDIT_CATEGORIES_10_FORBIDDEN");
}
function addV1TraceCorrelationKey(_input) {
    contractWasm.holdForbiddenActK3();
    return refusal("REPORT_V1_TRACE_ID_FORBIDDEN");
}
function convertSchedulerEvidenceToV1Audit(_input) {
    contractWasm.holdForbiddenActK3();
    return refusal("REPORT_SCHEDULER_AS_V1_FORBIDDEN");
}

export {
  AI_DIGEST_MAX_INPUT,
  AI_DIGEST_MAX_ITEMS,
  AI_DIGEST_MAX_TEXT,
  AUDIT_MESSAGE_MAX,
  AUDIT_METADATA_MAX_KEYS,
  AUDIT_REDACTED,
  CONSOLE_DUMP_LIMITS,
  CONSOLE_LEVELS,
  CONSOLE_REDACTED,
  CONSOLE_REPORT_SCHEMA,
  CORE_REPORTS_HOLD_PIN_SCHEMA,
  CORE_REPORTS_HOLD_TOPICS,
  DENIAL_CATEGORIES,
  FALLBACK_TARGETS,
  FUNGI_DENIAL_CODES,
  FUNGI_EVIDENCE_CODES,
  FUNGI_PROOF_CODES,
  FUNGI_REPORT_CODES,
  MAX_AUDIT_LINE_LENGTH,
  MAX_CONTRACT_ITEMS,
  MAX_REPORT_ITEMS,
  POLICY_AI_SUMMARY_TOKENS,
  POLICY_CONFLICT_KINDS,
  POLICY_EFFECTIVE_DECISIONS,
  POLICY_KINDS,
  PROOF_HASH_FIELDS,
  REPORT_RUNTIME_TARGETS,
  RISK_KINDS,
  RISK_SEVERITIES,
  RUNTIME_AUDIT_CATEGORIES,
  RUNTIME_AUDIT_REFERENCE_TYPES,
  RUNTIME_AUDIT_STATUSES,
  RUNTIME_AUDIT_STATUSES_V01,
  RUNTIME_HEALTH_FIELDS,
  RUNTIME_HEALTH_REPORT_FILE,
  SCHEDULER_EVIDENCE_EVENTS,
  SCHEDULER_EVIDENCE_FIELDS,
  SPECIALIST_AVAILABILITIES,
  SPECIALIST_HARDWARE_CLASSES,
  SPECIALIST_PRECISIONS,
  SPECIALIST_SENSITIVITIES,
  addV1TraceCorrelationKey,
  aiErrorDigest,
  aiProjectDigest,
  aiRouteDigest,
  aiSafePath,
  aiSafeText,
  aiTypeDigest,
  appendAuditEvent,
  buildExecutionProof,
  buildRuntimeEvidence,
  capabilityEvidenceAuditEvent,
  consolePolicy,
  containsSecretMaterial,
  convertSchedulerEvidenceToV1Audit,
  createAcceleratorCapabilityReport,
  createAcceleratorFallbackReport,
  createAiGuideReport,
  createAsyncReport,
  createAuditReport,
  createBuildCacheReport,
  createBuildReport,
  createCapabilityReport,
  createConsoleRecorder,
  createCustomReport,
  createDataSensitivityReport,
  createDenialReport,
  createDenialReportSummary,
  createEffectReport,
  createExploitResistanceReport,
  createFlowTraceReport,
  createHardwareRiskReport,
  createIntentReport,
  createMaliciousDataReport,
  createPolicyAiSummaryReport,
  createPolicyConflictReport,
  createPolicyDefinitionsReport,
  createPolicyEffectiveReport,
  createPolicyIndexReport,
  createPrecisionCompatibilityReport,
  createProcessingReport,
  createProofReport,
  createReportDiagnostic,
  createReportMetadata,
  createResourceBudgetReport,
  createRuntimeReport,
  createSafetyReport,
  createSecurityReport,
  createSpecialistHardwareReport,
  createStorageReport,
  createTaintFlowReport,
  createTargetReport,
  createTaskReport,
  defineReportGenerator,
  effectEvidenceAuditEvent,
  expandRuntimeAuditCategoriesToTen,
  hashProofInputs,
  isAuditId,
  isAuditTimestamp,
  isRuntimeAuditReference,
  mintFungiAuditCodes,
  prepareCoreReportsHoldRequest,
  proofIdFor,
  redactAuditText,
  renderConsoleScope,
  renderConsoleValue,
  serializeAuditEvent,
  serializeDenialReport,
  serializeReportJson,
  serializeRuntimeHealth,
  serializeSchedulerEvidence,
  sha256,
  sha256Bytes,
  sha256Hex,
  summarizeDiagnostics,
  summarizeLargeJson,
  summarizeRuntimeEvidence,
  validateAuditSafety,
  validateCapabilityEvidence,
  validateDenialReport,
  validateEffectEvidence,
  validateExecutionProof,
  validateExecutionProofShape,
  validateLoReport,
  validateRuntimeAuditEvent,
  validateRuntimeHealth,
  validateSchedulerEvidence,
};
