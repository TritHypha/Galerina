// Zero-trust pinned host-integration adapter for @galerina/runtime-invariants.
// Routes real host clock, memory, and process invariant observations through
// pinned zero-import WASM gates with finally linear-memory zero-scrubbing.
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
  "hardware_supervisor",
  "job_snapshot_epoch",
  "k3_external_effect",
  "receipt_ledger",
  "scoped_worker_group",
  "tagged_metric_clocks",
  "test_attestation_gate",
]);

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
    throw new Error("runtime-invariants: " + name + ".wasm failed SHA-256 or byte-length manifest pin");
  }
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error("runtime-invariants: " + name + ".wasm must have zero WASM imports");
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
  hardwareSupervisor: loadPinnedWasm("hardware_supervisor"),
  jobSnapshotEpoch: loadPinnedWasm("job_snapshot_epoch"),
  k3ExternalEffect: loadPinnedWasm("k3_external_effect"),
  receiptLedger: loadPinnedWasm("receipt_ledger"),
  scopedWorkerGroup: loadPinnedWasm("scoped_worker_group"),
  taggedMetricClocks: loadPinnedWasm("tagged_metric_clocks"),
  testAttestationGate: loadPinnedWasm("test_attestation_gate"),
});

export function sampleHostRuntimeObservations() {
  const wallStartNs = process.hrtime.bigint();
  const cpuStart = process.cpuUsage();
  // Bounded deterministic work window so monotonic wall clock advances cleanly.
  let acc = 0;
  for (let i = 1; i <= 25000; i += 1) {
    acc = (acc + i) % 1000003;
  }
  const cpuDelta = process.cpuUsage(cpuStart);
  const wallEndNs = process.hrtime.bigint();
  const wallElapsedMs = Math.max(1, Number((wallEndNs - wallStartNs) / 1000000n));
  const workerActiveMs = Math.min(
    wallElapsedMs,
    Math.max(0, Math.round((cpuDelta.user + cpuDelta.system) / 1000)),
  );
  const mem = process.memoryUsage();
  const totalMemMiB = Math.floor(os.totalmem() / (1024 * 1024));
  const freeMemMiB = Math.floor(os.freemem() / (1024 * 1024));
  const rssMiB = Math.floor(mem.rss / (1024 * 1024));
  const heapUsedMiB = Math.floor(mem.heapUsed / (1024 * 1024));
  const logicalThreads = os.availableParallelism();
  const uptimeSec = Math.floor(os.uptime());

  const hostMemoryHealthy = totalMemMiB > 0 && freeMemMiB > 0 && rssMiB >= 0 && rssMiB <= totalMemMiB;
  const hostClockHealthy = wallEndNs >= wallStartNs && wallElapsedMs >= 1;

  return Object.freeze({
    ok: hostMemoryHealthy && hostClockHealthy && logicalThreads >= 1,
    pid: process.pid,
    logicalThreads,
    totalMemMiB,
    freeMemMiB,
    rssMiB,
    heapUsedMiB,
    uptimeSec,
    wallStartMs: 1000,
    wallEndMs: 1000 + wallElapsedMs,
    wallElapsedMs,
    workerActiveMs,
    checksum: acc,
  });
}

export function composeK3(verdicts) {
  if (!Array.isArray(verdicts) || verdicts.length === 0) return 0;
  let sawUnknown = false;
  for (let i = 0; i < verdicts.length; i += 1) {
    const v = verdicts[i];
    if (v === -1) return -1;
    if (v !== 1) sawUnknown = true;
  }
  return sawUnknown ? 0 : 1;
}

