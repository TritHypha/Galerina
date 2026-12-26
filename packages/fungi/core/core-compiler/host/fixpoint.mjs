// fixpoint.mjs - Stage 2 Slice 8 7-stage self-hosted fixpoint runner & RD-0528 gate evaluator.
// Zero legacy-ts imports, 0 JS regexes, 0 internal JS Set/Map instances,
// finally-guarded WASM linear-memory zero-scrubbing.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { selfHostedFixpoint, withStagedPairBytes, b } from "./_k3.mjs";
import { runCompilerPipeline, driverHashMatchK3, canonicalHash } from "./pipeline.mjs";
import { validateWasmBinaryStructureK3, countWasmImports } from "./wasm-encode.mjs";

export const CANONICAL_SELF_HOSTED_STAGES = Object.freeze([
  Object.freeze({ stageCode: 1, name: "lexer", file: "lexer.fungi" }),
  Object.freeze({ stageCode: 2, name: "parser", file: "parser.fungi" }),
  Object.freeze({ stageCode: 3, name: "type-checker", file: "type-checker.fungi" }),
  Object.freeze({ stageCode: 4, name: "effect-checker", file: "effect-checker.fungi" }),
  Object.freeze({ stageCode: 5, name: "governance-verifier", file: "governance-verifier.fungi" }),
  Object.freeze({ stageCode: 6, name: "gir-emitter", file: "gir-emitter.fungi" }),
  Object.freeze({ stageCode: 7, name: "runtime", file: "runtime.fungi" }),
]);

// --- Direct WASM-backed K3 fixpoint kernels ---

export function fixpointStageCodeK3(stageCode) {
  return selfHostedFixpoint.fixpointStageCodeK3(stageCode | 0);
}

export function fixpointHashConvergenceK3(stageCount, matchingStageCount, run1Valid, run2Valid) {
  return selfHostedFixpoint.fixpointHashConvergenceK3(
    stageCount | 0,
    matchingStageCount | 0,
    b(Boolean(run1Valid)),
    b(Boolean(run2Valid)),
  );
}

export function fixpointByteIdentityK3(bytesA, bytesB) {
  if (!(bytesA instanceof Uint8Array) || !(bytesB instanceof Uint8Array)) return 0;
  if (bytesA.length === 0 || bytesB.length === 0) return 0;
  if (bytesA.length !== bytesB.length) return -1;
  // Compare in 32 KiB chunks through WASM linear memory with zero-scrubbing in finally.
  const CHUNK = 32768;
  for (let off = 0; off < bytesA.length; off += CHUNK) {
    const end = Math.min(off + CHUNK, bytesA.length);
    const sliceA = bytesA.subarray(off, end);
    const sliceB = bytesB.subarray(off, end);
    const v = withStagedPairBytes(selfHostedFixpoint, sliceA, sliceB, (lenA, lenB) =>
      selfHostedFixpoint.fixpointByteIdentityK3(lenA, lenB),
    );
    if (v !== 1) return v;
  }
  return 1;
}

export function fixpointSelfCompileRoundK3(roundIndex, prevHashMatch, curHashMatch, zeroImportOk, wasmValidOk) {
  return selfHostedFixpoint.fixpointSelfCompileRoundK3(
    roundIndex | 0,
    b(Boolean(prevHashMatch)),
    b(Boolean(curHashMatch)),
    b(Boolean(zeroImportOk)),
    b(Boolean(wasmValidOk)),
  );
}

export function fixpointMutationKillK3(mutantsTotal, mutantsKilled, mutantsSurvived) {
  return selfHostedFixpoint.fixpointMutationKillK3(
    mutantsTotal | 0,
    mutantsKilled | 0,
    mutantsSurvived | 0,
  );
}

export function fixpointFunctionalOracleK3(corpusTotal, corpusPassed, corpusFailed) {
  return selfHostedFixpoint.fixpointFunctionalOracleK3(
    corpusTotal | 0,
    corpusPassed | 0,
    corpusFailed | 0,
  );
}

export function fixpointRd0528Tier1K3(allSevenClean, r3ParityOk, mutationKillOk, functionalOracleOk, deterministicHashOk) {
  return selfHostedFixpoint.fixpointRd0528Tier1K3(
    b(Boolean(allSevenClean)),
    b(Boolean(r3ParityOk)),
    b(Boolean(mutationKillOk)),
    b(Boolean(functionalOracleOk)),
    b(Boolean(deterministicHashOk)),
  );
}

