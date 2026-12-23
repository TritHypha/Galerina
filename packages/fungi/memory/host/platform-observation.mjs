import {openSync, readSync, closeSync} from "node:fs";
import {endianness} from "node:os";

// Observation only. These kernel values do not establish that other consumers
// of the same locked-memory allowance are isolated or accounted for.
const unknown = Object.freeze({exit: -1, evidence: 0, reason: "PLATFORM_UNKNOWN"});
const unavailable = Object.freeze({ok: false});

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
  if (!Buffer.isBuffer(bytes) || ![4, 8].includes(wordBytes) ||
      bytes.length < 2 * wordBytes || bytes.length % (2 * wordBytes) !== 0) return 0;
  let page = 0;
  let terminated = false;
  const word = offset => wordBytes === 8 ? bytes.readBigUInt64LE(offset) : BigInt(bytes.readUInt32LE(offset));
  for (let i = 0; i < bytes.length; i += 2 * wordBytes) {
    const tag = word(i);
    const value = word(i + wordBytes);
    if (tag === 0n) {
      if (value !== 0n || i + 2 * wordBytes !== bytes.length) return 0;
      terminated = true;
      break;
    }
    if (tag !== 6n) continue; // AT_PAGESZ
    if (page !== 0 || value < 1n || value > 2147483647n ||
        (value & (value - 1n)) !== 0n) return 0;
    page = Number(value);
  }
  if (!terminated) return 0;
  return page;
}

export function parseLinuxLockedLimit(text) {
  if (typeof text !== "string" || text.length > 16384) return unavailable;
  const lines = text.split("\n").filter(line => /^Max locked memory\s/.test(line));
  if (lines.length !== 1) return unavailable;
  const match = /^Max locked memory\s+(\d+|unlimited)\s+(\d+|unlimited)\s+bytes\s*$/.exec(lines[0]);
  if (!match) return unavailable;
  if (match[2] !== "unlimited" &&
      (match[1] === "unlimited" || BigInt(match[1]) > BigInt(match[2]))) return unavailable;
  if (match[1] === "unlimited") return Object.freeze({ok: true, kind: "UNLIMITED"});
  const value = BigInt(match[1]);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) return unavailable;
  return Object.freeze({ok: true, kind: "BOUNDED", bytes: Number(value)});
}

export function observeMemoryPlatform() {
  const wordBytes = {x64: 8, arm64: 8, ia32: 4, arm: 4}[process.arch];
  if (process.platform !== "linux" || endianness() !== "LE" || !wordBytes) return unknown;
  const aux = readBounded("/proc/self/auxv", 4096);
  const limits = readBounded("/proc/self/limits", 16384);
  if (!aux.ok || !limits.ok) return unknown;
  const page = parseLinuxPageSize(aux.bytes, wordBytes);
  const locked = parseLinuxLockedLimit(limits.bytes.toString("ascii"));
  if (!page || !locked.ok) return unknown;
  return Object.freeze({exit: -1, evidence: 0, reason: "ISOLATION_UNPROVEN", page, locked});
}
