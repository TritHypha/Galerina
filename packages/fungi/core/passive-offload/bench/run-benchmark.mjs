import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { authoritativeAllow, gpuProbeFromSmi, runDirectoryName } from "./run-manifest.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const WASM_PATH = path.join(ROOT, "wasm", "passive_offload.wasm");
const KERNEL_PATH = path.join(HERE, "gemm_tiled.cl");
const PY_SCRIPT = path.join(HERE, "opencl_gemm.py");
// bench/benchmark-results.json is a historical record. New runs write
// bench/runs/<timestamp>-<runid>/manifest.json and do not overwrite it.
const HWINFO_CSV = "D:\\Bitcoinmining-1\\apps\\simulated-quantum-search\\cpu-sensors-20261219-live3.csv";

// NVML thermal/power fault throttle bitmask:
//   0x04 SwPowerCap | 0x08 HwSlowdown | 0x20 SwThermalSlowdown
// | 0x40 HwThermalSlowdown | 0x80 HwPowerBrakeSlowdown = 0xEC
// Excludes benign GpuIdle (0x01), AppClocks (0x02), DisplayClock (0x100).
const FAULT_THROTTLE_MASK = 0xEC;

const wasmBytes = fs.readFileSync(WASM_PATH);
const { instance } = await WebAssembly.instantiate(wasmBytes, {});
const gate = instance.exports;

const kernelBytes = fs.readFileSync(KERNEL_PATH);
const KERNEL_SHA256 = crypto.createHash("sha256").update(kernelBytes).digest("hex");

function queryGpuSlowdownTempC() {
  let out = "";
  try {
    out = execFileSync("nvidia-smi", ["-q", "-d", "TEMPERATURE"], { encoding: "utf8" });
  } catch {
    return gpuProbeFromSmi({ available: false, slowdownTempC: null });
  }
  const m = out.match(/GPU Slowdown Temp\s*:\s*(\d+)\s*C/i);
  if (!m) return gpuProbeFromSmi({ available: true, slowdownTempC: null });
  return gpuProbeFromSmi({ available: true, slowdownTempC: Number.parseInt(m[1], 10) });
}

function queryNvidiaSmi(slowdownTempC) {
  const t0 = performance.now();
  const out = execFileSync(
    "nvidia-smi",
    [
      "--query-gpu=name,temperature.gpu,power.draw,power.limit,utilization.gpu,clocks_throttle_reasons.active",
      "--format=csv,noheader,nounits",
    ],
    { encoding: "utf8" },
  ).trim();
  const readMs = Math.round(performance.now() - t0);
  const parts = out.split(",").map((s) => s.trim());
  const rawThrottleHex = parts[5] ?? "0x0";
  const rawThrottle = Number.parseInt(rawThrottleHex, 16) || 0;
  const faultThrottleFlags = rawThrottle & FAULT_THROTTLE_MASK;
  const powerW = Number.parseFloat(parts[2]);
  return {
    name: parts[0],
    tempC: Math.round(Number.parseFloat(parts[1])),
    slowdownTempC,
    powerW: Number(powerW.toFixed(2)),
    powerDeciW: Math.round(powerW * 10),
    powerWRounded: Math.round(powerW),
    boardLimitW: Math.round(Number.parseFloat(parts[3])),
    utilPct: Math.round(Number.parseFloat(parts[4])),
    rawThrottleHex,
    faultThrottleFlags,
    readMs,
  };
}

function readCpuOrRefusal() {
  try {
    return { ok: true, sample: readLiveHwinfoCpu() };
  } catch (err) {
    return { ok: false, detail: String(err && err.message ? err.message : err) };
  }
}

