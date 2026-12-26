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

The [new research and bounded attempts](memory-rd-research-and-attempts-2026-12-23.md)
also cover RD-0664, the G4 execution record. The earlier Slice 664 reference
was a different record.

The direct local predicate witness suite passed 20/20 twice in
`packages/fungi/core/memory-lifecycle/tests/lifecycle-case-witnesses.test.mjs`.
It checks acceptance, uncertainty and applicable denial for each predicate.
The composed owner checks and cross-repository tests provide separate evidence.

## 2026-12-26 overnight evidence and R&D follow-up

Bounded evidence committed on `main` through `8fa83d6ef`. These rows do not grant deployment, Step Y or Step Z authority.

| Requirement | Evidence | Remaining condition |
| --- | --- | --- |
| Phase 0, RD-3579 caller wiring | `cc0042acb`: `k3-acl` zero-import WASM gate wired into real memory callers (`packages/fungi/memory/src/k3-acl-caller-gate.fungi`, `packages/fungi/memory/tests/k3-acl-caller.test.mjs`). | Synthetic inputs only. A real ACL is not authenticated. |
| Phase 2, journal and refusal | `f210847ad`: explicit journal create, write, sync, verify and close outcomes; durable refusal marker blocks reuse across restart. | Slice 1 (`1b8bb9b7d`) adds RD-3976 WAL crash recovery and the RD-3979 SHA-256 hash-chained owner journal: `owner_journal.wasm` `2,355` B, `0` imports, `307` pass ×2, `20/20` mutants killed. |
| Phase 2, epoch | Independent epoch protection remains deferred. | No change without owner direction. Slice 2 (`c4d7de3c1`) adds the RD-3978 monotonic fencing token, which supplements, and does not replace, that decision. |
| Items 3–4, allocation ownership | `7d3302763`: unified atomic page-rounded allocation ownership bound to `(epoch, allocationId, generation)`. | Slice 2 (`c4d7de3c1`) adds the RD-3978 monotonic fencing token and RD-3980 idempotency keys with double-refund denial: `unified-allocation-ownership.fungi` `22` flows, `unified_allocation_ownership.wasm` `2,888` B, `0` imports, `53/53` owner tests ×2, `38/38` mutants killed. Physical backing remains unqualified. |
| Items 2a, termination and branch exits | `c4f3d2f5e`: termination and branch-exit proofs in `core-compiler`, 27/27 zero-import WASM checks. | Scope is the checked compiler paths; whole-language lowering coverage remains withheld. |
| Items 2b and 5–6, parity | `725ee36d3`: zero-import cross-repo parity and #06 SLIDE Int64 V2-C/V2-F with M01–M20 harness. `e3f02d23d`: Phase 3 Windows OS and SLIDE/lyth-weaver K3 parity. | Signed Int64 minimum remainder hold, full M01–M20 adoption and independent per-profile receipts remain open. |
| Phase 3, custody | `17a1a1159`: zero-import WASM custody and qualification gates. | Physical copy custody and platform isolation remain unqualified. |
| Phase 5, host qualification | `61446daae`: host-integration harnesses; live RTX 2060 observation 45 °C, 2155/6144 MiB, 35 W. | One host observation is not independent production host qualification. |
| Phase 5, mutation testing | `1cc60203b`: zero-import WASM mutation-testing module. | Full catalogue coverage is not established. Slice 5 (`6a826f448`) adds RD-3981 deterministic property-based testing with shrinking and cross-slice K3 verification: `packages/fungi/core/mutation-testing/src/property-testing.fungi` `9` flows, `property_testing.wasm` `1,334` B, `0` imports, `20/20` sequential tests ×2, `30/30` mutation kills. |
| Passive dispatch | `fcaeb42f8`: passive-dispatch gaps closed and cancellable crypto callback contract. | Real CPU evidence provider and key, and remaining production routes, stay as recorded in the TODO. |
| `.fungi` v2 / GIR v2 | `afe9f07a4`, `bc0aeb13f`, `a4aa5345b`, `0f192dd35`, `3e3e6cc2c`, `615902b03`, `1b43477b3`; core-compiler Slices 1–8 through `3c02f72be`. | Slice 6 (`7b5ae719a`) adds bounded AutoPrize numeric-schedule rejection rules in `packages/fungi/core/core-compiler/`. |
| Stage 0 Decision 3 schemas | `6e8c7031b`: `@galerina/fungi-schemas` covers 27/27 tracked `.d.ts` files. | 0 `.d.ts` files deleted; deletion awaits owner sign-off. |
| 2026-12-26 R&D (ZTF-Knowledge-Bases `95754d4a8`) | Direct-value leads: RD-3976, RD-3977, RD-3978, RD-3979, RD-3980, RD-3981, RD-3986 with RD-1414 and RD-1506, AutoPrize numerical checks, FrontierOR OptArgus. | RD-3976, RD-3979, RD-3978, RD-3980, RD-3986, RD-3977 and RD-3981 are reproduced by Slices 1–5 (`1b8bb9b7d`, `c4d7de3c1`, `b50ed5540`, `292e2bd41`, `6a826f448`) as bounded engineering evidence. AutoPrize numerical checks and FrontierOR OptArgus are reproduced by Slice 6 (`7b5ae719a`) and Slice 7 (`8fa83d6ef`) as bounded engineering evidence. Combined six-part R&D receipt is `0` (UNKNOWN — WITHHOLD). |
| Slice 3, RD-3986 runtime secret zeroization | `b50ed5540`: `secret-zeroization.fungi` `16` flows, `secret_zeroization.wasm` `1,915` B, `0` imports, `28/28` Slices 1–3 tests ×2, `16/16` mutants killed. | Bounded logical wipe evidence. Copies the runtime cannot prove erased, and physical erasure, remain unqualified. |
| Slice 4, RD-3977 2PC in-doubt refusal | `292e2bd41`: `two-phase-commit.fungi` `24` flows, `two_phase_commit.wasm` `3,024` B, `0` imports, `39/39` Slices 1–4 tests ×2, `26/26` mutants killed. | Coordinated rollback remains deferred pending owner direction. |
| Slice 6, AutoPrize pre-benchmark rejection rules | `7b5ae719a`: `packages/fungi/core/core-compiler/src/compiler_autoprize_policy.fungi` `40` flows, `compiler_autoprize_policy.wasm` `3,957` B, `0` imports, `54/54` sequential `core-compiler` tests ×2, `37/37` mutation kills; related R&D: RD-1119, RD-1122, RD-1126, RD-3998. | Bounded pre-benchmark admission only. AutoPrize kernel-speed priorities 1–3 stay in the AutoPrize lane. |
| Slice 7, FrontierOR OptArgus modelling and benchmark gates | `8fa83d6ef`: `packages/fungi/core/core-compiler/src/compiler_optargus_policy.fungi` `22` flows, `compiler_optargus_policy.wasm` `2,564` B, `0` imports, `68/68` sequential `core-compiler` tests ×2, `40/40` mutation kills; source checklists arXiv 2605.11738 and arXiv 1705.06058. | Bounded integer models and held-out benchmark evidence supplied by a trusted caller. The papers remain checklists, not ingested RDs. |
