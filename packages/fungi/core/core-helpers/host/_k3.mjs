// _k3.mjs — reusable zero-import WASM loader, K3 boundary guards, and scratch-scrubbing helpers
// for @galerina/core-helpers (packages/fungi/core/core-helpers).
// Shared by Galerina core host adapters and host code of apps built with Galerina.

import { readFileSync } from "node:fs";

const TEXT_ENCODER = new TextEncoder();
const I32_MIN = -2147483648;
const I32_MAX = 2147483647;
export const MAX_SLICE = 65536;

// Load a zero-import WASM module from this package's wasm/ directory (by module name)
// or from an explicit file URL. Refuses any module that declares imports.
export function loadZeroImportWasm(nameOrUrl) {
  let url;
  if (nameOrUrl instanceof URL) {
    url = nameOrUrl;
  } else if (typeof nameOrUrl === "string" && nameOrUrl.startsWith("file:")) {
    url = new URL(nameOrUrl);
  } else {
    url = new URL(`../wasm/${nameOrUrl}.wasm`, import.meta.url);
  }
  const bytes = readFileSync(url);
  const mod = new WebAssembly.Module(bytes);
  const importCount = WebAssembly.Module.imports(mod).length;
  if (importCount !== 0) {
    throw new Error(`core-helpers: ${String(nameOrUrl)} must have zero WASM imports (found ${importCount})`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  k3: loadZeroImportWasm("k3_helpers"),
  bounds: loadZeroImportWasm("bounds_helpers"),
  text: loadZeroImportWasm("text_and_bytes_helpers"),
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

export function scrub(mem, length) {
  if (length > 0) mem.fill(0, 0, length);
}

// Vocabulary / byte classification of a string. Non-strings and inputs beyond the validator
// slice bound classify as -1 (unknown), matching closed-vocabulary membership semantics.
export function callByteValidator(wasmExports, fnName, str, ...extraArgs) {
  if (typeof str !== "string") return -1;
  const bytes = TEXT_ENCODER.encode(str);
  const mem = new Uint8Array(wasmExports.memory.buffer);
  if (bytes.length > MAX_SLICE || bytes.length > mem.length) return -1;
  if (bytes.length > 0) mem.set(bytes, 0);
  let verdict;
  try {
    verdict = wasmExports[fnName](0, bytes.length, ...extraArgs);
  } finally {
    scrub(mem, bytes.length);
  }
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
  let verdict;
  try {
    verdict = wasmExports.bytesEqualK3(0, bytesA.length, bytesA.length, bytesB.length);
  } finally {
    scrub(mem, total);
  }
  if (verdict === 1 || verdict === -1) return verdict;
  return strA === strB ? 1 : -1;
}

function sliceLimit(mem) {
  return Math.min(mem.length, MAX_SLICE);
}

// Visit UTF-8 chunks that never split a multi-byte sequence. Stops early when visit returns false.
function forEachUtf8Chunk(bytes, limit, visit) {
  const chunkSize = Math.min(limit, 65532);
  let offset = 0;
  while (offset < bytes.length) {
    let end = Math.min(offset + chunkSize, bytes.length);
    while (end < bytes.length && (bytes[end] & 0xc0) === 0x80) {
      end -= 1;
    }
    if (visit(offset, end) === false) return;
    offset = end;
  }
}

// Non-blank-after-trim verdict, chunked on UTF-8 boundaries when the input exceeds the slice bound.
// Non-strings return -1.
export function isNonBlankWasmK3(str) {
  if (typeof str !== "string") return -1;
  const bytes = TEXT_ENCODER.encode(str);
  const tv = wasm.text;
  const mem = new Uint8Array(tv.memory.buffer);
  const limit = sliceLimit(mem);
  if (bytes.length <= limit) {
    if (bytes.length > 0) mem.set(bytes, 0);
    let verdict;
    try {
      verdict = tv.isNonBlankTrimmedK3(0, bytes.length);
    } finally {
      scrub(mem, bytes.length);
    }
    return verdict;
  }
  let result = -1;
  forEachUtf8Chunk(bytes, limit, (offset, end) => {
    const slice = bytes.subarray(offset, end);
    mem.set(slice, 0);
    let v;
    try {
      v = tv.isNonBlankTrimmedK3(0, slice.length);
    } finally {
      mem.fill(0, 0, slice.length);
    }
    if (v === 1) {
      result = 1;
      return false;
    }
    if (v === 0) {
      result = 0;
      return false;
    }
    return true;
  });
  return result;
}

// Byte offsets [start, end) of the JS-trimmed content of a string, or null for non-strings.
// Blank strings yield start === end.
export function trimBoundsWasm(str) {
  if (typeof str !== "string") return null;
  const bytes = TEXT_ENCODER.encode(str);
  const tv = wasm.text;
  const mem = new Uint8Array(tv.memory.buffer);
  const limit = sliceLimit(mem);
  if (bytes.length <= limit) {
    if (bytes.length > 0) mem.set(bytes, 0);
    let start;
    let end;
    try {
      start = tv.trimStartByte(0, bytes.length);
      end = tv.trimEndByte(0, bytes.length);
    } finally {
      scrub(mem, bytes.length);
    }
    if (start < 0 || end < 0) return null;
    return { start, end, bytes };
  }
  let start = -1;
  let end = 0;
  forEachUtf8Chunk(bytes, limit, (offset, chunkEnd) => {
    const slice = bytes.subarray(offset, chunkEnd);
    mem.set(slice, 0);
    let s;
    let e;
    try {
      s = tv.trimStartByte(0, slice.length);
      e = tv.trimEndByte(0, slice.length);
    } finally {
      mem.fill(0, 0, slice.length);
    }
    if (s < 0 || e < 0) {
      start = -2;
      return false;
    }
    if (start === -1 && s < slice.length) start = offset + s;
    if (e > 0) end = offset + e;
    return true;
  });
  if (start === -2) return null;
  if (start === -1) return { start: bytes.length, end: 0, bytes };
  return { start, end, bytes };
}

// Snapshot an iterable with the legacy Set-constructor semantics, without constructing a Set:
// null and undefined yield an empty snapshot; other non-iterables throw the Set constructor's
// TypeError text; duplicates are removed with SameValueZero (NaN equals NaN, 0 equals -0).
function iterableDescription(value) {
  if (value === null) return "null";
  if (value === undefined) return "undefined";
  const t = typeof value;
  if (t === "symbol" || t === "bigint") return t;
  if (t === "object" || t === "function") return t;
  if (t === "string") return "string " + JSON.stringify(value.length > 20 ? value.slice(0, 20) + "..." : value);
  return t + " " + String(value);
}

function sameValueZero(a, c) {
  if (a === c) return true;
  return a !== a && c !== c;
}

export function setSnapshot(iterable) {
  if (iterable === undefined || iterable === null) return [];
  const iterator = iterable[Symbol.iterator];
  if (typeof iterator !== "function") {
    throw new TypeError(iterableDescription(iterable) + " is not iterable (cannot read property Symbol(Symbol.iterator))");
  }
  const out = [];
  for (const item of iterable) {
    let seen = false;
    for (let i = 0; i < out.length; i += 1) {
      if (sameValueZero(out[i], item)) {
        seen = true;
        break;
      }
    }
    if (!seen) out.push(item);
  }
  return out;
}

export function snapshotHas(snapshot, value) {
  for (let i = 0; i < snapshot.length; i += 1) {
    if (sameValueZero(snapshot[i], value)) return true;
  }
  return false;
}
