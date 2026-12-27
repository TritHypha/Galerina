// Phase 3 Memory (Slice 99): Backend-Independent Secure Memory Handle Host Adapter.
// Zero JS regexes. Zero Set/Map. Zero legacy-TS imports. Zero cached authorization.
// Works with Rust native owner (backend="rust-owner"), WASM hybrid (backend="wasm-hybrid"),
// and SLIDE/VOK backend-independent envelope validation (backend="slide-vok-bridge").

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const SMH_SCHEMA_VERSION = "galerina.secure-memory-handle.v1";

export const SMH_PERM = Object.freeze({
  READ: 1,
  WRITE: 2,
  FREE: 4,
  SCRUB_ON_FREE: 8,
  VALID_MAX: 15,
});

export const SMH_STATE = Object.freeze({
  UNALLOCATED: 0,
  LIVE: 1,
  FREED_SCRUBBED: 2,
  QUARANTINED: 3,
});

export const SMH_BACKEND = Object.freeze({
  WASM_HYBRID: 1,
  RUST_OWNER_NATIVE: 2,
  SLIDE_VOK_BRIDGE: 3,
});

export const SMH_WASM_URL = new URL("../wasm/secure_memory_handles.wasm", import.meta.url);
export const SMH_NATIVE_BIN_URL = new URL(
  process.platform === "win32"
    ? "../native/target/release/galerina-memory-owner.exe"
    : "../native/target/release/galerina-memory-owner",
  import.meta.url,
);

export const SMH_WASM_PIN = Object.freeze({
  file: "secure_memory_handles.wasm",
  size: 1763,
  sha256: "3650083a697860c2614d661a3230f997fecadfea7514ad6d7637d75c1ea43afe",
  imports: 0,
});

const U64_MAX = (1n << 64n) - 1n;
const I32_MAX = 2147483647;
const I32_MIN = -2147483648;
const HEX_CHARS = "0123456789abcdef";

function sha256Hex(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function isSafeI32(v) {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= I32_MIN && v <= I32_MAX;
}

function toBigUint64(v) {
  if (typeof v === "bigint") {
    if (v < 0n || v > U64_MAX) return null;
    return v;
  }
  if (typeof v === "number") {
    if (!Number.isSafeInteger(v) || v < 0) return null;
    return BigInt(v);
  }
  if (typeof v === "string" && v.length > 0 && v.length <= 20) {
    for (let i = 0; i < v.length; i += 1) {
      const c = v.charCodeAt(i);
      if (c < 48 || c > 57) return null;
    }
    const parsed = BigInt(v);
    if (parsed < 0n || parsed > U64_MAX) return null;
    return parsed;
  }
  return null;
}

function bytesToHex(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    out += HEX_CHARS[(b >> 4) & 15] + HEX_CHARS[b & 15];
  }
  return out;
}

function hexToBytes(hex) {
  if (typeof hex !== "string" || hex.length % 2 !== 0) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    const hi = parseHexNibble(hex.charCodeAt(i));
    const lo = parseHexNibble(hex.charCodeAt(i + 1));
    if (hi < 0 || lo < 0) return null;
    out[i / 2] = (hi << 4) | lo;
  }
  return out;
}

function parseHexNibble(code) {
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 97 && code <= 102) return code - 87;
  if (code >= 65 && code <= 70) return code - 55;
  return -1;
}

function splitU64ToPositiveLimbs(val) {
  // Split 64-bit unsigned counter into non-negative 31-bit i32-safe limbs for .fungi Int gates.
  const lo = Number(val & 0x7fffffffn);
  const hi = Number((val >> 31n) & 0x7fffffffn) | (val >> 62n > 0n ? 1 : 0);
  return { hi, lo };
}

