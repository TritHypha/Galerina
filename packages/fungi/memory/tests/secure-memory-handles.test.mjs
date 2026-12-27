import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign as cryptoSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  SMH_BACKEND,
  SMH_PERM,
  SMH_SCHEMA_VERSION,
  SMH_STATE,
  SMH_TRUSTED_PUBKEY_ENV,
  SMH_WASM_PIN,
  SMH_WASM_URL,
  UNSAFE_TEST_ONLY_openSharedMemoryOwner,
  UNSAFE_TEST_ONLY_sendRawRustLines,
  canonicalGrantPayload,
  canonicalRevocationPayload,
  evaluateSlideVokHandleEnvelope,
  generateSessionNonce,
  loadSecureMemoryHandlesPolicy,
  openSharedMemoryOwner,
  verifySignedGrantJs,
} from "../host/secure-memory-handles.mjs";
import { buildSecureMemoryHandles } from "../wasm/secure-memory-handles.mjs";
import { compile } from "../../core/tensor-plugin/wasm/build.mjs";

const FUNGI_SRC_URL = new URL("../src/secure-memory-handles.fungi", import.meta.url);
const HOST_SRC_URL = new URL("../host/secure-memory-handles.mjs", import.meta.url);
const GALERINA_CLI = fileURLToPath(new URL("../../../../galerina.mjs", import.meta.url));
const FUNGI_SRC_PATH = fileURLToPath(FUNGI_SRC_URL);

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
  // Dispatching a JS-refused (0 or -1) op to Rust is forbidden (-1 DENY)!
  assert.equal(ex.smhPrecheckDispatchGateK3(0, 1, 1), -1);
  assert.equal(ex.smhPrecheckDispatchGateK3(-1, 1, 1), -1);
});

test("3. ONE shared persistent Rust owner serves rust-owner, wasm-hybrid, and slide-vok-bridge with shared monotonic handles & per-session erasure", async () => {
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
    for (let i = 0; i < backends.length; i += 1) {
      const nonce = generateSessionNonce();
      const rev = auth.signRevocation(nonce, { revocationSeq: BigInt(i + 1) });
      const g = auth.signGrant(nonce, { grantId: BigInt(10 + i) });
      const out = await owner.runSession({
        backend: backends[i],
        sessionNonce: nonce,
        commands: [
          { op: "revoke_sync", revocation: rev },
          { op: "alloc", bytes: 16, grant: g },
          { op: "write", handleId: String(i + 1), handleEpoch: "7", offset: 0, dataHex: "cafebabe", grant: g },
          { op: "read", handleId: String(i + 1), handleEpoch: "7", offset: 0, reqLen: 4, grant: g },
        ],
      });
      assert.equal(out.singleOwner, "rust-owner");
      assert.equal(out.results[1].handle_id, String(i + 1)); // Shared monotonic counter: 1, 2, 3!
      assert.equal(out.results[3].data_hex, "cafebabe");
      // Explicit END_SESSION erasure of unfreed 16-byte allocation!
      assert.equal(out.sessionCleanup.k3, 1);
      assert.equal(out.sessionCleanup.reason, "SESSION_SCRUBBED_OK");
      assert.equal(out.sessionCleanup.erase_verified, true);
      assert.equal(out.sessionCleanup.erased_bytes, 16);
    }
    const st = await owner.stats();
    assert.equal(st.sessions_started, 3);
    assert.equal(st.live_slots, 0);
    assert.equal(st.revocation_seq, 3);
    assert.equal(st.handle_table_private, true);
    assert.equal(st.single_owner_enforced, true);
  } finally {
    await owner.shutdown();
  }
});

