// pipeline.mjs - Stage 2 Slice 8 end-to-end zero-TS-import compiler driver for @galerina/core-compiler-fungi.
// Wires Slices 1-8 zero-import WASM kernels + @galerina/core-helpers with 0 legacy-ts imports,
// 0 JS regexes, 0 internal JS Set/Map instances, and finally-guarded linear-memory zero-scrubbing.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { isProxy as admIsProxy } from "node:util/types";
import { evaluateAutoPrize } from "./autoprize.mjs";
import { evaluateOptArgus } from "./optargus.mjs";
import { driverPolicy, pipeline as pipelineWasm, wasmModules, withStagedPairBytes, b } from "./_k3.mjs";
import { lex } from "./lexer.mjs";
import { toFlatTokenStream } from "./flat-token-stream.mjs";
import { parseProgram } from "./parser.mjs";
import { checkResponseDenials } from "../../response-denial/host/index.mjs";
import { validateCoreSyntaxSafety } from "./syntax-safety.mjs";
import { checkImmutableBindings } from "../../immutable-binding-integrity/host/index.mjs";
import { checkVerifiedImports } from "../../verified-import-resolution/host/index.mjs";
import { checkPluginCapabilityGrants } from "../../plugin-capability-grants/host/index.mjs";
import { checkMethodResolutionAndCallAbi } from "../../method-call-abi/host/index.mjs";
import { checkI32OverflowRanges } from "./i32-range.mjs";
import { flowShape } from "./governance-policy.mjs";
import { emitVerifiedUnoptimizedGIR, computeGIRHash, validateGirProgramInvariantsK3 } from "./gir.mjs";
import { upgradeGirV1ToV2, downgradeGirV2ToV1, validateGirV2ProgramInvariantsK3, admitBoundBackendGirV2, verifyReleasedBackendGirV2 } from "./gir-v2.mjs";
import { INCREMENTAL_CACHE_SCHEMA, computeCurrentCompilerDigest, computePolicyDigest, computeIncrementalCacheKey, computeArtifactDigest, verifyIncrementalArtifactReuse, planSelectiveTestRerun } from "../../incremental-compile/host/index.mjs";
import { girStructureDiagnostic, checkReturnTypes, deriveProgramEffects, buildEffectSummaries, checkFlowSignatures, checkGovernanceMode } from "../../direct-gir-provenance/host/index.mjs";
import { diagnosticEmissionK3 } from "../../diagnostic-emission-gate/host/index.mjs";
import { assembleWAT, validateWasmBinaryStructureK3, countWasmImports } from "./wasm-encode.mjs";

export const DRIVER_STAGE_ID = Object.freeze({
  LEX: 1,
  PARSE: 2,
  TYPE_RANGE: 3,
  EFFECT_GOVERNANCE: 4,
  GIR: 5,
  WAT_WASM: 6,
  RUNTIME: 7,
});

export const DRIVER_BACKEND_CODE = Object.freeze({
  "wasm-standalone": 1,
  gir: 2,
  interpreter: 3,
  "check-only": 4,
});

export const STAGE_B_PARITY_SCHEMA = "fungi.compiler.stage-b-parity.v1";

export const STAGE_B_TYPE_CODE_SUBSET = Object.freeze([
  "FUNGI-TYPE-001",
  "FUNGI-TYPE-004",
  "FUNGI-TYPE-008",
]);

const STAGE_B_STAGE_ID = Object.freeze({
  type: 1,
  effect: 2,
  governance: 3,
});

// --- Direct WASM-backed K3 driver kernels ---

export function driverStageBitmask(stageId) {
  return driverPolicy.driverStageBitmask(stageId | 0);
}

export function driverAllSevenStagesMaskK3(mask) {
  return driverPolicy.driverAllSevenStagesMaskK3(mask | 0);
}

export function driverStageOrderGateK3(stageId, prevStageId, prevVerdict) {
  return driverPolicy.driverStageOrderGateK3(stageId | 0, prevStageId | 0, prevVerdict | 0);
}

export function driverPipelineVerdictK3(flags) {
  if (!flags || typeof flags !== "object") return 0;
  return driverPolicy.driverPipelineVerdictK3(
    b(Boolean(flags.lexOk)),
    b(Boolean(flags.parseOk)),
    b(Boolean(flags.syntaxOk)),
    b(Boolean(flags.typeOk)),
    b(Boolean(flags.rangeOk)),
    b(Boolean(flags.effectOk)),
    b(Boolean(flags.govOk)),
    b(Boolean(flags.girOk)),
    b(Boolean(flags.wasmOk)),
  );
}

export function driverTargetEmissionGateK3(targetName, pipelineVerdict, zeroImportVerified, wasmValidated) {
  const code = typeof targetName === "number" ? (targetName | 0) : (DRIVER_BACKEND_CODE[targetName] ?? 0);
  return driverPolicy.driverTargetEmissionGateK3(
    code,
    pipelineVerdict | 0,
    b(Boolean(zeroImportVerified)),
    b(Boolean(wasmValidated)),
  );
}

export function driverCorpusGateK3(totalFiles, passedFiles, failedFiles, mismatchCount) {
  return driverPolicy.driverCorpusGateK3(
    totalFiles | 0,
    passedFiles | 0,
    failedFiles | 0,
    mismatchCount | 0,
  );
}

export function driverZeroTsImportGateK3(hostModuleCount, tsImportCount, regexCount, setMapCount) {
  return driverPolicy.driverZeroTsImportGateK3(
    hostModuleCount | 0,
    tsImportCount | 0,
    regexCount | 0,
    setMapCount | 0,
  );
}

export function stageBParityAtomOrderK3(prevStageId, prevCodeRank, curStageId, curCodeRank) {
  return driverPolicy.stageBParityAtomOrderK3(
    prevStageId | 0,
    prevCodeRank | 0,
    curStageId | 0,
    curCodeRank | 0,
  );
}

export function driverHashMatchK3(hashA, hashB) {
  if (typeof hashA !== "string" || typeof hashB !== "string") return 0;
  const bytesA = Buffer.from(hashA, "utf8");
  const bytesB = Buffer.from(hashB, "utf8");
  if (bytesA.length === 0 || bytesB.length === 0) return 0;
  if (bytesA.length > 1024 || bytesB.length > 1024) return 0;
  return withStagedPairBytes(driverPolicy, bytesA, bytesB, (lenA, lenB) =>
    driverPolicy.driverHashMatchK3(lenA, lenB),
  );
}

// --- Canonical Deterministic Hashing (zero Set/Map, zero regex) ---

function canonicalizeValue(value) {
  if (value === null || value === undefined) return "null";
  const t = typeof value;
  if (t === "boolean" || t === "number") return JSON.stringify(value);
  if (t === "bigint") return JSON.stringify(value.toString());
  if (t === "string") return JSON.stringify(value);
  if (Array.isArray(value)) {
    const parts = [];
    for (let i = 0; i < value.length; i++) {
      parts.push(canonicalizeValue(value[i]));
    }
    return "[" + parts.join(",") + "]";
  }
  if (t === "object") {
    const keys = Object.keys(value).sort();
    const parts = [];
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (value[k] === undefined) continue;
      parts.push(JSON.stringify(k) + ":" + canonicalizeValue(value[k]));
    }
    return "{" + parts.join(",") + "}";
  }
  return "null";
}

export function canonicalHash(value) {
  const payload = canonicalizeValue(value);
  return "sha256:" + crypto.createHash("sha256").update(payload, "utf8").digest("hex");
}

export function hashSource(source) {
  const normalized = String(source ?? "").replaceAll("\r\n", "\n");
  return crypto.createHash("sha256").update(normalized, "utf8").digest("hex");
}

export function hashGIR(gir) {
  return computeGIRHash(gir);
}

// --- Stage-B Parity Atom Hashing (zero Set/Map) ---

function sortStageBAtoms(atoms) {
  const copy = [];
  for (let i = 0; i < atoms.length; i++) copy.push(atoms[i]);
  copy.sort((left, right) => {
    const s = String(left.stage).localeCompare(String(right.stage));
    if (s !== 0) return s;
    return String(left.code).localeCompare(String(right.code));
  });
  return copy;
}

