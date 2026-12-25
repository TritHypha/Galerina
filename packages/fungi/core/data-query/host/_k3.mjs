// _k3.mjs — zero-import WASM loader, K3 boundary guards, and scratch-scrubbing helpers for @galerina/data-query.

import { readFileSync } from "node:fs";

const TEXT_ENCODER = new TextEncoder();
const I32_MIN = -2147483648;
const I32_MAX = 2147483647;
const MAX_SLICE = 65536;

export function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`data-query: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  tokenValidators: loadWasm("data_query_token_validators"),
  contractPolicy: loadWasm("data_query_contract_policy"),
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

// Copy a UTF-8 byte array into scratch memory. Returns false when it exceeds the validator slice bound.
function loadBytes(tv, bytes) {
  const mem = new Uint8Array(tv.memory.buffer);
  if (bytes.length > MAX_SLICE || bytes.length > mem.length) return false;
  if (bytes.length > 0) mem.set(bytes, 0);
  return true;
}

// Parameter-name identifier check on a string (legacy identifier regex applied to ToString(name)).
export function isParameterIdentifierWasm(str) {
  const tv = wasm.tokenValidators;
  const bytes = TEXT_ENCODER.encode(str);
  const mem = new Uint8Array(tv.memory.buffer);
  if (bytes.length <= MAX_SLICE && bytes.length <= mem.length) {
    if (bytes.length > 0) mem.set(bytes, 0);
    const v = tv.isParameterIdentifierK3(0, bytes.length);
    scrub(mem, bytes.length);
    return v === 1;
  }
  // Oversized: identifier classes are single ASCII bytes, so classify byte by byte.
  if (bytes.length === 0) return false;
  if (tv.isIdentifierStartByte(bytes[0]) !== 1) return false;
  for (let i = 1; i < bytes.length; i += 1) {
    if (tv.isIdentifierPartByte(bytes[i]) !== 1) return false;
  }
  return true;
}

// Raw interpolation marker: dollar sign followed by open brace (legacy template.includes).
export function containsInterpolationMarkerWasm(str) {
  const tv = wasm.tokenValidators;
  const bytes = TEXT_ENCODER.encode(str);
  const mem = new Uint8Array(tv.memory.buffer);
  if (loadBytes(tv, bytes)) {
    const v = tv.containsInterpolationMarkerK3(0, bytes.length);
    scrub(mem, bytes.length);
    return v === 1;
  }
  for (let i = 0; i + 1 < bytes.length; i += 1) {
    if (bytes[i] === 36 && bytes[i + 1] === 123) return true;
  }
  return false;
}

// Stacked statements (legacy: ";" followed by text that is non-blank after trim).
export function hasStackedStatementWasm(str) {
  const tv = wasm.tokenValidators;
  const bytes = TEXT_ENCODER.encode(str);
  const mem = new Uint8Array(tv.memory.buffer);
  if (loadBytes(tv, bytes)) {
    const v = tv.hasStackedStatementK3(0, bytes.length);
    scrub(mem, bytes.length);
    return v === 1;
  }
  let semi = -1;
  for (let i = 0; i < bytes.length; i += 1) {
    if (bytes[i] === 59) { semi = i; break; }
  }
  if (semi === -1) return false;
  // Tail non-blank check, chunked on UTF-8 boundaries.
  const limit = Math.min(mem.length, MAX_SLICE, 65532);
  let offset = semi + 1;
  while (offset < bytes.length) {
    let end = Math.min(offset + limit, bytes.length);
    while (end < bytes.length && (bytes[end] & 0xc0) === 0x80) end -= 1;
    const slice = bytes.subarray(offset, end);
    mem.set(slice, 0);
    const v = tv.isNonBlankTrimmedK3(0, slice.length);
    mem.fill(0, 0, slice.length);
    if (v === 1) return true;
    offset = end;
  }
  return false;
}

// Placeholder scan (legacy global placeholder regex over the template).
// Returns placeholder names (without the leading ':') in order of appearance, with repeats.
export function scanPlaceholdersWasm(str) {
  const tv = wasm.tokenValidators;
  const bytes = TEXT_ENCODER.encode(str);
  const mem = new Uint8Array(tv.memory.buffer);
  const out = [];
  const decoder = new TextDecoder();
  if (loadBytes(tv, bytes)) {
    let from = 0;
    while (from < bytes.length) {
      const colon = tv.nextPlaceholderColon(0, bytes.length, from);
      if (colon < 0 || colon >= bytes.length) break;
      const end = tv.placeholderEnd(0, bytes.length, colon);
      if (end < 0) break;
      out.push(decoder.decode(bytes.subarray(colon + 1, end)));
      from = end;
    }
    scrub(mem, bytes.length);
    return out;
  }
  let i = 0;
  while (i < bytes.length) {
    if (bytes[i] === 58 && i + 1 < bytes.length && tv.isIdentifierStartByte(bytes[i + 1]) === 1) {
      let j = i + 1;
      while (j < bytes.length && tv.isIdentifierPartByte(bytes[j]) === 1) j += 1;
      out.push(decoder.decode(bytes.subarray(i + 1, j)));
      i = j;
    } else {
      i += 1;
    }
  }
  return out;
}
