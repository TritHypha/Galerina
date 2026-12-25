// _k3.mjs - Zero-import WASM policy loader, scratch-memory helpers, and
// Set/Map-free ordered collections for @galerina/devtools-graph-algorithms.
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

export const policy = loadZeroImportWasm(new URL("../wasm/devtools_graph_algorithms_policy.wasm", import.meta.url));
export const boundaryPolicy = loadZeroImportWasm(new URL("../wasm/graph_boundary_policy.wasm", import.meta.url));
export const flagPolicy = loadZeroImportWasm(new URL("../wasm/graph_flag_policy.wasm", import.meta.url));
export const semanticPolicy = loadZeroImportWasm(new URL("../wasm/graph_semantic_policy.wasm", import.meta.url));
export const traversalPolicy = loadZeroImportWasm(new URL("../wasm/graph_traversal_policy.wasm", import.meta.url));

export const wasmModules = Object.freeze({
  policy,
  boundaryPolicy,
  flagPolicy,
  semanticPolicy,
  traversalPolicy,
});
export const wasm = wasmModules;

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
export function k3if(condition) {
  return policy.conditionVerdictK3(b(Boolean(condition))) === 1;
}

// ---- SameValueZero ordered collections (O(1) for string keys, 0 Object.prototype leaks) ----

export function sameValueZero(a, c) {
  if (a === c) return true;
  return a !== a && c !== c;
}

export function createOrderedMap(entries) {
  const keys = [];
  const values = [];
  const strIndex = Object.create(null);
  const otherIndices = [];
  function indexOf(key) {
    if (typeof key === "string") {
      return Object.prototype.hasOwnProperty.call(strIndex, key) ? strIndex[key] : -1;
    }
    for (let i = 0; i < otherIndices.length; i += 1) {
      const idx = otherIndices[i];
      if (sameValueZero(keys[idx], key)) return idx;
    }
    return -1;
  }
  const api = {
    has(key) {
      return indexOf(key) !== -1;
    },
    get(key) {
      const i = indexOf(key);
      if (i === -1) return undefined;
      return values[i];
    },
    set(key, value) {
      const i = indexOf(key);
      if (i === -1) {
        const idx = keys.length;
        keys.push(key);
        values.push(value);
        if (typeof key === "string") {
          strIndex[key] = idx;
        } else {
          otherIndices.push(idx);
        }
      } else {
        values[i] = value;
      }
      return api;
    },
    get size() {
      return keys.length;
    },
    keys() {
      return keys.slice()[Symbol.iterator]();
    },
    values() {
      return values.slice()[Symbol.iterator]();
    },
    entries() {
      const out = [];
      for (let i = 0; i < keys.length; i += 1) out.push([keys[i], values[i]]);
      return out[Symbol.iterator]();
    },
    [Symbol.iterator]() {
      return api.entries();
    },
    entryList() {
      const out = [];
      for (let i = 0; i < keys.length; i += 1) out.push([keys[i], values[i]]);
      return out;
    },
    valueList() {
      return values.slice();
    },
  };
  if (entries !== undefined && entries !== null) {
    for (const [key, value] of entries) api.set(key, value);
  }
  return api;
}

export function createOrderedSet(items) {
  const values = [];
  const strSeen = Object.create(null);
  const otherValues = [];
  const api = {
    has(value) {
      if (typeof value === "string") {
        return Object.prototype.hasOwnProperty.call(strSeen, value);
      }
      for (let i = 0; i < otherValues.length; i += 1) {
        if (sameValueZero(otherValues[i], value)) return true;
      }
      return false;
    },
    add(value) {
      if (!api.has(value)) {
        values.push(value);
        if (typeof value === "string") {
          strSeen[value] = true;
        } else {
          otherValues.push(value);
        }
      }
      return api;
    },
    get size() {
      return values.length;
    },
    values() {
      return values.slice()[Symbol.iterator]();
    },
    [Symbol.iterator]() {
      return values.slice()[Symbol.iterator]();
    },
    valueList() {
      return values.slice();
    },
  };
  if (items !== undefined && items !== null) {
    for (const item of items) api.add(item);
  }
  return api;
}

// Public return types: preserve real Set / Map instances where the legacy API returns them.
export function publicSet(values) {
  return Reflect.construct(Set, [values]);
}

export function publicMap(entries) {
  return Reflect.construct(Map, [entries]);
}

export function arrayIncludesSameValueZero(list, value) {
  for (let i = 0; i < list.length; i += 1) {
    if (sameValueZero(list[i], value)) return true;
  }
  return false;
}

