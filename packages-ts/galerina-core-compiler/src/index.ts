// =============================================================================
// galerina-core-compiler — compiler pipeline contracts
//
// Package: @galerina/core-compiler
// Role:    Parsing, checking, diagnostics, and IR contracts for the
//          Galerina compiler pipeline.
//
// Phase 3: scanner-level safety rules (validateCoreSyntaxSafety)
// Phase 4: lexer + parser (lex, parseProgram)
// Phase 5: effect checker (checkEffects, checkFlowEffects)
// =============================================================================

import {
  FUNGI_BINDING_001,
  FUNGI_BINDING_002,
  FUNGI_BINDING_003,
  FUNGI_BINDING_004,
  FUNGI_BLOCK_001,
  FUNGI_BLOCK_002,
  FUNGI_BLOCK_003,
  FUNGI_BLOCK_004,
  FUNGI_BLOCK_005,
  FUNGI_BLOCK_006,
  FUNGI_MEMORY_008,
  FUNGI_RAWPTR_001,
  FUNGI_SAFETY_001,
  FUNGI_SAFETY_002,
  FUNGI_SAFETY_003,
  FUNGI_SAFETY_004,
  FUNGI_SAFETY_005,
  FUNGI_SAFETY_006,
  FUNGI_SYNTAX_001,
  FUNGI_SYNTAX_002,
} from "./core-syntax-safety.js";

export {
  FUNGI_BINDING_001,
  FUNGI_BINDING_002,
  FUNGI_BINDING_003,
  FUNGI_BINDING_004,
  FUNGI_BLOCK_001,
  FUNGI_BLOCK_002,
  FUNGI_BLOCK_003,
  FUNGI_BLOCK_004,
  FUNGI_BLOCK_005,
  FUNGI_BLOCK_006,
  FUNGI_MEMORY_008,
  FUNGI_RAWPTR_001,
  FUNGI_SAFETY_001,
  FUNGI_SAFETY_002,
  FUNGI_SAFETY_003,
  FUNGI_SAFETY_004,
  FUNGI_SAFETY_005,
  FUNGI_SAFETY_006,
  FUNGI_SYNTAX_001,
  FUNGI_SYNTAX_002,
  validateCoreSyntaxSafety,
  type CoreSyntaxSafetyOptions,
} from "./core-syntax-safety.js";


// Phase 4 — Lexer
// Detached artifact boundary — references and owner-local repositories only.
export {
  ARTIFACT_REFERENCE_SCHEMA,
  COMPUTE_TRANSFER_SCHEMA,
  MAX_ARTIFACT_BYTES,
  ArtifactReferenceRefusal,
  copyArtifactBytes,
  createArtifactReference,
  createComputeTransfer,
  createFileOwnedArtifactRepository,
  decodeArtifactReference,
  decodeArtifactReferenceBytes,
  decodeComputeTransfer,
  decodeComputeTransferBytes,
  digestArtifactBytes,
  encodeArtifactReference,
  encodeComputeTransfer,
  verifyArtifactBytes,
  type ArtifactKind,
  type ArtifactOwner,
  type ArtifactReferenceV1,
  type ComputeTransferV1,
  type OwnedArtifactRepository,
  type Sha256Digest,
} from "./artifact-reference.js";
export { wipeSecretHeapAfterHostCopy, copyI32ThenWipeSecretHeap } from "./wat-emitter.js";
export {
  CHECKED_MODULE_SNAPSHOT_EDITION,
  CHECKED_MODULE_SNAPSHOT_MAX_BYTES,
  CHECKED_MODULE_SNAPSHOT_MAX_ITEMS,
  CHECKED_MODULE_SNAPSHOT_SCHEMA,
  CheckedModuleSnapshotRefusal,
  computeSnapshotRunIdentity,
  decodeCheckedModuleSnapshot,
  digestCheckedModuleSnapshot,
  encodeCheckedModuleSnapshot,
  validateCheckedModuleSnapshot,
  type CheckedModuleSnapshotV1,
  type SnapshotCheckerIdentityV1,
  type SnapshotCompilerIdentityV1,
  type SnapshotConstantV1,
  type SnapshotDeclarationV1,
  type SnapshotDiagnosticV1,
  type SnapshotEffectV1,
  type SnapshotGovernanceFactV1,
  type SnapshotLimitsV1,
  type SnapshotResolvedTypeV1,
  type SnapshotRunIdentityV1,
  type SnapshotSourceIdentityV1,
  type SnapshotSourceSpanV1,
  type SnapshotTraceFactV1,
  type SnapshotValueStateV1,
} from "./checked-module-snapshot.js";
export {
  CHECKED_MODULE_EVIDENCE_SCHEMA,
  CheckedModuleSnapshotSealRefusal,
  sealCheckedModuleSnapshot,
  type CheckedModuleEvidenceStageV1,
  type CheckedModuleEvidenceV1,
  type CheckedModuleSnapshotSealInput,
  type CheckedModuleSnapshotSealResult,
} from "./seal-checked-module-snapshot.js";
export {
  emitCanonicalGIRFromSnapshot,
  CheckedSnapshotGIREmissionRefusal,
  SLIDE_BASE_LIMITS,
  SLIDE_DIGEST_SUITE_ID,
  SLIDE_MEMORY_PROFILE_ID,
  SLIDE_REGISTRY_SET_DIGEST,
  SLIDE_REGISTRY_SET_ID,
  SLIDE_SEMANTIC_PROFILE_ID,
  type DetachedGIREmissionResult,
} from "./checked-snapshot-gir-emitter.js";
export {
  emitRd0858SlideGIR,
  Rd0858SlideGIREmissionRefusal,
  RD0858_SLIDE_ENTRY_FUNCTION_ID,
  RD0858_SLIDE_GIR_SCHEMA,
  RD0858_SLIDE_REGISTRY_SET_DIGEST,
  RD0858_SLIDE_REGISTRY_SET_ID,
  RD0858_SLIDE_RESULT_TYPE_ID,
  type Rd0858SlideGIREmissionResult,
} from "./rd0858-slide-gir-adapter.js";
export {
  STRING_MATCH_ARM_MAX_COUNT,
  STRING_MATCH_LITERAL_MAX_BYTES,
  STRING_MATCH_SNAPSHOT_EDITION,
  STRING_MATCH_SNAPSHOT_MAX_BYTES,
  STRING_MATCH_SNAPSHOT_MAX_ITEMS,
  STRING_MATCH_SNAPSHOT_SCHEMA,
  StringMatchSnapshotRefusal,
  computeStringMatchSnapshotRunIdentity,
  decodeStringMatchCheckedModuleSnapshot,
  digestStringMatchCheckedModuleSnapshot,
  encodeStringMatchCheckedModuleSnapshot,
  sealStringMatchCheckedModuleSnapshot,
  validateStringMatchCheckedModuleSnapshot,
  type StringMatchArmSpanV2,
  type StringMatchArmV2,
  type StringMatchCheckedModuleSnapshotV2,
  type StringMatchCheckerIdentityV2,
  type StringMatchCompilerIdentityV2,
  type StringMatchLimitsV2,
  type StringMatchSnapshotRunIdentityV2,
  type StringMatchSnapshotSealInputV2,
  type StringMatchSnapshotSealResultV2,
} from "./string-match-checked-module-snapshot-v2.js";
export {
  STRING_MATCH_GIR_EDITION,
  STRING_MATCH_GIR_SCHEMA,
  STRING_MATCH_GIR_MATCH_TERMINATOR_ID,
  STRING_MATCH_REGISTRY_SET_DIGEST,
  STRING_MATCH_REGISTRY_SET_ID,
  STRING_MATCH_SEMANTIC_PROFILE_ID,
  STRING_MATCH_GIR_STRING_TYPE_ID,
  StringMatchGIREmissionRefusal,
  emitCanonicalStringMatchGIRFromSnapshot,
  type StringMatchGIREmissionResultV1,
} from "./string-match-gir-emitter-v1.js";

export {
  ADMITTED_TRIT_WIDTHS_V1,
  FALLBACK_TIER_ORDER,
  K3_REFUSAL_PARITY_EVIDENCE,
  RD0855_REPLAN_SCHEMA,
  bindAlternativePlan,
  collapseThenBinaryNot,
  collapseUnknownAtFinalBoundary,
  decodeTwoBitCarrier,
  k3Not,
  k3NotThenFinalCollapse,
  type AlternativeReplanPlan,
  type CompilerReplanDiagnostic,
  type FallbackTier,
  type K3Trit,
  type PermissionDecision,
  type ReplanBindDecision,
  type ReplanReentry,
  type SealedReplanTask,
} from "./rd0855-replanning-contracts.js";

export {
  loadProductRegistry,
  resolveProductProfile,
  type ProductId,
  type PhysicalProfile,
  type ProductSelection,
  type ProductCompatibilityState,
  type AdmittedProductProfile,
  type ProductRegistry,
  type ProductProfileResult,
} from "./product-profile.js";

export {
  GALERINA_SELECTION,
  requireAdmittedProductProfile,
  evaluateProductPolicy,
  type ProductPolicyInput,
  type ProductPolicyResult,
} from "./product-policy.js";

export {
  createProductArtifactContext,
  canonicalProductArtifactIdentity,
  productArtifactKey,
  type ProductArtifactContext,
} from "./product-artifact-identity.js";

export {
  CHECKED_FLOW_ARTIFACT_MAX_BYTES,
  CHECKED_FLOW_ARTIFACT_MAX_DEPTH,
  CHECKED_FLOW_ARTIFACT_MAX_VALUES,
  CHECKED_FLOW_ARTIFACT_MAX_AST_NODES,
  CheckedFlowArtifactRefusal,
  validateCheckedFlowArtifact,
  encodeCheckedFlowArtifact,
  decodeCheckedFlowArtifact,
  digestCheckedFlowArtifact,
  type CheckedFlowArtifact,
  type CheckedFlowArtifactNode,
  type CheckedFlowArtifactParameter,
} from "./checked-flow-artifact.js";

export {
  parseProductCliSelection,
  resolveProductCliSelection,
  requireFixedGalerinaProductContext,
  type ProductCliAdmission,
  type ProductCliRefusalCode,
  type ProductCliReceipt,
} from "./product-cli.js";

export {
  lex,
  V1_ACTIVE_KEYWORDS,
  V1_FUTURE_RESERVED,
  V1_DEPRECATED_RESERVED,
  TokenKindId,
  type Token,
  type TokenKind,
  type TokenKindIdValue,
  type LexResult,
  type LexerDiagnostic,
} from "./lexer.js";

export {
  FUNGI_REQUIREMENT_001,
  FUNGI_REQUIREMENT_002,
  FUNGI_REQUIREMENT_003,
  FUNGI_REQUIREMENT_004,
  FUNGI_REQUIREMENT_005,
  FUNGI_REQUIREMENT_006,
  FUNGI_REQUIREMENT_007,
  FUNGI_REQUIREMENT_008,
  FUNGI_REQUIREMENT_009,
  FUNGI_REQUIREMENT_010,
  FUNGI_REQUIREMENT_011,
  FUNGI_REQUIREMENT_012,
  FUNGI_REQUIREMENT_DIAGNOSTICS,
  type RequirementDiagnosticDefinition,
} from "./requirement-diagnostics.js";

export {
  liftRequirementValue,
  foldRequirementValues,
  type RequirementVerdict,
  type RequirementSemanticResult,
} from "./requirement-semantics.js";

export {
  snapshotCheckedFlow,
  type CheckedFlowSnapshot,
} from "./taint-checker.js";

export {
  proveRequirementHandlerTerminality,
  MAX_REQUIREMENT_TERMINALITY_DEPTH,
  MAX_REQUIREMENT_TERMINALITY_NODES,
  type RequirementTerminalityState,
  type RequirementTerminalityResult,
  type RequirementTerminalityOptions,
} from "./requirement-terminality.js";

export {
  createRequirementValidatorAuthorityRegistry,
  verifyRequirementValidatorAuthority,
  MAX_REQUIREMENT_VALIDATOR_AUTHORITY_ROWS,
  MAX_REQUIREMENT_VALIDATOR_AUTHORITY_BYTES,
  REQUIREMENT_TAINT_CLASSES,
  type RequirementTaintClass,
  type RequirementValidatorAuthorityRow,
  type RequirementValidatorAuthorityLimits,
  type RequirementValidatorAuthorityRefusalReason,
  type RequirementValidatorAuthorityRefused,
  type StructurallyValidRequirementValidatorAuthorityRegistry,
  type RequirementValidatorAuthorityRegistry,
  type RequirementValidatorAuthorityRequest,
  type RequirementValidatorAuthorityContext,
  type MatchedRequirementValidatorAuthority,
  type RequirementValidatorAuthorityResult,
} from "./requirement-validator-authority.js";

/** FUNGI-LEX-001: Generic type nesting exceeds maximum depth (8 levels). */
export const FUNGI_LEX_001 = {
  code: "FUNGI-LEX-001",
  name: "EXCESSIVE_NESTING",
  severity: "error" as const,
  message: "Generic type nesting exceeds maximum depth (8 levels). Simplify the type.",
  suggestedFix: "Use a type alias to break up deeply nested generics.",
} as const;

/** FUNGI-LEX-002: String literal or identifier exceeds maximum length (10,000 characters). */
export const FUNGI_LEX_002 = {
  code: "FUNGI-LEX-002",
  name: "OVERSIZED_TOKEN",
  severity: "error" as const,
  message: "String literal or identifier exceeds maximum length (10,000 characters).",
  suggestedFix: "Split large string literals or shorten identifier names.",
} as const;

/** FUNGI-LEX-003: Invalid unicode escape sequence in string literal. */
export const FUNGI_LEX_003 = {
  code: "FUNGI-LEX-003",
  name: "INVALID_UNICODE_ESCAPE",
  severity: "error" as const,
  message: "Invalid unicode escape sequence in string literal.",
  suggestedFix: "Use \\u{XXXXXX} with 1-6 hex digits, or \\uXXXX with exactly 4.",
} as const;

/** FUNGI-LEX-004: Source file exceeds the 10 MB maximum. */
export const FUNGI_LEX_004 = {
  code: "FUNGI-LEX-004",
  name: "FILE_TOO_LARGE",
  severity: "error" as const,
  message: "File exceeds maximum size (10MB). Split into smaller files.",
} as const;

/** FUNGI-LEX-005: A single line exceeds 10,000 characters. */
export const FUNGI_LEX_005 = {
  code: "FUNGI-LEX-005",
  name: "LINE_TOO_LONG",
  severity: "warning" as const,
  message: "Line exceeds maximum length (10,000 characters).",
} as const;

/** FUNGI-LEX-006: Lexer emitted too many diagnostics; further errors suppressed. */
export const FUNGI_LEX_006 = {
  code: "FUNGI-LEX-006",
  name: "TOO_MANY_DIAGNOSTICS",
  severity: "error" as const,
  message: "Lexer emitted the maximum number of diagnostics (100). Further errors suppressed. Fix the first errors and re-compile.",
  why: "Emitting thousands of cascading diagnostics from a single malformed file wastes resources and obscures the root cause.",
  suggestedFix: "Fix the first reported errors — cascading errors usually disappear once the root cause is resolved.",
} as const;

// Phase 4 — Parser
export {
  parseProgram,
  NodeFlags,
  FUNGI_MIN_SUPPORTED_VERSION,
  FUNGI_CURRENT_VERSION,
  MAX_RECORD_FIELDS,
  MAX_REQUIREMENT_CONSTRAINTS,
  type ParseOptions,
  type NodeFlagsMask,
  type AstNode,
  type AstNodeKind,
  type ParseResult,
  type ParseDiagnostic,
  type FlowMeta,
  type SourceLocation as ParserSourceLocation,
} from "./parser.js";

// #96 §a / RD-0446 bump-arena / #128 — conservative escape analysis for flow-local record literals
// (increment 1: pure `recordEscapes` predicate + aliasing + the redundant emit-time guard; no emitter change).
export {
  recordEscapes,
  computeAliases,
  collectRecordAllocSites,
  assertFlowLocal,
  collectRecordFieldTypes,
  collectRecordLiterals,
  windowIsArenaSafe,
  type RecordFieldTypes,
} from "./escape-analysis.js";

// §5a–5d — `.gate` front-end parser (NEW, separate from the `.fungi` parser; same ParseResult shape)
export {
  parseGate,
  parseGateHeader,
  parseGateFlow,
  parseGateNode,
  parseGateEdge,
  lowerGate,
  gateFlowName,
  FUNGI_GATELANG_001,
  FUNGI_GATELANG_002,
  type GateHeader,
  type GateFlow,
  type GateNode,
  type GateEdge,
  type GateTag,
  type GateNodeKind,
  type GateTagKind,
} from "./gate-parser.js";

// Round-one G1 — `.gate` v3 front-end parser (separate from the v1 gate-parser)
export {
  parseGateV3,
  formatGateV3,
  GATE_V3_VERSION,
  // Exported so callers and KATs assert against the ruled numbers themselves
  // rather than re-typing them — a bound duplicated in a test is a bound that
  // can drift from the one the parser enforces.
  GATE_V3_LIMITS,
  GATE_PARSE_002,
  type ParsedGateV3,
  type GateV3Circuit,
} from "./gate-v3-parser.js";

// Round-three G3 rung 1 — the canonical GateGraph every semantic pass reads
export {
  buildGateGraph,
  serializeGateGraph,
  type GateGraph,
  type GateGraphNode,
  type GateGraphEdge,
} from "./gate-v3-graph.js";

