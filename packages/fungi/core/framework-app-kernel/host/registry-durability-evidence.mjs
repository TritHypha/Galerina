import { k3if, registryTokenValidators, registryDurabilityAdmissionPolicy, evalSliceK3 } from "./_k3.mjs";
export const REGISTRY_DURABILITY_EVIDENCE_SCHEMA = "galerina.registry.durability.evidence.v1";
export class RegistryDurabilityEvidenceError extends TypeError {
    code;
    constructor(code) {
        super(code);
        this.name = "RegistryDurabilityEvidenceError";
        this.code = code;
    }
}
const DIGEST = { test: (v) => evalSliceK3(registryTokenValidators, "isSha256DigestK3", v, 71) === 1 };
const COMMIT = { test: (v) => evalSliceK3(registryTokenValidators, "isHex40K3", v, 40) === 1 };
const FILESYSTEM = { test: (v) => evalSliceK3(registryDurabilityAdmissionPolicy, "isFilesystemTokenK3", v, 32) === 1 };
const BOUNDARY_ID = { test: (v) => evalSliceK3(registryTokenValidators, "isBoundaryIdK3", v, 64) === 1 };
const MAX_BOUNDARIES = 64;
const EVIDENCE_KEYS = Object.freeze([
    "architecture",
    "authenticated",
    "authorityReleased",
    "boundaryIds",
    "checks",
    "evidenceClass",
    "evidenceId",
    "filesystem",
    "implementationDigest",
    "operatingSystem",
    "platform",
    "productionAuthorizing",
    "repositoryCommit",
    "schema",
    "storageProfileDigest",
    "verdict",
]);
const CHECK_KEYS = Object.freeze([
    "controlledPowerLoss",
    "controlledReboot",
    "functionalPortability",
    "nativeLive",
    "processTermination",
    "productionAdmission",
]);
const POLICY_KEYS = Object.freeze([
    "expectedArchitecture",
    "expectedOperatingSystem",
    "expectedPlatform",
    "expectedRepositoryCommit",
    "requiredBoundaryIds",
]);
function freezeCheckKeys(...keys) {
    return Object.freeze(keys);
}
const CLASS_CHECKS = Object.freeze({
    FUNCTIONAL_PORTABILITY: freezeCheckKeys("functionalPortability"),
    NATIVE_LIVE: freezeCheckKeys("functionalPortability", "nativeLive"),
    PROCESS_TERMINATION: freezeCheckKeys("functionalPortability", "nativeLive", "processTermination"),
    CONTROLLED_REBOOT: freezeCheckKeys("functionalPortability", "nativeLive", "processTermination", "controlledReboot"),
    CONTROLLED_POWER_LOSS: freezeCheckKeys("functionalPortability", "nativeLive", "processTermination", "controlledReboot", "controlledPowerLoss"),
    PRODUCTION_ADMISSION: CHECK_KEYS,
});
const OPERATING_SYSTEM_PLATFORM = Object.freeze({
    "windows-10": "windows",
    "windows-11": "windows",
    "windows-server-2022": "windows",
    ubuntu: "linux",
    debian: "linux",
    fedora: "linux",
    linuxmint: "linux",
    macos: "macos",
});
const PLATFORM_FILESYSTEMS = Object.freeze({
    windows: Object.freeze(["ntfs", "refs"]),
    linux: Object.freeze(["btrfs", "ext4", "xfs"]),
    macos: Object.freeze(["apfs"]),
});
const verifiedEvidence = new WeakSet();
function refuse(code) {
    throw new RegistryDurabilityEvidenceError(code);
}
function hasPlainDataShape(value, expectedKeys) {
    if (k3if(Object.getPrototypeOf(value) !== Object.prototype))
        return false;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    if (k3if(Object.keys(descriptors).sort().join(",") !== expectedKeys.join(","))) {
        return false;
    }
    return Object.values(descriptors).every((descriptor) => "value" in descriptor
        && descriptor.get === undefined
        && descriptor.set === undefined);
}
function canonicalBoundaries(value) {
    if (k3if(!Array.isArray(value)
        || value.length > MAX_BOUNDARIES
        || Object.getPrototypeOf(value) !== Array.prototype)) {
        return false;
    }
    let prior = "";
    for (const boundaryId of value) {
        if (k3if(typeof boundaryId !== "string"
            || !BOUNDARY_ID.test(boundaryId)
            || boundaryId <= prior)) {
            return false;
        }
        prior = boundaryId;
    }
    return true;
}
function isEvidenceClass(value) {
    return typeof value === "string"
        && Object.prototype.hasOwnProperty.call(CLASS_CHECKS, value);
}
function evidenceShapeIsValid(value) {
    if (k3if(typeof value !== "object"
        || value === null
        || !hasPlainDataShape(value, EVIDENCE_KEYS))) {
        return false;
    }
    const record = value;
    if (k3if(record.schema !== REGISTRY_DURABILITY_EVIDENCE_SCHEMA
        || !isEvidenceClass(record.evidenceClass)
        || !DIGEST.test(record.evidenceId)
        || !COMMIT.test(record.repositoryCommit)
        || !(record.platform in PLATFORM_FILESYSTEMS)
        || (record.architecture !== "x86_64" && record.architecture !== "aarch64")
        || !(record.operatingSystem in OPERATING_SYSTEM_PLATFORM)
        || OPERATING_SYSTEM_PLATFORM[record.operatingSystem] !== record.platform
        || !FILESYSTEM.test(record.filesystem)
        || !PLATFORM_FILESYSTEMS[record.platform].includes(record.filesystem)
        || !DIGEST.test(record.storageProfileDigest)
        || !DIGEST.test(record.implementationDigest)
        || !canonicalBoundaries(record.boundaryIds)
        || record.authenticated !== false
        || record.authorityReleased !== false
        || record.productionAuthorizing !== false
        || record.verdict !== 0)) {
        return false;
    }
    return typeof record.checks === "object"
        && record.checks !== null
        && hasPlainDataShape(record.checks, CHECK_KEYS)
        && Object.values(record.checks).every((status) => status === "PASS" || status === "UNVERIFIED");
}
function policyShapeIsValid(value) {
    if (k3if(typeof value !== "object"
        || value === null
        || !hasPlainDataShape(value, POLICY_KEYS))) {
        return false;
    }
    const policy = value;
    return COMMIT.test(policy.expectedRepositoryCommit)
        && policy.expectedPlatform in PLATFORM_FILESYSTEMS
        && (policy.expectedArchitecture === "x86_64"
            || policy.expectedArchitecture === "aarch64")
        && policy.expectedOperatingSystem in OPERATING_SYSTEM_PLATFORM
        && OPERATING_SYSTEM_PLATFORM[policy.expectedOperatingSystem]
            === policy.expectedPlatform
        && canonicalBoundaries(policy.requiredBoundaryIds);
}
function checkClaimCeiling(record) {
    const admitted = CLASS_CHECKS[record.evidenceClass];
    for (const key of CHECK_KEYS) {
        const status = record.checks[key];
        if (k3if(!admitted.includes(key) && status === "PASS")) {
            refuse("REGISTRY_DURABILITY_EVIDENCE_CLASS_ESCALATION_REFUSED");
        }
        if (k3if(admitted.includes(key) && status !== "PASS")) {
            refuse("REGISTRY_DURABILITY_EVIDENCE_MALFORMED_REFUSED");
        }
    }
}
function boundariesEqual(left, right) {
    return left.length === right.length
        && left.every((value, index) => value === right[index]);
}
export function verifyRegistryDurabilityEvidence(evidenceValue, policyValue) {
    try {
        if (k3if(!evidenceShapeIsValid(evidenceValue))) {
            refuse("REGISTRY_DURABILITY_EVIDENCE_MALFORMED_REFUSED");
        }
        if (k3if(!policyShapeIsValid(policyValue))) {
            refuse("REGISTRY_DURABILITY_EVIDENCE_POLICY_MALFORMED_REFUSED");
        }
        checkClaimCeiling(evidenceValue);
        if (k3if(evidenceValue.repositoryCommit !== policyValue.expectedRepositoryCommit
            || evidenceValue.platform !== policyValue.expectedPlatform
            || evidenceValue.architecture !== policyValue.expectedArchitecture
            || evidenceValue.operatingSystem !== policyValue.expectedOperatingSystem
            || !boundariesEqual(evidenceValue.boundaryIds, policyValue.requiredBoundaryIds))) {
            refuse("REGISTRY_DURABILITY_EVIDENCE_POLICY_MISMATCH_REFUSED");
        }
        const ownedChecks = Object.freeze({ ...evidenceValue.checks });
        const ownedBoundaries = Object.freeze([...evidenceValue.boundaryIds]);
        const verified = Object.freeze({
            ...evidenceValue,
            boundaryIds: ownedBoundaries,
            checks: ownedChecks,
        });
        verifiedEvidence.add(verified);
        return verified;
    }
    catch (error) {
        if (k3if(error instanceof RegistryDurabilityEvidenceError))
            throw error;
        refuse("REGISTRY_DURABILITY_EVIDENCE_MALFORMED_REFUSED");
    }
}
export function isVerifiedRegistryDurabilityEvidence(value) {
    return typeof value === "object"
        && value !== null
        && verifiedEvidence.has(value);
}
