// Phase 3 Memory (Slices 99-102): Shared Single-Owner Secure Memory Handle Host Adapter.
// Zero JS regexes. Zero Set/Map. Zero legacy-TS imports. Zero cached authorization.
//
// Production architecture:
// - ONE persistent Rust MemoryOwner process (galerina-memory-owner.exe) is shared across
//   rust-owner, wasm-hybrid, and slide-vok-bridge sessions.
// - Out-of-band authority Ed25519 public key comes ONLY from process.env.GALERINA_TRUSTED_MEMORY_AUTHORITY_PUBKEY_HEX
//   in production (never caller-supplied; unconfigured -> 0 UNKNOWN withhold).
// - Every session nonce is generated exclusively by the Rust owner from the OS CSPRNG (getrandom)
//   on BEGIN_SESSION; caller-chosen nonces are refused on both Rust and host production paths.
// - openSharedMemoryOwner enforces a single active production owner per host process (cross-process
//   mutual exclusion requires an OS-level lockfile/mutex if multiple host processes run concurrently).
// - Every session has a unique 128-bit owner-issued sessionNonce bound into v2 signed grants and v2 signed
//   revocation snapshots, closing cross-session grant and older-revocation replay.
// - JS precheck short-circuits fail-closed: operations with jsPrecheckK3 !== 1 are NEVER
//   dispatched to Rust (rust_executed: false).
// - Test-only overrides are strictly isolated behind UNSAFE_TEST_ONLY_* helpers.

import { createHash, createPublicKey, timingSafeEqual, verify as cryptoVerify } from "node:crypto";
import { chmodSync, closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

export const SMH_SCHEMA_VERSION = "galerina.secure-memory-handle.v1";
export const SMH_GRANT_SCHEMA = "galerina.secure-memory-grant.v2";
export const SMH_REVOCATION_SCHEMA = "galerina.secure-memory-revocation.v2";
export const SMH_TRUSTED_PUBKEY_ENV = "GALERINA_TRUSTED_MEMORY_AUTHORITY_PUBKEY_HEX";
export const SMH_UNSAFE_TEST_HELPERS_ENV = "GALERINA_ALLOW_UNSAFE_MEMORY_TEST_HELPERS";

function assertUnsafeTestHelperAllowed() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("SMH_UNSAFE_TEST_HELPER_FORBIDDEN_IN_PRODUCTION");
  }
  if (process.env[SMH_UNSAFE_TEST_HELPERS_ENV] !== "1") {
    throw new Error("SMH_UNSAFE_TEST_HELPER_REQUIRES_EXPLICIT_TEST_ENV");
  }
}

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
export const PINNED_NATIVE_AOT_BIN_URL = new URL(
  "../../core/native-aot-backend/native/target/release/" + (process.platform === "win32" ? "galerina-native-aot.exe" : "galerina-native-aot"),
  import.meta.url,
);
export const SMH_BINARY_MANIFEST_SCHEMA = "galerina.signed-binary-manifest.v1";
export const SMH_BINARY_AUTHORITY_PUBKEY_ENV = "GALERINA_TRUSTED_BINARY_AUTHORITY_PUBKEY_HEX";
export const SMH_BINARY_MANIFEST_PATH_ENV = "GALERINA_SIGNED_BINARY_MANIFEST_PATH";
export const SMH_BINARY_ID = Object.freeze({
  MEMORY_OWNER: "galerina-memory-owner",
  NATIVE_AOT: "galerina-native-aot",
});
export const SMH_EXPECTED_BINARY_VERSIONS = Object.freeze({
  "galerina-memory-owner": "0.2.0",
  "galerina-native-aot": "0.1.0",
});
const MAX_BINARY_MANIFEST_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SMH_TRUSTED_SENSOR_PUBKEY_ENV = "GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX";

function isKnownBinaryId(s) {
  return s === SMH_BINARY_ID.MEMORY_OWNER || s === SMH_BINARY_ID.NATIVE_AOT;
}

function isValidPlatformId(s) {
  if (typeof s !== "string" || s.length < 3 || s.length > 32) return false;
  let dashCount = 0;
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    const ok = (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 45;
    if (!ok) return false;
    if (c === 45) dashCount += 1;
  }
  return dashCount >= 1 && s.charCodeAt(0) !== 45 && s.charCodeAt(s.length - 1) !== 45;
}

function parseStrictSemver(s) {
  if (typeof s !== "string" || s.length < 5 || s.length > 23) return null;
  const parts = s.split(".");
  if (parts.length !== 3) return null;
  const nums = [];
  for (let i = 0; i < 3; i += 1) {
    const p = parts[i];
    if (!isStrictDecimalIntString(p)) return null;
    if (p.length > 1 && p.charCodeAt(0) === 48) return null;
    nums.push(Number(p));
  }
  return nums;
}

function compareSemver(a, b) {
  const pa = parseStrictSemver(a);
  const pb = parseStrictSemver(b);
  if (!pa || !pb) return -2;
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] < pb[i]) return -1;
    if (pa[i] > pb[i]) return 1;
  }
  return 0;
}

function isStrictlySortedUniqueStrings(arr) {
  if (!Array.isArray(arr)) return false;
  for (let i = 0; i < arr.length; i += 1) {
    if (typeof arr[i] !== "string") return false;
    if (i > 0 && arr[i] <= arr[i - 1]) return false;
  }
  return true;
}

