// host/index.mjs - Slice 89 Cranelift native AOT backend, minimal W^X Rust trampoline
// runner, reference interpreter, and 3-way differential parity (Interpreter / Zero-Import WASM / Native).
// Zero-trust host adapter: 0 JS regexes, 0 JS Set/Map, null-prototype tables, pinned zero-import WASM,
// mandatory Slice 87 program-bound VerifiedUnit at every native entry point.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  admitBoundBackendGirV2,
  verifyReleasedBackendGirV2,
  validatePostOptGirV2Rewrite,
  POST_OPT_WITNESS_KIND,
} from "../../post-opt-gir-validator/host/index.mjs";
import {
  upgradeGirV1ToV2,
  validateGirV2ProgramInvariantsK3,
  computeGIRV2Hash,
} from "../../core-compiler/host/gir-v2.mjs";
import { runCompilerPipeline } from "../../core-compiler/host/pipeline.mjs";
import { applyCfgLoweringToGirFlow } from "../../core-compiler/host/gir-cfg-lowering.mjs";
import {
  buildClifLoweringPlan,
  buildSlsaAotProvenance,
  evaluateNativeAotAdmission,
} from "../../core-compiler/host/v2-aot-contract.mjs";
import { compilePure } from "../../mutation-testing/wasm/build-passive-mutation.mjs";

export const NATIVE_AOT_BACKEND_WASM_PIN = Object.freeze({
  bytes: 2709,
  sha256: "81dafa151e34932c95ddc6ce5a5f80c62644960047edc57c5c1b2184f002111e",
  imports: 0,
});

const PINS = Object.freeze({
  "src/native_aot_backend.fungi": "35f3c7fa3d2a4571950b31f3dac89e0dd51735e4538ad36a901d51b535b47b68",
  "wasm/native_aot_backend.wat": "99fd7145fd00ac86553451285cb0ab71ec68ff2669011450e7fcc700a5d94420",
  "wasm/native_aot_backend.wasm": NATIVE_AOT_BACKEND_WASM_PIN.sha256,
});

export const PASSIVE_THERMAL_READING_SCHEMA = "galerina.passive-thermal-reading.v1";
export const PASSIVE_THERMAL_DEFAULTS = Object.freeze({
  maxSensorAgeMs: 5000,
  pauseTenthsC: 750,
  hardStopTenthsC: 900,
});

const ALLOWED_THERMAL_DEVICE_CLASSES = Object.create(null);
ALLOWED_THERMAL_DEVICE_CLASSES.cpu = true;
ALLOWED_THERMAL_DEVICE_CLASSES.arm = true;
ALLOWED_THERMAL_DEVICE_CLASSES.gpu = true;
ALLOWED_THERMAL_DEVICE_CLASSES.soc = true;
ALLOWED_THERMAL_DEVICE_CLASSES.multi = true;

export const NATIVE_SUBSET_IR_SCHEMA = "galerina.native-subset-ir.v2";
export const NATIVE_ATTESTATION_SCHEMA = "galerina.native-verified-unit-attestation.v1";
export const MAX_NATIVE_PARAMS = 4;
export const MAX_NATIVE_FUEL = 0x3fff_ffff;
export const MAX_NATIVE_CODE_BYTES = 65536;
export const MAX_NATIVE_STACK_BYTES = 1048576;

export const NATIVE_SUBSET_OP = Object.freeze({
  UNKNOWN: 0,
  INT_LITERAL: 1,
  LOCAL_OR_PARAM: 2,
  UNARY_NEG: 3,
  ARITH_CHECKED: 4,
  CMP: 5,
  BITOP: 6,
  LET_BIND: 7,
  IF_EXPLICIT_EXIT: 8,
  MATCH_TERMINAL_DEFAULT: 9,
  RETURN_I32: 10,
  CT_SELECT: 11,
});

const BIN_OP_MAP = Object.create(null);
BIN_OP_MAP["+"] = Object.freeze({ ir: "add", opKind: NATIVE_SUBSET_OP.ARITH_CHECKED });
BIN_OP_MAP["-"] = Object.freeze({ ir: "sub", opKind: NATIVE_SUBSET_OP.ARITH_CHECKED });
BIN_OP_MAP["*"] = Object.freeze({ ir: "mul", opKind: NATIVE_SUBSET_OP.ARITH_CHECKED });
BIN_OP_MAP["=="] = Object.freeze({ ir: "eq", opKind: NATIVE_SUBSET_OP.CMP });
BIN_OP_MAP["!="] = Object.freeze({ ir: "ne", opKind: NATIVE_SUBSET_OP.CMP });
BIN_OP_MAP["<"] = Object.freeze({ ir: "lt", opKind: NATIVE_SUBSET_OP.CMP });
BIN_OP_MAP["<="] = Object.freeze({ ir: "le", opKind: NATIVE_SUBSET_OP.CMP });
BIN_OP_MAP[">"] = Object.freeze({ ir: "gt", opKind: NATIVE_SUBSET_OP.CMP });
BIN_OP_MAP[">="] = Object.freeze({ ir: "ge", opKind: NATIVE_SUBSET_OP.CMP });
BIN_OP_MAP["&"] = Object.freeze({ ir: "bit_and", opKind: NATIVE_SUBSET_OP.BITOP });
BIN_OP_MAP["|"] = Object.freeze({ ir: "bit_or", opKind: NATIVE_SUBSET_OP.BITOP });
BIN_OP_MAP["^"] = Object.freeze({ ir: "bit_xor", opKind: NATIVE_SUBSET_OP.BITOP });

const PKG_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function sha256Hex(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function stripSha256Prefix(s) {
  if (typeof s !== "string") return "";
  return s.startsWith("sha256:") ? s.slice(7) : s;
}

function pushFramedStr(hasher, str) {
  const bytes = Buffer.from(String(str), "utf8");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(bytes.length, 0);
  hasher.update(lenBuf);
  hasher.update(bytes);
}

function pushFramedU32(hasher, n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0, 0);
  hasher.update(b);
}

function pushFramedI32(hasher, n) {
  const b = Buffer.alloc(4);
  b.writeInt32BE(n | 0, 0);
  hasher.update(b);
}

function hashNativeExprCanonical(hasher, expr) {
  if (expr.kind === "int_lit") {
    pushFramedStr(hasher, "int_lit");
    pushFramedI32(hasher, expr.value);
  } else if (expr.kind === "var") {
    pushFramedStr(hasher, "var");
    pushFramedStr(hasher, expr.name);
  } else if (expr.kind === "unary_neg") {
    pushFramedStr(hasher, "unary_neg");
    hashNativeExprCanonical(hasher, expr.operand);
  } else if (expr.kind === "bin_op") {
    pushFramedStr(hasher, "bin_op");
    pushFramedStr(hasher, expr.op);
    hashNativeExprCanonical(hasher, expr.left);
    hashNativeExprCanonical(hasher, expr.right);
  } else if (expr.kind === "ct_select") {
    pushFramedStr(hasher, "ct_select");
    hashNativeExprCanonical(hasher, expr.cond);
    hashNativeExprCanonical(hasher, expr.then_val);
    hashNativeExprCanonical(hasher, expr.else_val);
  } else if (expr.kind === "call") {
    pushFramedStr(hasher, "call");
    pushFramedStr(hasher, expr.target);
    pushFramedU32(hasher, expr.args.length);
    for (let i = 0; i < expr.args.length; i++) {
      hashNativeExprCanonical(hasher, expr.args[i]);
    }
  } else if (expr.kind === "cap_mem_op") {
    pushFramedStr(hasher, "cap_mem_op");
    pushFramedStr(hasher, expr.op);
    pushFramedU32(hasher, expr.args.length);
    for (let i = 0; i < expr.args.length; i++) {
      hashNativeExprCanonical(hasher, expr.args[i]);
    }
  } else {
    throw new Error("cannot canonical-hash unsupported expr kind: " + String(expr && expr.kind));
  }
}

function hashNativeBlockCanonical(hasher, stmts) {
  pushFramedU32(hasher, stmts.length);
  for (let i = 0; i < stmts.length; i++) {
    const s = stmts[i];
    if (s.kind === "let") {
      pushFramedStr(hasher, "let");
      pushFramedStr(hasher, s.name);
      hashNativeExprCanonical(hasher, s.expr);
    } else if (s.kind === "return") {
      pushFramedStr(hasher, "return");
      hashNativeExprCanonical(hasher, s.expr);
    } else if (s.kind === "if") {
      pushFramedStr(hasher, "if");
      hashNativeExprCanonical(hasher, s.cond);
      hashNativeBlockCanonical(hasher, s.then_body);
      hashNativeBlockCanonical(hasher, s.else_body);
    } else if (s.kind === "match") {
      pushFramedStr(hasher, "match");
      hashNativeExprCanonical(hasher, s.scrutinee);
      pushFramedU32(hasher, s.arms.length);
      for (let j = 0; j < s.arms.length; j++) {
        pushFramedI32(hasher, s.arms[j].value);
        hashNativeBlockCanonical(hasher, s.arms[j].body);
      }
      hashNativeBlockCanonical(hasher, s.default_body);
    } else {
      throw new Error("cannot canonical-hash unsupported stmt kind: " + String(s && s.kind));
    }
  }
}

/**
 * Deterministic length-framed canonical SHA-256 of a galerina.native-subset-ir.v2 module.
 * Matches Rust ir::canonical_module_sha256 byte-for-byte.
 */

function hashGirCfgBlocksCanonical(hasher, blocks) {
  pushFramedStr(hasher, "gir_cfg_blocks.v1");
  pushFramedU32(hasher, blocks.length);
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    pushFramedI32(hasher, b.id | 0);
    const ops = Array.isArray(b.ops) ? b.ops : [];
    pushFramedU32(hasher, ops.length);
    for (let j = 0; j < ops.length; j++) pushFramedStr(hasher, String(ops[j]));
    const term = b.terminator || {};
    pushFramedStr(hasher, String(term.kind || ""));
    pushFramedI32(hasher, Number.isInteger(term.target) ? term.target : -1);
    pushFramedI32(hasher, Number.isInteger(term.then_target) ? term.then_target : -1);
    pushFramedI32(hasher, Number.isInteger(term.else_target) ? term.else_target : -1);
    const tList = Array.isArray(term.targets) ? term.targets : [];
    pushFramedU32(hasher, tList.length);
    for (let k = 0; k < tList.length; k++) pushFramedI32(hasher, tList[k] | 0);
    pushFramedU32(hasher, term.secret_condition === true ? 1 : 0);
  }
}

function isValidPassiveSourceId(s) {
  if (typeof s !== "string" || s.length === 0 || s.length > 64) return false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    const ok =
      (c >= 97 && c <= 122) ||
      (c >= 65 && c <= 90) ||
      (c >= 48 && c <= 57) ||
      c === 95 || c === 45 || c === 46;
    if (!ok) return false;
  }
  return true;
}

/**
 * Hardware-agnostic passive thermal probe (Linux/ARM sysfs thermal zones; never requires HWiNFO).
 * Returns null when no passive OS sensor file is readable, so callers fail closed (K3 0 UNKNOWN)
 * unless an explicit valid passive thermal reading is provided.
 */
export function readPassiveThermalReading({ probeLinuxSysfs = true } = {}) {
  if (probeLinuxSysfs && process.platform === "linux") {
    try {
      const baseDir = "/sys/class/thermal";
      if (fs.existsSync(baseDir)) {
        const entries = fs.readdirSync(baseDir);
        let maxTenthsC = null;
        for (let i = 0; i < entries.length; i++) {
          const name = entries[i];
          if (!name.startsWith("thermal_zone")) continue;
          const tempPath = path.join(baseDir, name, "temp");
          if (!fs.existsSync(tempPath)) continue;
          const raw = fs.readFileSync(tempPath, "utf8").trim();
          const milliC = Number.parseInt(raw, 10);
          if (!Number.isInteger(milliC) || milliC < -40000 || milliC > 200000) continue;
          const tenthsC = Math.round(milliC / 100);
          if (maxTenthsC === null || tenthsC > maxTenthsC) maxTenthsC = tenthsC;
        }
        if (maxTenthsC !== null) {
          const isArm = process.arch === "arm64" || process.arch === "arm";
          return Object.freeze({
            schema: PASSIVE_THERMAL_READING_SCHEMA,
            device_class: isArm ? "arm" : "cpu",
            source: isArm ? "arm-thermal-zone" : "linux-sysfs-thermal",
            temp_tenths_c: maxTenthsC,
            sensor_age_ms: 0,
            max_sensor_age_ms: PASSIVE_THERMAL_DEFAULTS.maxSensorAgeMs,
            pause_tenths_c: PASSIVE_THERMAL_DEFAULTS.pauseTenthsC,
            hard_stop_tenths_c: PASSIVE_THERMAL_DEFAULTS.hardStopTenthsC,
          });
        }
      }
    } catch {
      return null;
    }
  }
  return null;
}

function isValidThermalNonce(s) {
  if (typeof s !== "string" || s.length === 0 || s.length > 128) return false;
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    const ok =
      (c >= 97 && c <= 122) ||
      (c >= 65 && c <= 90) ||
      (c >= 48 && c <= 57) ||
      c === 95 ||
      c === 45;
    if (!ok) return false;
  }
  return true;
}

function isLowerHexExact(s, expectedLen) {
  if (typeof s !== "string" || s.length !== expectedLen) return false;
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    const ok = (c >= 48 && c <= 57) || (c >= 97 && c <= 102);
    if (!ok) return false;
  }
  return true;
}

function isValidEd25519SigBase64(s) {
  if (typeof s !== "string" || s.length !== 88) return false;
  if (s.charCodeAt(86) !== 61 || s.charCodeAt(87) !== 61) return false;
  for (let i = 0; i < 86; i += 1) {
    const c = s.charCodeAt(i);
    const ok =
      (c >= 65 && c <= 90) ||
      (c >= 97 && c <= 122) ||
      (c >= 48 && c <= 57) ||
      c === 43 ||
      c === 47;
    if (!ok) return false;
  }
  return true;
}

function frameThermalField(v) {
  const s = String(v);
  return String(s.length) + ":" + s + "\n";
}

const FORBIDDEN_THERMAL_KEY_FIELDS = Object.freeze([
  "public_key",
  "pubkey",
  "sensor_public_key",
  "sensor_pubkey_hex",
  "spki",
  "jwk",
  "cert",
  "certificate",
]);

const MAX_FUTURE_CLOCK_SKEW_MS = 1000;

export function extractEd25519RawPubkeyHex(publicKey) {
  if (publicKey === undefined || publicKey === null) return "";
  try {
    const keyObj = typeof publicKey === "string" ? crypto.createPublicKey(publicKey) : publicKey;
    if (!keyObj || keyObj.asymmetricKeyType !== "ed25519") return "";
    const der = keyObj.export({ type: "spki", format: "der" });
    if (!Buffer.isBuffer(der) || der.length !== 44) return "";
    return der.subarray(12, 44).toString("hex");
  } catch {
    return "";
  }
}

