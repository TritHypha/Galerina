import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";
import * as coreCompiler from "../host/index.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(HERE, "..");
const REPO_ROOT = path.resolve(PKG_ROOT, "../../../..");
const GOLDEN_DIR = path.join(REPO_ROOT, "docs", "examples", "golden");
const SRC_PATH = path.join(PKG_ROOT, "src", "compiler_termination_branch_policy.fungi");
const WASM_PATH = path.join(PKG_ROOT, "wasm", "compiler_termination_branch_policy.wasm");

async function compileFungiToWasmExports(srcText, name = "mutant.fungi") {
  const parsed = L.parseProgram(srcText.replaceAll("\r\n", "\n"), name, { requireVersionHeader: true });
  const badParse = (parsed.diagnostics ?? []).filter((d) => d.severity === "error");
  assert.equal(badParse.length, 0, "mutant parse failed: " + JSON.stringify(badParse));
  const tc = L.checkTypes(parsed.ast);
  const badTc = (tc.diagnostics ?? []).filter((d) => d.severity === "error");
  assert.equal(badTc.length, 0, "mutant typecheck failed: " + JSON.stringify(badTc));
  const fx = L.checkEffects(parsed.flows, parsed.ast, "production", true);
  const { gir } = L.emitGIR(parsed.ast, parsed.flows, fx);
  const watMod = L.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", parsed.ast, true);
  const wat = L.renderWAT(watMod);
  const asm = await L.assembleWAT(wat);
  assert.equal(asm.valid, true, "mutant assemble failed: " + (asm.error ?? "unknown"));
  const mod = new WebAssembly.Module(Buffer.from(asm.wasm));
  assert.equal(WebAssembly.Module.imports(mod).length, 0, "mutant WASM must remain zero-import");
  return new WebAssembly.Instance(mod).exports;
}

test("2a WASM pin verification: SHA-256 manifest pin passes for authentic WASM and fails closed on tampered bytes", () => {
  const okPin = coreCompiler.verifyTerminationWasmPin();
  assert.equal(okPin.ok, true);
  assert.equal(okPin.verdict, 1);
  assert.equal(okPin.importCount, 0);
  assert.equal(okPin.sha256.length, 64);

  const realBytes = fs.readFileSync(WASM_PATH);
  const tampered = Buffer.from(realBytes);
  tampered[tampered.length - 1] ^= 0xff;
  const badPin = coreCompiler.verifyTerminationWasmPin({ wasmBytes: tampered });
  assert.equal(badPin.ok, false);
  assert.equal(badPin.verdict, -1);
  assert.equal(badPin.reason, "wasm_sha256_mismatch");

  const proofOnTampered = coreCompiler.proveSourceTerminationAndBranchExits(
    "@version 1\npure flow ok() -> Int { return 1 }\n",
    { wasmBytes: tampered }
  );
  assert.equal(proofOnTampered.verdict, -1);
  assert.equal(proofOnTampered.admit, false);
  assert.equal(proofOnTampered.enforcementVerdict, -1);
  assert.equal(proofOnTampered.reason, "wasm_sha256_mismatch");
});

test("2a Domain 1: total branch-exit proofs (if, match, K3 check, forbidden constructs & linear-memory scrub)", () => {
  // Forbidden keyword classifier in WASM linear memory
  for (const bad of ["elseif", "elif", "try", "catch", "throw", "NULL", "null", "NaN"]) {
    assert.equal(coreCompiler.classifyForbiddenKeywordK3(bad), -1, bad + " must deny");
  }
  for (const good of ["if", "else", "match", "check", "return", "while", "Pair", "pairDigest"]) {
    assert.equal(coreCompiler.classifyForbiddenKeywordK3(good), 1, good + " must allow");
  }
  // Linear memory must be zero-scrubbed in finally
  const mem = new Uint8Array(coreCompiler.wasmModules.terminationBranchPolicy.memory.buffer).subarray(0, 256);
  assert.ok(mem.every((byte) => byte === 0), "terminationBranchPolicy linear memory must be zero-scrubbed");

  // forbiddenConstructGateK3
  assert.equal(coreCompiler.evaluateForbiddenConstructGateK3({}), 1);
  assert.equal(coreCompiler.evaluateForbiddenConstructGateK3({ hasElseIf: true }), -1);
  assert.equal(coreCompiler.evaluateForbiddenConstructGateK3({ hasExceptionSyntax: true }), -1);
  assert.equal(coreCompiler.evaluateForbiddenConstructGateK3({ hasNullOrNan: true }), -1);
  assert.equal(coreCompiler.evaluateForbiddenConstructGateK3({ hasCachedAuth: true }), -1);
  assert.equal(coreCompiler.evaluateForbiddenConstructGateK3({ hasElseIf: 2 }), 0);

  // branchIfExitK3
  assert.equal(coreCompiler.evaluateBranchIfExitK3({ thenExitsK3: 1, elseExitsK3: 1 }), 1);
  assert.equal(coreCompiler.evaluateBranchIfExitK3({ thenExitsK3: 1, elseExitsK3: 0 }), 0);
  assert.equal(coreCompiler.evaluateBranchIfExitK3({ thenExitsK3: 0, elseExitsK3: -1 }), -1);
  assert.equal(coreCompiler.evaluateBranchIfExitK3({ thenExitsK3: 1, elseExitsK3: -1 }), -1);
  assert.equal(coreCompiler.evaluateBranchIfExitK3({ thenExitsK3: 1, elseExitsK3: 1, hasForbiddenConstruct: true }), -1);

  // branchMatchExitK3
  assert.equal(coreCompiler.evaluateBranchMatchExitK3({ armCount: 3, allArmsExitK3: 1, hasTerminalWildcardReturnK3: 1 }), 1);
  assert.equal(coreCompiler.evaluateBranchMatchExitK3({ armCount: 0, allArmsExitK3: 1, hasTerminalWildcardReturnK3: 1 }), -1);
  assert.equal(coreCompiler.evaluateBranchMatchExitK3({ armCount: 2, allArmsExitK3: 1, hasTerminalWildcardReturnK3: -1 }), -1);
  assert.equal(coreCompiler.evaluateBranchMatchExitK3({ armCount: 2, allArmsExitK3: 0, hasTerminalWildcardReturnK3: 1 }), 0);
  assert.equal(coreCompiler.evaluateBranchMatchExitK3({ armCount: 2, allArmsExitK3: 0, hasTerminalWildcardReturnK3: -1 }), -1);

  // branchCheckK3ArmsK3
  assert.equal(coreCompiler.evaluateBranchCheckK3ArmsK3({ hasDenyArm: true, hasAmbigArm: true, hasIfArm: true, allArmsExitK3: 1 }), 1);
  assert.equal(coreCompiler.evaluateBranchCheckK3ArmsK3({ hasDenyArm: true, hasAmbigArm: false, hasIfArm: true, allArmsExitK3: 1 }), -1);
  assert.equal(coreCompiler.evaluateBranchCheckK3ArmsK3({ hasDenyArm: false, hasAmbigArm: true, hasIfArm: true, allArmsExitK3: 1 }), -1);
  assert.equal(coreCompiler.evaluateBranchCheckK3ArmsK3({ hasDenyArm: true, hasAmbigArm: true, hasIfArm: false, allArmsExitK3: 1 }), -1);
  assert.equal(coreCompiler.evaluateBranchCheckK3ArmsK3({ hasDenyArm: true, hasAmbigArm: true, hasIfArm: true, allArmsExitK3: 0 }), 0);
});

