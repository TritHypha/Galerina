import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {compile} from "../../core/tensor-plugin/wasm/build.mjs";
import {
  PHASE3_CUSTODY_WASM_PIN,
  k3Not,
  k3And,
  k3Or,
  k3ComposeGate,
  k3RequirePositiveExit,
  evaluateProtectedInputRD1413,
  createConsumerCopyLedgerRD1414,
  evaluateAuthorizedOutputRD1415,
  qualifyVirtualQueryRD1229,
  qualifyVirtualLockRD1229,
  qualifyAppContainerRD1229,
  qualifyFileIdentityRD1306,
  qualifyProcessLifetimeReleaseRD1229,
  evaluateCategoryGrowthRD1895,
  evaluateMemoryBudgetRD1895,
  evaluateCrossProjectWorkerRD0664,
} from "../host/phase3-custody-gates.mjs";

const FUNGI_SRC_URL = new URL("../src/phase3-custody-gates.fungi", import.meta.url);
const WASM_URL = new URL("../wasm/phase3_custody_gates.wasm", import.meta.url);
const HOST_URL = new URL("../host/phase3-custody-gates.mjs", import.meta.url);

// ============================================================================
// 1. WASM Integrity, Zero-Import Pin & Host Adapter Hygiene
// ============================================================================

test("WASM artifact matches SHA-256 pin, exact byte length, and zero imports", () => {
  const bytes = readFileSync(WASM_URL);
  assert.equal(PHASE3_CUSTODY_WASM_PIN.loaded, true);
  assert.equal(bytes.length, PHASE3_CUSTODY_WASM_PIN.bytes);
  assert.equal(createHash("sha256").update(bytes).digest("hex"), PHASE3_CUSTODY_WASM_PIN.sha256);
  assert.equal(WebAssembly.validate(bytes), true);
  const mod = new WebAssembly.Module(bytes);
  assert.equal(WebAssembly.Module.imports(mod).length, 0);
  const inst = new WebAssembly.Instance(mod);
  const expectedFlows = [
    "k3Not",
    "k3And",
    "k3Or",
    "k3ComposeGate",
    "k3RequirePositiveExit",
    "rd1413ProtectedInputGateK3",
    "rd1414CopyLedgerReleaseGateK3",
    "rd1414CopyQuarantineReason",
    "rd1414CopyStateOnOrigRelease",
    "rd1415AuthorizedOutputGateK3",
    "rd1229VirtualQueryGateK3",
    "rd1229VirtualLockGateK3",
    "rd1229AppContainerGateK3",
    "rd1306FileIdentityGateK3",
    "rd1229ProcessLifetimeReleaseGateK3",
    "rd1895CategoryGrowthGateK3",
    "rd1895FourCategoryBudgetGateK3",
    "rd0664CrossProjectWorkerGateK3",
    "rd0664WorkerCancelState",
  ];
  for (const name of expectedFlows) {
    assert.equal(typeof inst.exports[name], "function", "missing WASM export: " + name);
  }
});

test("host/phase3-custody-gates.mjs has zero packages-ts imports, zero Set/Map, and zero regexes", () => {
  const src = readFileSync(HOST_URL, "utf8");
  assert.equal(src.includes("packages-ts"), false, "must not import packages-ts");
  assert.equal(src.includes("new Set"), false, "must not use new Set");
  assert.equal(src.includes("new Map"), false, "must not use new Map");
  assert.equal(src.includes("new RegExp"), false, "must not use RegExp");
  assert.equal(src.includes("finally"), true, "must zero-scrub in finally blocks");
});

// ============================================================================
// 2. RD-0664 K3 Kleene Truth Tables & Composition
// ============================================================================

