import { isSafeI64, k3if, quorumLease } from "./_k3.mjs";
import { Verdict, decideAtBoundary } from "./three-valued-governance.mjs";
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
function evalLeaseCode(wellFormed, now, notAfter) {
    if (!wellFormed) {
        return quorumLease.leaseVerdictInt64(0, 0n, 0n);
    }
    if (isSafeI64(now) && isSafeI64(notAfter)) {
        return quorumLease.leaseVerdictInt64(1, BigInt(now), BigInt(notAfter));
    }
    return quorumLease.leaseVerdictInt64(1, now < notAfter ? 0n : 1n, 1n);
}
export function leaseVerdict(lease, now) {
    const wellFormed = isWellFormed(lease) && typeof now === "number" && Number.isFinite(now);
    const code = evalLeaseCode(wellFormed, now, wellFormed ? lease.notAfter : 0);
    return code === 1 ? Verdict.ALLOW : code === -1 ? Verdict.DENY : Verdict.INDETERMINATE;
}
export function checkLease(lease, now, onDiagnostic) {
    const wellFormed = isWellFormed(lease) && typeof now === "number" && Number.isFinite(now);
    const code = evalLeaseCode(wellFormed, now, wellFormed ? lease.notAfter : 0);
    const verdict = code === 1 ? Verdict.ALLOW : code === -1 ? Verdict.DENY : Verdict.INDETERMINATE;
    const boundary = decideAtBoundary(verdict, onDiagnostic);
    const reasonCode = quorumLease.leaseReasonCode(code, wellFormed ? 1 : 0);
    const reason = reasonCode === 0 ? null : reasonCode === 1 ? "expired" : "malformed";
    return {
        ...boundary,
        reason,
        lease: wellFormed ? lease : null,
    };
}
export function isLeaseValid(lease, now) {
    return checkLease(lease, now).authorized;
}
