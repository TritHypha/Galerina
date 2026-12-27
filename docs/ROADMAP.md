# Galerina beta v1 to SLIDE roadmap

## Memory completion plan
**Current work status, 23 December 2026.** The owner restarted the authorized
memory work. Deployment and Step Z remain on hold. The latest bounded evidence
is recorded in Galerina's docs/architecture/memory-conformance-observations-2026-12-23.md.
Cross-repository K3 and selected scalar checks pass. Full lifecycle adoption,
physical copy custody and independent authority remain unqualified.
Coordinated rollback and independent epoch protection remain deferred.

### 2026-12-26 overnight milestones and R&D follow-up

The overnight milestones are committed on `main` through `6e8c7031b`. They advance the order of work below as bounded evidence only: RD-3579 caller wiring (`cc0042acb`), termination and branch exits (`c4f3d2f5e`), journal failure paths (`f210847ad`), unified page-rounded allocation ownership (`7d3302763`), cross-repo parity (`725ee36d3`), Phase 3 custody and Windows/K3 parity (`17a1a1159`, `e3f02d23d`), and host-integration qualification (`61446daae`). The [TODO status section](TODO.md#2026-12-26-overnight-milestones-rd-follow-ups-and-owner-gates) lists every milestone and commit. Full lifecycle adoption, physical copy custody and independent authority remain unqualified. Deployment, Step Y and Step Z remain on hold.

Slices 1–5 of the 2026-12-26 R&D follow-ups are committed on `main` through `6a826f448`: Slice 1 (`1b8bb9b7d`) RD-3976 WAL crash recovery and RD-3979 SHA-256 hash-chained owner journal, `owner_journal.wasm` `2,355` B, `0` imports, `307` pass ×2, `20/20` mutants killed; Slice 2 (`c4d7de3c1`) RD-3978 monotonic fencing tokens and RD-3980 idempotency keys and double-refund denial, `unified-allocation-ownership.fungi` `22` flows, `unified_allocation_ownership.wasm` `2,888` B, `0` imports, `53/53` owner tests ×2, `38/38` mutants killed; Slice 3 (`b50ed5540`) RD-3986 runtime secret zeroization, `secret-zeroization.fungi` `16` flows, `secret_zeroization.wasm` `1,915` B, `0` imports, `28/28` Slices 1–3 tests ×2, `16/16` mutants killed; Slice 4 (`292e2bd41`) RD-3977 2PC in-doubt refusal gates, `two-phase-commit.fungi` `24` flows, `two_phase_commit.wasm` `3,024` B, `0` imports, `39/39` Slices 1–4 tests ×2, `26/26` mutants killed; Slice 5 (`6a826f448`) RD-3981 deterministic property-based testing with shrinking and cross-slice K3 verification, `packages/fungi/core/mutation-testing/src/property-testing.fungi` `9` flows, `property_testing.wasm` `1,334` B, `0` imports, `20/20` sequential tests ×2, `30/30` mutation kills. This is bounded engineering evidence only.

Slices 6–7 of the 2026-12-26 R&D follow-ups are committed on `main` through `8fa83d6ef`: Slice 6 (`7b5ae719a`) AutoPrize pre-benchmark numerical-error, formal-verification, compiler-engineering and memory-alignment rejection rules, `packages/fungi/core/core-compiler/src/compiler_autoprize_policy.fungi` `40` flows, `compiler_autoprize_policy.wasm` `3,957` B, `0` imports, `54/54` sequential `core-compiler` tests ×2, `37/37` mutation kills; related R&D: RD-1119, RD-1122, RD-1126, RD-3998; Slice 7 (`8fa83d6ef`) FrontierOR OptArgus modelling-error detection and benchmark anti-overfitting gates, `packages/fungi/core/core-compiler/src/compiler_optargus_policy.fungi` `22` flows, `compiler_optargus_policy.wasm` `2,564` B, `0` imports, `68/68` sequential `core-compiler` tests ×2, `40/40` mutation kills; source checklists arXiv 2605.11738 and arXiv 1705.06058. This is bounded engineering evidence only.

Slices 8–9 are committed on `main` through `f74140012`: Slice 8 (`baa1474e1`) AutoPrize and OptArgus admission wired into `packages/fungi/core/core-compiler/host/pipeline.mjs` (`runCompilerAdmission`, `runCompilerBenchmark`, `releaseCompilerClaim`), bound to the same source and artifact hashes. `packages/fungi/core/core-compiler/src/compiler_admission_policy.fungi` `6` flows, `compiler_admission_policy.wasm` `411` B, `0` imports, `77/77` sequential `core-compiler` tests ×2, `37/37` Slice 8 mutation kills. Slice 9 (`f74140012`) RD-3579 final authority gate enforced by `packages/fungi/memory/host/governed-memory.mjs` (`canAccessWithAclK3`, `accessWithAcl`) and `packages/fungi/memory/host/phase3-custody-gates.mjs` (`evaluateProtectedInputWithAclRD3579`), with fresh policy verification on every call. `packages/fungi/memory/src/k3-acl-final-authority.fungi` `4` flows, `k3_acl_final_authority.wasm` `467` B, `0` imports, `113/113` sequential related tests ×2, `53/53` mutation kills (26 policy, 27 host). This is bounded engineering evidence only.

Slice 10 (`6ee2b4221`) extends `packages/fungi/core/core-compiler/src/compiler_termination_branch_policy.fungi` and `packages/fungi/core/core-compiler/host/termination-branch-proof.mjs` to verify straight-line work, short circuits, calls, loops, direct and mutual recursion, waits, retries, state changes, cleanup and recovery. Each admitted path records a bound, a responsible caller and one declared terminal outcome. `proveSourceLogicPaths` derives records for straight-line work, short circuits, calls, loops and recursion, including Golden 008; waits, retries, state changes, cleanup and recovery are supplied as explicit path descriptors. `executeLogicPath` enforces the bounds at runtime. `48` `.fungi` flows, `compiler_termination_branch_policy.wasm` `4,255` B, `0` imports, `90/90` sequential `core-compiler` tests ×2, `55/55` Slice 10 mutation kills (33 policy, 22 host). Bounded to these descriptors and the supported source constructs. Whole-language extraction and preservation of every logic path after lowering remain open. The runtime cannot interrupt a synchronous callback that does not return control. State-change proofs require an acyclic graph. This is bounded engineering evidence only.

Slice 11 (`e87337f2e`) adds `packages/fungi/core/core-compiler/host/branch-exit-lowering.mjs`, which verifies branch exits in `.fungi` source and in GIR, WAT and WASM. It checks Boolean `if`, terminal `match` wildcards and the three Verdict `check` arms, rejects missing exits, forbidden conditional chains, permissive defaults and unguarded joins, and binds the lowered artifacts to the source. Golden 001, 003 and 004 pass end to end. `packages/fungi/core/core-compiler/src/compiler_termination_branch_policy.fungi` `62` flows, `compiler_termination_branch_policy.wasm` `5,185` B, `0` imports, `100/100` sequential `core-compiler` tests ×2, `53/53` Slice 11 mutation kills (31 policy, 22 host). Bounded to pure flows over Int, Bool, Verdict and Result<Int,String> with immutable bindings and acyclic calls; unsupported constructs return UNKNOWN. Compiler GIR carries flow metadata, so the verifier attaches a branch-control IR to it. Whole-language coverage remains open. Saved golden-runner evidence was not refreshed. This is bounded engineering evidence only.

Slice 12 (`d8f56343d`) records the five original SLIDE V2-C/D compatibility failures, reproduced with the runtime sources from Galerina `45bc2426a`. (1) V2-C "is admitted as the complete typed graph and executes without the Galerina producer": with the independent fixture and index 2, slot 3 returned 3; at `packages-ts/galerina-core-compiler/src/self-hosted/slide-v2c-runtime.fungi:227`, `executeSLIDEV2CWithAllBudgets` compared it with `-2147483649` and raised `IntegerOverflow`, instead of succeeding with value 8 in 15 steps. (2) V2-C "reads initialized Int32 minimum without reserving an integer sentinel": slot 0 stored `-2147483648`; `packages-ts/galerina-core-compiler/src/self-hosted/slide-v2c-runtime.fungi:77`, `slideV2CRuntimeRead`, returned bare Int `-2147483648`, instead of `Some(-2147483648)`. (3) V2-C "reads V2-A slots as an Option across the full Int32 range": same input; `packages-ts/galerina-core-compiler/src/self-hosted/slide-v2a-runtime.fungi:79`, `slideV2AStoreRead`, returned bare Int `-2147483648`, instead of `Some(-2147483648)`. (4) V2-D "preserves Int32 values and refuses absent or malformed V2-A/C/D slots": the first failure was the same V2-A read at `packages-ts/galerina-core-compiler/src/self-hosted/slide-v2a-runtime.fungi:79`, bare Int `-2147483648` instead of `Some(-2147483648)`; the V2-D reader at `packages-ts/galerina-core-compiler/src/self-hosted/slide-v2d-runtime.fungi:82` used the same bare-Int encoding. (5) V2-D "matches Galerina for success, failure, and every caller budget boundary": with index -1 and default budgets, slot 3 returned 3; at `packages-ts/galerina-core-compiler/src/self-hosted/slide-v2d-runtime.fungi:264`, `executeSLIDEV2DWithAllBudgets` compared it with `-2147483649` and raised `IntegerOverflow`, instead of returning the bounds failure with failure ID 4. `9e7482b58` replaced the sentinel encoding with `Option<Int>` readers. `77e2be487` removed raw execution from the public compiler; Slice 12 preserves that zero-trust passive-public boundary. Slice 12 (`d8f56343d`) adds `packages/fungi/core/core-compiler/host/slide-compat.mjs`, a pinned, fail-closed verifier gated by `packages/fungi/core/core-compiler/src/compiler_slide_compat_policy.fungi` (8 flows, 0 errors, 0 governance warnings). `compiler_slide_compat_policy.wasm` is 560 B, 0 imports, SHA-256 `51538784e951f8eba202abc5139f6ae4077c54804649ffaeadb98feecb9f47f5`, byte-identical across two builds. The verifier passed 56/56 compatibility checks. Sequential `core-compiler` tests plus the passive-public compiler test passed 118/118 twice, with 41/41 targeted mutants killed (27 policy, 14 host). The independent #06 cross-repo parity tests passed 7/7. SLIDE's own unchanged test harness still calls the removed public `compiler.executeFlow`, so running that harness directly fails 7 of its 12 tests. Updating SLIDE's own test harness awaits Phillip's explicit permission since SLIDE is read-only. The signed Int64 minimum remainder hold for #06 remains open. This is bounded engineering evidence only.

Slice 13 (`6fd76e179a59a3102708e4c65fb67c87ad897f06`) closes the owner host failure paths in `packages/fungi/memory/host/owner.mjs` with a durable write-ahead intent governed by the 9-flow `packages/fungi/memory/src/owner-host-failure-gate.fungi` policy. `packages/fungi/memory/wasm/owner_host_failure_gate.wasm` is 993 B, 0 imports, SHA-256 `e07093efd8c089a4b34ca97d33a886b02939befe314f51d0c646575cc35a3fd7`, byte-identical across two builds. Two sequential runs of the targeted tests each passed 117/117. The full owner suite recorded 347 passed, 0 failed and 1 skipped, excluding the known `golden-control-execution.test.mjs` failure. Mutation tests killed 50/50 targeted mutants (28 host and 22 policy). This is bounded engineering evidence only.

Slice 14 (`c3ab3019e08171d5159082257089f06643fdf940`) owns allocations from reservation to release through the durable ledger in `packages/fungi/memory/host/allocation-lifecycle.mjs`, integrated with `packages/fungi/memory/host/owner.mjs`, `packages/fungi/memory/host/governed-memory.mjs` and `packages/fungi/memory/host/unified-allocation-ownership.mjs`. Worker binding intent is recorded durably before the worker is called. `packages/fungi/memory/src/allocation-lifecycle-gate.fungi` has 12 flows and passes strict type and governance checks. `packages/fungi/memory/wasm/allocation_lifecycle_gate.wasm` is 1,946 B, 0 imports, SHA-256 `89a3071f27402bc4860928e71b7787506404d36e9b684d3e631ecf6a7dfdc37d`, byte-identical across two builds. Targeted sequential tests passed 187/187 ×2. The full owner suite (41 files) recorded 374 passed, 0 failed and 1 skipped out of 375, excluding the known `golden-control-execution.test.mjs` failure. Targeted mutation tests killed 58/58 mutants (34 host, 24 policy). Bounded synthetic evidence only; does not establish production host qualification or physical copy custody.

Slice 15 (`f025b473532f70fdeba94e3df3b4de8ac49d7977`): Slice 15 reconciles M01–M20 in both the standalone lifecycle module and the linked owner module against independent reference expectations (4,906 comparisons), plus widths (1,368), trit decoding (516) and copy custody (337), through `packages/fungi/memory/host/behavioural-closure.mjs`. Read-only #13 checks against SLIDE and lyth-weaver recorded 2,149 comparisons with no mismatches; 153 Int64 profile differences are recorded separately, and full external lifecycle parity remains unknown. `packages/fungi/memory/src/behavioural-closure-gate.fungi` has 13 flows and passes strict type and governance checks. `packages/fungi/memory/wasm/behavioural_closure_gate.wasm` is 1,302 B, 0 imports, SHA-256 `4a7a710891ca71bc0d02dac99aa64f88b3c5ee4bb7e94da1c5df98aeeeccfcd0`, byte-identical across two builds. The Rust secret arena now enforces a process-wide page-rounded reservation cap and retains charges until cleanup succeeds. The greeting test uses the moved package and isolates missing-key and registry cases without changing signing material. Historical pins are retained. Windows still refuses files without verified ownership, while the POSIX host assertions run in Ubuntu WSL2. Targeted sequential tests: 68 passed, 0 failed and 1 existing TODO, twice. Full owner suite (43 files): 387 passed, 0 failed and 1 skipped, excluding the known `golden-control-execution.test.mjs` failure. Targeted mutation tests killed 71/71 mutants (20 host, 51 policy). Ubuntu WSL2 Rust tests: 6/6 secret arena integration tests passed, including previously ignored tests; the library recorded 247 passed and 9 ignored, and 7 additional live secret arena library tests passed when run explicitly. Bounded synthetic engineering evidence only. The greeting signature provenance, physical erase and copy custody, long-lived retention, independent journal anchoring and epoch issuance, remaining caller migration, full cross-repository parity and the exact-candidate review remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 16 (`d8805b4b5265540446a760cd0efad7ad9676c91e`) adds passive behavioural mutation testing in `packages/fungi/core/mutation-testing/`, integrated with the root test runner, the test framework and `galerina test`. It is enabled by default for full Galerina test runs and for `galerina test`; core and named package runs enable the project catalogue with `--mutations`. `--no-mutations` disables the new phase. The default project catalogue covers selected compiler, runtime and memory-envelope modules: 13/13 behavioural mutants killed, with 1 separately reported equivalent mutant consistent with the tests. `packages/fungi/core/mutation-testing/wasm/passive_mutation_gate.wasm` is 756 B, 0 imports, SHA-256 `cfc4abd23ee4081077e79d95ab852bb0e28faa37b9dbce8011adbd9d34bd2c77`, byte-identical across two builds, and its source passes strict type and governance checks. Targeted sequential tests passed 40/40 twice. Targeted mutations killed 48/48 behavioural mutants of the new gate (2 declared equivalent mutants reported separately) and 12/12 host-runner mutants. Bounded synthetic engineering evidence only: support is limited to standalone pure scalar `.fungi` modules, and the full repository test suite was not run. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 17 (`27cc5507ac712d0095e2903abbd7dd30f2f0d2e6`) adds RD-3999 solver input isolation and checkpoint recovery in `packages/fungi/core/solver-recovery/`. Archived answers are denied as solver input and are loaded only for diagnosis after the run closes. The supervisor independently verifies bounded checkpoint solutions and admits them only before the deadline; after a live worker interruption it releases the last admitted feasible checkpoint. `packages/fungi/core/solver-recovery/wasm/solver_recovery.wasm` is 695 B, 0 imports, SHA-256 `bbc0fd4404599c4b2b307864abc13b06fe5982416e53415f31e2fd69721e4ee0`, valid WASM and byte-identical across two builds; its 10 flows pass strict type and governance checks. Targeted sequential tests passed 15/15 twice. The passive mutation runner killed 56/56 behavioural mutants, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence for the included selection problem only; the worker is not an operating-system sandbox, provenance labels are supplied by the trusted caller, and no optimality or production claim is made. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 18 (`5794967f4183bde26204653b1a16c93584f2b955`) adds the RD-3998 rounding-witness regression and isolated paired AutoPrize experiments in `packages/fungi/core/autoprize-experiments/`. The witness compares binary32 Winograd multiplication with direct multiplication. Separate layout, alignment, scratch-padding and software look-ahead experiments each run initial and confirmation stages of 16 fresh pairs with alternating order. The package always retains the baseline default. `packages/fungi/core/autoprize-experiments/wasm/autoprize_experiments.wasm` is 2613 B, 0 imports, SHA-256 `cf9c846c64e382d1f7c8f896a0ecff78dcb5bca606e624a10dad7f05bf71a56e`, valid WASM and byte-identical across two builds; its 18 flows pass strict type and governance checks. Targeted sequential tests passed 16/16 twice. The passive mutation runner killed 59/59 behavioural mutants, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the experiments use small JavaScript matrices in one process, alignment is relative to the allocated buffer, and the look-ahead experiment is not a hardware prefetch instruction. Short Windows runs can report zero thread CPU time, which withholds approval. No performance or production claim is made. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 19 (`228b014f22a65e297f3a4b86179dd4ab53006d39`) adds a bounded integer difference-constraint solver and an independent certificate checker in `packages/fungi/core/relational-proof/`. The checker verifies entailment paths, counterexamples and inconsistent assumptions, including integer branch conditions, and always retains runtime guards. `packages/fungi/core/relational-proof/wasm/relational_proof.wasm` is 1572 B, 0 imports, SHA-256 `c52946c138f94d285c23ec3600be14165a39d6ef10fe06473b530f835a112b41`, valid WASM and byte-identical across two builds; its 16 flows pass strict type and governance checks. Targeted sequential tests passed 15/15 twice. The passive mutation runner killed 81/81 behavioural mutants using 119 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: support is limited to 16 variables and bounded difference constraints, and the package is not wired into the compiler pipeline. General relational solving and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 20 (`75130ae1ea65e4ff93a6314b2d4a0bc66e4507bb`) adds symbolic induction certificates for ascending and descending array loops in `packages/fungi/core/loop-induction/`. The checker independently verifies index intervals, offset array accesses, iteration budgets, and evidence that the index and array length are otherwise unchanged, and always retains runtime guards. `packages/fungi/core/loop-induction/wasm/loop_induction.wasm` is 2169 B, 0 imports, SHA-256 `213dcecfc47f7f1d33966588a42a68a4b80107d51aa7b2bcad2fc8efec938681`, valid WASM and byte-identical across two builds; its 21 flows pass strict type and governance checks. Targeted sequential tests passed 17/17 twice. The passive mutation runner killed 73/73 behavioural mutants using 206 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts a caller-supplied loop description with bounded integer intervals and is not wired into the compiler pipeline. Extracting loops and stability evidence from source and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 21 (`e5413e269dbdc503daaacc7279c2cd2f2bdf47ad`) adds congruence-closure certificates across immutable `let` bindings and pure flows in `packages/fungi/core/congruence-closure/`. The checker independently verifies equality proofs, counterexample models, and inconsistent assumptions, and always retains runtime guards. `packages/fungi/core/congruence-closure/wasm/congruence_closure.wasm` is 1680 B, 0 imports, SHA-256 `f8f75c1b9a2116a592507fb3e3ea06cf3327f404805ab68e2e45d407de01e657`, valid WASM and byte-identical across two builds; its 26 flows pass strict type and governance checks. Targeted sequential tests passed 19/19 twice. The passive mutation runner killed 65/65 behavioural mutants using 183 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts a caller-supplied term graph of at most 32 terms and is not wired into the compiler pipeline. Extracting terms and purity evidence from source and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 22 (`4347922af3b3614029466811d3faf67f284c7c86`) adds branch-sensitive interval narrowing certificates for signed 32-bit integers in `packages/fungi/core/branch-narrowing/`. The checker independently verifies narrowing on true and false branches, joins between reachable branch paths, safety obligations, counterexamples, and unreachable paths, and always retains runtime guards. `packages/fungi/core/branch-narrowing/wasm/branch_narrowing.wasm` is 3112 B, 0 imports, SHA-256 `12612d3d7f7031a5e7db5a3cc38d00e347d9c505383eba2ead15c06f85715b20`, valid WASM and byte-identical across two builds; its 26 flows pass strict type and governance checks. Targeted sequential tests passed 18/18 twice. The passive mutation runner killed 86/86 behavioural mutants using 240 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts caller-supplied branch paths of at most 16 variables and is not wired into the compiler pipeline. Extracting branch conditions and immutability evidence from source and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 23 (`bd6efe763e2824821002627e4d403a72144c5379`) adds general linear integer constraint certificates in `packages/fungi/core/linear-proof/`. The checker independently verifies nonnegative linear combinations, multi-step integer tightening, equality goals, counterexamples, and inconsistent assumptions, and always retains runtime guards. `packages/fungi/core/linear-proof/wasm/linear_proof.wasm` is 2203 B, 0 imports, SHA-256 `66565cb5777a0d7147e3617761d594ac4874a6b27a2f00ef37a3eae8c065a00d`, valid WASM and byte-identical across two builds; its 21 flows pass strict type and governance checks. Targeted sequential tests passed 17/17 twice. The passive mutation runner killed 58/58 behavioural mutants using 123 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts caller-supplied problems of at most 8 variables and 16 constraints and is not wired into the compiler pipeline. The untrusted solver is incomplete, and extracting constraints from source and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 24 (`3582561c2a16a9d3c93c5809241a741e69d27944`) adds independent CPU verification of untrusted heuristic search and compute results in `packages/fungi/core/heuristic-gate/`. The checker verifies stable sorting, first-minimum search and every cell of exact integer matrix products, binds each output bundle to a fresh challenge, and always retains runtime guards. `packages/fungi/core/heuristic-gate/wasm/heuristic_gate.wasm` is 1582 B, 0 imports, SHA-256 `80d12226da969579f4696a7a023997c1bff69c88e60b63b6352e3e3c8f65680c`, valid WASM and byte-identical across two builds; its 17 flows pass strict type and governance checks. Targeted sequential tests passed 16/16 twice. The passive mutation runner killed 98/98 behavioural mutants using 64 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts bounded caller-supplied problems and is not wired into the compiler pipeline. Process-isolated workers, real hardware capability detection and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 25 (`0896f55b21ee301f9a8b1de32aa80c15348d0e02`) adds proof-carrying certificates for `ensure`, array bounds and signed 32-bit overflow guards in `packages/fungi/core/guard-proof/`. The checker independently verifies interval certificates and concrete counterexamples for bounded straight-line programs and always retains runtime guards. `packages/fungi/core/guard-proof/wasm/guard_proof.wasm` is 2663 B, 0 imports, SHA-256 `30ed92945f2aa0d5fef4cefe0ee744025f1ca28e2ffab4adbc0ef56ca3aa5a1e`, valid WASM and byte-identical across two builds; its 26 flows pass strict type and governance checks. Targeted sequential tests passed 16/16 twice. The passive mutation runner killed 105/105 behavioural mutants using 254 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts caller-supplied programs of at most 8 inputs and 32 nodes and is not wired into the compiler pipeline. Extracting programs from source, reference-twin and cross-repository verification, and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 26 (`a22487c7e6fc27f3697e6e6c8b5c86bb8678309a`) adds prefix-selected flow checks and minimal witness diagnostics in `packages/fungi/core/witness-diagnostics/`. The checker verifies the selected flows and their transitive dependencies, and reports only the missing interval, taint and capability facts for UNKNOWN obligations together with `require` or `ensure` stubs, while always retaining runtime guards. `packages/fungi/core/witness-diagnostics/wasm/witness_diagnostics.wasm` is 1585 B, 0 imports, SHA-256 `85b48be9941a88a471b3f6b61512a74ec05c90414e81f593d095f20735300c69`, valid WASM and byte-identical across two builds; its 21 flows pass strict type and governance checks. Targeted sequential tests passed 17/17 twice. The passive mutation runner killed 79/79 behavioural mutants using 69 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts bounded caller-supplied problems and has its own local command, but is not wired into the main compiler CLI. Extracting problems from source and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 27 (`80570e70b97f579347e1d0253d624a9f0cfd9ef3`) adds verified GIR scalar replacement in `packages/fungi/core/scalar-replacement/`. The checker independently verifies the promotion of small non-escaping records into scalar locals, alias-aware field reads and writes, record releases and the complete lowering, while retaining heap records that escape or lack promotion evidence and always retaining runtime guards. `packages/fungi/core/scalar-replacement/wasm/scalar_replacement.wasm` is 1736 B, 0 imports, SHA-256 `a19a114d69c76524c643c6486098cffaf81d4d5e596cb17cc052ae7d2803430a`, valid WASM and byte-identical across two builds; its 17 flows pass strict type and governance checks. Targeted sequential tests passed 16/16 twice. The passive mutation runner killed 74/74 behavioural mutants using 58 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts bounded caller-supplied straight-line programs of at most 32 nodes and is not wired into the compiler pipeline. Extracting programs from compiler GIR and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 28 (`22b2528dd89131d2b9910bd5afc7ced04b33687f`) adds verified dense `br_table` lowering for K3 and enum matches in `packages/fungi/core/dense-switch/`. The checker independently verifies dense tables, default exits and terminal K3 results, retains linear comparisons for sparse matches or matches without optimization evidence, and always retains runtime guards; the host emits a standalone WASM module from the verified lowering. `packages/fungi/core/dense-switch/wasm/dense_switch.wasm` is 1505 B, 0 imports, SHA-256 `e0cfdc16ccffaaa7e09b6ecc4dc98b456ccb40377d202baaf90a5b97875b1146`, valid WASM and byte-identical across two builds; its 18 flows pass strict type and governance checks. Targeted sequential tests passed 16/16 twice. The passive mutation runner killed 82/82 behavioural mutants using 90 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts 1 to 8 caller-supplied matches and is not wired into the compiler pipeline. Extracting matches from compiler GIR and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 29 (`1cb26882fec32f7ee0822b21add2ccca6ba2d576`) adds verified reusable flat SoA scratch pools in `packages/fungi/core/soa-scratch/`. The checker independently verifies aligned column layouts, deterministic first-fit placement, private worker storage, lease lifetimes and generations, typed reads and writes, and clearing on release, while requiring fresh cells when reuse evidence is unknown or denied and always retaining runtime guards. `packages/fungi/core/soa-scratch/wasm/soa_scratch.wasm` is 1799 B, 0 imports, SHA-256 `ba0b6590fd03ceb3a74e43b2dea5b17a668d2d045abbb637ca04f78c43e7150c`, valid WASM and byte-identical across two builds; its 22 flows pass strict type and governance checks. Targeted sequential tests passed 16/16 twice. The passive mutation runner killed 120/120 behavioural mutants using 113 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts 1 to 16 caller-supplied leases across at most 4 workers and is not wired into the compiler pipeline. Extracting scratch lifetimes from compiler GIR and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 30 (`66879e326ace19c9724f3d5c7ca567b43b8ffc7c`) adds verified export fingerprints for incremental builds in `packages/fungi/core/export-fingerprint/`. The checker independently verifies per-consumer SHA-256 fingerprints of exported flow signatures, inlineable pure bodies and their relevant dependencies, together with cached artifact digests, compiler identity and policy version, while always retaining runtime guards. `packages/fungi/core/export-fingerprint/wasm/export_fingerprint.wasm` is 1211 B, 0 imports, SHA-256 `fa79dc9768e7455328c671d538bf526dc86f863463bb454bdc55a11f2072da02`, valid WASM and byte-identical across two builds; its 17 flows pass strict type and governance checks. Targeted sequential tests passed 18/18 twice. The passive mutation runner killed 160/160 behavioural mutants using 99 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts caller-supplied metadata for 1 to 16 flows per snapshot and 1 to 16 consumers and is not wired into the compiler pipeline. Extracting export metadata from compiler snapshots and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 31 (`dc1cf1871043a03a2b1f4829f669175604629b3d`) adds verified reference-twin differential conformance testing in `packages/fungi/core/reference-twin/`. The checker independently verifies executions of a reference program and a candidate program under one shared contract, comparing returned values and overflow, ensure, bounds and K3 selection failures, and reports the first verified counterexample, while always retaining runtime guards. `packages/fungi/core/reference-twin/wasm/reference_twin.wasm` is 2780 B, 0 imports, SHA-256 `aa1960b8da6f9e240761a7001cd34cf779f18f58b2670d25600b74a84e495a9e`, valid WASM and byte-identical across two builds; its 24 flows pass strict type and governance checks. Targeted sequential tests passed 19/19 twice. The passive mutation runner killed 143/143 behavioural mutants using 90 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts caller-supplied programs with 1 to 4 inputs and at most 32 nodes per program, checks at most 256 cases, and is not wired into the compiler pipeline. Sampled agreement remains UNKNOWN. Extracting programs from source, cross-repository verification and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 32 (`dddf053b7abd802f912e85bda2147e388299de7f`) adds verified two-bitplane K3 lowering for the passive GPU-shaping layer in `packages/fungi/core/k3-bitplane/`. The checker independently verifies internal and canonical wire K3 encodings, meet, join and negation, 16-byte-aligned flat bitplane layouts, zero padding and `lockstep-pure` loop tags, while retaining scalar execution for ineligible loops and always retaining runtime guards; the host emits and checks a zero-import WASM SIMD kernel. `packages/fungi/core/k3-bitplane/wasm/k3_bitplane.wasm` is 2079 B, 0 imports, SHA-256 `41eae86fcee32180860d052bab3586ac1971bc7ad7ddae86ed15b950d3631e34`, valid WASM and byte-identical across two builds; its 21 flows pass strict type and governance checks. Targeted sequential tests passed 17/17 twice. The passive mutation runner killed 84/84 behavioural mutants using 55 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts caller-supplied loops of 1 to 256 lanes and is not wired into the compiler pipeline, SLIDE or a GPU backend. Extracting loops from compiler GIR, deriving loop evidence in the compiler, and SIMD and GPU backend integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 33 (`0ab01dc23e5b686dfc94b9a5d4af3b4e67e0349f`) adds verified WGSL lowering and passive routing for Phase 23 in `packages/fungi/core/wgsl-backend/`. The checker independently verifies hash-pinned WGSL for parallel K3 and bounded integer matrix kernels, buffer bindings and dispatch dimensions, and routes through the pinned `passive_offload.wasm` to Tier 2 or retains CPU execution; a separate CPU check verifies every returned output, while always retaining runtime guards. `packages/fungi/core/wgsl-backend/wasm/wgsl_backend.wasm` is 2701 B, 0 imports, SHA-256 `3c1e53c999f591e1a32ba3800698d5a160583fd15fef5a42d47bde821decce0e`, valid WASM and byte-identical across two builds; its 25 flows pass strict type and governance checks. Targeted sequential tests passed 17/17 twice. The passive mutation runner killed 228/228 behavioural mutants using 170 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts caller-supplied kernels and is not wired into the compiler pipeline, SLIDE or a WebGPU runtime. Extracting kernels from compiler GIR and executing them on WebGPU remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 34 (`b575062efed27cbcc5ce9cb5bd85dadc44d7b745`) adds verified extraction of parallel kernels from the compiler into language-neutral GIR v2 in `packages/fungi/core/gir-kernel-extract/`. The package compiles the supplied `.fungi` source, derives purity and data-protection evidence from compiler GIR and the syntax tree, and independently verifies the extracted kernel; recognized K3 kernels can be passed to the WGSL backend with that derived evidence. `packages/fungi/core/gir-kernel-extract/wasm/gir_kernel_extract.wasm` is 1928 B, 0 imports, SHA-256 `def2b7fc91511d396272ba29f987ceca2ff4f21a2ff15aae1649b05bc59ab89a`, valid WASM and byte-identical across two builds; its 18 flows pass strict type and governance checks. Targeted sequential tests passed 19/19 twice. The passive mutation runner killed 67/67 behavioural mutants using 234 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: this is an opt-in consumer for a bounded subset of pure integer flows and does not change the default compiler pipeline. General integer and matrix WGSL extraction, SIMD integration, SLIDE integration and WebGPU execution remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 35 (`571c9035baba605ac4f2e1a1ea688dfd02c3315a`) fixes compiler GIR contract metadata in `packages/fungi/core/core-compiler/host/gir.mjs` using `packages/fungi/core/gir-contract-metadata/`. The compiler previously recognized only legacy contract entries and omitted privacy, secrets, audit, limits and effect counts declared in the current syntax. GIR v1 and its GIR v2 upgrade now preserve this metadata, and a separate checker verifies both versions against the syntax tree; kernel extraction retains its syntax-tree checks. `packages/fungi/core/gir-contract-metadata/wasm/gir_contract_metadata.wasm` is 1097 B, 0 imports, SHA-256 `8a6e69b97facd6b82d8629a1f3df13d11ffcbabf005750ae2aaec018797bf31e`, valid WASM and byte-identical across two builds; its 8 flows pass strict type and governance checks. Sequential tests across the new package, core-compiler and gir-kernel-extract passed 147/147 twice. The passive mutation runner killed 61/61 behavioural mutants using 250 behavioural assertions, with 1 declared equivalent mutant reported separately. The legacy TypeScript GIR emitter is unchanged. Reusable contract-set resolution and the WASM trap for local bindings inside branches remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 36 (`4aa736daf4ee6fd510bc014c2253bbace3e69fae`) fixes WASM lowering of local bindings inside `if`/`else` branches and nested conditional returns using `packages/fungi/core/branch-local-lowering/`, connected to the existing WAT emitter. The compiler now refuses references to branch-local bindings outside their lexical scope. `packages/fungi/core/branch-local-lowering/wasm/branch_local_lowering.wasm` is 386 B, 0 imports, SHA-256 `c7d3fdd200a7401c7ee8ae8355c66daf24e19db34fe5b1b0530547ec458b07b8`, valid WASM and byte-identical across two builds; its 5 flows pass strict type and governance checks. WAT emitted for all 538 previously tracked `.fungi` files under `packages/fungi` is unchanged. Sequential tests ran twice: 210 of 212 passed in each run, including all 22 new package tests; the two failures are unrelated direct expression-emission tests in `wat-phase25-arithmetic.test.mjs`. The passive mutation runner killed 27/27 behavioural mutants using 67 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 37 (`b22bf5d321a893921fe89b17cf5e1549bb6805f9`) resolves reusable contract sets into GIR using `packages/fungi/core/gir-contract-sets/`, connected to `packages/fungi/core/core-compiler/host/gir.mjs`. GIR v1 and GIR v2 now preserve inherited audit, rule and event restrictions without adding effects or authority. The compiler pipeline returns a diagnostic and withholds GIR and WASM when a reference is missing, ambiguous or unsupported, and the parser rejects unrecognized content inside contract sets. `packages/fungi/core/gir-contract-sets/wasm/gir_contract_sets.wasm` is 536 B, 0 imports, SHA-256 `ebc7a325a6093c5029dc365b296b0eaa037fcef7ab71d97a16d35f4747cb7c0e`, valid WASM and byte-identical across two builds; its 5 flows pass strict type and governance checks. Sequential tests across the new package, gir-contract-metadata, core-compiler and gir-kernel-extract passed 163/163 twice. The passive mutation runner killed 69/69 behavioural mutants using 142 behavioural assertions, with 1 declared equivalent mutant reported separately. GIR stores inherited restrictions as summary flags; carrying the full content of inherited contract sets in canonical GIR v2 remains open. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 38 (`14a848e34f8d49d79ae313a293477612e0ba12e7`) carries the full content of direct and inherited contracts in canonical GIR v2 using `packages/fungi/core/gir-contract-content/`, connected to `packages/fungi/core/core-compiler/host/gir.mjs` and `packages/fungi/core/core-compiler/host/gir-v2.mjs`. Each contracted flow now records `contractContent`, preserving parsed contract nodes, conformance bindings, type structures and resolved contract sets alongside the existing summary flags. The GIR v2 upgrade checks preservation, and kernel extraction verifies the content and summary flags against the compiler syntax tree. `packages/fungi/core/gir-contract-content/wasm/gir_contract_content.wasm` is 496 B, 0 imports, SHA-256 `d0dbb4a47be16b147a90302e2797e2267959e46160b026a5fcfffdb6cc9f6a5c`, valid WASM and byte-identical across two builds; its 5 flows pass strict type and governance checks. Sequential tests across the new package, gir-contract-sets, gir-contract-metadata, core-compiler and gir-kernel-extract passed 179/179 twice. The passive mutation runner killed 54/54 behavioural mutants using 138 behavioural assertions, with 1 declared equivalent mutant reported separately. The parser still stores dotted audit requirements such as `require audit.write` as `require:audit...write`; normalizing that parser representation remains open. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 39 (`cb992320694503efb12e08222c89c698fc4ad336`) fixes contract requirement parsing using `packages/fungi/core/contract-requirements/`, connected to `packages/fungi/core/core-compiler/host/parser.mjs`. Direct contracts, inherited contract sets and nested request `params` blocks now store `require audit.write` as `require:audit.write`. Empty or malformed requirements produce `FUNGI-CONTRACT-022`, and the compiler pipeline withholds GIR and WASM. `packages/fungi/core/contract-requirements/wasm/contract_requirements.wasm` is 469 B, 0 imports, SHA-256 `925dd72186cee8b4a68929541b7ebd41d4ff5d6904407a1cbc4ff7d15c6c1add`, valid WASM and byte-identical across two builds; its 4 flows pass strict type and governance checks. Sequential tests across the new package, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler and gir-kernel-extract passed 190/190 twice. The passive mutation runner killed 56/56 behavioural mutants using 109 behavioural assertions, with 1 declared equivalent mutant reported separately. Request `params` blocks still discard typed declarations that do not use `require`; preserving or refusing those declarations remains open. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 40 (`642abfe04b84437ae8462847ea8d01ceaed51e83`) preserves typed request parameters using `packages/fungi/core/request-parameters/`, connected to `packages/fungi/core/core-compiler/host/parser.mjs`. Request `params` blocks retain existing `require` clauses and store declarations such as `id: unsafe String`, including security labels, in `flow.contractContent` for GIR v1 and v2. Contract metadata marks labeled parameters as sensitive or private. Unrecognized, duplicate or malformed content produces `FUNGI-CONTRACT-023`, and the compiler pipeline withholds GIR and WASM. Contract sets continue to refuse request sections, and kernel extraction continues to refuse contracts containing request parameters. `packages/fungi/core/request-parameters/wasm/request_parameters.wasm` is 777 B, 0 imports, SHA-256 `9a3eeaa608894048dc5b198e53652ce246e2d686c437408b2b1b5a36c08ffe56`, valid WASM and byte-identical across two builds; its 5 flows pass strict type and governance checks. Sequential tests across the new package, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler and gir-kernel-extract passed 202/202 twice. The passive mutation runner killed 108/108 behavioural mutants using 119 assertions, with 1 declared equivalent mutant reported separately. Request parameter labels are recorded metadata; runtime validation of incoming requests and propagation of these labels through flow bodies remain open. Response `returns`, `exposes` and `denies` blocks still skip non-identifier tokens. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 41 (`9fc1cc88db929625b7f06f6b1e0ca937a8e066f6`) preserves response and error contract declarations using `packages/fungi/core/response-contract/`, connected to `packages/fungi/core/core-compiler/host/parser.mjs`. `returns`, `exposes` and `denies` declarations retain their full names and their distinct meanings in `flow.contractContent` for GIR v1 and v2. Unrecognized, malformed or conflicting content produces `FUNGI-CONTRACT-024`, and the compiler pipeline withholds GIR and WASM. Contract sets continue to refuse response and errors sections, and kernel extraction continues to refuse contracts containing these sections. `packages/fungi/core/response-contract/wasm/response_contract.wasm` is 594 B, 0 imports, SHA-256 `66fe2fc5de78e0b026c636e9875c8e9045d650b7305542de066f4482f4b8ec10`, valid WASM and byte-identical across two builds; its 6 flows pass strict type and governance checks. Sequential tests across the new package, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler and gir-kernel-extract passed 214/214 twice. The passive mutation runner killed 79/79 behavioural mutants using 50 assertions, with 1 declared equivalent mutant reported separately. Enforcement of response denial rules against flow bodies in the native compiler remains open. Model `constraints` blocks and generic nested contract blocks still skip some tokens. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 42 (`439cf0efa8743187ced70531571a1ef2fbaf01e7`) enforces denied response fields using `packages/fungi/core/response-denial/`, connected to `packages/fungi/core/core-compiler/host/pipeline.mjs` and `packages/fungi/core/core-compiler/host/gir.mjs`. Returning or constructing a response with a field denied by `contract.response.denies` produces `FUNGI-GOV-003`, including through local aliases, conditional branches, matches and loops. Flows with denied fields that cannot be verified are also refused, and the compiler withholds GIR and WASM. `packages/fungi/core/response-denial/wasm/response_denial.wasm` is 433 B, 0 imports, SHA-256 `4195ea050959decfc3938a37329e99388b284788dd0781544868a8b499c07634`, valid WASM and byte-identical across two builds; its 5 flows pass strict type and governance checks. Sequential tests across the new package, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler and gir-kernel-extract passed 224/224 twice. The passive mutation runner killed 50/50 behavioural mutants using 30 assertions, with 1 declared equivalent mutant reported separately. The analysis is based on field names and does not inspect helper flow bodies; example 470 is now refused because it returns an opaque search result. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 43 (`391c499fbe7364a323a56c741846492eff604b74`) extends `packages/fungi/core/response-denial/` to analyze local helper flows, including named arguments and `step` calls, and to retain denied data when it is stored in renamed or nested record fields or record updates. Recursive, ambiguous and unverifiable helper calls are refused with `FUNGI-GOV-003`. Projections of external results derived from denied data are denied, and `toString()` and `length()` on whole objects are withheld. `packages/fungi/core/response-denial/wasm/response_denial.wasm` is 611 B, 0 imports, SHA-256 `0385c3264cea799617bb743bf401c508bea82066502bd1dd802899ea708ffe54`, valid WASM and byte-identical across two builds; its 7 flows pass strict type and governance checks. Sequential tests across response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler and gir-kernel-extract passed 228/228 twice. The passive mutation runner killed 66/66 behavioural mutants using 54 assertions, with 1 declared equivalent mutant reported separately. Examples 369 and 469 are now refused under the stricter conversion and external-call rules. Remaining limits: allowed projections from external objects that were not derived from tracked denied data are still treated as safe, method and module calls are treated as external, and `response.exposes` is not enforced as a whitelist. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 44 (`5e53fbff0c372ce61e3b450239d1fe65005d4b1e`) enforces `contract.response.exposes` as an allowlist using `packages/fungi/core/response-denial/`. The documentation describes `exposes` and `denies` as controlling which fields leave a flow. A flow that declares `exposes`, including an empty list, must return an explicit record of permitted fields; the existing data-flow analysis follows aliases, helpers, branches and record updates, and unverifiable returns are refused with `FUNGI-GOV-003`. The parser now preserves empty `exposes` declarations. `packages/fungi/core/response-denial/wasm/response_denial.wasm` is 729 B, 0 imports, SHA-256 `797acabb0e52db0aadb03f2411588f1011c6679aa2f63e889aa89e4b7d485bd3`, valid WASM and byte-identical across two builds; its 8 flows pass strict type and governance checks. Sequential tests across response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler and gir-kernel-extract passed 230/230 twice. The passive mutation runner killed 77/77 behavioural mutants using 72 assertions, with 1 declared equivalent mutant reported separately. The allowlist checks output field names; a listed field permits nested content beneath it, subject to existing denial rules. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 45 (`e52afc70b39ba6f96a943e07f7aec9b67e297fb8`) adds `packages/fungi/core/nested-contract/` so that model `constraints` blocks and generic nested contract blocks no longer silently skip tokens. Named model constraints and identifier-led nested declarations, including generic field types, are preserved in `flow.contractContent` for GIR v1 and v2. Unrecognized or malformed content produces `FUNGI-CONTRACT-025`, and GIR and WASM are withheld. Direct GIR emission and stored contract verification refuse unsupported direct and inherited content, and kernel extraction continues to refuse these contracts. `packages/fungi/core/nested-contract/wasm/nested_contract.wasm` is 423 B, 0 imports, SHA-256 `6f1eddb1722f476226c9e1b993c57656042f5fe54ff833cfd11b3ee745398b7a`, valid WASM and byte-identical across two builds; its 4 flows pass strict type and governance checks. Sequential tests across nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler and gir-kernel-extract passed 238/238 twice. The passive mutation runner killed 31/31 behavioural mutants using 244 assertions. Remaining limits: the outer contract sub-block parser still skips some unrecognized content and is left for the next slice; generic nested declarations are preserved but are not all enforced at runtime. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 46 (`aba2ee465c3e472848cc2ac60782a3e0f60b1eed`) adds `packages/fungi/core/contract-section-content/` so that the outer loop of `parseContractSubBlock` no longer silently skips unrecognized content. Documented model read/write lists, event emission lists, audit and reports configuration, and multiline privacy field lists are preserved in `flow.contractContent` for GIR v1 and v2. Unrecognized or malformed content produces `FUNGI-CONTRACT-026`, and GIR and WASM are withheld, including for inherited contract sets and direct GIR emission. `packages/fungi/core/contract-section-content/wasm/contract_section_content.wasm` is 272 B, 0 imports, SHA-256 `448901102e11ea888916b8876c11364ef8c5dd58b6f107f15d1e5585481d9663`, valid WASM and byte-identical across two builds; its 3 flows pass strict type and governance checks. Sequential tests across contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler and gir-kernel-extract passed 247/247 twice. The passive mutation runner killed 17/17 behavioural mutants using 64 assertions. Remaining limits: other contract parser paths still discard some content, including the top-level `parseContractDecl` fallback, `intent`, `access` and `secrets`; these are recorded for a later slice. Preserved audit, report and model configuration is not newly enforced at runtime. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 47 (`e3168d05be1bbe260586bbf49c1ed338d6a1cac7`) adds `packages/fungi/core/access-secrets-contract/` so that `parseAccessBlock` and `parseSecretsBlock` no longer silently discard unknown tokens. Documented access clauses, credential fields, rotation fields and secret bindings are preserved in GIR v1 and v2, including `access` blocks between a contract and the flow body, which are now carried in `flow.access`. Unrecognized, duplicate or malformed content produces `FUNGI-CONTRACT-027`, and GIR and WASM are withheld. `packages/fungi/core/access-secrets-contract/wasm/access_secrets_contract.wasm` is 319 B, 0 imports, SHA-256 `5f6acb93689afa54026378f41466ca95e4aefd22afa7f54ce98bdedd55a97544`, valid WASM and byte-identical across two builds; its 3 flows pass strict type and governance checks. Sequential tests across access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 262/262 twice. The passive mutation runner killed 21/21 behavioural mutants using 136 assertions. Remaining limits: other contract parser paths, including the top-level `parseContractDecl` fallback and `intent`, still discard some content; module-level `access` blocks are validated but are not attached to a GIR flow. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 48 (`fb09a065b76d6388aead92469afb9e7b7b2269bb`) adds `packages/fungi/core/module-access-scope/` to refuse module-level `access` blocks. The language documentation defines `access` only as a per-flow capability boundary and for plugin import contracts, so the compiler fails closed instead of silently dropping an undocumented module-level restriction. Module-level and otherwise unscoped `access` blocks produce `FUNGI-CONTRACT-028`, and GIR and WASM are withheld; flow-level declarations cannot override this refusal. Direct GIR emission, GIR v2 upgrade and validation, downgrade, and kernel extraction also refuse unscoped access. Documented flow and plugin import access remains admitted. `packages/fungi/core/module-access-scope/wasm/module_access_scope.wasm` is 176 B, 0 imports, SHA-256 `b15b0090ace220f9fc13f960c96bcb8bf006919605ddd9e9b62d4abf9a9fb176`, valid WASM and byte-identical across two builds; its 3 flows pass strict type and governance checks. Sequential tests across module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 271/271 twice. The passive mutation runner killed 13/13 behavioural mutants using 33 assertions. Remaining limits: supporting module-level access would require documenting its semantics; the deprecated separate `policy` parser is unchanged; other contract parser paths, including the top-level `parseContractDecl` fallback and `intent`, still discard some content. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 49 (`00c5ac6077d07396c6e4dff2d86cd5d965b4de11`) adds `packages/fungi/core/contract-declaration/` so that `parseContractDecl` and `parseIntentDecl` no longer silently discard content. Contracts require a closed body and a well-formed optional `[conforms_to: GuardName]` header. The intent forms `intent { "..." }`, `intent "..."` and `intent = "..."` are preserved in GIR v1 and v2. Unrecognized or malformed content produces `FUNGI-CONTRACT-029`, and GIR and WASM are withheld, including for direct GIR emission and stored contract content. `packages/fungi/core/contract-declaration/wasm/contract_declaration.wasm` is 230 B, 0 imports, SHA-256 `f74f7fb89111cf2f8d71817741b3f48f8d4371b2b7d5786f7330bf7e3d4191f1`, valid WASM and byte-identical across two builds; its 3 flows pass strict type and governance checks. Sequential tests across contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 282/282 twice. The passive mutation runner killed 17/17 behavioural mutants using 230 assertions. Remaining limits: `parseContractSubBlock` still returns an empty section when a recognized section has no braces (except `limits`); `parseGenericBlock`, `parseAssumingDecl` and `parseTypeDecl` still discard some content; the deprecated separate `policy` parser is unchanged. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 50 (`d44caf048a8c997ff5ad4be0ae2744fb580a9b42`) adds `packages/fungi/core/contract-subblock-integrity/` to close the remaining silent fallbacks in `parseContractSubBlock`. Every recognized section requires braces; `accepts`, `uses`, `reads` and `emits` require exactly one name; malformed effect paths are refused; and content following a nested block on the same line of a generic or `limits` declaration is refused. Valid content retains its representation in GIR v1 and v2. Malformed content produces `FUNGI-CONTRACT-030`, and GIR and WASM are withheld. `packages/fungi/core/contract-subblock-integrity/wasm/contract_subblock_integrity.wasm` is 214 B, 0 imports, SHA-256 `7e9c741f57382157ae78810637ab5c777e645846dc86d8607fc9d5afc653a252`, valid WASM and byte-identical across two builds; its 3 flows pass strict type and governance checks. Sequential tests across contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 293/293 twice. The passive mutation runner killed 13/13 behavioural mutants using 138 assertions. Remaining limits: `parseGenericBlock`, `parseAssumingDecl` and `parseTypeDecl` still discard some content; the deprecated separate `policy` parser is unchanged. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 51 (`560df99be3285cdcd4bb89ffb0fba122ecc8b46a`) adds `packages/fungi/core/type-assumption-integrity/` to close the silent fallbacks in `parseTypeDecl` and `parseAssumingDecl`. Type aliases, including inline enums and records, and assumptions with optional notes are preserved in GIR v1 and v2. Module-level type declarations are stored in the optional `typeDeclarations` field; contract declarations remain in `flow.contractContent`. Malformed or unrecognized content produces `FUNGI-CONTRACT-031`, and GIR and WASM are withheld. `packages/fungi/core/type-assumption-integrity/wasm/type_assumption_integrity.wasm` is 152 B, 0 imports, SHA-256 `878beed07bc621012a66bdc2b14abf31d950a26e731cbfe2f74be0afac204bd1`, valid WASM and byte-identical across two builds; its 2 flows pass strict type and governance checks. Sequential tests across type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 303/303 twice. The passive mutation runner killed 9/9 behavioural mutants using 117 assertions. Remaining limits: `parseGenericBlock` and the deprecated separate `policy` parser still discard some content; standalone top-level `record` and `enum` declarations are not stored in GIR. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 52 (`292070a3894787570213d35e07a4b177986f5078`) restores `FUNGI-TYPE-009` for generic types with the wrong number of arguments and adds `packages/fungi/core/record-enum-integrity/`. Standalone top-level `record` and `enum` declarations are preserved with type aliases, in source order, in the optional `typeDeclarations` field of GIR v1 and v2. Validation, upgrade and downgrade check this content. Malformed records and enums produce `FUNGI-CONTRACT-032`, and GIR and WASM are withheld. `packages/fungi/core/record-enum-integrity/wasm/record_enum_integrity.wasm` is 152 B, 0 imports, SHA-256 `55f23d9ff61430ffdfb9a603f55f7130f4344da5319f81bfcc660f9559bc60ac`, valid WASM and byte-identical across two builds; its 2 flows pass strict type and governance checks. Sequential tests across record-enum-integrity, type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 314/314 twice. The passive mutation runner killed 9/9 behavioural mutants using 101 assertions. Remaining limits: `parseGenericBlock` and the deprecated separate `policy` parser still discard some content. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 53 (`cb9e6c9d084019b7fb505186b214a5e505526951`) adds `packages/fungi/core/api-declaration-integrity/` to close the silent fallbacks in `parseGenericBlock`. Documented API declarations are preserved in the optional `apiDeclarations` field of GIR v1 and v2, and validation, upgrade and downgrade recheck this content. Unrecognized or malformed API content produces `FUNGI-CONTRACT-033`. Inert `governance` blocks remain refused with `FUNGI-SYNTAX-013`. Both refusals withhold GIR and WASM. `packages/fungi/core/api-declaration-integrity/wasm/api_declaration_integrity.wasm` is 152 B, 0 imports, SHA-256 `4624862983f11ef988beaf58bb6eb6c5afdb162b92b4bf4eb5f1c50d31273b01`, valid WASM and byte-identical across two builds; its 2 flows pass strict type and governance checks. Sequential tests across api-declaration-integrity, record-enum-integrity, type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 324/324 twice. The passive mutation runner killed 9/9 behavioural mutants using 69 assertions. Remaining limits: the deprecated separate `policy` parser still discards some content; API declarations are preserved as specifications and are not enforced at runtime. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 54 (`244250f238f49a6ac317d778f5c687d07eaf8925`) adds `packages/fungi/core/policy-declaration-integrity/` to close the silent fallbacks in the deprecated `parsePolicyBlock`. Documented module-level policies are preserved in `policyDeclarations`, and inline flow policies in the owning flow's `policies`, in GIR v1 and v2. This includes `lawfulBasis` and `retentionDays`, which were previously discarded. Validation, upgrade and downgrade recheck this content. Unrecognized or malformed policy content, and policies that cannot be carried into GIR, produce `FUNGI-CONTRACT-034` and withhold GIR and WASM. `packages/fungi/core/policy-declaration-integrity/wasm/policy_declaration_integrity.wasm` is 152 B, 0 imports, SHA-256 `990d057e7bd5cd72fff3ebb4ca28282dcb5a2fc864cbd61b16ad044d18e5d793`, valid WASM and byte-identical across two builds; its 2 flows pass strict type and governance checks. Sequential tests across policy-declaration-integrity, api-declaration-integrity, record-enum-integrity, type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 334/334 twice. The passive mutation runner killed 9/9 behavioural mutants using 69 assertions. Remaining limits: preserved policies are not enforced at runtime, and the purpose-mismatch examples still do not produce `FUNGI-GOV-005`; `parseGuardDecl` and its shared sub-block parsers were not changed; some other parse errors still allow GIR to be emitted. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 55 (`8946c71abf405d49a4c233578b73064c065e4986`) adds `packages/fungi/core/diagnostic-emission-gate/`. Any error-severity diagnostic, including `FUNGI-PARSE-001`, now withholds GIR and WASM across compilation, checking and direct GIR emission from a parsed program. Rejected governance modes, invalid GIR, invalid WASM or WASM with imports, and unsupported targets also withhold both outputs. Warnings and informational diagnostics still allow emission. `packages/fungi/core/diagnostic-emission-gate/wasm/diagnostic_emission_gate.wasm` is 123 B, 0 imports, SHA-256 `03f00dca2aa8bd8e129b3fd4860273e98a0da44b9e63afc8fb302a93775f768e`, valid WASM and byte-identical across two builds; its 2 flows pass strict type and governance checks. Sequential tests across diagnostic-emission-gate, policy-declaration-integrity, api-declaration-integrity, record-enum-integrity, type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 345/345 twice. The passive mutation runner killed 8/8 behavioural mutants using 18 assertions. Remaining limits: direct `emitGIR` relies on the `parseErrors` marker, which is lost if a caller rebuilds the program AST without it; direct emission does not run the pipeline's separate syntax-safety and range checks. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 56 (`b0712c42453c4af51fcb8a0d70708ca1fa75fbc3`) adds `packages/fungi/core/direct-gir-provenance/`. `parseProgram` privately records each program AST, its flows, its source and its parse errors. Direct `emitGIR` refuses an AST without this record, or one whose AST or flows changed after parsing, with `FUNGI-GIR-PROVENANCE`. A rebuilt AST is accepted only when the caller supplies the original source and reparsing produces the same AST and flows. Direct emission now runs the pipeline's syntax-safety and integer range checks, including `strictUnknownAsError`, and withholds GIR on errors. Warnings still allow emission. Termination analysis uses `analyzeGirLowering`, which returns only diagnostics and a flow count and never releases GIR. `packages/fungi/core/direct-gir-provenance/wasm/direct_gir_provenance.wasm` is 141 B, 0 imports, SHA-256 `347499ca404893219ca0ac3d876a39fda0af3382b4961533b703b30e8ce35dbf`, valid WASM and byte-identical across two builds; its 2 flows pass strict type and governance checks. Sequential tests across direct-gir-provenance, diagnostic-emission-gate, policy-declaration-integrity, api-declaration-integrity, record-enum-integrity, type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 356/356 twice. The passive mutation runner killed 9/9 behavioural mutants using 71 assertions. Remaining limits: direct emission does not repeat the pipeline's type-signature, effect and governance checks; the existing `emitGIR` traversal can still loop on a cyclic AST before the provenance check runs. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 57 (`5bf2901c815bc2558a30ee2089bc9e3dc7efcae4`) adds `packages/fungi/core/immutable-binding-integrity/`. The native core compiler previously released GIR and WASM for reassignment of immutable bindings. Compilation, checking and direct `emitGIR` now refuse reassignment of `let`, `readonly`, `static`, parameters, match bindings and loop variables with `FUNGI-BINDING-005`, withholding GIR and WASM. Assignments to `mut` bindings remain valid. `packages/fungi/core/immutable-binding-integrity/wasm/immutable_binding_integrity.wasm` is 117 B, 0 imports, SHA-256 `52c036b9228dc2ba6136788f02705b897e6bd6c01af16c5ff05756df68356613`, valid WASM and byte-identical across two builds; its 2 flows pass strict type and governance checks. Sequential tests across immutable-binding-integrity, direct-gir-provenance, diagnostic-emission-gate, policy-declaration-integrity, api-declaration-integrity, record-enum-integrity, type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 363/363 twice. The passive mutation runner killed 8/8 behavioural mutants using 20 assertions. Remaining limits: assignments to names without a visible declaration, such as compute-block outputs, are not rejected by this check; direct emission does not repeat the pipeline's type-signature, effect and governance checks; the existing `emitGIR` traversal can still loop on a cyclic AST before the provenance check runs. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 58 (`dee15431970b31d0c85f7a0c7da45f3a70126e59`) extends `packages/fungi/core/immutable-binding-integrity/`. Compilation, checking and direct `emitGIR` now refuse assignments to undeclared names, names used before declaration and out-of-scope names with `FUNGI-NAME-001`, withholding GIR and WASM. A direct assignment in a compute block can still define an immutable compute output when the target is recognized and any required fallback is present; a missing or unrecognized fallback produces `FUNGI-TARGET-001`. `packages/fungi/core/immutable-binding-integrity/wasm/immutable_binding_integrity.wasm` is 195 B, 0 imports, SHA-256 `5505cce8fc6321760f0cabce5bd5eea3f931499f4f9b58ea0d7232c36e93b0e6`, valid WASM and byte-identical across two builds; its 3 flows pass strict type and governance checks. Sequential tests across immutable-binding-integrity, direct-gir-provenance, diagnostic-emission-gate, policy-declaration-integrity, api-declaration-integrity, record-enum-integrity, type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 365/365 twice. The passive mutation runner killed 13/13 behavioural mutants using 52 assertions. Remaining limits: this check covers assignments, not reads of undeclared names; the native compiler does not fully enforce compute-block purity or fallback rules for compute blocks without new outputs; direct emission does not repeat the pipeline's type-signature, effect and governance checks; the existing `emitGIR` traversal can still loop on a cyclic AST before the provenance check runs. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 59 (`f2ddf757864d5334af31a620110ed2290f912ea5`) extends `packages/fungi/core/immutable-binding-integrity/`. Compilation, checking and direct `emitGIR` now refuse reads of undeclared variables, variables used before declaration and out-of-scope variables with `FUNGI-NAME-001`, withholding GIR and WASM. This covers names that do not begin with an uppercase letter and capitalized names declared as local bindings elsewhere in the program. Parameters, local bindings, built-ins, module declarations and valid compute-block outputs remain readable. Across 3,531 tracked `.fungi` files, 3,512 were accepted before this change; 7 of those are now rejected because they read undeclared variables or services, and none released output. No self-hosted core-compiler file was newly rejected. `packages/fungi/core/immutable-binding-integrity/wasm/immutable_binding_integrity.wasm` is 263 B, 0 imports, SHA-256 `418774bd435c94f6093739e9df0efcb7e0982071fc9e66f9a1cb33b7552df6b9`, valid WASM and byte-identical across two builds; its 4 flows pass strict type and governance checks. Sequential tests across immutable-binding-integrity, direct-gir-provenance, diagnostic-emission-gate, policy-declaration-integrity, api-declaration-integrity, record-enum-integrity, type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 368/368 twice. The passive mutation runner killed 19/19 behavioural mutants using 62 assertions. Remaining limits: direct call targets and capitalized type and module names that are not local bindings are not yet checked for resolution; cross-file imports are not resolved by this check; the native compiler does not fully enforce compute-block purity; direct emission does not repeat the pipeline's type-signature, effect and governance checks; the existing `emitGIR` traversal can still loop on a cyclic AST before the provenance check runs. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 60 (`4ca0498348134055a464bc65f8ac54c61e873812`) extends `packages/fungi/core/direct-gir-provenance/`. Before any lowering traversal, `emitGIR` and `analyzeGirLowering` iteratively check the AST and its flows. Cycles produce `FUNGI-GIR-CYCLE`, nesting deeper than 3,072 object levels produces `FUNGI-GIR-DEPTH`, more than 2,000,000 expanded objects produces `FUNGI-GIR-SIZE`, and accessors or unreadable objects produce `FUNGI-GIR-STRUCTURE`. The compiler pipeline runs the same check before its recursive stages. These errors withhold GIR and WASM, while shared acyclic nodes remain valid. Across 3,531 tracked `.fungi` files, no previously accepted file was newly rejected; the only changed GIR output was the modified policy itself. `packages/fungi/core/direct-gir-provenance/wasm/direct_gir_provenance.wasm` is 238 B, 0 imports, SHA-256 `7deaa76aebe452904295208858990f85510302e87d96535cde7a5b0119965594`, valid WASM and byte-identical across two builds; its 3 flows pass strict type and governance checks. Sequential tests across immutable-binding-integrity, direct-gir-provenance, diagnostic-emission-gate, policy-declaration-integrity, api-declaration-integrity, record-enum-integrity, type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 371/371 twice. The passive mutation runner killed 16/16 behavioural mutants using 82 assertions; one additional mutant is equivalent. Remaining limits: standalone exported helpers such as `findNodes` and `emitExpr` do not run this preflight; direct call targets and capitalized type and module names that are not local bindings are not yet checked for resolution; the native compiler does not fully enforce compute-block purity; direct emission does not repeat the pipeline's type-signature, effect and governance checks. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 61 (`7c4bd9aec1a5bf3eebd862090db10c4cc33eb138`) extends `packages/fungi/core/direct-gir-provenance/`. Direct `emitGIR` now repeats the compiler pipeline's type-signature, effect and governance checks through shared functions on every call. A governance opt-down produces `FUNGI-CONFIG-GOV-001`, and effect results reporting undeclared effects or malformed data produce `FUNGI-GIR-EFFECT`; both withhold GIR and WASM. Caller options cannot disable these checks. Across 3,531 tracked `.fungi` files, no previously accepted file was newly rejected; the only changed GIR output was the modified policy itself. `packages/fungi/core/direct-gir-provenance/wasm/direct_gir_provenance.wasm` is 369 B, 0 imports, SHA-256 `77f4ac09b1cafa70f34457d61b430e488129a6d3824fd2805de2513ad758eb7d`, valid WASM and byte-identical across two builds; its 6 flows pass strict type and governance checks. Sequential tests across immutable-binding-integrity, direct-gir-provenance, diagnostic-emission-gate, policy-declaration-integrity, api-declaration-integrity, record-enum-integrity, type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 376/376 twice. The passive mutation runner killed 25/25 behavioural mutants using 166 assertions; one additional mutant is equivalent. Remaining limits: the shared type-signature check allows nominal types and does not reject return-type mismatches; the pipeline records declared effects as observed effects and neither path infers all effects from the program body; compute-block purity is not fully enforced; direct call targets and capitalized type and module names that are not local bindings are not yet checked for resolution. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 62 (`0c46ab1e2eda0f92a62f9f1429f89ea2a4a138d2`) extends `packages/fungi/core/direct-gir-provenance/`. The compiler pipeline and direct `emitGIR` now derive observed effects from calls, following local and recursive flow calls iteratively. Effects in pure flows, including `print`, produce `FUNGI-EFFECT-003`; undeclared effects in other flows produce `FUNGI-EFFECT-001`; side effects in compute blocks produce `FUNGI-COMPUTE-009`. All withhold GIR and WASM. `phi.read` does not cover `pii.read`, and `examples/healthcare/getPatient.fungi` now declares `pii.read` explicitly. Across 3,531 tracked `.fungi` files, 22 previously accepted files are newly rejected because of effect violations, none are newly accepted, and both paths agree on every file. `packages/fungi/core/direct-gir-provenance/wasm/direct_gir_provenance.wasm` is 423 B, 0 imports, SHA-256 `fb8ce6634d413c824998f921c1ab2b2d8dc7a542ca6baa4cdc0f5ef56b430f6e`, valid WASM and byte-identical across two builds; its 7 flows pass strict type and governance checks. Sequential tests across the combined compiler packages passed 382/382 twice. The passive mutation runner killed 29/29 behavioural mutants using 173 assertions; one additional mutant is equivalent. Remaining limits: the shared type-signature check allows nominal types and does not reject return-type mismatches (next slice); effects of imported and unrecognized calls are not inferred; vault reads and writes remain with the dedicated vault checks; direct call targets and capitalized type and module names that are not local bindings are not yet checked for resolution. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 63 (`5de0a2a8666d9025fed6f03d29f5dbe721e5bd7d`) extends `packages/fungi/core/direct-gir-provenance/`. The compiler pipeline and direct `emitGIR` now check returned values against the declared return type. The check covers literals, local bindings, parameters, known local flow calls, operators, and `Ok`, `Err` and `Some`, including returns in branches, loops and match arms. A definite mismatch produces `FUNGI-TYPE-008` and withholds GIR and WASM. Type aliases, `Int`/`Int32`, and documented numeric conversions are preserved; unresolved types remain UNKNOWN. Across 3,531 tracked `.fungi` files, 2 previously accepted files are newly rejected because they return integers through implicit narrowing, none are newly accepted, GIR for still-accepted files is unchanged, and both paths agree on every file. `packages/fungi/core/direct-gir-provenance/wasm/direct_gir_provenance.wasm` is 472 B, 0 imports, SHA-256 `d7031c86d708457b2c3f14ebfc09d47958715ca02af473ee3efe4d46a5e0454d`, valid WASM and byte-identical across two builds; its 8 flows pass strict type and governance checks. Sequential tests across the combined compiler packages passed 388/388 twice. The passive mutation runner killed 33/33 behavioural mutants using 180 assertions; one additional mutant is equivalent. Remaining limits: record literals, member access, match expressions, imported calls and generic instantiations are not fully inferred; local binding initializers and call arguments are not checked against their declared types by this slice; return narrowing reports `FUNGI-TYPE-008` rather than `FUNGI-INT-NARROW-001`; effects of imported and unrecognized calls are not inferred; direct call targets and capitalized type and module names that are not local bindings are not yet checked for resolution. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 64 (`a145f7f4facb9e3397a34243ea63389cfc7a1a74`) extends `packages/fungi/core/direct-gir-provenance/`. The compiler pipeline and direct `emitGIR` now check annotated local binding initializers and assignments to typed bindings (`FUNGI-TYPE-002`), and positional and named arguments to known local flow calls (`FUNGI-TYPE-005`). A definite mismatch withholds GIR and WASM. Type aliases, documented numeric conversions and contextual decimal literals are preserved; unresolved types remain UNKNOWN. Across 3,531 tracked `.fungi` files, 1 previously accepted file is newly rejected: the documented type-mismatch example `docs/examples/Level-2-Types/085-type-mismatch/example.fungi`. None are newly accepted, GIR for still-accepted files is unchanged, and both paths agree on every file. `packages/fungi/core/direct-gir-provenance/wasm/direct_gir_provenance.wasm` is 525 B, 0 imports, SHA-256 `537018785588bd56130b66c60696a52a70348de3db3ceeda58682ecf19938942`, valid WASM and byte-identical across two builds; its 9 flows pass strict type and governance checks. Sequential tests across the combined compiler packages passed 393/393 twice. The passive mutation runner killed 37/37 behavioural mutants using 187 assertions; one additional mutant is equivalent. Remaining limits: record literals, member access, match expressions, imported calls, method calls and generic instantiations are not fully inferred; native narrowing diagnostics differ from `FUNGI-INT-NARROW-001`; effects of imported and unrecognized calls are not inferred; direct call targets and capitalized type and module names that are not local bindings are not yet checked for resolution. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 65 (`0ea3f716769b22c9503b07b29b876975f6f39440`) extends `packages/fungi/core/direct-gir-provenance/`. The compiler pipeline and direct `emitGIR` now check record literals against declared closed records in returns, bindings, assignments and local call arguments, including nested records and records inside `Ok`, `Err` and `Some`. Unknown, missing, duplicate and wrongly typed fields are refused. Member access infers the declared field type, and access to an unknown field on a known closed record is refused. These errors withhold GIR and WASM. Across 3,531 tracked `.fungi` files, no previously accepted file is newly rejected, none are newly accepted, GIR is unchanged, and both paths agree on every file. `packages/fungi/core/direct-gir-provenance/wasm/direct_gir_provenance.wasm` is 574 B, 0 imports, SHA-256 `ea25c912929996b4f909a4fd81d237619e51e860fa0f361dcca64e5c7ef9529c`, valid WASM and byte-identical across two builds; its 10 flows pass strict type and governance checks. Sequential tests across the combined compiler packages passed 397/397 twice. The passive mutation runner killed 41/41 behavioural mutants using 194 assertions; one additional mutant is equivalent. Remaining limits: member access on anonymous records without a declared type, match expressions, imported calls, method calls and generic instantiations are not fully inferred; the separate strict CLI check still reports `FUNGI-TYPE-008` for redacted fields in `examples/healthcare/getPatient.fungi`; native narrowing diagnostics differ from `FUNGI-INT-NARROW-001`; effects of imported and unrecognized calls are not inferred; direct call targets and capitalized type and module names that are not local bindings are not yet checked for resolution. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 66 (`4547acd87799962dfc40460bfc68ff243b5fde71`) extends `packages/fungi/core/direct-gir-provenance/`. The compiler pipeline and direct `emitGIR` now infer anonymous record types and member access on anonymous records, and infer the results of match expressions. An anonymous record is refused where a known non-record type is expected, and access to an unknown field is refused. Match arms must produce compatible values, and each arm is checked against the expected type in returns, bindings, assignments, local call arguments and record fields. These errors withhold GIR and WASM. Contextual adoption by declared records and unresolved UNKNOWN types are preserved. Across 3,531 tracked `.fungi` files, 3,480 are accepted before and after; no previously accepted file is newly rejected, none are newly accepted, GIR is unchanged apart from its generation timestamp, and both paths agree on every file. `packages/fungi/core/direct-gir-provenance/wasm/direct_gir_provenance.wasm` is 626 B, 0 imports, SHA-256 `7d923858646b9668a7c9527f1499ab2e2028ca7900f94f6a6966e9758d07502f`, valid WASM and byte-identical across two builds; its 11 flows pass strict type and governance checks. Sequential tests across the combined compiler packages passed 401/401 twice. The passive mutation runner killed 45/45 behavioural mutants using 201 assertions; one additional mutant is equivalent. Remaining limits: imported calls, method calls and generic instantiations are not fully inferred; the separate strict CLI check still reports `FUNGI-TYPE-008` for redacted fields in `examples/healthcare/getPatient.fungi`; native narrowing diagnostics differ from `FUNGI-INT-NARROW-001`; effects of imported and unrecognized calls are not inferred; direct call targets and capitalized type and module names that are not local bindings are not yet checked for resolution. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 67 (`f0f480b7a9e97a8d8c564b29e30c93b75e76f6e2`) extends `packages/fungi/core/direct-gir-provenance/`. The compiler pipeline and direct `emitGIR` now check argument binding for calls to known local flows, including local functions and step calls. Missing required arguments and extra arguments produce `FUNGI-TYPE-007`; unknown named arguments and duplicate arguments produce `FUNGI-TYPE-005`. These errors withhold GIR and WASM. Positional and named arguments remain supported; the documented language has no default or optional parameters. Unresolved and ambiguous calls remain UNKNOWN. Across 3,531 tracked `.fungi` files, 3,480 are accepted before and after; no previously accepted file is newly rejected, none are newly accepted, GIR is unchanged apart from its generation timestamp, and both paths agree on every file. `packages/fungi/core/direct-gir-provenance/wasm/direct_gir_provenance.wasm` is 676 B, 0 imports, SHA-256 `937250c470e324aa8cc0d57faa4d5851e21cfb00b7a9594324cb805a8165075e`, valid WASM and byte-identical across two builds; its 12 flows pass strict type and governance checks. Sequential tests across the combined compiler packages passed 405/405 twice. The passive mutation runner killed 49/49 behavioural mutants using 208 assertions; one additional mutant is equivalent. Remaining limits: imported calls, method calls and generic instantiations are not fully inferred; the separate strict CLI check still reports `FUNGI-TYPE-008` for redacted fields in `examples/healthcare/getPatient.fungi`; native narrowing diagnostics differ from `FUNGI-INT-NARROW-001`; effects of imported and unrecognized calls are not inferred; direct call targets and capitalized type and module names that are not local bindings are not yet checked for resolution. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 68 (`43ef793e3f1279a34a5ab90e22478bbf5c4c5ff3`) extends `packages/fungi/core/direct-gir-provenance/` and `packages/fungi/core/core-compiler/`. The language does not define a positional argument after a named argument, so the compiler pipeline and direct `emitGIR` now refuse that form with `FUNGI-TYPE-005`. Duplicate flow declarations, duplicate local functions, local functions that shadow a module flow, and duplicate parameter names produce `FUNGI-NAME-002`. These errors withhold GIR and WASM. GIR `emitExpr`, when given the program, and branch-exit lowering now preserve named-argument values and bind them in the callee's parameter order; branch-exit lowering generates and verifies equivalent positional WASM. Across 3,531 tracked `.fungi` files, 3,480 are accepted before and after; no previously accepted file is newly rejected, none are newly accepted, GIR is unchanged apart from its generation timestamp, and both paths agree on every file. Branch-exit source verification is also unchanged across the corpus. `packages/fungi/core/direct-gir-provenance/wasm/direct_gir_provenance.wasm` is 730 B, 0 imports, SHA-256 `0f64171e7d1c3083ad587c22f09ce963f34ae6fc976580955d4ba60e5e0e8b34`, valid WASM and byte-identical across two builds; its 13 flows pass strict type and governance checks. Sequential tests across the combined compiler packages passed 411/411 twice. The passive mutation runner killed 53/53 behavioural mutants using 215 assertions; one additional mutant is equivalent. Remaining limits: imported calls, method calls and generic instantiations are not fully inferred; standalone `emitExpr` refuses named calls without program declarations and refuses named method or imported calls; the separate strict CLI check still reports `FUNGI-TYPE-008` for redacted fields in `examples/healthcare/getPatient.fungi`; native narrowing diagnostics differ from `FUNGI-INT-NARROW-001`; effects of imported and unrecognized calls are not inferred; direct call targets and capitalized type and module names that are not local bindings are not yet checked for resolution. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 69 (`56fb0c7d21db9c50eca3f82e45e6c89f7c94efee`) extends `packages/fungi/core/immutable-binding-integrity/`. The compiler pipeline and direct `emitGIR` now refuse direct calls and step calls with `FUNGI-NAME-001` when the target is malformed, is a scalar binding, is an unqualified runtime namespace, or names a local binding or local function outside the current scope. These errors withhold GIR and WASM. Declared flows, visible local functions, built-ins and plugin aliases remain valid. A prototype that refused every unresolved direct call and capitalized name would have rejected 140 of 3,480 previously accepted files: 30 use names from explicit imports, 37 use names declared in sibling files without imports, and the remaining 73 use names found elsewhere or nowhere in the corpus. The check was therefore narrowed to clear errors. Across 3,531 tracked `.fungi` files, 3,480 are accepted before and after; no previously accepted file is newly rejected, none are newly accepted, GIR is unchanged apart from its generation timestamp, and both paths agree on every file. `packages/fungi/core/immutable-binding-integrity/wasm/immutable_binding_integrity.wasm` is 330 B, 0 imports, SHA-256 `777b0645fb5d1568d8d83b5f20e21cff370b38742d7f867653968033825697af`, valid WASM and byte-identical across two builds; its 5 flows pass strict type and governance checks. Sequential tests across the combined compiler packages passed 413/413 twice. The passive mutation runner killed 24/24 behavioural mutants using 71 assertions. Remaining limits: otherwise unknown direct call targets and capitalized type and module names are still not refused; explicit imports are not read by the native name checker; imported calls, method calls and generic instantiations are not fully inferred; the separate strict CLI check still reports `FUNGI-TYPE-008` for redacted fields in `examples/healthcare/getPatient.fungi`; native narrowing diagnostics differ from `FUNGI-INT-NARROW-001`; effects of imported and unrecognized calls are not inferred. GIR v2 and `.fungi` v2 should prioritize memory security and close these outstanding issues, with zero trust by default and explicit opt-in exceptions for speed only in specific cases. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 70 (`2c048d6a0c3ca4afc8a58ba98bf2a1b7ff0d2027`) adds `packages/fungi/core/verified-import-resolution/`. The compiler pipeline and direct `emitGIR` now verify explicit module imports and refuse unsafe paths, missing files, invalid modules, import cycles, names that are not exported, and ambiguous names; these errors withhold GIR and WASM. A module that uses `export` or `private` exports only declarations marked `export`. Legacy modules with neither modifier retain DAG-merge behaviour for module-level declarations; locals, parameters and nested functions are never exported. Named imports allow a caller to select one module explicitly. In `packages/fungi/memory/src/`, `kernel.fungi`, `auth-verify-route.fungi` and `auth-verify-e2e.fungi` now select `finish` from `release-commit-point.fungi`, and `auth-verify-e2e.fungi` selects `httpStatusFor` from `auth-verify-route.fungi`, matching the bindings used by the memory test harnesses; `owner-policy.fungi` is accepted through those corrected dependencies. Across 3,531 tracked `.fungi` files, 3,480 were accepted before and 3,476 after. The four newly refused files import a missing `k3-wire.fungi` path that is neither generated nor committed: `packages-ts/galerina-core-network/src/self-hosted/admission-feedback.fungi`, `packages-ts/galerina-core-network/src/self-hosted/cert-gate.fungi`, `packages-ts/galerina-tower-citizen/src/self-hosted/governance-decisions.fungi`, and `packages/fungi/products/galerina-core-network/admission-feedback.fungi`. The committed module is `packages-ts/galerina-core-logic/src/self-hosted/k3-wire.fungi`. No file is newly accepted, GIR is unchanged apart from its generation timestamp for files accepted before and after, and both paths agree on every file. `packages/fungi/core/verified-import-resolution/wasm/verified_import_resolution.wasm` is 1398 B, 0 imports, SHA-256 `d90aa9baa0b7f196e48bd2242720635220eb0c92122f5bc73ca3a389053fae1a`, valid WASM and byte-identical across two builds; its 16 flows pass strict type and governance checks. Sequential tests across the combined compiler packages passed 428/428 twice. The passive mutation runner killed 42/42 behavioural mutants using 210 assertions. Memory tests in 35-auth-verify-route, 36-app-kernel, 47-auth-verify-e2e and s2-harness have pre-existing failures: on Windows, 67 passed and 149 failed out of 216. Of those failures, 134 directly reported missing passive hardware ALLOW evidence, 13 other execution assertions failed, one reported the unregistered `k3And` clash between `fuse-signature-gate.fungi` and `phase3-custody-gates.fungi`, and one reported that the arity guard does not precede the governed `m.run` call in `galerina.mjs`. A separate Linux comparison of baseline `8a9a4223b` and Slice 70 gave 65 passed and 151 failed out of 216 for both, with the same result for every test; the two additional Linux failures were caused by unavailable wabt. Remaining limits: plugin imports are not resolved; imported bodies are not linked into GIR or WASM; imported call types and effects are not inferred; files without imports keep their existing name checks; legacy modules without visibility modifiers still export all module-level declarations; filesystem races remain possible; otherwise unknown direct calls and capitalized names in files without imports are still accepted; the separate strict CLI check still reports `FUNGI-TYPE-008` for redacted fields in `examples/healthcare/getPatient.fungi`; native narrowing diagnostics differ from `FUNGI-INT-NARROW-001`. GIR v2 and `.fungi` v2 should prioritize memory security and close these outstanding issues, with zero trust by default and explicit opt-in exceptions for speed only in specific cases. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 71 (`d06ca0be5eaa56425999d78fb1e0c391b9588526`) investigates the pre-existing memory test failures and fixes the unregistered `k3And` clash and the stale governed arity-order test. `fuse-signature-gate.fungi` returns UNKNOWN `-128`, while `phase3-custody-gates.fungi` returns internal UNKNOWN `0`; both return `1` only when both inputs are `1`. The shared clash table now records `k3And` as divergent, pins both reviewed bodies, and binds neither copy by default. Neither function was renamed or changed. The memory flow registry `build/flow-registry/flow-registry.json` was stale and omitted 236 flows; it now lists all 506 memory flows, and a new test requires it to match the current sources. The arity-order test now checks the current `runPassiveGovernedFlow` dispatch and rejects eight altered versions of the CLI source. Windows memory tests went from 67 passed and 149 failed out of 216 to 71 passed and 147 failed out of 218, with no new failures. The remaining 147 failures are execution tests blocked because no signed CPU evidence key is enrolled; the production hardware gate correctly refuses execution and is unchanged. Sequential tests across the combined compiler packages passed 428/428 twice. No compiler or `.fungi` source changed, so corpus acceptance is unchanged. Remaining work: qualify and enroll a signed hardware evidence provider, or add isolated test-only execution fixtures without weakening production checks; decide whether the two `k3And` functions should be renamed; restore execution coverage for the memory security tests. GIR v2 and `.fungi` v2 should prioritize memory security and close these outstanding issues, with zero trust by default and explicit opt-in exceptions for speed only in specific cases. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 72 (`f021b3a91e6dc638dcab65a1d5c225ac0d5e2258`) adds an isolated test-only entry point, `packages/fungi/memory/tests/_harness/test-hardware-cli.mjs`, for the memory execution tests. Each test process generates ephemeral Ed25519 keys in memory and verifies its signed CPU evidence with the original verifier. The same test-only process supplies synthetic CPU-load counters only to the hardware sensor. No production code changed, and the production trust anchors remain empty. Five memory harnesses now report a refused or missing result explicitly instead of substituting zero; three older arity tests now assert the exact refusal. Windows memory tests in 35-auth-verify-route, 36-app-kernel, 47-auth-verify-e2e and s2-harness went from 71 passed and 147 failed out of 218 to 225 passed and 0 failed out of 225, twice, including seven new isolation tests. The combined compiler tests passed 428/428 twice. Targeted host mutations killed 18/18 mutants, and the existing passive mutation catalogue for verified import resolution killed 42/42. No compiler or .fungi source changed, so corpus acceptance is unchanged. Remaining work: qualify and enroll a production signed hardware evidence provider; extend the isolated fixture and explicit refusal reporting to the other fifteen memory harnesses in a later slice; decide whether the two k3And functions should be renamed. These tests use synthetic hardware evidence and do not qualify production hardware. GIR v2 and .fungi v2 should prioritize memory security and close these outstanding issues, with zero trust by default and explicit opt-in exceptions for speed only in specific cases. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 73 (`9cf9ac9c9a6ba3f18d78436183c39a1ccb2a1ed2`) fixes the fifteen remaining memory test harnesses that used `INVOKE_VALUE_ABSENT` with a zero fallback, plus the neighboring differential harness in 32-release-commit-point. They now use the isolated Slice 72 test-only entry point. A refused, failed or missing invocation returns an explicit reason and the process output, and reading its value throws; negative tests can still inspect the refusal itself. Existing assertions are preserved. Windows tests across the eleven affected directories went from 48 passed and 398 failed out of 446 to 449 passed and 0 failed out of 449, twice, including three new reporting tests. The combined compiler tests passed 428/428 twice. Targeted host mutations killed 13/13 mutants, and the existing passive mutation catalogue for verified import resolution killed 42/42. No production, compiler or .fungi source changed, so corpus acceptance is unchanged. Remaining work: fix seven other memory harness files that use different zero-fallback patterns (46-monotonic-time, mr3-fungi-arena, s10-composed, s7-product-custody, s8-release, t8-durable-storage and t8k-region-keys); qualify and enroll a production signed hardware evidence provider; decide whether the two k3And functions should be renamed. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 74 (`8c568bbf9c9bd195ecec24048c310570e1950c15`) adds `packages/fungi/core/generic-hardware-evidence/`, a read-only, model-independent hardware evidence interface (`galerina-hardware-evidence/v2`). On Linux it discovers x86 and ARM CPUs and GPUs from different vendors through sysfs. A parser and adapter normalize supplied Windows HWiNFO snapshots. The current production entry point on Windows, macOS and other platforms reports only the operating-system CPU inventory, with unknown measurements. The `.fungi` policy retains the existing conservative safety limits and withholds admission for missing, stale or unsafe readings. The certificate service supports short-lived, device-scoped certificates from a dedicated issuer delegated by the existing governance root, with strict signed revocation checks. Sensor keys remain in memory. This first part is not yet connected to the execution supervisor and does not yet capture live Windows HWiNFO snapshots. Production remains fail-closed until a dedicated issuer, protected issuer custody and a root-signed delegation are provisioned. The WASM is 1126 B, has zero imports, SHA-256 `9be3422ee6f8097d5f2b6970fdbefbe10c971a155b394dd6230c0c68a52f430a`, and is byte-identical across two builds; its 5 flows pass strict type and governance checks. Sequential Windows tests passed 471/471 twice: 22 new tests, 5 existing hardware-sensor tests and 444 tests in 39 compiler test files. The passive mutation runner killed 50/50 behavioural mutants using 254 assertions. No compiler changed; the new `.fungi` policy passed the strict check. Remaining work: capture live Windows HWiNFO snapshots, provision protected issuer custody, qualify providers on physical hardware, and connect the generic service to the execution supervisor. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 75 (`40430e657245ce726a76c186ab091623b29e7f4d`) connects generic passive hardware evidence to live, read-only Windows HWiNFO shared memory. It discovers Intel, AMD and ARM CPUs and discrete and integrated GPUs, combining HWiNFO sensor groups that belong to the same device. Stopped HWiNFO, stale readings, partial writes, ambiguous duplicate sensors and missing sensors withhold admission. The execution supervisor now always uses the generic service, with no fallback to the legacy sensor plugin. The legacy worker's HWiNFO signature is also corrected and its rebuilt binary is pinned. Production remains fail-closed until a dedicated issuer and protected issuer custody are provisioned; root keys remain offline. The strict check passed, and two builds produced identical zero-import WASM with checked arithmetic. Sequential Windows tests across 48 files gave the same result twice: 517 passed, 4 failed and 5 skipped out of 526. All four failures and all five skips were confirmed as pre-existing at `20463dbd6`: three audit tests in `scripts/tests/passive-dispatch-coverage.test.mjs`, and a vector-search test that fails because the tensor plugin manifest does not match its pin. The five skipped compression and crypto tests require qualified hardware evidence. The tensor manifest was not repinned. Targeted host mutations killed 15/15 mutants. Remaining work: provision protected issuer custody, qualify providers on physical AMD and ARM hardware, improve Windows reader startup and rediscovery, review the unregistered process adapters and archived CLI checks in the passive-dispatch audit, and review the tensor manifest mismatch. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 76 (c2cf059a054eaea6cc23e7d9de453db2211c035a) closes fail-open governance paths through packages/fungi/core/governance-revocation/. Building, running, verifying, bridge attestation, and the registry and artifact verification scripts require a pinned, signed revocation snapshot. Running and verifying require signed manifests. Direct source runs automatically build and sign through the delegated certificate service, and rebuild edited source through the same checks; --signed-artifact never rebuilds. An unset, empty, production, or unknown GALERINA_PROFILE requires root-authorized trust. Development-signed programs are accepted only when a development or test profile is explicitly selected. Removing a previously recorded program delegation does not enable a development fallback. Static checks and default compiler diagnostics remain available without signing keys. The strict check passed, and two builds produced identical zero-import WASM (425 bytes). Sequential Windows tests across 31 files gave the same result twice: 269 passed and 5 failed out of 274, with no skips. All five failures were pre-existing at 9a473cbda: two fuse CLI tests, two product CLI tests, and one governed marshal test. The passive mutation runner killed 22/22 behavioural mutants. Next slice: explicit galerina build without a program delegation, under an explicit development or test profile, still auto-provisions a persistent development key. governance/key-lifecycle.mjs writes that private key as base64-encoded plaintext to .env.galerina-signing and can overwrite an existing file. Move this path to delegated signing or protected, non-overwriting key storage. Automatic galerina run does not use it. Production hardware admission remains fail-closed until a dedicated issuer is delegated. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 77 (1c1eb54842ce927c6ece614e23a17bf1af44643f) stops explicit galerina build and governance/key-lifecycle.mjs from creating, reading, or overwriting persistent plaintext development private keys. Builds use the delegated certificate service by default. Only an explicitly selected development or test profile may use ephemeral in-memory keys when no delegation exists; default, production, and unknown profiles refuse them. A later development or test step can verify the exact build with --dev-receipt, a public receipt containing only the public key and manifest SHA-256. The receipt has no expiry time and never grants production trust. Package builds omit absent optional fuse fields before signing, so delegated and development packages both produce canonical CBOR. The strict check passed, and two builds produced identical zero-import WASM (425 bytes). Sequential Windows tests across 32 files gave the same result twice: 278 passed and 5 failed out of 283, with no skips. All five failures were pre-existing: two fuse CLI tests, two product CLI tests, and one governed marshal test. The passive mutation runner killed 22/22 behavioural mutants. Remaining limitations: the separate manual galerina keygen command can still write .env.galerina-signing for an offline ceremony, and governance/sign-revocations.mjs can still read a signing environment file. Existing key files and trust anchors were not changed. Production hardware admission remains fail-closed until a dedicated issuer is delegated. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

Slice 78 (320e8fdb92cc81ea8adb1edfcee4a74a18d4ef30) adds signed issuance time, expiry, and a monotonic sequence number to revocation lists through packages/fungi/core/revocation-freshness/. Verifiers refuse expired, future-dated, rolled-back, and conflicting same-sequence lists, and refuse legacy lists without a grace period. New lists preserve all existing revocations. The existing repository list remains version 1, so operations requiring it fail closed until the offline root holder later issues a version 2 list using packages/fungi/core/revocation-freshness/host/issue.mjs. The old governance/sign-revocations.mjs command is disabled and directs the maintainer to that tool. A delegated renewal issuer is documented as a proposal only. The strict check passed, and two builds produced identical zero-import WASM (314 bytes). Two sequential Windows runs across 29 files each passed 291 of 296 tests, with no skips; the five failures were pre-existing. Passive mutation testing killed 21/21 behavioural mutants. DEPLOYMENT HOLD, Step Y, and Step Z remain in place.

Slice 79 (cd7d190329886c0f4c08183439b4a09a7abdc1a6) adds a separate revocation-list.renew issuer delegated by the offline root for at most 90 days. One offline approval produces Ed25519 and ML-DSA-65 signatures on a delegation containing the existing revocations, allowing the issuer to create the first version 2 list directly from the legacy list. The issuer can renew lists and add revocations, but cannot remove revocations, change trust anchors, or issue lists beyond its delegation. The root can independently revoke the issuer and recover. Containers use an explicitly initialized protected checkpoint volume outside the read-only governance directory, and missing initialized checkpoints fail closed. No delegation was activated and no trust anchor was changed. The strict check passed, and two builds produced identical zero-import WASM (569 bytes). Two sequential Windows runs across 30 files each passed 302 of 307 tests, with no skips; the five failures were pre-existing. Passive mutation testing killed 39/39 behavioural mutants. Production hardware admission remains fail-closed until a dedicated issuer is delegated. DEPLOYMENT HOLD, Step Y, and Step Z remain in place.

Slice 80 (672afc364a45b7d5b6c8907b7dac941372cce901) adds packages/fungi/core/certificate-service/, a protected shared certificate service managing separate hardware, program, and revocation-renewal issuer keys. Windows uses current-user DPAPI and Linux uses the Secret Service, with no plaintext fallback and no overwriting of existing keys. Local callers authenticate with signed challenges and are restricted to registered purposes; every request requires a valid root delegation. One offline root approval, containing Ed25519 and ML-DSA-65 signatures, can authorize all three separate delegations. No production key was created, no governance file was changed, and no persistent service was installed or started. The strict check passed, and two builds produced identical zero-import WASM (383 bytes). Two sequential Windows runs across 31 files each passed 313 of 318 tests, with no skips; the five failures were pre-existing. Passive mutation testing killed 20/20 behavioural mutants. Production hardware admission remains fail-closed until a dedicated issuer is delegated. DEPLOYMENT HOLD, Step Y, and Step Z remain in place.

Slice 81 (08e961c64cd82913d22198b031f5a7744df79211) connects CLI delegated program signing and both production hardware evidence entry points to the protected certificate service. Developers on the same account automatically use authenticated, purpose-limited callers at the default endpoint; explicit connections remain optional. Authentication failures refuse the request. The older unauthenticated program-signing service is disabled and has no fallback. Builds write manifests only after successful signing, so failed builds no longer emit placeholder signatures. No production key was created, no governance file was changed, and no persistent service was installed or started. The strict check passed, and two builds produced identical zero-import WASM (461 bytes). Two sequential Windows runs across 32 files each passed 320 of 325 tests, with no skips; the five failures were pre-existing. Passive mutation testing killed 24/24 behavioural mutants. Production hardware admission remains fail-closed until a dedicated issuer is delegated. DEPLOYMENT HOLD, Step Y, and Step Z remain in place.

Slice 82 (1655ea5e5c03e58a36b9d7ab21995d174313ee58) adds resumable two-step activation for the protected certificate service. The setup command prepares protected issuer keys and exports one approval request for offline signing. The activate command verifies both root signatures, installs the delegations, and creates the first fresh revocation list while preserving existing revocations. Existing keys are not overwritten, and invalid approvals fail closed. A standalone offline signer displays the requested issuers, purposes, and expiry dates and requires explicit confirmation. After activation, the CLI starts the local protected service on demand; that service exits after ten minutes of inactivity. No production key was created, no governance file was changed, and no persistent service was installed. The strict check passed, and two builds produced identical zero-import WASM (665 bytes). Two sequential thermal-gated Windows runs across 33 files each passed 327 of 332 tests, with no skips; the five failures were pre-existing. Passive mutation testing killed 30/30 behavioural mutants. Production hardware admission remains fail-closed until a dedicated issuer is delegated. DEPLOYMENT HOLD, Step Y, and Step Z remain in place.

Open research follow-ups:

- RD-3998 AutoPrize follow-ups: retain the rounding witness as a regression check against direct multiplication, and run separate layout, alignment, scratch-padding and prefetch experiments with fresh paired runs before changing the default. Bounded synthetic implementation recorded in Slice 18 (`5794967f4183bde26204653b1a16c93584f2b955`); the baseline default remains unchanged and broader promotion evidence remains open.
- RD-3999 FrontierOR follow-ups: use archived answers only for post-run diagnosis, never as solver input, and test checkpoint recovery under live worker interruption, accepting only complete checkpoints verified before the deadline. Bounded synthetic implementation recorded in Slice 17 (`27cc5507ac712d0095e2903abbd7dd30f2f0d2e6`); broader solver integration remains open.

Next engineering order from the 2026-12-26 R&D (ZTF-Knowledge-Bases combined report, `95754d4a8`). Items 1–5 are reproduced by Slices 1–7 as bounded engineering evidence, with the remaining RD-1414 and RD-1506 holds noted in item 4:

1. Owner-journal crash recovery and tamper-evident hash chain (RD-3976, RD-3979), extending the durable refusal gate. Done in Slice 1 (`1b8bb9b7d`).
2. Monotonic fencing token beside `(epoch, allocationId, generation)` and replay-safe refunds (RD-3978, RD-3980). Done in Slice 2 (`c4d7de3c1`).
3. Cross-repo in-doubt commit refusal (RD-3977), without resuming deferred coordinated rollback. Done in Slice 4 (`292e2bd41`).
4. `SecretBuf` ownership and volatile wipe boundaries (RD-3986, RD-1414, RD-1506). RD-3986 done in Slice 3 (`b50ed5540"); RD-1414 and RD-1506 remain as recorded in the TODO.
5. Deterministic property-based checks beside mutation testing (RD-3981), and numeric-schedule rejection and benchmark anti-overfitting rules (AutoPrize, FrontierOR OptArgus). RD-3981 done in Slice 5 (`6a826f448`); AutoPrize done in Slice 6 (`7b5ae719a`); FrontierOR OptArgus done in Slice 7 (`8fa83d6ef`).

Owner gates awaiting Phillip's approval: deleting the 27 tracked `.d.ts` files, retiring `packages-ts/`, decoupling read-only `lyth-weaver` frontend pins, #05/#11/#15, root-signing key rotation, the minimum-serial floor, Step Y, Step Z and DEPLOYMENT HOLD.


**Historical 21 December checkpoint · deployment on hold.** The work driver
remains paused until Phillip explicitly restarts it. Start with RD-3579.
This section sets the current order for the three repositories. Earlier dated
entries retain their original scope. Track delivery in [Galerina's TODO](TODO.md#memory-completion),
SLIDE's root TODO and lyth-weaver's root TODO under **Memory completion**.

### Every logic path requires an exit

**Project-wide rule for Galerina, SLIDE and Lyth-Weaver.** For every unit
of logic, identify who ends it, what it returns, how it terminates and what
happens to any resources it owns. The rule applies even when there is no
branch. Every reachable path must produce a defined result or transfer
control explicitly to a named next step with a proven exit. Every operation
must reach exactly one terminal outcome within a checked bound. If that
cannot be established, withhold the operation and exit K3 `-1`.

**Enforcement remains open.** The project must check this rule in source,
generated code and host adapters. Existing exception paths in the Galerina
owner, SLIDE execution core and Lyth route binding are tracked in their
respective TODOs. The examples below are illustrative. The rule also applies
to every new construct.

| Decision | Required exit |
| --- | --- |
| Boolean `if` | Return on the true path. End the false path with an explicit return, as in [001](examples/golden/001-bool-if.fungi). No implicit fall-through. |
| Non-K3 `match` | Return from every arm. Finish with a `_ =>` arm that returns explicitly. [003](examples/golden/003-result-match.fungi) uses `_ => return Err("MODE")`. An unrecognised selector cannot grant access. |
| Typed K3 `Verdict` | Use [004](examples/golden/004-k3-check.fungi) for the three explicit `check` arms. `deny`, `ambig` and `if` must each exit. A positive arm still needs all applicable checks. |
| Expressions, calls and short circuits | Consume each typed result. Define success, missing evidence, failure and skipped operands. Propagate any checked arithmetic or conversion failure before using a value. No silent default. |
| Iteration, recursion and retries | Prove a finite bound and progress on every cycle. Cover zero iterations, normal completion, exhaustion and cancellation. [008](examples/golden/008-while-bool-guard.fungi) shows the return after the loop. Bound recursion depth and total work separately. |
| Waiting, callbacks and workers | Set a trusted deadline or work limit before dispatch. An independent supervisor must terminate the request if the callee cannot respond. Resolve completion versus cancellation once. Ignore late or duplicate results for authority. |
| Long-running services | Bound each request. Provide a reachable stop path, stop accepting work, settle or quarantine outstanding work and finish shutdown within a verified deadline. |
| State changes, cleanup and recovery | Define the next state and exit for each event, including failed cleanup. Release once on proof. Otherwise quarantine and keep the charge. Bound recovery itself. No retry of an indeterminate effect. |
| Traps, interruption and process loss | An outer owner records the unresolved outcome, withholds further effects and exits `-1`. If that owner also dies, the next owner must refuse reuse until it reconciles the protected record. |

- No `elseif`, `else if`, `elif` or disguised chains. Use exhaustive `match`
  for alternatives. Preserve evaluation order and effects. Stop the conversion
  if that cannot be proved.
- No `try`, `catch` or `throw`. Return typed results directly. No cached
  grant, cached fallback or default success. A named error such as `MODE`
  explains a known failure. A successful data return grants no authority.
- No `NULL` or `NaN`, including as placeholders. **UNKNOWN** (ambiguous,
  `ambig`) is the only uncertainty state. Reject malformed inputs at intake.
  Preserve missing, stale or ambiguous evidence as UNKNOWN. A proven
  violation is DENY. DENY dominates UNKNOWN in a conjunction of valid checks.
  Keep a known absence or a named error distinct from uncertainty.
- At enforcement, only a complete, fresh, applicable `+1` with independent
  authorisation can proceed. **Every other path exits K3 `-1` and withholds
  the operation**, including UNKNOWN. Record the evidence verdict, exit,
  reason and cleanup state without payloads. An exit is a logical result.
  A process status of zero can still carry `Err("MODE")`.
- Verify trits at each boundary. SLIDE uses signed wire `-1 / -128 / +1`
  for DENY / UNKNOWN / ALLOW. Internal `0` denotes UNKNOWN where specified.
  Lyth retains `-128` until the explicit SLIDE conversion. Reject bare wire
  zero. Keep the existing bounded, versioned legacy decoder isolated.
  For photonic input, require evidence for the encoding, validity, freshness
  and device profile. An unreadable or ambiguous signal gives UNKNOWN and
  exits `-1`. No physical photonic profile is qualified by these tests.

**Acceptance test for every stage.** Trace each entry to its possible exits
in source and after lowering. Check all control-flow edges, including cycles
and calls. Check supervisor behaviour separately at runtime. For each path
record the bound, result, evidence, effect count and final resource state.

- Delete a return, remove the wildcard, empty a nested arm, omit `ambig`,
  drop a failure result and inject each forbidden form in isolated tests.
- Remove loop progress, exhaust a retry budget, stall a dependency, race
  timeout against completion, stop a busy service, deliver a late result and
  fail cleanup or an audit write. Bound each test independently of the logic under
  test so a hang fails the test.
- Require the intended failure for every defect and normal completion on
  clean input. Prove one terminal result, zero unauthorised effects, no
  double release and no reuse after an uncertain outcome. A crash may
  leave the actual effect unknown. Never record that as confirmed success
  or confirmed absence.

### Evidence at the start

| Local revision | Checked on 21 December | Still open |
| --- | --- | --- |
| Galerina `46b547f3f8` | Four linked modules reproduced byte for byte. 211 focused checks and four owner tests passed. The owner tests caught all 30 deliberate changes. | Existing callers can bypass the single-allocation owner. All 11 golden records match, including 11 execution vectors across eight examples. The saved runner and runtime hashes differ from the current ones (320 runtime files versus 375). Example 004 has checker coverage only. |
| SLIDE `d16ddab1d6` | 46 focused checks passed, including local Int64 execution. | Five of 12 Galerina compatibility tests failed, three in V2-C and two in V2-D. The prerequisite check reports `authorityReleased: false`. |
| lyth-weaver `36db16ec2d` | K3, strand and scalar route checks passed and each detected its planted error. The repository type check passed. | Generation binding, the whole-request budget and independent verification of every claimed profile remain open. |

### October handover reconciled on 21 December

The 29 October checklist predates the 3 November handover, the 19 December
design decisions and prompt 08. Use the latest owner instructions for scope.
Git ancestry confirms the K3 merges in Galerina `fcf67d527` and SLIDE
`e2a0873`. Keep Step Z unchanged. The old merge and lock repair are history.

| Area | Fresh evidence | What still needs an exit test |
| --- | --- | --- |
| Galerina owner and arena | 95 tests passed across MR7, MR22, MR23 and the owner. For operations 0–6 the owner rejects replies 110 and 111. The arena quarantines an active allocation except for disposal, which remains terminal. | Follow every caller through refusal, cleanup and the receipt. A disposed state alone cannot prove a wipe. Verify that a raw UNKNOWN from the policy always withholds the effect. |
| SLIDE bounds | 165 tests passed across the three MEM-1 suites, 5.3, 5.5, invariant refusal and R16. The V2-F one-page maximum and checked-index tests already exist. | Exercise the actual compiler-to-executor route with a missing guard. Distinguish a guest bounds failure from an internal invariant refusal. Keep the five compatibility failures open. |
| Rust reference and lease records | 30 Rust CLI and trap checks passed. Another 27 SLIDE R17/R18 checks passed with the freshly built Rust lease checker enabled. | Correlate each refusal with its durable owner record. Check interruption before and after sync, duplicate delivery, a full journal and loss of the external checkpoint. |
| Linux custodian and wipe | On Ubuntu WSL2, the non-dumpable and zero core-limit test passed with arena support required. A separate explicit test observed 4,097 zero bytes before unmap. | Repeat on each intended target. Keep the failed second-reservation assertion separate from wipe evidence. |

These 319 focused checks include the four owner tests above. They cover
synthetic cases. The Rust reference requires Unix file descriptors and did
not build natively on Windows. The Linux checks used WSL2 kernel
`6.18.58.1-microsoft-standard-WSL2`. The production route to qualify is GIR
to SLIDE. The Rust command-line checkers independently compare results.
They cannot authorise a live operation.

### Order of work and evidence required to finish

1. **Review authority first.** Reconcile the [local RD-3579 review](architecture/rd-3579-k3-acl-review-2026-12-21.md)
   with the active caller. A missing grant in a complete, current, applicable
   and authoritative list is DENY. An unavailable or incomplete list is
   UNKNOWN. Replay both, a valid grant, and a grant without effect authority
   through the host. Require the correct evidence, exit and effect count.
2. **Agree on the contract and fix compatibility before Step Y.** Map the
   [twenty local checks](architecture/memory-completion-post-mr30-2026-12-21.md#local-lifecycle-mapping)
   by behaviour across LIVE, LEASED, RELEASED, QUARANTINED and EXHAUSTED.
   For each applicable case, record the producer, verifier, expected result
   and counterexample. Only fresh LIVE can start a new lease. An unknown
   class yields UNKNOWN and an exit of `-1`. Reconcile conflicting M and W
   numbers explicitly. Trace the five V2-C/D failures
   across Galerina and SLIDE, including Int32 minimum, missing or malformed
   slots and budget boundaries. Require all 12 to pass with the original
   refusal checks intact. Recheck #06 end to end. Refuse Int64 at i32-only
   boundaries.
3. **Prove ownership and the memory limit.** Use one trusted issuer for
   epoch, allocation ID and generation. Bind the handle, request, lease and
   receipt to that identity. SLIDE must independently check it. Lyth can
   return proof work or a typed refusal only. Deny stale, forged, concurrent,
   expired and exhausted leases. At the terminal generation, stop without wrap.

   On the tested WSL2 host, a second mapping succeeded at both the 12 KiB
   and 64 MiB limits. Touching one extra page in a disposable child caused
   `SIGBUS`. This earlier observation is specific to that host. Keep the
   failing Rust assertion visible. Test OS behaviour and application refusal
   separately.

   Before dispatch, verify page size and the effective budget. Round each
   mapping up with checked arithmetic. Atomically reserve the total across
   all participating workers and processes, counting pending, live and
   quarantined bytes once. Isolate or account for other users of the limit.
   If any input cannot be verified, exit `-1`. Race two requests for the last
   page. With two otherwise valid requests, require exactly one reservation
   and one refusal before dispatch. Verify backing in an isolated worker
   before handing it sensitive data. Use only synthetic data for qualification.
4. **Prove cleanup and restart.** Bind each copy and alias to a bounded
   operation. Require quiescence, wipe, readback, unmap and close before a
   single refund. For an unused reservation, require proof of non-exposure
   and resource release. Simulate cancellation during work, a stuck byte,
   crash, restart, journal loss, rollback and duplicate release. Keep uncertain
   resources charged and quarantined until independently reconciled. Protect
   the epoch issuer and journal checkpoint outside the mutable journal.
   Measure separate high-water marks for consumed handles, quarantine and
   total retention during churn. No silent eviction or reuse at capacity.
5. **Close parity and widths.** Replay identical versioned cases across the
   three repositories, an independent JavaScript reference and Rust/VOK for
   each supported profile. Compare results, reasons, allowed effects and
   post-operation state. Record unsupported paths as UNKNOWN. Keep MEM-R30
   F1/F2/F4 on the `.fungi` compiler path under the TypeScript freeze.
   Require the compiler and each consumer to refuse an undeclared clock
   effect, epoch zero and an invalid 64-bit high/low conversion. Check
   the command line, operation replies and signed narrowing separately.
   Only the 512 bounds cases in the owner grid used the Rust reference.
   Record which other cases lack an independent counterpart.
   Verify derived K3 operators and Int8/Int16/range checks after the lifetime
   and width boundaries. Exercise signed minimum, overflow, narrowing before
   store, wire conversion and invalid bitplanes. No inferred width or skipped
   runtime check.
6. **Review hardware and release evidence.** Address RD-3874, RD-3871 and
   RD-3875. Demonstrate copy custody, erasure and isolation for each claimed
   target. Reconcile historical WASM pins, signature failures, OS-specific
   tests, pending crash cases and the ignored Rust test. Retain failed and
   skipped cases in the record. Rerun S11 against the actual candidate.
   For each case keep the revision, platform, test, expected and observed
   results, refusal reason and reviewer. Use a synthetic `POST /auth/verify`
   rehearsal. Require an explicit owner decision before any real operation.

**Completion requires separate decisions.** Close a row only when the clean
case passes, the test rejects the planted defect for the expected reason and
the owners agree on the evidence. Step Y covers the compatibility path. Step Z
requires independent SLIDE execution and the applicable VOK admission
evidence for the exact subject. Keep RD-1413/1414/1415,
the real-credential outcome 106 (indeterminate), offline signing and remaining
owner decisions open. No deployment, certificate-based check removal or
production cutover follows from this plan.

## Memory R&D and paused memory work — 2026-12-19

Status sync only. It closes no RD, authorizes no implementation and does not
restart paused work. The dated history below stays intact, including the
2026-10-06 snapshot and the 2026-10-07 owner decision that `POST /auth/verify`
is the first protected operation. **RD-1413/1414/1415 stay HOLD /
NON_AUTHORIZING.**

### From the 2026-10-06 snapshot to the paused state

The roadmap was last updated on 2026-10-08. After that, memory work continued
through MEM-R11 to MEM-R30. `AI-RESTART/HANDOVER-20261103.md` records K3 merged
on 2026-10-30 and MEM-R30 (Int width, zero-trust and K3) completed on
2026-10-31: R30a shared declared-type marshal, R30b `FUNGI-INT-NARROW-001` K3
DENY before WASM, R30c SLIDE Int64 BigInt boundary refusal, and R30d the
`.fungi` Int64-to-Int32 narrowing rule (Galerina merge `d70af4349`). Phillip
paused the Work driver at 18:42 GMT on 2026-10-31; no code merges followed on
1–3 November. Galerina `main` was `bfa1ac1cc` (2026-12-12) and is now `f23c995c0` (committed HEAD as of 2026-12-20; subsequent December items below are local working-tree changes until committed). Its only
December changes are the owner-priority K3 review TODO below and defensive
paper drafts; no memory code changed after MEM-R30d.

The proposed next section from the 2026-10-31 grok.com R&D, **K3 derived
operators and native Int widths**, remains **PROPOSED, NOT APPROVED**. The
open owner questions, including F1/F2/F4 under the TS freeze, Int64 lowering
in SLIDE V2-C/V2-F, and when to unpause the Work driver, are listed in
`AI-RESTART/DESIGN-QA-20261103.md` section 11. Nothing in this section answers
them.

### Settled owner decisions — 2026-12-19 (GMT)

Phillip recorded these decisions on 2026-12-19 (GMT) after the review above.
They settle the pending items listed earlier in this section. They authorize
design direction only: no code was changed, no RD is closed, and the Work
driver stays paused. The earlier wording is kept as history.

1. **K3 derived operators and native Int widths — APPROVED**, on Phillip's
   condition that the design be proved mathematically. The proof was confirmed
   by Grok (Expert mode) at
   [grok.com/c/3fdb2627-d84f-4bca-a3c7-978dc151087b](https://grok.com/c/3fdb2627-d84f-4bca-a3c7-978dc151087b).
   - `XOR`, `XNOR`, `IMPLIES` and `exactly-one-of-N` are derived from
     `AND`/`OR`/`NOT` by exhaustive match on the 3 legal bytes (`0x01`,
     `0xFF`, `0x80`). No raw-byte arithmetic and no numerical `min`/`max` on
     raw bytes, because the signed byte order `-128 < -1 < +1` reverses the
     logical order `DENY < UNKNOWN < ALLOW`.
   - `XOR` and `XNOR`: both standard Boolean definitions agree on all 9 input
     pairs, and any `UNKNOWN` input yields `UNKNOWN`.
   - `IMPLIES` (`NOT(A) OR B`) has two fail-open edges:
     `IMPLIES(DENY, UNKNOWN) = ALLOW` and `IMPLIES(UNKNOWN, ALLOW) = ALLOW`.
     It is **barred from direct gate admission**. It may be used only inside
     policy composition whose final verdict still passes the fail-closed gate **and** a separate mandatory evidence-completeness gate (Audit #04: so `(UNKNOWN => ALLOW) OR DENY` can never bypass missing mandatory evidence).
   - `exactly-one-of-N` uses the Strong Kleene composition
     `OR_i (x_i AND AND_{j != i} NOT(x_j))`. It provably never returns
     `ALLOW` if any input is `UNKNOWN`, and it returns **DENY** on
     `(ALLOW, ALLOW, UNKNOWN)`, which is the sounder fail-closed zero-trust
     result rather than `UNKNOWN`.
   - Native `Int8`/`Int16`/`Int32`/`Int64` plus checked range types: a
     checked range type is stored in the next native width; out of range is
     `DENY`; unknown width or type is `UNKNOWN`; never wrap or truncate;
     explicit little-endian at boundaries; verdicts stay strictly disjoint
     from integers. Four boundary guards are mandatory:
     1. Negating signed two's-complement `-INT_MIN` maps to `DENY`, or to
        `UNKNOWN` if the width is uncertain.
     2. The range check runs **before** the store, using the exact source
        width.
     3. An unknown logical width at a boundary stays `UNKNOWN`.
     4. Verdicts and integers stay strictly disjoint, and comparisons are
        explicit logical comparisons, never raw-byte numerical `min`/`max`.
2. **Zero-trust path for MEM-R30-F1/F2/F4 and SLIDE Int64 lowering.**
   - **Disambiguation (Audit B4):** `MEM-R30-F1/F2/F4` (integer-width / narrowing follow-ups from MEM-R30) are distinct from historical `MEM-R28-F1/F2` (prior memory-lane findings). `MEM-R30-F1/F2/F4` **wait for the .fungi compiler path** (no new TS-freeze exceptions beyond the explicit register below).
   - SLIDE V2-C/V2-F Int64 lowering is done **before Step Y**. Until it is
     implemented, Int64 stays hard-refused at any i32-only stage.
3. **Zero-trust execution order and holds.**
   - The Work driver stays **paused** until Phillip explicitly says to
     unpause it.
   - Agreed order once unpaused:
     1. The RD-3579 owner-priority K3 ACL review ([docs/TODO.md](TODO.md),
        REVIEW PENDING).
     2. SLIDE V2-C/V2-F Int64 lowering (before Step Y), plus the December
        memory-safety, lifetime and width boundary checks.
     3. K3 derived operators and Int8/Int16/range types (approved in item 1).
     4. Hardware and custody threat notes (RD-3874, RD-3871, RD-3875), with
        any K3/trit performance claim gated on a measured typed or
        validity-bit baseline.
   - The pre-existing `gen-roadmap.mjs` drift stays unregenerated, and local
     commits stay unpushed, until Phillip explicitly asks.
4. **Core zero-trust, hardware-polite GPU governance — LOCAL / UNCOMMITTED / UNIT-TESTED IN
   PURE `.fungi` (no TS-freeze exception; not yet committed or production-integrated).**
   - Every GPU is governed as a bounded, untrusted accelerator controlled by
     pure `.fungi` WASM on the CPU, never as a free-running loop or trusted
     compute boundary.
   - **Hardware-longevity headroom (first-class invariant):** Galerina does not
     govern merely against hardware throttling. Policies must enforce an
     explicit thermal safety cushion (`minThermalMarginC >= 15 °C` below SKU
     slowdown/throttle temperature; e.g. hard pause `<= 68 °C` on an
     `83 °C`-throttle GPU), an early soft-taper threshold (e.g. `60 °C`,
     `>= 4 °C` taper band) that monotonically shrinks dispatch slices
     (`<= 20 ms`) and widens mandatory duty-cycle gaps (`>= 5 ms`),
     conservative power (`<= 65%` board TDP) and utilization (`<= 65%`) caps,
     a fixed VRAM committed-arena budget with desktop/system VRAM reserve,
     telemetry freshness timeouts, and independent CPU verification of every
     GPU candidate.
   - **Auditable open-standards compliance baseline:**
     - [ISO/IEC 21031:2024 — Green Software Foundation SCI](https://greensoftware.foundation/standards/sci/)
       (deterministic fixed-point energy per functional unit `R` and
       hardware-longevity envelope audit).
     - [NVIDIA NVSentinel / DCGM Thermal Margin](https://docs.nvidia.com/nvsentinel/runbooks/gpu-thermal-margin)
       (per-SKU slowdown temperature cushion and zero active throttle flags).
     - [BOINC Computing Preferences](https://github.com/BOINC/boinc/wiki/PrefsReference)
       (courteous desktop compute: duty-cycle gaps, non-worker CPU load
       reserve, desktop-in-use courtesy, and VRAM reserve).
   - **Core artifacts:**
     - Module: [packages/fungi/core/gpu-governance/gpu_governance.fungi](../packages/fungi/core/gpu-governance/gpu_governance.fungi)
     - Spec: [packages/fungi/core/gpu-governance/SPEC.md](../packages/fungi/core/gpu-governance/SPEC.md)
     - Live WASM & anti-vacuity mutant suite:
       [packages/fungi/core/gpu-governance/tests/gpu-governance.test.mjs](../packages/fungi/core/gpu-governance/tests/gpu-governance.test.mjs)

### Core passive zero-trust runtime invariants — 2026-12-20 (GMT)

Implemented locally (uncommitted, unit-tested; not yet committed or host-integrated) pure-`.fungi` core runtime invariants (`packages/fungi/core/runtime-invariants/`; zero TypeScript-freeze violations) so common developer-code failure modes become structurally impossible under Galerina's runtime:

1. **Immutable `JobSnapshot` tokens & split epochs (`ExternalEpoch` vs `LocalCursor`)** (`job_snapshot_epoch.fungi`): workers verify strictly against frozen dispatch snapshots (mutable `currentJob` reads are `DENY`); staleness checks accept only `ExternalEpoch` so rolling `LocalCursor` (`extraNonce`) never discards completed work.
2. **Structured worker scopes (`ScopedWorkerGroup`) & priority verification lanes** (`scoped_worker_group.fungi`): enforces strictly monotonic exit (`stopProducers -> awaitAllWorkers -> drainAndVerifyPending -> finalizeReceipt`) and lets verification lanes bypass compute-cooling sleeps and deadline exits.
3. **Mandatory K3 external-effect state machine (`Confirmed | Rejected | Unknown`)** (`k3_external_effect.fungi`): downgrades transport/post-call errors to `UNKNOWN`, routes reconciled confirmations through the single canonical confirmed-only persistence path, and bars false or unrecorded confirmations.
4. **Tagged clock/unit metric accumulators (`WallClockRate` vs `WorkerActiveRate`)** (`tagged_metric_clocks.fungi`): rejects mixed-denominator rate pairings (e.g. combined work / single-worker active ms) and computes combined rate over one monotonic wall clock.
5. **Shared `HardwareSupervisor` fault-cancellation tree** (`hardware_supervisor.fungi`): any latched K3 `FAULT` or escalated sensor-unknown condition broadcasts uniform cancellation across CPU, GPU, and I/O sibling workers.
6. **Runtime-owned receipt ledger & unbounded pause-reason histogram** (`receipt_ledger.fungi`): enforces mode-separated storage buckets (`dryRun` vs `liveSubmit`), target-hash redaction, submission accounting conservation, and zero pause-histogram eviction loss.
7. **Hash-bound test attestation gate (`verifyAttestationK3`) & `gpu-governance` integration** (`test_attestation_gate.fungi`): keeps dry-run runnable while failing closed to `DENY` in privileged live-submit mode without fresh, passing, source-and-kernel SHA-256 hash-matched test proof; composes directly with `gpu_governance.wasm`.

- **Core artifacts:**
  - Spec: [packages/fungi/core/runtime-invariants/SPEC.md](../packages/fungi/core/runtime-invariants/SPEC.md)
  - Pure `.fungi` modules: `packages/fungi/core/runtime-invariants/{job_snapshot_epoch,scoped_worker_group,k3_external_effect,tagged_metric_clocks,hardware_supervisor,receipt_ledger,test_attestation_gate}.fungi`
  - Live WASM & anti-vacuity mutant suite: [packages/fungi/core/runtime-invariants/tests/runtime-invariants.test.mjs](../packages/fungi/core/runtime-invariants/tests/runtime-invariants.test.mjs)

### Core passive compute-pacing primitives — 2026-12-20 (GMT)

Implemented locally (uncommitted, unit-tested; not yet committed or host-integrated) pure-`.fungi` core compute-pacing primitives (`packages/fungi/core/compute-pacing/`; zero TypeScript-freeze violations) addressing the `D:\Bitcoinmining-5` live hour where only 3.40% of wall time was spent in CPU batches (fixed 50 ms cool-CPU sleep, tiny ~4.7 ms batches, per-batch synchronous sensor/RPC I/O). Target: 70–85% active duty inside allocated worker threads while total system CPU stays within the 45–50% polite desktop ceiling:

1. **Decoupled async epoch & thermal snapshot reader** (`async_epoch_thermal.fungi`): background supervisor polls tip + sensors every nominal 250..500 ms with bounded snapshot TTL; workers read in-memory snapshots and fail closed on expiry, stale tip, or non-ALLOW thermal verdict.
2. **Time-budgeted slice planner** (`time_budget_slice.fungi`): sizes batches toward CPU 50..100 ms / GPU <= 20 ms windows, clamps upward growth to +25%, backs off immediately above max slice, and validates per-batch overhead <= 2% (CPU).
3. **Three-zone zero-sleep-when-cool thermal controller** (`thermal_taper_controller.fungi`): 0 ms sleep in the green zone (< 65 °C), proportional taper in 65..74 °C, fail-closed pause at >= 75 °C or hysteresis hold above 70 °C; `effectiveTempC = max(raw, filtered)` so a smoothed filter can only add cooling.
4. **Thread-quota & OS-headroom politeness planner** (`thread_quota_politeness.fungi`): allocates worker threads within `targetSystemCpuPct <= 50` and `minFreeThreads >= 1` at 70..85% worker duty, rejecting impolite allocations.
5. **Control-plane / hot-kernel chunking guard** (`kernel_chunk_guard.fungi`): bounds contiguous SIMD/GPU chunks, keeps control-plane overhead <= 1%, and composes with async snapshot, thermal taper, `gpu-governance`, and `runtime-invariants` under Strong Kleene fail-closed conjunction.

- **Core artifacts:**
  - Spec: [packages/fungi/core/compute-pacing/SPEC.md](../packages/fungi/core/compute-pacing/SPEC.md)
  - Pure `.fungi` modules: `packages/fungi/core/compute-pacing/{async_epoch_thermal,time_budget_slice,thermal_taper_controller,thread_quota_politeness,kernel_chunk_guard}.fungi`
  - Live WASM & anti-vacuity mutant suite: [packages/fungi/core/compute-pacing/tests/compute-pacing.test.mjs](../packages/fungi/core/compute-pacing/tests/compute-pacing.test.mjs)

Host integration update — 2026-12-23: the Fungi K3 dispatch-budget and worker-coordination policies are pinned and used by the passive supervisor. Reviewed tensor, vector, crypto, compression, native, raw-WASM and governed-WASM CLI routes use bounded passive admission; every developer CLI compiler child command (`check`, `build`, `run`, `serve`, reports, security check and route generation) uses a renewable CPU session and terminates on refusal or cancellation. Package-root compiler `run()` now executes in a terminable worker under the same supervisor, and each public `serve()` handler routes through that entry. Internal `runCore()` is used only inside the already-supervised governed worker. Normal compiler and runtime-WASM package roots withhold direct interpreter and raw-WASM invocation APIs; tests use a repository-only internal harness. The refreshed audit passes 64 policy/evidence/static checks, 22 supervisor lifecycle checks, 4 CLI process checks and 5 compiler API checks (95 total). Coverage tests include allow, refusal and cancellation. A static guard confirms no direct in-repository production caller of the separate `createGovernedRuntimeExecutor` seam; external package consumers remain unproved. Production coverage is not complete: this machine has no trusted CPU evidence service/key enrolled, caller-provided crypto callbacks are explicitly refused until a safe cancellable worker contract exists, server preflight/listener startup remains on the host thread, machine-wide accounting is unproved, the separate governed runtime WASM seam has no passive worker integration, and Lyth-Weaver production scheduling is not connected. Do not treat the quota hint or laboratory scheduler as dispatch authority.

### Local commit reconciliation — 2026-12-21 (GMT)

Status sync only. It closes no RD, authorizes no deployment, and does not flip Step Z. Paragraphs above that say a module is uncommitted are the 2026-12-20 snapshot and stay in place. The ISO/IEC 21031 bullet in the GPU-governance snapshot is not a current compliance claim: the code audits operational energy per functional unit only.

Local Galerina `main`, held unpushed:

- `688e76725` — Review 1 passive-offload, i32-range-checker, live benchmark, and Phase 28 `v128` kernels.
- `4ee77035c` — ISO/IEC 21031 label withdrawn from `gpu-governance`; passive ALLOW requires full-output exact verification.
- `b8fe57cdc` — GPU admission requires `temp < min(75 °C, slowdown − 15 °C)`; slowdown `40..48 °C` selects no GPU tier; `spotCheckCount` must equal `comparedCount`. `passive_offload.wasm` at this commit is `2,091 B`, SHA-256 `072b2701179b3fbb7ce5b43e69e90e3a27b7a67ee8c209d4f452ac11bd5bc8c9`.
- A4-Galerina — `packages/fungi/core/k3-derived-ops/` plus `docs/architecture/k3-derived-ops-proof-2026-12-21.md`. Bare Kleene `IMPLIES` is not an admission result. The evidence-completeness gate withholds ALLOW when evidence is missing and does not lift UNKNOWN.

Already completed locally by Grok Bot, not touched in the A4-Galerina row: SLIDE `d16ddab`, lyth-weaver `36db16e`, ZTF-Knowledge-Bases `9f4ae70ee`.

DEPLOYMENT HOLD and Step Z flip flags are unchanged.

### Authoritative TS-Freeze Exception Register (2026-12-20)

| Date (GMT) | Owner Auth | Scope | Status |
|---|---|---|---|
| 2026-12-19 | `t1194s5790` | `packages-ts/galerina-core-compiler/src/{i32-range-checker.ts,type-checker.ts,wat-emitter.ts,wat-emitter-binary.ts,index.ts}` — K3 i32 interval/range overflow checker & WASM trap-reason register | Local / uncommitted / tested |
| 2026-12-20 | `t1285u` | `galerina.mjs`, `packages-ts/galerina-core-compiler/src/{invariant-discharge.ts,i32-range-checker.ts,type-checker.ts,wat-emitter.ts,wat-emitter-binary.ts,fix-edit.ts}` — Independent Audit quick fixes (#01, #02, #03, #07, #08, #09, #12, #16) | Local / uncommitted / tested |

### Rattle-derived compiler, verification, and speed roadmap — 2026-12-20 (GMT)

Phillip approved pulling these items from the read-only `D:\rattle` vs. Galerina
audit into the Galerina roadmap on 2026-12-20 (GMT). Status: **APPROVED FOR
ROADMAP — DESIGN DIRECTION ONLY** (no code changed, no new TS-freeze exceptions,
Work driver stays paused, local commits stay unpushed).

1. **AI ergonomics (`--only <flow>` + witness stubs).**
   - Add a per-flow `--only <flow-prefix>` fast check loop in `cli.ts` so
     agents editing one `.fungi` flow get sub-second diagnostics and
     proof-obligation output for that flow alone.
   - When `i32-range-checker.ts`, `invariant-discharge.ts`, or
     `governance-verifier.ts` returns `UNKNOWN (0)`, print minimal in-scope
     facts (interval bounds, taint/capability state) and a copy-pasteable
     `require` / `ensure` witness stub (`requirement-diagnostics.ts`).
2. **Math-based error finding — untrusted solver + tiny trusted checker.**
   - Keep `.fungi`'s single-language surface (no cubical type theory) and plug
     an untrusted math solver paired with a tiny, independent certificate
     re-checker into Galerina's single oracle (`invariant-discharge.ts`).
   - Extend `i32-range-checker.ts` with branch-sensitive interval narrowing
     (`if x < N`), polynomial relational linear constraints (difference-bound
     matrices / `omega`-lite), and congruence closure across `let` bindings and
     pure flows.
   - Generalize `verified-loop-envelope.ts` beyond its hardcoded single loop
     shape to symbolic induction (`0 <= init`, `step > 0`, `i < len(arr)`,
     non-mutated length).
   - Preserve strict K3 fail-closed semantics: `+1` (proven safe with
     checkable certificate), `-1` (compile error), `0` (`UNKNOWN` keeps the
     runtime guard intact). Single-oracle discipline prevents two-oracle drift.
3. **Speed upgrades and new architectural concepts.**
   - **Proof-carrying gate elision:** Elide `ensure`, bounds, and `i32`
     overflow traps from emitted WASM/native hot loops *only* when
     `invariant-discharge.ts` proves `+1`; `UNKNOWN (0)` always keeps the
     runtime trap.
   - **Untrusted-heuristic + verified-gate split:** Allow fast native, SIMD,
     or GPU search/compute heuristics to run unverified (zero proof overhead)
     while forcing every output through a small, formally checked `.fungi` K3
     validator gate on the CPU (`governance-verifier.ts`, `gpu-plan.ts`,
     `security-gate.ts`).
   - **GIR optimizations & incremental builds:** Add GIR scalar replacement
     (`split`/`promote` of non-escaping small records into WASM locals) and
     dense K3/enum `br_table` lowering (`wat-emitter-binary.ts`), generalize
     `soa-arena.ts` into reusable flat typed-array scratch pools, and hash only
     exported flow signatures plus inlineable pure bodies in
     `checked-module-snapshot.ts` so body-only edits skip downstream rebuilds.
   - **Reference-twin conformance testing:** Support differential verification
     of optimized `.fungi` flows against a small, readable reference flow under
     one shared contract (`test-generator.ts`, `stage-b-parity.ts`).
4. **Suggested execution order.**
   - **P1 (High):** K3 interval + relational linear solver (`omega`-lite /
     branch narrowing) with certificate re-checker and proof-carrying gate
     elision in `invariant-discharge.ts` / `i32-range-checker.ts` /
     `verified-loop-envelope.ts`; formalize the untrusted-heuristic +
     verified-gate split in `governance-verifier.ts` / `gpu-plan.ts` /
     `security-gate.ts`.
   - **P2 (Medium):** `--only <flow>` fast check loop and copy-paste witness
     stubs (`cli.ts`, `requirement-diagnostics.ts`); GIR scalar replacement,
     dense `br_table` lowering, flat SoA scratch pools, and export
     fingerprinting (`wat-emitter-binary.ts`, `soa-arena.ts`,
     `checked-module-snapshot.ts`).
   - **P3 (Low):** Reference-twin differential conformance testing
     (`test-generator.ts`, `stage-b-parity.ts`).
Bounded follow-up: Slice 19 (`228b014f22a65e297f3a4b86179dd4ab53006d39`) implements a standalone difference-constraint checker for part of P1; see the Slice 19 record above. No compiler runtime check is removed.

Bounded follow-up: Slice 20 (`75130ae1ea65e4ff93a6314b2d4a0bc66e4507bb`) implements a standalone symbolic loop-induction checker for part of P1; see the Slice 20 record above. No compiler runtime check is removed.

Bounded follow-up: Slice 21 (`e5413e269dbdc503daaacc7279c2cd2f2bdf47ad`) implements a standalone congruence-closure checker for part of P1; see the Slice 21 record above. No compiler runtime check is removed.

Bounded follow-up: Slice 22 (`4347922af3b3614029466811d3faf67f284c7c86`) implements a standalone branch-sensitive interval narrowing checker for part of P1; see the Slice 22 record above. No compiler runtime check is removed.

Bounded follow-up: Slice 23 (`bd6efe763e2824821002627e4d403a72144c5379`) implements a standalone general linear integer constraint checker for part of P1; see the Slice 23 record above. No compiler runtime check is removed.

Bounded follow-up: Slice 24 (`3582561c2a16a9d3c93c5809241a741e69d27944`) implements a standalone verified CPU gate for untrusted heuristic search and compute results for part of P1; see the Slice 24 record above. No compiler runtime check is removed.

Bounded follow-up: Slice 25 (`0896f55b21ee301f9a8b1de32aa80c15348d0e02`) implements a standalone checker for proof-carrying ensure, bounds and overflow guard certificates for part of P1; see the Slice 25 record above. No compiler runtime check is removed.

Bounded follow-up: Slice 26 (`a22487c7e6fc27f3697e6e6c8b5c86bb8678309a`) implements standalone prefix-selected checks and minimal witness diagnostics for part of P2; see the Slice 26 record above. No compiler runtime check is removed.

Bounded follow-up: Slice 27 (`80570e70b97f579347e1d0253d624a9f0cfd9ef3`) implements a standalone verified GIR scalar-replacement checker for part of P2; see the Slice 27 record above. No compiler runtime check is removed.

Bounded follow-up: Slice 28 (`22b2528dd89131d2b9910bd5afc7ced04b33687f`) implements a standalone verified dense K3/enum `br_table` lowering checker for part of P2; see the Slice 28 record above. No compiler runtime check is removed.

Bounded follow-up: Slice 29 (`1cb26882fec32f7ee0822b21add2ccca6ba2d576`) implements a standalone verified reusable flat SoA scratch pool checker for part of P2; see the Slice 29 record above. No compiler runtime check is removed.

Bounded follow-up: Slice 30 (`66879e326ace19c9724f3d5c7ca567b43b8ffc7c`) implements a standalone verified export fingerprint checker for incremental builds for part of P2; see the Slice 30 record above. No compiler runtime check is removed.

Bounded follow-up: Slice 31 (`dc1cf1871043a03a2b1f4829f669175604629b3d`) implements a standalone verified reference-twin differential conformance checker for part of P3; see the Slice 31 record above. No compiler runtime check is removed.

5. **Zero-trust guardrails (Rattle anti-patterns explicitly barred).**
   - Never add an `--unproved` mode that makes safe `.fungi` code
     memory-unsafe or strips unverified runtime guards.
   - Never install cached or prechecked artifacts untyped without
     cryptographic content-hash and policy-version verification.
   - Never allow silent wildcard variable bindings for unknown or misspelled
     constants/variants in contracts or requirements.
   - Never gate soundness-critical checks behind `debug_assert!` or dev-only
     flags.
   - Never allow shared mutable worker scratch tables to cause
     non-deterministic emitted binaries.
   - Never assume CPU ISA extensions (AVX2/AVX-512) without explicit runtime
     feature gating.

### Linked Galerina TODO — Owner-priority K3 review, 2026-12-12

[docs/TODO.md](TODO.md) opens with the owner-priority K3 review referencing
**RD-3579**. It is the only Galerina TODO that cites an RD numbered RD-2301
or later; the KB `research/RD-TODO-MAP.md` agrees.

- A requested grant absent from a complete, current, authoritative ACL
  applicable to that request is **DENY**. Unavailable or incomplete
  entitlement evidence is **UNKNOWN**. Both withhold an effect, but
  `DENY AND UNKNOWN = DENY` while `UNKNOWN AND UNKNOWN = UNKNOWN`.
- **Status: REVIEW PENDING.** Current Galerina implementation behavior and
  affected paths remain **UNVERIFIED**. The item requests a review and records
  no runtime fix or production clearance.
- RD-3579 itself demonstrates, on a bounded fixture, that a record of an
  operation is not a grant to perform it. Its paper verdict is
  *corroboration only*, against a baseline of a grant with a separate validity
  bit. It does not show how Galerina's evaluator behaves today.

### December 2026 memory-related R&D (KB, private, NON_AUTHORIZING)

These are documentary reviews of external sources. None measured Galerina,
SLIDE or VOK, and none changes an owner decision.

- **Memory safety, leaks, allocators, forensics — RD-2360–RD-2418
  (2026-12-04).** Clearing one pointer does not clear a second alias
  (RD-2378). A pointer retained by a job past an arena reset invalidates the
  lifetime argument (RD-2379). An input-dependent index can compile in safe
  Rust and still trigger a bounds panic (RD-2386). A stale reference stays
  invalid whichever free block the allocator returns (RD-2389). Reachability
  alone misclassifies leaks: an intentional process cache stays reachable,
  while a forgotten callback retains unwanted data (RD-2363). Summed RSS can
  count shared read-only pages more than once (RD-2415). Eight bits hold 256
  distinct values with maximum 255 (RD-2396). Memory-forensics sources are
  RD-2393, RD-2394, RD-2406 and RD-2412.
- **Linux memory, pointers, pointer authentication — RD-2455–RD-2476
  (2026-12-05).** Reading a readable pointer slot and establishing that its
  destination is writable are separate obligations; indirection alone gives
  no write permission (RD-2467). Successful pointer authentication does not
  show the object is the expected object (RD-2470). Writing the pointed-to
  value and replacing the caller's pointer are separate effects (RD-2476).
  `dirty_expire` is eligibility for writeback, not a persistence deadline
  (RD-2461).
- **Ternary logic versus K3 — RD-2496–RD-2501 (2026-12-06).** Unary cyclic
  shifts differ from K3 NOT (RD-2499). Six ternary priority operators are min
  in their own total orders, distinct from K3 semantics (RD-2500). Ternary
  expansions of reals are not K3 verdicts (RD-2497).
- **Pointers, heap, lifetime, compaction — RD-2564–RD-2598 (2026-12-08).**
  Keeping a second pointer before `free` does not keep later reads valid;
  `free` deallocates without erasing (RD-2577). Hold the `realloc` result in a
  temporary and keep the original on failure (RD-2588). A successful
  `realloc` may return the same address, yet old aliases still expire
  (RD-2589, RD-2598). Setting a pointer to null does not free its target
  (RD-2592). After in-place compaction an address can still be valid storage
  while naming the wrong logical record (RD-2598). A control-table X is a
  don't-care, not a third truth value (RD-2578).
- **Memory hierarchy and cache — RD-3480–RD-3532 (2026-12-11).** Discarding
  carry-out differs from discarding the result sign bit, and a 64-bit target
  label does not prove an aligned or in-bounds 64-bit load (RD-3485). Miss
  classification needs a same-capacity fully associative reference before
  calling evictions conflicts (RD-3497).
- **Number systems, width, floating point — RD-3664–RD-3677 (2026-12-14).**
  Leading zeros can be material to an external width contract (RD-3666). The
  sign of a widened trial must be available before narrowing (RD-3671). NaN
  is a numeric encoding; substituting UNKNOWN for NaN changes the contract
  (RD-3675). An inconsistent base is inconsistency, not missing evidence
  (RD-3677). Each is *corroboration only*, with no superior K3 cost or
  behavior over a tagged result or a Boolean with a validity bit.
- **Secret-sharing custody — RD-3804–RD-3812 (2026-12-17).** RD-3804 asks
  whether conjunction keeps missing custody distinct from a proved mismatch
  and records *no arithmetic gain*; a typed baseline can reject mixed batches
  before interpolation. RD-3805 notes published COBRA throughput gives no
  trit performance result.
- **t23 batch — RD-3840–RD-3901 (2026-12-19).** RD-3841 verifies that two
  complementary qutrit measurements score at most 8/3, not the naive 4; the
  global proof is unverified without its certificate. RD-3874 surveys
  backside near-infrared optical side channels, including single-snapshot
  laser logic state imaging against 5-share Boolean-masked AES. RD-3869
  (leakage-resilient secret sharing) and RD-3871 (secret-sharing ceremonies)
  bear on key custody. RD-3875 verifies verifiable secret sharing with the
  `n = 3t+1` separation. RD-3878 covers optical eavesdropping through walls.
  RD-3891's cryogenic side-channel, PUF and Trojan results are
  **simulation-only** (JoSIM/MATLAB). RD-3898's claim that a processor can
  read 10 m-distant optical memory with no latency is **refuted**: a 20 m
  fiber round trip alone takes at least 98 ns.

**Null and negative results preserved.** Across these intakes, no measured
K3 or trit compute advantage over an ordinary typed result or validity-bit
baseline was established; assignment-count ratios are not speedups. No source
here supplies an implementation, ABI, wire codec or speed result for Galerina.

### Implications for memory work once unpaused

Nothing below is scheduled. The Work driver stays paused until Phillip says
otherwise.

Already decided or recorded, unchanged:

- RD-1413/1414/1415 remain HOLD / NON_AUTHORIZING; `POST /auth/verify` remains
  the owner-selected first protected operation.
- MEM-R30a–d are merged; the RD-3579 K3 review is owner-prioritized and
  pending.

Settled by Phillip on 2026-12-19 (GMT); see "Settled owner decisions" above:

- K3 derived operators and native Int widths: approved, subject to the
  mathematical proof and the four boundary guards.
- F1, F2 and F4: wait for the .fungi compiler path; no new TS-freeze
  exceptions. SLIDE V2-C/V2-F Int64 lowering: before Step Y.
- Work driver: stays paused until Phillip says to unpause. Agreed order once
  unpaused starts with the RD-3579 review.

Candidate review items suggested by the December R&D, for owner triage only:

1. RD-3579 review: separate cases for a known absent grant, an
   unavailable/incomplete ACL and a valid grant, plus the control that maps
   both negative cases to UNKNOWN.
2. Lifetime and alias checks for memory units: aliases after `free` or
   `realloc`, pointers kept past arena reset or compaction, and null
   assignment mistaken for release (RD-2378, RD-2379, RD-2577, RD-2588,
   RD-2589, RD-2592, RD-2598).
3. Width and narrowing boundaries: sign available before narrowing, width
   contracts including leading zeros, carry versus sign, and NaN kept apart
   from UNKNOWN (RD-2396, RD-3485, RD-3666, RD-3671, RD-3675). Native-width
   work follows the derived-operators and native Int widths design that
   Phillip approved on 2026-12-19 (GMT), including its four boundary guards.
4. Hardware and custody threat notes: backside optical side channels, optical
   eavesdropping, and secret-sharing ceremony and leakage assumptions
   (RD-3869, RD-3871, RD-3874, RD-3875, RD-3878). These inform the
   confidential-runtime boundary; they are not implementation evidence.
5. Keep any K3/trit benefit claim gated on a comparison against the typed or
   validity-bit baseline, since none was measured.

## Fungi-first memory review snapshot — 2026-10-06

At review pin `e26b1e3ea084a1439a4c939edaa29357892a132f`, initial Astra and
Grok.com reviews plus Astra's Grok.com-only delta adjudication are complete.
Grok-Bot's matching reply is now received and hash-verified, but its new claims
await source checking and independent Astra adjudication. The existing SuperGrok
follow-up remains pending; do not repeat already delivered assignments.

Next milestone: finish that bounded review and separate implementation work,
missing loaded-runtime/host evidence and genuine owner decisions. This is not a
release milestone: **RD-1413/1414/1415 stay HOLD / NON_AUTHORIZING**. Fungi can
define stronger semantics than the TypeScript bootstrap; implementation and
end-to-end evidence must establish them. Keep the dated history below intact.

Current actions are in [TODO](TODO.md#current-memory-review-checkpoint--2026-10-07)
and the [review checkpoint](reports/rd1413-1415-fungi-first-review-checkpoint-20261006.md).

### Owner decision update — 2026-10-07

Phillip fixed `POST /auth/verify` as the first protected operation; webhook HMAC
is a separate later candidate. This supersedes the historical `/secure` route
selection in the checkpoint below and does not make `/auth/verify` a live
protected operation: its current example remains fixture-backed and its Deno
adapter returns 503. The first slice uses a controlled provider and sink only;
no live protected data or deployment is authorized. The owner's authority,
trust-boundary, output, provisional-limit and retention answers are recorded in
the [current TODO checkpoint](TODO.md).
RD-1413/1414/1415 remain unresolved pending source-mapped criteria and composed
compiler/runtime/FFI/host/provider/sink evidence plus independent adjudication.

## Memory-security dependency checkpoint — 2026-09-28

Historical route selection: the `/secure` choice and the statements below that
call `/auth/verify` unselected were superseded by Phillip's 2026-10-07 owner
decision at the top of this roadmap. The implementation and evidence gaps below
remain relevant; do not treat the old route choice as current direction.

The former RD-1296 combined memory programme was split, not solved. Product
adoption now has three ordered boundaries: RD-1413 governed incoming access,
RD-1414 transient ownership and cleanup, then RD-1415 authorized output and
live release. The KB owners accept bounded isolated/synthetic evidence; this
checkout did not yet contain a wired real protected application operation.
This 2026-09-28 snapshot records the then-selected governed `/secure` route and
the then-separate `/auth/verify` login fixture. Phillip superseded that route
choice on 2026-10-07 with `POST /auth/verify`; see the current owner-decision
update above. The snapshot's implementation findings remain historical leads,
not current-source proof: recheck caller/object-version/provider/key-owner,
recipient, and operation wiring at the present source head before relying on
them.
The four explicit product holds are in [docs/TODO.md](TODO.md). Do not infer
integration from an AGENTS candidate packet or turn the original guest-byte
Wasm obligations into a host-only PASS without an explicit disposition.

The next core checkpoint is one source-bound application request with a real
caller/grant/provider and permitted recipient, followed by product package
cleanup, release-sink and recovery checks, and an independent security review
of the same issued-source route. A separate SuperGrok follow-on produced
isolated package tests **7/7** and **3/3** and a fixture release test **7/7**;
Codex's extra RD-1414 replay was **4/5**, because the pin test targets a
nonexistent path. A later isolated correction gave **2/2** corrected-pin and
**3/3** baseline/candidate discriminator checks, with focused SecretGate
**7/7** and GCM **3/3** replay; it did not make the original 4/5 packet green
or prove a fresh full-package build from pinned source. The original
ANSWER/manifest count disagreement is retained in the private RD owners, not
converted into a product PASS. Grok-Bot's transcript queue is separate. A
public loopback red control on the loaded API
adapter observed duplicate object/version query keys returning 200 and reaching
the handler with the later value; the emitted `dist` is ignored, so this is not
a source-bound protected-route test. A separate isolated source-copied adapter
candidate passed an independent 10/10 replay: repeated decoded keys return 400
before its public fixture handler, while wrong-module controls remain last-wins.
That candidate is not integrated. Its full compiler-input and actual loaded
dependency graphs remain unproved, generic duplicate refusal changes unrelated
public-query behavior, and the real protected route is still absent. RD-1413
requires refusal before provider entry on that route. The ledger's
memory-security gate records this HOLD.
Existing release, SLIDE/VOK, signing and corpus gates remain independent.
This text is a roadmap locator, not a regenerated SVG or production receipt.
The owner has since selected a V1 zero-trust threat boundary that does not
trust the outer host kernel or hypervisor. An attested confidential VM can put
that outer host outside the guest-memory trust boundary, but the guest kernel,
measured boot chain, firmware, and TEE implementation remain trusted unless a
separate enclave boundary is selected. The required attested runtime and its
supported host profiles are not implemented or approved yet. The durable
decision and remaining owner choices are recorded in
[`docs/TODO.md`](TODO.md).
The owner has set Amazon Linux as the primary deployment target and requires
the application to run on Windows 10. The owner has now selected remote-only
protected use from Windows 10: Windows 10 and WSL may be non-secret clients but
must refuse local protected execution and never fall back to ordinary memory.
The exact Amazon Linux release and separately attested runtime profile remain
to be selected and evidenced; until then, protected execution is unavailable on
all hosts. The confidential client channel, grant, recipient, and durable
release/recovery checks must also pass before provider entry.

### 2026-10-05 Astra confidential-runtime feasibility checkpoint

Astra's source-bound review rates the coupled design **PARTIAL / HOLD**. A
Fungi-owned resource model compiled to Wasm inside an approved measured
confidential VM is a plausible V1 candidate; full native-backend delivery and
self-hosting are not prerequisites. The current WAT path is not that boundary:
it exports ordinary linear memory, and host runtime helpers can read or
snapshot it. A protected ABI must keep plaintext inside the measured boundary,
prevent import/export escape, and bind attestation and key release to the exact
profile. No deployment profile or production runtime is yet verified.

Next: define the actual operation and parties; implement/test Fungi lease
ownership through checking and lowering; add a versioned non-exporting protected
ABI; bind authorization/provider/revocation and recipient sealing; then run the
same loaded route plus cleanup/recovery attacks on every approved profile. A
small isolated `.fungi` policy/state conversion in WSL is useful to characterize
compiler support and generated behavior, but WSL is not confidential-memory
evidence. See the ordered proof plan in [docs/TODO.md](TODO.md). No RD product
hold is closed by this review.

Owner boundary clarified 2026-10-05: TypeScript must not decide authorization
or secrets in the protected production path. A minimal TypeScript adapter may
load/invoke Fungi and transport ciphertext/opaque references/results, but may
not receive plaintext or convert host presence flags into authority. The
existing presence-fold `.fungi` twin is not the secret owner and must not be
switched in as a superficial cutover. Runtime/ABI and secret-bearing ingress
must be wired first; the RD holds remain unchanged. Full decision and ordering
are in [docs/TODO.md](TODO.md#owner-decision--production-fungi-boundary--2026-10-05).

### 2026-10-04 provider-presence validation — narrow candidate hardening

`packages-ts/galerina-framework-app-kernel/src/secret-gate.ts` now admits a
required secret only when the runtime `SecretsProvider.has()` result is the
literal boolean `true`; TypeScript's declared return type is not runtime
validation for a supplied provider. The regression in
`packages-ts/galerina-framework-app-kernel/tests/secret-gate.test.mjs` exercises
the kernel refusal path for `null`, `NaN`, numbers, strings, and boxed booleans,
and confirms dispatch does not occur. This closes only the malformed-presence
truthiness gap. A separate regression first reproduced and then closed the
kernel-controlled gap where the async idempotency claim could yield after the
initial secret admission: required secrets are now re-admitted synchronously
before handler dispatch. This does not provide an atomic lease through handler
use, prevent a handler from delaying secret access, or make the TypeScript
provider a protected Linux arena. The TS kernel remains the executing gate; no
Fungi-owned secret bytes, Linux arena, complete cleanup, Signet-bound ingress,
or authorized release is established, and no RD-1413–1415 or composed-adoption
hold changes.
The app-kernel suite still has signature-refusal assertions in
`packages-ts/galerina-framework-app-kernel/tests/fuse-compose.test.mjs` that
currently fail earlier on the required-revocation refusal.

### 2026-10-04 RD-0365 host-custody seam recheck

`hardening-residency.ts` has the RD-0365 custody ladder and a fail-closed
`evaluateKeyCustody` seam: elevated rungs require a declared profile, exact
attestation shape, host/rung match, current time window, and an injected
verifier returning literal `true`. This is not live TPM/HSM enforcement: no
production call site for the evaluator was found, the `register_pinned` profile
is explicitly hypothetical, and the focused test's verifier is synthetic. The
focused custody test now imports only its owning module and passes **14/14**;
the package build still fails on unresolved workspace exports and missing
`@galerina/data-json`, so this result is not a fresh package-build receipt.
RD-0365 remains open for an implemented, platform-owned verifier and
source-bound host/key identity evidence. This does not close or upgrade any
RD-1413–1415 gate.

### 2026-10-05 SecretGate provider-callback ordering recheck

A fresh probe of the dirty TypeScript `SecretGate` candidate found an
additional post-refusal dispatch ordering: a provider can invoke the callback
synchronously, causing the handler to run, and then return a rejected
thenable. The gate currently accepts the callback before it can inspect that
runtime return; its declared `void` type does not constrain JavaScript
behavior. The already-recorded skipped/late-callback case also confirms that a
saved callback can reach the handler after refusal. This is a candidate seam
defect, not evidence of a production provider or real secret release.

The proposed narrow TypeScript hardening is a two-phase callback: stage the
candidate secret view without invoking the handler, close the callback window
when the provider returns, validate exactly one synchronous invocation and a
literal `undefined` return, then dispatch; otherwise wipe the staged view and
refuse. This proposal has not been implemented or approved. Even if
implemented, it cannot constrain provider-owned copies, asynchronous work
scheduled by a handler, garbage-collector residue, or establish Fungi ownership
of secret bytes. Revisit the source-pinned probe and review in
`docs/TODO.md`; no RD-1413–1415 product hold changes.

An Astra source cross-review and two further read-only probes exposed adjacent
candidate gaps not covered by that proposal alone: provider code can catch the
callback's thrown refusal and let the kernel return success, and a captured
request `getSecret` accessor can acquire after the response has completed.
The minimum candidate contract therefore also needs an irreversible
per-invocation failure latch and request-capability retirement on every
terminal outcome. Existing focused tests pass 24/24 but do not test these two
cases. The observed runtime results used existing `dist` outputs whose
source/build provenance is not established; they are candidate observations,
not product evidence. The review also reconfirmed that a post-claim refusal can
consume the idempotency key; that finding is already present in the TODO and
was reviewed separately by SuperGrok. The candidate design remains
unapproved/unimplemented, and all product holds remain unchanged.

Astra's 2026-10-05 adjudication of the subsequent Grok.com answer confirms both
candidate findings and narrows the design: the provider callback only stages;
consumer entry follows clean provider completion, one accepted callback,
literal `undefined`, no irreversible failure latch, and a live request
capability. Retire that capability before response encoding/audit/publication,
not merely after `handle()` returns. Keep deadline-abort semantics separate;
the inspected API has no transport cancellation input. See the detailed
assertion distinctions in `docs/TODO.md`. This is advisory only: source-to-dist
provenance remains unknown, no implementation was approved, and product holds
remain unchanged.

Fresh 2026-10-05 source-build check: app-kernel `npm run build` succeeded; the
focused SecretGate/security-closure tests passed 24/24; both candidate findings
then reproduced on the freshly built outputs with the same pinned source/dist
hashes. The earlier old-dist provenance caveat applies to the earlier probes;
this run ties the two reproduced behaviors to the current dirty TypeScript
build, not to a deployed route or product runtime. No fix was made, and the
coupled RD holds remain open.

Independent Astra adjudication of SuperGrok's follow-up verified the task,
report, and four source/build hashes. Q1 is **CONFIRMED / PARTIAL**; Q2 is
**CONFIRMED after success / PARTIAL**. The fresh build resolves the report's
old source-to-dist provenance limitation for these local probes only. Refine
the Q1 oracle: consumer-return refusal is detected after the route handler has
entered, so test for no successful protected response and no later
gate-mediated access, not “no application entry.” Provider-shape failures
(missing/duplicate callback or unsupported thenable) can be refused before
consumer dispatch when the callback only stages bytes. Cancellation remains
unverified because the current request API exposes no transport-cancellation
input. Retire the secret capability before response encoding, audit callbacks,
or publication, independently from deadline signaling. These are review
criteria, not an approved patch; provider/handler copies and completed side
effects are not undone, and RD-1413–1415 remain jointly HOLD / NON_AUTHORIZING.

A controlled retry probe against the same source-built kernel and the actual
`InMemoryIdempotencyStore` also found that provider loss during key claim gives
503, then 409 on immediate same-key retry after provider restoration (zero
handler entries). The refusal therefore strands the reservation until expiry
on this implementation. Recovery must reconcile uncertain claims rather than
blindly delete them; no product or external-provider claim follows.

### 2026-10-05 local SecretGate seam delta — candidate only

The dirty TypeScript candidate now stages the provider callback bytes until
the provider returns synchronously with exactly one callback and literal
`undefined`, then invokes the consumer. Its outer cleanup uses captured
`Reflect.apply` and `Uint8Array.prototype.fill` intrinsics so a handler cannot
shadow the staging view's `fill` method. The kernel retires its per-request
secret accessor before response getters/encoding; a queued microtask before
the kernel's dispatch continuation remains within the live request. A
test-first regression reproduced the shadowed-`fill` bypass and now asserts
the retained gate-owned bytes are zero.

Exact source pins: `kernel.ts`
`18A1687F55A0CC396048C07572849AF04BD6D0DED0E4BB896E72DBFB61E7D5D7`,
`secret-gate.ts`
`E28A712E0035259DBCF1B06C71A5A22CA0AD96C2E112D392AC629931E01EC94B`,
`secret-gate.test.mjs`
`E6816C756BE4584790EEE7E084B38AECD4B9B0CF130999202ACECF8FA526D149`.
Typecheck and build passed; the focused three-file suite passed **57/57**.
The full app-kernel suite at this earlier test pin was **379/391**, with three
refusal-order assertion failures and nine tests blocked by missing
`@galerina/data-json`; neither group is baseline-classified. A later
transferred-view characterization and refreshed full-suite result are recorded
below.

This improves only a local TypeScript seam; it cannot reclaim bytes copied or
transferred by provider/handler code, undo side effects, or prove physical
erasure or product custody. The app still lacks the wired protected operation
and Fungi-owned byte runtime. Idempotency replay-burn semantics remain open.
RD-1413–1415 and composed adoption remain **HOLD / NON_AUTHORIZING**; this
candidate is not committed, merged, or production evidence.

### 2026-10-05 transferred-view characterization — residual exposure

A test-only case now transfers the callback view's staged buffer before
SecretGate's `finally` cleanup. It asserts the transfer completed, the
original view/buffer are detached, cleanup raised a caught `TypeError`, the
kernel still returns `500/internal_error` instead of the handler's nominal
success body, and the transferred clone retains the exact original bytes.
Final `security-closure.test.mjs` SHA-256 is
`2E338FB9884EA1D2A571B871564EF6B2384C9FEAE8FD6F1F6E8A6DB9C9B41D1C`;
`node --test tests/security-closure.test.mjs` passed **14/14** after build.
The refreshed full app-kernel `npm test` passed typecheck/build and reported
**380/392**: three refusal-order expectation failures and nine
`@galerina/data-json` import failures, neither group baseline-classified.

SuperGrok's postfix-delta answer and the Grok.com follow-up agree that the
gate cannot erase provider/handler copies or undo consumer effects. Astra
independently inspected source and the initial test draft, then recommended
the transfer-completion and detached-view assertions that were added. Grok.com
did not inspect source or execute tests; Astra did not re-review the final
minor assertion edit. Full prompt/reply evidence is kept in the private KB
RD-1414 evidence folder. This is a passing **characterization of an exposure
plus HTTP refusal**, not a wipe-success result: the moved bytes remain
readable. The TS callback boundary cannot reclaim them. No production code or
TODO/RD status changed; RD-1413–1415 remain HOLD / NON_AUTHORIZING.

### 2026-10-05 callback/thenable test-oracle tightening — test-only

Following Astra's source review and a Grok.com challenge, the SecretGate tests
were strengthened without a production-source change. Astra re-inspected the
final source/test pins and found no additional change necessary, but did not
execute tests. They now exercise a
provider callback saved past `use()` return, including a late second callback
after one accepted value; the test retains the exact consumer view and proves
that the same view is already zero and remains zero after the late call. The
rejected-Promise case records the provider source object and the exact distinct
gate-staged copy, snapshots its marker bytes at allocation, and asserts that
that same object is zero after refusal without an unhandled rejection.
The zero assertion follows `setImmediate`; synchronous wipe timing is
established by the current source `finally`, not directly by that assertion.

Updated test pin:
`packages-ts/galerina-framework-app-kernel/tests/secret-gate.test.mjs`
SHA-256
`BC1C2E3DE532CC6DD9CAEB8E5BCD38E25848EACBDEDB6AB483F929D5C6BC1CD7`.
Build passed and the focused SecretGate/security-closure pair passed **36/36**.
The latest full app-kernel result is **381/393**: two refusal-order
expectation failures and ten missing `@galerina/data-json` imports, neither
baseline-classified. This supersedes earlier test counts only; older records
remain historical snapshots.

This is a stronger test oracle for one TypeScript staging copy, not a proof
that all secret copies are erased. Provider/handler-owned copies, irreversible
consumer effects, physical erasure, and a Fungi-owned runtime remain outside
the tested contract. RD-1413–1415 and composed adoption remain **HOLD /
NON_AUTHORIZING**; the four product holds remain open.

### 2026-10-05 current-candidate follow-up — implementation still held

Fresh rebuild and focused SecretGate/security-closure run passed **36/36**;
the full package run was **381/393** (two `requireSignature` expectation
failures and ten missing `@galerina/data-json` imports, not baseline-classified).
At the current source pins, direct probes reproduce three additional seam
gaps: an unvalidated provider callback value of `undefined` becomes an empty
array and can reach HTTP 200; after a caught secret-access failure a second
provider acquisition still occurs before the final 500; and a handler that
blocks the event loop beyond the configured timer can still acquire a secret
and return 200. The deadline is therefore cooperative, not pre-emptive.

Astra's independent review and Grok.com's scenario challenge agree on these
boundaries. A narrow candidate change would validate provider byte-view input
before staging and consult the failure latch before every later acquisition.
Current owner records distinguish an empty route `secrets.require` list (no
secret required) from the secret's byte value; neither resolves whether a
required secret may be zero-length. RD-1413's nonempty synthetic object and
RD-1414's zero-length Linux arena refusal are different objects/boundaries.
The owner selected rejection of `undefined`, non-byte values, and zero-length
required-secret byte views; an operation needing an empty payload must model it
separately. A later dirty TypeScript candidate now refuses a zero-length
provider value before consumer entry, with the exact regression and package
results recorded in `docs/TODO.md`. This does not establish Fungi/runtime
wiring or product byte custody. Hard pre-emption requires a separate
execution-isolation design. The transferred-copy case still returns 500 while
the moved bytes survive; that is an exposure characterization, not erasure.
SuperGrok's source-hash-specific delta answer is received and its source pins
match, but it does not resolve the three reproduced callback-value,
post-failure-reacquisition, and synchronous-deadline gaps. Astra independently
confirmed those gaps and reran the focused pair 36/36. SuperGrok's historical
regression PASS labels remain scoped to the named findings; its residual-
bypass verdict is PARTIAL, while the timer issue was outside the explicit task.
Astra also found that the callback-ordering regression lacks a positive
assertion that the consumer actually ran. No production code changed in this
follow-up, and no RD is closed: the real Fungi-owned operation,
host profile, provider/key custodian, release recipient, and RD-1296
reconciliation remain open.

### 2026-10-05 deadline-slot review — local candidate correction, not closure

Astra reproduced a P1 case: a same-thread handler that blocks past its deadline
and then throws synchronously yielded the intended 504, but stranded its
`maxConcurrent: 1` slot because there was no handler Promise to settle. A new
regression first failed with the next request incorrectly returning 429. The
candidate now defers slot release only for an existing handler Promise; the
reproduction returns 504 followed by 200. Fresh package typecheck/build passed;
the focused deadline, SecretGate and security-closure tests pass 42/42. Full
`npm test` is 398/400; the two failures are the existing
`fuse-compose.test.mjs` signature-posture expectations, which encounter the
required revocation refusal first. Clean-main baseline remains unverified.

The timeout still cannot preempt synchronous JavaScript. A handler Promise that
never settles may hold a bounded concurrency slot indefinitely; this is an
availability tradeoff, not a secret-memory lease. No conclusion is made about
erasing copies, Fungi-owned memory, runtime or platform custody, or a real
protected product route. Grok.com and SuperGrok responses are advisory; a
source-pinned SuperGrok review of this exact slot edge is pending. RD-1413,
RD-1414, RD-1415 and composed adoption remain **HOLD / NON_AUTHORIZING**; no
product TODO is closed and no commit or push was made.

### 2026-10-05 coupled SecretGate regressions — local TypeScript candidate

Three reported paths were reproduced and corrected: mutation of handler-visible
route policy, provider replacement of the staging constructor, and secret
delivery after a synchronous provider crossed the request deadline. Astra's
read-only review additionally found shared-`Array.prototype` allowlist
tampering and documented that provider loss after a successful idempotency
claim burns that key. The latter is retained as fail-closed at-most-once
behavior: a retry with the same key is 409; callers must reconcile before
creating a new key. That is a TypeScript seam rule, not a settled product
recovery protocol.

Fresh package typecheck/build and the focused SecretGate/security-closure/
synchronous-deadline suites pass **57/57**. Full `npm test` is **413/415**;
two unchanged fuse signature-posture tests still fail at the preceding
required-revocation refusal, and a clean-main baseline was not run. Astra's
review preceded the last two remediation edits; the final exact delta remains
without a second independent review. No product route, Fungi-owned bytes,
confidential host boundary, Signet-bound recipient, or physical alias cleanup
is thereby established. RD-1413–1415 and composed adoption remain
**HOLD / NON_AUTHORIZING**.

### 2026-10-05 Astra follow-up remediation — local candidate, review pending

Four additional exact-diff regressions now cover shared-array-iterator policy
tampering, provider revocation after staging but before delivery, caught
re-entrant refusal before outer delivery, and handler-installed blocking audit
getters. Each regression failed against the prior build and passes with the
current local fix. App-kernel build and focused checks pass **61/61**; full
`npm test` is **417/419**, with two unchanged fuse signature-posture
expectations failing at required-revocation refusal (clean-main baseline not
verified). A fresh independent Astra review of this final delta is pending.
Transferred secret copies still survive the attempted wipe; these fixes do not
establish physical cleanup, a provider lease protocol, Fungi-owned bytes, or a
real protected route. RD-1413–1415 and composed adoption remain
**HOLD / NON_AUTHORIZING**.

### 2026-10-05 Astra challenge follow-up — local TypeScript candidate

Three additional regressions exposed mutable required-scope authorization,
handler-controlled `AbortSignal.aborted` influencing deadline arbitration, and
timeout-vs-size refusal ordering. The current candidate replaces prototype-
dispatched scope membership with indexed comparison, keeps deadline authority
in private kernel state, and checks deadline before the response-size refusal.
Fresh app-kernel build and focused checks pass **64/64**. Full package tests
report **420/422**, failing the same two fuse signature-posture expectations at mandatory
revocation refusal; a clean-main baseline is unverified. Astra's exact-delta
review is pending. This remains TypeScript seam hardening: transferred copies
survive attempted wipe, and no real operation, Fungi-owned byte runtime,
attested profile, or authorized release is established. RD-1413–1415 and
composed adoption remain **HOLD / NON_AUTHORIZING**.

### 2026-10-05 Astra second challenge follow-up — local TypeScript candidate

Three more hostile-handler regressions exposed mutable `Map.prototype.get`
access to private route policy, a throwing replacement for
`AbortController.prototype.abort` interrupting timeout settlement, and a
replaced `Date.now()` callback running during audit construction. Regressions
reproduced the failures before the fix. Captured Map/Set/WeakMap operations,
AbortController/abort, and wall-clock access now protect these seams. The
focused build and tests pass **67/67**; full package tests are **423/425**, with
the same two fuse signature-posture expectations failing at mandatory
revocation refusal (clean-main baseline unverified). Astra's exact-delta review
is pending. This remains TypeScript seam hardening, not Fungi-owned memory,
physical cleanup, a protected production route, or authorized release; all
RD-1413–1415 and composed-adoption holds remain **HOLD / NON_AUTHORIZING**.

### 2026-10-05 Astra third challenge follow-up — local TypeScript candidate

Three additional hostile-handler regressions reproduced an inherited
`Object.prototype.then` getter weakening private route policy, a replaced
`Array.prototype.push` suppressing required audit retention, and a replaced
`Promise.race` stranding timeout settlement. The candidate now uses
null-prototype async outcome envelopes and captured array/Promise intrinsics.
Typecheck/build and focused tests pass **70/70**; full package tests pass
**426/428**, with only the two known fuse signature-posture expectations failing
at mandatory-revocation refusal (clean-main baseline unverified). Astra's
independent source audit returned **HOLD** with four further same-realm gaps:
inherited descriptor getters can expose policy; numeric array setters can reach
the required audit queue; captured `Promise.race` still relies on mutable
`Promise.resolve`/iteration; and inherited `then` accessors can mutate the
public response after audit/deadline checks. These are source-review findings,
not executed exploits. Stop treating incremental TypeScript intrinsic patches
as a completion path; re-evaluate runtime/isolation ownership and the actual
Fungi route. Product runtime, real protected route, physical cleanup and
authorized release remain open; RD-1413–1415 stay **HOLD / NON_AUTHORIZING**.

### 2026-10-05 caught late-provider-callback refusal — local TypeScript candidate only

Astra's pre-fix scoped review found that a provider-saved callback invoked from a
still-live-request microtask could throw a gate-local duplicate/late-use refusal
that provider code caught, while the kernel's request-failure latch remained
clear. A focused regression reproduced a successful **200** before the change.
The current candidate reports the first gate callback violation into the
request-local failure latch; the caught callback attempt now yields a terminal
**500**. App-kernel typecheck/build pass; the focused SecretGate suite passes
**33/33**, including its REAL SealArena-backed test. The package suite reports
**431/433** with two unresolved fusion signature-posture assertions that fail
first on the required revocation check; no clean-main baseline was established.
The post-fix Astra review is pending.

This is bounded TypeScript candidate evidence only. It does not prove the
corresponding Fungi/runtime behavior, host isolation, secret-memory ownership,
complete cleanup/reuse, a real authorized operation, or recipient-bound durable
release. RD-1413–1415 remain **HOLD / NON_AUTHORIZING**.

## Live visual preview — 2026-09-23

Run `node scripts/gen-roadmap.mjs --preview` from the Galerina root and open
`build/roadmap/roadmap-preview.svg`. This ignored local SVG is visibly marked
**PREVIEW ONLY · NON-AUTHORITATIVE** and displays the current HEAD and count of
relevant dirty inputs. It does not replace the tracked `roadmap.svg`, its
provenance, or the generated region below. The canonical `--write` and
`--check` routes still refuse dirty provenance.

The active `.gate` programme is **v4**, on **HOLD until the final phase**;
v3 is a frozen compatibility baseline, not a parallel active workstream.
The v4 programme's own build receipt does not establish a Galerina product
dialect or production admission. The preview shows this as a held workstream,
not a completed implementation.

**Tracked SVG refresh remains open:** after the relevant sources and generator
are committed on a clean HEAD, run `node scripts/gen-roadmap.mjs --write`, then
`node scripts/gen-roadmap.mjs --check`. Verify the regenerated
`build/roadmap/roadmap.svg` and `build/roadmap/provenance.json` against that
exact HEAD before treating the tracked diagram as current. Do not substitute
the local preview or bypass the dirty-input refusal. `.gate` stays HOLD.

## Custody and roadmap refresh — 2026-09-23

Git custody checkpoint: `main` and `origin/main` matched at `bf1071f24`
when this refresh began. The security source, tooling, and tracker checkpoints
are backed up there; committing them did not supply independent production
admission. Untracked audit reports, two edited `.fungi` overlays, the TriRegex
mirror, and generated outputs remain outside that commit. Recheck Git before
using this checkpoint as current state.

Historical checkpoint: HEAD was `ed4a1359…` when this section was drafted
(`fix(status): preserve ten bounded ledger gates`; parent `91b4dec0…`).
Recheck Git for current custody; this is not an exact-head receipt. The item-7
inventory has 0 OPEN_ON_SCAN_SNAPSHOT, 120 PARTIAL_THIS_TREE,
and 4 PATCHED_AUDIT_PENDING of 124 findings. This is not security clearance.
Tower RD-1295 load-graph bounds (formerly labelled E01/RD-1296) are
implemented with 86/86 focused tests; composition and evidence-packet
obligations remain. The separate RD-1296 compiler/guest-byte programme is
not closed by that Tower result. RD-1308 exact
typed argument encoding is implemented on this dirty tree (identity tests
7/7; independent PASS `01a0ceda-70d7`); finding
`csf_456107f3e63d6f916462d1bf` stays PARTIAL_THIS_TREE (flowNode hash still
omits imports; `SESSION_CACHE` remains process-wide) and is not PATCHED.
The 242 open `docs/TODO.md` boxes remain HOLD, not completed conversion. The
live status ledger retains all ten named gates; its reader admits up to
twelve bounded gates and refuses any larger set.

The registered SVG generator's latest `--check` refused on dirty provenance,
starting with the untracked independent-audit report
`docs/independent-audits/2026-09-22-admit-instantiate-snapshot-hold.md`.
An earlier refusal began with `docs/ARCHITECTURE.md`, before that file was
committed. Consequently
`build/roadmap/roadmap.svg` and the generated region below are stale, not
regenerated. Do not use either as an exact-head receipt. Cleanly account for
and integrate relevant source inputs before running the generator's `--write`
route. Signing, `.fungi` authoring/corpus, SLIDE/VOK admission, and
independent production review remain separate gates.

## Security continuation — 2026-09-22

Q1/Q2 Tower photonic coupon identity is snapshot-before-verify and coupon
revocation is rechecked on every certified infer. Focused tests 24/24.
Three-boundary repairs on dirty HEAD `91b4dec0…`: WAT capture-then-wipe +
nested owned-arena wipe Q1 **27/27** (including closed recursive flatten
`[0,1,7]`), durable-replay empty admit-list **13/13**, FIFO TOCTOU **15/15**
WSL. Independent production admission remains HOLD. Scan `0f6063dd` is
inventoried **124/124 IDs**, currently **0 OPEN_ON_SCAN_SNAPSHOT** / 120
PARTIAL_THIS_TREE / 4 PATCHED_AUDIT_PENDING. Inventory is not closure.
Doc alignment:
[documentation-reconciliation-2026-09-23.md](reports/documentation-reconciliation-2026-09-23.md).
Patched-high verification 2026-09-23 (dirty-tree, not admission):
[patched-highs-verification-2026-09-23.md](reports/patched-highs-verification-2026-09-23.md).
See
[scan-0f6063dd-disposition-2026-09-22.md](reports/scan-0f6063dd-disposition-2026-09-22.md),
[outstanding-and-blockers-2026-09-23.md](reports/outstanding-and-blockers-2026-09-23.md),
[security-three-boundaries-2026-09-22.md](reports/security-three-boundaries-2026-09-22.md)
and [approved-decisions-implementation-2026-09-22.md](reports/approved-decisions-implementation-2026-09-22.md).
The Governed Computing Constitution is a KB DISCUSSION_DRAFT / NOT_ADOPTED.

The later resolution pass repaired the JSON v1 encoder bound: the shared
output budget now charges UTF-8 bytes during construction, including escapes,
keys and delimiters, and refuses before visiting later children after
exhaustion. Focused encoder controls **7/7** and the data-json package
**40/40**. Duplicate-key diagnostics remain the v1 result even when the
budget is exhausted. This is dirty-candidate evidence; it does not implement
JSON fractions or Decimal mapping. See
[resolution-continuation-2026-09-22.md](reports/resolution-continuation-2026-09-22.md)
and [coding-batch-ready-2026-09-22.md](reports/coding-batch-ready-2026-09-22.md).

Nested secret-call owned-arena wipe and guest-owned host cleanup are
implemented on this dirty tree (Q1 **27/27**); residual: recursive flatten
deeper than one closed expansion still drops grandchild secrets. The
124-finding scan remains **INCOMPLETE_NON_AUTHORITATIVE / HOLD**. The
roadmap SVG generator still REFUSES dirty provenance; this note does not
regenerate it.

## Current checkpoint — 2026-09-22

The [pre-.fungi work register](PRE-FUNGI-WORK-REGISTER-2026-09-22.md) now
owns the complete next-work catalogue assembled from the current owner TODOs.
It is a planning reconciliation, not a completed estate-wide source audit.
The next phase is: reconcile the inventory; repair admitted graph and Tower
boundaries; complete admitted compiler/schema/API/target work; recover missing
owner contracts; verify independent downstream tasks; then integrate reviewed
changes and refresh producer/PROJECT evidence. Optional/post-v1 features and
physical/platform receipts remain separate, not silently added release work.

No implementation blocker is closed by this documentation update. Existing
.fungi files and edits are preserved; authoring, modification, deletion, bulk
regeneration, queue/overlay waves and final corpus assurance remain held.
The [maintenance receipt](reports/documentation-work-register-refresh-2026-09-22.md)
distinguishes this refresh's checks from earlier execution evidence.

The earlier registered graph refresh passed 6/8 upstream steps and recorded
16 package declarations refused; the later bounded package-graph check
reports **100/201 current outputs** after the C22 declaration repairs.
Semantic assurance still refused dirty retirement evidence. The generated
roadmap region/SVG was not refreshed because the current generator refuses
dirty relevant provenance inputs. See the
[full graph report](reports/graph-todo-ledger-refresh-2026-09-22.md) and
[C22](BLOCKER-CHAPTERS-NON-EVIDENCE-2026-09-21.md#blocker-c22).

**HOLD overall; bounded repairs verified.** The original 85-test review
exposed Tower runtime-resolution parity
([C21](BLOCKER-CHAPTERS-NON-EVIDENCE-2026-09-21.md#blocker-c21)) and C17 special-name
schema-preservation defects ([C17](BLOCKER-CHAPTERS-NON-EVIDENCE-2026-09-21.md#blocker-c17)).
Concurrent repairs now pass an independent 93-test rerun plus all four
original failure probes, with matching source/emitted pins.
See the [source-pinned review](reports/rd1295-c17-review-2026-09-22.md).
Next reconcile package graph declarations, map remaining Tower compositions
and settle the individual contract gaps; do not relabel them evidence-only.
No corpus, queue, signing or .fungi authority follows from a graph refresh.

The compiler 7291/7291, test package 236/236 and six-package 185/185 results
below are later implementation-session reports, not reruns by this
maintenance pass. The earlier compiler-123-fail and Windows-skip claims are
historical. Durable replay, excluded pattern features, Decimal JSON mapping
and Option.zip are not all evidence-only blockers.

Current owners are this document and `governance/status-ledger.json`.
The registered roadmap generator owns `build/roadmap/roadmap.svg`;
`build/component-health/roadmap-subway.svg` is a historical artifact, not
the current generator destination. Do not hand-edit it or claim it refreshed.
The generator's current check is REFUSED while relevant implementation and
documentation inputs are dirty; regeneration must follow an explicit-path
commit or another clean, exact source boundary.

## Pre-.fungi closure recheck — 2026-09-21

The current implementation worktree has useful bounded contract slices, but
the project is **HOLD**, not ready for corpus or full `.fungi` assurance.
Focused routes are green for the bounded C01/C02/C03/C04/C05/C06/C08/C09/C10/
C11/C12/C13/C14/C15/C16/C17/C18/C19/C20 slices. The current C20 slice is
compile-time pattern identity plus a named WAT trap; it is not a WASM matcher
or SLIDE/VOK admission.

The 123-fail compiler package claim is stale. A fresh compiler
`node --test` of `tests/*.test.mjs` plus the package subdir globs is
**7291/7291** (6530 + 761), 0 fail, 0 skip. `galerina-test` is **236/236**, skipped **0**
after the Windows SIGTERM skip was replaced with a platform-split
termination test. Tower product-line isolation+products is **71/71**.
C17 nested-record/`Array<T>` schema export is **4/4**. The signed
`galerina-framework-example-app` unsigned-fuse fixture remains held
(key `942d6b2726b0a991` has no public bundle). C12 has a fresh
index-plus-working-tree producer receipt for 867 inputs and focused tests
**7/7**, but not commit-head assurance. C18 source/twin parity is **4/4**,
but no conversion queue or overlay wave was regenerated. The unsigned
registry candidate remains **35/35** with no signing or live admission.
Independent exact-head, physical/production receipts, queue/signing,
SLIDE/VOK admission, corpus, and full `.fungi` assurance remain held. See
private `RD-1291` and
`docs/BLOCKER-CHAPTERS-NON-EVIDENCE-2026-09-21.md` for the bounded closure
map.

Date: 2026-08-28 (roadmap origin)
Current review: 2026-09-22
Evidence checkout: active `main` worktree, base
`0f24ca30ef3f173c43a60c914c18b161327f2227`, with uncommitted changes.

## Upstream readiness checkpoint — 2026-09-19

Lyth's bounded local implementation rows are DONE/REFUSED/HOLD at
implementation HEAD `54a135f748c579da00f266de1a658aa634cc68c3`; its removal
receipt was refreshed and rerun at 9/9 PASS. SLIDE's current implementation
checkpoint is `bc16a5ed1f7555ab1ac21830e2da6991eaa38a39`: the checked-Fungi
membership successors and focused package/VOK custody checks are green, but
the complete command remains 1,062 pass / 0 fail / 9 cancelled because
Galerina producer inputs are absent. Scalar canonical-GIR/VOK admission is
reference-only; 64/256 representation profiles remain INACTIVE because no
packed consumer or execution evidence exists. VOK, producer/GIR handoff,
owner lifecycle and physical durability therefore remain HOLD. This checkpoint
does not authorize queue regeneration or any `.fungi` build. All current
actionable TODOs in Lyth, SLIDE, VOK and Galerina must first be closed or
explicitly owner-resolved; only then may final corpus assurance run, followed
by `.fungi` generation as the remaining operation.

Fresh bounded evidence at the current checkouts is **43/43** for the SLIDE/VOK
route, with contract integrity **96 V2 files / 101 catalog files**, forbidden
state **0 executable `null`/`NaN`**, path-leak **0/825**, and
`authorityReleased=false`. Galerina's receipt, queue, ownership and shard
foundation is **49/49** focused checks; its approved audit-map structure and
corpus-checker self-tests pass, but the real DAG remains withheld because the
current worktree has mixed tracked-file EOL evidence and no valid PROJECT
receipt exists. These are bounded/reference controls, not corpus assurance.
The narrower SLIDE S2/publication and filesystem-identity set is additionally
**46/46 pass**; its publication remains reference-only with
`powerLossDurability=0` and `authorityReleased=false`.

## Current R&D reconciliation — 2026-09-12

RD-0361, RD-0363, RD-0364, RD-0365, and RD-0349 were independently reviewed
by GPT-6 Astra against the current Galerina head and checked against the newer
private KB handovers. RD-0349 I2 runtime precision is now corrected and
focused-tested; the broader five tracks remain partial/open where owner,
cryptographic, provider, custody, SLIDE/VOK, or production evidence is still
missing. The bounded RD-0361 audit is 104/104 (74 shadow, 1 differential, 29
authoritative). This note is an index to the detailed reconciliation report;
it does not alter the generated percentages or grant production authority.

See `docs/reports/rd-0361-0363-0364-0365-0349-current-head-reconciliation-2026-09-12.md`.

One bounded fresh Grok session then challenged each record with separate
semantic and authority vectors. It returned `REVIEW_OUTCOME: HOLD` and did
not change the focused counts or owner dispositions. The smallest next
evidence is now explicit: same-head value-unit packets for RD-0349;
fail-closed signature, canonical-binding and replay fixtures plus receipt
binding for RD-0363; one reversible twin with deletion/authority proof for
RD-0361; provider-weight, egress, spend and receipt evidence for RD-0364; and
attestation, TPM/hardware and rollback-safe custody evidence for RD-0365.
Grok remains advisory, and no production, consumer-switching or bulk
`.fungi` authority follows from this round.

## Memory retention and boundary catches — 2026-09-12

The bounded cache primitive, static detector, positive bound KAT and dynamic
retention runner are already implemented. The dedicated
`.github/workflows/retention.yml` now installs and builds the pinned compiler
before the per-commit fail-closed gate, and schedules platform-specific
dynamic measurements on Ubuntu, Windows and macOS for nightly runs and
published releases. The first hosted receipts are still pending; absence of a
receipt or a detector failure remains a visible failure, not a clean result.
The local Windows run is recorded in
`docs/reports/memory-retention-boundary-catches-2026-09-12.md`.

## RD-0873 native Fungi bootstrap and conversion admission - 2026-08-28

The completed scalar-oracle package is now the fixed semantic control for the
next native chapter. It is no longer an unopened locator, but it grants no
general conversion, packed-profile, production or TypeScript-retirement
authority.

The next chapter starts by closing three current repository exits. The latest
complete phase-close is **93/96**: the conversion queue is stale, inherited
conversion receipts omit exact scope, and the monolithic Fungi corpus audit
does not produce a terminal receipt within its 600-second wrapper deadline.
The older **94/96** scalar records remain exact historical evidence and are not
rewritten.

Corpus Audit v2 will have two scopes: a fast exact-file `WORKSET` and a complete
`PROJECT` corpus. Exact content and toolchain digests replace file time/size as
cache authority. A deterministic file-set is split into disjoint bounded
shards, each returning a terminal non-authorizing receipt. The aggregate may
resume only from receipts bound to the same HEAD, tree, compiler and file-set;
missing or foreign shards remain `HOLD`.

Galerina will reuse the canonical AGENTS audit-map and bounded-tool-batch
owners. Approved independent read-only shards may run with default concurrency
two and a hard ceiling of four. Git effects, graph/index/registry/roadmap
writers, Myco refresh, shared build outputs, complete estates and final
phase-close remain sequential exclusive barriers. A finding or refusal stops
new launches and cannot be normalized to PASS.

After the audit foundation is green, graph and queue evidence will select one
small Galerina-specific native slice under `packages/fungi/products/galerina/`.
It must have closed inputs, outputs, effects and exits; scalar profile `1`;
mechanical checked-semantic and GIR comparison; and exact product, policy,
source, artifact and build identities. Product-neutral promotion into
`packages/fungi/shared` or `core` requires measured multi-product reuse and a
later owner decision.

The authoritative route remains checked Galerina source -> immutable checked
snapshot -> width-independent GIR -> detached artifact -> SLIDE physical
binding and independent re-admission -> VOK affine lease -> terminal receipt
or refusal. Lyth remains non-authorizing and `.gate` remains a laboratory lane.

Implementation beyond scalar stays ordered `64`, then `256`; `32` remains an
admission-time compatibility replan. Trametes, quantum products, TypeScript
retirement, VOK authority, production admission and release remain closed.

Governing documents:

- `docs/superpowers/specs/2026-08-28-rd-0873-native-fungi-bootstrap-design.md`
- `docs/superpowers/plans/2026-08-28-rd-0873-native-fungi-bootstrap.md`
- private KB RD-0873 on KB `main`

## Product-family package readiness - 2026-08-26

The TypeScript host estate now lives under `packages-ts/`; package publication
names and language semantics are unchanged. Future native roots remain
locator-only: `packages/fungi/` will own `.fungi` packages and
`packages/gate/` will own non-authorizing `.gate` laboratory packages. No
native directory or native source was created by this chapter.

The future product registry is open to Galerina, Trametes and later research
products but closed to unknown identities. Galerina keeps the governed
checked-snapshot -> detached canonical GIR -> SLIDE physical planning and
re-admission -> VOK affine lease route. Trametes may later select a different
policy product while reusing admitted shared substrate; removing governance is
not permission to bypass admission, target evidence, bounded execution or
receipt identity.

One Trit remains a widthless semantic value in `{−1, 0, +1}`. The governing
implementation order is scalar `1`, then `64`, then `256`; `32` is compatibility
fallback only. At this head, only scalar `1` is admitted; packed `64` and
high-throughput `256` remain registered future profiles, and `32` is not a
runtime fallback. Profiles `128`, `512` and adaptive widths remain
measurement-only. Profile selection is deterministic, pre-admitted and
receipt-bound, and every fallback creates a new identity before execution.

Tasks 1–6, 8 and 9 are closed. Task 7's locator and governing-record work is
locally complete, while its remote KB publication gate remains held. Task 8's
non-native verification repair includes repository-pinned whole-package
TypeScript authentication at `35b9832d8`; its final implementation is
`b3d4a41e3`, and exact reviewed checkpoint `f53e11db4` passed immutable review
C0/I0/M0. A fresh Git Custody plan admitted only the fast-forward into
`codex/rd-0858-unit4-process-root`; the contained planning worktree and local
planning branch are retired. The nine-task audit map is therefore **100%
prepared** (9/9) and **89% closed** (8/9). One sequential
100-package run reached 95/100 and 3,152 passing tests in 476.755 seconds;
targeted benchmark 113/113 and KB-graph 31/31 replays produce an exact composite
of 97/100 packages and 3,296 tests, not one final-target full-estate run. Only
the three predeclared HOLD packages remain. The compiler
retained four RD-0858 native RED controls, the example app retained three
legacy signing refusals, and `galerina-test` retained one existing `.fungi`
locator assertion. There were zero timeouts.

All nine repository graph families pass. The reviewed external full graph
`Galerina-product-family-readiness-final-f53e11db-full` contains
65,746/65,746 nodes and 167,667/167,667 edges with zero skipped files and is
bound to tracked checkpoint `f53e11db4`. Exhaustive generator contracts pass 19/19; code and diagnostic
registries contain 987 identities, the contract registry contains 3,938
contracts across 2,974 `.fungi` files, documentation contains 299 indexes for
2,009 documents, and the KB index contains 1,956 documents. The earlier Myco
inventory and Hypha scan remain historical evidence: Myco exposed 208 stale
TypeScript-oracle comments in 205 existing `.fungi` files, deliberately
deferred because this chapter must not edit native source.

The first unopened native locator is
`packages/fungi/products/galerina/rd0858-unit4-scalar-oracle/`. Private
RD-0863 binds that locator, the product-family roots, the physical-profile
state and Gate non-authority without creating a directory or native file. The
four-node audit map adds a workspace-root neighbour: the canonical topology
scan admits only `packages-ts`, so unopened native roots are not discovered as
Galerina packages.

KB histories are losslessly consolidated on local `main`; all former topic
tips are ancestors and RD-0863 resolves `PRIVATE / CURRENT / FRESH`. Remote
publication and main-only retirement remain `HOLD`, however, because the
mandatory KB close card is red on pre-existing memory staleness and case drift.
Remote `main` and its topic branch are therefore preserved. The signed
production registry is separately refused because its private index input is
absent. Neither HOLD may be normalized into a clean pre-Fungi PASS.

The chapter is integrated locally by fast-forward into the active product
branch. A fresh fetch receipt preceded the non-authorizing Git Custody plan;
the planning worktree was removed without force and its fully contained local
branch was deleted. This does not publish the active branch or normalize any
unrelated historical or dirty worktree into a clean claim.

## Current pre-Fungi boundary - 2026-08-24

The current executable route is Galerina checked source -> immutable checked
snapshot -> width-independent canonical GIR -> detached artifact -> SLIDE
registered physical profile and independent re-derivation -> VOK admission ->
one affine lease -> terminal receipt or refusal. Lyth supplies reusable proof
work but cannot mint `ALLOW`. The later `.gate` synthesis experiment remains a
separate non-authorizing laboratory branch.

Scalar profile `1` now has one bounded, hand-authored checked-flow artifact and
non-authorizing TypeScript/Rust execution evidence. This closes the historical
Task 6 Step 1 absence only for the named scalar-oracle artifact; it does not
admit detached GIR, SLIDE execution, VOK leasing, another `.fungi` conversion,
or production selection. Profiles `32`, `64` and `256` remain inactive in
current SLIDE source. The adopted build order remains `1`, then `64`, then
`256`; `32` is an explicit admission-time compatibility replan, never a
preferred profile or silent runtime rescue.

The original scalar fixed-point repair is independently `PASS` at exact
implementation target `0106957`, Critical 0 / Important 0 / Minor 0 in both
code and assurance reviews. Its exact-target LF and physical-CRLF estates pass
118/118. A later owner-visible-checkout replay exposed persistent `dist`
residue and ambient module-resolution gaps. The replacement candidate at
`8464d9557` compiles admitted TypeScript, library and exact `HEAD` project bytes
through a closed virtual host, binds the actually loaded runtime module set,
sanitizes ambient Node resolution state, and uses a content-bound loader.
Hostile compiler/library path substitution cannot change emitted bytes or
identity; reparse or escaped roots refuse and unrelated owner residue remains
preserved. Artifact commit `988cb1d2` is fixed-point exact. The final scalar
closure at `be7adb14a` passes LF and physical-CRLF at 131/131, launcher controls
at 33/33, and independent code plus assurance review at C0/I0/M0. Its exact
external graph reports 66,199 nodes, 169,860 edges and zero skipped files. The
consumed-byte Grok Expert challenge is captured and locally adjudicated; it
found no new code root and sustained only the existing lifecycle boundary. The
first owner-visible fast-forward then exposed an audit-map checkout portability
false refusal: the same committed plan and map were materialized with CRLF.
Exact repair `e045e8388` now binds the governing plan and canonical map through
committed Git-object bytes while accepting only exact LF or its exact whole-file
CRLF checkout projection. Immutable review passes C0/I0/M0 with 8/8 under both
line-ending estates and hostile mixed, dirty and semantic neighbours refused.
The four scalar governance/view files are now explicitly pinned to LF checkout
bytes so Windows autocrlf cannot recreate the false refusal.
The repaired candidate is ready for the owner-approved scalar-local
fast-forward into the active RD-0858 Unit 4 process-root branch.
The last complete phase-close remains explicitly 94/96: 726 historical
conversion receipts omit exact scope and the corpus child has no terminal
receipt within 600 seconds. Those global blockers continue to block `main`,
release, production and broader conversion, but the owner-approved scalar-local
addendum permits only the reviewed local fast-forward into the active product
branch after closure documentation reaches a clean fixed point.
All later profile, conversion and execution work remains closed. See
`docs/architecture/galerina-slide-vok-current-flow-2026-08-24.md` for the
source-verified flow, graph-view design and phased verification map.

The reusable graph mechanism is now implemented on the isolated AGENTS
candidate through Git-custody repair `d3718f1` (Code Logic Workbench
implementation checkpoint `7b265e2`, documentation checkpoint `3ab43f2`): one
full `PROJECT` receipt can derive one lower-scope, digest-bound `WORKSET` for
read-only `scan`, `view`, `draw` and `index` operations. The generic
HOST/FUNGI/GATE typed-view envelope is also implemented. This is enabling
tooling only; Galerina-specific materialization remains `HOLD` because exact
graph-HEAD binding is unavailable and active-skill isolation/integration is
not closed. Independent review verified the workbench implementation evidence
but did not grant installation authority. A separate exact-revision review of
`d3718f1` passed with zero Critical and zero Important findings after 55/55
focused and 236/236 complete-tool checks; this repairs Git-custody snapshot
binding only and does not release installation or integration custody.

## Detached scalar authority route - 2026-08-17

The current route is no longer a report/slice queue. Private RD-0855 and the
master detached-scalar handoff plan retain one widthless semantic Trit domain
with scalar, 64 and 256 physical profiles; 32 is compatibility fallback only.
Each owner stores its own bytes and passes a typed digest/length/provenance
reference. The graph is a locator surface, not artifact storage. Galerina owns
source, checked snapshot and canonical GIR; SLIDE owns representation planning,
physical `.slide` and independent admission; Lyth supplies non-authorizing work
evidence; VOK owns the affine lease, final execution admission and terminal
receipt.

SLIDE Tasks 7-9 and 11 are present at `ebcbd05`, and Lyth Task 10 is present at
`f106172`. That is a verified sibling subchain, not proof of Galerina Tasks 1-6
or the master Task 12. Remaining pre-coding work is split into these live plans:

- `docs/superpowers/plans/2026-08-17-galerina-detached-authority-detectors.md`;
- `docs/superpowers/plans/2026-08-17-galerina-checked-snapshot-detached-gir.md`;
- `docs/superpowers/plans/2026-08-17-galerina-slide-lyth-vok-scalar-chain-integration.md`.

Execution order is detector red/green proof, checked snapshot plus detached GIR,
fresh-process constellation integration, then and only then the bounded
ten-source converter pilot. Tower Citizen, Tri-Pipe and Tri-Fuse remain in the
constellation with their existing governed roles; they do not receive VOK
authority and are not artificial workload requirements for the converter.
Bulk conversion and TypeScript retirement remain paused. Current KB RD lookup
is `STALE/AMBIGUOUS`, and graph freshness is non-authorizing until each owner
returns an independently checked build point.

## Slices 998-1047 - Tower transport, Tri-Pipe and TriRegex

These 50 unique source-order scopes close the final TPL simulator boundary,
exhaust Tower transport and the trit type gate, exhaust Tri-Pipe, then enter
TriRegex through the ASCII digit range singleton. Exact arithmetic is **14
NO_RUNTIME_BEHAVIOR + 33 BLOCKED + 3 CANDIDATE**; threadability is **14 N/A +
33 SERIAL_HARD_PATH + 3 PARALLEL_PURE**. Source build point is `6e58f482` and
the plan-only commit is `72e8bf06`, so graph freshness is `UNKNOWN` until the
final exact-head refresh.

The candidates are the exact TPL canary, regex i32 infinity sentinel and
Unicode maximum code point constants. They remain non-authorizing until
candidate-specific Fungi, GIR, physical `.slide`, independent re-admission/VOK
and complete consumer evidence exist. All active FSM, callback, erasure,
Tri-Pipe authority, recursive compiler, typed-array graph, Error/class and
stateful stream scopes remain blocked. Prior TPL receipts retain sole child
behavior credit. Receipt authoring and fresh no-emit typechecks are complete;
focused suites pass Tower **515/515**, Tri-Pipe **24/24** and TriRegex **34/34**,
and the governed receipt audit passes **987/987**. These remain regression and
shape evidence only. A separate evidence-first verification review finds no
unresolved Critical or Important discrepancy. Authored evidence is committed at
`7f938b61`; registered owner layers close through `431e297b` and pass the
hermetic publisher contract **19/19**. The bounded close matrix passes queue
**1,490/1,490**, package **100/201**, project **5/5**, graph **10,819 nodes /
10,667 edges / zero violations**, semantic **3/3** with **977** tests, source
inventory **149**, code index **975**, receipts **987/987**, Golden **11/11**,
canonical **7/7 = 9,612**, and both leak audits clean. Initial dual-index proof
at clean closure head `baab4221` records Myco **6,665 files / 84,362 terms** and
codebase-memory **61,761 nodes / 148,287 edges** against **61,545 / 148,122**
expected, with one exact untruncated Slice-1047 `D` source hit in each index.
Retain the exact-head repeat after this final record commit. Repository-wide
closure stays `UNKNOWN`.

## Slices 948-997 - Substrate, snapshot, governance and Tower runtime

These 50 unique source-order scopes finish the substrate model, exhaust its
snapshot companion, retain all earlier K3 credits while accounting for eight
uncredited governance scopes, exhaust TowerRuntime and stop after five TPL
encoding constants. Exact arithmetic is **12 NO_RUNTIME_BEHAVIOR + 32 BLOCKED
+ 6 CANDIDATE**; threadability is **12 N/A + 26 SERIAL_HARD_PATH + 12
PARALLEL_PURE**. Source build point is `17a13157`; the plan-only commit is
`cbec016d`, so graph freshness is `UNKNOWN` until the final exact-head refresh.

The candidates are one exact governance diagnostic String and five primitive
TPL integer constants. They are non-authorizing until candidate-specific Fungi,
GIR, physical `.slide`, independent re-admission/VOK and complete consumer
evidence exist. All JavaScript active records, Error behavior, JSON/binary64,
stateful streams, class/Map/Set state, crypto, audit, clock and async lifecycle
scopes remain blocked. Prior Slice-91, Slices90/92-102 and Slices103/123-129
retain sole credit. Receipt authoring and fresh Tower no-emit typecheck,
**515/515** package tests and **937/937** governed receipt checks are complete;
these remain regression/schema evidence only. Three independent read-only
reviews and correction rechecks pass. Authored evidence is committed at
`f19ece7c`; a focused Myco fixture repair at `b19ae0c3` passes no-emit
typecheck and **110/110** tests. Registered owners are committed by provenance
layer through `635253dc`; the hermetic owner contract and bounded close matrix
pass, including **937/937** receipts, **10,768 nodes / 10,617 edges / zero
graph violations**, canonical **7/7 = 9,612**, and clean path/private leak
audits. Initial exact-head proof at `94487cb9` records Myco **6,614 files /
84,287 terms** with five bounded `TRITS_PER_I32` hits and codebase-memory
**61,545/61,545 nodes / 148,122/148,122 edges**, the exact indexed HEAD and an
untruncated Slice-997 source snippet. The post-record exact-head repeat remains
in handoff.

Historical Slice-247 checkpoint (retained as a chronological baseline): the
governed TypeScript/MJS-to-Fungi campaign was then accounted through **Slice
247**. The current checkpoint is Slice 997 above; exact per-symbol results,
blockers, threadability and skill dispositions are in the live
[`Fungi conversion register`](reports/fungi-conversion-batch-33-42-file-status.md).
The conserved queue accounts for **1,486/1,486** executable-family paths, zero
whole-file candidates, seven symbol-scoped candidates and **856** file-level
blockers; **187/187** governed slice receipts pass, with 29 frozen legacy
reports outside that governed denominator.

Slices 123-172 retain JavaScript Error identity, arithmetic-Trit branding,
binary64 coercion, mutable typed memory, cleanup ordering, ledger/effect
boundaries, cryptographic key/signature custody and active inference-bridge
capabilities where no exact current Fungi/SLIDE ABI exists. Erased neutral
bridge declarations are accounted as `NO_RUNTIME_BEHAVIOR`, never as executable
conversion or whole-file retirement. The reusable numeric, benchmark,
cryptographic-evidence and immutable-transport rules are incorporated in both
private Fungi skills; the repositories remain private and unpushed.

Slices 173-182 account erased manifest/oracle declarations and retain exact
binary64/non-finite, signed JSON pre-image, optional-manifest, ToInt32 and public
ESM module boundaries. Slices 183-192 account health vocabulary declarations
and retain open host-result, optional text, mutable maps, timer/callback
capabilities and exact registry identity. Slices 193-197 retain both-map
deletion, distinct liveness/readiness routing, ordered all-check aggregation,
open component records, Promise race and cleanup-before-completion. A narrow
probe also proves that an injected `clearTimer` failure currently rejects direct
registry evaluation despite the source's never-throw claim; that contract defect
is queued rather than hidden behind a host wrapper.

Slices 198-217 account the metrics transport declarations and retain the exact
binary64 histogram, mutable collector, open input, regex/UTF-16 label and
ordered snapshot boundaries. A hostile cardinality probe also proves that
`maxRoutes: 1` plus 100 distinct methods creates 101 series, so the claimed
global memory bound is queued for correction rather than inherited by Fungi.
Slices 218-222 retain JavaScript UTF-16 ordering, Prometheus label escaping and
the exact metrics text wire; the first logger declarations remain erased
`NO_RUNTIME_BEHAVIOR` descriptions with no redaction, clock or sink authority.

Slices 223-247 account the complete logger and adjacent kernel instrumentation
surface. Two option interfaces are erased `NO_RUNTIME_BEHAVIOR`; all active
logger/store/sink/clock/JSON/audit/metrics scopes remain blocked at exact
identity, alias, callback, binary64, wire and affine-effect boundaries. The
async handler wrapper is an `ASYNC_HAPPY_PATH` with one mandatory serialized
metrics-state sub-edge. Hostile probes also establish repair work rather than
conversion authority: mutable log-storage aliases, direct writer throws,
invalid-level fail-open behavior, mutable base fields, nested secret leakage,
mixed failure counters, dynamic `__proto__` hazards, non-string JSON output and
a lossy authority-bearing metrics audit adapter. Both private Fungi skills now
carry the reusable prototype-safe record and JSON-wire discriminators; their
repositories remain private and unpushed.

At the Slice 222 maintenance boundary, the individual retirement/queue,
package/project/KB/semantic graph, graph-integrity, dev-tool/Fungi inventory,
code-index, component-health, status, roadmap/subway and canonical-count owners
are run without invoking crash-linked `graph-all`, full tooling, phase-close or
monolithic memory evaluation. Current bounded results are 100 packages / 201
package outputs, 5/5 project outputs, 4/4 KB outputs, 9,658 graph nodes with zero
integrity violations, 172 tools / 40 proof surfaces, 147 Fungi files, 3/3
semantic outputs with 974 tests, 974 diagnostic identities, three percentage
sections, 5/5 subway outputs and 7/7 canonical count consumers at 9,612 tests.
TypeScript/MJS consumers remain active unless their individual physical/VOK and
retirement gates say otherwise. Repository-wide closure remains **UNKNOWN**
until the crash-linked monolithic lane is replaced by a bounded, resumable
owner; no production, release, signing or push authority is inferred.

Slice 247 is now the current bounded maintenance boundary. The independently
run owner matrix reports 9,690 graph nodes / 9,898 edges with zero integrity
violations, 187/187 governed receipts, current package/project/KB/semantic,
inventory/index/status/roadmap outputs, canonical counts 7/7 at 9,612 and
Golden 11/11. Owner outputs are committed at `dba898ac`; Myco indexed 5,542
files / 83,411 terms and proves the checkpoint and audit-adapter blocker
queryable. Exact codebase-memory graph-HEAD freshness remains `UNKNOWN` after
`Transport closed`; crash-linked aggregates remain excluded.

Historical checkpoint through Slice 122: the governed campaign was accounted
through **Slice 122**, with the exact status and R&D intake recorded in
[`docs/reports/galerina-conversion-and-assurance-status-2026-08-13.md`](reports/galerina-conversion-and-assurance-status-2026-08-13.md).
The conserved queue accounts for **1,486/1,486** executable-family paths, zero
whole-file candidates, seven symbol-scoped candidates and **856** file-level
blockers; **62/62** governed slice receipts pass. Slices 84-88 conserve five
additional exact ABI/authority/custody refusals. Slice 88 proves that the Myco
search-outcome guard cannot move into a read-only mirror or cross the current
exact-record profile without deleting dynamic property behavior. Slice 89 adds
one complete reference-only physical candidate for the impact planner's fixed
documentation-path decision. Slice 90 adds one typed `Verdict -> Verdict`
reference candidate for Tower-Citizen's closed K3 NOT table. The pinned
physical proof uses exhaustive `check`; direct canonical `flip` remains a
follow-on. Slice 91 adds one `Verdict x Verdict -> Verdict` reference candidate
for Tower-Citizen's exact nine-row K3 minimum. Its physical proof binds both
parameters and the result to typed Verdict values. Slice 92 adds the
complementary `Verdict x Verdict -> Verdict` K3 maximum for exported `vOr`.
Its independent physical proof binds both inputs and the result to Verdict type
ID `3`, executes all nine rows without fallback, and releases no authority.
Slice 93 proves exported `vAnd` is exactly superseded by the existing Slice 91
Fungi minimum and physical proof; a duplicate Fungi asset is refused. All four
legacy sources and their consumers remain active. Slice 94 refuses `allOf`:
the current scalar physical profile cannot preserve its arbitrary-length
Verdict-array boundary, empty→Unknown rule and malformed-element behavior.
Slice 95 retains the symmetric `anyOf` K3-maximum array fold at the same exact
container ABI exit; scalar `vOr` proof is not array parity.
Slices 96 and 97 prove exact reuse of the existing package-owned
`collapseVerdict` and `authorizeVerdict` flows across all three K3 rows and
their independent physical SLIDE/VOK lanes; no duplicate asset is admitted.
Slice 98 keeps the complete `decideAtBoundary` record, absent/present
diagnostic and optional exactly-once callback effect blocked until an exact
physical Option/record/callback ABI exists. Host reassembly is refused.
Slices 99-102 retain the two typed-array tensor helpers, N-way Verdict
consensus and binary64 confidence collapse at their exact container/numeric
ABI exits. Scalar K3 proof is not container parity; signed-i32 narrowing,
NaN-bearing Fungi source and host-projected folds are refused.
Slices 103-112 preserve the nominal boundary between arithmetic Trit and
governance Verdict. The equal numeric representation does not grant equal
authority: balanced-ternary SUM maps `-1 + -1` to `+1`. Physical Int erases
the arithmetic brand; physical Verdict launders it. The raw shared helpers
also retain binary64 validation, and the half-adder requires an exact branded
record. All ten scopes remain blocked without placeholder assets; focused
arithmetic/governance proof passes **19/19**, a direct branded-entry probe
passes **7/7**, TypeScript typecheck is clean and Tower-Citizen remains
**515/515**.
Slices 113-122 retain the adjacent TPL consensus, packing and stateful
simulator boundaries. Exact parity needs nominal arithmetic Trit, binary64
coercion, mutable typed memory, canary integrity, higher-order cleanup, active
governance capability identity and audit effects. State erasure must complete
before a failure crosses the boundary; ordinary Result propagation or a host
cleanup wrapper is not parity. All ten scopes remain blocked without
placeholder assets. TypeScript typecheck, the focused four-file **49/49** lane
and Tower-Citizen **515/515** pass with zero skips.
TypeScript/MJS consumers remain
active unless their individual physical/VOK and retirement gates say otherwise.
Repository-wide closure remains **UNKNOWN** until the crash-linked monolithic
lane is replaced by a bounded, resumable owner; no production, release,
signing or push authority is inferred.

Historical checkpoint (superseded for current routing): the bounded
thirty-slice batch through Slice 62 is fully
adjudicated and recorded in
[`docs/reports/fungi-conversion-batch-33-42-file-status.md`](reports/fungi-conversion-batch-33-42-file-status.md).
Slices 33, 34, 36 and 44 have complete physical `.slide` publication,
independent VOK re-admission and hostile-boundary evidence. Slice 42 is
superseded by the already-proved Slice 29 asset. Slice 35 remains an incomplete
helper decomposition; Slice 45 has reference differential evidence but no
two-argument physical admission; every other Slice 37-62 scope is explicitly
blocked at a verified language, physical ABI, host-authority, source-domain or
custody boundary. No blocked scope has a placeholder `.fungi` asset and no
refusal is counted as conversion success.

The conserved queue accounts for **1,458/1,458** executable-family paths with
zero whole-file candidates, seven symbol-scoped candidates and **829**
file-level blockers. The batch closure receipts pass **3/3**, Golden remains
**11/11 checked + 11/11 execution**, and the newest owning-package check is
Sentinel State **26/26**. TypeScript/MJS sources and consumers remain active;
literal retirement, consumer switching, production admission, signing and
release are not authorized. Crash-linked full tooling, normal phase-close,
`graph-all` and monolithic memory evaluation remain excluded, so repository-
wide closure is **UNKNOWN**. The last published canonical aggregate remains
**100/100 packages and 9,612 tests**; it is historical evidence, not a fresh
batch-wide rerun.

Conversion slices were then paused for the private-skill repository custody
gate. The `writing-fungi` repository is privately verified at `d2d955e`; the
`translating-typescript-to-fungi` repository is privately verified at
`9654753`. Each repository scans its current corpus and every bounded reachable
Git blob, carries an independent removed-history refusal test, runs its pinned
private `verify` workflow, exposes private vulnerability reporting, and
protects `main` with the required green check, linear history, resolved
conversations and no administrative bypass. Both private workflows pass on the
named commits, and GitHub reports both repositories as `PRIVATE`. This closes
private repository custody only; no TypeScript retirement, signing, production
or release authority follows. The pin-bound capability reconciliation is now
complete at SLIDE `99a75a6`: the independently checked 91-file reference
manifest and **1,015/1,015** SLIDE suite establish the exact bounded profile
recorded in `reports/slide-capability-reconciliation-slice-63-2026-08-13.md`.
Slice 63 may resume only within that profile and remains subject to physical
`.slide` publication, independent VOK re-admission and differential proof.

The prior thirty-second conversion slice uses local SLIDE `6de4d91` to
publish, independently re-admit, and execute the app-kernel's exact private
literal-verification decision through a typed Boolean boundary. It changes no
SLIDE contract, registry, or limit. SLIDE passes **1,006/1,006 across 101
suites**; its 91-file tool manifest is
`sha256:b07a9e75b6cb2377fb964bce64f0d37ddb4ff0427cf44776f9ac069ae8ff9b32`,
its V2 contract partition covers 96 files, and the catalog covers 101 files.
Complete current security closure remains non-authorizing at K3 `0`.

Thirty-second physical conversion slice 2026-08-12: the localhost candidate
was refused because the selected physical profile has exact trim but no
lowercase operation; frontend expressibility was not recast as physical
parity. The replacement proof admits only private
`registry-index.ts#isLiteralVerificationSuccess`. Its complete
`boolean | "no-key"` source union maps through an explicit physical ABI:
`true -> 1 -> true`, `false -> 0 -> false`, and
`"no-key" -> -1 -> false`; terminal `_ =>` returns false for every surplus
i32 without truthiness or coercion. Strict checking is clean, differential
parity is **2/2**, app-kernel is **231/231**, and independent SLIDE/VOK is
**1/1** with zero skips. The governed manifest focus is **28/28**, while the
canonical owner passes **100/100 packages and 9,612 tests in 284.5 seconds**.
The private translation skill records the reusable closed-union ABI rule at
`0b60eb7`; `writing-fungi` needs no duplicate change. TypeScript, signature
verification, registry admission and both callers remain active. Crash-linked
full tooling, normal phase-close, graph-all and monolithic memory evaluation
remain excluded, so repository-wide closure remains **UNKNOWN**.

Before Slice 31, the conversion lane now has a fail-closed reusable hardening
gate. Failed package children retain bounded digest-bound evidence; Galerina
and SLIDE share the exact non-authorizing `zt.error-envelope.v1` data contract
rather than ambient logging authority; every new conversion report requires a
machine-checked skill/threadability/classification/closure receipt; and bounded
closure receipts validate evidence without relaunching the crash-linked
aggregates. Queue schema v2 now preserves exact `WHOLE_FILE` versus `SYMBOLS`
authority. The conserved queue accounts for **1,450/1,450** executable-family
paths: **629** are bootstrap floors, **821** remain file-level blocked, zero
whole-file candidates are admitted, and exactly one scoped candidate is bound
to `cli.ts#mark`.

Both Galerina source manifests are now bound to the exact current portable-VEO
policy and verifier context, and both committed physical `.slide` publications
were regenerated through the pinned tool. Contract 85 source-free execution
and the complete **19,683-vector** Contract 86 K3 proof remain executable;
caller-owned disposable trust is now refused and cannot mint a deployment
authentication handle. External deployment authentication, signing, platform
durability and production authority remain explicit later exits. TritMesh:QL
is excluded from the admitted mechanical-conversion scope until its six scan
findings close; this exclusion is not a claim that the component is secure.

Thirty-first physical conversion slice 2026-08-12: the first selected JSON
safe-integer candidate was refused before implementation. Current checked-
Fungi SLIDE maps `Int` to physical i32, which cannot prove the TypeScript
source domain through `2^53 - 1`; the exact candidate remains blocked until a
reviewed typed `Int64` SLIDE/VOK boundary exists. The replacement proof admits
only the private `mark` symbol in the test CLI, not its sibling parsing,
rendering, I/O or exit behavior. Package-owned pure
`mark(ok: Bool) -> String` preserves the complete two-value Unicode marker
mapping. Strict checking is clean, typed interpretation plus signed/admitted
Wasm passes **2/2**, and the owning package passes **43/43**. Independent
SLIDE publishes and re-admits one physical `.slide`, verifies both typed VOK
String receipts (**1/1**, zero skips), and refuses missing, surplus, wrong-
typed and non-Boolean arguments, insufficient work, source, receipt, every
safe-value envelope byte and artifact mutation. The governed manifest focus
passes **35/35** with zero skips. The private translation skill now conserves
symbol-vs-file authority and requires source-domain-to-physical-width checks
at commit `c06c72b`; the writing skill needs no change. TypeScript, `mark`,
`printHuman` and all consumers remain active. Crash-linked full tooling,
normal phase-close, graph-all and monolithic memory evaluation remain excluded,
so repository-wide closure remains **UNKNOWN**.

Slice 32 bounded owners are current: Golden **11/11 checked + 11/11
execution**, retirement **1,451 executable-family paths / 135 source Fungi**,
queue **1,451/1,451** with **629** floors, **822** file-level blocked paths,
zero whole-file candidates and one scoped candidate, package graph **100
packages / 201 outputs**, project graph **5/5**, KB graph **4/4**, Fungi
inventory **135**, semantic graph **3/3 with 948 test nodes**, code index
**974**, canonical owner **100/100 packages and 9,612 tests in 284.5 seconds**,
canonical claims **7/7**, and roadmap/subway **5/5**. Both navigation indexes
are refreshed and verified against the final local commit before handoff; they
grant no authority.

The last pre-exclusion aggregate custody baseline was green: normal phase-close
passed every blocking gate in **660.4s**, the direct aggregate passed **100/100 packages and
9,556/9,556 tests** in **293.7s**, and exhaustive phase-close passes every
blocking gate in **844.9s**. The first exhaustive attempt refused only at the
package aggregate after all preceding gates passed; the direct owner rerun and
one unchanged-tree terminal retry both passed. The refusal remains part of the
evidence record and is not relabelled as a pass. A fresh four-repository
security recheck remains an explicit pre-conversion exit.

Thirtieth physical conversion slice 2026-08-12: the reports package's private
`selectReportStatus` decision now has package-owned pure
`selectReportStatus(input: ReportStatusCounts) -> String`. The nominal record
preserves the exact TypeScript input shape and field order. The flow preserves
the complete 27-vector `{-1, 0, 1}^3` priority cube as
`critical > error > warning > ok`; the public `summarizeDiagnostics` caller,
typed interpreter and signed/admitted Wasm differential pass **2/2**.
Independent SLIDE publishes and re-admits one physical `.slide`, then verifies
all 27 typed VOK String receipts (**1/1**, zero skips) under pinned registry
`slide.registry.executable-gir.v2c-bounded-wide-control-flow.v1` with digest
`d805dae4b822392e5092126ce4f0fb27e8bfa6aa2de8862ee88e09e23eed43cc`.
Missing, surplus, inherited, accessor and proxy record shapes, float and NaN
fields, wrong arity, inadequate work, source, receipt, every safe-value
envelope byte, and artifact mutation refuse. The governed tooling manifest was
also reconciled with the physical proof corpus: 22 previously unlisted
Fungi-to-SLIDE tests are now present in both exact command and subject sets,
which conserve **131/131** paths with zero duplicates; the focused manifest,
tooling-contract and runner-policy proof passes **27/27**. TypeScript,
`selectReportStatus`, `summarizeDiagnostics`, and every consumer remain active.
The serial canonical owner passes **100/100 packages and 9,608 tests in
442.6s** with count publication; the exact compiler rerun is **6,382/6,382**.
The earlier package-concurrent attempt's single compiler child refusal remains
in the record. Both private Fungi skills were reviewed and independently
verified at translation-skill commit `4fe934a` and writing-skill commit
`f92c5ab`; the translation workflow now requires a skill update or explicit
`NO_SKILL_UPDATE` record at every slice close.
Generated-owner closure is refreshed below before this slice is called
complete; crash-linked full tooling, normal phase-close, graph-all, and
monolithic memory evaluation remain excluded.

Slice 30 bounded owners are current: Golden **11/11 checked + 11/11
execution**, retirement **1,449 executable-family paths / 133 source Fungi**,
package graph **100 packages / 201 outputs**, project graph **5/5**, KB graph
**4/4**, Fungi inventory **133**, semantic graph **3/3 with 944 test nodes**,
code index **974**, canonical rendered claims **7/7**, roadmap/subway **5/5**,
and the path-leak audit clean. The semantic graph's local K3 `1` is navigation
and assurance evidence only; it grants no production authority.
The primary codebase graph conserves **51,014 nodes / 51,013 expected** and
**136,201 edges / 136,200 expected** at its exact indexed head. Myco indexes
**5,107 files / 77,818 terms** and directly locates the package-owned
`selectReportStatus` flow. Both indexes remain navigation, not authority.

Twenty-ninth physical conversion slice 2026-08-12: CPU kernels' exported
`requiresLowBitKernel` decision now has exact package-owned pure
`requiresLowBitKernel(inputType: String, operation: String) -> Bool`. The flow
accepts only the two fields observed by the source rather than widening the
physical boundary to the complete plan record. It preserves all 42 declared
data-type and operation pairs exactly; eight hostile String pairs return false
and cannot gain low-bit status. The differential proof passes **2/2**.
Independent SLIDE publishes and re-admits one physical `.slide`, then verifies
all 50 declared-plus-hostile typed VOK Bool receipts (**1/1**, zero skips)
under pinned registry
`slide.registry.executable-gir.v2c-bounded-wide-control-flow.v1` with digest
`d805dae4b822392e5092126ce4f0fb27e8bfa6aa2de8862ee88e09e23eed43cc`.
Wrong arity/type, invalid Unicode, inadequate work, source, receipt, every
safe-value envelope byte, and artifact mutation refuse. Strict Fungi checking
is clean, CPU kernels are **5/5 across two suites**, compiler is **6,382/6,382
across 1,259 suites**, and the monitored canonical owner passes **100/100
packages and 9,606 tests in 287s** with captured exit code 0. Golden remains
current at **11/11 checked examples and 11/11 execution vectors**; retirement
derives **1,448** executable-family paths and **132** source Fungi assets.
TypeScript, `requiresLowBitKernel`, `validateCpuKernelPlan`, report generation,
and all consumers remain active; repository-wide closure remains **UNKNOWN**
because crash-linked full tooling, normal phase-close, graph-all, and
monolithic memory evaluation remain excluded.

Twenty-eighth physical conversion slice 2026-08-12: the private `maxClass`
fold in `governance-diff.ts` now has exact package-owned pure
`maxChangeClass(left: String, right: String) -> String`, with supporting
normalization and rank flows in the existing governance qualifier asset. It
preserves `neutral < tightening < expansion < experimental`, all 16 typed
pairs, and left-biased ties. Every unknown physical String becomes conservative
`experimental`; the differential proof passes **2/2**. The first physical
probe correctly refused a depth-three `maximum -> rank -> normalize` shape.
The final source uses ordered checks after normalization and stays within the
verified depth-two ceiling without a SLIDE change. Independent SLIDE publishes
and re-admits one physical `.slide`, then verifies the full declared-plus-
hostile String matrix (**1/1**, zero skips) under pinned registry
`slide.registry.executable-gir.v2c-bounded-wide-control-flow.v1` with digest
`d805dae4b822392e5092126ce4f0fb27e8bfa6aa2de8862ee88e09e23eed43cc`.
Wrong arity/type, invalid Unicode, inadequate work, source, receipt, envelope,
and artifact mutation refuse. Strict Fungi checking is clean, compiler is
**6,382/6,382 across 1,259 suites**, and the monitored canonical owner passes
**100/100 packages and 9,604 tests in 310.6s** with captured exit code 0.
Golden is current at **11/11 checked examples and 11/11 execution vectors**;
retirement derives **1,447** executable-family paths and **131** source Fungi
assets. TypeScript, `CLASS_RANK`, `diffGovernance`, and all consumers remain
active; repository-wide closure remains **UNKNOWN** because crash-linked full
tooling, normal phase-close, graph-all, and monolithic memory evaluation remain
excluded.

Twenty-seventh physical conversion slice 2026-08-12: Tower-Citizen's exported
`permitData` decision now has exact package-owned pure
`s4PermitData(state: Int) -> Bool` in its existing transport FSM asset. It
preserves the frozen encoding exactly: only `Established` (`0`) returns true;
`Recovering`, `Closed`, and every unknown signed Int32 encoding return false.
The differential proof passes **2/2**. Independent SLIDE publishes and
re-admits one physical `.slide`, then verifies seven typed VOK Bool receipts
(**1/1**, zero skips). This comparison needs no optional operation registry;
the proof pins its exact absence. Wrong arity/type, non-finite or fractional
numbers, out-of-range Int, inadequate work, and source, receipt, envelope, or
artifact mutation refuse. Strict Fungi checking is clean, Tower-Citizen is
**507/507 across 59 suites**, and the monitored canonical owner passes
**100/100 packages and 9,602 tests in 301.0s** with captured exit code 0.
Golden is current at **11/11 checked examples and 11/11 execution vectors**.
Retirement derives **1,446** executable-family paths and **131** source Fungi
assets. The complete transport FSM, key custody, timeouts, TypeScript, and all
consumers remain active; repository-wide closure remains **UNKNOWN** because
crash-linked full tooling, normal phase-close, graph-all, and monolithic memory
evaluation remain excluded.

Twenty-sixth physical conversion slice 2026-08-12: exported `effectsSubset`
now has exact package-owned pure `effectsSubsetFungi(required: Int, declared:
Int) -> Bool`. It preserves JavaScript signed-32-bit
`(required & declared) === required` semantics for the complete named boundary
matrix. Equality is routed as a Bool condition with explicit true and terminal
false exits; no `else`, `else if`, exception, or loop form is introduced. The
differential proof passes **1/1**. Independent SLIDE publishes and re-admits
one physical `.slide`, then verifies fourteen typed VOK Bool receipts (**1/1**,
zero skips) under pinned registry
`slide.registry.executable-gir.v2c-bitwise-and.v1` and exact descriptor digest
`361f086de7b88928cde0b49c02ce480669192f16e3494353e9e82a2962a40a8c`.
Wrong arity/type, NaN, infinity, fraction, out-of-range Int, inadequate fuel,
and source, receipt, envelope, or artifact mutation refuse. Strict Fungi
checking is clean, compiler is **6,380/6,380**, and the monitored canonical
owner passes **100/100 packages and 9,600 tests in about 282s** with captured
exit code 0. Retirement derives **1,445** executable-family paths and **131**
source Fungi assets. Effect-name derivation, mask provenance, TypeScript, and
all consumers remain active; repository-wide closure remains **UNKNOWN**
because crash-linked full tooling, normal phase-close, graph-all, and monolithic
memory evaluation remain excluded.

Twenty-fifth physical conversion slice 2026-08-12: exported
`computeExecutionSignature` now has exact package-owned pure
`computeExecutionSignatureFungi`. It returns the closed eight-field
`ExecutionSignatureFungi` record, preserving seven caller-derived Int facts,
one Bool fact, and every camel-case field name unchanged. It performs no
arithmetic, coercion, validation, hashing, or authority inference. The
differential proof passes **1/1** over four boundary vectors. Independent
SLIDE publishes and re-admits one physical `.slide`, then verifies four typed
VOK record receipts (**1/1**, zero skips). The pass-through record needs no
optional operation registry; the proof pins that absence and exact record
descriptor digest
`sha256:1be2ea80225038e88d1fa3b9a48a0863142081ee1bdd3b0d3284c6fd85a121ab`.
Wrong arity/type, NaN, infinity, out-of-range Int, inadequate fuel, and source,
receipt, envelope, or artifact mutation refuse. Strict Fungi checking is
clean, compiler is **6,379/6,379**, Golden Pack is **11/11**, and the
canonical owner passes **100/100 packages and 9,599 tests in 274.6s**.
Retirement records **1,444** executable-family paths and **130** source Fungi
assets. TypeScript, governance-verifier derivation, proof builders, signing,
hashing, caching, and all consumers remain active; repository-wide closure
remains **UNKNOWN** because crash-linked full tooling, normal phase-close, and
monolithic memory evaluation remain excluded.

Twenty-fourth physical conversion slice 2026-08-12: exported
`sharesGovernanceShape` now has exact package-owned pure
`sharesGovernanceShapeFungi`. It compares only the two extracted signature-hash
Strings byte-for-byte. It deliberately performs no trimming, normalization,
hash-format validation, or authentication; equality means only that the two
provided values are equal. The differential proof passes **1/1**. Independent
SLIDE publishes and re-admits one physical `.slide`, then verifies **14**
canonical and hostile typed VOK Bool vectors (**1/1**, zero skips). Wrong
arity/type, lone-surrogate input, inadequate fuel, and source, receipt,
envelope, or artifact mutation refuse under pinned registry
`slide.registry.executable-gir.v2c-immutable-value-ops.v1` with digest
`956e5f12ea00599f67fc4892774c01b78bedcc5d630df70f0164730ee8a25703`.
Strict Fungi checking is clean, compiler is **6,378/6,378**, Golden Pack is
**11/11**, and the canonical owner passes **100/100 packages and 9,598 tests
in 278.7s**. Retirement records **1,443** executable-family paths and **129**
source Fungi assets. TypeScript, `ProofGraph` extraction, and all consumers
remain active; repository-wide closure remains **UNKNOWN** because crash-linked
full tooling, normal phase-close, and monolithic memory evaluation remain
excluded.

Twenty-third physical conversion slice 2026-08-12: the Boolean authority
decision inside exported `canHonour` now has exact package-owned pure
`canHonourFungi`. Four restricted ceiling names return only their corresponding
capability Bool, `unrestricted` returns true, and the terminal wildcard returns
false. The RED differential proof found that the TypeScript `Record` lookup
treated hostile `"__proto__"` as a truthy inherited object and therefore
returned success. The live TypeScript adapter now uses a prototype-free `Map`
lookup, so the Fungi and TypeScript boundaries both deny it. The complete
declared, absent, unknown and hostile differential matrix passes in the focused
**20/20** lane. Independent SLIDE publishes and re-admits one physical
`.slide`, then verifies **56** typed VOK Bool receipts (**2/2** combined
physical tests, zero skips). Wrong type/arity, invalid Unicode, inadequate fuel
and source, receipt, envelope or artifact mutation refuse under pinned registry
`slide.registry.executable-gir.v2c-bounded-wide-control-flow.v1`. Strict Fungi
checking is clean, compiler is **6,377/6,377**, Golden Pack is **11/11**, and
the canonical owner passes **100/100 packages and 9,597 tests in 275.7s**.
Retirement remains **1,442** executable-family paths and **128** source Fungi
assets. TypeScript retains diagnostic construction, host resolution and all
consumers; repository-wide closure remains **UNKNOWN** because crash-linked
full tooling, normal phase-close and monolithic memory evaluation remain
excluded.

Twenty-second physical conversion slice 2026-08-12: exported `resolveHost` now
has exact package-owned pure `resolveHostFungi` in a dedicated one-record Fungi
asset. The physical adapter maps TypeScript absence to `"<undeclared>"`; the
three declared names preserve every exact Boolean and custody String, while all
other Strings return the no-capability record. These are capability claims, not
live platform attestation. Declared, absent, unknown, prototype-shaped,
whitespace, case, Unicode and embedded-NUL differential vectors pass **1/1**.
The first physical RED exposed repeated literal lowering over the fixed
32-instruction ceiling. SLIDE `42b94af` now reuses immutable Boolean and integer
constants only inside their owning basic block; it raises no limit and widens no
registry, with the affected neighborhood **27/27**. Independent SLIDE publishes
and re-admits one physical `.slide`, then verifies thirteen typed VOK record
receipts (**1/1**, zero skips). Wrong type/arity, invalid Unicode, inadequate
fuel and source, receipt, envelope or artifact mutation refuse. Strict Fungi
checking is clean, compiler is **6,376/6,376**, Golden Pack is **11/11**, and
the canonical owner passes **100/100 packages and 9,596 tests in 274.9s**.
Retirement records **1,442** executable-family paths and **128** source Fungi
assets. TypeScript, the host registry and all consumers remain active;
repository-wide closure remains **UNKNOWN** because crash-linked full tooling,
normal phase-close and monolithic memory evaluation remain excluded.

Twenty-first physical conversion slice 2026-08-12: exported `dischargeTrust`
now has exact package-owned pure `dischargeTrustFungi` in the governed
hardening trust module. The physical boundary replaces TypeScript's optional
Boolean with typed K3 verification evidence: false maps to Deny, absence maps
to Unknown, and true maps to Allow. Current Deny is sticky; otherwise the
verification verdict is returned. The complete 3 x 3 differential table passes
**1/1**. Independent SLIDE publishes and re-admits one physical `.slide`, then
verifies all nine typed VOK Verdict receipts (**1/1**, zero skips). Wrong
type/arity, inadequate fuel and source, receipt, envelope or artifact mutation
refuse. The flow requires no registry-set authority. Strict Fungi checking is
clean, compiler is **6,375/6,375**, Golden Pack is **11/11**, and the canonical
owner passes **100/100 packages and 9,595 tests in 277.2s**. Retirement records
**1,441** executable-family paths and **127** source Fungi assets. TypeScript
and all consumers remain active; repository-wide closure remains **UNKNOWN**
because crash-linked full tooling, normal phase-close and monolithic memory
evaluation remain excluded.

Twentieth physical conversion slice 2026-08-12: exported `spillRetype` now has
the exact package-owned pure `spillRetypeFungi` decision in the governed
hardening trust module. It returns a closed record whose `retypedTo` field is
typed K3 Deny, whose code is `FUNGI-HARDEN-007`, and whose reason is byte-exact
to the live TypeScript diagnostic. Differential evidence proves the Deny cannot
cross `boundaryTrusted` and remains contagious under `combineTrust` (**1/1**).
The first physical RED exposed an identifier-boundary mismatch rather than a
K3 gap: Fungi's external descriptor admits camelCase `retypedTo`, while the
internal SLIDE GIR grammar is lower-snake. SLIDE `4024d39` now maps ordered
members to deterministic internal slots and preserves the authenticated
external descriptor unchanged; construction and projection regressions pass
**36/36**. Independent SLIDE publishes and re-admits one physical `.slide`,
then verifies the exact typed VOK record receipt (**1/1**, zero skips); wrong
arity, inadequate fuel and source, receipt, envelope or artifact mutation
refuse. Compiler is **6,374/6,374**, Golden Pack **11/11**, and the canonical
owner is **100/100 packages and 9,594 tests in 290.2s**. Retirement records
**1,440** executable-family paths and **127** source Fungi assets. TypeScript,
the governance verifier and all consumers remain active; repository-wide
closure remains **UNKNOWN** because crash-linked full tooling, normal
phase-close and monolithic memory evaluation remain excluded.

First physical conversion slice 2026-08-11: the four closed Tri operations in
`galerina-core-logic/src/index.ts` now have a package-owned typed `Verdict`
translation at `src/self-hosted/tri-ops.fungi`. Strict Galerina checking reports
zero errors and zero governance warnings; canonical GIR/WAT matches TypeScript
over the complete 3 unary plus 9 binary K3 vectors; and independent SLIDE
builds four physical `.slide` exports, re-admits them, executes every vector
through VOK typed receipts, rejects invalid Verdict arguments and refuses a
one-byte artifact mutation. This is a reference-only, non-retiring slice: the
TypeScript source and consumers remain active, repository retirement counts do
not decrease, and production/signing/durability authority remains closed.

Second physical conversion slice extension 2026-08-11: the compiler-side
`combineTrust`, `boundaryTrusted`, `trustName` and `refute` functions now have a
package-owned typed `Verdict`/`Bool`/`String` translation at
`galerina-core-compiler/src/self-hosted/hardening-trust-boundary.fungi`.
Strict checking reports zero errors and warnings across four flows; the typed
interpreter plus canonical GIR/WAT match the complete nine-row conjunction,
three-row release, three-row trust-name and zero-argument refutation tables; and the owning
compiler package passes **6,344/6,344**. Clean SLIDE `ac8a041` required no
source change: it builds four physical exports, independently re-admits all
sixteen positive VOK vectors, keeps deny and unknown closed, and refuses source,
argument and physical-artifact mutations (**3/3** focused). Current repository
closure is **100/100 packages / 9,556 tests / 0 failures** in **311.9s**,
governed tooling **597 total / 585 pass / 12 intentional skips / 0 fail** in
**85.7s**, graph **7/7**, canonical consumers **7/7**, Golden **11/11 checked +
11/11 vectors**, and
every normal phase-close blocking gate green in **704.8s**. This remains a
non-retiring physical proof, not release, production, bootstrap-fixpoint or
TypeScript-retirement authority.

Fourth physical conversion slice 2026-08-11: the sentinel-power package's
private `powerRank` decision in `power-governor.ts` now has an exact package-
owned pure String-to-Int translation in `src/self-hosted/power-governor.fungi`.
The mapping is `native -> 0`, `simd -> 1`, `shadow -> 2`, and every other
String `-> -1`. Strict checking reports **0 errors / 0 governance warnings**;
all eight canonical and hostile vectors agree across typed interpretation and
signed/admitted Wasm, the focused proof is **1/1**, and the owning package is
**18/18** with zero skips. Clean SLIDE `ac8a041` publishes one physical
`.slide`, independently re-admits it through VOK, executes all eight vectors,
and refuses wrong typed arguments, an unpaired surrogate, source mutation and
a one-byte artifact mutation (**1/1**, zero skips). The TypeScript helper and
public caller remain active. This reference-only proof grants no consumer-
switch, bootstrap, production, hardware, release or retirement authority.
Repository-wide closure remains **UNKNOWN** because the crash-linked full
tooling and normal phase-close processes are deliberately excluded.

Third physical conversion slice 2026-08-11: the compiler's private
`isCompatibleType` decision in `plugin-schema.ts` now has a package-owned pure
String-to-Bool translation at
`galerina-core-compiler/src/self-hosted/plugin-type-compatibility.fungi`.
Strict checking, the complete 7 x 7 canonical matrix, seven hostile String
pairs, the typed interpreter and signed/admitted Wasm all agree; the compiler
package passes **6,346/6,346**. Clean SLIDE `ac8a041` required no source change:
it publishes one physical `.slide`, independently re-admits and executes all
canonical and hostile pairs, and refuses wrong typed arguments, source
mutation and a one-byte artifact mutation (**1/1**, zero skips). The current
aggregate is **100/100 packages / 9,558 tests / 0 failures** in **323.0s**;
governed tooling is **598 total / 585 pass / 13 intentional skips / 0 fail**
in **82.6s**; graph and canonical count consumers are **7/7**. Normal
phase-close is the remaining repository exit. The TypeScript helper and caller
remain active; this proof grants no plugin, consumer-switch, bootstrap,
production, release or retirement authority.

Fifth physical conversion slice 2026-08-11: the compiler's private
`is64BitWatType` decision in `wat-emitter.ts` now has a package-owned pure
String-to-Bool translation at
`galerina-core-compiler/src/self-hosted/wat-64-bit-type.fungi`. It returns true
only for exact `Int64` or `UInt64`. Isolated strict checking is clean; the
typed interpreter, signed/admitted Wasm and public WAT caller proof pass
**3/3**; and the compiler package passes **6,351/6,351**. Clean SLIDE
`ac8a041` publishes one physical `.slide`, independently re-admits it through
VOK, executes nine canonical and hostile vectors, and refuses malformed typed
arguments, an unpaired surrogate, source mutation and a one-byte artifact
mutation (**1/1**, zero skips). The TypeScript helper and callers remain
active. This reference-only proof grants no consumer-switch, bootstrap,
production, release or retirement authority. Repository-wide closure remains
**UNKNOWN** because the crash-linked full tooling and normal phase-close
processes are deliberately excluded.

Sixth physical conversion slice 2026-08-11: the compiler's private
`isValidStrategy` decision in `runtime/retryPolicy.ts` now has a package-owned
pure String-to-Bool translation at
`galerina-core-compiler/src/self-hosted/retry-strategy.fungi`. It returns true
only for exact `none`, `linear` or `exponential_backoff`. The typed interpreter,
signed/admitted Wasm and public `parseRetryPolicy` caller proof pass **3/3**;
the compiler package passes **6,354/6,354**. Clean SLIDE `ac8a041` publishes
one physical `.slide`, independently re-admits it through VOK, executes ten
canonical and hostile vectors, and refuses malformed typed arguments, an
unpaired surrogate, source mutation and a one-byte artifact mutation (**1/1**,
zero skips). The TypeScript predicate and callers remain active. This
reference-only proof grants no consumer-switch, bootstrap, production,
release or retirement authority. Repository-wide closure remains **UNKNOWN**
because the crash-linked full tooling and normal phase-close processes are
deliberately excluded.

Seventh physical conversion slice 2026-08-12: the compiler's private
five-rank qualifier decision in `governance-diff.ts` now has exact
package-owned `qualifierRank` and `qualifierEscalated` flows in
`galerina-core-compiler/src/self-hosted/governance-qualifier-escalation.fungi`.
Unknown Strings preserve rank zero. Public-caller, typed-interpreter and
signed/admitted-Wasm parity pass **2/2**, and the complete compiler package is
**6,354/6,354**. Independent SLIDE `71abe86` selects its existing exact
wide-control registry by lowered block count; the focused SLIDE neighborhood
passes **71/71** and still refuses beyond the unchanged sixteen-block ceiling.
One physical `.slide` is published and independently re-admitted through VOK;
the complete 11 x 11 canonical-plus-hostile matrix is verified through typed
Bool receipts, while malformed arguments, an unpaired surrogate, source
mutation and one-byte artifact mutation refuse (**1/1**, zero skips). The
TypeScript helper and callers remain active. This grants no consumer-switch,
bootstrap, production, release or retirement authority; repository-wide
closure remains **UNKNOWN** because crash-linked full tooling and normal
phase-close remain excluded.

Eighth physical conversion slice 2026-08-12: the naming tool's private
`isImplicitReturnType` decision in `naming-checker.ts` now has an exact
package-owned pure String-to-Bool translation at
`galerina-devtools-naming/src/self-hosted/implicit-return-type.fungi`. It uses
the closed immutable String edge-trim operation and returns true only for
`""`, `"void"`, or `"Void"`. The real public `checkNaming` caller and typed
Fungi interpreter agree across 15 canonical and hostile Strings (**2/2**), and
the naming package passes **17/17**. Independent SLIDE `dc1add7` adds Contract
83/opcode 43, passes its focused compiler/VOK/package/contract neighborhood
**101/101**, publishes one physical `.slide`, independently re-admits it and
verifies typed Bool receipts, while malformed arguments, work exhaustion,
source mutation and one-byte artifact mutation refuse (**1/1**, zero skips).
The complete Galerina package owner passes **100/100 packages and 9,568 tests**
in **274.9s**; graph generation/check is **7/7** and semantic outputs are
**3/3** with 897 test nodes. TypeScript and all consumers remain active. This
reference-only proof grants no consumer-switch, production, release or
retirement authority; crash-linked full tooling and normal phase-close remain
excluded, so repository-wide closure remains **UNKNOWN**.

Ninth physical conversion slice 2026-08-12: the naming tool's private
`isGenericTypeName` decision in `naming-checker.ts` now has an exact
package-owned pure String-to-Bool translation at
`galerina-devtools-naming/src/self-hosted/generic-type-name.fungi`. It reuses
the closed immutable String edge-trim operation and returns true only for exact
`Any`, `Object`, or `unknown`. The real public `checkNaming` caller and typed
Fungi interpreter agree across 18 canonical and hostile Strings (**2/2**), and
the naming package passes **19/19**. Independent SLIDE `dc1add7` needs no
registry widening: it publishes one physical `.slide`, independently re-admits
it through VOK and verifies typed Bool receipts, while malformed arguments,
work exhaustion, source mutation and one-byte artifact mutation refuse
(**1/1**, zero skips). The complete Galerina package owner passes **100/100
packages and 9,570 tests** in **279.7s** with captured exit code 0. TypeScript
and all consumers remain active; repository-wide closure remains **UNKNOWN**.

Tenth physical conversion slice 2026-08-12: Tower-Citizen's exported
`authorize` trust-boundary decision now has package-owned `authorizeVerdict`
in `galerina-tower-citizen/src/self-hosted/authorization-boundary.fungi`.
Exhaustive typed `check` returns true only for exact Allow; Unknown and Deny
remain false. Differential parity is **2/2**, the complete Tower package at
that slice is **503/503**, and independent SLIDE `dc1add7` publishes and
re-admits one physical `.slide` through VOK with typed Bool receipts (**1/1**,
zero skips). Malformed arguments and source/artifact mutation refuse. The
TypeScript function and callers remain active; no production or retirement
authority follows.

Eleventh physical conversion slice 2026-08-12: the adjacent exported
`collapse` decision now has package-owned `collapseVerdict` in the same Fungi
asset. Exact Allow maps to `"allow"`; Unknown and Deny map to `"deny"`.
Differential parity is **2/2**, the combined authorization/collapse
neighborhood is **4/4**, Tower-Citizen is **505/505**, and one independently
admitted physical `.slide` returns typed String receipts through VOK (**1/1**,
zero skips; combined physical neighborhood **2/2**). The monitored complete
owner passes **100/100 packages and 9,574 tests in 277.8s** with captured exit
code 0. Retirement records **1,430** executable-family paths and **120**
`.fungi` source assets. TypeScript and every consumer remain active;
repository-wide closure remains **UNKNOWN**.

Twelfth physical conversion slice 2026-08-12: the compiler's exported
`normalizeCapability` admission helper now has exact package-owned
`normalizeCapability` in
`galerina-core-compiler/src/self-hosted/capability-normalization.fungi`.
Before translation, hostile regression evidence exposed and closed a
prototype-inheritance defect in the retained TypeScript lookup: only five own
alias entries can now normalize, while every other String remains exact.
Typed Fungi and the real public admission caller agree across 18 canonical and
hostile Strings (**10/10** combined), and the compiler package is
**6,357/6,357**. Independent SLIDE `dc1add7` selects the pinned bounded
wide-control registry, publishes one physical `.slide`, independently re-admits
it through VOK and verifies typed String receipts (**1/1**, zero skips).
Malformed arguments, invalid UTF-16, work exhaustion and source/artifact
mutations refuse. The complete owner passes **100/100 packages and 9,577 tests
in 274.0s**. TypeScript and every consumer remain active; repository-wide
closure remains **UNKNOWN**.

Thirteenth physical conversion slice 2026-08-12: exported `normaliseFloor` now
has exact package-owned `normaliseFloor` in
`galerina-core-compiler/src/self-hosted/floor-normalisation.fungi`. A hostile
test first exposed and closed the retained TypeScript helper's prototype-
inheritance defect; only five own aliases can normalize and every other String
remains exact. Typed Fungi agrees over 18 canonical and hostile Strings, while
the real governance verifier emits the canonical `dag_check` obligation for
each alias (**4/4**). The compiler package passes **6,361/6,361**. Independent
SLIDE `dc1add7` uses the unchanged pinned bounded-wide-control registry,
publishes one physical `.slide`, independently re-admits it through VOK and
verifies typed String receipts (**1/1**, zero skips). Malformed arguments,
invalid UTF-16, work exhaustion and source/artifact mutations refuse. The first
aggregate failed closed at final count publication; an unchanged-tree retry
passes **100/100 packages and 9,581 tests in 280.1s**. TypeScript and every
consumer remain active. The shared twelfth/thirteenth bounded owner wave is
current: graph **7/7**, semantic **3/3** with 908 test nodes, roadmap **5/5**,
canonical **7/7** plus self-test, Golden **11/11 checked + 11/11 execution**,
and retirement, percentage, status, code-index, pinned SLIDE, path-leak and
private-document checks all pass. Crash-linked full tooling and normal
phase-close remain excluded, so repository-wide closure remains **UNKNOWN**.

Fourteenth physical conversion slice 2026-08-12: the package resolver's private
`stripQuotes` helper now has exact package-owned
`stripPackageScalarQuotes` in
`galerina-core-compiler/src/self-hosted/package-scalar-quote-stripping.fungi`.
The real `loadPackageManifest` caller and typed Fungi candidate agree over
balanced, unbalanced and mixed quotes, empty quoted values, prototype names,
Unicode normalization variants and embedded NUL (**2/2**). Independent SLIDE
`053cc75` adds Contract 84 as a successor registry with canonical `\\uXXXX`
source escapes and immutable UTF-16 text slicing; the frozen predecessor
refuses opcode 44. One physical `.slide` is independently re-admitted through
VOK with typed String receipts (**1/1**, zero skips), while malformed input,
surrogate-splitting boundaries, work exhaustion and source/artifact mutations
refuse. The focused neighborhood passes **70/70**, the compiler package passes
**6,363/6,363**, and the canonical owner passes **100/100 packages and 9,583
tests in 274.8s**. Retirement records **1,434** executable-family paths,
**489** source `.ts` paths and **123** source `.fungi` assets. TypeScript and
every consumer remain active; repository-wide closure remains **UNKNOWN**.

Fifteenth physical conversion slice 2026-08-12: exported
`tensorElementTypesCompatible` now has exact package-owned
`tensorElementTypesCompatibleFungi`. Typed parity and the real
`FUNGI-TYPE-030` caller pass **3/3**. Independent SLIDE `053cc75` uses the
frozen immutable-text-trim registry to publish and independently re-admit one
physical `.slide` with typed Bool receipts (**1/1**, zero skips); wrong
arguments, invalid UTF-16, work exhaustion and source/artifact mutations
refuse. The focused neighborhood is **44/44**, compiler **6,366/6,366**, and
the canonical owner **100/100 packages and 9,586 tests in 279.6s**. Retirement
records **1,435** executable-family paths and **124** source Fungi assets.
TypeScript and every consumer remain active; repository-wide closure remains
**UNKNOWN**.

Nineteenth physical conversion slice 2026-08-12: exported
`stricterResidency` now has exact package-owned `stricterResidencyFungi` in
the governed residency lattice module. All 25 typed pairs preserve the exact
lower-rank and left-biased-equal behavior. At the physical String boundary,
either unknown tier maps to sentinel `5` and returns strictest
`register_only`; hostile text cannot escape as a residency value or default
loose. Typed parity and hostile-boundary evidence passes **1/1**. Independent
SLIDE `053cc75` publishes and re-admits one physical `.slide` under the frozen
bounded-wide-control-flow registry with typed String receipts (**1/1**, zero
skips); wrong ABI shape, invalid Unicode, step exhaustion and source/artifact
mutations refuse. Golden Pack is **11/11**, compiler **6,373/6,373**, and the
canonical owner is **100/100 packages and 9,593 tests in 272.8s**. Retirement
records **1,439** executable-family paths and **127** source Fungi assets.
TypeScript, reconciliation and all consumers remain active; repository-wide
closure remains **UNKNOWN**.

Eighteenth physical conversion slice 2026-08-12: exported `atLeastAsStrict`
now has exact package-owned `atLeastAsStrictFungi`. The candidate maps the five
closed residency tiers to ranks `0..4`, maps every other String to sentinel
`5`, rejects either sentinel in one combined guard, then evaluates the exact
lower-rank-is-stricter relation. The complete 25-pair matrix plus hostile
Strings passes typed parity (**1/1**). Independent SLIDE `053cc75` publishes
and independently re-admits one physical `.slide` under the frozen bounded-
wide-control-flow registry with typed Bool receipts (**1/1**, zero skips);
wrong ABI shape, invalid Unicode, step exhaustion and source/artifact mutations
refuse. The focused hardening neighborhood is **31/31**, Golden Pack **11/11**,
compiler **6,372/6,372**, and the canonical owner **100/100 packages and 9,592
tests in 278.3s**. Retirement records **1,438** executable-family paths and
**127** source Fungi assets. TypeScript, reconciliation and all consumers remain
active; repository-wide closure remains **UNKNOWN**.

Seventeenth physical conversion slice 2026-08-12: exported `isRoundMode` now
has exact package-owned `isRoundModeFungi`. Two closed helper matches partition
the seven canonical policies within SLIDE's five-branch bound; their wildcards
return false and the public composition never trims, normalizes, aliases or
defaults a rounding mode. Typed parity is **2/2**. Independent SLIDE `053cc75`
publishes and re-admits one physical `.slide` with typed Bool receipts (**1/1**,
zero skips); wrong ABI shape, inadequate work and source/artifact mutations
refuse. The focused Decimal neighborhood is **28/28**, Golden Pack **11/11**,
compiler **6,371/6,371**, and the canonical owner **100/100 packages and 9,591
tests in 275.4s**. Retirement records **1,437** executable-family paths and
**126** source Fungi assets. TypeScript and all consumers remain active;
repository-wide closure remains **UNKNOWN**.

Sixteenth physical conversion slice 2026-08-12: exported
`tensorDimensionCountsCompatible` now has exact package-owned
`tensorDimensionCountsCompatibleFungi` over cardinality-preserving opaque rank
tokens. Typed parity and the real `FUNGI-TYPE-016` caller pass **3/3**.
Independent SLIDE `053cc75` uses the frozen immutable-array registry to publish
and independently re-admit one physical `.slide` with typed Bool receipts
(**1/1**, zero skips); malformed types/arity, oversized arrays, work exhaustion
and source/artifact mutations refuse. The focused neighborhood is **44/44**,
Golden Pack **11/11**, compiler **6,369/6,369**, and the canonical owner
**100/100 packages and 9,589 tests in 273.8s**. Retirement records **1,436**
executable-family paths and **125** source Fungi assets. TypeScript and every
consumer remain active; repository-wide closure remains **UNKNOWN**.

Current-state rule: this opening 2026-08-12 checkpoint supersedes lower dated
counts and open/closed labels. Lower sections remain a chronological evidence
ledger and must not be reinterpreted as current authority.

<!-- ROADMAP:BEGIN (generated by scripts/gen-roadmap.mjs — do not edit; run `node scripts/gen-roadmap.mjs --write`) -->
**v1.0.0-beta.2 · 100 packages · 9612 tests · ship-readiness 100.0% · Zero-Trust thesis avg 78% · build avg 75%**

**Assurance DAG: UNKNOWN** · root `f3fb161d2ef5518e7ab76d73d080fd640e0e51dbb8037804cd5cd442f942c38c` · non-authorizing.

![Galerina graph-owned roadmap](../build/roadmap/roadmap.svg)

**Self-hosting line (RD-0528).** 7 of 7 compiler stages are AUTHORITATIVE — the `.fungi` stage is the decider of record and the co-located `.ts` is retained as a running differential shadow. All 7 are byte-pinned in the stage-hash baseline.

| stage | lexer | parser | type-checker | effect-checker | gir-emitter | governance-verifier | runtime |
|---|---|---|---|---|---|---|---|
| authority | ● | ● | ● | ● | ● | ● | ● |

**Kernel cutover line (RD-0361).** 29 sentinel twins are authoritative in the ledger. The differential remainder is not counted here — no ledger records a denominator, and inventing one would be a hand-typed number.

| Zero-Trust boundary | % | evidence |
|---|--:|---|
| Compiler | 100% | **asserted** |
| I/O — OS kernel | 72% | **asserted** |
| Packages | 98% | **asserted** |
| Memory | 62% | **asserted** |
| TLSTP — zero-middleware | 56% | **asserted** |

| Build-progress layer | % | evidence |
|---|--:|---|
| Specification / KB | 100% | **asserted** |
| Lexer / Parser / Verifier / Contract / Value-state | 100% | **asserted** |
| DRCM Phases 1-7 (Stage-A simulation) | 100% | **asserted** |
| CBOR Manifests (RFC 8949) | 100% | **asserted** |
| Tests — full suite | 100% | measured |
| Stage-B self-hosting — interpreter parity | 100% | **asserted** |
| Type checker / Effect checker | 100% | measured |
| WAT emitter (L1 self-hosted flow coverage) | 100% | measured |
| Application-framework layer | 72% | **asserted** |
| Post-Quantum & Hardware Security | 40% | **asserted** |
| Passive Execution Plans & Target Bridges | 35% | **asserted** |
| AI Inference Tower (BitNet/Groq/NVFP4) | 30% | **asserted** |
| Photonic / Ternary Computing | 3% | **asserted** |

**No percentage claimed:** WAT parked ABI items (named refusals outside L1): D4 pattern ABI; D8 host-import ABI; E5 Float32 + secure wipe; ZipPair · Runtime interpreter: parity coverage 14/14 (D10/K1); real I2 fault handlers + I3 body-local invariants open · Independent SLIDE general executable backend · B8 governed HTTP transport (TLSTP) · Lyth/Weaver Verified Admission Fabric.

**Tracking registry (33):** shipped 18 · building 8 · build-pending 2 · post-v1 5 — every named workstream, from the same percent-audit source; the map's registry section lists each one.

> **Read the map honestly: 3 of 18 percentages are measured** (a live reading or a countable ladder); the remaining 15 are asserted — a considered judgement, but hand-typed. Burning that ratio down is itself tracked work, which is why the map draws the difference instead of hiding it.

<sub>generated from the closed assurance dependency DAG + component-health + the RD-0528/RD-0361 authority ledgers; exact producer identities are in focused provenance sidecars · regenerate: `node scripts/gen-roadmap.mjs --write`</sub>
<!-- ROADMAP:END -->

Conversion-readiness fixed point 2026-08-10: the canonical Galerina aggregate
passes **100/100 packages and 9,498/9,498 tests**, including compiler
**6,326/6,326**. Graph generation and independent checking pass **6/6**. The
normal phase-close passes every blocking gate in **577.8s**, including **445
tooling tests**, Golden Pack **11/11 checked examples + 11/11 execution
vectors**, code coverage with zero holes, and the compiler security scan over
**31 files with zero findings**. The first close correctly refused four stale
derived artifacts after the compiler/Hypha update; their owning generators
refreshed the Golden runtime closure, code index, coverage provenance and
flat-package root lock before the green rerun. Exhaustive closure then passes
every blocking gate in **859.0s**, including the complete **100/100-package /
9,496-test** lane in **285.8s**. Lyth-Weaver S1-S5 is closed at
repository/laboratory head `bbbb8fe` with **594/594 checks** and a sealed
zero-finding security scan. SLIDE S1 and the TritMesh:QL shipping decision
remain open, so conversion, retirement and production authority remain closed.

VOK assurance-fabric Chapter 1 checkpoint 2026-08-10: Galerina now has a
private bootstrap host for closed Tri-1 result folding, exact candidate-manifest
admission, boundary-untrusted analyzer observations, one-use Signet/Wax Seal
lifecycle, legacy-exit adaptation and a non-authorizing differential shadow
runner. Focused evidence is **49/49**; the unsafe-binding repair is included in
compiler **6,326/6,326**; and the refreshed complete ledger is **100/100
packages / 9,498 tests / zero failures in 278.5s**. A missing seal is `0`; a
broken, copied, forged, wrong-subject, revoked or stale-context seal is `-1`.
An exact live seal is still terminal `UNAUTHENTICATED_REFERENCE` evidence with
both `authorizing` and `replayable` false. The existing phase-close runner
remains authoritative, the governed live command manifest remains absent, and
K3 production authority stays `0`. No package conversion, signing, SLIDE,
retirement, release or hostile-process containment follows from Chapter 1.
After owned regeneration, normal phase-close passes **89/89 in 568.0s**,
including **489 passed tooling tests**, with graph,
Golden Pack, code index, registry, percentage and roadmap checks current. The
legacy runner's `authorizing: true` result is scoped to that repository close;
it is not authenticated Signet, VOK execution or production authority.
Independent review then closed six shadow-boundary gaps: typed outcome
conservation, exact/branded candidate records, candidate-only uncertainty,
strict duplicate-key JSON refusal, explicit environment custody and exact
legacy-root binding. All five candidate process-control fields are retained;
candidate-only cleanup, timeout or output-limit evidence cannot compare as
agreement. Canonical examples 009 and 151 each pass **1 file** only
when invoked from their own admitted example directory; repo-root direct paths
are deliberately ignored and are not evidence. Generated graph/subway
provenance records the pre-publication build point by design, so it remains K3
`0` and non-authorizing rather than pretending to be final-commit identity.
The first post-review close refused 88/89 on a transient Windows file-open
error for the generated graph report; isolated graph generation/checking both
passed 6/6 and the full unchanged-tree rerun passed 89/89. The refusal remains
part of the evidence history and was not converted into a pass by assertion.
A later post-regression run also refused 88/89 on a genuinely stale code index;
the index owning generator and exact check passed before the final 89/89 close.

Memory-index audit 2026-08-10: the Codex routing index still points to Galerina
`90699318`, **9,470** tests and SLIDE **866/866**. Those routes are stale and
must not override the repository ledgers. Memory remains a graph/index; detailed
evidence stays in the linked project and Knowledge Base records.

Housekeeping checkpoint 2026-08-09: the repository contains **32 tracked TODO
files** and **16 tracked roadmap files**. The current authority route is this
document; older dated roadmaps remain historical evidence, while generated
status views were refreshed through their owning tools. The canonical
percentage audit remains **100% ship-readiness / 78% zero-trust thesis / 75%
build progress**. Those are distinct repository evidence classes, not a
production-readiness percentage. Detailed custody, evidence classes and open
exits are recorded in
`docs/reports/todo-roadmap-housekeeping-2026-08-09.md`.
The terminal housekeeping cadence passes **89/89 normal phase-close gates**,
including **444 tooling tests**, generator contracts **16/16**, graph
generation/check **6/6**, Golden Pack **11/11 + 11/11**, and the independent
percent-fresh gate. This remains repository evidence, not production authority.

Pre-conversion security hold 2026-08-09: Galerina G1-G4 and SLIDE S2 are
locally remediated with negative tests. Compile, `run()` and `serve()` now use
one total admission path; risk inputs decode canonically; lexical path checks
cannot claim filesystem identity; tester-facing claims remain explicitly
non-authorizing; and SLIDE manifest traversal retains and revalidates object
identity. SLIDE S1 is only partial: its V2-D execution core and named exported
loader refusal variants are null-free, but the loader still has **131** `null`
matches across **22** functions and the complete source surface remains at
least **500 / 121 functions**. Conversion therefore remains refused. Current
focused/package evidence is compiler **6,324/6,324**, security devtools
**51/51**, and SLIDE **869/869 across 96 suites**. The owner waived the separate
Anthropic-skills repeat; it is not represented as evidence. The full ruling and
exit conditions are in
`docs/security/pre-conversion-security-gate-2026-08-09.md`.

The independent partial-remediation SLIDE checkpoint is `a91a943` with an
**89-file** tool manifest at `25ac6e7f...ed34b48`. Galerina deliberately keeps
its published Contract 85/86 evidence pinned to `39920eb` / `817e9d17...1d8484`
until systemic S1 closure; a partial security checkpoint is not silently
promoted into downstream authority.

The earlier 2026-08-09 Hypha-custody refusal was resolved without discarding
owner work. It remains useful historical evidence that an isolated package
result cannot turn the complete lane green, but its **99/100 / 9,436** count is
not current. The 2026-08-10 aggregate above is the current complete package
ledger, and the 2026-08-10 exhaustive closure above supersedes that refusal.
Conversion and production authority remain closed for the separate SLIDE S1,
TritMesh:QL, signing, platform and durability gates.

The current `restoreVerdict` candidate re-admits and executes exact source-free
`.slide` bytes and independently verifies the typed receipt. Its authenticated
cold-boot consumer remains refused because no deployment authentication
authority is provisioned. The VOK authority candidate preserves the full
**19,683/19,683** nine-trit semantic proof, exactly one computationally allowing
vector, malformed-trit refusal, exact rebuild and mutation refusal. That vector
does not become production-authorizing: caller-owned disposable Ed25519 +
ML-DSA-65 trust is rejected and no authenticated object handle is exposed.

Production-boot composition checkpoint 2026-08-09: local Galerina commits
`06121a57` and hardened closure `47267944` seal a privately registered,
data-only K3 `0` candidate joining the
exact Contract 85 object/profile to a privately admitted durability profile and
the real cold-boot consumer. Four physical preflight executions, four new
admission executions and three new consumer decisions consume **11/11** affine
handle pairs with no fallback. The ordered provenance tuple is distinct and
Proxy-refused. Focused evidence is app-kernel **215/215**, sentinel-state
**26/26**, Tower Citizen **495/495** and Contract 85 **4/4**, zero skips. Both
authority fields remain false and the candidate exports no restore capability.
The hardened boundary carries no internal `null` or `NaN` state: every absent,
malformed or non-numeric input reaches an explicit total refusal exit, matching
the Galerina `_ =>` rule rather than relying on an implicit bottom value.

The fresh post-integration close is green. Graph generation and independent
checking pass **6/6**; the audit/lint meta-gate proves **88/88** detectors with
zero violations; and the final exhaustive aggregate passes **100/100 packages
/ 9,470 tests** in **286.1s**. Normal phase-close passes **89/89** in **612.9s**;
exhaustive passes **90/90** in **868.6s**, including **455 tooling tests** (444
passed, 11 intentional skips, zero failures). Earlier refusals exposed stale
package-boundary, root-lock, golden and code-index evidence. Their owning
generators restored each dependency in order before the final green cadence.
The code index remains **974/974** with zero coverage holes and the KB query
index contains **1,848 external documents** and **1,850 total entries** after
its two Galerina navigation sources. This remains repository/reference evidence;
no green production claim follows.

Documentation housekeeping 2026-08-09: the generated component-health status
blocks now reflect **31 tracking entries (16 shipped, 11 building, 1
build-pending, 3 post-v1)**. The percent audit and history now use explicit
closed variants for percentage, status, added, removed and delta rows; missing
or non-finite state refuses rather than becoming an implicit sentinel. The
subway renderer also refuses unknown registry states and visibly accounts for
all 31 named workstreams.
The Knowledge Base's separate category/flat index remains owned by its own
generator and covers **1,846 tracked, non-private documents**. Galerina's
TF-IDF query generator and the KB category generator currently reuse some
`build/kb-index` filenames when pointed at the same root, so cross-root
generation is not an admitted workflow; separating or fail-closing those
output namespaces remains tooling debt.

RD-0792 route ruling 2026-08-09: Grok and Antigravity independently support
**REWORK**, not adoption of `.gate` v4 ADR-002 as written. A synthesize-only
v4 may be built later as a bounded experiment, but it is not a prerequisite
for the present conversion and grants no authority. The current route remains
Galerina source -> canonical GIR -> physical SLIDE -> independent
re-admission/VOK. Any v4 experiment must prove measured build-time value,
semantic equivalence, closed refusal behavior and no widening of the trusted
computing base before another owner decision.

Roadmap performance increment 2026-08-09: the old package aggregate was
structurally serial and took **416.9s**. A bounded scheduler now isolates the
compiler and cross-package writers, overlaps only ordinary flat peers and
keeps a total **2 package x 2 test-file** ceiling. Its admitted pre-registration
run passed **99/99 / 9,464** in **269.2s** (-35.4%). The registered successor
passes **100/100 / 9,470** in **262.0s** (-37.2%). Exact compiler-content
binding reduces an unchanged Fungi corpus pass from about **79.6s to 3.2s**.
The new flat `galerina-devtools-impact` package derives frequent affected-scope
plans from Git bytes and reverse dependencies; unknown/shared changes require
the full lane. Affected-scope results are explicitly non-authorizing. Registering
that package opens a new **100-package** fixed point. Its aggregate, graphs,
indexes and normal/exhaustive closure are now green. The frequent affected lane
remains non-authorizing and cannot replace those complete gates.

Independent scheduler review 2026-08-09: RD-0788 source-checks the current
runner after the fixed point. The root suite lease, Windows owned-process tree,
bounded **2 package x 2 test-file** pool and serial full-gate cadence remain
valid. A separate global-population claim is not valid yet:
`process-lease-budget.cjs` is unwired pure accounting, and copied environment
counters cannot atomically coordinate concurrent sibling processes. Several
graph/corpus/diagnostic paths also retain raw `spawnSync` boundaries. The next
reliability gate is therefore one atomic cross-process admission authority,
owned-child migration and a measured live-process census. This correction does
not invalidate the 100-package fixed point or authorize affected-scope results.

This increment closes content-bound authenticated typed reference execution
and the sealed repository composition candidate. It does **not** authenticate
the native host platform, authorize production, prove external power-loss
durability, perform an offline signing ceremony, convert remaining packages or
retire TypeScript/Node. Authentic owner signing, a content-bound native host,
named-platform durability receipts and separately approved owner release are
the next authority gate.

The former unknown-content hold is closed, but `memory-sandobx/` now exists as
the bounded RD-0755 `--magic` vault-gap proposal laboratory. It is propose-only,
non-authorizing and grants no compiler, SLIDE or production authority.

The diagnostic catalog is now count-owning at **974 entries**. Its bounded
source classifier admits **73 descriptive identities**, including **51 on the
signing path**, and the fail-closed coverage gate reports **0 missing / 0
ambiguous** with a **7/7** detector self-test. Prefixes, examples, tests,
type-only strings and explicit mutation fixtures cannot mint catalog entries.

The regenerated retirement authority now reports **516 tracked package `.ts`
paths (501 in `src`)**, **111/111 unexecuted `.fungi` sources**, **0/42 owned
host boundaries**, **95 package-local `node_modules` trees**, and **one nested
native identity**. Older 497/38 counts in dated evidence are superseded.

Policy: zero trust, verify rather than assume, fail closed

Roadmap measurement 2026-08-09: Galerina now derives an AST-level demand
inventory for all **111** unexecuted `.fungi` sources: **814 flows / 1,113,640
bytes**, all parser-clean. The inventory is non-authorizing and explicitly
separate from SLIDE capability evidence. It measures 2,241 `if` statements,
371 `match` expressions, 340 `while` statements, 206 record declarations and
substantial String/Bytes/Array demand. This rules out treating further isolated
`Array<Int>` profiles as a complete migration plan. **Contract 85 is now
green** for the real `restoreVerdict` pure-scalar package candidate: the exact
source is manifest-bound to a 617-byte physical `.slide`, an 89-file pinned
SLIDE tool closure and a receipt-bound source-free publication. Focused evidence
is **3/3** for typed execution, byte-exact rebuild and one-byte mutation
refusal; `referenceOnly=true`, `authorityReleased=false` and durability remains
zero. The real sentinel-state consumer switch is now green: the mandatory
decision port calls the receipt-verified Contract 85 export once and locally
rechecks exact agreement, with no fallback. It does not retire `cold-boot.ts`,
which still owns host serialization, durability and scrub operations outside
the decision twin. The repository composition candidate is now sealed; the
next bounded gate is authentic content-bound native hosting, owner signing and
platform evidence.

Roadmap active gate 2026-08-09: **Contract 84 is green** at SLIDE implementation
commit `81850ca`. One exact caller transfers a private append-only `Array<Int>`
owner to one helper through the existing GIR `call`, receives only the
successor owner, consumes index zero and reaches unconditional one-buffer
zeroisation. Producer and executor independently reject old-owner reuse,
copy/retry, wrong target/return, direct physical helper selection, K3/context/
replay substitution and every-byte object mutations. The path is bound through
physical `.slide`, portable VEO, VOK and the flat-package compiler. It admits
no external collection ABI, general call graph or general collection family.
Conversion, retirement, signing and production authority remain unchanged:
the Galerina consumer switch and sealed composition candidate are
reference-only, while authentic owner/platform inputs and retirement evidence
remain absent.

Roadmap refresh 2026-08-08: SLIDE Contract 81 is green at local implementation
commit `36bb79d` for the first bounded typed-failure propagation family. One
exact Galerina `Result<Int,String>` caller uses `expr?`; SLIDE independently
proves single evaluation, returns the original failure on the failure edge and
permits value projection only on the success-dominated block. Negative input
preserves failure `4`; checked overflow preserves failure `1`; no host
exception, silent fallthrough or fallback participates. The registry has
distinct physical `.slide`, portable VEO, input, execution and transcript
domains, with K3/context/replay/copy and every-byte mutation refusal. Complete
SLIDE is **828/828 across 89 suites**; contract integrity is **89 files**, tool
identity is **83 files**, path hygiene covers **717 targets**, and security
evidence K3 remains `0`. Other Result types, dynamic failures, effectful and
cross-package propagation, conversion, retirement and production authority
remain open.

Roadmap boundary ruling 2026-08-08: the **bounded general scalar/control SLIDE
core is green**. V2-C is not an application-specific table: it independently
validates complete canonical function graphs, reachable CFG, dense SSA, typed
block parameters, dominance, exact edge arguments, direct calls, Boolean/K3
successors and bounded work. Wide profiles reach 128 functions and 16 blocks;
Contract 70 adds one or two certified reducible counted loops, Contract 72
adds one bounded local owned `Int32` buffer family, and Contract 74 source-
binds one validated read-only effect to the existing V2-B engine. The independent
executor re-derives the same facts before physical `.slide`, portable VEO, VOK,
flat-package and typed-receipt admission. General collections, effect/host
profiles, general checked-Fungi source binding and authenticated production
authority remain open and retain their own roadmap status; they do not make
the reusable scalar backend core blue again.

Roadmap refresh 2026-08-08: SLIDE Contract 80 is green at local implementation
commit `b0d019f` for one deliberately narrow slice of the first remaining
internal gate. Exact checked-Fungi bytes describe an append-only `Array<Int>`
loop with bound 1..16 and one terminal in-range read. Producer and executor
independently require a fixed four-block CFG, one affine owner slot, checked
Int32 arithmetic and terminal consumption; copied, dropped, wrong-slot,
non-dominating and call-transferred owners refuse. Runtime storage is private,
fixed and zeroised on success and failure. The exact profile continues through
physical `.slide`, portable VEO and one eight-gate VOK lease, with replay,
context/K3 drift, overflow and every-byte physical mutation refused. Complete
SLIDE is **819/819 across 86 suites**; contract integrity is **87 files**, tool
identity is **81 files**, path hygiene covers **708 targets**, security evidence
K3 is `0`, and Node is **2 -> 2**. This closes only the append-array floor:
general collections, package conversion, retirement and production authority
remain open.

Roadmap refresh 2026-08-08: SLIDE Contract 74 is green at local implementation
commit `77e22c6`. Two exact Galerina-strict-clean source families validate a
`Bytes` request and select the existing V2-B database-read or HTTPS-fetch
operation with mandatory audit-before-release. The producer uses a bounded
token parser; preparation uses an independent exact line grammar, revalidates
the bundled GIR and reproduces a full SHA-256 source-plus-artifact closure.
Valid source edits become distinct artifacts rather than inheriting the old
bundle. Focused evidence is **4/4**, composed effect evidence is **30/30**, and
complete SLIDE is **798/798 across 81 suites**. Contract integrity is **80
files** under Contract 73's bounded 96-file ceiling (97 refuses), tool identity
is **78 files**, path hygiene covers **677 targets**, security evidence K3 is
`0`, benchmark evidence verifies and Node is **2 -> 2**. This is a bounded
reference bridge, not general effects, production providers or authority.

Roadmap refresh 2026-08-08: SLIDE Contract 75 is green at local implementation
commit `af2240e`. Contract 74's exact database-read and HTTPS-fetch source
families now compile as flat-package `[BytesImmutable] -> ResultBytesFailure`
exports. Source and artifact facts remain module-private; public receipts do
not expose source or broker authority. A separate asynchronous effect executor
revalidates package/export identity, exact type IDs and descriptor module
digest before Contract 74 preparation, while the ordinary pure executor
terminally refuses the profile. Successful release remains audit-gated and a
new terminal digest binds package-set, export and source-effect transcripts.
Focused evidence is **3/3**, the dependency slice is **49/49**, complete SLIDE
is **801/801 across 82 suites**, contract integrity is **81 files**, tool
identity is **78 files**, path hygiene covers **681 targets**, security evidence
K3 is `0`, benchmark evidence verifies and Node is **2 -> 2**. Durable replay,
authenticated providers and production authority remain open.

Roadmap refresh 2026-08-08: SLIDE Contract 76 is green at local implementation
commit `d081352`. A fixed canonical producer statement binds exact object,
package-set, package/export/compiler/tool, role, key, suite, epoch and
revocation identities. SLIDE derives both SPKI fingerprints and actually
verifies Ed25519 plus ML-DSA-65 over the same domain-separated bytes; either
half or any bound fact drifting refuses. Verification opens one module-private
affine authenticated-object handle and no private signing material exists in
the implementation. Focused evidence is **4/4**, complete SLIDE is **805/805
across 83 suites**, contract integrity is **82 files**, tool identity is **79
files**, path hygiene covers **686 targets**, security evidence K3 is `0`,
benchmark evidence verifies and Node is **2 -> 2**. The trust record, time and
revocation K3 remain caller evidence, so platform custody, offline activation
and production authority stay open.

Roadmap refresh 2026-08-08: SLIDE Contract 77 is green at local implementation
commit `559c143`. Contract 76 authentication now gates the real Contract 75
package-effect route: the package compiler hashes its module-private `.slide`
artifact, consumes the affine authenticated-object handle for the exact
package/export/compiler/tool/epoch closure, and byte-compares the consumed
object before the existing V2-B executor can call a provider. A separately
validly authenticated but byte-different object refuses with zero broker
calls, and handle replay refuses. Focused authentication/effect evidence is
**8/8**, complete SLIDE is **806/806 across 83 suites**, contract integrity is
**83 files**, tool identity is **79 files**, path hygiene covers **689
targets**, security evidence K3 is `0`, benchmark evidence verifies, and the
Node census reduced **4 -> 2**. Trust/time/revocation inputs, durable replay,
platform evidence, offline anchor custody and production authority remain
open; `authorityReleased` remains false.

Roadmap refresh 2026-08-08: SLIDE Contract 78 is green at local implementation
commit `7c97448`. The authenticated effect route no longer depends on the
compiler's process-local build handle or checked-Fungi source at load time.
The existing physical publication loader stable-reads the exact receipt and
`.slide` files, refuses surplus members, re-admits the flat package descriptor,
checks the fixed effect type and independently verifies the V2-B effect GIR.
Ordinary execution consumes and refuses this profile. The distinct
authenticated route consumes both affine handles and requires authenticated
bytes to equal the publication snapshot before provider access. Focused
publication/effect/authentication evidence is **38/38**, complete SLIDE is
**808/808 across 84 suites**, contract integrity is **84 files**, tool identity
is **79 files**, path hygiene covers **693 targets**, security evidence K3 is
`0`, benchmark evidence verifies and Node is **4 -> 2**. This closes
source-free loading, not trusted custody, durable replay, platform/native or
production authority.

Roadmap refresh 2026-08-08: SLIDE Contract 79 is green at local implementation
commit `420a1e9`. The source-free authenticated effect route now composes with
the existing append-only V2-B durable nonce store through a separate exact-key
entry point. Canonical prior/next lease states are snapshotted and one
cross-process compare-and-swap generation must commit before provider dispatch;
replaying the same transition on fresh physical and authentication handles
produces zero provider or audit calls. Focused durable evidence is **24/24**,
complete SLIDE is **809/809 across 84 suites**, contract integrity is **85
files**, tool identity is **79 files**, path hygiene covers **696 targets**,
security evidence K3 is `0`, benchmark evidence verifies and Node is **2 ->
2**. The mechanism reports `powerLossDurability: 0`; trusted platform crash
evidence, revocation/time/anchor custody, native W^X and production authority
remain open.

Roadmap refresh 2026-08-08: SLIDE Contract 72 is green at local implementation
commit `80f3f61`. It admits one 1..16-element runtime-owned local `Int32`
buffer per function, at most eight stores, linear handle generations, checked
bounds, no pointer/alias/call/edge transfer, and terminal zeroisation on both
success and refusal. The producer and executor independently re-derive the
ownership chain; physical `.slide` and one affine VOK lease bind the zeroised
buffer count. Complete SLIDE is **794/794 across 80 suites**, contract
integrity is **78 files**, tool identity is **77 files**, path hygiene covers
**670 targets**, security evidence K3 is `0`, benchmark evidence verifies and
the serial Node census is **2 -> 2**. This is a bounded memory family, not a
general collection, host-memory, encrypted-residency or production-authority
claim.

Roadmap ruling 2026-08-08: RD-0754 is adopted as a later architecture
direction, but implementation is ordered after SLIDE's executable critical
path. Large cold/selective data may use a bounded application-resident index
with verified on-demand immutable-object loading: Galerina owns developer data
contracts, SLIDE DFE owns the one physical object mechanism and VOK owns affine
verified read leases. The RD-0751 sandbox is not promoted, Lyth/Weaver owns no
competing store, and no claim that ordinary storage keeps accessed bytes out of
RAM is permitted. This ruling changes no current completion or authority tile.

Roadmap refresh 2026-08-08: SLIDE Contracts 70-71 are green at implementation
commit `f291fda`. Contract 70 adds one or two independently certified natural
counted loops to V2-C; reducibility, dominance, unique preheaders, zero start,
checked unit progress, constant bounds, induction forwarding, nesting and a
conservative 96-step ceiling are re-derived on both sides of admission.
Contract 71 then binds the exact SHA-256-pinned Galerina
`deepNestedMutation` source through a six-span source map, canonical GIR,
physical `.slide`, portable VEO, eight VOK gates and one affine lease. The
three admitted vectors return 7, 0 and 0 with replay refused. Complete SLIDE is
**789/789 across 79 suites**; contract integrity is **76 files**, tool identity
is **77 files**, path hygiene covers **663 targets**, security evidence K3 is
`0`, and Node returns **1 -> 1**. This closes the exact historical nested-state
boundary only. General checked-Fungi parsing/mutation, owned memory, effects,
host calls, authenticated production authority and package retirement remain
open.

Roadmap refresh 2026-08-08: SLIDE Contract 69 is green at implementation
commit `72676bc`. One exact two-level conditional inside the existing counted
loop now derives two complete K3 successor rows, a source digest, five ordered
byte spans, worst-case selected-path work and a fixed 344-byte canonical GIR.
All 344 one-byte GIR mutations refuse. The object reuses the physical `.slide`,
flat package, work certificate, eleven loop gates, eight VOK gates, affine
lease and typed receipt path; no interpreter fallback exists. Complete SLIDE
is **781/781 across 78 suites**, contract integrity is **73 files** under a
bounded 80-file ceiling (81 refuses), the tool manifest covers **76 files**,
path-leak covers **654 targets**, security evidence K3 remains `0`, and Node
returns **1 -> 1**. At that checkpoint the historical inner-loop fixture still
refused; Contract 71 above supersedes only that exact refusal. General
checked-Fungi control/mutation, owned memory, effects, host calls and production
authority remain open and retirement counts do not change.

Roadmap refresh 2026-08-08: boards #164-#166 are closed on the active branch.
The old shape-only scanner's **81 real code** headline was not authoritative:
it mixed emitted identities with prefixes and examples. A bounded lexer now
admits only code-bearing sinks, rejects dynamically assembled prefixes, and
forces novel ambiguous source tokens to fail the generator and phase-close.
The red-before-regeneration evidence was **73 missing / 51 signing / 0
ambiguous**; the same gate after regeneration is **73 admitted / 51 signing /
0 missing / 0 ambiguous**. The registry contains **974** entries and its
detector controls pass **7/7**. The subsequent complete blocking phase-close
passed every gate in **643 seconds**, including **433 tooling tests**, graph-all
**5/5**, Golden Pack **11/11**, coverage **974/974**, artifact drift and crypto
suites; the process census returned to one pre-existing MCP Node process.

Roadmap refresh 2026-08-08: publication state was checked without fetching or
changing remote refs. The local Galerina upstream-tracking ref is 25 commits
behind its housekeeping subject and the SLIDE ref is 47 commits behind. The
older observed SLIDE security-closure at `feda0e7` and Galerina `main` failures
at `8a8997b` are historical evidence only. No push was made, so hosted evidence
for the current unpublished branches remains **unverified**, neither green nor
red, and cannot be used as release admission.

Roadmap refresh 2026-08-08: SLIDE Contract 67 is green at `372f76b`. The
append-only straight-line loop source profile now uses two through eight
ordered checked state updates and reaches Contract 63's exact sixteen-
instruction capacity without creating another executor. Contract 66 remains
the one-update predecessor. The successor crosses the same canonical physical
`.slide`, flat package, work-bounded affine VOK and typed receipt path. Focused
evidence is **59/59**; complete SLIDE is **752/752 across 75 suites**, contract
integrity covers 71 files, the tool manifest covers 72 files, path-leak covers
633 targets, and Node returned to one process. Conditional/nested control,
owned memory, effects, host calls and production authority remain open.

Roadmap refresh 2026-08-08: SLIDE Contract 68 is green at `1fdb5ba` and adds one bounded conditional
region without adding an interpreter fallback. The exact checked-Fungi family
derives a closed K3 successor table with unknown routed to terminal refusal,
an exact source digest, byte-bound source spans, and a fixed 280-byte canonical GIR. Only the selected
arm executes. The object crosses the existing physical `.slide`, flat package,
worst-case work certificate, affine VOK and typed receipt path. Twelve new
tests include all 280 one-byte GIR mutations; complete SLIDE is **764/764**,
contract integrity is **72/72**, the tool manifest covers **74** files, and
Node returns 1 -> 1. General/nested CFG, owned memory, effects, host calls and
production authority remain open; package-retirement counts do not change.

Roadmap refresh 2026-08-08: SLIDE Contract 66 is green at `de39ad6`. One
closed checked-Fungi counted-loop family using checked `+`, `-` or `*` now
derives a Contract 63 body, crosses Contract 64 physical `.slide`, executes
through one Contract 65 work-bounded affine VOK lease, and publishes through
the flat package ABI with a typed Safe Value receipt. The frozen counted-sum
selector remains first. Focused source/body/VOK/package evidence is **53/53**;
complete SLIDE is **746/746 across 75 suites**, contract integrity covers 70
files, the tool manifest covers 72 files, and Node returned to one process.
This narrows the general-backend gap but does not green it: branches, nested
control, owned memory, effects, host calls, producer authentication and
production authority remain open. Package retirement counts do not change.

Roadmap refresh 2026-08-08: the imported security-report closure was
revalidated against the active branch and one historical regression was found.
The earlier Unix-home repair was not an ancestor of the current Galerina head,
so the detector and four report leaks had returned. Commit `aa73877c` restores
Linux/macOS home-path refusal, scrubber parity, hostile controls and report
redaction. The full path gate now passes over 4,759 tracked entries. This closes
the low-severity repository disclosure class on the active branch; it changes
no SLIDE execution authority, retirement count or production-admission state.

Roadmap refresh 2026-08-08: the outstanding 27-file generated estate was
regenerated to a verified fixed point and committed locally as `c544cd28`.
Code registry/index converged at **896 codes** at that historical checkpoint;
component health was **99/99 (100%)** and status, subway, dev-tool, flat-root
and graph drift gates passed. The then-report-only 81/51 catalog headline is
superseded by the current syntax-bound **974-entry** registry and fail-closed
**73 admitted / 51 signing / 0 missing / 0 ambiguous** coverage gate above.

Roadmap refresh 2026-08-08: no other AI worker was declared active when this
chapter began. Codex owns Galerina
and SLIDE end to end. The critical path is: current Galerina phase-close ->
general independent SLIDE bodies/control/loops -> bounded owned memory and
admitted effects/host profiles -> authenticated native/platform authority -> per-file
package conversion -> host/dependency retirement -> terminal zero-debt gate ->
same-workload transition benchmark. `.gate`, Lyth/Weaver, provider packs and
neural/VPEG experiments remain preserved secondary programmes and cannot
authorize deletion or displace this order.

Roadmap refresh: `.gate` order six is now implemented as a non-authorizing
link-plan boundary, not an executor. The closed 11-key plan, canonical digest,
deterministic component order, admission-time circuit snapshot, module-private
linkable binding, emitter-input refusal and isolated substitution mutant pass
**18/18** focused tests and the full exhaustive close. This supersedes the old
"planned and red" state in KTA document 60. It does not clear independent R2
review, G7 execution/admission, the offline signing ceremony, or removal of
`FUNGI-GATELANG-002`.

Roadmap refresh: the former `DSS.wasm supervisor (#102–106)` production
sidecar row was stale and is retired. The completed `.fungi` DSS/V_DPM
decision core, deterministic builds, 386-point differential/laws and optional
development-only Wasmtime oracle remain shipped evidence. They are not
scheduled blindly as a second supervisor: compatible components, contracts and tests are
reused or adapted after independent SLIDE/VOK admission, while incompatible
host-specific authority, memory or isolation parts are rebuilt. The retained
evidence alone grants no production authority. Target-neutral
containment, typed traps, admission, memory and host boundaries are already
owned by the Independent SLIDE/VOK and release gates. The separate
self-hosting remainder is now named the SLIDE bootstrap fixpoint so seven-stage
authority is not confused with executable source-to-SLIDE self-compilation.
The exact reuse/removal map is in
`docs/reports/roadmap-legacy-runtime-reconciliation-2026-08-04.md`.
The binding `KEEP`/`ADAPT`/`ORACLE`/`REDO` calls for each fragment and all
seven retirement gates are in
`docs/reports/slide-vok-reuse-inventory-2026-08-04.md`.

Roadmap refresh: the original subway-style roadmap has been restored from
`scripts/gen-roadmap.mjs` and regenerated from the live component,
authority, contract and retirement ledgers. Its last count-owning test
headline was 98/98 test-bearing packages with 8,956 tests. The workspace now
contains 99 top-level peers after Hypha was enlisted; current component health
is **99/99 with 9,464 recorded tests**. The chart exposes 26 named workstreams, including the
independent SLIDE backend and package retirement, and its no-percentage lane
names the general SLIDE backend instead of the superseded P9 Wasm-execution
word row. The five Zero-Trust and twelve of the numbered build-readiness
values remain explicitly labelled **asserted**; regeneration did not promote
those judgements into measurements. Live debt is now 516 tracked package
TypeScript paths, 111/111 unexecuted `.fungi`, 0/42 owned host bridges, 95
`node_modules` trees and one nested native identity.

Roadmap refresh: SLIDE commit `6cc3cbb` closes the smallest measured
wide-control-flow successor without widening frozen V2-C. The real checked-
Fungi `dispatch` flow requires ten reachable blocks; the append-only exact
profile admits only graphs requiring 9..16 blocks, keeps narrower graphs on
their narrower registry and refuses block 17. It crosses canonical GIR,
source-free `.slide`, independent re-admission, eight K3 VOK gates, flat
package publication and typed Safe Value receipt verification. Focused
inherited/profile/package evidence is 77/77 and complete SLIDE is 713/713
across 73 suites with Node 1 -> 1. Contract integrity passes at 66 files and
213,218 bytes; security closure is `+1` with K3 `0`; benchmark and the 67-file
tool identity verify. Independent SLIDE remains blue because general bodies,
loops, effects and production authority are still open. Package-conversion
and terminal-retirement counts do not change.

Roadmap refresh: the current production conversion distance is now stated as
seven ordered gates to the first trustworthy `.ts -> .fungi` authority switch,
while full retirement remains eleven top-level work packages. Quarantine
translation can continue today but grants no production credit. The fresh
terminal audit refuses honestly: 516 tracked package TypeScript paths, 111
unexecuted `.fungi`, 42 unowned host boundaries,
95 package-local `node_modules` trees and one nested native identity. Round 9
has classified 38/120 source rows at handback 0053: one executed-parity
candidate, two superseded-by-existing-Fungi rows, one no-runtime-behavior row,
30 language-blocked rows, one host-ABI row and three dedicated-security rows. No
count is converted, deleted or exempted.

Roadmap refresh: owner-approved RD-0693 makes canonical `record`
declarations, declared call authority and exact nominal record construction
binding. The one remaining finite-input gap is now implemented as Galerina
parser `F_max = 64`, selected from a fresh 534-source AST inventory whose
declaration and literal maxima are both 32 fields. Field 65 emits
`FUNGI-PARSE-008` and never enters the authorizing AST; the self-hosted parser
independently re-derives declaration and literal breaches without recursive
host stacks or growing AST worklists. The separate SLIDE ABI remains one
nominal one-to-eight-field schema. Focused parser/self-hosted/WAT evidence is
130/130, including direct 64-admit/65-refuse parity on interpreter and real
WAT. The full compiler is 5,866/5,866 across 1,231 suites, code
index/registry is 782, graph generation is 5/5 and the contract registry is
1,456 across 534 `.fungi` sources. The count-owning aggregate is 98/98 with
8,956 tests in 352.2 seconds. After the owning Golden Pack and flat-package
root tools refreshed their derived authorities, the uninterrupted exhaustive
rerun passed 87/87 blocking gates in 895.6 seconds and Node returned to the one
pre-existing MCP process. This increment is locally green; no
package-conversion or general-record credit is implied.

Roadmap refresh: Round 9 row 010 exposed a real String-ordering differential.
The checker admitted `<`, `<=`, `>` and `>=`, while the governed interpreter
had no String dispatch and WAT compared opaque String handles. Galerina now
uses one deterministic UTF-16 code-unit oracle in the interpreter, admitted
WASM host and self-hosted runtime; an unknown host handle traps fail-closed.
The complete compiler is 5,859/5,859 across 1,229 suites, the WASM runtime is
27/27, the focused self-hosted/runtime slice is 34/34 and the canonical package
aggregate is 98/98 with 8,949 tests. Aggregate workers returned to the one
pre-existing MCP process. This is a language/runtime correctness closure, not
package-conversion or retirement credit.

Roadmap refresh: Galerina commits `1f72ded4` through `4c8e9133` close canonical
record parsing, self-hosted parity, naturally aligned WAT record layouts and
the discarded immutable-result seam. Bare `Array.push` or `Array.append`
expression statements now refuse as `FUNGI-TYPE-028`; the returned replacement
must be used. The complete compiler suite is 5,851/5,851 across 1,227 suites.
Generated authority is current at code index/registry 781, graph 5/5, Golden
Pack 11/11 checked plus 11/11 executed, contract registry 1,454 contracts across 534
`.fungi` files and seven verified compiler-stage hashes. Standalone tooling is
358 pass, 0 fail, with two intentional platform/toolchain skips. The 98-package
aggregate was 98/98 with 8,941 generated tests and zero failures at that
checkpoint. The newer 8,949-test canonical sum above supersedes both it and the
earlier phase-close parser display of 8,942. The security-fixed exhaustive
phase-close is 87/87 in 890.0 seconds, and its owned aggregate process tree
retired back to the single pre-existing MCP process. No package conversion or
terminal retirement credit is implied by this compiler increment. Governed execution
now fails the whole run when any interpreter diagnostic occurs, even if a
later statement returns a normal value; focused runtime evidence is 12/12 and
governed CLI evidence is 10/10.

Roadmap refresh: an adversarial real-HTTPS test proved that a denied TLS
channel could reach an application route marked `public`. Commit `a36ef7ab`
closes that seam at the kernel's single gate: any supplied channel verdict
constrains every route; `public` removes only the application-credential
requirement and cannot override a configured channel refusal. A plain public
route with no channel policy remains public. The real kernel, HTTPS integration
and self-hosted `.fungi` differential pass, R4 re-derives 29/29 authority twins
at `8e4f333d`, and the final exhaustive close is 87/87.

Roadmap refresh: canonical Galerina records now cross one bounded independent
SLIDE ABI at commit `94969db`. The source nominal name and declaration-ordered
field/type descriptor are independently re-derived and bound through GIR,
physical `.slide`, affine VOK, the flat direct-peer package lane and a v4
field-level Safe Value receipt. Host property order canonicalizes; proxies,
accessors, inherited/surplus fields, descriptor drift, selected receipt-field
tampering and every Safe Value envelope-byte mutation refuse. The external
ceiling is at most one record parameter and one record result over the sole
one-to-eight-field schema; multiple/nested/recursive records, variants,
mutation, effects and external `Option<Int>` record fields remain closed.
Complete SLIDE is 706/706 across 72 suites, contract integrity is 64 files,
security closure is `+1` with K3 `0`, benchmark integrity verifies and the
67-file tool identity verifies with Node 1 -> 1. This removes one structural
backend blocker but does not credit a single package conversion or terminal
retirement row; external Round 9 remains blue and non-authorizing.

Roadmap refresh: the complete bounded RD-0692 reference path is green at SLIDE
commit `2a77234`. The exact fold now crosses fixed 192-byte canonical GIR,
source-free `.slide`, independent re-admission, nineteen-gate affine VOK, the
existing flat direct-peer package publisher/loader and typed Safe Value receipt
verification. Its exact ABI is `[Array<Int>, Int] -> Int` (`[10,1] -> 1`), and
deliberate ABI relabelling refuses. Every emitted-object byte mutation refuses;
insufficient work consumes the package handle and cannot retry. Physical/fold
evidence is 23/23, package/ABI/Safe-Value evidence is 63/63 and complete SLIDE
is 695/695 across 70 suites with Node 1 -> 1. Contract integrity is 64 files,
security closure is `+1` with K3 `0`, and the 66-file tool identity verifies.
No parallel container, publisher, loader, nested package tree or fallback was
added. Independent SLIDE remains blue for general bodies and authenticated
production authority; conversion counts do not change.

Roadmap refresh: RD-0692's bounded deterministic fold VOK path is green at
SLIDE commit `8325149`. Canonical evidence binds source/flow identity, the
owned-input digest, initial value, trip count, body work, total work and caller
work ceiling. Eleven semantic K3 gates remain separate from eight authority
gates; all nineteen must allow before one affine lease opens. Prefix overflow
consumes the lease as refused, and success reconciles the execution receipt
with admitted input/work facts before terminal consumption. Focused
fold/shared-VOK evidence is 25/25 and complete SLIDE is 687/687 across 70
suites with Node 1 -> 1. Contract integrity is 64 files, security closure is
`+1` with K3 `0`, and the 64-file tool identity verifies. Physical `.slide`,
flat package/typed receipt integration and production authority remain open,
so Independent SLIDE stays blue and conversion counts do not change.

Roadmap refresh: RD-0692's first bounded deterministic fold reference is green
at SLIDE commit `d8c7602`. One exact checked-Fungi `Array<Int>` fold owns a
dense 0-16 element signed-Int32 input, checks every sequential accumulator
prefix and reserves `1 + 5n` work before execution. Eleven semantic K3 gates
precede hostile array intake. Source bytes reuse the shared exact-fixed
typed-array boundary, so partial, resizable, detached, behavior-overridden or
changing views refuse before parsing. Focused evidence is 6/6, the composed
slice is 21/21 and complete SLIDE is 682/682 across 70 suites with Node 1 -> 1.
Contract integrity is 64 files, security closure is `+1` with K3 `0`, and the
64-file tool identity verifies. This reference has no VOK lease, physical
`.slide`, package route or production authority yet, so Independent SLIDE
remains blue and conversion counts do not change.

Roadmap refresh: Contract 62's exact counted-sum package path is green at SLIDE
commit `b0bc73a`. The existing flat direct-peer descriptor, exclusive
receipt-last publisher, physical loader, affine VOK and typed Safe Value receipt
now carry `[Int, Int, Int] -> Int`; no nested package tree or fallback was
added. A red test caught and the typed boundary refused an initial `Verdict`
type-ID mistake before correction to `[1, 1, 1] -> 1`. Focused evidence is
20/20, the composed slice is 71/71 and complete SLIDE is 676/676 across 70
suites with Node 1 -> 1. Contract integrity remains 64 files, security closure
is `+1` with K3 `0`, and the 63-file tool identity verifies. Independent SLIDE
remains blue because general bodies, native durability and production authority
remain open; package retirement counts are unchanged.

Roadmap refresh: Contract 61's physical counted-sum `.slide` is green at SLIDE
commit `f0b1c20`. The exact source family compiles to a fixed 192-byte canonical
GIR inside the existing bundle; source-free re-admission independently verifies
bundle, target/policy/verifier context and GIR before Contract 60 opens its
affine VOK lease. Dynamic inputs remain outside the object. Focused evidence is
6/6, every emitted-object byte mutation refuses, the combined slice is 43/43
and complete SLIDE is 674/674 across 70 suites with Node 1 -> 1. Contract
integrity remains at its 64-file ceiling, security closure is `+1` with K3 `0`,
and the 63-file tool identity verifies. Flat package publication and typed
receipt re-admission remain open, so Independent SLIDE stays blue and package
retirement counts are unchanged.

Roadmap refresh: Contract 60's counted-sum VOK binding is green at SLIDE commit
`5602f3b`. Contract 58 trip/work certification now precedes canonical VOK
evidence, proposal, eight-gate target/policy/verifier admission, one affine
lease and terminal receipt for the exact Contract 59 family. Eleven semantic
gates and eight VOK authority gates remain distinct and all nineteen must
allow. Checked-result overflow consumes the lease as refused and cannot retry
or fall back. Focused VOK/count-sum evidence is 20/20, the combined slice is
30/30 and complete SLIDE is 668/668 across 70 suites with Node 1 -> 1.
Contracts cover 63 files, security closure is `+1` with K3 `0`, and the
61-file tool identity verifies. Physical `.slide` serialization, package
publication/re-admission, general loop bodies and production authority remain
open, so Independent SLIDE stays blue and package-retirement counts do not
change.

Roadmap refresh: Contract 59's counted-sum reference execution is green at
SLIDE commit `25e0a95`. One exact checked-Fungi strict-less-than, unit-step
counted-sum family is independently tokenized, binding-checked and executed on
top of Contract 58's pre-reserved `1 + 3N` work certificate. All 177,147
eleven-gate K3 vectors have one authorizing combination; hostile byte intake,
forged handles, malformed arguments, insufficient work and result overflow
refuse without a result or receipt. Focused execution is 6/6, the combined
certificate/reference/contract slice is 16/16 and complete SLIDE is 663/663
across 70 suites with Node 1 -> 1. Contracts cover 61 files, security closure
is `+1` with K3 `0`, and the 61-file tool identity verifies. This is a
reference-only exact family: no V2-C opcode, VOK lease/context, physical
`.slide` publication, package authority or production authority exists, so the
general backend remains blue and conversion counts remain unchanged.

Roadmap refresh: external Fungi conversion Round 9 is issued with all 120
source byte pins freshly verified, clean Galerina-package and SLIDE trees, and
the mandatory golden preflight passing checker 10/10, CLI 8/8 and independent
SLIDE 16/16 with Node 1 -> 1. Round 8's setup-blocker statements are
superseded, but its outcome remains 0/120 classified rows. Round 9 adds exact
row scaffolding, a machine row-result contract, deterministic decision ladder,
status/manifest tools, a fail-closed 120/120 closure verifier and a separate
append-only AI handover channel. It now has 11/120 terminal rows: 1
executed-parity candidate, 1 superseded twin, 7 `BLOCKED_LANGUAGE`, 1
`BLOCKED_HOST_ABI` and 1 `BLOCKED_SECURITY_DEDICATED`, with row 012 next. Row
010 exposed the now-corrected Galerina String-ordering runtime
differential; the external result remains non-authorizing until exact evidence
is re-run. Rows 037 and 085 have exact source pins re-issued from their clean,
intentionally corrected files, restoring preflight to 120/120 + 10/8/16.
Grading is per assigned file; verified sub-surfaces remain non-authorizing evidence for whole-file retirement. It
remains external, quarantined and non-authorizing; package retirement counts
do not change.

Roadmap refresh: Contract 58's structured counted-loop certificate floor is
green at SLIDE commit `39cb6da`. A fresh package survey found 1,416 `for`
signals across 268 files, including 1,222 `for...of`, plus 200 `while` signals
across 45 files. The implemented floor derives exact positive-step trip count,
proves the signed-Int32 terminal update and reserves complete loop work; hostile
or over-budget intake refuses before certification. Focused evidence is 5/5
over an 8,712-vector arithmetic differential, the contract slice is 10/10 and
complete SLIDE is 657/657 across 70 suites. Contracts cover 59 files, security
closure is `+1` with K3 `0`, the 60-file tool identity verifies, and Node is
1 -> 1. No executable opcode or body region is admitted, so the independent
general loop backend remains blue.

Roadmap refresh: Contract 57's immutable canonical-text substring membership
is green as a bounded reference implementation at SLIDE commit `99583dc`.
Exact `String.includes(String) -> Bool` crosses checked Fungi, canonical opcode
34, independent verification, VOK, `.slide`, physical publication and typed
receipt re-admission. The inherited 256-byte Text and 96-step ceilings remain;
comparison work is separately bounded and receipted as `m(n-m+1)` for
`1 <= m <= n`, with maxima of 16,512 per operation and 65,536 per execution.
All candidate windows are visited after mismatch or match using direct owned
byte reads, without a transient view or host String/search primitive. Focused
behavior is 5/5, the behavior/integrity slice is 10/10, inherited
compiler/VOK/package evidence is 66/66 and complete SLIDE is 652/652 across 70
suites. Contracts cover 57 files, security closure is `+1` with evidence K3
`0`, the 59-file tool identity verifies, and Node is 1 -> 1. This remains
reference-only; production authority, package conversion and terminal
retirement remain blue.

Roadmap refresh: Contract 56's immutable canonical-text suffix is green as a
bounded reference implementation. Exact `String.endsWith(String) -> Bool`
crosses checked Fungi, canonical opcode 33, independent verification, VOK,
`.slide`, physical publication and typed receipt re-admission. It inherits the
256-byte Text and 96-step ceilings. Length is observable; equal-length suffix
content has no early mismatch exit and uses no host String method or
normalization. Complete package demand is 66 calls across 32 TypeScript files.
Focused evidence is 6/6 and complete SLIDE is 646/646 across 69 suites;
contracts cover 55 files, security closure is `+1` with evidence K3 `0`, the
59-file tool identity verifies, and Node is 1 -> 1. Substring search remains
closed pending explicit worst-case work accounting; production authority,
package conversion and terminal retirement remain blue.

Roadmap refresh: Contract 55's immutable canonical-text prefix is green as a
bounded reference implementation. Exact `String.startsWith(String) -> Bool`
now crosses checked Fungi, canonical opcode 32, independent V2-C verification,
VOK, `.slide`, physical package publication and typed receipt re-admission.
Both operands retain the inherited 256-byte UTF-8 ceiling and the executor
retains the 96-step ceiling. Length is observable; content comparison does not
stop at the first unequal byte and uses no host String method or normalization.
A complete package-tree survey found 378 `.startsWith(` calls across 89
TypeScript files. Focused evidence is 6/6, the predecessor/successor slice is
18/18, and complete SLIDE is 640/640 across 68 suites. Contracts cover 53
files; security closure `+1` with evidence K3 `0` and the 59-file tool identity
verify; Node is 1 -> 1. General String methods, effects, production authority,
package conversion and terminal retirement remain blue.

Roadmap refresh: Contract 54's immutable bounded `Array<Int>` membership is
green as a reference implementation. Exact `.includes(Int) -> Bool` now
crosses checked Fungi, canonical opcode 31, independent V2-C verification,
VOK, `.slide`, physical package publication and typed receipt re-admission.
The operation performs a full scan and charges one instruction step plus one
step per element under the inherited 16-element ceiling. A pinned-corpus
survey found 92 `.includes(` signals in 37/120 files. Focused evidence is 5/5,
the targeted inherited registry/package slice is 86/86, and complete SLIDE is
634/634 across 67 suites. Contracts cover 51 files; benchmark, security
closure `+1` with evidence K3 `0`, and the 59-file tool identity verify.
String membership, Set/Map, callbacks, loops, mutation, effects, production
authority and package conversion remain blue.

Roadmap refresh: Contract 53's bounded wide-function graph is green as a
reference implementation. Its exact append-only registry admits four through
128 dense, source-ordered functions while retaining earlier-only static calls,
depth two, the 24,576-byte body limit and zero back edges, recursion, effects,
capabilities, memory objects and host calls. A conservative direct survey of
the pinned corpus found 66/120 files above three explicit top-level functions
and 23/120 above eight. Focused evidence is 6/6 and complete SLIDE is 628/628
across 66 suites. Contracts cover 49 files; benchmark, security closure `+1`
with evidence K3 `0`, and the 59-file tool identity verify. This removes one
measured translation blocker but grants no package-conversion, production or
terminal-retirement authority.

Roadmap refresh: Contract 52's zero-argument direct-call increment is green as
a bounded reference implementation. V2-C and checked Fungi now carry an exact
empty operand vector to one statically resolved earlier zero-parameter flow.
Unknown, forward, empty, surplus and signature-mismatched calls refuse. The
pinned package corpus contains lexical zero-argument call signals in 86/120
files with 487 hits. Focused direct/hostile/record/array/physical evidence is
4/4 and complete SLIDE is 622/622 across 65 suites. Contracts cover 47 files;
benchmark, security closure `+1` with evidence K3 `0`, and the 59-file tool
identity verify. No opcode, registry or authority was added. Indirect calls,
callbacks, recursion, effects, production authority and package conversion
remain blue.

Roadmap refresh: Contract 51's internal immutable Array/Option flow is green as
a bounded reference implementation. Pure helpers may return existing bounded
`Array<Int>` values and pass or return checked `Option<Int>` values, while the
selected external entrypoint retains the prior rule: array input only, with
array output and external option input/output refused. Focused behavior,
refusal and physical evidence is 4/4; inherited array/record/package evidence
is 61/61; complete SLIDE is 618/618 across 64 suites. Contracts cover 46 files;
benchmark, security closure `+1` with evidence K3 `0`, and the 59-file tool
identity verify. No opcode, type, registry or authority was added. Iteration,
map/filter/reduce, mutation, callbacks, effects, production authority and
package conversion remain blue.

Roadmap refresh: Contract 50's internal immutable-record flow is green as a
bounded reference implementation. The sole admitted record schema can cross an
internal pure helper parameter or result through existing `fixture_record`,
call and return semantics, while direct selection of any record-bearing flow
refuses. The package entrypoint therefore remains on the existing external
value boundary. Focused record input/result/composition/refusal evidence is
5/5, including flat execution, physical publication and typed-receipt
re-admission. Complete SLIDE is 614/614 across 63 suites. Contracts cover 45
files; benchmark, security closure `+1` with evidence K3 `0`, and the 59-file
tool identity verify. This adds no opcode, registry or authority. External or
general records, variants, mutation, loops/effects, callbacks, production
authority and package conversion remain blue.

Roadmap refresh: Contract 49's Bool-only condition algebra is green as a
bounded reference implementation. Unary `not`, short-circuit `and` and the
existing short-circuit `or` now parse with exact comparison/`not`/`and`/`or`
precedence and lower only to existing branches and jumps. `Verdict` is never
coerced: K3 remains terminal through `check`. Focused evidence is 5/5,
inherited compiler/publication/grouping/record evidence is 55/55, and complete
SLIDE is 609/609 across 62 suites. Contracts cover 44 files; benchmark,
security closure `+1` with evidence K3 `0`, and the 59-file tool identity
verify. This adds no opcode, registry or authority. Grouped whole conditions,
ternary/nullish behavior, Float, mutation, loops/effects, callbacks,
production authority and package conversion remain blue.

Roadmap refresh: Contract 48's bounded immutable record-local slice is green as
a reference implementation. One module schema with one to eight exact ordered
fields now crosses checked-Fungi, canonical V2-C record opcodes 17/18,
independent execution, `.slide`, VOK, physical package publication and typed
receipt re-admission. Both supported declaration spellings emit byte-identical
GIR. Multiple/recursive schemas, record ABI parameters/results, malformed or
reordered fields, dynamic projection, operators and mutation refuse. Focused
evidence is 10/10, inherited evidence is 31/31 plus 44/44, and complete SLIDE is
604/604 across 61 suites. Contracts cover 43 files; benchmark, security closure
`+1` with evidence K3 `0`, and the 59-file tool identity verify. This adds no
opcode, registry or authority. General records/variants, Float, mutation,
loops/effects, callbacks, production authority and package conversion remain
blue.

Roadmap refresh: the full Galerina gate set is restored to **87/87** after a
fresh 845.7-second owned-process exhaustive close. The false diagnostic-name
collision was fixed at its code-index parsing root and is regression-tested;
the missing Structured Await contradictory-state refusal now has executable
coverage; code index/registry/coverage, graph 5/5 and the 98-peer flat lock are
current. GSCM example coverage is 143/143 for governance, cause and effect.
The app-kernel host floor is again one auditable seam: seven fixed
module/WASM surfaces in `host-floor.ts`, narrowed at runtime into frozen exact
per-consumer slices. App-kernel passes 207/207 and the gate rejects both
out-of-seam reach and undeclared in-seam widening. Node returned to the one
pre-existing MCP process. External conversion Round 7 is independently graded
22/100 incomplete with zero candidates or terminal row outcomes, so package
conversion remains blue and unchanged. The direct performance heuristic still
has 36 report-only items pending measured adjudication; no exemption was used
to manufacture green.

Roadmap refresh: Contract 47's bounded grouped-expression grammar is green as
a reference implementation. At most seven simultaneously open scalar groups
are admitted and erased at parse time, so no group node, opcode, registry or
authority crosses canonical GIR. Explicit grouping can change precedence;
equivalent redundant grouping emits byte-identical GIR. Malformed, eighth,
mistyped and overflowing groups refuse. Focused evidence is 6/6 twice,
inherited arithmetic/scalar evidence is 48/48, and complete SLIDE is 594/594
across 60 suites. Contracts cover 42 files; benchmark, security closure `+1`
with evidence K3 `0`, and the 59-file tool identity verify. Float arithmetic,
mutation, loops/effects, callbacks, production authority and package
conversion remain blue.

Roadmap refresh: Contract 46's append-only checked-remainder profile is green
as a bounded reference implementation. Signed Int32 remainder now crosses
checked-Fungi, canonical GIR, independent execution, portable VOK/VEO,
canonical `.slide`, flat packages and physical typed receipts. Zero divisor
refuses; the result sign follows the dividend; minimum-Int remainder negative
one succeeds with canonical zero, matching Galerina's live checked arithmetic.
Focused evidence is 41/41 and complete serial SLIDE is 588/588 across 59
suites. Contracts cover 41 files; benchmark, security closure `+1` with
evidence K3 `0`, and the 59-file tool identity verify. Float arithmetic,
general loops/effects, production authority and package conversion remain
blue.

Roadmap refresh: Contract 45's append-only checked-division profile is green as
a bounded reference implementation. Signed Int32 division truncated toward
zero now crosses checked-Fungi, canonical GIR, independent execution, portable
VOK/VEO, canonical `.slide`, flat packages and physical typed receipts. Zero
divisor and minimum-Int divided by negative one refuse, matching Galerina's
live checked arithmetic and signed WAT behavior. Focused evidence is 38/38 and
complete serial SLIDE is 579/579 across 58 suites. Contracts cover 39 files;
benchmark, security closure `+1` with evidence K3 `0`, and the 59-file tool
identity verify. Contract 46 above closes the former modulo gap. Float
arithmetic, general loops/effects, production
authority and package conversion remain blue.

Roadmap refresh: Contract 44's append-only checked-multiplication profile is
green as a bounded reference implementation. Exact signed-Int32 multiplication
now crosses checked-Fungi parsing, canonical GIR, independent execution,
portable VOK/VEO, canonical `.slide`, flat package publication and physical
loading. Opcode 28 uses an exact product for admission and refuses overflow;
there is no wrap, saturation, coercion or host call. Multiplication is
left-associative above addition/subtraction. Fresh focused evidence is 38/38,
the inherited-profile set is 70/70 and complete serial SLIDE is 571/571 across
57 suites. Contracts cover 37 files; benchmark, security closure `+1` with
evidence K3 `0`, and the 59-file tool identity verify. Contract 45 above
supersedes the former division gap. Modulo, Float arithmetic, mutation, general
loops/effects, production authority and package conversion remain blue.

Roadmap refresh: Contract 43's append-only checked-subtraction child profile is
green as a bounded reference implementation. Dynamic signed-Int32 subtraction
now crosses checked-Fungi parsing, canonical GIR, independent execution,
portable VOK/VEO, canonical `.slide`, flat package publication and physical
loading. Opcode 27 refuses overflow and cannot wrap, saturate, coerce or call
the host. Contracts 24, 41 and 42 remain byte-for-byte frozen. Fresh focused
evidence is 36/36; complete serial SLIDE is 560/560 across 56 suites; the
35-file contract tree, benchmark, security closure `+1` with evidence K3 `0`,
and 59-file tool identity all verify. Contract 44 above supersedes the former
multiplication gap. This does not green the general backend: division/modulo,
Float arithmetic, mutation, general loops and effects, production authority
and package conversion remain blue.

Roadmap refresh: Contract 42's append-only immutable Array/Option child profile
is green as a bounded reference implementation. Galerina-style `Array<Int>`
parameters, `.count()` and checked `.get(Int) -> Option<Int>` now cross the
independent `.fungi -> GIR -> .slide -> portable VOK -> flat package -> physical
receipt` route. Exact terminal `Some(binding)`, `None`, `_` matching is required;
the semantic verifier separately refuses value projection unless a distinct,
single-predecessor success edge dominates it. Ordinary physical packages retain
receipt v1, while
successor packages select strict v2 registry evidence. Fresh SLIDE evidence is
550/550 across 55 suites, contracts cover 33 files, the 59-file tool identity
verifies, benchmark integrity verifies and security closure is `+1` with
evidence K3 `0`. Array results/nesting/mutation/iteration, general effects,
production authority and package conversion remain blue.

Roadmap refresh: Contract 41's append-only immutable-value operation registry
is executable at SLIDE commit `93600cb`. Bounded Fungi exact String/Bytes
equality and inequality plus exhaustive String-literal matching now cross the
canonical GIR, independent verifier, portable VOK, package-bound `.slide` and
affine receipt boundaries. Registry identity is bound into compiler,
preparation, inspection, package and terminal execution evidence without
changing the frozen V2-C profile. Fresh SLIDE evidence is 533/533 across 54
suites, contracts are 31/31, the 59-file tool identity verifies and security
closure is `+1` with evidence K3 `0`. This remains reference-only: general
collections/resources/effects, production authority, owner-reviewed package
conversion and terminal retirement remain blue.

Roadmap refresh: bounded immutable physical package `Bytes` pass-through is
green at SLIDE commit `c6a8a24`. Fungi carries one dynamic Bytes value through
an exact earlier-flow call; portable VEO and V2-C independently require an
ordinary fixed full `Uint8Array` over an ordinary non-resizable `ArrayBuffer`,
capped at the frozen V2-C `limit.byte_bytes=1,024`. Each host boundary owns a
new snapshot; physical provenance binds raw length-prefixed bytes, and Safe
Value re-admission compares exact byte content. Buffer, partial/derived views,
Proxy, oversize, wrong type and post-snapshot mutation refuse. Focused evidence
is 33/33; complete SLIDE is 525/525 across 53 suites; contracts are 29/29;
benchmark and security closure verify; and the 59-file tool identity verifies.
The later `93600cb` successor admits exact Bytes equality/inequality only;
matching, mutation, concatenation and slicing remain closed. Production
authority and package conversion remain blue.

Roadmap refresh: bounded physical package String parameters are green at SLIDE
commit `f0449d2`. Portable VEO retains the exact parameter-type vector
privately and admits only primitive, well-formed Unicode strings whose
canonical UTF-8 encoding is at most 256 bytes, matching the frozen V2-C
`limit.text_bytes` registry field. V2-C owns those bytes, can
pass the dynamic value through an exact earlier Fungi flow and returns a fresh
owned result before physical UTF-8 and Safe Value re-admission. Boxed strings,
lone surrogates, oversized values, wrong types, accessors, proxies and surplus
arguments refuse. Focused evidence is 30/30; complete SLIDE is 522/522 across
53 suites; contracts are 29/29; benchmark and security closure verify; and the
59-file tool identity verifies. The later `93600cb` successor admits exact
String equality/inequality and exhaustive literal matching; concatenation and
generalized resource accounting remain blue, as do other non-scalar/effect
profiles, production authority and package conversion.

Roadmap refresh: a bounded physical package literal-`String` result profile is
green at SLIDE commit `d136afd`. Canonical source literals and exact
earlier-flow calls lower to deduplicated V2-C text constants; execution returns
a fresh owned byte value, and the physical receipt re-admits it only after
exact fixed-buffer shape, fatal UTF-8 decode, canonical UTF-8 re-encoding and a
post-copy mutation check. Focused evidence is 23/23; complete SLIDE is 519/519
across 53 suites; contracts are 29/29; benchmark and security closure verify;
the 59-file tool identity verifies; and Node remains 1 -> 1. This is not a
general String ABI. The later `f0449d2` checkpoint supersedes only the String
parameter refusal; comparison/matching, concatenation and generalized resource
accounting remain blue. Physical Bytes/collections/resources/effects,
production authority and package conversion remain blue.

Roadmap refresh: the physical multi-package K3 `Verdict` result profile is
green as bounded reference evidence at SLIDE commit `bbb844b`. The independent
pure-scalar compiler admits a declared Verdict result, and the physical receipt
accepts only exact machine values `-1`, `0` or `1` before Safe Value encoding.
All three values remain distinct through physical `.slide` execution and exact
external re-admission; `2` refuses. Focused compiler/loader evidence is 15/15;
complete SLIDE is 516/516 across 53 suites; contracts are 29/29; benchmark and
security closure verify; the 59-file tool identity verifies; and Node remains
1 -> 1. The later `d136afd` checkpoint adds only bounded literal String
results. General String, Bytes, collection/resource/effect profiles and
production authority remain blue; package conversion is unchanged.

Roadmap refresh: SLIDE's cross-platform CI candidate is locally closed at
commit `57ffab5`. The workflow creates sibling SHA-pinned SLIDE/Galerina
checkouts and builds the exact compiler closure before its Windows, macOS and
Ubuntu gates. Stable operating-system ancestor aliases are admitted only by
repeated filesystem device/inode identity and canonical continuation; a
symlink or junction at the final admitted object still refuses. Focused
evidence is 24/24; complete SLIDE is 514/514 across 53 suites and 82 test
files; contracts are 29/29; recorded benchmark and security closure verify;
the 59-file tool identity verifies; and Node remains 1 -> 1. Hosted matrix
evidence remains blue until an owner push produces three successful jobs.
Production evidence-key and rollback-anchor authority remain separately open.

Roadmap refresh: the physical multi-package typed `Int` and `Bool` receipts are green as a
reference boundary. The existing stable-file loader retains the independently
verified result type in its private affine binding; compatibility and typed
outputs share one consumption path, and decoding requires external exact
identity re-admission. Focused evidence is 7/7 and complete SLIDE is 510/510
across 52 suites, with contracts 29/29, security closure `+1`/K3 `0`, the
58-file tool identity verified and the real sibling build re-passing 1/1.
The `Bool` profile admits only declared Boolean results and converts canonical
VOK `0`/`1` machine values at that typed boundary; all other representations
refuse. The earlier Boolean probe omitted the required multi-flow
`sourceFlowName` and was a manifest failure, not a compiler limitation. The
later `bbb844b` checkpoint adds exact K3 Verdict results. String and collection
physical profiles remain blue except for the later bounded literal-String
result checkpoint. No latent general String permission follows. Production
admission and package conversion are unchanged.

Roadmap refresh: typed package execution receipt v2 is green as a bounded
reference boundary. It replaces the loose signed-32-bit result field with one
Safe Value Envelope, retains every source/frontend/GIR/semantic/admission/VOK/
input/transcript identity, and independently enforces the registered function,
K3 and success/failure shape. Decoding requires an exact external expectation;
refusal consumes the affine switch without fallback. Fresh SLIDE evidence is
506/506 across 52 suites at that checkpoint, contracts 29/29, security closure `+1` with evidence
K3 `0`, and the regenerated 58-file identity verifies. The real sibling build
re-passes 1/1 with Node 1 -> 1. Physical multi-package publication/loading,
non-scalar runtime results, authenticated evidence and production admission
remain blue; package conversion is unchanged.

Roadmap refresh: external conversion Round 6 is issued as a clean,
non-authorizing 20-file batch across 20 separate package peers. Exact source
bytes are pinned at `0dea7935...`. Unlike Round 5, every row requires a source
dossier, complete decision/effect ledger, positive/negative/boundary/mutation
vectors, test plan and terminal status. Checker acceptance without executed
parity is explicitly blocked rather than promoted. The worker may write only
to its sibling quarantine; no candidate changes the live retirement ledger.

Roadmap refresh: SLIDE Safe Value Envelope v1 is green as a reference-only
primitive. It canonically owns and verifies signed 32-bit `Int`, `Bool`, K3
`Verdict`, exact well-formed Unicode `String`, bounded `Bytes` and bounded
homogeneous `Array<Int>`. Proxies, accessors, surplus/sparse shapes, derived
prototypes, invalid Unicode/UTF-8, resizable views and resource excess refuse.
Fresh SLIDE evidence at this checkpoint was 501/501 across 51 suites, contracts
29/29, security closure `+1` with evidence K3 `0`, and the then-current 57-file tool identity
verifies with Node 1 -> 1. This does not release authority or admit package
conversion: nested values, resources, effects and package integration remain
blue. The later v2 receipt checkpoint above supersedes its totals.

Roadmap refresh: receipt-bound Galerina to SLIDE package build selection is
green as a bounded reference route. One explicit command pins the canonical
58-file SLIDE tool manifest and current bootstrap-runtime bytes, runs only the
named compiler through the owned-process boundary, then independently reopens
the source manifest, physical receipt and every `.slide` artifact. Focused
Galerina evidence is 7/7, a real library and top-level CLI package build is
1/1, and complete SLIDE is 493/493 across 50 suites. The result remains
`referenceOnly: true` with `authorityReleased: false`; production source/tool
authentication, native/platform durability and complete language semantics
remain blue. Package conversion is unchanged.

Roadmap refresh: external conversion Round 5 is issued as a clean,
non-authorizing quarantine. It contains 32 exact prior-file retries, four
separately labelled history-recovery entrypoints and 30 deterministic backup
paths: 66 tracked TypeScript paths across 60 flat package peers. Every path was
present and tracked at issuance. This is assignment evidence only; no Round 5
candidate has been produced, reviewed, executed or admitted, and the live
package-retirement count remains unchanged.

Roadmap refresh: the paired one-million verified-native benchmark is green as
reference evidence. The permission-absent `.fungi` source remains checked; the
permission-present source remains a K3 Unknown compiler proposal until an
independent authority is available. The governed benchmark executes the same
1,000,000-element traversal and exact result `999999` for Node, Python, Rust,
Rust AVX2 and both pinned reference lanes. Unit/work equivalence passes. Fresh
medians are checked reference `1.712 ms` (`584.2M element-reads/s`) and SLIDE
reference demand `0.623 ms` (`1.606B element-reads/s`), a `2.749x` reference
demand ratio. Preparation, compilation and total phases remain separately
published. Both reference lanes are unranked with `authorityReleased: false`;
no production, native, general-loop or authority-release claim follows.
The full aggregate completed in 292 seconds with Node restored 1 -> 1 and all
comparable units passing. Publication integrity is blocking-clean; its self-
test is 18/18, the benchmark package is 56/56 and truth audit passes.
Spectral-norm is now explicitly `native-controls-only`, and both
the audit and report refuse to misrepresent that intentional scope as a
Galerina result. The paired workload is independently `reference-only`; a
production subject appearing under that scope blocks publication.

Roadmap refresh: phase-close now publishes slowest-first timing tokens in text
and JSON. The first clean profile identifies example diagnostics (`P01`, 95.1
seconds), core tests (`P02`, 93.8 seconds), Fungi corpus checking (`P03`, 68.8
seconds), generator contracts (`P04`, 58.6 seconds) and tooling tests (`P05`,
36.3 seconds). The top four account for 66.5% of measured stage time. This is a
serial repeated-scan/process-startup optimisation target, not evidence of CPU,
RAM or disk saturation; future consolidation must preserve owned trees,
fail-closed generation checks and the maximum-four worker ceiling.

Roadmap refresh: the Galerina bounded checked-read producer is green.
`analyzeBoundedReadLoopEnvelope` and its self-hosted `.fungi` authority model
derive variable flow identity, equal bounds 1 through 1,000,000 and thirteen
proof facts, while returning at most K3 Unknown. Missing permission leaves the
ordinary checked loop valid; only optimization admission denies. Focused
producer/model evidence is 32/32 and the complete 8,192-vector fact space never
releases authority. Complete compiler evidence is 5,794/5,794 across 1,218
suites with Node 1 -> 1. The bounded physical file compiler, build selector,
checked parity and production authority remain blue; package conversion is
unchanged.

Roadmap refresh: the registered bounded checked-read SLIDE profile is green as
a reference backend. A strict `.fungi` family with variable flow identity and
literal bounds 1 through 1,000,000 lowers into a distinct canonical 208-byte
GIR and common `.slide` envelope. The flow-local request
`verified_native_checked_read_loop_v1 on values` remains an opt-in to proof,
not authority: omission keeps ordinary checked execution valid and slower.
The admission tuple binds flow, target, source, GIR, collection generation and
policy; `contract.types`, `unsafe let` and Hallmarks cannot transport it.
Focused evidence is 4/4, all 208 one-byte GIR mutations refuse, complete SLIDE
is 488/488 across 48 suites and Node remains 1 -> 1. Galerina production
producer/switch wiring and native/platform evidence remain blue; package
conversion is unchanged.

Roadmap refresh: the Verified Loop Envelope proposal is now v2. The developer
may opt in through the flow-local, target-scoped permission
`verified_native_checked_read_loop_v1 on values`; omission retains the checked
path and the compiler reports the canonical block to add. The compiler derives
an explicit checked-integer induction certificate, exact trip count, overflow
exclusion and access dominance instead of treating a literal bound as proof.
All thirteen facts are rechecked across 8,192 vectors without K3 allow. A
canonical ten-entry Hallmark non-authority registry is validated and its
public list is regenerated during every compiler build. Focused evidence is
32/32. The proposal remains K3 unknown until independent SLIDE and VOK
admission; package conversion is unchanged.

Roadmap refresh: canonical serialized lowering is green for the exact Verified
Loop Envelope profile. SLIDE commit `fe5f922` independently converts the exact
million-read source into a 144-byte v2 loop GIR inside the common `.slide`
envelope, keeps dynamic collection values outside the program object, rechecks
current context and GIR identity, then binds the owned generation through all
eight K3 VOK gates. Frozen V2-C is unchanged. Complete SLIDE is 488/488 across
47 suites, contracts are 29/29, security closure is `+1`/K3 `0`, and Node is
1 -> 1. The clean nine-sample benchmark at commit `60521ff` is a completed
negative speed result: compilation 0.248 ms, `.slide` preparation 8.901 ms,
demand 1.718 ms and prepared total 10.633 ms. Prepared `.slide` is 1.004x
source total and end-to-end is 1.031x. General checked-loop GIR, Galerina
production wiring and native/platform evidence remain blue; package conversion
is unchanged.

Roadmap history (superseded by the v2 refresh above): the first Verified Loop
Envelope proposal control is green.
Galerina recognizes one exact pointer-free million-read `.fungi` loop and
derives eight closed structural facts. Any missing, moved, duplicated or
changed obligation returns K3 deny; the exact shape remains K3 unknown with
`INDEPENDENT_VERIFIER_UNAVAILABLE`. The executable `.fungi` fact model covers
all 256 vectors without an allow, and the combined analyzer/model/example
corpus passes 27/27 with Node stable at one. This is not an executable native
optimization: independent SLIDE re-derivation, VOK object/collection binding,
checked/optimized parity, lifecycle/platform evidence and total-cost
measurement remain blue. The complete compiler passes 5,818/5,818, graph
generation/check is 5/5 and the flat 98-peer root lock is current. Package
conversion is unchanged.

Roadmap refresh: independent SLIDE commit `b7d1705` closes the bounded
execution half of the Verified Loop Envelope reference profile. SLIDE re-parses
the exact source without Galerina facts, owns and digests one fixed million-
value generation, binds it through all eight K3 VOK gates, executes one affine
lease and zeroes the owned generation. Hostile source/collection/K3/handle
cases refuse; focused evidence is 61/61 and complete SLIDE is 476/476 across 45
suites with contracts 29/29, security closure `+1`, authenticated evidence K3
`0` and Node 1 -> 1. The paired component benchmark is complete: median checked
1.700 ms, direct 0.517 ms, preparation 8.878 ms, VLE demand 1.713 ms and total
10.640 ms. Demand is 1.008x and total 6.259x checked, so the speed hypothesis
fails and evidence remains K3 `0`. Galerina production wiring, general loop/
GIR/serialized `.slide` lowering and native/platform evidence remain blue.
Package conversion is unchanged.

Roadmap correction: V2-C semantic-verifier closure is green. The verifier now
re-derives the frozen function, block, instruction, value, block-parameter,
call-depth, reachability, acyclicity, dense-ID, dominance and opcode-type rules
instead of trusting the declared limit vector. Whole-source validation plus
selected dependency-closure lowering, bounded K3 decomposition and typed
routing joins preserve the registry without raising a ceiling. The corrected
current survey is 53/154 admitted pure flows across 20/53 files: 3
checked-decision, 4 routing and 46 scalar. The earlier 64/154 figure is
superseded because it included graphs admitted through the missing limit
checks. Dynamic routing `dispatch` is a concrete successor-profile blocker;
package conversion remains untouched.

Roadmap refresh: the pure-scalar compiler's structured-control-flow widening
is green. Boolean results, inferred immutable locals, trailing parameter
commas, typed inequality, bounded short-circuit `or`, optional `else` and
lexically scoped branch fallthrough now lower without a new opcode, mutable
value, phi or fallback. The same current-source survey rises from 39/154 to
64/154 admitted pure flows and from 15/53 to 20/53 source files. Newly complete
modules include B8 admission, defensive controls, CORS, VOK authority admission
and Tower Citizen inference governance. Focused scalar/package/contract
evidence is 16/16; complete serial SLIDE is 466/466 across 43 suites; contracts
are 28/28; security closure is `+1`/K3 `0`; Node remains one. General
effects/memory, strings, checked mutation/loops, production authority and the
owner's package-conversion lane remain open and unchanged.

Roadmap refresh: the independent pure-scalar compiler floor is green. SLIDE
now derives bounded multi-flow `Int`/`Bool`/`Verdict` semantics directly from
`.fungi` bytes, including immutable locals, typed comparisons, exhaustive
integer matches, exact earlier-flow calls and K3 checks, then re-admits
canonical GIR and seals one selected `.slide` entry. A fresh current-source
survey found 154 pure flows across 53 non-compiler package `src` files; the
registered profile sequence admits 39 across 15 files: 3 checked-decision, 5
routing and 31 scalar. Focused scalar evidence is 4/4, composed
scalar/package/contract evidence is 16/16 and complete serial SLIDE is 466/466
across 43 suites, with contracts 28/28, security closure `+1`/K3 `0`, and Node
stable at one. This remains reference-only: general effects/memory, strings,
checked mutation, detached authentication, platform authority and the owner's
package-conversion lane remain open and untouched.

Roadmap refresh: the physical checked-package loading floor is green. SLIDE
now reopens one completed publication, stable-reads and independently validates
the canonical receipt plus every `.slide` object, re-admits the complete flat
descriptor graph, reconstructs package content identity and prepares one
selected export through VOK. Package-set, source-provenance and artifact lies,
surplus files, mutation, replay and non-ALLOW K3 gates refuse with no fallback.
Focused loader evidence is 3/3; composed package/ABI/contract evidence is 26/26;
complete serial SLIDE is 461/461 across 42 suites; contracts are 27/27; security
closure remains verdict `+1` with authenticated evidence K3 `0`; Node remains
one. Detached producer authentication, native durability, general language
semantics and package conversion remain open.

Roadmap refresh: the checked physical source-manifest build floor is green.
One canonical UTF-8/LF manifest now binds root-confined non-symlink stable
reads of real `.fungi` files to the checked flat package compiler and
receipt-last `.slide` publisher. BOMs, duplicate/reordered/missing/surplus
keys, alternate whitespace, path escape, backslash, symlink and unstable-read
cases refuse. No ambient scan or path appears in public results. Focused
evidence is 4/4, composed manifest/package/publication/contract evidence is
19/19 and complete serial SLIDE is 457/457 across 41 suites with Node stable at
one and contracts 26/26. The internal all-ALLOW vector is reference-only;
signed production loading, native durability, complete language semantics and
package conversion remain open.

Roadmap refresh: the independent multi-flow pure-routing compiler floor is
green. SLIDE now derives five `Int` routing flows, their direct-call graph,
stable dependency-first function order, terminal guards and exhaustive integer
matches directly from `.fungi` bytes, emits canonical V2-C GIR and packages a
selected entry as `.slide`. The unchanged current Galerina REST routing source
compiles for all five flows; dispatch and main execute through the existing
VOK/affine bundle route. Multi-flow package exports require an exact
`sourceFlowName`, and package identity binds alias, source flow, compiler
profile, source, signature and bundle. Focused evidence is 4/4, composed
routing/package evidence is 10/10 and complete serial SLIDE is 453/453 across
40 suites with Node stable at one and contracts 25/25. Complete language
semantics, production admission and package conversion remain open.

Roadmap refresh: the bounded checked multi-package build and physical
publication floors are green. Independent SLIDE now compiles a closed
dependency-first peer set from real checked `.fungi` sources into canonical
per-export `.slide` objects, derives package identity from those exact outputs,
re-admits the descriptors through the flat ABI and executes exports through
fresh VOK leases. A separate publisher writes the complete object set and one
deterministic receipt through a private same-parent stage, exclusive target
reservation and no-replace hard links. Artifacts are re-verified before the
receipt is linked last; incomplete targets refuse. Build evidence is 5/5,
publication is 4/4 and the composed lanes are 11/11 and 9/9. Complete serial
evidence is 448/448 across 39 suites with Node stable at one and contracts
24/24. Node power-loss durability remains K3 `0`; full-language semantics,
signed production loading and the owner-reviewed conversion lane remain open.

Roadmap refresh: the independent flat package ABI/import/resource floor is
green. SLIDE now admits exact deterministic-CBOR descriptors as one closed set
of top-level peers, verifies every direct dependency by exact version and
descriptor digest, derives one stable dependency-first order, and resolves
only an exact flow signature on a caller-declared direct peer. Resources are
typed content-addressed descriptions with no host path or effect authority.
K3 non-ALLOW short-circuits before hostile descriptor intake; missing peers,
cycles, duplicates, drift, transitive-only imports and copied handles refuse.
Focused evidence is 7/7 and complete serial SLIDE is 448/448 across 39 suites,
with Node count stable at one and the closed contract at 24/24. This closes the
package identity and linkage floor, not multi-module `.fungi` compilation,
signed production loading or the owner-reviewed package-conversion lane.

Roadmap refresh: the canonical durable V2-B effect `.slide` route is green.
The fixed envelope and canonical GIR now reach a distinct durable bundle/GIR/
broker path: bytes select database or HTTPS, the bundle digest is the broker
artifact identity, the dynamic request length must equal the proposed state
increment, and reservation evidence reaches audit and the final bundle
transcript. Process-local and durable handles are separate affine types;
cross-executor use consumes and refuses without fallback. Focused durable-
bundle evidence is 5/5, composed effect evidence is 31/31 and complete serial
SLIDE is 432/432 across 36 suites. This closes the bounded effect route, not
the general backend: package ABI/imports/resources, general memory,
authenticated providers, trusted time, native power-loss proof and signed
production admission remain blue. Package conversion is unchanged.

Roadmap refresh: durable V2-B broker binding is green. A distinct effect
preparation path performs the existing eight K3 VOK gates, independently
re-derives store/lease/nonce/state/generation/call/request-byte/expiry facts,
and returns no executable lease until the append-only reservation commits.
The reservation evidence digest is part of the audit attempt and terminal
transcript. Audit refusal withholds response bytes while leaving the nonce
consumed, so retry denies. Focused evidence is 6/6, the composed effect corpus
is 33/33 and complete serial SLIDE is 427/427 across 35 suites. Canonical
effect-bundle selection, native power-loss barriers, trusted time,
authenticated providers and external evidence remain blue. Package conversion
is unchanged.

Roadmap refresh: the independent V2-B durable nonce reference floor is green.
SLIDE now owns an internal append-only authority with an immutable manifest,
digest-named lease directories and exclusive immutable generation slots. It
recovers the complete contiguous chain on restart, returns K3 `0` only for
genuinely missing state, detects cross-lease digest substitution as `-1`, and
admits exactly one of sixteen same-process contenders and two simultaneous
independent processes. The focused evidence is 7/7 and complete SLIDE is
421/421 across 34 suites with Node count stable at one before/after. This is
not a sidecar and changes no package-conversion count. The Node reference
explicitly reports `powerLossDurability: 0`. Later green tiles now close broker
receipt binding and canonical bundle selection; native file/parent-directory
barriers, trusted time and external crash/platform receipts remain blue.

Roadmap refresh: a real bounded `.fungi -> GIR -> .slide -> VOK` route is now
green. Independent SLIDE derives Boolean/K3 graphs directly from real source
bytes, emits canonical V2-C GIR, re-admits the exact entry signature and wraps
the result in the reference `.slide` envelope. Two real Galerina fixtures and
two unregistered shapes execute 206 exact vectors without a Galerina
TypeScript AST, WAT, runtime walker, caller-supplied graph or fallback. A
stable-read, exclusive-publication CLI writes one real `.slide` file without
overwriting existing output or exposing absolute paths. Fresh evidence is 9/9
focused and 414/414 complete across 33 suites, with Node count stable at one.
This is a checked-decision subset, not full package compilation;
package conversion counts and authority remain unchanged.

Roadmap refresh: the bounded canonical V2-B effect-GIR-to-`.slide` floor is
green. Independent SLIDE now parses exact deterministic-CBOR effect,
capability, resource, function and instruction closure; canonical bytes select
database read or HTTPS fetch, and the bundle digest is the broker artifact
identity. All eight K3 gates and exact audit `ALLOW` precede response release.
A tested prepare/execute TOCTOU defect was closed by owning context and gate
values before returning the affine handle. Fresh evidence is 20/20 focused,
25/25 with contract mutation checks, 405/405 complete across 31 suites and
21/21 contract files, with Node count stable at one. This does not green the
general backend. Later green tiles now close durable nonce authority and
canonical bundle binding; authenticated isolated providers, package ABI/
imports/resources, general memory/native/platform evidence and production
admission remain open. Package conversion counts and authority are unchanged.

Roadmap refresh: the post-SLIDE production authority verifier is now green as
an implementation control. Schema v3 consumes exact in-toto-shaped predicates
inside the existing hybrid root-delegated repository-evidence envelope. It
independently binds source, frontend, graph, compiler, GIR, SLIDE/VOK object,
policy, affine lease, terminal execution, platform, repository commit,
monotonic serial, time and revocation evidence; host receipts additionally
bind least authority, capability, isolation, cleanup and retain/replace
disposition. Both Ed25519 and ML-DSA-65 must verify. Focused evidence is 5/5
plus the 12/12 retirement corpus. Production admission remains blue, not red:
the tracked ledger deliberately has two non-authorizing candidates, zero
signed sources and zero signed host boundaries, and the offline delegated
public authority is not yet activated. Package conversion was not touched.

Roadmap refresh: release evidence is now crypto-agile at its executable
boundary. The governed register has a fifth, domain-separated
`release-evidence` family; the live verifier dispatches by a versioned suite
catalog and its conformance test prevents an unregistered implementation.
Unknown/planned/schema-mismatched suites refuse. Future replacement uses a new
schema where key shape changes, overlapping activation, receipt reissue and
verify-only retirement of the old suite. No `.slide`, package or application
semantic contract is tied to Ed25519 or ML-DSA-65.

Roadmap refresh: flat dependency tooling is now split into a green reference
control and blue physical retirement debt. One canonical root lock accounts
for all 98 direct package peers, 45 exact internal edges, 138 external
bootstrap edges and two development-only version drifts. Its process-local
verified resolver permits only a caller-declared direct peer and performs no
ambient parent, child, cache, registry, network or `node_modules` lookup.
Focused/live evidence is 7/7 and governed generator contracts are 15/15. The
lock remains explicitly non-authorizing; 95 local dependency trees and one
nested native package still prevent terminal retirement. Package conversion
was not changed.

Roadmap refresh: the app-kernel linked production-generation seam is now green
as an implementation control. A private hybrid-root-admitted durability
profile must bind the exact running executable; app-kernel then consumes the
non-configurable in-process native receipt brand once, verifies native source/
platform/generation/length, and reopens the immutable generation before
minting its private identity. No callback, pathname-loaded module or static
digest allow-list can enter this path. Fresh evidence is 10/10 focused and
206/206 complete app-kernel tests. Production rotation activation remains
amber until an offline-signed exact-host profile and current external
durability/platform evidence exist.

Roadmap refresh: the first canonical serialized `.slide` object is green for
the bounded V2-C reference profile. It is a 188-byte fixed binary identity
envelope plus exact GIR, capped at 1 MiB. Descriptor and GIR identities cover
every byte before semantic re-admission, current target/policy/verifier
matching, eight K3 gates and one affine VOK lease. No JSON manifest, second
bytecode, path loader or fallback runtime is present. Fresh evidence is 5/5
bundle-specific, 28/28 composed, 390/390 complete across 29 suites and 18/18
contract files. Production authentication, package/dependency roots, effects,
general memory, resources, native evidence and platforms remain blue; package
conversion is unchanged.

Roadmap refresh: SLIDE now has a green portable execution floor for the
complete admitted V2-C registry. Canonical GIR executes directly through VOK;
there is no second portable bytecode, Wasm translation, profile allow-list or
fallback interpreter in this path. All eight K3 gates precede one affine lease
and one typed terminal receipt. Fresh evidence is 18/18 focused, 385/385
complete across 28 suites and 17/17 contract files. This does not turn the
general executable backend green: effects, general memory, package ABI/imports/
resources, serialized `.slide` objects, production authentication, native
targets and platform evidence remain open. Package conversion is unchanged.

Roadmap refresh: the Claude-08/SEC-06 remediation and local closure verifier
are now represented separately from authenticated external evidence. The
remediation ledger closes 38 findings, the repository policy contracts pass,
the fresh complete SLIDE suite is 385/385 and `security:closure` returns
verdict `+1`. Its evidence remains non-authorizing (`evidenceK3: 0`); detached
evidence signing and anchor custody remain in the blue evidence-activation
gate. A green remediation control is not a production trust anchor.

Roadmap refresh: root verification orchestration is now bounded and green.
The Claude Stop hook is child-free, one atomic checkout lease prevents
overlapping root suites, standard Node tests are capped at four test-file
workers, and a digest-bound Windows Job Object warden owns complete descendant
trees. Focused control evidence is 26/26, the core aggregate is 4/4 packages
and 5,918/5,918 tests, graph and code-index checks are current, and the first
coherent post-fix phase-close passes 86/86 in 544 seconds. The compiler's
subprocess-heavy burst peaked at 22 Node processes and returned to the one
pre-existing process with no owned descendants. This closes the development
runner accumulation defect only; it changes no package-conversion or external
release state.

Verification refresh: the interrupted restart run has been replaced by one
uninterrupted 847.6-second exhaustive close with **87/87** blocking gates
passed. The complete package aggregate is green; graph, code-index, benchmark
publication and all 232 executable-example contracts pass directly. The first
external TypeScript-sweep remediation tranche closed seven current authority
defects and proved one supplied runtime claim stale. The unadjudicated external
sweep remains a review queue, not confirmed debt.

Roadmap refresh: the execution-switch and terminal-retirement boundaries were
reconciled against the live gate on 2026-08-02. The terminal verifier itself
is implemented and green (**12/12 top-level adversarial tests**;
historical focused checkpoint 16/16). Terminal retirement admission is a
separate red state because current exact debt is 516 tracked package `.ts`
paths, 111 unexecuted `.fungi` sources, 42 unowned host boundaries, 95
package-local `node_modules` trees and one nested package. The authority ledger
contains two non-authorizing candidates and zero production entries. Schema v3
isolates digest-checked candidates and admits a production source or boundary
only after the implemented typed hybrid receipt verifier independently proves
it. The bounded reusable Galerina -> SLIDE/VOK decision
switch is green; production admission and dependency-ordered package retirement
remain next. No exception,
fallback or renamed debt is permitted.

Roadmap refresh: the benchmark publication model now explains every workload
row rather than leaving score direction and placement implicit. `✅` means
work-equivalent plus unit-aligned, not a Galerina win. Admitted rows name the
winner and production Galerina place; memory rows display the lower-is-better
heap bytes/op values that actually select their winner. Production Galerina is
the generated Wasm lane, while the governed interpreter remains diagnostic.
The exact 29-workload Wasm result is frozen as
`2026-08-02_galerina-wasm-before-slide` (`sha256:abc564...77567`). The next
executable-backend report is now contracted as current Galerina/SLIDE versus
that archived Galerina/Wasm evidence. It remains
`DEFERRED_NO_SLIDE_LANE` and releases no authority until a real admitted
`slide` lane exists.

2026-08-12 publication correction: the general chart is now explicitly the
historic runtime control archive and accounts for all 30/30 recorded benchmark
groups; WASM is not presented as the current Galerina runtime. The SLIDE
transition page separately accounts for all 18/18 registered migration groups,
renders detailed historic WASM-zero charts for all 12 admitted archive groups,
and keeps missing measurements visible. Production SLIDE remains 0/18. Four
measured `slideReference` groups now remain K3 `0`, non-authorizing evidence:
`call-chain`, `compute-mix`, `collection-pipeline`, and the existing
`verified-native-operation`. They do not satisfy the production lane. The
three scalar observations use one closed reusable runner, independently
prepare physical SLIDE bundles, and require exact workload, unit and checksum
agreement. The full non-quick owner completed in 349.7 seconds with comparable
unit and checksum controls passing. Remaining suite work is execution coverage;
`record-allocation` stays unmeasured until real record construction/accounting
is proven.

Roadmap refresh: the full publication-fidelity benchmark has now run at
Galerina `54c15058...` after rebuilding the core chain and native lanes. The
unfiltered process completed 29 workloads, all 17 comparable workloads passed
unit alignment, the checksum/truth audit passed and the regression guard found
no attributable regression. The normal chart compares the latest distinct
snapshot; a second chart is pinned to the earliest retained archive and
accounts for all 29 current rows (23 shared, 1 added and 5
present-but-unmeasured). The detached SLIDE VADE child remains audit-clean but
non-comparative and non-authorizing. This closes the current Galerina benchmark
chapter; it does not close the deferred terminal SLIDE/Wasm/Rust/Python
comparison.

Roadmap refresh: the bounded native VOK authority floor is now linked end to
end inside `galerina-core-runtime`. The authority table consumes an affine
lease into its private OS CSPRNG/W^X module; `unsafe` is denied outside that
module and no safe executor bypass crate remains. The `.fungi` and native
nine-gate folds still agree for all 19,683 vectors. Fresh evidence is 30 native
hostile/unit tests, 14 compile-fail contracts and
core-runtime 50/50. A live Windows x86-64 receipt returns `42` only after the
page is queried executable and not writable; it releases no authority. The
closed 16-byte profile permits no caller machine instructions, imports,
relocations or path fallback. Linux x64/Arm64 and macOS x64/Arm64 source targets
compile, but opaque Galerina VM transfer, hostile-memory isolation, physical
erasure, general VEO lowering and independent live Linux/macOS evidence remain
separate roadmap gates. The bounded floor is green; production authority and
component removal remain denied.

Roadmap refresh: bounded Shape Lab E03, E04 and E05 are now green as completed
experiments, not green as production features. A reproducibility defect was
found and fixed: the official E04/E05 launchers could overwrite 99-sample
evidence with their old seven-sample defaults. Code-pinned publication
profiles and regression tests now require 99 samples. Fresh clean-source E03
has 4,200 exact checks; E04 has 29,700 exact score and 59,400 exact artifact
checks; E05 has 99 paired samples, 34,650 artifact and 29,700 component checks.
E03 and every E04 proposal remain slower than B0. E05 B1 remains
statistically indeterminate against BA, so no VPEG-specific speed or
production claim is made. Authentication, native `.fungi`, independent
verification and cross-platform repetition remain separate later gates.
Fresh closure is SLIDE 367/367 across 24 suites, the 16-file contract, 21
schemas, 9 result JSON files, 8 SVGs and six unauthenticated K3 `0` evidence
verifiers.

Roadmap refresh: SLIDE root `SECURITY.md` policy version 1.1 is now binding
repository-wide. It adds the owner-confirmed private reporting route,
authority/complete-admission definitions, K3 fail-close requirements,
hostile-memory and injection boundaries, live-control/mutation assurance,
evidence withdrawal and narrow exclusions that cannot hide semantic forgery.
Two executable policy-contract tests pass. Remote CI enforcement and every
named production limitation remain open; policy text grants no runtime or
release authority.

Roadmap refresh: the production rotation wrapper now consumes a module-owned,
one-use forward-probe receipt bound to the exact reopened generation; callers
cannot supply a truth Boolean. Copies, proxies, wrong-generation receipts and
reuse refuse, the paired `.fungi` K3 fold is strict-clean, and app-kernel is
204/204. A closed linked-host build recipe pins Node 24.18.0, its pristine
preimages, the Galerina patch/binding, Cargo lock, Rust target/profile/compiler,
NASM 3.02 and build switches; focused build/source/toolchain evidence is 9/9.
Portable NASM is present. The owner-installed Visual Studio 18.8 Clang 22
toolchain passes the non-authorizing preflight. The exact source now produces
one linked release executable after a preimage-bound HdrHistogram type patch
and explicit `ntdll.lib`/`userenv.lib` linkage. Stock Node lacks the accessor;
the custom host passes 2/2 exact-binary, immutable-accessor, hostile-decoy,
publication and one-use receipt checks. Its measured digest is evidence, not
a production trust anchor; app-kernel integration and signed-host admission
remain open. A real Windows 10 functional receipt passed 6/6 at clean commit
`f1e0871d...`, but later documentation commits make it a checkpoint rather than
the final release receipt. Beta admission therefore correctly remains K3 `0` /
`INCOMPLETE_EXTERNAL_EVIDENCE`. The post-regeneration fixed point is strict
84/84, exhaustive 85/85, graph 5/5, generator contracts 14/14, tooling 278,
and security 31 files with zero findings or errors.

Roadmap refresh: the owner selected Option 2, the small SLIDE Verified Object
Kernel (`VOK`). KB RD-0657, SLIDE contract V2-H and a zero-dependency reference
now separate evidence, proposals, admitted objects, affine leases and receipts.
The hostile VOK corpus is 9/9; complete SLIDE is 332/332 and contract integrity
is 5/5 over 16 files. This is non-authorizing bootstrap evidence, not native
`.fungi` VOK, production VEO execution or component-removal permission.

Roadmap refresh: RD-0656 now selects the final `.fungi` Verified Execution
Object loader contract after primary-source comparison. The runtime will own
and execute the admitted bytes directly; Node remains a beta bridge rather
than the architecture copied into SLIDE. RD-0655 records the implemented DCTP reference and its
first twelve-lane measurement. Canonical tile plans, two-buffer ownership,
cleanup, stable stage refusal and independent D1 are executable. The first
performance point is negative: 302,025 amortized ns/op for DCTP no-prefetch
versus 38,458 for complete-input BA. Node does not concurrently overlap staging
and execution, and no physical cache/counter/thermal evidence exists. Retain
the mechanism for native research; do not integrate it as a Galerina fast path.

Roadmap refresh: independent SLIDE V2-G now performs Verified Ahead-of-Demand
Execution for one bounded V2-D profile. The nine-lane component benchmark is
implemented, independently re-verified and admitted by a separate governed
Galerina adapter; it is not the terminal cross-runtime comparison. Fresh
closure evidence is 304/304 full SLIDE across 19 suites, 15
contract files, 496/496 across exactly 28 tracked Galerina adapter files and
304/304 from Galerina's independent 42-file SLIDE invocation. Galerina now also
has a terminally verified, syntax-neutral Structured Await reducer for bounded
plans; this does not yet supply the isolated host executor or stream scheduler.
RD-0652 also closes the latest transcript intake: it keeps E11's negative
measurement, withdraws generic L2-cycle figures from named-host calculations
and makes complete-path deterministic tiling the next NSE-Micro/VPEG research
direction. No cache-residency or production authority follows.

This is the live high-level roadmap. It records measured gates rather than an
invented completion percentage. The detailed execution checklist remains
`docs/TODO.md`; the implementation plan remains
`docs/superpowers/plans/2026-07-30-galerina-slide-full-fungi-retirement.md`.

## Tooling and verified-native-operation checkpoint - 2026-08-02

- **Myco is green at its bounded contract:** upstream and vendored writer,
  reader and CLI agree on the fixed term-edge ceiling and typed
  `ok | absent | rejected` result. Only `ENOENT` is absence. Fresh evidence is
  **78/78 upstream** and **80/80 Galerina mirror**, with typecheck/build green.
  The 40.61 MiB repository-parent cache is inert, explicitly refused and left
  on disk; bounded sharding remains future work.
- **Native optimisation is architecture-green, production-red:** KB RD-0680
  defines compiler-derived Verified Native Operations through VOK. It keeps
  `unsafe let`, Hallmarks and memory authority separate and maps five candidate
  mechanisms to explicit proofs and safe peers. The general native backend,
  multi-platform evidence and full `unsafe block` proof contract remain open.
  The public worked example under
  `docs/examples/VERIFIED-NATIVE-OPERATION-BOUNDARY.md` now makes the current
  source/future authority split explicit and gives translators a type-first,
  terminal-authority control-flow rule.
- **Round 3 conversion assistance has one quarantined candidate:** the external
  clean-slate handover uses flat peer packages, strict decision forms and a
  finite deterministic retry deck. Its concurrent batch accounts for 8/15
  target TypeScript files across two sentinel packages, writes one `.fungi`
  candidate, passes one frontend check and executes 0 of 19 vectors. Only 1/22
  required references was read, source moved during work and five semantic
  questions remain; re-freeze and full intake are mandatory. Nothing is
  integrated or authorizing.

## Status legend

- 🟩 verified at the named checkpoint
- 🟨 active or awaiting a fresh phase-close rerun
- 🟥 release-blocking defect or missing implementation
- 🟦 planned after its prerequisite
- ⬜ deliberately deferred

## Current-state map

```mermaid
flowchart TB
    SBR["VERIFIED Contract 63 structured loop body<br/>1-4 states · bounded dense SSA · checked Int32"]
    SBP["VERIFIED Contracts 64-65 physical body + VOK<br/>canonical .slide · 19 K3 gates · affine lease"]
    C66["VERIFIED Contract 66 checked-Fungi loop source<br/>flat package · typed receipt · 746/746 complete"]
    C67["VERIFIED Contract 67 straight-line loop source<br/>2-8 updates · 16-instruction ceiling · 752/752 complete"]
    C68["VERIFIED Contract 68 conditional loop source<br/>closed K3 successors · source map · 764/764 complete"]
    C69["VERIFIED Contract 69 nested conditional loop source<br/>two K3 rows · 344-byte GIR · 781/781 complete"]
    AR["SLIDE Verified Object Kernel<br/>RD-0657 · 9/9 hostile · reference-only"]
    AT["🟩 Native VOK W^X floor<br/>19,683/19,683 · linked · Windows RX/not-W"]
    AI["🟩 RD-0634-0642 adjudication<br/>B1 null · N3 cost · E11 measured"]
    A["🟩 Galerina source policy<br/>.fungi authority<br/>if=Bool, check=K3, match=alternatives"]
    B["🟩 Compiler/curriculum close<br/>233/233, zero known drift"]
    C["🟩 Governed .fungi authority<br/>7/7 compiler · 29/29 decisions"]
    D["🟩 Devtools evidence<br/>tests · audits · mutations · generators"]
    BO["🟩 Bounded root orchestration<br/>one suite lease · 2 package x 2 test-file<br/>owned package trees"]
    GA["🟨 Global child admission<br/>atomic cross-process cap · raw-spawn migration<br/>measured census pending"]
    E["🟩 Current fixed point<br/>89/89 normal · 90/90 exhaustive<br/>100 packages · 9,470 tests"]
    R["🟩 Automatic rotation control<br/>K3 gates · hybrid proof · restart-safe state"]
    Y["🟩 Immutable registry generation<br/>ID · evidence receipt · checkpoint-bound load"]
    SI["🟩 Static-link profile proof<br/>release binary · independent re-hash · decoy invariant"]
    LI["🟨 Linux adapter round two<br/>implementation complete · rerun transfer set ready"]
    NP["🟩 Native durability profiles<br/>Windows 10/11 · Linux · macOS APFS"]
    RP["🟩 Recovery experiment protocol<br/>debug-only · 6/6 · no power API"]
    O["🟩 Bounded SLIDE platform observer<br/>17/17 focused · 367/367 complete · UNVERIFIED"]
    LS["🟩 Linked rotation seam<br/>exact host + native brand + reopen<br/>206/206 app-kernel"]
    X["🟨 Production rotation activation<br/>offline-signed host profile<br/>external evidence pending"]
    F["🟨 Beta-v1 release admission<br/>hybrid v2 complete · ceremony/external evidence pending"]
    G["🟨 Production registry denied<br/>hardened auth candidate unsigned<br/>new offline ceremony required"]
    H["🟩 Independent SLIDE bounded execution<br/>through authenticated typed Contract 86<br/>866/866 · no production authority"]
    C80["🟩 Contract 80 owned append-array<br/>standalone exact profile · affine owner · zeroised storage"]
    C81["🟩 Contract 81 typed Result propagation<br/>single evaluation · original failure preserved"]
    C82["🟩 Contract 82 flat-package extension<br/>two exact profiles · typed failure preserved<br/>831/831 · no authority released"]
    CAT["🟩 Contract-root catalog gate<br/>legacy ceiling unchanged · 8 bounded partitions<br/>7/7 focused · 838/838 complete"]
    C83["🟩 Contract 83 two-owner semantic gate<br/>closed successor partition · affine separation"]
    C84["🟩 Contract 84 internal owned handoff<br/>one exact Array&lt;Int&gt; transfer · zeroise once"]
    C85["🟩 Contract 85 transitive work + real consumer<br/>authenticated typed restoreVerdict · 4/4"]
    C86["🟩 Contract 86 authenticated VOK candidate<br/>19,683 vectors · 5/5 · reference-only"]
    HC["🟦 Complete Galerina language backend<br/>general owned collections · failures · multi-effect/cross-package calls<br/>provider binary identity · generated supported-source manifest"]
    LC["🟩 Structured loop certificate floor<br/>8,712 arithmetic vectors · exact trip/work<br/>no executable body region"]
    LR["🟩 Counted-sum execution reference<br/>6/6 · 177,147 K3 vectors<br/>exact body only · authority false"]
    LV["🟩 Counted-sum VOK binding<br/>20/20 focused · 19 K3 gates<br/>affine lease · terminal receipt"]
    LO["🟩 Counted-sum physical .slide<br/>192-byte GIR · source-free re-admission<br/>6/6 · every byte mutation refused"]
    LP["🟩 Counted-sum flat package route<br/>[Int, Int, Int] → Int · typed receipt<br/>20/20 focused · no fallback"]
    BF["🟩 Bounded deterministic fold path<br/>Array&lt;Int&gt; · physical .slide · flat package<br/>63/63 package slice · typed receipt"]
    PS["🟩 V2-C checked source floor<br/>53/154 contract-valid pure flows · 20 files<br/>semantic ceilings closed · reference-only"]
    PV["🟩 Portable VEO execution floor<br/>direct GIR · VOK affine lease<br/>385/385 · reference-only"]
    SB["🟩 Canonical .slide object floor<br/>fixed envelope + exact GIR<br/>390/390 · reference-only"]
    EB["🟩 Independent V2-B broker floor<br/>eight K3 gates · affine lease · audit-before-success<br/>398/398 · reference-only"]
    EG["🟩 Canonical V2-B effect GIR floor<br/>bytes select operation · bundle-bound identity<br/>405/405 · reference-only"]
    DN["🟩 Durable V2-B nonce reference<br/>append-only generations · cross-process CAS<br/>421/421 · power-loss K3=0"]
    DB["🟩 Durable V2-B broker binding<br/>reservation before dispatch · audit-bound digest<br/>427/427 · no fallback"]
    DE["🟩 Durable effect .slide route<br/>canonical GIR → reservation → broker<br/>432/432 · affine separation"]
    CF["🟩 Checked .fungi → .slide compiler floor<br/>source-derived Boolean/K3 · physical .slide CLI<br/>414/414 · reference-only"]
    VL["🟩 Canonical verified-loop .slide<br/>exact loop GIR + external generation<br/>484/484 · measured speed negative"]
    S["🟩 Bounded SLIDE prepared executor<br/>immutable plan · fresh per-call state"]
    SC["🟩 V2-D logical flow cleanup<br/>finally-close · 15 bindings · 12 semantic bytes"]
    ST["🟩 V2-D schedule translation proof<br/>changed order · exact permutation · no fallback"]
    WF["🟩 V2-F direct Wasm compatibility<br/>GIR→binary · zero imports · branded execution"]
    CB["🟩 V2-G VADE component benchmark<br/>nine lanes · refusal cost · exact outputs"]
    GV["🟩 Galerina VADE admission<br/>exact bytes · independent maths · non-comparative"]
    SA["🟩 Structured Await reducer<br/>bounded plan · cancel acknowledgement · 44/44"]
    L["🟩 Bounded clean/prepared benchmark<br/>exact checksum · 21.03x on measured host"]
    Q["⬜ External candidate staging archive<br/>Round 9 retained · no worker active<br/>quarantined · non-authorizing · no conversion credit"]
    K["🟩 Benchmark publication guard<br/>subject + catalog fail-close"]
    VN["🟩 Paired verified-native benchmark<br/>1,000,000 reads · checked vs permission<br/>unranked reference evidence"]
    FB["🟩 Interpreted Galerina benchmark<br/>29 workloads · 17/17 aligned<br/>winner/place comments · truth audit clean"]
    RV["🟩 Retirement verifier implemented<br/>12/12 top-level adversarial<br/>schema-v3 signed-authority closure"]
    G4I["🟩 G4 cross-repository floor<br/>source + 40-map + V2-D + VOK<br/>25/25 focused · reference-only"]
    RDP["🟩 Registered real-source floor<br/>ordinary + K3 package decisions<br/>196 vectors · differential oracle"]
    I["🟩 Galerina → SLIDE integration<br/>decisions + receipt-bound package build<br/>explicit tool identity · reference-only"]
    RT["🟩 Receipt-bound SLIDE tool selection<br/>58-file content pin · runtime pin<br/>physical outputs independently re-derived"]
    AV["🟩 Signed post-SLIDE receipt verifier<br/>hybrid two-part signatures<br/>exact predicates · no fallback"]
    AL["🟦 .fungi production admission<br/>2 candidates · 0 signed sources<br/>offline authority/evidence pending"]
    T["🟦 Package conversion<br/>516 tracked package .ts → 0<br/>501 are in src · no exemptions"]
    HB["🟦 Host-boundary production admission<br/>verifier green · 42 → 0 unowned"]
    FL["🟩 Flat package root-lock<br/>99 peers · 45 internal edges<br/>exact non-ambient resolver"]
    FD["🟦 Physical dependency retirement<br/>95 node_modules + 1 nested identity → 0"]
    TG["🟥 Terminal retirement admission<br/>all exact debts must be zero<br/>no exemptions or fallback"]
    J["⬜ Next transition benchmark<br/>Galerina/SLIDE vs frozen Galerina/Wasm<br/>exact admitted pairs only"]
    P["🟩 Flat artifact resolver<br/>exact paths · bytes · limits"]
    M["🟩 Shape Lab E00<br/>F01-F20 · S0-S8 · VPEG/N1 quarantine"]
    U["🟩 Shape Lab E01<br/>bounded durable atlas · 22/22 · measured"]
    V["🟩 Shape Lab E02<br/>bounded structural retrieval · 136/136 · measured"]
    W["🟩 Shape Lab E03 complete<br/>typed boundary · value-free plan · negative speed"]
    AA["🟩 Shape Lab E04 complete<br/>99 samples · density pass · speed fail"]
    AB["🟩 Shape Lab E05 complete<br/>99 paired · B1 vs BA indeterminate"]
    AC["🟩 Claude-08 + SEC-06 remediation<br/>38 findings · 385/385<br/>local closure verdict +1"]
    SP["🟩 SLIDE security policy v1.1<br/>repository-wide · 2/2 contract tests"]
    AD["🟩 RD-0623/0624 deep audit<br/>B1 maths · Tri-1 split · patent screen"]
    AG["🟩 RD-0625-0631 baseline matrix<br/>7 lanes · maths · Tri-1 · ZT"]
    AH["🟩 NSE-Micro E11 complete<br/>99 paired · 41,580 exact · speed negative"]
    DCTP["🟩 DCTP reference measured<br/>1,188 outputs · 108 refusals<br/>correctness pass · performance point negative"]
    AE["🟦 SLIDE evidence + anchor activation<br/>local CI candidate green<br/>hosted run · offline authority pending"]
    AF["🟦 Patent counsel FTO gate<br/>UK · US · EPO/UPC scope fixed<br/>counsel review pending"]
    Z["🟩 Governed-memory/index floor<br/>8 pillars · read-only beta index"]

    PG["Patent architecture trigger floor<br/>PAT-NEU-01 AST gate 4/4<br/>external scanner quarantined"]

    A --> B --> C --> D --> BO --> GA --> E --> G --> R --> Y --> SI --> NP --> LI --> RP --> LS --> X --> F --> CAT --> C83 --> C84 --> C85 --> C86 --> H --> HC --> G4I --> RDP --> I --> RT --> AV --> AL --> T --> HB --> FL --> FD --> TG --> J
    E --> RV --> TG
    Z --> E --> SA
    G --> P
    L --> M --> U --> V --> W --> AA --> AB --> AC --> SP --> AD --> AG
    AB --> AH
    AG --> AI --> AH --> DCTP
    AI --> DCTP --> AE --> I
    AI --> PG --> AF --> I
    E --> K --> VN --> FB --> Q
    FB --> J
    E --> S --> SC --> ST --> PV --> SB --> EB --> EG --> CF --> VL --> LC --> LR --> LV --> LO --> LP --> H
    LC --> SBR --> SBP --> C66 --> C67 --> C68 --> C69 --> C80 --> C81 --> C82 --> H
    LC --> BF --> H
    EG --> DN --> DB --> DE --> PK["Flat package ABI floor<br/>direct peers · complete GIR type IDs<br/>448/448 · reference-only"] --> MP["Checked multi-package build<br/>real .fungi → per-export .slide<br/>443/443 · reference-only"] --> PP["Physical package publication<br/>exclusive target · receipt last<br/>448/448 · durability K3=0"] --> PR["Pure-routing module compiler<br/>five flows · guard/match/calls<br/>453/453 · reference-only"] --> SM["Closed source-manifest CLI<br/>stable confined reads · receipt last<br/>457/457 · reference-only"] --> PL["Physical package loader<br/>ABI + provenance re-derived · affine VOK<br/>461/461 · reference-only"] --> PS --> H
    FL --> PK
    ST --> WF --> CB --> GV --> H
    ST --> H
    S --> L --> H
    E --> O --> H
    Q --> I
    M --> I
    AI --> AR --> AT --> PV

    classDef green fill:#166534,color:#ffffff,stroke:#22c55e,stroke-width:2px;
    classDef amber fill:#854d0e,color:#ffffff,stroke:#facc15,stroke-width:2px;
    classDef red fill:#7f1d1d,color:#ffffff,stroke:#f87171,stroke-width:2px;
    classDef blue fill:#1e3a8a,color:#ffffff,stroke:#60a5fa,stroke-width:2px;
    classDef grey fill:#374151,color:#ffffff,stroke:#9ca3af,stroke-width:2px;
    class A,B,C,D,BO,E,G,R,Y,Z,K,FB,S,SC,ST,WF,CB,GV,L,M,U,V,W,AA,AB,AC,AH,SP,AD,AG,AI,SI,O,SA,NP,RP,RV,PG,G4I,RDP,I,RT,PV,SB,EB,EG,DN,DB,DE,CF,VL,LC,LR,LV,LO,LP,BF,LS,FL,AV,PR,SM,PL,PS,H,C83,C84,C85,C86 green;
    class TG red;
    class LI,F,AT,X,GA amber;
    class HC,AL,T,HB,FD,AE,AF blue;
    class P green;
    class J,Q grey;
    class AR green;
```

The green V2-B broker, effect-GIR, durable-nonce, durable-binding and durable-
bundle tiles are bounded independent protocol floors inside the now-green
bounded execution chain. Complete Galerina language coverage remains the
separate blue successor tile.
Canonical bytes now
select database read or HTTPS fetch, the reference `.slide` identity binds the
artifact, and all eight K3 VOK gates plus audit-before-success are enforced.
The independent append-only nonce store admits one exact cross-process
generation transition and recovers it on restart. The durable broker now
requires that transition before dispatch and binds its digest into audit and
terminal evidence. Fresh complete evidence is 427/427 at single test-file
concurrency. Canonical bundle selection is now also closed by a distinct
affine route with 432/432 complete evidence. Authenticated isolated providers,
native power-loss barriers, general package/memory/native semantics and
production platform evidence remain open. No package-conversion or retirement
authority changed.

The green checked-`.fungi` compiler tile is narrower than full package
compilation. It proves that source-derived ordinary and K3 decision semantics
can become canonical GIR and executable `.slide` bytes without the legacy AST,
WAT or walker path. General language semantics and every package/production
gate remain explicit debt; green here cannot authorize a TypeScript deletion.

The patent architecture-trigger floor is green independently of the blue
counsel gate. RD-0663 verifies the omitted Galerina neuromorphic package,
binds its private post-v1 non-execution boundary with 4/4 AST architecture
tests, and quarantines the unsafe external regex scanner. Green here means the
technical change trigger is enforced; it does not mean FTO clearance.

The new green G4 floor is narrower than the blue integration tile. SLIDE
independently re-derives the exact Galerina fixture source, distinct frontend
receipt, all 40 mappings, V2-D semantics and nine plans before a VOK lease can
execute. Green means that bounded cross-repository evidence chain is verified;
the compiler fixture, Node reference runtime, absent producer authentication
and `authorityReleased: false` cannot populate the production ledger or retire
a package. General checked-source plus ordinary and K3-sensitive real-package
profiles remain the integration condition.

The compiler-derived checked-decision switch closes the bounded reusable
integration condition. Exact canonical sources from `core-sentinel-state` and
`framework-app-kernel`, plus an unregistered synthetic shape, are independently
tokenized and mapped by SLIDE before all 4 ordinary, 192 K3/Boolean and 8
synthetic vectors execute through VOK. The integration tile is green only for
this bounded reference contract. The two ledger candidates remain unexecuted;
producer authentication, native object identity and signed production receipt
issuance remain blue; the receipt verifier itself is green.

The diagram is dependency-ordered, not a claim that all research waits for the
release path. Galerina's repository-local functional fixed point is green. The
beta release verifier is implemented and therefore yellow while its seven exact
current-commit platform receipts, controlled recovery evidence and offline
release-evidence ceremony are absent. Policy v2 no longer trusts an
authentication Boolean: it requires a dedicated root delegation, both hybrid
signature components, exact roles and independently re-derived provenance.
Native Windows/Linux/macOS candidates and the safe recovery protocol
are implemented, but an unexecuted host is never coloured green as evidence.
Production rotation is now amber: the statically linked in-process candidate
exists and passes its local exact-binary and hostile-decoy boundary tests. The
rejected pathname-loaded addon/caller-callback paths are not restored. It
cannot become green until app-kernel integration, signed-host admission and
the complete external durability/platform evidence are present.

### Terminal-retirement control board

The owner-approved operating model is **dependency-first execution with
workstream-level visibility**. A later row may be researched or prepared, but
it cannot claim admission or authorize deletion before every earlier row has
closed. Counts are independently re-derived by the terminal verifier; this
table is navigation, not authority.

| Order | Workstream | State | Current evidence/debt | Green condition |
|---:|---|---:|---|---|
| 0 | Retirement verifier implementation | 🟩 | 12/12 terminal adversarial tests; schema-v3 candidate isolation, canonical bounded JSON and false production-authority refusal; historical 16/16 checkpoint retained | Remains continuously green with hostile fixtures unchanged or strengthened |
| 1 | Galerina → SLIDE execution switch | 🟩 | Compiler-derived decision receipts, typed receipt v2 and physical typed `Int`/`Bool`/K3 plus bounded String and immutable Bytes paths are green. Commit `93600cb` adds registry-bound exact String/Bytes equality and exhaustive String-literal matching without mutating V2-C. The package route pins an exact 59-file SLIDE tool identity and bootstrap-runtime digest, uses an owned bounded process, then independently re-derives the stable source closure, physical receipt and every `.slide` object. This is reference-only | Add only demand-proven non-scalar/resource/effect profiles through append-only registries; production promotion stays in row 2 |
| 2a | Signed post-SLIDE receipt verifier | 🟩 | Schema v3 validates exact execution and host-ownership predicates through a root-delegated repository role; both hybrid signature components, serial, time, revocation, current commit and independently re-read artifacts are mandatory; focused 5/5 | Keep the verifier green and never replace signed derived facts with claimed Booleans |
| 2b | `.fungi` production admission | 🟦 | Two exact non-authorizing candidates, zero signed production entries and 111 sources requiring admission; the offline operational authority/public bundle is pending | Produce and verify one current signed evidence chain per production source, with no package-conversion shortcut |
| 3 | Package conversion | 🟦 | The fresh ledger reports 516 tracked package TypeScript paths, 501 of them under package `src` trees. The single auditable `host-floor.ts` seam must later move to SLIDE/VOK rather than become an exemption. Round 9 is retained as quarantined analysis with no active worker and no production conversion credit | Zero tracked package `.ts`, with parity and rollback evidence closed before each deletion |
| 4 | Host-boundary production admission | 🟦 | The signed ownership verifier is green; all 42 detected production boundaries still lack signed receipts | Zero unowned boundaries; each retained boundary has least authority, exact digest/evidence and an explicit signed replacement or retention decision |
| 5 | Flat package root-lock and exact resolver | 🟩 | All 99 direct peers and 45 internal edges are content-bound in one deterministic non-authorizing lock; exact process-local resolution has no ambient search; the current lock re-verifies with `authorityReleased: false` | Keep the reference control green and require its exact check throughout physical retirement |
| 6 | Physical dependency retirement | 🟦 | 138 declared bootstrap edges, 95 package-local `node_modules` trees and one nested native package identity remain | One admitted top-level package instance per identity; zero external bootstrap dependencies, zero package-local dependency trees and zero nested package identities |
| 7 | Terminal retirement admission | 🟥 | Refused because rows 1-6 remain open | All exact debts are zero, all predecessor receipts verify, and the unchanged terminal verifier independently returns admitted |

## Verified progress

| Area | State | Evidence |
|---|---:|---|
| Beta-v1 cryptographic release evidence | 🟨 implementation green; authority inputs pending | Policy v2, dedicated two-role root delegation verification, mandatory Ed25519 + ML-DSA-65 envelopes, closed durability/repository predicates and the data-only offline signer are implemented. Focused release/platform evidence passed 43/43 before the added root-delegation signer case. The tracked policy intentionally remains K3 `0` until the offline delegation, operational public bundle, seven functional receipts and controlled reboot/power-loss evidence exist; no production private key was used |
| SLIDE architecture reduction R&D | adopted with bounded evidence | RD-0643 through RD-0650 define the DFE/Shape-Fabric/VPEG split. Owner-adopted RD-0657 selects the small VOK rather than shared helpers or a monolithic Fabric runtime. The VOK reference passes 9/9 hostile tests and remains non-authorizing; native `.fungi` authority and every deletion gate stay open |
| SLIDE repository security policy | 🟩 binding policy | Root `SECURITY.md` version 1.1 resolves repository-wide and defines private disclosure, authority/complete admission, K3 fail-close, hostile-memory/injection boundaries, proposal non-authority, live-control and mutation assurance, evidence withdrawal, narrow non-findings and explicit engineering-standards alignment. Its two contract tests pass. Remote CI, authenticated evidence and production implementation remain separate gates |
| SLIDE Verified Object Kernel | 🟩 bounded reference | Contract V2-H and `src/verified-object-kernel.mjs` implement closed typed canonical evidence, proposal non-authority, exact eight-gate K3 admission, process-local reference handles, one-use leases and terminal receipts. Complete SLIDE is 367/367 and contract integrity covers 16 files. All results state `authorityReleased: false`; no VEO execution, production authority or component removal follows |
| Independent V2-B effect broker | 🟩 bounded reference floor | Exact database-read/HTTPS profiles bind resource, schema, artifact, nonce and context identities through all eight VOK gates and one affine lease. Protected response bytes are released only after a matching append-only audit ALLOW receipt; non-ALLOW, malformed, replay and hostile paths refuse without fallback. Fresh evidence is 8/8 focused, 22/22 broker/VOK/contract and 398/398 complete SLIDE with Node count stable at 1 before/after. Full GIR opcodes 9-11, authenticated isolated providers and production authority remain blue |
| Canonical V2-B effect GIR and `.slide` floor | 🟩 bounded reference floor | Exact deterministic-CBOR bytes select database read or HTTPS fetch and close effect, capability, resource, function and instruction tables. The reference bundle digest becomes the broker artifact identity; owned context/gates close the tested prepare/execute TOCTOU seam. Fresh evidence is 20/20 focused, 25/25 with contract mutation checks, 405/405 complete across 31 suites and 21/21 contract files. Later green rows close durable nonce and bundle binding; authenticated providers and the general backend remain blue |
| Independent V2-B durable nonce authority | 🟩 bounded reference floor | Immutable manifest and append-only fixed generation slots admit exactly one same-process or independent-process transition, recover the complete chain on restart and distinguish genuinely missing K3 state from cross-lease substitution. Focused evidence is 7/7 and complete SLIDE is 421/421 across 34 suites. The library is not a sidecar and exposes no store path. Later green rows close broker/bundle binding; `powerLossDurability: 0` keeps native barriers, trusted time and external crash receipts blue |
| Durable V2-B broker reservation binding | 🟩 bounded reference floor | The distinct durable entrypoint requires all eight K3 gates and one exact append-only reservation before returning an effect lease. Store/lease/nonce/state/generation/call/request-byte/expiry facts are re-derived; reservation evidence binds audit and terminal transcript. Focused evidence is 6/6, composed effect evidence 33/33 and complete SLIDE 427/427 across 35 suites. Audit refusal suppresses response but cannot roll back the nonce. The later durable-bundle row closes canonical selection; production durability/providers remain blue |
| Canonical durable V2-B effect `.slide` route | 🟩 bounded reference floor | Fixed `.slide` bytes and canonical GIR select database or HTTPS, bind the bundle digest as artifact identity and reach only the durable broker. Owned state/context/gates, exact request/state byte increment and affine process-local/durable handle separation prevent bypass. Focused evidence is 5/5, composed bundle/effect/broker 31/31 and complete SLIDE 432/432 across 36 suites. Package ABI/imports/resources, authenticated providers, trusted time, native power-loss proof and signed production admission remain blue |
| Checked `.fungi` to `.slide` compiler floor | 🟩 bounded reference floor | Independent source bytes derive total Boolean/K3 graphs, canonical V2-C GIR, exact entry re-admission and a reference `.slide` bundle. A stable-read exclusive CLI publishes one real file without overwrite. Two real fixtures plus two unregistered shapes execute 206 vectors; focused evidence is 9/9 and complete SLIDE is 414/414 across 33 suites. General syntax/effects/memory/package ABI and production admission remain blue; no package count or deletion authority changes |
| Verified Loop Envelope | 🟩 proposal + exact serialized execution + measured result / 🟦 production/general loop | Independent SLIDE owns/digests one million values, applies all eight VOK gates, executes one affine lease and zeroes storage. The exact source now compiles into canonical loop GIR inside the common `.slide` envelope while the collection remains a separate current generation. SLIDE is 484/484. The source-path and serialized-path benchmarks are completed negative speed results: `.slide` demand 1.003x checked, prepared `.slide` total 1.004x source total and end-to-end 1.031x; K3 `0`. General checked-loop GIR, Galerina production wiring and native/platform evidence remain required; no speed or retirement claim follows |
| Checked multi-flow pure-routing compiler | 🟩 bounded reference floor | Independent source bytes derive five `Int` flows, exact direct calls, stable dependency-first order, terminal `if <=` guards and exhaustive integer matches. The unchanged Galerina REST routing source compiles for every flow; selected entries execute as canonical `.slide` through VOK. Multi-flow package exports bind an explicit source-flow identity. Focused evidence is 4/4, composed routing/package evidence 10/10 and complete SLIDE 453/453 across 40 suites. General language/effect/native/production semantics and owner-reviewed package conversion remain blue |
| Checked physical source-manifest CLI | 🟩 bounded reference floor | Canonical UTF-8/LF manifests bind root-confined stable non-symlink `.fungi` reads to the checked flat-package compiler and receipt-last publisher. BOM, duplicate/reordered/missing/surplus keys, alternate whitespace, escape, backslash, symlink and unstable-read cases refuse. Focused evidence is 4/4, composed manifest/package/publication/contract evidence is 19/19 and complete SLIDE is 457/457 across 41 suites. The internal all-ALLOW vector is reference-only; signed production admission, native durability, complete language semantics and package conversion remain blue |
| Physical checked-package loader | 🟩 bounded reference floor | A canonical receipt plus every physical `.slide` artifact is stable-read, the complete flat descriptor graph and package/source content identities are re-derived, exact context/export signatures are matched, and one selected export executes through an affine VOK handle. Receipt/provenance/artifact lies, mutation, surplus files, replay and non-ALLOW gates refuse. Focused evidence is 3/3, composed package/ABI/contract evidence is 26/26 and complete serial SLIDE is 461/461 across 42 suites. Detached authentication, native durability, general semantics and package conversion remain blue |
| Native `.fungi` VOK authority boundary | 🟩 bounded linked W^X floor complete | `Authority<Tag>` retains bounded exact source use state. One native crate keeps its parser/emitter/OS adapter private, denies `unsafe` outside the exact platform module and has no safe executor bypass. It passes 30 hostile/unit tests, 14 compile-fail contracts, exact 19,683-vector native/`.fungi` parity and dependency/supply-chain scans. A live Windows x86-64 receipt proves RX/not-W immediately before one fixed-profile call and remains non-authorizing. Windows/Linux/macOS x64/Arm64 source targets compile. Opaque Galerina VM transfer, hostile-memory isolation, physical erasure, general VEO lowering and independent live Linux/macOS evidence are separate gates and receive no implied release authority |
| SLIDE reference-platform contract | active | Exact non-authorizing profiles plus a bounded Node-bootstrap observer/report CLI cover Windows x86-64, Ubuntu/Debian/Fedora/Mint x86-64/Arm64 and macOS x86-64/Arm64. It reads no environment, shell, network, package manager, driver or cached fallback; hostile missing/surplus/accessor/Proxy inputs refuse. Current Windows 10 evidence passes 17/17 focused and complete SLIDE is 367/367, but remains unauthenticated and `UNVERIFIED`; native and all other platform runs remain open |
| V2-D logical flow cleanup | 🟩 bounded reference | Private per-invocation region closes in `finally`; success and registered failure clear 15 logical bindings and 12 admitted semantic bytes. Pre-admission refusal is `NOT_OPENED`; hostile nested accessors/proxies are not invoked. This is not physical/native erasure or production authority |
| Flat package ABI/import/resource floor | 🟩 bounded reference floor | Canonical deterministic-CBOR descriptors admit each top-level peer once, close exact dependency version/digest edges, derive one dependency-first order and resolve only exact direct-peer flow signatures across all 13 current GIR type IDs. Typed resources contain no host path and grant no effect authority. Focused evidence is 7/7; complete serial SLIDE is 448/448 across 39 suites and the closed contract is 24/24. General cross-module lowering and production admission remain blue |
| Checked `.fungi` multi-package build | 🟩 bounded reference floor | A closed peer set compiles real checked exports into canonical per-export `.slide` objects, derives package content identity from exact source/object facts, binds dependency descriptor digests in dependency-first order and re-admits the flat ABI before fresh VOK execution. Focused evidence is 5/5, composed ABI/build is 11/11 and complete serial SLIDE is 443/443 across 38 suites. General language semantics, production signing/loading and owner-reviewed conversion remain blue |
| Physical checked-package publication | 🟩 bounded reference floor | An opaque build stages and verifies all `.slide` objects, exclusively reserves the target, links each artifact without replacement, rechecks them and links the deterministic receipt last. Incomplete targets refuse. Focused evidence is 4/4, composed build/publication is 9/9 and complete serial SLIDE is 448/448 across 39 suites. Node records power-loss durability K3 `0`; native barriers and signed production evidence remain open |
| V2-D topological schedule validation | 🟩 bounded proof | A changed 15-instruction order is admitted only after exact permutation and SSA/guard dominance proof, then matches every current runtime/lifecycle row. Copied, forged and hostile schedules refuse without source-order fallback. General rewrites, effects, native and artifact proof remain open |
| V2-F direct Wasm compatibility adapter | 🟩 bounded executable evidence | Independent SLIDE commit `bb81c75` closes a direct GIR-to-binary route for the frozen V2-D checked-index profile: exact sections 1/3/5/7/10, zero imports, one internal memory page, one `(i32)->i64` export, all 15 admitted opcodes and a guard-dominated dynamically addressed array load. A separate parser verifies canonical structure and code identity before Node WebAssembly compilation. Execution is bound to the exact process-local artifact with a private `WeakMap`; copied, parsed, forged, proxied and cross-module artifacts refuse. V2-F is 13/13 focused; SLIDE is 295/295 across 17 suites; the frozen independent corpus remains 41/41 and Galerina's exact 28-file adapter corpus remains 496/496. Node/V8 is bootstrap compatibility only: no WAT, AST, Galerina callback, native certificate, production authority, component-removal permission or fallback is claimed |
| V2-G Verified Ahead-of-Demand Execution | 🟩 bounded measured evidence | SLIDE commits `dacc8af`, `bec6bd2` and `b5aab13` bind one exact prepared V2-D plan, verified schedule and direct import-free V2-F instance to a process-local capsule. Demand re-admits one signed-i32 value and has no clean, WAT, Galerina or alternate-backend fallback. Copied, forged, proxied, serialized and cross-module capsules refuse. Full SLIDE passes 304/304 across 19 suites; Galerina's exact adapter harness remains 496/496 and independently invokes SLIDE 304/304 |
| V2-G component benchmark | 🟩 bounded measured evidence | Clean commit `b5aab13`, Windows 10 x64, i9-9900K, Node v24.18.0, seed 1511506913, 128 operations, two warmups and nine counterbalanced samples. Median per operation: preparation 802,357.03 ns, clean V2-D demand 206,293.75 ns, verified demand 1,564.84 ns, assurance cost over warm V2-F 1,166.41 ns; measured break-even four demands. Evidence is capped at 1 MiB, stable-handle read, canonical UTF-8/JSON and independently recomputed. It is non-authorizing process-local evidence, not the deferred SLIDE/Wasm/Rust/Python comparison |
| Governed Galerina VADE benchmark adapter | 🟩 bounded admission | Galerina commit `6ef42f04` owns the exact receipt and a closed contract pinning SLIDE `b5aab13`, SHA-256, workload, platform/bootstrap labels, lane set and non-claims. A fixed-handle 1 MiB canonical reader refuses unstable, linked, ambiguous or alternate bytes. Galerina independently re-derives all nine lane summaries and economics. The CLI/audit reconstruct bounded results, and the full runner exposes only a separate non-comparative child outside `results/latest.json`. This grants no production, package-retirement or cross-runtime-comparison authority |
| Data-pipeline blocking saturation | 🟩 contract verified | `block` now requires an explicit positive safe-integer `blockTimeoutMs`; `fail` and `shed_oldest` refuse that dead field. The TypeScript union and runtime validator agree; focused package evidence is 22/22, the workspace is 98/98 with 8,755 tests, and exhaustive phase-close passes every blocking gate. This closes configuration admission only; scheduler enforcement and cancellation remain separate executable gates |
| Structured Await deterministic reducer | 🟩 bounded contract terminally verified | RD-0651 selects a bounded syntax-neutral reducer instead of treating an in-process abort signal as termination authority. Closed plan admission, immutable branded state, all/first-success/first-result policies, deadline precedence, `maxInFlight`, cancellation acknowledgement, winner identity and hostile state/event refusal pass strict typecheck/build and 44/44 package tests. The fixed point is 98/98 packages and 8,770 tests; strict is 84/84, exhaustive 85/85, security 31 files with zero findings/errors, graph 5/5, generator contracts 14/14 and tooling 245. Isolated hard termination, authenticated receipts, stream backpressure, frontend lowering and platform evidence remain separate open gates |
| Protected working branch | 🟩 | Protected branches are active; this session keeps its new commits local and does not push |
| Flat package root-lock and resolver | 🟩 reference control | One canonical non-authorizing lock binds all 98 direct peers, 45 exact internal edges, 138 external bootstrap edges, two development-version drifts and a complete dependency-first order. Intake is Git-tracked, bounded, stable, path-contained and duplicate-key strict. Resolution requires an opaque verified handle and one caller-declared peer; it never searches ambient package trees. Focused/live tests pass 7/7 and the governed generator suite passes 15/15. Physical removal of 95 `node_modules` trees and one nested identity remains blue |
| Flat registry artifact identity | 🟩 | 10/10 exact-byte/path/topology/symlink/resource-limit tests |
| Delegated package-manifest admission | 🟩 | Registry 35/35; app-kernel 149/149; disposable root→operational→manifest chain, future-review and repeated-argument denials |
| Live registry population | 🟨 | The hardened auth package is candidate-only. Its prior signed manifest no longer identifies the current package bytes and has been removed from the live surface; no live package is admitted. Registry 35/35 verifies exact candidate identity and fail-closed absence. |
| Production registry signing | 🟨 | The prior one-entry index is retained only inside its immutable historical generation. No current signed live index is published; a new offline Ed25519 + ML-DSA-65 ceremony must sign the hardened candidate and rebuilt index. |
| Default production registry consumption | 🟨 | The canonical loader remains implemented and fail closed, but there is no current live manifest or signed index to consume. Distribution, release and production authority remain denied until independent verification of a newly signed generation. |
| Epoch-aware state integrity | 🟩 | Snapshot v2 MAC-binds epoch/key identity; authenticated ring + custody commitment selects active/retired verification keys and refuses unknown/revoked/substituted authority. Sentinel State 20/20; Tower 483/483 |
| Automatic rotation safety/control core | 🟩 | Trigger proposes only; readiness, Triple-Lock, M-of-N, switch, canary, fallback, drain and private-retire phases advance one at a time. Every production phase requires a freshly authenticated checkpoint; a production-admitted complete candidate generation is required; accepted delegation/index/generation identity advances only after canary. Disposable-key evidence passes; Tower 492/492 and app-kernel 165/165 |
| Immutable registry generation | 🟩 | Domain-separated SHA-256 ID, canonical bounded bytes/times, package-relative artifact paths, null install scripts, exclusive same-directory staging/publication, flush/re-open/hash/signature/correspondence verification, distinct verified-vs-host-evidence runtime brands, authenticated checkpoint schema and production loading by exact ID are implemented. Current signed artifacts reproduce generation `f3b432d31f10217006f88c0c39779ba5ae061e0728301b5021979af1cd63dbca`; Tower 492/492 and app-kernel 165/165 |
| Deterministic activation fault model | 🟩 | Seed-ordered fifteen-boundary simulator, canonical replay receipt, control plus planted-fault matrix, budget/unreachable/ambiguous-input refusal and checker-clean `.fungi` terminal fold are implemented. App-kernel 180/180. Simulation is deliberately non-authorizing and cannot replace platform crash evidence |
| Production custody and artifact activation | 🟨 external activation | The least-authority custody contract, hybrid-root production profile, pre-transition rotation binding, native Windows/Linux/macOS candidates and controlled recovery protocol are implemented. The app-kernel linked seam is now green: it hashes the exact running executable against the private signed profile, invokes only the non-configurable in-process binding, consumes the native receipt brand once, verifies source/platform/generation/length and reopens exact bytes. Focused generation evidence is 10/10 and app-kernel is 206/206. The earlier raw linked-host evidence remains 2/2 but its executable is absent for a fresh combined rerun. External platform/sacrificial-host rows and an offline-signed exact-host profile remain absent. The source digest list stays empty; no executable currently grants release authority |
| Native executable identity | 🟨 | Primary documentation confirms standard addon loaders are path-based, so RD-0601 selects a statically linked beta bridge and RD-0656 selects a Galerina-owned Verified Execution Object as its final successor. The recipe pins Node 24.18.0, all relevant pristine preimages, Galerina sources/patches, Cargo lock, Rust 1.96.1, NASM 3.02 and build switches. Visual Studio 18.8, Clang 22.1.3 and NASM 3.02 pass preflight. A preimage-bound Clang compatibility patch and exact Windows system-library set produce a release `node.exe`; stock Node lacks its accessor, the custom executable ignores a hostile `.node` decoy, publishes exact bytes and retains a one-use unforgeable receipt. Candidate SHA-256 `5ef40608…60c1` is build evidence only. No signed executable or production authority is inferred |
| Linux adapter preparation | 🟨 | Repository implementation is complete: 10/10 pure facts, a retained-directory GNU Linux x86-64/AArch64 adapter, nine stable injected-refusal classes, hostile namespace-change checks, exact no-replace publication and seven process-termination boundaries. Other ABIs fail closed. Native default/all-feature/release and app-kernel 204/204 are green on Windows. The `134da79...` Ubuntu attempt failed closed before host observation because its sibling SLIDE checkout was absent; it supplies no Linux execution evidence. The 2026-09-12 WSL2 round-two rerun at Galerina `cdfebd5b77bb...` and SLIDE `639329f7bb27...` passes the static candidate, functional 6/6, SLIDE contract/catalog, full SLIDE 1060/1060 and platform observer lanes. The WSL native live suites correctly refuse at `LINUX_HOST_FACTS_INCOMPLETE` / `LINUX_PUBLICATION_HOST_NOT_CANDIDATE` because the host is VMBUS-backed WSL2; this is `VIRTUAL_NON_AUTHORIZING` portability evidence, not Ubuntu Desktop admission. A fresh two-bundle transfer set is ready at `docs/platform-handover/ubuntu-desktop/transfer/wsl-round2-2026-09-12-cdfebd5b77bb/`; direct Ubuntu Desktop evidence, controlled reboot and power loss remain separate sacrificial-host rows |
| Beta-v1 platform admission | 🟨 | The v2 functional receipt, exact seven-OS policy, immutable digest-pinned evidence reader and final release verifier are implemented. A real Windows 10 build 19045 run at clean executable fixed point `f1e0871d...` passes 6/6 and remains K3 `0`, non-authorizing; receipt SHA-256 is `3B4EE284...3551`, and this later documentation commit makes it a checkpoint rather than final admission evidence. Windows 11, current Ubuntu, Debian, Fedora, Mint and macOS receipts plus an authenticated production durability receipt and repository fixed-point composition are absent, so the verifier correctly returns `INCOMPLETE_EXTERNAL_EVIDENCE` rather than green |
| RD-0601 through RD-0608 foundation research | 🟩 | Eight primary-source records, checked maths, ten-dimension zero-trust scores and a seven-column decision table are committed in the Knowledge Base. Detached GIR, linked execution, secure index, durable generations, digest agility and offline driver admission are adopt-with-controls directions. VPEG and Neural Shape Engine began as experiment-only; the executable lab evidence below retains VPEG and keeps NSE quarantined |
| RD-0623 B1/B0 and Tri-1 deep audit | 🟩 | Independent raw-sample arithmetic reproduces both n=99 paired comparisons and the five-trit maths. Source inspection shows B0 pays for one candidate semantic build before the same two common verifier builds; B1 replaces only that candidate build with exact reuse. Fixed lane order remains a possible confound. The comparison proves bounded reuse pressure, not VPEG advantage over BA and not a packed Tri-1 speed result |
| RD-0624 neuromorphic patent proximity | 🟩 | Preliminary claim-element engineering screen finds low current proximity between input-dependent fixed-topology proposal-only N2/deterministic VPEG and the asserted dynamic spiking neuron/synapse array claims. Learned neural-subgraph extraction/implantation, dynamic neural topology, spiking delays/refractory state and actuator loops are stop-and-review triggers. This is not legal clearance; formal FTO remains a public-production gate |
| RD-0625 through RD-0631 baseline matrix | 🟩 | Every final lane now has a separate numbered record with ordinary maths, Tri-1/K3 applicability, zero-trust review, use decision and paper gate. B0 and BA remain controls; owner selected B1 VPEG for continued R&D; B2/N1/N2/N3 stay retained laboratories rather than current fast paths. Packed Tri-1 density is recorded only for N1/N2/N3 and is not presented as speed, energy or cache-residency evidence |
| NSE-Micro E11 profile | 🟩 completed negative experiment | The complete 14-lane Node reference is recorded from clean source `d0f3a5e`: 42 cold/warm/polluted rows, 99 paired samples and 41,580 exact checks. Warm B0 is 155,830 ns/op, tree 621,590 and int8 759,810; exact paired analysis finds tree slower than B0 and int8 slower than tree, while predecoded Tri-1 versus int8 is indeterminate. N3/B0 records 1,485 stops, 1,485 completions and D1 skipped 0. Base evidence is `sha256:a4a0…52fd`; nine-comparison evidence is `sha256:44da…1bd`; both are self-hash-only K3 `0`. Green means the bounded experiment is finished, not that the speed or residency hypothesis passed. A successor must tile the complete admitted path and measure effective cache, counters, migration and thermals before any production or L1/L2-resident claim |
| B1/B2/N3 paper-review handovers | 🟩 | Six prompts exist: a repository-aware local-Claude and self-contained online-AI version for each lane. They require independent maths, separate Tri-1/K3 analysis, zero-trust score, primary-source research, null controls, alternatives and an honest paper-tier verdict |
| SEC-06 evidence-verdict correction | 🟨 | Self-hash-only benchmark evidence now returns K3 `0` (`INDETERMINATE`) rather than `+1`; internal generation/rendering uses a complete separate internal-consistency record. Digest-consistent forged commit/platform labels cannot obtain an authority-positive verdict. Full SLIDE is 228/228; the local review is recorded, while the app-backed standard scan still awaits its bounded Start-scan setup action |
| SLIDE evidence and atlas owner authorities | 🟨 | SLIDE now contains a non-authorizing offline evidence seam: exact canonical preimage construction, owner-supplied Ed25519 + ML-DSA-65 detached signing, admitted public-key verification, mutation refusal and `DEFINED_NOT_ACTIVATED`/K3-zero results. It also contains an opaque atlas owner handle that removes caller minimum-anchor input, binds monotonic advancement to an embedding-owned provider and serializes local writers with a fail-closed sidecar lock. The separate SLIDE authority remains distinct from the Galerina governance key. Owner ceremony/lifecycle receipts, a durable production anchor provider, hosted evidence and named Windows/Linux/macOS restart/rollback/crash/power-loss receipts are still absent, so neither evidence authentication nor production atlas authority is activated |
| Implicit corpus failures | 🟩 | Zero implicit failures; intentional negatives have explicit ownership |
| `.fungi` source-quality gate | 🟩 | Zero findings at the last full checkpoint |
| Retirement verifier implementation | 🟩 | Complete and hardened: fresh self-test **12/12 top-level adversarial tests** passes. The earlier 16/16 focused checkpoint remains historical evidence. Schema v3 separates non-authorizing candidates from hybrid-signed production lanes, requires bounded canonical UTF-8 JSON and refuses text claimed as production execution; the verifier also refuses tracked TypeScript, unexecuted or stale-ledger Fungi, unowned host boundaries, nested package identities, package-local dependency trees and substituted evidence |
| Terminal retirement admission | 🟥 | Correctly refused by the completed verifier. The bounded Galerina→SLIDE reference switch is green; clear remaining dependencies in order: production `.fungi` admission → package conversion → host-boundary ownership → flat dependency tooling → final admission. Current exact debt is 516 tracked package `.ts` paths (501 under `src`, including the declared host-floor seam), 111 production `.fungi` sources requiring admission, 42 unowned production host boundaries, 95 `node_modules` trees and one nested native package. Schema v3 contains two non-authorizing candidates and zero production entries; no percentage, exemption, R4 shadow-bake fact or fallback can make this green |
| Fungi staging/compiler repair chapter | 🟩 maintained standard / 🟥 Round 5 rejected | Dossier audit 10/10; four earlier staged files strict-clean; `for x in xs` lexical resolver scope proved; compiler 5,755/5,755; direct no-shell test boundary 47/47. Round 5 returned 66 accounted paths and three strict-clean files, but independent review found a defective superseded secret gate, two partial candidates, five misclassified tractable rows and no required per-file dossiers/parity vectors. Fresh capability evidence passes 77/77 for Galerina collections/HOFs and proves several worker blocker labels stale; SLIDE now carries checked Int addition through a package-bound `.slide`, but collections and effects remain unadmitted. Nothing from Round 5 is admitted |
| Read-only production check | 🟩 | `check FILE --strict-governance` enforces production effect, tier and value-state rules without emitting build/signing artefacts |
| Effect authority | 🟩 | Structured registry covers clocks, model operations, governed services/payments, helper propagation, PII/PHI reads and audit evidence |
| Hardware fallback | 🟩 | Non-CPU targets without explicit fallback fail with `FUNGI-TARGET-001` |
| Sensitive-data lessons | 🟩 | PII, PHI, audit-evidence and protected-response examples now emit their exact fail-closed diagnostics |
| Focused compiler tests | 🟩 | Effect checker 70/70; governance verifier 121/121 at this tranche. Static `Native*` enum members remain pure while actual `Native*` invocations still require `native.call` |
| Curriculum drift | 🟩 | 233/233 admitted examples honor their contract; zero known drift and zero new regression; detector self-test 16/16 |
| Full compiler package | 🟩 | Fresh typecheck/build and 5,752/5,752 tests after the native-member regression fix |
| Compiler specification authority | 🟩 | 7/7 canonical stages authoritative; 49/49 auxiliary `.fungi` files clean but non-authorizing; all seven hashes and 60/60 mutation anchors green |
| Governed decision authority | 🟩 | 29/29 authoritative; zero shadow and zero differential candidates remain; TypeScript stays the running differential shadow for the later retirement gate |
| Governed authority hash integrity | 🟩 | 29/29 ledger entries re-derived, signed, #105-admitted and limited to the closed stdlib import ABI; phase-close blocks drift |
| Governed mutation non-vacuity | 🟩 | Full catalog 60/60 killed, zero survivors, zero dirty targets |
| Hostile Myco index boundary | 🟩 | Closed bounded records, symmetric writer/reader term-edge ceiling, ENOENT-only absence, typed rejected state, root containment, pre-parse byte ceiling, canonical order and traversal/symlink/duplicate/budget negatives; upstream 78/78 and Galerina mirror 80/80 plus typecheck/build. The 40.61 MiB parent cache is explicitly refused and left on disk; bounded sharding remains future work |
| TLS/custom channel composition | 🟩 | Certificate admission is mandatory; custom policy is an additional K3 factor and cannot rescue certificate failure; API server 22/22 |
| Remote installer supply-chain gate | 🟩 | Zero download-to-shell findings; planted defect/control self-test; phase-close wired; audit/lint meta-gate 81/81 |
| SLIDE V2 contract provenance | 🟩 | 15 exact live contract/handoff files moved into repository-owned SLIDE with a closed digest-suite manifest; integrity 5/5 and full SLIDE 35/35 |
| Benchmark publication integrity | 🟩 | The audit self-test is 15/15; comparator-only output without its admitted Galerina subject is HIGH; active/latest duplicates, omissions, surplus entries, non-publication leakage and unregistered source directories refuse. GPU probes use direct argv without a shell. The focused framework subject reaches 10/10 handlers with an explicit admitted K3 identity verdict |
| Full Galerina publication benchmark | 🟩 controls / 🟨 production SLIDE / 🟩 bounded reference | Date-stamped run `2026-08-12T19:17:34.605Z` binds Galerina `22541364b87045b315ae82455ec219d5851536d9`, SLIDE `6de4d91ba20a7e86c53c8898fcdae2ef4b6cee28`, and raw results `sha256:edb5345ca31ac5e749226b6027d93d41ff5af153d7af3acf22c83e07894d2ae1`. The full non-quick runner exited 0: 30 benchmark groups ran, 18 comparable workloads align, six checksum controls pass, 72/72 focused tests pass and the truth audit is clean. Production SLIDE coverage is explicitly `0/18`; one separately labelled SLIDE reference group is measured. A direct current-profile probe refused all 14 comparable workloads that already have `benchmark.fungi` with `SLIDE-CHECKED-PURE-SCALAR-001`; four more comparable groups still need governed Fungi subjects. Node 24.18.0, Python 3.14.6, Rust 1.96.1 and Go 1.26.5 are exact recorded controls; Go exists on only the verified-native-operation workload and no C++ compiler was available. The production chart and HTML table correctly return `DEFERRED_NO_SLIDE_LANE`: neither Wasm nor `slideReference` is promoted, so no production winner or place is invented. A separate non-authorizing exact one-million-element reference comparison uses Galerina/SLIDE as zero: Rust AVX2 wins at `+115.3%`; Rust is `+52.5%`, Node `+29.5%`, Galerina/SLIDE reference `0`, Go `−36.3%`, and Python `−99.4%`; Galerina/SLIDE reference places fourth of six. Frozen Galerina/Wasm remains `2026-08-02_galerina-wasm-before-slide`, `sha256:abc564389dd98e8da68a57afedcc57c6b4733e5b20d34ba3423e73f0acb77567`. The history diff's matrix-multiply/Python `+386,406%` outlier is non-causal pending a repeated matched-environment run |
| Bounded independent SLIDE prepared executor | 🟩 | Exact V2-D bytes are fully admitted once into a deeply immutable process-local plan; every call recreates SSA/memory/guard/variant/accounting state. 791/791 byte mutations plus copied, proxied, forged and cross-module plans refuse. Independent SLIDE was 47/47 before measurement |
| Bounded Shape Fabric benchmark | 🟩 | Clean SLIDE `573670b` and Galerina `745ff5be`; Windows 10.0.19045 x64, i9-9900K, Node v24.18.0; 2 warmups, 9 samples, 2,048 ops/sample; every checksum exact. Median clean 8,090.17 ops/s, prepared 170,103.91 ops/s, 21.03x. This is fixed V2-D reference evidence, not the terminal cross-runtime result |
| Shape Lab E00 hostile corpus | 🟩 | SLIDE `80d79cd`: bounded raw-byte S0 intake, exact S1-S8 validation and literal F01-F20 coverage are complete. Hostile graph, policy, target, parameter, proposal, atlas and result mutations fail closed or reach their specifically admitted non-authorizing state. Focused evidence is 47/47; the complete independent SLIDE suite is 102/102. Nine schemas parse offline. This closes only the bounded E00 lab contract, not the general backend |
| Shape Lab E01 durable atlas | 🟩 | SLIDE `5ad5e98`; measured implementation `8c869e0af5121bb21de6cbf95ebb8ffcf763b1dd`. The bounded pre-created single-link log has exact length/digest frames, AES-256-GCM payloads, mandatory Ed25519 + ML-DSA-65 generation/commit signatures, append+flush publication, full contiguous-chain recovery, caller-owned minimum anchors, historical key/byte immutability and current graph/target/policy/proof/epoch replay. Every pre-commit byte prefix serves no successor. Focused 22/22, complete SLIDE 116/116 and ten schemas parse. Across 525 exact-byte checks, medians were B0 193,028 ns/op, process-local B1 92,376 ns/op and durable restart 1,526,072 ns/op. E01 was 7.91x the tiny rebuild cost, so this is verified R&D recovery evidence, not a speedup or production storage claim |
| Shape Lab E02 structural retrieval | 🟩 | SLIDE source `2df87f1feed26bb5b4568eac4dd4a7f827d1024b`. Topology bucketing, semantic colour refinement and a non-recursive exact labelled-graph bijection preserve operation, type, effect, capability, failure, attribute, role and edge semantics. The index is capped and immutable; exhaustion is typed `INDETERMINATE`; B2 recompiles the current graph and never serves prior artifact bytes. Complete SLIDE 136/136 and eleven schemas parse. Across 5,600 exact artifact checks, B2 produced 700 MATCH, 350 MISS and 350 INDETERMINATE outcomes. Median B2 was 1,039,045 ns/op versus B0 164,718 ns/op: 6.308x cost, so E02 is retained as verified negative-performance evidence and a deterministic control, not a speedup or production admission claim |
| Shape Lab E03 typed-boundary experiment | 🟩 | Complete bounded experiment at clean source `5e7895b...`: deterministic fixed/dynamic/indeterminate analysis, immutable value-free plans, ephemeral i32/Boolean/K3 bindings and same-implementation current-B0 byte recomputation. Seven samples × 100 operations produce 4,200 exact checks. B3 is 6.666x B0 and the renamed family is 92.344x B0, so the speed hypothesis fails and no finite break-even exists. Evidence is `sha256:4ed453f0c23e1f6e24fc1f615b7043c4e6b965f5b2696812393b10472c1ecaed`. Green means the experiment is closed; it grants no production authority |
| Shape Lab E04 packed and learned controls | 🟩 | Complete bounded experiment at clean source `a77d761...`. Code-pinned publication dimensions require 99 samples × 100 operations and produced 29,700 exact score plus 59,400 exact artifact checks. Medians are B0 146,040 ns/op, int8 6,305, prepacked Tri-1 25,700, cold Tri-1 204,097, N0 rule 351,860, N1 int8 367,217, N1 Tri-1 386,457, prototype 357,813, energy 365,124 and cascade 408,792. Density passes; every complete proposal loses. Evidence is `sha256:7b3113b5d76ab5619a38836ddbb93848b10bc3cc05767abdfb5941e20dfb5ef0`. Green means the experiment is closed, not adopted |
| Shape Lab E05 final matched experiment | 🟩 | Complete bounded experiment at clean source `51dd881...`. Code-pinned dimensions require 99 paired samples × 50 operations and produced 34,650 exact artifact plus 29,700 component checks. Medians are B0 479,692 ns/op, BA 454,554, B1 451,774, B2 1,876,484, N1 906,862, N2 743,706 and N3 1,847,004. B1 versus BA is indeterminate (HL −1,766.5; 95% interval −5,610 to 1,392; p=0.314879891037622408); B1 versus B0 is only a candidate under the documented extra-build/fixed-order limitation. Evidence is `sha256:70580b60cf39ed91abb4c172ef0d7af4f22b589e021f171563add81da61e7e72`; comparison `sha256:6ddb6a1226f9447188743619832bbdef516003225aa5b12ec3c3aa61973a3601`. Green means the experiment and report are closed; no VPEG-specific or production speed claim follows |
| Shape Lab adversarial-review remediation | 🟩 local control | Claude-08, SEC-05 and SEC-06 were adjudicated into bounded diagnostics/XML, strict typed-array admission, exact prototype/data-descriptor checks, current semantic re-derivation, universal cycle enforcement, honest receipts, hybrid-evidence schema, atlas identity/key mutation coverage, exact paired statistics and the authority-verdict correction. The tracked ledger closes 38 findings; current SLIDE verification is 385/385 tests and 17/17 V2 contract files; `security:closure` returns verdict `+1`. Authenticated detached evidence remains K3 `0` and belongs to the separate blue evidence-and-anchor activation gate; local remediation does not grant production authority |
| External flat `.fungi` candidate lane | 🟨 | Four direct-peer candidates pass the per-file strict frontend. The staging audit now requires complete dossiers and has 10/10 controls. GPU/native/Wasm status, vectors and plans exist; their report builders now preserve diagnostics and fail closed on impossible array misses or unknown enum states. All still lack executable parity and governed admission. Substrate Math is reference-only. Nothing has been copied or admitted |
| RD-0634 through RD-0638 AI-research5 adjudication | 🟩 | Current B1 is mechanism-equivalent to BA and remains an exact-atlas/null control; typed-hole VPEG needs a BA-miss/VPEG-hit fixture. Current N3 is additive assurance work and not a fast path. Patent separation remains technical rather than legal clearance; independent translation validation is the next D1 direction. E11 retains all proposed controls and uses corrected E04 timings |
| RD-0639 through RD-0641 learned-compiler/TVM prior art | 🟩 | Primary LLVM/Apache TVM sources confirm learned heuristics, ranking-plus-measurement and fixed-width store features are established. Adopt only as bounded Shape Lab comparators: frozen proposal identity, secret-reduced features, explicit budgets, deterministic D1 re-admission and total-path cost. No external tuner, prediction or hardware timing receives semantic authority |
| RD-0642 measured E11 adjudication | 🟩 | Re-derived representation/working-set maths, hostile-boundary evidence and 99-pair family-wise-controlled statistics are recorded. Weighted zero-trust architecture score is 8.65/10, but measured benefit is 2/10; decision remains experiment-only and is worth a bounded defensive/negative paper. Cross-platform/native evidence is required for broader claims |
| RD-0652 transcript verification | 🟩 | Transcripts 00114-00120 are archived and independently reconciled. Cache blocking/tiling is retained as the next bounded experiment; claimed generic cache latency, unsupported deterministic-AI metrics and specification-to-code proof substitution are refused. The current PutnamBench Lean denominator is 672, but 668/672 is 99.405%, not 98%; Mythos existence is first-party verified while capability remains separately gated. Research-corpus provenance hardening is designed but not yet implemented |
| RD-0653 native R&D and Windows tools | 🟩 | AI-11 through AI-17 are archived with exact identities; derived reports are not counted independently and one zero-byte matrix is explicitly refused. MSVC, Windows SDK/WPT/WinDbg/Application Verifier, Ninja and Sysinternals are available; hyperfine 1.20.0 is locally built. The cache first pass remains K3 `0` without harness/raw evidence. B1's 10.74% median residual remains statistically indeterminate against BA, and the cited Tri-1 normalized memory-times-time result is corrected to 1.004635339 for one JavaScript lane |
| RD-0654 native source/raw adjudication and DCTP design | 🟩 | Local KB commit `4073a35` archives the bundle as AI-18 and records the adjudication; its 29/29 original manifest records pass, and supplied executables were neither executed nor committed. Cache L1/L2 knees are one-session screening evidence while L3 remains unresolved. The graph result is renamed contiguous topological CSR because no tile scheduler ran and map/footprint confounders remain. Local SLIDE commit `7d68547` specifies the approved experiment; RD-0655 supersedes its implementation gate |
| RD-0655 DCTP implementation and first benchmark | 🟩 correctness / 🟨 performance | SLIDE commits through `ab98c5b` implement canonical exact tile plans, two-buffer scheduling/cleanup, secret-independent traces, no silent fallback, independent D1 and twelve measured lanes. Clean implementation `e0b824e` produced 1,188 exact outputs and 108 exact refusals. DCTP no-prefetch was 302,025 amortized ns/op versus BA 38,458, so the point direction is not better and the performance gate remains indeterminate. Node does not implement native concurrent overlap; physical cache, counter, energy, thermal, frequency and migration facts remain unavailable. No Galerina integration or removal authority follows |
| RD-0656 `.fungi` Verified Execution Object | 🟩 architecture / 🟩 bounded floor / 🟥 general backend | Primary-source review covers CAS/action identity, OCI descriptors, frozen lockfiles, capability runtimes, Wasmtime's trusted-precompile warning, seL4/capDL, TUF, SLSA, fs-verity, W^X and OWASP injection controls. RD-0662 implements the first linked closed profile: runtime-private owned bytes, exact target, no raw code/path/import/relocation intake, affine lease, OS entropy and RW-to-RX execution with a non-authorizing receipt. Eight mandatory K3 gates still admit only the all-`+1` vector (`1/3^8 = 1/6,561`). General GIR/object lowering, independent object validation, component resources and independent live platforms remain unbuilt, so no release authority follows |
| Knowledge Base close | 🟩 | Local KB commits through `65dd551` include RD-0655 and the prior redacted, hash-bound AI-18 research archive; its tree has no unmerged or interrupted operation and is clean. No push occurred |
| Live status authority | 🟩 | `governance/status-ledger.json` replaces the June free-text `version.json.openTasks` snapshot for live navigation. The schema admits at most eight unique bounded gates and only existing canonical repository `docs/*.md` evidence. Fixed-buffer double reads plus descriptor pre/mid/post checks enforce 16,384 bytes before allocation/decode/parse; missing, malformed, traversal-bearing, literal-duplicate or escaped-duplicate authority is refused without historical fallback. It is informational and cannot authorize release or production activation. Status-focused tests are 7/7, the containing dev-tools fixture is 45/45, and the post-change phase-close passes every blocking child including security 31-file/zero-finding, graph 5/5, generators 14/14 and the complete tooling child |

## Active Galerina work

The 87-row curriculum baseline has been burned down to zero. The final tranche
closed type/governance qualifier drift, root event-gate omissions, protected
egress without explicit authority, unsafe named-model inputs, and raw-secret
model exposure. The `464` package-policy lesson was moved to the ratcheted
`Proposed-*` set because no package-policy grammar or signed root authority
input exists; it is not represented as an implemented lesson.

The compiler-authority chapter is complete. All seven canonical `.fungi`
stages are authoritative specifications while their TypeScript implementations
remain running differential shadows; no `.ts` retirement has started.

The remaining sequence is:

1. Keep the now-green graph/generator/test/strict/exhaustive fixed point
   reproducible while the final registry artifact changes. Current fresh
   direct evidence is exhaustive 87/87, graph 5/5 and package 98/98 with
   8,949/8,949 unit tests.
2. **Completed:** root-signed serial-1 delegation, operational hybrid auth
   signature, independent manifest verification, live admission, and exact
   one-entry public-only index build.
3. **Completed:** owner hybrid signature, independent public verification,
   exact payload reconciliation and 7/7 returned-artifact mutation refusals.
4. **Completed control core:** epoch-aware state, root-admitted candidate,
   concrete hybrid transition/index proof, trigger-only scheduling,
   readiness/Triple-Lock/canary/drain/fallback/private-retire orchestration,
   authenticated restart after every phase, and exact accepted-artifact
   anti-rollback state. The offline root remains manual.
5. **Completed generic core:** re-sign every admitted package manifest under
   the candidate, build and verify its candidate index, derive the
   domain-separated generation identity, publish/re-open an immutable
   generation behind a required durability barrier, bind authenticated
   accepted state to its exact identity, and load production only by that ID.
   Persistence now requires a module-branded adapter object; the public
   host-evidence factory cannot mint the separate production brand, and a
   copied digest plus structurally similar callback is refused.
   **Completed non-authorizing proof:** the RD-0601 statically linked profile
   binds the exact adapter source, authoritative `.fungi` contract, ABI and
   release build without an external `.node` loader. Its executable is
    independently re-hashed and a hostile loader decoy cannot alter the result.
    **Completed repository composition candidate:** the exact authenticated
    Contract 85 object/profile and private durability profile join under one
    closed policy; **11/11** fresh physical handle pairs cover preflight,
    admission and the real consumer. The immutable K3 `0` result exposes no
    executable authority and retains both false authority fields.
    **Still required:** signed-host and admitted platform durability adapters
   and Windows 10/11, Debian/Ubuntu, Fedora/Mint and macOS crash/reboot/
   power-loss evidence through least-authority custody before any real
   owner-key rotation is authorized.
   After beta, rebuild the reusable lifecycle mechanism in independent SLIDE
   `.fungi`; Tower Citizen remains the Galerina policy adapter and trust
   domains/keys remain separate.
6. **Bounded non-production execution now includes V2-G VADE:** independent SLIDE
   has an immutable prepared V2-D executor, logical `finally` cleanup, a real
   changed-order dependency proof and a direct import-free Wasm binary
   compatibility adapter. The adapter independently verifies its closed module
   shape before compiling only internally owned bytes, brands the exact
   process-local instance and fails closed without WAT, AST, Galerina callback
   or alternate-backend fallback. V2-G now performs those fixed steps before
   demand, re-admits the exact capsule and one signed-i32 value, and measures
   all nine preparation/demand/refusal lanes. Exact evidence is complete SLIDE
   304/304, Galerina adapter 496/496 and the independent 42-file SLIDE lane
   304/304. Node/V8 is still bootstrap compatibility; native/final-artifact
   authority remains open. The same research lane also includes the exact clean/prepared
   benchmark, completed E00 F01-F20/S0-S8 evidence and a completed bounded E01
   durable-atlas experiment. E01's encrypted
   hybrid-signed append log, crash-prefix matrix, minimum-anchor recovery and
   restart re-admission are green only inside Shape Lab. Multi-process writer
   exclusion, portable filesystem adapters, production key/anchor custody,
   rotation/revocation, storage exhaustion and physical-media evidence remain
   unimplemented. Galerina production native activation remains red; no
   loader, rotation or package authority was bypassed.
7. **Completed integration chapter:** the governed Galerina VADE benchmark
   adapter pins the exact SLIDE commit, workload, schema and receipt digest,
   independently recomputes the measured receipt, and exposes it only as a
   non-comparative devtools child. The independent V2-G benchmark remains a
   pre-native baseline and does not authorize production execution, component
   removal or the terminal cross-runtime comparison.
8. Switch packages in dependency order from TypeScript execution to verified
   `.fungi`/SLIDE execution. The current retirement-graph ratchets are **501**
   implementation `.ts` files and **516** tracked package `.ts` paths: 29
   twinned, 116 compiler bootstrap, 17 bounded bootstrap-floor and 339 governed
   migration-program paths, plus 111 unexecuted `.fungi` sources, 42 unowned
   host boundaries, one nested native package and 95 package-local
   `node_modules` trees. The terminal gates require every debt to reach zero
   without hiding, renaming or exempting a member.
   External AIs may prepare flat, quarantined candidates in parallel, one
   direct peer package each. They may not create npm-style nested plugin
   trees, edit Galerina, or claim replacement completion.
9. The 2026-08-12 full governed controls, dated chart and dated HTML table are
   published with an explicit `DEFERRED_NO_SLIDE_LANE` result. Repeat the
   comparison after the independent SLIDE backend executes equivalent
   workloads; only that future production `slide` lane may become the zero
   baseline and receive a winner/place.

The compact `node scripts/status.mjs` view is now generated from the bounded
`governance/status-ledger.json` navigation authority. Its four live gates are
platform durability, executable SLIDE, parity-proven flat `.fungi` package
retirement, and the cross-platform matrix. The CLI exits non-zero when that
ledger is missing, malformed, larger than 16,384 bytes, contains literal or
escaped duplicate field names, changes across its bounded double read, or
points outside existing repository docs; it never revives the
historical June `version.json.openTasks` prose.

The phase-close display no longer treats an arbitrary child sentence containing
`total` as a test count. Only `tests:core` may consume the aggregate `TOTAL`
row; ordinary Node test children use their terminal `pass`/`fail` summary. A
fixture with `total debt: 999` and `pass 3` now reports `3 tests pass`, and the
runner regression suite is 7/7.

The terminal audit pass has executed every discovered audit/lint tool. Enforced
gates are clean, 60/60 security mutants and 3/3 WAT arithmetic mutants are
killed, the root aggregate is 98/98 packages with 8,735 tests, and the unified
test harness is green across all five lanes. Report-only inventories remain
roadmap evidence rather than being relabelled as green gates: 132 unlowered WAT
nodes, 42 stale negative examples, 0 signing refusal codes without a direct
test mention, and 34 cross-package relative imports. The signing inventory is
now closed at 51/51 directly mentioned refusals with specific negative/control
witnesses.

The fresh unified lane totals are unit 8,735, end-to-end 4/4, conformance
10/10, fidelity 9/9, and Galerina SLIDE-adapter corpus 496/496. The audit
meta-gate covers all 81/81 discovered audit/lint gates with non-vacuous
refusal/control evidence. The tooling contract reports 98 packages and 154
governed tools with zero violations; the generated developer-tool index
separately records 136 developer tools, including 80 audit-class tools.

The governed-memory review now defines eight independent pillars: spatial,
temporal, initialization/type, concurrency, authority, confidential custody,
deterministic resource, and provenance/index safety. The beta memory reader is
read-only and non-authorizing; it refuses injection controls, malformed or
unbounded corpora, graph-health faults, and one identity appearing in both hot
and archive indexes. A plaintext persistent sidecar is not part of the build.
The Wasmtime code formerly under `subprojects/dss-host` is now a single flat,
development-only differential oracle package and cannot acquire runtime,
production, or memory authority.

The terminal verification checkpoint is now green: strict phase-close passes
84/84, exhaustive passes 85/85, graph-all passes 5/5, all fourteen generator
contracts pass, and the exhaustive package lane passes 98/98. A separate
canonical-count run rebuilt the same declared package chains and recorded
8,755 tests with zero failures. The strict cadence first caught stale
code-index line-address evidence; after explicit dependency-ordered
regeneration retained the exact 753-code set, its check mode and the complete
cadence passed. Focused automatic key-rotation evidence is 62/62. These
results authorize their evidence surfaces, not the offline
signing ceremony or beta-v1 release.

The later `8a2bdcf6` fixed point was freshly rechecked after the static-profile
and Linux pure-correlation work. Every blocking phase-close child passed,
including graph-all 5/5, fourteen generator contracts, workspace pointers for
all 98 packages, the complete `.fungi` corpus/example lanes, WAT/Wasm checks,
canonical proofs, a neutral governance diff and the security audit over 31
files with zero findings or errors. This supersedes the earlier fixed-point
commit for that local evidence. The current uncommitted round-two chapter adds
Linux candidate source and Windows-hosted pure/refusal evidence only; its
Linux-only compile/run, crash/reboot/power-loss and production-admission claims
remain absent.

## Registry admission checkpoint

The registry mechanism no longer trusts a path supplied by a manifest or a
non-empty signature string. A live entry must resolve one direct
`packages-ts/` child, declare a sorted bounded file set, re-derive its
exact length-framed digest, and verify both hybrid manifest signatures through
an active root-signed operational delegation.

The former auth and healthcare live stubs are gone. Healthcare has no canonical
package and therefore no registry claim. Auth retains a technically reviewed,
owner-approved unsigned candidate as provenance. Security hardening changed
the auth package bytes, so the earlier hybrid-signed manifest and one-entry
index no longer identify the current candidate and have been removed from the
live surface. Their immutable generation remains historical evidence only.

Package admission and production registry signing are therefore denied at the
current checkpoint. The root delegation and signing machinery remain verified,
but a new offline hybrid-signing ceremony and independent exact-byte review are
required before auth can return to the live registry.
Two verified offline custody copies in separate physical locations were
owner-confirmed on 2026-07-30. The first public-only export refused before key
decoding because the wrong file shape was selected. The complete hybrid
environment was then selected and passed the metadata-only structural gate as
canonical UTF-8 with five unique fields and the expected key ID. Independent
public export produced Ed25519 SHA-256
`D27C56FC2E5C7E6BEA5FE7A24BDC318887F1E8FD69FE458DBD4E1FA6B59167D4` and
ML-DSA-65 SHA-256
`1C97131FB9D8DA2A6081CEEC6D5712251573B4DA22EB0509E7915A2035C427D2`;
both match the repository candidates byte-for-byte. The extra online private
working copy has been removed; both custody copies remain offline. The live
repository now admits both public verifier files as non-authorizing material.
The authority CLI validates their exact identities and closed roles, and
signs and independently verifies reviewed package manifests without exposing
private values. Cold root `21415420b447e219` signed the serial-1 delegation
for operational key `f31…`; both hybrid signature halves, serial
floor, active window, exact roles, revocation state and operational public-key
pins independently verify. The operational auth manifest independently
verified at `2026-07-30T16:30:19.180Z` and has SHA-256
`0A1621374BE4CC7E28BF81FEECC19CFC29E2DD5A680417FA7F7E9E145CD60C1C`.
The public-only one-entry index built at `2026-07-30T16:33:10.307Z` has
SHA-256
`15D531566E9FB71F152E34BD9C4C62D4D6FAE15DB0309CBCFA0834BE2E020383`.
The returned signed index is byte-identical at
`packages-ts/galerina-registry/registry-index-v2.json`. Its SHA-256 is
`DCF80AA0717DEBF8BEB837584FDC053E24891C0D1224FB4735900E68FC1AAF06`;
both signature components verify, its signed payload exactly matches the
public-only rebuild, and 7/7 tampered copies refuse. The live walkthrough now
records completion and authorizes no further signing action.

## Binding package topology

The future Galerina-native package system is not an npm-shaped dependency
forest.

`packages-ts/` is the single canonical package registry:

```text
packages-ts/
├── galerina-core/
├── galerina-core-compiler/
├── galerina-core-security/
├── galerina-ext-tritsocket/
└── ...each other package or plugin exactly once
```

The pre-SLIDE ratchet is executable:
`npm.cmd run audit:package-topology`. Fresh evidence records 99 canonical
identities, 95 package-local `node_modules` bootstrap trees, and one exact
deferred nested native package (`galerina-framework-example-app/packages/greeting`).
Any growth fails. The final `--post-slide` verifier already refuses all 96 debt
locations and is green as an implemented control; terminal admission remains
red until executable SLIDE integration and every exact debt closure complete.
The composite `ts-retirement-graph --post-slide` gate additionally requires
zero tracked package TypeScript, terminal execution admission for every
production `.fungi` source, and digest-bound ownership for every detected
production host boundary. Its current 12/12 top-level adversarial suite proves
that renaming debt, unexecuted source, nested identities, dependency trees,
unowned host bridges, substituted candidate evidence and plain text claimed as
production execution all refuse. The resolver, lock,
provenance and migration contract is detailed in
`docs/architecture/flat-package-topology-and-post-slide-migration.md`.

Rules:

- every package or plugin identity is a direct child of `packages-ts/`;
- a package may contain its own source, tests and assets, but must not contain
  another independently resolvable package;
- dependencies are manifest references to canonical peer identities, not
  copied child dependency trees;
- one admitted identity resolves to one admitted instance and version for a
  build;
- missing, duplicate, cyclic, shadowed, ambiguous or hash-mismatched
  dependencies fail closed;
- package resolution emits a deterministic dependency graph and provenance
  receipt;
- current `node_modules` and TypeScript bootstrap dependencies are not removed
  until executable SLIDE integration supplies their verified replacement.

## SLIDE architecture reduction checkpoint - 2026-08-01

RD-0643 through RD-0650 have re-evaluated the whole proposed SLIDE/Galerina
boundary against the expanded engineering standard. The candidate architecture
formalises the **Deterministic Fabric Engine (`DFE`)** as the closed action-DAG,
topological-scheduling, exact-product, invalidation and crash-publication
coordinator. Shape Fabric is narrowed to deterministic reconstruction,
proof/admission collaboration; VPEG is a typed immutable artifact rather than
another engine; the Fragment Atlas remains a hostile process-local library.

The adoption sequence is deliberately evidence-ordered: detached GIR and its
independent admission, then DFE/B0, exact BA and crash-safe publication, then
flow-region memory and typed security/privacy seams, then native adapters, and
only then typed-hole VPEG. B2, NSE, NSE-Micro and N3 remain preserved research
arms. Current evidence does not admit any of them as a production fast path.

The architecture proposes retiring direct AST-to-WAT production, Node/npm
runtime authority, external index/memory sidecars, automatic driver download
inside compiler/runtime, raw/manual ordinary memory and cached/learned policy
authority. Those paths are not removed until executable replacements and
parity evidence close. Tower Citizen and Tri-Pipe remain Galerina integration
adapters; Tri-Fuse remains a proof-backed compiler pass.

The detailed cut/merge/introduce table, fourteen-criterion review, vertical
architecture diagram, sequencing and zero-trust score are in
`../../ZTF-Knowledge-Bases/research/rd/RD-0650-slide-architecture-synthesis-cut-merge-introduce-and-adoption-table.md`.
Repository-aware prompt 19 and repository-blind prompt 20 independently
challenge the design with primary-source research, ordinary/Tri-1 maths,
security attacks, alternatives and falsification. The new boundary remains
blue/planned pending owner adjudication; it does not change the verified
Galerina fixed point.

## SLIDE VPEG and dual-engine research

Status: 🟩 bounded E00-E05 experiments are complete. For E03-E05, green means
their implementation, hostile checks, declared sample profile, statistics and
reports are closed; it does not mean their mechanisms are production-admitted.
Exact VPEG is a candidate faster than rebuild in the fresh E05 run, but remains
statistically indeterminate against the ordinary action-cache control. None is
a production SLIDE backend or admitted Galerina feature.

The canonical engineering object is a **Verified Parametric Execution Graph
(`VPEG`)**. “Shape shadow” is explanatory language only; it is not a subsystem,
schema, interface, artifact, or diagram label.

The proposed dual-engine system can precompute verified fixed graph structure
at install, first boot, and admitted update:

1. Canonicalize admitted package, plugin, contract, target, driver and policy
   manifests.
2. Build the dependency and lowering graph and topologically order it.
3. Extract Semantic VPEGs and target-specific Target VPEGs, with every changing
   value or state transition represented by an explicitly typed parameter.
4. Hash each VPEG together with all authority-bearing inputs.
5. Let the Neural Shape Engine propose exact, near, composite, or new
   candidates inside a bounded non-authorizing lane.
6. Let the deterministic Shape Fabric re-derive semantics from the admitted
   graph, validate proofs and admit or refuse each candidate. Current Shape
   Lab B0 comparison shares implementation code and is not an independent
   oracle; a separate verifier is required before such a claim.
7. At runtime, reuse only admitted VPEG structure and compute all dynamic
   parameters, guards, loop conditions and effects.
8. On any missing, stale, ambiguous or mismatched input, invalidate the VPEG
   and rebuild it through the full verifier.

A VPEG identity must bind at least:

- source/component and dependency hashes;
- SLIDE/compiler/optimizer version and deterministic profile;
- ABI, layout, memory model and target triple;
- admitted hardware and driver manifests;
- effects, K3 authority, governance policy and security rules;
- optimization recipe and proof/receipt schema.

The VPEG store is a performance mechanism, never authority. The Neural Shape
Engine may discover or synthesize proposals, but neural confidence cannot
create semantics, bypass proof, grant capabilities, collapse K3, or decide
whether stale output is safe. Final admission remains deterministic,
fail-closed and independently verifiable.

The first executable comparison includes these deterministic lanes before a
neural result can count:

1. full deterministic rebuild;
2. an ordinary exact whole-action cache;
3. exact VPEG fragment reuse with complete validation; and
4. deterministic structural retrieval plus full reconstruction.

The ordinary action cache is the null hypothesis. Without it, the experiment
can only prove that reuse beats rebuilding.

The 2026-07-31 Shape Lab now executes full rebuild (`B0`), ordinary action
cache (`BA`), exact VPEG (`B1`), bounded structural retrieval (`B2`) and
NSE-Reflex proposal (`N1`) lanes. E00 adds
bounded raw-byte intake, F01-F20 hostile/control evidence, exact S0-S8 stage
coverage, target/driver derivation, typed parameters, child-DAG closure,
proposal quarantine and complete matched-result validation. Every graph
fixture replays byte-identically through the public decoder and independent
sample counting agrees with the result records. Focused E00 evidence is 47/47.

E01 is complete for its bounded non-production adapter. It uses a pre-created
append-only log because this Windows host cannot flush directory metadata
through Node. Length/digest-framed generations survive every tested tail
truncation without granting partial authority. Atlas payloads are AES-256-GCM
encrypted; generation and commit records require both Ed25519 and ML-DSA-65.
Separate flushes, full-chain recovery, caller-owned minimum anchors,
historical key/byte binding and current-context replay all fail closed. Tests
use ephemeral keys and read no owner material. Focused evidence is 22/22,
complete independent SLIDE is 116/116 and all ten schemas parse offline.

E02 is complete for a bounded process-local structural index. Exact graph
validation precedes topology bucketing, semantic colour refinement and a
non-recursive labelled-bijection checker. Complete semantics and context are
bound; caps close candidate, exact-check, refinement-work and accounted-memory
budgets. B2 returns only `MATCH`, `MISS` or typed `INDETERMINATE`, recompiles
the current graph and compares it with a same-implementation current B0. It
never serves old artifact bytes. Across 5,600 exact checks, median B2 cost was
6.308x B0, so its speed hypothesis failed. The implementation remains as the
mandatory control
for E03/E04 rather than being deleted or promoted.

E03 proves a bounded fixed/dynamic/indeterminate partition, immutable
value-free plan, ephemeral typed bindings and current B0 artifact equality. A
renamed family shares one canonical shape-plan identity after fresh exact B2
mapping and current descriptor/partition verification. The current run records
exact B3 at 6.666x B0 and renamed-family B3 at 92.344x; neither has finite
break-even. This is retained negative evidence. E03 is complete as a bounded
experiment and grants no integration or package-retirement authority.

E04 proves canonical five-trit storage and exact logical equality with its
int8 control, then keeps rule, prototype, energy and cascade outputs behind a
common current-B0 verifier. The code-pinned 99-sample run retains the density
result and records 89,100 exact checks, while every complete proposal lane
loses to B0. The bounded experiment is complete; it grants no package, loader
or execution authority.

E05 now closes the final matched experiment. N2 responds to admitted graph
features rather than returning one constant recipe, proposals bind canonical
preimages and every lane ends at current-B0 byte comparison. Ninety-nine
paired samples show exact VPEG B1 as a candidate faster than B0 in this run,
but its difference from the ordinary action cache BA is indeterminate. That
null-control result prevents a VPEG speed-advantage claim. N1, N2 and N3 are
slower; their retained code is scientific negative evidence, not authority.
The result and paired-statistics sidecar are self-hashed internal-consistency
evidence only, not authenticated provenance. The bounded E05 experiment and
its dedicated completion report are closed; authenticated publication and
production adoption remain later gates.

RD-0623 puts `B1_EXACT_VPEG_VS_B0_CURRENT` back into active R&D. B0 performs
one candidate semantic build plus the two common verifier builds, while B1
performs exact reuse plus those same two builds. The measured 5.82% candidate
latency reduction is therefore evidence that one reuse avoids work, not that
fragment VPEG beats the ordinary action cache. The next run must use a
pre-registered counterbalanced schedule across fresh processes and bind that
schedule into the newly approved authenticated SLIDE evidence envelope.

RD-0624 separately screens the University of Tennessee NIDA/DANNA patent
family. Current deterministic VPEG and input-dependent fixed-topology,
proposal-only N2 are technically
distant from the inspected dynamic spiking neuron/synapse array claim
clusters. Formal freedom-to-operate review remains mandatory before public
production distribution. The owner-fixed initial counsel scope is the United
Kingdom, United States and EPO/UPC Europe. Distribution, hosted operation or
commercial support in any additional jurisdiction triggers a mandatory fresh
jurisdiction-specific review before that activity begins. Learned
neural-subgraph extraction/implantation, dynamic neural topology, spiking
delay/refractory semantics or actuator loops trigger a fresh stop-and-review
gate.

The provenance-bound matched E01 run performed 525 exact-byte checks. Median
costs were B0 rebuild 193,028 ns/op, process-local B1 92,376 ns/op and durable
restart 1,526,072 ns/op. Full durable restart was 7.91x the tiny rebuild and
16.52x process-local reuse. The result retains E01 as a security and larger-
workload experiment but makes no speedup, backend or production-durability
claim. The report and chart are
`../SLIDE/research/shape-lab/E01-DURABLE-ATLAS-COMPLETION-REPORT.md` and
`../SLIDE/research/shape-lab/results/e01-durable-latest.svg`.

The first 2,000-iteration synthetic run remains valid historical evidence:
`BA` and `B1` reduced lab overhead versus `B0`, while `N1` was slower after
proposal and verification. VPEG therefore proceeds; NSE remains
`EXPERIMENT-ONLY` and gains no authority. The 8-byte number is model parameters
only, not total cache residency. Evidence is under
`../SLIDE/research/shape-lab/`; the standalone engineering diagrams are
`../SLIDE/docs/n1-neural-shape-engine-engineering.svg` and
`../SLIDE/docs/b1-vpeg-atlas-engineering.svg`.

The composition is new, but its foundations are established: persistent
incremental object caching in LLVM ThinLTO, declared-input action hashes and
content-addressable output storage in Bazel, unique content-derived store
identities in Nix, and e-graph/fixpoint techniques for retaining and extracting
equivalent optimized forms.

## Sequenced holds

- A bounded SLIDE clean/prepared chart is now published as explicitly
  non-authorizing development evidence for one exact V2-D workload. No new
  Wasm/Rust/Python/Galerina/SLIDE comparison is published until general SLIDE
  execution and the same cross-runtime workloads can be measured. The
  stale-report/catalog gate is green; the full publication audit deliberately
  remains red for two historical subject-absence rows until the complete
  equivalent-work run replaces `latest.json`.
- Literal package TypeScript and `node_modules` retirement is now an explicit
  terminal goal, sequenced after executable SLIDE integration and performed
  one admitted package edge at a time.
- `.gate` remains late in the sequence to avoid rework.
- Independent non-production SLIDE implementation is active. Galerina's
  production activation gate stays red until its separate loader/durability
  evidence closes.

## Owner questions

No owner-only question blocks this chapter. Offline signing is complete and no
signing command is authorized. The loader direction, detached-GIR seam,
VPEG/action-cache controls, Neural Shape Engine sandbox, secure index,
durability, digest agility, and driver-manifest direction are engineering
decisions recorded in RD-0601 through RD-0608. New questions go in
`../SLIDE/QUESTIONS-FOR-OWNER.md` only when evidence cannot resolve a genuine
owner decision.

## VOK assurance fabric Chapter 2 - 2026-08-10

Chapter 2 now makes the generated roadmap/subway view depend on one closed
evidence DAG. Its seven predecessors are the live project graph, KB graph,
dev-tool index, percentage evidence, TypeScript-family retirement inventory,
status ledger and the exact pinned SLIDE reference. The aggregate is the eighth
node. Every predecessor is current at the recorded pre-publication build point;
the generated header therefore shows `Assurance DAG: CURRENT`.

This is freshness evidence only. The report is branded non-authorizing, the
SLIDE input is reference-only, and K3 evidence stays `0`. No execution,
production, signing, package-conversion or retirement authority follows. A
stale predecessor becomes `UNKNOWN`; malformed or denied evidence prevents
publication.

Fresh focused Chapter 1+2 evidence is **72/72**. The complete Galerina package
lane is **100/100 packages and 9,498/9,498 tests**; the dev-tool lane is
**526 total, 515 passed, 11 intentional skips and zero failures**. The latest
exhaustive attempt passed **88/89** and correctly refused only because the
status-ledger repair changed the Golden runtime closure after its previous
regeneration. After regenerating the exact owner, the uninterrupted terminal
run passed **89/89 in 590.4 seconds**, including Golden **11/11 checked examples
and 11/11 execution vectors**. The refused runs remain negative evidence.

The live retirement denominator is **519 tracked package TypeScript paths (504
in `src`)**, **111 unexecuted `.fungi` sources**, **44 unowned host
boundaries**, **95 package-local `node_modules` trees**, and **one nested
package identity**. These remain open obligations for the later semantic and
authority-transition chapters.

## VOK assurance fabric Chapter 3 - 2026-08-10

Chapter 3 adds the generated semantic-assurance graph as the eighth closed
roadmap predecessor, making the roadmap report the ninth node. The descriptor
binds both semantic artifacts, provenance and owner tool; stale semantic
provenance propagates `UNKNOWN`, and malformed provenance or an incomplete
descriptor refuses publication. `graph:all` now owns seven dependency-ordered
checks, and the normal phase-close retains every old gate while adding blocking
`semantic:coverage`.

The current semantic inventory conserves **6** release/system requirements,
**1** system contract, **0** canonical parser-proven routes, **100** packages,
**880** test-evidence nodes, **6** detector mappings and the complete
**1,420-path** executable family: 504 `.ts`, 15 `.d.ts`, 889 `.mjs` and 12
`.js` (zero `.mts`, `.cts` and `.cjs`). The semantic graph records local
freshness/consistency `ALLOW (1)` only. The roadmap aggregate remains
non-authorizing and K3 **`0`** (`UNKNOWN`) while independent predecessors are
unknown; this neither closes terminal retirement nor grants production,
conversion, signing, execution or release authority.

Fresh Chapter 3 integration evidence is **16/16**, the explicit assurance
family is **74/74**, and the complete package lane is **100/100 packages and
9,612 tests** in 284.5 seconds. The normal custody close remains fail-closed:
its unrelated Golden runtime-closure and flat-package-root-lock drift are
recorded separately and are not recast as Chapter 3 success.

## Fungi conversion checkpoint through Slice 272 - 2026-08-13

The governed conversion ledger now accounts Slices 33-272. The latest 25-slice
wave covers remaining observability composition, substrate-math and six
accelerator vocabularies. No placeholder Fungi was created: nine declarations
plus the substrate parameter interface are erased `NO_RUNTIME_BEHAVIOR`; active
observability scopes remain blocked on exact callbacks, routes, records, text,
metrics and capability identity; executable substrate math remains inside its
declared bounded bootstrap floor.

Focused current evidence is green: observability **36/36**, substrate math
**6/6**, accelerator contracts **5/5**. This is source behavior evidence, not
conversion authority. No scoped package owns an exact Fungi/GIR/physical
`.slide`/VOK replacement. The quarantined substrate reference is non-authorizing
and bit-different from JavaScript; it cannot close the package fixpoint.

Zero-trust probes added priority debt rather than hiding it: observability
options can substitute trusted registry/metrics identities, public health routes
can disclose arbitrary detail, repeated slashes violate the documented path
shape, substrate NMR can return false `1` and forbidden NaN over accepted input,
and accelerator execution accepts rogue vocabulary while reporting `safe: true`.
The TODO owns each repair and its hostile vectors.

Both private skills now require exact runtime validation where TypeScript
`Omit`/readonly shapes erase, trusted fields injected last, and hostile fields
captured once from inert own data before validation and use. Skill custody
remains private and unpushed. The Slice 272 individual owner matrix is current
at maintenance commit `b9f2edb9`: 1,486/1,486 queue paths, 100 packages / 201
outputs, KB 4/4, project 5/5, 9,716 graph nodes / 9,900 edges with zero
violations, semantic 3/3 with 974 tests, code index 974, canonical 7/7 at 9,612,
212/212 governed receipts, Golden 11/11 and roadmap 5/5. Crash-linked aggregate
lanes remain excluded and repository-wide closure stays `UNKNOWN`.

## Fungi conversion checkpoint through Slice 297 - 2026-08-13

The governed ledger now accounts Slices 33-297. Slices 273-289 finish every
symbol in the planning-only AI accelerator source; Slices 290-297 begin the CPU
target declarations. Nineteen erased aliases/interfaces are
`NO_RUNTIME_BEHAVIOR`. The two mutable profile constants and four active
accelerator functions retain exact blockers; no placeholder Fungi or physical
authority was manufactured.

Focused accelerator **5/5** and CPU **3/3** evidence is green. No scoped package
owns an exact Fungi/GIR/physical `.slide`/re-admission/VOK twin. Fresh hostile
vectors show rogue kind/format/precision/adapter and wrong-class collections can
still produce `safe: true`; on-device and other literal policy fields are
ignored; missing compatibility evidence fails open; invalid output shapes pass;
mutable exported profiles and report aliases allow post-decision evidence drift.

The private skills now require explicit mutation/alias proof before mapping an
exported `const`/`readonly` object to immutable Fungi and forbid authority from a
derived Boolean whose evidence remains caller-mutable. Translation commit is
`597d1ba`; authoring commit is `d58dae2`; both are private and unpushed.

The maintained all-TS/MJS queue also lists package test `.mjs` files between
production sources. Those harnesses require an explicit governed classification
or exclusion before literal repository closure can be claimed. Slice 297 owner
maintenance is pending; crash-linked aggregate lanes are not substitutes and
repository-wide closure remains `UNKNOWN`.

## Fungi conversion checkpoint through Slice 322 - 2026-08-13

The ledger now accounts Slices 33-322 without double-counting prior Slice 50
`canUseLowBitCpuPath`. This wave adds seven unique CPU scopes, the complete GPU
source and nine JS target declarations. CPU **3/3**, GPU **5/5** and JS
**13/13** focused tests pass; these are regression baselines, not physical
conversion authority. No scoped package owns an exact Fungi/GIR/physical
`.slide`/re-admission/VOK twin and no placeholder was created.

Fresh hostile evidence keeps active CPU/GPU helpers blocked: string/sparse
collections can return false positives, non-finite numeric probes pass,
optional memory fails open, traversal is unbounded, getters are re-read, error
construction can execute hostile coercion, and reports alias caller evidence.
GPU diagnostic codes also lack canonical registry ownership.

The JS declarations are erased. Consumer probes show an invalid runtime can
early-return and then render all three checks as passed; builtin subpaths such
as `fs/promises` and module-only imports evade the current plan scan; derived
check Booleans remain writable. Private skill commits `8355bf7` and `82df925`
now require positive typed proof that each prerequisite check executed on one
immutable snapshot. The Slice 322 individual owner matrix is current: queue
1,486/1,486; graph 9,768 nodes / 9,903 edges / zero violations; receipts
262/262; roadmap 5/5 and Golden 11/11. Repository closure stays `UNKNOWN`.

## Fungi conversion checkpoint through Slice 347 - 2026-08-13

The governed ledger now accounts Slices 33-347 without double-counting prior
Slice 39 `isServerOnlyImport`. The wave closes the remaining 11 unique JS
target symbols, all 13 native target symbols and the first photonic target
declaration. Nine erased aliases/interfaces are `NO_RUNTIME_BEHAVIOR`; the 16
runtime tables/helpers retain precise physical and hostile-boundary blockers.
No placeholder Fungi or execution authority was manufactured.

Fresh JS **13/13**, native **7/7** and photonic **8/8** focused tests pass with
their package typechecks. These are regression baselines, not conversion or
physical admission proof. None of the three packages owns an exact Fungi, GIR,
physical `.slide`, independent re-admission or VOK twin.

Fresh hostile evidence keeps the runtime scopes blocked. JS invalid or skipped
prerequisites can still render named checks as passed; sparse arrays skip
validation; builtin subpaths and module-only imports evade the plan scan; and
reports alias caller evidence. Native inherited records pass, ABI getters are
reread, bridge policy accepts wrong classes and rogue ABI/path claims, artifact
paths have no containment policy, and report evidence aliases caller arrays and
bridge objects. The photonic target alias is erased and has no runtime decoder.

The slice-close audit now permits the binding fail-closed `UNKNOWN`
threadability state and `N/A` for declarations that execute nothing; focused
audit tests pass **5/5** while unrecognised labels still refuse. Both private
skills already cover the reusable lessons, so the wave records
`NO_SKILL_UPDATE`; they remain private and unpushed. The individual Slice 347
owner matrix is current: queue 1,486/1,486; graph 9,794 nodes / 9,930 edges /
zero violations; semantic 3/3 with 974 tests; receipts 287/287; roadmap 5/5 and
Golden 11/11. Adjacent test `.mjs` queue entries remain unresolved and
repository-wide closure remains `UNKNOWN`; excluded crash-linked aggregates
are not substitutes for the individual evidence matrix.

## Fungi conversion checkpoint through Slice 372 - 2026-08-13

The governed ledger now accounts the remaining 25 symbols in the photonic
target source. Twenty-one erased aliases/interfaces are
`NO_RUNTIME_BEHAVIOR`; the ordered status table, diagnostic constructor and two
validators remain `BLOCKED`. No placeholder Fungi or execution authority was
manufactured.

Fresh package typecheck and **8/8** focused tests pass. They are regression
evidence only: the package owns no exact Fungi, GIR, physical `.slide`,
independent re-admission or VOK twin, and the reference SLIDE profile does not
admit these open nested records, general arrays or binary64 host semantics.

Hostile evidence gives precise exits. A changing `wavelengthNm` getter can
bypass an initially invalid value; inherited records are accepted; null or
missing nested data can escape as foreign `TypeError`; a sparse unsupported-
operation array can count as work without validating an element; mapped
operations and nested channels are not checked. Same-named photonic execution
plan and diagnostic records plus the amplitude-zero rule conflict across
packages. These are recorded as repair work, not translated into Fungi.

All three read-only reviews agree that the existing private skills already
cover the reusable exact-record, capture-once, binary64, dense-array,
bounded-while, immutable-evidence and physical-profile rules, so the wave is
`NO_SKILL_UPDATE`. The Slice 372 individual owner matrix is current: queue
1,486/1,486; graph 9,820 nodes / 9,957 edges / zero violations; semantic 3/3
with 974 tests; receipts 312/312; roadmap 5/5 and Golden 11/11. Adjacent test
`.mjs` queue entries and excluded crash-linked aggregate lanes keep
repository-wide closure `UNKNOWN`.

## Fungi conversion checkpoint through Slice 397 - 2026-08-13

The ledger now accounts nine WASM-target scopes and 16 consolidated test-
harness scopes. Six erased declarations are `NO_RUNTIME_BEHAVIOR`; 17 runtime
scopes remain `BLOCKED`; exact package-owned marker assets supersede Slices 388
and 394 as reference evidence without switching consumers or retiring TS.

Fresh focused evidence passes WASM **4/4**, harness **41/41**, foundation
**8/8**, Boolean marker **2/2** and workspace marker **2/2**. No other scoped
source owns an exact Fungi/GIR/physical `.slide`/independent re-admission/VOK
replacement.

The bounded Slice 397 close passes all 19 individual owners/checks:
**1,487/1,487** executable-family paths classified, **148** source `.fungi`
files, **337/337** governed receipts, graph integrity at **9,847 nodes / 9,985
edges / 0 violations**, canonical **9,612** tests, Golden **11/11**, roadmap
**5/5**, and both leak audits. This does not substitute the deliberately
excluded crash-linked aggregate lanes; repository-wide closure remains
`UNKNOWN` pending their chunked resumable replacement.

The zero-trust review found authority-relevant repair debt. First-match summary
parsing accepts spoofed duplicates, unsafe integers and numeric infinity while
parsed counts influence SLIDE success. CLI parsing can consume a flag as a
preceding flag's value; process output/JSON/exit paths lack direct tests.
Explicit and environment roots are accepted without marker validation, the
advertised resolveRoot failure test does not exercise failure, and target path
resolution is not containment. WASM reports also accept hostile/sparse records
and retain caller aliases. Existing private skills already govern these
patterns, so the wave is `NO_SKILL_UPDATE`. Individual owner publication and
both indexes are current; repository-wide closure remains `UNKNOWN` because
the excluded aggregate lanes were not substituted.

RD-0843 is accepted as a future representation constraint, not current
execution authority. The working target is 256-bit `Uint32` batching (512 adds
about 8%; 64/32 remain fallbacks). Governance verdict storage must use a
single-fault-detecting 3-bit representation with check-on-read; the faster
2-bit dual-rail form is restricted to arithmetic compute because exhaustive
k=2 proof shows it can silently raise an ordered verdict. Cross-trust transport
requires encoding-bound AEAD. Implementation remains gated on exhaustive KATs,
admitted target profiles and a fresh physical benchmark.

## Fungi conversion checkpoint through Slice 422 - 2026-08-13

The next 25 scopes cover the consolidated test harness type surface, its
process helper, primitive runner constants and compiler-freshness foundation.
Thirteen erased declarations are `NO_RUNTIME_BEHAVIOR`; their emitted public
`.d.ts` contracts remain active developer APIs and are not retired by a Fungi
record or enum. Three executable scopes remain `BLOCKED` at exact host-process,
canonical-evidence and Git-path boundaries.

Nine closed primitive values now share one package-owned reference asset,
`runner-constants.fungi`: the exact timeout Int and eight exact path/schema
Strings pass strict checking plus **2/2** interpretation and signed-Wasm proof;
the complete focused wave passes **47/47** after the manifest update.
This is scoped supersession evidence only. No consumer switch, physical
`.slide`, independent VOK admission or TypeScript retirement is claimed.

Fresh hostile KATs override the reassuring focused baseline. `runNode` maps an
invalid cwd and output-limit failure to `timedOut: true` because every null
child status is collapsed. Compiler freshness can approve an ignored compiler
input, a changed consumed `dist`, duplicate JSON keys and two different file
sets with identical delimiter framing. The required exit is a typed exhaustive
process-completion algebra plus duplicate-rejecting, length-prefixed,
output-bound evidence held to one immutable snapshot through execution.

Both private skills now state those reusable rules at translation `bf22fd0`
and authoring `6e4b73c`; they remain private and unpushed. The campaign proceeds
directly through Slices 423-447. In accordance with the owner-approved
50-slice cadence, registered owner publication, graph regeneration and both
indexes occur at Slice 447 rather than here. Excluded crash-linked aggregate
lanes remain unsubstituted, so repository-wide closure remains `UNKNOWN`.

## Fungi conversion checkpoint through Slice 447 - 2026-08-13

The second 25-slice wave accounts the remaining test-runner foundation and the
first benchmark public-contract surface. Thirteen benchmark declarations are
`NO_RUNTIME_BEHAVIOR`; their public `.d.ts` contracts remain active. Twelve
runtime scopes remain `BLOCKED` at mutable singleton, host process/filesystem,
callback, corpus provenance, aggregation and physical record/array boundaries.

Fresh focused typechecks plus harness **47/47** and benchmark **9/9** pass.
Those results are existing-dist regression evidence, not conversion authority.
Hostile probes show the exported default E2E corpus and benchmark config can be
mutated process-wide, an unrelated caller-supplied SLIDE corpus can pass, a
callback throw rejects instead of returning a typed result, Infinity/surplus
benchmark inputs pass validation, and joined command strings lose argv identity.

Private translation `3f11c32` and authoring `bd258b6` now bind executable plus
ordered typed argv, or canonical domain-separated length-prefixed bytes, and
make human command rendering supplemental only. No new Fungi execution
candidate or TypeScript retirement is authorized. This Slice 447 boundary now
enters the deferred individual owner, graph and dual-index close for the full
50 slices. Repository-wide closure remains `UNKNOWN` because the excluded
aggregate lanes are not substituted.

The bounded fifty-slice owner close is green across all 19 individual checks:
**1,488/1,488** executable-family paths are classified, **149** source Fungi
files are inventoried, graph integrity reports **9,900 nodes / 10,039 edges /
zero violations**, semantic outputs are **3/3** with **976** tests, the code
index contains **975** codes, canonical claims agree at **9,612**, receipts are
**387/387**, roadmap is **5/5**, Golden is **11/11**, and both leak audits pass.
This is bounded publication evidence; it does not substitute the excluded
aggregate lanes or change repository-wide closure from `UNKNOWN`.
The final closure-document provenance commit is the immutable dual-index build
point. Myco and codebase-memory are refreshed only after that last tracked
write, and their independent readback is retained as handoff evidence rather
than another repository edit. Codebase-memory must prove exact indexed HEAD;
Myco can prove only its bounded timestamp/file/term corpus because its stored
format has no Git-SHA field.

## Fungi conversion checkpoint through Slice 497 - 2026-08-13

The next fifty scopes cover the Myco source-driven test runner, CLI, stored
index contract, mutable search graph and store foundations. Nine erased
declarations are `NO_RUNTIME_BEHAVIOR`; 32 executable scopes remain
`BLOCKED`; nine exact constants are `CANDIDATE` leaves but mirror
custody prevents local authoring. No Fungi/GIR/physical `.slide`/independent
re-admission/VOK replacement or TypeScript retirement is claimed.

Myco typecheck and **80/80** source-driven tests pass. Fresh hostile vectors
nevertheless prove incomplete JSON coverage, active-property validation races,
invalid timestamp mismatch, retained Map/Set aliases and partial transactions,
stale edge counts, malformed-limit widening, and write-side link redirection.
The installed ignored `dist` is not bound to the pinned source and the
vendored mirror has mixed upstream provenance. Exact declared, vendored and
current-upstream identities and their scoped text relationship are pinned in
the live conversion register.

Private translation `d42238f` and authoring `17fd094` now treat JavaScript
Map/Set as active identity-bearing state: SameValueZero keys, insertion and
delete/reinsert order, live iterator mutation, exact aliases and partial
mutation on failure are binding semantics. The Slice-497 owner publication and
post-commit dual-index exact-head proof remain pending. Repository-wide closure
remains `UNKNOWN`.

The Slice-497 owner matrix is green: **1,488/1,488** executable-family paths,
**149** source Fungi files, graph **9,951 nodes / 10,090 edges / zero
violations**, semantic **3/3** with **976** tests, code index **975**, canonical
**9,612**, receipts **437/437**, roadmap **5/5**, Golden **11/11**, and both
leak audits. The final provenance commit and post-commit Myco/codebase-memory
exact-head readback remain pending.

## Fungi conversion checkpoint through Slice 547 - 2026-08-13

The next 50 scopes cover Myco persistence, indexing, filesystem walking,
rendering, path filtering and the regex-worker boundary. Thirteen erased
declarations are `NO_RUNTIME_BEHAVIOR`; 32 runtime scopes remain `BLOCKED`;
five exact closed constants/records are `CANDIDATE` under read-only mirror
custody. No candidate asset or execution/retirement authority was created.

The pinned package typecheck and **80/80** source-driven tests pass, but fresh
review proves silent traversal narrowing, terminal-control passthrough,
mutable defaults/Sets, mirror version/walk/store/indexer drift including
`contentSkip` persistence and large/binary name-indexing, mutable path-filter
reporting, unbudgeted generated regexes, an undeclared runtime worker asset,
surplus worker response identity, unvalidated limits and incomplete close/error
state. These defects override nominal green tests for conversion authority.

Private translation `de53025` and authoring `554609e` bind typed filesystem
absence and coverage, terminal egress controls, dynamic runtime assets and the
complete worker lifecycle. All three independent reviews pass. The bounded
matrix is green at **1,488/1,488** paths, **149** source Fungi, graph **10,002
nodes / 10,141 edges / zero violations**, semantic **3/3**, code index **975**,
canonical **9,612**, receipts **487/487**, Golden **11/11**, and both leak
audits. The final provenance commit and dual-index exact-head proof remain
pending; repository-wide closure remains `UNKNOWN`.

## Fungi conversion checkpoint through Slice 597 - 2026-08-13

The next 50 scopes cover Myco regex/search helpers, active search execution,
all source-driven Myco test modules, three Tower benchmark entry modules and
the `AiActionProposal` declaration. Seven declarations are
`NO_RUNTIME_BEHAVIOR`, 41 executable scopes remain `BLOCKED`, and two exact
primitive constants are `CANDIDATE` under non-authoring mirror custody. No
Fungi/GIR/physical `.slide`/independent re-admission/VOK authority, consumer
switch or source retirement is claimed.

Fresh Myco typecheck and **80/80** tests plus Tower typecheck and **515/515**
existing tests pass. They do not close untyped worker lifecycle/schema states,
false-complete filesystem misses, malformed numeric options, main-thread
filename-regex boundedness, upstream `contentSkip` drift, versioned Unicode
semantics, executable test effects or unbound benchmark artifacts and timing
claims. The AI-governance runtime must also separate caller proposal data from
provenance-bound core authority; caller-controlled `coreVerdict` cannot
authorize itself.

Private translation `7383e52` and authoring `44f2485` bind these reusable
rules. All three independent re-reviews pass and authored evidence is committed.
The final owner republish and bounded graph close pass at the clean Slice-597
boundary. Myco was refreshed to 6,206 files / 83,813 terms and codebase-memory
to 27,031 nodes / 63,873 edges; independent readback proves both exact at
`674aad9d956acc67eafceb5497cf97c7a0ab96ec` with codebase-memory `stale:false`.
Repository-wide closure remains `UNKNOWN`; Slice 598 is active.

## Fungi conversion checkpoint through Slice 647 - 2026-08-14

Fifty unique scopes cover Myco link diagnosis/repair, Tower AI governance,
capability grants, compiled policy bits/state, the uncredited bridge context,
dead-zone policy/failure boundaries, the data-plane border and dead-zone
dispatch. Exact prior-credit reconciliation refuses duplicate Slices 76 and
135-160, including the class/wrapper behavior found on review. Fourteen declarations are `NO_RUNTIME_BEHAVIOR`, 31 runtime scopes are
`BLOCKED`, and five exact bit constants are `CANDIDATE`; no physical authority,
consumer switch or retirement is claimed.

Fresh evidence is Myco typecheck plus **105/105** tests and Tower typecheck plus
**515/515** tests. The decisive open work is a grammar-aware immutable-preimage
rewrite transaction for Myco; provenance-bound core and capability receipts;
non-aliasing compiled state; authenticated
prototype-neutral registries/scopes; and a closed bounded dead-zone callback
ABI. Private skills `a313867` and `844376b` now explicitly refuse heuristic or
stale-scan repair authority without atomic publication and typed partial-state
evidence. Three independent reviews pass, all registered owners/graphs are
current, and the bounded matrix passes **19/19** with graph **10,408 nodes /
10,258 edges / zero violations**, receipts **587/587**, and both leak audits at
zero. Slice-647 owner publication and dual-index proof completed at exact clean
head `e0ba95f789837672e3225e044d5a95e39e18ddc0`; repository-wide closure
remains `UNKNOWN`.

## Fungi conversion checkpoint through Slice 697 - 2026-08-14

The next 50 unique source-order scopes cover Tower's complete epistemic
type-state module and the first eight GateCache declarations/operations.
Eighteen declarations are `NO_RUNTIME_BEHAVIOR`; 32 runtime scopes remain
`BLOCKED`; there are no candidates or superseded scopes. Loaded governance
Fungi assets are dependency evidence only and supply no exact record,
callback, cache, physical SLIDE/VOK or retirement authority.

The decisive open work is provenance-bound Trust and declassification
authority; one-snapshot callback/record evaluation; exact wildcard-denying
mode and Verdict decoding; prototype-neutral tri-schema output; and an
injective, immutable, bounded policy cache whose key and value derive from the
same admitted snapshot and whose returned state cannot poison later hits.

Private skills `e7b3af1` and `9c74a47` now state the reusable callback/mode,
source-order and memoization rules directly. The 50 receipts pin exact source and focused
test identities. Fresh Tower typecheck plus **515/515** tests and **637/637**
governed receipts pass. Three independent reviews pass. All 19 registered
publishers and the hermetic generator-contract matrix pass **19/19**; current
bounded outputs are queue **1,490/1,490**, graph **10,459 nodes / 10,311 edges /
zero violations**, semantic **3/3**, source inventory **149**, code index
**975**, Golden **11/11** and canonical **7/7**. Final clean-head leak readback
and exact-head dual-index proof remain pending. Repository-wide closure stays
`UNKNOWN`.

Slice-697 final publication and dual-index proof completed at exact clean head
`17996b1145cc42067ec76332685b986ca741754f`: the bounded 19-check matrix is
green, Myco reports **6,308 files / 83,905 terms**, and codebase-memory reports
**27,031 nodes / 63,873 edges** with exact indexed HEAD and `stale:false`.
This is bounded navigation/provenance evidence only; repository-wide closure
remains `UNKNOWN`.

## Fungi conversion checkpoint through Slice 747 - 2026-08-14

The 50 unique scopes finish GateCache, cover Tower's complete TPL
GovernanceEnforcer and HybridInferenceEngine surfaces, and enter key rotation
through `isWeakRingKey`. Exact arithmetic is 14 erased declarations, 34
blocked runtime scopes and two integer leaf candidates. Prior bridge re-export and
key-rotation credits are retained rather than duplicated.

The decisive borders are process-wide mutable cache and policy state,
caller-mintable audit/schema authority, exact host crypto, active typed arrays,
bridge and photonic admission, clock/audit effects, and asynchronous lifecycle
ordering. The two leaf candidates remain non-authorizing until their exact
consumer and Fungi-to-physical evidence chains exist. Repository-wide closure
remains `UNKNOWN`.

Private skills `0eba471` and `5c28fea` now bind one-shot async verification to
one immutable evidence snapshot and a closed pending/verified/denied state, and
make live TypedArray/DataView buffer, view, offset, detachment, resizing and
shared-memory behavior explicit conversion borders. Fresh Tower typecheck plus
**515/515** tests and **687/687** governed receipts pass. Three independent
reviews pass and authored evidence is committed at `fb524a5a`. All 19 owners
plus the hermetic generator contract pass **19/19**; bounded outputs are queue
**1,490/1,490**, graph **10,510 nodes / 10,361 edges / zero violations**,
semantic **3/3** with **977** tests, source inventory **149**, code index
**975**, Golden **11/11**, canonical **7/7**, and both leak audits at zero.
Final closure-provenance commit and dual-index refresh remain pending.

Slice-747 owner/roadmap closure is committed at
`ee8bcdea0b4619ff7d99de9cff51595251626204`. Myco then refreshed to **6,359
files / 83,973 terms** with a complete bounded `isWeakRingKey` query, and
codebase-memory refreshed to **60,461 nodes / 147,260 edges** with exact
indexed HEAD and one untruncated symbol result. A final post-record exact-head
readback is retained in the handoff; repository-wide closure remains
`UNKNOWN`.

## Fungi conversion checkpoint planned through Slice 797 - 2026-08-14

The next 50 unique scopes finish Tower key rotation, cover its lease border and
enter partial-return declarations. Planned arithmetic is 14 erased declarations
and 36 blocked runtime scopes. Prior Slice-47 `isWellFormedCommit` credit is
retained rather than duplicated; no candidate, physical authority, consumer
switch or retirement is claimed.

The decisive work is exact canonical crypto/wire behavior, live typed-array and
ring state, callback/K3 and phase ordering, closed lease admission and retained
declaration contracts. The loaded lease Fungi fold is adjacent evidence only
because it does not preserve the TypeScript host ingress. Repository-wide
closure remains `UNKNOWN`.

All 50 scopes are now adjudicated as **14 NO_RUNTIME_BEHAVIOR + 36 BLOCKED**.
Fresh Tower typecheck, **515/515** package tests and **737/737** governed
receipts pass. Three independent reviews pass. Authored evidence and the owner
layers are committed; the registered owner contract and bounded close matrix
both pass **19/19**, with graph integrity at **10,561 nodes / 10,411 edges /
zero violations** and both leak audits clean. Final closure recording and the
dual-index refresh remain pending.

The committed closure layer is `27dcc5b0`. Myco refresh reports **6,410 files
/ 84,038 terms** and a complete bounded `Masked` query. Codebase-memory reports
**27,031/27,031 nodes / 63,873/63,873 edges**, the exact indexed HEAD and one
untruncated `Masked` symbol. Final post-record exact-head readback is retained
in the handoff; repository-wide closure remains `UNKNOWN`.

## Fungi conversion checkpoint planned through Slice 947 - 2026-08-14

The next 50 unique Tower-Citizen scopes finish registry public verification,
exhaust snapshot-key and substrate-erasure surfaces, then enter substrate model
through the `NoisyLane` class boundary. Exact planned arithmetic is **15 erased
declarations + 33 blocked runtime scopes + 2 primitive String candidates**.

The decisive work is exact crypto/signature parsing and receipts, one-snapshot
key custody, returned secret aliasing, provenance-bound erase attestations,
locale-stable signed bytes, mandatory revocation/capability evidence,
JavaScript Error/Binary64/Trit behavior, live arrays and identity-bearing
mutable-state PRNG closures. The private skills are updated at translation
`13c070f` and authoring `c4b10ae`, remain private/unpushed and pass focused
pressure tests. Fifty receipt-local exits and the common manifest are authored;
fresh Tower no-emit typecheck, **515/515** package tests and **887/887** receipt
checks pass as regression/schema evidence. Three independent read-only reviews
and all bounded re-reviews pass after receipt-local provenance, credit-boundary
and threadability corrections. Authored evidence is committed at `32e55d5d`;
all 19 registered owners, the hermetic owner contract and bounded close matrix
pass **19/19**. Current bounded outputs are queue **1,490/1,490**, package
**100/201**, project **5/5**, graph **10,714 nodes / 10,564 edges / zero
violations**, semantic **3/3**, source inventory **149**, code index **975**,
receipts **887/887**, Golden **11/11**, canonical **7/7**, and both leak audits
at zero. Initial dual-index proof completes at clean head `66b42b54`: Myco is
**6,563 files / 84,218 terms** with bounded `NoisyLane` evidence, while
codebase-memory is **61,370/61,370 nodes / 152,391/152,391 edges** at the exact
indexed HEAD with an untruncated class readback. The final post-record repeat is
retained in the handoff; repository-wide closure remains `UNKNOWN`.
No exact scoped Fungi/GIR/physical `.slide`/independent re-admission/VOK twin,
consumer switch, supersession or retirement is claimed. Repository-wide
closure remains `UNKNOWN`.

## Fungi conversion checkpoint planned through Slice 897 - 2026-08-14

The next 50 unique Tower-Citizen scopes finish precision strategy, exhaust
quorum after retaining prior Slice-77 `isValidVote`, exhaust registry key
rotation and enter the public verifier through `RegistryPublicVerifier`.
Exact planned arithmetic is **15 erased declarations + 32 blocked runtime
scopes + 3 primitive leaf candidates**.

The decisive work is closed selector/Float routing, vote-array and Map
anti-equivocation ingress, checkpoint JSON/HMAC same-snapshot authority,
recursive freeze, WeakSet provenance, hybrid signing/key custody, live
TypedArray views and shallow-frozen crypto contexts. No exact scoped
Fungi/GIR/physical `.slide`/independent re-admission/VOK twin, consumer switch
or retirement exists. The 50 receipts and common evidence manifest are
authored; fresh Tower typecheck, **515/515** package tests and **837/837**
governed receipt audit pass. Three independent bounded reviews pass after
receipt-local parity corrections, and authored evidence is committed separately
at `1993f4f9`. All 19 registered owners and their hermetic contract pass; the
bounded close matrix passes **19/19**, including graph integrity at **10,663
nodes / 10,513 edges / zero violations**, **9,612** canonical tests,
**837/837** receipt audit and clean leak audits. Myco refreshes to **6,512 files
/ 84,165 terms** with an exact bounded verifier query; a forced full code-graph
rebuild reports exact **61,109/61,109 nodes** and **147,763/147,763 edges** plus
the complete Slice-897 type source. Both indexes are read back again at the
final closure-record commit before handoff. Repository-wide closure remains
`UNKNOWN`; indexing supplies no conversion, physical or retirement authority.

## Fungi conversion checkpoint planned through Slice 847 - 2026-08-14

The next 50 unique Tower-Citizen scopes continue after Slice 797 through the
remaining partial-return, complete photonic admission and plugin
manifest/sandbox surfaces, then enter precision strategy through
`RoutingContext`. Exact planned arithmetic is **12 erased declarations + 33
blocked runtime scopes + 5 primitive leaf candidates**. Slice-797 `Masked`
credit is retained rather than duplicated.

The decisive work is exact host-record and callback ordering, locale-stable
canonical signed bytes, crypto/key/revocation and consumed-artifact binding,
live TypedArray/graph admission, sandbox lifecycle/erasure and mutable precision
routing tables. There is no exact scoped Fungi/GIR/physical `.slide`/independent
re-admission/VOK twin, consumer switch or retirement authority. Private skills
advance locally to translation `24b414c` and authoring `ff1a093`; both remain
private and unpushed. Receipt authoring, Tower typecheck, **515/515** package
tests, **787/787** governed receipt audit and three independent bounded reviews
are complete. Authored evidence is committed at `f2626610`; registered owner
outputs close through `b011a2fb`; both the hermetic generator contract and the
bounded close matrix pass **19/19**. Graph integrity is **10,612 nodes / 10,462
edges / zero violations**, canonical tests remain **9,612**, and both leak
audits are clean. The settled owner checkpoint is `e8afd72c`; Myco reports
**6,461 files / 84,105 terms** with a complete bounded `RoutingContext` query,
and codebase-memory reports **60,722/60,722 nodes / 152,367/152,367 edges** at
the exact indexed HEAD with one untruncated `RoutingContext` interface. A final
post-record exact-head refresh is retained in handoff. Repository-wide closure
remains `UNKNOWN`.
