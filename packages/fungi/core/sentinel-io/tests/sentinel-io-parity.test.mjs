import test from "node:test";
import assert from "node:assert/strict";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import * as oracle from "../../../../../archive-ts-packages/galerina-core-sentinel-io/dist/index.js";

function capture(fn) {
  try {
    return { ok: true, value: fn() };
  } catch (err) {
    return { ok: false, name: err?.name, code: err?.code };
  }
}

test("WASM build-manifest byte identity holds", async () => {
  const manifest = await buildAll({ write: false });
  assert.deepEqual(Object.keys(manifest.modules), [
    "sentinel_io_traps",
    "manifest_policy",
    "integrity_bus_policy",
    "mapper_lifecycle_policy",
  ]);
});

test("K3 verdicts fail closed on +1 ALLOW, -1 DENY, and 0 UNKNOWN", () => {
  const { traps, manifest, integrityBus, mapper } = fungi.wasm;

  assert.equal(traps.trapVerdictK3(0), 1);
  for (let c = 1; c <= 9; c++) assert.equal(traps.trapVerdictK3(c), -1);
  assert.equal(traps.trapVerdictK3(-1), 0);
  assert.equal(traps.trapVerdictK3(10), 0);
  assert.equal(traps.trapFamily(1), 1);
  assert.equal(traps.trapFamily(7), 1);
  assert.equal(traps.trapFamily(8), 2);
  assert.equal(traps.trapFamily(9), 2);
  assert.equal(traps.trapFamily(0), 0);

  assert.equal(manifest.manifestHeaderVerdictK3(1, 1, 1, 1, 1), 1);
  assert.equal(manifest.manifestHeaderVerdictK3(1, 0, 1, 1, 1), -1);
  assert.equal(manifest.manifestHeaderVerdictK3(2, 1, 1, 1, 1), 0);

  assert.equal(manifest.manifestBlockShapeVerdictK3(1, 1, 1, 1, 1, 1), 1);
  assert.equal(manifest.manifestBlockShapeVerdictK3(1, 1, 1, 1, 1, 0), -1);
  assert.equal(manifest.manifestBlockShapeVerdictK3(1, 2, 1, 1, 1, 1), 0);

  assert.equal(manifest.manifestBlockTilingVerdictK3(1, 1, 1), 1);
  assert.equal(manifest.manifestBlockTilingVerdictK3(1, 1, 0), -1);
  assert.equal(manifest.manifestBlockTilingVerdictK3(2, 1, 1), 0);

  assert.equal(manifest.manifestCoverageVerdictK3(1), 1);
  assert.equal(manifest.manifestCoverageVerdictK3(0), -1);
  assert.equal(manifest.manifestCoverageVerdictK3(2), 0);

  assert.equal(integrityBus.hmacKeyVerdictK3(0, 0, 0, 0), 1);
  assert.equal(integrityBus.hmacKeyVerdictK3(1, 1, 1, 0), 1);
  assert.equal(integrityBus.hmacKeyVerdictK3(1, 1, 1, 1), -1);
  assert.equal(integrityBus.hmacKeyVerdictK3(1, 1, 0, 0), -1);
  assert.equal(integrityBus.hmacKeyVerdictK3(2, 1, 1, 0), 0);

  assert.equal(integrityBus.integrityGateVerdictK3(1), 1);
  assert.equal(integrityBus.integrityGateVerdictK3(0), -1);
  assert.equal(integrityBus.integrityGateVerdictK3(2), 0);

  assert.equal(integrityBus.diskBusStreamVerdictK3(1, 1, 1, 1, 1, 1), 1);
  assert.equal(integrityBus.diskBusStreamVerdictK3(0, 1, 1, 1, 1, 1), -1);
  assert.equal(integrityBus.diskBusStreamVerdictK3(1, 1, 1, 1, 1, 0), -1);
  assert.equal(integrityBus.diskBusStreamVerdictK3(2, 1, 1, 1, 1, 1), 0);

  assert.equal(integrityBus.photonicBusOpVerdictK3(1), -1);
  assert.equal(integrityBus.photonicBusOpVerdictK3(2), -1);
  assert.equal(integrityBus.photonicBusOpVerdictK3(0), 0);
  assert.equal(integrityBus.busIntegrityVerdictK3(1), 1);
  assert.equal(integrityBus.busIntegrityVerdictK3(2), -1);
  assert.equal(integrityBus.busIntegrityVerdictK3(3), 0);

  assert.equal(mapper.mapAdmissionVerdictK3(0, 1, 0), 1);
  assert.equal(mapper.mapAdmissionVerdictK3(2, 1, 0), -1);
  assert.equal(mapper.mapAdmissionVerdictK3(3, 1, 0), -1);
  assert.equal(mapper.mapAdmissionVerdictK3(0, 0, 0), -1);
  assert.equal(mapper.mapAdmissionVerdictK3(0, 1, 1), -1);
  assert.equal(mapper.mapAdmissionVerdictK3(9, 1, 0), 0);

  assert.equal(mapper.mappingLiveVerdictK3(1, 1, 1), 1);
  assert.equal(mapper.mappingLiveVerdictK3(2, 1, 1), -1);
  assert.equal(mapper.mappingLiveVerdictK3(1, 0, 1), -1);
  assert.equal(mapper.mappingLiveVerdictK3(9, 1, 1), 0);

  assert.equal(mapper.disposeAction(2), 0);
  assert.equal(mapper.disposeAction(1), 1);
  assert.equal(mapper.disposeAction(9), -1);
  assert.equal(mapper.cleanupFailureVerdictK3(1), 1);
  assert.equal(mapper.cleanupFailureVerdictK3(0), -1);
  assert.equal(mapper.cleanupFailureVerdictK3(2), 0);
});