export function encodeStageBParity(atoms) {
  const hash = crypto.createHash("sha256");
  hash.update(STAGE_B_PARITY_SCHEMA, "utf8");
  hash.update("\0", "utf8");
  hash.update("atoms", "utf8");
  hash.update("\0", "utf8");
  const encoder = new TextEncoder();
  const sorted = sortStageBAtoms(atoms);
  for (let i = 0; i < sorted.length; i++) {
    const atom = sorted[i];
    const stageBytes = encoder.encode(atom.stage);
    const codeBytes = encoder.encode(atom.code);
    const header = new Uint8Array(8);
    const view = new DataView(header.buffer);
    view.setUint32(0, stageBytes.length, false);
    view.setUint32(4, codeBytes.length, false);
    hash.update(header);
    hash.update(stageBytes);
    hash.update(codeBytes);
  }
  return hash.digest("hex");
}

export function hashStageBParity(atoms) {
  return encodeStageBParity(atoms);
}

export function filterStageBTypeSubset(atoms) {
  const allowed = Object.create(null);
  for (let i = 0; i < STAGE_B_TYPE_CODE_SUBSET.length; i++) {
    allowed[STAGE_B_TYPE_CODE_SUBSET[i]] = true;
  }
  const out = [];
  for (let i = 0; i < atoms.length; i++) {
    const atom = atoms[i];
    if (atom && atom.stage === "type" && atom.code in allowed) {
      out.push(atom);
    }
  }
  return Object.freeze(out);
}

export function uniqueStageBAtoms(atoms) {
  const seen = Object.create(null);
  const unique = [];
  const sorted = sortStageBAtoms(atoms);
  for (let i = 0; i < sorted.length; i++) {
    const atom = sorted[i];
    const key = atom.stage + "\u0000" + atom.code;
    if (key in seen) continue;
    seen[key] = true;
    unique.push(atom);
  }
  return Object.freeze(unique);
}

export function verifyStageBAtomOrderingK3(atoms) {
  if (!Array.isArray(atoms) || atoms.length === 0) return 1;
  for (let i = 1; i < atoms.length; i++) {
    const prev = atoms[i - 1];
    const cur = atoms[i];
    const prevSid = STAGE_B_STAGE_ID[prev?.stage] ?? 0;
    const curSid = STAGE_B_STAGE_ID[cur?.stage] ?? 0;
    const cmp = String(prev?.code ?? "").localeCompare(String(cur?.code ?? ""));
    const prevRank = cmp <= 0 ? 0 : 1;
    const curRank = cmp <= 0 ? 1 : 0;
    const v = stageBParityAtomOrderK3(prevSid, prevRank, curSid, curRank);
    if (v !== 1) return v;
  }
  return 1;
}

// --- End-to-End 7-Stage Zero-TS-Import Compiler Pipeline ---

function countErrors(diags) {
  let n = 0;
  for (let i = 0; i < diags.length; i++) {
    if (diags[i] && diags[i].severity === "error") n++;
  }
  return n;
}

