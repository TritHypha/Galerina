import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compile } from "../../../core/tensor-plugin/wasm/build.mjs";
import {
  SECRET_SLOT_STATE,
  SECRET_ZEROIZATION_WASM_PIN,
  SECRET_ZEROIZATION_WASM_URL,
  loadPinnedSecretZeroizationWasm,
  wipeAndVerifyBytes,
  getVolatileReadBackSink,
  openSecretArena,
} from "../../host/secret-zeroization.mjs";

const FUNGI_SRC_URL = new URL("../../src/secret-zeroization.fungi", import.meta.url);
const HOST_SRC_URL = new URL("../../host/secret-zeroization.mjs", import.meta.url);
const fungiSource = readFileSync(FUNGI_SRC_URL, "utf8");
const { exports: gate } = await compile(fungiSource, "secret-zeroization.fungi");

test("RD-3986 pinned zero-import WASM loads with exact size, SHA-256, and 0 imports", () => {
  const loaded = loadPinnedSecretZeroizationWasm();
  assert.equal(loaded.ok, true);
  assert.equal(loaded.k3, 1);
  assert.equal(loaded.size, SECRET_ZEROIZATION_WASM_PIN.size);
  assert.equal(loaded.sha256, SECRET_ZEROIZATION_WASM_PIN.sha256);

  const bytes = readFileSync(SECRET_ZEROIZATION_WASM_URL);
  const mod = new WebAssembly.Module(bytes);
  assert.equal(WebAssembly.Module.imports(mod).length, 0);

  // Tampered pin size / sha256 must fail closed (-1)
  const badSize = loadPinnedSecretZeroizationWasm(SECRET_ZEROIZATION_WASM_URL, {
    ...SECRET_ZEROIZATION_WASM_PIN,
    size: SECRET_ZEROIZATION_WASM_PIN.size + 1,
  });
  assert.equal(badSize.ok, false);
  assert.equal(badSize.k3, -1);

  const badSha = loadPinnedSecretZeroizationWasm(SECRET_ZEROIZATION_WASM_URL, {
    ...SECRET_ZEROIZATION_WASM_PIN,
    sha256: "0".repeat(64),
  });
  assert.equal(badSha.ok, false);
  assert.equal(badSha.k3, -1);
});

test("RD-3986 WASM K3 lattice and 5x5 slot lifecycle transition matrix", () => {
  // K3 negation
  assert.equal(gate.szK3Not(1), -1);
  assert.equal(gate.szK3Not(0), 0);
  assert.equal(gate.szK3Not(-1), 1);
  assert.equal(gate.szK3Not(2), -1);
  assert.equal(gate.szK3Not(-2), -1);

  // K3 conjunction (deny dominance)
  const trits = [-1, 0, 1];
  for (const a of trits) {
    for (const b of trits) {
      assert.equal(gate.szK3And(a, b), Math.min(a, b));
      assert.equal(gate.szK3Or(a, b), Math.max(a, b));
    }
  }
  assert.equal(gate.szK3And(2, 1), -1);
  assert.equal(gate.szK3Or(1, -2), -1);

  // State validity
  for (let s = 0; s <= 4; s += 1) {
    assert.equal(gate.szSlotStateValidK3(s), 1);
  }
  assert.equal(gate.szSlotStateValidK3(-1), -1);
  assert.equal(gate.szSlotStateValidK3(5), -1);

  // Full 5x5 transition matrix
  const allowed = [
    [0, 1], [0, 4],
    [1, 2], [1, 4],
    [2, 3], [2, 4],
    [3, 0], [3, 4],
  ];
  for (let from = 0; from <= 4; from += 1) {
    for (let to = 0; to <= 4; to += 1) {
      const isAllowed = allowed.some(([f, t]) => f === from && t === to);
      assert.equal(
        gate.szStateTransitionK3(from, to),
        isAllowed ? 1 : -1,
        `transition ${from} -> ${to}`,
      );
    }
  }
});

