import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compile, sha } from '../../packages/fungi/core/tensor-plugin/wasm/build.mjs';
import { gates, worker } from '../../packages/fungi/core/hardware-sensor-plugin/artifacts.mjs';
import { evaluate, limitUnverifiedCpuOrigin } from '../../packages/fungi/core/hardware-sensor-plugin/index.mjs';

const core = new URL('../../packages/fungi/core/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('hardware-sensor-plugin/native/manifest.json', core)));

test('reviewed sensor artifacts and pure policy sources agree', async () => {
  // Verify the pinned executable without starting it or querying local hardware.
  assert.ok(worker());
  for (const [name, source] of [
    ['hardware_sensor', 'hardware-sensor-plugin/src/hardware_sensor.fungi'],
    ['gpu_governance', 'gpu-governance/gpu_governance.fungi'],
    ['thermal_taper_controller', 'compute-pacing/thermal_taper_controller.fungi'],
  ]) {
    gates(name); // Checks the pinned artifact and rejects imports.
    const result = await compile(readFileSync(new URL(source, core), 'utf8'), name + '.fungi');
    assert.equal(sha(result.wasm), manifest.artifacts[`wasm/${name}.wasm`], name);
  }
});

test('missing, stale, hot and throttled observations cannot authorize work', () => {
  const gpu = [43,90,38000,115000,115000,645,15,0,3100,3000,190000,6144];
  const cpu = [49,29,3300,0,0];
  const check = (g, c) => evaluate([g,c,10], 1, performance.now()).verdict;
  assert.equal(check(gpu, cpu), 1);
  assert.notEqual(check(gpu, [-128,-128,-128,-128,-128]), 1);
  assert.notEqual(check(gpu, [49,29,3300,0,5000]), 1);
  assert.notEqual(check(gpu, [90,29,3300,0,0]), 1);
  assert.notEqual(check([80,...gpu.slice(1)], cpu), 1);
  assert.notEqual(check([...gpu.slice(0,7),32,...gpu.slice(8)], cpu), 1);
});

test('an unauthenticated shared mapping cannot authorize execution', () => {
  for (const verdict of [-1, 0, 1]) {
    const result = limitUnverifiedCpuOrigin({ ok: true, verdict });
    assert.notEqual(result.verdict, 1);
    assert.equal(result.observedVerdict, verdict);
    assert.equal(result.provenance, 'UNVERIFIED_CPU_MAPPING');
  }
});

test('aggregate dispatch budget is pinned to its source and fails closed', async () => {
  const source = readFileSync(new URL('compute-pacing/passive_dispatch_budget.fungi', core), 'utf8');
  const stored = readFileSync(new URL('compute-pacing/passive_dispatch_budget.wasm', core));
  const compiled = await compile(source, 'passive_dispatch_budget.fungi');
  assert.equal(sha(compiled.wasm), sha(stored));
  assert.equal(sha(stored), '882e1f27bf11286c96c844aaa458b640695932cc4876583ae262bb89368738f7');
  const decide = compiled.exports.admitPassiveDispatchBudgetK3;
  const cadence = compiled.exports.validatePassiveSessionCadenceK3;
  assert.equal(typeof cadence, 'function');
  assert.equal(cadence(250,750), 1);
  assert.equal(cadence(500,1000), 1);
  assert.equal(cadence(249,750), -1);
  assert.equal(cadence(501,1000), -1);
  assert.equal(cadence(250,499), -1);
  assert.equal(cadence(250,2001), -1);
  assert.equal(cadence(0,750), 0);
  assert.equal(cadence(250,0), 0);
  assert.equal(decide(1,100,8,0,2,1,0,1,20), 1);
  assert.equal(decide(1,100,8,0,3,2,0,0,100), -1);
  assert.equal(decide(1,100,8,0,1,1,1,1,20), -1);
  assert.equal(decide(1,100,8,0,0,1,0,1,21), -1);
  assert.equal(decide(1,1001,8,0,0,1,0,0,100), 0);
  assert.equal(decide(0,100,8,0,0,1,0,0,100), 0);
  assert.equal(decide(-1,100,8,0,0,1,0,0,100), -1);
  assert.equal(decide(1,100,8,0,0,0,0,0,100), -1);
  assert.equal(decide(1,100,8,0,0,2147483647,0,0,100), 0);
  assert.equal(decide(1,100,8,40,0,1,0,0,100), -1);
  assert.equal(decide(1,100,8,37,0,1,0,0,100), 1);
  assert.equal(decide(1,100,8,-1,0,1,0,0,100), 0);
});

test('worker coordination preserves K3 refusal across every authority', async () => {
  const base = 'compute-pacing/worker_coordination';
  const source = readFileSync(new URL(base + '.fungi', core), 'utf8');
  const stored = readFileSync(new URL(base + '.wasm', core));
  const compiled = await compile(source, 'worker_coordination.fungi');
  assert.equal(sha(compiled.wasm), sha(stored));
  assert.equal(sha(stored), '359ee40fbe3d4ea3fd2110449b9d2e0ad24bd652b2a64f652f999342de46fc7c');
  const assess = compiled.exports.assessWorkerCoordinationK3;
  function visit(values) {
    if (values.length < 6) {
      for (const v of [-1, 0, 1]) visit([...values, v]);
      return;
    }
    const expected = values.includes(-1) ? -1 : values.includes(0) ? 0 : 1;
    assert.equal(assess(...values), expected);
  }
  visit([]);
  for (let i = 0; i < 6; i++) {
    const values = Array(6).fill(1);
    values[i] = 2147483647;
    assert.equal(assess(...values), 0);
    values[i] = -2147483648;
    assert.equal(assess(...values), 0);
  }

  const plan = compiled.exports.planLythWorkerQuotaK3;
  function visitGates(values) {
    if (values.length < 7) {
      for (const v of [-1, 0, 1]) visitGates([...values, v]);
      return;
    }
    const expected = values.includes(-1) ? -1 : values.includes(0) ? 0 : 3;
    assert.equal(plan(5, 4, 3, ...values), expected);
  }
  visitGates([]);
  for (const [wanted, maximum, free, expected] of [
    [20, 8, 16, 8], [20, 16, 3, 3], [2, 8, 16, 2], [0, 8, 16, 0],
    [-128, 8, 16, 0], [4, -128, 16, 0], [4, 8, -128, 0],
    [-1, 8, 16, -1], [4, -1, 16, -1], [4, 8, -1, -1],
  ]) assert.equal(plan(wanted, maximum, free, 1, 1, 1, 1, 1, 1, 1), expected);
  for (let i = 0; i < 7; i++) {
    const values = Array(7).fill(1);
    values[i] = 2;
    assert.equal(plan(5, 4, 3, ...values), 0);
    values[i] = -2;
    assert.equal(plan(5, 4, 3, ...values), 0);
  }
});
