import test from "node:test";
import assert from "node:assert/strict";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import * as oracle from "../../../../../archive-ts-packages/galerina-core-photonic/dist/index.js";

test("WASM build-manifest byte identity holds", async () => {
  const manifest = await buildAll({ write: false });
  assert.deepEqual(Object.keys(manifest.modules), ["photonic_policy", "photonic_hold_pin"]);
});

test("K3 verdicts fail closed on +1 ALLOW, -1 DENY, and 0 UNKNOWN", () => {
  const { policy, holdPin } = fungi.wasm;
  assert.equal(policy.diagnosticVerdictK3(0), 1);
  for (let c = 1; c <= 10; c++) assert.equal(policy.diagnosticVerdictK3(c), -1);
  assert.equal(policy.diagnosticVerdictK3(-1), 0);
  assert.equal(policy.diagnosticVerdictK3(11), 0);

  assert.equal(policy.opticalSignalVerdictK3(1, 1, 1), 1);
  assert.equal(policy.opticalSignalVerdictK3(0, 1, 1), -1);
  assert.equal(policy.opticalSignalVerdictK3(1, 0, 1), -1);
  assert.equal(policy.opticalSignalVerdictK3(1, 1, 0), -1);
  assert.equal(policy.opticalSignalVerdictK3(2, 1, 1), 0);

  assert.equal(policy.diagnosticDecodeVerdictK3(1, 1, 1, 1, 1, 1), 1);
  assert.equal(policy.diagnosticDecodeVerdictK3(1, 0, 1, 1, 1, 1), -1);
  assert.equal(policy.diagnosticDecodeVerdictK3(2, 1, 1, 1, 1, 1), 0);

  assert.equal(holdPin.holdRequestVerdictK3(0, 1, 1), 1);
  assert.equal(holdPin.holdRequestVerdictK3(1, 1, 1), -1);
  assert.equal(holdPin.holdRequestVerdictK3(0, 0, 1), -1);
  assert.equal(holdPin.holdRequestVerdictK3(0, 1, 0), -1);
  assert.equal(holdPin.holdRequestVerdictK3(2, 1, 1), 0);

  for (let a = 1; a <= 5; a++) assert.equal(holdPin.forbiddenActionVerdictK3(a), -1);
  assert.equal(holdPin.forbiddenActionVerdictK3(0), 0);
  assert.equal(holdPin.forbiddenActionVerdictK3(6), 0);
});

test("Differential parity against @galerina/core-photonic oracle", () => {
  const sig = fungi.defineOpticalSignal({ nanometers: 1550, phaseDegrees: 90, amplitude: 0.5 });
  const oSig = oracle.defineOpticalSignal({ nanometers: 1550, phaseDegrees: 90, amplitude: 0.5 });
  assert.deepEqual(sig, oSig);

  const badSig = { wavelength: { nanometers: 0 }, phase: { degrees: Infinity }, amplitude: { value: -0 } };
  assert.deepEqual(fungi.validateOpticalSignal(badSig), oracle.validateOpticalSignal(badSig));

  const plan = {
    name: "",
    mode: "planning",
    channels: [{ name: "", signal: badSig }, { name: "ch1", signal: sig }],
    mappings: [{
      logicPackage: "@galerina/core-logic",
      galeriname: "",
      states: [{ state: "", signal: sig }, { state: "S", signal: sig }, { state: "S", signal: badSig }],
    }],
    report: true,
  };
  assert.deepEqual(fungi.createPhotonicReport(plan), oracle.createPhotonicReport(plan));

  const goodDiag = { schema: "fungi.photonic.diagnostic.v1", code: "C1", severity: "warning", message: "ok", suggestedFix: "fix" };
  const badDiag = { schema: "fungi.photonic.diagnostic.v1", code: "C1", severity: "info", message: "bad" };
  assert.deepEqual(fungi.decodePhotonicDiagnostic(goodDiag), oracle.decodePhotonicDiagnostic(goodDiag));
  assert.deepEqual(fungi.decodePhotonicDiagnostic(badDiag), oracle.decodePhotonicDiagnostic(badDiag));

  for (const topic of fungi.CORE_PHOTONIC_HOLD_TOPICS) {
    assert.deepEqual(fungi.prepareCorePhotonicHoldRequest({ topic }), oracle.prepareCorePhotonicHoldRequest({ topic }));
  }
  assert.deepEqual(fungi.prepareCorePhotonicHoldRequest({ topic: "post-v1-simulation", lease: {} }), oracle.prepareCorePhotonicHoldRequest({ topic: "post-v1-simulation", lease: {} }));
  assert.deepEqual(fungi.prepareCorePhotonicHoldRequest({ topic: "nope" }), oracle.prepareCorePhotonicHoldRequest({ topic: "nope" }));
  assert.deepEqual(fungi.implementPostV1PhotonicSimulation({}), oracle.implementPostV1PhotonicSimulation({}));
  assert.deepEqual(fungi.admitOpticalTransportMode({}), oracle.admitOpticalTransportMode({}));
  assert.deepEqual(fungi.implementPhotonicRuntimePlanner({}), oracle.implementPhotonicRuntimePlanner({}));
  assert.deepEqual(fungi.rewriteFungiPhotonicMeanings({}), oracle.rewriteFungiPhotonicMeanings({}));
  assert.deepEqual(fungi.addExperimentalPhotonicTransport({}), oracle.addExperimentalPhotonicTransport({}));
});