test("2a Domains 2-6: bounded loops, recursion, waits, retries, cleanup/recovery, strict lowering, and K3 composition", () => {
  // Domain 2: Loops
  assert.equal(coreCompiler.evaluateBoundedLoopK3({ hasPositiveBoundK3: 1, boundValue: 64, maxCap: 1024, variantDecreasesK3: 1, hasExhaustionExitK3: 1 }), 1);
  assert.equal(coreCompiler.evaluateBoundedLoopK3({ hasPositiveBoundK3: 1, boundValue: 0, maxCap: 1024, variantDecreasesK3: 1, hasExhaustionExitK3: 1 }), -1);
  assert.equal(coreCompiler.evaluateBoundedLoopK3({ hasPositiveBoundK3: 1, boundValue: 1025, maxCap: 1024, variantDecreasesK3: 1, hasExhaustionExitK3: 1 }), -1);
  assert.equal(coreCompiler.evaluateBoundedLoopK3({ hasPositiveBoundK3: -1, boundValue: 10, maxCap: 1024, variantDecreasesK3: 1, hasExhaustionExitK3: 1 }), -1);
  assert.equal(coreCompiler.evaluateBoundedLoopK3({ hasPositiveBoundK3: 0, boundValue: 0, maxCap: 1024, variantDecreasesK3: 1, hasExhaustionExitK3: 1 }), 0);
  assert.equal(coreCompiler.evaluateBoundedLoopK3({ hasPositiveBoundK3: 0, boundValue: 0, maxCap: 1024, variantDecreasesK3: -1, hasExhaustionExitK3: 1 }), -1);

  // Domain 3: Recursion
  assert.equal(coreCompiler.evaluateRecursionTerminationK3({ isAcyclicCallGraphK3: 1, hasUnknownCallTarget: false }), 1);
  assert.equal(coreCompiler.evaluateRecursionTerminationK3({ isAcyclicCallGraphK3: 1, hasUnknownCallTarget: true }), 0);
  assert.equal(coreCompiler.evaluateRecursionTerminationK3({ isAcyclicCallGraphK3: -1, hasStrictlyDecreasingMeasureK3: 1, hasBaseCaseExitK3: 1, hasUnknownCallTarget: false }), 1);
  assert.equal(coreCompiler.evaluateRecursionTerminationK3({ isAcyclicCallGraphK3: -1, hasStrictlyDecreasingMeasureK3: -1, hasBaseCaseExitK3: 1, hasUnknownCallTarget: false }), -1);
  assert.equal(coreCompiler.evaluateRecursionTerminationK3({ isAcyclicCallGraphK3: -1, hasStrictlyDecreasingMeasureK3: 1, hasBaseCaseExitK3: -1, hasUnknownCallTarget: false }), -1);
  assert.equal(coreCompiler.evaluateRecursionTerminationK3({ isAcyclicCallGraphK3: -1, hasStrictlyDecreasingMeasureK3: 0, hasBaseCaseExitK3: 1, hasUnknownCallTarget: false }), 0);
  assert.equal(coreCompiler.evaluateRecursionTerminationK3({ isAcyclicCallGraphK3: 0, hasStrictlyDecreasingMeasureK3: 1, hasBaseCaseExitK3: 1, hasUnknownCallTarget: false }), 0);

  // Domain 4: Waits & Retries
  assert.equal(coreCompiler.evaluateBoundedWaitK3({ hasDeadlineK3: 1, deadlineMs: 5000, maxDeadlineMs: 60000, hasTimeoutExitK3: 1 }), 1);
  assert.equal(coreCompiler.evaluateBoundedWaitK3({ hasDeadlineK3: -1, deadlineMs: 5000, maxDeadlineMs: 60000, hasTimeoutExitK3: 1 }), -1);
  assert.equal(coreCompiler.evaluateBoundedWaitK3({ hasDeadlineK3: 1, deadlineMs: 60001, maxDeadlineMs: 60000, hasTimeoutExitK3: 1 }), -1);
  assert.equal(coreCompiler.evaluateBoundedWaitK3({ hasDeadlineK3: 1, deadlineMs: 5000, maxDeadlineMs: 60000, hasTimeoutExitK3: -1 }), -1);
  assert.equal(coreCompiler.evaluateBoundedWaitK3({ hasDeadlineK3: 0, deadlineMs: 0, maxDeadlineMs: 60000, hasTimeoutExitK3: 1 }), 0);

  assert.equal(coreCompiler.evaluateBoundedRetryK3({ hasRetryBoundK3: 1, maxRetries: 3, maxRetriesCap: 10, backoffCeilingMs: 5000, maxBackoffMs: 30000, hasExhaustionExitK3: 1 }), 1);
  assert.equal(coreCompiler.evaluateBoundedRetryK3({ hasRetryBoundK3: -1, maxRetries: 3, maxRetriesCap: 10, backoffCeilingMs: 5000, maxBackoffMs: 30000, hasExhaustionExitK3: 1 }), -1);
  assert.equal(coreCompiler.evaluateBoundedRetryK3({ hasRetryBoundK3: 1, maxRetries: 11, maxRetriesCap: 10, backoffCeilingMs: 5000, maxBackoffMs: 30000, hasExhaustionExitK3: 1 }), -1);
  assert.equal(coreCompiler.evaluateBoundedRetryK3({ hasRetryBoundK3: 1, maxRetries: 3, maxRetriesCap: 10, backoffCeilingMs: 30001, maxBackoffMs: 30000, hasExhaustionExitK3: 1 }), -1);
  assert.equal(coreCompiler.evaluateBoundedRetryK3({ hasRetryBoundK3: 1, maxRetries: 3, maxRetriesCap: 10, backoffCeilingMs: 5000, maxBackoffMs: 30000, hasExhaustionExitK3: -1 }), -1);
  assert.equal(coreCompiler.evaluateBoundedRetryK3({ hasRetryBoundK3: 0, maxRetries: 0, maxRetriesCap: 10, backoffCeilingMs: 5000, maxBackoffMs: 30000, hasExhaustionExitK3: 1 }), 0);

  // Domain 5: Cleanup & Recovery
  assert.equal(coreCompiler.evaluateBoundedCleanupRecoveryK3({ isNonReentrantK3: 1, hasStepBoundK3: 1, cleanupSteps: 8, maxCleanupSteps: 64, hasScrubReleaseExitK3: 1 }), 1);
  assert.equal(coreCompiler.evaluateBoundedCleanupRecoveryK3({ isNonReentrantK3: -1, hasStepBoundK3: 1, cleanupSteps: 8, maxCleanupSteps: 64, hasScrubReleaseExitK3: 1 }), -1);
  assert.equal(coreCompiler.evaluateBoundedCleanupRecoveryK3({ isNonReentrantK3: 1, hasStepBoundK3: 1, cleanupSteps: 65, maxCleanupSteps: 64, hasScrubReleaseExitK3: 1 }), -1);
  assert.equal(coreCompiler.evaluateBoundedCleanupRecoveryK3({ isNonReentrantK3: 1, hasStepBoundK3: 1, cleanupSteps: 8, maxCleanupSteps: 64, hasScrubReleaseExitK3: -1 }), -1);
  assert.equal(coreCompiler.evaluateBoundedCleanupRecoveryK3({ isNonReentrantK3: 1, hasStepBoundK3: 0, cleanupSteps: 0, maxCleanupSteps: 64, hasScrubReleaseExitK3: 1 }), 0);

  // Domain 6: Strict Lowering & Composition + Fail-Closed Enforcement
  assert.equal(coreCompiler.evaluateStrictLoweringCoverageK3({ sourceParseOkK3: 1, girLoweringOkK3: 1, recordFieldOrderCanonicalK3: 1, singleTerminalOutcomeK3: 1, responsibleCallerBoundK3: 1 }), 1);
  assert.equal(coreCompiler.evaluateStrictLoweringCoverageK3({ sourceParseOkK3: 1, girLoweringOkK3: 0, recordFieldOrderCanonicalK3: 1, singleTerminalOutcomeK3: 1, responsibleCallerBoundK3: 1 }), 0);
  assert.equal(coreCompiler.evaluateStrictLoweringCoverageK3({ sourceParseOkK3: 1, girLoweringOkK3: 0, recordFieldOrderCanonicalK3: -1, singleTerminalOutcomeK3: 1, responsibleCallerBoundK3: 1 }), -1);

  assert.equal(coreCompiler.composeTerminationProofK3({ branchExitK3: 1, loopK3: 1, recursionK3: 1, waitRetryK3: 1, cleanupK3: 1, loweringK3: 1 }), 1);
  assert.equal(coreCompiler.composeTerminationProofK3({ branchExitK3: 1, loopK3: 0, recursionK3: 1, waitRetryK3: 1, cleanupK3: 1, loweringK3: 1 }), 0);
  assert.equal(coreCompiler.composeTerminationProofK3({ branchExitK3: 1, loopK3: 0, recursionK3: -1, waitRetryK3: 1, cleanupK3: 1, loweringK3: 1 }), -1);
  assert.equal(coreCompiler.enforceTerminationFailClosedK3(1), 1);
  assert.equal(coreCompiler.enforceTerminationFailClosedK3(0), -1);
  assert.equal(coreCompiler.enforceTerminationFailClosedK3(-1), -1);
  assert.equal(coreCompiler.enforceTerminationFailClosedK3(42), -1);
});