test("K3 truth tables preserve UNKNOWN (0) and reject out-of-domain tokens", () => {
  assert.equal(k3Not(1), -1);
  assert.equal(k3Not(-1), 1);
  assert.equal(k3Not(0), 0);
  assert.equal(k3Not(2), 0);
  assert.equal(k3Not(-9), 0);

  const vals = [-1, 0, 1];
  for (const a of vals) {
    for (const b of vals) {
      const expectedAnd = (a === -1 || b === -1) ? -1 : ((a === 1 && b === 1) ? 1 : 0);
      const expectedOr = (a === 1 || b === 1) ? 1 : ((a === -1 && b === -1) ? -1 : 0);
      assert.equal(k3And(a, b), expectedAnd, "k3And(" + a + "," + b + ")");
      assert.equal(k3Or(a, b), expectedOr, "k3Or(" + a + "," + b + ")");
      assert.equal(k3ComposeGate(a, b), expectedAnd, "k3ComposeGate(" + a + "," + b + ")");
    }
  }
  // Out-of-domain never promotes to +1
  assert.equal(k3ComposeGate(1, 2), 0);
  assert.equal(k3ComposeGate(2, 1), 0);
  assert.equal(k3RequirePositiveExit(1), 1);
  assert.equal(k3RequirePositiveExit(0), 0);
  assert.equal(k3RequirePositiveExit(-1), -1);
  assert.equal(k3RequirePositiveExit(99), -1);
});

// ============================================================================
// 3. RD-1413 Protected Input Custody Gate
// ============================================================================

test("RD-1413 admits verified non-cached input and scrubs scratch buffer in finally", () => {
  const scratch = new Uint8Array([0xde, 0xad, 0xbe, 0xef]);
  const res = evaluateProtectedInputRD1413({
    providerVerified: 1,
    operationMatch: 1,
    cachedAuth: 0,
    permissionCurrent: 1,
    ownerAllocIdPresent: 1,
    evidenceFresh: 1,
    scratchBuffer: scratch,
  });
  assert.equal(res.verdict, 1);
  assert.equal(res.admitted, true);
  assert.deepEqual(Array.from(scratch), [0, 0, 0, 0]);
});

test("RD-1413 denies cached authorization and withholds missing/stale evidence", () => {
  const cached = evaluateProtectedInputRD1413({
    providerVerified: 1,
    operationMatch: 1,
    cachedAuth: 1,
    permissionCurrent: 1,
    ownerAllocIdPresent: 1,
    evidenceFresh: 1,
  });
  assert.equal(cached.verdict, -1);
  assert.equal(cached.admitted, false);

  const stale = evaluateProtectedInputRD1413({
    providerVerified: 1,
    operationMatch: 1,
    cachedAuth: 0,
    permissionCurrent: 1,
    ownerAllocIdPresent: 1,
    evidenceFresh: 0,
  });
  assert.equal(stale.verdict, 0);
  assert.equal(stale.admitted, false);

  const mismatch = evaluateProtectedInputRD1413({
    providerVerified: 1,
    operationMatch: -1,
    cachedAuth: 0,
    permissionCurrent: 1,
    ownerAllocIdPresent: 1,
    evidenceFresh: 1,
  });
  assert.equal(mismatch.verdict, -1);
});

// ============================================================================
// 4. RD-1414 Independent Consumer-Owned Copy Ledger & Quarantine-on-Release
// ============================================================================

test("RD-1414 admits clean release only when borrowers drained and all copies released+scrubbed", () => {
  const ledger = createConsumerCopyLedgerRD1414();
  assert.equal(ledger.registerOriginal("alloc-1", "owner-A").verdict, 1);
  const payload = new Uint8Array([1, 2, 3, 4]);
  assert.equal(ledger.registerConsumerCopy("alloc-1", "copy-1", "consumer-X", payload).verdict, 1);
  assert.equal(ledger.addBorrower("alloc-1"), 1);

  // Blocked while borrower active
  const blocked = ledger.releaseOriginal("alloc-1");
  assert.equal(blocked.verdict, -1);
  assert.equal(blocked.reason, "BORROWERS_ACTIVE");
  assert.equal(ledger.getCopyState("copy-1"), "QUARANTINED");

  // Drain borrower, still blocked until copy released + scrubbed
  assert.equal(ledger.drainBorrower("alloc-1"), 1);
  const stillUnreleased = ledger.releaseOriginal("alloc-1");
  assert.equal(stillUnreleased.verdict, 0);
  assert.equal(stillUnreleased.reason, "UNRELEASED_COPIES_QUARANTINED");

  // Release + scrub copy -> payload zeroed in finally, original release succeeds
  const cRel = ledger.releaseConsumerCopy("copy-1", 1, 1);
  assert.equal(cRel.verdict, 1);
  assert.deepEqual(Array.from(payload), [0, 0, 0, 0]);

  const clean = ledger.releaseOriginal("alloc-1");
  assert.equal(clean.verdict, 1);
  assert.equal(clean.released, true);
  assert.equal(clean.reason, "CLEAN_RELEASE");
  assert.deepEqual(clean.quarantinedCopyIds, []);
});

