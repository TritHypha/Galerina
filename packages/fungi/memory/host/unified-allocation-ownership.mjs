// Unified allocation ownership (3-4) + RD-3978 monotonic fencing tokens
// + RD-3980 canonical idempotency keys & double-refund denial.
// Standalone zero-dependency host adapter: no TS-package imports, no regexes, no Set/Map.
// Fail-closed K3 (+1 ALLOW, 0 UNKNOWN, -1 DENY) backed by pinned zero-import WASM
// and an atomic SQLite WAL ledger (BEGIN IMMEDIATE).

import { createHash } from "node:crypto";
import { closeSync, openSync, readSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { loadAllocationLifecycleGate } from "./allocation-lifecycle.mjs";

export const UAO_STATE = Object.freeze({
  RESERVED: 1,
  BACKED_LIVE: 2,
  WIPING: 3,
  QUARANTINED: 4,
  REFUNDED: 5,
});

export const UAO_IDEMPOTENCY_ACTION = Object.freeze({
  DENY: -1,
  UNKNOWN: 0,
  APPLY_ONCE: 1,
  IDEMPOTENT_NOOP: 2,
});

export const UNIFIED_ALLOCATION_OWNERSHIP_WASM_URL = new URL(
  "../wasm/unified_allocation_ownership.wasm",
  import.meta.url,
);

export const UNIFIED_ALLOCATION_OWNERSHIP_WASM_PIN = Object.freeze({
  file: "unified_allocation_ownership.wasm",
  size: 2888,
  sha256: "d8c8f32e435a833d0ec338cc3257eed8a56d80862a646278ec0d8f2b456ba1aa",
  imports: 0,
});

const CALLER_TOTAL_KEYS = Object.freeze([
  "used",
  "usedPages",
  "usedBytes",
  "total",
  "totalPages",
  "totalBytes",
  "runningTotal",
  "callerTotal",
  "callerSuppliedTotal",
  "chargedPages",
]);

function isSafeInt32(v) {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= -2147483648 && v <= 2147483647;
}

function toInt32OrSentinel(v, fallback = -1) {
  return isSafeInt32(v) ? v : fallback;
}

export function hasCallerSuppliedTotal(obj) {
  if (!obj || typeof obj !== "object") return false;
  for (let i = 0; i < CALLER_TOTAL_KEYS.length; i += 1) {
    const k = CALLER_TOTAL_KEYS[i];
    if (Object.prototype.hasOwnProperty.call(obj, k) && obj[k] !== undefined) {
      return true;
    }
  }
  return false;
}

export function validateIdempotencyKey(key) {
  if (key === undefined) {
    return Object.freeze({ evidence: 0, canonical: "" });
  }
  if (typeof key !== "string") {
    return Object.freeze({ evidence: -1, canonical: "" });
  }
  if (key.length < 1 || key.length > 128) {
    return Object.freeze({ evidence: -1, canonical: "" });
  }
  for (let i = 0; i < key.length; i += 1) {
    const code = key.charCodeAt(i);
    if (code < 0x21 || code > 0x7e) {
      return Object.freeze({ evidence: -1, canonical: "" });
    }
  }
  return Object.freeze({ evidence: 1, canonical: key });
}

export function scrubBytes(buf) {
  if (!buf) return;
  if (buf instanceof Uint8Array) {
    buf.fill(0);
    return;
  }
  if (buf instanceof ArrayBuffer) {
    new Uint8Array(buf).fill(0);
    return;
  }
  if (ArrayBuffer.isView(buf)) {
    new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength).fill(0);
  }
}

function scrubWasmMemory(exportsObj) {
  if (!exportsObj || !exportsObj.memory || !(exportsObj.memory instanceof WebAssembly.Memory)) {
    return;
  }
  new Uint8Array(exportsObj.memory.buffer).fill(0);
}

