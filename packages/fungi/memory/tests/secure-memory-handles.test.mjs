import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  SMH_BACKEND,
  SMH_PERM,
  SMH_SCHEMA_VERSION,
  SMH_STATE,
  SMH_WASM_PIN,
  SMH_WASM_URL,
  createWasmHybridMemoryOwner,
  evaluateSlideVokHandleEnvelope,
  executeSecureMemorySession,
  loadSecureMemoryHandlesPolicy,
} from "../host/secure-memory-handles.mjs";
import { buildSecureMemoryHandles } from "../wasm/secure-memory-handles.mjs";
import { compile } from "../../core/tensor-plugin/wasm/build.mjs";

const FUNGI_SRC_URL = new URL("../src/secure-memory-handles.fungi", import.meta.url);
const HOST_SRC_URL = new URL("../host/secure-memory-handles.mjs", import.meta.url);
const GALERINA_CLI = fileURLToPath(new URL("../../../../galerina.mjs", import.meta.url));
const FUNGI_SRC_PATH = fileURLToPath(FUNGI_SRC_URL);

function makeGrant(overrides = {}) {
  return {
    callerId: 101n,
    permMask: SMH_PERM.READ | SMH_PERM.WRITE | SMH_PERM.FREE | SMH_PERM.SCRUB_ON_FREE,
    grantEpoch: 7n,
    fresh: true,
    revoked: false,
    effectAuth: 1,
    evidence: true,
    ...overrides,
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
  assert.equal(ex.smhRequirePositiveExit(1), 1);
  assert.equal(ex.smhRequirePositiveExit(0), 0);
  assert.equal(ex.smhRequirePositiveExit(-1), -1);
});

test("3. Non-wrapping 64-bit monotonic handles refuse exhaustion at u64::MAX on Rust owner and WASM hybrid", () => {
  const u64Max = (1n << 64n) - 1n;
  const ownerConfig = {
    ownerEpoch: 7n,
    initialHandleId: u64Max - 1n,
    maxHandleId: u64Max,
    maxAllocBytes: 4096,
    maxSlots: 8,
  };
  const g = makeGrant();
  const commands = [
    { op: "alloc", bytes: 16, grant: g },
    { op: "alloc", bytes: 16, grant: g },
    { op: "alloc", bytes: 16, grant: g },
    { op: "stats" },
  ];

  for (const backend of ["rust-owner", "wasm-hybrid"]) {
    const out = executeSecureMemorySession({ backend, ownerConfig, commands });
    assert.equal(out.results[0].k3, 1);
    assert.equal(out.results[0].handle_id, (u64Max - 1n).toString());
    assert.equal(out.results[1].k3, 1);
    assert.equal(out.results[1].handle_id, u64Max.toString());
    assert.equal(out.results[2].k3, -1);
    assert.equal(out.results[2].reason, "HANDLE_COUNTER_EXHAUSTED");
    assert.equal(out.results[2].handle_id, null);
    assert.equal(out.results[3].exhausted, true);
    assert.equal(out.results[3].handle_table_private, true);
  }
});

test("4. Per-use caller grant checked on every operation (zero cached authorization)", () => {
  const ownerConfig = { ownerEpoch: 7n, maxAllocBytes: 4096, maxSlots: 16 };
  const full = makeGrant();
  const foreign = makeGrant({ callerId: 202n });
  const readOnly = makeGrant({ permMask: SMH_PERM.READ });
  const revoked = makeGrant({ revoked: true });
  const stale = makeGrant({ fresh: false });
  const noEvidence = makeGrant({ evidence: false });
  const authUnknown = makeGrant({ effectAuth: 0 });
  const authDenied = makeGrant({ effectAuth: -1 });
  const wrongEpoch = makeGrant({ grantEpoch: 6n });

  const commands = [
    { op: "alloc", bytes: 16, grant: full },
    { op: "write", handleId: "1", handleEpoch: "7", offset: 0, dataHex: "68656c6c6f", grant: full },
    { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 5, grant: foreign },
    { op: "write", handleId: "1", handleEpoch: "7", offset: 0, dataHex: "ff", grant: readOnly },
    { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 5, grant: readOnly },
    { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 5, grant: revoked },
    { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 5, grant: stale },
    { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 5, grant: noEvidence },
    { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 5, grant: authUnknown },
    { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 5, grant: authDenied },
    { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 5, grant: wrongEpoch },
    { op: "free", handleId: "1", handleEpoch: "7", grant: readOnly },
    { op: "free", handleId: "1", handleEpoch: "7", grant: full },
  ];

  const rustOut = executeSecureMemorySession({ backend: "rust-owner", ownerConfig, commands });
  const wasmOut = executeSecureMemorySession({ backend: "wasm-hybrid", ownerConfig, commands });

  assert.deepEqual(rustOut.results, wasmOut.results);
  const r = rustOut.results;
  assert.equal(r[0].k3, 1);
  assert.equal(r[1].k3, 1);
  assert.equal(r[2].k3, -1);
  assert.equal(r[2].reason, "CALLER_OWNER_MISMATCH");
  assert.equal(r[3].k3, -1);
  assert.equal(r[3].reason, "PERM_BIT_DENIED");
  assert.equal(r[4].k3, 1);
  assert.equal(r[4].data_hex, "68656c6c6f");
  assert.equal(r[5].k3, -1);
  assert.equal(r[5].reason, "GRANT_REVOKED");
  assert.equal(r[6].k3, 0);
  assert.equal(r[6].reason, "GRANT_STALE");
  assert.equal(r[7].k3, 0);
  assert.equal(r[7].reason, "GRANT_EVIDENCE_MISSING");
  assert.equal(r[8].k3, 0);
  assert.equal(r[8].reason, "EFFECT_AUTH_UNKNOWN");
  assert.equal(r[9].k3, -1);
  assert.equal(r[9].reason, "EFFECT_AUTH_DENIED");
  assert.equal(r[10].k3, -1);
  assert.equal(r[10].reason, "GRANT_EPOCH_MISMATCH");
  assert.equal(r[11].k3, -1);
  assert.equal(r[11].reason, "PERM_BIT_DENIED");
  assert.equal(r[12].k3, 1);
  assert.equal(r[12].erase_verified, true);
  assert.equal(r[12].erased_bytes, 16);
});

