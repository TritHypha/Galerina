import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import * as oracle from "../../../../../archive-ts-packages/galerina-core-sentinel-state/dist/index.js";

function capture(fn) {
  try {
    return { ok: true, value: fn() };
  } catch (err) {
    return { ok: false, name: err?.name, code: err?.code };
  }
}

function strongKey(seed) {
  return new Uint8Array(32).fill(seed);
}

test("WASM build-manifest byte identity holds", async () => {
  const manifest = await buildAll({ write: false });
  assert.deepEqual(Object.keys(manifest.modules), [
    "sentinel_state_traps",
    "serializer_policy",
    "atomic_writer_policy",
    "cold_boot_policy",
  ]);
});

test("K3 verdicts fail closed on +1 ALLOW, -1 DENY, and 0 UNKNOWN", () => {
  const { traps, serializer, writer, coldBoot } = fungi.wasm;

  assert.equal(traps.trapVerdictK3(0), 1);
  for (let c = 1; c <= 13; c++) assert.equal(traps.trapVerdictK3(c), -1);
  assert.equal(traps.trapVerdictK3(-1), 0);
  assert.equal(traps.trapVerdictK3(14), 0);
  assert.equal(traps.trapFamily(1), 1);
  assert.equal(traps.trapFamily(10), 1);
  assert.equal(traps.trapFamily(11), 2);
  assert.equal(traps.trapFamily(13), 2);
  assert.equal(traps.trapFamily(0), 0);

  assert.equal(serializer.constructorVerdictK3(1, 0, 1, 1, 1), 1);
  assert.equal(serializer.constructorVerdictK3(1, 1, 1, 1, 1), -1);
  assert.equal(serializer.constructorVerdictK3(0, 0, 0, 0, 0), -1);
  assert.equal(serializer.constructorVerdictK3(1, 0, 1, 1, 0), -1);
  assert.equal(serializer.constructorVerdictK3(2, 0, 1, 1, 1), 0);

  assert.equal(serializer.serializeVerdictK3(1, 1, 1, 1), 1);
  assert.equal(serializer.serializeVerdictK3(0, 1, 1, 1), -1);
  assert.equal(serializer.serializeVerdictK3(1, 1, 0, 1), -1);
  assert.equal(serializer.serializeVerdictK3(1, 1, 1, 0), -1);
  assert.equal(serializer.serializeVerdictK3(2, 1, 1, 1), 0);

  assert.equal(serializer.verifyVerdictK3(1, 1, 1, 1, 1, 1), 1);
  assert.equal(serializer.verifyVerdictK3(1, 1, 1, 1, 1, 0), -1);
  assert.equal(serializer.verifyVerdictK3(1, 1, 2, 1, 1, 1), 0);

  assert.equal(serializer.deserializeVerdictK3(1, 1), 1);
  assert.equal(serializer.deserializeVerdictK3(1, 0), -1);
  assert.equal(serializer.deserializeVerdictK3(2, 1), 0);

  assert.equal(writer.snapshotNameVerdictK3(1, 1, 0), 1);
  assert.equal(writer.snapshotNameVerdictK3(1, 1, 1), -1);
  assert.equal(writer.snapshotNameVerdictK3(2, 1, 0), 0);

  assert.equal(writer.containmentVerdictK3(1, 0), 1);
  assert.equal(writer.containmentVerdictK3(1, 1), -1);
  assert.equal(writer.containmentVerdictK3(2, 0), 0);

  assert.equal(writer.specialFileVerdictK3(0, 0), 1);
  assert.equal(writer.specialFileVerdictK3(1, 0), -1);
  assert.equal(writer.specialFileVerdictK3(0, 1), -1);
  assert.equal(writer.specialFileVerdictK3(2, 0), 0);

  assert.equal(writer.writeSizeVerdictK3(1), 1);
  assert.equal(writer.writeSizeVerdictK3(0), -1);
  assert.equal(writer.writeSizeVerdictK3(2), 0);

  assert.equal(writer.readGateVerdictK3(1, 1, 1), 1);
  assert.equal(writer.readGateVerdictK3(1, 0, 1), -1);
  assert.equal(writer.readGateVerdictK3(1, 1, 0), -1);
  assert.equal(writer.readGateVerdictK3(2, 1, 1), 0);

  assert.equal(writer.scrubGateVerdictK3(1, 1, 1), 1);
  assert.equal(writer.scrubGateVerdictK3(0, 1, 1), -1);
  assert.equal(writer.scrubGateVerdictK3(1, 0, 1), -1);
  assert.equal(writer.scrubGateVerdictK3(2, 1, 1), 0);

  assert.equal(coldBoot.restoreVerdict(1, 1), 1);
  assert.equal(coldBoot.restoreVerdict(1, 0), -1);
  assert.equal(coldBoot.restoreVerdict(0, 1), -1);
  assert.equal(coldBoot.restoreVerdict(2, 1), 0);

  assert.equal(coldBoot.orchestratorConfigVerdictK3(1, 1), 1);
  assert.equal(coldBoot.orchestratorConfigVerdictK3(0, 1), -1);
  assert.equal(coldBoot.orchestratorConfigVerdictK3(2, 1), 0);

  assert.equal(coldBoot.checkpointVerdictK3(0, 1), 1);
  assert.equal(coldBoot.checkpointVerdictK3(1, 1), -1);
  assert.equal(coldBoot.checkpointVerdictK3(0, 0), -1);
  assert.equal(coldBoot.checkpointVerdictK3(2, 1), 0);

  assert.equal(coldBoot.restoreAuthorityCheckVerdictK3(1, 1, 1), 1);
  assert.equal(coldBoot.restoreAuthorityCheckVerdictK3(1, 1, 0), -1);
  assert.equal(coldBoot.restoreAuthorityCheckVerdictK3(2, 1, 1), 0);

  assert.equal(coldBoot.restoreGateVerdictK3(0, 1, 1, 1, 1), 1);
  assert.equal(coldBoot.restoreGateVerdictK3(1, 1, 1, 1, 1), -1);
  assert.equal(coldBoot.restoreGateVerdictK3(0, 0, 1, 1, 1), -1);
  assert.equal(coldBoot.restoreGateVerdictK3(0, 1, 0, 1, 1), -1);
  assert.equal(coldBoot.restoreGateVerdictK3(0, 1, 1, 0, 1), -1);
  assert.equal(coldBoot.restoreGateVerdictK3(0, 1, 1, 1, 0), -1);
  assert.equal(coldBoot.restoreGateVerdictK3(2, 1, 1, 1, 1), 0);

  assert.equal(coldBoot.persistedFloorVerdictK3(1, 1, 1), 1);
  assert.equal(coldBoot.persistedFloorVerdictK3(0, 1, 1), -1);
  assert.equal(coldBoot.persistedFloorVerdictK3(1, 1, 0), -1);
  assert.equal(coldBoot.persistedFloorVerdictK3(2, 1, 1), 0);
});

