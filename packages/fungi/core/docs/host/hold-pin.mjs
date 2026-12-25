import { k3if } from "./_k3.mjs";
// hold-pin.ts — package side of the docs HOLD rows.
//
// This package never invents Option/Result/Decimal schema mappings, never
// owner-closes the audited L33-L42 evidence, never emits OAuth2/OIDC schemes,
// never adds a `galerina docs openapi` CLI, and never mints OpenAPI 3.1
// webhook objects. Compiler/kernel/owner still own those admissions.
export const DOCS_HOLD_PIN_SCHEMA = "galerina.docs.hold-pin.v1";
export const DOCS_HOLD_TOPICS = Object.freeze([
    "contract-mapping",
    "owner-close-audit",
    "oauth-oidc",
    "openapi-cli",
    "webhook-objects",
]);
const AUTHORITY_KEYS = new Set([
    "lease", "vokLease", "vokDecision", "decision", "grant", "receipt", "admission",
    "admissionToken", "capabilityToken", "executor", "dispatch", "allow", "authority",
    "kernel", "bin", "webhooks", "oauth2", "openIdConnect", "mapping",
]);
const TOPIC_SET = new Set(DOCS_HOLD_TOPICS);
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
/**
 * Package a HOLD-row *request*. Never admits the act.
 * Status is always REQUESTED_NOT_ADMITTED.
 */
export function prepareDocsHoldRequest(input) {
    if (k3if(hasAuthorityField(input, 0)))
        return refusal("DOCS_HOLD_REQUEST_AUTHORITY_FIELD_PRESENT");
    if (k3if(!isPlainDataObject(input)))
        return refusal("DOCS_HOLD_REQUEST_MALFORMED");
    const topic = input.topic;
    if (k3if(typeof topic !== "string" || !TOPIC_SET.has(topic))) {
        return refusal("DOCS_HOLD_REQUEST_MALFORMED");
    }
    return Object.freeze({
        kind: "DOCS_HOLD_REQUEST",
        schema: DOCS_HOLD_PIN_SCHEMA,
        status: "REQUESTED_NOT_ADMITTED",
        topic: topic,
        requires: Object.freeze({
            ownerDecision: true,
            compilerContractMapping: true,
            kernelSchemeAdmission: true,
            versionedRouteTable: true,
            webhookRouteMapping: true,
        }),
        authorityReleased: false,
        admissionAuthority: false,
    });
}
export function mapOptionResultDecimalSchemas(_input) {
    return refusal("DOCS_CONTRACT_MAPPING_FORBIDDEN");
}
export function closeAuditedHoldWithoutOwner(_input) {
    return refusal("DOCS_OWNER_CLOSE_FORBIDDEN");
}
export function emitOAuthOidcSchemes(_input) {
    return refusal("DOCS_OAUTH_SCHEME_FORBIDDEN");
}
export function addDocsOpenApiCli(_input) {
    return refusal("DOCS_OPENAPI_CLI_FORBIDDEN");
}
export function emitOpenApi31WebhookObjects(_input) {
    return refusal("DOCS_WEBHOOK_OBJECTS_FORBIDDEN");
}
