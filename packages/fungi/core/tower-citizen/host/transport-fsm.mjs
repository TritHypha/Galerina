import { isSafeI64, k3if, transportFsm } from "./_k3.mjs";
import { Verdict, allOf, decideAtBoundary, isK3Unknown } from "./three-valued-governance.mjs";
const STATE_TO_CODE = { Established: 0, Recovering: 1, Closed: 2 };
const CODE_TO_STATE = ["Established", "Recovering", "Closed"];
const EVENT_TO_CODE = { tick: 0, fault: 1, reverify: 2, fatal: 3 };
export function permitData(ctx) {
    const code = STATE_TO_CODE[ctx.state] ?? -1;
    return transportFsm.permitDataK3(code) === 1;
}
export function initialContext(keys) {
    return { state: "Established", enteredRecoveringAt: null, keys };
}
function toClosed(ctx, onErase) {
    const hadKeys = ctx.keys !== null;
    if (k3if(hadKeys && onErase))
        onErase(ctx.keys);
    return { next: { state: "Closed", enteredRecoveringAt: null, keys: null }, erased: hadKeys };
}
export function step(ctx, event, config, onDiagnostic, onErase) {
    const prevCode = STATE_TO_CODE[ctx.state] ?? -1;
    if (k3if(prevCode === 2))
        return { next: ctx, decision: null, erased: false };
    const eventCode = EVENT_TO_CODE[event.kind] ?? 0;
    let decision = null;
    let reverifyCode = 2;
    if (k3if(eventCode === 2)) {
        decision = decideAtBoundary(allOf(event.subVerdicts), onDiagnostic);
        reverifyCode = isK3Unknown(decision.verdict) ? 2 : decision.verdict;
    }
    let timeoutExpired = 0;
    if (k3if(eventCode === 0 && prevCode === 1 && ctx.enteredRecoveringAt !== null)) {
        if (isSafeI64(event.nowMs) && isSafeI64(ctx.enteredRecoveringAt) && isSafeI64(config.timeoutMs)) {
            timeoutExpired = transportFsm.fsmTimeoutExpiredK3(prevCode, 1, BigInt(event.nowMs), BigInt(ctx.enteredRecoveringAt), BigInt(config.timeoutMs)) === 1 ? 1 : 0;
        }
        else {
            timeoutExpired = (event.nowMs - ctx.enteredRecoveringAt) >= config.timeoutMs ? 1 : 0;
        }
    }
    const nextCode = transportFsm.fsmNextState(prevCode, eventCode, reverifyCode, timeoutExpired);
    if (k3if(nextCode === 2)) {
        const shouldErase = transportFsm.fsmShouldEraseKeysK3(prevCode, nextCode, ctx.keys !== null ? 1 : 0) === 1;
        const { next } = toClosed(ctx, shouldErase ? onErase : undefined);
        return { next, decision, erased: shouldErase };
    }
    if (k3if(nextCode === 0)) {
        if (k3if(prevCode === 0 && eventCode !== 2))
            return { next: ctx, decision: null, erased: false };
        return { next: { state: CODE_TO_STATE[0], enteredRecoveringAt: null, keys: ctx.keys }, decision, erased: false };
    }
    if (k3if(prevCode === 1 && eventCode !== 2))
        return { next: ctx, decision: null, erased: false };
    const enteredAt = prevCode === 1 ? ctx.enteredRecoveringAt : event.nowMs;
    return { next: { state: CODE_TO_STATE[1], enteredRecoveringAt: enteredAt, keys: ctx.keys }, decision, erased: false };
}
