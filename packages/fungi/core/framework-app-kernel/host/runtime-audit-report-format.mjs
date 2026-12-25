import { k3if, isSafeI32, runtimeAuditReportPolicy, evalSliceK3 } from "./_k3.mjs";
export const FUNGI_APPK_RAR_001 = "FUNGI-APPK-RAR-001";
export const FUNGI_APPK_RAR_002 = "FUNGI-APPK-RAR-002";
export const FUNGI_APPK_RAR_003 = "FUNGI-APPK-RAR-003";
export const FUNGI_APPK_RAR_004 = "FUNGI-APPK-RAR-004";
export const FUNGI_APPK_RAR_005 = "FUNGI-APPK-RAR-005";
export const RUNTIME_AUDIT_REPORT_FORMAT_SCHEMA = "galerina.app-kernel.runtime-audit-report-format/v1";
export const RUNTIME_AUDIT_REPORT_DEFAULT_DECISIONS = Object.freeze(["deny"]);
export const RUNTIME_AUDIT_REPORT_REDACTION = Object.freeze(["required"]);
export const RUNTIME_AUDIT_REPORT_INCLUDE_SECRETS = Object.freeze(["deny"]);
export const APP_KERNEL_REPORT_KINDS = Object.freeze([
    "ai-guide",
    "api-manifest",
    "auth",
    "crash",
    "crash-risk",
    "csrf",
    "data",
    "idempotency",
    "load-control",
    "map-manifest",
    "memory",
    "response-security",
    "secret",
    "security",
    "target",
]);
export const RUNTIME_AUDIT_REPORT_RESERVED_KINDS = Object.freeze(["idempotency"]);
export const RUNTIME_AUDIT_REPORT_FORMAT_FIELDS = Object.freeze([
    "schema",
    "name",
    "defaultDecision",
    "admittedReports",
    "redaction",
    "includeSecrets",
    "maxEventsPerReport",
    "diagnostics",
]);
const isTypeName = (v) => evalSliceK3(runtimeAuditReportPolicy, "isTypeNameK3", v, 64) === 1;
const MAX_REPORTS = APP_KERNEL_REPORT_KINDS.length;
const MAX_LIST = 4096;
const MAX_TOKEN = 128;
const MIN_EVENTS = 1;
const MAX_EVENTS = 100_000;
const DEFAULT_DECISION_SET = new Set(RUNTIME_AUDIT_REPORT_DEFAULT_DECISIONS);
const REDACTION_SET = new Set(RUNTIME_AUDIT_REPORT_REDACTION);
const INCLUDE_SECRETS_SET = new Set(RUNTIME_AUDIT_REPORT_INCLUDE_SECRETS);
const KIND_SET = new Set(APP_KERNEL_REPORT_KINDS);
const RESERVED_KIND_SET = new Set(RUNTIME_AUDIT_REPORT_RESERVED_KINDS);
const diag = (code, message, field) => Object.freeze({ code, severity: "error", message, field });
function snapshotRecord(value, maxKeys) {
    try {
        if (k3if(value === null || typeof value !== "object" || Array.isArray(value)))
            return { ok: false };
        const proto = Object.getPrototypeOf(value);
        if (k3if(proto !== Object.prototype && proto !== null))
            return { ok: false };
        const values = new Map();
        const keys = Reflect.ownKeys(value);
        if (k3if(keys.length > maxKeys))
            return { ok: false };
        for (const key of keys) {
            if (k3if(typeof key !== "string"))
                return { ok: false };
            const d = Object.getOwnPropertyDescriptor(value, key);
            if (k3if(d === undefined || !("value" in d) || d.get !== undefined || d.set !== undefined))
                return { ok: false };
            values.set(key, d.value);
        }
        return { ok: true, values };
    }
    catch {
        return { ok: false };
    }
}
function snapshotArray(value, max) {
    try {
        if (k3if(!Array.isArray(value)))
            return undefined;
        const length = Object.getOwnPropertyDescriptor(value, "length")?.value;
        if (k3if(typeof length !== "number" || !Number.isSafeInteger(length) || length < 0 || length > max))
            return undefined;
        const keys = Reflect.ownKeys(value);
        if (k3if(keys.length !== length + 1))
            return undefined;
        const out = [];
        for (let i = 0; i < length; i += 1) {
            const d = Object.getOwnPropertyDescriptor(value, String(i));
            if (k3if(d === undefined || !("value" in d) || d.get !== undefined || d.set !== undefined))
                return undefined;
            out.push(d.value);
        }
        return out;
    }
    catch {
        return undefined;
    }
}
function strictlyAscending(xs) {
    return xs.every((x, i) => i === 0 || xs[i - 1] < x);
}
function requireKeysSubset(snap, allowed, required, field, out) {
    const allowedSet = new Set(allowed);
    for (const key of snap.values.keys()) {
        if (k3if(!allowedSet.has(key))) {
            out.push(diag(FUNGI_APPK_RAR_001, "Record has a key outside the closed shape.", field));
            return false;
        }
    }
    for (const key of required) {
        if (k3if(!snap.values.has(key))) {
            out.push(diag(FUNGI_APPK_RAR_001, "Record is missing a required field.", field));
            return false;
        }
    }
    return true;
}
function readPositiveSafeInt(value, field, min, max, out) {
    if (k3if(typeof value !== "number" ||
        !Number.isFinite(value) ||
        !Number.isSafeInteger(value) ||
        value < min ||
        value > max)) {
        out.push(diag(FUNGI_APPK_RAR_002, "Numeric limit is outside the closed domain.", field));
        return undefined;
    }
    return value;
}
function readClosedToken(value, allowed, field, message, out) {
    if (k3if(typeof value !== "string" || !allowed.has(value))) {
        out.push(diag(FUNGI_APPK_RAR_002, message, field));
        return undefined;
    }
    return value;
}
function readReportKindList(value, out) {
    const items = snapshotArray(value, MAX_REPORTS);
    if (k3if(items === undefined)) {
        out.push(diag(FUNGI_APPK_RAR_004, "Report kind list must be a dense array within bounds.", "admittedReports"));
        return undefined;
    }
    const rkVerdict = runtimeAuditReportPolicy.reportKindCountVerdictK3(items.length);
    if (k3if(rkVerdict === -2)) {
        out.push(diag(FUNGI_APPK_RAR_003, "Report kind list must be non-empty.", "admittedReports"));
        return undefined;
    }
    if (k3if(rkVerdict !== 1)) {
        out.push(diag(FUNGI_APPK_RAR_004, "Report kind list must be a dense array within bounds.", "admittedReports"));
        return undefined;
    }
    const kinds = [];
    const seen = new Set();
    for (const item of items) {
        if (k3if(typeof item !== "string")) {
            out.push(diag(FUNGI_APPK_RAR_002, "Report kind is outside the closed vocabulary.", "admittedReports"));
            return undefined;
        }
        if (k3if(RESERVED_KIND_SET.has(item))) {
            out.push(diag(FUNGI_APPK_RAR_002, "Idempotency report kind is reserved until the app-kernel idempotency contract lands.", "idempotency"));
            return undefined;
        }
        if (k3if(!KIND_SET.has(item))) {
            out.push(diag(FUNGI_APPK_RAR_002, "Report kind is outside the closed vocabulary.", "admittedReports"));
            return undefined;
        }
        if (k3if(seen.has(item))) {
            out.push(diag(FUNGI_APPK_RAR_003, "Report kinds must be unique.", "admittedReports"));
            return undefined;
        }
        seen.add(item);
        kinds.push(item);
    }
    if (k3if(!strictlyAscending(kinds))) {
        out.push(diag(FUNGI_APPK_RAR_002, "Report kind list must be strictly ascending.", "admittedReports"));
        return undefined;
    }
    return Object.freeze(kinds);
}
function snapshotDiagnostics(value, out) {
    const items = snapshotArray(value, MAX_LIST);
    if (k3if(items === undefined)) {
        out.push(diag(FUNGI_APPK_RAR_001, "Diagnostics must be a dense array within bounds.", "diagnostics"));
        return undefined;
    }
    const result = [];
    const known = ["code", "severity", "message", "field"];
    for (const item of items) {
        const snap = snapshotRecord(item, 8);
        if (k3if(!snap.ok)) {
            out.push(diag(FUNGI_APPK_RAR_001, "Diagnostic entry must be a plain data object.", "diagnostics"));
            return undefined;
        }
        if (k3if(!requireKeysSubset(snap, known, known, "diagnostics", out)))
            return undefined;
        const code = snap.values.get("code");
        const severity = snap.values.get("severity");
        const message = snap.values.get("message");
        const f = snap.values.get("field");
        if (k3if(typeof code !== "string" ||
            code.length === 0 ||
            code.length > MAX_TOKEN ||
            severity !== "error" ||
            typeof message !== "string" ||
            message.length === 0 ||
            message.length > 512 ||
            typeof f !== "string" ||
            f.length === 0 ||
            f.length > MAX_TOKEN)) {
            out.push(diag(FUNGI_APPK_RAR_002, "Diagnostic entry is outside the closed domain.", "diagnostics"));
            return undefined;
        }
        result.push(Object.freeze({ code, severity: "error", message, field: f }));
    }
    return Object.freeze(result);
}
function refusedFormat(diagnostics) {
    return Object.freeze({
        schema: RUNTIME_AUDIT_REPORT_FORMAT_SCHEMA,
        name: "Refused",
        defaultDecision: "deny",
        admittedReports: Object.freeze([]),
        redaction: "required",
        includeSecrets: "deny",
        maxEventsPerReport: 1,
        diagnostics: Object.freeze([...diagnostics]),
    });
}
export function createRuntimeAuditReportFormat(input) {
    const out = [];
    try {
        const snap = snapshotRecord(input, RUNTIME_AUDIT_REPORT_FORMAT_FIELDS.length);
        if (k3if(!snap.ok)) {
            out.push(diag(FUNGI_APPK_RAR_001, "Runtime audit report format must be a plain data object.", "record"));
            return refusedFormat(out);
        }
        if (k3if(!requireKeysSubset(snap, RUNTIME_AUDIT_REPORT_FORMAT_FIELDS, RUNTIME_AUDIT_REPORT_FORMAT_FIELDS.filter((k) => k !== "diagnostics"), "record", out))) {
            return refusedFormat(out);
        }
        if (k3if(snap.values.get("schema") !== RUNTIME_AUDIT_REPORT_FORMAT_SCHEMA)) {
            out.push(diag(FUNGI_APPK_RAR_002, "Schema token is outside the closed vocabulary.", "schema"));
            return refusedFormat(out);
        }
        const name = snap.values.get("name");
        if (k3if(!isTypeName(name))) {
            out.push(diag(FUNGI_APPK_RAR_002, "Format name is outside the closed domain.", "name"));
            return refusedFormat(out);
        }
        if (k3if(readClosedToken(snap.values.get("defaultDecision"), DEFAULT_DECISION_SET, "defaultDecision", "Default decision is outside the closed vocabulary.", out) === undefined)) {
            return refusedFormat(out);
        }
        const admittedReports = readReportKindList(snap.values.get("admittedReports"), out);
        if (k3if(admittedReports === undefined))
            return refusedFormat(out);
        const redaction = readClosedToken(snap.values.get("redaction"), REDACTION_SET, "redaction", "Redaction policy is outside the closed vocabulary.", out);
        if (k3if(redaction === undefined))
            return refusedFormat(out);
        const includeSecrets = readClosedToken(snap.values.get("includeSecrets"), INCLUDE_SECRETS_SET, "includeSecrets", "Include-secrets policy is outside the closed vocabulary.", out);
        if (k3if(includeSecrets === undefined))
            return refusedFormat(out);
        const rawEvents = snap.values.get("maxEventsPerReport");
        if (k3if(!isSafeI32(rawEvents) || runtimeAuditReportPolicy.maxEventsPerReportVerdictK3(rawEvents) !== 1)) {
            out.push(diag(FUNGI_APPK_RAR_002, "Numeric limit is outside the closed domain.", "maxEventsPerReport"));
            return refusedFormat(out);
        }
        const maxEventsPerReport = rawEvents;
        let diagnostics = Object.freeze([]);
        if (k3if(snap.values.has("diagnostics"))) {
            const nested = snapshotDiagnostics(snap.values.get("diagnostics"), out);
            if (k3if(nested === undefined))
                return refusedFormat(out);
            if (k3if(nested.length > 0)) {
                out.push(diag(FUNGI_APPK_RAR_005, "Input diagnostics must be empty on create.", "diagnostics"));
                return refusedFormat(out);
            }
            diagnostics = nested;
        }
        return Object.freeze({
            schema: RUNTIME_AUDIT_REPORT_FORMAT_SCHEMA,
            name,
            defaultDecision: "deny",
            admittedReports,
            redaction: redaction,
            includeSecrets: includeSecrets,
            maxEventsPerReport,
            diagnostics,
        });
    }
    catch {
        return refusedFormat([diag(FUNGI_APPK_RAR_001, "Runtime audit report format read failed closed.", "record")]);
    }
}
export function readRuntimeAuditReportFormat(value) {
    const created = createRuntimeAuditReportFormat(value);
    if (k3if(created.diagnostics.length > 0)) {
        return { ok: false, diagnostics: created.diagnostics };
    }
    return { ok: true, value: created };
}
export function isAppKernelReportKind(value) {
    return typeof value === "string" && KIND_SET.has(value) && !RESERVED_KIND_SET.has(value);
}