export function computeSensorKeyId(publicKey) {
  if (publicKey === undefined || publicKey === null) return "";
  try {
    const keyObj = typeof publicKey === "string" ? crypto.createPublicKey(publicKey) : publicKey;
    if (!keyObj || keyObj.asymmetricKeyType !== "ed25519") return "";
    const der = keyObj.export({ type: "spki", format: "der" });
    return crypto.createHash("sha256").update(der).digest("hex").slice(0, 16);
  } catch {
    return "";
  }
}

export function computePassiveThermalReadingPreimage(reading) {
  const maxAge = reading.max_sensor_age_ms === undefined ? PASSIVE_THERMAL_DEFAULTS.maxSensorAgeMs : reading.max_sensor_age_ms;
  const pauseC = reading.pause_tenths_c === undefined ? PASSIVE_THERMAL_DEFAULTS.pauseTenthsC : reading.pause_tenths_c;
  const hardStopC = reading.hard_stop_tenths_c === undefined ? PASSIVE_THERMAL_DEFAULTS.hardStopTenthsC : reading.hard_stop_tenths_c;
  return (
    PASSIVE_THERMAL_READING_SCHEMA + "\n" +
    frameThermalField(reading.device_class) +
    frameThermalField(reading.source) +
    frameThermalField(reading.temp_tenths_c) +
    frameThermalField(reading.sensor_age_ms) +
    frameThermalField(reading.sampled_at_ms) +
    frameThermalField(maxAge) +
    frameThermalField(pauseC) +
    frameThermalField(hardStopC) +
    frameThermalField(reading.nonce) +
    frameThermalField(reading.sensor_key_id)
  );
}

export function computePassiveThermalReadingDigest(reading) {
  return crypto.createHash("sha256").update(computePassiveThermalReadingPreimage(reading), "utf8").digest("hex");
}

/**
 * Slice 95: Verify Ed25519 hardware-sensor signature on a passive thermal reading
 * against an out-of-band trusted sensorPublicKey (NEVER supplied by the reading itself).
 * Missing signature fields or missing sensorPublicKey => K3 0 UNKNOWN (withhold).
 * Self-supplied key fields, malformed fields, nonce mismatch, key-id mismatch,
 * digest mismatch, or invalid Ed25519 signature => K3 -1 DENY.
 */
export function verifyPassiveThermalReadingSignatureK3(reading, sensorPublicKey, { expectedNonce = undefined } = {}) {
  if (reading === undefined || reading === null) return 0;
  if (typeof reading !== "object" || Array.isArray(reading)) return -1;
  for (let i = 0; i < FORBIDDEN_THERMAL_KEY_FIELDS.length; i += 1) {
    if (reading[FORBIDDEN_THERMAL_KEY_FIELDS[i]] !== undefined) return -1;
  }
  if (
    reading.nonce === undefined || reading.nonce === null ||
    reading.sensor_key_id === undefined || reading.sensor_key_id === null ||
    reading.signature_ed25519 === undefined || reading.signature_ed25519 === null ||
    reading.reading_sha256 === undefined || reading.reading_sha256 === null
  ) {
    return 0;
  }
  if (!isValidThermalNonce(reading.nonce)) return -1;
  if (expectedNonce !== undefined && reading.nonce !== expectedNonce) return -1;
  if (!isLowerHexExact(reading.sensor_key_id, 16)) return -1;
  if (!isValidEd25519SigBase64(reading.signature_ed25519)) return -1;
  if (!isLowerHexExact(reading.reading_sha256, 64)) return -1;
  if (!Number.isInteger(reading.sampled_at_ms) || reading.sampled_at_ms <= 0) return -1;
  const expectedDigest = computePassiveThermalReadingDigest(reading);
  if (reading.reading_sha256 !== expectedDigest) return -1;
  if (sensorPublicKey === undefined || sensorPublicKey === null) return 0;
  const expectedKeyId = computeSensorKeyId(sensorPublicKey);
  if (expectedKeyId.length !== 16 || reading.sensor_key_id !== expectedKeyId) return -1;
  try {
    const keyObj = typeof sensorPublicKey === "string" ? crypto.createPublicKey(sensorPublicKey) : sensorPublicKey;
    const preimageBytes = Buffer.from(computePassiveThermalReadingPreimage(reading), "utf8");
    const sigBytes = Buffer.from(reading.signature_ed25519, "base64");
    if (sigBytes.length !== 64) return -1;
    const valid = crypto.verify(null, preimageBytes, keyObj, sigBytes);
    return valid === true ? 1 : -1;
  } catch {
    return -1;
  }
}

export function evaluatePassiveThermalReadingK3(
  reading,
  { sensorPublicKey = undefined, expectedNonce = undefined, nowMs = undefined } = {},
) {
  if (reading === undefined || reading === null) return 0;
  if (typeof reading !== "object" || Array.isArray(reading)) return -1;
  for (let i = 0; i < FORBIDDEN_THERMAL_KEY_FIELDS.length; i += 1) {
    if (reading[FORBIDDEN_THERMAL_KEY_FIELDS[i]] !== undefined) return -1;
  }
  if (reading.schema !== PASSIVE_THERMAL_READING_SCHEMA) return -1;
  if (typeof reading.device_class !== "string" || ALLOWED_THERMAL_DEVICE_CLASSES[reading.device_class] !== true) return -1;
  if (!isValidPassiveSourceId(reading.source)) return -1;
  if (!Number.isInteger(reading.temp_tenths_c) || !Number.isInteger(reading.sensor_age_ms)) return -1;
  if (!Number.isInteger(reading.sampled_at_ms) || reading.sampled_at_ms <= 0) return -1;
  const maxAge = reading.max_sensor_age_ms === undefined ? PASSIVE_THERMAL_DEFAULTS.maxSensorAgeMs : reading.max_sensor_age_ms;
  const pauseC = reading.pause_tenths_c === undefined ? PASSIVE_THERMAL_DEFAULTS.pauseTenthsC : reading.pause_tenths_c;
  const hardStopC = reading.hard_stop_tenths_c === undefined ? PASSIVE_THERMAL_DEFAULTS.hardStopTenthsC : reading.hard_stop_tenths_c;
  if (!Number.isInteger(maxAge) || !Number.isInteger(pauseC) || !Number.isInteger(hardStopC)) return -1;
  const currentMs = nowMs === undefined ? Date.now() : nowMs;
  if (!Number.isInteger(currentMs) || currentMs <= 0) return 0;
  if (reading.sampled_at_ms > currentMs + MAX_FUTURE_CLOCK_SKEW_MS) return -1;
  const wallAgeMs = currentMs > reading.sampled_at_ms ? currentMs - reading.sampled_at_ms : 0;
  const effectiveAgeMs = reading.sensor_age_ms < 0
    ? reading.sensor_age_ms
    : (wallAgeMs > reading.sensor_age_ms ? wallAgeMs : reading.sensor_age_ms);
  const clampedEffectiveAge = effectiveAgeMs > 2147483647 ? 2147483647 : effectiveAgeMs;
  const baseThermalK3 = wasmPolicy.nabPassiveThermalGateK3(
    1,
    clampedEffectiveAge,
    maxAge,
    reading.temp_tenths_c,
    pauseC,
    hardStopC,
  );
  const sigK3 = verifyPassiveThermalReadingSignatureK3(reading, sensorPublicKey, { expectedNonce });
  return wasmPolicy.nabAuthenticatedThermalGateK3(baseThermalK3, sigK3);
}

function extractGirCfgBlocksForNative(girFlow) {
  if (!girFlow || !Array.isArray(girFlow.blocks) || girFlow.blocks.length === 0) {
    throw new Error("flow " + String(girFlow && girFlow.name) + " missing Slice 92 block-level GIR v2 CFG");
  }
  const idToInt = Object.create(null);
  for (let i = 0; i < girFlow.blocks.length; i++) {
    const b = girFlow.blocks[i];
    if (!b || (typeof b.id !== "string" && !Number.isInteger(b.id))) {
      throw new Error("invalid GIR v2 CFG block id in flow " + String(girFlow.name));
    }
    const key = String(b.id);
    if (Object.prototype.hasOwnProperty.call(idToInt, key)) {
      throw new Error("duplicate GIR v2 CFG block id " + key + " in flow " + String(girFlow.name));
    }
    idToInt[key] = i;
  }
  const mapTarget = (raw) => {
    if (raw === undefined || raw === null) return undefined;
    const key = String(raw);
    if (!Object.prototype.hasOwnProperty.call(idToInt, key)) {
      return -999999; // preserve dangling target for fail-closed Rust refusal
    }
    return idToInt[key];
  };
  const out = [];
  for (let i = 0; i < girFlow.blocks.length; i++) {
    const b = girFlow.blocks[i];
    if (!Array.isArray(b.ops) || !b.terminator || typeof b.terminator.kind !== "string") {
      throw new Error("invalid GIR v2 CFG block in flow " + String(girFlow.name));
    }
    const ops = [];
    for (let j = 0; j < b.ops.length; j++) {
      const op = b.ops[j];
      if (typeof op === "string") ops.push(op);
      else if (op && typeof op === "object" && typeof op.opcode === "string") ops.push(op.opcode);
      else throw new Error("unsupported GIR v2 CFG op in flow " + String(girFlow.name));
    }
    const t = b.terminator;
    const term = {
      kind: t.kind,
      secret_condition:
        t.secretCondition === true ||
        t.secret_condition === true ||
        t.secretBranch === true ||
        t.condTaint === "secret" ||
        t.condTaint === 1,
    };
    const tgt = mapTarget(t.target);
    if (tgt !== undefined) term.target = tgt;
    const thenT = mapTarget(t.then_target !== undefined ? t.then_target : t.thenTarget);
    const elseT = mapTarget(t.else_target !== undefined ? t.else_target : t.elseTarget);
    if (thenT !== undefined) term.then_target = thenT;
    if (elseT !== undefined) term.else_target = elseT;
    if (Array.isArray(t.targets)) {
      const mapped = [];
      for (let k = 0; k < t.targets.length; k++) mapped.push(mapTarget(t.targets[k]));
      term.targets = mapped;
    }
    out.push({ id: i, ops, terminator: term });
  }
  return out;
}

export function computeCanonicalNativeModuleSha256(nativeModule) {
  const h = crypto.createHash("sha256");
  pushFramedStr(h, "galerina.native-module-canonical.v2");
  pushFramedStr(h, nativeModule.schema);
  pushFramedStr(h, nativeModule.gir_v2_hash);
  pushFramedU32(h, nativeModule.flows.length);
  for (let i = 0; i < nativeModule.flows.length; i++) {
    const f = nativeModule.flows[i];
    pushFramedStr(h, f.name);
    pushFramedU32(h, f.params.length);
    for (let j = 0; j < f.params.length; j++) pushFramedStr(h, f.params[j]);
    const sp = Array.isArray(f.secret_params) ? f.secret_params : [];
    pushFramedU32(h, sp.length);
    for (let j = 0; j < sp.length; j++) pushFramedStr(h, sp[j]);
    hashNativeBlockCanonical(h, f.body);
    hashGirCfgBlocksCanonical(h, Array.isArray(f.gir_cfg_blocks) ? f.gir_cfg_blocks : []);
  }
  return h.digest("hex");
}

export function buildNativeAttestationEnvelope({ verifiedUnit, girV2Hash, nativeModule }) {
  const moduleSha = computeCanonicalNativeModuleSha256(nativeModule);
  const girHex = stripSha256Prefix(girV2Hash);
  const unitHmacHex = stripSha256Prefix(verifiedUnit && verifiedUnit.hmac ? verifiedUnit.hmac : "");
  const unitId = verifiedUnit && typeof verifiedUnit.witnessDigest === "string"
    ? verifiedUnit.witnessDigest
    : "unit:" + girHex.slice(0, 16);
  return Object.freeze({
    schema: NATIVE_ATTESTATION_SCHEMA,
    backend: "cranelift-aot",
    gir_v2_hash: girHex,
    module_sha256: moduleSha,
    unit_id: unitId,
    unit_hmac_sha256: unitHmacHex,
    post_opt_verdict: verifiedUnit && verifiedUnit.postOptVerdict === 1 ? 1 : -1,
  });
}

function loadPinnedWasm() {
  for (const rel of Object.keys(PINS)) {
    const abs = path.join(PKG_DIR, rel);
    const bytes = fs.readFileSync(abs);
    const actual = sha256Hex(bytes);
    if (actual !== PINS[rel]) {
      throw new Error("native-aot-backend pin mismatch for " + rel);
    }
  }
  const wasmBytes = fs.readFileSync(path.join(PKG_DIR, "wasm/native_aot_backend.wasm"));
  if (wasmBytes.length !== NATIVE_AOT_BACKEND_WASM_PIN.bytes) {
    throw new Error("native-aot-backend WASM byte length mismatch");
  }
  const mod = new WebAssembly.Module(wasmBytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error("native-aot-backend WASM must have 0 imports");
  }
  const inst = new WebAssembly.Instance(mod, {});
  return Object.freeze(inst.exports);
}

const wasmPolicy = loadPinnedWasm();

export const nativeAotPolicyWasm = wasmPolicy;

export function getNativeBinaryPath() {
  const exeName = process.platform === "win32" ? "galerina-native-aot.exe" : "galerina-native-aot";
  return path.join(PKG_DIR, "native", "target", "release", exeName);
}

function defaultHostTargetTriple() {
  if (process.platform === "win32" && process.arch === "x64") return "x86_64-pc-windows-msvc";
  if (process.platform === "linux" && process.arch === "x64") return "x86_64-unknown-linux-gnu";
  return "";
}

function defaultHostCallConv(triple) {
  if (triple === "x86_64-pc-windows-msvc") return "windows_fastcall";
  if (triple === "x86_64-unknown-linux-gnu") return "system_v";
  return "";
}

function parseIntStrict(text) {
  if (typeof text !== "string" || text.length === 0) return null;
  let i = 0;
  let neg = false;
  if (text.charCodeAt(0) === 45) {
    neg = true;
    i = 1;
    if (text.length === 1) return null;
  }
  let acc = 0n;
  for (; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 48 || c > 57) return null;
    acc = acc * 10n + BigInt(c - 48);
  }
  const signed = neg ? -acc : acc;
  if (signed < -2147483648n || signed > 2147483647n) return null;
  return Number(signed);
}

function parseBindingNameAndType(raw) {
  if (typeof raw !== "string") return null;
  const idx = raw.indexOf(":");
  if (idx <= 0) return null;
  const name = raw.slice(0, idx).trim();
  const typeName = raw.slice(idx + 1).trim();
  if (name.length === 0 || typeName.length === 0) return null;
  return { name, typeName };
}