export function qualifyRuntimeInvariantsHost(obs, overrides) {
  if (!obs || typeof obs !== "object" || obs.ok !== true) {
    return Object.freeze({
      supervisorVerdict: 0,
      latchState: 1,
      workerTokenVerdict: 0,
      clockBindingVerdict: 0,
      workerDutyPct: -1,
      snapshotVerdict: 0,
      effectVerdict: 0,
      receiptVerdict: 0,
      scopeDispatchVerdict: 0,
      attestationVerdict: 0,
      privilegedGateVerdict: 0,
      overallVerdict: 0,
    });
  }

  const o = overrides && typeof overrides === "object" ? overrides : {};
  const priorLatchedFault = isSafeI32(o.priorLatchedFault) ? o.priorLatchedFault : 0;
  const cpuSensorK3 = isSafeI32(o.cpuSensorK3) ? o.cpuSensorK3 : 1;
  const gpuTelemetryK3 = isSafeI32(o.gpuTelemetryK3) ? o.gpuTelemetryK3 : 1;
  const ioHealthK3 = isSafeI32(o.ioHealthK3) ? o.ioHealthK3 : 1;
  const consecutiveUnknowns = isSafeI32(o.consecutiveUnknowns) ? o.consecutiveUnknowns : 0;
  const maxAllowedUnknowns = isSafeI32(o.maxAllowedUnknowns) ? o.maxAllowedUnknowns : 3;

  const supervisorVerdict = invokeScrubbed(wasm.hardwareSupervisor, "evaluateSupervisorTreeK3", [
    priorLatchedFault,
    cpuSensorK3,
    gpuTelemetryK3,
    ioHealthK3,
    consecutiveUnknowns,
    maxAllowedUnknowns,
  ]);
  const latchState = invokeScrubbed(wasm.hardwareSupervisor, "nextSupervisorLatchState", [
    priorLatchedFault,
    supervisorVerdict,
  ]);
  const workerTokenVerdict = invokeScrubbed(wasm.hardwareSupervisor, "admitWorkerTokenK3", [
    latchState,
    supervisorVerdict,
    isSafeI32(o.workerKind) ? o.workerKind : 1,
  ]);

  const clockBindingVerdict = invokeScrubbed(wasm.taggedMetricClocks, "validateRateUnitBindingK3", [
    isSafeI32(o.workScopeTag) ? o.workScopeTag : 1,
    isSafeI32(o.clockTag) ? o.clockTag : 1,
  ]);
  const workerDutyPct = invokeScrubbed(wasm.taggedMetricClocks, "computeWorkerActiveDutyPct", [
    obs.workerActiveMs,
    obs.wallElapsedMs,
  ]);

  const snapshotVerdict = invokeScrubbed(wasm.jobSnapshotEpoch, "admitSnapshotVerificationK3", [
    isSafeI32(o.dispatchTokenId) ? o.dispatchTokenId : 101,
    isSafeI32(o.verifiedTokenId) ? o.verifiedTokenId : 101,
    isSafeI32(o.snapshotExternalEpoch) ? o.snapshotExternalEpoch : 7,
    isSafeI32(o.activeExternalEpoch) ? o.activeExternalEpoch : 7,
    isSafeI32(o.dispatchLocalCursor) ? o.dispatchLocalCursor : 1,
    isSafeI32(o.activeLocalCursor) ? o.activeLocalCursor : 1,
    isSafeI32(o.usedMutableCurrentJob) ? o.usedMutableCurrentJob : 0,
    isSafeI32(o.cpuVerified) ? o.cpuVerified : 1,
  ]);

  const effectVerdict = invokeScrubbed(wasm.k3ExternalEffect, "classifyExternalEffectOutcomeK3", [
    isSafeI32(o.transportSucceeded) ? o.transportSucceeded : 1,
    isSafeI32(o.externalAccepted) ? o.externalAccepted : 1,
    isSafeI32(o.postCallError) ? o.postCallError : 0,
  ]);

  const receiptBucketVerdict = invokeScrubbed(wasm.receiptLedger, "routeReceiptStorageBucketK3", [
    isSafeI32(o.executionMode) ? o.executionMode : 1,
    isSafeI32(o.targetBucket) ? o.targetBucket : 1,
  ]);
  const receiptVerdict = invokeScrubbed(wasm.receiptLedger, "validateReceiptCompletenessK3", [
    1,
    1,
    0,
    0,
    1,
    obs.wallStartMs,
    obs.wallEndMs,
    isSafeI32(o.executionMode) ? o.executionMode : 1,
    isSafeI32(o.targetBucket) ? o.targetBucket : 1,
  ]);

  const scopeDispatchVerdict = invokeScrubbed(wasm.scopedWorkerGroup, "admitComputeDispatchInScopeK3", [
    isSafeI32(o.scopePhase) ? o.scopePhase : 0,
    isSafeI32(o.deadlineReached) ? o.deadlineReached : 0,
    isSafeI32(o.cpuCoolingActive) ? o.cpuCoolingActive : 0,
    supervisorVerdict,
  ]);

  const attestationVerdict = invokeScrubbed(wasm.testAttestationGate, "verifyAttestationK3", [
    isSafeI32(o.allowSubmit) ? o.allowSubmit : 0,
    isSafeI32(o.attestationPresent) ? o.attestationPresent : 1,
    isSafeI32(o.sourceDigestMatch) ? o.sourceDigestMatch : 1,
    isSafeI32(o.kernelDigestMatch) ? o.kernelDigestMatch : 1,
    isSafeI32(o.testsPassedCount) ? o.testsPassedCount : 10,
    isSafeI32(o.testsFailedCount) ? o.testsFailedCount : 0,
    isSafeI32(o.attestationAgeSec) ? o.attestationAgeSec : 5,
    isSafeI32(o.maxAttestationAgeSec) ? o.maxAttestationAgeSec : 3600,
  ]);

  const privilegedGateVerdict = invokeScrubbed(
    wasm.testAttestationGate,
    "evaluatePrivilegedExecutionGateK3",
    [
      attestationVerdict,
      supervisorVerdict,
      gpuTelemetryK3,
      receiptBucketVerdict,
    ],
  );

  const overallVerdict = composeK3([
    supervisorVerdict,
    workerTokenVerdict,
    clockBindingVerdict,
    snapshotVerdict,
    effectVerdict,
    receiptVerdict,
    scopeDispatchVerdict,
    privilegedGateVerdict,
  ]);

  return Object.freeze({
    supervisorVerdict,
    latchState,
    workerTokenVerdict,
    clockBindingVerdict,
    workerDutyPct,
    snapshotVerdict,
    effectVerdict,
    receiptBucketVerdict,
    receiptVerdict,
    scopeDispatchVerdict,
    attestationVerdict,
    privilegedGateVerdict,
    overallVerdict,
  });
}
