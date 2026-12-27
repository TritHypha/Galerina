// Phase 3 Memory (Slices 99-100): Backend-Independent Secure Memory Handle Host Adapter.
// Zero JS regexes. Zero Set/Map. Zero legacy-TS imports. Zero cached authorization.
// Single memory owner: Rust galerina-memory-owner.exe is the sole default live memory owner.
// WASM hybrid (backend="wasm-hybrid") and SLIDE/VOK (backend="slide-vok-bridge") both route
// through that single Rust owner using independently verified Ed25519 grants + live signed
// revocation lists, and explicitly erase any remaining allocations on session close.

import { createHash, createPublicKey, verify as cryptoVerify } from "node:crypto";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const SMH_SCHEMA_VERSION = "galerina.secure-memory-handle.v1";
export const SMH_GRANT_SCHEMA = "galerina.secure-memory-grant.v1";
export const SMH_REVOCATION_SCHEMA = "galerina.secure-memory-revocation.v1";

export const SMH_PERM = Object.freeze({
  READ: 1,
  WRITE: 2,
  FREE: 4,
  SCRUB_ON_FREE: 8,
  VALID_MAX: 15,
});

export const SMH_STATE = Object.freeze({
  UNALLOCATED: 0,
  LIVE: 1,
  FREED_SCRUBBED: 2,
  QUARANTINED: 3,
});

export const SMH_BACKEND = Object.freeze({
  WASM_HYBRID: 1,
  RUST_OWNER_NATIVE: 2,
  SLIDE_VOK_BRIDGE: 3,
});

export const SMH_WASM_URL = new URL("../wasm/secure_memory_handles.wasm", import.meta.url);
export const SMH_NATIVE_BIN_URL = new URL(
  process.platform === "win32"
    ? "../native/target/release/galerina-memory-owner.exe"
    : "../native/target/release/galerina-memory-owner",
  import.meta.url,
);

export const SMH_WASM_PIN = Object.freeze({
  file: "secure_memory_handles.wasm",
  size: 2317,
  sha256: "ac0bbb370afc4fc5c80b1288921f30a00d025a24571edb50c833958c2cdf872d",
  imports: 0,
});

const U64_MAX = (1n << 64n) - 1n;
const I32_MAX = 2147483647;
const I32_MIN = -2147483648;
const MAX_FUTURE_SKEW_MS = 5000;
const MAX_GRANT_TTL_MS = 3600000;
const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

