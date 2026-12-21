import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const WASM_PATH = path.join(ROOT, "wasm", "passive_offload.wasm");
const MANIFEST_PATH = path.join(ROOT, "wasm", "build-manifest.json");

const wasmBytes = fs.readFileSync(WASM_PATH);
const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const ex = instance.exports;

const TIER_SCALAR = 0;
const TIER_SIMD = 1;
const TIER_GPU = 2;
const TIER_TENSOR = 3;
const TIER_REFUSE_THERMAL = -10;
const TIER_REFUSE_INVALID = -11;

const K3_ALLOW = 1;
const K3_UNKNOWN = 0;
const K3_DENY = -1;

// Default healthy args for selectComputeTier:
// (opKind, workUnitsK, estCpuUs, estGpuTotalUs, hasSimd, hasGpuShader, hasTensorCore,
//  gpuTempC, gpuSlowdownTempC, gpuPowerW, gpuBoardLimitW, gpuUtilPct, gpuThrottleFlags,
//  cpuTempC, telemetryAgeMs)
function callSelect(overrides = {}) {
  const d = {
    opKind: 1,
    workUnitsK: 5000,
    estCpuUs: 50000,
    estGpuTotalUs: 2000,
    hasSimd: 1,
    hasGpuShader: 1,
    hasTensorCore: 1,
    gpuTempC: 50,
    gpuSlowdownTempC: 90,
    gpuPowerW: 50,
    gpuBoardLimitW: 190,
    gpuUtilPct: 10,
    gpuThrottleFlags: 0,
    cpuTempC: 52,
    telemetryAgeMs: 250,
    ...overrides,
  };
  return ex.selectComputeTier(
    d.opKind,
    d.workUnitsK,
    d.estCpuUs,
    d.estGpuTotalUs,
    d.hasSimd,
    d.hasGpuShader,
    d.hasTensorCore,
    d.gpuTempC,
    d.gpuSlowdownTempC,
    d.gpuPowerW,
    d.gpuBoardLimitW,
    d.gpuUtilPct,
    d.gpuThrottleFlags,
    d.cpuTempC,
    d.telemetryAgeMs,
  );
}

// Default healthy args for verifyOffloadResult:
// (kernelHashMatched, exactMode, spotCheckCount, maxAbsErrorMicros, maxAllowedErrorMicros,
//  gpuPeakTempC, gpuSlowdownTempC, gpuPeakPowerW, gpuBoardLimitW, gpuPeakUtilPct,
//  gpuThrottleFlags, telemetryAgeMs)
function callVerify(overrides = {}) {
  const d = {
    kernelHashMatched: 1,
    exactMode: 0,
    spotCheckCount: 64,
    maxAbsErrorMicros: 0,
    maxAllowedErrorMicros: 1000,
    gpuPeakTempC: 52,
    gpuSlowdownTempC: 90,
    gpuPeakPowerW: 60,
    gpuBoardLimitW: 190,
    gpuPeakUtilPct: 35,
    gpuThrottleFlags: 0,
    telemetryAgeMs: 300,
    ...overrides,
  };
  return ex.verifyOffloadResult(
    d.kernelHashMatched,
    d.exactMode,
    d.spotCheckCount,
    d.maxAbsErrorMicros,
    d.maxAllowedErrorMicros,
    d.gpuPeakTempC,
    d.gpuSlowdownTempC,
    d.gpuPeakPowerW,
    d.gpuBoardLimitW,
    d.gpuPeakUtilPct,
    d.gpuThrottleFlags,
    d.telemetryAgeMs,
  );
}

describe("passive_offload.wasm build manifest & artifact integrity", () => {
  it("matches build-manifest.json SHA-256 hashes for .fungi, .wat, and .wasm", () => {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
    for (const [rel, meta] of Object.entries(manifest.artifacts)) {
      const buf = fs.readFileSync(path.join(ROOT, rel));
      const hash = crypto.createHash("sha256").update(buf).digest("hex");
      assert.equal(buf.length, meta.bytes, `byte length mismatch for ${rel}`);
      assert.equal(hash, meta.sha256, `SHA-256 mismatch for ${rel}`);
    }
  });
});

