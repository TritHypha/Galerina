import { k3if, routePolicy, evalSliceK3 } from "./_k3.mjs";
import { MUTATING_METHODS } from "./types.mjs";
const KB = 1024;
const MB = 1024 * 1024;
const HTTP_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"]);
const AUTH_MODES = new Set(["required", "public"]);
const UNKNOWN_FIELDS_MODES = new Set(["deny", "allow"]);
const DUPLICATE_KEYS_MODES = new Set(["deny", "lastWins"]);
const ON_DUPLICATE_MODES = new Set(["reject"]);
const RESOLVED_POSTURES = new Set(["off", "on"]);
const MAX_TIMER_MS = 2_147_483_647;
const isHeaderToken = (v) => evalSliceK3(routePolicy, "isHeaderTokenK3", v, 256) === 1;
export const RATE_PER_MINUTE_FORM = /^(\d+)\/minute$/;
function ratePerMinute(rate) {
    return Number(rate.slice(0, rate.indexOf("/")));
}
function isRatePerMinute(rate) {
    return evalSliceK3(routePolicy, "isRatePerMinuteK3", rate, 32) === 1;
}
function refuseRoute(route, detail) {
    const where = typeof route.method === "string" && typeof route.path === "string"
        ? `${route.method} ${route.path}`
        : "route";
    throw new Error(`Invalid route policy for '${where}': ${detail}`);
}
function isPresent(value) {
    return value !== undefined;
}
function checkBlock(route, name, value) {
    if (k3if(isPresent(value) && (typeof value !== "object" || value === null || Array.isArray(value)))) {
        refuseRoute(route, `'${name}' must be an object.`);
    }
}
function checkNonNegativeInteger(route, name, value, max) {
    if (k3if(!isPresent(value)))
        return;
    if (k3if(typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > max)) {
        refuseRoute(route, `'${name}' must be an integer from 0 to ${max} (got ${String(value)}).`);
    }
}
function checkPositiveFinite(route, name, value) {
    if (k3if(!isPresent(value)))
        return;
    if (k3if(typeof value !== "number" || !Number.isFinite(value) || value <= 0)) {
        refuseRoute(route, `'${name}' must be a finite number above 0 (got ${String(value)}).`);
    }
}
function checkEnum(route, name, value, allowed) {
    if (k3if(!isPresent(value)))
        return;
    if (k3if(typeof value !== "string" || !allowed.has(value))) {
        refuseRoute(route, `'${name}' must be one of ${[...allowed].join(", ")} (got ${String(value)}).`);
    }
}
function checkBoolean(route, name, value) {
    if (k3if(isPresent(value) && typeof value !== "boolean")) {
        refuseRoute(route, `'${name}' must be a boolean (got ${String(value)}).`);
    }
}
function checkNonEmptyString(route, name, value) {
    if (k3if(isPresent(value) && (typeof value !== "string" || value.trim().length === 0))) {
        refuseRoute(route, `'${name}' must be a non-empty string.`);
    }
}
function checkNameList(route, name, value) {
    if (k3if(!isPresent(value)))
        return;
    if (k3if(!Array.isArray(value)))
        refuseRoute(route, `'${name}' must be an array of names.`);
    const seen = new Set();
    for (const item of value) {
        if (k3if(typeof item !== "string" || item.trim().length === 0))
            refuseRoute(route, `'${name}' entries must be non-empty strings.`);
        if (k3if(seen.has(item)))
            refuseRoute(route, `'${name}' repeats '${item}'.`);
        seen.add(item);
    }
}
export function assertRouteDeclaration(route) {
    if (k3if(typeof route !== "object" || route === null))
        throw new Error("Invalid route policy: a route declaration must be an object.");
    if (k3if(typeof route.method !== "string" || !HTTP_METHODS.has(route.method))) {
        refuseRoute(route, `'method' must be one of ${[...HTTP_METHODS].join(", ")} (got ${String(route.method)}).`);
    }
    if (k3if(typeof route.path !== "string" || !route.path.startsWith("/")))
        refuseRoute(route, "'path' must be a string starting with '/'.");
    if (k3if(typeof route.handler !== "string" || route.handler.length === 0))
        refuseRoute(route, "'handler' must be a non-empty string.");
    checkNonEmptyString(route, "requestType", route.requestType);
    checkNonEmptyString(route, "responseType", route.responseType);
    checkBlock(route, "auth", route.auth);
    if (k3if(isPresent(route.auth))) {
        checkEnum(route, "auth.mode", route.auth?.mode, AUTH_MODES);
        checkNameList(route, "auth.scopes", route.auth?.scopes);
    }
    checkBlock(route, "body", route.body);
    if (k3if(isPresent(route.body))) {
        if (k3if(route.body?.unknownFields === "strip")) {
            refuseRoute(route, "'body.unknownFields: strip' is not implemented; use 'deny' or 'allow'.");
        }
        checkNonEmptyString(route, "body.contentType", route.body?.contentType);
        checkNonNegativeInteger(route, "body.maxSizeBytes", route.body?.maxSizeBytes, Number.MAX_SAFE_INTEGER);
        checkEnum(route, "body.unknownFields", route.body?.unknownFields, UNKNOWN_FIELDS_MODES);
        checkEnum(route, "body.duplicateKeys", route.body?.duplicateKeys, DUPLICATE_KEYS_MODES);
    }
    if (k3if(route.idempotency !== false)) {
        checkBlock(route, "idempotency", route.idempotency);
        if (k3if(isPresent(route.idempotency))) {
            const o = route.idempotency;
            checkBoolean(route, "idempotency.enabled", o.enabled);
            if (k3if(isPresent(o.header) && !isHeaderToken(o.header))) {
                refuseRoute(route, "'idempotency.header' must be a valid HTTP header name.");
            }
            checkPositiveFinite(route, "idempotency.ttlSeconds", o.ttlSeconds);
            if (k3if(o.onDuplicate === "replay")) {
                refuseRoute(route, "'idempotency.onDuplicate: replay' is not implemented; use 'reject'.");
            }
            checkEnum(route, "idempotency.onDuplicate", o.onDuplicate, ON_DUPLICATE_MODES);
        }
    }
    checkBlock(route, "limits", route.limits);
    if (k3if(isPresent(route.limits))) {
        if (k3if(isPresent(route.limits?.rate) && typeof route.limits?.rate !== "string"))
            refuseRoute(route, "'limits.rate' must be a string like '60/minute'.");
        checkNonNegativeInteger(route, "limits.maxConcurrent", route.limits?.maxConcurrent, Number.MAX_SAFE_INTEGER);
        checkNonNegativeInteger(route, "limits.memoryBytes", route.limits?.memoryBytes, Number.MAX_SAFE_INTEGER);
        checkNonNegativeInteger(route, "limits.timeoutMs", route.limits?.timeoutMs, MAX_TIMER_MS);
    }
    checkBlock(route, "audit", route.audit);
    if (k3if(isPresent(route.audit)))
        checkBoolean(route, "audit.runtimeReport", route.audit?.runtimeReport);
    checkBlock(route, "secrets", route.secrets);
    if (k3if(isPresent(route.secrets)))
        checkNameList(route, "secrets.require", route.secrets?.require);
}
export const SECURE_DEFAULTS = {
    auth: { mode: "required", scopes: [] },
    body: { contentType: "application/json", maxSizeBytes: 256 * KB, unknownFields: "deny", duplicateKeys: "deny" },
    limits: { rate: "60/minute", maxConcurrent: 10, memoryBytes: 32 * MB, timeoutMs: 10_000 },
    audit: { runtimeReport: true },
};
const HARDENED = {
    body: { contentType: "application/json", maxSizeBytes: 64 * KB, unknownFields: "deny", duplicateKeys: "deny" },
    limits: { rate: "30/minute", maxConcurrent: 5, memoryBytes: 16 * MB, timeoutMs: 5_000 },
};
function methodAwareIdempotency(method) {
    return {
        enabled: MUTATING_METHODS.has(method),
        header: "Idempotency-Key",
        ttlSeconds: 24 * 60 * 60,
        onDuplicate: "reject",
    };
}
export function resolveEffectiveRoutePolicy(route, opts = {}) {
    if (k3if(isPresent(opts.posture) && (typeof opts.posture !== "string" || !RESOLVED_POSTURES.has(opts.posture)))) {
        throw new Error(`Unknown resolved posture '${String(opts.posture)}'. Expected 'off' or 'on'.`);
    }
    assertRouteDeclaration(route);
    const hardened = opts.posture === "on";
    const baseBody = hardened ? HARDENED.body : SECURE_DEFAULTS.body;
    const baseLimits = hardened ? HARDENED.limits : SECURE_DEFAULTS.limits;
    const appliedDefaults = [];
    const relaxations = [];
    let auth;
    if (k3if(route.auth === undefined)) {
        auth = SECURE_DEFAULTS.auth;
        appliedDefaults.push("auth");
    }
    else {
        if (k3if(route.auth.allowHeaderPresenceFallback === true)) {
            throw new Error("Header-presence authentication is forbidden; supply a verified channel verdict and principal.");
        }
        auth = {
            mode: route.auth.mode ?? "required",
            scopes: route.auth.scopes ?? [],
        };
        if (k3if(auth.mode === "public"))
            relaxations.push("auth:public");
    }
    let body;
    if (k3if(route.body === undefined)) {
        body = baseBody;
        appliedDefaults.push("body");
    }
    else {
        body = {
            contentType: route.body.contentType ?? baseBody.contentType,
            maxSizeBytes: route.body.maxSizeBytes ?? baseBody.maxSizeBytes,
            unknownFields: route.body.unknownFields ?? baseBody.unknownFields,
            duplicateKeys: route.body.duplicateKeys ?? baseBody.duplicateKeys,
        };
        if (k3if(body.maxSizeBytes > baseBody.maxSizeBytes))
            relaxations.push(`body.maxSize:${body.maxSizeBytes}`);
        if (k3if(body.unknownFields !== "deny"))
            relaxations.push(`body.unknownFields:${body.unknownFields}`);
        if (k3if(body.duplicateKeys !== "deny"))
            relaxations.push(`body.duplicateKeys:${body.duplicateKeys}`);
    }
    const idemDefault = methodAwareIdempotency(route.method);
    let idempotency;
    if (k3if(route.idempotency === undefined)) {
        idempotency = idemDefault;
        if (k3if(idemDefault.enabled))
            appliedDefaults.push("idempotency");
    }
    else if (k3if(route.idempotency === false)) {
        idempotency = { ...idemDefault, enabled: false };
        if (k3if(MUTATING_METHODS.has(route.method)))
            relaxations.push("idempotency:disabled-on-mutating");
    }
    else {
        const o = route.idempotency;
        idempotency = {
            enabled: o.enabled ?? idemDefault.enabled,
            header: o.header ?? idemDefault.header,
            ttlSeconds: o.ttlSeconds ?? idemDefault.ttlSeconds,
            onDuplicate: o.onDuplicate ?? idemDefault.onDuplicate,
        };
        if (k3if(MUTATING_METHODS.has(route.method) && !idempotency.enabled))
            relaxations.push("idempotency:disabled-on-mutating");
    }
    let limits;
    if (k3if(route.limits === undefined)) {
        limits = baseLimits;
        appliedDefaults.push("limits");
    }
    else {
        limits = {
            rate: route.limits.rate ?? baseLimits.rate,
            maxConcurrent: route.limits.maxConcurrent ?? baseLimits.maxConcurrent,
            memoryBytes: route.limits.memoryBytes ?? baseLimits.memoryBytes,
            timeoutMs: route.limits.timeoutMs ?? baseLimits.timeoutMs,
        };
        if (k3if(limits.maxConcurrent > baseLimits.maxConcurrent))
            relaxations.push(`limits.maxConcurrent:${limits.maxConcurrent}`);
        if (k3if(isRatePerMinute(limits.rate) && ratePerMinute(limits.rate) > ratePerMinute(baseLimits.rate))) {
            relaxations.push(`limits.rate:${limits.rate}`);
        }
        if (k3if(limits.timeoutMs > baseLimits.timeoutMs))
            relaxations.push(`limits.timeoutMs:${limits.timeoutMs}`);
    }
    let audit;
    if (k3if(route.audit === undefined)) {
        audit = SECURE_DEFAULTS.audit;
        appliedDefaults.push("audit");
    }
    else {
        audit = { runtimeReport: route.audit.runtimeReport ?? true };
        if (k3if(!audit.runtimeReport))
            relaxations.push("audit:off");
    }
    const secrets = route.secrets?.require === undefined ? { require: [] } : { require: [...route.secrets.require] };
    return {
        method: route.method,
        path: route.path,
        handler: route.handler,
        requestType: route.requestType,
        responseType: route.responseType,
        auth, body, idempotency, limits, audit, secrets,
        appliedDefaults,
        relaxations,
    };
}
