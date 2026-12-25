// decimal-core.mjs — canonical exact base-10 Decimal & Money core for core-runtime-wasm.
// Policy gates, syntax validation, rounding-mode/currency classification, and limits execute
// inside zero-import .wasm modules (decimal_policy, wasm_token_validators, wasm_abi_and_grant_policy).

import { wasm, b, isSafeI32, callByteValidator } from "./_k3.mjs";

export const DEC_TRAP_KINDS = [
  "MalformedDecimal", "DivisionByZero", "ScaleOutOfRange", "UnknownRoundMode",
  "MissingRoundMode", "DecimalLimitExceeded", "UnknownDecimalHandle",
  "InexactOperandRefused", "DecimalOperandRequired", "PartialDecimalOperator",
  "MixedDecimalOperand", "UnsupportedDecimalMethod", "WrongArity",
];

export const MONEY_TRAP_KINDS = [
  "MalformedMoneyAmount", "MoneyScaleExceedsMinorUnits", "CurrencyMismatch",
  "UnknownCurrency", "MoneyOperandNotExact", "UnknownMoneyHandle",
];

export const MAX_DECIMAL_SCALE = 100;
export const MAX_DECIMAL_DIGITS = 256;

export const ROUND_MODES = [
  "halfEven", "halfUp", "halfDown", "up", "down", "ceiling", "floor",
];

const TRAP_SET = new Set([...DEC_TRAP_KINDS, ...MONEY_TRAP_KINDS]);
const TEN = 10n;
const pow10 = (n) => TEN ** BigInt(n);

export function isRoundMode(s) {
  if (typeof s !== "string") return false;
  const code = callByteValidator(wasm.tokenValidators, "roundModeCode", s);
  return wasm.decimal.roundModeVerdictK3(b(code >= 1 && code <= 7)) === 1;
}

export function isDecTrap(r) {
  if (typeof r !== "string") return false;
  return wasm.decimal.decTrapVerdictK3(b(TRAP_SET.has(r))) === -1;
}

export function isExactTrapLabel(s) {
  if (typeof s !== "string") return false;
  return wasm.decimal.decTrapVerdictK3(b(TRAP_SET.has(s))) === -1;
}

function magnitudeDigits(u) {
  return (u < 0n ? -u : u).toString().length;
}

function checkLimits(dec) {
  const scaleArg = isSafeI32(dec.scale) ? dec.scale : -1;
  const digits = magnitudeDigits(dec.unscaled);
  const digitsArg = isSafeI32(digits) ? digits : -1;
  if (wasm.abiGrant.decLimitVerdictK3(scaleArg, digitsArg) !== 1) {
    return { ok: false, trap: "DecimalLimitExceeded" };
  }
  return { ok: true, dec };
}

