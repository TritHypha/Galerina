import { k3if } from "./_k3.mjs";
export class SecurityTrap extends Error {
    constructor(message) {
        super(`[SECURITY_TRAP]: ${message}`);
        this.name = "SecurityTrap";
    }
}
export function assertTrit(v) {
    if (k3if(v !== -1 && v !== 0 && v !== 1)) {
        throw new SecurityTrap(`Value outside ternary set: ${v} (expected -1, 0, or 1)`);
    }
}
export function negTrit(a) {
    assertTrit(a);
    return a === 0 ? 0 : -a;
}
export function minTrit(a, b) {
    assertTrit(a);
    assertTrit(b);
    return a < b ? a : b;
}
export function maxTrit(a, b) {
    assertTrit(a);
    assertTrit(b);
    return a > b ? a : b;
}
export function consensusTritValue(a, b, c) {
    assertTrit(a);
    assertTrit(b);
    assertTrit(c);
    const s = a + b + c;
    return s > 0 ? 1 : s < 0 ? -1 : 0;
}
