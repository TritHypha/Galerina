// v2-lowering.mjs - Slice V2-2 WASM-backed compiler lowering & verification adapter.
// Covers:
//   1. FUNGI-INT-OVF-002 v2 path-sensitive interval narrowing, bounded loop accumulators,
//      and advisory interval-certificate v2 re-checking.
//   2. Hygienic local/parameter slot lowering ($u_<name> / $param_<idx>_<name>, no $pN collisions).
//   3. BitOps32 (i32.and/or/xor/shl/shr_s/shr_u/rotl/rotr) and Slice.equals constant-scan lowering.
//   4. Structured loop continuation (else { continue }) with strict K3 explicit-exit preservation.
// Zero legacy-ts imports, 0 JS regexes, 0 internal JS Set/Map instances,
// finally-guarded WASM linear-memory zero-scrubbing.
import crypto from "node:crypto";
import { v2LoweringPolicy, withStagedUtf16, withStagedPairBytes, b } from "./_k3.mjs";
export {
  INTERVAL_CERTIFICATE_V2_BOUND_SCHEMA,
  computeBoundIntervalCertificateV2Digest,
  verifyBoundIntervalCertificateV2,
} from "../../post-opt-gir-validator/host/index.mjs";

export const INTERVAL_CERTIFICATE_V2_SCHEMA = "galerina.k3.interval-certificate.v2";
export const I32_MIN_BIG = -2147483648n;
export const I32_MAX_BIG = 2147483647n;
export const SLICE_EQUALS_MAX_FOOTPRINT = 32768;

export const REL_OP_CODE = Object.freeze({
  "<": 1,
  "<=": 2,
  ">": 3,
  ">=": 4,
  "==": 5,
  "!=": 6,
});

export const BITOPS32_OPS = Object.freeze({
  and32: 1,
  or32: 2,
  xor32: 3,
  shl32: 4,
  shrS32: 5,
  shrU32: 6,
  rotl32: 7,
  rotr32: 8,
});

export const BITOPS32_WAT_MNEMONIC = Object.freeze({
  and32: "i32.and",
  or32: "i32.or",
  xor32: "i32.xor",
  shl32: "i32.shl",
  shrS32: "i32.shr_s",
  shrU32: "i32.shr_u",
  rotl32: "i32.rotl",
  rotr32: "i32.rotr",
});

export const STRUCTURED_ARM_KIND = Object.freeze({
  FORBIDDEN: -1,
  FALLTHROUGH: 0,
  RETURN: 1,
  CONTINUE: 2,
});

const CERT_V2_KEYS = Object.freeze([
  "schema",
  "obligation",
  "lo",
  "hi",
  "boundLo",
  "boundHi",
  "claimed",
  "digest",
]);

function toBigIntStrict(v) {
  if (typeof v === "bigint") return v;
  if (typeof v === "number" && Number.isSafeInteger(v)) return BigInt(v);
  return undefined;
}

function fitsI32Big(v) {
  return typeof v === "bigint" && v >= I32_MIN_BIG && v <= I32_MAX_BIG;
}

function clampToI32Num(v) {
  if (v < I32_MIN_BIG) return -2147483648;
  if (v > I32_MAX_BIG) return 2147483647;
  return Number(v);
}

function bigMin(a, bVal) {
  return a < bVal ? a : bVal;
}

function bigMax(a, bVal) {
  return a > bVal ? a : bVal;
}

function cloneIntervalEnv(env) {
  const out = Object.create(null);
  if (!env || typeof env !== "object") return out;
  for (const k of Object.keys(env)) {
    const iv = env[k];
    if (iv && typeof iv === "object") {
      const lo = toBigIntStrict(iv.lo);
      const hi = toBigIntStrict(iv.hi);
      if (lo !== undefined && hi !== undefined) {
        out[k] = Object.freeze({ lo, hi });
      }
    }
  }
  return out;
}

function joinIntervalEnv(envA, envB) {
  const out = Object.create(null);
  const keys = Object.create(null);
  for (const k of Object.keys(envA)) keys[k] = true;
  for (const k of Object.keys(envB)) keys[k] = true;
  for (const k of Object.keys(keys)) {
    const a = envA[k];
    const bIv = envB[k];
    if (a && bIv) {
      out[k] = Object.freeze({ lo: bigMin(a.lo, bIv.lo), hi: bigMax(a.hi, bIv.hi) });
    } else if (a) {
      out[k] = Object.freeze({ lo: I32_MIN_BIG, hi: I32_MAX_BIG });
    } else if (bIv) {
      out[k] = Object.freeze({ lo: I32_MIN_BIG, hi: I32_MAX_BIG });
    }
  }
  return out;
}

