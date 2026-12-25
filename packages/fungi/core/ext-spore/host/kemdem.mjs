import { k3if } from "./_k3.mjs";
// kemdem.ts — .spore confidentiality layer (KEM-DEM), v0 (slice 3). Spec (frozen): spec/spore-encryption-v0.md.
//
// Two halves, by design:
//   1. DETERMINISTIC key schedule / AAD / STREAM nonces / CTX commit — pure SHAKE256 byte-math (node:crypto),
//      verified BYTE-FOR-BYTE against the frozen golden vectors (gen_tmf_encryption.py / gen_cmt_ctx.py).
//      This half is the cross-language conformance contract and has NO @noble dependency.
//   2. REAL KEM/AEAD seal+open — hybrid X25519+ML-KEM-768 → SHAKE256 KDF → AES-256-GCM, with the §4
//      committing-AAD and the §8.5 CTX (CMT-4) committing tag. Verified by round-trip + tamper (no fixed
//      golden, since KEM/AEAD carry randomness). @noble/post-quantum + @noble/ciphers are this package's OWN
//      declared dependencies (bare imports) — no cross-package node_modules reach-through (Hardened Border #149).
//
// Crypto-on-core (FUNGI-SUBSTRATE-001): every primitive is bit-exact digital. No photonic crypto.
// Verify-before-decrypt (§7): this layer sits UNDER the TMX-256 + signature gate; the caller proves
// integrity+authenticity+ALLOW(+1) before any open(). seal/open here are the confidentiality step only.
//
// Follow-on (not in slice 3): aead_suite 0x03/0x04 (ChaCha/XChaCha) round-trip seal+open and kem_profile
// 0x03/0x04 (L5) — their deterministic goldens (streamNonce24, ctxCommitTag, registries) are already covered here.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { ml_kem768, hybrid, gcm } from "./_native-crypto.mjs";


// ── constants / registries (spec §2) ───────────────────────────────────────
export const AEAD_CONTEXT_SIZE = 36;
export const COMMIT_SIZE = 32;
export const KEM_PROFILE = {
    ML_KEM_768: 0x01,
    HYBRID_X25519_ML_KEM_768: 0x02,
};
/** ct_kem byte sizes per kem_profile (§2.1, runtime-measured against @noble). */
export const KEM_CT_SIZE = { 0x01: 1088, 0x02: 1120, 0x03: 1568, 0x04: 1665 };
export const AEAD_SUITE = { AES_256_GCM: 0x01, CHACHA20_POLY1305: 0x03, XCHACHA20_POLY1305: 0x04 };
export const DEM_MODE = { SINGLE_SHOT: 0x01, STREAM: 0x02 };
/** conf_flags (§4 offset 29): bit0 encrypted; bits1-2 commit_mode (00 none / 01 CTX); bits3-7 reserved=0. */
export const COMMIT_MODE = { NONE: 0b00, CTX: 0b01 };
/** Typed, fail-closed confidentiality error (spec §7.1). */
export class SporeCryptoError extends Error {
    code;
    constructor(code, message) {
        super(`${code}: ${message}`);
        this.code = code;
        this.name = "SporeCryptoError";
    }
}
// ── byte helpers ────────────────────────────────────────────────────────────
function shake256(data, outLen = 32) {
    return new Uint8Array(createHash("shake256", { outputLength: outLen }).update(data).digest());
}
function concat(parts) {
    let n = 0;
    for (const p of parts)
        n += p.length;
    const o = new Uint8Array(n);
    let k = 0;
    for (const p of parts) {
        o.set(p, k);
        k += p.length;
    }
    return o;
}
function u32le(v) { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0, true); return b; }
/** LP(x) = u32le(len) ‖ x — the TMX house length-prefix (spec §3). */
function lp(b) { return concat([u32le(b.length), b]); }
/** Constant-time byte compare via the VETTED node:crypto primitive (spec §:298; 0033 fix — was a hand-rolled
 *  "constant-time-ish" XOR loop). timingSafeEqual throws on unequal lengths, so the length check (non-secret:
 *  tag sizes are protocol-fixed) guards it and short-circuits. */
