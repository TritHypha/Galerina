import {openSync, readSync, closeSync} from "node:fs";
import {createHash} from "node:crypto";
import {endianness} from "node:os";

// Observation only. These kernel values do not establish that other consumers
// of the same locked-memory allowance are isolated or accounted for.
const unknown = Object.freeze({exit: -1, evidence: 0, reason: "PLATFORM_UNKNOWN"});
const unavailable = Object.freeze({ok: false});
const pin = "7811ea1e0606afb18f912052c6a67e131e2a18a8023a0be532dc9d30470b4f12";
const wasmSize = 850;

function loadObservationGate() {
  let fd;
  try {
    fd = openSync(new URL("../wasm/platform_observation.wasm", import.meta.url), "r");
    const buffer = Buffer.alloc(wasmSize + 1);
    let count = 0;
    while (count < buffer.length) {
      const n = readSync(fd, buffer, count, buffer.length - count, null);
      if (n === 0) break;
      count += n;
    }
    closeSync(fd);
    fd = undefined;
    const bytes = buffer.subarray(0, count);
    if (count !== wasmSize || createHash("sha256").update(bytes).digest("hex") !== pin) return false;
    if (!WebAssembly.validate(bytes)) return false;
    const module = new WebAssembly.Module(bytes);
    if (WebAssembly.Module.imports(module).length !== 0) return false;
    return new WebAssembly.Instance(module).exports;
  } catch {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { return false; }
    }
    return false;
  }
}

const gate = loadObservationGate();

function readBounded(path, limit) {
  let fd;
  try {
    fd = openSync(path, "r");
    const buffer = Buffer.alloc(limit + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const count = readSync(fd, buffer, offset, buffer.length - offset, null);
      if (count === 0) break;
      offset += count;
    }
    closeSync(fd);
    fd = undefined;
    if (offset > limit) return unavailable;
    return {ok: true, bytes: buffer.subarray(0, offset)};
  } catch {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { return unavailable; }
    }
    return unavailable;
  }
}

export function parseLinuxPageSize(bytes, wordBytes) {
  if (!gate || !Buffer.isBuffer(bytes) || !Number.isSafeInteger(wordBytes)) return 0;
  if (gate.auxvHeaderK3(wordBytes, bytes.length) !== 1) return 0;
  let page = 0;
  let seenPage = 0;
  let terminated = 0;
  const word = offset => wordBytes === 8 ? bytes.readBigUInt64LE(offset) : BigInt(bytes.readUInt32LE(offset));
  for (let i = 0; i < bytes.length; i += 2 * wordBytes) {
    const tag = word(i);
    const value = word(i + wordBytes);
    if (tag === 0n) {
      const atEnd = i + 2 * wordBytes === bytes.length ? 1 : 0;
      const valZero = value === 0n ? 1 : 0;
      if (gate.auxvTerminatorK3(1, valZero, atEnd, seenPage) !== 1) return 0;
      terminated = 1;
      break;
    }
    if (tag !== 6n) continue; // AT_PAGESZ
    const inRange = value >= 1n && value <= 2147483647n;
    const isPow2 = inRange && (value & (value - 1n)) === 0n ? 1 : 0;
    const pageInt = inRange ? Number(value) : 0;
    if (gate.auxvPageValueK3(seenPage, pageInt, isPow2) !== 1) return 0;
    page = pageInt;
    seenPage = 1;
  }
  if (terminated !== 1) return 0;
  return page;
}

export function parseLinuxLockedLimit(text) {
  if (!gate || typeof text !== "string") return unavailable;
  const lines = text.split("\n").filter(line => /^Max locked memory\s/.test(line));
  if (gate.lockedLimitLineK3(text.length, lines.length) !== 1) return unavailable;
  const match = /^Max locked memory\s+(\d+|unlimited)\s+(\d+|unlimited)\s+bytes\s*$/.exec(lines[0]);
  if (!match) return unavailable;
  const softUnlimited = match[1] === "unlimited" ? 1 : 0;
  const hardUnlimited = match[2] === "unlimited" ? 1 : 0;
  const softVal = softUnlimited ? 0n : BigInt(match[1]);
  const hardVal = hardUnlimited ? 0n : BigInt(match[2]);
  const softLeHard = hardUnlimited ? 1 : (!softUnlimited && softVal <= hardVal ? 1 : 0);
  const softSafeInt = softUnlimited ? 1 : (softVal <= BigInt(Number.MAX_SAFE_INTEGER) ? 1 : 0);
  if (gate.lockedLimitOrderK3(softUnlimited, hardUnlimited, softLeHard, softSafeInt) !== 1) return unavailable;
  if (softUnlimited === 1) return Object.freeze({ok: true, kind: "UNLIMITED"});
  return Object.freeze({ok: true, kind: "BOUNDED", bytes: Number(softVal)});
}

export function observeMemoryPlatform() {
  if (!gate) return unknown;
  const wordBytes = {x64: 8, arm64: 8, ia32: 4, arm: 4}[process.arch] ?? 0;
  const isLinux = process.platform === "linux" ? 1 : 0;
  const isLE = endianness() === "LE" ? 1 : 0;
  if (isLinux !== 1 || isLE !== 1 || wordBytes === 0) return unknown;
  const aux = readBounded("/proc/self/auxv", 4096);
  const limits = readBounded("/proc/self/limits", 16384);
  const page = aux.ok ? parseLinuxPageSize(aux.bytes, wordBytes) : 0;
  const locked = limits.ok ? parseLinuxLockedLimit(limits.bytes.toString("ascii")) : unavailable;
  const status = gate.platformObservationStatusK3(
    isLinux, isLE, wordBytes, aux.ok ? 1 : 0, limits.ok ? 1 : 0, page > 0 ? 1 : 0, locked.ok ? 1 : 0,
  );
  if (status !== 1) return unknown;
  return Object.freeze({
    exit: gate.platformObservationExit(status),
    evidence: 0,
    reason: "ISOLATION_UNPROVEN",
    page,
    locked,
  });
}