export function loadSecureMemoryHandlesPolicy(wasmBytesOverride = null) {
  const bytes = wasmBytesOverride ? Uint8Array.from(wasmBytesOverride) : readFileSync(SMH_WASM_URL);
  if (!wasmBytesOverride) {
    if (bytes.length !== SMH_WASM_PIN.size) {
      throw new Error("SMH_WASM_SIZE_MISMATCH:" + bytes.length + "!=" + SMH_WASM_PIN.size);
    }
    const digest = sha256Hex(bytes);
    if (digest !== SMH_WASM_PIN.sha256) {
      throw new Error("SMH_WASM_SHA256_MISMATCH:" + digest);
    }
  }
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error("SMH_WASM_IMPORTS_NONZERO");
  }
  const instance = new WebAssembly.Instance(mod, {});
  return Object.freeze({
    exports: instance.exports,
    sha256: sha256Hex(bytes),
    size: bytes.length,
    imports: 0,
  });
}

function normalizeGrant(grant) {
  if (!grant || typeof grant !== "object") {
    return Object.freeze({
      valid: false,
      callerId: 0n,
      permMask: -1,
      grantEpoch: 0n,
      fresh: 0,
      revoked: 0,
      effectAuth: 0,
      evidence: 0,
    });
  }
  const callerId = toBigUint64(grant.callerId);
  const grantEpoch = toBigUint64(grant.grantEpoch);
  const permMask = isSafeI32(grant.permMask) ? grant.permMask : -1;
  const fresh = grant.fresh === true ? 1 : grant.fresh === false ? 0 : -1;
  const revoked = grant.revoked === true ? 1 : grant.revoked === false ? 0 : -1;
  const effectAuth = isSafeI32(grant.effectAuth) ? grant.effectAuth : 99;
  const evidence = grant.evidence === true ? 1 : grant.evidence === false ? 0 : -1;
  return Object.freeze({
    valid: callerId !== null && grantEpoch !== null,
    callerId: callerId ?? 0n,
    permMask,
    grantEpoch: grantEpoch ?? 0n,
    fresh,
    revoked,
    effectAuth,
    evidence,
  });
}

function scrubAndVerifyUint8Array(buf) {
  buf.fill(0);
  let acc = 0;
  for (let i = 0; i < buf.length; i += 1) {
    acc |= buf[i];
  }
  return acc === 0;
}

