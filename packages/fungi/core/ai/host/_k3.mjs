// _k3.mjs - zero-import WASM loader and scratch helpers for @galerina/ai.
// Shared loader, K3 boundary guards, scratch-memory scrubbing, lone-surrogate-safe
// string equality, full ECMAScript trim checks, and Set-semantics snapshots come from
// @galerina/core-helpers (../../core-helpers/host/index.mjs). This file only loads the
// ai WASM modules and adds the chunked report-token scan for inputs beyond one slice.

import {
  loadZeroImportWasm,
  b,
  isSafeI64,
  toI64,
  callByteValidator,
  stringsEqualK3,
  isNonBlankTrimmedK3,
  setSnapshot,
  snapshotHas,
  MAX_SLICE,
  k3,
  bounds,
} from "../../core-helpers/host/index.mjs";

const TEXT_ENCODER = new TextEncoder();

export { b, isSafeI64, toI64, callByteValidator, stringsEqualK3, isNonBlankTrimmedK3, setSnapshot, snapshotHas, k3, bounds };

export const wasm = Object.freeze({
  tokenValidators: loadZeroImportWasm(new URL("../wasm/ai_token_validators.wasm", import.meta.url)),
  inferencePolicy: loadZeroImportWasm(new URL("../wasm/ai_inference_policy.wasm", import.meta.url)),
  reviewPolicy: loadZeroImportWasm(new URL("../wasm/ai_review_policy.wasm", import.meta.url)),
});

// Report token grammar ^[a-z][a-z0-9]*(?:[.-][a-z0-9]+){0,7}$ decided in WASM.
// Non-strings are never valid (callers check typeof first). Inputs longer than one
// slice are scanned chunk by chunk, carrying the packed scan state.
export function isAiReportTokenK3(value) {
  if (typeof value !== "string") return -1;
  const tv = wasm.tokenValidators;
  const bytes = TEXT_ENCODER.encode(value);
  const mem = new Uint8Array(tv.memory.buffer);
  const limit = Math.min(mem.length, MAX_SLICE);
  if (bytes.length === 0) return -1;
  if (bytes.length <= limit) {
    mem.set(bytes, 0);
    let verdict;
    try {
      verdict = tv.isAiReportTokenK3(0, bytes.length);
    } finally {
      mem.fill(0, 0, bytes.length);
    }
    return verdict;
  }
  let state = 0;
  let atStart = 1;
  let offset = 0;
  while (offset < bytes.length) {
    const end = Math.min(offset + limit, bytes.length);
    const slice = bytes.subarray(offset, end);
    mem.set(slice, 0);
    let next;
    try {
      next = tv.scanAiReportTokenChunk(0, slice.length, state, atStart);
    } finally {
      mem.fill(0, 0, slice.length);
    }
    if (next === 0 && slice.length > 0) return 0;
    state = next;
    atStart = 0;
    offset = end;
    if (state === 3) break;
  }
  return tv.finishAiReportTokenK3(state);
}

// Digest ^sha256:[0-9a-f]{64}$ decided in WASM. A valid digest is exactly 71 bytes,
// so any other length is invalid before touching memory.
export function isAiReportDigestK3(value) {
  if (typeof value !== "string") return -1;
  if (value.length !== 71) return -1;
  return callByteValidator(wasm.tokenValidators, "isAiReportDigestK3", value);
}