function sha256Hex(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function isSafeI32(v) {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= I32_MIN && v <= I32_MAX;
}

function isHexOfLength(s, len) {
  if (typeof s !== "string" || s.length !== len) return false;
  for (let i = 0; i < len; i += 1) {
    const c = s.charCodeAt(i);
    const ok = (c >= 48 && c <= 57) || (c >= 97 && c <= 102) || (c >= 65 && c <= 70);
    if (!ok) return false;
  }
  return true;
}

function isLowerSha256Hex(s) {
  if (typeof s !== "string" || s.length !== 64) return false;
  for (let i = 0; i < 64; i += 1) {
    const c = s.charCodeAt(i);
    const ok = (c >= 48 && c <= 57) || (c >= 97 && c <= 102);
    if (!ok) return false;
  }
  return true;
}

function toBigUint64(v) {
  if (typeof v === "bigint") {
    if (v < 0n || v > U64_MAX) return null;
    return v;
  }
  if (typeof v === "number") {
    if (!Number.isSafeInteger(v) || v < 0) return null;
    return BigInt(v);
  }
  if (typeof v === "string" && v.length > 0 && v.length <= 20) {
    for (let i = 0; i < v.length; i += 1) {
      const c = v.charCodeAt(i);
      if (c < 48 || c > 57) return null;
    }
    const parsed = BigInt(v);
    if (parsed < 0n || parsed > U64_MAX) return null;
    return parsed;
  }
  return null;
}

function ed25519PublicKeyFromRawHex(pubHex) {
  if (!isHexOfLength(pubHex, 64)) return null;
  const raw = Buffer.from(pubHex, "hex");
  const der = Buffer.concat([ED25519_SPKI_PREFIX, raw]);
  return createPublicKey({ key: der, format: "der", type: "spki" });
}

function verifyEd25519Hex(payloadStr, sigHex, pubKeyObj) {
  if (!pubKeyObj || !isHexOfLength(sigHex, 128)) return false;
  const sigBuf = Buffer.from(sigHex, "hex");
  return cryptoVerify(null, Buffer.from(payloadStr, "utf8"), pubKeyObj, sigBuf);
}

export function canonicalGrantPayload(grant) {
  const grantId = toBigUint64(grant.grantId);
  const callerId = toBigUint64(grant.callerId);
  const grantEpoch = toBigUint64(grant.grantEpoch);
  const issuedAtMs = toBigUint64(grant.issuedAtMs);
  const expiresAtMs = toBigUint64(grant.expiresAtMs);
  if (
    grantId === null || callerId === null || grantEpoch === null ||
    issuedAtMs === null || expiresAtMs === null ||
    !isSafeI32(grant.permMask) || !isSafeI32(grant.effectAuth) ||
    typeof grant.programDigest !== "string"
  ) {
    return null;
  }
  return (
    SMH_GRANT_SCHEMA +
    "|grant_id=" + grantId.toString() +
    "|caller_id=" + callerId.toString() +
    "|perm_mask=" + String(grant.permMask) +
    "|grant_epoch=" + grantEpoch.toString() +
    "|program_digest=" + grant.programDigest +
    "|issued_at_ms=" + issuedAtMs.toString() +
    "|expires_at_ms=" + expiresAtMs.toString() +
    "|effect_auth=" + String(grant.effectAuth)
  );
}

function canonicalSortedRevokedIds(ids) {
  if (!Array.isArray(ids)) return null;
  const bigs = [];
  for (let i = 0; i < ids.length; i += 1) {
    const b = toBigUint64(ids[i]);
    if (b === null) return null;
    bigs.push(b);
  }
  bigs.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const dedup = [];
  for (let i = 0; i < bigs.length; i += 1) {
    if (i === 0 || bigs[i] !== bigs[i - 1]) dedup.push(bigs[i]);
  }
  return dedup;
}

export function canonicalRevocationPayload(rev) {
  const seq = toBigUint64(rev.revocationSeq);
  const epoch = toBigUint64(rev.revocationEpoch);
  const issuedAtMs = toBigUint64(rev.issuedAtMs);
  const expiresAtMs = toBigUint64(rev.expiresAtMs);
  const ids = canonicalSortedRevokedIds(rev.revokedGrantIds ?? []);
  if (
    seq === null || epoch === null || issuedAtMs === null || expiresAtMs === null ||
    ids === null || typeof rev.programDigest !== "string"
  ) {
    return null;
  }
  return (
    SMH_REVOCATION_SCHEMA +
    "|revocation_seq=" + seq.toString() +
    "|revocation_epoch=" + epoch.toString() +
    "|program_digest=" + rev.programDigest +
    "|issued_at_ms=" + issuedAtMs.toString() +
    "|expires_at_ms=" + expiresAtMs.toString() +
    "|revoked_ids=" + ids.map(v => v.toString()).join(",")
  );
}

export function loadSecureMemoryHandlesPolicy(wasmBytesOverride = null) {
  const bytes = wasmBytesOverride ? Uint8Array.from(wasmBytesOverride) : readFileSync(SMH_WASM_URL);
  if (!wasmBytesOverride) {
    if (bytes.length !== SMH_WASM_PIN.size) {
      throw new Error("SMH_WASM_SIZE_MISMATCH:" + bytes.length + "!=" + SMH_WASM_PIN.size);
    }
    const digest = sha256Hex(bytes);
    if (digest !== SMH_WASM_PIN.sha256) {
      throw new Error("SMH_WASM_SHA256_MISMATCH:" + digest);
    }
  }
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error("SMH_WASM_IMPORTS_NONZERO");
  }
  const instance = new WebAssembly.Instance(mod, {});
  return Object.freeze({
    exports: instance.exports,
    sha256: sha256Hex(bytes),
    size: bytes.length,
    imports: 0,
  });
}

