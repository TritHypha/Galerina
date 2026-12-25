// auth.mjs - Thin ESM host adapter for Galerina Auth (@galerina/auth).
//
// All pure K3 verdict algebra, auth-factor decisions, byte-slice token/header/PEM/JWS
// validators, bearer/JWT claim/key-type/window policies, and TLSTP S1 cert-gate rules live
// in three zero-import .fungi WASM modules under ../wasm/:
//   - auth_k3_policy.wasm
//   - auth_token_validators.wasm
//   - auth_bearer_policy.wasm
//
// This adapter has 0 imports from packages-ts/. Crypto primitives (HMAC, asymmetric verify,
// key parsing) stay on the node:crypto host boundary; only their outcomes feed WASM decisions,
// and linear scratch memory is scrubbed after every WASM byte-slice call.

import { createHmac, createPublicKey, verify as cryptoVerify } from "node:crypto";
import { K3_UNKNOWN } from "../../tower-citizen/host/index.mjs";
import {
  wasm,
  b,
  isSafeI32,
  isSafeI64,
  toI64,
  isExactMicrosI64,
  toMicrosI64,
  callByteValidator,
  callTwoBytesEqualK3,
  callTwoStringEqualK3,
  callTwoStringAsciiCaseEqK3,
  isNonBlankWasmK3,
  hasPemMarkerWasmK3,
} from "./_k3.mjs";

const { k3Policy, tokenValidators, bearerPolicy } = wasm;

export const wasmModules = Object.freeze({
  k3Policy,
  tokenValidators,
  bearerPolicy,
});

export { K3_UNKNOWN };

export function isK3Unknown(v) {
  return v === K3_UNKNOWN;
}

export const Verdict = Object.freeze({
  DENY: -1,
  NEUTRAL: 0,
  ALLOW: 1,
  UNKNOWN: K3_UNKNOWN,
  /** @deprecated use Verdict.UNKNOWN; this is the K3_UNKNOWN sentinel, never the trit 0. */
  INDETERMINATE: K3_UNKNOWN,
});

// Encode a verdict for WASM: -1/0/+1 trits, 2 = the UNKNOWN sentinel, 3 = junk.
function encodeVerdict(v) {
  if (v === K3_UNKNOWN) return 2;
  if (v === -1 || v === 0 || v === 1) return v;
  return 3;
}

function decodeVerdict(code) {
  if (code === 2) return K3_UNKNOWN;
  return code;
}

function describe(v) {
  try {
    return typeof v === "string" ? JSON.stringify(v) : String(v);
  } catch {
    return typeof v;
  }
}

class SecurityTrap extends Error {
  constructor(message) {
    super(`[SECURITY_TRAP]: ${message}`);
    this.name = "SecurityTrap";
  }
}

function refuseJunk(where, v) {
  throw new SecurityTrap(`${where}: ${describe(v)} is neither a trit nor the K3_UNKNOWN sentinel — fail-closed`);
}

export function vAnd(a, bVal) {
  const code = k3Policy.k3AndCode(encodeVerdict(a), encodeVerdict(bVal));
  if (code === 3) {
    if (encodeVerdict(a) === 3) refuseJunk("vAnd", a);
    refuseJunk("vAnd", bVal);
  }
  return decodeVerdict(code);
}

export function vOr(a, bVal) {
  const code = k3Policy.k3OrCode(encodeVerdict(a), encodeVerdict(bVal));
  if (code === 3) {
    if (encodeVerdict(a) === 3) refuseJunk("vOr", a);
    refuseJunk("vOr", bVal);
  }
  return decodeVerdict(code);
}

export function allOf(verdicts) {
  const len = isSafeI32(verdicts.length) ? verdicts.length : -1;
  const empty = k3Policy.k3EmptyFoldCode(len);
  if (empty === 2) return K3_UNKNOWN;
  if (empty !== 1) refuseJunk("allOf", verdicts.length);
  let acc = verdicts[0];
  for (let i = 1; i < verdicts.length; i += 1) acc = vAnd(acc, verdicts[i]);
  if (verdicts.length === 1 && encodeVerdict(acc) === 3) refuseJunk("vAnd", acc);
  return acc;
}

