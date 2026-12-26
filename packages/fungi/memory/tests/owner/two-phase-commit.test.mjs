import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { compile } from "../../../core/tensor-plugin/wasm/build.mjs";
import {
  TPC_STATE,
  TPC_ACTION,
  TWO_PHASE_COMMIT_WASM_PIN,
  TWO_PHASE_COMMIT_WASM_URL,
  loadPinnedTwoPhaseCommitWasm,
  openTwoPhaseCommit,
} from "../../host/two-phase-commit.mjs";

const FUNGI_SRC_URL = new URL("../../src/two-phase-commit.fungi", import.meta.url);
const HOST_SRC_URL = new URL("../../host/two-phase-commit.mjs", import.meta.url);
const fungiSource = readFileSync(FUNGI_SRC_URL, "utf8");
const hostSource = readFileSync(HOST_SRC_URL, "utf8");
const { exports: gate } = await compile(fungiSource, "two-phase-commit.fungi");

const S = TPC_STATE;
const A = TPC_ACTION;

function withDb(fn) {
  const dir = mkdtempSync(join(tmpdir(), "galerina-rd3977-"));
  const dbPath = join(dir, "tpc.db");
  const opened = [];
  const open = (opts = {}) => {
    const o = openTwoPhaseCommit({ dbPath, ...opts });
    opened.push(o);
    return o;
  };
  try {
    return fn({ dbPath, open, dir });
  } finally {
    for (const o of opened) {
      if (o.coordinator) o.coordinator.close();
    }
    rmSync(dir, { recursive: true, force: true });
  }
}

function tamper(dbPath, sql, ...args) {
  const db = new DatabaseSync(dbPath);
  db.prepare(sql).run(...args);
  db.close();
}

test("RD-3977 pinned zero-import WASM loads with exact size, SHA-256, and 0 imports", async () => {
  const loaded = loadPinnedTwoPhaseCommitWasm();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.k3, 1);
  assert.equal(loaded.size, TWO_PHASE_COMMIT_WASM_PIN.size);
  assert.equal(loaded.sha256, TWO_PHASE_COMMIT_WASM_PIN.sha256);
  const bytes = readFileSync(TWO_PHASE_COMMIT_WASM_URL);
  assert.equal(bytes.length, TWO_PHASE_COMMIT_WASM_PIN.size);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
  const rebuilt = (await compile(fungiSource, "two-phase-commit.fungi")).wasm;
  assert.deepEqual(Buffer.from(rebuilt), bytes);

  const badSize = loadPinnedTwoPhaseCommitWasm(TWO_PHASE_COMMIT_WASM_URL, { ...TWO_PHASE_COMMIT_WASM_PIN, size: TWO_PHASE_COMMIT_WASM_PIN.size + 1 });
  assert.equal(badSize.ok, false);
  assert.equal(badSize.k3, -1);
  const badSha = loadPinnedTwoPhaseCommitWasm(TWO_PHASE_COMMIT_WASM_URL, { ...TWO_PHASE_COMMIT_WASM_PIN, sha256: "0".repeat(64) });
  assert.equal(badSha.ok, false);
  assert.equal(badSha.k3, -1);
});

test("RD-3977 WASM K3 lattice, state validity, and 7x7 transition matrix", () => {
  assert.equal(gate.tpcK3Not(1), -1);
  assert.equal(gate.tpcK3Not(0), 0);
  assert.equal(gate.tpcK3Not(-1), 1);
  assert.equal(gate.tpcK3Not(2), -1);
  for (const a of [-1, 0, 1]) {
    for (const b of [-1, 0, 1]) {
      assert.equal(gate.tpcK3And(a, b), Math.min(a, b));
      assert.equal(gate.tpcK3Or(a, b), Math.max(a, b));
    }
  }
  assert.equal(gate.tpcK3And(0, -1), -1);
  assert.equal(gate.tpcK3And(2, 1), -1);
  assert.equal(gate.tpcCompositeK3(1, 0, -1), -1);
  assert.equal(gate.tpcCompositeK3(1, 0, 1), 0);
  assert.equal(gate.tpcCompositeK3(1, 1, 1), 1);

  for (let s = 0; s <= 6; s += 1) assert.equal(gate.tpcStateValidK3(s), 1);
  assert.equal(gate.tpcStateValidK3(7), -1);
  assert.equal(gate.tpcStateValidK3(-1), -1);
  assert.equal(gate.tpcVoteValidK3(1), 1);
  assert.equal(gate.tpcVoteValidK3(0), 1);
  assert.equal(gate.tpcVoteValidK3(-1), 1);
  assert.equal(gate.tpcVoteValidK3(2), -1);
  assert.equal(gate.tpcDecisionValidK3(4), 1);
  assert.equal(gate.tpcDecisionValidK3(3), -1);

  const allowed = [
    [0, 1], [0, 5], [0, 6],
    [1, 2], [1, 5], [1, 6],
    [2, 3], [2, 4], [2, 5], [2, 6],
    [3, 4], [3, 5], [3, 6],
    [4, 6],
    [5, 6],
  ];
  for (let from = -1; from <= 7; from += 1) {
    for (let to = -1; to <= 7; to += 1) {
      const ok = allowed.some(([f, t]) => f === from && t === to);
      assert.equal(gate.tpcStateTransitionK3(from, to), ok ? 1 : -1, "transition " + from + " -> " + to);
    }
  }
});

