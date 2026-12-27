import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign as cryptoSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  PINNED_NATIVE_AOT_BIN_URL,
  SMH_BACKEND,
  SMH_BINARY_AUTHORITY_PUBKEY_ENV,
  SMH_BINARY_ID,
  SMH_BINARY_MANIFEST_PATH_ENV,
  SMH_BINARY_MANIFEST_SCHEMA,
  SMH_EXPECTED_BINARY_VERSIONS,
  SMH_PERM,
  SMH_SCHEMA_VERSION,
  SMH_STATE,
  SMH_TRUSTED_PUBKEY_ENV,
  SMH_UNSAFE_TEST_HELPERS_ENV,
  SMH_WASM_PIN,
  SMH_WASM_URL,
  UNSAFE_TEST_ONLY_openSharedMemoryOwner,
  UNSAFE_TEST_ONLY_sendRawRustLines,
  canonicalBinaryManifestPayload,
  canonicalGrantPayload,
  verifySignedBinaryManifest,
  canonicalRevocationPayload,
  evaluateSlideVokHandleEnvelope,
  loadSecureMemoryHandlesPolicy,
  openSharedMemoryOwner,
  verifySignedGrantJs,
} from "../host/secure-memory-handles.mjs";
import { buildSecureMemoryHandles } from "../wasm/secure-memory-handles.mjs";
import { compile } from "../../core/tensor-plugin/wasm/build.mjs";
import { executeCraneliftNativeMemorySession } from "../host/native-aot-memory-bridge.mjs";
import { runCompilerPipeline } from "../../core/core-compiler/host/pipeline.mjs";
import { upgradeGirV1ToV2 } from "../../core/core-compiler/host/gir-v2.mjs";
import { PASSIVE_THERMAL_READING_SCHEMA, compileVerifiedGirV2ToNative, executeVerifiedNativeCapMemFlow, mintNativeVerifiedUnit, computeSensorKeyId, computePassiveThermalReadingPreimage, computePassiveThermalReadingDigest } from "../../core/native-aot-backend/host/index.mjs";

const FUNGI_SRC_URL = new URL("../src/secure-memory-handles.fungi", import.meta.url);
const HOST_SRC_URL = new URL("../host/secure-memory-handles.mjs", import.meta.url);
const GALERINA_CLI = fileURLToPath(new URL("../../../../galerina.mjs", import.meta.url));
const FUNGI_SRC_PATH = fileURLToPath(FUNGI_SRC_URL);

process.env[SMH_UNSAFE_TEST_HELPERS_ENV] = "1";

const OWNER_NATIVE_BIN_PATH = fileURLToPath(new URL(
  process.platform === "win32" ? "../native/target/release/galerina-memory-owner.exe" : "../native/target/release/galerina-memory-owner",
  import.meta.url,
));
const AOT_NATIVE_BIN_PATH = fileURLToPath(PINNED_NATIVE_AOT_BIN_URL);
const TEST_PLATFORM_ID = process.platform + "-" + process.arch;
const REAL_OWNER_BIN_SHA256 = createHash("sha256").update(readFileSync(OWNER_NATIVE_BIN_PATH)).digest("hex");
const REAL_AOT_BIN_SHA256 = createHash("sha256").update(readFileSync(AOT_NATIVE_BIN_PATH)).digest("hex");

function makeEphemeralBinaryAuthority() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const spkiDer = publicKey.export({ format: "der", type: "spki" });
  const rawPubHex = spkiDer.subarray(spkiDer.length - 32).toString("hex");
  return {
    publicKeyHex: rawPubHex,
    signManifest(overrides = {}) {
      const now = Date.now();
      const base = {
        schema: SMH_BINARY_MANIFEST_SCHEMA,
        manifestId: 1n,
        manifestEpoch: 1n,
        issuedAtMs: now - 1000,
        expiresAtMs: now + 3600000,
        binaries: [
          {
            binaryId: SMH_BINARY_ID.MEMORY_OWNER,
            platform: TEST_PLATFORM_ID,
            version: SMH_EXPECTED_BINARY_VERSIONS[SMH_BINARY_ID.MEMORY_OWNER],
            minVersion: SMH_EXPECTED_BINARY_VERSIONS[SMH_BINARY_ID.MEMORY_OWNER],
            sha256: REAL_OWNER_BIN_SHA256,
          },
          {
            binaryId: SMH_BINARY_ID.NATIVE_AOT,
            platform: TEST_PLATFORM_ID,
            version: SMH_EXPECTED_BINARY_VERSIONS[SMH_BINARY_ID.NATIVE_AOT],
            minVersion: SMH_EXPECTED_BINARY_VERSIONS[SMH_BINARY_ID.NATIVE_AOT],
            sha256: REAL_AOT_BIN_SHA256,
          },
        ],
        revokedHashes: [],
        revokedVersions: [],
        revokedBinaryIds: [],
        ...overrides,
      };
      const payload = canonicalBinaryManifestPayload(base);
      if (payload === null) throw new Error("TEST_MANIFEST_PAYLOAD_INVALID");
      const signatureHex = cryptoSign(null, Buffer.from(payload, "utf8"), privateKey).toString("hex");
      return {
        ...base,
        manifestId: base.manifestId.toString(),
        manifestEpoch: base.manifestEpoch.toString(),
        issuedAtMs: base.issuedAtMs.toString(),
        expiresAtMs: base.expiresAtMs.toString(),
        signatureHex,
      };
    },
  };
}

const SUITE_EPHEMERAL_BIN_AUTH = makeEphemeralBinaryAuthority();
const SUITE_MANIFEST_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-s107-manifest-"));
const SUITE_MANIFEST_PATH = path.join(SUITE_MANIFEST_DIR, "signed-binary-manifest.json");
fs.writeFileSync(SUITE_MANIFEST_PATH, JSON.stringify(SUITE_EPHEMERAL_BIN_AUTH.signManifest(), null, 2), "utf8");
process.env[SMH_BINARY_AUTHORITY_PUBKEY_ENV] = SUITE_EPHEMERAL_BIN_AUTH.publicKeyHex;
process.env[SMH_BINARY_MANIFEST_PATH_ENV] = SUITE_MANIFEST_PATH;
process.on("exit", () => {
  try { fs.rmSync(SUITE_MANIFEST_DIR, { recursive: true, force: true }); } catch {}
});

const PROG_A = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const PROG_B = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

function makeEphemeralAuthority() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const spkiDer = publicKey.export({ format: "der", type: "spki" });
  const rawPubHex = spkiDer.subarray(spkiDer.length - 32).toString("hex");
  return {
    publicKeyHex: rawPubHex,
    signGrant(sessionNonce, overrides = {}) {
      const now = Date.now();
      const base = {
        sessionNonce,
        grantId: 1n,
        callerId: 101n,
        permMask: SMH_PERM.READ | SMH_PERM.WRITE | SMH_PERM.FREE | SMH_PERM.SCRUB_ON_FREE,
        grantEpoch: 7n,
        programDigest: PROG_A,
        issuedAtMs: now - 1000,
        expiresAtMs: now + 60000,
        effectAuth: 1,
        evidence: true,
        ...overrides,
      };
      const payload = canonicalGrantPayload(base);
      const sigHex = cryptoSign(null, Buffer.from(payload, "utf8"), privateKey).toString("hex");
      return { ...base, signatureHex: sigHex };
    },
    signRevocation(sessionNonce, overrides = {}) {
      const now = Date.now();
      const base = {
        sessionNonce,
        revocationSeq: 1n,
        revocationEpoch: 7n,
        programDigest: PROG_A,
        issuedAtMs: now - 1000,
        expiresAtMs: now + 60000,
        revokedGrantIds: [],
        evidence: true,
        ...overrides,
      };
      const payload = canonicalRevocationPayload(base);
      const sigHex = cryptoSign(null, Buffer.from(payload, "utf8"), privateKey).toString("hex");
      return { ...base, signatureHex: sigHex };
    },
  };
}

function makeCompleteEnvelope(op) {
  const base = {
    schema: SMH_SCHEMA_VERSION,
    op,
    evidence: 1,
    handleTablePrivate: 1,
    policyVerified: 1,
    secondaryAllocatorFlag: 0,
    trustedKeyConfigured: 1,
    selfKeySupplied: 0,
    sigPresent: 1,
    sigValid: 1,
    programBound: 1,
    expiredFlag: 0,
    futureSkewFlag: 0,
    revListPresent: 1,
    revSigValid: 1,
    revFresh: 1,
    revEpochMatches: 1,
    revProgramBound: 1,
    revSeqMonotonic: 1,
    grantRevoked: 0,
    sessionActive: 1,
    sessionNonceValid: 1,
    sessionNonceReplayed: 0,
    grantSessionMatches: 1,
    revSessionMatches: 1,
    callerMatchesOwner: 1,
    grantPresent: 1,
    grantFresh: 1,
    permBitSatisfied: 1,
    effectAuth: 1,
  };
  if (op === "alloc") {
    return {
      ...base,
      counterHi: 0,
      counterLo: 1,
      exhaustedFlag: 0,
      requestedBytes: 16,
      maxAllocBytes: 4096,
      liveSlots: 0,
      maxSlots: 16,
    };
  }
  if (op === "read" || op === "write") {
    return {
      ...base,
      slotPresent: 1,
      slotState: SMH_STATE.LIVE,
      handleIdMatches: 1,
      ownerEpochMatches: 1,
      offset: 0,
      reqLen: 8,
      allocLen: 16,
      overflowFlag: 0,
    };
  }
  return {
    ...base,
    slotPresent: 1,
    slotState: SMH_STATE.LIVE,
    handleIdMatches: 1,
    ownerEpochMatches: 1,
    wipeCompleted: 1,
    readBackAllZero: 1,
  };
}

test("1. Pinned zero-import .fungi WASM is byte-identical x2 and passes --strict-types --strict-governance with 0 errors / 0 warnings", async () => {
  const disk = readFileSync(SMH_WASM_URL);
  const built1 = await buildSecureMemoryHandles();
  const built2 = await buildSecureMemoryHandles();
  assert.deepEqual(built1, disk);
  assert.deepEqual(built2, disk);

  const policy = loadSecureMemoryHandlesPolicy();
  assert.equal(policy.size, SMH_WASM_PIN.size);
  assert.equal(policy.sha256, SMH_WASM_PIN.sha256);
  assert.equal(policy.imports, 0);

  const chk = spawnSync(process.execPath, [GALERINA_CLI, "check", FUNGI_SRC_PATH, "--strict-types", "--strict-governance"], {
    encoding: "utf8",
    windowsHide: true,
  });
  assert.equal(chk.status, 0, chk.stdout + chk.stderr);
  assert.equal(chk.stdout.includes("0 errors, 0 governance warnings"), true, chk.stdout);
});

test("2. K3 lattice laws + Slice 101 session-binding and precheck-dispatch gates", () => {
  const { exports: ex } = loadSecureMemoryHandlesPolicy();
  for (const a of [-1, 0, 1]) {
    for (const b of [-1, 0, 1]) {
      assert.equal(ex.smhK3And(a, b), a === -1 || b === -1 ? -1 : a === 0 || b === 0 ? 0 : 1);
    }
  }
  assert.equal(ex.smhSessionBindingGateK3(1, 1, 0, 1, 1, 1), 1);
  assert.equal(ex.smhSessionBindingGateK3(1, 1, 1, 1, 1, 1), -1);
  assert.equal(ex.smhSessionBindingGateK3(1, 1, 0, 0, 1, 1), -1);
  assert.equal(ex.smhSessionBindingGateK3(1, 1, 0, 1, 0, 1), -1);
  assert.equal(ex.smhSessionBindingGateK3(1, 1, 0, 1, 1, 0), 0);

  assert.equal(ex.smhPrecheckDispatchGateK3(1, 1, 1), 1);
  assert.equal(ex.smhPrecheckDispatchGateK3(0, 0, 1), 0);
  assert.equal(ex.smhPrecheckDispatchGateK3(-1, 0, 1), -1);
  assert.equal(ex.smhPrecheckDispatchGateK3(0, 1, 1), -1);
  assert.equal(ex.smhPrecheckDispatchGateK3(-1, 1, 1), -1);
});

test("3. ONE shared persistent Rust owner serves rust-owner, wasm-hybrid, and slide-vok-bridge with owner-generated OS-CSPRNG nonces & per-session erasure", async () => {
  const auth = makeEphemeralAuthority();
  const owner = await UNSAFE_TEST_ONLY_openSharedMemoryOwner({
    ownerEpoch: 7n,
    maxAllocBytes: 4096,
    maxSlots: 16,
    programDigest: PROG_A,
    trustedAuthorityPubkeyHex: auth.publicKeyHex,
  });
  try {
    const backends = ["rust-owner", "wasm-hybrid", "slide-vok-bridge"];
    const seenNonces = [];
    for (let i = 0; i < backends.length; i += 1) {
      const out = await owner.runSession({
        backend: backends[i],
        buildCommands(nonce) {
          const rev = auth.signRevocation(nonce, { revocationSeq: BigInt(i + 1) });
          const g = auth.signGrant(nonce, { grantId: BigInt(10 + i) });
          return [
            { op: "revoke_sync", revocation: rev },
            { op: "alloc", bytes: 16, grant: g },
            { op: "write", handleId: String(i + 1), handleEpoch: "7", offset: 0, dataHex: "cafebabe", grant: g },
            { op: "read", handleId: String(i + 1), handleEpoch: "7", offset: 0, reqLen: 4, grant: g },
          ];
        },
      });
      assert.equal(out.singleOwner, "rust-owner");
      assert.equal(out.backend, backends[i]);
      assert.equal(typeof out.sessionNonce, "string");
      assert.equal(out.sessionNonce.length, 32);
      assert.equal(seenNonces.includes(out.sessionNonce), false);
      seenNonces.push(out.sessionNonce);
      assert.equal(out.results[1].handle_id, String(i + 1));
      assert.equal(out.results[3].data_hex, "cafebabe");
      assert.equal(out.sessionCleanup.erased_bytes, 16);
      assert.equal(out.sessionCleanup.erase_verified, true);
    }
    const st = await owner.stats();
    assert.equal(st.live_slots, 0);
    assert.equal(st.sessions_started, 3);
    assert.equal(st.total_ops_executed, 12);
    assert.equal(st.revocation_seq, 3);
    assert.equal(st.handle_table_private, true);
    assert.equal(st.single_owner_enforced, true);
  } finally {
    await owner.shutdown();
  }
});

