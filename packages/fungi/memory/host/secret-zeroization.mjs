// RD-3986 runtime secret zeroization (with reinforced RD-1414 and RD-1506).
// Standalone zero-dependency host adapter: no TS-package imports, no regexes, no Set/Map.
// Fail-closed K3 (+1 ALLOW, 0 UNKNOWN, -1 DENY) backed by pinned zero-import WASM.

import { createHash } from "node:crypto";
import { closeSync, openSync, readSync } from "node:fs";

export const SECRET_SLOT_STATE = Object.freeze({
  UNALLOCATED: 0,
  LIVE: 1,
  WIPING: 2,
  ZEROIZED_VERIFIED: 3,
  TAINTED_DENY: 4,
});

export const SECRET_ZEROIZATION_WASM_URL = new URL(
  "../wasm/secret_zeroization.wasm",
  import.meta.url,
);

export const SECRET_ZEROIZATION_WASM_PIN = Object.freeze({
  file: "secret_zeroization.wasm",
  size: 1915,
  sha256: "4c8145a3fd5b31d77cb3502e01fac655dce4f193b10bdee6308c2d4eab6c3d56",
  imports: 0,
});

function isSafeInt32(v) {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= -2147483648 && v <= 2147483647;
}

function toInt32OrSentinel(v, fallback = -1) {
  return isSafeInt32(v) ? v : fallback;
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

export function loadPinnedSecretZeroizationWasm(
  url = SECRET_ZEROIZATION_WASM_URL,
  pin = SECRET_ZEROIZATION_WASM_PIN,
) {
  const readRes = readExactBytes(url, pin.size);
  if (!readRes.ok || !readRes.bytes) {
    return Object.freeze({
      ok: false,
      k3: -1,
      reason: "WASM_SIZE_MISMATCH",
      size: readRes.size,
      sha256: "",
      exports: null,
    });
  }
  const digest = createHash("sha256").update(readRes.bytes).digest("hex");
  if (digest !== pin.sha256) {
    return Object.freeze({
      ok: false,
      k3: -1,
      reason: "WASM_SHA256_MISMATCH",
      size: readRes.size,
      sha256: digest,
      exports: null,
    });
  }
  const mod = new WebAssembly.Module(readRes.bytes);
  const imports = WebAssembly.Module.imports(mod);
  if (imports.length !== pin.imports) {
    return Object.freeze({
      ok: false,
      k3: -1,
      reason: "WASM_NON_ZERO_IMPORTS",
      size: readRes.size,
      sha256: digest,
      exports: null,
    });
  }
  const instance = new WebAssembly.Instance(mod, {});
  return Object.freeze({
    ok: true,
    k3: 1,
    reason: "OK",
    size: readRes.size,
    sha256: digest,
    exports: instance.exports,
  });
}

// Volatile barrier sink held at module scope so JIT cannot eliminate post-wipe read-back.
let volatileReadBackSink = 0;

export function getVolatileReadBackSink() {
  return volatileReadBackSink;
}

export function wipeAndVerifyBytes(buf, hooks = null) {
  if (!(buf instanceof Uint8Array) || buf.byteLength < 1) {
    return Object.freeze({
      byteLength: 0,
      overwrittenBytes: 0,
      readBackCheckedBytes: 0,
      nonZeroResidualCount: 0,
      wipeEvidence: -1,
      readBackEvidence: -1,
      allZeroVerified: -1,
      volatileBarrierEvidence: -1,
    });
  }
  const len = buf.byteLength;
  let overwrittenBytes = 0;
  for (let i = 0; i < len; i += 1) {
    buf[i] = 0;
    overwrittenBytes += 1;
  }
  if (hooks && typeof hooks.afterOverwrite === "function") {
    hooks.afterOverwrite(buf);
  }
  let readBackCheckedBytes = 0;
  let nonZeroResidualCount = 0;
  let acc = 0;
  for (let i = 0; i < len; i += 1) {
    const b = buf[i];
    acc = (acc | b) & 0xff;
    if (b !== 0) {
      nonZeroResidualCount += 1;
    }
    readBackCheckedBytes += 1;
  }
  volatileReadBackSink = (volatileReadBackSink ^ acc) & 0xff;
  const allZeroVerified = nonZeroResidualCount === 0 && acc === 0 ? 1 : -1;
  return Object.freeze({
    byteLength: len,
    overwrittenBytes,
    readBackCheckedBytes,
    nonZeroResidualCount,
    wipeEvidence: 1,
    readBackEvidence: 1,
    allZeroVerified,
    volatileBarrierEvidence: 1,
  });
}

function readClockEvidence(clockFn) {
  if (typeof clockFn !== "function") {
    return Object.freeze({ nowMs: 0, clockEvidence: 0 });
  }
  const raw = clockFn();
  if (raw === undefined || raw === null) {
    return Object.freeze({ nowMs: 0, clockEvidence: 0 });
  }
  if (!isSafeInt32(raw) || raw < 0) {
    return Object.freeze({ nowMs: -1, clockEvidence: -1 });
  }
  return Object.freeze({ nowMs: raw, clockEvidence: 1 });
}

export function openSecretArena(options = {}) {
  const loaded = options.wasmExports
    ? Object.freeze({ ok: true, k3: 1, exports: options.wasmExports })
    : loadPinnedSecretZeroizationWasm(
        options.wasmUrl ?? SECRET_ZEROIZATION_WASM_URL,
        options.wasmPin ?? SECRET_ZEROIZATION_WASM_PIN,
      );
  if (!loaded.ok || !loaded.exports) {
    return Object.freeze({
      ok: false,
      k3: -1,
      reason: loaded.reason ?? "WASM_LOAD_FAILED",
      arena: null,
    });
  }
  const gate = loaded.exports;
  const maxSlots = toInt32OrSentinel(options.maxSlots ?? 16, -1);
  const maxSlotBytes = toInt32OrSentinel(options.maxSlotBytes ?? 65536, -1);
  const maxLifetimeLimitMs = toInt32OrSentinel(options.maxLifetimeLimitMs ?? 60000, -1);
  if (maxSlots < 1 || maxSlotBytes < 1 || maxLifetimeLimitMs < 1) {
    return Object.freeze({
      ok: false,
      k3: -1,
      reason: "INVALID_ARENA_BOUNDS",
      arena: null,
    });
  }

  const clockFn = options.clock ?? (() => Math.trunc(performance.now()));
  const wipeBackend = typeof options.wipeBackend === "function" ? options.wipeBackend : wipeAndVerifyBytes;

  const slots = [];
  for (let i = 0; i < maxSlots; i += 1) {
    slots.push({
      slotId: i,
      state: SECRET_SLOT_STATE.UNALLOCATED,
      ownerId: 0,
      byteLength: 0,
      allocatedAtMs: 0,
      expiresAtMs: 0,
      rawBytes: null,
      handleRevoked: 0,
      wipeVerifyK3: 0,
      residualCopiesEvidence: 1,
      taintReason: "",
    });
  }

  let activeSecretCount = 0;

  function findFreeSlotIndex() {
    for (let i = 0; i < slots.length; i += 1) {
      if (slots[i].state === SECRET_SLOT_STATE.UNALLOCATED) {
        return i;
      }
    }
    return -1;
  }

  function getSlot(slotId) {
    if (!isSafeInt32(slotId) || slotId < 0 || slotId >= slots.length) {
      return null;
    }
    return slots[slotId];
  }

  function taintSlot(slot, reason) {
    if (!slot) return;
    if (slot.rawBytes instanceof Uint8Array && slot.rawBytes.byteLength > 0) {
      wipeAndVerifyBytes(slot.rawBytes);
    }
    slot.handleRevoked = 1;
    slot.wipeVerifyK3 = -1;
    slot.taintReason = reason;
    if (slot.state !== SECRET_SLOT_STATE.TAINTED_DENY) {
      slot.state = SECRET_SLOT_STATE.TAINTED_DENY;
    }
  }

  function zeroizeAndVerify(slotId, callerOwnerId, opts = {}) {
    const slot = getSlot(slotId);
    if (!slot) {
      return Object.freeze({ k3: -1, state: -1, reason: "INVALID_SLOT_ID" });
    }
    const scopeExitFlag = toInt32OrSentinel(opts.scopeExitFlag ?? 0, -1);
    const lifetimeExpiredFlag = toInt32OrSentinel(opts.lifetimeExpiredFlag ?? 0, -1);
    const taintForcedFlag = toInt32OrSentinel(opts.taintForcedFlag ?? 0, -1);
    const caller = toInt32OrSentinel(callerOwnerId, -1);

    const triggerK3 = gate.szWipeTriggerK3(
      slot.state,
      caller,
      slot.ownerId,
      scopeExitFlag,
      lifetimeExpiredFlag,
      taintForcedFlag,
    );
    const transToWipingK3 = gate.szStateTransitionK3(slot.state, SECRET_SLOT_STATE.WIPING);
    const combinedTriggerK3 = gate.szK3And(triggerK3, transToWipingK3);
    if (combinedTriggerK3 !== 1) {
      return Object.freeze({
        k3: combinedTriggerK3,
        state: slot.state,
        reason: combinedTriggerK3 === 0 ? "WIPE_TRIGGER_UNKNOWN" : "WIPE_TRIGGER_DENIED",
      });
    }

    slot.state = SECRET_SLOT_STATE.WIPING;
    slot.handleRevoked = 1;

    const report = wipeBackend(slot.rawBytes, opts.hooks ?? null);
    const verifyK3 = gate.szWipeVerifyGateK3(
      slot.state,
      slot.byteLength,
      toInt32OrSentinel(report?.overwrittenBytes, -1),
      toInt32OrSentinel(report?.readBackCheckedBytes, -1),
      toInt32OrSentinel(report?.nonZeroResidualCount, -1),
      toInt32OrSentinel(report?.wipeEvidence, -1),
      toInt32OrSentinel(report?.readBackEvidence, -1),
      toInt32OrSentinel(report?.allZeroVerified, -1),
      toInt32OrSentinel(report?.volatileBarrierEvidence, -1),
    );

    if (verifyK3 === -1) {
      taintSlot(slot, "WIPE_VERIFY_DENY");
      return Object.freeze({
        k3: -1,
        state: slot.state,
        reason: "WIPE_VERIFY_DENY",
        nonZeroResidualCount: toInt32OrSentinel(report?.nonZeroResidualCount, -1),
      });
    }

    if (verifyK3 === 0) {
      slot.wipeVerifyK3 = 0;
      return Object.freeze({
        k3: 0,
        state: slot.state,
        reason: "WIPE_EVIDENCE_UNKNOWN",
      });
    }

    const transToZeroizedK3 = gate.szStateTransitionK3(
      slot.state,
      SECRET_SLOT_STATE.ZEROIZED_VERIFIED,
    );
    if (transToZeroizedK3 !== 1) {
      taintSlot(slot, "TRANSITION_TO_ZEROIZED_DENIED");
      return Object.freeze({
        k3: -1,
        state: slot.state,
        reason: "TRANSITION_TO_ZEROIZED_DENIED",
      });
    }

    slot.state = SECRET_SLOT_STATE.ZEROIZED_VERIFIED;
    slot.wipeVerifyK3 = 1;
    return Object.freeze({
      k3: 1,
      state: slot.state,
      reason: "ZEROIZED_VERIFIED",
      overwrittenBytes: report.overwrittenBytes,
      readBackCheckedBytes: report.readBackCheckedBytes,
      nonZeroResidualCount: 0,
    });
  }

  function releaseSlot(slotId, opts = {}) {
    const slot = getSlot(slotId);
    if (!slot) {
      return Object.freeze({ k3: -1, state: -1, reason: "INVALID_SLOT_ID" });
    }
    const residualCopiesEvidence = toInt32OrSentinel(
      opts.residualCopiesEvidence ?? slot.residualCopiesEvidence,
      -1,
    );
    const releaseGateK3 = gate.szReleaseReuseGateK3(
      slot.state,
      slot.wipeVerifyK3,
      residualCopiesEvidence,
      slot.handleRevoked,
    );
    const transToUnallocK3 = gate.szStateTransitionK3(
      slot.state,
      SECRET_SLOT_STATE.UNALLOCATED,
    );
    const compositeK3 = gate.szCompositeCustodyK3(
      transToUnallocK3,
      slot.wipeVerifyK3,
      releaseGateK3,
    );

    if (compositeK3 === -1) {
      taintSlot(slot, "RELEASE_DENIED_TAINT");
      return Object.freeze({
        k3: -1,
        state: slot.state,
        reason: "RELEASE_DENIED",
      });
    }

    if (compositeK3 === 0) {
      return Object.freeze({
        k3: 0,
        state: slot.state,
        reason: "RELEASE_WITHHELD_UNKNOWN",
      });
    }

    slot.rawBytes = null;
    slot.ownerId = 0;
    slot.byteLength = 0;
    slot.allocatedAtMs = 0;
    slot.expiresAtMs = 0;
    slot.handleRevoked = 0;
    slot.wipeVerifyK3 = 0;
    slot.residualCopiesEvidence = 1;
    slot.taintReason = "";
    slot.state = SECRET_SLOT_STATE.UNALLOCATED;
    if (activeSecretCount > 0) {
      activeSecretCount -= 1;
    }
    return Object.freeze({
      k3: 1,
      state: slot.state,
      reason: "RELEASED_UNALLOCATED",
    });
  }

  function accessSlot(slot, callerOwnerId, offset, length, exportOrCopyAttempt) {
    const clk = readClockEvidence(clockFn);
    const k3 = gate.szAccessGateK3(
      slot.state,
      toInt32OrSentinel(callerOwnerId, -1),
      slot.ownerId,
      toInt32OrSentinel(offset, -1),
      toInt32OrSentinel(length, -1),
      slot.byteLength,
      clk.nowMs,
      slot.expiresAtMs,
      clk.clockEvidence,
      toInt32OrSentinel(exportOrCopyAttempt, 1),
    );
    if (k3 === -1) {
      if (exportOrCopyAttempt !== 0) {
        taintSlot(slot, "EXPORT_OR_COPY_DENIED");
        return Object.freeze({ k3: -1, reason: "EXPORT_OR_COPY_DENIED" });
      }
      if (
        slot.state === SECRET_SLOT_STATE.LIVE &&
        clk.clockEvidence === 1 &&
        clk.nowMs >= slot.expiresAtMs
      ) {
        zeroizeAndVerify(slot.slotId, slot.ownerId, { lifetimeExpiredFlag: 1 });
        return Object.freeze({ k3: -1, reason: "LIFETIME_EXPIRED_WIPED" });
      }
      return Object.freeze({ k3: -1, reason: "ACCESS_DENIED" });
    }
    if (k3 === 0) {
      return Object.freeze({ k3: 0, reason: "ACCESS_WITHHELD_CLOCK_UNKNOWN" });
    }
    return Object.freeze({ k3: 1, reason: "OK" });
  }

  function allocate(allocOpts = {}) {
    const ownerId = toInt32OrSentinel(allocOpts.ownerId, -1);
    const byteLength = toInt32OrSentinel(allocOpts.byteLength, -1);
    const maxLifetimeMs = toInt32OrSentinel(allocOpts.maxLifetimeMs ?? maxLifetimeLimitMs, -1);
    const freeIdx = findFreeSlotIndex();
    const slotState = freeIdx === -1 ? SECRET_SLOT_STATE.TAINTED_DENY : slots[freeIdx].state;

    const allocK3 = gate.szAllocateGateK3(
      slotState,
      ownerId,
      byteLength,
      maxSlotBytes,
      maxLifetimeMs,
      maxLifetimeLimitMs,
      activeSecretCount,
      maxSlots,
    );
    if (allocK3 !== 1) {
      return Object.freeze({
        k3: allocK3,
        reason: "ALLOCATE_DENIED",
        secretBuf: null,
      });
    }

    const clk = readClockEvidence(clockFn);
    if (clk.clockEvidence === -1) {
      return Object.freeze({
        k3: -1,
        reason: "CLOCK_DENIED",
        secretBuf: null,
      });
    }
    if (clk.clockEvidence !== 1) {
      return Object.freeze({
        k3: 0,
        reason: "CLOCK_UNKNOWN",
        secretBuf: null,
      });
    }
    if (clk.nowMs + maxLifetimeMs > 2147483647) {
      return Object.freeze({
        k3: -1,
        reason: "LIFETIME_OVERFLOW_DENIED",
        secretBuf: null,
      });
    }

    const transK3 = gate.szStateTransitionK3(slotState, SECRET_SLOT_STATE.LIVE);
    if (transK3 !== 1) {
      return Object.freeze({
        k3: -1,
        reason: "TRANSITION_TO_LIVE_DENIED",
        secretBuf: null,
      });
    }

    const rawBytes = new Uint8Array(byteLength);
    if (allocOpts.initialBytes !== undefined) {
      if (!(allocOpts.initialBytes instanceof Uint8Array) || allocOpts.initialBytes.byteLength !== byteLength) {
        return Object.freeze({
          k3: -1,
          reason: "INITIAL_BYTES_LENGTH_MISMATCH",
          secretBuf: null,
        });
      }
      for (let i = 0; i < byteLength; i += 1) {
        rawBytes[i] = allocOpts.initialBytes[i];
      }
    }

    const slot = slots[freeIdx];
    slot.state = SECRET_SLOT_STATE.LIVE;
    slot.ownerId = ownerId;
    slot.byteLength = byteLength;
    slot.allocatedAtMs = clk.nowMs;
    slot.expiresAtMs = clk.nowMs + maxLifetimeMs;
    slot.rawBytes = rawBytes;
    slot.handleRevoked = 0;
    slot.wipeVerifyK3 = 0;
    slot.residualCopiesEvidence = toInt32OrSentinel(allocOpts.residualCopiesEvidence ?? 1, 0);
    slot.taintReason = "";
    activeSecretCount += 1;

    const handle = Object.freeze({
      slotId: slot.slotId,
      ownerId,
      byteLength,
      readByte(callerOwnerId, offset) {
        const res = accessSlot(slot, callerOwnerId, offset, 1, 0);
        if (res.k3 !== 1) {
          return Object.freeze({ k3: res.k3, reason: res.reason, value: -1 });
        }
        return Object.freeze({ k3: 1, reason: "OK", value: slot.rawBytes[offset] });
      },
      writeByte(callerOwnerId, offset, value) {
        if (!isSafeInt32(value) || value < 0 || value > 255) {
          return Object.freeze({ k3: -1, reason: "INVALID_BYTE_VALUE" });
        }
        const res = accessSlot(slot, callerOwnerId, offset, 1, 0);
        if (res.k3 !== 1) {
          return Object.freeze({ k3: res.k3, reason: res.reason });
        }
        slot.rawBytes[offset] = value;
        return Object.freeze({ k3: 1, reason: "OK" });
      },
      withSlice(callerOwnerId, offset, length, fn) {
        if (typeof fn !== "function") {
          return Object.freeze({ k3: -1, reason: "INVALID_CALLBACK", result: undefined });
        }
        const res = accessSlot(slot, callerOwnerId, offset, length, 0);
        if (res.k3 !== 1) {
          return Object.freeze({ k3: res.k3, reason: res.reason, result: undefined });
        }
        const reader = (relIdx) => {
          if (!isSafeInt32(relIdx) || relIdx < 0 || relIdx >= length || slot.handleRevoked !== 0) {
            return -1;
          }
          return slot.rawBytes[offset + relIdx];
        };
        const result = fn(reader, length);
        return Object.freeze({ k3: 1, reason: "OK", result });
      },
      exportBytes(callerOwnerId) {
        return accessSlot(slot, callerOwnerId, 0, slot.byteLength, 1);
      },
      clone(callerOwnerId) {
        return accessSlot(slot, callerOwnerId, 0, slot.byteLength, 1);
      },
      zeroizeAndVerify(callerOwnerId, opts) {
        return zeroizeAndVerify(slot.slotId, callerOwnerId, opts);
      },
      release(opts) {
        return releaseSlot(slot.slotId, opts);
      },
      toJSON() {
        return "[SecretBuf:REDACTED]";
      },
      toString() {
        return "[SecretBuf:REDACTED]";
      },
      valueOf() {
        return "[SecretBuf:REDACTED]";
      },
    });

    return Object.freeze({
      k3: 1,
      reason: "ALLOCATED_LIVE",
      secretBuf: handle,
    });
  }

  function withSecretScope(allocOpts, fn) {
    const allocRes = allocate(allocOpts);
    if (allocRes.k3 !== 1 || !allocRes.secretBuf) {
      return Object.freeze({
        k3: allocRes.k3,
        reason: allocRes.reason,
        result: undefined,
        zeroizeResult: null,
        releaseResult: null,
      });
    }
    const buf = allocRes.secretBuf;
    let fnResult;
    try {
      fnResult = fn(buf);
    } finally {
      const slot = getSlot(buf.slotId);
      if (slot && slot.state === SECRET_SLOT_STATE.LIVE) {
        zeroizeAndVerify(buf.slotId, buf.ownerId, { scopeExitFlag: 1 });
      }
    }
    const slotAfter = getSlot(buf.slotId);
    const zeroizeResult =
      slotAfter && slotAfter.state === SECRET_SLOT_STATE.ZEROIZED_VERIFIED
        ? Object.freeze({ k3: 1, state: slotAfter.state, reason: "ZEROIZED_VERIFIED" })
        : Object.freeze({ k3: slotAfter?.state === SECRET_SLOT_STATE.WIPING ? 0 : -1, state: slotAfter?.state ?? -1, reason: "NOT_ZEROIZED" });
    const releaseResult =
      slotAfter && slotAfter.state === SECRET_SLOT_STATE.ZEROIZED_VERIFIED
        ? releaseSlot(buf.slotId)
        : null;
    const finalK3 = releaseResult ? releaseResult.k3 : zeroizeResult.k3;
    return Object.freeze({
      k3: finalK3,
      reason: releaseResult ? releaseResult.reason : zeroizeResult.reason,
      result: fnResult,
      zeroizeResult,
      releaseResult,
    });
  }

  function inspectSlot(slotId) {
    const slot = getSlot(slotId);
    if (!slot) {
      return Object.freeze({ ok: false, state: -1, ownerId: 0, byteLength: 0, taintReason: "INVALID_SLOT_ID" });
    }
    return Object.freeze({
      ok: true,
      slotId: slot.slotId,
      state: slot.state,
      ownerId: slot.ownerId,
      byteLength: slot.byteLength,
      handleRevoked: slot.handleRevoked,
      wipeVerifyK3: slot.wipeVerifyK3,
      taintReason: slot.taintReason,
      hasBackingBuffer: slot.rawBytes instanceof Uint8Array,
    });
  }

  function getStats() {
    let live = 0;
    let wiping = 0;
    let zeroized = 0;
    let tainted = 0;
    let unallocated = 0;
    for (let i = 0; i < slots.length; i += 1) {
      const st = slots[i].state;
      if (st === SECRET_SLOT_STATE.UNALLOCATED) unallocated += 1;
      else if (st === SECRET_SLOT_STATE.LIVE) live += 1;
      else if (st === SECRET_SLOT_STATE.WIPING) wiping += 1;
      else if (st === SECRET_SLOT_STATE.ZEROIZED_VERIFIED) zeroized += 1;
      else if (st === SECRET_SLOT_STATE.TAINTED_DENY) tainted += 1;
    }
    return Object.freeze({
      maxSlots,
      activeSecretCount,
      unallocated,
      live,
      wiping,
      zeroized,
      tainted,
    });
  }

  return Object.freeze({
    ok: true,
    k3: 1,
    reason: "OK",
    arena: Object.freeze({
      allocate,
      zeroizeAndVerify,
      releaseSlot,
      withSecretScope,
      inspectSlot,
      getStats,
    }),
  });
}