export function canonicalBinaryManifestPayload(manifest) {
  if (!manifest || typeof manifest !== "object") return null;
  if (manifest.schema !== SMH_BINARY_MANIFEST_SCHEMA) return null;
  const manifestId = toBigUint64(manifest.manifestId);
  const manifestEpoch = toBigUint64(manifest.manifestEpoch);
  const issuedAtMs = toBigUint64(manifest.issuedAtMs);
  const expiresAtMs = toBigUint64(manifest.expiresAtMs);
  if (manifestId === null || manifestEpoch === null || issuedAtMs === null || expiresAtMs === null) {
    return null;
  }
  if (!Array.isArray(manifest.binaries) || manifest.binaries.length === 0 || manifest.binaries.length > 64) {
    return null;
  }
  const binParts = [];
  let prevKey = null;
  for (let i = 0; i < manifest.binaries.length; i += 1) {
    const b = manifest.binaries[i];
    if (!b || typeof b !== "object") return null;
    if (!isKnownBinaryId(b.binaryId) || !isValidPlatformId(b.platform)) return null;
    if (!parseStrictSemver(b.version) || !parseStrictSemver(b.minVersion)) return null;
    if (!isLowerHexOfLength(b.sha256, 64)) return null;
    const sortKey = b.binaryId + "\t" + b.platform;
    if (prevKey !== null && sortKey <= prevKey) return null;
    prevKey = sortKey;
    binParts.push(b.binaryId + "@" + b.platform + "@" + b.version + "@" + b.minVersion + "@" + b.sha256);
  }
  if (!isStrictlySortedUniqueStrings(manifest.revokedHashes)) return null;
  for (let i = 0; i < manifest.revokedHashes.length; i += 1) {
    if (!isLowerHexOfLength(manifest.revokedHashes[i], 64)) return null;
  }
  if (!isStrictlySortedUniqueStrings(manifest.revokedVersions)) return null;
  for (let i = 0; i < manifest.revokedVersions.length; i += 1) {
    const rv = manifest.revokedVersions[i];
    const atIdx = rv.indexOf("@");
    if (atIdx <= 0 || atIdx !== rv.lastIndexOf("@")) return null;
    const rBin = rv.slice(0, atIdx);
    const rVer = rv.slice(atIdx + 1);
    if (!isKnownBinaryId(rBin) || !parseStrictSemver(rVer)) return null;
  }
  if (!isStrictlySortedUniqueStrings(manifest.revokedBinaryIds)) return null;
  for (let i = 0; i < manifest.revokedBinaryIds.length; i += 1) {
    if (!isKnownBinaryId(manifest.revokedBinaryIds[i])) return null;
  }
  return [
    SMH_BINARY_MANIFEST_SCHEMA,
    manifestId.toString(),
    manifestEpoch.toString(),
    issuedAtMs.toString(),
    expiresAtMs.toString(),
    "binaries:" + binParts.join(";"),
    "revokedHashes:" + manifest.revokedHashes.join(","),
    "revokedVersions:" + manifest.revokedVersions.join(","),
    "revokedBinaryIds:" + manifest.revokedBinaryIds.join(","),
  ].join("|");
}

export function verifySignedBinaryManifest(manifest, trustedAuthorityPubkeyHex, nowMs = Date.now()) {
  if (typeof trustedAuthorityPubkeyHex !== "string" || trustedAuthorityPubkeyHex.length === 0) {
    return Object.freeze({ ok: false, reason: "SMH_BINARY_AUTHORITY_UNCONFIGURED" });
  }
  if (!isLowerHexOfLength(trustedAuthorityPubkeyHex, 64)) {
    return Object.freeze({ ok: false, reason: "SMH_BINARY_AUTHORITY_INVALID" });
  }
  if (!manifest || typeof manifest !== "object" || manifest.schema !== SMH_BINARY_MANIFEST_SCHEMA) {
    return Object.freeze({ ok: false, reason: "SMH_BINARY_MANIFEST_SCHEMA_INVALID" });
  }
  const payload = canonicalBinaryManifestPayload(manifest);
  if (payload === null) {
    return Object.freeze({ ok: false, reason: "SMH_BINARY_MANIFEST_MALFORMED" });
  }
  const pubKey = ed25519PublicKeyFromRawHex(trustedAuthorityPubkeyHex);
  if (!verifyEd25519Hex(payload, manifest.signatureHex, pubKey)) {
    return Object.freeze({ ok: false, reason: "SMH_BINARY_MANIFEST_SIGNATURE_INVALID" });
  }
  const issuedMs = toBigUint64(manifest.issuedAtMs);
  const expiresMs = toBigUint64(manifest.expiresAtMs);
  const nowBig = BigInt(Math.floor(nowMs));
  if (
    issuedMs === null ||
    expiresMs === null ||
    issuedMs >= expiresMs ||
    expiresMs - issuedMs > BigInt(MAX_BINARY_MANIFEST_TTL_MS) ||
    issuedMs > nowBig + BigInt(MAX_FUTURE_SKEW_MS)
  ) {
    return Object.freeze({ ok: false, reason: "SMH_BINARY_MANIFEST_TIME_INVALID" });
  }
  if (nowBig > expiresMs) {
    return Object.freeze({ ok: false, reason: "SMH_BINARY_MANIFEST_EXPIRED" });
  }
  return Object.freeze({ ok: true, reason: "OK", manifest, payload, expiresAtMs: expiresMs });
}

