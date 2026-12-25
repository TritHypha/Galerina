// _k3.mjs - zero-import WASM loader and scratch helpers for @galerina/ai-neural.
// Shared loader, K3 boundary guards, scratch-memory scrubbing, lone-surrogate-safe
// string equality, full ECMAScript trim, and Set-semantics snapshots come from
// @galerina/core-helpers (../../core-helpers/host/index.mjs). This file loads the
// ai-neural WASM modules and marshals strings into their linear memory, scrubbing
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
  tokenValidators: loadZeroImportWasm(new URL("../wasm/neural_token_validators.wasm", import.meta.url)),
  boundsPolicy: loadZeroImportWasm(new URL("../wasm/neural_bounds_policy.wasm", import.meta.url)),
  policy: loadZeroImportWasm(new URL("../wasm/neural_policy.wasm", import.meta.url)),
});

const tv = wasm.tokenValidators;

function sliceLimit(mem) {
  return Math.min(mem.length, MAX_SLICE);
}

// Closed-literal verdict (+1 equal, -1 unequal). Strict equality never coerces, so
// non-strings are unequal. A string longer than the slice bound cannot equal a short literal.
// Every closed literal is ASCII, so a lone surrogate (encoded as U+FFFD) can never match.
export function literalK3(value, id) {
  if (typeof value !== "string") return -1;
  const bytes = TEXT_ENCODER.encode(value);
  const mem = new Uint8Array(tv.memory.buffer);
  const limit = sliceLimit(mem);
  if (bytes.length > limit) return -1;
  if (bytes.length > 0) mem.set(bytes, 0);
  const verdict = tv.literalEqualsK3(0, bytes.length, id);
  mem.fill(0, 0, bytes.length);
  return verdict;
}

// Closed vocabulary membership for a Set.has check (SameValueZero). Non-strings are never members.
export function vocabularyK3(value, exportName) {
  if (typeof value !== "string") return -1;
  const bytes = TEXT_ENCODER.encode(value);
  const mem = new Uint8Array(tv.memory.buffer);
  const limit = sliceLimit(mem);
  if (bytes.length > limit) return -1;
  if (bytes.length > 0) mem.set(bytes, 0);
  const verdict = tv[exportName](0, bytes.length);
  mem.fill(0, 0, bytes.length);
  return verdict;
}

// Data policy id grammar. Long ids are scanned in chunks; the packed state carries across chunks.
export function policyIdK3(value) {
  if (typeof value !== "string") return -1;
  const bytes = TEXT_ENCODER.encode(value);
  const mem = new Uint8Array(tv.memory.buffer);
  const limit = sliceLimit(mem);
  if (bytes.length === 0) return -1;
  if (bytes.length <= limit) {
    mem.set(bytes, 0);
    const verdict = tv.isNeuralPolicyIdK3(0, bytes.length);
    mem.fill(0, 0, bytes.length);
    return verdict;
  }
  let state = 0;
  let atStart = 1;
  let offset = 0;
  while (offset < bytes.length) {
    const end = Math.min(offset + limit, bytes.length);
    const size = end - offset;
    mem.set(bytes.subarray(offset, end), 0);
    state = tv.scanNeuralPolicyIdChunk(0, size, state, atStart);
    mem.fill(0, 0, size);
    atStart = 0;
    offset = end;
  }
  return tv.finishNeuralPolicyIdK3(state);
}

// Digest ^sha256:[0-9a-f]{64}$. A valid digest is exactly 71 UTF-8 bytes.
export function sha256DigestK3(value) {
  if (typeof value !== "string") return -1;
  if (value.length > 71) return -1;
  const bytes = TEXT_ENCODER.encode(value);
  if (bytes.length !== 71) return -1;
  const mem = new Uint8Array(tv.memory.buffer);
  mem.set(bytes, 0);
  const verdict = tv.isNeuralSha256DigestK3(0, bytes.length);
  mem.fill(0, 0, bytes.length);
  return verdict;
}

// Strict string equality (+1 equal, -1 unequal), decided in WASM over UTF-8 bytes.
// Lone surrogates all encode as U+FFFD, so those pairs use native strict equality.
// Pairs whose combined bytes exceed the slice bound are compared chunk by chunk in WASM.
export function stringStrictEqualK3(a, c) {
  if (hasLoneSurrogate(a) || hasLoneSurrogate(c)) return a === c ? 1 : -1;
  const bytesA = TEXT_ENCODER.encode(a);
  const bytesB = TEXT_ENCODER.encode(c);
  if (bytesA.length !== bytesB.length) return -1;
  const mem = new Uint8Array(tv.memory.buffer);
  const limit = sliceLimit(mem);
  const half = Math.floor(limit / 2);
  if (bytesA.length <= half) {
    if (bytesA.length > 0) mem.set(bytesA, 0);
    if (bytesB.length > 0) mem.set(bytesB, bytesA.length);
    const verdict = tv.bytesEqualVerdictK3(0, bytesA.length, bytesA.length, bytesB.length);
    mem.fill(0, 0, bytesA.length + bytesB.length);
    return verdict;
  }
  let offset = 0;
  while (offset < bytesA.length) {
    const end = Math.min(offset + half, bytesA.length);
    const size = end - offset;
    mem.set(bytesA.subarray(offset, end), 0);
    mem.set(bytesB.subarray(offset, end), size);
    const verdict = tv.bytesEqualVerdictK3(0, size, size, size);
    mem.fill(0, 0, size * 2);
    if (verdict !== 1) return verdict;
    offset = end;
  }
  return 1;
}

// SameValueZero (Array.prototype.includes / Set.has element equality).
export function sameValueZeroK3(a, c) {
  if (typeof a === "string" && typeof c === "string") return stringStrictEqualK3(a, c);
  if (a === c) return 1;
  if (a !== a && c !== c) return 1;
  return -1;
}

// Strict equality (===) as K3.
export function strictEqualK3(a, c) {
  if (typeof a === "string" && typeof c === "string") return stringStrictEqualK3(a, c);
  return a === c ? 1 : -1;
}
