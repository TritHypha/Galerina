/**
 * Core Galerina Passive Compute-Pacing Primitives — Live WASM Verification & Anti-Vacuity Mutant Suite
 * Covers all 5 passive compute-pacing primitives under packages/fungi/core/compute-pacing/
 * plus cross-module integration with packages/fungi/core/gpu-governance/ and
 * packages/fungi/core/runtime-invariants/.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG_DIR = path.join(HERE, "..");
const CORE_DIR = path.join(PKG_DIR, "..");
const GPU_GOV_PATH = path.join(CORE_DIR, "gpu-governance", "gpu_governance.fungi");
const RI_DIR = path.join(CORE_DIR, "runtime-invariants");

const MODULE_FILES = [
  "async_epoch_thermal.fungi",
  "time_budget_slice.fungi",
  "thermal_taper_controller.fungi",
  "thread_quota_politeness.fungi",
  "kernel_chunk_guard.fungi",
];
const RI_FILES = [
  "job_snapshot_epoch.fungi",
  "hardware_supervisor.fungi",
  "test_attestation_gate.fungi",
  "tagged_metric_clocks.fungi",
];

const COMPILE_REPORT = {};

async function compileToWasm(src, filename) {
  const p = L.parseProgram(src, filename, { requireVersionHeader: true });
  const parseErrs = (p.diagnostics ?? []).filter((d) => d.severity === "error");
  assert.equal(parseErrs.length, 0, `${filename} parse errors: ` + parseErrs.map((e) => e.message).join("; "));
  const tc = L.checkTypes(p.ast);
  const tcErrs = (tc.diagnostics ?? []).filter((d) => d.severity === "error");
  assert.equal(tcErrs.length, 0, `${filename} type errors: ` + tcErrs.map((e) => e.message).join("; "));
  const ovf = L.checkI32OverflowRanges(p.ast, { strictUnknownAsError: true });
  assert.equal(ovf.diagnostics.length, 0, `${filename} strict i32 overflow diagnostics: ` + ovf.diagnostics.map((d) => d.message).join("; "));
  const fx = L.checkEffects(p.flows, p.ast, "production");
  const fxErrs = fx.flatMap((r) => (r.diagnostics ?? []).filter((d) => d.severity === "error"));
  assert.equal(fxErrs.length, 0, `${filename} production effect errors: ` + fxErrs.map((d) => d.message).join("; "));
  const { gir } = L.emitGIR(p.ast, p.flows, fx);
  const wat = L.renderWAT(L.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", p.ast, true));
  const asm = await L.assembleWAT(wat);
  assert.ok(asm.valid && asm.diagnostics.length === 0, `${filename} WAT assembly failed: ` + JSON.stringify(asm.diagnostics));
  const { instance } = await WebAssembly.instantiate(asm.wasm, {});
  COMPILE_REPORT[filename] = { parse: parseErrs.length, type: tcErrs.length, overflow: ovf.diagnostics.length, effects: fxErrs.length, wasmBytes: asm.wasm.length };
  return { exports: instance.exports, wasmBytes: asm.wasm.length, wat, src };
}

const MODS = {};
for (const file of MODULE_FILES) {
  MODS[file] = await compileToWasm(fs.readFileSync(path.join(PKG_DIR, file), "utf8"), file);
}
const GPU_GOV = await compileToWasm(fs.readFileSync(GPU_GOV_PATH, "utf8"), "gpu_governance.fungi");
const RI = {};
for (const file of RI_FILES) {
  RI[file] = await compileToWasm(fs.readFileSync(path.join(RI_DIR, file), "utf8"), "ri_" + file);
}

const P1 = MODS["async_epoch_thermal.fungi"].exports;
const P2 = MODS["time_budget_slice.fungi"].exports;
const P3 = MODS["thermal_taper_controller.fungi"].exports;
const P4 = MODS["thread_quota_politeness.fungi"].exports;
const P5 = MODS["kernel_chunk_guard.fungi"].exports;
const GG = GPU_GOV.exports;
const JS = RI["job_snapshot_epoch.fungi"].exports;
const HS = RI["hardware_supervisor.fungi"].exports;
const TA = RI["test_attestation_gate.fungi"].exports;
const MC = RI["tagged_metric_clocks.fungi"].exports;

const IMIN = -2147483648;
const IMAX = 2147483647;

// Reference RTX 2060 hardware-longevity profile (same as gpu-governance suite).
function gpuTelemetry(overrides = {}) {
  const a = {
    tempC: 54, taperStartTempC: 60, maxTempC: 68, throttleTempC: 83, minThermalMarginC: 15,
    powerW: 95, maxPowerW: 120, boardPowerLimitW: 190, utilPct: 48, maxUtilPct: 60,
    throttleFlags: 0, telemetryAgeMs: 100, maxTelemetryAgeMs: 2000, ...overrides,
  };
  return GG.evaluateGpuTelemetryK3(a.tempC, a.taperStartTempC, a.maxTempC, a.throttleTempC, a.minThermalMarginC,
    a.powerW, a.maxPowerW, a.boardPowerLimitW, a.utilPct, a.maxUtilPct, a.throttleFlags, a.telemetryAgeMs, a.maxTelemetryAgeMs);
}

// CPU thermal policy: taper 65 C, resume 70 C, hard cap 75 C, max taper sleep 400 ms, cooling poll 250 ms.
const TH = { taperStartC: 65, resumeTempC: 70, hardCapC: 75, maxTaperSleepMs: 400, coolingPollSleepMs: 250 };
const taperVerdict = (raw, filt, hold = 0, p = TH) =>
  P3.evaluateThermalTaperVerdictK3(raw, filt, p.taperStartC, p.resumeTempC, p.hardCapC, hold, p.maxTaperSleepMs, p.coolingPollSleepMs);
const taperSleep = (raw, filt, hold = 0, p = TH) =>
  P3.planThermalSleepMs(raw, filt, p.taperStartC, p.resumeTempC, p.hardCapC, hold, p.maxTaperSleepMs, p.coolingPollSleepMs);

describe("Core Galerina Compute Pacing — Compiler & Strict i32 Safety", () => {
  it("compiles all 5 .fungi modules with 0 parse/type/strict-i32-overflow/production-effect errors and valid WASM", () => {
    for (const file of MODULE_FILES) {
      assert.ok(MODS[file].wasmBytes > 0, `${file} WASM binary must be non-empty`);
      assert.deepEqual(
        { p: COMPILE_REPORT[file].parse, t: COMPILE_REPORT[file].type, o: COMPILE_REPORT[file].overflow, e: COMPILE_REPORT[file].effects },
        { p: 0, t: 0, o: 0, e: 0 },
      );
    }
    for (const fn of ["validatePollCadenceK3", "readAsyncSnapshotK3", "admitWorkerBatchFromSnapshotK3"]) assert.equal(typeof P1[fn], "function", fn);
    for (const fn of ["validateTimeBudgetPolicyK3", "planTimeBudgetSliceUnits", "validateBatchOverheadK3"]) assert.equal(typeof P2[fn], "function", fn);
    for (const fn of ["computeEffectiveTempC", "validateThermalTaperPolicyK3", "nextThermalHoldLatch", "evaluateThermalTaperVerdictK3", "planThermalSleepMs"]) assert.equal(typeof P3[fn], "function", fn);
    for (const fn of ["validatePolitenessPolicyK3", "planAllocatedWorkerThreads", "validateThreadAllocationK3", "computeProjectedSystemCpuPct"]) assert.equal(typeof P4[fn], "function", fn);
    for (const fn of ["validateChunkBoundsK3", "validateControlPlaneOverheadK3", "composeChunkAdmissionK3"]) assert.equal(typeof P5[fn], "function", fn);
  });

  it("keeps every module pure (no declared effects in source contracts)", () => {
    for (const file of MODULE_FILES) {
      const src = MODS[file].src;
      assert.ok(src.startsWith("@version 1"), `${file} must start with @version 1`);
      assert.equal(/pure flow /.test(src), true);
      assert.equal(/^\s*(?!pure\s)flow /m.test(src), false, `${file} has a non-pure flow`);
    }
  });
});

describe("Primitive 1: Decoupled Async Epoch & Thermal Snapshot Reader", () => {
  it("accepts nominal 250..500 ms background poll cadence with bounded TTL", () => {
    assert.equal(P1.validatePollCadenceK3(250, 500), 1);
    assert.equal(P1.validatePollCadenceK3(500, 1000), 1);
    assert.equal(P1.validatePollCadenceK3(300, 2000), 1);
  });

  it("rejects out-of-band cadence, unbounded TTL, and TTL shorter than two polls", () => {
    assert.equal(P1.validatePollCadenceK3(249, 1000), -1);
    assert.equal(P1.validatePollCadenceK3(501, 1500), -1);
    assert.equal(P1.validatePollCadenceK3(50, 500), -1); // per-batch polling anti-pattern
    assert.equal(P1.validatePollCadenceK3(250, 2001), -1); // TTL above 2000 ms ceiling
    assert.equal(P1.validatePollCadenceK3(500, 999), -1); // TTL < 2 * poll
    assert.equal(P1.validatePollCadenceK3(0, 500), 0);
    assert.equal(P1.validatePollCadenceK3(250, 0), 0);
  });

  it("allows a fresh, epoch-matched snapshot with thermal ALLOW", () => {
    assert.equal(P1.readAsyncSnapshotK3(900001, 900001, 1, 0, 1000), 1);
    assert.equal(P1.readAsyncSnapshotK3(900001, 900001, 1, 1000, 1000), 1); // age == TTL still fresh
  });

  it("fails closed on expired snapshot, stale tip, epoch inconsistency, and non-ALLOW thermal", () => {
    assert.equal(P1.readAsyncSnapshotK3(900001, 900001, 1, 1001, 1000), 0); // expired -> UNKNOWN
    assert.equal(P1.readAsyncSnapshotK3(900001, 900002, 1, 10, 1000), -1); // stale tip -> DENY
    assert.equal(P1.readAsyncSnapshotK3(900002, 900001, 1, 10, 1000), 0); // snapshot ahead -> UNKNOWN
    assert.equal(P1.readAsyncSnapshotK3(900001, 900001, 0, 10, 1000), 0); // thermal UNKNOWN
    assert.equal(P1.readAsyncSnapshotK3(900001, 900001, -1, 10, 1000), -1); // thermal FAULT
    assert.equal(P1.readAsyncSnapshotK3(900001, 900002, -1, 10, 1000), -1); // FAULT dominates
    assert.equal(P1.readAsyncSnapshotK3(900001, 900001, 2, 10, 1000), 0); // invalid K3 code
    assert.equal(P1.readAsyncSnapshotK3(900001, 900001, 1, -1, 1000), 0); // negative age
    assert.equal(P1.readAsyncSnapshotK3(900001, 900001, 1, 10, 2001), 0); // unbounded TTL refused
    assert.equal(P1.readAsyncSnapshotK3(0, 900001, 1, 10, 1000), 0);
  });

  it("admits a worker batch only when cadence policy and snapshot read are both ALLOW", () => {
    assert.equal(P1.admitWorkerBatchFromSnapshotK3(1, 1), 1);
    assert.equal(P1.admitWorkerBatchFromSnapshotK3(1, 0), 0);
    assert.equal(P1.admitWorkerBatchFromSnapshotK3(0, 1), 0);
    assert.equal(P1.admitWorkerBatchFromSnapshotK3(-1, 1), -1);
    assert.equal(P1.admitWorkerBatchFromSnapshotK3(1, -1), -1);
    assert.equal(P1.admitWorkerBatchFromSnapshotK3(-1, 0), -1);
    assert.equal(P1.admitWorkerBatchFromSnapshotK3(7, 1), 0);
  });
});

describe("Primitive 2: Time-Budgeted Slice Planner", () => {
  it("validates CPU 50..100 ms and GPU <= 20 ms windows", () => {
    assert.equal(P2.validateTimeBudgetPolicyK3(1, 50, 100), 1);
    assert.equal(P2.validateTimeBudgetPolicyK3(1, 100, 250), 1);
    assert.equal(P2.validateTimeBudgetPolicyK3(1, 75, 150), 1);
    assert.equal(P2.validateTimeBudgetPolicyK3(2, 20, 20), 1);
    assert.equal(P2.validateTimeBudgetPolicyK3(2, 10, 20), 1);
    assert.equal(P2.validateTimeBudgetPolicyK3(1, 5, 100), -1); // 4.7 ms tiny-batch window rejected
    assert.equal(P2.validateTimeBudgetPolicyK3(1, 49, 100), -1);
    assert.equal(P2.validateTimeBudgetPolicyK3(1, 101, 150), -1);
    assert.equal(P2.validateTimeBudgetPolicyK3(1, 75, 251), -1);
    assert.equal(P2.validateTimeBudgetPolicyK3(2, 21, 21), -1);
    assert.equal(P2.validateTimeBudgetPolicyK3(2, 10, 21), -1);
    assert.equal(P2.validateTimeBudgetPolicyK3(1, 100, 50), -1); // max < target
    assert.equal(P2.validateTimeBudgetPolicyK3(3, 75, 150), 0);
    assert.equal(P2.validateTimeBudgetPolicyK3(1, 0, 150), 0);
  });

  it("grows tiny 4.7 ms CPU batches toward the target but clamps growth to +25%", () => {
    // 1,000,000 units in 5 ms -> ideal 15,000,000 for 75 ms, clamped to 1,250,000
    assert.equal(P2.planTimeBudgetSliceUnits(1, 1000000, 5, 75, 150, 1000, 20000000), 1250000);
    // already near target: 70 ms measured -> ideal ~1,071,428 within +25%
    assert.equal(P2.planTimeBudgetSliceUnits(1, 1000000, 70, 75, 150, 1000, 20000000), 1071428);
  });

  it("backs off immediately when measured slice exceeds max, and shrinks above target", () => {
    assert.equal(P2.planTimeBudgetSliceUnits(1, 1000000, 200, 75, 150, 1000, 20000000), 500000);
    assert.equal(P2.planTimeBudgetSliceUnits(1, 1000000, 120, 75, 150, 1000, 20000000), 625000);
    assert.equal(P2.planTimeBudgetSliceUnits(1, 1000000, 75, 75, 150, 1000, 20000000), 1000000); // on target
    // backoff respects minUnits
    assert.equal(P2.planTimeBudgetSliceUnits(1, 1500, 200, 75, 150, 1000, 20000000), 1000);
  });

  it("plans GPU slices within <= 20 ms and clamps to maxUnits", () => {
    assert.equal(P2.planTimeBudgetSliceUnits(2, 8388608, 7, 18, 20, 1024, 20000000), 10485760);
    assert.equal(P2.planTimeBudgetSliceUnits(2, 8388608, 25, 18, 20, 1024, 20000000), 4194304);
    assert.equal(P2.planTimeBudgetSliceUnits(2, 19000000, 7, 18, 20, 1024, 20000000), 20000000);
  });

  it("returns 0 (no dispatch) on invalid inputs or invalid policy", () => {
    assert.equal(P2.planTimeBudgetSliceUnits(1, 0, 5, 75, 150, 1000, 20000000), 0);
    assert.equal(P2.planTimeBudgetSliceUnits(1, 1000000, 0, 75, 150, 1000, 20000000), 0);
    assert.equal(P2.planTimeBudgetSliceUnits(1, 1000000, 5, 5, 150, 1000, 20000000), 0);
    assert.equal(P2.planTimeBudgetSliceUnits(2, 1000000, 5, 18, 25, 1000, 20000000), 0);
    assert.equal(P2.planTimeBudgetSliceUnits(1, 1000000, 5, 75, 150, 5000, 1000), 0);
    assert.equal(P2.planTimeBudgetSliceUnits(1, 20000001, 5, 75, 150, 1000, 20000000), 0);
  });

  it("validates per-batch overhead budget (<= 2% CPU, <= 5% GPU)", () => {
    assert.equal(P2.validateBatchOverheadK3(1, 1, 75, 2), 1); // 1.33%
    assert.equal(P2.validateBatchOverheadK3(1, 0, 75, 2), 1);
    assert.equal(P2.validateBatchOverheadK3(1, 2, 75, 2), -1); // 2.67%
    assert.equal(P2.validateBatchOverheadK3(1, 1, 75, 3), -1); // CPU budget relaxed above 2% -> DENY
    assert.equal(P2.validateBatchOverheadK3(2, 1, 20, 5), 1);
    assert.equal(P2.validateBatchOverheadK3(2, 1, 20, 6), -1);
    assert.equal(P2.validateBatchOverheadK3(1, 60, 5, 2), -1); // tiny batch: overhead dominates
    assert.equal(P2.validateBatchOverheadK3(1, -1, 75, 2), 0);
    assert.equal(P2.validateBatchOverheadK3(1, 1, 0, 2), 0);
    assert.equal(P2.validateBatchOverheadK3(9, 1, 75, 2), 0);
  });
});

describe("Primitive 3: Three-Zone Zero-Sleep-When-Cool Thermal Controller", () => {
  it("computes effectiveTempC = max(raw, filtered) so the filter can only add cooling", () => {
    assert.equal(P3.computeEffectiveTempC(50, 45), 50);
    assert.equal(P3.computeEffectiveTempC(50, 60), 60);
    assert.equal(P3.computeEffectiveTempC(50, 50), 50);
    assert.equal(P3.computeEffectiveTempC(-1, 50), -1);
    assert.equal(P3.computeEffectiveTempC(50, 131), -1);
  });

  it("validates taper/resume/hard-cap ordering", () => {
    assert.equal(P3.validateThermalTaperPolicyK3(65, 70, 75, 400, 250), 1);
    assert.equal(P3.validateThermalTaperPolicyK3(72, 70, 75, 400, 250), -1); // taper > resume
    assert.equal(P3.validateThermalTaperPolicyK3(65, 75, 75, 400, 250), -1); // resume >= hard cap
    assert.equal(P3.validateThermalTaperPolicyK3(65, 70, 95, 400, 250), -1); // hard cap > 90 C
    assert.equal(P3.validateThermalTaperPolicyK3(65, 70, 75, 400, 0), -1); // unbounded/zero poll
    assert.equal(P3.validateThermalTaperPolicyK3(0, 70, 75, 400, 250), 0);
  });

  it("GREEN zone: 0 ms sleep and ALLOW even when cool (removes fixed 50 ms cool-CPU sleep)", () => {
    for (const t of [30, 45, 55, 60, 64]) {
      assert.equal(taperVerdict(t, t), 1, `green ${t}`);
      assert.equal(taperSleep(t, t), 0, `green sleep ${t}`);
    }
  });

  it("YELLOW band: smooth proportional taper sleep, still ALLOW", () => {
    assert.equal(taperVerdict(65, 65), 1);
    assert.equal(taperSleep(65, 65), 0);
    assert.equal(taperSleep(70, 70), 200); // 5/10 * 400
    assert.equal(taperSleep(74, 74), 360); // 9/10 * 400
    let prev = -1;
    for (let t = 65; t <= 74; t++) {
      assert.equal(taperVerdict(t, t), 1);
      const s = taperSleep(t, t);
      assert.ok(s >= prev, "taper must be monotonic");
      assert.ok(s <= TH.maxTaperSleepMs);
      prev = s;
    }
  });

  it("RED zone: fail-closed UNKNOWN/PAUSE with bounded cooling-poll sleep", () => {
    assert.equal(taperVerdict(75, 75), 0);
    assert.equal(taperSleep(75, 75), 250);
    assert.equal(taperVerdict(90, 60), 0);
    assert.equal(taperSleep(90, 60), 250);
  });

  it("hysteresis hold keeps pausing while latched and above resume temperature", () => {
    assert.equal(P3.nextThermalHoldLatch(0, 75, 75, 70, 75), 1);
    assert.equal(P3.nextThermalHoldLatch(1, 72, 72, 70, 75), 1);
    assert.equal(P3.nextThermalHoldLatch(1, 71, 70, 70, 75), 1);
    assert.equal(P3.nextThermalHoldLatch(1, 70, 70, 70, 75), 0);
    assert.equal(P3.nextThermalHoldLatch(0, 72, 72, 70, 75), 0);
    assert.equal(taperVerdict(72, 72, 1), 0); // latched, 72 > 70 -> PAUSE
    assert.equal(taperSleep(72, 72, 1), 250);
    assert.equal(taperVerdict(70, 70, 1), 1); // latched but at resume -> taper ALLOW
    assert.equal(taperVerdict(72, 72, 0), 1); // not latched -> yellow taper
    assert.equal(P3.nextThermalHoldLatch(0, -5, 50, 70, 75), 1); // invalid sensor -> latched
    assert.equal(P3.nextThermalHoldLatch(2, 50, 50, 70, 75), 1);
  });

  it("a smoothed filter can never hide a raw temperature spike", () => {
    assert.equal(P3.computeEffectiveTempC(76, 60), 76);
    assert.equal(taperVerdict(76, 60), 0); // raw 76 >= 75 despite filtered 60
    assert.equal(taperSleep(76, 60), 250);
    assert.equal(taperVerdict(68, 60), 1);
    assert.equal(taperSleep(68, 60), 120); // governed by raw 68, not filtered 60
    assert.equal(taperVerdict(60, 68), 1);
    assert.equal(taperSleep(60, 68), 120); // filtered hotter -> adds cooling
    assert.equal(P3.nextThermalHoldLatch(0, 76, 60, 70, 75), 1);
  });

  it("fails closed on invalid inputs", () => {
    assert.equal(taperVerdict(-1, 50), 0);
    assert.equal(taperSleep(-1, 50), 250);
    assert.equal(taperVerdict(50, 50, 3), 0);
    assert.equal(taperVerdict(50, 50, 0, { ...TH, hardCapC: 60 }), -1); // invalid policy -> DENY
  });
});

describe("Primitive 4: Thread-Quota & OS-Headroom Politeness Planner", () => {
  it("validates polite policy bounds", () => {
    assert.equal(P4.validatePolitenessPolicyK3(16, 50, 1, 80), 1);
    assert.equal(P4.validatePolitenessPolicyK3(12, 45, 2, 70), 1);
    assert.equal(P4.validatePolitenessPolicyK3(16, 50, 1, 85), 1);
    assert.equal(P4.validatePolitenessPolicyK3(16, 51, 1, 80), -1); // above 50% ceiling
    assert.equal(P4.validatePolitenessPolicyK3(16, 50, 0, 80), -1); // no OS headroom
    assert.equal(P4.validatePolitenessPolicyK3(16, 50, 1, 90), -1); // duty above 85
    assert.equal(P4.validatePolitenessPolicyK3(16, 50, 1, 60), -1); // duty below 70
    assert.equal(P4.validatePolitenessPolicyK3(1, 50, 1, 80), -1);
    assert.equal(P4.validatePolitenessPolicyK3(16, 50, 16, 80), -1);
    assert.equal(P4.validatePolitenessPolicyK3(0, 50, 1, 80), 0);
  });

  it("plans a polite thread quota that runs at 70..85% duty within <= 50% system CPU", () => {
    assert.equal(P4.planAllocatedWorkerThreads(16, 50, 1, 80), 10); // 800/80
    assert.equal(P4.planAllocatedWorkerThreads(12, 50, 1, 75), 8);
    assert.equal(P4.planAllocatedWorkerThreads(8, 45, 1, 85), 4); // 360/85 = 4
    assert.equal(P4.planAllocatedWorkerThreads(4, 50, 1, 70), 2); // 200/70 = 2, headroom 3
    assert.equal(P4.planAllocatedWorkerThreads(2, 50, 1, 70), 1); // headroom 1
    assert.equal(P4.planAllocatedWorkerThreads(16, 60, 1, 80), 0); // impolite policy
  });

  it("rejects impolite or headroom-violating allocations", () => {
    assert.equal(P4.validateThreadAllocationK3(10, 16, 50, 1, 80), 1);
    assert.equal(P4.validateThreadAllocationK3(11, 16, 50, 1, 80), -1); // projected 55% > 50%
    assert.equal(P4.validateThreadAllocationK3(15, 16, 50, 1, 80), -1);
    assert.equal(P4.validateThreadAllocationK3(16, 16, 50, 1, 80), -1); // no free thread
    assert.equal(P4.validateThreadAllocationK3(3, 4, 50, 1, 70), -1); // headroom ok (3) but 210 > 200
    assert.equal(P4.validateThreadAllocationK3(2, 4, 50, 2, 70), 1);
    assert.equal(P4.validateThreadAllocationK3(3, 4, 50, 2, 70), -1); // headroom 2
    assert.equal(P4.validateThreadAllocationK3(0, 16, 50, 1, 80), -1);
    assert.equal(P4.validateThreadAllocationK3(10, 16, 55, 1, 80), -1);
    assert.equal(P4.validateThreadAllocationK3(-1, 16, 50, 1, 80), 0);
  });

  it("computes projected system CPU percentage", () => {
    assert.equal(P4.computeProjectedSystemCpuPct(10, 16, 80), 50);
    assert.equal(P4.computeProjectedSystemCpuPct(1, 16, 80), 5);
    assert.equal(P4.computeProjectedSystemCpuPct(1, 0, 80), -1);
  });
});

describe("Primitive 5: Control-Plane / Hot-Kernel Chunking Guard", () => {
  it("enforces chunk size bounds", () => {
    assert.equal(P5.validateChunkBoundsK3(8388608, 65536, 20000000), 1);
    assert.equal(P5.validateChunkBoundsK3(65536, 65536, 20000000), 1);
    assert.equal(P5.validateChunkBoundsK3(20000000, 65536, 20000000), 1);
    assert.equal(P5.validateChunkBoundsK3(65535, 65536, 20000000), -1);
    assert.equal(P5.validateChunkBoundsK3(20000001, 65536, 20000000), -1);
    assert.equal(P5.validateChunkBoundsK3(100, 200, 100), -1);
    assert.equal(P5.validateChunkBoundsK3(-1, 1, 100), 0);
    assert.equal(P5.validateChunkBoundsK3(100, 0, 100), 0);
  });

  it("enforces control-plane overhead budget <= 1%", () => {
    assert.equal(P5.validateControlPlaneOverheadK3(1, 100, 1), 1);
    assert.equal(P5.validateControlPlaneOverheadK3(0, 100, 1), 1);
    assert.equal(P5.validateControlPlaneOverheadK3(2, 100, 1), -1);
    assert.equal(P5.validateControlPlaneOverheadK3(1, 100, 2), -1); // budget relaxed above 1%
    assert.equal(P5.validateControlPlaneOverheadK3(1, 100, 0), -1);
    assert.equal(P5.validateControlPlaneOverheadK3(-1, 100, 1), 0);
    assert.equal(P5.validateControlPlaneOverheadK3(1, 0, 1), 0);
  });

  it("composes all gates under Strong Kleene fail-closed conjunction", () => {
    assert.equal(P5.composeChunkAdmissionK3(1, 1, 1, 1, 1, 1), 1);
    assert.equal(P5.composeChunkAdmissionK3(1, 1, 0, 1, 1, 1), 0);
    assert.equal(P5.composeChunkAdmissionK3(1, 1, 1, 0, 1, 1), 0);
    assert.equal(P5.composeChunkAdmissionK3(1, 1, -1, 0, 1, 1), -1);
    assert.equal(P5.composeChunkAdmissionK3(1, 1, 1, 1, -1, 1), -1);
    assert.equal(P5.composeChunkAdmissionK3(1, 1, 1, 1, 1, -1), -1);
    assert.equal(P5.composeChunkAdmissionK3(-1, 1, 1, 1, 1, 1), -1);
    assert.equal(P5.composeChunkAdmissionK3(1, -1, 1, 1, 1, 1), -1);
    assert.equal(P5.composeChunkAdmissionK3(1, 1, 5, 1, 1, 1), 0);
  });
});

describe("Cross-Module Integration with gpu-governance + runtime-invariants", () => {
  it("feeds async snapshot + thermal taper + GPU governance + supervisor into chunk admission", () => {
    const cadence = P1.validatePollCadenceK3(250, 1000);
    const snap = P1.admitWorkerBatchFromSnapshotK3(cadence, P1.readAsyncSnapshotK3(900001, 900001, 1, 120, 1000));
    const taper = taperVerdict(55, 52);
    const gpu = gpuTelemetry();
    assert.equal(gpu, 1);
    const sup = HS.evaluateSupervisorTreeK3(0, 1, gpu, 1, 0, 5);
    assert.equal(sup, 1);
    const epoch = JS.checkExternalEpochFreshnessK3(900001, 900001);
    assert.equal(epoch, 1);
    const chunk = P5.validateChunkBoundsK3(8388608, 65536, 20000000);
    const ctrl = P5.validateControlPlaneOverheadK3(1, 200, 1);
    assert.equal(P5.composeChunkAdmissionK3(chunk, ctrl, snap, taper, gpu, sup), 1);

    // Stale tip in snapshot -> DENY propagates
    const staleSnap = P1.readAsyncSnapshotK3(900001, 900002, 1, 120, 1000);
    assert.equal(P5.composeChunkAdmissionK3(chunk, ctrl, staleSnap, taper, gpu, sup), -1);

    // Raw CPU spike hidden by filter cannot pass: taper pauses
    const hotTaper = taperVerdict(76, 60);
    assert.equal(P5.composeChunkAdmissionK3(chunk, ctrl, snap, hotTaper, gpu, sup), 0);

    // GPU throttle flag -> gpu-governance DENY -> supervisor DENY -> chunk DENY
    const gpuHot = gpuTelemetry({ throttleFlags: 4 });
    assert.equal(gpuHot, -1);
    const supHot = HS.evaluateSupervisorTreeK3(0, 1, gpuHot, 1, 0, 5);
    assert.equal(supHot, -1);
    assert.equal(P5.composeChunkAdmissionK3(chunk, ctrl, snap, taper, gpuHot, supHot), -1);

    // Latched supervisor fault cancels even with healthy snapshot
    const latched = HS.admitWorkerTokenK3(HS.nextSupervisorLatchState(0, -1), 1, 2);
    assert.equal(latched, -1);
    assert.equal(P5.composeChunkAdmissionK3(chunk, ctrl, snap, taper, gpu, latched), -1);
  });

  it("keeps privileged execution gated by runtime-invariants attestation while pacing stays advisory", () => {
    const gate = TA.evaluatePrivilegedExecutionGateK3(1, 1, 1, 1);
    assert.equal(gate, 1);
    const snap = P1.readAsyncSnapshotK3(900001, 900001, 1, 10, 1000);
    assert.equal(P5.composeChunkAdmissionK3(1, 1, snap, taperVerdict(50, 50), gpuTelemetry(), gate), 1);
    const denied = TA.evaluatePrivilegedExecutionGateK3(-1, 1, 1, 1);
    assert.equal(denied, -1);
    assert.equal(P5.composeChunkAdmissionK3(1, 1, snap, taperVerdict(50, 50), gpuTelemetry(), denied), -1);
  });

  it("shows time-budgeted 75 ms slices meet the <= 2% overhead budget that 4.7 ms batches miss", () => {
    const units = P2.planTimeBudgetSliceUnits(1, 1000000, 5, 75, 150, 1000, 20000000);
    assert.ok(units > 1000000);
    assert.equal(P2.validateBatchOverheadK3(1, 3, 5, 2), -1); // 4.7-5 ms batch with ~3 ms control overhead
    assert.equal(P2.validateBatchOverheadK3(1, 1, 75, 2), 1);
    // Duty accounting stays unit-safe via tagged metric clocks.
    assert.equal(MC.validateRateUnitBindingK3(2, 2), 1);
    assert.equal(MC.computeWorkerActiveDutyPct(60000, 75000), 80);
  });

  it("GPU time-budget slices respect gpu-governance <= 20 ms slice cap", () => {
    assert.equal(P2.validateTimeBudgetPolicyK3(2, 18, 20), 1);
    const planned = GG.planGpuDispatchSlice(gpuTelemetry(), 54, 60, 68, 95, 120, 18, 20);
    assert.ok(planned >= 1 && planned <= 20, `planned ${planned}`);
  });
});

describe("INT32_MIN / INT32_MAX Extremes (0 traps)", () => {
  it("never traps and always returns bounded results at i32 extremes", () => {
    const vals = [IMIN, IMIN + 1, -1, 0, 1, IMAX - 1, IMAX];
    const k3 = [-1, 0, 1];
    for (const v of vals) {
      const calls = [
        () => P1.validatePollCadenceK3(v, v),
        () => P1.readAsyncSnapshotK3(v, v, v, v, v),
        () => P1.admitWorkerBatchFromSnapshotK3(v, v),
        () => P2.validateTimeBudgetPolicyK3(v, v, v),
        () => P2.planTimeBudgetSliceUnits(v, v, v, v, v, v, v),
        () => P2.validateBatchOverheadK3(v, v, v, v),
        () => P3.computeEffectiveTempC(v, v),
        () => P3.validateThermalTaperPolicyK3(v, v, v, v, v),
        () => P3.nextThermalHoldLatch(v, v, v, v, v),
        () => P3.evaluateThermalTaperVerdictK3(v, v, v, v, v, v, v, v),
        () => P3.planThermalSleepMs(v, v, v, v, v, v, v, v),
        () => P4.validatePolitenessPolicyK3(v, v, v, v),
        () => P4.planAllocatedWorkerThreads(v, v, v, v),
        () => P4.validateThreadAllocationK3(v, v, v, v, v),
        () => P4.computeProjectedSystemCpuPct(v, v, v),
        () => P5.validateChunkBoundsK3(v, v, v),
        () => P5.validateControlPlaneOverheadK3(v, v, v),
        () => P5.composeChunkAdmissionK3(v, v, v, v, v, v),
      ];
      for (const c of calls) {
        const r = c();
        assert.equal(typeof r, "number");
        assert.ok(Number.isInteger(r) && r >= IMIN && r <= IMAX);
      }
      for (const k of k3) {
        assert.ok(k3.includes(P1.readAsyncSnapshotK3(v, k, v, k, v)));
        assert.ok(k3.includes(P3.evaluateThermalTaperVerdictK3(k, v, k, v, k, v, k, v)));
        assert.ok(k3.includes(P5.composeChunkAdmissionK3(k, v, k, v, k, v)));
      }
      // planners never return negative sizes
      assert.ok(P2.planTimeBudgetSliceUnits(1, v, v, v, v, v, v) >= 0);
      assert.ok(P4.planAllocatedWorkerThreads(v, v, v, v) >= 0);
      assert.ok(P3.planThermalSleepMs(v, v, v, v, v, v, v, v) >= 0);
      assert.ok([0, 1].includes(P3.nextThermalHoldLatch(v, v, v, v, v)));
    }
    for (const a of vals) for (const b of vals) {
      assert.ok(P2.planTimeBudgetSliceUnits(1, a, b, 75, 150, 1, 20000000) >= 0);
      assert.ok(P2.planTimeBudgetSliceUnits(2, a, b, 18, 20, 1, 20000000) >= 0);
      const e = P3.computeEffectiveTempC(a, b);
      if (a >= 0 && a <= 130 && b >= 0 && b <= 130) assert.equal(e, Math.max(a, b));
    }
  });
});

describe("Anti-Vacuity Mutants (Every Compute-Pacing Guard Must Be Caught)", () => {
  const mutants = [
    {
      file: "async_epoch_thermal.fungi",
      name: "CP-M1: drop snapshot TTL expiry check",
      find: "if snapshotAgeMs > maxSnapshotAgeMs { return 0 }",
      replace: "// MUTANT CP-M1: snapshot expiry check dropped",
      probe: (e) => e.readAsyncSnapshotK3(900001, 900001, 1, 1001, 1000),
      expected: 0,
    },
    {
      file: "async_epoch_thermal.fungi",
      name: "CP-M2: drop stale-tip epoch mismatch check",
      find: "if snapshotEpoch < expectedEpoch { return -1 }",
      replace: "// MUTANT CP-M2: stale tip check dropped",
      probe: (e) => e.readAsyncSnapshotK3(900001, 900002, 1, 10, 1000),
      expected: -1,
    },
    {
      file: "async_epoch_thermal.fungi",
      name: "CP-M3: drop thermal FAULT propagation from snapshot",
      find: "if thermalVerdictK3 == -1 { return -1 }",
      replace: "// MUTANT CP-M3: thermal FAULT check dropped",
      probe: (e) => e.readAsyncSnapshotK3(900001, 900001, -1, 10, 1000),
      expected: -1,
    },
    {
      file: "time_budget_slice.fungi",
      name: "CP-M4: drop +25% upward growth clamp",
      find: "if plannedUnits > growthCapUnits {",
      replace: "if plannedUnits < 0 { // MUTANT CP-M4",
      probe: (e) => e.planTimeBudgetSliceUnits(1, 1000000, 5, 75, 150, 1000, 20000000),
      expected: 1250000,
    },
    {
      file: "time_budget_slice.fungi",
      name: "CP-M5: drop immediate backoff above max slice",
      find: "let halvedUnits: Int = currentUnits / 2",
      replace: "let halvedUnits: Int = currentUnits // MUTANT CP-M5",
      probe: (e) => e.planTimeBudgetSliceUnits(1, 1000000, 200, 75, 150, 1000, 20000000),
      expected: 500000,
    },
    {
      file: "time_budget_slice.fungi",
      name: "CP-M6: drop CPU <= 2% overhead budget cap",
      find: "if maxOverheadPct > 2 { return -1 }",
      replace: "// MUTANT CP-M6: CPU overhead budget cap dropped",
      probe: (e) => e.validateBatchOverheadK3(1, 1, 75, 3),
      expected: -1,
    },
    {
      file: "thermal_taper_controller.fungi",
      name: "CP-M7: smoothed filter hides raw spike (min instead of max)",
      find: "if filteredTempC > effectiveTempC {",
      replace: "if filteredTempC < effectiveTempC { // MUTANT CP-M7",
      probe: (e) => e.evaluateThermalTaperVerdictK3(76, 60, 65, 70, 75, 0, 400, 250),
      expected: 0,
    },
    {
      file: "thermal_taper_controller.fungi",
      name: "CP-M8: drop red-zone hard-cap pause",
      find: "if effectiveTempC >= hardCapC { return 0 }",
      replace: "// MUTANT CP-M8: red-zone pause dropped",
      probe: (e) => e.evaluateThermalTaperVerdictK3(75, 75, 65, 70, 75, 0, 400, 250),
      expected: 0,
    },
    {
      file: "thermal_taper_controller.fungi",
      name: "CP-M9: drop hysteresis hold pause",
      find: "if effectiveTempC > resumeTempC { return 0 }",
      replace: "// MUTANT CP-M9: hysteresis pause dropped",
      probe: (e) => e.evaluateThermalTaperVerdictK3(72, 72, 65, 70, 75, 1, 400, 250),
      expected: 0,
    },
    {
      file: "thread_quota_politeness.fungi",
      name: "CP-M10: drop 50% system CPU politeness ceiling",
      find: "if targetSystemCpuPct > 50 { return -1 }",
      replace: "// MUTANT CP-M10: system CPU ceiling dropped",
      probe: (e) => e.validatePolitenessPolicyK3(16, 51, 1, 80),
      expected: -1,
    },
    {
      file: "thread_quota_politeness.fungi",
      name: "CP-M11: drop OS headroom (minFreeThreads >= 1) requirement",
      find: "if minFreeThreads < 1 { return -1 }",
      replace: "// MUTANT CP-M11: minFreeThreads requirement dropped",
      probe: (e) => e.validatePolitenessPolicyK3(16, 50, 0, 80),
      expected: -1,
    },
    {
      file: "thread_quota_politeness.fungi",
      name: "CP-M12: drop projected system CPU check on allocation",
      find: "if usedThreadPct > budgetThreadPct { return -1 }",
      replace: "// MUTANT CP-M12: projected system CPU check dropped",
      probe: (e) => e.validateThreadAllocationK3(11, 16, 50, 1, 80),
      expected: -1,
    },
    {
      file: "kernel_chunk_guard.fungi",
      name: "CP-M13: drop <= 1% control-plane budget cap",
      find: "if maxControlPct > 1 { return -1 }",
      replace: "// MUTANT CP-M13: control budget cap dropped",
      probe: (e) => e.validateControlPlaneOverheadK3(1, 100, 2),
      expected: -1,
    },
    {
      file: "kernel_chunk_guard.fungi",
      name: "CP-M14: drop thermal taper DENY/UNKNOWN... thermal UNKNOWN propagation",
      find: "if thermalTaperVerdictK3 != 1 { return 0 }",
      replace: "// MUTANT CP-M14: thermal taper non-ALLOW propagation dropped",
      probe: (e) => e.composeChunkAdmissionK3(1, 1, 1, 0, 1, 1),
      expected: 0,
    },
    {
      file: "kernel_chunk_guard.fungi",
      name: "CP-M15: drop gpu-governance DENY dominance",
      find: "if gpuGovernanceVerdictK3 == -1 { return -1 }",
      replace: "// MUTANT CP-M15: gpu governance DENY dropped",
      probe: (e) => e.composeChunkAdmissionK3(1, 1, 1, 1, -1, 0),
      expected: -1,
    },
  ];

  for (const m of mutants) {
    it(`catches ${m.name}`, async () => {
      const baseSrc = MODS[m.file].src;
      assert.ok(baseSrc.includes(m.find), `mutant anchor missing in ${m.file} for ${m.name}`);
      assert.equal(baseSrc.split(m.find).length - 1, 1, `mutant anchor not unique in ${m.file} for ${m.name}`);
      const mutatedSrc = baseSrc.replace(m.find, m.replace);
      const mutated = await compileToWasm(mutatedSrc, `mutant_${m.file}`);
      assert.equal(m.probe(MODS[m.file].exports), m.expected, m.name);
      const observed = m.probe(mutated.exports);
      assert.ok(Number.isInteger(observed), m.name);
      assert.notEqual(observed, m.expected, `MUTANT ESCAPED: ${m.name}`);
    });
  }
});