function hasSelfSuppliedPubkey(obj) {
  if (!obj || typeof obj !== "object") return false;
  return (
    Object.prototype.hasOwnProperty.call(obj, "pubkeyHex") ||
    Object.prototype.hasOwnProperty.call(obj, "publicKeyHex") ||
    Object.prototype.hasOwnProperty.call(obj, "trustedPubkeyHex") ||
    obj.selfPubkeyPresent === true
  );
}

export function verifySignedGrantJs(
  grant,
  trustedPubkeyHex,
  expectedProgramDigest,
  expectedEpoch,
  nowMs = Date.now(),
  policyOverride = null,
) {
  const policy = policyOverride ?? loadSecureMemoryHandlesPolicy();
  const ex = policy.exports;
  if (!grant || typeof grant !== "object" || grant.evidence === false) {
    return Object.freeze({ k3: 0, reason: "GRANT_EVIDENCE_MISSING" });
  }
  const selfSupplied = hasSelfSuppliedPubkey(grant) ? 1 : 0;
  const pubKeyObj = ed25519PublicKeyFromRawHex(trustedPubkeyHex);
  const trustedConfigured = pubKeyObj ? 1 : 0;
  const sigHex = typeof grant.signatureHex === "string" ? grant.signatureHex : "";
  const sigPresent = sigHex.length > 0 ? 1 : 0;
  const payload = canonicalGrantPayload(grant);
  const sigValid = trustedConfigured === 1 && sigPresent === 1 && payload !== null && verifyEd25519Hex(payload, sigHex, pubKeyObj) ? 1 : 0;

  const grantEpoch = toBigUint64(grant.grantEpoch);
  const expEpoch = toBigUint64(expectedEpoch);
  const issuedMs = toBigUint64(grant.issuedAtMs);
  const expiresMs = toBigUint64(grant.expiresAtMs);
  const nowBig = BigInt(Math.floor(nowMs));

  const programBound =
    typeof grant.programDigest === "string" &&
    grant.programDigest === expectedProgramDigest &&
    grantEpoch !== null &&
    expEpoch !== null &&
    grantEpoch === expEpoch
      ? 1
      : 0;
  const futureSkew =
    issuedMs === null ||
    expiresMs === null ||
    issuedMs >= expiresMs ||
    expiresMs - issuedMs > BigInt(MAX_GRANT_TTL_MS) ||
    issuedMs > nowBig + BigInt(MAX_FUTURE_SKEW_MS)
      ? 1
      : 0;
  const expired = expiresMs !== null && nowBig > expiresMs ? 1 : 0;

  const k3 = ex.smhSignedGrantGateK3(
    trustedConfigured,
    selfSupplied,
    sigPresent,
    sigValid,
    programBound,
    expired,
    futureSkew,
    1,
  );
  if (k3 === 1) return Object.freeze({ k3: 1, reason: "OK" });
  if (selfSupplied === 1) return Object.freeze({ k3, reason: "SELF_SUPPLIED_PUBKEY_REFUSED" });
  if (trustedConfigured === 0) return Object.freeze({ k3, reason: "TRUSTED_KEY_UNCONFIGURED" });
  if (sigPresent === 0) return Object.freeze({ k3, reason: "GRANT_UNSIGNED" });
  if (sigValid === 0) return Object.freeze({ k3, reason: "GRANT_SIGNATURE_INVALID" });
  if (grant.programDigest !== expectedProgramDigest) return Object.freeze({ k3, reason: "GRANT_PROGRAM_MISMATCH" });
  if (grantEpoch !== expEpoch) return Object.freeze({ k3, reason: "GRANT_EPOCH_MISMATCH" });
  if (futureSkew === 1) return Object.freeze({ k3, reason: "GRANT_TIMESTAMP_INVALID" });
  if (expired === 1) return Object.freeze({ k3, reason: "GRANT_EXPIRED" });
  return Object.freeze({ k3, reason: "GRANT_REFUSED" });
}