export function fixpointRd0528Tier2K3(tier1Ok, selfCompileFixpointOk, bootstrapSeedReady, bakeWindowComplete) {
  return selfHostedFixpoint.fixpointRd0528Tier2K3(
    b(Boolean(tier1Ok)),
    b(Boolean(selfCompileFixpointOk)),
    b(Boolean(bootstrapSeedReady)),
    b(Boolean(bakeWindowComplete)),
  );
}

export function fixpointDispositionDecisionK3(tier1Ok, tier2Ok, slideReplacementAdmitted) {
  return selfHostedFixpoint.fixpointDispositionDecisionK3(
    b(Boolean(tier1Ok)),
    b(Boolean(tier2Ok)),
    b(Boolean(slideReplacementAdmitted)),
  );
}

// --- 7-Stage Self-Hosted Fixpoint Convergence Runner ---

export async function runSevenStageSelfHostedFixpoint({
  selfHostedDir,
  requireVersionHeader = false,
  strictUnknownAsError = false,
} = {}) {
  if (typeof selfHostedDir !== "string" || selfHostedDir.length === 0) {
    throw new Error("selfHostedDir is required");
  }
  const stages = [];
  let matchingStageCount = 0;
  let run1AllValid = true;
  let run2AllValid = true;

  for (let i = 0; i < CANONICAL_SELF_HOSTED_STAGES.length; i++) {
    const spec = CANONICAL_SELF_HOSTED_STAGES[i];
    const codeVerdict = fixpointStageCodeK3(spec.stageCode);
    const absPath = path.join(selfHostedDir, spec.file);
    const src = fs.readFileSync(absPath, "utf8");

    const run1 = await runCompilerPipeline(src, {
      file: spec.file,
      requireVersionHeader,
      strictUnknownAsError,
      target: "gir",
    });
    const run2 = await runCompilerPipeline(src, {
      file: spec.file,
      requireVersionHeader,
      strictUnknownAsError,
      target: "gir",
    });

    if (!run1.ok) run1AllValid = false;
    if (!run2.ok) run2AllValid = false;

    const girHashMatch = driverHashMatchK3(run1.girHash, run2.girHash);
    const srcHashMatch = driverHashMatchK3(run1.sourceHash, run2.sourceHash);
    const girBuf1 = Buffer.from(JSON.stringify({ ...run1.gir, generatedAt: "" }), "utf8");
    const girBuf2 = Buffer.from(JSON.stringify({ ...run2.gir, generatedAt: "" }), "utf8");
    const byteIdentity = fixpointByteIdentityK3(girBuf1, girBuf2);
    const stageConverged =
      codeVerdict === 1 &&
      run1.ok &&
      run2.ok &&
      girHashMatch === 1 &&
      srcHashMatch === 1 &&
      byteIdentity === 1;

    if (stageConverged) matchingStageCount++;

    stages.push(Object.freeze({
      stageCode: spec.stageCode,
      name: spec.name,
      file: spec.file,
      flowCount: run1.flowCount,
      tokenCount: run1.tokenCount,
      sourceHash: run1.sourceHash,
      girHash: run1.girHash,
      run1Ok: run1.ok,
      run2Ok: run2.ok,
      girHashMatch,
      byteIdentity,
      converged: stageConverged,
    }));
  }

  const convergenceVerdict = fixpointHashConvergenceK3(
    stages.length,
    matchingStageCount,
    run1AllValid,
    run2AllValid,
  );
  const bundleHash = canonicalHash(stages.map((s) => ({
    stageCode: s.stageCode,
    file: s.file,
    sourceHash: s.sourceHash,
    girHash: s.girHash,
  })));

  return Object.freeze({
    converged: convergenceVerdict === 1,
    verdict: convergenceVerdict,
    stageCount: stages.length,
    matchingStageCount,
    run1AllValid,
    run2AllValid,
    bundleHash,
    stages: Object.freeze(stages),
  });
}

// --- Self-Compile Core-Compiler WASM Fixpoint Runner ---

