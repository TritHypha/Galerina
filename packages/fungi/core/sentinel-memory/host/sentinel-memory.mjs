// sentinel-memory.mjs — thin ESM host adapter for Galerina Sentinel Memory (LSM).
//
// All governed validation, admission, segment isolation, ternary encoding/layout,
// and photonic-border decisions execute inside the compiled zero-import .wasm
// modules built from packages/fungi/core/sentinel-memory/src/*.fungi.
// This host adapter owns only the bounded host floor: ArrayBuffer/SharedArrayBuffer
// backing storage, typed-array views, free-list/live-map bookkeeping, and JS Error
// instantiation.

import { readFileSync } from "node:fs";

const I32_MAX = 2147483647;

function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`sentinel-memory: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  traps: loadWasm("sentinel_traps"),
  validator: loadWasm("memory_validator"),
  poolPolicy: loadWasm("pool_policy"),
  segmentation: loadWasm("segmentation_guard"),
  tpl: loadWasm("tpl_state_guard"),
  pbi: loadWasm("photonic_bridge_guard"),
  freelistScan: loadWasm("freelist_scan"),
});

/** Deterministic memory-safety / governance fault. */
export class SecurityTrap extends Error {
  constructor(code, message) {
    super(message);
    this.name = "SecurityTrap";
    this.code = code;
    Object.setPrototypeOf(this, SecurityTrap.prototype);
  }
}

/** Attempt to cross a sealed boundary not wired in this build. */
export class HardenedBorderViolation extends Error {
  constructor(code, message) {
    super(message);
    this.name = "HardenedBorderViolation";
    this.code = code;
    Object.setPrototypeOf(this, HardenedBorderViolation.prototype);
  }
}

/** 128-bit alignment, in bytes (from memory_validator.fungi). */
export const ALIGN_BYTES = wasm.validator.alignBytes();

function isSafeNonNegativeI32(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= I32_MAX;
}

function isSafePositiveI32(value) {
  return Number.isSafeInteger(value) && value > 0 && value <= I32_MAX;
}

function segmentToCode(segment) {
  if (segment === "compute") return 1;
  if (segment === "governance") return 2;
  return 0;
}

function codeToSegment(code) {
  if (code === 1) return "compute";
  if (code === 2) return "governance";
  return "";
}

export class MemoryValidator {
  /** True if ptr is a non-negative multiple of align (default 16). */
  static isAligned(ptr, align = ALIGN_BYTES) {
    if (!Number.isSafeInteger(ptr) || ptr < 0 || !Number.isSafeInteger(align) || align <= 0) {
      return wasm.validator.isAlignedK3(0, 0, 0) === 1;
    }
    if (ptr <= I32_MAX && align <= I32_MAX) {
      return wasm.validator.isAlignedK3(ptr, align, 1) === 1;
    }
    // Safe integer above signed 32-bit range: reduce remainder to i32 before delegating.
    const rem = ptr % align;
    return wasm.validator.isAlignedK3(rem === 0 ? 0 : 1, 2, 1) === 1;
  }

  /** Trap unless ptr is a non-negative multiple of align (default 16). */
  static assertAligned(ptr, align = ALIGN_BYTES) {
    const trap =
      isSafeNonNegativeI32(ptr) && isSafePositiveI32(align)
        ? wasm.validator.checkAlignedTrap(ptr, align, 1)
        : MemoryValidator.isAligned(ptr, align)
          ? 0
          : wasm.validator.checkAlignedTrap(0, 0, 0);
    if (trap !== 0) {
      throw new SecurityTrap(
        "LSM-ALIGN-001",
        `pointer ${ptr} is not ${align}-byte (128-bit) aligned`,
      );
    }
  }

  /** Trap unless [ptr, ptr+len) lies fully inside [0, capacity). */
  static assertInBounds(ptr, len, capacity) {
    let trap;
    if (isSafeNonNegativeI32(ptr) && isSafeNonNegativeI32(len) && isSafeNonNegativeI32(capacity)) {
      trap = wasm.validator.checkInBoundsTrap(ptr, len, capacity, 1);
    } else if (
      !Number.isSafeInteger(ptr) || ptr < 0 ||
      !Number.isSafeInteger(len) || len < 0 ||
      !Number.isSafeInteger(capacity) || capacity < 0 ||
      ptr > capacity ||
      len > capacity - ptr
    ) {
      trap = wasm.validator.checkInBoundsTrap(0, 0, 0, 0);
    } else {
      trap = 0;
    }
    if (trap !== 0) {
      throw new SecurityTrap(
        "LSM-BOUNDS-001",
        `access ptr=${ptr} len=${len} is out of bounds for capacity ${capacity}`,
      );
    }
  }

  /** Round n up to the next multiple of align (default 16). */
  static alignUp(n, align = ALIGN_BYTES) {
    if (!Number.isSafeInteger(n) || n < 0 || !Number.isSafeInteger(align) || align <= 0) {
      wasm.validator.alignUpK3(0, 0, 0);
      throw new SecurityTrap(
        "LSM-ALIGN-001",
        `cannot align unsafe integer ${n} to ${align} bytes`,
      );
    }
    if (n <= I32_MAX && align <= I32_MAX) {
      const verdict = wasm.validator.alignUpK3(n, align, 1);
      if (verdict === 1) {
        return wasm.validator.alignUpValue(n, align, 1);
      }
    }
    const remainder = n % align;
    const delta = remainder === 0 ? 0 : align - remainder;
    if (n > Number.MAX_SAFE_INTEGER - delta) {
      throw new SecurityTrap(
        "LSM-ALIGN-001",
        `aligned result for ${n} at ${align} bytes exceeds the safe integer range`,
      );
    }
    return n + delta;
  }
}

export class StaticMemoryPool {
  #blockBytes;
  #totalBlocks;
  #compute;
  #governance;
  #live = new Map();
  #genCounter = new Map();
  #flightLocked = false;

  constructor(config) {
    const { totalBytes, blockBytes } = config;
    const computeRatio = config.computeRatio ?? 0.75;

    const cfgTrap =
      Number.isSafeInteger(blockBytes) &&
      Number.isSafeInteger(totalBytes) &&
      blockBytes <= I32_MAX &&
      totalBytes <= I32_MAX
        ? wasm.poolPolicy.poolConfigTrap(blockBytes, totalBytes, ALIGN_BYTES)
        : blockBytes <= 0 || blockBytes % ALIGN_BYTES !== 0
          ? 3
          : totalBytes <= 0 || totalBytes % blockBytes !== 0
            ? 4
            : 0;

    if (cfgTrap === 3) {
      throw new SecurityTrap(
        "LSM-CFG-001",
        `blockBytes (${blockBytes}) must be a positive multiple of ${ALIGN_BYTES}`,
      );
    }
    if (cfgTrap !== 0) {
      throw new SecurityTrap(
        "LSM-CFG-002",
        `totalBytes (${totalBytes}) must be a positive multiple of blockBytes (${blockBytes})`,
      );
    }

    this.buffer = config.shared
      ? new SharedArrayBuffer(totalBytes)
      : new ArrayBuffer(totalBytes);
    this.#blockBytes = blockBytes;
    this.#totalBlocks = totalBytes / blockBytes;

    const computeBlocks = Math.floor(this.#totalBlocks * computeRatio);
    const governanceBlocks = this.#totalBlocks - computeBlocks;

    this.#compute = {
      segment: "compute",
      base: 0,
      blockCount: computeBlocks,
      free: Array.from({ length: computeBlocks }, (_, i) => i),
    };
    this.#governance = {
      segment: "governance",
      base: computeBlocks * blockBytes,
      blockCount: governanceBlocks,
      free: Array.from({ length: governanceBlocks }, (_, i) => i),
    };
  }

  #region(segment) {
    return segment === "compute" ? this.#compute : this.#governance;
  }

  #findContiguous(region, need) {
    const sorted = region.free;
    const len = sorted.length;
    if (!isSafePositiveI32(need) || len < need || len > 100000) return -1;
    const base = 1024;
    const bytesNeeded = base + len * 4;
    const mem = wasm.freelistScan.memory;
    if (bytesNeeded > mem.buffer.byteLength) {
      const extraPages = Math.ceil((bytesNeeded - mem.buffer.byteLength) / 65536);
      try {
        mem.grow(extraPages);
      } catch {
        return -1;
      }
    }
    const view = new Int32Array(mem.buffer, base, len);
    for (let i = 0; i < len; i++) view[i] = sorted[i];
    return wasm.freelistScan.findContiguousRun(base, len, need);
  }

  allocate(bytes, segment = "compute") {
    const flightLocked = this.#flightLocked ? 1 : 0;
    const bytesNegative = bytes < 0 ? 1 : 0;
    const need =
      flightLocked === 0 && bytesNegative === 0
        ? isSafeNonNegativeI32(bytes)
          ? wasm.poolPolicy.blocksNeeded(bytes, this.#blockBytes)
          : Math.max(1, Math.ceil(bytes / this.#blockBytes))
        : 1;
    const region = this.#region(segment);
    const startLocal = flightLocked === 0 && bytesNegative === 0 ? this.#findContiguous(region, need) : -1;
    const trap = wasm.poolPolicy.allocateTrap(flightLocked, bytesNegative, startLocal >= 0 ? 1 : 0);

    if (trap === 5) {
      throw new SecurityTrap(
        "LSM-FLIGHT-LOCKED",
        "allocation is forbidden during a locked flight phase",
      );
    }
    if (trap === 2) {
      throw new SecurityTrap("LSM-BOUNDS-001", `cannot allocate ${bytes} bytes`);
    }
    if (trap !== 0) {
      throw new SecurityTrap(
        "LSM-POOL-EXHAUSTED",
        `no ${need} contiguous free block(s) in the ${segment} segment`,
      );
    }

    const taken = new Set();
    for (let i = 0; i < need; i++) taken.add(startLocal + i);
    region.free = region.free.filter((b) => !taken.has(b));

    const ptr = region.base + startLocal * this.#blockBytes;
    const capacity = need * this.#blockBytes;
    const generation = (this.#genCounter.get(ptr) ?? 0) + 1;
    this.#genCounter.set(ptr, generation);
    this.#live.set(ptr, { count: need, segment, generation });
    return Object.freeze({ ptr, bytes: capacity, segment, generation });
  }

  free(ptr) {
    const rec = this.#live.get(ptr);
    const trap = wasm.poolPolicy.freeTrap(rec !== undefined ? 1 : 0);
    if (trap !== 0) {
      throw new SecurityTrap("LSM-FREE-001", `unknown pointer ${ptr}`);
    }
    this.#live.delete(ptr);
    const region = this.#region(rec.segment);
    const startLocal = (ptr - region.base) / this.#blockBytes;
    const fillByte = wasm.poolPolicy.scrubFillByte(segmentToCode(rec.segment));
    new Uint8Array(this.buffer, ptr, rec.count * this.#blockBytes).fill(fillByte);
    for (let i = 0; i < rec.count; i++) region.free.push(startLocal + i);
    region.free.sort((a, b) => a - b);
  }

  lockFlight() {
    this.#flightLocked = true;
  }

  isFlightLocked() {
    return this.#flightLocked;
  }

  #checkBlockView(block, requireAlign) {
    const rec = this.#live.get(block.ptr);
    const ptrIsLive = rec !== undefined ? 1 : 0;
    const generationMatches = rec !== undefined && rec.generation === block.generation ? 1 : 0;
    const alignedOk = MemoryValidator.isAligned(block.ptr) ? 1 : 0;
    const bytes = rec !== undefined ? rec.count * this.#blockBytes : -1;
    const bytesMatch = rec !== undefined && block.bytes === bytes ? 1 : 0;
    const segmentMatch = rec !== undefined && block.segment === rec.segment ? 1 : 0;

    const trap = wasm.poolPolicy.blockViewTrap(
      ptrIsLive,
      generationMatches,
      requireAlign ? 1 : 0,
      alignedOk,
      bytesMatch,
      segmentMatch,
    );
    if (trap === 8) {
      throw new SecurityTrap(
        "LSM-UAF-001",
        `use-after-free / stale handle at ptr ${block.ptr} (gen ${block.generation})`,
      );
    }
    if (trap === 1) {
      throw new SecurityTrap(
        "LSM-ALIGN-001",
        `pointer ${block.ptr} is not ${ALIGN_BYTES}-byte (128-bit) aligned`,
      );
    }
    if (trap !== 0) {
      throw new SecurityTrap(
        "LSM-BOUNDS-001",
        `block view does not match the live allocation at ptr ${block.ptr}`,
      );
    }
    return bytes;
  }

  i32(block) {
    const bytes = this.#checkBlockView(block, true);
    return new Int32Array(this.buffer, block.ptr, bytes / 4);
  }

  u8(block) {
    const bytes = this.#checkBlockView(block, false);
    return new Uint8Array(this.buffer, block.ptr, bytes);
  }

  get capacityBytes() {
    return this.#totalBlocks * this.#blockBytes;
  }

  get usedBytes() {
    let blocks = 0;
    for (const rec of this.#live.values()) blocks += rec.count;
    return blocks * this.#blockBytes;
  }

  get freeBytes() {
    return this.capacityBytes - this.usedBytes;
  }

  segmentOf(ptr) {
    const cap = this.capacityBytes;
    const govBase = this.#governance.base;
    if (!Number.isSafeInteger(ptr) || ptr > I32_MAX || ptr < -I32_MAX) {
      throw new SecurityTrap(
        "LSM-BOUNDS-001",
        `pointer ${ptr} is outside the pool [0, ${cap})`,
      );
    }
    const segCode = wasm.poolPolicy.segmentOfPtr(ptr, cap, govBase);
    const seg = codeToSegment(segCode);
    if (seg === "") {
      throw new SecurityTrap(
        "LSM-BOUNDS-001",
        `pointer ${ptr} is outside the pool [0, ${cap})`,
      );
    }
    return seg;
  }
}

export class SegmentationController {
  #pool;

  constructor(pool) {
    this.#pool = pool;
  }

  computeAlloc(bytes) {
    return this.#pool.allocate(bytes, "compute");
  }

  governanceAlloc(bytes) {
    return this.#pool.allocate(bytes, "governance");
  }

  assertAccess(ptr, intended) {
    const actual = this.#pool.segmentOf(ptr);
    const trap = wasm.segmentation.segmentAccessTrap(
      segmentToCode(actual),
      segmentToCode(intended),
    );
    if (trap !== 0) {
      const direction =
        intended === "governance"
          ? "compute op attempted to access governance segment"
          : "governance op attempted to access compute segment";
      throw new SecurityTrap("LSM-SEGV-001", direction);
    }
  }
}

export class TPLStateBuffer {
  #pool;
  #block;

  constructor(pool, tritCount) {
    if (!Number.isSafeInteger(tritCount) || wasm.tpl.tritCountK3(tritCount) !== 1) {
      throw new SecurityTrap("LSM-TRIT-INDEX", `tritCount ${tritCount} is negative`);
    }
    this.#pool = pool;
    this.tritCount = tritCount;
    const words = wasm.tpl.tritWordsNeeded(tritCount);
    const bytes = MemoryValidator.alignUp(words * 4);
    this.#block = pool.allocate(bytes, "compute");
    this.#pool.i32(this.#block).fill(0);
  }

  #liveView() {
    return this.#pool.i32(this.#block);
  }

  setTrit(i, value) {
    if (!Number.isSafeInteger(value) || wasm.tpl.tritValueK3(value) !== 1) {
      throw new SecurityTrap("LSM-TRIT-RANGE", `trit value ${value} is not in {-1,0,1}`);
    }
    if (!Number.isSafeInteger(i) || wasm.tpl.tritIndexK3(i, this.tritCount) !== 1) {
      throw new SecurityTrap("LSM-TRIT-INDEX", `trit index ${i} out of range [0, ${this.tritCount})`);
    }
    const word = wasm.tpl.tritWordIndex(i);
    const shift = wasm.tpl.tritBitShift(i);
    const enc = wasm.tpl.tritEncode(value);
    const view = this.#liveView();
    const cleared = view[word] & ~(0x3 << shift);
    view[word] = cleared | (enc << shift);
  }

  getTrit(i) {
    if (!Number.isSafeInteger(i) || wasm.tpl.tritIndexK3(i, this.tritCount) !== 1) {
      throw new SecurityTrap("LSM-TRIT-INDEX", `trit index ${i} out of range [0, ${this.tritCount})`);
    }
    const word = wasm.tpl.tritWordIndex(i);
    const shift = wasm.tpl.tritBitShift(i);
    const view = this.#liveView();
    const enc = (view[word] >>> shift) & 0x3;
    if (wasm.tpl.tritEncK3(enc) !== 1) {
      throw new SecurityTrap("LSM-TRIT-CORRUPT", `corruption sentinel read at trit ${i}`);
    }
    return wasm.tpl.tritDecode(enc);
  }

  loadTrits(values) {
    for (let i = 0; i < values.length; i++) {
      this.setTrit(i, values[i]);
    }
  }

  toArray() {
    const out = new Array(this.tritCount);
    for (let i = 0; i < this.tritCount; i++) out[i] = this.getTrit(i);
    return out;
  }

  get block() {
    return this.#block;
  }

  get byteLength() {
    return this.#block.bytes;
  }
}

export class PhotonicBridgeInterface {
  attachExternalBus() {
    throw new HardenedBorderViolation("LSM-PBI-001", "abstract PhotonicBridgeInterface");
  }
  channel() {
    throw new HardenedBorderViolation("LSM-PBI-002", "abstract PhotonicBridgeInterface");
  }
  validateBusIntegrity() {
    return false;
  }
}

export class LocalSramBus extends PhotonicBridgeInterface {
  #pool;
  #stride = wasm.pbi.channelStride();

  constructor(pool) {
    super();
    this.#pool = pool;
  }

  attachExternalBus(busId) {
    const verdict = wasm.pbi.attachExternalBusK3(busId === "local" ? 1 : 0);
    if (verdict !== 1) {
      throw new HardenedBorderViolation(
        "LSM-PBI-001",
        "external photonic bus not attached in this build",
      );
    }
  }

  channel(id) {
    const idSafe = Number.isSafeInteger(id) && id <= I32_MAX && id >= -I32_MAX ? 1 : 0;
    const trap = wasm.pbi.channelOpenTrap(idSafe === 1 ? id : -1, this.#pool.capacityBytes, idSafe);
    if (trap === 14) {
      throw new HardenedBorderViolation(
        "LSM-PBI-002",
        "channel id must be a non-negative safe integer",
      );
    }
    if (trap !== 0) {
      const base = id * this.#stride;
      throw new SecurityTrap(
        "LSM-BOUNDS-001",
        `access ptr=${base} len=${this.#stride} is out of bounds for capacity ${this.#pool.capacityBytes}`,
      );
    }

    const pool = this.#pool;
    return {
      id,
      read(offset, length) {
        const safe =
          Number.isSafeInteger(offset) &&
          Number.isSafeInteger(length) &&
          offset >= 0 &&
          length >= 0 &&
          offset <= I32_MAX &&
          length <= I32_MAX
            ? 1
            : 0;
        const verdict = wasm.pbi.channelAccessK3(safe === 1 ? offset : -1, safe === 1 ? length : -1, safe);
        if (verdict !== 1) {
          throw new HardenedBorderViolation(
            "LSM-PBI-003",
            safe === 1
              ? "channel access exceeds stride"
              : "channel offset/length must be non-negative safe integers",
          );
        }
        const byteOffset = wasm.pbi.channelByteOffset(id, offset);
        if (byteOffset < 0) {
          throw new HardenedBorderViolation("LSM-PBI-003", "channel access exceeds stride");
        }
        const src = new Int32Array(pool.buffer, byteOffset, length);
        return src.slice();
      },
      write(offset, data) {
        const safe =
          Number.isSafeInteger(offset) &&
          offset >= 0 &&
          offset <= I32_MAX &&
          data instanceof Int32Array &&
          data.length <= I32_MAX
            ? 1
            : 0;
        const verdict = wasm.pbi.channelAccessK3(
          safe === 1 ? offset : -1,
          safe === 1 ? data.length : -1,
          safe,
        );
        if (verdict !== 1) {
          throw new HardenedBorderViolation(
            "LSM-PBI-003",
            safe === 1
              ? "channel access exceeds stride"
              : "channel write requires a non-negative offset and Int32Array",
          );
        }
        const byteOffset = wasm.pbi.channelByteOffset(id, offset);
        if (byteOffset < 0) {
          throw new HardenedBorderViolation("LSM-PBI-003", "channel access exceeds stride");
        }
        const dst = new Int32Array(pool.buffer, byteOffset, data.length);
        dst.set(data);
      },
    };
  }

  validateBusIntegrity() {
    return wasm.pbi.busIntegrityK3(1) === 1;
  }
}
