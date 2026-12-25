import { k3if } from "./_k3.mjs";
import { Verdict, decideAtBoundary, } from "./three-valued-governance.mjs";
function isValidVote(v) {
    if (k3if(v === null || typeof v !== "object"))
        return false;
    const vote = v;
    if (k3if(typeof vote.signer !== "string" || vote.signer.length === 0))
        return false;
    return vote.verdict === Verdict.ALLOW || vote.verdict === Verdict.DENY || vote.verdict === Verdict.INDETERMINATE;
}
function tally(votes, m) {
    if (k3if(!Array.isArray(votes)))
        return { malformed: true, distinctApprovals: 0 };
    if (k3if(typeof m !== "number" || !Number.isInteger(m) || m < 1))
        return { malformed: true, distinctApprovals: 0 };
    const bySigner = new Map();
    for (const v of votes) {
        if (k3if(!isValidVote(v)))
            return { malformed: true, distinctApprovals: 0 };
        const prev = bySigner.get(v.signer);
        if (k3if(prev !== undefined && prev !== v.verdict))
            return { malformed: true, distinctApprovals: 0 };
        bySigner.set(v.signer, v.verdict);
    }
    let approvals = 0;
    for (const verdict of bySigner.values())
        if (k3if(verdict === Verdict.ALLOW))
            approvals += 1;
    return { malformed: false, distinctApprovals: approvals };
}
export function quorumVerdict(votes, m) {
    const t = tally(votes, m);
    if (k3if(t.malformed))
        return Verdict.INDETERMINATE;
    return t.distinctApprovals >= m ? Verdict.ALLOW : Verdict.DENY;
}
export function checkQuorum(votes, m, onDiagnostic) {
    const t = tally(votes, m);
    const verdict = t.malformed
        ? Verdict.INDETERMINATE
        : t.distinctApprovals >= m
            ? Verdict.ALLOW
            : Verdict.DENY;
    const boundary = decideAtBoundary(verdict, onDiagnostic);
    const reason = boundary.authorized ? null : t.malformed ? "malformed" : "insufficient_quorum";
    return {
        ...boundary,
        threshold: typeof m === "number" && Number.isFinite(m) ? m : 0,
        distinctApprovals: t.distinctApprovals,
        reason,
    };
}
export function meetsQuorum(votes, m) {
    return checkQuorum(votes, m).authorized;
}