test("RD-1414 quarantines unaccounted and unscrubbed consumer copies on original release", () => {
  const ledger = createConsumerCopyLedgerRD1414();
  ledger.registerOriginal("alloc-2", "owner-B");
  ledger.registerConsumerCopy("alloc-2", "copy-ok", "c1", new Uint8Array([9, 9]));
  ledger.releaseConsumerCopy("copy-ok", 1, 1);
  ledger.registerConsumerCopy("alloc-2", "copy-unscrubbed", "c2", new Uint8Array([7, 7]));
  ledger.releaseConsumerCopy("copy-unscrubbed", 1, 0);
  ledger.recordUnaccountedCopy("alloc-2", "copy-rogue");

  const res = ledger.releaseOriginal("alloc-2");
  assert.equal(res.verdict, -1);
  assert.equal(res.released, false);
  assert.equal(res.reason, "UNACCOUNTED_COPIES_QUARANTINED");
  assert.equal(ledger.getCopyState("copy-ok"), "RELEASED_AND_SCRUBBED");
  assert.equal(ledger.getCopyState("copy-unscrubbed"), "QUARANTINED");
  assert.equal(ledger.getCopyState("copy-rogue"), "QUARANTINED");
  assert.equal(res.quarantinedCopyIds.includes("copy-rogue"), true);
  assert.equal(res.quarantinedCopyIds.includes("copy-unscrubbed"), true);
});

// ============================================================================
// 5. RD-1415 & RD-0606 Authorized Output & Durable Release Receipts
// ============================================================================

test("RD-1415/RD-0606 requires verified storage contract + non-zero generation beyond bare FlushFileBuffers", () => {
  const ok = evaluateAuthorizedOutputRD1415({
    recipientVerified: 1,
    grantCurrent: 1,
    cachedAuth: 0,
    epochMatched: 1,
    flushReturnedOk: 1,
    storageContractVerified: 1,
    generationId: 42,
  });
  assert.equal(ok.verdict, 1);
  assert.equal(ok.admitted, true);

  // Bare FlushFileBuffers without storage contract verification -> 0 (UNKNOWN, never +1)
  const scratch = new Uint8Array([0xaa, 0xbb]);
  const bareFlush = evaluateAuthorizedOutputRD1415({
    recipientVerified: 1,
    grantCurrent: 1,
    cachedAuth: 0,
    epochMatched: 1,
    flushReturnedOk: 1,
    storageContractVerified: 0,
    generationId: 42,
    outputScratch: scratch,
  });
  assert.equal(bareFlush.verdict, 0);
  assert.equal(bareFlush.admitted, false);
  assert.deepEqual(Array.from(scratch), [0, 0]);

  // Zero generation -> 0; cached auth -> -1
  assert.equal(evaluateAuthorizedOutputRD1415({
    recipientVerified: 1, grantCurrent: 1, cachedAuth: 0, epochMatched: 1,
    flushReturnedOk: 1, storageContractVerified: 1, generationId: 0,
  }).verdict, 0);
  assert.equal(evaluateAuthorizedOutputRD1415({
    recipientVerified: 1, grantCurrent: 1, cachedAuth: 1, epochMatched: 1,
    flushReturnedOk: 1, storageContractVerified: 1, generationId: 42,
  }).verdict, -1);
});

// ============================================================================
// 6. RD-1229 & RD-1306 Explicit Windows OS Qualification Gates (No Over-Claiming)
// ============================================================================

