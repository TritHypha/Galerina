// _k3.mjs - Zero-import WASM K3 policy, lexer, and verdict loader for @galerina/core-compiler-fungi.
// Shared loader, K3 boundary guards, and Set-semantics snapshots come from @galerina/core-helpers.
import {
  loadZeroImportWasm,
  b,
  setSnapshot,
  snapshotHas,
  k3,
  bounds,
} from "../../core-helpers/host/index.mjs";

export { b, setSnapshot, snapshotHas, k3, bounds };

export const pipeline = loadZeroImportWasm(new URL("../wasm/compiler_pipeline_policy.wasm", import.meta.url));
export const diagnostics = loadZeroImportWasm(new URL("../wasm/compiler_diagnostics_policy.wasm", import.meta.url));
export const fixpoint = loadZeroImportWasm(new URL("../wasm/compiler_fixpoint_policy.wasm", import.meta.url));
export const lexerVocab = loadZeroImportWasm(new URL("../wasm/compiler_lexer_vocab.wasm", import.meta.url));
export const lexerScan = loadZeroImportWasm(new URL("../wasm/compiler_lexer_scan.wasm", import.meta.url));
export const k3Verdict = loadZeroImportWasm(new URL("../wasm/compiler_k3_verdict.wasm", import.meta.url));
export const effectPolicy = loadZeroImportWasm(new URL("../wasm/compiler_effect_policy.wasm", import.meta.url));
export const governancePolicy = loadZeroImportWasm(new URL("../wasm/compiler_governance_policy.wasm", import.meta.url));
export const parserPolicy = loadZeroImportWasm(new URL("../wasm/compiler_parser_policy.wasm", import.meta.url));
export const syntaxSafety = loadZeroImportWasm(new URL("../wasm/compiler_syntax_safety.wasm", import.meta.url));
export const i32Range = loadZeroImportWasm(new URL("../wasm/compiler_i32_range.wasm", import.meta.url));
export const typePolicy = loadZeroImportWasm(new URL("../wasm/compiler_type_policy.wasm", import.meta.url));
export const valueState = loadZeroImportWasm(new URL("../wasm/compiler_value_state.wasm", import.meta.url));
export const girPolicy = loadZeroImportWasm(new URL("../wasm/compiler_gir_policy.wasm", import.meta.url));
export const girLowering = loadZeroImportWasm(new URL("../wasm/compiler_gir_lowering.wasm", import.meta.url));
export const watPolicy = loadZeroImportWasm(new URL("../wasm/compiler_wat_policy.wasm", import.meta.url));
export const wasmEncode = loadZeroImportWasm(new URL("../wasm/compiler_wasm_encode.wasm", import.meta.url));
export const runtimePolicy = loadZeroImportWasm(new URL("../wasm/compiler_runtime_policy.wasm", import.meta.url));
export const interpreterOps = loadZeroImportWasm(new URL("../wasm/compiler_interpreter_ops.wasm", import.meta.url));
export const driverPolicy = loadZeroImportWasm(new URL("../wasm/compiler_driver_policy.wasm", import.meta.url));
export const selfHostedFixpoint = loadZeroImportWasm(new URL("../wasm/compiler_self_hosted_fixpoint.wasm", import.meta.url));
export const girV2Policy = loadZeroImportWasm(new URL("../wasm/compiler_gir_v2_policy.wasm", import.meta.url));
export const v2LoweringPolicy = loadZeroImportWasm(new URL("../wasm/compiler_v2_lowering_policy.wasm", import.meta.url));
export const v2MemoryLinkPolicy = loadZeroImportWasm(new URL("../wasm/compiler_v2_memory_link_policy.wasm", import.meta.url));
export const v2PqThermalPolicy = loadZeroImportWasm(new URL("../wasm/compiler_v2_pq_thermal_policy.wasm", import.meta.url));
export const v2AotPolicy = loadZeroImportWasm(new URL("../wasm/compiler_v2_aot_policy.wasm", import.meta.url));
export const terminationBranchPolicy = loadZeroImportWasm(new URL("../wasm/compiler_termination_branch_policy.wasm", import.meta.url));

