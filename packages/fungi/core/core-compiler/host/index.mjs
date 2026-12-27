// index.mjs - Admitted host adapter for @galerina/core-compiler-fungi (Stage 8 + Stage 2 Slices 1 & 2).
import fs from "node:fs";
import { pipeline, diagnostics, fixpoint, wasmModules, k3if, hasVersionHeaderWasm } from "./_k3.mjs";
import { DISPOSITION_PATH, buildDispositionManifest, writeOrVerifyDisposition } from "./disposition.mjs";
import {
  TokenKindId,
  V1_ACTIVE_KEYWORDS,
  V1_FUTURE_RESERVED,
  V1_DEPRECATED_RESERVED,
  lex,
} from "./lexer.mjs";
import {
  TOKEN_STRIDE,
  tokenStreamKind,
  tokenStreamStart,
  tokenStreamEnd,
  tokenStreamValue,
  toFlatTokenStream,
} from "./flat-token-stream.mjs";
import {
  K3_WIRE_ADMIT,
  K3_WIRE_DENY,
  K3_WIRE_UNKNOWN,
  K3_BYTE_ADMIT,
  K3_BYTE_DENY,
  K3_BYTE_UNKNOWN,
  k3ByteIsValid,
  k3ByteToWire,
  k3WireToByte,
  k3WireToK3,
  vAnd,
  foldVerdicts,
  verdictRankToK3,
  verdictBoundaryCollapseK3,
} from "./k3-verdict.mjs";
import {
  SystemCapabilityType,
  EmergencySignalType,
  FloorType,
  CAPABILITY_BIT_POSITION,
  KNOWN_CAPABILITIES,
  CAPABILITY_ALIASES,
  ADMISSION_EXTRA_CAPABILITIES,
  ADMISSION_CAPABILITIES,
  KNOWN_SIGNALS,
  KNOWN_FLOORS,
  capabilityToBitmask,
  resolveCompositeBitmask,
  normalizeCapability,
  isAdmissibleCapability,
  isKnownEmergencySignal,
  normaliseFloor,
  validateTransitionMonotonicity,
  effectMaskSubsetK3,
  effectMaskMonotoneClearK3,
} from "./effect-policy.mjs";
import {
  resolveGovernanceMode,
  flowShape,
  diffGovernance,
  renderGovernanceDiff,
  ANTI_ABUSE_EFFECTS,
  PRIVATE_IP_RANGES,
  FUNGI_NET_001,
  FUNGI_NET_002,
  FUNGI_RUNTIME_006,
  FUNGI_ANTI_ABUSE_001,
  parseNetworkDestinationPolicy,
  isHostAllowed,
} from "./governance-policy.mjs";

export {
  wasmModules,
  k3if,
  DISPOSITION_PATH,
  buildDispositionManifest,
  writeOrVerifyDisposition,
  TokenKindId,
  V1_ACTIVE_KEYWORDS,
  V1_FUTURE_RESERVED,
  V1_DEPRECATED_RESERVED,
  lex,
  TOKEN_STRIDE,
  tokenStreamKind,
  tokenStreamStart,
  tokenStreamEnd,
  tokenStreamValue,
  toFlatTokenStream,
  K3_WIRE_ADMIT,
  K3_WIRE_DENY,
  K3_WIRE_UNKNOWN,
  K3_BYTE_ADMIT,
  K3_BYTE_DENY,
  K3_BYTE_UNKNOWN,
  k3ByteIsValid,
  k3ByteToWire,
  k3WireToByte,
  k3WireToK3,
  vAnd,
  foldVerdicts,
  verdictRankToK3,
  verdictBoundaryCollapseK3,
  SystemCapabilityType,
  EmergencySignalType,
  FloorType,
  CAPABILITY_BIT_POSITION,
  KNOWN_CAPABILITIES,
  CAPABILITY_ALIASES,
  ADMISSION_EXTRA_CAPABILITIES,
  ADMISSION_CAPABILITIES,
  KNOWN_SIGNALS,
  KNOWN_FLOORS,
  capabilityToBitmask,
  resolveCompositeBitmask,
  normalizeCapability,
  isAdmissibleCapability,
  isKnownEmergencySignal,
  normaliseFloor,
  validateTransitionMonotonicity,
  effectMaskSubsetK3,
  effectMaskMonotoneClearK3,
  resolveGovernanceMode,
  flowShape,
  diffGovernance,
  renderGovernanceDiff,
  ANTI_ABUSE_EFFECTS,
  PRIVATE_IP_RANGES,
  FUNGI_NET_001,
  FUNGI_NET_002,
  FUNGI_RUNTIME_006,
  FUNGI_ANTI_ABUSE_001,
  parseNetworkDestinationPolicy,
  isHostAllowed,
};

