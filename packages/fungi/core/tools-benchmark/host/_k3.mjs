// _k3.mjs - Zero-import WASM policy loader, UTF-16 linear-memory helpers, and
// Set/Map-free null-prototype collections for @galerina/tools-benchmark.
// Shared loader, K3 boundary guards, scratch-memory scrubbing, lone-surrogate-safe
// string equality, full 25-codepoint ECMAScript trim, and Set-semantics snapshots
// come from @galerina/core-helpers (../../core-helpers/host/index.mjs).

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

export const policy = loadZeroImportWasm(new URL("../wasm/tools_benchmark_policy.wasm", import.meta.url));
export const textPolicy = loadZeroImportWasm(new URL("../wasm/benchmark_text_policy.wasm", import.meta.url));
export const vocabPolicy = loadZeroImportWasm(new URL("../wasm/benchmark_vocab_policy.wasm", import.meta.url));

export const wasmModules = Object.freeze({ policy, textPolicy, vocabPolicy });
export const wasm = wasmModules;

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
export function k3if(condition) {
  return policy.conditionVerdictK3(b(Boolean(condition))) === 1;
}

// Lone-surrogate-safe string equality routed through @galerina/core-helpers WASM.
export function eqStr(a, c) {
  if (typeof a !== "string" || typeof c !== "string") return false;
  return stringsEqualK3(a, c) === 1;
}

// Full 25-codepoint ECMAScript trim routed through @galerina/core-helpers WASM.
export function trimStr(value) {
  const trimmed = trimJsWhitespace(value);
  if (trimmed === null) return value.trim();
  return trimmed;
}

// ---- Null-prototype insertion-ordered Set & Map (0 internal new Set / new Map) ----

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
    [Symbol.iterator]() {
      return list[Symbol.iterator]();
    },
  };
  if (items !== undefined && items !== null) {
    for (const item of items) api.add(item);
  }
  return api;
}

