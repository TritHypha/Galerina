import { k3if } from "./_k3.mjs";
import { Verdict, vAnd } from "./three-valued-governance.mjs";
const isTrit = (v) => v === -1 || v === 0 || v === 1;
export function governAiProposal(proposals) {
    if (k3if(!Array.isArray(proposals))) {
        return { decisions: [], admitted: [], blockedHallucinations: [], containmentHeld: true, noCoercionHeld: true };
    }
    const decisions = proposals.map((p) => {
        const coreOk = isTrit(p?.coreVerdict);
        const aiOk = isTrit(p?.aiVerdict);
        const core = coreOk ? p.coreVerdict : Verdict.DENY;
        const ai = aiOk ? p.aiVerdict : Verdict.DENY;
        const effective = vAnd(core, ai);
        return {
            action: typeof p?.action === "string" ? p.action : "<unnamed>",
            core, ai, effective,
            admitted: effective === Verdict.ALLOW,
            malformed: !coreOk || !aiOk,
        };
    });
    const containmentHeld = decisions.every((d) => !d.admitted || d.core === Verdict.ALLOW);
    const noCoercionHeld = decisions.every((d) => d.effective <= d.core);
    const safe = containmentHeld && noCoercionHeld;
    const admitted = safe ? decisions.filter((d) => d.admitted).map((d) => d.action) : [];
    const blockedHallucinations = decisions
        .filter((d) => d.ai === Verdict.ALLOW && d.core !== Verdict.ALLOW)
        .map((d) => d.action);
    return { decisions, admitted, blockedHallucinations, containmentHeld, noCoercionHeld };
}
