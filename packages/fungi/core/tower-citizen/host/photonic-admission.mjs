import { k3if, substratePhotonic } from "./_k3.mjs";
import { createHash, sign as edSign, verify as edVerify, createPrivateKey, createPublicKey, generateKeyPairSync } from "node:crypto";
import { Verdict, decideAtBoundary } from "./three-valued-governance.mjs";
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
    const hasAtt = Boolean(attestation);
    const m = hasAtt ? attestation.manifest : null;
    const manifestWellFormed = Boolean(
        m && m.schemaVersion === "galerina.photonic-config.v1" &&
        typeof m.configSha256 === "string" && typeof m.name === "string" && typeof m.capability === "string"
    );
    const configHash = manifestWellFormed ? photonicConfigHash(blob) : "";
    const hashMatches = manifestWellFormed && configHash === m.configSha256;
    const hashPinned = !policy?.allowedHashes || policy.allowedHashes.length === 0 || policy.allowedHashes.includes(configHash);
    const hasSig = hasAtt && Boolean(attestation.signature);
    const hasPub = Boolean(policy?.publicKeyPem);
    let sigVerified = 0;
    let sigErr = "";
    if (k3if(hasAtt && manifestWellFormed && hashMatches && hashPinned && hasSig && hasPub)) {
        try {
            sigVerified = edVerify(null, Buffer.from(canonical(m), "utf8"), createPublicKey(policy.publicKeyPem), Buffer.from(attestation.signature, "base64")) ? 1 : 0;
        }
        catch (e) {
            sigErr = e.message;
            sigVerified = 0;
        }
    }
    const policyKey = typeof policy?.signerKeyId === "string" && policy.signerKeyId.length > 0 ? policy.signerKeyId : undefined;
    const manifestKey = manifestWellFormed && typeof m.signerKeyId === "string" && m.signerKeyId.length > 0 ? m.signerKeyId : undefined;
    const signerMismatch = policyKey !== undefined && manifestKey !== undefined && policyKey !== manifestKey;
    const keyId = policyKey ?? manifestKey;
    const hasCheck = typeof policy?.revocationCheck === "function";
    const hasKeyIdAndCheck = hasCheck && keyId !== undefined;
    let revCheckOk = 1;
    let revoked = 0;
    let revErr = "";
    if (k3if(hasAtt && manifestWellFormed && hashMatches && hashPinned && hasSig && hasPub && sigVerified === 1 && !signerMismatch && hasKeyIdAndCheck)) {
        try {
            revoked = policy.revocationCheck(keyId) === true ? 1 : 0;
        }
        catch (e) {
            revCheckOk = 0;
            revErr = e.message;
        }
    }
    const manifestCapMatches = manifestWellFormed && m.capability === PHOTONIC_REPROGRAM_CAP;
    const callerHasCap = Array.isArray(policy?.grantedCapabilities) && policy.grantedCapabilities.includes(PHOTONIC_REPROGRAM_CAP);
    const gate = substratePhotonic.admitPhotonicConfigGateCode(
        hasAtt ? 1 : 0,
        manifestWellFormed ? 1 : 0,
        hashMatches ? 1 : 0,
        hashPinned ? 1 : 0,
        hasSig ? 1 : 0,
        hasPub ? 1 : 0,
        sigVerified,
        signerMismatch ? 1 : 0,
        hasKeyIdAndCheck ? 1 : 0,
        revCheckOk,
        revoked,
        manifestCapMatches ? 1 : 0,
        callerHasCap ? 1 : 0,
    );
    switch (gate) {
        case 0: return at(Verdict.ALLOW, "admitted", configHash);
        case 1: return at(Verdict.INDETERMINATE, "no attestation provided (undischarged)");
        case 2: return at(Verdict.DENY, "malformed photonic-config manifest");
        case 3: return at(Verdict.DENY, `config hash mismatch: ${configHash} != ${m.configSha256} (tamper)`, configHash);
        case 4: return at(Verdict.DENY, `config hash not pinned: ${configHash}`, configHash);
        case 5: return at(Verdict.DENY, "signature required but absent", configHash);
        case 6: return at(Verdict.DENY, "no public key configured to verify signature", configHash);
        case 7: return at(Verdict.DENY, sigErr ? `signature check error: ${sigErr}` : "signature verification failed", configHash);
        case 8: return at(Verdict.DENY, `signer identity mismatch: manifest '${manifestKey}' != policy '${policyKey}'`, configHash);
        case 9: return at(Verdict.DENY, "revocation status cannot be determined — signerKeyId and revocationCheck must be supplied together", configHash);
        case 10: return at(Verdict.DENY, `revocation status for keyId '${keyId}' could not be determined (${revErr}) — fail-closed`, configHash);
        case 11: return at(Verdict.DENY, `signing key '${keyId}' is REVOKED`, configHash);
        case 12: return at(Verdict.DENY, `manifest capability '${m.capability}' is not '${PHOTONIC_REPROGRAM_CAP}'`, configHash);
        default: return at(Verdict.DENY, `'${PHOTONIC_REPROGRAM_CAP}' capability not granted to the caller`, configHash);
    }
}
