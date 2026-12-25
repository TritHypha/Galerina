// core-runtime-wasm.mjs — thin ESM host adapter barrel for Galerina Core Runtime WASM.
// Standalone zero-trust host adapter: all pure policy, bounds, ABI, and token-validation
// verdicts execute inside the compiled zero-import .wasm modules built from
// packages/fungi/core/core-runtime-wasm/src/*.fungi.

export { wasm } from "./_k3.mjs";

export {
  WAT_HEAP_BASE,
  WAT_REC_FIELD_SIZE,
  MAX_WASM_ARRAYS,
  MAX_WASM_ARRAY_ITEMS,
  MAX_WASM_STRINGS,
  MAX_WASM_STRING_CHARS,
  MAX_WASM_HOST_RECORDS,
  MAX_RECORD_COPY_DEPTH,
  MAX_RECORD_COPY_NODES,
  WASM_EFFECT_GRANT_ABI,
  FUNGI_WASM_GRANT_001,
  wasmHash,
  generateRunnerKeypair,
  signWasm,
  verifyWasm,
  compareUtf16CodeUnits,
  createHostRuntime,
  admitAndInstantiate,
  finalizeSecretExportResult,
  invokeAdmittedExport,
} from "./wasm-runtime.mjs";

export {
  hashArtifact,
  serializeAttestation,
  parseAttestation,
  createWasmAdmissionVerifier,
  createLowLevelWasmExecutor,
  createBorderSafeRuntimeDeps,
} from "./seam-adapters.mjs";

export {
  DEC_TRAP_KINDS,
  MONEY_TRAP_KINDS,
  MAX_DECIMAL_SCALE,
  MAX_DECIMAL_DIGITS,
  ROUND_MODES,
  HOST_MONEY_MINOR_UNITS,
  isRoundMode,
  isDecTrap,
  isExactTrapLabel,
  parseDec,
  isCanonicalDecimal,
  formatDec,
  checkRoundMode,
  decAdd,
  decSub,
  decMul,
  decNeg,
  decAbs,
  decCompare,
  decDiv,
  decRem,
  decQuantize,
  decRescaleExact,
  decScale,
  decFromInt,
  decIsZero,
  admitMoneyAmount,
} from "./decimal-core.mjs";