function negateRelOp(op) {
  if (op === "<") return ">=";
  if (op === "<=") return ">";
  if (op === ">") return "<=";
  if (op === ">=") return "<";
  if (op === "==") return "!=";
  if (op === "!=") return "==";
  return undefined;
}

// --- 1. FUNGI-INT-OVF-002 v2: Path-Sensitive Interval Narrowing ---

export function narrowIntervalRelV2(env, rel) {
  const nextEnv = cloneIntervalEnv(env);
  if (!rel || typeof rel !== "object" || typeof rel.left !== "string") {
    return Object.freeze({ verdict: 0, env: nextEnv });
  }
  const opCode = REL_OP_CODE[rel.op];
  if (opCode === undefined) {
    return Object.freeze({ verdict: 0, env: nextEnv });
  }
  const xIv = nextEnv[rel.left] ?? Object.freeze({ lo: I32_MIN_BIG, hi: I32_MAX_BIG });
  const offset = rel.offset === undefined ? 0n : toBigIntStrict(rel.offset);
  if (offset === undefined || !fitsI32Big(offset)) {
    return Object.freeze({ verdict: 0, env: nextEnv });
  }

  let yIsVar = false;
  let yIv;
  if (typeof rel.right === "string") {
    yIsVar = true;
    yIv = nextEnv[rel.right] ?? Object.freeze({ lo: I32_MIN_BIG, hi: I32_MAX_BIG });
  } else {
    const c = toBigIntStrict(rel.right);
    if (c === undefined || !fitsI32Big(c)) {
      return Object.freeze({ verdict: 0, env: nextEnv });
    }
    yIv = Object.freeze({ lo: c, hi: c });
  }

  const shiftedYLo = yIv.lo + offset;
  const shiftedYHi = yIv.hi + offset;
  const offsetValid = fitsI32Big(shiftedYLo) && fitsI32Big(shiftedYHi);

  const satVerdict = v2LoweringPolicy.narrowRelBoundVerdictK3(
    opCode,
    clampToI32Num(xIv.lo),
    clampToI32Num(xIv.hi),
    clampToI32Num(shiftedYLo),
    clampToI32Num(shiftedYHi),
    b(offsetValid),
  );
  if (satVerdict !== 1) {
    return Object.freeze({ verdict: satVerdict, env: nextEnv });
  }

  let newXLo = xIv.lo;
  let newXHi = xIv.hi;
  let newYLo = yIv.lo;
  let newYHi = yIv.hi;

  if (opCode === 1) {
    newXHi = bigMin(newXHi, shiftedYHi - 1n);
    newYLo = bigMax(newYLo, xIv.lo - offset + 1n);
  } else if (opCode === 2) {
    newXHi = bigMin(newXHi, shiftedYHi);
    newYLo = bigMax(newYLo, xIv.lo - offset);
  } else if (opCode === 3) {
    newXLo = bigMax(newXLo, shiftedYLo + 1n);
    newYHi = bigMin(newYHi, xIv.hi - offset - 1n);
  } else if (opCode === 4) {
    newXLo = bigMax(newXLo, shiftedYLo);
    newYHi = bigMin(newYHi, xIv.hi - offset);
  } else if (opCode === 5) {
    newXLo = bigMax(newXLo, shiftedYLo);
    newXHi = bigMin(newXHi, shiftedYHi);
    newYLo = bigMax(newYLo, xIv.lo - offset);
    newYHi = bigMin(newYHi, xIv.hi - offset);
  } else if (opCode === 6) {
    if (shiftedYLo === shiftedYHi) {
      if (newXLo === shiftedYLo) newXLo = newXLo + 1n;
      if (newXHi === shiftedYHi) newXHi = newXHi - 1n;
    }
  }

  if (v2LoweringPolicy.refinedIntervalValidK3(clampToI32Num(newXLo), clampToI32Num(newXHi)) !== 1) {
    return Object.freeze({ verdict: -1, env: nextEnv });
  }
  nextEnv[rel.left] = Object.freeze({ lo: newXLo, hi: newXHi });

  if (yIsVar) {
    if (v2LoweringPolicy.refinedIntervalValidK3(clampToI32Num(newYLo), clampToI32Num(newYHi)) !== 1) {
      return Object.freeze({ verdict: -1, env: nextEnv });
    }
    nextEnv[rel.right] = Object.freeze({ lo: newYLo, hi: newYHi });
  }

  return Object.freeze({ verdict: 1, env: nextEnv });
}

