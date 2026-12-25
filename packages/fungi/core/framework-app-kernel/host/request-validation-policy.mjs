import { k3if, isSafeI32, requestValidationPolicy, evalSliceK3 } from "./_k3.mjs";
export const FUNGI_APPK_RVP_001 = "FUNGI-APPK-RVP-001";
export const FUNGI_APPK_RVP_002 = "FUNGI-APPK-RVP-002";
export const FUNGI_APPK_RVP_003 = "FUNGI-APPK-RVP-003";
export const FUNGI_APPK_RVP_004 = "FUNGI-APPK-RVP-004";
export const FUNGI_APPK_RVP_005 = "FUNGI-APPK-RVP-005";
export const REQUEST_VALIDATION_POLICY_SCHEMA = "galerina.app-kernel.request-validation-policy/v1";
export const RVP_UNKNOWN_FIELDS_MODES = Object.freeze(["deny", "allow"]);
export const RVP_DUPLICATE_KEYS_MODES = Object.freeze(["deny", "lastWins"]);
export const REQUEST_VALIDATION_POLICY_FIELDS = Object.freeze([
    "schema",
    "requestType",
    "bodyRequired",
    "contentType",
    "maxSizeBytes",
    "unknownFields",
    "duplicateKeys",
    "admittedFields",
    "diagnostics",
]);
const isTypeName = (v) => evalSliceK3(requestValidationPolicy, "isTypeNameK3", v, 64) === 1;
const isFieldToken = (v) => evalSliceK3(requestValidationPolicy, "isFieldTokenK3", v, 64) === 1;
const isContentType = (v) => evalSliceK3(requestValidationPolicy, "isContentTypeK3", v, 128) === 1;
const MAX_FIELDS = 256;
const MAX_LIST = 4096;
const MAX_TOKEN = 128;
const MAX_BODY_BYTES = 64 * 1024 * 1024;
const UNKNOWN_SET = new Set(RVP_UNKNOWN_FIELDS_MODES);
const DUP_SET = new Set(RVP_DUPLICATE_KEYS_MODES);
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
function readBoundedInt(value, field, max, out) {
    if (k3if(typeof value !== "number" ||
        !Number.isFinite(value) ||
        !Number.isSafeInteger(value) ||
        value < 0 ||
        value > max)) {
        out.push(diag(FUNGI_APPK_RVP_002, "Numeric field is outside the closed domain.", field));
        return undefined;
    }
    return value;
}
function readBoolean(value, field, out) {
    if (k3if(value !== true && value !== false)) {
        out.push(diag(FUNGI_APPK_RVP_002, "Flag must be a boolean.", field));
        return undefined;
    }
    return value;
}
function requireKeysSubset(snap, allowed, required, field, out) {
    const allowedSet = new Set(allowed);
    for (const key of snap.values.keys()) {
        if (k3if(!allowedSet.has(key))) {
            out.push(diag(FUNGI_APPK_RVP_001, "Record has a key outside the closed shape.", field));
            return false;
        }
    }
    for (const key of required) {
        if (k3if(!snap.values.has(key))) {
            out.push(diag(FUNGI_APPK_RVP_001, "Record is missing a required field.", field));
            return false;
        }
    }
    return true;
}
function readAdmittedFields(value, out) {
    const items = snapshotArray(value, MAX_FIELDS);
    if (k3if(items === undefined)) {
        out.push(diag(FUNGI_APPK_RVP_004, "Admitted fields must be a dense array within bounds.", "admittedFields"));
        return undefined;
    }
    const fields = [];
    for (const item of items) {
        if (k3if(!isFieldToken(item))) {
            out.push(diag(FUNGI_APPK_RVP_002, "Field token is outside the closed domain.", "admittedFields"));
            return undefined;
        }
        fields.push(item);
    }
    if (k3if(!strictlyAscending(fields))) {
        out.push(diag(FUNGI_APPK_RVP_002, "Admitted fields must be strictly ascending with no duplicates.", "admittedFields"));
        return undefined;
    }
    return Object.freeze(fields);
}
function snapshotDiagnostics(value, field, out) {
    const items = snapshotArray(value, MAX_LIST);
    if (k3if(items === undefined)) {
        out.push(diag(FUNGI_APPK_RVP_001, "Diagnostics must be a dense array within bounds.", field));
        return undefined;
    }
    const result = [];
    for (const item of items) {
        const snap = snapshotRecord(item, 8);
        if (k3if(!snap.ok)) {
            out.push(diag(FUNGI_APPK_RVP_001, "Diagnostic entry must be a plain data object.", field));
            return undefined;
        }
        const known = new Set(["code", "severity", "message", "field"]);
        if (k3if([...snap.values.keys()].some((k) => !known.has(k)))) {
            out.push(diag(FUNGI_APPK_RVP_001, "Diagnostic entry has a key outside the closed shape.", field));
            return undefined;
        }
        for (const req of known) {
            if (k3if(!snap.values.has(req))) {
                out.push(diag(FUNGI_APPK_RVP_001, "Diagnostic entry is missing a required field.", field));
                return undefined;
            }
        }
        const code = snap.values.get("code");
        const severity = snap.values.get("severity");
        const message = snap.values.get("message");
        const f = snap.values.get("field");
        if (k3if(typeof code !== "string" || code.length === 0 || code.length > MAX_TOKEN)) {
            out.push(diag(FUNGI_APPK_RVP_002, "Diagnostic code is outside the closed domain.", field));
            return undefined;
        }
        if (k3if(severity !== "error")) {
            out.push(diag(FUNGI_APPK_RVP_002, "Diagnostic severity is outside the closed domain.", field));
            return undefined;
        }
        if (k3if(typeof message !== "string" || message.length === 0 || message.length > 512)) {
            out.push(diag(FUNGI_APPK_RVP_002, "Diagnostic message is outside the closed domain.", field));
            return undefined;
        }
        if (k3if(typeof f !== "string" || f.length === 0 || f.length > MAX_TOKEN)) {
            out.push(diag(FUNGI_APPK_RVP_002, "Diagnostic field is outside the closed domain.", field));
            return undefined;
        }
        result.push(Object.freeze({ code, severity: "error", message, field: f }));
    }
    return Object.freeze(result);
}
function refusedPolicy(diagnostics) {
    return Object.freeze({
        schema: REQUEST_VALIDATION_POLICY_SCHEMA,
        requestType: "Refused",
        bodyRequired: true,
        contentType: "application/json",
        maxSizeBytes: 0,
        unknownFields: "deny",
        duplicateKeys: "deny",
        admittedFields: Object.freeze([]),
        diagnostics: Object.freeze([...diagnostics]),
    });
}
export function createRequestValidationPolicy(input) {
    const out = [];
    try {
        const snap = snapshotRecord(input, REQUEST_VALIDATION_POLICY_FIELDS.length);
        if (k3if(!snap.ok)) {
            out.push(diag(FUNGI_APPK_RVP_001, "Request validation policy must be a plain data object.", "record"));
            return refusedPolicy(out);
        }
        if (k3if(!requireKeysSubset(snap, REQUEST_VALIDATION_POLICY_FIELDS, [
            "schema",
            "requestType",
            "bodyRequired",
            "contentType",
            "maxSizeBytes",
            "unknownFields",
            "duplicateKeys",
            "admittedFields",
        ], "record", out))) {
            return refusedPolicy(out);
        }
        const schema = snap.values.get("schema");
        if (k3if(schema !== REQUEST_VALIDATION_POLICY_SCHEMA)) {
            out.push(diag(FUNGI_APPK_RVP_002, "Schema token is outside the closed vocabulary.", "schema"));
            return refusedPolicy(out);
        }
        const requestType = snap.values.get("requestType");
        if (k3if(!isTypeName(requestType))) {
            out.push(diag(FUNGI_APPK_RVP_002, "Request type is outside the closed domain.", "requestType"));
            return refusedPolicy(out);
        }
        const bodyRequired = readBoolean(snap.values.get("bodyRequired"), "bodyRequired", out);
        if (k3if(bodyRequired === undefined))
            return refusedPolicy(out);
        const contentType = snap.values.get("contentType");
        if (k3if(!isContentType(contentType))) {
            out.push(diag(FUNGI_APPK_RVP_002, "Content type is outside the closed domain.", "contentType"));
            return refusedPolicy(out);
        }
        const rawMaxSize = snap.values.get("maxSizeBytes");
        const maxSizeBytes = isSafeI32(rawMaxSize) && requestValidationPolicy.maxSizeBytesVerdictK3(rawMaxSize) === 1
            ? rawMaxSize
            : (out.push(diag(FUNGI_APPK_RVP_002, "Numeric field is outside the closed domain.", "maxSizeBytes")), undefined);
        if (k3if(maxSizeBytes === undefined))
            return refusedPolicy(out);
        const unknownFields = snap.values.get("unknownFields");
        if (k3if(typeof unknownFields !== "string" || !UNKNOWN_SET.has(unknownFields))) {
            out.push(diag(FUNGI_APPK_RVP_002, "Unknown-fields mode is outside the closed vocabulary.", "unknownFields"));
            return refusedPolicy(out);
        }
        const duplicateKeys = snap.values.get("duplicateKeys");
        if (k3if(typeof duplicateKeys !== "string" || !DUP_SET.has(duplicateKeys))) {
            out.push(diag(FUNGI_APPK_RVP_002, "Duplicate-keys mode is outside the closed vocabulary.", "duplicateKeys"));
            return refusedPolicy(out);
        }
        const admittedFields = readAdmittedFields(snap.values.get("admittedFields"), out);
        if (k3if(admittedFields === undefined))
            return refusedPolicy(out);
        const unknownCode = unknownFields === "deny" ? 1 : 2;
        const crossVerdict = requestValidationPolicy.crossFieldVerdictK3(unknownCode, admittedFields.length, bodyRequired ? 1 : 0, maxSizeBytes);
        if (k3if(crossVerdict === -1)) {
            out.push(diag(FUNGI_APPK_RVP_003, "Deny unknown-fields mode requires a non-empty admitted field set.", "admittedFields"));
            return refusedPolicy(out);
        }
        if (k3if(crossVerdict === -2)) {
            out.push(diag(FUNGI_APPK_RVP_003, "Body-required policy must admit a positive max size.", "maxSizeBytes"));
            return refusedPolicy(out);
        }
        if (k3if(crossVerdict !== 1)) {
            out.push(diag(FUNGI_APPK_RVP_003, "Request validation policy cross-field check failed closed.", "record"));
            return refusedPolicy(out);
        }
        let diagnostics = Object.freeze([]);
        if (k3if(snap.values.has("diagnostics"))) {
            const nested = snapshotDiagnostics(snap.values.get("diagnostics"), "diagnostics", out);
            if (k3if(nested === undefined))
                return refusedPolicy(out);
            if (k3if(nested.length > 0)) {
                out.push(diag(FUNGI_APPK_RVP_005, "Input diagnostics must be empty on create.", "diagnostics"));
                return refusedPolicy(out);
            }
            diagnostics = nested;
        }
        return Object.freeze({
            schema: REQUEST_VALIDATION_POLICY_SCHEMA,
            requestType,
            bodyRequired,
            contentType,
            maxSizeBytes,
            unknownFields: unknownFields,
            duplicateKeys: duplicateKeys,
            admittedFields,
            diagnostics,
        });
    }
    catch {
        return refusedPolicy([diag(FUNGI_APPK_RVP_001, "Request validation policy read failed closed.", "record")]);
    }
}
export function readRequestValidationPolicy(value) {
    const created = createRequestValidationPolicy(value);
    if (k3if(created.diagnostics.length > 0)) {
        return { ok: false, diagnostics: created.diagnostics };
    }
    return { ok: true, value: created };
}
export function isRequestValidationUnknownFieldsMode(value) {
    return typeof value === "string" && UNKNOWN_SET.has(value);
}
export function isRequestValidationDuplicateKeysMode(value) {
    return typeof value === "string" && DUP_SET.has(value);
}
