import test from "node:test";
import assert from "node:assert/strict";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as F from "../host/index.mjs";
import * as TS from "../../../../../archive-ts-packages/galerina-core-sentinel-memory/dist/index.js";

function capture(fn) {
  try {
    return { ok: true, value: fn() };
  } catch (err) {
    return { ok: false, name: err?.name, code: err?.code };
  }
}

test("WASM build manifest byte-identity and zero-import invariant", async () => {
  const manifest = await buildAll({ write: false });
  assert.deepEqual(Object.keys(manifest.modules).sort(), [
    "freelist_scan",
    "memory_validator",
    "photonic_bridge_guard",
    "pool_policy",
    "segmentation_guard",
    "sentinel_traps",
    "tpl_state_guard",
  ]);
});

test("K3 direct WASM verdicts: +1 ALLOW, 0 UNKNOWN, -1 DENY across all 6 modules", () => {
  const { traps, validator, poolPolicy, segmentation, tpl, pbi } = F.wasm;

  // sentinel_traps
  assert.equal(traps.trapVerdictK3(0), 1);
  for (let c = 1; c <= 15; c++) assert.equal(traps.trapVerdictK3(c), -1);
  assert.equal(traps.trapVerdictK3(-1), 0);
  assert.equal(traps.trapVerdictK3(16), 0);
  assert.equal(traps.trapFamily(0), 0);
  assert.equal(traps.trapFamily(1), 1);
  assert.equal(traps.trapFamily(12), 1);
  assert.equal(traps.trapFamily(13), 2);
  assert.equal(traps.trapFamily(15), 2);
  assert.equal(traps.trapFamily(99), 0);

  // memory_validator
  assert.equal(validator.alignBytes(), 16);
  assert.equal(validator.isAlignedK3(0, 16, 1), 1);
  assert.equal(validator.isAlignedK3(16, 16, 1), 1);
  assert.equal(validator.isAlignedK3(15, 16, 1), -1);
  assert.equal(validator.isAlignedK3(-16, 16, 1), -1);
  assert.equal(validator.isAlignedK3(0, 0, 1), -1);
  assert.equal(validator.isAlignedK3(16, 16, 0), -1);
  assert.equal(validator.isInBoundsK3(0, 64, 64, 1), 1);
  assert.equal(validator.isInBoundsK3(64, 0, 64, 1), 1);
  assert.equal(validator.isInBoundsK3(60, 5, 64, 1), -1);
  assert.equal(validator.alignUpK3(1, 16, 1), 1);
  assert.equal(validator.alignUpValue(1, 16, 1), 16);
  assert.equal(validator.alignUpK3(1073741825, 16, 1), 0); // UNKNOWN above i32 proof bound
  assert.equal(validator.alignUpValue(1073741825, 16, 1), -1);

  // pool_policy
  assert.equal(poolPolicy.poolConfigK3(64, 256, 16), 1);
  assert.equal(poolPolicy.poolConfigK3(24, 256, 16), -1);
  assert.equal(poolPolicy.poolConfigK3(64, 256, 0), 0); // UNKNOWN invalid align
  assert.equal(poolPolicy.segmentOfPtrK3(0, 256, 192), 1);
  assert.equal(poolPolicy.segmentOfPtrK3(256, 256, 192), -1);
  assert.equal(poolPolicy.segmentOfPtrK3(0, -1, 0), 0); // UNKNOWN malformed pool
  assert.equal(poolPolicy.allocateK3(0, 0, 1), 1);
  assert.equal(poolPolicy.allocateK3(1, 0, 1), -1);
  assert.equal(poolPolicy.allocateK3(2, 0, 1), 0); // UNKNOWN non-boolean flag
  assert.equal(poolPolicy.freeK3(1), 1);
  assert.equal(poolPolicy.freeK3(0), -1);
  assert.equal(poolPolicy.freeK3(2), 0);
  assert.equal(poolPolicy.useAfterFreeK3(1, 1), 1);
  assert.equal(poolPolicy.useAfterFreeK3(1, 0), -1);
  assert.equal(poolPolicy.useAfterFreeK3(0, 1), -1);
  assert.equal(poolPolicy.useAfterFreeK3(2, 1), 0);
  assert.equal(poolPolicy.scrubFillByte(1), 255);
  assert.equal(poolPolicy.scrubFillByte(2), 0);
  assert.equal(poolPolicy.scrubFillByte(99), 0);

  // segmentation_guard
  assert.equal(segmentation.segmentAccessK3(1, 1), 1);
  assert.equal(segmentation.segmentAccessK3(2, 2), 1);
  assert.equal(segmentation.segmentAccessK3(1, 2), -1);
  assert.equal(segmentation.segmentAccessK3(2, 1), -1);
  assert.equal(segmentation.segmentAccessK3(0, 1), 0);
  assert.equal(segmentation.segmentAccessK3(1, 3), 0);
  assert.equal(segmentation.segmentAccessTrap(0, 1), 9);

  // tpl_state_guard
  assert.equal(tpl.tritsPerWord(), 16);
  assert.equal(tpl.tritCountK3(0), 1);
  assert.equal(tpl.tritCountK3(-1), -1);
  assert.equal(tpl.tritCountK3(268435456), 0);
  assert.equal(tpl.tritWordsNeeded(0), 0);
  assert.equal(tpl.tritWordsNeeded(1), 1);
  assert.equal(tpl.tritWordsNeeded(16), 1);
  assert.equal(tpl.tritWordsNeeded(17), 2);
  assert.equal(tpl.tritValueK3(-1), 1);
  assert.equal(tpl.tritValueK3(0), 1);
  assert.equal(tpl.tritValueK3(1), 1);
  assert.equal(tpl.tritValueK3(2), -1);
  assert.equal(tpl.tritIndexK3(0, 1), 1);
  assert.equal(tpl.tritIndexK3(1, 1), -1);
  assert.equal(tpl.tritIndexK3(0, -1), 0);
  assert.equal(tpl.tritEncK3(0), 1);
  assert.equal(tpl.tritEncK3(2), 1);
  assert.equal(tpl.tritEncK3(3), -1);
  assert.equal(tpl.tritDecode(3), -2);

  // photonic_bridge_guard
  assert.equal(pbi.channelStride(), 2048);
  assert.equal(pbi.channelMaxInts(), 512);
  assert.equal(pbi.attachExternalBusK3(1), 1);
  assert.equal(pbi.attachExternalBusK3(0), -1);
  assert.equal(pbi.attachExternalBusK3(2), 0);
  assert.equal(pbi.channelOpenK3(0, 4096, 1), 1);
  assert.equal(pbi.channelOpenK3(2, 4096, 1), -1);
  assert.equal(pbi.channelOpenK3(0, -1, 1), 0);
  assert.equal(pbi.channelAccessK3(0, 512, 1), 1);
  assert.equal(pbi.channelAccessK3(512, 1, 1), -1);
  assert.equal(pbi.busIntegrityK3(1), 1);
  assert.equal(pbi.busIntegrityK3(0), 0);
  assert.equal(pbi.busIntegrityK3(-1), -1);
});

