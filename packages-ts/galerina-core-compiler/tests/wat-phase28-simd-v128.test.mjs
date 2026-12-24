import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assembleWAT,
  emitPhase28K3BitplaneSimdWAT,
  emitPhase28F32x4DotSimdWAT,
} from "./runtime-testing.mjs";

// Wire K3 values: TRUE = 1, FALSE = -1, UNKNOWN = -128 (internal ordered = 0)
const K3_TRUE = 1;
const K3_FALSE = -1;
const K3_UNKNOWN_WIRE = -128;

function packK3WireToBitplanes(trits, byteLen) {
  const pos = new Uint8Array(byteLen);
  const neg = new Uint8Array(byteLen);
  for (let i = 0; i < trits.length; i++) {
    const byteIdx = i >>> 3;
    const bit = 1 << (i & 7);
    if (trits[i] === K3_TRUE) pos[byteIdx] |= bit;
    else if (trits[i] === K3_FALSE) neg[byteIdx] |= bit;
    // UNKNOWN (-128 wire / 0 internal) leaves both bits 0
  }
  return { pos, neg };
}

function unpackBitplanesToK3Wire(pos, neg, count) {
  const out = new Int8Array(count);
  for (let i = 0; i < count; i++) {
    const byteIdx = i >>> 3;
    const bit = 1 << (i & 7);
    const p = (pos[byteIdx] & bit) !== 0;
    const n = (neg[byteIdx] & bit) !== 0;
    if (p && n) throw new Error("Illegal K3 bitplane state (1,1) at index " + i);
    out[i] = p ? K3_TRUE : n ? K3_FALSE : K3_UNKNOWN_WIRE;
  }
  return out;
}

function refMeet(a, b) {
  if (a === K3_FALSE || b === K3_FALSE) return K3_FALSE;
  if (a === K3_TRUE && b === K3_TRUE) return K3_TRUE;
  return K3_UNKNOWN_WIRE;
}

function refJoin(a, b) {
  if (a === K3_TRUE || b === K3_TRUE) return K3_TRUE;
  if (a === K3_FALSE && b === K3_FALSE) return K3_FALSE;
  return K3_UNKNOWN_WIRE;
}

function refNeg(a) {
  if (a === K3_TRUE) return K3_FALSE;
  if (a === K3_FALSE) return K3_TRUE;
  return K3_UNKNOWN_WIRE;
}

describe("Phase 28 WASM v128 SIMD kernels (K3 bitplanes + f32x4 dot)", () => {
  it("assembles and executes k3_meet_v128, k3_join_v128, k3_negate_v128 with 100% truth-table parity across 1024 trits", async () => {
    const wat = emitPhase28K3BitplaneSimdWAT({ initialPages: 2 });
    const asm = await assembleWAT(wat);
    assert.equal(asm.valid, true, "K3 v128 SIMD WAT must assemble cleanly");
    const { instance } = await WebAssembly.instantiate(asm.wasm, {});
    const ex = instance.exports;
    const mem = new Uint8Array(ex.memory.buffer);

    const count = 1024;
    const byteLen = count / 8; // 128 bytes (8 x 16-byte v128 lanes)
    const vals = [K3_FALSE, K3_UNKNOWN_WIRE, K3_TRUE];
    const tritsA = new Int8Array(count);
    const tritsB = new Int8Array(count);
    for (let i = 0; i < count; i++) {
      tritsA[i] = vals[i % 3];
      tritsB[i] = vals[Math.floor(i / 3) % 3];
    }

    const a = packK3WireToBitplanes(tritsA, byteLen);
    const b = packK3WireToBitplanes(tritsB, byteLen);
    const pPosA = 0, pNegA = 256, pPosB = 512, pNegB = 768, pPosOut = 1024, pNegOut = 1280;
    mem.set(a.pos, pPosA);
    mem.set(a.neg, pNegA);
    mem.set(b.pos, pPosB);
    mem.set(b.neg, pNegB);

    assert.equal(ex.k3_invalid_mask_v128(pPosA, pNegA, byteLen), 0);

    // MEET
    ex.k3_meet_v128(pPosA, pNegA, pPosB, pNegB, pPosOut, pNegOut, byteLen);
    assert.equal(ex.k3_invalid_mask_v128(pPosOut, pNegOut, byteLen), 0);
    const meetOut = unpackBitplanesToK3Wire(mem.subarray(pPosOut, pPosOut + byteLen), mem.subarray(pNegOut, pNegOut + byteLen), count);
    for (let i = 0; i < count; i++) assert.equal(meetOut[i], refMeet(tritsA[i], tritsB[i]));

    // JOIN
    ex.k3_join_v128(pPosA, pNegA, pPosB, pNegB, pPosOut, pNegOut, byteLen);
    assert.equal(ex.k3_invalid_mask_v128(pPosOut, pNegOut, byteLen), 0);
    const joinOut = unpackBitplanesToK3Wire(mem.subarray(pPosOut, pPosOut + byteLen), mem.subarray(pNegOut, pNegOut + byteLen), count);
    for (let i = 0; i < count; i++) assert.equal(joinOut[i], refJoin(tritsA[i], tritsB[i]));

    // NEGATE
    ex.k3_negate_v128(pPosA, pNegA, pPosOut, pNegOut, byteLen);
    assert.equal(ex.k3_invalid_mask_v128(pPosOut, pNegOut, byteLen), 0);
    const negOut = unpackBitplanesToK3Wire(mem.subarray(pPosOut, pPosOut + byteLen), mem.subarray(pNegOut, pNegOut + byteLen), count);
    for (let i = 0; i < count; i++) assert.equal(negOut[i], refNeg(tritsA[i]));

    // Fail-closed detection of corrupted (1,1) bitplane cell
    mem[pPosOut + 7] |= 0x04;
    mem[pNegOut + 7] |= 0x04;
    assert.equal(ex.k3_invalid_mask_v128(pPosOut, pNegOut, byteLen), 1);
  });

  it("assembles and executes f32x4_dot with exact parity on aligned (256) and unaligned (19) Float32 vectors", async () => {
    const wat = emitPhase28F32x4DotSimdWAT({ initialPages: 2 });
    const asm = await assembleWAT(wat);
    assert.equal(asm.valid, true, "f32x4_dot WAT must assemble cleanly");
    const { instance } = await WebAssembly.instantiate(asm.wasm, {});
    const ex = instance.exports;
    const f32 = new Float32Array(ex.memory.buffer);

    for (const n of [16, 19, 256]) {
      const aOff = 0;
      const bOff = 512; // float index 512 -> byte offset 2048
      let expected = 0;
      for (let i = 0; i < n; i++) {
        const av = ((i % 7) - 3) * 0.25;
        const bv = ((i % 5) - 2) * 0.5;
        f32[aOff + i] = av;
        f32[bOff + i] = bv;
        expected += av * bv;
      }
      const got = ex.f32x4_dot(aOff * 4, bOff * 4, n);
      assert.ok(Math.abs(got - expected) < 1e-4, `n=${n}: got ${got}, expected ${expected}`);
    }
  });
});
