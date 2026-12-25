// _k3.mjs - zero-import WASM loader and scratch-memory helpers for @galerina/tri-regex.
// Shared loader, K3 boundary guards, scratch-memory scrubbing, lone-surrogate-safe
// string equality, full ECMAScript trim, and Set-semantics snapshots come from
// @galerina/core-helpers (../../core-helpers/host/index.mjs).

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

export {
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
};

const TEXT_ENCODER = new TextEncoder();

export const policy = loadZeroImportWasm(new URL("../wasm/tri_regex_policy.wasm", import.meta.url));
export const lexer = loadZeroImportWasm(new URL("../wasm/tri_regex_lexer_policy.wasm", import.meta.url));
export const engine = loadZeroImportWasm(new URL("../wasm/tri_regex_engine_policy.wasm", import.meta.url));

export const wasm = Object.freeze({ policy, lexer, engine });
export const wasmModules = wasm;

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
export function k3if(condition) {
  return policy.conditionVerdictK3(b(Boolean(condition))) === 1;
}

// Parse an ASCII hex slice of length minLen..maxLen (1 <= minLen <= maxLen <= 6) via WASM linear memory.
// Returns parsed integer 0..0xFFFFFF, or -1 on invalid length or non-hex byte.
export function parseHexSliceWasm(str, minLen, maxLen) {
  if (typeof str !== "string") return -1;
  const bytes = TEXT_ENCODER.encode(str);
  if (bytes.length < minLen || bytes.length > maxLen) return -1;
  const mem = new Uint8Array(lexer.memory.buffer);
  if (bytes.length > MAX_SLICE || bytes.length > mem.length) return -1;
  mem.set(bytes, 0);
  let out = -1;
  try {
    out = lexer.parseHexSliceValue(0, bytes.length, minLen, maxLen);
  } finally {
    mem.fill(0, 0, bytes.length);
  }
  return out;
}

const MAX_PACKED_RANGES = 10922;

// Binary-search sorted disjoint Unicode ranges [lo, hi] in WASM linear memory.
// Packs each range as 6 bytes [lo_u24le, hi_u24le] and scrubs scratch memory immediately.
export function binarySearchRangesWasm(cp, ranges) {
  const count = ranges.length;
  if (count === 0) return { matched: false, comparisons: 0 };
  if (count <= MAX_PACKED_RANGES) {
    const byteLen = count * 6;
    const mem = new Uint8Array(engine.memory.buffer);
    for (let i = 0; i < count; i++) {
      const r = ranges[i];
      const lo = r[0];
      const hi = r[1];
      const off = i * 6;
      mem[off] = lo & 0xff;
      mem[off + 1] = (lo >>> 8) & 0xff;
      mem[off + 2] = (lo >>> 16) & 0xff;
      mem[off + 3] = hi & 0xff;
      mem[off + 4] = (hi >>> 8) & 0xff;
      mem[off + 5] = (hi >>> 16) & 0xff;
    }
    let packed = -1;
    try {
      packed = engine.binarySearchRangesPack(0, count, cp);
    } finally {
      mem.fill(0, 0, byteLen);
    }
    if (packed < 0) return { matched: false, comparisons: 0 };
    return { matched: (packed & 1) === 1, comparisons: packed >> 1 };
  }
  // Fallback for >10,922 disjoint ranges (exceeds 64 KiB scratch page)
  let lo = 0;
  let hi = count - 1;
  let comparisons = 0;
  while (lo <= hi) {
    comparisons++;
    const mid = (lo + hi) >> 1;
    const r = ranges[mid];
    if (cp < r[0]) hi = mid - 1;
    else if (cp > r[1]) lo = mid + 1;
    else return { matched: true, comparisons };
  }
  return { matched: false, comparisons };
}
