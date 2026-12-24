// sentinel-io.mjs — thin ESM host adapter for Galerina Sentinel I/O (LSIO).
//
// All manifest validation, integrity key/gate, bus admission, and zero-copy mapper
// lifecycle verdicts execute inside the compiled zero-import .wasm modules built
// from packages/fungi/core/sentinel-io/src/*.fungi.
// This host adapter owns only the bounded host floor: SHA-256/HMAC-SHA256 crypto,
// ArrayBuffer/SharedArrayBuffer staging, JSON.parse, and JS Error instantiation.

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";

function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`sentinel-io: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  traps: loadWasm("sentinel_io_traps"),
  manifest: loadWasm("manifest_policy"),
  integrityBus: loadWasm("integrity_bus_policy"),
  mapper: loadWasm("mapper_lifecycle_policy"),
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
const HEX_RE = /^[0-9a-f]{64}$/;

const TRAP_CODE_STRINGS = Object.freeze({
  1: "LSIO-KEY-001",
  2: "LSIO-MANIFEST-001",
  3: "LSIO-BUS-001",
  4: "LSIO-MAP-001",
  5: "LSIO-MAP-002",
  6: "LSIO-MAP-003",
  7: "LSIO-MAP-004",
  8: "LSIO-INTEGRITY-001",
  9: "LSIO-PBI-001",
});

function raiseTrap(code, message) {
  const tag = TRAP_CODE_STRINGS[code] ?? "LSIO-MANIFEST-001";
  const family = wasm.traps.trapFamily(code);
  if (family === 2) {
    throw new HardenedBorderViolation(tag, message);
  }
  throw new SecurityTrap(tag, message);
}

function isNonNegInt(n) {
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
}

function digestsEqual(actualHex, expectedHex) {
  if (typeof expectedHex !== "string") return false;
  const a = Buffer.from(actualHex, "utf8");
  const e = Buffer.from(expectedHex, "utf8");
  return a.length === e.length && timingSafeEqual(a, e);
}

export class ManifestLoader {
  static parse(json) {
    let obj;
    try {
      obj = JSON.parse(json);
    } catch (e) {
      raiseTrap(2, `manifest is not valid JSON: ${e.message}`);
    }
    return ManifestLoader.fromObject(obj);
  }

  static fromObject(obj) {
    const isObj = obj !== null && typeof obj === "object";
    const m = isObj ? obj : {};
    const versionOk = typeof m.version === "string" && m.version.length > 0;
    const sourceOk = typeof m.source === "string" && m.source.length > 0;
    const totalBytesOk = isNonNegInt(m.totalBytes);
    const blocksIsArray = Array.isArray(m.blocks);

    const headerTrap = wasm.manifest.manifestHeaderTrapCode(
      b(isObj),
      b(versionOk),
      b(sourceOk),
      b(totalBytesOk),
      b(blocksIsArray),
    );
    if (headerTrap !== 0) {
      raiseTrap(headerTrap, "manifest header failed structural validation");
    }

    const version = m.version;
    const source = m.source;
    const totalBytes = m.totalBytes;
    const rawBlocks = m.blocks;

    const blocks = [];
    const seenIds = new Set();
    let prevEnd = 0;

    for (let i = 0; i < rawBlocks.length; i++) {
      const rb = rawBlocks[i];
      const blkObj = rb !== null && typeof rb === "object";
      const blk = blkObj ? rb : {};
      const idOk = typeof blk.id === "string" && blk.id.length > 0;
      const offsetOk = isNonNegInt(blk.offset);
      const lengthOk = isNonNegInt(blk.length);
      const sha256Ok = typeof blk.sha256 === "string" && blk.sha256.length > 0 && HEX_RE.test(blk.sha256);
      const idUnique = !idOk || !seenIds.has(blk.id);

      const shapeTrap = wasm.manifest.manifestBlockShapeTrapCode(
        b(blkObj),
        b(idOk),
        b(offsetOk),
        b(lengthOk),
        b(sha256Ok),
        b(idUnique),
      );
      if (shapeTrap !== 0) {
        raiseTrap(shapeTrap, `manifest.blocks[${i}] failed structural validation`);
      }

      const { id, offset, length, sha256 } = blk;
      seenIds.add(id);

      const tilingTrap = wasm.manifest.manifestBlockTilingTrapCode(
        b(offset + length <= totalBytes),
        b(offset >= prevEnd),
        b(offset === prevEnd),
      );
      if (tilingTrap !== 0) {
        raiseTrap(tilingTrap, `manifest.blocks[${i}] (${id}) failed contiguous tiling validation`);
      }

      prevEnd = offset + length;
      blocks.push({ id, offset, length, sha256 });
    }

    const coverageTrap = wasm.manifest.manifestCoverageTrapCode(b(prevEnd === totalBytes));
    if (coverageTrap !== 0) {
      raiseTrap(
        coverageTrap,
        `manifest blocks cover ${prevEnd} of ${totalBytes} bytes; trailing bytes are not governed`,
      );
    }

    return { version, source, totalBytes, blocks };
  }
}

export function buildManifest(source, blocks) {
  const ioBlocks = [];
  let offset = 0;
  for (const { id, bytes } of blocks) {
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    ioBlocks.push({ id, offset, length: bytes.length, sha256 });
    offset += bytes.length;
  }
  return {
    version: "1.1",
    source,
    totalBytes: offset,
    blocks: ioBlocks,
  };
}

export class IntegrityMonitor {
  #hmacKey;

  constructor(opts) {
    const key = opts?.hmacKey;
    const keyPresent = key !== undefined;
    const isUint8 = key instanceof Uint8Array;
    const lenGt0 = isUint8 && key.length > 0;
    const allZero = lenGt0 && key.every((x) => x === 0);

    const trap = wasm.integrityBus.hmacKeyTrapCode(
      b(keyPresent),
      b(isUint8),
      b(lenGt0),
      b(allZero),
    );
    if (trap !== 0) {
      raiseTrap(trap, "IntegrityMonitor hmacKey must be a non-empty, non-zero Uint8Array");
    }
    this.#hmacKey = key;
  }

  get keyed() {
    return this.#hmacKey !== undefined;
  }

  digest(bytes) {
    if (this.#hmacKey !== undefined) {
      return createHmac("sha256", this.#hmacKey).update(bytes).digest("hex");
    }
    return createHash("sha256").update(bytes).digest("hex");
  }

  verifyBlock(bytes, expectedHex, blockId) {
    const actual = this.digest(bytes);
    return {
      blockId,
      ok: digestsEqual(actual, expectedHex),
      expected: expectedHex,
      actual,
    };
  }

  enforceBlock(bytes, expectedHex, blockId) {
    const result = this.verifyBlock(bytes, expectedHex, blockId);
    const trap = wasm.integrityBus.integrityGateTrapCode(b(result.ok));
    if (trap !== 0) {
      raiseTrap(trap, `block ${blockId}: integrity check failed`);
    }
  }
}

export class PhotonicBusInterface {}

export class LocalDiskBus extends PhotonicBusInterface {
  kind = "disk";
  #data;
  #connected = false;

  constructor(data) {
    super();
    this.#data = data;
  }

  connect() {
    this.#connected = true;
  }

  stream(offset, length) {
    const offsetInt = Number.isInteger(offset);
    const lengthInt = Number.isInteger(length);
    const offsetGe0 = offsetInt && offset >= 0;
    const lengthGe0 = lengthInt && length >= 0;
    const rangeInBounds = offsetGe0 && lengthGe0 && offset + length <= this.#data.length;

    const trap = wasm.integrityBus.diskBusStreamTrapCode(
      b(this.#connected),
      b(offsetInt),
      b(lengthInt),
      b(offsetGe0),
      b(lengthGe0),
      b(rangeInBounds),
    );
    if (trap !== 0) {
      raiseTrap(
        trap,
        !this.#connected
          ? "disk bus not connected"
          : `stream range [${offset}, ${offset + length}) out of bounds for length ${this.#data.length}`,
      );
    }
    return this.#data.subarray(offset, offset + length);
  }

  validateBusIntegrity() {
    return wasm.integrityBus.busIntegrityVerdictK3(1) === 1;
  }
}

