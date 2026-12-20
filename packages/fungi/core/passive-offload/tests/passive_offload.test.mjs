/**
 * Core Galerina Passive Offload — Live WASM Verification Suite
 * Verifies 4-tier routing (Scalar CPU / CPU SIMD / GPU Shader / GPU Tensor Core),
 * thermal & power fail-closed fallback, kernel SHA-256 & CPU spot-check refusal,
 * and ISO/IEC 21031:2024 SCI energy intensity scoring.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const FUNGI_PATH = path.join(ROOT, "src", "passive_offload.fungi");
const WASM_PATH = path.join(ROOT, "wasm", "passive_offload.wasm");
const MANIFEST_PATH = path.join(ROOT, "wasm", "build-manifest.json");

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

async function compileAndVerify() {
  const src = fs.readFileSync(FUNGI_PATH, "utf8");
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
  assert.ok(asm.valid && asm.diagnostics.length === 0, "WAT assembly failed");
  const { instance } = await WebAssembly.instantiate(asm.wasm, {});
  return { exports: instance.exports, wasmBytes: Buffer.from(asm.wasm) };
}

const COMPILED = await compileAndVerify();
const E = COMPILED.exports;

// Reference healthy RTX 2060 profile:
// 90 C slowdown -> 75 C safe ceiling (15 C margin), 190 W board -> 123 W cap (64.7% <= 65%)
const BASE_RTX2060 = {
  opKind: 2,             // dense matrix / GEMM
  workUnitsK: 268435,    // 512x512 GEMM (~268 MFLOPs)
  estCpuUs: 250000,      // 250 ms scalar CPU
  estGpuTotalUs: 3000,   // 3 ms GPU + PCIe
  hasSimd: 1,
  hasGpuShader: 1,
  hasTensorCore: 0,
  gpuTempC: 55,
  gpuSlowdownTempC: 90,
  gpuPowerW: 95,
  gpuBoardLimitW: 190,
  cpuTempC: 58,
  telemetryAgeMs: 250,
};

function callSelect(overrides = {}) {
  const c = { ...BASE_RTX2060, ...overrides };
  return E.selectComputeTier(
    c.opKind,
    c.workUnitsK,
    c.estCpuUs,
    c.estGpuTotalUs,
    c.hasSimd,
    c.hasGpuShader,
    c.hasTensorCore,
    c.gpuTempC,
    c.gpuSlowdownTempC,
    c.gpuPowerW,
    c.gpuBoardLimitW,
    c.cpuTempC,
    c.telemetryAgeMs,
  );
}

const BASE_VERIFY = {
  kernelHashMatched: 1,
  spotCheckCount: 32,
  maxAbsErrorMicros: 12,        // 0.000012
  maxAllowedErrorMicros: 1000,  // 0.001 (1e-3)
  gpuPeakTempC: 58,
  gpuSlowdownTempC: 90,
  gpuPeakPowerW: 112,
  gpuBoardLimitW: 190,
};

function callVerify(overrides = {}) {
  const c = { ...BASE_VERIFY, ...overrides };
  return E.verifyOffloadResult(
    c.kernelHashMatched,
    c.spotCheckCount,
    c.maxAbsErrorMicros,
    c.maxAllowedErrorMicros,
    c.gpuPeakTempC,
    c.gpuSlowdownTempC,
    c.gpuPeakPowerW,
    c.gpuBoardLimitW,
  );
}

describe("Passive Offload — Compiler, Determinism & Artifact Integrity", () => {
  it("matches compiled on-disk WASM and build-manifest.json SHA-256 exactly", () => {
    const diskWasm = fs.readFileSync(WASM_PATH);
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
    assert.equal(sha256(COMPILED.wasmBytes), sha256(diskWasm));
    assert.equal(sha256(diskWasm), manifest.artifacts["wasm/passive_offload.wasm"].sha256);
    assert.equal(typeof E.selectComputeTier, "function");
    assert.equal(typeof E.verifyOffloadResult, "function");
    assert.equal(typeof E.computeSciScore, "function");
    assert.equal(typeof E.computeEfficiencyGainPct, "function");
  });
});

describe("selectComputeTier — 4-Tier Passive Routing", () => {
  it("routes scalar operations (opKind=0) to Tier 0 Scalar CPU", () => {
    assert.equal(callSelect({ opKind: 0 }), 0);
  });

  it("routes tiny 32x32 GEMM (66 KFLOPs, PCIe > compute) to Tier 0 Scalar CPU", () => {
    assert.equal(callSelect({ workUnitsK: 66, estCpuUs: 40, estGpuTotalUs: 250 }), 0);
  });

  it("routes medium parallel workload (500 KFLOPs, below 1 MFLOP GPU threshold) to Tier 1 CPU SIMD", () => {
    assert.equal(callSelect({ opKind: 1, workUnitsK: 500, estCpuUs: 800, estGpuTotalUs: 300 }), 1);
  });

  it("routes large parallel workload (opKind=1) to Tier 2 Portable GPU Shader even if Tensor Cores exist", () => {
    assert.equal(callSelect({ opKind: 1, workUnitsK: 500000, hasTensorCore: 1 }), 2);
  });

  it("routes large 512x512 GEMM without Tensor Cores to Tier 2 Portable GPU Shader", () => {
    assert.equal(callSelect({ opKind: 2, workUnitsK: 268435, hasTensorCore: 0 }), 2);
  });

  it("routes large dense matrix workload (>= 50 MFLOPs) with Tensor Cores to Tier 3 GPU Tensor Core", () => {
    assert.equal(callSelect({ opKind: 2, workUnitsK: 268435, hasTensorCore: 1 }), 3);
  });

  it("keeps smaller matrix (< 50 MFLOPs) on Tier 2 Shader rather than Tier 3 Tensor Core", () => {
    assert.equal(callSelect({ opKind: 2, workUnitsK: 20000, hasTensorCore: 1 }), 2);
  });

  it("refuses GPU offload when PCIe + GPU total time does not beat CPU by > 2x", () => {
    assert.equal(callSelect({ estCpuUs: 6000, estGpuTotalUs: 3000 }), 1); // 6000 is not > 6000 -> SIMD fallback
    assert.equal(callSelect({ estCpuUs: 6000, estGpuTotalUs: 3000, hasSimd: 0 }), 0); // no SIMD -> Scalar
  });
});

describe("selectComputeTier — Thermal, Power & Freshness Fail-Closed Fallback", () => {
  it("falls back to CPU SIMD when GPU exceeds 75 C hard cap", () => {
    assert.equal(callSelect({ gpuTempC: 75, gpuSlowdownTempC: 90 }), 2);
    assert.equal(callSelect({ gpuTempC: 76, gpuSlowdownTempC: 90 }), 1);
  });

  it("falls back to CPU SIMD when GPU breaches >= 15 C margin below slowdown temp", () => {
    // 83 C slowdown -> 68 C safe ceiling
    assert.equal(callSelect({ gpuTempC: 68, gpuSlowdownTempC: 83 }), 2);
    assert.equal(callSelect({ gpuTempC: 69, gpuSlowdownTempC: 83 }), 1);
  });

  it("falls back to CPU SIMD when GPU power exceeds 65% of board TDP (123 W on 190 W)", () => {
    assert.equal(callSelect({ gpuPowerW: 123, gpuBoardLimitW: 190 }), 2); // 12300 <= 12350
    assert.equal(callSelect({ gpuPowerW: 124, gpuBoardLimitW: 190 }), 1); // 12400 > 12350
  });

  it("falls back to CPU SIMD when GPU telemetry is stale (> 2000 ms)", () => {
    assert.equal(callSelect({ telemetryAgeMs: 2000 }), 2);
    assert.equal(callSelect({ telemetryAgeMs: 2001 }), 1);
  });

  it("fails closed (-1 DENY) when CPU reaches >= 75 C safety ceiling", () => {
    assert.equal(callSelect({ cpuTempC: 74 }), 2);
    assert.equal(callSelect({ cpuTempC: 75 }), -1);
  });

  it("fails closed (-1 DENY) on invalid/out-of-range inputs", () => {
    assert.equal(callSelect({ opKind: 3 }), -1);
    assert.equal(callSelect({ workUnitsK: 0 }), -1);
    assert.equal(callSelect({ gpuBoardLimitW: 0 }), -1);
    assert.equal(callSelect({ telemetryAgeMs: -1 }), -1);
  });
});

describe("verifyOffloadResult — Zero-Trust K3 Admission Gate", () => {
  it("returns 1 (ALLOW) when kernel hash matches, >= 8 CPU spot checks pass, and thermals/power hold", () => {
    assert.equal(callVerify(), 1);
  });

  it("returns -1 (DENY) when kernel SHA-256 hash does not match", () => {
    assert.equal(callVerify({ kernelHashMatched: 0 }), -1);
  });

  it("returns -1 (DENY) when independent CPU spot-check error exceeds tolerance", () => {
    assert.equal(callVerify({ maxAbsErrorMicros: 1000, maxAllowedErrorMicros: 1000 }), 1);
    assert.equal(callVerify({ maxAbsErrorMicros: 1001, maxAllowedErrorMicros: 1000 }), -1);
  });

  it("returns 0 (UNKNOWN) when fewer than 8 independent CPU spot checks were performed", () => {
    assert.equal(callVerify({ spotCheckCount: 7 }), 0);
    assert.equal(callVerify({ spotCheckCount: 8 }), 1);
  });

  it("returns -1 (DENY) on peak GPU thermal or power policy breach", () => {
    assert.equal(callVerify({ gpuPeakTempC: 76, gpuSlowdownTempC: 90 }), -1);
    assert.equal(callVerify({ gpuPeakTempC: 69, gpuSlowdownTempC: 83 }), -1);
    assert.equal(callVerify({ gpuPeakPowerW: 124, gpuBoardLimitW: 190 }), -1);
  });

  it("returns 0 (UNKNOWN) on out-of-range inputs", () => {
    assert.equal(callVerify({ kernelHashMatched: 2 }), 0);
    assert.equal(callVerify({ maxAllowedErrorMicros: 0 }), 0);
    assert.equal(callVerify({ gpuBoardLimitW: 0 }), 0);
  });
});

describe("computeSciScore & computeEfficiencyGainPct — ISO/IEC 21031 SCI", () => {
  it("computes exact fixed-point mJ per functional unit R", () => {
    // 100 W * 500 ms = 50,000 mJ / 1000 units = 50 mJ/unit
    assert.equal(E.computeSciScore(100, 500, 1000), 50);
    assert.equal(E.computeSciScore(0, 500, 1000), 0);
  });

  it("rejects out-of-bounds SCI inputs with -1", () => {
    assert.equal(E.computeSciScore(-1, 500, 1000), -1);
    assert.equal(E.computeSciScore(100, 0, 1000), -1);
    assert.equal(E.computeSciScore(100, 500, 0), -1);
  });

  it("computes percentage energy-per-unit-work savings accurately", () => {
    // Baseline 1000 mJ/unit -> Offload 40 mJ/unit = 96% energy saved
    assert.equal(E.computeEfficiencyGainPct(1000, 40), 96);
    assert.equal(E.computeEfficiencyGainPct(100, 100), 0);
    assert.equal(E.computeEfficiencyGainPct(100, 150), -50);
    assert.equal(E.computeEfficiencyGainPct(0, 50), -1000);
  });
});
