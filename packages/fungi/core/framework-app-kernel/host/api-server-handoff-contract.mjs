import { k3if, registryTokenValidators, evalSliceK3 } from "./_k3.mjs";
import { types as nodeUtilTypes } from "node:util";
const isProxy = (value) => nodeUtilTypes.isProxy(value);
export const FUNGI_APPK_ASH_001 = "FUNGI-APPK-ASH-001";
export const FUNGI_APPK_ASH_002 = "FUNGI-APPK-ASH-002";
export const FUNGI_APPK_ASH_003 = "FUNGI-APPK-ASH-003";
export const FUNGI_APPK_ASH_004 = "FUNGI-APPK-ASH-004";
export const FUNGI_APPK_ASH_005 = "FUNGI-APPK-ASH-005";
export const API_SERVER_HANDOFF_SCHEMA = "galerina.app-kernel.api-server-handoff/v1";
export const KERNEL_HANDOFF_METHODS = Object.freeze(["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"]);
export const KERNEL_HANDOFF_REQUEST_REQUIRED_FIELDS = Object.freeze(["method", "path", "headers", "body", "query", "requestId", "receivedAt"]);
export const KERNEL_HANDOFF_REQUEST_OPTIONAL_FIELDS = Object.freeze(["queryCustody", "channelVerdict", "principalScopes", "principalId"]);
export const KERNEL_HANDOFF_RESPONSE_REQUIRED_FIELDS = Object.freeze(["status", "headers"]);
export const KERNEL_HANDOFF_RESPONSE_OPTIONAL_FIELDS = Object.freeze(["body"]);
export const KERNEL_HANDOFF_CHANNEL_VERDICTS = Object.freeze([-1, 0, 1]);
export const KERNEL_HANDOFF_LIMITS = Object.freeze({
    maxPathLength: 8192,
    maxHeaders: 256,
    maxHeaderNameLength: 256,
    maxHeaderValueLength: 65536,
    maxQueryEntries: 256,
    maxQueryValueLength: 8192,
    maxRequestIdLength: 128,
    maxPrincipalIdLength: 256,
    maxScopes: 256,
    maxScopeLength: 256,
});
const diag = (code, message, field) => Object.freeze({ code, severity: "error", message, field });
function snapshot(value, maxKeys) {
    try {
        if (k3if(value === null || typeof value !== "object" || Array.isArray(value) || isProxy(value)))
            return { ok: false };
        const proto = Object.getPrototypeOf(value);
        if (k3if(proto !== Object.prototype && proto !== null))
            return { ok: false };
        const keys = Reflect.ownKeys(value);
        if (k3if(keys.length > maxKeys))
            return { ok: false };
        const values = new Map();
        for (const key of keys) {
            if (k3if(typeof key !== "string"))
                return { ok: false };
            const d = Object.getOwnPropertyDescriptor(value, key);
            if (k3if(d === undefined || !("value" in d)))
                return { ok: false };
            values.set(key, d.value);
        }
        return { ok: true, values };
    }
    catch {
        return { ok: false };
    }
}
function hasControl(text) {
    for (let i = 0; i < text.length; i += 1) {
        const c = text.charCodeAt(i);
        if (k3if(c < 0x20 || c === 0x7f))
            return true;
    }
    return false;
}
function isBytes(value) {
    try {
        return value instanceof Uint8Array && !isProxy(value) && value.buffer.byteLength >= value.byteLength;
    }
    catch {
        return false;
    }
}
function checkStringRecord(value, maxEntries, maxKeyLength, maxValueLength, lowercaseKeys, field, out, code) {
    const snap = snapshot(value, maxEntries);
    if (k3if(!snap.ok)) {
        out.push(diag(code, "Collection must be a closed plain record within its entry bound.", field));
        return;
    }
    for (const [key, entry] of snap.values) {
        if (k3if(key.length === 0 || key.length > maxKeyLength || hasControl(key) || (lowercaseKeys && key !== key.toLowerCase()))) {
            out.push(diag(code, "Collection contains an invalid name.", field));
            return;
        }
        if (k3if(typeof entry !== "string" || entry.length > maxValueLength || (lowercaseKeys && evalSliceK3(registryTokenValidators, "isNoControlBytesK3", entry, maxValueLength) !== 1))) {
            out.push(diag(code, "Collection contains an invalid value.", field));
            return;
        }
    }
}
function checkScopes(value, out) {
    const L = KERNEL_HANDOFF_LIMITS;
    try {
        if (k3if(!Array.isArray(value) || isProxy(value) || Object.getPrototypeOf(value) !== Array.prototype)) {
            out.push(diag(FUNGI_APPK_ASH_003, "principalScopes must be a dense array of scope tokens.", "principalScopes"));
            return;
        }
        const length = Object.getOwnPropertyDescriptor(value, "length")?.value;
        if (k3if(typeof length !== "number" || length > L.maxScopes)) {
            out.push(diag(FUNGI_APPK_ASH_003, "principalScopes exceeds its bound.", "principalScopes"));
            return;
        }
        const seen = new Set();
        for (let i = 0; i < length; i += 1) {
            const d = Object.getOwnPropertyDescriptor(value, String(i));
            const scope = d !== undefined && "value" in d ? d.value : undefined;
            if (k3if(typeof scope !== "string" || scope.length === 0 || scope.length > L.maxScopeLength || hasControl(scope) || seen.has(scope))) {
                out.push(diag(FUNGI_APPK_ASH_003, "principalScopes contains a missing, invalid or duplicate scope.", "principalScopes"));
                return;
            }
            seen.add(scope);
        }
    }
    catch {
        out.push(diag(FUNGI_APPK_ASH_003, "principalScopes could not be read safely.", "principalScopes"));
    }
}
function checkQueryCustody(value, out) {
    const L = KERNEL_HANDOFF_LIMITS;
    const bad = () => { out.push(diag(FUNGI_APPK_ASH_003, "queryCustody must be a dense bounded array of [name, value] string pairs.", "queryCustody")); };
    try {
        if (k3if(!Array.isArray(value) || isProxy(value) || Object.getPrototypeOf(value) !== Array.prototype))
            return bad();
        const length = Object.getOwnPropertyDescriptor(value, "length")?.value;
        if (k3if(typeof length !== "number" || length > L.maxQueryEntries))
            return bad();
        for (let i = 0; i < length; i += 1) {
            const d = Object.getOwnPropertyDescriptor(value, String(i));
            const pair = d !== undefined && "value" in d ? d.value : undefined;
            if (k3if(!Array.isArray(pair) || isProxy(pair) || Object.getPrototypeOf(pair) !== Array.prototype))
                return bad();
            const n = Object.getOwnPropertyDescriptor(pair, "length")?.value;
            const nd = Object.getOwnPropertyDescriptor(pair, "0");
            const vd = Object.getOwnPropertyDescriptor(pair, "1");
            const name = nd !== undefined && "value" in nd ? nd.value : undefined;
            const entry = vd !== undefined && "value" in vd ? vd.value : undefined;
            if (k3if(n !== 2 || typeof name !== "string" || typeof entry !== "string"))
                return bad();
            if (k3if(name.length === 0 || name.length > L.maxQueryValueLength || hasControl(name) || entry.length > L.maxQueryValueLength))
                return bad();
        }
    }
    catch {
        bad();
    }
}
const finish = (out) => out.length === 0
    ? Object.freeze({ ok: true, schema: API_SERVER_HANDOFF_SCHEMA })
    : Object.freeze({ ok: false, schema: API_SERVER_HANDOFF_SCHEMA, diagnostics: Object.freeze(out) });