test("RD-1229 & RD-1306 Windows OS gates reject over-claiming and skipped platform tests", () => {
  // VirtualQuery
  assert.equal(qualifyVirtualQueryRD1229({snapshotObserved: 1, expectedProtectMatch: 1, claimsContinuousOwnership: 0}), 1);
  assert.equal(qualifyVirtualQueryRD1229({snapshotObserved: 1, expectedProtectMatch: 1, claimsContinuousOwnership: 1}), -1);

  // VirtualLock
  assert.equal(qualifyVirtualLockRD1229({lockSucceeded: 1, withinWorkingSetBound: 1, claimsErasure: 0, claimsCopyAccounting: 0}), 1);
  assert.equal(qualifyVirtualLockRD1229({lockSucceeded: 1, withinWorkingSetBound: 1, claimsErasure: 1, claimsCopyAccounting: 0}), -1);
  assert.equal(qualifyVirtualLockRD1229({lockSucceeded: 1, withinWorkingSetBound: 1, claimsErasure: 0, claimsCopyAccounting: 1}), -1);

  // AppContainer
  assert.equal(qualifyAppContainerRD1229({profileQualified: 1, platformTestSkipped: 0, capabilitySidVerified: 1}), 1);
  assert.equal(qualifyAppContainerRD1229({profileQualified: 1, platformTestSkipped: 1, capabilitySidVerified: 1}), 0);
  assert.equal(qualifyAppContainerRD1229({profileQualified: -1, platformTestSkipped: 0, capabilitySidVerified: 1}), -1);

  // FILE_ID_INFO (RD-1306)
  assert.equal(qualifyFileIdentityRD1306({
    fileIdBound: 1, accessRightsVerified: 1, sharingModeVerified: 1,
    bytesConsumedBound: 1, consumerBound: 1, claimsImmutabilityFromIdAlone: 0,
  }), 1);
  assert.equal(qualifyFileIdentityRD1306({
    fileIdBound: 1, accessRightsVerified: 1, sharingModeVerified: 1,
    bytesConsumedBound: 1, consumerBound: 1, claimsImmutabilityFromIdAlone: 1,
  }), -1);
  assert.equal(qualifyFileIdentityRD1306({
    fileIdBound: 1, accessRightsVerified: 1, sharingModeVerified: 1,
    bytesConsumedBound: 0, consumerBound: 1, claimsImmutabilityFromIdAlone: 0,
  }), 0);

  // OS Process Lifetime Release
  assert.equal(qualifyProcessLifetimeReleaseRD1229({
    processExitObserved: 1, terminationReceiptVerified: 1, exitCodeRecorded: 1, handlesClosed: 1,
  }), 1);
  assert.equal(qualifyProcessLifetimeReleaseRD1229({
    processExitObserved: 1, terminationReceiptVerified: 0, exitCodeRecorded: 1, handlesClosed: 1,
  }), 0);
});

// ============================================================================
// 7. RD-1895 & RD-2073 Separate Guest vs Host Memory Accounting
// ============================================================================

test("RD-1895/RD-2073 enforces all 4 category ceilings and aggregate budget independently", () => {
  assert.equal(evaluateCategoryGrowthRD1895(100, 50, 200), 1);
  assert.equal(evaluateCategoryGrowthRD1895(100, 101, 200), -1);

  const base = {
    guestCur: 1000, guestDelta: 200, guestMax: 2000,
    hostCur: 500, hostDelta: 100, hostMax: 1000,
    rtCur: 300, rtDelta: 50, rtMax: 600,
    stackCur: 100, stackDelta: 50, stackMax: 300,
    aggregateMax: 3000,
    evidenceObserved: 1,
  };
  assert.equal(evaluateMemoryBudgetRD1895(base).verdict, 1);

  // Per-category breaches
  assert.equal(evaluateMemoryBudgetRD1895({...base, guestDelta: 1001}).verdict, -1);
  assert.equal(evaluateMemoryBudgetRD1895({...base, hostDelta: 501}).verdict, -1);
  assert.equal(evaluateMemoryBudgetRD1895({...base, rtDelta: 301}).verdict, -1);
  assert.equal(evaluateMemoryBudgetRD1895({...base, stackDelta: 201}).verdict, -1);

  // Every category within its own ceiling, but aggregate sum (2300) > aggregateMax (2200)
  assert.equal(evaluateMemoryBudgetRD1895({...base, aggregateMax: 2200}).verdict, -1);

  // Unobserved evidence -> 0 (UNKNOWN)
  assert.equal(evaluateMemoryBudgetRD1895({...base, evidenceObserved: 0}).verdict, 0);
});