export function narrowByConditionV2(env, cond, branch = true) {
  const baseEnv = cloneIntervalEnv(env);
  if (!cond || typeof cond !== "object") {
    return Object.freeze({ verdict: 0, env: baseEnv });
  }
  if (cond.kind === "not") {
    return narrowByConditionV2(baseEnv, cond.expr, !branch);
  }
  if (cond.kind === "rel") {
    const effectiveOp = branch ? cond.op : negateRelOp(cond.op);
    if (!effectiveOp) return Object.freeze({ verdict: 0, env: baseEnv });
    return narrowIntervalRelV2(baseEnv, {
      left: cond.left,
      op: effectiveOp,
      right: cond.right,
      offset: cond.offset,
    });
  }
  if (cond.kind === "and") {
    if (branch) {
      const r1 = narrowByConditionV2(baseEnv, cond.left, true);
      const r2 = r1.verdict === 1
        ? narrowByConditionV2(r1.env, cond.right, true)
        : narrowByConditionV2(baseEnv, cond.right, true);
      const combined = v2LoweringPolicy.narrowCompoundGateK3(1, r1.verdict, r2.verdict, 0);
      return Object.freeze({ verdict: combined, env: combined === 1 ? r2.env : baseEnv });
    }
    const n1 = narrowByConditionV2(baseEnv, cond.left, false);
    const n2 = narrowByConditionV2(baseEnv, cond.right, false);
    const combined = v2LoweringPolicy.narrowCompoundGateK3(1, n1.verdict, n2.verdict, 1);
    if (combined !== 1) return Object.freeze({ verdict: combined, env: baseEnv });
    if (n1.verdict === 1 && n2.verdict === 1) {
      return Object.freeze({ verdict: 1, env: joinIntervalEnv(n1.env, n2.env) });
    }
    return Object.freeze({ verdict: 1, env: n1.verdict === 1 ? n1.env : n2.env });
  }
  if (cond.kind === "or") {
    if (branch) {
      const r1 = narrowByConditionV2(baseEnv, cond.left, true);
      const r2 = narrowByConditionV2(baseEnv, cond.right, true);
      const combined = v2LoweringPolicy.narrowCompoundGateK3(2, r1.verdict, r2.verdict, 0);
      if (combined !== 1) return Object.freeze({ verdict: combined, env: baseEnv });
      if (r1.verdict === 1 && r2.verdict === 1) {
        return Object.freeze({ verdict: 1, env: joinIntervalEnv(r1.env, r2.env) });
      }
      return Object.freeze({ verdict: 1, env: r1.verdict === 1 ? r1.env : r2.env });
    }
    const n1 = narrowByConditionV2(baseEnv, cond.left, false);
    const n2 = n1.verdict === 1
      ? narrowByConditionV2(n1.env, cond.right, false)
      : narrowByConditionV2(baseEnv, cond.right, false);
    const combined = v2LoweringPolicy.narrowCompoundGateK3(2, n1.verdict, n2.verdict, 1);
    return Object.freeze({ verdict: combined, env: combined === 1 ? n2.env : baseEnv });
  }
  return Object.freeze({ verdict: 0, env: baseEnv });
}