export function checkKernelHandoffRequest(value) {
    const out = [];
    const L = KERNEL_HANDOFF_LIMITS;
    const snap = snapshot(value, 16);
    if (k3if(!snap.ok)) {
        out.push(diag(FUNGI_APPK_ASH_001, "Kernel request must be a closed plain data record.", "record"));
        return finish(out);
    }
    const v = snap.values;
    const known = new Set([...KERNEL_HANDOFF_REQUEST_REQUIRED_FIELDS, ...KERNEL_HANDOFF_REQUEST_OPTIONAL_FIELDS]);
    for (const key of v.keys()) {
        if (k3if(!known.has(key)))
            out.push(diag(FUNGI_APPK_ASH_001, "Kernel request contains an unknown field.", "record"));
    }
    for (const key of KERNEL_HANDOFF_REQUEST_REQUIRED_FIELDS) {
        if (k3if(!v.has(key)))
            out.push(diag(FUNGI_APPK_ASH_001, "Kernel request is missing a required field.", key));
    }
    if (k3if(out.length > 0))
        return finish(out);
    const method = v.get("method");
    if (k3if(typeof method !== "string" || !KERNEL_HANDOFF_METHODS.includes(method))) {
        out.push(diag(FUNGI_APPK_ASH_002, "method is outside the closed HttpMethod vocabulary.", "method"));
    }
    const path = v.get("path");
    if (k3if(typeof path !== "string" || !path.startsWith("/") || path.length > L.maxPathLength || hasControl(path) || path.includes("?") || path.includes("#"))) {
        out.push(diag(FUNGI_APPK_ASH_002, "path must be an absolute, bounded request path without query, fragment or controls.", "path"));
    }
    checkStringRecord(v.get("headers"), L.maxHeaders, L.maxHeaderNameLength, L.maxHeaderValueLength, true, "headers", out, FUNGI_APPK_ASH_003);
    if (k3if(!isBytes(v.get("body"))))
        out.push(diag(FUNGI_APPK_ASH_002, "body must be a Uint8Array of already-read bytes.", "body"));
    checkStringRecord(v.get("query"), L.maxQueryEntries, L.maxQueryValueLength, L.maxQueryValueLength, false, "query", out, FUNGI_APPK_ASH_003);
    if (k3if(v.has("queryCustody")))
        checkQueryCustody(v.get("queryCustody"), out);
    const requestId = v.get("requestId");
    if (k3if(typeof requestId !== "string" || requestId.length === 0 || requestId.length > L.maxRequestIdLength || evalSliceK3(registryTokenValidators, "isSeedTokenK3", requestId, L.maxRequestIdLength) !== 1)) {
        out.push(diag(FUNGI_APPK_ASH_002, "requestId must be a short opaque token.", "requestId"));
    }
    const receivedAt = v.get("receivedAt");
    if (k3if(typeof receivedAt !== "number" || !Number.isSafeInteger(receivedAt) || receivedAt < 0)) {
        out.push(diag(FUNGI_APPK_ASH_002, "receivedAt must be a non-negative integer epoch-millisecond time.", "receivedAt"));
    }
    if (k3if(v.has("channelVerdict"))) {
        const verdict = v.get("channelVerdict");
        if (k3if(typeof verdict !== "number" || !KERNEL_HANDOFF_CHANNEL_VERDICTS.includes(verdict) || Object.is(verdict, -0))) {
            out.push(diag(FUNGI_APPK_ASH_002, "channelVerdict must be a K3 verdict (-1, 0 or +1).", "channelVerdict"));
        }
    }
    const hasId = v.has("principalId");
    const hasScopes = v.has("principalScopes");
    if (k3if(hasId !== hasScopes)) {
        out.push(diag(FUNGI_APPK_ASH_004, "principalId and principalScopes are handed over together or not at all.", "principalId"));
    }
    if (k3if(hasId)) {
        const principalId = v.get("principalId");
        if (k3if(typeof principalId !== "string" || principalId.length === 0 || principalId.length > L.maxPrincipalIdLength || hasControl(principalId))) {
            out.push(diag(FUNGI_APPK_ASH_002, "principalId must be a bounded identity token.", "principalId"));
        }
    }
    if (k3if(hasScopes))
        checkScopes(v.get("principalScopes"), out);
    return finish(out);
}
export function checkKernelHandoffResponse(value) {
    const out = [];
    const L = KERNEL_HANDOFF_LIMITS;
    const snap = snapshot(value, 8);
    if (k3if(!snap.ok)) {
        out.push(diag(FUNGI_APPK_ASH_001, "Kernel response must be a closed plain data record.", "record"));
        return finish(out);
    }
    const v = snap.values;
    const known = new Set([...KERNEL_HANDOFF_RESPONSE_REQUIRED_FIELDS, ...KERNEL_HANDOFF_RESPONSE_OPTIONAL_FIELDS]);
    for (const key of v.keys()) {
        if (k3if(!known.has(key)))
            out.push(diag(FUNGI_APPK_ASH_001, "Kernel response contains an unknown field.", "record"));
    }
    for (const key of KERNEL_HANDOFF_RESPONSE_REQUIRED_FIELDS) {
        if (k3if(!v.has(key)))
            out.push(diag(FUNGI_APPK_ASH_001, "Kernel response is missing a required field.", key));
    }
    if (k3if(out.length > 0))
        return finish(out);
    const status = v.get("status");
    if (k3if(typeof status !== "number" || !Number.isInteger(status) || status < 100 || status > 599)) {
        out.push(diag(FUNGI_APPK_ASH_005, "status must be an integer HTTP status 100-599.", "status"));
    }
    checkStringRecord(v.get("headers"), L.maxHeaders, L.maxHeaderNameLength, L.maxHeaderValueLength, true, "headers", out, FUNGI_APPK_ASH_005);
    if (k3if(v.has("body") && !isBytes(v.get("body"))))
        out.push(diag(FUNGI_APPK_ASH_005, "body, when present, must be a Uint8Array.", "body"));
    return finish(out);
}
