// No dispatch or protected effect. Synthetic evidence for the Galerina flows.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compile, sha } from "../../tensor-plugin/wasm/build.mjs";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const source = read("../review/operational_energy.fungi");
const build = text => compile(text, "operational_energy.fungi");
const review = await build(source);
const e = review.exports;
const gpu = (await compile(read("../gpu_governance.fungi"), "gpu_governance.fungi")).exports;
const supervisor = (await compile(read("../../runtime-invariants/hardware_supervisor.fungi"), "hardware_supervisor.fungi")).exports;

test("Exact per-item energy against independent full-width products", async () => {
  assert.deepEqual(review.wasm, (await build(source)).wasm);
  let cells = 0, badAllows = 0, differences = 0;
  const low = -2147483648, high = 2147483647;
  for (const power of [low, -1, 0, 1, 2, 20, 21, 22, 19999, 20000, 20001, high])
  for (const duration of [low, 0, 1, 2, 3, 99999, 100000, 100001, high])
  for (const units of [low, 0, 1, 2, 3, 10, 999999, 1000000, 1000001, high])
  for (const cap of [low, 0, 1, 2, 10, 11, 1999, 2000, 1999999999, 2000000000, 2000000001, high]) {
    const valid = power >= 0 && power <= 20000 && duration >= 1 && duration <= 100000 &&
      units >= 1 && units <= 1000000 && cap >= 1 && cap <= 2000000000;
    const within = BigInt(power) * BigInt(duration) <= BigInt(units) * BigInt(cap);
    const expected = valid ? (within ? 1 : -1) : 0;
    const measured = [power, duration, units, cap];
    const exact = e.exactEnergyBudgetK3(...measured);
    const display = gpu.computeEnergyIntensity10uJ(power, duration, units);
    const audit = gpu.auditOperationalEnergyBudgetK3(1, 1, display, cap, 1);
    const exit = e.energyReviewExit(...measured, audit, 1, 1, 1);
    assert.equal(exact, expected, measured.join(","));
    assert.equal(exit, expected === 1 ? 1 : -1, measured.join(","));
    badAllows += Number(exit === 1 && expected !== 1);
    differences += Number(audit === 1 && exit === -1);
    cells++;
  }
  assert.equal(cells, 12960);
  assert.equal(badAllows, 0);
  assert.ok(differences > 0);
  console.log("energy-grid", JSON.stringify({cells, badAllows, differences, wasm:sha(review.wasm)}));
});

test("Bound evidence, refusal precedence, independent authority and cancellation", () => {
  const states = [-2147483648, -128, -1, 0, 1, 2, 2147483647];
  let cells = 0, positives = 0;
  for (const power of [-1, 0, 20, 21, 22])
  for (const audit of states)
  for (const bound of states)
  for (const token of states)
  for (const authority of states) {
    const args = [power, 1, 2, 10, audit, bound];
    const denied = audit === -1 || bound === -1 || (bound === 1 && power > 20);
    const good = power >= 0 && power <= 20 && bound === 1 && audit === 1;
    assert.equal(e.energyReviewEvidenceK3(...args), denied ? -1 : (good ? 1 : 0));
    const result = e.energyReviewExit(...args, token, authority);
    assert.equal(result, good && token === 1 && authority === 1 ? 1 : -1);
    positives += Number(result === 1);
    cells++;
  }
  assert.deepEqual([cells, positives], [12005, 2]);
  console.log("energy-exit", JSON.stringify({cells, positives}));
});

test("Current supervisor and actual device policy withhold a fractional overrun or stale result", () => {
  for (const [power, expected] of [[600, 1], [601, -1], [660, -1]])
  for (const age of [0, 501])
  for (const fault of [0, 1])
  for (const cpu of [-1, 0, 1]) {
    const watts = Math.ceil(power / 10);
    const fresh = gpu.evaluateGpuTelemetryK3(51, 60, 68, 83, 15, watts, 100, 200, 30, 65, 0, age, 500);
    const vram = gpu.admitGpuVramBudget(32, 64, 128, 512, 256);
    const slice = gpu.planGpuDispatchSlice(fresh, 51, 60, 68, watts, 100, 15, 20);
    const gap = gpu.recommendGpuDutyGapMs(fresh, 51, 60, 68, 30, 65, 5, 5000);
    const courtesy = gpu.auditCourteousComputeK3(10, 25, 0, 1, slice, gap, vram);
    const display = gpu.computeEnergyIntensity10uJ(power, 150, 9000);
    const candidate = gpu.admitGpuCandidateK3(cpu, 1, 1);
    const audit = gpu.auditOperationalEnergyBudgetK3(fresh, courtesy, display, 10, candidate);
    const token = supervisor.admitWorkerTokenK3(fault, 1, 2);
    const exit = e.energyReviewExit(power, 150, 9000, 10, audit, fresh, token, 1);
    assert.equal(exit, age === 0 && fault === 0 && cpu === 1 ? expected : -1);
    assert.equal(supervisor.supervisorWorkerExit(fault, 1, 2, exit, 1), exit);
  }
});

test("Each specific mutation must return its predicted wrong value", async () => {
  const good = [20, 1, 2, 10, 1, 1, 1, 1];
  const cases = [
    ["if lastUnit >= limit10uJ", "if lastUnit > limit10uJ", 0, 21, -1, 1],
    ["(energy - 1) / functionalUnits", "energy / functionalUnits", 0, 20, 1, -1],
    ["if energy == 0 { return 1 }", "if energy == 0 { return 0 }", 0, 0, 1, -1],
    ["if budgetK3 == -1 { return -1 }", "if budgetK3 == -1 { return 1 }", 0, 21, -1, 1],
    ["if budgetK3 != 1 { return 0 }", "", 2, 0, -1, 1],
    ["if auditK3 != 1 { return 0 }", "", 4, 0, -1, 1],
    ["if measurementBindingK3 != 1 { return 0 }", "", 5, -128, -1, 1],
    ["if supervisorTokenK3 != 1 { return -1 }", "", 6, -1, -1, 1],
    ["_ => return -1", "_ => return 1", 7, 0, -1, 1],
    ["if evidence != 1 { return -1 }", "", 4, -1, -1, 1],
  ];
  for (const [anchor, replacement, position, value, from, to] of cases) {
    const args = [...good];
    args[position] = value;
    assert.equal(source.split(anchor).length, 2, anchor);
    assert.equal(e.energyReviewExit(...args), from, anchor);
    const mutant = await build(source.replace(anchor, replacement));
    assert.equal(mutant.exports.energyReviewExit(...args), to, anchor);
  }
  assert.equal(cases.length, 10);
});