export function createWasmHybridMemoryOwner(config = {}, policyOverride = null) {
  const policy = policyOverride ?? loadSecureMemoryHandlesPolicy();
  const ex = policy.exports;

  const ownerEpoch = toBigUint64(config.ownerEpoch ?? 1n);
  const initialHandleId = toBigUint64(config.initialHandleId ?? 1n);
  const maxHandleId = toBigUint64(config.maxHandleId ?? U64_MAX);
  const maxAllocBytes = isSafeI32(config.maxAllocBytes ?? 1048576) ? (config.maxAllocBytes ?? 1048576) : -1;
  const maxSlots = isSafeI32(config.maxSlots ?? 256) ? (config.maxSlots ?? 256) : -1;

  if (
    ownerEpoch === null || ownerEpoch < 1n ||
    initialHandleId === null || initialHandleId < 1n ||
    maxHandleId === null || initialHandleId > maxHandleId ||
    maxAllocBytes < 1 || maxAllocBytes > 67108864 ||
    maxSlots < 1 || maxSlots > 4096
  ) {
    throw new Error("SMH_INIT_PARAMS_INVALID");
  }

  // Strictly private handle table inside closure (zero Map/Set, zero external exposure).
  const privateSlots = Object.create(null);
  let nextHandleId = initialHandleId;
  let exhausted = false;
  let liveSlots = 0;

  const backendGate = ex.smhBackendAdapterGateK3(SMH_BACKEND.WASM_HYBRID, 1, 1, 1);

  function evaluateGrant(expectedOwnerCaller, requiredPermBit, rawGrant) {
    const g = normalizeGrant(rawGrant);
    if (g.evidence !== 1) {
      return { k3: 0, reason: "GRANT_EVIDENCE_MISSING" };
    }
    if (!g.valid) {
      return { k3: 0, reason: "GRANT_MALFORMED" };
    }
    const callerMatchesOwner =
      g.callerId >= 1n &&
      g.grantEpoch === ownerEpoch &&
      (expectedOwnerCaller === null || g.callerId === expectedOwnerCaller)
        ? 1
        : 0;
    const permValid = ex.smhPermMaskValidK3(g.permMask, 1);
    const permBitSatisfied =
      permValid === 1 && (requiredPermBit === 0 || (g.permMask & requiredPermBit) !== 0) ? 1 : 0;
    const grantPresent = g.callerId >= 1n ? 1 : 0;

    const k3 = ex.smhGrantCheckK3(
      callerMatchesOwner,
      grantPresent,
      g.fresh,
      g.revoked,
      permBitSatisfied,
      g.effectAuth,
      g.evidence,
    );
    if (k3 === 1) return { k3: 1, reason: "OK", grant: g };
    if (g.revoked === 1) return { k3, reason: "GRANT_REVOKED" };
    if (g.callerId < 1n) return { k3, reason: "CALLER_ID_INVALID" };
    if (expectedOwnerCaller !== null && g.callerId !== expectedOwnerCaller) return { k3, reason: "CALLER_OWNER_MISMATCH" };
    if (g.grantEpoch !== ownerEpoch) return { k3, reason: "GRANT_EPOCH_MISMATCH" };
    if (permValid !== 1) return { k3, reason: "PERM_MASK_INVALID" };
    if (permBitSatisfied !== 1) return { k3, reason: "PERM_BIT_DENIED" };
    if (g.effectAuth === -1) return { k3, reason: "EFFECT_AUTH_DENIED" };
    if (g.fresh === 0) return { k3, reason: "GRANT_STALE" };
    if (g.effectAuth === 0) return { k3, reason: "EFFECT_AUTH_UNKNOWN" };
    return { k3, reason: "GRANT_REFUSED" };
  }

  function makeOutcome(k3, reason, fields = {}) {
    return Object.freeze({
      schema: SMH_SCHEMA_VERSION,
      k3,
      reason,
      handle_id: fields.handle_id ?? null,
      handle_epoch: fields.handle_epoch ?? null,
      data_hex: fields.data_hex ?? "",
      written_bytes: fields.written_bytes ?? 0,
      erased_bytes: fields.erased_bytes ?? 0,
      erase_verified: fields.erase_verified === true,
      handle_table_private: true,
    });
  }

  function checkLiveSlot(rawHandleId, rawHandleEpoch) {
    const hid = toBigUint64(rawHandleId);
    const hep = toBigUint64(rawHandleEpoch);
    if (hid === null || hid < 1n) {
      return { ok: false, outcome: makeOutcome(-1, "HANDLE_ID_ZERO_INVALID") };
    }
    const key = hid.toString();
    const slot = Object.prototype.hasOwnProperty.call(privateSlots, key) ? privateSlots[key] : null;
    const slotPresent = slot !== null ? 1 : 0;
    const slotState = slot !== null ? slot.state : SMH_STATE.UNALLOCATED;
    const handleIdMatches = slot !== null && slot.handleId === hid ? 1 : 0;
    const ownerEpochMatches = hep !== null && hep === ownerEpoch && (slot === null || slot.ownerEpoch === ownerEpoch) ? 1 : 0;

    const stateGate = ex.smhHandleStateGateK3(slotPresent, slotState, handleIdMatches, ownerEpochMatches, 1);
    if (stateGate === 1) {
      return { ok: true, slot, stateGate };
    }
    if (hep !== ownerEpoch) return { ok: false, outcome: makeOutcome(stateGate, "HANDLE_EPOCH_STALE") };
    if (!slot) return { ok: false, outcome: makeOutcome(stateGate, "HANDLE_UNKNOWN") };
    if (slot.state === SMH_STATE.FREED_SCRUBBED) return { ok: false, outcome: makeOutcome(stateGate, "HANDLE_ALREADY_FREED") };
    if (slot.state === SMH_STATE.QUARANTINED) return { ok: false, outcome: makeOutcome(stateGate, "HANDLE_QUARANTINED") };
    return { ok: false, outcome: makeOutcome(stateGate, "HANDLE_STATE_INVALID") };
  }

  return Object.freeze({
    stats() {
      return Object.freeze({
        schema: SMH_SCHEMA_VERSION,
        k3: 1,
        reason: "STATS_OK",
        owner_epoch: ownerEpoch.toString(),
        live_slots: liveSlots,
        max_slots: maxSlots,
        max_alloc_bytes: maxAllocBytes,
        exhausted,
        handle_table_private: true,
      });
    },

    alloc(requestedBytes, rawGrant) {
      const gRes = evaluateGrant(null, 0, rawGrant);
      const limbs = splitU64ToPositiveLimbs(nextHandleId);
      const counterGate = ex.smhHandleCounter64GateK3(limbs.hi, limbs.lo, exhausted ? 1 : 0, 1);
      const reqI32 = isSafeI32(requestedBytes) ? requestedBytes : -1;
      const admit = ex.smhAllocAdmissionK3(
        counterGate,
        gRes.k3,
        backendGate,
        reqI32,
        maxAllocBytes,
        liveSlots,
        maxSlots,
        1,
      );
      if (admit !== 1) {
        if (gRes.k3 !== 1) return makeOutcome(gRes.k3, gRes.reason);
        if (counterGate !== 1) return makeOutcome(counterGate, "HANDLE_COUNTER_EXHAUSTED");
        if (reqI32 < 1 || reqI32 > maxAllocBytes) return makeOutcome(-1, "ALLOC_BYTES_OUT_OF_BOUNDS");
        if (liveSlots >= maxSlots) return makeOutcome(-1, "SLOT_LIMIT_EXCEEDED");
        return makeOutcome(admit, "ALLOC_REFUSED");
      }

      const issued = nextHandleId;
      if (issued >= maxHandleId) {
        exhausted = true;
      } else {
        nextHandleId = issued + 1n;
      }

      privateSlots[issued.toString()] = {
        handleId: issued,
        ownerCallerId: gRes.grant.callerId,
        ownerEpoch,
        state: SMH_STATE.LIVE,
        allocLen: reqI32,
        bytes: new Uint8Array(reqI32),
      };
      liveSlots += 1;

      return makeOutcome(1, "ALLOC_OK", {
        handle_id: issued.toString(),
        handle_epoch: ownerEpoch.toString(),
      });
    },

    write(handleId, handleEpoch, offset, dataInput, rawGrant) {
      const live = checkLiveSlot(handleId, handleEpoch);
      if (!live.ok) return live.outcome;

      const gRes = evaluateGrant(live.slot.ownerCallerId, SMH_PERM.WRITE, rawGrant);
      if (gRes.k3 !== 1) return makeOutcome(gRes.k3, gRes.reason);

      const bytes = typeof dataInput === "string" ? hexToBytes(dataInput) : dataInput instanceof Uint8Array ? dataInput : null;
      if (!bytes) return makeOutcome(0, "WRITE_DATA_INVALID");

      const offOk = isSafeI32(offset) && offset >= 0;
      const overflowFlag = !offOk || offset + bytes.length > I32_MAX ? 1 : 0;
      const boundsGate = ex.smhBoundsCheckK3(
        offOk ? offset : -1,
        bytes.length,
        live.slot.allocLen,
        overflowFlag,
        1,
      );
      const admit = ex.smhUseAdmissionK3(live.stateGate, gRes.k3, boundsGate, backendGate, 1);
      if (admit !== 1) {
        if (bytes.length === 0) return makeOutcome(-1, "BOUNDS_ZERO_LENGTH");
        if (overflowFlag === 1) return makeOutcome(-1, "BOUNDS_OVERFLOW");
        return makeOutcome(admit, "BOUNDS_OUT_OF_RANGE");
      }

      live.slot.bytes.set(bytes, offset);
      return makeOutcome(1, "WRITE_OK", {
        handle_id: live.slot.handleId.toString(),
        handle_epoch: ownerEpoch.toString(),
        written_bytes: bytes.length,
      });
    },

    read(handleId, handleEpoch, offset, reqLen, rawGrant) {
      const live = checkLiveSlot(handleId, handleEpoch);
      if (!live.ok) return live.outcome;

      const gRes = evaluateGrant(live.slot.ownerCallerId, SMH_PERM.READ, rawGrant);
      if (gRes.k3 !== 1) return makeOutcome(gRes.k3, gRes.reason);

      const offOk = isSafeI32(offset) && offset >= 0;
      const lenOk = isSafeI32(reqLen) && reqLen >= 0;
      const overflowFlag = !offOk || !lenOk || offset + reqLen > I32_MAX ? 1 : 0;
      const boundsGate = ex.smhBoundsCheckK3(
        offOk ? offset : -1,
        lenOk ? reqLen : -1,
        live.slot.allocLen,
        overflowFlag,
        1,
      );
      const admit = ex.smhUseAdmissionK3(live.stateGate, gRes.k3, boundsGate, backendGate, 1);
      if (admit !== 1) {
        if (reqLen === 0) return makeOutcome(-1, "BOUNDS_ZERO_LENGTH");
        if (overflowFlag === 1) return makeOutcome(-1, "BOUNDS_OVERFLOW");
        return makeOutcome(admit, "BOUNDS_OUT_OF_RANGE");
      }

      const copy = live.slot.bytes.slice(offset, offset + reqLen);
      return makeOutcome(1, "READ_OK", {
        handle_id: live.slot.handleId.toString(),
        handle_epoch: ownerEpoch.toString(),
        data_hex: bytesToHex(copy),
      });
    },

    free(handleId, handleEpoch, rawGrant) {
      const live = checkLiveSlot(handleId, handleEpoch);
      if (!live.ok) return live.outcome;

      const gRes = evaluateGrant(live.slot.ownerCallerId, SMH_PERM.FREE, rawGrant);
      if (gRes.k3 !== 1) return makeOutcome(gRes.k3, gRes.reason);

      const erasedLen = live.slot.bytes.length;
      const verified = scrubAndVerifyUint8Array(live.slot.bytes);
      const eraseGate = ex.smhFreeEraseGateK3(live.slot.state, 1, verified ? 1 : 0, 1);
      const admit = ex.smhFreeAdmissionK3(live.stateGate, gRes.k3, eraseGate, backendGate, 1);
      if (admit !== 1) {
        live.slot.state = SMH_STATE.QUARANTINED;
        return makeOutcome(admit, "ERASE_VERIFICATION_FAILED");
      }

      live.slot.bytes = new Uint8Array(0);
      live.slot.state = SMH_STATE.FREED_SCRUBBED;
      liveSlots = liveSlots > 0 ? liveSlots - 1 : 0;
      return makeOutcome(1, "FREE_ERASED_OK", {
        handle_id: live.slot.handleId.toString(),
        handle_epoch: ownerEpoch.toString(),
        erased_bytes: erasedLen,
        erase_verified: true,
      });
    },
  });
}

