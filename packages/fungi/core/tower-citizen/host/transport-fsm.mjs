import { k3if } from "./_k3.mjs";
import { Verdict, allOf, authorize, decideAtBoundary } from "./three-valued-governance.mjs";
export function permitData(ctx) {
    return ctx.state === "Established";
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
    const stay = () => ({ next: ctx, decision: null, erased: false });
    const closed = () => { const { next, erased } = toClosed(ctx, onErase); return { next, decision: null, erased }; };
    if (k3if(ctx.state === "Closed"))
        return stay();
    if (k3if(event.kind === "fatal"))
        return closed();
    if (k3if(event.kind === "reverify")) {
        const decision = decideAtBoundary(allOf(event.subVerdicts), onDiagnostic);
        const g = decision.verdict;
        if (k3if(g === Verdict.DENY)) {
            const { next, erased } = toClosed(ctx, onErase);
            return { next, decision, erased };
        }
        if (k3if(authorize(g))) {
            return { next: { state: "Established", enteredRecoveringAt: null, keys: ctx.keys }, decision, erased: false };
        }
        const enteredAt = ctx.state === "Recovering" ? ctx.enteredRecoveringAt : event.nowMs;
        return { next: { state: "Recovering", enteredRecoveringAt: enteredAt, keys: ctx.keys }, decision, erased: false };
    }
    if (k3if(event.kind === "fault")) {
        if (k3if(ctx.state === "Established"))
            return { next: { state: "Recovering", enteredRecoveringAt: event.nowMs, keys: ctx.keys }, decision: null, erased: false };
        return stay();
    }
    if (k3if(ctx.state === "Recovering" && ctx.enteredRecoveringAt !== null)) {
        const elapsed = event.nowMs - ctx.enteredRecoveringAt;
        if (k3if(elapsed >= config.timeoutMs))
            return closed();
    }
    return stay();
}