// Round-three G3 rung 2 — SCC condensation; acyclicity asserted, not assumed
export {
  condenseGateGraph,
  verifyGateGraphAcyclic,
  GATE_SEM_001,
  type GateGraphCondensation,
} from "./gate-v3-condense.js";

// Round-three G3 rung 5 — the K3 verdict algebra (RD-0231 V3's proven min fold)
export { vAnd, foldVerdicts, type GateVerdict } from "./gate-v3-verdict.js";

// Round-three G3 rung 6 — GD-008's secondary half: the decision-shape backstop
export { verifyDecisionShapes, verifyTerminalVocabulary, verifyDenyArmContainment, GATE_SEM_004, GATE_SEM_007, GATE_SEM_008, GATE_SEM_011 } from "./gate-v3-authority.js";

// Round-three G3 rung 7 — GD-025: the construction axis becomes a guard
export { verifyConstructionEntry, GATE_SEM_005 } from "./gate-v3-construction.js";

// Round-three G3 rung 8 — tropical budget composition, deny-side only (RD-0215)
export { composeWorstCaseBudgets, verifyBudgetComposition, GATE_SEM_006 } from "./gate-v3-budget.js";

// Round-four G4 — envelope, deny-arm containment, taint frontier
export { verifyEffectEnvelope, verifyEffectNames, GATE_SEM_009, GATE_SEM_010, GATE_SEM_012 } from "./gate-v3-envelope.js";

// Round-three G3 rungs 3–4 — privacy passes: dominators + the cut rules
export {
  computeDominators,
  verifyCutDominatesEgress,
  verifyTaintCutSeparator,
  verifyTaintReachesSink,
  GATE_SEM_002,
  GATE_SEM_003,
  GATE_SEM_013,
} from "./gate-v3-privacy.js";

// Round-five G5 rung 1 — the zone seam: semantic work must pass a declared gate
export { verifyZoneDomination, GATE_SEM_014 } from "./gate-v3-zone.js";

// Round-six G6 rung 2 — circuit -> GIR lowering (records, never re-checks)
export { lowerCircuitToGIR, circuitProofs } from "./gate-v3-gir.js";
export { buildAdmissionStatement, verifyAdmissionBindings, GATE_V3_ADMISSION_CODES } from "./gate-v3-admission.js";

// Ratified order 2 — the from-pattern generator (tooling, never syntax)
export { generateCircuitFromPattern } from "./gate-from-pattern.js";

export {
  verifyGateV3Structure,
  analyzeGateV3Liveness,
  GATE_V3_CODES,
} from "./gate-v3-verify.js";

export {
  loadGateV3Registry,
  GATE_V3_REGISTRY_CODES,
  type GateV3Registry,
  type GateV3Component,
} from "./gate-v3-registry.js";

export {
  resolveGateV3,
  checkGateV3Liveness,
  GATE_V3_RESOLVE_CODES,
  GATE_V3_LIVENESS_CODES,
  type ResolveOptions,
} from "./gate-v3-resolve.js";

export {
  dispatchGateSource,
  // Registry discovery for `.gate`, shared by BOTH CLI entry points (this
  // package's own CLI and the root galerina.mjs). GD-024: wiring one entry
  // point and not the other is how a `.gate` file ended up being reported with
  // `.fungi` diagnostics; one implementation keeps them from diverging again.
  // It lives HERE and not in cli.ts because cli.ts ends in a bare `main()` —
  // re-exporting from it would make merely importing the library run the CLI.
  findGateRegistry,
  type GateDialect,
  type GateDispatchResult,
} from "./gate-dispatch.js";

// RD-0358 — governed memory-residency hardening (PROTOTYPE; see hardening-residency.ts header).
// H-1 auto-derivation + H-2 ceiling lattice + H-5 host seam + H-7 only-tightens + M6 fingerprint.
export {
  deriveAuto,
  reconcileExplicit,
  canHonour,
  evaluateKeyCustody,
  resolveHost,
  resolveHostKeyCustody,
  showDerived,
  fingerprint,
  canonicalize,
  stricterResidency,
  atLeastAsStrict,
  HOST_PROFILES,
  UNKNOWN_HOST,
  VALID_RESIDENCY,
  VALID_ERASE,
  VALID_TIMING,
  VALID_SUBSTRATE,
  HARDENING_DIAGNOSTICS,
  CompilerTrust,
  trustName,
  refute,
  combineTrust,
  dischargeTrust,
  boundaryTrusted,
  spillRetype,
  FUNGI_HARDEN_001,
  FUNGI_HARDEN_002,
  FUNGI_HARDEN_003,
  FUNGI_HARDEN_004,
  FUNGI_HARDEN_005,
  FUNGI_HARDEN_006,
  FUNGI_HARDEN_007,
  FUNGI_HARDEN_009,
  type ResidencyTier,
  type EraseMode,
  type TimingDiscipline,
  type Substrate,
  type Provenance,
  type DerivedHardening,
  type HardeningSignal,
  type ExplicitHardening,
  type ReconcileResult,
  type Rejection,
  type HostResidencyCapability,
  type KeyCustodyAttestation,
  type KeyCustodyDecision,
  type KeyCustodyVerifier,
  type HostKeyCustodyResolution,
  type SpillOutcome,
  // RD-0365: KeyCustody type export so callers can reference the ladder rungs.
  type KeyCustody,
} from "./hardening-residency.js";

export {
  K3_WIRE_ADMIT,
  K3_WIRE_DENY,
  K3_WIRE_UNKNOWN,
  K3_BYTE_ADMIT,
  K3_BYTE_DENY,
  K3_BYTE_UNKNOWN,
} from "./k3-wire-constants.js";

// Phase 5 / 18E / 18H / 19A — Effect Checker
export {
  checkEffects,
  checkFlowEffects,
  checkStdlibEffects,
  effectResultsToDiagnostics,
  EFFECT_REGISTRY,
  LEGACY_EFFECT_CALL_PATTERNS_COUNT,
  inferEffectsForOperation,
  inferDirectEffectsForFlow,
  buildModuleAliasMap,
  buildFlowEffectSummary,
  // RD-0364: export CANONICAL_EFFECTS and DENY_ONLY_EFFECTS so callers can check membership.
  CANONICAL_EFFECTS,
  DENY_ONLY_EFFECTS,
  type EffectCheckResult,
  type EffectDiagnostic,
  type FlowEffectSummary,
  type EffectCheckerMode,
} from "./effect-checker.js";

// ── AI-code-gen referee: the machine-consumable structural leak proof (fungi.leakproof.v1) ──
// Normalizes the compiler's governance diagnostics into one stable schema an autonomous LLM writer can
// read to self-patch the exact capability leak. Fail-closed (any deny → module verdict 'leak'); signable.
export { buildLeakProof, canonicalLeakProof } from "./leak-proof.js";
export type { CapabilityLeakProof, LeakFinding, LeakCategory, LeakFix, CodeAnchor } from "./leak-proof.js";
// RD-0128 (note 67): signable TestWitness receipt binding a wasm artifact to its leak proof + test-suite digest.
export { buildTestWitness, testSuiteDigest, canonicalTestWitness, testWitnessDigest, witnessVouchesClean } from "./leak-proof.js";
export type { TestWitness } from "./leak-proof.js";

// Execution Graph Kernel — ProofGraph, ExecutionSignature, GraphFingerprint
// Phase 26B: ImmutableInputSeal, HardwareSealedDispatch, FUNGI-HW-001/002/003
// Phase 40: EpilogueReceipt, generateEpilogueReceipt
export {
  computeExecutionSignature,
  executionSignatureHash,
  buildProofGraph,
  makeManifestEnvelope,
  buildProofGraphCached,
  getProofCacheStats,
  clearProofCache,
  sharesGovernanceShape,
  diffFingerprints,
  generateROIReport,
  signProofGraph,
  signProofGraphHybrid,
  verifyGovernanceSignature,
  verifyGovernanceSignatureHybrid,
  generateGovernanceKeyPair,
  generateHybridGovernanceKeyPair,
  generateEpilogueReceipt,
  type GovernanceAlgorithm,
} from "./proof-graph.js";
// #56 (galerina fix --write): the safe single-line edit applier + re-check-gated auto-fix orchestration.
export { applyFixEdits, computeAutoFix } from "./fix-edit.js";
export type { FixEdit, ApplyFixEditsResult, AutoFixOutcome } from "./fix-edit.js";
// TS-freeze exception (owner-approved 2026-12-19, t1194s5790): K3 i32 range overflow checker, repair proposals & trap reasons.
export {
  checkI32OverflowRanges,
  proposeOverflowAutoFix,
  FUNGI_INT_OVF_DEFINITE,
  FUNGI_INT_OVF_UNPROVEN,
  I32_MIN_BIG,
  I32_MAX_BIG,
} from "./i32-range-checker.js";
export type {
  IntInterval,
  OverflowVerdict,
  OverflowOp,
  OverflowRepairProposal,
  I32OverflowDiagnostic,
  I32RangeCheckOptions,
  I32RangeCheckResult,
  OverflowFixProposalOutcome,
} from "./i32-range-checker.js";
export { I32_TRAP_REASON, decodeI32TrapReason, I32_TRAP_HELPERS } from "./wat-emitter-binary.js";
export type { I32TrapReasonCode } from "./wat-emitter-binary.js";
// #49 production hybrid (Ed25519+ML-DSA-65) verifier for the fuse loader's injected hybridVerifier seam.
export { makeLmanifestHybridVerifier } from "./lmanifest-hybrid-verifier.js";
export type { LmanifestHybridVerdict, LmanifestHybridVerifierInput } from "./lmanifest-hybrid-verifier.js";
export { verifySLIDEV2BHybridLeaseSignature } from "./slide-v2b-crypto-verifier.js";
export type {
  SLIDEV2BCryptoVerdict,
  SLIDEV2BHybridLeaseSignature,
  SLIDEV2BCryptoVerifierPolicy,
  SLIDEV2BCryptoVerifierReceipt,
} from "./slide-v2b-crypto-verifier.js";
export { verifySLIDEV2EHybridFrontendSignature } from "./slide-v2e-crypto-verifier.js";
export type {
  SLIDEV2ECryptoVerdict,
  SLIDEV2EHybridFrontendSignature,
  SLIDEV2ECryptoVerifierPolicy,
  SLIDEV2ECryptoVerifierReceipt,
} from "./slide-v2e-crypto-verifier.js";
export { SLIDEV2BAtomicStateReference } from "./slide-v2b-atomic-state-reference.js";
export type {
  SLIDEV2BAtomicReservationCandidate,
  SLIDEV2BAtomicStateReceipt,
  SLIDEV2BAtomicStateRecord,
  SLIDEV2BAtomicStateVerdict,
} from "./slide-v2b-atomic-state-reference.js";
export {
  FUNGI_HW_001,
  FUNGI_HW_002,
  FUNGI_HW_003,
  type ExecutionSignature,
  type ProofGraph,
  type ProofObligation,
  type ProofObligationKind,
  type ProofEvidence,
  type GraphFingerprint,
  type GovernanceROIReport,
  type ImmutableInputSeal,
  type HardwareSealedDispatch,
  type GovernanceKeyPair,
  type EpilogueReceipt,
  type EpilogueProofStrategy,
  type EpilogueFailureAction,
} from "./proof-graph.js";

// Phase 18D / 18E / 18F / Hybrid WASM — Type Registry
export {
  TypeId,
  EffectFlags,
  EffectCheckerFlags,
  HardwareGovernanceClass,
  HardwareObservabilityLevel,
  HardwareObservability,
  ProofLevel,
  HARDWARE_GOVERNANCE_CLASS_MAP,
  HARDWARE_TRUST_PROFILES,
  type HardwareGovernanceClassId,
  type HardwareObservabilityLevelId,
  type ProofLevelId,
  type HardwareTrustProfile,
  GovernanceFlags,
  ComputeCompatibilityFlags,
  NativeCapabilityId,
  EFFECT_TO_NATIVE_CAPABILITY,
  effectsToFlags,
  effectsSubset,
  resolveTypeId,
  parseTensorType,
  tensorElementTypesCompatible,
  tensorDimensionCountsCompatible,
  TYPE_NAME_TO_ID,
  DEFAULT_WAT_ASSEMBLER_CONFIG,
  type TypeIdValue,
  type EffectFlagsMask,
  type EffectCheckerFlagsMask,
  type GovernanceFlagsMask,
  type ComputeCompatibilityFlagsMask,
  type TensorTypeInfo,
  type RuntimeManifest,
  type NativeCapabilityIdValue,
  type WATAssemblerConfig,
  type NativePluginManifest,
} from "./type-registry.js";

// Phase 6 / 18C — Value-State Checker
export {
  checkValueStates,
  FUNGI_AFFINE_005,
  ValueStateFlags,
  SINK_REQUIREMENTS,
  getSinkRequirement,
  type ValueStateDiagnostic,
  type ValueStateCheckResult,
  type ValueStateFlagsMask,
  type SinkRequirement,
} from "./value-state-checker.js";

export {
  checkLinearValues,
  collectLinearTypes,
  FUNGI_LINEAR_001,
  FUNGI_LINEAR_002,
  FUNGI_LINEAR_003,
  FUNGI_LINEAR_004,
} from "./linear-lease-checker.js";

/** FUNGI-AFFINE-002: a generic Authority<Tag> binding was transferred more than once. */
export const FUNGI_AFFINE_002 = {
  code: "FUNGI-AFFINE-002",
  name: "AUTHORITY_CONSUMED_TWICE",
  severity: "error" as const,
  message: "A runtime authority value was already transferred and cannot be used again.",
  why: "Reusing an admitted object or lease could replay authority after its one valid transfer.",
  suggestedFix: "Use the value produced by the first transfer, or obtain a fresh value from its runtime mint.",
} as const;

/** FUNGI-AFFINE-003: a generic Authority<Tag> crossed a serialization or persistent-storage boundary. */
export const FUNGI_AFFINE_003 = {
  code: "FUNGI-AFFINE-003",
  name: "AUTHORITY_PERSISTENCE_FORBIDDEN",
  severity: "error" as const,
  message: "A runtime authority value cannot be serialized or persisted.",
  why: "A copied handle representation is forgeable or replayable data, not live runtime authority.",
  suggestedFix: "Store the non-authorizing object identity or receipt instead; keep the runtime handle process-local.",
} as const;

/** FUNGI-AFFINE-004: a generic Authority<Tag> was nested in ordinary data. */
export const FUNGI_AFFINE_004 = {
  code: "FUNGI-AFFINE-004",
  name: "AUTHORITY_CONTAINMENT_FORBIDDEN",
  severity: "error" as const,
  message: "A runtime authority value cannot be nested in an ordinary record, list, or payload.",
  why: "Ordinary data containers are copyable and serializable, so containing a live handle would erase its affine authority boundary.",
  suggestedFix: "Pass authority directly and store only non-authorizing identity or evidence in ordinary data.",
} as const;

// ---------------------------------------------------------------------------
// Gate diagnostics — FUNGI-GATE-003 (RESERVED)
//
// #20 taxonomy split (RD-0412): FUNGI-GATE-001 belongs to the LIVE gate(condition)
// check (GATE_UNKNOWN_CONDITION, governance-verifier.ts). This constant — the
// Phase-19 @gate annotation enforcement, never emitted yet — was squatting on the
// same code with an unrelated fault. It now holds its own RESERVED code.
// When a flow is annotated @gate, callers must use error propagation (?)
// and the result must transition the binding from unsafe to safe.
// ---------------------------------------------------------------------------

/** FUNGI-GATE-003 (RESERVED, Phase 19): @gate-annotated flow called without required error propagation or state transition. */
export const FUNGI_GATE_003 = {
  code: "FUNGI-GATE-003",
  name: "GATE_ANNOTATION_REQUIRED",
  severity: "error" as const,
  message: "This flow is annotated @gate. Callers must use error propagation (?) and assign the result to a 'safe mut' binding.",
  why: "@gate flows are the only way to transition data from unsafe to safe. Without the ? operator, errors are silently ignored and the transition is not proven.",
  suggestedFix: "Change the call to: safe mut name = gateFn(value)?",
} as const;

/** FUNGI-VALUESTATE-005: A value derived from an unsafe binding reached a governed sink. */
export const FUNGI_VALUESTATE_005 = {
  code: "FUNGI-VALUESTATE-005",
  name: "DERIVED_UNSAFE_VALUE_AT_SINK",
  severity: "error" as const,
  message: "A value derived from an unsafe binding reached a governed sink. Even after transformation (e.g. .trim()), a value derived from unsafe input is still tainted.",
  why: "SQL injection and similar attacks pass through string methods like .trim(), .replace(), and .toLowerCase().",
  suggestedFix: "Use a validation gate (validate.*, sanitize.*) to transform the unsafe value into a safe/validated type.",
};

// Phase 6 — Type Checker
export {
  checkTypes,
  type TypeDiagnostic,
  type TypeCheckResult,
  type ImportedTypeInput,
} from "./type-checker.js";

export {
  CONTRACT_TYPES_SCHEMA,
  exportContractSchemasFromSource,
  type CompilerContractSchemaExport,
  type ContractJsonSchema,
  type ContractSchemaExportResult,
} from "./contract-schema-export.js";

export {
  PATTERN_CAPABILITY_SCHEMA,
  PATTERN_PROFILE,
  admitPatternCapability,
  digestPatternSource,
  type CompilerPatternCapability,
  type PatternAdmitResult,
} from "./pattern-capability.js";