function formatGrantFields(grant) {
  const g = normalizeGrant(grant);
  return [
    g.callerId.toString(),
    String(g.permMask),
    g.grantEpoch.toString(),
    String(g.fresh === 1 ? 1 : 0),
    String(g.revoked === 1 ? 1 : 0),
    String(g.effectAuth),
    String(g.evidence === 1 ? 1 : 0),
  ].join("\t");
}

export function executeSecureMemorySession({
  backend = "rust-owner",
  ownerConfig = {},
  commands = [],
  nativeBinaryPath = null,
  policyOverride = null,
}) {
  const policy = policyOverride ?? loadSecureMemoryHandlesPolicy();
  const ex = policy.exports;

  if (backend === "wasm-hybrid") {
    const owner = createWasmHybridMemoryOwner(ownerConfig, policy);
    const results = [];
    for (let i = 0; i < commands.length; i += 1) {
      const cmd = commands[i];
      if (cmd.op === "alloc") {
        results.push(owner.alloc(cmd.bytes, cmd.grant));
      } else if (cmd.op === "write") {
        results.push(owner.write(cmd.handleId, cmd.handleEpoch, cmd.offset, cmd.dataHex, cmd.grant));
      } else if (cmd.op === "read") {
        results.push(owner.read(cmd.handleId, cmd.handleEpoch, cmd.offset, cmd.reqLen, cmd.grant));
      } else if (cmd.op === "free") {
        results.push(owner.free(cmd.handleId, cmd.handleEpoch, cmd.grant));
      } else if (cmd.op === "stats") {
        results.push(owner.stats());
      } else {
        results.push(Object.freeze({ schema: SMH_SCHEMA_VERSION, k3: -1, reason: "UNKNOWN_COMMAND", handle_table_private: true }));
      }
    }
    return Object.freeze({
      schema: SMH_SCHEMA_VERSION,
      backend: "wasm-hybrid",
      policySha256: policy.sha256,
      results: Object.freeze(results),
    });
  }

  if (backend === "rust-owner") {
    const backendGate = ex.smhBackendAdapterGateK3(SMH_BACKEND.RUST_OWNER_NATIVE, 1, 1, 1);
    if (backendGate !== 1) {
      throw new Error("SMH_RUST_BACKEND_GATE_REFUSED:" + backendGate);
    }
    const epoch = toBigUint64(ownerConfig.ownerEpoch ?? 1n);
    const initId = toBigUint64(ownerConfig.initialHandleId ?? 1n);
    const maxId = toBigUint64(ownerConfig.maxHandleId ?? U64_MAX);
    const maxBytes = ownerConfig.maxAllocBytes ?? 1048576;
    const maxSlots = ownerConfig.maxSlots ?? 256;
    if (epoch === null || initId === null || maxId === null) {
      throw new Error("SMH_INIT_PARAMS_INVALID");
    }

    const lines = [
      ["INIT", epoch.toString(), initId.toString(), maxId.toString(), String(maxBytes), String(maxSlots)].join("\t"),
    ];
    for (let i = 0; i < commands.length; i += 1) {
      const cmd = commands[i];
      if (cmd.op === "alloc") {
        lines.push(["ALLOC", String(cmd.bytes), formatGrantFields(cmd.grant)].join("\t"));
      } else if (cmd.op === "write") {
        lines.push([
          "WRITE",
          String(cmd.handleId),
          String(cmd.handleEpoch),
          String(cmd.offset),
          String(cmd.dataHex ?? ""),
          formatGrantFields(cmd.grant),
        ].join("\t"));
      } else if (cmd.op === "read") {
        lines.push([
          "READ",
          String(cmd.handleId),
          String(cmd.handleEpoch),
          String(cmd.offset),
          String(cmd.reqLen),
          formatGrantFields(cmd.grant),
        ].join("\t"));
      } else if (cmd.op === "free") {
        lines.push([
          "FREE",
          String(cmd.handleId),
          String(cmd.handleEpoch),
          formatGrantFields(cmd.grant),
        ].join("\t"));
      } else if (cmd.op === "stats") {
        lines.push("STATS");
      } else {
        lines.push("UNKNOWN_OP");
      }
    }

    const binPath = nativeBinaryPath ?? fileURLToPath(SMH_NATIVE_BIN_URL);
    const proc = spawnSync(binPath, [], {
      input: lines.join("\n") + "\n",
      encoding: "utf8",
      timeout: 15000,
      windowsHide: true,
    });
    if (proc.error || proc.status !== 0) {
      throw new Error("SMH_RUST_OWNER_EXEC_FAILED:" + (proc.error ? proc.error.message : "exit=" + proc.status));
    }
    const rawLines = proc.stdout.split("\n").map(s => s.trim()).filter(s => s.length > 0);
    if (rawLines.length < 1) {
      throw new Error("SMH_RUST_OWNER_EMPTY_OUTPUT");
    }
    const initResp = JSON.parse(rawLines[0]);
    if (initResp.k3 !== 1) {
      throw new Error("SMH_RUST_OWNER_INIT_FAILED:" + initResp.reason);
    }
    const results = [];
    for (let i = 1; i < rawLines.length; i += 1) {
      results.push(Object.freeze(JSON.parse(rawLines[i])));
    }
    return Object.freeze({
      schema: SMH_SCHEMA_VERSION,
      backend: "rust-owner",
      policySha256: policy.sha256,
      results: Object.freeze(results),
    });
  }

  throw new Error("SMH_UNSUPPORTED_BACKEND:" + String(backend));
}

