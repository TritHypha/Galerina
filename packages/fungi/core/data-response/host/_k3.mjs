// _k3.mjs — zero-import WASM loader, K3 boundary guards, and scratch-scrubbing helpers for @galerina/data-response.

import { readFileSync } from "node:fs";

const TEXT_ENCODER = new TextEncoder();
const I32_MIN = -2147483648;
const I32_MAX = 2147483647;
const MAX_SLICE = 65536;

export function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`data-response: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  tokenValidators: loadWasm("data_response_token_validators"),
  contractPolicy: loadWasm("data_response_contract_policy"),
});

export const b = (cond) => (cond ? 1 : 0);

export function isSafeI32(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= I32_MIN && value <= I32_MAX;
}

export function isSafeI64(value) {
  return typeof value === "number" && Number.isSafeInteger(value);
}

export function toI64(value) {
  return isSafeI64(value) ? BigInt(value) : 0n;
}

function scrub(mem, length) {
  if (length > 0) mem.fill(0, 0, length);
}

// Vocabulary classification of a string. Inputs beyond the validator slice bound cannot equal
// any (short) vocabulary member, so they classify as -1 unknown, matching Set.prototype.has.
export function callByteValidator(wasmExports, fnName, str, ...extraArgs) {
  if (typeof str !== "string") return -1;
  const bytes = TEXT_ENCODER.encode(str);
  const mem = new Uint8Array(wasmExports.memory.buffer);
  if (bytes.length > MAX_SLICE || bytes.length > mem.length) return -1;
  if (bytes.length > 0) mem.set(bytes, 0);
  const verdict = wasmExports[fnName](0, bytes.length, ...extraArgs);
  scrub(mem, bytes.length);
  return verdict;
}

// UTF-8 is not injective on lone surrogates (each encodes as U+FFFD), so strings carrying a
// lone surrogate are compared with native strict equality instead of byte equality.
export function hasLoneSurrogate(str) {
  for (let i = 0; i < str.length; i += 1) {
    const c = str.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const next = i + 1 < str.length ? str.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        i += 1;
      } else {
        return true;
      }
    } else if (c >= 0xdc00 && c <= 0xdfff) {
      return true;
    }
  }
  return false;
}

// Strict string equality (+1 equal, -1 unequal). Non-strings return -1 (callers decide separately).
export function callTwoStringEqualK3(wasmExports, strA, strB) {
  if (typeof strA !== "string" || typeof strB !== "string") return -1;
  if (hasLoneSurrogate(strA) || hasLoneSurrogate(strB)) return strA === strB ? 1 : -1;
  const bytesA = TEXT_ENCODER.encode(strA);
  const bytesB = TEXT_ENCODER.encode(strB);
  const mem = new Uint8Array(wasmExports.memory.buffer);
  const total = bytesA.length + bytesB.length;
  if (total > MAX_SLICE || total > mem.length) return strA === strB ? 1 : -1;
  if (bytesA.length > 0) mem.set(bytesA, 0);
  if (bytesB.length > 0) mem.set(bytesB, bytesA.length);
  const verdict = wasmExports.bytesEqualK3(0, bytesA.length, bytesA.length, bytesB.length);
  scrub(mem, total);
  if (verdict === 1 || verdict === -1) return verdict;
  return strA === strB ? 1 : -1;
}

// Non-blank-after-trim verdict, chunked on UTF-8 boundaries when the input exceeds the validator slice bound.
export function isNonBlankWasmK3(str) {
  if (typeof str !== "string") return -1;
  const bytes = TEXT_ENCODER.encode(str);
  const tv = wasm.tokenValidators;
  const mem = new Uint8Array(tv.memory.buffer);
  const limit = Math.min(mem.length, MAX_SLICE);
  if (bytes.length <= limit) {
    if (bytes.length > 0) mem.set(bytes, 0);
    const verdict = tv.isNonBlankTrimmedK3(0, bytes.length);
    scrub(mem, bytes.length);
    return verdict;
  }
  const chunkSize = Math.min(limit, 65532);
  let offset = 0;
  while (offset < bytes.length) {
    let end = Math.min(offset + chunkSize, bytes.length);
    while (end < bytes.length && (bytes[end] & 0xc0) === 0x80) {
      end -= 1;
    }
    const slice = bytes.subarray(offset, end);
    mem.set(slice, 0);
    const v = tv.isNonBlankTrimmedK3(0, slice.length);
    mem.fill(0, 0, slice.length);
    if (v === 1) return 1;
    if (v === 0) return 0;
    offset = end;
  }
  return -1;
}
