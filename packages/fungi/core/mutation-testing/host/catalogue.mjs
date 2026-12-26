// catalogue.mjs — Per-claim mutant catalogue covering all six required fault classes
// (docs/TODO.md owner t1352u) for Galerina core .fungi modules and user .fungi apps.
// Zero packages-ts imports, zero JS regexes, zero Set/Map.

import { b, callPolicy, isSafeI32 } from "./_k3.mjs";

export const FAULT_CLASS = Object.freeze({
  GUARD_DROP_OR_WIDEN: 1,
  BOUNDARY_OFF_BY_ONE: 2,
  DENY_OVER_UNKNOWN_DOMINANCE: 3,
  OUT_OF_DOMAIN_AND_WIRE_MINUS_128: 4,
  CANCEL_WORKER_WITHHOLDING: 5,
  AND_TO_OR_SWAP: 6,
});

export const FAULT_CLASS_NAMES = Object.freeze({
  1: "GUARD_DROP_OR_WIDEN",
  2: "BOUNDARY_OFF_BY_ONE",
  3: "DENY_OVER_UNKNOWN_DOMINANCE",
  4: "OUT_OF_DOMAIN_AND_WIRE_MINUS_128",
  5: "CANCEL_WORKER_WITHHOLDING",
  6: "AND_TO_OR_SWAP",
});

export const MUTANT_KIND = Object.freeze({
  BEHAVIORAL: 1,
  EQUIVALENT: 2,
});

export const MUTANT_STATE_NAMES = Object.freeze({
  0: "UNRESOLVED_INVALID_INPUT",
  1: "KILLED",
  2: "SURVIVED",
  3: "UNRESOLVED_COMPILE_ERROR",
  4: "UNRESOLVED_TIMEOUT",
  5: "UNRESOLVED_RUNTIME_OR_TRAP",
  6: "UNRESOLVED_SIGNATURE_DRIFT",
  7: "UNRESOLVED_BASELINE_MISMATCH",
  8: "UNRESOLVED_UNEXPECTED_DIFF",
  9: "SURVIVED_PIN_ONLY_REJECTED",
  10: "EQUIVALENT_CONFIRMED_SEPARATE",
  11: "EQUIVALENT_DISPROVED_BEHAVIORAL",
});

function isAsciiLower(code) {
  return code >= 97 && code <= 122;
}

function isAsciiUpper(code) {
  return code >= 65 && code <= 90;
}

function isAsciiDigit(code) {
  return code >= 48 && code <= 57;
}

export function isValidClaimId(id) {
  if (typeof id !== "string" || id.length < 1 || id.length > 64) return false;
  if (!isAsciiLower(id.charCodeAt(0))) return false;
  for (let i = 1; i < id.length; i++) {
    const c = id.charCodeAt(i);
    if (!isAsciiLower(c) && !isAsciiDigit(c) && c !== 45 && c !== 95) return false;
  }
  return true;
}

export function isValidFlowName(name) {
  if (typeof name !== "string" || name.length < 1 || name.length > 80) return false;
  const first = name.charCodeAt(0);
  if (!isAsciiLower(first) && !isAsciiUpper(first) && first !== 95) return false;
  for (let i = 1; i < name.length; i++) {
    const c = name.charCodeAt(i);
    if (!isAsciiLower(c) && !isAsciiUpper(c) && !isAsciiDigit(c) && c !== 95) return false;
  }
  return true;
}

export function validateClaim(claim) {
  if (!claim || typeof claim !== "object") return false;
  if (!isValidClaimId(claim.id)) return false;
  if (!isValidFlowName(claim.flow)) return false;
  if (typeof claim.find !== "string" || claim.find.length === 0 || claim.find.length > 2048) return false;
  if (typeof claim.edit !== "string" || claim.edit.length > 2048 || claim.find === claim.edit) return false;
  if (callPolicy("faultClassValidK3", claim.faultClass) !== 1) return false;
  const kind = claim.kind === undefined ? MUTANT_KIND.BEHAVIORAL : claim.kind;
  if (callPolicy("mutantKindValidK3", kind) !== 1) return false;
  if (!Array.isArray(claim.args) || claim.args.length > 32) return false;
  for (let i = 0; i < claim.args.length; i++) {
    if (!isSafeI32(claim.args[i])) return false;
  }
  if (!isSafeI32(claim.expected)) return false;
  if (kind === MUTANT_KIND.BEHAVIORAL) {
    if (!isSafeI32(claim.predictedFault) || claim.predictedFault === claim.expected) return false;
  }
  return true;
}

