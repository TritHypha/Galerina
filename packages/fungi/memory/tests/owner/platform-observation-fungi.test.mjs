import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile} from "../../../core/tensor-plugin/wasm/build.mjs";
import {buildPlatformObservation} from "../../wasm/platform-observation.mjs";

const source = readFileSync(new URL("../../src/platform-observation.fungi", import.meta.url), "utf8");
const {exports: gate} = await compile(source, "platform-observation.fungi");

test("platform_observation.wasm reproduces identically and has zero host imports", async () => {
  const a = await buildPlatformObservation();
  const b = await buildPlatformObservation();
  assert.deepEqual(a, b);
  assert.deepEqual(a, readFileSync(new URL("../../wasm/platform_observation.wasm", import.meta.url)));
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(a)).length, 0);
});

test("auxv header, page value, and terminator rules enforce exact K3 verdicts", () => {
  assert.equal(gate.auxvHeaderK3(4, 16), 1);
  assert.equal(gate.auxvHeaderK3(8, 32), 1);
  assert.equal(gate.auxvHeaderK3(4, 7), -1);
  assert.equal(gate.auxvHeaderK3(8, 8), -1);
  assert.equal(gate.auxvHeaderK3(2, 16), -1);
  assert.equal(gate.auxvHeaderK3(8, 4112), -1);
  assert.equal(gate.auxvHeaderK3(8, -1), 0);

  assert.equal(gate.auxvPageValueK3(0, 4096, 1), 1);
  assert.equal(gate.auxvPageValueK3(1, 4096, 1), -1);
  assert.equal(gate.auxvPageValueK3(0, 0, 1), -1);
  assert.equal(gate.auxvPageValueK3(0, 4095, 0), -1);

  assert.equal(gate.auxvTerminatorK3(1, 1, 1, 1), 1);
  assert.equal(gate.auxvTerminatorK3(0, 1, 1, 1), -1);
  assert.equal(gate.auxvTerminatorK3(1, 0, 1, 1), -1);
  assert.equal(gate.auxvTerminatorK3(1, 1, 0, 1), -1);
  assert.equal(gate.auxvTerminatorK3(1, 1, 1, 0), -1);
});

test("lockedLimitLineK3 and lockedLimitOrderK3 enforce bounds and soft<=hard ordering", () => {
  assert.equal(gate.lockedLimitLineK3(64, 1), 1);
  assert.equal(gate.lockedLimitLineK3(16384, 1), 1);
  assert.equal(gate.lockedLimitLineK3(16385, 1), -1);
  assert.equal(gate.lockedLimitLineK3(64, 0), -1);
  assert.equal(gate.lockedLimitLineK3(64, 2), -1);
  assert.equal(gate.lockedLimitLineK3(-1, 1), 0);

  assert.equal(gate.lockedLimitOrderK3(1, 1, 1, 1), 1);
  assert.equal(gate.lockedLimitOrderK3(0, 1, 1, 1), 1);
  assert.equal(gate.lockedLimitOrderK3(0, 1, 1, 0), -1);
  assert.equal(gate.lockedLimitOrderK3(1, 0, 0, 1), -1);
  assert.equal(gate.lockedLimitOrderK3(0, 0, 1, 1), 1);
  assert.equal(gate.lockedLimitOrderK3(0, 0, 0, 1), -1);
  assert.equal(gate.lockedLimitOrderK3(0, 0, 1, 0), -1);
  assert.equal(gate.lockedLimitOrderK3(2, 1, 1, 1), 0);
  assert.equal(gate.lockedLimitOrderK3(0, 2, 1, 1), 0);
});

test("platformObservationStatusK3 and platformObservationExit never grant authority", () => {
  assert.equal(gate.platformObservationStatusK3(1, 1, 8, 1, 1, 1, 1), 1);
  assert.equal(gate.platformObservationStatusK3(1, 1, 4, 1, 1, 1, 1), 1);
  assert.equal(gate.platformObservationStatusK3(0, 1, 8, 1, 1, 1, 1), 0);
  assert.equal(gate.platformObservationStatusK3(1, 0, 8, 1, 1, 1, 1), 0);
  assert.equal(gate.platformObservationStatusK3(1, 1, 2, 1, 1, 1, 1), 0);
  for (const s of [-1, 0, 1, 2]) {
    assert.equal(gate.platformObservationExit(s), -1);
  }
});
