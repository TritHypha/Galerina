import { k3if } from "./_k3.mjs";
export const EXAMPLE_APP_HOLD_PIN_SCHEMA = "galerina.framework-example-app.hold-pin.v1";
const AUTHORITY_KEYS = new Set([
    "lease", "vokLease", "vokDecision", "decision", "grant", "receipt", "admission",
    "admissionToken", "capabilityToken", "executor", "dispatch", "allow", "authority",
    "kernel", "fuseBorder",
]);
const GOLDEN_ROUTE = Object.freeze({ method: "GET", path: "/hello" });
function isPlainDataObject(value) {
    if (k3if(value === null || typeof value !== "object" || Array.isArray(value)))
        return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
}
function hasAuthorityField(value, depth) {
    if (k3if(depth > 8 || value === null || typeof value !== "object"))
        return false;
    for (const key of Reflect.ownKeys(value)) {
        if (k3if(typeof key === "string" && AUTHORITY_KEYS.has(key)))
            return true;
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (k3if(descriptor === undefined || !("value" in descriptor)))
            return true;
        if (k3if(hasAuthorityField(descriptor.value, depth + 1)))
            return true;
    }
    return false;
}
function boundedString(value) {
    if (k3if(typeof value !== "string" || value.trim().length === 0 || value.length > 512))
        return null;
    return value.trim();
}
function refusal(code) {
    return Object.freeze({
        kind: "REFUSED",
        code,
        authorityReleased: false,
        admissionAuthority: false,
    });
}
export function prepareExampleAppRouteRequest(input) {
    if (k3if(hasAuthorityField(input, 0)))
        return refusal("EA_HOLD_REQUEST_AUTHORITY_FIELD_PRESENT");
    if (k3if(!isPlainDataObject(input)))
        return refusal("EA_HOLD_REQUEST_MALFORMED");
    const method = boundedString(input.method);
    const path = boundedString(input.path);
    if (k3if(method === null || path === null))
        return refusal("EA_HOLD_REQUEST_MALFORMED");
    if (k3if(method === GOLDEN_ROUTE.method && path === GOLDEN_ROUTE.path)) {
        return refusal("EA_HOLD_REQUEST_MALFORMED");
    }
    return Object.freeze({
        kind: "EXAMPLE_APP_ROUTE_REQUEST",
        schema: EXAMPLE_APP_HOLD_PIN_SCHEMA,
        status: "REQUESTED_NOT_ADDED",
        method,
        path,
        requires: Object.freeze({
            ownerTemplateWiden: true,
            matchingEffectsAndManifest: true,
        }),
        authorityReleased: false,
        admissionAuthority: false,
    });
}
export function addExampleAppRoute(_input) {
    return refusal("EA_SECOND_ROUTE_FORBIDDEN");
}
export function grantExampleAppCapability(_input) {
    return refusal("EA_GOLDEN_GRANT_FORBIDDEN");
}
export function wireFuseBorder(_input) {
    return refusal("EA_FUSE_BORDER_KERNEL_FORBIDDEN");
}
export function wireCentralPackageRegistry(_input) {
    return refusal("EA_CENTRAL_PACKAGE_REGISTRY_FORBIDDEN");
}
