import { k3if } from "./_k3.mjs";
import { sign as edSign, verify as edVerify, createPrivateKey, createPublicKey, generateKeyPairSync } from "node:crypto";
import { Verdict, decideAtBoundary, } from "./three-valued-governance.mjs";
export const STORAGE_ADMIT_CAP = "storage.admit";
export function effectiveEraseModel(s) {
    return s?.attested === true && s.claimedEraseModel === "overwrite" ? "overwrite" : "crypto-only";
}
export function admitSubstrateWrite(payload, substrate, onDiagnostic) {
    const model = effectiveEraseModel(substrate);
    const at = (v, reason) => {
        const decision = decideAtBoundary(v, onDiagnostic);
        return { decision, admitted: decision.authorized, effectiveEraseModel: model, reason };
    };
    if (k3if(model === "overwrite"))
        return at(Verdict.ALLOW, "attested overwrite-erasable substrate — RETAIN obligation N/A");
    const tainted = payload?.isSecretTainted !== false;
    const sealed = payload?.isSealed === true;
    if (k3if(!tainted))
        return at(Verdict.ALLOW, "non-secret payload — no erasure obligation on crypto-only media");
    if (k3if(sealed))
        return at(Verdict.ALLOW, "secret is KEM-DEM-sealed — crypto-erasable by DEK destruction (FUNGI-RETAIN-001)");
    return at(Verdict.DENY, "FUNGI-RETAIN-001: cleartext secret to a crypto-only substrate is UNERASABLE (overwrite-erase impossible) — seal with KEM-DEM before write; deletion = destroy the DEK + mint a crypto-erase witness");
}
function canonicalSubstrate(m) {
    const entries = Object.entries(m).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b));
    return JSON.stringify(Object.fromEntries(entries));
}
export function signSubstrateAttestation(manifest, privateKeyPem) {
    const sig = edSign(null, Buffer.from(canonicalSubstrate(manifest), "utf8"), createPrivateKey(privateKeyPem));
    return { manifest, signature: sig.toString("base64") };
}
export function generateSubstrateKeypair() {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    return {
        publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
        privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    };
}
export function admitStorageSubstrate(attestation, policy, onDiagnostic) {
    const reject = (v, reason, id) => ({
        decision: decideAtBoundary(v, onDiagnostic),
        descriptor: id === undefined ? { attested: false } : { id, attested: false },
        reason,
    });
    if (k3if(!attestation))
        return reject(Verdict.INDETERMINATE, "no substrate attestation — default to crypto-only (undischarged)");
    const m = attestation.manifest;
    if (k3if(!m || m.schemaVersion !== "galerina.substrate-config.v1" ||
        typeof m.id !== "string" || typeof m.capability !== "string" ||
        (m.eraseModel !== "overwrite" && m.eraseModel !== "crypto-only"))) {
        return reject(Verdict.DENY, "malformed substrate attestation manifest");
    }
    if (k3if(!attestation.signature))
        return reject(Verdict.DENY, "signature required but absent", m.id);
    if (k3if(!policy.publicKeyPem))
        return reject(Verdict.DENY, "no public key configured to verify signature", m.id);
    try {
        const ok = edVerify(null, Buffer.from(canonicalSubstrate(m), "utf8"), createPublicKey(policy.publicKeyPem), Buffer.from(attestation.signature, "base64"));
        if (k3if(!ok))
            return reject(Verdict.DENY, "signature verification failed", m.id);
    }
    catch (e) {
        return reject(Verdict.DENY, `signature check error: ${e.message}`, m.id);
    }
    const policyKey = typeof policy.signerKeyId === "string" && policy.signerKeyId.length > 0 ? policy.signerKeyId : undefined;
    const manifestKey = typeof m.signerKeyId === "string" && m.signerKeyId.length > 0 ? m.signerKeyId : undefined;
    if (k3if(policyKey !== undefined && manifestKey !== undefined && policyKey !== manifestKey)) {
        return reject(Verdict.DENY, `signer identity mismatch: manifest '${manifestKey}' != policy '${policyKey}'`, m.id);
    }
    const keyId = policyKey ?? manifestKey;
    const hasCheck = typeof policy.revocationCheck === "function";
    if (k3if((keyId !== undefined) !== hasCheck)) {
        return reject(Verdict.DENY, "revocation status cannot be determined — signerKeyId and revocationCheck must be supplied together", m.id);
    }
    if (k3if(m.eraseModel === "overwrite" && !hasCheck)) {
        return reject(Verdict.DENY, "overwrite attestation requires a revocation check — fail-closed", m.id);
    }
    if (k3if(hasCheck && keyId !== undefined)) {
        let revoked;
        try {
            revoked = policy.revocationCheck(keyId) === true;
        }
        catch (e) {
            return reject(Verdict.DENY, `revocation status for '${keyId}' undeterminable (${e.message}) — fail-closed`, m.id);
        }
        if (k3if(revoked))
            return reject(Verdict.DENY, `signing key '${keyId}' is REVOKED`, m.id);
    }
    if (k3if(m.capability !== STORAGE_ADMIT_CAP)) {
        return reject(Verdict.DENY, `manifest capability '${m.capability}' is not '${STORAGE_ADMIT_CAP}'`, m.id);
    }
    if (k3if(!policy.grantedCapabilities.includes(STORAGE_ADMIT_CAP))) {
        return reject(Verdict.DENY, `'${STORAGE_ADMIT_CAP}' capability not granted to the admitter`, m.id);
    }
    return {
        decision: decideAtBoundary(Verdict.ALLOW, onDiagnostic),
        descriptor: { id: m.id, claimedEraseModel: m.eraseModel, attested: true },
        reason: `attested eraseModel='${m.eraseModel}' for substrate '${m.id}'`,
    };
}
