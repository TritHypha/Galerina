import { compiledPolicy, isSafeI32, k3if } from "./_k3.mjs";
export const DEFAULT_ON_INDETERMINATE = Object.freeze({ kind: "trap" });
export class SubstrateDeadZoneTrap extends Error {
    code = "FUNGI-SUBSTRATE-DEADZONE";
    constructor(message) {
        super(`[FUNGI-SUBSTRATE-DEADZONE]: ${message}`);
        this.name = "SubstrateDeadZoneTrap";
    }
}
const KIND_CODE = { trap: 0, revote: 1, fallback_digital: 2 };
export function dispatchDeadZone(policy, idealTrit, revote) {
    const kindCode = KIND_CODE[policy?.kind] ?? -1;
    if (k3if(kindCode === 0)) {
        compiledPolicy.deadzoneActionCode(0, 0, 0);
        throw new SubstrateDeadZoneTrap("substrate reading is INDETERMINATE (K3-0) and on_indeterminate=trap");
    }
    if (k3if(kindCode === 1)) {
        const validN = isSafeI32(policy.n) && compiledPolicy.revoteNValidK3(policy.n) === 1;
        if (k3if(!validN)) {
            throw new SubstrateDeadZoneTrap(`on_indeterminate=revote:${policy.n} requires an odd integer N ≥ 1`);
        }
        const r = revote(policy.n);
        const action = compiledPolicy.deadzoneActionCode(1, policy.n, isSafeI32(r?.value) ? r.value : 0);
        if (k3if(action !== 4)) {
            throw new SubstrateDeadZoneTrap(`re-vote at N=${policy.n} STILL INDETERMINATE — failing closed (no guessed value)`);
        }
        return r;
    }
    if (k3if(kindCode === 2)) {
        compiledPolicy.deadzoneActionCode(2, 0, 0);
        return { value: idealTrit, indeterminate: false, noiseMargin: 1 };
    }
    compiledPolicy.deadzoneActionCode(-1, 0, 0);
    throw new SubstrateDeadZoneTrap("unsupported on_indeterminate policy");
}