export {
  STAGE_B_PARITY_SCHEMA,
  STAGE_B_TYPE_CODE_SUBSET,
  collectHostStageBAtoms,
  encodeStageBParity,
  filterStageBTypeSubset,
  uniqueStageBAtoms,
  hashStageBParity,
  type StageBParityAtom,
  type StageBStage,
} from "./stage-b-parity.js";

/** FUNGI-TYPE-003: raw String assigned to a branded type (Brand<T,"Name"> alias) without a validation gate. */
export const FUNGI_TYPE_003 = {
  code: "FUNGI-TYPE-003",
  name: "INVALID_NOMINAL_CONVERSION",
  severity: "error",
  message:
    "Branded types (type X = Brand<T, \"Name\">) cannot be assigned a raw String value. "
    + "Use a validation gate such as validate.x(raw)? to produce a trusted branded value.",
} as const;

// FUNGI-TYPE-010..019 — per formal-type-system-spec.md canonical mapping
export const FUNGI_TYPE_010 = { code: "FUNGI-TYPE-010", name: "UNSATISFIED_GENERIC_CONSTRAINT", severity: "error", message: "Type does not satisfy the required generic constraint." } as const;
export const FUNGI_TYPE_011 = { code: "FUNGI-TYPE-011", name: "INVALID_COLLECTION_ELEMENT", severity: "error", message: "Collection element type does not match the declared element type." } as const;
export const FUNGI_TYPE_012 = { code: "FUNGI-TYPE-012", name: "INVALID_RESULT_TYPE", severity: "error", message: "Ok/Err branch type does not match the declared Result<T,E> type." } as const;
export const FUNGI_TYPE_013 = { code: "FUNGI-TYPE-013", name: "INVALID_SECRET_OPERATION", severity: "error", message: "Protected secret value cannot use this operator. Use constantTimeEquals() for equality." } as const;
export const FUNGI_TYPE_014 = { code: "FUNGI-TYPE-014", name: "MISSING_REQUIRED_EFFECT", severity: "error", message: "Calling this function requires an effect that the current flow does not declare." } as const;
export const FUNGI_TYPE_015 = { code: "FUNGI-TYPE-015", name: "GOVERNED_SINK_VIOLATION", severity: "error", message: "Governed sink requires a safe/validated binding; received an unsafe binding." } as const;
export const FUNGI_TYPE_016 = { code: "FUNGI-TYPE-016", name: "TENSOR_SHAPE_MISMATCH", severity: "error", message: "Tensor shapes are incompatible for this operation." } as const;
export const FUNGI_TYPE_017 = { code: "FUNGI-TYPE-017", name: "QUANTIZED_PRECISION_MISMATCH", severity: "warning", message: "Cannot mix quantized (Int8) and floating-point (Float32) without explicit dequantize(). General numeric narrowing is FUNGI-TYPE-002." } as const;
export const FUNGI_TYPE_018 = { code: "FUNGI-TYPE-018", name: "INVALID_RUNTIME_TARGET_TYPE", severity: "error", message: "This type cannot exist in the selected compute target." } as const;
export const FUNGI_TYPE_019 = { code: "FUNGI-TYPE-019", name: "UNKNOWN_SYMBOL", severity: "error", message: "Symbol is not defined in the current scope." } as const;

/** FUNGI-TYPE-028: A persistent collection transform was used as a statement, so its replacement value would be lost. */
export const FUNGI_TYPE_028 = {
  code: "FUNGI-TYPE-028",
  name: "DISCARDED_IMMUTABLE_RESULT",
  severity: "error" as const,
  message: "The result of an immutable collection transform cannot be discarded.",
  why: "Galerina collections are persistent values. Transform methods return replacements and never mutate the receiver.",
  suggestedFix: "Assign or return the transformed value.",
} as const;

/** FUNGI-TYPE-035: Authority<Tag> used an empty, non-ASCII, unbounded or unsupported identity tag. */
export const FUNGI_TYPE_035 = {
  code: "FUNGI-TYPE-035",
  name: "INVALID_AUTHORITY_TAG",
  severity: "error" as const,
  message: "Authority tags must be 1..128 ASCII characters using letters, digits, dot, underscore, colon or hyphen.",
  why: "Authority tags participate in runtime type identity. Ambiguous, confusable or unbounded tags could make admission and diagnostics disagree.",
  suggestedFix: "Use a stable domain tag such as Authority<\"slide.vok.lease.v1\">.",
} as const;

// FUNGI-TYPE-030/031 — Tensor element type and dimension checking (Phase 18D)

/** FUNGI-TYPE-030: Tensor operations received mismatched element types. */
export const FUNGI_TYPE_030 = {
  code: "FUNGI-TYPE-030",
  name: "TENSOR_ELEMENT_TYPE_MISMATCH",
  severity: "error" as const,
  message: "Tensor element types do not match. Float32 and Int8 tensors cannot be combined without explicit conversion.",
  why: "Mixed-precision tensor operations produce undefined results on GPU/NPU targets. All tensors in an operation must share the same element type, or use explicit quantize()/dequantize().",
  suggestedFix: "Use dequantize() to convert Int8 to Float32 before the operation, or quantize() to convert Float32 to Int8.",
} as const;

/** FUNGI-TYPE-031: Tensor operations received incompatible dimension counts. */
export const FUNGI_TYPE_031 = {
  code: "FUNGI-TYPE-031",
  name: "TENSOR_DIMENSION_MISMATCH",
  severity: "error" as const,
  message: "Tensor dimension counts do not match. [768] (rank 1) cannot be used where [Batch, 768] (rank 2) is expected.",
  why: "Rank mismatch causes silent shape errors in tensor operations. NPU/GPU kernels require matching rank at compile time.",
  suggestedFix: "Use Tensor.unsqueeze() to add a batch dimension, or Tensor.squeeze() to remove one.",
} as const;

// ── RD-0353 — Hallmark open types ───────────────────────────────────────────
// `hallmark X of T { gate: flow f, ops { … } }` mints a developer-defined nominal
// type over a carrier T. A hallmark is the assay-office mark: the compiler is the
// assay, the gate is the mandatory test that must be able to fail, and the name is
// a protected mark. These codes close the RD-0353 threat model (T1–T10) at compile
// time, fail-closed. They live in their own namespace so they never collide with the
// FUNGI-TYPE-NNN taxonomy. Construction-only (§2c#5) reuses FUNGI-TYPE-003 and
// cross-type non-unification (§2c#4) reuses FUNGI-TYPE-004.

/** FUNGI-HALLMARK-001: a hallmark tried to mint a reserved name — a built-in type, a currency/unit tag, or a governance/epistemic term (T1/T9). */
export const FUNGI_HALLMARK_001 = {
  code: "FUNGI-HALLMARK-001",
  name: "RESERVED_TYPE_NAME",
  severity: "error" as const,
  message: "This name is reserved (a built-in type, a currency/unit tag, or a governance term) and cannot be minted as a hallmark type.",
  why: "Reserved names carry built-in or governance meaning; minting over them would let a developer intercept or impersonate that meaning (the protected-marks rule).",
  suggestedFix: "Choose a name that is not a built-in type, keyword, currency/unit tag, or governance term — or use a `unit` declaration for a quantity.",
} as const;

/** FUNGI-HALLMARK-002: a hallmark name is not a plain ASCII identifier — non-ASCII or mixed-script names are refused (homoglyph protection, T2). */
export const FUNGI_HALLMARK_002 = {
  code: "FUNGI-HALLMARK-002",
  name: "NON_ASCII_HALLMARK_NAME",
  severity: "error" as const,
  message: "A hallmark name must be a plain ASCII identifier. Non-ASCII or mixed-script names are refused so a homoglyph cannot mint a look-alike of an existing type.",
  suggestedFix: "Rename using ASCII letters, digits and underscore only.",
} as const;

/** FUNGI-HALLMARK-003: a hallmark was declared without a gate — a hallmark you can construct from its raw carrier is just an alias (gate mandatory). */
export const FUNGI_HALLMARK_003 = {
  code: "FUNGI-HALLMARK-003",
  name: "HALLMARK_GATE_REQUIRED",
  severity: "error" as const,
  message: "A hallmark type must declare a mandatory gate (the assay). Add `gate: flow <parseFn>` returning Result<Name, Error>.",
  why: "Without a gate the type is a transparent alias — anyone could construct it from the raw carrier, which defeats the point of a nominal minted type.",
  suggestedFix: "Add a gate: gate: flow parseName",
} as const;

/** FUNGI-HALLMARK-004: a hallmark schema `ops {}` names an operation outside the closed algebra vocabulary — schemas subtract capability, never grant an effect (T3/T7). */
export const FUNGI_HALLMARK_004 = {
  code: "FUNGI-HALLMARK-004",
  name: "UNKNOWN_HALLMARK_OP",
  severity: "error" as const,
  message: "A hallmark `ops {}` schema draws only from the closed algebra vocabulary (add, subtract, scale, ratio, compare). A schema can subtract capability, never grant an effect.",
  suggestedFix: "Remove the unknown op, or replace it with one of: add, subtract, scale, ratio, compare.",
} as const;

/** FUNGI-HALLMARK-005: an operator was applied to a hallmark value whose algebra op is not declared in the type's `ops {}` schema (deny-by-default, T3). */
export const FUNGI_HALLMARK_005 = {
  code: "FUNGI-HALLMARK-005",
  name: "UNDECLARED_HALLMARK_OP",
  severity: "error" as const,
  message: "This operator needs an algebra operation that the hallmark type's ops {} schema does not declare. Undeclared operations are denied by default.",
  suggestedFix: "Add the operation to the hallmark's ops {} schema, or avoid this operator on that type.",
} as const;

/** FUNGI-VALUESTATE-006: A protected value was assigned to a plain (unprotected) binding. */
export const FUNGI_VALUESTATE_006 = {
  code: "FUNGI-VALUESTATE-006",
  name: "PROTECTED_BOUNDARY_VIOLATION",
  severity: "error" as const,
  message: "A protected value is used where the plain (unprotected) type is required. Declare the binding as 'protected X', or pass through an authorised access gate.",
} as const;

/** FUNGI-VALUESTATE-007: A redacted value cannot convert back to its original type. */
export const FUNGI_VALUESTATE_007 = {
  code: "FUNGI-VALUESTATE-007",
  name: "REDACTED_BOUNDARY_VIOLATION",
  severity: "error" as const,
  message: "A redacted value cannot be converted back to its original type. Redaction is irreversible.",
} as const;

export {
  resolveSymbols,
  ModuleExportRegistry,
  type SymbolDiagnostic,
  type SymbolResolveResult,
  type SymbolTable,
  type ExportedSymbol,
  type ExportKind,
} from "./symbol-resolver.js";

/** FUNGI-NAME-003: Local binding shadows a built-in domain type. */
export const FUNGI_NAME_003 = {
  code: "FUNGI-NAME-003",
  name: "CROSS_MODULE_SHADOW",
  severity: "warning",
  message: "Local binding shadows a built-in domain type. Rename to avoid confusion.",
} as const;

// Phase 11E — Import Resolver
export {
  resolveImports,
  type ImportedSymbol,
  type ImportResolveResult,
} from "./import-resolver.js";

// Phase 11E — File Import Type Context (runtime/front-end wiring is a later slice)
export {
  buildImportedTypeContext,
  gatherFileImports,
  IMPORTED_TYPE_CONTEXT_KIND,
  type GatheredFileImports,
  type ImportedRecordFieldSchema,
  type ImportedRecordSchema,
  type ImportedTypeContext,
} from "./module-registry.js";

// Phase R3 — Package Type Registry
export {
  KNOWN_PACKAGE_TYPES,
  KNOWN_DOMAIN_TYPES,
  resolveImportedTypes,
  loadManifestTypes,
} from "./package-type-registry.js";

// Phase 17A / 18B — Package Manifest Resolver
export {
  loadPackageManifest,
  resolvePackageTypes,
  checkPackageCapabilityExpansion,
  checkInstallScript,
  checkPackageProvenance,
  checkRegistryTrust,
  getResolverReport,
  type PackageManifest,
  type PackageTargets,
  type PackageCompute,
  type PackageResolverDiagnostic,
  type CapabilityExpansionResult,
  type ResolverReport,
  type ResolvedPackageEntry,
} from "./package-resolver.js";

// CycloneDX SBOM emitter (R&D 0120-F3) — fail-closed on missing integrity (FUNGI-SBOM-001).
export { generateCycloneDxSbom } from "./sbom.js";
export type { SbomResult, SbomDiagnostic, SbomOptions } from "./sbom.js";

// ---------------------------------------------------------------------------
// Package resolver diagnostics — FUNGI-PKG-001..005
// ---------------------------------------------------------------------------

/** FUNGI-PKG-001: Package declares capabilities not present in the lockfile snapshot. */
export const FUNGI_PKG_001 = {
  code: "FUNGI-PKG-001",
  name: "CAPABILITY_EXPANDED",
  severity: "error" as const,
  message: "Package declares new capabilities not present in the lockfile. This is a breaking security change — review and re-approve.",
  why: "Hidden capability expansion is a supply-chain attack vector. Any new capability must be explicitly reviewed before the lockfile is updated.",
  suggestedFix: "Run 'galerina package audit' to review the new capability declarations, then update the lockfile after explicit approval.",
} as const;

/** FUNGI-PKG-002: Package comes from an unregistered or unverified registry. */
export const FUNGI_PKG_002 = {
  code: "FUNGI-PKG-002",
  name: "UNTRUSTED_REGISTRY",
  severity: "error" as const,
  message: "Package comes from an unregistered or unverified registry. Galerina requires all packages to come from a declared trusted registry.",
  why: "Dependency confusion attacks inject malicious packages via unofficial registries.",
  suggestedFix: "Add the registry to the project's trusted registry list, or switch to a verified source.",
} as const;

/** FUNGI-PKG-003: Package manifest has no content-addressable hash. */
export const FUNGI_PKG_003 = {
  code: "FUNGI-PKG-003",
  name: "MISSING_HASH",
  severity: "warning" as const,
  message: "Package has no content-addressable hash. Without a hash, tamper detection and reproducible builds are not possible.",
  why: "A package without a hash can be silently replaced with a different version.",
  suggestedFix: "Add 'hash: sha256:<hex>' to the package manifest. Run 'galerina package hash' to generate it.",
} as const;

/** FUNGI-PKG-004: Package declares or attempts an install script; default policy denies. */
export const FUNGI_PKG_004 = {
  code: "FUNGI-PKG-004",
  name: "INSTALL_SCRIPT_DENIED",
  severity: "error" as const,
  message: "Package attempts to declare an install script. Galerina denies install scripts by default.",
  why: "Install scripts execute arbitrary code during package resolution — a major supply-chain attack surface.",
  suggestedFix: "Remove the installScript declaration. If absolutely necessary, configure an explicit resolver policy with signature verification.",
} as const;

/** FUNGI-PKG-005: Package has no signature; origin cannot be cryptographically verified. */
export const FUNGI_PKG_005 = {
  code: "FUNGI-PKG-005",
  name: "MISSING_SIGNATURE",
  severity: "warning" as const,
  message: "Package has no signature. Origin cannot be cryptographically verified.",
  why: "An unsigned package cannot prove it came from the claimed publisher. It could be a substituted or tampered build.",
  suggestedFix: "Sign the package with 'galerina package sign' and add 'signature:' to the manifest.",
} as const;

/** FUNGI-PKG-006: Package is signed by a REVOKED key; trusted origin cannot be established. */
export const FUNGI_PKG_006 = {
  code: "FUNGI-PKG-006",
  name: "REVOKED_SIGNER",
  severity: "error" as const,
  message: "Package is signed by a revoked key. A revoked signing key cannot establish trusted origin.",
  why: "Revocation is the supply-chain kill switch: a leaked or compromised signing key keeps producing cryptographically valid signatures, so the gate must refuse a revoked signer even when the signature verifies — at resolution as well as admission.",
  suggestedFix: "Re-sign the package with a current, non-revoked key and update 'signerKeyId:' in the manifest.",
} as const;

// Phase 17A — Naming Policy Checker
export {
  checkNamingPolicy,
  FUNGI_STYLE_001,
  FUNGI_STYLE_002,
  FUNGI_STYLE_SEC_001,
  type NamingPolicyDiagnostic,
  type NamingPolicyResult,
  type NamingPolicyConfig,
} from "./naming-policy-checker.js";

// Pass 8 - GIR Emitter
export {
  emitGIR,
  computeGIRHash,
  emitExpr,
  buildSemanticGraph,
  buildAiGraph,
  buildExecutionPlan,
  EFFECT_TO_CAPABILITY,
  type GIRFlow,
  type GIRProgram,
  type GIREmitResult,
  type GIRExpr,
  type GIRRecordField,
  type GalerinaAiGraph,
  type AiGraphFlow,
  type AiGraphParameter,
  type AiGraphEvent,
  type AiGraphContract,
  type AiGraphDiagnostic,
  type AiGraphGovernance,
  type AiGraphSourceSpan,
  type PassiveExecutionPlan,
} from "./gir-emitter.js";
// R&D 0016 - Contract-driven test generation (fault-injection + effect-egress dimensions)
export {
  generateFaultInjectionTests,
  generateFaultInjectionSuite,
  generateEffectEgressTests,
  generateCapabilityDenialTests,
  generateBoundaryTests,
  generateSubstrateViolationTests,
  generateContractTestSuite,
  renderFaultInjectionTAP,
  type FaultInjectionTestCase,
  type EffectEgressTestCase,
  type CapabilityDenialTestCase,
  type BoundaryTestCase,
  type SubstrateViolationTestCase,
  type ContractTestSuite,
} from "./test-generator.js";
export {
  analyzeFlowDependencies,
  analyzeProgramFlowDependencies,
  renderDependencyComments,
  rewriteGeneratedComments,
  type FlowDependencies,
  type ProgramFile,
  type ProgramFlowAnalysis,
} from "./flow-dependency-analysis.js";
export {
  cyclomaticComplexity,
  renderComplexityComment,
} from "./flow-complexity.js";
export type { SemanticGraph } from "@galerina/devtools-graph-algorithms";

