// _wasm.mjs -- zero-import WASM loader and per-instance scratch staging for
// @galerina/fungi-helpers (packages/fungi/helpers).
// App-tier helper package: strictly pure, stateless, zero-capability. It performs no I/O other
// than reading its own bundled .wasm bytes at load time, holds no secrets, and enforces no
// authority. Every loaded module must declare zero WASM imports.

import { readFileSync } from "node:fs";

export const MAX_SLICE_BYTES = 65536;
export const MAX_UNITS = 32768;

export const MODULE_NAMES = Object.freeze(["app_k3_helpers", "app_bounds_helpers", "app_text_helpers"]);

// Compile one bundled module. Refuses any module that declares imports.
export function compileZeroImportModule(name) {
  if (!MODULE_NAMES.includes(name)) {
    throw new Error("fungi-helpers: unknown module " + String(name));
  }
  const url = new URL("../wasm/" + name + ".wasm", import.meta.url);
  const bytes = readFileSync(url);
  const mod = new WebAssembly.Module(bytes);
  const importCount = WebAssembly.Module.imports(mod).length;
  if (importCount !== 0) {
    throw new Error("fungi-helpers: " + name + " must have zero WASM imports (found " + importCount + ")");
  }
  return mod;
}

// Fresh instance with its own linear memory.
export function instantiateFresh(mod) {
  const inst = new WebAssembly.Instance(mod);
  const memory = inst.exports.memory;
  if (!(memory instanceof WebAssembly.Memory)) {
    throw new Error("fungi-helpers: module does not export its memory");
  }
  return { exports: inst.exports, memory };
}

export function memoryIsZero(memory) {
  const view = new Uint8Array(memory.buffer);
  for (let i = 0; i < view.length; i += 1) {
    if (view[i] !== 0) return false;
  }
  return true;
}

// Stage one UTF-16 string as big-endian code units at byte offset at.
// Returns the byte length written.
export function stageUtf16BE(view, at, str) {
  for (let i = 0; i < str.length; i += 1) {
    const c = str.charCodeAt(i);
    view[at + i * 2] = c >> 8;
    view[at + i * 2 + 1] = c & 0xff;
  }
  return str.length * 2;
}

export function scrub(view, from, to) {
  if (to > from) view.fill(0, from, to);
}
