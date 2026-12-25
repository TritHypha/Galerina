// index.mjs -- public host API of @galerina/fungi-helpers (packages/fungi/helpers).
// Standalone, app-facing helper package for apps built with .fungi. It is a sibling of
// packages/fungi/core/ and imports nothing from packages/fungi/core/.
// Strictly pure, stateless, zero-capability: no filesystem, network, or environment access at
// call time, no secrets, no authority or governance enforcement, no shared mutable state.
//
// createFungiHelpers() instantiates fresh WASM instances, each with its own linear memory, so
// two apps or two tenants never share WASM memory. The module-level convenience functions use
// one private default instance and scrub their scratch bytes to 0 in finally on every call.
//
// K3 convention: +1 verified proceed, 0 UNKNOWN withhold, -1 DENY.

import {
  compileZeroImportModule,
  instantiateFresh,
  memoryIsZero,
  stageUtf16BE,
  scrub,
  MAX_UNITS,
} from "./_wasm.mjs";

const K3_MODULE = compileZeroImportModule("app_k3_helpers");
const BOUNDS_MODULE = compileZeroImportModule("app_bounds_helpers");
const TEXT_MODULE = compileZeroImportModule("app_text_helpers");

const I32_MIN = -2147483648;
const I32_MAX = 2147483647;
const I64_MIN = -9223372036854775808n;
const I64_MAX = 9223372036854775807n;

function isI32(v) {
  return typeof v === "number" && Number.isInteger(v) && v >= I32_MIN && v <= I32_MAX;
}

function isI64Value(v) {
  if (typeof v === "bigint") return v >= I64_MIN && v <= I64_MAX;
  return typeof v === "number" && Number.isSafeInteger(v);
}

function toI64(v) {
  return typeof v === "bigint" ? v : BigInt(v);
}

// ---------------------------------------------------------------------------
// Null-prototype, insertion-ordered collections (no Set, no Map).
// Keys and values are held as entries and compared with SameValueZero, so prototype
// names such as __proto__, constructor, and toString are ordinary values.
// ---------------------------------------------------------------------------

function sameValueZero(a, b) {
  if (a === b) return true;
  return a !== a && b !== b;
}

function iterableItems(iterable) {
  if (iterable === undefined || iterable === null) return [];
  const iterator = iterable[Symbol.iterator];
  if (typeof iterator !== "function") {
    throw new TypeError("fungi-helpers: value is not iterable");
  }
  const out = [];
  for (const item of iterable) out.push(item);
  return out;
}

export function orderedSetSnapshot(iterable) {
  const out = [];
  for (const item of iterableItems(iterable)) {
    let seen = false;
    for (let i = 0; i < out.length; i += 1) {
      if (sameValueZero(out[i], item)) {
        seen = true;
        break;
      }
    }
    if (!seen) out.push(item);
  }
  return out;
}

function entryIndex(entries, key) {
  for (let i = 0; i < entries.length; i += 1) {
    if (sameValueZero(entries[i][0], key)) return i;
  }
  return -1;
}

// Iterable of [key, value] pairs. A repeated key keeps its first position and takes the last value.
export function orderedMapSnapshot(entries) {
  const out = [];
  for (const pair of iterableItems(entries)) {
    if (pair === null || (typeof pair !== "object" && typeof pair !== "function")) {
      throw new TypeError("fungi-helpers: map entry is not a key/value pair");
    }
    const key = pair[0];
    const value = pair[1];
    const at = entryIndex(out, key);
    if (at === -1) {
      out.push([key, value]);
    } else {
      out[at] = [key, value];
    }
  }
  return out;
}

export function createNullSet(iterable) {
  const items = orderedSetSnapshot(iterable);
  const api = Object.create(null);
  api.add = (value) => {
    if (entryIndexPairs(items, value) === -1) items.push(value);
    return api;
  };
  api.has = (value) => entryIndexPairs(items, value) !== -1;
  api.delete = (value) => {
    const at = entryIndexPairs(items, value);
    if (at === -1) return false;
    items.splice(at, 1);
    return true;
  };
  api.clear = () => {
    items.length = 0;
  };
  api.values = () => items.slice();
  api.size = () => items.length;
  return api;
}

function entryIndexPairs(items, value) {
  for (let i = 0; i < items.length; i += 1) {
    if (sameValueZero(items[i], value)) return i;
  }
  return -1;
}

export function createNullMap(entries) {
  const pairs = orderedMapSnapshot(entries);
  const api = Object.create(null);
  api.set = (key, value) => {
    const at = entryIndex(pairs, key);
    if (at === -1) {
      pairs.push([key, value]);
    } else {
      pairs[at] = [key, value];
    }
    return api;
  };
  api.get = (key) => {
    const at = entryIndex(pairs, key);
    if (at === -1) return undefined;
    return pairs[at][1];
  };
  api.has = (key) => entryIndex(pairs, key) !== -1;
  api.delete = (key) => {
    const at = entryIndex(pairs, key);
    if (at === -1) return false;
    pairs.splice(at, 1);
    return true;
  };
  api.clear = () => {
    pairs.length = 0;
  };
  api.keys = () => pairs.map((p) => p[0]);
  api.values = () => pairs.map((p) => p[1]);
  api.entries = () => pairs.map((p) => [p[0], p[1]]);
  api.size = () => pairs.length;
  return api;
}

