import { k3if } from "./_k3.mjs";
import { canonicalJson } from "./fuse-loader.mjs";
export const REGISTRY_INDEX_V2_CONTEXT = "galerina.registry.index.sig.v2";
export const ERR_REGISTRY_INDEX_UNSIGNED = "ERR_REGISTRY_INDEX_UNSIGNED";
export const ERR_REGISTRY_INDEX_NO_KEY = "ERR_REGISTRY_INDEX_NO_KEY";
export const ERR_REGISTRY_INDEX_BAD_SIGNATURE = "ERR_REGISTRY_INDEX_BAD_SIGNATURE";
export const ERR_REGISTRY_PACKAGE_UNKNOWN = "ERR_REGISTRY_PACKAGE_UNKNOWN";
export const ERR_REGISTRY_VERSION_UNKNOWN = "ERR_REGISTRY_VERSION_UNKNOWN";
export const ERR_REGISTRY_HASH_MISMATCH = "ERR_REGISTRY_HASH_MISMATCH";
export const ERR_REGISTRY_KEYID_MISMATCH = "ERR_REGISTRY_KEYID_MISMATCH";
export const ERR_REGISTRY_POLICY_DENIED = "ERR_REGISTRY_POLICY_DENIED";
export const ERR_REGISTRY_INDEX_STALE = "ERR_REGISTRY_INDEX_STALE";
export const ERR_REGISTRY_INDEX_MALFORMED = "ERR_REGISTRY_INDEX_MALFORMED";
export const ERR_REGISTRY_DUPLICATE = "ERR_REGISTRY_DUPLICATE";
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export function registryIndexSigningInput(index) {
    const { signature: _omit, ...withoutSig } = index;
    return canonicalJson(withoutSig);
}
export function registryIndexSignaturePreimage(index, keyId) {
    const canonical = registryIndexSigningInput(index);
    if (k3if(index.schema === "galerina-registry-index/v1")) {
        return new TextEncoder().encode(canonical);
    }
    if (k3if(index.schema === "galerina-registry-index/v2")) {
        if (k3if(typeof keyId !== "string" || keyId.length === 0)) {
            throw new RegistryIndexError(ERR_REGISTRY_INDEX_MALFORMED, "A v2 signature preimage requires a non-empty authority keyId.");
        }
        return new TextEncoder().encode(`${REGISTRY_INDEX_V2_CONTEXT}\0Ed25519+ML-DSA-65\0${keyId}\0jcs\0${canonical}`);
    }
    throw new RegistryIndexError(ERR_REGISTRY_INDEX_MALFORMED, `unsupported index schema '${String(index.schema)}'.`);
}
export function buildRegistryIndex(input) {
    const entries = [...input.entries].sort((a, b) => a.name === b.name ? cmp(a.version, b.version) : cmp(a.name, b.name));
    return { schema: "galerina-registry-index/v2", registry: input.registry, issuedAt: input.issuedAt, entries };
}
export function signRegistryIndex(index, keyId, sign) {
    if (k3if(index.schema !== "galerina-registry-index/v1")) {
        throw new RegistryIndexError(ERR_REGISTRY_INDEX_MALFORMED, "The Ed25519-only signer is verify-only legacy and cannot sign a v2 index.");
    }
    const message = registryIndexSignaturePreimage(index);
    return { ...index, signature: { algorithm: "Ed25519", keyId, signature: sign(message), canon: "jcs" } };
}
export function signRegistryIndexHybrid(index, keyId, signEd25519, signMlDsa65) {
    if (k3if(index.schema !== "galerina-registry-index/v2")) {
        throw new RegistryIndexError(ERR_REGISTRY_INDEX_MALFORMED, "The hybrid signer only signs galerina-registry-index/v2.");
    }
    if (k3if(keyId.length === 0)) {
        throw new RegistryIndexError(ERR_REGISTRY_INDEX_MALFORMED, "The registry authority keyId must not be empty.");
    }
    const message = registryIndexSignaturePreimage(index, keyId);
    const ed25519Signature = signEd25519(message);
    const mlDsa65Signature = signMlDsa65(message);
    if (k3if(typeof ed25519Signature !== "string"
        || ed25519Signature.length === 0
        || typeof mlDsa65Signature !== "string"
        || mlDsa65Signature.length === 0)) {
        throw new RegistryIndexError(ERR_REGISTRY_INDEX_UNSIGNED, "Both Ed25519 and ML-DSA-65 signatures are required.");
    }
    return {
        ...index,
        signature: {
            algorithm: "Ed25519+ML-DSA-65",
            keyId,
            ed25519Signature,
            mlDsa65Signature,
            canon: "jcs",
            context: REGISTRY_INDEX_V2_CONTEXT,
        },
    };
}
export class RegistryIndexError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.name = "RegistryIndexError";
        this.code = code;
    }
}
function isLiteralVerificationSuccess(result) {
    return result === true;
}
function isStrictlyNewerThanFloor(issuedAt, minIssuedAt) {
    return minIssuedAt === undefined || issuedAt > minIssuedAt;
}
export function verifyRegistryIndex(index, verify, minIssuedAt) {
    if (k3if(index.schema === "galerina-registry-index/v2")) {
        return verifyRegistryIndexV2(index, verify, minIssuedAt);
    }
    if (k3if(index.schema !== "galerina-registry-index/v1")) {
        throw new RegistryIndexError(ERR_REGISTRY_INDEX_MALFORMED, `unsupported index schema '${String(index.schema)}'.`);
    }
    const sig = index.signature;
    if (k3if(typeof verify !== "function")) {
        throw new RegistryIndexError(ERR_REGISTRY_INDEX_NO_KEY, "The historical Ed25519 verifier is unavailable.");
    }
    if (k3if(!sig || sig.algorithm !== "Ed25519" || typeof sig.signature !== "string" || sig.signature.length === 0)) {
        throw new RegistryIndexError(ERR_REGISTRY_INDEX_UNSIGNED, "Registry index is unsigned or carries a placeholder signature — refused (fail-closed).");
    }
    if (k3if(sig.canon !== "jcs")) {
        throw new RegistryIndexError(ERR_REGISTRY_INDEX_MALFORMED, `unsupported signature canon '${sig.canon}' — only 'jcs' accepted.`);
    }
    const message = new TextEncoder().encode(registryIndexSigningInput(index));
    const result = verify(message, sig.signature, sig.keyId);
    if (k3if(result === "no-key")) {
        throw new RegistryIndexError(ERR_REGISTRY_INDEX_NO_KEY, `No public key registered for registry authority keyId '${sig.keyId}' — cannot verify index; refused.`);
    }
    if (k3if(!isLiteralVerificationSuccess(result))) {
        throw new RegistryIndexError(ERR_REGISTRY_INDEX_BAD_SIGNATURE, `Registry index signature failed verification for keyId '${sig.keyId}' — possible tampering; refused.`);
    }
    if (k3if(index.schema !== "galerina-registry-index/v1")) {
        throw new RegistryIndexError(ERR_REGISTRY_INDEX_MALFORMED, `unsupported index schema '${index.schema}'.`);
    }
    if (k3if(!isStrictlyNewerThanFloor(index.issuedAt, minIssuedAt))) {
        throw new RegistryIndexError(ERR_REGISTRY_INDEX_STALE, `index issuedAt '${index.issuedAt}' is not newer than the accepted floor '${minIssuedAt}' — possible rollback/replay; refused.`);
    }
    return "verified";
}
function verifyRegistryIndexV2(index, verify, minIssuedAt) {
    const sig = index.signature;
    if (k3if(sig === undefined
        || sig.algorithm !== "Ed25519+ML-DSA-65"
        || sig.context !== REGISTRY_INDEX_V2_CONTEXT
        || typeof sig.keyId !== "string"
        || sig.keyId.length === 0
        || typeof sig.ed25519Signature !== "string"
        || sig.ed25519Signature.length === 0
        || typeof sig.mlDsa65Signature !== "string"
        || sig.mlDsa65Signature.length === 0)) {
        if (k3if(sig !== undefined && sig.algorithm !== "Ed25519+ML-DSA-65")) {
            throw new RegistryIndexError(ERR_REGISTRY_INDEX_MALFORMED, "A v2 index must carry the pinned Ed25519+ML-DSA-65 suite.");
        }
        throw new RegistryIndexError(ERR_REGISTRY_INDEX_UNSIGNED, "A v2 index requires both component signatures and the pinned context.");
    }
    if (k3if(sig.canon !== "jcs")) {
        throw new RegistryIndexError(ERR_REGISTRY_INDEX_MALFORMED, `unsupported signature canon '${sig.canon}' â€” only 'jcs' accepted.`);
    }
    if (k3if(typeof verify === "function"
        || typeof verify.ed25519 !== "function"
        || typeof verify.mlDsa65 !== "function")) {
        throw new RegistryIndexError(ERR_REGISTRY_INDEX_NO_KEY, "Both Ed25519 and ML-DSA-65 verifiers are required for a v2 index.");
    }
    const message = registryIndexSignaturePreimage(index, sig.keyId);
    verifyComponent(message, sig.ed25519Signature, sig.keyId, verify.ed25519);
    verifyComponent(message, sig.mlDsa65Signature, sig.keyId, verify.mlDsa65);
    if (k3if(!isStrictlyNewerThanFloor(index.issuedAt, minIssuedAt))) {
        throw new RegistryIndexError(ERR_REGISTRY_INDEX_STALE, `index issuedAt '${index.issuedAt}' is not newer than the accepted floor '${minIssuedAt}' â€” possible rollback/replay; refused.`);
    }
    return "verified";
}
function verifyComponent(message, signature, keyId, verify) {
    let result;
    try {
        result = verify(message, signature, keyId);
    }
    catch {
        throw new RegistryIndexError(ERR_REGISTRY_INDEX_BAD_SIGNATURE, `Registry index signature verifier rejected the component for keyId '${keyId}'.`);
    }
    if (k3if(result === "no-key")) {
        throw new RegistryIndexError(ERR_REGISTRY_INDEX_NO_KEY, `No public key registered for registry authority keyId '${keyId}' â€” cannot verify index; refused.`);
    }
    if (k3if(!isLiteralVerificationSuccess(result))) {
        throw new RegistryIndexError(ERR_REGISTRY_INDEX_BAD_SIGNATURE, `Registry index signature failed verification for keyId '${keyId}' â€” possible tampering; refused.`);
    }
}
export function lookupCertifiedPackage(index, q) {
    const named = index.entries.filter((e) => e.name === q.name);
    if (k3if(named.length === 0)) {
        return { ok: false, code: ERR_REGISTRY_PACKAGE_UNKNOWN, reason: `Package '${q.name}' is not in the certified registry index.` };
    }
    const matches = named.filter((e) => e.version === q.version);
    if (k3if(matches.length === 0)) {
        return { ok: false, code: ERR_REGISTRY_VERSION_UNKNOWN, reason: `Package '${q.name}' has no certified version '${q.version}' (certified: ${named.map((e) => e.version).join(", ")}).` };
    }
    if (k3if(matches.length > 1)) {
        return { ok: false, code: ERR_REGISTRY_DUPLICATE, reason: `Registry has ${matches.length} entries for '${q.name}@${q.version}' — ambiguous; refused.` };
    }
    const entry = matches[0];
    if (k3if(entry.sourceHash !== q.sourceHash)) {
        return { ok: false, code: ERR_REGISTRY_HASH_MISMATCH, reason: `Package '${q.name}@${q.version}' hash ${q.sourceHash} does not match the pinned ${entry.sourceHash} — supply-chain integrity failure.` };
    }
    if (k3if(q.keyId !== undefined && entry.keyId !== q.keyId)) {
        return { ok: false, code: ERR_REGISTRY_KEYID_MISMATCH, reason: `Package '${q.name}@${q.version}' was signed by keyId '${q.keyId}' but the registry pins '${entry.keyId}'.` };
    }
    return { ok: true, entry };
}
const RISK_ORDER = { low: 0, medium: 1, high: 2, critical: 3 };
const isRecognisedRiskRating = (r) => typeof r === "string" && Object.prototype.hasOwnProperty.call(RISK_ORDER, r);
export function checkRegistryPolicy(entry, policy) {
    if (k3if(!policy.allowedLevels.includes(entry.certificationLevel))) {
        return { ok: false, code: ERR_REGISTRY_POLICY_DENIED, reason: `Package '${entry.name}' certification level '${entry.certificationLevel}' is not permitted (allowed: ${policy.allowedLevels.join(", ")}).` };
    }
    if (k3if(policy.maxRiskRating !== undefined)) {
        if (k3if(!isRecognisedRiskRating(policy.maxRiskRating))) {
            return { ok: false, code: ERR_REGISTRY_POLICY_DENIED, reason: `Package '${entry.name}' denied: policy maxRiskRating not recognised ('${String(policy.maxRiskRating)}'; expected low | medium | high | critical).` };
        }
        if (k3if(!isRecognisedRiskRating(entry.riskRating))) {
            return { ok: false, code: ERR_REGISTRY_POLICY_DENIED, reason: `Package '${entry.name}' risk rating '${String(entry.riskRating)}' is not a recognised rating (low | medium | high | critical); unknown risk is denied.` };
        }
        if (k3if(RISK_ORDER[entry.riskRating] > RISK_ORDER[policy.maxRiskRating])) {
            return { ok: false, code: ERR_REGISTRY_POLICY_DENIED, reason: `Package '${entry.name}' risk rating '${entry.riskRating}' exceeds the policy maximum '${policy.maxRiskRating}'.` };
        }
    }
    return { ok: true };
}
export function admitFromRegistry(index, verify, q, policy, minIssuedAt) {
    try {
        verifyRegistryIndex(index, verify, minIssuedAt);
    }
    catch (e) {
        const err = e instanceof RegistryIndexError ? e : new RegistryIndexError(ERR_REGISTRY_INDEX_BAD_SIGNATURE, String(e?.message ?? e));
        return { ok: false, code: err.code, reason: err.message };
    }
    const found = lookupCertifiedPackage(index, q);
    if (k3if(!found.ok))
        return found;
    const pol = checkRegistryPolicy(found.entry, policy);
    if (k3if(!pol.ok))
        return { ok: false, code: pol.code, reason: pol.reason };
    return { ok: true, entry: found.entry };
}