export async function runCompilerPipeline(source, options = {}) {
  const file = options.file ?? "input.fungi";
  const requireVersionHeader = options.requireVersionHeader ?? false;
  const strictUnknownAsError = options.strictUnknownAsError ?? false;
  const governanceMode = options.governanceMode ?? "production";
  const target = options.target ?? "gir";
  const watSource = options.watSource ?? null;

  const normalizedSource = String(source ?? "").replaceAll("\r\n", "\n");
  const sourceHash = hashSource(normalizedSource);

  let stageMask = 0;
  let prevStage = 0;
  let prevVerdict = 1;

  function advanceStage(stageId, ok) {
    const gate = driverStageOrderGateK3(stageId, prevStage, prevVerdict);
    if (gate === 1 && ok) {
      stageMask = stageMask + driverStageBitmask(stageId);
      prevStage = stageId;
      prevVerdict = 1;
      return 1;
    }
    prevStage = stageId;
    prevVerdict = -1;
    return -1;
  }

  // Stage 1: Lexer + Flat Token Stream
  const lexResult = lex(normalizedSource, file);
  const flatTokens = toFlatTokenStream(lexResult.tokens);
  const lexErrors = countErrors(lexResult.diagnostics ?? []);
  const lexOk = lexErrors === 0;
  advanceStage(DRIVER_STAGE_ID.LEX, lexOk);

  // Stage 2: Parser + Core Syntax Safety
  const originalParsed = parseProgram(normalizedSource, file, { requireVersionHeader });
  const structuralDiagnostic = girStructureDiagnostic(originalParsed.ast, originalParsed.flows, file);
  // Later stages never traverse a cyclic, excessively deep or unreadable program.
  const parsed = structuralDiagnostic === undefined ? originalParsed : {
    ...originalParsed,
    ast: { kind: "program", children: [] },
    flows: [],
    diagnostics: [...(originalParsed.diagnostics ?? []), structuralDiagnostic],
  };
  const parseErrors = countErrors(parsed.diagnostics ?? []);
  const syntaxRes = validateCoreSyntaxSafety({ text: normalizedSource, file });
  const compilerTrackedReads = [];
  const recordDependencyRead = (rec) => {
    if (rec !== null && typeof rec === "object" && typeof rec.id === "string" && rec.id.length > 0) {
      compilerTrackedReads.push(rec);
    }
  };
  const syntaxDiags = [...(Array.isArray(syntaxRes) ? syntaxRes : (syntaxRes?.diagnostics ?? [])), ...checkImmutableBindings(parsed.ast, file),
    ...checkVerifiedImports(parsed.ast, file, { parse: parseProgram, structure: girStructureDiagnostic, onDependencyRead: recordDependencyRead }),
    ...checkPluginCapabilityGrants(parsed.ast, file, { parse: parseProgram, structure: girStructureDiagnostic, ...(options.pluginPolicy ?? {}), onDependencyRead: recordDependencyRead }),
    ...checkMethodResolutionAndCallAbi(parsed.ast, file, options.callAbiPolicy ?? {})];
  const syntaxErrors = countErrors(syntaxDiags ?? []);
  const parseOk = parseErrors === 0;
  const syntaxOk = syntaxErrors === 0;
  advanceStage(DRIVER_STAGE_ID.PARSE, parseOk && syntaxOk);

  // Stage 3: Type Policy + i32-Range Checker
  const typeDiags = [...checkFlowSignatures(parsed.flows ?? []), ...checkReturnTypes(parsed.ast, parsed.flows ?? [], file)];
  const ovfResult = checkI32OverflowRanges(parsed.ast, { strictUnknownAsError });
  const ovfErrors = countErrors(ovfResult.diagnostics ?? []);
  const typeOk = countErrors(typeDiags) === 0;
  const rangeOk = ovfErrors === 0;
  advanceStage(DRIVER_STAGE_ID.TYPE_RANGE, typeOk && rangeOk);

  // Stage 4: Effect Policy + Governance Mode
  const governanceCheck = checkGovernanceMode(governanceMode);
  const resolvedGovMode = governanceCheck.resolved;
  const derivedEffects = deriveProgramEffects(parsed.ast, parsed.flows ?? [], file);
  const effectSummaries = buildEffectSummaries(parsed.flows ?? [], derivedEffects);
  const shapes = [];
  for (let i = 0; i < (parsed.flows ?? []).length; i++) {
    shapes.push(flowShape(parsed.flows[i]));
  }
  const effectOk = diagnosticEmissionK3(derivedEffects.diagnostics) === 1;
  const govOk = governanceCheck.ok === true;
  advanceStage(DRIVER_STAGE_ID.EFFECT_GOVERNANCE, effectOk && govOk);

  // Stage 5: GIR Lowering + Invariant Validation (with zero-trust incremental reuse)
  let girResult;
  let girHash;
  let girValid;
  let contractSetRefused = false;
  const incStore = options.incrementalCache ?? null;
  const incEligible = incStore !== null && typeof incStore === "object" && typeof incStore.get === "function" && typeof incStore.put === "function" &&
    options.postOptRewrite === undefined && options.verifiedUnit === undefined;
  let incKeyRes = null;
  let incCachedEntry = null;
  let incReusedGir = false;
  let incReusedWasm = false;
  let incMode = "bypass";
  let incVerdict = 0;
  let expectedGirHash = null;
  let expectedWasmHash = null;
  let suppliedWasmHash = null;
  const incDiagnostics = [];
  if (incEligible) {
    let incPreKeyRefused = false;
    if (options.compilerDigest !== undefined) {
      incPreKeyRefused = true;
      incDiagnostics.push(Object.freeze({
        code: "FUNGI-INC-001",
        severity: "error",
        message: "Caller-supplied compilerDigest is forbidden; compiler computes its own digest.",
        file,
      }));
    }
    let wasmInputHashArg = null;
    if (options.wasmBytes !== undefined && options.wasmBytes !== null) {
      if (options.wasmBytes instanceof Uint8Array) {
        suppliedWasmHash = crypto.createHash("sha256").update(options.wasmBytes).digest("hex");
        wasmInputHashArg = suppliedWasmHash;
      } else {
        wasmInputHashArg = "invalid";
      }
    }
    const mergedDependencies = [];
    const trackedById = Object.create(null);
    for (let i = 0; i < compilerTrackedReads.length; i++) {
      const r = compilerTrackedReads[i];
      const existing = trackedById[r.id];
      if (existing === undefined) {
        trackedById[r.id] = r;
        mergedDependencies.push(r);
      } else if (existing.kind !== r.kind || existing.digest !== r.digest) {
        incPreKeyRefused = true;
        incDiagnostics.push(Object.freeze({
          code: "FUNGI-INC-001",
          severity: "error",
          message: "Conflicting compiler-tracked dependency read for '" + r.id + "'.",
          file,
        }));
      }
    }
    const callerDeps = options.dependencies;
    if (callerDeps !== undefined) {
      if (!Array.isArray(callerDeps)) {
        incPreKeyRefused = true;
        incDiagnostics.push(Object.freeze({
          code: "FUNGI-INC-001",
          severity: "error",
          message: "options.dependencies must be an array.",
          file,
        }));
      } else {
        for (let i = 0; i < callerDeps.length; i++) {
          const cd = callerDeps[i];
          if (cd !== null && typeof cd === "object" && typeof cd.id === "string" && (cd.id.startsWith("import:") || cd.id.startsWith("plugin:"))) {
            incPreKeyRefused = true;
            incDiagnostics.push(Object.freeze({
              code: "FUNGI-INC-001",
              severity: "error",
              message: "Caller dependencies may not spoof compiler-tracked import/plugin prefixes.",
              file,
            }));
          } else {
            mergedDependencies.push(cd);
          }
        }
      }
    }
    if (incPreKeyRefused) {
      incMode = "refused";
      incVerdict = -1;
      if (typeof incStore.recordRefusal === "function") incStore.recordRefusal();
    } else {
      let compilerDigest = null;
      try {
        compilerDigest = computeCurrentCompilerDigest();
      } catch {
        compilerDigest = null;
      }
      const policyDigest = options.policyDigest ?? computePolicyDigest({
        governanceMode,
        requireVersionHeader,
        strictUnknownAsError,
        policyVersion: options.policyVersion ?? 1,
        pluginPolicy: options.pluginPolicy ?? null,
        callAbiPolicy: options.callAbiPolicy ?? null,
        hasWatSource: typeof watSource === "string" && watSource.length > 0,
        watSourceHash: typeof watSource === "string" && watSource.length > 0 ? hashSource(watSource) : null,
        hasSuppliedWasmBytes: suppliedWasmHash !== null,
        suppliedWasmBytesHash: suppliedWasmHash,
      });
      incKeyRes = computeIncrementalCacheKey({
        sourceHash,
        dependencies: mergedDependencies,
        compilerDigest,
        policyDigest,
        target,
        wasmInputHash: wasmInputHashArg,
        requirePreSortedDeps: options.requirePreSortedDeps === true,
        file,
      });
      if (!incKeyRes.ok) {
        incMode = "refused";
        incVerdict = incKeyRes.verdict;
        incDiagnostics.push(...incKeyRes.diagnostics);
        if (typeof incStore.recordRefusal === "function") incStore.recordRefusal();
      } else {
        incCachedEntry = incStore.get(incKeyRes.cacheKey);
        if (incCachedEntry === null) {
          incMode = "miss";
        }
      }
    }
  }
  const diagnosticRefusal = new Error("error diagnostics withhold GIR and WASM");
  const girDiagnostics = [];
  const responseDenialDiagnostics = checkResponseDenials(parsed.ast);
  try {
    if (responseDenialDiagnostics.length > 0) {
      const error = new Error("response denial check refused");
      error.code = "FUNGI-GOV-003";
      throw error;
    }
    if ((parsed.diagnostics ?? []).some(d => (d.code === "FUNGI-CONTRACT-022" || d.code === "FUNGI-CONTRACT-023" || d.code === "FUNGI-CONTRACT-024" || d.code === "FUNGI-CONTRACT-025" || d.code === "FUNGI-CONTRACT-026" || d.code === "FUNGI-CONTRACT-027" || d.code === "FUNGI-CONTRACT-028" || d.code === "FUNGI-CONTRACT-029" || d.code === "FUNGI-CONTRACT-030" || d.code === "FUNGI-CONTRACT-031" || d.code === "FUNGI-CONTRACT-032" || d.code === "FUNGI-CONTRACT-033" || d.code === "FUNGI-CONTRACT-034" || d.code === "FUNGI-SYNTAX-013" || d.code === "FUNGI-TYPE-009") && d.severity === "error")) {
      const diagnostic = parsed.diagnostics.find(d => (d.code === "FUNGI-CONTRACT-022" || d.code === "FUNGI-CONTRACT-023" || d.code === "FUNGI-CONTRACT-024" || d.code === "FUNGI-CONTRACT-025" || d.code === "FUNGI-CONTRACT-026" || d.code === "FUNGI-CONTRACT-027" || d.code === "FUNGI-CONTRACT-028" || d.code === "FUNGI-CONTRACT-029" || d.code === "FUNGI-CONTRACT-030" || d.code === "FUNGI-CONTRACT-031" || d.code === "FUNGI-CONTRACT-032" || d.code === "FUNGI-CONTRACT-033" || d.code === "FUNGI-CONTRACT-034" || d.code === "FUNGI-SYNTAX-013" || d.code === "FUNGI-TYPE-009") && d.severity === "error");
      const error = new Error("contract requirement or request parameter refused");
      error.code = diagnostic.code;
      throw error;
    }
    const beforeEmission = [
      ...derivedEffects.diagnostics,
      ...(lexResult.diagnostics ?? []),
      ...(parsed.diagnostics ?? []),
      ...responseDenialDiagnostics,
      ...(syntaxDiags ?? []),
      ...typeDiags,
      ...(ovfResult.diagnostics ?? []),
    ];
    if (structuralDiagnostic !== undefined) {
      const error = new Error(structuralDiagnostic.message);
      error.structuralRefusal = true;
      throw error;
    }
    // Lowering still runs to preserve its diagnostics; its result is never released after an error.
    if (incMode === "refused") {
      girDiagnostics.push(...incDiagnostics);
      throw diagnosticRefusal;
    }
    const preSecurityOk = lexOk && parseOk && syntaxOk && typeOk && rangeOk && effectOk && govOk && diagnosticEmissionK3(beforeEmission) === 1;
    // Always derive fresh canonical GIR for current-output binding (defeats valid-program substitution).
    const freshGirResult = emitVerifiedUnoptimizedGIR(parsed.ast, parsed.flows ?? [], [], { strictUnknownAsError, governanceMode, backendTarget: target });
    if (incCachedEntry !== null && preSecurityOk) {
      expectedGirHash = computeGIRHash(freshGirResult.gir);
      girResult = { gir: incCachedEntry.gir, diagnostics: [] };
      incReusedGir = true;
    } else {
      girResult = freshGirResult;
    }
    if (diagnosticEmissionK3(beforeEmission) !== 1 || !govOk) throw diagnosticRefusal;
  } catch (error) {
    if (error && error.diagnosticGate === true && Array.isArray(error.diagnostics) &&
        error.diagnostics.some(d => d && (d.code === "FUNGI-CONFIG-GOV-001" || d.code === "FUNGI-GIR-EFFECT"))) {
      girDiagnostics.push(...error.diagnostics);
    } else if (error && error.structuralRefusal === true) {
      // The structural diagnostic is already included in the parsed diagnostics.
    } else if (error !== diagnosticRefusal && !(error && error.diagnosticGate === true)) {
      if (!error || (error.code !== "FUNGI-CONTRACT-022" && error.code !== "FUNGI-CONTRACT-023" && error.code !== "FUNGI-CONTRACT-024" && error.code !== "FUNGI-CONTRACT-025" && error.code !== "FUNGI-CONTRACT-026" && error.code !== "FUNGI-CONTRACT-027" && error.code !== "FUNGI-CONTRACT-028" && error.code !== "FUNGI-CONTRACT-029" && error.code !== "FUNGI-CONTRACT-030" && error.code !== "FUNGI-CONTRACT-031" && error.code !== "FUNGI-CONTRACT-032" && error.code !== "FUNGI-CONTRACT-033" && error.code !== "FUNGI-CONTRACT-034" && error.code !== "FUNGI-SYNTAX-013" && error.code !== "FUNGI-TYPE-009" && error.code !== "FUNGI-GOV-003" && error.code !== "FUNGI-GOV-011" && error.code !== "FUNGI-GIR-CONTRACT-SET" && error.code !== "FUNGI-GIR-CONTRACT-CONTENT")) throw error;
      if (error.code !== "FUNGI-CONTRACT-022" && error.code !== "FUNGI-CONTRACT-023" && error.code !== "FUNGI-CONTRACT-024" && error.code !== "FUNGI-CONTRACT-025" && error.code !== "FUNGI-CONTRACT-026" && error.code !== "FUNGI-CONTRACT-027" && error.code !== "FUNGI-CONTRACT-028" && error.code !== "FUNGI-CONTRACT-029" && error.code !== "FUNGI-CONTRACT-030" && error.code !== "FUNGI-CONTRACT-031" && error.code !== "FUNGI-CONTRACT-032" && error.code !== "FUNGI-CONTRACT-033" && error.code !== "FUNGI-CONTRACT-034" && error.code !== "FUNGI-SYNTAX-013" && error.code !== "FUNGI-TYPE-009" && error.code !== "FUNGI-GOV-003") girDiagnostics.push(Object.freeze({
        code: error.code,
        name: error.code === "FUNGI-GOV-011" ? "UNKNOWN_CONTRACT_SET" :
          error.code === "FUNGI-GIR-CONTRACT-CONTENT" ? "CONTRACT_CONTENT_REFUSED" : "CONTRACT_SET_REFUSED",
        severity: "error",
        message: error.message,
        file,
      }));
    }
    contractSetRefused = true;
  }
  if (contractSetRefused) {
    girResult = { gir: null, diagnostics: girDiagnostics };
    girHash = null;
    girValid = -1;
  } else {
    girHash = computeGIRHash(girResult.gir);
    girValid = validateGirProgramInvariantsK3(girResult.gir);
  }
  let girOk = !contractSetRefused && girValid === 1 && (girHash.length === 64 || (girHash.startsWith("sha256:") && girHash.length === 71));
  let postOptVerdict = girOk ? 0 : -1;
  let verifiedUnit = null;
  if (girOk) {
    try {
      const canonicalGirV2 = upgradeGirV1ToV2(girResult.gir);
      const optSpec = options?.postOptRewrite;
      const suppliedUnit = options?.verifiedUnit;
      const bound = admitBoundBackendGirV2({
        canonicalGirV2,
        postOptRewrite: optSpec,
        verifiedUnit: suppliedUnit,
        backendTarget: target,
        file,
        allowFreshIdentity: optSpec === undefined && suppliedUnit === undefined,
        requestOptions: options,
        reverifyGirV2: validateGirV2ProgramInvariantsK3,
      });
      if (!bound.ok || !bound.verifiedUnit) {
        postOptVerdict = bound.verdict === -1 ? -1 : 0;
        girDiagnostics.push(...bound.diagnostics);
        girOk = false;
        verifiedUnit = null;
      } else {
        let emittedGir = girResult.gir;
        let emissionConsistent = true;
        if (bound.changed) {
          try {
            emittedGir = downgradeGirV2ToV1(bound.girV2);
          } catch {
            emissionConsistent = false;
            postOptVerdict = -1;
            girDiagnostics.push(Object.freeze({
              code: "FUNGI-OPT-004",
              severity: "error",
              message: "Backend emission withheld: verified GIR v2 rewrite cannot be emitted consistently as GIR v1.",
              file,
            }));
            girOk = false;
            verifiedUnit = null;
          }
        }
        if (emissionConsistent) {
          const reupgraded = upgradeGirV1ToV2(emittedGir);
          const releasedV2 = bound.changed ? { ...reupgraded, sourceV1Hash: canonicalGirV2.sourceV1Hash } : reupgraded;
          const relCheck = verifyReleasedBackendGirV2(bound.verifiedUnit, releasedV2, target, file);
          if (!relCheck.ok) {
            postOptVerdict = relCheck.verdict === -1 ? -1 : 0;
            girDiagnostics.push(...relCheck.diagnostics);
            girOk = false;
            verifiedUnit = null;
          } else {
            girResult = { gir: emittedGir, diagnostics: [] };
            girHash = computeGIRHash(emittedGir);
            girValid = validateGirProgramInvariantsK3(emittedGir);
            girOk = girValid === 1 && (girHash.length === 64 || (girHash.startsWith("sha256:") && girHash.length === 71));
            postOptVerdict = girOk ? 1 : -1;
            verifiedUnit = girOk ? bound.verifiedUnit : null;
          }
        }
      }
    } catch {
      postOptVerdict = -1;
      girDiagnostics.push(Object.freeze({
        code: "FUNGI-OPT-001",
        severity: "error",
        message: "Post-optimization GIR v2 verification failed.",
        file,
      }));
      girOk = false;
      verifiedUnit = null;
    }
  }
  advanceStage(DRIVER_STAGE_ID.GIR, girOk);

  // Stage 6: WAT/WASM Binary Validation / Assembly
  let wasmBytes = null;
  let wasmHash = null;
  let wasmImports = 0;
  let wasmValidated = false;
  let wasmOk = true;
  if (contractSetRefused) {
    wasmOk = false;
  } else if (incReusedGir && incCachedEntry !== null && incCachedEntry.wasm instanceof Uint8Array && incCachedEntry.wasm.length > 0) {
    if (target === "wasm-standalone" && options.wasmBytes instanceof Uint8Array) {
      expectedWasmHash = suppliedWasmHash ?? crypto.createHash("sha256").update(options.wasmBytes).digest("hex");
    } else if (typeof watSource === "string" && watSource.length > 0) {
      const freshAsm = await assembleWAT(watSource);
      expectedWasmHash = (freshAsm && freshAsm.valid && freshAsm.wasm)
        ? crypto.createHash("sha256").update(Buffer.from(freshAsm.wasm)).digest("hex")
        : null;
    } else {
      expectedWasmHash = null;
    }
    wasmBytes = Buffer.from(incCachedEntry.wasm);
    wasmHash = crypto.createHash("sha256").update(wasmBytes).digest("hex");
    const structK3 = validateWasmBinaryStructureK3(wasmBytes);
    wasmImports = countWasmImports(wasmBytes);
    wasmValidated = structK3 === 1 && WebAssembly.validate(wasmBytes);
    wasmOk = wasmValidated && wasmImports === 0;
    incReusedWasm = wasmOk;
  } else if (typeof watSource === "string" && watSource.length > 0) {
    const asm = await assembleWAT(watSource);
    if (asm && asm.valid && asm.wasm) {
      wasmBytes = Buffer.from(asm.wasm);
      wasmHash = crypto.createHash("sha256").update(wasmBytes).digest("hex");
      const structK3 = validateWasmBinaryStructureK3(wasmBytes);
      wasmImports = countWasmImports(wasmBytes);
      wasmValidated = structK3 === 1 && WebAssembly.validate(wasmBytes);
      wasmOk = wasmValidated && wasmImports === 0;
    } else {
      wasmOk = false;
    }
  } else if (target === "wasm-standalone" && options.wasmBytes instanceof Uint8Array) {
    wasmBytes = Buffer.from(options.wasmBytes);
    wasmHash = crypto.createHash("sha256").update(wasmBytes).digest("hex");
    const structK3 = validateWasmBinaryStructureK3(wasmBytes);
    wasmImports = countWasmImports(wasmBytes);
    wasmValidated = structK3 === 1 && WebAssembly.validate(wasmBytes);
    wasmOk = wasmValidated && wasmImports === 0;
  }
  advanceStage(DRIVER_STAGE_ID.WAT_WASM, wasmOk);

  // Zero-trust incremental artifact reuse verification (never reuses cached authorization)
  if (incReusedGir && incCachedEntry !== null && incKeyRes !== null) {
    const currentPolicyCheckK3 = (lexOk && parseOk && syntaxOk && typeOk && rangeOk && effectOk && govOk && responseDenialDiagnostics.length === 0) ? 1 : -1;
    const reuseCheck = verifyIncrementalArtifactReuse(incCachedEntry, {
      cacheKey: incKeyRes.cacheKey,
      target,
      sourceHash,
      expectedGirHash,
      expectedWasmHash,
      wasmInputKeyK3: incKeyRes.wasmInputKeyK3,
      keyVerdictK3: incKeyRes.verdict,
      currentPolicyCheckK3,
      girInvariantsK3: girValid === 1 ? 1 : -1,
      postOptK3: postOptVerdict,
      freshVerifiedUnitK3: verifiedUnit !== null ? 1 : -1,
      requireWasm: (typeof watSource === "string" && watSource.length > 0) || (target === "wasm-standalone" && options.wasmBytes instanceof Uint8Array),
    }, {
      file,
      computeGirHash: computeGIRHash,
      validateWasm: (bytes) => validateWasmBinaryStructureK3(bytes) === 1 && countWasmImports(bytes) === 0,
      outsideCheckoutK3: typeof incStore.outsideCheckoutK3 === "number" ? incStore.outsideCheckoutK3 : 1,
      maxEntryBytes: incStore.limits?.maxEntryBytes,
      maxTotalBytes: incStore.limits?.maxTotalBytes,
    });
    if (!reuseCheck.ok) {
      incMode = "refused";
      incVerdict = reuseCheck.verdict;
      incReusedGir = false;
      incReusedWasm = false;
      incDiagnostics.push(...reuseCheck.diagnostics);
      girDiagnostics.push(...reuseCheck.diagnostics);
      girOk = false;
      wasmOk = false;
      verifiedUnit = null;
      if (typeof incStore.recordRefusal === "function") incStore.recordRefusal();
    } else {
      incMode = "hit";
      incVerdict = 1;
      if (typeof incStore.recordHit === "function") incStore.recordHit();
    }
  }

  // Stage 7: Runtime / Pipeline Verdict Gate
  const pipelineVerdict = driverPipelineVerdictK3({
    lexOk,
    parseOk,
    syntaxOk,
    typeOk,
    rangeOk,
    effectOk,
    govOk,
    girOk,
    wasmOk,
  });
  const targetVerdict = driverTargetEmissionGateK3(
    target,
    pipelineVerdict,
    wasmImports === 0,
    target === "wasm-standalone" ? wasmValidated : true,
  );
  advanceStage(DRIVER_STAGE_ID.RUNTIME, pipelineVerdict === 1 && targetVerdict === 1);

  const allSevenMaskK3 = driverAllSevenStagesMaskK3(stageMask);
  const allDiagnostics = [
    ...derivedEffects.diagnostics,
    ...(lexResult.diagnostics ?? []),
    ...(parsed.diagnostics ?? []),
    ...responseDenialDiagnostics,
    ...(syntaxDiags ?? []),
    ...typeDiags,
    ...(ovfResult.diagnostics ?? []),
    ...girDiagnostics,
  ];

  // Final release gate: no error diagnostic may release GIR or WASM.
  const releaseRefused = contractSetRefused || !girOk || !govOk || postOptVerdict !== 1 || verifiedUnit === null ||
    diagnosticEmissionK3(allDiagnostics) !== 1 ||
    diagnosticEmissionK3(girResult.diagnostics ?? []) !== 1 ||
    !wasmOk || pipelineVerdict !== 1 || targetVerdict !== 1 || allSevenMaskK3 !== 1;
  if (releaseRefused) {
    girResult = { gir: null, diagnostics: girDiagnostics };
    girHash = null;
    wasmBytes = null;
    wasmHash = null;
    wasmValidated = false;
    verifiedUnit = null;
  }

  let incStored = false;
  if (!releaseRefused && incStore !== null && incMode === "miss" && incKeyRes !== null && incKeyRes.ok) {
    const artifactDigest = computeArtifactDigest({
      cacheKey: incKeyRes.cacheKey,
      target,
      girHash,
      wasmHash,
    });
    if (artifactDigest !== null) {
      const putRes = incStore.put({
        schema: INCREMENTAL_CACHE_SCHEMA,
        cacheKey: incKeyRes.cacheKey,
        target,
        sourceHash,
        girHash,
        wasmHash,
        wasmImports,
        artifactDigest,
        gir: girResult.gir,
        wasm: wasmBytes,
      });
      incStored = putRes.ok === true;
      incVerdict = putRes.verdict;
      if (!putRes.ok && Array.isArray(putRes.diagnostics)) {
        incDiagnostics.push(...putRes.diagnostics);
      }
    }
  }

  let selectiveTestPlan = null;
  if (options.selectiveTestPlan !== undefined && options.selectiveTestPlan !== null && typeof options.selectiveTestPlan === "object" && !Array.isArray(options.selectiveTestPlan)) {
    let derivedParityK3;
    if (releaseRefused || incMode === "refused") {
      derivedParityK3 = -1;
    } else if (incMode === "hit") {
      const callerParity = options.selectiveTestPlan.cleanParityK3;
      derivedParityK3 = typeof callerParity === "number" ? (callerParity < 1 ? callerParity : 1) : 1;
    } else {
      derivedParityK3 = options.selectiveTestPlan.cleanParityK3;
    }
    selectiveTestPlan = planSelectiveTestRerun({
      previousFlows: options.selectiveTestPlan.previousFlows ?? [],
      currentFlows: parsed.flows ?? [],
      testReachability: options.selectiveTestPlan.testReachability ?? [],
      cleanParityK3: derivedParityK3,
      file,
    });
  }

  const incremental = Object.freeze({
    mode: incMode,
    cacheKey: incKeyRes ? incKeyRes.cacheKey : null,
    reusedGir: incReusedGir,
    reusedWasm: incReusedWasm,
    stored: incStored,
    verdict: incVerdict,
    trackedDependencies: incKeyRes ? incKeyRes.canonicalReads : Object.freeze([]),
    selectiveTestPlan,
    diagnostics: Object.freeze(incDiagnostics),
  });

  return Object.freeze({
    ok: !releaseRefused && pipelineVerdict === 1 && targetVerdict === 1 && allSevenMaskK3 === 1,
    file,
    target,
    sourceHash,
    girHash,
    wasmHash,
    wasmImports,
    wasmValidated,
    stageMask,
    allSevenMaskK3,
    pipelineVerdict,
    targetVerdict,
    tokenCount: lexResult.tokens.length,
    flatTokenStrideCount: flatTokens.length,
    flowCount: (parsed.flows ?? []).length,
    governanceMode: resolvedGovMode,
    flowShapes: Object.freeze(shapes),
    diagnostics: Object.freeze(allDiagnostics),
    ast: parsed.ast,
    flows: parsed.flows,
    effects: effectSummaries,
    postOptVerdict,
    verifiedUnit,
    incremental,
    gir: girResult.gir,
    wasm: wasmBytes,
  });
}