test("4. Cross-session replay of signed grant, older revocation list, and session nonce are all refused", async () => {
  const auth = makeEphemeralAuthority();
  const owner = await UNSAFE_TEST_ONLY_openSharedMemoryOwner({
    ownerEpoch: 7n,
    maxAllocBytes: 4096,
    maxSlots: 16,
    programDigest: PROG_A,
    trustedAuthorityPubkeyHex: auth.publicKeyHex,
  });
  try {
    const n1 = generateSessionNonce();
    const g1 = auth.signGrant(n1, { grantId: 500n });
    const rev1Seq1 = auth.signRevocation(n1, { revocationSeq: 1n, revokedGrantIds: [] });
    const rev1Seq2 = auth.signRevocation(n1, { revocationSeq: 2n, revokedGrantIds: [500n] });

    const s1 = await owner.runSession({
      backend: "wasm-hybrid",
      sessionNonce: n1,
      commands: [
        { op: "revoke_sync", revocation: rev1Seq1 },
        { op: "alloc", bytes: 16, grant: g1 },
        { op: "revoke_sync", revocation: rev1Seq2 },
        { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: g1 },
      ],
    });
    assert.equal(s1.results[1].k3, 1);
    assert.equal(s1.results[3].k3, -1);
    assert.equal(s1.results[3].reason, "GRANT_REVOKED");
    assert.equal(s1.results[3].rust_executed, false);

    // Replaying Session 1's nonce is refused!
    const replayNonce = await owner.runSession({ backend: "rust-owner", sessionNonce: n1, commands: [] });
    assert.equal(replayNonce.k3, -1);
    assert.equal(replayNonce.reason, "SESSION_NONCE_REPLAYED");

    // Session 2 on SAME shared owner:
    const n2 = generateSessionNonce();
    const oldRevSeq1ForN2 = auth.signRevocation(n2, { revocationSeq: 1n, revokedGrantIds: [] });
    const validRevSeq2ForN2 = auth.signRevocation(n2, { revocationSeq: 2n, revokedGrantIds: [500n] });
    const g2 = auth.signGrant(n2, { grantId: 501n });

    const s2 = await owner.runSession({
      backend: "rust-owner",
      sessionNonce: n2,
      commands: [
        // Attempt to replay Session 1's revocation (wrong session nonce) -> -1 DENY
        { op: "revoke_sync", revocation: rev1Seq2 },
        // Attempt to replay older revocation seq=1 (< high-water 2) -> -1 DENY
        { op: "revoke_sync", revocation: oldRevSeq1ForN2 },
        // Valid seq=2 for Session 2 -> +1 ALLOW
        { op: "revoke_sync", revocation: validRevSeq2ForN2 },
        // Attempt to replay Session 1's signed grant g1 in Session 2 -> -1 DENY!
        { op: "alloc", bytes: 16, grant: g1 },
        // Fresh Session 2 grant succeeds with handle_id = 2
        { op: "alloc", bytes: 16, grant: g2 },
      ],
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
    const nonce = generateSessionNonce();
    const valid = auth.signGrant(nonce, { grantId: 100n });
    const unsigned = { ...valid, signatureHex: "" };
    const forged = rogue.signGrant(nonce, { grantId: 101n });
    const selfPub = { ...valid, pubkeyHex: rogue.publicKeyHex };
    const wrongProg = auth.signGrant(nonce, { grantId: 102n, programDigest: PROG_B });
    const expired = auth.signGrant(nonce, { grantId: 103n, issuedAtMs: now - 120000, expiresAtMs: now - 1000 });

    const out = await owner.runSession({
      backend: "rust-owner",
      sessionNonce: nonce,
      commands: [
        { op: "revoke_sync", revocation: auth.signRevocation(nonce) }, // op 1 in Rust
        { op: "alloc", bytes: 16, grant: valid },                      // op 2 in Rust
        { op: "stats" },
        // All 5 bad grants below MUST short-circuit in JS (rust_executed: false)!
        { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: unsigned },
        { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: forged },
        { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: selfPub },
        { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: wrongProg },
        { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: expired },
        { op: "stats" },
      ],
    });
    const opsBefore = out.results[2].total_ops_executed;
    const opsAfter = out.results[8].total_ops_executed;
    assert.equal(opsBefore, 2);
    assert.equal(opsAfter, 2); // PROVES Rust executed ZERO of the 5 JS-refused operations!
    for (let i = 3; i <= 7; i += 1) {
      assert.equal(out.results[i].k3, -1);
      assert.equal(out.results[i].rust_executed, false);
    }
  } finally {
    await owner.shutdown();
  }
});

test("6. Production openSharedMemoryOwner rejects caller-supplied overrides and withholds when env key is unset", async () => {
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
      const nonce = generateSessionNonce();
      const g = auth.signGrant(nonce);
      const out = await prodOwner.runSession({
        backend: "rust-owner",
        sessionNonce: nonce,
        commands: [{ op: "alloc", bytes: 16, grant: g }],
      });
      assert.equal(out.results[0].k3, 0);
      assert.equal(out.results[0].reason, "TRUSTED_KEY_UNCONFIGURED");
      assert.equal(out.results[0].rust_executed, false);
    } finally {
      await prodOwner.shutdown();
    }
  } finally {
    if (prevEnv !== undefined) process.env[SMH_TRUSTED_PUBKEY_ENV] = prevEnv;
  }
});