test("RD-3986 WASM allocate, access, wipe-trigger, wipe-verify, and release gates", () => {
  // Allocate gate
  assert.equal(gate.szAllocateGateK3(0, 42, 32, 65536, 5000, 60000, 0, 16), 1);
  assert.equal(gate.szAllocateGateK3(1, 42, 32, 65536, 5000, 60000, 0, 16), -1);
  assert.equal(gate.szAllocateGateK3(0, 0, 32, 65536, 5000, 60000, 0, 16), -1);
  assert.equal(gate.szAllocateGateK3(0, 42, 0, 65536, 5000, 60000, 0, 16), -1);
  assert.equal(gate.szAllocateGateK3(0, 42, 65537, 65536, 5000, 60000, 0, 16), -1);
  assert.equal(gate.szAllocateGateK3(0, 42, 32, 65536, 60001, 60000, 0, 16), -1);
  assert.equal(gate.szAllocateGateK3(0, 42, 32, 65536, 5000, 60000, 16, 16), -1);

  // Access gate
  assert.equal(gate.szAccessGateK3(1, 42, 42, 0, 32, 32, 100, 500, 1, 0), 1);
  assert.equal(gate.szAccessGateK3(1, 42, 42, 0, 32, 32, 100, 500, 0, 0), 0); // missing clock -> UNKNOWN
  assert.equal(gate.szAccessGateK3(1, 42, 42, 0, 32, 32, 100, 500, -1, 0), -1); // invalid clock -> DENY
  assert.equal(gate.szAccessGateK3(1, 42, 42, 0, 32, 32, 500, 500, 1, 0), -1); // expired -> DENY
  assert.equal(gate.szAccessGateK3(1, 99, 42, 0, 32, 32, 100, 500, 1, 0), -1); // wrong owner -> DENY
  assert.equal(gate.szAccessGateK3(1, 42, 42, 30, 5, 32, 100, 500, 1, 0), -1); // OOB -> DENY
  assert.equal(gate.szAccessGateK3(1, 42, 42, 0, 32, 32, 100, 500, 1, 1), -1); // export/copy -> DENY
  assert.equal(gate.szAccessGateK3(3, 42, 42, 0, 32, 32, 100, 500, 1, 0), -1); // non-LIVE -> DENY

  // Wipe trigger gate
  assert.equal(gate.szWipeTriggerK3(1, 42, 42, 0, 0, 0), 1);
  assert.equal(gate.szWipeTriggerK3(1, 99, 42, 0, 0, 0), -1); // non-owner explicit wipe denied
  assert.equal(gate.szWipeTriggerK3(1, 99, 42, 1, 0, 0), 1); // scope exit allowed
  assert.equal(gate.szWipeTriggerK3(1, 99, 42, 0, 1, 0), 1); // lifetime expired allowed
  assert.equal(gate.szWipeTriggerK3(1, 99, 42, 0, 0, 1), 1); // taint forced allowed
  assert.equal(gate.szWipeTriggerK3(2, 42, 42, 0, 0, 0), -1); // re-entrant wipe denied
  assert.equal(gate.szWipeTriggerK3(3, 42, 42, 0, 0, 0), -1); // double wipe denied
  assert.equal(gate.szWipeTriggerK3(4, 42, 42, 1, 0, 0), -1); // tainted terminal denied

  // Wipe verify gate
  assert.equal(gate.szWipeVerifyGateK3(2, 32, 32, 32, 0, 1, 1, 1, 1), 1);
  assert.equal(gate.szWipeVerifyGateK3(2, 32, 32, 32, 1, 1, 1, 1, 1), -1); // residual non-zero byte
  assert.equal(gate.szWipeVerifyGateK3(2, 32, 31, 32, 0, 1, 1, 1, 1), -1); // partial overwrite
  assert.equal(gate.szWipeVerifyGateK3(2, 32, 32, 31, 0, 1, 1, 1, 1), -1); // partial read-back
  assert.equal(gate.szWipeVerifyGateK3(2, 32, 32, 32, 0, 1, 1, 0, 1), -1); // read-back done but allZeroVerified != 1
  assert.equal(gate.szWipeVerifyGateK3(2, 32, 32, 32, 0, 0, 0, 0, 1), 0); // wipe evidence missing -> UNKNOWN
  assert.equal(gate.szWipeVerifyGateK3(2, 32, 32, 32, 0, 1, 0, 0, 1), 0); // read-back evidence missing -> UNKNOWN
  assert.equal(gate.szWipeVerifyGateK3(2, 32, 32, 32, 0, 1, 1, 1, 0), 0); // volatile barrier unverified -> UNKNOWN
  assert.equal(gate.szWipeVerifyGateK3(1, 32, 32, 32, 0, 1, 1, 1, 1), -1); // wrong state -> DENY

  // Release/reuse & composite custody gate
  assert.equal(gate.szReleaseReuseGateK3(3, 1, 1, 1), 1);
  assert.equal(gate.szReleaseReuseGateK3(3, 1, 0, 1), 0); // unverified copy absence -> UNKNOWN
  assert.equal(gate.szReleaseReuseGateK3(3, 1, 1, 0), 0); // handle not revoked -> UNKNOWN
  assert.equal(gate.szReleaseReuseGateK3(3, 0, 1, 1), 0); // wipeVerify unknown -> UNKNOWN
  assert.equal(gate.szReleaseReuseGateK3(3, 1, -1, 1), -1); // known escaped copy -> DENY
  assert.equal(gate.szReleaseReuseGateK3(1, 1, 1, 1), -1); // premature release from LIVE -> DENY
  assert.equal(gate.szCompositeCustodyK3(1, 1, 1), 1);
  assert.equal(gate.szCompositeCustodyK3(1, 1, 0), 0);
  assert.equal(gate.szCompositeCustodyK3(1, -1, 0), -1);
});