// Phase 15 — Passive Execution Plans
export {
  executePlan,
  type ExecutionStep,
  type ApprovedCapability,
  type ValidateContextStep,
  type ValidateParamStep,
  type CapabilityCallStep,
  type ResponseStep,
  type EmitEventStep,
  type ReturnStep,
  // RD-0363 replay admission helpers
  verifyPlanFreshness,
  verifyPlanAdmission,
  PLAN_DEFAULT_MAX_AGE_MS,
  type PlanAdmissionResult,
  // RD-0363 P5 admission binding and closed step schema
  computePlanAdmissionHash,
  PASSIVE_PLAN_STEP_KINDS,
} from "./runtime/executionPlan.js";

// RD-0858 Unit 4 - non-authorizing process protocol
export {
  PROTOCOL_SCHEMA_VERSION,
  SCALAR_PROFILE,
  MAX_FRAME_BYTES,
  MAX_JSON_DEPTH,
  MAX_JSON_VALUES,
  ProtocolRefusal,
  encodeCanonicalFrame,
  decodeCanonicalFrame,
  hashProtocolBytes,
  hashCanonicalProtocolValue,
  validateNonAuthorizingReceipt,
  type FrameKind,
  type ExecutionState,
  type LauncherRequest,
  type WorkerReady,
  type WorkerResult,
  type NonAuthorizingReceipt,
  type CanonicalValue,
} from "./requirement-process-protocol.js";

export {
  adaptRequirementProcessReceipt,
  RequirementProcessAdapterRefusal,
  type RequirementProcessReceiptBinding,
  type AdaptedRequirementProcessReceipt,
} from "./requirement-process-adapter.js";

// RD-0858 Unit 4 - single-use, non-authorizing fresh-process worker
export {
  BOOTSTRAP_PROBE_ARGUMENT_BYTES,
  BOOTSTRAP_PROBE_FLOW,
  runRequirementProcessWorker,
  runRequirementProcessWorkerCli,
  type RequirementWorkerBootstrap,
  type RequirementWorkerInput,
  type RequirementWorkerOutcome,
  type RequirementWorkerOutput,
  type RequirementWorkerSelfControls,
} from "./requirement-process-worker.js";

// Stage A - AST Interpreter
export {
  executeFlow,
  BINARY_DISPATCH,
  isPureEffectFree,
  extractRequestTimeMs,
  extractNetworkRequestsLimit,
  FUNGI_VOID,
  FUNGI_NONE,
  FUNGI_RUNTIME_005,
  // Optimization A: binding slot array
  assignSlots,
  SlottedScope,
  // Optimization B: while loop Int counted-loop fast-path
  tryWhileFastPath,
  tryPureFlowSync,
  executeFlowSync,
  // Phase 29A: NaN-boxing helpers
  tagInt,
  isTagged,
  untag,
  fitsTagged,
  MAX_TAGGED,
  MIN_TAGGED,
  type GalerinaValue,
  type ExecutionResult,
  type ExecutionAuditRecord,
  type FlowExecutionResult,
  type RuntimeAuditEntry,
  type InterpreterRuntimeOptions,
  type ExecutionTier,
  type TierFallbackReason,
} from "./interpreter.js";

// Phase 29C — Production Readiness Check
export { checkProductionReadiness } from "./production-check.js";

// Pure Flow LRU Memoization Cache
export {
  pureFlowCacheKey,
  admitPureFlowSourceTag,
  admitPureFlowCacheIdentity,
  composeSourceBoundTag,
  encodePureFlowArgs,
  galerinaValueFingerprint,
  getCachedPureFlow,
  setCachedPureFlow,
  clearPureFlowCache,
  getPureFlowCacheStats,
} from "./pure-flow-cache.js";

// Phase 23C — ExecutionGraph build-once-run-many cache
export {
  buildExecutionGraph,
  executionGraphCacheKey,
  getGraphCacheStats,
  getCachedGraph,
  getOrLoadGraph,
  storeGraph,
  ExecOp,
  type ExecNode,
  type ExecutionGraph,
} from "./execution-graph.js";

// Stage A - Audit Writer
export {
  createAuditWriter,
  buildFlowAuditEvent,
  type AuditEvent,
  type AuditWriter,
} from "./audit-writer.js";

// Phase 25 — WAT Assembler (WAT → WASM binary)
export {
  assembleWAT,
  executeWASMFlow,
  injectLoopFuel,
  WASM_FLOW_DEADLINE_MS,
  WASM_FLOW_MAX_LOOP_BACKEDGES,
  type WATAssemblerResult,
  type WASMExecutionResult,
  type WASMFlowExecutionOptions,
} from "./wat-assembler.js";

// P9 (#105) — WASM execution harness as a SECURITY ADMISSION GATE
// #143 (RD-0361 R4): the WASM TCB moved to the border-safe package @galerina/core-runtime-wasm.
// Re-exported here so every existing `@galerina/core-compiler` consumer of these symbols is unchanged
// (compiler → core-runtime-wasm is the ALLOWED direction; the kernel reaches the TCB without the compiler).
export {
  wasmHash, generateRunnerKeypair, signWasm, verifyWasm,
  createHostRuntime, compareUtf16CodeUnits, admitAndInstantiate,
  WASM_EFFECT_GRANT_ABI, FUNGI_WASM_GRANT_001,
  invokeAdmittedExport, finalizeSecretExportResult,
} from "@galerina/core-runtime-wasm";
export type {
  AdmissionPolicy, RunnerProfile, WasmAttestation, AdmissionVerdict,
  Observer, HostRuntime, AdmissionResult,
} from "@galerina/core-runtime-wasm";

// Phase 19 / 22A / 22 / 27D — WAT Emitter (WebAssembly Text Format) — skeleton + SIMD types + pure bodies + SIMD ops
export {
  emitWAT,
  renderWAT,
  buildWATModule,
  buildWATModuleFromGIR,
  astHasParamAdmission,
  emitWATBody,
  emitWATFromFlowAST,
  emitWATExpr,
  emitBlockLastExpr,
  buildRecordLayouts,
  buildWATRecordLayouts,
  isWATRecordFieldTypeSupported,
  buildEnumVariants,
  getInternedStrings,
  extractFlowParamNames,
  findFlowNodeInAST,
  getWATImportsForEffects,
  galerinaTypeToWAT,
  DEFAULT_WAT_MEMORY,
  DEFAULT_WASM_SIMD,
  WAT_SIMD_OPS,
  type WATModule,
  type WATEmitResult,
  type WATFunction,
  type WATImport,
  type WATExport,
  type WATFuncType,
  type WATValType,
  type WATMemory,
  type WATFlowInput,
  type WATGIRInput,
  type WATParamDef,
  type WATRecordFieldLayout,
  type WATRecordLayout,
  type WASMSIMDCapability,
  type WATSIMDInstruction,
} from "./wat-emitter.js";

export {
  CHECKED_PROGRAM_KIND,
  FUNGI_WAT_CHECKED_001,
  assertCheckedProgram,
  buildWATFromCheckedProgram,
  checkProgram,
  isCheckedProgram,
  type CheckedProgram,
  type CheckProgramResult,
} from "./checked-program.js";

// Security Policy — Anti-abuse architecture (Phase 25D+)
export {
  ANTI_ABUSE_EFFECTS,
  PRIVATE_IP_RANGES,
  FUNGI_NET_001,
  FUNGI_NET_002,
  FUNGI_RUNTIME_006,
  FUNGI_ANTI_ABUSE_001,
  parseNetworkDestinationPolicy,
  isHostAllowed,
  type NetworkDestinationPolicy,
} from "./security-policy.js";

// Stage A - Runtime Pipeline
export {
  run,
  serve,
  type RuntimeResult,
  type RuntimeOptions,
  type RuntimeMode,
} from "./runtime.js";

// Stage A - Route Registry
export {
  buildRouteRegistry,
  type RouteEntry,
  type RouteRegistry,
  type RouteMatch,
} from "./route-registry.js";

// Stage A - Route Dispatcher
export {
  makeResponseValue,
  makeApiErrorValue,
  type ServerConfig,
  type RunningServer,
} from "./route-dispatcher.js";

// Stage A - Standard Library
export {
  callStdlib,
  jsObjectToGalerina,
  galerinaValuesEqual,
  MAX_UNMETERED_ARRAY_RANGE,
  type CryptoProvider,
  type StdlibContext,
} from "./stdlib.js";

export { createNodePasswordKdfProvider } from "./crypto-provider-node.js";

// Phase 18H — Standard Library Registry
export {
  STDLIB_CAPABILITY_MAP,
  STDLIB_MODULE_KIND,
  TENSOR_STDLIB_OPS,
  TRI_STDLIB_OPS,
  getStdlibRequiredEffects,
  getStdlibModuleKind,
  getStdlibWasmImport,
  type StdlibCapabilityEntry,
  type StdlibModuleKind,
  type TensorOpInfo,
  type TriOpInfo,
} from "./stdlib-registry.js";

// ---------------------------------------------------------------------------
// Stdlib diagnostics — FUNGI-STDLIB-001
// ---------------------------------------------------------------------------

/**
 * FUNGI-STDLIB-001: An effectful stdlib function was called without the
 * required effect being declared in the flow's contract.
 *
 * Example: calling File.readText() without declaring storage.read.
 * The STDLIB_CAPABILITY_MAP defines required effects per function.
 *
 * This diagnostic is emitted by the effect checker when a stdlib call is
 * detected in the flow body but the corresponding effect is not declared.
 */
export const FUNGI_STDLIB_001 = {
  code: "FUNGI-STDLIB-001",
  name: "STDLIB_EFFECT_NOT_DECLARED",
  severity: "error" as const,
  message: "Effectful stdlib function called without declaring the required effect in the contract.",
  why: "Every stdlib function that performs I/O, network access, filesystem access, or secret reads must be explicitly declared as an effect. This enables static governance proof and WASM import table generation.",
  suggestedFix: "Add the required effect to the contract: contract { effects { storage.read } }",
} as const;

// Stage A - Proof Chain
export {
  buildProofChain,
  verifyProofChain,
  type ExecutionProofChain,
  type ProofHashes,
  type EvidenceRecord,
  type DenialRecord,
  type ProofChainInputs,
} from "./proof-chain.js";

// Stage A - Governance Verifier
export {
  verifyGovernance,
  extractArenaLimitMB,
  obligationBoundToFlow,
  FUNGI_GOV_001,
  FUNGI_GOV_003,
  FUNGI_GOV_006,
  FUNGI_GOV_013,
  FUNGI_GOV_019,
  FUNGI_GOV_020,
  FUNGI_GOV_025,
  FUNGI_TERM_001,
  FUNGI_VAL_001,
  FUNGI_VAL_002,
  FUNGI_VAL_003,
  RECOGNISED_VALUE_CLASSIFICATIONS,
  FUNGI_CONTEXT_001,
  FUNGI_GOV_011,
  FUNGI_GOV_012,
  // New category codes (task #50 — EC/ID/AU/LC/T/FG)
  FUNGI_RES_001,
  FUNGI_RES_002,
  FUNGI_OBS_001,
  FUNGI_EC_001,
  FUNGI_EC_002,
  FUNGI_ID_001,
  FUNGI_AU_001,
  FUNGI_DRCM_UNSUPPORTED,
  // #34 — post-quantum signing enforcement
  FUNGI_CRYPTO_PQ_001,
  // Direction B — substrate {} contract obligations
  FUNGI_SUBSTRATE_001,
  FUNGI_SUBSTRATE_002,
  FUNGI_SUBSTRATE_003,
  FUNGI_SUBSTRATE_004,
  FUNGI_SUBSTRATE_005,
  // GlobalVault — FUNGI-VAULT-001..007
  FUNGI_VAULT_001,
  FUNGI_VAULT_002,
  FUNGI_VAULT_003,
  FUNGI_VAULT_004,
  FUNGI_VAULT_005,
  FUNGI_VAULT_006,
  FUNGI_VAULT_007,
  // A18 — tenant-isolation border (G1, R&D 0109): FUNGI-TENANT-001/002
  FUNGI_TENANT_001,
  FUNGI_TENANT_002,
  type GovernanceDiagnostic,
  type GovernanceVerifyResult,
  type DeploymentProfile,
} from "./governance-verifier.js";

// Direction B — substrate inference module (the substrate {} verifier pass) + NMR math
export {
  inferFlowSubstrate,
  checkSubstrateViolations,
} from "./substrate-inference.js";
export type { InferredSubstrate, SubstrateViolation, SubstrateLane } from "./substrate-inference.js";
export { singleLaneErrorProbability, nmrFailureProbability } from "./substrate-math.js";

// Phase 28 — Runtime Profile Enforcement (strict / high_integrity / deterministic)
export {
  checkProfiles,
  PROFILE_DIAGNOSTICS,
  FUNGI_PROFILE_001, FUNGI_PROFILE_002, FUNGI_PROFILE_003, FUNGI_PROFILE_004,
  FUNGI_PROFILE_005, FUNGI_PROFILE_005B, FUNGI_PROFILE_006, FUNGI_PROFILE_007,
  type RuntimeProfile,
  type ProfileDiagnostic,
} from "./profile-checker.js";

// Verified Native Operation research floor: exact million-read loop proposal.
// This analyzer never emits bytes or returns an authorizing (+1) verdict.
export {
  analyzeBoundedReadLoopEnvelope,
  analyzeMillionReadLoopEnvelope,
  type BoundedLoopInductionProof,
  type BoundedReadLoopProposal,
  type LoopEnvelopeTrit,
  type VerifiedLoopEnvelopeFacts,
  type VerifiedLoopEnvelopeProposal,
} from "./verified-loop-envelope.js";

// Phase 32 — Governance Diff (galerina diff main..branch)
export {
  diffGovernance,
  flowShape,
  renderGovernanceDiff,
  type GovernanceDiff,
  type FlowDelta,
  type FlowGovernanceShape,
} from "./governance-diff.js";

// Phase 31 — Bytecode VM for pure integer flows
export {
  compileToBytecode,
  runBytecode,
  tryRunBytecode,
  clearBytecodeCache,
  Op,
  type BytecodeProgram,
} from "./bytecode-vm.js";

// Phase 28 — Taint Tracking & Sink Safety (Tainted<T> / SafeFor<Context,T>)
export {
  checkTaint,
  analyzeRequirementTaint,
  EMPTY_REQUIREMENT_VALIDATOR_INPUT,
  REQUIREMENT_TAINT_ATOMS,
  MAX_REQUIREMENT_TAINT_ATOMS,
  MAX_REQUIREMENT_VALIDATOR_CHECKED_FLOWS,
  MAX_REQUIREMENT_VALIDATOR_EFFECT_RESULTS,
  MAX_REQUIREMENT_CHECKED_FLOW_DIGEST_NODES,
  MAX_REQUIREMENT_CHECKED_FLOW_DIGEST_DEPTH,
  MAX_REQUIREMENT_CHECKED_FLOW_DIGEST_BYTES,
  MAX_REQUIREMENT_CHECKED_FLOW_DIGEST_PARAMS,
  MAX_REQUIREMENT_CHECKED_FLOW_DIGEST_EFFECTS,
  MAX_REQUIREMENT_CHECKED_FLOW_DIGEST_ITEM_BYTES,
  canonicalRequirementTaintTuple,
  computeRequirementValidatorCheckedFlowDigest,
  requirementAuthorityDiagnosticKey,
  UNTAINT_BOUNDARIES,
  INJECTION_SINKS,
  TAINT_DIAGNOSTICS,
  FUNGI_TAINT_001, FUNGI_TAINT_002, FUNGI_TAINT_003, FUNGI_TAINT_004,
  type SinkContext,
  type TaintDiagnostic,
  type RequirementTaintAtom,
  type RequirementTaintAnalysis,
  type RequirementValidatorCheckedFlowEvidence,
  type RequirementValidatorInput,
  FUNGI_TAINT_005,
  FUNGI_TAINT_006,
} from "./taint-checker.js";

// Lint Checker (FUNGI-LINT-001 FLOW_EXCESSIVE_NESTING — ergonomics info; FUNGI-LINT-002 UNUSED_BINDING)
export {
  checkLint,
  FUNGI_LINT_001,
  type LintDiagnostic,
  checkUnusedBindings,
  FUNGI_LINT_002,
  type UnusedBindingDiagnostic,
} from "./lint-checker.js";

// Phase 29/33 — Economics Inference (convention over configuration)
export {
  inferFlowEconomics,
  describeEconomics,
  type InferredEconomics,
  type InferredTarget,
} from "./economics-inference.js";

// ---------------------------------------------------------------------------
// Economics / Lineage / AI governance diagnostics — FUNGI-ECON-001..003
// ---------------------------------------------------------------------------

