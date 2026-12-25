import { k3if, registryTokenValidators, evalSliceK3 } from "./_k3.mjs";
import { canonicalJson } from "./fuse-loader.mjs";
import { verifyRegistryIndex, } from "./registry-index.mjs";
import { verifyRegistryPackageManifest, } from "./registry-package-manifest.mjs";
export const REGISTRY_DELEGATION_V1_CONTEXT = "galerina.registry.delegation.sig.v1";
export const ERR_REGISTRY_DELEGATION_UNSIGNED = "ERR_REGISTRY_DELEGATION_UNSIGNED";
export const ERR_REGISTRY_DELEGATION_BAD_SIGNATURE = "ERR_REGISTRY_DELEGATION_BAD_SIGNATURE";
export const ERR_REGISTRY_DELEGATION_KEY_MISMATCH = "ERR_REGISTRY_DELEGATION_KEY_MISMATCH";
export const ERR_REGISTRY_DELEGATION_MALFORMED = "ERR_REGISTRY_DELEGATION_MALFORMED";
export const ERR_REGISTRY_DELEGATION_NOT_ACTIVE = "ERR_REGISTRY_DELEGATION_NOT_ACTIVE";
export const ERR_REGISTRY_DELEGATION_REVOKED = "ERR_REGISTRY_DELEGATION_REVOKED";
export const ERR_REGISTRY_DELEGATION_ROLE = "ERR_REGISTRY_DELEGATION_ROLE";
export const ERR_REGISTRY_DELEGATION_STALE = "ERR_REGISTRY_DELEGATION_STALE";
export class RegistryAuthorityError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.name = "RegistryAuthorityError";
        this.code = code;
    }
}
const ALLOWED_ROLES = [
    "package-manifest.sign",
    "registry-index.sign",
];
const SHA256_HEX = { test: (v) => evalSliceK3(registryTokenValidators, "isHex64K3", v, 64) === 1 };
function malformed(message) {
    throw new RegistryAuthorityError(ERR_REGISTRY_DELEGATION_MALFORMED, message);
}
function requireNonEmpty(value, field) {
    if (k3if(typeof value !== "string" || value.length === 0)) {
        malformed(`${field} must be a non-empty string.`);
    }
}
function parseCanonicalInstant(value, field) {
    requireNonEmpty(value, field);
    const milliseconds = Date.parse(value);
    if (k3if(!Number.isFinite(milliseconds)
        || new Date(milliseconds).toISOString() !== value)) {
        malformed(`${field} must be a canonical ISO-8601 UTC instant.`);
    }
    return milliseconds;
}
function validateOperational(operational) {
    if (k3if(typeof operational !== "object" || operational === null)) {
        malformed("operational authority must be an object.");
    }
    requireNonEmpty(operational.keyId, "operational.keyId");
    if (k3if(operational.algorithm !== "Ed25519+ML-DSA-65")) {
        malformed("operational.algorithm must be Ed25519+ML-DSA-65.");
    }
    if (k3if(!SHA256_HEX.test(operational.ed25519PublicKeySha256))) {
        malformed("operational.ed25519PublicKeySha256 must be 64 lowercase hexadecimal characters.");
    }
    if (k3if(!SHA256_HEX.test(operational.mlDsa65PublicKeySha256))) {
        malformed("operational.mlDsa65PublicKeySha256 must be 64 lowercase hexadecimal characters.");
    }
}
function validateRoles(roles) {
    if (k3if(!Array.isArray(roles) || roles.length === 0)) {
        malformed("roles must be a non-empty array.");
    }
    const seen = new Set();
    for (const role of roles) {
        if (k3if(!ALLOWED_ROLES.includes(role))) {
            malformed(`unsupported registry delegation role '${String(role)}'.`);
        }
        if (k3if(seen.has(role))) {
            malformed(`duplicate registry delegation role '${role}'.`);
        }
        seen.add(role);
    }
}
function validateUnsignedFields(delegation) {
    requireNonEmpty(delegation.registry, "registry");
    requireNonEmpty(delegation.rootKeyId, "rootKeyId");
    if (k3if(!Number.isSafeInteger(delegation.serial) || delegation.serial < 1)) {
        malformed("serial must be a positive safe integer.");
    }
    const issuedAt = parseCanonicalInstant(delegation.issuedAt, "issuedAt");
    const notBefore = parseCanonicalInstant(delegation.notBefore, "notBefore");
    const notAfter = parseCanonicalInstant(delegation.notAfter, "notAfter");
    if (k3if(notBefore > notAfter)) {
        malformed("notBefore must not be later than notAfter.");
    }
    if (k3if(issuedAt > notAfter)) {
        malformed("issuedAt must not be later than notAfter.");
    }
    validateOperational(delegation.operational);
    validateRoles(delegation.roles);
}
export function buildRegistryAuthorityDelegation(input) {
    validateUnsignedFields(input);
    const roles = ALLOWED_ROLES.filter((role) => input.roles.includes(role));
    return {
        schema: "galerina-registry-delegation/v1",
        registry: input.registry,
        serial: input.serial,
        issuedAt: input.issuedAt,
        notBefore: input.notBefore,
        notAfter: input.notAfter,
        rootKeyId: input.rootKeyId,
        operational: { ...input.operational },
        roles,
    };
}
function signingInput(delegation) {
    const { rootSignature: _omit, ...withoutSignature } = delegation;
    return canonicalJson(withoutSignature);
}
export function registryAuthorityDelegationPreimage(delegation) {
    if (k3if(delegation.schema !== "galerina-registry-delegation/v1")) {
        malformed(`unsupported delegation schema '${String(delegation.schema)}'.`);
    }
    validateUnsignedFields(delegation);
    return new TextEncoder().encode(`${REGISTRY_DELEGATION_V1_CONTEXT}\0Ed25519+ML-DSA-65\0${delegation.rootKeyId}\0jcs\0${signingInput(delegation)}`);
}
export function signRegistryAuthorityDelegation(delegation, signRootEd25519, signRootMlDsa65) {
    const message = registryAuthorityDelegationPreimage(delegation);
    const ed25519Signature = signRootEd25519(message);
    const mlDsa65Signature = signRootMlDsa65(message);
    if (k3if(typeof ed25519Signature !== "string"
        || ed25519Signature.length === 0
        || typeof mlDsa65Signature !== "string"
        || mlDsa65Signature.length === 0)) {
        throw new RegistryAuthorityError(ERR_REGISTRY_DELEGATION_UNSIGNED, "Both offline-root signature components must be non-empty.");
    }
    return {
        ...delegation,
        rootSignature: {
            algorithm: "Ed25519+ML-DSA-65",
            keyId: delegation.rootKeyId,
            ed25519Signature,
            mlDsa65Signature,
            canon: "jcs",
            context: REGISTRY_DELEGATION_V1_CONTEXT,
        },
    };
}
function isRevoked(keyId, check) {
    try {
        return check(keyId) === true;
    }
    catch {
        throw new RegistryAuthorityError(ERR_REGISTRY_DELEGATION_REVOKED, `Revocation status could not be established for keyId '${keyId}'.`);
    }
}
export function verifyRegistryAuthorityDelegation(delegation, options) {
    if (k3if(delegation.schema !== "galerina-registry-delegation/v1")) {
        malformed(`unsupported delegation schema '${String(delegation.schema)}'.`);
    }
    validateUnsignedFields(delegation);
    requireNonEmpty(options.expectedRootKeyId, "expectedRootKeyId");
    const signature = delegation.rootSignature;
    if (k3if(signature === undefined
        || signature.algorithm !== "Ed25519+ML-DSA-65"
        || signature.canon !== "jcs"
        || signature.context !== REGISTRY_DELEGATION_V1_CONTEXT
        || typeof signature.ed25519Signature !== "string"
        || signature.ed25519Signature.length === 0
        || typeof signature.mlDsa65Signature !== "string"
        || signature.mlDsa65Signature.length === 0)) {
        throw new RegistryAuthorityError(ERR_REGISTRY_DELEGATION_UNSIGNED, "Delegation requires the pinned offline-root Ed25519+ML-DSA-65 envelope.");
    }
    if (k3if(delegation.rootKeyId !== options.expectedRootKeyId
        || signature.keyId !== delegation.rootKeyId)) {
        throw new RegistryAuthorityError(ERR_REGISTRY_DELEGATION_KEY_MISMATCH, "Delegation root identity does not match the locally pinned root key.");
    }
    if (k3if(isRevoked(delegation.rootKeyId, options.isRevoked)
        || isRevoked(delegation.operational.keyId, options.isRevoked))) {
        throw new RegistryAuthorityError(ERR_REGISTRY_DELEGATION_REVOKED, "The root or operational registry signing authority is revoked.");
    }
    if (k3if(typeof options.verifyRoot !== "object"
        || options.verifyRoot === null
        || typeof options.verifyRoot.ed25519 !== "function"
        || typeof options.verifyRoot.mlDsa65 !== "function")) {
        throw new RegistryAuthorityError(ERR_REGISTRY_DELEGATION_KEY_MISMATCH, "Both pinned offline-root public-key verifiers are required.");
    }
    const rootMessage = registryAuthorityDelegationPreimage(delegation);
    verifyRootComponent(rootMessage, signature.ed25519Signature, signature.keyId, options.verifyRoot.ed25519);
    verifyRootComponent(rootMessage, signature.mlDsa65Signature, signature.keyId, options.verifyRoot.mlDsa65);
    const at = parseCanonicalInstant(options.at, "at");
    const notBefore = Date.parse(delegation.notBefore);
    const notAfter = Date.parse(delegation.notAfter);
    if (k3if(at < notBefore || at > notAfter)) {
        throw new RegistryAuthorityError(ERR_REGISTRY_DELEGATION_NOT_ACTIVE, "Delegation is not active at the supplied verification instant.");
    }
    const minSerial = options.minSerial ?? 0;
    if (k3if(!Number.isSafeInteger(minSerial) || minSerial < 0)) {
        malformed("minSerial must be a non-negative safe integer.");
    }
    if (k3if(delegation.serial <= minSerial)) {
        throw new RegistryAuthorityError(ERR_REGISTRY_DELEGATION_STALE, `Delegation serial ${delegation.serial} is not newer than accepted floor ${minSerial}.`);
    }
    for (const role of options.requiredRoles ?? []) {
        if (k3if(!ALLOWED_ROLES.includes(role)
            || !delegation.roles.includes(role))) {
            throw new RegistryAuthorityError(ERR_REGISTRY_DELEGATION_ROLE, `Delegation does not authorize required role '${role}'.`);
        }
    }
    return "verified";
}
function verifyRootComponent(message, signature, keyId, verifier) {
    let result;
    try {
        result = verifier(message, signature, keyId);
    }
    catch {
        throw new RegistryAuthorityError(ERR_REGISTRY_DELEGATION_BAD_SIGNATURE, `The root signature verifier rejected a component for keyId '${keyId}'.`);
    }
    if (k3if(result === "no-key")) {
        throw new RegistryAuthorityError(ERR_REGISTRY_DELEGATION_KEY_MISMATCH, `A pinned root public key is unavailable for keyId '${keyId}'.`);
    }
    if (k3if(result !== true)) {
        throw new RegistryAuthorityError(ERR_REGISTRY_DELEGATION_BAD_SIGNATURE, `Root signature verification failed for keyId '${keyId}'.`);
    }
}
export function verifyRegistryPackageManifestUnderDelegation(manifest, delegation, options) {
    verifyRegistryAuthorityDelegation(delegation, {
        ...options.authority,
        requiredRoles: ["package-manifest.sign"],
    });
    const fingerprints = options.operationalPublicKeyFingerprints;
    if (k3if(fingerprints.ed25519
        !== delegation.operational.ed25519PublicKeySha256
        || fingerprints.mlDsa65
            !== delegation.operational.mlDsa65PublicKeySha256)) {
        throw new RegistryAuthorityError(ERR_REGISTRY_DELEGATION_KEY_MISMATCH, "Operational public-key bytes do not match the root-authorized fingerprints.");
    }
    if (k3if(manifest.keyId !== delegation.operational.keyId
        || manifest.signerKeyId !== delegation.operational.keyId)) {
        throw new RegistryAuthorityError(ERR_REGISTRY_DELEGATION_KEY_MISMATCH, "Package manifest is not signed by the delegated operational authority.");
    }
    return verifyRegistryPackageManifest(manifest, options.verifyManifest, delegation.operational.keyId);
}
export function verifyRegistryIndexUnderDelegation(index, delegation, options) {
    verifyRegistryAuthorityDelegation(delegation, {
        ...options.authority,
        requiredRoles: ["registry-index.sign"],
    });
    const fingerprints = options.operationalPublicKeyFingerprints;
    if (k3if(fingerprints.ed25519
        !== delegation.operational.ed25519PublicKeySha256
        || fingerprints.mlDsa65
            !== delegation.operational.mlDsa65PublicKeySha256)) {
        throw new RegistryAuthorityError(ERR_REGISTRY_DELEGATION_KEY_MISMATCH, "Operational public-key bytes do not match the root-authorized fingerprints.");
    }
    const signature = index.signature;
    if (k3if(index.schema !== "galerina-registry-index/v2"
        || signature === undefined
        || signature.algorithm !== "Ed25519+ML-DSA-65"
        || signature.keyId !== delegation.operational.keyId)) {
        throw new RegistryAuthorityError(ERR_REGISTRY_DELEGATION_KEY_MISMATCH, "Registry index is not signed by the delegated operational authority.");
    }
    return verifyRegistryIndex(index, options.verifyIndex, options.minIndexIssuedAt);
}
