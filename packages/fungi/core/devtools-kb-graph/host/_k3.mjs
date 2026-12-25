// _k3.mjs - Zero-import WASM policy loader, UTF-16 linear-memory helpers, and
// Set/Map-free null-prototype collections for @galerina/devtools-kb-graph.
// Shared loader, K3 boundary guards, scratch-memory scrubbing, lone-surrogate-safe
// string equality, full ECMAScript trim, and Set-semantics snapshots come from
// @galerina/core-helpers (../../core-helpers/host/index.mjs).

import {
  loadZeroImportWasm,
  b,
  isSafeI64,
  toI64,
  stringsEqualK3,
  trimJsWhitespace,
  hasLoneSurrogate,
  setSnapshot,
  snapshotHas,
  MAX_SLICE,
  k3,
  bounds,
} from "../../core-helpers/host/index.mjs";

export {
  b,
  isSafeI64,
  toI64,
  stringsEqualK3,
  trimJsWhitespace,
  hasLoneSurrogate,
  setSnapshot,
  snapshotHas,
  MAX_SLICE,
  k3,
  bounds,
};

export const policy = loadZeroImportWasm(new URL("../wasm/devtools_kb_graph_policy.wasm", import.meta.url));
export const maskPolicy = loadZeroImportWasm(new URL("../wasm/kb_graph_mask_policy.wasm", import.meta.url));
export const scanPolicy = loadZeroImportWasm(new URL("../wasm/kb_graph_scan_policy.wasm", import.meta.url));
export const redactPolicy = loadZeroImportWasm(new URL("../wasm/kb_graph_redact_policy.wasm", import.meta.url));

export const wasmModules = Object.freeze({
  policy,
  maskPolicy,
  scanPolicy,
  redactPolicy,
});
export const wasm = wasmModules;

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
export function k3if(condition) {
  return policy.conditionVerdictK3(b(Boolean(condition))) === 1;
}

export function trimStr(value) {
  const trimmed = trimJsWhitespace(value);
  return trimmed === null ? value.trim() : trimmed;
}

// ---- Null-prototype string set (Set/Map-free, 0 Object.prototype leaks) ----

export function createStringSet(items) {
  const table = Object.create(null);
  const list = [];
  const api = {
    has(key) {
      return typeof key === "string" && Object.prototype.hasOwnProperty.call(table, key);
    },
    add(key) {
      if (!api.has(key)) {
        table[key] = true;
        list.push(key);
      }
      return api;
    },
    get size() {
      return list.length;
    },
    toArray() {
      return list.slice();
    },
  };
  if (items !== undefined && items !== null) {
    for (const item of items) api.add(item);
  }
  return api;
}

// ---- Dynamic UTF-16 linear-memory staging (scrubbed immediately after every call) ----

const MAX_UTF16_UNITS = 67108864;
const WASM_PAGE_BYTES = 65536;

function ensureCapacity(memory, byteLen) {
  if (byteLen <= memory.buffer.byteLength) return true;
  const extraPages = Math.ceil((byteLen - memory.buffer.byteLength) / WASM_PAGE_BYTES);
  memory.grow(extraPages);
  return byteLen <= memory.buffer.byteLength;
}

function writeUtf16(mem, str) {
  for (let i = 0; i < str.length; i += 1) {
    const cu = str.charCodeAt(i);
    const off = i << 1;
    mem[off] = cu & 0xff;
    mem[off + 1] = (cu >>> 8) & 0xff;
  }
}

export function withUtf16(mod, str, fn) {
  const len = str.length;
  if (len > MAX_UTF16_UNITS) {
    throw new RangeError("staged string exceeds 67108864 UTF-16 code units");
  }
  const byteLen = len << 1;
  ensureCapacity(mod.memory, byteLen);
  const mem = new Uint8Array(mod.memory.buffer);
  if (len > 0) writeUtf16(mem, str);
  try {
    return fn(0, len);
  } finally {
    if (byteLen > 0) mem.fill(0, 0, byteLen);
  }
}

// ---- Policy wrappers ----

export function isRawDocPath(docPath) {
  return withUtf16(policy, docPath, (base, len) => policy.isRawDocPathK3(base, len)) === 1;
}

export function layerOrderCode(layer) {
  if (typeof layer !== "string") return 99;
  return withUtf16(policy, layer, (base, len) => policy.layerCode(base, len));
}

export function shouldSkipDirEntry(name, isDir) {
  return withUtf16(policy, name, (base, len) => policy.skipEntryK3(base, len, b(isDir))) === 1;
}

export function endsWithMd(name) {
  return withUtf16(policy, name, (base, len) => policy.endsWithMdK3(base, len)) === 1;
}

export function isExternalUrl(target) {
  return withUtf16(policy, target, (base, len) => policy.isExternalUrlK3(base, len)) === 1;
}

export function pluralSuffix(count) {
  const valid = isSafeI64(count);
  return policy.pluralSuffixFlag(b(valid), toI64(count)) === 1 ? "s" : "";
}

export function isDocStale(ageMs, thresholdMs) {
  const valid = isSafeI64(ageMs) && isSafeI64(thresholdMs);
  return policy.isDocStaleK3(b(valid), toI64(ageMs), toI64(thresholdMs)) === 1;
}

export function replaceAllMatchesWasm(mod, str, nextStartFn, endFn, replacement) {
  return withUtf16(mod, str, (base, len) => {
    let pos = 0;
    let first = nextStartFn(base, len, 0);
    if (first < 0) return str;
    const parts = [];
    while (first >= 0) {
      const end = endFn(base, len, first);
      if (end <= first) {
        pos = first + 1;
        first = nextStartFn(base, len, pos);
        continue;
      }
      if (first > pos) parts.push(str.slice(pos, first));
      parts.push(typeof replacement === "function" ? replacement(str, first, end) : replacement);
      pos = end;
      first = nextStartFn(base, len, pos);
    }
    if (pos < len) parts.push(str.slice(pos));
    return parts.join("");
  });
}
