// _k3.mjs — zero-import WASM loader with SHA-256 manifest pinning, K3 boundary guards,
// and scratch-scrubbing helpers for core-runtime.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const TEXT_ENCODER = new TextEncoder();
const I32_MIN = -2147483648;
const I32_MAX = 2147483647;

const BUILD_MANIFEST = Object.freeze(
  JSON.parse(readFileSync(new URL("../wasm/build-manifest.json", import.meta.url), "utf8")),
);

export function verifyWasmPin(name, bytes) {
  if (typeof name !== "string" || name.length === 0) return false;
  const entry = BUILD_MANIFEST.artifacts && BUILD_MANIFEST.artifacts[`wasm/${name}.wasm`];
  if (!entry || typeof entry.sha256 !== "string" || typeof entry.bytes !== "number") return false;
  const raw = bytes instanceof Uint8Array
    ? bytes
    : readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  if (raw.length !== entry.bytes) return false;
  const digest = createHash("sha256").update(raw).digest("hex");
  return digest === entry.sha256;
}

export function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  if (!verifyWasmPin(name, bytes)) {
    throw new Error(`core-runtime: ${name}.wasm failed SHA-256 manifest pin verification`);
  }
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`core-runtime: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  holdPin: loadWasm("runtime_hold_pin"),
  nativeFloor: loadWasm("native_floor_policy"),
  context: loadWasm("runtime_context_policy"),
  contracts: loadWasm("runtime_contracts_policy"),
  governedPlan: loadWasm("governed_plan_policy"),
  structuredAwait: loadWasm("structured_await_policy"),
  isolatedHost: loadWasm("isolated_host_policy"),
  tokenValidators: loadWasm("runtime_token_validators"),
  fallbackBudget: loadWasm("runtime_fallback_and_budget_policy"),
  lifecycle: loadWasm("runtime_lifecycle_policy"),
  passiveDispatch: loadWasm("passive_dispatch_crypto_policy"),
});

export const b = (cond) => (cond ? 1 : 0);

export function isSafeI32(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= I32_MIN && value <= I32_MAX;
}

export function isSafeI64(value) {
  return typeof value === "number" && Number.isSafeInteger(value);
}

export function isPositiveInt(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

export function isNonNegativeInt(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function callByteValidator(wasmExports, fnName, str, ...extraArgs) {
  if (typeof str !== "string") return -1;
  const bytes = TEXT_ENCODER.encode(str);
  const mem = new Uint8Array(wasmExports.memory.buffer);
  if (bytes.length > mem.length) return 0;
  try {
    if (bytes.length > 0) mem.set(bytes, 0);
    return wasmExports[fnName](0, bytes.length, ...extraArgs);
  } finally {
    if (bytes.length > 0) mem.fill(0, 0, bytes.length);
  }
}

export function callRawByteValidator(wasmExports, fnName, bytes, ...extraArgs) {
  if (!(bytes instanceof Uint8Array)) return -1;
  const mem = new Uint8Array(wasmExports.memory.buffer);
  if (bytes.length > mem.length) return 0;
  try {
    if (bytes.length > 0) mem.set(bytes, 0);
    return wasmExports[fnName](0, bytes.length, ...extraArgs);
  } finally {
    if (bytes.length > 0) mem.fill(0, 0, bytes.length);
  }
}

export function callTwoRawByteValidator(wasmExports, fnName, bytesA, bytesB) {
  if (!(bytesA instanceof Uint8Array) || !(bytesB instanceof Uint8Array)) return -1;
  const mem = new Uint8Array(wasmExports.memory.buffer);
  const total = bytesA.length + bytesB.length;
  if (total > mem.length) return 0;
  try {
    if (bytesA.length > 0) mem.set(bytesA, 0);
    if (bytesB.length > 0) mem.set(bytesB, bytesA.length);
    return wasmExports[fnName](0, bytesA.length, bytesA.length, bytesB.length);
  } finally {
    if (total > 0) mem.fill(0, 0, total);
  }
}