// ============================================================================
// 8. RD-0664 Cross-Project Owner-Identity & Worker Cancellation Gate
// ============================================================================

test("RD-0664 enforces owner identity and quarantines uncertain worker cancellation with memory charged", () => {
  const active = evaluateCrossProjectWorkerRD0664({
    ownerIdMatches: 1, repoContractValid: 1, reservationActive: 1,
    cancelRequested: 0, cancelReceiptVerified: 0, memoryStillCharged: 1,
  });
  assert.equal(active.verdict, 1);
  assert.equal(active.state, "ACTIVE");

  const confirmed = evaluateCrossProjectWorkerRD0664({
    ownerIdMatches: 1, repoContractValid: 1, reservationActive: 1,
    cancelRequested: 1, cancelReceiptVerified: 1, memoryStillCharged: 0,
  });
  assert.equal(confirmed.verdict, 1);
  assert.equal(confirmed.state, "RELEASED_CONFIRMED");
  assert.equal(confirmed.memoryMustRemainCharged, false);

  const uncertainCharged = evaluateCrossProjectWorkerRD0664({
    ownerIdMatches: 1, repoContractValid: 1, reservationActive: 1,
    cancelRequested: 1, cancelReceiptVerified: 0, memoryStillCharged: 1,
  });
  assert.equal(uncertainCharged.verdict, 0);
  assert.equal(uncertainCharged.state, "QUARANTINED_CHARGED");
  assert.equal(uncertainCharged.memoryMustRemainCharged, true);

  // Uncertain cancellation attempting to drop memory charge -> -1 DENY
  const uncertainUncharged = evaluateCrossProjectWorkerRD0664({
    ownerIdMatches: 1, repoContractValid: 1, reservationActive: 1,
    cancelRequested: 1, cancelReceiptVerified: 0, memoryStillCharged: 0,
  });
  assert.equal(uncertainUncharged.verdict, -1);
  assert.equal(uncertainUncharged.state, "DENIED_VIOLATION");
});

// ============================================================================
// 9. Fail-Closed Live-Compiled WASM Mutation Test Suite (13/13 Mutants Killed)
// ============================================================================

