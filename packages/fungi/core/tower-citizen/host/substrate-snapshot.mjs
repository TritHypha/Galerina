import { checkGuarantee } from "./substrate-model.mjs";
export function buildSubstrateSnapshot(params, guarantee, lane) {
    const check = checkGuarantee(params, guarantee);
    return {
        schema: "fungi.substrate.snapshot.v1",
        lane,
        params,
        guarantee,
        pBad: check.pBad,
        epsilonModeled: check.epsilonModeled,
        met: check.met,
    };
}
export function canonicalSnapshot(s) {
    const p = s.params;
    const g = s.guarantee;
    return JSON.stringify({
        schema: s.schema,
        lane: s.lane,
        params: { seed: p.seed, phaseDriftSigma: p.phaseDriftSigma, crosstalkCoeff: p.crosstalkCoeff, laneFailureProb: p.laneFailureProb, readoutSigma: p.readoutSigma },
        guarantee: { resultId: g.resultId, epsilonDeclared: g.epsilonDeclared, redundancyN: g.redundancyN, mustCommit: g.mustCommit },
        pBad: s.pBad,
        epsilonModeled: s.epsilonModeled,
        met: s.met,
    });
}
export function verifySubstrateSnapshot(snapshot) {
    let fresh;
    try {
        fresh = checkGuarantee(snapshot.params, snapshot.guarantee);
    }
    catch (e) {
        return { consistent: false, met: false, admit: false, reason: `snapshot params/guarantee invalid: ${e.message}` };
    }
    const eq = (a, b) => Math.abs(a - b) <= 1e-12;
    const consistent = eq(fresh.pBad, snapshot.pBad) &&
        eq(fresh.epsilonModeled, snapshot.epsilonModeled) &&
        fresh.met === snapshot.met;
    const met = fresh.met;
    const admit = consistent && met;
    const reason = !consistent
        ? "snapshot figures DIVERGE from the model re-derivation — tampered or gamed (rejected)"
        : !met
            ? "guarantee NOT met under the modeled noise (tolerance unachievable at the declared redundancy)"
            : "consistent with the model and guarantee met";
    return { consistent, met, admit, reason };
}