test("4. Cross-session replay of signed grant and older revocation list are refused under owner-generated nonces", async () => {
  const auth = makeEphemeralAuthority();
  const owner = await UNSAFE_TEST_ONLY_openSharedMemoryOwner({
    ownerEpoch: 7n,
    maxAllocBytes: 4096,
    maxSlots: 16,
    programDigest: PROG_A,
    trustedAuthorityPubkeyHex: auth.publicKeyHex,
  });
  try {
    let g1 = null;
    let rev1Seq2 = null;
    const s1 = await owner.runSession({
      backend: "wasm-hybrid",
      buildCommands(n1) {
        g1 = auth.signGrant(n1, { grantId: 500n });
        const rev1Seq1 = auth.signRevocation(n1, { revocationSeq: 1n, revokedGrantIds: [] });
        rev1Seq2 = auth.signRevocation(n1, { revocationSeq: 2n, revokedGrantIds: [500n] });
        return [
          { op: "revoke_sync", revocation: rev1Seq1 },
          { op: "alloc", bytes: 16, grant: g1 },
          { op: "revoke_sync", revocation: rev1Seq2 },
          { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: g1 },
        ];
      },
    });
    assert.equal(s1.results[1].k3, 1);
    assert.equal(s1.results[3].k3, -1);
    assert.equal(s1.results[3].reason, "GRANT_REVOKED");
    assert.equal(s1.results[3].rust_executed, false);

    // Caller-supplied replay of Session 1's nonce is refused outright!
    await assert.rejects(
      () => owner.runSession({ backend: "rust-owner", sessionNonce: s1.sessionNonce, commands: [] }),
      /SMH_CALLER_SUPPLIED_SESSION_NONCE_REFUSED/,
    );

    // Session 2 on SAME shared owner gets a fresh OS-CSPRNG nonce:
    const s2 = await owner.runSession({
      backend: "rust-owner",
      buildCommands(n2) {
        assert.notEqual(n2, s1.sessionNonce);
        const oldRevSeq1ForN2 = auth.signRevocation(n2, { revocationSeq: 1n, revokedGrantIds: [] });
        const validRevSeq2ForN2 = auth.signRevocation(n2, { revocationSeq: 2n, revokedGrantIds: [500n] });
        const g2 = auth.signGrant(n2, { grantId: 501n });
        return [
          { op: "revoke_sync", revocation: rev1Seq2 },
          { op: "revoke_sync", revocation: oldRevSeq1ForN2 },
          { op: "revoke_sync", revocation: validRevSeq2ForN2 },
          { op: "alloc", bytes: 16, grant: g1 },
          { op: "alloc", bytes: 16, grant: g2 },
        ];
      },
    });
    assert.equal(s2.results[0].reason, "REVOCATION_SESSION_MISMATCH");
    assert.equal(s2.results[0].rust_executed, false);
    assert.equal(s2.results[1].reason, "REVOCATION_SEQ_ROLLBACK");
    assert.equal(s2.results[1].rust_executed, false);
    assert.equal(s2.results[2].k3, 1);
    assert.equal(s2.results[3].reason, "GRANT_SESSION_MISMATCH");
    assert.equal(s2.results[3].rust_executed, false);
    assert.equal(s2.results[4].k3, 1);
    assert.equal(s2.results[4].handle_id, "2");
  } finally {
    await owner.shutdown();
  }
});

test("5. JS precheck short-circuits fail-closed: Rust NEVER executes operations that JS refused", async () => {
  const auth = makeEphemeralAuthority();
  const rogue = makeEphemeralAuthority();
  const now = Date.now();
  const owner = await UNSAFE_TEST_ONLY_openSharedMemoryOwner({
    ownerEpoch: 7n,
    maxAllocBytes: 4096,
    maxSlots: 16,
    programDigest: PROG_A,
    trustedAuthorityPubkeyHex: auth.publicKeyHex,
  });
  try {
    const out = await owner.runSession({
      backend: "rust-owner",
      buildCommands(nonce) {
        const valid = auth.signGrant(nonce, { grantId: 100n });
        const unsigned = { ...valid, signatureHex: "" };
        const forged = rogue.signGrant(nonce, { grantId: 101n });
        const selfPub = { ...valid, pubkeyHex: rogue.publicKeyHex };
        const wrongProg = auth.signGrant(nonce, { grantId: 102n, programDigest: PROG_B });
        const expired = auth.signGrant(nonce, { grantId: 103n, issuedAtMs: now - 120000, expiresAtMs: now - 1000 });
        return [
          { op: "revoke_sync", revocation: auth.signRevocation(nonce) },
          { op: "alloc", bytes: 16, grant: valid },
          { op: "stats" },
          { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: unsigned },
          { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: forged },
          { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: selfPub },
          { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: wrongProg },
          { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: expired },
          { op: "stats" },
        ];
      },
    });
    const opsBefore = out.results[2].total_ops_executed;
    const opsAfter = out.results[8].total_ops_executed;
    assert.equal(opsBefore, 2);
    assert.equal(opsAfter, 2);
    for (let i = 3; i <= 7; i += 1) {
      assert.equal(out.results[i].k3, -1);
      assert.equal(out.results[i].rust_executed, false);
    }
  } finally {
    await owner.shutdown();
  }
});

test("6. Production openSharedMemoryOwner rejects overrides, enforces single active owner per process, and withholds when env key is unset", async () => {
  const auth = makeEphemeralAuthority();
  for (const [k, v] of [
    ["trustedAuthorityPubkeyHex", auth.publicKeyHex],
    ["nativeBinaryPath", "/tmp/fake"],
    ["policyOverride", {}],
    ["initialHandleId", 10n],
    ["maxHandleId", 20n],
  ]) {
    await assert.rejects(
      () => openSharedMemoryOwner({ programDigest: PROG_A, [k]: v }),
      /SMH_PRODUCTION_OVERRIDE_FORBIDDEN/,
    );
  }

  const prevEnv = process.env[SMH_TRUSTED_PUBKEY_ENV];
  delete process.env[SMH_TRUSTED_PUBKEY_ENV];
  try {
    const prodOwner = await openSharedMemoryOwner({ ownerEpoch: 7n, programDigest: PROG_A });
    try {
      // Second concurrent production openSharedMemoryOwner call MUST be refused!
      await assert.rejects(
        () => openSharedMemoryOwner({ ownerEpoch: 7n, programDigest: PROG_A }),
        /SMH_SINGLE_OWNER_ALREADY_ACTIVE/,
      );

      const out = await prodOwner.runSession({
        backend: "rust-owner",
        buildCommands(nonce) {
          return [{ op: "alloc", bytes: 16, grant: auth.signGrant(nonce) }];
        },
      });
      assert.equal(out.results[0].k3, 0);
      assert.equal(out.results[0].reason, "TRUSTED_KEY_UNCONFIGURED");
      assert.equal(out.results[0].rust_executed, false);
    } finally {
      await prodOwner.shutdown();
    }

    // After explicit shutdown(), reopening a single production owner succeeds cleanly
    const reopened = await openSharedMemoryOwner({ ownerEpoch: 8n, programDigest: PROG_A });
    await reopened.shutdown();
  } finally {
    if (prevEnv !== undefined) process.env[SMH_TRUSTED_PUBKEY_ENV] = prevEnv;
  }
});

test("7. Direct Rust binary independently refuses stdin pubkey, caller-supplied session nonce, forged grants, and revocation rollback", () => {
  const auth = makeEphemeralAuthority();
  const rogue = makeEphemeralAuthority();

  // Stdin pubkey in INIT refused
  const rInit = UNSAFE_TEST_ONLY_sendRawRustLines({
    lines: [["INIT", "7", "1", "100", "4096", "8", PROG_A, rogue.publicKeyHex].join("\t")],
  });
  assert.equal(rInit.responses[0].k3, -1);
  assert.equal(rInit.responses[0].reason, "INIT_PUBKEY_IN_STDIN_REFUSED");

  // Direct Rust refuses caller-supplied BEGIN_SESSION <nonce> and generates its own OS-CSPRNG nonce on BEGIN_SESSION
  const rBegin = UNSAFE_TEST_ONLY_sendRawRustLines({
    trustedAuthorityPubkeyHex: auth.publicKeyHex,
    lines: [
      ["INIT", "7", "1", "100", "4096", "8", PROG_A].join("\t"),
      ["BEGIN_SESSION", "11111111111111111111111111111111"].join("\t"),
      "BEGIN_SESSION",
      "SHUTDOWN",
    ],
  });
  assert.equal(rBegin.responses[1].k3, -1);
  assert.equal(rBegin.responses[1].reason, "CALLER_SUPPLIED_SESSION_NONCE_REFUSED");
  assert.equal(rBegin.responses[2].k3, 1);
  assert.equal(typeof rBegin.responses[2].session_nonce, "string");
  assert.equal(rBegin.responses[2].session_nonce.length, 32);

  // Two separate restarted Rust owners generate distinct OS-CSPRNG nonces (preventing restart replay!)
  const rRestart = UNSAFE_TEST_ONLY_sendRawRustLines({
    trustedAuthorityPubkeyHex: auth.publicKeyHex,
    lines: [
      ["INIT", "7", "1", "100", "4096", "8", PROG_A].join("\t"),
      "BEGIN_SESSION",
      "SHUTDOWN",
    ],
  });
  assert.equal(rRestart.responses[1].k3, 1);
  assert.notEqual(rRestart.responses[1].session_nonce, rBegin.responses[2].session_nonce);
});

test("8. Non-wrapping 64-bit monotonic handles refuse exhaustion at u64::MAX", async () => {
  const auth = makeEphemeralAuthority();
  const u64Max = (1n << 64n) - 1n;
  const owner = await UNSAFE_TEST_ONLY_openSharedMemoryOwner({
    ownerEpoch: 7n,
    initialHandleId: u64Max - 1n,
    maxHandleId: u64Max,
    maxAllocBytes: 4096,
    maxSlots: 8,
    programDigest: PROG_A,
    trustedAuthorityPubkeyHex: auth.publicKeyHex,
  });
  try {
    const out = await owner.runSession({
      backend: "rust-owner",
      buildCommands(nonce) {
        const g = auth.signGrant(nonce, { grantId: 10n });
        return [
          { op: "revoke_sync", revocation: auth.signRevocation(nonce) },
          { op: "alloc", bytes: 16, grant: g },
          { op: "alloc", bytes: 16, grant: g },
          { op: "alloc", bytes: 16, grant: g },
        ];
      },
    });
    assert.equal(out.results[1].handle_id, (u64Max - 1n).toString());
    assert.equal(out.results[2].handle_id, u64Max.toString());
    assert.equal(out.results[3].k3, -1);
    assert.equal(out.results[3].reason, "HANDLE_COUNTER_EXHAUSTED");
  } finally {
    await owner.shutdown();
  }
});

test("9. Bounds, stale/freed handles, secondary allocator refusal, and SLIDE/VOK envelope (zero live runtime authority)", async () => {
  const auth = makeEphemeralAuthority();
  const owner = await UNSAFE_TEST_ONLY_openSharedMemoryOwner({
    ownerEpoch: 7n,
    maxAllocBytes: 64,
    maxSlots: 4,
    programDigest: PROG_A,
    trustedAuthorityPubkeyHex: auth.publicKeyHex,
  });
  try {
    await assert.rejects(
      () => owner.runSession({ backend: "wasm-hybrid", secondaryAllocator: true, commands: [] }),
      /SMH_SINGLE_OWNER_GATE_REFUSED/,
    );
    const out = await owner.runSession({
      backend: "wasm-hybrid",
      buildCommands(nonce) {
        const g = auth.signGrant(nonce, { grantId: 700n });
        return [
          { op: "revoke_sync", revocation: auth.signRevocation(nonce) },
          { op: "alloc", bytes: 8, grant: g },
          { op: "write", handleId: "1", handleEpoch: "7", offset: 5, dataHex: "deadbeef", grant: g },
          { op: "free", handleId: "1", handleEpoch: "7", grant: g },
          { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: g },
        ];
      },
    });
    assert.equal(out.results[2].reason, "BOUNDS_OUT_OF_RANGE");
    assert.equal(out.results[3].erase_verified, true);
    assert.equal(out.results[4].reason, "HANDLE_ALREADY_FREED");
  } finally {
    await owner.shutdown();
  }

  const envOk = evaluateSlideVokHandleEnvelope(makeCompleteEnvelope("read"));
  assert.equal(envOk.k3, 1);
  assert.equal(envOk.liveRuntimeAuthorityGranted, false);
  assert.equal(
    verifySignedGrantJs(
      auth.signGrant("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"),
      auth.publicKeyHex,
      PROG_A,
      7n,
      "00000000000000000000000000000000",
    ).reason,
    "GRANT_SESSION_MISMATCH",
  );
});

test("10. Slice 102: evaluateSlideVokHandleEnvelope has ZERO fail-open defaults — omitting ANY required field withholds (0 UNKNOWN)", () => {
  for (const op of ["alloc", "read", "write", "free"]) {
    const full = makeCompleteEnvelope(op);
    assert.equal(evaluateSlideVokHandleEnvelope(full).k3, 1, "complete " + op + " envelope must ALLOW (+1)");

    const keys = Object.keys(full).filter(k => k !== "schema" && k !== "op");
    assert.equal(keys.length >= 34, true, "expected >=34 required evidence fields for " + op);
    for (const omitted of keys) {
      const partial = { ...full };
      delete partial[omitted];
      const res = evaluateSlideVokHandleEnvelope(partial);
      assert.equal(res.k3, 0, op + " missing '" + omitted + "' must withhold (0 UNKNOWN), got " + res.k3);
      assert.equal(res.reason, "MISSING_ENVELOPE_EVIDENCE:" + omitted);
      assert.equal(res.liveRuntimeAuthorityGranted, false);
    }
  }
  // Explicit deny flags still return -1 DENY when all evidence is present
  assert.equal(evaluateSlideVokHandleEnvelope({ ...makeCompleteEnvelope("read"), sessionNonceReplayed: 1 }).k3, -1);
  assert.equal(evaluateSlideVokHandleEnvelope({ ...makeCompleteEnvelope("read"), secondaryAllocatorFlag: 1 }).k3, -1);
  assert.equal(evaluateSlideVokHandleEnvelope({ ...makeCompleteEnvelope("read"), grantRevoked: 1 }).k3, -1);
  assert.equal(evaluateSlideVokHandleEnvelope({ ...makeCompleteEnvelope("read"), overflowFlag: 1 }).k3, -1);
  assert.equal(evaluateSlideVokHandleEnvelope({ ...makeCompleteEnvelope("alloc"), exhaustedFlag: 1 }).k3, -1);
});

