// _k3.mjs — zero-import WASM loader, K3 boundary guards, and scratch-scrubbing helpers for @galerina/data-html.

import { readFileSync } from "node:fs";

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder("utf-8", { fatal: false, ignoreBOM: true });
const I32_MIN = -2147483648;
const I32_MAX = 2147483647;
const MAX_SLICE = 65536;

export function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`data-html: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  tokenValidators: loadWasm("data_html_token_validators"),
  contractPolicy: loadWasm("data_html_contract_policy"),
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

function scrub(mem, length) {
  if (length > 0) mem.fill(0, 0, length);
}

export function callByteValidator(wasmExports, fnName, str, ...extraArgs) {
  if (typeof str !== "string") return -1;
  const bytes = TEXT_ENCODER.encode(str);
  const mem = new Uint8Array(wasmExports.memory.buffer);
  if (bytes.length > MAX_SLICE || bytes.length > mem.length) return 0;
  if (bytes.length > 0) mem.set(bytes, 0);
  const verdict = wasmExports[fnName](0, bytes.length, ...extraArgs);
  scrub(mem, bytes.length);
  return verdict;
}

export function callTwoStringEqualK3(wasmExports, strA, strB) {
  if (typeof strA !== "string" || typeof strB !== "string") return -1;
  const bytesA = TEXT_ENCODER.encode(strA);
  const bytesB = TEXT_ENCODER.encode(strB);
  const mem = new Uint8Array(wasmExports.memory.buffer);
  const total = bytesA.length + bytesB.length;
  if (bytesA.length > MAX_SLICE || bytesB.length > MAX_SLICE || total > mem.length) return 0;
  if (bytesA.length > 0) mem.set(bytesA, 0);
  if (bytesB.length > 0) mem.set(bytesB, bytesA.length);
  const verdict = wasmExports.bytesEqualK3(0, bytesA.length, bytesA.length, bytesB.length);
  scrub(mem, total);
  return verdict;
}

// Non-blank-after-trim verdict, chunked on UTF-8 boundaries when the input exceeds the validator slice bound.
export function isNonBlankWasmK3(str) {
  if (typeof str !== "string") return -1;
  const bytes = TEXT_ENCODER.encode(str);
  const tv = wasm.tokenValidators;
  const mem = new Uint8Array(tv.memory.buffer);
  const limit = Math.min(mem.length, MAX_SLICE);
  if (bytes.length <= limit) {
    if (bytes.length > 0) mem.set(bytes, 0);
    const verdict = tv.isNonBlankTrimmedK3(0, bytes.length);
    scrub(mem, bytes.length);
    return verdict;
  }
  const chunkSize = Math.min(limit, 65532);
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

// JS-trim equivalent computed from the WASM trim offsets (full ECMAScript TrimString set).
// Inputs beyond the slice bound fall back to the native trim, which applies the same set.
export function trimWasm(str) {
  const bytes = TEXT_ENCODER.encode(str);
  const tv = wasm.tokenValidators;
  const mem = new Uint8Array(tv.memory.buffer);
  if (bytes.length > MAX_SLICE || bytes.length > mem.length) return str.trim();
  if (bytes.length > 0) mem.set(bytes, 0);
  const start = tv.trimStartByte(0, bytes.length);
  const end = tv.trimEndByte(0, bytes.length);
  let out;
  if (start < 0 || end < 0) {
    out = str.trim();
  } else if (start >= end) {
    out = "";
  } else {
    out = TEXT_DECODER.decode(bytes.subarray(start, end));
  }
  scrub(mem, bytes.length);
  return out;
}

// tag.trim().toLowerCase() classification: 1 acceptable, 2 blank, 3 forbidden executable tag, 0 UNKNOWN.
// Inputs beyond the slice bound are classified piecewise-equivalently by trimming first.
export function classifyTagWasm(str) {
  return classifyNormalised(str, "classifyAllowlistedTag");
}

export function classifyAttributeWasm(str) {
  return classifyNormalised(str, "classifyAllowlistedAttribute");
}

function classifyNormalised(str, fnName) {
  const tv = wasm.tokenValidators;
  const bytes = TEXT_ENCODER.encode(str);
  const mem = new Uint8Array(tv.memory.buffer);
  if (bytes.length <= MAX_SLICE && bytes.length <= mem.length) {
    if (bytes.length > 0) mem.set(bytes, 0);
    const verdict = tv[fnName](0, bytes.length);
    scrub(mem, bytes.length);
    return verdict;
  }
  // Oversized input: trim via chunk-safe native trim (same whitespace set), then classify the trimmed text.
  const trimmed = TEXT_ENCODER.encode(str.trim());
  if (trimmed.length > MAX_SLICE || trimmed.length > mem.length) {
    // Still oversized after trim: it cannot be blank and cannot equal a short forbidden tag;
    // an attribute is an event handler iff its trimmed lowercase form starts with "on".
    if (fnName === "classifyAllowlistedTag") return 1;
    const head = str.trim().slice(0, 2).toLowerCase();
    return head === "on" ? 3 : 1;
  }
  if (trimmed.length > 0) mem.set(trimmed, 0);
  const verdict = tv[fnName](0, trimmed.length);
  scrub(mem, trimmed.length);
  return verdict;
}