export class PhotonicBus extends PhotonicBusInterface {
  kind = "photonic";

  connect() {
    const trap = wasm.integrityBus.photonicBusOpTrapCode(1);
    raiseTrap(trap, "photonic ingest bus not present in this build");
  }

  stream(_offset, _length) {
    const trap = wasm.integrityBus.photonicBusOpTrapCode(2);
    raiseTrap(trap, "photonic ingest bus not present in this build");
  }

  validateBusIntegrity() {
    return wasm.integrityBus.busIntegrityVerdictK3(2) === 1;
  }
}

const STATUS_TO_CODE = Object.freeze({
  EMPTY: 0,
  ACTIVE: 1,
  DISPOSED: 2,
  CLEANUP_FAILED: 3,
});

export class ZeroCopyMapper {
  #shared;
  #buffer;
  #status = "EMPTY";
  #generation = 0;

  constructor(opts) {
    this.#shared = opts?.shared ?? false;
    this.#buffer = this.#shared ? new SharedArrayBuffer(0) : new ArrayBuffer(0);
  }

  get buffer() {
    return this.#buffer;
  }

  get status() {
    return this.#status;
  }

  dispose() {
    const action = wasm.mapper.disposeAction(STATUS_TO_CODE[this.#status]);
    if (action === 0) return;

    let cleanupOk = true;
    try {
      new Uint8Array(this.#buffer).fill(0);
    } catch {
      cleanupOk = false;
    }

    const trap = wasm.mapper.cleanupFailureTrapCode(b(cleanupOk));
    if (trap !== 0) {
      this.#status = "CLEANUP_FAILED";
      this.#generation += 1;
      raiseTrap(
        trap,
        "mapper backing cleanup failed; the backing remains retained and the mapper is unusable",
      );
    }

    this.#buffer = this.#shared ? new SharedArrayBuffer(0) : new ArrayBuffer(0);
    this.#status = "DISPOSED";
    this.#generation += 1;
  }

  #assertMappingLive(generation, backing) {
    const trap = wasm.mapper.mappingLiveTrapCode(
      STATUS_TO_CODE[this.#status],
      b(this.#generation === generation),
      b(this.#buffer === backing),
    );
    if (trap !== 0) {
      raiseTrap(trap, "mapped block lifetime expired");
    }
  }

  map(manifest, source, monitor) {
    const admissionTrap = wasm.mapper.mapAdmissionTrapCode(
      STATUS_TO_CODE[this.#status],
      b(source.length >= manifest.totalBytes),
      b(source.buffer instanceof SharedArrayBuffer),
    );
    if (admissionTrap !== 0) {
      raiseTrap(admissionTrap, "ZeroCopyMapper.map precondition refused");
    }

    const ownedSource = new Uint8Array(source.byteLength);
    ownedSource.set(source);

    const mapped = [];
    const nextGeneration = this.#generation + 1;
    const mapper = this;
    let backingBytes;
    let published = false;

    try {
      const backing = this.#shared
        ? new SharedArrayBuffer(manifest.totalBytes)
        : new ArrayBuffer(manifest.totalBytes);
      backingBytes = new Uint8Array(backing);

      for (const block of manifest.blocks) {
        const start = block.offset;
        const end = block.offset + block.length;
        const slice = ownedSource.subarray(start, end);

        monitor.enforceBlock(slice, block.sha256, block.id);
        backingBytes.set(slice, block.offset);

        const offset = block.offset;
        const length = block.length;
        mapped.push({
          id: block.id,
          offset,
          length,
          view() {
            mapper.#assertMappingLive(nextGeneration, backing);
            return new Uint8Array(backing, offset, length);
          },
          i32() {
            mapper.#assertMappingLive(nextGeneration, backing);
            const count = Math.floor(length / 4);
            return new Int32Array(backing, offset, count);
          },
        });
      }

      ownedSource.fill(0);

      if (this.#status === "ACTIVE") {
        let cleanupOk = true;
        try {
          new Uint8Array(this.#buffer).fill(0);
        } catch {
          cleanupOk = false;
        }
        const trap = wasm.mapper.cleanupFailureTrapCode(b(cleanupOk));
        if (trap !== 0) {
          this.#status = "CLEANUP_FAILED";
          this.#generation += 1;
          raiseTrap(trap, "previous mapper backing cleanup failed; replacement mapping is refused");
        }
      }

      this.#buffer = backing;
      this.#generation = nextGeneration;
      this.#status = "ACTIVE";
      published = true;
      return mapped;
    } finally {
      if (!published) {
        try {
          ownedSource.fill(0);
        } finally {
          backingBytes?.fill(0);
        }
      }
    }
  }
}