function requireSubsetOp(opKind, context) {
  const v = wasmPolicy.nabSubsetOpGateK3(opKind);
  if (v !== 1) {
    throw new Error("native subset refused opKind " + opKind + " (" + context + "): K3 " + v);
  }
}

function lowerAstExpr(node, allowedFlowNames) {
  if (!node || typeof node !== "object") {
    throw new Error("missing AST expression node");
  }
  if (node.kind === "numberLiteral") {
    requireSubsetOp(NATIVE_SUBSET_OP.INT_LITERAL, "numberLiteral");
    const val = parseIntStrict(String(node.value));
    if (val === null) {
      throw new Error("non-i32 numeric literal refused by native subset: " + String(node.value));
    }
    return { kind: "int_lit", value: val };
  }
  if (node.kind === "identifier") {
    requireSubsetOp(NATIVE_SUBSET_OP.LOCAL_OR_PARAM, "identifier");
    if (typeof node.value !== "string" || node.value.length === 0) {
      throw new Error("invalid identifier");
    }
    return { kind: "var", name: node.value };
  }
  if (node.kind === "unaryExpr") {
    if (node.value !== "-" || !Array.isArray(node.children) || node.children.length !== 1) {
      requireSubsetOp(-1, "unaryExpr:" + String(node.value));
    }
    requireSubsetOp(NATIVE_SUBSET_OP.UNARY_NEG, "unaryNeg");
    return { kind: "unary_neg", operand: lowerAstExpr(node.children[0], allowedFlowNames) };
  }
  if (node.kind === "binaryExpr") {
    const info = Object.prototype.hasOwnProperty.call(BIN_OP_MAP, node.value)
      ? BIN_OP_MAP[node.value]
      : null;
    if (!info || !Array.isArray(node.children) || node.children.length !== 2) {
      requireSubsetOp(-1, "binaryExpr:" + String(node.value));
    }
    requireSubsetOp(info.opKind, "binaryExpr:" + node.value);
    return {
      kind: "bin_op",
      op: info.ir,
      left: lowerAstExpr(node.children[0], allowedFlowNames),
      right: lowerAstExpr(node.children[1], allowedFlowNames),
    };
  }
  if (node.kind === "callExpr") {
    const target = node.value;
    const children = Array.isArray(node.children) ? node.children : [];
    if (target === "ct_select" && children.length === 3) {
      requireSubsetOp(NATIVE_SUBSET_OP.CT_SELECT, "ct_select");
      return {
        kind: "ct_select",
        cond: lowerAstExpr(children[0], allowedFlowNames),
        then_val: lowerAstExpr(children[1], allowedFlowNames),
        else_val: lowerAstExpr(children[2], allowedFlowNames),
      };
    }
    if (
      (target === "cap_alloc_secret" && children.length === 1) ||
      (target === "cap_write_i32" && children.length === 3) ||
      (target === "cap_read_i32" && children.length === 2) ||
      (target === "cap_free_erase" && children.length === 1)
    ) {
      requireSubsetOp(NATIVE_SUBSET_OP.CT_SELECT, target);
      const opName =
        target === "cap_alloc_secret"
          ? "alloc_secret"
          : target === "cap_write_i32"
            ? "write_i32"
            : target === "cap_read_i32"
              ? "read_i32"
              : "free_erase";
      const capArgs = [];
      for (let i = 0; i < children.length; i++) {
        capArgs.push(lowerAstExpr(children[i], allowedFlowNames));
      }
      return { kind: "cap_mem_op", op: opName, args: capArgs };
    }
    if (typeof target !== "string" || !Object.prototype.hasOwnProperty.call(allowedFlowNames, target)) {
      requireSubsetOp(-1, "callExpr:" + String(target));
    }
    requireSubsetOp(NATIVE_SUBSET_OP.LOCAL_OR_PARAM, "callExpr");
    const args = [];
    for (let i = 0; i < children.length; i++) {
      args.push(lowerAstExpr(children[i], allowedFlowNames));
    }
    return { kind: "call", target, args };
  }
  requireSubsetOp(-1, "expr:" + String(node.kind));
}

function lowerAstBlock(blockNode, allowedFlowNames) {
  if (!blockNode || blockNode.kind !== "block" || !Array.isArray(blockNode.children)) {
    throw new Error("expected block AST node");
  }
  const stmts = [];
  for (let i = 0; i < blockNode.children.length; i++) {
    const child = blockNode.children[i];
    if (child.kind === "letDecl") {
      requireSubsetOp(NATIVE_SUBSET_OP.LET_BIND, "letDecl");
      const parsed = parseBindingNameAndType(child.value);
      if (!parsed || (parsed.typeName !== "Int" && parsed.typeName !== "Bool")) {
        throw new Error("native subset allows only Int/Bool let bindings: " + String(child.value));
      }
      if (!Array.isArray(child.children) || child.children.length !== 1) {
        throw new Error("invalid letDecl initializer");
      }
      stmts.push({
        kind: "let",
        name: parsed.name,
        expr: lowerAstExpr(child.children[0], allowedFlowNames),
      });
    } else if (child.kind === "returnStmt") {
      requireSubsetOp(NATIVE_SUBSET_OP.RETURN_I32, "returnStmt");
      if (!Array.isArray(child.children) || child.children.length !== 1) {
        throw new Error("returnStmt must return exactly one i32 expression");
      }
      stmts.push({
        kind: "return",
        expr: lowerAstExpr(child.children[0], allowedFlowNames),
      });
    } else if (child.kind === "ifStmt") {
      requireSubsetOp(NATIVE_SUBSET_OP.IF_EXPLICIT_EXIT, "ifStmt");
      if (!Array.isArray(child.children) || child.children.length !== 3) {
        throw new Error("ifStmt requires explicit cond, then-block, and else-block");
      }
      stmts.push({
        kind: "if",
        cond: lowerAstExpr(child.children[0], allowedFlowNames),
        then_body: lowerAstBlock(child.children[1], allowedFlowNames),
        else_body: lowerAstBlock(child.children[2], allowedFlowNames),
      });
    } else if (child.kind === "matchExpr" || child.kind === "matchStmt") {
      requireSubsetOp(NATIVE_SUBSET_OP.MATCH_TERMINAL_DEFAULT, "match");
      if (!Array.isArray(child.children) || child.children.length < 2) {
        throw new Error("match requires scrutinee and terminal default arm");
      }
      const scrutinee = lowerAstExpr(child.children[0], allowedFlowNames);
      const arms = [];
      let defaultBody = null;
      for (let j = 1; j < child.children.length; j++) {
        const arm = child.children[j];
        if (!arm || arm.kind !== "matchArm" || !Array.isArray(arm.children) || arm.children.length !== 1) {
          throw new Error("invalid matchArm");
        }
        const armChild = arm.children[0];
        const armStmts = armChild.kind === "block"
          ? lowerAstBlock(armChild, allowedFlowNames)
          : armChild.kind === "returnStmt"
            ? [
                {
                  kind: "return",
                  expr: lowerAstExpr(armChild.children[0], allowedFlowNames),
                },
              ]
            : null;
        if (!armStmts) {
          throw new Error("matchArm body must be block or returnStmt");
        }
        if (arm.value === "_") {
          if (j !== child.children.length - 1) {
            throw new Error("match wildcard arm must be terminal");
          }
          defaultBody = armStmts;
        } else {
          const lit = parseIntStrict(String(arm.value));
          if (lit === null) {
            throw new Error("match arm pattern must be i32 literal or _: " + String(arm.value));
          }
          arms.push({ value: lit, body: armStmts });
        }
      }
      if (!defaultBody) {
        throw new Error("match missing terminal default _ arm");
      }
      stmts.push({
        kind: "match",
        scrutinee,
        arms,
        default_body: defaultBody,
      });
    } else {
      requireSubsetOp(-1, "stmt:" + String(child.kind));
    }
  }
  return stmts;
}

/**
 * Mandatory Slice 87 program-bound VerifiedUnit check for every native entry point.
 */
function enforceNativeVerifiedUnit({ girV2, verifiedUnit, postOptRewrite, declaredHashes = [] }) {
  const bound = admitBoundBackendGirV2({
    canonicalGirV2: girV2,
    postOptRewrite,
    verifiedUnit,
    backendTarget: "cranelift-aot",
    declaredHashes,
    allowFreshIdentity: false,
    reverifyGirV2: validateGirV2ProgramInvariantsK3,
  });
  let releasedOk = false;
  let relVerdict = bound.verdict;
  if (bound.ok && bound.verifiedUnit) {
    const rel = verifyReleasedBackendGirV2(bound.verifiedUnit, bound.girV2, "cranelift-aot");
    releasedOk = rel.ok;
    relVerdict = rel.verdict;
  }
  const unitPresent = verifiedUnit ? 1 : 0;
  const unitBackendMatches =
    verifiedUnit && verifiedUnit.backendTarget === "cranelift-aot" ? 1 : -1;
  const unitProgramBound = bound.ok && releasedOk ? 1 : -1;
  const unitVerdict = wasmPolicy.nabVerifiedUnitGateK3(
    unitPresent,
    unitBackendMatches,
    unitProgramBound,
    relVerdict,
  );
  return Object.freeze({
    ok: unitVerdict === 1 && bound.ok && releasedOk,
    verdict: unitVerdict,
    verifiedUnit: unitVerdict === 1 ? bound.verifiedUnit : null,
    girV2: bound.girV2 || girV2,
    girV2Hash: bound.afterHash || (girV2 ? computeGIRV2Hash(girV2) : ""),
  });
}

/**
 * Lower a Slice-87-verified GIR v2 + AST module to the closed Slice 89 native scalar subset IR.
 */
export function lowerVerifiedGirV2ToNativeSubset({
  girV2,
  ast,
  verifiedUnit,
  postOptRewrite,
  entryFlowName = undefined,
} = {}) {
  const unitCheck = enforceNativeVerifiedUnit({ girV2, verifiedUnit, postOptRewrite });
  if (!unitCheck.ok) {
    return Object.freeze({
      ok: false,
      verdict: unitCheck.verdict,
      subsetVerdict: 0,
      unitVerdict: unitCheck.verdict,
      error: "mandatory Slice 87 cranelift-aot VerifiedUnit check failed (K3 " + unitCheck.verdict + ")",
      nativeModule: null,
      verifiedUnit: null,
    });
  }
  const verifiedGir = unitCheck.girV2;
  if (!ast || ast.kind !== "program" || !Array.isArray(ast.children)) {
    return Object.freeze({
      ok: false,
      verdict: -1,
      subsetVerdict: -1,
      unitVerdict: unitCheck.verdict,
      error: "missing or invalid AST program",
      nativeModule: null,
      verifiedUnit: null,
    });
  }

  // Enforce closed subset on GIR v2 metadata: pure flows only, zero effects, zero secrets, Int params only.
  const girFlowByName = Object.create(null);
  const allowedFlowNames = Object.create(null);
  const girFlows = Array.isArray(verifiedGir.flows) ? verifiedGir.flows : [];
  for (let i = 0; i < girFlows.length; i++) {
    const f = girFlows[i];
    if (!f || typeof f.name !== "string") {
      return Object.freeze({
        ok: false,
        verdict: -1,
        subsetVerdict: -1,
        unitVerdict: unitCheck.verdict,
        error: "invalid GIR v2 flow entry",
        nativeModule: null,
        verifiedUnit: null,
      });
    }
    if (f.qualifier !== "pure") {
      return Object.freeze({
        ok: false,
        verdict: -1,
        subsetVerdict: -1,
        unitVerdict: unitCheck.verdict,
        error: "Slice 89 native subset refuses non-pure flow: " + f.name + " (" + f.qualifier + ")",
        nativeModule: null,
        verifiedUnit: null,
      });
    }
    if (
      f.allowedEffectsMask !== 0 ||
      (f.effects && Array.isArray(f.effects.declared) && f.effects.declared.length > 0) ||
      (f.effects && Array.isArray(f.effects.observed) && f.effects.observed.length > 0)
    ) {
      return Object.freeze({
        ok: false,
        verdict: -1,
        subsetVerdict: -1,
        unitVerdict: unitCheck.verdict,
        error: "Slice 89 native subset refuses effectful flow: " + f.name,
        nativeModule: null,
        verifiedUnit: null,
      });
    }
    if (f.protected_values !== undefined && !Array.isArray(f.protected_values)) {
      return Object.freeze({
        ok: false,
        verdict: -1,
        subsetVerdict: -1,
        unitVerdict: unitCheck.verdict,
        error: "invalid protected_values metadata on flow: " + f.name,
        nativeModule: null,
        verifiedUnit: null,
      });
    }
    const pTypes = Array.isArray(f.paramTypes) ? f.paramTypes : [];
    if ((!entryFlowName || f.name === entryFlowName) && pTypes.length > MAX_NATIVE_PARAMS) {
      return Object.freeze({
        ok: false,
        verdict: -1,
        subsetVerdict: -1,
        unitVerdict: unitCheck.verdict,
        error: "flow " + f.name + " exceeds max native params (" + MAX_NATIVE_PARAMS + ")",
        nativeModule: null,
        verifiedUnit: null,
      });
    }
    for (let j = 0; j < pTypes.length; j++) {
      if (pTypes[j] !== "Int") {
        return Object.freeze({
          ok: false,
          verdict: -1,
          subsetVerdict: -1,
          unitVerdict: unitCheck.verdict,
          error: "flow " + f.name + " has non-Int param type: " + String(pTypes[j]),
          nativeModule: null,
          verifiedUnit: null,
        });
      }
    }
    girFlowByName[f.name] = f;
    allowedFlowNames[f.name] = true;
  }

  const nativeFlows = [];
  try {
    for (let i = 0; i < ast.children.length; i++) {
      const decl = ast.children[i];
      if (!decl || decl.kind !== "pureFlowDecl") {
        return Object.freeze({
          ok: false,
          verdict: -1,
          subsetVerdict: -1,
          unitVerdict: unitCheck.verdict,
          error: "Slice 89 native subset admits only pureFlowDecl, got: " + String(decl && decl.kind),
          nativeModule: null,
          verifiedUnit: null,
        });
      }
      const name = decl.value;
      if (!Object.prototype.hasOwnProperty.call(girFlowByName, name)) {
        throw new Error("AST flow missing from verified GIR v2: " + String(name));
      }
      const params = [];
      let returnType = null;
      let bodyNode = null;
      const children = Array.isArray(decl.children) ? decl.children : [];
      for (let j = 0; j < children.length; j++) {
        const c = children[j];
        if (c.kind === "paramDecl") {
          const parsed = parseBindingNameAndType(c.value);
          if (!parsed || parsed.typeName !== "Int") {
            throw new Error("non-Int param in flow " + name + ": " + String(c.value));
          }
          params.push(parsed.name);
        } else if (c.kind === "typeRef") {
          returnType = c.value;
        } else if (c.kind === "block") {
          bodyNode = c;
        }
      }
      if (returnType !== "Int" && returnType !== "Bool") {
        throw new Error("flow " + name + " must return Int or Bool, got: " + String(returnType));
      }
      if (!bodyNode) {
        throw new Error("flow " + name + " missing body block");
      }
      if (entryFlowName && params.length > MAX_NATIVE_PARAMS && name !== entryFlowName) {
        continue;
      }
      const girF = girFlowByName[name];
      const rawSecrets = Array.isArray(girF.protected_values) ? girF.protected_values : [];
      const paramLookup = Object.create(null);
      for (let j = 0; j < params.length; j++) paramLookup[params[j]] = true;
      const secretParams = [];
      const seenSec = Object.create(null);
      for (let j = 0; j < rawSecrets.length; j++) {
        const sp = rawSecrets[j];
        if (typeof sp !== "string" || !Object.prototype.hasOwnProperty.call(paramLookup, sp)) {
          throw new Error("protected_values entry " + String(sp) + " is not a declared param of flow " + name);
        }
        if (!Object.prototype.hasOwnProperty.call(seenSec, sp)) {
          seenSec[sp] = true;
          secretParams.push(sp);
        }
      }
      const body = lowerAstBlock(bodyNode, allowedFlowNames);
      const girCfgBlocks = extractGirCfgBlocksForNative(girF);
      nativeFlows.push({ name, params, secret_params: secretParams, body, gir_cfg_blocks: girCfgBlocks });
    }
  } catch (err) {
    return Object.freeze({
      ok: false,
      verdict: -1,
      subsetVerdict: -1,
      unitVerdict: unitCheck.verdict,
      error: err instanceof Error ? err.message : String(err),
      nativeModule: null,
      verifiedUnit: null,
    });
  }

  // Defense-in-depth JS-side compiler-derived taint check (Rust ir.rs independently re-verifies this too).
  const taintReport = analyzeNativeModuleTaint(nativeFlows);
  const taintVerdict = wasmPolicy.nabSecretTaintGateK3(
    taintReport.hasSecrets ? 1 : 0,
    1,
    taintReport.secretBranchCount,
    taintReport.secretLeakCount,
  );
  if (taintVerdict !== 1) {
    return Object.freeze({
      ok: false,
      verdict: taintVerdict,
      subsetVerdict: -1,
      taintVerdict,
      unitVerdict: unitCheck.verdict,
      error: taintReport.error || "secret taint / constant-time gate refused flow (K3 " + taintVerdict + ")",
      nativeModule: null,
      verifiedUnit: null,
    });
  }

  const nativeModule = Object.freeze({
    schema: NATIVE_SUBSET_IR_SCHEMA,
    gir_v2_hash: stripSha256Prefix(unitCheck.girV2Hash),
    flows: nativeFlows,
  });

  return Object.freeze({
    ok: true,
    verdict: 1,
    subsetVerdict: 1,
    taintVerdict,
    hasSecrets: taintReport.hasSecrets,
    unitVerdict: unitCheck.verdict,
    nativeModule,
    verifiedUnit: unitCheck.verifiedUnit,
    girV2Hash: unitCheck.girV2Hash,
  });
}