function loadAndVerifyOwnerBinaryManifest({
  trustedBinaryAuthorityPubkeyHex = null,
  signedBinaryManifest = null,
  signedBinaryManifestPath = null,
  binaryManifestNowMs = null,
} = {}) {
  const authHex = typeof trustedBinaryAuthorityPubkeyHex === "string" ? trustedBinaryAuthorityPubkeyHex.trim() : "";
  if (authHex.length === 0) {
    throw new Error("SMH_BINARY_AUTHORITY_UNCONFIGURED");
  }
  let manifestObj = signedBinaryManifest;
  if (manifestObj === null || manifestObj === undefined) {
    const mPath = typeof signedBinaryManifestPath === "string" ? signedBinaryManifestPath.trim() : "";
    if (mPath.length === 0) {
      throw new Error("SMH_BINARY_MANIFEST_UNCONFIGURED");
    }
    let raw;
    try {
      raw = readFileSync(mPath, "utf8");
    } catch {
      throw new Error("SMH_BINARY_MANIFEST_UNREADABLE");
    }
    try {
      manifestObj = JSON.parse(raw);
    } catch {
      throw new Error("SMH_BINARY_MANIFEST_JSON_INVALID");
    }
  }
  const checkNow = typeof binaryManifestNowMs === "number" ? binaryManifestNowMs : Date.now();
  const res = verifySignedBinaryManifest(manifestObj, authHex, checkNow);
  if (!res.ok) {
    throw new Error(res.reason);
  }
  return res;
}

function arrayContainsString(arr, target) {
  for (let i = 0; i < arr.length; i += 1) {
    if (arr[i] === target) return true;
  }
  return false;
}

function buildMinimalChildEnv(extraEnv) {
  const childEnv = Object.create(null);
  if (extraEnv && typeof extraEnv === "object") {
    const keys = Object.keys(extraEnv);
    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      if (typeof extraEnv[k] === "string") {
        childEnv[k] = extraEnv[k];
      }
    }
  }
  if (process.platform === "win32") {
    if (typeof process.env.SystemRoot === "string" && process.env.SystemRoot.length > 0) {
      childEnv.SystemRoot = process.env.SystemRoot;
    }
    if (typeof process.env.TEMP === "string" && process.env.TEMP.length > 0) {
      childEnv.TEMP = process.env.TEMP;
    }
    if (typeof process.env.TMP === "string" && process.env.TMP.length > 0) {
      childEnv.TMP = process.env.TMP;
    }
  }
  return childEnv;
}

function resolveAndStageVerifiedBinary({ binaryId, sourceBinPath, verifiedManifest, nowMs = Date.now() }) {
  if (!verifiedManifest || !verifiedManifest.ok) {
    throw new Error("SMH_BINARY_MANIFEST_UNCONFIGURED");
  }
  if (BigInt(Math.floor(nowMs)) > verifiedManifest.expiresAtMs) {
    throw new Error("SMH_BINARY_MANIFEST_EXPIRED");
  }
  const m = verifiedManifest.manifest;
  if (arrayContainsString(m.revokedBinaryIds, binaryId)) {
    throw new Error("SMH_BINARY_REVOKED_ID");
  }
  const platform = process.platform + "-" + process.arch;
  let entry = null;
  for (let i = 0; i < m.binaries.length; i += 1) {
    const b = m.binaries[i];
    if (b.binaryId === binaryId && b.platform === platform) {
      entry = b;
      break;
    }
  }
  if (entry === null) {
    throw new Error("SMH_BINARY_MANIFEST_ENTRY_MISSING");
  }
  const expectedVersion = SMH_EXPECTED_BINARY_VERSIONS[binaryId];
  if (entry.version !== expectedVersion) {
    throw new Error("SMH_BINARY_VERSION_MISMATCH");
  }
  if (compareSemver(entry.version, entry.minVersion) < 0) {
    throw new Error("SMH_BINARY_VERSION_ROLLBACK");
  }
  if (arrayContainsString(m.revokedVersions, binaryId + "@" + entry.version)) {
    throw new Error("SMH_BINARY_REVOKED_VERSION");
  }
  if (arrayContainsString(m.revokedHashes, entry.sha256)) {
    throw new Error("SMH_BINARY_REVOKED_HASH");
  }
  // Reduce check-to-launch TOCTOU: read from a single open fd, verify SHA-256 in memory,
  // then write those exact verified bytes exclusively into an owner-private temp directory.
  let fd = -1;
  let binBytes;
  try {
    fd = openSync(sourceBinPath, "r");
    binBytes = readFileSync(fd);
  } catch {
    throw new Error("SMH_BINARY_UNREADABLE");
  } finally {
    if (fd >= 0) {
      try { closeSync(fd); } catch {}
    }
  }
  const actualHex = sha256Hex(binBytes);
  if (arrayContainsString(m.revokedHashes, actualHex)) {
    throw new Error("SMH_BINARY_REVOKED_HASH");
  }
  const okHash = timingSafeEqual(
    Buffer.from(actualHex, "utf8"),
    Buffer.from(entry.sha256, "utf8"),
  );
  if (!okHash) {
    throw new Error("SMH_BINARY_HASH_MISMATCH");
  }
  const stagedDir = mkdtempSync(join(tmpdir(), "galerina-bin-"));
  if (process.platform !== "win32") {
    chmodSync(stagedDir, 0o700);
  }
  const binFileName = binaryId + (process.platform === "win32" ? ".exe" : "");
  const stagedPath = join(stagedDir, binFileName);
  try {
    writeFileSync(stagedPath, binBytes, { flag: "wx", mode: 0o500 });
  } catch {
    try { rmSync(stagedDir, { recursive: true, force: true }); } catch {}
    throw new Error("SMH_BINARY_STAGE_FAILED");
  }
  let cleaned = false;
  function cleanup() {
    if (cleaned) return;
    cleaned = true;
    try {
      rmSync(stagedDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 50 });
    } catch {}
  }
  return Object.freeze({
    stagedPath,
    stagedDir,
    sha256: actualHex,
    version: entry.version,
    cleanup,
  });
}

