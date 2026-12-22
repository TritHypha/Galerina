# Core Galerina Passive Runtime Invariants Specification

**Modules:** `packages/fungi/core/runtime-invariants/*.fungi`  
**Test Suite:** `packages/fungi/core/runtime-invariants/tests/runtime-invariants.test.mjs`  
**Status:** Core pure-`.fungi` zero-trust runtime modules (zero TypeScript-freeze violations)

## 1. Unifying Principle

Galerina defines the decision rules for job epochs, worker scopes, external effects, clocks, cancellation, receipts and test evidence. A host must bind those rules to the current operation, preserve the state and enforce each refusal. A compiled rule alone cannot prove that a running host performed those steps.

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

## 3. Seven Passive Invariants & Evidence Requirements

| # | Failure Class | Pure `.fungi` Module | Exported Flows | Required behaviour |
|---|---|---|---|---|
| 1 | Completed work discarded during job changes | `job_snapshot_epoch.fungi` | `validateJobSnapshotTokenK3`, `checkExternalEpochFreshnessK3`, `admitSnapshotVerificationK3` | Workers verify strictly against their attached frozen `JobSnapshot` token (mutable `currentJob` reads are `DENY`). Staleness checks accept **only** `ExternalEpoch`, so rolling `LocalCursor` (`extraNonce`) never invalidates in-flight work. |
| 2 | Queued GPU results lost during shutdown | `scoped_worker_group.fungi` | `validateScopePhaseTransitionK3`, `admitFinalReceiptWriteK3`, `scheduleVerificationLaneK3`, `admitComputeDispatchInScopeK3` | Strictly monotonic scope exit: `RUNNING (0) -> STOPPING_PRODUCERS (1) -> AWAITING_WORKERS (2) -> DRAINING_VERIFICATION (3) -> FINALIZED (4)`. Final receipt writes are denied until producers, workers, and pending/unverified results are all zero. Verification lanes bypass compute-cooling sleeps and deadline exits. |
| 3 | External confirmation unrecorded / false confirmation | `k3_external_effect.fungi` | `classifyExternalEffectOutcomeK3`, `reconcileExternalEffectK3`, `admitConfirmedLedgerWriteK3`, `validateFinalEffectStatusK3` | Irreversible external calls return a K3 witness (`1 | 0 | -1`), never a bare boolean. Transport and post-call errors downgrade to `UNKNOWN (0)` and route through reconciliation; reconciled `CONFIRMED (1)` enters the exact same canonical persistence path (`persistencePathId == 1`). Final `"confirmed"` status requires both a `CONFIRMED` witness and confirmed-only ledger persistence. |
| 4 | Incorrect combined hash rate | `tagged_metric_clocks.fungi` | `validateRateUnitBindingK3`, `computeTaggedRatePerSec`, `computeCombinedWallRate`, `computeWorkerActiveDutyPct` | Work-scope tags (`SCOPE_COMBINED = 1`, `SCOPE_CPU_ONLY = 2`, `SCOPE_GPU_ONLY = 3`) and clock tags (`TAG_WALL_CLOCK_MS = 1`, `TAG_CPU_ACTIVE_MS = 2`, `TAG_GPU_ACTIVE_MS = 3`) reject mixed-denominator divisions (e.g., combined attempts / CPU-only active ms). Combined rate uses one monotonic wall clock; duty rejects `activeMs > wallMs`. |
| 5 | Permanent CPU sensor failure leaves GPU running | `hardware_supervisor.fungi` | `evaluateSupervisorTreeK3`, `nextSupervisorLatchState`, `admitWorkerTokenK3`, `supervisorWorkerExit` | CPU, GPU, and I/O workers inherit one shared `HardwareSupervisor` token. A confirmed fault or verified UNKNOWN threshold breach takes precedence over another malformed reading. The host must retain the latch and withhold every affected sibling token. |
| 6 | Incomplete submission & diagnostic records | `receipt_ledger.fungi` | `routeReceiptStorageBucketK3`, `validateReceiptCompletenessK3`, `validatePauseHistogramConservationK3` | Enforces mode-separated storage buckets (`MODE_DRY_RUN -> BUCKET_DRY_RUN`, `MODE_LIVE_SUBMIT -> BUCKET_LIVE_SESSIONS`), redacted target-hash binding, monotonic epochs, exact submission conservation (`confirmed + rejected + unknown == attempted`), and unbounded pause-reason histograms (`evictedEvents == 0`, `sumBucketCounts == totalPauseEvents`). |
| 7 | Missing automated test evidence | `test_attestation_gate.fungi` | `verifyAttestationK3`, `evaluatePrivilegedExecutionGateK3` | Dry-run/dev mode (`allowSubmit == 0`) stays runnable; privileged/live mode (`allowSubmit == 1`) fails closed to `DENY (-1)` unless a fresh, passing (`testsPassedCount > 0 && testsFailedCount == 0`), source-and-kernel SHA-256 hash-matched attestation is present. |

## 4. Integration with `gpu-governance`

`packages/fungi/core/runtime-invariants/` composes directly with `packages/fungi/core/gpu-governance/gpu_governance.fungi`:
1. `gpu_governance.wasm` produces the K3 GPU telemetry verdict (`evaluateGpuTelemetryK3`) and the operational 10 µJ/unit energy-budget verdict (`auditOperationalEnergyBudgetK3`). Full ISO/IEC 21031 SCI is not claimed here.
2. `hardware_supervisor.wasm` aggregates `cpuSensorK3`, `gpuTelemetryK3`, and `ioHealthK3` into a shared decision. The host must apply it to every sibling and retain the fault through later healthy readings.
3. `test_attestation_gate.wasm::evaluatePrivilegedExecutionGateK3` combines:
   - `attestationVerdictK3` (Invariant 7)
   - `supervisorVerdictK3` (Invariant 5)
   - `gpuGovernanceVerdictK3` (`gpu-governance`)
   - `receiptBucketVerdictK3` (Invariant 6)
   under Strong Kleene fail-closed conjunction (`DENY` dominates, any non-`ALLOW` fails closed to `UNKNOWN`, only `(1, 1, 1, 1)` admits privileged execution).

## 5. Cancellation at the worker boundary

The host supplies internal Int values to [the supervisor](hardware_supervisor.fungi). Decode any wire evidence first. An isolated malformed sensor reading produces UNKNOWN. A recorded fault, a previous latch or a reached threshold in the valid 1–100 range produces DENY even when another field is malformed. A malformed previous latch cannot reopen work. The host must keep the consecutive UNKNOWN count and the latch outside the worker's control.

1. Evaluate the current observation with `evaluateSupervisorTreeK3`. Keep its evidence, including 0 for UNKNOWN.
2. Store `nextSupervisorLatchState` before issuing or checking another token. Never clear a latch within the same worker group.
3. Use `admitWorkerTokenK3` for the evidence and `supervisorWorkerExit` for the terminal decision. A worker token, current operation evidence and independent authority must all be +1. All other combinations exit −1.
4. Check again when a result arrives, using the current latch, epoch, scope and authority. Wait for the worker's terminal status and verify the result independently before accepting it. Refuse duplicate or missing replies and abnormal exits.

The [host test](tests/supervisor-host.test.mjs) runs a bounded arithmetic worker on public inputs. It compiles the Galerina decisions for device telemetry, pacing, job epochs, worker scope and supervision. It changes evidence while the reply is pending. One clean case and eleven refusals exercise the result boundary. The independent authority input is synthetic. This test does not qualify a physical device, prove physical interruption or install a production dispatcher.

```powershell
node --test packages/fungi/core/runtime-invariants/tests/supervisor-host.test.mjs
```
