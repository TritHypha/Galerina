// _k3.mjs - Zero-import WASM policy loader and scratch-memory helpers for @galerina/ext-bridge-cpp.
// Shared loader, K3 boundary guards, scratch-memory scrubbing, lone-surrogate-safe
// string equality, and full ECMAScript trim come from @galerina/core-helpers.

import {
  loadZeroImportWasm,
  b,
  isSafeI64,
  toI64,
  stringsEqualK3,
  trimJsWhitespace,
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
  MAX_SLICE,
  k3,
  bounds,
};

export const contractPolicy = loadZeroImportWasm(new URL("../wasm/ext_bridge_cpp_contract_policy.wasm", import.meta.url));
export const addonPolicy = loadZeroImportWasm(new URL("../wasm/ext_bridge_cpp_addon_policy.wasm", import.meta.url));
export const hardwarePolicy = loadZeroImportWasm(new URL("../wasm/ext_bridge_cpp_hardware_policy.wasm", import.meta.url));
export const bridgePolicy = loadZeroImportWasm(new URL("../wasm/ext_bridge_cpp_bridge_policy.wasm", import.meta.url));

export const wasmModules = Object.freeze({
  contractPolicy,
  addonPolicy,
  hardwarePolicy,
  bridgePolicy,
});
export const wasm = wasmModules;

const UTF8_ENCODER = new TextEncoder();

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
export function k3if(condition) {
  return contractPolicy.conditionVerdictK3(b(Boolean(condition))) === 1;
}

function withUtf8Slice(mod, str, fn) {
  if (typeof str !== "string") return 0;
  const bytes = UTF8_ENCODER.encode(str);
  const mem = new Uint8Array(mod.memory.buffer);
  if (bytes.length > MAX_SLICE || bytes.length > mem.length) return 0;
  if (bytes.length > 0) mem.set(bytes, 0);
  try {
    return fn(0, bytes.length);
  } finally {
    mem.fill(0, 0, bytes.length);
  }
}

export function classifySnapshotErrorPrefix(msg) {
  if (typeof msg !== "string") return 6;
  const prefix = msg.length <= 64 ? msg : msg.slice(0, 64);
  return withUtf8Slice(addonPolicy, prefix, (base, len) => addonPolicy.classifySnapshotErrorPrefix(base, len));
}

export function classifyCpuArchCode(archStr) {
  if (typeof archStr !== "string") return 0;
  const slice = archStr.length <= 64 ? archStr : archStr.slice(0, 64);
  return withUtf8Slice(hardwarePolicy, slice, (base, len) => hardwarePolicy.classifyCpuArchCode(base, len));
}

export function parseDecimalPrefixStatusK3(str) {
  if (typeof str !== "string") return 0;
  const slice = str.length <= 64 ? str : str.slice(0, 64);
  return withUtf8Slice(hardwarePolicy, slice, (base, len) => hardwarePolicy.parseDecimalPrefixStatusK3(base, len));
}