function readLiveHwinfoCpu() {
  if (!fs.existsSync(HWINFO_CSV)) {
    throw new Error(`HWiNFO live telemetry CSV missing at ${HWINFO_CSV} (fail closed)`);
  }
  const fd = fs.openSync(HWINFO_CSV, "r");
  try {
    const stat = fs.fstatSync(fd);
    // Read header (first 16 KB)
    const hdrBuf = Buffer.alloc(Math.min(16384, stat.size));
    fs.readSync(fd, hdrBuf, 0, hdrBuf.length, 0);
    const hdrLine = hdrBuf.toString("latin1").split(/\r?\n/)[0];
    const headers = parseCsvLine(hdrLine);

    // Read tail (last 16 KB)
    const tailSize = Math.min(16384, stat.size);
    const tailBuf = Buffer.alloc(tailSize);
    fs.readSync(fd, tailBuf, 0, tailSize, stat.size - tailSize);
    const tailLines = tailBuf.toString("latin1").split(/\r?\n/).filter((l) => l.trim().length > 0);
    const lastLine = tailLines[tailLines.length - 1];
    const vals = parseCsvLine(lastLine);

    const idxPkgTemp = headers.findIndex((h) => h.includes("CPU Package [") && h.includes("C]"));
    const idxCoreMax = headers.findIndex((h) => h.includes("Core Max [") && h.includes("C]"));
    const idxPkgPow = headers.findIndex((h) => h.includes("CPU Package Power [W]"));
    if (idxPkgTemp < 0 || idxPkgPow < 0) {
      throw new Error("Required HWiNFO CPU columns not found (fail closed)");
    }

    // Parse DD.MM.YYYY and H:M:S.mmm in local time
    const [dd, mm, yyyy] = (vals[0] ?? "").split(".").map(Number);
    const [hms, msStr] = (vals[1] ?? "").split(".");
    const [hh, min, sec] = (hms ?? "").split(":").map(Number);
    const rowDate = new Date(yyyy, mm - 1, dd, hh, min, sec, Number(msStr || 0));
    const ageMs = Math.max(0, Math.round(Date.now() - rowDate.getTime()));

    const pkgTempC = Number.parseFloat(vals[idxPkgTemp]);
    const coreMaxC = idxCoreMax >= 0 ? Number.parseFloat(vals[idxCoreMax]) : pkgTempC;
    const cpuTempC = Math.round(Math.max(pkgTempC, coreMaxC));
    const cpuPowerW = Number.parseFloat(vals[idxPkgPow]);
    if (!Number.isFinite(cpuTempC) || !Number.isFinite(cpuPowerW)) {
      throw new Error("Non-finite HWiNFO CPU telemetry values (fail closed)");
    }
    return {
      source: HWINFO_CSV,
      rowTimestamp: `${vals[0]} ${vals[1]}`,
      ageMs,
      pkgTempC: Number(pkgTempC.toFixed(1)),
      coreMaxC: Number(coreMaxC.toFixed(1)),
      cpuTempC,
      cpuPowerW: Number(cpuPowerW.toFixed(2)),
      cpuPowerDeciW: Math.round(cpuPowerW * 10),
    };
  } finally {
    fs.closeSync(fd);
  }
}

function parseCsvLine(line) {
  const out = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQ = !inQ;
    } else if (ch === "," && !inQ) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function fillMatrixJs(n, seed) {
  const arr = new Float32Array(n * n);
  let x = seed >>> 0;
  for (let i = 0; i < n * n; i++) {
    x = (Math.imul(1664525, x) + 1013904223) >>> 0;
    arr[i] = ((x >>> 16) & 0xff) / 256.0 - 0.5;
  }
  return arr;
}

function cpuGemmScalarJs(A, B, n) {
  const C = new Float32Array(n * n);
  for (let r = 0; r < n; r++) {
    const rOff = r * n;
    for (let k = 0; k < n; k++) {
      const a = A[rOff + k];
      const kOff = k * n;
      for (let c = 0; c < n; c++) {
        C[rOff + c] += a * B[kOff + c];
      }
    }
  }
  return C;
}

function cpuDotCell(A, B, n, r, c) {
  let sum = 0.0;
  const rOff = r * n;
  for (let k = 0; k < n; k++) {
    sum += A[rOff + k] * B[k * n + c];
  }
  return sum;
}

function runNumpyBaseline(n, iters) {
  const stdout = execFileSync("python", [PY_SCRIPT, "--numpy", String(n), String(iters)], { encoding: "utf8" });
  return JSON.parse(stdout);
}

function runGpuOpenCL(n, iters, outCPath, dutyGapMs) {
  const stdout = execFileSync(
    "python",
    [PY_SCRIPT, "--opencl", String(n), String(iters), KERNEL_PATH, KERNEL_SHA256, outCPath, String(dutyGapMs)],
    { encoding: "utf8" },
  );
  return JSON.parse(stdout);
}

