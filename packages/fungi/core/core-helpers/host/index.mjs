// index.mjs — public host API of @galerina/core-helpers.
// Reusable zero-trust helpers backed by deterministic zero-import WASM compiled from
// src/k3_helpers.fungi, src/bounds_helpers.fungi, and src/text_and_bytes_helpers.fungi.
// K3 convention: +1 verified proceed, 0 UNKNOWN withhold, -1 DENY.

import {
  wasm,
  b,
  loadZeroImportWasm,
  isSafeI32,
  isSafeI64,
  toI64,
  callByteValidator,
  callTwoStringEqualK3,
  hasLoneSurrogate,
  isNonBlankWasmK3,
  trimBoundsWasm,
  setSnapshot,
  snapshotHas,
  MAX_SLICE,
} from "./_k3.mjs";

const TEXT_DECODER = new TextDecoder("utf-8", { ignoreBOM: true });

export {
  wasm,
  b,
  loadZeroImportWasm,
  isSafeI32,
  isSafeI64,
  toI64,
  callByteValidator,
  callTwoStringEqualK3,
  hasLoneSurrogate,
  isNonBlankWasmK3,
  trimBoundsWasm,
  setSnapshot,
  snapshotHas,
  MAX_SLICE,
};

// --- K3 helpers (src/k3_helpers.fungi) ---

export const k3 = Object.freeze({
  isBinaryFlag: (flag) => wasm.k3.isBinaryFlag(flag),
  isK3Verdict: (v) => wasm.k3.isK3Verdict(v),
  vAndK3: (a, c) => wasm.k3.vAndK3(a, c),
  vOrK3: (a, c) => wasm.k3.vOrK3(a, c),
  vNotK3: (a) => wasm.k3.vNotK3(a),
  conditionVerdictK3: (conditionHolds) => wasm.k3.conditionVerdictK3(conditionHolds),
  requirementSatisfiedK3: (isTrueFlag) => wasm.k3.requirementSatisfiedK3(isTrueFlag),
  optionalRefValidK3: (refPresent, refNonBlankK3) => wasm.k3.optionalRefValidK3(refPresent, refNonBlankK3),
  impliesK3: (appliesK3, requirementK3) => wasm.k3.impliesK3(appliesK3, requirementK3),
  shortCircuitOrMissingK3: (firstMissingK3, secondMissingK3) => wasm.k3.shortCircuitOrMissingK3(firstMissingK3, secondMissingK3),
});

// --- Bounds helpers (src/bounds_helpers.fungi) ---

export const bounds = Object.freeze({
  isNonNegativeSafeI64K3: (value) => wasm.bounds.isNonNegativeSafeI64K3(b(isSafeI64(value)), toI64(value)),
  isPositiveSafeI64K3: (value) => wasm.bounds.isPositiveSafeI64K3(b(isSafeI64(value)), toI64(value)),
  isPositiveFiniteK3: (value) => wasm.bounds.isPositiveFiniteK3(b(value > 0), b(Number.isFinite(value))),
  isZeroLengthK3: (length) => wasm.bounds.isZeroLengthK3(b(isSafeI64(length)), toI64(length)),
  nextScanIndex: (i, len) => wasm.bounds.nextScanIndex(i, len),
  deriveExportReportOutcome: (tableCount, verifiedCount, failedCount) =>
    wasm.bounds.deriveExportReportOutcome(
      b(isSafeI64(tableCount)), toI64(tableCount),
      b(isSafeI64(verifiedCount)), toI64(verifiedCount),
      b(isSafeI64(failedCount)), toI64(failedCount),
    ),
  deriveRestoreReportOutcome: (tableCount, verifiedTableCount, failedTableCount, expectedRowCount, restoredRowCount, schemaMatched) =>
    wasm.bounds.deriveRestoreReportOutcome(
      b(isSafeI64(tableCount)), toI64(tableCount),
      b(isSafeI64(verifiedTableCount)), toI64(verifiedTableCount),
      b(isSafeI64(failedTableCount)), toI64(failedTableCount),
      b(isSafeI64(expectedRowCount)), toI64(expectedRowCount),
      b(isSafeI64(restoredRowCount)), toI64(restoredRowCount),
      b(schemaMatched === true),
    ),
  deriveReportStatusCode: (hasError, hasWarning) => wasm.bounds.deriveReportStatusCode(b(hasError === true), b(hasWarning === true)),
});

// --- Text and bytes helpers (src/text_and_bytes_helpers.fungi) ---

export function stringsEqualK3(a, c) {
  return callTwoStringEqualK3(wasm.text, a, c);
}