test("11. Host adapter static hygiene: 0 JS regexes, 0 Set/Map, 0 legacy-TS imports", () => {
  const src = readFileSync(HOST_SRC_URL, "utf8");
  assert.equal(src.includes("new RegExp"), false);
  assert.equal(src.includes("new Set("), false);
  assert.equal(src.includes("new Map("), false);
  assert.equal(src.includes("packages-ts"), false);
  assert.equal(src.includes("archive-ts-packages"), false);
  const lines = src.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith("//")) continue;
    assert.equal(trimmed.includes(".match(/"), false);
    assert.equal(trimmed.includes(".test(/"), false);
    assert.equal(trimmed.includes(".replace(/"), false);
  }
});

test("12. Live-recompiled .fungi WASM policy mutation suite kills 14/14 security mutants", async () => {
  const baseSrc = readFileSync(FUNGI_SRC_URL, "utf8");
  const mutants = [
    { name: "M1_counter_exhaustion_bypass", from: "if exhaustedFlag == 1 { return -1 }", to: "if exhaustedFlag == 1 { return 1 }", check(ex) { assert.equal(ex.smhHandleCounter64GateK3(1, 1, 1, 1), -1); } },
    { name: "M2_self_supplied_pubkey_bypass", from: "if selfKeySupplied == 1 { return -1 }", to: "if selfKeySupplied == 1 { return 1 }", check(ex) { assert.equal(ex.smhSignedGrantGateK3(1, 1, 1, 1, 1, 0, 0, 1), -1); } },
    { name: "M3_unsigned_grant_bypass", from: "if sigPresent == 0 { return -1 }", to: "if sigPresent == 0 { return 1 }", check(ex) { assert.equal(ex.smhSignedGrantGateK3(1, 0, 0, 1, 1, 0, 0, 1), -1); } },
    { name: "M4_forged_sig_bypass", from: "if sigValid == 0 { return -1 }", to: "if sigValid == 0 { return 1 }", check(ex) { assert.equal(ex.smhSignedGrantGateK3(1, 0, 1, 0, 1, 0, 0, 1), -1); } },
    { name: "M5_expired_grant_bypass", from: "if expiredFlag == 1 { return -1 }", to: "if expiredFlag == 1 { return 1 }", check(ex) { assert.equal(ex.smhSignedGrantGateK3(1, 0, 1, 1, 1, 1, 0, 1), -1); } },
    { name: "M6_revocation_rollback_bypass", from: "if revSeqMonotonic == 0 { return -1 }", to: "if revSeqMonotonic == 0 { return 1 }", check(ex) { assert.equal(ex.smhRevocationGateK3(1, 1, 1, 1, 1, 0, 0, 1), -1); } },
    { name: "M7_missing_revocation_bypass", from: "if revListPresent == 0 { return 0 }", to: "if revListPresent == 0 { return 1 }", check(ex) { assert.equal(ex.smhRevocationGateK3(0, 1, 1, 1, 1, 1, 0, 1), 0); } },
    { name: "M8_bounds_oob_bypass", from: "if offset > maxOffset { return -1 }", to: "if offset > maxOffset { return 1 }", check(ex) { assert.equal(ex.smhBoundsCheckK3(5, 4, 8, 0, 1), -1); } },
    { name: "M9_freed_handle_uaf_bypass", from: "2 => return -1", to: "2 => return 1", check(ex) { assert.equal(ex.smhHandleStateGateK3(1, SMH_STATE.FREED_SCRUBBED, 1, 1, 1), -1); } },
    { name: "M10_erase_readback_bypass", from: "if readBackAllZero != 1 { return -1 }", to: "if readBackAllZero != 1 { return 1 }", check(ex) { assert.equal(ex.smhFreeEraseGateK3(SMH_STATE.LIVE, 1, 0, 1), -1); } },
    { name: "M11_secondary_allocator_bypass", from: "if secondaryAllocatorFlag == 1 { return -1 }", to: "if secondaryAllocatorFlag == 1 { return 1 }", check(ex) { assert.equal(ex.smhBackendAdapterGateK3(SMH_BACKEND.WASM_HYBRID, 1, 1, 1, 1), -1); } },
    { name: "M12_k3_deny_dominance_flip", from: "if b == -1 { return -1 }", to: "if b == -1 { return 1 }", check(ex) { assert.equal(ex.smhK3And(1, -1), -1); } },
    { name: "M13_session_nonce_replay_bypass", from: "if sessionNonceReplayed == 1 { return -1 }", to: "if sessionNonceReplayed == 1 { return 1 }", check(ex) { assert.equal(ex.smhSessionBindingGateK3(1, 1, 1, 1, 1, 1), -1); } },
    { name: "M14_js_refused_rust_dispatch_bypass", from: "if rustDispatchAttempted == 1 { return -1 }", to: "if rustDispatchAttempted == 1 { return 1 }", check(ex) { assert.equal(ex.smhPrecheckDispatchGateK3(-1, 1, 1), -1); } },
  ];

  let killed = 0;
  for (const m of mutants) {
    assert.equal(baseSrc.includes(m.from), true, "pattern missing for " + m.name);
    const mutatedSrc = baseSrc.replace(m.from, m.to);
    const compiled = await compile(mutatedSrc, m.name + ".fungi");
    const pol = loadSecureMemoryHandlesPolicy(compiled.wasm);
    let survived = false;
    try {
      m.check(pol.exports);
      survived = true;
    } catch {
      killed += 1;
    }
    assert.equal(survived, false, "MUTANT SURVIVED: " + m.name);
  }
  assert.equal(killed, mutants.length);
});

test("13. Full production flow: openSharedMemoryOwner + env pubkey + Rust-issued OS-CSPRNG nonce + authority signs for nonce + erasure on normal & exception exit", async () => {
  const auth = makeEphemeralAuthority();
  const prevEnv = process.env[SMH_TRUSTED_PUBKEY_ENV];
  process.env[SMH_TRUSTED_PUBKEY_ENV] = auth.publicKeyHex;
  try {
    const prodOwner = await openSharedMemoryOwner({
      ownerEpoch: 11n,
      maxAllocBytes: 4096,
      maxSlots: 16,
      programDigest: PROG_A,
    });
    try {
      // (a) Normal production flow: Rust owner starts session -> returns fresh OS-CSPRNG nonce ->
      //     authority signs revocation + grant bound to THAT nonce -> alloc/write/read -> END_SESSION erases
      let issuedNonce1 = null;
      const s1 = await prodOwner.runSession({
        backend: "rust-owner",
        buildCommands(ownerNonce) {
          issuedNonce1 = ownerNonce;
          const rev = auth.signRevocation(ownerNonce, { revocationSeq: 1n, revocationEpoch: 11n });
          const grant = auth.signGrant(ownerNonce, { grantId: 9001n, grantEpoch: 11n });
          return [
            { op: "revoke_sync", revocation: rev },
            { op: "alloc", bytes: 32, grant },
            { op: "write", handleId: "1", handleEpoch: "11", offset: 0, dataHex: "0102030405060708", grant },
            { op: "read", handleId: "1", handleEpoch: "11", offset: 0, reqLen: 8, grant },
          ];
        },
      });
      assert.equal(typeof issuedNonce1, "string");
      assert.equal(issuedNonce1.length, 32);
      assert.equal(s1.sessionNonce, issuedNonce1);
      assert.equal(s1.results[1].k3, 1);
      assert.equal(s1.results[3].data_hex, "0102030405060708");
      assert.equal(s1.sessionCleanup.erased_bytes, 32);
      assert.equal(s1.sessionCleanup.erase_verified, true);

      // (b) Exception exit: even when buildCommands throws, finally closes session cleanly and leaves 0 live slots
      await assert.rejects(
        () => prodOwner.runSession({
          backend: "wasm-hybrid",
          buildCommands(ownerNonce) {
            assert.notEqual(ownerNonce, issuedNonce1);
            throw new Error("SIMULATED_AUTHORITY_FAILURE");
          },
        }),
        /SIMULATED_AUTHORITY_FAILURE/,
      );
      const st = await prodOwner.stats();
      assert.equal(st.live_slots, 0);
      assert.equal(st.sessions_started, 2);
      assert.equal(st.trusted_key_configured, true);
    } finally {
      await prodOwner.shutdown();
    }
  } finally {
    if (prevEnv !== undefined) process.env[SMH_TRUSTED_PUBKEY_ENV] = prevEnv;
    else delete process.env[SMH_TRUSTED_PUBKEY_ENV];
  }
});

test("14. Runtime restriction: UNSAFE_TEST_ONLY_* helpers are refused by default and always refused when NODE_ENV=production", async () => {
  const prevAllow = process.env[SMH_UNSAFE_TEST_HELPERS_ENV];
  const prevNodeEnv = process.env.NODE_ENV;
  try {
    // Without explicit test env flag -> refused
    delete process.env[SMH_UNSAFE_TEST_HELPERS_ENV];
    delete process.env.NODE_ENV;
    await assert.rejects(
      () => UNSAFE_TEST_ONLY_openSharedMemoryOwner({ programDigest: PROG_A }),
      /SMH_UNSAFE_TEST_HELPER_REQUIRES_EXPLICIT_TEST_ENV/,
    );
    assert.throws(
      () => UNSAFE_TEST_ONLY_sendRawRustLines({ lines: ["SHUTDOWN"] }),
      /SMH_UNSAFE_TEST_HELPER_REQUIRES_EXPLICIT_TEST_ENV/,
    );

    // Under NODE_ENV=production -> ALWAYS refused even if test env flag is set!
    process.env[SMH_UNSAFE_TEST_HELPERS_ENV] = "1";
    process.env.NODE_ENV = "production";
    await assert.rejects(
      () => UNSAFE_TEST_ONLY_openSharedMemoryOwner({ programDigest: PROG_A }),
      /SMH_UNSAFE_TEST_HELPER_FORBIDDEN_IN_PRODUCTION/,
    );
    assert.throws(
      () => UNSAFE_TEST_ONLY_sendRawRustLines({ lines: ["SHUTDOWN"] }),
      /SMH_UNSAFE_TEST_HELPER_FORBIDDEN_IN_PRODUCTION/,
    );
  } finally {
    if (prevAllow !== undefined) process.env[SMH_UNSAFE_TEST_HELPERS_ENV] = prevAllow;
    else delete process.env[SMH_UNSAFE_TEST_HELPERS_ENV];
    if (prevNodeEnv !== undefined) process.env.NODE_ENV = prevNodeEnv;
    else delete process.env.NODE_ENV;
  }
});

test("15. Slice 102: Cranelift native AOT connects to the single shared Rust MemoryOwner for CapPtr/SecretBuf ops with erasure on normal & mid-session error exit", async () => {
  // Compile a real .fungi flow -> GIR v2 -> verified Cranelift native AOT unit
  const fungiSrc = [
    "@version 1",
    "",
    "pure flow computeSecretBufBytes(n: Int) -> Int",
    "contract {",
    '  intent { "Compute bounded SecretBuf allocation size for CapPtr." }',
    "  effects {}",
    "}",
    "{",
    "  if n <= 0 { return 16 } else { return n * 2 }",
    "}",
  ].join("\n");
  const pipeOut = await runCompilerPipeline(fungiSrc, { file: "cap_secretbuf.fungi", target: "gir" });
  assert.equal(pipeOut.ok, true);
  const girV2 = upgradeGirV1ToV2(pipeOut.gir);
  const verifiedUnit = mintNativeVerifiedUnit(girV2, "cranelift-aot");
  const preCompiled = compileVerifiedGirV2ToNative({
    girV2,
    ast: pipeOut.ast,
    flowName: "computeSecretBufBytes",
    verifiedUnit,
  });
  assert.equal(preCompiled.ok, true, String(preCompiled.error));
  assert.equal(preCompiled.verdict, 1);
  const nativeDigest = preCompiled.codeSha256;

  // Ephemeral thermal sensor key + authority key (production openSharedMemoryOwner via env!)
  const sensorKeys = generateKeyPairSync("ed25519");
  const makeThermal = tag => {
    const base = {
      schema: PASSIVE_THERMAL_READING_SCHEMA,
      device_class: "cpu",
      source: "linux-sysfs-thermal",
      temp_tenths_c: 510,
      sensor_age_ms: 100,
      sampled_at_ms: Date.now(),
      max_sensor_age_ms: 5000,
      pause_tenths_c: 750,
      hard_stop_tenths_c: 900,
      nonce: "s102-thermal-" + tag,
      sensor_key_id: computeSensorKeyId(sensorKeys.publicKey),
    };
    const preimage = computePassiveThermalReadingPreimage(base);
    return Object.freeze({
      ...base,
      reading_sha256: computePassiveThermalReadingDigest(base),
      signature_ed25519: cryptoSign(null, Buffer.from(preimage, "utf8"), sensorKeys.privateKey).toString("base64"),
    });
  };

  const auth = makeEphemeralAuthority();
  const prevEnv = process.env[SMH_TRUSTED_PUBKEY_ENV];
  process.env[SMH_TRUSTED_PUBKEY_ENV] = auth.publicKeyHex;
  try {
    const prodOwner = await openSharedMemoryOwner({
      ownerEpoch: 21n,
      maxAllocBytes: 4096,
      maxSlots: 16,
      programDigest: nativeDigest,
    });
    try {
      // (a) Normal Cranelift native AOT -> single Rust owner CapPtr/SecretBuf flow
      const okBridge = await executeCraneliftNativeMemorySession({
        owner: prodOwner,
        girV2,
        ast: pipeOut.ast,
        flowName: "computeSecretBufBytes",
        verifiedUnit,
        vectors: [{ fuel: 100, args: [16] }],
        thermalReading: makeThermal("ok"),
        sensorPublicKey: sensorKeys.publicKey,
        async authorizeAndOperate({ session, sessionNonce, nativeProgramDigest, nativeRun }) {
          const capBytes = nativeRun.results[0].value;
          assert.equal(capBytes, 32);
          const rev = auth.signRevocation(sessionNonce, {
            revocationSeq: 1n,
            revocationEpoch: 21n,
            programDigest: nativeProgramDigest,
          });
          const grant = auth.signGrant(sessionNonce, {
            grantId: 777n,
            grantEpoch: 21n,
            programDigest: nativeProgramDigest,
          });
          const rSync = await session.exec({ op: "revoke_sync", revocation: rev });
          const rAlloc = await session.exec({ op: "alloc", bytes: capBytes, grant });
          const rWrite = await session.exec({
            op: "write",
            handleId: rAlloc.handle_id,
            handleEpoch: "21",
            offset: 0,
            dataHex: "deadbeef01020304",
            grant,
          });
          const rRead = await session.exec({
            op: "read",
            handleId: rAlloc.handle_id,
            handleEpoch: "21",
            offset: 0,
            reqLen: 8,
            grant,
          });
          return { rSync, rAlloc, rWrite, rRead };
        },
      });
      assert.equal(okBridge.k3, 1);
      assert.equal(okBridge.operationOutcome.rAlloc.k3, 1);
      assert.equal(okBridge.operationOutcome.rRead.data_hex, "deadbeef01020304");
      assert.equal(okBridge.sessionCleanup.erased_bytes, 32);
      assert.equal(okBridge.sessionCleanup.erase_verified, true);

      // (b) Mid-session exception AFTER allocating & writing a 32-byte SecretBuf -> MUST erase all 32 bytes!
      const abortBridge = await executeCraneliftNativeMemorySession({
        owner: prodOwner,
        girV2,
        ast: pipeOut.ast,
        flowName: "computeSecretBufBytes",
        verifiedUnit,
        vectors: [{ fuel: 100, args: [16] }],
        thermalReading: makeThermal("abort"),
        sensorPublicKey: sensorKeys.publicKey,
        async authorizeAndOperate({ session, sessionNonce, nativeProgramDigest }) {
          const rev = auth.signRevocation(sessionNonce, {
            revocationSeq: 2n,
            revocationEpoch: 21n,
            programDigest: nativeProgramDigest,
          });
          const grant = auth.signGrant(sessionNonce, {
            grantId: 778n,
            grantEpoch: 21n,
            programDigest: nativeProgramDigest,
          });
          await session.exec({ op: "revoke_sync", revocation: rev });
          const rAlloc = await session.exec({ op: "alloc", bytes: 32, grant });
          await session.exec({
            op: "write",
            handleId: rAlloc.handle_id,
            handleEpoch: "21",
            offset: 0,
            dataHex: "feedfacecafebabe",
            grant,
          });
          throw new Error("SIMULATED_MID_SESSION_FAULT");
        },
      });
      assert.equal(abortBridge.k3, -1);
      assert.equal(abortBridge.reason, "MEMORY_SESSION_ABORTED_AND_ERASED");
      assert.equal(abortBridge.sessionCleanup.erased_bytes, 32);
      assert.equal(abortBridge.sessionCleanup.erase_verified, true);

      // (c) WASM hybrid still works on the EXACT SAME single shared Rust MemoryOwner!
      const hybrid = await prodOwner.runSession({
        backend: "wasm-hybrid",
        buildCommands(nonce) {
          const rev = auth.signRevocation(nonce, { revocationSeq: 3n, revocationEpoch: 21n, programDigest: nativeDigest });
          const g = auth.signGrant(nonce, { grantId: 779n, grantEpoch: 21n, programDigest: nativeDigest });
          return [
            { op: "revoke_sync", revocation: rev },
            { op: "alloc", bytes: 16, grant: g },
          ];
        },
      });
      assert.equal(hybrid.results[1].k3, 1);
      assert.equal(hybrid.sessionCleanup.erased_bytes, 16);
      assert.equal(hybrid.sessionCleanup.erase_verified, true);

      const st = await prodOwner.stats();
      assert.equal(st.live_slots, 0);
      assert.equal(st.sessions_started, 3);
    } finally {
      await prodOwner.shutdown();
    }
  } finally {
    if (prevEnv !== undefined) process.env[SMH_TRUSTED_PUBKEY_ENV] = prevEnv;
    else delete process.env[SMH_TRUSTED_PUBKEY_ENV];
  }

  // Static hygiene check on native-aot-memory-bridge.mjs too
  const bSrc = readFileSync(new URL("../host/native-aot-memory-bridge.mjs", import.meta.url), "utf8");
  assert.equal(bSrc.includes("new RegExp"), false);
  assert.equal(bSrc.includes("new Set("), false);
  assert.equal(bSrc.includes("new Map("), false);
  assert.equal(bSrc.includes("packages-ts"), false);
});