describe("selectComputeTier — passive routing, disjoint refusal codes & governance", () => {
  it("routes pure scalar opKind=0 to Tier 0 Scalar CPU", () => {
    assert.equal(callSelect({ opKind: 0 }), TIER_SCALAR);
  });

  it("keeps tiny parallel workloads (< 200 KFLOPs) on Tier 0 Scalar CPU", () => {
    assert.equal(callSelect({ workUnitsK: 65, estCpuUs: 95, estGpuTotalUs: 1500 }), TIER_SCALAR);
  });

  it("routes medium workloads (>= 200 KFLOPs, < 1000 KFLOPs) to Tier 1 CPU SIMD", () => {
    assert.equal(callSelect({ workUnitsK: 500 }), TIER_SIMD);
  });

  it("routes large parallel workloads (>= 1000 KFLOPs, > 2x faster incl. PCIe) to Tier 2 GPU Shader", () => {
    assert.equal(callSelect({ opKind: 1, workUnitsK: 5000 }), TIER_GPU);
  });

  it("routes dense matrix workloads (>= 50000 KFLOPs) with Tensor Core support to Tier 3", () => {
    assert.equal(callSelect({ opKind: 2, workUnitsK: 268000 }), TIER_TENSOR);
  });

  it("falls back from Tier 3 to Tier 2 when Tensor Core hardware is absent", () => {
    assert.equal(callSelect({ opKind: 2, workUnitsK: 268000, hasTensorCore: 0 }), TIER_GPU);
  });

  it("refuses GPU offload when PCIe total time does not beat CPU by > 2x", () => {
    assert.equal(callSelect({ estCpuUs: 4000, estGpuTotalUs: 2000 }), TIER_SIMD);
    assert.equal(callSelect({ estCpuUs: 4000, estGpuTotalUs: 2000, hasSimd: 0 }), TIER_SCALAR);
  });

  it("enforces GPU fail-closed thermal boundary at >= 75 C (74 C allowed, 75 C falls back)", () => {
    assert.equal(callSelect({ gpuTempC: 74, gpuSlowdownTempC: 90 }), TIER_GPU);
    assert.equal(callSelect({ gpuTempC: 75, gpuSlowdownTempC: 90 }), TIER_SIMD);
  });

  it("enforces >= 15 C thermal margin below GPU slowdown temp", () => {
    assert.equal(callSelect({ gpuTempC: 69, gpuSlowdownTempC: 84 }), TIER_GPU);
    assert.equal(callSelect({ gpuTempC: 70, gpuSlowdownTempC: 84 }), TIER_SIMD);
  });

  it("enforces <= 65% GPU board power cap", () => {
    // 65% of 190 W = 123.5 W -> 123 W allowed, 124 W falls back
    assert.equal(callSelect({ gpuPowerW: 123, gpuBoardLimitW: 190 }), TIER_GPU);
    assert.equal(callSelect({ gpuPowerW: 124, gpuBoardLimitW: 190 }), TIER_SIMD);
  });

  it("enforces <= 65% GPU utilization cap and zero active throttle flags", () => {
    assert.equal(callSelect({ gpuUtilPct: 65 }), TIER_GPU);
    assert.equal(callSelect({ gpuUtilPct: 66 }), TIER_SIMD);
    assert.equal(callSelect({ gpuThrottleFlags: 4 }), TIER_SIMD);
  });

  it("falls back to CPU when telemetry is stale (> 2000 ms)", () => {
    assert.equal(callSelect({ telemetryAgeMs: 2000 }), TIER_GPU);
    assert.equal(callSelect({ telemetryAgeMs: 2001 }), TIER_SIMD);
  });

  it("returns disjoint refusal codes (-10 thermal, -11 invalid) that never overlap K3 verdicts", () => {
    assert.equal(callSelect({ cpuTempC: 75 }), TIER_REFUSE_THERMAL);
    assert.equal(callSelect({ opKind: 9 }), TIER_REFUSE_INVALID);
    assert.equal(callSelect({ gpuUtilPct: 101 }), TIER_REFUSE_INVALID);
    assert.equal(callSelect({ gpuThrottleFlags: -1 }), TIER_REFUSE_INVALID);
    assert.notEqual(TIER_REFUSE_THERMAL, K3_DENY);
    assert.notEqual(TIER_REFUSE_INVALID, K3_DENY);
  });
});