function sha256Hex(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function computeCanonicalIdempotencyDigest(opType, tuple, extra = {}) {
  return sha256Hex(
    [
      "uao-idem-v1",
      String(opType),
      String(tuple.epoch),
      String(tuple.allocationId),
      String(tuple.generation),
      String(extra.refundBytes ?? 0),
      String(extra.refundPages ?? 0),
      String(extra.untouchedProof ?? 0),
      String(extra.ownerId ?? 1),
      String(extra.payloadTag ?? ""),
    ].join("|"),
  );
}

function computeMetaHash(row) {
  return sha256Hex(
    [
      "uao-meta-v2",
      row.epoch,
      row.owner_id,
      row.high_water_fencing_token,
      row.page_size,
      row.ceiling_pages,
      row.max_slots,
      row.used_pages,
      row.quarantined_pages,
      row.active_slots,
      row.version,
    ].join("|"),
  );
}

function computeAllocationRowHash(row) {
  return sha256Hex(
    [
      "uao-alloc-v1",
      row.epoch,
      row.allocation_id,
      row.generation,
      row.state,
      row.bytes,
      row.page_size,
      row.charged_pages,
      row.refunded,
      row.worker_epoch,
      row.worker_allocation_id,
      row.worker_generation,
      row.worker_bound,
      row.quarantine_reason,
    ].join("|"),
  );
}

function computeIdempotencyRowHash(row) {
  return sha256Hex(
    [
      "uao-idem-row-v1",
      row.key,
      row.op_type,
      row.epoch,
      row.allocation_id,
      row.generation,
      row.payload_digest,
      row.applied_refund_bytes,
      row.applied_refund_pages,
      row.fencing_token,
    ].join("|"),
  );
}

export function loadPinnedUnifiedAllocationWasm(
  url = UNIFIED_ALLOCATION_OWNERSHIP_WASM_URL,
  expectedSize = UNIFIED_ALLOCATION_OWNERSHIP_WASM_PIN.size,
  expectedSha256 = UNIFIED_ALLOCATION_OWNERSHIP_WASM_PIN.sha256,
) {
  let fd;
  let buffer;
  try {
    if (typeof expectedSize !== "number" || !Number.isInteger(expectedSize) || expectedSize <= 0) {
      return Object.freeze({ ok: false, k3: -1, reason: "invalid-expected-size" });
    }
    if (typeof expectedSha256 !== "string" || expectedSha256.length !== 64) {
      return Object.freeze({ ok: false, k3: -1, reason: "invalid-expected-sha256" });
    }
    fd = openSync(url, "r");
    buffer = Buffer.alloc(expectedSize + 1);
    const bytesRead = readSync(fd, buffer, 0, expectedSize + 1, 0);
    if (bytesRead !== expectedSize) {
      return Object.freeze({ ok: false, k3: -1, reason: "wasm-size-mismatch" });
    }
    const slice = buffer.subarray(0, expectedSize);
    const digest = createHash("sha256").update(slice).digest("hex");
    if (digest !== expectedSha256) {
      return Object.freeze({ ok: false, k3: -1, reason: "wasm-sha256-mismatch" });
    }
    if (!WebAssembly.validate(slice)) {
      return Object.freeze({ ok: false, k3: -1, reason: "wasm-invalid" });
    }
    const mod = new WebAssembly.Module(slice);
    if (WebAssembly.Module.imports(mod).length !== 0) {
      return Object.freeze({ ok: false, k3: -1, reason: "wasm-nonzero-imports" });
    }
    const instance = new WebAssembly.Instance(mod);
    return Object.freeze({
      ok: true,
      k3: 1,
      size: expectedSize,
      sha256: digest,
      exports: instance.exports,
    });
  } catch {
    return Object.freeze({ ok: false, k3: 0, reason: "wasm-load-unavailable" });
  } finally {
    if (fd !== undefined) {
      try {
        closeSync(fd);
      } catch {
        // fail-closed cleanup
      }
    }
    scrubBytes(buffer);
  }
}

function callWasm(gate, fnName, args) {
  try {
    const fn = gate[fnName];
    if (typeof fn !== "function") return -1;
    return fn(...args);
  } catch {
    return -1;
  } finally {
    scrubWasmMemory(gate);
  }
}

function initSchema(db) {
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA synchronous = FULL;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS ledger_meta (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      epoch INTEGER NOT NULL,
      owner_id INTEGER NOT NULL,
      high_water_fencing_token INTEGER NOT NULL,
      page_size INTEGER NOT NULL,
      ceiling_pages INTEGER NOT NULL,
      max_slots INTEGER NOT NULL,
      used_pages INTEGER NOT NULL,
      quarantined_pages INTEGER NOT NULL,
      active_slots INTEGER NOT NULL,
      version INTEGER NOT NULL,
      meta_sha256 TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS allocations (
      epoch INTEGER NOT NULL,
      allocation_id INTEGER NOT NULL,
      generation INTEGER NOT NULL,
      state INTEGER NOT NULL,
      bytes INTEGER NOT NULL,
      page_size INTEGER NOT NULL,
      charged_pages INTEGER NOT NULL,
      refunded INTEGER NOT NULL,
      worker_epoch INTEGER NOT NULL,
      worker_allocation_id INTEGER NOT NULL,
      worker_generation INTEGER NOT NULL,
      worker_bound INTEGER NOT NULL,
      quarantine_reason TEXT NOT NULL,
      row_sha256 TEXT NOT NULL,
      PRIMARY KEY (epoch, allocation_id, generation)
    );
    CREATE TABLE IF NOT EXISTS idempotency_keys (
      key TEXT PRIMARY KEY,
      op_type TEXT NOT NULL,
      epoch INTEGER NOT NULL,
      allocation_id INTEGER NOT NULL,
      generation INTEGER NOT NULL,
      payload_digest TEXT NOT NULL,
      applied_refund_bytes INTEGER NOT NULL,
      applied_refund_pages INTEGER NOT NULL,
      fencing_token INTEGER NOT NULL,
      row_sha256 TEXT NOT NULL
    );
  `);
}

function readMeta(db) {
  return db.prepare("SELECT * FROM ledger_meta WHERE id = 1").get();
}

function readAllocation(db, epoch, allocationId, generation) {
  return db
    .prepare(
      "SELECT * FROM allocations WHERE epoch = ? AND allocation_id = ? AND generation = ?",
    )
    .get(epoch, allocationId, generation);
}

function readIdempotencyKey(db, key) {
  return db.prepare("SELECT * FROM idempotency_keys WHERE key = ?").get(key);
}

function insertIdempotencyKey(db, row) {
  const hash = computeIdempotencyRowHash(row);
  const res = db
    .prepare(
      `INSERT INTO idempotency_keys
        (key, op_type, epoch, allocation_id, generation, payload_digest,
         applied_refund_bytes, applied_refund_pages, fencing_token, row_sha256)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      row.key,
      row.op_type,
      row.epoch,
      row.allocation_id,
      row.generation,
      row.payload_digest,
      row.applied_refund_bytes,
      row.applied_refund_pages,
      row.fencing_token,
      hash,
    );
  return res.changes === 1;
}

function verifyLedgerIntegrity(db) {
  const meta = readMeta(db);
  if (!meta) {
    return Object.freeze({
      integrityK3: 0,
      meta: null,
      recomputedUsedPages: 0,
      recomputedQuarantinedPages: 0,
      recomputedActiveSlots: 0,
    });
  }
  if (
    !isSafeInt32(meta.owner_id) ||
    meta.owner_id < 1 ||
    !isSafeInt32(meta.high_water_fencing_token) ||
    meta.high_water_fencing_token < 0
  ) {
    return Object.freeze({
      integrityK3: -1,
      meta,
      recomputedUsedPages: -1,
      recomputedQuarantinedPages: -1,
      recomputedActiveSlots: -1,
    });
  }
  const expectedMetaHash = computeMetaHash(meta);
  if (meta.meta_sha256 !== expectedMetaHash) {
    return Object.freeze({
      integrityK3: -1,
      meta,
      recomputedUsedPages: -1,
      recomputedQuarantinedPages: -1,
      recomputedActiveSlots: -1,
    });
  }
  const rows = db.prepare("SELECT * FROM allocations").all();
  let recomputedUsedPages = 0;
  let recomputedQuarantinedPages = 0;
  let recomputedActiveSlots = 0;
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (row.row_sha256 !== computeAllocationRowHash(row)) {
      return Object.freeze({
        integrityK3: -1,
        meta,
        recomputedUsedPages: -1,
        recomputedQuarantinedPages: -1,
        recomputedActiveSlots: -1,
      });
    }
    if (row.state === UAO_STATE.REFUNDED) {
      if (row.refunded !== 1) {
        return Object.freeze({
          integrityK3: -1,
          meta,
          recomputedUsedPages: -1,
          recomputedQuarantinedPages: -1,
          recomputedActiveSlots: -1,
        });
      }
    } else if (
      row.state === UAO_STATE.RESERVED ||
      row.state === UAO_STATE.BACKED_LIVE ||
      row.state === UAO_STATE.WIPING ||
      row.state === UAO_STATE.QUARANTINED
    ) {
      if (row.refunded !== 0) {
        return Object.freeze({
          integrityK3: -1,
          meta,
          recomputedUsedPages: -1,
          recomputedQuarantinedPages: -1,
          recomputedActiveSlots: -1,
        });
      }
      recomputedUsedPages += row.charged_pages;
      if (row.state === UAO_STATE.QUARANTINED) {
        recomputedQuarantinedPages += row.charged_pages;
      } else {
        recomputedActiveSlots += 1;
      }
    } else {
      return Object.freeze({
        integrityK3: -1,
        meta,
        recomputedUsedPages: -1,
        recomputedQuarantinedPages: -1,
        recomputedActiveSlots: -1,
      });
    }
  }
  const idemRows = db.prepare("SELECT * FROM idempotency_keys").all();
  for (let i = 0; i < idemRows.length; i += 1) {
    const idem = idemRows[i];
    if (
      idem.row_sha256 !== computeIdempotencyRowHash(idem) ||
      !isSafeInt32(idem.fencing_token) ||
      idem.fencing_token < 0 ||
      idem.fencing_token > meta.high_water_fencing_token
    ) {
      return Object.freeze({
        integrityK3: -1,
        meta,
        recomputedUsedPages: -1,
        recomputedQuarantinedPages: -1,
        recomputedActiveSlots: -1,
      });
    }
  }
  if (
    recomputedUsedPages !== meta.used_pages ||
    recomputedQuarantinedPages !== meta.quarantined_pages ||
    recomputedActiveSlots !== meta.active_slots
  ) {
    return Object.freeze({
      integrityK3: -1,
      meta,
      recomputedUsedPages,
      recomputedQuarantinedPages,
      recomputedActiveSlots,
    });
  }
  return Object.freeze({
    integrityK3: 1,
    meta,
    recomputedUsedPages,
    recomputedQuarantinedPages,
    recomputedActiveSlots,
  });
}

function updateMetaChecked(db, nextMeta, expectedVersion) {
  const hash = computeMetaHash(nextMeta);
  const res = db
    .prepare(
      `UPDATE ledger_meta
       SET used_pages = ?, quarantined_pages = ?, active_slots = ?,
           high_water_fencing_token = ?, version = ?, meta_sha256 = ?
       WHERE id = 1 AND version = ?`,
    )
    .run(
      nextMeta.used_pages,
      nextMeta.quarantined_pages,
      nextMeta.active_slots,
      nextMeta.high_water_fencing_token,
      nextMeta.version,
      hash,
      expectedVersion,
    );
  return res.changes === 1;
}

function updateAllocationChecked(db, row, expectedState) {
  const hash = computeAllocationRowHash(row);
  const res = db
    .prepare(
      `UPDATE allocations
       SET state = ?, refunded = ?, worker_epoch = ?, worker_allocation_id = ?,
           worker_generation = ?, worker_bound = ?, quarantine_reason = ?, row_sha256 = ?
       WHERE epoch = ? AND allocation_id = ? AND generation = ? AND state = ?`,
    )
    .run(
      row.state,
      row.refunded,
      row.worker_epoch,
      row.worker_allocation_id,
      row.worker_generation,
      row.worker_bound,
      row.quarantine_reason,
      hash,
      row.epoch,
      row.allocation_id,
      row.generation,
      expectedState,
    );
  return res.changes === 1;
}

