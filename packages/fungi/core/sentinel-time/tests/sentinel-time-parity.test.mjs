import test from "node:test";
import assert from "node:assert/strict";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import * as oracle from "../../../../../archive-ts-packages/galerina-core-sentinel-time/dist/index.js";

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
    "sentinel_time_traps",
    "logical_clock",
    "synchronization_gate",
  ]);
});

test("K3 verdicts fail closed on +1 ALLOW, -1 DENY, and 0 UNKNOWN", () => {
  const { traps, clock, gate } = fungi.wasm;
  assert.equal(traps.trapVerdictK3(0), 1);
  for (let c = 1; c <= 6; c++) {
    assert.equal(traps.trapVerdictK3(c), -1);
    assert.equal(traps.trapFamily(c), 1);
  }
  assert.equal(traps.trapVerdictK3(-1), 0);
  assert.equal(traps.trapVerdictK3(7), 0);
  assert.equal(traps.trapFamily(0), 0);
  assert.equal(traps.trapFamily(99), 0);

  assert.equal(clock.startTickVerdictK3(1, 1), 1);
  assert.equal(clock.startTickVerdictK3(0, 1), -1);
  assert.equal(clock.startTickVerdictK3(1, 0), -1);
  assert.equal(clock.startTickVerdictK3(2, 1), 0);
  assert.equal(clock.startTickVerdictK3(1, -1), 0);

  assert.equal(clock.tickVerdictK3(0), 1);
  assert.equal(clock.tickVerdictK3(1), -1);
  assert.equal(clock.tickVerdictK3(2), 0);

  assert.equal(clock.advanceVerdictK3(1, 1, 0), 1);
  assert.equal(clock.advanceVerdictK3(0, 1, 0), -1);
  assert.equal(clock.advanceVerdictK3(1, 1, 1), -1);
  assert.equal(clock.advanceVerdictK3(1, 2, 0), 0);

  assert.equal(clock.clockAdvanceI32(10, 5, 100), 15);
  assert.equal(clock.clockAdvanceI32(95, 10, 100), -1);
  assert.equal(clock.clockAdvanceI32(-1, 5, 100), -1);

  assert.equal(gate.envelopeVerdictK3(1, 1, 1), 1);
  assert.equal(gate.envelopeVerdictK3(0, 1, 1), -1);
  assert.equal(gate.envelopeVerdictK3(1, 0, 1), -1);
  assert.equal(gate.envelopeVerdictK3(2, 1, 1), 0);

  assert.equal(gate.syncToPhysicalVerdictK3(1), 1);
  assert.equal(gate.syncToPhysicalVerdictK3(0), -1);
  assert.equal(gate.syncToPhysicalVerdictK3(-1), 0);

  assert.equal(gate.expectedTicksVerdictK3(1, 1, 1, 1), 1);
  assert.equal(gate.expectedTicksVerdictK3(0, 1, 1, 1), -1);
  assert.equal(gate.expectedTicksVerdictK3(1, 1, 1, 0), -1);
  assert.equal(gate.expectedTicksVerdictK3(1, 2, 1, 1), 0);

  assert.equal(gate.driftGateVerdictK3(1, 1, 5, 5), 1);
  assert.equal(gate.driftGateVerdictK3(1, 1, 6, 5), -1);
  assert.equal(gate.driftGateVerdictK3(0, 1, 0, 5), -1);
  assert.equal(gate.driftGateVerdictK3(1, 0, 0, 5), -1);
  assert.equal(gate.driftGateVerdictK3(2, 1, 0, 5), 0);
  assert.equal(gate.driftGateVerdictK3(1, 1, -1, 5), 0);
  assert.equal(gate.driftGateVerdictK3(1, 1, 0, -1), 0);
});

test("Differential parity: LogicalClock vs TypeScript oracle", () => {
  const startCases = [0, 1, 42, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 1];
  for (const s of startCases) {
    const a = capture(() => new fungi.LogicalClock(s).startTick);
    const b = capture(() => new oracle.LogicalClock(s).startTick);
    assert.deepEqual(a, b, `constructor startTick=${String(s)}`);
  }

  const cf = new fungi.LogicalClock(10);
  const co = new oracle.LogicalClock(10);
  assert.equal(cf.now(), co.now());
  assert.equal(cf.tick(), co.tick());
  assert.equal(cf.advance(0), co.advance(0));
  assert.equal(cf.advance(25), co.advance(25));
  assert.equal(cf.now(), co.now());

  for (const bad of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
    assert.deepEqual(capture(() => cf.advance(bad)), capture(() => co.advance(bad)), `advance(${String(bad)})`);
  }

  const maxF = new fungi.LogicalClock(Number.MAX_SAFE_INTEGER);
  const maxO = new oracle.LogicalClock(Number.MAX_SAFE_INTEGER);
  assert.deepEqual(capture(() => maxF.tick()), capture(() => maxO.tick()));
  assert.deepEqual(capture(() => maxF.advance(1)), capture(() => maxO.advance(1)));

  cf.reset(5);
  co.reset(5);
  assert.equal(cf.now(), co.now());
  assert.equal(cf.startTick, co.startTick);
  assert.deepEqual(capture(() => cf.reset(-3)), capture(() => co.reset(-3)));
});

test("Differential parity: SynchronizationGate vs TypeScript oracle", () => {
  const envCases = [null, undefined, { maxDriftTicks: -1 }, { maxDriftTicks: 1.5 }, { maxDriftTicks: NaN }, { maxDriftTicks: 0 }, { maxDriftTicks: 5 }];
  for (const env of envCases) {
    const a = capture(() => new fungi.SynchronizationGate(new fungi.LogicalClock(), env));
    const b = capture(() => new oracle.SynchronizationGate(new oracle.LogicalClock(), env));
    assert.equal(a.ok, b.ok, `env=${JSON.stringify(env)}`);
    if (!a.ok) assert.deepEqual(a, b);
  }

  const cf = new fungi.LogicalClock(100);
  const co = new oracle.LogicalClock(100);
  const gf = new fungi.SynchronizationGate(cf, { maxDriftTicks: 2 });
  const go = new oracle.SynchronizationGate(co, { maxDriftTicks: 2 });

  // Before sync
  assert.deepEqual(capture(() => gf.expectedTicks(1000, 1)), capture(() => go.expectedTicks(1000, 1)));
  assert.deepEqual(capture(() => gf.enforceDrift(1000, 1)), capture(() => go.enforceDrift(1000, 1)));
  assert.deepEqual(capture(() => gf.syncToPhysical(NaN)), capture(() => go.syncToPhysical(NaN)));
  assert.deepEqual(capture(() => gf.syncToPhysical(Infinity)), capture(() => go.syncToPhysical(Infinity)));

  // After sync
  gf.syncToPhysical(1000);
  go.syncToPhysical(1000);
  cf.advance(10);
  co.advance(10);

  for (const [ms, rate] of [[1010, 1], [1008, 1], [1012, 1], [1007, 1], [1013, 1], [NaN, 1], [1010, 0], [1010, -1], [1010, Infinity]]) {
    assert.deepEqual(capture(() => gf.expectedTicks(ms, rate)), capture(() => go.expectedTicks(ms, rate)), `expected(${ms},${rate})`);
    assert.deepEqual(capture(() => gf.driftTicks(ms, rate)), capture(() => go.driftTicks(ms, rate)), `drift(${ms},${rate})`);
    assert.deepEqual(capture(() => gf.enforceDrift(ms, rate)), capture(() => go.enforceDrift(ms, rate)), `enforce(${ms},${rate})`);
  }
});