// ---------------------------------------------------------------------------
// Per-caller helper instances
// ---------------------------------------------------------------------------

function makeTextApi(textInstance) {
  const ex = textInstance.exports;
  const memory = textInstance.memory;

  // Run fn with one staged string; scratch is scrubbed in finally.
  function withOne(str, fn, onBad) {
    if (typeof str !== "string") return onBad;
    if (str.length > MAX_UNITS) return onBad;
    const view = new Uint8Array(memory.buffer);
    const len = str.length * 2;
    stageUtf16BE(view, 0, str);
    try {
      return fn(ex, 0, len);
    } finally {
      scrub(view, 0, len);
    }
  }

  function withTwo(a, b, fn, onBad) {
    if (typeof a !== "string" || typeof b !== "string") return onBad;
    if (a.length + b.length > MAX_UNITS) return onBad;
    const view = new Uint8Array(memory.buffer);
    const lenA = stageUtf16BE(view, 0, a);
    const lenB = stageUtf16BE(view, lenA, b);
    try {
      return fn(ex, 0, lenA, lenA, lenB);
    } finally {
      scrub(view, 0, lenA + lenB);
    }
  }

  const api = Object.create(null);
  api.isJsWhitespaceUnit = (unit) => (isI32(unit) ? ex.isJsWhitespaceUnit(unit) : 0);
  api.trimStartUnit = (s) => withOne(s, (e, base, len) => e.trimStartUnit(base, len), -1);
  api.trimEndUnit = (s) => withOne(s, (e, base, len) => e.trimEndUnit(base, len), -1);
  api.isNonBlankTrimmedK3 = (s) => withOne(s, (e, base, len) => e.isNonBlankTrimmedK3(base, len), 0);
  api.trimJsWhitespace = (s) => {
    if (typeof s !== "string") return null;
    const start = api.trimStartUnit(s);
    const end = api.trimEndUnit(s);
    if (start < 0 || end < 0) return null;
    if (start >= end) return "";
    return s.slice(start, end);
  };
  api.equalsStagedK3 = (a, b) => withTwo(a, b, (e, ba, la, bb, lb) => e.equalsStagedK3(ba, la, bb, lb), 0);
  api.startsWithK3 = (s, prefix) => withTwo(s, prefix, (e, ba, la, bb, lb) => e.startsWithK3(ba, la, bb, lb), 0);
  api.endsWithK3 = (s, suffix) => withTwo(s, suffix, (e, ba, la, bb, lb) => e.endsWithK3(ba, la, bb, lb), 0);
  api.indexOfBounded = (hay, needle, maxScan = 32768) => {
    if (!isI32(maxScan)) return -3;
    return withTwo(hay, needle, (e, ba, la, bb, lb) => e.indexOfBounded(ba, la, bb, lb, maxScan), -3);
  };
  api.isAsciiIdentK3 = (s) => withOne(s, (e, base, len) => e.isAsciiIdentK3(base, len), 0);
  api.isSlugK3 = (s) => withOne(s, (e, base, len) => e.isSlugK3(base, len), 0);
  api.isHexK3 = (s, lowerOnly = false) => {
    let flag = 2;
    if (lowerOnly === true) flag = 1;
    if (lowerOnly === false) flag = 0;
    return withOne(s, (e, base, len) => e.isHexK3(base, len, flag), 0);
  };
  api.isDecimalDigitsK3 = (s) => withOne(s, (e, base, len) => e.isDecimalDigitsK3(base, len), 0);
  api.isSemverK3 = (s) => withOne(s, (e, base, len) => e.isSemverK3(base, len), 0);
  api.isSafePathSegmentK3 = (s) => withOne(s, (e, base, len) => e.isSafePathSegmentK3(base, len), 0);
  api.isSafeSingleLineK3 = (s) => withOne(s, (e, base, len) => e.isSafeSingleLineK3(base, len), 0);
  return api;
}