export function verifySignedRevocationJs(
  rev,
  trustedPubkeyHex,
  expectedProgramDigest,
  expectedEpoch,
  currentSeq = 0n,
  nowMs = Date.now(),
  policyOverride = null,
) {
  const policy = policyOverride ?? loadSecureMemoryHandlesPolicy();
  const ex = policy.exports;
  if (!rev || typeof rev !== "object" || rev.evidence === false) {
    return Object.freeze({ k3: 0, reason: "REVOCATION_EVIDENCE_MISSING" });
  }
  const pubKeyObj = ed25519PublicKeyFromRawHex(trustedPubkeyHex);
  if (!pubKeyObj) {
    return Object.freeze({ k3: 0, reason: "TRUSTED_KEY_UNCONFIGURED" });
  }
  const sigHex = typeof rev.signatureHex === "string" ? rev.signatureHex : "";
  const payload = canonicalRevocationPayload(rev);
  const sigValid = sigHex.length > 0 && payload !== null && verifyEd25519Hex(payload, sigHex, pubKeyObj) ? 1 : 0;

  const seq = toBigUint64(rev.revocationSeq);
  const epoch = toBigUint64(rev.revocationEpoch);
  const expEpoch = toBigUint64(expectedEpoch);
  const issuedMs = toBigUint64(rev.issuedAtMs);
  const expiresMs = toBigUint64(rev.expiresAtMs);
  const nowBig = BigInt(Math.floor(nowMs));

  const epochMatches = epoch !== null && expEpoch !== null && epoch === expEpoch ? 1 : 0;
  const programBound = typeof rev.programDigest === "string" && rev.programDigest === expectedProgramDigest ? 1 : 0;
  const monotonic = seq !== null && seq >= currentSeq ? 1 : 0;
  const tsValid =
    issuedMs !== null &&
    expiresMs !== null &&
    issuedMs < expiresMs &&
    expiresMs - issuedMs <= BigInt(MAX_GRANT_TTL_MS) &&
    issuedMs <= nowBig + BigInt(MAX_FUTURE_SKEW_MS);
  const fresh = tsValid && nowBig <= expiresMs ? 1 : 0;

  const k3 = ex.smhRevocationGateK3(1, sigValid, fresh, epochMatches, programBound, monotonic, 0, 1);
  if (k3 === 1) {
    return Object.freeze({
      k3: 1,
      reason: "REVOKE_SYNC_OK",
      revocationSeq: seq,
      expiresAtMs: expiresMs,
      revokedIds: canonicalSortedRevokedIds(rev.revokedGrantIds ?? []),
    });
  }
  if (sigHex.length === 0) return Object.freeze({ k3: -1, reason: "REVOCATION_UNSIGNED" });
  if (sigValid === 0) return Object.freeze({ k3: -1, reason: "REVOCATION_SIGNATURE_INVALID" });
  if (epochMatches === 0) return Object.freeze({ k3: -1, reason: "REVOCATION_EPOCH_MISMATCH" });
  if (programBound === 0) return Object.freeze({ k3: -1, reason: "REVOCATION_PROGRAM_MISMATCH" });
  if (monotonic === 0) return Object.freeze({ k3: -1, reason: "REVOCATION_SEQ_ROLLBACK" });
  if (!tsValid) return Object.freeze({ k3: -1, reason: "REVOCATION_TIMESTAMP_INVALID" });
  return Object.freeze({ k3: 0, reason: "REVOCATION_STATE_STALE" });
}

function formatSignedGrantFields(grant) {
  const g = grant && typeof grant === "object" ? grant : {};
  const selfPk = hasSelfSuppliedPubkey(g) ? "1" : "0";
  const ev = g.evidence === false ? "0" : "1";
  return [
    String(g.grantId ?? 0),
    String(g.callerId ?? 0),
    String(g.permMask ?? 0),
    String(g.grantEpoch ?? 0),
    String(g.programDigest ?? ""),
    String(g.issuedAtMs ?? 0),
    String(g.expiresAtMs ?? 0),
    String(g.effectAuth ?? 0),
    String(g.signatureHex ?? ""),
    selfPk,
    ev,
  ].join("\t");
}

function formatRevocationFields(rev) {
  const r = rev && typeof rev === "object" ? rev : {};
  const ids = canonicalSortedRevokedIds(r.revokedGrantIds ?? []) ?? [];
  const csv = ids.length > 0 ? ids.map(v => v.toString()).join(",") : "-";
  const ev = r.evidence === false ? "0" : "1";
  return [
    String(r.revocationSeq ?? 0),
    String(r.revocationEpoch ?? 0),
    String(r.programDigest ?? ""),
    String(r.issuedAtMs ?? 0),
    String(r.expiresAtMs ?? 0),
    csv,
    String(r.signatureHex ?? ""),
    ev,
  ].join("\t");
}