const MAX_DEFAULT_SOURCE_BYTES = 16 * 1024 * 1024;
const TARGET_CODE = Object.freeze({
  "wasm-standalone": 1,
  "gir": 2,
  "interpreter": 3,
  "native-host": 4,
});
const SEVERITY_CODE = Object.freeze({
  info: 1,
  warning: 2,
  error: 3,
});

export function admitSourceInput(sourceText, { maxBytes = MAX_DEFAULT_SOURCE_BYTES } = {}) {
  if (typeof sourceText !== "string") {
    return Object.freeze({ ok: false, verdict: -1, reason: "sourceText must be a string" });
  }
  const hasHeader = hasVersionHeaderWasm(sourceText);
  const bytes = Buffer.byteLength(sourceText, "utf8");
  const verdict = pipeline.sourceAdmissionK3(hasHeader, bytes, maxBytes);
  return Object.freeze({
    ok: verdict === 1,
    verdict,
    bytes,
    hasVersionHeader: hasHeader === 1,
  });
}

export function evaluatePipelineAdmission(stageResults) {
  if (!stageResults || typeof stageResults !== "object") {
    return Object.freeze({ ok: false, verdict: 0 });
  }
  const verdict = pipeline.pipelineAdmissionK3(
    stageResults.parseClean ? 1 : 0,
    stageResults.typesClean ? 1 : 0,
    stageResults.overflowClean ? 1 : 0,
    stageResults.effectsClean ? 1 : 0,
    stageResults.governanceClean ? 1 : 0,
  );
  return Object.freeze({ ok: verdict === 1, verdict });
}

export function gateBackendTarget(targetName, { strictProduction = true } = {}) {
  const code = TARGET_CODE[targetName] ?? 0;
  const verdict = pipeline.backendTargetGateK3(code, strictProduction ? 1 : 0);
  return Object.freeze({ ok: verdict === 1, verdict, target: targetName });
}

export function evaluateDiagnostics(diagList, { strictWarningsAsErrors = true } = {}) {
  if (!Array.isArray(diagList)) {
    return Object.freeze({ ok: false, verdict: 0, errors: 0, warnings: 0, infos: 0 });
  }
  let errors = 0;
  let warnings = 0;
  let infos = 0;
  for (const d of diagList) {
    const code = SEVERITY_CODE[d?.severity] ?? 0;
    const cls = diagnostics.diagnosticSeverityClassK3(code);
    if (cls === -1) errors++;
    else if (code === 2) warnings++;
    else if (cls === 1) infos++;
    else errors++;
  }
  const verdict = diagnostics.compilationDiagnosticVerdictK3(
    errors,
    warnings,
    strictWarningsAsErrors ? 1 : 0,
  );
  return Object.freeze({ ok: verdict === 1, verdict, errors, warnings, infos });
}

export function evaluateRd0528Retirement({
  stagesCheckClean,
  totalCanonicalStages = 7,
  r3ParityHolds = true,
  mutationKillHolds = true,
  functionalOracleHolds = true,
  bootstrapSeedReady = false,
  bakeWindowComplete = false,
}) {
  const tier1 = fixpoint.rd0528Tier1AuthorityGateK3(
    stagesCheckClean,
    totalCanonicalStages,
    r3ParityHolds ? 1 : 0,
    mutationKillHolds ? 1 : 0,
    functionalOracleHolds ? 1 : 0,
  );
  const tier2 = fixpoint.rd0528Tier2RetirementGateK3(
    tier1 === 1 ? 1 : 0,
    bootstrapSeedReady ? 1 : 0,
    functionalOracleHolds ? 1 : 0,
    bakeWindowComplete ? 1 : 0,
  );
  return Object.freeze({
    tier1Authoritative: tier1 === 1,
    tier1Verdict: tier1,
    tier2Retirable: tier2 === 1,
    tier2Verdict: tier2,
  });
}