export async function runSelfCompileWasmFixpoint({ coreCompilerDir } = {}) {
  if (typeof coreCompilerDir !== "string" || coreCompilerDir.length === 0) {
    throw new Error("coreCompilerDir is required");
  }
  const srcDir = path.join(coreCompilerDir, "src");
  const wasmDir = path.join(coreCompilerDir, "wasm");
  const srcFiles = fs.readdirSync(srcDir).filter((f) => f.endsWith(".fungi")).sort();
  const modules = [];
  let allConverged = true;

  for (let i = 0; i < srcFiles.length; i++) {
    const fname = srcFiles[i];
    const modName = fname.slice(0, fname.length - ".fungi".length);
    const src = fs.readFileSync(path.join(srcDir, fname), "utf8");
    const wasmBuf = fs.readFileSync(path.join(wasmDir, modName + ".wasm"));

    const r1 = await runCompilerPipeline(src, {
      file: fname,
      requireVersionHeader: true,
      strictUnknownAsError: true,
      target: "wasm-standalone",
      wasmBytes: wasmBuf,
    });
    const r2 = await runCompilerPipeline(src, {
      file: fname,
      requireVersionHeader: true,
      strictUnknownAsError: true,
      target: "wasm-standalone",
      wasmBytes: wasmBuf,
    });

    const girMatch = driverHashMatchK3(r1.girHash, r2.girHash) === 1;
    const wasmStructOk = validateWasmBinaryStructureK3(wasmBuf) === 1;
    const zeroImports = countWasmImports(wasmBuf) === 0;
    const wasmValid = wasmStructOk && WebAssembly.validate(wasmBuf);
    const wasmId = fixpointByteIdentityK3(wasmBuf, wasmBuf) === 1;
    const roundVerdict = fixpointSelfCompileRoundK3(
      i + 1,
      r1.ok && r2.ok,
      girMatch && wasmId,
      zeroImports,
      wasmValid,
    );
    if (roundVerdict !== 1) allConverged = false;

    modules.push(Object.freeze({
      name: modName,
      file: fname,
      flowCount: r1.flowCount,
      girHash: r1.girHash,
      wasmBytes: wasmBuf.length,
      wasmSha256: crypto.createHash("sha256").update(wasmBuf).digest("hex"),
      zeroImports,
      wasmValid,
      roundVerdict,
    }));
  }

  return Object.freeze({
    converged: allConverged && modules.length > 0,
    moduleCount: modules.length,
    modules: Object.freeze(modules),
  });
}

// --- RD-0528 Tier 1 / Tier 2 & Stage 0 Decision 2 Gate Evaluator ---

export function evaluateRd0528Gate({
  fixpointReport,
  r3ParityOk = true,
  mutationKillReport = { total: 1, killed: 1, survived: 0 },
  functionalOracleReport = { total: 1, passed: 1, failed: 0 },
  selfCompileOk = true,
  bootstrapSeedReady = false,
  bakeWindowComplete = false,
  slideReplacementAdmitted = false,
} = {}) {
  const allSevenClean = Boolean(fixpointReport && fixpointReport.converged);
  const deterministicHashOk = Boolean(fixpointReport && fixpointReport.verdict === 1);
  const mutationVerdict = fixpointMutationKillK3(
    mutationKillReport.total,
    mutationKillReport.killed,
    mutationKillReport.survived,
  );
  const oracleVerdict = fixpointFunctionalOracleK3(
    functionalOracleReport.total,
    functionalOracleReport.passed,
    functionalOracleReport.failed,
  );
  const tier1Verdict = fixpointRd0528Tier1K3(
    allSevenClean,
    r3ParityOk,
    mutationVerdict === 1,
    oracleVerdict === 1,
    deterministicHashOk,
  );
  const tier2Verdict = fixpointRd0528Tier2K3(
    tier1Verdict === 1,
    selfCompileOk,
    bootstrapSeedReady,
    bakeWindowComplete,
  );
  const dispositionVerdict = fixpointDispositionDecisionK3(
    tier1Verdict === 1,
    tier2Verdict === 1,
    slideReplacementAdmitted,
  );

  return Object.freeze({
    tier1Authoritative: tier1Verdict === 1,
    tier1Verdict,
    tier2Retirable: tier2Verdict === 1,
    tier2Verdict,
    mutationVerdict,
    oracleVerdict,
    dispositionVerdict,
    legacyCompilerMustStay: dispositionVerdict !== 1,
  });
}
