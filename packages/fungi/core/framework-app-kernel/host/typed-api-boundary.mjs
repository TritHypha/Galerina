import { k3if } from "./_k3.mjs";
export const FUNGI_APPK_001 = "FUNGI-APPK-001";
export const FUNGI_APPK_002 = "FUNGI-APPK-002";
export const FUNGI_APPK_003 = "FUNGI-APPK-003";
export const FUNGI_APPK_004 = "FUNGI-APPK-004";
export const FUNGI_APPK_005 = "FUNGI-APPK-005";
export const TYPED_API_BOUNDARY_SCHEMA = "galerina.app-kernel.typed-api-boundary/v1";
export const HTTP_METHODS = Object.freeze([
    "GET",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "OPTIONS",
    "HEAD",
]);
export const AUTH_MODES = Object.freeze(["required", "public"]);
export const UNKNOWN_FIELDS_MODES = Object.freeze(["deny", "allow"]);
export const DUPLICATE_KEYS_MODES = Object.freeze(["deny", "lastWins"]);
export const ON_DUPLICATE_MODES = Object.freeze(["reject"]);
export const TYPED_API_BOUNDARY_FIELDS = Object.freeze([
    "schema",
    "name",
    "routes",
    "diagnostics",
]);
export const TYPED_API_ROUTE_FIELDS = Object.freeze([
    "method",
    "path",
    "handler",
    "requestType",
    "responseType",
    "auth",
    "body",
    "idempotency",
    "limits",
]);
export const TYPED_API_AUTH_FIELDS = Object.freeze(["mode", "scopes"]);
export const TYPED_API_BODY_FIELDS = Object.freeze([
    "contentType",
    "maxSizeBytes",
    "unknownFields",
    "duplicateKeys",
]);
export const TYPED_API_IDEMPOTENCY_FIELDS = Object.freeze([
    "enabled",
    "header",
    "ttlSeconds",
    "onDuplicate",
]);
export const TYPED_API_LIMITS_FIELDS = Object.freeze([
    "rate",
    "maxConcurrent",
    "memoryBytes",
    "timeoutMs",
]);
const API_NAME = /^[A-Z][A-Za-z0-9_]{0,63}$/;
const TYPE_NAME = /^[A-Z][A-Za-z0-9_]{0,63}$/;
const HANDLER_NAME = /^[a-z][A-Za-z0-9_]{0,63}$/;
const SCOPE_TOKEN = /^[a-z][a-z0-9_.-]{0,63}$/;
const PATH_TOKEN = /^\/[A-Za-z0-9._~!$&'()*+,;=:@\/-]{0,255}$/;
const CONTENT_TYPE = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/;
const HEADER_TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,64}$/;
const RATE_PER_MINUTE = /^(\d+)\/minute$/;
const MAX_ROUTES = 256;
const MAX_SCOPES = 64;
const MAX_LIST = 4096;
const MAX_TOKEN = 128;
const MAX_BODY_BYTES = 64 * 1024 * 1024;
const MAX_TTL_SECONDS = 7 * 24 * 60 * 60;
const MAX_TIMER_MS = 2_147_483_647;
const METHOD_SET = new Set(HTTP_METHODS);
const AUTH_SET = new Set(AUTH_MODES);
const UNKNOWN_SET = new Set(UNKNOWN_FIELDS_MODES);
const DUP_SET = new Set(DUPLICATE_KEYS_MODES);
const ON_DUP_SET = new Set(ON_DUPLICATE_MODES);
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
        out.push(diag(FUNGI_APPK_002, "Numeric field is outside the closed domain.", field));
        return undefined;
    }
    return value;
}
function readBoolean(value, field, out) {
    if (k3if(value !== true && value !== false)) {
        out.push(diag(FUNGI_APPK_002, "Flag must be a boolean.", field));
        return undefined;
    }
    return value;
}
function requireExactKeys(snap, allowed, field, out) {
    const allowedSet = new Set(allowed);
    for (const key of snap.values.keys()) {
        if (k3if(!allowedSet.has(key))) {
            out.push(diag(FUNGI_APPK_001, "Record has a key outside the closed shape.", field));
            return false;
        }
    }
    for (const key of allowed) {
        if (k3if(!snap.values.has(key))) {
            out.push(diag(FUNGI_APPK_001, "Record is missing a required field.", field));
            return false;
        }
    }
    return true;
}
function requireKeysSubset(snap, allowed, required, field, out) {
    const allowedSet = new Set(allowed);
    for (const key of snap.values.keys()) {
        if (k3if(!allowedSet.has(key))) {
            out.push(diag(FUNGI_APPK_001, "Record has a key outside the closed shape.", field));
            return false;
        }
    }
    for (const key of required) {
        if (k3if(!snap.values.has(key))) {
            out.push(diag(FUNGI_APPK_001, "Record is missing a required field.", field));
            return false;
        }
    }
    return true;
}
function readScopeList(value, field, out) {
    const items = snapshotArray(value, MAX_SCOPES);
    if (k3if(items === undefined)) {
        out.push(diag(FUNGI_APPK_001, "Scope list must be a dense array within bounds.", field));
        return undefined;
    }
    const scopes = [];
    for (const item of items) {
        if (k3if(typeof item !== "string" || !SCOPE_TOKEN.test(item))) {
            out.push(diag(FUNGI_APPK_002, "Scope token is outside the closed domain.", field));
            return undefined;
        }
        scopes.push(item);
    }
    if (k3if(!strictlyAscending(scopes))) {
        out.push(diag(FUNGI_APPK_002, "Scope list must be strictly ascending with no duplicates.", field));
        return undefined;
    }
    return Object.freeze(scopes);
}
function readAuth(value, out) {
    const snap = snapshotRecord(value, TYPED_API_AUTH_FIELDS.length);
    if (k3if(!snap.ok)) {
        out.push(diag(FUNGI_APPK_004, "Auth policy must be a plain data object.", "auth"));
        return undefined;
    }
    if (k3if(!requireExactKeys(snap, TYPED_API_AUTH_FIELDS, "auth", out)))
        return undefined;
    const mode = snap.values.get("mode");
    if (k3if(typeof mode !== "string" || !AUTH_SET.has(mode))) {
        out.push(diag(FUNGI_APPK_002, "Auth mode is outside the closed vocabulary.", "mode"));
        return undefined;
    }
    const scopes = readScopeList(snap.values.get("scopes"), "scopes", out);
    if (k3if(scopes === undefined))
        return undefined;
    return Object.freeze({ mode: mode, scopes });
}
function readBody(value, out) {
    const snap = snapshotRecord(value, TYPED_API_BODY_FIELDS.length);
    if (k3if(!snap.ok)) {
        out.push(diag(FUNGI_APPK_004, "Body policy must be a plain data object.", "body"));
        return undefined;
    }
    if (k3if(!requireExactKeys(snap, TYPED_API_BODY_FIELDS, "body", out)))
        return undefined;
    const contentType = snap.values.get("contentType");
    if (k3if(typeof contentType !== "string" || contentType.length > MAX_TOKEN || !CONTENT_TYPE.test(contentType))) {
        out.push(diag(FUNGI_APPK_002, "Content type is outside the closed domain.", "contentType"));
        return undefined;
    }
    const maxSizeBytes = readBoundedInt(snap.values.get("maxSizeBytes"), "maxSizeBytes", MAX_BODY_BYTES, out);
    if (k3if(maxSizeBytes === undefined))
        return undefined;
    const unknownFields = snap.values.get("unknownFields");
    if (k3if(typeof unknownFields !== "string" || !UNKNOWN_SET.has(unknownFields))) {
        out.push(diag(FUNGI_APPK_002, "Unknown-fields mode is outside the closed vocabulary.", "unknownFields"));
        return undefined;
    }
    const duplicateKeys = snap.values.get("duplicateKeys");
    if (k3if(typeof duplicateKeys !== "string" || !DUP_SET.has(duplicateKeys))) {
        out.push(diag(FUNGI_APPK_002, "Duplicate-keys mode is outside the closed vocabulary.", "duplicateKeys"));
        return undefined;
    }
    return Object.freeze({
        contentType,
        maxSizeBytes,
        unknownFields: unknownFields,
        duplicateKeys: duplicateKeys,
    });
}
function readIdempotency(value, out) {
    const snap = snapshotRecord(value, TYPED_API_IDEMPOTENCY_FIELDS.length);
    if (k3if(!snap.ok)) {
        out.push(diag(FUNGI_APPK_004, "Idempotency policy must be a plain data object.", "idempotency"));
        return undefined;
    }
    if (k3if(!requireExactKeys(snap, TYPED_API_IDEMPOTENCY_FIELDS, "idempotency", out)))
        return undefined;
    const enabled = readBoolean(snap.values.get("enabled"), "enabled", out);
    if (k3if(enabled === undefined))
        return undefined;
    const header = snap.values.get("header");
    if (k3if(typeof header !== "string" || !HEADER_TOKEN.test(header))) {
        out.push(diag(FUNGI_APPK_002, "Idempotency header is outside the closed domain.", "header"));
        return undefined;
    }
    const ttlSeconds = readBoundedInt(snap.values.get("ttlSeconds"), "ttlSeconds", MAX_TTL_SECONDS, out);
    if (k3if(ttlSeconds === undefined))
        return undefined;
    const onDuplicate = snap.values.get("onDuplicate");
    if (k3if(typeof onDuplicate !== "string" || !ON_DUP_SET.has(onDuplicate))) {
        out.push(diag(FUNGI_APPK_002, "On-duplicate mode is outside the closed vocabulary.", "onDuplicate"));
        return undefined;
    }
    return Object.freeze({
        enabled,
        header,
        ttlSeconds,
        onDuplicate: onDuplicate,
    });
}
function readLimits(value, out) {
    const snap = snapshotRecord(value, TYPED_API_LIMITS_FIELDS.length);
    if (k3if(!snap.ok)) {
        out.push(diag(FUNGI_APPK_004, "Limits policy must be a plain data object.", "limits"));
        return undefined;
    }
    if (k3if(!requireExactKeys(snap, TYPED_API_LIMITS_FIELDS, "limits", out)))
        return undefined;
    const rate = snap.values.get("rate");
    if (k3if(typeof rate !== "string" || !RATE_PER_MINUTE.test(rate))) {
        out.push(diag(FUNGI_APPK_002, "Rate token is outside the closed domain.", "rate"));
        return undefined;
    }
    const maxConcurrent = readBoundedInt(snap.values.get("maxConcurrent"), "maxConcurrent", 65_536, out);
    if (k3if(maxConcurrent === undefined))
        return undefined;
    const memoryBytes = readBoundedInt(snap.values.get("memoryBytes"), "memoryBytes", MAX_BODY_BYTES, out);
    if (k3if(memoryBytes === undefined))
        return undefined;
    const timeoutMs = readBoundedInt(snap.values.get("timeoutMs"), "timeoutMs", MAX_TIMER_MS, out);
    if (k3if(timeoutMs === undefined))
        return undefined;
    return Object.freeze({ rate, maxConcurrent, memoryBytes, timeoutMs });
}
function readOptionalTypeName(value, field, out) {
    if (k3if(value === null))
        return null;
    if (k3if(typeof value !== "string" || !TYPE_NAME.test(value))) {
        out.push(diag(FUNGI_APPK_002, "Type name is outside the closed domain.", field));
        return undefined;
    }
    return value;
}
function readRoute(value, out) {
    const snap = snapshotRecord(value, TYPED_API_ROUTE_FIELDS.length);
    if (k3if(!snap.ok)) {
        out.push(diag(FUNGI_APPK_001, "Route must be a plain data object.", "routes"));
        return undefined;
    }
    if (k3if(!requireExactKeys(snap, TYPED_API_ROUTE_FIELDS, "routes", out)))
        return undefined;
    const method = snap.values.get("method");
    if (k3if(typeof method !== "string" || !METHOD_SET.has(method))) {
        out.push(diag(FUNGI_APPK_002, "HTTP method is outside the closed vocabulary.", "method"));
        return undefined;
    }
    const path = snap.values.get("path");
    if (k3if(typeof path !== "string" || !PATH_TOKEN.test(path) || path.includes("//") || path.includes("/../"))) {
        out.push(diag(FUNGI_APPK_002, "Path is outside the closed domain.", "path"));
        return undefined;
    }
    const handler = snap.values.get("handler");
    if (k3if(typeof handler !== "string" || !HANDLER_NAME.test(handler))) {
        out.push(diag(FUNGI_APPK_002, "Handler name is outside the closed domain.", "handler"));
        return undefined;
    }
    const requestType = readOptionalTypeName(snap.values.get("requestType"), "requestType", out);
    if (k3if(requestType === undefined))
        return undefined;
    const responseType = readOptionalTypeName(snap.values.get("responseType"), "responseType", out);
    if (k3if(responseType === undefined))
        return undefined;
    const authRaw = snap.values.get("auth");
    let auth = null;
    if (k3if(authRaw !== null)) {
        const read = readAuth(authRaw, out);
        if (k3if(read === undefined))
            return undefined;
        auth = read;
    }
    const bodyRaw = snap.values.get("body");
    let body = null;
    if (k3if(bodyRaw !== null)) {
        const read = readBody(bodyRaw, out);
        if (k3if(read === undefined))
            return undefined;
        body = read;
    }
    const idemRaw = snap.values.get("idempotency");
    let idempotency = null;
    if (k3if(idemRaw !== null)) {
        const read = readIdempotency(idemRaw, out);
        if (k3if(read === undefined))
            return undefined;
        idempotency = read;
    }
    const limitsRaw = snap.values.get("limits");
    let limits = null;
    if (k3if(limitsRaw !== null)) {
        const read = readLimits(limitsRaw, out);
        if (k3if(read === undefined))
            return undefined;
        limits = read;
    }
    return Object.freeze({
        method: method,
        path,
        handler,
        requestType,
        responseType,
        auth,
        body,
        idempotency,
        limits,
    });
}
function snapshotDiagnostics(value, field, out) {
    const items = snapshotArray(value, MAX_LIST);
    if (k3if(items === undefined)) {
        out.push(diag(FUNGI_APPK_001, "Diagnostics must be a dense array within bounds.", field));
        return undefined;
    }
    const result = [];
    for (const item of items) {
        const snap = snapshotRecord(item, 8);
        if (k3if(!snap.ok)) {
            out.push(diag(FUNGI_APPK_001, "Diagnostic entry must be a plain data object.", field));
            return undefined;
        }
        const known = new Set(["code", "severity", "message", "field"]);
        if (k3if([...snap.values.keys()].some((k) => !known.has(k)))) {
            out.push(diag(FUNGI_APPK_001, "Diagnostic entry has a key outside the closed shape.", field));
            return undefined;
        }
        for (const req of known) {
            if (k3if(!snap.values.has(req))) {
                out.push(diag(FUNGI_APPK_001, "Diagnostic entry is missing a required field.", field));
                return undefined;
            }
        }
        const code = snap.values.get("code");
        const severity = snap.values.get("severity");
        const message = snap.values.get("message");
        const f = snap.values.get("field");
        if (k3if(typeof code !== "string" || code.length === 0 || code.length > MAX_TOKEN)) {
            out.push(diag(FUNGI_APPK_002, "Diagnostic code is outside the closed domain.", field));
            return undefined;
        }
        if (k3if(severity !== "error")) {
            out.push(diag(FUNGI_APPK_002, "Diagnostic severity is outside the closed domain.", field));
            return undefined;
        }
        if (k3if(typeof message !== "string" || message.length === 0 || message.length > 512)) {
            out.push(diag(FUNGI_APPK_002, "Diagnostic message is outside the closed domain.", field));
            return undefined;
        }
        if (k3if(typeof f !== "string" || f.length === 0 || f.length > MAX_TOKEN)) {
            out.push(diag(FUNGI_APPK_002, "Diagnostic field is outside the closed domain.", field));
            return undefined;
        }
        result.push(Object.freeze({ code, severity: "error", message, field: f }));
    }
    return Object.freeze(result);
}
function refusedBoundary(diagnostics) {
    return Object.freeze({
        schema: TYPED_API_BOUNDARY_SCHEMA,
        name: "Refused",
        routes: Object.freeze([]),
        diagnostics: Object.freeze([...diagnostics]),
    });
}
export function createTypedApiBoundary(input) {
    const out = [];
    try {
        const snap = snapshotRecord(input, TYPED_API_BOUNDARY_FIELDS.length);
        if (k3if(!snap.ok)) {
            out.push(diag(FUNGI_APPK_001, "Typed API boundary must be a plain data object.", "record"));
            return refusedBoundary(out);
        }
        if (k3if(!requireKeysSubset(snap, TYPED_API_BOUNDARY_FIELDS, ["schema", "name", "routes"], "record", out))) {
            return refusedBoundary(out);
        }
        const schema = snap.values.get("schema");
        if (k3if(schema !== TYPED_API_BOUNDARY_SCHEMA)) {
            out.push(diag(FUNGI_APPK_002, "Schema token is outside the closed vocabulary.", "schema"));
            return refusedBoundary(out);
        }
        const name = snap.values.get("name");
        if (k3if(typeof name !== "string" || !API_NAME.test(name))) {
            out.push(diag(FUNGI_APPK_002, "API name is outside the closed domain.", "name"));
            return refusedBoundary(out);
        }
        const routeItems = snapshotArray(snap.values.get("routes"), MAX_ROUTES);
        if (k3if(routeItems === undefined)) {
            out.push(diag(FUNGI_APPK_001, "Routes must be a dense array within bounds.", "routes"));
            return refusedBoundary(out);
        }
        if (k3if(routeItems.length === 0)) {
            out.push(diag(FUNGI_APPK_003, "Routes must contain at least one route.", "routes"));
            return refusedBoundary(out);
        }
        const routes = [];
        const seen = new Set();
        for (const item of routeItems) {
            const route = readRoute(item, out);
            if (k3if(route === undefined))
                return refusedBoundary(out);
            const key = `${route.method} ${route.path}`;
            if (k3if(seen.has(key))) {
                out.push(diag(FUNGI_APPK_003, "Route method and path pair must be unique.", "routes"));
                return refusedBoundary(out);
            }
            seen.add(key);
            routes.push(route);
        }
        let diagnostics = Object.freeze([]);
        if (k3if(snap.values.has("diagnostics"))) {
            const nested = snapshotDiagnostics(snap.values.get("diagnostics"), "diagnostics", out);
            if (k3if(nested === undefined))
                return refusedBoundary(out);
            if (k3if(nested.length > 0)) {
                out.push(diag(FUNGI_APPK_005, "Input diagnostics must be empty on create.", "diagnostics"));
                return refusedBoundary(out);
            }
            diagnostics = nested;
        }
        return Object.freeze({
            schema: TYPED_API_BOUNDARY_SCHEMA,
            name,
            routes: Object.freeze(routes),
            diagnostics,
        });
    }
    catch {
        return refusedBoundary([diag(FUNGI_APPK_001, "Typed API boundary read failed closed.", "record")]);
    }
}
export function readTypedApiBoundary(value) {
    const created = createTypedApiBoundary(value);
    if (k3if(created.diagnostics.length > 0)) {
        return { ok: false, diagnostics: created.diagnostics };
    }
    return { ok: true, value: created };
}
export function isTypedApiHttpMethod(value) {
    return typeof value === "string" && METHOD_SET.has(value);
}
