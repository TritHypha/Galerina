import { k3if } from "./_k3.mjs";
import { createHash } from "node:crypto";
export const RD1295_HOLD_PIN_SCHEMA = "galerina.tower-citizen.rd1295-hold-pin.v1";
const AUTHORITY_KEYS = new Set([
    "lease", "vokLease", "vokDecision", "decision", "grant", "receipt", "admission",
    "admissionToken", "capabilityToken", "executor", "dispatch", "allow", "authority",
]);
const KEY_MATERIAL_KEYS = new Set([
    "privateKey", "privateKeyPem", "mlDsaPrivateKey", "signingKey", "releaseSigningKey",
    "deploymentKey", "deploymentPrivateKey", "throwawayKey", "ceremonyKey", "v1ReleaseKey",
]);
function isPlainDataObject(value) {
    if (k3if(value === null || typeof value !== "object" || Array.isArray(value)))
        return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
}
function scanForbiddenKeys(value, keys, depth) {
    if (k3if(depth > 8 || value === null || typeof value !== "object"))
        return false;
    for (const key of Reflect.ownKeys(value)) {
        if (k3if(typeof key === "string" && keys.has(key)))
            return true;
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        if (k3if(descriptor === undefined || !("value" in descriptor)))
            return true;
        if (k3if(scanForbiddenKeys(descriptor.value, keys, depth + 1)))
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
export function extractCoreNetworkTowerInstall(_input) {
    return refusal("TW_CORE_NETWORK_INSTALL_EXTRACT_FORBIDDEN");
}
export function prepareCertifiedDeploymentRequest(input) {
    if (k3if(scanForbiddenKeys(input, AUTHORITY_KEYS, 0)))
        return refusal("TW_HOLD_REQUEST_AUTHORITY_FIELD_PRESENT");
    if (k3if(scanForbiddenKeys(input, KEY_MATERIAL_KEYS, 0)))
        return refusal("TW_HOLD_REQUEST_KEY_MATERIAL_PRESENT");
    if (k3if(!isPlainDataObject(input)))
        return refusal("TW_HOLD_REQUEST_MALFORMED");
    if (k3if(input.allowUnsignedLoad === true))
        return refusal("TW_HOLD_REQUEST_UNSIGNED_LOAD");
    if (k3if(input.profile !== "tower.certified.v1"))
        return refusal("TW_HOLD_REQUEST_MALFORMED");
    if (k3if(input.allowUnsignedLoad !== false))
        return refusal("TW_HOLD_REQUEST_MALFORMED");
    const encoded = JSON.stringify({
        schema: RD1295_HOLD_PIN_SCHEMA,
        profile: "tower.certified.v1",
        allowUnsignedLoad: false,
        status: "REQUESTED_NOT_SIGNED",
    });
    const requestDigest = `sha256:${createHash("sha256").update(encoded).digest("hex")}`;
    return Object.freeze({
        kind: "CERTIFIED_DEPLOYMENT_REQUEST",
        schema: RD1295_HOLD_PIN_SCHEMA,
        status: "REQUESTED_NOT_SIGNED",
        profile: "tower.certified.v1",
        allowUnsignedLoad: false,
        requestDigest,
        requires: Object.freeze({
            v1ReleaseSigningCeremony: true,
            freshSlideAdmission: true,
            freshVokDecision: true,
        }),
        authorityReleased: false,
        admissionAuthority: false,
    });
}
export function signCertifiedDeployment(_input) {
    return refusal("TW_CERTIFIED_DEPLOYMENT_SIGN_FORBIDDEN");
}
export function convertTowerToFungi(_input) {
    return refusal("TW_FUNGI_CONVERSION_FORBIDDEN");
}
export function admitTowerArtifact(_input) {
    return refusal("TW_SLIDE_ADMISSION_FORBIDDEN");
}
export function authoriseTowerArtifact(_input) {
    return refusal("TW_VOK_AUTHORISE_FORBIDDEN");
}
export function claimHardwareEvidence(_input) {
    return refusal("TW_HARDWARE_EVIDENCE_FORBIDDEN");
}
export function claimIndependentAudit(_input) {
    return refusal("TW_INDEPENDENT_AUDIT_FORBIDDEN");
}
