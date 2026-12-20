import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const WASM_PATH = path.join(ROOT, "wasm", "passive_offload.wasm");
const MANIFEST_PATH = path.join(ROOT, "wasm", "build-manifest.json");
const KERNEL_PATH = path.join(HERE, "gemm_tiled.cl");
const PY_PATH = path.join(HERE, "opencl_gemm.py");
const OUT_PATH = path.join(HERE, "benchmark-results.json");

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function queryNvidiaSmi() {
  const out = execFileSync(
    "nvidia-smi",
    [
      "--query-gpu=name,temperature.gpu,power.draw,power.limit,clocks.sm",
      "--format=csv,noheader,nounits",
    ],
    { encoding: "utf8" },
  ).trim();
  const [name, temp, power, limit, smClock] = out.split(",").map((s) => s.trim());
  return {
    name,
    tempC: Math.round(Number(temp)),
    powerW: Number(power),
    powerWRounded: Math.round(Number(power)),
    boardLimitW: Math.round(Number(limit)),
    smClockMHz: Math.round(Number(smClock)),
  };
}

function fillMatrix(n, seed) {
  const arr = new Float32Array(n * n);
  let x = seed >>> 0;
  for (let i = 0; i < n * n; i++) {
    x = (Math.imul(1664525, x) + 1013904223) >>> 0;
    arr[i] = ((x >>> 16) & 0xff) / 256.0 - 0.5;
  }
  return arr;
}

// Cache-friendly scalar i-k-j FP32 GEMM on CPU (JS/V8)
function cpuGemmScalar(n, A, B) {
  const C = new Float32Array(n * n);
  for (let i = 0; i < n; i++) {
    const iOff = i * n;
    for (let k = 0; k < n; k++) {
      const a = A[iOff + k];
      const kOff = k * n;
      for (let j = 0; j < n; j++) {
        C[iOff + j] += a * B[kOff + j];
      }
    }
  }
  return C;
}

// Independent CPU dot product for zero-trust spot verification
function cpuDot(n, A, B, r, c) {
  let acc = 0.0;
  const rOff = r * n;
  for (let k = 0; k < n; k++) {
    acc += A[rOff + k] * B[k * n + c];
  }
  return acc;
}

// 1. Load & verify passive_offload.wasm against build-manifest.json
const wasmBytes = fs.readFileSync(WASM_PATH);
const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
const wasmSha = sha256(wasmBytes);
if (wasmSha !== manifest.artifacts["wasm/passive_offload.wasm"].sha256) {
  throw new Error("passive_offload.wasm SHA-256 mismatch against build-manifest.json");
}
const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const gate = instance.exports;

const kernelBytes = fs.readFileSync(KERNEL_PATH);
const kernelSha = sha256(kernelBytes);

const preSmi = queryNvidiaSmi();
const GPU_SLOWDOWN_C = 90; // RTX 2060 hardware slowdown reference (75 C safe cap -> 15 C margin)
const CPU_EST_POWER_W = 35; // Conservative single-core active CPU package delta estimate for SCI comparison
const CPU_TEMP_C = 55;

const cases = [
  { n: 32, cpuIters: 50, gpuIters: 0, estCpuUs: 35, estGpuTotalUs: 350 },
  { n: 512, cpuIters: 3, gpuIters: 10, estCpuUs: 120000, estGpuTotalUs: 2500 },
  { n: 1024, cpuIters: 1, gpuIters: 5, estCpuUs: 1000000, estGpuTotalUs: 8000 },
];

const results = [];
let peakGpuTempC = preSmi.tempC;
let peakGpuPowerW = preSmi.powerW;

