// Explicit hardware exercise. All calls are serial and require a verified GPU result.
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { reference } from "../cpu.mjs";
import { runExample, runTensor } from "../index.mjs";

const CPU_WARMUPS = 3;
const CPU_SAMPLES = 21;

function fixture(op, dtype, m, n, k = 1) {
  // Dyadic fractions keep all products and partial sums exactly representable in f32.
  let state = 20261221;
  const divisor = dtype === "f16" ? 8 : 1;
  function values(length) {
    return Array.from({ length }, () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return ((state >>> 27) - 16) / divisor;
    });
  }
  return {
    op, dtype, m, n, k,
    a: values(m * (op === "matmul" ? k : n)),
    b: values(op === "matmul" ? k * n : op === "add" ? m * n : 0),
    scale: op === "scale" ? (dtype === "f16" ? 0.5 : 2) : 1,
  };
}

function scalar(job, timed) {
  const Wide = job.dtype === "f16" ? Float32Array : Int32Array;
  const widened = { ...job, a: Wide.from(job.a), b: Wide.from(job.b) };
  if (!timed) return { expected: reference(widened) };

  for (let i = 0; i < CPU_WARMUPS; i++) reference(widened);
  const times = [];
  let expected;
  for (let i = 0; i < CPU_SAMPLES; i++) {
    const start = performance.now();
    expected = reference(widened);
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  assert.ok(times[0] > 0 && Number.isFinite(times.at(-1)));
  const percentile = p => times[Math.ceil(p * times.length) - 1];
  return { expected, medianMs: percentile(0.5), p95Ms: percentile(0.95) };
}

async function exercise(job, expected) {
  const { op, dtype, m, n, k } = job;
  const label = `${op} ${dtype} ${m}x${n} k=${k}`;
  const start = performance.now();
  const { output, receipt } = await runTensor(job, { backend: "gpu" });
  const wallMs = performance.now() - start;
  const { checked, maxAbsError, cpuMs, transferUs, dispatchUs, peakTempC, peakPowerW } = receipt;
  assert.equal(receipt.backend, "gpu", label);
  assert.equal(checked, op === "reduce" ? m : m * n, label);
  assert.equal(output.length, checked, label);
  assert.equal(expected.length, checked, label);
  assert.ok(output instanceof (dtype === "f16" ? Float32Array : Int32Array), label);
  assert.ok([wallMs, cpuMs, transferUs, dispatchUs, peakTempC, peakPowerW].every(Number.isFinite), label);
  assert.ok(wallMs > 0 && cpuMs >= 0 && transferUs >= dispatchUs && dispatchUs > 0, label);
  assert.ok(peakTempC > 0 && peakTempC < 75 && peakPowerW > 0 && peakPowerW <= 115, label);

  // Recheck the public result and the receipt independently of the plugin's verifier.
  let largest = 0;
  let rowSum = 0;
  for (let i = 0; i < checked; i++) {
    const delta = Math.abs(output[i] - expected[i]);
    const limit = op === "softmax" ? 1e-5 + 1e-5 * Math.abs(expected[i]) : 0;
    if (!(delta <= limit)) assert.fail(`${label} at ${i}: got ${output[i]}, expected ${expected[i]}`);
    largest = Math.max(largest, delta);
    if (op === "softmax") {
      assert.ok(output[i] >= 0 && output[i] <= 1, label);
      rowSum += output[i];
      if ((i + 1) % n === 0) {
        assert.ok(Math.abs(rowSum - 1) <= 2e-5, label);
        rowSum = 0;
      }
    }
  }
  assert.equal(maxAbsError, largest, label);
  return {
    op, dtype, m, n, k, checked, maxAbsError, peakTempC, peakPowerW,
    wallMs, verificationCpuMs: cpuMs, dispatchUs, transferIncludingDispatchUs: transferUs,
  };
}

async function benchmark(dtype, size) {
  const job = fixture("matmul", dtype, size, size, size);
  const { expected, medianMs, p95Ms } = scalar(job, true);
  const gpu = await exercise(job, expected);
  const rate = ms => 2 * size ** 3 / ms / (dtype === "f16" ? 1e6 : 1e9);
  function compare(ms) {
    const speedupX = medianMs / ms;
    return { ms, rate: rate(ms), speedupX, speedupPct: (speedupX - 1) * 100 };
  }
  return {
    ...gpu,
    rateUnit: dtype === "f16" ? "GFLOPS" : "TOPS",
    scalarCpu: { medianMs, p95Ms, rate: rate(medianMs) },
    verifiedPlugin: compare(gpu.wallMs),
    transferIncludingDispatch: compare(gpu.transferIncludingDispatchUs / 1000),
    dispatch: compare(gpu.dispatchUs / 1000),
  };
}

async function main() {
  const demo = await runExample({backend:"gpu"});
  assert.equal(demo.receipt.backend,"gpu");
  assert.deepEqual(demo.output,Int32Array.of(19,22,43,50));
  const signed = await runTensor({op:"scale",dtype:"f16",m:1,n:2,k:1,scale:-0,a:[1,-1],b:[]},{backend:"gpu"});
  assert.equal(signed.receipt.backend,"gpu");
  assert.deepEqual(signed.output, Float32Array.of(-0,0));
  const controls = [demo.receipt,signed.receipt];
  const parity = [];
  const matmul = [];
  for (const dtype of ["f16", "i8"]) {
    for (const op of ["matmul", "add", "scale", "relu", "softmax", "reduce"]) {
      if (dtype === "i8" && op === "softmax") continue;
      const job = fixture(op, dtype, 3, 7, op === "matmul" ? 5 : 1);
      parity.push(await exercise(job, scalar(job, false).expected));
    }
  }
  for (const size of [64, 128, 256]) {
    for (const dtype of ["f16", "i8"]) matmul.push(await benchmark(dtype, size));
  }
  assert.equal(parity.length, 11);
  assert.equal(matmul.length, 6);
  console.log(JSON.stringify({
    backend: "gpu",
    launches: controls.length + parity.length + matmul.length,
    controls,
    method: {
      cpuWarmupsPerShape: CPU_WARMUPS,
      cpuSamplesPerShape: CPU_SAMPLES,
      cpu: "Nearest-rank percentiles of scalar reference calls with inputs already widened.",
      gpu: "One sample per size and dtype after rectangular parity calls. Each job starts a new worker.",
      wall: "Entire runTensor call including admission, worker and full CPU verification.",
      rates: "Two operations per multiply-add. Speedup is scalar CPU median divided by each duration.",
      scope: "Only verifiedPlugin measures end-to-end performance. Telemetry peaks are sampled.",
    },
    parity,
    matmul,
  }, null, 2));
}

if (import.meta.main) await main();
