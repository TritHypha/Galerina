// _k3.mjs - Zero-import WASM policy loader, UTF-16 scratch-memory helpers,
// and Set/Map-free null-prototype collections for @galerina/devtools-benchmarks.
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

const MAX_UTF16_UNITS = 32768;
const PAGE_B_OFFSET = 65536;

export const policy = loadZeroImportWasm(new URL("../wasm/devtools_benchmarks_policy.wasm", import.meta.url));
export const textPolicy = loadZeroImportWasm(new URL("../wasm/devtools_benchmarks_text_policy.wasm", import.meta.url));

export const wasm = Object.freeze({ policy, textPolicy });
export const wasmModules = wasm;

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
export function k3if(condition) {
  return policy.conditionVerdictK3(b(Boolean(condition))) === 1;
}

function writeUtf16(mem, byteOffset, str) {
  const n = str.length;
  for (let i = 0; i < n; i += 1) {
    const cu = str.charCodeAt(i);
    const off = byteOffset + (i << 1);
    mem[off] = cu & 0xff;
    mem[off + 1] = (cu >>> 8) & 0xff;
  }
}

function withUtf16A(str, fn) {
  if (typeof str !== "string") return -1;
  const len = str.length;
  if (len > MAX_UTF16_UNITS) return -1;
  const mem = new Uint8Array(textPolicy.memory.buffer);
  const byteLen = len << 1;
  if (byteLen > PAGE_B_OFFSET || byteLen > mem.length) return -1;
  if (len > 0) writeUtf16(mem, 0, str);
  try {
    return fn(0, len);
  } finally {
    if (byteLen > 0) mem.fill(0, 0, byteLen);
  }
}

function withUtf16AB(strA, strB, fn) {
  if (typeof strA !== "string" || typeof strB !== "string") return -1;
  const lenA = strA.length;
  const lenB = strB.length;
  if (lenA > MAX_UTF16_UNITS || lenB > MAX_UTF16_UNITS) return -1;
  const mem = new Uint8Array(textPolicy.memory.buffer);
  const bytesA = lenA << 1;
  const bytesB = lenB << 1;
  if (PAGE_B_OFFSET + bytesB > mem.length) return -1;
  if (lenA > 0) writeUtf16(mem, 0, strA);
  if (lenB > 0) writeUtf16(mem, PAGE_B_OFFSET, strB);
  try {
    return fn(0, lenA, lenB);
  } finally {
    if (bytesA > 0) mem.fill(0, 0, bytesA);
    if (bytesB > 0) mem.fill(0, PAGE_B_OFFSET, PAGE_B_OFFSET + bytesB);
  }
}

// ---- WASM-backed pattern validators (0 JS RegExp) ----

export function isLowerHexExact(str, n) {
  if (typeof str !== "string" || str.length !== n) return false;
  return withUtf16A(str, (base, len) => textPolicy.lowerHexExactK3(base, len, n)) === 1;
}

export function isSha256PrefixedHex(str, n = 64) {
  if (typeof str !== "string" || str.length !== n + 7) return false;
  return withUtf16A(str, (base, len) => textPolicy.sha256PrefixedHexK3(base, len, n)) === 1;
}

export function isUtcStamp(str) {
  if (typeof str !== "string" || str.length !== 24) return false;
  return withUtf16A(str, (base, len) => textPolicy.utcStampK3(base, len)) === 1;
}

export function isRunFileName(str) {
  if (typeof str !== "string" || str.length !== 28) return false;
  return withUtf16A(str, (base, len) => textPolicy.runFileNameK3(base, len)) === 1;
}

export function isFullSuiteFileName(str) {
  if (typeof str !== "string" || str.length < 16) return false;
  if (str.length <= MAX_UTF16_UNITS) {
    return withUtf16A(str, (base, len) => textPolicy.fullSuiteFileNameK3(base, len)) === 1;
  }
  if (!str.startsWith("full-suite-") || !str.endsWith(".json")) return false;
  for (let i = 11; i < str.length - 5; i += 1) {
    if (textPolicy.isLineTerminatorCu(str.charCodeAt(i)) === 1) return false;
  }
  return true;
}

export function isArchiveName(str) {
  if (typeof str !== "string" || str.length < 12) return false;
  return withUtf16A(str, (base, len) => textPolicy.archiveNameK3(base, len)) === 1;
}

