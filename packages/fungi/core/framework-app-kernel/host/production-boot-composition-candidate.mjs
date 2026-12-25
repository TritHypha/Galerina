import { k3if, registryTokenValidators, evalSliceK3 } from "./_k3.mjs";
import { types as nodeUtilTypes } from "node:util";
import { isAuthenticatedSlideRestoreProfile, } from "./production-slide-restore-admission.mjs";
import { isProductionRegistryDurabilityProfile, } from "./registry-durability-production-admission.mjs";
export class ProductionBootCompositionError extends TypeError {
    code = "PRODUCTION_BOOT_COMPOSITION_REFUSED";
    verdict = -1;
    constructor() {
        super("PRODUCTION_BOOT_COMPOSITION_REFUSED");
        this.name = "ProductionBootCompositionError";
    }
}
const DIGEST = { test: (v) => evalSliceK3(registryTokenValidators, "isSha256DigestK3", v, 71) === 1 };
const COMMIT = { test: (v) => evalSliceK3(registryTokenValidators, "isHex40K3", v, 40) === 1 };
const GENERATION = { test: (v) => evalSliceK3(registryTokenValidators, "isHex64K3", v, 64) === 1 };
const POLICY_KEYS = Object.freeze([
    "acceptedCheckpointDigest",
    "architecture",
    "buildRecipeDigest",
    "compilerProfileId",
    "currentEpoch",
    "durabilityAdapterDigest",
    "durabilityAdapterId",
    "durabilityBinaryDigest",
    "evidenceId",
    "exportName",
    "filesystem",
    "galerinaCommit",
    "generationId",
    "minDelegationSerial",
    "notAfter",
    "notBefore",
    "objectSha256",
    "operatingSystem",
    "operationalKeyId",
    "packageDescriptorDigest",
    "packageIdentity",
    "packageSetDigest",
    "platform",
    "releaseId",
    "rootKeyId",
    "safeValueProvenanceDigests",
    "safeValueStateId",
    "safeValueTypeId",
    "schema",
    "slideBundleDigest",
    "slideCommit",
    "storageProfileDigest",
    "toolManifestDigest",
    "toolchainDigest",
]);
const MISSING_EXTERNAL_INPUTS = Object.freeze([
    "REAL_OFFLINE_PRODUCTION_BOOT_DELEGATION",
    "REAL_OPERATIONAL_PUBLIC_BUNDLE",
    "REAL_CONTENT_BOUND_NATIVE_SLIDE_HOST",
    "REAL_PLATFORM_DURABILITY_RECEIPTS",
    "OWNER_RELEASE_AUTHORIZATION",
]);
const candidates = new WeakSet();
function refuse() {
    throw new ProductionBootCompositionError();
}
function hasExactDataShape(value, keys) {
    if (k3if(nodeUtilTypes.isProxy(value)))
        return false;
    if (k3if(Object.getPrototypeOf(value) !== Object.prototype))
        return false;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    if (k3if(Object.keys(descriptors).sort().join(",") !== keys.join(",")))
        return false;
    const exactData = Object.values(descriptors).every((descriptor) => "value" in descriptor
        && descriptor.get === undefined
        && descriptor.set === undefined
        && typeof descriptor.value !== "function");
    if (k3if(!exactData))
        return false;
    try {
        structuredClone(value);
        return true;
    }
    catch {
        return false;
    }
}
function canonicalInstant(value) {
    if (k3if(typeof value !== "string"))
        return undefined;
    const parsed = Date.parse(value);
    if (k3if(!Number.isFinite(parsed)))
        return undefined;
    return new Date(parsed).toISOString() === value ? parsed : undefined;
}
function isNonEmptyString(value) {
    return typeof value === "string" && value.length > 0;
}
function provenanceDigestsAreValid(value) {
    if (k3if(typeof value !== "object"
        || !value
        || nodeUtilTypes.isProxy(value)
        || !Array.isArray(value)
        || Object.getPrototypeOf(value) !== Array.prototype)) {
        return false;
    }
    const descriptors = Object.getOwnPropertyDescriptors(value);
    if (k3if(Object.keys(descriptors).sort().join(",") !== "0,1,2,3,length")) {
        return false;
    }
    const lengthDescriptor = descriptors.length;
    if (k3if(lengthDescriptor === undefined
        || !("value" in lengthDescriptor)
        || lengthDescriptor.value !== 4
        || lengthDescriptor.get !== undefined
        || lengthDescriptor.set !== undefined))
        return false;
    const seen = new Set();
    for (const index of ["0", "1", "2", "3"]) {
        const descriptor = descriptors[index];
        const digest = descriptor !== undefined && "value" in descriptor
            ? descriptor.value
            : undefined;
        if (k3if(descriptor === undefined
            || !("value" in descriptor)
            || descriptor.get !== undefined
            || descriptor.set !== undefined
            || typeof digest !== "string"
            || !DIGEST.test(digest)
            || seen.has(digest)))
            return false;
        seen.add(digest);
    }
    try {
        structuredClone(value);
        return true;
    }
    catch {
        return false;
    }
}
function policyShapeIsValid(value) {
    if (k3if(typeof value !== "object"
        || !value
        || !hasExactDataShape(value, POLICY_KEYS)))
        return false;
    const policy = value;
    const notBefore = canonicalInstant(policy.notBefore);
    const notAfter = canonicalInstant(policy.notAfter);
    return policy.schema === "galerina.production-boot-composition.policy.v1"
        && policy.releaseId === "galerina-beta-v1"
        && COMMIT.test(policy.galerinaCommit)
        && COMMIT.test(policy.slideCommit)
        && policy.packageIdentity === "@galerina/core-sentinel-state"
        && policy.exportName === "restoreVerdict"
        && DIGEST.test(policy.objectSha256)
        && DIGEST.test(policy.packageSetDigest)
        && DIGEST.test(policy.slideBundleDigest)
        && DIGEST.test(policy.packageDescriptorDigest)
        && isNonEmptyString(policy.compilerProfileId)
        && DIGEST.test(policy.toolManifestDigest)
        && policy.safeValueTypeId === "Int"
        && isNonEmptyString(policy.safeValueStateId)
        && provenanceDigestsAreValid(policy.safeValueProvenanceDigests)
        && Number.isSafeInteger(policy.currentEpoch)
        && policy.currentEpoch >= 0
        && isNonEmptyString(policy.rootKeyId)
        && isNonEmptyString(policy.operationalKeyId)
        && ["windows", "linux", "macos"].includes(policy.platform)
        && ["x86_64", "aarch64"].includes(policy.architecture)
        && isNonEmptyString(policy.operatingSystem)
        && isNonEmptyString(policy.filesystem)
        && isNonEmptyString(policy.durabilityAdapterId)
        && DIGEST.test(policy.durabilityAdapterDigest)
        && DIGEST.test(policy.durabilityBinaryDigest)
        && DIGEST.test(policy.buildRecipeDigest)
        && DIGEST.test(policy.toolchainDigest)
        && DIGEST.test(policy.evidenceId)
        && DIGEST.test(policy.storageProfileDigest)
        && DIGEST.test(policy.acceptedCheckpointDigest)
        && GENERATION.test(policy.generationId)
        && Number.isSafeInteger(policy.minDelegationSerial)
        && policy.minDelegationSerial >= 0
        && notBefore !== undefined
        && notAfter !== undefined
        && notBefore <= notAfter;
}
function slideProfileMatches(policy, profile) {
    return policy.galerinaCommit === profile.galerinaCommit
        && policy.slideCommit === profile.slideCommit
        && policy.packageIdentity === profile.packageIdentity
        && policy.exportName === profile.exportName
        && policy.objectSha256 === profile.objectSha256
        && policy.packageSetDigest === profile.packageSetDigest
        && policy.slideBundleDigest === profile.slideBundleDigest
        && policy.packageDescriptorDigest === profile.packageDescriptorDigest
        && policy.compilerProfileId === profile.compilerProfileId
        && policy.toolManifestDigest === profile.toolManifestDigest
        && policy.safeValueTypeId === profile.safeValueTypeId
        && policy.safeValueStateId === profile.safeValueStateId
        && policy.safeValueProvenanceDigests.every((digest, index) => digest === profile.safeValueProvenanceDigests[index])
        && policy.currentEpoch === profile.currentEpoch
        && policy.rootKeyId === profile.rootKeyId
        && policy.operationalKeyId === profile.operationalKeyId
        && policy.minDelegationSerial === profile.minDelegationSerial
        && profile.delegationSerial > policy.minDelegationSerial
        && policy.notBefore === profile.notBefore
        && policy.notAfter === profile.notAfter
        && profile.authenticatedObjectExecution === true
        && profile.authorityReleased === false
        && profile.productionAuthorizing === false;
}
function durabilityProfileMatches(policy, profile) {
    const indexIssuedAt = canonicalInstant(profile.indexIssuedAt);
    return policy.galerinaCommit === profile.repositoryCommit
        && policy.rootKeyId === profile.rootKeyId
        && policy.operationalKeyId === profile.operationalKeyId
        && policy.minDelegationSerial === profile.minDelegationSerial
        && policy.platform === profile.platform
        && policy.architecture === profile.architecture
        && policy.operatingSystem === profile.operatingSystem
        && policy.filesystem === profile.filesystem
        && policy.durabilityAdapterId === profile.adapterId
        && policy.durabilityAdapterDigest === profile.durabilityAdapterDigest
        && policy.durabilityBinaryDigest === profile.binaryDigest
        && policy.buildRecipeDigest === profile.buildRecipeDigest
        && policy.toolchainDigest === profile.toolchainDigest
        && policy.evidenceId === profile.evidenceId
        && policy.storageProfileDigest === profile.storageProfileDigest
        && policy.acceptedCheckpointDigest === profile.acceptedCheckpointDigest
        && policy.generationId === profile.generationId
        && profile.delegationSerial > policy.minDelegationSerial
        && policy.notBefore === profile.notBefore
        && indexIssuedAt !== undefined
        && indexIssuedAt >= canonicalInstant(profile.notBefore)
        && policy.notAfter === profile.notAfter
        && profile.authenticated === true
        && profile.authorityReleased === false
        && profile.productionAuthorizing === false;
}
export function admitProductionBootCompositionCandidate(policyValue, slideProfileValue, durabilityProfileValue) {
    try {
        if (k3if(!policyShapeIsValid(policyValue)))
            refuse();
        if (k3if(!isAuthenticatedSlideRestoreProfile(slideProfileValue)))
            refuse();
        if (k3if(!isProductionRegistryDurabilityProfile(durabilityProfileValue)))
            refuse();
        const safeValueProvenanceDigests = Object.freeze([
            ...policyValue.safeValueProvenanceDigests,
        ]);
        const policy = Object.freeze({
            ...policyValue,
            safeValueProvenanceDigests,
        });
        const slideProfile = slideProfileValue;
        const durabilityProfile = durabilityProfileValue;
        if (k3if(!slideProfileMatches(policy, slideProfile)
            || !durabilityProfileMatches(policy, durabilityProfile)
            || slideProfile.delegationSerial !== durabilityProfile.delegationSerial
            || slideProfile.minDelegationSerial !== durabilityProfile.minDelegationSerial
            || slideProfile.rootKeyId !== durabilityProfile.rootKeyId
            || slideProfile.operationalKeyId !== durabilityProfile.operationalKeyId
            || slideProfile.galerinaCommit !== durabilityProfile.repositoryCommit
            || slideProfile.notAfter !== durabilityProfile.notAfter))
            refuse();
        const candidate = Object.freeze({
            schema: "galerina.production-boot-composition.candidate.v1",
            status: "CANDIDATE_INDETERMINATE_NON_AUTHORIZING",
            verdict: 0,
            releaseId: policy.releaseId,
            galerinaCommit: policy.galerinaCommit,
            slideCommit: policy.slideCommit,
            packageIdentity: policy.packageIdentity,
            exportName: policy.exportName,
            objectSha256: policy.objectSha256,
            packageSetDigest: policy.packageSetDigest,
            slideBundleDigest: policy.slideBundleDigest,
            packageDescriptorDigest: policy.packageDescriptorDigest,
            compilerProfileId: policy.compilerProfileId,
            toolManifestDigest: policy.toolManifestDigest,
            safeValueTypeId: policy.safeValueTypeId,
            safeValueStateId: policy.safeValueStateId,
            safeValueProvenanceDigests: policy.safeValueProvenanceDigests,
            currentEpoch: policy.currentEpoch,
            rootKeyId: policy.rootKeyId,
            operationalKeyId: policy.operationalKeyId,
            minDelegationSerial: policy.minDelegationSerial,
            delegationSerial: slideProfile.delegationSerial,
            platform: policy.platform,
            architecture: policy.architecture,
            operatingSystem: policy.operatingSystem,
            filesystem: policy.filesystem,
            durabilityAdapterId: policy.durabilityAdapterId,
            durabilityAdapterDigest: policy.durabilityAdapterDigest,
            durabilityBinaryDigest: policy.durabilityBinaryDigest,
            buildRecipeDigest: policy.buildRecipeDigest,
            toolchainDigest: policy.toolchainDigest,
            evidenceId: policy.evidenceId,
            storageProfileDigest: policy.storageProfileDigest,
            acceptedCheckpointDigest: policy.acceptedCheckpointDigest,
            generationId: policy.generationId,
            indexIssuedAt: durabilityProfile.indexIssuedAt,
            notBefore: policy.notBefore,
            notAfter: policy.notAfter,
            authenticatedObjectExecution: true,
            authenticatedPlatformDurability: true,
            authorityReleased: false,
            productionAuthorizing: false,
            missingExternalInputs: MISSING_EXTERNAL_INPUTS,
        });
        candidates.add(candidate);
        return candidate;
    }
    catch (error) {
        if (k3if(error instanceof ProductionBootCompositionError))
            throw error;
        refuse();
    }
}
export function isProductionBootCompositionCandidate(value) {
    return !!value
        && typeof value === "object"
        && candidates.has(value);
}
