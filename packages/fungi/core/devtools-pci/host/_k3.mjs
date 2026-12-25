// _k3.mjs - Zero-import WASM policy loader, UTF-16 linear-memory helpers, and
// Set/Map-free null-prototype collections for @galerina/devtools-pci.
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

export const policy = loadZeroImportWasm(new URL("../wasm/devtools_pci_policy.wasm", import.meta.url));
export const textPolicy = loadZeroImportWasm(new URL("../wasm/pci_text_policy.wasm", import.meta.url));
export const ledgerPolicy = loadZeroImportWasm(new URL("../wasm/pci_ledger_policy.wasm", import.meta.url));

export const wasmModules = Object.freeze({ policy, textPolicy, ledgerPolicy });
export const wasm = wasmModules;

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
export function k3if(condition) {
  return policy.conditionVerdictK3(b(Boolean(condition))) === 1;
}

export function trimStr(value) {
  const trimmed = trimJsWhitespace(value);
  if (trimmed === null) return value.trim();
  return trimmed;
}

// ---- Null-prototype insertion-ordered set (Set/Map-free, 0 prototype leaks) ----

export function createOrderedSet(items) {
  const table = Object.create(null);
  const list = [];
  const api = {
    has(key) {
      return Object.prototype.hasOwnProperty.call(table, key);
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

// ---- UTF-16 linear-memory staging (scratch scrubbed immediately after every call) ----

const MAX_UTF16_UNITS = 67108864;
const WASM_PAGE_BYTES = 65536;

function ensureCapacity(memory, byteLen) {
  if (byteLen <= memory.buffer.byteLength) return true;
  const extraPages = Math.ceil((byteLen - memory.buffer.byteLength) / WASM_PAGE_BYTES);
  memory.grow(extraPages);
  return byteLen <= memory.buffer.byteLength;
}

function writeUtf16At(mem, str, unitOffset) {
  for (let i = 0; i < str.length; i += 1) {
    const cu = str.charCodeAt(i);
    const off = (unitOffset + i) << 1;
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
  if (len > 0) writeUtf16At(mem, str, 0);
  try {
    return fn(0, len);
  } finally {
    if (byteLen > 0) mem.fill(0, 0, byteLen);
  }
}

// Needle staged first, haystack immediately after it.
export function withNeedleHay(mod, needle, hay, fn) {
  const nLen = needle.length;
  const hLen = hay.length;
  if (nLen + hLen > MAX_UTF16_UNITS) {
    throw new RangeError("staged strings exceed 67108864 UTF-16 code units");
  }
  const byteLen = (nLen + hLen) << 1;
  ensureCapacity(mod.memory, byteLen);
  const mem = new Uint8Array(mod.memory.buffer);
  if (nLen > 0) writeUtf16At(mem, needle, 0);
  if (hLen > 0) writeUtf16At(mem, hay, nLen);
  try {
    return fn(nLen, hLen);
  } finally {
    if (byteLen > 0) mem.fill(0, 0, byteLen);
  }
}

const T = textPolicy;

export function containsCardKeyword(lower) {
  return withUtf16(T, lower, (base, len) => T.containsCardKeywordK3(base, len)) === 1;
}
export function containsCardKwId(lower, id) {
  return withUtf16(T, lower, (base, len) => T.containsCardKwIdK3(base, len, id)) === 1;
}
export function containsPanLike(lower) {
  return withUtf16(T, lower, (base, len) => T.containsPanLikeK3(base, len)) === 1;
}
export function containsPaymentKeyword(lower) {
  return withUtf16(T, lower, (base, len) => T.containsPaymentKeywordK3(base, len)) === 1;
}
export function containsPaymentType(text) {
  return withUtf16(T, text, (base, len) => T.containsPaymentTypeK3(base, len)) === 1;
}
export function bindingSliceEnd(declValue) {
  return withUtf16(T, declValue, (base, len) => T.bindingSliceEnd(base, len));
}
export function isFlowNameIdent(name) {
  if (name.length === 0) return false;
  return withUtf16(T, name, (base, len) => T.isFlowNameIdentK3(base, len)) === 1;
}
export function findFlowDeclStart(name, source) {
  if (name.length > 32768) return findFlowDeclStartLong(name, source);
  return withNeedleHay(T, name, source, (nLen, hLen) => T.findFlowDeclStart(nLen, hLen, nLen));
}
export function authorityBody(source) {
  return withUtf16(T, source, (base, len) => {
    const s = T.authorityCapture(base, len);
    if (s < 0) return null;
    const e = T.authorityCaptureEnd(base, len);
    return source.slice(s, e);
  });
}
export function hasTargetTls(lower) {
  return withUtf16(T, lower, (base, len) => T.hasTargetTlsK3(base, len)) === 1;
}
export function gatePrefix(lower) {
  return withUtf16(T, lower, (base, len) => T.gatePrefixK3(base, len)) === 1;
}
export function gateDotContains(lower) {
  return withUtf16(T, lower, (base, len) => T.gateDotContainsK3(base, len)) === 1;
}

function hostContains(hay, needle) {
  outer: for (let i = 0; i + needle.length <= hay.length; i += 1) {
    for (let k = 0; k < needle.length; k += 1) {
      if (hay.charCodeAt(i + k) !== needle.charCodeAt(k)) continue outer;
    }
    return true;
  }
  return false;
}

export function includesStr(hay, needle) {
  if (typeof hay !== "string" || typeof needle !== "string") return hay.includes(needle);
  if (needle.length === 0) return true;
  if (needle.length > 32768) return hostContains(hay, needle);
  return withNeedleHay(T, needle, hay, (nLen, hLen) => T.containsStagedNeedleK3(nLen, hLen)) === 1;
}
export function startsWithStr(hay, needle) {
  if (typeof hay !== "string") return hay.startsWith(needle);
  if (needle.length === 0) return true;
  if (needle.length > 32768) return hostContains(hay.slice(0, needle.length), needle) && hay.length >= needle.length;
  return withNeedleHay(T, needle, hay, (nLen, hLen) => T.startsWithStagedNeedleK3(nLen, hLen)) === 1;
}
export function endsWithStr(hay, needle) {
  if (typeof hay !== "string") return hay.endsWith(needle);
  if (needle.length === 0) return true;
  if (needle.length > 32768) return hay.length >= needle.length && hostContains(hay.slice(hay.length - needle.length), needle);
  return withNeedleHay(T, needle, hay, (nLen, hLen) => T.endsWithStagedNeedleK3(nLen, hLen)) === 1;
}

export function ledgerAllowToken(lowerTrimmed) {
  let verdict = -1;
  withUtf16(ledgerPolicy, lowerTrimmed, (base, len) => {
    verdict = ledgerPolicy.ledgerAllowTokenK3(len);
    return verdict;
  });
  return verdict === 1;
}

// Code-unit classification used by the brace-span scan (replaces /\\s/ and /[A-Za-z_]/).
export function isSpaceUnit(cu) {
  if (typeof cu !== "number" || !Number.isInteger(cu)) return false;
  return T.isSpaceCu(cu) === 1;
}
export function isIdentStartUnit(cu) {
  if (typeof cu !== "number" || !Number.isInteger(cu)) return false;
  return T.isIdentStartCu(cu) === 1;
}

function findFlowDeclStartLong(name, source) {
  for (let s = 0; s < source.length; s += 1) {
    if (matchDeclAt(source, s, name)) return s;
  }
  return -1;
}
function isSpaceAt(source, i) {
  return i < source.length && isSpaceUnit(source.charCodeAt(i));
}
function skipWs(source, i) {
  while (i < source.length && isSpaceUnit(source.charCodeAt(i))) i += 1;
  return i;
}
function wordAt(source, i, word) {
  if (i + word.length > source.length) return false;
  for (let k = 0; k < word.length; k += 1) if (source.charCodeAt(i + k) !== word.charCodeAt(k)) return false;
  return true;
}
function tailAt(source, flowPos, name) {
  if (!wordAt(source, flowPos, "flow")) return false;
  const after = flowPos + 4;
  if (!isSpaceAt(source, after)) return false;
  const j = skipWs(source, after);
  if (!wordAt(source, j, name)) return false;
  const k = skipWs(source, j + name.length);
  return k < source.length && source.charCodeAt(k) === 40;
}
function matchDeclAt(source, s, name) {
  if (tailAt(source, s, name)) return true;
  for (const p of ["secure", "guarded", "pure"]) {
    if (wordAt(source, s, p) && isSpaceAt(source, s + p.length)) {
      return tailAt(source, skipWs(source, s + p.length), name);
    }
  }
  return false;
}
