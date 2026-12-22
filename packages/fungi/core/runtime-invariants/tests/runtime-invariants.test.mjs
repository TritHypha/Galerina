/**
 * Core Galerina Passive Runtime Invariants — Live WASM Verification & Anti-Vacuity Mutant Suite
 * Covers all 7 passive zero-trust runtime invariants under packages/fungi/core/runtime-invariants/
 * plus cross-module integration with packages/fungi/core/gpu-governance/gpu_governance.fungi.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG_DIR = path.join(HERE, "..");
const GPU_GOV_PATH = path.join(PKG_DIR, "..", "gpu-governance", "gpu_governance.fungi");

const MODULE_FILES = [
  "job_snapshot_epoch.fungi",
  "scoped_worker_group.fungi",
  "k3_external_effect.fungi",
  "tagged_metric_clocks.fungi",
  "hardware_supervisor.fungi",
  "receipt_ledger.fungi",
  "test_attestation_gate.fungi",
];

async function compileToWasm(src, filename) {
  const p = L.parseProgram(src, filename, { requireVersionHeader: true });
  const parseErrs = (p.diagnostics ?? []).filter((d) => d.severity === "error");
  assert.equal(parseErrs.length, 0, `${filename} parse errors: ` + parseErrs.map((e) => e.message).join("; "));
  const tc = L.checkTypes(p.ast);
  const tcErrs = (tc.diagnostics ?? []).filter((d) => d.severity === "error");
  assert.equal(tcErrs.length, 0, `${filename} type errors: ` + tcErrs.map((e) => e.message).join("; "));
  const ovf = L.checkI32OverflowRanges(p.ast, { strictUnknownAsError: true });
  assert.equal(ovf.diagnostics.length, 0, `${filename} strict i32 overflow diagnostics: ` + JSON.stringify(ovf.diagnostics));
  const fx = L.checkEffects(p.flows, p.ast);
  const { gir } = L.emitGIR(p.ast, p.flows, fx);
  const wat = L.renderWAT(L.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", p.ast, true));
  const asm = await L.assembleWAT(wat);
  assert.ok(asm.valid && asm.diagnostics.length === 0, `${filename} WAT assembly failed: ` + JSON.stringify(asm.diagnostics));
  const { instance } = await WebAssembly.instantiate(asm.wasm, {});
  return { exports: instance.exports, wasmBytes: asm.wasm.length, wat, src };
}

const MODS = {};
for (const file of MODULE_FILES) {
  const src = fs.readFileSync(path.join(PKG_DIR, file), "utf8");
  MODS[file] = await compileToWasm(src, file);
}
const GPU_GOV = await compileToWasm(fs.readFileSync(GPU_GOV_PATH, "utf8"), "gpu_governance.fungi");

const M1 = MODS["job_snapshot_epoch.fungi"].exports;
const M2 = MODS["scoped_worker_group.fungi"].exports;
const M3 = MODS["k3_external_effect.fungi"].exports;
const M4 = MODS["tagged_metric_clocks.fungi"].exports;
const M5 = MODS["hardware_supervisor.fungi"].exports;
const M6 = MODS["receipt_ledger.fungi"].exports;
const M7 = MODS["test_attestation_gate.fungi"].exports;

describe("Core Galerina Runtime Invariants — Compiler & Strict i32 Safety", () => {
  it("compiles all 7 .fungi modules with 0 parse/type/strict-i32-overflow errors and valid WASM", () => {
    for (const file of MODULE_FILES) {
      assert.ok(MODS[file].wasmBytes > 0, `${file} WASM binary must be non-empty`);
      // Note: wat-emitter only emits __fungi_trap_reason_get for modules containing arithmetic ops.
    }
    assert.equal(typeof M1.validateJobSnapshotTokenK3, "function");
    assert.equal(typeof M1.checkExternalEpochFreshnessK3, "function");
    assert.equal(typeof M1.admitSnapshotVerificationK3, "function");
    assert.equal(typeof M2.validateScopePhaseTransitionK3, "function");
    assert.equal(typeof M2.admitFinalReceiptWriteK3, "function");
    assert.equal(typeof M2.scheduleVerificationLaneK3, "function");
    assert.equal(typeof M2.admitComputeDispatchInScopeK3, "function");
    assert.equal(typeof M3.classifyExternalEffectOutcomeK3, "function");
    assert.equal(typeof M3.reconcileExternalEffectK3, "function");
    assert.equal(typeof M3.admitConfirmedLedgerWriteK3, "function");
    assert.equal(typeof M3.validateFinalEffectStatusK3, "function");
    assert.equal(typeof M4.validateRateUnitBindingK3, "function");
    assert.equal(typeof M4.computeTaggedRatePerSec, "function");
    assert.equal(typeof M4.computeCombinedWallRate, "function");
    assert.equal(typeof M4.computeWorkerActiveDutyPct, "function");
    assert.equal(typeof M5.evaluateSupervisorTreeK3, "function");
    assert.equal(typeof M5.nextSupervisorLatchState, "function");
    assert.equal(typeof M5.admitWorkerTokenK3, "function");
    assert.equal(typeof M6.routeReceiptStorageBucketK3, "function");
    assert.equal(typeof M6.validateReceiptCompletenessK3, "function");
    assert.equal(typeof M6.validatePauseHistogramConservationK3, "function");
    assert.equal(typeof M7.verifyAttestationK3, "function");
    assert.equal(typeof M7.evaluatePrivilegedExecutionGateK3, "function");
  });
});

describe("Invariant 1: Immutable JobSnapshot Tokens & Split Epochs (ExternalEpoch vs LocalCursor)", () => {
  it("validates frozen snapshot tokens and rejects unfrozen or invalid tokens", () => {
    assert.equal(M1.validateJobSnapshotTokenK3(101, 900001, 1, 1, 777), 1);
    assert.equal(M1.validateJobSnapshotTokenK3(101, 900001, 1, 0, 777), -1); // unfrozen -> DENY
    assert.equal(M1.validateJobSnapshotTokenK3(0, 900001, 1, 1, 777), 0); // invalid ID -> UNKNOWN
    assert.equal(M1.validateJobSnapshotTokenK3(101, 0, 1, 1, 777), 0);
  });

  it("checks freshness strictly on ExternalEpoch and NEVER discards work when LocalCursor rolls", () => {
    // Same ExternalEpoch -> fresh (1); ExternalEpoch advance -> stale (-1); regression -> UNKNOWN (0)
    assert.equal(M1.checkExternalEpochFreshnessK3(900001, 900001), 1);
    assert.equal(M1.checkExternalEpochFreshnessK3(900001, 900002), -1);
    assert.equal(M1.checkExternalEpochFreshnessK3(900002, 900001), 0);

    // LocalCursor (extraNonce) rolled from 1 -> 42 while ExternalEpoch stayed 900001 -> ALLOW (1)!
    assert.equal(M1.admitSnapshotVerificationK3(101, 101, 900001, 900001, 1, 42, 0, 1), 1);

    // Reading mutable currentJob -> DENY (-1)
    assert.equal(M1.admitSnapshotVerificationK3(101, 101, 900001, 900001, 1, 1, 1, 1), -1);
    // Token mismatch -> DENY (-1)
    assert.equal(M1.admitSnapshotVerificationK3(101, 102, 900001, 900001, 1, 1, 0, 1), -1);
    // True ExternalEpoch advance -> DENY (-1)
    assert.equal(M1.admitSnapshotVerificationK3(101, 101, 900001, 900002, 1, 1, 0, 1), -1);
    // Unverified (0) -> UNKNOWN; failed verification (-1) -> DENY
    assert.equal(M1.admitSnapshotVerificationK3(101, 101, 900001, 900001, 1, 42, 0, 0), 0);
    assert.equal(M1.admitSnapshotVerificationK3(101, 101, 900001, 900001, 1, 42, 0, -1), -1);
  });
});

describe("Invariant 2: ScopedWorkerGroup Lifecycle & Priority Verification Lanes", () => {
  it("enforces strictly monotonic shutdown: stopProducers -> awaitAllWorkers -> drainAndVerify -> finalize", () => {
    // Valid monotonic transitions
    assert.equal(M2.validateScopePhaseTransitionK3(0, 1, 2, 2, 3), 1);
    assert.equal(M2.validateScopePhaseTransitionK3(1, 2, 0, 2, 3), 1);
    assert.equal(M2.validateScopePhaseTransitionK3(2, 3, 0, 0, 3), 1);
    assert.equal(M2.validateScopePhaseTransitionK3(3, 4, 0, 0, 0), 1);

    // Skipping phases -> DENY
    assert.equal(M2.validateScopePhaseTransitionK3(0, 4, 0, 0, 0), -1);
    assert.equal(M2.validateScopePhaseTransitionK3(1, 3, 0, 0, 0), -1);
    // Advancing with active producers, active workers, or pending results -> DENY
    assert.equal(M2.validateScopePhaseTransitionK3(1, 2, 1, 0, 0), -1);
    assert.equal(M2.validateScopePhaseTransitionK3(2, 3, 0, 1, 0), -1);
    assert.equal(M2.validateScopePhaseTransitionK3(3, 4, 0, 0, 1), -1);
  });

  it("blocks premature final receipt writes and lets verification lane bypass cooling sleeps & deadlines", () => {
    assert.equal(M2.admitFinalReceiptWriteK3(3, 0, 0, 0, 0), 1);
    assert.equal(M2.admitFinalReceiptWriteK3(0, 0, 0, 0, 0), -1); // still RUNNING
    assert.equal(M2.admitFinalReceiptWriteK3(3, 1, 0, 0, 0), -1); // producer alive
    assert.equal(M2.admitFinalReceiptWriteK3(3, 0, 1, 0, 0), -1); // gpuLoop still alive
    assert.equal(M2.admitFinalReceiptWriteK3(3, 0, 0, 1, 0), -1); // pending result queued
    assert.equal(M2.admitFinalReceiptWriteK3(3, 0, 0, 0, 1), -1); // unverified result queued

    // Verification lane runs when pendingResults > 0 even during CPU cooling AND after deadline
    assert.equal(M2.scheduleVerificationLaneK3(3, 1, 1), 1);
    assert.equal(M2.scheduleVerificationLaneK3(1, 1, 0), 1);
    assert.equal(M2.scheduleVerificationLaneK3(0, 0, 0), 0); // idle when queue empty

    // Compute lane stops on cooling (0), deadline (-1), shutdown (-1), or supervisor fault (-1)
    assert.equal(M2.admitComputeDispatchInScopeK3(0, 0, 0, 1), 1);
    assert.equal(M2.admitComputeDispatchInScopeK3(0, 0, 1, 1), 0); // cooling pauses compute
    assert.equal(M2.admitComputeDispatchInScopeK3(0, 1, 0, 1), -1); // deadline stops compute
    assert.equal(M2.admitComputeDispatchInScopeK3(1, 0, 0, 1), -1); // stopping phase
    assert.equal(M2.admitComputeDispatchInScopeK3(0, 0, 0, -1), -1); // fault
  });
});

describe("Invariant 3: Mandatory K3 External-Effect State Machine & Reconciliation", () => {
  it("downgrades post-call & transport errors to UNKNOWN and routes reconciled confirmations identically", () => {
    assert.equal(M3.classifyExternalEffectOutcomeK3(1, 1, 0), 1); // CONFIRMED
    assert.equal(M3.classifyExternalEffectOutcomeK3(1, -1, 0), -1); // REJECTED
    assert.equal(M3.classifyExternalEffectOutcomeK3(0, 1, 0), 0); // transport failed -> UNKNOWN
    // Post-call error after apparent acceptance -> downgrades to UNKNOWN (never throws/drops)
    assert.equal(M3.classifyExternalEffectOutcomeK3(1, 1, 1), 0);

    // Reconciliation of UNKNOWN -> CONFIRMED (1) or REJECTED (-1) or remains UNKNOWN (0)
    assert.equal(M3.reconcileExternalEffectK3(0, 1, 1, 0), 1);
    assert.equal(M3.reconcileExternalEffectK3(0, 1, -1, 0), -1);
    assert.equal(M3.reconcileExternalEffectK3(0, 0, 1, 0), 0); // not queried -> stays UNKNOWN
    assert.equal(M3.reconcileExternalEffectK3(0, 1, 1, 1), 0); // reconcile error -> stays UNKNOWN
    // Direct CONFIRMED/REJECTED preserved
    assert.equal(M3.reconcileExternalEffectK3(1, 0, 0, 0), 1);
    assert.equal(M3.reconcileExternalEffectK3(-1, 0, 0, 0), -1);
  });

  it("enforces confirmed-only ledger canonical path and prevents unrecorded or false confirmations", () => {
    assert.equal(M3.admitConfirmedLedgerWriteK3(1, 1), 1);
    assert.equal(M3.admitConfirmedLedgerWriteK3(0, 1), -1); // UNKNOWN cannot write confirmed ledger
    assert.equal(M3.admitConfirmedLedgerWriteK3(-1, 1), -1); // REJECTED cannot write confirmed ledger
    assert.equal(M3.admitConfirmedLedgerWriteK3(1, 2), -1); // divergent persistence path denied

    // Exact consistency between finalWitness, claimedConfirmedStatus, confirmedLedgerPersisted
    assert.equal(M3.validateFinalEffectStatusK3(1, 1, 1), 1);
    assert.equal(M3.validateFinalEffectStatusK3(0, 0, 0), 1);
    assert.equal(M3.validateFinalEffectStatusK3(-1, 0, 0), 1);
    assert.equal(M3.validateFinalEffectStatusK3(1, 1, 0), -1); // unrecorded confirmation -> DENY!
    assert.equal(M3.validateFinalEffectStatusK3(1, 0, 1), -1); // inconsistent status -> DENY!
    assert.equal(M3.validateFinalEffectStatusK3(0, 1, 0), -1); // false confirmation -> DENY!
    assert.equal(M3.validateFinalEffectStatusK3(-1, 1, 1), -1); // false confirmation -> DENY!
  });
});

describe("Invariant 4: Tagged Clock/Unit Metric Accumulators", () => {
  it("rejects mixed-denominator rate pairings (combined attempts / CPU-only active ms)", () => {
    assert.equal(M4.validateRateUnitBindingK3(1, 1), 1); // COMBINED / WALL -> ALLOW
    assert.equal(M4.validateRateUnitBindingK3(1, 2), -1); // COMBINED / CPU_ACTIVE -> DENY
    assert.equal(M4.validateRateUnitBindingK3(1, 3), -1); // COMBINED / GPU_ACTIVE -> DENY
    assert.equal(M4.validateRateUnitBindingK3(2, 2), 1); // CPU / CPU_ACTIVE -> ALLOW
    assert.equal(M4.validateRateUnitBindingK3(2, 3), -1); // CPU / GPU_ACTIVE -> DENY
    assert.equal(M4.validateRateUnitBindingK3(3, 3), 1); // GPU / GPU_ACTIVE -> ALLOW
    assert.equal(M4.validateRateUnitBindingK3(3, 2), -1); // GPU / CPU_ACTIVE -> DENY

    assert.equal(M4.computeTaggedRatePerSec(500, 1000, 1, 1), 500);
    assert.equal(M4.computeTaggedRatePerSec(500, 1000, 1, 2), -1); // rejected!
    assert.equal(M4.computeTaggedRatePerSec(500, 1000, 3, 2), -1); // rejected!
  });

  it("computes combined wall-clock rate from monotonic wall time and bounds worker duty to [0, 100]", () => {
    // 100k CPU + 900k GPU over 2000ms wall = 500,000 attempts/sec
    assert.equal(M4.computeCombinedWallRate(100, 900, 1000, 3000), 500);
    // Non-monotonic wall clock -> -1
    assert.equal(M4.computeCombinedWallRate(100, 900, 3000, 3000), -1);
    assert.equal(M4.computeCombinedWallRate(100, 900, 3001, 3000), -1);

    assert.equal(M4.computeWorkerActiveDutyPct(34, 1000), 3);
    assert.equal(M4.computeWorkerActiveDutyPct(380, 1000), 38);
    assert.equal(M4.computeWorkerActiveDutyPct(1001, 1000), -1); // >100% impossible
  });
});

describe("Invariant 5: Shared HardwareSupervisor Fault-Cancellation Tree", () => {
  it("propagates latched CPU sensor faults to cancel GPU and I/O sibling workers uniformly", () => {
    // All healthy -> ALLOW
    assert.equal(M5.evaluateSupervisorTreeK3(0, 1, 1, 1, 0, 5), 1);
    assert.equal(M5.nextSupervisorLatchState(0, 1), 0);
    assert.equal(M5.admitWorkerTokenK3(0, 1, 1), 1); // CPU
    assert.equal(M5.admitWorkerTokenK3(0, 1, 2), 1); // GPU
    assert.equal(M5.admitWorkerTokenK3(0, 1, 3), 1); // IO

    // Permanent CPU sensor FAULT (-1) while GPU telemetry is healthy (1) -> tree DENY (-1)
    const faultVerdict = M5.evaluateSupervisorTreeK3(0, -1, 1, 1, 0, 5);
    assert.equal(faultVerdict, -1);
    const latched = M5.nextSupervisorLatchState(0, faultVerdict);
    assert.equal(latched, 1);

    // Latched fault cancels CPU (1), GPU (2), and IO (3) uniformly — GPU cannot keep running!
    assert.equal(M5.admitWorkerTokenK3(latched, 1, 1), -1);
    assert.equal(M5.admitWorkerTokenK3(latched, 1, 2), -1);
    assert.equal(M5.admitWorkerTokenK3(latched, 1, 3), -1);
    // Even if sensors later report healthy (1,1,1), prior latch never self-clears
    assert.equal(M5.evaluateSupervisorTreeK3(latched, 1, 1, 1, 0, 5), -1);
    assert.equal(M5.nextSupervisorLatchState(latched, 1), 1);

    // Persistent UNKNOWN sensor readings reaching maxAllowedUnknowns escalates to FAULT (-1)
    assert.equal(M5.evaluateSupervisorTreeK3(0, 0, 1, 1, 4, 5), 0); // transient pause
    assert.equal(M5.evaluateSupervisorTreeK3(0, 0, 1, 1, 5, 5), -1); // escalated FAULT!
  });
});

describe("Invariant 6: Runtime-Owned Receipt Ledger & Unbounded Pause-Reason Histogram", () => {
  it("enforces mode-separated storage buckets, redaction, submission conservation, and zero histogram eviction", () => {
    assert.equal(M6.routeReceiptStorageBucketK3(0, 0), 1); // dryRun -> dryRun
    assert.equal(M6.routeReceiptStorageBucketK3(1, 1), 1); // liveSubmit -> liveSessions
    assert.equal(M6.routeReceiptStorageBucketK3(1, 0), -1); // live run into dry-run folder -> DENY
    assert.equal(M6.routeReceiptStorageBucketK3(0, 1), -1); // dry run into live folder -> DENY

    // Valid complete receipt: 5 attempted = 1 confirmed + 3 rejected + 1 unknown
    assert.equal(M6.validateReceiptCompletenessK3(5, 1, 3, 1, 1, 900001, 900005, 1, 1), 1);
    // Unredacted target hash -> DENY
    assert.equal(M6.validateReceiptCompletenessK3(5, 1, 3, 1, 0, 900001, 900005, 1, 1), -1);
    // Accounting mismatch (1+3+0 != 5) -> DENY
    assert.equal(M6.validateReceiptCompletenessK3(5, 1, 3, 0, 1, 900001, 900005, 1, 1), -1);
    // Non-monotonic epochs -> DENY
    assert.equal(M6.validateReceiptCompletenessK3(5, 1, 3, 1, 1, 900005, 900001, 1, 1), -1);
    // Cross-mode bucket -> DENY
    assert.equal(M6.validateReceiptCompletenessK3(5, 1, 3, 1, 1, 900001, 900005, 1, 0), -1);

    // Unbounded pause-reason histogram conservation
    assert.equal(M6.validatePauseHistogramConservationK3(142, 142, 0), 1);
    assert.equal(M6.validatePauseHistogramConservationK3(142, 142, 1), -1); // eviction loss -> DENY
    assert.equal(M6.validatePauseHistogramConservationK3(142, 10, 0), -1); // truncated sum -> DENY
  });
});

describe("Invariant 7: Hash-Bound Test Attestation Gate & gpu-governance Integration", () => {
  it("allows dry-run without attestation but fails closed to DENY on live submit without fresh hash-matched proof", () => {
    // Dry-run (allowSubmit=0) allowed even without attestation
    assert.equal(M7.verifyAttestationK3(0, 0, 0, 0, 0, 0, 0, 0), 1);
    // Live submit (allowSubmit=1) with valid fresh hash-matched attestation -> ALLOW
    assert.equal(M7.verifyAttestationK3(1, 1, 1, 1, 22, 0, 120, 3600), 1);

    // Any missing/stale/mismatched/failing condition -> DENY (-1)
    assert.equal(M7.verifyAttestationK3(1, 0, 1, 1, 22, 0, 120, 3600), -1); // absent
    assert.equal(M7.verifyAttestationK3(1, 1, 0, 1, 22, 0, 120, 3600), -1); // source SHA-256 mismatch
    assert.equal(M7.verifyAttestationK3(1, 1, 1, 0, 22, 0, 120, 3600), -1); // kernel SHA-256 mismatch
    assert.equal(M7.verifyAttestationK3(1, 1, 1, 1, 22, 1, 120, 3600), -1); // failing test
    assert.equal(M7.verifyAttestationK3(1, 1, 1, 1, 0, 0, 120, 3600), -1); // vacuous 0-test suite
    assert.equal(M7.verifyAttestationK3(1, 1, 1, 1, 22, 0, 3601, 3600), -1); // expired attestation
  });

  it("integrates live gpu_governance.wasm verdicts with HardwareSupervisor and privileged execution gate", () => {
    const gpuHealthy = GPU_GOV.exports.evaluateGpuTelemetryK3(54, 60, 68, 83, 15, 95, 120, 190, 48, 60, 0, 250, 2000);
    const gpuThrottled = GPU_GOV.exports.evaluateGpuTelemetryK3(54, 60, 68, 83, 15, 95, 120, 190, 48, 60, 4, 250, 2000);
    assert.equal(gpuHealthy, 1);
    assert.equal(gpuThrottled, -1);

    const supOk = M5.evaluateSupervisorTreeK3(0, 1, gpuHealthy, 1, 0, 5);
    const supFault = M5.evaluateSupervisorTreeK3(0, 1, gpuThrottled, 1, 0, 5);
    const attOk = M7.verifyAttestationK3(1, 1, 1, 1, 30, 0, 60, 3600);
    const bucketOk = M6.routeReceiptStorageBucketK3(1, 1);

    assert.equal(M7.evaluatePrivilegedExecutionGateK3(attOk, supOk, gpuHealthy, bucketOk), 1);
    assert.equal(M7.evaluatePrivilegedExecutionGateK3(attOk, supFault, gpuThrottled, bucketOk), -1);
    assert.equal(M7.evaluatePrivilegedExecutionGateK3(attOk, 0, gpuHealthy, bucketOk), 0);
  });
});

describe("Boundary & i32 Extremes (Zero WASM Traps Across All 7 Modules)", () => {
  it("handles INT32_MIN and INT32_MAX across every exported flow without trapping", () => {
    const MIN = -2147483648;
    const MAX = 2147483647;
    for (const v of [MIN, -1, 0, 1, MAX]) {
      assert.ok([-1, 0, 1].includes(M1.validateJobSnapshotTokenK3(v, v, v, v, v)));
      assert.ok([-1, 0, 1].includes(M1.checkExternalEpochFreshnessK3(v, v)));
      assert.ok([-1, 0, 1].includes(M1.admitSnapshotVerificationK3(v, v, v, v, v, v, v, v)));
      assert.ok([-1, 0, 1].includes(M2.validateScopePhaseTransitionK3(v, v, v, v, v)));
      assert.ok([-1, 0, 1].includes(M2.admitFinalReceiptWriteK3(v, v, v, v, v)));
      assert.ok([-1, 0, 1].includes(M2.scheduleVerificationLaneK3(v, v, v)));
      assert.ok([-1, 0, 1].includes(M2.admitComputeDispatchInScopeK3(v, v, v, v)));
      assert.ok([-1, 0, 1].includes(M3.classifyExternalEffectOutcomeK3(v, v, v)));
      assert.ok([-1, 0, 1].includes(M3.reconcileExternalEffectK3(v, v, v, v)));
      assert.ok([-1, 0, 1].includes(M3.admitConfirmedLedgerWriteK3(v, v)));
      assert.ok([-1, 0, 1].includes(M3.validateFinalEffectStatusK3(v, v, v)));
      assert.ok([-1, 0, 1].includes(M4.validateRateUnitBindingK3(v, v)));
      assert.equal(typeof M4.computeTaggedRatePerSec(v, v, v, v), "number");
      assert.equal(typeof M4.computeCombinedWallRate(v, v, v, v), "number");
      assert.equal(typeof M4.computeWorkerActiveDutyPct(v, v), "number");
      assert.ok([-1, 0, 1].includes(M5.evaluateSupervisorTreeK3(v, v, v, v, v, v)));
      assert.ok([0, 1].includes(M5.nextSupervisorLatchState(v, v)));
      assert.ok([-1, 0, 1].includes(M5.admitWorkerTokenK3(v, v, v)));
      assert.ok([-1, 0, 1].includes(M6.routeReceiptStorageBucketK3(v, v)));
      assert.ok([-1, 0, 1].includes(M6.validateReceiptCompletenessK3(v, v, v, v, v, v, v, v, v)));
      assert.ok([-1, 0, 1].includes(M6.validatePauseHistogramConservationK3(v, v, v)));
      assert.ok([-1, 0, 1].includes(M7.verifyAttestationK3(v, v, v, v, v, v, v, v)));
      assert.ok([-1, 0, 1].includes(M7.evaluatePrivilegedExecutionGateK3(v, v, v, v)));
    }
  });
});

describe("Anti-Vacuity Mutants (Every Passive Runtime Invariant Guard Must Be Caught)", () => {
  const mutants = [
    {
      file: "job_snapshot_epoch.fungi",
      name: "M1: drop mutable currentJob rejection",
      find: "if usedMutableCurrentJob != 0 { return -1 }",
      replace: "// MUTANT M1: mutable currentJob check dropped",
      probe: (exp) => exp.admitSnapshotVerificationK3(101, 101, 900001, 900001, 1, 1, 1, 1),
      expected: -1,
    },
    {
      file: "job_snapshot_epoch.fungi",
      name: "M2: drop ExternalEpoch advance staleness check",
      find: "if activeExternalEpoch > snapshotExternalEpoch { return -1 }\n  return 1",
      replace: "return 1 // MUTANT M2",
      probe: (exp) => exp.checkExternalEpochFreshnessK3(900001, 900002),
      expected: -1,
    },
    {
      file: "scoped_worker_group.fungi",
      name: "M3: drop pendingResults drain check before final receipt",
      find: "if pendingResults > 0 { return -1 }\n    return 1",
      replace: "return 1 // MUTANT M3",
      probe: (exp) => exp.validateScopePhaseTransitionK3(3, 4, 0, 0, 2),
      expected: -1,
    },
    {
      file: "k3_external_effect.fungi",
      name: "M4: drop post-call error downgrade to UNKNOWN",
      find: "if postCallError == 1 { return 0 }",
      replace: "// MUTANT M4: postCallError downgrade dropped",
      probe: (exp) => exp.classifyExternalEffectOutcomeK3(1, 1, 1),
      expected: 0,
    },
    {
      file: "k3_external_effect.fungi",
      name: "M5: drop confirmedLedgerPersisted requirement for CONFIRMED witness",
      find: "if confirmedLedgerPersisted != 1 { return -1 }",
      replace: "// MUTANT M5: confirmedLedgerPersisted check dropped",
      probe: (exp) => exp.validateFinalEffectStatusK3(1, 1, 0),
      expected: -1,
    },
    {
      file: "tagged_metric_clocks.fungi",
      name: "M6: drop combined-work vs single-worker clock rejection",
      find: "if binding != 1 { return -1 }",
      replace: "// MUTANT M6: mixed denominator check dropped",
      probe: (exp) => exp.computeTaggedRatePerSec(500, 1000, 1, 2),
      expected: -1,
    },
    {
      file: "hardware_supervisor.fungi",
      name: "M7: drop latched fault propagation to sibling workers",
      find: "if latchedFault == 1 { return -1 }",
      replace: "// MUTANT M7: latchedFault propagation dropped",
      probe: (exp) => exp.admitWorkerTokenK3(1, 1, 2),
      expected: -1,
    },
    {
      file: "hardware_supervisor.fungi",
      name: "M8: drop CPU sensor FAULT cancellation of supervisor tree",
      find: "if cpuSensorK3 == -1 { return -1 }",
      replace: "// MUTANT M8: cpuSensorK3 fault check dropped",
      probe: (exp) => exp.evaluateSupervisorTreeK3(0, -1, 1, 1, 0, 5),
      expected: -1,
    },
    {
      file: "receipt_ledger.fungi",
      name: "M9: drop submission accounting conservation check",
      find: "if accountedTotal != submissionsAttempted { return -1 }",
      replace: "// MUTANT M9: submission conservation check dropped",
      probe: (exp) => exp.validateReceiptCompletenessK3(5, 1, 3, 0, 1, 900001, 900005, 1, 1),
      expected: -1,
    },
    {
      file: "receipt_ledger.fungi",
      name: "M10: drop pause-histogram eviction-loss check",
      find: "if evictedEvents > 0 { return -1 }",
      replace: "// MUTANT M10: eviction check dropped",
      probe: (exp) => exp.validatePauseHistogramConservationK3(142, 142, 3),
      expected: -1,
    },
    {
      file: "test_attestation_gate.fungi",
      name: "M11: drop source SHA-256 digest match requirement on live submit",
      find: "if sourceDigestMatch != 1 { return -1 }",
      replace: "// MUTANT M11: source digest match dropped",
      probe: (exp) => exp.verifyAttestationK3(1, 1, 0, 1, 22, 0, 120, 3600),
      expected: -1,
    },
  ];

  for (const m of mutants) {
    it(`catches ${m.name}`, async () => {
      const baseSrc = MODS[m.file].src.replaceAll("\r\n", "\n");
      assert.ok(baseSrc.includes(m.find), `mutant anchor missing in ${m.file} for ${m.name}`);
      assert.equal(baseSrc.split(m.find).length - 1, 1, m.name);
      const mutatedSrc = baseSrc.replace(m.find, m.replace);
      const mutated = await compileToWasm(mutatedSrc, `mutant_${m.file}`);
      assert.equal(m.probe(MODS[m.file].exports), m.expected, m.name);
      const observed = m.probe(mutated.exports);
      assert.ok(Number.isInteger(observed), m.name);
      assert.notEqual(observed, m.expected, `MUTANT ESCAPED: ${m.name}`);
    });
  }
});