export function createOrderedMap(entries) {
  const table = Object.create(null);
  const order = [];
  const api = {
    has(key) {
      return Object.prototype.hasOwnProperty.call(table, key);
    },
    get(key) {
      return api.has(key) ? table[key] : undefined;
    },
    set(key, value) {
      if (!api.has(key)) order.push(key);
      table[key] = value;
      return api;
    },
    get size() {
      return order.length;
    },
    keys() {
      return order.slice();
    },
    values() {
      return order.map((k) => table[k]);
    },
    entries() {
      return order.map((k) => [k, table[k]]);
    },
    [Symbol.iterator]() {
      let i = 0;
      return {
        next() {
          if (i >= order.length) return { done: true, value: undefined };
          const k = order[i++];
          return { done: false, value: [k, table[k]] };
        },
      };
    },
  };
  if (entries !== undefined && entries !== null) {
    for (const [k, v] of entries) api.set(k, v);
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
  return true;
}

export function withUtf16(mod, text, fn) {
  if (typeof text !== "string") return -1;
  const len = text.length;
  if (len > MAX_UTF16_UNITS) throw new RangeError("staged string exceeds 67108864 UTF-16 code units");
  const byteLen = len * 2;
  ensureCapacity(mod.memory, byteLen);
  const view = new Uint8Array(mod.memory.buffer, 0, byteLen);
  for (let i = 0; i < len; i += 1) {
    const cu = text.charCodeAt(i);
    view[i * 2] = cu & 255;
    view[i * 2 + 1] = cu >>> 8;
  }
  try {
    return fn(0, len);
  } finally {
    view.fill(0);
  }
}

// ---- Core numeric & decision policies (tools_benchmark_policy.wasm) ----

export function bucketLogicalCoresWasm(count) {
  const safe = typeof count === "number" && isSafeI64(count);
  const code = policy.bucketLogicalCoresCode(b(safe), safe ? toI64(count) : 0n);
  if (code === 0) return "unknown";
  if (code === 128) return "128+";
  return String(code);
}

const MEMORY_BUCKET_BY_CODE = Object.freeze(["unknown", "<8GB", "8GB", "16GB", "32GB", "64GB+"]);

export function bucketTotalMemoryWasm(totalBytes) {
  const safe = typeof totalBytes === "number" && isSafeI64(totalBytes);
  const code = policy.bucketTotalMemoryCode(b(safe), safe ? toI64(totalBytes) : 0n);
  return MEMORY_BUCKET_BY_CODE[code] ?? "unknown";
}

export function isReportShareableWasm(
  configAllowSubmit,
  reportValid,
  privacyShareable,
  containsPersonalData,
  machineIdOk,
  hostnameOk,
  usernameOk,
  projectPathOk,
) {
  return policy.isReportShareableK3(
    b(configAllowSubmit),
    b(reportValid),
    b(privacyShareable),
    b(containsPersonalData),
    b(machineIdOk),
    b(hostnameOk),
    b(usernameOk),
    b(projectPathOk),
  ) === 1;
}

export function decideAutoRunWasm(envCode, configEnabled, currentValid, currentMajor, stateEmpty, stateValid, lastMajor) {
  return policy.decideAutoRunCode(
    envCode,
    b(configEnabled),
    b(currentValid),
    currentMajor,
    b(stateEmpty),
    b(stateValid),
    lastMajor,
  );
}

export function decideSubmissionWasm(confirmed, shareableStatusOk, privacyShareable) {
  return policy.decideSubmissionCode(b(confirmed), b(shareableStatusOk), b(privacyShareable));
}

export function boundedIntOptionWasm(val, minVal, maxVal) {
  const safe = typeof val === "number" && isSafeI64(val);
  return policy.boundedIntOptionK3(b(safe), safe ? toI64(val) : 0n, toI64(minVal), toI64(maxVal)) === 1;
}

export function checkComparisonSidesWasm(hasRuntime, hasCompiled, sameCaseId, sameInputKind, sameInputDigest) {
  return policy.checkComparisonSidesK3(
    b(hasRuntime),
    b(hasCompiled),
    b(sameCaseId),
    b(sameInputKind),
    b(sameInputDigest),
  ) === 1;
}

// ---- Text validators & scanners (benchmark_text_policy.wasm) ----

export function isSemver(text) {
  if (typeof text !== "string") return false;
  return withUtf16(textPolicy, text, (base, len) => textPolicy.isSemverK3(base, len)) === 1;
}

export function parseSemverMajor(text) {
  if (typeof text !== "string") return -1;
  return withUtf16(textPolicy, text, (base, len) => textPolicy.semverMajor(base, len));
}

export function isOutDirToken(text) {
  if (typeof text !== "string") return false;
  return withUtf16(textPolicy, text, (base, len) => textPolicy.isOutDirTokenK3(base, len)) === 1;
}

export function isSummaryId(text) {
  if (typeof text !== "string") return false;
  return withUtf16(textPolicy, text, (base, len) => textPolicy.isSummaryIdK3(base, len)) === 1;
}

export function isSummaryVersion(text) {
  if (typeof text !== "string") return false;
  return withUtf16(textPolicy, text, (base, len) => textPolicy.isSummaryVersionK3(base, len)) === 1;
}

export function isSafeText(text) {
  if (typeof text !== "string") return false;
  return withUtf16(textPolicy, text, (base, len) => textPolicy.isSafeTextK3(base, len)) === 1;
}

export function isCpuFlag(text) {
  if (typeof text !== "string") return false;
  return withUtf16(textPolicy, text, (base, len) => textPolicy.isCpuFlagK3(base, len)) === 1;
}

export function isClaimedToken(text) {
  if (typeof text !== "string") return false;
  return withUtf16(textPolicy, text, (base, len) => textPolicy.isClaimedTokenK3(base, len)) === 1;
}

export function isCaseId(text) {
  if (typeof text !== "string") return false;
  return withUtf16(textPolicy, text, (base, len) => textPolicy.isCaseIdK3(base, len)) === 1;
}

export function isSha256HexLower(text) {
  if (typeof text !== "string") return false;
  return withUtf16(textPolicy, text, (base, len) => textPolicy.isSha256HexLowerK3(base, len)) === 1;
}

export function isToolName(text) {
  if (typeof text !== "string") return false;
  return withUtf16(textPolicy, text, (base, len) => textPolicy.isToolNameK3(base, len)) === 1;
}

export function isToolVersion(text) {
  if (typeof text !== "string") return false;
  return withUtf16(textPolicy, text, (base, len) => textPolicy.isToolVersionK3(base, len)) === 1;
}

export function isComparisonFlag(text) {
  if (typeof text !== "string") return false;
  return withUtf16(textPolicy, text, (base, len) => textPolicy.isComparisonFlagK3(base, len)) === 1;
}

export function isIdentifyingTextWasm(text) {
  if (typeof text !== "string") return false;
  return withUtf16(textPolicy, text, (base, len) => textPolicy.isIdentifyingTextK3(base, len)) === 1;
}

export function findJsonNameSpan(text) {
  if (typeof text !== "string") return null;
  return withUtf16(textPolicy, text, (base, len) => {
    const start = textPolicy.findJsonNameValueStart(base, len);
    if (start < 0) return null;
    const end = textPolicy.findJsonNameValueEnd(base, len);
    if (end < start) return null;
    return { start, end };
  });
}

// ---- Closed-vocabulary classifiers (benchmark_vocab_policy.wasm) ----

const OS_FAMILY_BY_CODE = Object.freeze(["unknown", "linux", "macos", "windows", "android", "bsd", "other"]);
const ARCH_BY_CODE = Object.freeze(["unknown", "x64", "arm64", "arm", "ia32", "riscv64", "ppc64", "s390x", "loong64", "other"]);
const ISA_BY_CODE = Object.freeze([undefined, "x86", "arm"]);
const VECTOR_FEATURE_BY_CODE = Object.freeze([
  undefined,
  Object.freeze(["x86", "sse"]),
  Object.freeze(["x86", "sse2"]),
  Object.freeze(["x86", "sse3"]),
  Object.freeze(["x86", "ssse3"]),
  Object.freeze(["x86", "sse4_1"]),
  Object.freeze(["x86", "sse4_2"]),
  Object.freeze(["x86", "avx"]),
  Object.freeze(["x86", "avx2"]),
  Object.freeze(["x86", "avx512f"]),
  Object.freeze(["arm", "neon"]),
  Object.freeze(["arm", "sve"]),
  Object.freeze(["arm", "sve2"]),
]);

export function classifyOsFamily(platform) {
  if (typeof platform !== "string") return "unknown";
  const code = withUtf16(vocabPolicy, platform, (base, len) => vocabPolicy.classifyOsFamilyCode(base, len));
  return OS_FAMILY_BY_CODE[code] ?? "unknown";
}

export function classifyArch(arch) {
  if (typeof arch !== "string") return "unknown";
  const code = withUtf16(vocabPolicy, arch, (base, len) => vocabPolicy.classifyArchCode(base, len));
  return ARCH_BY_CODE[code] ?? "unknown";
}

export function classifyIsaByArch(arch) {
  if (typeof arch !== "string") return undefined;
  const code = withUtf16(vocabPolicy, arch, (base, len) => vocabPolicy.classifyIsaByArchCode(base, len));
  return ISA_BY_CODE[code];
}

export function classifyVectorFeatureFlag(flag) {
  if (typeof flag !== "string") return undefined;
  const code = withUtf16(vocabPolicy, flag, (base, len) => vocabPolicy.classifyVectorFeatureFlagCode(base, len));
  return VECTOR_FEATURE_BY_CODE[code];
}

export function classifyCliFlag(token) {
  if (typeof token !== "string") return 0;
  return withUtf16(vocabPolicy, token, (base, len) => vocabPolicy.classifyCliFlagCode(base, len));
}