function backendCodeFor(backend) {
  if (backend === "wasm-hybrid") return SMH_BACKEND.WASM_HYBRID;
  if (backend === "rust-owner") return SMH_BACKEND.RUST_OWNER_NATIVE;
  if (backend === "slide-vok-bridge") return SMH_BACKEND.SLIDE_VOK_BRIDGE;
  return -1;
}

/**
 * Single-memory-owner session runner.
 * Default backend is "rust-owner" (galerina-memory-owner.exe).
 * "wasm-hybrid" and "slide-vok-bridge" also execute through this SAME single Rust owner
 * using independently verified Ed25519 grants (JS + Rust) and live signed revocation lists,
 * and explicitly erase all remaining live allocations via CLOSE_SESSION at session end.
 */
export function executeSecureMemorySession({
  backend = "rust-owner",
  ownerConfig = {},
  commands = [],
  trustedAuthorityPubkeyHex = null,
  nativeBinaryPath = null,
  policyOverride = null,
  secondaryAllocator = false,
}) {
  const policy = policyOverride ?? loadSecureMemoryHandlesPolicy();
  const ex = policy.exports;

  const backendCode = backendCodeFor(backend);
  const backendGate = ex.smhBackendAdapterGateK3(
    backendCode,
    1,
    1,
    secondaryAllocator ? 1 : 0,
    1,
  );
  if (backendGate !== 1) {
    throw new Error("SMH_SINGLE_OWNER_GATE_REFUSED:" + backend + ":" + backendGate);
  }

  const epoch = toBigUint64(ownerConfig.ownerEpoch ?? 1n);
  const initId = toBigUint64(ownerConfig.initialHandleId ?? 1n);
  const maxId = toBigUint64(ownerConfig.maxHandleId ?? U64_MAX);
  const maxBytes = ownerConfig.maxAllocBytes ?? 1048576;
  const maxSlots = ownerConfig.maxSlots ?? 256;
  const programDigest = ownerConfig.programDigest;
  if (epoch === null || initId === null || maxId === null || !isLowerSha256Hex(programDigest)) {
    throw new Error("SMH_INIT_PARAMS_INVALID");
  }

  // Independent JS-side Ed25519 pre-verification tracking (mirrors Rust independently).
  const jsPrechecks = [];
  let jsRevSeq = 0n;
  let jsRevExpires = 0n;
  let jsRevIds = [];
  let jsHasRev = false;

  const lines = [
    ["INIT", epoch.toString(), initId.toString(), maxId.toString(), String(maxBytes), String(maxSlots), programDigest].join("\t"),
  ];

  for (let i = 0; i < commands.length; i += 1) {
    const cmd = commands[i];
    if (cmd.op === "revoke_sync") {
      const rv = verifySignedRevocationJs(
        cmd.revocation,
        trustedAuthorityPubkeyHex,
        programDigest,
        epoch,
        jsRevSeq,
        Date.now(),
        policy,
      );
      jsPrechecks.push(rv.k3);
      if (rv.k3 === 1) {
        jsHasRev = true;
        jsRevSeq = rv.revocationSeq;
        jsRevExpires = rv.expiresAtMs;
        jsRevIds = rv.revokedIds;
      }
      lines.push(["REVOKE_SYNC", formatRevocationFields(cmd.revocation)].join("\t"));
    } else if (cmd.op === "alloc" || cmd.op === "write" || cmd.op === "read" || cmd.op === "free") {
      const gv = verifySignedGrantJs(
        cmd.grant,
        trustedAuthorityPubkeyHex,
        programDigest,
        epoch,
        Date.now(),
        policy,
      );
      let revK3 = 0;
      if (jsHasRev) {
        const gid = toBigUint64(cmd.grant?.grantId);
        const isRevoked = gid !== null && jsRevIds.includes(gid) ? 1 : 0;
        const revFresh = BigInt(Date.now()) <= jsRevExpires ? 1 : 0;
        revK3 = ex.smhRevocationGateK3(1, 1, revFresh, 1, 1, 1, isRevoked, 1);
      }
      jsPrechecks.push(ex.smhK3And(gv.k3, revK3));

      if (cmd.op === "alloc") {
        lines.push(["ALLOC", String(cmd.bytes), formatSignedGrantFields(cmd.grant)].join("\t"));
      } else if (cmd.op === "write") {
        lines.push([
          "WRITE",
          String(cmd.handleId),
          String(cmd.handleEpoch),
          String(cmd.offset),
          String(cmd.dataHex ?? ""),
          formatSignedGrantFields(cmd.grant),
        ].join("\t"));
      } else if (cmd.op === "read") {
        lines.push([
          "READ",
          String(cmd.handleId),
          String(cmd.handleEpoch),
          String(cmd.offset),
          String(cmd.reqLen),
          formatSignedGrantFields(cmd.grant),
        ].join("\t"));
      } else {
        lines.push([
          "FREE",
          String(cmd.handleId),
          String(cmd.handleEpoch),
          formatSignedGrantFields(cmd.grant),
        ].join("\t"));
      }
    } else if (cmd.op === "stats") {
      jsPrechecks.push(1);
      lines.push("STATS");
    } else {
      jsPrechecks.push(-1);
      lines.push("UNKNOWN_OP");
    }
  }

  // Always explicitly erase any remaining live allocations at session end!
  lines.push("CLOSE_SESSION");

  const cliArgs = [];
  if (typeof trustedAuthorityPubkeyHex === "string" && trustedAuthorityPubkeyHex.length > 0) {
    cliArgs.push("--trusted-authority-pubkey-hex", trustedAuthorityPubkeyHex);
  }

  const binPath = nativeBinaryPath ?? fileURLToPath(SMH_NATIVE_BIN_URL);
  const proc = spawnSync(binPath, cliArgs, {
    input: lines.join("\n") + "\n",
    encoding: "utf8",
    timeout: 15000,
    windowsHide: true,
    env: { ...process.env, GALERINA_TRUSTED_MEMORY_AUTHORITY_PUBKEY_HEX: "" },
  });
  if (proc.error || proc.status !== 0) {
    throw new Error("SMH_RUST_OWNER_EXEC_FAILED:" + (proc.error ? proc.error.message : "exit=" + proc.status));
  }
  const rawLines = proc.stdout.split("\n").map(s => s.trim()).filter(s => s.length > 0);
  if (rawLines.length < 2) {
    throw new Error("SMH_RUST_OWNER_INCOMPLETE_OUTPUT");
  }
  const initResp = JSON.parse(rawLines[0]);
  if (initResp.k3 !== 1) {
    throw new Error("SMH_RUST_OWNER_INIT_FAILED:" + initResp.reason);
  }
  const sessionCleanup = Object.freeze(JSON.parse(rawLines[rawLines.length - 1]));
  const results = [];
  for (let i = 1; i < rawLines.length - 1; i += 1) {
    const rustResp = JSON.parse(rawLines[i]);
    const jsK3 = jsPrechecks[i - 1] ?? -1;
    // Fail-closed dual verification: JS and Rust must BOTH agree to admit (+1).
    const combinedK3 = ex.smhK3And(jsK3, rustResp.k3);
    results.push(Object.freeze({
      ...rustResp,
      k3: combinedK3,
      js_precheck_k3: jsK3,
      rust_owner_k3: rustResp.k3,
    }));
  }

  return Object.freeze({
    schema: SMH_SCHEMA_VERSION,
    backend,
    singleOwner: "rust-owner",
    policySha256: policy.sha256,
    liveRuntimeAuthorityGranted: false,
    sessionCleanup,
    results: Object.freeze(results),
  });
}