test("16. Slice 103: concurrent openSharedMemoryOwner startup race is prevented & native-aot-memory-bridge is strictly fail-closed", async () => {
  const auth = makeEphemeralAuthority();
  const prevEnv = process.env[SMH_TRUSTED_PUBKEY_ENV];
  process.env[SMH_TRUSTED_PUBKEY_ENV] = auth.publicKeyHex;
  try {
    // (a) Concurrent startup race test: Promise.allSettled must allow EXACTLY ONE owner!
    const settled = await Promise.allSettled([
      openSharedMemoryOwner({ ownerEpoch: 30n, programDigest: PROG_A }),
      openSharedMemoryOwner({ ownerEpoch: 30n, programDigest: PROG_A }),
    ]);
    const fulfilled = settled.filter(r => r.status === "fulfilled");
    const rejected = settled.filter(r => r.status === "rejected");
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    assert.equal(String(rejected[0].reason.message).includes("SMH_SINGLE_OWNER_ALREADY_ACTIVE"), true);
    await fulfilled[0].value.shutdown();

    const fungiSrc = [
      "@version 1",
      "",
      "pure flow computeBridgeSize(n: Int) -> Int",
      "contract {",
      '  intent { "Compute bounded size for bridge verification." }',
      "  effects {}",
      "}",
      "{",
      "  if n <= 0 { return 16 } else { return n * 2 }",
      "}",
    ].join("\n");
    const pipeOut = await runCompilerPipeline(fungiSrc, { file: "bridge_s103.fungi", target: "gir" });
    assert.equal(pipeOut.ok, true);
    const girV2 = upgradeGirV1ToV2(pipeOut.gir);
    const verifiedUnit = mintNativeVerifiedUnit(girV2, "cranelift-aot");
    const pre = compileVerifiedGirV2ToNative({ girV2, ast: pipeOut.ast, flowName: "computeBridgeSize", verifiedUnit });
    assert.equal(pre.ok, true);
    const nativeDigest = pre.codeSha256;

    const sensorKeys = generateKeyPairSync("ed25519");
    const makeThermal = (tag, temp = 500) => {
      const base = {
        schema: PASSIVE_THERMAL_READING_SCHEMA,
        device_class: "cpu",
        source: "linux-sysfs-thermal",
        temp_tenths_c: temp,
        sensor_age_ms: 100,
        sampled_at_ms: Date.now(),
        max_sensor_age_ms: 5000,
        pause_tenths_c: 750,
        hard_stop_tenths_c: 900,
        nonce: "s103-th-" + tag,
        sensor_key_id: computeSensorKeyId(sensorKeys.publicKey),
      };
      const preimage = computePassiveThermalReadingPreimage(base);
      return Object.freeze({
        ...base,
        reading_sha256: computePassiveThermalReadingDigest(base),
        signature_ed25519: cryptoSign(null, Buffer.from(preimage, "utf8"), sensorKeys.privateKey).toString("base64"),
      });
    };

    // (b) Owner bound to WRONG programDigest -> refused BEFORE opening memory session!
    const wrongOwner = await openSharedMemoryOwner({ ownerEpoch: 31n, programDigest: PROG_B });
    try {
      const wrongRes = await executeCraneliftNativeMemorySession({
        owner: wrongOwner,
        girV2,
        ast: pipeOut.ast,
        flowName: "computeBridgeSize",
        verifiedUnit,
        vectors: [{ fuel: 100, args: [8] }],
        thermalReading: makeThermal("wrong-owner"),
        sensorPublicKey: sensorKeys.publicKey,
        async authorizeAndOperate() {
          throw new Error("SHOULD_NOT_BE_CALLED");
        },
      });
      assert.equal(wrongRes.k3, -1);
      assert.equal(wrongRes.reason, "OWNER_PROGRAM_DIGEST_MISMATCH");
      assert.equal(wrongRes.memorySessionOpened, false);
    } finally {
      await wrongOwner.shutdown();
    }

    // (c) Owner bound to exact nativeDigest: test 0-ops withhold, wrong-grant-digest deny, and refused-op non-throw deny
    const rightOwner = await openSharedMemoryOwner({ ownerEpoch: 32n, programDigest: nativeDigest });
    try {
      const zeroOps = await executeCraneliftNativeMemorySession({
        owner: rightOwner,
        girV2,
        ast: pipeOut.ast,
        flowName: "computeBridgeSize",
        verifiedUnit,
        vectors: [{ fuel: 100, args: [8] }],
        thermalReading: makeThermal("zero-ops"),
        sensorPublicKey: sensorKeys.publicKey,
        async authorizeAndOperate() {
          return { noop: true };
        },
      });
      assert.equal(zeroOps.k3, 0);
      assert.equal(zeroOps.reason, "NO_MEMORY_OPS_EXECUTED");

      const refusedOp = await executeCraneliftNativeMemorySession({
        owner: rightOwner,
        girV2,
        ast: pipeOut.ast,
        flowName: "computeBridgeSize",
        verifiedUnit,
        vectors: [{ fuel: 100, args: [8] }],
        thermalReading: makeThermal("refused-op"),
        sensorPublicKey: sensorKeys.publicKey,
        async authorizeAndOperate({ session, sessionNonce, nativeProgramDigest }) {
          const rev = auth.signRevocation(sessionNonce, { revocationSeq: 1n, revocationEpoch: 32n, programDigest: nativeProgramDigest });
          const g = auth.signGrant(sessionNonce, { grantId: 801n, grantEpoch: 32n, programDigest: nativeProgramDigest });
          await session.exec({ op: "revoke_sync", revocation: rev });
          const a = await session.exec({ op: "alloc", bytes: 8, grant: g });
          const badW = await session.exec({ op: "write", handleId: a.handle_id, handleEpoch: "32", offset: 6, dataHex: "deadbeef", grant: g });
          return { a, badW };
        },
      });
      assert.equal(refusedOp.k3, -1);
      assert.equal(refusedOp.reason, "BOUNDS_OUT_OF_RANGE");
      assert.equal(refusedOp.sessionCleanup.erase_verified, true);
      assert.equal(refusedOp.sessionCleanup.erased_bytes, 8);

      const wrongGrant = await executeCraneliftNativeMemorySession({
        owner: rightOwner,
        girV2,
        ast: pipeOut.ast,
        flowName: "computeBridgeSize",
        verifiedUnit,
        vectors: [{ fuel: 100, args: [8] }],
        thermalReading: makeThermal("wrong-grant"),
        sensorPublicKey: sensorKeys.publicKey,
        async authorizeAndOperate({ session, sessionNonce }) {
          const badG = auth.signGrant(sessionNonce, { grantId: 802n, grantEpoch: 32n, programDigest: PROG_B });
          return session.exec({ op: "alloc", bytes: 8, grant: badG });
        },
      });
      assert.equal(wrongGrant.k3, -1);
      assert.equal(wrongGrant.reason, "GRANT_PROGRAM_DIGEST_MISMATCH");
    } finally {
      await rightOwner.shutdown();
    }
  } finally {
    if (prevEnv !== undefined) process.env[SMH_TRUSTED_PUBKEY_ENV] = prevEnv;
    else delete process.env[SMH_TRUSTED_PUBKEY_ENV];
  }
});