export function isNonBlankTrimmedK3(value) {
  return isNonBlankWasmK3(value);
}

// Equivalent of String.prototype.trim for well-formed strings, computed from WASM trim offsets.
// Returns null for non-strings (callers keep their native fallback for legacy TypeError text).
export function trimJsWhitespace(value) {
  const boundsResult = trimBoundsWasm(value);
  if (boundsResult === null) return null;
  const { start, end, bytes } = boundsResult;
  if (start >= end) return "";
  if (!hasLoneSurrogate(value)) return TEXT_DECODER.decode(bytes.subarray(start, end));
  // Lone surrogates encode as U+FFFD (3 bytes, never whitespace), so map byte offsets back to
  // UTF-16 code-unit offsets and slice the original string to preserve them exactly.
  let bytePos = 0;
  let startUnit = -1;
  let endUnit = -1;
  for (let i = 0; i <= value.length; i += 1) {
    if (bytePos === start && startUnit === -1) startUnit = i;
    if (bytePos === end && endUnit === -1) endUnit = i;
    if (i === value.length) break;
    const c = value.charCodeAt(i);
    if (c < 0x80) {
      bytePos += 1;
    } else if (c < 0x800) {
      bytePos += 2;
    } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < value.length && value.charCodeAt(i + 1) >= 0xdc00 && value.charCodeAt(i + 1) <= 0xdfff) {
      bytePos += 4;
      i += 1;
    } else {
      bytePos += 3;
    }
  }
  if (startUnit === -1 || endUnit === -1) return null;
  return value.slice(startUnit, endUnit);
}

export function checksumAlgorithmExpectedHexLen(algorithm) {
  if (typeof algorithm !== "string") return -1;
  return callByteValidator(wasm.text, "checksumAlgorithmExpectedHexLen", algorithm);
}

export function isKnownChecksumAlgorithmK3(algorithm) {
  if (typeof algorithm !== "string") return -1;
  return callByteValidator(wasm.text, "isKnownChecksumAlgorithmK3", algorithm);
}

// Validate a digest against its algorithm: +1 valid, -1 invalid (unknown algorithm, wrong length,
// non-hex, or non-string), 0 UNKNOWN.
export function validateChecksumDigestK3(algorithm, digest) {
  const expected = checksumAlgorithmExpectedHexLen(algorithm);
  if (expected === 0) return 0;
  if (expected < 0) return -1;
  if (typeof digest !== "string") return -1;
  const bytes = new TextEncoder().encode(digest);
  if (bytes.length !== expected) return -1;
  return callByteValidator(wasm.text, "validateChecksumDigestK3", digest, expected);
}

export const DEFAULT_PATH_POLICY = Object.freeze({
  rejectBlankAfterTrim: true,
  rejectLeadingSeparators: true,
  rejectDriveLetters: true,
  rejectDotDotSegments: true,
});

function policyFlag(policy, key) {
  const v = policy[key];
  if (v === undefined) return 1;
  if (v === true) return 1;
  if (v === false) return 0;
  return 2;
}

// Policy-flagged safe relative path check: +1 safe, -1 unsafe, 0 UNKNOWN.
// Non-strings, and strings whose UTF-8 form exceeds the 65536-byte slice bound, return 0.
// Embedded NUL bytes are always rejected.
export function isSafeRelativePathK3(value, policy = DEFAULT_PATH_POLICY) {
  if (typeof value !== "string") return 0;
  const p = policy === undefined || policy === null ? DEFAULT_PATH_POLICY : policy;
  const f1 = policyFlag(p, "rejectBlankAfterTrim");
  const f2 = policyFlag(p, "rejectLeadingSeparators");
  const f3 = policyFlag(p, "rejectDriveLetters");
  const f4 = policyFlag(p, "rejectDotDotSegments");
  const bytes = new TextEncoder().encode(value);
  const tv = wasm.text;
  const mem = new Uint8Array(tv.memory.buffer);
  if (bytes.length > MAX_SLICE || bytes.length > mem.length) return 0;
  if (bytes.length > 0) mem.set(bytes, 0);
  let verdict;
  try {
    verdict = tv.isSafeRelativePathK3(0, bytes.length, f1, f2, f3, f4);
  } finally {
    mem.fill(0, 0, bytes.length);
  }
  return verdict;
}

export const text = Object.freeze({
  stringsEqualK3,
  isNonBlankTrimmedK3,
  trimJsWhitespace,
  checksumAlgorithmExpectedHexLen,
  isKnownChecksumAlgorithmK3,
  validateChecksumDigestK3,
  isSafeRelativePathK3,
});