export function anyOf(verdicts) {
  const len = isSafeI32(verdicts.length) ? verdicts.length : -1;
  const empty = k3Policy.k3EmptyFoldCode(len);
  if (empty === 2) return K3_UNKNOWN;
  if (empty !== 1) refuseJunk("anyOf", verdicts.length);
  let acc = verdicts[0];
  for (let i = 1; i < verdicts.length; i += 1) acc = vOr(acc, verdicts[i]);
  if (verdicts.length === 1 && encodeVerdict(acc) === 3) refuseJunk("vOr", acc);
  return acc;
}

export function collapse(v) {
  return k3Policy.k3AuthorizedCode(encodeVerdict(v)) === 1 ? "allow" : "deny";
}

export function authorize(v) {
  return k3Policy.k3AuthorizedCode(encodeVerdict(v)) === 1;
}

export const GOV_3VL_DIAGNOSTIC = "FUNGI-GOV-3VL-001";

function unknownDiagnostic() {
  return {
    code: GOV_3VL_DIAGNOSTIC,
    name: "INDETERMINATE_COLLAPSED_TO_DENY",
    severity: "warning",
    message: "UNKNOWN governance verdict reached a trust boundary → collapsed to deny",
  };
}

export function decideAtBoundary(v, onDiagnostic) {
  const diagnostic = k3Policy.k3BoundaryDiagnosticCode(encodeVerdict(v)) === 0
    ? { kind: "NONE" }
    : { kind: "PRESENT", ...unknownDiagnostic() };
  if (diagnostic.kind === "PRESENT" && onDiagnostic) {
    onDiagnostic({
      code: diagnostic.code,
      name: diagnostic.name,
      severity: diagnostic.severity,
      message: diagnostic.message,
    });
  }
  return {
    verdict: v,
    decision: collapse(v),
    authorized: authorize(v),
    diagnostic,
  };
}

// ---- Case-insensitive header lookup via WASM asciiCaseInsensitiveEqualK3 ----
function header(headers, name) {
  for (const k of Object.keys(headers)) {
    if (callTwoStringAsciiCaseEqK3(tokenValidators, k, name) === 1) {
      return headers[k];
    }
  }
  return undefined;
}

// ---- credential.ts: required-auth posture factor ----
export function headerPresenceVerdict(headers, opts = {}) {
  const name = opts.header ?? "authorization";
  const raw = header(headers, name);
  const present = typeof raw === "string" && isNonBlankWasmK3(raw) === 1;
  return decodeVerdict(
    k3Policy.headerPresenceCode(b(opts.allowHeaderPresenceFallback === true), b(present)),
  );
}

// ---- bearer.ts: JWT / bearer-token authentication factor ----
const HMAC_HASH_BY_CODE = Object.freeze({ 1: "sha256", 2: "sha384", 3: "sha512" });
const RSA_HASH_BY_CODE = Object.freeze({ 11: "sha256", 12: "sha384", 13: "sha512" });

function isSerializedAsymmetricKey(key) {
  const text = typeof key === "string" ? key : Buffer.from(key).toString("utf8");
  if (hasPemMarkerWasmK3(text) === 1) {
    return true;
  }
  const trimmed = text.trim();
  if (trimmed.length > 0 && trimmed.charCodeAt(0) === 123) {
    try {
      const parsed = JSON.parse(trimmed);
      if (
        parsed !== null
        && typeof parsed === "object"
        && !Array.isArray(parsed)
        && typeof parsed.kty === "string"
        && callByteValidator(tokenValidators, "classifyJwkKtyOctK3", parsed.kty) === -1
      ) {
        const pub = createPublicKey({ key: parsed, format: "jwk" });
        return typeof pub.asymmetricKeyType === "string";
      }
    } catch {
      // not a usable public JWK
    }
  }
  const bytes = typeof key === "string" ? Buffer.from(key, "utf8") : Buffer.from(key);
  for (const type of ["spki", "pkcs1"]) {
    try {
      const pub = createPublicKey({ key: bytes, format: "der", type });
      if (typeof pub.asymmetricKeyType === "string") {
        return true;
      }
    } catch {
      // try next encoding
    }
  }
  try {
    const pub = typeof key === "string"
      ? createPublicKey(key)
      : createPublicKey({ key: bytes, format: "der", type: "spki" });
    return typeof pub.asymmetricKeyType === "string";
  } catch {
    return false;
  }
}

function b64urlToBuf(s) {
  if (callByteValidator(tokenValidators, "isStrictBase64UrlK3", s) !== 1) {
    return null;
  }
  try {
    return Buffer.from(s, "base64url");
  } catch {
    return null;
  }
}