export function isToken(str) {
  if (typeof str !== "string" || str.length < 1) return false;
  return withUtf16A(str, (base, len) => textPolicy.tokenK3(base, len)) === 1;
}

export function isSuitePath(str) {
  if (typeof str !== "string" || str.length < 10) return false;
  return withUtf16A(str, (base, len) => textPolicy.suitePathK3(base, len)) === 1;
}

export function isSourcePath(str) {
  if (typeof str !== "string" || str.length < 9) return false;
  return withUtf16A(str, (base, len) => textPolicy.sourcePathK3(base, len)) === 1;
}

export function isPythonCommand(str) {
  if (typeof str !== "string" || str.length < 6) return false;
  return withUtf16A(str, (base, len) => textPolicy.pythonCommandK3(base, len)) === 1;
}

export function endsWithExeIgnoreCase(str) {
  if (typeof str !== "string" || str.length < 4) return false;
  const tail = str.length <= MAX_UTF16_UNITS ? str : str.slice(-4);
  return withUtf16A(tail, (base, len) => textPolicy.endsWithExeIgnoreCaseK3(base, len)) === 1;
}

export function hasWindowsAppsSegment(str) {
  if (typeof str !== "string" || str.length < 11) return false;
  if (str.length <= MAX_UTF16_UNITS) {
    return withUtf16A(str, (base, len) => textPolicy.windowsAppsSegmentK3(base, len)) === 1;
  }
  const step = MAX_UTF16_UNITS - 16;
  for (let off = 0; off < str.length; off += step) {
    const chunk = str.slice(off, off + MAX_UTF16_UNITS);
    if (withUtf16A(chunk, (base, len) => textPolicy.windowsAppsSegmentK3(base, len)) === 1) return true;
    if (off + MAX_UTF16_UNITS >= str.length) break;
  }
  return false;
}

export function isHeadingLine(str) {
  if (typeof str !== "string" || str.length < 3) return false;
  const head = str.length <= MAX_UTF16_UNITS ? str : str.slice(0, 8);
  return withUtf16A(head, (base, len) => textPolicy.headingLineK3(base, len)) === 1;
}

export function isSectionHeading(line, name) {
  if (typeof line !== "string" || typeof name !== "string") return false;
  if (line.length <= MAX_UTF16_UNITS && name.length <= MAX_UTF16_UNITS) {
    return withUtf16AB(line, name, (baseA, lenA, lenB) => textPolicy.sectionHeadingK3(baseA, lenA, lenB)) === 1;
  }
  return false;
}

export function hasNativeColumnHeader(str) {
  if (typeof str !== "string" || str.length < 3) return false;
  if (str.length <= MAX_UTF16_UNITS) {
    return withUtf16A(str, (base, len) => textPolicy.nativeColumnHeaderK3(base, len)) === 1;
  }
  const step = MAX_UTF16_UNITS - 16;
  for (let off = 0; off < str.length; off += step) {
    const chunk = str.slice(off, off + MAX_UTF16_UNITS);
    if (withUtf16A(chunk, (base, len) => textPolicy.nativeColumnHeaderK3(base, len)) === 1) return true;
    if (off + MAX_UTF16_UNITS >= str.length) break;
  }
  return false;
}

export function hasBytesPerOp(str) {
  if (typeof str !== "string" || str.length < 4) return false;
  if (str.length <= MAX_UTF16_UNITS) {
    return withUtf16A(str, (base, len) => textPolicy.bytesPerOpK3(base, len)) === 1;
  }
  const step = MAX_UTF16_UNITS - 64;
  for (let off = 0; off < str.length; off += step) {
    const chunk = str.slice(off, off + MAX_UTF16_UNITS);
    if (withUtf16A(chunk, (base, len) => textPolicy.bytesPerOpK3(base, len)) === 1) return true;
    if (off + MAX_UTF16_UNITS >= str.length) break;
  }
  return false;
}

export function hasSourceExtension(str) {
  if (typeof str !== "string" || str.length < 2) return false;
  const tail = str.length <= MAX_UTF16_UNITS ? str : str.slice(-8);
  return withUtf16A(tail, (base, len) => textPolicy.sourceExtensionK3(base, len)) === 1;
}

