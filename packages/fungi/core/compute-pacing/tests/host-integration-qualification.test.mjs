// Independent host-integration qualification & live-compiled WASM mutation suite
// for @galerina/compute-pacing.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  MODULE_NAMES,
  DEFAULT_PACING_POLICY,
  verifyWasmPin,
  loadPinnedWasm,
  scrubWasmMemory,
  sampleHostComputePacingObservations,
  qualifyComputePacingHost,
  wasm,
} from "../host/compute-pacing-host.mjs";
import { compile } from "../../tensor-plugin/wasm/build.mjs";

const HOST_SRC = readFileSync(new URL("../host/compute-pacing-host.mjs", import.meta.url), "utf8");
const MANIFEST = JSON.parse(readFileSync(new URL("../wasm/build-manifest.json", import.meta.url), "utf8"));

describe("compute-pacing host-integration static zero-trust & WASM pin hygiene", () => {
  it("host adapter has zero packages-ts imports, zero JS regexes, zero Set/Map, and all 7 WASM modules have 0 imports", () => {
    assert.equal(HOST_SRC.includes("packages-ts"), false);
    assert.equal(HOST_SRC.includes("new RegExp"), false);
    assert.equal(HOST_SRC.includes("new Set"), false);
    assert.equal(HOST_SRC.includes("new Map"), false);
    assert.equal(HOST_SRC.includes("finally"), true);

    for (const name of MODULE_NAMES) {
      assert.equal(verifyWasmPin(name), true, name + " pin must verify");
      const bytes = readFileSync(new URL("../wasm/" + name + ".wasm", import.meta.url));
      const mod = new WebAssembly.Module(bytes);
      assert.equal(WebAssembly.Module.imports(mod).length, 0, name + " must have 0 WASM imports");
      assert.equal(bytes.length, MANIFEST.artifacts["wasm/" + name + ".wasm"].bytes);
    }
  });

  it("refuses tampered WASM bytes or length mismatch (negative control)", () => {
    const raw = Uint8Array.from(readFileSync(new URL("../wasm/thermal_taper_controller.wasm", import.meta.url)));
    raw[raw.length - 1] ^= 0x01;
    assert.equal(verifyWasmPin("thermal_taper_controller", raw), false);
    assert.throws(() => loadPinnedWasm("thermal_taper_controller", raw), /manifest pin/);
  });

  it("scrubWasmMemory zeroes linear memory cleanly", () => {
    const mem = new WebAssembly.Memory({ initial: 1 });
    const view = new Uint8Array(mem.buffer);
    view[3] = 0xbe;
    scrubWasmMemory({ memory: mem });
    assert.equal(view[3], 0);
  });
});