function parseJsonSegment(seg) {
  const buf = b64urlToBuf(seg);
  if (buf === null) return null;
  let value;
  try {
    value = JSON.parse(buf.toString("utf8"));
  } catch {
    return null;
  }
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  return value;
}

function verifySignature(algCode, signingInput, signature, key) {
  try {
    const family = bearerPolicy.bearerAlgFamilyCode(algCode);
    if (family === 1) {
      const keyIsNonUint8Obj = typeof key === "object" && key !== null && !(key instanceof Uint8Array);
      const serializedAsym = !keyIsNonUint8Obj && isSerializedAsymmetricKey(key);
      if (bearerPolicy.bearerKeyTypeMatchK3(family, b(keyIsNonUint8Obj), b(serializedAsym), 0) !== 1) {
        return false;
      }
      const secret = typeof key === "string" ? Buffer.from(key, "utf8") : Buffer.from(key);
      const expected = createHmac(HMAC_HASH_BY_CODE[algCode], secret).update(signingInput).digest();
      return callTwoBytesEqualK3(tokenValidators, expected, signature) === 1;
    }
    if (family === 2 || family === 3) {
      const pub = typeof key === "string"
        ? createPublicKey(key)
        : key instanceof Uint8Array
          ? createPublicKey({ key: Buffer.from(key), format: "der", type: "spki" })
          : key;
      const asymTypeCode = typeof pub?.asymmetricKeyType === "string"
        ? callByteValidator(tokenValidators, "classifyAsymmetricKeyTypeCode", pub.asymmetricKeyType)
        : -1;
      if (bearerPolicy.bearerKeyTypeMatchK3(family, 0, 0, asymTypeCode) !== 1) {
        return false;
      }
      if (family === 2) {
        return cryptoVerify(RSA_HASH_BY_CODE[algCode], Buffer.from(signingInput, "utf8"), pub, signature);
      }
      return cryptoVerify(null, Buffer.from(signingInput, "utf8"), pub, signature);
    }
    return false;
  } catch {
    return false;
  }
}

