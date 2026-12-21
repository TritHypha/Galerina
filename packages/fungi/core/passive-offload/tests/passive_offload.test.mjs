import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";
import { authoritativeAllow, gpuProbeFromSmi, runDirectoryName } from "../bench/run-manifest.mjs";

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
//  cpuTempC, telemetryAgeMs, gpuPresent, workClass)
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
    gpuPresent: 1,
    workClass: 1,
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
    d.gpuPresent,
    d.workClass,
  );
}

// Default healthy args for verifyOffloadResult. Defaults are full-output exact
// verification. Diagnostic and partial overrides must not ALLOW.
function callVerify(overrides = {}) {
  const d = {
    kernelHashMatched: 1,
    exactMode: 1,
    spotCheckCount: 64,
    maxAbsErrorMicros: 0,
    maxAllowedErrorMicros: 0,
    gpuPeakTempC: 52,
    gpuSlowdownTempC: 90,
    gpuPeakPowerW: 60,
    gpuBoardLimitW: 190,
    gpuPeakUtilPct: 35,
    gpuThrottleFlags: 0,
    telemetryAgeMs: 300,
    authorityMode: 1,
    comparedCount: 64,
    totalCount: 64,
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
    d.authorityMode,
    d.comparedCount,
    d.totalCount,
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

  it("refuses equality with slowdown-15 and refuses slowdown 40..48 C", () => {
    // Governor denies temp >= (slowdown-15). 68 C is below that ceiling; 69 C is not.
    assert.equal(callSelect({ gpuTempC: 68, gpuSlowdownTempC: 84 }), TIER_GPU);
    assert.equal(callSelect({ gpuTempC: 69, gpuSlowdownTempC: 84 }), TIER_SIMD);
    assert.equal(callSelect({ gpuTempC: 70, gpuSlowdownTempC: 84 }), TIER_SIMD);
    // slowdown 48 C cannot host taperStart >= 30 with a 4 C band. 49 C can.
    assert.equal(callSelect({ gpuTempC: 20, gpuSlowdownTempC: 48 }), TIER_SIMD);
    assert.equal(callSelect({ gpuTempC: 33, gpuSlowdownTempC: 49 }), TIER_GPU);
    assert.equal(callSelect({ gpuTempC: 34, gpuSlowdownTempC: 49 }), TIER_SIMD);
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
  it("does not ALLOW bounded verification, even with a full compare inside tolerance", () => {
    assert.equal(callVerify({
      exactMode: 0,
      authorityMode: 1,
      maxAbsErrorMicros: 5,
      maxAllowedErrorMicros: 1000,
      spotCheckCount: 64,
      comparedCount: 64,
      totalCount: 64,
    }), K3_UNKNOWN);
  });

  it("ALLOWS (1) only for full-output exact verification", () => {
    assert.equal(callVerify({ exactMode: 1, maxAbsErrorMicros: 0, maxAllowedErrorMicros: 0 }), K3_ALLOW);
    assert.equal(callVerify({
      exactMode: 1,
      authorityMode: 1,
      spotCheckCount: 4,
      comparedCount: 4,
      totalCount: 4,
      maxAbsErrorMicros: 0,
    }), K3_ALLOW);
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
    assert.equal(callVerify({ gpuPeakTempC: 68, gpuSlowdownTempC: 84 }), K3_ALLOW);
    assert.equal(callVerify({ gpuPeakTempC: 69, gpuSlowdownTempC: 84 }), K3_DENY);
    assert.equal(callVerify({ gpuPeakTempC: 70, gpuSlowdownTempC: 84 }), K3_DENY);
    assert.equal(callVerify({ gpuPeakTempC: 20, gpuSlowdownTempC: 48 }), K3_DENY);
    assert.equal(callVerify({ gpuPeakTempC: 33, gpuSlowdownTempC: 49 }), K3_ALLOW);
    assert.equal(callVerify({ gpuPeakPowerW: 124, gpuBoardLimitW: 190 }), K3_DENY);
    assert.equal(callVerify({ gpuPeakUtilPct: 66 }), K3_DENY);
    assert.equal(callVerify({ gpuThrottleFlags: 32 }), K3_DENY);
  });

  it("returns UNKNOWN (0) on stale telemetry (> 2000 ms), partial counts, or invalid inputs", () => {
    assert.equal(callVerify({ telemetryAgeMs: 2001 }), K3_UNKNOWN);
    assert.equal(callVerify({ spotCheckCount: 7, comparedCount: 64, totalCount: 64 }), K3_UNKNOWN);
    assert.equal(callVerify({ exactMode: 2 }), K3_UNKNOWN);
  });

  it("never ALLOWs a diagnostic spot-check, including a clean sample of 64", () => {
    assert.equal(callVerify({
      authorityMode: 0,
      exactMode: 1,
      spotCheckCount: 64,
      comparedCount: 64,
      totalCount: 64,
      maxAbsErrorMicros: 0,
    }), K3_UNKNOWN);
    assert.equal(callVerify({
      authorityMode: 0,
      exactMode: 0,
      spotCheckCount: 64,
      comparedCount: 64,
      totalCount: 1048576,
      maxAbsErrorMicros: 0,
      maxAllowedErrorMicros: 1000,
    }), K3_UNKNOWN);
  });

  it("returns UNKNOWN when spotCheckCount is above or below comparedCount", () => {
    assert.equal(callVerify({
      authorityMode: 1,
      exactMode: 1,
      maxAbsErrorMicros: 0,
      comparedCount: 64,
      totalCount: 64,
      spotCheckCount: 65,
    }), K3_UNKNOWN);
    assert.equal(callVerify({
      authorityMode: 1,
      exactMode: 1,
      maxAbsErrorMicros: 0,
      comparedCount: 64,
      totalCount: 64,
      spotCheckCount: 63,
    }), K3_UNKNOWN);
  });

  it("never ALLOWs a partial compare even when authorityMode requests exact admission", () => {
    assert.equal(callVerify({
      authorityMode: 1,
      exactMode: 1,
      spotCheckCount: 64,
      comparedCount: 64,
      totalCount: 1048576,
      maxAbsErrorMicros: 0,
    }), K3_UNKNOWN);
  });

  it("still DENYs a diagnostic sample that hits a thermal breach", () => {
    assert.equal(callVerify({
      authorityMode: 0,
      exactMode: 1,
      spotCheckCount: 64,
      comparedCount: 64,
      totalCount: 1048576,
      gpuPeakTempC: 75,
    }), K3_DENY);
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

describe("typed work classes and missing-GPU routing", () => {
  it("keeps arithmetic class 1 thresholds and tensor only on class 1 matrices", () => {
    assert.equal(callSelect({ workClass: 1, workUnitsK: 500 }), TIER_SIMD);
    assert.equal(callSelect({ workClass: 1, opKind: 2, workUnitsK: 268000 }), TIER_TENSOR);
    assert.equal(callSelect({ workClass: 0, opKind: 2, workUnitsK: 268000, hasTensorCore: 1 }), TIER_GPU);
    assert.equal(callSelect({ workClass: 2, opKind: 2, workUnitsK: 268000, hasTensorCore: 1 }), TIER_GPU);
  });

  it("uses elementwise and memory floors instead of the KFLOP floor", () => {
    assert.equal(callSelect({ workClass: 0, workUnitsK: 63, hasGpuShader: 0 }), TIER_SCALAR);
    assert.equal(callSelect({ workClass: 0, workUnitsK: 64, hasGpuShader: 0 }), TIER_SIMD);
    assert.equal(callSelect({ workClass: 0, workUnitsK: 1024 }), TIER_GPU);
    assert.equal(callSelect({ workClass: 2, workUnitsK: 255, hasGpuShader: 0 }), TIER_SCALAR);
    assert.equal(callSelect({ workClass: 2, workUnitsK: 256, hasGpuShader: 0 }), TIER_SIMD);
    assert.equal(callSelect({ workClass: 2, workUnitsK: 100 }), TIER_SCALAR);
    assert.equal(callSelect({ workClass: 2, workUnitsK: 4096 }), TIER_GPU);
  });

  it("routes a missing GPU to CPU and does not treat zeroed fields as invalid or healthy", () => {
    assert.equal(callSelect({
      gpuPresent: 0,
      gpuTempC: 0,
      gpuSlowdownTempC: 0,
      gpuPowerW: 0,
      gpuBoardLimitW: 0,
      gpuUtilPct: 0,
      gpuThrottleFlags: 0,
      hasGpuShader: 1,
      workUnitsK: 5000,
    }), TIER_SIMD);
    assert.equal(callSelect({
      gpuPresent: 1,
      gpuTempC: 0,
      gpuSlowdownTempC: 0,
      gpuPowerW: 0,
      gpuBoardLimitW: 0,
    }), TIER_REFUSE_INVALID);
    assert.equal(callSelect({ gpuPresent: 2 }), TIER_REFUSE_INVALID);
    assert.equal(callSelect({ workClass: 3 }), TIER_REFUSE_INVALID);
    assert.equal(callSelect({ gpuPresent: 0, workUnitsK: 5000 }) === TIER_GPU, false);
    assert.equal(callSelect({ gpuPresent: 0, workUnitsK: 268000, opKind: 2 }) === TIER_TENSOR, false);
  });
});

describe("benchmark manifest helpers", () => {
  it("models a missing GPU without inventing a slowdown temperature", () => {
    assert.deepEqual(gpuProbeFromSmi({ available: false, slowdownTempC: 90 }), {
      gpuPresent: 0,
      slowdownTempC: 0,
      refusal: "nvidia-smi-unavailable",
    });
    assert.equal(gpuProbeFromSmi({ available: true, slowdownTempC: null }).gpuPresent, 0);
    assert.equal(gpuProbeFromSmi({ available: true, slowdownTempC: null }).slowdownTempC, 0);
    assert.equal(gpuProbeFromSmi({ available: true, slowdownTempC: 83 }).gpuPresent, 1);
    assert.equal(gpuProbeFromSmi({ available: true, slowdownTempC: 83 }).slowdownTempC, 83);
  });

  it("names a unique run directory and withholds authority from partial samples", () => {
    assert.equal(runDirectoryName("2026-12-21T01:02:03.004Z", "ab12cd34"), "2026-12-21T01-02-03-004Z-ab12cd34");
    assert.equal(authoritativeAllow(1, 0, 64, 1048576), 0);
    assert.equal(authoritativeAllow(1, 1, 64, 1048576), 0);
    assert.equal(authoritativeAllow(1, 1, 64, 64), 1);
    assert.equal(authoritativeAllow(-1, 1, 64, 64), 0);
  });
});

const FUNGI_SRC = fs.readFileSync(path.join(ROOT, "src", "passive_offload.fungi"), "utf8");

async function compilePassive(src) {
  const p = L.parseProgram(src, "passive_offload.fungi", { requireVersionHeader: true });
  const parseErrs = (p.diagnostics ?? []).filter((d) => d.severity === "error");
  assert.equal(parseErrs.length, 0, "parse errors: " + parseErrs.map((e) => e.message).join("; "));
  const tc = L.checkTypes(p.ast);
  const tcErrs = (tc.diagnostics ?? []).filter((d) => d.severity === "error");
  assert.equal(tcErrs.length, 0, "type errors: " + tcErrs.map((e) => e.message).join("; "));
  const ovf = L.checkI32OverflowRanges(p.ast, { strictUnknownAsError: true });
  assert.equal(ovf.diagnostics.length, 0, "strict i32 overflow diagnostics: " + JSON.stringify(ovf.diagnostics));
  const fx = L.checkEffects(p.flows, p.ast, "production", true);
  const fxErrs = (fx.diagnostics ?? []).filter((d) => d.severity === "error");
  assert.equal(fxErrs.length, 0, "effect errors: " + fxErrs.map((e) => e.message).join("; "));
  const { gir } = L.emitGIR(p.ast, p.flows, fx);
  const wat = L.renderWAT(L.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", p.ast, true));
  const asm = await L.assembleWAT(wat);
  assert.ok(asm.valid && asm.diagnostics.length === 0, "WAT assembly failed: " + JSON.stringify(asm.diagnostics));
  const { instance } = await WebAssembly.instantiate(asm.wasm, {});
  return instance.exports;
}

function selectWith(exp, overrides = {}) {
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
    gpuPresent: 1,
    workClass: 1,
    ...overrides,
  };
  return exp.selectComputeTier(
    d.opKind, d.workUnitsK, d.estCpuUs, d.estGpuTotalUs, d.hasSimd, d.hasGpuShader, d.hasTensorCore,
    d.gpuTempC, d.gpuSlowdownTempC, d.gpuPowerW, d.gpuBoardLimitW, d.gpuUtilPct, d.gpuThrottleFlags,
    d.cpuTempC, d.telemetryAgeMs, d.gpuPresent, d.workClass,
  );
}

function verifyWith(exp, overrides = {}) {
  const d = {
    kernelHashMatched: 1,
    exactMode: 1,
    spotCheckCount: 64,
    maxAbsErrorMicros: 0,
    maxAllowedErrorMicros: 0,
    gpuPeakTempC: 52,
    gpuSlowdownTempC: 90,
    gpuPeakPowerW: 60,
    gpuBoardLimitW: 190,
    gpuPeakUtilPct: 35,
    gpuThrottleFlags: 0,
    telemetryAgeMs: 300,
    authorityMode: 1,
    comparedCount: 64,
    totalCount: 64,
    ...overrides,
  };
  return exp.verifyOffloadResult(
    d.kernelHashMatched, d.exactMode, d.spotCheckCount, d.maxAbsErrorMicros, d.maxAllowedErrorMicros,
    d.gpuPeakTempC, d.gpuSlowdownTempC, d.gpuPeakPowerW, d.gpuBoardLimitW, d.gpuPeakUtilPct,
    d.gpuThrottleFlags, d.telemetryAgeMs, d.authorityMode, d.comparedCount, d.totalCount,
  );
}

describe("anti-vacuity mutants on the new boundary and verification logic", () => {
  const mutants = [
    {
      name: "drop authorityMode gate so a diagnostic sample ALLOWs",
      find: "if authorityMode != 1 { return 0 }",
      replace: "// MUTANT: authorityMode gate dropped",
      probe: (exp) => assert.equal(verifyWith(exp, {
        authorityMode: 0, exactMode: 1, spotCheckCount: 64, comparedCount: 64, totalCount: 64,
      }), K3_UNKNOWN),
    },
    {
      name: "drop full-compare gate so a partial exact sample ALLOWs",
      find: "if comparedCount != totalCount { return 0 }",
      replace: "// MUTANT: comparedCount gate dropped",
      probe: (exp) => assert.equal(verifyWith(exp, {
        authorityMode: 1, exactMode: 1, spotCheckCount: 64, comparedCount: 64, totalCount: 1000,
      }), K3_UNKNOWN),
    },
    {
      name: "drop missing-GPU skip so zeroed telemetry returns -11",
      find: "if gpuPresent == 0 {",
      replace: "if gpuPresent == 2 {",
      probe: (exp) => assert.equal(selectWith(exp, {
        gpuPresent: 0, gpuTempC: 0, gpuSlowdownTempC: 0, gpuPowerW: 0, gpuBoardLimitW: 0,
        gpuUtilPct: 0, gpuThrottleFlags: 0, workUnitsK: 500,
      }), TIER_SIMD),
    },
    {
      name: "admit GPU at 75 C by widening the hard cap",
      find: "if gpuTempC < 75 {",
      replace: "if gpuTempC <= 75 {",
      probe: (exp) => assert.equal(selectWith(exp, { gpuTempC: 75, gpuSlowdownTempC: 100 }), TIER_SIMD),
    },
    {
      name: "X6 widen spotCheckCount != comparedCount to < comparedCount",
      find: "if spotCheckCount != comparedCount { return 0 }",
      replace: "if spotCheckCount < comparedCount { return 0 }",
      probe: (exp) => assert.equal(verifyWith(exp, {
        authorityMode: 1, exactMode: 1, maxAbsErrorMicros: 0,
        spotCheckCount: 65, comparedCount: 64, totalCount: 64,
      }), K3_UNKNOWN),
    },
    {
      name: "X6 mirror widen spotCheckCount != comparedCount to > comparedCount",
      find: "if spotCheckCount != comparedCount { return 0 }",
      replace: "if spotCheckCount > comparedCount { return 0 }",
      probe: (exp) => assert.equal(verifyWith(exp, {
        authorityMode: 1, exactMode: 1, maxAbsErrorMicros: 0,
        spotCheckCount: 63, comparedCount: 64, totalCount: 64,
      }), K3_UNKNOWN),
    },
    {
      name: "admit equality with slowdown-15",
      find: "if gpuTempC < gpuSafeTempC {",
      replace: "if gpuTempC <= gpuSafeTempC {",
      probe: (exp) => assert.equal(selectWith(exp, { gpuTempC: 69, gpuSlowdownTempC: 84 }), TIER_SIMD),
    },
    {
      name: "allow verifier equality with slowdown-15",
      find: "if gpuPeakTempC >= gpuSafeTempC { return -1 }",
      replace: "if gpuPeakTempC > gpuSafeTempC { return -1 }",
      probe: (exp) => assert.equal(verifyWith(exp, { gpuPeakTempC: 69, gpuSlowdownTempC: 84 }), K3_DENY),
    },
    {
      name: "drop router refusal for slowdown 40..48 C",
      find: "if taperRoomC >= 30 {",
      replace: "if taperRoomC >= 0 {",
      probe: (exp) => assert.equal(selectWith(exp, { gpuTempC: 20, gpuSlowdownTempC: 48 }), TIER_SIMD),
    },
    {
      name: "drop verifier refusal for slowdown 40..48 C",
      find: "if taperRoomC < 30 { return -1 }",
      replace: "if taperRoomC < 0 { return -1 }",
      probe: (exp) => assert.equal(verifyWith(exp, { gpuPeakTempC: 20, gpuSlowdownTempC: 48 }), K3_DENY),
    },
    {
      name: "drop the memory-class GPU floor",
      find: "if workUnitsK >= 4096 {",
      replace: "if workUnitsK >= 1 {",
      probe: (exp) => assert.equal(selectWith(exp, { workClass: 2, workUnitsK: 100 }), TIER_SCALAR),
    },
  ];

  for (const m of mutants) {
    it(`catches ${m.name}`, async () => {
      assert.ok(FUNGI_SRC.includes(m.find), `mutant anchor missing: ${m.name}`);
      const mutatedSrc = FUNGI_SRC.replace(m.find, m.replace);
      assert.notEqual(mutatedSrc, FUNGI_SRC);
      const mutated = await compilePassive(mutatedSrc);
      let caught = false;
      try {
        m.probe(mutated);
      } catch {
        caught = true;
      }
      assert.equal(caught, true, `MUTANT ESCAPED: ${m.name}`);
    });
  }
});