export function proveLoopAccumulatorV2(spec) {
  if (!spec || typeof spec !== "object") {
    return Object.freeze({ verdict: 0, minAcc: undefined, maxAcc: undefined });
  }
  const accLo = toBigIntStrict(spec.accLo);
  const accHi = toBigIntStrict(spec.accHi);
  const deltaLo = toBigIntStrict(spec.deltaLo);
  const deltaHi = toBigIntStrict(spec.deltaHi);
  const maxIters = toBigIntStrict(spec.maxIters);

  if (accLo === undefined || accHi === undefined || deltaLo === undefined || deltaHi === undefined) {
    return Object.freeze({ verdict: 0, minAcc: undefined, maxAcc: undefined });
  }
  if (accLo > accHi || deltaLo > deltaHi) {
    return Object.freeze({ verdict: -1, minAcc: undefined, maxAcc: undefined });
  }
  const hasProvenCap = maxIters !== undefined;
  const capNonNegative = hasProvenCap && maxIters >= 0n;
  if (!hasProvenCap) {
    const verdict = v2LoweringPolicy.loopAccumulatorGateK3(0, 1, 0, 0);
    return Object.freeze({ verdict, minAcc: undefined, maxAcc: undefined });
  }
  if (!capNonNegative) {
    const verdict = v2LoweringPolicy.loopAccumulatorGateK3(1, 0, 0, 0);
    return Object.freeze({ verdict, minAcc: undefined, maxAcc: undefined });
  }

  const minStep = deltaLo < 0n ? deltaLo : 0n;
  const maxStep = deltaHi > 0n ? deltaHi : 0n;
  const minAcc = accLo + maxIters * minStep;
  const maxAcc = accHi + maxIters * maxStep;
  const minFits = fitsI32Big(minAcc);
  const maxFits = fitsI32Big(maxAcc);
  const verdict = v2LoweringPolicy.loopAccumulatorGateK3(1, 1, b(minFits), b(maxFits));
  return Object.freeze({ verdict, minAcc, maxAcc });
}

// --- 1b. Advisory Interval Certificate v2 Re-Checker ---

export function solverClaimAloneK3(solverClaim) {
  return v2LoweringPolicy.solverClaimAloneK3(solverClaim | 0);
}

export function computeIntervalCertificateV2Digest(cert) {
  const payload = [
    String(cert.schema ?? ""),
    String(cert.obligation ?? ""),
    String(cert.lo ?? ""),
    String(cert.hi ?? ""),
    String(cert.boundLo ?? ""),
    String(cert.boundHi ?? ""),
    String(cert.claimed ?? ""),
  ].join("|");
  return "sha256:" + crypto.createHash("sha256").update(payload, "utf8").digest("hex");
}

function hasExactOwnCertKeys(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return false;
  const proto = Object.getPrototypeOf(obj);
  if (proto !== Object.prototype && proto !== null) return false;
  const ownKeys = Object.keys(obj);
  if (ownKeys.length !== CERT_V2_KEYS.length) return false;
  const seen = Object.create(null);
  for (const k of ownKeys) seen[k] = true;
  for (const req of CERT_V2_KEYS) {
    if (!seen[req]) return false;
  }
  return true;
}

export function verifyIntervalCertificateV2(cert, opts = {}) {
  const trustedVerdict = opts.trustedVerdict === undefined ? 1 : opts.trustedVerdict;
  const unprovedFlag = opts.unprovedFlag === undefined ? -1 : opts.unprovedFlag;

  if (!hasExactOwnCertKeys(cert)) {
    return Object.freeze({
      verdict: v2LoweringPolicy.certificateElideGateK3(trustedVerdict, 0, -1, 0, unprovedFlag),
      bindingValid: false,
      recheckValid: false,
    });
  }

  const schemaOk = cert.schema === INTERVAL_CERTIFICATE_V2_SCHEMA;
  const obligationOk = typeof cert.obligation === "string" && cert.obligation.length > 0;
  const lo = toBigIntStrict(cert.lo);
  const hi = toBigIntStrict(cert.hi);
  const boundLo = toBigIntStrict(cert.boundLo);
  const boundHi = toBigIntStrict(cert.boundHi);
  const expectedDigest = computeIntervalCertificateV2Digest(cert);
  const digestOk = typeof cert.digest === "string" && cert.digest === expectedDigest;

  const bindingValid = schemaOk && obligationOk && digestOk && lo !== undefined && hi !== undefined && boundLo !== undefined && boundHi !== undefined;
  const bindingK3 = bindingValid ? 1 : -1;

  let recheckK3 = 0;
  if (bindingValid && opts.skipRecheck !== true) {
    const boundsHold = lo <= hi && lo >= boundLo && hi <= boundHi && fitsI32Big(lo) && fitsI32Big(hi);
    recheckK3 = boundsHold ? 1 : -1;
  }

  const solverClaim = typeof cert.claimed === "number" ? cert.claimed : 0;
  const verdict = v2LoweringPolicy.certificateElideGateK3(
    trustedVerdict,
    solverClaim,
    bindingK3,
    recheckK3,
    unprovedFlag,
  );

  return Object.freeze({
    verdict,
    bindingValid,
    recheckValid: recheckK3 === 1,
    expectedDigest,
  });
}