function analyzeNativeModuleTaint(flows) {
  const byName = Object.create(null);
  for (let i = 0; i < flows.length; i++) byName[flows[i].name] = flows[i];

  let anySecrets = false;
  let secretBranchCount = 0;
  let secretLeakCount = 0;
  let firstError = "";

  function checkExpr(expr, env) {
    if (expr.kind === "int_lit") return { tainted: false, isCtVerdict: false };
    if (expr.kind === "var") {
      return Object.prototype.hasOwnProperty.call(env, expr.name)
        ? env[expr.name]
        : { tainted: false, isCtVerdict: false };
    }
    if (expr.kind === "unary_neg") {
      const t = checkExpr(expr.operand, env);
      return { tainted: t.tainted, isCtVerdict: false };
    }
    if (expr.kind === "bin_op") {
      const l = checkExpr(expr.left, env);
      const r = checkExpr(expr.right, env);
      return {
        tainted: l.tainted || r.tainted,
        isCtVerdict: expr.op === "eq" || expr.op === "ne",
      };
    }
    if (expr.kind === "ct_select") {
      const c = checkExpr(expr.cond, env);
      const t = checkExpr(expr.then_val, env);
      const e = checkExpr(expr.else_val, env);
      return { tainted: c.tainted || t.tainted || e.tainted, isCtVerdict: false };
    }
    if (expr.kind === "call") {
      const callee = byName[expr.target];
      const calleeSec = Object.create(null);
      if (callee && Array.isArray(callee.secret_params)) {
        for (let i = 0; i < callee.secret_params.length; i++) calleeSec[callee.secret_params[i]] = true;
      }
      let anyArgTainted = false;
      for (let i = 0; i < expr.args.length; i++) {
        const at = checkExpr(expr.args[i], env);
        if (at.tainted) {
          anyArgTainted = true;
          const pname = callee ? callee.params[i] : "";
          if (!Object.prototype.hasOwnProperty.call(calleeSec, pname)) {
            secretLeakCount++;
            if (!firstError) firstError = "secret argument passed to non-secret param " + pname + " of " + expr.target;
          }
        }
      }
      return { tainted: anyArgTainted, isCtVerdict: false };
    }
    return { tainted: false, isCtVerdict: false };
  }

  function cloneTaintEnv(env) {
    const out = Object.create(null);
    const keys = Object.keys(env);
    for (let i = 0; i < keys.length; i++) out[keys[i]] = env[keys[i]];
    return out;
  }

  function checkBlock(flowName, stmts, env) {
    for (let i = 0; i < stmts.length; i++) {
      const s = stmts[i];
      if (s.kind === "let") {
        env[s.name] = checkExpr(s.expr, env);
      } else if (s.kind === "return") {
        const rt = checkExpr(s.expr, env);
        if (rt.tainted && !rt.isCtVerdict) {
          secretLeakCount++;
          if (!firstError) firstError = "secret leak refused in flow " + flowName;
        }
      } else if (s.kind === "if") {
        const ct = checkExpr(s.cond, env);
        if (ct.tainted) {
          secretBranchCount++;
          if (!firstError) firstError = "secret-dependent if branch refused in flow " + flowName;
        }
        checkBlock(flowName, s.then_body, cloneTaintEnv(env));
        checkBlock(flowName, s.else_body, cloneTaintEnv(env));
      } else if (s.kind === "match") {
        const st = checkExpr(s.scrutinee, env);
        if (st.tainted) {
          secretBranchCount++;
          if (!firstError) firstError = "secret-dependent match scrutinee refused in flow " + flowName;
        }
        for (let j = 0; j < s.arms.length; j++) {
          checkBlock(flowName, s.arms[j].body, cloneTaintEnv(env));
        }
        checkBlock(flowName, s.default_body, cloneTaintEnv(env));
      }
    }
  }

  for (let i = 0; i < flows.length; i++) {
    const f = flows[i];
    const env = Object.create(null);
    const secSet = Object.create(null);
    for (let j = 0; j < f.secret_params.length; j++) {
      secSet[f.secret_params[j]] = true;
      anySecrets = true;
    }
    for (let j = 0; j < f.params.length; j++) {
      const p = f.params[j];
      env[p] = { tainted: Object.prototype.hasOwnProperty.call(secSet, p), isCtVerdict: false };
    }
    checkBlock(f.name, f.body, env);
  }

  return Object.freeze({
    hasSecrets: anySecrets,
    secretBranchCount,
    secretLeakCount,
    error: firstError,
  });
}

/**
 * Deterministic exact-fuel reference interpreter for galerina.native-subset-ir.v2.
 */
export function runReferenceInterpreterFlow(nativeModule, flowName, args = [], fuelBudget = 1000) {
  if (!nativeModule || nativeModule.schema !== NATIVE_SUBSET_IR_SCHEMA) {
    return Object.freeze({ k3Verdict: -1, value: 0, remainingFuel: 0, fuelUsed: 0, reason: "bad_module" });
  }
  if (!Number.isInteger(fuelBudget) || fuelBudget < 0 || fuelBudget > MAX_NATIVE_FUEL) {
    return Object.freeze({ k3Verdict: -1, value: 0, remainingFuel: 0, fuelUsed: 0, reason: "invalid_fuel" });
  }
  const flowMap = Object.create(null);
  for (let i = 0; i < nativeModule.flows.length; i++) {
    flowMap[nativeModule.flows[i].name] = nativeModule.flows[i];
  }
  const entry = flowMap[flowName];
  if (!entry) {
    return Object.freeze({ k3Verdict: -1, value: 0, remainingFuel: 0, fuelUsed: 0, reason: "missing_flow" });
  }
  if (!Array.isArray(args) || args.length !== entry.params.length) {
    return Object.freeze({ k3Verdict: -1, value: 0, remainingFuel: 0, fuelUsed: 0, reason: "arity_mismatch" });
  }

  let remaining = fuelBudget;

  function chargeFuel(cost) {
    const v = wasmPolicy.nabFuelChargeK3(remaining, cost);
    if (v === 1) {
      remaining -= cost;
      return 1;
    }
    return v;
  }

  function checkedI32(bigVal) {
    const overflow = bigVal < -2147483648n || bigVal > 2147483647n ? 1 : 0;
    const v = wasmPolicy.nabOverflowGateK3(overflow);
    if (v !== 1) return { ok: false, k3: -1, value: 0 };
    return { ok: true, k3: 1, value: Number(bigVal) };
  }

  function evalExpr(expr, env) {
    if (expr.kind === "int_lit") {
      return { ok: true, k3: 1, value: expr.value | 0 };
    }
    if (expr.kind === "var") {
      if (!Object.prototype.hasOwnProperty.call(env, expr.name)) {
        return { ok: false, k3: -1, value: 0 };
      }
      return { ok: true, k3: 1, value: env[expr.name] | 0 };
    }
    if (expr.kind === "unary_neg") {
      const f = chargeFuel(1);
      if (f !== 1) return { ok: false, k3: f, value: 0 };
      const op = evalExpr(expr.operand, env);
      if (!op.ok) return op;
      return checkedI32(-BigInt(op.value));
    }
    if (expr.kind === "bin_op") {
      const f = chargeFuel(1);
      if (f !== 1) return { ok: false, k3: f, value: 0 };
      const l = evalExpr(expr.left, env);
      if (!l.ok) return l;
      const r = evalExpr(expr.right, env);
      if (!r.ok) return r;
      const a = l.value | 0;
      const b = r.value | 0;
      if (expr.op === "add") return checkedI32(BigInt(a) + BigInt(b));
      if (expr.op === "sub") return checkedI32(BigInt(a) - BigInt(b));
      if (expr.op === "mul") return checkedI32(BigInt(a) * BigInt(b));
      if (expr.op === "eq") return { ok: true, k3: 1, value: a === b ? 1 : 0 };
      if (expr.op === "ne") return { ok: true, k3: 1, value: a !== b ? 1 : 0 };
      if (expr.op === "lt") return { ok: true, k3: 1, value: a < b ? 1 : 0 };
      if (expr.op === "le") return { ok: true, k3: 1, value: a <= b ? 1 : 0 };
      if (expr.op === "gt") return { ok: true, k3: 1, value: a > b ? 1 : 0 };
      if (expr.op === "ge") return { ok: true, k3: 1, value: a >= b ? 1 : 0 };
      if (expr.op === "bit_and") return { ok: true, k3: 1, value: (a & b) | 0 };
      if (expr.op === "bit_or") return { ok: true, k3: 1, value: (a | b) | 0 };
      if (expr.op === "bit_xor") return { ok: true, k3: 1, value: (a ^ b) | 0 };
      return { ok: false, k3: -1, value: 0 };
    }
    if (expr.kind === "ct_select") {
      const f = chargeFuel(1);
      if (f !== 1) return { ok: false, k3: f, value: 0 };
      const c = evalExpr(expr.cond, env);
      if (!c.ok) return c;
      const t = evalExpr(expr.then_val, env);
      if (!t.ok) return t;
      const e = evalExpr(expr.else_val, env);
      if (!e.ok) return e;
      return { ok: true, k3: 1, value: c.value !== 0 ? t.value | 0 : e.value | 0 };
    }
    if (expr.kind === "call") {
      const f = chargeFuel(1);
      if (f !== 1) return { ok: false, k3: f, value: 0 };
      const callee = flowMap[expr.target];
      if (!callee) return { ok: false, k3: -1, value: 0 };
      const calleeEnv = Object.create(null);
      for (let i = 0; i < expr.args.length; i++) {
        const av = evalExpr(expr.args[i], env);
        if (!av.ok) return av;
        calleeEnv[callee.params[i]] = av.value;
      }
      return evalBlock(callee.body, calleeEnv);
    }
    return { ok: false, k3: -1, value: 0 };
  }

  function cloneEnv(env) {
    const out = Object.create(null);
    const keys = Object.keys(env);
    for (let i = 0; i < keys.length; i++) out[keys[i]] = env[keys[i]];
    return out;
  }

  function evalBlock(stmts, env) {
    for (let i = 0; i < stmts.length; i++) {
      const s = stmts[i];
      if (s.kind === "let") {
        const f = chargeFuel(1);
        if (f !== 1) return { ok: false, k3: f, value: 0 };
        const v = evalExpr(s.expr, env);
        if (!v.ok) return v;
        env[s.name] = v.value;
      } else if (s.kind === "return") {
        const f = chargeFuel(1);
        if (f !== 1) return { ok: false, k3: f, value: 0 };
        return evalExpr(s.expr, env);
      } else if (s.kind === "if") {
        const f = chargeFuel(1);
        if (f !== 1) return { ok: false, k3: f, value: 0 };
        const c = evalExpr(s.cond, env);
        if (!c.ok) return c;
        return evalBlock(c.value !== 0 ? s.then_body : s.else_body, cloneEnv(env));
      } else if (s.kind === "match") {
        const f = chargeFuel(1);
        if (f !== 1) return { ok: false, k3: f, value: 0 };
        const sc = evalExpr(s.scrutinee, env);
        if (!sc.ok) return sc;
        for (let j = 0; j < s.arms.length; j++) {
          if (sc.value === s.arms[j].value) {
            return evalBlock(s.arms[j].body, cloneEnv(env));
          }
        }
        return evalBlock(s.default_body, cloneEnv(env));
      } else {
        return { ok: false, k3: -1, value: 0 };
      }
    }
    return { ok: false, k3: -1, value: 0 };
  }

  const rootEnv = Object.create(null);
  for (let i = 0; i < entry.params.length; i++) {
    rootEnv[entry.params[i]] = args[i] | 0;
  }
  const out = evalBlock(entry.body, rootEnv);
  return Object.freeze({
    k3Verdict: out.k3,
    value: out.k3 === 1 ? out.value | 0 : 0,
    remainingFuel: remaining,
    fuelUsed: fuelBudget - remaining,
  });
}

