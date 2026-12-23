import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile} from "../../../core/tensor-plugin/wasm/build.mjs";
import {observeMemoryPlatform} from "../../host/platform-observation.mjs";
import {inspectPlatformPayloadBounds} from "../../host/platform-profile.mjs";
import {buildPlatformProfile} from "../../wasm/platform-profile.mjs";

const source = readFileSync(new URL("../../src/platform-profile.fungi", import.meta.url), "utf8");
const {exports: gate} = await compile(source, "platform-profile.fungi");

test("bounded platform comparisons preserve unknown and never imply isolation", () => {
  let cases = 0;
  for (const page of [0, 4096, 8192])
  for (const cap of [-1, 0, 1, 4096, 67108864, 67108865])
  for (const kind of [0, 1, 2, 3])
  for (const limit of [-1, 0, 1, 4096, 67108864])
  for (const observed of [-1, 0, 1]) {
    let expected = 0;
    if (observed === 1 && page === 4096 && cap > 0) {
      if (cap > 67108864) expected = -1;
      else if (kind === 1 && limit >= 0) expected = cap <= limit ? 1 : -1;
      else if (kind === 2 && limit === 0) expected = 1;
    }
    const result = gate.platformPayloadBoundsK3(page, cap, kind, limit, observed);
    assert.equal(result, expected, JSON.stringify([page, cap, kind, limit, observed]));
    for (const isolation of [-1, 0, 1, 2]) {
      assert.equal(gate.platformPayloadBoundsExit(result, isolation), result === 1 && isolation === 1 ? 1 : -1);
    }
    cases++;
  }
  assert.equal(cases, 1080);
});

test("actual platform facts cannot establish isolation", () => {
  const observation = observeMemoryPlatform();
  let result = 0;
  if (observation.reason === "ISOLATION_UNPROVEN") {
    const unlimited = observation.locked.kind === "UNLIMITED";
    // Saturation is exact for comparisons against ceilings at most 64 MiB.
    const limit = unlimited ? 0 : Math.min(observation.locked.bytes, 67108864);
    result = gate.platformPayloadBoundsK3(observation.page, 67108864, unlimited ? 2 : 1, limit, 1);
  }
  assert.equal(observation.evidence, 0);
  assert.equal(gate.platformPayloadBoundsExit(result, observation.evidence), -1);
  const report = inspectPlatformPayloadBounds(67108864);
  assert.equal(report.bounds, result);
  assert.equal(report.isolation, 0);
  assert.equal(report.exit, -1);
  for (const invalid of [-1, 0, 1.5, 2147483648, "4096", undefined]) {
    const refused = inspectPlatformPayloadBounds(invalid);
    assert.equal(refused.bounds, 0);
    assert.equal(refused.exit, -1);
  }
});

test("the diagnostic artifact reproduces the compiled Fungi source", async () => {
  assert.deepEqual(await buildPlatformProfile(), readFileSync(new URL("../../wasm/platform_profile.wasm", import.meta.url)));
});

test("negative controls detect an unbounded ceiling and missing isolation", async () => {
  const ceilingGuard = "if ceiling > 67108864 { return -1 }";
  const isolationGuard = "match isolation {\n    1 => return 1";
  assert.equal(source.split(ceilingGuard).length, 2);
  assert.equal(source.split(isolationGuard).length, 2);
  const ceilingMutant = await compile(source.replace(ceilingGuard, "if ceiling > 67108864 { return 1 }"), "ceiling-control.fungi");
  const isolationMutant = await compile(source.replace(isolationGuard, "match isolation {\n    0 => return 1"), "isolation-control.fungi");
  assert.equal(gate.platformPayloadBoundsK3(4096, 67108865, 1, 67108864, 1), -1);
  assert.equal(ceilingMutant.exports.platformPayloadBoundsK3(4096, 67108865, 1, 67108864, 1), 1);
  assert.equal(gate.platformPayloadBoundsExit(1, 0), -1);
  assert.equal(isolationMutant.exports.platformPayloadBoundsExit(1, 0), 1);
});