test("2a Live Golden 011, 001, 003, 004, 008 & 31-file core-compiler corpus verification", () => {
  // Golden 011: canonical record declaration, named out-of-order construction, declaration-ordered field access
  const g011 = coreCompiler.proveFileTerminationAndBranchExits(path.join(GOLDEN_DIR, "011-canonical-record.fungi"));
  assert.equal(g011.verdict, 1);
  assert.equal(g011.admit, true);
  assert.equal(g011.enforcementVerdict, 1);
  assert.equal(g011.domains.loweringK3, 1);
  assert.equal(g011.recordLowering.hasRecords, true);
  assert.equal(g011.recordLowering.recordCount, 1);
  assert.equal(g011.recordLowering.constructionsChecked, 1);
  assert.equal(g011.recordLowering.canonicalFieldOrderK3, 1);
  assert.deepEqual(g011.recordLowering.records[0].declaredOrder, ["left", "right"]);
  assert.deepEqual(g011.recordLowering.records[0].providedOrder, ["right", "left"]);
  assert.deepEqual(g011.recordLowering.records[0].canonicalLoweredOrder, ["left", "right"]);
  assert.equal(g011.girFlowCount, 1);

  // Goldens 001, 003, 004
  for (const name of ["001-bool-if.fungi", "003-result-match.fungi", "004-k3-check.fungi"]) {
    const r = coreCompiler.proveFileTerminationAndBranchExits(path.join(GOLDEN_DIR, name));
    assert.equal(r.verdict, 1, name + " must admit (+1)");
    assert.equal(r.enforcementVerdict, 1);
  }

  // Golden 008: unguarded limit parameter honestly preserves UNKNOWN (0) and fails closed (-1) at enforcement
  const g008Unbounded = coreCompiler.proveFileTerminationAndBranchExits(path.join(GOLDEN_DIR, "008-while-bool-guard.fungi"));
  assert.equal(g008Unbounded.domains.branchExitK3, 1);
  assert.equal(g008Unbounded.domains.loopK3, 0);
  assert.equal(g008Unbounded.verdict, 0);
  assert.equal(g008Unbounded.enforcementVerdict, -1);

  // Golden 008 with caller-declared static bound ceiling admits (+1)
  const g008Bounded = coreCompiler.proveFileTerminationAndBranchExits(path.join(GOLDEN_DIR, "008-while-bool-guard.fungi"), {
    loopBoundCeiling: 1000,
    responsibleCaller: "golden-008-runner",
  });
  assert.equal(g008Bounded.domains.loopK3, 1);
  assert.equal(g008Bounded.verdict, 1);
  assert.equal(g008Bounded.enforcementVerdict, 1);

  // Full 31-file core-compiler .fungi corpus
  const srcDir = path.join(PKG_ROOT, "src");
  const files = fs.readdirSync(srcDir).filter((x) => x.endsWith(".fungi")).sort();
  assert.equal(files.length, 31);
  let allowCount = 0;
  let unknownCount = 0;
  let denyCount = 0;
  for (const f of files) {
    const r = coreCompiler.proveFileTerminationAndBranchExits(path.join(srcDir, f), { maxLoopCap: 16777216 });
    assert.equal(r.domains.branchExitK3, 1, f + " branchExitK3");
    assert.equal(r.domains.recursionK3, 1, f + " recursionK3");
    assert.equal(r.domains.loweringK3, 1, f + " loweringK3");
    if (r.verdict === 1) allowCount += 1;
    else if (r.verdict === 0) unknownCount += 1;
    else denyCount += 1;
  }
  assert.equal(denyCount, 0, "0 denials across 31 core-compiler .fungi files under 16M cap");
  assert.ok(allowCount >= 18, "at least 18/31 core-compiler files must prove +1");
  assert.equal(allowCount + unknownCount, 31);

  // Self-proof: compiler_termination_branch_policy.fungi itself proves +1 across all 6 domains
  const selfProof = coreCompiler.proveFileTerminationAndBranchExits(SRC_PATH);
  assert.equal(selfProof.verdict, 1);
  assert.equal(selfProof.enforcementVerdict, 1);
});

test("2a Negative controls: unbounded loops, recursion cycles, missing branch exits, forbidden syntax, unbounded wait/retry, reentrant cleanup", () => {
  // 1. Unbounded while true loop
  const unboundedLoop = coreCompiler.proveSourceTerminationAndBranchExits(`@version 1
pure flow forever() -> Int {
  mut i: Int = 0
  while true {
    i = i + 1
  }
  return i
}
`);
  assert.equal(unboundedLoop.domains.loopK3, -1);
  assert.equal(unboundedLoop.verdict, -1);

  // 2. Non-decreasing loop (counting down while checking < 10)
  const regressLoop = coreCompiler.proveSourceTerminationAndBranchExits(`@version 1
pure flow regress() -> Int {
  mut i: Int = 0
  while i < 10 {
    i = i - 1
  }
  return i
}
`);
  assert.equal(regressLoop.domains.loopK3, -1);
  assert.equal(regressLoop.verdict, -1);

  // 3. Direct recursion cycle without decreasing measure
  const directCycle = coreCompiler.proveSourceTerminationAndBranchExits(`@version 1
pure flow spin(n: Int) -> Int {
  return spin(n)
}
`);
  assert.equal(directCycle.domains.recursionK3, -1);
  assert.equal(directCycle.verdict, -1);

  // 4. Mutual recursion cycle (ping -> pong -> ping) without decreasing measure
  const mutualCycle = coreCompiler.proveSourceTerminationAndBranchExits(`@version 1
pure flow ping(n: Int) -> Int {
  return pong(n)
}
pure flow pong(n: Int) -> Int {
  return ping(n)
}
`);
  assert.equal(mutualCycle.domains.recursionK3, -1);
  assert.equal(mutualCycle.verdict, -1);

  // 5. Well-founded decreasing direct recursion with base-case exit ADMITS (+1)
  const boundedRec = coreCompiler.proveSourceTerminationAndBranchExits(`@version 1
pure flow countdown(n: Int) -> Int {
  if n <= 0 { return 0 }
  return countdown(n - 1)
}
`);
  assert.equal(boundedRec.domains.recursionK3, 1);
  assert.equal(boundedRec.verdict, 1);

  // 6. Missing match terminal _ => return
  const missingWildcard = coreCompiler.proveSourceTerminationAndBranchExits(`@version 1
pure flow pick(x: Int) -> Int {
  match x {
    1 => return 10
    2 => return 20
  }
}
`);
  assert.equal(missingWildcard.domains.branchExitK3, -1);
  assert.equal(missingWildcard.verdict, -1);

  // 7. Missing if false-path exit (terminal if without else)
  const missingIfExit = coreCompiler.proveSourceTerminationAndBranchExits(`@version 1
pure flow partial(flag: Bool) -> Int {
  if flag { return 1 }
}
`);
  assert.equal(missingIfExit.domains.branchExitK3, -1);
  assert.equal(missingIfExit.verdict, -1);

  // 8. Forbidden else if
  const forbiddenElseIf = coreCompiler.proveSourceTerminationAndBranchExits(`@version 1
pure flow bad(x: Int) -> Int {
  if x == 1 { return 1 } else if x == 2 { return 2 } else { return 3 }
}
`);
  assert.equal(forbiddenElseIf.forbidden.hasElseIf, true);
  assert.equal(forbiddenElseIf.domains.branchExitK3, -1);
  assert.equal(forbiddenElseIf.verdict, -1);

  // 9. Unbounded wait, unbounded retry, reentrant cleanup via source proof descriptors
  const cleanSrc = "@version 1\npure flow ok() -> Int { return 1 }\n";
  assert.equal(
    coreCompiler.proveSourceTerminationAndBranchExits(cleanSrc, {
      waits: [{ hasDeadlineK3: -1, deadlineMs: 0, maxDeadlineMs: 1000, hasTimeoutExitK3: 1 }],
    }).verdict,
    -1
  );
  assert.equal(
    coreCompiler.proveSourceTerminationAndBranchExits(cleanSrc, {
      retries: [{ hasRetryBoundK3: -1, maxRetries: 0, maxRetriesCap: 5, backoffCeilingMs: 100, maxBackoffMs: 1000, hasExhaustionExitK3: 1 }],
    }).verdict,
    -1
  );
  assert.equal(
    coreCompiler.proveSourceTerminationAndBranchExits(cleanSrc, {
      cleanups: [{ isNonReentrantK3: -1, hasStepBoundK3: 1, cleanupSteps: 2, maxCleanupSteps: 16, hasScrubReleaseExitK3: 1 }],
    }).verdict,
    -1
  );
});