/** FUNGI-ECON-001: Flow execution may exceed the declared economic budget. */
export const FUNGI_ECON_001 = {
  code: "FUNGI-ECON-001",
  name: "BUDGET_EXCEEDED",
  severity: "warning" as const,
  message: "Flow execution may exceed the declared economic budget.",
  why: "Economic contracts enable cost-aware scheduling. When actual cost exceeds declared targets, the runtime can route to cheaper alternatives or alert before money is spent.",
  suggestedFix: "Increase the target_cost in contract.economics, or declare preferred_execution wasm to reduce compute cost.",
} as const;

/** FUNGI-ECON-002: Protected data binding has no lineage declaration. */
export const FUNGI_ECON_002 = {
  code: "FUNGI-ECON-002",
  name: "LINEAGE_MISSING",
  severity: "info" as const,
  message: "Protected data binding has no lineage declaration.",
  why: "Data lineage tracking enables automated regulatory reporting (GDPR Article 30, CCPA). Without lineage, organisations must manually trace data origins during audits.",
  suggestedFix: "Add lineage { source origin owner Team retention duration } to the contract.",
} as const;

/** FUNGI-ECON-003: AI model call uses a model not in the contract's approved_models list. */
export const FUNGI_ECON_003 = {
  code: "FUNGI-ECON-003",
  name: "AI_MODEL_UNAPPROVED",
  severity: "error" as const,
  message: "AI model call uses a model not in the contract's approved_models list.",
  why: "Unapproved AI models can incur unexpected costs, produce unaudited outputs, or violate data processing agreements with vendors.",
  suggestedFix: "Add the model to contract.ai.approved_models, or remove the call.",
} as const;

/** FUNGI-GOV-014: Flow declares compute targets with prefer [...] but no fallback target is declared. */
export const FUNGI_GOV_014 = {
  code: "FUNGI-GOV-014",
  name: "MISSING_FALLBACK_TARGET",
  severity: "warning" as const,
  message: "Flow declares compute targets with prefer [...] but no fallback target is declared. A fallback is required — without it, a native accelerator crash becomes an unrecoverable service failure.",
  why: "When native modules crash, the WASM control plane must fall back to a governed CPU/WASM path. No fallback = potential service outage with no recovery path.",
  suggestedFix: "Add: targets { fallback cpu } or targets { fallback wasm }",
} as const;

// Stage A - Boundary Graph
export {
  buildBoundaryGraph,
  type BoundaryGraph,
  type BoundaryNodeData,
  type BoundaryCheckResult,
} from "./boundary-graph.js";

// ---------------------------------------------------------------------------
// Effect diagnostics — FUNGI-EFFECT-005
// ---------------------------------------------------------------------------

/**
 * FUNGI-EFFECT-005: Effect name is a broad alias without a specific dot-path qualifier.
 *
 * Broad aliases (`network`, `database`, `filesystem`, `ai`, `audit`) are demoted
 * in favour of canonical names (`network.outbound`, `database.read`, etc.) because
 * they can imply broader authority than intended and are ambiguous in governance audits.
 *
 * Severity: warning in development mode, error in production mode.
 */
export const FUNGI_EFFECT_005 = {
  code: "FUNGI-EFFECT-005",
  name: "BROAD_ALIAS_USED",
  severity: "warning" as const,
  message: "Effect name is a broad alias. Use the canonical dot-path name to precisely declare authority.",
  why: "Broad aliases are ambiguous and may grant more authority than intended in future Galerina versions. Canonical names are stable, auditable, and governance-traceable.",
  suggestedFix: "Replace 'network' with 'network.outbound', 'database' with 'database.read' or 'database.write', 'filesystem' with 'storage.read' or 'storage.write'.",
} as const;

/**
 * FUNGI-EFFECT-006: a DENY-ONLY effect was declared (e.g. `eval.execute`).
 *
 * Deny-only names are part of the recognised vocabulary but can never be granted:
 * no capability bit, no host import, no admission path carries them. Declaring one
 * is an error at EVERY profile (dev included — galerina.mjs folds this code into
 * the fail-closed integrity set); the flow must be restructured, not re-declared.
 */
export const FUNGI_EFFECT_006 = {
  code: "FUNGI-EFFECT-006",
  name: "DENY_ONLY_EFFECT",
  severity: "error" as const,
  message: "Effect is deny-only: recognised, never grantable. Remove it — no declaration makes this flow admissible.",
  why: "Deny-only effects mark operations the platform refuses by construction (arbitrary dynamic evaluation). Accepting them anywhere would be a fail-open in the effect vocabulary itself.",
  suggestedFix: "Remove the deny-only effect from the effects declaration and restructure the flow to avoid the operation.",
} as const;

// Phase 9B — Event Checker
export {
  checkEvents,
  FUNGI_EVENT_001,
  FUNGI_EVENT_002,
  FUNGI_EVENT_003,
  FUNGI_EVENT_004,
  FUNGI_EVENT_005,
  type EventDiagnostic,
  type EventCheckResult,
} from "./event-checker.js";

// Phase 10A — Signed Attestation
export {
  buildAttestation,
  signAttestation,
  verifyAttestation,
  generateAttestationKey,
  signAttestationHybrid,
  verifyAttestationHybrid,
  generateHybridAttestationKey,
  attestationToYaml,
  attestationFromJson,
  type GalerinaAttestation,
  type AttestationInputs,
  type AttestationKeyPair,
  type HybridAttestationKeyPair,
} from "./attestation.js";

// Phase 11C — Runtime Contract Enforcement
export {
  createContractEnforcer,
  type ContractEnforcer,
} from "./runtime/contractEnforcer.js";

export type { ContractEnforcementRecord } from "./runtime/runtimeReport.js";
export type { RuntimeContext } from "./runtime/runtimeContext.js";
export { verifyRuntimeManifestHash } from "./runtime/runtimeContext.js";

// Phase 11C / R4 — Capability Host
export {
  createCapabilityHost,
  parseNetworkDestinationPolicy as parseNetworkDestinationPolicyForHost,
  type CapabilityHost,
  type CapabilityCall,
  type CapabilityResult,
  type CapabilityCheckResult,
  type CapabilityHostConfig,
  type FlowCallCounters,
  type NetworkDestinationPolicy as CapabilityNetworkPolicy,
} from "./runtime/capabilityHost.js";

// Phase 11D — Governed Memory (skeleton)
export {
  createGovernedMemory,
  type GovernedMemory,
  type GovernedValueTag,
} from "./runtime/governedMemory.js";

// Stage B — Root Capability Provider (Phase 14)
export {
  createRootCapabilityProvider,
  COMPILER_MINIMUM_CAPABILITIES,
  type RootCapabilityProvider,
  type CompilerCapabilityHost,
  type UserRuntimeCapabilities,
  type CapabilityDomain,
} from "./runtime/rootCapabilityProvider.js";

// Phase 16A — Canonical Hashing
export {
  canonicalHash,
  stripNonDeterministic,
  hashSource,
  hashGIR,
  hashPassivePlan,
} from "./runtime/canonicalHash.js";

// Phase 21A/B/C/D — Lowering Plans (TypedArray, Monomorphisation, Kernel Fusion, Lazy Iterator)
export {
  buildTypedArrayLoweringPlan,
  buildMonomorphisationPlan,
  buildKernelFusionPlan,
  buildLazyIteratorChain,
  ELEMENT_TYPE_TO_TYPED_ARRAY,
  PRODUCTION_ERASURE,
  DEV_ERASURE,
  type TypedArrayLoweringEntry,
  type TypedArrayLoweringPlan,
  type EraseableMetadata,
  type MonomorphisationCandidate,
  type MonomorphisationSpecialisation,
  type MonomorphisationPlan,
  type KernelFusionGroup,
  type KernelFusionPlan,
  type LazyIteratorOp,
  type LazyIteratorStage,
  type LazyIteratorChain,
} from "./lowering-plan.js";

// Phase 22B / 23A/B — GPU, NPU, and APU Plans
export {
  buildWebGPUPlan,
  buildNPUPlan,
  buildAPUSharedMemoryPlan,
  type WebGPUComputePlan,
  type NPUKernelPlan,
  type APUSharedBuffer,
  type APUSharedMemoryPlan,
} from "./gpu-plan.js";

// Phase 23C — Register VM Bytecode
export {
  emitBytecode,
  type RegisterId,
  type ConstantPoolIndex,
  type RegisterOpcode,
  type RegisterInstruction,
  type RegisterFunction,
  type RegisterBytecodeModule,
} from "./register-vm.js";

// Phase 23D — StringView, BytesView, TensorView (zero-copy buffer views)
export {
  createStringView,
  createBytesView,
  sliceStringView,
  type StringView,
  type BytesView,
  type TensorView,
  type WASMLinearMemoryLayout,
} from "./views.js";

// Stage B — Self-hosting milestone tracker
export {
  generateStageBReport,
  type StageBMilestone,
  type StageBReport,
} from "./stage-b-report.js";

export interface CompilerInput {
  readonly projectRoot: string;
  readonly entryFiles: readonly string[];
}

export interface SourceLocation {
  readonly file: string;
  readonly line: number;
  readonly column: number;
}

// Unified Annotation Pass — single-pass type+value-state+effect+governance annotation
export {
  annotate,
  type NodeId,
  type NodeAnnotation,
  type AnnotationMap,
} from "./unified-annotator.js";

// Phase 24/25 — Fused compiler + SoA internals (data-oriented, WASM-ready)
export { SoANodeArena, MAX_NODES } from "./soa-arena.js";
export {
  toFlatTokenStream,
  tokenStreamKind,
  tokenStreamStart,
  tokenStreamEnd,
  tokenStreamValue,
  TOKEN_STRIDE,
  type FlatTokenStream,
} from "./flat-token-stream.js";
export {
  fusedCompile,
  packOpcode,
  unpackOp,
  unpackTypeId,
  unpackEffectMask,
  unpackFlags,
  GIR_OP,
  type FusedPassResult,
} from "./fused-pass.js";

export interface CompilerDiagnostic {
  readonly code: string;
  /** Screaming-snake-case diagnostic name, e.g. "TRI_BRANCH_CONDITION". */
  readonly name: string;
  readonly severity: "info" | "warning" | "error";
  readonly message: string;
  readonly location?: SourceLocation;
  /** Human-readable fix suggestion for IDE quick-fix integration. */
  readonly suggestedFix?: string;
}

export interface CompilerResult {
  readonly ok: boolean;
  readonly diagnostics: readonly CompilerDiagnostic[];
  readonly reports: readonly string[];
}

export interface CompilerSourceText {
  readonly file: string;
  readonly text: string;
}


// ---------------------------------------------------------------------------
// Intent and safety level types
// ---------------------------------------------------------------------------

/**
 * All recognised flow safety levels — mirrors SafetyLevel in @galerina/core.
 * Kept local until workspace links are in place.
 */
export type CompilerSafetyLevel =
  | "safe"
  | "guarded"
  | "privileged"
  | "unsafe"
  | "experimental";

/**
 * A kind mismatch found during intent/effect consistency checking.
 */
export type IntentMismatchKind =
  | "undeclared_effect"
  | "destructive_effect_in_safe_flow"
  | "missing_intent"
  | "unsafe_without_fallback"
  | "unsafe_without_reason"
  | "privileged_without_capability"
  | "experimental_in_production";

export interface IntentMismatch {
  readonly kind: IntentMismatchKind;
  readonly message: string;
  readonly path?: string;
}

/**
 * Result of running the intent/effect consistency checker on a single flow.
 * Structurally compatible with CompilerResult.
 */
export interface IntentCheckResult {
  readonly flowName: string;
  readonly safetyLevel: CompilerSafetyLevel;
  readonly intent?: string;
  readonly declaredEffects: readonly string[];
  /** Effects the checker could infer from the flow body. */
  readonly inferredEffects: readonly string[];
  readonly mismatches: readonly IntentMismatch[];
  readonly diagnostics: readonly CompilerDiagnostic[];
}

// ---------------------------------------------------------------------------
// Intent diagnostic codes — FUNGI-INTENT-001..005
//
// Note: The source document uses "LN-INTENT-*"; the canonical repo format
// is "FUNGI-INTENT-*" (matching FUNGI-CONFIG-*, FUNGI-LOGIC-*, etc.).
// ---------------------------------------------------------------------------

// FUNGI-INTENT-001 (INTENT_BEHAVIOR_MISMATCH) — RETIRED 2026-07-16 (#20 taxonomy, RD-0412 V2).
// The constant was dormant: never emitted by any checker, never asserted by any test (code-index
// showed 0 emits / 0 tests). The intent-vs-inferred-behavior check it named was never built; if it
// is built later it must mint a NEW number — retired numbers are never reused.

/** API route, webhook, payment flow, or other governed surface is missing a required intent declaration. */
export const FUNGI_INTENT_002 = {
  code: "FUNGI-INTENT-002",
  name: "MISSING_REQUIRED_INTENT",
  severity: "error",
  message: "Governed surface requires an intent declaration.",
} as const;

/** Unsafe block is missing a reason, approval, or fallback declaration. */
export const FUNGI_INTENT_003 = {
  code: "FUNGI-INTENT-003",
  name: "UNSAFE_MISSING_REASON_OR_FALLBACK",
  severity: "error",
  message: "Unsafe block must declare reason, approval, and a safe fallback.",
} as const;

/** Privileged flow does not declare the required capability. */
export const FUNGI_INTENT_004 = {
  code: "FUNGI-INTENT-004",
  name: "PRIVILEGED_MISSING_CAPABILITY",
  severity: "error",
  message: "Privileged flow must declare its required capability.",
} as const;

/** Experimental flow or block is included in a production build target. */
export const FUNGI_INTENT_005 = {
  code: "FUNGI-INTENT-005",
  name: "EXPERIMENTAL_IN_PRODUCTION",
  severity: "error",
  message: "Experimental code must not be included in a production build target without explicit approval.",
} as const;

export const FUNGI_INTENT_DIAGNOSTICS = [
  // FUNGI_INTENT_001 retired (see above) — 001 is never reused.
  FUNGI_INTENT_002,
  FUNGI_INTENT_003,
  FUNGI_INTENT_004,
  FUNGI_INTENT_005,
] as const;

// ---------------------------------------------------------------------------
// Syntax diagnostics — FUNGI-SYNTAX-001..002
// ---------------------------------------------------------------------------

/** `var` is not a valid Galerina keyword. Use `let` or `mut`. */

/** `const` is not a valid Galerina keyword. Use `let` or `readonly`. */

/** `let` binding at top level — must be inside a flow. */
export const FUNGI_SYNTAX_006 = {
  code: "FUNGI-SYNTAX-006",
  name: "LET_AT_TOP_LEVEL",
  severity: "error",
  message: "Top-level let bindings are not allowed. Move this inside a flow, or use const for compile-time constants.",
} as const;

/** `mut` binding at top level — mutable state must be flow-local. */
export const FUNGI_SYNTAX_007 = {
  code: "FUNGI-SYNTAX-007",
  name: "MUT_AT_TOP_LEVEL",
  severity: "error",
  message: "Top-level mut bindings are not allowed. Mutable state must be flow-local.",
} as const;

/** `unsafe let` at top level — boundary data must be owned by a secure flow. */
export const FUNGI_SYNTAX_008 = {
  code: "FUNGI-SYNTAX-008",
  name: "UNSAFE_LET_AT_TOP_LEVEL",
  severity: "error",
  message: "unsafe let is only allowed inside a secure flow. Boundary data must be owned by a governed flow.",
} as const;

/** `emit` at top level — events may only be emitted inside flows. */
export const FUNGI_SYNTAX_009 = {
  code: "FUNGI-SYNTAX-009",
  name: "EMIT_AT_TOP_LEVEL",
  severity: "error",
  message: "Events may only be emitted inside flows. Declare events globally, emit them inside governed execution.",
} as const;

export const FUNGI_SYNTAX_DIAGNOSTICS = [
  FUNGI_SYNTAX_001,
  FUNGI_SYNTAX_002,
  FUNGI_SYNTAX_006,
  FUNGI_SYNTAX_007,
  FUNGI_SYNTAX_008,
  FUNGI_SYNTAX_009,
] as const;

// ---------------------------------------------------------------------------
// Legacy syntax diagnostics — FUNGI-SYNTAX-LEGACY-001
// ---------------------------------------------------------------------------

/**
 * FUNGI-SYNTAX-LEGACY-001: `with effects [...]` is legacy syntax.
 *
 * Fired as a warning by the parser when the old `with effects [database.write]`
 * form is detected. The canonical form is `contract { effects { database.write } }`.
 *
 * The legacy form remains parseable for backwards compatibility.
 */
export const FUNGI_SYNTAX_LEGACY_001 = {
  code: "FUNGI-SYNTAX-LEGACY-001",
  name: "LEGACY_EFFECTS_SYNTAX",
  severity: "warning" as const,
  message: "'with effects [...]' is legacy syntax. Use 'contract { effects { ... } }' instead.",
  suggestedFix: "Replace 'with effects [database.write]' with:\n  contract {\n    effects {\n      database.write\n    }\n  }",
} as const;

// ---------------------------------------------------------------------------
// Binding diagnostics — FUNGI-BINDING-001..004
// ---------------------------------------------------------------------------

/** Attempt to reassign an immutable `let` binding. */

/** Attempt to reassign a `readonly` binding. */

