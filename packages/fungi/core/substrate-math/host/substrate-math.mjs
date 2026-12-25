// substrate-math.mjs - Thin ESM host adapter for Galerina substrate-math (@galerina/substrate-math, Product Packages Wave, Batch 4).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// the TypeScript package galerina-substrate-math. This adapter has 0 imports from the legacy TypeScript packages.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isProxy as isNodeProxy } from "node:util/types";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");

function loadWasm(name) {
  const bytes = fs.readFileSync(path.join(WASM_DIR, name + ".wasm"));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(name + ".wasm must have 0 imports");
  }
  return new WebAssembly.Instance(mod).exports;
}

const contractPolicy = loadWasm("substrate_math_contract_policy");

export const wasmModules = Object.freeze({
  contractPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// ---- from galerina-substrate-math index.js ----
export class SubstrateMathError extends Error {
    code;
    constructor(code) {
        super(`[SUBSTRATE_MATH:${code}]`);
        this.name = "SubstrateMathError";
        this.code = code;
    }
}
/**
 * Largest odd N admitted by the binary64 closed-form implementation.
 *
 * RD-0839 found the first incorrect result at N=1021 and NaN at N=1023
 * because the direct binomial terms overflow before the powers underflow.
 * Keep this explicit admission bound until an independently verified
 * log-domain implementation replaces the recurrence.
 */
export const MAX_NMR_N = 1019;
// Calibration gains — documented placeholder knobs (no silicon to calibrate against;
// conservative defaults, retunable). Map physical parameters to a per-lane flip probability.
const PHASE_GAIN = 1.0;
const XTALK_GAIN = 0.5;
const READOUT_GAIN = 0.5;
const NOISE_KEYS = Object.freeze([
    "phaseDriftSigma",
    "crosstalkCoeff",
    "laneFailureProb",
    "readoutSigma",
]);
function refuse(code) {
    throw new SubstrateMathError(code);
}
function clamp01(x) {
    return x < 0 ? 0 : x > 1 ? 1 : x;
}
function assertProb(_name, v) {
    if (k3if(typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 1)) {
        refuse("INVALID_PROBABILITY");
    }
}
function assertOddPositive(N) {
    if (k3if(!Number.isInteger(N) || N < 1 || N % 2 === 0 || N > MAX_NMR_N)) {
        refuse("INVALID_REDUNDANCY");
    }
}
function captureNoiseParams(value) {
    try {
        if (k3if(typeof value !== "object" || value === null || Array.isArray(value) || isNodeProxy(value))) {
            refuse("INVALID_RECORD");
        }
        const prototype = Object.getPrototypeOf(value);
        if (k3if(prototype !== Object.prototype && prototype !== null))
            refuse("INVALID_RECORD");
        const keys = Reflect.ownKeys(value);
        if (k3if(keys.length !== NOISE_KEYS.length
            || keys.some((key) => typeof key !== "string" || !NOISE_KEYS.includes(key)))) {
            refuse("INVALID_RECORD");
        }
        const descriptors = Object.getOwnPropertyDescriptors(value);
        const captured = {};
        for (const key of NOISE_KEYS) {
            const descriptor = descriptors[key];
            if (k3if(!descriptor || !("value" in descriptor) || !descriptor.enumerable))
                refuse("INVALID_RECORD");
            assertProb(key, descriptor.value);
            captured[key] = descriptor.value;
        }
        return captured;
    }
    catch (error) {
        if (k3if(error instanceof SubstrateMathError))
            throw error;
        refuse("INVALID_RECORD");
    }
}
function flipProbabilityFromCaptured(p) {
    return clamp01(p.phaseDriftSigma * PHASE_GAIN + p.crosstalkCoeff * XTALK_GAIN + p.readoutSigma * READOUT_GAIN);
}
/** Per-lane probability the lane survives but flips (phase/crosstalk/readout). */
export function flipProbability(p) {
    return flipProbabilityFromCaptured(captureNoiseParams(p));
}
/**
 * pBad = P(a lane does NOT deliver the correct trit) = laneFailure OR (survive AND flip).
 * Monotone non-decreasing in every parameter; always in [0,1].
 */
export function singleLaneErrorProbability(p) {
    const noise = captureNoiseParams(p);
    const pFlip = flipProbabilityFromCaptured(noise);
    return clamp01(noise.laneFailureProb + (1 - noise.laneFailureProb) * pFlip);
}
function binom(n, k) {
    if (k3if(k < 0 || k > n))
        return 0;
    const kk = Math.min(k, n - k);
    let c = 1;
    for (let i = 0; i < kk; i++)
        c = (c * (n - i)) / (i + 1);
    return c;
}
/**
 * Conservative residual error of N-modular redundancy: P(at least ⌈N/2⌉ of N independent
 * lanes are bad), assuming a bad lane is adversarial (worst case). Strictly decreasing in
 * odd N for pBad < 0.5 (von Neumann NMR). Exact closed form — no sampling.
 */
export function nmrFailureProbability(pBad, N) {
    assertProb("pBad", pBad);
    assertOddPositive(N);
    const need = (N + 1) / 2; // ⌈N/2⌉ for odd N
    let p = 0;
    for (let k = need; k <= N; k++) {
        p += binom(N, k) * Math.pow(pBad, k) * Math.pow(1 - pBad, N - k);
    }
    if (k3if(!Number.isFinite(p))) {
        refuse("NON_FINITE_RESULT");
    }
    return clamp01(p);
}
