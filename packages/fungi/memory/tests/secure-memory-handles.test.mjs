import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign as cryptoSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  SMH_BACKEND,
  SMH_NATIVE_BIN_URL,
  SMH_PERM,
  SMH_SCHEMA_VERSION,
  SMH_STATE,
  SMH_WASM_PIN,
  SMH_WASM_URL,
  canonicalGrantPayload,
  canonicalRevocationPayload,
  evaluateSlideVokHandleEnvelope,
  executeSecureMemorySession,
  loadSecureMemoryHandlesPolicy,
  verifySignedGrantJs,
} from "../host/secure-memory-handles.mjs";
import { buildSecureMemoryHandles } from "../wasm/secure-memory-handles.mjs";
import { compile } from "../../core/tensor-plugin/wasm/build.mjs";

const FUNGI_SRC_URL = new URL("../src/secure-memory-handles.fungi", import.meta.url);
const HOST_SRC_URL = new URL("../host/secure-memory-handles.mjs", import.meta.url);
const GALERINA_CLI = fileURLToPath(new URL("../../../../galerina.mjs", import.meta.url));
const FUNGI_SRC_PATH = fileURLToPath(FUNGI_SRC_URL);
const NATIVE_BIN_PATH = fileURLToPath(SMH_NATIVE_BIN_URL);

const PROG_A = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const PROG_B = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