// --- 2. Hygienic Local & Parameter Slot Lowering ---

function isAsciiIdentChar(ch) {
  return ch === 95 || (ch >= 48 && ch <= 57) || (ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122);
}

function sanitizeIdentPart(raw) {
  if (typeof raw !== "string" || raw.length === 0) return "";
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    out += isAsciiIdentChar(ch) ? raw[i] : "_";
  }
  return out;
}

export function isLegacySyntheticParamNameWasm(name) {
  if (typeof name !== "string" || name.length < 2 || name.length > 64) return false;
  return withStagedUtf16(v2LoweringPolicy, name, (n) => v2LoweringPolicy.isLegacySyntheticParamName(0, n)) === 1;
}

export function isHygienicUserLocalNameWasm(name) {
  if (typeof name !== "string" || name.length < 4 || name.length > 128) return false;
  return withStagedUtf16(v2LoweringPolicy, name, (n) => v2LoweringPolicy.isHygienicUserLocalName(0, n)) === 1;
}

export function isHygienicParamNameWasm(name) {
  if (typeof name !== "string" || name.length < 8 || name.length > 128) return false;
  return withStagedUtf16(v2LoweringPolicy, name, (n) => v2LoweringPolicy.isHygienicParamName(0, n)) === 1;
}

export function mangleHygienicLocal(name, scopeId) {
  const clean = sanitizeIdentPart(name);
  if (clean.length === 0) return "";
  if (scopeId !== undefined && scopeId !== null && String(scopeId).length > 0) {
    const cleanScope = sanitizeIdentPart(String(scopeId));
    return "$u_" + cleanScope + "_" + clean;
  }
  return "$u_" + clean;
}

export function mangleHygienicParam(index, name) {
  if (!Number.isInteger(index) || index < 0) return "";
  const clean = sanitizeIdentPart(name);
  if (clean.length === 0) return "";
  return "$param_" + String(index) + "_" + clean;
}

export function validateHygienicSlotsK3(slots) {
  if (!Array.isArray(slots) || slots.length === 0) return 0;
  const seen = Object.create(null);
  let overall = 1;
  for (const slot of slots) {
    if (typeof slot !== "string" || slot.length === 0) return 0;
    const dup = Boolean(seen[slot]);
    seen[slot] = true;
    const isLegacy = isLegacySyntheticParamNameWasm(slot);
    const isLocal = isHygienicUserLocalNameWasm(slot);
    const isParam = isHygienicParamNameWasm(slot);
    const v = v2LoweringPolicy.hygienicSlotCollisionGateK3(
      b(isLegacy),
      b(isLocal),
      b(isParam),
      b(dup),
    );
    overall = v2LoweringPolicy.k3And(overall, v);
  }
  return overall;
}

// --- 3. BitOps32 & Slice.equals Primitive Lowering ---

export function bitops32OpcodeByte(opName) {
  const opCode = BITOPS32_OPS[opName];
  if (opCode === undefined) return -1;
  return v2LoweringPolicy.bitops32OpcodeByte(opCode);
}

export function bitops32LoweringGateK3(spec) {
  if (!spec || typeof spec !== "object") return 0;
  const opCode = BITOPS32_OPS[spec.op];
  if (opCode === undefined) return -1;
  const shiftCount = spec.shiftCount === undefined ? 0 : (spec.shiftCount | 0);
  const isMasked = b(Boolean(spec.isExplicitlyMasked));
  const secretTaintK3 = spec.secretTaintK3 === undefined ? -1 : spec.secretTaintK3;
  const isAuditedCrypto = b(Boolean(spec.isAuditedCryptoModule));
  return v2LoweringPolicy.bitops32LoweringGateK3(
    opCode,
    shiftCount,
    isMasked,
    secretTaintK3,
    isAuditedCrypto,
  );
}

