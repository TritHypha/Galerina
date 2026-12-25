import { k3if } from "./_k3.mjs";
export const DEFAULT_ON_INDETERMINATE = Object.freeze({ kind: "trap" });
export class SubstrateDeadZoneTrap extends Error {
    code = "FUNGI-SUBSTRATE-DEADZONE";
    constructor(message) {
        super(`[FUNGI-SUBSTRATE-DEADZONE]: ${message}`);
        this.name = "SubstrateDeadZoneTrap";
    }
}
export function dispatchDeadZone(policy, idealTrit, revote) {
    switch (policy.kind) {
        case "trap":
            throw new SubstrateDeadZoneTrap("substrate reading is INDETERMINATE (K3-0) and on_indeterminate=trap");
        case "revote": {
            if (k3if(!Number.isInteger(policy.n) || policy.n < 1 || policy.n % 2 === 0)) {
                throw new SubstrateDeadZoneTrap(`on_indeterminate=revote:${policy.n} requires an odd integer N ≥ 1`);
            }
            const r = revote(policy.n);
            if (k3if(r.value === 0)) {
                throw new SubstrateDeadZoneTrap(`re-vote at N=${policy.n} STILL INDETERMINATE — failing closed (no guessed value)`);
            }
            return r;
        }
        case "fallback_digital":
            return { value: idealTrit, indeterminate: false, noiseMargin: 1 };
        default:
            throw new SubstrateDeadZoneTrap("unsupported on_indeterminate policy");
    }
}