export function bearerTokenVerdict(headers, opts) {
  const isArr = Array.isArray(opts?.algorithms);
  const algCount = isArr && isSafeI32(opts.algorithms.length) ? opts.algorithms.length : -1;
  if (bearerPolicy.bearerConfigGuardK3(b(isArr), algCount) !== 1) {
    return Verdict.DENY;
  }
  const raw = header(headers, opts.header ?? "authorization");
  if (typeof raw !== "string" || isNonBlankWasmK3(raw) !== 1) {
    return Verdict.UNKNOWN;
  }
  const value = raw.trim();
  const tokOffset = callByteValidator(tokenValidators, "bearerSchemeTokenOffset", value);
  if (tokOffset < 7) {
    return Verdict.UNKNOWN;
  }
  const token = Buffer.from(value, "utf8").subarray(tokOffset).toString("utf8").trim();
  if (callByteValidator(tokenValidators, "validateCompactJwsK3", token) !== 1) {
    return Verdict.DENY;
  }
  const dot1 = callByteValidator(tokenValidators, "compactJwsDotPos", token, 1);
  const dot2 = callByteValidator(tokenValidators, "compactJwsDotPos", token, 2);
  if (dot1 < 0 || dot2 < 0) {
    return Verdict.DENY;
  }
  const tokBytes = Buffer.from(token, "utf8");
  const h = tokBytes.subarray(0, dot1).toString("utf8");
  const p = tokBytes.subarray(dot1 + 1, dot2).toString("utf8");
  const s = tokBytes.subarray(dot2 + 1).toString("utf8");

  const head = parseJsonSegment(h);
  if (head === null) return Verdict.DENY;

  const alg = head.alg;
  if (typeof alg !== "string") return Verdict.DENY;
  const algCode = callByteValidator(tokenValidators, "classifyJwtAlgCode", alg);
  let isPinned = false;
  for (const allowed of opts.algorithms) {
    if (typeof allowed === "string" && callTwoStringEqualK3(tokenValidators, alg, allowed) === 1) {
      isPinned = true;
      break;
    }
  }
  if (bearerPolicy.bearerAlgAllowedK3(algCode, b(isPinned)) !== 1) {
    return Verdict.DENY;
  }

  const signature = b64urlToBuf(s);
  if (signature === null || signature.length === 0) return Verdict.DENY;
  if (!verifySignature(algCode, `${h}.${p}`, signature, opts.key)) {
    return Verdict.DENY;
  }

  const claims = parseJsonSegment(p);
  if (claims === null) return Verdict.DENY;

  let now;
  try {
    now = opts.now ? opts.now() : Date.now() / 1000;
  } catch {
    return Verdict.DENY;
  }
  const skew = opts.clockToleranceSec ?? 0;
  const clockV = bearerPolicy.bearerClockGuardK3(
    b(typeof now === "number" && Number.isFinite(now)),
    b(typeof now === "number" && now >= 0),
    b(typeof skew === "number" && Number.isFinite(skew)),
    b(typeof skew === "number" && skew >= 0),
  );
  if (clockV !== 1) return Verdict.DENY;

  const requireExp = opts.requireExp ?? true;
  const hasExp = Object.prototype.hasOwnProperty.call(claims, "exp");
  const exp = hasExp ? claims.exp : 0;
  const expFinite = hasExp && typeof exp === "number" && Number.isFinite(exp);
  const expUseI64 = expFinite && isExactMicrosI64(now) && isExactMicrosI64(exp) && isExactMicrosI64(skew);
  const expV = bearerPolicy.bearerExpVerdictK3(
    b(hasExp),
    b(requireExp),
    b(expFinite),
    b(expUseI64),
    expUseI64 ? toMicrosI64(now) : 0n,
    expUseI64 ? toMicrosI64(exp) : 0n,
    expUseI64 ? toMicrosI64(skew) : 0n,
    b(expFinite && now > exp + skew),
  );

  const hasNbf = Object.prototype.hasOwnProperty.call(claims, "nbf");
  const nbf = hasNbf ? claims.nbf : 0;
  const nbfFinite = hasNbf && typeof nbf === "number" && Number.isFinite(nbf);
  const nbfUseI64 = nbfFinite && isExactMicrosI64(now) && isExactMicrosI64(nbf) && isExactMicrosI64(skew);
  const nbfV = bearerPolicy.bearerNbfVerdictK3(
    b(hasNbf),
    b(nbfFinite),
    b(nbfUseI64),
    nbfUseI64 ? toMicrosI64(now) : 0n,
    nbfUseI64 ? toMicrosI64(nbf) : 0n,
    nbfUseI64 ? toMicrosI64(skew) : 0n,
    b(nbfFinite && now + skew < nbf),
  );

  const issRequired = opts.issuer !== undefined;
  const issMatched = issRequired && typeof claims.iss === "string" && typeof opts.issuer === "string"
    && callTwoStringEqualK3(tokenValidators, claims.iss, opts.issuer) === 1;
  const issV = bearerPolicy.bearerClaimMatchVerdictK3(b(issRequired), b(issMatched));

  const audRequired = opts.audience !== undefined;
  let audMatched = false;
  if (audRequired && typeof opts.audience === "string") {
    const aud = claims.aud;
    if (typeof aud === "string") {
      audMatched = callTwoStringEqualK3(tokenValidators, aud, opts.audience) === 1;
    } else if (Array.isArray(aud)) {
      for (const item of aud) {
        if (typeof item === "string" && callTwoStringEqualK3(tokenValidators, item, opts.audience) === 1) {
          audMatched = true;
          break;
        }
      }
    }
  }
  const audV = bearerPolicy.bearerClaimMatchVerdictK3(b(audRequired), b(audMatched));

  return bearerPolicy.bearerClaimsFoldK3(clockV, expV, nbfV, issV, audV) === 1
    ? Verdict.ALLOW
    : Verdict.DENY;
}

// ---- authorization.ts: scope authorization factor ----
export function scopeVerdict(required, granted) {
  const grantedList = Array.from(granted);
  let missing = 0;
  for (const need of required) {
    let found = false;
    for (const have of grantedList) {
      if (typeof need === "string" && typeof have === "string" && callTwoStringEqualK3(tokenValidators, need, have) === 1) {
        found = true;
        break;
      }
    }
    if (!found) missing += 1;
  }
  const reqCount = isSafeI32(required.length) ? required.length : -1;
  const missCount = isSafeI32(missing) ? missing : -1;
  return decodeVerdict(k3Policy.scopeVerdictCode(reqCount, missCount));
}

// ---- compose.ts: auth factor composition + preview ----
export function composeAuthVerdict(factors) {
  return allOf(factors);
}

export function previewAdmission(verdict, onDiagnostic) {
  return decideAtBoundary(verdict, onDiagnostic);
}