test("2a Live-compiled WASM fail-closed mutation suite: 12/12 guard-bypass mutants killed", async () => {
  const canonicalSrc = fs.readFileSync(SRC_PATH, "utf8").replaceAll("\r\n", "\n");
  const canonical = coreCompiler.wasmModules.terminationBranchPolicy;

  const mutants = [
    {
      id: "M1_k3And_drops_unknown",
      find: "  if a == 0 { return 0 }",
      replace: "  if a == 0 { return 1 }",
      probe: (w) => w.k3And(0, 1),
      expected: 0,
    },
    {
      id: "M2_enforce_allows_unknown",
      find: "  if verdict == 1 { return 1 }\n  return -1",
      replace: "  if verdict >= 0 { return 1 }\n  return -1",
      probe: (w) => w.k3EnforceFailClosed(0),
      expected: -1,
    },
    {
      id: "M3_forbidden_keyword_admits_throw",
      find: "  if eq5(base, len, 116, 104, 114, 111, 119) == 1 { return -1 }",
      replace: "  if eq5(base, len, 116, 104, 114, 111, 119) == 1 { return 1 }",
      probe: (w) => {
        const view = new Uint8Array(w.memory.buffer);
        const word = "throw";
        for (let i = 0; i < word.length; i += 1) {
          view[i * 2] = word.charCodeAt(i);
          view[i * 2 + 1] = 0;
        }
        try {
          return w.classifyForbiddenKeywordUtf16(0, word.length);
        } finally {
          view.fill(0, 0, word.length * 2);
        }
      },
      expected: -1,
    },
    {
      id: "M4_branchIf_ignores_forbidden",
      find: "  if hasForbiddenConstruct == 1 { return -1 }\n  let armVerdict: Int = k3And(thenExitsK3, elseExitsK3)",
      replace: "  if hasForbiddenConstruct == 99 { return -1 }\n  let armVerdict: Int = k3And(thenExitsK3, elseExitsK3)",
      probe: (w) => w.branchIfExitK3(1, 1, 1),
      expected: -1,
    },
    {
      id: "M5_branchMatch_allows_zero_arms",
      find: "  if armCount <= 0 { return -1 }",
      replace: "  if armCount < 0 { return -1 }",
      probe: (w) => w.branchMatchExitK3(0, 1, 1, 0),
      expected: -1,
    },
    {
      id: "M6_branchCheck_allows_missing_ambig",
      find: "  if hasAmbigArm == 0 { return -1 }",
      replace: "  if hasAmbigArm == 99 { return -1 }",
      probe: (w) => w.branchCheckK3ArmsK3(1, 0, 1, 1),
      expected: -1,
    },
    {
      id: "M7_boundedLoop_allows_over_maxCap",
      find: "    if boundValue > maxCap { return -1 }",
      replace: "    if boundValue > maxCap + 100 { return -1 }",
      probe: (w) => w.boundedLoopTerminationK3(1, 1050, 1024, 1, 1),
      expected: -1,
    },
    {
      id: "M8_recursion_ignores_unknown_target_when_acyclic",
      find: "  if isAcyclicCallGraphK3 == 1 {\n    if hasUnknownCallTarget == 1 { return 0 }",
      replace: "  if isAcyclicCallGraphK3 == 1 {\n    if hasUnknownCallTarget == 1 { return 1 }",
      probe: (w) => w.recursionTerminationK3(1, 0, 0, 1),
      expected: 0,
    },
    {
      id: "M9_boundedWait_allows_over_maxDeadline",
      find: "    if deadlineMs > maxDeadlineMs { return -1 }",
      replace: "    if deadlineMs > maxDeadlineMs + 1000 { return -1 }",
      probe: (w) => w.boundedWaitTerminationK3(1, 60500, 60000, 1),
      expected: -1,
    },
    {
      id: "M10_boundedRetry_allows_over_maxBackoff",
      find: "    if backoffCeilingMs > maxBackoffMs { return -1 }",
      replace: "    if backoffCeilingMs > maxBackoffMs + 1000 { return -1 }",
      probe: (w) => w.boundedRetryTerminationK3(1, 3, 10, 30500, 30000, 1),
      expected: -1,
    },
    {
      id: "M11_boundedCleanup_drops_reentrancy_unknown",
      find: "    return k3And(isNonReentrantK3, hasScrubReleaseExitK3)",
      replace: "    return k3And(1, hasScrubReleaseExitK3)",
      probe: (w) => w.boundedCleanupRecoveryK3(0, 1, 4, 32, 1),
      expected: 0,
    },
    {
      id: "M12_compose_drops_loweringK3",
      find: "  let d56: Int = k3And(cleanupK3, loweringK3)",
      replace: "  let d56: Int = k3And(cleanupK3, 1)",
      probe: (w) => w.composeTerminationProofK3(1, 1, 1, 1, 1, -1),
      expected: -1,
    },
  ];

  let killed = 0;
  for (const m of mutants) {
    assert.ok(canonicalSrc.includes(m.find), "Mutant target missing: " + m.id);
    assert.equal(m.probe(canonical), m.expected, "Canonical policy mismatch on " + m.id);
    const mutatedSrc = canonicalSrc.replace(m.find, m.replace);
    const mutExports = await compileFungiToWasmExports(mutatedSrc, m.id + ".fungi");
    const observed = m.probe(mutExports);
    assert.notEqual(observed, m.expected, "Mutant survived: " + m.id);
    killed += 1;
  }
  assert.equal(killed, 12);
});

// --- Slice 10: all logic-path classes ---
import os from "node:os";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const LP_CONTEXT = { responsibleCaller: "slice10-runner" };
const LP_HOST_PATH = path.join(PKG_ROOT, "host", "termination-branch-proof.mjs");

function lpFixture(kind, patch = {}) {
  const common = { kind, bound: 4, deadlineMs: 1000, responsibleCaller: "slice10-runner", terminalOutcomes: ["completed"] };
  const fields = {
    "straight-line": { operations: 2, resultsConsumed: true },
    "short-circuit": { operator: "and", operands: 3, skippedOperands: "not-evaluated" },
    "call": { callee: "callee", callDepth: 1, calleeBound: 4 },
    "loop": { initialMeasure: 2, noProgressExit: "stop" },
    "recursion": { mode: "direct", functions: ["f"], entry: "f", initialMeasure: 2, maxDepth: 4, measure: "decreasing" },
    "wait": { bound: 1, lostReplyExit: "timeout", lateCompletion: "ignore" },
    "retry": { backoffMs: [1, 2, 2], indeterminateExit: "stop" },
    "state-change": {
      states: ["start", "middle", "end"],
      initial: "start",
      transitions: [{ from: "start", to: "middle" }, { from: "middle", to: "end" }],
      terminalStates: ["end"],
    },
    "cleanup": { resources: ["a", "b"], failureExit: "cleanup_failed", terminalOutcomes: ["released"] },
    "recovery": { attempts: 3, shutdownPreemption: "preempt", terminalOutcomes: ["recovered"] },
  };
  return { ...common, ...fields[kind], ...patch };
}

function lpStep(info) {
  switch (info.kind) {
    case "loop": return info.measure - 1;
    case "recursion": return { next: info.function, measure: info.measure - 1 };
    case "state-change": return info.state === "start" ? "middle" : "end";
    default: return 1;
  }
}

function lpSingle(r, outcome, verdict) {
  assert.equal(r.outcome, outcome, JSON.stringify(r));
  assert.equal(r.verdict, verdict, JSON.stringify(r));
  assert.equal(r.enforcementVerdict, verdict === 1 ? 1 : -1);
  assert.deepEqual([...r.terminalOutcomes], [outcome]);
  assert.equal(Object.isFrozen(r), true);
}

async function lpIndependent(promise, ms = 2000) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new assert.AssertionError({ message: "independent test timeout" })), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

const lpTick = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));

