import { k3if, tritAlgebra } from "./_k3.mjs";
import { SecurityTrap } from "./trit-gates.mjs";
import { Verdict, K3_UNKNOWN, allOf, anyOf, decideAtBoundary, } from "./three-valued-governance.mjs";
export const Trust = {
    REFUTED: Verdict.DENY,
    UNKNOWN: Verdict.INDETERMINATE,
    PROVEN: Verdict.ALLOW,
};
function assertTrust(t, where) {
    if (k3if(t === Trust.REFUTED || t === Trust.PROVEN || t === K3_UNKNOWN))
        return t;
    throw new SecurityTrap(`${where}: ${String(t)} is not a Trust value (REFUTED, UNKNOWN sentinel, PROVEN) — fail-closed`);
}
function encodeTrust(t) { return t === K3_UNKNOWN ? 2 : t; }
function decodeTrust(c) { return c === -1 ? Trust.REFUTED : c === 1 ? Trust.PROVEN : Trust.UNKNOWN; }
export function trustMeet(a, b) {
    const x = assertTrust(a, "trustMeet");
    const y = assertTrust(b, "trustMeet");
    return decodeTrust(tritAlgebra.trustMeet(encodeTrust(x), encodeTrust(y)));
}
export function trustMeetAll(ts) {
    if (k3if(ts.length === 0))
        return Trust.UNKNOWN;
    let acc = Trust.PROVEN;
    for (const t of ts)
        acc = trustMeet(acc, t);
    return acc;
}
export function unverified(value, reason = "unverified-input") {
    return { value, trust: Trust.UNKNOWN, provenance: [reason] };
}
export function trustedRoot(value, reason) {
    return { value, trust: Trust.PROVEN, provenance: [`trusted-root:${reason}`] };
}
export function refute(value, reason) {
    return { value, trust: Trust.REFUTED, provenance: [`refuted:${reason}`] };
}
export function discharge(e, verify, reason) {
    if (k3if(e.trust === Trust.REFUTED)) {
        return { value: e.value, trust: Trust.REFUTED, provenance: [...e.provenance, `discharge-skipped(refuted):${reason}`] };
    }
    let ok = false;
    let threw = false;
    try {
        ok = verify(e.value) === true;
    }
    catch {
        threw = true;
    }
    const trust = decodeTrust(tritAlgebra.dischargeTrustOutcome(encodeTrust(e.trust), ok ? 1 : 0, threw ? 1 : 0));
    const tag = ok ? `discharged:${reason}` : threw ? `discharge-inconclusive:${reason}` : `discharge-failed:${reason}`;
    return { value: e.value, trust, provenance: [...e.provenance, tag] };
}
export function map(e, f) {
    return { value: f(e.value), trust: e.trust, provenance: [...e.provenance, "map"] };
}
export function combine(a, b, f) {
    return {
        value: f(a.value, b.value),
        trust: trustMeet(a.trust, b.trust),
        provenance: [...a.provenance, ...b.provenance, "combine"],
    };
}
export function combineAll(es) {
    const trust = trustMeetAll(es.map((e) => e.trust));
    const provenance = es.length === 0 ? ["combineAll:empty→unknown"] : [...es.flatMap((e) => e.provenance), "combineAll"];
    return { value: es.map((e) => e.value), trust, provenance };
}
export function isTrusted(e) {
    return e.trust === Trust.PROVEN;
}
export function isUnverified(e) {
    return e.trust === Trust.UNKNOWN;
}
export function isRefuted(e) {
    return e.trust === Trust.REFUTED;
}
export function trustOf(e) {
    return e.trust;
}
export function requireTrusted(e, onDiagnostic) {
    const bd = decideAtBoundary(e.trust, onDiagnostic);
    return {
        authorized: bd.authorized,
        value: bd.authorized ? e.value : null,
        decision: bd.decision,
        trust: e.trust,
        diagnostic: bd.diagnostic,
        provenance: e.provenance,
    };
}
export function optimistic(approx, reason = "optimistic-approximation") {
    return { value: approx, trust: Trust.UNKNOWN, provenance: [`optimistic:${reason}`] };
}
export function reconcile(e, exact, reason = "reconcile") {
    return discharge(e, exact, reason);
}
export function allContracts(clauses) {
    return (v) => allOf(clauses.map((c) => c(v)));
}
export function anyContract(clauses) {
    return (v) => anyOf(clauses.map((c) => c(v)));
}
export function evaluateContract(value, contract, mode = "enforce", onDiagnostic) {
    const verdict = contract(value);
    const bd = decideAtBoundary(verdict, onDiagnostic);
    const violated = verdict !== Verdict.ALLOW;
    const proceed = mode === "enforce" ? bd.authorized : true;
    return { verdict, mode, proceed, violated, diagnostic: bd.diagnostic };
}
export function validateTriSchema(record, schema, onDiagnostic) {
    const fields = {};
    const known = {};
    const trits = [];
    for (const key of Object.keys(schema)) {
        const spec = schema[key];
        const present = Object.prototype.hasOwnProperty.call(record, key) && record[key] !== undefined;
        const raw = record[key];
        let trust;
        let note;
        if (k3if(spec.requirement === "forbidden")) {
            trust = present ? Trust.REFUTED : Trust.PROVEN;
            note = present ? "forbidden-field-present" : "correctly-absent";
        }
        else if (k3if(!present)) {
            trust = spec.requirement === "required" ? Trust.REFUTED : Trust.UNKNOWN;
            note = spec.requirement === "required" ? "required-field-missing" : "optional-pending-absent";
        }
        else if (k3if(!spec.verify)) {
            trust = Trust.UNKNOWN;
            note = "present-unverified";
        }
        else if (k3if(spec.verify(raw))) {
            trust = Trust.PROVEN;
            note = "present-verified";
            known[key] = raw;
        }
        else {
            trust = Trust.REFUTED;
            note = "present-verify-failed";
        }
        fields[key] = { present, trust, note };
        trits.push(trust);
    }
    const verdict = trustMeetAll(trits);
    const bd = decideAtBoundary(verdict, onDiagnostic);
    return { fields, verdict, known, diagnostic: bd.diagnostic };
}
const CLASS_ORDER = { public: 0, internal: 1, secret: 2 };
export function classJoin(a, b) {
    return CLASS_ORDER[a] >= CLASS_ORDER[b] ? a : b;
}
export function triTyped(value, opts) {
    return {
        value,
        proven: opts?.proven ?? Trust.UNKNOWN,
        classification: opts?.classification ?? "secret",
        provenance: [opts?.reason ?? "tri-typed"],
    };
}
export function combineTriTyped(a, b, f) {
    return {
        value: f(a.value, b.value),
        proven: trustMeet(a.proven, b.proven),
        classification: classJoin(a.classification, b.classification),
        provenance: [...a.provenance, ...b.provenance, "combine-3axis"],
    };
}
export function declassify(v, to, encode, reason) {
    if (k3if(CLASS_ORDER[to] >= CLASS_ORDER[v.classification])) {
        throw new Error(`declassify: target "${to}" is not below "${v.classification}" — not a declassification (fail-closed; raising is classJoin's job)`);
    }
    const value = encode(v.value);
    return {
        value,
        proven: v.proven,
        classification: to,
        provenance: [...v.provenance, `declassified:${v.classification}→${to}:${reason}`],
    };
}
export function releaseTo(v, sinkClearance, onDiagnostic) {
    const classOk = CLASS_ORDER[v.classification] <= CLASS_ORDER[sinkClearance];
    const classVerdict = classOk ? Verdict.ALLOW : Verdict.DENY;
    const composite = allOf([v.proven, classVerdict]);
    const bd = decideAtBoundary(composite, onDiagnostic);
    return {
        authorized: bd.authorized,
        value: bd.authorized ? v.value : null,
        decision: bd.decision,
        composite,
        classVerdict,
        proven: v.proven,
        diagnostic: bd.diagnostic,
        provenance: v.provenance,
    };
}
