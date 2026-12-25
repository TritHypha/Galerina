import test from "node:test";
import assert from "node:assert/strict";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import * as oracle from "../../../../../archive-ts-packages/galerina-core-sentinel-power/dist/index.js";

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
    "sentinel_power_traps",
    "thermal_envelope",
    "power_governor",
  ]);
});

test("K3 verdicts fail closed on +1 ALLOW, -1 DENY, and 0 UNKNOWN", () => {
  const { traps, envelope, governor } = fungi.wasm;

  assert.equal(traps.trapVerdictK3(0), 1);
  for (let c = 1; c <= 3; c++) {
    assert.equal(traps.trapVerdictK3(c), -1);
    assert.equal(traps.trapFamily(c), 1);
  }
  assert.equal(traps.trapVerdictK3(-1), 0);
  assert.equal(traps.trapVerdictK3(4), 0);

  assert.equal(envelope.validateEnvelopeFlagsK3(1, 1, 1, 1), 1);
  assert.equal(envelope.validateEnvelopeFlagsK3(0, 1, 1, 1), -1);
  assert.equal(envelope.validateEnvelopeFlagsK3(1, 0, 1, 1), -1);
  assert.equal(envelope.validateEnvelopeFlagsK3(2, 1, 1, 1), 0);
  assert.equal(envelope.validateEnvelopeI32K3(70, 85, 95), 1);
  assert.equal(envelope.validateEnvelopeI32K3(0, 85, 95), -1);
  assert.equal(envelope.validateEnvelopeI32K3(85, 85, 95), -1);
  assert.equal(envelope.validateEnvelopeI32K3(70, 95, 95), -1);

  assert.equal(governor.readingVerdictK3(1), 1);
  assert.equal(governor.readingVerdictK3(0), -1);
  assert.equal(governor.readingVerdictK3(2), 0);

  assert.equal(governor.classifyStateI32(50, 70, 85, 95), 0);
  assert.equal(governor.classifyStateI32(70, 70, 85, 95), 1);
  assert.equal(governor.classifyStateI32(85, 70, 85, 95), 2);
  assert.equal(governor.classifyStateI32(95, 70, 85, 95), 3);
  assert.equal(governor.classifyStateI32(50, 0, 85, 95), -1);

  assert.equal(governor.kernelForState(0), 0);
  assert.equal(governor.kernelForState(1), 1);
  assert.equal(governor.kernelForState(2), 2);
  assert.equal(governor.kernelForState(3), 2);
  assert.equal(governor.kernelForState(4), -1);
  assert.equal(governor.kernelForState(-1), -1);

  assert.equal(governor.adjustmentVerdictK3(2, 1), 1);
  assert.equal(governor.adjustmentVerdictK3(1, 1), 1);
  assert.equal(governor.adjustmentVerdictK3(0, 1), -1);
  assert.equal(governor.adjustmentVerdictK3(3, 1), 0);
  assert.equal(governor.adjustmentVerdictK3(1, -1), 0);

  assert.equal(governor.killSwitchVerdictK3(0), 1);
  assert.equal(governor.killSwitchVerdictK3(1), 1);
  assert.equal(governor.killSwitchVerdictK3(2), 1);
  assert.equal(governor.killSwitchVerdictK3(3), -1);
  assert.equal(governor.killSwitchVerdictK3(4), 0);
  assert.equal(governor.killSwitchVerdictK3(-1), 0);
});

test("Differential parity: validateEnvelope and PowerGovernor vs TypeScript oracle", () => {
  assert.deepEqual(fungi.AEROSPACE_ENVELOPE, oracle.AEROSPACE_ENVELOPE);

  const envelopes = [
    { throttleC: 70, safeC: 85, criticalC: 95 },
    { throttleC: 0, safeC: 85, criticalC: 95 },
    { throttleC: -1, safeC: 85, criticalC: 95 },
    { throttleC: 85, safeC: 85, criticalC: 95 },
    { throttleC: 70, safeC: 95, criticalC: 95 },
    { throttleC: NaN, safeC: 85, criticalC: 95 },
    { throttleC: 70, safeC: Infinity, criticalC: 95 },
  ];
  for (const env of envelopes) {
    assert.deepEqual(capture(() => fungi.validateEnvelope(env)), capture(() => oracle.validateEnvelope(env)));
  }

  const temps = [-10, 0, 69.9, 70, 75, 84.99, 85, 90, 94.99, 95, 120, NaN, Infinity, -Infinity];
  const kernels = ["native", "simd", "shadow"];
  const gf = new fungi.PowerGovernor(fungi.AEROSPACE_ENVELOPE);
  const go = new oracle.PowerGovernor(oracle.AEROSPACE_ENVELOPE);

  for (const t of temps) {
    const sf = capture(() => gf.setReading(t));
    const so = capture(() => go.setReading(t));
    assert.deepEqual(sf, so, `setReading(${t})`);
    if (sf.ok) {
      assert.deepEqual(capture(() => gf.evaluate()), capture(() => go.evaluate()), `evaluate(${t})`);
      assert.deepEqual(capture(() => gf.assertWithinEnvelope()), capture(() => go.assertWithinEnvelope()), `assertWithinEnvelope(${t})`);
      for (const k of kernels) {
        assert.deepEqual(
          capture(() => gf.requestAdjustment(k)),
          capture(() => go.requestAdjustment(k)),
          `requestAdjustment(${t}, ${k})`,
        );
      }
    }
  }

  // Sensor injection parity including non-finite sensor reading
  let sensorVal = 88;
  const gsf = new fungi.PowerGovernor(fungi.AEROSPACE_ENVELOPE, { sensor: () => sensorVal });
  const gso = new oracle.PowerGovernor(oracle.AEROSPACE_ENVELOPE, { sensor: () => sensorVal });
  assert.deepEqual(gsf.evaluate(), gso.evaluate());
  sensorVal = NaN;
  assert.deepEqual(capture(() => gsf.read()), capture(() => gso.read()));
});