export function loadDispositionManifest() {
  return JSON.parse(fs.readFileSync(DISPOSITION_PATH, "utf8"));
}

// Stage 2 Slice 3 — Parser & Core Syntax-Safety Kernels (WASM-backed)
export {
  parseProgram,
  NodeFlags,
  FUNGI_MIN_SUPPORTED_VERSION,
  FUNGI_CURRENT_VERSION,
  MAX_RECORD_FIELDS,
  MAX_REQUIREMENT_CONSTRAINTS,
  genericArgumentKind,
  FUNGI_REQUIREMENT_001,
  FUNGI_REQUIREMENT_005,
  FUNGI_REQUIREMENT_006,
  FUNGI_REQUIREMENT_008,
} from "./parser.mjs";

export {
  validateCoreSyntaxSafety,
  FUNGI_SYNTAX_001,
  FUNGI_SYNTAX_002,
  FUNGI_BINDING_001,
  FUNGI_BINDING_002,
  FUNGI_BINDING_003,
  FUNGI_BINDING_004,
  FUNGI_RAWPTR_001,
  FUNGI_BLOCK_001,
  FUNGI_BLOCK_002,
  FUNGI_BLOCK_003,
  FUNGI_BLOCK_004,
  FUNGI_BLOCK_005,
  FUNGI_BLOCK_006,
  FUNGI_MEMORY_008,
  FUNGI_SAFETY_001,
  FUNGI_SAFETY_002,
  FUNGI_SAFETY_003,
  FUNGI_SAFETY_004,
  FUNGI_SAFETY_005,
  FUNGI_SAFETY_006,
} from "./syntax-safety.mjs";

// Stage 2 Slice 4 — Type, Value-State, and i32-Range Validators (WASM-backed)
export {
  I32_MIN,
  I32_MAX,
  FUNGI_INT_OVF_DEFINITE,
  FUNGI_INT_OVF_UNPROVEN,
  isI32Trap,
  i32AddChecked,
  i32SubChecked,
  i32MulChecked,
  i32DivChecked,
  i32ModChecked,
  i32NegChecked,
  i32AbsChecked,
  i32FromIntegralChecked,
  isInt32TypeName,
  checkI32OverflowRanges,
  applyFixEdits,
  proposeOverflowAutoFix,
} from "./i32-range.mjs";

export {
  TypeId,
  TYPE_QUALIFIERS,
  EffectFlags,
  ComputeCompatibilityFlags,
  FUNGI_TYPE_030,
  FUNGI_TYPE_031,
  resolveTypeId,
  classifyGovernanceQualifier,
  isNumericTypeId,
  isOrderableTypeId,
  isBinaryFloatTypeId,
  isWideningSourceTypeId,
  effectsToFlags,
  effectsSubset,
  parseTensorType,
  tensorElementTypesCompatible,
  tensorDimensionCountsCompatible,
  parseTypeString,
  isAssignmentCompatible,
} from "./type-policy.mjs";

export {
  FUNGI_AFFINE_005,
  FUNGI_GATE_003,
  PassportStage,
  ValueStateFlags,
  SINK_REQUIREMENTS_ENTRIES,
  SINK_REQUIREMENTS_TABLE,
  getSinkRequirement,
  classifyPassportGateStage,
  requiredPassportStage,
  passportTransitionK3,
  passportSinkCheckK3,
  mergeValueStateFlags,
  isUnsafeUngatedK3,
  satisfiesSinkStateK3,
  affineSecretLeaseVerdictK3,
  declassifierShadowVerdictK3,
} from "./value-state.mjs";

// Stage 2 Slice 5 — GIR Lowering & IR Validation Kernels (WASM-backed)
export {
  GIR_SCHEMA_VERSION,
  EFFECT_TO_CAPABILITY,
  validateGirSchemaVersionK3,
  assertGirSchemaVersion,
  classifyLoweringSchemaVersion,
  girEffectEnvelopeK3,
  girProofVerdictK3,
  validateGirProgramInvariantsK3,
  validateWasmImportStringK3,
  wasmImportStringToWATImport,
  decodeFlowDecl,
  decodeFlowPosture,
  isFlowDeclNamed,
  declaredFlowName,
  emitExpr,
  UNOPTIMIZED_IDENTITY_REWRITE,
  emitGIR,
  emitVerifiedUnoptimizedGIR,
  findNodes,
  computeGIRHash,
} from "./gir.mjs";