describe("compute-pacing live host CPU/thread/load/thermal qualification", () => {
  it("routes live host CPU/thread/load observations through pinned zero-import WASM gates and leaves >=1 logical thread free", async () => {
    const hostObs = await sampleHostComputePacingObservations(25);
    assert.equal(hostObs.ok, true);
    assert.ok(hostObs.logicalThreads >= 2);
    assert.ok(hostObs.cpuLoadPct >= 0 && hostObs.cpuLoadPct <= 100);

    // Without thermal sensor reading, host adapter MUST withhold UNKNOWN (0)
    const noThermalRes = qualifyComputePacingHost(hostObs);
    assert.equal(noThermalRes.politenessPolicyVerdict, 1);
    assert.ok(noThermalRes.allocatedThreads >= 1);
    assert.ok(noThermalRes.allocatedThreads <= hostObs.logicalThreads - 1, "must leave >= 1 logical thread free");
    assert.equal(noThermalRes.threadAllocationVerdict, 1);
    assert.ok(noThermalRes.projectedSystemCpuPct <= DEFAULT_PACING_POLICY.targetSystemCpuPct);
    assert.equal(noThermalRes.thermalVerdict, 0, "missing thermal sensor must preserve UNKNOWN (0)");
    assert.equal(noThermalRes.overallVerdict, 0);

    // With cool, fresh thermal reading routed alongside live host CPU/thread metrics
    const coolHostRes = qualifyComputePacingHost({
      ...hostObs,
      rawTempC: 48,
      filteredTempC: 47,
      priorHoldLatched: 0,
      snapshotEpoch: 1,
      expectedEpoch: 1,
    });
    console.log("LIVE_COMPUTE_PACING_QUALIFICATION", JSON.stringify({
      logicalThreads: hostObs.logicalThreads,
      cpuLoadPct: hostObs.cpuLoadPct,
      allocatedThreads: coolHostRes.allocatedThreads,
      freeThreadsLeft: hostObs.logicalThreads - coolHostRes.allocatedThreads,
      projectedSystemCpuPct: coolHostRes.projectedSystemCpuPct,
      thermalVerdict: coolHostRes.thermalVerdict,
      thermalSleepMs: coolHostRes.thermalSleepMs,
      dispatchBudgetVerdict: coolHostRes.dispatchBudgetVerdict,
      overallVerdict: coolHostRes.overallVerdict,
    }));

    assert.equal(coolHostRes.thermalVerdict, 1);
    assert.equal(coolHostRes.thermalSleepMs, 0);
    assert.equal(coolHostRes.batchAdmissionVerdict, 1);
    if (hostObs.cpuLoadPct <= 50) {
      assert.ok([-1, 1].includes(coolHostRes.dispatchBudgetVerdict));
    } else {
      assert.equal(coolHostRes.dispatchBudgetVerdict, -1, "high host CPU load must deny dispatch");
    }
  });

  it("enforces pause/resume hysteresis, hard-stop limits, overload backpressure refusal, and stale-sensor UNKNOWN withholding", () => {
    const baseObs = {
      ok: true,
      logicalThreads: 16,
      cpuLoadPct: 15,
      snapshotAgeMs: 100,
      snapshotEpoch: 4,
      expectedEpoch: 4,
    };

    // Yellow zone (70 C between 65 C and 75 C, unlatched) -> ALLOW with proportional taper sleep > 0
    const yellow = qualifyComputePacingHost({ ...baseObs, rawTempC: 70, filteredTempC: 68, priorHoldLatched: 0 });
    assert.equal(yellow.thermalVerdict, 1);
    assert.equal(yellow.nextHoldLatch, 0);
    assert.ok(yellow.thermalSleepMs > 0 && yellow.thermalSleepMs <= DEFAULT_PACING_POLICY.maxTaperSleepMs);

    // Red zone (>= hardCapC 75 C) -> UNKNOWN/PAUSE (0), latch set to 1, coolingPollSleepMs
    const red = qualifyComputePacingHost({ ...baseObs, rawTempC: 75, filteredTempC: 70, priorHoldLatched: 0 });
    assert.equal(red.nextHoldLatch, 1);
    assert.equal(red.thermalVerdict, 0);
    assert.equal(red.thermalSleepMs, DEFAULT_PACING_POLICY.coolingPollSleepMs);
    assert.equal(red.overallVerdict, 0);

    // Hysteresis hold at 72 C (above resumeTempC 70 C, below hardCapC 75 C) -> stays latched & paused
    const held = qualifyComputePacingHost({ ...baseObs, rawTempC: 72, filteredTempC: 72, priorHoldLatched: 1 });
    assert.equal(held.nextHoldLatch, 1);
    assert.equal(held.thermalVerdict, 0);
    assert.equal(held.overallVerdict, 0);

    // Cooled to resumeTempC (70 C) -> latch releases to 0 and resumes ALLOW (1)
    const resumed = qualifyComputePacingHost({ ...baseObs, rawTempC: 70, filteredTempC: 70, priorHoldLatched: 1 });
    assert.equal(resumed.nextHoldLatch, 0);
    assert.equal(resumed.thermalVerdict, 1);
    assert.equal(resumed.overallVerdict, 1);

    // Overload backpressure refusal (cpuLoadPct > 50) -> DENY (-1)
    const overloaded = qualifyComputePacingHost({ ...baseObs, cpuLoadPct: 65, rawTempC: 48, filteredTempC: 48 });
    assert.equal(overloaded.dispatchBudgetVerdict, -1);
    assert.equal(overloaded.overallVerdict, -1);

    // Stale sensor reading (snapshotAgeMs > 1000) -> UNKNOWN (0)
    const stale = qualifyComputePacingHost({ ...baseObs, snapshotAgeMs: 1500, rawTempC: 48, filteredTempC: 48 });
    assert.equal(stale.snapshotVerdict, 0);
    assert.equal(stale.dispatchBudgetVerdict, 0);
    assert.equal(stale.overallVerdict, 0);
  });
});

