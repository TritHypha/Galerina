// _k3.mjs - zero-import WASM loader and scratch helpers for @galerina/inference-bridge-contract.
// Shared loader, K3 boundary guards, scratch-memory scrubbing, lone-surrogate-safe
// string equality, full ECMAScript trim, and Set-semantics snapshots come from
// @galerina/core-helpers (../../core-helpers/host/index.mjs). This file loads the
// inference-bridge-contract WASM modules and marshals strings into their linear memory,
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
  tokenValidators: loadZeroImportWasm(new URL("../wasm/inference_bridge_contract_token_validators.wasm", import.meta.url)),
  boundsPolicy: loadZeroImportWasm(new URL("../wasm/inference_bridge_contract_bounds_policy.wasm", import.meta.url)),
  policy: loadZeroImportWasm(new URL("../wasm/inference_bridge_contract_policy.wasm", import.meta.url)),
  contractPolicy: loadZeroImportWasm(new URL("../wasm/inference_bridge_contract_contract_policy.wasm", import.meta.url)),
});

const tv = wasm.tokenValidators;

// Legacy: /^[0-9a-f]{64}$/.test(value). RegExp.prototype.test applies ToString to its
// argument ("" + value keeps that coercion and its TypeError for symbols).
// A ToString longer than 64 UTF-16 code units can never match, so it is rejected from
// the length alone; otherwise the bytes are checked in WASM. Scratch memory is scrubbed.
// +1 valid digest, -1 invalid, 0 UNKNOWN.
export function sha256HexDigestK3(value) {
  const text = "" + value;
  if (text.length > 64) return tv.sha256HexDigestK3(0, 65);
  const bytes = TEXT_ENCODER.encode(text);
  if (bytes.length > 64) return tv.sha256HexDigestK3(0, 65);
  const mem = new Uint8Array(tv.memory.buffer);
  if (bytes.length > 0) mem.set(bytes, 0);
  const verdict = tv.sha256HexDigestK3(0, bytes.length);
  mem.fill(0, 0, bytes.length);
  return verdict;
}

// Strict equality with a closed ASCII literal (+1 equal, -1 unequal).
// Strict equality never coerces, so non-strings are unequal.
export function literalEqualK3(value, literal) {
  if (typeof value !== "string") return -1;
  return stringsEqualK3(value, literal);
}
