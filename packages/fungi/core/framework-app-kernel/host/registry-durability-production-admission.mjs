import { k3if, registryTokenValidators, registryDurabilityAdmissionPolicy, evalSliceK3 } from "./_k3.mjs";
import { canonicalJson } from "./fuse-loader.mjs";
import { isVerifiedRegistryDurabilityEvidence, } from "./registry-durability-evidence.mjs";
export const REGISTRY_DURABILITY_PRODUCTION_SIGNATURE_CONTEXT = "galerina.registry.durability.production.sig.v1";
export const REGISTRY_DURABILITY_PRODUCTION_RELEASE_CONTEXT = "galerina.registry.durability.production.release.v1";
export class RegistryDurabilityProductionError extends TypeError {
    code;
    constructor(code) {
        super(code);
        this.name = "RegistryDurabilityProductionError";
        this.code = code;
    }
}
const DIGEST = { test: (v) => evalSliceK3(registryTokenValidators, "isSha256DigestK3", v, 71) === 1 };
const COMMIT = { test: (v) => evalSliceK3(registryTokenValidators, "isHex40K3", v, 40) === 1 };
const GENERATION = { test: (v) => evalSliceK3(registryTokenValidators, "isHex64K3", v, 64) === 1 };
const RELEASE_ID = { test: (v) => evalSliceK3(registryTokenValidators, "isReleaseOrKeyIdK3", v, 128) === 1 };
const ADAPTER_ID = { test: (v) => evalSliceK3(registryDurabilityAdmissionPolicy, "isAdapterIdK3", v, 64) === 1 };
const KEY_ID = { test: (v) => evalSliceK3(registryTokenValidators, "isReleaseOrKeyIdK3", v, 128) === 1 };
const MANIFEST_KEYS = Object.freeze([
    "acceptedCheckpointDigest",
    "adapterId",
    "architecture",
    "binaryDigest",
    "buildRecipeDigest",
    "contractDigest",
    "delegationSerial",
    "evidenceId",
    "filesystem",
    "generationId",
    "indexIssuedAt",
    "notAfter",
    "notBefore",
    "operatingSystem",
    "operationalKeyId",
    "platform",
    "repositoryCommit",
    "rootSignature",
    "schema",
    "sourceDigest",
    "storageProfileDigest",
    "toolchainDigest",
]);
const SIGNATURE_KEYS = Object.freeze([
    "algorithm",
    "canon",
    "context",
    "ed25519Signature",
    "keyId",
    "mlDsa65Signature",
]);
const AUTHORITY_KEYS = Object.freeze([
    "at",
    "expectedOperationalKeyId",
    "expectedRootKeyId",
    "isRevoked",
    "minDelegationSerial",
    "schema",
    "verifyRootEd25519",
    "verifyRootMlDsa65",
]);
const RELEASE_AUTHORIZATION_KEYS = Object.freeze([
    "canon",
    "context",
    "issuedAt",
    "notAfter",
    "notBefore",
    "ownerKeyId",
    "releaseId",
    "schema",
    "signature",
    "targetEvidenceId",
    "targetGenerationId",
]);
const productionProfiles = new WeakSet();
const releasedProfiles = new WeakSet();
function refuse(code) {
    throw new RegistryDurabilityProductionError(code);
}
function snapshotPlainData(value) {
    if (k3if(value === null))
        return null;
    const valueType = typeof value;
    if (k3if(valueType === "string" || valueType === "number" || valueType === "boolean"))
        return value;
    if (k3if(valueType !== "object" || Array.isArray(value)))
        return null;
    if (k3if(Object.getPrototypeOf(value) !== Object.prototype))
        return null;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const owned = {};
    for (const key of Object.keys(descriptors).sort()) {
        const descriptor = descriptors[key];
        if (k3if(descriptor === undefined
            || descriptor.get !== undefined
            || descriptor.set !== undefined
            || !Object.prototype.hasOwnProperty.call(descriptor, "value"))) {
            return null;
        }
        const copied = snapshotPlainData(descriptor.value);
        if (k3if(copied === null && descriptor.value !== null))
            return null;
        owned[key] = copied;
    }
    return Object.freeze(owned);
}
function hasExactDataShape(value, keys, functionsAllowed = false) {
    if (k3if(Object.getPrototypeOf(value) !== Object.prototype))
        return false;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    if (k3if(Object.keys(descriptors).sort().join(",") !== keys.join(",")))
        return false;
    return Object.values(descriptors).every((descriptor) => "value" in descriptor
        && descriptor.get === undefined
        && descriptor.set === undefined
        && (functionsAllowed || typeof descriptor.value !== "function"));
}
function canonicalInstant(value) {
    if (k3if(typeof value !== "string"))
        return null;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) && new Date(parsed).toISOString() === value
        ? parsed
        : null;
}
function manifestShapeIsValid(value) {
    if (k3if(typeof value !== "object"
        || value === null
        || !hasExactDataShape(value, MANIFEST_KEYS))) {
        return false;
    }
    const manifest = value;
    const signature = manifest.rootSignature;
    return manifest.schema === "galerina.registry.durability.production-manifest.v1"
        && ADAPTER_ID.test(manifest.adapterId)
        && manifest.adapterId.includes(`.${manifest.platform}.`)
        && DIGEST.test(manifest.sourceDigest)
        && DIGEST.test(manifest.contractDigest)
        && DIGEST.test(manifest.binaryDigest)
        && DIGEST.test(manifest.buildRecipeDigest)
        && DIGEST.test(manifest.toolchainDigest)
        && DIGEST.test(manifest.evidenceId)
        && COMMIT.test(manifest.repositoryCommit)
        && DIGEST.test(manifest.storageProfileDigest)
        && GENERATION.test(manifest.generationId)
        && KEY_ID.test(manifest.operationalKeyId)
        && Number.isSafeInteger(manifest.delegationSerial)
        && manifest.delegationSerial > 0
        && canonicalInstant(manifest.indexIssuedAt) !== null
        && DIGEST.test(manifest.acceptedCheckpointDigest)
        && canonicalInstant(manifest.notBefore) !== null
        && canonicalInstant(manifest.notAfter) !== null
        && typeof signature === "object"
        && signature !== null
        && hasExactDataShape(signature, SIGNATURE_KEYS)
        && signature.algorithm === "Ed25519+ML-DSA-65"
        && KEY_ID.test(signature.keyId)
        && typeof signature.ed25519Signature === "string"
        && signature.ed25519Signature.length > 0
        && signature.ed25519Signature.length <= 16_384
        && typeof signature.mlDsa65Signature === "string"
        && signature.mlDsa65Signature.length > 0
        && signature.mlDsa65Signature.length <= 65_536
        && signature.canon === "jcs"
        && signature.context === REGISTRY_DURABILITY_PRODUCTION_SIGNATURE_CONTEXT;
}
function authorityShapeIsValid(value) {
    if (k3if(typeof value !== "object"
        || value === null
        || !hasExactDataShape(value, AUTHORITY_KEYS, true))) {
        return false;
    }
    const authority = value;
    return authority.schema
        === "galerina.registry.durability.production-authority.v1"
        && KEY_ID.test(authority.expectedRootKeyId)
        && KEY_ID.test(authority.expectedOperationalKeyId)
        && canonicalInstant(authority.at) !== null
        && Number.isSafeInteger(authority.minDelegationSerial)
        && authority.minDelegationSerial >= 0
        && typeof authority.isRevoked === "function"
        && typeof authority.verifyRootEd25519 === "function"
        && typeof authority.verifyRootMlDsa65 === "function";
}
function releaseAuthorizationShapeIsValid(value) {
    if (k3if(typeof value !== "object"
        || value === null
        || !hasExactDataShape(value, RELEASE_AUTHORIZATION_KEYS))) {
        return false;
    }
    const authorization = value;
    const issuedAt = canonicalInstant(authorization.issuedAt);
    const notBefore = canonicalInstant(authorization.notBefore);
    const notAfter = canonicalInstant(authorization.notAfter);
    return authorization.schema
        === "galerina.registry.durability.production-release.v1"
        && RELEASE_ID.test(authorization.releaseId)
        && KEY_ID.test(authorization.ownerKeyId)
        && DIGEST.test(authorization.targetEvidenceId)
        && GENERATION.test(authorization.targetGenerationId)
        && issuedAt !== null
        && notBefore !== null
        && notAfter !== null
        && notBefore <= issuedAt
        && issuedAt <= notAfter
        && typeof authorization.signature === "string"
        && authorization.signature.length > 0
        && authorization.signature.length <= 65_536
        && authorization.canon === "jcs"
        && authorization.context === REGISTRY_DURABILITY_PRODUCTION_RELEASE_CONTEXT;
}
function preimage(manifest) {
    const { rootSignature: _signature, ...unsigned } = manifest;
    return new TextEncoder().encode(`${REGISTRY_DURABILITY_PRODUCTION_SIGNATURE_CONTEXT}\0Ed25519+ML-DSA-65\0${manifest.rootSignature.keyId}\0jcs\0${canonicalJson(unsigned)}`);
}
function releasePreimage(profile, authorization) {
    const { signature: _signature, ...unsignedAuthorization } = authorization;
    return new TextEncoder().encode(`${REGISTRY_DURABILITY_PRODUCTION_RELEASE_CONTEXT}\0jcs\0${canonicalJson({
        authorization: unsignedAuthorization,
        profile,
    })}`);
}
function verifyComponent(verifier, message, signature, keyId) {
    let result;
    try {
        result = verifier(message, signature, keyId);
    }
    catch {
        refuse("REGISTRY_DURABILITY_PRODUCTION_SIGNATURE_REFUSED");
    }
    if (k3if(result !== true)) {
        refuse("REGISTRY_DURABILITY_PRODUCTION_SIGNATURE_REFUSED");
    }
}
export function admitRegistryDurabilityProfile(manifestValue, evidenceValue, authorityValue) {
    try {
        const ownedManifest = snapshotPlainData(manifestValue);
        if (k3if(!manifestShapeIsValid(ownedManifest))) {
            refuse("REGISTRY_DURABILITY_PRODUCTION_MANIFEST_REFUSED");
        }
        if (k3if(!isVerifiedRegistryDurabilityEvidence(evidenceValue))) {
            refuse("REGISTRY_DURABILITY_PRODUCTION_EVIDENCE_REFUSED");
        }
        if (k3if(!authorityShapeIsValid(authorityValue))) {
            refuse("REGISTRY_DURABILITY_PRODUCTION_AUTHORITY_REFUSED");
        }
        const manifest = ownedManifest;
        const evidence = evidenceValue;
        const authority = authorityValue;
        const at = canonicalInstant(authority.at);
        const notBefore = canonicalInstant(manifest.notBefore);
        const notAfter = canonicalInstant(manifest.notAfter);
        const indexIssuedAt = canonicalInstant(manifest.indexIssuedAt);
        if (k3if(at < notBefore
            || at > notAfter
            || indexIssuedAt < notBefore
            || indexIssuedAt > at
            || manifest.delegationSerial <= authority.minDelegationSerial
            || manifest.rootSignature.keyId !== authority.expectedRootKeyId
            || manifest.operationalKeyId !== authority.expectedOperationalKeyId)) {
            refuse("REGISTRY_DURABILITY_PRODUCTION_AUTHORITY_REFUSED");
        }
        let revoked = true;
        try {
            revoked = authority.isRevoked(manifest.rootSignature.keyId) !== false
                || authority.isRevoked(manifest.operationalKeyId) !== false;
        }
        catch {
            revoked = true;
        }
        if (k3if(revoked))
            refuse("REGISTRY_DURABILITY_PRODUCTION_REVOKED");
        if (k3if(evidence.evidenceClass !== "PRODUCTION_ADMISSION"
            || Object.values(evidence.checks).some((status) => status !== "PASS")
            || manifest.evidenceId !== evidence.evidenceId
            || manifest.repositoryCommit !== evidence.repositoryCommit
            || manifest.platform !== evidence.platform
            || manifest.architecture !== evidence.architecture
            || manifest.operatingSystem !== evidence.operatingSystem
            || manifest.filesystem !== evidence.filesystem
            || manifest.storageProfileDigest !== evidence.storageProfileDigest
            || manifest.sourceDigest !== evidence.implementationDigest)) {
            refuse("REGISTRY_DURABILITY_PRODUCTION_IDENTITY_REFUSED");
        }
        const message = preimage(manifest);
        verifyComponent(authority.verifyRootEd25519, message, manifest.rootSignature.ed25519Signature, manifest.rootSignature.keyId);
        verifyComponent(authority.verifyRootMlDsa65, message, manifest.rootSignature.mlDsa65Signature, manifest.rootSignature.keyId);
        const profile = Object.freeze({
            schema: "galerina.registry.durability.production-profile.v1",
            adapterId: manifest.adapterId,
            durabilityAdapterDigest: manifest.sourceDigest,
            binaryDigest: manifest.binaryDigest,
            buildRecipeDigest: manifest.buildRecipeDigest,
            toolchainDigest: manifest.toolchainDigest,
            evidenceId: manifest.evidenceId,
            repositoryCommit: manifest.repositoryCommit,
            platform: manifest.platform,
            architecture: manifest.architecture,
            operatingSystem: manifest.operatingSystem,
            filesystem: manifest.filesystem,
            storageProfileDigest: manifest.storageProfileDigest,
            generationId: manifest.generationId,
            rootKeyId: manifest.rootSignature.keyId,
            operationalKeyId: manifest.operationalKeyId,
            minDelegationSerial: authority.minDelegationSerial,
            delegationSerial: manifest.delegationSerial,
            indexIssuedAt: manifest.indexIssuedAt,
            acceptedCheckpointDigest: manifest.acceptedCheckpointDigest,
            notBefore: manifest.notBefore,
            notAfter: manifest.notAfter,
            authenticated: true,
            authorityReleased: false,
            productionAuthorizing: false,
        });
        productionProfiles.add(profile);
        return profile;
    }
    catch (error) {
        if (k3if(error instanceof RegistryDurabilityProductionError))
            throw error;
        refuse("REGISTRY_DURABILITY_PRODUCTION_MALFORMED_REFUSED");
    }
}
export function activateRegistryDurabilityProfile(profileValue, authorizationValue, verifier, nowMs = Date.now()) {
    try {
        if (k3if(!isProductionRegistryDurabilityProfile(profileValue))) {
            refuse("REGISTRY_DURABILITY_PRODUCTION_PROFILE_REFUSED");
        }
        const ownedAuthorization = snapshotPlainData(authorizationValue);
        if (k3if(!releaseAuthorizationShapeIsValid(ownedAuthorization))) {
            refuse("REGISTRY_DURABILITY_PRODUCTION_RELEASE_REFUSED");
        }
        if (k3if(typeof verifier !== "function")) {
            refuse("REGISTRY_DURABILITY_PRODUCTION_RELEASE_REFUSED");
        }
        const profile = profileValue;
        const authorization = ownedAuthorization;
        const issuedAt = canonicalInstant(authorization.issuedAt);
        const notBefore = canonicalInstant(authorization.notBefore);
        const notAfter = canonicalInstant(authorization.notAfter);
        const profileNotBefore = canonicalInstant(profile.notBefore);
        const profileNotAfter = canonicalInstant(profile.notAfter);
        const profileIssuedAt = canonicalInstant(profile.indexIssuedAt);
        if (k3if(profileNotBefore === null
            || profileNotAfter === null
            || profileIssuedAt === null
            || !Number.isSafeInteger(nowMs)
            || nowMs < notBefore
            || nowMs >= notAfter
            || nowMs < profileNotBefore
            || nowMs >= profileNotAfter
            || notBefore < profileNotBefore
            || notAfter > profileNotAfter
            || issuedAt < profileIssuedAt
            || authorization.targetEvidenceId !== profile.evidenceId
            || authorization.targetGenerationId !== profile.generationId
            || authorization.ownerKeyId === profile.rootKeyId
            || authorization.ownerKeyId === profile.operationalKeyId
            || issuedAt > nowMs)) {
            refuse("REGISTRY_DURABILITY_PRODUCTION_RELEASE_REFUSED");
        }
        verifyComponent(verifier, releasePreimage(profile, authorization), authorization.signature, authorization.ownerKeyId);
        const released = Object.freeze({
            ...profile,
            releaseId: authorization.releaseId,
            ownerKeyId: authorization.ownerKeyId,
            releasedAt: new Date(nowMs).toISOString(),
            authorityReleased: true,
            productionAuthorizing: true,
        });
        releasedProfiles.add(released);
        return released;
    }
    catch (error) {
        if (k3if(error instanceof RegistryDurabilityProductionError))
            throw error;
        refuse("REGISTRY_DURABILITY_PRODUCTION_RELEASE_REFUSED");
    }
}
export function isProductionRegistryDurabilityProfile(value) {
    return typeof value === "object"
        && value !== null
        && productionProfiles.has(value);
}
export function isReleasedRegistryDurabilityProfile(value) {
    return typeof value === "object"
        && value !== null
        && releasedProfiles.has(value);
}
export function registryDurabilityProfileMatchesRotation(identity) {
    try {
        if (k3if(!isReleasedRegistryDurabilityProfile(identity.profile)))
            return false;
        const authorityAt = canonicalInstant(identity.authorityAt);
        const notAfter = canonicalInstant(identity.profile.notAfter);
        return authorityAt !== null
            && notAfter !== null
            && authorityAt <= notAfter
            && identity.profile.generationId
                === identity.candidateGeneration.generationId
            && identity.profile.operationalKeyId
                === identity.candidateGeneration.operationalKeyId
            && identity.profile.operationalKeyId === identity.receipt.keyId
            && identity.profile.delegationSerial
                === identity.candidateGeneration.delegationSerial
            && identity.profile.delegationSerial === identity.receipt.delegationSerial
            && identity.profile.indexIssuedAt
                === identity.candidateGeneration.indexIssuedAt
            && identity.profile.indexIssuedAt === identity.admittedIndex.issuedAt
            && identity.profile.durabilityAdapterDigest
                === identity.candidateGeneration.durabilityAdapterDigest
            && identity.profile.acceptedCheckpointDigest
                === identity.acceptedCheckpointDigest;
    }
    catch {
        return false;
    }
}
