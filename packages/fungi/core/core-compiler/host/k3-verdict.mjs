// k3-verdict.mjs - Zero-import .fungi/WASM-backed K3 wire codec & Gate V3 verdict algebra (Stage 2 Slice 2).
// Pure zero-trust host adapter: no regexes, no internal Set/Map, no legacy TS imports.
import { k3Verdict, withStagedUtf16, withStagedBytes } from "./_k3.mjs";

export const K3_WIRE_ADMIT = k3Verdict.k3WireAdmit();
export const K3_WIRE_DENY = k3Verdict.k3WireDeny();
export const K3_WIRE_UNKNOWN = k3Verdict.k3WireUnknown();
export const K3_BYTE_ADMIT = k3Verdict.k3ByteAdmit();
export const K3_BYTE_DENY = k3Verdict.k3ByteDeny();
export const K3_BYTE_UNKNOWN = k3Verdict.k3ByteUnknown();

const VERDICT_BY_RANK = Object.freeze(["deny", "indeterminate", "allow"]);
const FOLD_CHUNK_LIMIT = 65536;

export function k3ByteIsValid(rawByte) {
  if (typeof rawByte !== "number" || !Number.isInteger(rawByte)) return false;
  return k3Verdict.k3ByteIsValid(rawByte) === 1;
}

export function k3ByteToWire(rawByte) {
  if (typeof rawByte !== "number" || !Number.isInteger(rawByte)) return K3_WIRE_UNKNOWN;
  return k3Verdict.k3ByteToWire(rawByte);
}

export function k3WireToByte(wireVal) {
  if (typeof wireVal !== "number" || !Number.isInteger(wireVal)) return K3_BYTE_UNKNOWN;
  return k3Verdict.k3WireToByte(wireVal);
}

export function k3WireToK3(wireVal) {
  if (typeof wireVal !== "number" || !Number.isInteger(wireVal)) return 0;
  return k3Verdict.k3WireToK3(wireVal);
}

function verdictToRankWasm(verdict) {
  if (typeof verdict !== "string" || verdict.length === 0 || verdict.length > 64) return -1;
  return withStagedUtf16(k3Verdict, verdict, (n) => k3Verdict.classifyVerdictName(0, n));
}

export function vAnd(left, right) {
  const lRank = verdictToRankWasm(left);
  const rRank = verdictToRankWasm(right);
  const out = k3Verdict.verdictAndRank(lRank, rRank);
  return VERDICT_BY_RANK[out] ?? "deny";
}

export function foldVerdicts(verdicts) {
  if (!verdicts || typeof verdicts[Symbol.iterator] !== "function") {
    return "indeterminate";
  }
  const chunk = [];
  let hasSeen = 0;
  let accRank = 2;

  function flushChunk() {
    if (chunk.length === 0) return;
    const buf = Uint8Array.from(chunk);
    const chunkRank = withStagedBytes(k3Verdict, buf, (n) => k3Verdict.verdictFoldBuffer(0, n));
    accRank = k3Verdict.verdictFoldStep(hasSeen, accRank, chunkRank);
    hasSeen = 1;
    chunk.length = 0;
  }

  for (const verdict of verdicts) {
    const rank = verdictToRankWasm(verdict);
    // Invalid rank fails closed via sentinel 255 -> verdictFoldBuffer returns 0 (deny)
    chunk.push(rank < 0 ? 255 : rank);
    if (chunk.length >= FOLD_CHUNK_LIMIT) {
      flushChunk();
    }
  }
  flushChunk();

  const finalRank = k3Verdict.verdictFoldFinish(hasSeen, accRank);
  return VERDICT_BY_RANK[finalRank] ?? "deny";
}

export function verdictRankToK3(verdict) {
  const rank = typeof verdict === "number" ? verdict : verdictToRankWasm(verdict);
  return k3Verdict.verdictRankToK3(rank);
}

export function verdictBoundaryCollapseK3(verdict) {
  const rank = typeof verdict === "number" ? verdict : verdictToRankWasm(verdict);
  return k3Verdict.verdictBoundaryCollapseK3(rank);
}
