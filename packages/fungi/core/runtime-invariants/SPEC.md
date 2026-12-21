# Core Galerina Passive Runtime Invariants Specification

**Modules:** `packages/fungi/core/runtime-invariants/*.fungi`  
**Test Suite:** `packages/fungi/core/runtime-invariants/tests/runtime-invariants.test.mjs`  
**Status:** Core pure-`.fungi` zero-trust runtime modules (zero TypeScript-freeze violations)

## 1. Unifying Principle

Developer application code should supply **only pure work functions and domain rules**. Galerina's pure-`.fungi` WASM runtime owns epochs, worker lifetimes, K3 external-effect reconciliation, metric clocks, hardware-fault cancellation, receipts, and test-attestation gates so that passive developer-code bugs become **structurally impossible**.

All seven modules compile cleanly to standalone WASM with:
- `0` parse errors (`@version 1`)
- `0` type errors
- `0` strict `i32` overflow diagnostics (`checkI32OverflowRanges(..., { strictUnknownAsError: true })`)
- `0` effect violations (pure, deterministic transitions)

## 2. K3 Verdict ABI

Consistent with `packages/fungi/core/gpu-governance/gpu_governance.fungi`:
- `1` = `ALLOW` / `CONFIRMED` (verified, fresh, healthy, and within policy)
- `0` = `UNKNOWN` (fail-closed pause, pending reconciliation, or invalid/unreadable input)
- `-1` = `DENY` / `REJECTED` / `FAULT` (fail-closed rejection, lifecycle violation, latched cancellation, or policy breach)

## 3. Seven Passive Invariants & Failure Classes Eliminated

| # | Failure Class Eliminated | Pure `.fungi` Module | Exported Flows | Passive Runtime Guarantee |
|---|---|---|---|---|
| 1 | Completed work discarded during job changes | `job_snapshot_epoch.fungi` | `validateJobSnapshotTokenK3`, `checkExternalEpochFreshnessK3`, `admitSnapshotVerificationK3` | Workers verify strictly against their attached frozen `JobSnapshot` token (mutable `currentJob` reads are `DENY`). Staleness checks accept **only** `ExternalEpoch`, so rolling `LocalCursor` (`extraNonce`) never invalidates in-flight work. |
| 2 | Queued GPU results lost during shutdown | `scoped_worker_group.fungi` | `validateScopePhaseTransitionK3`, `admitFinalReceiptWriteK3`, `scheduleVerificationLaneK3`, `admitComputeDispatchInScopeK3` | Strictly monotonic scope exit: `RUNNING (0) -> STOPPING_PRODUCERS (1) -> AWAITING_WORKERS (2) -> DRAINING_VERIFICATION (3) -> FINALIZED (4)`. Final receipt writes are denied until producers, workers, and pending/unverified results are all zero. Verification lanes bypass compute-cooling sleeps and deadline exits. |
| 3 | External confirmation unrecorded / false confirmation | `k3_external_effect.fungi` | `classifyExternalEffectOutcomeK3`, `reconcileExternalEffectK3`, `admitConfirmedLedgerWriteK3`, `validateFinalEffectStatusK3` | Irreversible external calls return a K3 witness (`1 | 0 | -1`), never a bare boolean. Transport and post-call errors downgrade to `UNKNOWN (0)` and route through reconciliation; reconciled `CONFIRMED (1)` enters the exact same canonical persistence path (`persistencePathId == 1`). Final `"confirmed"` status requires both a `CONFIRMED` witness and confirmed-only ledger persistence. |
| 4 | Incorrect combined hash rate | `tagged_metric_clocks.fungi` | `validateRateUnitBindingK3`, `computeTaggedRatePerSec`, `computeCombinedWallRate`, `computeWorkerActiveDutyPct` | Work-scope tags (`SCOPE_COMBINED = 1`, `SCOPE_CPU_ONLY = 2`, `SCOPE_GPU_ONLY = 3`) and clock tags (`TAG_WALL_CLOCK_MS = 1`, `TAG_CPU_ACTIVE_MS = 2`, `TAG_GPU_ACTIVE_MS = 3`) reject mixed-denominator divisions (e.g., combined attempts / CPU-only active ms). Combined rate uses one monotonic wall clock; duty rejects `activeMs > wallMs`. |
| 5 | Permanent CPU sensor failure leaves GPU running | `hardware_supervisor.fungi` | `evaluateSupervisorTreeK3`, `nextSupervisorLatchState`, `admitWorkerTokenK3` | CPU, GPU, and I/O workers inherit one shared `HardwareSupervisor` token. Any K3 `FAULT (-1)` or consecutive `UNKNOWN` escalation latches permanently (`1`) and broadcasts `DENY (-1)` to all sibling workers uniformly. |
| 6 | Incomplete submission & diagnostic records | `receipt_ledger.fungi` | `routeReceiptStorageBucketK3`, `validateReceiptCompletenessK3`, `validatePauseHistogramConservationK3` | Enforces mode-separated storage buckets (`MODE_DRY_RUN -> BUCKET_DRY_RUN`, `MODE_LIVE_SUBMIT -> BUCKET_LIVE_SESSIONS`), redacted target-hash binding, monotonic epochs, exact submission conservation (`confirmed + rejected + unknown == attempted`), and unbounded pause-reason histograms (`evictedEvents == 0`, `sumBucketCounts == totalPauseEvents`). |
| 7 | Missing automated test evidence | `test_attestation_gate.fungi` | `verifyAttestationK3`, `evaluatePrivilegedExecutionGateK3` | Dry-run/dev mode (`allowSubmit == 0`) stays runnable; privileged/live mode (`allowSubmit == 1`) fails closed to `DENY (-1)` unless a fresh, passing (`testsPassedCount > 0 && testsFailedCount == 0`), source-and-kernel SHA-256 hash-matched attestation is present. |

## 4. Integration with `gpu-governance`

`packages/fungi/core/runtime-invariants/` composes directly with `packages/fungi/core/gpu-governance/gpu_governance.fungi`:
1. `gpu_governance.wasm` produces the K3 GPU telemetry verdict (`evaluateGpuTelemetryK3`) and the operational 10 µJ/unit energy-budget verdict (`auditOperationalEnergyBudgetK3`). Full ISO/IEC 21031 SCI is not claimed here.
2. `hardware_supervisor.wasm` aggregates `cpuSensorK3`, `gpuTelemetryK3`, and `ioHealthK3` into a single monotonic fault-cancellation tree so neither CPU sensor loss nor GPU thermal/throttle faults can leave any sibling worker running.
3. `test_attestation_gate.wasm::evaluatePrivilegedExecutionGateK3` combines:
   - `attestationVerdictK3` (Invariant 7)
   - `supervisorVerdictK3` (Invariant 5)
   - `gpuGovernanceVerdictK3` (`gpu-governance`)
   - `receiptBucketVerdictK3` (Invariant 6)
   under Strong Kleene fail-closed conjunction (`DENY` dominates, any non-`ALLOW` fails closed to `UNKNOWN`, only `(1, 1, 1, 1)` admits privileged execution).