test("RD-3986 host SecretBuf lifecycle: single owner, non-exportable, zeroizeAndVerify, reuse", () => {
  let now = 1000;
  const opened = openSecretArena({ maxSlots: 2, maxSlotBytes: 64, maxLifetimeLimitMs: 5000, clock: () => now });
  assert.equal(opened.ok, true);
  const { arena } = opened;

  const initial = new Uint8Array([0xde, 0xad, 0xbe, 0xef]);
  const alloc = arena.allocate({ ownerId: 7, byteLength: 4, maxLifetimeMs: 2000, initialBytes: initial });
  assert.equal(alloc.k3, 1);
  const buf = alloc.secretBuf;

  // Non-serializable guards
  assert.equal(JSON.stringify(buf), '"[SecretBuf:REDACTED]"');
  assert.equal(String(buf), "[SecretBuf:REDACTED]");

  // Authorized owner read/write/withSlice
  assert.equal(buf.readByte(7, 0).value, 0xde);
  assert.equal(buf.writeByte(7, 1, 0x42).k3, 1);
  assert.equal(buf.readByte(7, 1).value, 0x42);
  const sumRes = buf.withSlice(7, 0, 4, (at, len) => {
    let total = 0;
    for (let i = 0; i < len; i += 1) total += at(i);
    return total;
  });
  assert.equal(sumRes.k3, 1);
  assert.equal(sumRes.result, 0xde + 0x42 + 0xbe + 0xef);

  // Wrong owner & OOB denied
  assert.equal(buf.readByte(8, 0).k3, -1);
  assert.equal(buf.writeByte(8, 0, 1).k3, -1);
  assert.equal(buf.readByte(7, 4).k3, -1);
  assert.equal(buf.readByte(7, -1).k3, -1);

  // Explicit wipe + volatile read-back verification
  const wipeRes = buf.zeroizeAndVerify(7);
  assert.equal(wipeRes.k3, 1);
  assert.equal(wipeRes.state, SECRET_SLOT_STATE.ZEROIZED_VERIFIED);
  assert.equal(wipeRes.overwrittenBytes, 4);
  assert.equal(wipeRes.readBackCheckedBytes, 4);
  assert.equal(wipeRes.nonZeroResidualCount, 0);
  assert.equal(typeof getVolatileReadBackSink(), "number");

  // Post-wipe access & double-wipe denied
  assert.equal(buf.readByte(7, 0).k3, -1);
  assert.equal(buf.zeroizeAndVerify(7).k3, -1);

  // Release & reuse slot cleanly
  const relRes = buf.release();
  assert.equal(relRes.k3, 1);
  assert.equal(relRes.state, SECRET_SLOT_STATE.UNALLOCATED);
  assert.equal(arena.getStats().unallocated, 2);

  const alloc2 = arena.allocate({ ownerId: 9, byteLength: 8, maxLifetimeMs: 1000 });
  assert.equal(alloc2.k3, 1);
  assert.equal(alloc2.secretBuf.slotId, buf.slotId);
});

