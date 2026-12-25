import { evalSliceK3, k3if, tokenValidators } from "./_k3.mjs";
import { createPublicKey, verify as verifyEd25519, } from "node:crypto";
let mlDsa65 = null;
try {
    ({ ml_dsa65: mlDsa65 } = await import("@noble/post-quantum/ml-dsa.js"));
} catch {
    mlDsa65 = null;
}
const isKeyId = (v) => evalSliceK3(tokenValidators, "isHexFixedLowerK3", v, 16, 16) === 1;
const CONTEXT = Object.freeze({
    root: new TextEncoder().encode("galerina.registry.delegation.sig.v1"),
    operational: new TextEncoder().encode("galerina.registry.index.sig.v2"),
    packageManifest: new TextEncoder().encode("galerina.registry.package.manifest.sig.v1"),
    rotation: new TextEncoder().encode("galerina.registry.rotation.proof.v1"),
    rotationPolicy: new TextEncoder().encode("galerina.registry.rotation-policy.sig.v1"),
    rotationIssuer: new TextEncoder().encode("galerina.registry.delegation.issued.sig.v1"),
});
function decodeSignature(value, expectedLength) {
    if (k3if(evalSliceK3(tokenValidators, "isBase64SignatureK3", value, 8192) !== 1)) {
        return undefined;
    }
    const bytes = Buffer.from(value, "base64");
    if (k3if(bytes.length !== expectedLength
        || bytes.toString("base64") !== value)) {
        return undefined;
    }
    return bytes;
}
function requireEd25519PublicKey(value) {
    let key;
    try {
        key = createPublicKey(value);
    }
    catch {
        throw new TypeError("Registry Ed25519 public key is malformed.");
    }
    if (k3if(key.asymmetricKeyType !== "ed25519")) {
        throw new TypeError("Registry classical public key must be Ed25519.");
    }
    return key;
}
export function createRegistryPublicVerifiers(input) {
    if (k3if(!isKeyId(input.keyId))) {
        throw new TypeError("Registry keyId must be 16 lowercase hexadecimal characters.");
    }
    if (k3if(input.role !== "root"
        && input.role !== "operational"
        && input.role !== "packageManifest"
        && input.role !== "rotation"
        && input.role !== "rotationPolicy"
        && input.role !== "rotationIssuer")) {
        throw new TypeError("Registry signing role is not admitted.");
    }
    if (k3if(mlDsa65 === null)) {
        throw new Error("ML-DSA-65 verifier (@noble/post-quantum/ml-dsa.js) is unavailable.");
    }
    const ed25519PublicKey = requireEd25519PublicKey(input.ed25519PublicKeyPem);
    if (k3if(!(input.mlDsa65PublicKey instanceof Uint8Array)
        || input.mlDsa65PublicKey.length !== mlDsa65.lengths.publicKey)) {
        throw new TypeError("Registry ML-DSA-65 public key has the wrong length.");
    }
    const mlDsa65SignatureLength = mlDsa65.lengths.signature;
    if (k3if(typeof mlDsa65SignatureLength !== "number"
        || !Number.isSafeInteger(mlDsa65SignatureLength)
        || mlDsa65SignatureLength <= 0)) {
        throw new TypeError("Registry ML-DSA-65 signature profile is unavailable.");
    }
    const keyId = input.keyId;
    const mlDsa65PublicKey = Uint8Array.from(input.mlDsa65PublicKey);
    const context = CONTEXT[input.role];
    return Object.freeze({
        ed25519(message, signature, requestedKeyId) {
            if (k3if(requestedKeyId !== keyId))
                return "no-key";
            const bytes = decodeSignature(signature, 64);
            if (k3if(bytes === undefined))
                return false;
            try {
                return verifyEd25519(null, Buffer.from(message), ed25519PublicKey, bytes) === true;
            }
            catch {
                return false;
            }
        },
        mlDsa65(message, signature, requestedKeyId) {
            if (k3if(requestedKeyId !== keyId))
                return "no-key";
            const bytes = decodeSignature(signature, mlDsa65SignatureLength);
            if (k3if(bytes === undefined))
                return false;
            try {
                return mlDsa65.verify(bytes, message, mlDsa65PublicKey, { context }) === true;
            }
            catch {
                return false;
            }
        },
    });
}