function invokeNativeChildProcess(payload, { sensorPublicKey = undefined, expectedNonce = undefined } = {}) {
  const bin = getNativeBinaryPath();
  if (!fs.existsSync(bin)) {
    throw new Error("native binary not built: " + bin);
  }
  const cliArgs = [];
  if (sensorPublicKey !== undefined && sensorPublicKey !== null) {
    const rawHex = extractEd25519RawPubkeyHex(sensorPublicKey);
    if (rawHex.length === 64) {
      cliArgs.push("--trusted-sensor-pubkey-hex", rawHex);
    }
  }
  if (typeof expectedNonce === "string" && expectedNonce.length > 0) {
    cliArgs.push("--expected-thermal-nonce", expectedNonce);
  }
  const proc = spawnSync(bin, cliArgs, {
    input: JSON.stringify(payload),
    encoding: "utf8",
    timeout: 30000,
    windowsHide: true,
  });
  if (proc.error) {
    throw proc.error;
  }
  const stdout = typeof proc.stdout === "string" ? proc.stdout.trim() : "";
  if (stdout.length === 0) {
    throw new Error("native binary returned empty stdout (status " + proc.status + ")");
  }
  return JSON.parse(stdout);
}

/**
 * Compile a Slice-87-verified GIR v2 flow with Cranelift twice in isolated child processes,
 * verifying byte-identical native machine code & object hashes.
 */
export function compileVerifiedGirV2ToNative({
  girV2,
  ast,
  flowName,
  verifiedUnit,
  postOptRewrite,
  thermalReading = undefined,
  sensorPublicKey = undefined,
  expectedNonce = undefined,
  targetTriple = defaultHostTargetTriple(),
  optLevel = "speed",
} = {}) {
  const lowered = lowerVerifiedGirV2ToNativeSubset({ girV2, ast, verifiedUnit, postOptRewrite, entryFlowName: flowName });
  if (!lowered.ok) {
    return Object.freeze({
      ok: false,
      verdict: lowered.verdict,
      error: lowered.error,
      unitVerdict: lowered.unitVerdict,
      subsetVerdict: lowered.subsetVerdict,
      reproVerdict: 0,
      verifiedUnit: null,
    });
  }
  const attestation = buildNativeAttestationEnvelope({
    verifiedUnit: lowered.verifiedUnit,
    girV2Hash: lowered.girV2Hash,
    nativeModule: lowered.nativeModule,
  });
  const req = {
    mode: "compile",
    module: lowered.nativeModule,
    flow_name: flowName,
    target_triple: targetTriple,
    opt_level: optLevel,
    attestation,
  };
  if (thermalReading !== undefined) req.thermal_reading = thermalReading;
  const build1 = invokeNativeChildProcess(req, { sensorPublicKey, expectedNonce });
  const build2 = invokeNativeChildProcess(req, { sensorPublicKey, expectedNonce });
  if (!build1.ok || !build2.ok) {
    return Object.freeze({
      ok: false,
      verdict: -1,
      error: build1.error || build2.error || "cranelift compilation failed",
      unitVerdict: lowered.unitVerdict,
      subsetVerdict: lowered.subsetVerdict,
      reproVerdict: -1,
      verifiedUnit: null,
    });
  }
  const codeHashMatchK3 = build1.code_sha256 === build2.code_sha256 ? 1 : -1;
  const objHashMatchK3 = build1.obj_sha256 === build2.obj_sha256 ? 1 : -1;
  const reproVerdict = wasmPolicy.nabReproNativeBuildK3(
    codeHashMatchK3,
    objHashMatchK3,
    build1.code_size_bytes,
  );
  const callConv = defaultHostCallConv(targetTriple);
  const plan = buildClifLoweringPlan({
    targetTriple,
    callConv,
    optLevel,
    enableProbestack: true,
    deterministicCodegen: true,
    nanCanonicalization: true,
    guardPagesEnabled: true,
    explicitBoundsChecks: true,
    girV2,
    girV2Hash: lowered.girV2Hash,
    girV2Valid: 1,
    functions: lowered.nativeModule.flows.map(f => ({ name: f.name, params: f.params.length, results: 1 })),
    hasUnloweredOpcode: false,
    verifiedUnit: lowered.verifiedUnit,
    postOptRewrite,
  });
  const selfVerifyVerdict = wasmPolicy.nabNativeSelfVerifyGateK3(
    1,
    attestation.schema === NATIVE_ATTESTATION_SCHEMA ? 1 : -1,
    attestation.backend === "cranelift-aot" ? 1 : -1,
    attestation.gir_v2_hash === lowered.nativeModule.gir_v2_hash ? 1 : -1,
    build1.module_sha256 === attestation.module_sha256 && build2.module_sha256 === attestation.module_sha256 ? 1 : -1,
    build1.rust_self_verified === true && build2.rust_self_verified === true ? 1 : -1,
    attestation.post_opt_verdict,
  );
  const scrubVerdict = wasmPolicy.nabSecretScrubGateK3(
    build1.has_secrets === true ? 1 : 0,
    build1.secret_slot_count || 0,
    build1.scrubbed_exit_count || 0,
    build1.required_exit_count || 0,
    build1.scrub_readback_verified === true ? 1 : -1,
  );
  const baseVerdict = wasmPolicy.nabAndK3(
    wasmPolicy.nabAndK3(lowered.unitVerdict, lowered.subsetVerdict),
    wasmPolicy.nabAndK3(reproVerdict, plan.verdict),
  );
  const slice90Verdict = wasmPolicy.nabSlice90AdmissionK3(
    baseVerdict,
    selfVerifyVerdict,
    lowered.taintVerdict,
    scrubVerdict,
  );
  const cfgGuardVerdict = wasmPolicy.nabCfgGuardEnforcementGateK3(
    build1.cfg_guards_verified === true && build2.cfg_guards_verified === true ? 1 : -1,
    build1.entry_fuel_verified === true && build2.entry_fuel_verified === true ? 1 : -1,
    build1.entry_thermal_verified === true && build2.entry_thermal_verified === true ? 1 : -1,
    build1.loop_fuel_verified === true && build2.loop_fuel_verified === true ? 1 : -1,
    build1.loop_thermal_verified === true && build2.loop_thermal_verified === true ? 1 : -1,
    build1.all_exit_scrub_verified === true && build2.all_exit_scrub_verified === true ? 1 : -1,
  );
  const compileThermalVerdict = thermalReading === undefined ? 1 : evaluatePassiveThermalReadingK3(thermalReading, { sensorPublicKey, expectedNonce });
  const verdict = wasmPolicy.nabSlice94AdmissionK3(
    slice90Verdict,
    cfgGuardVerdict,
    compileThermalVerdict,
  );
  return Object.freeze({
    ok: verdict === 1,
    verdict,
    unitVerdict: lowered.unitVerdict,
    subsetVerdict: lowered.subsetVerdict,
    reproVerdict,
    planVerdict: plan.verdict,
    selfVerifyVerdict,
    taintVerdict: lowered.taintVerdict,
    scrubVerdict,
    rustSelfVerified: build1.rust_self_verified === true && build2.rust_self_verified === true,
    moduleSha256: build1.module_sha256,
    hasSecrets: build1.has_secrets === true,
    secretSlotCount: build1.secret_slot_count || 0,
    scrubbedExitCount: build1.scrubbed_exit_count || 0,
    requiredExitCount: build1.required_exit_count || 0,
    ctBranchlessVerified: build1.ct_branchless_verified === true,
    scrubReadbackVerified: build1.scrub_readback_verified === true,
    craneliftVersion: build1.cranelift_version,
    targetTriple: build1.target_triple,
    callConv: build1.call_conv,
    optLevel: build1.opt_level,
    codeSizeBytes: build1.code_size_bytes,
    codeSha256: build1.code_sha256,
    objSizeBytes: build1.obj_size_bytes,
    objSha256: build1.obj_sha256,
    girV2Hash: lowered.girV2Hash,
    loweringPlan: plan,
    nativeModule: lowered.nativeModule,
    verifiedUnit: verdict === 1 ? lowered.verifiedUnit : null,
  });
}

/**
 * Compile and execute a Slice-87-verified GIR v2 flow through the process-isolated
 * W^X Rust trampoline (zero writable raw pointers exposed to guest code).
 */
export function executeVerifiedNativeFlow({
  girV2,
  ast,
  flowName,
  vectors = [],
  verifiedUnit,
  postOptRewrite,
  thermalReading = undefined,
  sensorPublicKey = undefined,
  expectedNonce = undefined,
  targetTriple = defaultHostTargetTriple(),
  optLevel = "speed",
} = {}) {
  const lowered = lowerVerifiedGirV2ToNativeSubset({ girV2, ast, verifiedUnit, postOptRewrite, entryFlowName: flowName });
  if (!lowered.ok) {
    return Object.freeze({
      ok: false,
      verdict: lowered.verdict,
      error: lowered.error,
      unitVerdict: lowered.unitVerdict,
      subsetVerdict: lowered.subsetVerdict,
      trampolineVerdict: 0,
      results: [],
      verifiedUnit: null,
    });
  }
  const attestation = buildNativeAttestationEnvelope({
    verifiedUnit: lowered.verifiedUnit,
    girV2Hash: lowered.girV2Hash,
    nativeModule: lowered.nativeModule,
  });
  const preThermalVerdict = evaluatePassiveThermalReadingK3(thermalReading, { sensorPublicKey, expectedNonce });
  const execPayload = {
    mode: "compile_and_run",
    module: lowered.nativeModule,
    flow_name: flowName,
    target_triple: targetTriple,
    opt_level: optLevel,
    vectors,
    attestation,
  };
  if (thermalReading !== undefined && thermalReading !== null) {
    execPayload.thermal_reading = thermalReading;
  }
  const resp = invokeNativeChildProcess(execPayload, { sensorPublicKey, expectedNonce });
  if (!resp.ok || !Array.isArray(resp.results)) {
    const respK3 = resp.k3_verdict === 0 ? 0 : -1;
    const failVerdict = preThermalVerdict === -1 || respK3 === -1 ? -1 : 0;
    return Object.freeze({
      ok: false,
      verdict: failVerdict,
      thermalVerdict: preThermalVerdict,
      error: resp.error || "native trampoline execution failed",
      unitVerdict: lowered.unitVerdict,
      subsetVerdict: lowered.subsetVerdict,
      trampolineVerdict: failVerdict,
      results: [],
      verifiedUnit: null,
    });
  }
  let allWx = 1;
  let allNoPtr = 1;
  let allNoUnwind = 1;
  for (let i = 0; i < resp.results.length; i++) {
    const r = resp.results[i];
    if (r.wx_enforced !== true) allWx = -1;
    if (r.no_writable_guest_ptr !== true) allNoPtr = -1;
    if (r.no_unwind_across_ffi !== true) allNoUnwind = -1;
  }
  const trampolineVerdict = wasmPolicy.nabTrampolineBoundaryK3(
    allWx,
    allNoPtr,
    allNoUnwind,
    1, // separate child process isolation
    resp.max_stack_limit_bytes || MAX_NATIVE_STACK_BYTES,
    MAX_NATIVE_STACK_BYTES,
    resp.code_size_bytes || 0,
    MAX_NATIVE_CODE_BYTES,
  );
  const selfVerifyVerdict = wasmPolicy.nabNativeSelfVerifyGateK3(
    1,
    attestation.schema === NATIVE_ATTESTATION_SCHEMA ? 1 : -1,
    attestation.backend === "cranelift-aot" ? 1 : -1,
    attestation.gir_v2_hash === lowered.nativeModule.gir_v2_hash ? 1 : -1,
    resp.module_sha256 === attestation.module_sha256 ? 1 : -1,
    resp.rust_self_verified === true ? 1 : -1,
    attestation.post_opt_verdict,
  );
  const scrubVerdict = wasmPolicy.nabSecretScrubGateK3(
    resp.has_secrets === true ? 1 : 0,
    resp.secret_slot_count || 0,
    resp.scrubbed_exit_count || 0,
    resp.required_exit_count || 0,
    resp.scrub_readback_verified === true ? 1 : -1,
  );
  const baseVerdict = wasmPolicy.nabAndK3(
    wasmPolicy.nabAndK3(lowered.unitVerdict, lowered.subsetVerdict),
    trampolineVerdict,
  );
  const slice90Verdict = wasmPolicy.nabSlice90AdmissionK3(
    baseVerdict,
    selfVerifyVerdict,
    lowered.taintVerdict,
    scrubVerdict,
  );
  const cfgGuardVerdict = wasmPolicy.nabCfgGuardEnforcementGateK3(
    resp.cfg_guards_verified === true ? 1 : -1,
    resp.entry_fuel_verified === true ? 1 : -1,
    resp.entry_thermal_verified === true ? 1 : -1,
    resp.loop_fuel_verified === true ? 1 : -1,
    resp.loop_thermal_verified === true ? 1 : -1,
    resp.all_exit_scrub_verified === true ? 1 : -1,
  );
  const rustSelfSupervised = resp.rust_self_supervised === true;
  const rustRuntimeVerified = resp.runtime_thermal_verified === true && resp.thermal_signature_verified === true;
  const secretErasureVerified = resp.secret_erasure_verified === true;
  const secretErasureMode = typeof resp.secret_erasure_mode === "string"
    ? resp.secret_erasure_mode
    : (secretErasureVerified ? "verified_all_exit_scrub" : "worker_exited_without_scrub_receipt");
  const hardKillFallbackUsed = resp.hard_kill_fallback_used === true;
  const thermalVerdict = wasmPolicy.nabAndK3(
    preThermalVerdict,
    resp.thermal_verdict === 1 && rustRuntimeVerified ? 1 : (resp.thermal_verdict === 0 ? 0 : -1),
  );
  const slice94Verdict = wasmPolicy.nabSlice94AdmissionK3(
    slice90Verdict,
    cfgGuardVerdict,
    thermalVerdict,
  );
  const runtimeThermalVerdict = wasmPolicy.nabRuntimeThermalPollGateK3(
    preThermalVerdict,
    rustRuntimeVerified ? 1 : -1,
    resp.post_thermal_verdict === 1 ? 1 : (resp.post_thermal_verdict === 0 ? 0 : -1),
    resp.supervisor_polls || resp.runtime_thermal_polls || 0,
    scrubVerdict,
    1,
  );
  const slice96Verdict = wasmPolicy.nabSlice96AdmissionK3(slice94Verdict, runtimeThermalVerdict);
  const verdict = wasmPolicy.nabSlice97SupervisionGateK3(
    slice96Verdict,
    rustSelfSupervised ? 1 : -1,
    secretErasureVerified ? 1 : -1,
    hardKillFallbackUsed ? 1 : 0,
  );
  return Object.freeze({
    ok: verdict === 1,
    verdict,
    unitVerdict: lowered.unitVerdict,
    subsetVerdict: lowered.subsetVerdict,
    trampolineVerdict,
    selfVerifyVerdict,
    taintVerdict: lowered.taintVerdict,
    scrubVerdict,
    cfgGuardVerdict,
    thermalVerdict,
    runtimeThermalVerdict,
    rustSelfSupervised,
    supervisorPid: resp.supervisor_pid || 0,
    workerPid: resp.worker_pid || 0,
    supervisorPolls: resp.supervisor_polls || 0,
    secretErasureVerified,
    secretErasureMode,
    hardKillFallbackUsed,
    cfgGuardsVerified: resp.cfg_guards_verified === true,
    rustSelfVerified: resp.rust_self_verified === true,
    hasSecrets: resp.has_secrets === true,
    secretSlotCount: resp.secret_slot_count || 0,
    scrubbedExitCount: resp.scrubbed_exit_count || 0,
    requiredExitCount: resp.required_exit_count || 0,
    ctBranchlessVerified: resp.ct_branchless_verified === true,
    scrubReadbackVerified: resp.scrub_readback_verified === true,
    craneliftVersion: resp.cranelift_version,
    targetTriple: resp.target_triple,
    callConv: resp.call_conv,
    optLevel: resp.opt_level,
    codeSizeBytes: resp.code_size_bytes,
    codeSha256: resp.code_sha256,
    objSizeBytes: resp.obj_size_bytes,
    objSha256: resp.obj_sha256,
    results: resp.results.map(r =>
      Object.freeze({
        k3Verdict: r.k3_verdict,
        value: r.value,
        remainingFuel: r.remaining_fuel,
        fuelUsed: r.fuel_used,
        wxEnforced: r.wx_enforced,
        noWritableGuestPtr: r.no_writable_guest_ptr,
        noUnwindAcrossFfi: r.no_unwind_across_ffi,
      }),
    ),
    verifiedUnit: verdict === 1 ? lowered.verifiedUnit : null,
  });
}

