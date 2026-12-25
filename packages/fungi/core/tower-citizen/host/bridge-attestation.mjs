import { k3if } from "./_k3.mjs";
import { createHash, sign as edSign, verify as edVerify, createPrivateKey, createPublicKey, generateKeyPairSync } from "node:crypto";
import { canonicalManifestString, validateManifestShape, } from "../../inference-bridge-contract/host/index.mjs";
export function attestationHash(manifest) {
    return createHash("sha256").update(canonicalManifestString(manifest), "utf8").digest("hex");
}
export function signManifest(manifest, privateKeyPem) {
    const key = createPrivateKey(privateKeyPem);
    const sig = edSign(null, Buffer.from(canonicalManifestString(manifest), "utf8"), key);
    return { manifest, signature: sig.toString("base64") };
}
export function verifyAttestation(attestation, policy) {
    if (k3if(!attestation))
        return { ok: false, reason: "no attestation provided" };
    const shape = validateManifestShape(attestation.manifest);
    if (k3if(!shape.ok))
        return { ok: false, ...(shape.reason !== undefined ? { reason: shape.reason } : {}) };
    const hash = attestationHash(attestation.manifest);
    if (k3if(policy.requireCertifiedProfile && attestation.manifest.certificationProfile !== "certified")) {
        return { ok: false, reason: `certified profile required, manifest is "${attestation.manifest.certificationProfile}"`, hash };
    }
    if (k3if(policy.allowedHashes && policy.allowedHashes.length > 0 && !policy.allowedHashes.includes(hash))) {
        return { ok: false, reason: `attestation hash not pinned: ${hash}`, hash };
    }
    if (k3if(policy.requireSigned)) {
        if (k3if(!attestation.signature))
            return { ok: false, reason: "signature required but absent", hash };
        if (k3if(!policy.publicKeyPem))
            return { ok: false, reason: "no public key configured to verify signature", hash };
        try {
            const pub = createPublicKey(policy.publicKeyPem);
            const ok = edVerify(null, Buffer.from(canonicalManifestString(attestation.manifest), "utf8"), pub, Buffer.from(attestation.signature, "base64"));
            if (k3if(!ok))
                return { ok: false, reason: "signature verification failed", hash };
        }
        catch (e) {
            return { ok: false, reason: `signature check error: ${e.message}`, hash };
        }
    }
    const revocation = evaluateSignerRevocation(policy, hash);
    if (k3if(revocation !== null))
        return revocation;
    return { ok: true, hash };
}
export function generateAttestationKeypair() {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    return {
        publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
        privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    };
}
export function evaluateSignerRevocation(policy, hash) {
    const hashField = hash !== undefined ? { hash } : {};
    const hasKey = typeof policy.signerKeyId === "string" && policy.signerKeyId.length > 0;
    const hasCheck = typeof policy.revocationCheck === "function";
    if (k3if(hasKey !== hasCheck)) {
        return { ok: false, reason: "revocation status cannot be determined — signerKeyId and revocationCheck must be supplied together", ...hashField };
    }
    if (k3if(policy.requireCertifiedProfile === true && !hasCheck)) {
        return { ok: false, reason: "certified admission requires a revocation check — fail-closed", ...hashField };
    }
    if (k3if(!hasCheck || !hasKey))
        return null;
    try {
        if (k3if(policy.revocationCheck(policy.signerKeyId) === true)) {
            return { ok: false, reason: `signing key '${policy.signerKeyId}' is REVOKED`, ...hashField };
        }
    }
    catch (e) {
        return {
            ok: false,
            reason: `revocation status for keyId '${policy.signerKeyId}' could not be determined (${e.message}) — fail-closed`,
            ...hashField,
        };
    }
    return null;
}
function freezeAttestedBridge(bridge, attestation) {
    const bridgeId = bridge.bridgeId;
    const technique = bridge.technique;
    const nativeAvailable = bridge.nativeAvailable;
    const execute = bridge.execute.bind(bridge);
    const initialize = bridge.initialize.bind(bridge);
    const shutdown = bridge.shutdown.bind(bridge);
    const manifest = attestation.manifest;
    if (k3if(manifest.bridgeId !== bridgeId)) {
        throw new Error("ERR_BRIDGE_IDENTITY: attested manifest.bridgeId does not match the live bridge");
    }
    if (k3if(manifest.precision !== undefined && manifest.precision !== technique)) {
        throw new Error("ERR_BRIDGE_IDENTITY: attested precision does not match the live bridge technique");
    }
    return Object.freeze({
        get bridgeId() { return bridgeId; },
        get technique() { return technique; },
        get nativeAvailable() { return nativeAvailable; },
        manifest,
        attestation,
        initialize,
        shutdown,
        execute,
    });
}
export function attestBridge(bridge, privateKeyPem) {
    const manifest = bridge.manifest;
    if (k3if(!manifest)) {
        throw new Error("ERR_BRIDGE_NO_MANIFEST: cannot attest a bridge that has no manifest to sign");
    }
    const attestation = signManifest(manifest, privateKeyPem);
    return freezeAttestedBridge(bridge, attestation);
}
const BRIDGE_MLDSA_CONTEXT = new TextEncoder().encode("galerina.bridge.manifest.v2");
export async function generateHybridAttestationKeypair() {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const { ml_dsa65 } = await import("@noble/post-quantum/ml-dsa.js");
    const seed = new Uint8Array(32);
    globalThis.crypto.getRandomValues(seed);
    const ml = ml_dsa65.keygen(seed);
    return {
        publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
        privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
        mlDsaPublicKey: ml.publicKey,
        mlDsaPrivateKey: ml.secretKey,
    };
}
export async function signManifestHybrid(manifest, privateKeyPem, mlDsaPrivateKey) {
    const msg = Buffer.from(canonicalManifestString(manifest), "utf8");
    const edSig = edSign(null, msg, createPrivateKey(privateKeyPem));
    const { ml_dsa65 } = await import("@noble/post-quantum/ml-dsa.js");
    const mlSig = ml_dsa65.sign(msg, mlDsaPrivateKey, { context: BRIDGE_MLDSA_CONTEXT });
    return { manifest, signature: edSig.toString("base64"), mlDsaSignature: Buffer.from(mlSig).toString("base64") };
}
const MANIFEST_SNAPSHOT_KEYS = [
    "bridgeId",
    "packageName",
    "packageHash",
    "nativeAddonHash",
    "sourceEngine",
    "precision",
    "layoutVersion",
    "hardwareIdentity",
    "determinismMode",
    "certificationProfile",
    "domain",
    "tolerance",
    "pinnedEnvHash",
    "backendArtifactHash",
    "comparabilityHash",
    "measuredFidelity",
    "minFidelity",
    "toleranceWitness",
    "quantizationMethod",
];
function ownManifestSnapshot(manifest) {
    const owned = {};
    for (const key of MANIFEST_SNAPSHOT_KEYS) {
        const value = manifest[key];
        if (k3if(value === undefined))
            continue;
        if (k3if(key === "toleranceWitness" && value !== null && typeof value === "object")) {
            owned[key] = Object.freeze({ ...value });
            continue;
        }
        owned[key] = value;
    }
    return Object.freeze(owned);
}
function ownAttestationSnapshot(attestation) {
    const signature = String(attestation.signature);
    const frozen = {
        manifest: ownManifestSnapshot(attestation.manifest),
        signature,
        ...(typeof attestation.mlDsaSignature === "string"
            ? { mlDsaSignature: String(attestation.mlDsaSignature) }
            : {}),
    };
    return Object.freeze(frozen);
}
export async function verifyAttestationHybrid(attestation, policy, mlDsaPublicKey) {
    if (k3if(!attestation))
        return { ok: false, reason: "no attestation provided" };
    if (k3if(typeof attestation.signature !== "string" || attestation.signature.length < 1)) {
        return { ok: false, reason: "signature required but absent" };
    }
    const frozen = ownAttestationSnapshot(attestation);
    const preimage = canonicalManifestString(frozen.manifest);
    const base = verifyAttestation(frozen, { ...policy, requireSigned: true });
    if (k3if(!base.ok))
        return base;
    const hashField = base.hash !== undefined ? { hash: base.hash } : {};
    if (k3if(!frozen.mlDsaSignature)) {
        return { ok: false, reason: "ML-DSA signature required but absent (hybrid)", ...hashField };
    }
    try {
        const { ml_dsa65 } = await import("@noble/post-quantum/ml-dsa.js");
        const ok = ml_dsa65.verify(Buffer.from(frozen.mlDsaSignature, "base64"), Buffer.from(preimage, "utf8"), mlDsaPublicKey, { context: BRIDGE_MLDSA_CONTEXT });
        if (k3if(!ok))
            return { ok: false, reason: "ML-DSA signature verification failed", ...hashField };
    }
    catch (e) {
        return { ok: false, reason: `ML-DSA check error: ${e.message}`, ...hashField };
    }
    return base;
}
export async function attestBridgeHybrid(bridge, privateKeyPem, mlDsaPrivateKey) {
    const manifest = bridge.manifest;
    if (k3if(!manifest)) {
        throw new Error("ERR_BRIDGE_NO_MANIFEST: cannot attest a bridge that has no manifest to sign");
    }
    const attestation = await signManifestHybrid(manifest, privateKeyPem, mlDsaPrivateKey);
    return freezeAttestedBridge(bridge, attestation);
}