test("RD-3977 WASM participant vote, prepare quorum, and decision gates", () => {
  // Vote gate
  assert.equal(gate.tpcParticipantVoteK3(1, 1, 1), 1);
  assert.equal(gate.tpcParticipantVoteK3(1, 1, 0), 0);
  assert.equal(gate.tpcParticipantVoteK3(1, 1, -1), -1);
  assert.equal(gate.tpcParticipantVoteK3(1, -1, 1), 1);
  assert.equal(gate.tpcParticipantVoteK3(1, 0, 1), 0);
  assert.equal(gate.tpcParticipantVoteK3(1, 2, 1), -1);
  assert.equal(gate.tpcParticipantVoteK3(2, 1, 1), -1);
  assert.equal(gate.tpcParticipantVoteK3(0, -1, 1), -1);

  // Quorum: participantCount, yes, no, inDoubt, missing, unreachable, walFlush, fencing, logIntegrity, mismatch
  const q = (...a) => gate.tpcPrepareQuorumGateK3(...a);
  assert.equal(q(3, 3, 0, 0, 0, 0, 1, 1, 1, 0), 1);
  assert.equal(q(1, 1, 0, 0, 0, 0, 1, 1, 1, 0), 1);
  assert.equal(q(3, 2, 1, 0, 0, 0, 1, 1, 1, 0), -1); // NO vote
  assert.equal(q(3, 3, 0, 0, 0, 0, 1, 1, 1, 1), -1); // participant mismatch
  assert.equal(q(3, 3, 0, 0, 0, 0, 1, -1, 1, 0), -1); // stale fencing
  assert.equal(q(3, 3, 0, 0, 0, 0, 1, 1, -1, 0), -1); // corrupted decision log
  assert.equal(q(3, 3, 0, 0, 0, 0, -1, 1, 1, 0), -1); // failed WAL flush
  assert.equal(q(0, 0, 0, 0, 0, 0, 1, 1, 1, 0), -1); // no participants
  assert.equal(q(3, 2, 0, 0, 1, 0, 1, 1, 1, 0), 0); // missing vote
  assert.equal(q(3, 2, 0, 0, 0, 1, 1, 1, 1, 0), 0); // unreachable
  assert.equal(q(3, 2, 0, 1, 0, 0, 1, 1, 1, 0), 0); // in-doubt vote unknown
  assert.equal(q(3, 3, 0, 0, 0, 0, 0, 1, 1, 0), 0); // unverified WAL flush
  assert.equal(q(3, 3, 0, 0, 0, 0, 1, 0, 1, 0), 0); // unverified fencing
  assert.equal(q(3, 3, 0, 0, 0, 0, 1, 1, 0, 0), 0); // unverified log
  assert.equal(q(3, 2, 0, 0, 0, 0, 1, 1, 1, 0), -1); // counts do not add up
  assert.equal(q(3, 4, 0, 0, 0, 0, 1, 1, 1, 0), -1);
  assert.equal(q(3, -1, 0, 0, 0, 0, 1, 1, 1, 0), -1);
  assert.equal(q(3, 3, 0, 0, 0, 0, 2, 1, 1, 0), -1);
  assert.equal(q(3, 3, 0, 0, 0, 0, 1, 1, 1, 2), -1);
  // NO dominates UNKNOWN
  assert.equal(q(3, 1, 1, 0, 1, 0, 0, 1, 1, 0), -1);

  // Commit / abort decision
  assert.equal(gate.tpcCommitDecisionK3(1, 1), 1);
  assert.equal(gate.tpcCommitDecisionK3(2, 1), 1);
  assert.equal(gate.tpcCommitDecisionK3(3, 1), 1);
  assert.equal(gate.tpcCommitDecisionK3(1, 0), 0);
  assert.equal(gate.tpcCommitDecisionK3(3, 0), 0);
  assert.equal(gate.tpcCommitDecisionK3(1, -1), -1);
  assert.equal(gate.tpcCommitDecisionK3(4, 1), -1);
  assert.equal(gate.tpcCommitDecisionK3(5, 1), -1);
  assert.equal(gate.tpcCommitDecisionK3(6, 1), -1);
  assert.equal(gate.tpcCommitDecisionK3(0, 1), -1);
  assert.equal(gate.tpcAbortDecisionK3(3, 1), 1);
  assert.equal(gate.tpcAbortDecisionK3(1, 0), 0);
  assert.equal(gate.tpcAbortDecisionK3(4, 1), -1);
  assert.equal(gate.tpcAbortDecisionK3(6, 1), -1);
  assert.equal(gate.tpcAbortDecisionK3(2, -1), -1);
});

