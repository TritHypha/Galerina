// _k3.mjs — zero-import WASM loader, K3 boundary guards, and scratch-scrubbing helpers for data-json.

import { readFileSync } from "node:fs";

const TEXT_ENCODER = new TextEncoder();
const I32_MIN = -2147483648;
const I32_MAX = 2147483647;

export function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`data-json: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  tokenValidators: loadWasm("data_json_token_validators"),
  contractPolicy: loadWasm("data_json_contract_policy"),
  jsonValuePolicy: loadWasm("json_value_policy"),
});

export const b = (cond) => (cond ? 1 : 0);

export function isSafeI32(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= I32_MIN && value <= I32_MAX;
}

export function isSafeI64(value) {
  return typeof value === "number" && Number.isSafeInteger(value);
}

export function toI64(value) {
  return isSafeI64(value) ? BigInt(value) : 0n;
}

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

export function callRawByteValidator(wasmExports, fnName, bytes, ...extraArgs) {
  if (!(bytes instanceof Uint8Array)) return -1;
  const mem = new Uint8Array(wasmExports.memory.buffer);
  if (bytes.length > mem.length) return 0;
  if (bytes.length > 0) mem.set(bytes, 0);
  const verdict = wasmExports[fnName](0, bytes.length, ...extraArgs);
  if (bytes.length > 0) mem.fill(0, 0, bytes.length);
  return verdict;
}

export function callTwoStringEqualK3(wasmExports, strA, strB) {
  if (typeof strA !== "string" || typeof strB !== "string") return -1;
  const bytesA = TEXT_ENCODER.encode(strA);
  const bytesB = TEXT_ENCODER.encode(strB);
  const mem = new Uint8Array(wasmExports.memory.buffer);
  const total = bytesA.length + bytesB.length;
  if (total > mem.length) return 0;
  if (bytesA.length > 0) mem.set(bytesA, 0);
  if (bytesB.length > 0) mem.set(bytesB, bytesA.length);
  const verdict = wasmExports.bytesEqualK3(0, bytesA.length, bytesA.length, bytesB.length);
  if (total > 0) mem.fill(0, 0, total);
  return verdict;
}

export function isNonBlankWasmK3(str) {
  if (typeof str !== "string") return -1;
  const bytes = TEXT_ENCODER.encode(str);
  const mem = new Uint8Array(wasm.tokenValidators.memory.buffer);
  if (bytes.length <= mem.length) {
    if (bytes.length > 0) mem.set(bytes, 0);
    const verdict = wasm.tokenValidators.isNonBlankTrimmedK3(0, bytes.length);
    if (bytes.length > 0) mem.fill(0, 0, bytes.length);
    return verdict;
  }
  const chunkSize = Math.min(mem.length, 65532);
  let offset = 0;
  while (offset < bytes.length) {
    let end = Math.min(offset + chunkSize, bytes.length);
    while (end < bytes.length && (bytes[end] & 0xc0) === 0x80) {
      end -= 1;
    }
    const slice = bytes.subarray(offset, end);
    mem.set(slice, 0);
    const v = wasm.tokenValidators.isNonBlankTrimmedK3(0, slice.length);
    mem.fill(0, 0, slice.length);
    if (v === 1) return 1;
    if (v === 0) return 0;
    offset = end;
  }
  return -1;
}