function makeEphemeralAuthority() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const spkiDer = publicKey.export({ format: "der", type: "spki" });
  const rawPubHex = spkiDer.subarray(spkiDer.length - 32).toString("hex");
  return {
    publicKeyHex: rawPubHex,
    signGrant(overrides = {}) {
      const now = Date.now();
      const base = {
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
    signRevocation(overrides = {}) {
      const now = Date.now();
      const base = {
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

test("2. K3 lattice laws (smhK3And 9-cell truth table + out-of-domain + exit normalization)", () => {
  const { exports: ex } = loadSecureMemoryHandlesPolicy();
  const trits = [-1, 0, 1];
  for (const a of trits) {
    assert.equal(ex.smhK3DomainOk(a), 1);
    for (const b of trits) {
      const expected = a === -1 || b === -1 ? -1 : a === 0 || b === 0 ? 0 : 1;
      assert.equal(ex.smhK3And(a, b), expected);
    }
  }
  for (const bad of [-128, -2, 2, 99]) {
    assert.equal(ex.smhK3DomainOk(bad), 0);
    assert.equal(ex.smhK3And(bad, 1), 0);
    assert.equal(ex.smhK3And(-1, bad), 0);
    assert.equal(ex.smhRequirePositiveExit(bad), -1);
  }
});

test("3. Non-wrapping 64-bit monotonic handles refuse exhaustion at u64::MAX across rust-owner and wasm-hybrid", () => {
  const auth = makeEphemeralAuthority();
  const u64Max = (1n << 64n) - 1n;
  const ownerConfig = {
    ownerEpoch: 7n,
    initialHandleId: u64Max - 1n,
    maxHandleId: u64Max,
    maxAllocBytes: 4096,
    maxSlots: 8,
    programDigest: PROG_A,
  };
  const rev = auth.signRevocation();
  const g = auth.signGrant({ grantId: 10n });
  const commands = [
    { op: "revoke_sync", revocation: rev },
    { op: "alloc", bytes: 16, grant: g },
    { op: "alloc", bytes: 16, grant: g },
    { op: "alloc", bytes: 16, grant: g },
    { op: "stats" },
  ];

  for (const backend of ["rust-owner", "wasm-hybrid", "slide-vok-bridge"]) {
    const out = executeSecureMemorySession({
      backend,
      ownerConfig,
      commands,
      trustedAuthorityPubkeyHex: auth.publicKeyHex,
    });
    assert.equal(out.singleOwner, "rust-owner");
    assert.equal(out.results[1].k3, 1);
    assert.equal(out.results[1].handle_id, (u64Max - 1n).toString());
    assert.equal(out.results[2].k3, 1);
    assert.equal(out.results[2].handle_id, u64Max.toString());
    assert.equal(out.results[3].k3, -1);
    assert.equal(out.results[3].reason, "HANDLE_COUNTER_EXHAUSTED");
    assert.equal(out.results[4].exhausted, true);
    assert.equal(out.results[4].handle_table_private, true);
    assert.equal(out.results[4].single_owner_enforced, true);
    // Session end explicitly scrubs the 2 unfreed 16-byte allocations!
    assert.equal(out.sessionCleanup.k3, 1);
    assert.equal(out.sessionCleanup.reason, "SESSION_SCRUBBED_OK");
    assert.equal(out.sessionCleanup.erase_verified, true);
    assert.equal(out.sessionCleanup.erased_bytes, 32);
  }
});

test("4. Dual JS + Rust Ed25519 verification refuses unsigned, forged, tampered, self-pubkey, expired, wrong-program, and unconfigured-key grants", () => {
  const auth = makeEphemeralAuthority();
  const rogue = makeEphemeralAuthority();
  const now = Date.now();
  const ownerConfig = { ownerEpoch: 7n, maxAllocBytes: 4096, maxSlots: 16, programDigest: PROG_A };

  const valid = auth.signGrant({ grantId: 100n });
  const unsigned = { ...valid, signatureHex: "" };
  const forged = rogue.signGrant({ grantId: 101n });
  const tampered = { ...valid, callerId: 999n };
  const selfPub = { ...valid, pubkeyHex: rogue.publicKeyHex };
  const wrongProg = auth.signGrant({ grantId: 102n, programDigest: PROG_B });
  const wrongEpoch = auth.signGrant({ grantId: 103n, grantEpoch: 6n });
  const expired = auth.signGrant({ grantId: 104n, issuedAtMs: now - 120000, expiresAtMs: now - 1000 });
  const futureSkew = auth.signGrant({ grantId: 105n, issuedAtMs: now + 60000, expiresAtMs: now + 120000 });

  // Independent JS verifier checks
  assert.equal(verifySignedGrantJs(valid, auth.publicKeyHex, PROG_A, 7n, now).k3, 1);
  assert.equal(verifySignedGrantJs(unsigned, auth.publicKeyHex, PROG_A, 7n, now).k3, -1);
  assert.equal(verifySignedGrantJs(forged, auth.publicKeyHex, PROG_A, 7n, now).k3, -1);
  assert.equal(verifySignedGrantJs(tampered, auth.publicKeyHex, PROG_A, 7n, now).k3, -1);
  assert.equal(verifySignedGrantJs(selfPub, auth.publicKeyHex, PROG_A, 7n, now).k3, -1);
  assert.equal(verifySignedGrantJs(wrongProg, auth.publicKeyHex, PROG_A, 7n, now).k3, -1);
  assert.equal(verifySignedGrantJs(wrongEpoch, auth.publicKeyHex, PROG_A, 7n, now).k3, -1);
  assert.equal(verifySignedGrantJs(expired, auth.publicKeyHex, PROG_A, 7n, now).k3, -1);
  assert.equal(verifySignedGrantJs(futureSkew, auth.publicKeyHex, PROG_A, 7n, now).k3, -1);
  assert.equal(verifySignedGrantJs(valid, null, PROG_A, 7n, now).k3, 0);

  const out = executeSecureMemorySession({
    backend: "rust-owner",
    ownerConfig,
    trustedAuthorityPubkeyHex: auth.publicKeyHex,
    commands: [
      { op: "revoke_sync", revocation: auth.signRevocation() },
      { op: "alloc", bytes: 16, grant: valid },
      { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: unsigned },
      { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: forged },
      { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: tampered },
      { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: selfPub },
      { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: wrongProg },
      { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: wrongEpoch },
      { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: expired },
      { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: futureSkew },
    ],
  });

  assert.equal(out.results[1].k3, 1);
  for (let i = 2; i <= 9; i += 1) {
    assert.equal(out.results[i].js_precheck_k3, -1, "JS must refuse idx " + i);
    assert.equal(out.results[i].rust_owner_k3, -1, "Rust must independently refuse idx " + i);
    assert.equal(out.results[i].k3, -1);
  }

  // Unconfigured out-of-band trusted key withholds (0 UNKNOWN) in both JS and Rust
  const unconf = executeSecureMemorySession({
    backend: "rust-owner",
    ownerConfig,
    trustedAuthorityPubkeyHex: null,
    commands: [{ op: "alloc", bytes: 16, grant: valid }],
  });
  assert.equal(unconf.results[0].js_precheck_k3, 0);
  assert.equal(unconf.results[0].rust_owner_k3, 0);
  assert.equal(unconf.results[0].k3, 0);
});

test("5. Direct Rust binary refuses stdin-supplied public key in INIT (untrusted caller cannot inject trust anchor)", () => {
  const rogue = makeEphemeralAuthority();
  const proc = spawnSync(NATIVE_BIN_PATH, [], {
    input: ["INIT", "7", "1", "100", "4096", "8", PROG_A, rogue.publicKeyHex].join("\t") + "\n",
    encoding: "utf8",
    windowsHide: true,
    env: { ...process.env, GALERINA_TRUSTED_MEMORY_AUTHORITY_PUBKEY_HEX: "" },
  });
  assert.equal(proc.status, 0);
  const resp = JSON.parse(proc.stdout.trim());
  assert.equal(resp.k3, -1);
  assert.equal(resp.reason, "INIT_PUBKEY_IN_STDIN_REFUSED");
});

test("6. Live signed revocation checked on every use (missing/stale withhold 0; forged/rollback/revoked deny -1)", () => {
  const auth = makeEphemeralAuthority();
  const rogue = makeEphemeralAuthority();
  const ownerConfig = { ownerEpoch: 7n, maxAllocBytes: 4096, maxSlots: 16, programDigest: PROG_A };
  const g1 = auth.signGrant({ grantId: 500n });
  const g2 = auth.signGrant({ grantId: 501n, permMask: SMH_PERM.FREE });

  const out = executeSecureMemorySession({
    backend: "wasm-hybrid",
    ownerConfig,
    trustedAuthorityPubkeyHex: auth.publicKeyHex,
    commands: [
      // Before any revocation sync -> 0 UNKNOWN
      { op: "alloc", bytes: 16, grant: g1 },
      // Forged revocation snapshot -> -1 DENY
      { op: "revoke_sync", revocation: rogue.signRevocation({ revocationSeq: 1n }) },
      // Valid revocation snapshot seq=1 (empty list) -> +1 ALLOW
      { op: "revoke_sync", revocation: auth.signRevocation({ revocationSeq: 1n, revokedGrantIds: [] }) },
      { op: "alloc", bytes: 16, grant: g1 },
      { op: "write", handleId: "1", handleEpoch: "7", offset: 0, dataHex: "68656c6c6f", grant: g1 },
      { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 5, grant: g1 },
      // Revoke grantId 500 at seq=2 -> immediate -1 DENY on next use!
      { op: "revoke_sync", revocation: auth.signRevocation({ revocationSeq: 2n, revokedGrantIds: [500n] }) },
      { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 5, grant: g1 },
      // Rollback attempt to seq=1 -> -1 DENY!
      { op: "revoke_sync", revocation: auth.signRevocation({ revocationSeq: 1n, revokedGrantIds: [] }) },
      // Still revoked after rejected rollback!
      { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 5, grant: g1 },
      // Non-revoked grantId 501 frees and erases
      { op: "free", handleId: "1", handleEpoch: "7", grant: g2 },
    ],
  });

  const r = out.results;
  assert.equal(r[0].k3, 0);
  assert.equal(r[0].reason, "REVOCATION_STATE_MISSING");
  assert.equal(r[1].k3, -1);
  assert.equal(r[1].reason, "REVOCATION_SIGNATURE_INVALID");
  assert.equal(r[2].k3, 1);
  assert.equal(r[3].k3, 1);
  assert.equal(r[4].k3, 1);
  assert.equal(r[5].k3, 1);
  assert.equal(r[5].data_hex, "68656c6c6f");
  assert.equal(r[6].k3, 1);
  assert.equal(r[7].k3, -1);
  assert.equal(r[7].reason, "GRANT_REVOKED");
  assert.equal(r[8].k3, -1);
  assert.equal(r[8].reason, "REVOCATION_SEQ_ROLLBACK");
  assert.equal(r[9].k3, -1);
  assert.equal(r[9].reason, "GRANT_REVOKED");
  assert.equal(r[10].k3, 1);
  assert.equal(r[10].erase_verified, true);
  assert.equal(r[10].erased_bytes, 16);
  assert.equal(out.sessionCleanup.erased_bytes, 0);
});

test("7. Bounds, stale/forged/freed handles, and explicit session-end erasure for unfreed WASM hybrid & SLIDE/VOK allocations", () => {
  const auth = makeEphemeralAuthority();
  const ownerConfig = { ownerEpoch: 7n, maxAllocBytes: 64, maxSlots: 4, programDigest: PROG_A };
  const g = auth.signGrant({ grantId: 700n });
  const rev = auth.signRevocation({ revocationSeq: 1n });

  for (const backend of ["wasm-hybrid", "slide-vok-bridge"]) {
    const out = executeSecureMemorySession({
      backend,
      ownerConfig,
      trustedAuthorityPubkeyHex: auth.publicKeyHex,
      commands: [
        { op: "revoke_sync", revocation: rev },
        { op: "alloc", bytes: 12, grant: g },
        { op: "write", handleId: "1", handleEpoch: "7", offset: 8, dataHex: "deadbeef", grant: g },
        { op: "write", handleId: "1", handleEpoch: "7", offset: 9, dataHex: "deadbeef", grant: g },
        { op: "read", handleId: "1", handleEpoch: "6", offset: 0, reqLen: 4, grant: g },
        { op: "read", handleId: "999", handleEpoch: "7", offset: 0, reqLen: 4, grant: g },
        // Deliberately leave handle 1 (12 B) + allocate handle 2 (20 B) unfreed at session end!
        { op: "alloc", bytes: 20, grant: g },
        { op: "write", handleId: "2", handleEpoch: "7", offset: 0, dataHex: "cafebabe", grant: g },
      ],
    });
    assert.equal(out.results[2].k3, 1);
    assert.equal(out.results[3].k3, -1);
    assert.equal(out.results[3].reason, "BOUNDS_OUT_OF_RANGE");
    assert.equal(out.results[4].reason, "HANDLE_EPOCH_STALE");
    assert.equal(out.results[5].reason, "HANDLE_UNKNOWN");
    assert.equal(out.results[6].k3, 1);
    assert.equal(out.results[7].k3, 1);
    // Session end explicitly scrubs ALL remaining unfreed allocations (12 + 20 = 32 bytes)!
    assert.equal(out.sessionCleanup.k3, 1);
    assert.equal(out.sessionCleanup.reason, "SESSION_SCRUBBED_OK");
    assert.equal(out.sessionCleanup.erase_verified, true);
    assert.equal(out.sessionCleanup.erased_bytes, 32);
  }
});

test("8. Single-owner enforcement refuses secondary allocator; SLIDE/VOK envelope grants zero live runtime authority", () => {
  const auth = makeEphemeralAuthority();
  assert.throws(() => {
    executeSecureMemorySession({
      backend: "wasm-hybrid",
      ownerConfig: { ownerEpoch: 7n, programDigest: PROG_A },
      trustedAuthorityPubkeyHex: auth.publicKeyHex,
      secondaryAllocator: true,
      commands: [],
    });
  }, /SMH_SINGLE_OWNER_GATE_REFUSED/);

  const base = {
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
  };
  assert.equal(evaluateSlideVokHandleEnvelope(base).k3, 1);
  assert.equal(evaluateSlideVokHandleEnvelope(base).liveRuntimeAuthorityGranted, false);
  assert.equal(evaluateSlideVokHandleEnvelope({ ...base, secondaryAllocatorFlag: 1 }).k3, -1);
  assert.equal(evaluateSlideVokHandleEnvelope({ ...base, sigValid: 0 }).k3, -1);
  assert.equal(evaluateSlideVokHandleEnvelope({ ...base, revFresh: 0 }).k3, 0);
});

test("9. Host adapter static hygiene: 0 JS regexes, 0 Set/Map, 0 legacy-TS imports", () => {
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

test("10. Live-recompiled .fungi WASM policy mutation suite kills 12/12 security mutants", async () => {
  const baseSrc = readFileSync(FUNGI_SRC_URL, "utf8");
  const mutants = [
    {
      name: "M1_counter_exhaustion_bypass",
      from: "if exhaustedFlag == 1 { return -1 }",
      to: "if exhaustedFlag == 1 { return 1 }",
      check(ex) { assert.equal(ex.smhHandleCounter64GateK3(1, 1, 1, 1), -1); },
    },
    {
      name: "M2_self_supplied_pubkey_bypass",
      from: "if selfKeySupplied == 1 { return -1 }",
      to: "if selfKeySupplied == 1 { return 1 }",
      check(ex) { assert.equal(ex.smhSignedGrantGateK3(1, 1, 1, 1, 1, 0, 0, 1), -1); },
    },
    {
      name: "M3_unsigned_grant_bypass",
      from: "if sigPresent == 0 { return -1 }",
      to: "if sigPresent == 0 { return 1 }",
      check(ex) { assert.equal(ex.smhSignedGrantGateK3(1, 0, 0, 1, 1, 0, 0, 1), -1); },
    },
    {
      name: "M4_forged_sig_bypass",
      from: "if sigValid == 0 { return -1 }",
      to: "if sigValid == 0 { return 1 }",
      check(ex) { assert.equal(ex.smhSignedGrantGateK3(1, 0, 1, 0, 1, 0, 0, 1), -1); },
    },
    {
      name: "M5_expired_grant_bypass",
      from: "if expiredFlag == 1 { return -1 }",
      to: "if expiredFlag == 1 { return 1 }",
      check(ex) { assert.equal(ex.smhSignedGrantGateK3(1, 0, 1, 1, 1, 1, 0, 1), -1); },
    },
    {
      name: "M6_revocation_rollback_bypass",
      from: "if revSeqMonotonic == 0 { return -1 }",
      to: "if revSeqMonotonic == 0 { return 1 }",
      check(ex) { assert.equal(ex.smhRevocationGateK3(1, 1, 1, 1, 1, 0, 0, 1), -1); },
    },
    {
      name: "M7_revoked_grant_bypass",
      from: "if revListPresent == 0 { return 0 }",
      to: "if revListPresent == 0 { return 1 }",
      check(ex) { assert.equal(ex.smhRevocationGateK3(0, 1, 1, 1, 1, 1, 0, 1), 0); },
    },
    {
      name: "M8_bounds_oob_bypass",
      from: "if offset > maxOffset { return -1 }",
      to: "if offset > maxOffset { return 1 }",
      check(ex) { assert.equal(ex.smhBoundsCheckK3(5, 4, 8, 0, 1), -1); },
    },
    {
      name: "M9_freed_handle_uaf_bypass",
      from: "2 => return -1",
      to: "2 => return 1",
      check(ex) { assert.equal(ex.smhHandleStateGateK3(1, SMH_STATE.FREED_SCRUBBED, 1, 1, 1), -1); },
    },
    {
      name: "M10_erase_readback_bypass",
      from: "if readBackAllZero != 1 { return -1 }",
      to: "if readBackAllZero != 1 { return 1 }",
      check(ex) { assert.equal(ex.smhFreeEraseGateK3(SMH_STATE.LIVE, 1, 0, 1), -1); },
    },
    {
      name: "M11_secondary_allocator_bypass",
      from: "if secondaryAllocatorFlag == 1 { return -1 }",
      to: "if secondaryAllocatorFlag == 1 { return 1 }",
      check(ex) { assert.equal(ex.smhBackendAdapterGateK3(SMH_BACKEND.WASM_HYBRID, 1, 1, 1, 1), -1); },
    },
    {
      name: "M12_k3_deny_dominance_flip",
      from: "if b == -1 { return -1 }",
      to: "if b == -1 { return 1 }",
      check(ex) { assert.equal(ex.smhK3And(1, -1), -1); },
    },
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