test("Slice 10: all ten logic-path classes require a bound, responsible caller and exactly one terminal outcome", () => {
  const kinds = ["straight-line", "short-circuit", "call", "loop", "recursion", "wait", "retry", "state-change", "cleanup", "recovery"];
  assert.deepEqual([...coreCompiler.LOGIC_PATH_KINDS], kinds);
  for (const kind of kinds) {
    const good = coreCompiler.proveLogicPath(lpFixture(kind), LP_CONTEXT);
    assert.equal(good.verdict, 1, kind + ": " + JSON.stringify(good));
    assert.equal(good.admit, true);
    assert.equal(good.record.kind, kind);
    assert.equal(good.record.bound, lpFixture(kind).bound);
    assert.equal(good.record.responsibleCaller, "slice10-runner");
    assert.equal(good.record.terminalOutcome, lpFixture(kind).terminalOutcomes[0]);

    const check = (p, expected, label, context = LP_CONTEXT) => {
      const r = coreCompiler.proveLogicPath(p, context);
      assert.equal(r.verdict, expected, kind + " " + label + ": " + JSON.stringify(r));
      assert.equal(r.admit, expected === 1);
      assert.equal(r.enforcementVerdict, expected === 1 ? 1 : -1);
    };
    for (const field of ["bound", "responsibleCaller", "terminalOutcomes", "deadlineMs"]) {
      const p = lpFixture(kind);
      delete p[field];
      check(p, 0, "missing " + field);
    }
    const noContext = coreCompiler.proveLogicPath(lpFixture(kind));
    assert.equal(noContext.verdict, 0, kind + " missing context");
    assert.equal(noContext.enforcementVerdict, -1);
    check(lpFixture(kind, { responsibleCaller: "" }), -1, "empty caller");
    check(lpFixture(kind, { responsibleCaller: "another-caller" }), -1, "different caller");
    check(lpFixture(kind, { terminalOutcomes: [] }), -1, "zero terminal outcomes");
    check(lpFixture(kind, { terminalOutcomes: [lpFixture(kind).terminalOutcomes[0], "failed"] }), -1, "multiple terminal outcomes");
    check(lpFixture(kind, { terminalOutcomes: ["unrecognised"] }), -1, "unrecognised terminal outcome");
    for (const bound of [0, -1, 4097, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      check(lpFixture(kind, { bound }), -1, "invalid bound " + String(bound));
    }
    const denied = lpFixture(kind, { terminalOutcomes: [] });
    delete denied.bound;
    delete denied.responsibleCaller;
    check(denied, -1, "DENY dominates UNKNOWN");
  }
  const all = kinds.map((k) => lpFixture(k));
  assert.equal(coreCompiler.proveLogicPaths(all, LP_CONTEXT, true).verdict, 1);
  assert.equal(coreCompiler.proveLogicPaths(all.slice(1), LP_CONTEXT, true).verdict, 0);
  assert.equal(coreCompiler.proveLogicPaths([], LP_CONTEXT).verdict, 0);
  assert.equal(coreCompiler.proveLogicPaths([...all.slice(1), lpFixture("loop", { bound: 0 })], LP_CONTEXT, true).verdict, -1);
});

test("Slice 10: class-specific static violations are denied", () => {
  const cases = [
    ["straight-line", { operations: 5 }],
    ["straight-line", { resultsConsumed: false }],
    ["short-circuit", { operands: 5 }],
    ["short-circuit", { operands: 1 }],
    ["short-circuit", { operator: "xor" }],
    ["short-circuit", { skippedOperands: "evaluated" }],
    ["call", { callDepth: 5 }],
    ["call", { callee: "" }],
    ["call", { calleeBound: 0 }],
    ["loop", { initialMeasure: 5 }],
    ["loop", { initialMeasure: -1 }],
    ["loop", { noProgressExit: "continue" }],
    ["recursion", { initialMeasure: 3, maxDepth: 2 }],
    ["recursion", { measure: "increasing" }],
    ["recursion", { mode: "mutual" }],
    ["recursion", { functions: ["f", "g"] }],
    ["wait", { bound: 2 }],
    ["wait", { lostReplyExit: "continue" }],
    ["wait", { lateCompletion: "accept" }],
    ["wait", { deadlineMs: 60001 }],
    ["retry", { backoffMs: [2, 1, 2] }],
    ["retry", { backoffMs: [1, 2] }],
    ["retry", { backoffMs: [1, 2, 1000] }],
    ["retry", { indeterminateExit: "retry" }],
    ["retry", { bound: 33 }],
    ["state-change", { transitions: [{ from: "start", to: "middle" }, { from: "middle", to: "start" }] }],
    ["state-change", { bound: 1 }],
    ["state-change", { transitions: [{ from: "start", to: "middle" }] }],
    ["state-change", { transitions: [{ from: "start", to: "middle" }, { from: "middle", to: "end" }, { from: "end", to: "end" }] }],
    ["cleanup", { resources: ["a", "b", "c", "d", "e"] }],
    ["cleanup", { failureExit: "ignore" }],
    ["recovery", { attempts: 5 }],
    ["recovery", { shutdownPreemption: "ignore" }],
    ["loop", { cachedAuthorization: true }],
  ];
  for (const [kind, patch] of cases) {
    const r = coreCompiler.proveLogicPath(lpFixture(kind, patch), LP_CONTEXT);
    assert.equal(r.verdict, -1, kind + " " + JSON.stringify(patch) + ": " + JSON.stringify(r));
  }
  let reads = 0;
  const accessor = lpFixture("loop");
  Object.defineProperty(accessor, "bound", { enumerable: true, get() { reads += 1; return 4; } });
  assert.equal(coreCompiler.proveLogicPath(accessor, LP_CONTEXT).verdict, -1);
  assert.equal(reads, 0);
  assert.equal(coreCompiler.proveLogicPath(new Proxy(lpFixture("loop"), {}), LP_CONTEXT).verdict, -1);
});

test("Slice 10: strict source proof covers Golden 008, straight-line work, short circuits, calls and direct and mutual recursion", () => {
  const golden = fs.readFileSync(path.join(GOLDEN_DIR, "008-while-bool-guard.fungi"), "utf8");
  const options = { responsibleCaller: "golden-008-runner", loopBoundCeiling: 10, deadlineMs: 1000 };
  const good = coreCompiler.proveFileLogicPaths(path.join(GOLDEN_DIR, "008-while-bool-guard.fungi"), options);
  assert.equal(good.verdict, 1, JSON.stringify(good));
  const loop = good.paths.find((p) => p.record.kind === "loop");
  assert.equal(loop.record.bound, 10);
  assert.equal(loop.record.responsibleCaller, "golden-008-runner");
  assert.equal(loop.record.terminalOutcome, "completed");
  assert.equal(coreCompiler.proveSourceLogicPaths(golden, { responsibleCaller: "golden-008-runner", deadlineMs: 1000 }).verdict, 0);
  assert.equal(coreCompiler.proveSourceLogicPaths(golden, { loopBoundCeiling: 10, deadlineMs: 1000 }).verdict, 0);
  assert.equal(coreCompiler.proveSourceLogicPaths(golden, { ...options, loopBoundCeiling: 5000 }).verdict, -1);

  const source = "@version 1\npure flow leaf(a: Bool) -> Bool { return a }\npure flow main(a: Bool, b: Bool) -> Int {\n  if leaf(a) && b { return 1 }\n  return 0\n}\n";
  const r = coreCompiler.proveSourceLogicPaths(source, { ...options, additionalPaths: [lpFixture("wait", { responsibleCaller: "golden-008-runner" })] });
  assert.equal(r.verdict, 1, JSON.stringify(r));
  for (const kind of ["straight-line", "short-circuit", "call", "wait"]) {
    assert.ok(r.paths.some((p) => p.record.kind === kind), kind);
  }

  const direct = "@version 1\npure flow countdown(n: Int) -> Int {\n  if n <= 0 { return 0 }\n  return countdown(n - 1)\n}\n";
  assert.equal(coreCompiler.proveSourceLogicPaths(direct, options).verdict, 0);
  assert.equal(coreCompiler.proveSourceLogicPaths(direct, { ...options, recursionBound: 8 }).verdict, 1);
  const mutual = "@version 1\npure flow ping(n: Int) -> Int {\n  if n <= 0 { return 0 }\n  return pong(n - 1)\n}\npure flow pong(n: Int) -> Int {\n  if n <= 0 { return 0 }\n  return ping(n - 1)\n}\n";
  const mr = coreCompiler.proveSourceLogicPaths(mutual, { ...options, recursionBound: 8 });
  assert.equal(mr.verdict, 1, JSON.stringify(mr));
  assert.equal(mr.paths.filter((p) => p.record.kind === "recursion").length, 2);
  const infinite = "@version 1\npure flow spin(n: Int) -> Int { return spin(n) }\n";
  assert.equal(coreCompiler.proveSourceLogicPaths(infinite, { ...options, recursionBound: 8 }).verdict, -1);

  const pkg = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, "package.json"), "utf8"));
  assert.equal(pkg.exports["./termination-branch-proof"], "./host/termination-branch-proof.mjs");
  assert.equal(pkg.scripts["test:termination"], "node --test --test-concurrency=1 tests/termination-branch-proof.test.mjs");
});

test("Slice 10: runtime executes every logic-path class and enforces class-specific exits", async () => {
  const h = coreCompiler;
  const run = (kind, patch = {}, step = lpStep, extra = {}) =>
    lpIndependent(h.executeLogicPath(lpFixture(kind, patch), LP_CONTEXT, { step, ...extra }));

  for (const kind of h.LOGIC_PATH_KINDS) {
    const r = await run(kind);
    lpSingle(r, lpFixture(kind).terminalOutcomes[0], 1);
    assert.equal(r.responsibleCaller, "slice10-runner");
    assert.equal(r.bound, lpFixture(kind).bound);
  }

  let calls = 0;
  const shortAnd = await run("short-circuit", {}, () => { calls += 1; return -1; });
  lpSingle(shortAnd, "completed", 1);
  assert.equal(shortAnd.value, -1);
  assert.equal(calls, 1);
  calls = 0;
  const shortOr = await run("short-circuit", { operator: "or" }, () => { calls += 1; return 1; });
  assert.equal(shortOr.value, 1);
  assert.equal(calls, 1);
  const unknownShort = await run("short-circuit", {}, (i) => i.index === 0 ? 0 : 1);
  assert.equal(unknownShort.value, 0);
  assert.equal(unknownShort.steps, 3);

  const mutual = { mode: "mutual", functions: ["ping", "pong"], entry: "ping", initialMeasure: 3 };
  const seen = [];
  lpSingle(await run("recursion", mutual, (i) => {
    seen.push(i.function);
    return { next: i.function === "ping" ? "pong" : "ping", measure: i.measure - 1 };
  }), "completed", 1);
  assert.deepEqual(seen, ["ping", "pong", "ping"]);
  lpSingle(await run("recursion", {}, (i) => ({ next: "f", measure: i.measure })), "no_progress", -1);
  lpSingle(await run("recursion", mutual, (i) => ({ next: "unknown", measure: i.measure - 1 })), "failed", -1);

  calls = 0;
  lpSingle(await run("retry", {}, () => { calls += 1; return -1; }), "retry_exhausted", -1);
  assert.equal(calls, 4);
  calls = 0;
  lpSingle(await run("retry", {}, () => { calls += 1; return 0; }), "unknown", 0);
  assert.equal(calls, 1);

  lpSingle(await run("state-change", {}, () => "end"), "failed", -1);
  calls = 0;
  lpSingle(await run("recovery", {}, () => { calls += 1; return -1; }), "recovery_exhausted", -1);
  assert.equal(calls, 3);
  lpSingle(await run("call", {}, () => 0), "unknown", 0);
  lpSingle(await run("straight-line", {}, () => { throw new Error("callback failure"); }), "failed", -1);

  calls = 0;
  const refused = lpFixture("loop");
  delete refused.bound;
  lpSingle(await lpIndependent(h.executeLogicPath(refused, LP_CONTEXT, { step: () => { calls += 1; return 0; } })), "refused", 0);
  assert.equal(calls, 0);
});