// ---- cert-gate.ts + channel.ts: TLSTP S1 certificate/channel governance gate ----
function pinMatchVerdict(pinned, presented) {
  const pinConfigured = !(pinned === undefined || pinned.length === 0);
  const presentedPresent = !(presented === undefined || presented.length === 0);
  let matched = false;
  if (pinConfigured && presentedPresent && typeof presented === "string") {
    for (const d of pinned) {
      if (typeof d === "string" && callTwoStringAsciiCaseEqK3(tokenValidators, d, presented) === 1) {
        matched = true;
        break;
      }
    }
  }
  return decodeVerdict(k3Policy.certPinMatchCode(b(pinConfigured), b(presentedPresent), b(matched)));
}

function chainValidVerdict(outcome) {
  const outcomeCode = typeof outcome === "string"
    ? callByteValidator(tokenValidators, "classifyCertChainOutcomeCode", outcome)
    : 0;
  return decodeVerdict(k3Policy.certChainCode(outcomeCode));
}

function notExpiredVerdict(notBefore, notAfter, now) {
  const allPresent = notBefore !== undefined && notAfter !== undefined && now !== undefined;
  const allFinite = allPresent
    && typeof notBefore === "number" && Number.isFinite(notBefore)
    && typeof notAfter === "number" && Number.isFinite(notAfter)
    && typeof now === "number" && Number.isFinite(now);
  const useI64 = allFinite && isSafeI64(now) && isSafeI64(notBefore) && isSafeI64(notAfter);
  const windowState = bearerPolicy.certValidityWindowState(
    b(allPresent),
    b(allFinite),
    b(useI64),
    useI64 ? toI64(now) : 0n,
    useI64 ? toI64(notBefore) : 0n,
    useI64 ? toI64(notAfter) : 0n,
    b(allFinite && (now < notBefore || now > notAfter)),
  );
  return decodeVerdict(k3Policy.certNotExpiredCode(windowState));
}

function revocationVerdict(outcome, producedAt, now, freshnessMs, check) {
  let resolved = outcome;
  let threw = false;
  if (check !== undefined) {
    try {
      resolved = check();
    } catch {
      threw = true;
    }
  }
  const outcomeCode = !threw && typeof resolved === "string"
    ? callByteValidator(tokenValidators, "classifyRevocationOutcomeCode", resolved)
    : 0;
  const hasFreshnessData = producedAt !== undefined && now !== undefined && freshnessMs !== undefined;
  const allFinite = hasFreshnessData
    && typeof producedAt === "number" && Number.isFinite(producedAt)
    && typeof now === "number" && Number.isFinite(now)
    && typeof freshnessMs === "number" && Number.isFinite(freshnessMs);
  const useI64 = allFinite && isSafeI64(now) && isSafeI64(producedAt) && isSafeI64(freshnessMs);
  const fallbackStale = allFinite && ((now - producedAt) < 0 || (now - producedAt) > freshnessMs);
  const revocationState = bearerPolicy.certRevocationFreshnessState(
    b(threw),
    outcomeCode,
    b(hasFreshnessData),
    b(allFinite),
    b(useI64),
    useI64 ? toI64(now) : 0n,
    useI64 ? toI64(producedAt) : 0n,
    useI64 ? toI64(freshnessMs) : 0n,
    b(fallbackStale),
  );
  return decodeVerdict(k3Policy.certRevocationCode(revocationState));
}

export function toSubVerdicts(input) {
  return {
    pinMatch: pinMatchVerdict(input.pinnedDigests, input.presentedDigest),
    chainValid: chainValidVerdict(input.chainOutcome),
    notExpired: notExpiredVerdict(input.notBefore, input.notAfter, input.now),
    revocationFresh: revocationVerdict(
      input.revocation,
      input.revocationProducedAt,
      input.now,
      input.revocationFreshnessMs,
      input.revocationCheck,
    ),
  };
}

export function certVerdict(subs) {
  return allOf([subs.pinMatch, subs.chainValid, subs.notExpired, subs.revocationFresh]);
}

export function withSideSignal(verdict, sideSignal) {
  return vAnd(verdict, sideSignal);
}

export function certGate(input, onDiagnostic) {
  const base = certVerdict(toSubVerdicts(input));
  const folded = (input.sideSignals ?? []).reduce((acc, r) => vAnd(acc, r), base);
  return decideAtBoundary(folded, onDiagnostic);
}

export function channelIdentityVerdict(input, onDiagnostic) {
  return certGate(input, onDiagnostic).verdict;
}