function pickDistinctRandomCoords(n, count) {
  const seen = new Set();
  const coords = [];
  const total = n * n;
  const target = Math.min(count, total);
  while (coords.length < target) {
    const r = crypto.randomInt(0, n);
    const c = crypto.randomInt(0, n);
    const key = r * n + c;
    if (!seen.has(key)) {
      seen.add(key);
      coords.push({ r, c });
    }
  }
  return coords;
}

const gpuProbe = queryGpuSlowdownTempC();
const runStamp = new Date().toISOString();
const runId = crypto.randomBytes(4).toString("hex");
const runDir = path.join(HERE, "runs", runDirectoryName(runStamp, runId));
const sizes = [
  { n: 32, jsIters: 5, numpyIters: 20, gpuIters: 5, dutyGapMs: 5, verifySpots: 64 },
  { n: 512, jsIters: 1, numpyIters: 10, gpuIters: 10, dutyGapMs: 5, verifySpots: 64 },
  { n: 1024, jsIters: 1, numpyIters: 5, gpuIters: 10, dutyGapMs: 5, verifySpots: 64 },
];

const results = {
  timestamp: runStamp,
  runId,
  gpuPresent: gpuProbe.gpuPresent,
  gpuSlowdownTempC: gpuProbe.slowdownTempC,
  gpuRefusal: gpuProbe.refusal,
  kernelBytes: kernelBytes.length,
  kernelSha256: KERNEL_SHA256,
  wasmBytes: wasmBytes.length,
  wasmSha256: crypto.createHash("sha256").update(wasmBytes).digest("hex"),
  energyMetricNote: "Operational energy per MFLOP in 10 uJ/MFLOP (reported as uJ/MFLOP); NOT full ISO/IEC 21031 SCI (which requires carbon intensity I and embodied emissions M).",
  authoritativeVerification: "diagnostic spot-checks are recorded and are not ALLOW authority",
  cases: [],
  fatal: null,
};

