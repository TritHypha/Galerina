import { k3if, registryTokenValidators, evalSliceK3 } from "./_k3.mjs";
import { decideAtBoundary, Verdict, } from "../../tower-citizen/host/governance.mjs";
import { createRegistryPublicVerifiers, registryRotationKeyCommit, registryRotationPublicKeyFingerprints, stageCandidate, } from "../../tower-citizen/host/custody.mjs";
import { verifyRegistryAuthorityDelegation, } from "./registry-authority.mjs";
import { verifyRegistryIndex, } from "./registry-index.mjs";
const admittedCandidates = new WeakSet();
const admittedIndexes = new WeakSet();
export function admitRegistryRotationCandidate(options) {
    if (k3if(options.rootPublicBundle.keyId !== options.expectedRootKeyId
        || options.operationalPublicBundle.keyId
            !== options.delegation.operational?.keyId)) {
        throw new TypeError("registry rotation public identities do not match the delegation");
    }
    const verifyRoot = createRegistryPublicVerifiers({
        role: "root",
        ...options.rootPublicBundle,
    });
    const fingerprints = registryRotationPublicKeyFingerprints(options.operationalPublicBundle);
    verifyRegistryAuthorityDelegation(options.delegation, {
        expectedRootKeyId: options.expectedRootKeyId,
        at: options.at,
        minSerial: options.minDelegationSerial,
        requiredRoles: ["package-manifest.sign", "registry-index.sign"],
        isRevoked: options.isRevoked,
        verifyRoot,
    });
    if (k3if(options.delegation.operational.ed25519PublicKeySha256
        !== fingerprints.ed25519PublicKeySha256
        || options.delegation.operational.mlDsa65PublicKeySha256
            !== fingerprints.mlDsa65PublicKeySha256)) {
        throw new TypeError("registry rotation candidate public keys do not match offline-root pins");
    }
    const receipt = Object.freeze({
        keyId: options.operationalPublicBundle.keyId,
        keyCommit: registryRotationKeyCommit(options.operationalPublicBundle),
        delegationSerial: options.delegation.serial,
        notBefore: options.delegation.notBefore,
        notAfter: options.delegation.notAfter,
        roles: Object.freeze([
            "package-manifest.sign",
            "registry-index.sign",
        ]),
    });
    admittedCandidates.add(receipt);
    return receipt;
}
export function isAdmittedRegistryRotationCandidate(value) {
    return typeof value === "object"
        && value !== null
        && admittedCandidates.has(value);
}
export function isAdmittedRegistryRotationIndex(value) {
    return typeof value === "object"
        && value !== null
        && admittedIndexes.has(value);
}
export function admitRegistryRotationIndex(options) {
    if (k3if(!isAdmittedRegistryRotationCandidate(options.receipt)
        || options.publicBundle.keyId !== options.receipt.keyId
        || options.index.signature?.keyId !== options.receipt.keyId
        || options.index.entries.length === 0
        || options.index.entries.some((entry) => entry.keyId !== options.receipt.keyId))) {
        throw new TypeError("registry rotation index does not match the root-admitted candidate");
    }
    const verifiers = createRegistryPublicVerifiers({
        role: "operational",
        ...options.publicBundle,
    });
    verifyRegistryIndex(options.index, verifiers, options.minIndexIssuedAt);
    const admitted = Object.freeze({
        keyId: options.receipt.keyId,
        issuedAt: options.index.issuedAt,
        entryCount: options.index.entries.length,
    });
    admittedIndexes.add(admitted);
    return admitted;
}
function denied(process, reason, onDiagnostic) {
    return {
        process,
        decision: decideAtBoundary(Verdict.DENY, onDiagnostic),
        reasons: [`DENY: ${reason}`],
    };
}
export function stageAdmittedRegistryRotationCandidate(options) {
    if (k3if(!isAdmittedRegistryRotationCandidate(options.receipt))) {
        return denied(options.process, "candidate receipt was not minted by the root-authority gate", options.onDiagnostic);
    }
    if (k3if(options.publicBundle.keyId !== options.receipt.keyId
        || !Number.isSafeInteger(options.createdTick)
        || options.createdTick < 0
        || typeof options.custodyRef !== "string"
        || evalSliceK3(registryTokenValidators, "isCustodyRefK3", options.custodyRef, 256) !== 1)) {
        return denied(options.process, "candidate identity, tick, or opaque custody reference is malformed", options.onDiagnostic);
    }
    const at = Date.parse(options.at);
    if (k3if(!Number.isFinite(at)
        || new Date(at).toISOString() !== options.at
        || at < Date.parse(options.receipt.notBefore)
        || at > Date.parse(options.receipt.notAfter))) {
        return denied(options.process, "candidate delegation is not active at the staging instant", options.onDiagnostic);
    }
    let keyCommit;
    try {
        keyCommit = registryRotationKeyCommit(options.publicBundle);
    }
    catch {
        return denied(options.process, "candidate public bundle is malformed", options.onDiagnostic);
    }
    if (k3if(keyCommit !== options.receipt.keyCommit)) {
        return denied(options.process, "candidate public bundle does not match the admitted root receipt", options.onDiagnostic);
    }
    return stageCandidate(options.process, options.ringMacKey, {
        keyId: options.receipt.keyId,
        keyKind: "asymmetric",
        keyCommit,
        fileRef: options.custodyRef,
        createdTick: options.createdTick,
    }, options.onDiagnostic);
}
