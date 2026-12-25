// substrate-math.mjs - ESM host adapter for Galerina substrate-math (@galerina/substrate-math).
//
// Pure decisions live in zero-import .fungi WASM modules under ../wasm/:
//   substrate_math_contract_policy - K3 primitives, refusal gate, caught-error rethrow decision
//   substrate_math_bounds_policy   - probability admission, odd-redundancy admission (safe Int64 N),
//                                    binomial guard and term count, loop continuation, majority
//                                    threshold, clamp01 branch selection, non-finite result refusal
//   substrate_math_record_policy   - noise-record shape, prototype, own-key set, noise-key
//                                    membership, and descriptor admission
// The zero-import loader, safe-integer guards, and lone-surrogate-safe string equality come
// from @galerina/core-helpers via ./_k3.mjs.
//
// IEEE-754 arithmetic (the calibration gains, binomial recurrence, and Math.pow terms) stays
// in this adapter: v1 standalone WASM does not lower Math.pow, and Math.pow is not equal to
// repeated multiplication, so moving it would break bit-exact parity. Every branch that
// guards that arithmetic is decided in WASM. IEEE-754 comparisons are passed as binary
// observation flags because non-finite Float arguments trap in v1 WASM.
// Public API shapes, error codes, and edge-case semantics match the legacy TypeScript package galerina-substrate-math.

import { isProxy as isNodeProxy } from "node:util/types";
import { wasm, b, isSafeI64, toI64, stringsEqualK3 } from "./_k3.mjs";

const cp = wasm.contractPolicy;
const bp = wasm.boundsPolicy;
const rp = wasm.recordPolicy;

export const wasmModules = Object.freeze({
  contractPolicy: cp,
  boundsPolicy: bp,
  recordPolicy: rp,
});

// A validation verdict proceeds only on exactly -1 (ok). +1 and UNKNOWN (0) refuse.
function refuses(verdict) {
  return cp.refusalRequiredK3(verdict) === 1;
}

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

// Calibration gains - documented placeholder knobs (no silicon to calibrate against;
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

// Legacy: x < 0 ? 0 : x > 1 ? 1 : x. The branch is selected in WASM.
function clamp01(x) {
  const choice = bp.clampChoiceK3(b(x < 0), b(x > 1));
  if (choice === 1) return 0;
  if (choice === -1) return 1;
  return x;
}

// Legacy assertProb: typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 1.
// Flags follow the legacy short-circuit order so later operands are observed only when reached.
function probabilityInvalidK3(v) {
  if (typeof v !== "number") return bp.probabilityInvalidK3(0, 0, 0, 0);
  if (!Number.isFinite(v)) return bp.probabilityInvalidK3(1, 0, 0, 0);
  return bp.probabilityInvalidK3(1, 1, b(v < 0), b(v > 1));
}

function assertProb(_name, v) {
  if (refuses(probabilityInvalidK3(v))) {
    refuse("INVALID_PROBABILITY");
  }
}

// Legacy assertOddPositive: !Number.isInteger(N) || N < 1 || N % 2 === 0 || N > MAX_NMR_N.
// A safe integer is decided entirely in WASM. Any other N is not a safe integer, and every
// such N fails the legacy test (non-integers, and integers beyond the safe range).
function assertOddPositive(N) {
  let verdict;
  if (isSafeI64(N)) {
    verdict = bp.redundancyInvalidK3(1, toI64(N));
  } else {
    verdict = bp.redundancyInvalidK3(0, 0n);
  }
  if (refuses(verdict)) {
    refuse("INVALID_REDUNDANCY");
  }
}

function recordShapeInvalidK3(value) {
  if (typeof value !== "object") return rp.recordShapeInvalidK3(0, 0, 0, 0);
  if (value === null) return rp.recordShapeInvalidK3(1, 1, 0, 0);
  if (Array.isArray(value)) return rp.recordShapeInvalidK3(1, 0, 1, 0);
  return rp.recordShapeInvalidK3(1, 0, 0, b(isNodeProxy(value)));
}