test("RD-3977 WASM in-doubt entry, in-doubt refusal, verified resolution, split-brain, recovery", () => {
  assert.equal(gate.tpcEnterInDoubtK3(2, 1), 1);
  assert.equal(gate.tpcEnterInDoubtK3(2, 0), 0);
  assert.equal(gate.tpcEnterInDoubtK3(2, -1), -1);
  assert.equal(gate.tpcEnterInDoubtK3(1, 1), -1);
  assert.equal(gate.tpcEnterInDoubtK3(3, 1), -1);
  assert.equal(gate.tpcEnterInDoubtK3(4, 1), -1);

  const r = (...a) => gate.tpcInDoubtRefusalK3(...a);
  for (const st of [2, 3]) {
    // unilateral commit / release / mutation withheld (0)
    assert.equal(r(st, A.UNILATERAL_COMMIT, 0, 0, 0, 0, 0, 0), 0);
    assert.equal(r(st, A.UNILATERAL_RELEASE, 0, 0, 0, 0, 0, 0), 0);
    assert.equal(r(st, A.UNILATERAL_MUTATION, 0, 0, 0, 0, 0, 0), 0);
    // heuristic commit / abort denied (-1) even with otherwise valid evidence
    assert.equal(r(st, A.HEURISTIC_COMMIT, 4, 1, 1, 1, 1, 1), -1);
    assert.equal(r(st, A.HEURISTIC_ABORT, 5, 1, 1, 1, 1, 1), -1);
    // verified durable decision resolves
    assert.equal(r(st, A.APPLY_VERIFIED_DECISION, 4, 1, 1, 1, 1, 1), 1);
    assert.equal(r(st, A.APPLY_VERIFIED_DECISION, 5, 1, 1, 1, 1, 1), 1);
    // missing decision record denies
    assert.equal(r(st, A.APPLY_VERIFIED_DECISION, 0, 0, 0, 0, 1, 1), -1);
    // mismatches / corruption / stale epoch deny
    assert.equal(r(st, A.APPLY_VERIFIED_DECISION, 4, 1, -1, 1, 1, 1), -1);
    assert.equal(r(st, A.APPLY_VERIFIED_DECISION, 4, 1, 1, -1, 1, 1), -1);
    assert.equal(r(st, A.APPLY_VERIFIED_DECISION, 4, 1, 1, 1, -1, 1), -1);
    assert.equal(r(st, A.APPLY_VERIFIED_DECISION, 4, 1, 1, 1, 1, -1), -1);
    assert.equal(r(st, A.APPLY_VERIFIED_DECISION, 4, -1, 1, 1, 1, 1), -1);
    // unknown evidence withholds
    assert.equal(r(st, A.APPLY_VERIFIED_DECISION, 4, 0, 1, 1, 1, 1), 0);
    assert.equal(r(st, A.APPLY_VERIFIED_DECISION, 4, 1, 0, 1, 1, 1), 0);
    assert.equal(r(st, A.APPLY_VERIFIED_DECISION, 4, 1, 1, 0, 1, 1), 0);
    assert.equal(r(st, A.APPLY_VERIFIED_DECISION, 4, 1, 1, 1, 0, 1), 0);
    assert.equal(r(st, A.APPLY_VERIFIED_DECISION, 4, 1, 1, 1, 1, 0), 0);
    assert.equal(r(st, 6, 4, 1, 1, 1, 1, 1), -1);
    assert.equal(r(st, -1, 4, 1, 1, 1, 1, 1), -1);
  }
  for (const st of [0, 1, 4, 5, 6]) {
    assert.equal(r(st, A.APPLY_VERIFIED_DECISION, 4, 1, 1, 1, 1, 1), -1);
  }
  assert.equal(r(7, A.UNILATERAL_COMMIT, 0, 0, 0, 0, 0, 0), -1);

  // Split-brain
  const c = (...a) => gate.tpcConflictDecisionK3(...a);
  assert.equal(c(0, 4, 1, 1), 1);
  assert.equal(c(0, 5, 1, 1), 1);
  assert.equal(c(4, 4, 1, 1), 1);
  assert.equal(c(5, 5, 2, 2), 1);
  assert.equal(c(4, 5, 1, 1), -1);
  assert.equal(c(5, 4, 1, 1), -1);
  assert.equal(c(4, 4, 1, 2), -1);
  assert.equal(c(5, 5, 2, 1), -1);
  assert.equal(c(4, 0, 1, 1), -1);
  assert.equal(c(3, 4, 1, 1), -1);
  assert.equal(c(0, 4, 0, 1), -1);

  // Recovery
  for (const st of [0, 1, 2, 3, 4, 5, 6]) assert.equal(gate.tpcRecoveryRestoreK3(st, 1, 1, 1), 1);
  assert.equal(gate.tpcRecoveryRestoreK3(3, -1, 1, 1), -1);
  assert.equal(gate.tpcRecoveryRestoreK3(4, 1, -1, 1), -1);
  assert.equal(gate.tpcRecoveryRestoreK3(5, 1, 1, -1), -1);
  assert.equal(gate.tpcRecoveryRestoreK3(3, 0, 1, 1), 0);
  assert.equal(gate.tpcRecoveryRestoreK3(3, 1, 0, 1), 0);
  assert.equal(gate.tpcRecoveryRestoreK3(3, 1, 1, 0), 0);
  assert.equal(gate.tpcRecoveryRestoreK3(7, 1, 1, 1), -1);
});

