import { k3if, registryTokenValidators, evalSliceK3 } from "./_k3.mjs";
import { canonicalJson } from "./fuse-loader.mjs";
import { verifyRegistryIndex, } from "./registry-index.mjs";
import { verifyRegistryPackageManifest, } from "./registry-package-manifest.mjs";
import { verifyRegistryAuthorityDelegation, } from "./registry-authority.mjs";
export const REGISTRY_ROTATION_POLICY_V1_CONTEXT = "galerina.registry.rotation-policy.sig.v1";
export const REGISTRY_ISSUED_DELEGATION_V1_CONTEXT = "galerina.registry.delegation.issued.sig.v1";
export const REGISTRY_ROTATION_POLICY_SCHEMA = "galerina-registry-rotation-policy/v1";
export const REGISTRY_ISSUED_DELEGATION_SCHEMA = "galerina-registry-delegation/v2";
export const ERR_REGISTRY_ROTATION_MALFORMED = "ERR_REGISTRY_ROTATION_MALFORMED";
export const ERR_REGISTRY_ROTATION_UNSIGNED = "ERR_REGISTRY_ROTATION_UNSIGNED";
export const ERR_REGISTRY_ROTATION_BAD_SIGNATURE = "ERR_REGISTRY_ROTATION_BAD_SIGNATURE";
export const ERR_REGISTRY_ROTATION_KEY_MISMATCH = "ERR_REGISTRY_ROTATION_KEY_MISMATCH";
export const ERR_REGISTRY_ROTATION_NOT_ACTIVE = "ERR_REGISTRY_ROTATION_NOT_ACTIVE";
export const ERR_REGISTRY_ROTATION_REVOKED = "ERR_REGISTRY_ROTATION_REVOKED";
export const ERR_REGISTRY_ROTATION_ROLE = "ERR_REGISTRY_ROTATION_ROLE";
export const ERR_REGISTRY_ROTATION_LIFETIME = "ERR_REGISTRY_ROTATION_LIFETIME";
export const ERR_REGISTRY_ROTATION_SERIAL = "ERR_REGISTRY_ROTATION_SERIAL";
export const ERR_REGISTRY_ROTATION_STALE = "ERR_REGISTRY_ROTATION_STALE";
export const ERR_REGISTRY_ROTATION_GAP = "ERR_REGISTRY_ROTATION_GAP";
export const ERR_REGISTRY_ROTATION_OVERLAP = "ERR_REGISTRY_ROTATION_OVERLAP";
export const ERR_REGISTRY_ROTATION_ORDER = "ERR_REGISTRY_ROTATION_ORDER";
export const ERR_REGISTRY_ROTATION_KEY_NOT_ALLOWED = "ERR_REGISTRY_ROTATION_KEY_NOT_ALLOWED";
export const ERR_REGISTRY_ROTATION_ALGORITHM = "ERR_REGISTRY_ROTATION_ALGORITHM";
export const ERR_REGISTRY_ROTATION_ANCHOR = "ERR_REGISTRY_ROTATION_ANCHOR";
export const ERR_REGISTRY_ROTATION_POLICY_STALE = "ERR_REGISTRY_ROTATION_POLICY_STALE";
export const ERR_REGISTRY_ROTATION_POLICY_WINDOW = "ERR_REGISTRY_ROTATION_POLICY_WINDOW";
export const ERR_REGISTRY_ROTATION_BACKDATED = "ERR_REGISTRY_ROTATION_BACKDATED";
export const ERR_REGISTRY_ROTATION_CHAIN = "ERR_REGISTRY_ROTATION_CHAIN";
export const REGISTRY_ROTATION_HARD_MAX_DELEGATION_LIFETIME_SECONDS = 90 * 24 * 60 * 60;
export const REGISTRY_ROTATION_HARD_MAX_POLICY_LIFETIME_SECONDS = 730 * 24 * 60 * 60;
export const REGISTRY_ROTATION_MAX_CHAIN_LENGTH = 1024;
export const REGISTRY_ROTATION_ALGORITHM_SUITE = "hybrid-ed25519-mldsa65";
const DELEGATION_ALGORITHM = "Ed25519+ML-DSA-65";
const KEY_ID = { test: (v) => evalSliceK3(registryTokenValidators, "isHex16K3", v, 16) === 1 };
const SHA256_HEX = { test: (v) => evalSliceK3(registryTokenValidators, "isHex64K3", v, 64) === 1 };
const ALLOWED_ROLES = [
    "package-manifest.sign",
    "registry-index.sign",
];
export class RegistryRotationError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.name = "RegistryRotationError";
        this.code = code;
    }
}
export function rotationLifetimeVerdict(lifetimeMs, maxLifetimeMs) {
    if (k3if(lifetimeMs < 0))
        return ERR_REGISTRY_ROTATION_MALFORMED;
    if (k3if(lifetimeMs > maxLifetimeMs))
        return ERR_REGISTRY_ROTATION_LIFETIME;
    return "ok";
}
export function rotationOverlapVerdict(overlapMs, minOverlapMs, startsBeforePredecessor) {
    if (k3if(startsBeforePredecessor))
        return ERR_REGISTRY_ROTATION_ORDER;
    if (k3if(overlapMs < 0))
        return ERR_REGISTRY_ROTATION_GAP;
    if (k3if(overlapMs < minOverlapMs))
        return ERR_REGISTRY_ROTATION_OVERLAP;
    return "ok";
}
export function rotationSerialVerdict(serial, predecessorSerial) {
    if (k3if(serial <= predecessorSerial))
        return ERR_REGISTRY_ROTATION_SERIAL;
    return "ok";
}
export function rotationRoleVerdict(roleCount, outsidePolicyCount) {
    if (k3if(roleCount <= 0))
        return ERR_REGISTRY_ROTATION_MALFORMED;
    if (k3if(outsidePolicyCount > 0))
        return ERR_REGISTRY_ROTATION_ROLE;
    return "ok";
}
export function rotationAlgorithmVerdict(suiteAllowed) {
    if (k3if(!suiteAllowed))
        return ERR_REGISTRY_ROTATION_ALGORITHM;
    return "ok";
}
export function rotationKeyVerdict(denied, reserved, pinnedIdKnown, pinnedFingerprintsMatch, generatedAllowed, formatOk) {
    if (k3if(denied))
        return ERR_REGISTRY_ROTATION_KEY_NOT_ALLOWED;
    if (k3if(reserved))
        return ERR_REGISTRY_ROTATION_KEY_NOT_ALLOWED;
    if (k3if(pinnedIdKnown)) {
        if (k3if(!pinnedFingerprintsMatch))
            return ERR_REGISTRY_ROTATION_KEY_MISMATCH;
        return "ok";
    }
    if (k3if(!generatedAllowed))
        return ERR_REGISTRY_ROTATION_KEY_NOT_ALLOWED;
    if (k3if(!formatOk))
        return ERR_REGISTRY_ROTATION_KEY_NOT_ALLOWED;
    return "ok";
}
export function rotationWindowVerdict(startsBeforePolicy, endsAfterPolicy, issuedOutsidePolicy, issuedAfterStart) {
    if (k3if(startsBeforePolicy))
        return ERR_REGISTRY_ROTATION_POLICY_WINDOW;
    if (k3if(endsAfterPolicy))
        return ERR_REGISTRY_ROTATION_POLICY_WINDOW;
    if (k3if(issuedOutsidePolicy))
        return ERR_REGISTRY_ROTATION_POLICY_WINDOW;
    if (k3if(issuedAfterStart))
        return ERR_REGISTRY_ROTATION_BACKDATED;
    return "ok";
}
function malformed(message) {
    throw new RegistryRotationError(ERR_REGISTRY_ROTATION_MALFORMED, message);
}
function fail(code, message) {
    throw new RegistryRotationError(code, message);
}
function requireNonEmpty(value, field) {
    if (k3if(typeof value !== "string" || value.length === 0)) {
        malformed(`${field} must be a non-empty string.`);
    }
}
function requireKeyId(value, field) {
    if (k3if(typeof value !== "string" || !KEY_ID.test(value))) {
        malformed(`${field} must be 16 lowercase hexadecimal characters.`);
    }
}
function requireSha256(value, field) {
    if (k3if(typeof value !== "string" || !SHA256_HEX.test(value))) {
        malformed(`${field} must be 64 lowercase hexadecimal characters.`);
    }
}
function requirePositiveInt(value, field) {
    if (k3if(typeof value !== "number" || !Number.isSafeInteger(value) || value < 1)) {
        malformed(`${field} must be a positive safe integer.`);
    }
}
function parseInstant(value, field) {
    requireNonEmpty(value, field);
    const milliseconds = Date.parse(value);
    if (k3if(!Number.isFinite(milliseconds)
        || new Date(milliseconds).toISOString() !== value)) {
        malformed(`${field} must be a canonical ISO-8601 UTC instant.`);
    }
    return milliseconds;
}
function requireObject(value, field) {
    if (k3if(typeof value !== "object" || value === null || Array.isArray(value))) {
        malformed(`${field} must be an object.`);
    }
    return value;
}
function requireClosedKeys(value, allowed, field) {
    for (const key of Object.keys(value)) {
        if (k3if(!allowed.includes(key)))
            malformed(`${field} has unknown field '${key}'.`);
    }
}
function validateRoles(roles, field) {
    if (k3if(!Array.isArray(roles) || roles.length === 0)) {
        malformed(`${field} must be a non-empty array.`);
    }
    const seen = new Set();
    for (const role of roles) {
        if (k3if(!ALLOWED_ROLES.includes(role))) {
            malformed(`${field} contains unsupported role '${String(role)}'.`);
        }
        if (k3if(seen.has(role)))
            malformed(`${field} contains duplicate role.`);
        seen.add(role);
    }
    return ALLOWED_ROLES.filter((role) => roles.includes(role));
}
function validateFingerprintSet(value, field, extra) {
    const record = requireObject(value, field);
    requireClosedKeys(record, ["keyId", "ed25519PublicKeySha256", "mlDsa65PublicKeySha256", ...extra], field);
    requireKeyId(record["keyId"], `${field}.keyId`);
    requireSha256(record["ed25519PublicKeySha256"], `${field}.ed25519PublicKeySha256`);
    requireSha256(record["mlDsa65PublicKeySha256"], `${field}.mlDsa65PublicKeySha256`);
}
const POLICY_FIELDS = [
    "schema", "registry", "serial", "issuedAt", "notBefore", "notAfter",
    "rootKeyId", "issuer", "allowedRoles", "allowedAlgorithms",
    "maxDelegationLifetimeSeconds", "minOverlapSeconds",
    "pinnedOperationalKeys", "allowGeneratedKeyIds", "deniedOperationalKeyIds",
    "anchor", "firstRotation", "rootSignature",
];
function validatePolicyFields(policy) {
    const record = requireObject(policy, "policy");
    requireClosedKeys(record, POLICY_FIELDS, "policy");
    requireNonEmpty(policy.registry, "registry");
    requireKeyId(policy.rootKeyId, "rootKeyId");
    requirePositiveInt(policy.serial, "serial");
    const issuedAt = parseInstant(policy.issuedAt, "issuedAt");
    const notBefore = parseInstant(policy.notBefore, "notBefore");
    const notAfter = parseInstant(policy.notAfter, "notAfter");
    if (k3if(notBefore >= notAfter))
        malformed("notBefore must be earlier than notAfter.");
    if (k3if(issuedAt > notBefore))
        malformed("issuedAt must not be later than notBefore.");
    if (k3if(notAfter - notBefore
        > REGISTRY_ROTATION_HARD_MAX_POLICY_LIFETIME_SECONDS * 1000)) {
        malformed("policy validity exceeds the hard 730-day ceiling.");
    }
    validateFingerprintSet(policy.issuer, "issuer", ["algorithm"]);
    if (k3if(policy.issuer.algorithm !== DELEGATION_ALGORITHM)) {
        malformed("issuer.algorithm must be Ed25519+ML-DSA-65.");
    }
    validateRoles(policy.allowedRoles, "allowedRoles");
    if (k3if(!Array.isArray(policy.allowedAlgorithms)
        || policy.allowedAlgorithms.length === 0
        || policy.allowedAlgorithms.some((suite) => suite !== REGISTRY_ROTATION_ALGORITHM_SUITE)
        || new Set(policy.allowedAlgorithms).size !== policy.allowedAlgorithms.length)) {
        malformed("allowedAlgorithms must be exactly [hybrid-ed25519-mldsa65].");
    }
    requirePositiveInt(policy.maxDelegationLifetimeSeconds, "maxDelegationLifetimeSeconds");
    if (k3if(policy.maxDelegationLifetimeSeconds
        > REGISTRY_ROTATION_HARD_MAX_DELEGATION_LIFETIME_SECONDS)) {
        malformed("maxDelegationLifetimeSeconds exceeds the hard 90-day ceiling.");
    }
    requirePositiveInt(policy.minOverlapSeconds, "minOverlapSeconds");
    if (k3if(policy.minOverlapSeconds >= policy.maxDelegationLifetimeSeconds)) {
        malformed("minOverlapSeconds must be shorter than the delegation lifetime cap.");
    }
    if (k3if(!Array.isArray(policy.pinnedOperationalKeys))) {
        malformed("pinnedOperationalKeys must be an array.");
    }
    const pinnedIds = new Set();
    for (const pinned of policy.pinnedOperationalKeys) {
        validateFingerprintSet(pinned, "pinnedOperationalKeys[]", []);
        if (k3if(pinnedIds.has(pinned.keyId)))
            malformed("duplicate pinned operational key id.");
        pinnedIds.add(pinned.keyId);
    }
    if (k3if(typeof policy.allowGeneratedKeyIds !== "boolean")) {
        malformed("allowGeneratedKeyIds must be a boolean.");
    }
    if (k3if(policy.pinnedOperationalKeys.length === 0 && !policy.allowGeneratedKeyIds)) {
        malformed("policy allows no operational key at all.");
    }
    if (k3if(!Array.isArray(policy.deniedOperationalKeyIds))) {
        malformed("deniedOperationalKeyIds must be an array.");
    }
    const denied = new Set();
    for (const id of policy.deniedOperationalKeyIds) {
        requireKeyId(id, "deniedOperationalKeyIds[]");
        if (k3if(denied.has(id)))
            malformed("duplicate denied operational key id.");
        denied.add(id);
        if (k3if(pinnedIds.has(id)))
            malformed("a pinned operational key is also denied.");
    }
    if (k3if(policy.issuer.keyId === policy.rootKeyId)) {
        malformed("the issuer key must differ from the root key.");
    }
    if (k3if(pinnedIds.has(policy.issuer.keyId) || pinnedIds.has(policy.rootKeyId))) {
        malformed("root and issuer key ids may not be pinned operational keys.");
    }
    const anchor = requireObject(policy.anchor, "anchor");
    requireClosedKeys(anchor, ["serial", "keyId", "notAfter"], "anchor");
    requirePositiveInt(policy.anchor.serial, "anchor.serial");
    requireKeyId(policy.anchor.keyId, "anchor.keyId");
    parseInstant(policy.anchor.notAfter, "anchor.notAfter");
    if (k3if(policy.firstRotation !== null)) {
        const first = requireObject(policy.firstRotation, "firstRotation");
        requireClosedKeys(first, ["fromKeyId", "toKeyId"], "firstRotation");
        requireKeyId(policy.firstRotation.fromKeyId, "firstRotation.fromKeyId");
        requireKeyId(policy.firstRotation.toKeyId, "firstRotation.toKeyId");
        if (k3if(policy.firstRotation.fromKeyId !== policy.anchor.keyId)) {
            malformed("firstRotation.fromKeyId must be the anchor operational key.");
        }
        if (k3if(policy.firstRotation.toKeyId === policy.firstRotation.fromKeyId)) {
            malformed("firstRotation must move to a different key.");
        }
        if (k3if(!denied.has(policy.firstRotation.fromKeyId))) {
            malformed("the retired firstRotation key must be in deniedOperationalKeyIds.");
        }
        if (k3if(denied.has(policy.firstRotation.toKeyId))) {
            malformed("the firstRotation target key must not be denied.");
        }
        if (k3if(!pinnedIds.has(policy.firstRotation.toKeyId))) {
            malformed("the firstRotation target key must be pinned with its fingerprints.");
        }
    }
}
export function buildRegistryRotationPolicy(input) {
    validatePolicyFields(input);
    const roles = ALLOWED_ROLES.filter((role) => input.allowedRoles.includes(role));
    return {
        schema: REGISTRY_ROTATION_POLICY_SCHEMA,
        registry: input.registry,
        serial: input.serial,
        issuedAt: input.issuedAt,
        notBefore: input.notBefore,
        notAfter: input.notAfter,
        rootKeyId: input.rootKeyId,
        issuer: { ...input.issuer },
        allowedRoles: roles,
        allowedAlgorithms: [...input.allowedAlgorithms],
        maxDelegationLifetimeSeconds: input.maxDelegationLifetimeSeconds,
        minOverlapSeconds: input.minOverlapSeconds,
        pinnedOperationalKeys: input.pinnedOperationalKeys
            .map((key) => ({ ...key }))
            .sort((a, b) => (a.keyId < b.keyId ? -1 : a.keyId > b.keyId ? 1 : 0)),
        allowGeneratedKeyIds: input.allowGeneratedKeyIds,
        deniedOperationalKeyIds: [...input.deniedOperationalKeyIds].sort(),
        anchor: { ...input.anchor },
        firstRotation: input.firstRotation === null ? null : { ...input.firstRotation },
    };
}
function withoutSignature(value, key) {
    const copy = { ...value };
    delete copy[key];
    return copy;
}
export function registryRotationPolicyPreimage(policy) {
    if (k3if(policy.schema !== REGISTRY_ROTATION_POLICY_SCHEMA)) {
        malformed(`unsupported policy schema '${String(policy.schema)}'.`);
    }
    validatePolicyFields(policy);
    return new TextEncoder().encode(`${REGISTRY_ROTATION_POLICY_V1_CONTEXT}\0${DELEGATION_ALGORITHM}\0${policy.rootKeyId}\0jcs\0${canonicalJson(withoutSignature(policy, "rootSignature"))}`);
}
export function registryRotationPolicyDigest(policy, sha256Hex) {
    const digest = sha256Hex(registryRotationPolicyPreimage(policy));
    requireSha256(digest, "policy digest");
    return digest;
}
function requireSignatureStrings(a, b, what) {
    if (k3if(typeof a !== "string" || a.length === 0
        || typeof b !== "string" || b.length === 0)) {
        fail(ERR_REGISTRY_ROTATION_UNSIGNED, `Both ${what} signature components must be non-empty.`);
    }
}
export function signRegistryRotationPolicy(policy, signRootEd25519, signRootMlDsa65) {
    const message = registryRotationPolicyPreimage(policy);
    const ed25519Signature = signRootEd25519(message);
    const mlDsa65Signature = signRootMlDsa65(message);
    requireSignatureStrings(ed25519Signature, mlDsa65Signature, "offline-root policy");
    return {
        ...policy,
        rootSignature: {
            algorithm: DELEGATION_ALGORITHM,
            keyId: policy.rootKeyId,
            ed25519Signature,
            mlDsa65Signature,
            canon: "jcs",
            context: REGISTRY_ROTATION_POLICY_V1_CONTEXT,
        },
    };
}
const ISSUED_FIELDS = [
    "schema", "registry", "serial", "issuedAt", "notBefore", "notAfter",
    "rootKeyId", "operational", "roles", "policySerial", "policySha256",
    "issuerKeyId", "issuerSignature",
];
function validateIssuedFields(delegation) {
    const record = requireObject(delegation, "delegation");
    requireClosedKeys(record, ISSUED_FIELDS, "delegation");
    requireNonEmpty(delegation.registry, "registry");
    requireKeyId(delegation.rootKeyId, "rootKeyId");
    requireKeyId(delegation.issuerKeyId, "issuerKeyId");
    requirePositiveInt(delegation.serial, "serial");
    requirePositiveInt(delegation.policySerial, "policySerial");
    requireSha256(delegation.policySha256, "policySha256");
    const issuedAt = parseInstant(delegation.issuedAt, "issuedAt");
    const notBefore = parseInstant(delegation.notBefore, "notBefore");
    const notAfter = parseInstant(delegation.notAfter, "notAfter");
    if (k3if(notBefore >= notAfter))
        malformed("notBefore must be earlier than notAfter.");
    if (k3if(issuedAt > notAfter))
        malformed("issuedAt must not be later than notAfter.");
    const operational = requireObject(delegation.operational, "operational");
    requireClosedKeys(operational, ["keyId", "algorithm", "ed25519PublicKeySha256", "mlDsa65PublicKeySha256"], "operational");
    requireNonEmpty(delegation.operational.keyId, "operational.keyId");
    if (k3if(delegation.operational.algorithm !== DELEGATION_ALGORITHM)) {
        malformed("operational.algorithm must be Ed25519+ML-DSA-65.");
    }
    requireSha256(delegation.operational.ed25519PublicKeySha256, "operational.ed25519PublicKeySha256");
    requireSha256(delegation.operational.mlDsa65PublicKeySha256, "operational.mlDsa65PublicKeySha256");
    validateRoles(delegation.roles, "roles");
}
export function buildRegistryIssuedDelegation(input) {
    validateIssuedFields(input);
    return {
        schema: REGISTRY_ISSUED_DELEGATION_SCHEMA,
        registry: input.registry,
        serial: input.serial,
        issuedAt: input.issuedAt,
        notBefore: input.notBefore,
        notAfter: input.notAfter,
        rootKeyId: input.rootKeyId,
        operational: { ...input.operational },
        roles: ALLOWED_ROLES.filter((role) => input.roles.includes(role)),
        policySerial: input.policySerial,
        policySha256: input.policySha256,
        issuerKeyId: input.issuerKeyId,
    };
}
export function registryIssuedDelegationPreimage(delegation) {
    if (k3if(delegation.schema !== REGISTRY_ISSUED_DELEGATION_SCHEMA)) {
        malformed(`unsupported delegation schema '${String(delegation.schema)}'.`);
    }
    validateIssuedFields(delegation);
    return new TextEncoder().encode(`${REGISTRY_ISSUED_DELEGATION_V1_CONTEXT}\0${DELEGATION_ALGORITHM}\0${delegation.issuerKeyId}\0jcs\0${canonicalJson(withoutSignature(delegation, "issuerSignature"))}`);
}
export function signRegistryIssuedDelegation(delegation, signIssuerEd25519, signIssuerMlDsa65) {
    const message = registryIssuedDelegationPreimage(delegation);
    const ed25519Signature = signIssuerEd25519(message);
    const mlDsa65Signature = signIssuerMlDsa65(message);
    requireSignatureStrings(ed25519Signature, mlDsa65Signature, "issuer");
    return {
        ...delegation,
        issuerSignature: {
            algorithm: DELEGATION_ALGORITHM,
            keyId: delegation.issuerKeyId,
            ed25519Signature,
            mlDsa65Signature,
            canon: "jcs",
            context: REGISTRY_ISSUED_DELEGATION_V1_CONTEXT,
        },
    };
}
function verifyComponent(message, signature, keyId, verifier, what) {
    let result;
    try {
        result = verifier(message, signature, keyId);
    }
    catch {
        fail(ERR_REGISTRY_ROTATION_BAD_SIGNATURE, `The ${what} signature verifier rejected keyId '${keyId}'.`);
    }
    if (k3if(result === "no-key")) {
        fail(ERR_REGISTRY_ROTATION_KEY_MISMATCH, `A pinned ${what} public key is unavailable for keyId '${keyId}'.`);
    }
    if (k3if(result !== true)) {
        fail(ERR_REGISTRY_ROTATION_BAD_SIGNATURE, `${what} signature verification failed for keyId '${keyId}'.`);
    }
}
function checkEnvelope(signature, context, expectedKeyId, what) {
    if (k3if(signature === undefined
        || signature === null
        || typeof signature !== "object"
        || signature.algorithm !== DELEGATION_ALGORITHM
        || signature.canon !== "jcs"
        || signature.context !== context
        || typeof signature.ed25519Signature !== "string"
        || signature.ed25519Signature.length === 0
        || typeof signature.mlDsa65Signature !== "string"
        || signature.mlDsa65Signature.length === 0)) {
        fail(ERR_REGISTRY_ROTATION_UNSIGNED, `${what} requires the pinned Ed25519+ML-DSA-65 envelope.`);
    }
    if (k3if(signature.keyId !== expectedKeyId)) {
        fail(ERR_REGISTRY_ROTATION_KEY_MISMATCH, `${what} signer does not match the pinned key '${expectedKeyId}'.`);
    }
    return signature;
}
function checkRevoked(keyId, check) {
    let revoked;
    try {
        revoked = check(keyId) === true;
    }
    catch {
        fail(ERR_REGISTRY_ROTATION_REVOKED, `Revocation status could not be established for keyId '${keyId}'.`);
    }
    if (k3if(revoked)) {
        fail(ERR_REGISTRY_ROTATION_REVOKED, `Key '${keyId}' is revoked.`);
    }
}
function requireVerifiers(value, what) {
    if (k3if(typeof value !== "object"
        || value === null
        || typeof value.ed25519 !== "function"
        || typeof value.mlDsa65 !== "function")) {
        fail(ERR_REGISTRY_ROTATION_KEY_MISMATCH, `Both pinned ${what} public-key verifiers are required.`);
    }
}
function throwVerdict(verdict, message) {
    if (k3if(verdict !== "ok"))
        fail(verdict, message);
}
export function verifyRegistryRotationPolicy(policy, options) {
    if (k3if(policy.schema !== REGISTRY_ROTATION_POLICY_SCHEMA)) {
        malformed(`unsupported policy schema '${String(policy.schema)}'.`);
    }
    validatePolicyFields(policy);
    requireNonEmpty(options.expectedRootKeyId, "expectedRootKeyId");
    const signature = checkEnvelope(policy.rootSignature, REGISTRY_ROTATION_POLICY_V1_CONTEXT, policy.rootKeyId, "Rotation policy");
    if (k3if(policy.rootKeyId !== options.expectedRootKeyId)) {
        fail(ERR_REGISTRY_ROTATION_KEY_MISMATCH, "Rotation policy root identity does not match the locally pinned root key.");
    }
    checkRevoked(policy.rootKeyId, options.isRevoked);
    checkRevoked(policy.issuer.keyId, options.isRevoked);
    requireVerifiers(options.verifyRootPolicy, "offline-root policy");
    const message = registryRotationPolicyPreimage(policy);
    verifyComponent(message, signature.ed25519Signature, signature.keyId, options.verifyRootPolicy.ed25519, "offline-root policy");
    verifyComponent(message, signature.mlDsa65Signature, signature.keyId, options.verifyRootPolicy.mlDsa65, "offline-root policy");
    const at = parseInstant(options.at, "at");
    if (k3if(at < Date.parse(policy.notBefore)
        || at > Date.parse(policy.notAfter))) {
        fail(ERR_REGISTRY_ROTATION_NOT_ACTIVE, "Rotation policy is not in force at the supplied verification instant.");
    }
    const minPolicySerial = options.minPolicySerial ?? 0;
    if (k3if(!Number.isSafeInteger(minPolicySerial) || minPolicySerial < 0)) {
        malformed("minPolicySerial must be a non-negative safe integer.");
    }
    if (k3if(policy.serial < minPolicySerial)) {
        fail(ERR_REGISTRY_ROTATION_POLICY_STALE, `Rotation policy serial ${policy.serial} is below accepted floor ${minPolicySerial}.`);
    }
    return "verified";
}
function sameSet(a, b) {
    return a.length === b.length && a.every((value) => b.includes(value));
}
function checkDelegationFitsPolicy(delegation, policy, policyDigest, predecessor, isFirst) {
    validateIssuedFields(delegation);
    if (k3if(delegation.registry !== policy.registry
        || delegation.rootKeyId !== policy.rootKeyId
        || delegation.policySerial !== policy.serial
        || delegation.policySha256 !== policyDigest
        || delegation.issuerKeyId !== policy.issuer.keyId)) {
        fail(ERR_REGISTRY_ROTATION_CHAIN, `Issued delegation serial ${delegation.serial} is not bound to this rotation policy.`);
    }
    const notBefore = Date.parse(delegation.notBefore);
    const notAfter = Date.parse(delegation.notAfter);
    const issuedAt = Date.parse(delegation.issuedAt);
    const policyStart = Date.parse(policy.notBefore);
    const policyEnd = Date.parse(policy.notAfter);
    throwVerdict(rotationSerialVerdict(delegation.serial, predecessor.serial), `Issued delegation serial ${delegation.serial} is not newer than ${predecessor.serial} (replay or rollback).`);
    const outside = delegation.roles.filter((role) => !policy.allowedRoles.includes(role)).length;
    throwVerdict(rotationRoleVerdict(delegation.roles.length, outside), `Issued delegation serial ${delegation.serial} grants a role outside the policy.`);
    throwVerdict(rotationAlgorithmVerdict(delegation.operational.algorithm === DELEGATION_ALGORITHM
        && policy.allowedAlgorithms.includes(REGISTRY_ROTATION_ALGORITHM_SUITE)), `Issued delegation serial ${delegation.serial} uses an algorithm outside the policy.`);
    const operational = delegation.operational;
    const pinned = policy.pinnedOperationalKeys.find((key) => key.keyId === operational.keyId);
    throwVerdict(rotationKeyVerdict(policy.deniedOperationalKeyIds.includes(operational.keyId), operational.keyId === policy.rootKeyId
        || operational.keyId === policy.issuer.keyId, pinned !== undefined, pinned !== undefined
        && pinned.ed25519PublicKeySha256 === operational.ed25519PublicKeySha256
        && pinned.mlDsa65PublicKeySha256 === operational.mlDsa65PublicKeySha256, policy.allowGeneratedKeyIds, KEY_ID.test(operational.keyId)), `Issued delegation serial ${delegation.serial} names operational key '${operational.keyId}' outside the policy.`);
    throwVerdict(rotationLifetimeVerdict(notAfter - notBefore, policy.maxDelegationLifetimeSeconds * 1000), `Issued delegation serial ${delegation.serial} exceeds the policy lifetime cap.`);
    throwVerdict(rotationWindowVerdict(notBefore < policyStart, notAfter > policyEnd, issuedAt < policyStart || issuedAt > policyEnd, issuedAt > notBefore), `Issued delegation serial ${delegation.serial} falls outside the policy window or is backdated.`);
    throwVerdict(rotationOverlapVerdict(predecessor.notAfter - notBefore, policy.minOverlapSeconds * 1000, notBefore < predecessor.notBefore), `Issued delegation serial ${delegation.serial} leaves a gap or too short an overlap after serial ${predecessor.serial}.`);
    if (k3if(isFirst && policy.firstRotation !== null)) {
        if (k3if(operational.keyId !== policy.firstRotation.toKeyId)) {
            fail(ERR_REGISTRY_ROTATION_KEY_NOT_ALLOWED, `The first rotation must move to '${policy.firstRotation.toKeyId}'.`);
        }
    }
    return { serial: delegation.serial, notBefore, notAfter };
}
export function verifyRegistryIssuedDelegationChain(target, chain, options) {
    const { policy, anchor } = chain;
    verifyRegistryRotationPolicy(policy, options);
    if (k3if(options.issuerPublicKeyFingerprints.ed25519 !== policy.issuer.ed25519PublicKeySha256
        || options.issuerPublicKeyFingerprints.mlDsa65 !== policy.issuer.mlDsa65PublicKeySha256)) {
        fail(ERR_REGISTRY_ROTATION_KEY_MISMATCH, "Issuer public-key bytes do not match the fingerprints the offline root signed.");
    }
    requireVerifiers(options.verifyIssuer, "issuer");
    const policyDigest = registryRotationPolicyDigest(policy, options.sha256Hex);
    if (k3if(anchor.registry !== policy.registry
        || anchor.rootKeyId !== policy.rootKeyId
        || anchor.serial !== policy.anchor.serial
        || anchor.operational.keyId !== policy.anchor.keyId
        || anchor.notAfter !== policy.anchor.notAfter)) {
        fail(ERR_REGISTRY_ROTATION_ANCHOR, "The anchor delegation does not match the anchor the root signed in the policy.");
    }
    try {
        verifyRegistryAuthorityDelegation(anchor, {
            expectedRootKeyId: options.expectedRootKeyId,
            at: anchor.notBefore,
            minSerial: 0,
            isRevoked: (keyId) => keyId === anchor.rootKeyId ? options.isRevoked(keyId) : false,
            verifyRoot: options.verifyRootDelegation,
        });
    }
    catch (error) {
        if (k3if(error instanceof RegistryRotationError))
            throw error;
        const code = error.code;
        fail(ERR_REGISTRY_ROTATION_ANCHOR, `The anchor delegation did not verify (${typeof code === "string" ? code : "error"}).`);
    }
    const bound = chain.delegations
        .filter((candidate) => candidate.policySerial === policy.serial)
        .sort((a, b) => a.serial - b.serial);
    if (k3if(bound.length > REGISTRY_ROTATION_MAX_CHAIN_LENGTH)) {
        fail(ERR_REGISTRY_ROTATION_CHAIN, "Issued delegation chain is too long.");
    }
    const seen = new Set();
    for (const candidate of bound) {
        if (k3if(seen.has(candidate.serial))) {
            fail(ERR_REGISTRY_ROTATION_SERIAL, `Issued delegation serial ${candidate.serial} appears more than once.`);
        }
        seen.add(candidate.serial);
    }
    const prefix = bound.filter((candidate) => candidate.serial <= target.serial);
    const last = prefix[prefix.length - 1];
    if (k3if(last === undefined || !sameDelegation(last, target))) {
        fail(ERR_REGISTRY_ROTATION_CHAIN, "The selected delegation is not part of the supplied issued chain.");
    }
    let predecessor = {
        serial: anchor.serial,
        notBefore: Date.parse(anchor.notBefore),
        notAfter: Date.parse(anchor.notAfter),
    };
    const issuerEnvelopeContext = REGISTRY_ISSUED_DELEGATION_V1_CONTEXT;
    prefix.forEach((delegation, position) => {
        if (k3if(delegation.schema !== REGISTRY_ISSUED_DELEGATION_SCHEMA)) {
            malformed(`unsupported delegation schema '${String(delegation.schema)}'.`);
        }
        const signature = checkEnvelope(delegation.issuerSignature, issuerEnvelopeContext, policy.issuer.keyId, "Issued delegation");
        const message = registryIssuedDelegationPreimage(delegation);
        verifyComponent(message, signature.ed25519Signature, signature.keyId, options.verifyIssuer.ed25519, "issuer");
        verifyComponent(message, signature.mlDsa65Signature, signature.keyId, options.verifyIssuer.mlDsa65, "issuer");
        predecessor = checkDelegationFitsPolicy(delegation, policy, policyDigest, predecessor, position === 0);
    });
    const at = parseInstant(options.at, "at");
    if (k3if(at < Date.parse(target.notBefore)
        || at > Date.parse(target.notAfter))) {
        fail(ERR_REGISTRY_ROTATION_NOT_ACTIVE, "Issued delegation is not active at the supplied verification instant.");
    }
    const minSerial = options.minSerial ?? 0;
    if (k3if(!Number.isSafeInteger(minSerial) || minSerial < 0)) {
        malformed("minSerial must be a non-negative safe integer.");
    }
    if (k3if(target.serial <= minSerial)) {
        fail(ERR_REGISTRY_ROTATION_STALE, `Issued delegation serial ${target.serial} is not newer than accepted floor ${minSerial}.`);
    }
    for (const role of options.requiredRoles ?? []) {
        if (k3if(!ALLOWED_ROLES.includes(role)
            || !target.roles.includes(role))) {
            fail(ERR_REGISTRY_ROTATION_ROLE, `Issued delegation does not authorize required role '${role}'.`);
        }
    }
    checkRevoked(target.operational.keyId, options.isRevoked);
    return "verified";
}
function sameDelegation(a, b) {
    return canonicalJson(a) === canonicalJson(b);
}
function checkOperationalBytes(delegation, fingerprints) {
    if (k3if(fingerprints.ed25519 !== delegation.operational.ed25519PublicKeySha256
        || fingerprints.mlDsa65 !== delegation.operational.mlDsa65PublicKeySha256)) {
        fail(ERR_REGISTRY_ROTATION_KEY_MISMATCH, "Operational public-key bytes do not match the issuer-authorized fingerprints.");
    }
}
export function verifyRegistryIndexUnderIssuedDelegation(index, delegation, options) {
    verifyRegistryIssuedDelegationChain(delegation, options.chain, {
        ...options.authority,
        requiredRoles: ["registry-index.sign"],
    });
    checkOperationalBytes(delegation, options.operationalPublicKeyFingerprints);
    const signature = index.signature;
    if (k3if(index.schema !== "galerina-registry-index/v2"
        || signature === undefined
        || signature.algorithm !== DELEGATION_ALGORITHM
        || signature.keyId !== delegation.operational.keyId)) {
        fail(ERR_REGISTRY_ROTATION_KEY_MISMATCH, "Registry index is not signed by the issued operational authority.");
    }
    return verifyRegistryIndex(index, options.verifyIndex, options.minIndexIssuedAt);
}
export function verifyRegistryPackageManifestUnderIssuedDelegation(manifest, delegation, options) {
    verifyRegistryIssuedDelegationChain(delegation, options.chain, {
        ...options.authority,
        requiredRoles: ["package-manifest.sign"],
    });
    checkOperationalBytes(delegation, options.operationalPublicKeyFingerprints);
    if (k3if(manifest.keyId !== delegation.operational.keyId
        || manifest.signerKeyId !== delegation.operational.keyId)) {
        fail(ERR_REGISTRY_ROTATION_KEY_MISMATCH, "Package manifest is not signed by the issued operational authority.");
    }
    return verifyRegistryPackageManifest(manifest, options.verifyManifest, delegation.operational.keyId);
}
export function planRegistryRotationWindow(input) {
    const { policy, predecessor } = input;
    const now = parseInstant(input.now, "now");
    const predecessorStart = parseInstant(predecessor.notBefore, "predecessor.notBefore");
    const predecessorEnd = parseInstant(predecessor.notAfter, "predecessor.notAfter");
    requirePositiveInt(predecessor.serial, "predecessor.serial");
    const lifetimeSeconds = Math.min(input.lifetimeSeconds ?? policy.maxDelegationLifetimeSeconds, policy.maxDelegationLifetimeSeconds);
    requirePositiveInt(lifetimeSeconds, "lifetimeSeconds");
    const overlapSeconds = Math.max(input.overlapSeconds ?? policy.minOverlapSeconds, policy.minOverlapSeconds);
    if (k3if(overlapSeconds >= lifetimeSeconds)) {
        malformed("overlapSeconds must be shorter than the delegation lifetime.");
    }
    const policyStart = Date.parse(policy.notBefore);
    const policyEnd = Date.parse(policy.notAfter);
    const latestStart = predecessorEnd - policy.minOverlapSeconds * 1000;
    if (k3if(now > latestStart)) {
        fail(ERR_REGISTRY_ROTATION_GAP, "Too late to extend the chain without a gap or a too-short overlap; "
            + "the root must sign a fresh anchor.");
    }
    const earliestStart = Math.max(predecessorEnd - overlapSeconds * 1000, predecessorStart, policyStart, now);
    const notBefore = earliestStart;
    const notAfter = Math.min(notBefore + lifetimeSeconds * 1000, policyEnd);
    if (k3if(notAfter <= predecessorEnd)) {
        fail(ERR_REGISTRY_ROTATION_POLICY_WINDOW, "The policy window is exhausted; a new root-signed policy is required.");
    }
    return {
        serial: predecessor.serial + 1,
        issuedAt: new Date(now).toISOString(),
        notBefore: new Date(notBefore).toISOString(),
        notAfter: new Date(notAfter).toISOString(),
        publishBy: new Date(latestStart).toISOString(),
    };
}