function makeK3Api(k3Instance) {
  const ex = k3Instance.exports;
  const api = Object.create(null);
  const one = (name) => (a) => (isI32(a) ? ex[name](a) : 0);
  const two = (name) => (a, b) => (isI32(a) && isI32(b) ? ex[name](a, b) : 0);
  const three = (name) => (a, b, c) => (isI32(a) && isI32(b) && isI32(c) ? ex[name](a, b, c) : 0);
  api.isBinaryFlag = one("isBinaryFlag");
  api.isValidK3 = one("isValidK3");
  api.notK3 = one("notK3");
  api.andK3 = two("andK3");
  api.orK3 = two("orK3");
  api.impliesK3 = two("impliesK3");
  api.all2K3 = two("all2K3");
  api.all3K3 = three("all3K3");
  api.any2K3 = two("any2K3");
  api.any3K3 = three("any3K3");
  api.boolToK3 = one("boolToK3");
  api.requireAllowK3 = (v) => (isI32(v) ? ex.requireAllowK3(v) : -1);
  api.coalesceUnknownK3 = two("coalesceUnknownK3");
  return api;
}

function makeBoundsApi(boundsInstance) {
  const ex = boundsInstance.exports;
  const api = Object.create(null);
  api.clampInt = (value, lo, hi) => {
    if (!isI32(value) || !isI32(lo) || !isI32(hi)) return null;
    return ex.clampInt(value, lo, hi);
  };
  api.inRangeIntK3 = (value, lo, hi) => {
    if (!isI32(value) || !isI32(lo) || !isI32(hi)) return 0;
    return ex.inRangeIntK3(value, lo, hi);
  };
  api.inRangeInt64K3 = (value, lo, hi) => {
    if (!isI64Value(value) || !isI64Value(lo) || !isI64Value(hi)) return 0;
    return ex.inRangeInt64K3(toI64(value), toI64(lo), toI64(hi));
  };
  api.checkedAddBoundedK3 = (a, b, lo, hi) => {
    if (!isI64Value(a) || !isI64Value(b) || !isI64Value(lo) || !isI64Value(hi)) return 0;
    return ex.checkedAddBoundedK3(toI64(a), toI64(b), toI64(lo), toI64(hi));
  };
  // Returns the sum when it is within [lo, hi]; otherwise null.
  api.checkedAddBounded = (a, b, lo, hi) => {
    if (api.checkedAddBoundedK3(a, b, lo, hi) !== 1) return null;
    return toI64(a) + toI64(b);
  };
  api.checkedSubBoundedK3 = (a, b, lo, hi) => {
    if (!isI64Value(a) || !isI64Value(b) || !isI64Value(lo) || !isI64Value(hi)) return 0;
    return ex.checkedSubBoundedK3(toI64(a), toI64(b), toI64(lo), toI64(hi));
  };
  api.checkedSubBounded = (a, b, lo, hi) => {
    if (api.checkedSubBoundedK3(a, b, lo, hi) !== 1) return null;
    return toI64(a) - toI64(b);
  };
  api.validSliceRangeK3 = (start, length, total) => {
    if (!isI64Value(start) || !isI64Value(length) || !isI64Value(total)) return 0;
    return ex.validSliceRangeK3(toI64(start), toI64(length), toI64(total));
  };
  api.windowEnd = (start, width, len) => {
    if (!isI32(start) || !isI32(width) || !isI32(len)) return null;
    return ex.windowEnd(start, width, len);
  };
  api.nextWindowStart = (start, width, len) => {
    if (!isI32(start) || !isI32(width) || !isI32(len)) return null;
    return ex.nextWindowStart(start, width, len);
  };
  api.percentToBpsK3 = (percent) => {
    if (!isI32(percent)) return -1;
    return ex.percentToBpsK3(percent);
  };
  return api;
}

export function createFungiHelpers() {
  const k3Instance = instantiateFresh(K3_MODULE);
  const boundsInstance = instantiateFresh(BOUNDS_MODULE);
  const textInstance = instantiateFresh(TEXT_MODULE);
  const helpers = Object.create(null);
  helpers.k3 = Object.freeze(makeK3Api(k3Instance));
  helpers.bounds = Object.freeze(makeBoundsApi(boundsInstance));
  helpers.text = Object.freeze(makeTextApi(textInstance));
  helpers.memories = Object.freeze({
    k3: k3Instance.memory,
    bounds: boundsInstance.memory,
    text: textInstance.memory,
  });
  helpers.scratchIsZero = () =>
    memoryIsZero(k3Instance.memory) && memoryIsZero(boundsInstance.memory) && memoryIsZero(textInstance.memory);
  helpers.createNullSet = createNullSet;
  helpers.createNullMap = createNullMap;
  helpers.orderedSetSnapshot = orderedSetSnapshot;
  helpers.orderedMapSnapshot = orderedMapSnapshot;
  return Object.freeze(helpers);
}

const DEFAULTS = createFungiHelpers();

export const k3 = DEFAULTS.k3;
export const bounds = DEFAULTS.bounds;
export const text = DEFAULTS.text;
export const defaultMemories = DEFAULTS.memories;
export function defaultScratchIsZero() {
  return DEFAULTS.scratchIsZero();
}

export const collections = Object.freeze({
  orderedSetSnapshot,
  orderedMapSnapshot,
  createNullSet,
  createNullMap,
});
