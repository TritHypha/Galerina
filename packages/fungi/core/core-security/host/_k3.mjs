// _k3.mjs - Zero-import WASM K3 policy loader and fail-closed snapshot helpers for @galerina/core-security.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");
const UTF8_ENCODER = new TextEncoder();

function loadWasm(name) {
  const bytes = fs.readFileSync(path.join(WASM_DIR, name + ".wasm"));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(name + ".wasm must have 0 imports");
  }
  return new WebAssembly.Instance(mod).exports;
}

export const permissionsWasm = loadWasm("security_permissions");
export const redactionWasm = loadWasm("security_redaction");
export const cryptoReportWasm = loadWasm("security_crypto_and_report");
export const tokenValidators = loadWasm("security_token_validators");
export const holdProviderWasm = loadWasm("security_hold_and_provider");
export const authorityCapabilityWasm = loadWasm("security_authority_and_capability");
export const policyComplianceWasm = loadWasm("security_policy_and_compliance");

export const wasmModules = Object.freeze({
  permissionsWasm,
  redactionWasm,
  cryptoReportWasm,
  tokenValidators,
  holdProviderWasm,
  authorityCapabilityWasm,
  policyComplianceWasm,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
export function k3if(condition) {
  return tokenValidators.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// Fail-closed i32 range guard before passing untrusted JS numbers to WASM i32 parameters.
export function isSafeI32(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= -2147483648 && value <= 2147483647;
}

// Fail-closed safe integer guard before passing JS numbers as WASM i64 BigInt parameters.
export function isSafeI64(value) {
  return typeof value === "number" && Number.isSafeInteger(value);
}

// Validate a UTF-8 string through a zero-import Slice.readU8 WASM K3 flow and scrub scratch memory.
export function evalSliceK3(wasmExports, fnName, value, maxBytes, ...extraArgs) {
  if (typeof value !== "string") return -1;
  const bytes = UTF8_ENCODER.encode(value);
  if (bytes.length > maxBytes) return -1;
  const mem = new Uint8Array(wasmExports.memory.buffer);
  if (bytes.length > mem.length) return 0;
  if (bytes.length > 0) mem.set(bytes, 0);
  const verdict = wasmExports[fnName](0, bytes.length, ...extraArgs);
  if (bytes.length > 0) mem.fill(0, 0, bytes.length);
  return verdict;
}

// Validate raw bytes through a zero-import Slice.readU8 WASM K3 flow and scrub scratch memory.
export function evalBytesSliceK3(wasmExports, fnName, bytes, maxBytes, ...extraArgs) {
  if (!(bytes instanceof Uint8Array)) return -1;
  if (bytes.length > maxBytes) return -1;
  const mem = new Uint8Array(wasmExports.memory.buffer);
  if (bytes.length > mem.length) return 0;
  if (bytes.length > 0) mem.set(bytes, 0);
  const verdict = wasmExports[fnName](0, bytes.length, ...extraArgs);
  if (bytes.length > 0) mem.fill(0, 0, bytes.length);
  return verdict;
}

// Fail-closed plain-record snapshot via own data property descriptors (never invokes getters/proxies).
export function snapshotRecord(value, maxKeys) {
  try {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return { ok: false };
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return { ok: false };
    const values = new Map();
    const keys = Reflect.ownKeys(value);
    if (keys.length > maxKeys) return { ok: false };
    for (const key of keys) {
      if (typeof key !== "string") return { ok: false };
      const d = Object.getOwnPropertyDescriptor(value, key);
      if (d === undefined || !("value" in d)) return { ok: false };
      values.set(key, d.value);
    }
    return { ok: true, values };
  } catch {
    return { ok: false };
  }
}

// Fail-closed dense-array snapshot via own data property descriptors (rejects holes, accessors, extra keys).
export function snapshotArray(value, max) {
  try {
    if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) return undefined;
    const len = value.length;
    if (!Number.isSafeInteger(len) || len < 0 || len > max) return undefined;
    const keys = Reflect.ownKeys(value);
    if (keys.length !== len + 1) return undefined;
    const out = [];
    for (let i = 0; i < len; i += 1) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      if (d === undefined || !("value" in d)) return undefined;
      out.push(d.value);
    }
    return out;
  } catch {
    return undefined;
  }
}

export function strictlyAscending(xs) {
  for (let i = 1; i < xs.length; i += 1) {
    if (!(xs[i - 1] < xs[i])) return false;
  }
  return true;
}
