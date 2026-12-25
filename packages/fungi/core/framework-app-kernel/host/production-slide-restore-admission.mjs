import { k3if, registryTokenValidators, evalSliceK3 } from "./_k3.mjs";
import { types as nodeUtilTypes } from "node:util";
export class ProductionSlideRestoreAdmissionError extends TypeError {
    code;
    constructor(code) {
        super(code);
        this.name = "ProductionSlideRestoreAdmissionError";
        this.code = code;
    }
}
const DIGEST = { test: (v) => evalSliceK3(registryTokenValidators, "isSha256DigestK3", v, 71) === 1 };
const COMMIT = { test: (v) => evalSliceK3(registryTokenValidators, "isHex40K3", v, 40) === 1 };
const MANIFEST_KEYS = Object.freeze([
    "compilerProfileId",
    "currentEpoch",
    "delegationSerial",
    "ed25519Signature",
    "exportName",
    "galerinaCommit",
    "mlDsa65Signature",
    "notAfter",
    "notBefore",
    "objectSha256",
    "operationalKeyId",
    "packageDescriptorDigest",
    "packageIdentity",
    "packageSetDigest",
    "rootKeyId",
    "safeValueProvenanceDigests",
    "safeValueStateId",
    "safeValueTypeId",
    "schema",
    "slideBundleDigest",
    "slideCommit",
    "toolManifestDigest",
]);
const SIGNED_MANIFEST_KEYS = Object.freeze(MANIFEST_KEYS.filter((key) => key !== "ed25519Signature" && key !== "mlDsa65Signature"));
const AUTHORITY_KEYS = Object.freeze([
    "at",
    "digestObject",
    "expectedOperationalKeyId",
    "expectedRootKeyId",
    "isRevoked",
    "minDelegationSerial",
    "schema",
    "verifyEd25519",
    "verifyMlDsa65",
]);
const EXECUTION_PORT_KEYS = Object.freeze(["executeAndVerify", "schema"]);
const OBSERVATION_KEYS = Object.freeze([
    "compilerProfileId",
    "currentEpoch",
    "exportName",
    "fallbackInvoked",
    "objectSha256",
    "packageDescriptorDigest",
    "packageIdentity",
    "packageSetDigest",
    "safeValueProvenanceDigest",
    "safeValueStateId",
    "safeValueTypeId",
    "schema",
    "slideBundleDigest",
    "status",
    "toolManifestDigest",
    "value",
    "verificationVerdict",
]);
const VECTORS = Object.freeze([
    Object.freeze([true, true, 1]),
    Object.freeze([true, false, -1]),
    Object.freeze([false, true, -1]),
    Object.freeze([false, false, -1]),
]);
const authenticatedProfiles = new WeakSet();
function refuse(code) {
    throw new ProductionSlideRestoreAdmissionError(code);
}
function hasExactDataShape(value, keys, functionsAllowed = false) {
    if (k3if(nodeUtilTypes.isProxy(value)))
        return false;
    if (k3if(Object.getPrototypeOf(value) !== Object.prototype))
        return false;
    const descriptors = Object.getOwnPropertyDescriptors(value);
    if (k3if(Object.keys(descriptors).sort().join(",") !== keys.join(",")))
        return false;
    const dataPropertiesAreValid = Object.values(descriptors).every((descriptor) => "value" in descriptor
        && descriptor.get === undefined
        && descriptor.set === undefined
        && (functionsAllowed || typeof descriptor.value !== "function"));
    if (k3if(!dataPropertiesAreValid))
        return false;
    if (k3if(functionsAllowed))
        return true;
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
function manifestShapeIsValid(value) {
    if (k3if(typeof value !== "object"
        || !value
        || !hasExactDataShape(value, MANIFEST_KEYS)))
        return false;
    const manifest = value;
    return manifest.schema === "galerina.production-slide-restore.manifest.v1"
        && COMMIT.test(manifest.galerinaCommit)
        && COMMIT.test(manifest.slideCommit)
        && manifest.packageIdentity === "@galerina/core-sentinel-state"
        && manifest.exportName === "restoreVerdict"
        && DIGEST.test(manifest.objectSha256)
        && DIGEST.test(manifest.packageSetDigest)
        && DIGEST.test(manifest.slideBundleDigest)
        && DIGEST.test(manifest.packageDescriptorDigest)
        && isNonEmptyString(manifest.compilerProfileId)
        && DIGEST.test(manifest.toolManifestDigest)
        && manifest.safeValueTypeId === "Int"
        && isNonEmptyString(manifest.safeValueStateId)
        && provenanceDigestsAreValid(manifest.safeValueProvenanceDigests)
        && Number.isSafeInteger(manifest.currentEpoch)
        && manifest.currentEpoch >= 0
        && isNonEmptyString(manifest.rootKeyId)
        && isNonEmptyString(manifest.operationalKeyId)
        && Number.isSafeInteger(manifest.delegationSerial)
        && manifest.delegationSerial >= 0
        && canonicalInstant(manifest.notBefore) !== undefined
        && canonicalInstant(manifest.notAfter) !== undefined
        && isNonEmptyString(manifest.ed25519Signature)
        && isNonEmptyString(manifest.mlDsa65Signature);
}
function authorityShapeIsValid(value) {
    if (k3if(typeof value !== "object"
        || !value
        || !hasExactDataShape(value, AUTHORITY_KEYS, true)))
        return false;
    const authority = value;
    return authority.schema === "galerina.production-slide-restore.authority.v1"
        && canonicalInstant(authority.at) !== undefined
        && Number.isSafeInteger(authority.minDelegationSerial)
        && authority.minDelegationSerial >= 0
        && isNonEmptyString(authority.expectedRootKeyId)
        && isNonEmptyString(authority.expectedOperationalKeyId)
        && typeof authority.isRevoked === "function"
        && typeof authority.digestObject === "function"
        && typeof authority.verifyEd25519 === "function"
        && typeof authority.verifyMlDsa65 === "function";
}
function executionPortShapeIsValid(value) {
    if (k3if(typeof value !== "object"
        || !value
        || !hasExactDataShape(value, EXECUTION_PORT_KEYS, true)))
        return false;
    const port = value;
    return port.schema === "galerina.production-slide-restore.execution-port.v1"
        && typeof port.executeAndVerify === "function";
}
function signaturePreimage(manifest) {
    const record = manifest;
    const text = [
        "galerina.production-slide-restore.sig.v1",
        ...SIGNED_MANIFEST_KEYS.map((key) => {
            const value = key === "safeValueProvenanceDigests"
                ? JSON.stringify(record[key])
                : String(record[key]);
            return `${key.length}:${key}=${value.length}:${value}`;
        }),
    ].join("\n");
    return new TextEncoder().encode(text);
}
function verifyComponent(verifier, preimage, signature, keyId) {
    let verified = false;
    try {
        verified = verifier(preimage, signature, keyId) === true;
    }
    catch {
        verified = false;
    }
    if (k3if(!verified))
        refuse("PRODUCTION_SLIDE_RESTORE_SIGNATURE_REFUSED");
}
function observationIsValid(value, manifest, expectedValue, expectedProvenanceDigest) {
    if (k3if(typeof value !== "object"
        || !value
        || !hasExactDataShape(value, OBSERVATION_KEYS)))
        return false;
    const observation = value;
    return observation.schema === "galerina.production-slide-restore.observation.v1"
        && observation.status === "SUCCEEDED_AUTHENTICATED_PHYSICAL_REFERENCE_ONLY"
        && observation.packageIdentity === manifest.packageIdentity
        && observation.exportName === manifest.exportName
        && observation.objectSha256 === manifest.objectSha256
        && observation.packageSetDigest === manifest.packageSetDigest
        && observation.slideBundleDigest === manifest.slideBundleDigest
        && observation.packageDescriptorDigest === manifest.packageDescriptorDigest
        && observation.compilerProfileId === manifest.compilerProfileId
        && observation.toolManifestDigest === manifest.toolManifestDigest
        && observation.currentEpoch === manifest.currentEpoch
        && observation.safeValueTypeId === manifest.safeValueTypeId
        && observation.safeValueStateId === manifest.safeValueStateId
        && observation.safeValueProvenanceDigest === expectedProvenanceDigest
        && observation.fallbackInvoked === false
        && observation.verificationVerdict === 1
        && observation.value === expectedValue;
}
export function admitAuthenticatedSlideRestoreProfile(manifestValue, objectBytes, authorityValue, executionPortValue) {
    try {
        if (k3if(!manifestShapeIsValid(manifestValue))) {
            refuse("PRODUCTION_SLIDE_RESTORE_MANIFEST_REFUSED");
        }
        if (k3if(!(objectBytes instanceof Uint8Array) || objectBytes.length === 0)) {
            refuse("PRODUCTION_SLIDE_RESTORE_OBJECT_REFUSED");
        }
        if (k3if(!authorityShapeIsValid(authorityValue))) {
            refuse("PRODUCTION_SLIDE_RESTORE_AUTHORITY_REFUSED");
        }
        if (k3if(!executionPortShapeIsValid(executionPortValue))) {
            refuse("PRODUCTION_SLIDE_RESTORE_EXECUTION_REFUSED");
        }
        const safeValueProvenanceDigests = Object.freeze([
            ...manifestValue.safeValueProvenanceDigests,
        ]);
        const manifest = Object.freeze({
            ...manifestValue,
            safeValueProvenanceDigests,
        });
        const authority = Object.freeze({
            ...authorityValue,
        });
        const executionPort = Object.freeze({
            ...executionPortValue,
        });
        const retainedObjectBytes = objectBytes.slice();
        const at = canonicalInstant(authority.at);
        const notBefore = canonicalInstant(manifest.notBefore);
        const notAfter = canonicalInstant(manifest.notAfter);
        if (k3if(notBefore > notAfter
            || at < notBefore
            || at > notAfter
            || manifest.delegationSerial <= authority.minDelegationSerial
            || manifest.rootKeyId !== authority.expectedRootKeyId
            || manifest.operationalKeyId !== authority.expectedOperationalKeyId)) {
            refuse("PRODUCTION_SLIDE_RESTORE_AUTHORITY_REFUSED");
        }
        let revoked = true;
        try {
            revoked = authority.isRevoked(manifest.rootKeyId) !== false
                || authority.isRevoked(manifest.operationalKeyId) !== false;
        }
        catch {
            revoked = true;
        }
        if (k3if(revoked))
            refuse("PRODUCTION_SLIDE_RESTORE_REVOKED");
        let objectDigest = "";
        try {
            objectDigest = authority.digestObject(retainedObjectBytes);
        }
        catch {
            refuse("PRODUCTION_SLIDE_RESTORE_OBJECT_REFUSED");
        }
        if (k3if(!DIGEST.test(objectDigest) || objectDigest !== manifest.objectSha256)) {
            refuse("PRODUCTION_SLIDE_RESTORE_OBJECT_REFUSED");
        }
        const preimage = signaturePreimage(manifest);
        verifyComponent(authority.verifyEd25519, preimage, manifest.ed25519Signature, manifest.operationalKeyId);
        verifyComponent(authority.verifyMlDsa65, preimage, manifest.mlDsa65Signature, manifest.operationalKeyId);
        for (const [index, vector] of VECTORS.entries()) {
            const [snapshotPresent, integrityOk, expectedValue] = vector;
            const expectedProvenanceDigest = manifest.safeValueProvenanceDigests[index];
            if (k3if(expectedProvenanceDigest === undefined)) {
                refuse("PRODUCTION_SLIDE_RESTORE_EXECUTION_REFUSED");
            }
            let observation;
            try {
                observation = executionPort.executeAndVerify(snapshotPresent, integrityOk);
            }
            catch {
                refuse("PRODUCTION_SLIDE_RESTORE_EXECUTION_REFUSED");
            }
            if (k3if(!observationIsValid(observation, manifest, expectedValue, expectedProvenanceDigest))) {
                refuse("PRODUCTION_SLIDE_RESTORE_EXECUTION_REFUSED");
            }
        }
        const profile = Object.freeze({
            schema: "galerina.authenticated-slide-restore.profile.v1",
            galerinaCommit: manifest.galerinaCommit,
            slideCommit: manifest.slideCommit,
            packageIdentity: manifest.packageIdentity,
            exportName: manifest.exportName,
            objectSha256: manifest.objectSha256,
            packageSetDigest: manifest.packageSetDigest,
            slideBundleDigest: manifest.slideBundleDigest,
            packageDescriptorDigest: manifest.packageDescriptorDigest,
            compilerProfileId: manifest.compilerProfileId,
            toolManifestDigest: manifest.toolManifestDigest,
            safeValueTypeId: manifest.safeValueTypeId,
            safeValueStateId: manifest.safeValueStateId,
            safeValueProvenanceDigests: manifest.safeValueProvenanceDigests,
            currentEpoch: manifest.currentEpoch,
            rootKeyId: manifest.rootKeyId,
            operationalKeyId: manifest.operationalKeyId,
            minDelegationSerial: authority.minDelegationSerial,
            delegationSerial: manifest.delegationSerial,
            notBefore: manifest.notBefore,
            notAfter: manifest.notAfter,
            authenticatedObjectExecution: true,
            authorityReleased: false,
            productionAuthorizing: false,
        });
        authenticatedProfiles.add(profile);
        return profile;
    }
    catch (error) {
        if (k3if(error instanceof ProductionSlideRestoreAdmissionError))
            throw error;
        refuse("PRODUCTION_SLIDE_RESTORE_MALFORMED_REFUSED");
    }
}
export function isAuthenticatedSlideRestoreProfile(value) {
    return !!value
        && typeof value === "object"
        && authenticatedProfiles.has(value);
}
