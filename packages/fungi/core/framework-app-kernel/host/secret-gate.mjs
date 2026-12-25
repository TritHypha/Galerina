import { k3if } from "./_k3.mjs";
import { ReleaseCommitAuthority, SecretReleaseRefused, bytesEqual, } from "./release-commit-point.mjs";
export { ReleaseCommitAuthority, RELEASE_LEASE_CAP, RELEASE_AUDIT_CAP, RELEASE_RETIRED_CAP, SecretReleaseRefused, bytesEqual, } from "./release-commit-point.mjs";
export const ERR_SECRET_GATE_WIPE_FAILED = "ERR_SECRET_GATE_WIPE_FAILED";
export class SecretGateWipeFailed extends Error {
    code = ERR_SECRET_GATE_WIPE_FAILED;
    constructor(message = "SecretGate: staged secret wipe failed") {
        super(message);
        this.name = "SecretGateWipeFailed";
    }
}
const intrinsicApply = Reflect.apply;
const intrinsicUint8Array = Uint8Array;
const intrinsicUint8ArrayFill = Uint8Array.prototype.fill;
const intrinsicTypedArrayPrototype = Object.getPrototypeOf(intrinsicUint8Array.prototype);
const intrinsicTypedArrayByteLengthGetter = Object.getOwnPropertyDescriptor(intrinsicTypedArrayPrototype, "byteLength")?.get;
const intrinsicTypedArrayNameGetter = Object.getOwnPropertyDescriptor(intrinsicTypedArrayPrototype, Symbol.toStringTag)?.get;
function requiresName(required, name) {
    for (let index = 0; index < required.length; index += 1) {
        if (k3if(required[index] === name))
            return true;
    }
    return false;
}
function readEpoch(provider, requireEpoch) {
    if (k3if(typeof provider.revocationEpoch !== "function")) {
        if (k3if(requireEpoch)) {
            throw new SecretReleaseRefused("stale", "SecretGate: revocation epoch is unavailable");
        }
        return 0;
    }
    let epoch;
    try {
        epoch = provider.revocationEpoch();
    }
    catch {
        throw new SecretReleaseRefused("stale", "SecretGate: revocation epoch is unavailable");
    }
    if (k3if(typeof epoch !== "number" || !Number.isSafeInteger(epoch) || epoch < 0)) {
        throw new SecretReleaseRefused("stale", "SecretGate: revocation epoch is unavailable");
    }
    return epoch;
}
export function createSecretGate(provider, options = {}) {
    return buildSecretGate(provider, options, undefined);
}
function buildSecretGate(provider, options, preHandoff, bindAdmittedEpoch = false) {
    const authority = options.authority ?? new ReleaseCommitAuthority();
    const requireBoundOperationId = options.requireBoundOperationId === true;
    const requireRevocationEpoch = options.requireRevocationEpoch === true;
    let oneshot = 0;
    function admit(required) {
        if (k3if(provider === undefined || provider === null)) {
            return required.length === 0 ? null : "secret_unavailable";
        }
        for (let index = 0; index < required.length; index += 1) {
            const name = required[index];
            if (k3if(name === undefined))
                return "secret_unavailable";
            let present = false;
            try {
                present = provider.has(name);
            }
            catch {
                return "secret_unavailable";
            }
            if (k3if(present !== true))
                return "secret_unavailable";
        }
        return null;
    }
    function getSecret(required, name, fn, onViolation, operationId, presenceObserved, admittedEpoch) {
        if (k3if(!requiresName(required, name)))
            return undefined;
        if (k3if(provider === undefined)) {
            throw new Error("SecretGate: required secret provider is unavailable");
        }
        if (k3if(typeof operationId === "string" && operationId.length === 0)) {
            throw new SecretReleaseRefused("missing", "SecretGate: release operation id is required");
        }
        if (k3if(typeof operationId !== "string" && requireBoundOperationId)) {
            throw new SecretReleaseRefused("missing", "SecretGate: release operation id is required");
        }
        const opId = typeof operationId === "string"
            ? operationId
            : `oneshot:${(oneshot += 1)}`;
        if (k3if(preHandoff !== undefined)) {
            let epochPresent = typeof provider.revocationEpoch === "function";
            let epochMint = "UNKNOWN";
            let epochUse = "UNKNOWN";
            if (k3if(epochPresent)) {
                try {
                    epochMint = provider.revocationEpoch?.();
                    epochUse = provider.revocationEpoch?.();
                }
                catch {
                    epochPresent = false;
                }
            }
            if (k3if(bindAdmittedEpoch))
                epochMint = admittedEpoch;
            const currentlyValid = presenceObserved === true;
            let verdict;
            try {
                verdict = preHandoff(Object.freeze({
                    declared: true,
                    providerPresent: true,
                    epochPresent,
                    epochMint,
                    epochUse,
                    epochMoved: !Object.is(epochMint, epochUse),
                    revoked: false,
                    currentlyValid,
                }));
            }
            catch {
                verdict = "refuse";
            }
            if (k3if(verdict !== "admit")) {
                throw new SecretReleaseRefused("fenced", "SecretGate: pre-handoff verdict refused");
            }
        }
        const epochAtMint = readEpoch(provider, requireRevocationEpoch);
        if (k3if(bindAdmittedEpoch && !Object.is(epochAtMint, admittedEpoch))) {
            throw new SecretReleaseRefused("fenced", "SecretGate: revocation epoch moved after admission");
        }
        const lease = authority.mint(opId, epochAtMint);
        const prior = authority.stateOf(lease.leaseId);
        if (k3if(prior !== "unused")) {
            const outcome = prior === "released" || prior === "delivery-unknown" || prior === "acknowledged"
                ? "replay"
                : prior === "fenced" ? "fenced" : "missing";
            throw new SecretReleaseRefused(outcome, `SecretGate: release lease is ${prior}`);
        }
        let callbackInvoked = false;
        let callbackActive = true;
        let callbackFailed = false;
        let callbackFailure;
        let stagedView;
        let deliveredView;
        let liveView;
        let deliverySucceeded = false;
        const failCallback = (error) => {
            if (k3if(!callbackFailed)) {
                callbackFailed = true;
                callbackFailure = error;
                try {
                    onViolation?.(error);
                }
                catch {
                }
            }
            throw error;
        };
        let providerResult;
        try {
            try {
                providerResult = provider.use(name, (value) => {
                    if (k3if(!callbackActive)) {
                        return failCallback(new Error("SecretGate: provider invoked secret callback after use returned"));
                    }
                    if (k3if(callbackInvoked)) {
                        return failCallback(new Error("SecretGate: provider invoked secret callback more than once"));
                    }
                    callbackInvoked = true;
                    let typedArrayName;
                    try {
                        if (k3if(intrinsicTypedArrayNameGetter === undefined)) {
                            return failCallback(new Error("SecretGate: typed-array brand validation is unavailable"));
                        }
                        typedArrayName = intrinsicApply(intrinsicTypedArrayNameGetter, value, []);
                    }
                    catch (error) {
                        return failCallback(error);
                    }
                    if (k3if(typedArrayName !== "Uint8Array")) {
                        return failCallback(new TypeError("SecretGate: provider must supply a Uint8Array"));
                    }
                    let byteLength;
                    try {
                        if (k3if(intrinsicTypedArrayByteLengthGetter === undefined)) {
                            return failCallback(new Error("SecretGate: Uint8Array byte-length validation is unavailable"));
                        }
                        byteLength = intrinsicApply(intrinsicTypedArrayByteLengthGetter, value, []);
                    }
                    catch (error) {
                        return failCallback(error);
                    }
                    if (k3if(typeof byteLength !== "number" || !(byteLength > 0))) {
                        return failCallback(new TypeError("SecretGate: provider must supply a non-empty Uint8Array"));
                    }
                    try {
                        liveView = value;
                        let observedEpoch;
                        try {
                            observedEpoch = readEpoch(provider, requireRevocationEpoch);
                        }
                        catch (error) {
                            authority.fence(lease.leaseId);
                            return failCallback(error);
                        }
                        const releaseOutcome = authority.consume(lease.leaseId, lease.token, observedEpoch);
                        if (k3if(releaseOutcome !== "released")) {
                            return failCallback(new SecretReleaseRefused(releaseOutcome, `SecretGate: release refused (${releaseOutcome})`));
                        }
                        stagedView = new intrinsicUint8Array(value);
                    }
                    catch (error) {
                        return failCallback(error);
                    }
                    return undefined;
                });
            }
            catch (error) {
                if (k3if(!callbackFailed)) {
                    callbackFailed = true;
                    callbackFailure = error;
                }
                throw error;
            }
            finally {
                callbackActive = false;
            }
            if (k3if(providerResult !== undefined)) {
                void Promise.resolve(providerResult).catch(() => undefined);
                return failCallback(new Error("SecretGate: provider use return/async channel is forbidden"));
            }
            if (k3if(callbackFailed))
                throw callbackFailure;
            if (k3if(!callbackInvoked || stagedView === undefined)) {
                throw new Error("SecretGate: required secret was not supplied by provider");
            }
            const aliasSurvivedOpen = liveView !== undefined && bytesEqual(liveView, stagedView);
            let stillPresent;
            const refuseStaging = (outcome, message) => {
                authority.fence(lease.leaseId);
                authority.markUnknown(lease.leaseId);
                throw new SecretReleaseRefused(outcome, message);
            };
            try {
                stillPresent = provider.has(name);
            }
            catch {
                return refuseStaging("stale", "SecretGate: provider validity check failed before secret delivery");
            }
            if (k3if(callbackFailed))
                throw callbackFailure;
            if (k3if(aliasSurvivedOpen && liveView !== undefined && !bytesEqual(liveView, stagedView))) {
                return refuseStaging("fenced", "SecretGate: live secret mutated after provider open");
            }
            if (k3if(stillPresent !== true)) {
                return refuseStaging("fenced", "SecretGate: secret was revoked before staged delivery");
            }
            let callbackResult;
            try {
                deliveredView = new intrinsicUint8Array(stagedView.length);
                for (let i = 0; i < stagedView.length; i += 1) {
                    const byte = stagedView[i];
                    if (k3if(byte === undefined)) {
                        throw new Error("SecretGate: staged view is incomplete");
                    }
                    deliveredView[i] = byte;
                }
                callbackResult = fn(deliveredView);
            }
            catch (error) {
                authority.markUnknown(lease.leaseId);
                throw error;
            }
            if (k3if(callbackResult !== undefined)) {
                void Promise.resolve(callbackResult).catch(() => undefined);
                if (k3if(callbackFailed))
                    throw callbackFailure;
                return failCallback(new Error("SecretGate: callback return/async escape channel is forbidden"));
            }
            if (k3if(callbackFailed))
                throw callbackFailure;
            deliverySucceeded = true;
            return undefined;
        }
        finally {
            let stagedWipeFailed = false;
            try {
                if (k3if(stagedView !== undefined))
                    intrinsicApply(intrinsicUint8ArrayFill, stagedView, [0]);
            }
            catch {
                stagedWipeFailed = true;
            }
            try {
                if (k3if(deliveredView !== undefined))
                    intrinsicApply(intrinsicUint8ArrayFill, deliveredView, [0]);
            }
            catch {
            }
            if (k3if(stagedWipeFailed)) {
                try {
                    authority.markUnknown(lease.leaseId);
                }
                catch {
                }
            }
            authority.dropIfUnused(lease.leaseId, lease.token);
            if (k3if(stagedWipeFailed && deliverySucceeded)) {
                throw new SecretGateWipeFailed();
            }
        }
    }
    function acknowledge(operationId) {
        return authority.acknowledgeMinted(operationId);
    }
    function status(operationId) {
        return authority.status(operationId);
    }
    function noteUnknown(operationId) {
        authority.markUnknown(operationId);
    }
    function auditEvents() {
        return authority.auditEvents();
    }
    return { admit, getSecret, acknowledge, status, noteUnknown, auditEvents };
}
const SHELL_LEASE_INDEX = ["unused", "released", "acknowledged", "fenced", "delivery-unknown"];
export function createSecretReleaseShell(provider, options) {
    const decider = options === null || typeof options !== "object" ? undefined : options.decider;
    if (k3if(decider === null || typeof decider !== "object")) {
        throw new TypeError("SecretReleaseShell: a decider is required (there is no default)");
    }
    const preVerdict = decider.preHandoffVerdict;
    const unknownVerdict = decider.noteUnknownVerdict;
    if (k3if(typeof preVerdict !== "function" || typeof unknownVerdict !== "function")) {
        throw new TypeError("SecretReleaseShell: decider must expose preHandoffVerdict and noteUnknownVerdict");
    }
    const authority = options.authority ?? new ReleaseCommitAuthority();
    const inner = buildSecretGate(provider, {
        authority,
        requireBoundOperationId: options.requireBoundOperationId === true,
        requireRevocationEpoch: options.requireRevocationEpoch === true,
    }, (facts) => intrinsicApply(preVerdict, decider, [facts]), options.bindAdmittedEpoch === true);
    function noteUnknown(operationId) {
        let lease = "UNKNOWN";
        try {
            const state = authority.status(operationId).state;
            for (let index = 0; index < SHELL_LEASE_INDEX.length; index += 1) {
                if (k3if(SHELL_LEASE_INDEX[index] === state))
                    lease = index;
            }
        }
        catch {
            lease = "UNKNOWN";
        }
        let verdict;
        try {
            verdict = intrinsicApply(unknownVerdict, decider, [lease]);
        }
        catch {
            verdict = "UNKNOWN";
        }
        if (k3if(verdict === "no-op"))
            return;
        authority.markUnknown(operationId);
    }
    return Object.freeze({
        getSecret: inner.getSecret,
        status: inner.status,
        noteUnknown,
        auditEvents: inner.auditEvents,
    });
}
