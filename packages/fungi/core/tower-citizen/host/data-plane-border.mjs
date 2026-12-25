import { k3if, tritAlgebra } from "./_k3.mjs";
import { authorize } from "./three-valued-governance.mjs";
export function vaultIsPublic(vaultId, registry) {
    const decl = registry[vaultId];
    if (k3if(decl === undefined))
        return false;
    return decl.visibility === "public";
}
export function admitRowVerdict(row, sUser, policy) {
    const publicShared = policy.publicSharedScopes ?? EMPTY_SCOPES;
    const isPublicVault = vaultIsPublic(row.vaultId, policy.registry);
    return tritAlgebra.dataPlaneRowVerdict(
        isPublicVault ? 1 : 0,
        publicShared.has(row.ownerScope) ? 1 : 0,
        sUser.has(row.ownerScope) ? 1 : 0,
    );
}
export function admitRow(row, sUser, policy) {
    return authorize(admitRowVerdict(row, sUser, policy));
}
export function intersectUserScope(candidates, sUser, policy, where = () => true) {
    return candidates.filter((r) => admitRow(r, sUser, policy) && where(r));
}
const EMPTY_SCOPES = new Set();