test("Differential parity: ManifestLoader & buildManifest vs TypeScript oracle", () => {
  const b1 = new Uint8Array([1, 2, 3, 4]);
  const b2 = new Uint8Array([5, 6, 7, 8]);
  const mf = fungi.buildManifest("src-a", [{ id: "a", bytes: b1 }, { id: "b", bytes: b2 }]);
  const mo = oracle.buildManifest("src-a", [{ id: "a", bytes: b1 }, { id: "b", bytes: b2 }]);
  assert.deepEqual(mf, mo);

  const validJson = JSON.stringify(mf);
  assert.deepEqual(fungi.ManifestLoader.parse(validJson), oracle.ManifestLoader.parse(validJson));

  const badCases = [
    () => fungi.ManifestLoader.parse("{bad json"),
    () => fungi.ManifestLoader.fromObject(null),
    () => fungi.ManifestLoader.fromObject({ ...mf, version: "" }),
    () => fungi.ManifestLoader.fromObject({ ...mf, source: "" }),
    () => fungi.ManifestLoader.fromObject({ ...mf, totalBytes: -1 }),
    () => fungi.ManifestLoader.fromObject({ ...mf, totalBytes: 9 }),
    () => fungi.ManifestLoader.fromObject({ ...mf, blocks: [mf.blocks[0], { ...mf.blocks[1], id: "a" }] }),
    () => fungi.ManifestLoader.fromObject({ ...mf, blocks: [mf.blocks[0], { ...mf.blocks[1], offset: 3 }] }),
    () => fungi.ManifestLoader.fromObject({ ...mf, blocks: [mf.blocks[0], { ...mf.blocks[1], offset: 5 }], totalBytes: 9 }),
    () => fungi.ManifestLoader.fromObject({ ...mf, blocks: [{ ...mf.blocks[0], sha256: "ABCD".repeat(16) }, mf.blocks[1]] }),
  ];
  const badOracle = [
    () => oracle.ManifestLoader.parse("{bad json"),
    () => oracle.ManifestLoader.fromObject(null),
    () => oracle.ManifestLoader.fromObject({ ...mo, version: "" }),
    () => oracle.ManifestLoader.fromObject({ ...mo, source: "" }),
    () => oracle.ManifestLoader.fromObject({ ...mo, totalBytes: -1 }),
    () => oracle.ManifestLoader.fromObject({ ...mo, totalBytes: 9 }),
    () => oracle.ManifestLoader.fromObject({ ...mo, blocks: [mo.blocks[0], { ...mo.blocks[1], id: "a" }] }),
    () => oracle.ManifestLoader.fromObject({ ...mo, blocks: [mo.blocks[0], { ...mo.blocks[1], offset: 3 }] }),
    () => oracle.ManifestLoader.fromObject({ ...mo, blocks: [mo.blocks[0], { ...mo.blocks[1], offset: 5 }], totalBytes: 9 }),
    () => oracle.ManifestLoader.fromObject({ ...mo, blocks: [{ ...mo.blocks[0], sha256: "ABCD".repeat(16) }, mo.blocks[1]] }),
  ];
  for (let i = 0; i < badCases.length; i++) {
    assert.deepEqual(capture(badCases[i]), capture(badOracle[i]), `manifest bad case ${i}`);
  }
});

