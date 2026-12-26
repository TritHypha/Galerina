// Zero-trust pinned host-integration adapter for @galerina/gpu-governance.
// Strictly read-only GPU telemetry (never modifies nvidia-smi settings or power limits).
// Zero legacy TS imports, zero JS regexes, zero Set/Map, SHA-256 + byte-length WASM pins,
// zero WASM imports, and finally linear-memory zero-scrubbing.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const I32_MIN = -2147483648;
const I32_MAX = 2147483647;

const BUILD_MANIFEST = Object.freeze(
  JSON.parse(readFileSync(new URL("../wasm/build-manifest.json", import.meta.url), "utf8")),
);

export const DEFAULT_RTX2060_POLICY = Object.freeze({
  throttleTempC: 83,
  minThermalMarginC: 15,
  maxTempC: 68,
  taperStartTempC: 60,
  maxPowerW: 74,
  boardPowerLimitW: 115,
  maxUtilPct: 60,
  maxTelemetryAgeMs: 2000,
  requestedSliceMs: 16,
  maxSliceMs: 20,
  minGapMs: 5,
  backoffGapMs: 500,
  vramReserveMiB: 1024,
  vramBudgetMiB: 2048,
  vramAllocatedMiB: 0,
  vramRequestedMiB: 512,
  suspendWhileDesktopInUse: 0,
  desktopInUse: 0,
  nonWorkerCpuLoadPct: 20,
  maxNonWorkerCpuPct: 50,
  maxEnergyIntensity10uJ: 5000,
});

export function isSafeI32(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= I32_MIN && value <= I32_MAX;
}

export function verifyWasmPin(name, bytes) {
  if (typeof name !== "string" || name.length === 0) return false;
  const entry = BUILD_MANIFEST.artifacts && BUILD_MANIFEST.artifacts["wasm/" + name + ".wasm"];
  if (!entry || typeof entry.sha256 !== "string" || typeof entry.bytes !== "number") return false;
  const raw = bytes instanceof Uint8Array
    ? bytes
    : readFileSync(new URL("../wasm/" + name + ".wasm", import.meta.url));
  if (raw.length !== entry.bytes) return false;
  const digest = createHash("sha256").update(raw).digest("hex");
  return digest === entry.sha256;
}

export function loadPinnedWasm(name, overrideBytes) {
  const bytes = overrideBytes instanceof Uint8Array
    ? overrideBytes
    : readFileSync(new URL("../wasm/" + name + ".wasm", import.meta.url));
  if (!verifyWasmPin(name, bytes)) {
    throw new Error("gpu-governance: " + name + ".wasm failed SHA-256 or byte-length manifest pin");
  }
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error("gpu-governance: " + name + ".wasm must have zero WASM imports");
  }
  return new WebAssembly.Instance(mod).exports;
}

export function scrubWasmMemory(exportsObj) {
  if (!exportsObj || typeof exportsObj !== "object") return;
  if (exportsObj.memory && exportsObj.memory.buffer instanceof ArrayBuffer) {
    new Uint8Array(exportsObj.memory.buffer).fill(0);
  }
  if (typeof exportsObj.__fungi_trap_reason_clear === "function") {
    exportsObj.__fungi_trap_reason_clear();
  }
}

export function invokeScrubbed(exportsObj, fnName, args) {
  if (!exportsObj || typeof exportsObj[fnName] !== "function") {
    return 0;
  }
  for (let i = 0; i < args.length; i += 1) {
    if (!isSafeI32(args[i])) return 0;
  }
  try {
    if (typeof exportsObj.__fungi_trap_reason_clear === "function") {
      exportsObj.__fungi_trap_reason_clear();
    }
    const result = exportsObj[fnName](...args);
    if (typeof exportsObj.__fungi_trap_reason_get === "function" && exportsObj.__fungi_trap_reason_get() !== 0) {
      return 0;
    }
    return isSafeI32(result) ? result : 0;
  } finally {
    scrubWasmMemory(exportsObj);
  }
}

export const wasm = Object.freeze({
  gpuGovernance: loadPinnedWasm("gpu_governance"),
  operationalEnergy: loadPinnedWasm("operational_energy"),
});

function parseStrictFiniteNumber(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return null;
  return n;
}

export function parseNvidiaSmiCsvLine(line, telemetryAgeMs) {
  if (typeof line !== "string") {
    return Object.freeze({ ok: false, verdict: 0, reason: "missing-csv-line" });
  }
  const firstLine = line.split("\n")[0].replaceAll("\r", "").trim();
  if (firstLine.length === 0) {
    return Object.freeze({ ok: false, verdict: 0, reason: "empty-csv-line" });
  }
  const parts = firstLine.split(",");
  if (parts.length < 7) {
    return Object.freeze({ ok: false, verdict: 0, reason: "incomplete-csv-fields" });
  }
  const name = parts[0].trim();
  const tempC = parseStrictFiniteNumber(parts[1]);
  const vramUsedMiB = parseStrictFiniteNumber(parts[2]);
  const vramTotalMiB = parseStrictFiniteNumber(parts[3]);
  const powerDrawW = parseStrictFiniteNumber(parts[4]);
  const powerLimitW = parseStrictFiniteNumber(parts[5]);
  const utilPct = parseStrictFiniteNumber(parts[6]);

  if (
    name.length === 0 ||
    tempC === null ||
    vramUsedMiB === null ||
    vramTotalMiB === null ||
    powerDrawW === null ||
    powerLimitW === null ||
    utilPct === null ||
    !isSafeI32(telemetryAgeMs) ||
    telemetryAgeMs < 0
  ) {
    return Object.freeze({ ok: false, verdict: 0, reason: "non-numeric-or-invalid-telemetry" });
  }

  return Object.freeze({
    ok: true,
    name,
    tempC: Math.round(tempC),
    vramUsedMiB: Math.round(vramUsedMiB),
    vramTotalMiB: Math.round(vramTotalMiB),
    powerW: Math.round(powerDrawW),
    powerDeciW: Math.round(powerDrawW * 10),
    boardPowerLimitW: Math.round(powerLimitW),
    utilPct: Math.round(utilPct),
    throttleFlags: 0,
    telemetryAgeMs,
  });
}