test("RD-3977 host lifecycle: clean prepare->commit and NO-vote->abort", () => {
  withDb(({ open }) => {
    const c = open().coordinator;
    const b = c.beginTransaction({ txId: 1, participantIds: [10, 11, 12] });
    assert.equal(b.k3, 1);
    assert.equal(b.fencingToken, 1);
    assert.equal(c.beginTransaction({ txId: 1, participantIds: [1] }).k3, -1);
    assert.equal(c.voteParticipant({ txId: 1, participantId: 10, vote: 1 }).state, S.PREPARED_YES);
    assert.equal(c.voteParticipant({ txId: 1, participantId: 10, vote: 1 }).k3, -1);
    assert.equal(c.voteParticipant({ txId: 1, participantId: 11, vote: 1, prepareWalFlushEvidence: 0 }).k3, 0);
    const early = c.decide({ txId: 1 });
    assert.equal(early.k3, 0);
    assert.equal(early.reason, "COMMIT_WITHHELD_UNKNOWN");
    assert.equal(c.inspect(1).state, S.PREPARING);
    assert.equal(c.voteParticipant({ txId: 1, participantId: 11, vote: 1 }).k3, 1);
    assert.equal(c.voteParticipant({ txId: 1, participantId: 12, vote: 1 }).k3, 1);
    assert.equal(c.decide({ txId: 1, unreachableParticipantIds: [12] }).k3, 0);
    const done = c.decide({ txId: 1 });
    assert.equal(done.k3, 1);
    assert.equal(done.state, S.COMMITTED);
    const ins = c.inspect(1);
    assert.equal(ins.state, S.COMMITTED);
    for (const p of ins.participants) assert.equal(p.state, S.COMMITTED);
    assert.equal(c.mutate({ txId: 1 }).k3, 1);
    assert.equal(c.inspect(1).mutationCount, 1);
    assert.equal(c.applyCoordinatorDecision({ txId: 1, decision: S.COMMITTED }).reason, "IDEMPOTENT_REPLAY");

    // NO vote -> abort
    const b2 = c.beginTransaction({ txId: 2, participantIds: [20, 21] });
    assert.equal(b2.fencingToken, 2);
    assert.equal(c.voteParticipant({ txId: 2, participantId: 20, vote: 1 }).k3, 1);
    assert.equal(c.voteParticipant({ txId: 2, participantId: 21, vote: -1 }).reason, "VOTED_NO");
    const ab = c.decide({ txId: 2 });
    assert.equal(ab.k3, -1);
    assert.equal(ab.state, S.ABORTED);
    assert.equal(c.inspect(2).state, S.ABORTED);
    assert.equal(c.mutate({ txId: 2 }).k3, -1);

    // stale fencing token -> deny, no state change
    c.beginTransaction({ txId: 3, participantIds: [30] });
    c.voteParticipant({ txId: 3, participantId: 30, vote: 1 });
    const stale = c.decide({ txId: 3, fencingToken: 99 });
    assert.equal(stale.k3, -1);
    assert.equal(c.inspect(3).state, S.PREPARING);
    assert.equal(c.decide({ txId: 3, walPrepareFlushEvidence: 0 }).k3, 0);
    assert.equal(c.decide({ txId: 3 }).k3, 1);
  });
});

test("RD-3977 host coordinator crash after prepare -> IN_DOUBT refusal, restart recovery, verified resolution", () => {
  withDb(({ open, dbPath }) => {
    let o = open();
    let c = o.coordinator;
    c.beginTransaction({ txId: 7, participantIds: [1, 2] });
    c.voteParticipant({ txId: 7, participantId: 1, vote: 1 });
    c.voteParticipant({ txId: 7, participantId: 2, vote: 1 });
    assert.equal(c.coordinatorLost({ txId: 7, coordinatorLostEvidence: 0 }).k3, 0);
    assert.equal(c.inspect(7).state, S.PREPARING);
    const lost = c.coordinatorLost({ txId: 7 });
    assert.equal(lost.k3, 1);
    assert.equal(lost.state, S.IN_DOUBT);
    assert.equal(lost.inDoubtParticipants, 2);

    for (const action of [A.UNILATERAL_COMMIT, A.UNILATERAL_RELEASE, A.UNILATERAL_MUTATION]) {
      const res = c.participantAction({ txId: 7, participantId: 1, action });
      assert.equal(res.k3, 0);
      assert.equal(res.state, S.IN_DOUBT);
    }
    assert.equal(c.participantAction({ txId: 7, participantId: 1, action: A.HEURISTIC_COMMIT }).k3, -1);
    assert.equal(c.participantAction({ txId: 7, participantId: 2, action: A.HEURISTIC_ABORT }).k3, -1);
    const m = c.mutate({ txId: 7 });
    assert.equal(m.k3, 0);
    assert.equal(m.mutationCount, 0);
    const none = c.participantAction({ txId: 7, participantId: 1, action: A.APPLY_VERIFIED_DECISION });
    assert.equal(none.k3, -1);
    assert.equal(none.reason, "NO_DURABLE_COORDINATOR_DECISION");
    assert.equal(c.inspect(7).state, S.IN_DOUBT);
    c.close();

    // Restart: IN_DOUBT restored deterministically from the durable log
    o = open();
    assert.equal(o.ok, true);
    c = o.coordinator;
    const rec = c.recover();
    assert.equal(rec.k3, 1);
    assert.equal(rec.transactions.length, 1);
    assert.equal(rec.transactions[0].state, S.IN_DOUBT);
    for (const p of rec.transactions[0].participants) assert.equal(p.state, S.IN_DOUBT);
    assert.equal(c.participantAction({ txId: 7, participantId: 1, action: A.HEURISTIC_COMMIT }).k3, -1);

    // Coordinator recovers and writes the durable verdict
    const dec = c.decide({ txId: 7 });
    assert.equal(dec.k3, 1);
    assert.equal(dec.state, S.COMMITTED);
    c.close();

    o = open();
    c = o.coordinator;
    assert.equal(c.recover().transactions[0].state, S.COMMITTED);
    assert.equal(c.inspect(7).participants[0].state, S.COMMITTED);
    assert.equal(c.applyCoordinatorDecision({ txId: 7, decision: S.COMMITTED }).k3, 1);
    void dbPath;
  });
});

