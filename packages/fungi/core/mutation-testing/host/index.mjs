// index.mjs — Public API of @galerina/mutation-testing.
// Zero packages-ts imports, zero JS regexes, zero Set/Map.

import {
  MANIFEST_SNAPSHOT,
  b,
  callObservations,
  callPolicy,
  isSafeI32,
  loadPinnedZeroImportWasm,
  scrubInstanceMemory,
  sha256Hex,
  wasm,
} from "./_k3.mjs";
import {
  FAULT_CLASS,
  FAULT_CLASS_NAMES,
  MEMORY_ENVELOPE_CATALOGUE,
  MUTANT_KIND,
  MUTANT_STATE_NAMES,
  MUTATION_POLICY_SELF_CATALOGUE,
  evaluateCatalogueCoverageK3,
  isValidClaimId,
  isValidFlowName,
  validateCatalogue,
  validateClaim,
} from "./catalogue.mjs";
import { runMutationSuite } from "./runner.mjs";

export const policy = Object.freeze({
  isBinaryFlag: (v) => callPolicy("isBinaryFlag", v),
  isK3Code: (v) => callPolicy("isK3Code", v),
  faultClassValidK3: (classId) => callPolicy("faultClassValidK3", classId),
  mutantKindValidK3: (kind) => callPolicy("mutantKindValidK3", kind),
  classifyMutantStateCode: (
    compileOk,
    timedOut,
    trappedOrRuntimeErr,
    signatureMatched,
    baselineMatched,
    behavioralDiffObserved,
    predictedDiffMatched,
    pinOnlyFailure,
    mutantKind,
  ) =>
    callPolicy(
      "classifyMutantStateCode",
      compileOk,
      timedOut,
      trappedOrRuntimeErr,
      signatureMatched,
      baselineMatched,
      behavioralDiffObserved,
      predictedDiffMatched,
      pinOnlyFailure,
      mutantKind,
    ),
  classifyMutantOutcomeK3: (
    compileOk,
    timedOut,
    trappedOrRuntimeErr,
    signatureMatched,
    baselineMatched,
    behavioralDiffObserved,
    predictedDiffMatched,
    pinOnlyFailure,
    mutantKind,
  ) =>
    callPolicy(
      "classifyMutantOutcomeK3",
      compileOk,
      timedOut,
      trappedOrRuntimeErr,
      signatureMatched,
      baselineMatched,
      behavioralDiffObserved,
      predictedDiffMatched,
      pinOnlyFailure,
      mutantKind,
    ),
  wasmZeroImportGateK3: (compiledOk, importCount, exportPresent, arityMatched, trapReasonZero) =>
    callPolicy("wasmZeroImportGateK3", compiledOk, importCount, exportPresent, arityMatched, trapReasonZero),
  sourceRestoreIntegrityK3: (tempDirIsolated, workingTreeUntouched, preHashMatchPostHash, tempDirCleaned) =>
    callPolicy("sourceRestoreIntegrityK3", tempDirIsolated, workingTreeUntouched, preHashMatchPostHash, tempDirCleaned),
  catalogueCoverageK3: (c1, c2, c3, c4, c5, c6) =>
    callPolicy("catalogueCoverageK3", c1, c2, c3, c4, c5, c6),
  suiteAdmissionK3: (
    behavioralTotal,
    behavioralKilled,
    behavioralSurvived,
    unresolvedCount,
    equivalentConfirmed,
    equivalentDisproved,
    restoreIntegrityK3,
  ) =>
    callPolicy(
      "suiteAdmissionK3",
      behavioralTotal,
      behavioralKilled,
      behavioralSurvived,
      unresolvedCount,
      equivalentConfirmed,
      equivalentDisproved,
      restoreIntegrityK3,
    ),
  behavioralKillScoreBps: (behavioralKilled, behavioralSurvived, unresolvedCount) =>
    callPolicy("behavioralKillScoreBps", behavioralKilled, behavioralSurvived, unresolvedCount),
});

export const observations = Object.freeze({
  mutationEvidence: (original, altered, expected, predicted) =>
    callObservations("mutationEvidence", original, altered, expected, predicted),
  mutationExit: (evidence) => callObservations("mutationExit", evidence),
});

export {
  MANIFEST_SNAPSHOT,
  b,
  isSafeI32,
  loadPinnedZeroImportWasm,
  scrubInstanceMemory,
  sha256Hex,
  wasm,
  FAULT_CLASS,
  FAULT_CLASS_NAMES,
  MUTANT_KIND,
  MUTANT_STATE_NAMES,
  MEMORY_ENVELOPE_CATALOGUE,
  MUTATION_POLICY_SELF_CATALOGUE,
  isValidClaimId,
  isValidFlowName,
  validateClaim,
  validateCatalogue,
  evaluateCatalogueCoverageK3,
  runMutationSuite,
};