export function stripDoctypeTitlePrefix(html, replacement) {
  if (typeof html !== "string") return html;
  const head = html.length <= MAX_UTF16_UNITS ? html : html.slice(0, MAX_UTF16_UNITS);
  const matchLen = withUtf16A(head, (base, len) => textPolicy.doctypePrefixLength(base, len));
  if (matchLen < 0) return html;
  return replacement + html.slice(matchLen);
}

export function extractWebGpuName(str) {
  if (typeof str !== "string" || str.length < 8) return null;
  const slice = str.length <= MAX_UTF16_UNITS ? str : str.slice(0, MAX_UTF16_UNITS);
  const packed = withUtf16A(slice, (base, len) => textPolicy.webGpuNamePack(base, len));
  if (packed < 0) return null;
  const start = Math.floor(packed / 40000);
  const end = packed % 40000;
  return trimJsWhitespace(slice.slice(start, end));
}

export function stripTrailingSlashS(str) {
  if (typeof str !== "string" || str.length < 2) return str;
  const tail = str.length <= MAX_UTF16_UNITS ? str : str.slice(-4);
  if (withUtf16A(tail, (base, len) => textPolicy.endsWithSlashSK3(base, len)) === 1) {
    return str.slice(0, -2);
  }
  return str;
}

export function countSubstring(haystack, needle) {
  if (typeof haystack !== "string" || typeof needle !== "string" || needle.length === 0) return 0;
  if (haystack.length <= MAX_UTF16_UNITS && needle.length <= MAX_UTF16_UNITS) {
    return withUtf16AB(haystack, needle, (baseA, lenA, lenB) => textPolicy.countUnits(baseA, lenA, lenB, 0));
  }
  let count = 0;
  let pos = 0;
  while (pos <= haystack.length - needle.length) {
    const idx = haystack.indexOf(needle, pos);
    if (idx < 0) break;
    count += 1;
    pos = idx + needle.length;
  }
  return count;
}

export function countTrapOrInv(str) {
  return countSubstring(str, "FUNGI-INV") + countSubstring(str, "trap");
}

export function countWordBounded(haystack, word) {
  if (typeof haystack !== "string" || typeof word !== "string" || word.length === 0) return 0;
  if (haystack.length <= MAX_UTF16_UNITS && word.length <= MAX_UTF16_UNITS) {
    return withUtf16AB(haystack, word, (baseA, lenA, lenB) => textPolicy.countWordBoundedUnits(baseA, lenA, lenB));
  }
  let total = 0;
  let pos = 0;
  while (pos < haystack.length) {
    let end = Math.min(pos + MAX_UTF16_UNITS, haystack.length);
    if (end < haystack.length) {
      while (end > pos && textPolicy.isWordCu(haystack.charCodeAt(end - 1)) === 1) end -= 1;
      if (end === pos) end = Math.min(pos + MAX_UTF16_UNITS, haystack.length);
    }
    const chunk = haystack.slice(pos, end);
    total += withUtf16AB(chunk, word, (baseA, lenA, lenB) => textPolicy.countWordBoundedUnits(baseA, lenA, lenB));
    pos = end;
  }
  return total;
}

export function isSpaceChar(ch) {
  if (typeof ch !== "string" || ch.length === 0) return false;
  return textPolicy.isSpaceK3(ch.charCodeAt(0)) === 1;
}

export function splitLinesCrLf(str) {
  if (typeof str !== "string") return [];
  const out = [];
  let start = 0;
  let i = 0;
  const n = str.length;
  while (i < n) {
    const c = str.charCodeAt(i);
    if (textPolicy.isCrCu(c) === 1 && i + 1 < n && textPolicy.isLfCu(str.charCodeAt(i + 1)) === 1) {
      out.push(str.slice(start, i));
      i += 2;
      start = i;
      continue;
    }
    if (textPolicy.isLfCu(c) === 1) {
      out.push(str.slice(start, i));
      i += 1;
      start = i;
      continue;
    }
    i += 1;
  }
  out.push(str.slice(start));
  return out;
}