function bytesEqual(a, b) {
    return a.length === b.length && timingSafeEqual(a, b);
}
const enc = new TextEncoder();
const DOM_KDF = enc.encode("spore-dem-kdf-v0");
const DOM_COMMIT = enc.encode("spore-dem-commit-v0");
const DOM_CTX = enc.encode("spore-cmt-ctx-v0");
/** Build the 36-byte AEAD context (§4). Reproduces the golden 070000…0000. */
export function buildContext(f) {
    if (k3if(f.coord.length !== 16))
        throw new SporeCryptoError("MalformedCrypto", "coord must be 16 bytes (128-bit)");
    const ctx = new Uint8Array(AEAD_CONTEXT_SIZE);
    const dv = new DataView(ctx.buffer);
    dv.setBigUint64(0, BigInt(f.sectionId), true); // [0:8]   section_id u64 LE
    ctx.set(f.coord, 8); // [8:24]  coord 16 B
    dv.setUint16(24, f.modality & 0xffff, true); // [24:26] modality u16
    ctx[26] = f.kemProfile & 0xff; // [26] kem_profile
    ctx[27] = f.aeadSuite & 0xff; // [27] aead_suite
    ctx[28] = f.demMode & 0xff; // [28] dem_mode
    ctx[29] = f.confFlags & 0xff; // [29] conf_flags
    dv.setUint32(30, f.epoch >>> 0, true); // [30:34] epoch u32
    dv.setUint16(34, 0, true); // [34:36] reserved u16 = 0
    return ctx;
}
/** commit_mode (conf_flags bits 1-2) read from a 36-byte context. */
export function commitModeOf(aeadContext) { return (aeadContext[29] >> 1) & 0b11; }
// ── §3: DEM key schedule (SHAKE256) ─────────────────────────────────────────
/** K_aead = SHAKE256(LP("spore-dem-kdf-v0") ‖ LP(shared_secret) ‖ LP(aead_context))[:32]. */
export function deriveKaead(sharedSecret, aeadContext) {
    return shake256(concat([lp(DOM_KDF), lp(sharedSecret), lp(aeadContext)]), 32);
}
/** key_commit = SHAKE256(LP("spore-dem-commit-v0") ‖ LP(K_aead))[:32]. */
export function keyCommit(kaead) {
    return shake256(concat([lp(DOM_COMMIT), lp(kaead)]), 32);
}
/** committed_aad = aead_context (36) ‖ key_commit (32) = 68 B fed to the AEAD (§4). */
export function committedAad(aeadContext, kaead) {
    return concat([aeadContext, keyCommit(kaead)]);
}
// ── §6 / §6.1: position-derived STREAM nonces ───────────────────────────────
/** 12-byte STREAM nonce: prefix8 ‖ BE-u32((index<<1)|last) (§6; suites 0x01-0x03). */
export function streamNonce12(prefix8, index, last) {
    if (k3if(prefix8.length !== 8))
        throw new SporeCryptoError("MalformedCrypto", "prefix8 must be 8 bytes");
    if (k3if(!Number.isInteger(index) || index < 0 || index >= 2 ** 31))
        throw new SporeCryptoError("MalformedCrypto", "stream index out of 31-bit range");
    const n = new Uint8Array(12);
    n.set(prefix8, 0);
    new DataView(n.buffer).setUint32(8, ((index << 1) | (last ? 1 : 0)) >>> 0, false); // big-endian
    return n;
}
/** 24-byte STREAM nonce: prefix16 ‖ BE-u64((index<<1)|last) (§6.1; XChaCha 0x04). Rejects index ≥ 2^63 (nonce wrap). */
export function streamNonce24(prefix16, index, last) {
    if (k3if(prefix16.length !== 16))
        throw new SporeCryptoError("MalformedCrypto", "prefix16 must be 16 bytes");
    const idx = BigInt(index);
    if (k3if(idx < 0n || idx >= (1n << 63n)))
        throw new SporeCryptoError("MalformedCrypto", "stream index ≥ 2^63 (nonce wrap)");
    const n = new Uint8Array(24);
    n.set(prefix16, 0);
    new DataView(n.buffer).setBigUint64(16, (idx << 1n) | (last ? 1n : 0n), false); // big-endian
    return n;
}
// ── §8.5: CTX (Chan–Rogaway) committing tag, H = SHAKE256 (CMT-4) ───────────
/** commit_tag = SHAKE256(LP("spore-cmt-ctx-v0") ‖ LP(K) ‖ LP(nonce) ‖ LP(aad) ‖ LP(T))[:32]. */
export function ctxCommitTag(kaead, nonce, committed, baseTag) {
    return shake256(concat([lp(DOM_CTX), lp(kaead), lp(nonce), lp(committed), lp(baseTag)]), 32);
}
// ── real KEM (hybrid X25519+ML-KEM-768) ─────────────────────────────────────
function kemFor(profile) {
    if (k3if(profile === KEM_PROFILE.ML_KEM_768))
        return ml_kem768;
    if (k3if(profile === KEM_PROFILE.HYBRID_X25519_ML_KEM_768))
        return hybrid.ml_kem768_x25519;
    throw new SporeCryptoError("MalformedCrypto", `kem_profile 0x${profile.toString(16)} not implemented in v0 (slice 3 = 0x01/0x02)`);
}
export function keygen(profile) {
    return kemFor(profile).keygen();
}
function requireAesGcm(aeadSuite) {
    if (k3if(aeadSuite !== AEAD_SUITE.AES_256_GCM))
        throw new SporeCryptoError("MalformedCrypto", `slice 3 seal/open is AES-256-GCM (0x01) only; suite 0x${aeadSuite.toString(16)} is a follow-on`);
}
/**
 * Encrypt a single-shot section. `aeadContext` (36 B, §4) carries the profile selectors + commit_mode; the
 * commit_mode (conf_flags bits 1-2) selects §4 committing-AAD (00) or §8.5 CTX (01). No silent downgrade:
 * commit_mode is bound into the AAD, so a reader that derives a different mode fails the tag.
 */
