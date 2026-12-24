// sentinel-egress.mjs — thin ESM host adapter for Galerina Sentinel Egress (LSEG).
//
// All capacity, backpressure, auto-flush, config/key-custody, epoch-adoption, and
// chain-link verification verdicts execute inside the compiled zero-import .wasm
// modules built from packages/fungi/core/sentinel-egress/src/*.fungi.
// This host adapter owns only the bounded host floor: HMAC-SHA256 crypto, fs I/O,
// ring backing array, and JS Error instantiation.

import { createHmac } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`sentinel-egress: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  traps: loadWasm("sentinel_egress_traps"),
  ring: loadWasm("ring_buffer_policy"),
  policy: loadWasm("audit_egress_policy"),
});

export class HardenedBorderViolation extends Error {
  constructor(code, message) {
    super(message);
    this.name = "HardenedBorderViolation";
    this.code = code;
    Object.setPrototypeOf(this, HardenedBorderViolation.prototype);
  }
}

export class SecurityTrap extends Error {
  constructor(code, message) {
    super(message);
    this.name = "SecurityTrap";
    this.code = code;
    Object.setPrototypeOf(this, SecurityTrap.prototype);
  }
}

const b = (cond) => (cond ? 1 : 0);
const GENESIS = "0".repeat(64);
const ZERO_KEY = new Uint8Array(32);
const LEDGER_FILE = "audit-egress.jsonl";
const MIN_KEY_BYTES = 32;

function isAllZero(key) {
  for (const byte of key) {
    if (byte !== 0) return false;
  }
  return true;
}

function isWeakKey(key) {
  if (!(key instanceof Uint8Array) || key.length < MIN_KEY_BYTES) return true;
  return isAllZero(key);
}

function computeBatchHash(hmacKey, prevHash, records, epochId, seq) {
  const h = createHmac("sha256", hmacKey);
  h.update("galerina.audit-batch.v2\n");
  if (epochId !== undefined) h.update(`epoch:${epochId}\n`);
  if (seq !== undefined) h.update(`seq:${seq}\n`);
  h.update(prevHash);
  h.update("\n");
  h.update(`count:${records.length}\n`);
  for (const r of records) {
    h.update(`${Buffer.byteLength(r, "utf8")}:`);
    h.update(r);
    h.update("\n");
  }
  return h.digest("hex");
}

function isAuditBatchShape(batch) {
  if (typeof batch !== "object" || batch === null || Array.isArray(batch)) {
    return false;
  }
  const records = batch.records;
  return (
    Number.isSafeInteger(batch.seq) &&
    Number.isSafeInteger(batch.count) &&
    typeof batch.prevHash === "string" &&
    typeof batch.batchHash === "string" &&
    Array.isArray(records) &&
    records.every((r) => typeof r === "string") &&
    (batch.epochId === undefined || typeof batch.epochId === "number")
  );
}

/** Fixed-capacity FIFO ring buffer with deterministic memory. */
export class RingBuffer {
  #store;
  #capacity;
  #head = 0;
  #count = 0;

  constructor(capacity) {
    const verdict = wasm.ring.capacityVerdictK3(b(Number.isInteger(capacity)), b(Number.isInteger(capacity) && capacity > 0));
    if (verdict !== 1) {
      throw new SecurityTrap(
        "EGR-RING-001",
        `RingBuffer capacity must be a positive integer, got ${String(capacity)}`,
      );
    }
    this.#capacity = capacity;
    this.#store = new Array(capacity).fill(undefined);
  }

  push(item) {
    if (wasm.ring.pushVerdictK3(this.#count, this.#capacity) !== 1) {
      return false;
    }
    const tail = (this.#head + this.#count) % this.#capacity;
    this.#store[tail] = item;
    this.#count++;
    return true;
  }

  drain() {
    const out = new Array(this.#count);
    for (let i = 0; i < this.#count; i++) {
      const idx = (this.#head + i) % this.#capacity;
      out[i] = this.#store[idx];
      this.#store[idx] = undefined;
    }
    this.#head = 0;
    this.#count = 0;
    return out;
  }

  get size() {
    return this.#count;
  }

  get capacity() {
    return this.#capacity;
  }

  get isFull() {
    return wasm.ring.pushVerdictK3(this.#count, this.#capacity) !== 1;
  }
}

/** Governed write path for the HMAC-chained audit ledger. */
export class AuditEgress {
  #dir;
  #ledgerPath;
  #batchSize;
  #hmacKey;
  #epochId;
  #ring;
  #seq = 0;
  #prevHash = GENESIS;

  constructor(opts) {
    const batchSizeOk = Number.isInteger(opts.batchSize) && opts.batchSize > 0;
    const keyPresent = opts.hmacKey !== undefined;
    const keyIsUint8 = opts.hmacKey instanceof Uint8Array;
    const keyLenGe32 = keyIsUint8 && opts.hmacKey.length >= MIN_KEY_BYTES;
    const keyAllZero = keyLenGe32 && isAllZero(opts.hmacKey);
    const strictKey = Boolean(opts.strictKey);
    const devKeyTrue = opts.developmentKey === true;
    const keyLenEq32 = keyIsUint8 && opts.hmacKey.length === ZERO_KEY.length;
    const epochPresent = opts.epochId !== undefined;
    const epochValid = epochPresent && Number.isInteger(opts.epochId) && opts.epochId >= 1;

    const code = wasm.policy.configTrapCode(
      b(batchSizeOk),
      b(keyPresent),
      b(keyIsUint8),
      b(keyLenGe32),
      b(keyAllZero),
      b(strictKey),
      b(devKeyTrue),
      b(keyLenEq32),
      b(epochPresent),
      b(epochValid),
    );
    if (code === 2) {
      throw new SecurityTrap(
        "EGR-CFG-001",
        `AuditEgress batchSize must be a positive integer, got ${String(opts.batchSize)}`,
      );
    }
    if (code === 3) {
      throw new SecurityTrap(
        "EGR-KEY-002",
        "AuditEgress requires an explicit hmacKey; omission is not a development default",
      );
    }
    if (code === 4) {
      throw new SecurityTrap(
        "EGR-KEY-001",
        "AuditEgress hmacKey rejected by zero-trust key policy",
      );
    }
    if (code === 5) {
      throw new SecurityTrap(
        "EGR-EPOCH-001",
        `AuditEgress epochId must be a positive integer, got ${String(opts.epochId)}`,
      );
    }
    if (code !== 0) {
      throw new SecurityTrap("EGR-CFG-001", "AuditEgress config failed closed");
    }

    const ringCapacity = opts.ringCapacity ?? opts.batchSize * 4;
    this.#dir = opts.dir;
    this.#ledgerPath = join(opts.dir, LEDGER_FILE);
    this.#batchSize = opts.batchSize;
    this.#hmacKey = opts.hmacKey;
    this.#epochId = opts.epochId;
    this.#ring = new RingBuffer(ringCapacity);
    mkdirSync(opts.dir, { recursive: true });
  }

  adoptEpoch(epochId, hmacKey) {
    const isInt = Number.isInteger(epochId);
    const ge1 = isInt && epochId >= 1;
    const hasCurr = this.#epochId !== undefined;
    const gtCurr = !hasCurr || (isInt && epochId > this.#epochId);
    const weak = isWeakKey(hmacKey);

    const code = wasm.policy.adoptEpochTrapCode(b(isInt), b(ge1), b(hasCurr), b(gtCurr), b(weak));
    if (code === 6) {
      throw new SecurityTrap(
        "EGR-EPOCH-002",
        `adoptEpoch: epoch must be a positive integer greater than the current epoch (${String(this.#epochId)}), got ${String(epochId)}`,
      );
    }
    if (code === 7) {
      throw new SecurityTrap(
        "EGR-EPOCH-003",
        "adoptEpoch: a real (non-zero) HMAC key is required — rotating to the development key is denied",
      );
    }
    if (code !== 0) {
      throw new SecurityTrap("EGR-EPOCH-002", "adoptEpoch failed closed");
    }

    this.flush();
    this.#epochId = epochId;
    this.#hmacKey = hmacKey;
  }

  get epochId() {
    return this.#epochId;
  }

  push(record) {
    if (!this.#ring.push(record)) {
      this.flush();
      this.#ring.push(record);
    }
    if (wasm.ring.shouldAutoFlush(this.#ring.size, this.#ring.capacity, this.#batchSize) === 1) {
      this.flush();
    }
  }

  flush() {
    const records = this.#ring.drain();
    if (records.length === 0) {
      return null;
    }
    const prevHash = this.#prevHash;
    const batchHash = computeBatchHash(this.#hmacKey, prevHash, records, this.#epochId, this.#seq);
    const batch = {
      seq: this.#seq,
      count: records.length,
      prevHash,
      batchHash,
      records,
      ...(this.#epochId !== undefined ? { epochId: this.#epochId } : {}),
    };
    try {
      appendFileSync(this.#ledgerPath, JSON.stringify(batch) + "\n");
    } catch (err) {
      for (const r of records) {
        this.#ring.push(r);
      }
      throw err;
    }
    this.#prevHash = batchHash;
    this.#seq++;
    return batch;
  }

  pendingCount() {
    return this.#ring.size;
  }

  get chainHead() {
    return this.#prevHash;
  }

  get dir() {
    return this.#dir;
  }

  static verifyChain(batches, hmacKey) {
    const isUint8 = hmacKey instanceof Uint8Array;
    if (wasm.policy.verifyKeyVerdictK3(b(isUint8), b(isUint8 && hmacKey.length >= MIN_KEY_BYTES)) !== 1) {
      return false;
    }
    let expectedPrev = GENESIS;
    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i];
      const shapeOk = isAuditBatchShape(batch);
      const prevMatch = shapeOk && batch.prevHash === expectedPrev;
      const seqMatch = shapeOk && batch.seq === i;
      const countMatch = shapeOk && batch.count === batch.records.length;
      const macMatch =
        shapeOk &&
        prevMatch &&
        seqMatch &&
        countMatch &&
        computeBatchHash(hmacKey, batch.prevHash, batch.records, batch.epochId, batch.seq) === batch.batchHash;
      if (wasm.policy.chainLinkVerdictK3(b(shapeOk), b(prevMatch), b(seqMatch), b(countMatch), b(macMatch)) !== 1) {
        return false;
      }
      expectedPrev = batch.batchHash;
    }
    return true;
  }

  static verifyChainEpochAware(batches, keyForEpoch) {
    let expectedPrev = GENESIS;
    let lastEpoch = 0;
    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i];
      const shapeOk = isAuditBatchShape(batch);
      const epochValid = shapeOk && batch.epochId !== undefined && Number.isInteger(batch.epochId) && batch.epochId >= 1;
      const epochMonotonic = epochValid && batch.epochId >= lastEpoch;
      const prevMatch = shapeOk && batch.prevHash === expectedPrev;
      const seqMatch = shapeOk && batch.seq === i;
      const countMatch = shapeOk && batch.count === batch.records.length;

      let key = null;
      if (shapeOk && epochValid && epochMonotonic && prevMatch && seqMatch && countMatch) {
        try {
          key = keyForEpoch(batch.epochId);
        } catch {
          key = null;
        }
      }
      const keyOk = key != null && !isWeakKey(key);
      const macMatch =
        keyOk &&
        computeBatchHash(key, batch.prevHash, batch.records, batch.epochId, batch.seq) === batch.batchHash;

      if (
        wasm.policy.epochChainLinkVerdictK3(
          b(shapeOk),
          b(epochValid),
          b(epochMonotonic),
          b(prevMatch),
          b(seqMatch),
          b(countMatch),
          b(keyOk),
          b(macMatch),
        ) !== 1
      ) {
        return false;
      }
      expectedPrev = batch.batchHash;
      lastEpoch = batch.epochId;
    }
    return true;
  }
}

/** Read and parse the egress ledger under dir. Returns [] if absent. */
export function readEgressLedger(dir) {
  const ledgerPath = join(dir, LEDGER_FILE);
  let text;
  try {
    text = readFileSync(ledgerPath, "utf8");
  } catch (err) {
    if (err && err.code === "ENOENT") {
      return [];
    }
    throw err;
  }
  const out = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.length === 0) {
      continue;
    }
    out.push(JSON.parse(trimmed));
  }
  return out;
}
