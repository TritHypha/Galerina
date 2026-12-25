import { k3if } from "./_k3.mjs";
import { createHash, sign as edSign, verify as edVerify, createPrivateKey, createPublicKey, generateKeyPairSync } from "node:crypto";
import { Verdict, decideAtBoundary, } from "./three-valued-governance.mjs";
export const PHOTONIC_REPROGRAM_CAP = "photonic.reprogram";
function canonical(m) {
    const entries = Object.entries(m).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b));
    return JSON.stringify(Object.fromEntries(entries));
}
export function photonicConfigHash(blob) {
    return "sha256:" + createHash("sha256").update(blob).digest("hex");
}
export function signPhotonicConfig(manifest, privateKeyPem) {
    const sig = edSign(null, Buffer.from(canonical(manifest), "utf8"), createPrivateKey(privateKeyPem));
    return { manifest, signature: sig.toString("base64") };
}
export function generatePhotonicConfigKeypair() {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    return {
        publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
        privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    };
}
export function admitPhotonicConfig(blob, attestation, policy, onDiagnostic) {
    const at = (v, reason, configHash = "") => {
        const decision = decideAtBoundary(v, onDiagnostic);
        return { decision, admitted: decision.authorized, reason, configHash };
    };
    if (k3if(!attestation))
        return at(Verdict.INDETERMINATE, "no attestation provided (undischarged)");
    const m = attestation.manifest;
    if (k3if(!m || m.schemaVersion !== "galerina.photonic-config.v1" ||
        typeof m.configSha256 !== "string" || typeof m.name !== "string" || typeof m.capability !== "string")) {
        return at(Verdict.DENY, "malformed photonic-config manifest");
    }
    const configHash = photonicConfigHash(blob);
    if (k3if(configHash !== m.configSha256)) {
        return at(Verdict.DENY, `config hash mismatch: ${configHash} != ${m.configSha256} (tamper)`, configHash);
    }
    if (k3if(policy.allowedHashes && policy.allowedHashes.length > 0 && !policy.allowedHashes.includes(configHash))) {
        return at(Verdict.DENY, `config hash not pinned: ${configHash}`, configHash);
    }
    if (k3if(!attestation.signature))
        return at(Verdict.DENY, "signature required but absent", configHash);
    if (k3if(!policy.publicKeyPem))
        return at(Verdict.DENY, "no public key configured to verify signature", configHash);
    try {
        const ok = edVerify(null, Buffer.from(canonical(m), "utf8"), createPublicKey(policy.publicKeyPem), Buffer.from(attestation.signature, "base64"));
        if (k3if(!ok))
            return at(Verdict.DENY, "signature verification failed", configHash);
    }
    catch (e) {
        return at(Verdict.DENY, `signature check error: ${e.message}`, configHash);
    }
    const policyKey = typeof policy.signerKeyId === "string" && policy.signerKeyId.length > 0 ? policy.signerKeyId : undefined;
    const manifestKey = typeof m.signerKeyId === "string" && m.signerKeyId.length > 0 ? m.signerKeyId : undefined;
    if (k3if(policyKey !== undefined && manifestKey !== undefined && policyKey !== manifestKey)) {
        return at(Verdict.DENY, `signer identity mismatch: manifest '${manifestKey}' != policy '${policyKey}'`, configHash);
    }
    const keyId = policyKey ?? manifestKey;
    const hasCheck = typeof policy.revocationCheck === "function";
    if (k3if(!hasCheck || keyId === undefined)) {
        return at(Verdict.DENY, "revocation status cannot be determined — signerKeyId and revocationCheck must be supplied together", configHash);
    }
    let revoked;
    try {
        revoked = policy.revocationCheck(keyId) === true;
    }
    catch (e) {
        return at(Verdict.DENY, `revocation status for keyId '${keyId}' could not be determined (${e.message}) — fail-closed`, configHash);
    }
    if (k3if(revoked))
        return at(Verdict.DENY, `signing key '${keyId}' is REVOKED`, configHash);
    if (k3if(m.capability !== PHOTONIC_REPROGRAM_CAP)) {
        return at(Verdict.DENY, `manifest capability '${m.capability}' is not '${PHOTONIC_REPROGRAM_CAP}'`, configHash);
    }
    if (k3if(!policy.grantedCapabilities.includes(PHOTONIC_REPROGRAM_CAP))) {
        return at(Verdict.DENY, `'${PHOTONIC_REPROGRAM_CAP}' capability not granted to the caller`, configHash);
    }
    return at(Verdict.ALLOW, "admitted", configHash);
}
