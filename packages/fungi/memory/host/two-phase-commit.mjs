// RD-3977 two-phase commit (2PC) in-doubt refusal gates.
// Standalone zero-dependency host adapter: no TS-package imports, no regexes, no Set/Map.
// Fail-closed K3 (+1 ALLOW, 0 UNKNOWN, -1 DENY) backed by pinned zero-import WASM,
// with a persistent SQLite WAL decision log chained by SHA-256.
// Coordinated rollback remains deferred; this module only refuses, never guesses.

import { createHash } from "node:crypto";
import { closeSync, openSync, readSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

export const TPC_STATE = Object.freeze({
  INIT: 0,
  PREPARING: 1,
  PREPARED_YES: 2,
  IN_DOUBT: 3,
  COMMITTED: 4,
  ABORTED: 5,
  TAINTED_DENY: 6,
});

export const TPC_VOTE = Object.freeze({ YES: 1, NO: -1, MISSING: 0 });

export const TPC_ACTION = Object.freeze({
  UNILATERAL_COMMIT: 0,
  UNILATERAL_RELEASE: 1,
  UNILATERAL_MUTATION: 2,
  HEURISTIC_COMMIT: 3,
  HEURISTIC_ABORT: 4,
  APPLY_VERIFIED_DECISION: 5,
});

export const TWO_PHASE_COMMIT_WASM_URL = new URL(
  "../wasm/two_phase_commit.wasm",
  import.meta.url,
);

export const TWO_PHASE_COMMIT_WASM_PIN = Object.freeze({
  file: "two_phase_commit.wasm",
  size: 3024,
  sha256: "1b560376578b261e9a75800cba7f77b4b97fe47a541a71f9bc815decb96be217",
  imports: 0,
});

const GENESIS_HASH = createHash("sha256").update("tpc-genesis-v1", "utf8").digest("hex");

function isSafeInt32(v) {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= -2147483648 && v <= 2147483647;
}

function toInt32OrSentinel(v, fallback = -1) {
  return isSafeInt32(v) ? v : fallback;
}

function isPositiveId(v) {
  return isSafeInt32(v) && v >= 1;
}

function sha256Hex(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function k3Evidence(v, fallback) {
  if (v === undefined) return fallback;
  if (v === 1 || v === 0 || v === -1) return v;
  return -1;
}

function readExactBytes(url, expectedSize) {
  const fd = openSync(url, "r");
  try {
    const buf = Buffer.alloc(expectedSize + 1);
    let total = 0;
    while (total < buf.length) {
      const n = readSync(fd, buf, total, buf.length - total, total);
      if (n === 0) break;
      total += n;
    }
    if (total !== expectedSize) {
      return Object.freeze({ ok: false, size: total, bytes: null });
    }
    return Object.freeze({ ok: true, size: total, bytes: buf.subarray(0, expectedSize) });
  } finally {
    closeSync(fd);
  }
}

export function loadPinnedTwoPhaseCommitWasm(
  url = TWO_PHASE_COMMIT_WASM_URL,
  pin = TWO_PHASE_COMMIT_WASM_PIN,
) {
  let readRes;
  try {
    readRes = readExactBytes(url, pin.size);
  } catch {
    return Object.freeze({ ok: false, k3: -1, reason: "WASM_UNREADABLE", size: 0, sha256: "", exports: null });
  }
  if (!readRes.ok || !readRes.bytes) {
    return Object.freeze({ ok: false, k3: -1, reason: "WASM_SIZE_MISMATCH", size: readRes.size, sha256: "", exports: null });
  }
  const digest = createHash("sha256").update(readRes.bytes).digest("hex");
  if (digest !== pin.sha256) {
    return Object.freeze({ ok: false, k3: -1, reason: "WASM_SHA256_MISMATCH", size: readRes.size, sha256: digest, exports: null });
  }
  let mod;
  try {
    mod = new WebAssembly.Module(readRes.bytes);
  } catch {
    return Object.freeze({ ok: false, k3: -1, reason: "WASM_INVALID", size: readRes.size, sha256: digest, exports: null });
  }
  if (WebAssembly.Module.imports(mod).length !== pin.imports) {
    return Object.freeze({ ok: false, k3: -1, reason: "WASM_NON_ZERO_IMPORTS", size: readRes.size, sha256: digest, exports: null });
  }
  const instance = new WebAssembly.Instance(mod, {});
  return Object.freeze({ ok: true, k3: 1, reason: "OK", size: readRes.size, sha256: digest, exports: instance.exports });
}

function computeMetaHash(row) {
  return sha256Hex(["tpc-meta-v1", row.coordinator_epoch, row.high_water_fencing_token, row.next_seq, row.version].join("|"));
}

function computeTxHash(row) {
  return sha256Hex(
    [
      "tpc-tx-v1",
      row.tx_id,
      row.epoch,
      row.fencing_token,
      row.state,
      row.participant_count,
      row.applied_decision,
      row.applied_epoch,
      row.prepare_flushed,
      row.mutation_count,
      row.taint_reason,
    ].join("|"),
  );
}

function computeParticipantHash(row) {
  return sha256Hex(
    ["tpc-part-v1", row.tx_id, row.participant_id, row.state, row.vote, row.prepare_flushed, row.applied_decision, row.applied_epoch].join("|"),
  );
}

function computeLogHash(row) {
  return sha256Hex(
    ["tpc-log-v1", row.prev_hash, row.seq, row.tx_id, row.epoch, row.fencing_token, row.record_kind, row.decision, row.participant_id].join("|"),
  );
}

function initSchema(db) {
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA synchronous = FULL;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS tpc_meta (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      coordinator_epoch INTEGER NOT NULL,
      high_water_fencing_token INTEGER NOT NULL,
      next_seq INTEGER NOT NULL,
      version INTEGER NOT NULL,
      meta_sha256 TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tpc_transactions (
      tx_id INTEGER PRIMARY KEY,
      epoch INTEGER NOT NULL,
      fencing_token INTEGER NOT NULL,
      state INTEGER NOT NULL,
      participant_count INTEGER NOT NULL,
      applied_decision INTEGER NOT NULL,
      applied_epoch INTEGER NOT NULL,
      prepare_flushed INTEGER NOT NULL,
      mutation_count INTEGER NOT NULL,
      taint_reason TEXT NOT NULL,
      row_sha256 TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tpc_participants (
      tx_id INTEGER NOT NULL,
      participant_id INTEGER NOT NULL,
      state INTEGER NOT NULL,
      vote INTEGER NOT NULL,
      prepare_flushed INTEGER NOT NULL,
      applied_decision INTEGER NOT NULL,
      applied_epoch INTEGER NOT NULL,
      row_sha256 TEXT NOT NULL,
      PRIMARY KEY (tx_id, participant_id)
    );
    CREATE TABLE IF NOT EXISTS tpc_decision_log (
      seq INTEGER PRIMARY KEY,
      tx_id INTEGER NOT NULL,
      epoch INTEGER NOT NULL,
      fencing_token INTEGER NOT NULL,
      record_kind TEXT NOT NULL,
      decision INTEGER NOT NULL,
      participant_id INTEGER NOT NULL,
      prev_hash TEXT NOT NULL,
      record_hash TEXT NOT NULL
    );
  `);
}

function readMeta(db) {
  return db.prepare("SELECT * FROM tpc_meta WHERE id = 1").get();
}

function readTx(db, txId) {
  return db.prepare("SELECT * FROM tpc_transactions WHERE tx_id = ?").get(txId);
}

function readParticipants(db, txId) {
  return db.prepare("SELECT * FROM tpc_participants WHERE tx_id = ? ORDER BY participant_id").all(txId);
}

function writeMeta(db, meta) {
  const hash = computeMetaHash(meta);
  db.prepare(
    "UPDATE tpc_meta SET coordinator_epoch = ?, high_water_fencing_token = ?, next_seq = ?, version = ?, meta_sha256 = ? WHERE id = 1",
  ).run(meta.coordinator_epoch, meta.high_water_fencing_token, meta.next_seq, meta.version, hash);
}

function writeTx(db, row) {
  const hash = computeTxHash(row);
  db.prepare(
    `UPDATE tpc_transactions SET epoch = ?, fencing_token = ?, state = ?, participant_count = ?,
       applied_decision = ?, applied_epoch = ?, prepare_flushed = ?, mutation_count = ?, taint_reason = ?, row_sha256 = ?
     WHERE tx_id = ?`,
  ).run(
    row.epoch,
    row.fencing_token,
    row.state,
    row.participant_count,
    row.applied_decision,
    row.applied_epoch,
    row.prepare_flushed,
    row.mutation_count,
    row.taint_reason,
    hash,
    row.tx_id,
  );
}

function writeParticipant(db, row) {
  const hash = computeParticipantHash(row);
  db.prepare(
    `UPDATE tpc_participants SET state = ?, vote = ?, prepare_flushed = ?, applied_decision = ?, applied_epoch = ?, row_sha256 = ?
     WHERE tx_id = ? AND participant_id = ?`,
  ).run(row.state, row.vote, row.prepare_flushed, row.applied_decision, row.applied_epoch, hash, row.tx_id, row.participant_id);
}

function decisionConsistent(state, appliedDecision) {
  if (state === TPC_STATE.COMMITTED) return appliedDecision === TPC_STATE.COMMITTED ? 1 : -1;
  if (state === TPC_STATE.ABORTED) return appliedDecision === TPC_STATE.ABORTED ? 1 : -1;
  if (state === TPC_STATE.TAINTED_DENY) return 1;
  if (appliedDecision !== 0) return -1;
  return 1;
}

function verifyIntegrity(db, gate) {
  const meta = readMeta(db);
  if (!meta) return Object.freeze({ k3: 0, reason: "META_MISSING" });
  if (meta.meta_sha256 !== computeMetaHash(meta)) return Object.freeze({ k3: -1, reason: "META_TAMPERED" });
  if (!isPositiveId(meta.coordinator_epoch) || !isSafeInt32(meta.high_water_fencing_token) || meta.high_water_fencing_token < 0) {
    return Object.freeze({ k3: -1, reason: "META_INVALID" });
  }
  const log = db.prepare("SELECT * FROM tpc_decision_log ORDER BY seq").all();
  let prev = GENESIS_HASH;
  let expectedSeq = 1;
  for (let i = 0; i < log.length; i += 1) {
    const rec = log[i];
    if (rec.seq !== expectedSeq || rec.prev_hash !== prev || rec.record_hash !== computeLogHash(rec)) {
      return Object.freeze({ k3: -1, reason: "DECISION_LOG_CHAIN_TAMPERED" });
    }
    prev = rec.record_hash;
    expectedSeq += 1;
  }
  if (meta.next_seq !== expectedSeq) return Object.freeze({ k3: -1, reason: "DECISION_LOG_TRUNCATED" });
  const txs = db.prepare("SELECT * FROM tpc_transactions ORDER BY tx_id").all();
  for (let i = 0; i < txs.length; i += 1) {
    const tx = txs[i];
    if (tx.row_sha256 !== computeTxHash(tx)) return Object.freeze({ k3: -1, reason: "TX_ROW_TAMPERED" });
    const consistent = decisionConsistent(tx.state, tx.applied_decision);
    const restore = gate.tpcRecoveryRestoreK3(tx.state, 1, 1, consistent);
    if (restore !== 1) return Object.freeze({ k3: -1, reason: "TX_STATE_INCONSISTENT" });
    if (tx.fencing_token > meta.high_water_fencing_token) return Object.freeze({ k3: -1, reason: "TX_FENCING_AHEAD_OF_HIGH_WATER" });
    const parts = readParticipants(db, tx.tx_id);
    if (parts.length !== tx.participant_count) return Object.freeze({ k3: -1, reason: "PARTICIPANT_COUNT_MISMATCH" });
    for (let j = 0; j < parts.length; j += 1) {
      const p = parts[j];
      if (p.row_sha256 !== computeParticipantHash(p)) return Object.freeze({ k3: -1, reason: "PARTICIPANT_ROW_TAMPERED" });
      const pc = decisionConsistent(p.state, p.applied_decision);
      if (gate.tpcRecoveryRestoreK3(p.state, 1, 1, pc) !== 1) return Object.freeze({ k3: -1, reason: "PARTICIPANT_STATE_INCONSISTENT" });
      if (tx.state === TPC_STATE.TAINTED_DENY && p.state !== TPC_STATE.TAINTED_DENY) {
        return Object.freeze({ k3: -1, reason: "TAINT_NOT_PROPAGATED" });
      }
    }
  }
  const orphans = db
    .prepare("SELECT COUNT(*) AS n FROM tpc_participants WHERE tx_id NOT IN (SELECT tx_id FROM tpc_transactions)")
    .get();
  if (orphans.n !== 0) return Object.freeze({ k3: -1, reason: "ORPHAN_PARTICIPANT" });
  return Object.freeze({ k3: 1, reason: "OK" });
}

export function openTwoPhaseCommit(options = {}) {
  const loaded = options.wasmExports
    ? Object.freeze({ ok: true, k3: 1, exports: options.wasmExports })
    : loadPinnedTwoPhaseCommitWasm(options.wasmUrl ?? TWO_PHASE_COMMIT_WASM_URL, options.wasmPin ?? TWO_PHASE_COMMIT_WASM_PIN);
  if (!loaded.ok || !loaded.exports) {
    return Object.freeze({ ok: false, k3: -1, reason: loaded.reason ?? "WASM_LOAD_FAILED", coordinator: null });
  }
  const gate = loaded.exports;
  if (typeof options.dbPath !== "string" || options.dbPath.length === 0) {
    return Object.freeze({ ok: false, k3: -1, reason: "INVALID_DB_PATH", coordinator: null });
  }
  const initialEpoch = toInt32OrSentinel(options.coordinatorEpoch ?? 1, -1);
  if (initialEpoch < 1) {
    return Object.freeze({ ok: false, k3: -1, reason: "INVALID_COORDINATOR_EPOCH", coordinator: null });
  }

  let db;
  try {
    db = new DatabaseSync(options.dbPath);
    initSchema(db);
  } catch {
    return Object.freeze({ ok: false, k3: -1, reason: "DB_OPEN_FAILED", coordinator: null });
  }

  function inTransaction(fn) {
    db.exec("BEGIN IMMEDIATE;");
    let result;
    try {
      result = fn();
    } catch (err) {
      db.exec("ROLLBACK;");
      throw err;
    }
    db.exec("COMMIT;");
    db.exec("PRAGMA wal_checkpoint(FULL);");
    return result;
  }

  const existing = readMeta(db);
  if (!existing) {
    inTransaction(() => {
      const meta = { coordinator_epoch: initialEpoch, high_water_fencing_token: 0, next_seq: 1, version: 1 };
      db.prepare(
        "INSERT INTO tpc_meta (id, coordinator_epoch, high_water_fencing_token, next_seq, version, meta_sha256) VALUES (1, ?, ?, ?, ?, ?)",
      ).run(meta.coordinator_epoch, meta.high_water_fencing_token, meta.next_seq, meta.version, computeMetaHash(meta));
    });
  }

  function appendLog(txId, epoch, token, kind, decision, participantId) {
    const meta = readMeta(db);
    const last = db.prepare("SELECT record_hash FROM tpc_decision_log ORDER BY seq DESC LIMIT 1").get();
    const prev = last ? last.record_hash : GENESIS_HASH;
    const rec = {
      seq: meta.next_seq,
      tx_id: txId,
      epoch,
      fencing_token: token,
      record_kind: kind,
      decision,
      participant_id: participantId,
      prev_hash: prev,
    };
    rec.record_hash = computeLogHash(rec);
    db.prepare(
      `INSERT INTO tpc_decision_log (seq, tx_id, epoch, fencing_token, record_kind, decision, participant_id, prev_hash, record_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(rec.seq, rec.tx_id, rec.epoch, rec.fencing_token, rec.record_kind, rec.decision, rec.participant_id, rec.prev_hash, rec.record_hash);
    writeMeta(db, { ...meta, next_seq: meta.next_seq + 1, version: meta.version + 1 });
  }

  function out(k3, reason, extra = {}) {
    return Object.freeze({ k3, reason, ...extra });
  }

  function guardIntegrity() {
    const v = verifyIntegrity(db, gate);
    if (v.k3 !== 1) return out(v.k3 === 0 ? 0 : -1, v.reason);
    return null;
  }

  function fencingEvidence(tx, epoch, token) {
    const meta = readMeta(db);
    if (!isPositiveId(epoch) || !isPositiveId(token)) return -1;
    if (epoch !== meta.coordinator_epoch) return -1;
    if (epoch !== tx.epoch) return -1;
    if (token !== tx.fencing_token) return -1;
    if (token > meta.high_water_fencing_token) return -1;
    return 1;
  }

  function taintTx(tx, reason) {
    const parts = readParticipants(db, tx.tx_id);
    for (let i = 0; i < parts.length; i += 1) {
      writeParticipant(db, { ...parts[i], state: TPC_STATE.TAINTED_DENY });
    }
    writeTx(db, { ...tx, state: TPC_STATE.TAINTED_DENY, taint_reason: reason });
    appendLog(tx.tx_id, tx.epoch, tx.fencing_token, "TAINT", tx.applied_decision, 0);
  }

  function beginTransaction(req = {}) {
    const txId = toInt32OrSentinel(req.txId, -1);
    const ids = Array.isArray(req.participantIds) ? req.participantIds : null;
    if (!isPositiveId(txId) || !ids || ids.length < 1) return out(-1, "INVALID_BEGIN_REQUEST");
    for (let i = 0; i < ids.length; i += 1) {
      if (!isPositiveId(ids[i])) return out(-1, "INVALID_PARTICIPANT_ID");
      for (let j = i + 1; j < ids.length; j += 1) {
        if (ids[i] === ids[j]) return out(-1, "DUPLICATE_PARTICIPANT_ID");
      }
    }
    return inTransaction(() => {
      const bad = guardIntegrity();
      if (bad) return bad;
      if (readTx(db, txId)) return out(-1, "TX_ALREADY_EXISTS");
      const meta = readMeta(db);
      const epoch = req.epoch === undefined ? meta.coordinator_epoch : toInt32OrSentinel(req.epoch, -1);
      if (epoch !== meta.coordinator_epoch) return out(-1, "STALE_COORDINATOR_EPOCH");
      const token = meta.high_water_fencing_token + 1;
      const tx = {
        tx_id: txId,
        epoch,
        fencing_token: token,
        state: TPC_STATE.PREPARING,
        participant_count: ids.length,
        applied_decision: 0,
        applied_epoch: 0,
        prepare_flushed: 0,
        mutation_count: 0,
        taint_reason: "",
      };
      if (gate.tpcStateTransitionK3(TPC_STATE.INIT, TPC_STATE.PREPARING) !== 1) return out(-1, "TRANSITION_DENIED");
      db.prepare(
        `INSERT INTO tpc_transactions (tx_id, epoch, fencing_token, state, participant_count, applied_decision, applied_epoch,
           prepare_flushed, mutation_count, taint_reason, row_sha256) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(txId, epoch, token, tx.state, ids.length, 0, 0, 0, 0, "", computeTxHash(tx));
      for (let i = 0; i < ids.length; i += 1) {
        const p = { tx_id: txId, participant_id: ids[i], state: TPC_STATE.PREPARING, vote: 0, prepare_flushed: 0, applied_decision: 0, applied_epoch: 0 };
        db.prepare(
          "INSERT INTO tpc_participants (tx_id, participant_id, state, vote, prepare_flushed, applied_decision, applied_epoch, row_sha256) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        ).run(txId, ids[i], p.state, 0, 0, 0, 0, computeParticipantHash(p));
      }
      writeMeta(db, { ...meta, high_water_fencing_token: token, version: meta.version + 1 });
      appendLog(txId, epoch, token, "BEGIN", 0, 0);
      return out(1, "PREPARING", { txId, epoch, fencingToken: token, state: TPC_STATE.PREPARING });
    });
  }

  function loadTxChecked(txId) {
    if (!isPositiveId(txId)) return { err: out(-1, "INVALID_TX_ID") };
    const tx = readTx(db, txId);
    if (!tx) return { err: out(-1, "TX_NOT_FOUND") };
    return { tx };
  }

  function voteParticipant(req = {}) {
    const txId = toInt32OrSentinel(req.txId, -1);
    const pid = toInt32OrSentinel(req.participantId, -1);
    const vote = toInt32OrSentinel(req.vote, -2);
    const flushEvidence = k3Evidence(req.prepareWalFlushEvidence, 1);
    return inTransaction(() => {
      const bad = guardIntegrity();
      if (bad) return bad;
      const lt = loadTxChecked(txId);
      if (lt.err) return lt.err;
      const tx = lt.tx;
      if (tx.state === TPC_STATE.TAINTED_DENY) return out(-1, "TX_TAINTED", { state: tx.state });
      const p = db.prepare("SELECT * FROM tpc_participants WHERE tx_id = ? AND participant_id = ?").get(txId, pid);
      if (!p) return out(-1, "PARTICIPANT_NOT_FOUND");
      if (tx.state !== TPC_STATE.PREPARING) return out(-1, "TX_NOT_PREPARING", { state: tx.state });
      if (p.vote !== 0) return out(-1, "DUPLICATE_VOTE", { state: p.state });
      const k3 = gate.tpcParticipantVoteK3(p.state, vote, flushEvidence);
      if (k3 !== 1) {
        return out(k3, k3 === 0 ? "VOTE_WITHHELD_UNKNOWN" : "VOTE_DENIED", { state: p.state });
      }
      if (vote === TPC_VOTE.YES) {
        if (gate.tpcStateTransitionK3(p.state, TPC_STATE.PREPARED_YES) !== 1) return out(-1, "TRANSITION_DENIED");
        writeParticipant(db, { ...p, state: TPC_STATE.PREPARED_YES, vote: 1, prepare_flushed: 1 });
        appendLog(txId, tx.epoch, tx.fencing_token, "VOTE_YES", 0, pid);
        return out(1, "PREPARED_YES", { state: TPC_STATE.PREPARED_YES });
      }
      writeParticipant(db, { ...p, state: TPC_STATE.ABORTED, vote: -1, prepare_flushed: 1, applied_decision: TPC_STATE.ABORTED, applied_epoch: tx.epoch });
      appendLog(txId, tx.epoch, tx.fencing_token, "VOTE_NO", TPC_STATE.ABORTED, pid);
      return out(1, "VOTED_NO", { state: TPC_STATE.ABORTED });
    });
  }

  function tally(tx, unreachableIds) {
    const parts = readParticipants(db, tx.tx_id);
    let yes = 0;
    let no = 0;
    let inDoubt = 0;
    let missing = 0;
    let unreachable = 0;
    let allFlushed = parts.length > 0 ? 1 : 0;
    for (let i = 0; i < parts.length; i += 1) {
      const p = parts[i];
      let isUnreachable = false;
      if (Array.isArray(unreachableIds)) {
        for (let j = 0; j < unreachableIds.length; j += 1) {
          if (unreachableIds[j] === p.participant_id) isUnreachable = true;
        }
      }
      if (isUnreachable) {
        unreachable += 1;
      } else if (p.state === TPC_STATE.IN_DOUBT && p.vote !== 1) {
        inDoubt += 1;
      } else if (p.vote === 1) {
        yes += 1;
      } else if (p.vote === -1) {
        no += 1;
      } else {
        missing += 1;
      }
      if (p.vote === 1 && p.prepare_flushed !== 1) allFlushed = 0;
    }
    const mismatch = parts.length !== tx.participant_count ? 1 : 0;
    return { parts, yes, no, inDoubt, missing, unreachable, allFlushed, mismatch };
  }

  function quorumOf(tx, t, flushOverride, fenceEv, logEv) {
    const flush = flushOverride === undefined ? t.allFlushed : flushOverride;
    return gate.tpcPrepareQuorumGateK3(
      tx.participant_count,
      t.yes,
      t.no,
      t.inDoubt,
      t.missing,
      t.unreachable,
      flush,
      fenceEv,
      logEv,
      t.mismatch,
    );
  }

  function applyDecisionToAll(tx, parts, decision) {
    for (let i = 0; i < parts.length; i += 1) {
      const p = parts[i];
      if (p.state === decision) continue;
      writeParticipant(db, { ...p, state: decision, applied_decision: decision, applied_epoch: tx.epoch });
    }
    writeTx(db, { ...tx, state: decision, applied_decision: decision, applied_epoch: tx.epoch, prepare_flushed: 1 });
  }

  function decide(req = {}) {
    const txId = toInt32OrSentinel(req.txId, -1);
    return inTransaction(() => {
      const bad = guardIntegrity();
      if (bad) return bad;
      const lt = loadTxChecked(txId);
      if (lt.err) return lt.err;
      const tx = lt.tx;
      if (tx.state === TPC_STATE.TAINTED_DENY) return out(-1, "TX_TAINTED", { state: tx.state });
      const meta = readMeta(db);
      const epoch = req.epoch === undefined ? tx.epoch : toInt32OrSentinel(req.epoch, -1);
      const token = req.fencingToken === undefined ? tx.fencing_token : toInt32OrSentinel(req.fencingToken, -1);
      const fenceEv = fencingEvidence(tx, epoch, token);
      const flushOverride = req.walPrepareFlushEvidence === undefined ? undefined : k3Evidence(req.walPrepareFlushEvidence, 0);
      const t = tally(tx, req.unreachableParticipantIds);
      const quorum = quorumOf(tx, t, flushOverride, fenceEv, 1);
      const commitK3 = gate.tpcCommitDecisionK3(tx.state, quorum);
      if (commitK3 === 1) {
        if (gate.tpcStateTransitionK3(tx.state, TPC_STATE.COMMITTED) !== 1 && !(tx.state === TPC_STATE.PREPARING && gate.tpcStateTransitionK3(TPC_STATE.PREPARED_YES, TPC_STATE.COMMITTED) === 1)) {
          return out(-1, "TRANSITION_DENIED", { state: tx.state });
        }
        applyDecisionToAll(tx, t.parts, TPC_STATE.COMMITTED);
        appendLog(txId, tx.epoch, tx.fencing_token, "DECISION", TPC_STATE.COMMITTED, 0);
        return out(1, "COMMITTED", { state: TPC_STATE.COMMITTED, decision: TPC_STATE.COMMITTED, epoch: meta.coordinator_epoch });
      }
      if (commitK3 === 0) {
        return out(0, "COMMIT_WITHHELD_UNKNOWN", { state: tx.state, quorum });
      }
      // Quorum denied: mandatory abort unless the transaction already reached a terminal verdict.
      if (tx.state === TPC_STATE.COMMITTED || tx.state === TPC_STATE.ABORTED) {
        return out(-1, "DECISION_AFTER_TERMINAL_VERDICT", { state: tx.state });
      }
      if (fenceEv !== 1) {
        return out(-1, "STALE_FENCING_OR_EPOCH_ABORT_REFUSED", { state: tx.state });
      }
      const abortK3 = gate.tpcAbortDecisionK3(tx.state, 1);
      if (abortK3 !== 1) return out(-1, "ABORT_DENIED", { state: tx.state });
      applyDecisionToAll(tx, t.parts, TPC_STATE.ABORTED);
      appendLog(txId, tx.epoch, tx.fencing_token, "DECISION", TPC_STATE.ABORTED, 0);
      return out(-1, "DENIED_ABORTED", { state: TPC_STATE.ABORTED, decision: TPC_STATE.ABORTED, quorum });
    });
  }

  function coordinatorLost(req = {}) {
    const txId = toInt32OrSentinel(req.txId, -1);
    const lostEv = k3Evidence(req.coordinatorLostEvidence, 1);
    return inTransaction(() => {
      const bad = guardIntegrity();
      if (bad) return bad;
      const lt = loadTxChecked(txId);
      if (lt.err) return lt.err;
      const tx = lt.tx;
      if (tx.state === TPC_STATE.TAINTED_DENY) return out(-1, "TX_TAINTED", { state: tx.state });
      if (tx.state === TPC_STATE.COMMITTED || tx.state === TPC_STATE.ABORTED) {
        return out(-1, "ALREADY_DECIDED", { state: tx.state });
      }
      const parts = readParticipants(db, tx.tx_id);
      let moved = 0;
      let withheld = false;
      for (let i = 0; i < parts.length; i += 1) {
        const p = parts[i];
        if (p.state === TPC_STATE.PREPARED_YES) {
          const k3 = gate.tpcEnterInDoubtK3(p.state, lostEv);
          if (k3 === 1 && gate.tpcStateTransitionK3(p.state, TPC_STATE.IN_DOUBT) === 1) {
            writeParticipant(db, { ...p, state: TPC_STATE.IN_DOUBT });
            appendLog(txId, tx.epoch, tx.fencing_token, "IN_DOUBT", 0, p.participant_id);
            moved += 1;
          } else if (k3 === 0) {
            withheld = true;
          }
        } else if (p.state === TPC_STATE.PREPARING && lostEv === 1) {
          // Not yet voted YES: a prepared-less participant may safely abort.
          writeParticipant(db, { ...p, state: TPC_STATE.ABORTED, applied_decision: TPC_STATE.ABORTED, applied_epoch: tx.epoch });
        }
      }
      if (moved > 0) {
        writeTx(db, { ...tx, state: TPC_STATE.IN_DOUBT });
        return out(1, "IN_DOUBT", { state: TPC_STATE.IN_DOUBT, inDoubtParticipants: moved });
      }
      if (withheld) return out(0, "COORDINATOR_LOSS_UNVERIFIED", { state: tx.state });
      return out(-1, "NO_PREPARED_PARTICIPANT", { state: tx.state });
    });
  }

  function participantAction(req = {}) {
    const txId = toInt32OrSentinel(req.txId, -1);
    const pid = toInt32OrSentinel(req.participantId, -1);
    const action = toInt32OrSentinel(req.action, -1);
    return inTransaction(() => {
      const bad = guardIntegrity();
      if (bad) return bad;
      const lt = loadTxChecked(txId);
      if (lt.err) return lt.err;
      const tx = lt.tx;
      const p = db.prepare("SELECT * FROM tpc_participants WHERE tx_id = ? AND participant_id = ?").get(txId, pid);
      if (!p) return out(-1, "PARTICIPANT_NOT_FOUND");
      if (p.state === TPC_STATE.TAINTED_DENY || tx.state === TPC_STATE.TAINTED_DENY) {
        return out(-1, "TX_TAINTED", { state: TPC_STATE.TAINTED_DENY });
      }
      if (p.state !== TPC_STATE.IN_DOUBT && p.state !== TPC_STATE.PREPARED_YES) {
        return out(-1, "PARTICIPANT_NOT_AWAITING_DECISION", { state: p.state });
      }
      if (action !== TPC_ACTION.APPLY_VERIFIED_DECISION) {
        const k3 = gate.tpcInDoubtRefusalK3(p.state, action, 0, 0, 0, 0, 0, 0);
        return out(k3 === 0 ? 0 : -1, k3 === 0 ? "IN_DOUBT_UNILATERAL_WITHHELD" : "HEURISTIC_OR_INVALID_ACTION_DENIED", {
          state: p.state,
          mutationCount: tx.mutation_count,
        });
      }
      // APPLY_VERIFIED_DECISION: look up the durable coordinator decision record.
      const rec = db
        .prepare("SELECT * FROM tpc_decision_log WHERE tx_id = ? AND record_kind = 'DECISION' ORDER BY seq DESC LIMIT 1")
        .get(txId);
      if (!rec) {
        const k3 = gate.tpcInDoubtRefusalK3(p.state, action, 0, 0, 0, 0, 1, 1);
        return out(k3 === 0 ? 0 : -1, "NO_DURABLE_COORDINATOR_DECISION", { state: p.state });
      }
      const claimedTx = req.decisionTxId === undefined ? rec.tx_id : toInt32OrSentinel(req.decisionTxId, -1);
      const claimedEpoch = req.epoch === undefined ? rec.epoch : toInt32OrSentinel(req.epoch, -1);
      const claimedToken = req.fencingToken === undefined ? rec.fencing_token : toInt32OrSentinel(req.fencingToken, -1);
      const decision = req.decision === undefined ? rec.decision : toInt32OrSentinel(req.decision, -1);
      const txIdMatch = claimedTx === txId && rec.tx_id === txId ? 1 : -1;
      const epochMatch = claimedEpoch === tx.epoch && rec.epoch === tx.epoch ? 1 : -1;
      const meta = readMeta(db);
      const fenceEv = claimedToken === tx.fencing_token && rec.fencing_token === tx.fencing_token && claimedEpoch === meta.coordinator_epoch ? 1 : -1;
      const verified = rec.decision === decision && (decision === TPC_STATE.COMMITTED || decision === TPC_STATE.ABORTED) ? 1 : -1;
      const k3 = gate.tpcInDoubtRefusalK3(p.state, action, decision === TPC_STATE.COMMITTED || decision === TPC_STATE.ABORTED ? decision : -2, verified, txIdMatch, epochMatch, 1, fenceEv);
      if (k3 !== 1) return out(k3, k3 === 0 ? "DECISION_UNVERIFIED_WITHHELD" : "DECISION_RECORD_REJECTED", { state: p.state });
      const conflict = gate.tpcConflictDecisionK3(p.applied_decision, decision, p.applied_epoch === 0 ? tx.epoch : p.applied_epoch, claimedEpoch);
      if (conflict !== 1) {
        taintTx(tx, "CONFLICTING_DECISION");
        return out(-1, "CONFLICTING_DECISION_TAINTED", { state: TPC_STATE.TAINTED_DENY });
      }
      if (gate.tpcStateTransitionK3(p.state, decision) !== 1) return out(-1, "TRANSITION_DENIED", { state: p.state });
      writeParticipant(db, { ...p, state: decision, applied_decision: decision, applied_epoch: claimedEpoch });
      appendLog(txId, tx.epoch, tx.fencing_token, "APPLY", decision, pid);
      return out(1, decision === TPC_STATE.COMMITTED ? "RESOLVED_COMMITTED" : "RESOLVED_ABORTED", { state: decision });
    });
  }

  function applyCoordinatorDecision(req = {}) {
    const txId = toInt32OrSentinel(req.txId, -1);
    const decision = toInt32OrSentinel(req.decision, -1);
    return inTransaction(() => {
      const bad = guardIntegrity();
      if (bad) return bad;
      const lt = loadTxChecked(txId);
      if (lt.err) return lt.err;
      const tx = lt.tx;
      if (tx.state === TPC_STATE.TAINTED_DENY) return out(-1, "TX_TAINTED", { state: tx.state });
      const epoch = req.epoch === undefined ? tx.epoch : toInt32OrSentinel(req.epoch, -1);
      if (decision !== TPC_STATE.COMMITTED && decision !== TPC_STATE.ABORTED) return out(-1, "INVALID_DECISION", { state: tx.state });
      if (!isPositiveId(epoch)) return out(-1, "INVALID_EPOCH", { state: tx.state });
      const conflict = gate.tpcConflictDecisionK3(tx.applied_decision, decision, tx.applied_epoch === 0 ? tx.epoch : tx.applied_epoch, epoch);
      if (conflict !== 1) {
        taintTx(tx, "CONFLICTING_DECISION");
        return out(-1, "CONFLICTING_DECISION_TAINTED", { state: TPC_STATE.TAINTED_DENY });
      }
      if (tx.applied_decision === decision) {
        return out(1, "IDEMPOTENT_REPLAY", { state: tx.state });
      }
      if (tx.state === TPC_STATE.IN_DOUBT || tx.state === TPC_STATE.PREPARED_YES || tx.state === TPC_STATE.PREPARING) {
        return out(0, "DECISION_NOT_YET_DURABLE_USE_DECIDE", { state: tx.state });
      }
      return out(-1, "DECISION_REJECTED", { state: tx.state });
    });
  }

  function mutate(req = {}) {
    const txId = toInt32OrSentinel(req.txId, -1);
    return inTransaction(() => {
      const bad = guardIntegrity();
      if (bad) return bad;
      const lt = loadTxChecked(txId);
      if (lt.err) return lt.err;
      const tx = lt.tx;
      if (tx.state === TPC_STATE.COMMITTED) {
        writeTx(db, { ...tx, mutation_count: tx.mutation_count + 1 });
        return out(1, "MUTATION_APPLIED", { state: tx.state, mutationCount: tx.mutation_count + 1 });
      }
      if (tx.state === TPC_STATE.IN_DOUBT || tx.state === TPC_STATE.PREPARED_YES) {
        const k3 = gate.tpcInDoubtRefusalK3(tx.state, TPC_ACTION.UNILATERAL_MUTATION, 0, 0, 0, 0, 0, 0);
        return out(k3 === 0 ? 0 : -1, "IN_DOUBT_MUTATION_WITHHELD", { state: tx.state, mutationCount: tx.mutation_count });
      }
      return out(-1, "MUTATION_DENIED", { state: tx.state, mutationCount: tx.mutation_count });
    });
  }

  function recover() {
    return inTransaction(() => {
      const v = verifyIntegrity(db, gate);
      if (v.k3 !== 1) return out(-1, v.reason, { transactions: [] });
      const txs = db.prepare("SELECT * FROM tpc_transactions ORDER BY tx_id").all();
      const restored = [];
      for (let i = 0; i < txs.length; i += 1) {
        const tx = txs[i];
        const parts = readParticipants(db, tx.tx_id);
        const ps = [];
        for (let j = 0; j < parts.length; j += 1) {
          ps.push(Object.freeze({ participantId: parts[j].participant_id, state: parts[j].state, vote: parts[j].vote }));
        }
        restored.push(
          Object.freeze({
            txId: tx.tx_id,
            state: tx.state,
            epoch: tx.epoch,
            fencingToken: tx.fencing_token,
            appliedDecision: tx.applied_decision,
            mutationCount: tx.mutation_count,
            participants: Object.freeze(ps),
          }),
        );
      }
      const meta = readMeta(db);
      return out(1, "RECOVERED", {
        coordinatorEpoch: meta.coordinator_epoch,
        highWaterFencingToken: meta.high_water_fencing_token,
        transactions: Object.freeze(restored),
      });
    });
  }

  function advanceCoordinatorEpoch() {
    return inTransaction(() => {
      const bad = guardIntegrity();
      if (bad) return bad;
      const meta = readMeta(db);
      writeMeta(db, { ...meta, coordinator_epoch: meta.coordinator_epoch + 1, version: meta.version + 1 });
      return out(1, "EPOCH_ADVANCED", { coordinatorEpoch: meta.coordinator_epoch + 1 });
    });
  }

  function inspect(txId) {
    const v = verifyIntegrity(db, gate);
    const tx = isPositiveId(txId) ? readTx(db, txId) : undefined;
    if (!tx) return out(-1, "TX_NOT_FOUND", { integrityK3: v.k3 });
    const parts = readParticipants(db, txId);
    const ps = [];
    for (let i = 0; i < parts.length; i += 1) {
      ps.push(Object.freeze({ participantId: parts[i].participant_id, state: parts[i].state, vote: parts[i].vote, appliedDecision: parts[i].applied_decision }));
    }
    return out(v.k3, v.k3 === 1 ? "OK" : v.reason, {
      integrityK3: v.k3,
      txId: tx.tx_id,
      state: tx.state,
      epoch: tx.epoch,
      fencingToken: tx.fencing_token,
      appliedDecision: tx.applied_decision,
      mutationCount: tx.mutation_count,
      taintReason: tx.taint_reason,
      participants: Object.freeze(ps),
    });
  }

  function close() {
    try {
      db.close();
      return out(1, "CLOSED");
    } catch {
      return out(-1, "CLOSE_FAILED");
    }
  }

  const recovery = recover();
  return Object.freeze({
    ok: recovery.k3 === 1,
    k3: recovery.k3,
    reason: recovery.k3 === 1 ? "OK" : recovery.reason,
    coordinator: Object.freeze({
      beginTransaction,
      voteParticipant,
      decide,
      coordinatorLost,
      participantAction,
      applyCoordinatorDecision,
      mutate,
      recover,
      advanceCoordinatorEpoch,
      inspect,
      close,
    }),
    recovery,
  });
}
