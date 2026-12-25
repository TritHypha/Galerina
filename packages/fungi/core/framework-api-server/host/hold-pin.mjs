import { k3if } from "./_k3.mjs";
export const API_SERVER_HOLD_PIN_SCHEMA = "galerina.framework-api-server.hold-pin.v1";
export const API_SERVER_HOLD_TOPICS = Object.freeze([
    "durable-replay",
    "historical-cli",
    "historical-layout",
    "safe-details",
    "timestamp-window",
    "request-id-header",
    "safe-log",
    "openapi-integration",
    "webhook-example",
    "kernel-handler-network",
    "manifest-scaffold",
    "fungi-authoring",
    "conversion-overlay",
]);
const AUTHORITY_KEYS = new Set([
    "lease", "vokLease", "vokDecision", "decision", "grant", "receipt", "admission",
    "admissionToken", "capabilityToken", "executor", "dispatch", "allow", "authority",
    "kernel", "durableStore", "safeDetails", "bin",
]);
const TOPIC_SET = new Set(API_SERVER_HOLD_TOPICS);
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
function refusal(code) {
    return Object.freeze({
        kind: "REFUSED",
        code,
        authorityReleased: false,
        admissionAuthority: false,
    });
}
export function prepareApiServerHoldRequest(input) {
    if (k3if(hasAuthorityField(input, 0)))
        return refusal("API_HOLD_REQUEST_AUTHORITY_FIELD_PRESENT");
    if (k3if(!isPlainDataObject(input)))
        return refusal("API_HOLD_REQUEST_MALFORMED");
    const topic = input.topic;
    if (k3if(typeof topic !== "string" || !TOPIC_SET.has(topic))) {
        return refusal("API_HOLD_REQUEST_MALFORMED");
    }
    return Object.freeze({
        kind: "API_SERVER_HOLD_REQUEST",
        schema: API_SERVER_HOLD_PIN_SCHEMA,
        status: "REQUESTED_NOT_ADMITTED",
        topic: topic,
        requires: Object.freeze({
            ownerDecision: true,
            rd1286DurableOwner: true,
        }),
        authorityReleased: false,
        admissionAuthority: false,
    });
}
export function installDurableReplayStore(_input) {
    return refusal("API_DURABLE_REPLAY_FORBIDDEN");
}
export function addHistoricalCliBin(_input) {
    return refusal("API_CLI_BIN_FORBIDDEN");
}
export function recreateThirteenModuleLayout(_input) {
    return refusal("API_HISTORICAL_LAYOUT_FORBIDDEN");
}
export function enableSafeDetails(_input) {
    return refusal("API_SAFE_DETAILS_FORBIDDEN");
}
export function installTimestampWindow(_input) {
    return refusal("API_TIMESTAMP_WINDOW_FORBIDDEN");
}
export function writeRequestIdResponseHeader(_input) {
    return refusal("API_REQUEST_ID_HEADER_FORBIDDEN");
}
export function installSafeLog(_input) {
    return refusal("API_SAFE_LOG_FORBIDDEN");
}
export function wireAdapterOpenApi(_input) {
    return refusal("API_OPENAPI_INTEGRATION_FORBIDDEN");
}
export function addWebhookExample(_input) {
    return refusal("API_WEBHOOK_EXAMPLE_FORBIDDEN");
}
export function installKernelHandlerNetworkPolicy(_input) {
    return refusal("API_KERNEL_HANDLER_NETWORK_FORBIDDEN");
}
export function reopenManifestScaffold(_input) {
    return refusal("API_MANIFEST_SCAFFOLD_FORBIDDEN");
}
export function authorFungiInAdapter(_input) {
    return refusal("API_FUNGI_AUTHORING_FORBIDDEN");
}
export function syncConversionOverlay(_input) {
    return refusal("API_CONVERSION_OVERLAY_FORBIDDEN");
}