test("RD-3977 host participant resolves IN_DOUBT only from verified durable decision with matching tx, epoch, fencing", () => {
  withDb(({ open }) => {
    const c = open().coordinator;
    c.beginTransaction({ txId: 5, participantIds: [1, 2] });
    c.voteParticipant({ txId: 5, participantId: 1, vote: 1 });
    c.voteParticipant({ txId: 5, participantId: 2, vote: -1 });
    c.coordinatorLost({ txId: 5 });
    assert.equal(c.inspect(5).participants[0].state, S.IN_DOUBT);
    // NO vote forces abort verdict
    const dec = c.decide({ txId: 5 });
    assert.equal(dec.state, S.ABORTED);
    assert.equal(c.recover().transactions[0].state, S.ABORTED);
  });

  withDb(({ open }) => {
    const c = open().coordinator;
    // Simulate a participant left IN_DOUBT while the coordinator decision is durable:
    // participant 2 never applies; coordinator decide applies to all, so check apply path via forged claims instead.
    c.beginTransaction({ txId: 6, participantIds: [1] });
    c.voteParticipant({ txId: 6, participantId: 1, vote: 1 });
    c.coordinatorLost({ txId: 6 });
    assert.equal(c.participantAction({ txId: 6, participantId: 1, action: A.APPLY_VERIFIED_DECISION, decision: S.COMMITTED }).k3, -1);
    assert.equal(c.inspect(6).state, S.IN_DOUBT);
  });
});

test("RD-3977 host split-brain conflicting decisions -> DENY and TAINTED_DENY quarantine; epoch conflict", () => {
  withDb(({ open }) => {
    const c = open().coordinator;
    c.beginTransaction({ txId: 1, participantIds: [1, 2] });
    c.voteParticipant({ txId: 1, participantId: 1, vote: 1 });
    c.voteParticipant({ txId: 1, participantId: 2, vote: 1 });
    assert.equal(c.decide({ txId: 1 }).state, S.COMMITTED);
    const conflict = c.applyCoordinatorDecision({ txId: 1, decision: S.ABORTED });
    assert.equal(conflict.k3, -1);
    assert.equal(conflict.state, S.TAINTED_DENY);
    const ins = c.inspect(1);
    assert.equal(ins.state, S.TAINTED_DENY);
    for (const p of ins.participants) assert.equal(p.state, S.TAINTED_DENY);
    assert.equal(c.decide({ txId: 1 }).k3, -1);
    assert.equal(c.mutate({ txId: 1 }).k3, -1);
    assert.equal(c.applyCoordinatorDecision({ txId: 1, decision: S.COMMITTED }).k3, -1);
    assert.equal(c.participantAction({ txId: 1, participantId: 1, action: A.UNILATERAL_COMMIT }).k3, -1);
    const rec = c.recover();
    assert.equal(rec.k3, 1);
    assert.equal(rec.transactions[0].state, S.TAINTED_DENY);
  });

  withDb(({ open }) => {
    const c = open().coordinator;
    c.beginTransaction({ txId: 1, participantIds: [1] });
    c.voteParticipant({ txId: 1, participantId: 1, vote: -1 });
    assert.equal(c.decide({ txId: 1 }).state, S.ABORTED);
    assert.equal(c.advanceCoordinatorEpoch().coordinatorEpoch, 2);
    const replay = c.applyCoordinatorDecision({ txId: 1, decision: S.ABORTED, epoch: 2 });
    assert.equal(replay.k3, -1);
    assert.equal(c.inspect(1).state, S.TAINTED_DENY);
  });
});

test("RD-3977 host tamper detection on rows, participants, and hash-chained decision log", () => {
  const cases = [
    ["UPDATE tpc_transactions SET state = 4 WHERE tx_id = 1", "TX_ROW_TAMPERED"],
    ["UPDATE tpc_participants SET state = 4 WHERE tx_id = 1", "PARTICIPANT_ROW_TAMPERED"],
    ["UPDATE tpc_decision_log SET record_kind = 'DECISION' WHERE seq = 2", "DECISION_LOG_CHAIN_TAMPERED"],
    ["DELETE FROM tpc_decision_log WHERE seq = (SELECT MAX(seq) FROM tpc_decision_log)", "DECISION_LOG_TRUNCATED"],
    ["UPDATE tpc_meta SET high_water_fencing_token = 50 WHERE id = 1", "META_TAMPERED"],
  ];
  for (const [sql, reason] of cases) {
    withDb(({ open, dbPath }) => {
      let o = open();
      const c = o.coordinator;
      c.beginTransaction({ txId: 1, participantIds: [1, 2] });
      c.voteParticipant({ txId: 1, participantId: 1, vote: 1 });
      c.voteParticipant({ txId: 1, participantId: 2, vote: 1 });
      c.coordinatorLost({ txId: 1 });
      c.close();
      tamper(dbPath, sql);
      o = open();
      assert.equal(o.ok, false, sql);
      assert.equal(o.k3, -1, sql);
      assert.equal(o.reason, reason, sql);
      if (o.coordinator) {
        assert.equal(o.coordinator.decide({ txId: 1 }).k3, -1);
        assert.equal(o.coordinator.recover().k3, -1);
      }
    });
  }
});