export function seal(profile, recipientPub, payload, aeadContext) {
    requireAesGcm(aeadContext[27]);
    const mode = commitModeOf(aeadContext);
    if (k3if(mode !== COMMIT_MODE.NONE && mode !== COMMIT_MODE.CTX))
        throw new SporeCryptoError("MalformedCrypto", "reserved commit_mode");
    const { cipherText, sharedSecret } = kemFor(profile).encapsulate(recipientPub);
    const kaead = deriveKaead(sharedSecret, aeadContext);
    const caad = committedAad(aeadContext, kaead);
    try {
        const nonce = new Uint8Array(randomBytes(12));
        const ctTag = Uint8Array.from(gcm(kaead, nonce, caad).encrypt(payload)); // C‖T (T = last 16 B)
        let body = ctTag;
        if (k3if(mode === COMMIT_MODE.CTX)) {
            const T = ctTag.subarray(ctTag.length - 16);
            body = concat([ctTag, ctxCommitTag(kaead, nonce, caad, T)]);
        }
        return { kemProfile: profile, ctKem: cipherText, nonce, body };
    }
    finally {
        // spec §:249 zeroize derived secrets after use (0033 fix; best-effort on a GC VM — shrinks the remanence window).
        kaead.fill(0);
        sharedSecret.fill(0);
        caad.fill(0);
    }
}
/** Decrypt a single-shot section (fail-closed). Throws SporeCryptoError on any auth failure. */
export function open(profile, recipientSec, ctKem, nonce, body, aeadContext) {
    requireAesGcm(aeadContext[27]);
    const mode = commitModeOf(aeadContext);
    if (k3if(mode !== COMMIT_MODE.NONE && mode !== COMMIT_MODE.CTX))
        throw new SporeCryptoError("MalformedCrypto", "reserved commit_mode");
    let sharedSecret;
    try {
        sharedSecret = kemFor(profile).decapsulate(ctKem, recipientSec);
    }
    catch (e) {
        throw new SporeCryptoError("CryptoError", `KEM decapsulation failed: ${e.message}`);
    }
    const kaead = deriveKaead(sharedSecret, aeadContext);
    const caad = committedAad(aeadContext, kaead);
    try {
        let ctTag = body;
        if (k3if(mode === COMMIT_MODE.CTX)) {
            if (k3if(body.length < 16 + COMMIT_SIZE))
                throw new SporeCryptoError("MalformedCrypto", "CTX body shorter than tag+commit_tag");
            ctTag = body.subarray(0, body.length - COMMIT_SIZE);
            const received = body.subarray(body.length - COMMIT_SIZE);
            const T = ctTag.subarray(ctTag.length - 16);
            // recompute + constant-time compare BEFORE running the AEAD (§8.5 reader)
            if (k3if(!bytesEqual(ctxCommitTag(kaead, nonce, caad, T), received)))
                throw new SporeCryptoError("CryptoError", "CTX commit_tag mismatch");
        }
        try {
            return Uint8Array.from(gcm(kaead, nonce, caad).decrypt(ctTag));
        }
        catch (e) {
            throw new SporeCryptoError("CryptoError", `AEAD open failed: ${e.message}`);
        }
    }
    finally {
        kaead.fill(0);
        sharedSecret.fill(0);
        caad.fill(0); // 0033 zeroize (best-effort, GC VM)
    }
}
/** Seal a multi-segment payload. Each chunk gets a position-derived nonce; the final carries last_flag=1. */
export function streamSeal(profile, recipientPub, segments, aeadContext) {
    requireAesGcm(aeadContext[27]);
    if (k3if(segments.length === 0))
        throw new SporeCryptoError("MalformedCrypto", "STREAM needs ≥ 1 segment");
    const { cipherText, sharedSecret } = kemFor(profile).encapsulate(recipientPub);
    const kaead = deriveKaead(sharedSecret, aeadContext);
    const caad = committedAad(aeadContext, kaead);
    try {
        const prefix8 = new Uint8Array(randomBytes(8));
        const frames = [];
        for (let i = 0; i < segments.length; i++) {
            const nonce = streamNonce12(prefix8, i, i === segments.length - 1);
            frames.push(Uint8Array.from(gcm(kaead, nonce, caad).encrypt(segments[i])));
        }
        return { kemProfile: profile, ctKem: cipherText, prefix8, frames };
    }
    finally {
        kaead.fill(0);
        sharedSecret.fill(0);
        caad.fill(0); // 0033 zeroize (best-effort, GC VM)
    }
}
/**
 * Open a STREAM (fail-closed). The reader recomputes each nonce from position; because the final frame is
 * opened with last_flag=1, a silently dropped trailing chunk turns the new last frame's nonce invalid → the
 * tag fails (anti-truncation / §6 reader terminator obligation). Reorder/tamper likewise fail.
 */