export function validateCatalogue(claims) {
  if (!Array.isArray(claims) || claims.length === 0 || claims.length > 128) return false;
  const seenIds = [];
  for (let i = 0; i < claims.length; i++) {
    const claim = claims[i];
    if (!validateClaim(claim)) return false;
    for (let j = 0; j < seenIds.length; j++) {
      if (seenIds[j] === claim.id) return false;
    }
    seenIds.push(claim.id);
  }
  return true;
}

export function evaluateCatalogueCoverageK3(claims) {
  if (!Array.isArray(claims)) return -1;
  let has1 = 0;
  let has2 = 0;
  let has3 = 0;
  let has4 = 0;
  let has5 = 0;
  let has6 = 0;
  for (let i = 0; i < claims.length; i++) {
    const fc = claims[i] && claims[i].faultClass;
    if (fc === 1) has1 = 1;
    else if (fc === 2) has2 = 1;
    else if (fc === 3) has3 = 1;
    else if (fc === 4) has4 = 1;
    else if (fc === 5) has5 = 1;
    else if (fc === 6) has6 = 1;
  }
  return callPolicy("catalogueCoverageK3", b(has1 === 1), b(has2 === 1), b(has3 === 1), b(has4 === 1), b(has5 === 1), b(has6 === 1));
}

// Built-in 6-class per-claim mutant catalogue for packages/fungi/core/memory-envelope/src/memory_envelope.fungi
// (explicitly motivated by the Row B2 finding cited in docs/TODO.md).
export const MEMORY_ENVELOPE_CATALOGUE = Object.freeze([
  Object.freeze({
    id: "mem-env-guard-drop-child-mem",
    faultClass: FAULT_CLASS.GUARD_DROP_OR_WIDEN,
    kind: MUTANT_KIND.BEHAVIORAL,
    find: "if childMem > parentMem { return -1 }",
    edit: "if childMem > parentMem { return 1 }",
    flow: "k3MemEnvelope",
    args: Object.freeze([200, 100, 10, 10, 10, 10, 1]),
    expected: -1,
    predictedFault: 1,
  }),
  Object.freeze({
    id: "mem-env-boundary-gen-ceiling",
    faultClass: FAULT_CLASS.BOUNDARY_OFF_BY_ONE,
    kind: MUTANT_KIND.BEHAVIORAL,
    find: "if generation >= maxGeneration { return -1 }",
    edit: "if generation > maxGeneration { return -1 }",
    flow: "k3MemIdentityNext",
    args: Object.freeze([1, 1, 1, 1, 5, 5, 1]),
    expected: -1,
    predictedFault: 1,
  }),
  Object.freeze({
    id: "mem-env-deny-over-unknown",
    faultClass: FAULT_CLASS.DENY_OVER_UNKNOWN_DOMINANCE,
    kind: MUTANT_KIND.BEHAVIORAL,
    find: "if evidenceComplete == 0 { return k3MemAnd(0, joined) }",
    edit: "if evidenceComplete == 0 { return 0 }",
    flow: "k3MemAdmit",
    args: Object.freeze([-1, 1, 1, 0, 0, 0]),
    expected: -1,
    predictedFault: 0,
  }),
  Object.freeze({
    id: "mem-env-wire-minus-128",
    faultClass: FAULT_CLASS.OUT_OF_DOMAIN_AND_WIRE_MINUS_128,
    kind: MUTANT_KIND.BEHAVIORAL,
    find: "if v < -1 { return 0 }",
    edit: "if v < -129 { return 0 }",
    flow: "k3MemDomainOk",
    args: Object.freeze([-128]),
    expected: 0,
    predictedFault: 1,
  }),
  Object.freeze({
    id: "mem-env-cancel-worker-active",
    faultClass: FAULT_CLASS.CANCEL_WORKER_WITHHOLDING,
    kind: MUTANT_KIND.BEHAVIORAL,
    find: "if workerActiveOnCancel == 1 { return -1 }",
    edit: "if workerActiveOnCancel == 1 { return 1 }",
    flow: "k3MemCancel",
    args: Object.freeze([0, 1]),
    expected: -1,
    predictedFault: 1,
  }),
  Object.freeze({
    id: "mem-env-and-to-or-swap",
    faultClass: FAULT_CLASS.AND_TO_OR_SWAP,
    kind: MUTANT_KIND.BEHAVIORAL,
    find: "let joined: Int = k3MemAnd(k3MemAnd(identityV, chunkV), k3MemAnd(envelopeV, cancelV))",
    edit: "let joined: Int = k3MemOr(k3MemAnd(identityV, chunkV), k3MemAnd(envelopeV, cancelV))",
    flow: "k3MemAdmit",
    args: Object.freeze([1, 1, -1, 0, 0, 1]),
    expected: -1,
    predictedFault: 1,
  }),
]);

