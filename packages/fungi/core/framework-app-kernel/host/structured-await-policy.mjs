import { k3if, isSafeI32, structuredAwaitPolicy, evalSliceK3 } from "./_k3.mjs";
export const FUNGI_APPK_SAW_001 = "FUNGI-APPK-SAW-001";
export const FUNGI_APPK_SAW_002 = "FUNGI-APPK-SAW-002";
export const FUNGI_APPK_SAW_003 = "FUNGI-APPK-SAW-003";
export const FUNGI_APPK_SAW_004 = "FUNGI-APPK-SAW-004";
export const FUNGI_APPK_SAW_005 = "FUNGI-APPK-SAW-005";
export const STRUCTURED_AWAIT_POLICY_SCHEMA = "galerina.app-kernel.structured-await-policy/v1";
export const STRUCTURED_AWAIT_REQUEST_SCOPES = Object.freeze(["required"]);
export const STRUCTURED_AWAIT_CANCEL_POLICIES = Object.freeze(["cancel_children"]);
export const STRUCTURED_AWAIT_CHILD_ERROR_POLICIES = Object.freeze(["cancel_siblings"]);
export const STRUCTURED_AWAIT_BACKGROUND_WORK = Object.freeze(["deny"]);
export const STRUCTURED_AWAIT_EXTERNAL_TIMEOUT = Object.freeze(["required"]);
export const STRUCTURED_AWAIT_MODES = Object.freeze(["all", "race", "single", "stream"]);
export const STRUCTURED_AWAIT_POLICY_FIELDS = Object.freeze([
    "schema",
    "name",
    "requestScope",
    "onRequestCancel",
    "onChildError",
    "backgroundWork",
    "externalAwaitTimeout",
    "admittedAwaitModes",
    "limits",
    "diagnostics",
]);
export const STRUCTURED_AWAIT_LIMIT_FIELDS = Object.freeze([
    "maxRequestTimeoutMs",
    "maxExternalAwaitTimeoutMs",
    "maxChildConcurrency",
    "maxStreamItems",
]);
const isTypeName = (v) => evalSliceK3(structuredAwaitPolicy, "isTypeNameK3", v, 64) === 1;
const MAX_MODES = STRUCTURED_AWAIT_MODES.length;
const MAX_LIST = 4096;
const MAX_TOKEN = 128;
const MIN_TIMEOUT_MS = 1;
const MAX_TIMEOUT_MS = 3_600_000;
const MIN_CHILD_CONCURRENCY = 1;
const MAX_CHILD_CONCURRENCY = 1_024;
const MIN_STREAM_ITEMS = 1;
const MAX_STREAM_ITEMS = 1_000_000;
const REQUEST_SCOPE_SET = new Set(STRUCTURED_AWAIT_REQUEST_SCOPES);
const CANCEL_SET = new Set(STRUCTURED_AWAIT_CANCEL_POLICIES);
const CHILD_ERROR_SET = new Set(STRUCTURED_AWAIT_CHILD_ERROR_POLICIES);
const BACKGROUND_SET = new Set(STRUCTURED_AWAIT_BACKGROUND_WORK);
const EXTERNAL_TIMEOUT_SET = new Set(STRUCTURED_AWAIT_EXTERNAL_TIMEOUT);
const MODE_SET = new Set(STRUCTURED_AWAIT_MODES);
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
            out.push(diag(FUNGI_APPK_SAW_001, "Record has a key outside the closed shape.", field));
            return false;
        }
    }
    for (const key of required) {
        if (k3if(!snap.values.has(key))) {
            out.push(diag(FUNGI_APPK_SAW_001, "Record is missing a required field.", field));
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
        out.push(diag(FUNGI_APPK_SAW_002, "Numeric limit is outside the closed domain.", field));
        return undefined;
    }
    return value;
}
function readClosedToken(value, allowed, field, message, out) {
    if (k3if(typeof value !== "string" || !allowed.has(value))) {
        out.push(diag(FUNGI_APPK_SAW_002, message, field));
        return undefined;
    }
    return value;
}
function readModeList(value, out) {
    const items = snapshotArray(value, MAX_MODES);
    if (k3if(items === undefined)) {
        out.push(diag(FUNGI_APPK_SAW_004, "Await-mode list must be a dense array within bounds.", "admittedAwaitModes"));
        return undefined;
    }
    const modeCountVerdict = structuredAwaitPolicy.modeCountVerdictK3(items.length);
    if (k3if(modeCountVerdict === -2)) {
        out.push(diag(FUNGI_APPK_SAW_003, "Await-mode list must be non-empty.", "admittedAwaitModes"));
        return undefined;
    }
    if (k3if(modeCountVerdict !== 1)) {
        out.push(diag(FUNGI_APPK_SAW_004, "Await-mode list must be a dense array within bounds.", "admittedAwaitModes"));
        return undefined;
    }
    const modes = [];
    const seen = new Set();
    for (const item of items) {
        if (k3if(typeof item !== "string" || !MODE_SET.has(item))) {
            out.push(diag(FUNGI_APPK_SAW_002, "Await mode is outside the closed vocabulary.", "admittedAwaitModes"));
            return undefined;
        }
        if (k3if(seen.has(item))) {
            out.push(diag(FUNGI_APPK_SAW_003, "Await modes must be unique.", "admittedAwaitModes"));
            return undefined;
        }
        seen.add(item);
        modes.push(item);
    }
    if (k3if(!strictlyAscending(modes))) {
        out.push(diag(FUNGI_APPK_SAW_002, "Await-mode list must be strictly ascending.", "admittedAwaitModes"));
        return undefined;
    }
    return Object.freeze(modes);
}
function snapshotDiagnostics(value, out) {
    const items = snapshotArray(value, MAX_LIST);
    if (k3if(items === undefined)) {
        out.push(diag(FUNGI_APPK_SAW_001, "Diagnostics must be a dense array within bounds.", "diagnostics"));
        return undefined;
    }
    const result = [];
    const known = ["code", "severity", "message", "field"];
    for (const item of items) {
        const snap = snapshotRecord(item, 8);
        if (k3if(!snap.ok)) {
            out.push(diag(FUNGI_APPK_SAW_001, "Diagnostic entry must be a plain data object.", "diagnostics"));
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
            out.push(diag(FUNGI_APPK_SAW_002, "Diagnostic entry is outside the closed domain.", "diagnostics"));
            return undefined;
        }
        result.push(Object.freeze({ code, severity: "error", message, field: f }));
    }
    return Object.freeze(result);
}
function readLimits(value, out) {
    const snap = snapshotRecord(value, STRUCTURED_AWAIT_LIMIT_FIELDS.length);
    if (k3if(!snap.ok)) {
        out.push(diag(FUNGI_APPK_SAW_004, "Structured Await limits must be a plain data object.", "limits"));
        return undefined;
    }
    if (k3if(!requireKeysSubset(snap, STRUCTURED_AWAIT_LIMIT_FIELDS, STRUCTURED_AWAIT_LIMIT_FIELDS, "limits", out))) {
        return undefined;
    }
    const rawReqMs = snap.values.get("maxRequestTimeoutMs");
    if (k3if(!isSafeI32(rawReqMs) || structuredAwaitPolicy.timeoutMsVerdictK3(rawReqMs) !== 1)) {
        out.push(diag(FUNGI_APPK_SAW_002, "Numeric limit is outside the closed domain.", "maxRequestTimeoutMs"));
        return undefined;
    }
    const maxRequestTimeoutMs = rawReqMs;
    const rawExtMs = snap.values.get("maxExternalAwaitTimeoutMs");
    if (k3if(!isSafeI32(rawExtMs) || structuredAwaitPolicy.timeoutMsVerdictK3(rawExtMs) !== 1)) {
        out.push(diag(FUNGI_APPK_SAW_002, "Numeric limit is outside the closed domain.", "maxExternalAwaitTimeoutMs"));
        return undefined;
    }
    const maxExternalAwaitTimeoutMs = rawExtMs;
    const rawChild = snap.values.get("maxChildConcurrency");
    const rawStream = snap.values.get("maxStreamItems");
    if (k3if(structuredAwaitPolicy.limitsCrossFieldVerdictK3(maxRequestTimeoutMs, maxExternalAwaitTimeoutMs, 1, 1) === -3)) {
        out.push(diag(FUNGI_APPK_SAW_003, "External-await timeout must not exceed the request timeout.", "maxExternalAwaitTimeoutMs"));
        return undefined;
    }
    if (k3if(!isSafeI32(rawChild) || structuredAwaitPolicy.childConcurrencyVerdictK3(rawChild) !== 1)) {
        out.push(diag(FUNGI_APPK_SAW_002, "Numeric limit is outside the closed domain.", "maxChildConcurrency"));
        return undefined;
    }
    const maxChildConcurrency = rawChild;
    if (k3if(!isSafeI32(rawStream) || structuredAwaitPolicy.streamItemsVerdictK3(rawStream) !== 1)) {
        out.push(diag(FUNGI_APPK_SAW_002, "Numeric limit is outside the closed domain.", "maxStreamItems"));
        return undefined;
    }
    const maxStreamItems = rawStream;
    if (k3if(structuredAwaitPolicy.limitsCrossFieldVerdictK3(maxRequestTimeoutMs, maxExternalAwaitTimeoutMs, maxChildConcurrency, maxStreamItems) !== 1)) {
        out.push(diag(FUNGI_APPK_SAW_003, "Structured Await limits failed closed.", "limits"));
        return undefined;
    }
    return Object.freeze({ maxRequestTimeoutMs, maxExternalAwaitTimeoutMs, maxChildConcurrency, maxStreamItems });
}
function refusedPolicy(diagnostics) {
    return Object.freeze({
        schema: STRUCTURED_AWAIT_POLICY_SCHEMA,
        name: "Refused",
        requestScope: "required",
        onRequestCancel: "cancel_children",
        onChildError: "cancel_siblings",
        backgroundWork: "deny",
        externalAwaitTimeout: "required",
        admittedAwaitModes: Object.freeze([]),
        limits: Object.freeze({
            maxRequestTimeoutMs: 1,
            maxExternalAwaitTimeoutMs: 1,
            maxChildConcurrency: 1,
            maxStreamItems: 1,
        }),
        diagnostics: Object.freeze([...diagnostics]),
    });
}
export function createStructuredAwaitPolicy(input) {
    const out = [];
    try {
        const snap = snapshotRecord(input, STRUCTURED_AWAIT_POLICY_FIELDS.length);
        if (k3if(!snap.ok)) {
            out.push(diag(FUNGI_APPK_SAW_001, "Structured Await policy must be a plain data object.", "record"));
            return refusedPolicy(out);
        }
        if (k3if(!requireKeysSubset(snap, STRUCTURED_AWAIT_POLICY_FIELDS, STRUCTURED_AWAIT_POLICY_FIELDS.filter((k) => k !== "diagnostics"), "record", out))) {
            return refusedPolicy(out);
        }
        if (k3if(snap.values.get("schema") !== STRUCTURED_AWAIT_POLICY_SCHEMA)) {
            out.push(diag(FUNGI_APPK_SAW_002, "Schema token is outside the closed vocabulary.", "schema"));
            return refusedPolicy(out);
        }
        const name = snap.values.get("name");
        if (k3if(!isTypeName(name))) {
            out.push(diag(FUNGI_APPK_SAW_002, "Policy name is outside the closed domain.", "name"));
            return refusedPolicy(out);
        }
        if (k3if(readClosedToken(snap.values.get("requestScope"), REQUEST_SCOPE_SET, "requestScope", "Request scope is outside the closed vocabulary.", out) === undefined ||
            readClosedToken(snap.values.get("onRequestCancel"), CANCEL_SET, "onRequestCancel", "Request-cancel policy is outside the closed vocabulary.", out) === undefined ||
            readClosedToken(snap.values.get("onChildError"), CHILD_ERROR_SET, "onChildError", "Child-error policy is outside the closed vocabulary.", out) === undefined ||
            readClosedToken(snap.values.get("backgroundWork"), BACKGROUND_SET, "backgroundWork", "Background-work policy is outside the closed vocabulary.", out) === undefined ||
            readClosedToken(snap.values.get("externalAwaitTimeout"), EXTERNAL_TIMEOUT_SET, "externalAwaitTimeout", "External-await timeout policy is outside the closed vocabulary.", out) === undefined)) {
            return refusedPolicy(out);
        }
        const admittedAwaitModes = readModeList(snap.values.get("admittedAwaitModes"), out);
        if (k3if(admittedAwaitModes === undefined))
            return refusedPolicy(out);
        const limits = readLimits(snap.values.get("limits"), out);
        if (k3if(limits === undefined))
            return refusedPolicy(out);
        let diagnostics = Object.freeze([]);
        if (k3if(snap.values.has("diagnostics"))) {
            const nested = snapshotDiagnostics(snap.values.get("diagnostics"), out);
            if (k3if(nested === undefined))
                return refusedPolicy(out);
            if (k3if(nested.length > 0)) {
                out.push(diag(FUNGI_APPK_SAW_005, "Input diagnostics must be empty on create.", "diagnostics"));
                return refusedPolicy(out);
            }
            diagnostics = nested;
        }
        return Object.freeze({
            schema: STRUCTURED_AWAIT_POLICY_SCHEMA,
            name,
            requestScope: "required",
            onRequestCancel: "cancel_children",
            onChildError: "cancel_siblings",
            backgroundWork: "deny",
            externalAwaitTimeout: "required",
            admittedAwaitModes,
            limits,
            diagnostics,
        });
    }
    catch {
        return refusedPolicy([diag(FUNGI_APPK_SAW_001, "Structured Await policy read failed closed.", "record")]);
    }
}
export function readStructuredAwaitPolicy(value) {
    const created = createStructuredAwaitPolicy(value);
    if (k3if(created.diagnostics.length > 0)) {
        return { ok: false, diagnostics: created.diagnostics };
    }
    return { ok: true, value: created };
}
export function isStructuredAwaitMode(value) {
    return typeof value === "string" && MODE_SET.has(value);
}