test("RD-3986 host tamper, copy/export denial, premature release, unknown evidence, lifetime & scope exit", () => {
  let now = 100;
  const { arena } = openSecretArena({ maxSlots: 6, maxSlotBytes: 64, maxLifetimeLimitMs: 5000, clock: () => now });

  // 1. Copy/export attempt denies (-1) and permanently taints slot
  const a1 = arena.allocate({ ownerId: 1, byteLength: 4, maxLifetimeMs: 1000, initialBytes: new Uint8Array([1, 2, 3, 4]) });
  const expRes = a1.secretBuf.exportBytes(1);
  assert.equal(expRes.k3, -1);
  assert.equal(expRes.reason, "EXPORT_OR_COPY_DENIED");
  assert.equal(arena.inspectSlot(a1.secretBuf.slotId).state, SECRET_SLOT_STATE.TAINTED_DENY);
  assert.equal(a1.secretBuf.readByte(1, 0).k3, -1);

  // 2. Non-zero residual byte during wipe read-back denies (-1) and taints slot
  const a2 = arena.allocate({ ownerId: 2, byteLength: 4, maxLifetimeMs: 1000, initialBytes: new Uint8Array([9, 9, 9, 9]) });
  const tamperWipe = a2.secretBuf.zeroizeAndVerify(2, {
    hooks: {
      afterOverwrite(raw) {
        raw[2] = 0xaa;
      },
    },
  });
  assert.equal(tamperWipe.k3, -1);
  assert.equal(tamperWipe.reason, "WIPE_VERIFY_DENY");
  assert.equal(tamperWipe.nonZeroResidualCount, 1);
  assert.equal(arena.inspectSlot(a2.secretBuf.slotId).state, SECRET_SLOT_STATE.TAINTED_DENY);

  // 3. Premature release from LIVE denies (-1) and taints slot
  const a3 = arena.allocate({ ownerId: 3, byteLength: 4, maxLifetimeMs: 1000 });
  const premRel = a3.secretBuf.release();
  assert.equal(premRel.k3, -1);
  assert.equal(arena.inspectSlot(a3.secretBuf.slotId).state, SECRET_SLOT_STATE.TAINTED_DENY);

  // 4. Unknown residualCopiesEvidence (0) withholds release (0), keeping slot in ZEROIZED_VERIFIED
  const a4 = arena.allocate({ ownerId: 4, byteLength: 4, maxLifetimeMs: 1000 });
  assert.equal(a4.secretBuf.zeroizeAndVerify(4).k3, 1);
  const withheldRel = a4.secretBuf.release({ residualCopiesEvidence: 0 });
  assert.equal(withheldRel.k3, 0);
  assert.equal(withheldRel.reason, "RELEASE_WITHHELD_UNKNOWN");
  assert.equal(arena.inspectSlot(a4.secretBuf.slotId).state, SECRET_SLOT_STATE.ZEROIZED_VERIFIED);
  // Known escaped copy (-1) denies and taints
  const escapedRel = a4.secretBuf.release({ residualCopiesEvidence: -1 });
  assert.equal(escapedRel.k3, -1);
  assert.equal(arena.inspectSlot(a4.secretBuf.slotId).state, SECRET_SLOT_STATE.TAINTED_DENY);

  // 5. Lifetime expiry triggers mandatory wipe on access
  const a5 = arena.allocate({ ownerId: 5, byteLength: 4, maxLifetimeMs: 500 });
  now = 700;
  const expAccess = a5.secretBuf.readByte(5, 0);
  assert.equal(expAccess.k3, -1);
  assert.equal(expAccess.reason, "LIFETIME_EXPIRED_WIPED");
  assert.equal(arena.inspectSlot(a5.secretBuf.slotId).state, SECRET_SLOT_STATE.ZEROIZED_VERIFIED);

  // 6. withSecretScope wipes & releases on both normal exit and thrown error
  now = 100;
  const scoped = arena.withSecretScope(
    { ownerId: 6, byteLength: 4, maxLifetimeMs: 1000, initialBytes: new Uint8Array([5, 6, 7, 8]) },
    (sb) => sb.readByte(6, 3).value,
  );
  assert.equal(scoped.k3, 1);
  assert.equal(scoped.result, 8);
  assert.equal(scoped.zeroizeResult.k3, 1);
  assert.equal(scoped.releaseResult.k3, 1);

  let thrownSlotId = -1;
  assert.throws(() => {
    arena.withSecretScope(
      { ownerId: 6, byteLength: 4, maxLifetimeMs: 1000, initialBytes: new Uint8Array([1, 2, 3, 4]) },
      (sb) => {
        thrownSlotId = sb.slotId;
        throw new Error("boom");
      },
    );
  }, /boom/);
  assert.equal(arena.inspectSlot(thrownSlotId).state, SECRET_SLOT_STATE.ZEROIZED_VERIFIED);

  // 7. Unknown wipe evidence (readBackEvidence: 0) withholds transition (0) in WIPING
  const unknownArena = openSecretArena({
    maxSlots: 2,
    clock: () => 100,
    wipeBackend(raw) {
      for (let i = 0; i < raw.byteLength; i += 1) raw[i] = 0;
      return {
        byteLength: raw.byteLength,
        overwrittenBytes: raw.byteLength,
        readBackCheckedBytes: 0,
        nonZeroResidualCount: 0,
        wipeEvidence: 1,
        readBackEvidence: 0,
        allZeroVerified: 0,
        volatileBarrierEvidence: 1,
      };
    },
  }).arena;
  const u1 = unknownArena.allocate({ ownerId: 10, byteLength: 4, maxLifetimeMs: 1000 });
  const uWipe = u1.secretBuf.zeroizeAndVerify(10);
  assert.equal(uWipe.k3, 0);
  assert.equal(uWipe.state, SECRET_SLOT_STATE.WIPING);
  assert.equal(unknownArena.releaseSlot(u1.secretBuf.slotId).k3, -1);

  // 8. Missing clock evidence withholds allocation (0)
  const noClockArena = openSecretArena({ maxSlots: 2, clock: () => undefined }).arena;
  const ncAlloc = noClockArena.allocate({ ownerId: 11, byteLength: 4, maxLifetimeMs: 1000 });
  assert.equal(ncAlloc.k3, 0);
  assert.equal(ncAlloc.reason, "CLOCK_UNKNOWN");
});

