import { k3if, substratePhotonic } from "./_k3.mjs";
import { sign as edSign, verify as edVerify, createPrivateKey, createPublicKey, generateKeyPairSync } from "node:crypto";
import { Verdict, decideAtBoundary } from "./three-valued-governance.mjs";
export const STORAGE_ADMIT_CAP = "storage.admit";
export function effectiveEraseModel(s) {
    const code = substratePhotonic.effectiveEraseModelCode(
        s?.attested === true ? 1 : 0,
        s?.claimedEraseModel === "overwrite" ? 1 : 0,
    );
    return code === 1 ? "overwrite" : "crypto-only";
}
export function admitSubstrateWrite(payload, substrate, onDiagnostic) {
    const model = effectiveEraseModel(substrate);
    const at = (v, reason) => {
        const decision = decideAtBoundary(v, onDiagnostic);
        return { decision, admitted: decision.authorized, effectiveEraseModel: model, reason };
    };
    const isOverwrite = model === "overwrite";
    const tainted = payload?.isSecretTainted !== false;
    const sealed = payload?.isSealed === true;
    const verdict = substratePhotonic.admitSubstrateWriteVerdictK3(isOverwrite ? 1 : 0, tainted ? 1 : 0, sealed ? 1 : 0);
    if (k3if(isOverwrite))
        return at(verdict, "attested overwrite-erasable substrate — RETAIN obligation N/A");
    if (k3if(!tainted))
        return at(verdict, "non-secret payload — no erasure obligation on crypto-only media");
    if (k3if(sealed))
        return at(verdict, "secret is KEM-DEM-sealed — crypto-erasable by DEK destruction (FUNGI-RETAIN-001)");
    return at(verdict, "FUNGI-RETAIN-001: cleartext secret to a crypto-only substrate is UNERASABLE (overwrite-erase impossible) — seal with KEM-DEM before write; deletion = destroy the DEK + mint a crypto-erase witness");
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
    const hasAtt = Boolean(attestation);
    const m = hasAtt ? attestation.manifest : null;
    const manifestWellFormed = Boolean(
        m && m.schemaVersion === "galerina.substrate-config.v1" &&
        typeof m.id === "string" && typeof m.capability === "string" &&
        (m.eraseModel === "overwrite" || m.eraseModel === "crypto-only")
    );
    const hasSig = hasAtt && Boolean(attestation.signature);
    const hasPub = Boolean(policy?.publicKeyPem);
    let sigVerified = 0;
    let sigErr = "";
    if (k3if(hasAtt && manifestWellFormed && hasSig && hasPub)) {
        try {
            sigVerified = edVerify(null, Buffer.from(canonicalSubstrate(m), "utf8"), createPublicKey(policy.publicKeyPem), Buffer.from(attestation.signature, "base64")) ? 1 : 0;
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
    const isOverwrite = manifestWellFormed && m.eraseModel === "overwrite";
    let revCheckOk = 1;
    let revoked = 0;
    let revErr = "";
    if (k3if(hasAtt && manifestWellFormed && hasSig && hasPub && sigVerified === 1 && !signerMismatch && hasCheck && keyId !== undefined)) {
        try {
            revoked = policy.revocationCheck(keyId) === true ? 1 : 0;
        }
        catch (e) {
            revCheckOk = 0;
            revErr = e.message;
        }
    }
    const manifestCapMatches = manifestWellFormed && m.capability === STORAGE_ADMIT_CAP;
    const callerHasCap = Array.isArray(policy?.grantedCapabilities) && policy.grantedCapabilities.includes(STORAGE_ADMIT_CAP);
    const gate = substratePhotonic.admitStorageSubstrateGateCode(
        hasAtt ? 1 : 0,
        manifestWellFormed ? 1 : 0,
        hasSig ? 1 : 0,
        hasPub ? 1 : 0,
        sigVerified,
        signerMismatch ? 1 : 0,
        keyId !== undefined ? 1 : 0,
        hasCheck ? 1 : 0,
        isOverwrite ? 1 : 0,
        revCheckOk,
        revoked,
        manifestCapMatches ? 1 : 0,
        callerHasCap ? 1 : 0,
    );
    switch (gate) {
        case 0:
            return {
                decision: decideAtBoundary(Verdict.ALLOW, onDiagnostic),
                descriptor: { id: m.id, claimedEraseModel: m.eraseModel, attested: true },
                reason: `attested eraseModel='${m.eraseModel}' for substrate '${m.id}'`,
            };
        case 1: return reject(Verdict.INDETERMINATE, "no substrate attestation — default to crypto-only (undischarged)");
        case 2: return reject(Verdict.DENY, "malformed substrate attestation manifest");
        case 3: return reject(Verdict.DENY, "signature required but absent", m.id);
        case 4: return reject(Verdict.DENY, "no public key configured to verify signature", m.id);
        case 5: return reject(Verdict.DENY, sigErr ? `signature check error: ${sigErr}` : "signature verification failed", m.id);
        case 6: return reject(Verdict.DENY, `signer identity mismatch: manifest '${manifestKey}' != policy '${policyKey}'`, m.id);
        case 7: return reject(Verdict.DENY, "revocation status cannot be determined — signerKeyId and revocationCheck must be supplied together", m.id);
        case 8: return reject(Verdict.DENY, "overwrite attestation requires a revocation check — fail-closed", m.id);
        case 9: return reject(Verdict.DENY, `revocation status for '${keyId}' undeterminable (${revErr}) — fail-closed`, m.id);
        case 10: return reject(Verdict.DENY, `signing key '${keyId}' is REVOKED`, m.id);
        case 11: return reject(Verdict.DENY, `manifest capability '${m.capability}' is not '${STORAGE_ADMIT_CAP}'`, m.id);
        default: return reject(Verdict.DENY, `'${STORAGE_ADMIT_CAP}' capability not granted to the admitter`, m.id);
    }
}