// Built-in self-mutation catalogue for packages/fungi/core/mutation-testing/src/mutation_policy.fungi
export const MUTATION_POLICY_SELF_CATALOGUE = Object.freeze([
  Object.freeze({
    id: "self-m1-timeout-as-killed",
    faultClass: FAULT_CLASS.GUARD_DROP_OR_WIDEN,
    kind: MUTANT_KIND.BEHAVIORAL,
    find: "if timedOut == 1 { return 4 }",
    edit: "if timedOut == 1 { return 1 }",
    flow: "classifyMutantOutcomeK3",
    args: Object.freeze([1, 1, 0, 1, 1, 1, 1, 0, 1]),
    expected: 0,
    predictedFault: 1,
  }),
  Object.freeze({
    id: "self-m2-compile-error-as-killed",
    faultClass: FAULT_CLASS.GUARD_DROP_OR_WIDEN,
    kind: MUTANT_KIND.BEHAVIORAL,
    find: "if compileOk == 0 { return 3 }",
    edit: "if compileOk == 0 { return 1 }",
    flow: "classifyMutantOutcomeK3",
    args: Object.freeze([0, 0, 0, 1, 1, 1, 1, 0, 1]),
    expected: 0,
    predictedFault: 1,
  }),
  Object.freeze({
    id: "self-m3-pin-only-as-killed",
    faultClass: FAULT_CLASS.GUARD_DROP_OR_WIDEN,
    kind: MUTANT_KIND.BEHAVIORAL,
    find: "if behavioralDiffObserved == 0 { return 9 }",
    edit: "if behavioralDiffObserved == 0 { return 1 }",
    flow: "classifyMutantOutcomeK3",
    args: Object.freeze([1, 0, 0, 1, 1, 0, 0, 1, 1]),
    expected: -1,
    predictedFault: 1,
  }),
  Object.freeze({
    id: "self-m4-survived-admitted",
    faultClass: FAULT_CLASS.DENY_OVER_UNKNOWN_DOMINANCE,
    kind: MUTANT_KIND.BEHAVIORAL,
    find: "if behavioralSurvived > 0 { return -1 }",
    edit: "if behavioralSurvived > 0 { return 0 }",
    flow: "suiteAdmissionK3",
    args: Object.freeze([2, 1, 1, 0, 0, 0, 1]),
    expected: -1,
    predictedFault: 0,
  }),
  Object.freeze({
    id: "self-m5-restore-integrity-bypass",
    faultClass: FAULT_CLASS.CANCEL_WORKER_WITHHOLDING,
    kind: MUTANT_KIND.BEHAVIORAL,
    find: "if preHashMatchPostHash == 0 { return -1 }",
    edit: "if preHashMatchPostHash == 0 { return 1 }",
    flow: "sourceRestoreIntegrityK3",
    args: Object.freeze([1, 1, 0, 1]),
    expected: -1,
    predictedFault: 1,
  }),
  Object.freeze({
    id: "self-m6-out-of-domain-k3-code",
    faultClass: FAULT_CLASS.OUT_OF_DOMAIN_AND_WIRE_MINUS_128,
    kind: MUTANT_KIND.BEHAVIORAL,
    find: "if v < -1 { return 0 }",
    edit: "if v < -129 { return 0 }",
    flow: "isK3Code",
    args: Object.freeze([-128]),
    expected: 0,
    predictedFault: 1,
  }),
]);
