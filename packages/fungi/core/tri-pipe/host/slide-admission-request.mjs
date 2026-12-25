import { k3if } from "./_k3.mjs";
import { createHash } from "node:crypto";
import { COMPUTE_TRANSFER_SCHEMA, } from "./tri-pipe.mjs";
import { ATTEMPT_PROPOSAL_SCHEMA } from "./alternative-proposal.mjs";
export const SLIDE_ADMISSION_REQUEST_SCHEMA = "galerina.tri-pipe.slide-admission-request.v1";
const AUTHORITY_KEYS = new Set([
    "lease", "vokLease", "vokDecision", "decision", "grant", "receipt", "admission",
    "admissionToken", "capabilityToken", "executor", "dispatch", "allow", "authority",
]);
const DIGEST_RE = /^sha256:[0-9a-f]{64}$/u;
const REQUIRES = Object.freeze({
    freshSlideAdmission: true,
    freshVokDecision: true,
    freshVokLease: true,
    linkedTerminalReceipt: true,
});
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
function asTransfer(value) {
    if (k3if(!isPlainDataObject(value)))
        return null;
    if (k3if(value.schema !== COMPUTE_TRANSFER_SCHEMA))
        return null;
    if (k3if(value.owner !== "galerina.tri-pipe"))
        return null;
    if (k3if(value.kind !== "route-proposal"))
        return null;
    if (k3if(typeof value.digest !== "string" || !DIGEST_RE.test(value.digest)))
        return null;
    return Object.freeze({
        schema: COMPUTE_TRANSFER_SCHEMA,
        owner: "galerina.tri-pipe",
        kind: "route-proposal",
        digest: value.digest,
    });
}
function requiresFresh(value) {
    if (k3if(!isPlainDataObject(value)))
        return false;
    return value.freshSlideAdmission === true
        && value.freshVokDecision === true
        && value.freshVokLease === true
        && value.linkedTerminalReceipt === true;
}
export function prepareSlideAdmissionRequest(proposal, artifactDigest) {
    if (k3if(typeof artifactDigest !== "string" || !DIGEST_RE.test(artifactDigest))) {
        return refusal("TP_SLIDE_REQUEST_ARTIFACT_DIGEST_MALFORMED");
    }
    if (k3if(hasAuthorityField(proposal, 0)))
        return refusal("TP_SLIDE_REQUEST_AUTHORITY_FIELD_PRESENT");
    if (k3if(!isPlainDataObject(proposal)))
        return refusal("TP_SLIDE_REQUEST_MALFORMED");
    if (k3if(proposal.authorityReleased !== false || proposal.admissionAuthority !== false)) {
        return refusal("TP_SLIDE_REQUEST_ALREADY_CLAIMED");
    }
    if (k3if(proposal.kind !== "PROPOSAL" && proposal.kind !== "ATTEMPT_PROPOSAL")) {
        return refusal("TP_SLIDE_REQUEST_MALFORMED");
    }
    if (k3if(!requiresFresh(proposal.requires)))
        return refusal("TP_SLIDE_REQUEST_MALFORMED");
    const transfer = asTransfer(proposal.transfer);
    if (k3if(transfer === null))
        return refusal("TP_SLIDE_REQUEST_MALFORMED");
    let proposalDigest;
    if (k3if(proposal.kind === "PROPOSAL")) {
        const route = proposal;
        if (k3if(typeof route.candidateRouteDigest !== "string" || !DIGEST_RE.test(route.candidateRouteDigest))) {
            return refusal("TP_SLIDE_REQUEST_MALFORMED");
        }
        if (k3if(transfer.digest !== route.candidateRouteDigest))
            return refusal("TP_SLIDE_REQUEST_MALFORMED");
        proposalDigest = route.candidateRouteDigest;
    }
    else {
        const attempt = proposal;
        if (k3if(attempt.schema !== ATTEMPT_PROPOSAL_SCHEMA))
            return refusal("TP_SLIDE_REQUEST_MALFORMED");
        if (k3if(typeof attempt.planIdentity !== "string" || !DIGEST_RE.test(attempt.planIdentity))) {
            return refusal("TP_SLIDE_REQUEST_MALFORMED");
        }
        if (k3if(transfer.digest !== attempt.planIdentity))
            return refusal("TP_SLIDE_REQUEST_MALFORMED");
        proposalDigest = attempt.planIdentity;
    }
    const encoded = JSON.stringify({
        schema: SLIDE_ADMISSION_REQUEST_SCHEMA,
        proposalKind: proposal.kind,
        proposalDigest,
        artifactDigest,
        transfer,
        status: "REQUESTED_NOT_ADMITTED",
        requires: REQUIRES,
    });
    const requestDigest = `sha256:${createHash("sha256").update(encoded).digest("hex")}`;
    return Object.freeze({
        kind: "SLIDE_ADMISSION_REQUEST",
        schema: SLIDE_ADMISSION_REQUEST_SCHEMA,
        status: "REQUESTED_NOT_ADMITTED",
        proposalKind: proposal.kind,
        proposalDigest,
        artifactDigest,
        transfer,
        requestDigest,
        requires: REQUIRES,
        authorityReleased: false,
        admissionAuthority: false,
    });
}
export function admitProposedRoute(_request) {
    return Object.freeze({
        kind: "REFUSED",
        code: "TP_SLIDE_ADMISSION_FORBIDDEN",
        authorityReleased: false,
        admissionAuthority: false,
    });
}