export function evaluateSlideVokHandleEnvelope(envelope, policyOverride = null) {
  const policy = policyOverride ?? loadSecureMemoryHandlesPolicy();
  const ex = policy.exports;

  if (!envelope || typeof envelope !== "object" || envelope.schema !== SMH_SCHEMA_VERSION) {
    return Object.freeze({
      schema: SMH_SCHEMA_VERSION,
      backend: "slide-vok-bridge",
      k3: -1,
      reason: "ENVELOPE_SCHEMA_INVALID",
      liveRuntimeAuthorityGranted: false,
    });
  }

  const evidence = envelope.evidence === 1 ? 1 : 0;
  const backendGate = ex.smhBackendAdapterGateK3(
    SMH_BACKEND.SLIDE_VOK_BRIDGE,
    envelope.handleTablePrivate === 1 ? 1 : 0,
    envelope.policyVerified === 1 ? 1 : 0,
    envelope.secondaryAllocatorFlag ?? 0,
    evidence,
  );
  const signedGate = ex.smhSignedGrantGateK3(
    envelope.trustedKeyConfigured ?? 0,
    envelope.selfKeySupplied ?? 0,
    envelope.sigPresent ?? 0,
    envelope.sigValid ?? 0,
    envelope.programBound ?? 0,
    envelope.expiredFlag ?? 0,
    envelope.futureSkewFlag ?? 0,
    evidence,
  );
  const revGate = ex.smhRevocationGateK3(
    envelope.revListPresent ?? 0,
    envelope.revSigValid ?? 0,
    envelope.revFresh ?? 0,
    envelope.revEpochMatches ?? 0,
    envelope.revProgramBound ?? 0,
    envelope.revSeqMonotonic ?? 0,
    envelope.grantRevoked ?? 0,
    evidence,
  );
  const grantGate = ex.smhGrantCheckK3(
    envelope.callerMatchesOwner ?? 0,
    envelope.grantPresent ?? 0,
    envelope.grantFresh ?? 0,
    envelope.grantRevoked ?? 0,
    envelope.permBitSatisfied ?? 0,
    envelope.effectAuth ?? 0,
    evidence,
  );
  const authGrantGate = ex.smhAuthenticatedGrantGateK3(signedGate, revGate, grantGate, evidence);

  let k3 = -1;
  if (envelope.op === "alloc") {
    const counterGate = ex.smhHandleCounter64GateK3(
      envelope.counterHi ?? 0,
      envelope.counterLo ?? 0,
      envelope.exhaustedFlag ?? 0,
      evidence,
    );
    k3 = ex.smhAllocAdmissionK3(
      counterGate,
      authGrantGate,
      backendGate,
      envelope.requestedBytes ?? 0,
      envelope.maxAllocBytes ?? 0,
      envelope.liveSlots ?? 0,
      envelope.maxSlots ?? 0,
      evidence,
    );
  } else if (envelope.op === "read" || envelope.op === "write") {
    const stateGate = ex.smhHandleStateGateK3(
      envelope.slotPresent ?? 0,
      envelope.slotState ?? 0,
      envelope.handleIdMatches ?? 0,
      envelope.ownerEpochMatches ?? 0,
      evidence,
    );
    const boundsGate = ex.smhBoundsCheckK3(
      envelope.offset ?? -1,
      envelope.reqLen ?? 0,
      envelope.allocLen ?? 0,
      envelope.overflowFlag ?? 0,
      evidence,
    );
    k3 = ex.smhUseAdmissionK3(stateGate, authGrantGate, boundsGate, backendGate, evidence);
  } else if (envelope.op === "free") {
    const stateGate = ex.smhHandleStateGateK3(
      envelope.slotPresent ?? 0,
      envelope.slotState ?? 0,
      envelope.handleIdMatches ?? 0,
      envelope.ownerEpochMatches ?? 0,
      evidence,
    );
    const eraseGate = ex.smhFreeEraseGateK3(
      envelope.slotState ?? 0,
      envelope.wipeCompleted ?? 0,
      envelope.readBackAllZero ?? 0,
      evidence,
    );
    k3 = ex.smhFreeAdmissionK3(stateGate, authGrantGate, eraseGate, backendGate, evidence);
  } else {
    k3 = -1;
  }

  return Object.freeze({
    schema: SMH_SCHEMA_VERSION,
    backend: "slide-vok-bridge",
    op: envelope.op,
    k3: ex.smhRequirePositiveExit(k3),
    liveRuntimeAuthorityGranted: false,
    policySha256: policy.sha256,
  });
}
