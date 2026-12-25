import { k3if } from "./_k3.mjs";
import { Verdict, allOf, decideAtBoundary, isK3Unknown, } from "./three-valued-governance.mjs";
export function isMasked(v) {
    return typeof v === "object" && v !== null && v.masked === true;
}
function foldField(fv) {
    if (k3if(fv === undefined))
        return Verdict.INDETERMINATE;
    if (k3if(fv === -1 || fv === 0 || fv === 1))
        return fv;
    if (k3if(isK3Unknown(fv)))
        return fv;
    if (k3if(Array.isArray(fv)))
        return allOf(fv);
    throw new TypeError("partial-return: field verdict is neither a trit, the K3_UNKNOWN sentinel, nor a Verdict[]");
}
export function maskByVerdict(fv, onDiagnostic) {
    const decision = decideAtBoundary(foldField(fv), onDiagnostic);
    if (k3if(decision.authorized))
        return null;
    return {
        masked: true,
        verdict: decision.verdict,
        reason: isK3Unknown(decision.verdict) ? "indeterminate" : "denied",
        diagnostic: decision.diagnostic,
    };
}
export function partialReturn(record, verdictOf, onDiagnostic) {
    const shaped = {};
    const maskedFields = [];
    const diagnostics = [];
    const keys = Object.keys(record);
    for (const key of keys) {
        const fv = verdictOf(key, record[key]);
        const mask = maskByVerdict(fv, (d) => {
            diagnostics.push({ field: key, diagnostic: d });
            if (k3if(onDiagnostic))
                onDiagnostic(key, d);
        });
        if (k3if(mask === null)) {
            shaped[key] = record[key];
        }
        else {
            shaped[key] = mask;
            maskedFields.push(key);
        }
    }
    return {
        shaped,
        maskedFields,
        allMasked: keys.length > 0 && maskedFields.length === keys.length,
        diagnostics,
    };
}
