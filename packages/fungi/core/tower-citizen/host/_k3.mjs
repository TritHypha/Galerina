// _k3.mjs - Zero-import WASM K3 policy loader for @galerina/tower-citizen.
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

export const policy = loadWasm("tower_citizen_policy");
export const tritAlgebra = loadWasm("trit_governance_algebra");
export const quorumLease = loadWasm("quorum_lease_policy");
export const transportFsm = loadWasm("transport_fsm_policy");
export const compiledPolicy = loadWasm("compiled_policy_admission");
export const precisionRouting = loadWasm("precision_routing_policy");
export const substratePhotonic = loadWasm("substrate_photonic_admission");
export const tokenValidators = loadWasm("tower_token_validators");

export const wasmModules = Object.freeze({
  policy,
  tritAlgebra,
  quorumLease,
  transportFsm,
  compiledPolicy,
  precisionRouting,
  substratePhotonic,
  tokenValidators,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
export function k3if(condition) {
  return policy.conditionVerdictK3(condition ? 1 : 0) === 1;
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

// Validate raw bytes (e.g. key material) through a zero-import Slice.readU8 WASM K3 flow and scrub scratch memory.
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
