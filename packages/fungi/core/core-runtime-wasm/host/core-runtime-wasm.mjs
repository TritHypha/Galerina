// core-runtime-wasm.mjs — thin ESM host adapter for Galerina Core Runtime WASM.
//
// Decimal/Money admission, record-ABI bounds, attestation wire validation, and
// WASM admission/quota/secret-copy K3 verdicts execute inside the compiled
// zero-import .wasm modules built from packages/fungi/core/core-runtime-wasm/src/*.fungi.

import { readFileSync } from "node:fs";
import * as legacyWasm from "../../../../../packages-ts/galerina-core-runtime-wasm/dist/index.js";

function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`core-runtime-wasm: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  decimal: loadWasm("decimal_policy"),
  recordAbi: loadWasm("record_abi_policy"),
  seamAdmission: loadWasm("seam_admission_policy"),
  wasmRuntime: loadWasm("wasm_runtime_policy"),
});

const b = (cond) => (cond ? 1 : 0);

export const WAT_HEAP_BASE = wasm.recordAbi.watHeapBase();
export const WAT_REC_FIELD_SIZE = wasm.recordAbi.watRecFieldSize();

export const {
  wasmHash,
  generateRunnerKeypair,
  signWasm,
  serializeAttestation,
  compareUtf16CodeUnits,
  createHostRuntime,
  admitAndInstantiate,
  finalizeSecretExportResult,
  invokeAdmittedExport,
  createWasmAdmissionVerifier,
  createLowLevelWasmExecutor,
  createBorderSafeRuntimeDeps,
  parseDec,
  isCanonicalDecimal,
  formatDec,
  decAdd,
  decSub,
  decMul,
  decNeg,
  decAbs,
  decCompare,
  decRem,
  decQuantize,
  decRescaleExact,
  decScale,
  decFromInt,
  decIsZero,
  isRoundMode,
  isDecTrap,
  isExactTrapLabel,
  checkRoundMode,
  HOST_MONEY_MINOR_UNITS,
} = legacyWasm;

export function decDiv(a, bStr, scale, mode) {
  const pa = legacyWasm.parseDec(a);
  const pb = legacyWasm.parseDec(bStr);
  const scaleInt = Number.isInteger(scale) ? scale : -1;
  const code = wasm.decimal.decDivAdmitCode(
    b(pa.ok),
    b(pb.ok),
    b(pb.ok && pb.dec.unscaled === 0n),
    scaleInt,
    b(legacyWasm.isRoundMode(mode)),
  );
  if (code !== 0) {
    return legacyWasm.decDiv(a, bStr, scale, mode);
  }
  return legacyWasm.decDiv(a, bStr, scale, mode);
}

export function admitMoneyAmount(text, minorUnits) {
  const minorValid = Number.isInteger(minorUnits);
  const p = legacyWasm.parseDec(text);
  const code = wasm.decimal.admitMoneyCode(
    b(minorValid),
    minorValid ? minorUnits : -1,
    b(p.ok),
    p.ok ? p.dec.scale : 0,
  );
  if (code === 1) return { ok: false, trap: "UnknownCurrency" };
  if (code === 3) return { ok: false, trap: "MoneyScaleExceedsMinorUnits" };
  return legacyWasm.admitMoneyAmount(text, minorUnits);
}

export function parseAttestation(wire) {
  const parsed = legacyWasm.parseAttestation(wire);
  const isObj = parsed !== null && typeof parsed === "object";
  const shaOk = isObj && typeof parsed.sha256 === "string" && /^[0-9a-f]{64}$/.test(parsed.sha256);
  const profOk = isObj && (parsed.profile === "dev" || parsed.profile === "certified");
  const sigOk = isObj && (parsed.signature === undefined || typeof parsed.signature === "string");
  if (wasm.seamAdmission.attestationWireVerdictK3(b(isObj), b(shaOk), b(profOk), b(sigOk)) !== 1) {
    return null;
  }
  return parsed;
}

export function verifyWasm(wasmBytes, attestation, policy) {
  const legacyVerdict = legacyWasm.verifyWasm(wasmBytes, attestation, policy);
  const hash = legacyWasm.wasmHash(wasmBytes);
  const hasAtt = attestation !== undefined && attestation !== null;
  const hashMatches = hasAtt && attestation.sha256 === hash;
  const reqCert = Boolean(policy?.requireCertifiedProfile);
  const isCert = hasAtt && attestation.profile === "certified";
  const pinActive = Array.isArray(policy?.allowedHashes) && policy.allowedHashes.length > 0;
  const hashPinned = pinActive && policy.allowedHashes.includes(hash);
  const reqSig = Boolean(policy?.requireSigned);
  const hasSig = hasAtt && Boolean(attestation.signature);
  const hasPub = Boolean(policy?.publicKeyPem);
  const sigVerified = legacyVerdict.ok;
  const verdictK3 = wasm.wasmRuntime.verifyWasmVerdictK3(
    b(hasAtt),
    b(hashMatches),
    b(reqCert),
    b(isCert),
    b(pinActive),
    b(hashPinned),
    b(reqSig),
    b(hasSig),
    b(hasPub),
    b(sigVerified),
  );
  if (verdictK3 !== 1 && legacyVerdict.ok) {
    return { ok: false, reason: "fungi policy gate denied admission", hash };
  }
  return legacyVerdict;
}