// Legacy: NOISE_KEYS.includes(key), decided by lone-surrogate-safe equality in core-helpers
// and membership in WASM.
function noiseKeyMemberK3(key) {
  return rp.noiseKeyMemberK3(
    b(stringsEqualK3(key, NOISE_KEYS[0]) === 1),
    b(stringsEqualK3(key, NOISE_KEYS[1]) === 1),
    b(stringsEqualK3(key, NOISE_KEYS[2]) === 1),
    b(stringsEqualK3(key, NOISE_KEYS[3]) === 1),
  );
}

// Legacy: keys.some((key) => typeof key !== "string" || !NOISE_KEYS.includes(key)).
function unknownKeyFlag(keys) {
  let flag = 0;
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    let unknown;
    if (typeof key !== "string") {
      unknown = rp.ownKeyUnknownK3(0, -1);
    } else {
      unknown = rp.ownKeyUnknownK3(1, noiseKeyMemberK3(key));
    }
    if (unknown === 1) flag = 1;
    if (unknown === 0) flag = 1;
  }
  return flag;
}

function recordKeysInvalidK3(keys) {
  const length = keys.length;
  const safe = isSafeI64(length);
  if (length !== NOISE_KEYS.length) {
    return rp.recordKeysInvalidK3(b(safe), safe ? BigInt(length) : 0n, 0);
  }
  return rp.recordKeysInvalidK3(b(safe), safe ? BigInt(length) : 0n, unknownKeyFlag(keys));
}

function descriptorInvalidK3(descriptor) {
  if (!descriptor) return rp.descriptorInvalidK3(0, 0, 0);
  if (!("value" in descriptor)) return rp.descriptorInvalidK3(1, 0, 0);
  return rp.descriptorInvalidK3(1, 1, b(descriptor.enumerable));
}

function captureNoiseParams(value) {
  try {
    if (refuses(recordShapeInvalidK3(value))) {
      refuse("INVALID_RECORD");
    }
    const prototype = Object.getPrototypeOf(value);
    if (refuses(rp.recordPrototypeInvalidK3(b(prototype === Object.prototype), b(prototype === null)))) {
      refuse("INVALID_RECORD");
    }
    const keys = Reflect.ownKeys(value);
    if (refuses(recordKeysInvalidK3(keys))) {
      refuse("INVALID_RECORD");
    }
    const descriptors = Object.getOwnPropertyDescriptors(value);
    const captured = {};
    for (const key of NOISE_KEYS) {
      const descriptor = descriptors[key];
      if (refuses(descriptorInvalidK3(descriptor))) {
        refuse("INVALID_RECORD");
      }
      assertProb(key, descriptor.value);
      captured[key] = descriptor.value;
    }
    return captured;
  } catch (error) {
    if (cp.rethrowCaughtK3(b(error instanceof SubstrateMathError)) === 1) {
      throw error;
    }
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
  if (bp.binomOutOfRangeK3(toI64(k), toI64(n)) === 1) return 0;
  const kk = Number(bp.binomTermCount(toI64(k), toI64(n - k)));
  let c = 1;
  let i = 0;
  while (bp.loopContinuesK3(toI64(i), toI64(kk)) === 1) {
    c = (c * (n - i)) / (i + 1);
    i += 1;
  }
  return c;
}

/**
 * Conservative residual error of N-modular redundancy: P(at least ceil(N/2) of N independent
 * lanes are bad), assuming a bad lane is adversarial (worst case). Strictly decreasing in
 * odd N for pBad < 0.5 (von Neumann NMR). Exact closed form - no sampling.
 */
export function nmrFailureProbability(pBad, N) {
  assertProb("pBad", pBad);
  assertOddPositive(N);
  const need = Number(bp.nmrMajorityThreshold(toI64(N)));
  let p = 0;
  let k = need;
  while (bp.inclusiveLoopContinuesK3(toI64(k), toI64(N)) === 1) {
    p += binom(N, k) * Math.pow(pBad, k) * Math.pow(1 - pBad, N - k);
    k += 1;
  }
  if (refuses(bp.nonFiniteResultK3(b(Number.isFinite(p))))) {
    refuse("NON_FINITE_RESULT");
  }
  return clamp01(p);
}