/**
 * Full Slice 89 3-way differential parity harness:
 * Compiles .fungi -> GIR v2 + Slice 87 VerifiedUnit + Zero-Import WASM + Cranelift Native x86-64,
 * runs every vector on Interpreter, Zero-Import WASM, and Cranelift Native (W^X trampoline),
 * verifies byte-identical native builds, and evaluates full K3 + v2-aot-contract admission.
 */
export async function verifyThreeWayNativeParity({
  source,
  filename = "native_case.fungi",
  flowName,
  vectors = [],
  secretParamsByFlow = null,
  thermalReading = undefined,
  sensorPublicKey = undefined,
  expectedNonce = undefined,
  targetTriple = defaultHostTargetTriple(),
  optLevel = "speed",
} = {}) {
  const effectiveThermal = thermalReading === undefined ? readPassiveThermalReading() : thermalReading;
  const pipeOut = await runCompilerPipeline(source, { file: filename, target: "gir" });
  if (!pipeOut.ok || !pipeOut.gir) {
    throw new Error("core-compiler GIR pipeline failed for " + filename);
  }
  const girV2 = upgradeGirV1ToV2(pipeOut.gir);
  if (secretParamsByFlow && typeof secretParamsByFlow === "object" && Array.isArray(girV2.flows)) {
    const findAstFlow = (node, targetName) => {
      if (!node || typeof node !== "object") return null;
      if (
        (node.kind === "pureFlowDecl" || node.kind === "flowDecl" || node.kind === "governedFlowDecl") &&
        node.value === targetName
      ) {
        return node;
      }
      if (Array.isArray(node.children)) {
        for (let c = 0; c < node.children.length; c++) {
          const found = findAstFlow(node.children[c], targetName);
          if (found) return found;
        }
      }
      return null;
    };
    for (let i = 0; i < girV2.flows.length; i++) {
      const f = girV2.flows[i];
      if (Object.prototype.hasOwnProperty.call(secretParamsByFlow, f.name)) {
        const flowAst = findAstFlow(pipeOut.ast, f.name);
        applyCfgLoweringToGirFlow(f, flowAst, secretParamsByFlow[f.name]);
      }
    }
  }
  const verifiedUnit = mintNativeVerifiedUnit(girV2, "cranelift-aot");
  const sourceSha256 = sha256Hex(Buffer.from(source, "utf8"));

  // Build zero-import WASM twice for deterministic parity twin.
  const wasmBuild1 = await compilePure(source, filename);
  const wasmBuild2 = await compilePure(source, filename);
  const wasmSha1 = sha256Hex(wasmBuild1.wasm);
  const wasmSha2 = sha256Hex(wasmBuild2.wasm);
  if (wasmSha1 !== wasmSha2) {
    throw new Error("zero-import WASM build was not byte-identical");
  }
  const wasmInst = new WebAssembly.Instance(wasmBuild1.module, {});
  const wasmFn = wasmInst.exports[flowName];
  if (typeof wasmFn !== "function") {
    throw new Error("flow not exported from zero-import WASM: " + flowName);
  }

  // Compile native twice for byte-identical native code & object verification.
  const compiled = compileVerifiedGirV2ToNative({
    girV2,
    ast: pipeOut.ast,
    flowName,
    verifiedUnit,
    targetTriple,
    optLevel,
  });
  if (!compiled.ok) {
    return Object.freeze({
      ok: false,
      verdict: compiled.verdict,
      error: compiled.error || "native compile failed",
      compiled,
    });
  }

  // Slice 97: Mandatory during-execution thermal supervision on parity native runs by default.
  const nativeRun = await executeSupervisedNativeFlow({
    girV2,
    ast: pipeOut.ast,
    flowName,
    vectors,
    verifiedUnit,
    secretParamsByFlow,
    thermalReading: effectiveThermal,
    sensorPublicKey,
    expectedNonce,
    targetTriple,
    optLevel,
  });
  if (!nativeRun.ok) {
    return Object.freeze({
      ok: false,
      verdict: nativeRun.verdict,
      error: nativeRun.error || "native execution failed",
      compiled,
      nativeRun,
    });
  }

  let interpWasmMismatch = 0;
  let wasmNativeMismatch = 0;
  let interpNativeMismatch = 0;
  let k3Divergence = 0;
  let fuelDivergence = 0;
  const vectorReports = [];

  for (let i = 0; i < vectors.length; i++) {
    const vec = vectors[i];
    const interp = runReferenceInterpreterFlow(compiled.nativeModule, flowName, vec.args, vec.fuel);
    const nat = nativeRun.results[i];

    // Run zero-import WASM (note: WASM does not carry Slice 89's fuel meter, so on fuel-exhausted
    // or invalid-fuel vectors we compare Interpreter vs Native K3 + fuel directly; on normal/overflow
    // vectors we compare all three backends).
    let wasmK3 = 1;
    let wasmValue = 0;
    const isFuelControlled = interp.k3Verdict === 0 || vec.fuel < 0;
    if (!isFuelControlled) {
      try {
        wasmValue = wasmFn(...vec.args) | 0;
        wasmK3 = 1;
      } catch (_trap) {
        wasmK3 = -1;
        wasmValue = 0;
      }
    } else {
      wasmK3 = interp.k3Verdict;
      wasmValue = interp.value;
    }

    if (interp.k3Verdict !== nat.k3Verdict) k3Divergence++;
    if (interp.fuelUsed !== nat.fuelUsed || interp.remainingFuel !== nat.remainingFuel) fuelDivergence++;
    if (interp.k3Verdict === 1 && nat.k3Verdict === 1 && interp.value !== nat.value) interpNativeMismatch++;
    if (!isFuelControlled) {
      if (interp.k3Verdict !== wasmK3) k3Divergence++;
      if (interp.k3Verdict === 1 && wasmK3 === 1 && interp.value !== wasmValue) interpWasmMismatch++;
      if (nat.k3Verdict === 1 && wasmK3 === 1 && nat.value !== wasmValue) wasmNativeMismatch++;
    }

    vectorReports.push(
      Object.freeze({
        args: vec.args,
        fuel: vec.fuel,
        interpreter: interp,
        wasm: Object.freeze({ k3Verdict: wasmK3, value: wasmValue, fuelControlled: isFuelControlled }),
        native: nat,
      }),
    );
  }

  const parityVerdict = wasmPolicy.nabThreeWayParityK3(
    vectors.length,
    interpWasmMismatch,
    wasmNativeMismatch,
    interpNativeMismatch,
    k3Divergence,
    fuelDivergence,
  );
  const slice89Verdict = wasmPolicy.nabSlice89AdmissionK3(
    compiled.unitVerdict,
    compiled.subsetVerdict,
    nativeRun.trampolineVerdict,
    compiled.reproVerdict,
    parityVerdict,
  );

  // Wire real native object SHA-256 & 3-way parity counts into Slice V2-5 v2-aot-contract.
  const fixpointBundleHash = sha256Hex(Buffer.from(sourceSha256 + ":" + compiled.girV2Hash + ":" + wasmSha1 + ":" + compiled.objSha256, "utf8"));
  const provenance = buildSlsaAotProvenance({
    sourceSha256,
    expectedSourceSha256: sourceSha256,
    girV2Hash: compiled.girV2Hash,
    expectedGirV2Hash: compiled.girV2Hash,
    wasmSha256: wasmSha1,
    expectedWasmSha256: wasmSha2,
    nativeObjSha256: compiled.objSha256,
    expectedNativeObjSha256: nativeRun.objSha256,
    fixpointBundleHash,
    expectedFixpointBundleHash: fixpointBundleHash,
  });

  const aotAdmission = evaluateNativeAotAdmission({
    target: { targetTriple, callConv: defaultHostCallConv(targetTriple) },
    codegen: {
      enableProbestack: true,
      deterministicCodegen: true,
      nanCanonicalization: true,
      guardPagesEnabled: true,
      explicitBoundsChecks: true,
      optLevel,
    },
    trampoline: {
      // Note: Verus proof is NOT yet run on trampoline.rs (no verus binary on host); keep honest K3 0!
      verusVerified: false,
      verusErrors: 0,
      unverifiedUnsafeCount: 1,
      noUnwindAcrossFfi: true,
      abiHash: compiled.codeSha256,
      expectedAbiHash: nativeRun.codeSha256,
      stackLimitBytes: MAX_NATIVE_STACK_BYTES,
      maxStackLimitBytes: MAX_NATIVE_STACK_BYTES,
      heapLimitBytes: 0,
      maxHeapLimitBytes: 67108864,
    },
    provenance: {
      sourceSha256,
      expectedSourceSha256: sourceSha256,
      girV2Hash: compiled.girV2Hash,
      expectedGirV2Hash: compiled.girV2Hash,
      wasmSha256: wasmSha1,
      expectedWasmSha256: wasmSha2,
      nativeObjSha256: compiled.objSha256,
      expectedNativeObjSha256: nativeRun.objSha256,
      fixpointBundleHash,
      expectedFixpointBundleHash: fixpointBundleHash,
    },
    differential: {
      vectorCount: vectors.length,
      mismatchCount: interpWasmMismatch + wasmNativeMismatch + interpNativeMismatch,
      k3DivergenceCount: k3Divergence,
      trapDivergenceCount: fuelDivergence,
    },
    girV2,
    verifiedUnit,
    expectedGirV2Hash: compiled.girV2Hash,
  });

  const slice90Verdict = wasmPolicy.nabSlice90AdmissionK3(
    slice89Verdict,
    compiled.selfVerifyVerdict,
    compiled.taintVerdict,
    compiled.scrubVerdict,
  );

  return Object.freeze({
    ok: slice90Verdict === 1,
    verdict: slice90Verdict,
    slice89Verdict,
    slice90Verdict,
    parityVerdict,
    compiled,
    nativeRun,
    wasmSha256: wasmSha1,
    sourceSha256,
    provenance,
    aotAdmission,
    vectorCount: vectors.length,
    mismatches: Object.freeze({
      interpWasmMismatch,
      wasmNativeMismatch,
      interpNativeMismatch,
      k3Divergence,
      fuelDivergence,
    }),
    vectorReports,
  });
}

export function mintNativeVerifiedUnit(girV2, backendTarget = "cranelift-aot") {
  const res = validatePostOptGirV2Rewrite(
    girV2,
    girV2,
    [{ kind: "identity", flow: "*" }],
    { backendTarget, reverifyGirV2: validateGirV2ProgramInvariantsK3 },
  );
  if (!res.ok || !res.verifiedUnit) {
    throw new Error("failed to mint VerifiedUnit for " + backendTarget + " (K3 " + res.verdict + ")");
  }
  return res.verifiedUnit;
}

/**
 * Slice 96: Out-of-process thermal supervisor for isolated Cranelift W^X native execution.
 * Preserves full W^X isolation, OS process boundary, all-exit secret stack-slot erasure,
 * and Slice 95 Ed25519 signature / ceiling / replay-resistant freshness checks.
 * Actively polls passive hardware-agnostic thermal readings BEFORE, DURING (via timer
 * while the isolated child process runs), and AFTER execution:
 *   - >= 75.0 C, stale, or unavailable => K3 0 UNKNOWN (terminates child, releases NO results)
 *   - >= 90.0 C, forged signature, or loosened ceiling => K3 -1 DENY (hard-stops child, releases NO results)
 */