test("17. Slice 104: ONE single shared Rust MemoryOwner serves wasm-hybrid, slide-vok-bridge, and Cranelift native x86-64 CapPtr/SecretBuf hostcalls over mutually-authenticated loopback IPC", async () => {
  const auth = makeEphemeralAuthority();
  const rogue = makeEphemeralAuthority();
  const sensorKeys = generateKeyPairSync("ed25519");
  const sensorPubHex = sensorKeys.publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("hex");
  const makeThermal = (tag, temp = 510) => {
    const base = {
      schema: PASSIVE_THERMAL_READING_SCHEMA,
      device_class: "cpu",
      source: "linux-sysfs-thermal",
      temp_tenths_c: temp,
      sensor_age_ms: 100,
      sampled_at_ms: Date.now(),
      max_sensor_age_ms: 5000,
      pause_tenths_c: 750,
      hard_stop_tenths_c: 900,
      nonce: "s104-cap-" + tag,
      sensor_key_id: computeSensorKeyId(sensorKeys.publicKey),
    };
    const preimage = computePassiveThermalReadingPreimage(base);
    return Object.freeze({
      ...base,
      reading_sha256: computePassiveThermalReadingDigest(base),
      signature_ed25519: cryptoSign(null, Buffer.from(preimage, "utf8"), sensorKeys.privateKey).toString("base64"),
    });
  };

  const prevEnv = process.env[SMH_TRUSTED_PUBKEY_ENV];
  const prevSensorEnv = process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX;
  process.env[SMH_TRUSTED_PUBKEY_ENV] = auth.publicKeyHex;
  process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX = sensorPubHex;

  const owner = await openSharedMemoryOwner({ ownerEpoch: 41n, maxAllocBytes: 4096, maxSlots: 16, programDigest: PROG_A });
  let revSeq = 1n;
  try {
    // Step 1: Run a wasm-hybrid session on this ONE shared owner
    const wasmRes = await owner.runSession({
      backend: "wasm-hybrid",
      buildCommands(nonce) {
        const rev = auth.signRevocation(nonce, { revocationSeq: revSeq++, revocationEpoch: 41n });
        const g = auth.signGrant(nonce, { grantId: 9001n, grantEpoch: 41n });
        return [
          { op: "revoke_sync", revocation: rev },
          { op: "alloc", bytes: 16, grant: g },
        ];
      },
    });
    assert.equal(wasmRes.results[1].k3, 1);
    assert.equal(wasmRes.sessionCleanup.erase_verified, true);

    // Step 2: Run a slide-vok-bridge session for a DIFFERENT program on the SAME owner (strict per-session binding!)
    const progB = "b".repeat(64);
    const slideRes = await owner.runSession({
      backend: "slide-vok-bridge",
      programDigest: progB,
      buildCommands(nonce) {
        const revB = auth.signRevocation(nonce, { revocationSeq: revSeq++, revocationEpoch: 41n, programDigest: progB });
        const gWrongProg = auth.signGrant(nonce, { grantId: 9002n, grantEpoch: 41n }); // default program -> MUST be denied!
        const gProgB = auth.signGrant(nonce, { grantId: 9003n, grantEpoch: 41n, programDigest: progB });
        return [
          { op: "revoke_sync", revocation: revB },
          { op: "alloc", bytes: 16, grant: gWrongProg },
          { op: "alloc", bytes: 16, grant: gProgB },
        ];
      },
    });
    assert.equal(slideRes.results[0].k3, 1);
    assert.equal(slideRes.results[1].k3, -1);
    assert.equal(slideRes.results[1].reason, "GRANT_PROGRAM_MISMATCH");
    assert.equal(slideRes.results[2].k3, 1);
    assert.equal(slideRes.sessionCleanup.erase_verified, true);

    const statsBeforeNative = await owner.stats();

    const safeCapSrc = [
      "@version 1",
      "",
      "pure flow secretCtVerify(v: Int, expected: Int) -> Bool",
      "contract {",
      '  intent { "Allocate SecretBuf via Cranelift hostcall on shared owner, write/read i32, return constant-time equality verdict." }',
      "  effects {}",
      "}",
      "{",
      "  let h: Int = cap_alloc_secret(16)",
      "  let w: Int = cap_write_i32(h, 0, v)",
      "  let r: Int = cap_read_i32(h, 0)",
      "  let isEqual: Bool = r == expected",
      "  return isEqual",
      "}",
      "",
      "pure flow secretUafAfterFree(v: Int, expected: Int) -> Bool",
      "contract {",
      '  intent { "Verify native x86-64 UAF after cap_free_erase is denied by shared Rust MemoryOwner." }',
      "  effects {}",
      "}",
      "{",
      "  let h: Int = cap_alloc_secret(16)",
      "  let w: Int = cap_write_i32(h, 0, v)",
      "  let f: Int = cap_free_erase(h)",
      "  let r: Int = cap_read_i32(h, 0)",
      "  let isEqual: Bool = r == expected",
      "  return isEqual",
      "}",
      "",
      "pure flow secretOobWrite(v: Int) -> Int",
      "contract {",
      '  intent { "Verify native x86-64 OOB write is denied and live SecretBuf is still erased on exit." }',
      "  effects {}",
      "}",
      "{",
      "  let h: Int = cap_alloc_secret(16)",
      "  let w: Int = cap_write_i32(h, 14, v)",
      "  return w",
      "}",
    ].join("\n");

    const pipeOut = await runCompilerPipeline(safeCapSrc, { file: "cap_mem_native.fungi", target: "gir" });
    assert.equal(pipeOut.ok, true);
    const rawGirV2 = upgradeGirV1ToV2(pipeOut.gir);
    const girV2 = {
      ...rawGirV2,
      flows: rawGirV2.flows.map(f => ({
        ...f,
        blocks: Array.isArray(f.blocks)
          ? f.blocks.map(b =>
              b && b.terminator && b.terminator.kind === "return" && Array.isArray(b.ops)
                ? { ...b, ops: [...b.ops, "gir.scrub"] }
                : b,
            )
          : f.blocks,
      })),
    };
    const verifiedUnit = mintNativeVerifiedUnit(girV2, "cranelift-aot");

    // (a) Normal Cranelift x86-64 native execution routed through the EXACT SAME shared MemoryOwner!
    const okRun = await executeVerifiedNativeCapMemFlow({
      owner,
      girV2,
      ast: pipeOut.ast,
      flowName: "secretCtVerify",
      verifiedUnit,
      vectors: [
        { fuel: 200, args: [42, 42] },
        { fuel: 200, args: [42, 99] },
      ],
      thermalReading: makeThermal("ok"),
      authorizeForSession({ sessionNonce, codeSha256 }) {
        return {
          revocation: auth.signRevocation(sessionNonce, { revocationSeq: revSeq++, revocationEpoch: 41n, programDigest: codeSha256 }),
          grant: auth.signGrant(sessionNonce, { grantId: 9101n, grantEpoch: 41n, programDigest: codeSha256 }),
        };
      },
    });
    assert.equal(okRun.ok, true, String(okRun.error));
    assert.equal(okRun.verdict, 1);
    assert.equal(okRun.sharedOwnerIpc, true);
    assert.equal(okRun.sharedOwnerAddr, owner.ipcAddr);
    assert.equal(okRun.rustSelfSupervised, true);
    assert.ok(okRun.supervisorPolls >= 1);
    assert.equal(okRun.results[0].value, 1);
    assert.equal(okRun.results[1].value, 0);
    assert.equal(okRun.opsExecuted, 6);
    assert.equal(okRun.erasedBytes, 32);
    assert.equal(okRun.eraseVerified, true);
    assert.equal(okRun.liveSlots, 0);

    // PROOF OF SINGLE UNIFIED OWNER: stats on the Node host's owner advanced by native x86-64 hostcalls!
    const statsAfterNative = await owner.stats();
    assert.equal(statsAfterNative.live_slots, 0);
    assert.ok(statsAfterNative.sessions_started > statsBeforeNative.sessions_started);
    assert.ok(statsAfterNative.total_ops_executed >= statsBeforeNative.total_ops_executed + 6);

    // (b) Secret taint enforcement: returning raw cap_read_i32 OR branching on cap_read_i32 MUST be refused!
    const leakReturnSrc = [
      "@version 1",
      "",
      "pure flow leakSecretRaw(v: Int) -> Int",
      "contract {",
      '  intent { "Attempt to return raw secret read from SecretBuf (must be denied)." }',
      "  effects {}",
      "}",
      "{",
      "  let h: Int = cap_alloc_secret(16)",
      "  let w: Int = cap_write_i32(h, 0, v)",
      "  let r: Int = cap_read_i32(h, 0)",
      "  return r",
      "}",
    ].join("\n");
    const leakPipe = await runCompilerPipeline(leakReturnSrc, { file: "leak_raw.fungi", target: "gir" });
    const leakGir = upgradeGirV1ToV2(leakPipe.gir);
    const leakUnit = mintNativeVerifiedUnit(leakGir, "cranelift-aot");
    const leakRun = await executeVerifiedNativeCapMemFlow({
      owner,
      girV2: leakGir,
      ast: leakPipe.ast,
      flowName: "leakSecretRaw",
      verifiedUnit: leakUnit,
      vectors: [{ fuel: 200, args: [42] }],
      thermalReading: makeThermal("leak"),
      authorizeForSession() { throw new Error("SHOULD_NOT_REACH_GRANT"); },
    });
    assert.equal(leakRun.ok, false);
    assert.equal(leakRun.verdict, -1);

    const branchSecretSrc = [
      "@version 1",
      "",
      "pure flow branchOnSecret(v: Int) -> Int",
      "contract {",
      '  intent { "Attempt secret-dependent branch on cap_read_i32 (must be denied)." }',
      "  effects {}",
      "}",
      "{",
      "  let h: Int = cap_alloc_secret(16)",
      "  let w: Int = cap_write_i32(h, 0, v)",
      "  let r: Int = cap_read_i32(h, 0)",
      "  if r == 1 { return 1 } else { return 0 }",
      "}",
    ].join("\n");
    const brPipe = await runCompilerPipeline(branchSecretSrc, { file: "branch_sec.fungi", target: "gir" });
    const brGir = upgradeGirV1ToV2(brPipe.gir);
    const brUnit = mintNativeVerifiedUnit(brGir, "cranelift-aot");
    const brRun = await executeVerifiedNativeCapMemFlow({
      owner,
      girV2: brGir,
      ast: brPipe.ast,
      flowName: "branchOnSecret",
      verifiedUnit: brUnit,
      vectors: [{ fuel: 200, args: [1] }],
      thermalReading: makeThermal("branch"),
      authorizeForSession() { throw new Error("SHOULD_NOT_REACH_GRANT"); },
    });
    assert.equal(brRun.ok, false);
    assert.equal(brRun.verdict, -1);

    // (c) Native x86-64 UAF after cap_free_erase -> -1 DENY (HANDLE_ALREADY_FREED)
    const uafRun = await executeVerifiedNativeCapMemFlow({
      owner,
      girV2,
      ast: pipeOut.ast,
      flowName: "secretUafAfterFree",
      verifiedUnit,
      vectors: [{ fuel: 200, args: [77, 77] }],
      thermalReading: makeThermal("uaf"),
      authorizeForSession({ sessionNonce, codeSha256 }) {
        return {
          revocation: auth.signRevocation(sessionNonce, { revocationSeq: revSeq++, revocationEpoch: 41n, programDigest: codeSha256 }),
          grant: auth.signGrant(sessionNonce, { grantId: 9102n, grantEpoch: 41n, programDigest: codeSha256 }),
        };
      },
    });
    assert.equal(uafRun.ok, false);
    assert.equal(uafRun.verdict, -1);
    assert.equal(uafRun.lastMemReason, "HANDLE_ALREADY_FREED");
    assert.equal(uafRun.eraseVerified, true);
    assert.equal(uafRun.liveSlots, 0);

    // (d) Native x86-64 OOB write -> -1 DENY (BOUNDS_OUT_OF_RANGE), AND end_session STILL erases 16 bytes!
    const oobRun = await executeVerifiedNativeCapMemFlow({
      owner,
      girV2,
      ast: pipeOut.ast,
      flowName: "secretOobWrite",
      verifiedUnit,
      vectors: [{ fuel: 200, args: [99] }],
      thermalReading: makeThermal("oob"),
      authorizeForSession({ sessionNonce, codeSha256 }) {
        return {
          revocation: auth.signRevocation(sessionNonce, { revocationSeq: revSeq++, revocationEpoch: 41n, programDigest: codeSha256 }),
          grant: auth.signGrant(sessionNonce, { grantId: 9103n, grantEpoch: 41n, programDigest: codeSha256 }),
        };
      },
    });
    assert.equal(oobRun.ok, false);
    assert.equal(oobRun.verdict, -1);
    assert.equal(oobRun.lastMemReason, "BOUNDS_OUT_OF_RANGE");
    assert.equal(oobRun.erasedBytes, 16);
    assert.equal(oobRun.eraseVerified, true);
    assert.equal(oobRun.liveSlots, 0);

    // (e) Forged Ed25519 grant -> -1 DENY
    const forgedRun = await executeVerifiedNativeCapMemFlow({
      owner,
      girV2,
      ast: pipeOut.ast,
      flowName: "secretCtVerify",
      verifiedUnit,
      vectors: [{ fuel: 200, args: [42, 42] }],
      thermalReading: makeThermal("forged"),
      authorizeForSession({ sessionNonce, codeSha256 }) {
        return {
          revocation: auth.signRevocation(sessionNonce, { revocationSeq: revSeq++, revocationEpoch: 41n, programDigest: codeSha256 }),
          grant: rogue.signGrant(sessionNonce, { grantId: 9104n, grantEpoch: 41n, programDigest: codeSha256 }),
        };
      },
    });
    assert.equal(forgedRun.ok, false);
    assert.equal(forgedRun.verdict, -1);
    assert.equal(forgedRun.lastMemReason, "GRANT_SIGNATURE_INVALID");
    assert.equal(forgedRun.liveSlots, 0);

    // (f) Strict vector arg validation: out-of-range i32 (> 2147483647) refused!
    const badArgRun = await executeVerifiedNativeCapMemFlow({
      owner,
      girV2,
      ast: pipeOut.ast,
      flowName: "secretCtVerify",
      verifiedUnit,
      vectors: [{ fuel: 200, args: [2147483648, 0] }],
      thermalReading: makeThermal("badarg"),
      authorizeForSession() { throw new Error("SHOULD_NOT_REACH_GRANT"); },
    });
    assert.equal(badArgRun.ok, false);
    assert.equal(badArgRun.verdict, -1);
    assert.equal(String(badArgRun.error).includes("OUT_OF_I32_RANGE"), true);

    // (g) Mandatory thermal supervision: missing thermal reading -> 0 UNKNOWN withhold; over-temp -> -1 DENY!
    const noThermRun = await executeVerifiedNativeCapMemFlow({
      owner,
      girV2,
      ast: pipeOut.ast,
      flowName: "secretCtVerify",
      verifiedUnit,
      vectors: [{ fuel: 200, args: [42, 42] }],
      authorizeForSession() { throw new Error("SHOULD_NOT_REACH_GRANT"); },
    });
    assert.equal(noThermRun.ok, false);
    assert.equal(noThermRun.verdict, 0);

    const hotThermRun = await executeVerifiedNativeCapMemFlow({
      owner,
      girV2,
      ast: pipeOut.ast,
      flowName: "secretCtVerify",
      verifiedUnit,
      vectors: [{ fuel: 200, args: [42, 42] }],
      thermalReading: makeThermal("hot", 950),
      authorizeForSession() { throw new Error("SHOULD_NOT_REACH_GRANT"); },
    });
    assert.equal(hotThermRun.ok, false);
    assert.equal(hotThermRun.verdict, -1);
  } finally {
    await owner.shutdown();
    assert.equal(owner.isClosed(), true);
    assert.equal(owner.getNativeIpcCredentials, undefined);
    assert.equal(owner.spawnPinnedNativeCapMemProcess(["--cap-mem-session"]), null);
    if (prevEnv === undefined) delete process.env[SMH_TRUSTED_PUBKEY_ENV];
    else process.env[SMH_TRUSTED_PUBKEY_ENV] = prevEnv;
    if (prevSensorEnv === undefined) delete process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX;
    else process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX = prevSensorEnv;
  }
});