export async function compileSource(source, options = {}) {
  return runCompilerPipeline(source, options);
}

export async function checkSource(source, options = {}) {
  return runCompilerPipeline(source, { ...options, target: "check-only" });
}

// --- Bounded compiler admission: AutoPrize + OptArgus ---

export const COMPILER_ADMISSION_WASM_PIN = Object.freeze({
  file: "compiler_admission_policy.wasm",
  bytes: 411,
  sha256: "55152242e7b7f2ce9095f5fce30c8cf1b0406bfdb6d7d275bf69426b2004886a",
  imports: 0,
});

const ADM_PINS = Object.freeze([
  Object.freeze({ path: "src/compiler_admission_policy.fungi", bytes: 2692, sha256: "27b501935f97b97cb2db812c95010e288e8bb4afdf3d6715e292e68530fee2c8" }),
  Object.freeze({ path: "wasm/compiler_admission_policy.wat", bytes: 3526, sha256: "3e85e7aead7a7d0a2a691de74a1bbabaa8de372635c9bfe432d16d32f18f95fe" }),
  Object.freeze({ path: "wasm/compiler_admission_policy.wasm", bytes: COMPILER_ADMISSION_WASM_PIN.bytes, sha256: COMPILER_ADMISSION_WASM_PIN.sha256 }),
]);
const ADM_MANIFEST_SHA256 = "574ccd45986dc4bd61e404c6b6e94e628e9ffcd5d69a853722940844a3436f1a";

