// _k3.mjs — zero-import WASM loader, K3 boundary guards, and scratch-scrubbing helpers for core-network.

import { readFileSync } from "node:fs";

const TEXT_ENCODER = new TextEncoder();
const I32_MIN = -2147483648;
const I32_MAX = 2147483647;

export function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`core-network: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  certAdmission: loadWasm("cert_admission_policy"),
  corsInbound: loadWasm("cors_inbound_policy"),
  egressDefensive: loadWasm("egress_defensive_policy"),
  webhook: loadWasm("webhook_policy"),
  governance: loadWasm("network_governance_policy"),
  tokenValidators: loadWasm("network_token_validators"),
  egressClassifier: loadWasm("network_egress_classifier"),
  runtimePolicy: loadWasm("network_runtime_policy"),
});

export const b = (cond) => (cond ? 1 : 0);

export function isSafeI32(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= I32_MIN && value <= I32_MAX;
}

export function isSafeI64(value) {
  return typeof value === "number" && Number.isSafeInteger(value);
}

export function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Execute a zero-import Slice.readU8 validator with fail-closed bounds and mandatory scratch scrubbing.
export function callByteValidator(wasmExports, fnName, str, ...extraArgs) {
  if (typeof str !== "string") return -1;
  const bytes = TEXT_ENCODER.encode(str);
  const mem = new Uint8Array(wasmExports.memory.buffer);
  if (bytes.length > mem.length) return 0;
  if (bytes.length > 0) mem.set(bytes, 0);
  const verdict = wasmExports[fnName](0, bytes.length, ...extraArgs);
  if (bytes.length > 0) mem.fill(0, 0, bytes.length);
  return verdict;
}

// Execute a zero-import Slice.eqBytesK3 two-buffer comparison with mandatory scratch scrubbing.
export function callTwoBufferValidator(wasmExports, fnName, strA, strB) {
  if (typeof strA !== "string" || typeof strB !== "string") return -1;
  const bytesA = TEXT_ENCODER.encode(strA);
  const bytesB = TEXT_ENCODER.encode(strB);
  const mem = new Uint8Array(wasmExports.memory.buffer);
  const total = bytesA.length + bytesB.length;
  if (total > mem.length) return 0;
  if (bytesA.length > 0) mem.set(bytesA, 0);
  if (bytesB.length > 0) mem.set(bytesB, bytesA.length);
  const verdict = wasmExports[fnName](0, bytesA.length, bytesA.length, bytesB.length);
  if (total > 0) mem.fill(0, 0, total);
  return verdict;
}