test("5. Bounds, stale/forged/freed handles, and verified memory erasure on free (differential Rust vs WASM parity)", () => {
  const ownerConfig = { ownerEpoch: 7n, maxAllocBytes: 64, maxSlots: 4 };
  const g = makeGrant();
  const commands = [
    { op: "alloc", bytes: 8, grant: g },
    { op: "write", handleId: "1", handleEpoch: "7", offset: 4, dataHex: "deadbeef", grant: g },
    { op: "write", handleId: "1", handleEpoch: "7", offset: 5, dataHex: "deadbeef", grant: g },
    { op: "read", handleId: "1", handleEpoch: "7", offset: 4, reqLen: 4, grant: g },
    { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 0, grant: g },
    { op: "read", handleId: "1", handleEpoch: "6", offset: 0, reqLen: 4, grant: g },
    { op: "read", handleId: "999", handleEpoch: "7", offset: 0, reqLen: 4, grant: g },
    { op: "free", handleId: "1", handleEpoch: "7", grant: g },
    { op: "read", handleId: "1", handleEpoch: "7", offset: 0, reqLen: 4, grant: g },
    { op: "write", handleId: "1", handleEpoch: "7", offset: 0, dataHex: "aa", grant: g },
    { op: "free", handleId: "1", handleEpoch: "7", grant: g },
    { op: "stats" },
  ];

  const rustOut = executeSecureMemorySession({ backend: "rust-owner", ownerConfig, commands });
  const wasmOut = executeSecureMemorySession({ backend: "wasm-hybrid", ownerConfig, commands });

  assert.deepEqual(rustOut.results, wasmOut.results);
  const r = rustOut.results;
  assert.equal(r[1].k3, 1);
  assert.equal(r[2].k3, -1);
  assert.equal(r[2].reason, "BOUNDS_OUT_OF_RANGE");
  assert.equal(r[3].k3, 1);
  assert.equal(r[3].data_hex, "deadbeef");
  assert.equal(r[4].k3, -1);
  assert.equal(r[4].reason, "BOUNDS_ZERO_LENGTH");
  assert.equal(r[5].k3, -1);
  assert.equal(r[5].reason, "HANDLE_EPOCH_STALE");
  assert.equal(r[6].k3, -1);
  assert.equal(r[6].reason, "HANDLE_UNKNOWN");
  assert.equal(r[7].k3, 1);
  assert.equal(r[7].erase_verified, true);
  assert.equal(r[7].erased_bytes, 8);
  assert.equal(r[8].k3, -1);
  assert.equal(r[8].reason, "HANDLE_ALREADY_FREED");
  assert.equal(r[9].k3, -1);
  assert.equal(r[9].reason, "HANDLE_ALREADY_FREED");
  assert.equal(r[10].k3, -1);
  assert.equal(r[10].reason, "HANDLE_ALREADY_FREED");
  assert.equal(r[11].live_slots, 0);
  assert.equal(r[11].handle_table_private, true);
});

test("6. Owner handle table stays private (no internal table or raw backing buffer exposed)", () => {
  const owner = createWasmHybridMemoryOwner({ ownerEpoch: 1n, maxAllocBytes: 64, maxSlots: 4 });
  const keys = Object.keys(owner).sort();
  assert.deepEqual(keys, ["alloc", "free", "read", "stats", "write"]);
  assert.equal(Object.isFrozen(owner), true);
  const st = owner.stats();
  assert.equal(st.handle_table_private, true);
  assert.equal("slots" in st, false);
  assert.equal("privateSlots" in st, false);
  assert.equal("bytes" in st, false);
});

