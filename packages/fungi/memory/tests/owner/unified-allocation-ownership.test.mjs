import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { compile } from "../../../core/tensor-plugin/wasm/build.mjs";
import {
  UAO_STATE,
  UNIFIED_ALLOCATION_OWNERSHIP_WASM_PIN,
  UNIFIED_ALLOCATION_OWNERSHIP_WASM_URL,
  loadPinnedUnifiedAllocationWasm,
  openUnifiedAllocationOwner,
} from "../../host/unified-allocation-ownership.mjs";

const FUNGI_SRC_URL = new URL("../../src/unified-allocation-ownership.fungi", import.meta.url);
const HOST_SRC_URL = new URL("../../host/unified-allocation-ownership.mjs", import.meta.url);

function makeTempDir() {
  return mkdtempSync(join(tmpdir(), "galerina-uao-"));
}

function makeHealthyWorker() {
  return {
    bind(frame) {
      return {
        workerAlive: 1,
        workerExitCode: 0,
        crashConfirmed: 0,
        workerEpoch: frame.epoch,
        workerAllocationId: frame.allocationId,
        workerGeneration: frame.generation,
        workerBoundEvidence: 1,
      };
    },
    wipeAndRelease(frame) {
      return {
        workerAlive: 1,
        workerExitCode: 0,
        crashConfirmed: 0,
        workerEpoch: frame.epoch,
        workerAllocationId: frame.allocationId,
        workerGeneration: frame.generation,
        workerBoundEvidence: 1,
        wipeExecuted: 1,
        readBackZeroConfirmed: 1,
        unmappedConfirmed: 1,
        handleClosed: 1,
      };
    },
  };
}

test("WASM pin verification, zero imports, and host adapter static hygiene", () => {
  const loaded = loadPinnedUnifiedAllocationWasm();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.k3, 1);
  assert.equal(loaded.size, UNIFIED_ALLOCATION_OWNERSHIP_WASM_PIN.size);
  assert.equal(loaded.sha256, UNIFIED_ALLOCATION_OWNERSHIP_WASM_PIN.sha256);

  // Tampered SHA-256 pin fails closed with -1
  const badPin = loadPinnedUnifiedAllocationWasm(
    UNIFIED_ALLOCATION_OWNERSHIP_WASM_URL,
    UNIFIED_ALLOCATION_OWNERSHIP_WASM_PIN.size,
    "0".repeat(64),
  );
  assert.equal(badPin.ok, false);
  assert.equal(badPin.k3, -1);
  assert.equal(badPin.reason, "wasm-sha256-mismatch");

  // Tampered size pin fails closed with -1
  const badSize = loadPinnedUnifiedAllocationWasm(
    UNIFIED_ALLOCATION_OWNERSHIP_WASM_URL,
    UNIFIED_ALLOCATION_OWNERSHIP_WASM_PIN.size + 1,
    UNIFIED_ALLOCATION_OWNERSHIP_WASM_PIN.sha256,
  );
  assert.equal(badSize.ok, false);
  assert.equal(badSize.k3, -1);

  // Host adapter static hygiene: zero packages-ts, zero regexes, zero new Set / new Map
  const hostCode = readFileSync(HOST_SRC_URL, "utf8");
  assert.equal(hostCode.includes("packages-ts"), false);
  assert.equal(hostCode.includes("new Set"), false);
  assert.equal(hostCode.includes("new Map"), false);
  assert.equal(hostCode.includes("new RegExp"), false);
});