export {
  ELEMENT_TYPE_TO_TYPED_ARRAY,
  buildTypedArrayLoweringPlan,
  PRODUCTION_ERASURE,
  DEV_ERASURE,
  buildMonomorphisationPlan,
  buildKernelFusionPlan,
  buildLazyIteratorChain,
} from "./lowering-plan.mjs";

export {
  I64_MIN,
  I64_MAX,
  U64_MIN,
  U64_MAX,
  BACKEND_UNLOWERABLE_SCALAR,
  FAST_TIER_UNLOWERABLE_SCALAR,
  SYNC_TIER_UNLOWERABLE_SIGNATURE_SCALAR,
  numericBaseType,
  isI64LiteralError,
  parseI64Literal,
  parseU64Literal,
  flowDeclaresUnlowerable64,
  flowDeclaresSyncTierUnlowerable,
} from "./numeric-lowering.mjs";

// Stage 2 Slice 6 — WAT/WASM Emitter & Binary Encoding Kernels (WASM-backed)
export {
  found,
  none,
  DEFAULT_WASM_SIMD,
  WAT_SIMD_OPS,
  DEFAULT_WAT_MEMORY,
  WAT_HEAP_BASE,
  WAT_REC_FIELD_SIZE,
  galerinaTypeToWAT,
  BINARY_OP_TO_WAT,
  FLOAT_WAT_TYPES,
  FLOAT_OPTION_WAT_TYPES,
  INT64_WAT_TYPES,
  UINT64_WAT_TYPES,
  FLOAT_ARITH_WAT,
  FLOAT_CMP_WAT,
  INT64_ARITH_WAT,
  INT64_CMP_WAT,
  UINT64_ARITH_WAT,
  UINT64_CMP_WAT,
  binaryOpToWatInstruction,
  classifyWatTypeFamily,
  is64BitWatType,
  isMoneyWatType,
  isWATRecordFieldTypeSupported,
  watStackType,
  I32_TRAP_REASON,
  I32_TRAP_HELPERS,
  decodeI32TrapReason,
  emitNarrowRound,
  STDLIB_HOST_MAP,
  STDLIB_HOST_CALL_MAP,
  isSyntheticParamName,
  deriveArenaPages,
  verifyLoweredExitK3,
  checkAlignedArenaOffsetK3,
  wipeSecretHeapAfterHostCopy,
  copyI32ThenWipeSecretHeap,
  GOVERNANCE_VERDICT_DENY_SENTINEL,
  emitVerdictSlotInitWAT,
  wrapInSingleExit,
  extractPostConditionEnsures,
  refuseMoneyWat,
  refuseDecimalWat,
  refuseUnknownMethodWat,
  refuseMixed64BitWat,
  refuseNarrowFloatWat,
  refusePatternWat,
  refuseGovernedOrClosureStmtWat,
  refuseEffectfulEntryWat,
  refuseHofCapture,
  refuseHofShadowed,
  refusePureFlowRequiresAstBody,
  astHasParamAdmission,
  refuseUnadmittedPublicWAT,
  internString,
  renderStringTableComments,
  resetStringTable,
  getInternedStrings,
} from "./wat-policy.mjs";

export {
  WASM_FLOW_DEADLINE_MS,
  WASM_FLOW_MAX_LOOP_BACKEDGES,
  WASM_VALTYPE_BYTE,
  WASM_SECTION_ID,
  watTypeToByteStrict,
  watTypeToByte,
  wasmSectionIdValidK3,
  wasmExportKindValidK3,
  encodeUleb128,
  encodeSleb128,
  encodeWasmString,
  encodeWasmHeader,
  validateWasmHeaderK3,
  validateWasmBinaryStructureK3,
  countWasmImports,
  admitPositiveBoundK3,
  stripWatComments,
  findUndefinedCallees,
  injectLoopFuel,
  encodeMinimalWASM,
  assembleWAT,
} from "./wasm-encode.mjs";

