import { k3if } from "./_k3.mjs";
export const FUNGI_APPK_APB_001 = "FUNGI-APPK-APB-001";
export const FUNGI_APPK_APB_002 = "FUNGI-APPK-APB-002";
export const FUNGI_APPK_APB_003 = "FUNGI-APPK-APB-003";
export const FUNGI_APPK_APB_004 = "FUNGI-APPK-APB-004";
export const FUNGI_APPK_APB_005 = "FUNGI-APPK-APB-005";
export const AUTH_PROVIDER_BOUNDARY_SCHEMA = "galerina.app-kernel.auth-provider-boundary/v1";
export const AUTH_PROVIDER_KINDS = Object.freeze([
    "bearer",
    "jwt",
    "oauth2",
    "oidc",
    "dpop",
    "mtls",
    "apiKey",
    "webhookSignature",
    "capabilityToken",
]);
export const AUTH_CREDENTIAL_LOCATIONS = Object.freeze([
    "authorizationHeader",
    "customHeader",
    "clientCertificate",
]);
export const AUTH_ALLOWED_ALGORITHMS = Object.freeze([
    "RS256",
    "RS384",
    "RS512",
    "ES256",
    "ES384",
    "ES512",
    "PS256",
    "PS384",
    "PS512",
]);
export const AUTH_PROVIDER_BOUNDARY_FIELDS = Object.freeze([
    "schema",
    "name",
    "providers",
    "diagnostics",
]);
export const AUTH_PROVIDER_DESCRIPTOR_FIELDS = Object.freeze([
    "id",
    "kind",
    "credentialLocation",
    "credentialHeader",
    "tokenPrefix",
    "audience",
    "issuer",
    "allowedAlgorithms",
    "maxClockSkewSeconds",
    "requireProofOfPossession",
    "emitPrincipalId",
    "emitScopes",
    "allowHeaderPresenceFallback",
]);
const TYPE_NAME = /^[A-Z][A-Za-z0-9_]{0,63}$/;
const ID_TOKEN = /^[a-zA-Z_][A-Za-z0-9_]{0,63}$/;
const HEADER_TOKEN = /^[A-Za-z0-9-]{1,64}$/;
const PREFIX_TOKEN = /^[A-Za-z0-9._+-]{0,32}$/;
const ISSUER_TOKEN = /^[A-Za-z0-9][A-Za-z0-9._:/~-]{0,255}$/;
const AUDIENCE_TOKEN = /^[A-Za-z0-9][A-Za-z0-9._:/~-]{0,255}$/;
const MAX_PROVIDERS = 64;
const MAX_ALGS = 16;
const MAX_LIST = 4096;
const MAX_TOKEN = 128;
const MAX_CLOCK_SKEW = 300;
const KIND_SET = new Set(AUTH_PROVIDER_KINDS);
const LOCATION_SET = new Set(AUTH_CREDENTIAL_LOCATIONS);
const ALG_SET = new Set(AUTH_ALLOWED_ALGORITHMS);
const KINDS_NEED_ISSUER = new Set(["jwt", "oauth2", "oidc", "dpop", "capabilityToken"]);
const KINDS_NEED_AUDIENCE = new Set(["jwt", "oauth2", "oidc", "dpop", "capabilityToken"]);
const KINDS_NEED_ALGS = new Set(["jwt", "oauth2", "oidc", "dpop", "capabilityToken"]);
const KINDS_NEED_POP = new Set(["dpop"]);
const KINDS_MTLS = new Set(["mtls"]);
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
        out.push(diag(FUNGI_APPK_APB_002, "Numeric field is outside the closed domain.", field));
        return undefined;
    }
    return value;
}
function readBoolean(value, field, out) {
    if (k3if(value !== true && value !== false)) {
        out.push(diag(FUNGI_APPK_APB_002, "Flag must be a boolean.", field));
        return undefined;
    }
    return value;
}
function requireKeysSubset(snap, allowed, required, field, out) {
    const allowedSet = new Set(allowed);
    for (const key of snap.values.keys()) {
        if (k3if(!allowedSet.has(key))) {
            out.push(diag(FUNGI_APPK_APB_001, "Record has a key outside the closed shape.", field));
            return false;
        }
    }
    for (const key of required) {
        if (k3if(!snap.values.has(key))) {
            out.push(diag(FUNGI_APPK_APB_001, "Record is missing a required field.", field));
            return false;
        }
    }
    return true;
}
function snapshotDiagnostics(value, field, out) {
    const items = snapshotArray(value, MAX_LIST);
    if (k3if(items === undefined)) {
        out.push(diag(FUNGI_APPK_APB_001, "Diagnostics must be a dense array within bounds.", field));
        return undefined;
    }
    const result = [];
    for (const item of items) {
        const snap = snapshotRecord(item, 8);
        if (k3if(!snap.ok)) {
            out.push(diag(FUNGI_APPK_APB_001, "Diagnostic entry must be a plain data object.", field));
            return undefined;
        }
        const known = new Set(["code", "severity", "message", "field"]);
        if (k3if([...snap.values.keys()].some((k) => !known.has(k)))) {
            out.push(diag(FUNGI_APPK_APB_001, "Diagnostic entry has a key outside the closed shape.", field));
            return undefined;
        }
        for (const req of known) {
            if (k3if(!snap.values.has(req))) {
                out.push(diag(FUNGI_APPK_APB_001, "Diagnostic entry is missing a required field.", field));
                return undefined;
            }
        }
        const code = snap.values.get("code");
        const severity = snap.values.get("severity");
        const message = snap.values.get("message");
        const f = snap.values.get("field");
        if (k3if(typeof code !== "string" || code.length === 0 || code.length > MAX_TOKEN)) {
            out.push(diag(FUNGI_APPK_APB_002, "Diagnostic code is outside the closed domain.", field));
            return undefined;
        }
        if (k3if(severity !== "error")) {
            out.push(diag(FUNGI_APPK_APB_002, "Diagnostic severity is outside the closed domain.", field));
            return undefined;
        }
        if (k3if(typeof message !== "string" || message.length === 0 || message.length > 512)) {
            out.push(diag(FUNGI_APPK_APB_002, "Diagnostic message is outside the closed domain.", field));
            return undefined;
        }
        if (k3if(typeof f !== "string" || f.length === 0 || f.length > MAX_TOKEN)) {
            out.push(diag(FUNGI_APPK_APB_002, "Diagnostic field is outside the closed domain.", field));
            return undefined;
        }
        result.push(Object.freeze({ code, severity: "error", message, field: f }));
    }
    return Object.freeze(result);
}
function readAlgorithms(value, out) {
    const items = snapshotArray(value, MAX_ALGS);
    if (k3if(items === undefined)) {
        out.push(diag(FUNGI_APPK_APB_004, "Allowed algorithms must be a dense array within bounds.", "allowedAlgorithms"));
        return undefined;
    }
    const algs = [];
    for (const item of items) {
        if (k3if(typeof item !== "string" || !ALG_SET.has(item))) {
            out.push(diag(FUNGI_APPK_APB_002, "Algorithm token is outside the closed vocabulary.", "allowedAlgorithms"));
            return undefined;
        }
        algs.push(item);
    }
    if (k3if(!strictlyAscending(algs))) {
        out.push(diag(FUNGI_APPK_APB_002, "Allowed algorithms must be strictly ascending with no duplicates.", "allowedAlgorithms"));
        return undefined;
    }
    return Object.freeze(algs);
}
function readProvider(value, out) {
    const snap = snapshotRecord(value, AUTH_PROVIDER_DESCRIPTOR_FIELDS.length);
    if (k3if(!snap.ok)) {
        out.push(diag(FUNGI_APPK_APB_004, "Provider descriptor must be a plain data object.", "providers"));
        return undefined;
    }
    if (k3if(!requireKeysSubset(snap, AUTH_PROVIDER_DESCRIPTOR_FIELDS, [
        "id",
        "kind",
        "credentialLocation",
        "credentialHeader",
        "tokenPrefix",
        "audience",
        "issuer",
        "allowedAlgorithms",
        "maxClockSkewSeconds",
        "requireProofOfPossession",
        "emitPrincipalId",
        "emitScopes",
        "allowHeaderPresenceFallback",
    ], "providers", out))) {
        return undefined;
    }
    const id = snap.values.get("id");
    if (k3if(typeof id !== "string" || !ID_TOKEN.test(id))) {
        out.push(diag(FUNGI_APPK_APB_002, "Provider id is outside the closed domain.", "id"));
        return undefined;
    }
    const kind = snap.values.get("kind");
    if (k3if(typeof kind !== "string" || !KIND_SET.has(kind))) {
        out.push(diag(FUNGI_APPK_APB_002, "Provider kind is outside the closed vocabulary.", "kind"));
        return undefined;
    }
    const credentialLocation = snap.values.get("credentialLocation");
    if (k3if(typeof credentialLocation !== "string" || !LOCATION_SET.has(credentialLocation))) {
        out.push(diag(FUNGI_APPK_APB_002, "Credential location is outside the closed vocabulary.", "credentialLocation"));
        return undefined;
    }
    const credentialHeader = snap.values.get("credentialHeader");
    if (k3if(typeof credentialHeader !== "string")) {
        out.push(diag(FUNGI_APPK_APB_002, "Credential header is outside the closed domain.", "credentialHeader"));
        return undefined;
    }
    const tokenPrefix = snap.values.get("tokenPrefix");
    if (k3if(typeof tokenPrefix !== "string" || !PREFIX_TOKEN.test(tokenPrefix))) {
        out.push(diag(FUNGI_APPK_APB_002, "Token prefix is outside the closed domain.", "tokenPrefix"));
        return undefined;
    }
    const audience = snap.values.get("audience");
    if (k3if(typeof audience !== "string" || (audience.length > 0 && !AUDIENCE_TOKEN.test(audience)))) {
        out.push(diag(FUNGI_APPK_APB_002, "Audience is outside the closed domain.", "audience"));
        return undefined;
    }
    const issuer = snap.values.get("issuer");
    if (k3if(typeof issuer !== "string" || (issuer.length > 0 && !ISSUER_TOKEN.test(issuer)))) {
        out.push(diag(FUNGI_APPK_APB_002, "Issuer is outside the closed domain.", "issuer"));
        return undefined;
    }
    const allowedAlgorithms = readAlgorithms(snap.values.get("allowedAlgorithms"), out);
    if (k3if(allowedAlgorithms === undefined))
        return undefined;
    const maxClockSkewSeconds = readBoundedInt(snap.values.get("maxClockSkewSeconds"), "maxClockSkewSeconds", MAX_CLOCK_SKEW, out);
    if (k3if(maxClockSkewSeconds === undefined))
        return undefined;
    const requireProofOfPossession = readBoolean(snap.values.get("requireProofOfPossession"), "requireProofOfPossession", out);
    if (k3if(requireProofOfPossession === undefined))
        return undefined;
    const emitPrincipalId = readBoolean(snap.values.get("emitPrincipalId"), "emitPrincipalId", out);
    if (k3if(emitPrincipalId === undefined))
        return undefined;
    const emitScopes = readBoolean(snap.values.get("emitScopes"), "emitScopes", out);
    if (k3if(emitScopes === undefined))
        return undefined;
    const allowHeaderPresenceFallback = snap.values.get("allowHeaderPresenceFallback");
    if (k3if(allowHeaderPresenceFallback !== false)) {
        out.push(diag(FUNGI_APPK_APB_002, "Header-presence authentication fallback is refused.", "allowHeaderPresenceFallback"));
        return undefined;
    }
    if (k3if(KINDS_MTLS.has(kind))) {
        if (k3if(credentialLocation !== "clientCertificate")) {
            out.push(diag(FUNGI_APPK_APB_003, "mTLS providers must use client-certificate location.", "credentialLocation"));
            return undefined;
        }
        if (k3if(credentialHeader.length !== 0)) {
            out.push(diag(FUNGI_APPK_APB_003, "mTLS providers must use an empty credential header.", "credentialHeader"));
            return undefined;
        }
        if (k3if(tokenPrefix.length !== 0)) {
            out.push(diag(FUNGI_APPK_APB_003, "mTLS providers must use an empty token prefix.", "tokenPrefix"));
            return undefined;
        }
    }
    else {
        if (k3if(credentialLocation === "clientCertificate")) {
            out.push(diag(FUNGI_APPK_APB_003, "Non-mTLS providers must not use client-certificate location.", "credentialLocation"));
            return undefined;
        }
        if (k3if(!HEADER_TOKEN.test(credentialHeader))) {
            out.push(diag(FUNGI_APPK_APB_002, "Credential header is outside the closed domain.", "credentialHeader"));
            return undefined;
        }
    }
    if (k3if(KINDS_NEED_ISSUER.has(kind) && issuer.length === 0)) {
        out.push(diag(FUNGI_APPK_APB_003, "Provider kind requires a non-empty issuer.", "issuer"));
        return undefined;
    }
    if (k3if(!KINDS_NEED_ISSUER.has(kind) && issuer.length !== 0)) {
        out.push(diag(FUNGI_APPK_APB_003, "Provider kind must not declare an issuer.", "issuer"));
        return undefined;
    }
    if (k3if(KINDS_NEED_AUDIENCE.has(kind) && audience.length === 0)) {
        out.push(diag(FUNGI_APPK_APB_003, "Provider kind requires a non-empty audience.", "audience"));
        return undefined;
    }
    if (k3if(!KINDS_NEED_AUDIENCE.has(kind) && audience.length !== 0)) {
        out.push(diag(FUNGI_APPK_APB_003, "Provider kind must not declare an audience.", "audience"));
        return undefined;
    }
    if (k3if(KINDS_NEED_ALGS.has(kind) && allowedAlgorithms.length === 0)) {
        out.push(diag(FUNGI_APPK_APB_003, "Provider kind requires a non-empty algorithm set.", "allowedAlgorithms"));
        return undefined;
    }
    if (k3if(!KINDS_NEED_ALGS.has(kind) && allowedAlgorithms.length !== 0)) {
        out.push(diag(FUNGI_APPK_APB_003, "Provider kind must not declare algorithms.", "allowedAlgorithms"));
        return undefined;
    }
    if (k3if(KINDS_NEED_POP.has(kind) && requireProofOfPossession !== true)) {
        out.push(diag(FUNGI_APPK_APB_003, "Provider kind requires proof-of-possession.", "requireProofOfPossession"));
        return undefined;
    }
    if (k3if(!KINDS_NEED_POP.has(kind) && requireProofOfPossession !== false)) {
        out.push(diag(FUNGI_APPK_APB_003, "Provider kind must not require proof-of-possession.", "requireProofOfPossession"));
        return undefined;
    }
    if (k3if(kind === "bearer" && tokenPrefix.length === 0)) {
        out.push(diag(FUNGI_APPK_APB_003, "Bearer providers require a non-empty token prefix.", "tokenPrefix"));
        return undefined;
    }
    if (k3if(kind !== "bearer" && kind !== "apiKey" && tokenPrefix.length !== 0 && !KINDS_MTLS.has(kind))) {
        if (k3if(kind !== "jwt" && kind !== "oauth2" && kind !== "oidc" && kind !== "dpop" && kind !== "capabilityToken")) {
            out.push(diag(FUNGI_APPK_APB_003, "Provider kind must use an empty token prefix.", "tokenPrefix"));
            return undefined;
        }
    }
    if (k3if((kind === "webhookSignature" || kind === "apiKey") && tokenPrefix.length !== 0)) {
        out.push(diag(FUNGI_APPK_APB_003, "Provider kind must use an empty token prefix.", "tokenPrefix"));
        return undefined;
    }
    if (k3if(emitPrincipalId !== true)) {
        out.push(diag(FUNGI_APPK_APB_003, "Auth providers must emit a principal id.", "emitPrincipalId"));
        return undefined;
    }
    return Object.freeze({
        id,
        kind: kind,
        credentialLocation: credentialLocation,
        credentialHeader,
        tokenPrefix,
        audience,
        issuer,
        allowedAlgorithms,
        maxClockSkewSeconds,
        requireProofOfPossession,
        emitPrincipalId,
        emitScopes,
        allowHeaderPresenceFallback: false,
    });
}
function refusedBoundary(diagnostics) {
    return Object.freeze({
        schema: AUTH_PROVIDER_BOUNDARY_SCHEMA,
        name: "Refused",
        providers: Object.freeze([]),
        diagnostics: Object.freeze([...diagnostics]),
    });
}
export function createAuthProviderBoundary(input) {
    const out = [];
    try {
        const snap = snapshotRecord(input, AUTH_PROVIDER_BOUNDARY_FIELDS.length);
        if (k3if(!snap.ok)) {
            out.push(diag(FUNGI_APPK_APB_001, "Auth provider boundary must be a plain data object.", "record"));
            return refusedBoundary(out);
        }
        if (k3if(!requireKeysSubset(snap, AUTH_PROVIDER_BOUNDARY_FIELDS, ["schema", "name", "providers"], "record", out))) {
            return refusedBoundary(out);
        }
        const schema = snap.values.get("schema");
        if (k3if(schema !== AUTH_PROVIDER_BOUNDARY_SCHEMA)) {
            out.push(diag(FUNGI_APPK_APB_002, "Schema token is outside the closed vocabulary.", "schema"));
            return refusedBoundary(out);
        }
        const name = snap.values.get("name");
        if (k3if(typeof name !== "string" || !TYPE_NAME.test(name))) {
            out.push(diag(FUNGI_APPK_APB_002, "Boundary name is outside the closed domain.", "name"));
            return refusedBoundary(out);
        }
        const providerItems = snapshotArray(snap.values.get("providers"), MAX_PROVIDERS);
        if (k3if(providerItems === undefined)) {
            out.push(diag(FUNGI_APPK_APB_004, "Providers must be a dense array within bounds.", "providers"));
            return refusedBoundary(out);
        }
        if (k3if(providerItems.length === 0)) {
            out.push(diag(FUNGI_APPK_APB_003, "Auth provider boundary requires at least one provider.", "providers"));
            return refusedBoundary(out);
        }
        const providers = [];
        const seenIds = new Set();
        for (const item of providerItems) {
            const provider = readProvider(item, out);
            if (k3if(provider === undefined))
                return refusedBoundary(out);
            if (k3if(seenIds.has(provider.id))) {
                out.push(diag(FUNGI_APPK_APB_003, "Provider ids must be unique.", "id"));
                return refusedBoundary(out);
            }
            seenIds.add(provider.id);
            providers.push(provider);
        }
        const ids = providers.map((p) => p.id);
        if (k3if(!strictlyAscending(ids))) {
            out.push(diag(FUNGI_APPK_APB_003, "Providers must be ordered by strictly ascending id.", "providers"));
            return refusedBoundary(out);
        }
        let diagnostics = Object.freeze([]);
        if (k3if(snap.values.has("diagnostics"))) {
            const nested = snapshotDiagnostics(snap.values.get("diagnostics"), "diagnostics", out);
            if (k3if(nested === undefined))
                return refusedBoundary(out);
            if (k3if(nested.length > 0)) {
                out.push(diag(FUNGI_APPK_APB_005, "Input diagnostics must be empty on create.", "diagnostics"));
                return refusedBoundary(out);
            }
            diagnostics = nested;
        }
        return Object.freeze({
            schema: AUTH_PROVIDER_BOUNDARY_SCHEMA,
            name,
            providers: Object.freeze(providers),
            diagnostics,
        });
    }
    catch {
        return refusedBoundary([diag(FUNGI_APPK_APB_001, "Auth provider boundary read failed closed.", "record")]);
    }
}
export function readAuthProviderBoundary(value) {
    const created = createAuthProviderBoundary(value);
    if (k3if(created.diagnostics.length > 0)) {
        return { ok: false, diagnostics: created.diagnostics };
    }
    return { ok: true, value: created };
}
export function isAuthProviderKind(value) {
    return typeof value === "string" && KIND_SET.has(value);
}
export function isAuthCredentialLocation(value) {
    return typeof value === "string" && LOCATION_SET.has(value);
}
export function isAuthAllowedAlgorithm(value) {
    return typeof value === "string" && ALG_SET.has(value);
}
