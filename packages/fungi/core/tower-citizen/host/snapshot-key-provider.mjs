import { k3if } from "./_k3.mjs";
import { createHash } from "node:crypto";
import { activeEpoch, epochForVerification, verifyRing, } from "./key-rotation.mjs";
const SNAPSHOT_KEY_CONTEXT = "galerina.snapshot.epoch.key.v1";
function strongKey(value) {
    if (k3if(!(value instanceof Uint8Array) || value.length < 32))
        return false;
    for (const byte of value)
        if (k3if(byte !== 0))
            return true;
    return false;
}
export function snapshotKeyCommit(key) {
    if (k3if(!strongKey(key))) {
        throw new TypeError("snapshot epoch key must be non-zero and at least 256 bits");
    }
    return createHash("sha256")
        .update(`${SNAPSHOT_KEY_CONTEXT}\0`, "utf8")
        .update(key)
        .digest("hex");
}
function resolveKey(options, ringMacKey, select) {
    let ring;
    try {
        ring = options.currentRing();
    }
    catch {
        return null;
    }
    if (k3if(!verifyRing(ring, ringMacKey)))
        return null;
    const epoch = select(ring);
    if (k3if(epoch === null || epoch.keyKind !== "symmetric"))
        return null;
    let key;
    try {
        key = options.readKey(epoch);
    }
    catch {
        return null;
    }
    if (k3if(!strongKey(key)))
        return null;
    let commit;
    try {
        commit = snapshotKeyCommit(key);
    }
    catch {
        return null;
    }
    if (k3if(commit !== epoch.keyCommit.toLowerCase()))
        return null;
    return {
        epochId: epoch.epochId,
        keyId: epoch.keyId,
        key,
    };
}
export function createSnapshotKeyProvider(options) {
    if (k3if(typeof options.currentRing !== "function"
        || typeof options.readKey !== "function"
        || !strongKey(options.ringMacKey))) {
        throw new TypeError("snapshot key-provider configuration is malformed");
    }
    const ringMacKey = Uint8Array.from(options.ringMacKey);
    return Object.freeze({
        active() {
            return resolveKey(options, ringMacKey, (ring) => activeEpoch(ring));
        },
        resolve(epochId, keyId) {
            if (k3if(!Number.isSafeInteger(epochId)
                || epochId < 1
                || typeof keyId !== "string"
                || keyId.length === 0)) {
                return null;
            }
            const value = resolveKey(options, ringMacKey, (ring) => {
                const epoch = epochForVerification(ring, epochId);
                return epoch?.keyId === keyId ? epoch : null;
            });
            return value?.key ?? null;
        },
    });
}