describe("verifyOffloadResult — K3 admission, exact mode & full governance evidence", () => {
  it("ALLOWS (1) bounded verification with verified hash, >= 8 checks, fresh telemetry & safe hardware", () => {
    assert.equal(callVerify({ exactMode: 0, maxAbsErrorMicros: 5, maxAllowedErrorMicros: 1000 }), K3_ALLOW);
  });

  it("ALLOWS (1) exact verification mode when maxAllowedErrorMicros=0 and maxAbsErrorMicros=0", () => {
    assert.equal(callVerify({ exactMode: 1, maxAbsErrorMicros: 0, maxAllowedErrorMicros: 0 }), K3_ALLOW);
  });

  it("DENIES (-1) exact verification mode when maxAbsErrorMicros > 0", () => {
    assert.equal(callVerify({ exactMode: 1, maxAbsErrorMicros: 1, maxAllowedErrorMicros: 0 }), K3_DENY);
  });

  it("returns UNKNOWN (0) in bounded mode when maxAllowedErrorMicros=0", () => {
    assert.equal(callVerify({ exactMode: 0, maxAbsErrorMicros: 0, maxAllowedErrorMicros: 0 }), K3_UNKNOWN);
  });

  it("DENIES (-1) on kernel hash mismatch or numerical error above tolerance", () => {
    assert.equal(callVerify({ kernelHashMatched: 0 }), K3_DENY);
    assert.equal(callVerify({ maxAbsErrorMicros: 1001, maxAllowedErrorMicros: 1000 }), K3_DENY);
  });

  it("DENIES (-1) at GPU peak temp >= 75 C, margin breach, power > 65%, util > 65%, or active throttle", () => {
    assert.equal(callVerify({ gpuPeakTempC: 74, gpuSlowdownTempC: 90 }), K3_ALLOW);
    assert.equal(callVerify({ gpuPeakTempC: 75, gpuSlowdownTempC: 90 }), K3_DENY);
    assert.equal(callVerify({ gpuPeakTempC: 70, gpuSlowdownTempC: 84 }), K3_DENY);
    assert.equal(callVerify({ gpuPeakPowerW: 124, gpuBoardLimitW: 190 }), K3_DENY);
    assert.equal(callVerify({ gpuPeakUtilPct: 66 }), K3_DENY);
    assert.equal(callVerify({ gpuThrottleFlags: 32 }), K3_DENY);
  });

  it("returns UNKNOWN (0) on stale telemetry (> 2000 ms), < 8 checks, or invalid inputs", () => {
    assert.equal(callVerify({ telemetryAgeMs: 2001 }), K3_UNKNOWN);
    assert.equal(callVerify({ spotCheckCount: 7 }), K3_UNKNOWN);
    assert.equal(callVerify({ exactMode: 2 }), K3_UNKNOWN);
  });
});

describe("computeEnergyIntensity10uJ & computeEfficiencyGainPct — no zero truncation or sentinel collision", () => {
  it("preserves non-zero GPU energy intensity in 10 uJ/unit (never truncates positive power to 0)", () => {
    // 53.0 W (530 deciW) for 1.1 ms (11 tenthMs) over 268 MFLOPs -> 5830 / 268 = 21 (210 uJ/MFLOP)
    assert.equal(ex.computeEnergyIntensity10uJ(530, 11, 268), 21);
    // Tiny positive energy: 10 deciW (1.0 W) for 1 tenthMs (0.1 ms) over 100000 units -> clamps to 1, NOT 0
    assert.equal(ex.computeEnergyIntensity10uJ(10, 1, 100000), 1);
    // Zero power genuinely returns 0
    assert.equal(ex.computeEnergyIntensity10uJ(0, 10, 100), 0);
    // Invalid input returns -1
    assert.equal(ex.computeEnergyIntensity10uJ(-1, 10, 100), -1);
    assert.equal(ex.computeEnergyIntensity10uJ(100, 0, 100), -1);
  });

  it("eliminates sentinel collision: (1, 11) returns -1000 while invalid input returns -999999", () => {
    assert.equal(ex.isValidEfficiencyInput(1, 11), 1);
    assert.equal(ex.computeEfficiencyGainPct(1, 11), -1000);
    assert.equal(ex.isValidEfficiencyInput(0, 11), 0);
    assert.equal(ex.computeEfficiencyGainPct(0, 11), -999999);
    assert.equal(ex.computeEfficiencyGainPct(100, -1), -999999);
  });

  it("clamps extreme regressions to -10000 so valid outputs never collide with -999999", () => {
    assert.equal(ex.computeEfficiencyGainPct(1, 500), -10000);
    // Realistic savings: 2934 vs 15 -> 99% (never false 100%)
    assert.equal(ex.computeEfficiencyGainPct(2934, 15), 99);
  });
});