try {
for (const cfg of sizes) {
  const cpuProbe = readCpuOrRefusal();
  if (!cpuProbe.ok) {
    results.cases.push({
      n: cfg.n,
      refusal: "cpu-telemetry-unavailable",
      detail: cpuProbe.detail,
      selectedTier: null,
      gpu: null,
    });
    continue;
  }
  const { n, jsIters, numpyIters, gpuIters, dutyGapMs, verifySpots } = cfg;
  const flops = 2 * n * n * n;
  const workUnitsK = Math.max(1, Math.round(flops / 1000));
  const mflops = Math.max(1, Math.round(flops / 1e6));

  const A = fillMatrixJs(n, 0x12345678);
  const B = fillMatrixJs(n, 0x9abcdef0);

  // 1. JS scalar CPU baseline
  const hwCpuBefore = cpuProbe.sample;
  const tJs0 = performance.now();
  for (let i = 0; i < jsIters; i++) cpuGemmScalarJs(A, B, n);
  const cpuJsMs = (performance.now() - tJs0) / jsIters;
  const hwCpuAfterJs = readLiveHwinfoCpu();
  const cpuJsPowerW = Math.max(1, (hwCpuBefore.cpuPowerW + hwCpuAfterJs.cpuPowerW) / 2);

  // 2. Native NumPy AVX2/BLAS CPU baseline
  const hwBeforeNp = readLiveHwinfoCpu();
  const npRes = runNumpyBaseline(n, numpyIters);
  const hwAfterNp = readLiveHwinfoCpu();
  const cpuNativeMs = npRes.cpuNativeMs;
  const cpuNativePowerW = Math.max(1, (hwBeforeNp.cpuPowerW + hwAfterNp.cpuPowerW) / 2);

  // 3. Live telemetry & passive_offload.wasm Tier selection.
  // Arithmetic KFLOP work class. hasTensorCore=0: this OpenCL FP32 kernel is not tensor work.
  let smiPre = null;
  let smiError = null;
  if (gpuProbe.gpuPresent === 1) {
    try {
      smiPre = queryNvidiaSmi(gpuProbe.slowdownTempC);
    } catch (err) {
      smiError = String(err && err.message ? err.message : err);
    }
  }
  const hwPre = readLiveHwinfoCpu();
  const preTelemetryAgeMs = smiPre ? Math.max(hwPre.ageMs, smiPre.readMs) : hwPre.ageMs;
  const estCpuUs = Math.max(1, Math.round(cpuNativeMs * 1000));
  const estGpuTotalUs = n === 32 ? 1500 : Math.max(1, Math.round((flops / 1e9) * 500 + 800));
  const gpuLive = gpuProbe.gpuPresent === 1 && smiPre !== null;

  const tier = gate.selectComputeTier(
    2,
    workUnitsK,
    estCpuUs,
    estGpuTotalUs,
    1,
    gpuLive ? 1 : 0,
    0,
    gpuLive ? smiPre.tempC : 0,
    gpuLive ? gpuProbe.slowdownTempC : 0,
    gpuLive ? smiPre.powerWRounded : 0,
    gpuLive ? smiPre.boardLimitW : 0,
    gpuLive ? smiPre.utilPct : 0,
    gpuLive ? smiPre.faultThrottleFlags : 0,
    hwPre.cpuTempC,
    preTelemetryAgeMs,
    gpuLive ? 1 : 0,
    1,
  );

  const entry = {
    n,
    flops,
    mflops,
    selectedTier: tier,
    cpuJsMs: Number(cpuJsMs.toFixed(4)),
    cpuJsGflops: Number(((flops / 1e9) / (cpuJsMs / 1000)).toFixed(3)),
    cpuJsPowerW: Number(cpuJsPowerW.toFixed(2)),
    cpuNativeMs: Number(cpuNativeMs.toFixed(4)),
    cpuNativeGflops: Number(((flops / 1e9) / (cpuNativeMs / 1000)).toFixed(3)),
    cpuNativePowerW: Number(cpuNativePowerW.toFixed(2)),
    numpyVersion: npRes.numpyVersion,
    workClass: 1,
    gpuPresent: gpuLive ? 1 : 0,
    gpuRefusal: gpuLive ? null : (smiError || gpuProbe.refusal),
    preTelemetry: { smiPre, hwPre, preTelemetryAgeMs },
    gpu: null,
  };

  if (tier >= 2) {
    const tmpOutC = path.join(os.tmpdir(), `galerina-gemm-${n}-${Date.now()}.f32`);
    const gpuRes = runGpuOpenCL(n, gpuIters, tmpOutC, dutyGapMs);
    const smiPost = queryNvidiaSmi(gpuProbe.slowdownTempC);
    const hwPost = readLiveHwinfoCpu();
    const postTelemetryAgeMs = Math.max(hwPost.ageMs, smiPost.readMs);

    // Independent CPU verifier reads immutable output file, checks SHA-256,
    // THEN selects fresh random distinct coordinates (never chosen by GPU worker).
    const tVer0 = performance.now();
    const rawC = fs.readFileSync(tmpOutC);
    const actualOutSha = crypto.createHash("sha256").update(rawC).digest("hex");
    if (actualOutSha !== gpuRes.outputSha256) {
      throw new Error(`Output buffer SHA-256 mismatch: expected ${gpuRes.outputSha256}, got ${actualOutSha}`);
    }
    const C = new Float32Array(rawC.buffer, rawC.byteOffset, n * n);
    const coords = pickDistinctRandomCoords(n, verifySpots);
    let maxAbsDiff = 0;
    for (const { r, c } of coords) {
      const cpuVal = cpuDotCell(A, B, n, r, c);
      const diff = Math.abs(cpuVal - C[r * n + c]);
      if (diff > maxAbsDiff) maxAbsDiff = diff;
    }
    const verifyMs = performance.now() - tVer0;
    // Remove only our own temp binary file in os.tmpdir()
    try { fs.unlinkSync(tmpOutC); } catch {}

    const maxAbsErrorMicros = Math.round(maxAbsDiff * 1e6);
    const exactMode = maxAbsErrorMicros === 0 ? 1 : 0;
    const verifyVerdict = gate.verifyOffloadResult(
      gpuRes.kernelSha256 === KERNEL_SHA256 ? 1 : 0,
      exactMode,
      coords.length,
      maxAbsErrorMicros,
      exactMode === 1 ? 0 : 1000,
      smiPost.tempC,
      gpuProbe.slowdownTempC,
      smiPost.powerWRounded,
      smiPost.boardLimitW,
      smiPost.utilPct,
      smiPost.faultThrottleFlags,
      postTelemetryAgeMs,
      0,
      coords.length,
      n * n,
    );
    const allowBit = authoritativeAllow(verifyVerdict, 0, coords.length, n * n);

    const kernelGflops = (flops / 1e9) / (gpuRes.kernelMs / 1000);
    const e2eGflops = (flops / 1e9) / (gpuRes.e2eMs / 1000);
    const e2ePlusVerifyMs = gpuRes.e2eMs + verifyMs;
    const gpuPower = Math.max(1, smiPost.powerW);

    const cpuJsEnergy10uJ = gate.computeEnergyIntensity10uJ(
      Math.round(cpuJsPowerW * 10),
      Math.max(1, Math.round(cpuJsMs * 10)),
      mflops,
    );
    const cpuNativeEnergy10uJ = gate.computeEnergyIntensity10uJ(
      Math.round(cpuNativePowerW * 10),
      Math.max(1, Math.round(cpuNativeMs * 10)),
      mflops,
    );
    const gpuE2eEnergy10uJ = gate.computeEnergyIntensity10uJ(
      smiPost.powerDeciW,
      Math.max(1, Math.round(gpuRes.e2eMs * 10)),
      mflops,
    );

    entry.gpu = {
      deviceName: gpuRes.deviceName,
      kernelBytes: gpuRes.kernelBytes,
      kernelSha256: gpuRes.kernelSha256,
      outputSha256: gpuRes.outputSha256,
      setupColdMs: Number(gpuRes.setupMs.toFixed(2)),
      kernelMs: Number(gpuRes.kernelMs.toFixed(4)),
      e2eMs: Number(gpuRes.e2eMs.toFixed(4)),
      pcieMs: Number(gpuRes.pcieMs.toFixed(4)),
      verifyMs: Number(verifyMs.toFixed(4)),
      e2ePlusVerifyMs: Number(e2ePlusVerifyMs.toFixed(4)),
      dutyGapMs,
      kernelGflops: Number(kernelGflops.toFixed(2)),
      e2eGflops: Number(e2eGflops.toFixed(2)),
      e2eGflopsPerW: Number((e2eGflops / gpuPower).toFixed(3)),
      speedupVsJsScalarE2eX: Number((cpuJsMs / gpuRes.e2eMs).toFixed(2)),
      speedupVsJsScalarKernelX: Number((cpuJsMs / gpuRes.kernelMs).toFixed(2)),
      speedupVsNativeCpuE2eX: Number((cpuNativeMs / gpuRes.e2eMs).toFixed(2)),
      speedupVsNativeCpuKernelX: Number((cpuNativeMs / gpuRes.kernelMs).toFixed(2)),
      speedupVsNativeCpuE2ePlusVerifyX: Number((cpuNativeMs / e2ePlusVerifyMs).toFixed(2)),
      verificationScope: "diagnostic_random_sample",
      authorityMode: 0,
      distinctCheckedCount: coords.length,
      comparedCount: coords.length,
      totalOutputElements: n * n,
      maxAbsDiff: Number(maxAbsDiff.toExponential(4)),
      maxAbsErrorMicros,
      exactModeUsed: exactMode,
      verifyVerdict,
      authoritativeAllow: allowBit,
      contractBreach: verifyVerdict === 1 ? "diagnostic-returned-allow" : null,
      postTelemetry: { smiPost, hwPost, postTelemetryAgeMs },
      cpuJsEnergyUjPerMflop: cpuJsEnergy10uJ * 10,
      cpuNativeEnergyUjPerMflop: cpuNativeEnergy10uJ * 10,
      gpuE2eEnergyUjPerMflop: gpuE2eEnergy10uJ * 10,
      energyReductionVsJsPct: gate.computeEfficiencyGainPct(cpuJsEnergy10uJ, gpuE2eEnergy10uJ),
      energyReductionVsNativePct: gate.computeEfficiencyGainPct(cpuNativeEnergy10uJ, gpuE2eEnergy10uJ),
    };
  }

  results.cases.push(entry);
}
} catch (err) {
  results.fatal = String(err && err.message ? err.message : err);
}

fs.mkdirSync(runDir, { recursive: true });
const manifestPath = path.join(runDir, "manifest.json");
fs.writeFileSync(manifestPath, JSON.stringify(results, null, 2) + "\n", "utf8");
console.log(manifestPath);
console.log(JSON.stringify(results, null, 2));
if (results.fatal || results.cases.some((c) => c.gpu && c.gpu.contractBreach)) {
  process.exitCode = 1;
}
