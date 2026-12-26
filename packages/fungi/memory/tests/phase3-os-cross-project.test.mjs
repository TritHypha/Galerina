// Phase 3 Memory: Windows OS & Cross-Project (SLIDE + lyth-weaver) Verification Tests
// Exercises real Windows filesystem/fsync/fstat probes, real Node/V8 memory category gates,
// exhaustive K3 truth-table parity (39 vectors), worker cancellation quarantine, and cleanup guarantees.

import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import {
  CROSS_PROJECT_CONTRACT_REFS,
  K3_DOMAIN,
  inspectCrossProjectReposReadOnly,
  runWindowsFileIdentityAndReleaseProbe,
  runWindowsProcessMemoryProbe,
  verifyCrossProjectK3Parity,
} from "../host/phase3-os-cross-project.mjs";
import {
  evaluateAuthorizedOutputRD1415,
  evaluateCrossProjectWorkerRD0664,
  qualifyFileIdentityRD1306,
} from "../host/phase3-custody-gates.mjs";

// ============================================================================
// 1. Real Windows File-Identity & Durable-Release Probe (RD-1306, RD-1415, RD-0606)
// ============================================================================

test("RD-1306/RD-1415/RD-0606 real OS file-identity + fsync probe admits qualified release and cleans up temp file", () => {
  const result = runWindowsFileIdentityAndReleaseProbe({
    payloadText: "galerina-phase3-durable-release-test-payload",
    generationId: 7,
  });

  assert.equal(result.cleanedUp, true);
  assert.equal(existsSync(result.tempPath), false);
  assert.equal(result.releaseReceipt.fsyncCompleted, true);
  assert.equal(result.releaseReceipt.generationId, 7);
  assert.ok(result.releaseReceipt.bytesWritten > 0);
  assert.equal(result.releaseReceipt.statSize, String(result.releaseReceipt.bytesWritten));
  assert.equal(result.releaseReceipt.payloadSha256.length, 64);

  // Positive qualified verdicts
  assert.equal(result.fileIdVerdict, 1);
  assert.equal(result.outputAdmit.verdict, 1);
  assert.equal(result.outputAdmit.admitted, true);
  assert.equal(result.outputAdmit.reason, "OUTPUT_AUTHORIZED");

  // Fail-closed over-claim & bare-fsync rejections
  assert.equal(result.fileIdOverclaimVerdict, -1);
  assert.equal(result.bareFsyncOnly.verdict, 0);
  assert.equal(result.bareFsyncOnly.admitted, false);
  assert.equal(result.bareFsyncOnly.reason, "OUTPUT_WITHHELD_UNKNOWN");
  assert.equal(result.bareFsyncScratchZeroed, true);
  assert.equal(result.bareFsyncDenied.verdict, -1);
  assert.equal(result.bareFsyncDenied.admitted, false);
});

test("RD-1306/RD-1415 fail-closed mutation checks reject missing file identity, cached auth, and zero generation", () => {
  assert.equal(
    qualifyFileIdentityRD1306({
      fileIdBound: 0,
      accessRightsVerified: 1,
      sharingModeVerified: 1,
      bytesConsumedBound: 1,
      consumerBound: 1,
      claimsImmutabilityFromIdAlone: 0,
    }),
    0,
  );
  assert.equal(
    qualifyFileIdentityRD1306({
      fileIdBound: 1,
      accessRightsVerified: 1,
      sharingModeVerified: 1,
      bytesConsumedBound: 1,
      consumerBound: 1,
      claimsImmutabilityFromIdAlone: 1,
    }),
    -1,
  );

  const cachedOut = evaluateAuthorizedOutputRD1415({
    recipientVerified: 1,
    grantCurrent: 1,
    cachedAuth: 1,
    epochMatched: 1,
    flushReturnedOk: 1,
    storageContractVerified: 1,
    generationId: 1,
  });
  assert.equal(cachedOut.verdict, -1);
  assert.equal(cachedOut.admitted, false);

  const zeroGen = evaluateAuthorizedOutputRD1415({
    recipientVerified: 1,
    grantCurrent: 1,
    cachedAuth: 0,
    epochMatched: 1,
    flushReturnedOk: 1,
    storageContractVerified: 1,
    generationId: 0,
  });
  assert.equal(zeroGen.verdict, 0);
  assert.equal(zeroGen.admitted, false);
});

// ============================================================================
// 2. Real Windows Process-Lifetime & Memory-Category Probe (RD-1229, RD-1895, RD-2073)
// ============================================================================

test("RD-1895/RD-2073 real process.memoryUsage() 4-category gate admits normal budget and rejects every single & aggregate breach", () => {
  const result = runWindowsProcessMemoryProbe({ deltaKiB: 32, headroomKiB: 2048 });

  assert.ok(result.pid > 0);
  assert.ok(result.observedKiB.rtCur > 0);
  assert.ok(result.observedKiB.totalWithDelta > 0);

  assert.equal(result.budgets.normalAdmission.verdict, 1);
  assert.equal(result.budgets.normalAdmission.admitted, true);

  assert.equal(result.budgets.guestBreach.verdict, -1);
  assert.equal(result.budgets.guestBreach.admitted, false);
  assert.equal(result.budgets.hostBreach.verdict, -1);
  assert.equal(result.budgets.hostBreach.admitted, false);
  assert.equal(result.budgets.rtBreach.verdict, -1);
  assert.equal(result.budgets.rtBreach.admitted, false);
  assert.equal(result.budgets.stackBreach.verdict, -1);
  assert.equal(result.budgets.stackBreach.admitted, false);
  assert.equal(result.budgets.aggregateBreach.verdict, -1);
  assert.equal(result.budgets.aggregateBreach.admitted, false);
});