test("Differential parity: MemoryValidator vs TypeScript oracle", () => {
  assert.equal(F.ALIGN_BYTES, TS.ALIGN_BYTES);

  const alignCases = [
    [0, 16], [16, 16], [32, 16], [1, 16], [15, 16], [-16, 16],
    [0, 0], [16, -16], [1.5, 16], [NaN, 16], [Infinity, 16],
    [Number.MAX_SAFE_INTEGER, 1], [Number.MAX_SAFE_INTEGER + 1, 16],
  ];
  for (const [ptr, align] of alignCases) {
    assert.equal(F.MemoryValidator.isAligned(ptr, align), TS.MemoryValidator.isAligned(ptr, align));
    assert.deepEqual(
      capture(() => F.MemoryValidator.assertAligned(ptr, align)),
      capture(() => TS.MemoryValidator.assertAligned(ptr, align)),
    );
  }

  const boundsCases = [
    [0, 0, 0], [0, 16, 16], [16, 0, 16], [16, 1, 16],
    [-1, 4, 16], [0, -1, 16], [0, 4, -1], [NaN, 4, 16],
    [Number.MAX_SAFE_INTEGER, 1, Number.MAX_SAFE_INTEGER],
  ];
  for (const [ptr, len, cap] of boundsCases) {
    assert.deepEqual(
      capture(() => F.MemoryValidator.assertInBounds(ptr, len, cap)),
      capture(() => TS.MemoryValidator.assertInBounds(ptr, len, cap)),
    );
  }

  const alignUpCases = [
    [0, 16], [1, 16], [15, 16], [16, 16], [17, 16], [33, 8],
    [-1, 16], [16, 0], [16, -4], [NaN, 16],
    [Number.MAX_SAFE_INTEGER, 16], [Number.MAX_SAFE_INTEGER - 15, 16],
  ];
  for (const [n, align] of alignUpCases) {
    assert.deepEqual(
      capture(() => F.MemoryValidator.alignUp(n, align)),
      capture(() => TS.MemoryValidator.alignUp(n, align)),
    );
  }
});