// This function is serialized into a separate process so the parent can enforce an independent timeout.
async function lpProcessScenario(h, name) {
  const context = { responsibleCaller: "independent-runner" };
  const base = { bound: 4, deadlineMs: 40, responsibleCaller: "independent-runner", terminalOutcomes: ["completed"] };
  const emitted = [];
  let late = 0;
  let calls = 0;
  const cleaned = [];
  let p;
  let step;
  let cleanup = (i) => { cleaned.push(i.index); return 1; };
  const controller = new AbortController();

  if (name === "zero iterations") {
    p = { ...base, kind: "loop", initialMeasure: 0, noProgressExit: "stop" };
    step = () => { calls += 1; return 0; };
  } else if (name === "no progress") {
    p = { ...base, kind: "loop", initialMeasure: 3, noProgressExit: "stop" };
    step = (i) => { calls += 1; return i.measure; };
  } else if (name === "lost replies") {
    p = { ...base, bound: 1, kind: "wait", lostReplyExit: "timeout", lateCompletion: "ignore" };
    step = () => { calls += 1; return new Promise(() => {}); };
  } else if (name === "late completion") {
    p = { ...base, bound: 1, kind: "wait", lostReplyExit: "timeout", lateCompletion: "ignore" };
    step = () => { calls += 1; return new Promise((resolve) => setTimeout(() => resolve(1), 120)); };
  } else if (name === "shutdown") {
    p = { ...base, deadlineMs: 1000, kind: "recovery", attempts: 3, shutdownPreemption: "preempt", terminalOutcomes: ["recovered"], cleanupSteps: 2 };
    step = () => {
      calls += 1;
      setTimeout(() => controller.abort(), 5);
      return new Promise(() => {});
    };
  } else if (name === "cleanup failure") {
    p = { ...base, deadlineMs: 1000, kind: "straight-line", operations: 1, resultsConsumed: true, cleanupSteps: 2 };
    step = () => { calls += 1; return 1; };
    cleanup = (i) => { cleaned.push(i.index); return i.index === 1 ? -1 : 1; };
  } else {
    throw new Error("unknown scenario");
  }

  const result = await h.executeLogicPath(p, context, {
    step,
    cleanup,
    signal: controller.signal,
    onTerminal: (r) => emitted.push(r.outcome),
    onLateCompletion: () => { late += 1; },
  });
  if (name === "late completion") await new Promise((resolve) => setTimeout(resolve, 180));
  return { result, emitted, late, calls, cleaned };
}

for (const [name, outcome, verdict] of [
  ["zero iterations", "zero_iterations", 1],
  ["no progress", "no_progress", -1],
  ["lost replies", "timeout", -1],
  ["late completion", "timeout", -1],
  ["shutdown", "shutdown", -1],
  ["cleanup failure", "cleanup_failed", -1],
]) {
  test("Slice 10 independent timeout: " + name, { timeout: 15000 }, () => {
    const code = "import * as h from " + JSON.stringify(pathToFileURL(LP_HOST_PATH).href) + ";\n" +
      "const scenario = " + lpProcessScenario.toString() + ";\n" +
      "console.log(JSON.stringify(await scenario(h, " + JSON.stringify(name) + ")));\n";
    const child = spawnSync(process.execPath, ["--input-type=module", "-e", code], {
      encoding: "utf8",
      timeout: 10000,
      killSignal: "SIGKILL",
      windowsHide: true,
    });
    assert.equal(child.error, undefined, String(child.error));
    assert.equal(child.signal, null);
    assert.equal(child.status, 0, child.stderr);
    const observed = JSON.parse(child.stdout.trim());
    lpSingle(Object.freeze(observed.result), outcome, verdict);
    assert.deepEqual(observed.emitted, [outcome]);
    assert.equal(observed.result.responsibleCaller, "independent-runner");
    if (name === "zero iterations") assert.equal(observed.calls, 0);
    if (name === "no progress" || name === "lost replies" || name === "late completion" || name === "shutdown") {
      assert.equal(observed.calls, 1);
    }
    if (name === "late completion") assert.equal(observed.late, 1);
    if (name === "shutdown") {
      assert.deepEqual(observed.cleaned, [1, 0]);
      assert.equal(observed.result.cleanup, "released");
    }
    if (name === "cleanup failure") {
      assert.deepEqual(observed.cleaned, [1, 0]);
      assert.equal(observed.result.cleanup, "failed");
      assert.equal(observed.result.primaryOutcome, "completed");
    }
  });
}

const LP_POLICY_MUTANTS = [
  ["unknown-evidence", "lpEvidenceK3", "if v == 0 { return 0 }", "if v == 0 { return 1 }", (w) => w.lpEvidenceK3(0), 0],
  ["deny-dominance", "lpAndK3", "if x == -1 { return -1 }", "if x == -1 { return 0 }", (w) => w.lpAndK3(-1, 0), -1],
  ["wait-cap", "lpCap", "6 => return 1", "6 => return 2", (w) => w.lpBoundK3(6, 2), -1],
  ["zero-bound", "lpBoundK3", "if bound <= 0 { return -1 }", "if bound < 0 { return -1 }", (w) => w.lpBoundK3(1, 0), -1],
  ["bound-cap", "lpBoundK3", "if bound > cap { return -1 }", "if bound > cap + 1 { return -1 }", (w) => w.lpBoundK3(1, 4097), -1],
  ["deadline-cap", "lpDeadlineK3", "if deadline > 60000 { return -1 }", "if deadline > 60001 { return -1 }", (w) => w.lpDeadlineK3(60001), -1],
  ["multiple-terminals", "lpTerminalK3", "_ => return -1", "2 => return 1\n    _ => return -1", (w) => w.lpTerminalK3(2), -1],
  ["work-exceeds-bound", "lpUsageK3", "if used > bound { return -1 }", "if used > bound + 1 { return -1 }", (w) => w.lpUsageK3(2, 3), -1],
  ["straight-line", "lpStraightK3", "lpAndK3(lpUsageK3(bound, operations), consumedK3)", "lpUsageK3(bound, operations)", (w) => w.lpStraightK3(2, 1, -1), -1],
  ["short-circuit", "lpShortCircuitK3", "if operator > 2 { return -1 }", "if operator > 3 { return -1 }", (w) => w.lpShortCircuitK3(2, 2, 3, 1), -1],
  ["call", "lpCallK3", "if calleeBound <= 0 { return -1 }", "if calleeBound < 0 { return -1 }", (w) => w.lpCallK3(2, 1, 0, 1), -1],
  ["loop", "lpLoopK3", "lpAndK3(lpUsageK3(bound, initialMeasure), stopK3)", "lpUsageK3(bound, initialMeasure)", (w) => w.lpLoopK3(2, 1, 0), 0],
  ["recursion-depth", "lpRecursionK3", "if initialMeasure > maxDepth { return -1 }", "if initialMeasure > maxDepth + 1 { return -1 }", (w) => w.lpRecursionK3(4, 3, 2, 1, 1, 1), -1],
  ["mutual-recursion", "lpRecursionK3", "if functionCount < 2 { return -1 }", "if functionCount < 1 { return -1 }", (w) => w.lpRecursionK3(4, 2, 2, 1, 2, 1), -1],
  ["wait-late", "lpWaitK3", "lpAndK3(lostReplyExitK3, lateIgnoredK3)", "lpEvidenceK3(lostReplyExitK3)", (w) => w.lpWaitK3(1, -1), -1],
  ["retry-count", "lpRetryK3", "if backoffCount != bound - 1 { return -1 }", "if backoffCount < 0 { return -1 }", (w) => w.lpRetryK3(3, 1, 1), -1],
  ["retry-backoff", "lpBackoffK3", "if current < previous { return -1 }", "if current < 0 { return -1 }", (w) => w.lpBackoffK3(3, 2, 5, 10), -1],
  ["retry-deadline", "lpBackoffK3", "if elapsed >= deadline { return -1 }", "if elapsed > deadline { return -1 }", (w) => w.lpBackoffK3(1, 2, 10, 10), -1],
  ["state-cycle", "lpStateK3", "lpAndK3(acyclicK3, terminalK3)", "lpEvidenceK3(terminalK3)", (w) => w.lpStateK3(2, 1, -1, 1), -1],
  ["cleanup", "lpCleanupK3", "lpAndK3(lpUsageK3(bound, resources), failureExitK3)", "lpUsageK3(bound, resources)", (w) => w.lpCleanupK3(2, 1, -1), -1],
  ["recovery", "lpRecoveryK3", "lpAndK3(lpUsageK3(bound, attempts), preemptK3)", "lpUsageK3(bound, attempts)", (w) => w.lpRecoveryK3(2, 1, 0), 0],
  ["admit-caller", "lpAdmitK3", "lpAndK3(deadlineK3, callerK3)", "lpAndK3(deadlineK3, 1)", (w) => w.lpAdmitK3(1, 1, 1, 0, 1, 1, 1), 0],
  ["admit-terminal", "lpAdmitK3", "lpAndK3(terminalK3, specificK3)", "lpAndK3(1, specificK3)", (w) => w.lpAdmitK3(1, 1, 1, 1, -1, 1, 1), -1],
  ["admit-bound", "lpAdmitK3", "lpAndK3(inputK3, boundK3)", "lpAndK3(inputK3, 1)", (w) => w.lpAdmitK3(1, 0, 1, 1, 1, 1, 1), 0],
  ["admit-cleanup", "lpAdmitK3", "lpAndK3(c, cleanupK3)", "lpAndK3(c, 1)", (w) => w.lpAdmitK3(1, 1, 1, 1, 1, 1, -1), -1],
  ["progress", "lpProgressK3", "if after >= before { return -1 }", "if after > before { return -1 }", (w) => w.lpProgressK3(2, 2), -1],
  ["runtime-bound", "lpRuntimeK3", "if used >= bound { return -1 }", "if used > bound { return -1 }", (w) => w.lpRuntimeK3(2, 2, 1, 0), -1],
  ["runtime-shutdown", "lpRuntimeK3", "if shutdown == 1 { return -1 }\n  if shutdown != 0 { return -1 }", "if shutdown == 2 { return -1 }", (w) => w.lpRuntimeK3(0, 2, 1, 1), -1],
  ["time", "lpTimeK3", "if elapsed >= deadline { return -1 }", "if elapsed > deadline { return -1 }", (w) => w.lpTimeK3(10, 10), -1],
  ["duplicate-completion", "lpAcceptK3", "if settled != 0 { return -1 }", "if settled > 1 { return -1 }", (w) => w.lpAcceptK3(1, 0, 10), -1],
  ["short-circuit-stop", "lpShortStopK3", "if value == -1 { return 1 }", "if value == -1 { return -1 }", (w) => w.lpShortStopK3(1, -1), 1],
  ["retry-indeterminate", "lpRetryAgainK3", "if result == -1 { return 1 }", "if result != 1 { return 1 }", (w) => w.lpRetryAgainK3(0), -1],
  ["final-cleanup", "lpFinalK3", "return lpAndK3(primary, cleanupK3)", "return lpEvidenceK3(primary)", (w) => w.lpFinalK3(1, -1), -1],
];

