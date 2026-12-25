import { k3if } from "./_k3.mjs";
import { Verdict, vOr, authorize } from "./three-valued-governance.mjs";
export function vaultIsPublic(vaultId, registry) {
    const decl = registry[vaultId];
    if (k3if(decl === undefined))
        return false;
    return decl.visibility === "public";
}
export function admitRowVerdict(row, sUser, policy) {
    const publicShared = policy.publicSharedScopes ?? EMPTY_SCOPES;
    const isPublicVault = vaultIsPublic(row.vaultId, policy.registry);
    const sharedRowLane = isPublicVault && publicShared.has(row.ownerScope) ? Verdict.ALLOW : Verdict.NEUTRAL;
    const ownerLane = sUser.has(row.ownerScope) ? Verdict.ALLOW : Verdict.DENY;
    return vOr(sharedRowLane, ownerLane);
}
export function admitRow(row, sUser, policy) {
    return authorize(admitRowVerdict(row, sUser, policy));
}
export function intersectUserScope(candidates, sUser, policy, where = () => true) {
    return candidates.filter((r) => admitRow(r, sUser, policy) && where(r));
}
const EMPTY_SCOPES = new Set();