export function evalBitOps32(opName, a, bVal, opts = {}) {
  const verdict = bitops32LoweringGateK3({
    op: opName,
    shiftCount: bVal,
    isExplicitlyMasked: Boolean(opts.isExplicitlyMasked),
    secretTaintK3: opts.secretTaintK3 === undefined ? -1 : opts.secretTaintK3,
    isAuditedCryptoModule: Boolean(opts.isAuditedCryptoModule),
  });
  if (verdict !== 1) {
    return Object.freeze({ verdict, value: undefined, opcodeByte: bitops32OpcodeByte(opName) });
  }
  const x = a | 0;
  const y = bVal | 0;
  const k = y & 31;
  let value;
  if (opName === "and32") value = (x & y) | 0;
  else if (opName === "or32") value = (x | y) | 0;
  else if (opName === "xor32") value = (x ^ y) | 0;
  else if (opName === "shl32") value = (x << k) | 0;
  else if (opName === "shrS32") value = (x >> k) | 0;
  else if (opName === "shrU32") value = ((x >>> k) | 0);
  else if (opName === "rotl32") value = (k === 0 ? x : ((x << k) | (x >>> (32 - k)))) | 0;
  else if (opName === "rotr32") value = (k === 0 ? x : ((x >>> k) | (x << (32 - k)))) | 0;
  else return Object.freeze({ verdict: -1, value: undefined, opcodeByte: -1 });

  return Object.freeze({
    verdict: 1,
    value,
    opcodeByte: bitops32OpcodeByte(opName),
    watMnemonic: BITOPS32_WAT_MNEMONIC[opName],
  });
}

export function sliceEqualsContractGateK3(lenA, lenB, maxFootprint = SLICE_EQUALS_MAX_FOOTPRINT, trustAK3 = 1, trustBK3 = 1) {
  return v2LoweringPolicy.sliceEqualsContractGateK3(
    lenA | 0,
    lenB | 0,
    maxFootprint | 0,
    trustAK3,
    trustBK3,
  );
}

export function sliceEqualsBytesK3(bytesA, bytesB, opts = {}) {
  if (!(bytesA instanceof Uint8Array) || !(bytesB instanceof Uint8Array)) return 0;
  const maxFootprint = opts.maxFootprint === undefined ? SLICE_EQUALS_MAX_FOOTPRINT : opts.maxFootprint;
  const trustAK3 = opts.trustAK3 === undefined ? 1 : opts.trustAK3;
  const trustBK3 = opts.trustBK3 === undefined ? 1 : opts.trustBK3;
  const gate = sliceEqualsContractGateK3(bytesA.length, bytesB.length, maxFootprint, trustAK3, trustBK3);
  if (gate !== 1) return gate;
  return withStagedPairBytes(v2LoweringPolicy, bytesA, bytesB, (lenA, lenB) =>
    v2LoweringPolicy.sliceEqualsBytesK3(lenA, lenB),
  );
}

// --- 4. Structured Loop Continuation (else { continue }) ---

export function validateStructuredLoopContinueK3(spec) {
  if (!spec || typeof spec !== "object") return 0;
  return v2LoweringPolicy.structuredLoopContinueGateK3(
    b(Boolean(spec.inBoundedWhile)),
    b(Boolean(spec.hasProvenBound)),
    spec.thenArmKind === undefined ? 0 : spec.thenArmKind,
    spec.elseArmKind === undefined ? 0 : spec.elseArmKind,
    b(Boolean(spec.hasBreak)),
    b(Boolean(spec.hasElseIf)),
    b(Boolean(spec.hasTryCatch)),
    b(Boolean(spec.hasNullOrNaN)),
  );
}

export function lowerStructuredWhileContinueWat(spec) {
  const verdict = validateStructuredLoopContinueK3(spec);
  if (verdict !== 1) {
    return Object.freeze({ verdict, wat: undefined });
  }
  const loopLabel = "$loop_" + sanitizeIdentPart(spec.loopLabel ?? "0");
  const condWat = typeof spec.condWat === "string" && spec.condWat.length > 0 ? spec.condWat : "(local.get $u_cond)";
  const thenWat = spec.thenArmKind === STRUCTURED_ARM_KIND.RETURN
    ? "(return " + (spec.thenReturnWat ?? "(i32.const -1)") + ")"
    : "(br " + loopLabel + ")";
  const elseWat = spec.elseArmKind === STRUCTURED_ARM_KIND.CONTINUE
    ? "(br " + loopLabel + ")"
    : "(return " + (spec.elseReturnWat ?? "(i32.const 1)") + ")";
  const wat = [
    "(loop " + loopLabel,
    "  " + condWat,
    "  (if",
    "    (then " + thenWat + ")",
    "    (else " + elseWat + ")",
    "  )",
    ")",
  ].join("\n");
  return Object.freeze({ verdict: 1, wat });
}