test("Slice 10: targeted .fungi policy mutants recompiled to WASM are all killed", async (t) => {
  const canonicalSrc = fs.readFileSync(SRC_PATH, "utf8");
  const canonical = new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(WASM_PATH))).exports;
  let killed = 0;
  const failures = [];
  for (const [id, name, find, edit, probe, expected] of LP_POLICY_MUTANTS) {
    try {
      const start = canonicalSrc.indexOf("pure flow " + name + "(");
      assert.ok(start >= 0, id);
      const next = canonicalSrc.indexOf("\npure flow ", start + 1);
      const end = next < 0 ? canonicalSrc.length : next;
      const body = canonicalSrc.slice(start, end);
      assert.equal(body.split(find).length - 1, 1, id + " mutation anchor");
      assert.equal(probe(canonical), expected, id + " canonical");
      const mutated = canonicalSrc.slice(0, start) + body.replace(find, () => edit) + canonicalSrc.slice(end);
      const w = await compileFungiToWasmExports(mutated, id + ".fungi");
      assert.notEqual(probe(w), expected, id + " survived");
      killed += 1;
    } catch (err) {
      failures.push(id + ": " + String(err && err.message).slice(0, 300));
    }
  }
  assert.deepEqual(failures, []);
  assert.equal(killed, LP_POLICY_MUTANTS.length);
  t.diagnostic("Slice 10 policy mutants killed: " + killed + "/" + LP_POLICY_MUTANTS.length);
});