function withImmediateTx(db, work) {
  let begun = false;
  try {
    db.exec("BEGIN IMMEDIATE;");
    begun = true;
    const result = work();
    if (result && result.commit === true) {
      db.exec("COMMIT;");
      begun = false;
      return result.value;
    }
    db.exec("ROLLBACK;");
    begun = false;
    return result ? result.value : Object.freeze({ ok: false, k3: -1, reason: "tx-aborted" });
  } catch {
    if (begun) {
      try {
        db.exec("ROLLBACK;");
      } catch {
        // fail-closed rollback
      }
    }
    return Object.freeze({ ok: false, k3: 0, reason: "tx-io-unavailable" });
  }
}

export function buildWorkerFrame(op, tuple, payload = {}) {
  return Object.freeze({
    protocol: "galerina-uao-rust-worker-v1",
    op,
    epoch: tuple.epoch,
    allocationId: tuple.allocationId,
    generation: tuple.generation,
    chargedPages: payload.chargedPages ?? 0,
    pageSize: payload.pageSize ?? 0,
  });
}

function evaluateFencingGate(gate, req, meta, tupleK3, requireFencingToken) {
  const hasTokenProp = Object.prototype.hasOwnProperty.call(req, "fencingToken");
  const hasTokenEvProp = Object.prototype.hasOwnProperty.call(req, "fencingTokenEvidence");
  const hasHwEvProp = Object.prototype.hasOwnProperty.call(req, "highWaterEvidence");
  const hasOwnerProp = Object.prototype.hasOwnProperty.call(req, "ownerId");
  const active = requireFencingToken || hasTokenProp || hasTokenEvProp || hasHwEvProp || hasOwnerProp;
  if (!active) {
    return Object.freeze({
      active: false,
      k3: 1,
      fencingToken: meta.high_water_fencing_token,
    });
  }

  let tokenEvidence;
  let fencingToken;
  if (hasTokenEvProp) {
    tokenEvidence = toInt32OrSentinel(req.fencingTokenEvidence, -1);
    fencingToken = isSafeInt32(req.fencingToken) ? req.fencingToken : 0;
  } else if (!hasTokenProp || req.fencingToken === undefined) {
    tokenEvidence = 0;
    fencingToken = 0;
  } else if (!isSafeInt32(req.fencingToken)) {
    tokenEvidence = -1;
    fencingToken = -1;
  } else {
    tokenEvidence = 1;
    fencingToken = req.fencingToken;
  }

  const highWaterEvidence = hasHwEvProp
    ? toInt32OrSentinel(req.highWaterEvidence, -1)
    : isSafeInt32(meta.high_water_fencing_token)
      ? 1
      : 0;

  const callerOwnerId = hasOwnerProp
    ? toInt32OrSentinel(req.ownerId, -1)
    : meta.owner_id;

  const k3 = callWasm(gate, "uaoFencingTokenK3", [
    fencingToken,
    toInt32OrSentinel(meta.high_water_fencing_token, -1),
    tokenEvidence,
    highWaterEvidence,
    callerOwnerId,
    toInt32OrSentinel(meta.owner_id, -1),
    tupleK3,
  ]);

  return Object.freeze({
    active: true,
    k3,
    fencingToken,
  });
}

function evaluateIdempotencyGate(
  gate,
  db,
  req,
  opType,
  tuple,
  row,
  meta,
  ledgerIntegrityK3,
  callerTotalFlag,
  baseAllocEligibleK3,
  requireIdempotencyKey,
) {
  const hasKeyProp = Object.prototype.hasOwnProperty.call(req, "idempotencyKey");
  const active = requireIdempotencyKey || hasKeyProp;
  if (!active) {
    return Object.freeze({
      active: false,
      action: UAO_IDEMPOTENCY_ACTION.APPLY_ONCE,
      applyK3: 1,
      key: "",
      digest: "",
      existing: null,
    });
  }

  const keyCheck = validateIdempotencyKey(req.idempotencyKey);
  const existing = keyCheck.evidence === 1 ? readIdempotencyKey(db, keyCheck.canonical) : null;

  const hasRefundBytes = Object.prototype.hasOwnProperty.call(req, "refundBytes") && req.refundBytes !== undefined;
  const refundBytesForDigest = hasRefundBytes ? req.refundBytes : row ? row.bytes : -1;
  const refundPagesForDigest = row ? row.charged_pages : 0;
  const ownerIdForDigest = Object.prototype.hasOwnProperty.call(req, "ownerId")
    ? req.ownerId
    : meta.owner_id;
  const payloadTag =
    req.payloadDigest !== undefined
      ? req.payloadDigest
      : req.idempotencyPayload !== undefined
        ? req.idempotencyPayload
        : "";

  const digest = computeCanonicalIdempotencyDigest(opType, tuple, {
    refundBytes: refundBytesForDigest,
    refundPages: refundPagesForDigest,
    untouchedProof: req.untouchedProof ?? 0,
    ownerId: ownerIdForDigest,
    payloadTag,
  });

  const keyRecordState = existing ? 1 : 0;
  const digestMatch = existing ? (existing.payload_digest === digest ? 1 : -1) : 0;
  const allocationMatch = existing
    ? existing.epoch === tuple.epoch &&
      existing.allocation_id === tuple.allocationId &&
      existing.generation === tuple.generation
      ? 1
      : -1
    : 0;
  const opMatch = existing ? (existing.op_type === opType ? 1 : -1) : 0;

  let allocEligibleK3 = baseAllocEligibleK3;
  if (!existing && hasRefundBytes && row && req.refundBytes !== row.bytes) {
    allocEligibleK3 = -1;
  }

  const action = callWasm(gate, "uaoIdempotencyAction", [
    keyCheck.evidence,
    ledgerIntegrityK3,
    keyRecordState,
    digestMatch,
    allocationMatch,
    opMatch,
    row ? row.refunded : 0,
    allocEligibleK3,
    callerTotalFlag,
  ]);
  const applyK3 = callWasm(gate, "uaoIdempotencyApplyK3", [action]);

  return Object.freeze({
    active: true,
    action,
    applyK3,
    key: keyCheck.canonical,
    digest,
    existing,
  });
}

