import { k3if } from "./_k3.mjs";
export const APP_KERNEL_HOLD_PIN_SCHEMA = "galerina.framework-app-kernel.hold-pin.v1";
const AUTHORITY_KEYS = new Set([
    "lease", "vokLease", "vokDecision", "decision", "grant", "receipt", "admission",
    "admissionToken", "capabilityToken", "executor", "dispatch", "allow", "authority",
    "kernel", "fuseBorder", "secretsAuthority", "protectedMemory", "signet",
]);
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
export function prepareProtectedMemoryRouteRequest(input) {
    if (k3if(hasAuthorityField(input, 0)))
        return refusal("APPK_HOLD_REQUEST_AUTHORITY_FIELD_PRESENT");
    if (k3if(!isPlainDataObject(input)))
        return refusal("APPK_HOLD_REQUEST_MALFORMED");
    const route = boundedString(input.route);
    if (k3if(route === null))
        return refusal("APPK_HOLD_REQUEST_MALFORMED");
    return Object.freeze({
        kind: "PROTECTED_MEMORY_ROUTE_REQUEST",
        schema: APP_KERNEL_HOLD_PIN_SCHEMA,
        status: "REQUESTED_NOT_ADMITTED",
        route,
        requires: Object.freeze({
            ownerCompleteDesignApproval: true,
            boundProtectedOperation: true,
            amazonLinuxTcbProfile: true,
            signetIssuerRevoker: true,
            fungiLeaseAbi: true,
        }),
        authorityReleased: false,
        admissionAuthority: false,
    });
}
export function addSecretAuthority(_input) {
    return refusal("APPK_SECRET_AUTHORITY_FORBIDDEN");
}
export function bindProtectedMemoryLifecycle(_input) {
    return refusal("APPK_PROTECTED_MEMORY_FORBIDDEN");
}
export function wireFuseBorderIntoKernel(_input) {
    return refusal("APPK_FUSE_BORDER_KERNEL_FORBIDDEN");
}
export function installKernelDefaultRegistryCheck(_input) {
    return refusal("APPK_CENTRAL_REGISTRY_KERNEL_FORBIDDEN");
}
export function bindGovernedRuntime(_input) {
    return refusal("APPK_GOVERNED_RUNTIME_WIRE_FORBIDDEN");
}
export function installDurableReplayStore(_input) {
    return refusal("APPK_DURABLE_REPLAY_FORBIDDEN");
}
export function enqueueQueueJob(_input) {
    return refusal("APPK_LIVE_QUEUE_FORBIDDEN");
}
export function executeStructuredAwait(_input) {
    return refusal("APPK_LIVE_STRUCTURED_AWAIT_FORBIDDEN");
}
export function emitRuntimeAuditReport(_input) {
    return refusal("APPK_LIVE_AUDIT_EMIT_FORBIDDEN");
}