const MUTANTS = [
  {
    id: "M01-rd1413-drop-cachedAuth-deny",
    find: "  if cachedAuth == 1 { return -1 }",
    replace: "  if cachedAuth == 999 { return -1 }",
    kill: (ex) => assert.equal(ex.rd1413ProtectedInputGateK3(1, 1, 1, 1, 1, 1), -1),
  },
  {
    id: "M02-rd1413-drop-providerVerified-check",
    find: "  if providerVerified != 1 { return 0 }",
    replace: "  if providerVerified == 999 { return 0 }",
    kill: (ex) => assert.equal(ex.rd1413ProtectedInputGateK3(0, 1, 0, 1, 1, 1), 0),
  },
  {
    id: "M03-rd1414-drop-borrower-drain-check",
    find: "  if activeBorrowers > 0 { return -1 }",
    replace: "  if activeBorrowers > 999999 { return -1 }",
    kill: (ex) => assert.equal(ex.rd1414CopyLedgerReleaseGateK3(1, 1, 1, 1, 1, 0), -1),
  },
  {
    id: "M04-rd1414-drop-unaccounted-copy-check",
    find: "  if unaccountedCopies > 0 { return -1 }",
    replace: "  if unaccountedCopies > 999999 { return -1 }",
    kill: (ex) => assert.equal(ex.rd1414CopyLedgerReleaseGateK3(1, 0, 1, 1, 1, 1), -1),
  },
  {
    id: "M05-rd1414-drop-copy-scrub-quarantine",
    find: "  if copyScrubbed != 1 { return 2 }",
    replace: "  if copyScrubbed == 999 { return 2 }",
    kill: (ex) => assert.equal(ex.rd1414CopyStateOnOrigRelease(1, 1, 0), 2),
  },
  {
    id: "M06-rd1415-allow-bare-FlushFileBuffers",
    find: "  if storageContractVerified != 1 { return 0 }",
    replace: "  if storageContractVerified == 999 { return 0 }",
    kill: (ex) => assert.equal(ex.rd1415AuthorizedOutputGateK3(1, 1, 0, 1, 1, 0, 7), 0),
  },
  {
    id: "M07-rd0606-allow-zero-generation",
    find: "  if generationId == 0 { return 0 }",
    replace: "  if generationId == -999 { return 0 }",
    kill: (ex) => assert.equal(ex.rd1415AuthorizedOutputGateK3(1, 1, 0, 1, 1, 1, 0), 0),
  },
  {
    id: "M08-rd1229-VirtualQuery-allow-overclaim",
    find: "  if claimsContinuousOwnership == 1 { return -1 }",
    replace: "  if claimsContinuousOwnership == 999 { return -1 }",
    kill: (ex) => assert.equal(ex.rd1229VirtualQueryGateK3(1, 1, 1), -1),
  },
  {
    id: "M09-rd1229-VirtualLock-allow-erasure-overclaim",
    find: "  if claimsErasure == 1 { return -1 }",
    replace: "  if claimsErasure == 999 { return -1 }",
    kill: (ex) => assert.equal(ex.rd1229VirtualLockGateK3(1, 1, 1, 0), -1),
  },
  {
    id: "M10-rd1306-FileId-allow-immutability-overclaim",
    find: "  if claimsImmutabilityFromIdAlone == 1 { return -1 }",
    replace: "  if claimsImmutabilityFromIdAlone == 999 { return -1 }",
    kill: (ex) => assert.equal(ex.rd1306FileIdentityGateK3(1, 1, 1, 1, 1, 1), -1),
  },
  {
    id: "M11-rd1895-drop-aggregate-budget-check",
    find: "  if totalNext > aggregateMax { return -1 }",
    replace: "  if totalNext > 999999999 { return -1 }",
    kill: (ex) => assert.equal(
      ex.rd1895FourCategoryBudgetGateK3(1000, 200, 2000, 500, 100, 1000, 300, 50, 600, 100, 50, 300, 2200, 1),
      -1,
    ),
  },
  {
    id: "M12-rd0664-allow-uncharged-uncertain-cancel",
    find: "  if memoryStillCharged != 1 { return -1 }",
    replace: "  if memoryStillCharged == 999 { return -1 }",
    kill: (ex) => assert.equal(ex.rd0664CrossProjectWorkerGateK3(1, 1, 1, 1, 0, 0), -1),
  },
  {
    id: "M13-rd0664-drop-k3ComposeGate-unknown-preservation",
    find: "  if a != 1 { return 0 }\n  if b != 1 { return 0 }\n  return 1\n}\n\npure flow k3RequirePositiveExit",
    replace: "  if a == 999 { return 0 }\n  if b != 1 { return 0 }\n  return 1\n}\n\npure flow k3RequirePositiveExit",
    kill: (ex) => assert.equal(ex.k3ComposeGate(0, 1), 0),
  },
];

test("fail-closed mutation suite kills 13/13 live-compiled WASM mutants", async () => {
  const originalSource = readFileSync(FUNGI_SRC_URL, "utf8").replaceAll("\r\n", "\n");
  let killed = 0;
  for (const m of MUTANTS) {
    assert.equal(originalSource.includes(m.find), true, "mutant target missing: " + m.id);
    const mutatedSource = originalSource.replace(m.find, m.replace);
    assert.notEqual(mutatedSource, originalSource, "mutant no-op: " + m.id);
    const compiled = await compile(mutatedSource, m.id + ".fungi");
    let caught = false;
    try {
      m.kill(compiled.exports);
    } catch {
      caught = true;
    }
    assert.equal(caught, true, "mutant survived: " + m.id);
    killed += 1;
  }
  assert.equal(killed, 13);
});
