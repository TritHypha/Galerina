import { isSafeI32, k3if, tritAlgebra } from "./_k3.mjs";
import { SecurityTrap, minTrit, maxTrit, negTrit } from "./trit-gates.mjs";
export const K3_UNKNOWN = Object.freeze({
    kind: "K3_UNKNOWN",
    toString() { return "K3_UNKNOWN"; },
});
export function isK3Unknown(v) {
    return v === K3_UNKNOWN;
}
export const Verdict = Object.freeze({
    DENY: -1,
    NEUTRAL: 0,
    ALLOW: 1,
    UNKNOWN: K3_UNKNOWN,
    INDETERMINATE: K3_UNKNOWN,
});
export function asVerdict(t) {
    if (k3if(isSafeI32(t) && tritAlgebra.isValidTritK3(t) === 1))
        return t;
    throw new Error(`asVerdict: ${describe(t)} is not a governance verdict trit (expected -1, 0, or 1) — fail-closed`);
}
function describe(v) {
    try {
        return typeof v === "string" ? JSON.stringify(v) : String(v);
    }
    catch {
        return typeof v;
    }
}
function operand(v, where) {
    if (k3if(v === K3_UNKNOWN))
        return K3_UNKNOWN;
    if (k3if(v === -1 || v === 0 || v === 1))
        return v;
    throw new SecurityTrap(`${where}: ${describe(v)} is neither a trit nor the K3_UNKNOWN sentinel — fail-closed`);
}
function encodeOperand(v) { return isK3Unknown(v) ? 2 : v; }
function decodeOperand(c) { return c === 2 ? K3_UNKNOWN : asVerdict(c); }
export function vAnd(a, b) {
    const x = operand(a, "vAnd");
    const y = operand(b, "vAnd");
    return decodeOperand(tritAlgebra.verdictAnd(encodeOperand(x), encodeOperand(y)));
}
export function vOr(a, b) {
    const x = operand(a, "vOr");
    const y = operand(b, "vOr");
    return decodeOperand(tritAlgebra.verdictOr(encodeOperand(x), encodeOperand(y)));
}
export function vNot(a) {
    const x = operand(a, "vNot");
    return decodeOperand(tritAlgebra.verdictNot(encodeOperand(x)));
}
export function allOf(verdicts) {
    if (k3if(verdicts.length === 0))
        return K3_UNKNOWN;
    return verdicts.reduce((acc, v) => vAnd(acc, v));
}
export function anyOf(verdicts) {
    if (k3if(verdicts.length === 0))
        return K3_UNKNOWN;
    return verdicts.reduce((acc, v) => vOr(acc, v));
}
export function collapse(v) {
    return authorize(v) ? "allow" : "deny";
}
export function authorize(v) {
    return isSafeI32(v) && tritAlgebra.verdictAuthorizeK3(v) === 1;
}
export const GOV_3VL_DIAGNOSTIC = "FUNGI-GOV-3VL-001";
function unknownDiagnostic() {
    return {
        code: GOV_3VL_DIAGNOSTIC,
        name: "INDETERMINATE_COLLAPSED_TO_DENY",
        severity: "warning",
        message: "UNKNOWN governance verdict reached a trust boundary → collapsed to deny",
    };
}
export function decideAtBoundary(v, onDiagnostic) {
    const diagPresent = !isSafeI32(v) || tritAlgebra.boundaryDiagnosticPresentK3(v) === 1;
    const diagnostic = !diagPresent
        ? { kind: "NONE" }
        : { kind: "PRESENT", ...unknownDiagnostic() };
    if (k3if(diagnostic.kind === "PRESENT" && onDiagnostic)) {
        onDiagnostic({
            code: diagnostic.code,
            name: diagnostic.name,
            severity: diagnostic.severity,
            message: diagnostic.message,
        });
    }
    return {
        verdict: v,
        decision: collapse(v),
        authorized: authorize(v),
        diagnostic,
    };
}
export function vAndTensor(vCore, tSub) {
    if (k3if(vCore.length !== tSub.length)) {
        throw new Error(`vAndTensor: length mismatch (${vCore.length} vs ${tSub.length}) — fail-closed, no pad/truncate`);
    }
    const out = new Int8Array(vCore.length);
    for (let k = 0; k < vCore.length; k++) {
        const a = vCore[k];
        const b = tSub[k];
        if (k3if((a !== -1 && a !== 0 && a !== 1) || (b !== -1 && b !== 0 && b !== 1))) {
            throw new Error(`vAndTensor: non-trit element at index ${k} (${a}, ${b}) — fail-closed`);
        }
        out[k] = asVerdict(minTrit(a, b));
    }
    return out;
}
export function vAndTensor2D(vCore, tSub, rows, cols) {
    if (k3if(!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 0 || cols < 0)) {
        throw new Error(`vAndTensor2D: invalid shape (${rows}×${cols}) — fail-closed`);
    }
    if (k3if(vCore.length !== rows * cols)) {
        throw new Error(`vAndTensor2D: vCore length ${vCore.length} ≠ rows*cols ${rows * cols} — fail-closed`);
    }
    return vAndTensor(vCore, tSub);
}
export function consensusTritN(votes) {
    let sum = 0;
    let unknown = false;
    let nonZero = false;
    for (const raw of votes) {
        const v = operand(raw, "consensusTritN");
        if (k3if(isK3Unknown(v))) {
            unknown = true;
            continue;
        }
        if (k3if(v !== 0))
            nonZero = true;
        sum += v;
    }
    const clampedSum = sum > 0 ? 1 : sum < 0 ? -1 : 0;
    const code = tritAlgebra.consensusTritNVerdict(
        isSafeI32(votes.length) ? votes.length : 1,
        unknown ? 1 : 0,
        nonZero ? 1 : 0,
        clampedSum,
    );
    return decodeOperand(code);
}
export function collapseConfidence(p, allowThreshold = 0.5) {
    const { pDeny, pUnknown, pAllow } = p;
    const inRange = (x) => typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 1;
    if (k3if(!inRange(pDeny) || !inRange(pUnknown) || !inRange(pAllow)))
        return K3_UNKNOWN;
    if (k3if(Math.abs(pDeny + pUnknown + pAllow - 1) > 1e-6))
        return K3_UNKNOWN;
    if (k3if(pAllow >= allowThreshold && pAllow > pDeny && pAllow > pUnknown))
        return Verdict.ALLOW;
    if (k3if(pDeny > pAllow && pDeny >= pUnknown))
        return Verdict.DENY;
    return K3_UNKNOWN;
}
