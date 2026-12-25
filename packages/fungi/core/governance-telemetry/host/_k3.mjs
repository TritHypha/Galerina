// _k3.mjs - zero-import WASM loader and scratch helpers for @galerina/governance-telemetry.
// Shared loader, K3 boundary guards, scratch-memory scrubbing, lone-surrogate-safe
// string equality, full ECMAScript trim, and Set-semantics snapshots come from
// @galerina/core-helpers (../../core-helpers/host/index.mjs). This file loads the
// governance-telemetry WASM modules and marshals strings into their linear memory,
// scrubbing scratch memory after every call. No try/catch/throw is authored here.

import {
  loadZeroImportWasm,
  b,
  isSafeI64,
  toI64,
  stringsEqualK3,
  trimJsWhitespace,
  hasLoneSurrogate,
  setSnapshot,
  snapshotHas,
  MAX_SLICE,
  k3,
  bounds,
} from "../../core-helpers/host/index.mjs";

const TEXT_ENCODER = new TextEncoder();

export { b, isSafeI64, toI64, stringsEqualK3, trimJsWhitespace, hasLoneSurrogate, setSnapshot, snapshotHas, MAX_SLICE, k3, bounds };

export const wasm = Object.freeze({
  tokenValidators: loadZeroImportWasm(new URL("../wasm/governance_telemetry_token_validators.wasm", import.meta.url)),
  boundsPolicy: loadZeroImportWasm(new URL("../wasm/governance_telemetry_bounds_policy.wasm", import.meta.url)),
  policy: loadZeroImportWasm(new URL("../wasm/governance_telemetry_policy.wasm", import.meta.url)),
  contractPolicy: loadZeroImportWasm(new URL("../wasm/governance_telemetry_contract_policy.wasm", import.meta.url)),
});

const tv = wasm.tokenValidators;

function sliceLimit(mem) {
  return Math.min(mem.length, MAX_SLICE);
}

export function utf8Bytes(text) {
  return TEXT_ENCODER.encode(text);
}

// Legacy: /^[A-Za-z0-9_.:\-]{1,80}$/.test(String(value)) on the ToString of value.
// Length > 80 is decided by WASM from the byte length alone (no copy needed).
// +1 safe, -1 unsafe, 0 UNKNOWN.
export function safeLabelTextK3(text) {
  const bytes = TEXT_ENCODER.encode(text);
  if (bytes.length > 80) return tv.safeLabelK3(0, bytes.length);
  const mem = new Uint8Array(tv.memory.buffer);
  if (bytes.length > 0) mem.set(bytes, 0);
  const verdict = tv.safeLabelK3(0, bytes.length);
  mem.fill(0, 0, bytes.length);
  return verdict;
}

// Legacy: String.prototype.search(/[.(]/) on the ToString of the receiver.
// Returns the UTF-8 byte index of the first '.' or '(' or -1 when absent.
// Both separators are single ASCII bytes, so chunk boundaries never split them.
export function familyCutByteOffset(text) {
  const bytes = TEXT_ENCODER.encode(text);
  const mem = new Uint8Array(tv.memory.buffer);
  const limit = sliceLimit(mem);
  let offset = 0;
  while (offset < bytes.length) {
    const end = Math.min(offset + limit, bytes.length);
    const size = end - offset;
    mem.set(bytes.subarray(offset, end), 0);
    const found = tv.familyCutByte(0, size);
    mem.fill(0, 0, size);
    if (found >= 0) return offset + found;
    offset = end;
  }
  return -1;
}

// Map a UTF-8 byte offset (at an ASCII byte) back to a UTF-16 code-unit index.
// Lone surrogates encode as U+FFFD (3 bytes) and occupy one code unit.
export function utf16IndexForByteOffset(text, byteOffset) {
  let bytePos = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (bytePos >= byteOffset) return i;
    const c = text.charCodeAt(i);
    if (c < 0x80) {
      bytePos += 1;
    } else if (c < 0x800) {
      bytePos += 2;
    } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length && text.charCodeAt(i + 1) >= 0xdc00 && text.charCodeAt(i + 1) <= 0xdfff) {
      bytePos += 4;
      i += 1;
    } else {
      bytePos += 3;
    }
  }
  return text.length;
}

// Legacy: label.replace(/["\\\n]/g, "") - drop every '"', '\\', and LF code unit.
export function dropLabelEscapeChars(text) {
  let out = "";
  for (let i = 0; i < text.length; i += 1) {
    if (tv.isLabelEscapeDropByte(text.charCodeAt(i)) === 1) continue;
    out += text.charAt(i);
  }
  return out;
}

// Strict equality with a closed ASCII literal (+1 equal, -1 unequal).
// Non-strings are never strictly equal to a string literal.
// Literal ids: 1 /metrics   2 /healthz   3 /readyz   4 GET
export function literalK3(value, id) {
  if (typeof value !== "string") return -1;
  const bytes = TEXT_ENCODER.encode(value);
  if (bytes.length > 8) return -1;
  const mem = new Uint8Array(tv.memory.buffer);
  if (bytes.length > 0) mem.set(bytes, 0);
  const verdict = tv.literalEqualsK3(0, bytes.length, id);
  mem.fill(0, 0, bytes.length);
  if (verdict === 1) return 1;
  return -1;
}
