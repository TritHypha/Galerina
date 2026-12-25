// _k3.mjs - zero-import WASM loader and scratch helpers for @galerina/substrate-math.
// Shared loader, K3 boundary guards, scratch-memory scrubbing, lone-surrogate-safe
// string equality, full ECMAScript trim, and Set-semantics snapshots come from
// @galerina/core-helpers (../../core-helpers/host/index.mjs). This file loads the
// substrate-math WASM modules. No try/catch/throw is authored here.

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

export { b, isSafeI64, toI64, stringsEqualK3, trimJsWhitespace, hasLoneSurrogate, setSnapshot, snapshotHas, MAX_SLICE, k3, bounds };

export const wasm = Object.freeze({
  contractPolicy: loadZeroImportWasm(new URL("../wasm/substrate_math_contract_policy.wasm", import.meta.url)),
  boundsPolicy: loadZeroImportWasm(new URL("../wasm/substrate_math_bounds_policy.wasm", import.meta.url)),
  recordPolicy: loadZeroImportWasm(new URL("../wasm/substrate_math_record_policy.wasm", import.meta.url)),
});