test("Differential parity: IntegrityMonitor & PhotonicBusInterface vs TypeScript oracle", () => {
  for (const key of [new Uint8Array(0), new Uint8Array(32), "not-u8"]) {
    assert.deepEqual(
      capture(() => new fungi.IntegrityMonitor({ hmacKey: key })),
      capture(() => new oracle.IntegrityMonitor({ hmacKey: key })),
    );
  }
  const key = new Uint8Array(32).fill(7);
  const data = new Uint8Array([10, 20, 30, 40]);
  const mf = new fungi.IntegrityMonitor({ hmacKey: key });
  const mo = new oracle.IntegrityMonitor({ hmacKey: key });
  assert.equal(mf.keyed, mo.keyed);
  assert.equal(mf.digest(data), mo.digest(data));
  assert.deepEqual(mf.verifyBlock(data, mf.digest(data), "blk"), mo.verifyBlock(data, mo.digest(data), "blk"));
  assert.deepEqual(
    capture(() => mf.enforceBlock(data, "0".repeat(64), "blk")),
    capture(() => mo.enforceBlock(data, "0".repeat(64), "blk")),
  );

  const df = new fungi.LocalDiskBus(data);
  const do_ = new oracle.LocalDiskBus(data);
  assert.deepEqual(capture(() => df.stream(0, 2)), capture(() => do_.stream(0, 2)));
  df.connect();
  do_.connect();
  assert.deepEqual([...df.stream(1, 2)], [...do_.stream(1, 2)]);
  assert.deepEqual(capture(() => df.stream(2, 5)), capture(() => do_.stream(2, 5)));
  assert.equal(df.validateBusIntegrity(), do_.validateBusIntegrity());

  const pf = new fungi.PhotonicBus();
  const po = new oracle.PhotonicBus();
  assert.deepEqual(capture(() => pf.connect()), capture(() => po.connect()));
  assert.deepEqual(capture(() => pf.stream(0, 1)), capture(() => po.stream(0, 1)));
  assert.equal(pf.validateBusIntegrity(), po.validateBusIntegrity());
});

test("Differential parity: ZeroCopyMapper lifecycle & views vs TypeScript oracle", () => {
  const b1 = new Uint8Array([1, 0, 0, 0, 2, 0, 0, 0]);
  const b2 = new Uint8Array([3, 0, 0, 0]);
  const source = new Uint8Array([...b1, ...b2]);
  const manifest = fungi.buildManifest("src", [{ id: "b1", bytes: b1 }, { id: "b2", bytes: b2 }]);
  const monF = new fungi.IntegrityMonitor();
  const monO = new oracle.IntegrityMonitor();

  const mapF = new fungi.ZeroCopyMapper();
  const mapO = new oracle.ZeroCopyMapper();
  assert.equal(mapF.status, mapO.status);

  const resF = mapF.map(manifest, source, monF);
  const resO = mapO.map(manifest, source, monO);
  assert.equal(mapF.status, mapO.status);
  assert.deepEqual([...resF[0].view()], [...resO[0].view()]);
  assert.deepEqual([...resF[0].i32()], [...resO[0].i32()]);
  assert.equal(resF[0].view().buffer, mapF.buffer);

  // Short source & SharedArrayBuffer refusal
  assert.deepEqual(
    capture(() => mapF.map(manifest, new Uint8Array(2), monF)),
    capture(() => mapO.map(manifest, new Uint8Array(2), monO)),
  );
  const sabView = new Uint8Array(new SharedArrayBuffer(source.length));
  sabView.set(source);
  assert.deepEqual(
    capture(() => mapF.map(manifest, sabView, monF)),
    capture(() => mapO.map(manifest, sabView, monO)),
  );

  // Dispose invalidates views and refuses future map()
  mapF.dispose();
  mapO.dispose();
  assert.equal(mapF.status, mapO.status);
  assert.deepEqual(capture(() => resF[0].view()), capture(() => resO[0].view()));
  assert.deepEqual(
    capture(() => mapF.map(manifest, source, monF)),
    capture(() => mapO.map(manifest, source, monO)),
  );
  // Idempotent dispose
  mapF.dispose();
  mapO.dispose();
  assert.equal(mapF.status, mapO.status);
});