test("Direct WASM page-rounded accounting, overflow guards, and K3 tuple binding", () => {
  const { exports: gate } = loadPinnedUnifiedAllocationWasm();

  // Power-of-two page sizes
  for (const ps of [4096, 8192, 16384, 65536, 1048576, 67108864]) {
    assert.equal(gate.uaoIsPowerOfTwoPageSize(ps), 1);
  }
  for (const badPs of [-4096, 0, 1, 1024, 4095, 4097, 6144, 12288, 134217728]) {
    assert.equal(gate.uaoIsPowerOfTwoPageSize(badPs), -1);
  }

  // Page-rounded accounting
  assert.equal(gate.uaoComputeChargedPages(1, 4096, 0), 1);
  assert.equal(gate.uaoComputeChargedPages(4096, 4096, 0), 1);
  assert.equal(gate.uaoComputeChargedPages(4097, 4096, 0), 2);
  assert.equal(gate.uaoComputeChargedPages(8192, 4096, 0), 2);
  assert.equal(gate.uaoComputeChargedPages(65537, 65536, 0), 2);

  // Negative controls: caller-supplied total, non-positive bytes, non-power-of-two, overflow
  assert.equal(gate.uaoComputeChargedPages(4096, 4096, 1), -1);
  assert.equal(gate.uaoComputeChargedPages(0, 4096, 0), -1);
  assert.equal(gate.uaoComputeChargedPages(-10, 4096, 0), -1);
  assert.equal(gate.uaoComputeChargedPages(4096, 6144, 0), -1);
  assert.equal(gate.uaoComputeChargedPages(2147483647, 4096, 0), -1);
  assert.equal(gate.uaoComputeChargedPages(2147479553, 4096, 0), -1);

  // Tuple binding across host + worker
  assert.equal(gate.uaoBindTupleK3(1, 10, 2, 1, 10, 2, 1, 10, 2, 1), 1);
  assert.equal(gate.uaoBindTupleK3(2, 10, 2, 1, 10, 2, 1, 10, 2, 1), -1);
  assert.equal(gate.uaoBindTupleK3(1, 11, 2, 1, 10, 2, 1, 10, 2, 1), -1);
  assert.equal(gate.uaoBindTupleK3(1, 10, 3, 1, 10, 2, 1, 10, 2, 1), -1);
  assert.equal(gate.uaoBindTupleK3(1, 10, 2, 1, 10, 2, 1, 10, 9, 1), -1);
  assert.equal(gate.uaoBindTupleK3(1, 10, 2, 1, 10, 2, 1, 10, 2, 0), 0);
  assert.equal(gate.uaoBindTupleK3(1, 10, 2, 1, 10, 2, 1, 10, 2, -1), -1);
});