// Stage 2 Slice 7 — Interpreter & Runtime Kernels (WASM-backed)
export {
  isRecognizedLimitDecl,
  parseLimitConfig,
  checkRequestSize,
  checkBatchSize,
  checkResultCount,
  checkQueryLength,
  checkAmount,
  checkConcurrentTasks,
  checkRate,
  MAX_RETRY_ATTEMPTS,
  MAX_RETRY_DELAY_MS,
  parseRetryPolicy,
  withRetry,
  createContext,
  isExpired,
  remainingMs,
  verifyRuntimeManifestHash,
  parseTimeoutConfig,
  checkDeadline,
  createEnforcementRecord,
  recordRetryAttempt,
  recordLimitViolation,
  formatEnforcementRecord,
  compileContract,
  createContractEnforcer,
  FUNGI_RUNTIME_005,
  createGovernedMemory,
  createCapabilityHost,
  COMPILER_MINIMUM_CAPABILITIES,
  createRootCapabilityProvider,
  GATE_V3_BUDGET_CEILING_EXCEEDED,
  composeWorstCaseBudgets,
  checkGateV3BudgetCeiling,
  runtimeModeValidK3,
} from "./runtime-policy.mjs";

export {
  FUNGI_VOID,
  FUNGI_NONE,
  dispatchTagId,
  dispatchOpId,
  dispatchKey,
  MAX_TAGGED,
  MIN_TAGGED,
  fitsTagged,
  tagInt,
  isTagged,
  untag,
  Op,
  runBytecode,
  compileToBytecode,
  tryRunBytecode,
  clearBytecodeCache,
  registerOpcodeCode,
  isValidRegisterOpcode,
} from "./interpreter-ops.mjs";

// Stage 2 Slice 8 — End-to-End Compiler Pipeline & 7-Stage Self-Hosted Fixpoint (WASM-backed)
export {
  DRIVER_STAGE_ID,
  DRIVER_BACKEND_CODE,
  STAGE_B_PARITY_SCHEMA,
  STAGE_B_TYPE_CODE_SUBSET,
  driverStageBitmask,
  driverAllSevenStagesMaskK3,
  driverStageOrderGateK3,
  driverPipelineVerdictK3,
  driverTargetEmissionGateK3,
  driverCorpusGateK3,
  driverZeroTsImportGateK3,
  stageBParityAtomOrderK3,
  driverHashMatchK3,
  canonicalHash,
  hashSource,
  hashGIR,
  encodeStageBParity,
  hashStageBParity,
  filterStageBTypeSubset,
  uniqueStageBAtoms,
  verifyStageBAtomOrderingK3,
  runCompilerPipeline,
  compileSource,
  checkSource,
  auditHostHygiene,
} from "./pipeline.mjs";

export {
  CANONICAL_SELF_HOSTED_STAGES,
  fixpointStageCodeK3,
  fixpointHashConvergenceK3,
  fixpointByteIdentityK3,
  fixpointSelfCompileRoundK3,
  fixpointMutationKillK3,
  fixpointFunctionalOracleK3,
  fixpointRd0528Tier1K3,
  fixpointRd0528Tier2K3,
  fixpointDispositionDecisionK3,
  runSevenStageSelfHostedFixpoint,
  runSelfCompileWasmFixpoint,
  evaluateRd0528Gate,
} from "./fixpoint.mjs";

// Slice V2-1 — GIR v2 Schema, BK-4/A4 Dual Version Gate, Canonical Hash & Lossless v1->v2 Upgrader (WASM-backed)
export {
  GIR_V2_SCHEMA_VERSION,
  SUPPORTED_GIR_SCHEMA_VERSIONS,
  GIR_V2_NODE_FAMILIES,
  DEFAULT_GIR_V2_BUDGET_ENVELOPE,
  classifyGirSchemaVersion,
  validateGirV2SchemaVersionK3,
  validateGirV2StrictSchemaVersionK3,
  assertGirV2OrV1SchemaVersion,
  classifyGirV2OpcodeFamily,
  validateGirV2NodeFamilyK3,
  validateBudgetEnvelopeK3,
  validateGirV2ProgramInvariantsK3,
  upgradeGirV1ToV2,
  validateDowngradeEligibilityK3,
  downgradeGirV2ToV1,
  computeGIRV2Hash,
  POST_OPT_WITNESS_KIND,
  VERIFIED_UNIT_BACKEND,
  VERIFIED_UNIT_SCHEMA,
  validatePostOptGirV2Rewrite,
  verifyBackendGirV2Unit,
  checkPostOptGirV2,
  admitBoundBackendGirV2,
  verifyReleasedBackendGirV2,
  SLIDE_VOK_GIR_V2_HANDOFF_SCHEMA,
  evaluateSlideVokGirV2Admission,
} from "./gir-v2.mjs";