test("Differential parity: StateSerializer vs TypeScript oracle", () => {
  const key = strongKey(9);
  const badOpts = [
    undefined,
    {},
    { hmacKey: new Uint8Array(32) },
    { hmacKey: new Uint8Array(16).fill(1) },
    { hmacKey: key, keyProvider: { active: () => null, resolve: () => null } },
    { keyProvider: { active: () => null } },
  ];
  for (const opts of badOpts) {
    assert.deepEqual(
      capture(() => new fungi.StateSerializer(opts)),
      capture(() => new oracle.StateSerializer(opts)),
    );
  }

  const sf = new fungi.StateSerializer({ hmacKey: key });
  const so = new oracle.StateSerializer({ hmacKey: key });
  const snapF = sf.serialize({ a: 1, b: "ok" }, 42);
  const snapO = so.serialize({ a: 1, b: "ok" }, 42);
  assert.deepEqual(snapF, snapO);
  assert.equal(sf.verify(snapF), so.verify(snapO));
  assert.deepEqual(sf.deserialize(snapF), so.deserialize(snapO));

  // Tampered snapshot
  const tampered = { ...snapF, logicalTick: 43 };
  assert.equal(sf.verify(tampered), so.verify(tampered));
  assert.deepEqual(
    capture(() => sf.deserialize(tampered)),
    capture(() => so.deserialize(tampered)),
  );
  // Negative tick & unserializable payload
  assert.deepEqual(
    capture(() => sf.serialize({ x: 1 }, -1)),
    capture(() => so.serialize({ x: 1 }, -1)),
  );
  assert.deepEqual(
    capture(() => sf.serialize(undefined, 1)),
    capture(() => so.serialize(undefined, 1)),
  );
});