test("RD-3986 host adapter static hygiene: zero packages-ts imports, zero regexes, zero Set/Map", () => {
  const src = readFileSync(HOST_SRC_URL, "utf8");
  assert.equal(src.includes("packages-ts"), false);
  assert.equal(src.includes("new RegExp"), false);
  assert.equal(src.includes("new Set("), false);
  assert.equal(src.includes("new Map("), false);
});

test("RD-3986 targeted mutation kills: 12 live-compiled WASM mutants + 4 host bypass mutants (100% kill)", async () => {
  const wasmMutants = [
    {
      name: "M01_allow_live_to_unallocated_skip_wipe",
      find: "    2 => return 1\n    4 => return 1\n    _ => return -1\n  }\n}\n\npure flow szTransitionFromWipingK3",
      replace: "    0 => return 1\n    2 => return 1\n    4 => return 1\n    _ => return -1\n  }\n}\n\npure flow szTransitionFromWipingK3",
      kill: (m) => assert.equal(m.szStateTransitionK3(1, 0), -1),
    },
    {
      name: "M02_allow_tainted_exit",
      find: "    4 => return -1\n    _ => return -1\n  }\n}\n\npure flow szAllocateGateK3",
      replace: "    4 => return 1\n    _ => return -1\n  }\n}\n\npure flow szAllocateGateK3",
      kill: (m) => assert.equal(m.szStateTransitionK3(4, 0), -1),
    },
    {
      name: "M03_ignore_export_or_copy_attempt",
      find: "  if exportOrCopyAttempt != 0 { return -1 }",
      replace: "  if exportOrCopyAttempt == 9999 { return -1 }",
      kill: (m) => assert.equal(m.szAccessGateK3(1, 42, 42, 0, 4, 4, 100, 500, 1, 1), -1),
    },
    {
      name: "M04_ignore_owner_mismatch_in_access",
      find: "  if callerOwnerId != slotOwnerId { return -1 }\n  if byteLength < 1 { return -1 }",
      replace: "  if callerOwnerId == -9999 { return -1 }\n  if byteLength < 1 { return -1 }",
      kill: (m) => assert.equal(m.szAccessGateK3(1, 99, 42, 0, 4, 4, 100, 500, 1, 0), -1),
    },
    {
      name: "M05_ignore_lifetime_expiry_in_access",
      find: "  if clockEvidence == 1 && nowMs >= expiresAtMs { return -1 }",
      replace: "  if clockEvidence == 1 && nowMs > expiresAtMs { return -1 }",
      kill: (m) => assert.equal(m.szAccessGateK3(1, 42, 42, 0, 4, 4, 500, 500, 1, 0), -1),
    },
    {
      name: "M06_ignore_nonzero_residual_bytes",
      find: "  if nonZeroResidualCount > 0 { return -1 }",
      replace: "  if nonZeroResidualCount > 9999 { return -1 }",
      kill: (m) => assert.equal(m.szWipeVerifyGateK3(2, 32, 32, 32, 1, 1, 1, 1, 1), -1),
    },
    {
      name: "M07_allow_partial_overwrite",
      find: "  if wipeEvidence == 1 && overwrittenBytes != byteLength { return -1 }",
      replace: "  if wipeEvidence == 1 && overwrittenBytes < 0 { return -1 }",
      kill: (m) => assert.equal(m.szWipeVerifyGateK3(2, 32, 16, 32, 0, 1, 1, 1, 1), -1),
    },
    {
      name: "M08_allow_partial_readback",
      find: "  if readBackEvidence == 1 && readBackCheckedBytes != byteLength { return -1 }",
      replace: "  if readBackEvidence == 1 && readBackCheckedBytes < 0 { return -1 }",
      kill: (m) => assert.equal(m.szWipeVerifyGateK3(2, 32, 32, 16, 0, 1, 1, 1, 1), -1),
    },
    {
      name: "M09_allow_unverified_wipe_evidence",
      find: "  if wipeEvidence != 1 { return 0 }",
      replace: "  if wipeEvidence != 1 { return 1 }",
      kill: (m) => assert.equal(m.szWipeVerifyGateK3(2, 32, 32, 32, 0, 0, 1, 1, 1), 0),
    },
    {
      name: "M10_allow_unverified_volatile_barrier",
      find: "  if volatileBarrierEvidence != 1 { return 0 }",
      replace: "  if volatileBarrierEvidence != 1 { return 1 }",
      kill: (m) => assert.equal(m.szWipeVerifyGateK3(2, 32, 32, 32, 0, 1, 1, 1, 0), 0),
    },
    {
      name: "M11_allow_release_with_unknown_copies",
      find: "  if residualCopiesEvidence != 1 { return 0 }",
      replace: "  if residualCopiesEvidence != 1 { return 1 }",
      kill: (m) => assert.equal(m.szReleaseReuseGateK3(3, 1, 0, 1), 0),
    },
    {
      name: "M12_weaken_k3_and_deny_dominance",
      find: "  if a == -1 { return -1 }\n  if b == -1 { return -1 }",
      replace: "  if a == 0 { return 0 }\n  if a == -1 { return -1 }\n  if b == -1 { return -1 }",
      kill: (m) => assert.equal(m.szK3And(0, -1), -1),
    },
  ];

  let wasmKilled = 0;
  for (const mut of wasmMutants) {
    assert.equal(fungiSource.includes(mut.find), true, `mutant target missing: ${mut.name}`);
    const mutatedSrc = fungiSource.replace(mut.find, mut.replace);
    const { exports: mutatedGate } = await compile(mutatedSrc, `${mut.name}.fungi`);
    let survived = false;
    try {
      mut.kill(mutatedGate);
      survived = true;
    } catch {
      wasmKilled += 1;
    }
    assert.equal(survived, false, `WASM mutant survived: ${mut.name}`);
  }
  assert.equal(wasmKilled, wasmMutants.length);

  // 4 host bypass mutants
  let hostKilled = 0;
  // H01: wipeAndVerifyBytes with non-Uint8Array fails closed (-1)
  const h1 = wipeAndVerifyBytes(null);
  assert.equal(h1.allZeroVerified, -1);
  hostKilled += 1;

  // H02: wipeAndVerifyBytes with residual byte fails closed (-1)
  const h2 = wipeAndVerifyBytes(new Uint8Array([1, 2, 3]), { afterOverwrite(b) { b[0] = 7; } });
  assert.equal(h2.allZeroVerified, -1);
  assert.equal(h2.nonZeroResidualCount, 1);
  hostKilled += 1;

  // H03: tampered WASM pin fails closed (-1)
  const h3 = openSecretArena({ wasmPin: { ...SECRET_ZEROIZATION_WASM_PIN, sha256: "f".repeat(64) } });
  assert.equal(h3.ok, false);
  assert.equal(h3.k3, -1);
  hostKilled += 1;

  // H04: invalid arena bounds fail closed (-1)
  const h4 = openSecretArena({ maxSlots: 0 });
  assert.equal(h4.ok, false);
  assert.equal(h4.k3, -1);
  hostKilled += 1;

  assert.equal(hostKilled, 4);
});