// Slice V2-2 — FUNGI-INT-OVF-002 v2, Hygienic Locals, BitOps32/Slice.equals & Structured Loop Continue (WASM-backed)
export {
  INTERVAL_CERTIFICATE_V2_SCHEMA,
  I32_MIN_BIG,
  I32_MAX_BIG,
  SLICE_EQUALS_MAX_FOOTPRINT,
  REL_OP_CODE,
  BITOPS32_OPS,
  BITOPS32_WAT_MNEMONIC,
  STRUCTURED_ARM_KIND,
  narrowIntervalRelV2,
  narrowByConditionV2,
  proveLoopAccumulatorV2,
  solverClaimAloneK3,
  computeIntervalCertificateV2Digest,
  verifyIntervalCertificateV2,
  INTERVAL_CERTIFICATE_V2_BOUND_SCHEMA,
  computeBoundIntervalCertificateV2Digest,
  verifyBoundIntervalCertificateV2,
  isLegacySyntheticParamNameWasm,
  isHygienicUserLocalNameWasm,
  isHygienicParamNameWasm,
  mangleHygienicLocal,
  mangleHygienicParam,
  validateHygienicSlotsK3,
  bitops32OpcodeByte,
  bitops32LoweringGateK3,
  evalBitOps32,
  sliceEqualsContractGateK3,
  sliceEqualsBytesK3,
  validateStructuredLoopContinueK3,
  lowerStructuredWhileContinueWat,
} from "./v2-lowering.mjs";

// Slice V2-3 — Region / CapPtr / SecretBuf Typed Memory Handles, Temporal Revocation,
// RD-1414 Consumer-Copy Quarantine, M05 SecretBuf Zero-Scrub & Multi-Module Linking (WASM-backed)
export {
  HANDLE_KIND,
  MEM_PERM,
  OWNERSHIP_STATE,
  OWNERSHIP_OP,
  LINK_TABLE_SCHEMA,
  WASM_PAGE_BYTES,
  MAX_SAFE_MEM_INT,
  computeOwnerAllocationToken,
  computeSecretScrubReceipt,
  validateHandleDescriptorK3,
  checkPermissionSubsetK3,
  checkedMemoryAccessK3,
  checkResourceLimiterGrowthK3,
  verifyOwnerAllocationK3,
  ownershipTransitionK3,
  releaseRegionWithCopyQuarantine,
  verifySecretBufReleaseK3,
  computeCanonicalLinkTableDigest,
  validateLinkTable,
  combineMemoryLinkVerdictsK3,
  CONVENTION,
  METHOD_TIER,
  resolveMethodK3,
  verifyPostLinkCallAbiK3,
} from "./v2-memory-link.mjs";

// Slice V2-4 — Post-Quantum Constant-Time Primitives & Hardware/Thermal/Fuel Budget Gates (WASM-backed)
export {
  CT_SLICE_MAX_FOOTPRINT,
  PQ_ALG_FAMILY,
  PQ_PARAM_SETS,
  CORE_THERMAL_LIMITS,
  ctSecretTaintGateK3,
  ctSelectGateK3,
  ctSliceCompareContractGateK3,
  ctSliceEqualsBytesK3,
  validatePqParamSetK3,
  validateFixedArrayContractK3,
  validateThermalThresholdsK3,
  thermalTelemetryValidityK3,
  thermalHysteresisGateK3,
  evaluateThermalPolicy,
  hardwareWorkAdmissionGateK3,
  wasmtimeBudgetEnvelopeGateK3,
  wasmtimeFuelExhaustionExitK3,
  combinePqThermalVerdictsK3,
} from "./v2-pq-thermal.mjs";

