// auth.mjs - Thin ESM host adapter for Galerina Auth (@galerina/auth, Product Packages Wave, Batch 1).
//
// The K3 verdict algebra, auth-factor decisions, and TLSTP S1 cert-gate decisions live in
// auth_k3_policy.fungi compiled to zero-import WASM under ../wasm/. Every Boolean branch
// condition observed by this adapter is decided by conditionVerdictK3 (+1 holds, -1 does
// not hold, 0 UNKNOWN -> branch not taken, fail closed). This adapter has 0 imports from
// packages-ts/. Crypto primitives (HMAC, asymmetric verify) stay on the node:crypto host
// boundary; only their outcomes feed the WASM decisions.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHmac, timingSafeEqual, createPublicKey, verify as cryptoVerify } from "node:crypto";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");

function loadWasm(name) {
  const bytes = fs.readFileSync(path.join(WASM_DIR, name + ".wasm"));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(name + ".wasm must have 0 imports");
  }
  return new WebAssembly.Instance(mod).exports;
}

const k3Policy = loadWasm("auth_k3_policy");

export const wasmModules = Object.freeze({
  k3Policy,
});

function k3if(condition) {
  return k3Policy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// ---- K3 verdict vocabulary ----
// The typed UNKNOWN sentinel mirrors tower-citizen's frozen K3_UNKNOWN structure
// ({ kind: "K3_UNKNOWN" }, non-numeric, identity-compared). It is canonical within this
// package and will unify onto packages/fungi/core/tower-citizen/ when tower-citizen migrates.
export const K3_UNKNOWN = Object.freeze({
  kind: "K3_UNKNOWN",
  toString() { return "K3_UNKNOWN"; },
});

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

// Same refusal type and message shape as tower-citizen's SecurityTrap.
class SecurityTrap extends Error {
  constructor(message) {
    super(`[SECURITY_TRAP]: ${message}`);
    this.name = "SecurityTrap";
  }
}

function refuseJunk(where, v) {
  throw new SecurityTrap(`${where}: ${describe(v)} is neither a trit nor the K3_UNKNOWN sentinel — fail-closed`);
}

export function vAnd(a, b) {
  const code = k3Policy.k3AndCode(encodeVerdict(a), encodeVerdict(b));
  if (code === 3) {
    if (encodeVerdict(a) === 3) refuseJunk("vAnd", a);
    refuseJunk("vAnd", b);
  }
  return decodeVerdict(code);
}

export function vOr(a, b) {
  const code = k3Policy.k3OrCode(encodeVerdict(a), encodeVerdict(b));
  if (code === 3) {
    if (encodeVerdict(a) === 3) refuseJunk("vOr", a);
    refuseJunk("vOr", b);
  }
  return decodeVerdict(code);
}

export function allOf(verdicts) {
  const empty = k3Policy.k3EmptyFoldCode(verdicts.length);
  if (empty === 2) return K3_UNKNOWN;
  if (empty !== 1) refuseJunk("allOf", verdicts.length);
  let acc = verdicts[0];
  for (let i = 1; i < verdicts.length; i += 1) acc = vAnd(acc, verdicts[i]);
  if (verdicts.length === 1 && encodeVerdict(acc) === 3) refuseJunk("vAnd", acc);
  return acc;
}

export function anyOf(verdicts) {
  const empty = k3Policy.k3EmptyFoldCode(verdicts.length);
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

/**
 * credential.ts — the required-auth POSTURE factor: "header presence is NOT
 * authentication."
 *
 * This encodes the tightened required-auth posture the App Kernel adopted (owner
 * decision 2026-06-23, see galerina-framework-app-kernel/src/kernel.ts auth step and
 * `AuthPolicy.allowHeaderPresenceFallback`). The kernel previously admitted a
 * `required`-auth route on mere Authorization-HEADER PRESENCE — which is not a real
 * verification of the token: any non-empty header passed. That is now fail-closed by
 * default; the weaker behaviour survives only as an explicit per-route opt-in.
 *
 * `headerPresenceVerdict` lifts that posture into a reusable FACTOR:
 *
 *   - DEFAULT (allowHeaderPresenceFallback !== true) — header presence is NOT
 *     authentication. The factor is ALWAYS UNKNOWN (typed K3_UNKNOWN, never `0`): it carries no
 *     positive proof and can never authorize on its own. Folded into a composed
 *     auth verdict it pulls the result to non-ALLOW, and the kernel collapses that
 *     to deny (audited FUNGI-GOV-3VL-001). This factor exists to make the posture
 *     explicit and to refuse presence-as-proof structurally, not by a flag check.
 *
 *   - LEGACY OPT-IN (allowHeaderPresenceFallback === true) — mirrors the kernel's
 *     escape hatch: a non-empty Authorization header maps to `+1` (ALLOW); a missing
 *     or empty header maps to UNKNOWN (deny). Use ONLY for a deployment whose real token
 *     validation genuinely lives upstream.
 *
 * Hardening note: this factor treats a present-but-EMPTY header value as NOT present
 * (→ UNKNOWN). The kernel's legacy opt-in branch was hardened to match (RD-0307/0309): it
 * now also denies an absent, empty, or whitespace-only `Authorization:` header, so the
 * two agree and neither admits presence-of-an-empty-value. A factor library must not
 * reproduce a latent weakness; this one keeps the strict definition of "present".
 *
 * This module performs no token parsing, signature checks, or secret handling — it
 * is a posture factor over header SHAPE only. Real credential verification belongs
 * to the channel/identity factor (channel.ts) or an upstream verifier; its OUTPUT
 * can be composed in as another K3 verdict.
 */
/** Case-insensitive lookup over a frozen header record. Mirrors the kernel's `header()`. */
function header(headers, name) {
    const target = name.toLowerCase();
    for (const k of Object.keys(headers)) {
        if (k3if(k.toLowerCase() === target))
            return headers[k];
    }
    return undefined;
}
/**
 * The required-auth posture factor as a K3 verdict.
 *
 * By default it is UNKNOWN (header presence is not authentication). With the
 * legacy opt-in it admits a non-empty header (`+1`) and denies otherwise (UNKNOWN).
 * Returns a VERDICT, never a decision — compose it and hand the result to the kernel.
 */
export function headerPresenceVerdict(headers, opts = {}) {
    const name = opts.header ?? "authorization";
    const raw = header(headers, name);
    const present = raw !== undefined && raw.trim().length > 0;
    return decodeVerdict(k3Policy.headerPresenceCode(opts.allowHeaderPresenceFallback === true ? 1 : 0, present ? 1 : 0));
}

/**
 * bearer.ts — JWT / bearer-token authentication FACTOR (a K3 verdict).
 *
 * This is the REAL token verification that credential.ts's `headerPresenceVerdict`
 * posture stands in for: it parses `Authorization: Bearer <jwt>`, verifies the
 * signature and the temporal/identity claims, and returns a Kleene-K3 `Verdict`
 * (+1 ALLOW / typed UNKNOWN, never 0 / −1 DENY). Like every galerina-auth factor it
 * computes a verdict; it does NOT decide admission — compose it (compose.ts) and the
 * App Kernel performs the authoritative fail-closed collapse.
 *
 * VERDICT SEMANTICS (deny-by-default):
 *   - No token presented (absent/empty `Authorization`, or not a `Bearer` scheme)
 *     → UNKNOWN (typed, never 0): no positive evidence, never authorizes on its own — the
 *     same polarity credential.ts uses for "presence is not proof".
 *   - A token that is present but fails ANY check (malformed, bad signature, expired,
 *     not-yet-valid, wrong/absent required claim, disallowed algorithm) → DENY (−1):
 *     a definite refusal, the K3 annihilator.
 *   - A token that passes EVERY check → ALLOW (+1).
 *
 * THE FOOTGUN DEFENCES (JWT verification is a minefield; each is explicit + tested):
 *   1. ALGORITHM IS PINNED BY THE CALLER, NEVER THE TOKEN. `algorithms` is required and
 *      non-empty; a token whose header `alg` is not in that exact set is DENIED. This is
 *      the single defence that closes BOTH `alg:"none"` (unsigned) AND the RS256↔HS256
 *      confusion attack (an attacker re-signing an RS256 token as HS256 using the public
 *      key as the HMAC secret) — the token never gets to choose how it is verified.
 *   2. `alg:"none"` is refused explicitly as well (belt-and-braces with the pin).
 *   3. KEY-TYPE MUST MATCH THE ALGORITHM FAMILY. An HS* alg requires a symmetric secret;
 *      an RS* / EdDSA alg requires an asymmetric public key of the matching type. A
 *      mismatch DENIES — so even a misconfigured caller cannot verify an RSA token with
 *      an HMAC over the public key, or vice-versa.
 *   4. `exp` IS REQUIRED BY DEFAULT. A token with no expiry is DENIED unless the caller
 *      explicitly opts out (`requireExp:false`) — an eternal token is a deny-by-default
 *      hazard.
 *   5. HMAC comparison is constant-time (`timingSafeEqual`, length-guarded); asymmetric
 *      verification delegates to node:crypto (no hand-rolled crypto).
 *   6. Unsupported-but-listed algorithms (ES*) fail CLOSED (DENY), never silently pass.
 *
 * No new dependency (node:crypto only), no monkeypatching — the clock is an injected
 * seam (`now`) so tests are hermetic without touching Date.
 */
const HMAC_HASH = { HS256: "sha256", HS384: "sha384", HS512: "sha512" };
const PEM_MARKER = /-----BEGIN [A-Z0-9 ]*(PUBLIC KEY|PRIVATE KEY|CERTIFICATE|RSA PUBLIC KEY)-----/;
function isSerializedAsymmetricKey(key) {
    const text = typeof key === "string" ? key : Buffer.from(key).toString("utf8");
    if (k3if(PEM_MARKER.test(text)))
        return true;
    const trimmed = text.trim();
    if (k3if(trimmed.startsWith("{"))) {
        try {
            const parsed = JSON.parse(trimmed);
            if (k3if(parsed !== null
                && typeof parsed === "object"
                && !Array.isArray(parsed)
                && typeof parsed.kty === "string"
                && parsed.kty !== "oct")) {
                const pub = createPublicKey({ key: parsed, format: "jwk" });
                return typeof pub.asymmetricKeyType === "string";
            }
        }
        catch {
            // not a usable public JWK
        }
    }
    const bytes = typeof key === "string" ? Buffer.from(key, "utf8") : Buffer.from(key);
    for (const type of ["spki", "pkcs1"]) {
        try {
            const pub = createPublicKey({ key: bytes, format: "der", type });
            if (k3if(typeof pub.asymmetricKeyType === "string"))
                return true;
        }
        catch {
            // try the next encoding
        }
    }
    try {
        const pub = typeof key === "string"
            ? createPublicKey(key)
            : createPublicKey({ key: bytes, format: "der", type: "spki" });
        return typeof pub.asymmetricKeyType === "string";
    }
    catch {
        return false;
    }
}
const RSA_HASH = { RS256: "sha256", RS384: "sha384", RS512: "sha512" };
/** Case-insensitive header lookup over a frozen record (mirrors credential.ts). */
/** Strict base64url → Buffer. Rejects a non-base64url alphabet (returns null → DENY). */
function b64urlToBuf(s) {
    if (k3if(!/^[A-Za-z0-9_-]*$/.test(s)))
        return null; // padded/standard base64 or junk → reject
    try {
        return Buffer.from(s, "base64url");
    }
    catch {
        return null;
    }
}
/** Parse a base64url JSON segment into a plain object, or null if malformed. */
function parseJsonSegment(seg) {
    const buf = b64urlToBuf(seg);
    if (k3if(buf === null))
        return null;
    let value;
    try {
        value = JSON.parse(buf.toString("utf8"));
    }
    catch {
        return null;
    }
    if (k3if(value === null || typeof value !== "object" || Array.isArray(value)))
        return null;
    return value;
}
/** Verify the signature over `signingInput` for a pinned `alg`. Any uncertainty → false. */
function verifySignature(alg, signingInput, signature, key) {
    try {
        // ── HMAC family: constant-time compare of the recomputed tag ──
        if (k3if(alg in HMAC_HASH)) {
            // Key-type defence (#3): an asymmetric KeyObject must NOT be used as an HMAC secret.
            if (k3if(typeof key === "object" && !(key instanceof Uint8Array)))
                return false;
            if (k3if(isSerializedAsymmetricKey(key)))
                return false;
            const secret = typeof key === "string" ? Buffer.from(key, "utf8") : Buffer.from(key);
            const expected = createHmac(HMAC_HASH[alg], secret).update(signingInput).digest();
            // timingSafeEqual throws on unequal lengths — a length mismatch is simply a non-match.
            return expected.length === signature.length && timingSafeEqual(expected, signature);
        }
        // ── RSA (RS*) and EdDSA: node:crypto asymmetric verify with a matching key type ──
        // An already-public KeyObject is used DIRECTLY — createPublicKey() rejects a public
        // KeyObject ("expected private"); it only parses/derives from a PEM string or DER bytes.
        const pub = typeof key === "string"
            ? createPublicKey(key)
            : key instanceof Uint8Array
                ? createPublicKey({ key: Buffer.from(key), format: "der", type: "spki" })
                : key;
        if (k3if(alg in RSA_HASH)) {
            if (k3if(pub.asymmetricKeyType !== "rsa" && pub.asymmetricKeyType !== "rsa-pss"))
                return false; // #3
            return cryptoVerify(RSA_HASH[alg], Buffer.from(signingInput, "utf8"), pub, signature);
        }
        if (k3if(alg === "EdDSA")) {
            if (k3if(pub.asymmetricKeyType !== "ed25519" && pub.asymmetricKeyType !== "ed448"))
                return false; // #3
            return cryptoVerify(null, Buffer.from(signingInput, "utf8"), pub, signature);
        }
        // ES* recognised but NOT implemented (JOSE raw R||S ⇄ DER conversion omitted on purpose)
        // — fail CLOSED (#6) rather than risk a subtle mis-verification.
        return false;
    }
    catch {
        return false; // any crypto/parse error → not verified → DENY at the caller
    }
}
/**
 * The bearer/JWT authentication factor as a K3 verdict.
 *
 * Deny-by-default and fail-closed: only a fully-valid token authorizes (ALLOW); a
 * present-but-invalid token DENIES; an absent token is UNKNOWN. Returns a
 * VERDICT — compose it and hand the result to the kernel.
 */
export function bearerTokenVerdict(headers, opts) {
    // Config guard: an empty/absent algorithm pin is a misconfiguration — fail closed.
    if (k3if(!Array.isArray(opts.algorithms) || opts.algorithms.length === 0))
        return Verdict.DENY;
    const raw = header(headers, opts.header ?? "authorization");
    const value = raw?.trim() ?? "";
    if (k3if(value.length === 0))
        return Verdict.UNKNOWN; // no token presented
    // Scheme: exactly `Bearer <token>` (case-insensitive scheme). Anything else = no bearer token.
    const m = /^Bearer[ \t]+(\S.*)$/i.exec(value);
    if (k3if(m === null))
        return Verdict.UNKNOWN;
    const token = (m[1] ?? "").trim();
    const parts = token.split(".");
    if (k3if(parts.length !== 3))
        return Verdict.DENY; // malformed compact JWS → definite refusal
    const [h, p, s] = parts;
    // noUncheckedIndexedAccess: length===3 doesn't narrow the tuple — guard fail-closed.
    if (k3if(h === undefined || p === undefined || s === undefined))
        return Verdict.DENY;
    const head = parseJsonSegment(h);
    if (k3if(head === null))
        return Verdict.DENY;
    // ── footgun #1 + #2: the token's alg must be one the CALLER pinned; "none" never passes ──
    const alg = head.alg;
    if (k3if(typeof alg !== "string" || alg === "none" || !opts.algorithms.includes(alg))) {
        return Verdict.DENY;
    }
    const signature = b64urlToBuf(s);
    if (k3if(signature === null || signature.length === 0))
        return Verdict.DENY;
    if (k3if(!verifySignature(alg, `${h}.${p}`, signature, opts.key)))
        return Verdict.DENY;
    // ── claims (only after the signature is proven) ──
    const claims = parseJsonSegment(p);
    if (k3if(claims === null))
        return Verdict.DENY;
    let now;
    try {
        now = opts.now ? opts.now() : Date.now() / 1000;
    }
    catch {
        return Verdict.DENY;
    }
    const skew = opts.clockToleranceSec ?? 0;
    if (k3if(!Number.isFinite(now) || now < 0 || !Number.isFinite(skew) || skew < 0))
        return Verdict.DENY;
    // exp — required by default (#4). A present exp must be a finite number and in the future.
    const requireExp = opts.requireExp ?? true;
    if (k3if(Object.prototype.hasOwnProperty.call(claims, "exp"))) {
        const exp = claims.exp;
        if (k3if(typeof exp !== "number" || !Number.isFinite(exp)))
            return Verdict.DENY;
        if (k3if(now > exp + skew))
            return Verdict.DENY; // expired
    }
    else if (k3if(requireExp)) {
        return Verdict.DENY; // no expiry and one is required
    }
    // nbf — if present, the token is not valid before it.
    if (k3if(Object.prototype.hasOwnProperty.call(claims, "nbf"))) {
        const nbf = claims.nbf;
        if (k3if(typeof nbf !== "number" || !Number.isFinite(nbf)))
            return Verdict.DENY;
        if (k3if(now + skew < nbf))
            return Verdict.DENY; // not yet valid
    }
    // iss — if the caller requires one, it must match exactly.
    if (k3if(opts.issuer !== undefined && claims.iss !== opts.issuer))
        return Verdict.DENY;
    // aud — if the caller requires one, the token's aud (string or array) must include it.
    if (k3if(opts.audience !== undefined)) {
        const aud = claims.aud;
        const ok = typeof aud === "string"
            ? aud === opts.audience
            : Array.isArray(aud) && aud.includes(opts.audience);
        if (k3if(!ok))
            return Verdict.DENY;
    }
    return Verdict.ALLOW;
}

/**
 * authorization.ts — the scope AUTHORIZATION factor (request-time RBAC).
 *
 * The App Kernel's `AuthPolicy` already declares `scopes: readonly string[]` — the
 * authorization surface a route expects — but the kernel does not itself check
 * granted-vs-required scopes today. This factor is the standalone home for that
 * check, the way Spring-security separates authentication from `@PreAuthorize`
 * authorization. It is ADDITIVE: it does not move any existing kernel behaviour.
 *
 * `scopeVerdict(required, granted)` is a pure K3 factor:
 *   - every required scope is present in `granted` → `+1` ALLOW
 *   - some required scope is absent                → `−1` DENY (a missing required
 *                                                     scope is a definite refusal)
 *   - `required` is empty                          → UNKNOWN (typed, never `0`)
 *
 * Why empty-required is UNKNOWN (deny-by-default): an empty conjunction would
 * be a vacuous ALLOW, which is the one thing a fail-closed gate must not emit. This
 * mirrors `allOf([])` in the K3 algebra. If a route genuinely has NO scope
 * requirement, omit this factor from the composition rather than passing `[]`.
 *
 * Scopes are matched EXACTLY (case-sensitive, no wildcard/prefix expansion) — no
 * implicit broadening of authority. `granted` is assumed to come from an identity
 * the channel/identity factor (channel.ts) has already established trust in;
 * authorization presupposes authentication.
 *
 * Returns a VERDICT, never a decision — compose it with the other factors and hand
 * the result to the kernel.
 */
/**
 * Conjunctive scope check as a K3 verdict: ALLOW iff every `required` scope is in
 * `granted`; DENY on any missing required scope; UNKNOWN for an empty
 * requirement (deny-by-default — see module note).
 */
export function scopeVerdict(required, granted) {
    const have = new Set(granted);
    let missing = 0;
    for (const need of required) {
        if (k3if(!have.has(need)))
            missing += 1;
    }
    return decodeVerdict(k3Policy.scopeVerdictCode(required.length, missing));
}

/**
 * compose.ts — fold auth FACTORS into the one verdict the App Kernel folds.
 *
 * The factors in this package (channel/identity, the required-auth posture, scope
 * authorization, and any upstream-verifier output) are each a K3 `Verdict`.
 * `composeAuthVerdict` reduces a set of them CONJUNCTIVELY with the shipped K3
 * `allOf` (= `vAnd`-reduce = `min` over the trit):
 *
 *   ALLOW  iff EVERY factor is ALLOW
 *   UNKNOWN if ANY factor is UNKNOWN (infectious, as the pinned K3 `vAnd`: DENY ∧ UNKNOWN is
 *           UNKNOWN, which the kernel still refuses)
 *   DENY   else if ANY factor is DENY
 *   else   NEUTRAL (`0`, a computed trit; refused)
 *
 * Deny-by-default: an EMPTY factor set is UNKNOWN (the typed K3_UNKNOWN, never `0`), never the vacuous
 * ALLOW a bare ∧-identity would give. Include exactly the factors that constitute
 * the route's auth requirement; a factor that is merely UNKNOWN (e.g. the
 * tightened header-presence posture) pulls the composite to non-ALLOW by design.
 *
 * THE BOUNDARY. `composeAuthVerdict` returns a VERDICT, not a decision. That is the
 * whole contract of this package: galerina-auth supplies the authentication FACTORS;
 * the App Kernel's fixed, non-bypassable admission gate makes the call. Hand the
 * composed verdict to the kernel as `GalerinaKernelRequest.channelVerdict` and let the
 * kernel collapse it fail-closed (`decideAtBoundary`: only `+1` admits). We do not
 * move that decision out of the kernel.
 */
/**
 * Conjunctive fold of auth factors into the single K3 verdict to hand the kernel as
 * `channelVerdict`. Empty → UNKNOWN (deny-by-default). Returns a verdict, not
 * a decision.
 */
export function composeAuthVerdict(factors) {
    return allOf(factors);
}
/**
 * PREVIEW ONLY — interpret what the kernel WILL decide for a composed verdict.
 *
 * This is a diagnostic/logging convenience for the transport side; it does NOT make
 * the authoritative admission decision. The App Kernel performs the binding collapse
 * at its own gate. `onDiagnostic` receives FUNGI-GOV-3VL-001 when an UNKNOWN
 * verdict is collapsed to deny, so a preview can surface exactly why a request would
 * be refused.
 */
export function previewAdmission(verdict, onDiagnostic) {
    return decideAtBoundary(verdict, onDiagnostic);
}

/**
 * cert-gate.ts — TLSTP S1: the K3 cert/channel-validation governance gate.
 *
 * A PURE governance pass. It takes the *outputs* of crypto/TLS validation (already
 * performed by a TLS/PKI library) as four sub-verdicts, folds them with the shipped
 * Kleene-K3 reduce (`allOf` = `vAnd`-reduce = numeric `min` over the trit), and
 * collapses to a single fail-closed `BoundaryDecision` via `decideAtBoundary`.
 *
 * It performs **no** ASN.1 parsing, path-building, signature math, or OCSP/CRL
 * parsing itself — that is the TLS library's job. This module only folds trits.
 *
 * Headline property (the reason S1 exists): a revocation-UNKNOWN sub-verdict (`0`)
 * collapses the whole channel to DENY. That closes the soft-fail hole the public
 * web tolerates (responder-down ⇒ allow). Unknown→DENY is forced by the algebra
 * (`vAnd(0, +1) = 0`; `+1` is the conjunctive identity and contributes nothing
 * toward overriding a `0`), NOT by a configurable flag.
 *
 * Fail-closed seam: in `toSubVerdicts`, the default for every missing / errored /
 * un-provable factor is `0` (INDETERMINATE), never `+1`. Mapping a timed-out or
 * errored factor to ALLOW is exactly the web's soft-fail mistake — it is encoded
 * once here and tested for each of the four factors.
 *
 * Binding posture: crypto / KDF / cipher / signature / key bytes stay Binary
 * (digital). Any photonic / analog signal is a degrade-only extra `vAnd` operand
 * (`withSideSignal`): by No-Coercion (`min(t*, r) ≤ t*`) it can only LOWER the
 * verdict, never lift a `0 → +1`, so it may contribute without ever becoming a key.
 *
 * Build guide: ../ZTF-Knowledge-Bases/galerina-tlstp-s1-cert-gate.md
 */
// Re-export the trit + boundary types so consumers of the cert-gate can interpret
// a verdict / decision without reaching across into @galerina/tower-citizen.
// ── Per-factor mappers — each fail-closed (anything not provably positive ⇒ 0/−1) ─
/**
 * pinMatch:
 *  - pinned digest present AND matches → +1
 *  - pinned digest present AND mismatches → −1 (hard DENY / annihilator — the MITM-with-valid-cert case)
 *  - no pin configured, or nothing presented to compare → 0
 *
 * NOTE the gotcha: pin *mismatch* is −1; pin *absent* is 0. They are different —
 * conflating them either bricks un-pinned hosts (−1) or weakens pinned ones (+1).
 */
function pinMatchVerdict(pinned, presented) {
    const pinConfigured = !(pinned === undefined || pinned.length === 0);
    const presentedPresent = !(presented === undefined || presented.length === 0);
    const matched = pinConfigured && presentedPresent && pinned.some((d) => d.toLowerCase() === presented.toLowerCase());
    return decodeVerdict(k3Policy.certPinMatchCode(pinConfigured ? 1 : 0, presentedPresent ? 1 : 0, matched ? 1 : 0));
}
/** chainValid: library "valid" → +1, "invalid" → −1, "incomplete"/absent → 0. */
function chainValidVerdict(outcome) {
    let outcomeCode = 0;
    if (k3if(outcome === "valid")) outcomeCode = 1;
    if (k3if(outcome === "invalid")) outcomeCode = -1;
    return decodeVerdict(k3Policy.certChainCode(outcomeCode));
}
/** notExpired: inside the window → +1, outside → −1, no window / no clock / non-finite → 0. */
function notExpiredVerdict(notBefore, notAfter, now) {
    let windowState = 0;
    if (k3if(!(notBefore === undefined || notAfter === undefined || now === undefined))) {
        if (k3if(Number.isFinite(notBefore) && Number.isFinite(notAfter) && Number.isFinite(now))) {
            windowState = 1;
            if (k3if(now < notBefore || now > notAfter))
                windowState = -1;
        }
    }
    return decodeVerdict(k3Policy.certNotExpiredCode(windowState));
}
/**
 * revocationFresh — the headline factor:
 *  - "good" AND within the freshness window → +1
 *  - "revoked" → −1
 *  - "unknown" / unreachable / STALE / no freshness data / check THROWS → 0
 *
 * A *stale* "good" (older than the freshness window, or future-dated, or with no
 * window/clock supplied) is treated identically to "no response": 0. Freshness is
 * a required part of +1 — a replayed old "good" must not authorize.
 */
function revocationVerdict(outcome, producedAt, now, freshnessMs, check) {
    let resolved = outcome;
    let threw = false;
    if (k3if(check !== undefined)) {
        try {
            resolved = check();
        }
        catch {
            threw = true; // throwing check => unknown
        }
    }
    let revocationState = 0;
    if (k3if(!threw)) {
        if (k3if(resolved === "revoked")) {
            revocationState = -1;
        }
        else if (k3if(resolved === "good")) {
            if (k3if(!(producedAt === undefined || now === undefined || freshnessMs === undefined)) &&
                k3if(Number.isFinite(producedAt) && Number.isFinite(now) && Number.isFinite(freshnessMs))) {
                const age = now - producedAt;
                if (k3if(!(age < 0 || age > freshnessMs)))
                    revocationState = 1;
            }
        }
    }
    return decodeVerdict(k3Policy.certRevocationCode(revocationState));
}
// ── Public API ────────────────────────────────────────────────────────────────
/**
 * Map raw library outputs to the four K3 sub-verdicts. Every missing / errored /
 * un-provable factor defaults to `0` — this is the fail-closed seam.
 */
export function toSubVerdicts(input) {
    return {
        pinMatch: pinMatchVerdict(input.pinnedDigests, input.presentedDigest),
        chainValid: chainValidVerdict(input.chainOutcome),
        notExpired: notExpiredVerdict(input.notBefore, input.notAfter, input.now),
        revocationFresh: revocationVerdict(input.revocation, input.revocationProducedAt, input.now, input.revocationFreshnessMs, input.revocationCheck),
    };
}
/**
 * Fold the four sub-verdicts into one cert verdict with the shipped K3 reduce.
 *
 *   cert_verdict = allOf([pinMatch, chainValid, notExpired, revocationFresh])
 *                = min{ pinMatch, chainValid, notExpired, revocationFresh }
 *
 * `+1` ⟺ all four are `+1`; `−1` ⟺ any is `−1`; otherwise `0`. (Fold order is
 * irrelevant — `vAnd` is commutative & associative.) We reuse `allOf` verbatim so
 * the K3-conformance oracle keeps covering this gate; we never hand-roll `min`.
 */
export function certVerdict(subs) {
    return allOf([subs.pinMatch, subs.chainValid, subs.notExpired, subs.revocationFresh]);
}
/**
 * Fold a degrade-only side-signal into a verdict. By No-Coercion (`vAnd = min`) it
 * can only lower the verdict (`+1→0`, `+1→−1`, `0→−1`) — it can NEVER lift a
 * `0 → +1` or `−1 → +1`. This is why a photonic/analog measurement may contribute
 * to the channel verdict without ever becoming a key or coercing an ALLOW.
 */
export function withSideSignal(verdict, sideSignal) {
    return vAnd(verdict, sideSignal);
}
/**
 * The end-to-end gate: map → fold → fold any degrade-only side-signals → collapse
 * at the trust boundary. The channel opens IFF `decision.authorized === true`
 * IFF the composed verdict is exactly `+1` IFF all four sub-verdicts are `+1`
 * (and every side-signal is `+1`).
 *
 * `onDiagnostic` receives FUNGI-GOV-3VL-001 whenever an INDETERMINATE (`0`) verdict
 * is collapsed to deny — it is structurally impossible to drop that silently
 * (the diagnostic is also returned in `decision.diagnostic`).
 */
export function certGate(input, onDiagnostic) {
    const base = certVerdict(toSubVerdicts(input));
    const folded = (input.sideSignals ?? []).reduce((acc, r) => vAnd(acc, r), base);
    return decideAtBoundary(folded, onDiagnostic);
}

/**
 * channel.ts — the TLSTP S1 channel/identity FACTOR.
 *
 * This is the auth factor that establishes WHO is on the other end of the
 * transport: the certificate/channel-validation verdict. It is the recently-shipped
 * cert-gate (@galerina/core-network, ../ZTF-Knowledge-Bases/galerina-tlstp-s1-cert-gate.md)
 * surfaced as a first-class authentication factor. We DELEGATE to that gate verbatim
 * — there is exactly one cert-gate implementation, and this module does not re-derive
 * a byte of it.
 *
 * What the gate does (recap): it takes the *outputs* of crypto/TLS validation (chain
 * path-validation, pin match, validity window, OCSP/CRL revocation freshness) as four
 * K3 sub-verdicts, folds them with the K3 conjunction (`min` over the trit), and
 * degrades-only with any side-signal. Its headline property: a revocation-UNKNOWN
 * factor collapses the channel to a non-ALLOW verdict (closing the public web's
 * soft-fail hole). Every missing / errored / un-provable factor defaults to UNKNOWN
 * (the typed K3_UNKNOWN, never `0`), never `+1` — that is the fail-closed seam.
 *
 * Binding posture: crypto / KDF / cipher / signature / key bytes stay Binary
 * (digital). The gate is a PURE governance fold over a TLS library's outputs; it
 * performs no ASN.1 parsing, path-building, or signature math itself. galerina-auth
 * adds no crypto of its own.
 *
 * IMPORTANT — factor, not decision. `channelIdentityVerdict` returns the folded K3
 * `Verdict`. That value is exactly what you hand the App Kernel as
 * `GalerinaKernelRequest.channelVerdict`; the KERNEL then collapses it fail-closed at
 * its admission gate (only an explicit `+1` admits). We stop at the verdict.
 */
// Re-export the cert-gate's raw-input/sub-verdict surface so callers can assemble a
// channel factor (and inspect the four sub-verdicts) without importing core-network
// directly. The K3 `Verdict` type itself is re-exported once, from verdict.ts.
/**
 * The channel/identity authentication factor as a single K3 verdict.
 *
 * Equivalent to `certGate(input).verdict`: it maps the TLS library's outputs to the
 * four sub-verdicts, folds them (conjunction = `min`), folds any degrade-only
 * side-signals, and returns the resulting trit — WITHOUT collapsing it to a decision.
 *
 * Hand the result to the App Kernel as `GalerinaKernelRequest.channelVerdict`. The
 * kernel's fixed auth gate collapses it fail-closed: only `+1` (every cert factor
 * proven) admits; UNKNOWN (e.g. revocation unknown), a computed `0` and `−1` (e.g. revoked, expired,
 * pin mismatch) refuse.
 *
 * `onDiagnostic` (optional) receives FUNGI-GOV-3VL-001 if an UNKNOWN verdict is
 * surfaced through the gate's own boundary preview — it is never dropped silently.
 */
export function channelIdentityVerdict(input, onDiagnostic) {
    return certGate(input, onDiagnostic).verdict;
}