/** Attempt to mutate a value through a `readonly` binding. */

/** `mut` binding used in a pure or safe context where mutation is forbidden. */

/** FUNGI-BINDING-005: Reassignment of immutable let binding denied. */
export const FUNGI_BINDING_005 = {
  code: "FUNGI-BINDING-005",
  name: "IMMUTABLE_BINDING_REASSIGNED",
  severity: "error",
  message: "Cannot reassign an immutable 'let' binding. Use 'mut' if reassignment is intended.",
} as const;

/** FUNGI-BINDING-006: Type-changing reassignment of mut binding denied. */
export const FUNGI_BINDING_006 = {
  code: "FUNGI-BINDING-006",
  name: "MUT_TYPE_CHANGE",
  severity: "error",
  message: "Cannot change the type of a 'mut' binding on reassignment. 'mut' bindings are type-stable.",
} as const;

export const FUNGI_BINDING_DIAGNOSTICS = [
  FUNGI_BINDING_001,
  FUNGI_BINDING_002,
  FUNGI_BINDING_003,
  FUNGI_BINDING_004,
  FUNGI_BINDING_005,
  FUNGI_BINDING_006,
] as const;

// ---------------------------------------------------------------------------
// Raw-pointer diagnostics — FUNGI-RAWPTR-001
// ---------------------------------------------------------------------------

/**
 * Raw pointer syntax detected outside an approved unsafe block.
 *
 * Galerina bans raw pointer access in normal code. Only approved unsafe blocks
 * may use raw pointer expressions, and they must declare reason + fallback.
 */

export const FUNGI_RAWPTR_DIAGNOSTICS = [FUNGI_RAWPTR_001] as const;

// ---------------------------------------------------------------------------
// Pipeline diagnostics — FUNGI-PIPELINE-001..005
// ---------------------------------------------------------------------------

/** A method called in a pipeline chain does not exist on the current type. */
export const FUNGI_PIPELINE_001 = {
  code: "FUNGI-PIPELINE-001",
  name: "UNKNOWN_PIPELINE_METHOD",
  severity: "error",
  message: "Unknown method in pipeline chain.",
} as const;

/** The return type of a pipeline stage does not match the input of the next. */
export const FUNGI_PIPELINE_002 = {
  code: "FUNGI-PIPELINE-002",
  name: "PIPELINE_TYPE_MISMATCH",
  severity: "error",
  message: "Pipeline stage output type does not match the next stage's input type.",
} as const;

/** A pipeline contains a fallible stage whose Result is not handled. */
export const FUNGI_PIPELINE_003 = {
  code: "FUNGI-PIPELINE-003",
  name: "UNHANDLED_FALLIBLE_PIPELINE",
  severity: "error",
  message: "Fallible pipeline stage produces a Result that is not handled or propagated.",
} as const;

/** A pipeline stage uses an effect not declared on the enclosing flow. */
export const FUNGI_PIPELINE_004 = {
  code: "FUNGI-PIPELINE-004",
  name: "PIPELINE_UNDECLARED_EFFECT",
  severity: "error",
  message: "Pipeline stage requires an effect that is not declared on the enclosing flow.",
} as const;

/** A pipeline attempts to mutate a value through a readonly receiver. */
export const FUNGI_PIPELINE_005 = {
  code: "FUNGI-PIPELINE-005",
  name: "PIPELINE_READONLY_MUTATION",
  severity: "error",
  message: "Pipeline stage attempts to mutate a readonly receiver.",
} as const;

export const FUNGI_PIPELINE_DIAGNOSTICS = [
  FUNGI_PIPELINE_001,
  FUNGI_PIPELINE_002,
  FUNGI_PIPELINE_003,
  FUNGI_PIPELINE_004,
  FUNGI_PIPELINE_005,
] as const;

// ---------------------------------------------------------------------------
// Typed content block diagnostics — FUNGI-BLOCK-001..006
// ---------------------------------------------------------------------------

export const FUNGI_BLOCK_DIAGNOSTICS = [
  FUNGI_BLOCK_001,
  FUNGI_BLOCK_002,
  FUNGI_BLOCK_003,
  FUNGI_BLOCK_004,
  FUNGI_BLOCK_005,
  FUNGI_BLOCK_006,
] as const;

// ---------------------------------------------------------------------------
// String diagnostics — FUNGI-STRING-001..004
// ---------------------------------------------------------------------------

/** Attempted String.decode() produced an invalid UTF-8 sequence. */
export const FUNGI_STRING_001 = {
  code: "FUNGI-STRING-001",
  name: "INVALID_UTF8_DECODE",
  severity: "error",
  message: "Attempted decode produced invalid UTF-8. Handle the DecodeError with a map block.",
} as const;

/** A secret value was assigned to a plain String binding instead of SecureString. */
export const FUNGI_STRING_002 = {
  code: "FUNGI-STRING-002",
  name: "SECRET_STORED_AS_STRING",
  severity: "error",
  message: "Secret value must not be stored in a plain String. Use SecureString or Secret.env().",
} as const;

/** A Bytes value was assigned to a String binding without an explicit decode step. */
export const FUNGI_STRING_003 = {
  code: "FUNGI-STRING-003",
  name: "IMPLICIT_STRING_BYTE_CONVERSION",
  severity: "error",
  message: "Bytes cannot become String without an explicit decode. Use String.decode(bytes, Encoding.UTF8).",
} as const;

/** `.length` was called on a String without specifying whether chars or bytes are counted. */
export const FUNGI_STRING_004 = {
  code: "FUNGI-STRING-004",
  name: "AMBIGUOUS_STRING_LENGTH",
  severity: "warning",
  message: "Ambiguous String length. Use .charCount() for Unicode scalar count or .encodedLength(Encoding.UTF8) for byte length.",
} as const;

export const FUNGI_STRING_DIAGNOSTICS = [
  FUNGI_STRING_001,
  FUNGI_STRING_002,
  FUNGI_STRING_003,
  FUNGI_STRING_004,
] as const;

// ---------------------------------------------------------------------------
// Char diagnostics — FUNGI-CHAR-001..004
// ---------------------------------------------------------------------------

/** A Char value was assigned to or compared with a Byte without an explicit conversion. */
export const FUNGI_CHAR_001 = {
  code: "FUNGI-CHAR-001",
  name: "CHAR_BYTE_CONFUSION",
  severity: "error",
  message: "Char cannot be assigned to Byte. Char is text; Byte is raw data. Encode explicitly with .toString().encode(Encoding.UTF8).",
} as const;

/** A character literal contains an invalid Unicode scalar value. */
export const FUNGI_CHAR_002 = {
  code: "FUNGI-CHAR-002",
  name: "INVALID_CHAR_LITERAL",
  severity: "error",
  message: "Character literal contains an invalid Unicode scalar value.",
} as const;

/** A character literal contains more than one character unit. */
export const FUNGI_CHAR_003 = {
  code: "FUNGI-CHAR-003",
  name: "MULTI_CHAR_LITERAL",
  severity: "error",
  message: "Char literal must contain exactly one character unit. Use String for multi-character values.",
} as const;

/** A Char was used as an integer without calling .codePoint(). */
export const FUNGI_CHAR_004 = {
  code: "FUNGI-CHAR-004",
  name: "IMPLICIT_CHAR_NUMBER_CONVERSION",
  severity: "error",
  message: "Char cannot be used as an integer directly. Use .codePoint() to get the Unicode code point.",
} as const;

export const FUNGI_CHAR_DIAGNOSTICS = [
  FUNGI_CHAR_001,
  FUNGI_CHAR_002,
  FUNGI_CHAR_003,
  FUNGI_CHAR_004,
] as const;

// ---------------------------------------------------------------------------
// Byte diagnostics — FUNGI-BYTE-001..005
// ---------------------------------------------------------------------------

/** A Byte literal value is outside the valid 0–255 range. */
export const FUNGI_BYTE_001 = {
  code: "FUNGI-BYTE-001",
  name: "BYTE_OUT_OF_RANGE",
  severity: "error",
  message: "Byte value must be between 0 and 255.",
} as const;

/** A Byte arithmetic result could exceed 255 without explicit overflow handling. */
export const FUNGI_BYTE_002 = {
  code: "FUNGI-BYTE-002",
  name: "BYTE_OVERFLOW",
  severity: "error",
  message: "Byte arithmetic result may exceed 255. Use wrapping, checked, or saturating arithmetic explicitly.",
} as const;

/** A Bytes value was assigned to a String binding without an explicit decode step. */
export const FUNGI_BYTE_003 = {
  code: "FUNGI-BYTE-003",
  name: "IMPLICIT_BYTE_STRING_CONVERSION",
  severity: "error",
  message: "Bytes cannot become String without an explicit decode. Use String.decode(bytes, Encoding.UTF8).",
} as const;

/** A raw Bytes value was passed to a log sink without redaction. */
export const FUNGI_BYTE_004 = {
  code: "FUNGI-BYTE-004",
  name: "RAW_BYTES_LOGGED",
  severity: "error",
  message: "Raw Bytes must not be passed directly to a log sink. Redact, hash, or encode before logging.",
} as const;

/** A Bytes read has no declared memory limit or streaming path. */
export const FUNGI_BYTE_005 = {
  code: "FUNGI-BYTE-005",
  name: "UNBOUNDED_BYTES_READ",
  severity: "error",
  message: "Bytes read without a declared memory limit or a streaming path. Declare maxBodyMb or use a streaming reader.",
} as const;

export const FUNGI_BYTE_DIAGNOSTICS = [
  FUNGI_BYTE_001,
  FUNGI_BYTE_002,
  FUNGI_BYTE_003,
  FUNGI_BYTE_004,
  FUNGI_BYTE_005,
] as const;

// ---------------------------------------------------------------------------
// Memory diagnostics — FUNGI-MEMORY-001..008
//
// HONEST STATUS (#65 / RD-0130, 2026-06-26). Of this family ONLY FUNGI-MEMORY-008
// is WIRED (emitter detectUnsafeBlockWithoutReason; the `unsafe block` construct
// must declare a reason + fallback). FUNGI-MEMORY-001..007 are RESERVED / NOT
// EMITTED: no compiler pass produces them and none is planned.
//
// WHY (limited scope): the ordinary value model does not expose shared mutable
// references or manual deallocation, so these reserved diagnostics do not
// implement a general borrow checker. That does NOT establish protected-secret
// confinement: independently copied or derived secret values can outlive a wiped
// source. `FUNGI-AFFINE-001` checks consume-once passport use and
// `FUNGI-AFFINE-002` checks Authority transfer use-state; these bounded checks do
// not enforce generic secret-byte copy/escape, lifetime, cleanup, or release.
// `move`/`borrow`/`pinned` remain reserved lexer keywords, currently unenforced.
//
// 006 BOUNDS_VIOLATION names a COMPILE-TIME bounds proof we do not ship; bounds
// are enforced at RUNTIME (WASM trap / interpreter guard). 007
// unchecked-access-outside-unsafe has no scanner (008 covers the unsafe-block
// obligation that matters). Keep 001..007 out of PRODUCTION_BLOCKERS unless a
// wired pass actually emits the named diagnostic; a reserved code is not a
// capability claim. Any future protected-memory guarantee needs its own explicit
// Fungi rules and compiler/runtime/FFI enforcement evidence.
//
// DO NOT add 001..007 to PRODUCTION_BLOCKERS (production-check.ts): a blocker no
// pass can emit is a FALSE capability claim (RD-0124; enforced by
// scripts/audit-production-blockers.mjs, and the phase29 reserved-codes tripwire).
// Re-classify one as live only when a real detector for its named property is
// wired. They stay defined (namespace stability — the
// catalog/registry/expected-diagnostics reference them), not deleted. Canonical
// stance: ../ZTF-Knowledge-Bases/galerina-memory-safety-model.md.
// ---------------------------------------------------------------------------

// --- FUNGI-MEMORY-001..007: RESERVED / NOT-EMITTED (value-semantics; see family header) ---

/** RESERVED (no compiler pass emits this): a moved value used again after ownership transferred. */
export const FUNGI_MEMORY_001 = {
  code: "FUNGI-MEMORY-001",
  name: "USE_AFTER_MOVE",
  severity: "error",
  message: "A moved value cannot be used again. Ownership transferred at the move site.",
} as const;

/** A value was borrowed after its ownership had already moved. */
export const FUNGI_MEMORY_002 = {
  code: "FUNGI-MEMORY-002",
  name: "BORROW_AFTER_MOVE",
  severity: "error",
  message: "Cannot borrow a value after ownership has moved.",
} as const;

/** A borrowed reference outlives the scope of its owner. */
export const FUNGI_MEMORY_003 = {
  code: "FUNGI-MEMORY-003",
  name: "BORROW_ESCAPES_SCOPE",
  severity: "error",
  message: "Borrowed reference cannot outlive its owner. Return ownership via move instead.",
} as const;

/** Mutation was attempted through a readonly reference. */
export const FUNGI_MEMORY_004 = {
  code: "FUNGI-MEMORY-004",
  name: "READONLY_MUTATION",
  severity: "error",
  message: "Cannot mutate a value through a readonly reference.",
} as const;

/** A mutable borrow exists while another borrow or alias is active. */
export const FUNGI_MEMORY_005 = {
  code: "FUNGI-MEMORY-005",
  name: "MUTABLE_ALIAS",
  severity: "error",
  message: "A mutable borrow cannot coexist with another active borrow or alias of the same value.",
} as const;

/** An index may be outside the bounds of the target collection. */
export const FUNGI_MEMORY_006 = {
  code: "FUNGI-MEMORY-006",
  name: "BOUNDS_VIOLATION",
  severity: "error",
  message: "Index may be outside collection bounds. Use .get(index) for safe access or prove bounds at compile time.",
} as const;

/** An unchecked access was used outside an approved unsafe block. */
export const FUNGI_MEMORY_007 = {
  code: "FUNGI-MEMORY-007",
  name: "UNCHECKED_ACCESS_OUTSIDE_UNSAFE",
  severity: "error",
  message: "Unchecked index or memory access must be inside an approved unsafe block with a declared reason and fallback.",
} as const;

// --- FUNGI-MEMORY-008: the ONE WIRED memory code (emitter: detectUnsafeBlockWithoutReason) ---

/** An unsafe memory operation has no declared safe fallback. (WIRED — emitted by detectUnsafeBlockWithoutReason.) */

export const FUNGI_MEMORY_DIAGNOSTICS = [
  FUNGI_MEMORY_001,
  FUNGI_MEMORY_002,
  FUNGI_MEMORY_003,
  FUNGI_MEMORY_004,
  FUNGI_MEMORY_005,
  FUNGI_MEMORY_006,
  FUNGI_MEMORY_007,
  FUNGI_MEMORY_008,
] as const;

// ---------------------------------------------------------------------------
// Compute-target diagnostics — FUNGI-COMPUTE-001
//
// Emitted by the SemanticGraph / ExecutionPlanner (NOT the parser) when a
// flow's body contains patterns incompatible with its declared compute target.
//
// Example trigger: a flow declares `compute { target npu }` but contains
//   `while random()` — non-deterministic iteration cannot map to an NPU.
//
// The parser sets NodeFlags.HasCompute so the compiler knows to check;
// the actual compatibility proof lives in the semantic/planner layer.
// ---------------------------------------------------------------------------

/** FUNGI-COMPUTE-001: Pattern is not compatible with the declared compute target. */
export const FUNGI_COMPUTE_001 = {
  code: "FUNGI-COMPUTE-001",
  name: "COMPUTE_TARGET_INCOMPATIBLE_PATTERN",
  severity: "warning" as const,
  message: "This pattern may not map efficiently to the declared compute target (NPU/GPU/TPU).",
  why: "NPU and GPU targets require deterministic, data-parallel patterns. Non-deterministic control flow (random(), dynamic dispatch, unbounded loops) cannot be compiled to fixed-function hardware.",
  suggestedFix: "Use pure, deterministic operations compatible with the target. Move non-deterministic logic to a CPU-qualified flow.",
} as const;

// ---------------------------------------------------------------------------
// Backend / CLI diagnostics — FUNGI-BACKEND-001
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Build diagnostics — FUNGI-BUILD-001
// ---------------------------------------------------------------------------

/**
 * FUNGI-BUILD-001: Same source produced different output on repeated compilation.
 * Indicates a compiler bug, nondeterministic behaviour, or hidden state leakage.
 */
export const FUNGI_BUILD_001 = {
  code: "FUNGI-BUILD-001",
  name: "NON_DETERMINISTIC_BUILD",
  severity: "error" as const,
  message: "Same source produced different output on repeated compilation. This indicates a compiler bug, nondeterministic behaviour, or hidden state leakage.",
  suggestedFix: "Check for: timestamp in output, random values in codegen, hash map iteration order, filesystem enumeration order.",
};

/** FUNGI-BACKEND-001: The CLI or runtime backend encountered an unrecoverable error (e.g. file read failure). */
export const FUNGI_BACKEND_001 = {
  code: "FUNGI-BACKEND-001",
  name: "BACKEND_ERROR",
  severity: "error" as const,
  message: "The Galerina compiler backend encountered an unrecoverable error.",
  why: "A required file could not be read, or an internal pipeline step failed before compilation could begin.",
  suggestedFix: "Check that the file path is correct and that the file is readable.",
};

