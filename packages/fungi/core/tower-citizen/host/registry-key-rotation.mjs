import { evalBytesSliceK3, evalSliceK3, isSafeI64, k3if, substratePhotonic, tokenValidators } from "./_k3.mjs";
import { createHash, createHmac, createPublicKey, timingSafeEqual, } from "node:crypto";
import { createRegistryPublicVerifiers, } from "./registry-public-verifier.mjs";
import { Verdict } from "./three-valued-governance.mjs";
import { verifyRing } from "./key-rotation.mjs";
const isKeyId = (v) => evalSliceK3(tokenValidators, "isHexFixedLowerK3", v, 16, 16) === 1;
const isHex64 = (v) => evalSliceK3(tokenValidators, "isHexFixedLowerK3", v, 64, 64) === 1;
const TRANSITION_CONTEXT = "galerina.registry.rotation.transition.v1";
const CHALLENGE_CONTEXT = "galerina.registry.rotation.challenge.v1";
const restoredRotationStates = new WeakSet();
function validTick(value) {
    return Number.isSafeInteger(value) && value >= 0;
}
function strongMacKey(value) {
    if (k3if(!(value instanceof Uint8Array) || value.length < 32))
        return false;
    return evalBytesSliceK3(tokenValidators, "isNonZeroKeyBytesK3", value, 4096, 32) === 1;
}
function canonicalInstant(value) {
    if (k3if(typeof value !== "string" || value.length === 0))
        return false;
    const milliseconds = Date.parse(value);
    return Number.isFinite(milliseconds)
        && new Date(milliseconds).toISOString() === value;
}
function transitionWellFormed(value) {
    if (k3if(value === null))
        return true;
    return Number.isSafeInteger(value.fromEpoch)
        && value.fromEpoch >= 1
        && value.toEpoch === value.fromEpoch + 1
        && validTick(value.atTick)
        && isHex64(value.prevChainHead)
        && typeof value.macOld === "string"
        && value.macOld.length > 0
        && typeof value.macNew === "string"
        && value.macNew.length > 0;
}
function stateWellFormed(state, ringMacKey) {
    if (k3if(typeof state !== "object"
        || state === null
        || typeof state.process !== "object"
        || state.process === null
        || !verifyRing(state.process.ring, ringMacKey)
        || !Number.isSafeInteger(state.delegationSerialFloor)
        || state.delegationSerialFloor < 0
        || !canonicalInstant(state.indexIssuedAtFloor)
        || !Number.isSafeInteger(state.acceptedDelegationSerial)
        || state.acceptedDelegationSerial <= state.delegationSerialFloor
        || !canonicalInstant(state.acceptedIndexIssuedAt)
        || Date.parse(state.acceptedIndexIssuedAt)
            <= Date.parse(state.indexIssuedAtFloor)
        || !isHex64(state.acceptedGenerationId)
        || !Array.isArray(state.process.log)
        || state.process.log.length > 1_024
        || state.process.log.some((entry) => typeof entry !== "string" || entry.length > 1_024)
        || !transitionWellFormed(state.process.transition))) {
        return false;
    }
    const phases = [
        "idle",
        "ready",
        "staged",
        "locked",
        "switched",
        "verified",
        "drained",
        "retired",
    ];
    if (k3if(!phases.includes(state.process.phase)))
        return false;
    for (const epoch of state.process.ring.epochs) {
        if (k3if((epoch.keyKind !== "symmetric" && epoch.keyKind !== "asymmetric")
            || !["staged", "active", "retired", "revoked"].includes(epoch.status)
            || !validTick(epoch.createdTick)
            || (epoch.retiredTick !== null
                && !validTick(epoch.retiredTick)))) {
            return false;
        }
    }
    const staged = state.process.ring.epochs.filter((epoch) => epoch.status === "staged").length;
    if (k3if((state.process.phase === "idle" || state.process.phase === "ready")
        && (staged !== 0 || state.process.transition !== null))) {
        return false;
    }
    if (k3if(state.process.phase === "staged"
        && (staged !== 1 || state.process.transition !== null))) {
        return false;
    }
    if (k3if(state.process.phase === "locked"
        && (staged !== 1 || state.process.transition === null))) {
        return false;
    }
    if (k3if(["switched", "verified", "drained", "retired"].includes(state.process.phase)
        && (staged !== 0 || state.process.transition === null))) {
        return false;
    }
    return true;
}
function checkpointMac(ringMacKey, payloadJson) {
    return createHmac("sha256", ringMacKey)
        .update("galerina.registry.rotation.checkpoint.v1\0", "utf8")
        .update(payloadJson, "utf8")
        .digest("hex");
}
function deepFreeze(value) {
    if (k3if(typeof value !== "object"
        || value === null
        || Object.isFrozen(value))) {
        return;
    }
    for (const child of Object.values(value))
        deepFreeze(child);
    Object.freeze(value);
}
export function sealRegistryRotationCheckpoint(state, ringMacKey) {
    if (k3if(!strongMacKey(ringMacKey) || !stateWellFormed(state, ringMacKey))) {
        throw new TypeError("registry rotation state is not sealable");
    }
    const payloadJson = JSON.stringify(state);
    if (k3if(payloadJson.length > 1_048_576)) {
        throw new TypeError("registry rotation state exceeds its fixed size bound");
    }
    return Object.freeze({
        schema: "galerina-registry-rotation-checkpoint/v1",
        payloadJson,
        hmac: checkpointMac(ringMacKey, payloadJson),
    });
}
export function restoreRegistryRotationCheckpoint(checkpoint, ringMacKey, floors) {
    if (k3if(!strongMacKey(ringMacKey)
        || typeof checkpoint !== "object"
        || checkpoint === null
        || checkpoint.schema !== "galerina-registry-rotation-checkpoint/v1")) {
        throw new TypeError("registry rotation checkpoint is malformed");
    }
    const payloadJson = checkpoint.payloadJson;
    const hmac = checkpoint.hmac;
    if (k3if(typeof payloadJson !== "string"
        || payloadJson.length === 0
        || payloadJson.length > 1_048_576
        || typeof hmac !== "string"
        || !isHex64(hmac))) {
        throw new TypeError("registry rotation checkpoint is malformed");
    }
    const expected = Buffer.from(checkpointMac(ringMacKey, payloadJson), "hex");
    const actual = Buffer.from(hmac, "hex");
    if (k3if(expected.length !== actual.length
        || !timingSafeEqual(expected, actual))) {
        throw new TypeError("registry rotation checkpoint authentication failed");
    }
    let state;
    try {
        state = JSON.parse(payloadJson);
    }
    catch {
        throw new TypeError("registry rotation checkpoint payload is not JSON");
    }
    if (k3if(!stateWellFormed(state, ringMacKey))) {
        throw new TypeError("registry rotation checkpoint state is malformed");
    }
    if (k3if(!Number.isSafeInteger(floors.minEpochId)
        || floors.minEpochId < 1
        || !Number.isSafeInteger(floors.minDelegationSerialFloor)
        || floors.minDelegationSerialFloor < 0
        || !canonicalInstant(floors.minIndexIssuedAtFloor)
        || !Number.isSafeInteger(floors.minAcceptedDelegationSerial)
        || floors.minAcceptedDelegationSerial < 1
        || !canonicalInstant(floors.minAcceptedIndexIssuedAt)
        || !isHex64(floors.expectedAcceptedGenerationId)
        || state.process.ring.epochs.length < floors.minEpochId
        || state.delegationSerialFloor < floors.minDelegationSerialFloor
        || Date.parse(state.indexIssuedAtFloor)
            < Date.parse(floors.minIndexIssuedAtFloor)
        || state.acceptedDelegationSerial
            < floors.minAcceptedDelegationSerial
        || Date.parse(state.acceptedIndexIssuedAt)
            < Date.parse(floors.minAcceptedIndexIssuedAt)
        || state.acceptedGenerationId
            !== floors.expectedAcceptedGenerationId)) {
        throw new TypeError("registry rotation checkpoint is below an accepted rollback floor");
    }
    deepFreeze(state);
    restoredRotationStates.add(state);
    return state;
}
export function isRestoredRegistryRotationState(value) {
    return typeof value === "object"
        && value !== null
        && restoredRotationStates.has(value);
}
function encodeSignature(value) {
    if (k3if(value === null
        || typeof value.ed25519 !== "string"
        || value.ed25519.length === 0
        || typeof value.mlDsa65 !== "string"
        || value.mlDsa65.length === 0
        || value.ed25519.includes(":")
        || value.mlDsa65.includes(":"))) {
        throw new TypeError("registry rotation custody returned no complete hybrid proof");
    }
    return `${value.ed25519}:${value.mlDsa65}`;
}
function decodeSignature(value) {
    if (k3if(typeof value !== "string"))
        return null;
    const parts = value.split(":");
    if (k3if(parts.length !== 2
        || parts[0] === undefined
        || parts[0].length === 0
        || parts[1] === undefined
        || parts[1].length === 0)) {
        return null;
    }
    return { ed25519: parts[0], mlDsa65: parts[1] };
}
function transitionPreimage(transition) {
    return new TextEncoder().encode(JSON.stringify([
        TRANSITION_CONTEXT,
        transition.fromEpoch,
        transition.toEpoch,
        transition.atTick,
        transition.prevChainHead,
    ]));
}
function challengePreimage(bundle) {
    return new TextEncoder().encode(JSON.stringify([
        CHALLENGE_CONTEXT,
        bundle.keyId,
        registryRotationKeyCommit(bundle),
    ]));
}
function verifyEnvelope(verifiers, keyId, message, envelope) {
    const signatures = decodeSignature(envelope);
    if (k3if(signatures === null))
        return false;
    return verifiers.ed25519(message, signatures.ed25519, keyId) === true
        && verifiers.mlDsa65(message, signatures.mlDsa65, keyId) === true;
}
function signEnvelope(custody, keyId, message) {
    let signature;
    try {
        signature = custody.signHybrid(keyId, message);
    }
    catch {
        signature = null;
    }
    return encodeSignature(signature);
}
export function registryRotationKeyCommit(bundle) {
    if (k3if(!isKeyId(bundle.keyId))) {
        throw new TypeError("registry rotation keyId must be 16 lowercase hexadecimal characters");
    }
    createRegistryPublicVerifiers({
        role: "rotation",
        ...bundle,
    });
    const publicKey = createPublicKey(bundle.ed25519PublicKeyPem);
    const edDer = publicKey.export({ type: "spki", format: "der" });
    return createHash("sha256")
        .update("galerina.registry.rotation.public-bundle.v1\0", "utf8")
        .update(bundle.keyId, "utf8")
        .update("\0", "utf8")
        .update(edDer)
        .update(bundle.mlDsa65PublicKey)
        .digest("hex");
}
export function registryRotationPublicKeyFingerprints(bundle) {
    registryRotationKeyCommit(bundle);
    const publicKey = createPublicKey(bundle.ed25519PublicKeyPem);
    const edDer = publicKey.export({ type: "spki", format: "der" });
    return Object.freeze({
        ed25519PublicKeySha256: createHash("sha256")
            .update(edDer)
            .digest("hex"),
        mlDsa65PublicKeySha256: createHash("sha256")
            .update(bundle.mlDsa65PublicKey)
            .digest("hex"),
    });
}
export function buildRegistryRotationTransition(options) {
    if (k3if(!validTick(options.atTick)
        || !Number.isSafeInteger(options.fromEpoch)
        || !Number.isSafeInteger(options.toEpoch)
        || options.fromEpoch < 1
        || options.toEpoch !== options.fromEpoch + 1
        || !isHex64(options.prevChainHead)
        || options.oldKey.keyId === options.newKey.keyId)) {
        throw new TypeError("registry rotation transition facts are malformed");
    }
    registryRotationKeyCommit(options.oldKey);
    registryRotationKeyCommit(options.newKey);
    const body = {
        fromEpoch: options.fromEpoch,
        toEpoch: options.toEpoch,
        atTick: options.atTick,
        prevChainHead: options.prevChainHead,
    };
    const message = transitionPreimage(body);
    return {
        ...body,
        macOld: signEnvelope(options.custody, options.oldKey.keyId, message),
        macNew: signEnvelope(options.custody, options.newKey.keyId, message),
    };
}
export function createRegistryRotationContext(options) {
    const oldVerifiers = createRegistryPublicVerifiers({
        role: "rotation",
        ...options.oldKey,
    });
    const newVerifiers = createRegistryPublicVerifiers({
        role: "rotation",
        ...options.newKey,
    });
    const transitionMessage = transitionPreimage(options.transition);
    return Object.freeze({
        verifyCandidateRoundTrip() {
            const message = challengePreimage(options.newKey);
            let envelope;
            try {
                envelope = signEnvelope(options.custody, options.newKey.keyId, message);
            }
            catch {
                return false;
            }
            return verifyEnvelope(newVerifiers, options.newKey.keyId, message, envelope);
        },
        verifyCurrentChain: options.verifyCurrentChain,
        verifyTransitionMacOld: () => verifyEnvelope(oldVerifiers, options.oldKey.keyId, transitionMessage, options.transition.macOld),
        verifyTransitionMacNew: () => verifyEnvelope(newVerifiers, options.newKey.keyId, transitionMessage, options.transition.macNew),
        verifyForwardProbe: options.verifyForwardProbe,
        verifyBackwardSample: options.verifyBackwardSample,
    });
}
export function registryRotationTriggerVerdict(trigger, _onDiagnostic) {
    const valid = validTick(trigger?.nowTick)
        && validTick(trigger?.activeSinceTick)
        && isSafeI64(trigger?.rotateAfterTicks)
        && isSafeI64(trigger?.signedArtifacts)
        && isSafeI64(trigger?.maxSignedArtifacts);
    if (k3if(!valid)) {
        return substratePhotonic.registryRotationTriggerVerdict(0, 0n, 0n, 0n, 0n, 0n);
    }
    return substratePhotonic.registryRotationTriggerVerdict(
        1,
        BigInt(trigger.nowTick),
        BigInt(trigger.activeSinceTick),
        BigInt(trigger.rotateAfterTicks),
        BigInt(trigger.signedArtifacts),
        BigInt(trigger.maxSignedArtifacts),
    );
}