export async function executeSupervisedNativeFlow({
  girV2,
  ast,
  flowName,
  vectors = [],
  verifiedUnit,
  postOptRewrite,
  secretParamsByFlow = null,
  thermalReading = undefined,
  readThermalReading = undefined,
  sensorPublicKey = undefined,
  expectedNonce = undefined,
  pollIntervalMs = 25,
  cooperativeStopGraceMs = 250,
  midThermalReadings = undefined,
  postThermalReading = undefined,
  targetTriple = defaultHostTargetTriple(),
  optLevel = "speed",
} = {}) {
  const lowered = lowerVerifiedGirV2ToNativeSubset({ girV2, ast, verifiedUnit, postOptRewrite, entryFlowName: flowName, secretParamsByFlow });
  if (!lowered.ok) {
    return Object.freeze({
      ok: false,
      verdict: lowered.verdict,
      error: lowered.error,
      unitVerdict: lowered.unitVerdict,
      subsetVerdict: lowered.subsetVerdict,
      trampolineVerdict: 0,
      thermalVerdict: 0,
      runtimeThermalVerdict: 0,
      rustSelfSupervised: false,
      stoppedDuringExecution: false,
      cooperativeStopUsed: false,
      hardKillFallbackUsed: false,
      childTerminated: false,
      secretErasureVerified: true,
      secretErasureMode: "not_started_no_secrets_loaded",
      pollCount: 0,
      results: Object.freeze([]),
      verifiedUnit: null,
    });
  }

  const effectivePollMs = Number.isInteger(pollIntervalMs) && pollIntervalMs >= 5 && pollIntervalMs <= 1000
    ? pollIntervalMs
    : 25;
  const effectiveGraceMs = Number.isInteger(cooperativeStopGraceMs) && cooperativeStopGraceMs >= 0 && cooperativeStopGraceMs <= 2000
    ? cooperativeStopGraceMs
    : 250;

  const samplePassive = () => {
    if (typeof readThermalReading === "function") {
      try {
        return readThermalReading();
      } catch {
        return null;
      }
    }
    if (thermalReading !== undefined) return thermalReading;
    return readPassiveThermalReading();
  };

  // 1. Pre-execution authenticated thermal check (full Slice 95 verification).
  const initialSample = thermalReading !== undefined ? thermalReading : samplePassive();
  const preThermalK3 = evaluatePassiveThermalReadingK3(initialSample, { sensorPublicKey, expectedNonce });
  let pollCount = 1;
  if (preThermalK3 !== 1) {
    return Object.freeze({
      ok: false,
      verdict: preThermalK3,
      thermalVerdict: preThermalK3,
      runtimeThermalVerdict: preThermalK3,
      rustSelfSupervised: false,
      stoppedDuringExecution: false,
      cooperativeStopUsed: false,
      hardKillFallbackUsed: false,
      childTerminated: false,
      secretErasureVerified: true,
      secretErasureMode: "not_started_no_secrets_loaded",
      pollCount,
      error: preThermalK3 === -1
        ? "pre-execution thermal hard-stop or invalid sensor signature (K3 -1 DENY)"
        : "pre-execution thermal pause, stale, unsigned, or unavailable (K3 0 UNKNOWN)",
      unitVerdict: lowered.unitVerdict,
      subsetVerdict: lowered.subsetVerdict,
      trampolineVerdict: preThermalK3,
      results: Object.freeze([]),
      verifiedUnit: null,
    });
  }

  const attestation = buildNativeAttestationEnvelope({
    verifiedUnit: lowered.verifiedUnit,
    girV2Hash: lowered.girV2Hash,
    nativeModule: lowered.nativeModule,
  });
  const execPayload = {
    mode: "compile_and_run",
    module: lowered.nativeModule,
    flow_name: flowName,
    target_triple: targetTriple,
    opt_level: optLevel,
    vectors,
    attestation,
    thermal_reading: initialSample,
  };
  if (Array.isArray(midThermalReadings)) {
    execPayload.mid_thermal_readings = midThermalReadings;
  }
  if (postThermalReading !== undefined) {
    execPayload.post_thermal_reading = postThermalReading;
  }

  const bin = getNativeBinaryPath();
  if (!fs.existsSync(bin)) {
    throw new Error("native binary not built: " + bin);
  }

  // Per-run cooperative stop signal file (always cleaned up in finally).
  const stopSignalPath = path.join(
    os.tmpdir(),
    "galerina-s97-js-stop-" + String(process.pid) + "-" + crypto.randomBytes(8).toString("hex") + ".flag",
  );
  const cliArgs = ["--stop-signal-file", stopSignalPath];
  if (sensorPublicKey !== undefined && sensorPublicKey !== null) {
    const rawHex = extractEd25519RawPubkeyHex(sensorPublicKey);
    if (rawHex.length === 64) {
      cliArgs.push("--trusted-sensor-pubkey-hex", rawHex);
    }
  }
  if (typeof expectedNonce === "string" && expectedNonce.length > 0) {
    cliArgs.push("--expected-thermal-nonce", expectedNonce);
  }

  let childOutcome;
  try {
    childOutcome = await new Promise((resolve) => {
      const child = spawn(bin, cliArgs, {
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      });
      const stdoutChunks = [];
      let midThermalK3 = 1;
      let stoppedDuringExecution = false;
      let cooperativeStopUsed = false;
      let hardKillFallbackUsed = false;
      let childTerminated = false;
      let stopError = "";
      let settled = false;
      let hardKillTimer = null;

      const finish = (outcome) => {
        if (settled) return;
        settled = true;
        clearInterval(timer);
        clearTimeout(timeoutGuard);
        if (hardKillTimer !== null) clearTimeout(hardKillTimer);
        resolve(outcome);
      };

      const forceKillChild = () => {
        if (settled) return;
        hardKillFallbackUsed = true;
        stdoutChunks.length = 0;
        try {
          childTerminated = child.kill("SIGKILL") || child.kill();
        } catch {
          childTerminated = true;
        }
      };

      const triggerSupervisorStop = (verdictK3, reason) => {
        if (stoppedDuringExecution) return;
        stoppedDuringExecution = true;
        midThermalK3 = verdictK3 === -1 ? -1 : 0;
        stopError = reason;
        if (effectiveGraceMs === 0) {
          forceKillChild();
          return;
        }
        // Step 1: Prefer cooperative stop so the worker finishes its bounded W^X vector
        // (executing verified all-exit gir.scrub), zeroes buffers, and emits a scrub receipt.
        cooperativeStopUsed = true;
        try {
          fs.writeFileSync(stopSignalPath, "STOP\n", "utf8");
        } catch {
          forceKillChild();
          return;
        }
        // Step 2: Bounded hard-kill fallback if worker does not exit within grace window.
        hardKillTimer = setTimeout(forceKillChild, effectiveGraceMs);
      };

      const runMidPoll = () => {
        if (stoppedDuringExecution || settled) return;
        const sample = samplePassive();
        pollCount += 1;
        const k3 = evaluatePassiveThermalReadingK3(sample, { sensorPublicKey, expectedNonce });
        if (k3 !== 1) {
          triggerSupervisorStop(
            k3,
            k3 === -1
              ? "supervisor mid-execution thermal hard-stop (>=90C, forged signature, or loosened ceiling; K3 -1 DENY)"
              : "supervisor mid-execution thermal pause (>=75C, stale, or unavailable; K3 0 UNKNOWN)",
          );
        }
      };

      const timer = setInterval(runMidPoll, effectivePollMs);
      const timeoutGuard = setTimeout(() => {
        triggerSupervisorStop(0, "supervisor execution timeout (K3 0 UNKNOWN)");
      }, 30000);

      child.stdout.on("data", (chunk) => {
        if (!hardKillFallbackUsed) {
          stdoutChunks.push(chunk);
        }
      });

      child.on("error", (err) => {
        stdoutChunks.length = 0;
        finish({
          spawnError: String(err && err.message ? err.message : err),
          stoppedDuringExecution,
          cooperativeStopUsed,
          hardKillFallbackUsed,
          childTerminated,
          midThermalK3,
          stopError,
          resp: null,
        });
      });

      child.on("close", () => {
        if (hardKillFallbackUsed) {
          stdoutChunks.length = 0;
          finish({
            spawnError: "",
            stoppedDuringExecution: true,
            cooperativeStopUsed,
            hardKillFallbackUsed: true,
            childTerminated: true,
            midThermalK3,
            stopError,
            resp: null,
          });
          return;
        }
        const raw = Buffer.concat(stdoutChunks).toString("utf8").trim();
        stdoutChunks.length = 0;
        let parsed = null;
        if (raw.length > 0) {
          try {
            parsed = JSON.parse(raw);
          } catch {
            parsed = null;
          }
        }
        if (stoppedDuringExecution) {
          finish({
            spawnError: "",
            stoppedDuringExecution: true,
            cooperativeStopUsed,
            hardKillFallbackUsed: false,
            childTerminated: true,
            midThermalK3,
            stopError,
            resp: parsed,
          });
          return;
        }
        if (!parsed) {
          finish({
            spawnError: raw.length === 0 ? "native binary returned empty stdout" : "invalid JSON from native binary",
            stoppedDuringExecution: false,
            cooperativeStopUsed: false,
            hardKillFallbackUsed: false,
            childTerminated: false,
            midThermalK3: -1,
            stopError: "invalid worker response",
            resp: null,
          });
          return;
        }
        finish({
          spawnError: "",
          stoppedDuringExecution: false,
          cooperativeStopUsed: false,
          hardKillFallbackUsed: false,
          childTerminated: false,
          midThermalK3,
          stopError: "",
          resp: parsed,
        });
      });

      try {
        child.stdin.end(JSON.stringify(execPayload));
      } catch {
        triggerSupervisorStop(-1, "failed to write payload to native child stdin");
      }
    });
  } finally {
    try {
      if (fs.existsSync(stopSignalPath)) fs.unlinkSync(stopSignalPath);
    } catch {
      // best-effort temp cleanup
    }
  }

  // If supervisor stopped the child mid-execution, release ZERO results and report erasure honestly!
  if (childOutcome.stoppedDuringExecution) {
    const stopK3 = childOutcome.midThermalK3 === -1 ? -1 : 0;
    const resp = childOutcome.resp;
    const verifiedCoopScrub =
      childOutcome.hardKillFallbackUsed !== true &&
      resp !== null &&
      (resp.secret_erasure_verified === true || resp.scrub_readback_verified === true);
    const secretErasureVerified = verifiedCoopScrub;
    const secretErasureMode = childOutcome.hardKillFallbackUsed === true
      ? "forced_kill_os_reclaim_unverified"
      : (verifiedCoopScrub ? "verified_all_exit_scrub" : "worker_exited_without_scrub_receipt");
    const runtimeThermalVerdict = wasmPolicy.nabRuntimeThermalPollGateK3(
      preThermalK3,
      stopK3,
      stopK3,
      pollCount,
      secretErasureVerified ? 1 : 0,
      1,
    );
    return Object.freeze({
      ok: false,
      verdict: stopK3,
      thermalVerdict: stopK3,
      runtimeThermalVerdict,
      rustSelfSupervised: resp !== null && resp.rust_self_supervised === true,
      stoppedDuringExecution: true,
      cooperativeStopUsed: childOutcome.cooperativeStopUsed === true,
      hardKillFallbackUsed: childOutcome.hardKillFallbackUsed === true,
      childTerminated: childOutcome.childTerminated === true,
      secretErasureVerified,
      secretErasureMode,
      pollCount,
      error: childOutcome.stopError,
      unitVerdict: lowered.unitVerdict,
      subsetVerdict: lowered.subsetVerdict,
      trampolineVerdict: stopK3,
      results: Object.freeze([]),
      verifiedUnit: null,
    });
  }

  if (childOutcome.spawnError || !childOutcome.resp || !childOutcome.resp.ok || !Array.isArray(childOutcome.resp.results)) {
    const resp = childOutcome.resp;
    const respK3 = resp && resp.k3_verdict === 0 ? 0 : -1;
    const failVerdict = preThermalK3 === -1 || respK3 === -1 ? -1 : 0;
    const secretErasureVerified = resp !== null && resp.secret_erasure_verified === true;
    const secretErasureMode = resp && typeof resp.secret_erasure_mode === "string"
      ? resp.secret_erasure_mode
      : (secretErasureVerified ? "verified_all_exit_scrub" : "worker_exited_without_scrub_receipt");
    return Object.freeze({
      ok: false,
      verdict: failVerdict,
      thermalVerdict: failVerdict,
      runtimeThermalVerdict: failVerdict,
      rustSelfSupervised: resp !== null && resp.rust_self_supervised === true,
      stoppedDuringExecution: false,
      cooperativeStopUsed: resp !== null && resp.cooperative_stop_used === true,
      hardKillFallbackUsed: resp !== null && resp.hard_kill_fallback_used === true,
      childTerminated: false,
      secretErasureVerified,
      secretErasureMode,
      pollCount,
      error: childOutcome.spawnError || (resp && resp.error) || "supervised native execution failed",
      unitVerdict: lowered.unitVerdict,
      subsetVerdict: lowered.subsetVerdict,
      trampolineVerdict: failVerdict,
      results: Object.freeze([]),
      verifiedUnit: null,
    });
  }

  // 3. Mandatory post-execution authenticated thermal poll BEFORE releasing any result.
  const postSample = postThermalReading !== undefined ? postThermalReading : samplePassive();
  pollCount += 1;
  const postThermalK3 = evaluatePassiveThermalReadingK3(postSample, { sensorPublicKey, expectedNonce });
  const resp = childOutcome.resp;

  let allWx = 1;
  let allNoPtr = 1;
  let allNoUnwind = 1;
  for (let i = 0; i < resp.results.length; i += 1) {
    const r = resp.results[i];
    if (r.wx_enforced !== true) allWx = -1;
    if (r.no_writable_guest_ptr !== true) allNoPtr = -1;
    if (r.no_unwind_across_ffi !== true) allNoUnwind = -1;
  }
  const trampolineVerdict = wasmPolicy.nabTrampolineBoundaryK3(
    allWx,
    allNoPtr,
    allNoUnwind,
    1,
    resp.max_stack_limit_bytes || MAX_NATIVE_STACK_BYTES,
    MAX_NATIVE_STACK_BYTES,
    resp.code_size_bytes || 0,
    MAX_NATIVE_CODE_BYTES,
  );
  const selfVerifyVerdict = wasmPolicy.nabNativeSelfVerifyGateK3(
    1,
    1,
    1,
    1,
    resp.module_sha256 === attestation.module_sha256 ? 1 : -1,
    resp.rust_self_verified === true ? 1 : -1,
    lowered.verifiedUnit.postOptVerdict === 1 ? 1 : -1,
  );
  const taintVerdict = wasmPolicy.nabSecretTaintGateK3(
    resp.has_secrets ? 1 : 0,
    1,
    resp.ct_branchless_verified === true ? 0 : 1,
    0,
  );
  const scrubVerdict = wasmPolicy.nabSecretScrubGateK3(
    resp.has_secrets ? 1 : 0,
    resp.secret_slot_count || 0,
    resp.scrubbed_exit_count || 0,
    resp.required_exit_count || 3,
    resp.scrub_readback_verified === true ? 1 : -1,
  );
  const slice89Verdict = wasmPolicy.nabSlice89AdmissionK3(
    lowered.unitVerdict,
    lowered.subsetVerdict,
    trampolineVerdict,
    1,
    1,
  );
  const slice90Verdict = wasmPolicy.nabSlice90AdmissionK3(
    slice89Verdict,
    selfVerifyVerdict,
    taintVerdict,
    scrubVerdict,
  );
  const cfgGuardVerdict = wasmPolicy.nabCfgGuardEnforcementGateK3(
    resp.cfg_guards_verified === true ? 1 : -1,
    resp.entry_fuel_verified === true ? 1 : -1,
    resp.entry_thermal_verified === true ? 1 : -1,
    resp.loop_fuel_verified === true ? 1 : -1,
    resp.loop_thermal_verified === true ? 1 : -1,
    resp.all_exit_scrub_verified === true ? 1 : -1,
  );
  const rustSelfSupervised = resp.rust_self_supervised === true;
  const rustThermK3 = resp.thermal_verdict === 1 && resp.thermal_signature_verified === true && resp.runtime_thermal_verified === true
    ? 1
    : (resp.thermal_verdict === 0 ? 0 : -1);
  const combinedThermalK3 = wasmPolicy.nabAndK3(
    wasmPolicy.nabAndK3(preThermalK3, postThermalK3),
    rustThermK3,
  );
  const runtimeThermalVerdict = wasmPolicy.nabRuntimeThermalPollGateK3(
    preThermalK3,
    childOutcome.midThermalK3,
    postThermalK3,
    pollCount,
    scrubVerdict,
    1,
  );
  const slice94Verdict = wasmPolicy.nabSlice94AdmissionK3(
    slice90Verdict,
    cfgGuardVerdict,
    combinedThermalK3,
  );
  const slice96Verdict = wasmPolicy.nabSlice96AdmissionK3(slice94Verdict, runtimeThermalVerdict);
  const secretErasureVerified = resp.secret_erasure_verified === true && resp.scrub_readback_verified === true;
  const secretErasureMode = typeof resp.secret_erasure_mode === "string"
    ? resp.secret_erasure_mode
    : (secretErasureVerified ? "verified_all_exit_scrub" : "worker_exited_without_scrub_receipt");
  const hardKillFallbackUsed = resp.hard_kill_fallback_used === true;
  const verdict = wasmPolicy.nabSlice97SupervisionGateK3(
    slice96Verdict,
    rustSelfSupervised ? 1 : -1,
    secretErasureVerified ? 1 : -1,
    hardKillFallbackUsed ? 1 : 0,
  );

  if (verdict !== 1) {
    return Object.freeze({
      ok: false,
      verdict,
      thermalVerdict: combinedThermalK3,
      runtimeThermalVerdict,
      rustSelfSupervised,
      stoppedDuringExecution: false,
      cooperativeStopUsed: false,
      hardKillFallbackUsed,
      childTerminated: false,
      secretErasureVerified,
      secretErasureMode,
      pollCount,
      error: postThermalK3 === -1
        ? "post-execution thermal hard-stop or invalid sensor signature (results withheld; K3 -1 DENY)"
        : "post-execution thermal pause, stale, or unavailable (results withheld; K3 0 UNKNOWN)",
      unitVerdict: lowered.unitVerdict,
      subsetVerdict: lowered.subsetVerdict,
      trampolineVerdict,
      selfVerifyVerdict,
      taintVerdict,
      scrubVerdict,
      cfgGuardVerdict,
      results: Object.freeze([]),
      verifiedUnit: null,
    });
  }

  return Object.freeze({
    ok: true,
    verdict: 1,
    thermalVerdict: combinedThermalK3,
    runtimeThermalVerdict: 1,
    rustSelfSupervised: true,
    supervisorPid: resp.supervisor_pid || 0,
    workerPid: resp.worker_pid || 0,
    stoppedDuringExecution: false,
    cooperativeStopUsed: false,
    hardKillFallbackUsed: false,
    childTerminated: false,
    secretErasureVerified: true,
    secretErasureMode,
    pollCount,
    rustRuntimeThermalPolls: resp.runtime_thermal_polls || 0,
    rustSupervisorPolls: resp.supervisor_polls || 0,
    unitVerdict: lowered.unitVerdict,
    subsetVerdict: lowered.subsetVerdict,
    trampolineVerdict,
    selfVerifyVerdict,
    taintVerdict,
    scrubVerdict,
    cfgGuardVerdict,
    hasSecrets: resp.has_secrets === true,
    scrubReadbackVerified: resp.scrub_readback_verified === true,
    codeSha256: resp.code_sha256,
    objSha256: resp.obj_sha256,
    moduleSha256: resp.module_sha256,
    craneliftVersion: resp.cranelift_version,
    results: Object.freeze(
      resp.results.map((r) =>
        Object.freeze({
          k3Verdict: r.k3_verdict,
          value: r.value,
          fuelUsed: r.fuel_used,
          remainingFuel: r.remaining_fuel,
          wxEnforced: r.wx_enforced === true,
          noWritableGuestPtr: r.no_writable_guest_ptr === true,
          noUnwindAcrossFfi: r.no_unwind_across_ffi === true,
          scrubReadbackVerified: r.scrub_readback_verified === true,
        }),
      ),
    ),
    verifiedUnit: lowered.verifiedUnit,
  });
}

