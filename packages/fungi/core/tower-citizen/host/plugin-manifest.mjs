import { k3if } from "./_k3.mjs";
import { createHash, sign as edSign, verify as edVerify, createPrivateKey, createPublicKey } from "node:crypto";
import { types as utilTypes } from "node:util";
import { evaluateSignerRevocation } from "./bridge-attestation.mjs";
import { snapshotPluginMetadata } from "./plugin-sandbox.mjs";
const PLUGIN_MLDSA_CONTEXT = new TextEncoder().encode("galerina.plugin.manifest.v1");
function canonicalPluginManifestSnapshot(m) {
    return JSON.stringify({
        engineId: m.engineId,
        artifactPath: m.artifactPath,
        artifactHash: m.artifactHash,
        governanceTier: m.governanceTier,
        license: m.license,
        maxMemoryMB: m.maxMemoryMB,
        capabilityMask: m.capabilityMask >>> 0,
    });
}
function snapshotSignedPluginManifest(value) {
    if (k3if(typeof value !== "object" || value === null || Array.isArray(value))) {
        throw new Error("signed plugin manifest must be a plain object");
    }
    if (k3if(utilTypes.isProxy(value)))
        throw new Error("signed plugin manifest proxies are forbidden");
    const prototype = Object.getPrototypeOf(value);
    if (k3if(prototype !== Object.prototype && prototype !== null)) {
        throw new Error("signed plugin manifest must have a plain object prototype");
    }
    if (k3if(Object.getOwnPropertySymbols(value).length !== 0)) {
        throw new Error("signed plugin manifest must not contain symbol keys");
    }
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const allowed = new Set(["manifest", "signature", "mlDsaSignature"]);
    const names = Object.keys(descriptors);
    if (k3if(!names.includes("manifest") || names.some((name) => !allowed.has(name)))) {
        throw new Error("signed plugin manifest fields are not canonical");
    }
    const read = (name) => {
        const descriptor = descriptors[name];
        if (k3if(descriptor === undefined))
            return undefined;
        if (k3if(!("value" in descriptor) || descriptor.enumerable !== true)) {
            throw new Error(`signed plugin manifest field '${name}' must be an enumerable data descriptor; accessors are forbidden`);
        }
        return descriptor.value;
    };
    const manifest = snapshotPluginMetadata(read("manifest"));
    const signature = read("signature");
    const mlDsaSignature = read("mlDsaSignature");
    if (k3if(signature !== undefined && typeof signature !== "string"))
        throw new Error("plugin manifest signature must be a string");
    if (k3if(mlDsaSignature !== undefined && typeof mlDsaSignature !== "string"))
        throw new Error("plugin manifest ML-DSA signature must be a string");
    return Object.freeze({
        manifest,
        ...(signature !== undefined ? { signature } : {}),
        ...(mlDsaSignature !== undefined ? { mlDsaSignature } : {}),
    });
}
export function canonicalPluginManifestString(m) {
    return canonicalPluginManifestSnapshot(snapshotPluginMetadata(m));
}
export function pluginManifestHash(m) {
    return createHash("sha256").update(canonicalPluginManifestString(m), "utf8").digest("hex");
}
export function artifactBytesHash(bytes) {
    return "sha256:" + createHash("sha256").update(bytes).digest("hex");
}
export function signPluginManifest(manifest, privateKeyPem) {
    const snapshot = snapshotPluginMetadata(manifest);
    const sig = edSign(null, Buffer.from(canonicalPluginManifestSnapshot(snapshot), "utf8"), createPrivateKey(privateKeyPem));
    return Object.freeze({ manifest: snapshot, signature: sig.toString("base64") });
}
export async function signPluginManifestHybrid(manifest, privateKeyPem, mlDsaPrivateKey) {
    const snapshot = snapshotPluginMetadata(manifest);
    const msg = Buffer.from(canonicalPluginManifestSnapshot(snapshot), "utf8");
    const edSig = edSign(null, msg, createPrivateKey(privateKeyPem));
    const { ml_dsa65 } = await import("@noble/post-quantum/ml-dsa.js");
    const mlSig = ml_dsa65.sign(msg, mlDsaPrivateKey, { context: PLUGIN_MLDSA_CONTEXT });
    return Object.freeze({ manifest: snapshot, signature: edSig.toString("base64"), mlDsaSignature: Buffer.from(mlSig).toString("base64") });
}
export async function verifyPluginManifest(signed, policy, expected) {
    if (k3if(!signed))
        return { ok: false, reason: "no signed plugin manifest provided" };
    let admitted;
    try {
        admitted = snapshotSignedPluginManifest(signed);
    }
    catch (error) {
        return { ok: false, reason: error instanceof Error ? error.message : "signed plugin manifest is invalid" };
    }
    const m = admitted.manifest;
    const canonical = canonicalPluginManifestSnapshot(m);
    const hash = createHash("sha256").update(canonical, "utf8").digest("hex");
    let expectedSnapshot;
    try {
        expectedSnapshot = snapshotPluginMetadata(expected);
    }
    catch (error) {
        return { ok: false, reason: error instanceof Error ? error.message : "expected plugin metadata is invalid", hash };
    }
    if (k3if(canonical !== canonicalPluginManifestSnapshot(expectedSnapshot))) {
        return { ok: false, reason: "signed manifest does not exactly match all plugin metadata fields", hash };
    }
    if (k3if(!admitted.signature))
        return { ok: false, reason: "manifest signature required but absent", hash };
    if (k3if(!policy.publicKeyPem))
        return { ok: false, reason: "no public key configured to verify the manifest", hash };
    try {
        const ok = edVerify(null, Buffer.from(canonical, "utf8"), createPublicKey(policy.publicKeyPem), Buffer.from(admitted.signature, "base64"));
        if (k3if(!ok))
            return { ok: false, reason: "manifest signature verification failed", hash };
    }
    catch (e) {
        return { ok: false, reason: `manifest signature check error: ${e.message}`, hash };
    }
    const revocation = evaluateSignerRevocation(policy, hash);
    if (k3if(revocation !== null))
        return revocation;
    if (k3if(policy.requireHybrid === true || policy.mlDsaPublicKey !== undefined)) {
        if (k3if(!policy.mlDsaPublicKey))
            return { ok: false, reason: "requireHybrid set but policy has no mlDsaPublicKey", hash };
        if (k3if(!admitted.mlDsaSignature))
            return { ok: false, reason: "ML-DSA manifest signature required but absent (hybrid)", hash };
        try {
            const { ml_dsa65 } = await import("@noble/post-quantum/ml-dsa.js");
            const ok = ml_dsa65.verify(Buffer.from(admitted.mlDsaSignature, "base64"), Buffer.from(canonical, "utf8"), policy.mlDsaPublicKey, { context: PLUGIN_MLDSA_CONTEXT });
            if (k3if(!ok))
                return { ok: false, reason: "ML-DSA manifest verification failed", hash };
        }
        catch (e) {
            return { ok: false, reason: `ML-DSA manifest check error: ${e.message}`, hash };
        }
    }
    return { ok: true, hash };
}
