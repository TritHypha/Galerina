import { k3if } from "./_k3.mjs";
import { createHash, sign as edSign, verify as edVerify, createPrivateKey, createPublicKey } from "node:crypto";
import { evaluateSignerRevocation } from "./bridge-attestation.mjs";
const CAP_MLDSA_CONTEXT = new TextEncoder().encode("galerina.capability.grant.v1");
export function canonicalGrantString(g) {
    return JSON.stringify({ engineId: g.engineId, capabilityMask: g.capabilityMask >>> 0, grantId: g.grantId ?? null });
}
export function capabilityGrantHash(g) {
    return createHash("sha256").update(canonicalGrantString(g), "utf8").digest("hex");
}
export function signCapabilityGrant(grant, privateKeyPem) {
    const sig = edSign(null, Buffer.from(canonicalGrantString(grant), "utf8"), createPrivateKey(privateKeyPem));
    return { grant, signature: sig.toString("base64") };
}
export async function signCapabilityGrantHybrid(grant, privateKeyPem, mlDsaPrivateKey) {
    const msg = Buffer.from(canonicalGrantString(grant), "utf8");
    const edSig = edSign(null, msg, createPrivateKey(privateKeyPem));
    const { ml_dsa65 } = await import("@noble/post-quantum/ml-dsa.js");
    const mlSig = ml_dsa65.sign(msg, mlDsaPrivateKey, { context: CAP_MLDSA_CONTEXT });
    return { grant, signature: edSig.toString("base64"), mlDsaSignature: Buffer.from(mlSig).toString("base64") };
}
function ownSignedGrant(signed) {
    const raw = signed.grant;
    const grant = Object.freeze({
        engineId: String(raw.engineId ?? ""),
        capabilityMask: Number(raw.capabilityMask) >>> 0,
        ...(typeof raw.grantId === "string" && raw.grantId.length > 0 ? { grantId: String(raw.grantId) } : {}),
    });
    return Object.freeze({
        grant,
        ...(typeof signed.signature === "string" ? { signature: String(signed.signature) } : {}),
        ...(typeof signed.mlDsaSignature === "string" ? { mlDsaSignature: String(signed.mlDsaSignature) } : {}),
    });
}
export async function verifyCapabilityGrant(signed, policy, expectedEngineId) {
    if (k3if(!signed || !signed.grant))
        return { ok: false, reason: "no capability grant provided" };
    const owned = ownSignedGrant(signed);
    const g = owned.grant;
    const preimage = canonicalGrantString(g);
    const hash = capabilityGrantHash(g);
    if (k3if(typeof g.engineId !== "string" || g.engineId !== expectedEngineId)) {
        return { ok: false, reason: `grant engineId mismatch (grant='${g.engineId}', expected='${expectedEngineId}')`, hash };
    }
    if (k3if(!Number.isInteger(g.capabilityMask) || g.capabilityMask < 0 || g.capabilityMask > 0xffffffff)) {
        return { ok: false, reason: "grant capabilityMask must be an unsigned 32-bit integer", hash };
    }
    if (k3if(!owned.signature))
        return { ok: false, reason: "grant signature required but absent", hash };
    if (k3if(!policy.publicKeyPem))
        return { ok: false, reason: "no public key configured to verify the grant", hash };
    try {
        const ok = edVerify(null, Buffer.from(preimage, "utf8"), createPublicKey(policy.publicKeyPem), Buffer.from(owned.signature, "base64"));
        if (k3if(!ok))
            return { ok: false, reason: "grant signature verification failed", hash };
    }
    catch (e) {
        return { ok: false, reason: `grant signature check error: ${e.message}`, hash };
    }
    const revocation = evaluateSignerRevocation(policy, hash);
    if (k3if(revocation !== null))
        return revocation;
    if (k3if(policy.requireHybrid === true || policy.mlDsaPublicKey !== undefined)) {
        if (k3if(!policy.mlDsaPublicKey))
            return { ok: false, reason: "requireHybrid set but policy has no mlDsaPublicKey", hash };
        if (k3if(!owned.mlDsaSignature))
            return { ok: false, reason: "ML-DSA grant signature required but absent (hybrid)", hash };
        try {
            const { ml_dsa65 } = await import("@noble/post-quantum/ml-dsa.js");
            const ok = ml_dsa65.verify(Buffer.from(owned.mlDsaSignature, "base64"), Buffer.from(preimage, "utf8"), policy.mlDsaPublicKey, { context: CAP_MLDSA_CONTEXT });
            if (k3if(!ok))
                return { ok: false, reason: "ML-DSA grant verification failed", hash };
        }
        catch (e) {
            return { ok: false, reason: `ML-DSA grant check error: ${e.message}`, hash };
        }
    }
    return { ok: true, hash, capabilityMask: g.capabilityMask };
}