// Slice V2-5 — Cranelift Native AOT Backend Contract, Verus-Verified Rust Trampoline Gate &
// WASM-vs-Native Differential Equivalence / SLSA Provenance Attestation (WASM-backed)
export {
  CLIF_LOWERING_PLAN_SCHEMA,
  SLSA_AOT_PROVENANCE_SCHEMA,
  AOT_TARGET_PROFILES,
  CRANELIFT_CALL_CONVS,
  CRANELIFT_OPT_LEVELS,
  DEFAULT_TRAMPOLINE_BOUNDS,
  isValidSha256Hex,
  compareDigestPinK3,
  validateTargetProfileK3,
  craneliftCodegenSafetyGateK3,
  buildClifLoweringPlan,
  buildVerifiedClifLoweringPlan,
  marshalK3ExitCodeK3,
  verusTrampolineGateK3,
  provenanceAttestationGateK3,
  buildSlsaAotProvenance,
  differentialEquivalenceGateK3,
  combineAotAdmissionVerdictsK3,
  evaluateNativeAotAdmission,
  evaluateVerifiedNativeAotAdmission,
} from "./v2-aot-contract.mjs";

// 2a Termination & Branch-Exit Proofs (WASM-backed)
export {
  TERMINATION_PROOF_SCHEMA,
  DEFAULT_MAX_LOOP_CAP,
  DEFAULT_MAX_DEADLINE_MS,
  DEFAULT_MAX_RETRIES_CAP,
  DEFAULT_MAX_BACKOFF_MS,
  DEFAULT_MAX_CLEANUP_STEPS,
  verifyTerminationWasmPin,
  k3AndTermination,
  k3OrTermination,
  enforceTerminationFailClosedK3,
  classifyForbiddenKeywordK3,
  evaluateForbiddenConstructGateK3,
  evaluateBranchIfExitK3,
  evaluateBranchMatchExitK3,
  evaluateBranchCheckK3ArmsK3,
  evaluateBoundedLoopK3,
  evaluateRecursionTerminationK3,
  evaluateBoundedWaitK3,
  evaluateBoundedRetryK3,
  evaluateBoundedCleanupRecoveryK3,
  evaluateStrictLoweringCoverageK3,
  composeTerminationProofK3,
  proveSourceTerminationAndBranchExits,
  proveFileTerminationAndBranchExits,
  LOGIC_PATH_KINDS,
  LOGIC_PATH_WASM_PIN,
  proveLogicPath,
  proveLogicPaths,
  executeLogicPath,
  proveSourceLogicPaths,
  proveFileLogicPaths,
} from "./termination-branch-proof.mjs";
export {
  BRANCH_EXIT_SCHEMA,
  proveSourceBranchExits,
  verifyBranchExitGir,
  verifyBranchExitWat,
  verifyBranchExitWasm,
  proveBranchExitLowering,
  enforceBranchExitLowering,
} from "./branch-exit-lowering.mjs";
export {
  SLIDE_COMPAT_WASM_PIN,
  SLIDE_COMPAT_DEFAULT_BUDGETS,
  runSlideCompatibility,
} from "./slide-compat.mjs";

// Slice 86 — Zero-Trust Content-Addressed Incremental Compilation & Selective Test Reruns (Blood #4)
export {
  INCREMENTAL_COMPILE_WASM_PIN,
  INCREMENTAL_CACHE_SCHEMA,
  INCREMENTAL_TARGET_CODE,
  INCREMENTAL_DEFAULT_LIMITS,
  incExitK3,
  incAndK3,
  incTargetKindK3,
  incKeyCanonicalK3,
  incNoCachedAuthK3,
  incArtifactIntegrityK3,
  incSecurityRecheckK3,
  incStoreBoundK3,
  incReuseGateK3,
  incSelectiveTestK3,
  incOutputBindingK3,
  canonicalizeTrackedReads,
  computeCurrentCompilerDigest,
  computeCompilerDigest,
  computePolicyDigest,
  computeArtifactDigest,
  computeIncrementalCacheKey,
  inspectNoCachedAuth,
  isCachePathOutsideCheckout,
  verifyIncrementalArtifactReuse,
  createIncrementalCacheStore,
  planSelectiveTestRerun,
} from "../../incremental-compile/host/index.mjs";

// Slice 92 — Block-Level CFG Lowering for GIR v2
export {
  GIR_CFG_LOWERING_VERSION,
  lowerFlowAstToCfg,
  applyCfgLoweringToGirFlow,
} from "./gir-cfg-lowering.mjs";