test("18. Slice 104: Fail-closed when shared owner unavailable (zero fallback) & loopback mutual auth rejects impostor listeners and unauthorized clients", async () => {
  const auth = makeEphemeralAuthority();
  const sensorKeys = generateKeyPairSync("ed25519");
  const sensorPubHex = sensorKeys.publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("hex");
  const makeThermal = (tag) => {
    const base = {
      schema: PASSIVE_THERMAL_READING_SCHEMA,
      device_class: "cpu",
      source: "linux-sysfs-thermal",
      temp_tenths_c: 500,
      sensor_age_ms: 100,
      sampled_at_ms: Date.now(),
      max_sensor_age_ms: 5000,
      pause_tenths_c: 750,
      hard_stop_tenths_c: 900,
      nonce: "s104-ipc-" + tag,
      sensor_key_id: computeSensorKeyId(sensorKeys.publicKey),
    };
    const preimage = computePassiveThermalReadingPreimage(base);
    return Object.freeze({
      ...base,
      reading_sha256: computePassiveThermalReadingDigest(base),
      signature_ed25519: cryptoSign(null, Buffer.from(preimage, "utf8"), sensorKeys.privateKey).toString("base64"),
    });
  };

  const simpleSrc = [
    "@version 1",
    "pure flow f(v: Int) -> Bool",
    'contract { intent { "test" } effects {} }',
    "{ let h: Int = cap_alloc_secret(16) let w: Int = cap_write_i32(h, 0, v) let r: Int = cap_read_i32(h, 0) return r == v }",
  ].join("\n");
  const pipeOut = await runCompilerPipeline(simpleSrc, { file: "s104_ipc.fungi", target: "gir" });
  const rawGirV2 = upgradeGirV1ToV2(pipeOut.gir);
  const girV2 = {
    ...rawGirV2,
    flows: rawGirV2.flows.map(f => ({
      ...f,
      blocks: f.blocks.map(b => (b.terminator?.kind === "return" ? { ...b, ops: [...b.ops, "gir.scrub"] } : b)),
    })),
  };
  const verifiedUnit = mintNativeVerifiedUnit(girV2, "cranelift-aot");

  // (a) Missing owner -> fail closed (-1 DENY, ZERO fallback!)
  const noOwnerRes = await executeVerifiedNativeCapMemFlow({
    owner: null,
    girV2,
    ast: pipeOut.ast,
    flowName: "f",
    verifiedUnit,
    vectors: [{ fuel: 200, args: [7] }],
    thermalReading: makeThermal("noowner"),
    authorizeForSession() { throw new Error("SHOULD_NOT_RUN"); },
  });
  assert.equal(noOwnerRes.ok, false);
  assert.equal(noOwnerRes.verdict, -1);
  assert.equal(String(noOwnerRes.error).includes("SHARED_MEMORY_OWNER_REQUIRED"), true);

  // (b) Impostor loopback listener forging server_mac -> client rejects BEFORE sending AUTH_PROOF or any secret!
  const impostorLines = [];
  const impostorServer = net.createServer(socket => {
    let buf = "";
    socket.on("data", chunk => {
      buf += chunk.toString("utf8");
      let nl = buf.indexOf("\n");
      while (nl >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        impostorLines.push(line);
        if (line.startsWith("AUTH_INIT\t")) {
          socket.write(JSON.stringify({
            schema: "galerina.secure-memory-handle.v1",
            k3: 1,
            reason: "IPC_CHALLENGE",
            server_nonce: "1".repeat(32),
            server_mac: "0".repeat(64), // forged!
          }) + "\n");
        }
        nl = buf.indexOf("\n");
      }
    });
  });
  await new Promise(resolve => impostorServer.listen(0, "127.0.0.1", resolve));
  const impAddr = "127.0.0.1:" + impostorServer.address().port;

  const prevEnv = process.env[SMH_TRUSTED_PUBKEY_ENV];
  const prevSensorEnv = process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX;
  process.env[SMH_TRUSTED_PUBKEY_ENV] = auth.publicKeyHex;
  process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX = sensorPubHex;

  try {
    const nativeAotBin = fileURLToPath(new URL("../../core/native-aot-backend/native/target/release/" + (process.platform === "win32" ? "galerina-native-aot.exe" : "galerina-native-aot"), import.meta.url));
    const fakeOwner = {
      isClosed: () => false,
      spawnPinnedNativeCapMemProcess(cliArgs) {
        return spawn(nativeAotBin, cliArgs, {
          stdio: ["pipe", "pipe", "pipe"],
          windowsHide: true,
          env: {
            ...process.env,
            GALERINA_MEMORY_OWNER_IPC_ADDR: impAddr,
            GALERINA_MEMORY_OWNER_IPC_TOKEN: "a".repeat(64),
          },
        });
      },
    };
    const impRun = await executeVerifiedNativeCapMemFlow({
      owner: fakeOwner,
      girV2,
      ast: pipeOut.ast,
      flowName: "f",
      verifiedUnit,
      vectors: [{ fuel: 200, args: [7] }],
      thermalReading: makeThermal("impostor"),
      authorizeForSession() { throw new Error("SHOULD_NOT_RUN"); },
    });
    assert.equal(impRun.ok, false);
    assert.equal(impRun.verdict, -1);
    assert.equal(String(impRun.error).includes("IPC_SERVER_AUTH_FAILED"), true);
    // Impostor ONLY ever saw AUTH_INIT; NEVER saw AUTH_PROOF, token, grants, or secrets!
    assert.equal(impostorLines.length, 1);
    assert.equal(impostorLines[0].startsWith("AUTH_INIT\t"), true);

    // (c) Unauthorized client connecting to REAL shared owner -> refused with IPC_AUTH_FAILED!
    const realOwner = await openSharedMemoryOwner({ ownerEpoch: 55n, programDigest: PROG_A });
    try {
      const [host, portStr] = realOwner.ipcAddr.split(":");
      const unauthReplies = await new Promise((resolve, reject) => {
        const sock = net.connect(Number(portStr), host);
        const lines = [];
        let b = "";
        sock.on("connect", () => sock.write("AUTH_INIT\t" + "2".repeat(32) + "\n"));
        sock.on("data", chunk => {
          b += chunk.toString("utf8");
          let nl = b.indexOf("\n");
          while (nl >= 0) {
            const l = b.slice(0, nl).trim();
            b = b.slice(nl + 1);
            lines.push(JSON.parse(l));
            if (lines.length === 1) {
              sock.write("AUTH_PROOF\t" + "f".repeat(64) + "\n"); // forged client MAC!
            }
            nl = b.indexOf("\n");
          }
        });
        sock.on("close", () => resolve(lines));
        sock.on("error", reject);
      });
      assert.equal(unauthReplies[0].reason, "IPC_CHALLENGE");
      assert.equal(unauthReplies[1].k3, -1);
      assert.equal(unauthReplies[1].reason, "IPC_AUTH_FAILED");
    } finally {
      await realOwner.shutdown();
    }
  } finally {
    await new Promise(resolve => impostorServer.close(resolve));
    if (prevEnv === undefined) delete process.env[SMH_TRUSTED_PUBKEY_ENV];
    else process.env[SMH_TRUSTED_PUBKEY_ENV] = prevEnv;
    if (prevSensorEnv === undefined) delete process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX;
    else process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX = prevSensorEnv;
  }
});

test("19. Slice 104: Runtime thermal monitoring on --cap-mem-session enforces cooperative stop and verified M05 erasure on thermal feed breach and stop signal", async () => {
  const auth = makeEphemeralAuthority();
  const sensorKeys = generateKeyPairSync("ed25519");
  const sensorPubHex = sensorKeys.publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("hex");
  const makeThermal = (tag, temp = 500) => {
    const base = {
      schema: PASSIVE_THERMAL_READING_SCHEMA,
      device_class: "cpu",
      source: "linux-sysfs-thermal",
      temp_tenths_c: temp,
      sensor_age_ms: 100,
      sampled_at_ms: Date.now(),
      max_sensor_age_ms: 5000,
      pause_tenths_c: 750,
      hard_stop_tenths_c: 900,
      nonce: "s104-therm-" + tag,
      sensor_key_id: computeSensorKeyId(sensorKeys.publicKey),
    };
    const preimage = computePassiveThermalReadingPreimage(base);
    return Object.freeze({
      ...base,
      reading_sha256: computePassiveThermalReadingDigest(base),
      signature_ed25519: cryptoSign(null, Buffer.from(preimage, "utf8"), sensorKeys.privateKey).toString("base64"),
    });
  };

  const src = [
    "@version 1",
    "pure flow secretWork(v: Int, expected: Int) -> Bool",
    'contract { intent { "Secret memory work under runtime thermal supervision." } effects {} }',
    "{ let h: Int = cap_alloc_secret(16) let w: Int = cap_write_i32(h, 0, v) let r: Int = cap_read_i32(h, 0) return r == expected }",
  ].join("\n");
  const pipeOut = await runCompilerPipeline(src, { file: "s104_therm.fungi", target: "gir" });
  const rawGirV2 = upgradeGirV1ToV2(pipeOut.gir);
  const girV2 = {
    ...rawGirV2,
    flows: rawGirV2.flows.map(f => ({
      ...f,
      blocks: f.blocks.map(b => (b.terminator?.kind === "return" ? { ...b, ops: [...b.ops, "gir.scrub"] } : b)),
    })),
  };
  const verifiedUnit = mintNativeVerifiedUnit(girV2, "cranelift-aot");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-s104-therm-"));
  const feedFile = path.join(tmpDir, "thermal-feed.json");
  const stopFile = path.join(tmpDir, "stop.sig");

  const prevEnv = process.env[SMH_TRUSTED_PUBKEY_ENV];
  const prevSensorEnv = process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX;
  process.env[SMH_TRUSTED_PUBKEY_ENV] = auth.publicKeyHex;
  process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX = sensorPubHex;

  const owner = await openSharedMemoryOwner({ ownerEpoch: 61n, programDigest: PROG_A });
  let revSeq = 1n;
  try {
    // (a) Runtime thermal feed hits hard-stop (95.0 C) during session -> cooperative stop (-1 DENY) + verified erasure!
    fs.writeFileSync(feedFile, JSON.stringify(makeThermal("hot-feed", 950)), "utf8");
    const hotFeedRun = await executeVerifiedNativeCapMemFlow({
      owner,
      girV2,
      ast: pipeOut.ast,
      flowName: "secretWork",
      verifiedUnit,
      vectors: [{ fuel: 200, args: [42, 42] }],
      thermalReading: makeThermal("cool-pre", 500),
      thermalFeedFile: feedFile,
      supervisorPollMs: 5,
      authorizeForSession({ sessionNonce, codeSha256 }) {
        return {
          revocation: auth.signRevocation(sessionNonce, { revocationSeq: revSeq++, revocationEpoch: 61n, programDigest: codeSha256 }),
          grant: auth.signGrant(sessionNonce, { grantId: 9201n, grantEpoch: 61n, programDigest: codeSha256 }),
        };
      },
    });
    assert.equal(hotFeedRun.ok, false);
    assert.equal(hotFeedRun.verdict, -1);
    assert.equal(hotFeedRun.rustSelfSupervised, true);
    assert.equal(hotFeedRun.cooperativeStopUsed, true, JSON.stringify(hotFeedRun));
    assert.equal(hotFeedRun.stoppedDuringExecution, true);
    assert.equal(hotFeedRun.results.length, 0);
    assert.equal(hotFeedRun.eraseVerified, true);
    assert.equal(hotFeedRun.liveSlots, 0);

    // (b) Cooperative stop signal file -> 0 UNKNOWN withhold + verified erasure!
    fs.writeFileSync(feedFile, JSON.stringify(makeThermal("cool-feed", 500)), "utf8");
    fs.writeFileSync(stopFile, "STOP\n", "utf8");
    const stopSigRun = await executeVerifiedNativeCapMemFlow({
      owner,
      girV2,
      ast: pipeOut.ast,
      flowName: "secretWork",
      verifiedUnit,
      vectors: [{ fuel: 200, args: [42, 42] }],
      thermalReading: makeThermal("cool-pre2", 500),
      thermalFeedFile: feedFile,
      stopSignalFile: stopFile,
      supervisorPollMs: 5,
      authorizeForSession({ sessionNonce, codeSha256 }) {
        return {
          revocation: auth.signRevocation(sessionNonce, { revocationSeq: revSeq++, revocationEpoch: 61n, programDigest: codeSha256 }),
          grant: auth.signGrant(sessionNonce, { grantId: 9202n, grantEpoch: 61n, programDigest: codeSha256 }),
        };
      },
    });
    assert.equal(stopSigRun.ok, false);
    assert.equal(stopSigRun.verdict, 0);
    assert.equal(stopSigRun.rustSelfSupervised, true);
    assert.equal(stopSigRun.cooperativeStopUsed, true);
    assert.equal(stopSigRun.stoppedDuringExecution, true);
    assert.equal(stopSigRun.results.length, 0);
    assert.equal(stopSigRun.eraseVerified, true);
    assert.equal(stopSigRun.liveSlots, 0);
  } finally {
    await owner.shutdown();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (prevEnv === undefined) delete process.env[SMH_TRUSTED_PUBKEY_ENV];
    else process.env[SMH_TRUSTED_PUBKEY_ENV] = prevEnv;
    if (prevSensorEnv === undefined) delete process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX;
    else process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX = prevSensorEnv;
  }
});

test("20. Slice 104: Secret-dependent memory addresses are rejected by ir.rs and production paths enforce out-of-band trusted keys only", async () => {
  const auth = makeEphemeralAuthority();
  const sensorKeys = generateKeyPairSync("ed25519");
  const sensorPubHex = sensorKeys.publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("hex");
  const makeThermal = (tag) => {
    const base = {
      schema: PASSIVE_THERMAL_READING_SCHEMA,
      device_class: "cpu",
      source: "linux-sysfs-thermal",
      temp_tenths_c: 500,
      sensor_age_ms: 100,
      sampled_at_ms: Date.now(),
      max_sensor_age_ms: 5000,
      pause_tenths_c: 750,
      hard_stop_tenths_c: 900,
      nonce: "s104-addr-" + tag,
      sensor_key_id: computeSensorKeyId(sensorKeys.publicKey),
    };
    const preimage = computePassiveThermalReadingPreimage(base);
    return Object.freeze({
      ...base,
      reading_sha256: computePassiveThermalReadingDigest(base),
      signature_ed25519: cryptoSign(null, Buffer.from(preimage, "utf8"), sensorKeys.privateKey).toString("base64"),
    });
  };

  // (a) Secret-dependent memory address offset (reading using a secret read offset) MUST be rejected!
  const secAddrSrc = [
    "@version 1",
    "pure flow secretOffsetRead(v: Int, expected: Int) -> Bool",
    'contract { intent { "Attempt secret-dependent memory offset in cap_read_i32 (must be denied)." } effects {} }',
    "{ let h: Int = cap_alloc_secret(16) let w: Int = cap_write_i32(h, 0, v) let secOff: Int = cap_read_i32(h, 0) let r2: Int = cap_read_i32(h, secOff) return r2 == expected }",
  ].join("\n");
  const pipeOut = await runCompilerPipeline(secAddrSrc, { file: "s104_sec_addr.fungi", target: "gir" });
  const rawGirV2 = upgradeGirV1ToV2(pipeOut.gir);
  const girV2 = {
    ...rawGirV2,
    flows: rawGirV2.flows.map(f => ({
      ...f,
      blocks: f.blocks.map(b => (b.terminator?.kind === "return" ? { ...b, ops: [...b.ops, "gir.scrub"] } : b)),
    })),
  };
  const verifiedUnit = mintNativeVerifiedUnit(girV2, "cranelift-aot");

  const prevEnv = process.env[SMH_TRUSTED_PUBKEY_ENV];
  const prevSensorEnv = process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX;
  const prevUnsafe = process.env.GALERINA_ALLOW_UNSAFE_TEST_HELPERS;
  process.env[SMH_TRUSTED_PUBKEY_ENV] = auth.publicKeyHex;
  process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX = sensorPubHex;
  delete process.env.GALERINA_ALLOW_UNSAFE_TEST_HELPERS;

  const owner = await openSharedMemoryOwner({ ownerEpoch: 71n, programDigest: PROG_A });
  try {
    const addrRun = await executeVerifiedNativeCapMemFlow({
      owner,
      girV2,
      ast: pipeOut.ast,
      flowName: "secretOffsetRead",
      verifiedUnit,
      vectors: [{ fuel: 200, args: [0, 0] }],
      thermalReading: makeThermal("addr"),
      authorizeForSession() { throw new Error("SHOULD_NOT_REACH_GRANT"); },
    });
    assert.equal(addrRun.ok, false);
    assert.equal(addrRun.verdict, -1);
    assert.equal(String(addrRun.error).includes("secret-dependent CapPtr handle or memory address offset is forbidden"), true);

    // (b) Production JS wrapper refuses caller-chosen sensorPublicKey!
    await assert.rejects(
      () => executeVerifiedNativeCapMemFlow({
        owner,
        girV2,
        ast: pipeOut.ast,
        flowName: "secretOffsetRead",
        verifiedUnit,
        vectors: [{ fuel: 200, args: [0, 0] }],
        thermalReading: makeThermal("key"),
        sensorPublicKey: sensorKeys.publicKey,
        authorizeForSession() { throw new Error("SHOULD_NOT_RUN"); },
      }),
      /NAB_CAP_MEM_CALLER_SENSOR_KEY_FORBIDDEN/,
    );
  } finally {
    await owner.shutdown();
    if (prevEnv === undefined) delete process.env[SMH_TRUSTED_PUBKEY_ENV];
    else process.env[SMH_TRUSTED_PUBKEY_ENV] = prevEnv;
    if (prevSensorEnv === undefined) delete process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX;
    else process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX = prevSensorEnv;
    if (prevUnsafe === undefined) delete process.env.GALERINA_ALLOW_UNSAFE_TEST_HELPERS;
    else process.env.GALERINA_ALLOW_UNSAFE_TEST_HELPERS = prevUnsafe;
  }
});

