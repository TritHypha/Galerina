# Memory completion evidence register

This register tracks the local work against Prompt 09 and the three memory
TODOs. It records evidence and gaps. It grants no deployment, Step Y or Step Z
authority. Historical TODO and roadmap decisions remain with the owner.

| Requirement | Evidence | Remaining condition |
| --- | --- | --- |
| Phase 0, RD-3579 | `rd-3579-k3-acl-review-2026-12-21.md`, owner ACL tests and `k3-acl` distinguish complete absent grants from missing evidence. | The historical review describes the earlier source state. Synthetic execution does not authenticate a real ACL. |
| Phase 1, RD-1673 and RD-1413–1414 | `owner.mjs`, `owner-budget.fungi`, `owner-policy.fungi`, `tests/owner/budget.test.mjs`, `live-ledger.test.mjs`, and `custody-extent.test.mjs` exercise local page charges and withholding. | Independent physical isolation, copy custody and cross-process authority remain unproved. A positive logical result cannot establish wipe or OS backing. |
| Phase 2, Windows and Linux | `restricted-windows-2-5.log` records 1,365 tests, 1,285 passed, 14 failed, 65 skipped and 1 TODO. `memory-conformance-observations-2026-12-23.md` records native-platform observations. | Preserve the failures and skips. Windows mode qualification, signing material, historical pins, crash checks requiring the excluded Python runtime and the original Linux assertion remain open. No signature or historical pin was replaced. |
| Phase 2, journal and epoch | `memory-recovery-research-todo-2026-12-23.md` records the rollback limitation. | Coordinated rollback and independent epoch protection are explicitly deferred. Implementation must not resume without owner direction. |
| Phase 2, migration and parity | Local owner identity and generation tests, cross-repository K3 and retention tests, and the VOK range probe cover bounded cases. | Legacy paths and external owners do not share a demonstrated production identity. VOK lacks a matching full lifecycle API. No full migration or parity claim. |
| Phase 3, strict exits | `galerina.mjs`, `packages/fungi/core/strict-exits/`, focused exit tests and strict memory checks exercise source and supported lowering. | Structured lowering outside the authorized compiler scope remains withheld. Golden 011 cannot be certified by the current strict lowering path. Historical golden evidence is preserved. |
| Phase 4, SLIDE 2a/2b and #06 | The two V2-C/D compatibility files pass 12/12. `slide-compatibility-and-int64.log` and `slide-int64-full-route-current.log` record bounded route checks. | Signed Int64 minimum remainder differs between Galerina and SLIDE. `galerina-checked-int64.test.mjs` retains this hold. The authorized three Fungi runtime files do not cover SLIDE's JS executor. |
| Phase 4, SLIDE 3–6 | `cross-repository-k3.test.mjs` exercises SLIDE logical lifecycle under a local owner reservation. | No shared physical lease, erase or release authority. Full M01–M20 adoption and independent per-profile receipts remain open. |
| Phase 4, Lyth 2a–6 | `cross-repository-retention.test.mjs` compares logical capacity with actual Lyth worker cancellation. Lyth scalar-route and capability KATs passed twice, including mutation, expiry and quarantine. | W06/W08 lab evidence does not bind a common physical owner. P4 remains REFUSED and unverified P7 profiles remain UNKNOWN. No Lyth grant is issued. |
| Phase 5, K3 and widths | Versioned derived cases, independent JS tables, Fungi, SLIDE, Lyth and Linux VOK-based compositions were compared. Signed-width Rust oracle covers 8,640 cases. | VOK derived operators are verifier compositions. Windows cannot compile the Unix custodian. Int64 and compiler ingress require separate profile evidence. |
| Phase 5, hardware and release | Platform observation and bounded synthetic retention and host tests preserve withheld decisions. | RD-3874, RD-3871, RD-3875, target-specific custody, erase, isolation and actual candidate S11 require independent evidence. Synthetic `/auth/verify` cannot authorize a real operation. |
| Phase 5, M03 and M05 | Local owner and copy gates reject missing or inconsistent evidence. | Owner-issued identity across all layers and consumer-side copy custody remain unproved. Physical protection needs platform and owner qualification. |
| Phase 5, M08/M18/M19 and five classes | Local retention tests, a 300-second observation and paced 4,096-issuance mixed run exercise logical limits and refusal. | Long-term physical retention, durable cross-process ownership and full behavioral adoption remain open. Collection is not proof of erasure. |
| Phase 5, #13 and host qualification | `cross-repository-k3.test.mjs`, `cross-repository-retention.test.mjs`, `host-review.test.mjs` and `supervisor-host.test.mjs` exercise reference twins and synthetic host composition. | Real device telemetry and dispatch, independent production host qualification and complete per-profile parity remain unverified. |
| Phase 5, #05/#11/#15 | The historical TODO records the local status sync and KB identifier changes. | December owner-decision consolidation and committed-state reconciliation require owner action. Preserve historic rows. |
| Phase 5, mutation testing | `scripts/lib/fungi-mutation-engine.mjs`, `fungi-mutation-review.mjs`, `fungi-app-mutations.mjs` and runner tests provide bounded behavioral reviews. | Full compiler/runtime/application catalogue coverage is not established by the 30-fault diagnostic catalogue. Keep unresolved and equivalent results separate. |
| Later tracks | Roadmap describes GIR v2, checked C frontend, GPU and Rattle work. | Design only pending owner direction. No deployment or retirement transition. |

See [current observations](memory-conformance-observations-2026-12-23.md)
for test counts and limitations. The [local lifecycle map](memory-completion-post-mr30-2026-12-21.md)
defines the local M01–M20 names. The source names alone do not prove identical
semantics across repositories.

The direct local predicate witness suite passed 20/20 twice in
`packages/fungi/core/memory-lifecycle/tests/lifecycle-case-witnesses.test.mjs`.
It checks acceptance, uncertainty and applicable denial for each predicate.
The composed owner checks and cross-repository tests provide separate evidence.
