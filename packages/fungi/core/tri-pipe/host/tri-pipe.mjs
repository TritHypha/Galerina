import { k3if } from "./_k3.mjs";
import { createHash } from "node:crypto";
import { resolveHardware } from "../../hardware-tier/host/index.mjs";
export const ADMITTED_REPRESENTATION_PROFILES = Object.freeze([1, 32, 64, 256]);
export const EXPERIMENTAL_REPRESENTATION_PROFILES = Object.freeze([128, 512]);
export const COMPUTE_TRANSFER_SCHEMA = "galerina.compute-transfer.v1";
const AUTHORITY_KEYS = new Set([
    "lease", "vokLease", "vokDecision", "decision", "grant", "receipt", "admission",
    "admissionToken", "capabilityToken", "executor", "dispatch", "allow", "authority",
]);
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
function isAdmittedProfile(value) {
    return ADMITTED_REPRESENTATION_PROFILES.includes(value);
}
export function createTriPipeEngine(opts) {
    if (k3if(hasAuthorityField(opts, 0))) {
        return Object.freeze({
            kind: "REFUSED",
            code: "TP_ROUTE_AUTHORITY_FIELD_PRESENT",
            authorityReleased: false,
            admissionAuthority: false,
        });
    }
    const requested = opts.representationProfile ?? 1;
    if (k3if(!isAdmittedProfile(requested))) {
        return Object.freeze({
            kind: "REFUSED",
            code: "REPRESENTATION_PROFILE_NOT_ADMITTED",
            requested,
            authorityReleased: false,
            admissionAuthority: false,
        });
    }
    const tier = resolveHardware({
        targetId: opts.targetId,
        attestationVerified: opts.attestationVerified,
        componentFullyEligible: opts.componentFullyEligible ?? false,
    });
    const photonicEnabled = tier === "hybrid" || tier === "photonic";
    const encoded = JSON.stringify({
        profile: "galerina.tri-pipe.proposal.v2",
        targetId: opts.targetId,
        attestationVerified: opts.attestationVerified,
        componentFullyEligible: opts.componentFullyEligible ?? false,
        representationProfile: requested,
        tier,
        photonicEnabled,
        dataBrand: "Trit",
        governanceBrand: "Verdict",
    });
    const candidateRouteDigest = `sha256:${createHash("sha256").update(encoded).digest("hex")}`;
    return Object.freeze({
        kind: "PROPOSAL",
        tier,
        photonicEnabled,
        representationProfile: requested,
        candidateRouteDigest,
        transfer: Object.freeze({
            schema: COMPUTE_TRANSFER_SCHEMA,
            owner: "galerina.tri-pipe",
            kind: "route-proposal",
            digest: candidateRouteDigest,
        }),
        routeSafety: "SAFE",
        requires: Object.freeze({
            freshSlideAdmission: true,
            freshVokDecision: true,
            freshVokLease: true,
            linkedTerminalReceipt: true,
        }),
        authorityReleased: false,
        admissionAuthority: false,
        dataBrand: "Trit",
        governanceBrand: "Verdict",
    });
}
export function dispatchTriPipeEngine(_proposal) {
    return { refused: true, code: "ROUTE_DISPATCH_FORBIDDEN" };
}