test("21. Slice 105: IPC token is never exposed to JS, pinned spawn rejects bad args, and thermal monitoring fails closed on stale or missing readings/feeds", async () => {
  const auth = makeEphemeralAuthority();
  const sensorKeys = generateKeyPairSync("ed25519");
  const sensorPubHex = sensorKeys.publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("hex");
  const makeThermal = (tag, temp = 500, ageMs = 100, sampledOffsetMs = 0) => {
    const base = {
      schema: PASSIVE_THERMAL_READING_SCHEMA,
      device_class: "cpu",
      source: "linux-sysfs-thermal",
      temp_tenths_c: temp,
      sensor_age_ms: ageMs,
      sampled_at_ms: Date.now() - sampledOffsetMs,
      max_sensor_age_ms: 5000,
      pause_tenths_c: 750,
      hard_stop_tenths_c: 900,
      nonce: "s105-therm-" + tag,
      sensor_key_id: computeSensorKeyId(sensorKeys.publicKey),
    };
    const preimage = computePassiveThermalReadingPreimage(base);
    return Object.freeze({
      ...base,
      reading_sha256: computePassiveThermalReadingDigest(base),
      signature_ed25519: cryptoSign(null, Buffer.from(preimage, "utf8"), sensorKeys.privateKey).toString("base64"),
    });
  };

  const src = [
    "@version 1",
    "pure flow secretWork(v: Int, expected: Int) -> Bool",
    'contract { intent { "Secret work under fail-closed thermal supervision." } effects {} }',
    "{ let h: Int = cap_alloc_secret(16) let w: Int = cap_write_i32(h, 0, v) let r: Int = cap_read_i32(h, 0) return r == expected }",
  ].join("\n");
  const pipeOut = await runCompilerPipeline(src, { file: "s105_therm.fungi", target: "gir" });
  const rawGirV2 = upgradeGirV1ToV2(pipeOut.gir);
  const girV2 = {
    ...rawGirV2,
    flows: rawGirV2.flows.map(f => ({
      ...f,
      blocks: f.blocks.map(b => (b.terminator?.kind === "return" ? { ...b, ops: [...b.ops, "gir.scrub"] } : b)),
    })),
  };
  const verifiedUnit = mintNativeVerifiedUnit(girV2, "cranelift-aot");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-s105-therm-"));
  const staleFeedFile = path.join(tmpDir, "stale-feed.json");
  const missingFeedFile = path.join(tmpDir, "does-not-exist-feed.json");

  const prevEnv = process.env[SMH_TRUSTED_PUBKEY_ENV];
  const prevSensorEnv = process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX;
  process.env[SMH_TRUSTED_PUBKEY_ENV] = auth.publicKeyHex;
  process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX = sensorPubHex;

  const owner = await openSharedMemoryOwner({ ownerEpoch: 81n, programDigest: PROG_A });
  let revSeq = 1n;
  try {
    // (a) IPC token is NEVER exposed to JavaScript!
    assert.equal(owner.getNativeIpcCredentials, undefined);
    assert.equal(Object.prototype.hasOwnProperty.call(owner, "ipcTokenHex"), false);
    assert.throws(() => owner.spawnPinnedNativeCapMemProcess(["--not-cap-mem"]), /SMH_PINNED_NATIVE_CAP_MEM_ARG_REQUIRED/);
    assert.throws(() => owner.spawnPinnedNativeCapMemProcess(["--cap-mem-session", "--trusted-authority-pubkey-hex", "00"]), /SMH_PINNED_NATIVE_CAP_MEM_ARG_NOT_ALLOWED/);

    // (b) Stale pre-execution thermal reading -> 0 UNKNOWN withhold!
    const stalePreRun = await executeVerifiedNativeCapMemFlow({
      owner,
      girV2,
      ast: pipeOut.ast,
      flowName: "secretWork",
      verifiedUnit,
      vectors: [{ fuel: 200, args: [42, 42] }],
      thermalReading: makeThermal("stale-pre", 500, 60000, 60000),
      authorizeForSession() { throw new Error("SHOULD_NOT_REACH_GRANT"); },
    });
    assert.equal(stalePreRun.ok, false);
    assert.equal(stalePreRun.verdict, 0);

    // (c) Stale runtime --thermal-feed-file -> 0 UNKNOWN cooperative stop + verified M05 erasure!
    fs.writeFileSync(staleFeedFile, JSON.stringify(makeThermal("stale-feed", 500, 60000, 60000)), "utf8");
    const staleFeedRun = await executeVerifiedNativeCapMemFlow({
      owner,
      girV2,
      ast: pipeOut.ast,
      flowName: "secretWork",
      verifiedUnit,
      vectors: [{ fuel: 200, args: [42, 42] }],
      thermalReading: makeThermal("fresh-pre1", 500, 100, 0),
      thermalFeedFile: staleFeedFile,
      supervisorPollMs: 5,
      authorizeForSession({ sessionNonce, codeSha256 }) {
        return {
          revocation: auth.signRevocation(sessionNonce, { revocationSeq: revSeq++, revocationEpoch: 81n, programDigest: codeSha256 }),
          grant: auth.signGrant(sessionNonce, { grantId: 9301n, grantEpoch: 81n, programDigest: codeSha256 }),
        };
      },
    });
    assert.equal(staleFeedRun.ok, false);
    assert.equal(staleFeedRun.verdict, 0);
    assert.equal(staleFeedRun.cooperativeStopUsed, true);
    assert.equal(staleFeedRun.eraseVerified, true);
    assert.equal(staleFeedRun.liveSlots, 0);

    // (d) Missing/unreadable runtime --thermal-feed-file -> 0 UNKNOWN cooperative stop + verified M05 erasure!
    const missingFeedRun = await executeVerifiedNativeCapMemFlow({
      owner,
      girV2,
      ast: pipeOut.ast,
      flowName: "secretWork",
      verifiedUnit,
      vectors: [{ fuel: 200, args: [42, 42] }],
      thermalReading: makeThermal("fresh-pre2", 500, 100, 0),
      thermalFeedFile: missingFeedFile,
      supervisorPollMs: 5,
      authorizeForSession({ sessionNonce, codeSha256 }) {
        return {
          revocation: auth.signRevocation(sessionNonce, { revocationSeq: revSeq++, revocationEpoch: 81n, programDigest: codeSha256 }),
          grant: auth.signGrant(sessionNonce, { grantId: 9302n, grantEpoch: 81n, programDigest: codeSha256 }),
        };
      },
    });
    assert.equal(missingFeedRun.ok, false);
    assert.equal(missingFeedRun.verdict, 0);
    assert.equal(missingFeedRun.cooperativeStopUsed, true);
    assert.equal(missingFeedRun.eraseVerified, true);
    assert.equal(missingFeedRun.liveSlots, 0);
  } finally {
    await owner.shutdown();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (prevEnv === undefined) delete process.env[SMH_TRUSTED_PUBKEY_ENV];
    else process.env[SMH_TRUSTED_PUBKEY_ENV] = prevEnv;
    if (prevSensorEnv === undefined) delete process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX;
    else process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX = prevSensorEnv;
  }
});

test("22. Slice 106: Loopback IPC uses RFC 8439 ChaCha20-Poly1305 AEAD (zero plaintext fallback), binary SHA-256 content pinning, strict arg allowlist, and owner-bound sensor trust root", async () => {
  const auth = makeEphemeralAuthority();
  const sensorKeys = generateKeyPairSync("ed25519");
  const rogueSensorKeys = generateKeyPairSync("ed25519");
  const sensorPubHex = sensorKeys.publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("hex");
  const rogueSensorPubHex = rogueSensorKeys.publicKey.export({ type: "spki", format: "der" }).subarray(-32).toString("hex");

  const makeThermal = (tag, keys = sensorKeys) => {
    const base = {
      schema: PASSIVE_THERMAL_READING_SCHEMA,
      device_class: "cpu",
      source: "linux-sysfs-thermal",
      temp_tenths_c: 500,
      sensor_age_ms: 100,
      sampled_at_ms: Date.now(),
      max_sensor_age_ms: 5000,
      pause_tenths_c: 750,
      hard_stop_tenths_c: 900,
      nonce: "s106-" + tag,
      sensor_key_id: computeSensorKeyId(keys.publicKey),
    };
    const preimage = computePassiveThermalReadingPreimage(base);
    return Object.freeze({
      ...base,
      reading_sha256: computePassiveThermalReadingDigest(base),
      signature_ed25519: cryptoSign(null, Buffer.from(preimage, "utf8"), keys.privateKey).toString("base64"),
    });
  };

  const src = [
    "@version 1",
    "pure flow ctCheck(v: Int, expected: Int) -> Bool",
    'contract { intent { "AEAD-encrypted IPC memory check." } effects {} }',
    "{ let h: Int = cap_alloc_secret(16) let w: Int = cap_write_i32(h, 0, v) let r: Int = cap_read_i32(h, 0) return r == expected }",
  ].join("\n");
  const pipeOut = await runCompilerPipeline(src, { file: "s106_aead.fungi", target: "gir" });
  const rawGirV2 = upgradeGirV1ToV2(pipeOut.gir);
  const girV2 = {
    ...rawGirV2,
    flows: rawGirV2.flows.map(f => ({
      ...f,
      blocks: f.blocks.map(b => (b.terminator?.kind === "return" ? { ...b, ops: [...b.ops, "gir.scrub"] } : b)),
    })),
  };
  const verifiedUnit = mintNativeVerifiedUnit(girV2, "cranelift-aot");

  const prevEnv = process.env[SMH_TRUSTED_PUBKEY_ENV];
  const prevSensorEnv = process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX;
  const prevHashEnv = process.env.GALERINA_PINNED_NATIVE_AOT_SHA256;

  process.env[SMH_TRUSTED_PUBKEY_ENV] = auth.publicKeyHex;
  process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX = sensorPubHex;

  // (a) Signed manifest hash mismatch MUST refuse native AOT launch before spawning,
  //     and legacy GALERINA_PINNED_NATIVE_AOT_SHA256 env override is ignored in the normal path!
  process.env.GALERINA_PINNED_NATIVE_AOT_SHA256 = REAL_AOT_BIN_SHA256;
  const badAotManifest = SUITE_EPHEMERAL_BIN_AUTH.signManifest({
    binaries: [
      {
        binaryId: SMH_BINARY_ID.MEMORY_OWNER,
        platform: TEST_PLATFORM_ID,
        version: SMH_EXPECTED_BINARY_VERSIONS[SMH_BINARY_ID.MEMORY_OWNER],
        minVersion: SMH_EXPECTED_BINARY_VERSIONS[SMH_BINARY_ID.MEMORY_OWNER],
        sha256: REAL_OWNER_BIN_SHA256,
      },
      {
        binaryId: SMH_BINARY_ID.NATIVE_AOT,
        platform: TEST_PLATFORM_ID,
        version: SMH_EXPECTED_BINARY_VERSIONS[SMH_BINARY_ID.NATIVE_AOT],
        minVersion: SMH_EXPECTED_BINARY_VERSIONS[SMH_BINARY_ID.NATIVE_AOT],
        sha256: "0".repeat(64),
      },
    ],
  });
  const badHashOwner = await UNSAFE_TEST_ONLY_openSharedMemoryOwner({
    ownerEpoch: 91n,
    programDigest: PROG_A,
    trustedAuthorityPubkeyHex: auth.publicKeyHex,
    trustedBinaryAuthorityPubkeyHex: SUITE_EPHEMERAL_BIN_AUTH.publicKeyHex,
    signedBinaryManifest: badAotManifest,
  });
  try {
    assert.throws(
      () => badHashOwner.spawnPinnedNativeCapMemProcess(["--cap-mem-session"]),
      /SMH_BINARY_HASH_MISMATCH/,
    );
  } finally {
    await badHashOwner.shutdown();
  }

  // (b) Strict argument allowlist + owner-bound sensor key immutability + AEAD end-to-end execution
  //     Even with GALERINA_PINNED_NATIVE_AOT_SHA256 set to all-zeros, normal path uses the signed manifest!
  process.env.GALERINA_PINNED_NATIVE_AOT_SHA256 = "0".repeat(64);
  const owner = await openSharedMemoryOwner({ ownerEpoch: 92n, programDigest: PROG_A });
  try {
    // Allowlist rejects --trusted-sensor-pubkey-hex, unknown flags, duplicate flags, bad poll ms
    assert.throws(
      () => owner.spawnPinnedNativeCapMemProcess(["--cap-mem-session", "--trusted-sensor-pubkey-hex", rogueSensorPubHex]),
      /SMH_PINNED_NATIVE_CAP_MEM_ARG_NOT_ALLOWED/,
    );
    assert.throws(
      () => owner.spawnPinnedNativeCapMemProcess(["--cap-mem-session", "--unknown-flag"]),
      /SMH_PINNED_NATIVE_CAP_MEM_ARG_NOT_ALLOWED/,
    );
    assert.throws(
      () => owner.spawnPinnedNativeCapMemProcess(["--cap-mem-session", "--supervisor-poll-ms", "1"]),
      /SMH_PINNED_NATIVE_CAP_MEM_ARG_NOT_ALLOWED/,
    );

    // Mutating process.env AFTER owner startup CANNOT substitute the owner-bound thermal sensor key!
    process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX = rogueSensorPubHex;
    const rogueThermRun = await executeVerifiedNativeCapMemFlow({
      owner,
      girV2,
      ast: pipeOut.ast,
      flowName: "ctCheck",
      verifiedUnit,
      vectors: [{ fuel: 200, args: [42, 42] }],
      thermalReading: makeThermal("rogue", rogueSensorKeys),
      authorizeForSession() { throw new Error("SHOULD_NOT_REACH_GRANT"); },
    });
    assert.equal(rogueThermRun.ok, false);
    assert.equal(rogueThermRun.verdict, -1);

    // Original owner-bound sensor key STILL succeeds over RFC 8439 ChaCha20-Poly1305 AEAD IPC!
    const okAeadRun = await executeVerifiedNativeCapMemFlow({
      owner,
      girV2,
      ast: pipeOut.ast,
      flowName: "ctCheck",
      verifiedUnit,
      vectors: [{ fuel: 200, args: [12345, 12345] }],
      thermalReading: makeThermal("good", sensorKeys),
      authorizeForSession({ sessionNonce, codeSha256 }) {
        return {
          revocation: auth.signRevocation(sessionNonce, { revocationSeq: 1n, revocationEpoch: 92n, programDigest: codeSha256 }),
          grant: auth.signGrant(sessionNonce, { grantId: 9401n, grantEpoch: 92n, programDigest: codeSha256 }),
        };
      },
    });
    assert.equal(okAeadRun.ok, true, String(okAeadRun.error));
    assert.equal(okAeadRun.verdict, 1);
    assert.equal(okAeadRun.results[0].value, 1);
    assert.equal(okAeadRun.eraseVerified, true);
    assert.equal(okAeadRun.liveSlots, 0);
  } finally {
    await owner.shutdown();
    if (prevEnv === undefined) delete process.env[SMH_TRUSTED_PUBKEY_ENV];
    else process.env[SMH_TRUSTED_PUBKEY_ENV] = prevEnv;
    if (prevSensorEnv === undefined) delete process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX;
    else process.env.GALERINA_TRUSTED_THERMAL_SENSOR_PUBKEY_HEX = prevSensorEnv;
    if (prevHashEnv === undefined) delete process.env.GALERINA_PINNED_NATIVE_AOT_SHA256;
    else process.env.GALERINA_PINNED_NATIVE_AOT_SHA256 = prevHashEnv;
  }
});