let lpCopySerial = 0;
async function lpWithCopy(fn, transform = (s) => s) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-logic-paths-"));
  try {
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(dir, sub));
    for (const rel of [
      "src/compiler_termination_branch_policy.fungi",
      "wasm/compiler_termination_branch_policy.wat",
      "wasm/compiler_termination_branch_policy.wasm",
      "wasm/build-manifest.json",
    ]) fs.copyFileSync(path.join(PKG_ROOT, rel), path.join(dir, rel));
    let source = transform(fs.readFileSync(LP_HOST_PATH, "utf8"));
    const canonicalCopy = source === fs.readFileSync(LP_HOST_PATH, "utf8");
    for (const dep of ["_k3.mjs", "lexer.mjs", "parser.mjs", "gir.mjs"]) {
      const anchor = 'from "./' + dep + '"';
      assert.equal(source.split(anchor).length - 1, 1);
      source = source.replace(anchor, () => "from " + JSON.stringify(pathToFileURL(path.join(PKG_ROOT, "host", dep)).href));
    }
    const file = path.join(dir, "host", "termination-branch-proof.mjs");
    fs.writeFileSync(file, source, "utf8");
    lpCopySerial += 1;
    const h = await import(pathToFileURL(file).href + "?v=" + lpCopySerial);
    // Track timers so a deliberately broken mutant cannot keep the test process alive.
    const originalSetTimeout = globalThis.setTimeout;
    const originalClearTimeout = globalThis.clearTimeout;
    const activeTimers = new Set();
    globalThis.setTimeout = function (callback, delay, ...args) {
      const timer = originalSetTimeout((...values) => {
        activeTimers.delete(timer);
        callback(...values);
      }, delay, ...args);
      activeTimers.add(timer);
      return timer;
    };
    globalThis.clearTimeout = function (timer) {
      activeTimers.delete(timer);
      return originalClearTimeout(timer);
    };
    try {
      const result = await fn(h, dir);
      if (canonicalCopy) {
        assert.equal(activeTimers.size, 0, "canonical host left active timers");
      }
      return result;
    } finally {
      globalThis.setTimeout = originalSetTimeout;
      globalThis.clearTimeout = originalClearTimeout;
      for (const timer of activeTimers) originalClearTimeout(timer);
      activeTimers.clear();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function lpIntegrityOracle(h, dir) {
  const p = lpFixture("loop");
  assert.equal(h.proveLogicPath(p, LP_CONTEXT).verdict, 1);
  for (const rel of [
    "src/compiler_termination_branch_policy.fungi",
    "wasm/compiler_termination_branch_policy.wat",
    "wasm/compiler_termination_branch_policy.wasm",
  ]) {
    const file = path.join(dir, rel);
    const original = fs.readFileSync(file);
    const changed = Buffer.from(original);
    changed[changed.length - 1] ^= 1;
    try {
      fs.writeFileSync(file, changed);
      assert.equal(h.proveLogicPath(p, LP_CONTEXT).verdict, -1, rel);
      let calls = 0;
      const r = await lpIndependent(h.executeLogicPath(p, LP_CONTEXT, { step: (i) => { calls += 1; return i.measure - 1; } }));
      assert.equal(r.outcome, "refused", rel);
      assert.equal(calls, 0);
    } finally {
      fs.writeFileSync(file, original);
    }
  }
  const manifestFile = path.join(dir, "wasm", "build-manifest.json");
  const original = fs.readFileSync(manifestFile);
  try {
    const manifest = JSON.parse(original.toString("utf8"));
    manifest.artifacts["wasm/compiler_termination_branch_policy.wasm"].sha256 = "0".repeat(64);
    fs.writeFileSync(manifestFile, JSON.stringify(manifest));
    assert.equal(h.proveLogicPath(p, LP_CONTEXT).verdict, -1, "manifest");
  } finally {
    fs.writeFileSync(manifestFile, original);
  }
  assert.equal(h.proveLogicPath(p, LP_CONTEXT).verdict, 1);
}

async function lpHostOracle(h) {
  const run = (p, hooks = {}) => lpIndependent(h.executeLogicPath(p, LP_CONTEXT, { step: lpStep, ...hooks }), 700);

  assert.equal(h.proveLogicPath(lpFixture("loop", { responsibleCaller: "other" }), LP_CONTEXT).verdict, -1);
  assert.equal(h.proveLogicPath(lpFixture("loop", { extra: 1 }), LP_CONTEXT).verdict, -1);
  assert.equal(h.proveLogicPath(lpFixture("loop", { bound: 1.5 }), LP_CONTEXT).verdict, -1);

  let getterReads = 0;
  const accessor = lpFixture("loop");
  Object.defineProperty(accessor, "initialMeasure", { enumerable: true, get() { getterReads += 1; return 2; } });
  assert.equal(h.proveLogicPath(accessor, LP_CONTEXT).verdict, -1);
  assert.equal(getterReads, 0);

  const missing = lpFixture("loop");
  delete missing.bound;
  assert.equal(h.proveLogicPath(missing, LP_CONTEXT).verdict, 0);
  let refusedCalls = 0;
  const refused = await run(missing, { step: () => { refusedCalls += 1; return 0; } });
  lpSingle(refused, "refused", 0);
  assert.equal(refusedCalls, 0);

  assert.equal(h.proveLogicPaths([lpFixture("loop")], LP_CONTEXT, true).verdict, 0);
  assert.equal(h.proveLogicPath(lpFixture("state-change", {
    transitions: [{ from: "start", to: "middle" }, { from: "middle", to: "start" }, { from: "middle", to: "end" }],
  }), LP_CONTEXT).verdict, -1);

  let shortCalls = 0;
  const short = await run(lpFixture("short-circuit"), { step: () => { shortCalls += 1; return -1; } });
  assert.equal(shortCalls, 1);
  assert.equal(short.value, -1);

  let loopCalls = 0;
  lpSingle(await run(lpFixture("loop", { deadlineMs: 100 }), {
    step: (i) => { loopCalls += 1; return loopCalls === 1 ? i.measure : 0; },
  }), "no_progress", -1);
  assert.equal(loopCalls, 1);

  let recCalls = 0;
  lpSingle(await run(lpFixture("recursion", { deadlineMs: 100 }), {
    step: (i) => { recCalls += 1; return { next: "f", measure: recCalls === 1 ? i.measure : 0 }; },
  }), "no_progress", -1);
  assert.equal(recCalls, 1);

  lpSingle(await run(lpFixture("state-change"), { step: () => "end" }), "failed", -1);

  let retries = 0;
  lpSingle(await run(lpFixture("retry"), { step: () => { retries += 1; return retries === 1 ? 0 : 1; } }), "unknown", 0);
  assert.equal(retries, 1);

  lpSingle(await run(lpFixture("wait", { deadlineMs: 20 }), { step: () => new Promise(() => {}) }), "timeout", -1);

  let lateCalls = 0;
  let lateNotifications = 0;
  const late = await run(lpFixture("wait", { deadlineMs: 20 }), {
    step: () => {
      lateCalls += 1;
      const until = performance.now() + 35;
      while (performance.now() < until) { /* Return synchronously after the deadline. */ }
      // If the late value were consumed, this invalid result would produce "failed".
      return "invalid-late-result";
    },
    onLateCompletion: () => { lateNotifications += 1; },
  });
  lpSingle(late, "timeout", -1);
  assert.equal(lateCalls, 1);
  assert.equal(lateNotifications, 1);

  const controller = new AbortController();
  let shutdownCalls = 0;
  const shutdown = await run(lpFixture("recovery", { deadlineMs: 150 }), {
    signal: controller.signal,
    step: () => {
      shutdownCalls += 1;
      setTimeout(() => controller.abort(), 5);
      return new Promise(() => {});
    },
  });
  lpSingle(shutdown, "shutdown", -1);
  assert.equal(shutdownCalls, 1);

  const cleaned = [];
  const cleanup = await run(lpFixture("straight-line", { cleanupSteps: 2 }), {
    cleanup: (i) => { cleaned.push(i.index); return i.index === 1 ? -1 : 1; },
  });
  lpSingle(cleanup, "cleanup_failed", -1);
  assert.deepEqual(cleaned, [1, 0]);

  lpSingle(await run(lpFixture("cleanup", { deadlineMs: 20 }), { step: () => new Promise(() => {}) }), "cleanup_failed", -1);

  const golden = fs.readFileSync(path.join(GOLDEN_DIR, "008-while-bool-guard.fungi"), "utf8");
  assert.equal(h.proveSourceLogicPaths(golden, { loopBoundCeiling: 10, deadlineMs: 1000 }).verdict, 0);
  assert.equal(h.proveSourceLogicPaths(golden, { responsibleCaller: "slice10-runner", deadlineMs: 1000 }).verdict, 0);
  // The legacy analyzer accepts 5000, but the strict logic-path loop cap is 4096.
  const overCap = h.proveSourceLogicPaths(golden, { responsibleCaller: "slice10-runner", loopBoundCeiling: 5000, deadlineMs: 1000 });
  assert.equal(overCap.verdict, -1);
  assert.equal(overCap.admit, false);
  assert.equal(overCap.paths.find((p) => p.record.kind === "loop").verdict, -1);
}

const LP_HOST_MUTANTS = [
  ["hash", "if (sha256Hex(bytes) !== pin.sha256) return undefined; // lp-hash", "// hash bypass", "integrity"],
  ["manifest", "// lp-manifest", "", "integrity", "if (!entry || entry.bytes !== pin.bytes || entry.sha256 !== pin.sha256) return undefined; // lp-manifest"],
  ["proof-integrity", 'if (ex === undefined) return lpProof(-1, "wasm_integrity"); // lp-proof-integrity', 'if (ex === undefined) return lpProof(1, "wasm_integrity");', "integrity"],
  ["runtime-integrity", 'if (ex === undefined) return lpRuntimeResult(undefined, -1, "refused", 0); // lp-runtime-integrity', 'if (ex === undefined) return lpRuntimeResult(undefined, 1, "completed", 0);', "integrity"],
  ["caller-binding", "callerK3 = -1; // lp-caller-binding", "callerK3 = 1;"],
  ["extra-fields", 'if (!allowed.includes(k)) inputK3 = note(-1, "unexpected_field");', ""],
  ["missing-bound", "  let boundK3 = 0;", "  let boundK3 = 1;"],
  ["runtime-admission", "if (proof.verdict !== 1) { // lp-runtime-admission", "if (proof.verdict === -1) {"],
  ["accessors", 'if (!d || !("value" in d) || !d.enumerable) throw new Error("invalid property");', 'if (!d || !d.enumerable) throw new Error("invalid property");\n        if (!("value" in d)) { out[k] = visit(v[k], depth + 1); continue; }'],
  ["coverage", "if (!seen.includes(k)) verdict = lpCall(ex, \"lpAndK3\", [verdict, 0]);", ""],
  ["state-cycle", "acyclic: queue.length === states.length ? 1 : -1", "acyclic: 1"],
  ["short-circuit", "if (decided === 1) break; // lp-short-circuit", ""],
  ["loop-progress", 'if (lpCall(ex, "lpProgressK3", [measure, next]) !== 1) halt("no_progress"); // lp-loop-progress', ""],
  ["recursion-progress", 'if (lpCall(ex, "lpProgressK3", [measure, next.measure]) !== 1) halt("no_progress"); // lp-recursion-progress', ""],
  ["state-transition", 'if (!declared) halt("failed"); // lp-state-transition', ""],
  ["retry-indeterminate", 'if (lpCall(ex, "lpRetryAgainK3", [v]) !== 1) { // lp-retry-indeterminate', "if (false) {"],
  ["lost-reply-timer", 'if (expired()) close({ status: "timeout" });\n        else arm();', "arm();"],
  ["late-completion", 'if (lpCall(ex, "lpAcceptK3", [closed ? 1 : 0, clock.elapsed(), p.deadlineMs]) !== 1) { // lp-late-completion', "if (false) {"],
  ["shutdown", 'if (interruptible && signal) signal.addEventListener("abort", onAbort, { once: true });', ""],
  ["cleanup-failure", 'if (r.status !== "ok" || r.value !== 1) result = -1; // lp-cleanup-failure', ""],
  ["source-caller", 'if (!Object.hasOwn(o, "responsibleCaller")) initial = 0;', 'if (!Object.hasOwn(o, "responsibleCaller")) { initial = 1; o.responsibleCaller = "core-compiler"; }'],
  ["source-loop-bound", "verdict = lpCall(ex, \"lpAndK3\", [verdict, v]);\n      paths.push(Object.freeze({ ...r,", "verdict = lpCall(ex, \"lpAndK3\", [verdict, 1]);\n      paths.push(Object.freeze({ ...r,"],
];

test("Slice 10: fresh integrity checks and targeted host bypass mutants", async (t) => {
  await lpWithCopy(async (h, dir) => {
    await lpIntegrityOracle(h, dir);
    await lpHostOracle(h);
  });
  const original = fs.readFileSync(LP_HOST_PATH, "utf8");
  let killed = 0;
  const failures = [];
  for (const [id, find, edit, kind, full] of LP_HOST_MUTANTS) {
    const target = full ?? find;
    try {
      assert.equal(original.split(target).length - 1, 1, id + " mutation anchor");
      await lpWithCopy(async (h, dir) => {
        let detected = false;
        try {
          if (kind === "integrity") await lpIntegrityOracle(h, dir);
          else await lpHostOracle(h);
        } catch (err) {
          if (err && err.code === "ERR_ASSERTION") detected = true;
          else throw err;
        }
        assert.equal(detected, true, id + " survived");
      }, (s) => s.replace(target, () => edit));
      killed += 1;
    } catch (err) {
      failures.push(id + ": " + String(err && err.message).slice(0, 300));
    }
  }
  assert.deepEqual(failures, []);
  assert.equal(killed, LP_HOST_MUTANTS.length);
  t.diagnostic("Slice 10 host mutants killed: " + killed + "/" + LP_HOST_MUTANTS.length);
});

test("Slice 10: termination artifacts match the exported hard pin", () => {
  const bytes = fs.readFileSync(WASM_PATH);
  assert.equal(bytes.length, coreCompiler.LOGIC_PATH_WASM_PIN.bytes);
  assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"), coreCompiler.LOGIC_PATH_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});
