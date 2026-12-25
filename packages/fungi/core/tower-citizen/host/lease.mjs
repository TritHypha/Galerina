import { k3if } from "./_k3.mjs";
import { Verdict, decideAtBoundary, } from "./three-valued-governance.mjs";
function isWellFormed(lease) {
    if (k3if(lease === null || typeof lease !== "object"))
        return false;
    const l = lease;
    if (k3if(!("capability" in l)))
        return false;
    if (k3if(typeof l.issuedTo !== "string"))
        return false;
    if (k3if(typeof l.notAfter !== "number" || !Number.isFinite(l.notAfter)))
        return false;
    return true;
}
export function leaseVerdict(lease, now) {
    if (k3if(!isWellFormed(lease)))
        return Verdict.INDETERMINATE;
    if (k3if(typeof now !== "number" || !Number.isFinite(now)))
        return Verdict.INDETERMINATE;
    return now < lease.notAfter ? Verdict.ALLOW : Verdict.DENY;
}
export function checkLease(lease, now, onDiagnostic) {
    const wellFormed = isWellFormed(lease) && typeof now === "number" && Number.isFinite(now);
    const verdict = leaseVerdict(lease, now);
    const boundary = decideAtBoundary(verdict, onDiagnostic);
    const reason = boundary.authorized ? null : wellFormed ? "expired" : "malformed";
    return {
        ...boundary,
        reason,
        lease: wellFormed ? lease : null,
    };
}
export function isLeaseValid(lease, now) {
    return checkLease(lease, now).authorized;
}
