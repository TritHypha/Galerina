// _k3.mjs — zero-import WASM loader with SHA-256 manifest pinning and linear-memory zero-scrubbing.
// Pure ESM zero-import WASM adapter, zero JS regexes, zero Set/Map.

import crypto from "node:crypto";
import fs from "node:fs";

const MANIFEST_URL = new URL("../wasm/build-manifest.json", import.meta.url);
const MANIFEST = Object.freeze(JSON.parse(fs.readFileSync(MANIFEST_URL, "utf8")));

export const I32_MIN = -2147483648;
export const I32_MAX = 2147483647;

export const TOKEN_KIND = Object.freeze({
  PRIMITIVE_SAFE: 1,
  STRUCTURAL_SAFE: 2,
  K3_UNKNOWN_EXPLICIT: 3,
  ANY_ESCAPE_HATCH: 4,
  NULL_OR_UNDEFINED: 5,
  NAN_ESCAPE_HATCH: 6,
  AMBIENT_GLOBAL_OR_SIDE_EFFECT: 7,
  UNMAPPED_EXTERNAL_TYPE: 8,
});

export function b(cond) {
  return cond ? 1 : 0;
}

export function isSafeI32(value) {
  return typeof value === "number" && Number.isInteger(value) && !Object.is(value, -0) && value >= I32_MIN && value <= I32_MAX;
}

export function sha256Hex(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

export function isValidSha256Hex(value) {
  if (typeof value !== "string" || value.length !== 64) {
    return false;
  }
  for (let i = 0; i < 64; i++) {
    const ch = value.charCodeAt(i);
    const isDigit = ch >= 48 && ch <= 57;
    const isLowerHex = ch >= 97 && ch <= 102;
    if (!isDigit && !isLowerHex) {
      return false;
    }
  }
  return true;
}

export function scrubInstanceMemory(exportsObj) {
  if (exportsObj && exportsObj.memory instanceof WebAssembly.Memory) {
    new Uint8Array(exportsObj.memory.buffer).fill(0);
  }
}

export function verifyPinnedWasmBytes(name, manifestObj = MANIFEST, wasmBytesOverride = null) {
  const entry = manifestObj && manifestObj.modules && manifestObj.modules[name];
  if (!entry || !isValidSha256Hex(entry.wasmSha256)) {
    return { ok: false, reason: "missing-or-invalid-manifest-pin", actualSha256: "", expectedSha256: "" };
  }
  const url = new URL("../wasm/" + name + ".wasm", import.meta.url);
  const bytes = wasmBytesOverride !== null ? wasmBytesOverride : fs.readFileSync(url);
  const actualSha256 = sha256Hex(bytes);
  if (actualSha256 !== entry.wasmSha256) {
    return { ok: false, reason: "wasm-sha256-pin-mismatch", actualSha256, expectedSha256: entry.wasmSha256 };
  }
  const mod = new WebAssembly.Module(bytes);
  const importCount = WebAssembly.Module.imports(mod).length;
  if (importCount !== 0) {
    return { ok: false, reason: "wasm-nonzero-imports", actualSha256, expectedSha256: entry.wasmSha256 };
  }
  return { ok: true, reason: "ok", actualSha256, expectedSha256: entry.wasmSha256, mod };
}

export function loadPinnedZeroImportWasm(name, manifestObj = MANIFEST, wasmBytesOverride = null) {
  const verified = verifyPinnedWasmBytes(name, manifestObj, wasmBytesOverride);
  if (!verified.ok) {
    throw new Error("fungi-schemas: " + verified.reason + " for " + String(name));
  }
  return Object.freeze(new WebAssembly.Instance(verified.mod).exports);
}

export const wasm = Object.freeze({
  policy: loadPinnedZeroImportWasm("schema_policy"),
});

export function callPolicy(fnName, ...args) {
  const fn = wasm.policy[fnName];
  if (typeof fn !== "function") {
    throw new Error("fungi-schemas: unknown policy export " + String(fnName));
  }
  for (let i = 0; i < args.length; i++) {
    if (!isSafeI32(args[i])) {
      throw new Error("fungi-schemas: non-i32 argument at index " + String(i) + " for " + String(fnName));
    }
  }
  try {
    return fn(...args);
  } finally {
    scrubInstanceMemory(wasm.policy);
  }
}

export const MANIFEST_SNAPSHOT = MANIFEST;