function isStrictDecimalIntString(s) {
  if (typeof s !== "string" || s.length === 0 || s.length > 6) return false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}
const SMH_NATIVE_BIN_URL = new URL(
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

let activeProductionOwner = null;
let activeProductionOwnerOpening = false;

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
  trustedBinaryAuthorityPubkeyHex = null,
  signedBinaryManifest = null,
  signedBinaryManifestPath = null,
  binaryManifestNowMs = null,
  onClose = null,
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

  const resolvedBinAuthHex = trustedBinaryAuthorityPubkeyHex !== null
    ? trustedBinaryAuthorityPubkeyHex
    : (typeof process.env[SMH_BINARY_AUTHORITY_PUBKEY_ENV] === "string" ? process.env[SMH_BINARY_AUTHORITY_PUBKEY_ENV] : null);
  const resolvedManifestPath = signedBinaryManifestPath !== null
    ? signedBinaryManifestPath
    : (typeof process.env[SMH_BINARY_MANIFEST_PATH_ENV] === "string" ? process.env[SMH_BINARY_MANIFEST_PATH_ENV] : null);
  const verifiedManifest = loadAndVerifyOwnerBinaryManifest({
    trustedBinaryAuthorityPubkeyHex: resolvedBinAuthHex,
    signedBinaryManifest,
    signedBinaryManifestPath: resolvedManifestPath,
    binaryManifestNowMs,
  });
  const cliArgs = ["--ipc-listen"];
  if (typeof trustedAuthorityPubkeyHex === "string" && trustedAuthorityPubkeyHex.length > 0) {
    cliArgs.push("--trusted-authority-pubkey-hex", trustedAuthorityPubkeyHex);
  }
  const binPath = nativeBinaryPath ?? fileURLToPath(SMH_NATIVE_BIN_URL);
  const stagedOwnerBin = resolveAndStageVerifiedBinary({
    binaryId: SMH_BINARY_ID.MEMORY_OWNER,
    sourceBinPath: binPath,
    verifiedManifest,
    nowMs: typeof binaryManifestNowMs === "number" ? binaryManifestNowMs : Date.now(),
  });
  let child;
  try {
    child = spawn(stagedOwnerBin.stagedPath, cliArgs, {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      env: buildMinimalChildEnv({ [SMH_TRUSTED_PUBKEY_ENV]: "" }),
    });
  } catch (err) {
    stagedOwnerBin.cleanup();
    throw err;
  }
  child.once("error", stagedOwnerBin.cleanup);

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
      stagedOwnerBin.cleanup();
      if (typeof onClose === "function") onClose();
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

  const ipcInfoResp = await sendLine("IPC_INFO");
  if (ipcInfoResp.k3 !== 1 || typeof ipcInfoResp.ipc_addr !== "string" || typeof ipcInfoResp.ipc_token_hex !== "string") {
    child.stdin.end();
    await exitPromise;
    throw new Error("SMH_RUST_OWNER_IPC_INIT_FAILED:" + (ipcInfoResp.reason ?? "UNKNOWN"));
  }
  const ipcAddr = ipcInfoResp.ipc_addr;
  const ipcTokenHex = ipcInfoResp.ipc_token_hex;
  const rawSensorEnv = typeof process.env[SMH_TRUSTED_SENSOR_PUBKEY_ENV] === "string"
    ? process.env[SMH_TRUSTED_SENSOR_PUBKEY_ENV].trim()
    : "";
  const ownerBoundSensorPubkeyHex = isLowerHexOfLength(rawSensorEnv, 64) ? rawSensorEnv : null;

  // Owner-wide JS mirror of monotonic revocation high-water mark and used session nonces
  // (null-prototype object, zero Set/Map!).
  const usedNonces = Object.create(null);
  let highWaterRevSeq = 0n;

  return Object.freeze({
    policySha256: policy.sha256,
    programDigest,
    singleOwner: "rust-owner",
    ipcAddr,

    isClosed() {
      return closed;
    },

    /**
     * Slice 106: Zero-trust pinned native AOT launcher:
     * 1. Verifies galerina-native-aot binary SHA-256 against owner-bound trusted hash BEFORE launch.
     * 2. Enforces a strict CLI argument allowlist (no caller key substitution).
     * 3. Injects ONLY owner-bound trust roots and a minimal child environment.
     */
    spawnPinnedNativeCapMemProcess(extraCliArgs = []) {
      if (closed) return null;
      if (!Array.isArray(extraCliArgs) || extraCliArgs.length === 0 || extraCliArgs[0] !== "--cap-mem-session") {
        throw new Error("SMH_PINNED_NATIVE_CAP_MEM_ARG_REQUIRED");
      }
      // Strict argument allowlist (each optional flag allowed at most once)
      const validatedArgs = ["--cap-mem-session"];
      const seenFlags = Object.create(null);
      let i = 1;
      while (i < extraCliArgs.length) {
        const flag = extraCliArgs[i];
        if (typeof flag !== "string") {
          throw new Error("SMH_PINNED_NATIVE_CAP_MEM_ARG_NOT_ALLOWED");
        }
        if (flag === "--thermal-feed-file" || flag === "--stop-signal-file") {
          if (Object.prototype.hasOwnProperty.call(seenFlags, flag) || i + 1 >= extraCliArgs.length) {
            throw new Error("SMH_PINNED_NATIVE_CAP_MEM_ARG_NOT_ALLOWED");
          }
          const val = extraCliArgs[i + 1];
          if (typeof val !== "string" || val.length === 0 || val.length > 4096) {
            throw new Error("SMH_PINNED_NATIVE_CAP_MEM_ARG_NOT_ALLOWED");
          }
          seenFlags[flag] = true;
          validatedArgs.push(flag, val);
          i += 2;
        } else if (flag === "--supervisor-poll-ms") {
          if (Object.prototype.hasOwnProperty.call(seenFlags, flag) || i + 1 >= extraCliArgs.length) {
            throw new Error("SMH_PINNED_NATIVE_CAP_MEM_ARG_NOT_ALLOWED");
          }
          const val = extraCliArgs[i + 1];
          if (!isStrictDecimalIntString(val)) {
            throw new Error("SMH_PINNED_NATIVE_CAP_MEM_ARG_NOT_ALLOWED");
          }
          const ms = Number(val);
          if (!Number.isInteger(ms) || ms < 5 || ms > 5000) {
            throw new Error("SMH_PINNED_NATIVE_CAP_MEM_ARG_NOT_ALLOWED");
          }
          seenFlags[flag] = true;
          validatedArgs.push(flag, String(ms));
          i += 2;
        } else {
          throw new Error("SMH_PINNED_NATIVE_CAP_MEM_ARG_NOT_ALLOWED:" + flag);
        }
      }

      // Verify galerina-native-aot against owner-bound Ed25519-signed manifest (platform,
      // binary identity, version/minVersion, revocation, SHA-256) and stage from open fd.
      const pinnedBinPath = fileURLToPath(PINNED_NATIVE_AOT_BIN_URL);
      const stagedNativeBin = resolveAndStageVerifiedBinary({
        binaryId: SMH_BINARY_ID.NATIVE_AOT,
        sourceBinPath: pinnedBinPath,
        verifiedManifest,
        nowMs: typeof binaryManifestNowMs === "number" ? binaryManifestNowMs : Date.now(),
      });

      // Minimal child environment (never leaks unrelated host process.env secrets!)
      const extraEnv = {
        GALERINA_MEMORY_OWNER_IPC_ADDR: ipcAddr,
        GALERINA_MEMORY_OWNER_IPC_TOKEN: ipcTokenHex,
      };
      if (ownerBoundSensorPubkeyHex !== null) {
        extraEnv[SMH_TRUSTED_SENSOR_PUBKEY_ENV] = ownerBoundSensorPubkeyHex;
      }
      let nativeChild;
      try {
        nativeChild = spawn(stagedNativeBin.stagedPath, validatedArgs, {
          stdio: ["pipe", "pipe", "pipe"],
          windowsHide: true,
          env: buildMinimalChildEnv(extraEnv),
        });
      } catch (err) {
        stagedNativeBin.cleanup();
        throw err;
      }
      nativeChild.once("close", stagedNativeBin.cleanup);
      nativeChild.once("error", stagedNativeBin.cleanup);
      return nativeChild;
    },

    async stats() {
      return Object.freeze(await sendLine("STATS"));
    },

    /**
     * Production stepwise session API: Rust owner opens the session and returns its fresh
     * 128-bit OS-CSPRNG sessionNonce; the authority then signs grants/revocations bound to
     * that nonce; caller runs exec(cmd) and MUST call close() (typically in finally) to erase
     * all live allocations.
     */
    async openSession(opts = {}) {
      if (
        Object.prototype.hasOwnProperty.call(opts, "sessionNonce") &&
        opts.sessionNonce !== undefined &&
        opts.sessionNonce !== null
      ) {
        throw new Error("SMH_CALLER_SUPPLIED_SESSION_NONCE_REFUSED");
      }
      const { backend = "rust-owner", secondaryAllocator = false, programDigest: requestedProgramDigest = null } = opts;
      const sessionProgramDigest = requestedProgramDigest ?? programDigest;
      if (!isLowerHexOfLength(sessionProgramDigest, 64)) {
        throw new Error("SMH_SESSION_PROGRAM_DIGEST_INVALID");
      }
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

      const beginCmd = requestedProgramDigest !== null
        ? ["BEGIN_SESSION_FOR_PROGRAM", sessionProgramDigest].join("\t")
        : "BEGIN_SESSION";
      const beginResp = await sendLine(beginCmd);
      if (beginResp.k3 !== 1) {
        throw new Error("SMH_BEGIN_SESSION_REFUSED:" + beginResp.reason);
      }
      const nonce = beginResp.session_nonce;
      if (!isLowerHexOfLength(nonce, 32)) {
        throw new Error("SMH_OWNER_SESSION_NONCE_INVALID");
      }
      if (Object.prototype.hasOwnProperty.call(usedNonces, nonce)) {
        await sendLine(["END_SESSION", nonce].join("\t"));
        throw new Error("SMH_SESSION_NONCE_REPLAYED");
      }
      usedNonces[nonce] = true;

      let sessionHasRev = false;
      let sessionRevExpires = 0n;
      let sessionRevIds = [];
      let sessionClosed = false;
      let cleanupOutcome = null;

      async function exec(cmd) {
        if (sessionClosed) {
          return makeShortCircuitOutcome(-1, "SESSION_ALREADY_CLOSED");
        }
        if (cmd.op === "revoke_sync") {
          const rv = verifySignedRevocationJs(
            cmd.revocation,
            trustedAuthorityPubkeyHex,
            sessionProgramDigest,
            epoch,
            nonce,
            highWaterRevSeq,
            Date.now(),
            policy,
          );
          if (rv.k3 !== 1) {
            const dispatchVerdict = ex.smhPrecheckDispatchGateK3(rv.k3, 0, 1);
            return makeShortCircuitOutcome(dispatchVerdict, rv.reason);
          }
          const rustResp = await sendLine(["REVOKE_SYNC", formatRevocationFields(cmd.revocation)].join("\t"));
          if (rustResp.k3 === 1) {
            sessionHasRev = true;
            highWaterRevSeq = rv.revocationSeq;
            sessionRevExpires = rv.expiresAtMs;
            sessionRevIds = rv.revokedIds;
          }
          return Object.freeze({
            ...rustResp,
            k3: ex.smhK3And(rv.k3, rustResp.k3),
            js_precheck_k3: rv.k3,
            rust_executed: true,
          });
        }
        if (cmd.op === "alloc" || cmd.op === "write" || cmd.op === "read" || cmd.op === "free") {
          const gv = verifySignedGrantJs(
            cmd.grant,
            trustedAuthorityPubkeyHex,
            sessionProgramDigest,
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
          if (jsK3 !== 1) {
            const dispatchVerdict = ex.smhPrecheckDispatchGateK3(jsK3, 0, 1);
            const reason = gv.k3 !== 1 ? gv.reason : revReason;
            return makeShortCircuitOutcome(dispatchVerdict, reason);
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
            return Object.freeze({
              ...rustResp,
              k3: combinedK3,
              handle_id: null,
              handle_epoch: null,
              data_hex: "",
              written_bytes: 0,
              js_precheck_k3: jsK3,
              rust_executed: true,
            });
          }
          return Object.freeze({
            ...rustResp,
            k3: combinedK3,
            js_precheck_k3: jsK3,
            rust_executed: true,
          });
        }
        if (cmd.op === "stats") {
          const rustResp = await sendLine("STATS");
          return Object.freeze({ ...rustResp, js_precheck_k3: 1, rust_executed: true });
        }
        return makeShortCircuitOutcome(-1, "UNKNOWN_COMMAND");
      }

      async function close() {
        if (sessionClosed) return cleanupOutcome;
        sessionClosed = true;
        cleanupOutcome = Object.freeze(await sendLine(["END_SESSION", nonce].join("\t")));
        return cleanupOutcome;
      }

      return Object.freeze({
        schema: SMH_SCHEMA_VERSION,
        backend,
        singleOwner: "rust-owner",
        sessionNonce: nonce,
        policySha256: policy.sha256,
        liveRuntimeAuthorityGranted: false,
        exec,
        close,
      });
    },

    async runSession(opts = {}) {
      if (
        Object.prototype.hasOwnProperty.call(opts, "sessionNonce") &&
        opts.sessionNonce !== undefined &&
        opts.sessionNonce !== null
      ) {
        throw new Error("SMH_CALLER_SUPPLIED_SESSION_NONCE_REFUSED");
      }
      const {
        backend = "rust-owner",
        commands = [],
        buildCommands = null,
        secondaryAllocator = false,
        programDigest: sessionProgramDigest = null,
      } = opts;
      const session = await this.openSession({ backend, secondaryAllocator, programDigest: sessionProgramDigest });
      const results = [];
      let sessionCleanup = null;
      try {
        const resolvedCommands = typeof buildCommands === "function"
          ? await buildCommands(session.sessionNonce)
          : commands;
        for (let i = 0; i < resolvedCommands.length; i += 1) {
          results.push(await session.exec(resolvedCommands[i]));
        }
      } finally {
        sessionCleanup = await session.close();
      }
      return Object.freeze({
        schema: SMH_SCHEMA_VERSION,
        backend,
        singleOwner: "rust-owner",
        sessionNonce: session.sessionNonce,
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
    "trustedBinaryAuthorityPubkeyHex",
    "signedBinaryManifest",
    "signedBinaryManifestPath",
    "binaryManifestNowMs",
  ];
  for (let i = 0; i < forbidden.length; i += 1) {
    if (Object.prototype.hasOwnProperty.call(options, forbidden[i]) && options[forbidden[i]] !== undefined) {
      throw new Error("SMH_PRODUCTION_OVERRIDE_FORBIDDEN:" + forbidden[i]);
    }
  }
  const envKey = typeof process.env[SMH_TRUSTED_PUBKEY_ENV] === "string"
    ? process.env[SMH_TRUSTED_PUBKEY_ENV].trim()
    : "";
  if (
    activeProductionOwnerOpening ||
    (activeProductionOwner !== null && !activeProductionOwner.isClosed())
  ) {
    throw new Error("SMH_SINGLE_OWNER_ALREADY_ACTIVE");
  }
  activeProductionOwnerOpening = true;
  try {
    const owner = await createSharedOwnerInternal({
      ownerEpoch: options.ownerEpoch ?? 1n,
      initialHandleId: 1n,
      maxHandleId: U64_MAX,
      maxAllocBytes: options.maxAllocBytes ?? 1048576,
      maxSlots: options.maxSlots ?? 256,
      programDigest: options.programDigest,
      trustedAuthorityPubkeyHex: envKey.length > 0 ? envKey : null,
      nativeBinaryPath: null,
      policyOverride: null,
      trustedBinaryAuthorityPubkeyHex: typeof process.env[SMH_BINARY_AUTHORITY_PUBKEY_ENV] === "string" ? process.env[SMH_BINARY_AUTHORITY_PUBKEY_ENV].trim() : "",
      signedBinaryManifest: null,
      signedBinaryManifestPath: typeof process.env[SMH_BINARY_MANIFEST_PATH_ENV] === "string" ? process.env[SMH_BINARY_MANIFEST_PATH_ENV].trim() : "",
      binaryManifestNowMs: null,
      onClose() {
        if (activeProductionOwner === owner) {
          activeProductionOwner = null;
        }
      },
    });
    activeProductionOwner = owner;
    return owner;
  } finally {
    activeProductionOwnerOpening = false;
  }
}

/**
 * ISOLATED TEST-ONLY helper: allows ephemeral test Ed25519 public keys and handle counter bounds
 * for deterministic unit/exhaustion tests without exposing overrides on production entrypoints.
 */
export async function UNSAFE_TEST_ONLY_openSharedMemoryOwner(options = {}) {
  assertUnsafeTestHelperAllowed();
  return createSharedOwnerInternal(options);
}

/**
 * ISOLATED TEST-ONLY helper: sends raw protocol lines directly to galerina-memory-owner.exe
 * bypassing JS prechecks so negative tests can prove Rust's independent enforcement.
 */
export function UNSAFE_TEST_ONLY_sendRawRustLines({ lines, trustedAuthorityPubkeyHex = null }) {
  assertUnsafeTestHelperAllowed();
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

function hasPresentField(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined && obj[key] !== null;
}

function readRequiredBinaryField(obj, key, missing) {
  if (!hasPresentField(obj, key)) {
    missing.push(key);
    return -1;
  }
  const v = obj[key];
  if (v !== 0 && v !== 1) {
    missing.push(key);
    return -1;
  }
  return v;
}

function readRequiredK3Field(obj, key, missing) {
  if (!hasPresentField(obj, key)) {
    missing.push(key);
    return 99;
  }
  const v = obj[key];
  if (v !== -1 && v !== 0 && v !== 1) {
    missing.push(key);
    return 99;
  }
  return v;
}

function readRequiredIntField(obj, key, missing) {
  if (!hasPresentField(obj, key)) {
    missing.push(key);
    return -1;
  }
  const v = obj[key];
  if (!isSafeI32(v)) {
    missing.push(key);
    return -1;
  }
  return v;
}

/**
 * Evaluate a SLIDE/VOK handle envelope under the compiled .fungi K3 policy.
 * Fail-closed zero-trust rule (Slice 102): ZERO fail-open defaults. Every required
 * evidence field must be explicitly provided; any missing or malformed field withholds (0 UNKNOWN).
 */
export function evaluateSlideVokHandleEnvelope(envelope) {
  const policy = loadSecureMemoryHandlesPolicy();
  const ex = policy.exports;

  if (!envelope || typeof envelope !== "object" || envelope.schema !== SMH_SCHEMA_VERSION) {
    return Object.freeze({
      schema: SMH_SCHEMA_VERSION,
      backend: "slide-vok-bridge",
      k3: -1,
      reason: "ENVELOPE_SCHEMA_INVALID",
      liveRuntimeAuthorityGranted: false,
      policySha256: policy.sha256,
    });
  }
  if (envelope.op !== "alloc" && envelope.op !== "read" && envelope.op !== "write" && envelope.op !== "free") {
    return Object.freeze({
      schema: SMH_SCHEMA_VERSION,
      backend: "slide-vok-bridge",
      op: envelope.op ?? null,
      k3: -1,
      reason: "ENVELOPE_OP_INVALID",
      liveRuntimeAuthorityGranted: false,
      policySha256: policy.sha256,
    });
  }

  const missing = [];
  const evidence = readRequiredBinaryField(envelope, "evidence", missing);
  const handleTablePrivate = readRequiredBinaryField(envelope, "handleTablePrivate", missing);
  const policyVerified = readRequiredBinaryField(envelope, "policyVerified", missing);
  const secondaryAllocatorFlag = readRequiredBinaryField(envelope, "secondaryAllocatorFlag", missing);

  const trustedKeyConfigured = readRequiredBinaryField(envelope, "trustedKeyConfigured", missing);
  const selfKeySupplied = readRequiredBinaryField(envelope, "selfKeySupplied", missing);
  const sigPresent = readRequiredBinaryField(envelope, "sigPresent", missing);
  const sigValid = readRequiredBinaryField(envelope, "sigValid", missing);
  const programBound = readRequiredBinaryField(envelope, "programBound", missing);
  const expiredFlag = readRequiredBinaryField(envelope, "expiredFlag", missing);
  const futureSkewFlag = readRequiredBinaryField(envelope, "futureSkewFlag", missing);

  const revListPresent = readRequiredBinaryField(envelope, "revListPresent", missing);
  const revSigValid = readRequiredBinaryField(envelope, "revSigValid", missing);
  const revFresh = readRequiredBinaryField(envelope, "revFresh", missing);
  const revEpochMatches = readRequiredBinaryField(envelope, "revEpochMatches", missing);
  const revProgramBound = readRequiredBinaryField(envelope, "revProgramBound", missing);
  const revSeqMonotonic = readRequiredBinaryField(envelope, "revSeqMonotonic", missing);
  const grantRevoked = readRequiredBinaryField(envelope, "grantRevoked", missing);

  const sessionActive = readRequiredBinaryField(envelope, "sessionActive", missing);
  const sessionNonceValid = readRequiredBinaryField(envelope, "sessionNonceValid", missing);
  const sessionNonceReplayed = readRequiredBinaryField(envelope, "sessionNonceReplayed", missing);
  const grantSessionMatches = readRequiredBinaryField(envelope, "grantSessionMatches", missing);
  const revSessionMatches = readRequiredBinaryField(envelope, "revSessionMatches", missing);

  const callerMatchesOwner = readRequiredBinaryField(envelope, "callerMatchesOwner", missing);
  const grantPresent = readRequiredBinaryField(envelope, "grantPresent", missing);
  const grantFresh = readRequiredBinaryField(envelope, "grantFresh", missing);
  const permBitSatisfied = readRequiredBinaryField(envelope, "permBitSatisfied", missing);
  const effectAuth = readRequiredK3Field(envelope, "effectAuth", missing);

  let counterHi = 0;
  let counterLo = 0;
  let exhaustedFlag = -1;
  let requestedBytes = 0;
  let maxAllocBytes = 0;
  let liveSlots = 0;
  let maxSlots = 0;

  let slotPresent = -1;
  let slotState = -1;
  let handleIdMatches = -1;
  let ownerEpochMatches = -1;
  let offset = -1;
  let reqLen = -1;
  let allocLen = -1;
  let overflowFlag = -1;
  let wipeCompleted = -1;
  let readBackAllZero = -1;

  if (envelope.op === "alloc") {
    counterHi = readRequiredIntField(envelope, "counterHi", missing);
    counterLo = readRequiredIntField(envelope, "counterLo", missing);
    exhaustedFlag = readRequiredBinaryField(envelope, "exhaustedFlag", missing);
    requestedBytes = readRequiredIntField(envelope, "requestedBytes", missing);
    maxAllocBytes = readRequiredIntField(envelope, "maxAllocBytes", missing);
    liveSlots = readRequiredIntField(envelope, "liveSlots", missing);
    maxSlots = readRequiredIntField(envelope, "maxSlots", missing);
  } else if (envelope.op === "read" || envelope.op === "write") {
    slotPresent = readRequiredBinaryField(envelope, "slotPresent", missing);
    slotState = readRequiredIntField(envelope, "slotState", missing);
    handleIdMatches = readRequiredBinaryField(envelope, "handleIdMatches", missing);
    ownerEpochMatches = readRequiredBinaryField(envelope, "ownerEpochMatches", missing);
    offset = readRequiredIntField(envelope, "offset", missing);
    reqLen = readRequiredIntField(envelope, "reqLen", missing);
    allocLen = readRequiredIntField(envelope, "allocLen", missing);
    overflowFlag = readRequiredBinaryField(envelope, "overflowFlag", missing);
  } else if (envelope.op === "free") {
    slotPresent = readRequiredBinaryField(envelope, "slotPresent", missing);
    slotState = readRequiredIntField(envelope, "slotState", missing);
    handleIdMatches = readRequiredBinaryField(envelope, "handleIdMatches", missing);
    ownerEpochMatches = readRequiredBinaryField(envelope, "ownerEpochMatches", missing);
    wipeCompleted = readRequiredBinaryField(envelope, "wipeCompleted", missing);
    readBackAllZero = readRequiredBinaryField(envelope, "readBackAllZero", missing);
  }

  if (missing.length > 0) {
    return Object.freeze({
      schema: SMH_SCHEMA_VERSION,
      backend: "slide-vok-bridge",
      op: envelope.op,
      k3: 0,
      reason: "MISSING_ENVELOPE_EVIDENCE:" + missing[0],
      missingFields: Object.freeze(missing.slice()),
      liveRuntimeAuthorityGranted: false,
      policySha256: policy.sha256,
    });
  }

  const backendGate = ex.smhBackendAdapterGateK3(
    SMH_BACKEND.SLIDE_VOK_BRIDGE,
    handleTablePrivate,
    policyVerified,
    secondaryAllocatorFlag,
    evidence,
  );
  const signedGate = ex.smhSignedGrantGateK3(
    trustedKeyConfigured,
    selfKeySupplied,
    sigPresent,
    sigValid,
    programBound,
    expiredFlag,
    futureSkewFlag,
    evidence,
  );
  const revGate = ex.smhRevocationGateK3(
    revListPresent,
    revSigValid,
    revFresh,
    revEpochMatches,
    revProgramBound,
    revSeqMonotonic,
    grantRevoked,
    evidence,
  );
  const sessionGate = ex.smhSessionBindingGateK3(
    sessionActive,
    sessionNonceValid,
    sessionNonceReplayed,
    grantSessionMatches,
    revSessionMatches,
    evidence,
  );
  const grantGate = ex.smhGrantCheckK3(
    callerMatchesOwner,
    grantPresent,
    grantFresh,
    grantRevoked,
    permBitSatisfied,
    effectAuth,
    evidence,
  );
  const authGrantGate = ex.smhK3And(
    ex.smhAuthenticatedGrantGateK3(signedGate, revGate, grantGate, evidence),
    sessionGate,
  );

  let k3 = -1;
  if (envelope.op === "alloc") {
    const counterGate = ex.smhHandleCounter64GateK3(counterHi, counterLo, exhaustedFlag, evidence);
    k3 = ex.smhAllocAdmissionK3(
      counterGate,
      authGrantGate,
      backendGate,
      requestedBytes,
      maxAllocBytes,
      liveSlots,
      maxSlots,
      evidence,
    );
  } else if (envelope.op === "read" || envelope.op === "write") {
    const stateGate = ex.smhHandleStateGateK3(
      slotPresent,
      slotState,
      handleIdMatches,
      ownerEpochMatches,
      evidence,
    );
    const boundsGate = ex.smhBoundsCheckK3(offset, reqLen, allocLen, overflowFlag, evidence);
    k3 = ex.smhUseAdmissionK3(stateGate, authGrantGate, boundsGate, backendGate, evidence);
  } else if (envelope.op === "free") {
    const stateGate = ex.smhHandleStateGateK3(
      slotPresent,
      slotState,
      handleIdMatches,
      ownerEpochMatches,
      evidence,
    );
    const eraseGate = ex.smhFreeEraseGateK3(slotState, wipeCompleted, readBackAllZero, evidence);
    k3 = ex.smhFreeAdmissionK3(stateGate, authGrantGate, eraseGate, backendGate, evidence);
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