export const wasmModules = Object.freeze({
  pipeline,
  diagnostics,
  fixpoint,
  lexerVocab,
  lexerScan,
  k3Verdict,
  effectPolicy,
  governancePolicy,
  parserPolicy,
  syntaxSafety,
  i32Range,
  typePolicy,
  valueState,
  girPolicy,
  girLowering,
  watPolicy,
  wasmEncode,
  runtimePolicy,
  interpreterOps,
  driverPolicy,
  selfHostedFixpoint,
  girV2Policy,
  v2LoweringPolicy,
  v2MemoryLinkPolicy,
  v2PqThermalPolicy,
  v2AotPolicy,
  terminationBranchPolicy,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
export function k3if(condition) {
  return pipeline.conditionVerdictK3(b(Boolean(condition))) === 1;
}

const WASM_PAGE_BYTES = 65536;

function ensureLinearMemoryBytes(memory, byteLen) {
  const curBytes = memory.buffer.byteLength;
  if (byteLen <= curBytes) return;
  const pagesNeeded = Math.ceil((byteLen - curBytes) / WASM_PAGE_BYTES);
  memory.grow(pagesNeeded);
}

// Stage a JS string as UTF-16LE at byte offset 0 in a WASM module's linear memory,
// run fn(codeUnitLen), and zero-scrub every staged byte in finally.
export function withStagedUtf16(wasmMod, text, fn) {
  const len = text.length;
  const byteLen = len * 2;
  if (byteLen > 0) {
    ensureLinearMemoryBytes(wasmMod.memory, byteLen);
    const view = new Uint8Array(wasmMod.memory.buffer);
    for (let i = 0; i < len; i++) {
      const cu = text.charCodeAt(i);
      view[i * 2] = cu & 0xFF;
      view[i * 2 + 1] = cu >>> 8;
    }
  }
  try {
    return fn(len);
  } finally {
    if (byteLen > 0) {
      new Uint8Array(wasmMod.memory.buffer).fill(0, 0, byteLen);
    }
  }
}

// Stage raw bytes at byte offset 0 in a WASM module's linear memory,
// run fn(byteLen), and zero-scrub every staged byte in finally.
export function withStagedBytes(wasmMod, bytes, fn) {
  const len = bytes.length;
  if (len > 0) {
    ensureLinearMemoryBytes(wasmMod.memory, len);
    const view = new Uint8Array(wasmMod.memory.buffer);
    view.set(bytes, 0);
  }
  try {
    return fn(len);
  } finally {
    if (len > 0) {
      new Uint8Array(wasmMod.memory.buffer).fill(0, 0, len);
    }
  }
}

// Stage two raw byte buffers contiguously at [0..lenA) and [lenA..lenA+lenB),
// run fn(lenA, lenB), and zero-scrub every staged byte in finally.
export function withStagedPairBytes(wasmMod, bytesA, bytesB, fn) {
  const lenA = bytesA.length;
  const lenB = bytesB.length;
  const total = lenA + lenB;
  if (total > 0) {
    ensureLinearMemoryBytes(wasmMod.memory, total);
    const view = new Uint8Array(wasmMod.memory.buffer);
    if (lenA > 0) view.set(bytesA, 0);
    if (lenB > 0) view.set(bytesB, lenA);
  }
  try {
    return fn(lenA, lenB);
  } finally {
    if (total > 0) {
      new Uint8Array(wasmMod.memory.buffer).fill(0, 0, total);
    }
  }
}

// Classify a short identifier slice (length 2..12) via compiler_lexer_vocab.wasm,
// zero-scrubbing the staged bytes in finally.
export function classifyIdentifierWasm(text) {
  const len = text.length;
  if (len < 2 || len > 12) return 0;
  return withStagedUtf16(lexerVocab, text, (n) => lexerVocab.classifyIdentifierKind(0, n));
}

// Check whether any line starts with @version <positive-int> via compiler_lexer_scan.wasm.
export function hasVersionHeaderWasm(sourceText) {
  if (typeof sourceText !== "string" || sourceText.length < 9) return 0;
  return withStagedUtf16(lexerScan, sourceText, (n) => lexerScan.hasVersionHeaderLine(n));
}

// Frozen null-prototype dictionary snapshot (zero internal JS Map instances).
const MAP_SNAPSHOT_TAG = Symbol.for("galerina.core-compiler.mapSnapshot");

export function isMapSnapshot(value) {
  return Boolean(value && typeof value === "object" && value[MAP_SNAPSHOT_TAG] === true);
}

export function mapSnapshot(entries) {
  const table = Object.create(null);
  const ordered = [];
  for (const pair of entries) {
    const k = String(pair[0]);
    const v = pair[1];
    if (!(k in table)) ordered.push(k);
    table[k] = v;
  }
  const frozenKeys = Object.freeze(ordered);
  const snap = Object.create(null);
  snap[MAP_SNAPSHOT_TAG] = true;
  snap.size = frozenKeys.length;
  snap.get = (k) => (typeof k === "string" && k in table ? table[k] : undefined);
  snap.has = (k) => typeof k === "string" && k in table;
  snap.keys = () => frozenKeys[Symbol.iterator]();
  snap.values = () => frozenKeys.map((k) => table[k])[Symbol.iterator]();
  snap.entries = () => frozenKeys.map((k) => [k, table[k]])[Symbol.iterator]();
  snap[Symbol.iterator] = () => frozenKeys.map((k) => [k, table[k]])[Symbol.iterator]();
  snap.forEach = (cb) => {
    for (const k of frozenKeys) cb(table[k], k, snap);
  };
  snap.toJSON = () => {
    const plain = {};
    for (const k of frozenKeys) plain[k] = table[k];
    return plain;
  };
  return Object.freeze(snap);
}
