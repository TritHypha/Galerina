// Zero-trust pinned host-integration adapter for @galerina/compute-pacing.
// Routes real host CPU, logical thread, load, and thermal pacing observations
// through pinned zero-import WASM gates with finally linear-memory zero-scrubbing.
// Zero legacy TS imports, zero JS regexes, zero Set/Map.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import os from "node:os";

const I32_MIN = -2147483648;
const I32_MAX = 2147483647;

const BUILD_MANIFEST = Object.freeze(
  JSON.parse(readFileSync(new URL("../wasm/build-manifest.json", import.meta.url), "utf8")),
);

export const MODULE_NAMES = Object.freeze([
  "async_epoch_thermal",
  "kernel_chunk_guard",
  "passive_dispatch_budget",
  "thermal_taper_controller",
  "thread_quota_politeness",
  "time_budget_slice",
  "worker_coordination",
]);

export const DEFAULT_PACING_POLICY = Object.freeze({
  targetSystemCpuPct: 45,
  minFreeThreads: 1,
  targetWorkerDutyPct: 80,
  taperStartC: 65,
  resumeTempC: 70,
  hardCapC: 75,
  maxTaperSleepMs: 200,
  coolingPollSleepMs: 1000,
  pollIntervalMs: 250,
  maxSnapshotAgeMs: 1000,
  leaseMs: 750,
  sliceMs: 16,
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
    throw new Error("compute-pacing: " + name + ".wasm failed SHA-256 or byte-length manifest pin");
  }
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error("compute-pacing: " + name + ".wasm must have zero WASM imports");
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
  asyncEpochThermal: loadPinnedWasm("async_epoch_thermal"),
  kernelChunkGuard: loadPinnedWasm("kernel_chunk_guard"),
  passiveDispatchBudget: loadPinnedWasm("passive_dispatch_budget"),
  thermalTaperController: loadPinnedWasm("thermal_taper_controller"),
  threadQuotaPoliteness: loadPinnedWasm("thread_quota_politeness"),
  timeBudgetSlice: loadPinnedWasm("time_budget_slice"),
  workerCoordination: loadPinnedWasm("worker_coordination"),
});

function sumCpuTicks(cpus) {
  let idle = 0;
  let total = 0;
  for (let i = 0; i < cpus.length; i += 1) {
    const t = cpus[i].times;
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.idle + t.irq;
  }
  return { idle, total };
}

export async function sampleHostComputePacingObservations(sampleWindowMs) {
  const windowMs = isSafeI32(sampleWindowMs) && sampleWindowMs >= 5 && sampleWindowMs <= 500
    ? sampleWindowMs
    : 25;
  const logicalThreads = os.availableParallelism();
  const s0 = sumCpuTicks(os.cpus());
  await new Promise((resolve) => setTimeout(resolve, windowMs));
  const s1 = sumCpuTicks(os.cpus());
  const deltaTotal = s1.total - s0.total;
  const deltaIdle = s1.idle - s0.idle;
  const cpuLoadPct = deltaTotal > 0
    ? Math.max(0, Math.min(100, Math.round(((deltaTotal - deltaIdle) * 100) / deltaTotal)))
    : -1;

  return Object.freeze({
    ok: logicalThreads >= 2 && cpuLoadPct >= 0 && cpuLoadPct <= 100,
    logicalThreads,
    cpuLoadPct,
    snapshotAgeMs: windowMs,
  });
}

