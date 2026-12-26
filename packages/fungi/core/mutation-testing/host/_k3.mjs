// _k3.mjs — zero-import WASM loader with SHA-256 manifest pinning and linear-memory zero-scrubbing.
// Zero packages-ts imports, zero JS regexes, zero Set/Map.

import crypto from "node:crypto";
import fs from "node:fs";

const MANIFEST_URL = new URL("../wasm/build-manifest.json", import.meta.url);
const MANIFEST = Object.freeze(JSON.parse(fs.readFileSync(MANIFEST_URL, "utf8")));

export const I32_MIN = -2147483648;
export const I32_MAX = 2147483647;

export function b(cond) {
  return cond ? 1 : 0;
}

export function isSafeI32(value) {
  return typeof value === "number" && Number.isInteger(value) && !Object.is(value, -0) && value >= I32_MIN && value <= I32_MAX;
}

export function sha256Hex(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

export function scrubInstanceMemory(exportsObj) {
  if (exportsObj && exportsObj.memory instanceof WebAssembly.Memory) {
    new Uint8Array(exportsObj.memory.buffer).fill(0);
  }
}

export function loadPinnedZeroImportWasm(name) {
  const entry = MANIFEST.modules && MANIFEST.modules[name];
  if (!entry || typeof entry.wasmSha256 !== "string") {
    throw new Error("mutation-testing: missing manifest entry for " + String(name));
  }
  const url = new URL("../wasm/" + name + ".wasm", import.meta.url);
  const bytes = fs.readFileSync(url);
  const actualSha = sha256Hex(bytes);
  if (actualSha !== entry.wasmSha256) {
    throw new Error("mutation-testing: SHA-256 pin mismatch for " + name + ".wasm");
  }
  const mod = new WebAssembly.Module(bytes);
  const importCount = WebAssembly.Module.imports(mod).length;
  if (importCount !== 0) {
    throw new Error("mutation-testing: " + name + ".wasm must have zero imports (found " + importCount + ")");
  }
  return Object.freeze(new WebAssembly.Instance(mod).exports);
}

export const wasm = Object.freeze({
  observations: loadPinnedZeroImportWasm("observations"),
  policy: loadPinnedZeroImportWasm("mutation_policy"),
});

export function callPolicy(fnName, ...args) {
  const fn = wasm.policy[fnName];
  if (typeof fn !== "function") {
    throw new Error("mutation-testing: unknown policy export " + String(fnName));
  }
  try {
    return fn(...args);
  } finally {
    scrubInstanceMemory(wasm.policy);
  }
}

export function callObservations(fnName, ...args) {
  const fn = wasm.observations[fnName];
  if (typeof fn !== "function") {
    throw new Error("mutation-testing: unknown observations export " + String(fnName));
  }
  try {
    return fn(...args);
  } finally {
    scrubInstanceMemory(wasm.observations);
  }
}

export const MANIFEST_SNAPSHOT = MANIFEST;
