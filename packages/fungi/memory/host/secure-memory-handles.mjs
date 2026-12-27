// Phase 3 Memory (Slices 99-101): Shared Single-Owner Secure Memory Handle Host Adapter.
// Zero JS regexes. Zero Set/Map. Zero legacy-TS imports. Zero cached authorization.
//
// Production architecture:
// - ONE persistent Rust MemoryOwner process (galerina-memory-owner.exe) is shared across
//   rust-owner, wasm-hybrid, and slide-vok-bridge sessions.
// - Out-of-band authority Ed25519 public key comes ONLY from process.env.GALERINA_TRUSTED_MEMORY_AUTHORITY_PUBKEY_HEX
//   in production (never caller-supplied; unconfigured -> 0 UNKNOWN withhold).
// - Every session has a unique 128-bit sessionNonce bound into v2 signed grants and v2 signed
//   revocation snapshots, closing cross-session grant and older-revocation replay.
// - JS precheck short-circuits fail-closed: operations with jsPrecheckK3 !== 1 are NEVER
//   dispatched to Rust (rust_executed: false).
// - Test-only overrides are strictly isolated behind UNSAFE_TEST_ONLY_* helpers.

import { createHash, createPublicKey, randomBytes, verify as cryptoVerify } from "node:crypto";
import { readFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

export const SMH_SCHEMA_VERSION = "galerina.secure-memory-handle.v1";
export const SMH_GRANT_SCHEMA = "galerina.secure-memory-grant.v2";
export const SMH_REVOCATION_SCHEMA = "galerina.secure-memory-revocation.v2";
export const SMH_TRUSTED_PUBKEY_ENV = "GALERINA_TRUSTED_MEMORY_AUTHORITY_PUBKEY_HEX";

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
  size: 2636,
  sha256: "043b2aaa47fb009146214a0130a20f135b085bc48e5518d10cbd14eff370cd44",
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

function isLowerHexOfLength(s, len) {
  if (typeof s !== "string" || s.length !== len) return false;
  for (let i = 0; i < len; i += 1) {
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

export function generateSessionNonce() {
  return randomBytes(16).toString("hex");
}

export function canonicalGrantPayload(grant) {
  const grantId = toBigUint64(grant.grantId);
  const callerId = toBigUint64(grant.callerId);
  const grantEpoch = toBigUint64(grant.grantEpoch);
  const issuedAtMs = toBigUint64(grant.issuedAtMs);
  const expiresAtMs = toBigUint64(grant.expiresAtMs);
  if (
    !isLowerHexOfLength(grant.sessionNonce, 32) ||
    grantId === null || callerId === null || grantEpoch === null ||
    issuedAtMs === null || expiresAtMs === null ||
    !isSafeI32(grant.permMask) || !isSafeI32(grant.effectAuth) ||
    typeof grant.programDigest !== "string"
  ) {
    return null;
  }
  return (
    SMH_GRANT_SCHEMA +
    "|session_nonce=" + grant.sessionNonce +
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
    !isLowerHexOfLength(rev.sessionNonce, 32) ||
    seq === null || epoch === null || issuedAtMs === null || expiresAtMs === null ||
    ids === null || typeof rev.programDigest !== "string"
  ) {
    return null;
  }
  return (
    SMH_REVOCATION_SCHEMA +
    "|session_nonce=" + rev.sessionNonce +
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
  expectedSessionNonce,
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

  const sessionMatches =
    isLowerHexOfLength(expectedSessionNonce, 32) &&
    typeof grant.sessionNonce === "string" &&
    grant.sessionNonce === expectedSessionNonce
      ? 1
      : 0;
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

  const signedK3 = ex.smhSignedGrantGateK3(
    trustedConfigured,
    selfSupplied,
    sigPresent,
    sigValid,
    programBound,
    expired,
    futureSkew,
    1,
  );
  const sessionK3 = ex.smhSessionBindingGateK3(1, isLowerHexOfLength(expectedSessionNonce, 32) ? 1 : 0, 0, sessionMatches, 1, 1);
  const k3 = ex.smhK3And(signedK3, sessionK3);
  if (k3 === 1) return Object.freeze({ k3: 1, reason: "OK" });
  if (selfSupplied === 1) return Object.freeze({ k3, reason: "SELF_SUPPLIED_PUBKEY_REFUSED" });
  if (trustedConfigured === 0) return Object.freeze({ k3, reason: "TRUSTED_KEY_UNCONFIGURED" });
  if (sessionMatches === 0) return Object.freeze({ k3, reason: "GRANT_SESSION_MISMATCH" });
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
  expectedSessionNonce,
  currentHighWaterSeq = 0n,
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
  const sessionMatches =
    isLowerHexOfLength(expectedSessionNonce, 32) &&
    typeof rev.sessionNonce === "string" &&
    rev.sessionNonce === expectedSessionNonce
      ? 1
      : 0;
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
  const monotonic = seq !== null && seq >= currentHighWaterSeq ? 1 : 0;
  const tsValid =
    issuedMs !== null &&
    expiresMs !== null &&
    issuedMs < expiresMs &&
    expiresMs - issuedMs <= BigInt(MAX_GRANT_TTL_MS) &&
    issuedMs <= nowBig + BigInt(MAX_FUTURE_SKEW_MS);
  const fresh = tsValid && nowBig <= expiresMs ? 1 : 0;

  const revK3 = ex.smhRevocationGateK3(1, sigValid, fresh, epochMatches, programBound, monotonic, 0, 1);
  const sesK3 = ex.smhSessionBindingGateK3(1, isLowerHexOfLength(expectedSessionNonce, 32) ? 1 : 0, 0, 1, sessionMatches, 1);
  const k3 = ex.smhK3And(revK3, sesK3);
  if (k3 === 1) {
    return Object.freeze({
      k3: 1,
      reason: "REVOKE_SYNC_OK",
      revocationSeq: seq,
      expiresAtMs: expiresMs,
      revokedIds: canonicalSortedRevokedIds(rev.revokedGrantIds ?? []),
    });
  }
  if (sessionMatches === 0) return Object.freeze({ k3: -1, reason: "REVOCATION_SESSION_MISMATCH" });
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
    String(g.sessionNonce ?? ""),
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
    String(r.sessionNonce ?? ""),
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

function makeShortCircuitOutcome(k3, reason) {
  return Object.freeze({
    schema: SMH_SCHEMA_VERSION,
    k3,
    reason,
    handle_id: null,
    handle_epoch: null,
    data_hex: "",
    written_bytes: 0,
    erased_bytes: 0,
    erase_verified: false,
    handle_table_private: true,
    single_owner_enforced: true,
    js_precheck_k3: k3,
    rust_executed: false,
  });
}

async function createSharedOwnerInternal({
  ownerEpoch,
  initialHandleId,
  maxHandleId,
  maxAllocBytes,
  maxSlots,
  programDigest,
  trustedAuthorityPubkeyHex,
  nativeBinaryPath,
  policyOverride,
}) {
  const policy = policyOverride ?? loadSecureMemoryHandlesPolicy();
  const ex = policy.exports;

  const epoch = toBigUint64(ownerEpoch ?? 1n);
  const initId = toBigUint64(initialHandleId ?? 1n);
  const maxId = toBigUint64(maxHandleId ?? U64_MAX);
  const maxBytes = maxAllocBytes ?? 1048576;
  const slotsCap = maxSlots ?? 256;
  if (epoch === null || initId === null || maxId === null || !isLowerHexOfLength(programDigest, 64)) {
    throw new Error("SMH_INIT_PARAMS_INVALID");
  }

  const cliArgs = [];
  if (typeof trustedAuthorityPubkeyHex === "string" && trustedAuthorityPubkeyHex.length > 0) {
    cliArgs.push("--trusted-authority-pubkey-hex", trustedAuthorityPubkeyHex);
  }
  const binPath = nativeBinaryPath ?? fileURLToPath(SMH_NATIVE_BIN_URL);
  const child = spawn(binPath, cliArgs, {
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true,
    env: { ...process.env, [SMH_TRUSTED_PUBKEY_ENV]: "" },
  });

  const rl = createInterface({ input: child.stdout });
  const pendingLines = [];
  const lineWaiters = [];
  let closed = false;

  rl.on("line", line => {
    const trimmed = line.trim();
    if (!trimmed) return;
    if (lineWaiters.length > 0) {
      const resolve = lineWaiters.shift();
      resolve(trimmed);
    } else {
      pendingLines.push(trimmed);
    }
  });

  const exitPromise = new Promise(resolve => {
    child.on("close", code => {
      closed = true;
      while (lineWaiters.length > 0) {
        const w = lineWaiters.shift();
        w(null);
      }
      resolve(code);
    });
  });

  function readNextJson() {
    if (pendingLines.length > 0) {
      return Promise.resolve(JSON.parse(pendingLines.shift()));
    }
    if (closed) {
      return Promise.reject(new Error("SMH_OWNER_PROCESS_CLOSED"));
    }
    return new Promise((resolve, reject) => {
      lineWaiters.push(line => {
        if (line === null) reject(new Error("SMH_OWNER_PROCESS_CLOSED"));
        else resolve(JSON.parse(line));
      });
    });
  }

  async function sendLine(line) {
    if (closed) throw new Error("SMH_OWNER_PROCESS_CLOSED");
    child.stdin.write(line + "\n");
    return readNextJson();
  }

  const initResp = await sendLine(
    ["INIT", epoch.toString(), initId.toString(), maxId.toString(), String(maxBytes), String(slotsCap), programDigest].join("\t"),
  );
  if (initResp.k3 !== 1) {
    child.stdin.end();
    await exitPromise;
    throw new Error("SMH_RUST_OWNER_INIT_FAILED:" + initResp.reason);
  }

  // Owner-wide JS mirror of monotonic revocation high-water mark and used session nonces
  // (null-prototype object, zero Set/Map!).
  const usedNonces = Object.create(null);
  let highWaterRevSeq = 0n;

  return Object.freeze({
    policySha256: policy.sha256,
    singleOwner: "rust-owner",

    async stats() {
      return Object.freeze(await sendLine("STATS"));
    },

    async runSession({
      backend = "rust-owner",
      sessionNonce = null,
      commands = [],
      secondaryAllocator = false,
    }) {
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

      const nonce = sessionNonce ?? generateSessionNonce();
      if (!isLowerHexOfLength(nonce, 32)) {
        throw new Error("SMH_SESSION_NONCE_INVALID");
      }
      if (Object.prototype.hasOwnProperty.call(usedNonces, nonce)) {
        return Object.freeze({
          schema: SMH_SCHEMA_VERSION,
          backend,
          singleOwner: "rust-owner",
          sessionNonce: nonce,
          k3: -1,
          reason: "SESSION_NONCE_REPLAYED",
          rust_executed: false,
          results: Object.freeze([]),
        });
      }

      const beginResp = await sendLine(["BEGIN_SESSION", nonce].join("\t"));
      if (beginResp.k3 !== 1) {
        return Object.freeze({
          schema: SMH_SCHEMA_VERSION,
          backend,
          singleOwner: "rust-owner",
          sessionNonce: nonce,
          k3: beginResp.k3,
          reason: beginResp.reason,
          rust_executed: true,
          results: Object.freeze([]),
        });
      }
      usedNonces[nonce] = true;

      let sessionHasRev = false;
      let sessionRevExpires = 0n;
      let sessionRevIds = [];
      const results = [];
      let sessionCleanup = null;

      try {
        for (let i = 0; i < commands.length; i += 1) {
          const cmd = commands[i];
          if (cmd.op === "revoke_sync") {
            const rv = verifySignedRevocationJs(
              cmd.revocation,
              trustedAuthorityPubkeyHex,
              programDigest,
              epoch,
              nonce,
              highWaterRevSeq,
              Date.now(),
              policy,
            );
            // SHORT-CIRCUIT: if JS precheck fails, DO NOT dispatch to Rust!
            if (rv.k3 !== 1) {
              const dispatchVerdict = ex.smhPrecheckDispatchGateK3(rv.k3, 0, 1);
              results.push(makeShortCircuitOutcome(dispatchVerdict, rv.reason));
              continue;
            }
            const rustResp = await sendLine(["REVOKE_SYNC", formatRevocationFields(cmd.revocation)].join("\t"));
            if (rustResp.k3 === 1) {
              sessionHasRev = true;
              highWaterRevSeq = rv.revocationSeq;
              sessionRevExpires = rv.expiresAtMs;
              sessionRevIds = rv.revokedIds;
            }
            results.push(Object.freeze({
              ...rustResp,
              k3: ex.smhK3And(rv.k3, rustResp.k3),
              js_precheck_k3: rv.k3,
              rust_executed: true,
            }));
          } else if (cmd.op === "alloc" || cmd.op === "write" || cmd.op === "read" || cmd.op === "free") {
            const gv = verifySignedGrantJs(
              cmd.grant,
              trustedAuthorityPubkeyHex,
              programDigest,
              epoch,
              nonce,
              Date.now(),
              policy,
            );
            let revK3 = 0;
            let revReason = "REVOCATION_STATE_MISSING";
            if (sessionHasRev) {
              const gid = toBigUint64(cmd.grant?.grantId);
              const isRevoked = gid !== null && sessionRevIds.includes(gid) ? 1 : 0;
              const revFresh = BigInt(Date.now()) <= sessionRevExpires ? 1 : 0;
              revK3 = ex.smhRevocationGateK3(1, 1, revFresh, 1, 1, 1, isRevoked, 1);
              if (isRevoked === 1) revReason = "GRANT_REVOKED";
              else if (revFresh === 0) revReason = "REVOCATION_STATE_STALE";
              else revReason = "OK";
            }
            const jsK3 = ex.smhK3And(gv.k3, revK3);
            // SHORT-CIRCUIT: if JS precheck fails (0 or -1), DO NOT dispatch to Rust!
            if (jsK3 !== 1) {
              const dispatchVerdict = ex.smhPrecheckDispatchGateK3(jsK3, 0, 1);
              const reason = gv.k3 !== 1 ? gv.reason : revReason;
              results.push(makeShortCircuitOutcome(dispatchVerdict, reason));
              continue;
            }

            let line = "";
            if (cmd.op === "alloc") {
              line = ["ALLOC", String(cmd.bytes), formatSignedGrantFields(cmd.grant)].join("\t");
            } else if (cmd.op === "write") {
              line = [
                "WRITE",
                String(cmd.handleId),
                String(cmd.handleEpoch),
                String(cmd.offset),
                String(cmd.dataHex ?? ""),
                formatSignedGrantFields(cmd.grant),
              ].join("\t");
            } else if (cmd.op === "read") {
              line = [
                "READ",
                String(cmd.handleId),
                String(cmd.handleEpoch),
                String(cmd.offset),
                String(cmd.reqLen),
                formatSignedGrantFields(cmd.grant),
              ].join("\t");
            } else {
              line = [
                "FREE",
                String(cmd.handleId),
                String(cmd.handleEpoch),
                formatSignedGrantFields(cmd.grant),
              ].join("\t");
            }
            const rustResp = await sendLine(line);
            const combinedK3 = ex.smhK3And(jsK3, rustResp.k3);
            if (combinedK3 !== 1) {
              results.push(Object.freeze({
                ...rustResp,
                k3: combinedK3,
                handle_id: null,
                handle_epoch: null,
                data_hex: "",
                written_bytes: 0,
                js_precheck_k3: jsK3,
                rust_executed: true,
              }));
            } else {
              results.push(Object.freeze({
                ...rustResp,
                k3: combinedK3,
                js_precheck_k3: jsK3,
                rust_executed: true,
              }));
            }
          } else if (cmd.op === "stats") {
            const rustResp = await sendLine("STATS");
            results.push(Object.freeze({ ...rustResp, js_precheck_k3: 1, rust_executed: true }));
          } else {
            results.push(makeShortCircuitOutcome(-1, "UNKNOWN_COMMAND"));
          }
        }
      } finally {
        sessionCleanup = Object.freeze(await sendLine(["END_SESSION", nonce].join("\t")));
      }

      return Object.freeze({
        schema: SMH_SCHEMA_VERSION,
        backend,
        singleOwner: "rust-owner",
        sessionNonce: nonce,
        policySha256: policy.sha256,
        liveRuntimeAuthorityGranted: false,
        sessionCleanup,
        results: Object.freeze(results),
      });
    },

    async shutdown() {
      if (closed) return Object.freeze({ k3: 1, reason: "ALREADY_CLOSED" });
      const resp = Object.freeze(await sendLine("SHUTDOWN"));
      child.stdin.end();
      await exitPromise;
      return resp;
    },
  });
}

/**
 * Production zero-trust entrypoint: opens ONE shared persistent Rust MemoryOwner.
 * Rejects caller-supplied pubkey, binary path, policy override, or handle-counter bounds.
 * Reads trusted authority Ed25519 public key strictly from out-of-band env
 * GALERINA_TRUSTED_MEMORY_AUTHORITY_PUBKEY_HEX (unconfigured -> 0 UNKNOWN withhold).
 */
export async function openSharedMemoryOwner(options = {}) {
  const forbidden = [
    "trustedAuthorityPubkeyHex",
    "nativeBinaryPath",
    "policyOverride",
    "initialHandleId",
    "maxHandleId",
  ];
  for (let i = 0; i < forbidden.length; i += 1) {
    if (Object.prototype.hasOwnProperty.call(options, forbidden[i]) && options[forbidden[i]] !== undefined) {
      throw new Error("SMH_PRODUCTION_OVERRIDE_FORBIDDEN:" + forbidden[i]);
    }
  }
  const envKey = typeof process.env[SMH_TRUSTED_PUBKEY_ENV] === "string"
    ? process.env[SMH_TRUSTED_PUBKEY_ENV].trim()
    : "";
  return createSharedOwnerInternal({
    ownerEpoch: options.ownerEpoch ?? 1n,
    initialHandleId: 1n,
    maxHandleId: U64_MAX,
    maxAllocBytes: options.maxAllocBytes ?? 1048576,
    maxSlots: options.maxSlots ?? 256,
    programDigest: options.programDigest,
    trustedAuthorityPubkeyHex: envKey.length > 0 ? envKey : null,
    nativeBinaryPath: null,
    policyOverride: null,
  });
}

/**
 * ISOLATED TEST-ONLY helper: allows ephemeral test Ed25519 public keys and handle counter bounds
 * for deterministic unit/exhaustion tests without exposing overrides on production entrypoints.
 */
export async function UNSAFE_TEST_ONLY_openSharedMemoryOwner(options = {}) {
  return createSharedOwnerInternal(options);
}

/**
 * ISOLATED TEST-ONLY helper: sends raw protocol lines directly to galerina-memory-owner.exe
 * bypassing JS prechecks so negative tests can prove Rust's independent enforcement.
 */
export function UNSAFE_TEST_ONLY_sendRawRustLines({ lines, trustedAuthorityPubkeyHex = null }) {
  const cliArgs = [];
  if (typeof trustedAuthorityPubkeyHex === "string" && trustedAuthorityPubkeyHex.length > 0) {
    cliArgs.push("--trusted-authority-pubkey-hex", trustedAuthorityPubkeyHex);
  }
  const proc = spawnSync(fileURLToPath(SMH_NATIVE_BIN_URL), cliArgs, {
    input: lines.join("\n") + "\n",
    encoding: "utf8",
    timeout: 15000,
    windowsHide: true,
    env: { ...process.env, [SMH_TRUSTED_PUBKEY_ENV]: "" },
  });
  const parsed = proc.stdout
    .split("\n")
    .map(s => s.trim())
    .filter(s => s.length > 0)
    .map(s => Object.freeze(JSON.parse(s)));
  return Object.freeze({ status: proc.status, responses: Object.freeze(parsed) });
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
  const sessionGate = ex.smhSessionBindingGateK3(
    envelope.sessionActive ?? 1,
    envelope.sessionNonceValid ?? 1,
    envelope.sessionNonceReplayed ?? 0,
    envelope.grantSessionMatches ?? 1,
    envelope.revSessionMatches ?? 1,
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
  const authGrantGate = ex.smhK3And(
    ex.smhAuthenticatedGrantGateK3(signedGate, revGate, grantGate, evidence),
    sessionGate,
  );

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