export const COMPILER_ADMISSION_LIMITS = Object.freeze({
  sourceBytes: 65536,
  artifactBytes: 65536,
  evidenceNodes: 20000,
  evidenceDepth: 12,
  evidenceStringLength: 4096,
});

function admSha(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function admIsK3(v) {
  return v === -1 || v === 0 || v === 1;
}

function admMeet(a, b) {
  if (!admIsK3(a) || !admIsK3(b) || a === -1 || b === -1) return -1;
  if (a === 0 || b === 0) return 0;
  return 1;
}

function admRecord(v) {
  if (v === null || typeof v !== "object" || admIsProxy(v) || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

function admRead(rel) {
  return fs.readFileSync(new URL("../" + rel, import.meta.url));
}

function admLoadPolicy() {
  const wasm = admRead("wasm/compiler_admission_policy.wasm");
  if (wasm.length !== COMPILER_ADMISSION_WASM_PIN.bytes) throw new Error("admission: WASM length mismatch");
  if (admSha(wasm) !== COMPILER_ADMISSION_WASM_PIN.sha256) throw new Error("admission: WASM integrity mismatch");
  const mod = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(mod).length !== 0) throw new Error("admission: WASM imports are forbidden");
  const manifestBytes = admRead("wasm/admission-manifest.json");
  if (admSha(manifestBytes) !== ADM_MANIFEST_SHA256) throw new Error("admission: manifest integrity mismatch");
  const manifest = JSON.parse(manifestBytes.toString("utf8"));
  for (const pin of ADM_PINS) {
    const entry = manifest.artifacts[pin.path];
    if (entry.bytes !== pin.bytes || entry.sha256 !== pin.sha256) throw new Error("admission: manifest pin mismatch");
    if (pin.path !== "wasm/compiler_admission_policy.wasm") {
      const bytes = admRead(pin.path);
      if (bytes.length !== pin.bytes || admSha(bytes) !== pin.sha256) throw new Error("admission: source integrity mismatch");
    }
  }
  return new WebAssembly.Instance(mod).exports;
}

function admCall(ex, name, args) {
  const fn = ex[name];
  if (typeof fn !== "function" || fn.length !== args.length) throw new Error("admission: policy export mismatch");
  const out = fn(...args);
  if (!admIsK3(out)) throw new Error("admission: invalid K3 output");
  return out;
}

function admScrub(ex) {
  if (ex && ex.memory instanceof WebAssembly.Memory) new Uint8Array(ex.memory.buffer).fill(0);
}

// Capture a closed record once, without invoking accessors or proxy traps.
function admClosed(obj, keys) {
  const values = Object.create(null);
  if (obj === undefined) return { state: 0, values };
  if (!admRecord(obj)) return { state: -1, values };
  let state = 1;
  for (const k of Reflect.ownKeys(obj)) {
    if (typeof k !== "string" || !keys.includes(k)) state = -1;
  }
  for (const k of keys) {
    const d = Object.getOwnPropertyDescriptor(obj, k);
    if (d === undefined) continue;
    if (!("value" in d) || d.enumerable !== true) {
      state = -1;
      continue;
    }
    values[k] = d.value;
  }
  return { state, values };
}

// Bounded deep snapshot of inert evidence. A JSON null value is retained only
// so the downstream gates can reject it as invalid evidence.
function admSnapshot(value, budget = { nodes: 0 }, depth = 0) {
  budget.nodes += 1;
  if (budget.nodes > COMPILER_ADMISSION_LIMITS.evidenceNodes || depth > COMPILER_ADMISSION_LIMITS.evidenceDepth) {
    throw new Error("admission: evidence bound exceeded");
  }
  if (value === undefined || value === null || typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("admission: non-finite evidence");
    return value;
  }
  if (typeof value === "string") {
    if (value.length > COMPILER_ADMISSION_LIMITS.evidenceStringLength) throw new Error("admission: evidence string bound exceeded");
    return value;
  }
  if (typeof value !== "object" || admIsProxy(value)) throw new Error("admission: invalid evidence");
  const array = Array.isArray(value);
  if (array) {
    if (Object.getPrototypeOf(value) !== Array.prototype) throw new Error("admission: invalid evidence array");
  } else if (!admRecord(value)) {
    throw new Error("admission: invalid evidence object");
  }
  const out = array ? [] : {};
  const keys = Reflect.ownKeys(value);
  if (keys.length > COMPILER_ADMISSION_LIMITS.evidenceNodes + 1) throw new Error("admission: evidence bound exceeded");
  for (const k of keys) {
    if (array && k === "length") continue;
    if (typeof k !== "string" || k === "__proto__" || k === "constructor" || k === "prototype") {
      throw new Error("admission: invalid evidence key");
    }
    const d = Object.getOwnPropertyDescriptor(value, k);
    if (d === undefined || !("value" in d) || d.enumerable !== true) throw new Error("admission: accessor evidence");
    if (array) {
      const i = Number(k);
      if (!Number.isInteger(i) || i < 0 || i >= value.length || String(i) !== k) throw new Error("admission: invalid array key");
    }
    Object.defineProperty(out, k, { value: admSnapshot(d.value, budget, depth + 1), enumerable: true, writable: true, configurable: true });
  }
  if (array && out.length !== value.length) throw new Error("admission: sparse evidence array");
  if (array) {
    for (let i = 0; i < value.length; i++) {
      if (!Object.prototype.hasOwnProperty.call(out, i)) throw new Error("admission: sparse evidence array");
    }
  }
  return out;
}

function admHashState(h) {
  if (h === undefined || h === "") return 0;
  if (typeof h !== "string" || h.length !== 64) return -1;
  let nonzero = false;
  for (let i = 0; i < h.length; i++) {
    const c = h.charCodeAt(i);
    if (!((c >= 48 && c <= 57) || (c >= 97 && c <= 102))) return -1;
    if (c !== 48) nonzero = true;
  }
  return nonzero ? 1 : -1;
}

function admCompare(actual, claimed) {
  const a = admHashState(actual);
  const c = admHashState(claimed);
  if (a === -1 || c === -1) return -1;
  if (a === 0 || c === 0) return 0;
  if (actual !== claimed) return -1;
  return 1;
}

function admEpoch(v) {
  if (v === undefined) return 0;
  if (typeof v !== "number" || !Number.isInteger(v) || Object.is(v, -0) || v < 1 || v > 2147483647) return -1;
  return 1;
}

function admBlocked(verdict, reason) {
  return Object.freeze({
    verdict,
    admitted: false,
    executed: false,
    reasons: Object.freeze([reason]),
  });
}

function admGate(fn) {
  try {
    const d = fn();
    if (!d || !admIsK3(d.verdict)) return Object.freeze({ verdict: -1, reasons: Object.freeze(["HOST_EXECUTION"]) });
    return d;
  } catch {
    return Object.freeze({ verdict: -1, reasons: Object.freeze(["HOST_INTEGRITY"]) });
  }
}

// Compile the candidate twice with the package's strict WASM compiler, then run
// the generated binary through the unchanged seven-stage compiler pipeline.
async function admCompile(source) {
  let backend;
  try {
    backend = await import("../wasm/build-admission.mjs");
  } catch {
    return { state: 0, reason: "COMPILER_UNAVAILABLE" };
  }
  try {
    const first = await backend.compileSource("candidate", source);
    const second = await backend.compileSource("candidate", source);
    const deterministic = first.wasm.equals(second.wasm) && first.wat.equals(second.wat) ? 1 : -1;
    const compiled = await runCompilerPipeline(source, {
      file: "candidate.fungi",
      requireVersionHeader: true,
      strictUnknownAsError: true,
      governanceMode: "production",
      target: "wasm-standalone",
      wasmBytes: Buffer.from(first.wasm),
    });
    return { state: 1, compiled, first, deterministic };
  } catch {
    return { state: -1, reason: "COMPILER_ERROR" };
  }
}

function admDerive(source, compilation) {
  const sourceHash = admSha(Buffer.from(source, "utf8"));
  if (compilation.state !== 1) {
    return { compiler: compilation.state, sourceHash, artifactHash: undefined, reason: compilation.reason };
  }
  const c = compilation.compiled;
  if (!c) return { compiler: 0, sourceHash, artifactHash: undefined, reason: "COMPILER_UNKNOWN" };
  if (!(c.wasm instanceof Uint8Array) || c.wasm.length === 0) {
    return { compiler: c.pipelineVerdict === -1 || c.targetVerdict === -1 ? -1 : 0, sourceHash, artifactHash: undefined, reason: "COMPILER_ARTIFACT_MISSING" };
  }
  if (c.wasm.length > COMPILER_ADMISSION_LIMITS.artifactBytes) {
    return { compiler: -1, sourceHash, artifactHash: undefined, reason: "COMPILER_ARTIFACT_BOUND" };
  }
  const artifact = Buffer.from(c.wasm);
  const artifactHash = admSha(artifact);
  let importCount = -1;
  let artifactK3 = -1;
  try {
    const mod = new WebAssembly.Module(artifact);
    importCount = WebAssembly.Module.imports(mod).length;
    const counted = countWasmImports(artifact);
    if (
      c.wasmValidated === true &&
      validateWasmBinaryStructureK3(artifact) === 1 &&
      counted === importCount &&
      c.wasmImports === importCount &&
      artifact.equals(compilation.first.wasm) &&
      c.flowCount > 0 &&
      c.target === "wasm-standalone"
    ) artifactK3 = 1;
  } catch {
    artifactK3 = -1;
    importCount = -1;
  }
  const girHash = computeGIRHash(c.gir);
  const internalBinding = admMeet(
    admCompare(sourceHash, c.sourceHash),
    admMeet(
      admCompare(artifactHash, c.wasmHash),
      girHash === c.girHash ? 1 : -1,
    ),
  );
  let pipelineK3 = admIsK3(c.pipelineVerdict) ? c.pipelineVerdict : -1;
  if (pipelineK3 === 1 && c.ok !== true) pipelineK3 = -1;
  if (countErrors(c.diagnostics ?? []) !== 0) pipelineK3 = -1;
  return {
    sourceHash,
    artifactHash,
    artifact,
    girHash,
    importCount,
    pipelineK3,
    targetK3: admIsK3(c.targetVerdict) ? c.targetVerdict : -1,
    stagesK3: admIsK3(c.allSevenMaskK3) ? c.allSevenMaskK3 : -1,
    artifactK3,
    deterministicK3: compilation.deterministic,
    internalBinding,
    flowCount: c.flowCount,
  };
}

async function admAuthorize(authorize, action, phase, derived) {
  if (authorize === undefined) return { state: 0, source: 0, artifact: 0, values: Object.create(null) };
  const challenge = Object.freeze({
    action,
    phase,
    nonce: crypto.randomBytes(32).toString("hex"),
    sourceHash: derived.sourceHash ?? "",
    artifactHash: derived.artifactHash ?? "",
  });
  try {
    const response = await authorize(challenge);
    if (response === undefined) return { state: 0, source: 0, artifact: 0, values: Object.create(null) };
    const g = admClosed(response, ["authorizationK3", "action", "phase", "nonce", "sourceHash", "artifactHash", "autoPrizeEpoch", "optArgusEpoch"]);
    const v = g.values;
    let state = g.state;
    state = admMeet(state, v.authorizationK3 === undefined ? 0 : (admIsK3(v.authorizationK3) ? v.authorizationK3 : -1));
    const freshness = (actual, expected) => actual === undefined ? 0 : (actual === expected ? 1 : -1);
    state = admMeet(state, freshness(v.nonce, challenge.nonce));
    state = admMeet(state, freshness(v.phase, phase));
    state = admMeet(state, freshness(v.action, action));
    state = admMeet(state, admEpoch(v.autoPrizeEpoch));
    state = admMeet(state, admEpoch(v.optArgusEpoch));
    const source = admCompare(derived.sourceHash, v.sourceHash);
    const artifact = admCompare(derived.artifactHash, v.artifactHash);
    return { state, source, artifact, values: v };
  } catch {
    return { state: -1, source: 0, artifact: 0, values: Object.create(null) };
  }
}

function admEpochConsistency(a, b) {
  let out = 1;
  for (const k of ["autoPrizeEpoch", "optArgusEpoch"]) {
    const x = a.values[k];
    const y = b.values[k];
    const s = admMeet(admEpoch(x), admEpoch(y));
    out = admMeet(out, s === 1 ? (x === y ? 1 : -1) : s);
  }
  return out;
}

function admPrepareAutoPrize(candidate, derived) {
  if (!admRecord(candidate) || !admRecord(candidate.compiler)) return { candidate, state: 1 };
  let state = 1;
  const compiler = { ...candidate.compiler };
  if (derived.artifact !== undefined) {
    const fields = [
      ["importCount", derived.importCount],
      ["deterministicK3", derived.deterministicK3],
    ];
    for (const [field, actual] of fields) {
      if (Object.prototype.hasOwnProperty.call(compiler, field) && compiler[field] !== actual) {
        // Preserve an explicit unknown as unknown unless the derived value denies.
        if (compiler[field] === 0 && field === "deterministicK3" && actual === 1) state = admMeet(state, 0);
        else state = -1;
      }
      if (Object.prototype.hasOwnProperty.call(compiler, field)) {
        if (field === "deterministicK3" && compiler[field] === 0 && actual === 1) continue;
        compiler[field] = actual;
      }
    }
  }
  return { candidate: { ...candidate, compiler }, state };
}

// Preserve explicit denials even when another required piece of evidence is absent.
// This scan can only deny; positive values never replace evaluation by the gates.
function admExplicitDenial(value) {
  if (value === null || typeof value !== "object") return 1;
  if (Array.isArray(value)) {
    for (const item of value) {
      if (admExplicitDenial(item) === -1) return -1;
    }
    return 1;
  }
  for (const k of Object.keys(value)) {
    const v = value[k];
    if (k.endsWith("K3") && v !== undefined && v !== 0 && v !== 1) return -1;
    if (admExplicitDenial(v) === -1) return -1;
  }
  return 1;
}

// Admit one benchmark or one claim release. The callback runs only after a
// fresh composed +1. No decision or authorization is retained between calls.
export async function runCompilerAdmission(source, request, callback) {
  let decision;
  let payload;
  let ex;
  try {
    let input = 1;
    const top = admClosed(request, ["action", "autoPrize", "optArgus", "authorize"]);
    input = admMeet(input, top.state);
    const req = top.values;

    let action = 0;
    if (req.action === "benchmark") action = 1;
    else if (req.action === "claim") action = 2;
    else if (req.action !== undefined) action = -1;

    let authorize = req.authorize;
    if (authorize !== undefined && (typeof authorize !== "function" || admIsProxy(authorize))) {
      input = -1;
      authorize = undefined;
    }
    if (callback === undefined) input = admMeet(input, 0);
    else if (typeof callback !== "function" || admIsProxy(callback)) input = -1;

    const budget = { nodes: 0 };
    const captureEvidence = (raw, keys) => {
      try {
        const snap = admSnapshot(raw, budget);
        const closed = admClosed(snap, keys);
        input = admMeet(input, closed.state);
        return closed.values;
      } catch {
        input = -1;
        return Object.create(null);
      }
    };
    const ap = captureEvidence(req.autoPrize, ["candidate", "sourceHash", "artifactHash"]);
    const oa = captureEvidence(req.optArgus, ["candidate", "context", "sourceHash", "artifactHash"]);

    let derived;
    if (source === undefined) {
      derived = { compiler: 0, sourceHash: undefined, artifactHash: undefined, reason: "SOURCE_MISSING" };
    } else if (
      typeof source !== "string" ||
      source.length > COMPILER_ADMISSION_LIMITS.sourceBytes ||
      Buffer.byteLength(source, "utf8") > COMPILER_ADMISSION_LIMITS.sourceBytes ||
      !source.isWellFormed() ||
      source.includes("\r") ||
      source.charCodeAt(0) === 0xfeff
    ) {
      input = -1;
      derived = { compiler: -1, sourceHash: undefined, artifactHash: undefined, reason: "SOURCE_INVALID" };
    } else {
      derived = admDerive(source, await admCompile(source));
    }

    let sourceBinding = admMeet(admCompare(derived.sourceHash, ap.sourceHash), admCompare(derived.sourceHash, oa.sourceHash));
    let artifactBinding = admMeet(admCompare(derived.artifactHash, ap.artifactHash), admCompare(derived.artifactHash, oa.artifactHash));
    if (derived.internalBinding !== undefined) {
      sourceBinding = admMeet(sourceBinding, derived.internalBinding);
      artifactBinding = admMeet(artifactBinding, derived.internalBinding);
    }

    const prepared = admPrepareAutoPrize(ap.candidate, derived);
    input = admMeet(input, prepared.state);
    if (admRecord(prepared.candidate) && admRecord(prepared.candidate.formal)) {
      sourceBinding = admMeet(sourceBinding, admCompare(derived.sourceHash, prepared.candidate.formal.witnessHash));
      artifactBinding = admMeet(artifactBinding, admCompare(derived.artifactHash, prepared.candidate.formal.subjectHash));
    } else {
      sourceBinding = admMeet(sourceBinding, 0);
      artifactBinding = admMeet(artifactBinding, 0);
    }

    let oaContext = oa.context;
    if (admRecord(oaContext) && Object.prototype.hasOwnProperty.call(oaContext, "authorizationK3")) {
      input = -1;
    }

    const actionName = action === 1 ? "benchmark" : (action === 2 ? "claim" : "");
    const authAp = await admAuthorize(authorize, actionName, "autoprize", derived);
    const runAp = (auth) => admGate(() => evaluateAutoPrize(prepared.candidate, {
      authorizationK3: admMeet(auth.state, admMeet(auth.source, auth.artifact)),
      ...(auth.values.autoPrizeEpoch === undefined ? {} : { currentEpoch: auth.values.autoPrizeEpoch }),
      ...(derived.sourceHash === undefined ? {} : { expectedWitnessHash: derived.sourceHash }),
      ...(derived.artifactHash === undefined ? {} : { expectedSubjectHash: derived.artifactHash }),
    }));
    const runOa = (auth) => admGate(() => {
      let context = oaContext;
      if (admRecord(oaContext)) {
        context = {
          ...oaContext,
          authorizationK3: admMeet(auth.state, admMeet(auth.source, auth.artifact)),
        };
        if (auth.values.optArgusEpoch === undefined) delete context.currentEpoch;
        else context.currentEpoch = auth.values.optArgusEpoch;
      }
      return evaluateOptArgus(oa.candidate, context);
    });

    // The trusted OptArgus epoch comes only from the fresh authorization.
    if (admRecord(oaContext) && Object.prototype.hasOwnProperty.call(oaContext, "currentEpoch")) input = -1;

    let autoPrize = runAp(authAp);
    const authOa = await admAuthorize(authorize, actionName, "optargus", derived);
    let optArgus = runOa(authOa);
    const authFinal = await admAuthorize(authorize, actionName, "release", derived);

    // Recheck both gates synchronously after the last asynchronous authorization.
    const finalAp = runAp(authFinal);
    const finalOa = runOa(authFinal);
    const autoPrizeK3 = admMeet(admMeet(autoPrize.verdict, finalAp.verdict), admExplicitDenial(ap.candidate));
    const optArgusK3 = admMeet(admMeet(optArgus.verdict, finalOa.verdict), admMeet(admExplicitDenial(oa.candidate), admExplicitDenial(oa.context)));
    if (autoPrize.verdict === 1) autoPrize = finalAp;
    if (optArgus.verdict === 1) optArgus = finalOa;

    let authorization = 1;
    for (const auth of [authAp, authOa, authFinal]) {
      authorization = admMeet(authorization, auth.state);
      sourceBinding = admMeet(sourceBinding, auth.source);
      artifactBinding = admMeet(artifactBinding, auth.artifact);
    }
    authorization = admMeet(authorization, admEpochConsistency(authAp, authOa));
    authorization = admMeet(authorization, admEpochConsistency(authAp, authFinal));

    if (derived.artifact !== undefined) {
      artifactBinding = admMeet(artifactBinding, admCompare(derived.artifactHash, admSha(derived.artifact)));
    }

    try {
      ex = admLoadPolicy();
    } catch {
      return admBlocked(-1, "HOST_INTEGRITY");
    }
    const compiler = derived.artifact === undefined
      ? derived.compiler
      : admCall(ex, "caCompilerK3", [
          derived.pipelineK3, derived.targetK3, derived.stagesK3,
          derived.artifactK3, derived.importCount, derived.deterministicK3,
        ]);
    const checks = Object.freeze({
      compiler,
      autoPrize: autoPrizeK3,
      optArgus: optArgusK3,
      authorization,
      sourceBinding,
      artifactBinding,
      integrity: 1,
      input,
      action: admCall(ex, "caActionK3", [action]),
    });
    const verdict = admCall(ex, "caAdmissionK3", [
      compiler, autoPrizeK3, optArgusK3, authorization,
      sourceBinding, artifactBinding, 1, input, action,
    ]);
    const reasons = [];
    for (const k of Object.keys(checks)) {
      if (checks[k] !== 1) reasons.push(k + (checks[k] === 0 ? ":UNKNOWN" : ":DENY"));
    }
    if (derived.reason) reasons.push(derived.reason);

    const properties = derived.artifact === undefined
      ? Object.freeze(derived.sourceHash === undefined ? {} : { sourceHash: derived.sourceHash })
      : Object.freeze({
          sourceHash: derived.sourceHash,
          artifactHash: derived.artifactHash,
          girHash: derived.girHash,
          importCount: derived.importCount,
          artifactBytes: derived.artifact.length,
          flowCount: derived.flowCount,
          deterministicK3: derived.deterministicK3,
        });

    decision = Object.freeze({
      verdict,
      admitted: verdict === 1,
      action: actionName,
      checks,
      reasons: Object.freeze(reasons),
      properties,
      autoPrize,
      optArgus,
    });
    if (verdict === 1) {
      payload = Object.freeze({
        action: actionName,
        source,
        wasm: new Uint8Array(derived.artifact),
        properties,
        decision,
      });
    }
  } catch {
    return admBlocked(-1, "HOST_EXECUTION");
  } finally {
    admScrub(ex);
  }

  if (decision.verdict !== 1) {
    return Object.freeze({ ...decision, executed: false });
  }
  const result = await callback(payload);
  return Object.freeze({ ...decision, executed: true, result });
}

export async function runCompilerBenchmark(source, request, benchmark) {
  return admFixedAction(source, request, benchmark, "benchmark");
}

export async function releaseCompilerClaim(source, request, claim) {
  return admFixedAction(source, request, claim, "claim");
}

async function admFixedAction(source, request, callback, action) {
  let fixed;
  try {
    const top = admClosed(request, ["action", "autoPrize", "optArgus", "authorize"]);
    if (top.state === -1) return admBlocked(-1, "HOST_INVALID_INPUT");
    if (top.values.action !== undefined && top.values.action !== action) return admBlocked(-1, "HOST_INVALID_INPUT");
    fixed = { action };
    for (const k of ["autoPrize", "optArgus", "authorize"]) {
      if (Object.prototype.hasOwnProperty.call(top.values, k)) fixed[k] = top.values[k];
    }
  } catch {
    return admBlocked(-1, "HOST_INVALID_INPUT");
  }
  return runCompilerAdmission(source, fixed, callback);
}

// --- Zero-regex, Zero-Set/Map Host Hygiene Auditor ---

function stripJsLineComments(text) {
  const lines = text.split("\n");
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) {
      continue;
    }
    out.push(line);
  }
  return out.join("\n");
}