// ---- UTF-16 scratch memory (scrubbed after every call) ----

const MAX_UTF16_UNITS = 32768;

function writeUtf16(mem, str) {
  for (let i = 0; i < str.length; i += 1) {
    const cu = str.charCodeAt(i);
    const off = i << 1;
    mem[off] = cu & 0xff;
    mem[off + 1] = (cu >>> 8) & 0xff;
  }
}

function withUtf16(mod, str, fn, tooLong) {
  const len = str.length;
  if (len > MAX_UTF16_UNITS) return tooLong(len);
  const mem = new Uint8Array(mod.memory.buffer);
  const byteLen = len << 1;
  if (byteLen > mem.length) return tooLong(len);
  if (len > 0) writeUtf16(mem, str);
  try {
    return fn(0, len);
  } finally {
    if (byteLen > 0) mem.fill(0, 0, byteLen);
  }
}

const KIND_BY_CODE = Object.freeze({ 1: "api", 2: "webhook", 3: "internal", 4: "package", 5: "secure", 6: "public" });
const TRUST_BY_CODE = Object.freeze({ 0: "untrusted", 1: "validated", 2: "internal", 3: "privileged" });

// qualifier.toLowerCase() is applied by the caller on the original receiver.
export function qualifierKind(lowered) {
  const code = withUtf16(boundaryPolicy, lowered, (base, len) => boundaryPolicy.qualifierKindCode(base, len), () => 6);
  return KIND_BY_CODE[code];
}

export function qualifierTrust(lowered) {
  const code = withUtf16(boundaryPolicy, lowered, (base, len) => boundaryPolicy.qualifierTrustCode(base, len), () => 0);
  return TRUST_BY_CODE[code];
}

function storedKindCode(kind) {
  if (typeof kind !== "string") return 0;
  return withUtf16(boundaryPolicy, kind, (base, len) => boundaryPolicy.boundaryKindCode(base, len), () => 0);
}

function storedTrustCode(trust) {
  if (typeof trust !== "string") return -2;
  return withUtf16(boundaryPolicy, trust, (base, len) => boundaryPolicy.boundaryTrustCode(base, len), () => -2);
}

export function crossingAllowed(callerKind, calleeTrustLevel) {
  return boundaryPolicy.crossingAllowedByCodeK3(storedKindCode(callerKind), storedTrustCode(calleeTrustLevel)) === 1;
}

export function requiresAuth(callerKind) {
  return boundaryPolicy.requiresAuthByCodeK3(storedKindCode(callerKind)) === 1;
}

export function isUnauthorisedCrossing(crossingAllowedValue) {
  return boundaryPolicy.unauthorisedCrossingK3(b(!crossingAllowedValue)) === 1;
}

// ---- Flag queries ----

export function flagsContainAll(flags, required) {
  if ((required | 0) !== required) {
    return flagPolicy.flagsContainAllK3(0, 0n, 0, 0n) === 1;
  }
  const f = flags >>> 0;
  const r = required >>> 0;
  return flagPolicy.flagsContainAllK3(1, BigInt(f), 1, BigInt(r)) === 1;
}

export function flagsIntersect(flags, mask) {
  const f = flags >>> 0;
  const m = mask >>> 0;
  return flagPolicy.flagsIntersectK3(1, BigInt(f), 1, BigInt(m)) === 1;
}

export function isFlowNode(kind) {
  return flagPolicy.flowNodeSelectedK3(b(kind === "flow"), b(kind === "fn")) === 1;
}

export function readinessOf(isPure, hasEffects) {
  const code = flagPolicy.readinessCode(b(isPure), b(hasEffects));
  if (code === 0) return "ready";
  if (code === 1) return "partial";
  return "fallback";
}

export function stripFlowPrefix(id) {
  const head = id.length <= 5 ? id : id.slice(0, 5);
  const n = withUtf16(flagPolicy, head, (base, len) => flagPolicy.flowPrefixStripLen(base, len), () => 0);
  if (n === 0) return id;
  return id.slice(n);
}

// Node id prefix normalisation preserving native String.prototype.replace receiver errors.
export function flowName(nodeId) {
  if (typeof nodeId === "string") return stripFlowPrefix(nodeId);
  if (nodeId instanceof String) return stripFlowPrefix(String.prototype.valueOf.call(nodeId));
  const method = nodeId.replace;
  if (typeof method !== "function") return nodeId.replace();
  return stripFlowPrefix(String(nodeId));
}