export function evaluateSlideVokHandleEnvelope(envelope, policyOverride = null) {
  const policy = policyOverride ?? loadSecureMemoryHandlesPolicy();
  const ex = policy.exports;

  if (!envelope || typeof envelope !== "object" || envelope.schema !== SMH_SCHEMA_VERSION) {
    return Object.freeze({
      schema: SMH_SCHEMA_VERSION,
      backend: "slide-vok-bridge",
      k3: -1,
      reason: "ENVELOPE_SCHEMA_INVALID",
      liveRuntimeAuthorityGranted: false,
    });
  }

  const evidence = envelope.evidence === 1 ? 1 : 0;
  const backendGate = ex.smhBackendAdapterGateK3(
    SMH_BACKEND.SLIDE_VOK_BRIDGE,
    envelope.handleTablePrivate === 1 ? 1 : 0,
    envelope.policyVerified === 1 ? 1 : 0,
    evidence,
  );
  const grantGate = ex.smhGrantCheckK3(
    envelope.callerMatchesOwner ?? 0,
    envelope.grantPresent ?? 0,
    envelope.grantFresh ?? 0,
    envelope.grantRevoked ?? 0,
    envelope.permBitSatisfied ?? 0,
    envelope.effectAuth ?? 0,
    evidence,
  );

  let k3 = -1;
  if (envelope.op === "alloc") {
    const counterGate = ex.smhHandleCounter64GateK3(
      envelope.counterHi ?? 0,
      envelope.counterLo ?? 0,
      envelope.exhaustedFlag ?? 0,
      evidence,
    );
    k3 = ex.smhAllocAdmissionK3(
      counterGate,
      grantGate,
      backendGate,
      envelope.requestedBytes ?? 0,
      envelope.maxAllocBytes ?? 0,
      envelope.liveSlots ?? 0,
      envelope.maxSlots ?? 0,
      evidence,
    );
  } else if (envelope.op === "read" || envelope.op === "write") {
    const stateGate = ex.smhHandleStateGateK3(
      envelope.slotPresent ?? 0,
      envelope.slotState ?? 0,
      envelope.handleIdMatches ?? 0,
      envelope.ownerEpochMatches ?? 0,
      evidence,
    );
    const boundsGate = ex.smhBoundsCheckK3(
      envelope.offset ?? -1,
      envelope.reqLen ?? 0,
      envelope.allocLen ?? 0,
      envelope.overflowFlag ?? 0,
      evidence,
    );
    k3 = ex.smhUseAdmissionK3(stateGate, grantGate, boundsGate, backendGate, evidence);
  } else if (envelope.op === "free") {
    const stateGate = ex.smhHandleStateGateK3(
      envelope.slotPresent ?? 0,
      envelope.slotState ?? 0,
      envelope.handleIdMatches ?? 0,
      envelope.ownerEpochMatches ?? 0,
      evidence,
    );
    const eraseGate = ex.smhFreeEraseGateK3(
      envelope.slotState ?? 0,
      envelope.wipeCompleted ?? 0,
      envelope.readBackAllZero ?? 0,
      evidence,
    );
    k3 = ex.smhFreeAdmissionK3(stateGate, grantGate, eraseGate, backendGate, evidence);
  } else {
    k3 = -1;
  }

  return Object.freeze({
    schema: SMH_SCHEMA_VERSION,
    backend: "slide-vok-bridge",
    op: envelope.op,
    k3: ex.smhRequirePositiveExit(k3),
    liveRuntimeAuthorityGranted: false,
    policySha256: policy.sha256,
  });
}