function countLiteralOccurrences(haystack, needle) {
  let count = 0;
  let pos = 0;
  while (pos < haystack.length) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1) break;
    count++;
    pos = idx + needle.length;
  }
  return count;
}

export function auditHostHygiene(hostDir) {
  const entries = fs.readdirSync(hostDir).filter((f) => f.endsWith(".mjs")).sort();
  let tsImportCount = 0;
  let regexCount = 0;
  let setMapCount = 0;
  const details = [];

  for (let i = 0; i < entries.length; i++) {
    const fname = entries[i];
    const raw = fs.readFileSync(path.join(hostDir, fname), "utf8");
    const code = stripJsLineComments(raw);
    const tsHits = countLiteralOccurrences(code, ["packages", "ts/"].join("-"));
    const rxHits = countLiteralOccurrences(code, ["new ", "RegExp("].join(""));
    const smHits =
      countLiteralOccurrences(code, ["new ", "Set("].join("")) +
      countLiteralOccurrences(code, ["new ", "Map("].join(""));
    tsImportCount += tsHits;
    regexCount += rxHits;
    setMapCount += smHits;
    if (tsHits > 0 || rxHits > 0 || smHits > 0) {
      details.push({ file: fname, tsHits, rxHits, smHits });
    }
  }

  const verdict = driverZeroTsImportGateK3(
    entries.length,
    tsImportCount,
    regexCount,
    setMapCount,
  );
  return Object.freeze({
    ok: verdict === 1,
    verdict,
    hostModuleCount: entries.length,
    tsImportCount,
    regexCount,
    setMapCount,
    wasmModuleCount: Object.keys(wasmModules).length,
    details: Object.freeze(details),
  });
}

export { pipelineWasm };