test("RD-1229 OS qualification gates reject VirtualQuery/VirtualLock over-claims and fail closed on skipped/unverified AppContainer", () => {
  const { osQualification } = runWindowsProcessMemoryProbe();

  assert.equal(osQualification.virtualQueryQualified, 1);
  assert.equal(osQualification.virtualQueryOverclaim, -1);

  assert.equal(osQualification.virtualLockQualified, 1);
  assert.equal(osQualification.virtualLockOverclaimErasure, -1);
  assert.equal(osQualification.virtualLockOverclaimCopy, -1);

  assert.equal(osQualification.appContainerSkipped, 0);
  assert.equal(osQualification.appContainerUnverified, 0);
  assert.equal(osQualification.appContainerDenied, -1);

  assert.equal(osQualification.processLifetimeUnconfirmed, 0);
  assert.equal(osQualification.processLifetimeConfirmed, 1);
});

// ============================================================================
// 3. Cross-Project K3 Truth-Table Parity & Worker Quarantine (RD-0664)
// ============================================================================

test("RD-0664 exhaustive K3 truth-table parity (39 vectors: 3 unary + 9 binary + 27 ternary) matches SLIDE & lyth-weaver with 0 mismatches", async () => {
  assert.deepEqual(Array.from(K3_DOMAIN), [-1, 0, 1]);
  assert.equal(CROSS_PROJECT_CONTRACT_REFS.slide.verifiedCommit.length, 40);
  assert.equal(CROSS_PROJECT_CONTRACT_REFS.lythWeaver.verifiedCommit.length, 40);

  const report = await verifyCrossProjectK3Parity();

  assert.equal(report.vectorCounts.unary, 3);
  assert.equal(report.vectorCounts.binary, 9);
  assert.equal(report.vectorCounts.ternary, 27);
  assert.equal(report.vectorCounts.totalVectors, 39);
  assert.equal(report.mismatches, 0);
  assert.deepEqual(report.mismatchList, []);

  // When SLIDE and lyth-weaver are present on disk, verify live read-only contracts passed
  if (report.liveRepos.slidePresent) {
    assert.equal(report.liveRepos.slideConstantsValid, true);
  }
  if (report.liveRepos.lythPresent) {
    assert.equal(report.liveRepos.lythConstantsValid, true);
    assert.equal(report.liveRepos.lythWorkerContractValid, true);
  }
});

test("RD-0664 cross-project worker cancellation quarantine keeps memory charged until confirmed receipt", async () => {
  const { workerScenarios } = await verifyCrossProjectK3Parity();

  assert.equal(workerScenarios.workerActive.verdict, 1);
  assert.equal(workerScenarios.workerActive.state, "ACTIVE");
  assert.equal(workerScenarios.workerActive.memoryMustRemainCharged, true);

  assert.equal(workerScenarios.workerReleased.verdict, 1);
  assert.equal(workerScenarios.workerReleased.state, "RELEASED_CONFIRMED");
  assert.equal(workerScenarios.workerReleased.memoryMustRemainCharged, false);

  assert.equal(workerScenarios.workerUncertainQuarantined.verdict, 0);
  assert.equal(workerScenarios.workerUncertainQuarantined.state, "QUARANTINED_CHARGED");
  assert.equal(workerScenarios.workerUncertainQuarantined.memoryMustRemainCharged, true);

  assert.equal(workerScenarios.workerOwnerMismatch.verdict, -1);
  assert.equal(workerScenarios.workerOwnerMismatch.memoryMustRemainCharged, true);

  assert.equal(workerScenarios.workerPrematureUncharge.verdict, -1);
  assert.equal(workerScenarios.workerPrematureUncharge.memoryMustRemainCharged, true);

  // Direct mutation check: repoContractValid = 0 must withhold (0) and keep memory charged
  const unknownContract = evaluateCrossProjectWorkerRD0664({
    ownerIdMatches: 1,
    repoContractValid: 0,
    reservationActive: 1,
    cancelRequested: 0,
    cancelReceiptVerified: 0,
    memoryStillCharged: 1,
  });
  assert.equal(unknownContract.verdict, 0);
  assert.equal(unknownContract.memoryMustRemainCharged, true);
});

test("RD-0664 graceful fallback works when sibling repos are absent on another host", async () => {
  const missingRoot = join("Z:\nonexistent-host-path-galerina-check", "missing");
  const inspection = await inspectCrossProjectReposReadOnly({
    slideRoot: missingRoot,
    lythRoot: missingRoot,
  });
  assert.equal(inspection.slide.present, false);
  assert.equal(inspection.lythWeaver.present, false);

  const fallbackReport = await verifyCrossProjectK3Parity({
    slideRoot: missingRoot,
    lythRoot: missingRoot,
  });
  assert.equal(fallbackReport.vectorCounts.totalVectors, 39);
  assert.equal(fallbackReport.mismatches, 0);
  assert.equal(fallbackReport.liveRepos.slidePresent, false);
  assert.equal(fallbackReport.liveRepos.lythPresent, false);
});
