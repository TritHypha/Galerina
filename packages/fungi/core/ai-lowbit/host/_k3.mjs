// _k3.mjs - zero-import WASM loader and scratch helpers for @galerina/ai-lowbit.
// Shared loader, K3 boundary guards, scratch-memory scrubbing, lone-surrogate-safe
// string equality, full ECMAScript trim, and Set-semantics snapshots come from
// @galerina/core-helpers (../../core-helpers/host/index.mjs). This file loads the
// ai-lowbit WASM modules and marshals strings into their linear memory, scrubbing
// scratch memory after every call. No try/catch/throw is authored here.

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
  tokenValidators: loadZeroImportWasm(new URL("../wasm/lowbit_token_validators.wasm", import.meta.url)),
  boundsPolicy: loadZeroImportWasm(new URL("../wasm/lowbit_bounds_policy.wasm", import.meta.url)),
  policy: loadZeroImportWasm(new URL("../wasm/lowbit_policy.wasm", import.meta.url)),
});

const tv = wasm.tokenValidators;

// Closed-literal verdict (+1 equal, -1 unequal). Strict equality never coerces, so
// non-strings are unequal. A string longer than the slice bound cannot equal a short literal.
export function literalK3(value, id) {
  if (typeof value !== "string") return -1;
  const bytes = TEXT_ENCODER.encode(value);
  const mem = new Uint8Array(tv.memory.buffer);
  const limit = Math.min(mem.length, MAX_SLICE);
  if (bytes.length > limit) return -1;
  if (bytes.length > 0) mem.set(bytes, 0);
  const verdict = tv.literalEqualsK3(0, bytes.length, id);
  mem.fill(0, 0, bytes.length);
  return verdict;
}

// Suffix verdict on an already lowercased string (+1 ends with ".gguf", -1 otherwise).
// Only the last five UTF-8 bytes matter: ASCII bytes never occur inside multi-byte sequences.
export function loweredEndsWithGgufK3(lowered) {
  const bytes = TEXT_ENCODER.encode(lowered);
  const tail = bytes.length > 5 ? bytes.subarray(bytes.length - 5) : bytes;
  const mem = new Uint8Array(tv.memory.buffer);
  if (tail.length > 0) mem.set(tail, 0);
  const verdict = tv.endsWithGgufK3(0, tail.length, 1);
  mem.fill(0, 0, tail.length);
  return verdict;
}

// SameValueZero over two strings decided by byte equality (+1 equal, -1 unequal).
// Lone surrogates all encode as U+FFFD, so those pairs use native strict equality.
export function stringSameValueZeroK3(a, c) {
  if (hasLoneSurrogate(a) || hasLoneSurrogate(c)) return a === c ? 1 : -1;
  const bytesA = TEXT_ENCODER.encode(a);
  const bytesB = TEXT_ENCODER.encode(c);
  const mem = new Uint8Array(tv.memory.buffer);
  const total = bytesA.length + bytesB.length;
  if (total > Math.min(mem.length, MAX_SLICE)) return a === c ? 1 : -1;
  if (bytesA.length > 0) mem.set(bytesA, 0);
  if (bytesB.length > 0) mem.set(bytesB, bytesA.length);
  const verdict = tv.bytesEqualVerdictK3(0, bytesA.length, bytesA.length, bytesB.length);
  mem.fill(0, 0, total);
  if (verdict === 1 || verdict === -1) return verdict;
  return a === c ? 1 : -1;
}