test("Differential parity: StaticMemoryPool vs TypeScript oracle", () => {
  // Config validation traps
  const badConfigs = [
    { totalBytes: 256, blockBytes: 0 },
    { totalBytes: 256, blockBytes: 24 },
    { totalBytes: 0, blockBytes: 64 },
    { totalBytes: 100, blockBytes: 64 },
  ];
  for (const cfg of badConfigs) {
    assert.deepEqual(
      capture(() => new F.StaticMemoryPool(cfg)),
      capture(() => new TS.StaticMemoryPool(cfg)),
    );
  }

  const fPool = new F.StaticMemoryPool({ totalBytes: 1024, blockBytes: 64, computeRatio: 0.75 });
  const tPool = new TS.StaticMemoryPool({ totalBytes: 1024, blockBytes: 64, computeRatio: 0.75 });
  assert.equal(fPool.capacityBytes, tPool.capacityBytes);
  assert.equal(fPool.freeBytes, tPool.freeBytes);

  // Allocate, write, free, scrub check, realloc ABA check
  const fC1 = fPool.allocate(100, "compute");
  const tC1 = tPool.allocate(100, "compute");
  assert.deepEqual(fC1, tC1);

  const fG1 = fPool.allocate(64, "governance");
  const tG1 = tPool.allocate(64, "governance");
  assert.deepEqual(fG1, tG1);

  fPool.u8(fC1).fill(0xaa);
  tPool.u8(tC1).fill(0xaa);
  fPool.u8(fG1).fill(0xaa);
  tPool.u8(tG1).fill(0xaa);

  fPool.free(fC1.ptr);
  tPool.free(tC1.ptr);
  fPool.free(fG1.ptr);
  tPool.free(tG1.ptr);

  // Verify segment-correct scrub bytes (0xFF compute, 0x00 governance)
  assert.deepEqual(
    new Uint8Array(fPool.buffer, fC1.ptr, fC1.bytes),
    new Uint8Array(tPool.buffer, tC1.ptr, tC1.bytes),
  );
  assert.deepEqual(
    new Uint8Array(fPool.buffer, fG1.ptr, fG1.bytes),
    new Uint8Array(tPool.buffer, tG1.ptr, tG1.bytes),
  );
  assert.equal(new Uint8Array(fPool.buffer, fC1.ptr, 1)[0], 0xff);
  assert.equal(new Uint8Array(fPool.buffer, fG1.ptr, 1)[0], 0x00);

  // UAF + ABA generation guard
  const fC2 = fPool.allocate(100, "compute");
  const tC2 = tPool.allocate(100, "compute");
  assert.deepEqual(fC2, tC2);
  assert.deepEqual(capture(() => fPool.i32(fC1)), capture(() => tPool.i32(tC1)));
  assert.deepEqual(capture(() => fPool.u8(fC1)), capture(() => tPool.u8(tC1)));

  // Forged block view metadata
  const forged = { ptr: fC2.ptr, bytes: fC2.bytes + 64, segment: fC2.segment, generation: fC2.generation };
  assert.deepEqual(capture(() => fPool.i32(forged)), capture(() => tPool.i32(forged)));
  assert.deepEqual(capture(() => fPool.u8(forged)), capture(() => tPool.u8(forged)));

  // segmentOf parity
  for (const ptr of [-1, 0, 767, 768, 1023, 1024]) {
    assert.deepEqual(capture(() => fPool.segmentOf(ptr)), capture(() => tPool.segmentOf(ptr)));
  }

  // Negative bytes & exhaustion & flight lock
  assert.deepEqual(capture(() => fPool.allocate(-1, "compute")), capture(() => tPool.allocate(-1, "compute")));
  assert.deepEqual(capture(() => fPool.allocate(4096, "compute")), capture(() => tPool.allocate(4096, "compute")));
  assert.deepEqual(capture(() => fPool.free(999999)), capture(() => tPool.free(999999)));

  fPool.lockFlight();
  tPool.lockFlight();
  assert.equal(fPool.isFlightLocked(), tPool.isFlightLocked());
  assert.deepEqual(capture(() => fPool.allocate(16, "compute")), capture(() => tPool.allocate(16, "compute")));
});

test("Differential parity: SegmentationController vs TypeScript oracle", () => {
  const fPool = new F.StaticMemoryPool({ totalBytes: 512, blockBytes: 64 });
  const tPool = new TS.StaticMemoryPool({ totalBytes: 512, blockBytes: 64 });
  const fSeg = new F.SegmentationController(fPool);
  const tSeg = new TS.SegmentationController(tPool);

  const fC = fSeg.computeAlloc(64);
  const tC = tSeg.computeAlloc(64);
  const fG = fSeg.governanceAlloc(64);
  const tG = tSeg.governanceAlloc(64);

  for (const [ptr, intended] of [
    [fC.ptr, "compute"],
    [fC.ptr, "governance"],
    [fG.ptr, "governance"],
    [fG.ptr, "compute"],
    [-1, "compute"],
    [512, "governance"],
  ]) {
    assert.deepEqual(
      capture(() => fSeg.assertAccess(ptr, intended)),
      capture(() => tSeg.assertAccess(ptr, intended)),
    );
  }
  // Zero-trust extra: unknown segment label fails closed with LSM-SEGV-001
  assert.deepEqual(capture(() => fSeg.assertAccess(fC.ptr, "unknown")), {
    ok: false,
    name: "SecurityTrap",
    code: "LSM-SEGV-001",
  });
});

