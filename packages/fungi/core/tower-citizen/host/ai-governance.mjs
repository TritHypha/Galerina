import { isSafeI32, k3if, tritAlgebra } from "./_k3.mjs";
import { Verdict } from "./three-valued-governance.mjs";
const isTrit = (v) => isSafeI32(v) && tritAlgebra.isValidTritK3(v) === 1;
export function governAiProposal(proposals) {
    if (k3if(!Array.isArray(proposals))) {
        return { decisions: [], admitted: [], blockedHallucinations: [], containmentHeld: true, noCoercionHeld: true };
    }
    const decisions = proposals.map((p) => {
        const coreOk = isTrit(p?.coreVerdict);
        const aiOk = isTrit(p?.aiVerdict);
        const core = coreOk ? p.coreVerdict : Verdict.DENY;
        const ai = aiOk ? p.aiVerdict : Verdict.DENY;
        const effective = tritAlgebra.aiProposalEffective(coreOk ? 1 : 0, core, aiOk ? 1 : 0, ai);
        return {
            action: typeof p?.action === "string" ? p.action : "<unnamed>",
            core, ai, effective,
            admitted: tritAlgebra.verdictAuthorizeK3(effective) === 1,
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