// ---------------------------------------------------------------------------
// asyncflow diagnostic codes — FUNGI-ASYNC-001..006
//
// STAGE A STATUS: RESERVED / NOT-EMITTED.
// asyncflow is a Stage B feature. These codes are defined here for namespace
// stability, registry coverage, and design lock — they appear in the
// code-registry as "dead/reserved" which is CORRECT for Stage A.
//
// Implementation gate: A18 tenant scope must land first.
// KB spec: ../ZTF-Knowledge-Bases/asyncflow-design.md
// Decision record: docs/TODO.md (Stage B asyncflow section)
// ---------------------------------------------------------------------------

/** RESERVED (Stage B): task/wait used in an asyncflow body but `await` is not declared as an effect.
 *  `await` is a governed effect — it must appear in the contract.effects block. This makes async
 *  execution visible in governance reports and the audit trail. */
export const FUNGI_ASYNC_001 = {
  code: "FUNGI-ASYNC-001",
  name: "AWAIT_EFFECT_NOT_DECLARED",
  severity: "error" as const,
  message: "asyncflow uses task/wait but 'await' is not declared in the effects block. Add 'await' to contract { effects { ... await } }.",
  why: "The 'await' effect makes async execution visible in all governance reports and the signed audit trail. An asyncflow that awaits without declaring it is ungovernable.",
  suggestedFix: "Add 'await' to the effects block: contract { effects { ... await } }",
} as const;

/** RESERVED (Stage B): an asyncflow awaits a network.* or database.* call but declares no timeout
 *  for that effect in production. Missing timeout = awaiting forever in a production system. */
export const FUNGI_ASYNC_002 = {
  code: "FUNGI-ASYNC-002",
  name: "EXTERNAL_AWAIT_MISSING_TIMEOUT",
  severity: "warning" as const,
  message: "asyncflow awaits a network or database effect but no timeout is declared. Add contract { timeouts { network.outbound 2s } }.",
  why: "An asyncflow waiting on external I/O with no timeout will hang indefinitely on slow or unavailable services. In a zero-trust system, timeout is a mandatory governance declaration, not an optional performance hint.",
  suggestedFix: "Add a timeouts block: contract { timeouts { network.outbound 2s  database.read 500ms } }",
} as const;

/** RESERVED (Stage B): a `task` was started inside an asyncflow body but never `wait`ed and never
 *  handed to a queue contract. Fire-and-forget is not permitted — untracked work cannot be audited. */
export const FUNGI_ASYNC_003 = {
  code: "FUNGI-ASYNC-003",
  name: "ORPHANED_TASK",
  severity: "error" as const,
  message: "A task was started but never waited or queued. Every task must have a corresponding wait or be handed to a typed queue contract.",
  why: "Fire-and-forget background work is unauditable and ungovernable. In a zero-trust runtime, every task must complete within a declared scope or be explicitly handed to a queue with audit, retry, and timeout policy.",
  suggestedFix: "Add 'let result = wait myTask' or hand it to a queue: 'await queue MyQueue.add(task)'",
} as const;

/** RESERVED (Stage B): the result of a wait on a network or database task was used without passing
 *  through Border.validate(). Raw external data must be validated before use. */
export const FUNGI_ASYNC_004 = {
  code: "FUNGI-ASYNC-004",
  name: "UNVALIDATED_EXTERNAL_RESULT",
  severity: "warning" as const,
  message: "The result of an external wait is used without Border.validate(). External data is unsafe until border-validated.",
  why: "Data arriving from a network or database call is implicitly unsafe — it has crossed a trust boundary. Using it without Border.validate() is the 'trust the wire' vulnerability class. asyncflow makes border validation mandatory to close this.",
  suggestedFix: "Wrap the result: let safe = Border.validate(wait myTask)",
} as const;

/** RESERVED (Stage B): an inline `fn` was declared inside an asyncflow body. fn is not permitted
 *  inside asyncflow — the body must be a clean narrative of governed async calls. */
export const FUNGI_ASYNC_005 = {
  code: "FUNGI-ASYNC-005",
  name: "FN_IN_ASYNCFLOW_BODY",
  severity: "error" as const,
  message: "An inline fn was declared inside an asyncflow body. asyncflow bodies may not contain fn declarations.",
  why: "An asyncflow body must be a clean, auditable narrative of governed async calls. Inline fn reduces auditability and could accidentally capture async context. Call a pure flow instead.",
  suggestedFix: "Move the fn body to a separate 'pure flow' and call it from the asyncflow.",
} as const;

/** RESERVED (Stage B): an asyncflow has no contract block. Contract is mandatory for asyncflow
 *  (unlike secure flow where it is optional). */
export const FUNGI_ASYNC_006 = {
  code: "FUNGI-ASYNC-006",
  name: "ASYNCFLOW_MISSING_CONTRACT",
  severity: "error" as const,
  message: "asyncflow has no contract block. A contract block with at minimum 'intent' and 'effects { ... await }' is required.",
  why: "Async I/O without declared intent and effects is ungovernable. Every asyncflow touches the network or a database by definition — the contract forces the developer to declare what the flow is for before the compiler accepts it.",
  suggestedFix: "Add: contract { intent { \"What this flow does.\" } effects { ... await } }",
} as const;

// ---------------------------------------------------------------------------
// Source-level escape diagnostics — FUNGI-SOURCE-ESCAPE-001
// ---------------------------------------------------------------------------

// Phase 12A — Source Escape Checker
export {
  checkSourceEscapes,
  type EscapeDiagnostic,
  type EscapeCheckResult,
} from "./source-escape-checker.js";

/** FUNGI-SOURCE-ESCAPE-001: Galerina source calls eval() or a dynamic code loading function. */
export const FUNGI_SOURCE_ESCAPE_001 = {
  code: "FUNGI-SOURCE-ESCAPE-001",
  name: "SOURCE_LEVEL_EVAL_ESCAPE",
  severity: "error" as const,
  message: "Galerina source calls eval() or a dynamic code loading function. This bypasses governance, capability checks, and audit trails.",
  why: "Dynamic code cannot be effect-checked, verified, or audited.",
  suggestedFix: "Replace with a declared flow with explicit effects and capability declarations.",
};

// ---------------------------------------------------------------------------
// Safety diagnostics — FUNGI-SAFETY-001..006
//
// These replace the deprecated Galerina_COMPILER_* diagnostic codes from
// validateCoreSyntaxSafety. All new safety-checker diagnostics must use
// this series. Galerina_COMPILER_* codes are frozen — do not extend them.
// ---------------------------------------------------------------------------

/** A Tri value was used directly as a branch condition without explicit conversion. */

/** An unsafe implicit assignment occurred between Bool, Tri, or Decision types. */

/** A Tri unknown value was mapped to true without policy justification. */

/** A raw secret literal was detected in source code. */

/** An unsafe dynamic code execution call was detected. */

/** A Tri match block is missing one or more required cases. */

export const FUNGI_SAFETY_DIAGNOSTICS = [
  FUNGI_SAFETY_001,
  FUNGI_SAFETY_002,
  FUNGI_SAFETY_003,
  FUNGI_SAFETY_004,
  FUNGI_SAFETY_005,
  FUNGI_SAFETY_006,
] as const;

// Phase 18 — Monkey-Patch Checker (source-level SEC-020/021 detection)
export {
  checkMonkeyPatching,
  checkMonkeyPatchingSource,
  type MonkeyPatchDiagnostic,
  type MonkeyPatchCheckResult,
} from "./monkey-patch-checker.js";

// RD-0234b Class D — Attribute-directive governance gate (@name{} escape hatch).
export {
  checkAttributeDirectives,
  ATTRIBUTE_DIAGNOSTICS,
  FUNGI_ATTR_001,
  FUNGI_ATTR_002,
  type AttributeDiagnostic,
  type AttributeCheckResult,
} from "./attribute-checker.js";

// RD-0234 / RD-0234b — the single authoritative production security gate that
// EVERY manifest-emitting path (cli.ts build modes + bundled galerina.mjs) runs
// before minting a signed .lmanifest. Wiring a checker here wires it everywhere.
export {
  runProductionSecurityGate,
  productionGateBlocks,
  type GateDiagnostic,
} from "./security-gate.js";

// ---------------------------------------------------------------------------
// Security diagnostics — FUNGI-SEC-020..021
//
// Source-level detection: fired by checkMonkeyPatching() / checkMonkeyPatchingSource().
// FUNGI-BACKEND-001 is reserved for the future JS emitter (ambient authority checks).
// ---------------------------------------------------------------------------

/** FUNGI-SEC-020: Runtime behaviour modification is prohibited in Galerina. */
// #20 taxonomy (RD-0412): ONE name per code — this name must stay identical to the
// emit in monkey-patch-checker.ts (no import: the checker cannot depend on this barrel
// without a cycle; audit-diagnostic-codes guards the pair against drift).
export const FUNGI_SEC_020 = {
  code: "FUNGI-SEC-020",
  name: "RUNTIME_MUTATION_PROHIBITED",
  severity: "error" as const,
  message: "Runtime behaviour modification is prohibited in Galerina. Use adapters, interfaces, or mocks instead of patching runtime objects.",
  suggestedFix: "Declare an adapter implementing the interface, or use a mock in test boundaries.",
} as const;

/** FUNGI-SEC-021: Prototype or object mutation after definition is prohibited. */
export const FUNGI_SEC_021 = {
  code: "FUNGI-SEC-021",
  name: "PROTOTYPE_MUTATION_PROHIBITED",
  severity: "error" as const,
  message: "Prototype or object mutation after definition is prohibited. Galerina requires declared behaviour.",
  suggestedFix: "Use type declarations, adapters, or explicit contract extensions.",
} as const;

// ---------------------------------------------------------------------------
// Governed surface types — surfaces that require intent declarations
// ---------------------------------------------------------------------------

export type GovernedSurfaceKind =
  | "api.route"
  | "webhook"
  | "payment.flow"
  | "secret.access"
  | "network.call"
  | "ai.invoke"
  | "native.interop"
  | "deployment.action"
  | "unsafe.block"
  | "privileged.flow";

// ---------------------------------------------------------------------------
// Private internal types
// ---------------------------------------------------------------------------

// Mirrors ContentBlockType in @galerina/core — kept local until workspace links are in place.
type ContentBlockType = "html" | "dom" | "script" | "css";

const VALID_CONTENT_BLOCK_TYPES: ReadonlySet<string> = new Set<ContentBlockType>([
  "html", "dom", "script", "css",
]);

interface ContentBlockScope {
  readonly blockType: ContentBlockType;
  readonly marker: string;
  readonly startLine: number;
}

type ContentBlockOpenResult =
  | { readonly kind: "entered"; readonly scope: ContentBlockScope }
  | { readonly kind: "unknown_type"; readonly diagnostics: readonly CompilerDiagnostic[] };

type KnownCoreType = "Bool" | "Tri" | "Decision";

interface KnownSymbol {
  readonly name: string;
  readonly type: KnownCoreType;
  readonly location: SourceLocation;
}

interface FlowScope {
  readonly kind:
    | "flow"
    | "secure flow"
    | "pure flow"
    | "guarded flow"
    | "privileged flow"
    | "unsafe flow"
    | "experimental flow"
    | "unsafe block";
  readonly startLine: number;
  readonly braceDepth: number;
}

interface MatchBlock {
  readonly symbol: KnownSymbol;
  readonly startLine: number;
  readonly braceDepth: number;
  readonly cases: Set<string>;
}

const TRI_CASES = ["Positive", "Neutral", "Negative"] as const;


export {
  validateTypedContentBlock,
  MAX_TYPED_CONTENT_CHARS,
  MAX_TYPED_CONTENT_INTERPOLATIONS,
  type TypedContentBinding,
  type TypedContentEnvironment,
  type TypedContentBlockInput,
} from "./typed-content-block.js";