export function openUnifiedAllocationOwner(options = {}) {
  const callerTotalFlag = hasCallerSuppliedTotal(options) ? 1 : 0;
  const requireFencingToken = options.requireFencingToken === true;
  const requireIdempotencyKey = options.requireIdempotencyKey === true;

  const wasmLoad = loadPinnedUnifiedAllocationWasm(
    options.wasmUrl,
    options.expectedWasmSize,
    options.expectedWasmSha256,
  );
  if (!wasmLoad.ok) {
    return Object.freeze({
      ok: false,
      k3: wasmLoad.k3,
      reason: wasmLoad.reason,
      close() {},
    });
  }
  const gate = wasmLoad.exports;

  if (callerTotalFlag !== 0) {
    const verdict = callWasm(gate, "uaoRestartRecoveryK3", [1, 0, 0, 1, 0, 1, 0]);
    return Object.freeze({
      ok: false,
      k3: verdict,
      reason: "caller-supplied-total-rejected",
      close() {},
    });
  }

  if (typeof options.dbPath !== "string" || options.dbPath.length === 0) {
    return Object.freeze({
      ok: false,
      k3: -1,
      reason: "invalid-db-path",
      close() {},
    });
  }

  let db;
  try {
    db = new DatabaseSync(options.dbPath);
    initSchema(db);
  } catch {
    return Object.freeze({
      ok: false,
      k3: 0,
      reason: "ledger-open-unavailable",
      close() {},
    });
  }

  const boot = withImmediateTx(db, () => {
    const existing = readMeta(db);
    if (!existing) {
      const pageSize = toInt32OrSentinel(options.pageSize, -1);
      const ceilingPages = toInt32OrSentinel(options.ceilingPages, -1);
      const maxSlots = toInt32OrSentinel(options.maxSlots, -1);
      const epoch = toInt32OrSentinel(options.epoch ?? 1, -1);
      const ownerId = toInt32OrSentinel(options.ownerId ?? 1, -1);
      const initialFencingToken = toInt32OrSentinel(options.initialFencingToken ?? 0, -1);
      if (callWasm(gate, "uaoIsPowerOfTwoPageSize", [pageSize]) !== 1) {
        return { commit: false, value: Object.freeze({ ok: false, k3: -1, reason: "invalid-page-size" }) };
      }
      if (ceilingPages < 1 || maxSlots < 1 || epoch < 1 || ownerId < 1 || initialFencingToken < 0) {
        return { commit: false, value: Object.freeze({ ok: false, k3: -1, reason: "invalid-owner-config" }) };
      }
      const initialMeta = {
        epoch,
        owner_id: ownerId,
        high_water_fencing_token: initialFencingToken,
        page_size: pageSize,
        ceiling_pages: ceilingPages,
        max_slots: maxSlots,
        used_pages: 0,
        quarantined_pages: 0,
        active_slots: 0,
        version: 0,
      };
      const metaHash = computeMetaHash(initialMeta);
      db.prepare(
        `INSERT INTO ledger_meta
          (id, epoch, owner_id, high_water_fencing_token, page_size, ceiling_pages, max_slots,
           used_pages, quarantined_pages, active_slots, version, meta_sha256)
         VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        initialMeta.epoch,
        initialMeta.owner_id,
        initialMeta.high_water_fencing_token,
        initialMeta.page_size,
        initialMeta.ceiling_pages,
        initialMeta.max_slots,
        initialMeta.used_pages,
        initialMeta.quarantined_pages,
        initialMeta.active_slots,
        initialMeta.version,
        metaHash,
      );
      return {
        commit: true,
        value: Object.freeze({ ok: true, k3: 1, restarted: false, meta: initialMeta }),
      };
    }

    const check = verifyLedgerIntegrity(db);
    const recoveryK3 = callWasm(gate, "uaoRestartRecoveryK3", [
      check.integrityK3,
      toInt32OrSentinel(check.recomputedUsedPages, -1),
      toInt32OrSentinel(existing.used_pages, -1),
      toInt32OrSentinel(existing.ceiling_pages, -1),
      toInt32OrSentinel(check.recomputedQuarantinedPages, -1),
      callerTotalFlag,
      toInt32OrSentinel(existing.version, -1),
    ]);
    if (recoveryK3 !== 1) {
      return {
        commit: false,
        value: Object.freeze({
          ok: false,
          k3: recoveryK3,
          reason: check.integrityK3 === -1 ? "ledger-tampered" : "restart-recovery-refused",
        }),
      };
    }
    return {
      commit: true,
      value: Object.freeze({ ok: true, k3: 1, restarted: true, meta: existing }),
    };
  });

  if (!boot.ok) {
    try {
      db.close();
    } catch {
      // fail-closed close
    }
    return Object.freeze({
      ok: false,
      k3: boot.k3,
      reason: boot.reason,
      close() {},
    });
  }

  let closed = false;

  function ensureOpen() {
    if (closed) {
      return Object.freeze({ ok: false, k3: -1, reason: "owner-closed" });
    }
    return null;
  }

  function snapshot() {
    const err = ensureOpen();
    if (err) return err;
    const check = verifyLedgerIntegrity(db);
    if (check.integrityK3 !== 1 || !check.meta) {
      return Object.freeze({ ok: false, k3: check.integrityK3, reason: "ledger-integrity-failed" });
    }
    return Object.freeze({
      ok: true,
      k3: 1,
      epoch: check.meta.epoch,
      ownerId: check.meta.owner_id,
      highWaterFencingToken: check.meta.high_water_fencing_token,
      pageSize: check.meta.page_size,
      ceilingPages: check.meta.ceiling_pages,
      maxSlots: check.meta.max_slots,
      usedPages: check.meta.used_pages,
      quarantinedPages: check.meta.quarantined_pages,
      activeSlots: check.meta.active_slots,
      version: check.meta.version,
    });
  }

  function reserve(req = {}) {
    const err = ensureOpen();
    if (err) return err;
    const reqCallerTotal = hasCallerSuppliedTotal(req) ? 1 : 0;
    const bytes = toInt32OrSentinel(req.bytes, -1);
    const epoch = toInt32OrSentinel(req.epoch, -1);
    const allocationId = toInt32OrSentinel(req.allocationId, -1);
    const generation = toInt32OrSentinel(req.generation, -1);
    const explicitExpectedVersion =
      req.expectedLedgerVersion !== undefined
        ? toInt32OrSentinel(req.expectedLedgerVersion, -1)
        : null;

    return withImmediateTx(db, () => {
      const check = verifyLedgerIntegrity(db);
      if (check.integrityK3 !== 1 || !check.meta) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: check.integrityK3, reason: "ledger-integrity-failed" }),
        };
      }
      const meta = check.meta;
      const tupleValid = epoch >= 1 && allocationId >= 1 && generation >= 1 && epoch === meta.epoch;
      const tupleK3 = tupleValid ? 1 : -1;
      const fencing = evaluateFencingGate(gate, req, meta, tupleK3, requireFencingToken);
      if (fencing.active && fencing.k3 !== 1) {
        return {
          commit: false,
          value: Object.freeze({
            ok: false,
            k3: fencing.k3,
            reason: fencing.k3 === 0 ? "fencing-token-unverified" : "fencing-token-denied",
            highWaterFencingToken: meta.high_water_fencing_token,
            usedPages: meta.used_pages,
            version: meta.version,
          }),
        };
      }
      if (!tupleValid) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: -1, reason: "tuple-invalid-or-wrong-epoch" }),
        };
      }
      const existing = readAllocation(db, epoch, allocationId, generation);
      if (existing) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: -1, reason: "duplicate-allocation-tuple" }),
        };
      }
      const expectedVer = explicitExpectedVersion !== null ? explicitExpectedVersion : meta.version;
      const chargedPages = callWasm(gate, "uaoComputeChargedPages", [
        bytes,
        meta.page_size,
        reqCallerTotal,
      ]);
      const admitK3 = callWasm(gate, "uaoReserveCommitK3", [
        bytes,
        meta.page_size,
        reqCallerTotal,
        meta.used_pages,
        meta.ceiling_pages,
        expectedVer,
        meta.version,
        meta.active_slots,
        meta.max_slots,
        check.integrityK3,
      ]);
      if (admitK3 !== 1 || chargedPages < 1) {
        return {
          commit: false,
          value: Object.freeze({
            ok: false,
            k3: admitK3 === 1 ? -1 : admitK3,
            reason:
              reqCallerTotal !== 0
                ? "caller-supplied-total-rejected"
                : expectedVer !== meta.version
                  ? "last-page-race-stale-version"
                  : "reserve-denied",
            usedPages: meta.used_pages,
            ceilingPages: meta.ceiling_pages,
            highWaterFencingToken: meta.high_water_fencing_token,
            version: meta.version,
          }),
        };
      }
      const nextRow = {
        epoch,
        allocation_id: allocationId,
        generation,
        state: UAO_STATE.RESERVED,
        bytes,
        page_size: meta.page_size,
        charged_pages: chargedPages,
        refunded: 0,
        worker_epoch: 0,
        worker_allocation_id: 0,
        worker_generation: 0,
        worker_bound: 0,
        quarantine_reason: "",
      };
      const rowHash = computeAllocationRowHash(nextRow);
      db.prepare(
        `INSERT INTO allocations
          (epoch, allocation_id, generation, state, bytes, page_size, charged_pages, refunded,
           worker_epoch, worker_allocation_id, worker_generation, worker_bound, quarantine_reason, row_sha256)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        nextRow.epoch,
        nextRow.allocation_id,
        nextRow.generation,
        nextRow.state,
        nextRow.bytes,
        nextRow.page_size,
        nextRow.charged_pages,
        nextRow.refunded,
        nextRow.worker_epoch,
        nextRow.worker_allocation_id,
        nextRow.worker_generation,
        nextRow.worker_bound,
        nextRow.quarantine_reason,
        rowHash,
      );
      const nextMeta = {
        ...meta,
        used_pages: meta.used_pages + chargedPages,
        active_slots: meta.active_slots + 1,
        high_water_fencing_token: fencing.active
          ? fencing.fencingToken
          : meta.high_water_fencing_token,
        version: meta.version + 1,
      };
      if (!updateMetaChecked(db, nextMeta, meta.version)) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: -1, reason: "atomic-version-conflict" }),
        };
      }
      return {
        commit: true,
        value: Object.freeze({
          ok: true,
          k3: 1,
          epoch,
          allocationId,
          generation,
          state: UAO_STATE.RESERVED,
          chargedPages,
          usedPages: nextMeta.used_pages,
          ceilingPages: nextMeta.ceiling_pages,
          highWaterFencingToken: nextMeta.high_water_fencing_token,
          version: nextMeta.version,
        }),
      };
    });
  }

  function quarantineAllocation(tuple, reasonText, finalK3) {
    return withImmediateTx(db, () => {
      const check = verifyLedgerIntegrity(db);
      if (check.integrityK3 !== 1 || !check.meta) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: check.integrityK3, reason: "ledger-integrity-failed" }),
        };
      }
      const meta = check.meta;
      const row = readAllocation(db, tuple.epoch, tuple.allocationId, tuple.generation);
      if (!row) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: -1, reason: "allocation-not-found" }),
        };
      }
      const transK3 = callWasm(gate, "uaoTransitionK3", [row.state, UAO_STATE.QUARANTINED]);
      if (transK3 !== 1) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: -1, reason: "invalid-quarantine-transition", state: row.state }),
        };
      }
      const nextRow = {
        ...row,
        state: UAO_STATE.QUARANTINED,
        quarantine_reason: String(reasonText || "quarantined"),
      };
      if (!updateAllocationChecked(db, nextRow, row.state)) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: -1, reason: "quarantine-update-conflict" }),
        };
      }
      const nextMeta = {
        ...meta,
        quarantined_pages: meta.quarantined_pages + row.charged_pages,
        active_slots: meta.active_slots - 1,
        version: meta.version + 1,
      };
      if (!updateMetaChecked(db, nextMeta, meta.version)) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: -1, reason: "quarantine-meta-conflict" }),
        };
      }
      return {
        commit: true,
        value: Object.freeze({
          ok: false,
          k3: finalK3,
          state: UAO_STATE.QUARANTINED,
          reason: nextRow.quarantine_reason,
          chargedPages: row.charged_pages,
          usedPages: nextMeta.used_pages,
          quarantinedPages: nextMeta.quarantined_pages,
          highWaterFencingToken: nextMeta.high_water_fencing_token,
          version: nextMeta.version,
        }),
      };
    });
  }

  function bindWorker(req = {}, workerAdapter) {
    const err = ensureOpen();
    if (err) return err;
    if (hasCallerSuppliedTotal(req)) {
      return Object.freeze({ ok: false, k3: -1, reason: "caller-supplied-total-rejected" });
    }
    const tuple = {
      epoch: toInt32OrSentinel(req.epoch, -1),
      allocationId: toInt32OrSentinel(req.allocationId, -1),
      generation: toInt32OrSentinel(req.generation, -1),
    };

    const metaBefore = readMeta(db);
    if (!metaBefore) {
      return Object.freeze({ ok: false, k3: 0, reason: "ledger-integrity-failed" });
    }
    const rowBefore = readAllocation(db, tuple.epoch, tuple.allocationId, tuple.generation);
    const preTupleK3 =
      rowBefore && tuple.epoch === metaBefore.epoch && tuple.epoch >= 1 && tuple.allocationId >= 1 && tuple.generation >= 1
        ? 1
        : -1;
    const preFencing = evaluateFencingGate(gate, req, metaBefore, preTupleK3, requireFencingToken);
    if (preFencing.active && preFencing.k3 !== 1) {
      return Object.freeze({
        ok: false,
        k3: preFencing.k3,
        reason: preFencing.k3 === 0 ? "fencing-token-unverified" : "fencing-token-denied",
        highWaterFencingToken: metaBefore.high_water_fencing_token,
      });
    }
    if (!rowBefore) {
      return Object.freeze({ ok: false, k3: -1, reason: "allocation-not-found" });
    }
    if (callWasm(gate, "uaoTransitionK3", [rowBefore.state, UAO_STATE.BACKED_LIVE]) !== 1) {
      return Object.freeze({ ok: false, k3: -1, reason: "invalid-bind-state", state: rowBefore.state });
    }

    const frame = buildWorkerFrame("BIND", tuple, {
      chargedPages: rowBefore.charged_pages,
      pageSize: rowBefore.page_size,
    });

    // Slice 14: durably record that binding started before calling the worker.
    // worker_bound = 2 means binding started; such a reservation is never
    // untouched, including after a crash or restart.
    const bindingStarted = withImmediateTx(db, () => {
      const check = verifyLedgerIntegrity(db);
      if (check.integrityK3 !== 1 || !check.meta) {
        return { commit: false, value: Object.freeze({ ok: false, k3: check.integrityK3, reason: "ledger-integrity-failed" }) };
      }
      const row = readAllocation(db, tuple.epoch, tuple.allocationId, tuple.generation);
      const loaded = loadAllocationLifecycleGate();
      if (loaded.k3 !== 1) {
        return { commit: false, value: Object.freeze({ ok: false, k3: loaded.k3, reason: "lifecycle-gate-unavailable" }) };
      }
      const lc = loaded.gate;
      const binding = row
        ? lc.allocationLifecycleBindK3(tuple.epoch, tuple.allocationId, tuple.generation, check.meta.epoch, row.allocation_id, row.generation)
        : -1;
      const fencing = evaluateFencingGate(gate, req, check.meta, binding, requireFencingToken);
      const permission = fencing.active ? fencing.k3 : 1;
      const untouched = row && row.worker_bound === 0 ? 1 : -1;
      const verdict = lc.allocationLifecycleTransitionK3(2, row ? row.state : 0, 6, check.integrityK3, permission, binding, untouched);
      if (verdict !== 1) {
        return { commit: false, value: Object.freeze({ ok: false, k3: verdict, reason: "binding-already-started-or-refused" }) };
      }
      if (!updateAllocationChecked(db, { ...row, worker_bound: 2 }, UAO_STATE.RESERVED)) {
        return { commit: false, value: Object.freeze({ ok: false, k3: -1, reason: "bind-update-conflict" }) };
      }
      if (!updateMetaChecked(db, { ...check.meta, version: check.meta.version + 1 }, check.meta.version)) {
        return { commit: false, value: Object.freeze({ ok: false, k3: -1, reason: "bind-meta-conflict" }) };
      }
      return { commit: true, value: Object.freeze({ ok: true, k3: 1 }) };
    });
    if (!bindingStarted.ok) return bindingStarted;

    let workerReply;
    try {
      if (!workerAdapter || typeof workerAdapter.bind !== "function") {
        workerReply = { workerAlive: 0, workerExitCode: 0, crashConfirmed: 0, workerBoundEvidence: 0 };
      } else {
        workerReply = workerAdapter.bind(frame);
      }
    } catch {
      workerReply = { workerAlive: -1, workerExitCode: 1, crashConfirmed: 1, workerBoundEvidence: -1 };
    }

    const healthK3 = callWasm(gate, "uaoWorkerHealthK3", [
      toInt32OrSentinel(workerReply?.workerAlive, 0),
      toInt32OrSentinel(workerReply?.workerExitCode, 0),
      toInt32OrSentinel(workerReply?.crashConfirmed, 0),
      1,
    ]);
    const healthDisp = callWasm(gate, "uaoWorkerDeathQuarantineState", [healthK3]);
    if (healthK3 !== 1 || healthDisp !== 1) {
      return quarantineAllocation(tuple, "worker-death-during-bind", healthK3);
    }

    const tupleK3 = callWasm(gate, "uaoBindTupleK3", [
      tuple.epoch,
      tuple.allocationId,
      tuple.generation,
      rowBefore.epoch,
      rowBefore.allocation_id,
      rowBefore.generation,
      toInt32OrSentinel(workerReply?.workerEpoch, -1),
      toInt32OrSentinel(workerReply?.workerAllocationId, -1),
      toInt32OrSentinel(workerReply?.workerGeneration, -1),
      toInt32OrSentinel(workerReply?.workerBoundEvidence, 0),
    ]);
    if (tupleK3 !== 1) {
      return quarantineAllocation(tuple, "worker-tuple-binding-failed", tupleK3);
    }

    return withImmediateTx(db, () => {
      const check = verifyLedgerIntegrity(db);
      if (check.integrityK3 !== 1 || !check.meta) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: check.integrityK3, reason: "ledger-integrity-failed" }),
        };
      }
      const fencing = evaluateFencingGate(gate, req, check.meta, tupleK3, requireFencingToken);
      if (fencing.active && fencing.k3 !== 1) {
        return {
          commit: false,
          value: Object.freeze({
            ok: false,
            k3: fencing.k3,
            reason: fencing.k3 === 0 ? "fencing-token-unverified" : "fencing-token-denied",
            highWaterFencingToken: check.meta.high_water_fencing_token,
          }),
        };
      }
      const row = readAllocation(db, tuple.epoch, tuple.allocationId, tuple.generation);
      const loaded = loadAllocationLifecycleGate();
      if (!row || row.worker_bound !== 2 || loaded.k3 !== 1 ||
          loaded.gate.allocationLifecycleTransitionK3(3, 6, 2, 1, 1, 1, 1) !== 1 ||
          callWasm(gate, "uaoTransitionK3", [row.state, UAO_STATE.BACKED_LIVE]) !== 1) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: -1, reason: "bind-state-changed" }),
        };
      }
      const nextRow = {
        ...row,
        state: UAO_STATE.BACKED_LIVE,
        worker_epoch: workerReply.workerEpoch,
        worker_allocation_id: workerReply.workerAllocationId,
        worker_generation: workerReply.workerGeneration,
        worker_bound: 1,
      };
      if (!updateAllocationChecked(db, nextRow, UAO_STATE.RESERVED)) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: -1, reason: "bind-update-conflict" }),
        };
      }
      const nextMeta = {
        ...check.meta,
        high_water_fencing_token: fencing.active
          ? fencing.fencingToken
          : check.meta.high_water_fencing_token,
        version: check.meta.version + 1,
      };
      if (!updateMetaChecked(db, nextMeta, check.meta.version)) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: -1, reason: "bind-meta-conflict" }),
        };
      }
      return {
        commit: true,
        value: Object.freeze({
          ok: true,
          k3: 1,
          epoch: row.epoch,
          allocationId: row.allocation_id,
          generation: row.generation,
          state: UAO_STATE.BACKED_LIVE,
          chargedPages: row.charged_pages,
          usedPages: nextMeta.used_pages,
          highWaterFencingToken: nextMeta.high_water_fencing_token,
          version: nextMeta.version,
        }),
      };
    });
  }

  function releaseAndWipe(req = {}, workerAdapter) {
    const err = ensureOpen();
    if (err) return err;
    const reqCallerTotal = hasCallerSuppliedTotal(req) ? 1 : 0;
    const tuple = {
      epoch: toInt32OrSentinel(req.epoch, -1),
      allocationId: toInt32OrSentinel(req.allocationId, -1),
      generation: toInt32OrSentinel(req.generation, -1),
    };

    // Step 1: Atomic fencing + idempotency pre-check and BACKED_LIVE (2) -> WIPING (3)
    const enteredWiping = withImmediateTx(db, () => {
      const check = verifyLedgerIntegrity(db);
      if (check.integrityK3 !== 1 || !check.meta) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: check.integrityK3, reason: "ledger-integrity-failed" }),
        };
      }
      const meta = check.meta;
      const row = readAllocation(db, tuple.epoch, tuple.allocationId, tuple.generation);
      const tupleK3 =
        row && tuple.epoch === meta.epoch && tuple.epoch >= 1 && tuple.allocationId >= 1 && tuple.generation >= 1
          ? 1
          : -1;

      if (reqCallerTotal !== 0) {
        const verdict = callWasm(gate, "uaoRefundGateK3", [
          row ? row.state : 0,
          row ? row.refunded : 0,
          1,
          1,
          0,
          row ? row.charged_pages : 1,
          row ? row.charged_pages : 1,
          1,
        ]);
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: verdict, reason: "caller-supplied-total-rejected" }),
        };
      }

      const fencing = evaluateFencingGate(gate, req, meta, tupleK3, requireFencingToken);
      if (fencing.active && fencing.k3 !== 1) {
        return {
          commit: false,
          value: Object.freeze({
            ok: false,
            k3: fencing.k3,
            reason: fencing.k3 === 0 ? "fencing-token-unverified" : "fencing-token-denied",
            highWaterFencingToken: meta.high_water_fencing_token,
            usedPages: meta.used_pages,
          }),
        };
      }

      const baseEligibleK3 = row && row.state === UAO_STATE.BACKED_LIVE ? 1 : -1;
      const idem = evaluateIdempotencyGate(
        gate,
        db,
        req,
        "RELEASE_AND_WIPE",
        tuple,
        row,
        meta,
        check.integrityK3,
        reqCallerTotal,
        baseEligibleK3,
        requireIdempotencyKey,
      );

      if (idem.active && idem.action === UAO_IDEMPOTENCY_ACTION.IDEMPOTENT_NOOP) {
        let nextMeta = meta;
        if (fencing.active) {
          nextMeta = {
            ...meta,
            high_water_fencing_token: fencing.fencingToken,
            version: meta.version + 1,
          };
          if (!updateMetaChecked(db, nextMeta, meta.version)) {
            return {
              commit: false,
              value: Object.freeze({ ok: false, k3: -1, reason: "idempotent-replay-meta-conflict" }),
            };
          }
        }
        return {
          commit: fencing.active,
          value: Object.freeze({
            ok: true,
            k3: 1,
            idempotentReplay: true,
            idempotencyKey: idem.key,
            epoch: idem.existing.epoch,
            allocationId: idem.existing.allocation_id,
            generation: idem.existing.generation,
            state: UAO_STATE.REFUNDED,
            refundedPages: 0,
            refundedBytes: 0,
            originalRefundedPages: idem.existing.applied_refund_pages,
            originalRefundedBytes: idem.existing.applied_refund_bytes,
            usedPages: nextMeta.used_pages,
            highWaterFencingToken: nextMeta.high_water_fencing_token,
            version: nextMeta.version,
          }),
        };
      }

      if (idem.active && idem.action !== UAO_IDEMPOTENCY_ACTION.APPLY_ONCE) {
        const reason = idem.existing
          ? "idempotency-key-conflict"
          : row && (row.state === UAO_STATE.REFUNDED || row.refunded === 1)
            ? "double-refund-denied"
            : row && row.state === UAO_STATE.QUARANTINED
              ? "quarantined-allocation-cannot-refund"
              : idem.action === UAO_IDEMPOTENCY_ACTION.UNKNOWN
                ? "idempotency-key-unverified"
                : "idempotency-denied";
        return {
          commit: false,
          value: Object.freeze({
            ok: false,
            k3: idem.applyK3,
            state: row ? row.state : -1,
            reason,
            usedPages: meta.used_pages,
            highWaterFencingToken: meta.high_water_fencing_token,
          }),
        };
      }

      if (!row) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: -1, reason: "allocation-not-found" }),
        };
      }

      if (row.state === UAO_STATE.REFUNDED || row.refunded === 1) {
        const dblK3 = callWasm(gate, "uaoRefundGateK3", [
          row.state,
          row.refunded,
          1,
          1,
          0,
          row.charged_pages,
          meta.used_pages,
          0,
        ]);
        return {
          commit: false,
          value: Object.freeze({
            ok: false,
            k3: dblK3,
            state: row.state,
            reason: "double-refund-denied",
            usedPages: meta.used_pages,
          }),
        };
      }

      if (row.state === UAO_STATE.QUARANTINED) {
        const qK3 = callWasm(gate, "uaoRefundGateK3", [
          row.state,
          row.refunded,
          1,
          1,
          0,
          row.charged_pages,
          meta.used_pages,
          0,
        ]);
        return {
          commit: false,
          value: Object.freeze({
            ok: false,
            k3: qK3,
            state: row.state,
            reason: "quarantined-allocation-cannot-refund",
            usedPages: meta.used_pages,
          }),
        };
      }

      if (callWasm(gate, "uaoTransitionK3", [row.state, UAO_STATE.WIPING]) !== 1) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: -1, reason: "invalid-wipe-entry-state", state: row.state }),
        };
      }

      const nextRow = { ...row, state: UAO_STATE.WIPING };
      if (!updateAllocationChecked(db, nextRow, UAO_STATE.BACKED_LIVE)) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: -1, reason: "wipe-entry-conflict" }),
        };
      }
      const nextMeta = {
        ...meta,
        high_water_fencing_token: fencing.active
          ? fencing.fencingToken
          : meta.high_water_fencing_token,
        version: meta.version + 1,
      };
      if (!updateMetaChecked(db, nextMeta, meta.version)) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: -1, reason: "wipe-entry-meta-conflict" }),
        };
      }
      return {
        commit: true,
        value: Object.freeze({
          ok: true,
          k3: 1,
          proceedToWipe: true,
          row: nextRow,
          fencing,
          idem,
        }),
      };
    });

    if (!enteredWiping.ok || enteredWiping.idempotentReplay === true) {
      return enteredWiping;
    }

    const rowBefore = enteredWiping.row;
    const fencingPre = enteredWiping.fencing;
    const idemPre = enteredWiping.idem;

    // Step 2: Execute worker wipe + read-back verification + unmap + close
    const frame = buildWorkerFrame("WIPE_AND_RELEASE", tuple, {
      chargedPages: rowBefore.charged_pages,
      pageSize: rowBefore.page_size,
    });

    let wipeReply;
    try {
      if (!workerAdapter || typeof workerAdapter.wipeAndRelease !== "function") {
        wipeReply = {
          workerAlive: 0,
          workerExitCode: 0,
          crashConfirmed: 0,
          wipeExecuted: 0,
          readBackZeroConfirmed: 0,
          unmappedConfirmed: 0,
          handleClosed: 0,
        };
      } else {
        wipeReply = workerAdapter.wipeAndRelease(frame);
      }
    } catch {
      wipeReply = {
        workerAlive: -1,
        workerExitCode: 1,
        crashConfirmed: 1,
        wipeExecuted: -1,
        readBackZeroConfirmed: -1,
        unmappedConfirmed: -1,
        handleClosed: -1,
      };
    }

    const healthK3 = callWasm(gate, "uaoWorkerHealthK3", [
      toInt32OrSentinel(wipeReply?.workerAlive, 0),
      toInt32OrSentinel(wipeReply?.workerExitCode, 0),
      toInt32OrSentinel(wipeReply?.crashConfirmed, 0),
      1,
    ]);
    const tupleK3 = callWasm(gate, "uaoBindTupleK3", [
      tuple.epoch,
      tuple.allocationId,
      tuple.generation,
      rowBefore.epoch,
      rowBefore.allocation_id,
      rowBefore.generation,
      toInt32OrSentinel(wipeReply?.workerEpoch ?? rowBefore.worker_epoch, -1),
      toInt32OrSentinel(wipeReply?.workerAllocationId ?? rowBefore.worker_allocation_id, -1),
      toInt32OrSentinel(wipeReply?.workerGeneration ?? rowBefore.worker_generation, -1),
      toInt32OrSentinel(wipeReply?.workerBoundEvidence ?? rowBefore.worker_bound, 0),
    ]);
    const wipeK3 = callWasm(gate, "uaoWipeVerifyK3", [
      toInt32OrSentinel(wipeReply?.wipeExecuted, 0),
      toInt32OrSentinel(wipeReply?.readBackZeroConfirmed, 0),
      toInt32OrSentinel(wipeReply?.unmappedConfirmed, 0),
      toInt32OrSentinel(wipeReply?.handleClosed, 0),
      healthK3,
    ]);

    if (healthK3 !== 1) {
      return quarantineAllocation(tuple, "worker-death-during-wipe", healthK3);
    }
    if (wipeK3 !== 1) {
      return quarantineAllocation(tuple, "wipe-verification-failed", wipeK3);
    }
    if (tupleK3 !== 1) {
      return quarantineAllocation(tuple, "wipe-tuple-mismatch", tupleK3);
    }

    // Step 3: Commit REFUNDED (5), record idempotency key, and credit chargedPages exactly once
    return withImmediateTx(db, () => {
      const check = verifyLedgerIntegrity(db);
      if (check.integrityK3 !== 1 || !check.meta) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: check.integrityK3, reason: "ledger-integrity-failed" }),
        };
      }
      const meta = check.meta;
      if (fencingPre.active && meta.high_water_fencing_token !== fencingPre.fencingToken) {
        return {
          commit: false,
          value: Object.freeze({
            ok: false,
            k3: -1,
            reason: "fencing-token-superseded",
            highWaterFencingToken: meta.high_water_fencing_token,
            usedPages: meta.used_pages,
          }),
        };
      }
      const row = readAllocation(db, tuple.epoch, tuple.allocationId, tuple.generation);
      if (!row) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: -1, reason: "allocation-not-found" }),
        };
      }
      const refundK3 = callWasm(gate, "uaoRefundGateK3", [
        row.state,
        row.refunded,
        tupleK3,
        wipeK3,
        0,
        row.charged_pages,
        meta.used_pages,
        reqCallerTotal,
      ]);
      const transK3 = callWasm(gate, "uaoTransitionK3", [row.state, UAO_STATE.REFUNDED]);
      const combinedK3 = idemPre.active
        ? callWasm(gate, "uaoFencedIdempotentGateK3", [1, idemPre.action])
        : 1;
      if (refundK3 !== 1 || transK3 !== 1 || combinedK3 !== 1) {
        return {
          commit: false,
          value: Object.freeze({
            ok: false,
            k3: refundK3 !== 1 ? refundK3 : combinedK3 !== 1 ? combinedK3 : -1,
            state: row.state,
            reason: "refund-gate-refused",
            usedPages: meta.used_pages,
          }),
        };
      }
      const nextRow = {
        ...row,
        state: UAO_STATE.REFUNDED,
        refunded: 1,
      };
      if (!updateAllocationChecked(db, nextRow, UAO_STATE.WIPING)) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: -1, reason: "refund-update-conflict" }),
        };
      }
      if (idemPre.active) {
        const inserted = insertIdempotencyKey(db, {
          key: idemPre.key,
          op_type: "RELEASE_AND_WIPE",
          epoch: row.epoch,
          allocation_id: row.allocation_id,
          generation: row.generation,
          payload_digest: idemPre.digest,
          applied_refund_bytes: row.bytes,
          applied_refund_pages: row.charged_pages,
          fencing_token: fencingPre.active
            ? fencingPre.fencingToken
            : meta.high_water_fencing_token,
        });
        if (!inserted) {
          return {
            commit: false,
            value: Object.freeze({ ok: false, k3: -1, reason: "idempotency-insert-conflict" }),
          };
        }
      }
      const nextMeta = {
        ...meta,
        used_pages: meta.used_pages - row.charged_pages,
        active_slots: meta.active_slots - 1,
        version: meta.version + 1,
      };
      if (!updateMetaChecked(db, nextMeta, meta.version)) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: -1, reason: "refund-meta-conflict" }),
        };
      }
      return {
        commit: true,
        value: Object.freeze({
          ok: true,
          k3: 1,
          idempotentReplay: false,
          idempotencyKey: idemPre.active ? idemPre.key : undefined,
          epoch: row.epoch,
          allocationId: row.allocation_id,
          generation: row.generation,
          state: UAO_STATE.REFUNDED,
          refundedPages: row.charged_pages,
          refundedBytes: row.bytes,
          usedPages: nextMeta.used_pages,
          highWaterFencingToken: nextMeta.high_water_fencing_token,
          version: nextMeta.version,
        }),
      };
    });
  }

  function cancelUntouched(req = {}) {
    const err = ensureOpen();
    if (err) return err;
    const reqCallerTotal = hasCallerSuppliedTotal(req) ? 1 : 0;
    const tuple = {
      epoch: toInt32OrSentinel(req.epoch, -1),
      allocationId: toInt32OrSentinel(req.allocationId, -1),
      generation: toInt32OrSentinel(req.generation, -1),
    };
    const untouchedProof = toInt32OrSentinel(req.untouchedProof, 0);

    return withImmediateTx(db, () => {
      const check = verifyLedgerIntegrity(db);
      if (check.integrityK3 !== 1 || !check.meta) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: check.integrityK3, reason: "ledger-integrity-failed" }),
        };
      }
      const meta = check.meta;
      const row = readAllocation(db, tuple.epoch, tuple.allocationId, tuple.generation);
      const preTupleK3 =
        row && tuple.epoch === meta.epoch && tuple.epoch >= 1 && tuple.allocationId >= 1 && tuple.generation >= 1
          ? 1
          : -1;

      const fencing = evaluateFencingGate(gate, req, meta, preTupleK3, requireFencingToken);
      if (fencing.active && fencing.k3 !== 1) {
        return {
          commit: false,
          value: Object.freeze({
            ok: false,
            k3: fencing.k3,
            reason: fencing.k3 === 0 ? "fencing-token-unverified" : "fencing-token-denied",
            highWaterFencingToken: meta.high_water_fencing_token,
            usedPages: meta.used_pages,
          }),
        };
      }

      const baseEligibleK3 = row && row.state === UAO_STATE.RESERVED ? 1 : -1;
      const idem = evaluateIdempotencyGate(
        gate,
        db,
        req,
        "CANCEL_UNTOUCHED",
        tuple,
        row,
        meta,
        check.integrityK3,
        reqCallerTotal,
        baseEligibleK3,
        requireIdempotencyKey,
      );

      if (idem.active && idem.action === UAO_IDEMPOTENCY_ACTION.IDEMPOTENT_NOOP) {
        let nextMeta = meta;
        if (fencing.active) {
          nextMeta = {
            ...meta,
            high_water_fencing_token: fencing.fencingToken,
            version: meta.version + 1,
          };
          if (!updateMetaChecked(db, nextMeta, meta.version)) {
            return {
              commit: false,
              value: Object.freeze({ ok: false, k3: -1, reason: "idempotent-replay-meta-conflict" }),
            };
          }
        }
        return {
          commit: fencing.active,
          value: Object.freeze({
            ok: true,
            k3: 1,
            idempotentReplay: true,
            idempotencyKey: idem.key,
            state: UAO_STATE.REFUNDED,
            refundedPages: 0,
            refundedBytes: 0,
            originalRefundedPages: idem.existing.applied_refund_pages,
            originalRefundedBytes: idem.existing.applied_refund_bytes,
            usedPages: nextMeta.used_pages,
            highWaterFencingToken: nextMeta.high_water_fencing_token,
            version: nextMeta.version,
          }),
        };
      }

      if (idem.active && idem.action !== UAO_IDEMPOTENCY_ACTION.APPLY_ONCE) {
        const reason = idem.existing
          ? "idempotency-key-conflict"
          : row && row.refunded === 1
            ? "double-refund-denied"
            : idem.action === UAO_IDEMPOTENCY_ACTION.UNKNOWN
              ? "idempotency-key-unverified"
              : "idempotency-denied";
        return {
          commit: false,
          value: Object.freeze({
            ok: false,
            k3: idem.applyK3,
            state: row ? row.state : -1,
            reason,
            usedPages: meta.used_pages,
            highWaterFencingToken: meta.high_water_fencing_token,
          }),
        };
      }

      if (!row) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: -1, reason: "allocation-not-found" }),
        };
      }
      const tupleK3 = callWasm(gate, "uaoBindTupleK3", [
        tuple.epoch,
        tuple.allocationId,
        tuple.generation,
        row.epoch,
        row.allocation_id,
        row.generation,
        row.epoch,
        row.allocation_id,
        row.generation,
        1,
      ]);
      const loaded = loadAllocationLifecycleGate();
      const lifecycleCancel = loaded.k3 === 1
        ? loaded.gate.allocationLifecycleTransitionK3(
            8, row.state, 5, check.integrityK3, 1, tupleK3,
            row.worker_bound === 0 ? (untouchedProof === 1 ? 1 : untouchedProof === -1 ? -1 : 0) : -1,
          )
        : loaded.k3;
      if (lifecycleCancel !== 1) {
        return {
          commit: false,
          value: Object.freeze({
            ok: false,
            k3: lifecycleCancel,
            state: row.state,
            reason: row.refunded === 1 ? "double-refund-denied" : "untouched-cancel-refused",
            usedPages: meta.used_pages,
          }),
        };
      }
      const refundK3 = callWasm(gate, "uaoRefundGateK3", [
        row.state,
        row.refunded,
        tupleK3,
        0,
        untouchedProof,
        row.charged_pages,
        meta.used_pages,
        reqCallerTotal,
      ]);
      const transK3 = callWasm(gate, "uaoTransitionK3", [row.state, UAO_STATE.REFUNDED]);
      const combinedK3 = idem.active
        ? callWasm(gate, "uaoFencedIdempotentGateK3", [fencing.k3, idem.action])
        : 1;
      if (refundK3 !== 1 || transK3 !== 1 || combinedK3 !== 1) {
        return {
          commit: false,
          value: Object.freeze({
            ok: false,
            k3: refundK3 !== 1 ? refundK3 : combinedK3 !== 1 ? combinedK3 : -1,
            state: row.state,
            reason: row.refunded === 1 ? "double-refund-denied" : "untouched-cancel-refused",
            usedPages: meta.used_pages,
          }),
        };
      }
      const nextRow = { ...row, state: UAO_STATE.REFUNDED, refunded: 1 };
      if (!updateAllocationChecked(db, nextRow, UAO_STATE.RESERVED)) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: -1, reason: "cancel-update-conflict" }),
        };
      }
      const nextHighWater = fencing.active
        ? fencing.fencingToken
        : meta.high_water_fencing_token;
      if (idem.active) {
        const inserted = insertIdempotencyKey(db, {
          key: idem.key,
          op_type: "CANCEL_UNTOUCHED",
          epoch: row.epoch,
          allocation_id: row.allocation_id,
          generation: row.generation,
          payload_digest: idem.digest,
          applied_refund_bytes: row.bytes,
          applied_refund_pages: row.charged_pages,
          fencing_token: nextHighWater,
        });
        if (!inserted) {
          return {
            commit: false,
            value: Object.freeze({ ok: false, k3: -1, reason: "idempotency-insert-conflict" }),
          };
        }
      }
      const nextMeta = {
        ...meta,
        used_pages: meta.used_pages - row.charged_pages,
        active_slots: meta.active_slots - 1,
        high_water_fencing_token: nextHighWater,
        version: meta.version + 1,
      };
      if (!updateMetaChecked(db, nextMeta, meta.version)) {
        return {
          commit: false,
          value: Object.freeze({ ok: false, k3: -1, reason: "cancel-meta-conflict" }),
        };
      }
      return {
        commit: true,
        value: Object.freeze({
          ok: true,
          k3: 1,
          idempotentReplay: false,
          idempotencyKey: idem.active ? idem.key : undefined,
          state: UAO_STATE.REFUNDED,
          refundedPages: row.charged_pages,
          refundedBytes: row.bytes,
          usedPages: nextMeta.used_pages,
          highWaterFencingToken: nextMeta.high_water_fencing_token,
          version: nextMeta.version,
        }),
      };
    });
  }

  function inspectAllocation(epoch, allocationId, generation) {
    const err = ensureOpen();
    if (err) return err;
    const row = readAllocation(db, epoch, allocationId, generation);
    if (!row) return null;
    return Object.freeze({
      epoch: row.epoch,
      allocationId: row.allocation_id,
      generation: row.generation,
      state: row.state,
      bytes: row.bytes,
      pageSize: row.page_size,
      chargedPages: row.charged_pages,
      refunded: row.refunded,
      workerBound: row.worker_bound,
      quarantineReason: row.quarantine_reason,
    });
  }

  function inspectIdempotencyKey(key) {
    const err = ensureOpen();
    if (err) return err;
    const keyCheck = validateIdempotencyKey(key);
    if (keyCheck.evidence !== 1) return null;
    const row = readIdempotencyKey(db, keyCheck.canonical);
    if (!row) return null;
    return Object.freeze({
      key: row.key,
      opType: row.op_type,
      epoch: row.epoch,
      allocationId: row.allocation_id,
      generation: row.generation,
      payloadDigest: row.payload_digest,
      appliedRefundBytes: row.applied_refund_bytes,
      appliedRefundPages: row.applied_refund_pages,
      fencingToken: row.fencing_token,
    });
  }

  function close() {
    if (closed) return;
    closed = true;
    try {
      db.close();
    } catch {
      // fail-closed close
    }
  }

  return Object.freeze({
    ok: true,
    k3: 1,
    restarted: boot.restarted,
    wasmPin: UNIFIED_ALLOCATION_OWNERSHIP_WASM_PIN,
    snapshot,
    reserve,
    bindWorker,
    releaseAndWipe,
    cancelUntouched,
    inspectAllocation,
    inspectIdempotencyKey,
    close,
  });
}