test("RD-3977 host adapter static hygiene: zero packages-ts imports, zero regexes, zero Set/Map", () => {
  assert.equal(hostSource.includes("packages-ts"), false);
  assert.equal(hostSource.includes("new RegExp"), false);
  assert.equal(hostSource.includes("new Set("), false);
  assert.equal(hostSource.includes("new Map("), false);
  for (const bad of ["elseif", "else if", "elif ", "try {", "catch", "throw", "NULL", "NaN"]) {
    assert.equal(fungiSource.includes(bad), false, "forbidden token in .fungi: " + bad);
  }
});

test("RD-3977 targeted mutation kills: live-compiled WASM mutants + host bypass mutants (100% kill)", async () => {
  const wasmMutants = [
    {
      name: "M01_allow_in_doubt_heuristic_commit",
      find: "  if participantState == 3 && actionKind == 3 { return -1 }",
      replace: "  if participantState == 3 && actionKind == 3 { return 1 }",
      kill: (m) => assert.equal(m.tpcInDoubtRefusalK3(3, 3, 4, 1, 1, 1, 1, 1), -1),
    },
    {
      name: "M02_allow_in_doubt_heuristic_abort",
      find: "  if participantState == 3 && actionKind == 4 { return -1 }",
      replace: "  if participantState == 3 && actionKind == 4 { return 1 }",
      kill: (m) => assert.equal(m.tpcInDoubtRefusalK3(3, 4, 5, 1, 1, 1, 1, 1), -1),
    },
    {
      name: "M03_unilateral_commit_allowed_in_doubt",
      find: "    0 => return 0\n    1 => return 0\n    2 => return 0",
      replace: "    0 => return 1\n    1 => return 0\n    2 => return 0",
      kill: (m) => assert.equal(m.tpcInDoubtRefusalK3(3, 0, 0, 0, 0, 0, 0, 0), 0),
    },
    {
      name: "M04_quorum_ignores_no_vote",
      find: "  if noCount > 0 { return -1 }",
      replace: "  if noCount > 99 { return -1 }",
      kill: (m) => assert.equal(m.tpcPrepareQuorumGateK3(3, 2, 1, 0, 0, 0, 1, 1, 1, 0), -1),
    },
    {
      name: "M05_quorum_ignores_stale_fencing",
      find: "  if fencingEpochEvidence == -1 { return -1 }",
      replace: "  if fencingEpochEvidence == -9 { return -1 }",
      kill: (m) => assert.equal(m.tpcPrepareQuorumGateK3(3, 3, 0, 0, 0, 0, 1, -1, 1, 0), -1),
    },
    {
      name: "M06_quorum_ignores_corrupt_log",
      find: "  if decisionLogIntegrity == -1 { return -1 }",
      replace: "  if decisionLogIntegrity == -9 { return -1 }",
      kill: (m) => assert.equal(m.tpcPrepareQuorumGateK3(3, 3, 0, 0, 0, 0, 1, 1, -1, 0), -1),
    },
    {
      name: "M07_quorum_ignores_participant_mismatch",
      find: "  if participantMismatch == 1 { return -1 }",
      replace: "  if participantMismatch == 9 { return -1 }",
      kill: (m) => assert.equal(m.tpcPrepareQuorumGateK3(3, 3, 0, 0, 0, 0, 1, 1, 1, 1), -1),
    },
    {
      name: "M08_quorum_allows_unverified_wal_flush",
      find: "  if walPrepareFlushEvidence != 1 { return 0 }",
      replace: "  if walPrepareFlushEvidence != 1 { return 1 }",
      kill: (m) => assert.equal(m.tpcPrepareQuorumGateK3(3, 3, 0, 0, 0, 0, 0, 1, 1, 0), 0),
    },
    {
      name: "M09_quorum_allows_incomplete_yes_set",
      find: "  if yesCount != participantCount { return 0 }",
      replace: "  if yesCount != participantCount { return 1 }",
      kill: (m) => assert.equal(m.tpcPrepareQuorumGateK3(3, 2, 0, 0, 1, 0, 1, 1, 1, 0), 0),
    },
    {
      name: "M10_conflict_commit_then_abort_allowed",
      find: "  if appliedDecision != incomingDecision { return -1 }",
      replace: "  if appliedDecision != incomingDecision { return 1 }",
      kill: (m) => assert.equal(m.tpcConflictDecisionK3(4, 5, 1, 1), -1),
    },
    {
      name: "M11_conflict_epoch_replay_allowed",
      find: "  if appliedEpoch != incomingEpoch { return -1 }",
      replace: "  if appliedEpoch != incomingEpoch { return 1 }",
      kill: (m) => assert.equal(m.tpcConflictDecisionK3(4, 4, 1, 2), -1),
    },
    {
      name: "M12_resolution_ignores_txid_mismatch",
      find: "  if txIdMatch == -1 { return -1 }",
      replace: "  if txIdMatch == -9 { return -1 }",
      kill: (m) => assert.equal(m.tpcInDoubtRefusalK3(3, 5, 4, 1, -1, 1, 1, 1), -1),
    },
    {
      name: "M13_resolution_ignores_stale_epoch",
      find: "  if fencingEpochValid == -1 { return -1 }",
      replace: "  if fencingEpochValid == -9 { return -1 }",
      kill: (m) => assert.equal(m.tpcInDoubtRefusalK3(3, 5, 4, 1, 1, 1, 1, -1), -1),
    },
    {
      name: "M14_resolution_ignores_wal_corruption",
      find: "  if walIntegrity == -1 { return -1 }\n  if fencingEpochValid == -1 { return -1 }",
      replace: "  if walIntegrity == -9 { return -1 }\n  if fencingEpochValid == -1 { return -1 }",
      kill: (m) => assert.equal(m.tpcInDoubtRefusalK3(3, 5, 4, 1, 1, 1, -1, 1), -1),
    },
    {
      name: "M15_recovery_ignores_chain_tamper",
      find: "  if chainIntegrity == -1 { return -1 }",
      replace: "  if chainIntegrity == -9 { return -1 }",
      kill: (m) => assert.equal(m.tpcRecoveryRestoreK3(3, 1, -1, 1), -1),
    },
    {
      name: "M16_tainted_state_escapes",
      find: "    6 => return -1\n    _ => return -1\n  }\n}\n\npure flow tpcParticipantVoteK3",
      replace: "    6 => return 1\n    _ => return -1\n  }\n}\n\npure flow tpcParticipantVoteK3",
      kill: (m) => assert.equal(m.tpcStateTransitionK3(6, 6), -1),
    },
    {
      name: "M17_committed_to_aborted_allowed",
      find: "pure flow tpcTransitionFromTerminalK3(toState: Int) -> Int",
      replace: "pure flow tpcTransitionFromTerminalK3(toState: Int) -> Int",
      kill: () => {},
      skip: true,
    },
    {
      name: "M18_k3_and_loses_deny_dominance",
      find: "  if a == -1 { return -1 }\n  if b == -1 { return -1 }",
      replace: "  if a == 0 { return 0 }\n  if a == -1 { return -1 }\n  if b == -1 { return -1 }",
      kill: (m) => assert.equal(m.tpcK3And(0, -1), -1),
    },
    {
      name: "M19_enter_in_doubt_from_preparing",
      find: "  if participantState != 2 { return -1 }\n  if coordinatorLostEvidence == -1 { return -1 }",
      replace: "  if participantState == 9 { return -1 }\n  if coordinatorLostEvidence == -1 { return -1 }",
      kill: (m) => assert.equal(m.tpcEnterInDoubtK3(1, 1), -1),
    },
    {
      name: "M20_yes_vote_without_flush_recorded",
      find: "  if vote == 1 && prepareWalFlushEvidence != 1 { return 0 }",
      replace: "  if vote == 1 && prepareWalFlushEvidence != 1 { return 1 }",
      kill: (m) => assert.equal(m.tpcParticipantVoteK3(1, 1, 0), 0),
    },
  ].filter((m) => !m.skip).map((m) => ({ ...m, find: m.find.split("\\n").join("\n"), replace: m.replace.split("\\n").join("\n") }));

  // M17: COMMITTED -> ABORTED must stay denied
  wasmMutants.push({
    name: "M17_committed_to_aborted_allowed",
    find: "  match toState {\n    6 => return 1\n    _ => return -1\n  }".split("\\n").join("\n"),
    replace: "  match toState {\n    5 => return 1\n    6 => return 1\n    _ => return -1\n  }".split("\\n").join("\n"),
    kill: (m) => assert.equal(m.tpcStateTransitionK3(4, 5), -1),
  });

  let wasmKilled = 0;
  for (const mut of wasmMutants) {
    assert.equal(fungiSource.includes(mut.find), true, "mutant target missing: " + mut.name);
    const mutatedSrc = fungiSource.replace(mut.find, mut.replace);
    assert.notEqual(mutatedSrc, fungiSource);
    const { exports: mutatedGate } = await compile(mutatedSrc, mut.name + ".fungi");
    let survived = false;
    try {
      mut.kill(mutatedGate);
      survived = true;
    } catch {
      wasmKilled += 1;
    }
    assert.equal(survived, false, "WASM mutant survived: " + mut.name);
  }
  assert.equal(wasmKilled, wasmMutants.length);

  // Host bypass mutants: mutate host source, load it, and require the lifecycle assertion to fail.
  const hostMutants = [
    {
      name: "H01_integrity_guard_bypassed",
      find: "    const v = verifyIntegrity(db, gate);\n    if (v.k3 !== 1) return out(v.k3 === 0 ? 0 : -1, v.reason);",
      run: (mod, dbPath) => {
        let o = mod.openTwoPhaseCommit({ dbPath });
        o.coordinator.beginTransaction({ txId: 1, participantIds: [1] });
        o.coordinator.voteParticipant({ txId: 1, participantId: 1, vote: 1 });
        o.coordinator.close();
        tamper(dbPath, "UPDATE tpc_transactions SET mutation_count = 9 WHERE tx_id = 1");
        o = mod.openTwoPhaseCommit({ dbPath });
        assert.equal(o.coordinator.decide({ txId: 1 }).k3, -1);
        o.coordinator.close();
      },
    },
    {
      name: "H02_chain_check_bypassed",
      find: "    if (rec.seq !== expectedSeq || rec.prev_hash !== prev || rec.record_hash !== computeLogHash(rec)) {",
      replace: "    if (rec.seq !== expectedSeq) {",
      run: (mod, dbPath) => {
        let o = mod.openTwoPhaseCommit({ dbPath });
        o.coordinator.beginTransaction({ txId: 1, participantIds: [1] });
        o.coordinator.close();
        tamper(dbPath, "UPDATE tpc_decision_log SET record_kind = 'X' WHERE seq = 1");
        o = mod.openTwoPhaseCommit({ dbPath });
        assert.equal(o.ok, false);
        assert.equal(o.k3, -1);
        o.coordinator.close();
      },
    },
    {
      name: "H03_heuristic_refusal_bypassed",
      find: "        return out(k3 === 0 ? 0 : -1, k3 === 0 ? \"IN_DOUBT_UNILATERAL_WITHHELD\" : \"HEURISTIC_OR_INVALID_ACTION_DENIED\", {",
      replace: "        return out(1, \"BYPASS\", {",
      run: (mod, dbPath) => {
        const o = mod.openTwoPhaseCommit({ dbPath });
        const c = o.coordinator;
        c.beginTransaction({ txId: 1, participantIds: [1] });
        c.voteParticipant({ txId: 1, participantId: 1, vote: 1 });
        c.coordinatorLost({ txId: 1 });
        assert.equal(c.participantAction({ txId: 1, participantId: 1, action: 3 }).k3, -1);
        c.close();
      },
    },
    {
      name: "H04_conflict_quarantine_bypassed",
      find: "      if (conflict !== 1) {\n        taintTx(tx, \"CONFLICTING_DECISION\");",
      replace: "      if (conflict === 99) {\n        taintTx(tx, \"CONFLICTING_DECISION\");",
      run: (mod, dbPath) => {
        const o = mod.openTwoPhaseCommit({ dbPath });
        const c = o.coordinator;
        c.beginTransaction({ txId: 1, participantIds: [1] });
        c.voteParticipant({ txId: 1, participantId: 1, vote: 1 });
        c.decide({ txId: 1 });
        assert.equal(c.applyCoordinatorDecision({ txId: 1, decision: 5 }).k3, -1);
        assert.equal(c.inspect(1).state, 6);
        c.close();
      },
    },
    {
      name: "H05_stale_fencing_bypassed",
      find: "    if (token !== tx.fencing_token) return -1;",
      replace: "    if (token === -99) return -1;",
      run: (mod, dbPath) => {
        const o = mod.openTwoPhaseCommit({ dbPath });
        const c = o.coordinator;
        c.beginTransaction({ txId: 1, participantIds: [1] });
        c.voteParticipant({ txId: 1, participantId: 1, vote: 1 });
        assert.notEqual(c.decide({ txId: 1, fencingToken: 42 }).k3, 1);
        assert.notEqual(c.inspect(1).state, 4);
        c.close();
      },
    },
    {
      name: "H06_in_doubt_mutation_bypassed",
      find: "        return out(k3 === 0 ? 0 : -1, \"IN_DOUBT_MUTATION_WITHHELD\", { state: tx.state, mutationCount: tx.mutation_count });",
      replace: "        return out(1, \"BYPASS\", { state: tx.state, mutationCount: tx.mutation_count });",
      run: (mod, dbPath) => {
        const o = mod.openTwoPhaseCommit({ dbPath });
        const c = o.coordinator;
        c.beginTransaction({ txId: 1, participantIds: [1] });
        c.voteParticipant({ txId: 1, participantId: 1, vote: 1 });
        c.coordinatorLost({ txId: 1 });
        assert.equal(c.mutate({ txId: 1 }).k3, 0);
        c.close();
      },
    },
  ];

  const unesc = (s) => s.split("\\n").join("\n").split('\\"').join('"');
  let hostKilled = 0;
  const dir = mkdtempSync(join(tmpdir(), "galerina-rd3977-mut-"));
  try {
    for (let i = 0; i < hostMutants.length; i += 1) {
      const mut = hostMutants[i];
      const find = unesc(mut.find);
      assert.equal(hostSource.includes(find), true, "host mutant target missing: " + mut.name);
      const replace = mut.replace === undefined ? unesc(mut.find).replace("if (v.k3 !== 1)", "if (v.k3 === -99)") : unesc(mut.replace);
      const mutated = hostSource.replace(find, replace);
      assert.notEqual(mutated, hostSource);
      const file = join(dir, "host-" + i + ".mjs");
      // Relative imports in the host are node: builtins and URL-relative wasm path; keep wasm resolvable.
      const relocated = mutated.split('"../wasm/two_phase_commit.wasm"').join(JSON.stringify(new URL("../../wasm/two_phase_commit.wasm", HOST_SRC_URL).href));
      writeFileSync(file, relocated);
      const mod = await import(pathToFileURL(file).href);
      const dbPath = join(dir, "db-" + i + ".sqlite");
      let survived = false;
      try {
        mut.run(mod, dbPath);
        survived = true;
      } catch {
        survived = false;
      }
      assert.equal(survived, false, "host mutant survived: " + mut.name);
      hostKilled += 1;
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  assert.equal(hostKilled, hostMutants.length);
  console.log("RD-3977 mutation kills: WASM " + wasmKilled + "/" + wasmMutants.length + ", host " + hostKilled + "/" + hostMutants.length);
});