describe("compute-pacing live-compiled WASM fail-closed mutation tests", () => {
  const mutants = [
    {
      id: "M1-drop-hard-cap-red-zone",
      file: "thermal_taper_controller.fungi",
      base: wasm.thermalTaperController,
      find: "if effectiveTempC >= hardCapC { return 0 }",
      replace: "if effectiveTempC >= hardCapC { return 1 }",
      check: (e) => assert.equal(e.evaluateThermalTaperVerdictK3(75, 70, 65, 70, 75, 0, 200, 1000), 0),
    },
    {
      id: "M2-drop-hysteresis-hold-above-resume",
      file: "thermal_taper_controller.fungi",
      base: wasm.thermalTaperController,
      find: "if effectiveTempC > resumeTempC { return 1 }",
      replace: "if effectiveTempC > resumeTempC { return 0 }",
      check: (e) => assert.equal(e.nextThermalHoldLatch(1, 72, 72, 70, 75), 1),
    },
    {
      id: "M3-allow-zero-free-os-threads",
      file: "thread_quota_politeness.fungi",
      base: wasm.threadQuotaPoliteness,
      find: "if minFreeThreads < 1 { return -1 }",
      replace: "if minFreeThreads < 0 { return -1 }",
      check: (e) => assert.equal(e.validatePolitenessPolicyK3(16, 45, 0, 80), -1),
    },
    {
      id: "M4-allow-excessive-cpu-slice-over-100ms",
      file: "passive_dispatch_budget.fungi",
      base: wasm.passiveDispatchBudget,
      find: "if sliceMs > 100 { return -1 }",
      replace: "if sliceMs > 500 { return -1 }",
      check: (e) => assert.equal(e.admitPassiveDispatchBudgetK3(1, 100, 16, 10, 0, 1, 0, 0, 150), -1),
    },
    {
      id: "M5-allow-stale-async-snapshot",
      file: "async_epoch_thermal.fungi",
      base: wasm.asyncEpochThermal,
      find: "if snapshotAgeMs > maxSnapshotAgeMs { return 0 }",
      replace: "if snapshotAgeMs > maxSnapshotAgeMs { return 1 }",
      check: (e) => assert.equal(e.readAsyncSnapshotK3(1, 1, 1, 1500, 1000), 0),
    },
    {
      id: "M6-allow-gpu-slice-over-20ms",
      file: "passive_dispatch_budget.fungi",
      base: wasm.passiveDispatchBudget,
      find: "if requestedGpu == 1 && sliceMs > 20 { return -1 }",
      replace: "if requestedGpu == 1 && sliceMs > 90 { return -1 }",
      check: (e) => assert.equal(e.admitPassiveDispatchBudgetK3(1, 100, 16, 10, 0, 0, 0, 1, 50), -1),
    },
  ];

  for (const m of mutants) {
    it("kills live-compiled WASM mutant " + m.id, async () => {
      const src = readFileSync(new URL("../" + m.file, import.meta.url), "utf8").replaceAll("\r\n", "\n");
      assert.equal(src.includes(m.find), true, "mutant anchor must exist: " + m.id);
      m.check(m.base);
      const mutatedSrc = src.replace(m.find, m.replace);
      const compiled = await compile(mutatedSrc, m.file);
      assert.throws(() => m.check(compiled.exports), "mutant survived: " + m.id);
    });
  }
});