function collectFlowSymbols(
  file: string,
  line: string,
  lineNumber: number,
  symbols: Map<string, KnownSymbol>,
): void {
  const flowMatch = line.match(
    /^\s*(?:secure\s+|pure\s+)?flow\s+[A-Za-z_][A-Za-z0-9_]*\s*\(([^)]*)\)/,
  );

  if (flowMatch?.[1] === undefined) {
    return;
  }

  for (const parameter of flowMatch[1].split(",")) {
    const parameterMatch = parameter.match(
      /\b([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(Bool|Tri|Decision)\b/,
    );

    if (parameterMatch?.[1] === undefined || parameterMatch[2] === undefined) {
      continue;
    }

    symbols.set(parameterMatch[1], {
      name: parameterMatch[1],
      type: parameterMatch[2] as KnownCoreType,
      location: { file, line: lineNumber, column: line.indexOf(parameterMatch[1]) + 1 },
    });
  }
}

function collectVariableSymbol(
  file: string,
  line: string,
  lineNumber: number,
  symbols: Map<string, KnownSymbol>,
): void {
  const variableMatch = line.match(
    /^\s*(?:let|const)\s+([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(Bool|Tri|Decision)\b/,
  );

  if (variableMatch?.[1] === undefined || variableMatch[2] === undefined) {
    return;
  }

  symbols.set(variableMatch[1], {
    name: variableMatch[1],
    type: variableMatch[2] as KnownCoreType,
    location: { file, line: lineNumber, column: line.indexOf(variableMatch[1]) + 1 },
  });
}

function parseFlowStart(
  line: string,
  lineNumber: number,
  braceDepth: number,
): FlowScope | undefined {
  // Match: [safety-level] flow <name> or unsafe block <name>
  const flowMatch = line.match(
    /^\s*(secure\s+|pure\s+|guarded\s+|privileged\s+|unsafe\s+|experimental\s+)?(?:(flow)\b|(block)\b)/,
  );

  if (flowMatch === null) {
    return undefined;
  }

  // "unsafe block" is distinct from "unsafe flow"
  const isBlock = flowMatch[3] === "block";
  const prefix = flowMatch[1]?.trim() ?? "";

  let kind: FlowScope["kind"];

  if (isBlock && prefix === "unsafe") {
    kind = "unsafe block";
  } else {
    switch (prefix) {
      case "secure":       kind = "secure flow";       break;
      case "pure":         kind = "pure flow";         break;
      case "guarded":      kind = "guarded flow";      break;
      case "privileged":   kind = "privileged flow";   break;
      case "unsafe":       kind = "unsafe flow";       break;
      case "experimental": kind = "experimental flow"; break;
      default:             kind = "flow";              break;
    }
  }

  return {
    kind,
    startLine: lineNumber,
    braceDepth: braceDepth + Math.max(countBraceDelta(line), 1),
  };
}

/**
 * Validates that declared intent and effects are consistent with inferred behavior.
 *
 * Stage 1 status: STUB — returns an empty result.
 * Full implementation requires the compiler AST to carry FlowDeclarationMetadata.
 * Wire up in Stage 3 once the parser emits intent/effect nodes.
 *
 * TODO (unnumbered — FUNGI-INTENT-001 was retired 2026-07-16 and its number is never reused;
 * mint a fresh INTENT code when this check is built): check inferred effects against declared effects.
 * TODO FUNGI-INTENT-002: require intent on governed surfaces.
 * TODO FUNGI-INTENT-003: require unsafe blocks to declare reason + fallback.
 * TODO FUNGI-INTENT-004: require privileged flows to declare capability.
 * TODO FUNGI-INTENT-005: block experimental flows in production targets.
 */
export function validateIntentEffects(
  _flowName: string,
  _safetyLevel: CompilerSafetyLevel,
  _intent: string | undefined,
  _declaredEffects: readonly string[],
  _inferredEffects: readonly string[],
  _isProductionTarget: boolean,
): IntentCheckResult {
  return {
    flowName: _flowName,
    safetyLevel: _safetyLevel,
    ...(_intent === undefined ? {} : { intent: _intent }),
    declaredEffects: [..._declaredEffects],
    inferredEffects: [..._inferredEffects],
    mismatches: [],
    diagnostics: [],
  };
}

function parseTriMatchStart(
  file: string,
  line: string,
  lineNumber: number,
  braceDepth: number,
  symbols: Map<string, KnownSymbol>,
): MatchBlock | undefined {
  const match = line.match(/^\s*match\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/);

  if (match?.[1] === undefined) {
    return undefined;
  }

  const symbol = symbols.get(match[1]);

  if (symbol?.type !== "Tri") {
    return undefined;
  }

  return {
    symbol: {
      ...symbol,
      location: { file, line: lineNumber, column: line.indexOf(match[1]) + 1 },
    },
    startLine: lineNumber,
    braceDepth: braceDepth + 1,
    cases: new Set<string>(),
  };
}

function collectMatchCases(line: string, matchBlock: MatchBlock): void {
  const caseMatch = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=>/);

  if (caseMatch?.[1] !== undefined) {
    matchBlock.cases.add(caseMatch[1]);
  }
}

function detectTriBranchCondition(
  file: string,
  line: string,
  lineNumber: number,
  symbols: Map<string, KnownSymbol>,
): readonly CompilerDiagnostic[] {
  const conditionMatch = line.match(/^\s*if\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/);
  const symbol = conditionMatch?.[1] === undefined ? undefined : symbols.get(conditionMatch[1]);

  if (symbol?.type !== "Tri") {
    return [];
  }

  return [
    createCompilerDiagnostic(
      FUNGI_SAFETY_001.code,
      FUNGI_SAFETY_001.name,
      FUNGI_SAFETY_001.severity,
      FUNGI_SAFETY_001.message,
      { file, line: lineNumber, column: line.indexOf(symbol.name) + 1 },
    ),
  ];
}

function detectUnsafeCoreAssignment(
  file: string,
  line: string,
  lineNumber: number,
  symbols: Map<string, KnownSymbol>,
): readonly CompilerDiagnostic[] {
  const assignmentMatch = line.match(
    /^\s*(?:let|const)\s+[A-Za-z_][A-Za-z0-9_]*\s*:\s*(Bool|Tri|Decision)\s*=\s*([A-Za-z_][A-Za-z0-9_]*)\b/,
  );

  if (assignmentMatch?.[1] === undefined || assignmentMatch[2] === undefined) {
    return [];
  }

  const targetType = assignmentMatch[1] as KnownCoreType;
  const sourceSymbol = symbols.get(assignmentMatch[2]);

  if (sourceSymbol === undefined || sourceSymbol.type === targetType) {
    return [];
  }

  if (
    (sourceSymbol.type === "Tri" && (targetType === "Bool" || targetType === "Decision")) ||
    (sourceSymbol.type === "Decision" && targetType === "Tri")
  ) {
    return [
      createCompilerDiagnostic(
        FUNGI_SAFETY_002.code,
        FUNGI_SAFETY_002.name,
        FUNGI_SAFETY_002.severity,
        `${sourceSymbol.type} must not implicitly convert to ${targetType}. Use an explicit policy-bearing conversion flow.`,
        { file, line: lineNumber, column: line.indexOf(sourceSymbol.name) + 1 },
      ),
    ];
  }

  return [];
}

function detectRiskyTriBoolPolicy(
  file: string,
  line: string,
  lineNumber: number,
  flowScope: FlowScope | undefined,
): readonly CompilerDiagnostic[] {
  const secure = flowScope?.kind === "secure flow";

  // Case 1: an EXPLICIT `unknown_as: true` / `unknown_as_true` policy. This was
  // always flagged — converting the indeterminate (Neutral/HOLD) state to `true`
  // is risky, and forbidden outright in secure flows.
  if (/\bunknown_as(?:\s*:\s*true|_true)\b/.test(line)) {
    return [
      createCompilerDiagnostic(
        FUNGI_SAFETY_003.code,
        FUNGI_SAFETY_003.name,
        secure ? "error" : "warning",
        secure
          ? "secure flow must not convert Tri unknown to true."
          : "Converting Tri unknown to true is risky and must be justified by policy.",
        { file, line: lineNumber, column: line.search(/\bunknown_as/) + 1 },
      ),
    ];
  }

  // Case 2 (FAIL-CLOSED, #153): a Tri→Bool / Tri→Decision conversion with NO
  // explicit policy for the unknown (Neutral/HOLD) state. Previously this was
  // silently accepted — the HOLD state could collapse to a default value (and a
  // truthy default is the dangerous case). Deny-by-default: every conversion
  // must declare how the unknown state is handled via an `unknown_as:` clause.
  const conversionMatch = line.match(/\b[Tt]ri\.(toBool|toDecision)\s*\(/);
  if (conversionMatch !== null && !/\bunknown_as\b/.test(line)) {
    const method = conversionMatch[1];
    const col = line.search(/\b[Tt]ri\.(?:toBool|toDecision)/);
    return [
      createCompilerDiagnostic(
        FUNGI_SAFETY_003.code,
        FUNGI_SAFETY_003.name,
        secure ? "error" : "warning",
        secure
          ? `secure flow must not call Tri.${method} without an explicit unknown-state policy (e.g. unknown_as: Negative). The Neutral/HOLD state must never silently coerce to a truthy default.`
          : `Tri.${method} without an explicit unknown-state policy is risky: the Neutral/HOLD state may silently coerce to a default. Declare unknown_as: to make the conversion fail-closed.`,
        { file, line: lineNumber, column: col >= 0 ? col + 1 : 1 },
      ),
    ];
  }

  return [];
}

function detectSecretLiteral(
  file: string,
  line: string,
  lineNumber: number,
): readonly CompilerDiagnostic[] {
  const secretMatch = line.match(
    /\b(api[_-]?key|token|secret|password)\b\s*[:=]\s*"([^"]+)"/i,
  );

  if (secretMatch?.[2] === undefined || isPlaceholderSecret(secretMatch[2])) {
    return [];
  }

  return [
    createCompilerDiagnostic(
      FUNGI_SAFETY_004.code,
      FUNGI_SAFETY_004.name,
      FUNGI_SAFETY_004.severity,
      FUNGI_SAFETY_004.message,
      { file, line: lineNumber, column: line.indexOf(secretMatch[2]) + 1 },
    ),
  ];
}

function detectUnsafeDynamicCode(
  file: string,
  line: string,
  lineNumber: number,
): readonly CompilerDiagnostic[] {
  if (!/\b(?:eval|Function|unsafe_exec|raw_shell)\s*\(/.test(line)) {
    return [];
  }

  return [
    createCompilerDiagnostic(
      FUNGI_SAFETY_005.code,
      FUNGI_SAFETY_005.name,
      FUNGI_SAFETY_005.severity,
      FUNGI_SAFETY_005.message,
      { file, line: lineNumber, column: Math.max(line.search(/\b(?:eval|Function|unsafe_exec|raw_shell)\s*\(/) + 1, 1) },
    ),
  ];
}

function validateTriMatchExhaustive(
  file: string,
  matchBlock: MatchBlock,
): readonly CompilerDiagnostic[] {
  const missing = TRI_CASES.filter((triCase) => !matchBlock.cases.has(triCase));

  if (missing.length === 0) {
    return [];
  }

  return [
    createCompilerDiagnostic(
      FUNGI_SAFETY_006.code,
      FUNGI_SAFETY_006.name,
      FUNGI_SAFETY_006.severity,
      `Tri match is missing cases: ${missing.join(", ")}.`,
      { file, line: matchBlock.startLine, column: matchBlock.symbol.location.column },
    ),
  ];
}

// Pattern: optional `print ` prefix, then a word, then ` <<MARKER`
// Valid:   html <<HTML, dom <<DOM, script <<SCRIPT, css <<CSS
// Invalid: xml <<XML (unknown type)
const CONTENT_BLOCK_OPEN_RE =
  /^\s*(?:print\s+)?([a-zA-Z][a-zA-Z0-9_]*)\s+<<([A-Z_][A-Z0-9_]*)\s*$/;

function parseContentBlockOpen(
  file: string,
  line: string,
  lineNumber: number,
): ContentBlockOpenResult | undefined {
  const match = line.match(CONTENT_BLOCK_OPEN_RE);

  if (match === null || match[1] === undefined || match[2] === undefined) {
    return undefined;
  }

  const rawType = match[1].toLowerCase();
  const marker = match[2];

  if (!VALID_CONTENT_BLOCK_TYPES.has(rawType)) {
    return {
      kind: "unknown_type",
      diagnostics: [
        createCompilerDiagnostic(
          FUNGI_BLOCK_001.code,
          FUNGI_BLOCK_001.name,
          FUNGI_BLOCK_001.severity,
          `Unknown typed content block type "${rawType}". Valid types are: html, dom, script, css.`,
          { file, line: lineNumber, column: line.search(new RegExp(`\\b${match[1]}\\b`)) + 1 },
        ),
      ],
    };
  }

  return {
    kind: "entered",
    scope: {
      blockType: rawType as ContentBlockType,
      marker,
      startLine: lineNumber,
    },
  };
}

function detectUnsupportedBindingKeyword(
  file: string,
  line: string,
  lineNumber: number,
): readonly CompilerDiagnostic[] {
  const trimmed = line.trim();

  // Ignore comment lines and doc comments
  if (trimmed.startsWith("//") || trimmed.startsWith("///")) {
    return [];
  }

  // Detect `var <identifier>` or `var <identifier>:` as a statement
  if (/^\s*\bvar\s+[A-Za-z_]/.test(line)) {
    return [
      createCompilerDiagnostic(
        FUNGI_SYNTAX_001.code,
        FUNGI_SYNTAX_001.name,
        FUNGI_SYNTAX_001.severity,
        FUNGI_SYNTAX_001.message,
        { file, line: lineNumber, column: line.search(/\bvar\b/) + 1 },
      ),
    ];
  }

  // Detect `const <identifier>` or `const <identifier>:` as a statement
  // Exclude TypeScript-style `export const` — this scanner runs on .fungi files
  if (/^\s*\bconst\s+[A-Za-z_]/.test(line)) {
    return [
      createCompilerDiagnostic(
        FUNGI_SYNTAX_002.code,
        FUNGI_SYNTAX_002.name,
        FUNGI_SYNTAX_002.severity,
        FUNGI_SYNTAX_002.message,
        { file, line: lineNumber, column: line.search(/\bconst\b/) + 1 },
      ),
    ];
  }

  return [];
}

// ---------------------------------------------------------------------------
// Binding and pipeline checker stubs
// ---------------------------------------------------------------------------

/**
 * Checks whether a reassignment targets an immutable binding.
 *
 * Stage 1 status: STUB — returns diagnostics based on binding kind alone.
 * Full implementation requires AST-level binding scope tracking.
 *
 * TODO FUNGI-BINDING-001: reject reassignment of let bindings.
 * TODO FUNGI-BINDING-002: reject reassignment of readonly bindings.
 */
export function checkBindingReassignment(input: {
  readonly bindingKind: "let" | "mut" | "readonly";
  readonly bindingName: string;
  readonly location: SourceLocation;
}): readonly CompilerDiagnostic[] {
  if (input.bindingKind === "let") {
    return [
      createCompilerDiagnostic(
        FUNGI_BINDING_001.code,
        FUNGI_BINDING_001.name,
        FUNGI_BINDING_001.severity,
        `Cannot reassign immutable let binding ${input.bindingName}. Use mut only if reassignment is required.`,
        input.location,
      ),
    ];
  }

  if (input.bindingKind === "readonly") {
    return [
      createCompilerDiagnostic(
        FUNGI_BINDING_002.code,
        FUNGI_BINDING_002.name,
        FUNGI_BINDING_002.severity,
        `Cannot reassign readonly binding ${input.bindingName}.`,
        input.location,
      ),
    ];
  }

  return [];
}

/**
 * Checks whether a property mutation occurs through a readonly binding.
 *
 * Stage 1 status: STUB — returns diagnostic when binding is readonly.
 * Full implementation requires property access tracking in the AST.
 *
 * TODO FUNGI-BINDING-003: reject property mutation through readonly binding.
 */
export function checkReadonlyMutation(input: {
  readonly bindingKind: "let" | "mut" | "readonly";
  readonly bindingName: string;
  readonly propertyName: string;
  readonly location: SourceLocation;
}): readonly CompilerDiagnostic[] {
  if (input.bindingKind !== "readonly") {
    return [];
  }

  return [
    createCompilerDiagnostic(
      FUNGI_BINDING_003.code,
      FUNGI_BINDING_003.name,
      FUNGI_BINDING_003.severity,
      `Cannot mutate property ${input.propertyName} through readonly binding ${input.bindingName}.`,
      input.location,
    ),
  ];
}

export {
  checkMethodChain,
  type MethodChainInput,
  type MethodChainStage,
} from "./method-chain-checker.js";

/**
 * Checks whether a `mut` binding is used inside a pure-context flow.
 *
 * Implemented: Phase 3 (binding-level, no AST required).
 * `pure flow` bodies must not contain mutable bindings; callers should use
 * `let` or a functional accumulator (fold, count, filter).
 *
 * @param flowSafetyLevel - The safety level of the enclosing flow.
 * @param bindingName     - Name of the binding declared with `mut`.
 * @param location        - Source location for the diagnostic.
 */
export function checkMutInPureContext(input: {
  readonly flowSafetyLevel: "pure" | "safe" | "secure" | "guarded" | "privileged" | "unsafe" | "experimental";
  readonly bindingName: string;
  readonly location: SourceLocation;
}): readonly CompilerDiagnostic[] {
  if (input.flowSafetyLevel !== "pure") {
    return [];
  }

  return [
    createCompilerDiagnostic(
      FUNGI_BINDING_004.code,
      FUNGI_BINDING_004.name,
      FUNGI_BINDING_004.severity,
      `mut binding ${input.bindingName} is not allowed in a pure flow. Use let or a functional accumulator (fold, count, filter).`,
      input.location,
    ),
  ];
}

/**
 * Emits FUNGI-BINDING-004 when a `mut` binding declaration appears inside a
 * `pure flow` body. `pure flow` contexts forbid all mutable state.
 *
 * Phase 3 binding-level rule — no AST required. Full effect tracking
 * (including deeply nested pure closures) is Phase 5 work.
 */
function detectMutInPureFlow(
  file: string,
  line: string,
  lineNumber: number,
  flowScope: FlowScope | undefined,
): readonly CompilerDiagnostic[] {
  if (flowScope?.kind !== "pure flow") {
    return [];
  }

  const trimmed = line.trim();
  if (trimmed.startsWith("//") || trimmed.startsWith("///")) {
    return [];
  }

  // Match `mut <identifier>` as a binding declaration (not a type name or argument label)
  const mutMatch = line.match(/^\s*\bmut\s+([A-Za-z_][A-Za-z0-9_]*)\b/);
  if (mutMatch === null || mutMatch[1] === undefined) {
    return [];
  }

  return [
    createCompilerDiagnostic(
      FUNGI_BINDING_004.code,
      FUNGI_BINDING_004.name,
      FUNGI_BINDING_004.severity,
      `mut binding "${mutMatch[1]}" is not allowed in a pure flow. Use let or a functional accumulator (fold, count, filter).`,
      { file, line: lineNumber, column: line.search(/\bmut\b/) + 1 },
    ),
  ];
}

/**
 * Emits FUNGI-MEMORY-008 when an `unsafe block` opening line is missing a
 * `reason` declaration. Every unsafe block must declare a human-readable
 * reason justification on the same line as the block header.
 *
 * Syntax required: unsafe block <name> reason "<text>" fallback <safeFlow> {
 *
 * Phase 3 binding-level rule. Structural validation of reason/fallback content
 * is Phase 5 (AST) work.
 */
function detectUnsafeBlockWithoutReason(
  file: string,
  line: string,
  lineNumber: number,
): readonly CompilerDiagnostic[] {
  // Only fire on lines that begin an unsafe block scope
  if (!/^\s*\bunsafe\s+block\b/.test(line)) {
    return [];
  }

  // If `reason` keyword already appears on the same line, declaration is present
  if (/\breason\b/.test(line)) {
    return [];
  }

  return [
    createCompilerDiagnostic(
      FUNGI_MEMORY_008.code,
      FUNGI_MEMORY_008.name,
      FUNGI_MEMORY_008.severity,
      `unsafe block must declare a reason on the opening line. Expected: unsafe block <name> reason "<justification>" fallback <safeFlow> { ... }`,
      { file, line: lineNumber, column: line.search(/\bunsafe\b/) + 1 },
    ),
  ];
}

/**
 * Emits FUNGI-RAWPTR-001 when a raw-pointer dereference expression appears
 * outside an approved unsafe block.
 *
 * Galerina bans raw pointer access in normal code. The pattern `*identifier`
 * at the start of an expression (after whitespace, `=`, or `(`) is treated
 * as a pointer dereference. Inside an `unsafe flow` or `unsafe block` scope
 * the expression is permitted.
 *
 * Phase 3 binding-level rule. Type-level pointer tracking is Phase 5 work.
 */
function detectRawPointerOutsideUnsafe(
  file: string,
  line: string,
  lineNumber: number,
  flowScope: FlowScope | undefined,
): readonly CompilerDiagnostic[] {
  // Pointer access is permitted inside unsafe scopes
  if (flowScope?.kind === "unsafe flow" || flowScope?.kind === "unsafe block") {
    return [];
  }

  const trimmed = line.trim();
  if (trimmed.startsWith("//") || trimmed.startsWith("///")) {
    return [];
  }

  // Detect `*identifier` as a pointer dereference — after `=`, `(`, or at start
  const ptrMatch = line.match(/(?:^|[=(,\s])\*([A-Za-z_][A-Za-z0-9_]*)\b/);
  if (ptrMatch === null) {
    return [];
  }

  const column = line.search(/(?:^|[=(,\s])\*[A-Za-z_]/) + 1;

  return [
    createCompilerDiagnostic(
      FUNGI_RAWPTR_001.code,
      FUNGI_RAWPTR_001.name,
      FUNGI_RAWPTR_001.severity,
      FUNGI_RAWPTR_001.message,
      { file, line: lineNumber, column },
    ),
  ];
}

function createCompilerDiagnostic(
  code: string,
  name: string,
  severity: CompilerDiagnostic["severity"],
  message: string,
  location?: SourceLocation,
  suggestedFix?: string,
): CompilerDiagnostic {
  return {
    code,
    name,
    severity,
    message,
    ...(location === undefined ? {} : { location }),
    ...(suggestedFix === undefined ? {} : { suggestedFix }),
  };
}

function countBraceDelta(line: string): number {
  let delta = 0;

  for (const character of line) {
    if (character === "{") {
      delta += 1;
    }

    if (character === "}") {
      delta -= 1;
    }
  }

  return delta;
}

function isPlaceholderSecret(value: string): boolean {
  return /^(?:example|placeholder|redacted|change-me|todo|SecureString\(redacted\))$/i.test(
    value,
  );
}

// Phase 28 — Opt-in WASM v128 SIMD kernels (K3 bitplanes + f32x4 dot)
export {
  emitPhase28K3BitplaneSimdWAT,
  emitPhase28F32x4DotSimdWAT,
  type Phase28SimdModuleOptions,
} from "./wat-simd-kernels.js";