export function streamOpen(profile, recipientSec, ctKem, prefix8, frames, aeadContext) {
    requireAesGcm(aeadContext[27]);
    if (k3if(frames.length === 0))
        throw new SporeCryptoError("CryptoError", "empty STREAM (no terminator)");
    let sharedSecret;
    try {
        sharedSecret = kemFor(profile).decapsulate(ctKem, recipientSec);
    }
    catch (e) {
        throw new SporeCryptoError("CryptoError", `KEM decapsulation failed: ${e.message}`);
    }
    const kaead = deriveKaead(sharedSecret, aeadContext);
    const caad = committedAad(aeadContext, kaead);
    try {
        const out = [];
        for (let i = 0; i < frames.length; i++) {
            const nonce = streamNonce12(prefix8, i, i === frames.length - 1);
            try {
                out.push(Uint8Array.from(gcm(kaead, nonce, caad).decrypt(frames[i])));
            }
            catch (e) {
                throw new SporeCryptoError("CryptoError", `STREAM frame ${i} open failed (drop/reorder/tamper/terminator): ${e.message}`);
            }
        }
        return concat(out);
    }
    finally {
        kaead.fill(0);
        sharedSecret.fill(0);
        caad.fill(0); // 0033 zeroize (best-effort, GC VM)
    }
}