export function readLiveNvidiaSmiTelemetry(options) {
  const timeoutMs = options && isSafeI32(options.timeoutMs) && options.timeoutMs > 0
    ? options.timeoutMs
    : 3000;
  const t0 = performance.now();
  let stdout = "";
  try {
    stdout = execFileSync(
      "nvidia-smi",
      [
        "--query-gpu=name,temperature.gpu,memory.used,memory.total,power.draw,power.limit,utilization.gpu",
        "--format=csv,noheader,nounits",
      ],
      { encoding: "utf8", timeout: timeoutMs, windowsHide: true },
    );
  } catch {
    return Object.freeze({ ok: false, verdict: 0, reason: "nvidia-smi-unavailable" });
  }
  const ageMs = Math.max(0, Math.round(performance.now() - t0));
  return parseNvidiaSmiCsvLine(stdout, ageMs);
}

export function qualifyGpuTelemetryHost(sample, policyOverrides) {
  if (!sample || typeof sample !== "object" || sample.ok !== true) {
    return Object.freeze({
      available: false,
      policyVerdict: 0,
      telemetryVerdict: 0,
      vramVerdict: 0,
      courteousVerdict: 0,
      plannedSliceMs: 0,
      dutyGapMs: 500,
      overallVerdict: 0,
      reason: sample && typeof sample.reason === "string" ? sample.reason : "missing-telemetry",
    });
  }

  const p = Object.assign({}, DEFAULT_RTX2060_POLICY, policyOverrides || {});
  const boardPowerW = isSafeI32(sample.boardPowerLimitW) && sample.boardPowerLimitW > 0
    ? sample.boardPowerLimitW
    : p.boardPowerLimitW;
  const derivedMaxPowerW = policyOverrides && isSafeI32(policyOverrides.maxPowerW)
    ? policyOverrides.maxPowerW
    : Math.max(1, Math.floor((boardPowerW * 65) / 100));

  const g = wasm.gpuGovernance;
  const policyVerdict = invokeScrubbed(g, "validateGpuThermalPolicyK3", [
    p.throttleTempC,
    p.minThermalMarginC,
    p.maxTempC,
    p.taperStartTempC,
  ]);
  const telemetryVerdict = invokeScrubbed(g, "evaluateGpuTelemetryK3", [
    sample.tempC,
    p.taperStartTempC,
    p.maxTempC,
    p.throttleTempC,
    p.minThermalMarginC,
    sample.powerW,
    derivedMaxPowerW,
    boardPowerW,
    sample.utilPct,
    p.maxUtilPct,
    sample.throttleFlags,
    sample.telemetryAgeMs,
    p.maxTelemetryAgeMs,
  ]);
  const plannedSliceMs = invokeScrubbed(g, "planGpuDispatchSlice", [
    telemetryVerdict,
    sample.tempC,
    p.taperStartTempC,
    p.maxTempC,
    sample.powerW,
    derivedMaxPowerW,
    p.requestedSliceMs,
    p.maxSliceMs,
  ]);
  const dutyGapMs = invokeScrubbed(g, "recommendGpuDutyGapMs", [
    telemetryVerdict,
    sample.tempC,
    p.taperStartTempC,
    p.maxTempC,
    sample.utilPct,
    p.maxUtilPct,
    p.minGapMs,
    p.backoffGapMs,
  ]);
  const deviceFreeMiB = Math.max(0, sample.vramTotalMiB - sample.vramUsedMiB);
  const vramVerdict = invokeScrubbed(g, "admitGpuVramBudget", [
    p.vramRequestedMiB,
    p.vramAllocatedMiB,
    p.vramBudgetMiB,
    deviceFreeMiB,
    p.vramReserveMiB,
  ]);
  const courteousVerdict = invokeScrubbed(g, "auditCourteousComputeK3", [
    p.nonWorkerCpuLoadPct,
    p.maxNonWorkerCpuPct,
    p.desktopInUse,
    p.suspendWhileDesktopInUse,
    plannedSliceMs > 0 ? plannedSliceMs : p.requestedSliceMs,
    dutyGapMs,
    vramVerdict,
  ]);

  let overallVerdict = 1;
  if (
    policyVerdict === -1 ||
    telemetryVerdict === -1 ||
    vramVerdict === -1 ||
    courteousVerdict === -1
  ) {
    overallVerdict = -1;
  } else if (
    policyVerdict !== 1 ||
    telemetryVerdict !== 1 ||
    vramVerdict !== 1 ||
    courteousVerdict !== 1
  ) {
    overallVerdict = 0;
  }

  return Object.freeze({
    available: true,
    name: sample.name,
    sample,
    policyVerdict,
    telemetryVerdict,
    vramVerdict,
    courteousVerdict,
    plannedSliceMs,
    dutyGapMs,
    overallVerdict,
  });
}

export function qualifyLiveHostGpu(policyOverrides, options) {
  const sample = readLiveNvidiaSmiTelemetry(options);
  return qualifyGpuTelemetryHost(sample, policyOverrides);
}
