// _k3.mjs — zero-import WASM loader, K3 boundary guards, and scratch-scrubbing helpers for core-config.

import { readFileSync } from "node:fs";
import { isProxy } from "node:util/types";

const TEXT_ENCODER = new TextEncoder();
const I32_MIN = -2147483648;
const I32_MAX = 2147483647;

export function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`core-config: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  governance: loadWasm("governance_policy"),
  posture: loadWasm("posture_policy"),
  holdPin: loadWasm("config_hold_pin"),
  startup: loadWasm("startup_policy"),
  environment: loadWasm("environment_policy"),
  tokenValidators: loadWasm("config_token_validators"),
  runtimePolicy: loadWasm("config_runtime_policy"),
  startupValidation: loadWasm("startup_validation_policy"),
});

export const b = (cond) => (cond ? 1 : 0);

export function isSafeI32(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= I32_MIN && value <= I32_MAX;
}

export function isSafeI64(value) {
  return typeof value === "number" && Number.isSafeInteger(value);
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

export function isEnvVarName(value) {
  return typeof value === "string" && callByteValidator(wasm.tokenValidators, "isEnvVarNameK3", value) === 1;
}

export function isCanonicalIndexKey(key) {
  return typeof key === "string" && callByteValidator(wasm.tokenValidators, "isCanonicalIndexKeyK3", key) === 1;
}

export function isControlFreeString(value, max) {
  if (typeof value !== "string" || value.length > max) return false;
  return callByteValidator(wasm.tokenValidators, "isControlFreeStringK3", value, 8192) === 1;
}

export function isDetailString(value, max) {
  if (typeof value !== "string" || value.length > max) return false;
  return callByteValidator(wasm.tokenValidators, "isDetailStringK3", value, 8192) === 1;
}

export function isSuggestionId(value) {
  return typeof value === "string" && callByteValidator(wasm.tokenValidators, "isSuggestionIdK3", value) === 1;
}

export function isRelativePath(value) {
  if (typeof value !== "string" || value.length === 0 || value.length > 1024) return false;
  return callByteValidator(wasm.tokenValidators, "isRelativePathK3", value) === 1;
}

export function isPinnedSemver(value) {
  return typeof value === "string" && callByteValidator(wasm.tokenValidators, "isPinnedSemverK3", value) === 1;
}

export function isLoPackageGraphAlias(packageName) {
  return typeof packageName === "string" && callByteValidator(wasm.tokenValidators, "isLoPackageGraphAliasK3", packageName) === 1;
}

export function scanBuildFlag(arg) {
  if (typeof arg !== "string") return { matched: false, name: "", hasEquals: false };
  const sample = arg.length > 35 ? arg.slice(0, 35) : arg;
  const code = callByteValidator(wasm.tokenValidators, "scanBuildFlagPrefix", sample);
  if (code >= 103 && code <= 133) {
    const flagLen = code - 100;
    return { matched: true, name: arg.slice(0, flagLen), hasEquals: true };
  }
  if (code >= 3 && code <= 33) {
    return { matched: true, name: arg.slice(0, code), hasEquals: false };
  }
  return { matched: false, name: "", hasEquals: false };
}

export function plainRecord(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value) || isProxy(value)) return undefined;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return undefined;
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string") return undefined;
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (d === undefined || !("value" in d)) return undefined;
  }
  return value;
}

export function plainArray(value, max = 4096) {
  if (!Array.isArray(value) || isProxy(value) || Object.getPrototypeOf(value) !== Array.prototype) return undefined;
  if (!isSafeI32(value.length) || wasm.startupValidation.boundedArrayLenK3(value.length, max) !== 1) return undefined;
  for (const key of Reflect.ownKeys(value)) {
    if (key === "length") continue;
    if (typeof key !== "string" || !isCanonicalIndexKey(key) || Number(key) >= value.length) return undefined;
  }
  for (let i = 0; i < value.length; i += 1) {
    const d = Object.getOwnPropertyDescriptor(value, String(i));
    if (d === undefined || !("value" in d)) return undefined;
  }
  return value;
}

export function exactKeys(record, keys) {
  const own = Object.keys(record);
  return own.length === keys.length && keys.every((k) => Object.hasOwn(record, k));
}

export function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
