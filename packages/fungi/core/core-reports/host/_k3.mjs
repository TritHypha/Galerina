// _k3.mjs — zero-import WASM loader, K3 boundary guards, and scratch-scrubbing helpers for core-reports.

import { readFileSync } from "node:fs";

const TEXT_ENCODER = new TextEncoder();
const I32_MIN = -2147483648;
const I32_MAX = 2147483647;
export const I64_SAFE_HALF = 4_500_000_000_000_000;
export const I64_SAFE_HALF_BIGINT = 4_500_000_000_000_000n;

export function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`core-reports: ${name}.wasm must have 0 imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasmModules = Object.freeze({
  statusPolicy: loadWasm("reports_status_policy"),
  auditAdmission: loadWasm("reports_audit_admission"),
  contractAdmission: loadWasm("reports_contract_admission"),
  tokenValidators: loadWasm("reports_token_validators"),
  vocabAndRedaction: loadWasm("reports_vocab_and_redaction"),
  numericPolicy: loadWasm("reports_numeric_policy"),
});

export const bit = (value) => (value ? 1 : 0);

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

export function callByteClassifier(wasmExports, fnName, str, defaultCode = -1, ...extraArgs) {
  if (typeof str !== "string") return defaultCode;
  const bytes = TEXT_ENCODER.encode(str);
  const mem = new Uint8Array(wasmExports.memory.buffer);
  if (bytes.length > mem.length) return defaultCode;
  if (bytes.length > 0) mem.set(bytes, 0);
  const code = wasmExports[fnName](0, bytes.length, ...extraArgs);
  if (bytes.length > 0) mem.fill(0, 0, bytes.length);
  return code;
}

export function callTwoStringEqualK3(strA, strB) {
  if (typeof strA !== "string" || typeof strB !== "string") return -1;
  const bytesA = TEXT_ENCODER.encode(strA);
  const bytesB = TEXT_ENCODER.encode(strB);
  if (bytesA.length !== bytesB.length) return -1;
  const tv = wasmModules.tokenValidators;
  const mem = new Uint8Array(tv.memory.buffer);
  const total = bytesA.length + bytesB.length;
  if (total > mem.length) return 0;
  if (bytesA.length > 0) mem.set(bytesA, 0);
  if (bytesB.length > 0) mem.set(bytesB, bytesA.length);
  const verdict = tv.bytesEqualK3(0, bytesA.length, bytesA.length, bytesB.length);
  if (total > 0) mem.fill(0, 0, total);
  return verdict;
}

export function isNonBlankWasmK3(str) {
  if (typeof str !== "string") return -1;
  const bytes = TEXT_ENCODER.encode(str);
  const tv = wasmModules.tokenValidators;
  const mem = new Uint8Array(tv.memory.buffer);
  if (bytes.length <= 65536 && bytes.length <= mem.length) {
    if (bytes.length > 0) mem.set(bytes, 0);
    const verdict = tv.isNonBlankTrimmedK3(0, bytes.length);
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
    const v = tv.isNonBlankTrimmedK3(0, slice.length);
    mem.fill(0, 0, slice.length);
    if (v === 1) return 1;
    if (v === 0) return 0;
    offset = end;
  }
  return -1;
}

export function containsSecretPatternWasmK3(str) {
  if (typeof str !== "string") return -1;
  const bytes = TEXT_ENCODER.encode(str);
  const vr = wasmModules.vocabAndRedaction;
  const mem = new Uint8Array(vr.memory.buffer);
  if (bytes.length <= 65536 && bytes.length <= mem.length) {
    if (bytes.length > 0) mem.set(bytes, 0);
    const verdict = vr.containsSecretPatternK3(0, bytes.length);
    if (bytes.length > 0) mem.fill(0, 0, bytes.length);
    return verdict;
  }
  const chunkSize = Math.min(mem.length, 65536);
  const overlap = 128;
  let offset = 0;
  while (offset < bytes.length) {
    const end = Math.min(offset + chunkSize, bytes.length);
    const slice = bytes.subarray(offset, end);
    mem.set(slice, 0);
    const v = vr.containsSecretPatternK3(0, slice.length);
    mem.fill(0, 0, slice.length);
    if (v !== -1) return v;
    if (end >= bytes.length) break;
    offset = end - overlap;
  }
  return -1;
}