test("23. Slice 107: Ed25519-signed binary manifest (owner + native AOT), revocation, anti-rollback, no env override, and fd-verified staging", async () => {
  const binAuth = makeEphemeralBinaryAuthority();
  const rogueBinAuth = makeEphemeralBinaryAuthority();

  // (a) Production openSharedMemoryOwner forbids caller-supplied binary trust overrides
  for (const [k, v] of [
    ["trustedBinaryAuthorityPubkeyHex", binAuth.publicKeyHex],
    ["signedBinaryManifest", binAuth.signManifest()],
    ["signedBinaryManifestPath", SUITE_MANIFEST_PATH],
    ["binaryManifestNowMs", Date.now()],
  ]) {
    await assert.rejects(
      () => openSharedMemoryOwner({ programDigest: PROG_A, [k]: v }),
      /SMH_PRODUCTION_OVERRIDE_FORBIDDEN/,
    );
  }

  // (b) Missing out-of-band authority pubkey or manifest path fails closed even if legacy env override is set
  const prevBinAuth = process.env[SMH_BINARY_AUTHORITY_PUBKEY_ENV];
  const prevBinPath = process.env[SMH_BINARY_MANIFEST_PATH_ENV];
  const prevLegacy = process.env.GALERINA_PINNED_NATIVE_AOT_SHA256;
  try {
    process.env.GALERINA_PINNED_NATIVE_AOT_SHA256 = REAL_AOT_BIN_SHA256;
    delete process.env[SMH_BINARY_AUTHORITY_PUBKEY_ENV];
    await assert.rejects(
      () => openSharedMemoryOwner({ ownerEpoch: 101n, programDigest: PROG_A }),
      /SMH_BINARY_AUTHORITY_UNCONFIGURED/,
    );
    process.env[SMH_BINARY_AUTHORITY_PUBKEY_ENV] = binAuth.publicKeyHex;
    delete process.env[SMH_BINARY_MANIFEST_PATH_ENV];
    await assert.rejects(
      () => openSharedMemoryOwner({ ownerEpoch: 102n, programDigest: PROG_A }),
      /SMH_BINARY_MANIFEST_UNCONFIGURED/,
    );
  } finally {
    process.env[SMH_BINARY_AUTHORITY_PUBKEY_ENV] = prevBinAuth;
    process.env[SMH_BINARY_MANIFEST_PATH_ENV] = prevBinPath;
    if (prevLegacy === undefined) delete process.env.GALERINA_PINNED_NATIVE_AOT_SHA256;
    else process.env.GALERINA_PINNED_NATIVE_AOT_SHA256 = prevLegacy;
  }

  // (c) Signature verification: wrong authority key or tampered field MUST fail closed
  const validManifest = binAuth.signManifest();
  assert.equal(verifySignedBinaryManifest(validManifest, binAuth.publicKeyHex).ok, true);
  assert.equal(verifySignedBinaryManifest(validManifest, rogueBinAuth.publicKeyHex).reason, "SMH_BINARY_MANIFEST_SIGNATURE_INVALID");
  const tamperedHash = structuredClone(validManifest);
  tamperedHash.binaries[0].sha256 = "f".repeat(64);
  assert.equal(verifySignedBinaryManifest(tamperedHash, binAuth.publicKeyHex).reason, "SMH_BINARY_MANIFEST_SIGNATURE_INVALID");
  const tamperedRev = structuredClone(validManifest);
  tamperedRev.revokedHashes = ["1".repeat(64)];
  assert.equal(verifySignedBinaryManifest(tamperedRev, binAuth.publicKeyHex).reason, "SMH_BINARY_MANIFEST_SIGNATURE_INVALID");
  const tamperedPlatform = structuredClone(validManifest);
  tamperedPlatform.binaries[0].platform = "linux-arm64";
  assert.equal(verifySignedBinaryManifest(tamperedPlatform, binAuth.publicKeyHex).reason, "SMH_BINARY_MANIFEST_SIGNATURE_INVALID");

  // (d) Expiry and time bounds
  const now = Date.now();
  const expiredManifest = binAuth.signManifest({ issuedAtMs: now - 10000, expiresAtMs: now - 1000 });
  assert.equal(verifySignedBinaryManifest(expiredManifest, binAuth.publicKeyHex, now).reason, "SMH_BINARY_MANIFEST_EXPIRED");
  const futureManifest = binAuth.signManifest({ issuedAtMs: now + 60000, expiresAtMs: now + 120000 });
  assert.equal(verifySignedBinaryManifest(futureManifest, binAuth.publicKeyHex, now).reason, "SMH_BINARY_MANIFEST_TIME_INVALID");
  const hugeTtlManifest = binAuth.signManifest({ issuedAtMs: now - 1000, expiresAtMs: now + 40 * 86400 * 1000 });
  assert.equal(verifySignedBinaryManifest(hugeTtlManifest, binAuth.publicKeyHex, now).reason, "SMH_BINARY_MANIFEST_TIME_INVALID");

  // (e) Memory owner binary itself is verified before launch: hash mismatch, wrong platform, version mismatch, rollback, revocations
  const badOwnerHash = binAuth.signManifest({
    binaries: [
      { binaryId: SMH_BINARY_ID.MEMORY_OWNER, platform: TEST_PLATFORM_ID, version: "0.2.0", minVersion: "0.2.0", sha256: "0".repeat(64) },
      { binaryId: SMH_BINARY_ID.NATIVE_AOT, platform: TEST_PLATFORM_ID, version: "0.1.0", minVersion: "0.1.0", sha256: REAL_AOT_BIN_SHA256 },
    ],
  });
  await assert.rejects(
    () => UNSAFE_TEST_ONLY_openSharedMemoryOwner({ programDigest: PROG_A, trustedBinaryAuthorityPubkeyHex: binAuth.publicKeyHex, signedBinaryManifest: badOwnerHash }),
    /SMH_BINARY_HASH_MISMATCH/,
  );

  const wrongPlatform = binAuth.signManifest({
    binaries: [
      { binaryId: SMH_BINARY_ID.MEMORY_OWNER, platform: "freebsd-riscv64", version: "0.2.0", minVersion: "0.2.0", sha256: REAL_OWNER_BIN_SHA256 },
      { binaryId: SMH_BINARY_ID.NATIVE_AOT, platform: "freebsd-riscv64", version: "0.1.0", minVersion: "0.1.0", sha256: REAL_AOT_BIN_SHA256 },
    ],
  });
  await assert.rejects(
    () => UNSAFE_TEST_ONLY_openSharedMemoryOwner({ programDigest: PROG_A, trustedBinaryAuthorityPubkeyHex: binAuth.publicKeyHex, signedBinaryManifest: wrongPlatform }),
    /SMH_BINARY_MANIFEST_ENTRY_MISSING/,
  );

  const wrongVersion = binAuth.signManifest({
    binaries: [
      { binaryId: SMH_BINARY_ID.MEMORY_OWNER, platform: TEST_PLATFORM_ID, version: "0.1.9", minVersion: "0.1.0", sha256: REAL_OWNER_BIN_SHA256 },
      { binaryId: SMH_BINARY_ID.NATIVE_AOT, platform: TEST_PLATFORM_ID, version: "0.1.0", minVersion: "0.1.0", sha256: REAL_AOT_BIN_SHA256 },
    ],
  });
  await assert.rejects(
    () => UNSAFE_TEST_ONLY_openSharedMemoryOwner({ programDigest: PROG_A, trustedBinaryAuthorityPubkeyHex: binAuth.publicKeyHex, signedBinaryManifest: wrongVersion }),
    /SMH_BINARY_VERSION_MISMATCH/,
  );

  const rollbackOwner = binAuth.signManifest({
    binaries: [
      { binaryId: SMH_BINARY_ID.MEMORY_OWNER, platform: TEST_PLATFORM_ID, version: "0.2.0", minVersion: "0.3.0", sha256: REAL_OWNER_BIN_SHA256 },
      { binaryId: SMH_BINARY_ID.NATIVE_AOT, platform: TEST_PLATFORM_ID, version: "0.1.0", minVersion: "0.1.0", sha256: REAL_AOT_BIN_SHA256 },
    ],
  });
  await assert.rejects(
    () => UNSAFE_TEST_ONLY_openSharedMemoryOwner({ programDigest: PROG_A, trustedBinaryAuthorityPubkeyHex: binAuth.publicKeyHex, signedBinaryManifest: rollbackOwner }),
    /SMH_BINARY_VERSION_ROLLBACK/,
  );

  const revokedOwnerHash = binAuth.signManifest({ revokedHashes: [REAL_OWNER_BIN_SHA256] });
  await assert.rejects(
    () => UNSAFE_TEST_ONLY_openSharedMemoryOwner({ programDigest: PROG_A, trustedBinaryAuthorityPubkeyHex: binAuth.publicKeyHex, signedBinaryManifest: revokedOwnerHash }),
    /SMH_BINARY_REVOKED_HASH/,
  );

  const revokedOwnerVer = binAuth.signManifest({ revokedVersions: ["galerina-memory-owner@0.2.0"] });
  await assert.rejects(
    () => UNSAFE_TEST_ONLY_openSharedMemoryOwner({ programDigest: PROG_A, trustedBinaryAuthorityPubkeyHex: binAuth.publicKeyHex, signedBinaryManifest: revokedOwnerVer }),
    /SMH_BINARY_REVOKED_VERSION/,
  );

  const revokedOwnerId = binAuth.signManifest({ revokedBinaryIds: [SMH_BINARY_ID.MEMORY_OWNER] });
  await assert.rejects(
    () => UNSAFE_TEST_ONLY_openSharedMemoryOwner({ programDigest: PROG_A, trustedBinaryAuthorityPubkeyHex: binAuth.publicKeyHex, signedBinaryManifest: revokedOwnerId }),
    /SMH_BINARY_REVOKED_ID/,
  );

  // (f) Native AOT revocations enforced at spawnPinnedNativeCapMemProcess
  const revokedAotHash = binAuth.signManifest({ revokedHashes: [REAL_AOT_BIN_SHA256] });
  const revAotOwner = await UNSAFE_TEST_ONLY_openSharedMemoryOwner({
    programDigest: PROG_A,
    trustedBinaryAuthorityPubkeyHex: binAuth.publicKeyHex,
    signedBinaryManifest: revokedAotHash,
  });
  try {
    assert.throws(
      () => revAotOwner.spawnPinnedNativeCapMemProcess(["--cap-mem-session"]),
      /SMH_BINARY_REVOKED_HASH/,
    );
  } finally {
    await revAotOwner.shutdown();
  }

  const revokedAotVer = binAuth.signManifest({ revokedVersions: ["galerina-native-aot@0.1.0"] });
  const revAotVerOwner = await UNSAFE_TEST_ONLY_openSharedMemoryOwner({
    programDigest: PROG_A,
    trustedBinaryAuthorityPubkeyHex: binAuth.publicKeyHex,
    signedBinaryManifest: revokedAotVer,
  });
  try {
    assert.throws(
      () => revAotVerOwner.spawnPinnedNativeCapMemProcess(["--cap-mem-session"]),
      /SMH_BINARY_REVOKED_VERSION/,
    );
  } finally {
    await revAotVerOwner.shutdown();
  }

  // (g) Verify staged private temp dirs are cleaned up after owner shutdown
  const beforeDirs = fs.readdirSync(os.tmpdir()).filter(n => n.startsWith("galerina-bin-")).length;
  const cleanOwner = await openSharedMemoryOwner({ ownerEpoch: 109n, programDigest: PROG_A });
  const duringDirs = fs.readdirSync(os.tmpdir()).filter(n => n.startsWith("galerina-bin-")).length;
  assert.equal(duringDirs >= beforeDirs + 1, true, "expected private staged binary dir while owner is live");
  await cleanOwner.shutdown();
  const afterDirs = fs.readdirSync(os.tmpdir()).filter(n => n.startsWith("galerina-bin-")).length;
  assert.equal(afterDirs, beforeDirs, "staged binary dir must be cleaned up on owner shutdown");
});