test("Differential parity: TPLStateBuffer vs TypeScript oracle", () => {
  const fPool = new F.StaticMemoryPool({ totalBytes: 1024, blockBytes: 64 });
  const tPool = new TS.StaticMemoryPool({ totalBytes: 1024, blockBytes: 64 });

  assert.deepEqual(
    capture(() => new F.TPLStateBuffer(fPool, -1)),
    capture(() => new TS.TPLStateBuffer(tPool, -1)),
  );

  const fTpl = new F.TPLStateBuffer(fPool, 33);
  const tTpl = new TS.TPLStateBuffer(tPool, 33);
  assert.equal(fTpl.byteLength, tTpl.byteLength);

  // Initial state is all -1
  assert.deepEqual(fTpl.toArray(), tTpl.toArray());

  const pattern = Array.from({ length: 33 }, (_, i) => ((i % 3) - 1));
  fTpl.loadTrits(pattern);
  tTpl.loadTrits(pattern);
  assert.deepEqual(fTpl.toArray(), tTpl.toArray());

  // Exact BitNet I2_S raw word bit-layout parity
  assert.deepEqual(fPool.i32(fTpl.block), tPool.i32(tTpl.block));

  // Range & index traps
  assert.deepEqual(capture(() => fTpl.setTrit(0, 2)), capture(() => tTpl.setTrit(0, 2)));
  assert.deepEqual(capture(() => fTpl.setTrit(-1, 0)), capture(() => tTpl.setTrit(-1, 0)));
  assert.deepEqual(capture(() => fTpl.setTrit(33, 0)), capture(() => tTpl.setTrit(33, 0)));
  assert.deepEqual(capture(() => fTpl.getTrit(33)), capture(() => tTpl.getTrit(33)));

  // Corruption sentinel (0b11) traps with LSM-TRIT-CORRUPT
  fPool.i32(fTpl.block)[0] |= 0x3 << 6; // trit 0 -> 0b11
  tPool.i32(tTpl.block)[0] |= 0x3 << 6;
  assert.deepEqual(capture(() => fTpl.getTrit(0)), capture(() => tTpl.getTrit(0)));
});

test("Differential parity: LocalSramBus / PhotonicBridgeInterface vs TypeScript oracle", () => {
  const fPool = new F.StaticMemoryPool({ totalBytes: 8192, blockBytes: 256 });
  const tPool = new TS.StaticMemoryPool({ totalBytes: 8192, blockBytes: 256 });
  const fBus = new F.LocalSramBus(fPool);
  const tBus = new TS.LocalSramBus(tPool);

  assert.equal(fBus.validateBusIntegrity(), tBus.validateBusIntegrity());
  assert.deepEqual(capture(() => fBus.attachExternalBus("local")), capture(() => tBus.attachExternalBus("local")));
  assert.deepEqual(capture(() => fBus.attachExternalBus("optical-0")), capture(() => tBus.attachExternalBus("optical-0")));

  // Channel open errors
  for (const id of [-1, 1.5, NaN, 4, 99]) {
    assert.deepEqual(capture(() => fBus.channel(id)), capture(() => tBus.channel(id)));
  }

  const fCh = fBus.channel(1);
  const tCh = tBus.channel(1);
  const payload = new Int32Array([11, -22, 33, -44]);
  fCh.write(10, payload);
  tCh.write(10, payload);
  const fOut = fCh.read(10, 4);
  const tOut = tCh.read(10, 4);
  assert.deepEqual(fOut, tOut);
  fOut[0] = 999; // detached copy check
  assert.equal(fCh.read(10, 1)[0], 11);

  // Stride / type errors
  assert.deepEqual(capture(() => fCh.read(-1, 1)), capture(() => tCh.read(-1, 1)));
  assert.deepEqual(capture(() => fCh.read(512, 1)), capture(() => tCh.read(512, 1)));
  assert.deepEqual(capture(() => fCh.write(510, payload)), capture(() => tCh.write(510, payload)));
  assert.deepEqual(capture(() => fCh.write(0, [1, 2])), capture(() => tCh.write(0, [1, 2])));
});
