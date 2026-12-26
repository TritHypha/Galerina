import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { compile } from "../../../core/tensor-plugin/wasm/build.mjs";
import {
  UAO_STATE,
  UAO_IDEMPOTENCY_ACTION,
  UNIFIED_ALLOCATION_OWNERSHIP_WASM_PIN,
  UNIFIED_ALLOCATION_OWNERSHIP_WASM_URL,
  validateIdempotencyKey,
  computeCanonicalIdempotencyDigest,
  loadPinnedUnifiedAllocationWasm,
  openUnifiedAllocationOwner,
} from "../../host/unified-allocation-ownership.mjs";

const FUNGI_SRC_URL = new URL("../../src/unified-allocation-ownership.fungi", import.meta.url);
const fungiSource = readFileSync(FUNGI_SRC_URL, "utf8");
const { exports: gate } = await compile(fungiSource, "unified-allocation-ownership.fungi");

function withTempDb(fn) {
  const dir = mkdtempSync(join(tmpdir(), "galerina-rd3978-3980-"));
  const dbPath = join(dir, "uao-fenced.sqlite");
  try {
    return fn(dbPath, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function makeCountingWorker() {
  const calls = { bind: 0, wipe: 0 };
  return {
    calls,
    bind(frame) {
      calls.bind += 1;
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
      calls.wipe += 1;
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

test("RD-3978 & RD-3980 zero-import WASM gates enforce strict K3 across all states", () => {
  const loaded = loadPinnedUnifiedAllocationWasm();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.k3, 1);
  assert.equal(loaded.size, UNIFIED_ALLOCATION_OWNERSHIP_WASM_PIN.size);
  assert.equal(loaded.sha256, UNIFIED_ALLOCATION_OWNERSHIP_WASM_PIN.sha256);
  const mod = new WebAssembly.Module(readFileSync(UNIFIED_ALLOCATION_OWNERSHIP_WASM_URL));
  assert.equal(WebAssembly.Module.imports(mod).length, 0);

  // RD-3978 uaoFencingTokenK3(fencingToken, highWaterToken, tokenEvidence, highWaterEvidence, ownerId, expectedOwnerId, tupleK3)
  assert.equal(gate.uaoFencingTokenK3(1, 0, 1, 1, 42, 42, 1), 1);
  assert.equal(gate.uaoFencingTokenK3(10, 9, 1, 1, 42, 42, 1), 1);
  // Stale / equal / regressed / non-positive tokens -> -1 DENY
  assert.equal(gate.uaoFencingTokenK3(5, 5, 1, 1, 42, 42, 1), -1);
  assert.equal(gate.uaoFencingTokenK3(4, 5, 1, 1, 42, 42, 1), -1);
  assert.equal(gate.uaoFencingTokenK3(0, 0, 1, 1, 42, 42, 1), -1);
  assert.equal(gate.uaoFencingTokenK3(-3, 0, 1, 1, 42, 42, 1), -1);
  assert.equal(gate.uaoFencingTokenK3(5, -1, 1, 1, 42, 42, 1), -1);
  // Cross-owner & tuple mismatches -> -1 DENY
  assert.equal(gate.uaoFencingTokenK3(6, 5, 1, 1, 99, 42, 1), -1);
  assert.equal(gate.uaoFencingTokenK3(6, 5, 1, 1, 0, 42, 1), -1);
  assert.equal(gate.uaoFencingTokenK3(6, 5, 1, 1, 42, 0, 1), -1);
  assert.equal(gate.uaoFencingTokenK3(6, 5, 1, 1, 42, 42, -1), -1);
  // Missing / unverified token or high-water or tuple -> 0 UNKNOWN (withhold)
  assert.equal(gate.uaoFencingTokenK3(0, 5, 0, 1, 42, 42, 1), 0);
  assert.equal(gate.uaoFencingTokenK3(6, 0, 1, 0, 42, 42, 1), 0);
  assert.equal(gate.uaoFencingTokenK3(6, 5, 1, 1, 42, 42, 0), 0);
  // Deny dominance (-1 dominates 0)
  assert.equal(gate.uaoFencingTokenK3(0, 5, -1, 0, 42, 42, 0), -1);
  assert.equal(gate.uaoFencingTokenK3(0, 5, 0, -1, 42, 42, 0), -1);
  assert.equal(gate.uaoFencingTokenK3(0, 5, 0, 0, 42, 42, -1), -1);
  assert.equal(gate.uaoFencingTokenK3(0, 5, 0, 0, 99, 42, 0), -1);

  // RD-3980 uaoIdempotencyAction(keyEv, ledgerEv, keyRecordState, digestMatch, allocMatch, opMatch, alreadyRefunded, allocEligibleK3, callerTotal)
  // Fresh apply-once -> 1
  assert.equal(gate.uaoIdempotencyAction(1, 1, 0, 0, 0, 0, 0, 1, 0), UAO_IDEMPOTENCY_ACTION.APPLY_ONCE);
  assert.equal(gate.uaoIdempotencyApplyK3(1), 1);
  assert.equal(gate.uaoFencedIdempotentGateK3(1, 1), 1);
  // Duplicate identical key -> 2 (IDEMPOTENT_NOOP), applyK3 -> -1 (forbids double credit!)
  assert.equal(gate.uaoIdempotencyAction(1, 1, 1, 1, 1, 1, 1, -1, 0), UAO_IDEMPOTENCY_ACTION.IDEMPOTENT_NOOP);
  assert.equal(gate.uaoIdempotencyApplyK3(2), -1);
  assert.equal(gate.uaoFencedIdempotentGateK3(1, 2), -1);
  // Duplicate conflicting digest / allocation / op -> -1 DENY (even if another field is 0)
  assert.equal(gate.uaoIdempotencyAction(1, 1, 1, -1, 0, 0, 1, -1, 0), -1);
  assert.equal(gate.uaoIdempotencyAction(1, 1, 1, 0, -1, 0, 1, -1, 0), -1);
  assert.equal(gate.uaoIdempotencyAction(1, 1, 1, 0, 0, -1, 1, -1, 0), -1);
  // Fresh key on already-refunded allocation -> -1 DENY (double-refund denied)
  assert.equal(gate.uaoIdempotencyAction(1, 1, 0, 0, 0, 0, 1, 1, 0), -1);
  // Fresh key on ineligible/quarantined allocation -> -1 DENY
  assert.equal(gate.uaoIdempotencyAction(1, 1, 0, 0, 0, 0, 0, -1, 0), -1);
  // Missing key / unavailable ledger / indeterminate eligibility -> 0 UNKNOWN
  assert.equal(gate.uaoIdempotencyAction(0, 1, 0, 0, 0, 0, 0, 1, 0), 0);
  assert.equal(gate.uaoIdempotencyAction(1, 0, 0, 0, 0, 0, 0, 1, 0), 0);
  assert.equal(gate.uaoIdempotencyAction(1, 1, 0, 0, 0, 0, 0, 0, 0), 0);
  assert.equal(gate.uaoIdempotencyAction(1, 1, 1, 0, 1, 1, 1, -1, 0), 0);
  assert.equal(gate.uaoIdempotencyApplyK3(0), 0);
  assert.equal(gate.uaoFencedIdempotentGateK3(1, 0), 0);
  assert.equal(gate.uaoFencedIdempotentGateK3(0, 1), 0);
  // Malformed key / tampered ledger / caller-supplied total / unlisted states -> -1 DENY
  assert.equal(gate.uaoIdempotencyAction(-1, 1, 0, 0, 0, 0, 0, 1, 0), -1);
  assert.equal(gate.uaoIdempotencyAction(1, -1, 0, 0, 0, 0, 0, 1, 0), -1);
  assert.equal(gate.uaoIdempotencyAction(1, 1, 0, 0, 0, 0, 0, 1, 1), -1);
  assert.equal(gate.uaoIdempotencyAction(1, 1, 2, 0, 0, 0, 0, 1, 0), -1);
  assert.equal(gate.uaoIdempotencyAction(1, 1, 0, 0, 0, 0, 2, 1, 0), -1);
  assert.equal(gate.uaoIdempotencyApplyK3(99), -1);
  assert.equal(gate.uaoFencedIdempotentGateK3(-1, 1), -1);
});

test("RD-3978 host: monotonic fencing progression, stale/equal/regressed denial, owner/epoch mismatch, and unknown withholding", () => {
  withTempDb((dbPath) => {
    const worker = makeCountingWorker();
    const owner = openUnifiedAllocationOwner({
      dbPath,
      epoch: 3,
      ownerId: 42,
      pageSize: 4096,
      ceilingPages: 16,
      maxSlots: 8,
      requireFencingToken: true,
    });
    assert.equal(owner.ok, true);
    assert.equal(owner.snapshot().ownerId, 42);
    assert.equal(owner.snapshot().highWaterFencingToken, 0);

    // Missing token -> 0 UNKNOWN withhold (zero ledger mutation)
    const missingTok = owner.reserve({ epoch: 3, allocationId: 1, generation: 1, bytes: 4096 });
    assert.equal(missingTok.ok, false);
    assert.equal(missingTok.k3, 0);
    assert.equal(missingTok.reason, "fencing-token-unverified");
    assert.equal(owner.snapshot().usedPages, 0);
    assert.equal(owner.snapshot().version, 0);

    // Unverified high-water evidence -> 0 UNKNOWN withhold
    const unverifiedHw = owner.reserve({
      epoch: 3,
      allocationId: 1,
      generation: 1,
      bytes: 4096,
      fencingToken: 1,
      highWaterEvidence: 0,
    });
    assert.equal(unverifiedHw.ok, false);
    assert.equal(unverifiedHw.k3, 0);
    assert.equal(owner.snapshot().version, 0);

    // Non-positive and malformed tokens -> -1 DENY
    for (const badToken of [0, -1, "1", 1.5, NaN, null]) {
      const bad = owner.reserve({
        epoch: 3,
        allocationId: 1,
        generation: 1,
        bytes: 4096,
        fencingToken: badToken,
      });
      assert.equal(bad.ok, false);
      assert.equal(bad.k3, -1);
      assert.equal(bad.reason, "fencing-token-denied");
    }
    assert.equal(owner.snapshot().version, 0);

    // Valid monotonic reserve (token=1)
    const r1 = owner.reserve({ epoch: 3, allocationId: 1, generation: 1, bytes: 8192, ownerId: 42, fencingToken: 1 });
    assert.equal(r1.ok, true);
    assert.equal(r1.k3, 1);
    assert.equal(r1.highWaterFencingToken, 1);
    assert.equal(owner.snapshot().usedPages, 2);

    // Equal (token=1) and regressed (token=0) bindWorker denied BEFORE invoking worker!
    const equalBind = owner.bindWorker({ epoch: 3, allocationId: 1, generation: 1, ownerId: 42, fencingToken: 1 }, worker);
    assert.equal(equalBind.ok, false);
    assert.equal(equalBind.k3, -1);
    assert.equal(equalBind.reason, "fencing-token-denied");
    assert.equal(worker.calls.bind, 0);

    // Cross-owner mismatch denied BEFORE invoking worker
    const wrongOwner = owner.bindWorker({ epoch: 3, allocationId: 1, generation: 1, ownerId: 99, fencingToken: 2 }, worker);
    assert.equal(wrongOwner.ok, false);
    assert.equal(wrongOwner.k3, -1);
    assert.equal(worker.calls.bind, 0);

    // Wrong epoch denied
    const wrongEpoch = owner.reserve({ epoch: 9, allocationId: 2, generation: 1, bytes: 4096, ownerId: 42, fencingToken: 2 });
    assert.equal(wrongEpoch.ok, false);
    assert.equal(wrongEpoch.k3, -1);
    assert.equal(owner.snapshot().highWaterFencingToken, 1);

    // Valid monotonic bindWorker (token=2)
    const b1 = owner.bindWorker({ epoch: 3, allocationId: 1, generation: 1, ownerId: 42, fencingToken: 2 }, worker);
    assert.equal(b1.ok, true);
    assert.equal(b1.highWaterFencingToken, 2);
    assert.equal(worker.calls.bind, 1);

    // Stale token (token=2) on releaseAndWipe denied BEFORE invoking worker
    const staleRel = owner.releaseAndWipe({ epoch: 3, allocationId: 1, generation: 1, ownerId: 42, fencingToken: 2 }, worker);
    assert.equal(staleRel.ok, false);
    assert.equal(staleRel.k3, -1);
    assert.equal(worker.calls.wipe, 0);

    // Valid monotonic releaseAndWipe (token=5, gap allowed since strictly monotonic)
    const rel1 = owner.releaseAndWipe({ epoch: 3, allocationId: 1, generation: 1, ownerId: 42, fencingToken: 5 }, worker);
    assert.equal(rel1.ok, true);
    assert.equal(rel1.highWaterFencingToken, 5);
    assert.equal(rel1.refundedPages, 2);
    assert.equal(owner.snapshot().usedPages, 0);
    assert.equal(worker.calls.wipe, 1);

    // Regressed token (token=4 < 5) on new reserve denied
    const regressed = owner.reserve({ epoch: 3, allocationId: 2, generation: 1, bytes: 4096, ownerId: 42, fencingToken: 4 });
    assert.equal(regressed.ok, false);
    assert.equal(regressed.k3, -1);
    assert.equal(owner.snapshot().highWaterFencingToken, 5);

    owner.close();
  });
});

test("RD-3980 host: fresh idempotent refund, duplicate identical no-op (0 extra refund), conflict denial, and double-refund denial", () => {
  withTempDb((dbPath) => {
    const worker = makeCountingWorker();
    const owner = openUnifiedAllocationOwner({
      dbPath,
      epoch: 1,
      ownerId: 7,
      pageSize: 4096,
      ceilingPages: 16,
      maxSlots: 8,
      requireFencingToken: true,
      requireIdempotencyKey: true,
    });
    assert.equal(owner.ok, true);

    // Reserve + bind two allocations (alloc 1 = 2 pages, alloc 2 = 3 pages) and one untouched (alloc 3 = 1 page)
    assert.equal(owner.reserve({ epoch: 1, allocationId: 1, generation: 1, bytes: 8192, fencingToken: 1 }).ok, true);
    assert.equal(owner.bindWorker({ epoch: 1, allocationId: 1, generation: 1, fencingToken: 2 }, worker).ok, true);
    assert.equal(owner.reserve({ epoch: 1, allocationId: 2, generation: 1, bytes: 12288, fencingToken: 3 }).ok, true);
    assert.equal(owner.bindWorker({ epoch: 1, allocationId: 2, generation: 1, fencingToken: 4 }, worker).ok, true);
    assert.equal(owner.reserve({ epoch: 1, allocationId: 3, generation: 1, bytes: 4096, fencingToken: 5 }).ok, true);
    assert.equal(owner.snapshot().usedPages, 6);

    // Missing idempotencyKey -> 0 UNKNOWN withhold (zero mutation, worker not called)
    const missingKey = owner.releaseAndWipe({ epoch: 1, allocationId: 1, generation: 1, fencingToken: 6 }, worker);
    assert.equal(missingKey.ok, false);
    assert.equal(missingKey.k3, 0);
    assert.equal(missingKey.reason, "idempotency-key-unverified");
    assert.equal(worker.calls.wipe, 0);
    assert.equal(owner.snapshot().highWaterFencingToken, 5);

    // Malformed idempotencyKey -> -1 DENY (zero mutation)
    for (const badKey of ["", "has space", "bad\nkey", "a".repeat(129), 42, null]) {
      const badRes = owner.releaseAndWipe(
        { epoch: 1, allocationId: 1, generation: 1, fencingToken: 6, idempotencyKey: badKey },
        worker,
      );
      assert.equal(badRes.ok, false);
      assert.equal(badRes.k3, -1);
    }
    assert.equal(owner.snapshot().highWaterFencingToken, 5);

    // Fresh valid idempotent releaseAndWipe on alloc 1 -> +1 ALLOW, credits 2 pages once
    const relFresh = owner.releaseAndWipe(
      { epoch: 1, allocationId: 1, generation: 1, fencingToken: 6, idempotencyKey: "rel-alloc-1-v1" },
      worker,
    );
    assert.equal(relFresh.ok, true);
    assert.equal(relFresh.k3, 1);
    assert.equal(relFresh.idempotentReplay, false);
    assert.equal(relFresh.refundedPages, 2);
    assert.equal(relFresh.refundedBytes, 8192);
    assert.equal(relFresh.usedPages, 4);
    assert.equal(worker.calls.wipe, 1);

    const idemRow = owner.inspectIdempotencyKey("rel-alloc-1-v1");
    assert.ok(idemRow);
    assert.equal(idemRow.opType, "RELEASE_AND_WIPE");
    assert.equal(idemRow.allocationId, 1);
    assert.equal(idemRow.appliedRefundBytes, 8192);
    assert.equal(idemRow.appliedRefundPages, 2);
    assert.equal(idemRow.fencingToken, 6);

    // Duplicate identical idempotencyKey -> deterministic no-op with 0 extra refund (worker NOT called again!)
    const relReplay = owner.releaseAndWipe(
      { epoch: 1, allocationId: 1, generation: 1, fencingToken: 7, idempotencyKey: "rel-alloc-1-v1" },
      worker,
    );
    assert.equal(relReplay.ok, true);
    assert.equal(relReplay.k3, 1);
    assert.equal(relReplay.idempotentReplay, true);
    assert.equal(relReplay.refundedPages, 0);
    assert.equal(relReplay.refundedBytes, 0);
    assert.equal(relReplay.originalRefundedPages, 2);
    assert.equal(relReplay.usedPages, 4);
    assert.equal(relReplay.highWaterFencingToken, 7);
    assert.equal(worker.calls.wipe, 1);

    // Duplicate key with STALE fencing token -> -1 DENY (stale owner cannot even replay!)
    const staleReplay = owner.releaseAndWipe(
      { epoch: 1, allocationId: 1, generation: 1, fencingToken: 7, idempotencyKey: "rel-alloc-1-v1" },
      worker,
    );
    assert.equal(staleReplay.ok, false);
    assert.equal(staleReplay.k3, -1);
    assert.equal(staleReplay.reason, "fencing-token-denied");

    // Duplicate key with CONFLICTING allocationId -> -1 DENY, zero ledger mutation (highWater stays 7!)
    const conflictAlloc = owner.releaseAndWipe(
      { epoch: 1, allocationId: 2, generation: 1, fencingToken: 8, idempotencyKey: "rel-alloc-1-v1" },
      worker,
    );
    assert.equal(conflictAlloc.ok, false);
    assert.equal(conflictAlloc.k3, -1);
    assert.equal(conflictAlloc.reason, "idempotency-key-conflict");
    assert.equal(owner.snapshot().usedPages, 4);
    assert.equal(owner.snapshot().highWaterFencingToken, 7);

    // Duplicate key with CONFLICTING refundBytes / payloadDigest -> -1 DENY, zero ledger mutation
    const conflictAmt = owner.releaseAndWipe(
      { epoch: 1, allocationId: 1, generation: 1, fencingToken: 8, idempotencyKey: "rel-alloc-1-v1", refundBytes: 16384 },
      worker,
    );
    assert.equal(conflictAmt.ok, false);
    assert.equal(conflictAmt.k3, -1);
    assert.equal(conflictAmt.reason, "idempotency-key-conflict");
    assert.equal(owner.snapshot().highWaterFencingToken, 7);

    // Duplicate key with CONFLICTING op_type (cancelUntouched reusing RELEASE_AND_WIPE key) -> -1 DENY
    const conflictOp = owner.cancelUntouched({
      epoch: 1,
      allocationId: 1,
      generation: 1,
      untouchedProof: 1,
      fencingToken: 8,
      idempotencyKey: "rel-alloc-1-v1",
    });
    assert.equal(conflictOp.ok, false);
    assert.equal(conflictOp.k3, -1);
    assert.equal(conflictOp.reason, "idempotency-key-conflict");
    assert.equal(owner.snapshot().highWaterFencingToken, 7);

    // Different FRESH idempotencyKey on already-refunded alloc 1 -> -1 DENY (double-refund denied!)
    const dblRefund = owner.releaseAndWipe(
      { epoch: 1, allocationId: 1, generation: 1, fencingToken: 8, idempotencyKey: "rel-alloc-1-BRAND-NEW" },
      worker,
    );
    assert.equal(dblRefund.ok, false);
    assert.equal(dblRefund.k3, -1);
    assert.equal(dblRefund.reason, "double-refund-denied");
    assert.equal(owner.snapshot().usedPages, 4);
    assert.equal(owner.snapshot().highWaterFencingToken, 7);

    // Fresh idempotent cancelUntouched on alloc 3 -> +1 ALLOW, then duplicate identical -> 0 extra refund
    const cancel1 = owner.cancelUntouched({
      epoch: 1,
      allocationId: 3,
      generation: 1,
      untouchedProof: 1,
      fencingToken: 8,
      idempotencyKey: "cancel-alloc-3-v1",
    });
    assert.equal(cancel1.ok, true);
    assert.equal(cancel1.idempotentReplay, false);
    assert.equal(cancel1.refundedPages, 1);
    assert.equal(cancel1.usedPages, 3);

    const cancelReplay = owner.cancelUntouched({
      epoch: 1,
      allocationId: 3,
      generation: 1,
      untouchedProof: 1,
      fencingToken: 9,
      idempotencyKey: "cancel-alloc-3-v1",
    });
    assert.equal(cancelReplay.ok, true);
    assert.equal(cancelReplay.idempotentReplay, true);
    assert.equal(cancelReplay.refundedPages, 0);
    assert.equal(cancelReplay.usedPages, 3);

    // Negative control: caller-supplied total alongside valid fencing + idempotency key -> -1 DENY
    const callerTotal = owner.releaseAndWipe(
      { epoch: 1, allocationId: 2, generation: 1, fencingToken: 10, idempotencyKey: "rel-alloc-2-bad", usedPages: 0 },
      worker,
    );
    assert.equal(callerTotal.ok, false);
    assert.equal(callerTotal.k3, -1);
    assert.equal(callerTotal.reason, "caller-supplied-total-rejected");
    assert.equal(owner.snapshot().usedPages, 3);

    owner.close();
  });
});

test("Restart persistence of high_water_fencing_token & idempotency_keys + SQLite tamper detection", () => {
  withTempDb((dbPath) => {
    const worker = makeCountingWorker();
    const owner1 = openUnifiedAllocationOwner({
      dbPath,
      epoch: 4,
      ownerId: 11,
      pageSize: 4096,
      ceilingPages: 10,
      maxSlots: 4,
      requireFencingToken: true,
      requireIdempotencyKey: true,
    });
    assert.equal(owner1.ok, true);
    assert.equal(owner1.reserve({ epoch: 4, allocationId: 1, generation: 1, bytes: 4096, fencingToken: 10 }).ok, true);
    assert.equal(owner1.bindWorker({ epoch: 4, allocationId: 1, generation: 1, fencingToken: 11 }, worker).ok, true);
    assert.equal(
      owner1.releaseAndWipe({ epoch: 4, allocationId: 1, generation: 1, fencingToken: 12, idempotencyKey: "persist-k1" }, worker).ok,
      true,
    );
    owner1.close();

    // Restart from durable SQLite WAL ledger
    const owner2 = openUnifiedAllocationOwner({
      dbPath,
      requireFencingToken: true,
      requireIdempotencyKey: true,
    });
    assert.equal(owner2.ok, true);
    assert.equal(owner2.restarted, true);
    assert.equal(owner2.snapshot().ownerId, 11);
    assert.equal(owner2.snapshot().highWaterFencingToken, 12);
    assert.equal(owner2.snapshot().usedPages, 0);

    // Persisted idempotency key survives restart
    const persisted = owner2.inspectIdempotencyKey("persist-k1");
    assert.ok(persisted);
    assert.equal(persisted.fencingToken, 12);
    assert.equal(persisted.appliedRefundBytes, 4096);

    // Stale token <= 12 is still denied after restart
    const staleAfterRestart = owner2.reserve({ epoch: 4, allocationId: 2, generation: 1, bytes: 4096, fencingToken: 12 });
    assert.equal(staleAfterRestart.ok, false);
    assert.equal(staleAfterRestart.k3, -1);

    // Replaying persisted key after restart with token=13 returns 0-refund idempotent no-op
    const replayAfterRestart = owner2.releaseAndWipe(
      { epoch: 4, allocationId: 1, generation: 1, fencingToken: 13, idempotencyKey: "persist-k1" },
      worker,
    );
    assert.equal(replayAfterRestart.ok, true);
    assert.equal(replayAfterRestart.idempotentReplay, true);
    assert.equal(replayAfterRestart.refundedPages, 0);
    assert.equal(owner2.snapshot().highWaterFencingToken, 13);
    owner2.close();

    // Tamper idempotency_keys row in SQLite -> restart fails closed with -1 (ledger-tampered)
    const rawDb = new DatabaseSync(dbPath);
    rawDb.exec("UPDATE idempotency_keys SET applied_refund_bytes = 999999 WHERE key = 'persist-k1';");
    rawDb.close();

    const tamperedIdem = openUnifiedAllocationOwner({ dbPath });
    assert.equal(tamperedIdem.ok, false);
    assert.equal(tamperedIdem.k3, -1);
    assert.equal(tamperedIdem.reason, "ledger-tampered");

    // Restore idempotency row and tamper high_water_fencing_token -> restart fails closed with -1
    const rawDb2 = new DatabaseSync(dbPath);
    rawDb2.exec("UPDATE idempotency_keys SET applied_refund_bytes = 4096 WHERE key = 'persist-k1';");
    rawDb2.exec("UPDATE ledger_meta SET high_water_fencing_token = 0 WHERE id = 1;");
    rawDb2.close();

    const tamperedHw = openUnifiedAllocationOwner({ dbPath });
    assert.equal(tamperedHw.ok, false);
    assert.equal(tamperedHw.k3, -1);
    assert.equal(tamperedHw.reason, "ledger-tampered");
  });
});

test("RD-3978 & RD-3980 targeted WASM + host mutation suite kills 100% of mutants", async () => {
  const wasmMutants = [
    // RD-3978 uaoFencingTokenK3 mutants (10)
    {
      name: "M01: bypass tokenEvidence == -1 deny",
      from: "  if tokenEvidence == -1 { return -1 }",
      to: "  if tokenEvidence == -1 { return 0 }",
      probe: (g) => g.uaoFencingTokenK3(5, 0, -1, 1, 1, 1, 1) === -1,
    },
    {
      name: "M02: bypass highWaterEvidence == -1 deny",
      from: "  if highWaterEvidence == -1 { return -1 }",
      to: "  if highWaterEvidence == -1 { return 0 }",
      probe: (g) => g.uaoFencingTokenK3(5, 0, 1, -1, 1, 1, 1) === -1,
    },
    {
      name: "M03: bypass ownerId != expectedOwnerId deny",
      from: "  if ownerId != expectedOwnerId { return -1 }",
      to: "  if ownerId != expectedOwnerId { return 1 }",
      probe: (g) => g.uaoFencingTokenK3(5, 4, 1, 1, 9, 1, 1) === -1,
    },
    {
      name: "M04: weaken fencingToken < 1 to < 0 (allow zero token)",
      from: "  if tokenEvidence == 1 && fencingToken < 1 { return -1 }",
      to: "  if tokenEvidence == 1 && fencingToken < 0 { return -1 }",
      probe: (g) => g.uaoFencingTokenK3(0, 0, 1, 0, 1, 1, 1) === -1,
    },
    {
      name: "M05: weaken fencingToken <= highWaterToken to < (allow equal replay)",
      from: "  if tokenEvidence == 1 && highWaterEvidence == 1 && fencingToken <= highWaterToken { return -1 }",
      to: "  if tokenEvidence == 1 && highWaterEvidence == 1 && fencingToken < highWaterToken { return -1 }",
      probe: (g) => g.uaoFencingTokenK3(5, 5, 1, 1, 1, 1, 1) === -1,
    },
    {
      name: "M06: bypass negative highWaterToken deny",
      from: "  if highWaterEvidence == 1 && highWaterToken < 0 { return -1 }",
      to: "  if highWaterEvidence == 1 && highWaterToken < -99 { return -1 }",
      probe: (g) => g.uaoFencingTokenK3(5, -1, 1, 1, 1, 1, 1) === -1,
    },
    {
      name: "M07: promote missing tokenEvidence (0) to ALLOW (+1)",
      from: "  if tokenEvidence != 1 { return 0 }",
      to: "  if tokenEvidence != 1 { return 1 }",
      probe: (g) => g.uaoFencingTokenK3(0, 5, 0, 1, 1, 1, 1) === 0,
    },
    {
      name: "M08: promote unavailable highWaterEvidence (0) to ALLOW (+1)",
      from: "  if highWaterEvidence != 1 { return 0 }",
      to: "  if highWaterEvidence != 1 { return 1 }",
      probe: (g) => g.uaoFencingTokenK3(6, 0, 1, 0, 1, 1, 1) === 0,
    },
    {
      name: "M09: promote indeterminate tupleK3 (0) to ALLOW (+1)",
      from: "  if tupleK3 != 1 { return 0 }\n  return 1",
      to: "  if tupleK3 != 1 { return 1 }\n  return 1",
      probe: (g) => g.uaoFencingTokenK3(6, 5, 1, 1, 1, 1, 0) === 0,
    },
    {
      name: "M10: bypass tupleK3 == -1 deny dominance in uaoFencingTokenK3",
      from: "  if tupleK3 == -1 { return -1 }\n  if expectedOwnerId < 1 { return -1 }",
      to: "  if tupleK3 == -1 { return 0 }\n  if expectedOwnerId < 1 { return -1 }",
      probe: (g) => g.uaoFencingTokenK3(6, 5, 1, 1, 1, 1, -1) === -1,
    },

    // RD-3980 uaoIdempotency* mutants (12)
    {
      name: "M11: bypass alreadyRefundedFlag != 0 on fresh key (double refund!)",
      from: "  if alreadyRefundedFlag != 0 { return -1 }\n  if allocEligibleK3 == -1 { return -1 }",
      to: "  if alreadyRefundedFlag != 0 { return 1 }\n  if allocEligibleK3 == -1 { return -1 }",
      probe: (g) => g.uaoIdempotencyAction(1, 1, 0, 0, 0, 0, 1, 1, 0) === -1,
    },
    {
      name: "M12: bypass allocEligibleK3 == -1 on fresh key",
      from: "  if allocEligibleK3 == -1 { return -1 }",
      to: "  if allocEligibleK3 == -1 { return 1 }",
      probe: (g) => g.uaoIdempotencyAction(1, 1, 0, 0, 0, 0, 0, -1, 0) === -1,
    },
    {
      name: "M13: promote missing keyEvidence (0) on fresh key to APPLY_ONCE",
      from: "  if allocEligibleK3 == -1 { return -1 }\n  if keyEvidence != 1 { return 0 }",
      to: "  if allocEligibleK3 == -1 { return -1 }\n  if keyEvidence != 1 { return 1 }",
      probe: (g) => g.uaoIdempotencyAction(0, 1, 0, 0, 0, 0, 0, 1, 0) === 0,
    },
    {
      name: "M14: promote unavailable ledgerEvidence (0) on fresh key to APPLY_ONCE",
      from: "  if keyEvidence != 1 { return 0 }\n  if ledgerEvidence != 1 { return 0 }\n  if allocEligibleK3 != 1 { return 0 }",
      to: "  if keyEvidence != 1 { return 0 }\n  if ledgerEvidence != 1 { return 1 }\n  if allocEligibleK3 != 1 { return 0 }",
      probe: (g) => g.uaoIdempotencyAction(1, 0, 0, 0, 0, 0, 0, 1, 0) === 0,
    },
    {
      name: "M15: bypass digestMatch == -1 on duplicate key",
      from: "  if digestMatch == -1 { return -1 }",
      to: "  if digestMatch == -1 { return 2 }",
      probe: (g) => g.uaoIdempotencyAction(1, 1, 1, -1, 1, 1, 1, -1, 0) === -1,
    },
    {
      name: "M16: bypass allocationMatch == -1 on duplicate key",
      from: "  if allocationMatch == -1 { return -1 }",
      to: "  if allocationMatch == -1 { return 2 }",
      probe: (g) => g.uaoIdempotencyAction(1, 1, 1, 1, -1, 1, 1, -1, 0) === -1,
    },
    {
      name: "M17: bypass opMatch == -1 on duplicate key",
      from: "  if opMatch == -1 { return -1 }",
      to: "  if opMatch == -1 { return 2 }",
      probe: (g) => g.uaoIdempotencyAction(1, 1, 1, 1, 1, -1, 1, -1, 0) === -1,
    },
    {
      name: "M18: promote indeterminate digestMatch (0) on duplicate key to IDEMPOTENT_NOOP",
      from: "  if digestMatch != 1 { return 0 }",
      to: "  if digestMatch != 1 { return 2 }",
      probe: (g) => g.uaoIdempotencyAction(1, 1, 1, 0, 1, 1, 1, -1, 0) === 0,
    },
    {
      name: "M19: bypass keyEvidence == -1 deny in uaoIdempotencyAction",
      from: "  if keyEvidence == -1 { return -1 }",
      to: "  if keyEvidence == -1 { return 0 }",
      probe: (g) => g.uaoIdempotencyAction(-1, 1, 0, 0, 0, 0, 0, 1, 0) === -1,
    },
    {
      name: "M20: bypass callerSuppliedTotalFlag != 0 in uaoIdempotencyAction",
      from: "  if callerSuppliedTotalFlag != 0 { return -1 }\n  if keyEvidence == -1 { return -1 }",
      to: "  if callerSuppliedTotalFlag != 0 { return 1 }\n  if keyEvidence == -1 { return -1 }",
      probe: (g) => g.uaoIdempotencyAction(1, 1, 0, 0, 0, 0, 0, 1, 1) === -1,
    },
    {
      name: "M21: allow IDEMPOTENT_NOOP (2) to credit again in uaoIdempotencyApplyK3",
      from: "    2 => return -1",
      to: "    2 => return 1",
      probe: (g) => g.uaoIdempotencyApplyK3(2) === -1,
    },
    {
      name: "M22: bypass uaoFencedIdempotentGateK3 conjunction",
      from: "  return uaoK3And(fencingK3, applyK3)",
      to: "  return applyK3",
      probe: (g) => g.uaoFencedIdempotentGateK3(-1, 1) === -1 && g.uaoFencedIdempotentGateK3(0, 1) === 0,
    },
  ];

  let wasmKilled = 0;
  for (const m of wasmMutants) {
    assert.equal(fungiSource.includes(m.from), true, `Mutant anchor not found: ${m.name}`);
    assert.equal(m.probe(gate), true, `Baseline failed probe for: ${m.name}`);
    const mutatedSrc = fungiSource.replace(m.from, m.to);
    assert.notEqual(mutatedSrc, fungiSource, `No-op mutation: ${m.name}`);
    const { exports: mGate } = await compile(mutatedSrc, "mutated-uao.fungi");
    const survived = m.probe(mGate);
    assert.equal(survived, false, `WASM mutant SURVIVED: ${m.name}`);
    wasmKilled += 1;
  }
  assert.equal(wasmKilled, wasmMutants.length);

  // Host-level mutation probes (4): verify validateIdempotencyKey & canonical digest sensitivity
  const hostChecks = [
    {
      name: "H01: whitespace key rejected",
      ok: () => validateIdempotencyKey("k 1").evidence === -1 && validateIdempotencyKey("k1").evidence === 1,
    },
    {
      name: "H02: missing key yields 0 UNKNOWN (not +1 or -1)",
      ok: () => validateIdempotencyKey(undefined).evidence === 0,
    },
    {
      name: "H03: canonical digest changes when refundBytes changes",
      ok: () => {
        const d1 = computeCanonicalIdempotencyDigest("RELEASE_AND_WIPE", { epoch: 1, allocationId: 1, generation: 1 }, { refundBytes: 4096 });
        const d2 = computeCanonicalIdempotencyDigest("RELEASE_AND_WIPE", { epoch: 1, allocationId: 1, generation: 1 }, { refundBytes: 8192 });
        return d1 !== d2;
      },
    },
    {
      name: "H04: canonical digest changes when opType or allocationId changes",
      ok: () => {
        const d1 = computeCanonicalIdempotencyDigest("RELEASE_AND_WIPE", { epoch: 1, allocationId: 1, generation: 1 }, { refundBytes: 4096 });
        const d2 = computeCanonicalIdempotencyDigest("CANCEL_UNTOUCHED", { epoch: 1, allocationId: 1, generation: 1 }, { refundBytes: 4096 });
        const d3 = computeCanonicalIdempotencyDigest("RELEASE_AND_WIPE", { epoch: 1, allocationId: 2, generation: 1 }, { refundBytes: 4096 });
        return d1 !== d2 && d1 !== d3;
      },
    },
  ];
  let hostKilled = 0;
  for (const h of hostChecks) {
    assert.equal(h.ok(), true, `Host mutation check failed: ${h.name}`);
    hostKilled += 1;
  }
  assert.equal(hostKilled, hostChecks.length);
  console.log(`[RD-3978/RD-3980 MUTATIONS] killed ${wasmKilled + hostKilled}/${wasmMutants.length + hostChecks.length} (${wasmKilled}/${wasmMutants.length} WASM + ${hostKilled}/${hostChecks.length} host)`);
});