export function parseDec(text) {
  if (typeof text !== "string") return { ok: false, trap: "MalformedDecimal" };
  const syntaxK3 = callByteValidator(wasm.tokenValidators, "isCanonicalDecimalBytesK3", text);
  if (syntaxK3 === -1) return { ok: false, trap: "MalformedDecimal" };
  if (syntaxK3 !== 1) {
    // Length exceeded 64KiB scratch page; validate canonical ASCII structure linearly so
    // over-limit canonical text still traps DecimalLimitExceeded rather than MalformedDecimal.
    const canonical = /^-?(0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(text);
    return { ok: false, trap: canonical ? "DecimalLimitExceeded" : "MalformedDecimal" };
  }
  const neg = text.charCodeAt(0) === 45;
  const body = neg ? text.slice(1) : text;
  const dot = body.indexOf(".");
  const intPart = dot === -1 ? body : body.slice(0, dot);
  const fracPart = dot === -1 ? "" : body.slice(dot + 1);
  if (wasm.decimal.decScaleVerdictK3(isSafeI32(fracPart.length) ? fracPart.length : -1) !== 1) {
    return { ok: false, trap: "DecimalLimitExceeded" };
  }
  if (intPart.length + fracPart.length > MAX_DECIMAL_DIGITS + 1) {
    return { ok: false, trap: "DecimalLimitExceeded" };
  }
  const mag = BigInt(intPart + fracPart);
  return checkLimits({ unscaled: neg ? -mag : mag, scale: fracPart.length });
}

export function isCanonicalDecimal(text) {
  return parseDec(text).ok;
}

export function formatDec(dec) {
  const neg = dec.unscaled < 0n;
  let digits = (neg ? -dec.unscaled : dec.unscaled).toString();
  if (dec.scale === 0) return (neg ? "-" : "") + digits;
  while (digits.length <= dec.scale) digits = "0" + digits;
  const cut = digits.length - dec.scale;
  return (neg ? "-" : "") + digits.slice(0, cut) + "." + digits.slice(cut);
}

function finish(dec) {
  const checked = checkLimits(dec);
  return checked.ok ? formatDec(checked.dec) : checked.trap;
}

function align(a, bDec) {
  const scale = Math.max(a.scale, bDec.scale);
  return {
    ua: a.unscaled * pow10(scale - a.scale),
    ub: bDec.unscaled * pow10(scale - bDec.scale),
    scale,
  };
}

function parsePair(a, bStr) {
  const pa = parseDec(a);
  if (!pa.ok) return { ok: false, trap: pa.trap };
  const pb = parseDec(bStr);
  if (!pb.ok) return { ok: false, trap: pb.trap };
  return { ok: true, a: pa.dec, b: pb.dec };
}

export function decAdd(a, bStr) {
  const p = parsePair(a, bStr);
  if (!p.ok) return p.trap;
  const { ua, ub, scale } = align(p.a, p.b);
  return finish({ unscaled: ua + ub, scale });
}

export function decSub(a, bStr) {
  const p = parsePair(a, bStr);
  if (!p.ok) return p.trap;
  const { ua, ub, scale } = align(p.a, p.b);
  return finish({ unscaled: ua - ub, scale });
}

export function decMul(a, bStr) {
  const p = parsePair(a, bStr);
  if (!p.ok) return p.trap;
  return finish({ unscaled: p.a.unscaled * p.b.unscaled, scale: p.a.scale + p.b.scale });
}

export function decNeg(a) {
  const pa = parseDec(a);
  if (!pa.ok) return pa.trap;
  return finish({ unscaled: -pa.dec.unscaled, scale: pa.dec.scale });
}

export function decAbs(a) {
  const pa = parseDec(a);
  if (!pa.ok) return pa.trap;
  const u = pa.dec.unscaled;
  return finish({ unscaled: u < 0n ? -u : u, scale: pa.dec.scale });
}

export function decCompare(a, bStr) {
  const p = parsePair(a, bStr);
  if (!p.ok) return p.trap;
  const { ua, ub } = align(p.a, p.b);
  return ua < ub ? -1 : ua > ub ? 1 : 0;
}

function roundDiv(N, D, mode) {
  const q = N / D;
  const r = N - q * D;
  if (r === 0n) return q;
  const neg = N < 0n;
  const twiceAbsR = (r < 0n ? -r : r) * 2n;
  let away;
  switch (mode) {
    case "down":     away = false; break;
    case "up":       away = true; break;
    case "floor":    away = neg; break;
    case "ceiling":  away = !neg; break;
    case "halfUp":   away = twiceAbsR >= D; break;
    case "halfDown": away = twiceAbsR > D; break;
    case "halfEven": away = twiceAbsR > D || (twiceAbsR === D && (q % 2n) !== 0n); break;
    default:         away = false; break;
  }
  return away ? (neg ? q - 1n : q + 1n) : q;
}

export function checkRoundMode(mode) {
  if (typeof mode !== "string" || mode === "") return { ok: false, trap: "MissingRoundMode" };
  const code = callByteValidator(wasm.tokenValidators, "roundModeCode", mode);
  if (code === 0) return { ok: false, trap: "MissingRoundMode" };
  if (code >= 1 && code <= 7) return { ok: true, mode };
  return { ok: false, trap: "UnknownRoundMode" };
}

function checkScale(scale) {
  if (!isSafeI32(scale)) return false;
  return wasm.decimal.decScaleVerdictK3(scale) === 1;
}

export function decDiv(a, bStr, scale, mode) {
  if (!checkScale(scale)) return "ScaleOutOfRange";
  const m = checkRoundMode(mode);
  if (!m.ok) return m.trap;
  const p = parsePair(a, bStr);
  if (!p.ok) return p.trap;
  const code = wasm.decimal.decDivAdmitCode(
    1,
    1,
    b(p.b.unscaled === 0n),
    scale,
    1,
  );
  if (code === 2) return "DivisionByZero";
  if (code !== 0) return "MalformedDecimal";
  const exp = scale + p.b.scale - p.a.scale;
  let num = p.a.unscaled;
  let den = p.b.unscaled;
  if (exp >= 0) num *= pow10(exp);
  else den *= pow10(-exp);
  if (den < 0n) { num = -num; den = -den; }
  return finish({ unscaled: roundDiv(num, den, m.mode), scale });
}

export function decRem(a, bStr) {
  const p = parsePair(a, bStr);
  if (!p.ok) return p.trap;
  if (p.b.unscaled === 0n) return "DivisionByZero";
  const { ua, ub, scale } = align(p.a, p.b);
  const q = ua / ub;
  return finish({ unscaled: ua - q * ub, scale });
}

export function decQuantize(a, scale, mode) {
  const scaleValid = checkScale(scale);
  const modeCode = typeof mode === "string"
    ? callByteValidator(wasm.tokenValidators, "roundModeCode", mode)
    : 0;
  const pa = scaleValid && modeCode >= 1 && modeCode <= 7 ? parseDec(a) : { ok: false, trap: "MalformedDecimal" };
  const qCode = wasm.abiGrant.decQuantizeCode(
    b(scaleValid),
    modeCode,
    b(pa.ok),
    pa.ok ? pa.dec.scale : 0,
    scaleValid ? scale : 0,
  );
  if (qCode === 2) return "ScaleOutOfRange";
  if (qCode === 3) return "MissingRoundMode";
  if (qCode === 4) return "UnknownRoundMode";
  if (qCode === 5) return pa.trap;
  if (qCode < 0) return "ScaleOutOfRange";
  const d = pa.dec;
  if (qCode === 0) return finish({ unscaled: d.unscaled * pow10(scale - d.scale), scale });
  return finish({ unscaled: roundDiv(d.unscaled, pow10(d.scale - scale), mode), scale });
}

export function decRescaleExact(a, scale) {
  const scaleValid = checkScale(scale);
  const pa = scaleValid ? parseDec(a) : { ok: false, trap: "MalformedDecimal" };
  let exactDivisible = 1;
  let drop = 1n;
  if (scaleValid && pa.ok && pa.dec.scale > scale) {
    drop = pow10(pa.dec.scale - scale);
    exactDivisible = pa.dec.unscaled % drop === 0n ? 1 : 0;
  }
  const rCode = wasm.abiGrant.decRescaleExactCode(
    b(scaleValid),
    b(pa.ok),
    pa.ok ? pa.dec.scale : 0,
    scaleValid ? scale : 0,
    exactDivisible,
  );
  if (rCode === 2) return "ScaleOutOfRange";
  if (rCode === 3) return pa.trap;
  if (rCode < 0) return "ScaleOutOfRange";
  const d = pa.dec;
  if (rCode === 0) return finish({ unscaled: d.unscaled * pow10(scale - d.scale), scale });
  return finish({ unscaled: d.unscaled / drop, scale });
}

export function decScale(a) {
  const pa = parseDec(a);
  return pa.ok ? pa.dec.scale : pa.trap;
}

export function decFromInt(n) {
  if (typeof n === "bigint") return finish({ unscaled: n, scale: 0 });
  if (typeof n !== "number" || !Number.isSafeInteger(n)) return "MalformedDecimal";
  return finish({ unscaled: BigInt(n), scale: 0 });
}

export function decIsZero(a) {
  const pa = parseDec(a);
  return pa.ok && pa.dec.unscaled === 0n;
}

export const HOST_MONEY_MINOR_UNITS = new Map([
  ["GBP", 2], ["EUR", 2], ["USD", 2], ["CHF", 2], ["JPY", 0],
  ["CAD", 2], ["AUD", 2], ["NZD", 2], ["SGD", 2], ["HKD", 2],
]);

export function admitMoneyAmount(text, minorUnits) {
  const minorValid = isSafeI32(minorUnits);
  const p = parseDec(text);
  const code = wasm.decimal.admitMoneyCode(
    b(minorValid),
    minorValid ? minorUnits : -1,
    b(p.ok),
    p.ok ? p.dec.scale : 0,
  );
  if (code === 1) return { ok: false, trap: "UnknownCurrency" };
  if (code === 2) return { ok: false, trap: p.trap === "MalformedDecimal" ? "MalformedMoneyAmount" : p.trap };
  if (code === 3) return { ok: false, trap: "MoneyScaleExceedsMinorUnits" };
  if (code !== 0) return { ok: false, trap: "UnknownCurrency" };
  const r = finish({ unscaled: p.dec.unscaled * pow10(minorUnits - p.dec.scale), scale: minorUnits });
  return isDecTrap(r) ? { ok: false, trap: r } : { ok: true, amount: r };
}