export function qualifyComputePacingHost(obs, policyOverrides) {
  const p = Object.assign({}, DEFAULT_PACING_POLICY, policyOverrides || {});
  if (!obs || typeof obs !== "object" || obs.ok !== true) {
    return Object.freeze({
      politenessPolicyVerdict: 0,
      allocatedThreads: 0,
      threadAllocationVerdict: 0,
      projectedSystemCpuPct: -1,
      thermalPolicyVerdict: 0,
      nextHoldLatch: 1,
      thermalVerdict: 0,
      thermalSleepMs: p.coolingPollSleepMs,
      cadenceVerdict: 0,
      snapshotVerdict: 0,
      batchAdmissionVerdict: 0,
      dispatchBudgetVerdict: 0,
      overallVerdict: 0,
    });
  }

  const politenessPolicyVerdict = invokeScrubbed(wasm.threadQuotaPoliteness, "validatePolitenessPolicyK3", [
    obs.logicalThreads,
    p.targetSystemCpuPct,
    p.minFreeThreads,
    p.targetWorkerDutyPct,
  ]);
  const allocatedThreads = invokeScrubbed(wasm.threadQuotaPoliteness, "planAllocatedWorkerThreads", [
    obs.logicalThreads,
    p.targetSystemCpuPct,
    p.minFreeThreads,
    p.targetWorkerDutyPct,
  ]);
  const threadAllocationVerdict = invokeScrubbed(wasm.threadQuotaPoliteness, "validateThreadAllocationK3", [
    allocatedThreads,
    obs.logicalThreads,
    p.targetSystemCpuPct,
    p.minFreeThreads,
    p.targetWorkerDutyPct,
  ]);
  const projectedSystemCpuPct = invokeScrubbed(wasm.threadQuotaPoliteness, "computeProjectedSystemCpuPct", [
    allocatedThreads,
    obs.logicalThreads,
    p.targetWorkerDutyPct,
  ]);

  // Thermal sensor reading must be explicitly provided; missing/unreadable stays UNKNOWN (0).
  const hasThermal = isSafeI32(obs.rawTempC) && isSafeI32(obs.filteredTempC);
  const priorHold = isSafeI32(obs.priorHoldLatched) ? obs.priorHoldLatched : 0;

  const thermalPolicyVerdict = invokeScrubbed(wasm.thermalTaperController, "validateThermalTaperPolicyK3", [
    p.taperStartC,
    p.resumeTempC,
    p.hardCapC,
    p.maxTaperSleepMs,
    p.coolingPollSleepMs,
  ]);
  const nextHoldLatch = hasThermal
    ? invokeScrubbed(wasm.thermalTaperController, "nextThermalHoldLatch", [
        priorHold,
        obs.rawTempC,
        obs.filteredTempC,
        p.resumeTempC,
        p.hardCapC,
      ])
    : 1;
  const thermalVerdict = hasThermal
    ? invokeScrubbed(wasm.thermalTaperController, "evaluateThermalTaperVerdictK3", [
        obs.rawTempC,
        obs.filteredTempC,
        p.taperStartC,
        p.resumeTempC,
        p.hardCapC,
        nextHoldLatch,
        p.maxTaperSleepMs,
        p.coolingPollSleepMs,
      ])
    : 0;
  const thermalSleepMs = hasThermal
    ? invokeScrubbed(wasm.thermalTaperController, "planThermalSleepMs", [
        obs.rawTempC,
        obs.filteredTempC,
        p.taperStartC,
        p.resumeTempC,
        p.hardCapC,
        nextHoldLatch,
        p.maxTaperSleepMs,
        p.coolingPollSleepMs,
      ])
    : p.coolingPollSleepMs;

  const cadenceVerdict = invokeScrubbed(wasm.asyncEpochThermal, "validatePollCadenceK3", [
    p.pollIntervalMs,
    p.maxSnapshotAgeMs,
  ]);
  const snapshotVerdict = invokeScrubbed(wasm.asyncEpochThermal, "readAsyncSnapshotK3", [
    isSafeI32(obs.snapshotEpoch) ? obs.snapshotEpoch : 1,
    isSafeI32(obs.expectedEpoch) ? obs.expectedEpoch : 1,
    thermalVerdict,
    isSafeI32(obs.snapshotAgeMs) ? obs.snapshotAgeMs : -1,
    p.maxSnapshotAgeMs,
  ]);
  const batchAdmissionVerdict = invokeScrubbed(wasm.asyncEpochThermal, "admitWorkerBatchFromSnapshotK3", [
    cadenceVerdict,
    snapshotVerdict,
  ]);

  const activeCpu = isSafeI32(obs.activeCpu) ? obs.activeCpu : 0;
  const requestedCpu = isSafeI32(obs.requestedCpu) ? obs.requestedCpu : Math.min(1, Math.max(0, allocatedThreads));
  const activeGpu = isSafeI32(obs.activeGpu) ? obs.activeGpu : 0;
  const requestedGpu = isSafeI32(obs.requestedGpu) ? obs.requestedGpu : 0;

  const dispatchBudgetVerdict = invokeScrubbed(wasm.passiveDispatchBudget, "admitPassiveDispatchBudgetK3", [
    thermalVerdict,
    isSafeI32(obs.snapshotAgeMs) ? obs.snapshotAgeMs : -1,
    obs.logicalThreads,
    obs.cpuLoadPct,
    activeCpu,
    requestedCpu,
    activeGpu,
    requestedGpu,
    p.sliceMs,
  ]);

  const sessionCadenceVerdict = invokeScrubbed(wasm.passiveDispatchBudget, "validatePassiveSessionCadenceK3", [
    p.pollIntervalMs,
    p.leaseMs,
  ]);

  let overallVerdict = 1;
  const checks = [
    politenessPolicyVerdict,
    threadAllocationVerdict,
    thermalPolicyVerdict,
    thermalVerdict,
    batchAdmissionVerdict,
    dispatchBudgetVerdict,
    sessionCadenceVerdict,
  ];
  for (let i = 0; i < checks.length; i += 1) {
    if (checks[i] === -1) {
      overallVerdict = -1;
      break;
    }
    if (checks[i] !== 1) {
      overallVerdict = 0;
    }
  }

  return Object.freeze({
    politenessPolicyVerdict,
    allocatedThreads,
    threadAllocationVerdict,
    projectedSystemCpuPct,
    thermalPolicyVerdict,
    nextHoldLatch,
    thermalVerdict,
    thermalSleepMs,
    cadenceVerdict,
    snapshotVerdict,
    batchAdmissionVerdict,
    dispatchBudgetVerdict,
    sessionCadenceVerdict,
    overallVerdict,
  });
}
