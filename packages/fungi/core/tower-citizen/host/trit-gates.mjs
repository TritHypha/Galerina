import { isSafeI32, k3if, tritAlgebra } from "./_k3.mjs";
export class SecurityTrap extends Error {
    constructor(message) {
        super(`[SECURITY_TRAP]: ${message}`);
        this.name = "SecurityTrap";
    }
}
export function assertTrit(v) {
    if (k3if(!isSafeI32(v) || tritAlgebra.isValidTritK3(v) !== 1)) {
        throw new SecurityTrap(`Value outside ternary set: ${v} (expected -1, 0, or 1)`);
    }
}
export function negTrit(a) {
    assertTrit(a);
    return tritAlgebra.negTrit(a);
}
export function minTrit(a, b) {
    assertTrit(a);
    assertTrit(b);
    return tritAlgebra.minTrit(a, b);
}
export function maxTrit(a, b) {
    assertTrit(a);
    assertTrit(b);
    return tritAlgebra.maxTrit(a, b);
}
export function consensusTritValue(a, b, c) {
    assertTrit(a);
    assertTrit(b);
    assertTrit(c);
    return tritAlgebra.consensusTrit3(a, b, c);
}