test("Hazard 1: Last-page race allows at most one winner and never over-commits", () => {
  const dir = makeTempDir();
  const dbPath = join(dir, "last-page-race.sqlite");
  try {
    const ownerA = openUnifiedAllocationOwner({
      dbPath,
      epoch: 1,
      pageSize: 4096,
      ceilingPages: 4,
      maxSlots: 8,
    });
    assert.equal(ownerA.ok, true);
    const ownerB = openUnifiedAllocationOwner({ dbPath });
    assert.equal(ownerB.ok, true);

    // Fill 3 of 4 pages so exactly 1 page remains
    const pre = ownerA.reserve({ epoch: 1, allocationId: 1, generation: 1, bytes: 4096 * 3 });
    assert.equal(pre.ok, true);
    assert.equal(pre.chargedPages, 3);
    assert.equal(pre.usedPages, 3);

    // Both callers observe the same pre-race ledger version (version === 1)
    const snapA = ownerA.snapshot();
    const snapB = ownerB.snapshot();
    assert.equal(snapA.version, 1);
    assert.equal(snapB.version, 1);

    // Race for the exact last page
    const race1 = ownerA.reserve({
      epoch: 1,
      allocationId: 2,
      generation: 1,
      bytes: 128, // rounds up to 1 page
      expectedLedgerVersion: snapA.version,
    });
    const race2 = ownerB.reserve({
      epoch: 1,
      allocationId: 3,
      generation: 1,
      bytes: 128,
      expectedLedgerVersion: snapB.version,
    });

    assert.equal(race1.ok, true);
    assert.equal(race1.k3, 1);
    assert.equal(race1.usedPages, 4);

    assert.equal(race2.ok, false);
    assert.equal(race2.k3, -1);
    assert.equal(race2.reason, "last-page-race-stale-version");

    // Even with a fresh snapshot, a subsequent reserve fails closed (ceiling full)
    const over = ownerB.reserve({ epoch: 1, allocationId: 4, generation: 1, bytes: 1 });
    assert.equal(over.ok, false);
    assert.equal(over.k3, -1);

    const finalSnap = ownerA.snapshot();
    assert.equal(finalSnap.usedPages, 4);
    assert.equal(finalSnap.ceilingPages, 4);

    ownerA.close();
    ownerB.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Hazard 2: Worker death during bind or wipe quarantines allocation and keeps pages charged", () => {
  const dir = makeTempDir();
  const dbPath = join(dir, "worker-death.sqlite");
  try {
    const owner = openUnifiedAllocationOwner({
      dbPath,
      epoch: 7,
      pageSize: 4096,
      ceilingPages: 10,
      maxSlots: 8,
    });
    assert.equal(owner.ok, true);

    // Case A: Confirmed worker crash during bind (exception thrown)
    const r1 = owner.reserve({ epoch: 7, allocationId: 10, generation: 1, bytes: 5000 }); // 2 pages
    assert.equal(r1.ok, true);
    assert.equal(r1.chargedPages, 2);
    const crashingWorker = {
      bind() {
        throw new Error("SIGSEGV simulated Rust worker crash");
      },
    };
    const b1 = owner.bindWorker({ epoch: 7, allocationId: 10, generation: 1 }, crashingWorker);
    assert.equal(b1.ok, false);
    assert.equal(b1.k3, -1);
    assert.equal(b1.state, UAO_STATE.QUARANTINED);
    assert.equal(b1.usedPages, 2);
    assert.equal(b1.quarantinedPages, 2);

    // Case B: Indeterminate worker disappearance during bind -> UNKNOWN (0), quarantined & charged
    const r2 = owner.reserve({ epoch: 7, allocationId: 11, generation: 1, bytes: 4096 }); // 1 page
    assert.equal(r2.ok, true);
    const vanishedWorker = {
      bind() {
        return { workerAlive: 0, workerExitCode: 0, crashConfirmed: 0, workerBoundEvidence: 0 };
      },
    };
    const b2 = owner.bindWorker({ epoch: 7, allocationId: 11, generation: 1 }, vanishedWorker);
    assert.equal(b2.ok, false);
    assert.equal(b2.k3, 0);
    assert.equal(b2.state, UAO_STATE.QUARANTINED);
    assert.equal(b2.usedPages, 3);
    assert.equal(b2.quarantinedPages, 3);

    // Case C: Confirmed worker death during wipe -> DENY (-1), quarantined & charged
    const r3 = owner.reserve({ epoch: 7, allocationId: 12, generation: 1, bytes: 8192 }); // 2 pages
    assert.equal(r3.ok, true);
    const healthy = makeHealthyWorker();
    const b3 = owner.bindWorker({ epoch: 7, allocationId: 12, generation: 1 }, healthy);
    assert.equal(b3.ok, true);
    const crashOnWipeWorker = {
      wipeAndRelease() {
        return { workerAlive: -1, workerExitCode: 139, crashConfirmed: 1 };
      },
    };
    const w3 = owner.releaseAndWipe({ epoch: 7, allocationId: 12, generation: 1 }, crashOnWipeWorker);
    assert.equal(w3.ok, false);
    assert.equal(w3.k3, -1);
    assert.equal(w3.state, UAO_STATE.QUARANTINED);
    assert.equal(w3.usedPages, 5);
    assert.equal(w3.quarantinedPages, 5);

    // Attempting to refund a quarantined allocation fails closed (-1)
    const retryRefund = owner.releaseAndWipe({ epoch: 7, allocationId: 12, generation: 1 }, healthy);
    assert.equal(retryRefund.ok, false);
    assert.equal(retryRefund.k3, -1);
    assert.equal(retryRefund.usedPages, 5);

    owner.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Hazard 3: Wipe failure or unverified read-back quarantines allocation and never refunds", () => {
  const dir = makeTempDir();
  const dbPath = join(dir, "wipe-failure.sqlite");
  try {
    const owner = openUnifiedAllocationOwner({
      dbPath,
      epoch: 2,
      pageSize: 4096,
      ceilingPages: 10,
      maxSlots: 8,
    });
    const healthy = makeHealthyWorker();

    // Case A: Confirmed wipe failure (-1)
    owner.reserve({ epoch: 2, allocationId: 20, generation: 1, bytes: 4096 * 2 }); // 2 pages
    owner.bindWorker({ epoch: 2, allocationId: 20, generation: 1 }, healthy);
    const failedWipeWorker = {
      wipeAndRelease(frame) {
        return {
          ...healthy.wipeAndRelease(frame),
          wipeExecuted: 1,
          readBackZeroConfirmed: -1, // non-zero byte observed on read-back
        };
      },
    };
    const resA = owner.releaseAndWipe({ epoch: 2, allocationId: 20, generation: 1 }, failedWipeWorker);
    assert.equal(resA.ok, false);
    assert.equal(resA.k3, -1);
    assert.equal(resA.state, UAO_STATE.QUARANTINED);
    assert.equal(resA.usedPages, 2);
    assert.equal(resA.quarantinedPages, 2);

    // Case B: Indeterminate / unverified read-back (0)
    owner.reserve({ epoch: 2, allocationId: 21, generation: 1, bytes: 4096 }); // 1 page
    owner.bindWorker({ epoch: 2, allocationId: 21, generation: 1 }, healthy);
    const unverifiedWipeWorker = {
      wipeAndRelease(frame) {
        return {
          ...healthy.wipeAndRelease(frame),
          wipeExecuted: 1,
          readBackZeroConfirmed: 0, // read-back not performed
        };
      },
    };
    const resB = owner.releaseAndWipe({ epoch: 2, allocationId: 21, generation: 1 }, unverifiedWipeWorker);
    assert.equal(resB.ok, false);
    assert.equal(resB.k3, 0);
    assert.equal(resB.state, UAO_STATE.QUARANTINED);
    assert.equal(resB.usedPages, 3);
    assert.equal(resB.quarantinedPages, 3);

    owner.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Hazard 4: Double refund is strictly denied without crediting pages twice", () => {
  const dir = makeTempDir();
  const dbPath = join(dir, "double-refund.sqlite");
  try {
    const owner = openUnifiedAllocationOwner({
      dbPath,
      epoch: 3,
      pageSize: 4096,
      ceilingPages: 10,
      maxSlots: 8,
    });
    const healthy = makeHealthyWorker();

    // Keep a baseline allocation live so we can verify usedPages never drops below baseline
    owner.reserve({ epoch: 3, allocationId: 1, generation: 1, bytes: 4096 * 3 }); // 3 pages
    owner.bindWorker({ epoch: 3, allocationId: 1, generation: 1 }, healthy);

    // Reserve, bind, and cleanly wipe+refund allocation 2 (2 pages)
    owner.reserve({ epoch: 3, allocationId: 2, generation: 1, bytes: 4096 * 2 }); // +2 => 5 pages
    owner.bindWorker({ epoch: 3, allocationId: 2, generation: 1 }, healthy);
    const firstRefund = owner.releaseAndWipe({ epoch: 3, allocationId: 2, generation: 1 }, healthy);
    assert.equal(firstRefund.ok, true);
    assert.equal(firstRefund.k3, 1);
    assert.equal(firstRefund.state, UAO_STATE.REFUNDED);
    assert.equal(firstRefund.usedPages, 3);

    // Second refund attempt on the same (epoch, allocationId, generation) -> -1
    const secondRefund = owner.releaseAndWipe({ epoch: 3, allocationId: 2, generation: 1 }, healthy);
    assert.equal(secondRefund.ok, false);
    assert.equal(secondRefund.k3, -1);
    assert.equal(secondRefund.reason, "double-refund-denied");
    assert.equal(owner.snapshot().usedPages, 3);

    // Untouched cancel double-refund check
    owner.reserve({ epoch: 3, allocationId: 3, generation: 1, bytes: 4096 }); // +1 => 4 pages
    const cancel1 = owner.cancelUntouched({ epoch: 3, allocationId: 3, generation: 1, untouchedProof: 1 });
    assert.equal(cancel1.ok, true);
    assert.equal(cancel1.usedPages, 3);
    const cancel2 = owner.cancelUntouched({ epoch: 3, allocationId: 3, generation: 1, untouchedProof: 1 });
    assert.equal(cancel2.ok, false);
    assert.equal(cancel2.k3, -1);
    assert.equal(cancel2.reason, "double-refund-denied");
    assert.equal(owner.snapshot().usedPages, 3);

    owner.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Hazard 5: Restart recovery reloads authoritative totals/quarantine and refuses caller totals or tampering", () => {
  const dir = makeTempDir();
  const dbPath = join(dir, "restart-recovery.sqlite");
  try {
    const owner1 = openUnifiedAllocationOwner({
      dbPath,
      epoch: 5,
      pageSize: 4096,
      ceilingPages: 12,
      maxSlots: 8,
    });
    const healthy = makeHealthyWorker();

    // Allocation 1: live (3 pages)
    owner1.reserve({ epoch: 5, allocationId: 1, generation: 1, bytes: 4096 * 3 });
    owner1.bindWorker({ epoch: 5, allocationId: 1, generation: 1 }, healthy);

    // Allocation 2: quarantined from worker death (2 pages)
    owner1.reserve({ epoch: 5, allocationId: 2, generation: 1, bytes: 4096 * 2 });
    owner1.bindWorker(
      { epoch: 5, allocationId: 2, generation: 1 },
      { bind() { return { workerAlive: -1, workerExitCode: 1, crashConfirmed: 1 }; } },
    );

    // Allocation 3: refunded (4 pages -> 0 charged)
    owner1.reserve({ epoch: 5, allocationId: 3, generation: 1, bytes: 4096 * 4 });
    owner1.bindWorker({ epoch: 5, allocationId: 3, generation: 1 }, healthy);
    owner1.releaseAndWipe({ epoch: 5, allocationId: 3, generation: 1 }, healthy);

    const beforeRestart = owner1.snapshot();
    assert.equal(beforeRestart.usedPages, 5); // 3 live + 2 quarantined
    assert.equal(beforeRestart.quarantinedPages, 2);
    assert.equal(beforeRestart.activeSlots, 1);
    owner1.close();

    // Reopen with caller-supplied total -> refused (-1)
    const badRestart = openUnifiedAllocationOwner({ dbPath, usedPages: 0 });
    assert.equal(badRestart.ok, false);
    assert.equal(badRestart.k3, -1);
    assert.equal(badRestart.reason, "caller-supplied-total-rejected");

    // Clean restart reloads exact authoritative state
    const owner2 = openUnifiedAllocationOwner({ dbPath });
    assert.equal(owner2.ok, true);
    assert.equal(owner2.restarted, true);
    const afterRestart = owner2.snapshot();
    assert.equal(afterRestart.usedPages, 5);
    assert.equal(afterRestart.quarantinedPages, 2);
    assert.equal(afterRestart.activeSlots, 1);
    assert.equal(owner2.inspectAllocation(5, 1, 1).state, UAO_STATE.BACKED_LIVE);
    assert.equal(owner2.inspectAllocation(5, 2, 1).state, UAO_STATE.QUARANTINED);
    assert.equal(owner2.inspectAllocation(5, 3, 1).state, UAO_STATE.REFUNDED);

    // Double refund still denied after restart
    const postRestartDbl = owner2.releaseAndWipe({ epoch: 5, allocationId: 3, generation: 1 }, healthy);
    assert.equal(postRestartDbl.ok, false);
    assert.equal(postRestartDbl.k3, -1);
    owner2.close();

    // Tamper directly with durable ledger on disk -> restart fails closed (-1)
    const rawDb = new DatabaseSync(dbPath);
    rawDb.exec("UPDATE ledger_meta SET used_pages = 0 WHERE id = 1;");
    rawDb.close();

    const tamperedRestart = openUnifiedAllocationOwner({ dbPath });
    assert.equal(tamperedRestart.ok, false);
    assert.equal(tamperedRestart.k3, -1);
    assert.equal(tamperedRestart.reason, "ledger-tampered");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Negative controls: caller-supplied totals, invalid page sizes, wrong epoch/tuple", () => {
  const dir = makeTempDir();
  const dbPath = join(dir, "neg-controls.sqlite");
  try {
    // Non-power-of-two page size refused at open
    const badPage = openUnifiedAllocationOwner({
      dbPath: join(dir, "bad-page.sqlite"),
      epoch: 1,
      pageSize: 5000,
      ceilingPages: 10,
      maxSlots: 4,
    });
    assert.equal(badPage.ok, false);
    assert.equal(badPage.k3, -1);

    const owner = openUnifiedAllocationOwner({
      dbPath,
      epoch: 9,
      pageSize: 4096,
      ceilingPages: 10,
      maxSlots: 4,
    });
    assert.equal(owner.ok, true);

    // Caller-supplied totals rejected on reserve
    for (const badField of [
      { used: 0 },
      { usedPages: 0 },
      { total: 0 },
      { runningTotal: 1 },
      { callerTotal: 0 },
      { chargedPages: 1 },
    ]) {
      const r = owner.reserve({ epoch: 9, allocationId: 1, generation: 1, bytes: 4096, ...badField });
      assert.equal(r.ok, false);
      assert.equal(r.k3, -1);
      assert.equal(r.reason, "caller-supplied-total-rejected");
    }

    // Wrong epoch rejected
    const wrongEpoch = owner.reserve({ epoch: 8, allocationId: 1, generation: 1, bytes: 4096 });
    assert.equal(wrongEpoch.ok, false);
    assert.equal(wrongEpoch.k3, -1);

    // Worker tuple mismatch during bind quarantines allocation
    owner.reserve({ epoch: 9, allocationId: 5, generation: 1, bytes: 4096 });
    const badTupleWorker = {
      bind(frame) {
        return {
          workerAlive: 1,
          workerExitCode: 0,
          crashConfirmed: 0,
          workerEpoch: frame.epoch,
          workerAllocationId: frame.allocationId,
          workerGeneration: frame.generation + 1, // stale/wrong generation
          workerBoundEvidence: 1,
        };
      },
    };
    const b = owner.bindWorker({ epoch: 9, allocationId: 5, generation: 1 }, badTupleWorker);
    assert.equal(b.ok, false);
    assert.equal(b.k3, -1);
    assert.equal(b.state, UAO_STATE.QUARANTINED);
    assert.equal(b.usedPages, 1);

    owner.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Live-compiled WASM mutation suite kills all 12 guard-bypass mutants behaviorally", async () => {
  const baseSrc = readFileSync(FUNGI_SRC_URL, "utf8");

  const mutants = [
    {
      id: "M1-bypass-caller-total-charge",
      from: "if callerSuppliedTotalFlag != 0 { return -1 }\n  if pageSize < 4096",
      to: "if callerSuppliedTotalFlag == 999 { return -1 }\n  if pageSize < 4096",
      verify(exp) {
        assert.equal(exp.uaoComputeChargedPages(4096, 4096, 1), -1);
      },
    },
    {
      id: "M2-bypass-power-of-two-page-size",
      from: "if uaoIsPowerOfTwoPageSize(pageSize) != 1 { return -1 }",
      to: "if uaoIsPowerOfTwoPageSize(pageSize) == 999 { return -1 }",
      verify(exp) {
        assert.equal(exp.uaoComputeChargedPages(4096, 6144, 0), -1);
      },
    },
    {
      id: "M3-bypass-epoch-match",
      from: "if epoch != expectedEpoch { return -1 }",
      to: "if epoch == -999 { return -1 }",
      verify(exp) {
        assert.equal(exp.uaoBindTupleK3(2, 10, 1, 1, 10, 1, 1, 10, 1, 1), -1);
      },
    },
    {
      id: "M4-bypass-generation-match",
      from: "if generation != expectedGeneration { return -1 }",
      to: "if generation == -999 { return -1 }",
      verify(exp) {
        assert.equal(exp.uaoBindTupleK3(1, 10, 2, 1, 10, 1, 1, 10, 1, 1), -1);
      },
    },
    {
      id: "M5-bypass-worker-generation-match",
      from: "if workerGeneration != expectedGeneration { return -1 }",
      to: "if workerGeneration == -999 { return -1 }",
      verify(exp) {
        assert.equal(exp.uaoBindTupleK3(1, 10, 1, 1, 10, 1, 1, 10, 2, 1), -1);
      },
    },
    {
      id: "M6-bypass-last-page-version-guard",
      from: "if expectedLedgerVersion != observedLedgerVersion { return -1 }",
      to: "if expectedLedgerVersion == -999 { return -1 }",
      verify(exp) {
        assert.equal(exp.uaoReserveCommitK3(4096, 4096, 0, 3, 4, 1, 2, 1, 8, 1), -1);
      },
    },
    {
      id: "M7-bypass-ceiling-check",
      from: "if reqPages > ceilingPages - ownerUsedPages { return -1 }",
      to: "if reqPages > 999999 { return -1 }",
      verify(exp) {
        assert.equal(exp.uaoReserveCommitK3(4096 * 2, 4096, 0, 3, 4, 1, 1, 1, 8, 1), -1);
      },
    },
    {
      id: "M8-bypass-worker-crash-confirmed",
      from: "if crashConfirmed == 1 { return -1 }",
      to: "if crashConfirmed == 999 { return -1 }",
      verify(exp) {
        assert.equal(exp.uaoWorkerHealthK3(1, 0, 1, 1), -1);
      },
    },
    {
      id: "M9-bypass-worker-indeterminate-unknown",
      from: "if workerAlive != 1 { return 0 }",
      to: "if workerAlive == 999 { return 0 }",
      verify(exp) {
        assert.equal(exp.uaoWorkerHealthK3(0, 0, 0, 1), 0);
      },
    },
    {
      id: "M10-bypass-wipe-readback-guard",
      from: "if readBackZeroConfirmed != 1 { return 0 }",
      to: "if readBackZeroConfirmed == 999 { return 0 }",
      verify(exp) {
        assert.equal(exp.uaoWipeVerifyK3(1, 0, 1, 1, 1), 0);
      },
    },
    {
      id: "M11-bypass-double-refund-flag",
      from: "if alreadyRefundedFlag != 0 { return -1 }",
      to: "if alreadyRefundedFlag == 999 { return -1 }",
      verify(exp) {
        assert.equal(exp.uaoRefundGateK3(3, 1, 1, 1, 0, 1, 4, 0), -1);
      },
    },
    {
      id: "M12-bypass-restart-recomputed-mismatch",
      from: "if recomputedUsedPages != storedUsedPages { return -1 }",
      to: "if recomputedUsedPages == -999 { return -1 }",
      verify(exp) {
        assert.equal(exp.uaoRestartRecoveryK3(1, 5, 0, 10, 2, 0, 4), -1);
      },
    },
  ];

  let killed = 0;
  for (const m of mutants) {
    assert.equal(baseSrc.includes(m.from), true, "Mutant target missing: " + m.id);
    const mutatedSrc = baseSrc.replace(m.from, m.to);
    assert.notEqual(mutatedSrc, baseSrc, "Mutant produced identical source: " + m.id);
    const compiled = await compile(mutatedSrc, m.id + ".fungi");
    let caught = false;
    try {
      m.verify(compiled.exports);
    } catch {
      caught = true;
    }
    assert.equal(caught, true, "Mutant SURVIVED: " + m.id);
    killed += 1;
  }
  assert.equal(killed, 12);
});
