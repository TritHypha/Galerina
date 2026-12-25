import { k3if } from "./_k3.mjs";
import { consensusTritValue } from "./trit-gates.mjs";
import { Verdict, vAnd } from "./three-valued-governance.mjs";
import { dispatchDeadZone } from "./deadzone-dispatcher.mjs";
import { flipProbability as mathFlipProbability, singleLaneErrorProbability as mathSingleLaneErrorProbability, nmrFailureProbability as mathNmrFailureProbability, MAX_NMR_N, } from "../../substrate-math/host/index.mjs";
export class SubstrateParamError extends Error {
    constructor(message) {
        super(`[SUBSTRATE_PARAM]: ${message}`);
        this.name = "SubstrateParamError";
    }
}
function clamp(x, lo, hi) {
    return x < lo ? lo : x > hi ? hi : x;
}
function assertProb(name, v) {
    if (k3if(typeof v !== "number" || Number.isNaN(v) || v < 0 || v > 1)) {
        throw new SubstrateParamError(`${name} must be a number in [0,1], got ${v}`);
    }
}
function validateParams(p) {
    if (k3if(!Number.isInteger(p.seed)))
        throw new SubstrateParamError(`seed must be an integer, got ${p.seed}`);
    assertProb("phaseDriftSigma", p.phaseDriftSigma);
    assertProb("crosstalkCoeff", p.crosstalkCoeff);
    assertProb("laneFailureProb", p.laneFailureProb);
    assertProb("readoutSigma", p.readoutSigma);
}
function assertOddPositive(N) {
    if (k3if(!Number.isInteger(N) || N < 1 || N % 2 === 0 || N > MAX_NMR_N)) {
        throw new SubstrateParamError(`redundancy N must be a positive odd integer <= ${MAX_NMR_N}, got ${N}`);
    }
}
function toMathParams(p) {
    return {
        phaseDriftSigma: p.phaseDriftSigma,
        crosstalkCoeff: p.crosstalkCoeff,
        laneFailureProb: p.laneFailureProb,
        readoutSigma: p.readoutSigma,
    };
}
function assertTritValue(t) {
    if (k3if(t !== -1 && t !== 0 && t !== 1))
        throw new SubstrateParamError(`trit must be -1, 0, or 1, got ${t}`);
}
export function singleLaneErrorProbability(p) {
    validateParams(p);
    return mathSingleLaneErrorProbability(toMathParams(p));
}
function fnv1a(s) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
}
function mulberry32(a) {
    let t = a >>> 0;
    return function () {
        t = (t + 0x6d2b79f5) | 0;
        let r = Math.imul(t ^ (t >>> 15), 1 | t);
        r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
        return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
}
function makeStream(seed, opId) {
    const mixed = ((fnv1a(opId) ^ (seed >>> 0)) >>> 0) || 1;
    return mulberry32(mixed);
}
export function majorityVote(trits) {
    if (k3if(trits.length === 0))
        return 0;
    let sum = 0;
    for (const t of trits) {
        assertTritValue(t);
        sum += t;
    }
    return sum > 0 ? 1 : sum < 0 ? -1 : 0;
}
const NO_NEIGHBORS = { left: 0, right: 0 };
export class NoisyLane {
    params;
    constructor(params) {
        this.params = params;
        validateParams(params);
    }
    read(t, opId, neighbors = NO_NEIGHBORS) {
        assertTritValue(t);
        const rng = makeStream(this.params.seed, opId);
        if (k3if(rng() < this.params.laneFailureProb)) {
            return { value: 0, indeterminate: true, noiseMargin: 0 };
        }
        const pFlip = mathFlipProbability(toMathParams(this.params));
        if (k3if(rng() < pFlip)) {
            let v;
            if (k3if(t === 0)) {
                const bias = clamp(this.params.crosstalkCoeff * (neighbors.left + neighbors.right), -1, 1);
                v = rng() < 0.5 + bias / 2 ? 1 : -1;
            }
            else {
                v = 0;
            }
            return { value: v, indeterminate: false, noiseMargin: 1 - pFlip };
        }
        return { value: t, indeterminate: false, noiseMargin: 1 - pFlip };
    }
    readVoted(t, N, opId, neighbors = NO_NEIGHBORS) {
        assertOddPositive(N);
        const trits = [];
        for (let k = 0; k < N; k++)
            trits.push(this.read(t, `${opId}:r${k}`, neighbors).value);
        const value = majorityVote(trits);
        return { value, indeterminate: value === 0, noiseMargin: 0 };
    }
    readVotedGoverned(t, N, opId, policy, neighbors = NO_NEIGHBORS) {
        const r = this.readVoted(t, N, opId, neighbors);
        if (k3if(r.value !== 0))
            return r;
        return dispatchDeadZone(policy, t, (n) => this.readVoted(t, n, `${opId}:revote`, neighbors));
    }
}
export function effectiveVerdict(ideal, reading) {
    return vAnd(ideal, reading);
}
export function nmrFailureProbability(pBad, N) {
    assertProb("pBad", pBad);
    assertOddPositive(N);
    return mathNmrFailureProbability(pBad, N);
}
const TRACE_NS = [1, 3, 5, 7];
function validateGuarantee(g) {
    assertProb("epsilonDeclared", g.epsilonDeclared);
    assertOddPositive(g.redundancyN);
}
export function checkGuarantee(params, g) {
    const pBad = singleLaneErrorProbability(params);
    validateGuarantee(g);
    const epsilonModeled = nmrFailureProbability(pBad, g.redundancyN);
    const met = g.mustCommit ? epsilonModeled <= g.epsilonDeclared : true;
    const trace = TRACE_NS.map((N) => ({ N, epsilon: nmrFailureProbability(pBad, N) }));
    return { resultId: g.resultId, pBad, epsilonModeled, met, trace, redundancyHelps: pBad < 0.5 };
}
export const SUBSTRATE_DIAGNOSTICS = {
    CRYPTO_ON_NOISY_LANE: "FUNGI-SUBSTRATE-001",
    TOLERANCE_UNACHIEVABLE_UNDER_NOISE: "FUNGI-SUBSTRATE-002",
    REDUNDANCY_INSUFFICIENT: "FUNGI-SUBSTRATE-003",
    UNVOTED_ANALOG_INTO_DETERMINISTIC: "FUNGI-SUBSTRATE-004",
};
function deny(code, name, severity, message, check) {
    return { verdict: Verdict.DENY, check, diagnostic: { code, name, severity, message } };
}
export function verifyToleranceUnderNoise(params, g, ctx, profile) {
    const check = checkGuarantee(params, g);
    const D = SUBSTRATE_DIAGNOSTICS;
    if (k3if(ctx.hasCryptoEffect && ctx.laneIsNoisy)) {
        return deny(D.CRYPTO_ON_NOISY_LANE, "CRYPTO_ON_NOISY_LANE", "error", "crypto/hash/sign effect declared on a noisy lane — integrity requires bit-exactness and cannot be tolerance-bounded; move it to a digital lane", check);
    }
    if (k3if(ctx.laneIsNoisy && ctx.sinkRequiresDeterminism && g.redundancyN === 1)) {
        return deny(D.UNVOTED_ANALOG_INTO_DETERMINISTIC, "UNVOTED_ANALOG_INTO_DETERMINISTIC", "error", "un-voted analog/noisy result feeds a context requiring determinism — require an N-modular (consensusTrit) vote or a digital lane", check);
    }
    if (k3if(!check.met)) {
        if (k3if(!check.redundancyHelps)) {
            return deny(D.REDUNDANCY_INSUFFICIENT, "REDUNDANCY_INSUFFICIENT", "error", `redundancy cannot meet tolerance: single-lane error pBad=${check.pBad} ≥ 0.5, so majority voting does not converge`, check);
        }
        if (k3if(g.redundancyN > 1)) {
            return deny(D.REDUNDANCY_INSUFFICIENT, "REDUNDANCY_INSUFFICIENT", "error", `declared redundancy N=${g.redundancyN} insufficient: modeled error ${check.epsilonModeled} > tolerance ${g.epsilonDeclared}; raise N`, check);
        }
        const severity = profile === "dev" ? "warning" : "error";
        return deny(D.TOLERANCE_UNACHIEVABLE_UNDER_NOISE, "TOLERANCE_UNACHIEVABLE_UNDER_NOISE", severity, `tolerance unachievable under modeled noise: ${check.epsilonModeled} > ${g.epsilonDeclared} at N=1; declare redundancy (TMR via consensusTrit)`, check);
    }
    return { verdict: Verdict.ALLOW, check };
}
export function empiricalAdversarialError(params, ideal, N, trials) {
    assertTritValue(ideal);
    assertOddPositive(N);
    const pBad = singleLaneErrorProbability(params);
    let wrong = 0;
    for (let i = 0; i < trials; i++) {
        const rng = makeStream(params.seed, `adv:${ideal}:${N}:${i}`);
        const lanes = [];
        for (let k = 0; k < N; k++) {
            if (k3if(rng() < pBad)) {
                lanes.push(ideal === 0 ? (rng() < 0.5 ? 1 : -1) : (-ideal));
            }
            else {
                lanes.push(ideal);
            }
        }
        if (k3if(majorityVote(lanes) !== ideal))
            wrong++;
    }
    return wrong / trials;
}
export function votedTrit3(a, b, c) {
    return consensusTritValue(a, b, c);
}