/**
 * Slice 103: Execute a verified GIR v2 flow containing lowered CapPtr/SecretBuf operations
 * (cap_alloc_secret, cap_write_i32, cap_read_i32, cap_free_erase) compiled to Cranelift native
 * x86-64 code that calls galerina_memory_owner::MemoryOwner directly through the checked W^X
 * trampoline hostcall interface.
 *
 * Production zero-trust contract:
 *   - Trusted Ed25519 authority public key comes ONLY from process.env.GALERINA_TRUSTED_MEMORY_AUTHORITY_PUBKEY_HEX.
 *   - Rust compiles the flow, computes code_sha256, generates a 128-bit OS-CSPRNG session_nonce,
 *     and awaits signed_revocation + signed_grant bound to that exact (session_nonce, code_sha256).
 *   - Returns verdict: 1 ONLY when native execution returns k3_verdict === 1 AND
 *     erase_verified === true AND live_slots === 0.
 */
export async function executeVerifiedNativeCapMemFlow({
  owner,
  girV2,
  ast,
  flowName,
  verifiedUnit,
  vectors,
  thermalReading = undefined,
  sensorPublicKey = undefined,
  thermalFeedFile = undefined,
  stopSignalFile = undefined,
  supervisorPollMs = undefined,
  authorizeForSession,
  trustedAuthorityPubkeyHex = undefined,
}) {
  if (trustedAuthorityPubkeyHex !== undefined) {
    throw new Error("NAB_CAP_MEM_CALLER_PUBKEY_FORBIDDEN");
  }
  if (sensorPublicKey !== undefined && sensorPublicKey !== null && process.env.GALERINA_ALLOW_UNSAFE_TEST_HELPERS !== "1") {
    throw new Error("NAB_CAP_MEM_CALLER_SENSOR_KEY_FORBIDDEN");
  }
  if (typeof authorizeForSession !== "function") {
    throw new Error("NAB_CAP_MEM_AUTHORIZE_CALLBACK_REQUIRED");
  }
  // Slice 104: REQUIRE the single shared Rust MemoryOwner — ZERO fallback to a separate owner!
  const ipcCreds = owner && typeof owner.getNativeIpcCredentials === "function"
    ? owner.getNativeIpcCredentials()
    : null;
  if (!ipcCreds || !ipcCreds.ipcAddr || !ipcCreds.ipcTokenHex) {
    return Object.freeze({
      ok: false,
      verdict: -1,
      error: "SHARED_MEMORY_OWNER_REQUIRED: live shared MemoryOwner with IPC credentials is required (no fallback)",
      sharedOwnerIpc: false,
      eraseVerified: false,
      liveSlots: 0,
    });
  }

  const lowered = lowerVerifiedGirV2ToNativeSubset({ girV2, ast, verifiedUnit });
  if (!lowered || !lowered.ok || lowered.verdict !== 1) {
    return Object.freeze({
      ok: false,
      verdict: lowered?.verdict ?? -1,
      error: lowered?.error ?? "lowering refused",
      sharedOwnerIpc: false,
      eraseVerified: false,
      liveSlots: 0,
    });
  }

  const binPath = getNativeBinaryPath();
  const cliArgs = ["--cap-mem-session"];
  if (sensorPublicKey) {
    cliArgs.push("--trusted-sensor-pubkey-hex", extractEd25519RawPubkeyHex(sensorPublicKey));
  }
  if (typeof thermalFeedFile === "string" && thermalFeedFile.length > 0) {
    cliArgs.push("--thermal-feed-file", thermalFeedFile);
  }
  if (typeof stopSignalFile === "string" && stopSignalFile.length > 0) {
    cliArgs.push("--stop-signal-file", stopSignalFile);
  }
  if (Number.isInteger(supervisorPollMs) && supervisorPollMs >= 5) {
    cliArgs.push("--supervisor-poll-ms", String(supervisorPollMs));
  }

  const child = spawn(binPath, cliArgs, {
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
    env: {
      ...process.env,
      GALERINA_MEMORY_OWNER_IPC_ADDR: ipcCreds.ipcAddr,
      GALERINA_MEMORY_OWNER_IPC_TOKEN: ipcCreds.ipcTokenHex,
    },
  });

  const pending = [];
  const waiters = [];
  let buf = "";
  let closed = false;

  child.stdout.on("data", chunk => {
    buf += chunk.toString("utf8");
    let nl = buf.indexOf("\n");
    while (nl >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (line.length > 0) {
        if (waiters.length > 0) waiters.shift()(line);
        else pending.push(line);
      }
      nl = buf.indexOf("\n");
    }
  });

  const exitPromise = new Promise(resolve => {
    child.on("close", code => {
      closed = true;
      while (waiters.length > 0) waiters.shift()(null);
      resolve(code);
    });
  });

  function readLine() {
    if (pending.length > 0) return Promise.resolve(pending.shift());
    if (closed) return Promise.resolve(null);
    return new Promise(resolve => waiters.push(resolve));
  }

  const step1Payload = JSON.stringify({
    module: lowered.nativeModule,
    flow_name: flowName,
    vectors,
    ...(thermalReading !== undefined && thermalReading !== null ? { thermal_reading: thermalReading } : {}),
  });
  child.stdin.write(step1Payload + "\n");

  const line1 = await readLine();
  if (!line1) {
    await exitPromise;
    return Object.freeze({
      ok: false,
      verdict: -1,
      error: "native cap-mem session exited before handshake",
      sharedOwnerIpc: false,
      eraseVerified: false,
      liveSlots: 0,
    });
  }
  const hello = JSON.parse(line1);
  if (hello.phase !== "SESSION_READY" || hello.k3_verdict !== 1) {
    child.stdin.end();
    await exitPromise;
    return Object.freeze({
      ok: false,
      verdict: hello.k3_verdict ?? -1,
      error: hello.error ?? "handshake refused",
      sharedOwnerIpc: hello.shared_owner_ipc === true,
      rustSelfSupervised: hello.rust_self_supervised === true,
      eraseVerified: false,
      liveSlots: 0,
    });
  }

  let authPack = null;
  try {
    authPack = await authorizeForSession({
      sessionNonce: hello.session_nonce,
      codeSha256: hello.code_sha256,
      ownerEpoch: hello.owner_epoch,
    });
  } catch (err) {
    child.stdin.end();
    const errLine = await readLine();
    await exitPromise;
    const errParsed = errLine ? JSON.parse(errLine) : null;
    return Object.freeze({
      ok: false,
      verdict: -1,
      error: String(err.message ?? err),
      codeSha256: hello.code_sha256,
      sessionNonce: hello.session_nonce,
      sharedOwnerIpc: true,
      eraseVerified: errParsed?.erase_verified === true,
      erasedBytes: errParsed?.erased_bytes ?? 0,
      liveSlots: 0,
    });
  }

  const serializeBigInts = obj =>
    JSON.parse(JSON.stringify(obj, (_k, v) => (typeof v === "bigint" ? v.toString() : v)));

  const normRev = r => ({
    session_nonce: r.session_nonce ?? r.sessionNonce,
    revocation_seq: r.revocation_seq ?? r.revocationSeq,
    revocation_epoch: r.revocation_epoch ?? r.revocationEpoch,
    program_digest: r.program_digest ?? r.programDigest,
    issued_at_ms: r.issued_at_ms ?? r.issuedAtMs,
    expires_at_ms: r.expires_at_ms ?? r.expiresAtMs,
    revoked_grant_ids: r.revoked_grant_ids ?? r.revokedGrantIds ?? [],
    signature_hex: r.signature_hex ?? r.signatureHex,
    evidence: (r.evidence ?? r.evidencePresent ?? true) === 1 || (r.evidence ?? r.evidencePresent ?? true) === true,
  });
  const normGrant = g => ({
    session_nonce: g.session_nonce ?? g.sessionNonce,
    grant_id: g.grant_id ?? g.grantId,
    caller_id: g.caller_id ?? g.callerId,
    perm_mask: g.perm_mask ?? g.permMask,
    grant_epoch: g.grant_epoch ?? g.grantEpoch,
    program_digest: g.program_digest ?? g.programDigest,
    issued_at_ms: g.issued_at_ms ?? g.issuedAtMs,
    expires_at_ms: g.expires_at_ms ?? g.expiresAtMs,
    effect_auth: g.effect_auth ?? g.effectAuth ?? 1,
    signature_hex: g.signature_hex ?? g.signatureHex,
    evidence: (g.evidence ?? g.evidencePresent ?? true) === 1 || (g.evidence ?? g.evidencePresent ?? true) === true,
    self_pubkey_present: g.self_pubkey_present === 1 || g.self_pubkey_present === true || g.selfPubkeyPresent === 1 || g.selfPubkeyPresent === true,
  });
  const step2Payload = JSON.stringify({
    revocation: serializeBigInts(normRev(authPack.revocation)),
    grant: serializeBigInts(normGrant(authPack.grant)),
  });
  child.stdin.write(step2Payload + "\n");
  child.stdin.end();

  const line2 = await readLine();
  await exitPromise;
  if (!line2) {
    return Object.freeze({
      ok: false,
      verdict: -1,
      error: "native cap-mem session exited without receipt",
      sharedOwnerIpc: true,
      eraseVerified: false,
      liveSlots: 0,
    });
  }
  const finalResp = JSON.parse(line2);
  const eraseVerified = finalResp.erase_verified === true && finalResp.live_slots === 0;
  const verdict = finalResp.ok === true && finalResp.k3_verdict === 1 && eraseVerified
    ? 1
    : (finalResp.k3_verdict === 0 ? 0 : -1);

  return Object.freeze({
    ok: verdict === 1,
    verdict,
    error: finalResp.error ?? null,
    codeSha256: finalResp.code_sha256 ?? hello.code_sha256,
    sessionNonce: finalResp.session_nonce ?? hello.session_nonce,
    sharedOwnerIpc: finalResp.shared_owner_ipc === true,
    sharedOwnerAddr: finalResp.shared_owner_addr ?? hello.shared_owner_addr ?? null,
    results: Object.freeze(Array.isArray(finalResp.results) ? finalResp.results : []),
    opsExecuted: finalResp.ops_executed ?? 0,
    lastMemReason: finalResp.last_mem_reason ?? null,
    erasedBytes: finalResp.erased_bytes ?? 0,
    eraseVerified,
    liveSlots: finalResp.live_slots ?? -1,
    rustSelfSupervised: finalResp.rust_self_supervised === true,
    supervisorPolls: finalResp.supervisor_polls ?? 0,
    cooperativeStopUsed: finalResp.cooperative_stop_used === true,
    stoppedDuringExecution: finalResp.stopped_during_execution === true,
  });
}