test("7. Direct Rust binary independently refuses stdin pubkey, forged/expired grants, cross-session replay, and revocation rollback", () => {
  const auth = makeEphemeralAuthority();
  const rogue = makeEphemeralAuthority();

  // Stdin pubkey in INIT refused
  const rInit = UNSAFE_TEST_ONLY_sendRawRustLines({
    lines: [["INIT", "7", "1", "100", "4096", "8", PROG_A, rogue.publicKeyHex].join("\t")],
  });
  assert.equal(rInit.responses[0].k3, -1);
  assert.equal(rInit.responses[0].reason, "INIT_PUBKEY_IN_STDIN_REFUSED");

  // Direct Rust cross-session replay & forged grant refusal without JS precheck
  const n1 = generateSessionNonce();
  const n2 = generateSessionNonce();
  const rev1 = auth.signRevocation(n1, { revocationSeq: 2n, revokedGrantIds: [50n] });
  const g1 = auth.signGrant(n1, { grantId: 51n });
  const forged = rogue.signGrant(n2, { grantId: 52n });
  const oldRevN2 = auth.signRevocation(n2, { revocationSeq: 1n, revokedGrantIds: [] });
  const goodRevN2 = auth.signRevocation(n2, { revocationSeq: 2n, revokedGrantIds: [50n] });

  const fmtRev = r => [
    "REVOKE_SYNC", r.sessionNonce, String(r.revocationSeq), String(r.revocationEpoch),
    r.programDigest, String(r.issuedAtMs), String(r.expiresAtMs),
    r.revokedGrantIds.length ? r.revokedGrantIds.join(",") : "-", r.signatureHex, "1",
  ].join("\t");
  const fmtAlloc = (bytes, g) => [
    "ALLOC", String(bytes), g.sessionNonce, String(g.grantId), String(g.callerId),
    String(g.permMask), String(g.grantEpoch), g.programDigest, String(g.issuedAtMs),
    String(g.expiresAtMs), String(g.effectAuth), g.signatureHex, "0", "1",
  ].join("\t");

  const direct = UNSAFE_TEST_ONLY_sendRawRustLines({
    trustedAuthorityPubkeyHex: auth.publicKeyHex,
    lines: [
      ["INIT", "7", "1", "100", "4096", "8", PROG_A].join("\t"),
      ["BEGIN_SESSION", n1].join("\t"),
      fmtRev(rev1),
      fmtAlloc(16, g1),
      ["END_SESSION", n1].join("\t"),
      ["BEGIN_SESSION", n1].join("\t"), // replayed nonce -> -1
      ["BEGIN_SESSION", n2].join("\t"),
      fmtRev(oldRevN2),                  // rollback seq 1 < 2 -> -1
      fmtRev(goodRevN2),
      fmtAlloc(16, g1),                  // cross-session grant replay -> -1
      fmtAlloc(16, forged),              // forged signature -> -1
      "SHUTDOWN",
    ],
  });
  assert.equal(direct.responses[3].k3, 1);
  assert.equal(direct.responses[4].erase_verified, true);
  assert.equal(direct.responses[5].reason, "SESSION_NONCE_REPLAYED");
  assert.equal(direct.responses[7].reason, "REVOCATION_SEQ_ROLLBACK");
  assert.equal(direct.responses[9].reason, "GRANT_SESSION_MISMATCH");
  assert.equal(direct.responses[10].reason, "GRANT_SIGNATURE_INVALID");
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
    const nonce = generateSessionNonce();
    const g = auth.signGrant(nonce, { grantId: 10n });
    const out = await owner.runSession({
      backend: "rust-owner",
      sessionNonce: nonce,
      commands: [
        { op: "revoke_sync", revocation: auth.signRevocation(nonce) },
        { op: "alloc", bytes: 16, grant: g },
        { op: "alloc", bytes: 16, grant: g },
        { op: "alloc", bytes: 16, grant: g },
      ],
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
    const nonce = generateSessionNonce();
    const g = auth.signGrant(nonce, { grantId: 700n });
    const out = await owner.runSession({
      backend: "wasm-hybrid",
      sessionNonce: nonce,
      commands: [
        { op: "revoke_sync", revocation: auth.signRevocation(nonce) },
        { op: "alloc", bytes: 8, grant: g },
        { op: "write", handleId: "1", handleEpoch: "7", offset: 5, dataHex: "deadbeef", grant: g },
        { op: "free", handleId: "1", handleEpoch: "7", grant: g },
        { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: g },
      ],
    });
    assert.equal(out.results[2].reason, "BOUNDS_OUT_OF_RANGE");
    assert.equal(out.results[3].erase_verified, true);
    assert.equal(out.results[4].reason, "HANDLE_ALREADY_FREED");
  } finally {
    await owner.shutdown();
  }

  const envOk = evaluateSlideVokHandleEnvelope({
    schema: SMH_SCHEMA_VERSION,
    op: "read",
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
    callerMatchesOwner: 1,
    grantPresent: 1,
    grantFresh: 1,
    grantRevoked: 0,
    permBitSatisfied: 1,
    effectAuth: 1,
    slotPresent: 1,
    slotState: SMH_STATE.LIVE,
    handleIdMatches: 1,
    ownerEpochMatches: 1,
    offset: 0,
    reqLen: 8,
    allocLen: 16,
    overflowFlag: 0,
    evidence: 1,
  });
  assert.equal(envOk.k3, 1);
  assert.equal(envOk.liveRuntimeAuthorityGranted, false);
  assert.equal(verifySignedGrantJs(auth.signGrant(generateSessionNonce()), auth.publicKeyHex, PROG_A, 7n, "00000000000000000000000000000000").reason, "GRANT_SESSION_MISMATCH");
});

test("10. Host adapter static hygiene: 0 JS regexes, 0 Set/Map, 0 legacy-TS imports", () => {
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

test("11. Live-recompiled .fungi WASM policy mutation suite kills 14/14 security mutants", async () => {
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