for (const tc of cases) {
  const n = tc.n;
  const flops = 2 * n * n * n;
  const workUnitsK = Math.max(1, Math.round(flops / 1000));
  const smiNow = queryNvidiaSmi();
  peakGpuTempC = Math.max(peakGpuTempC, smiNow.tempC);
  peakGpuPowerW = Math.max(peakGpuPowerW, smiNow.powerW);

  // Passive routing decision from compiled passive_offload.wasm
  const selectedTierShader = gate.selectComputeTier(
    2, // dense matrix / GEMM
    workUnitsK,
    tc.estCpuUs,
    tc.estGpuTotalUs,
    1, // hasSimd
    1, // hasGpuShader
    0, // hasTensorCore (OpenCL FP32 shader path)
    smiNow.tempC,
    GPU_SLOWDOWN_C,
    smiNow.powerWRounded,
    smiNow.boardLimitW,
    CPU_TEMP_C,
    100, // telemetryAgeMs
  );

  // Also check what tier passive_offload.wasm selects when Tensor Core backend is present
  const selectedTierTensorCapable = gate.selectComputeTier(
    2,
    workUnitsK,
    tc.estCpuUs,
    tc.estGpuTotalUs,
    1,
    1,
    1, // hasTensorCore=1
    smiNow.tempC,
    GPU_SLOWDOWN_C,
    smiNow.powerWRounded,
    smiNow.boardLimitW,
    CPU_TEMP_C,
    100,
  );

  const A = fillMatrix(n, 0x12345678);
  const B = fillMatrix(n, 0x9abcdef0);

  // Warmup + measure CPU scalar baseline
  cpuGemmScalar(n, A, B);
  const tCpu0 = performance.now();
  for (let i = 0; i < tc.cpuIters; i++) {
    cpuGemmScalar(n, A, B);
  }
  const cpuMs = (performance.now() - tCpu0) / tc.cpuIters;
  const cpuGflops = (flops / 1e9) / (cpuMs / 1000);
  const cpuGflopsPerW = cpuGflops / CPU_EST_POWER_W;

  const entry = {
    n,
    flops,
    workUnitsK,
    selectedTierShader,
    selectedTierTensorCapable,
    cpuMs: Number(cpuMs.toFixed(4)),
    cpuGflops: Number(cpuGflops.toFixed(3)),
    cpuGflopsPerW: Number(cpuGflopsPerW.toFixed(4)),
    gpu: null,
  };

  if (selectedTierShader >= 2 && tc.gpuIters > 0) {
    const pyOut = execFileSync(
      "python",
      [PY_PATH, String(n), String(tc.gpuIters), KERNEL_PATH, kernelSha],
      { encoding: "utf8" },
    );
    const gpuRes = JSON.parse(pyOut);
    const smiPost = queryNvidiaSmi();
    peakGpuTempC = Math.max(peakGpuTempC, smiPost.tempC);
    peakGpuPowerW = Math.max(peakGpuPowerW, smiPost.powerW);

    // Independent CPU spot-check verification of all 64 GPU outputs
    let maxAbsDiff = 0;
    for (const s of gpuRes.spots) {
      const cpuVal = cpuDot(n, A, B, s.r, s.c);
      const diff = Math.abs(gpuRes.spots ? s.gpuVal - cpuVal : 0);
      if (diff > maxAbsDiff) maxAbsDiff = diff;
    }
    const maxAbsErrorMicros = Math.round(maxAbsDiff * 1_000_000);

    // Zero-trust K3 admission via compiled passive_offload.wasm
    const verifyVerdict = gate.verifyOffloadResult(
      gpuRes.kernelSha256 === kernelSha ? 1 : 0,
      gpuRes.spots.length,
      maxAbsErrorMicros,
      1000, // 1e-3 max allowed error
      smiPost.tempC,
      GPU_SLOWDOWN_C,
      smiPost.powerWRounded,
      smiPost.boardLimitW,
    );

    const kernelGflops = (flops / 1e9) / (gpuRes.kernelMs / 1000);
    const e2eGflops = (flops / 1e9) / (gpuRes.e2eMs / 1000);
    const gpuPowerForSci = Math.max(1, smiPost.powerW);
    const kernelGflopsPerW = kernelGflops / gpuPowerForSci;
    const e2eGflopsPerW = e2eGflops / gpuPowerForSci;

    const speedupKernelX = cpuMs / gpuRes.kernelMs;
    const speedupE2eX = cpuMs / gpuRes.e2eMs;

    // ISO/IEC 21031 SCI energy per functional unit R (1 unit = 1 MFLOP -> functionalUnitsR = flops / 1e6)
    const mflops = Math.max(1, Math.round(flops / 1e6));
    const cpuSciMj = gate.computeSciScore(CPU_EST_POWER_W, Math.max(1, Math.round(cpuMs)), mflops);
    const gpuSciMj = gate.computeSciScore(Math.max(1, smiPost.powerWRounded), Math.max(1, Math.round(gpuRes.e2eMs)), mflops);
    const sciGainPct = gate.computeEfficiencyGainPct(Math.max(1, cpuSciMj), Math.max(0, gpuSciMj));

    entry.gpu = {
      deviceName: gpuRes.deviceName,
      kernelSha256: gpuRes.kernelSha256,
      kernelMs: Number(gpuRes.kernelMs.toFixed(4)),
      e2eMs: Number(gpuRes.e2eMs.toFixed(4)),
      pcieMs: Number(gpuRes.pcieMs.toFixed(4)),
      kernelGflops: Number(kernelGflops.toFixed(2)),
      e2eGflops: Number(e2eGflops.toFixed(2)),
      kernelGflopsPerW: Number(kernelGflopsPerW.toFixed(3)),
      e2eGflopsPerW: Number(e2eGflopsPerW.toFixed(3)),
      speedupKernelX: Number(speedupKernelX.toFixed(2)),
      speedupKernelPct: Number(((speedupKernelX - 1) * 100).toFixed(1)),
      speedupE2eX: Number(speedupE2eX.toFixed(2)),
      speedupE2ePct: Number(((speedupE2eX - 1) * 100).toFixed(1)),
      spotCheckCount: gpuRes.spots.length,
      maxAbsDiff: Number(maxAbsDiff.toExponential(4)),
      maxAbsErrorMicros,
      verifyVerdict,
      smiPost,
      cpuSciMjPerMflop: cpuSciMj,
      gpuSciMjPerMflop: gpuSciMj,
      sciEnergySavingsPct: sciGainPct,
    };
  }

  results.push(entry);
}

const summary = {
  timestamp: new Date().toISOString(),
  wasmPath: "packages/fungi/core/passive-offload/wasm/passive_offload.wasm",
  wasmSha256: wasmSha,
  kernelPath: "packages/fungi/core/passive-offload/bench/gemm_tiled.cl",
  kernelSha256: kernelSha,
  preSmi,
  peakGpuTempC,
  peakGpuPowerW: Number(peakGpuPowerW.toFixed(2)),
  results,
};

fs.writeFileSync(OUT_PATH, JSON.stringify(summary, null, 2) + "\n", "utf8");
console.log(JSON.stringify(summary, null, 2));
