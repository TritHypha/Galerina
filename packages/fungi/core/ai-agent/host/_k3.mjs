// _k3.mjs - zero-import WASM loader and scratch helpers for @galerina/ai-agent.
// Shared loader, K3 boundary guards, scratch-memory scrubbing, lone-surrogate-safe
// string equality, full ECMAScript trim checks, and Set-semantics snapshots come from
// @galerina/core-helpers (../../core-helpers/host/index.mjs). This file loads the ai-agent
// WASM modules and adds chunked scans (wildcard, scope control bytes, "://") for strings
// longer than one slice. No try/catch/throw is authored here; scratch memory is scrubbed
// after every call.

import {
  loadZeroImportWasm,
  b,
  isSafeI64,
  toI64,
  callByteValidator,
  stringsEqualK3,
  isNonBlankTrimmedK3,
  trimJsWhitespace,
  setSnapshot,
  snapshotHas,
  MAX_SLICE,
  k3,
  bounds,
} from "../../core-helpers/host/index.mjs";

const TEXT_ENCODER = new TextEncoder();

export { b, isSafeI64, toI64, callByteValidator, stringsEqualK3, isNonBlankTrimmedK3, trimJsWhitespace, setSnapshot, snapshotHas, k3, bounds, MAX_SLICE };

export const wasm = Object.freeze({
  tokenValidators: loadZeroImportWasm(new URL("../wasm/agent_token_validators.wasm", import.meta.url)),
  contractPolicy: loadZeroImportWasm(new URL("../wasm/agent_contract_policy.wasm", import.meta.url)),
  governancePolicy: loadZeroImportWasm(new URL("../wasm/agent_governance_policy.wasm", import.meta.url)),
  declarationPolicy: loadZeroImportWasm(new URL("../wasm/agent_declaration_policy.wasm", import.meta.url)),
});

const tv = wasm.tokenValidators;

// Call a byte validator on a string that fits one slice, scrubbing scratch memory afterwards.
function callOnBytes(fn, bytes, extra) {
  const mem = new Uint8Array(tv.memory.buffer);
  if (bytes.length > 0) mem.set(bytes, 0);
  const verdict = extra === undefined ? tv[fn](0, bytes.length) : tv[fn](extra, 0, bytes.length);
  mem.fill(0, 0, bytes.length);
  return verdict;
}

// Bounded grammar / vocabulary verdict for a string. Non-strings return -1 (callers apply
// the legacy coercion first). Every bounded grammar here rejects inputs longer than 131
// bytes, so an over-slice input is simply invalid.
export function tokenK3(fn, value, extra) {
  if (typeof value !== "string") return -1;
  const bytes = TEXT_ENCODER.encode(value);
  const mem = new Uint8Array(tv.memory.buffer);
  if (bytes.length > Math.min(mem.length, MAX_SLICE)) return -1;
  return callOnBytes(fn, bytes, extra);
}

// Vocabulary code for a string; non-strings and over-slice strings are not members (-1).
export function vocabCode(fn, value) {
  return tokenK3(fn, value);
}

// Chunk scan for a single-byte marker predicate exported as chunkHas*K3 (+1 found).
function chunkScanK3(fn, value) {
  if (typeof value !== "string") return -1;
  const bytes = TEXT_ENCODER.encode(value);
  const mem = new Uint8Array(tv.memory.buffer);
  const limit = Math.min(mem.length, MAX_SLICE);
  let offset = 0;
  let found = -1;
  while (offset < bytes.length) {
    const slice = bytes.subarray(offset, Math.min(offset + limit, bytes.length));
    mem.set(slice, 0);
    const v = tv[fn](0, slice.length);
    mem.fill(0, 0, slice.length);
    if (v === 1) {
      found = 1;
      offset = bytes.length;
    } else {
      if (v === 0) {
        found = 0;
        offset = bytes.length;
      } else {
        offset = offset + limit;
      }
    }
  }
  return found;
}

export function hasWildcardK3(value) {
  return chunkScanK3("chunkHasWildcardK3", value);
}

export function hasScopeControlK3(value) {
  return chunkScanK3("chunkHasScopeControlK3", value);
}

export function hasSchemeSeparatorK3(value) {
  if (typeof value !== "string") return -1;
  const bytes = TEXT_ENCODER.encode(value);
  const mem = new Uint8Array(tv.memory.buffer);
  const limit = Math.min(mem.length, MAX_SLICE);
  let offset = 0;
  let state = 0;
  while (offset < bytes.length && state !== 3 && state >= 0) {
    const slice = bytes.subarray(offset, Math.min(offset + limit, bytes.length));
    mem.set(slice, 0);
    state = tv.scanSchemeChunk(0, slice.length, state);
    mem.fill(0, 0, slice.length);
    offset = offset + limit;
  }
  if (state === 3) return 1;
  if (state < 0) return 0;
  return -1;
}

export function isDotDotSegmentK3(value) {
  return tokenK3("isDotDotSegmentK3", value);
}

export function scopeStartsAbsoluteK3(value) {
  if (typeof value !== "string") return -1;
  const bytes = TEXT_ENCODER.encode(value);
  const mem = new Uint8Array(tv.memory.buffer);
  const limit = Math.min(mem.length, MAX_SLICE);
  if (bytes.length > limit) {
    // Only the first two bytes matter.
    return callOnBytes("scopeStartsAbsoluteK3", bytes.subarray(0, 2));
  }
  return callOnBytes("scopeStartsAbsoluteK3", bytes);
}

export function unitIsJsWhitespace(c) {
  return tv.isJsRegexWhitespaceUnit(c) === 1;
}

export function unitIsDotExcluded(c) {
  return tv.isRegexDotExcludedUnit(c) === 1;
}