test("7. Backend-independent SLIDE/VOK envelope validation grants zero live runtime authority", () => {
  const base = {
    schema: SMH_SCHEMA_VERSION,
    op: "read",
    handleTablePrivate: 1,
    policyVerified: 1,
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
  const ok = evaluateSlideVokHandleEnvelope(base);
  assert.equal(ok.k3, 1);
  assert.equal(ok.liveRuntimeAuthorityGranted, false);

  const nonPrivate = evaluateSlideVokHandleEnvelope({ ...base, handleTablePrivate: 0 });
  assert.equal(nonPrivate.k3, -1);
  assert.equal(nonPrivate.liveRuntimeAuthorityGranted, false);

  const freed = evaluateSlideVokHandleEnvelope({ ...base, slotState: SMH_STATE.FREED_SCRUBBED });
  assert.equal(freed.k3, -1);

  const missingEv = evaluateSlideVokHandleEnvelope({ ...base, evidence: 0 });
  assert.equal(missingEv.k3, 0);

  const freeOk = evaluateSlideVokHandleEnvelope({
    ...base,
    op: "free",
    wipeCompleted: 1,
    readBackAllZero: 1,
  });
  assert.equal(freeOk.k3, 1);

  const freeUnverified = evaluateSlideVokHandleEnvelope({
    ...base,
    op: "free",
    wipeCompleted: 1,
    readBackAllZero: 0,
  });
  assert.equal(freeUnverified.k3, -1);
});

test("8. Host adapter static hygiene: 0 JS regexes, 0 Set/Map, 0 legacy-TS imports", () => {
  const src = readFileSync(HOST_SRC_URL, "utf8");
  assert.equal(src.includes("new RegExp"), false);
  assert.equal(src.includes("new Set("), false);
  assert.equal(src.includes("new Map("), false);
  assert.equal(src.includes("packages-ts"), false);
  assert.equal(src.includes("archive-ts-packages"), false);
  // Check no JS regex literals like /.../flags
  const lines = src.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith("//")) continue;
    assert.equal(trimmed.includes(".match(/"), false, "regex match at line " + (i + 1));
    assert.equal(trimmed.includes(".test(/"), false, "regex test at line " + (i + 1));
    assert.equal(trimmed.includes(".replace(/"), false, "regex replace at line " + (i + 1));
  }
});

test("9. Live-recompiled .fungi WASM policy mutation suite kills 8/8 security mutants", async () => {
  const baseSrc = readFileSync(FUNGI_SRC_URL, "utf8");
  const mutants = [
    {
      name: "M1_counter_exhaustion_bypass",
      from: "if exhaustedFlag == 1 { return -1 }",
      to: "if exhaustedFlag == 1 { return 1 }",
      check(ex) {
        assert.equal(ex.smhHandleCounter64GateK3(1, 1, 1, 1), -1);
      },
    },
    {
      name: "M2_revoked_grant_bypass",
      from: "if grantRevoked == 1 { return -1 }",
      to: "if grantRevoked == 1 { return 1 }",
      check(ex) {
        assert.equal(ex.smhGrantCheckK3(1, 1, 1, 1, 1, 1, 1), -1);
      },
    },
    {
      name: "M3_caller_owner_mismatch_bypass",
      from: "if callerMatchesOwner == 0 { return -1 }",
      to: "if callerMatchesOwner == 0 { return 1 }",
      check(ex) {
        assert.equal(ex.smhGrantCheckK3(0, 1, 1, 0, 1, 1, 1), -1);
      },
    },
    {
      name: "M4_bounds_oob_bypass",
      from: "if offset > maxOffset { return -1 }",
      to: "if offset > maxOffset { return 1 }",
      check(ex) {
        assert.equal(ex.smhBoundsCheckK3(5, 4, 8, 0, 1), -1);
      },
    },
    {
      name: "M5_freed_handle_uaf_bypass",
      from: "2 => return -1",
      to: "2 => return 1",
      check(ex) {
        assert.equal(ex.smhHandleStateGateK3(1, SMH_STATE.FREED_SCRUBBED, 1, 1, 1), -1);
      },
    },
    {
      name: "M6_erase_readback_bypass",
      from: "if readBackAllZero != 1 { return -1 }",
      to: "if readBackAllZero != 1 { return 1 }",
      check(ex) {
        assert.equal(ex.smhFreeEraseGateK3(SMH_STATE.LIVE, 1, 0, 1), -1);
      },
    },
    {
      name: "M7_private_handle_table_bypass",
      from: "if handleTablePrivate != 1 { return -1 }",
      to: "if handleTablePrivate != 1 { return 1 }",
      check(ex) {
        assert.equal(ex.smhBackendAdapterGateK3(SMH_BACKEND.RUST_OWNER_NATIVE, 0, 1, 1), -1);
      },
    },
    {
      name: "M8_k3_deny_dominance_flip",
      from: "if b == -1 { return -1 }",
      to: "if b == -1 { return 1 }",
      check(ex) {
        assert.equal(ex.smhK3And(1, -1), -1);
      },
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
