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

test("2a Live Golden 011, 001, 003, 004, 008 & 29-file core-compiler corpus verification", () => {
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

  // Full 29-file core-compiler .fungi corpus
  const srcDir = path.join(PKG_ROOT, "src");
  const files = fs.readdirSync(srcDir).filter((x) => x.endsWith(".fungi")).sort();
  assert.equal(files.length, 29);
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
  assert.equal(denyCount, 0, "0 denials across 29 core-compiler .fungi files under 16M cap");
  assert.ok(allowCount >= 18, "at least 18/29 core-compiler files must prove +1");
  assert.equal(allowCount + unknownCount, 29);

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