test("Differential parity: AtomicWriter & ColdBootOrchestrator vs TypeScript oracle", () => {
  const dirF = fs.mkdtempSync(path.join(os.tmpdir(), "lss-fungi-"));
  const dirO = fs.mkdtempSync(path.join(os.tmpdir(), "lss-oracle-"));
  try {
    const key = strongKey(5);
    const sf = new fungi.StateSerializer({ hmacKey: key });
    const so = new oracle.StateSerializer({ hmacKey: key });
    const wf = new fungi.AtomicWriter(dirF);
    const wo = new oracle.AtomicWriter(dirO);
    const auth = fungi.createWasmRestoreVerdictAuthority();

    // Name rejection parity
    for (const badName of ["", "../escape", "a/b", "bad..name"]) {
      assert.deepEqual(
        capture(() => wf.livePath(badName)),
        capture(() => wo.livePath(badName)),
      );
    }

    // Special file refusal parity
    const fifoStub = { isFIFO: () => true, isSymbolicLink: () => false, isFile: () => false };
    const linkStub = { isFIFO: () => false, isSymbolicLink: () => true, isFile: () => false };
    assert.deepEqual(
      capture(() => fungi.refuseSnapshotSpecialFile(fifoStub, "x")),
      capture(() => oracle.refuseSnapshotSpecialFile(fifoStub, "x")),
    );
    assert.deepEqual(
      capture(() => fungi.refuseSnapshotSpecialFile(linkStub, "x")),
      capture(() => oracle.refuseSnapshotSpecialFile(linkStub, "x")),
    );

    // Orchestrator constructor refusal parity
    assert.deepEqual(
      capture(() => new fungi.ColdBootOrchestrator(sf, wf, null)),
      capture(() => new oracle.ColdBootOrchestrator(so, wo, null)),
    );
    assert.deepEqual(
      capture(() => new fungi.ColdBootOrchestrator(sf, wf, auth, -1)),
      capture(() => new oracle.ColdBootOrchestrator(so, wo, auth, -1)),
    );

    const cf = new fungi.ColdBootOrchestrator(sf, wf, auth, 0);
    const co = new oracle.ColdBootOrchestrator(so, wo, auth, 0);

    // Missing snapshot refusal
    assert.deepEqual(capture(() => cf.restore("boot")), capture(() => co.restore("boot")));
    // Reserved name refusal
    assert.deepEqual(
      capture(() => cf.checkpoint("rollback-floor", { x: 1 }, 1)),
      capture(() => co.checkpoint("rollback-floor", { x: 1 }, 1)),
    );

    // Checkpoint & restore parity
    const snapF = cf.checkpoint("boot", { phase: "nominal", count: 3 }, 10);
    const snapO = co.checkpoint("boot", { phase: "nominal", count: 3 }, 10);
    assert.deepEqual(snapF, snapO);
    assert.deepEqual(cf.restore("boot"), co.restore("boot"));

    // Rollback refusal parity
    assert.deepEqual(
      capture(() => cf.checkpoint("boot", { phase: "old" }, 5)),
      capture(() => co.checkpoint("boot", { phase: "old" }, 5)),
    );

    // Scrub parity
    cf.scrub("boot");
    co.scrub("boot");
    assert.deepEqual(capture(() => cf.restore("boot")), capture(() => co.restore("boot")));
  } finally {
    fs.rmSync(dirF, { recursive: true, force: true });
    fs.rmSync(dirO, { recursive: true, force: true });
  }
});