export function normalizeReportText(s) {
  const raw = String(s);
  const lines = splitLinesCrLf(raw);
  const trimmedLines = lines.map((line) => {
    let end = line.length;
    while (end > 0 && textPolicy.isSpaceOrTabCu(line.charCodeAt(end - 1)) === 1) {
      end -= 1;
    }
    return end === line.length ? line : line.slice(0, end);
  });
  let joined = trimmedLines.join("\n");
  let end = joined.length;
  while (end > 0 && textPolicy.isLfCu(joined.charCodeAt(end - 1)) === 1) {
    end -= 1;
  }
  if (end < joined.length) {
    joined = joined.slice(0, end) + "\n";
  }
  return joined;
}

export function escapeHtmlAttr(s) {
  const raw = String(s);
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const k = textPolicy.htmlEscapeKind(raw.charCodeAt(i));
    if (k === 1) out += "&amp;";
    else if (k === 2) out += "&lt;";
    else if (k === 3) out += "&gt;";
    else if (k === 4) out += "&quot;";
    else out += raw[i];
  }
  return out;
}

export function escapeHtmlText(s) {
  const raw = String(s);
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const k = textPolicy.htmlEscapeKind(raw.charCodeAt(i));
    if (k === 1) out += "&amp;";
    else if (k === 2) out += "&lt;";
    else if (k === 3) out += "&gt;";
    else out += raw[i];
  }
  return out;
}

// ---- Null-prototype lookup tables (Set/Map-free, 0 Object.prototype leaks) ----

export function createNullTable(entries) {
  const tbl = Object.create(null);
  if (entries) {
    for (const [k, v] of entries) tbl[String(k)] = v;
  }
  return tbl;
}

export function tableHas(tbl, key) {
  return Object.prototype.hasOwnProperty.call(tbl, String(key));
}

export function tableGet(tbl, key) {
  const k = String(key);
  return Object.prototype.hasOwnProperty.call(tbl, k) ? tbl[k] : undefined;
}

export function tableSet(tbl, key, value) {
  tbl[String(key)] = value;
  return tbl;
}

export function createStringSet(items) {
  const tbl = Object.create(null);
  if (items) {
    for (const item of items) tbl[String(item)] = true;
  }
  return tbl;
}

export function stringSetHas(setObj, item) {
  return typeof item === "string" && Object.prototype.hasOwnProperty.call(setObj, item);
}

export function stringSetAdd(setObj, item) {
  setObj[String(item)] = true;
  return setObj;
}

export function stringSetValues(setObj) {
  return Object.keys(setObj);
}

export function uniqueStrings(items) {
  const tbl = createStringSet(items);
  return Object.keys(tbl);
}

// ---- Null-prototype Set/Map-free collections (Set/Map-free, 0 Object.prototype leaks) ----

export function createStringTable(entries) {
  const store = Object.create(null);
  let count = 0;
  const api = {
    has(key) {
      return typeof key === "string" && Object.prototype.hasOwnProperty.call(store, key);
    },
    get(key) {
      if (typeof key !== "string") return undefined;
      return Object.prototype.hasOwnProperty.call(store, key) ? store[key] : undefined;
    },
    set(key, value) {
      const k = String(key);
      if (!Object.prototype.hasOwnProperty.call(store, k)) count += 1;
      store[k] = value;
      return api;
    },
    get size() {
      return count;
    },
    keys() {
      return Object.keys(store)[Symbol.iterator]();
    },
    values() {
      return Object.keys(store).map((k) => store[k])[Symbol.iterator]();
    },
    entries() {
      return Object.keys(store).map((k) => [k, store[k]])[Symbol.iterator]();
    },
    [Symbol.iterator]() {
      return api.entries();
    },
  };
  if (entries) {
    for (const [k, v] of entries) api.set(k, v);
  }
  return api;
}

export function createStringSetObj(items) {
  const store = Object.create(null);
  let count = 0;
  const api = {
    has(item) {
      return typeof item === "string" && Object.prototype.hasOwnProperty.call(store, item);
    },
    add(item) {
      const k = String(item);
      if (!Object.prototype.hasOwnProperty.call(store, k)) {
        store[k] = true;
        count += 1;
      }
      return api;
    },
    get size() {
      return count;
    },
    values() {
      return Object.keys(store)[Symbol.iterator]();
    },
    [Symbol.iterator]() {
      return Object.keys(store)[Symbol.iterator]();
    },
  };
  if (items) {
    for (const item of items) api.add(item);
  }
  return api;
}
