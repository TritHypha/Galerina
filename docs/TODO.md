# TODO

## Memory completion
**Current work status, 23 December 2026.** The owner restarted the authorized
memory work. Deployment and Step Z remain on hold. The latest bounded evidence
is recorded in Galerina's docs/architecture/memory-conformance-observations-2026-12-23.md.
Cross-repository K3 and selected scalar checks pass. Full lifecycle adoption,
physical copy custody and independent authority remain unqualified.
Coordinated rollback and independent epoch protection remain deferred.

## 2026-12-26 overnight milestones, R&D follow-ups and owner gates

**Current work status, 26 December 2026.** The overnight milestones below are committed on `main` (latest `6e8c7031b`). Slices 1–13 of the 2026-12-26 R&D follow-ups are committed on `main` through `6fd76e179`. They are bounded engineering evidence. They do not close physical copy custody, independent authority, production host qualification or the owner gates listed here. Deployment, Step Y and Step Z remain on hold. The historical checkbox rows below keep their original wording.

| Milestone | Commit(s) on `main` | Bounded result recorded by the commit |
| --- | --- | --- |
| Slice 90 native executable independent self-verification & secret-bearing constant-time native AOT flows | pending push on `main` | `packages/fungi/core/native-aot-backend/` upgraded to 14 pure K3 flows (`1,424` B, `0` imports, SHA-256 `f3afd505b0befa79eefcc0bbce4e1c049d6d51aa5f5dea0676463b6a7c30b7b7`). Hardened `galerina-native-aot.exe` with independent canonical `module_sha256` & `attestation` check (no env-var secrets), `2 MiB` stdin / `256` vector caps, Unix `mprotect` error-path zeroization, compiler-derived secret taint analysis (missing => `0 UNKNOWN`; secret branches & raw secret return leaks => `-1 DENY`), branchless `ct_select` (`cmov`), dedicated secret `StackSlot` erasure + `fence` + read-back verification across all 3 exits (`+1`, `0`, `-1`) checked by a post-lowering CLIF IR verifier, and 12/12 tests x2 + 16/16 policy mutants killed. Honest limits: direct local callers can craft attestation JSON so true enforcement is Rust independent self-verification; Verus not yet run; DEPLOYMENT HOLD, Step Y and Step Z unchanged. |
| Slice 89 Cranelift native AOT backend, minimal W^X Rust trampoline & 3-way parity | `062a6beb4` | `packages/fungi/core/native-aot-backend/` zero-import WASM (`1,030` B, `0` imports, 10 pure K3 flows, SHA-256 `5055cb6802b4658b1b8f6eaf5dad25d17d3e5505833a7668aaa532b1c5ffcd17`, byte-identical across 2 builds; `--strict-types --strict-governance` 0 errors / 0 warnings) + minimal offline Rust Cranelift 0.134.4 AOT compiler and process-isolated OS W^X trampoline (`native/`, pure scalar register ABI, zero writable guest pointers, exact fuel metering, checked `i32` overflow K3 `-1` DENY, byte-identical x86-64 `.text` + COFF/ELF `.obj`); mandatory Slice 87 program-bound `VerifiedUnit` at every native entry point; 3-way differential parity across Interpreter, Zero-Import WASM, and Cranelift Native (including production `post_opt_gir_validator.fungi`); Verus proof on `trampoline.rs` honestly remains open (`verusVerified: false`); `9/9` sequential tests x2, `10/10` `.fungi` policy mutants killed, `31/31` compiler regression tests PASS, `drift-check.mjs` exit 0. DEPLOYMENT HOLD, Step Y and Step Z unchanged. |
| Slice 88 zero-trust incremental compilation cache hardening | `7ec5e27b2` | `packages/fungi/core/incremental-compile/` zero-import WASM (`887` B, `0` imports, 11 pure K3 flows, SHA-256 `32ac62846852452d6a9f79b7214c3f805a37c4a4079bcb1342ef4afebfb10f4c`, byte-identical across 2 builds; `--strict-types --strict-governance` 0 errors / 0 warnings); binds `options.wasmBytes` into cache key, defeats valid-program/WASM substitution via `incOutputBindingK3` + closed entry schema, fixes `planSelectiveTestRerun` `cleanParityK3` default to `0` (`UNKNOWN`) with pipeline integration, hashes full compiler module graph (`computeCurrentCompilerDigest`), records real import/plugin reads in `verified-import-resolution` & `plugin-capability-grants`, and preserves fresh Slice 87 `VerifiedUnit` binding on hits; 57/57 sequential tests passed twice; 14/14 security mutants killed; DEPLOYMENT HOLD, Step Y and Step Z unchanged |
| Slice 87 mandatory program-bound `VerifiedUnit` at backend entry points | `367949d64` | `packages/fungi/core/post-opt-gir-validator/` zero-import WASM (`1,028` B, `0` imports, 10 pure K3 flows, SHA-256 `ecec0b09187d09ea5d5d53c6848a527a34d3fb2e54c946b03f7f2b6a02de796e`) wired into `pipeline.mjs`, `gir.mjs`, `gir-v2.mjs`, `v2-aot-contract.mjs`, and `direct-gir-provenance`; mandatory fresh verification bound to the actual program and target, consistent emission of verified rewrites; `8/8` tests x2, `14/14` security mutants killed, `262/262` tests across 24 regression suites PASS. DEPLOYMENT HOLD, Step Y and Step Z unchanged. |
| Slice 86 zero-trust content-addressed incremental compilation & selective test reruns (Blood #4) | `a6702307e` | `packages/fungi/core/incremental-compile/` zero-import WASM (`838` B, `0` imports, 10 pure K3 flows, SHA-256 `10bc00b1eef0899f8f9106702e6e014daa7acd8392f598bc4f953c68b00b73aa`) wired into `pipeline.mjs`, `core-compiler/host/index.mjs`, and `direct-gir-provenance`; canonical length-framed SHA-256 cache keys with tracked negative/absent reads, strict prohibition on cached authorization/`VerifiedUnit`/grants, mandatory current security recheck & fresh `VerifiedUnit` minting on every hit, bounded outside-checkout cache pruning, warm-vs-clean parity, selective test rerun planner; `9/9` tests x2, `10/10` security mutants killed, `138/138` compiler regression tests PASS. DEPLOYMENT HOLD, Step Y and Step Z unchanged. |
| Slice 85 always-on post-optimization GIR v2 rewrite validator & `VerifiedUnit` backend gate (Blood #3) | pending push on `main` | `packages/fungi/core/post-opt-gir-validator/` zero-import WASM (`937` B, `0` imports, 9 pure K3 flows, SHA-256 `e996a6645171bee0bfca24947d5e91bb93ef60be7c53bf3758c72da9b6231610`) wired into `gir-v2.mjs`, `pipeline.mjs`, `v2-aot-contract.mjs`, `core-compiler/host/index.mjs`, and `direct-gir-provenance`; closed-set single-pass witnesses, scrub/fuel/thermal/ct_pq & budget monotonicity preservation, unforgeable HMAC-bound `VerifiedUnit` backend gate; `8/8` tests x2, `10/10` security mutants killed, `130/130` compiler regression tests PASS. DEPLOYMENT HOLD, Step Y and Step Z unchanged. |
| Slice 83 root-controlled plugin import & exact dependency-chain capability grants (Blood #1) | pending push on `main` | `packages/fungi/core/plugin-capability-grants/` zero-import WASM (`1,051` B, `0` imports, 10 K3 flows, SHA-256 `6d2a30b5ee447c7f2addd69840381c83c45bca6d9faaccd4ff36113aa0ee05b3`) wired into `pipeline.mjs` and `direct-gir-provenance`; default-deny for all plugins (including local), exact-chain grants + monotonic attenuation, fresh-read SHA-256 pin verification, exact-name callback allowlists; `9/9` tests x2, `10/10` security mutants killed, `77/77` compiler regression tests PASS. DEPLOYMENT HOLD, Step Y and Step Z unchanged. |
| `.fungi` v2 + GIR v2 joint specification | `afe9f07a4` | Joint specification drafted. Design record only. |
| Core-compiler Slices 1–8 (zero-import `.fungi` WASM kernels, 7-stage self-hosted fixpoint) | `0c450f5a1`, `96d60f4d0`, `17e0a4c83`, `adca4b244`, `d4c68839b`, `66f623152`, `3c02f72be` | Compiler kernels migrated to zero-import `.fungi` WASM. TypeScript sources retained. |
| Slices V2-1 to V2-5 | `bc0aeb13f`, `a4aa5345b`, `0f192dd35`, `3e3e6cc2c`, `615902b03`, `1b43477b3` | GIR v2 schema and dual version gate; narrowing and certificates; typed memory handles, copy quarantine and link DAG; post-quantum constant-time and thermal/fuel gates; Cranelift AOT, Verus trampoline and provenance gates. |
| Phase 3 memory custody, Windows OS and SLIDE/lyth-weaver K3 parity | `17a1a1159`, `e3f02d23d` | Zero-import WASM custody and qualification gates; 39-vector Windows OS and cross-project K3 parity harness. Synthetic evidence, not physical custody. |
| Automated mutation-testing module | `1cc60203b` | Zero-import WASM mutation-testing module under `packages/fungi/core/mutation-testing/`. |
| RD-3579 `k3-acl` caller wiring (TODO item 1) | `cc0042acb` | `k3-acl` zero-import WASM gate wired into real memory callers with synthetic inputs. Does not authenticate a real ACL. |
| Owner journal failure paths and durable refusal (TODO items 3–4) | `f210847ad` | Journal create, write, sync, verify and close return explicit outcomes; a recorded refusal blocks reuse across restart through the durable refusal marker. |
| Passive-dispatch coverage and cancellable crypto callback contract | `fcaeb42f8` | Passive-dispatch gaps closed and a cancellable crypto callback contract added in `packages/fungi/core/core-runtime/`. |
| Cross-repo parity and #06 SLIDE Int64 V2-C/V2-F with M01–M20 (TODO items 2b and 5–6) | `725ee36d3` | Zero-import cross-repo parity harness. Signed Int64 minimum remainder hold and full production parity remain as recorded in the evidence register. |
| 2a termination and branch-exit proofs (TODO item 2a) | `c4f3d2f5e` | Termination and branch-exit proofs in `core-compiler`; 27/27 zero-import WASM checks. |
| Host-integration qualification | `61446daae` | Host-integration harnesses for gpu-governance, runtime-invariants and compute-pacing; live RTX 2060 observation 45 °C, 2155/6144 MiB, 35 W. One host observation, not production qualification. |
| Unified atomic page-rounded allocation ownership (TODO items 3–4) | `7d3302763` | Trusted atomic page-rounded accounting bound to `(epoch, allocationId, generation)`. |
| Stage 0 Decision 3 `@galerina/fungi-schemas` | `6e8c7031b` | Zero-import Fungi-derived schemas covering 27/27 tracked `.d.ts` files. 0 `.d.ts` files deleted; deletion awaits owner sign-off. |
| Slice 1, RD-3976 WAL crash recovery and RD-3979 SHA-256 hash-chained owner journal | `1b8bb9b7d` | `owner_journal.wasm` `2,355` B, `0` imports; `307` pass ×2; `20/20` mutants killed. |
| Slice 2, RD-3978 monotonic fencing tokens and RD-3980 idempotency keys and double-refund denial | `c4d7de3c1` | `unified-allocation-ownership.fungi` `22` flows; `unified_allocation_ownership.wasm` `2,888` B, `0` imports; `53/53` owner tests ×2; `38/38` mutants killed. |
| Slice 3, RD-3986 runtime secret zeroization | `b50ed5540` | `secret-zeroization.fungi` `16` flows; `secret_zeroization.wasm` `1,915` B, `0` imports; `28/28` Slices 1–3 tests ×2; `16/16` mutants killed. |
| Slice 4, RD-3977 2PC in-doubt refusal gates | `292e2bd41` | `two-phase-commit.fungi` `24` flows; `two_phase_commit.wasm` `3,024` B, `0` imports; `39/39` Slices 1–4 tests ×2; `26/26` mutants killed. |
| Slice 5, RD-3981 deterministic property-based testing with shrinking and cross-slice K3 verification | `6a826f448` | `packages/fungi/core/mutation-testing/src/property-testing.fungi` `9` flows; `property_testing.wasm` `1,334` B, `0` imports; `20/20` sequential tests ×2; `30/30` mutation kills. |
| Slice 6, AutoPrize pre-benchmark numerical-error, formal-verification, compiler-engineering and memory-alignment rejection rules | `7b5ae719a` | `packages/fungi/core/core-compiler/src/compiler_autoprize_policy.fungi` `40` flows, `compiler_autoprize_policy.wasm` `3,957` B, `0` imports, `54/54` sequential `core-compiler` tests ×2, `37/37` mutation kills; related R&D: RD-1119, RD-1122, RD-1126, RD-3998. |
| Slice 7, FrontierOR OptArgus modelling-error detection and benchmark anti-overfitting gates | `8fa83d6ef` | `packages/fungi/core/core-compiler/src/compiler_optargus_policy.fungi` `22` flows, `compiler_optargus_policy.wasm` `2,564` B, `0` imports, `68/68` sequential `core-compiler` tests ×2, `40/40` mutation kills; source checklists arXiv 2605.11738 and arXiv 1705.06058. |
| Slice 8, AutoPrize and OptArgus admission in the compiler pipeline | `baa1474e1` | AutoPrize and OptArgus admission wired into `packages/fungi/core/core-compiler/host/pipeline.mjs` (`runCompilerAdmission`, `runCompilerBenchmark`, `releaseCompilerClaim`), bound to the same source and artifact hashes. `packages/fungi/core/core-compiler/src/compiler_admission_policy.fungi` `6` flows, `compiler_admission_policy.wasm` `411` B, `0` imports, `77/77` sequential `core-compiler` tests ×2, `37/37` Slice 8 mutation kills. |
| Slice 9, RD-3579 real-caller authority verification (TODO item 1) | `f74140012` | RD-3579 final authority gate enforced by `packages/fungi/memory/host/governed-memory.mjs` (`canAccessWithAclK3`, `accessWithAcl`) and `packages/fungi/memory/host/phase3-custody-gates.mjs` (`evaluateProtectedInputWithAclRD3579`), with fresh policy verification on every call. `packages/fungi/memory/src/k3-acl-final-authority.fungi` `4` flows, `k3_acl_final_authority.wasm` `467` B, `0` imports, `113/113` sequential related tests ×2, `53/53` mutation kills (26 policy, 27 host). |
| Slice 10, termination for every logic path (TODO item 2a) | `6ee2b4221` | Slice 10 (`6ee2b4221`) extends `packages/fungi/core/core-compiler/src/compiler_termination_branch_policy.fungi` and `packages/fungi/core/core-compiler/host/termination-branch-proof.mjs` to verify straight-line work, short circuits, calls, loops, direct and mutual recursion, waits, retries, state changes, cleanup and recovery. Each admitted path records a bound, a responsible caller and one declared terminal outcome. `proveSourceLogicPaths` derives records for straight-line work, short circuits, calls, loops and recursion, including Golden 008; waits, retries, state changes, cleanup and recovery are supplied as explicit path descriptors. `executeLogicPath` enforces the bounds at runtime. `48` `.fungi` flows, `compiler_termination_branch_policy.wasm` `4,255` B, `0` imports, `90/90` sequential `core-compiler` tests ×2, `55/55` Slice 10 mutation kills (33 policy, 22 host). Bounded to these descriptors and the supported source constructs. Whole-language extraction and preservation of every logic path after lowering remain open. The runtime cannot interrupt a synchronous callback that does not return control. State-change proofs require an acyclic graph. |
| Slice 11, branch exits at source and after lowering (TODO item 2a) | `e87337f2e` | Slice 11 (`e87337f2e`) adds `packages/fungi/core/core-compiler/host/branch-exit-lowering.mjs`, which verifies branch exits in `.fungi` source and in GIR, WAT and WASM. It checks Boolean `if`, terminal `match` wildcards and the three Verdict `check` arms, rejects missing exits, forbidden conditional chains, permissive defaults and unguarded joins, and binds the lowered artifacts to the source. Golden 001, 003 and 004 pass end to end. `packages/fungi/core/core-compiler/src/compiler_termination_branch_policy.fungi` `62` flows, `compiler_termination_branch_policy.wasm` `5,185` B, `0` imports, `100/100` sequential `core-compiler` tests ×2, `53/53` Slice 11 mutation kills (31 policy, 22 host). Bounded to pure flows over Int, Bool, Verdict and Result<Int,String> with immutable bindings and acyclic calls; unsupported constructs return UNKNOWN. Compiler GIR carries flow metadata, so the verifier attaches a branch-control IR to it. Whole-language coverage remains open. Saved golden-runner evidence was not refreshed. |
| Slice 12, SLIDE V2-C/D compatibility (TODO item 2b) | `9e7482b58`, `d8f56343d` | First divergent values in Galerina `45bc2426a`: (1) V2-C "is admitted as the complete typed graph and executes without the Galerina producer": with the independent fixture and index 2, slot 3 returned 3; at `packages-ts/galerina-core-compiler/src/self-hosted/slide-v2c-runtime.fungi:227`, `executeSLIDEV2CWithAllBudgets` compared it with `-2147483649` and raised `IntegerOverflow`, instead of succeeding with value 8 in 15 steps. (2) V2-C "reads initialized Int32 minimum without reserving an integer sentinel": slot 0 stored `-2147483648`; `packages-ts/galerina-core-compiler/src/self-hosted/slide-v2c-runtime.fungi:77`, `slideV2CRuntimeRead`, returned bare Int `-2147483648`, instead of `Some(-2147483648)`. (3) V2-C "reads V2-A slots as an Option across the full Int32 range": same input; `packages-ts/galerina-core-compiler/src/self-hosted/slide-v2a-runtime.fungi:79`, `slideV2AStoreRead`, returned bare Int `-2147483648`, instead of `Some(-2147483648)`. (4) V2-D "preserves Int32 values and refuses absent or malformed V2-A/C/D slots": the first failure was the same V2-A read at `packages-ts/galerina-core-compiler/src/self-hosted/slide-v2a-runtime.fungi:79`, bare Int `-2147483648` instead of `Some(-2147483648)`; the V2-D reader at `packages-ts/galerina-core-compiler/src/self-hosted/slide-v2d-runtime.fungi:82` used the same bare-Int encoding. (5) V2-D "matches Galerina for success, failure, and every caller budget boundary": with index -1 and default budgets, slot 3 returned 3; at `packages-ts/galerina-core-compiler/src/self-hosted/slide-v2d-runtime.fungi:264`, `executeSLIDEV2DWithAllBudgets` compared it with `-2147483649` and raised `IntegerOverflow`, instead of returning the bounds failure with failure ID 4. `9e7482b58` replaced the sentinel encoding with `Option<Int>` readers. `77e2be487` removed raw execution from the public compiler; Slice 12 preserves that zero-trust passive-public boundary. Slice 12 (`d8f56343d`) adds `packages/fungi/core/core-compiler/host/slide-compat.mjs`, a pinned, fail-closed verifier gated by `packages/fungi/core/core-compiler/src/compiler_slide_compat_policy.fungi` (8 flows, 0 errors, 0 governance warnings). `compiler_slide_compat_policy.wasm` is 560 B, 0 imports, SHA-256 `51538784e951f8eba202abc5139f6ae4077c54804649ffaeadb98feecb9f47f5`, byte-identical across two builds. The verifier passed 56/56 compatibility checks. Sequential `core-compiler` tests plus the passive-public compiler test passed 118/118 twice, with 41/41 targeted mutants killed (27 policy, 14 host). The independent #06 cross-repo parity tests passed 7/7. SLIDE's own unchanged test harness still calls the removed public `compiler.executeFlow`, so running that harness directly fails 7 of its 12 tests. Updating SLIDE's own test harness awaits Phillip's explicit permission since SLIDE is read-only. The signed Int64 minimum remainder hold for #06 remains open. |
| Slice 13, close the host failure paths (TODO items 3–4) | `6fd76e179a59a3102708e4c65fb67c87ad897f06` | `packages/fungi/memory/host/owner.mjs` writes a durable write-ahead intent before journal operations and retains it across refusal or interruption. `packages/fungi/memory/src/owner-host-failure-gate.fungi` has 9 flows and passes strict type and governance checks. `packages/fungi/memory/wasm/owner_host_failure_gate.wasm` is 993 B, 0 imports, SHA-256 `e07093efd8c089a4b34ca97d33a886b02939befe314f51d0c646575cc35a3fd7`, byte-identical across two builds. Sequential targeted tests passed 117/117 in run 1 and 117/117 in run 2. The full owner suite passed 347 tests, with 0 failures and 1 skip, excluding the known `golden-control-execution.test.mjs` failure. Targeted mutation tests killed 50/50 mutants (28 host, 22 policy). |
| Slice 14, own the allocation from reservation to release (TODO items 3–4) | `c3ab3019e08171d5159082257089f06643fdf940` | Slice 14 owns allocations from reservation to release through the durable ledger in `packages/fungi/memory/host/allocation-lifecycle.mjs`, integrated with `packages/fungi/memory/host/owner.mjs`, `packages/fungi/memory/host/governed-memory.mjs` and `packages/fungi/memory/host/unified-allocation-ownership.mjs`. Worker binding intent is recorded durably before the worker is called. `packages/fungi/memory/src/allocation-lifecycle-gate.fungi` has 12 flows and passes strict type and governance checks. `packages/fungi/memory/wasm/allocation_lifecycle_gate.wasm` is 1,946 B, 0 imports, SHA-256 `89a3071f27402bc4860928e71b7787506404d36e9b684d3e631ecf6a7dfdc37d`, byte-identical across two builds. Targeted sequential tests passed 187/187 ×2. The full owner suite (41 files) recorded 374 passed, 0 failed and 1 skipped out of 375, excluding the known `golden-control-execution.test.mjs` failure. Targeted mutation tests killed 58/58 mutants (34 host, 24 policy). Bounded synthetic evidence only; does not establish production host qualification or physical copy custody. |
| Slice 15, prove behavioural closure (TODO items 5–6) | `f025b473532f70fdeba94e3df3b4de8ac49d7977` | Slice 15 reconciles M01–M20 in both the standalone lifecycle module and the linked owner module against independent reference expectations (4,906 comparisons), plus widths (1,368), trit decoding (516) and copy custody (337), through `packages/fungi/memory/host/behavioural-closure.mjs`. Read-only #13 checks against SLIDE and lyth-weaver recorded 2,149 comparisons with no mismatches; 153 Int64 profile differences are recorded separately, and full external lifecycle parity remains unknown. `packages/fungi/memory/src/behavioural-closure-gate.fungi` has 13 flows and passes strict type and governance checks. `packages/fungi/memory/wasm/behavioural_closure_gate.wasm` is 1,302 B, 0 imports, SHA-256 `4a7a710891ca71bc0d02dac99aa64f88b3c5ee4bb7e94da1c5df98aeeeccfcd0`, byte-identical across two builds. The Rust secret arena now enforces a process-wide page-rounded reservation cap and retains charges until cleanup succeeds. The greeting test uses the moved package and isolates missing-key and registry cases without changing signing material. Historical pins are retained. Windows still refuses files without verified ownership, while the POSIX host assertions run in Ubuntu WSL2. Targeted sequential tests: 68 passed, 0 failed and 1 existing TODO, twice. Full owner suite (43 files): 387 passed, 0 failed and 1 skipped, excluding the known `golden-control-execution.test.mjs` failure. Targeted mutation tests killed 71/71 mutants (20 host, 51 policy). Ubuntu WSL2 Rust tests: 6/6 secret arena integration tests passed, including previously ignored tests; the library recorded 247 passed and 9 ignored, and 7 additional live secret arena library tests passed when run explicitly. Bounded synthetic engineering evidence only. The greeting signature provenance, physical erase and copy custody, long-lived retention, independent journal anchoring and epoch issuance, remaining caller migration, full cross-repository parity and the exact-candidate review remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged. |

### New direct-value R&D follow-ups (ZTF-Knowledge-Bases 2026-12-26 combined R&D report, commit `95754d4a8`)

The combined report's applicability assessment is NON_AUTHORIZING. RD-3976, RD-3979, RD-3978, RD-3980, RD-3986, RD-3977 and RD-3981 are reproduced by Slices 1–5 as bounded engineering evidence (see the milestone table above). The AutoPrize and FrontierOR items are reproduced by Slices 6 and 7 as bounded engineering evidence; the wider combined R&D report remains K3 `0` (UNKNOWN). None of these items authorizes deployment, Step Y or Step Z.

- [ ] **RD-3998 AutoPrize:** retain the rounding witness as a regression check against direct multiplication, and run separate layout, alignment, scratch-padding and prefetch experiments with fresh paired runs before changing the default. Slice 18 (`5794967f4183bde26204653b1a16c93584f2b955`) adds the RD-3998 rounding-witness regression and isolated paired AutoPrize experiments in `packages/fungi/core/autoprize-experiments/`. The witness compares binary32 Winograd multiplication with direct multiplication. Separate layout, alignment, scratch-padding and software look-ahead experiments each run initial and confirmation stages of 16 fresh pairs with alternating order. The package always retains the baseline default. `packages/fungi/core/autoprize-experiments/wasm/autoprize_experiments.wasm` is 2613 B, 0 imports, SHA-256 `cf9c846c64e382d1f7c8f896a0ecff78dcb5bca606e624a10dad7f05bf71a56e`, valid WASM and byte-identical across two builds; its 18 flows pass strict type and governance checks. Targeted sequential tests passed 16/16 twice. The passive mutation runner killed 59/59 behavioural mutants, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the experiments use small JavaScript matrices in one process, alignment is relative to the allocated buffer, and the look-ahead experiment is not a hardware prefetch instruction. Short Windows runs can report zero thread CPU time, which withholds approval. No performance or production claim is made. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.
- [ ] **RD-3999 FrontierOR:** use archived answers only for post-run diagnosis, never as solver input, and test checkpoint recovery under live worker interruption, accepting only complete checkpoints verified before the deadline. Slice 17 (`27cc5507ac712d0095e2903abbd7dd30f2f0d2e6`) adds RD-3999 solver input isolation and checkpoint recovery in `packages/fungi/core/solver-recovery/`. Archived answers are denied as solver input and are loaded only for diagnosis after the run closes. The supervisor independently verifies bounded checkpoint solutions and admits them only before the deadline; after a live worker interruption it releases the last admitted feasible checkpoint. `packages/fungi/core/solver-recovery/wasm/solver_recovery.wasm` is 695 B, 0 imports, SHA-256 `bbc0fd4404599c4b2b307864abc13b06fe5982416e53415f31e2fd69721e4ee0`, valid WASM and byte-identical across two builds; its 10 flows pass strict type and governance checks. Targeted sequential tests passed 15/15 twice. The passive mutation runner killed 56/56 behavioural mutants, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence for the included selection problem only; the worker is not an operating-system sandbox, provenance labels are supplied by the trusted caller, and no optimality or production claim is made. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **Relational difference-constraint certificates (Rattle-derived P1):** Slice 19 (`228b014f22a65e297f3a4b86179dd4ab53006d39`) adds a bounded integer difference-constraint solver and an independent certificate checker in `packages/fungi/core/relational-proof/`. The checker verifies entailment paths, counterexamples and inconsistent assumptions, including integer branch conditions, and always retains runtime guards. `packages/fungi/core/relational-proof/wasm/relational_proof.wasm` is 1572 B, 0 imports, SHA-256 `c52946c138f94d285c23ec3600be14165a39d6ef10fe06473b530f835a112b41`, valid WASM and byte-identical across two builds; its 16 flows pass strict type and governance checks. Targeted sequential tests passed 15/15 twice. The passive mutation runner killed 81/81 behavioural mutants using 119 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: support is limited to 16 variables and bounded difference constraints, and the package is not wired into the compiler pipeline. General relational solving and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **Symbolic loop-induction certificates (Rattle-derived P1):** Slice 20 (`75130ae1ea65e4ff93a6314b2d4a0bc66e4507bb`) adds symbolic induction certificates for ascending and descending array loops in `packages/fungi/core/loop-induction/`. The checker independently verifies index intervals, offset array accesses, iteration budgets, and evidence that the index and array length are otherwise unchanged, and always retains runtime guards. `packages/fungi/core/loop-induction/wasm/loop_induction.wasm` is 2169 B, 0 imports, SHA-256 `213dcecfc47f7f1d33966588a42a68a4b80107d51aa7b2bcad2fc8efec938681`, valid WASM and byte-identical across two builds; its 21 flows pass strict type and governance checks. Targeted sequential tests passed 17/17 twice. The passive mutation runner killed 73/73 behavioural mutants using 206 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts a caller-supplied loop description with bounded integer intervals and is not wired into the compiler pipeline. Extracting loops and stability evidence from source and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **Congruence-closure certificates (Rattle-derived P1):** Slice 21 (`e5413e269dbdc503daaacc7279c2cd2f2bdf47ad`) adds congruence-closure certificates across immutable `let` bindings and pure flows in `packages/fungi/core/congruence-closure/`. The checker independently verifies equality proofs, counterexample models, and inconsistent assumptions, and always retains runtime guards. `packages/fungi/core/congruence-closure/wasm/congruence_closure.wasm` is 1680 B, 0 imports, SHA-256 `f8f75c1b9a2116a592507fb3e3ea06cf3327f404805ab68e2e45d407de01e657`, valid WASM and byte-identical across two builds; its 26 flows pass strict type and governance checks. Targeted sequential tests passed 19/19 twice. The passive mutation runner killed 65/65 behavioural mutants using 183 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts a caller-supplied term graph of at most 32 terms and is not wired into the compiler pipeline. Extracting terms and purity evidence from source and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **Branch-sensitive interval narrowing certificates (Rattle-derived P1):** Slice 22 (`4347922af3b3614029466811d3faf67f284c7c86`) adds branch-sensitive interval narrowing certificates for signed 32-bit integers in `packages/fungi/core/branch-narrowing/`. The checker independently verifies narrowing on true and false branches, joins between reachable branch paths, safety obligations, counterexamples, and unreachable paths, and always retains runtime guards. `packages/fungi/core/branch-narrowing/wasm/branch_narrowing.wasm` is 3112 B, 0 imports, SHA-256 `12612d3d7f7031a5e7db5a3cc38d00e347d9c505383eba2ead15c06f85715b20`, valid WASM and byte-identical across two builds; its 26 flows pass strict type and governance checks. Targeted sequential tests passed 18/18 twice. The passive mutation runner killed 86/86 behavioural mutants using 240 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts caller-supplied branch paths of at most 16 variables and is not wired into the compiler pipeline. Extracting branch conditions and immutability evidence from source and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **General linear integer constraint certificates (Rattle-derived P1):** Slice 23 (`bd6efe763e2824821002627e4d403a72144c5379`) adds general linear integer constraint certificates in `packages/fungi/core/linear-proof/`. The checker independently verifies nonnegative linear combinations, multi-step integer tightening, equality goals, counterexamples, and inconsistent assumptions, and always retains runtime guards. `packages/fungi/core/linear-proof/wasm/linear_proof.wasm` is 2203 B, 0 imports, SHA-256 `66565cb5777a0d7147e3617761d594ac4874a6b27a2f00ef37a3eae8c065a00d`, valid WASM and byte-identical across two builds; its 21 flows pass strict type and governance checks. Targeted sequential tests passed 17/17 twice. The passive mutation runner killed 58/58 behavioural mutants using 123 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts caller-supplied problems of at most 8 variables and 16 constraints and is not wired into the compiler pipeline. The untrusted solver is incomplete, and extracting constraints from source and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **Untrusted heuristic and verified CPU gate (Rattle-derived P1):** Slice 24 (`3582561c2a16a9d3c93c5809241a741e69d27944`) adds independent CPU verification of untrusted heuristic search and compute results in `packages/fungi/core/heuristic-gate/`. The checker verifies stable sorting, first-minimum search and every cell of exact integer matrix products, binds each output bundle to a fresh challenge, and always retains runtime guards. `packages/fungi/core/heuristic-gate/wasm/heuristic_gate.wasm` is 1582 B, 0 imports, SHA-256 `80d12226da969579f4696a7a023997c1bff69c88e60b63b6352e3e3c8f65680c`, valid WASM and byte-identical across two builds; its 17 flows pass strict type and governance checks. Targeted sequential tests passed 16/16 twice. The passive mutation runner killed 98/98 behavioural mutants using 64 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts bounded caller-supplied problems and is not wired into the compiler pipeline. Process-isolated workers, real hardware capability detection and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **Proof-carrying guard certificates (Rattle-derived P1):** Slice 25 (`0896f55b21ee301f9a8b1de32aa80c15348d0e02`) adds proof-carrying certificates for `ensure`, array bounds and signed 32-bit overflow guards in `packages/fungi/core/guard-proof/`. The checker independently verifies interval certificates and concrete counterexamples for bounded straight-line programs and always retains runtime guards. `packages/fungi/core/guard-proof/wasm/guard_proof.wasm` is 2663 B, 0 imports, SHA-256 `30ed92945f2aa0d5fef4cefe0ee744025f1ca28e2ffab4adbc0ef56ca3aa5a1e`, valid WASM and byte-identical across two builds; its 26 flows pass strict type and governance checks. Targeted sequential tests passed 16/16 twice. The passive mutation runner killed 105/105 behavioural mutants using 254 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts caller-supplied programs of at most 8 inputs and 32 nodes and is not wired into the compiler pipeline. Extracting programs from source, reference-twin and cross-repository verification, and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **Prefix-selected checks and witness diagnostics (Rattle-derived P2):** Slice 26 (`a22487c7e6fc27f3697e6e6c8b5c86bb8678309a`) adds prefix-selected flow checks and minimal witness diagnostics in `packages/fungi/core/witness-diagnostics/`. The checker verifies the selected flows and their transitive dependencies, and reports only the missing interval, taint and capability facts for UNKNOWN obligations together with `require` or `ensure` stubs, while always retaining runtime guards. `packages/fungi/core/witness-diagnostics/wasm/witness_diagnostics.wasm` is 1585 B, 0 imports, SHA-256 `85b48be9941a88a471b3f6b61512a74ec05c90414e81f593d095f20735300c69`, valid WASM and byte-identical across two builds; its 21 flows pass strict type and governance checks. Targeted sequential tests passed 17/17 twice. The passive mutation runner killed 79/79 behavioural mutants using 69 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts bounded caller-supplied problems and has its own local command, but is not wired into the main compiler CLI. Extracting problems from source and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **GIR scalar replacement (Rattle-derived P2):** Slice 27 (`80570e70b97f579347e1d0253d624a9f0cfd9ef3`) adds verified GIR scalar replacement in `packages/fungi/core/scalar-replacement/`. The checker independently verifies the promotion of small non-escaping records into scalar locals, alias-aware field reads and writes, record releases and the complete lowering, while retaining heap records that escape or lack promotion evidence and always retaining runtime guards. `packages/fungi/core/scalar-replacement/wasm/scalar_replacement.wasm` is 1736 B, 0 imports, SHA-256 `a19a114d69c76524c643c6486098cffaf81d4d5e596cb17cc052ae7d2803430a`, valid WASM and byte-identical across two builds; its 17 flows pass strict type and governance checks. Targeted sequential tests passed 16/16 twice. The passive mutation runner killed 74/74 behavioural mutants using 58 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts bounded caller-supplied straight-line programs of at most 32 nodes and is not wired into the compiler pipeline. Extracting programs from compiler GIR and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **Dense K3/enum br_table lowering (Rattle-derived P2):** Slice 28 (`22b2528dd89131d2b9910bd5afc7ced04b33687f`) adds verified dense `br_table` lowering for K3 and enum matches in `packages/fungi/core/dense-switch/`. The checker independently verifies dense tables, default exits and terminal K3 results, retains linear comparisons for sparse matches or matches without optimization evidence, and always retains runtime guards; the host emits a standalone WASM module from the verified lowering. `packages/fungi/core/dense-switch/wasm/dense_switch.wasm` is 1505 B, 0 imports, SHA-256 `e0cfdc16ccffaaa7e09b6ecc4dc98b456ccb40377d202baaf90a5b97875b1146`, valid WASM and byte-identical across two builds; its 18 flows pass strict type and governance checks. Targeted sequential tests passed 16/16 twice. The passive mutation runner killed 82/82 behavioural mutants using 90 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts 1 to 8 caller-supplied matches and is not wired into the compiler pipeline. Extracting matches from compiler GIR and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **Reusable flat SoA scratch pools (Rattle-derived P2):** Slice 29 (`1cb26882fec32f7ee0822b21add2ccca6ba2d576`) adds verified reusable flat SoA scratch pools in `packages/fungi/core/soa-scratch/`. The checker independently verifies aligned column layouts, deterministic first-fit placement, private worker storage, lease lifetimes and generations, typed reads and writes, and clearing on release, while requiring fresh cells when reuse evidence is unknown or denied and always retaining runtime guards. `packages/fungi/core/soa-scratch/wasm/soa_scratch.wasm` is 1799 B, 0 imports, SHA-256 `ba0b6590fd03ceb3a74e43b2dea5b17a668d2d045abbb637ca04f78c43e7150c`, valid WASM and byte-identical across two builds; its 22 flows pass strict type and governance checks. Targeted sequential tests passed 16/16 twice. The passive mutation runner killed 120/120 behavioural mutants using 113 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts 1 to 16 caller-supplied leases across at most 4 workers and is not wired into the compiler pipeline. Extracting scratch lifetimes from compiler GIR and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **Export fingerprints for incremental builds (Rattle-derived P2):** Slice 30 (`66879e326ace19c9724f3d5c7ca567b43b8ffc7c`) adds verified export fingerprints for incremental builds in `packages/fungi/core/export-fingerprint/`. The checker independently verifies per-consumer SHA-256 fingerprints of exported flow signatures, inlineable pure bodies and their relevant dependencies, together with cached artifact digests, compiler identity and policy version, while always retaining runtime guards. `packages/fungi/core/export-fingerprint/wasm/export_fingerprint.wasm` is 1211 B, 0 imports, SHA-256 `fa79dc9768e7455328c671d538bf526dc86f863463bb454bdc55a11f2072da02`, valid WASM and byte-identical across two builds; its 17 flows pass strict type and governance checks. Targeted sequential tests passed 18/18 twice. The passive mutation runner killed 160/160 behavioural mutants using 99 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts caller-supplied metadata for 1 to 16 flows per snapshot and 1 to 16 consumers and is not wired into the compiler pipeline. Extracting export metadata from compiler snapshots and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **Reference-twin differential conformance testing (Rattle-derived P3):** Slice 31 (`dc1cf1871043a03a2b1f4829f669175604629b3d`) adds verified reference-twin differential conformance testing in `packages/fungi/core/reference-twin/`. The checker independently verifies executions of a reference program and a candidate program under one shared contract, comparing returned values and overflow, ensure, bounds and K3 selection failures, and reports the first verified counterexample, while always retaining runtime guards. `packages/fungi/core/reference-twin/wasm/reference_twin.wasm` is 2780 B, 0 imports, SHA-256 `aa1960b8da6f9e240761a7001cd34cf779f18f58b2670d25600b74a84e495a9e`, valid WASM and byte-identical across two builds; its 24 flows pass strict type and governance checks. Targeted sequential tests passed 19/19 twice. The passive mutation runner killed 143/143 behavioural mutants using 90 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts caller-supplied programs with 1 to 4 inputs and at most 32 nodes per program, checks at most 256 cases, and is not wired into the compiler pipeline. Sampled agreement remains UNKNOWN. Extracting programs from source, cross-repository verification and compiler integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **Verified two-bitplane K3 lowering (passive GPU-shaping):** Slice 32 (`dddf053b7abd802f912e85bda2147e388299de7f`) adds verified two-bitplane K3 lowering for the passive GPU-shaping layer in `packages/fungi/core/k3-bitplane/`. The checker independently verifies internal and canonical wire K3 encodings, meet, join and negation, 16-byte-aligned flat bitplane layouts, zero padding and `lockstep-pure` loop tags, while retaining scalar execution for ineligible loops and always retaining runtime guards; the host emits and checks a zero-import WASM SIMD kernel. `packages/fungi/core/k3-bitplane/wasm/k3_bitplane.wasm` is 2079 B, 0 imports, SHA-256 `41eae86fcee32180860d052bab3586ac1971bc7ad7ddae86ed15b950d3631e34`, valid WASM and byte-identical across two builds; its 21 flows pass strict type and governance checks. Targeted sequential tests passed 17/17 twice. The passive mutation runner killed 84/84 behavioural mutants using 55 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts caller-supplied loops of 1 to 256 lanes and is not wired into the compiler pipeline, SLIDE or a GPU backend. Extracting loops from compiler GIR, deriving loop evidence in the compiler, and SIMD and GPU backend integration remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **Verified WGSL backend (Phase 23):** Slice 33 (`0ab01dc23e5b686dfc94b9a5d4af3b4e67e0349f`) adds verified WGSL lowering and passive routing for Phase 23 in `packages/fungi/core/wgsl-backend/`. The checker independently verifies hash-pinned WGSL for parallel K3 and bounded integer matrix kernels, buffer bindings and dispatch dimensions, and routes through the pinned `passive_offload.wasm` to Tier 2 or retains CPU execution; a separate CPU check verifies every returned output, while always retaining runtime guards. `packages/fungi/core/wgsl-backend/wasm/wgsl_backend.wasm` is 2701 B, 0 imports, SHA-256 `3c1e53c999f591e1a32ba3800698d5a160583fd15fef5a42d47bde821decce0e`, valid WASM and byte-identical across two builds; its 25 flows pass strict type and governance checks. Targeted sequential tests passed 17/17 twice. The passive mutation runner killed 228/228 behavioural mutants using 170 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: the checker accepts caller-supplied kernels and is not wired into the compiler pipeline, SLIDE or a WebGPU runtime. Extracting kernels from compiler GIR and executing them on WebGPU remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **Verified compiler kernel extraction:** Slice 34 (`b575062efed27cbcc5ce9cb5bd85dadc44d7b745`) adds verified extraction of parallel kernels from the compiler into language-neutral GIR v2 in `packages/fungi/core/gir-kernel-extract/`. The package compiles the supplied `.fungi` source, derives purity and data-protection evidence from compiler GIR and the syntax tree, and independently verifies the extracted kernel; recognized K3 kernels can be passed to the WGSL backend with that derived evidence. `packages/fungi/core/gir-kernel-extract/wasm/gir_kernel_extract.wasm` is 1928 B, 0 imports, SHA-256 `def2b7fc91511d396272ba29f987ceca2ff4f21a2ff15aae1649b05bc59ab89a`, valid WASM and byte-identical across two builds; its 18 flows pass strict type and governance checks. Targeted sequential tests passed 19/19 twice. The passive mutation runner killed 67/67 behavioural mutants using 234 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded synthetic engineering evidence only: this is an opt-in consumer for a bounded subset of pure integer flows and does not change the default compiler pipeline. General integer and matrix WGSL extraction, SIMD integration, SLIDE integration and WebGPU execution remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **Verified GIR contract metadata:** Slice 35 (`571c9035baba605ac4f2e1a1ea688dfd02c3315a`) fixes compiler GIR contract metadata in `packages/fungi/core/core-compiler/host/gir.mjs` using `packages/fungi/core/gir-contract-metadata/`. The compiler previously recognized only legacy contract entries and omitted privacy, secrets, audit, limits and effect counts declared in the current syntax. GIR v1 and its GIR v2 upgrade now preserve this metadata, and a separate checker verifies both versions against the syntax tree; kernel extraction retains its syntax-tree checks. `packages/fungi/core/gir-contract-metadata/wasm/gir_contract_metadata.wasm` is 1097 B, 0 imports, SHA-256 `8a6e69b97facd6b82d8629a1f3df13d11ffcbabf005750ae2aaec018797bf31e`, valid WASM and byte-identical across two builds; its 8 flows pass strict type and governance checks. Sequential tests across the new package, core-compiler and gir-kernel-extract passed 147/147 twice. The passive mutation runner killed 61/61 behavioural mutants using 250 behavioural assertions, with 1 declared equivalent mutant reported separately. The legacy TypeScript GIR emitter is unchanged. Reusable contract-set resolution and the WASM trap for local bindings inside branches remain open. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Branch-local bindings in WASM:** Slice 36 (`4aa736daf4ee6fd510bc014c2253bbace3e69fae`) fixes WASM lowering of local bindings inside `if`/`else` branches and nested conditional returns using `packages/fungi/core/branch-local-lowering/`, connected to the existing WAT emitter. The compiler now refuses references to branch-local bindings outside their lexical scope. `packages/fungi/core/branch-local-lowering/wasm/branch_local_lowering.wasm` is 386 B, 0 imports, SHA-256 `c7d3fdd200a7401c7ee8ae8355c66daf24e19db34fe5b1b0530547ec458b07b8`, valid WASM and byte-identical across two builds; its 5 flows pass strict type and governance checks. WAT emitted for all 538 previously tracked `.fungi` files under `packages/fungi` is unchanged. Sequential tests ran twice: 210 of 212 passed in each run, including all 22 new package tests; the two failures are unrelated direct expression-emission tests in `wat-phase25-arithmetic.test.mjs`. The passive mutation runner killed 27/27 behavioural mutants using 67 behavioural assertions, with 1 declared equivalent mutant reported separately. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified reusable contract sets:** Slice 37 (`b22bf5d321a893921fe89b17cf5e1549bb6805f9`) resolves reusable contract sets into GIR using `packages/fungi/core/gir-contract-sets/`, connected to `packages/fungi/core/core-compiler/host/gir.mjs`. GIR v1 and GIR v2 now preserve inherited audit, rule and event restrictions without adding effects or authority. The compiler pipeline returns a diagnostic and withholds GIR and WASM when a reference is missing, ambiguous or unsupported, and the parser rejects unrecognized content inside contract sets. `packages/fungi/core/gir-contract-sets/wasm/gir_contract_sets.wasm` is 536 B, 0 imports, SHA-256 `ebc7a325a6093c5029dc365b296b0eaa037fcef7ab71d97a16d35f4747cb7c0e`, valid WASM and byte-identical across two builds; its 5 flows pass strict type and governance checks. Sequential tests across the new package, gir-contract-metadata, core-compiler and gir-kernel-extract passed 163/163 twice. The passive mutation runner killed 69/69 behavioural mutants using 142 behavioural assertions, with 1 declared equivalent mutant reported separately. GIR stores inherited restrictions as summary flags; carrying the full content of inherited contract sets in canonical GIR v2 remains open. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified full GIR contract content:** Slice 38 (`14a848e34f8d49d79ae313a293477612e0ba12e7`) carries the full content of direct and inherited contracts in canonical GIR v2 using `packages/fungi/core/gir-contract-content/`, connected to `packages/fungi/core/core-compiler/host/gir.mjs` and `packages/fungi/core/core-compiler/host/gir-v2.mjs`. Each contracted flow now records `contractContent`, preserving parsed contract nodes, conformance bindings, type structures and resolved contract sets alongside the existing summary flags. The GIR v2 upgrade checks preservation, and kernel extraction verifies the content and summary flags against the compiler syntax tree. `packages/fungi/core/gir-contract-content/wasm/gir_contract_content.wasm` is 496 B, 0 imports, SHA-256 `d0dbb4a47be16b147a90302e2797e2267959e46160b026a5fcfffdb6cc9f6a5c`, valid WASM and byte-identical across two builds; its 5 flows pass strict type and governance checks. Sequential tests across the new package, gir-contract-sets, gir-contract-metadata, core-compiler and gir-kernel-extract passed 179/179 twice. The passive mutation runner killed 54/54 behavioural mutants using 138 behavioural assertions, with 1 declared equivalent mutant reported separately. The parser still stores dotted audit requirements such as `require audit.write` as `require:audit...write`; normalizing that parser representation remains open. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified contract requirement parsing:** Slice 39 (`cb992320694503efb12e08222c89c698fc4ad336`) fixes contract requirement parsing using `packages/fungi/core/contract-requirements/`, connected to `packages/fungi/core/core-compiler/host/parser.mjs`. Direct contracts, inherited contract sets and nested request `params` blocks now store `require audit.write` as `require:audit.write`. Empty or malformed requirements produce `FUNGI-CONTRACT-022`, and the compiler pipeline withholds GIR and WASM. `packages/fungi/core/contract-requirements/wasm/contract_requirements.wasm` is 469 B, 0 imports, SHA-256 `925dd72186cee8b4a68929541b7ebd41d4ff5d6904407a1cbc4ff7d15c6c1add`, valid WASM and byte-identical across two builds; its 4 flows pass strict type and governance checks. Sequential tests across the new package, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler and gir-kernel-extract passed 190/190 twice. The passive mutation runner killed 56/56 behavioural mutants using 109 behavioural assertions, with 1 declared equivalent mutant reported separately. Request `params` blocks still discard typed declarations that do not use `require`; preserving or refusing those declarations remains open. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified request parameter preservation:** Slice 40 (`642abfe04b84437ae8462847ea8d01ceaed51e83`) preserves typed request parameters using `packages/fungi/core/request-parameters/`, connected to `packages/fungi/core/core-compiler/host/parser.mjs`. Request `params` blocks retain existing `require` clauses and store declarations such as `id: unsafe String`, including security labels, in `flow.contractContent` for GIR v1 and v2. Contract metadata marks labeled parameters as sensitive or private. Unrecognized, duplicate or malformed content produces `FUNGI-CONTRACT-023`, and the compiler pipeline withholds GIR and WASM. Contract sets continue to refuse request sections, and kernel extraction continues to refuse contracts containing request parameters. `packages/fungi/core/request-parameters/wasm/request_parameters.wasm` is 777 B, 0 imports, SHA-256 `9a3eeaa608894048dc5b198e53652ce246e2d686c437408b2b1b5a36c08ffe56`, valid WASM and byte-identical across two builds; its 5 flows pass strict type and governance checks. Sequential tests across the new package, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler and gir-kernel-extract passed 202/202 twice. The passive mutation runner killed 108/108 behavioural mutants using 119 assertions, with 1 declared equivalent mutant reported separately. Request parameter labels are recorded metadata; runtime validation of incoming requests and propagation of these labels through flow bodies remain open. Response `returns`, `exposes` and `denies` blocks still skip non-identifier tokens. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified response contract preservation:** Slice 41 (`9fc1cc88db929625b7f06f6b1e0ca937a8e066f6`) preserves response and error contract declarations using `packages/fungi/core/response-contract/`, connected to `packages/fungi/core/core-compiler/host/parser.mjs`. `returns`, `exposes` and `denies` declarations retain their full names and their distinct meanings in `flow.contractContent` for GIR v1 and v2. Unrecognized, malformed or conflicting content produces `FUNGI-CONTRACT-024`, and the compiler pipeline withholds GIR and WASM. Contract sets continue to refuse response and errors sections, and kernel extraction continues to refuse contracts containing these sections. `packages/fungi/core/response-contract/wasm/response_contract.wasm` is 594 B, 0 imports, SHA-256 `66fe2fc5de78e0b026c636e9875c8e9045d650b7305542de066f4482f4b8ec10`, valid WASM and byte-identical across two builds; its 6 flows pass strict type and governance checks. Sequential tests across the new package, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler and gir-kernel-extract passed 214/214 twice. The passive mutation runner killed 79/79 behavioural mutants using 50 assertions, with 1 declared equivalent mutant reported separately. Enforcement of response denial rules against flow bodies in the native compiler remains open. Model `constraints` blocks and generic nested contract blocks still skip some tokens. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified response denial enforcement:** Slice 42 (`439cf0efa8743187ced70531571a1ef2fbaf01e7`) enforces denied response fields using `packages/fungi/core/response-denial/`, connected to `packages/fungi/core/core-compiler/host/pipeline.mjs` and `packages/fungi/core/core-compiler/host/gir.mjs`. Returning or constructing a response with a field denied by `contract.response.denies` produces `FUNGI-GOV-003`, including through local aliases, conditional branches, matches and loops. Flows with denied fields that cannot be verified are also refused, and the compiler withholds GIR and WASM. `packages/fungi/core/response-denial/wasm/response_denial.wasm` is 433 B, 0 imports, SHA-256 `4195ea050959decfc3938a37329e99388b284788dd0781544868a8b499c07634`, valid WASM and byte-identical across two builds; its 5 flows pass strict type and governance checks. Sequential tests across the new package, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler and gir-kernel-extract passed 224/224 twice. The passive mutation runner killed 50/50 behavioural mutants using 30 assertions, with 1 declared equivalent mutant reported separately. The analysis is based on field names and does not inspect helper flow bodies; example 470 is now refused because it returns an opaque search result. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Response denial through helpers and renamed fields:** Slice 43 (`391c499fbe7364a323a56c741846492eff604b74`) extends `packages/fungi/core/response-denial/` to analyze local helper flows, including named arguments and `step` calls, and to retain denied data when it is stored in renamed or nested record fields or record updates. Recursive, ambiguous and unverifiable helper calls are refused with `FUNGI-GOV-003`. Projections of external results derived from denied data are denied, and `toString()` and `length()` on whole objects are withheld. `packages/fungi/core/response-denial/wasm/response_denial.wasm` is 611 B, 0 imports, SHA-256 `0385c3264cea799617bb743bf401c508bea82066502bd1dd802899ea708ffe54`, valid WASM and byte-identical across two builds; its 7 flows pass strict type and governance checks. Sequential tests across response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler and gir-kernel-extract passed 228/228 twice. The passive mutation runner killed 66/66 behavioural mutants using 54 assertions, with 1 declared equivalent mutant reported separately. Examples 369 and 469 are now refused under the stricter conversion and external-call rules. Remaining limits: allowed projections from external objects that were not derived from tracked denied data are still treated as safe, method and module calls are treated as external, and `response.exposes` is not enforced as a whitelist. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Response exposure allowlist:** Slice 44 (`5e53fbff0c372ce61e3b450239d1fe65005d4b1e`) enforces `contract.response.exposes` as an allowlist using `packages/fungi/core/response-denial/`. The documentation describes `exposes` and `denies` as controlling which fields leave a flow. A flow that declares `exposes`, including an empty list, must return an explicit record of permitted fields; the existing data-flow analysis follows aliases, helpers, branches and record updates, and unverifiable returns are refused with `FUNGI-GOV-003`. The parser now preserves empty `exposes` declarations. `packages/fungi/core/response-denial/wasm/response_denial.wasm` is 729 B, 0 imports, SHA-256 `797acabb0e52db0aadb03f2411588f1011c6679aa2f63e889aa89e4b7d485bd3`, valid WASM and byte-identical across two builds; its 8 flows pass strict type and governance checks. Sequential tests across response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler and gir-kernel-extract passed 230/230 twice. The passive mutation runner killed 77/77 behavioural mutants using 72 assertions, with 1 declared equivalent mutant reported separately. The allowlist checks output field names; a listed field permits nested content beneath it, subject to existing denial rules. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified nested contract preservation:** Slice 45 (`e52afc70b39ba6f96a943e07f7aec9b67e297fb8`) adds `packages/fungi/core/nested-contract/` so that model `constraints` blocks and generic nested contract blocks no longer silently skip tokens. Named model constraints and identifier-led nested declarations, including generic field types, are preserved in `flow.contractContent` for GIR v1 and v2. Unrecognized or malformed content produces `FUNGI-CONTRACT-025`, and GIR and WASM are withheld. Direct GIR emission and stored contract verification refuse unsupported direct and inherited content, and kernel extraction continues to refuse these contracts. `packages/fungi/core/nested-contract/wasm/nested_contract.wasm` is 423 B, 0 imports, SHA-256 `6f1eddb1722f476226c9e1b993c57656042f5fe54ff833cfd11b3ee745398b7a`, valid WASM and byte-identical across two builds; its 4 flows pass strict type and governance checks. Sequential tests across nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler and gir-kernel-extract passed 238/238 twice. The passive mutation runner killed 31/31 behavioural mutants using 244 assertions. Remaining limits: the outer contract sub-block parser still skips some unrecognized content and is left for the next slice; generic nested declarations are preserved but are not all enforced at runtime. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified contract section content:** Slice 46 (`aba2ee465c3e472848cc2ac60782a3e0f60b1eed`) adds `packages/fungi/core/contract-section-content/` so that the outer loop of `parseContractSubBlock` no longer silently skips unrecognized content. Documented model read/write lists, event emission lists, audit and reports configuration, and multiline privacy field lists are preserved in `flow.contractContent` for GIR v1 and v2. Unrecognized or malformed content produces `FUNGI-CONTRACT-026`, and GIR and WASM are withheld, including for inherited contract sets and direct GIR emission. `packages/fungi/core/contract-section-content/wasm/contract_section_content.wasm` is 272 B, 0 imports, SHA-256 `448901102e11ea888916b8876c11364ef8c5dd58b6f107f15d1e5585481d9663`, valid WASM and byte-identical across two builds; its 3 flows pass strict type and governance checks. Sequential tests across contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler and gir-kernel-extract passed 247/247 twice. The passive mutation runner killed 17/17 behavioural mutants using 64 assertions. Remaining limits: other contract parser paths still discard some content, including the top-level `parseContractDecl` fallback, `intent`, `access` and `secrets`; these are recorded for a later slice. Preserved audit, report and model configuration is not newly enforced at runtime. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified access and secrets contracts:** Slice 47 (`e3168d05be1bbe260586bbf49c1ed338d6a1cac7`) adds `packages/fungi/core/access-secrets-contract/` so that `parseAccessBlock` and `parseSecretsBlock` no longer silently discard unknown tokens. Documented access clauses, credential fields, rotation fields and secret bindings are preserved in GIR v1 and v2, including `access` blocks between a contract and the flow body, which are now carried in `flow.access`. Unrecognized, duplicate or malformed content produces `FUNGI-CONTRACT-027`, and GIR and WASM are withheld. `packages/fungi/core/access-secrets-contract/wasm/access_secrets_contract.wasm` is 319 B, 0 imports, SHA-256 `5f6acb93689afa54026378f41466ca95e4aefd22afa7f54ce98bdedd55a97544`, valid WASM and byte-identical across two builds; its 3 flows pass strict type and governance checks. Sequential tests across access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 262/262 twice. The passive mutation runner killed 21/21 behavioural mutants using 136 assertions. Remaining limits: other contract parser paths, including the top-level `parseContractDecl` fallback and `intent`, still discard some content; module-level `access` blocks are validated but are not attached to a GIR flow. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified module access scope:** Slice 48 (`fb09a065b76d6388aead92469afb9e7b7b2269bb`) adds `packages/fungi/core/module-access-scope/` to refuse module-level `access` blocks. The language documentation defines `access` only as a per-flow capability boundary and for plugin import contracts, so the compiler fails closed instead of silently dropping an undocumented module-level restriction. Module-level and otherwise unscoped `access` blocks produce `FUNGI-CONTRACT-028`, and GIR and WASM are withheld; flow-level declarations cannot override this refusal. Direct GIR emission, GIR v2 upgrade and validation, downgrade, and kernel extraction also refuse unscoped access. Documented flow and plugin import access remains admitted. `packages/fungi/core/module-access-scope/wasm/module_access_scope.wasm` is 176 B, 0 imports, SHA-256 `b15b0090ace220f9fc13f960c96bcb8bf006919605ddd9e9b62d4abf9a9fb176`, valid WASM and byte-identical across two builds; its 3 flows pass strict type and governance checks. Sequential tests across module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 271/271 twice. The passive mutation runner killed 13/13 behavioural mutants using 33 assertions. Remaining limits: supporting module-level access would require documenting its semantics; the deprecated separate `policy` parser is unchanged; other contract parser paths, including the top-level `parseContractDecl` fallback and `intent`, still discard some content. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified contract and intent declarations:** Slice 49 (`00c5ac6077d07396c6e4dff2d86cd5d965b4de11`) adds `packages/fungi/core/contract-declaration/` so that `parseContractDecl` and `parseIntentDecl` no longer silently discard content. Contracts require a closed body and a well-formed optional `[conforms_to: GuardName]` header. The intent forms `intent { "..." }`, `intent "..."` and `intent = "..."` are preserved in GIR v1 and v2. Unrecognized or malformed content produces `FUNGI-CONTRACT-029`, and GIR and WASM are withheld, including for direct GIR emission and stored contract content. `packages/fungi/core/contract-declaration/wasm/contract_declaration.wasm` is 230 B, 0 imports, SHA-256 `f74f7fb89111cf2f8d71817741b3f48f8d4371b2b7d5786f7330bf7e3d4191f1`, valid WASM and byte-identical across two builds; its 3 flows pass strict type and governance checks. Sequential tests across contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 282/282 twice. The passive mutation runner killed 17/17 behavioural mutants using 230 assertions. Remaining limits: `parseContractSubBlock` still returns an empty section when a recognized section has no braces (except `limits`); `parseGenericBlock`, `parseAssumingDecl` and `parseTypeDecl` still discard some content; the deprecated separate `policy` parser is unchanged. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified contract sub-block integrity:** Slice 50 (`d44caf048a8c997ff5ad4be0ae2744fb580a9b42`) adds `packages/fungi/core/contract-subblock-integrity/` to close the remaining silent fallbacks in `parseContractSubBlock`. Every recognized section requires braces; `accepts`, `uses`, `reads` and `emits` require exactly one name; malformed effect paths are refused; and content following a nested block on the same line of a generic or `limits` declaration is refused. Valid content retains its representation in GIR v1 and v2. Malformed content produces `FUNGI-CONTRACT-030`, and GIR and WASM are withheld. `packages/fungi/core/contract-subblock-integrity/wasm/contract_subblock_integrity.wasm` is 214 B, 0 imports, SHA-256 `7e9c741f57382157ae78810637ab5c777e645846dc86d8607fc9d5afc653a252`, valid WASM and byte-identical across two builds; its 3 flows pass strict type and governance checks. Sequential tests across contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 293/293 twice. The passive mutation runner killed 13/13 behavioural mutants using 138 assertions. Remaining limits: `parseGenericBlock`, `parseAssumingDecl` and `parseTypeDecl` still discard some content; the deprecated separate `policy` parser is unchanged. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified type and assumption integrity:** Slice 51 (`560df99be3285cdcd4bb89ffb0fba122ecc8b46a`) adds `packages/fungi/core/type-assumption-integrity/` to close the silent fallbacks in `parseTypeDecl` and `parseAssumingDecl`. Type aliases, including inline enums and records, and assumptions with optional notes are preserved in GIR v1 and v2. Module-level type declarations are stored in the optional `typeDeclarations` field; contract declarations remain in `flow.contractContent`. Malformed or unrecognized content produces `FUNGI-CONTRACT-031`, and GIR and WASM are withheld. `packages/fungi/core/type-assumption-integrity/wasm/type_assumption_integrity.wasm` is 152 B, 0 imports, SHA-256 `878beed07bc621012a66bdc2b14abf31d950a26e731cbfe2f74be0afac204bd1`, valid WASM and byte-identical across two builds; its 2 flows pass strict type and governance checks. Sequential tests across type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 303/303 twice. The passive mutation runner killed 9/9 behavioural mutants using 117 assertions. Remaining limits: `parseGenericBlock` and the deprecated separate `policy` parser still discard some content; standalone top-level `record` and `enum` declarations are not stored in GIR. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified record and enum integrity:** Slice 52 (`292070a3894787570213d35e07a4b177986f5078`) restores `FUNGI-TYPE-009` for generic types with the wrong number of arguments and adds `packages/fungi/core/record-enum-integrity/`. Standalone top-level `record` and `enum` declarations are preserved with type aliases, in source order, in the optional `typeDeclarations` field of GIR v1 and v2. Validation, upgrade and downgrade check this content. Malformed records and enums produce `FUNGI-CONTRACT-032`, and GIR and WASM are withheld. `packages/fungi/core/record-enum-integrity/wasm/record_enum_integrity.wasm` is 152 B, 0 imports, SHA-256 `55f23d9ff61430ffdfb9a603f55f7130f4344da5319f81bfcc660f9559bc60ac`, valid WASM and byte-identical across two builds; its 2 flows pass strict type and governance checks. Sequential tests across record-enum-integrity, type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 314/314 twice. The passive mutation runner killed 9/9 behavioural mutants using 101 assertions. Remaining limits: `parseGenericBlock` and the deprecated separate `policy` parser still discard some content. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified API declaration integrity:** Slice 53 (`cb9e6c9d084019b7fb505186b214a5e505526951`) adds `packages/fungi/core/api-declaration-integrity/` to close the silent fallbacks in `parseGenericBlock`. Documented API declarations are preserved in the optional `apiDeclarations` field of GIR v1 and v2, and validation, upgrade and downgrade recheck this content. Unrecognized or malformed API content produces `FUNGI-CONTRACT-033`. Inert `governance` blocks remain refused with `FUNGI-SYNTAX-013`. Both refusals withhold GIR and WASM. `packages/fungi/core/api-declaration-integrity/wasm/api_declaration_integrity.wasm` is 152 B, 0 imports, SHA-256 `4624862983f11ef988beaf58bb6eb6c5afdb162b92b4bf4eb5f1c50d31273b01`, valid WASM and byte-identical across two builds; its 2 flows pass strict type and governance checks. Sequential tests across api-declaration-integrity, record-enum-integrity, type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 324/324 twice. The passive mutation runner killed 9/9 behavioural mutants using 69 assertions. Remaining limits: the deprecated separate `policy` parser still discards some content; API declarations are preserved as specifications and are not enforced at runtime. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified policy declaration integrity:** Slice 54 (`244250f238f49a6ac317d778f5c687d07eaf8925`) adds `packages/fungi/core/policy-declaration-integrity/` to close the silent fallbacks in the deprecated `parsePolicyBlock`. Documented module-level policies are preserved in `policyDeclarations`, and inline flow policies in the owning flow's `policies`, in GIR v1 and v2. This includes `lawfulBasis` and `retentionDays`, which were previously discarded. Validation, upgrade and downgrade recheck this content. Unrecognized or malformed policy content, and policies that cannot be carried into GIR, produce `FUNGI-CONTRACT-034` and withhold GIR and WASM. `packages/fungi/core/policy-declaration-integrity/wasm/policy_declaration_integrity.wasm` is 152 B, 0 imports, SHA-256 `990d057e7bd5cd72fff3ebb4ca28282dcb5a2fc864cbd61b16ad044d18e5d793`, valid WASM and byte-identical across two builds; its 2 flows pass strict type and governance checks. Sequential tests across policy-declaration-integrity, api-declaration-integrity, record-enum-integrity, type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 334/334 twice. The passive mutation runner killed 9/9 behavioural mutants using 69 assertions. Remaining limits: preserved policies are not enforced at runtime, and the purpose-mismatch examples still do not produce `FUNGI-GOV-005`; `parseGuardDecl` and its shared sub-block parsers were not changed; some other parse errors still allow GIR to be emitted. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified diagnostic emission gate:** Slice 55 (`8946c71abf405d49a4c233578b73064c065e4986`) adds `packages/fungi/core/diagnostic-emission-gate/`. Any error-severity diagnostic, including `FUNGI-PARSE-001`, now withholds GIR and WASM across compilation, checking and direct GIR emission from a parsed program. Rejected governance modes, invalid GIR, invalid WASM or WASM with imports, and unsupported targets also withhold both outputs. Warnings and informational diagnostics still allow emission. `packages/fungi/core/diagnostic-emission-gate/wasm/diagnostic_emission_gate.wasm` is 123 B, 0 imports, SHA-256 `03f00dca2aa8bd8e129b3fd4860273e98a0da44b9e63afc8fb302a93775f768e`, valid WASM and byte-identical across two builds; its 2 flows pass strict type and governance checks. Sequential tests across diagnostic-emission-gate, policy-declaration-integrity, api-declaration-integrity, record-enum-integrity, type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 345/345 twice. The passive mutation runner killed 8/8 behavioural mutants using 18 assertions. Remaining limits: direct `emitGIR` relies on the `parseErrors` marker, which is lost if a caller rebuilds the program AST without it; direct emission does not run the pipeline's separate syntax-safety and range checks. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified direct GIR provenance:** Slice 56 (`b0712c42453c4af51fcb8a0d70708ca1fa75fbc3`) adds `packages/fungi/core/direct-gir-provenance/`. `parseProgram` privately records each program AST, its flows, its source and its parse errors. Direct `emitGIR` refuses an AST without this record, or one whose AST or flows changed after parsing, with `FUNGI-GIR-PROVENANCE`. A rebuilt AST is accepted only when the caller supplies the original source and reparsing produces the same AST and flows. Direct emission now runs the pipeline's syntax-safety and integer range checks, including `strictUnknownAsError`, and withholds GIR on errors. Warnings still allow emission. Termination analysis uses `analyzeGirLowering`, which returns only diagnostics and a flow count and never releases GIR. `packages/fungi/core/direct-gir-provenance/wasm/direct_gir_provenance.wasm` is 141 B, 0 imports, SHA-256 `347499ca404893219ca0ac3d876a39fda0af3382b4961533b703b30e8ce35dbf`, valid WASM and byte-identical across two builds; its 2 flows pass strict type and governance checks. Sequential tests across direct-gir-provenance, diagnostic-emission-gate, policy-declaration-integrity, api-declaration-integrity, record-enum-integrity, type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 356/356 twice. The passive mutation runner killed 9/9 behavioural mutants using 71 assertions. Remaining limits: direct emission does not repeat the pipeline's type-signature, effect and governance checks; the existing `emitGIR` traversal can still loop on a cyclic AST before the provenance check runs. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified immutable binding integrity:** Slice 57 (`5bf2901c815bc2558a30ee2089bc9e3dc7efcae4`) adds `packages/fungi/core/immutable-binding-integrity/`. The native core compiler previously released GIR and WASM for reassignment of immutable bindings. Compilation, checking and direct `emitGIR` now refuse reassignment of `let`, `readonly`, `static`, parameters, match bindings and loop variables with `FUNGI-BINDING-005`, withholding GIR and WASM. Assignments to `mut` bindings remain valid. `packages/fungi/core/immutable-binding-integrity/wasm/immutable_binding_integrity.wasm` is 117 B, 0 imports, SHA-256 `52c036b9228dc2ba6136788f02705b897e6bd6c01af16c5ff05756df68356613`, valid WASM and byte-identical across two builds; its 2 flows pass strict type and governance checks. Sequential tests across immutable-binding-integrity, direct-gir-provenance, diagnostic-emission-gate, policy-declaration-integrity, api-declaration-integrity, record-enum-integrity, type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 363/363 twice. The passive mutation runner killed 8/8 behavioural mutants using 20 assertions. Remaining limits: assignments to names without a visible declaration, such as compute-block outputs, are not rejected by this check; direct emission does not repeat the pipeline's type-signature, effect and governance checks; the existing `emitGIR` traversal can still loop on a cyclic AST before the provenance check runs. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified assignment resolution:** Slice 58 (`dee15431970b31d0c85f7a0c7da45f3a70126e59`) extends `packages/fungi/core/immutable-binding-integrity/`. Compilation, checking and direct `emitGIR` now refuse assignments to undeclared names, names used before declaration and out-of-scope names with `FUNGI-NAME-001`, withholding GIR and WASM. A direct assignment in a compute block can still define an immutable compute output when the target is recognized and any required fallback is present; a missing or unrecognized fallback produces `FUNGI-TARGET-001`. `packages/fungi/core/immutable-binding-integrity/wasm/immutable_binding_integrity.wasm` is 195 B, 0 imports, SHA-256 `5505cce8fc6321760f0cabce5bd5eea3f931499f4f9b58ea0d7232c36e93b0e6`, valid WASM and byte-identical across two builds; its 3 flows pass strict type and governance checks. Sequential tests across immutable-binding-integrity, direct-gir-provenance, diagnostic-emission-gate, policy-declaration-integrity, api-declaration-integrity, record-enum-integrity, type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 365/365 twice. The passive mutation runner killed 13/13 behavioural mutants using 52 assertions. Remaining limits: this check covers assignments, not reads of undeclared names; the native compiler does not fully enforce compute-block purity or fallback rules for compute blocks without new outputs; direct emission does not repeat the pipeline's type-signature, effect and governance checks; the existing `emitGIR` traversal can still loop on a cyclic AST before the provenance check runs. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified variable read resolution:** Slice 59 (`f2ddf757864d5334af31a620110ed2290f912ea5`) extends `packages/fungi/core/immutable-binding-integrity/`. Compilation, checking and direct `emitGIR` now refuse reads of undeclared variables, variables used before declaration and out-of-scope variables with `FUNGI-NAME-001`, withholding GIR and WASM. This covers names that do not begin with an uppercase letter and capitalized names declared as local bindings elsewhere in the program. Parameters, local bindings, built-ins, module declarations and valid compute-block outputs remain readable. Across 3,531 tracked `.fungi` files, 3,512 were accepted before this change; 7 of those are now rejected because they read undeclared variables or services, and none released output. No self-hosted core-compiler file was newly rejected. `packages/fungi/core/immutable-binding-integrity/wasm/immutable_binding_integrity.wasm` is 263 B, 0 imports, SHA-256 `418774bd435c94f6093739e9df0efcb7e0982071fc9e66f9a1cb33b7552df6b9`, valid WASM and byte-identical across two builds; its 4 flows pass strict type and governance checks. Sequential tests across immutable-binding-integrity, direct-gir-provenance, diagnostic-emission-gate, policy-declaration-integrity, api-declaration-integrity, record-enum-integrity, type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 368/368 twice. The passive mutation runner killed 19/19 behavioural mutants using 62 assertions. Remaining limits: direct call targets and capitalized type and module names that are not local bindings are not yet checked for resolution; cross-file imports are not resolved by this check; the native compiler does not fully enforce compute-block purity; direct emission does not repeat the pipeline's type-signature, effect and governance checks; the existing `emitGIR` traversal can still loop on a cyclic AST before the provenance check runs. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified GIR structure checks:** Slice 60 (`4ca0498348134055a464bc65f8ac54c61e873812`) extends `packages/fungi/core/direct-gir-provenance/`. Before any lowering traversal, `emitGIR` and `analyzeGirLowering` iteratively check the AST and its flows. Cycles produce `FUNGI-GIR-CYCLE`, nesting deeper than 3,072 object levels produces `FUNGI-GIR-DEPTH`, more than 2,000,000 expanded objects produces `FUNGI-GIR-SIZE`, and accessors or unreadable objects produce `FUNGI-GIR-STRUCTURE`. The compiler pipeline runs the same check before its recursive stages. These errors withhold GIR and WASM, while shared acyclic nodes remain valid. Across 3,531 tracked `.fungi` files, no previously accepted file was newly rejected; the only changed GIR output was the modified policy itself. `packages/fungi/core/direct-gir-provenance/wasm/direct_gir_provenance.wasm` is 238 B, 0 imports, SHA-256 `7deaa76aebe452904295208858990f85510302e87d96535cde7a5b0119965594`, valid WASM and byte-identical across two builds; its 3 flows pass strict type and governance checks. Sequential tests across immutable-binding-integrity, direct-gir-provenance, diagnostic-emission-gate, policy-declaration-integrity, api-declaration-integrity, record-enum-integrity, type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 371/371 twice. The passive mutation runner killed 16/16 behavioural mutants using 82 assertions; one additional mutant is equivalent. Remaining limits: standalone exported helpers such as `findNodes` and `emitExpr` do not run this preflight; direct call targets and capitalized type and module names that are not local bindings are not yet checked for resolution; the native compiler does not fully enforce compute-block purity; direct emission does not repeat the pipeline's type-signature, effect and governance checks. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified direct emission checks:** Slice 61 (`7c4bd9aec1a5bf3eebd862090db10c4cc33eb138`) extends `packages/fungi/core/direct-gir-provenance/`. Direct `emitGIR` now repeats the compiler pipeline's type-signature, effect and governance checks through shared functions on every call. A governance opt-down produces `FUNGI-CONFIG-GOV-001`, and effect results reporting undeclared effects or malformed data produce `FUNGI-GIR-EFFECT`; both withhold GIR and WASM. Caller options cannot disable these checks. Across 3,531 tracked `.fungi` files, no previously accepted file was newly rejected; the only changed GIR output was the modified policy itself. `packages/fungi/core/direct-gir-provenance/wasm/direct_gir_provenance.wasm` is 369 B, 0 imports, SHA-256 `77f4ac09b1cafa70f34457d61b430e488129a6d3824fd2805de2513ad758eb7d`, valid WASM and byte-identical across two builds; its 6 flows pass strict type and governance checks. Sequential tests across immutable-binding-integrity, direct-gir-provenance, diagnostic-emission-gate, policy-declaration-integrity, api-declaration-integrity, record-enum-integrity, type-assumption-integrity, contract-subblock-integrity, contract-declaration, module-access-scope, access-secrets-contract, contract-section-content, nested-contract, response-denial, response-contract, request-parameters, contract-requirements, gir-contract-content, gir-contract-sets, gir-contract-metadata, core-compiler, gir-kernel-extract and ext-secrets-vault passed 376/376 twice. The passive mutation runner killed 25/25 behavioural mutants using 166 assertions; one additional mutant is equivalent. Remaining limits: the shared type-signature check allows nominal types and does not reject return-type mismatches; the pipeline records declared effects as observed effects and neither path infers all effects from the program body; compute-block purity is not fully enforced; direct call targets and capitalized type and module names that are not local bindings are not yet checked for resolution. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Derived effects from calls:** Slice 62 (`0c46ab1e2eda0f92a62f9f1429f89ea2a4a138d2`) extends `packages/fungi/core/direct-gir-provenance/`. The compiler pipeline and direct `emitGIR` now derive observed effects from calls, following local and recursive flow calls iteratively. Effects in pure flows, including `print`, produce `FUNGI-EFFECT-003`; undeclared effects in other flows produce `FUNGI-EFFECT-001`; side effects in compute blocks produce `FUNGI-COMPUTE-009`. All withhold GIR and WASM. `phi.read` does not cover `pii.read`, and `examples/healthcare/getPatient.fungi` now declares `pii.read` explicitly. Across 3,531 tracked `.fungi` files, 22 previously accepted files are newly rejected because of effect violations, none are newly accepted, and both paths agree on every file. `packages/fungi/core/direct-gir-provenance/wasm/direct_gir_provenance.wasm` is 423 B, 0 imports, SHA-256 `fb8ce6634d413c824998f921c1ab2b2d8dc7a542ca6baa4cdc0f5ef56b430f6e`, valid WASM and byte-identical across two builds; its 7 flows pass strict type and governance checks. Sequential tests across the combined compiler packages passed 382/382 twice. The passive mutation runner killed 29/29 behavioural mutants using 173 assertions; one additional mutant is equivalent. Remaining limits: the shared type-signature check allows nominal types and does not reject return-type mismatches (next slice); effects of imported and unrecognized calls are not inferred; vault reads and writes remain with the dedicated vault checks; direct call targets and capitalized type and module names that are not local bindings are not yet checked for resolution. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Return-type checking:** Slice 63 (`5de0a2a8666d9025fed6f03d29f5dbe721e5bd7d`) extends `packages/fungi/core/direct-gir-provenance/`. The compiler pipeline and direct `emitGIR` now check returned values against the declared return type. The check covers literals, local bindings, parameters, known local flow calls, operators, and `Ok`, `Err` and `Some`, including returns in branches, loops and match arms. A definite mismatch produces `FUNGI-TYPE-008` and withholds GIR and WASM. Type aliases, `Int`/`Int32`, and documented numeric conversions are preserved; unresolved types remain UNKNOWN. Across 3,531 tracked `.fungi` files, 2 previously accepted files are newly rejected because they return integers through implicit narrowing, none are newly accepted, GIR for still-accepted files is unchanged, and both paths agree on every file. `packages/fungi/core/direct-gir-provenance/wasm/direct_gir_provenance.wasm` is 472 B, 0 imports, SHA-256 `d7031c86d708457b2c3f14ebfc09d47958715ca02af473ee3efe4d46a5e0454d`, valid WASM and byte-identical across two builds; its 8 flows pass strict type and governance checks. Sequential tests across the combined compiler packages passed 388/388 twice. The passive mutation runner killed 33/33 behavioural mutants using 180 assertions; one additional mutant is equivalent. Remaining limits: record literals, member access, match expressions, imported calls and generic instantiations are not fully inferred; local binding initializers and call arguments are not checked against their declared types by this slice; return narrowing reports `FUNGI-TYPE-008` rather than `FUNGI-INT-NARROW-001`; effects of imported and unrecognized calls are not inferred; direct call targets and capitalized type and module names that are not local bindings are not yet checked for resolution. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Binding and argument type checking:** Slice 64 (`a145f7f4facb9e3397a34243ea63389cfc7a1a74`) extends `packages/fungi/core/direct-gir-provenance/`. The compiler pipeline and direct `emitGIR` now check annotated local binding initializers and assignments to typed bindings (`FUNGI-TYPE-002`), and positional and named arguments to known local flow calls (`FUNGI-TYPE-005`). A definite mismatch withholds GIR and WASM. Type aliases, documented numeric conversions and contextual decimal literals are preserved; unresolved types remain UNKNOWN. Across 3,531 tracked `.fungi` files, 1 previously accepted file is newly rejected: the documented type-mismatch example `docs/examples/Level-2-Types/085-type-mismatch/example.fungi`. None are newly accepted, GIR for still-accepted files is unchanged, and both paths agree on every file. `packages/fungi/core/direct-gir-provenance/wasm/direct_gir_provenance.wasm` is 525 B, 0 imports, SHA-256 `537018785588bd56130b66c60696a52a70348de3db3ceeda58682ecf19938942`, valid WASM and byte-identical across two builds; its 9 flows pass strict type and governance checks. Sequential tests across the combined compiler packages passed 393/393 twice. The passive mutation runner killed 37/37 behavioural mutants using 187 assertions; one additional mutant is equivalent. Remaining limits: record literals, member access, match expressions, imported calls, method calls and generic instantiations are not fully inferred; native narrowing diagnostics differ from `FUNGI-INT-NARROW-001`; effects of imported and unrecognized calls are not inferred; direct call targets and capitalized type and module names that are not local bindings are not yet checked for resolution. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Record and member access type checking:** Slice 65 (`0ea3f716769b22c9503b07b29b876975f6f39440`) extends `packages/fungi/core/direct-gir-provenance/`. The compiler pipeline and direct `emitGIR` now check record literals against declared closed records in returns, bindings, assignments and local call arguments, including nested records and records inside `Ok`, `Err` and `Some`. Unknown, missing, duplicate and wrongly typed fields are refused. Member access infers the declared field type, and access to an unknown field on a known closed record is refused. These errors withhold GIR and WASM. Across 3,531 tracked `.fungi` files, no previously accepted file is newly rejected, none are newly accepted, GIR is unchanged, and both paths agree on every file. `packages/fungi/core/direct-gir-provenance/wasm/direct_gir_provenance.wasm` is 574 B, 0 imports, SHA-256 `ea25c912929996b4f909a4fd81d237619e51e860fa0f361dcca64e5c7ef9529c`, valid WASM and byte-identical across two builds; its 10 flows pass strict type and governance checks. Sequential tests across the combined compiler packages passed 397/397 twice. The passive mutation runner killed 41/41 behavioural mutants using 194 assertions; one additional mutant is equivalent. Remaining limits: member access on anonymous records without a declared type, match expressions, imported calls, method calls and generic instantiations are not fully inferred; the separate strict CLI check still reports `FUNGI-TYPE-008` for redacted fields in `examples/healthcare/getPatient.fungi`; native narrowing diagnostics differ from `FUNGI-INT-NARROW-001`; effects of imported and unrecognized calls are not inferred; direct call targets and capitalized type and module names that are not local bindings are not yet checked for resolution. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Anonymous record and match expression type checking:** Slice 66 (`4547acd87799962dfc40460bfc68ff243b5fde71`) extends `packages/fungi/core/direct-gir-provenance/`. The compiler pipeline and direct `emitGIR` now infer anonymous record types and member access on anonymous records, and infer the results of match expressions. An anonymous record is refused where a known non-record type is expected, and access to an unknown field is refused. Match arms must produce compatible values, and each arm is checked against the expected type in returns, bindings, assignments, local call arguments and record fields. These errors withhold GIR and WASM. Contextual adoption by declared records and unresolved UNKNOWN types are preserved. Across 3,531 tracked `.fungi` files, 3,480 are accepted before and after; no previously accepted file is newly rejected, none are newly accepted, GIR is unchanged apart from its generation timestamp, and both paths agree on every file. `packages/fungi/core/direct-gir-provenance/wasm/direct_gir_provenance.wasm` is 626 B, 0 imports, SHA-256 `7d923858646b9668a7c9527f1499ab2e2028ca7900f94f6a6966e9758d07502f`, valid WASM and byte-identical across two builds; its 11 flows pass strict type and governance checks. Sequential tests across the combined compiler packages passed 401/401 twice. The passive mutation runner killed 45/45 behavioural mutants using 201 assertions; one additional mutant is equivalent. Remaining limits: imported calls, method calls and generic instantiations are not fully inferred; the separate strict CLI check still reports `FUNGI-TYPE-008` for redacted fields in `examples/healthcare/getPatient.fungi`; native narrowing diagnostics differ from `FUNGI-INT-NARROW-001`; effects of imported and unrecognized calls are not inferred; direct call targets and capitalized type and module names that are not local bindings are not yet checked for resolution. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Local call argument binding:** Slice 67 (`f0f480b7a9e97a8d8c564b29e30c93b75e76f6e2`) extends `packages/fungi/core/direct-gir-provenance/`. The compiler pipeline and direct `emitGIR` now check argument binding for calls to known local flows, including local functions and step calls. Missing required arguments and extra arguments produce `FUNGI-TYPE-007`; unknown named arguments and duplicate arguments produce `FUNGI-TYPE-005`. These errors withhold GIR and WASM. Positional and named arguments remain supported; the documented language has no default or optional parameters. Unresolved and ambiguous calls remain UNKNOWN. Across 3,531 tracked `.fungi` files, 3,480 are accepted before and after; no previously accepted file is newly rejected, none are newly accepted, GIR is unchanged apart from its generation timestamp, and both paths agree on every file. `packages/fungi/core/direct-gir-provenance/wasm/direct_gir_provenance.wasm` is 676 B, 0 imports, SHA-256 `937250c470e324aa8cc0d57faa4d5851e21cfb00b7a9594324cb805a8165075e`, valid WASM and byte-identical across two builds; its 12 flows pass strict type and governance checks. Sequential tests across the combined compiler packages passed 405/405 twice. The passive mutation runner killed 49/49 behavioural mutants using 208 assertions; one additional mutant is equivalent. Remaining limits: imported calls, method calls and generic instantiations are not fully inferred; the separate strict CLI check still reports `FUNGI-TYPE-008` for redacted fields in `examples/healthcare/getPatient.fungi`; native narrowing diagnostics differ from `FUNGI-INT-NARROW-001`; effects of imported and unrecognized calls are not inferred; direct call targets and capitalized type and module names that are not local bindings are not yet checked for resolution. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Unambiguous calls and named argument lowering:** Slice 68 (`43ef793e3f1279a34a5ab90e22478bbf5c4c5ff3`) extends `packages/fungi/core/direct-gir-provenance/` and `packages/fungi/core/core-compiler/`. The language does not define a positional argument after a named argument, so the compiler pipeline and direct `emitGIR` now refuse that form with `FUNGI-TYPE-005`. Duplicate flow declarations, duplicate local functions, local functions that shadow a module flow, and duplicate parameter names produce `FUNGI-NAME-002`. These errors withhold GIR and WASM. GIR `emitExpr`, when given the program, and branch-exit lowering now preserve named-argument values and bind them in the callee's parameter order; branch-exit lowering generates and verifies equivalent positional WASM. Across 3,531 tracked `.fungi` files, 3,480 are accepted before and after; no previously accepted file is newly rejected, none are newly accepted, GIR is unchanged apart from its generation timestamp, and both paths agree on every file. Branch-exit source verification is also unchanged across the corpus. `packages/fungi/core/direct-gir-provenance/wasm/direct_gir_provenance.wasm` is 730 B, 0 imports, SHA-256 `0f64171e7d1c3083ad587c22f09ce963f34ae6fc976580955d4ba60e5e0e8b34`, valid WASM and byte-identical across two builds; its 13 flows pass strict type and governance checks. Sequential tests across the combined compiler packages passed 411/411 twice. The passive mutation runner killed 53/53 behavioural mutants using 215 assertions; one additional mutant is equivalent. Remaining limits: imported calls, method calls and generic instantiations are not fully inferred; standalone `emitExpr` refuses named calls without program declarations and refuses named method or imported calls; the separate strict CLI check still reports `FUNGI-TYPE-008` for redacted fields in `examples/healthcare/getPatient.fungi`; native narrowing diagnostics differ from `FUNGI-INT-NARROW-001`; effects of imported and unrecognized calls are not inferred; direct call targets and capitalized type and module names that are not local bindings are not yet checked for resolution. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Direct call target resolution:** Slice 69 (`56fb0c7d21db9c50eca3f82e45e6c89f7c94efee`) extends `packages/fungi/core/immutable-binding-integrity/`. The compiler pipeline and direct `emitGIR` now refuse direct calls and step calls with `FUNGI-NAME-001` when the target is malformed, is a scalar binding, is an unqualified runtime namespace, or names a local binding or local function outside the current scope. These errors withhold GIR and WASM. Declared flows, visible local functions, built-ins and plugin aliases remain valid. A prototype that refused every unresolved direct call and capitalized name would have rejected 140 of 3,480 previously accepted files: 30 use names from explicit imports, 37 use names declared in sibling files without imports, and the remaining 73 use names found elsewhere or nowhere in the corpus. The check was therefore narrowed to clear errors. Across 3,531 tracked `.fungi` files, 3,480 are accepted before and after; no previously accepted file is newly rejected, none are newly accepted, GIR is unchanged apart from its generation timestamp, and both paths agree on every file. `packages/fungi/core/immutable-binding-integrity/wasm/immutable_binding_integrity.wasm` is 330 B, 0 imports, SHA-256 `777b0645fb5d1568d8d83b5f20e21cff370b38742d7f867653968033825697af`, valid WASM and byte-identical across two builds; its 5 flows pass strict type and governance checks. Sequential tests across the combined compiler packages passed 413/413 twice. The passive mutation runner killed 24/24 behavioural mutants using 71 assertions. Remaining limits: otherwise unknown direct call targets and capitalized type and module names are still not refused; explicit imports are not read by the native name checker; imported calls, method calls and generic instantiations are not fully inferred; the separate strict CLI check still reports `FUNGI-TYPE-008` for redacted fields in `examples/healthcare/getPatient.fungi`; native narrowing diagnostics differ from `FUNGI-INT-NARROW-001`; effects of imported and unrecognized calls are not inferred. GIR v2 and `.fungi` v2 should prioritize memory security and close these outstanding issues, with zero trust by default and explicit opt-in exceptions for speed only in specific cases. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Verified import resolution:** Slice 70 (`2c048d6a0c3ca4afc8a58ba98bf2a1b7ff0d2027`) adds `packages/fungi/core/verified-import-resolution/`. The compiler pipeline and direct `emitGIR` now verify explicit module imports and refuse unsafe paths, missing files, invalid modules, import cycles, names that are not exported, and ambiguous names; these errors withhold GIR and WASM. A module that uses `export` or `private` exports only declarations marked `export`. Legacy modules with neither modifier retain DAG-merge behaviour for module-level declarations; locals, parameters and nested functions are never exported. Named imports allow a caller to select one module explicitly. In `packages/fungi/memory/src/`, `kernel.fungi`, `auth-verify-route.fungi` and `auth-verify-e2e.fungi` now select `finish` from `release-commit-point.fungi`, and `auth-verify-e2e.fungi` selects `httpStatusFor` from `auth-verify-route.fungi`, matching the bindings used by the memory test harnesses; `owner-policy.fungi` is accepted through those corrected dependencies. Across 3,531 tracked `.fungi` files, 3,480 were accepted before and 3,476 after. The four newly refused files import a missing `k3-wire.fungi` path that is neither generated nor committed: `packages-ts/galerina-core-network/src/self-hosted/admission-feedback.fungi`, `packages-ts/galerina-core-network/src/self-hosted/cert-gate.fungi`, `packages-ts/galerina-tower-citizen/src/self-hosted/governance-decisions.fungi`, and `packages/fungi/products/galerina-core-network/admission-feedback.fungi`. The committed module is `packages-ts/galerina-core-logic/src/self-hosted/k3-wire.fungi`. No file is newly accepted, GIR is unchanged apart from its generation timestamp for files accepted before and after, and both paths agree on every file. `packages/fungi/core/verified-import-resolution/wasm/verified_import_resolution.wasm` is 1398 B, 0 imports, SHA-256 `d90aa9baa0b7f196e48bd2242720635220eb0c92122f5bc73ca3a389053fae1a`, valid WASM and byte-identical across two builds; its 16 flows pass strict type and governance checks. Sequential tests across the combined compiler packages passed 428/428 twice. The passive mutation runner killed 42/42 behavioural mutants using 210 assertions. Memory tests in 35-auth-verify-route, 36-app-kernel, 47-auth-verify-e2e and s2-harness have pre-existing failures: on Windows, 67 passed and 149 failed out of 216. Of those failures, 134 directly reported missing passive hardware ALLOW evidence, 13 other execution assertions failed, one reported the unregistered `k3And` clash between `fuse-signature-gate.fungi` and `phase3-custody-gates.fungi`, and one reported that the arity guard does not precede the governed `m.run` call in `galerina.mjs`. A separate Linux comparison of baseline `8a9a4223b` and Slice 70 gave 65 passed and 151 failed out of 216 for both, with the same result for every test; the two additional Linux failures were caused by unavailable wabt. Remaining limits: plugin imports are not resolved; imported bodies are not linked into GIR or WASM; imported call types and effects are not inferred; files without imports keep their existing name checks; legacy modules without visibility modifiers still export all module-level declarations; filesystem races remain possible; otherwise unknown direct calls and capitalized names in files without imports are still accepted; the separate strict CLI check still reports `FUNGI-TYPE-008` for redacted fields in `examples/healthcare/getPatient.fungi`; native narrowing diagnostics differ from `FUNGI-INT-NARROW-001`. GIR v2 and `.fungi` v2 should prioritize memory security and close these outstanding issues, with zero trust by default and explicit opt-in exceptions for speed only in specific cases. The legacy TypeScript compiler is unchanged. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Memory flow registry and clash checks:** Slice 71 (`d06ca0be5eaa56425999d78fb1e0c391b9588526`) investigates the pre-existing memory test failures and fixes the unregistered `k3And` clash and the stale governed arity-order test. `fuse-signature-gate.fungi` returns UNKNOWN `-128`, while `phase3-custody-gates.fungi` returns internal UNKNOWN `0`; both return `1` only when both inputs are `1`. The shared clash table now records `k3And` as divergent, pins both reviewed bodies, and binds neither copy by default. Neither function was renamed or changed. The memory flow registry `build/flow-registry/flow-registry.json` was stale and omitted 236 flows; it now lists all 506 memory flows, and a new test requires it to match the current sources. The arity-order test now checks the current `runPassiveGovernedFlow` dispatch and rejects eight altered versions of the CLI source. Windows memory tests went from 67 passed and 149 failed out of 216 to 71 passed and 147 failed out of 218, with no new failures. The remaining 147 failures are execution tests blocked because no signed CPU evidence key is enrolled; the production hardware gate correctly refuses execution and is unchanged. Sequential tests across the combined compiler packages passed 428/428 twice. No compiler or `.fungi` source changed, so corpus acceptance is unchanged. Remaining work: qualify and enroll a signed hardware evidence provider, or add isolated test-only execution fixtures without weakening production checks; decide whether the two `k3And` functions should be renamed; restore execution coverage for the memory security tests. GIR v2 and `.fungi` v2 should prioritize memory security and close these outstanding issues, with zero trust by default and explicit opt-in exceptions for speed only in specific cases. Bounded engineering evidence only. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Isolated memory test hardware evidence:** Slice 72 (`f021b3a91e6dc638dcab65a1d5c225ac0d5e2258`) restores execution coverage for the affected memory tests through a separate test-only subprocess. Its in-memory test keys and synthetic CPU load are unavailable to the production CLI and runtime. Negative tests cover missing, stale, tampered, denied, wrongly signed and replayed evidence, high CPU load, and production refusal of test-signed evidence. The five affected result parsers now throw an explicit error when execution is refused. On Windows, the four memory test directories passed 225/225 twice (previously 71 passed, 147 failed), and the compiler suite passed 428/428 twice. Production hardware enrollment remains open. Fifteen other memory harnesses retain the old zero fallback and are deferred to a later slice. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [x] **Explicit refusals in remaining memory harnesses:** Slice 73 (`9cf9ac9c9a6ba3f18d78436183c39a1ccb2a1ed2`) removes the zero fallback from fifteen memory harnesses and one additional differential harness. These tests run through the isolated test-only hardware fixture and report refusals explicitly, while tests expecting refusal still inspect its status and output. On Windows, the eleven affected directories passed 449/449 twice (previously 48 passed, 398 failed out of 446), and the compiler suite passed 428/428 twice. Seven other harness files with different zero-fallback patterns remain for a later slice. Production hardware gates are unchanged. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **Generic passive hardware evidence:** Slice 74 (`8c568bbf9c9bd195ecec24048c310570e1950c15`) adds `packages/fungi/core/generic-hardware-evidence/`, a read-only, model-independent hardware evidence interface (`galerina-hardware-evidence/v2`). On Linux it discovers x86 and ARM CPUs and GPUs from different vendors through sysfs. A parser and adapter normalize supplied Windows HWiNFO snapshots. The current production entry point on Windows, macOS and other platforms reports only the operating-system CPU inventory, with unknown measurements. The `.fungi` policy retains the existing conservative safety limits and withholds admission for missing, stale or unsafe readings. The certificate service supports short-lived, device-scoped certificates from a dedicated issuer delegated by the existing governance root, with strict signed revocation checks. Sensor keys remain in memory. This first part is not yet connected to the execution supervisor and does not yet capture live Windows HWiNFO snapshots. Production remains fail-closed until a dedicated issuer, protected issuer custody and a root-signed delegation are provisioned. The WASM is 1126 B, has zero imports, SHA-256 `9be3422ee6f8097d5f2b6970fdbefbe10c971a155b394dd6230c0c68a52f430a`, and is byte-identical across two builds; its 5 flows pass strict type and governance checks. Sequential Windows tests passed 471/471 twice: 22 new tests, 5 existing hardware-sensor tests and 444 tests in 39 compiler test files. The passive mutation runner killed 50/50 behavioural mutants using 254 assertions. No compiler changed; the new `.fungi` policy passed the strict check. Remaining work: capture live Windows HWiNFO snapshots, provision protected issuer custody, qualify providers on physical hardware, and connect the generic service to the execution supervisor. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **Live generic hardware monitoring:** Slice 75 (`40430e657245ce726a76c186ab091623b29e7f4d`) connects generic passive hardware evidence to live, read-only Windows HWiNFO shared memory. It discovers Intel, AMD and ARM CPUs and discrete and integrated GPUs, combining HWiNFO sensor groups that belong to the same device. Stopped HWiNFO, stale readings, partial writes, ambiguous duplicate sensors and missing sensors withhold admission. The execution supervisor now always uses the generic service, with no fallback to the legacy sensor plugin. The legacy worker's HWiNFO signature is also corrected and its rebuilt binary is pinned. Production remains fail-closed until a dedicated issuer and protected issuer custody are provisioned; root keys remain offline. The strict check passed, and two builds produced identical zero-import WASM with checked arithmetic. Sequential Windows tests across 48 files gave the same result twice: 517 passed, 4 failed and 5 skipped out of 526. All four failures and all five skips were confirmed as pre-existing at `20463dbd6`: three audit tests in `scripts/tests/passive-dispatch-coverage.test.mjs`, and a vector-search test that fails because the tensor plugin manifest does not match its pin. The five skipped compression and crypto tests require qualified hardware evidence. The tensor manifest was not repinned. Targeted host mutations killed 15/15 mutants. Remaining work: provision protected issuer custody, qualify providers on physical AMD and ARM hardware, improve Windows reader startup and rediscovery, review the unregistered process adapters and archived CLI checks in the passive-dispatch audit, and review the tensor manifest mismatch. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **Fail-closed governance and default signing trust:** Slice 76 (c2cf059a054eaea6cc23e7d9de453db2211c035a) closes fail-open governance paths through packages/fungi/core/governance-revocation/. Building, running, verifying, bridge attestation, and the registry and artifact verification scripts require a pinned, signed revocation snapshot. Running and verifying require signed manifests. Direct source runs automatically build and sign through the delegated certificate service, and rebuild edited source through the same checks; --signed-artifact never rebuilds. An unset, empty, production, or unknown GALERINA_PROFILE requires root-authorized trust. Development-signed programs are accepted only when a development or test profile is explicitly selected. Removing a previously recorded program delegation does not enable a development fallback. Static checks and default compiler diagnostics remain available without signing keys. The strict check passed, and two builds produced identical zero-import WASM (425 bytes). Sequential Windows tests across 31 files gave the same result twice: 269 passed and 5 failed out of 274, with no skips. All five failures were pre-existing at 9a473cbda: two fuse CLI tests, two product CLI tests, and one governed marshal test. The passive mutation runner killed 22/22 behavioural mutants. Next slice: explicit galerina build without a program delegation, under an explicit development or test profile, still auto-provisions a persistent development key. governance/key-lifecycle.mjs writes that private key as base64-encoded plaintext to .env.galerina-signing and can overwrite an existing file. Move this path to delegated signing or protected, non-overwriting key storage. Automatic galerina run does not use it. Production hardware admission remains fail-closed until a dedicated issuer is delegated. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **Ephemeral development build signing:** Slice 77 (1c1eb54842ce927c6ece614e23a17bf1af44643f) stops explicit galerina build and governance/key-lifecycle.mjs from creating, reading, or overwriting persistent plaintext development private keys. Builds use the delegated certificate service by default. Only an explicitly selected development or test profile may use ephemeral in-memory keys when no delegation exists; default, production, and unknown profiles refuse them. A later development or test step can verify the exact build with --dev-receipt, a public receipt containing only the public key and manifest SHA-256. The receipt has no expiry time and never grants production trust. Package builds omit absent optional fuse fields before signing, so delegated and development packages both produce canonical CBOR. The strict check passed, and two builds produced identical zero-import WASM (425 bytes). Sequential Windows tests across 32 files gave the same result twice: 278 passed and 5 failed out of 283, with no skips. All five failures were pre-existing: two fuse CLI tests, two product CLI tests, and one governed marshal test. The passive mutation runner killed 22/22 behavioural mutants. Remaining limitations: the separate manual galerina keygen command can still write .env.galerina-signing for an offline ceremony, and governance/sign-revocations.mjs can still read a signing environment file. Existing key files and trust anchors were not changed. Production hardware admission remains fail-closed until a dedicated issuer is delegated. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

- [ ] **Signed revocation-list freshness:** Slice 78 (320e8fdb92cc81ea8adb1edfcee4a74a18d4ef30) adds signed issuance time, expiry, and a monotonic sequence number to revocation lists through packages/fungi/core/revocation-freshness/. Verifiers refuse expired, future-dated, rolled-back, and conflicting same-sequence lists, and refuse legacy lists without a grace period. New lists preserve all existing revocations. The existing repository list remains version 1, so operations requiring it fail closed until the offline root holder later issues a version 2 list using packages/fungi/core/revocation-freshness/host/issue.mjs. The old governance/sign-revocations.mjs command is disabled and directs the maintainer to that tool. A delegated renewal issuer is documented as a proposal only. The strict check passed, and two builds produced identical zero-import WASM (314 bytes). Two sequential Windows runs across 29 files each passed 291 of 296 tests, with no skips; the five failures were pre-existing. Passive mutation testing killed 21/21 behavioural mutants. DEPLOYMENT HOLD, Step Y, and Step Z remain in place.

- [ ] **Delegated revocation renewal:** Slice 79 (cd7d190329886c0f4c08183439b4a09a7abdc1a6) adds a separate revocation-list.renew issuer delegated by the offline root for at most 90 days. One offline approval produces Ed25519 and ML-DSA-65 signatures on a delegation containing the existing revocations, allowing the issuer to create the first version 2 list directly from the legacy list. The issuer can renew lists and add revocations, but cannot remove revocations, change trust anchors, or issue lists beyond its delegation. The root can independently revoke the issuer and recover. Containers use an explicitly initialized protected checkpoint volume outside the read-only governance directory, and missing initialized checkpoints fail closed. No delegation was activated and no trust anchor was changed. The strict check passed, and two builds produced identical zero-import WASM (569 bytes). Two sequential Windows runs across 30 files each passed 302 of 307 tests, with no skips; the five failures were pre-existing. Passive mutation testing killed 39/39 behavioural mutants. Production hardware admission remains fail-closed until a dedicated issuer is delegated. DEPLOYMENT HOLD, Step Y, and Step Z remain in place.

- [ ] **Protected shared certificate service:** Slice 80 (672afc364a45b7d5b6c8907b7dac941372cce901) adds packages/fungi/core/certificate-service/, a protected shared certificate service managing separate hardware, program, and revocation-renewal issuer keys. Windows uses current-user DPAPI and Linux uses the Secret Service, with no plaintext fallback and no overwriting of existing keys. Local callers authenticate with signed challenges and are restricted to registered purposes; every request requires a valid root delegation. One offline root approval, containing Ed25519 and ML-DSA-65 signatures, can authorize all three separate delegations. No production key was created, no governance file was changed, and no persistent service was installed or started. The strict check passed, and two builds produced identical zero-import WASM (383 bytes). Two sequential Windows runs across 31 files each passed 313 of 318 tests, with no skips; the five failures were pre-existing. Passive mutation testing killed 20/20 behavioural mutants. Production hardware admission remains fail-closed until a dedicated issuer is delegated. DEPLOYMENT HOLD, Step Y, and Step Z remain in place.
- [ ] **Protected signing connections:** Slice 81 (08e961c64cd82913d22198b031f5a7744df79211) connects CLI delegated program signing and both production hardware evidence entry points to the protected certificate service. Developers on the same account automatically use authenticated, purpose-limited callers at the default endpoint; explicit connections remain optional. Authentication failures refuse the request. The older unauthenticated program-signing service is disabled and has no fallback. Builds write manifests only after successful signing, so failed builds no longer emit placeholder signatures. No production key was created, no governance file was changed, and no persistent service was installed or started. The strict check passed, and two builds produced identical zero-import WASM (461 bytes). Two sequential Windows runs across 32 files each passed 320 of 325 tests, with no skips; the five failures were pre-existing. Passive mutation testing killed 24/24 behavioural mutants. Production hardware admission remains fail-closed until a dedicated issuer is delegated. DEPLOYMENT HOLD, Step Y, and Step Z remain in place.
- [ ] **Simplified certificate service setup:** Slice 82 (1655ea5e5c03e58a36b9d7ab21995d174313ee58) adds resumable two-step activation for the protected certificate service. The setup command prepares protected issuer keys and exports one approval request for offline signing. The activate command verifies both root signatures, installs the delegations, and creates the first fresh revocation list while preserving existing revocations. Existing keys are not overwritten, and invalid approvals fail closed. A standalone offline signer displays the requested issuers, purposes, and expiry dates and requires explicit confirmation. After activation, the CLI starts the local protected service on demand; that service exits after ten minutes of inactivity. No production key was created, no governance file was changed, and no persistent service was installed. The strict check passed, and two builds produced identical zero-import WASM (665 bytes). Two sequential thermal-gated Windows runs across 33 files each passed 327 of 332 tests, with no skips; the five failures were pre-existing. Passive mutation testing killed 30/30 behavioural mutants. Production hardware admission remains fail-closed until a dedicated issuer is delegated. DEPLOYMENT HOLD, Step Y, and Step Z remain in place.

- [x] **RD-3976 WAL crash recovery:** Apply write-before-modify ordering, the sync durability boundary and crash replay as a recovery checklist for the owner journal (`packages/fungi/memory/src/owner-journal.fungi`, `packages/fungi/memory/host/owner.mjs`) and the durable ledger. A torn or unsynced record must refuse, not replay as committed. Reproduced in Slice 1 (`1b8bb9b7d`).
- [x] **RD-3979 tamper-evident hash-chained logs:** Link each owner-journal and refusal-ledger record to the digest of the previous record so a silent historical edit, deletion or reordering is detected and refused. Missing chain evidence is UNKNOWN and exits `-1`. Reproduced in Slice 1 (`1b8bb9b7d`).
- [x] **RD-3978 fencing tokens / distributed locks:** Enforce a monotonic fencing token alongside the existing `(epoch, allocationId, generation)` binding in `packages/fungi/memory/src/unified-allocation-ownership.fungi`, so a stale holder that resumes after a pause is denied. This does not resume the deferred independent epoch protection work without owner direction. Reproduced in Slice 2 (`c4d7de3c1`).
- [x] **RD-3980 idempotency keys:** Make memory operations replay-safe and deny a repeated refund or replayed mutation (`packages/fungi/memory/src/release-idempotency.fungi`, unified allocation refund gate). Reproduced in Slice 2 (`c4d7de3c1`).
- [x] **RD-3977 two-phase commit in-doubt refusal:** A cross-repo commit left in doubt by coordinator failure must refuse fail-closed rather than guess commit or rollback. Coordinated rollback remains deferred pending owner direction. Reproduced in Slice 4 (`292e2bd41`).
- [x] **RD-3981 property-based testing:** Add deterministic property-based checks (round-trip, invariant, oracle) beside `packages/fungi/core/mutation-testing/`. Property checks complement, and do not replace, fail-closed mutant classification. Reproduced in Slice 5 (`6a826f448`).
- [x] **RD-3986 runtime secret zeroization, with reinforced RD-1414 and RD-1506:** Define `SecretBuf` ownership and volatile wipe boundaries on every exit path, accounting for dead-store elimination and copies the runtime cannot prove erased. Reproduced in Slice 3 (`b50ed5540`). RD-1414 and RD-1506 remain as recorded elsewhere in this TODO.
- [x] **AutoPrize numerical-error prediction, formal verification, compiler engineering and memory alignment:** Use numerical error prediction as a pre-benchmark rejection rule for unsafe `.fungi` v2 / GIR v2 numeric schedules, and check page/linear-memory alignment in page-rounded accounting. AutoPrize kernel-speed priorities 1–3 stay in the AutoPrize lane. Reproduced in Slice 6 (`7b5ae719a`).
- [x] **FrontierOR OptArgus and algorithm-configuration pitfalls:** Use modelling-error detection and benchmark anti-overfitting controls when validating mathematical claims and benchmark comparisons. The papers are checklists, not ingested RDs. Reproduced in Slice 7 (`8fa83d6ef`).

### Owner-ceremony and sign-off gates (awaiting Phillip's approval)

- [ ] Deleting the 27 tracked `.d.ts` files now covered by `@galerina/fungi-schemas`.
- [ ] Retiring `packages-ts/`. TypeScript files stay in place until the owner explicitly instructs otherwise.
- [ ] Decoupling the read-only `lyth-weaver` frontend evidence pins.
- [ ] #05 / #11 / #15 owner-decision consolidation.
- [ ] Root-signing key rotation and the minimum-serial floor.
- [ ] Step Y, Step Z and DEPLOYMENT HOLD decisions. All remain on hold.


**Historical 21 December checkpoint.** Follow the [shared roadmap](ROADMAP.md#memory-completion-plan)
in order after the owner restarts work. The [exit rule](ROADMAP.md#every-logic-path-requires-an-exit)
applies to every logic path in the project. No deployment or Step Z change
is authorised.

- [x] **1. Check authority first.** Finish RD-3579 at the real caller with
  synthetic inputs. Distinguish absent grants, incomplete evidence and valid
  grants without effect permission. Check each evidence verdict, the final
  decision and the effect count. Done for synthetic inputs in Slice 9
  (`f74140012`); a real ACL is not authenticated.
- [ ] **2a. Prove termination for every logic path.** Cover straight-line
  work, short circuits, calls, loops, recursion, waits, retries, state changes,
  cleanup and recovery. Record a bound, a responsible caller and exactly one
  terminal outcome. [008](examples/golden/008-while-bool-guard.fungi) shows
  an explicit exit after iteration. Test zero iterations, no progress, lost
  replies, late completion, shutdown and cleanup failure under an independent
  timeout. Slice 10 (`6ee2b4221`) implements bounded verification and
  runtime enforcement for all ten classes; whole-language lowering coverage
  remains open.
- [ ] **2a. Check branch exits.** Follow [001](examples/golden/001-bool-if.fungi)
  for a Boolean `if` with a terminal false return and
  [003](examples/golden/003-result-match.fungi) for `match` with an explicit
  final `_ => return Err("MODE")` or the appropriate typed exit. Every arm
  returns. Use all three [K3 check arms](examples/golden/004-k3-check.fungi).
  Only UNKNOWN (`ambig`) represents uncertainty. Preserve the evidence and
  exit K3 `-1` at enforcement unless every required check authorises the effect.
  Forbid `elseif`, `else if`, `elif`, `try`, `catch`, `throw`, cached decisions,
  `NULL` and `NaN`. Test missing or permissive exits at source and after
  lowering. Review the golden runner and runtime file changes before refreshing
  the saved evidence. Prove typed Verdict execution separately.
  Slice 11 (`e87337f2e`) implements bounded source, GIR, WAT and WASM
  verification for these branch exits; whole-language coverage remains open.
- [ ] **2b. Restore compatibility.** Trace the five SLIDE V2-C/D failures to
  the first divergent value. Preserve full Int32 range, explicit absence and
  budget refusals. Require 12/12 and independent #06 route evidence.
  Slice 12 (`d8f56343d`) traces all five failures, fixed on the Galerina side by
  `9e7482b58`, and verifies compatibility through a restricted Galerina
  verifier while keeping the passive-public compiler boundary from `77e2be487`.
  Left open: updating SLIDE's own test harness awaits Phillip's explicit
  permission since SLIDE is read-only, and the #06 signed Int64 minimum
  remainder hold remains.
- [ ] **3–4. Close the host failure paths.** In
  `packages/fungi/memory/host/owner.mjs`, replace exception-based handling
  of journal creation, write, sync, verification and close with explicit
  outcomes. Prove caller enforcement for both raw UNKNOWN and DENY. Check
  interruption before and after recording a refusal. A failed record must
  block reuse even if the supervisor restarts.
  Slice 13 (`6fd76e179`) implements the explicit lifecycle outcomes, caller
  enforcement and durable write-ahead intent, verified with synthetic inputs.
  This is bounded engineering evidence.
- [ ] **3–4. Own the allocation from reservation to release.** Replace
  caller-supplied totals with trusted, atomic, page-rounded accounting.
  Bind epoch, allocation and generation across the host and Rust worker.
  Test the last-page race, worker death, wipe failure, quarantine, double
  refund and restart. Migrate callers and demonstrate that bypasses fail.
  Slice 14 (`c3ab3019e08171d5159082257089f06643fdf940`) implements the allocation lifecycle ledger and integrates
  it with the owner, governed memory and unified allocation ownership paths.
  This is bounded synthetic evidence only; the wider item remains open.
- [ ] **5–6. Prove closure.** Reconcile M01–M20 by behaviour and run #13
  against independent references. Verify widths, trit decoding and copy
  custody. Resolve the [remaining host and evidence issues](architecture/memory-completion-post-mr30-2026-12-21.md#remaining-work),
  including the Rust reservation assertion. Recheck the exact candidate
  before asking for separate Step Y, Step Z and deployment decisions.
  Slice 15 (`f025b473532f70fdeba94e3df3b4de8ac49d7977`) adds bounded behavioural reconciliation for M01–M20,
  widths, trit decoding and copy custody, and enforces the Rust process-wide
  secret reservation cap. This is bounded synthetic evidence only; the wider
  item and separate Step Y, Step Z and deployment decisions remain open.

## 2026-12-20 Independent Audit Follow-ups (Work driver remains PAUSED; RD-3579 first when unpaused)

- [x] **Quick audit fixes landed locally (2026-12-20, `t1285u`, uncommitted):** #01 mandatory `FUNGI-INT-OVF-001` CLI refusal, #02 exact `BigInt` static discharge in `invariant-discharge.ts`, #03 explicit `UNKNOWN` coverage in `i32-range-checker.ts`, #07 structured `typeMismatch` narrowing classification, #08 per-call WASM trap-reason reset, #09 dedicated `$fungi_checked_neg_i32` preserving `0 - x` subtraction identity, #10 canonical K3 wire conversion (`internalVerdictToK3Wire`/`k3WireToInternalVerdict`) in `gpu-governance`, #12 structured diagnostic verification in `computeAutoFix`, #16 repo-owned overflow test fixture + regressions, M01 `auth-verify-e2e.fungi` fail-closed `freeStep(0, 1) != 118` + negative test, M04 `secret_wipe.rs` 64-write + 64-read ordering verification.
- [x] **#04 K3 `IMPLIES` mandatory evidence-completeness gate & local proof artifact:** Store the derived K3 truth-table/algebra proof artifact locally in-repo and enforce a mandatory evidence-completeness gate alongside policy evaluation so `(UNKNOWN => ALLOW) OR DENY` can never bypass missing evidence. Landed locally 2026-12-21 in `packages/fungi/core/k3-derived-ops/` and `docs/architecture/k3-derived-ops-proof-2026-12-21.md`. Bare Kleene `IMPLIES` keeps both fail-open cells and is not an admission result. `k3ImpliesRequiringEvidence` returns ALLOW only when `evidenceComplete == 1` and both operands are decided. Not pushed. DEPLOYMENT HOLD and Step Z flags unchanged.
- [ ] **#05 / #11 / #15 Hygiene & decision register:** Consolidate December owner decisions, reconcile `ROADMAP.md` / `TODO.md` local-vs-committed statuses once committed, and clean up RD identifier collisions (`RD-0266`, `RD-0755`, `RD-0873`, and missing legacy RD references) in `ZTF-Knowledge-Bases`.
- [x] **#05 Galerina half (2026-12-21, local, not pushed):** `docs/ROADMAP.md` and this file now record local Galerina commits `688e76725`, `4ee77035c`, `b8fe57cdc`, and the A4-Galerina commit that lands #04. Already completed locally by Grok Bot and not redone here: SLIDE `d16ddab`, lyth-weaver `36db16e`, ZTF-Knowledge-Bases `9f4ae70ee` (`RD-0266` → `RD-3948`, `RD-0755` → `RD-3949`, `RD-0873` → `RD-3950`, plus `RD-3947` ingestion). Historical rows kept. DEPLOYMENT HOLD and Step Z flip flags were not altered. December owner-decision consolidation beyond this status sync is not claimed by this row.
- [ ] **#06 SLIDE Int64 V2-C/V2-F integration before Step Y.** SLIDE has local execution and packaging at `d16ddab1d6`. Verify the full Galerina route, including refusal at every i32-only boundary. Cross-repository sign-off remains open.
- [ ] **#13 Mandatory cross-repo parity & reference-twin testing:** Require cross-repo parity (`Galerina` <-> `SLIDE` <-> `lyth-weaver`) and reference-twin verification before activating proof-carrying optimization certificates or eliding runtime checks.
- [ ] **Host integration qualification:** Qualify local `gpu-governance`, `runtime-invariants`, and `compute-pacing` pure-`.fungi` modules through independent host-integration evidence before claiming production integration.
- [ ] **M03 Unified owner-issued allocation/generation identity:** Replace divergent generation schemes (`.fungi` per-slot release counter, Rust store-wide `u64` insert counter, TS name lookup) with one authoritative owner-issued allocation identity verified at every layer. The new Galerina owner entry checks identity and reserves a next generation. External ownership parity and legacy caller migration remain open. DEPLOYMENT HOLD and Step Z unchanged.
- [ ] **M05 Operation-based secret custody:** Close consumer-copy secret custody gaps so delivered buffers remain bounded/tracked or explicitly record custody limitations. The local owner gate denies untracked positive copies. Consumer-side enforcement and hardware assurance remain open. DEPLOYMENT HOLD and Step Z unchanged.
- [ ] **M08 Consumed handle retention:** Measure and bound retained memory from repeated consumed handles and quarantined allocations. Local M08 checks total retention. M18 bounds consumed handles and M19 bounds quarantine bytes independently. A 65-second synthetic retention run is recorded in the memory conformance observations. Longer workloads and physical platform qualification remain open. DEPLOYMENT HOLD and Step Z unchanged.
- [ ] **5-class memory lifecycle & M01–M20 verification programme:** Implement the common memory ownership/lifecycle contract across Galerina, SLIDE, and lyth-weaver and execute all 20 verification requirements (M01–M20, including stuck-byte quarantine, generation exhaustion without wrap, concurrent secret lease refusal, lease expiry at exact deadline, cancellation while worker active, restart after uncertain release). The Galerina owner entry composes twenty named local checks. The mapping and remaining work are in `docs/architecture/memory-completion-post-mr30-2026-12-21.md`. Cross-repository verification remains open. DEPLOYMENT HOLD and Step Z unchanged.
- [ ] **Automated mutation-testing module (owner `t1352u`, logged 2026-12-21):** Build a proper mutation-testing module inside the testing framework, run automatically and passively with the normal test command, covering both Galerina project code (compiler, runtime, and pure-`.fungi` governance modules) and user apps written in `.fungi`. Requirements: compile each planted fault from a copy in a temporary directory so working trees stay clean and untouched; fail closed (a mutant that does not compile, times out, or cannot be classified counts as unresolved, never as killed); recompile every mutant from `.fungi` to `.wasm` and judge kills only by behavioral test failures, not by manifest SHA-256 or rebuild byte-identity pin checks, which fail on any source byte change; report behavioral mutants and equivalent mutants separately (an equivalent mutant changes no output for any input and cannot be caught by a behavioral test); keep a per-claim mutant catalogue (dropped or widened guards, boundary off-by-one, DENY-over-UNKNOWN dominance, out-of-domain and wire `-128` admission, cancel/worker withholding, AND-to-OR swaps); restore and re-hash sources after every run. Motivation: the independent Row B2 check found six behavior-changing `memory-envelope` mutants that the delivered suite’s behavioral tests did not catch. Slice 16 (`d8805b4b5265540446a760cd0efad7ad9676c91e`) adds passive behavioural mutation testing in `packages/fungi/core/mutation-testing/`, integrated with the root test runner, the test framework and `galerina test`. It is enabled by default for full Galerina test runs and for `galerina test`; core and named package runs enable the project catalogue with `--mutations`. `--no-mutations` disables the new phase. The default project catalogue covers selected compiler, runtime and memory-envelope modules: 13/13 behavioural mutants killed, with 1 separately reported equivalent mutant consistent with the tests. `packages/fungi/core/mutation-testing/wasm/passive_mutation_gate.wasm` is 756 B, 0 imports, SHA-256 `cfc4abd23ee4081077e79d95ab852bb0e28faa37b9dbce8011adbd9d34bd2c77`, byte-identical across two builds, and its source passes strict type and governance checks. Targeted sequential tests passed 40/40 twice. Targeted mutations killed 48/48 behavioural mutants of the new gate (2 declared equivalent mutants reported separately) and 12/12 host-runner mutants. Bounded synthetic engineering evidence only: support is limited to standalone pure scalar `.fungi` modules, and the full repository test suite was not run. DEPLOYMENT HOLD, Step Y and Step Z are unchanged.

### Modularity & Language-Neutral GIR v2 / Future C Frontend Concept (logged 2026-12-20, owner `t1286u`)

- [ ] **Standing requirement:** Keep Galerina, SLIDE, and lyth-weaver strictly modular for future projects.
- [ ] **Formalise canonical GIR v2** as an independent, versioned, language-neutral semantic interface (decoupled from `.fungi` syntax) so SLIDE and lyth-weaver act as a language-independent zero-trust execution platform.
  Bounded follow-up: Slice 35 (`571c9035baba605ac4f2e1a1ea688dfd02c3315a`) preserves compiler contract privacy, audit, limits and effect metadata in GIR v1 and GIR v2; see the Slice 35 record above. Broader GIR v2 formalisation remains open.
- [ ] **GIR v2 Native AOT Backend (LLVM / Cranelift, logged 2026-12-25, owner `t1444u`):** Lower canonical GIR v2 directly to native machine code with statically proven fixed-size array bounds (zero runtime bounds checks) and admitted hardware intrinsics (`SHA-NI` / `AVX2`), enabling pure CPU `.fungi` workloads to match or beat native Rust while preserving every K3 exit, `UNKNOWN` handling, and type invariant. DEPLOYMENT HOLD and Step Z unchanged.
- [ ] **`.fungi` v2 Language Evolution (logged 2026-12-25, owner `t1454u`):** Evolve `.fungi` alongside canonical GIR v2 to eliminate remaining JS host glue while keeping strict zero-trust invariants (mandatory explicit exit on every branch/match/loop, K3 `+1`/`0`/`-1` fail-closed semantics, `UNKNOWN` withheld): (1) **Memory protocols, governed pointers & memory-blocker slingshot (`t1455u`)** — use v2 language standards and capabilities to unblock open M03/M05/M08/M01–M20 memory requirements directly in the language instead of host workarounds: capability-checked views & governed pointers (replacing raw `(base, len)` ints and manual `65536`-byte guards), writable bounded slices (`Slice.write*`), affine ownership and arena/extent handles with unified owner-issued allocation/generation identity (M03), bounded consumed-handle/quarantine retention (M08), and compiler-enforced secret custody & zeroization on every exit path (M05, replacing host-side `mem.fill(0)`); (2) **Zero-trust & security boundaries** — typed non-granting host capability ports (`fs`, `sqlite`, `clock`, `wasm-load` where observation cannot grant) and zero-import structured value records / multi-value returns; (3) **Post-quantum readiness** — native constant-time byte/slice primitives, domain-separated hashing, and crypto-agile post-quantum KEM/signature boundaries; (4) **Hardware compatibility, soft limits & thermal governance** — first-class K3 hardware/thermal/power/soft-limit admission envelopes (pause/resume/hard-stop thresholds, CPU/memory headroom ceilings, passive hardware ALLOW evidence gating, and guaranteed clean exit on refusal). DEPLOYMENT HOLD and Step Z unchanged.
- [ ] **Decouple frontend evidence pins:** Refactor `lyth-weaver` Galerina-specific evidence pins (e.g. `tools/route/scalar-route-binding.ts:216`) into a frontend-agnostic adapter interface.
- [ ] **Future concept track (after current roadmap milestones):** Checked C subset frontend (`Clang LibTooling -> ownership & zero-trust checks -> canonical GIR v2 -> SLIDE + lyth-weaver`) alongside Galerina, translating supported C constructs into governed memory handles/lifetimes rather than raw unchecked pointers. Phased sequence:
  1. Formalise GIR v2 as an independent, versioned language interface.
  2. Implement a small deterministic i32 C subset frontend.
  3. Run differential parity comparing equivalent C and Galerina programs on SLIDE.
  4. Introduce checked arrays, structs, and bounded loops.
  5. Introduce governed pointers, allocation, and memory lifetimes.
  6. Integrate `lyth-weaver` via the frontend-agnostic adapter interface.
  7. Benchmark against GCC/Clang/native execution and evaluate compatibility with open-source C subsets.

### Passive GPU/Tensor-Core Offload, SIMD & Split Verifier Track (logged 2026-12-20, updated 2026-12-21 after Review 1)

- [x] **Passive offload through local `b8fe57cdc` (2026-12-21, status sync; the Review 1 row below stays as the historical snapshot):** `packages/fungi/core/passive-offload/wasm/passive_offload.wasm` is `2,091 B`, SHA-256 `072b2701179b3fbb7ce5b43e69e90e3a27b7a67ee8c209d4f452ac11bd5bc8c9`. GPU admission requires `temp < min(75 °C, slowdown − 15 °C)`. Equality with that ceiling is refused. Slowdown `40..48 °C` selects no GPU tier. `spotCheckCount` must equal `comparedCount`. Full ISO/IEC 21031 SCI is not claimed. The three-suite gate recorded at that commit was `69/69`. Not pushed.
- [x] **Core passive offload gate + Review 1 fixes & honest live RTX 2060/AVX2 benchmark landed (2026-12-21):** Hardened pure-`.fungi` `packages/fungi/core/passive-offload/` (`wasm/passive_offload.wasm` `1,682 B`, `24/24` unit tests): fixed `i32` energy truncation (`computeEnergyIntensity10uJ`), eliminated `-1000` sentinel collision (`-999999` + `isValidEfficiencyInput`), aligned `< 75 °C` GPU boundary, separated routing refusal codes (`-10`/`-11`) from K3 verdicts (`-1`/`0`/`1`), added exact-verification mode and full governance evidence (`util <= 65%`, `throttleFlags == 0`, telemetry freshness `<= 2000 ms`), and withdrew premature ISO/IEC 21031 SCI claims. Updated `bench/run-benchmark.mjs` + `bench/opencl_gemm.py` + `BENCHMARK.md` with real live HWiNFO CPU + `nvidia-smi` telemetry, NumPy `2.5.2` AVX2/BLAS CPU baseline, verifier-chosen random distinct coordinates over SHA-256-verified immutable GPU output, cold-setup/verify timings, and `5 ms` duty gaps.
- [x] **`i32-range-checker.ts` loop-floor + division soundness fix (TS-freeze exception `t1337u`):** Fixed `isMonotonicNonNegShrink` and `whileStmt` `leRelations` preservation so divisions after a floor clamp invalidate `minFloor` and floor clamps invalidate stale `a <= b` relations; added 3 regression tests (`15/15` passing in `i32-overflow-prevention.test.mjs`).
- [x] **Phase 28 (Step 1) — Opt-in WASM `v128` SIMD kernels (ordered BEFORE Phase 23 GPU; TS-freeze exception `t1337u`):** Added `packages-ts/galerina-core-compiler/src/wat-simd-kernels.ts` (`k3_meet_v128`, `k3_join_v128`, `k3_negate_v128`, `k3_invalid_mask_v128`, `f32x4_dot`) with `wat-phase28-simd-v128.test.mjs` passing (`100%` K3 truth-table parity preserving wire `-128` vs internal `0` + `f32x4` dot parity). Next: auto-vectorize `lockstep-pure` Canonical GIR loops into `v128` in `wat-emitter.ts`.
- [ ] **Passive GPU-Shaping Layer (shared Canonical GIR -> SLIDE substrate):** Lower bulk K3/trit ops to branchless 2-bitplane `(pos, neg)` ops (zero warp divergence + NVIDIA `LOP3.LUT` fusion + WASM `v128`, retaining full integrity protection for stored governance verdicts), store bulk vectors in flat SoA typed buffers, and tag uniform effect-checked pure loops `lockstep-pure` in Canonical GIR so future frontends (e.g. C) inherit eligible SIMD/GPU lowering.
  Bounded follow-up: Slice 32 (`dddf053b7abd802f912e85bda2147e388299de7f`) implements a standalone verified two-bitplane K3 lowering checker for bounded caller-supplied loops; see the Slice 32 record above. Compiler, SLIDE and GPU integration remain open.
  Bounded follow-up: Slice 34 (`b575062efed27cbcc5ce9cb5bd85dadc44d7b745`) derives purity and uniformity evidence from compiler output for a bounded subset of pure integer flows; see the Slice 34 record above. SIMD, SLIDE and GPU integration remain open.
- [ ] **Phase 23 — Portable WGSL / WebGPU backend (after Phase 28 WASM `v128` SIMD):** Replace `packages-ts/galerina-target-gpu` plan-only stub with a GIR -> WGSL emitter for `lockstep-pure` parallel/matrix kernels, hash-pinned and passively routed via `passive_offload.wasm` (Tier 2).
  Bounded follow-up: Slice 33 (`0ab01dc23e5b686dfc94b9a5d4af3b4e67e0349f`) implements a standalone verified WGSL backend for bounded parallel K3 and integer matrix kernels with passive Tier 2 routing; see the Slice 33 record above. Compiler and WebGPU runtime integration remain open.
  Bounded follow-up: Slice 34 (`b575062efed27cbcc5ce9cb5bd85dadc44d7b745`) extracts bounded kernels from compiler output and passes recognized K3 kernels to the WGSL backend; see the Slice 34 record above. General integer and matrix extraction and WebGPU execution remain open.
- [ ] **Tier 3 GPU Tensor-Core backend (FP16 / INT8 / INT4 matrix ops):** Add verified PTX/CUDA or WebGPU subgroup-matrix lowering for dense linear algebra and ML workloads routed to Tier 3 (`>= 50 MFLOPs`) under the `< 75 °C` / `>= 15 °C` thermal cushion and `<= 65%` power/util caps.
- [ ] **Split untrusted-GPU worker + independent CPU verifier architecture:** Standardize process-isolated GPU execution (GPU worker emits immutable SHA-256-checksummed output bundles; separate CPU verifier independently selects verification coordinates or runs Freivalds/full-matrix verification through `verifyOffloadResult` and `gpu_governance.wasm` before admission).
  Bounded follow-up: Slice 24 (`3582561c2a16a9d3c93c5809241a741e69d27944`) implements standalone full-output verification for bounded sorting, minimum search and integer matrix multiplication; see the Slice 24 record above. Process isolation remains open.
- [ ] **Zero-Trust Bitcoin Mining Acceleration (faster than Rust without breaking K3, logged 2026-12-25, owner `t1444u`):** Treat the hash-pinned Turing (`sm_75`) PTX/CUDA kernel (`btc-cuda-ptx-sha256d`) or pinned `SHA-NI`/`AVX2` native plugin as an untrusted candidate-finding oracle while `.fungi` owns 100% of control, admission, and verification: (1) issue coarse-grained K3 batch leases (32M–128M nonces per launch) only when HWiNFO thermals, ZMQ tip freshness, and payout/template integrity all return `+1` (`0`/`-1` withholds immediately); (2) use precomputed SHA-256 midstate, register-resident 16-word rolling message schedule with `shf.r.wrap`, early target-word exit, and double-buffered async CUDA streams over flat fixed-size ABI structs; (3) independently recompute full SHA-256d and verify `hash <= target` and coinbase/payout commitment in pure `.fungi` before admitting `submitblock`. DEPLOYMENT HOLD and Step Z unchanged.
- [ ] **Close remaining passive-dispatch coverage gaps (2026-12-23):** raw pure WASM and governed interpreter calls through the primary `galerina.mjs` CLI use terminable workers and renewable K3 sessions. All developer CLI compiler child commands use renewable passive CPU sessions and terminate on refusal or cancellation. The supported compiler package root routes `run()` through a terminable worker and `serve()` routes each flow handler through that public entry. `runCore()` is internal to the package barrel and is used by the already-supervised governed worker. Normal compiler and core-runtime-WASM package roots no longer export direct interpreter, raw WASM invocation, host-creation or instantiate APIs, and the helper that bundles low-level WASM capabilities; semantic tests use an explicit repository-only harness. The audit passes 63 policy/evidence/static checks, 22 supervisor lifecycle checks, 4 CLI process checks and 5 compiler API checks. This is synthetic evidence, not hardware qualification. Remaining work: qualify the real CPU evidence provider and key, provide a safe worker-compatible cancellable contract for caller crypto callbacks (currently explicitly refused), supervise or bound serve preflight/listener startup, prove machine-wide thread accounting, connect Lyth production scheduling without changing SLIDE/VOK authority, and audit every supported production route including `galerina-core-runtime::createGovernedRuntimeExecutor`, which remains a synchronous injectable seam without passive-supervisor integration. Its installed consumers and production reachability must be established before exposing it as a supported execution path. The internal test harness is not a security boundary against direct filesystem access. Do not claim production completion while live evidence is unavailable or any supported route remains unqualified.
- [ ] **Keep Lyth thread scheduling non-authorizing until production boundary exists:** `worker_coordination.fungi::planLythWorkerQuotaK3` currently clamps an untrusted Lyth count after K3 gates, but Lyth-Weaver has no production scheduler wired to Galerina's supervisor. Any future integration must source policy, OS headroom and all K3 evidence independently, account aggregate concurrent reservations, preserve VOK/SLIDE ownership, and demonstrate cancellation/exit before releasing capacity. Lab scheduler results and the Fungi quota hint alone are not dispatch authority.

## Owner-priority K3 review — 2026-12-12

- [ ] **The independent review caught a K3 distinction that needs correcting:** review how ACL/policy evaluation distinguishes a known negative result from unavailable evidence. Reference: **RD-3579**.
  - A requested grant absent from a complete, current, authoritative ACL applicable to that request is **DENY**.
  - Unavailable or incomplete entitlement evidence is **UNKNOWN**. A missing entry in a known complete ACL is different from an unavailable ACL.
  - Both withhold an effect, but their logical composition differs: `DENY AND UNKNOWN = DENY`; `UNKNOWN AND UNKNOWN = UNKNOWN`. A positive grant still needs its required applicability checks and separate effect authorization.
  - Review the owning evaluator, evidence-completeness contract, current verdict codec and consumers. Verify separate cases for a known absent grant, an unavailable/incomplete ACL and a valid applicable grant; include a control that incorrectly maps both negative cases to UNKNOWN.
  - **Status: REVIEW RECORDED locally 2026-12-21, not production clearance.** No hand-written `.fungi` evaluator under `packages/fungi` distinguishes a known absent grant in a complete ACL from an unavailable ACL. `packages/fungi/core/k3-acl/` records that distinction and is not wired into memory evaluators or `packages-ts`. Live host integration remains UNVERIFIED. DEPLOYMENT HOLD and Step Z flags were not altered. Logical verdict labels here do not specify wire bytes or numeric trit payloads.

## Finish-up status — 2026-10-29 (work paused 08:28 GMT)

Historical source in AI-RESTART, `HANDOVER-20261029.md`. Reconciled with
`HANDOVER-20261103.md`, prompt 08 and [current checks](ROADMAP.md#october-handover-reconciled-on-21-december)
on 21 December. The [current work order](#memory-completion) takes precedence.

- [x] MEM-R3..R10 merged (R9 VOK trap parity `d78df0bbc`, cargo 186/0).
- [x] **Lock drift on main:** fixed `dbc6b6271` (lock + code-index regenerated, generated-only).
- [x] K3 merges landed in Galerina `fcf67d527` and SLIDE `e2a0873`. The earlier preparation failure is historical. Step Z remains unchanged.
- [x] MEM-R13 and R14 added `vok-lmb-check` and `vok-lease-audit`. The synthetic reference checks passed under Linux.
- [x] The owner rejects replies 110 and 111 for operations 0–6. The arena quarantines malformed active responses except for terminal disposal.
- [x] MEM-R19 H5 passed on the tested WSL2 host. The separate zero-before-unmap test passed there as well.
- [ ] Prove coverage for every caller, including refused reuse after a restart, journal integrity and the distinction between disposal and confirmed wipe.
- [ ] Recheck zero-on-release and process protection on each intended deployment target. Resolve the Rust second-reservation failure separately.
- [ ] Retain owner signing decisions for D-2, D-3 and delegation renewal. Verify the active rotation policy and deadlines before relying on them.
- Codex local branches pushed as-is; diverged memory-consolidation pushed as `codex/memory-consolidation-20261007-local-20261029`. Not merged.

## Not for now (deferred)

- [ ] (Deferred, not for now) HTTP/3 support (QUIC) - owner request 2026-10-30; no work scheduled. Related: `quic` is declared-but-not-admitted in `packages-ts/galerina-core-network/TODO.md`.

## RD-1413/1414/1415 split gate — 2026-10-27

Status sync only; it closes no RD. RD-1413/1414/1415 stay **[!] HOLD /
NON_AUTHORIZING** for deployment; only the code-level gate changes.

- [x] **CODE gate lifted, Step Y evidence only.** The S11 re-adjudication of the
  composed route at main `697f6eb5b` (clean WSL clone, local = GitHub) is CODE
  level PASS-WITH-NOTES: strict check 22/22 memory units; flow (175),
  code-registry, history and code-index `--check` all pass; 26 memory suites
  859 pass / 0 fail / 1 opt-in skip; composed receipt regenerated byte-identical;
  closure evidence hashes unchanged; drift rc 0. Verdict
  `S11-readjudication-697f6eb5-20261026.md` (Grok scratch, SHA-256 prefix
  `DD45DC54E56A2975`); KB RD-1413/1414/1415 state lines updated to match.
  This is evidence for the WebAssembly/WAT compatibility path (Step Y) only. It
  is not evidence for SLIDE runtime enforcement (Step Z, owned by SLIDE and
  cross-checked by the VOK bolt-on) and grants no production clearance.
- [ ] Main has since moved to `a10baa893` (memory-folder allowlist and registry
  delegation serial 2). That delta was not re-adjudicated by S11; rerun S11 on
  the current main before citing the gate for anything past `697f6eb5b`.
- [!] **DEPLOYMENT HOLD stays on, with typed UNKNOWNs:**
  - (a) the owner's real-credential receipt (`realCredential` UNKNOWN, composed
    outcome 106 Indeterminate) plus the RD-1296 A-E and WASM-Q1 owner decisions
    (6/6 UNRESOLVED);
  - (b) the owner's offline T8 membership root signature (signer UNKNOWN; refuses
    with 25 until signed).
  Neither is faked or signed by Grok.
- Rejected options: lifting the whole gate because suites are green (synthetic
  coverage is not a real operation); citing checker results as runtime memory
  enforcement; keeping the code gate closed although every code-level row
  passes.

## Registry rotation policy - 2026-10-27 (branch `grok/registry-rotation-policy-20261027`, pushed for review; merge needs owner yes)

- [x] Built the policy-based rotation tooling so delegations never lapse and the owner rarely signs:
  schema/format/threat model in [`docs/security/registry-rotation-policy-v1.md`](./security/registry-rotation-policy-v1.md),
  fail-closed verifier `packages-ts/galerina-framework-app-kernel/src/registry-rotation-policy.ts`,
  `.fungi` decision twin `src/self-hosted/registry-rotation-policy.fungi` (checker-clean, differential-tested,
  NOT build-wired, #143), issuer/ceremony CLI `scripts/registry-rotation-cli.mjs` (`--self-test` uses throwaway keys).
  Nothing was signed or activated; no min-serial floor was raised.
- [ ] **Owner: ONE root-signing ceremony** for the rotation policy (steps in the paste-ready prompt
  `rotation-policy-ceremony-prompt-20261027.md`). The policy's `anchor` is serial 2 of `f3172a48372bfb23` and its
  `firstRotation` moves the registry to the Galerina key `0da09262513e2a8d`, so the SLIDE cross-project key
  issue closes as part of the first issuance. This replaces the "Serial 3 before `2027-01-25T15:45:00.000Z`" item
  once the policy is signed AND the first delegation is issued by `2027-01-18T15:45:00.000Z`
  (anchor end minus the 7-day minimum overlap; later is refused as a gap).
- [ ] Generate/designate the **issuer key** on a dedicated machine (outside the repo) and publish its public bundle
  to `governance/` before the ceremony; decide custody and revocation drill.
- [ ] Publish the `0da09262513e2a8d` public bundle (`export-public`) and admit it; re-sign the auth manifest and
  index under it (the separate publication step).
- [ ] Opt-in `registry-runtime.ts` loading of `galerina-registry-delegation/v2` + the policy (default off); until
  then the existing v1 loader is the only consumer. Then decide the min-serial floors.
- [ ] Owner decision: `gen-package-standard-manifests.mjs --write --accept-lock-drift` for the new tracked files
  (changes `governance/flat-package-root-lock.json`); not taken silently.
- [x] Rebased onto main `ef5ee1d3d` after `grok/docs-s13-split-gate-20261027` merged, then pushed (one-branch rule).
- Limitation: renewing the policy needs a fresh root-signed anchor; see the doc, section 9.

## Registry delegation serial 2 — 2026-10-26

- [x] Owner root-signed serial 2 of the registry delegation on 2026-10-26: root
  `21415420b447e219` to operational key `f3172a48372bfb23`, roles
  `package-manifest.sign` and `registry-index.sign` only, active
  `2026-10-27T15:45:00.000Z` through `2027-01-25T15:45:00.000Z` (90 days). Stored as
  `governance/registry-delegation-f3172a48372bfb23-v2.json` (SHA-256 `7C0D674D58F690F33CDCB6F142D14F3C42F8C292FB4C6B2A06E58012AD550E13`)
  with its unsigned draft `...-v2.unsigned.json`, alongside serial 1
  (`...-v1.json`, expires `2026-10-28T15:45:00.000Z`). The 24 h overlap keeps
  serial 1 valid until its own expiry. Verified with
  `scripts/registry-authority-cli.mjs verify`: accepted at `2026-10-28T00:00:00.000Z`
  with `--min-serial 1`, refused at `2026-10-27T15:00:00.000Z` (not yet valid).
- [x] `registry-runtime.ts` now loads every `registry-delegation-<keyId>-v<N>.json`
  (it only matched `-v1.json` before). A rotation-bound load is pinned to the
  serial of its authenticated accepted artifacts; a bootstrap load uses the
  highest serial whose window contains the verification instant. The chosen
  delegation is still fully verified (signature, window, floor, revocation, pins).
- [ ] **Owner decision: raise the min-serial floors to 2.** Deliberately NOT done.
  Until it is raised, serial 1 is still accepted until `2026-10-28T15:45:00.000Z`
  and a rolled-back serial-1 delegation is not rejected on serial alone.
- [ ] **Serial 3 before `2027-01-25T15:45:00.000Z`**, or the registry has no
  active delegation. Prepare it so it overlaps serial 2 the same way.
- [!] **Open cross-project key issue.** `f3172a48372bfb23` is the **SLIDE** key (private file `env.slide-hybrid-f3172a48372bfb23`) and it is also the key that signs Galerina's registry. That is an open cross-project key issue (one key serving two projects). Galerina's own dedicated hybrid key `0da09262513e2a8d` (generated 2026-09-19, not yet root-delegated or admitted) is the proposed replacement. Serial 2 does not resolve this; it only renews the existing delegation.
  Needed (owner): decide the migration, root-delegate `0da09262513e2a8d` through a
  new ceremony after custody receipts and public-bundle admission, re-sign the
  auth manifest and index under it, then let the `f3172a48372bfb23` delegation lapse
  or revoke it. No part of this is started.
- [ ] The accepted registry generation and index are still bound to serial 1
  (index issued `2026-07-30T16:33:10.307Z`). Serial 2 does not re-sign them;
  moving the accepted artifacts to serial 2 needs the open crash-safe
  re-activation work below.

## K3 wire lock-step chapter — 2026-10-28

Status sync only; it closes no RD and releases no authority. It records the
K3 gaps plan rows (SuperGrok rows on `grok/k3-wire-lockstep-20261027`, each
block-checked and ACKed by Grok Bot, merged under full auto with a backup
first). Production is GIR -> SLIDE; VOK
(`packages-ts/galerina-core-runtime/native/vok-authority`) is the Rust checker
beside SLIDE and is not part of the production build.

- [x] **Steps 1-4 + LS** merged to main (fast-forward `52bff543f..65d18ca21`,
  then code-index regen `69ee7ae79`):
  - Step 1 (`ad16b69b`): SLIDE S1 fixture v2 copied into the VOK vectors,
    byte-identical, pinned by sha256.
  - Step 2a (`81dd5c36`): VOK `decode_wire_u8` single unsigned-read codec
    (`0x01` ADMIT, `0xFF` DENY, `0x80` UNKNOWN, bare `0x00` refused) plus
    the signed wrapper.
  - Step 2b (`9fe2bfdd`): VOK `from_lattice` / `to_lattice` with exhaustive
    matches and a u8 bare-`0x00` counter test.
  - Step 2c (`b6efbabd`): `decode_legacy_frame_pure`, versioned-frame parity
    with SLIDE `decodeK3WireFrame`; N1 clock-aware test fix `1b3593db`.
  - Step 3 (`8bc98301`): `k3-wire.fungi` codecs; T1/T2 test binding to the
    shared fixture (`76ed4f96`).
  - A2 (`64f3b99f`): trusted clock `<= 0` (including `-1`) and non-calendar
    dates fail closed as `LEGACY_CLOSED`.
  - LS (`4c865ccb`): the K3 lock-step gate. It reports `LOCKSTEP_GREEN` only
    when Galerina's fixture copy matches SLIDE main, and refuses skew, so a
    SLIDE/VOK mismatch blocks a Galerina K3 merge.
- [x] **A2-F** (`c469ee1b`, lock refresh `cc787aa3`) merged to main
  (`afb60b099`, code-index regen `93ba3e58f`): the trusted clock is i64 Unix
  seconds UTC; `1798761599` accepts, `1798761600` (2027-01-01T00:00:00Z)
  refuses; fixture and LS pins match SLIDE `93cb840`.
- [x] **K3-S5** merged to main (`d02135e0b`): see the 2026-10-26 wrap-up row
  below; block pass conv+pin+copies 23 pass / 0 fail / 4 todo, products sync
  5/5, vok-authority `cargo test --lib` 125 pass / 0 fail / 7 ignored,
  `flat-package-root-lock` REFERENCE_LOCK_VERIFIED, LS `LOCKSTEP_GREEN`
  against SLIDE main `93cb840`, `code-index --check` clean.
- [x] Backups before each merge are on the D: drive
  (`pre-k3-merge-20261027`, `pre-a2f-merge-20261028`,
  `pre-s5-merge-20261028`, verified git bundles with SHA256SUMS).

Open follow-ups (low; none blocks the merged rows):

- [x] **K3-SH r2** (2026-10-28): merged to main `4499645c2`. Stale wat-q5n T14
  AGENTS path, wat-q6 T1/T7 emitter+line pins, wat-q2 T13 emitter pin, and
  the 14 self-hosted-type-checker misses closed on that merge.
- [x] **K3-SH r3** (2026-10-28): merged to main `4499645c2`. envLookup/envBind
  secret.read closed on main `19e061568`; leftover `k3sh-r3-selfhost-env-shape`
  recorded. wat-q6 T10 parked. OPEN-S5/S6 Work driver.
- [x] **K3C-2** (the K3-COPIES compiler change below): owner go-ahead 2026-10-28 07:46 GMT.
- [x] **VOK wrapper cap race** (step 2c note N2): done 2026-10-28 on
  `grok/vok-k3-followups-20261028`. `Trit::decode_legacy_frame` now goes
  through `decode_legacy_frame_counted` (pure decode plus one compare-exchange
  per accepted read, retried on contention), so racing callers cannot pass
  the cap; red tests first in `vok-authority/src/k3_frame_counter.rs`
  (16 threads x 64 calls x 25 rounds land exactly on the cap).
- [x] **`VOK_TRIT_INVALID` literal hygiene** (step 2a note B2): done
  2026-10-28. `VOK_TRIT_INVALID` and `VOK_TRIT_LEGACY_CLOSED` are named
  constants in `lib.rs`; a structural test refuses a raw literal in the
  non-test code of `lib.rs`, `k3_frame.rs` and `lattice.rs`.
- [x] **Bridge-flag mutant** (step 2c): done 2026-10-28. The pin
  `bridge_flag_is_pinned_open_until_the_step_z_sunset` fails when the
  legacy bridge constant is flipped; the Step Z sunset changes it on purpose.
- [x] **Frame epoch format:** DONE K3-EP (2026-10-28), R&D rec 4 of
  `rd-trusted-clock-linux-time-20261027.md` section 5. Canonical frame epoch
  is i64 Unix seconds UTC. YYYYMMDD is a marked transitional legacy input
  (real Gregorian date in `[20261027, 20991231]` as 00:00:00Z). Fail closed
  on `<= 0`, unparseable, below the trusted floor or above the ceiling.
  `k3-wire.fungi` and VOK accept both forms; TS remains frozen cite-only.
  Display `LEGACY_UNKNOWN_ZERO_EXPIRY_EPOCH` is kept. Shared fixture v3.
- [x] **K3-CW trusted-clock conversion + serial windows:** DONE 2026-10-28
  on `grok/k3-frame-epoch-20261028` (continues K3-EP). Frame-side legacy-0
  expiry restored as defence in depth: a framed 0 whose epoch, normalised to
  unix seconds (YYYYMMDD as 00:00:00Z), is at or after
  `LEGACY_UNKNOWN_ZERO_EXPIRY_UNIX_S` 1798761600 closes; the process-clock
  gate stays. WASI realtime `u64` ns -> i64 unix s (floor / 1e9) lives in
  VOK and SLIDE; Fungi Int cannot hold WASI ns or the `i64::MAX` overflow
  edge, so `k3WasiRealtimeNsToUnixS` is fail-closed on the whole Int domain.
  Serial windows: SLIDE/VOK parse ISO 8601 / RFC 3339 with mandatory Z
  (`2026-10-27T15:45Z` = 1793115900), half-open `[start, end)`; fungi takes
  civil Ints. Pure library — not wired into registry delegation. Shared
  fixture v4 names `FIXTURE_SCHEMA_VERSION` separately from
  `K3_WIRE_HEADER_VERSION`.
- [x] **K3-AL** (2026-10-28) on `grok/k3-frame-epoch-20261028` (continues
  K3-CW). P9 typed alert record `{code,alert,readsAfter,frameHeaderVersion}`
  through one no-op sink per tree (`UNKNOWN(no audit sink)`). P6 Math.min
  fold sites rewritten as `k3FoldAdmission` in SLIDE. Display-only unix s
  -> YYYYMMDD (never decoder input). Sunset dry-run: pure decoder takes the
  bridge flag; `bridge=false` closes every legacy-0 row. Legacy-0 path is
  marked off the golden path by 2027-01-18 (nothing deleted). N-e fixture
  20261231 open / 20270101 closed through the `.fungi` path. N-f fungi WASI
  helper contract `UNKNOWN(fungi-int-cannot-hold-wasi-ns)`. Shared fixture
  schema 5.
- [x] **K3-RC** (2026-10-28) on `grok/k3-frame-epoch-20261028` (continues
  K3-AL). N-i strict bridge: `.fungi` opens only on `bridge == 1`. JS stays
  `=== true`; Rust stays bool. Fixture rows bridge=2 / -1 closed in all
  three trees. N-j Rust `catch_unwind(AssertUnwindSafe)` around emit; JS
  try/catch plus throwing and mutating-record tests. Bounded in-memory
  alert recorder ring N=64, frozen snapshot `{tallies, recent, dropped,
  frameHeaderVersion}`. Default sink stays the no-op.
  `K3_ALERT_SINK_STATUS` stays `UNKNOWN(no audit sink)` until a SLIDE
  production admission/lease/receipt path exists (the JS VOK reference
  model in `verified-object-kernel.mjs` is not that path). Merge-prep:
  merged origin/main `4499645c2` (not rebase). Shared fixture schema 6.
- [x] **K3-RX** (2026-10-28) on `grok/k3-frame-epoch-20261028` (continues
  K3-RC). N-m survey: a later K3 alert evidence digest would bind in SLIDE
  `src/typed-package-execution-receipt-v3.mjs` function
  `executePreparedDetachedScalarVok` (receipt fields ~728-764, `receiptDigest`
  helper 460, inspector `inspectTypedPackageExecutionReceiptV3` 788). Do not
  change that schema in this row. The JS VOK reference model in
  `verified-object-kernel.mjs` is not a production receipt path.
  `k3-alert-evidence` v1 builder in JS/VOK; fungi
  `UNKNOWN(fungi-cannot-sha256-alert-evidence)`. N-n panic=unwind pin.
  N-o JS recorder stores a frozen copy. Shared fixture schema 7.
- [x] **K3-MK** (2026-10-28) on `grok/k3-frame-epoch-20261028`. Merge
  origin/main `40de24627` (commit `4f98adcc0`, parents `38afae1e9`+`40de24627`).
  Audited fold sites (strong Kleene; none weak): SLIDE `src/k3-wire.mjs`
  `k3FoldAdmission` 726 AND, `k3FoldJoin` 738 OR, `k3WireAnd` 766,
  `k3WireOr` 773, `k3WireNot` 780, `k3WireGate` 786; Rust `k3_frame.rs`
  `k3_wire_and` 224 Trit.min, `k3_wire_or` 229 Trit.max, `k3_wire_not` 234,
  `k3_wire_gate` 244; `lib.rs` `authority_verdict` 954 `.min()` and
  gate_outcome 1078 `.min()` listed unchanged; `.fungi` `k3-wire.fungi`
  `k3WireAnd` 397, `k3WireOr` 423, `k3WireNot` 449, `k3WireGate` 465.
  N-q `k3AlertEvidenceUnknownReason` = 4. Shared fixture schema 8.
- [x] **K3-RB** (2026-10-28) on `grok/k3-frame-epoch-20261028`. Additive
  opt-in `k3AlertEvidence` on SLIDE receipt v3
  `executePreparedDetachedScalarVok` (typed-package-execution-receipt-v3.mjs).
  VOK `verify_receipt_k3_alert_evidence` constant-time compare. Fixture schema
  9 receiptBinding rows (with-field, without-field, tampered-digest,
  wrong-schema, wrong-version). N-t
  `packages-ts/galerina-tower-citizen/tests/prebuild-k3-strong-kleene-pin.mjs`
  plus `npm run prebuild:k3-sk-pin`; pin test imports it. Fungi stays
  UNKNOWN(fungi-cannot-sha256-alert-evidence). K3_ALERT_SINK_STATUS stays
  UNKNOWN(no audit sink).
- [x] **K3-WV** (2026-10-28) on `grok/k3-frame-epoch-20261028`. N-w merge
  origin/main `10b96b2a6` (commit `be670c452`, parents `221fffabf`+`10b96b2a6`).
  Decision: frame header is the on-wire `wireVersion`; Galerina package
  artifact `k3WireVersion` is the carrier. SLIDE caller
  `decodeK3PackageFrame` in `src/k3-wire.mjs` (FD-13). Survey of unframed
  `decodeK3Boundary` gates: publication-loader 568, package-compiler 231,
  flat-package-abi 481, structured-counted-loop-body-vok 167,
  vok-component-boundary 118/120/511/513. Receipt v3 does not decode frames.
  VOK `verify_k3_wire_version_carrier`. `.fungi` `k3WireVersionCarrier()` = 1;
  `k3WireVersionCarrierAgree`; TS frozen `UNKNOWN(ts-frozen-emitter)` reason 5
  (`three-valued-governance.ts`, `trit-gates.ts` do not emit). Fixture schema
  10. N-v: pin awaits `prebuildK3StrongKleenePin` then dynamic-imports
  fixture and dist; `tscBin` walks to repo-root `node_modules/typescript/bin/tsc`
  and refuses a bare `tsc`.
- [x] **K3-PW** (2026-10-28) on `grok/k3-frame-epoch-20261028`. N-x merge
  origin/main `bad441e9c` (commit `14d9be5a9`, parents `878552d9f`+`bad441e9c`).
  Decision: the carrier must actually travel. `.fungi`
  `k3PackageArtifactWireVersion()` = 2 (canonical) is the field SLIDE loads;
  `k3EmitPackageArtifactCarrier` refuses unknown. SLIDE production loaders
  `publication-loader` 568, `package-compiler` 231, `flat-package-abi` 481,
  `loop-body-vok` 167, `vok-component-boundary` 118/120/511/513 route through
  `decodeK3PackageGate` -> `decodeK3PackageFrame` with a canonical wrap so
  bare 0 stays INVALID (F1). Additive `k3WireVersion` on publication artifacts.
  TS frozen `UNKNOWN(ts-frozen-emitter)` reason 5 at
  `three-valued-governance.ts:1`, `trit-gates.ts:1`,
  `receipt-bound-slide-build.mjs:50`,
  `production-boot-composition-candidate.ts:29` (Step Y/Z). Fixture schema 11
  `packageArtifactFrames` e2e rows. N-z prebuild compiler tsc error names
  `npm install / npm run build` in `galerina-core-compiler`.
- [x] **K3-CR** (2026-10-28) on `grok/k3-frame-epoch-20261028`. N-ac merge
  origin/main `c20cbbf6c` (MEM-R2 test+evidence). Decision: the carrier the
  gate uses is the one on the artifact being loaded. Present known carrier
  must agree with any frame header (else INVALID). Absent carrier during
  Y-to-Z falls back to canonical 2, counted and capped like the legacy-0
  bridge (`ABSENT_CARRIER_FALLBACK`, reason 6 in `.fungi`), never silently.
  `.fungi` `k3AbsentCarrierFallbackVersion()` = 2;
  `k3PackageArtifactWireVersion()` remains the emitter field. No other
  `.fungi` package-artifact builder exists. TS/mjs emitters stay
  `UNKNOWN(ts-frozen-emitter)` reason 5 at
  `three-valued-governance.ts:1`, `trit-gates.ts:1`,
  `receipt-bound-slide-build.mjs:50`,
  `production-boot-composition-candidate.ts:29` (Step Y replaces each).
  Fixture schema 12 `packageArtifactGates`. SUNSET the absent-carrier
  fallback at Step Z with the legacy-0 path. Do not touch
  `packages/fungi/memory`.
- [x] **K3-CC** (2026-10-28) on `grok/k3-frame-epoch-20261028`. Decision:
  the loaded artifact or spec carrier decides wherever one exists; the
  module constant is only for sites with genuinely no artifact or spec.
  Publication-loader early request check is shape-only; gates decode once
  against the selected artifact. Absent-carrier fallback counted once per
  load. Optional `k3WireVersion` on flat-package-abi admission, loop-body-vok
  specs and vok-component-boundary specs. Remaining CONSTANT-CARRIER:
  `src/checked-fungi-package-compiler.mjs:exactGates`. Fixture schema 13
  `descriptorSpecCarriers`. VOK `decode_k3_package_gate` legacy + 0 is
  UNKNOWN. Do not touch `packages/fungi/memory`.
- [x] **K3-CE** (2026-10-28) on `grok/k3-frame-epoch-20261028`. Decision:
  the loaded artifact or spec carrier decides everywhere; the module
  constant is retired. `K3_CONSTANT_CARRIER_SITES` is empty.
  Publication-loader binds decode carrier to the loaded artifact
  (absent-both equal, mismatch INVALID). Early refusal paths decode
  without counting absent-carrier. Compiler compile/execute request takes
  optional `k3WireVersion`. Fixture schema 14 `compilerRequestCarriers`
  and `loaderCarrierBindings`. VOK `k3_wire_versions_agree`. PRE-BUILD:
  `k3-strong-kleene-pin.test.mjs` has 7 `it()` cases; an 8-count appears
  when a directory glob also collects the tower-citizen dist overlay from
  `prebuildK3StrongKleenePin()` (`tsc -p tsconfig.k3-sk-pin.json`). The
  STATUS block uses the explicit file path and reports 7. File unchanged.
  Do not touch `packages/fungi/memory`.
- [x] **K3-SZ** (2026-10-28) on `grok/k3-frame-epoch-20261028`. DECISION
  KEEP 0 UNTIL STEP Z (PROVISIONAL, decidedBy Grok Bot, overridableBy
  Phillip): prepare the flip without making it. Process constants
  `LEGACY_UNKNOWN_ZERO_BRIDGE` and `ABSENT_CARRIER_FALLBACK_BRIDGE` stay
  true. N-aj: present-unknown-on-both agrees and still refuses INVALID.
  SLIDE dry-run sites (injected options, no production flip):
  `src/checked-fungi-package-publication-loader.mjs`,
  `src/checked-fungi-package-compiler.mjs`,
  `src/flat-package-abi.mjs`,
  `src/structured-counted-loop-body-vok.mjs`,
  `src/vok-component-boundary.mjs`.
  Readiness: `node scripts/k3-step-z-readiness.mjs` in SLIDE. VOK
  `resolve_k3_package_carrier` / `decode_k3_package_gate_opts` take
  explicit fallback and bridge inputs. Fixture schema 15 `stepZDryRun`.
  F5 lattice-0 write sites stay OPEN (SLIDE TODO F5 file:line). Do not
  touch `packages/fungi/memory`.
- [x] **K3-FP** (2026-10-28) on `grok/k3-frame-epoch-20261028`. DECISION
  KEEP 0 UNTIL STEP Z: SLIDE helper `k3ExternalVerdictOut` plus process
  constant `K3_EXTERNAL_WIRE_OUTPUTS = false`. Production outputs stay
  lattice 0. Injected `{ stepZ: true }` returns `k3LatticeToWire`
  (UNKNOWN -> -128; ALLOW/DENY unchanged). VOK `k3_external_verdict_out`
  takes `step_z` as an explicit input, not a constant. Nine INDETERMINATE
  sites routed in SLIDE (AUTH 5 plus 4 extra). Fixture schema 16
  `externalOutputs` (unknown-today 0, unknown-stepz -128, allow 1, deny
  -1) identical bytes both repos. `K3_WIRE_HEADER_VERSION` stays 1.
  UNKNOWN=-128. option-B and strong Kleene unchanged.
- [x] **K3-ZR** (2026-10-29) on `grok/k3-frame-epoch-20261028`. Merged
  origin/main `e287e3492` (MEM-R3) as a merge commit (N-ao). Did not
  edit `packages/fungi/memory`. SLIDE N-am goldens 9/9 through real
  entry points; copy-only Step Z rehearsal; readiness
  `rehearsalScript` true and `goldenPinnedSites` `9/9`. cargo
  `k3fp_external_verdict_out_e2e` already covers AUTH (d); no new
  cargo test. Process constants stay true/true/false. Fixture schema 16.
- [x] **K3-ZT** (2026-10-29) on `grok/k3-frame-epoch-20261028`. Merged
  origin/main `1ab0d1608` (S6-1 D-2 fuse signature gate) as a merge
  commit. Did not edit `packages/fungi/memory`. SLIDE N-ar nested TAP,
  N-ap computed readiness, N-as lattice-0 arm, N-aq PIN/BREAK. Copy-only
  rehearsal: base 294/0/10/307; step1 294/0/10; step2 260/34/10; step3
  260/34/10; rollback matches; verdict NOT_READY; 34 BREAK OPEN-ZT-1..34
  (absent-carrier close). OPEN-ZR-K3R-7 closed. OPEN-ZR-F5-CUMULATIVE
  stays for compiler :656/:781. cargo none added. Fixture schema 16.
  Process constants stay true/true/false. Flip stays Phillip's call.
- [x] **K3-ZU** (2026-10-29) on `grok/k3-frame-epoch-20261028`. Merged
  origin/main `c5ec5b5e8` (MEM-R4/R5 arena steps) as a merge commit.
  Did not edit `packages/fungi/memory`. SLIDE N-au gate default from
  process LEGACY, N-av threaded production carrier, N-aw golden
  self-check. Copy-only rehearsal READY: base 296/0/10/309; step1
  296/0/10; step2 296/0/10; step3 296/0/10; rollback matches.
  OPEN-ZT-1..35 closed. OPEN-ZR-F5-CUMULATIVE closed. cargo none
  added. Fixture schema 16. Process constants stay true/true/false.
  Flip stays Phillip's call.
- [x] **K3-ZV** (2026-10-29) on `grok/k3-frame-epoch-20261028`. No
  Galerina merge (origin/main still `c5ec5b5e8`). Did not edit
  `packages/fungi/memory`. SLIDE N-ax removes fail-open Threaded
  substitution; N-ay threads real owned/receipt/spec carriers;
  N-az re-proves compiler :656/:783 at step3. Copy-only rehearsal
  READY: base 310/0/10/324; step1 310/0/10; step2 310/0/10; step3
  310/0/10; rollback matches. Re-opened then closed OPEN-ZT-1..34
  with real carriers (0 remain; no PIN reclassify). OPEN-ZT-35
  stays closed (N-au). OPEN-ZR-F5-CUMULATIVE closed. cargo none
  added. Fixture schema 16. Process constants stay true/true/false.
  Flip stays Phillip's call.
- [x] **K3-ZW** (2026-10-29) on `grok/k3-frame-epoch-20261028`. Merged
  origin/main `ec33550f5` (MEM-R6 release/re-alloc as arena steps) as
  a merge commit. Did not edit `packages/fungi/memory` (those files
  arrived via merge). SLIDE N-ba F5 title pins, N-bb plain-object
  ownedCarrier, N-bc producer-carrier inventory, Step Z flip packet
  (`docs/k3-step-z-flip-checklist.md` mirrored here; SLIDE
  `scripts/k3-step-z-flip-plan.mjs --dry-run`), sunset clock alerts,
  N-bd pre-build (prebuilt core compiler + tsc in node_modules).
  cargo none added. Fixture schema 16. Process constants stay
  true/true/false. Flip stays Phillip's call.
- [x] **K3-ZX** (2026-10-29) on `grok/k3-frame-epoch-20261028`. No
  Galerina merge (origin/main still `ec33550f5`). Did not edit
  `packages/fungi/memory`. SLIDE N-be live-clock sunset guard, N-bf
  effective alert date 2027-01-01T00:00:00Z next to 2027-01-18 and
  EXPIRY_EPOCH 20261231, N-bg inventory classification cells,
  merge-readiness packet (`docs/k3-merge-readiness.md` mirrored here).
  Lockstep checks SLIDE expiry/removal unix against Galerina dates.
  cargo none added. Fixture schema 16. Process constants stay
  true/true/false. Flip stays Phillip's call. Merge stays Grok Bot.
  ZX-4 is designed to go red from 2027-01-01T00:00:00Z while a bridge
  is still true; that red is the sunset alert, not a regression.
- [x] **K3-ZY** (2026-10-29) on `grok/k3-frame-epoch-20261028`. No
  Galerina merge (origin/main still `ec33550f5`). Did not edit
  `packages/fungi/memory`. N-bh merge-tree `--write-tree --name-only`,
  N-bi `GALERINA_ROOT` documented, N-bj ZX-4 red-by-design, N-bk date
  comment next to lockstep constants, post-merge runner
  `scripts/k3-post-merge-check.mjs`. cargo none added. Fixture schema
  16. Process constants stay true/true/false. Flip stays Phillip's
  call. Merge stays Grok Bot.
- [x] **K3-ZZ** (2026-10-29) on `grok/k3-frame-epoch-20261028`. Merge
  origin/main `76297af31` (MEM-R7) with `--no-ff`; regen code-index;
  lock `--write` then `--check`. Did not edit `packages/fungi/memory`
  content brought in by the merge. N-bn post-merge now includes
  merge-readiness and SLIDE whole-dir baseline. Merge rehearsal
  `scripts/k3-merge-rehearsal.mjs` in temp clones only. cargo none
  added. Fixture schema 16. Process constants stay true/true/false.
  Flip stays Phillip's call. Merge stays Grok Bot.
- [ ] **OPEN non-K3** SLIDE v2c/v2d Option-wrap recorded in SLIDE
  `tests/known-red-baseline.json`. Not a K3 row.
- [ ] **Step Z flip checklist** (Phillip's call; do not run this row).
  Packet: `docs/k3-step-z-flip-checklist.md` (mirrored from SLIDE) and
  SLIDE `node scripts/k3-step-z-flip-plan.mjs --dry-run`.
  ZX-4 goes red from 2027-01-01T00:00:00Z while a bridge is true by
  design (sunset alert, not a regression).
  Readiness required: `legacyUnknownZeroReads` 0,
  `absentCarrierFallbackReads` 0, `bareLegacyZeroRefusals` 0,
  `f5RoutedSites` complete (`9/9`), `goldenPinnedSites` `9/9`,
  `rehearsalScript` present true, `externalWireOutputs` false,
  producer-carrier inventory unrecorded 0.
  Order: (1) `LEGACY_UNKNOWN_ZERO_BRIDGE = false`, (2)
  `ABSENT_CARRIER_FALLBACK_BRIDGE = false`, (3)
  `K3_EXTERNAL_WIRE_OUTPUTS = true`. Delete nothing.
  Rollback: restore the three constants to true / true / false.
  Keep legacy-0 removal (by 2027-01-18), absent-carrier sunset and F5
  OPEN until the flip. Do not touch `packages/fungi/memory`.
  Pre-build (N-bd, N-ai): a fresh clone needs the prebuilt core
  compiler and `tsc` under `node_modules`; then
  `node packages-ts/galerina-tower-citizen/tests/prebuild-k3-strong-kleene-pin.mjs`
  and the explicit path
  `packages-ts/galerina-tower-citizen/tests/k3-strong-kleene-pin.test.mjs`
  (7 tests; a dist glob can report 8).

## Fungi memory chapter wrap-up — 2026-10-26

Status sync only; it closes no RD. RD-0361 and RD-1413/1414/1415 stay **[!] HOLD /
NON_AUTHORIZING**. The 2026-10-22 status list below is historical.

- [x] S21 divergent-bind clash table merged to main (`1dcbe26ca`).
- [x] T8K per-region ephemeral keys
  (`packages/fungi/memory/src/region-keys.fungi`) merged to main
  (`469e6f49b`; red `83d3baeea`, green `2aaf22058`).
- [x] K3-UNKNOWN-NOT-ZERO U2 merged to main (`523169c6b`): Galerina writes
  UNKNOWN as -128 (0x80) when a verdict crosses a boundary as a byte, never 0.
  The VOK checker
  (`packages-ts/galerina-core-runtime/native/vok-authority`) refuses a bare 0
  (`VOK_TRIT_BARE_LEGACY_ZERO`) and reads legacy 0 as UNKNOWN only inside the
  versioned wire frame. The cross-repo K3 conformance gate passes against SLIDE
  main `9179c6d`.
- [x] SLIDE K3 UNKNOWN bridge (owner option B, framed-only legacy 0) merged to
  SLIDE main `9179c6d` with Phillip's one-time yes (2026-10-26 13:40 GMT).
- [x] **K3-S5 (Step 5):** four `.fungi` consumers (`cert-gate.fungi`,
  `admission-feedback.fungi` packages-ts + products twin,
  `governance-decisions.fungi`) import `k3-wire.fungi`; UNKNOWN goes through
  `k3UnknownWire()`; no bare `-128` wire literal. Products twin stays
  byte-identical.
- [x] **K3-COPIES (U8) / K3C-2:** compiler writes `Verdict.Unknown` as
  `(i32.const -128) (; Verdict.Unknown ;)` at the WAT byte boundary;
  interpreter messages use `Unknown(-128)`; `hardening-residency.ts`
  `UNKNOWN: -128` (frozen TS reference, changed because K3-COPIES test 3
  requires it; epistemic Unverified stays 0 as `UNVERIFIED`);
  `inference-governance.fungi:7` documents UNKNOWN as the -128 wire value.
  `k3-copies-red.test.mjs` todos dropped and pass, plus sign-extension,
  `load8_s`, serialization, and unsigned-read fuzz.
- [ ] **SLIDE-K3-SUNSET at Step Z:** before SLIDE becomes the default execution
  path, remove SLIDE/VOK legacy-0 acceptance and switch SLIDE's external
  outputs from 0 to -128 (owner F5: they stay 0 until Step Z). P2 expiry is
  2026-12-31 / 20261231; unix exclusive 1798761600 (2027-01-01T00:00:00Z);
  1798761599 accepts; 1798761600 refuses; delete the path by 2027-01-18.
  The SLIDE sunset red test flips when this lands.
- [x] **consensusTritN note:** a split or empty quorum is UNKNOWN by
  construction (`c0940fec9`, `b498128eb`), which fails closed but is
  audit-noisy; a unanimous 0 is NEUTRAL. The three-valued governance header
  already states it; recorded owner-visible in
  `docs/architecture/k3-lattice-decisions-2026-10-28.md` §2 (2026-10-28).
- [x] **SUPERSEDED 2026-10-28 ~17:00 GMT (Phillip + external security review): Galerina K3 is
  strong Kleene, DENY AND UNKNOWN = DENY; see `docs/architecture/k3-lattice-decisions-2026-10-28.md`
  section 3.0. Follow-up: align frozen TS `vAnd`/`vOr` and `effective-verdict.fungi` /
  `verdict-or.fungi` (still infectious).** *(Follow-up DONE 2026-10-28 for `.fungi`: both shipped flows are now
  strong Kleene. KNOWN DIVERGENCE kept on purpose: frozen TS `vAnd`/`vOr`/`allOf` in `three-valued-governance.ts` and
  `galerina-auth` `compose.ts` stay infectious; they are a reference only. See lattice doc 3.0.)* Earlier text: **Deny AND Unknown trade-off:** with the pinned infectious `vAnd`
  (`6adf84b8e`), DENY AND UNKNOWN = UNKNOWN (still refused), so DENY is not
  absorbing when UNKNOWN is present. Recorded as an owner-visible decision in
  `docs/architecture/k3-lattice-decisions-2026-10-28.md` §3, contrasting
  `trustMeet` (REFUTED absorbs, `89cfa6039`) and VOK `.min()` (Refuse absorbs);
  the `galerina-auth` README composition text now matches `compose.ts`.
- [x] **Runtime half of the memory guarantees (SLIDE):** alias, wipe and lease
  enforcement belong to SLIDE production code and are cross-checked by VOK off
  the production build. Galerina checker evidence proves language-level memory
  rules only and must not be cited as runtime enforcement. Ownership table in
  `docs/architecture/k3-lattice-decisions-2026-10-28.md` §4 (2026-10-28); the
  SLIDE-side enforcement work itself stays with SLIDE.
- [ ] Migration steps: Step X = WebAssembly + TypeScript, Step Y = WebAssembly +
  .fungi, Step Z = SLIDE + .fungi. WebAssembly/WAT pieces off the golden path
  are kept and marked, not deleted.

## Fungi memory closure-path status — 2026-10-22

Status sync only; it closes no RD. RD-1413/1414/1415 stay **[!] HOLD /
NON_AUTHORIZING** (the HOLD boxes below are unchanged).

- [x] Integration line `0e2f6d1c` (fungi-memory integration + ABI fix) merged
  to main (`2583c07`).
- [x] Code-registry refresh (crr, `a2155a67`) merged to main (`fc7c4bd`),
  code-index regenerated (`c271b58`).
- [x] Memory knowledge-gap fixes KG-01/KG-05/KG-06 (`ee0df0ee`) merged to main
  (`05eb37a`); code-index regenerated (`1284a28d`).
- [x] S1 / brief 47b auth-verify end-to-end
  (`grok/fungi-auth-verify-e2e-20261021`) merged to main (`f919e1dbd`).
- [x] S2 test harness (`grok/fungi-test-harness-s2-20261022`) merged to main
  (`cf7fc2178`); code-index regenerated (`8f5158ff8`).
- [x] **FUNGI-NAME-002 duplicate-flow rule (S2):** done under the owner ruling
  of 2026-10-22 (no renames). S2-DUP-01..07 check clashes inside an import
  closure; S21 (`1dcbe26ca`) froze the shared clash table
  (`packages/fungi/memory/tests/s2-harness/clash-table.mjs`).
- [x] **OPEN-S2-2 unit-qualified naming (S22, 2026-10-28):** decided (full
  auto, zero-trust default) to keep the names and make the unit-qualified
  flow-registry key (`kernel.applyClock`, `auth-verify-route.applyClock`) the
  identity of a flow, as in `docs/registry/crr-01-decision.md`. New global guard
  `packages/fungi/memory/tests/s2-harness/s2-qualified.test.mjs` (S2-Q-01..10)
  binds `build/flow-registry/flow-registry.json` to the clash table across
  every unit, not just one import closure: every cross-unit name must be
  declared, REGISTERED copies must match everywhere, DIVERGENT unit sets and
  body sha256 pins must match, and stale table entries are refused.
- [x] S3 done and merged.

## Current memory-review checkpoint — 2026-10-07

Current Galerina review pin: `302230b33990ef452688b0c383a683c770e99e52` on
`codex/rd1413-1415-coupled-route-20261004` (HEAD matches its upstream ref). The
worktree is dirty across the auth example, compiler/security/secrets-spore code,
tests and documentation, with additional untracked tests and a review report;
path-level custody and staging eligibility still need reconciliation. Preserve
all of it until that audit is done. The earlier
`f7751c852444285ae74562b1dbf59778817b6117` review is a historical pin, not the
current source. This is a new-language effort: design Fungi's memory,
ownership, aliasing, allocation and effects deliberately. TypeScript/bootstrap
tests are evidence about the prototype, not an inherent ceiling on Fungi
guarantees and not proof of runtime/FFI/host enforcement.

- [x] Initial Astra/Grok.com reviews and the expanded owner-context review
  sequence were already delivered; do not dispatch them again. Reuse the exact
  identities in the linked review checkpoint.
- [x] The Grok.com follow-up withdrew its alleged source/test contradiction;
  independent Astra adjudication confirms that the modeled behavior and test
  agree. The conservative rule to refuse disk-backed swap under `no_disk` is
  supportable without weakening the secret default. The full storage-medium
  contract and authority for any secret-loosening exception remain unresolved.
- [x] SuperGrok returned its bounded residency answer. Grok-Bot's corresponding
  answer is pinned to the earlier `d3f645fe2` revision and marked stale because
  HEAD advanced; it supplies no current review of the changed vectors. Do not
  infer review from delivery.
- [!] The owner fixed `POST /auth/verify` as the first operation on 2026-10-07;
  webhook HMAC remains a separate later candidate. Do not reopen the route
  choice. This supersedes the earlier `/secure` selection below. The selected
  route is still not a real protected operation: `verifyPasswordService.fungi`
  reads an ordinary `String` and uses a fixture hash, while the Deno adapter
  returns 503. Promote this route into the real operation with authenticated
  gateway identity, exact credential object/version authority, provider-bound
  acquisition, Fungi-owned protected bytes, and the permitted one-time result.
  Do not route a raw password through the existing ordinary Node/JSON body path.
- [!] Then bind the full authority chain, provider-open/revocation and effect/sink
  ordering, measured host/TCB and freshness authority, cleanup/reuse accounting,
  recipient/output/storage and recovery contract, crypto policy, and finite
  workload bounds. Cross-repository SLIDE/VOK, Lyth-Weaver, and relevant KB
  owner evidence still needs exact-head reconciliation.
- [!] RD-1413/1414/1415 remain **HOLD / NON_AUTHORIZING** until a real Fungi
  operation passes end-to-end compiler/runtime/FFI/host evidence and receives
  independent owner adjudication. A design choice, model answer, or bootstrap
  test alone does not close them.

## Owner-approved first-slice inputs — 2026-10-07

These owner answers choose the first-slice contract; they do not close an RD or
authorize live deployment or live protected data.

- **Operation:** `POST /auth/verify` is the first operation; webhook HMAC is
  later and separate. Historical `/secure` wording is superseded for this
  slice, not silently retained as a competing route choice.
- **Authority and custody:** Phillip is the policy/grant/revocation signer and
  interim provider, pepper/key, and recovery authority until a named operational
  identity is placed in signed deployment configuration. The conversational
  assistant is not a custodian, signer, or recovery principal. No unsigned
  policy, throwaway key, or repository key is allowed; the gateway identity
  cannot grant itself access.
- **Boundary:** outer host and administrators remain outside the trust boundary.
  Nitro Enclaves are an AWS Linux candidate to evaluate, not an approved or
  proven profile. Windows 10 has no protected-bytes path until an equivalent
  attested boundary is evidenced; verify the exact Windows edition and current
  security-update status before treating it as a production profile. A
  ciphertext-only gateway relay, decrypted only inside the verifier, is the
  recommended design to preserve the stated boundary; plaintext at the gateway
  would put that gateway inside the TCB and requires an explicit boundary change.
- **Result and recovery:** return only `matched`, `not-matched`, or `UNKNOWN` to
  the authenticated requesting gateway, at most once per operation;
  `UNKNOWN` never authenticates. Do not disclose account existence, issue
  tokens, update credentials, publish to the graph, or persist result data.
  Require an authenticated acknowledgement bound to the operation. Recovery is
  status-only and must not redisclose or retry using a consumed lease.
- **Limits:** password up to 1024 bytes (reject, never truncate), credential
  record up to 16 KiB, one active verification per worker, bounded pool/queue,
  no escaping borrows, and a 5-second execution deadline are provisional
  engineering bounds. Measure cleanup latency; expiry means refuse or
  quarantine, never presume wipe. Bring revised measured limits back for
  Phillip's sign-off.
- **Retention:** 30 days is a guess, not an accepted production period. Do not
  hard-code it as policy. Before production, document the metadata purpose and
  identifiability, justify a period, specify deletion/review behavior, and get
  the policy signed. No secrets or guessable digests belong in this metadata.
- **Deployment:** no live deployment until Phillip approves the live-deploy
  plan. Engineering may use only a controlled provider and sink with synthetic
  data until then.

The `/auth/verify` route choice is fixed, but its deployed ingress mode remains
to be evidenced: the stated outer-host threat boundary favors end-to-end
ciphertext relay and verifier-only decryption. The source, Fungi compiler,
runtime, FFI, provider, sink, accepted attestation profile, and cross-project
SLIDE/VOK receipts still need to be reconciled against the three exact RD owners.
The local R&D metadata range query returned `STALE` with per-RD `AMBIGUOUS`
decisions; that index result is not an absence claim or current acceptance.
Direct owner sources are present, but the full criteria-to-slice mapping still
needs exact-source reconciliation and an approved public extract for Astra.

See the [review checkpoint](reports/rd1413-1415-fungi-first-review-checkpoint-20261006.md)
for receipt identities, scope limits and the next bounded actions. Historical
checkbox totals below are not a freshly recomputed aggregate.

## Current checkout check — 2026-09-26

- [x] The RD-0873 worktree is dirty `main` at
  `e8f1b68235daeb6a0ec08f3639bd7e1b69af2de7`, ahead one of
  `origin/main`. This file contained **242** open Markdown
  checkboxes at the start of this reconciliation. Four historical
  RD-0234/0234b duplicate findings below are now checked, leaving **238**
  open Markdown checkboxes. The count was re-derived; implementation gates, the scan
  inventory, and the full `.fungi` corpus were not rerun in this check.
- [!] The RD-1295 / RD-1296 source slices and historical focused receipts
  below do not close their owner or independent-admission gates. Keep the
  238 remaining open rows, signing, conversion, hardware, and SLIDE/VOK authority
  on HOLD until exact-head evidence and the relevant owner decisions exist.

## Memory-security product-adoption holds — 2026-09-28, route rechecked 2026-10-02

Historical checkpoint: the `/secure` route choice and the statements below that
call `/auth/verify` unselected were superseded by Phillip's 2026-10-07 decision
recorded at the top of this file. Keep the evidence findings below; do not treat
their old route selection as current direction.

This paragraph records the **2026-09-28 evidence snapshot only**. At that time,
the KB's RD-1413–1415 isolated packets and synthetic tests were not a real,
loaded protected-data operation. The declared Fungi `POST /auth/verify` route
was fixture-backed, the Deno adapter returned 503, the service used a fixture
password hash, and the passing tests imported ignored `dist/` output without a
fresh source/build receipt. On 2026-10-05, `/secure` was selected as the
intended V1 surface. Phillip superseded that route choice on 2026-10-07 by
selecting `POST /auth/verify`; see the current owner-approved checkpoint above.
The present implementation gaps remain: the selected route still needs a real
loaded operation, authenticated caller and object/version authority,
provider/key-custodian binding, Fungi-owned protected bytes, and its permitted
recipient. These historical observations are not a current-source receipt;
recheck the three private RD owners and loaded product source before changing
any disposition.

### Owner direction — V1 zero-trust threat boundary — 2026-10-04

The owner selected the zero-trust path after being asked whether V1 must
protect against a compromised host kernel or hypervisor. Treat those layers as
untrusted for the V1 confidentiality claim: ordinary OS memory controls alone
do not satisfy this boundary. The implementation must use an attested
confidential-computing boundary on supported hosts and fail closed when that
boundary or its evidence is absent, invalid, stale, or revoked. This is an
accepted threat-model direction, **not evidence that such a runtime exists**.
For a confidential-VM profile, “untrusted host kernel” means the outer host
OS/VMM outside the attested guest. The guest kernel, measured boot chain,
firmware, and TEE implementation remain in that profile's trusted computing
base unless an additional enclave boundary removes them. Therefore a
confidential VM alone does **not** satisfy a requirement to withstand a
compromised guest kernel. Keep that distinction explicit in the threat model
and attestation measurement policy; do not call either profile “zero trust”
without naming its trusted computing base.
The owner has set the platform direction: Amazon Linux is the primary
deployment target, and the application must also run on Windows 10. This is
not evidence that the protected operation is available on every Windows,
WSL, VM, or native Linux configuration. Keep one Fungi-facing contract; a
platform backend may be admitted only when its measured/confidential boundary
meets the named threat model. Otherwise the application may run, but the
protected operation must refuse rather than fall back to ordinary host memory.
Still to approve: the exact Amazon Linux release and hardware/host profiles,
attestation trust roots, measurement policy, and refusal/recovery contract.
Windows 10 protected use is resolved as remote-only by the owner decision below;
it is not a pending local protected-operation profile. The four product holds
below remain open.

### Owner decision — production Fungi boundary — 2026-10-05

The owner selected **no TypeScript authorization/secret-gate decision logic in
the protected production request path**. A minimal TypeScript host adapter is
allowed only to load/invoke the built Fungi operation and transport
ciphertext, opaque non-authorizing references, and its typed result. It must
not decide admission, treat a host-supplied presence/success Boolean as
authority, parse secret-bearing input into JS strings/objects/byte arrays, or
receive plaintext. The TypeScript compiler may remain a build-time/bootstrap
tool; that does not make it the production decision owner.

This does **not** approve the existing `secret-gate.fungi` for cutover: it
folds host-supplied presence strings and is not the runtime byte owner. Do not
generate or switch to a Fungi twin as a substitute for wiring. First provide
the real protected runtime and versioned ABI that keep authorization,
secret-byte ownership, cleanup/reuse accounting, and recipient-bound release
inside the attested boundary; then wire the thin adapter to that exact loaded
artifact and test the actual route. The HTTP API's current JS body-buffer and
JSON-decode path cannot be placed before this boundary for secret-bearing
ingress. RD-1413–1415 remain **HOLD / NON_AUTHORIZING**. The selected adapter
rule does not identify the exact production operation and parties; those product
facts remain open. Windows protected-use mode is resolved by the owner decision
update below.

### Owner decision update — zero-trust defaults — 2026-10-05

The owner selected the zero-trust option for the remaining policy choices:

- **Windows 10 protected use is remote-only.** Windows 10 and WSL may run
  non-secret application paths or act as clients; they are not protected
  execution profiles. Plaintext must not be sent to or released into the
  Windows/WSL host. Protected execution is refused before provider entry unless
  a separately attested service, confidential client-to-service channel,
  current grant, recipient binding, and durable release/recovery path are all
  verified. There is no ordinary-memory fallback.
- **Only an explicitly approved, measured host profile may handle plaintext.**
  It must keep the outer host kernel and hypervisor outside the plaintext trust
  boundary and enumerate every remaining TCB component. Until that exact
  profile and runtime are implemented and evidenced, protected execution is
  `protected_unavailable` on all hosts, including Amazon Linux.
- **A required secret value must be a valid, positive-length byte value.**
  Missing, non-byte, and zero-length secret values are refused before consumer
  entry. An empty `secrets.require` list remains a no-secret-required no-op.
- **Failure and uncertain recovery fail closed.** A failed secret acquisition
  permanently retires that request's accessor; no nested or repeated provider
  acquisition is allowed in that request. An uncertain idempotency outcome is
  `UNKNOWN`: do not automatically retry, reacquire, or release output. A
  reservation may be released only through a durable, authoritative
  `NOT_STARTED` reconciliation, never by blind deletion. Replay requires fresh
  current authorization, and incomplete/uncertain cleanup prevents memory reuse.
  Lease/generation/accounting/cleanup state must be explicit, authenticated, and
  range-checked; missing, null, NaN, stale, or inconsistent state refuses.
  External graph/Myco projections remain locator-only, never authority.

These choices settle policy defaults, not missing product facts. The real
protected `POST /auth/verify` operation and its caller, object/version grant issuer and revoker,
provider/key custodian reference, permitted recipient, plaintext origin, exact
Amazon Linux release, and measured runtime profile still must be identified and
verified. No key bytes are needed to identify the contract. RD-1413–1415 remain
**HOLD / NON_AUTHORIZING** until one such end-to-end route passes and is
independently reviewed. The RD metadata query returned `STALE`; this decision
was recorded from the live Galerina owner files, not inferred from the index.

### 2026-10-05 deployment-profile feasibility — compatibility is not protected availability

Current vendor documentation narrows the Windows/Linux decision. Microsoft
describes WSL 2 as a Linux kernel in a lightweight, Windows-managed utility
VM; this provides a Linux ABI for development/compatibility, not evidence that
plaintext is protected from the Windows host or hypervisor. AWS documents
Nitro Enclaves with Windows Server 2016-or-later parent instances, but the
enclave itself must run Linux and its image must be built on Linux. That does
not establish a supported Windows 10 desktop parent or a local protected
operation on this Windows 10 machine. Ordinary Linux/EC2 or WSL availability
must not be converted into protected availability.

**Candidate contract, now narrowed by the owner decision above:** keep one Fungi-facing semantic
operation and expose a closed, total capability result. Only an attested,
approved protected backend may acquire the secret; ordinary Amazon Linux,
Windows 10 native, WSL 2, and ordinary VMs return `protected_unavailable`
  before provider entry. Windows 10 may run non-secret application paths and
  may act as a client to a separately attested service only when the same grant,
  recipient, release, and durable reconciliation rules are enforced end-to-end.
  The owner has chosen remote-only protected use on Windows 10; local Windows
  10 and WSL protected execution must refuse. Product holds remain open.

**Remote-client consequence (derived requirement, not a profile selection):**
if the Windows client uses a separately attested service while the parent/relay
is outside the plaintext trust boundary, TLS that terminates at that parent is
not enough. The client must verify fresh attestation and encrypt the
secret-bearing request to the attested endpoint key before sending it through
the relay; bind freshness and operation/grant/recipient context into the
authenticated protocol, and refuse before provider entry on stale or mismatched
attestation. The parent transports ciphertext only. This follows from Nitro's
attested-key/KMS flow and parent-relay model; it does not claim Galerina has
implemented that flow or select Nitro for V1.

Vendor references: [Microsoft WSL 2 architecture](https://learn.microsoft.com/en-us/windows/wsl/wsl2-about),
[AWS Nitro Enclaves on Windows parent instances](https://docs.aws.amazon.com/enclaves/latest/user/developing-applications-windows.html),
and [AWS Nitro Enclaves CLI for Amazon Linux](https://docs.aws.amazon.com/enclaves/latest/user/nitro-enclave-cli-install.html),
[AWS enclave/KMS flow](https://docs.aws.amazon.com/enclaves/latest/user/flow.html),
[AWS enclave KMS attestation policy](https://docs.aws.amazon.com/enclaves/latest/user/kms.html),
and [AWS attestation root and document](https://docs.aws.amazon.com/enclaves/latest/user/verify-root.html).

**Additional confidential-VM candidate, source-checked 2026-10-05; not selected:**
AWS documents AMD SEV-SNP on EC2 for Amazon Linux 2023, with attestation
reports signed through VCEK/VLEK chains to AMD's root of trust. The report's
launch measurement covers initial guest memory and vCPU state; it is not by
itself a receipt for Galerina's loaded application or a complete workload
measurement policy. AWS documents that an SEV-SNP-enabled instance cannot use
Nitro Enclaves or hibernation. Do not combine the two profiles in the design
without new platform evidence. This makes SEV-SNP a concrete candidate to
evaluate for keeping the outer host VMM outside the guest-memory TCB, not a
product selection or closure proof. The profile still needs an explicit trust
root and TCB (including CPU/firmware/attestation chain, measured boot, guest
kernel, runtime, verifier and key-release authority), an application-bound
freshness policy, and a Windows 10 compatibility decision. See [AWS AMD
SEV-SNP requirements](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/sev-snp.html),
[AWS SEV-SNP attestation](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/snp-attestation.html),
and the [Linux confidential-computing threat model](https://docs.kernel.org/security/snp-tdx-threat-model.html).
All product holds remain unchanged.

### 2026-10-05 Astra coupled RD-1413–1415 architecture adjudication

Read-only review of the exact dirty candidate at
`df01d4ee038f54c56647a39cdd39ca863a40eff4`: **PARTIAL / HOLD / NON_AUTHORIZING**
for all three RDs. The current route resolves a Fungi flow name and returns a
dispatch record; it does not invoke the credential service. That service reads
the request password as `String` and compares it to a fixture hash, while its
Deno adapter returns 503. The API server buffers request-body chunks into a
`Uint8Array` before channel admission, and the kernel decodes/parses JSON before
the secret gate. Therefore raw secret ingress through this ordinary JS/Wasm
path cannot satisfy the selected custody boundary; putting bytes in a later
arena does not erase those earlier copies. No live workload caller, signed
object/version grant, provider/key custodian, revoker, or permitted recipient
is evidenced, and no production `getSecret()` call site was found.

The review confirmed that the source-built TypeScript seam has candidate-only
failure cases already recorded below: provider-suppressed refusal, callbacks
after request completion, and an idempotency key stranded when admission fails
after claim. These findings justify more negative tests but do not make
TypeScript callback hardening a substitute for a Fungi-owned runtime. The
Fungi `secret-gate.fungi` remains a checker twin, not the executing byte owner.

**Dependency order:** (1) name the real operation, parties, grant, key custodian,
and plaintext-origin boundary; (2) select an attested deployment profile and
its explicit trust roots/TCB, with fail-closed refusal elsewhere; (3) prove
Fungi-owned opaque bytes, non-copying leases and cleanup, including all native
crypto scratch; (4) bind an allowlisted output to the live authorized recipient
and operation, with revocation linearized at release and uncertainty-safe
idempotency/recovery; (5) run source/build/load-pinned positive and negative
tests for the same operation, and independently review receipts. The owner has
selected remote-only protected use on Windows 10. The outer host VMM being
outside a confidential guest's TCB does not remove the
guest kernel, CPU/firmware/TEE roots, runtime, attestation verifier or key
release authority from the TCB. Product and production clearance remain held.

### 2026-10-05 current coupled-branch source pin — no Fungi production cutover

Fresh source-only recheck of dirty branch
`codex/rd1413-1415-coupled-route-20261004` at HEAD
`e1c2496f3f36d154a445ba9c302401ccaaf74bae` confirms the prior Astra review's
boundary findings on this later candidate. Exact SHA-256 pins:

| Source | SHA-256 |
|---|---|
| `packages-ts/galerina-framework-api-server/src/index.ts` | `000FC72B88A394B30886782A9B210D08512E9908184D8DFBF328C1DAC6CA7D8B` |
| `packages-ts/galerina-framework-app-kernel/src/kernel.ts` | `5C8F2EDA750F54016A6A996FD1172AE7C95D4D4FF7C7755F7BE989B50B5974EE` |
| `packages-ts/galerina-framework-app-kernel/src/secret-gate.ts` | `50BC90AE44B2F10771C99C5A8F8F8591630AD8A9A56FFF60F9B6D77077E5BB5D` |
| `packages-ts/galerina-framework-app-kernel/src/self-hosted/secret-gate.fungi` | `7317039DCD45912CEA8A5A4EED32774F0CEB389A1F9519197B55C6062E6B7B66` |

In `galerina-framework-api-server/src/index.ts`, `bufferBody` retains incoming
Node `Buffer` chunks and concatenates them to a `Uint8Array` before channel
resolution and kernel handoff. In `galerina-framework-app-kernel/src/kernel.ts`,
TypeScript decodes/parses JSON before its gate, calls TypeScript
`createSecretGate().admit()` for admission, and provides a staged JS
`Uint8Array` through `getSecret()` to handler code. The same kernel copies or
serializes response data, and the HTTP adapter creates a `Buffer` for output.
The current `.fungi` asset remains a host-presence fold, not the invoked route,
secret-byte owner, or release authority. Its differential test compares a
Wasm execution of that fold with the TypeScript gate; it is not evidence that
the app's request path invokes Fungi. No tests were run as part of this source
recheck.

This corrects the source pin in the earlier 2026-10-05 Astra adjudication,
which was recorded against HEAD `df01d4ee038f54c56647a39cdd39ca863a40eff4`;
that older pin is historical, not current evidence. The present checkout is
still dirty and this recheck does not assert that these bytes are deployed.
The user's minimal-adapter boundary still requires ciphertext, opaque
non-authorizing references, and typed results only. No generated `.fungi`,
production wiring, TODO closure, RD disposition, or production clearance is
claimed. RD-1413/1414/1415 remain HOLD / NON_AUTHORIZING.

### 2026-10-05 owner-approved ECC/RAS and bounded protected staging direction

The owner approves ECC/RAS as a host reliability layer and a bounded,
protected staging-and-verification protocol in Galerina. ECC and a second
plaintext copy are **not** zero-trust integrity or authorization controls.
Astra's two-vector follow-up was PARTIAL: corrected bytes still require normal
authentication/authorization/validation; deferred poison is not success;
fault attribution, region retirement, fatal-interruption recovery, alias
mutation prevention through final use, atomic promotion, complete resource
bounds, cleanup acknowledgement before reuse, fresh-generation/wrap refusal,
and rollback-safe leases/replay/IV state remain to be designed and proven.
Untrusted telemetry can cause conservative refusal but cannot prove health.
This is approved design direction only—not implementation or evidence that the
selected Amazon Linux confidential-compute profile can enforce it. The Astra
answer is advisory, and its submitted kernel digest had a typo; the current
source hash is corrected in
`docs/reports/rd1413-1415-coupled-review-20261005.md`. Preserve all product
holds: RD-1413/1414/1415 remain **HOLD / NON_AUTHORIZING**.

### 2026-10-05 same-stack response-encoding refusal fix — candidate only

Astra found that a provider-saved callback invoked by a handler-controlled
response getter could be refused and caught during serialization while the
kernel still published HTTP 200. RED regressions reproduced both synchronous
and queued-microtask callback attempts; the current TypeScript candidate
rechecks the monotonic failure latch at the outer response boundary and
returns 500 before sealing. Astra then found the injected audit hook runs after
that selection and could itself call the retained callback. To avoid changing
the response after an immutable audit event is accepted, the kernel now seals
the selected outcome before calling audit hooks. Post-seal retained callbacks
still refuse and cannot reacquire or invoke the consumer, but their refusal
does not rewrite the already sealed response/event. Regression coverage checks
both optional `emit` and required `commit` paths. A second test-first
regression reproduced the in-memory audit ambiguity as `503` with one already
retained event when both microtask and timer scheduling failed. The built-in
sink now treats its bounded queue insertion as synchronous acceptance and
flush scheduling as best-effort export. With capacity one, the next
reservation schedules a retry but refuses before handler effects while the
event remains charged. After its asynchronous drain, explicit `takeDrained()`
custody transfer releases capacity; the following request proceeds. The
accepted queue is volatile process memory, not durability evidence. Injected custom `AuditSink`
implementations remain contract-dependent: they must guarantee a throw means
no acceptance, or place a bounded authoritative outbox before any fallible
exporter.

Fresh verification: typecheck/build pass; the focused secret/audit/deadline/
security-closure suite passes **88/88**. The full app-kernel suite is
**437/439**: two
`fuse-compose` signature assertions fail because a revocation-required error
precedes their expected signature error. A clean-HEAD baseline was not run;
these remain unresolved, not presumed pre-existing. This is TypeScript
same-stack containment evidence only; it does not close provider-generation
binding, staging budgets, Fungi/runtime custody, host protection, cleanup/reuse,
or authorized release. No RD checkbox or product status changes;
RD-1413–1415 remain **HOLD / NON_AUTHORIZING**. Astra's independent audit
passes for the scoped sealing diff and reports no blocking finding within that
scope. It confirms the focused response and event tests and in-memory parity
for 22 package JS outputs. This does not prove deep runtime immutability: tests
verify matching captured response/event statuses. Astra's independent audit
of the built-in audit-acceptance and capacity-one retry repair is pending; custom-sink acceptance and
durable audit custody remain open. Full evidence and current pins are in
`docs/reports/rd1413-1415-coupled-review-20261005.md`.

**Superseding verification, 2026-10-05:** the earlier **437/439** result above
was corrected after tracing both assertion-precedence failures to missing test
preconditions, not by weakening the revocation gate. The isolated sync-deadline
probe now resolves `dist/index.js` from the app-kernel package directory; its
response-size case uses a 250 ms deadline so suite scheduling is not mistaken
for the intrinsic-getter behavior. Fresh typecheck and build pass, the full
app-kernel suite passes **439/439**, and the focused secret/audit/deadline/
security-closure set passes **88/88**. The `.fungi` `/auth/verify` example
checks with 0 errors/0 warnings but still uses `fixtureHash`; it does not name
the real caller/grant/provider/object-version/recipient chain. This remains
candidate evidence only, not an RD or product closure.

The live source confirms the route gap: `examples/auth-service/deno-adapter.ts`
returns **503** for `/auth/verify` with “Service bridge pending Phase 54”;
`packages-ts/galerina-framework-example-app/host/server.ts` wires only the
public greeting route. Thus a clean `.fungi` check is not an executing
protected request. The owner-selected `POST /auth/verify` surface still needs a real
operation and its caller, grant issuer/revoker, provider/key custodian,
object/version, and recipient bound before product wiring can be truthful.

### 2026-10-05 existing Fungi loader boundary — reusable mechanics only

The adjacent app-kernel package declares `secret-gate.fungi` under
`packageGraph.loadedAssets`, but its package `build` script is only
`tsc -p tsconfig.json`; this does not build or wire that Fungi asset. The
current source pins are:

| Source | SHA-256 |
|---|---|
| `packages-ts/galerina-framework-app-kernel/package.json` | `1CEFF3965F36F183D3A161CBDF03A71CB84D7BC3AE5CF43B387446E28DF83F47` |
| `packages-ts/galerina-framework-app-kernel/src/fuse-loader.ts` | `03C1EA2E80F15A1448C38885BC8D2F6676AA5341FD04634CC7AFC08F4CE05334` |
| `packages-ts/galerina-framework-example-app/host/server.ts` | `B5C71558BFBC6D0DCAB39991F70927195DFD4BCBEC6B5A7D897185B0B068071F` |

The existing `fuse-loader.ts` can instantiate admitted WASM through the Node
WebAssembly host and exposes only a numeric `i32`-handle/scalar call surface.
The inspected example caller invokes a public greeting component, not a
secret-bearing operation. Separately,
`rd0361-secret-gate-execution.test.mjs` emits and instantiates a test WASM,
then compares its verdict with TypeScript; it does not route a live kernel
request through the component loader. These are reusable loader/test
mechanics, not evidence of production Fungi decision wiring, secret-byte
custody, or a protected Linux runtime. No test was run for this source review.

Therefore the integration gap is larger than adding the twin to a build list:
the protected deployment needs a versioned request/response ABI to an actually
loaded Fungi operation inside the selected protected boundary. Any TypeScript
adapter outside that boundary must only relay ciphertext, opaque references,
and typed results. Its host must not materialize plaintext or decide
admission. The current loader cannot be called that adapter unchanged: it is
Node-hosted, in-process, numeric-only, and the example is public/non-secret.
No design approval, source change, test result, or RD closure follows from this
finding.

### 2026-10-05 legacy TypeScript SealArena page-lock boundary — not V1 custody

The adjacent `galerina-ext-secrets-spore` implementation is not a substitute
for the selected Fungi-owned protected runtime. Its `mlock.ts` source
(SHA-256
`B4B93D626BDF822D5A15DD726B59AF85254A551A5160D543EC5FC6BBB76EFEAC`)
leaves the hook unset by default; `tryMlock` then returns `false`, and it also
converts hook exceptions to `false`. `arena.ts`
(SHA-256
`7F58DEE6134CFF19CED781F3736568499683C2741AC3D7F8659FEAF49FD8011E`)
stores plaintext in JavaScript `Buffer` values in a `Map`, calls `tryMlock`
without checking its result, and makes transient plaintext copies for
callbacks. Its best-effort zeroing and optional page-lock hook are legacy
hardening, not proof of locked pages, exclusive byte ownership, or physical
erasure. No runtime test was run in this source check.

Do not reuse this path as V1 admission or report a required residency state as
`LOCKED` when the lock result is absent, false, malformed, or unknown. The
selected protected backend needs its own Fungi-owned lease/arena contract,
truthful per-allocation lifecycle/accounting state, and refusal before secret
acquisition when its named measured profile is unavailable. This source note
does not authorize a TypeScript fallback or change any RD disposition.

### 2026-10-05 Signet precedent boundary — reusable pattern, not request authority

Galerina has two relevant but non-equivalent precedents. The implemented
`scripts/lib/assurance-fabric/private-host.mjs` (SHA-256
`FE5B4FEE44D8B98ECB00C22A1F5DDAF8124DFBC49ED764EC1A9B356E820FA559`)
keeps a private Signet-like object in process-local weak state and emits a
terminal Wax Seal with `authorizing: false` and
`authentication: "UNAUTHENTICATED_REFERENCE"`. It is an assurance-reference
host, not authority to admit a real secret operation. The separate
`packages-ts/galerina-tower-citizen/src/capability-grant.ts` (SHA-256
`9B4A7294FAEF5AE32FD0AD28B9882817171E7D68059C2C8BF2EBF40BF1421363`)
signs/verifies grants over `engineId`, `capabilityMask`, and optional `grantId`;
its traced caller is the inference engine, and the current app-kernel/API-server
source has no reference to that verifier. Neither artifact supplies the
authenticated request, exact credential object/version grant, provider/key
custodian, or permitted release recipient required by RD-1413/1415.

Reuse only the patterns of private non-forgeable state, exact context binding,
explicit lifecycle, and terminal non-authorizing receipt. The product Signet
and receipt contract must be separately designed for the actual protected
operation and executed within its measured Fungi boundary; no key bytes are
needed in this design record. This source comparison changes no code, test,
TODO checkbox, or RD disposition.

### 2026-10-05 source-built SecretGate and Fungi differential recheck

On dirty branch `codex/rd1413-1415-coupled-route-20261004` at HEAD
`e1c2496f3f36d154a445ba9c302401ccaaf74bae`,
`packages-ts/galerina-framework-app-kernel` was rebuilt from the current
TypeScript source with `npm run build` (exit 0). The focused command
`node --test tests/rd0361-secret-gate-execution.test.mjs tests/secret-gate.test.mjs tests/security-closure.test.mjs tests/rd1414-sync-deadline.test.mjs`
then passed **68/68**. It includes the 14-case Wasm-vs-`createSecretGate`
decision differential and the current callback, timeout, and cleanup
characterization tests. This is candidate-only behavior on the rebuilt Node
package, not production cutover or proof of protected memory.

The passing security-closure control explicitly shows a consumer-transferred
copy survives the TypeScript gate's wipe while the kernel refuses successful
publication. Thus wiping the gate-owned staging view cannot establish
all-alias erasure. The Fungi twin still receives presence/status records,
not an opaque lease or secret bytes; the Wasm ABI used by this existing test
is host-marshalled and is not a confidential-memory proof.

**Fresh rerun on the same source pins, 2026-10-05:** `npm run build` exited 0,
then the exact focused command above passed **71/71** with zero skips. The
increase from the earlier 68/68 is the current test set, not additional
product coverage. In particular, the 14-case Fungi/WASM comparison still uses
the TypeScript `createSecretGate` as its oracle; it does not exercise the
loaded protected route or the selected Fungi-owned authorization/runtime
boundary. This is fresh candidate evidence only; it closes no RD or product
hold.

### 2026-10-05 WAMR candidate boundary recheck — ABI admission only

The separate `main` worktree at the same HEAD contains an untracked native
WAMR import validator:
`packages-ts/galerina-core-runtime/native/wamr-host/src/wamr_import_admission.c`
(SHA-256
`8C7E3A3367C46958E9C02C28D804985E85DC90B9F582A0C83996A4D87AAAE63A`)
and its header
`packages-ts/galerina-core-runtime/native/wamr-host/include/wamr_import_admission.h`
(SHA-256
`4B98CEF62F34C30797036818E07370F1295895C5E27151839FF3DD25EB0321CA`).
Source inspection confirms it checks import names, kinds, and function
signatures for an already-loaded module; it does not instantiate or execute a
module, validate Signet/caller authority, or establish secret custody. A
bounded exact-symbol search in that worktree found references only in the
RD-1413 C probe and its runner, not a production runtime call site. This is
useful fail-closed ABI-admission work, but it is not the missing Fungi runtime,
secret arena, request route, or TS-to-Fungi execution wiring. Keep production
secret routes on HOLD; do not use the validator or generated WAT/WASM as
evidence that protected execution is wired.

Before this candidate is reused even as an ABI preflight, close its own
source-visible gaps: the import loop does not check the linked bit, does not
reject duplicate module imports, and validates imported valkind equality
without validating the allowlist's valkind bytes. Separately, the dirty
TypeScript Wasm host at
`packages-ts/galerina-core-runtime-wasm/src/wasm-runtime.ts` (SHA-256
`008F9F158C9D5DBC24308EA9C0625B15E695220294BC1B515F65D3F882E867AA`)
continues past an effect-grant name collision with an existing host bridge
instead of refusing. These are candidate defects to fix and test on their
own exact patch; neither file is production secret authority.

The full package `npm test` run typechecked and rebuilt successfully, then
finished **426/428**: two `fuse-compose.test.mjs` signature-precedence
assertions expected the unsigned-set/signature refusal but observed the earlier
`FUNGI-FUSE-REVOCATION-REQUIRED` refusal. This run did not recheck those
failures against baseline `main`; leave them classified as unresolved,
unrelated package failures rather than claiming they are pre-existing.
Source/build pins for this run: `secret-gate.ts`
`139DD0EF5753D41E4309E05EE2A402E2F09D4F3517C208031AF253929F370030`,
`secret-gate.fungi`
`7317039DCD45912CEA8A5A4EED32774F0CEB389A1F9519197B55C6062E6B7B66`,
focused differential test
`EF39E01F66E8ACC949542D77D256E3370B301FF2FBC262350731E15F3C414FE0`,
and rebuilt ignored `dist/secret-gate.js`
`E6611A866C56A5D0EB4AF029E5F57FE390A35118A370136F55EF81BADF0245B0`.
All existing tracked/untracked changes were preserved. No product TODO box or
RD status changes; RD-1413–1415 remain **HOLD / NON_AUTHORIZING**.

### 2026-10-05 secret-vault Fungi handoff recheck — source blocker, not runtime proof

The current vault handoff declaration is not an opaque-handle contract. The
TypeScript `SECRETS_GATEWAY_WIT` and its Fungi string-emitter both declare
`provide-secret-buffer(...)->list<u8>`, a byte-list result that could transfer
bytes if wired and invoked. The signature alone does **not** prove that the
returned values are plaintext or that this operation executes. The Fungi file
labels itself a non-authorizing sandbox candidate; a bounded search of the
vault package found no call site loading or invoking that emitter. The
source pins checked on this dirty HEAD are `types.ts`
`18BB899F34098B9CF5D59D213297ED4E17AEA33E575AF01EF0706E753075DD9F`,
`rotation-manager.ts`
`1213A47F632CEF4B89AC1B31750221155F274A399E253E4075B4F7368C64AE05`,
`secrets-gateway-wit.fungi`
`1889FA2378FAF5BD950CE82FE76A978A05CC7EB2468FB705AC146EA49F28AF7A`, and
`vault.test.mjs`
`7537B99AEF941CCD8463A1C0BBA545772877E4C9F1F055784239925A57F34174`.
`node --test tests/vault.test.mjs` passes **24/24**, but that test imports the
existing `../dist/*`. The package build manifest records different source/test
hashes (`types.ts` `d37c8022…`, `rotation-manager.ts` `cbca0f81…`,
`vault.test.mjs` `561a4c85…`), so this run has no verified fresh
source-to-dist provenance and is not execution of this Fungi WIT or a loaded
protected runtime.

The TypeScript fixture's `SecretHandle` stores `activeValue: Buffer`, permits
`stagingValue: null`, and makes `faulted` optional. `getHandle()` returns
`undefined` for an unknown ID; its status view exposes a numeric `version`
without a closed-state or finite-value validator. The 24 passing cases include
ordinary loaded-state/redacted-status examples, but do not prove every lifecycle
state has an explicit total outcome or that numeric status values are validated;
nor are they connected to Fungi/runtime bytes. `null`/`undefined` are current
absence sentinels, not evidence that NaN was observed or that an exploit exists.

The Linux `SecretArena` prototype is Rust code in
`packages-ts/galerina-core-runtime/native/vok-authority`, not a Fungi-owned
runtime binding: the runtime package's JS build/entry does not link or invoke
that crate. References outside the Rust crate are documentation, build metadata,
and tests; no application-runtime call site was found.
Its current source pins are `secret_arena.rs`
`4A8BC6BA69A2C2E67F8F92032146D0B4A84E65ACD9449588F16F0F5ABCDD6277`,
`lib.rs` `AFB301A986CC655F5FC9F94A017DCB01766CB95CFB8B58D1A1A13BC1426C95E7`,
and `tests/secret_arena.rs`
`5B0703B8E739ECA571637028060168007FDD2A659FC24A3D6899F38B7DD17146`.
On 2026-10-05, WSL `cargo test --locked secret_arena -- --ignored` passed
**3/3** live Rust tests: secretmem reserve/status accounting, pre-allocation
access refusal, explicit cleanup, and panic-path cleanup/consumption. This
demonstrates those Rust prototype transitions on this WSL Linux kernel. The
tests observe status/accounting and refusal after cleanup, not physical erasure
from every alias/copy; they do not prove Amazon Linux behavior or a Fungi
runtime binding. This is not an approved Rust production path.

The vault test named “zero-wipes old buffer” also does not observe the
manager-owned buffer: it obtains a caller copy through `useActive`, rotates,
then confirms a second saved copy still contains the old value. The manager
source calls `fill(0)`, but that test does not prove the manager buffer was
wiped. Keep RD-1414 and the coupled RD-1413–1415 product holds open; next
evidence must show the chosen Fungi/runtime handoff owns opaque bytes and
exposes a total, validated status algebra, then test that same loaded path and
its refusal/cleanup cases.

### 2026-10-05 Fungi ownership-language source check — capability gap, not closure

On the dirty coupled-route branch at HEAD
`e1c2496f3f36d154a445ba9c302401ccaaf74bae`, the lexer lists `borrow`, `move`,
and `pinned` as keywords, but a bounded read of the parser, value-state checker,
and GIR emitter found no general resource-borrow, affine-secret, or mandatory
drop/cleanup semantics. The existing consume-once checker tracks a specialized
Passport/Authority binding (`authorityType`, `consumed`) rather than arbitrary
resource values. The existing `resource Name { ... }` grammar does not fill this
gap: `parser.ts` says enforcement is deferred and captures fields, operation
labels, and policy clauses in a `resourceDecl`. `symbol-resolver.ts` does
consume that node to register a resource name as a type-like declaration and
scope its children, but this is name resolution, not enforcement of resource
policy or byte ownership. The type checker and value-state checker use generic
traversal for it; GIR/WAT have no resource ownership representation. The
matching `tests/resource-decl.test.mjs` checks lexing and AST capture only; it
does not assert type/value/GIR/WAT ownership behavior.

Astra's read-only follow-up on this same HEAD corrected the phrase “parser-only”
to this narrower finding (**Q1 PARTIAL; Q2 NOT_VERIFIABLE as an implemented
protected path**). Astra inspected the source and relevant tests but did not run
tests. Its smallest compiler slice is a nominal move-only lease contract with
path-sensitive ownership checking across branches, loops, and terminal paths,
then explicit ownership obligations in versioned GIR; current exported-memory
and copy-to-JS WAT/runtime lowering must refuse protected leases until a
protected ABI exists. This is a proposed compiler foundation, not product
closure or approval of an ABI/profile. The Fungi syntax and diagnostic contract
still need to be specified before editing compiler behavior.

Additional exact-head pins checked for this review:
`packages-ts/galerina-core-compiler/src/symbol-resolver.ts`
`C90F991FE1735FFCE4376281BD2D842966D8E0BD3D762262206B0726FC521E55`,
`packages-ts/galerina-core-compiler/src/type-checker.ts`
`3F8A3FA523F9636D4AECFEC69E3C15A3E4B0FBED48AC6C56C1CFAD7D1224C3B8`, and
`packages-ts/galerina-core-compiler/tests/resource-decl.test.mjs`
`0873022EAF5AB710227DA2B53A20E6EB41F7CB71D4F5CDF0A2BEB9BB2FDA3DCD`.
Current source pins are
`packages-ts/galerina-core-compiler/src/lexer.ts`
`6583F579D3DF031AC0DC43610F7D9AA03B19D0AF69891FAE8C169CD5A5CD2788`,
`packages-ts/galerina-core-compiler/src/parser.ts`
`3C4F8CBCBBD569D5D151A35ED7274950375F58B9D75318AE08C29E857474041B`,
`packages-ts/galerina-core-compiler/src/value-state-checker.ts`
`90391708C766F6A4D7BA21037B0B2EB81A3E5DFAA6F7A78DC360384A16121C48`, and
`packages-ts/galerina-core-compiler/src/gir-emitter.ts`
`FCEA08C4427D4A40E34605EF59E8E68EBF3AD8BE43088F874BD89926F43B1C3E`.

The existing WAT backend is not that missing secret runtime. At the same HEAD,
`packages-ts/galerina-core-compiler/src/wat-emitter.ts`
`E90CE555C32428C7E2924526508C0386646E98000DD65A0E61C4033319A13F31`
emits ordinary module-owned linear memory and exports it as `memory`; the host
helper reads that exported `WebAssembly.Memory`. Arena derivation sets a static
page bound, and the source states generated modules do not emit `memory.grow`.
That bounds capacity but does not hide the bytes from a host that can read the
export, or prove cleanup of aliases and copies. Wasm should not be rejected
categorically: it could be considered only under an approved measured
confidential-execution profile that actually protects plaintext from the outer
host kernel/hypervisor, with the exact memory and import/export path verified
under that profile. Otherwise that profile must refuse the protected operation;
ordinary Node/Wasm is not a fallback. No such profile, runtime binding, or
Windows 10 equivalent is evidenced here.

Therefore keyword recognition and Passport consume-once checks cannot be used
as evidence that Fungi owns a secret lease or guarantees cleanup on every exit.
The next implementation boundary is a compiler/runtime contract for an opaque,
non-copyable secret resource: define borrow/transfer rules, all-terminal-path
retirement, failure behavior, and emitted/runtime ownership together, then test
the accepted and rejected programs before wiring any product route. This is a
design/implementation prerequisite, not a new product feature receipt; the
route, provider, supported attested profile, and authorized recipient are still
unproved. All coupled RD-1413–1415 holds remain **HOLD / NON_AUTHORIZING**.

### 2026-10-05 active coupled-route branch check — AFFINE-005 absent here

The current checkout is `codex/rd1413-1415-coupled-route-20261004` at
`e1c2496f3f36d154a445ba9c302401ccaaf74bae`. A literal source/test search found
only the compiler's existing `FUNGI-AFFINE-001` through `004`; neither
`FUNGI-AFFINE-005` nor `SECRET_LEASE_RUNTIME_UNWIRED` is present in this
branch's `value-state-checker.ts`, diagnostic catalog, or authority-use test.
Current SHA-256 pins: `value-state-checker.ts`
`90391708C766F6A4D7BA21037B0B2EB81A3E5DFAA6F7A78DC360384A16121C48`,
`index.ts` `E5EB594FDF45E00B78C393BAEBF0711BEF6993F0F3CDC66224C2FE22E5BEF5A6`,
and `authority-use-state.test.mjs`
`AB614BF9BC0FA343B04C9627586DFF108E416EFB16392C0C1BEBC10472A6B20A`.
The prior AFFINE-005 receipt applies to a different `main` worktree and must
not be treated as a guard in this candidate. No compiler code or diagnostic
register was changed by this check. Before implementing a secret lease, define
its Fungi syntax, semantic identity, path-sensitive cleanup obligations, and
backend refusal contract; all coupled product holds remain unchanged.

### 2026-10-05 cross-worktree AFFINE-005 candidate check — staged, not integrated

The separate registered `.worktrees/rd-0873-native-fungi-bootstrap-implementation`
worktree is on `main` at the same HEAD
`e1c2496f3f36d154a445ba9c302401ccaaf74bae`, but it now contains staged
`FUNGI-AFFINE-005 SECRET_LEASE_RUNTIME_UNWIRED` compiler changes and generated
code-index/registry changes. Its current staged source pins are
`value-state-checker.ts` `E6831C2AE763D3DE29DFD0917DDB84117757FF02A437E3BD3597331650033936`,
compiler `index.ts` `FF795E8B4B38372173FC6CB54D8B4BDF63B8DF0C123E12193BB1A49B122DBFC7`,
and `authority-use-state.test.mjs`
`3D104C00723980636C9B7A97BFC0526A14BF5FE086BE182A5E2F60A94D75338D`;
the untracked `generic-argument-kinds.ts` helper is
`4A7567ED3CB259D95131BF4D5A21719BAF540F4B18B371698FF00992209B03EA`.
The active coupled-route checkout above still has no AFFINE-005 implementation.

Fresh `npm run typecheck --prefix packages-ts/galerina-core-compiler` runs in
both worktrees exit 1 with the same three nullability errors in
`src/wat-emitter-pattern.ts` (lines 82, 143, and 152). That matching failure
does not implicate the candidate files, but it also does not prove the new
candidate compiles or that its changed tests pass. The older private-RD
94/94 receipt is for earlier source pins, not these bytes. The main worktree
also contains a broad staged/untracked overlay, so this check neither adopts
nor authorizes wholesale integration. No code was copied, staged, or committed
here; product status remains HOLD / NON_AUTHORIZING.

**2026-10-05 read-only status recheck:** the same worktree remains on `main`
at `e1c2496f3f36d154a445ba9c302401ccaaf74bae`, with 49 changed paths (36
staged, 5 unstaged, 13 untracked). The reviewed AFFINE-005 checker delta is a
fail-closed *reservation* that rejects a declared secret-lease use until a
compiler-owned cleanup operation and runtime binding exist; it does not
implement a lease, byte arena, wipe, or safe reuse and cannot close RD-1414.
This broad staged bundle is not safe to transplant wholesale. The typecheck
result above is from its earlier recorded run; no typecheck or candidate test
was rerun in this status recheck. No files were copied or changed here.

**WAMR C helper re-open:** that same worktree also has untracked
`packages-ts/galerina-core-runtime/native/wamr-host/include/wamr_import_admission.h`
and `packages-ts/galerina-core-runtime/native/wamr-host/src/wamr_import_admission.c`,
with SHA-256 pins `4B98CEF62F34C30797036818E07370F1295895C5E27151839FF3DD25EB0321CA`
and `8C7E3A3367C46958E9C02C28D804985E85DC90B9F582A0C83996A4D87AAAE63A`.
The C helper checks imports on an already-loaded WAMR module against exact
function names and signatures, refusing unknown, non-function, or mismatched
imports. It neither loads/instantiates/invokes Fungi nor enforces authorization,
protects linear memory, owns secret bytes, or performs cleanup. No call site or
build integration for this helper was found in the inspected runtime package;
the staged/untracked worktree remains unadopted and no tests were run for it.
Treat it as a possible ABI-admission component only, not as the missing runtime
or evidence that the selected TypeScript adapter boundary is wired.

### 2026-10-05 active coupled-route execution trace — not wired to Fungi

On the same dirty checkout and HEAD, the live app-kernel still imports and
constructs TypeScript `createSecretGate`; it parses request JSON before secret
admission and later passes a staged JS `Uint8Array` to handler code. The
candidate `verifyPasswordService.fungi` reads `request.jsonBody.password` as a
`String` and verifies against an in-memory fixture hash. The separate
`routeDispatcherService.fungi` resolves `/auth/verify` to the name
`verifyPassword`, then returns a dispatch-decision record; it does not invoke
that service or establish a real protected operation. The self-hosted
`secret-gate.fungi` identifies itself as a checker twin and says the TypeScript
gate remains the executed artifact. Thus neither generating nor checking that
twin removes TypeScript decisions or the earlier JS plaintext path.

The current WAT emitter exports ordinary module memory, and the Wasm runtime's
`snapshotMemory()` copies the whole exported buffer into a new `Uint8Array`.
The Rust `SecretArena` has a closed Rust lifecycle enum and a Linux cleanup
candidate, but a bounded `packages-ts` search found its arena calls only in
Rust tests/doc examples, not an application-runtime caller. Its callback API
also cannot prevent code inside the crate from copying the borrowed bytes.
These are useful primitives and bounded evidence, not the requested Fungi
byte owner, a protected production ABI, physical-erasure proof, or an
end-to-end route. No tests were run in this source trace; all three product
RDs remain HOLD / NON_AUTHORIZING.

Exact source pins for this dirty candidate: `kernel.ts`
`5C8F2EDA750F54016A6A996FD1172AE7C95D4D4FF7C7755F7BE989B50B5974EE`,
`secret-gate.ts`
`50BC90AE44B2F10771C99C5A8F8F8591630AD8A9A56FFF60F9B6D77077E5BB5D`,
`routeDispatcherService.fungi`
`A13937B038A8955102A15A5B2DF71E7705BC41461473B016F62A59398C141EF5`,
`verifyPasswordService.fungi`
`AAEDCD79F1182DA4D0331CDD7063759A3CDBA371B47652BF12DA7759CEE52294`,
`secret-gate.fungi`
`7317039DCD45912CEA8A5A4EED32774F0CEB389A1F9519197B55C6062E6B7B66`,
`wat-emitter.ts`
`E90CE555C32428C7E2924526508C0386646E98000DD65A0E61C4033319A13F31`,
`wasm-runtime.ts`
`E6DB571BBDF8FCBCF45C3AE752FF463550969416AA6400DF2332154FF3DD0F3D`, and
`secret_arena.rs`
`4A8BC6BA69A2C2E67F8F92032146D0B4A84E65ACD9449588F16F0F5ABCDD6277`.

### 2026-10-05 Astra confidential-runtime feasibility review — conditional, non-authorizing

Astra independently reviewed the coupled memory design against Galerina HEAD
`e1c2496f3f36d154a445ba9c302401ccaaf74bae` and the supplied compiler pins. The
review made no edits. Its result is **PARTIAL / HOLD**: keeping Fungi as the
resource owner and using Wasm as its execution format inside an approved,
measured confidential VM remains a plausible path, but no qualifying platform
profile or deployed binding is verified. A complete native backend and full
compiler self-hosting are not prerequisites to trying that path. Production
Rust is not approved by this review.

The core compiler evidence is material: `wat-emitter.ts` defines module-owned
linear memory and exports it as `memory`; host helpers can read that export,
and heap-return finalization can copy bytes into JavaScript before wiping. The
reviewed `packages-ts/galerina-core-runtime-wasm/src/wasm-runtime.ts` pin is
`E6DB571BBDF8FCBCF45C3AE752FF463550969416AA6400DF2332154FF3DD0F3D`;
`snapshotMemory()` returns a copy of the complete memory, and
`finalizeSecretExportResultWithAttempt()` reads heap result bytes before calling
the wipe helper. Therefore ordinary Node/Wasm,
WSL, static arena sizing, and a guest wipe are not proof of confidentiality or
all-copy cleanup. A non-exported memory ABI is necessary for the candidate but
not sufficient: plaintext must remain inside the measured execution boundary,
all imports and outputs must prevent plaintext escape, and hardware-backed
attestation/key release must bind the exact image/profile. A Windows 10 client
may call a remote protected service; local protected execution must refuse
unless that Windows host independently satisfies the same approved boundary.
There is no silent ordinary-memory fallback.

**Implementation/evidence order (none of these rows closes an RD yet):**

1. Define one real operation and its caller, action/object/version grant,
   issuer/revoker, secret provider/key reference and owner, recipient, output,
   and every plaintext ingress/egress point. No private key bytes are needed.
2. Specify a Fungi opaque, non-copyable lease with allocation identity and
   generation, scoped non-escaping borrow/transfer, and mandatory cleanup on
   every terminal path. Preserve those obligations through AST, type/value
   checking, GIR, WAT and every admitted backend. Add accepted *and rejected*
   compiler programs; a legal protected operation must execute, not merely
   have all programs refused.
3. Introduce a versioned protected ABI: non-exported, non-shared secret memory;
   closed imports; no plaintext JS strings/arrays, callbacks, snapshots or
   logging; mandatory runtime cleanup hooks; refuse backend admission if any
   obligation cannot be enforced.
4. Bind Signet authorization, live grant/revocation, object/version and provider
   lease atomically before admission; transport confidential ingress and seal
   release to the authorized recipient.
5. Model lifecycle metadata as a closed, authenticated state machine with
   explicit validated values (no missing/null/NaN/invalid ranges/stale
   generations). Keep the authority ledger inside the measured boundary; an
   external Myco/graph view is locator-only and grants no authority. Recycle
   only after complete accounting and verified cleanup; otherwise retire.
6. Execute the same loaded end-to-end route on each approved host profile,
   including traps, cancellation, crash/retry, revocation, cleanup failure,
   replay and unauthorized release. Withhold output on any uncertain cleanup
   or recovery state.

A small `.fungi` conversion of isolated pure policy/state modules, compiled and
run through the actual CLI in WSL, is worthwhile as **compiler feasibility and
differential characterization**: it can expose unsupported syntax, status
algebra gaps, and generated-WAT differences cheaply. Start with a pure
admission/lifecycle state module and its counterexamples; do not treat the
existing `secret-gate.fungi` presence-check stub as secret ownership. WSL is a
Linux development test host, not a confidential VM or protected product
receipt. Defer byte-custody claims until the Fungi resource contract and
non-exporting protected runtime exist. Astra also executed 21 focused
authority/wiping tests and reported matching in-memory transpilation for its
pinned compiler/runtime files; these are advisory source checks, not product
acceptance. All RD-1413–1415 states remain **HOLD / NON_AUTHORIZING**.

### 2026-10-04 coupled-route kernel-gap recheck — local candidate only

On branch `codex/rd1413-1415-coupled-route-20261004`, based on
`df01d4ee038f54c56647a39cdd39ca863a40eff4`, the app-kernel candidate now
re-admits required secrets after the asynchronous idempotency claim and before
handler dispatch. The regression in
`packages-ts/galerina-framework-app-kernel/tests/secret-gate.test.mjs`
reproduced the old behavior as HTTP 200 with dispatch reached, then passed
after the fix. Additional regressions refuse callback return/Promise channels,
a provider that says a required secret is present but skips `use`, and a handler
that catches a secret-use error and tries to return success; the kernel latches
the request failure. The two focused files pass **24/24**. Current source pins:
`kernel.ts` SHA-256
`BDE728E4B14C873BB214A11DD07B59C6430CDE2BE7922DF454B765FE084963DD`,
`secret-gate.ts` SHA-256
`D980B282087B6BF1887A4F9B8BFF26F2BC9D1E54EE5D2C4B82648329DCD960CA`,
`secret-gate.test.mjs` SHA-256
`1010211A46B1BACC9D852D62EA44D2D9C6F65F91D21A35138368923CAC82A720`, and
`security-closure.test.mjs` SHA-256
`50C1ECC3FE7BCADEA59D0589DB910C2AEBC73BF6EB675960E7B4966EFCFC0F44`.
Typecheck and package build completed; the full app-kernel suite is **369/381**:
three fuse/signature tests fail, while nine compiler integration checks cannot
import `@galerina/data-json`. This patch still does not provide an atomic lease
through handler use, prevent handler-created copies/effects, or create a
Fungi/Linux protected-memory route. Because `IdempotencyStore` exposes only
atomic `claim()` and no reservation rollback, a post-claim secret refusal may
consume the key; retry/reconciliation is unresolved. A current source census
found only a public greeting route in the example server and no non-test
`secretsProvider` wiring or production `ctx.getSecret()` call site. All four
`[!]` adoption holds remain open; these local changes are not on `main`, and
this patch has not had independent review. It is not product evidence.

### 2026-10-05 post-refusal provider-callback probe — candidate seam gap

After a fresh `galerina-framework-app-kernel` typecheck and build, the existing
`tests/secret-gate.test.mjs` passes **11/11**, but it does not exercise a
provider that retains the supplied callback. Against the freshly built
`dist/secret-gate.js`, a provider that saves the callback and returns without
calling it causes `getSecret` to refuse; invoking the saved callback afterward
still reaches the handler (**`refused: true`, `lateHandlerCalls: 1`**). A second
probe returns a rejected Promise despite the synchronous `void` interface:
the gate refuses, the Promise rejection is unhandled, and the saved callback
still reaches the handler (**`refused: true`, `providerRejectionUnhandled:
true`, `lateHandlerCalls: 1`**). The owning source is
`packages-ts/galerina-framework-app-kernel/src/secret-gate.ts`: `getSecret`
calls `provider.use` without retaining or validating its runtime return, and
the callback has no closed/active-window check after `use` returns.

The opposite ordering is also unsafe: a provider that invokes the callback
synchronously and then returns a rejected Promise is accepted (`refused:
false`, `handlerCalls: 1`) while the provider rejection is unhandled. Thus the
runtime-return contract must be checked even when the callback was invoked;
checking only whether a callback happened is insufficient. The user handler
has already run before `provider.use` returns, so a later throw or closed-window
check cannot undo its side effects. A candidate-only mitigation would stage the
copied bytes inside the gate, close the wrapper when `use` returns, require
exactly one synchronous invocation and a literal `undefined` runtime return,
then call the handler only after those checks. On throw, skip, duplicate
callback, or unexpected return, wipe staged bytes and refuse; observe any
returned rejection and make post-return callback invocations no-op. This does
not constrain provider-owned copies or asynchronous work a handler schedules
after a valid callback; Fungi/runtime ownership remains required for the
product boundary.

This is a reproducible defect in the dirty TypeScript candidate contract, not
evidence of a production exploit: no non-test provider wiring or protected
product operation has been established. It is distinct from a handler's
returned-Promise check. A callback-lifetime guard could stop later
gate-mediated callback use, but cannot erase provider-owned copies or cancel
work already scheduled by a synchronous callback. Before adopting a fix, define
the callback lifetime and runtime-return contract; add negative tests for
post-refusal invocation, repeated invocation after the synchronous window,
synchronous callback followed by fulfilled/rejected thenable, provider throw
after callback, and skipped callback followed by late invocation. Assert the
handler is not called before provider-return validation and staged bytes are
wiped on refusal; retain positive synchronous-use coverage. Keep
provider-owned plaintext and already-scheduled handler work as separate
unresolved custody obligations. No implementation or product-hold status
change is authorized by these probes; all four `[!]` holds remain open.
The advisory cross-checks are Grok.com responses
`05145892-fda6-4aa5-8ed2-44422e4f66cf` (late-callback proposal; its `finally`-
close recommendation does not cover the synchronous-callback-before-return
case reproduced above) and `00460002-5369-44b3-a4df-80bada40df4b`, plus the SuperGrok report
`../../AGENTS/coordination/model-reviews/supergrok-secretgate-post-refusal-callback-20261005/reports/report.md`
(SHA-256 `B7D0A9C13C12D1279E07D1FE0E528FB14DD0311BF109A2DA23489C78E8480770`).
SuperGrok's matrix also omits that sync-callback/thenable ordering. It records
that the clean commit pin silently accepts a provider that skips the callback,
so the observed refusal is candidate-only hardening, not a behavior that exists
at the named commit. These model answers remain advisory.

**Fresh exact-byte recheck, 2026-10-05:** Galerina HEAD is
`df01d4ee038f54c56647a39cdd39ca863a40eff4` (dirty). The reviewed
`secret-gate.ts` SHA-256 is
`D980B282087B6BF1887A4F9B8BFF26F2BC9D1E54EE5D2C4B82648329DCD960CA`;
`kernel.ts` is
`BDE728E4B14C873BB214A11DD07B59C6430CDE2BE7922DF454B765FE084963DD`;
the focused test is
`1010211A46B1BACC9D852D62EA44D2D9C6F65F91D21A35138368923CAC82A720`;
and the already-built `dist/secret-gate.js` exercised here is
`6057131C8DAC55D2F58A70F2868207A45ADFDA8E03DBD74C456177653F11A7FA`.
Direct `node --test tests/secret-gate.test.mjs` passed **11/11**. A fresh
read-only runtime probe against that same dist reproduced late callback
dispatch after refusal (**1 handler call**) and sync callback dispatch before
an ignored rejected thenable (**1 handler call, 1 unhandled rejection**). This
recheck did not rebuild the artifact; retain its build provenance from the
earlier fresh build and do not treat these dirty candidate bytes as committed
`main` or product-route evidence.

**Fungi/compiler boundary recheck, 2026-10-05:**
`src/self-hosted/secret-gate.fungi` is explicitly a checker-verified twin of
the pure `admit()` decision over `SecretPresence`; its header says the
TypeScript artifact remains executed until a separate Stage-6 execution
switch. The package manifest records the `.fungi` file as a loaded asset, but
that is not runtime wiring. `tests/rd0361-secret-gate-execution.test.mjs`
attempted its differential WASM check and stopped during module loading because
`galerina-core-compiler/dist/stdlib.js` cannot resolve the local package
`@galerina/data-json`. The sibling source package exists, but the compiler has
no corresponding `node_modules` entry in this checkout. This is `REFUSED` at
test setup, not a semantic failure or pass; rerun through the governed package
installation/build path before relying on the differential result. The narrow
Passport/`Authority<Tag>` consume-once rules in `value-state-checker.ts` and
their tests are reusable precedents only: they do not implement a secret-byte
handle, a scoped non-escaping borrow, runtime arena ownership, or unavoidable
cleanup. These inspected bytes are pinned for this recheck: Fungi decision twin
SHA-256 `7317039DCD45912CEA8A5A4EED32774F0CEB389A1F9519197B55C6062E6B7B66`;
its differential test `EF39E01F66E8ACC949542D77D256E3370B301FF2FBC262350731E15F3C414FE0`;
app-kernel package manifest
`1CEFF3965F36F183D3A161CBDF03A71CB84D7BC3AE5CF43B387446E28DF83F47`;
compiler affine checker
`90391708C766F6A4D7BA21037B0B2EB81A3E5DFAA6F7A78DC360384A16121C48`;
and Passport typestate test
`19103144E7131466663964DF732B96690BA4E90937E36A6C74E96E0807D3D8B7`.
No Fungi runtime adoption or product hold changes.

### 2026-10-05 Astra cross-review — terminal request and provider failures

Astra's read-only review of the same dirty source confirmed that the current
kernel latches a `getSecret` error only when it escapes the provider call. A
structural provider can catch a callback refusal and return normally, so a
handler may still produce success. A second source issue is request lifetime:
the kernel clears its deadline timer after handler settlement but does not
retire the captured `getSecret` capability on normal completion. Astra's review
also confirmed that the existing idempotency `claim()` stores the key before
post-claim secret re-admission and exposes no rollback/reconciliation call;
the prior SuperGrok zero-trust retry review already covers that finding, so it
is not reassigned here.

Codex independently reran the focused `secret-gate.test.mjs` and
`security-closure.test.mjs` files on Node v24.18.0: **24 passed, 0 failed, 0
skipped**, with the real `SealArena` selected. These existing tests do not
cover the new cases. Two separate read-only probes against the following
already-built outputs observed: (1) a provider swallowing the callback-return
refusal still led to HTTP 200 and one handler entry; (2) a handler-retained
`getSecret` accessor acquired a byte after the HTTP 200 response completed.
The outputs are `dist/kernel.js` SHA-256
`6E3AADFFF32F4A2AFE8946569AE3FA949A016E342AE189C5CC4118E21F20CCDA` and
`dist/secret-gate.js` SHA-256
`6057131C8DAC55D2F58A70F2868207A45ADFDA8E03DBD74C456177653F11A7FA`;
source hashes remain the exact pins recorded above. Source-to-dist and loaded
dependency provenance is **NOT ESTABLISHED**, so runtime results are candidate
observations, not a source-built or product receipt.

Before adopting any TypeScript seam hardening, tests must prove a monotonic
failure latch even when provider code catches an exception, and that a
request-scoped accessor is irreversibly retired on success, error, timeout,
cancellation, and refusal. Also validate accepted byte representations and
bounded owned copies; `new Uint8Array(value)` alone does not prove ownership
for every runtime value. The two-phase provider proposal alone is incomplete
without these properties, and none of them can erase copies already owned by
the provider or handler. The candidate design remains unapproved and
unimplemented; all four `[!]` adoption holds remain open.

The read-only Astra review is advisory, and the existing SuperGrok report is
not repeated. A distinct SuperGrok lifecycle follow-up is queued in
`../../AGENTS/coordination/model-reviews/supergrok-secretgate-terminal-lifecycle-20261005/`;
Grok.com has also been asked only about these two new deltas. Neither response
or this note changes an RD status or authorizes product integration.

**Astra adjudication of the Grok.com lifecycle answer, 2026-10-05:** Astra
independently confirmed both findings against the exact dirty source and
supplied source/dist hashes; no files or tests were changed/run in that review,
and source-to-dist build provenance is still unestablished. Refine the
candidate contract as follows: the provider callback validates and stages only;
after provider completion, the gate enters the consumer only on literal
`undefined`, exactly one accepted callback, no latched failure, and a live
request capability. Latch callback-attempt, validation, duplicate, copy, and
provider failures before throwing; provider catches must not rehabilitate the
request. Close the callback window on provider exit and keep late callbacks
inert. A test for consumer-return refusal must expect one consumer invocation
(the outer route handler is already running); provider-validation refusal must
expect zero consumer invocations. Test staging cleanup separately after bytes
were successfully staged. Retire secret authority before response encoding,
audit callbacks, or publication; do not repurpose the deadline signal as a
success/completion signal. The inspected API exposes no transport-cancellation
input, so cancellation coverage remains unproven until that integration exists.
These distinctions refine test assertions and ordering; they do not approve or
implement a patch, prove physical erasure, or close any RD.

**Fresh source-built reproduction, 2026-10-05:** `npm run build` completed in
`packages-ts/galerina-framework-app-kernel`; the resulting `dist/kernel.js`
and `dist/secret-gate.js` hashes match the exact source/build pins above. The
two probes were rerun after that build: swallowed consumer refusal produced
`HTTP 200` with one route-handler entry, and a handler-retained accessor
acquired byte `0x42` after its `HTTP 200` response. The focused
`secret-gate.test.mjs` + `security-closure.test.mjs` suite passed **24/24** on
these freshly built outputs, but contains no assertions for either reproduced
case. This upgrades those two observations from old-dist candidates to
reproducible behavior of the current dirty TypeScript build only; it does not
prove the loaded application path, Fungi runtime, Linux confidential profile,
copy eradication, or product status. All four coupled adoption holds remain
open.

**Independent Astra adjudication of SuperGrok's terminal-lifecycle answer,
2026-10-05:** Astra verified the exact task/report digests and all four source
and output pins. It independently upheld Q1 (provider-suppressed callback
failure) as **CONFIRMED / PARTIAL**, and Q2 (post-success accessor acquisition)
as **CONFIRMED after success / PARTIAL**. The timeout refusal is supported;
cancellation remains **NOT VERIFIABLE** because the inspected request API has no
transport-cancellation input. This adjudication uses the fresh source-build
receipt above; it does not establish a deployed route or product behavior.

Refine Q1's test oracle: a forbidden value returned by the consumer is known
only after the route handler/consumer has run, so “no application entry” is
impossible for that vector. Require no successful protected response and no
subsequent gate-mediated acquisition; do not imply already-run side effects
were undone. Provider-side invalid return, missing/duplicate callback, or
thenable can be rejected before consumer dispatch if the callback only stages
bytes until provider completion. Keep an irreversible invocation-failure latch
and request-level failure state so a provider catching an exception cannot
rehabilitate the request. For Q2, revoke the request capability before
response processing can invoke application-controlled getters/serialization,
audit callbacks, or publication; keep it separate from the deadline signal.
These are still proposed contracts, not implemented fixes. Existing 24/24
tests do not cover them, provider-owned or handler-captured copies remain
outside the gate, and all coupled RD holds remain open.

The same freshly built kernel also reproduced the idempotency interaction with
the real `InMemoryIdempotencyStore`: a controlled wrapper makes provider
presence disappear during `claim`, yielding **503** after the key is reserved;
restoring presence and retrying that same key immediately yields **409**, with
zero handler entries. This confirms the current pre-dispatch refusal can strand
the key through its TTL. It is a controlled kernel-ordering probe, not evidence
of a production provider outage. A safe repair must define reserve/commit and
uncertain-outcome reconciliation; unconditional claim deletion could permit
duplicate side effects. Treat this as the coupled RD-1413/RD-1415 retry blocker,
not a separate successful product slice.

- [!] **RD-1413 incoming access:** the owner has selected `POST /auth/verify` as
  the intended V1 route surface (2026-10-21 ruling; supersession at lines 29-31/53-54). Wire it as one real authenticated application
  operation with an object/version grant, protected provider/key
  owner, quota and permitted recipient. Prove duplicate object/version query-key
  and invalid-version refusals before protected acquisition on the actual
  loaded server path. Current product `parseUrl` overwrites repeated keys. A
  fresh loopback probe on dirty `main` HEAD `6d5fa5a` against the existing
  API-server `dist` sent `version=public&version=protected`; the kernel received
  only `version: "protected"` and the adapter returned HTTP 200. The current
  source SHA-256 `925ac951…` and ignored `dist` SHA-256 `5e19b23e…` match the
  pinned KB control **“RD-1413 public-route duplicate-query compatibility.”**
  That control shows an adapter-wide duplicate refusal changes existing public
  behavior (baseline 200/handler called; candidate 400/handler not called).
  This new probe is not a protected-route test or a source-built receipt. Keep
  the fail-closed one-decoded-value-per-key contract, but inventory and test
  real callers before adoption; intentional multi-value inputs need an explicit
  schema and separately reviewed boundary, never silent last-value-wins.
  An isolated source-copied SuperGrok candidate refused duplicate decoded
  names before a public fixture handler (Codex replay 10/10), but its complete
  compiler inputs and Node-loaded dependencies are not frozen, generic refusal
  changes unrelated public-query behavior, and no protected application route
  was tested. Keep this box open.
- [!] **RD-1414 transient ownership:** apply and independently verify the
  package-level SecretGate return contract, GCM update-buffer cleanup and
  copy/alias accounting. A wiped handed view is not proof that handler-created
  copies or immutable strings were erased; unresolved storage stays charged.
  `secret-gate.fungi` is a listed package asset, and its focused differential
  test emits, admits and instantiates a WASM decision artifact. It is not the
  live app-kernel decision path: `kernel.ts` still executes TypeScript
  `createSecretGate`. The Fungi flow folds presence evidence only; plaintext
  `has/use` remains in the host provider seam, so this is not proof of
  Fungi-owned secret bytes, allocation, cleanup or release.
- [!] **RD-1415 outgoing release:** bind an actual consumer, revoker and output
  inventory; prove release policy, authenticated storage/graph recovery and
  revocation against the same issued source. Synthetic field-challenge and
  in-process recovery tests do not establish durable delivery.
- [!] **Composed adoption and publication:** independently security-review the
  exact RD-1413→1414→1415 product route and disposition every inherited
  RD-1296 A–E obligation. Only after the wired route and its checks pass may
  the owner-authorized scoped commit, push and merge into `main` proceed;
  preserve unrelated dirty changes and do not claim production clearance.

### 2026-10-05 SecretGate seam candidate update — not product closure

On dirty branch `codex/rd1413-1415-coupled-route-20261004`, based on
`df01d4ee038f54c56647a39cdd39ca863a40eff4`, the local TypeScript candidate now
stages a gate-owned copy before provider-return validation, invokes the
consumer only after one synchronous callback and literal-`undefined` provider
return, and wipes the staging array from an outer `finally`. Cleanup captures
`Reflect.apply` and `Uint8Array.prototype.fill` at module initialization so a
consumer cannot replace the staging view's own `fill` method and bypass that
wipe. Kernel request access is retired at the dispatch boundary before
response-controlled getters/encoding; queued handler microtasks before the
kernel continuation remain within the live request. The corresponding
regressions reproduce and close the instance-method-shadow case and exercise
provider-throw, caught duplicate-callback, consumer-throw, response-getter,
post-response, timeout, and in-flight microtask behavior.

Exact local pins: `kernel.ts` SHA-256
`18A1687F55A0CC396048C07572849AF04BD6D0DED0E4BB896E72DBFB61E7D5D7`,
`secret-gate.ts` SHA-256
`E28A712E0035259DBCF1B06C71A5A22CA0AD96C2E112D392AC629931E01EC94B`, and
`secret-gate.test.mjs` SHA-256
`E6816C756BE4584790EEE7E084B38AECD4B9B0CF130999202ACECF8FA526D149`.
Typecheck/build passed; the three-file focused suite is **57/57**. The full
app-kernel suite is **379/391**: three refusal-order expectations fail (two
`fuse-compose` tests and one production-posture test), and nine compiler
integration tests cannot import `@galerina/data-json`. These failures are not
baseline-classified. The exact full-suite output is retained at the local
temporary test log for this run only; it is not a durable review receipt.

This closes only the tested local seam defects. It does not recover a buffer a
handler/provider has copied or transferred, erase completed side effects,
prove physical erasure, or supply a Fungi-owned runtime. A detached/transferred
view and cleanup failure remain explicit adversarial cases; external review
of the intrinsic-wipe delta is pending. The owner has since selected durable
`NOT_STARTED` reconciliation or fail-closed `UNKNOWN` handling after post-claim
secret refusal; code implementation remains open. The real loaded
protected operation, attested host profile, Fungi runtime binding, authorized
release, and inherited RD-1296 reconciliation are absent; **all four `[!]`
holds above stay open / HOLD / NON_AUTHORIZING**. No commit, push, merge, or
production-clearance claim follows from this candidate.

### 2026-10-05 transferred-view characterization — residual exposure

A further test-only characterization now transfers the callback's staged
`Uint8Array` buffer before SecretGate's `finally` cleanup. The current test
asserts that transfer completed, the original view and buffer are detached,
the cleanup exception is a `TypeError`, the caught failure still forces
`500/internal_error` rather than publishing the handler's `{ ok: true }` body,
and the transferred clone retains the exact original bytes. The current
`security-closure.test.mjs` pin is SHA-256
`2E338FB9884EA1D2A571B871564EF6B2384C9FEAE8FD6F1F6E8A6DB9C9B41D1C`.
After build, `node --test tests/security-closure.test.mjs` passed **14/14**.
The full app-kernel `npm test` passed typecheck/build and reported **380/392**:
three refusal-order assertion failures and nine compiler-integration tests
blocked by missing `@galerina/data-json`; neither group is baseline-classified.

SuperGrok's existing postfix-delta answer agrees that wiping applies only to
the gate-owned staging array and does not erase provider/handler copies.
Grok.com independently reasoned that transfer detaches the staged view,
causing the wipe attempt to throw while the moved copy keeps its bytes. Astra
reviewed the source and the initial form of this test; its suggested
transfer-completion/detachment assertions were added. Exact Grok.com prompt and
reply, plus Astra's source-review prompt/reply, are retained in the private
RD-1414 evidence folder. Grok.com did not inspect source or run the test; the
current test was not re-reviewed by Astra after its final small assertion
edit.

This is a passing **characterization of an exposure plus HTTP refusal**, not
a security pass: the moved bytes remain readable to the consumer. The
TypeScript callback boundary cannot retract bytes after the consumer has
transferred or copied them. No production code changed, no TODO/RD closure
was earned, and RD-1413–1415 remain HOLD / NON_AUTHORIZING.

### 2026-10-05 Astra re-entry adjudication — candidate-only residual confirmed

The exact-pinned Astra review returned Q1 **PARTIAL** and Q2
**NOT_VERIFIABLE for product integration**. Codex independently reproduced
the smallest residual: after the consumer catches a nested `getSecret`
refusal, it can copy bytes from a view already delivered to it; the request
returns 500, the provider is called once, the gate-owned original is wiped,
but the copied bytes remain readable. This is not a successful-response
bypass or a second provider acquisition. The source-bound record, pins,
review provenance and limits are in
[`docs/reports/rd1413-1415-secret-access-reentry-adjudication-20261005.md`](reports/rd1413-1415-secret-access-reentry-adjudication-20261005.md).

Carry an opaque, object/version-bound operation/lease with trusted
Fungi/runtime-controlled effect and release into the coupled design; do not
pretend a TypeScript wrapper can revoke a plaintext copy already handed to
arbitrary callback code. The owner's ECC/RAS + bounded protected-staging
approval does not approve the full v1.1 design or authorize implementation.
Astra's v1.0 delta review identified a queued-effect race unless terminal
failure linearizes at the actual commit/release boundary, and requires the
output-only capability to remain distinct from the retired secret-input lease.
Both are now explicit proposed constraints and negative-test obligations in
[`docs/superpowers/specs/2026-10-05-coupled-rd-1413-1415-design.md`](superpowers/specs/2026-10-05-coupled-rd-1413-1415-design.md).
No selected runtime/sink proves those contracts. No code or private RD owner
changed. RD-1413–1415 and composed adoption remain **HOLD / NON_AUTHORIZING**.

### 2026-10-05 callback/thenable oracle tightening — test-only

After Astra's source review and a separate Grok.com challenge, the regression
tests were tightened without changing production source. Astra re-inspected
the final test/source pins and found no additional test change necessary; it
did not execute the tests. A provider callback
saved past `use()` return is checked for zero staged-constructor calls and no
consumer invocation. In the accepted-then-late case, the test retains the
exact consumer view, confirms normal cleanup zeroes it, invokes the saved
callback with a different marker, and confirms the same view stays zero with
no second consumer call. The rejected-Promise test records the exact staged
object, its source identity, and marker bytes at allocation, then asserts that
this same distinct copy is zero after refusal and that no unhandled rejection
escapes.
The zero assertion follows `setImmediate`, so this test does not itself prove
synchronous wipe timing; the current source `finally` does, and no stronger
test claim is made here.

Exact test pin: `packages-ts/galerina-framework-app-kernel/tests/secret-gate.test.mjs`
SHA-256 `BC1C2E3DE532CC6DD9CAEB8E5BCD38E25848EACBDEDB6AB483F929D5C6BC1CD7`.
`npm run build` passed; the focused
`node --test tests/secret-gate.test.mjs tests/security-closure.test.mjs`
run passed **36/36**. The latest full app-kernel suite remains **381/393**:
two refusal-order expectation failures and ten `@galerina/data-json`
dependency/import failures, not baseline-classified. Do not treat the focused
green as a full-suite or product pass.

These assertions characterize only the gate-owned typed-array copy and its
callback protocol. They do not prevent a provider or handler from retaining
other copies, undo consumer side effects, prove physical erasure, or establish
Fungi-owned bytes. The `secret-gate.fungi` file remains an unwired decision
twin; the real protected operation and production runtime binding remain
absent. RD-1413, RD-1414, RD-1415, and composed adoption stay **HOLD /
NON_AUTHORIZING**; no product TODO is closed by these test improvements.

### 2026-10-05 current-candidate boundary review — new open findings

Rebuilt the current dirty candidate at HEAD
`df01d4ee038f54c56647a39cdd39ca863a40eff4`. Exact review pins:
`secret-gate.ts` `E28A712E0035259DBCF1B06C71A5A22CA0AD96C2E112D392AC629931E01EC94B`,
`kernel.ts` `18A1687F55A0CC396048C07572849AF04BD6D0DED0E4BB896E72DBFB61E7D5D7`,
`secret-gate.test.mjs` `BC1C2E3DE532CC6DD9CAEB8E5BCD38E25848EACBDEDB6AB483F929D5C6BC1CD7`,
and `security-closure.test.mjs`
`2E338FB9884EA1D2A571B871564EF6B2384C9FEAE8FD6F1F6E8A6DB9C9B41D1C`.
`npm run build` passed; the focused SecretGate/security-closure pair passed
**36/36**. The full package `npm test` passed typecheck/build but finished
**381/393**: two `fuse-compose.test.mjs` `requireSignature` expectations failed;
ten additional tests could not import `@galerina/data-json` (one conversion
test file, one production-posture test, and eight RD-0361 compiler integrations).
These failures are not baseline-classified and do not change the focused result.

An independent Astra review of the exact four source/test pins and independent
Grok.com challenge identified candidate-level gaps. Codex reproduced three
directly against the rebuilt `dist`:

- A provider claiming a secret is present and calling back with `undefined`
  is coerced by `new Uint8Array(value)` into an empty staged array; the handler
  receives length zero and the route returns **200**. The callback input needs
  runtime byte-view validation before staging; the contract must explicitly
  state whether empty secrets are refused.
- **The byte-value rule is not already settled by the nearby “empty” rules.**
  An empty `secrets.require` list is a documented no-op (no secret is required);
  RD-1413's “nonempty synthetic object” is protected request data; and RD-1414's
  zero-length refusal test concerns a Linux arena extent, not the provider's
  secret value. None decides whether a required secret may contain zero bytes.
  Grok.com's scenario-only recommendation is to reject `undefined`, non-byte
  values, and zero-length views before staging. Proposed V1 default: a required
  secret must be a real byte view with positive length; if an operation needs an
  empty payload, model that separately and explicitly. This was a recommendation
  when recorded; the owner decision update above now selects this contract.
  Preserve the empty `require` list no-op.
- **Resolved only in the dirty TypeScript candidate:** a caught secret-use
  failure or any later accessor attempt now poisons the request before a second
  provider entry. Regression evidence and current pins are recorded in the
  2026-10-05 candidate entries below. This is not Fungi/runtime or product
  custody evidence and does not close an RD item.
- A handler can synchronously block for about 25 ms under a configured 5 ms
  timeout, then acquire the secret and return **200**. The timer starts only
  after handler invocation and cannot pre-empt a blocked JavaScript event loop.
  Treat this as a cooperative timeout only; hard pre-emption needs an isolated
  execution boundary, not a timer claim.

The existing transferred-buffer test remains a valid exposure
characterization: the kernel returns **500**, while the moved plaintext copy
survives. Astra also demonstrated a normal `slice()` copy can escape as a
successful response body; add a focused copy-escape regression if this
TypeScript seam remains an enforced control. These observations do not make
the seam a product memory owner and do not close Fungi custody, provider-owned
copy, or output-recipient requirements.

The earlier SuperGrok provider-swallowed-failure and post-200 reacquisition
findings are fixed at their original current-candidate boundaries, not at the
product/runtime boundary. Grok.com agrees that final-response refusal is not
proof of immediate revocation or erasure. A source-hash-specific SuperGrok
delta review returned as
`supergrok-secretgate-current-candidate-delta-20261005-answer-01` (report SHA-256
`51CFDDCA0FF4E1FC6AE950CAFBB9550A19D7E764D5BEC0C98718A9FA4CED3DCB`). Its
source pins match, but it assessed the two prior lifecycle findings and the
transfer case without resolving the three reproduced callback-value,
post-failure-reacquisition, and synchronous-deadline gaps above. Astra
independently adjudicated the exact answer and current pins, and reproduced
all three gaps and reran the focused pair 36/36. SuperGrok's Q1 PASS is valid
only for the named older swallowed-callback and post-response-access findings;
Q2 PASS is valid for the transfer-exposure characterization and eventual
response refusal, not immediate revocation or erasure. Q3 is PARTIAL and its
"strongest remaining" wording is incomplete: malformed data is accepted at
the staging boundary, and the failure latch does not prevent another provider
call. The synchronous deadline issue was outside SuperGrok's explicit task,
not evidence of a false statement by that reviewer.

Astra also found that the line-353 ordering regression does not assert the
consumer actually ran, so early rejection could satisfy the test. Add a
positive consumer-invoked assertion alongside `providerCaught === false` and
the 500 result. The three newly reproduced combinations also need focused
regressions. No code changed in that review. A subsequent, narrowly scoped
candidate implementation is recorded below; the true V1 Fungi-owned route,
host profile, live party/operation contract, authorized release and RD-1296
reconciliation remain separate blocking product work. All RD-1413–1415 and
composed adoption statuses remain **HOLD / NON_AUTHORIZING**.

### 2026-10-05 coupled lifecycle cross-review — provisional, non-authorizing

SuperGrok's coupled Q1/Q2 result remains **PARTIAL / PARTIAL** as advisory
design input. A separate Grok.com scenario challenge supports the same
non-closure boundary and refines one point: MAC/signature over lease metadata
is one option for metadata crossing an untrusted boundary, not a universal
requirement if a private canonical runtime table is the authority. A signed
stale lease still must fail against live generation/revocation state. Keep
`UNKNOWN` distinct from `DISCLOSED`: uncertainty blocks automatic refetch or
redisclosure until a durable authority reconciles it; do not assert a disclosure
occurred when the outcome is unknown. Any plaintext already received by a
consumer or irreversible effect already committed is disclosure even if the
caller timed out.

Neither scenario review inspected current Galerina source or executed tests.
Astra could not be started for that review cycle because the agent-thread limit
was reached; that is a historical limitation, not the latest review state.
This entry remains **provisional synthesis**. Its full evidence boundary,
counterexamples, and ordered proof plan are in the external AGENTS review
record `codex-provisional-cross-review-20261005` (separate repository; not a
Galerina-owned file). A later, distinct Astra source adjudication is recorded
above under `2026-10-05 Astra coupled RD-1413–1415 architecture adjudication`.
The exact dirty-source pins and 36/36 focused TS candidate results above
remain historical and do not prove Fungi-owned bytes, a loaded protected
operation, platform attestation, all-copy cleanup, durable recovery, or product
security. All three RDs and composed adoption remain **HOLD / NON_AUTHORIZING**;
no TODO is closed here.

### 2026-10-05 Astra coupled-source adjudication — partial, non-authorizing

Astra read-only checked the coupled SuperGrok design against the current
Galerina candidate and private RD-1413/1414/1415 owners. It made no edits and
ran no tests. The source pins matched during that review: `kernel.ts`
`32831D2D…6216C2`, `secret-gate.ts` `22730E4E…BE800C`,
`routeDispatcherService.fungi` `08214268…0ABC8F`,
`verifyPasswordService.fungi` `AAEDCD79…E52294`, `deno-adapter.ts`
`718F4DD…457D4C`, and `secret-gate.fungi` `7317039D…6B7B66`.

The review confirms that `/auth/verify` is not yet a demonstrated protected
product operation: the Fungi dispatcher records a decision rather than invoking
a proven deployed operation; the candidate password service consumes a fixture
hash and an ordinary JavaScript `String`; the Deno adapter returns 503; and
`secret-gate.fungi` is an unwired presence-check twin, not owner of secret bytes.
Therefore the candidate password's ingress bytes must be treated as secret;
the earlier suggestion that ingress is non-secret is rejected. Define the real
operation and its parties before implementation: caller, object/version grant,
provider and key owner/reference, recipient, and plaintext origin.

Further corrections: generation alone is not revocation authority; any lease
must consult live owner state. Reuse requires borrowers drained, complete extent
accounting, and verified cleanup—not only a higher generation. Every consumer
copy needs an explicit owner, protected location, cleanup rule, and release
authorization. Keep epistemic `UNKNOWN` distinct from `DISCLOSED`; uncertainty
must block automatic reacquisition, while replay is a new release requiring
current authorization. A candidate Nitro profile that trusts its Nitro
hypervisor does not meet an unqualified outer-hypervisor exclusion claim, and
the Windows 10 protected mode remains unestablished. RD-1296 A–E needs an
explicit disposition against the selected real route; older WAT results do not
substitute.

The first bounded gate is a named real operation plus the complete parties,
grant, key/provider reference, and plaintext origin, alongside an explicit
attested host/TCB profile and Windows compatibility mode. Then prove protected
ingress and provider admission into an opaque Fungi-owned lease. No key bytes
are needed to settle that interface contract. Astra's result is **PARTIAL**
design/source adjudication only; no RD or product state changes.

### 2026-10-05 post-review candidate hardening — local TypeScript only

Three bounded regressions have now been reproduced and fixed in the existing
dirty app-kernel candidate. First, a caught secret-use failure followed by a
sequential retry reproduced a second provider entry; the request accessor now
checks `secretAccessFailed` before another SecretGate entry. Second,
`new Uint8Array(undefined)` silently created an empty view; the provider
callback now refuses values that are not `Uint8Array` before staging or calling
consumer code. Third, Grok.com identified same-stack re-entry from inside the
consumer callback, before the outer SecretGate call returned and set the
failure latch. The new regression failed with HTTP 200 and two provider uses;
the request accessor now refuses nested secret access, latches the request as
failed, and allows only non-nested sequential use. At that review snapshot, the
owner-selected zero-length refusal implementation and test remained open; the
later candidate follow-up below records its bounded implementation evidence.
Cross-realm values and provider-retained source buffers also remain outside
what this `instanceof` check establishes.

Current dirty-source pins:

- `packages-ts/galerina-framework-app-kernel/src/kernel.ts` — SHA-256
  `FE195545EF0DC2B9D4A418E2881EC4A49FC9324FD1C5491DE14116F33EC71A2E`.
- `packages-ts/galerina-framework-app-kernel/src/secret-gate.ts` — SHA-256
  `22730E4E294873A054390C393429CF1D5A9C97AD65D5EA249C7AF6450ABE800C`.
- `packages-ts/galerina-framework-app-kernel/tests/secret-gate.test.mjs` —
  SHA-256 `EC690F91695AE654CB85802BB36FE45148A142E327BDBF0865935AAB5A76BD91`.

`npm run build` passed; the complete focused
`node --test tests/secret-gate.test.mjs` run passed **25/25**. The full
`npm test` passed typecheck/build and reports **384/396**: two signature-posture
assertions and ten compiler/conversion/package tests fail, including missing
`@galerina/data-json` imports. These failures remain unclassified against a
clean baseline. SuperGrok's accepted task
`supergrok-secretgate-retry-after-failure-20261005` pins the earlier state
before the same-stack regression/guard; its answer must be treated as stale for
the new delta and reconciled before use. Grok.com response
`e020ea94-41d8-49c8-a502-9c7531611bdf` identified the same-stack case and
criticized the `Uint8Array` contract, but did not inspect the new guard. Astra
review remains pending.

These are candidate TypeScript controls only. They do not contain
provider-owned plaintext, handler copies or transferred buffers; do not
preempt synchronous JavaScript, establish Fungi-owned custody, select a real
operation/host profile/key authority/recipient, or prove runtime deployment.
RD-1413, RD-1414, RD-1415 and composed product adoption remain **HOLD /
NON_AUTHORIZING**; no product TODO is closed by these changes. No commit or
push was made.

### 2026-10-05 deadline-slot correction — local TypeScript candidate only

Astra's fresh review found a P1 lifecycle defect in the synchronous deadline
candidate: when a handler blocks past its deadline and then throws
synchronously, `handlerPromise` is never assigned. The timeout path previously
deferred slot release anyway, leaving `maxConcurrent: 1` stuck at 429 for later
requests. I added a regression that reproduced exactly `504` followed by the
incorrect `429`, then changed the catch path to defer release only when an
actual handler Promise exists. After rebuilding, the same sequence returns
`504` then `200`; the focused RD-1414/SecretGate/security-closure set passes
**42/42**. Package `npm test` passes typecheck/build and reports **398/400**;
the two failures are the existing `fuse-compose.test.mjs` signature-posture
expectations failing earlier on the required revocation check. Their clean-main
baseline is not established.

This only repairs candidate timeout/slot bookkeeping. Synchronous execution is
still not preempted; asynchronous handlers that never settle can retain a
bounded in-flight slot indefinitely (availability risk, not a secret-memory
lease); TypeScript buffers/copies, host/runtime custody, the real protected
operation, platform profile, key/provider owner, recipient-bound release, and
RD-1296 reconciliation remain open. Grok.com and SuperGrok feedback is advisory;
SuperGrok ANSWER-02 now accepts the slot-release fix narrowly after current-pin
rehash. It does not cover the response-encoding deadline gap recorded below.
Product
RD-1413–1415 and composed adoption stay **HOLD / NON_AUTHORIZING**. No product
box is closed; no commit or push was made.

Current candidate pin for this correction:

- `packages-ts/galerina-framework-app-kernel/src/kernel.ts` — SHA-256
  `32831D2DF94F7FACF86748DB273978601B28DEFA2C6842FA288D55E8BA6216C2`.
- Regression: `packages-ts/galerina-framework-app-kernel/tests/rd1414-sync-deadline.test.mjs` —
  SHA-256 `1F4A40FFC22526C94C1E188290A722F5E8FBFF1F028113191517A016637205E3`.
- Current revalidation: app-kernel `npm run typecheck` **PASS**; `node --test tests/rd1414-sync-deadline.test.mjs tests/security-closure.test.mjs` **17/17 PASS**.
  These checks cover only the dirty TypeScript candidate. The earlier **42/42** focused
  aggregate and **398/400** package run are historical results, not rerun in this revalidation.

### 2026-10-05 caught late-provider-callback refusal — local TypeScript candidate only

Astra's pre-fix scoped source review identified an uncovered case: a provider could save its callback,
invoke it again from a live-request microtask, catch the gate's refusal, and let the handler
return success because the gate-local violation did not reach the kernel's request-failure
latch. A regression reproduced **HTTP 200** before the change. The gate now reports its first
callback-contract violation to the request owner; the request remains terminally failed even if
provider code catches that late callback error. Rebuilt app-kernel and the focused
`node --test tests/secret-gate.test.mjs` pass **33/33**, including the REAL SealArena-backed
case. Package `npm test` passes typecheck/build and reports **431/433**; two
`fuse-compose.test.mjs` signature-posture assertions still fail earlier on
`FUNGI-FUSE-REVOCATION-REQUIRED`. A clean-main comparison has not established their baseline.

The post-fix Astra review has been requested and is pending. Current dirty-source pins:

- `packages-ts/galerina-framework-app-kernel/src/kernel.ts` — SHA-256
  `3473AA79EDED7A74CC99AAA5BBC44E04B43B4E72393086287B1CAED3D101316`.
- `packages-ts/galerina-framework-app-kernel/src/secret-gate.ts` — SHA-256
  `1F22409F0305B1204A7D12920C6F466EDB15C055BF5A3555A0997FCC4F997C3A`.
- `packages-ts/galerina-framework-app-kernel/tests/secret-gate.test.mjs` — SHA-256
  `C17C6DDBCBA5C12F74D6EFC31F31FA6F18CDF98AD9AC4DC2C40388260561AC5E`.

Later same-day positive-length follow-up: the provider-caught empty-value
regression failed before the change because the empty view reached consumer
code. A captured typed-array byte-length intrinsic now refuses a zero-length
provider value before consumer entry and notifies the request owner; a provider
cannot swallow the refusal and continue. The focused regression pair passes
**2/2**. `npm test` passes typecheck/build and reports **432/434**; the two
remaining failures are the `fuse-compose.test.mjs` signature-posture assertions
that fail earlier on `FUNGI-FUSE-REVOCATION-REQUIRED`; their clean-main baseline
is unverified. `git diff --check` passes. Latest pins:

- `packages-ts/galerina-framework-app-kernel/src/kernel.ts` — SHA-256
  `3473AA794EDED7A74CC99AAA5BBC44E04B43B4E72393086287B1CAED3D101316`.
- `packages-ts/galerina-framework-app-kernel/src/secret-gate.ts` — SHA-256
  `8297E27EAE76EE491A51B91C0181A279DBC4A93C5F10301D16218438432CFBBA`.
- `packages-ts/galerina-framework-app-kernel/tests/secret-gate.test.mjs` — SHA-256
  `5FA966961335D285897BA42C6A97D84282B15AC3E05800C0284100C0E6191AB8`.

This follow-up is still only a dirty TypeScript candidate: no Fungi/runtime
wiring, actual `POST /auth/verify` route, physical erasure, or product custody is proven.
The coupled RDs remain **HOLD / NON_AUTHORIZING**.

This closes only the reproduced TypeScript request-latch gap. It does not prove Fungi/runtime
behavior or product custody, and it does not close the remaining same-realm, buffer-copy,
provider ownership, cleanup/reuse, real protected operation, host-profile, recipient-release,
or RD-1296 evidence. The accepted owner choices and product holds still apply; RD-1413–1415
remain **HOLD / NON_AUTHORIZING**, with no product TODO closed, commit, push, or merge.

### 2026-10-05 response-publication deadline review — candidate source only

Grok.com follow-up `099bfe77-1b39-4dad-b8b7-df94ba89934f` withdraws its earlier
double-release objection: current `slotReleased` makes decrement idempotent, and
the controlled timeout test is consistent with one route-concurrency slot held
through settlement. It found no demonstrated confidentiality/integrity exploit
in the supplied evidence; a never-settling handler is a bounded-slot availability
and denial-of-service risk. This review did not run tests or inspect the source.
In refutation follow-up `6989e255-44a3-4be6-a78f-254d4c62bf51`, Grok labels the
supplied source sequence **NOT VERIFIABLE** (it did not inspect the pin) while
agreeing that the described `toJSON()` interleaving is a feasible nominal-late
success, distinct from replacing an already-selected 504 or proving disclosure.
Its proposed discriminator is a blocking `toJSON()` that invokes the captured
`getSecret`; observe final status and provider-use count. Astra's independent
inspection of the matching local hash confirms the source sequence exists. At
the time of that review the case had not been executed; the later candidate
regression results are recorded below.

Astra independently inspected the exact current pins below (hashes matched
before/after inspection; no tests run). Slot accounting is **PASS narrowly**:
`kernel.ts:638–658` guards one decrement; the supplied tests cover controlled
late settlement and a synchronous late throw. A never-settling handler can still
hold one bounded slot indefinitely. For secret access and response integrity,
the result is **PARTIAL**: the kernel gates accessor calls before provider entry
and retires `requestActive` before response preparation, so no post-timeout
accessor admission or overwrite of an already-selected 504 is established in
this source. A provider operation admitted before expiry may nevertheless finish
after expiry; cancellation/rollback is not shown.

A separate, source-derived deadline gap remains: after the handler passes the
deadline check at `kernel.ts:760`, response getters and `JSON.stringify` run at
`785–794`; the success response returns at `804–806` without another deadline
check. A handler-controlled getter or `toJSON()` that blocks across the deadline
can therefore make this candidate publish success after the deadline. This is
not an observed execution, does not replace a 504 already selected, and is not
proof of secret disclosure. A `Uint8Array` response body is also passed through
by reference. The reported 17/17 and typecheck are Codex-provided results, not
Astra-run evidence; build correspondence was not checked by Astra.

Remaining discriminating tests: (1) captured accessor invoked after asynchronous
504 causes zero provider/callback uses, with saved 504 status/headers/body
unchanged after late resolve and reject; (2) separately count a pre-expiry
provider admission whose side effect completes after expiry; (3) after late
resolve or reject, keep a replacement request pending and confirm a third
request still gets 429 until settlement. The blocking-serialization and
typed-array-size cases are now covered by the candidate delta below. These are
candidate TypeScript controls only; no
Fungi byte ownership, alias erasure, Linux/TEE isolation, or RD closure follows.
The coupled RD-1413–1415 product state remains **HOLD / NON_AUTHORIZING**.

### 2026-10-05 response-publication candidate delta — local TypeScript only

The blocking-serialization regressions first failed against the built pre-fix
candidate for the expected reasons: blocking `toJSON()` returned **200** instead
of 504, and blocking then throwing returned **500** instead of 504. Astra's
independent audit then found that reading a handler-overridable typed-array
`byteLength` after deadline arbitration could still allow a late **200** or
conceal an over-budget response. The candidate now captures and calls the
intrinsic typed-array byte-length getter, snapshots the handler body once, checks
the deadline after handler-controlled getters/serialization, and gives expiry
precedence over a serialization exception. The success-path regression invokes
a captured `getSecret` during `toJSON()` and confirms zero provider and consumer
calls; additional regressions verify the own getter is not invoked and true
backing length still enforces the response budget. A fourth check also showed a
handler could replace global `Reflect.apply` and make dynamic invocation lie;
the kernel now captures that intrinsic before handler execution, and the test
refuses the concealed over-budget body. The focused
SecretGate/security-closure/deadline set passes **47/47** after `npm run build`.
Package `npm test` passed typecheck/build and reports **403/405**;
the two failures remain the existing `fuse-compose.test.mjs` signature-posture
expectations, which fail earlier on the current mandatory revocation check.
Their clean-main baseline is not established. Astra found and specified the
typed-array bypass on its first audit; its independent re-review of the exact
corrected delta is pending.

Current dirty-source pins: `kernel.ts` SHA-256
`6C33189F59D25269388271457E4E63C26E24248E85C1B56BF3441AD1E2BBB0B1`;
`tests/rd1414-sync-deadline.test.mjs` SHA-256
`C907C79FCF2EEB68E30267CD7B23F6EB7ED281ED602A3C897587B6AAFEFBA31A`.
This remains a TypeScript candidate control. It does not preempt synchronous
execution, establish Fungi-owned bytes or host isolation, prove a product route,
or close any RD. All RD-1413–1415 and composed adoption statuses remain
**HOLD / NON_AUTHORIZING**.

### 2026-10-05 post-pull candidate revalidation — local TypeScript only

After the feature checkout was fast-forwarded to `origin/main` at
`e1c2496f3f36d154a445ba9c302401ccaaf74bae`, the preserved dirty candidate was
reapplied and rebuilt. Typecheck and build passed; the focused SecretGate,
security-closure, synchronous-deadline and strict Fungi CLI route-dispatcher
tests passed **52/52** on Node `v24.18.0` / npm `12.0.2`. This is a fresh
candidate receipt only. It does not prove that the route is served by the
loaded application, that Fungi owns plaintext bytes, or that provider/handler
copies are erased.

These exact post-pull working-tree SHA-256 pins supersede the earlier
`6C33189F…` / `C907C79F…` candidate pins above; those older values do not match
the current files:

- `packages-ts/galerina-framework-app-kernel/src/kernel.ts` —
  `25BD2707C41B3159E743706FB4F01CE95D8EE13809EA87ECED5E34C6BD940E03`.
- `packages-ts/galerina-framework-app-kernel/src/secret-gate.ts` —
  `8FDA38DE0E3DF6FFD72506E54F191CFD6109833386DD33250FCBCF0016139547`.
- `packages-ts/galerina-framework-app-kernel/tests/secret-gate.test.mjs` —
  `BE3132A7134BFDCFA51D7C28E81F8E486654C95CE04D13280CCEA464266275A6`.
- `packages-ts/galerina-framework-app-kernel/tests/security-closure.test.mjs` —
  `1F1FC6C88667AEE26794E6954C5E37ABA7D58DA65FFA7D6DE62DB0D5DA484560`.
- `packages-ts/galerina-framework-app-kernel/tests/rd1414-sync-deadline.test.mjs` —
  `02DB07A406E473CF7E5D3D74E7113C082E658CC03DB4E545C80CCA255D147B83`.
- `packages-ts/galerina-framework-app-kernel/tests/rd1413-route-dispatcher-strict-cli.test.mjs` —
  `7E28DA393E0EB6335A7AFB79F7857ADA237A1B42956C40A9340A81C12335DAD2`.

The RD owner query remains `REFUSED` because the KB's tracked RD sources are
dirty. The exact owner files and accepted reviews were opened directly instead;
the refusal is not upgraded to fresh index evidence. RD-1413, RD-1414, RD-1415
and composed adoption remain **HOLD / NON_AUTHORIZING**. No product TODO is
closed by this revalidation.

### 2026-10-05 coupled SecretGate security regressions — local TypeScript only

Three focused regressions were added and first reproduced against this
post-pull candidate: a handler could mutate the shared route policy to request
an undeclared secret; provider replacement of the global `Uint8Array` could
make gate cleanup overwrite provider-owned bytes; and synchronous provider work
could cross the deadline before the consumer received plaintext. Astra's
independent read-only review confirmed those paths and found two adjacent
issues: a shared `Array.prototype.includes` replacement could still alter the
secret allowlist, and a post-idempotency provider-loss refusal leaves the
already-claimed key reserved.

The candidate now copies resolved policy state away from both route declarations
and each handler-visible context, scans secret allowlists without dispatching
through mutable array prototype methods, captures the typed-array constructor
before provider callbacks, and rechecks the monotonic deadline immediately
before passing staged bytes to the consumer. The provider-loss case remains
fail-closed. Retry rule for this TS seam: refusals before a successful atomic
idempotency claim do not consume a key; after the claim succeeds, later refusal
burns it because the store contract has no ownership-bound rollback. A same-key
retry returns 409; callers must reconcile and use a new key. This is an
availability tradeoff, not proof of the eventual Fungi/product recovery policy.

Fresh package typecheck/build passed. The focused SecretGate,
security-closure and synchronous-deadline suites pass **57/57** with zero skips.
Full `npm test` is **413/415**: the two remaining failures are the
`fuse-compose.test.mjs` signature-posture assertions, which encounter the
required revocation refusal first. Their source and test files are unchanged
from `HEAD`; a clean-main baseline run remains unverified. Current candidate
SHA-256 pins:

- `packages-ts/galerina-framework-app-kernel/src/kernel.ts` —
  `2BE5EB65ACF3B14F6FAB9D35F6F5D68846CBBA897123798F9A051E16807A7E08`.
- `packages-ts/galerina-framework-app-kernel/src/secret-gate.ts` —
  `D472D2BF5F67E0602D8F802E40089204E04B296116F3F0DFAD0520CBECB597A9`.
- `packages-ts/galerina-framework-app-kernel/tests/security-closure.test.mjs` —
  `CC3EDB32459EBED87EF92CF268B662BAD5B00F5794D68CB8BE2FF1792076A6C6`.
- `packages-ts/galerina-framework-app-kernel/tests/secret-gate.test.mjs` —
  `617879C43071E904E78D295F98727965CAF881BF6E01A7C9F74500973FD821CD`.
- `packages-ts/galerina-framework-app-kernel/tests/rd1414-sync-deadline.test.mjs` —
  `258A543638F03B4D239F895846FA7E2E0510C5665D92F9A052B92DD6CF53A38C`.

This is candidate-level TypeScript gate hardening only. The protected operation,
Fungi-owned secret bytes/runtime, admitted host profile, provider/key custodian,
recipient-bound release, alias-complete cleanup, and production receipt remain
unproved. The Astra review preceded the final two remediation edits; focused
verification was rerun, but this exact final delta has not had a second review.
No RD-1413, RD-1414, RD-1415, or composed-adoption hold is closed.

### 2026-10-05 Astra follow-up remediation — local candidate, review pending

Astra's independent exact-diff review reproduced four more defects; each new
regression failed against the prior build and passes after the local fix:

- Policy list copying now uses captured intrinsics and indexed own-property
  writes, so handler replacement of `Array.prototype[Symbol.iterator]` cannot
  mutate the private secret allowlist on a later request.
- SecretGate rechecks literal provider presence after staging and before
  consumer entry; a provider that revokes and wipes its storage during `use()`
  now refuses instead of delivering the stale staged copy.
- The kernel rechecks its irreversible request-failure latch at the final
  staged-byte delivery boundary, so provider-caught re-entry refusal prevents
  the pending outer consumer callback.
- Audit request ID/method/path are snapshotted before dispatch, so handler-
  installed blocking getters are not evaluated after deadline arbitration.

Fresh app-kernel build passed; focused SecretGate, security-closure and
synchronous-deadline checks pass **61/61**. Full `npm test` passes
typecheck/build and reports **417/419**. The same two `fuse-compose.test.mjs`
signature-posture expectations fail earlier on required revocation refusal;
their clean-main baseline remains unverified. A fresh independent Astra
remediation review is pending. The transfer characterization still proves
that a handler-transferred copy survives the attempted wipe even though the
kernel returns 500; this is exposure evidence, not cleanup success.

Exact current dirty-source SHA-256 pins:

- `kernel.ts` `0D11F575336DF9F274DD45CE898C9FFD73B7D9309468BA6AA2196EA69236216D`.
- `secret-gate.ts` `139DD0EF5753D41E4309E05EE2A402E2F09D4F3517C208031AF253929F370030`.
- `security-closure.test.mjs` `1A1BBCA6869D5925DF18A6B28E92235CA3474EF4F8E2268611AACEF08D84BB1B`.
- `secret-gate.test.mjs` `9FA460C15FEA17A1FE1B4BCD95F41A3150473462425A762F2A04DC37AE7B5304`.
- `rd1414-sync-deadline.test.mjs` `B5A48151B0BFAA3B09A12B0F76E502155F245A967D56E23BFA365DC773142E1A`.

These are still TypeScript candidate controls, not Fungi-owned memory or a
real protected operation. Provider lease semantics and malicious provider
copies, handler-transferred copies, physical erasure, attested host/TCB,
recipient-bound release, and durable recovery remain open. All coupled
RD-1413–1415 and composed-adoption holds remain **HOLD / NON_AUTHORIZING**;
no product TODO is closed.

### 2026-10-05 Astra challenge follow-up — local TypeScript candidate

Astra's exact-delta review found two additional authorization/deadline
weaknesses and one refusal-ordering inconsistency. Three regression tests were
first run against the prior build and failed on the reported behavior:

- Replaced `Array.prototype.some` could mutate the kernel-private required
  scope list and admit a request without its required scope. Scope membership
  now uses indexed comparisons rather than mutable array/set prototype methods.
- A handler-installed `AbortSignal.aborted` getter could run during deadline
  arbitration and trigger a caught re-entrant refusal after the initial latch
  check. Deadline truth is now tracked in kernel-private state; the public
  signal property is not consulted as authority.
- A slow response-body getter followed by an over-budget byte array returned
  503 before noticing that the deadline had expired. The candidate checks the
  monotonic deadline before returning the size refusal.

Fresh app-kernel build and the focused SecretGate/security-closure/deadline
suite pass **64/64**. Full package `npm test` reports **420/422**: the same two
`fuse-compose.test.mjs` signature-posture expectation failures, which encounter
the required-revocation refusal first; clean-main baseline remains unverified.
A new read-only Astra review of these exact changes is pending. The fix does
not convert timeout into preemption, and still does not revoke bytes already
transferred by a handler. All three RDs and composed adoption remain
**HOLD / NON_AUTHORIZING**; no product checkbox is closed.

Current source/test pins for this follow-up:

- `packages-ts/galerina-framework-app-kernel/src/kernel.ts` —
  `9BCF5F229BF10412E9A6E2E2260BEA73F297AB1B6CF41AF3D1ACACDD35950546`.
- `packages-ts/galerina-framework-app-kernel/tests/security-closure.test.mjs` —
  `A585E8463EFF7BB1328151FEABED2E4199DAD4B709B0E9CD62E418075083563F`.
- `packages-ts/galerina-framework-app-kernel/tests/rd1414-sync-deadline.test.mjs` —
  `56A652911D225786BF10362BC787CCE26BC030B125D1151C39FFEF309EBABD7B`.

### 2026-10-05 Astra second challenge follow-up — local TypeScript candidate

Astra then demonstrated three adjacent hostile-handler cases: mutable
`Map.prototype.get` exposed the private protected-route policy; replacing
`AbortController.prototype.abort` could throw out of the timer before timeout
settlement; and a replaced `Date.now()` callback ran after deadline arbitration
during audit construction. Regressions reproduced all three before the fix.
The kernel now routes its private Map/Set/WeakMap access through captured
intrinsics, captures the abort constructor/method and wall-clock function, and
rejects the timeout promise before notifying abort listeners.

Fresh build and focused SecretGate/security-closure/deadline tests pass
**67/67**. Full package `npm test` reports **423/425**, with only the two known
`fuse-compose.test.mjs` signature-posture expectations failing at the earlier
mandatory-revocation refusal; clean-main baseline remains unverified. A new
independent Astra review of this exact delta is pending. This is still
TypeScript seam hardening only: it does not establish the selected Fungi-owned
runtime, protected route, host profile, physical cleanup, or authorized
release; all RD-1413–1415 and composed adoption remain **HOLD /
NON_AUTHORIZING**.

Current source/test pins for this follow-up:

- `packages-ts/galerina-framework-app-kernel/src/kernel.ts` —
  `C686D7AA7374D009AD80A0F781EC811AF45E3BADFA74758973E94B06C1436232`.
- `packages-ts/galerina-framework-app-kernel/tests/security-closure.test.mjs` —
  `7EDDA6D1366DE5955F92F2F4E0D9586C0958FC88ADF71A28E0D601C8D93B222F`.
- `packages-ts/galerina-framework-app-kernel/tests/rd1414-sync-deadline.test.mjs` —
  `3CB08F21EDFDC62EF5D420AE2981A40E4E1C30E11AEF1DC3D94D9DE4E6D8CE51`.

### 2026-10-05 Astra third challenge follow-up — local TypeScript candidate

An independent source review identified three adjacent hostile-handler paths:
an inherited `Object.prototype.then` getter could access and weaken the private
route policy; replaced `Array.prototype.push` could suppress required audit
retention; and replacing `Promise.race` could strand timeout settlement. New
isolated-process regressions reproduced all three against the previous build.
The candidate now returns null-prototype pipeline envelopes, captures array
queue operations and `Promise.race`, and passes those controlled attacks.

Fresh typecheck/build and the focused SecretGate/security/deadline set pass
**70/70**. Full app-kernel `npm test` passes **426/428**; the only failures are
the same two `fuse-compose.test.mjs` signature-posture expectations reaching
the earlier mandatory-revocation refusal. A clean-main baseline is still
unverified. Astra's independent source audit returned **HOLD** with four more
gaps in the same-realm hostile-handler boundary:

- `Object.defineProperty` descriptor conversion can expose the policy through
  inherited descriptor getters even though the envelope has a null prototype.
- Native array insertion still invokes inherited numeric setters, exposing the
  private required-audit queue despite captured `push`/`shift` methods.
- Captured `Promise.race` still obtains mutable `Promise.resolve` and depends on
  mutable iteration/then machinery for timeout settlement.
- The public async `handle()` response can be changed by inherited `then`
  accessors after audit and deadline checks, desynchronizing response and audit.

These are source-review findings; Astra did not execute the attacks. The three
new tests prove only their named earlier hooks, not complete hostile-intrinsic
resistance. Treat this as an architecture stop signal: do not call the
same-realm TypeScript candidate hardened or merge-ready by adding unbounded
intrinsic patches. Revisit isolation/runtime ownership and the actual Fungi
route. The real protected route, Fungi-owned byte runtime, attested host
profile, physical cleanup, and authorized release remain open. RD-1413–1415 and
composed adoption remain **HOLD / NON_AUTHORIZING**.

- `packages-ts/galerina-framework-app-kernel/src/kernel.ts` —
  `5C8F2EDA750F54016A6A996FD1172AE7C95D4D4FF7C7755F7BE989B50B5974EE`.
- `packages-ts/galerina-framework-app-kernel/tests/rd1414-hostile-intrinsics.test.mjs` —
  `81CA3E8DF6FF548DC90C561A89DFCF5268CCAFDA47A2C8EB3E1217F4A35BC781`.

**Fresh full app-kernel rerun, 2026-10-05:** `npm test` completed typecheck and
build, then reported **429/431** tests passing, **2 failing**, zero skipped.
Both failures are unchanged `tests/fuse-compose.test.mjs` assertions; current
`fuse-loader.ts` refuses first with `FUNGI-FUSE-REVOCATION-REQUIRED`, before
the assertions' expected signature-posture errors. The test file is unchanged
from this worktree's `HEAD`, but no clean-`HEAD` baseline run was performed, so
do not call these failures pre-existing. Pins: `fuse-loader.ts`
`03C1EA2E80F15A1448C38885BC8D2F6676AA5341FD04634CC7AFC08F4CE05334`, and
`fuse-compose.test.mjs`
`499A1133A6C03B265629F4DCE605DAEDE029199CF6D4355B18AAD6748DF2FCDC`.
This package result is not RD-1413–1415 route evidence and changes no product
hold.

### 2026-10-05 coupled review and typed-array brand regression

The source-bound comparative review is recorded in
[`reports/rd1413-1415-coupled-review-20261005.md`](reports/rd1413-1415-coupled-review-20261005.md).
It reconciles the existing SuperGrok scenario answer with Astra's source review,
the approved zero-trust decisions, and local test results. It does not close an
RD. In particular, the real protected operation and parties, Fungi-owned
runtime/byte lease, measured Amazon Linux profile, complete cleanup/reuse, and
recipient-bound release/recovery are still absent. The review also records the
unresolved contract for a real operation requiring multiple secrets: do not
weaken the single-acquisition refusal; either specify one bounded atomic bundle
lease or refuse that operation until the ABI supports it.

Astra found that the local TypeScript candidate's mutable `instanceof`
Uint8Array check could be passed by a prototype-spoofed Uint16Array. A regression
first failed on the pre-fix build, then passed after checking the typed-array
brand through a captured intrinsic. This is a narrow TypeScript-boundary
candidate only; it establishes no Fungi/runtime/host or product security.
Focused verification passed 3/3; `npm test` completed build/typecheck but had
**433/435** tests pass, with two unresolved `fuse-compose.test.mjs` failures.
No clean-HEAD baseline was run. Astra's independent source review of the exact
final patch found no remaining brand-check bypass, but did not execute the
tests. Its source/spec review recommends focused cases for Proxy and
revoked-Proxy refusal, cross-realm Uint8Array acceptance, detached or
out-of-bounds refusal, and post-import intrinsic tampering. Intrinsic capture
does not protect against poisoning before module initialization; trusted
initialization remains an explicit assumption. SharedArrayBuffer-backed bytes
may be mutated during copying, so the brand check does not prove exclusive
ownership or a coherent snapshot. These are test/architecture follow-ups, not
evidence of another brand-check bypass. See the report for exact source/test
pins and review provenance. RD-1413–1415 remain **HOLD / NON_AUTHORIZING**.

**Owner-approved ECC/RAM-integrity direction, 2026-10-05:** use ECC/RAS as a
host reliability layer and a bounded protected staging-and-verification
protocol in Galerina; do not treat ECC or a second plaintext copy as zero-trust
protection. The proposed realization is one bounded protected quarantine
region, authentication of the exact bytes and canonical request context before
effects, promotion into a single Fungi-owned opaque lease, and fail-closed
cleanup before reuse. Exact integrity primitive, runtime/TCB support, bounds,
lease ABI, and trusted ECC evidence remain to be source-validated. An untrusted
host's reported ECC/status Boolean is not authority. A locator-only memory graph
may help reconcile allocation lifecycle but may not own bytes or capabilities.
This is an approved design direction, not implemented behavior or RD closure.
Sources and trade-offs are in
[`reports/rd1413-1415-coupled-review-20261005.md`](reports/rd1413-1415-coupled-review-20261005.md#ecc-analogy-hardware-reliability-versus-adversarial-integrity).

**Fresh coupled-source finding, 2026-10-05:** Astra's exact-head review and
Codex's independent synthetic replay show that the current name-only provider
can replace secret A with B during synchronous `use`; the final `has(name)`
still returns true and the consumer receives staged A (HTTP 200). This proves
that presence revalidation does not bind bytes to the authorized object/version;
it is a synthetic interface counterexample, not a production exploit. After a
fresh app-kernel build, the focused SecretGate/security-closure/deadline set
passes **74/74**; the inline replay against that build returned 200 with consumer
marker A after provider replacement with marker B. The suite does not cover this
replacement case or prove Fungi/runtime behavior. Next implementation
boundary: generation-bound atomic Fungi lease acquisition with explicit
revocation ordering, bounded opaque ownership and fail-closed retirement; no
TypeScript authority fallback and no plaintext through the adapter. The
approved governed `POST /auth/verify` route can be the synthetic harness, not evidence of
the real protected operation. See the coupled report's same-name replacement
finding and next bounded action. RD-1413–1415 remain **HOLD / NON_AUTHORIZING**.

### 2026-10-05 Astra/SuperGrok architecture reviews and v0.7 design delta

**Provenance correction:** `astra-ecc-stage-review-20261005.answer.md`,
SHA-256 `800F3AC94F09ABA7EFF0C418959E7F0EFAF980F7C0270A23675675F7F65C39EB`,
is the ECC/RAS and staged-byte follow-up, not the seven-item v0.1 review
previously attributed to it. Its recorded `kernel.ts` hash (`3473AA79…`) and
coupled-report hash (`C4CFC47D…`) do not match current pins (`68CF8ACA…` and
`37506772…`). The seven initial corrections are therefore labeled Codex design
synthesis in the draft; no separate source artifact for that synthesis is
currently pinned.

Astra's exact-delta reviews came through agents
`01a10e20-d54f-7a30-bba4-abf1c32d5573` and
`01a10e2c-1849-7b60-ad24-2bab119b1f90`. The first reviewed v0.2 SHA-256
`E0A8953171433B37787EEB1391414945D12A999634B0AD23576587F6D12C7DCA`, branch
`codex/rd1413-1415-coupled-route-20261004`, HEAD
`e1c2496f3f36d154a445ba9c302401ccaaf74bae`, and returned **PARTIAL** for
lifecycle, byte/trust-boundary and source/evidence; **NOT_VERIFIABLE** for a
loaded protected operation/platform enforcement. Its v0.4 review was bound to
design SHA-256 `FCEE68175E12F1176646907E82FC6A8F96E866FC0471A152186A273EA93C4595`;
the response arrived through the reviewer task, not a separately hashed report,
and returned **PARTIAL** with no tests/injections executed. It identified seven
design deltas: atomic destination/write-authority/revocation enforcement; full
plaintext/key custody mapping; dependent-result invalidation after late faults;
review-provenance correction; authenticated recovery identity binding; opaque
ingress before protected semantic parsing plus named endpoint roots; and late
fault/control-state invalidation with truthful post-effect accounting. These
are design constraints, not product attack findings.

The design draft is now version 0.7 and contains those constraints, with
discriminating future tests. Private RD owners were reopened read-only; the
RD-1415 owner explicitly requires current write authority plus expected
destination version and separate storage commit/graph publication. The Fungi
`secret-gate.fungi` source is a listed package asset and its focused test emits,
admits and instantiates a WASM decision artifact. It remains a presence fold,
not wired into the live kernel path, where `kernel.ts` still executes
TypeScript `createSecretGate`. The exact owner hashes/states and source pins remain in the draft;
this review did not change private records or RD dispositions. SuperGrok and
Grok-Bot reports were reused, not re-dispatched. The owner-approved ECC/RAS plus
bounded protected-staging choice remains a scoped design decision, not approval
of the whole architecture.

Current candidate evidence: from the owning app-kernel package directory,
`npm test` completed typecheck, build, and the full package suite **439/439**;
the focused route strict CLI, SecretGate, hostile-handler and deadline subset
also passed **81/81**. An earlier targeted invocation from the repository root
failed because isolated test children resolved package `./dist/index.js`
against the wrong working directory; the proper package-root run passed. This
is TypeScript candidate evidence, not Fungi/runtime/host proof. Anti-Drift on
`docs` passed. The required code graph search returned `project not found or
not indexed`; freshness remains **UNKNOWN**, and no index was refreshed.

The v0.6 Astra review (agent `01a10e2c-1849-7b60-ad24-2bab119b1f90`) was bound to
design SHA-256 `EC9F7489407C5E2339255FEDA543CF9AA4122B1A051DA57D964D0F6B30786422`
and returned **PARTIAL** for lifecycle, trust boundary, and implementation
readiness; loaded operation/platform enforcement is **NOT_VERIFIABLE**. It
identified ambiguities in request/provider record length domains and validation
order, pre-admission scratch accounting, mutation prevention before consumer
effects, endpoint/grant binding order, historical recovery evidence versus new
incarnation authority, and Windows plaintext policy. No tests, injections,
source execution, or product inspection were performed.

The v0.7 draft incorporates those exact v0.4/v0.6 Astra deltas and the scoped owner choice
that ECC/RAS is host reliability only, alongside bounded protected staging;
neither a second plaintext copy nor ECC/RAS is treated as the zero-trust control.
The existing SuperGrok ECC/RAS follow-up is reused as scenario-only advice: the
ingress reservation is fixed/hard-capped rather than sized from an unauthenticated
length; each request/provider record has an authenticated length/count contract;
ECC/RAS cannot replace AEAD or Signet/schema validation; a post-correction byte
set must be re-authenticated; and writes through aliases/mappings/DMA must be
prevented before consumer use (otherwise refuse; post-effect faults are recorded
truthfully).
It did not inspect source or run tests. The Astra v0.7 follow-up returned
**PASS for the bounded v0.6→v0.7 design corrections** (lifecycle/trust-boundary
delta); implementation readiness remains **PARTIAL** and loaded-operation/
platform enforcement **NOT_VERIFIABLE**. It was document/hash inspection only,
with no source execution, tests, injections, or product evidence. The whole
document is still pending owner
approval. Concrete
operation/object/version, principal and custody owners, exact Amazon Linux
TCB/profile, protected-channel and revocation mechanisms, rollback-freshness
authority, Fungi allocation/lease ABI, output/storage contract, cryptographic
policy, and finite workload bounds remain unresolved. No product code or
private RD owner was changed; RD-1413, RD-1414 and RD-1415 remain
**HOLD / NON_AUTHORIZING**.

Current outstanding and blockers:
[outstanding-and-blockers-2026-09-23.md](reports/outstanding-and-blockers-2026-09-23.md).
The `e8f1b682…` head and scan details in this 2026-09-26 checkpoint are historical, not a
current-head receipt. Registered `main` is now at `05eb5c29be9592a42cdd48baaeb027279ff5299d`
and dirty. Historical
checkpoints `ed4a1359…` / `91b4dec0…` are earlier on this branch. This
document is not an exact-head receipt. Scan `0f6063dd` is 124/124 IDs
inventoried, **0 OPEN**. GROK-CODING-BATCH-READY Phase A+B complete. Items
1–15 remain INCOMPLETE_NON_AUTHORITATIVE. This refresh did not commit.

## Open-checkbox census — 2026-09-23

- [x] Counted Markdown `- [ ]` rows under this worktree `docs/` plus package
  `TODO.md` files: **2043** open boxes in **88** files. `docs/TODO.md` itself
  has **242**. Superpowers plans hold most of the rest. Historical procedure
  boxes are not a work queue.
- [x] Scan `0f6063dd` live inventory remains **0 OPEN / 120 PARTIAL / 4
  PATCHED**. Item-7 OPEN lows are exhausted.
- [x] Tower RD-1295 load-graph bounds (formerly labelled E01/RD-1296):
  `lstat` refuses symlinks;
  `MAX_LOAD_GRAPH_FILES` 4096, `MAX_LOAD_GRAPH_FILE_BYTES` 1 MiB,
  `MAX_LOAD_GRAPH_EDGES` 16384. Tests load-graph-bounds **3/3** plus
  RD-1295 isolation/products **83/83** (**86/86** combined). Residual:
  lstat→read TOCTOU.
- [x] Tower RD-1295 composition/load identity challenge at HEAD `e8f1b682`:
  Q1 NO_DEFECT (frozen `TOWER_COMPOSITION_IDS` / `COMPOSITION_CLUSTERS`);
  Q2 NOT VERIFIABLE as production check-then-load (`cert-gate` imports
  `/governance` directly). Focused **86/86**. No snapshot added. RD-1295
  not closed.
- [x] App-kernel Tower imports retargeted off the root barrel: `kernel.ts`
  uses `/governance`; registry modules use `/custody` (and `/governance`
  for trit fold). Tests tower-subpath-imports + kernel/registry **46/46**;
  Tower focused **87/87**. Independent scoped PASS `01a0cf3f-d35d`
  (`docs/independent-audits/2026-09-23-appkernel-tower-subpath-hold.md`).
  Residual: core-network still installs the Tower package.
- [x] `Array.range` charges Interpreter `stepBudget` (`chargeSteps(count)`)
  before allocation. Tests interpreter-compute-step-cap **9/9** plus
  domain-collections Array.range hostiles (**78/78** combined). Independent
  scoped PASS `01a0cf4a-ee43`
  (`docs/independent-audits/2026-09-23-array-range-step-budget-hold.md`).
  Scan `csf_03064225783c475027bf7f5b` stays PARTIAL_THIS_TREE. Residual:
  later metered at `MAX_UNMETERED_ARRAY_RANGE` 4096 (`01a0d06a-3160`).
- [x] MemoryLogSink aggregate UTF-8 ceiling 1 MiB plus
  `MAX_LOG_MESSAGE_CHARS` 4096 truncate. Tests logger **25/25**. Independent
  scoped PASS `01a0cf52-5c21`
  (`docs/independent-audits/2026-09-23-logger-byte-ceiling-hold.md`). Scan
  `csf_fd74b2a34bfe325906af1691` stays PARTIAL_THIS_TREE. Residual:
  later JsonLineSink line cap `01a0d061-70c5`; MemoryLogSink still retains
  large field JSON.
- [x] `PowerGovernor.read()` throws `LSP-READ-001` on a non-finite sensor
  value. Tests power-governor **12/12** plus thermal-envelope **6/6**
  (**18/18**). Independent scoped PASS `01a0cf57-56af`
  (`docs/independent-audits/2026-09-23-thermal-read-finite-hold.md`). Scan
  `csf_e145f9dfd60df70053acdab4` stays PARTIAL_THIS_TREE. Residual:
  throwing sensor still propagates unwrapped.
- [x] `graphFromJSON` admits 1 MiB / depth 32 / 16384 nodes / 65536 edges
  before parse return. Tests semantic-graph-json **4/4** plus reachable
  **2/2** (**6/6**). Independent scoped PASS `01a0cf5e-7f5b`
  (`docs/independent-audits/2026-09-23-semantic-graph-json-hold.md`). Scan
  `csf_b7c875ed001f66b8abedfc85` stays PARTIAL_THIS_TREE. Residual:
  `callers` unindexed; no duplicate-key scan.
- [x] `callers()` reverse-adjacency index for `calls` edges, result cap
  `nodes.length`. Tests semantic-callers **2/2** plus prior semantic **6/6**
  (**8/8**). Independent scoped PASS `01a0cf6c-807f`
  (`docs/independent-audits/2026-09-23-semantic-callers-index-hold.md`).
  Scan `csf_b7c875ed001f66b8abedfc85` stays PARTIAL_THIS_TREE. Residual:
  index is per-call not cached; `effectsOf` still scans.
- [x] `effectsOf()` adjacency index for `declaresEffect`, unique labels.
  Tests semantic-effects **2/2** plus prior semantic **8/8** (**10/10**).
  Scan `csf_b7c875ed001f66b8abedfc85` stays PARTIAL_THIS_TREE. Independent
  scoped PASS `01a0cf73-278c`
  (`docs/independent-audits/2026-09-23-semantic-effects-index-hold.md`).
  Residual: indexes rebuilt per call; no duplicate-key scan.
- [x] `listSourceFiles` shared scan budget: files 4096, dirs 4096, depth 32.
  Tests package-graph **39/39**. Independent scoped PASS `01a0cf66-5ef3`
  (`docs/independent-audits/2026-09-23-scan-traversal-budget-hold.md`). Scan
  `csf_d6acd81d895092a4750e52bf` stays PARTIAL_THIS_TREE. Residual: readdir
  failure still skips; lstat→read TOCTOU.
- [x] Package scan `MAX_SCAN_FILE_BYTES` 1 MiB and `MAX_SCAN_TOTAL_BYTES`
  32 MiB from `lstat` size before read. Tests package-graph **41/41**.
  Scan `csf_d6acd81d895092a4750e52bf` stays PARTIAL_THIS_TREE. Independent
  scoped PASS `01a0cf79-5f45`
  (`docs/independent-audits/2026-09-23-scan-source-byte-cap-hold.md`).
  Residual: lstat→read TOCTOU; 32 MiB total cap not live-exercised.
- [x] WASM host array store: `MAX_WASM_ARRAYS` 4096,
  `MAX_WASM_ARRAY_ITEMS` 1e6; unknown `__array_append` refuses.
  Tests wasm-runtime **15/15**. Independent scoped PASS `01a0cf81-7e2b`
  (`docs/independent-audits/2026-09-23-wasm-array-store-hold.md`). Scan
  `csf_e3409dfe75ff7adda18f556a` stays PARTIAL_THIS_TREE. Residual:
  `internString` unbounded.
- [x] WASM `internString` / host string pushes: `MAX_WASM_STRINGS` 4096,
  `MAX_WASM_STRING_CHARS` 1 MiB; `seedString` handle/length capped.
  Tests wasm-runtime **19/19**. Independent scoped PASS `01a0cf88-96de`
  (`docs/independent-audits/2026-09-23-wasm-string-store-hold.md`). Scan
  `csf_e3409dfe75ff7adda18f556a` stays PARTIAL_THIS_TREE. Residual:
  results/options/moneys/decimals unbounded.
- [x] WASM results/options/moneys/decimals: `MAX_WASM_HOST_RECORDS` 4096.
  Tests wasm-runtime **24/24**. Independent scoped PASS `01a0cf90-336d`
  (`docs/independent-audits/2026-09-23-wasm-host-records-hold.md`). Scan
  `csf_e3409dfe75ff7adda18f556a` stays PARTIAL_THIS_TREE. Residual:
  `seedString` still sparse-fills holes under MAX.
- [x] `AuditEgress.verifyChain` returns false when `hmacKey` is omitted.
  Tests hmac-chain + never-drop **10/10**. Scan
  `csf_0f748088754ddb920ceb641f` stays PARTIAL_THIS_TREE. Independent
  scoped PASS `01a0cf97-20cf`
  (`docs/independent-audits/2026-09-23-verifychain-omitted-key-hold.md`).
  Writer omission later refused (`EGR-KEY-002`, next row).
- [x] `AuditEgress` constructor throws `EGR-KEY-002` on omitted `hmacKey`;
  explicit `Uint8Array(32)` is the named development key (`strictKey` →
  `EGR-KEY-001`). Options `hmacKey` is required. Tests egress **32/32**
  plus Tower/PCI consumers **46/46**. Independent scoped PASS
  `01a0d003-1eab`
  (`docs/independent-audits/2026-09-23-auditegress-writer-key-hold.md`).
  Scan `csf_0f748088754ddb920ceb641f` stays PARTIAL_THIS_TREE. Residual:
  PCI `readEgressBatches` still defaults ZERO_KEY; empty `Uint8Array` is
  HMAC-equivalent to 32 zeros without `strictKey`.
- [x] RD-1296 nested contextual record admission: `tryRecordLiteralAdoption`
  recursively checks nested `#record` literals against the field schema.
  Opaque `Record` is not validity. Return TYPE-008, let TYPE-002, call-arg
  TYPE-005. Tests type-checker-record-adoption **29/29**. Independent scoped
  PASS `01a0d00e-6950`
  (`docs/independent-audits/2026-09-23-rd1296-nested-record-admission-hold.md`).
  `--strict-types` refuses nested missing fields; plain check stays advisory.
  Q1 flatten helper still bypasses `checkTypes`. Full RD-1296 ABI
  (array-of-record deep copy, generation reuse) stays open.
- [x] RD-1296 exact typed return copy: `FUNGI-WASM-RET-001` refuses 65-word,
  zero/negative tags, and short memory; `invokeAdmittedExport` wipes after
  trap; `planNeedsPack` packs padded `[i32,i64,i32]`. Tests
  rd-1296-return-copy **7/7**; Q1 **27/27**. Independent scoped PASS
  `01a0d019-1a67`
  (`docs/independent-audits/2026-09-23-rd1296-return-copy-hold.md`).
  Wrap trap wipe and host-registry snapshots landed in the next row.
- [x] RD-1296 host-registry typed identity: `readArray` frozen snapshot;
  interned arrays `items.slice()`; `readResult`/`readMoney` owned copies;
  `wrapAdmittedExports` wipes on trap then rethrows. Tests wasm-runtime
  **27/27** plus rd-1296-host-registry **2/2**. Independent scoped PASS
  `01a0d021-6244`
  (`docs/independent-audits/2026-09-23-rd1296-host-registry-hold.md`).
  internResult/internOption intern-by-copy landed in the next row. Residual:
  array-of-record deep copy, generation reuse, secret-flow reachability.
- [x] RD-1296 internResult/internOption intern-by-copy: stores `{ tag, value }`
  / `{ kind, value }` field copies. Mutating `readResult`/`readOption` copies
  or an `internArray` input after intern leaves the store. Tests wasm-runtime
  **30/30**. Independent scoped PASS `01a0d02a-a373`
  (`docs/independent-audits/2026-09-23-rd1296-intern-copy-hold.md`).
  Array-of-record copy landed in the next row.
- [x] RD-1296 array-of-record copy: `copyArrayRecords` snapshots interned
  pointers then copies guest i32 fields; `FUNGI-WASM-HOST-001` refuses
  incomplete copies. Tests wasm-runtime **35/35**. Independent scoped PASS
  `01a0d034-251d`
  (`docs/independent-audits/2026-09-23-rd1296-array-record-copy-hold.md`).
  Nested layout copy landed in the next row. Residual: generation reuse;
  secret-flow reachability.
- [x] RD-1296 schema-directed nested record copy: `copyArrayRecordsLayout`
  owns inner rows (`[[[7],99]]`); omitted nested ptr zeros; cyclic/depth>8
  refuse `FUNGI-WASM-HOST-001`. Tests wasm-runtime **39/39**. Independent
  scoped PASS `01a0d03f-69a6`
  (`docs/independent-audits/2026-09-23-rd1296-nested-record-copy-hold.md`).
  Secret nested layout copy landed in the next row. Residual: generation
  reuse; `MAX_RECORD_COPY_NODES` not live-exhausted.
- [x] RD-1296 secret-return nested layout copy: `finalizeSecretExportResult`
  optional `layout` owns inner rows then wipes; without layout, live nested
  pointers stay flat tagged words. Tests rd-1296-return-copy **10/10**; Q1
  **27/27**. Independent scoped PASS `01a0d049-36a5`
  (`docs/independent-audits/2026-09-23-rd1296-secret-nested-copy-hold.md`).
  `MAX_RECORD_COPY_NODES` live exhaustion landed in the next row. Residual:
  wrapAdmittedExports cannot take a layout; generation reuse.
- [x] RD-1296 live `MAX_RECORD_COPY_NODES` exhaustion: exported 4096;
  layout copy admits 4096 and refuses 4097 with `FUNGI-WASM-HOST-001` and
  no partial success. Tests wasm-runtime **41/41**. Independent scoped PASS
  `01a0d04f-f67a`
  (`docs/independent-audits/2026-09-23-rd1296-copy-node-bound-hold.md`).
  Wrap `returnLayouts` landed in the next row. Residual: generation reuse
  (intern/alloc monotone).
- [x] RD-1296 wrap `returnLayouts`: `admitAndInstantiate` passes per-export
  layouts into `wrapAdmittedExports`; wrapped `h()` owns `[[7],99]` then
  wipes; omit layouts stays `[1024,99]`. Tests rd-1296-host-registry **4/4**.
  Independent scoped PASS `01a0d059-f944`
  (`docs/independent-audits/2026-09-23-rd1296-wrap-return-layouts-hold.md`).
  Residual: generation reuse (intern/alloc monotone). Default wrap without
  `returnLayouts` stays flat. Full RD-1296 ABI stays PARTIAL.
- [x] JsonLineSink whole-line bound: `MAX_LOG_LINE_CHARS` 4096; oversize
  lines become a JSON overflow marker. Tests logger **27/27**. Independent
  scoped PASS `01a0d061-70c5`
  (`docs/independent-audits/2026-09-23-jsonlinesink-line-cap-hold.md`).
  Scan `csf_fd74b2a34bfe325906af1691` stays PARTIAL_THIS_TREE. Residual:
  MemoryLogSink still retains large field JSON.
- [x] Direct `callStdlib("Array.range")` meters without double-charging:
  missing `chargeSteps` refuses above `MAX_UNMETERED_ARRAY_RANGE` 4096;
  supplied `chargeSteps` is one debit. Tests compute-step-cap **12/12**.
  Independent scoped PASS `01a0d06a-3160`
  (`docs/independent-audits/2026-09-23-array-range-callstdlib-meter-hold.md`).
  Scan `csf_03064225783c475027bf7f5b` stays PARTIAL_THIS_TREE. Residual:
  unmetered path still allocates up to 4096; sync fast-path remains
  separate. WASM `__range` meter-before-allocate landed (`01a0e2ba-599c`).
- [x] `seedString` densely fills holes with `""` so intern ids stay
  contiguous. Tests wasm-runtime **43/43**. Independent scoped PASS
  `01a0d074-2833`
  (`docs/independent-audits/2026-09-23-seedstring-dense-holes-hold.md`).
  Residual: intern/alloc still monotone (no generation reuse).
- [x] WASM `__range` meters store, cardinality, guest words, and fuel
  before allocating the JS items array; fuel debit after intern.
  Tests wasm-runtime **45/45**. Independent scoped PASS `01a0e2ba-599c`
  (`docs/independent-audits/2026-09-23-wasm-range-preallocate-hold.md`).
  Scan `csf_e3409dfe75ff7adda18f556a` stays PARTIAL_THIS_TREE. Residual:
  ranges still live in host JS arrays, not guest linear memory. Empty
  `__range` store pre-check landed in the next row.
- [x] Empty WASM `__range` (`to <= from`) refuses a full intern store
  before `internArrayItems([])`. Tests wasm-runtime **47/47**. Independent
  scoped PASS `01a0e2ce-444e`
  (`docs/independent-audits/2026-09-27-wasm-range-empty-store-hold.md`).
  Scan `csf_e3409dfe75ff7adda18f556a` stays PARTIAL_THIS_TREE. Residual:
  ranges still live in host JS arrays.
- [x] Live recount 2026-09-27 at dirty HEAD `e8f1b682`. This file now has
  **238** open Markdown checkboxes (`[ ]`), matching the 2026-09-26
  checkout check. Latest residual row is empty `__range` store pre-check
  (`01a0e2ce-444e`). This refresh did not commit.
- [x] WAT P9.4 type-directed `length`: Array/List → `__array_length`, String →
  `__str_length`. Tests wat-array-length-lowering **3/3** plus string-methods
  and fail-closed stmt **10/10** combined. Independent scoped PASS
  `01a0cfaa-6cec` (`docs/independent-audits/2026-09-23-wat-array-length-hold.md`).
  WAT emitter is not closed: Decimal stays fail-closed; C20 `matchesPattern`
  interpreter-only; remaining stmt kinds trap.
- [x] Interpreter `tryWhileFastPath` runs simple Int counted loops (identifier
  op literal; Int assigns only), charges `stepBudget`, traps on iteration cap
  and i32 overflow. Tests interpreter-while-fastpath **4/4** plus step-cap
  **13/13** combined. Independent scoped PASS `01a0cfb6-5079`
  (`docs/independent-audits/2026-09-23-interpreter-while-fastpath-hold.md`).
  Interpreter is not closed: Decimal `/` `%` stay unsupported; sync path
  still defers stdlib; ineligible loops stay on the walker.
- [x] Live recount 2026-09-23 at HEAD `e8f1b682`
  (`docs(roadmap): clarify committed checkpoint and SVG hold`). Checkbox
  census still **2043** open boxes in **88** files; `docs/TODO.md` **242**.
  Inventory still **0 OPEN / 120 PARTIAL / 4 PATCHED**. This refresh did
  not commit.
- [!] RD-0361 / RD-0349 / RD-0363 / RD-0364 / RD-0365 completion requests
  stay HOLD. WAT emitter and runtime interpreter are not closed (Decimal,
  C20, signing, vault/TPM, BitNet pin, R4). Checking those `[!]` rows
  would fake completion.
- [x] RD-1308 exact typed argument encoding for the pure-flow LRU:
  `encodePureFlowArgs` + `admitPureFlowCacheIdentity` + exact-mismatch
  miss + owned copies. Tests pure-flow-cache-identity **7/7**. Independent
  scoped PASS `01a0ceda-70d7`
  (`docs/independent-audits/2026-09-23-pureflow-exact-args-hold.md`). Scan
  `csf_456107f3e63d6f916462d1bf` stays PARTIAL_THIS_TREE. Not PATCHED.
- [x] Live recount 2026-09-23 after HEAD `ed4a1359`
  (`fix(status): preserve ten bounded ledger gates`). Checkbox census still
  **2043** open boxes in **88** files; `docs/TODO.md` **242**. Inventory
  still **0 OPEN / 120 PARTIAL / 4 PATCHED**. This session did not create
  `ed4a1359`. Remaining dirty paths include the RD-1308 candidate.
- [!] The **238** `docs/TODO.md` `[ ]` rows stay **HOLD**: `.fungi` pause,
  conversion, commit, Decimal/OAuth, durable backend, constitution, signing,
  hardware, bulk TypeScript retirement, SLIDE/VOK admission, Myco/graph
  owners. Checking them would fake completion. Tower RD-1295 composition
  identity is Q1 NO_DEFECT / Q2 NOT VERIFIABLE; compiler RD-1296, PARTIAL
  residuals, and PATCHED highs remain separate open engineering.
- [!] Items 1–15 remain BLOCKED/HOLD/EXCLUDED as inventoried. No commit,
  pin bump, or production admission from this census.

### Resolution continuation — 2026-09-22 (later than the three-boundary packet)

- [x] Q1 nested-call owned-arena wipe and guest-owned host cleanup are in the
  dirty tree (`outer(7)===14`; Q1 **27/27** including closed recursive flatten
  `[0,1,7]`). Independent scoped PASSes exist; production admission remains HOLD.
  Scan `csf_0906c00787369feb953dde55` PARTIAL_THIS_TREE.
- [!] Scan `0f6063dd` inventory is **124/124 IDs**
  ([disposition](reports/scan-0f6063dd-disposition-2026-09-22.md),
  [json](reports/scan-0f6063dd-inventory-2026-09-22.json)).
  **0** remain OPEN_ON_SCAN_SNAPSHOT (4 PATCHED_AUDIT_PENDING, 120
  PARTIAL_THIS_TREE). Remaining work is PARTIAL residuals, Tower RD-1295
  source verification, and separate compiler RD-1296, listed in
  [outstanding-and-blockers-2026-09-23.md](reports/outstanding-and-blockers-2026-09-23.md).
  Cluster-level repair is not full closure.
- [!] JSON v1 encoder byte-budget repair implemented; focused **7/7** and
  package **40/40** re-verified 2026-09-22 (impl untouched this batch). See
  [coding-batch-ready-2026-09-22.md](reports/coding-batch-ready-2026-09-22.md).
  Scan `csf_5d8c6b9918cd7dfe231ce75f` PARTIAL_THIS_TREE.
- [x] secrets-spore REPL exclusive no-echo (`promptNoEchoExclusive` + keypress
  detach). Dummy-value tests **7/7**. Independent scoped PASS `01a0cb29`
  (`docs/independent-audits/2026-09-22-cli-repl-echo-hold.md`). Hardware TTY
  NOT VERIFIABLE. Scan `csf_8eb750c29eea3b36b37a8d65` PARTIAL_THIS_TREE.
- [x] `executeWASMFlow` loop-fuel + worker deadline. Meter/Phase27/isolation
  **27/27**. Independent scoped PASS `01a0cb36`
  (`docs/independent-audits/2026-09-22-wat-execution-meter-hold.md`).
  Scan `csf_0a079c981e51180496dc447a` PARTIAL_THIS_TREE.
- [x] `galerina verify` authenticates decoded CBOR `.lmanifest` subject;
  JSON-sidecar-only signatures refuse. Helper tests **6/6**; hybrid CLI
  round-trip **1/1**. Independent scoped PASS `01a0cb43`
  (`docs/independent-audits/2026-09-22-cbor-subject-auth-hold.md`). Scan
  `csf_9f99c2b9351a58e3105857f0` PARTIAL_THIS_TREE.
- [x] Linux native registry publication opens existing generation with
  `O_NONBLOCK` and refuses FIFO (`LINUX_FIFO_REFUSED`). Classifier test
  **1/1** Windows; live FIFO tests **2/2** WSL. Independent scoped PASS
  `01a0cb4d` (`docs/independent-audits/2026-09-22-native-fifo-admission-hold.md`).
  Scan `csf_bae056fe7c8d64f567f4b7ec` PARTIAL_THIS_TREE. Windows native FIFO
  NOT VERIFIABLE.
- [x] WASM host `__range` refuses cardinality above guest linear-memory
  words and debits range fuel. Runtime tests **9/9**; range oracle **3/3**.
  Independent scoped PASS `01a0cb5b`
  (`docs/independent-audits/2026-09-22-wasm-range-host-hold.md`). Scan
  `csf_e3409dfe75ff7adda18f556a` PARTIAL_THIS_TREE.
- [x] `admitAndInstantiate` copies exclusive `Uint8Array` then re-hashes
  before instantiate; caller-buffer mutation cannot swap the module.
  Runtime tests **11/11**. Independent scoped PASS `01a0cb69`
  (`docs/independent-audits/2026-09-22-admit-instantiate-snapshot-hold.md`).
  Scan `csf_6ffbe767fb4a7baff5000c26` PARTIAL_THIS_TREE.
- [x] `withRetry` clamps attempts to 8; Infinity/non-positive collapse to 1.
  Tests `retry-policy-bounds.test.mjs` **4/4**. Independent scoped PASS
  `01a0cb76` (`docs/independent-audits/2026-09-22-retry-policy-bounds-hold.md`).
  Scan `csf_77b916a8ab8239a016c1794f` PARTIAL_THIS_TREE.
- [x] Unary-prefix depth guard + compiler source intake ceiling. Tests
  `parse-depth-and-source-bounds.test.mjs` **3/3**. Independent scoped PASS
  `01a0cb80` (`docs/independent-audits/2026-09-22-parse-depth-source-bounds-hold.md`).
  Scans `csf_bec723cd02be20807a46da3c` and `csf_4b117d1baa93121b41b11e87`
  PARTIAL_THIS_TREE.
- [x] Tri-regex `compile()` admits `maxNesting` into the work-budget (host
  ceiling 32). Refusals tests include caller maxNesting 2 vs depth 3.
  Independent scoped PASS `01a0cb88`
  (`docs/independent-audits/2026-09-22-triregex-nesting-budget-hold.md`).
  Scan `csf_e79c558f745535f0e23cab14` PARTIAL_THIS_TREE.
- [x] `fs.write*` refuses dangling symlinks under `GALERINA_FS_ROOT` via
  `readlinkSync` before `writeFile`. Tests `fs-root-symlink-refuse.test.mjs`
  **2/2**. Independent scoped PASS `01a0cb97`
  (`docs/independent-audits/2026-09-22-fs-root-dangling-symlink-hold.md`).
  Residual: TOCTOU between readlink and writeFile. Scan
  `csf_87352346f8708fa965b75642` PARTIAL_THIS_TREE.
- [x] BCrypt rounds 10..12 and async hash/compare (no hashSync). Tests
  `bcrypt-rounds-bound.test.mjs` **3/3**. Independent scoped PASS `01a0cb9f`
  (`docs/independent-audits/2026-09-22-bcrypt-rounds-hold.md`). Scan
  `csf_7a6508dbb21c910a7648d293` PARTIAL_THIS_TREE.
- [x] JWT HS* refuses PEM, SPKI DER, PKCS#1 DER, and JWK public keys as HMAC
  secrets. Bearer tests **30/30**. Independent scoped PASS `01a0cbae`
  (`docs/independent-audits/2026-09-22-jwt-hmac-pubkey-hold.md`). Scan
  `csf_5740f1c66d778367a4f731d6` PARTIAL_THIS_TREE.
- [x] Photonic packed-trit decode refuses count>1Mi, short buffers,
  offset+count overflow, and 2^35 word-index wrap. Bridge tests **16/16**.
  Independent scoped PASS `01a0cbb4`
  (`docs/independent-audits/2026-09-22-photonic-decode-capacity-hold.md`).
  Scan `csf_02156b5c510ca60c2a2637f7` PARTIAL_THIS_TREE.
- [x] Photonic partition decider refuses kernel n outside 1..4096 before
  allocating. Tests include n=1e9. Independent scoped PASS `01a0cbc0`
  (`docs/independent-audits/2026-09-22-partition-kernel-n-hold.md`). Scan
  `csf_fb5b3bf4d8124b5a9ea9f1e9` PARTIAL_THIS_TREE.
- [x] Myco `saveGraph` refuses dangling `.myco/index.json` symlink via
  `readlink`. Store tests include that case. Independent scoped PASS
  `01a0cbc9` (`docs/independent-audits/2026-09-22-myco-index-symlink-hold.md`).
  Residual: TOCTOU between readlink and rename. Scan
  `csf_018f73bf926a34658d55adfc` PARTIAL_THIS_TREE.
- [x] Stub ternary packed-trit decode refuses count>1Mi, short buffers,
  overflow, and 2^35 wrap. Bridge tests **10/10**. Independent scoped PASS
  `01a0cbd2` (`docs/independent-audits/2026-09-22-stub-ternary-decode-hold.md`).
  Scan `csf_0a13165351fee2628f4fc557` PARTIAL_THIS_TREE.
- [x] AI-guide write contained under build dir; `..` and dangling symlink
  refused. Independent review `01a0cbe1` HOLD: `fail()` after `readlinkSync`
  was swallowed by bare `catch {}`. Repair: `pathIsSymlink` + ancestor walk;
  `fail()` is outside that catch. Tests `ai-guide-path.test.mjs` **5/5**.
  Independent scoped PASS `01a0cbec`
  (`docs/independent-audits/2026-09-22-ai-guide-path-rereview-hold.md`).
  Residual: TOCTOU; `O_NOFOLLOW` absent on win32; build-dir root as a
  symlink is not walked. Scan `csf_ecf2128fafd9c3efdffc7611`
  PARTIAL_THIS_TREE.
- [x] Hybrid-engine `#admittedBridges` bind (HEAD `e1bb4a4f4`): substitution
  test pass. Scan `csf_f282dd36883a0c39f717e72d` PARTIAL_THIS_TREE.
- [x] Lexer FUNGI-LEX-005 on EOF and block-comment newlines. Tests
  `lexer-line-bounds.test.mjs` **4/4**. Independent scoped PASS `01a0cbf0`
  (`docs/independent-audits/2026-09-22-lexer-line-bounds-hold.md`). Residual:
  LEX-005 is a warning; typed content-block internal lines still skip the
  check. Scan `csf_554dd888b982b37741c01b17` PARTIAL_THIS_TREE.
- [x] TPL `#block` + frozen pool `Block` so generation forge and `_block`
  retarget cannot alias a reused allocation. Tests `tpl.test.mjs` **10/10**.
  Independent scoped PASS `01a0cc00`
  (`docs/independent-audits/2026-09-22-tpl-uaf-hold.md`). Residual: a
  cached `pool.i32` view still aliases bytes after free. Scan
  `csf_cc6db185bcfb679e18ea482a` PARTIAL_THIS_TREE.
- [x] Deno WebGPU spawn is argv + `shell: false` (`denoWebGpuSpawnSpec`).
  Hostile metacharacters stay one argv element. Tests
  `deno-spawn-spec.test.mjs` **3/3**. Independent scoped PASS `01a0cc05`
  (`docs/independent-audits/2026-09-22-deno-spawn-spec-hold.md`). Residual:
  `resolveDenoBin` still uses `execSync("where deno")` for discovery. Scan
  `csf_d87a999abe6e43db3197cc1f` PARTIAL_THIS_TREE.
- [x] Cold-boot persists an HMAC `rollback-floor` snapshot; a fresh
  orchestrator refuses an older authentic checkpoint after a later tick.
  Tests `cold-boot.test.mjs` include that hostile. Independent scoped PASS
  `01a0cc0d` (`docs/independent-audits/2026-09-22-cold-boot-rollback-floor-hold.md`).
  Residual: replacing both the user snapshot and the floor with a consistent
  older pair still rolls back. Scan `csf_aee31b6185becb47f883b0d7`
  PARTIAL_THIS_TREE.
- [x] Hybrid `checkBridgeAttestation` coalesces an in-flight promise so a
  concurrent infer cannot observe a null denial as success. Tests include
  concurrent infer. Independent scoped PASS `01a0cc19-604f`
  (`docs/independent-audits/2026-09-22-bridge-attestation-inflight-hold.md`).
  Residual: photonicCertifiedChecked is still set before await. Scan
  `csf_04b1ca56fd9143e13de6b0d2` PARTIAL_THIS_TREE.
- [x] Linked registry publication refuses an admit-only durability profile
  (`isReleasedRegistryDurabilityProfile`). Hostile in
  `registry-generation.test.mjs`. Independent scoped PASS `01a0cc19-ec23`
  (`docs/independent-audits/2026-09-22-owner-release-gate-hold.md`). Residual:
  WeakSet identity is the runtime brand. Scan `csf_4531c31d96dd7d2291a4d57c`
  PARTIAL_THIS_TREE.
- [x] Production/deterministic run requires host `grantedEffects` when the
  flow declares effects (`FUNGI-RUNTIME-GRANT-REQUIRED`). CapabilityHost
  intersects grants with declared. Tests `capability-host.test.mjs`.
  Independent scoped PASS `01a0cc28-0800`
  (`docs/independent-audits/2026-09-22-production-granted-effects-hold.md`).
  Residual: development still authorizes declared-only. Scan
  `csf_97aa94f1a74c506b55bcb1a1` PARTIAL_THIS_TREE.
- [x] `StateSerializer` refuses missing, all-zero, and short HMAC keys
  (`LSS-KEY-001`). Tests `strict-key.test.mjs` **4/4**. Independent scoped
  PASS `01a0cc28-07fc`
  (`docs/independent-audits/2026-09-22-hmac-all-zero-key-hold.md`). Scan
  `csf_44ad57ee61239f80ba431e63` PARTIAL_THIS_TREE.
- [x] `parseJsonValue` counts UTF-8 document bytes without
  `encoder.encode` of the whole string; UTF-16 length under the ceiling
  still refuses oversize UTF-8. Tests `json-document-bytes.test.mjs` **3/3**.
  Independent scoped PASS `01a0cc32-f9a6`
  (`docs/independent-audits/2026-09-22-json-document-bytes-hold.md`). Scan
  `csf_6c6ebe8f17bfb2ad895b1f30` PARTIAL_THIS_TREE.
- [x] Native benchmark compile is argv + `shell: false`
  (`nativeCompileSpawnSpec`). Hostile metacharacters stay one argv element.
  Tests `native-compile-spawn.test.mjs` **3/3**. Independent scoped PASS
  `01a0cc32-f9ba`
  (`docs/independent-audits/2026-09-22-native-compile-spawn-hold.md`). Scan
  `csf_231c9774990ce1458711c40d` PARTIAL_THIS_TREE.
- [x] Package-graph `stripComments` copies string/regex/template contents
  verbatim so `//` or `/*` in a literal cannot hide a real import. Tests
  include same-line `"foo // bar"; import "same-line-dep"`. Independent
  scoped PASS `01a0cc3c-1489`
  (`docs/independent-audits/2026-09-22-comment-hidden-imports-hold.md`).
  Scan `csf_bc2637b129881b6961435a97` PARTIAL_THIS_TREE.
- [x] Secret-checker `normaliseKey` splits camelCase before lowercase.
  `apiKey` / `accessToken` / `clientSecret` / `refreshToken` flag.
  Independent scoped PASS `01a0cc3c-149b`
  (`docs/independent-audits/2026-09-22-camelcase-secret-keys-hold.md`).
  Residual: `XApiKey` does not become `api_key`. Scan
  `csf_19dd3815a61cb9705e944b71` PARTIAL_THIS_TREE.
- [x] Freivalds refuses Inf/NaN products (`isFinite` on matrix entries and
  probe products). Tests include that hostile. Independent scoped PASS
  `01a0cc46-14b9`
  (`docs/independent-audits/2026-09-22-freivalds-nonfinite-hold.md`). Scan
  `csf_758d92313370e633b8bc394d` PARTIAL_THIS_TREE.
- [x] Pinned revocation: missing or unsigned/replaced registry throws.
  `loadTrustedRevocationSnapshot` refuses an unsigned empty replacement.
  Independent scoped PASS `01a0cc46-14c4`
  (`docs/independent-audits/2026-09-22-revocation-pin-missing-hold.md`).
  Residual: no pin still allows missing registry as empty revoke set
  (legacy). Scan `csf_ca7eb6675543b7214745b057` PARTIAL_THIS_TREE.
- [x] Hybrid `#admitOpClasses` admits length 1..6 and STANDARD membership
  before `planFor`; oversized/unknown `opClasses` trap
  `ERR_PLAN_NOT_PREFLIGHTED`. Tests `plan-memoization.test.mjs` **5/5**.
  Independent scoped PASS `01a0cc57-2cfd`
  (`docs/independent-audits/2026-09-22-inference-plan-admit-hold.md`).
  Residual: trap receipt still `planFor(STANDARD_INFERENCE_OPS)`; repeats
  of allowed names within length 6 still plan. Scan
  `csf_ae1e06eae125bbb82c0c332a` PARTIAL_THIS_TREE.
- [x] `loadProject` enforces files 4096 / file 10MiB / total 32MiB / depth
  32; lstat skips symlinks. Tests `project-ingest-bounds.test.mjs` **3/3**.
  Independent scoped PASS `01a0cc57-2d08`
  (`docs/independent-audits/2026-09-22-project-ingest-bounds-hold.md`).
  Residual: TOCTOU between lstat and read; file-count 4097 not exercised.
  Scan `csf_d27f1685f1b406f9a3f55647` PARTIAL_THIS_TREE.
- [x] `package.fungi.json` `name` must match `[A-Za-z0-9][A-Za-z0-9._-]{0,127}`
  and must not contain `..`; write path re-checks. Hostile `../evil` /
  `foo..bar` refuse. Tests `tests/package-descriptor-name.test.mjs` **2/2**.
  Independent scoped PASS `01a0cc5a-d829`
  (`docs/independent-audits/2026-09-22-package-descriptor-name-hold.md`).
  Residual: Windows `CON`/`NUL` still match the regex. Scan
  `csf_1b4570816f7f2097d9cf405b` PARTIAL_THIS_TREE.
- [x] Governed runtime copies `Uint8Array.from(bytes)` before hash, verify,
  and instantiate. Mutating the source buffer after return cannot change
  hashed or executed bytes. Tests `runtime-executor-composition.test.mjs`
  include that hostile. Independent scoped PASS `01a0cc5a-d833`
  (`docs/independent-audits/2026-09-22-runtime-artifact-copy-hold.md`).
  Residual: SharedArrayBuffer views are not this copy. Scan
  `csf_620c9e3a9501ebf19273ddd7` PARTIAL_THIS_TREE.
- [x] `admitStorageSubstrate` refuses a revoked signer even with a valid
  signature; overwrite requires `signerKeyId`+`revocationCheck`; identity
  mismatch denies. Tests `substrate-erasure.test.mjs` **22/22**. Independent
  scoped PASS `01a0cc5c-7cb9`
  (`docs/independent-audits/2026-09-22-substrate-revocation-hold.md`).
  Residual: crypto-only may omit revocation when neither
  key id nor check is supplied. Scan `csf_37a9ad734f2294cf7eddf3e5`
  PARTIAL_THIS_TREE.
- [x] Requirement-launcher output admission uses `readlink` so dangling
  and ancestor junctions are refused (`requirement-output-admission.mjs`).
  Tests `requirement-output-admission.test.mjs` **4/4**. Independent scoped
  PASS `01a0cc66-2bc3`
  (`docs/independent-audits/2026-09-22-requirement-output-links-hold.md`).
  Residual: TOCTOU between refuse and write. Scan
  `csf_87678448ed0e81dd1e9b4a88` PARTIAL_THIS_TREE.
- [x] Myco `globMatch` is a linear `*`/`?` matcher (no `RegExp`). Nested-star
  miss finishes under 50ms; oversize ignore patterns are skipped.
  Tests `walk.test.ts` **9/9**. Independent scoped PASS `01a0cc66-2bda`
  (`docs/independent-audits/2026-09-22-myco-ignore-glob-hold.md`). Residual:
  mid-path `**` is still not gitignore `**`. Scan
  `csf_5272befa84a2050393d0f899` PARTIAL_THIS_TREE.
- [x] `deploy-linux.sh` sourceHash reader takes the manifest path as
  `process.argv[1]` (no basename interpolation into `node -e`). Tests
  `deploy-linux-node-e.test.mjs` **2/2**. Independent scoped PASS
  `01a0cc68-e823`
  (`docs/independent-audits/2026-09-22-deploy-linux-node-e-hold.md`).
  Residual: the bash wrapper is not executed on this Windows host. Scan
  `csf_fbc2bfa6f90625ea0e399ec7` PARTIAL_THIS_TREE.
- [x] `ZeroCopyMapper` copies `ownedSource` before `enforceBlock`/stage;
  SharedArrayBuffer sources refuse. Hostile mutate-during-verify leaves
  staged i32[0] at 10. Tests `zero-copy-mapper.test.mjs` **8/8**.
  Independent scoped PASS `01a0cc68-e832`
  (`docs/independent-audits/2026-09-22-zero-copy-mapper-hold.md`). Residual:
  mapped views stay mutable after map. Scan `csf_78294e1131c5f50b6041a758`
  PARTIAL_THIS_TREE.
- **Current-source addendum, 2026-10-06:** the exact branch has local
  private-snapshot cleanup, backing `dispose()`/remap wipe, generation-based
  handle invalidation, and `CLEANUP_FAILED` refusal. After Astra flagged a
  malformed source SHA transcription, the exact original report was preserved,
  the current source/test hashes were recomputed, and the owning package was
  rebuilt and rerun at **48/48**. The `buffer` getter and mutable views remain;
  copying survives disposal, and `shared:true` has no demonstrated borrower
  quiescence protocol. A bounded `packages-ts` source search found no app-kernel
  runtime use. Exact pins, test scope and limits are in
  [`reports/rd1414-zero-copy-mapper-current-state-20261005.md`](reports/rd1414-zero-copy-mapper-current-state-20261005.md).
  This improves local staging evidence but does not establish protected Fungi
  custody, runtime wiring, or RD-1414 closure; all coupled RDs remain HOLD /
  NON_AUTHORIZING.
- [x] LocalSramBus channel read/write refuse outside the 2048-byte stride
  (`LSM-PBI-003`). Overflowing write cannot mutate the next channel.
  Tests `pbi.test.mjs` **8/8**. Independent scoped PASS `01a0cc70-16dd`
  (`docs/independent-audits/2026-09-22-sram-channel-stride-hold.md`).
  Residual: a real Int32Array with a shadowed `length` getter can still
  disagree between the stride check and `set`. Scan
  `csf_e5f6b2d8cd56326fcafa7f6f` PARTIAL_THIS_TREE.
- [x] `admitPhotonicConfig` always requires `signerKeyId`+`revocationCheck`
  together; omitting the check with a key id still denies. Tests
  `photonic-admission.test.mjs` **13/13**. Independent scoped PASS
  `01a0cc70-16e6`
  (`docs/independent-audits/2026-09-22-photonic-admission-revocation-hold.md`).
  Scan `csf_d76d15646ea7b5493277f60c` PARTIAL_THIS_TREE.
- [x] Registry generation `chmod(0o444)` is on the `wx` staging handle, not
  `fs.chmod(path)`. Tests include that source-shape hostile. Independent
  scoped PASS `01a0cc73-59e3`
  (`docs/independent-audits/2026-09-22-generation-handle-chmod-hold.md`).
  Residual: TOCTOU between close and `link`. Scan
  `csf_275271374b1b30b39c30222f` PARTIAL_THIS_TREE.
- [x] Durability admission snapshots exact manifest shape then copies signed
  fields; extra unsigned keys are `MANIFEST_REFUSED`. Tests
  `registry-durability-production-admission.test.mjs` **8/8**. Independent
  scoped PASS `01a0cc73-59f9`
  (`docs/independent-audits/2026-09-22-durability-unsigned-fields-hold.md`).
  Residual: derived `authenticated`/`authorityReleased` constants; WeakSet
  is the brand. Scan `csf_6863d7f4897abd8b695edff4` PARTIAL_THIS_TREE.
- [x] AtomicWriter `assertContained` keeps snapshot names under the storage
  directory; reads/erasure use `MAX_SNAPSHOT_BYTES`. Q3 FIFO handle path is
  a separate axis. Scans `csf_0492167ebb8e01c09ad5872c` and
  `csf_f3401d9749e83f0b194b56df` PARTIAL_THIS_TREE.
- [x] Compact `.spore` open is bounded (`MAX_SECTIONS` / hashed-bytes
  ceiling). Scan `csf_51a46d204732d2c352ceb6f7` PARTIAL_THIS_TREE.
- [x] 2026-09-23 documentation reconciliation: live programme docs cite
  inventory **0 OPEN / 120 PARTIAL / 4 PATCHED** (124/124 IDs). Every
  PARTIAL_THIS_TREE id is listed in
  [scan-0f6063dd-disposition-2026-09-22.md](reports/scan-0f6063dd-disposition-2026-09-22.md)
  and cited in this resolution continuation. Historical root TODO
  checkboxes (~242+) remain HOLD (item 13). See
  [documentation-reconciliation-2026-09-23.md](reports/documentation-reconciliation-2026-09-23.md).
- [x] 2026-09-23 resolution prompt: four imported highs re-verified on
  current source (rebuild `shell:false`, 404s do not exhaust mandatory
  audit, path-shaped keyId refused, `//[` is 400). Tests 47/47 including
  404-capacity hostile. Independent scoped PASS `01a0cd1e-52dc`
  (`docs/independent-audits/2026-09-23-patched-highs-verify-hold.md`).
  [patched-highs-verification-2026-09-23.md](reports/patched-highs-verification-2026-09-23.md).
- [x] `galerina verify` prints `manifest verified` after signature and
  revocation handling. Tests `verify-success-banner.test.mjs` **1/1**.
  Independent scoped PASS `01a0cd1e-52ec`
  (`docs/independent-audits/2026-09-23-verify-success-banner-hold.md`).
- [x] Benchmark selection uses `benchmarkKindFromMainBody` after stripping
  quoted strings; `admitBoundedInt` clamps Infinity/oversize. Tests
  `benchmark-kind.test.mjs` **3/3**. Independent scoped PASS `01a0cd2a-0ccf`
  (`docs/independent-audits/2026-09-23-benchmark-kind-hold.md`). Residual:
  template literals and `/* */` comments still match. Scan
  `csf_106c55f9ca064178e29347d0` PARTIAL_THIS_TREE.
- [x] Snapshot `#ownSnapshot` copies `payloadJson` before HMAC/parse; a
  swapping getter cannot deserialize `{a:9}`. Tests serializer getter
  hostile. Independent scoped PASS `01a0cd2a-0cd2`
  (`docs/independent-audits/2026-09-23-snapshot-own-and-links-hold.md`).
  Scan `csf_44389b10328fc0b12408a84c` PARTIAL_THIS_TREE.
- [x] AtomicWriter scrub/write/read refuse planted `.snap` links
  (`LSS-LINK-001`) without overwriting the target. Independent scoped PASS
  `01a0cd2a-0cd2`
  (`docs/independent-audits/2026-09-23-snapshot-own-and-links-hold.md`).
  Residual: hard links share an inode. Scan `csf_8b808c52eea585b85adaabc8`
  PARTIAL_THIS_TREE.
- [x] Build `generateManifest(source)` uses the `readUntrustedSource`
  snapshot. Tests `build-source-snapshot.test.mjs` **1/1**. Independent
  scoped PASS `01a0cd36-7028`
  (`docs/independent-audits/2026-09-23-source-snapshot-and-event-dag-hold.md`).
  Scan `csf_d612a71be9f290ce1b6f2c75` PARTIAL_THIS_TREE.
- [x] `buildEventDAG` refuses >8192 events; continuation uses a `linked`
  set; `builder.build()` once. Independent scoped PASS `01a0cd36-7028`
  (`docs/independent-audits/2026-09-23-source-snapshot-and-event-dag-hold.md`).
  Scan `csf_c12eac261f985af483ce61d8` PARTIAL_THIS_TREE.
- [x] Rotation restore captures `payloadJson`/`hmac` once then MAC+parse.
  Independent scoped PASS `01a0cd36-7030`
  (`docs/independent-audits/2026-09-23-rotation-restore-payload-hold.md`).
  Scan `csf_6955d450f0b42e29883196a8` PARTIAL_THIS_TREE.
- [x] `Array.range` rejects non-finite/zero step, empty on wrong
  direction, caps cardinality at 1e6. Tests domain-collections **69/69**.
  Independent scoped PASS `01a0cd46-8323`
  (`docs/independent-audits/2026-09-23-range-replay-import-hold.md`).
  Residual: construction does not charge Interpreter `stepBudget`. Scan
  `csf_03064225783c475027bf7f5b` PARTIAL_THIS_TREE.
- [x] `MemoryReplayStore` entry/key-byte ceilings; prune-then-throw;
  `claim` re-resolves after prune. Tests replay-store **13/13**.
  Independent scoped PASS `01a0cd46-8323`. Residual: webhook claim before
  kernel rate; no aggregate-byte limit; capacity maps to malformed/500.
  Scan `csf_d5bf0279d3fa0e2679371071` PARTIAL_THIS_TREE.
- [x] `resolveFileImports` memoizes completed modules; double-import
  identity + 12-level chain. Tests import-traversal-h38 **11/11**.
  Independent scoped PASS `01a0cd46-8323`. Residual: nested symbols
  duplicate; no module/edge/depth caps. Scan
  `csf_17fa05e63b8f227132fd6669` PARTIAL_THIS_TREE.
- [x] Hybrid `verifyAttestationHybrid` snapshots inert manifest fields and
  signature strings before classical verify, canonical preimage, and PQ
  `await import`. Tests hybrid **10/10**. Independent scoped PASS
  `01a0cd57-b0a5`
  (`docs/independent-audits/2026-09-23-hybrid-runeval-intel-hold.md`).
  Scan `csf_2f01f14cfd15ebcf53d39c71` PARTIAL_THIS_TREE.
- [x] Prototype run-eval visiting set + depth 32 + steps 10000. Tests
  `run-eval-bounds.test.mjs` **3/3**. Independent scoped PASS `01a0cd57-b0a5`.
  Residual: regex runner; refusal is empty string. Scan
  `csf_14ab43fde3a4875a5afe9810` PARTIAL_THIS_TREE.
- [x] Intelligence indexer file/byte/depth/cache ceilings. Tests
  `intel-bounds.test.mjs` **2/2**. Independent scoped PASS `01a0cd57-b0a5`.
  Residual: 4096-file ceiling not live-exercised; oversize cache rebuilds.
  Scan `csf_6cff52f9ec86bf43a69a0e0e` PARTIAL_THIS_TREE.
- [x] `runBoundaryGate` FAILs `vacuous border` when `packageGraph.roots`
  omits default src/host that still holds code. Tests package-graph **36/36**.
  Independent scoped PASS `01a0cd65-becd`
  (`docs/independent-audits/2026-09-23-scan-webhook-auditmac-hold.md`).
  Residual: scanner can still return a narrowed graph. Scan
  `csf_088de8906119ef06a0cc4fdf` PARTIAL_THIS_TREE.
- [x] Webhook replay identity is the authenticated body MAC; rotating
  event-id or Idempotency-Key with the same signed body is 409. Tests
  webhook-admission **5/5**. Independent scoped PASS `01a0cd65-becd`.
  Residual: kernel idempotency still keys the unsigned header. Scan
  `csf_a29c2f0f698df064615df16d` PARTIAL_THIS_TREE.
- [x] Audit-batch MAC is length-prefixed v2; merge and split hostiles
  fail closed. Tests hmac-chain **7/7**. Independent scoped PASS
  `01a0cd65-becd`. Residual: ZERO_KEY authenticates if hmacKey omitted.
  Scan `csf_0f748088754ddb920ceb641f` PARTIAL_THIS_TREE.
- [x] `Env.get` is a value-state secret source (`FUNGI-SECRET-001`); runtime
  maps Env/env to `secret.read`. Tests value-state **100/100**. Independent
  scoped PASS `01a0cd74-5201`
  (`docs/independent-audits/2026-09-23-env-typedcontent-revocation-hold.md`).
  Residual: authorized `Env.get` still returns a plain string. Scan
  `csf_f89b4b3e81e08121ebbdabed` PARTIAL_THIS_TREE.
- [x] Typed-content interpolation is single-pass; 1 MiB / 4096 interpolation
  ceilings. Tests typed-content-validation **8/8**. Independent scoped PASS
  `01a0cd74-5201`. Residual: injection `locationAt` scans from 0 once. Scan
  `csf_123a0c5bba057ae4781efcd9` PARTIAL_THIS_TREE.
- [x] Cached admission rechecks signing-key and photonic coupon revocation
  on each infer. Tests photonic-certified-admission **16/16**. Independent
  scoped PASS `01a0cd74-5201`. Residual: capability grant mask cached once.
  Scan `csf_f2a86f77b0c6d0e831e14640` PARTIAL_THIS_TREE.
- [x] `ownSignedGrant` freezes grant fields and signatures; one preimage;
  adopt `res.capabilityMask`. Tests rd0236-runtime-hardening **14/14**.
  Independent scoped PASS `01a0cd83-ed46`
  (`docs/independent-audits/2026-09-23-capability-grant-snapshot-hold.md`).
  Residual: getters fire once during snapshot; grant mask cached once. Scan
  `csf_6cf7a494a713c40efe8c5d2c` PARTIAL_THIS_TREE.
- [x] `MemoryLogSink` drops oldest at 4096. Tests logger **22/22**.
  Independent scoped PASS `01a0cd8e-6dfd`
  (`docs/independent-audits/2026-09-23-logger-tpl-tmpscrub-hold.md`).
  Residual: no aggregate byte/message ceiling. Scan
  `csf_fd74b2a34bfe325906af1691` PARTIAL_THIS_TREE.
- [x] Recycled TPL allocations initialise to packed-trit REJECT (0b00).
  Tests tpl **11/11**. Independent scoped PASS `01a0cd8e-6dfd`. Residual:
  Compute `free` still 0xFF-fills. Scan `csf_23eb306ca5b3cc0c49f1da9f`
  PARTIAL_THIS_TREE.
- [x] `AtomicWriter.scrub` zero-unlinks `.tmp` then `.snap`. Tests
  atomic-writer + cold-boot. Independent scoped PASS `01a0cd8e-6dfd`.
  Residual: crash between zero and unlink; no glob of all `*.tmp`. Scan
  `csf_ba63b06905a1b2259c3cb1a4` PARTIAL_THIS_TREE.
- [x] Non-finite thermal readings throw `LSP-READ-001`. Tests
  power-governor **12/12**. Independent scoped PASS `01a0cd9a-5dc2`
  (`docs/independent-audits/2026-09-23-thermal-git-poolview-hold.md`).
  Residual: `read()` can still return a raw non-finite sensor value. Scan
  `csf_e145f9dfd60df70053acdab4` PARTIAL_THIS_TREE.
- [x] Git `--base` rejects dash-prefix; `rev-parse --verify` then hex SHA
  to `git diff --no-ext-diff`. Tests git-changes **2/2**. Independent
  scoped PASS `01a0cd9a-5dc2`. Residual: `--end-of-options` not used. Scan
  `csf_e28e823a7e7a74767725c9db` PARTIAL_THIS_TREE.
- [x] Pool `i32`/`u8` require live size and segment match. Tests pool
  **14/14**. Independent scoped PASS `01a0cd9a-5dc2`. Residual: views still
  ptr+length not WeakMap slice identity. Scan
  `csf_ac73ec6448618999eb697045` PARTIAL_THIS_TREE.
- [x] Semantic `reachable` uses an adjacency index and a visit cap. Tests
  semantic-reachable **2/2**. Independent scoped PASS `01a0cda8-137d`
  (`docs/independent-audits/2026-09-23-reachable-reportlinks-pci-hold.md`).
  Residual: `graphFromJSON` unbounded parse; `callers` unindexed. Scan
  `csf_b7c875ed001f66b8abedfc85` PARTIAL_THIS_TREE.
- [x] `writeReportFiles` refuses output links. Tests ai-guide-path **5/5**.
  Independent scoped PASS `01a0cda8-137d`. Residual: writeFileSync after
  refuse is TOCTOU. Scan `csf_a0b09998cf446f5ab4abfa6b` PARTIAL_THIS_TREE.
- [x] PCI TLS and authority.requires use the named-flow source span. Tests
  pci **14/14**. Independent scoped PASS `01a0cda8-137d`. Residual: brace
  matching ignores strings/comments. Scan `csf_c840efd6f4fca9794bafb11d`
  PARTIAL_THIS_TREE.
- [x] `admitScanRoot` refuses escaping/`../` scan roots. Tests
  package-graph **36/36**. Independent scoped PASS `01a0cdb8-56d2`
  (`docs/independent-audits/2026-09-23-scanroots-tasks-fmt-hold.md`).
  Residual: `listSourceFiles` has no aggregate traversal budget. Scan
  `csf_d6acd81d895092a4750e52bf` PARTIAL_THIS_TREE.
- [x] Task loader 1 MiB + 4096-task ceilings; fail-closed `stat`. Tests
  load-tasks **10/10**. Independent scoped PASS `01a0cdb8-56d2`. Residual:
  `stat` follows symlinks. Scan `csf_cd736ac270a43e44766d688f`
  PARTIAL_THIS_TREE.
- [x] `fmt` lstat-refuses source symlinks and does not write on ENOENT.
  Tests fmt-symlink **1/1**. Independent scoped PASS `01a0cdb8-56d2`.
  Residual: TOCTOU between lstat and writeFileSync. Scan
  `csf_231c2c91fe1c3bf4207683a3` PARTIAL_THIS_TREE.
- [x] `admitWorkspaceDepName` restricts file: link names. Tests
  relink-workspace **2/2**. Independent scoped PASS `01a0cdc3-aeae`
  (`docs/independent-audits/2026-09-23-relink-verify-promote-hold.md`).
  Residual: mkdirSync parents for scoped names. Scan
  `csf_ddbb7e9eaad1d95ecfd447ee` PARTIAL_THIS_TREE.
- [x] `verifyBuild` uses `normaliseBuildOutputPath` + lstat. Tests
  ai-guide-path **5/5**. Independent scoped PASS `01a0cdc3-aeae`. Residual:
  readFileSync after lstat TOCTOU. Scan `csf_6d57f5d985e3cf31042c6b60`
  PARTIAL_THIS_TREE.
- [x] `admitPromoteCandidate` + lstat candidate dir. Tests cec-do-promote
  **2/2**. Independent scoped PASS `01a0cdc3-aeae`. Residual: write TOCTOU;
  no list-file digest pin. Scan `csf_2341f6d5046d9f3ae2f276ef`
  PARTIAL_THIS_TREE.
- [x] `auditCorpusEffectNames` fail-closed on absent/empty/unread corpus.
  Tests corpus-effect-names **7/7**. Independent scoped PASS `01a0cdd4-bd9d`
  (`docs/independent-audits/2026-09-23-effect-dupkeys-signedmanifest-hold.md`).
  Residual: self-hosted skip; regex; lstat/read TOCTOU. Scan
  `csf_1c14fc61fe1e266650aea121` PARTIAL_THIS_TREE.
- [x] `assertNoDuplicateJsonKeys` depth 32 / nodes 100000 / 8MiB. Tests
  compiler-build-evidence **8/8**. Independent scoped PASS `01a0cdd4-bd9d`.
  Residual: hand JSON walker; runners.ts reads evidence before the cap. Scan
  `csf_5afc126460cedbd17c970337` PARTIAL_THIS_TREE.
- [x] `findSignedPackageRoots` requires committed HEAD ceremony signature.
  Tests fungi-scan **25/25**. Independent scoped PASS `01a0cdd4-bd9d`.
  Residual: no Ed25519 verify; git show is the identity. Scan
  `csf_322ab6f1302a5fe0ecac5b2c` PARTIAL_THIS_TREE.
- [x] Missing flow metadata is public/untrusted, not internal. Tests
  boundary-graph **13/13**. Independent scoped PASS `01a0cde3-a072`
  (`docs/independent-audits/2026-09-23-boundary-gateinject-wasmref-hold.md`).
  Residual: sibling boundary-graph copies. Scan
  `csf_4ed0a2dce4f0a888cce874b7` PARTIAL_THIS_TREE.
- [x] Gate-injection requires `revocationCheck` in each admit-call args.
  Tests check-gate-injection **2/2** + `--self-test`. Independent scoped
  PASS `01a0cde3-a072`. Residual: paren matcher ignores strings. Scan
  `csf_f569fd828cde29e4e9f64660` PARTIAL_THIS_TREE.
- [x] `wasmRefEscapes` refuses absolute/drive/UNC/`..`. Tests
  verify-artifacts **3/3**. Independent scoped PASS `01a0cde3-a072`.
  Residual: JSON visit unbounded. Scan `csf_2cb1c6d5f0b7c955766a9b48`
  PARTIAL_THIS_TREE.
- [x] `fs.readText`/`readBytes` open `O_RDONLY|O_NOFOLLOW` fd + fstat.
  Tests fs-root-symlink-refuse **4/4**. Independent scoped PASS
  `01a0cded-ac4f`
  (`docs/independent-audits/2026-09-23-fsread-docwat-fusename-hold.md`).
  Residual: `O_NOFOLLOW` undefined on this Windows Node. Scan
  `csf_487865ffec641dbfe1b0b711` PARTIAL_THIS_TREE.
- [x] `admitDocWatSource` + `isDirectRun`. Tests emit-doc-wat **2/2**.
  Independent scoped PASS `01a0cded-ac4f`. Residual: read-after-admit
  TOCTOU. Scan `csf_0a95c15113bc3d0743b38458` PARTIAL_THIS_TREE.
- [x] `admitFusePackageName` before dist join. Tests fuse-loader **22/22**.
  Independent scoped PASS `01a0cded-ac4f`. Residual: basename(dir)
  fallback. Scan `csf_33d88401265b94e1efe460dc` PARTIAL_THIS_TREE.
- [x] `collectFungiFiles` stays under the requested root. Tests
  collect-fungi-files **2/2**. Independent scoped PASS `01a0cdfa-c64a`
  (`docs/independent-audits/2026-09-23-fungicollect-wasmsweep-retirepath-hold.md`).
  Residual: write TOCTOU. Scan `csf_37603f68f4f4bc0ad123cb61`
  PARTIAL_THIS_TREE.
- [x] `refuseVacuousWasmSweep` for absent/all-skip. Tests
  audit-wasm-validate **3/3**. Independent scoped PASS `01a0cdfa-c64a`.
  Residual: mixed SKIP+VALID still exits 0. Scan
  `csf_bcefbf918290f4ae5f95fb54` PARTIAL_THIS_TREE.
- [x] `admitRetirementPath` + contained read. Tests conversion-queue
  **9/9**. Independent scoped PASS `01a0cdfa-c64a`. Residual: no fd
  identity. Scan `csf_ad2941465d7416a0948f89da` PARTIAL_THIS_TREE.
- [x] `readEgressBatches` verifies audit-batch.v2 HMAC. Tests PCI ledger
  **13/13**. Independent scoped PASS `01a0ce08-1919`
  (`docs/independent-audits/2026-09-23-pcihmac-mdescape-clockovf-hold.md`).
  Residual: ZERO_KEY default. Scan `csf_9858ec158575ac1bc8012785`
  PARTIAL_THIS_TREE.
- [x] Benchmark `markdown()` escapes result-controlled markup. Tests
  report-model **8/8**. Independent scoped PASS `01a0ce08-1919`. Scan
  `csf_014ea5de2911424f2c64d2d6` PARTIAL_THIS_TREE.
- [x] Logical clock `tick`/`advance` throw LST-OVF-001 at MAX_SAFE_INTEGER.
  Tests logical-clock **9/9**. Independent scoped PASS `01a0ce08-1919`.
  Scan `csf_dcb4cf46b657cc73883f5615` PARTIAL_THIS_TREE.
- [x] Owner-release snapshots authorization before window/signature. Tests
  registry-durability-production-admission **9/9**. Independent scoped PASS
  `01a0ce15-8fbe`
  (`docs/independent-audits/2026-09-23-release-snap-slidestage-graphlstat-hold.md`).
  Residual: GOPD trap at snapshot time. Scan
  `csf_844ae53189ccca7718b6024b` PARTIAL_THIS_TREE.
- [x] SLIDE builder stages verified tool bytes then spawns the copy. Tests
  receipt-bound-slide-build **6/6**. Independent scoped PASS `01a0ce15-8fbe`.
  Residual: path-spawn, not fd-exec. Scan `csf_7e68290c158f93818c9dac5e`
  PARTIAL_THIS_TREE.
- [x] Graph collect `lstat` skips symlink roots. Tests graph-command **2/2**.
  Independent scoped PASS `01a0ce15-8fbe`. Scan
  `csf_1ebc84936ed0b9a02d25d724` PARTIAL_THIS_TREE.
- [x] Private-doc-leak JSON/text exit 0/1; payload keeps exact count. Tests
  audit-private-doc-leak **2/2** (0/1/255/256/257/512, win32 Node v24.18.0).
  Independent scoped PASS `01a0ce80-aa32`
  (`docs/independent-audits/2026-09-23-privatedoc-provcollect-mdintent-hold.md`).
  Residual: Unix wrap NOT VERIFIABLE. Scan `csf_f1da2541c73e90978ac2095c`
  PARTIAL_THIS_TREE.
- [x] `collectFungiCorpus` + CLI audit/report exit 2 on incomplete. Tests
  provenance-collect **2/2**. Independent scoped PASS `01a0ce80-aa32`.
  Residual: lstat TOCTOU. Scan `csf_f8430446c39ce8e2ed571bab`
  PARTIAL_THIS_TREE.
- [x] Context receipt intent already `md()`-escaped; hostile markup test.
  Tests context-markdown-escape **1/1**. Independent scoped PASS
  `01a0ce80-aa32`. Residual: `renderFileReceiptsMarkdown` sourceFile.
  Scan `csf_9897c60d1d1b4dc57fa81419` PARTIAL_THIS_TREE.
- [x] Corpus scanner `MAX_CORPUS_FILE_BYTES` 1 MiB via lstat before read
  and before lex; inline hosts same bound. Tests fungi-scan **28/28**.
  Independent scoped PASS `01a0ce92-298e`
  (`docs/independent-audits/2026-09-23-corpusbounds-clockfinite-addonpin-hold.md`).
  Residual: lstat→read TOCTOU. Scan `csf_a77cdc8c16ffb066c41b81fd`
  PARTIAL_THIS_TREE.
- [x] SynchronizationGate refuses non-finite envelope/clock/drift
  (`LST-SYNC-002`). Tests synchronization-gate **7/7**. Independent
  scoped PASS `01a0ce92-298e`. Residual: `syncToPhysical` captures
  `bootTick` from `now()` without a finite check there. Scan
  `csf_ec4df379040fdca288ff057c` PARTIAL_THIS_TREE.
- [x] Native addon pin hashes captured bytes then `require()`s an exclusive
  staged copy. Tests addon-loader **8/8**. Independent scoped PASS
  `01a0ce92-298e`. Residual: path-load not fd-exec; successful load may
  leave temp. Scan `csf_b020bf3ce948fc9267d8e23d` PARTIAL_THIS_TREE.
- [x] Pure-flow LRU keys on `canonicalHash(flowNode)` (batch 22) and
  exact typed arguments (RD-1308). Tests pure-flow-source-cache **2/2**
  and pure-flow-cache-identity **7/7**. Independent scoped PASSes
  `01a0cea3-04b1` and `01a0ceda-70d7`
  (`docs/independent-audits/2026-09-23-pureflow-exact-args-hold.md`).
  Residual: `canonicalHash(flowNode)` omits imports; SHA-256 indexes the
  LRU; process-wide `SESSION_CACHE` 1000. Scan
  `csf_456107f3e63d6f916462d1bf` PARTIAL_THIS_TREE. Not PATCHED.
- [x] WAT lowering unread/parse-skipped/empty corpus fail coverage.
  Tests audit-wat-lowering **4/4**. Independent scoped PASS `01a0cea3-04b1`.
  Residual: lstat→read TOCTOU. Scan `csf_ca20b261bd6e7c977a558785`
  PARTIAL_THIS_TREE.
- [x] rebrand-tmf-to-spore admits paths and `git mv --`. Tests
  rebrand-tmf-to-spore **3/3**. Independent scoped PASS `01a0cea3-04b1`.
  Residual: write-after-lstat TOCTOU. Scan `csf_96f8b6458988c6ce1208df0b`
  PARTIAL_THIS_TREE.
- [x] Webhook replay claim requires configured channel ALLOW. Tests
  webhook-admission **6/6**. Independent scoped PASS `01a0ceb0-608e`.
  Residual: no-resolver kernel 401 still claims. Scan
  `csf_30936b039d064da89a8a7b01` PARTIAL_THIS_TREE.
- [x] Registry `readBoundedRegularFile` uses `handle.read` cap. Tests
  registry-bounded-read **2/2**. Independent scoped PASS `01a0ceb0-608e`.
  Scan `csf_d61c1410698c885114d3b250` PARTIAL_THIS_TREE.
- [x] fix-logicn-brand admits stdin paths. Tests **2/2**. Independent
  scoped PASS `01a0ceb0-608e`. Scan `csf_6ea131d447cf245230cf6c2f`
  PARTIAL_THIS_TREE.
- [x] Tritsocket pack/batch dimension admit. Tests prefilter **13/13**.
  Independent scoped PASS `01a0ceb6-d420`. Scan
  `csf_38215fae09550ce4426e5ce1` PARTIAL_THIS_TREE.
- [x] Provenance ignores comment/late gates. Tests provenance-gate-order
  **3/3**. Independent scoped PASS `01a0ceb6-d420`. Residual: regex not
  CFG. Scan `csf_5e50fd79deea0f1d7bfc1c84` PARTIAL_THIS_TREE.
- [x] Conformance presence strips comments. Tests **1/1**. Independent
  scoped PASS `01a0ceb6-d420`. Scan `csf_635ee1a63cbbdf28942f7abc`
  PARTIAL_THIS_TREE.
- [x] migrate-fungi refuses symlink rewrite. Tests **2/2**. Independent
  scoped PASS `01a0ceb6-d420`. Scan `csf_ea1e5710b3b1a7fc3df7e589`
  PARTIAL_THIS_TREE.
- [x] Signed-root manifest name containment. Tests **1/1**. Independent
  scoped PASS `01a0ceb6-d420`. Scan `csf_0e7d6b428bc9ca9bc291ea3d`
  PARTIAL_THIS_TREE.
- [x] Item-7 live-scan OPEN lows exhausted (0 OPEN / 120 PARTIAL / 4
  PATCHED). Next programme prompt:
  [PROMPT-grok-e01-rd1296-2026-09-23.md](reports/PROMPT-grok-e01-rd1296-2026-09-23.md).
  E01 was not started under the item-7 prompt.
- [x] Prepare a new Grok prompt after resolution, not as a substitute for it.
  No blanket TODO closure, signing, or `.fungi` authority is granted here.

### Pre-.fungi work programme — 2026-09-22

- [x] Reconciled the next-work catalogue into the linked
  [work register](PRE-FUNGI-WORK-REGISTER-2026-09-22.md); this is documentation,
  not new implementation or an all-repository completion audit.
- [x] W01: remaining unchecked rows are classified in
  [PRE-FUNGI-WORK-REGISTER-2026-09-22.md](PRE-FUNGI-WORK-REGISTER-2026-09-22.md).
  C22 declaration TODOs are closed; Option.zip `ZipPair` is implemented
  (matrix **6/6**). FUNGI-TYPE-002/005–007, JSON-fractions, OAuth/OpenAPI CLI,
  durable replay **backend**, WASM/native mapping, photonic post-v1, C20
  matcher, SLIDE/VOK/Lyth admission and PROJECT READY remain open under
  their existing classes.
- [x] W02: C22 declaration slice — 16 previously refusing packages now
  PASS live boundary `--check`. Tower product entries declared; load-graph
  is an allowOrphan. Devtools escaping loadedAssets removed (fungi products
  stay in `packages/fungi`). Hostile undeclared-specifier control **29/29**.
- [x] W03: RD-1295 package surface — `/governance-v1`, composition consumers
  (photonic/registry/api-data/air-gap), isolation **36/36** + products **47/47**.
  Core-network runtime is `/governance` only. Package-dep extraction remains a proposal.
- [x] Option.zip `ZipPair<T,U>` is a built-in named pair (`first`/`second`);
  matrix **6/6**. Remaining W04–W11 are APPROVED_DEFERRED_SCOPE / CONTRACT_DECISION:
  unknown-form inference, JSON fractions, OAuth/OpenAPI CLI/webhooks, C16 durable
  replay backend, WASM/native mapping, photonic post-v1.
- [x] W12: SLIDE/Lyth independent inventory found no ordinary TS/docs/tooling
  row without a Galerina subject / VOK / `.fungi`.
- [x] W14 package-graph refresh after C22: `--check` 100/201 current.
  Semantic-assurance dirty provenance and PROJECT READY remain HOLD.
- [!] No .fungi authoring/modification/deletion, queue/overlay wave, corpus,
  signing or downstream admission follows from this documentation refresh.
  Physical/platform evidence remains outside the current core-work priority.
- [x] Approved-decision slice D1/D2/D8 plus Q3 spore work ceilings, FIFO
  identity helper, WAT secret trap/early-return wipe, Option.zip exact tests,
  Tower RD-1295 83/83. Independent audit still pending
  ([report](reports/approved-decisions-implementation-2026-09-22.md)).
- [x] Three-boundary hostile tests then repairs (2026-09-22):
  Q1 capture-then-wipe + mixed-body tail zero + host cleanup after copy
  **13/13**; Q2 empty durable admit-list **13/13**; Q3 WSL nonblock+handle
  FIFO **15/15**. Deferred (not this register): Windows-native FIFO,
  RD-1286 backend, JSON-Decimal, OAuth, 124-scan, constitution adoption.
  Packet [security-three-boundaries-2026-09-22.md](reports/security-three-boundaries-2026-09-22.md).
- [x] Easy-wins then nested-ownership batch (2026-09-22): data-json UTF-8
  budget **40/40** (encoder preserved); secrets `promptNoEcho` restore **3/3**;
  scan disposition **PARTIAL**; nested secret call **14** via owned-arena wipe;
  host cleanup is guest `__fungi_wipe_owned` (heap global not exported).
  Report [easy-wins-then-hard-2026-09-22.md](reports/easy-wins-then-hard-2026-09-22.md).
  Flatten null-checks `$__fungi_heap_ret` and nested children against
  HEAP_BASE before load. Independent review pending. Not production
  admission.
- [!] Governed Computing Constitution is a KB DISCUSSION_DRAFT / NOT_ADOPTED at
  `reference/galerina/galerina-governed-computing-constitution.md`. Galerina
  `docs/ARCHITECTURE.md` links it. Independent audit of the dirty candidate remains pending.

### Source-verified reconciliation — 2026-09-22

- [x] Ran the registered graph refresh: six upstream steps passed, package
  graphs and semantic assurance refused; generated roadmap was withheld.
- [x] C22 declarations repaired; `node scripts/package-graph-generator.mjs --check`
  is **100 packages / 201 outputs current**. Hostile undeclared-specifier and
  `../` loadedAssets controls remain. See [C22](BLOCKER-CHAPTERS-NON-EVIDENCE-2026-09-21.md#blocker-c22).
- [!] Semantic provenance remains dirty; old roadmap SVG is not refreshed.
  Full [graph results](reports/graph-todo-ledger-refresh-2026-09-22.md).
- [x] Owner-requested ledger summary bound raised from 240 to 2048 characters;
  whole-file and other field bounds retained, 8 boundary controls pass.
- [x] Independently reran Tower isolation/product entries (71 tests), C17
  compiler export (4) and nested docs (10): 85 passed, no failures or skips.
  Source pins and scope: [review](reports/rd1295-c17-review-2026-09-22.md).
- [x] Later concurrent fixes independently rechecked: 93 focused tests pass,
  all four original defect cases and ordinary controls pass; source/emitted
  implementations match the new pins in that review.
- [x] RD-1295 resolver parity (`load-graph.ts` `pickEsmExport`,
  `findInstalledPackage`): ESM export matching walks own keys in insertion
  order against `{node-addons,node,import,default}`; PACKAGE_SELF is checked
  before nested `node_modules`. Node `import.meta.resolve` is the fixture
  oracle. Closed-set checks that omit the runtime target fail. Require-only
  exports refuse `unsupported-esm-export`. Isolation+products **75/75**.
  See [C21](BLOCKER-CHAPTERS-NON-EVIDENCE-2026-09-21.md#blocker-c21).
- [x] C17 own-key preservation (`contract-schema-export.ts`): field and
  record names are stored with `defineOwn`. `__proto__` remains an own
  enumerable key through `JSON.stringify`. Docs OpenAPI refuses those names
  as reserved components (closed, not silent drop). Compiler export **6/6**;
  nested docs **12/12**. Nested records/arrays remain supported.
  See [C17](BLOCKER-CHAPTERS-NON-EVIDENCE-2026-09-21.md#blocker-c17).
- [!] Compiler 7291/7291, galerina-test 236/236 and six-package 185/185
  totals below are implementation-session reports, not new whole-suite
  verification by this maintenance pass. The old 123-failure/Windows-skip
  report is historical and superseded, not a current red result.
- [!] Residual classes (not all receipt blockers):
  C16 durable replay — **explicitly deferred feature**: process-local
  `MemoryReplayStore` and empty `isAdmittedDurableReplayStore` admit-list
  are implemented; a durable multi-process store needs an owner-admitted
  adapter (`RD-1286`).
  C20 captures/word-boundaries/`findAll` — **explicitly deferred feature**
  in the `RD-1292` refused profile.
  JSON fractions as Decimal — **missing owner decision**: `RD-1289` freeze
  refuses IEEE numbers and does not map fractions to Decimal.
  Option.zip — **implemented named pair** `ZipPair<T,U>` (`first`/`second`);
  matrix **6/6**. Not general tuple, schema-export, or WAT-lowering clearance.
  Isolated Tower subpaths are not frozen profile/composition admission
  (air-gap, registry, api-data, full-lab, photonic=governance+photonic).
  Independent audit, signing, producer/GIR remain outside.

### Global `.fungi` stop — remaining conversion TODOs — 2026-09-21

- [!] Owner instruction this session: do not author new `.fungi` files.
  The remaining unchecked conversion, producer/GIR, queue, corpus,
  signing, overlay-wave, and SLIDE/VOK rows stay HOLD until that stop is
  lifted. This session does not close them by documentation.

### Six-package TypeScript blocker reconciliation — 2026-09-21

- [x] Reconciled the package TODOs for target-native, target-wasm,
  core-photonic, docs, core-config, and framework-api-server against local
  source. Existing definitions now have source/test locators; old API-server
  manifest-scaffold prose is distinguished from the current kernel adapter.
- [x] Docs C17 consumer bridge: `packages-ts/galerina-docs/src/openapi.ts`
  `sourceBackedSchemas` translates compiler `#/types/` references and includes
  reachable nested record/array definitions. It refuses missing definitions,
  component collisions, hostile schema objects and excessive traversal.
  `packages-ts/galerina-docs/tests/nested-contracts.test.mjs` is **10/10**; full docs
  typecheck/build and tests are **41/41**. Existing compiler C17 tests remain
  **4/4**; the compiler source was preserved.
- [x] API replay scope identity: `MemoryReplayStore.claim` in
  `packages-ts/galerina-framework-api-server/src/replay-store.ts` keeps scope
  and key separate, so embedded separators cannot collide. Expired claims
  are pruned per scope. The hostile separator/TTL regression is in
  `packages-ts/galerina-framework-api-server/tests/replay-store.test.mjs`.
  This remains process-local; C16 durable storage is still HOLD.
- [x] Config loader repair: `loadEnvironmentConfig` and its own-data/redaction
  helpers in `packages-ts/galerina-core-config/src/index.ts` refuse inherited,
  accessor and proxy-backed environment values. Redaction preserves diagnostic
  count, code, name and severity instead of filtering errors out.
  `packages-ts/galerina-core-config/tests/environment-config-v2.test.mjs`
  passes **11/11** with malformed/proxy and overlapping-redaction controls.
- [x] Fresh package `npm.cmd test` results (each includes typecheck and build):
  target-native **22/22**, target-wasm **14/14**, core-photonic **8/8**, docs
  **41/41**, core-config **65/65**, framework-api-server **35/35**. Total
  **185/185**, failures **0**, skipped **0**. The source encoding gate still
  reports pre-existing mojibake in core-config; it was left unchanged.
- [!] HOLD native platform triples: missing owner-approved architecture/OS/ABI
  mapping and rejection cases; non-empty metadata is not that receipt. Physical
  artifact opening and current VOK verification still need their owner receipts.
- [!] HOLD WASM compiler/compute handoff and fallback reports: missing versioned
  producer/consumer binding, runtime-vocabulary reconciliation, and fallback
  reason/identity schema. Signature verification remains with its runtime owner.
- [!] HOLD photonic transport enum, diagnostic ownership, simulation semantics,
  and v0.2 runtime/governance: missing reconciled core-vector/core-compute/
  target-photonic owner decisions and, for execution, hardware/runtime receipts.
- [!] HOLD API manifest-driven scaffold and C16 durable storage: missing the
  manifest/route authority contract and independently admitted durable atomic
  replay store. Process-local HMAC/replay tests do not supply either receipt.
- [!] Option.zip, JSON fractions as Decimal, C20 captures/word-boundaries,
  example-app signing, and core-network's Tower dependency remain unchanged.
  Independent audit remains pending. No `.fungi`, conversion-queue regeneration,
  signing, commit, merge, push, or reset is part of this reconciliation.

### C17 nested records and arrays — 2026-09-21

- [x] `exportContractSchemasFromSource` now maps same-source nested records
  as `$ref: "#/types/<Name>"` and `Array<T>` of admitted primitives or
  nested records. Option, Result, Decimal, unknown names, and
  `Array<Decimal>` still refuse `FUNGI-CONTRACT-SCHEMA-003`. Focused
  export tests **6/6**.
- [x] Own-key preservation: `__proto__` field and record names remain
  own enumerable keys through JSON serialization. Docs consumer refuses
  them as reserved OpenAPI components. Compiler export **6/6**; nested
  docs **12/12**.
- [!] Option/Result remain outside this freeze. No `.fungi` or SLIDE/VOK.

### galerina-test Windows termination classification — 2026-09-21

- [x] Replaced the `node:test` `{ skip: win32 }` on POSIX SIGTERM with a
  platform split that still runs on Windows. Windows asserts
  `process.kill(SIGTERM)` is not timeout/spawn-error/output-limit.
  Package suite **236/236**, skipped **0**. The fail-closed
  `tests != pass` gate is no longer tripped by an intentional skip.
- [!] Independent audit pending. No `.fungi` or SLIDE/VOK.

### Tower Citizen modular product-line — 2026-09-21

- [x] `RD-1295` product entries: `@galerina/tower-citizen/{governance,kernel,inference,tpl,photonic,custody,dataplane}`.
  `src/governance.ts` remains kernel-free `cli-check`, not
  `tower.governance.v1`. `GOVERNANCE_ALLOWED_STEMS` is the §6.2 kernel∪cli-check
  closed set. Walker `src/load-graph.ts` allows those seven subpaths and
  refuses the root barrel and unknown subpaths. Isolation **32/32**;
  product-line **39/39**; combined focused **71/71**. Named
  `createCertifiedTower` / `createDevTower` factories live in
  `src/product-constructors.ts`. Kernel linter refuses TPL/photonic/custody/dataplane.
- [!] `core-network` still *installs* the Tower package; runtime graphs remain
  cli-check. Independent audit pending. C12 receipt still covers only
  `dist/index.js` and `dist/governance-mode.js`. No `.fungi` or SLIDE/VOK.

### C18 overlay threshold and path parity — 2026-09-21

- [x] `RD-1294`: Myco search budget twin is `120000` matching
  `SEARCH_TIME_BUDGET_MS = 120_000`. Runner-constants twin uses
  `packages-ts/...` and `fungi.compiler.build-evidence.v1`. Legacy path
  aliases removed. Overlay primitives **2/2**; runner-constants **2/2**.
- [!] Not a conversion-queue or SLIDE overlay-wave regeneration. No
  `.fungi` corpus or SLIDE/VOK admission.

### C12 live build-evidence after index accounting — 2026-09-21

- [x] `RD-1293` producer at `705c80369`; consumer integration at
  `61c6d6628`. `runFidelity` uses `verifyBuildEvidence` for
  `fungi.compiler.build-evidence.v1`. Producer/verifier **7/7**;
  runners/foundation **47/47**; compiler package **7289/7289**. Receipt
  covers **867** inputs and consumed outputs `dist/index.js` plus
  `dist/governance-mode.js` only.
- [!] Independent audit pending. No `.fungi` or SLIDE/VOK.

### C20 compile-time PatternCapability — 2026-09-21

- [x] `RD-1292`: `fungi.pattern.capability.v1` admits compile-time
  patterns with a SHA-256 digest and a closed refused profile
  (word-boundary, captures, WAT trap). Interpreter MATCH/NO_MATCH stays
  Bool; compile veto stays `err`. WAT emits a named unreachable, not
  `$matchesPattern`. Focused tests **5/5**.
- [!] `findAll`, captures, word boundaries, GIR executable op, and
  SLIDE/VOK remain outside. Existing `RD-0795` is not closed. No `.fungi`
  admission.

## Live closure recheck — 2026-09-21

- [x] Re-ran the focused implementation routes at the dirty worktree head.
  Compiler C01/C02/C03/C17/C19 is **53/53**; config **59/59**; JSON
  **33/33**; API **34/34**; docs **31/31**; observability **62/62**; WASM
  **14/14**; native **22/22**; photonic **16/16**.
- [x] Repaired three non-`.fungi` evidence defects: auth now expects the
  explicit `NONE` diagnostic (**61/61**), and the context (**38/38**) and
  project-graph (**92/92**) package manifests now declare their existing
  governed Fungi assets.
- [!] C12 has a fresh index-plus-working-tree producer receipt for 867 inputs
  and focused tests **7/7**, but it is not commit-head freshness. The full
  compiler package had 123 failures in that earlier run; this historical
  result is superseded by the later implementation-session report below.
- [x] C18 source/twin parity is now **4/4**: the live Myco source says
  `120_000`, the overlay returns `120000`, and runner constants use current
  `packages-ts` paths plus `fungi.compiler.build-evidence.v1`.
- [!] C18 is still not a conversion queue or overlay-wave regeneration.
- [!] The example-app signed E2E fixture remains held because key
  `942d6b2726b0a991` has no available public bundle in the fixture path;
  do not use `allowUnsigned`.
- [x] The unsigned registry candidate digest was refreshed after the bounded
  auth-test change; the registry package is now **35/35**. This is candidate
  evidence only and does not authorize signing or live admission.
- [!] The 123-fail compiler package claim is stale: a fresh compiler
  `node --test` of `tests/*.test.mjs` plus the package subdir globs is
  **7291/7291** (6530 + 761). galerina-test is **236/236** with skipped
  **0**. The signed example-app fixture remains held (3 unsigned-fuse
  failures; key `942d6b2726b0a991` has no public bundle). No corpus or
  full `.fungi` assurance run is admissible.
- [!] RD-1267 is absent and its exact query is `STALE`; residuals are recorded
  in private `RD-1291`. This is a non-authorizing status record.

### C19-C injected CryptoProvider — 2026-09-21

- [x] `RD-1290`: `fungi.security.crypto-provider.v1`. Password/BCrypt/Argon2
  use an injected provider. Absent/throwing/malformed refuse closed.
  core-security **19/19**; compiler **4/4**.
- [!] Node adapter lazy-loads bcryptjs/argon2 only when invoked. Live
  verifyPassword HTTP serve is still blocked by `FUNGI-PIPELINE-001`.
  No `.fungi` or SLIDE/VOK admission.

### C19-B governed JsonValue codec — 2026-09-21

- [x] `RD-1289`: `fungi.json.value.v1` closed `Json.parse`/`encode`. Never
  `any`. Duplicate keys, IEEE numbers, `-0` refuse. Compiler
  `json.decode` consumes the codec. data-json **33/33**; compiler **8/8**.
- [!] JSON fractions are not Decimal. Compiler JSON null still maps to
  `FUNGI_NONE`. C19-C stays open. No `.fungi` or SLIDE/VOK admission.

### C19-A Stage-B type-code identity — 2026-09-21

- [x] `RD-1288`: `fungi.compiler.stage-b-parity.v1` length-prefixes sorted
  `{stage,code}` atoms. Unique host vs `type-checker.fungi` codes for
  `FUNGI-TYPE-001`/`004`/`008`. Focused tests **11/11**.
- [!] Effect/governance identity and WASM byte-parity remain outside.
  C19-B JSON codec and C19-C crypto-provider stay open. No `.fungi` or
  SLIDE/VOK admission.

### C17 compiler contract schema export — 2026-09-21

- [x] `RD-1287`: `exportContractSchemasFromSource` emits
  `galerina.contract-types.v1` from `record` declarations. Docs integration
  stamps source identity onto OpenAPI components. Compiler export **2/2**;
  docs **31/31**. Decimal is refused.
- [x] Nested records and arrays are covered by the later C17 compiler work
  and docs consumer reconciliation above. Option/Result and Decimal remain
  outside the admitted schema mapping. No `.fungi` or SLIDE/VOK admission.

### C16 API replay/HMAC — 2026-09-21

- [x] `RD-1286`: webhook HMAC over raw bytes, then atomic
  `claim("replay", eventId, ttl)`, then kernel decode/handler. Invalid HMAC
  does not claim or dispatch. API-server tests **34/34**.
- [!] Process-local only. Durable/multi-process storage remains excluded. No
  `.fungi` or SLIDE/VOK admission.

### C15 EnvironmentConfig v2 — 2026-09-21

- [x] `RD-1285`: `EnvironmentConfigV2` / `galerina.config.environment.v2`.
  Loader `FUNGI-CONFIG-028/029`; mode keeps `001/002`. Sources
  `env|vault|kms|runtime`; hyphenated categories. Package tests **59/59**.
- [!] Handoff snapshot stays unversioned. No directory split, `.fungi`, or
  SLIDE/VOK admission.

### C14 typed-content validation — 2026-09-21

- [x] `RD-1284`: `validateTypedContentBlock` takes a binding/type environment.
  `FUNGI-BLOCK-004` refuses protected/Secret interpolations by type. A
  `String` binding named `secret` is admitted. `checkTypes` wires
  `typedContentBlockExpr`. Focused tests **44/44**.
- [!] HTML/DOM/CSS structure and JS syntax remain Stage 2. No `.fungi`,
  queue, or SLIDE/VOK admission.

### C12 build-evidence framing — 2026-09-21

- [x] `RD-1283`: `fungi.compiler.build-evidence.v1` length-prefixes input and
  output digests, binds tsconfig include `src/**/*.ts`, node/typescript pins,
  and consumed `dist/index.js` plus `dist/governance-mode.js`. Legacy v1 is
  refused. Producer tests **7/7**; focused harness route **43/43**.
- [!] Untracked compiler files still refuse. The runner-constants `.fungi`
  twin still returns the legacy schema string (C18 alias). No `.fungi`
  regeneration, queue, or SLIDE/VOK admission.

### C10 photonic diagnostic schema — 2026-09-21

- [x] `RD-1282`: both `@galerina/core-photonic` and
  `@galerina/target-photonic` emit/decode `fungi.photonic.diagnostic.v1`
  `{schema,code,severity,message,path?,suggestedFix?}`. `message` is redacted;
  legacy `safeMessage` is refused. Core **8/8**, target **16/16**.
- [!] Registry `FUNGI-PHOTONIC-001..006` and hardware remain outside this
  freeze. No `.fungi` or SLIDE/VOK admission.

### C09 native path/digest/VOK — 2026-09-21

- [x] `RD-1281`: `@galerina/target-native` `fungi.native.artifact.v1` binds a
  relative locator, SHA-256 of exact `bytesHex`, VOK
  `{receiptId,subjectDigest,state:current}`, and ABI/profile. Path is not
  identity. Legacy `{path,target,format}` is refused. Focused tests **22/22**.
- [!] Physical open, inode race, and VOK receipt verification remain outside
  this package. No `.fungi` or SLIDE/VOK admission.

### C08 AI accelerator report binding — 2026-09-21

- [x] `RD-1280`: report decoder, closed severity, capability-bound `safe:true`.
  Package tests **10/10**. Forged safe GPU selections are refused.
- [!] Not execution authority. No `.fungi` or SLIDE/VOK admission.

### C04 WASM artefact admission — 2026-09-21

- [x] `RD-1279`: `@galerina/target-wasm` `fungi.wasm.artefact.v1` binds
  bytes, digest, attestation, section identity, limits and effects. Reports
  split admitted/refused. Focused tests **14/14**.
- [!] Ed25519 verification and physical TOCTOU remain the runtime TCB.
  Diagnostic-code registry migration and `galerina-core-compute` schema merge
  stay open. No `.fungi` or SLIDE/VOK admission.

### C02 remainder and C03 method-chain checker — 2026-09-21

- [x] C02 follow-on `RD-1277`: Decimal `divide`/`remainder` host ABI, capture-free
  binary `reduce`, instantiate parity for `0.1+0.2="0.3"`. Bare `/` still traps.
- [x] C03 `RD-1278`: `checkMethodChain` is a real detector for
  `FUNGI-PIPELINE-001..005`, wired from the type-checker. Stub empty-result
  test replaced with a red unknown-method control.
- [!] C04–C04 schema, C08–C09, C10 shape, C12, C14–C20 remain. No `.fungi` or
  SLIDE/VOK admission.

### C01 inference matrix and C02 Decimal/HOF WAT ABI — 2026-09-21

- [x] C01 expression-inference contract frozen and implemented (`RD-1275`,
  `RD-1274`). Undeclared fields defer; heterogeneous lists/`Array.of` refuse;
  `Map.entries()` is `MapEntry<K,V>`; algebraic `map`/`mapErr` reconstruct
  payloads. Focused type-checker routes **115/115** and **92/92**.
- [x] C02 Decimal WAT ABI frozen as i32 host handles, never f64 (`RD-1276`).
  As of that receipt, capture-free named `map`/`filter` emitted helpers and
  `reduce` plus Decimal division remained refused. After HOF jobs + RD-1277,
  capture-free named `reduce` also lowers to `$fungi_array_*`; Decimal
  division may remain refused where still accurate. Measured L1 after J8 was
  **187/190 = 98**; on main `05eb5c29` it is **200/200 = 100**. WAT tests **11/11**; runtime-wasm **27/27**.
  Decimal division follow-up (2026-09-30, not done): job K4 (D6), queued after
  R1-R12, turns the remaining refusal into a named compile-time refusal that
  points at `divide(b, scale, mode)` / `remainder(b)`.
  Update (2026-10-01; committed to main in `05eb5c29`, not pushed; first written uncommitted on `grok/wat-integration-20260930`):
  K4 and R2/R3 implemented. Decimal `/`/`%`, mixed Decimal operands, any other
  Decimal method and every Money form except a one-argument constructor are
  named WASM refusals (FUNGI-WAT-DECIMAL-001 / FUNGI-WAT-MONEY-001), not
  `(unreachable)`. `divide`/`remainder` lower with typed arguments and a
  literal mode; the 77-case seven-mode matrix agrees oracle == interpreter ==
  WASM. Committed in `05eb5c29`; not independently reviewed; KB code registrations are written but uncommitted in the KB. See
  the Grok Bot rounding REPORT (AGENTS/coordination/session-exchange/reports/grok-bot-rounding-work-20260930/REPORT.md).
  Update (2026-10-01 ~02:20 BST): the 7 codes are now registered in the KB
  (ZTF-Knowledge-Bases f661953e). The sync fast path now also agrees with the
  walker and WASM on Int `match`, Decimal `+` and Decimal `divide`, so the
  measured Runtime interpreter ladder is 14/14 (REPORT §10). Committed
  in Galerina main `05eb5c29` (re-measured 14/14 there).
- [!] `Option.zip` stays unknown (no named schema). C03 `checkMethodChain`,
  C04 WASM digest, C08–C09, C10 schema, C12, C14–C20 remain. No `.fungi`,
  queue, signing, or SLIDE/VOK admission.

### C17 source-backed OpenAPI schema gate — 2026-09-21

- [x] Replace the misleading request/response component placeholder path in
  `packages-ts/galerina-docs/src/openapi.ts` with a versioned
  `ContractSchemaExport` boundary. Missing, empty, non-finite, malformed, or
  component-name-colliding definitions now refuse generation; emitted schemas
  carry source/type/version provenance and are copied before return.
- [x] Add positive and hostile coverage in
  `packages-ts/galerina-docs/tests/generate.test.mjs`; the docs package remains
  a focused, source-backed transform and passed **30/30** (typecheck, build,
  generation, and validation tests) without running the full corpus.
- [x] `RD-1287` wires `exportContractSchemasFromSource` into
  `ContractSchemaExport`. Integration fixture proves source identity and
  ChargeRequest runtime-validator parity. Generated OpenAPI is still not
  release authority.

### Astra Ultra blocker cross-examination and WAT refusal hardening — 2026-09-21

- [x] Cross-examined the remaining implementation blockers with three
  independent Astra Ultra reviews. The feasible architecture direction is
  recorded in
  `docs/BLOCKER-CHAPTERS-NON-EVIDENCE-2026-09-21.md`: retain WASM, introduce a
  shared verified front-end snapshot, separate planning from admission, add
  target legalization, and split the broad integration contract into smaller
  independently admissible contracts.
- [x] Closed the adjacent WAT fail-open at
  `packages-ts/galerina-core-compiler/src/wat-emitter.ts:2115-2122`:
  unsupported method calls now trap instead of emitting an undefined WAT
  callee. Added the negative control at
  `packages-ts/galerina-core-compiler/tests/wat-phase25-arithmetic.test.mjs`.
  Package typecheck and the focused compiler route pass **38/38**.
- [x] Applied the minimal RD-1237 direct-sink guard at
  `packages-ts/galerina-observability/src/logger.ts:61-69`: a throwing
  `JsonLineSink` writer is isolated once, with no retry, buffering, delivery,
  durability or new counter claim. The observability package route passes
  **59/59**, including the direct-writer regression at
  `packages-ts/galerina-observability/tests/logger.test.mjs:178-186`.
- [!] This is a bounded refusal hardening slice, not closure of RD-1233 or
  RD-1234. RD-1237 still needs owner confirmation of direct-loss and
  observability semantics; Decimal/HOF ABI, method-chain context, other owner
  contracts and the cross-project producer/VOK/queue/corpus/`.fungi` gates
  remain open. No full package build, corpus run or `.fungi` generation
  follows from this entry.

### Live dependency-order TODO triage — 2026-09-21

- [x] Rechecked the current Galerina worktree at `daa2e92b233a2f4a555fefe6d42a604001cd99b1`,
  SLIDE at `d14e37eb12fc74480c09ae941aa6ea9629e0913b`, and Lyth-Weaver at
  `f5a3ffe147b5110216493c92cb7dabd1a5cc47cc`. An independent Astra Ultra
  triage inspected the live TODOs and source locators without changing files.
- [!] No additional implementation row is safely unblocked. The next
  Galerina candidates are the `unwrapOr` method-argument contract at
  `packages-ts/galerina-core-compiler/src/type-checker.ts:1372-1393,1873-1880`
  and C16 atomic replay/idempotency integration; both require owner-frozen
  semantics before source changes. SLIDE remains held by producer/GIR/VOK
  evidence and Lyth remains downstream of the same handoff.
- [!] Preserve the existing fail-closed holds. Do not convert this triage
  result into `.fungi`, queue, corpus, signing, authority-release or full-build
  work. Resume implementation when an owner contract or fresh upstream receipt
  resolves one of those exact boundaries.
- [!] C16 RD assignment remains deliberately unissued. The owner KB checkout
  refuses the range query while tracked RD sources are dirty; a clean detached
  KB metadata rebuild still returned `STALE` because `research/RD-TODO-MAP.md`
  pins older KB/product build points and its canonical refresh refuses the
  current dirty product TODOs. Required owner sequence: clean the product TODO
  sources, refresh the canonical RD-TODO map and custody-separated metadata
  indexes, then rerun the bounded query. No number is inferred meanwhile.

- [x] Cross-examined the TriRegex-dependent pattern blocker against existing
  `RD-0795` and the current source. TriRegex remains proven at **36/36** as a
  bounded non-backtracking interpreter engine, while the focused compiler
  security/WAT route is **41/41** and unsupported method calls now trap at
  `packages-ts/galerina-core-compiler/src/wat-emitter.ts:2115-2122`. The
  smallest feasible architecture is a typed compile-time pattern capability
  carried through GIR and target legalization to a versioned bounded operation
  with a VOK work receipt; dynamic patterns and unsupported features remain
  typed refusals. No new RD is created because this is already covered by
  `RD-0795` and the Slice 47-49 adjudication.

- [x] Added the bounded TriRegex `PatternCapability` and refusal-on-truncation
  `findAll` API. The capability carries the engine version, source pattern,
  matcher and cost certificate; `findAll` validates code-point subject limits,
  match count and certified work before returning spans. The standard-library
  `matchesPattern` path now consumes this typed capability. The GIR/WAT,
  source-domain, VOK receipt, capture, word-boundary and TLL contracts remain
  open under C20; this is not a conversion or `.fungi` clearance.

- [x] Completed the source-supported `@galerina/core-network` provider-policy
  slice: `AiProviderNetworkPolicy` and immutable declarative `OPENAI_POLICY` are
  now exported from `packages-ts/galerina-core-network/src/index.ts`, with a
  focused regression and the full package route passing **195/195**. The
  policy contains no credentials, performs no network access, and grants no
  runtime authority. The three stale `cert-gate` assertions were corrected to
  the existing closed `{ kind: "NONE" }` diagnostic contract; no `.fungi`,
  signing, queue, corpus, or production claim follows.
- [x] Completed the next source-supported network slice: frozen current-schema
  `productionNetworkPolicy` now carries the explicit SSRF deny hosts,
  HTTPS/443-only egress posture, and the existing runtime-guard boundary.
  The test-first regression covers immutable policy shape, public HTTPS,
  plaintext, odd-port, loopback, and metadata refusals; the focused contract
  route passes **15/15** with clean typecheck/build. The policy is declarative
  only: callers still owe connect-time DNS reclassification, runtime
  admission, and cross-package report wiring. The remaining network TODOs are
  not implied complete.
- [!] Network architecture direction for the remaining API-server contract is
  now explicit: core-network owns policy/value contracts and closed
  diagnostics; the API server owns transport, clocks, storage and handlers,
  injecting an adapter. Astra Ultra cross-examination confirms that
  `get/put` or `has/put` cannot substitute for an atomic admission decision.
  The explicit atomic
  `claim(scope,key,ttl) -> claimed | duplicate` contract is now implemented
  for app-kernel idempotency and tested after pre-handler refusal gates, with
  separate replay and idempotency namespaces still required. `RD-1286` wires
  HMAC-then-`claim("replay")` on the API transport before kernel decode.
  Durability and retry/lifecycle remain excluded.
- [x] Published the canonical `ReplayStore.has/put` and
  `IdempotencyRecord`/`IdempotencyStore.get/put` interfaces from
  `packages-ts/galerina-core-network/src/index.ts`. The emitted declaration
  regression passes as part of the **15/15** focused network contract route;
  this closes only the source contract TODO, not API-server storage or request
  ordering.
- [x] Added the bounded process-local `MemoryReplayStore` adapter at
  `packages-ts/galerina-framework-api-server/src/replay-store.ts`, with
  injected-clock expiry, positive finite TTL validation, lazy/prune expiry, and
  fail-closed invalid-clock refusal. The API-server route is now **29/29** with
  clean typecheck/build. It is not durable, multi-process, or wired into the
  webhook pipeline; C16 therefore remains open for integration and ordering
  evidence.
- [x] Added `AtomicAdmissionStore` / `AtomicClaimResult` to
  `packages-ts/galerina-core-network/src/index.ts` and moved app-kernel
  admission to the explicit `claim()` result. The app-kernel now claims only
  after rate, memory, concurrency, secret and handler-admission gates; focused
  tests cover one-claim concurrent duplicates, exact expiry, capacity and
  malformed-result refusal. This is a bounded idempotency slice, not C16
  clearance.

### Housekeeping and KB adjudication refresh — 2026-09-20

- [x] Reconciled the current implementation worktree at head
  `6578d1d4fa29785d02efeca326c81b126c3bda54`. The blocker manifest now records
  the current Galerina, SLIDE/VOK and Lyth heads and the non-authorizing
  `RD-1265` KB classification.
- [x] `RD-1231`, `RD-1008`, `RD-1003` and superseded `RD-0864` now have an
  explicit cross-record classification in KB commit `8acfdce002168af2f1c8f4f303c331610ea7304b`.
- [!] No source/component TODO is closed by that documentary adjudication.
  Broad inference, admitted target schemas, network/config contracts,
  cross-project producer/VOK evidence and other rows below remain governed by
  their exact locators and holds.
- [!] Conversion-queue regeneration, corpus assurance, signing and the full
  `.fungi` build remain deferred until the non-`.fungi` TODOs and evidence gates
  are closed.

### Exact-head Tower-Citizen dead-zone fail-closed slice — 2026-09-20

- [x] Closed two source-defined items from the historical Tower row at
  `packages-ts/galerina-tower-citizen/src/deadzone-dispatcher.ts:23,49-67`.
  `DEFAULT_ON_INDETERMINATE` is now frozen, and an unknown runtime policy tag
  reaches the existing `SubstrateDeadZoneTrap` instead of falling through to
  `undefined`.
- [x] Added controls at
  `packages-ts/galerina-tower-citizen/tests/deadzone-dispatcher.test.mjs:46-70`
  for singleton mutation, unknown tags, and zero callback calls. Tower
  typecheck/build pass and the focused route is **11/11 PASS**. Receipt commit:
  `398bc45d2`.
- [!] This closes only the default/tag slice. The inherited registry/fake-scope
  authority, callback/readings validation, owner contracts, and all
  cross-project/producer/VOK/queue/corpus/`.fungi` gates remain open.

### Main-line consolidation and bounded corpus-control refresh — 2026-09-20

- [x] Merged the active `codex/rd-0858-unit4-process-root` branch into
  `main` at merge commit `0858b4be0620783837ab33c582af6ec3862165ff`.
  Historical and detached worktrees remain retained for custody review; no
  branch or worktree was deleted and nothing was pushed.
- [x] Refreshed the generator-owned roadmap outputs after the merge. The
  canonical producer is `scripts/gen-roadmap.mjs`; its bounded check suite
  passes after writing `docs/ROADMAP.md`, `build/roadmap/roadmap.svg`, and
  `build/roadmap/provenance.json`.
- [x] Repaired the bounded PROJECT shard-capacity TODO in
  `governance/phase-close-commands.json:362` and its contract assertion at
  `scripts/tests/fungi-corpus-ownership.test.mjs:42`: two shards now admit
  the exact current tracked boundary of **2,831** `.fungi` files as
  **1,416/1,415** within a `2 x 1,500` limit.
- [x] Focused corpus-control and audit-map checks pass **28/28** with the
  explicit AGENTS owner (`c68276eb54cefb0a37260b60225734841603093d`) and
  explicit Git executable input. These are structural controls only.
- [!] The real PROJECT corpus audit, conversion-queue regeneration, signing,
  and `.fungi` generation remain deferred until the owner-approved upstream
  TODOs and evidence gates are closed. This section does not authorize the
  expensive final assurance run.

### Current exact-head compiler batch — 2026-09-20

- [x] The live Galerina compiler source head is
  `6afcf74ef0ff1c577ef5cf675b2589acca975786`. The bounded compiler source
  batch is represented by commits `0863e73f6`, `20bf92b4b`, and `d4dd8e120`;
  the current head adds the exact blocker receipt and the current R&D linkage.
- [x] `npm run build` passes. The explicit type-checker, record, option,
  generic, and phase-11 route passes **139/139**; the combined collection,
  interpreter, and generic route passes **138/138**. The AGENTS anti-drift
  document check and `git diff --check` also pass.
- [!] This is bounded source/compiler evidence only. Broad expression
  inference, WAT lowering, SLIDE/VOK authority, Lyth admission, corpus
  assurance, queue regeneration, signing, and `.fungi` generation remain
  held by the exact blockers below.

### Current exact-head accelerator report consistency slice — 2026-09-20

- [x] Repaired the RD-1240 report-view consistency defect at
  `packages-ts/galerina-target-ai-accelerator/src/index.ts:715-719`:
  warnings are now projected from the same detached diagnostic snapshot as
  `targetSelections`, rather than rereading caller-owned selections.
- [x] Added a getter-mutation regression at
  `packages-ts/galerina-target-ai-accelerator/tests/ai-accelerator-contracts.test.mjs:147-177`.
  It proves snapshot diagnostics and warnings remain aligned and that the
  input diagnostic getter is read only during snapshotting. The package route
  is now **8/8 pass**, with typecheck and build clean.
- [!] RD-1240 remains **COMPLETE_NON_AUTHORITATIVE; ASTRA_CROSS_CHECKED; HOLD**:
  report decoding, same-ingress selection binding, closed diagnostic schema,
  owner authority and all queue/corpus/`.fungi` gates remain open.

### Cross-project detached-GIR producer evidence — RD-1246 — 2026-09-20

- [x] The current cross-project heads were rechecked before recording this
  receipt: Galerina `997d1bcdae49e07e1c53bff318403dee550f1c2b` and Lyth-Weaver
  `8e1a67070467ab5707fc5816319bb4e4a89b7bf0`. Lyth's RD-1246 review was
  independently checked by Astra and remains
  `COMPLETE_NON_AUTHORIZING; CROSS-PACKAGE EVIDENCE REQUIRED; HOLD`.
- [!] Lyth rechecks extracted GIR bytes and work at
  `lyth-weaver/tools/adapter/adapter.ts:441-457`, but returns
  `UNAUTHENTICATED-RESEARCH-EVIDENCE` with both authority flags false at
  `:537-544`. Its removal KAT remains `slide-reference` only at
  `lyth-weaver/tools/removal/kat-removal.ts:1-3,21-28,46-57,77-83`; it does
  not establish an authenticated checked-Fungi producer.
- [!] Galerina Task 6 Step 1 and Tasks 6-8 remain locked at
  `docs/TODO.md:1079-1098`: the next bounded evidence slice is one
  owner-selected fixed scalar flow with retained source, complete toolchain
  closure, canonical GIR and producer authentication, followed by independent
  SLIDE re-derivation and authenticated VOK current-context evidence. No
  `.fungi`, corpus, queue or admission action follows from RD-1246.

### WASM target admission adjudication — RD-1236 — 2026-09-20

- [x] Record `RD-1236` as `COMPLETE_NON_AUTHORITATIVE; ASTRA_CROSS_CHECKED; HOLD`.
  The pinned source head is
  `0134c19b440707d605ebf2c99d944fa87e82cc44` on repository head
  `68d3935d8730af8b343782eb631df222d1fae4cb`; the bounded package route is
  **5/5** at
  `packages-ts/galerina-target-wasm/tests/wasm-contracts.test.mjs:14-59`.
- [!] The package decoder/report path is now source-defined at
  `packages-ts/galerina-target-wasm/src/index.ts:68-199,201-272`, but the
  admission contract remains open. `WasmArtefact` at `:8-18` has no module
  bytes/digest/attestation, section-bound import/export identity,
  sandbox/effect/limit evidence, physical-file binding, or named
  cross-package schema owner. Invalid runtime artefacts can remain in the
  report snapshot beside an error at `:219,259`; error text is also repeated
  in warning presentation at `:243-254`.
- [!] Clearance requires an owner-approved versioned schema, refusal and
  report-consumption rules, diagnostic-family ownership, exact-revision
  implementation, and negative tests for missing/forged/mismatched,
  duplicate, malformed, and refused evidence. RD-1236 and its exact Grok
  response/Astra cross-check are retained in the private KB. No execution,
  physical-target authority, queue regeneration, corpus run, or `.fungi`
  generation is authorized by this record.

### Direct logger sink failure adjudication — RD-1237 — 2026-09-20/21

- [x] Record `RD-1237` as
  `IMPLEMENTATION_SLICE_COMPLETE; COMPLETE_NON_AUTHORITATIVE;
  ASTRA_CROSS_CHECKED; HOLD`. The bounded observability package route is now
  **59/59** with clean typecheck and build. `JsonLineSink.write()` isolates a
  throwing writer once at `logger.ts:61-69`; the same sink through `Logger`
  remains isolated and counted.
- [!] The implementation does not settle owner semantics for direct loss,
  delivery visibility or counter attribution. The separate failure-accounting/
  clock contract remains open at `logger.ts:190-227`. Do not redefine
  `sinkFailures()` or infer production, conversion, queue, corpus or `.fungi`
  authority from this bounded slice.

### Logger failure-accounting and clock adjudication — RD-1238 — 2026-09-20

- [x] Record `RD-1238` as
  `COMPLETE_NON_AUTHORITATIVE; ASTRA_CROSS_CHECKED; HOLD`. The current source
  behavior is verified at
  `packages-ts/galerina-observability/src/logger.ts:190-227`: `#emit` counts
  sink-write and escaping record-construction exceptions, while `#safeNow`
  maps throwing/non-finite/non-number clocks to positive `0` without counting.
- [!] The owner contract remains open. Every finite primitive timestamp,
  including negative, fractional and `-0`, passes through; fallback `0`
  collides with genuine epoch/injected zero, and no provenance field exists.
  Nested hostile redaction traps can become `[redacted]` without incrementing;
  only exceptions escaping local guards reach the outer counter.
- [!] Clearance requires an owner freeze for aggregate counter meaning versus
  cause-specific counters, fallback/provenance semantics, and the complete
  fixture matrix: finite/non-finite/signed-zero clocks, throwing getters and
  messages, nested redaction, sink side-effect-then-throw, repeated and
  combined failures, parent/child counters, filtered emissions and the planted
  clock-as-sink-failure wrong-result control. RD-1237 remains HOLD; no
  authenticated health, durability, conversion, queue, corpus or `.fungi`
  authority follows.

### Metrics-audit authority boundary adjudication — RD-1239 — 2026-09-20/21

- [x] Record `RD-1239` as
  `COMPLETE_NON_AUTHORITATIVE; ASTRA_CROSS_CHECKED; BOUNDED_IMPLEMENTATION; INDEPENDENT_AUDIT_PENDING`.
  The bounded observability package now passes **58/58**, including the
  kernel-level mandatory-refusal vector and receipt-preserving composition
  controls. This closes the implementation slice, not production authority.
- [x] `metricsAuditSink` at
  `packages-ts/galerina-observability/src/kernel-integration.ts:38-99` no
  longer manufactures mandatory evidence capacity. Without a primary it
  returns `undefined` from `reserve()` and rejects `commit()`/`cancel()`;
  `emit()` remains metrics-only. With `receiptSink`, it delegates capacity,
  forwards the complete event before observing it, maps affine wrapper tokens,
  attempts one cancel on commit failure, and isolates observer failure.
- [x] `createObservability({ receiptSink })` wires the explicit
  receipt-preserving primary. The kernel-level control proves a mandatory
  route fails closed with `503 audit_unavailable` before dispatch when only a
  metrics observer is supplied; non-mandatory routes remain observable.
- [!] Production receipt implementation, physical durability, and owner
  deployment wiring remain open. Do not infer queue, corpus, `.fungi`, or
  production assurance from this package result; the final full-corpus run
  remains deferred.

### Exact blocker ledger refresh — 2026-09-20

- [x] The SLIDE G4 false-positive call-site blocker is closed at
  `packages-ts/galerina-core-compiler/src/type-checker.ts:472-483`:
  inferred `Auto` is now treated as a deferred payload, including nested
  `Array<Auto>`, instead of being rejected as a concrete generic mismatch.
  The regression test is
  `packages-ts/galerina-core-compiler/tests/type-checker-generic-assignment.test.mjs:71-85`;
  the affected adapter contracts are
  `packages-ts/galerina-core-compiler/src/self-hosted/slide-gfrontend-fixture-adapter.fungi:93-156`.
  Typecheck/build pass; the focused route is **40/40**.
- [x] Algebraic constructor payload inference is closed at
  implementation commit `b7e93978377240fd2e697224019fb67dad7a17ed`, with
  `packages-ts/galerina-core-compiler/src/type-checker.ts:1156-1168`:
  `Some` retains `Option<T>`, `Ok` retains `Result<T, Auto>`, and `Err`
  retains `Result<Auto, E>`. Alias resolution at `:680-697`, flow-call and
  `?` propagation at `:1197` and `:1417-1435`, and the return checker at
  `:1742-1768,1787-1806` now validate those payloads, including structural record
  adoption, instead of bypassing `FUNGI-TYPE-008`. Positive/negative
  coverage is
  `packages-ts/galerina-core-compiler/tests/type-checker-generic-assignment.test.mjs:90-165`
  (**32/32** focused tests); the last full package run before the Set slice was
  **6,784/6,784** at `e67db0ce0`.
- [x] Bounded Array list-method return inference is closed at
  `packages-ts/galerina-core-compiler/src/type-checker.ts:1310-1316`:
  `first`/`last` retain `Option<T>` and `append` retains `Array<T>`.
  Positive and negative coverage is
  `packages-ts/galerina-core-compiler/tests/type-checker-generic-assignment.test.mjs:168-198`
  (**11/11** in-file, **34/34** focused combined route); the last full package
  run before the Set slice was **6,784/6,784** at `e67db0ce0`. Higher-order
  `map`/`reduce`/`filter`
  remain explicitly deferred because callback/closure typing is not admitted
  by this bounded inference lane.
- [x] Bounded Map method return inference is closed at
  `packages-ts/galerina-core-compiler/src/type-checker.ts:1204-1207,1327-1347`:
  `Map.empty()` retains a bare `Map`, `keys()` returns `Array<K>`, `values()`
  returns `Array<V>`, and persistent `set`/`delete`/`remove`/`merge` retain
  `Map<K,V>`. Positive/negative coverage is
  `packages-ts/galerina-core-compiler/tests/type-checker-generic-assignment.test.mjs:200-232`
  (**13/13** in-file, **36/36** focused combined route); the interpreter-backed
  collection route is **115/115**. `entries()` remains `Array<Auto>` because
  its anonymous `{key,value}` record has no admitted named schema here.
- [x] Bounded Set method return inference is closed at
  `packages-ts/galerina-core-compiler/src/type-checker.ts:1209-1211,1349-1361`:
  `Set.empty()`/`Set.from()` retain a bare `Set`, type-preserving
  `add`/`remove`/`union`/`intersection`/`difference` retain `Set<T>`, and
  `toList`/`toArray` return `Array<T>`. Positive/negative coverage is
  `packages-ts/galerina-core-compiler/tests/type-checker-generic-assignment.test.mjs:234-266`
  (**15/15** in-file, **132/132** combined bounded collection route).
  Callback transforms `map`/`filter` remain explicitly deferred because their
  element type is not admitted by this lane. The last full package run before
  this slice was **6,784/6,784** at `e67db0ce0`; final assurance remains
  deferred.
- [x] Bounded Array static constructor return inference is closed at
  `packages-ts/galerina-core-compiler/src/type-checker.ts:1212-1224`:
  `Array.empty()` retains a bare `Array`, homogeneous `Array.of(...)` retains
  `Array<T>`, and `Array.range(...)` returns `Array<Int>`. Positive/negative
  coverage is
  `packages-ts/galerina-core-compiler/tests/type-checker-generic-assignment.test.mjs:268-295`
  (**17/17** in-file, **132/132** combined bounded collection route). Mixed or
  unknown `Array.of` element types remain `Array<Auto>` and defer. The last
  full package run before this slice was **6,784/6,784** at `e67db0ce0`; final
  assurance remains deferred.
- [x] Bounded Option/Result from-nullable constructor return inference is closed
  at `packages-ts/galerina-core-compiler/src/type-checker.ts:1248-1266`:
  `Option.fromNullable(T)` retains `Option<T>`, while
  `Result.fromNullable(T,E)` retains `Result<T,E>`, matching the runtime
  combinators at `packages-ts/galerina-core-compiler/src/stdlib.ts:314-367,2581-2589,2595-2611`.
  Positive/negative coverage is
  `packages-ts/galerina-core-compiler/tests/type-checker-generic-assignment.test.mjs:329-355`;
  the combined bounded route is **136/136** and the focused type-checker file
  is **21/21**. Unknown value/error types remain bare algebraic types and defer.
  Full package and corpus assurance remain deferred.
- [x] Bounded Result alias and unwrap return inference is closed at
  `packages-ts/galerina-core-compiler/src/type-checker.ts:1231-1246,1385-1391`:
  `Result.all(Array<Result<T,E>>)` retains `Result<Array<T>,E>`, and
  `Result<T,E>.unwrapOr(...)` retains `T`, matching the runtime contracts at
  `packages-ts/galerina-core-compiler/src/stdlib.ts:342-367,2568-2590`.
  Positive/negative coverage is
  `packages-ts/galerina-core-compiler/tests/type-checker-generic-assignment.test.mjs:357-387`;
  the combined bounded route is **138/138** and the focused type-checker file
  is **23/23**. Callback transforms and unknown payloads remain deferred.
  `Option.zip` remains intentionally deferred at the static inference boundary
  `packages-ts/galerina-core-compiler/src/type-checker.ts:1200-1266`: its
  runtime contract at `packages-ts/galerina-core-compiler/src/stdlib.ts:2613-2621`
  returns an anonymous `{first, second}` record, but no admitted named record
  schema exists here. Clearance requires an owner-approved schema/typing
  contract plus positive and negative tests. RD-1249 confirms this remains an
  owner-contract hold: the checker falls through to `undefined` at
  `type-checker.ts:1414`, method arguments bypass the general checks at
  `:1874-1880`, and unknown results bypass return/binding compatibility at
  `:1749` and `:2100`. The runtime shape does not establish compiler schema
  authority. Astra independently confirmed the hold and corrected the matrix:
  explicit annotations can supply member types without validating the zip
  initializer, bare `Option` annotations can raise `FUNGI-TYPE-009`, and
  `Auto` does not produce `FUNGI-TYPE-026` for unknown zip inference. The RD
  is the private adjudication record for RD-1249;
  only characterization KATs are justified until the owner freezes the
  anonymous-structure, payload, annotation, member-access, and diagnostic
  contract.
- [x] Bounded Option/Result sequence-constructor return inference is closed at
  `packages-ts/galerina-core-compiler/src/type-checker.ts:1226-1246`:
  `Option.sequence(Array<Option<T>>)` retains `Option<Array<T>>`, while
  `Result.sequence(Array<Result<T,E>>)` retains `Result<Array<T>,E>`, matching
  the runtime combinators at `packages-ts/galerina-core-compiler/src/stdlib.ts:2567-2601`.
  Positive/negative coverage is
  `packages-ts/galerina-core-compiler/tests/type-checker-generic-assignment.test.mjs:297-327`;
  the combined bounded route is **134/134** and the focused type-checker file
  is **19/19**. Malformed or untyped inputs remain bare algebraic types and
  defer. Full package and corpus assurance remain deferred.
- [x] The unrelated source-hygiene ratchet baseline was tightened through its
  explicit regeneration path at
  `packages-ts/galerina-core-compiler/tests/source-hygiene-null-ratchet.test.mjs:165-187`.
  The receipt is
  `packages-ts/galerina-core-compiler/tests/fixtures/null-ratchet-baseline.json`
  (**256** occurrences, down from **262**); the standalone ratchet is **6/6**.
- [!] The remaining compiler blocker is broad expression-level inference, not
  the closed slices above. The live fail-closed boundary is
  `packages-ts/galerina-core-compiler/src/type-checker.ts:1054-1556`
  (`TypeChecker.inferType`), with the return consumer at `:1746-1828`, call
  consumer at `:1874-1954`, and binding consumer at `:2064-2297`;
  unsupported AST forms return unknown and therefore leave portions of
  `FUNGI-TYPE-002/005/008` type checks deferred (`FUNGI-TYPE-007` is the
  separate argument-count check). Clearance requires a complete
  expression-kind matrix with both valid and invalid cases, while preserving
  refusal for genuinely unknown forms. No corpus, queue, signing, or
  `.fungi` assurance action follows.
- [!] `RD-1232` records a complete Grok attempt and independent Astra review of
  this blocker. The result is `PARTIAL`/`HOLD`: the current focused route remains
  **139/139**, but live field-name heuristics, bare generic fallbacks, nested
  generic extraction, `unwrapOr` fallback arguments, heterogeneous lists, and
  generic record payload erasure still need an owner-frozen deferred-inference
  contract plus hostile consumer tests. See
  the private adjudication record for RD-1232.

- [!] `RD-1247` narrows the field-name portion of RD-1232. At
  `packages-ts/galerina-core-compiler/src/type-checker.ts:1091-1111`, declared
  record schemas take precedence and `Auto` defers; the remaining field-name
  heuristics at `:1113-1139` also apply to eligible built-in receivers. Astra
  confirms that deleting them now could remove reachable `FUNGI-TYPE-002`,
  `FUNGI-TYPE-005` and `FUNGI-TYPE-008` diagnostics by turning guesses into
  skipped type checks at the return/call/binding consumers (`:1746-1828,
  :1874-1954, :2064-2297`). Keep the behavior unchanged as
  `OWNER CONTRACT REQUIRED; HOLD UNDER RD-1232` until the owner chooses
  deferred unknown fields or explicitly contracts the name-list sugar,
  including chained access and deferred-consumer reporting. Existing Request
  tests at `tests/type-checker.test.mjs:921-1088` do not distinguish concrete
  `String` from deferred `undefined`. No source change follows from RD-1247.

- [x] Added the bounded, source-defined numeric `binaryExpr` consumer KATs at
  `packages-ts/galerina-core-compiler/tests/type-checker-generic-assignment.test.mjs:390-445`:
  matching return acceptance plus return/call/binding mismatches for
  `FUNGI-TYPE-008`, `FUNGI-TYPE-005` and `FUNGI-TYPE-002`. The focused
  type-checker route is **27/27 pass** after clean typecheck/build. This is
  test-only characterization of the existing `inferType` branch; it does not
  widen inference or clear the RD-1232/RD-1247 owner contract.

- [!] `RD-1248` confirms the `unwrapOr` fallback-argument gap under RD-1232:
  payload return inference exists at
  `packages-ts/galerina-core-compiler/src/type-checker.ts:1372-1393`, but all
  method argument validation is skipped at `:1873-1880`. A wrong concrete
  fallback can therefore be returned on `None`/`Err`; the runtime returns
  `FUNGI_VOID` when the fallback is missing. The owner must freeze a
  method-specific guard, concrete payload/fallback relation, numeric widening,
  nested/`Auto` deferral, arity and diagnostic ownership before any checker
  change. Characterization KATs at
  `packages-ts/galerina-core-compiler/tests/type-checker-generic-assignment.test.mjs:447-495`
  pass **31/31** and intentionally record the current gap. State remains
  `OWNER CONTRACT REQUIRED; HOLD UNDER RD-1232`; no source semantics changed.

- [!] `RD-1250` confirms that `Map.entries()` is not a safe deferred boundary:
   `packages-ts/galerina-core-compiler/src/type-checker.ts:1327-1346` returns
   defined `Array<Auto>`, and inferred `Auto` is wildcard-compatible at
   `:454-480`, so incompatible return/call/binding consumers can be silently
   admitted at `:1746-1828,1874-1954,2064-2297`. The runtime instead emits
   anonymous `{key, value}` records at
   `packages-ts/galerina-core-compiler/src/stdlib.ts:890-896`; no declared
   record authority applies to a method result. Astra reproduced the
   populated-map false admission and corrected the direct-vs-`first()` and
   `TYPE-026` distinctions. Keep this at
   `OWNER CONTRACT REQUIRED; HOLD UNDER RD-1232`; add characterization KATs
   only until the owner freezes entry payload/key/member/diagnostic semantics.
   The current-gap characterization is recorded at
   `packages-ts/galerina-core-compiler/tests/type-checker-generic-assignment.test.mjs`
   under `RD-1250 Map.entries characterization`.
   and an authorized named or structural-record path. See
  the private adjudication record for RD-1250.

- [!] `RD-1251` confirms that mixed or unknown `Array.of(...)` arguments are
  false admission through inferred `Auto`, not safe deferral. At
  `packages-ts/galerina-core-compiler/src/type-checker.ts:1212-1224`, unequal
  or undefined child types become defined `Array<Auto>`; the wildcard rule at
  `:454-480` then allows incompatible return/call/binding consumers at
  `:1746-1828,1874-1954,2064-2297`. Homogeneous construction and existing
  numeric widening remain bounded and valid. Astra confirmed the stronger
  `Array.of(1, "nope") -> Array<Int>` counterexample and corrected that the
  runtime path is `packages-ts/galerina-core-compiler/src/stdlib.ts:1943-1953`,
  while `FUNGI-TYPE-011` currently covers list literals only at
  `type-checker.ts:2187-2207`. Keep this at
   `OWNER CONTRACT REQUIRED; HOLD UNDER RD-1232`; characterization KATs must
   precede any choice of refusal, deferral, or diagnostic ownership. The
   current-gap characterization is recorded in the generic-assignment test
   under `RD-1251 mixed Array.of characterization`. See
  the private adjudication record for RD-1251.

- [!] `RD-1252` confirms that list-literal inference is order-dependent false
  admission. `packages-ts/galerina-core-compiler/src/type-checker.ts:1147-1154`
  uses only the first child, so `[1, "nope"]` can pass return and plain-call
  consumers expecting `Array<Int>`, while `["nope", 1]` takes a different
  path and is refused. The separate `FUNGI-TYPE-011` loop at
  `type-checker.ts:2187-2207` covers annotated bindings only and skips unknown
  element types; it does not cover return/call literals. Astra confirmed the
  false admission, directional numeric-compatibility issue, and that returning
  `undefined` would still skip consumers rather than constitute refusal. Keep
   this at `OWNER CONTRACT REQUIRED; HOLD UNDER RD-1232`; add characterization
   KATs before choosing all-elements inference, unknown/empty policy, or
   diagnostic precedence. The current-gap characterization is recorded in the
   generic-assignment test under `RD-1252 list-literal characterization`. See
  the private adjudication record for RD-1252.

- [!] `RD-1253` confirms that `Option.map`, `Result.map`, and `Result.mapErr`
  erase callback result payloads: `packages-ts/galerina-core-compiler/src/type-checker.ts:1372-1393`
  returns defined bare wrappers, which wildcard-match incompatible generic
  consumers at `:454-463,521-528,1746-1828,1897-1923,2098-2123`. Method
  callback arguments and arity are skipped at `:1191-1202,1874-1880`, while
  the runtime transforms and rewraps values at
  `packages-ts/galerina-core-compiler/src/stdlib.ts:328-333,356-361`. Astra
  corrected the parser-valid callback fixture, `applyFn` arity behavior, and
  missing-callback/runtime-error distinctions. Keep this at
   `OWNER CONTRACT REQUIRED; HOLD UNDER RD-1232`; characterization KATs must
   precede any wrapper-payload reconstruction or method-argument diagnostic
   rule. The current-gap characterization is recorded in the generic-assignment
   test under `RD-1253 algebraic-map characterization`. RD-1233 remains the
   separate WAT callback/closure hold. See
  the private adjudication record for RD-1253.

- [!] `RD-1233` records one refused/incomplete Grok attempt and an independent
  Astra review of the residual WAT-lowering blocker. The result is
  `REFUSED_NON_AUTHORITATIVE; ASTRA_CROSS_CHECKED; HOLD`. The exact refusal
  boundary remains `packages-ts/galerina-core-compiler/src/wat-emitter.ts:1611-1617,2035-2045`,
  with Decimal's f64 mapping at `:218-243`, `FLOAT_WAT_TYPES` at `:953`, and
  the result path at `:4234`; the separate callback/closure boundary is
  `:2020-2045`, with Phase-19 fallback at `:4503-4534`. Astra confirms that
  Decimal needs an owner-frozen exact ABI and that `map`/`reduce`/`filter`
  need an explicitly bounded callback/closure contract, hostile tests, and
  interpreter/WAT parity. The adjacent unknown-method path now refuses at
  `:2115-2122` instead of emitting a plain undefined callee; the focused
  refusal control is in `tests/wat-phase25-arithmetic.test.mjs`. The remaining
  Decimal/HOF traps stay unchanged. See
  the private adjudication record for RD-1233.
  Rounding plan link (2026-09-30, not done): the Decimal half of this hold is
  now finishable by the queued rounding jobs R3 (WASM `divide`/`remainder`
  argument typing plus the 77-case seven-mode parity matrix), R5 (explicit
  rounding mode required), R6 (one exact decimal core with frozen limits, the
  resource contract), then K4 last (D6: named refusal plus explicit
  `divide(b, scale, mode)`/`remainder(b)`, no default rounding for `/` or `%`).
  Update (2026-10-01; committed to main in `05eb5c29`, not pushed; first written uncommitted on `grok/wat-integration-20260930`):
  the Decimal half (R3, R5, R6, K4) is implemented and tested in that
  worktree; the HOF/closure half is unchanged and this hold stays open until
  review (the Decimal half is committed in `05eb5c29`). See the Grok Bot rounding REPORT (AGENTS/coordination/session-exchange/reports/grok-bot-rounding-work-20260930/REPORT.md).
  Source: 2026-09-30 decimal/rounding audit and WAT PLAN addendum
  2026-09-30 22:55. The callback/closure half is unchanged. Stays `[!]` until
  K4 is ACCEPTED.

- [!] `RD-1234` records one complete non-authorizing Grok attempt and an
  independent Astra review of the empty pipeline-checker seam. The result is
  `HOLD — OWNER CONTRACT REQUIRED`. The exact blocker is
  `packages-ts/galerina-core-compiler/src/index.ts:3081-3100`, where
  `checkMethodChain()` receives only a receiver name, method names, and one
  location before returning `[]`; the five diagnostic contracts are at
  `:1920-1969`. Astra confirms the signature cannot selectively evaluate
  `FUNGI-PIPELINE-001..005` without typed receiver/method, Result, effect,
  binding/readonly, argument, and per-stage location context. Preserve
  `push`/`append` as persistent transforms covered by `FUNGI-TYPE-028`, not
  readonly mutation, and keep unknown or insufficient context refused. The
  stub test at
  `packages-ts/galerina-core-compiler/tests/compiler-safety-contracts.test.mjs:298-306`
  is only an empty-result control and cannot clear the detector. See
  the private adjudication record for RD-1234.

### Current bounded component receipts — 2026-09-20

- [x] Galerina implementation checkpoint is
  `94855fe6a` (the current `1c6c0c952` checkpoint records later bounded
  target-gate receipts only).
  The photonic-emulator substrate-math ingress is bounded at
  `packages-ts/galerina-ext-photonic-emulator/src/emulator.ts:177-267` with
  hostile/envelope coverage at
  `packages-ts/galerina-ext-photonic-emulator/tests/emulator.test.mjs:134-152`;
  package build/typecheck/tests pass **61/61**. AI accelerator selection
  ingress remains **7/7**; report admission is separately held at
  `packages-ts/galerina-target-ai-accelerator/src/index.ts:703-764`.
- [x] SLIDE source HEAD is
  `c22e855bba5be2ca6f6c51ee2841922c88b97df8`. Its bounded parent-swap
  rollback residual is closed at
  `SLIDE/src/checked-fungi-package-file.mjs:159-178,307-312`, with the
  refusal/no-residual assertion at
  `SLIDE/tests/checked-fungi-package-file.test.mjs:163-178`; the focused
  publication/identity route is **41/41 pass**. Production descriptor-relative
  authority remains held.
- [x] Lyth-Weaver source HEAD is
  `7f661360d0ea5f1eea5a0ca991e6015f01621ba0`; no Lyth implementation change
  was made in this checkpoint. Its remaining rows remain named
  DONE/REFUSED/HOLD and generation-dependent.
- [!] These are bounded component receipts only. No corpus compile, conversion
  queue regeneration, signing, profile activation, VOK authority or `.fungi`
  build follows. The pre-existing dirty Galerina `README.md` remains
  untouched.

### AGENTS bounded capability-route refresh — 2026-09-20

- [x] At AGENTS HEAD `c68276eb54cefb0a37260b60225734841603093d`,
  `tools/audit-map.mjs --self-test` passes **5/5 fixtures** and
  `tools/audit-map.test.mjs` passes **9/9** with no skips or TODOs.
- [x] The paired passive routing controls also pass: `context-route` is
  **30/30** focused tests plus self-test; `context-retrieve` is **12/12**
  focused tests plus self-test. `adaptive-effort-governor` and
  `adaptive-agent-resource-governor` self-tests both return **OK**.
- [!] These controls are read-only, body-free and non-authorizing. The real
  AGENTS batch route remains refused by the mixed-EOL gate at
  `AGENTS/tools/bounded-tool-batch.mjs:1264` (`validateEolEvidence`), called
  by `observeWorktreeAggregate` at `:1452`; clearance requires the owner's
  exact mixed-EOL policy and matching current evidence. No line-ending rewrite
  was performed and no corpus DAG was launched.

### Core compiler bounded match-inference receipt — 2026-09-20

- [x] At implementation commit
  `1b10d5e32c6f1362dfb2df6232fb39d08570c85c`, the compiler admits `match` in
  expression position at
  `packages-ts/galerina-core-compiler/src/parser.ts:2776-2778`, unwraps
  expression-arm blocks and joins only assignment-compatible numeric results
   at `packages-ts/galerina-core-compiler/src/type-checker.ts:1496-1547`.
- [x] Regression evidence is **104/104** for the bounded compiler set,
  **138/138** for parser/domain regressions, and **61/61** for
  interpreter/match/governance regressions. The focused test additions are at
  `packages-ts/galerina-core-compiler/tests/type-checker-phase11-wave2.test.mjs:197-263`.
- [!] This closes only the bounded numeric match-expression slice. Unsupported
  expression-level inference under FUNGI-TYPE-002/005..007 remains open; no
  `.fungi`, corpus or conversion action follows from this receipt.

### Beta-v1 operational-key preflight — 2026-09-19

- [x] The owner generated dedicated hybrid Ed25519 + ML-DSA-65 operational
  key `0da09262513e2a8d`; the release-evidence CLI accepted its canonical
  five-field environment without exposing private values.
- [!] No signing or authority activation occurred. Root delegation, final
  unsigned durability/repository evidence, custody receipts and public-bundle
  admission remain outstanding. Keep the private environment in encrypted
  offline custody and do not copy it into the repository.

### AGENTS capability-route recheck — 2026-09-19

- [x] With explicit `AGENTS_ROOT` and `RD0873_GIT_PATH` routes, the bounded
  AGENTS audit-map controls pass **7/7** at the current checkout. The test
  launched no corpus DAG and grants no graph, queue, conversion or authority
  release.
- [x] The RD-0858 scalar audit-map generator also passes **8/8**, binding one
  stable implementation build to the exact committed plan, canonical LF/CRLF
  projection and caller-path/build refusal controls.

### Live cross-repository head refresh — 2026-09-19

- [x] Source locator heads immediately before this receipt-only documentation
  commit were Galerina `abebd0a727d418bbc4eb102f59f88f94a902472b`, SLIDE
  `9b3b411b2b7c0f03087397387fadc5be0d278d48`, Lyth-Weaver
  `7f661360d0ea5f1eea5a0ca991e6015f01621ba0`, and KB
  `1590b55f50628fe68fe297488bfd4825991c7be4`.
- [!] Galerina `README.md`, Lyth's private handover and the two KB private RD
  files remain pre-existing dirty/private work; they are preserved and do not
  constitute clean exact-head assurance.

The first dated sections are the current checkpoint and next queue. Lower
dated sections are retained as a chronological evidence ledger and may contain
counts or open items that a newer section explicitly supersedes.

### Post-commit cross-repository exact-head receipt — 2026-09-19

- [x] Receipt inputs were Galerina `6c51cb25cbea1eda1b83cd56c6b1b99051161292`,
  SLIDE `19f7bbe11b4ab7254d9ef5031662c0a0903af606`, Lyth-Weaver
  `5e1c34289c254c52e7cee50beddcc43538a11656`, and KB
  `5143f0a9cd42ac493e08d7a310284be6816966a6`. Existing unrelated dirty and
  private work remains preserved; Galerina `README.md` is still dirty.
- [x] SLIDE and Lyth source evidence is now explicitly separated from their
  later documentation-only receipt commits. No stale documentation head is
  being used as source-test evidence.
- [x] The owner-requested escaped path `AI\\_INDEX.md` resolves to the existing
  root `AI_INDEX.md`; the backslash escapes the Markdown underscore and is not
  a directory separator. `AI_INDEX.md`, `KNOWLEDGE-BASE-INDEX.md`, and the
  locator-only `research/RD-TODO-MAP.md` are the canonical KB routes. No
  duplicate `ai/_INDEX.md` warehouse was created.
- [!] The required R&D locator gold control passes **12/12**, but the bounded
  `RD-0349..RD-0365` query returns
  `REFUSED — tracked RD source paths are dirty; refresh is refused`. This is
  preserved as a refusal, not converted into a current RD decision or absence
  claim.
- [x] With explicit `AGENTS_ROOT` and `RD0873_GIT_PATH` routes at Galerina
  HEAD `bd5930a53`, the AGENTS audit-map controls pass **7/7** and the corpus
  detector self-test passes. Myco remains degraded (`exit 2`, no JSON); the
  real corpus DAG was not launched.

### Public-only release-admission recheck — 2026-09-19

- [x] At Galerina HEAD `e42b69dbb`, the bounded beta-v1 release-admission
  verifier tests pass **8/8** using synthetic public evidence, including
  missing-evidence, stale/digest-mismatch, dirty-checkout, signature-downgrade
  and path-leak refusals.
- [!] The live verifier correctly refuses with
  `BETA_RELEASE_POLICY_DIRTY`; the checkout contains pre-existing unrelated
  `README.md` work and no release authority may be inferred from a dirty tree.
- [!] No private key was opened, generated, mounted or used. The 2026-07-30
  registry ceremony is recorded as historical; the owner-controlled current
  ceremony remains deferred until the final unsigned evidence and package
  bytes are fixed.

### Exact-head non-corpus receipt refresh — 2026-09-19

- [x] Rechecked the current documentation heads before this TODO update:
  Galerina `234eb2c0c`, SLIDE `6f1fea2`, Lyth-Weaver `3b3125b`, and local KB
  `5143f0a9`. Existing unrelated dirty/private work remains preserved.
- [x] Fresh bounded evidence is recorded: Lyth **23 suites / 786 checks / 0
  failures** plus typecheck, forbidden-state, capability and doc-drift gates;
  SLIDE/VOK focused suites **53/53 pass**; AGENTS RD-0873 audit-map controls
  **7/7 pass**; corpus-checker self-test **PASS**.
- [!] These are non-corpus, non-authorizing checks. They do not supply PROJECT
  evidence, VOK authority, owner key ceremonies, physical durability evidence
  or queue eligibility. The later corrected-path SLIDE receipt closes the
  former producer/GIR locator issue, but no `.fungi` build or conversion-queue
  regeneration follows from these checks.

### Dependency order and corpus-assurance hold — 2026-09-19

- [x] Reconcile the live dependency order: complete independent Lyth-Weaver
  laboratory work, then the SLIDE capability work, then VOK preparation, then
  the bounded Galerina producer/evidence work. The final assurance bundle is
  deferred until those changes are settled and the owner authorizes it.
- [!] Hold the full tracked `.fungi` corpus compile/build and conversion-queue
  regeneration. No `.fungi` build of any size is authorized yet. First close
  or explicitly owner-resolve every current actionable TODO in Lyth, SLIDE,
  VOK and Galerina, leaving `.fungi` generation as the only remaining work;
  then run final corpus assurance and only afterward generate `.fungi`.
- [!] Do not treat this Galerina lane as ready for bounded `.fungi` generation
  until every current actionable Lyth, SLIDE, VOK and Galerina TODO is complete
  or explicitly owner-resolved and the four lanes name one shared exact build
  point. Lyth's local implementation
  rows are now DONE/REFUSED/HOLD at implementation HEAD
  `54a135f748c579da00f266de1a658aa634cc68c3`; SLIDE's bounded membership
  successors are implemented, but scalar canonical-GIR/VOK admission remains
  reference-only and profiles 64/256 remain explicitly INACTIVE because no
  packed consumer or execution evidence exists. The prior nine SLIDE
  cross-repository cancellations were stale `packages-galerina` test locators,
  not absent producer/GIR inputs; the live paths are
  `SLIDE/tests/v2c-galerina-conformance.test.mjs:13-20` and
  `SLIDE/tests/v2d-reference-validator.test.mjs:15-22`, both now targeting
  `Galerina/packages-ts/galerina-core-compiler`. The corrected focused suites
  pass **9/9**, and the full bounded SLIDE suite passes **1,071/1,071 across
  111 suites, 0 fail, 0 cancelled**, at SLIDE exact head
  `eb02c604f19136534c3e2214b4a1af34bf6c7558`. VOK profile parity and authority
  remain HOLD for their separate lifecycle and admission evidence.
- [!] This hold is not evidence of a clean corpus or queue. Missing exact-head
  PROJECT evidence remains a fail-closed refusal; no conversion, profile
  activation, VOK authority, TypeScript retirement or `.fungi` build follows
  from the focused checks.
- [x] Rechecked the bounded corpus-receipt, queue, ownership and shard
  contracts at this checkpoint: **49/49 pass**. The audit-map CLI ordering
  test now uses injected PASS task results, so it verifies receipt algebra
  without launching the real corpus audit entries.
- [x] The approved audit-map structure and its five-fixture self-test pass at
  digest `e0f755398e00b9768accf7d2918022355b19e90e9faba4dd5c38a9e3e38207d2`,
  and the corpus-checker self-test passes its finder/detector controls. These
  are structural controls only; they do not create PROJECT evidence or permit
  the real audit DAG to run.
- [!] The real audit-map DAG remains withheld. Its current bounded self-test
  refuses this checkout because mixed tracked-file EOL evidence is not
  admitted (**244 tracked worktree files report `w/mixed`**), and the required
  exact-head PROJECT receipt is still absent. Bulk EOL normalization is not a
  narrow TODO fix and is not authorized by this checkpoint.
- [!] Current discovery is also non-authorizing: the fast graph refresh
  reported indexed head `238b73e367370e9a891e93b71ec4904b0535086c`, not the
  source checkpoint `4f0653a9b585657b4bde728e2c8883746a0454b0`. The last
  current-worktree Myco snapshot at that checkpoint is `REFUSED` with
  `INDEX_FRESHNESS_REFUSED` on the dirty worktree, and Hypha's filename-mode
  request is refused. Treat this as stale/refused evidence, not a MISS or
  absence claim; the following TODO update is documentation-only.

### Current-head R&D reconciliation — RD-0361 / RD-0363 / RD-0364 / RD-0365 / RD-0349 — 2026-09-12

- [x] Have GPT-6 Astra independently review all five R&D records against the
  current Galerina head and check the newer private KB handovers.
- [x] Refresh the bounded RD-0361 twin audit at the current head: 104/104
  check-clean, with 74 shadow, 1 differential, and 29 authoritative entries.
- [x] Correct RD-0349 I2 runtime precision to use the generated minor-unit
  registry, including valid zero-decimal currencies, with focused 25/25
  evidence.
- [x] Close RD-0363's presence-only signature fail-open: an unverified
  `planSignature` now remains INDETERMINATE until a downstream cryptographic
  verifier supplies proof.
- [!] RD-0361 remains open for owner authority/deletion and SLIDE/VOK gates;
  the bounded audit count is not production admission.
  - 2026-10-25/26 K3U2 D-A (not a close): admission-feedback (48 cases),
    cert-gate (348) and the governance-decisions R3 frozen sets were
    re-captured with native UNKNOWN `k3Unknown()` = -128 (`64adca207`,
    `3153c00a3`, `a8b850732`), merged in `523169c6b`.
- [!] RD-0363 remains open for authenticated signature verification,
  complete canonical binding, replay-time enforcement, and receipts.
- [!] RD-0364 remains open for real provider/weight identity, egress and
  budget proof, and authorizing receipts.
- [!] RD-0365 remains open for evidence-backed vault/TPM/hardware custody and
  host attestation.
- [!] RD-0349 is broader than I2; Commodity/Crypto/Rate/Percent and their
  sourced scale policies remain open.
- [x] Keep the reconciliation report as the durable index; do not turn these
  dispositions into a bulk `.fungi` authoring scope.

Report: `docs/reports/rd-0361-0363-0364-0365-0349-current-head-reconciliation-2026-09-12.md`.

### Grok knowledge-gap round for the five R&D records — 2026-09-12

- [x] Run one bounded fresh Grok advisory session with separate semantic and
  authority vectors for RD-0349, RD-0363, RD-0361, RD-0364 and RD-0365.
- [x] Preserve the result as `REVIEW_OUTCOME: HOLD`; the focused counts and
  owner dispositions are unchanged. The round identifies the smallest next
  evidence shapes without authorizing implementation, production, consumer
  switching, bulk `.fungi` translation, commits, pushes or merges.
- [!] Keep the five tracks partial/open until their owner-bound packets,
  receipts, differential/deletion proof, provider identity, hardware custody
  and attestation evidence are independently produced at one exact head.
- [x] Keep the reconciliation report as the durable index; the advisory
  response remains a separately retained, non-authorizing review artifact.

Advisory evidence is summarized in the reconciliation report above; the full
prompt and response are retained in the private restart workspace.

### Independent SLIDE bounded backend current-head reconciliation — 2026-09-12

- [x] Replace the stale `716/716` label with the current SLIDE scope
  manifest. The bounded backend now records 12 named groups covering scalar
  and grouping operations, Bool `not`/`and`/`or`, exact immutable String and
  Bytes, text prefix/suffix/substring, internal Array/Option, immutable
  `Array<Int>` membership, bounded folds, records, zero-argument calls,
  four-to-128 functions, nine-to-16 block control flow, certified loop bodies
  and one audited effect family.
- [x] Record fresh evidence from SLIDE: focused feature matrix **142/142**;
  independent selected matrix **112/112**; V2 contract integrity **96
  files** and catalog integrity **101 files**; security closure K3 `0` with
  `authorityReleased=false`.
- [!] The complete SLIDE command reports **1,053 pass / 0 fail / 9
  cancelled**. The cancelled checks require two absent Galerina producer
  inputs, so they are an external integration-input hold rather than a SLIDE
  feature failure. Rerun them after the owning build restores those inputs.
- [!] Keep arbitrary loops, recursion/callbacks, general collections,
  multiple or cross-package effects, executable provider identity,
  authenticated platform durability and production authority open. The
  bounded reference backend remains non-authorizing.

Report: `../SLIDE/docs/reports/bounded-general-executable-backend-current-2026-09-12.md`.

### Myco and Hypha source-owner synchronization closure - 2026-08-28

- [x] Fast-forward public Myco hardening into public `main`, rerun its build
  and 80/80 tests, push non-force and update the local remote locator to the
  canonical moved repository. Local and remote `main` are exact at
  `c4ff2ca3c53e8c8cb8b5f6a7a589a096d85a1fd6`.
- [x] Verify public Hypha without inventing a change. Local and remote
  `master` remain exact at
  `9a15296b2589794cb92fed423953a711db7b36c7`; its self-test passes.
- [x] Synchronize the retained Galerina Myco and Hypha packages, preserve all
  declared Galerina-only behavior, and independently close the exact candidate
  at Critical 0 / Important 0 / Minor 0.
- [x] Repair the merged checkout's physical-CRLF Hypha self-test RED by routing
  it through the same committed-source boundary as the vendor checker.
  Independent focused review passed Critical 0 / Important 0; after LF
  normalization, package tests pass 51/51 and the CLI self-test passes 58/58.
- [x] Rebuild and verify the package-root lock, tooling contract, product
  boundary, package graph and all nine graph/index layers. The last
  implementation graph closure is `a2c416ec6`; the external exact-head graph
  has 66,322 nodes, 170,156 edges and zero skipped files.
- [x] Publish the Galerina process-root non-force. No `.fungi`, `.gate` or
  `.myco/**` path changed.
- [!] Public Myco's already-contained hardening topic ref remains. Remote
  deletion was safety-refused, so no indirect deletion or force action is
  permitted.
- [!] Preserve AGENTS as the only Git/multi-worktree controller. Public and
  Galerina Myco/Hypha packages are single-root evidence engines; they do not
  merge, switch, delete, publish or authorize branches.

### RD-0873 native Fungi bootstrap and conversion admission - 2026-08-28

- [x] Reconcile the product-family architecture with the completed scalar
  chapter. The scalar oracle under
  `packages/fungi/products/galerina/rd0858-unit4-scalar-oracle/` is implemented
  bounded evidence, not an unopened locator or general conversion template.
- [x] Approve one new governing design and implementation plan. The next
  chapter repairs corpus and conversion evidence first, then admits one small
  Galerina-specific native slice under scalar profile `1`.
- [x] Publish the Galerina planning branch and add the restart-grade handover at
  `docs/handover/HANDOVER-rd-0873-native-fungi-bootstrap-2026-08-28.md`.
  The handover defines the authority chain, vocabulary, directory map, branch
  procedure, phased implementation, explicit-exit rules and closure gates.
- [!] The KB RD and indexes are committed on KB `main`, but remote publication
  remains held by the KB memory-preflight gate. Do not infer that a committed
  private RD is available to another machine until the KB remote is verified.
- [x] Reuse the canonical AGENTS `audit-map.mjs` and
  `bounded-tool-batch.mjs` for approved independent read-only tasks. Default
  concurrency is two and the hard ceiling is four. Git, graph/index/registry
  writers, Myco refresh, shared build outputs, complete estates and final
  aggregation remain sequential barriers.
- [!] Preserve the latest fully provisioned synchronization phase-close as
  `71/96`. Its 25 reds are inherited, ordering or freshness blockers,
  including the stale conversion queue, incomplete inherited conversion
  receipt scope and the monolithic corpus child without a terminal receipt
  inside 600 seconds. Older `93/96` and `94/96` receipts remain historical
  evidence, not current closure.
- [x] Implement Corpus Audit v2 with exact content/toolchain identities,
  deterministic shards, WORKSET and PROJECT profiles, bounded per-shard
  terminal receipts, resumable exact-build aggregation and sequential/parallel
  semantic parity. The focused implementation contracts are **49/49 pass**;
  final corpus assurance remains held by the current checkpoint above.
- [x] Implement conversion-slice receipt v2 and queue v3. Bind exact product,
  package, file, symbol, source, candidate, RD, plan, gate and exclusion scope;
  do not upgrade historical scope-less receipts. Focused receipt/queue checks
  pass; queue execution remains refused until valid PROJECT evidence exists.
- [x] Reconcile the former SLIDE producer/GIR locator cancellation. SLIDE commit
  `eb02c604f19136534c3e2214b4a1af34bf6c7558` binds the conformance tests to the
  live `Galerina/packages-ts/galerina-core-compiler` root at
  `SLIDE/tests/v2c-galerina-conformance.test.mjs:11-20` and
  `SLIDE/tests/v2d-reference-validator.test.mjs:10-22`; the focused V2-C/V2-D
  route is **9/9 pass, 0 fail, 0 cancelled** at the current SLIDE checkout.
  The former `packages-galerina` paths were stale locators, not absent
  producer/GIR inputs. This closes only that locator cancellation; it does not
  authorize corpus, queue, `.fungi`, VOK or production-admission work.
- [ ] Reconcile the incomplete bounded conversion scope recorded by private
  `RD-1231` with the current Galerina exact head before selecting further native
  logic/components. Its last recorded direct-tree snapshot reports **91/100**
  package roots and **9** remaining, with TypeScript/MJS shadows retained; the
  owner reports **100+ RD-* transcript records** still require processing, so
  this is far from overall R&D readiness. The exact transcript coverage needs a
  fresh KB-owned index; neither metric is current-head evidence or production
  authority. Preserve the existing holds on consumer switching and TypeScript
  retirement.
- [ ] Select one post-oracle native slice through codebase-memory, Myco, Hypha,
  Code Logic Workbench and independent review. Keep source bodies out of graph,
  memory and selection reports.
- [ ] Author one scalar Galerina-native slice only after the complete corpus,
  queue and receipt foundation is green. Require explicit exits, checked
  semantic/GIR parity and exact product/artifact identity.
- [!] Keep profile `64`, profile `256`, compatibility `32`, TypeScript
  retirement, Trametes, quantum products, `.gate`, VOK authority, production
  selection and release outside RD-0873.
- [ ] Merge the later implementation branch into the RD-0858 process-root only
  after exact Git Custody, Critical 0 / Important 0 independent review,
  exact-head zero-unexpected-exclusion graph and clean integrated verification.
  `main` remains a separate terminal integration decision.

### Product-family package readiness checkpoint - 2026-08-26

- [x] Move the TypeScript host estate from `packages-galerina/` to
  `packages-ts/` without changing published package names. The dependency
  graph, package registry, package-root lock, generated indexes and roadmap
  have converged at implementation checkpoint `1f06fc476`.
- [x] Keep future native roots locator-only. `packages/fungi/` is reserved for
  native `.fungi` packages and `packages/gate/` for non-authorizing laboratory
  `.gate` packages; neither directory exists and neither is a discovery or
  readiness signal. Unknown product, family or profile values refuse.
- [x] Preserve one widthless semantic Trit in `{−1, 0, +1}`. Physical profile
  `1` is the only current admission; packed `64` and high-throughput `256` are
  registered future profiles. `32` is compatibility fallback only, while `128`,
  `512` and adaptive widths are measurement-only. Every fallback is
  admission-time replanning with a new identity and receipt, never silent
  runtime substitution.
- [x] Prove the moved host estate sequentially: product controls 10/10,
  topology 7/7, root-lock 7/7, economics 15/15, security 17/17, graph
  algorithms 97/97, generator contracts 19/19, and compiler 6,717/6,721 with
  only the four intentional RD-0858 causal RED controls retained.
- [x] Repair the non-native verification setup at `00baabc79` and harden it at
  `35b9832d8`: the governed root runner now pins the complete TypeScript 5.9.3
  package-tree digest, executes a private authenticated copy instead of an
  ambient launcher, and refuses version or byte drift; Tower declares all
  sibling build prerequisites;
  benchmark tools admit one explicit absolute SLIDE root; registry absence is
  a canonical empty-catalog refusal; and the unsigned auth candidate binds the
  moved artifact bytes.
- [x] Reconcile the package estate sequentially with package and test
  concurrency fixed at `1`. One 100-package run reached 95/100 and counted
  3,152 passing tests in 476.755 seconds; two targeted sibling-root replays
  restored benchmark 113/113 and KB-graph 31/31. The exact composite is
  therefore 97/100 packages and 3,296 tests, not one final-target full-estate
  run. The only remaining failures are the four native process-root RED
  controls, three legacy greeting-signature refusals and one existing `.fungi`
  locator assertion.
- [x] Close the reviewed pre-native tracked graph/index fixed point at
  `f53e11db4` without touching native source. Repository graph checks pass 9/9;
  the exact external graph has 65,746/65,746 nodes, 167,667/167,667 edges and zero
  skipped files; exhaustive generator contracts pass 19/19. Code
  index/registry remain at 987 identities, the contract registry at 3,938
  contracts across 2,974 existing `.fungi` files, documentation at 299 indexes
  covering 2,009 documents, KB index at 1,956 documents and the read-only unit
  check at 157 currencies.
- [x] Refresh the full external graph exactly at `751f54e18`: 65,558/65,558
  nodes, 167,282/167,282 edges and zero skipped files. The product-boundary
  audit passes for 100 packages and 10,826 checked edges.
- [x] Refresh Myco at the same worktree state: 9,280 files, 63 binary skips,
  zero over-size skips. Active scripts and root configuration contain zero
  `packages-galerina/` references.
- [!] Myco finds 208 old TypeScript-oracle locator comments across 205 existing
  `.fungi` files under `packages-ts/`. They are known migration debt, not host
  routing, and must remain untouched until the owner reopens the `.fungi`
  boundary.
- [!] Hypha passes 58/58 self-tests and its full passive scan completes with
  420 advisory candidates: 113 duplicate/drift, 18 kind gaps, 125 dead
  exports, and 164 surface asymmetries. These are review inputs, not an
  authorization failure or a clean absence claim.
- [x] Complete the disposable reverse-move drill. The old root and its
  regenerated root lock pass both topology suites; later generated-evidence
  commits mean rollback requires the recorded conflict-aware sequence rather
  than a plain one-command revert.
- [!] The signed production-registry generator remains correctly refused
  because private `packages-ts/galerina-registry/registry-index-v2.json` is not
  present. Do not fabricate, copy or sign substitute registry bytes.
- [x] Rerun Git Custody Audit after a fresh successful fetch. Its exact
  non-authorizing plan classified the active branch as an ancestor of the
  feature branch and proposed only `FAST_FORWARD`. The active
  `codex/rd-0858-unit4-process-root` branch was fast-forwarded to `f53e11db4`;
  the clean contained planning worktree and local planning branch were then
  retired. No remote branch was deleted and no unrelated worktree was touched.
- [x] Bind the four-node audit map to owner-approved private RD-0863. Its
  workspace-root neighbour runs the canonical topology audit, whose admitted
  root is exactly `packages-ts`; unopened `packages/fungi` and `packages/gate`
  roots therefore cannot enter Galerina through workspace enumeration. Myco,
  Hypha and graph refreshes remain sequential outside the batcher's
  release-one policy.
- [x] Select the first unopened native locator from the existing conversion
  queue without materializing it:
  `packages/fungi/products/galerina/rd0858-unit4-scalar-oracle/`. Directory
  presence remains non-authorizing and unknown family, product or profile
  values refuse.
- [x] Consolidate every proven KB topic history into local KB `main` and add
  private RD-0863 plus deterministic metadata indexes. Exact query status is
  `PRIVATE / CURRENT / FRESH`; all former topic tips are ancestors of local
  `main` and retain zero unique commits outside it.
- [!] KB publication and main-only topology remain `HOLD`. The mandatory close
  card passes generator self-tests, path leak, path portability, encoding and
  0-broken-link checks, but memory preflight reports stale volatile facts and
  case-drift findings. The old remote `main` and its topic branch are therefore
  preserved; do not push or retire them through a red gate.
- [x] Adjudicate the first immutable review of `32055d8`: HOLD C0/I2/M0.
  Compiler-byte substitution and stale exact-target index evidence were both
  reproduced. The compiler package is now content-authenticated at `35b9832d8`
  and the code index reached a clean fixed point at `0e53a9fb`.
- [x] Complete a four-vector Grok Expert advisory. Exact prompt and reply bytes,
  digests and local adjudication are preserved in
  `docs/independent-audits/2026-08-26-rd0863-pre-native-grok-advisory.md`;
  external advice remains non-authorizing.
- [x] Build the exact-head external graph at `f53e11db4` after repairing the
  stale records identified by the first immutable readback. That readback at
  the earlier fixed point returned `HOLD` C0/I1/M0 only because the closure
  records still cited older graph and document counts; no code finding
  remained.
- [x] Obtain the replacement immutable review: exact target `f53e11db4`, tree
  `209bc20d3`, verdict `PASS` C0/I0/M0. Complete the fresh Git Custody
  fast-forward and planning-branch retirement, then regenerate the integrated
  graph layers in their required two-commit order. The chapter is 9/9 prepared
  and 8/9 closed; KB remote publication remains the one chapter HOLD. Stop
  before creating, editing, building or admitting any `.fungi` or `.gate` file.

### RD-0858 Unit 4 fixed scalar profile-1 chapter - 2026-08-27

- [x] Supersede the pre-Fungi stop only for one fixed, hand-authored scalar
  artifact at
  `packages/fungi/products/galerina/rd0858-unit4-scalar-oracle/`. This is not
  general authoring or TypeScript-to-Fungi conversion authority.
- [x] Bind the canonical checked bytes, protected registry identity, single-use
  clean worker, exact terminal receipt algebra and non-authorizing TypeScript
  and Rust adapters. The worker decodes checked bytes only; source parsing,
  compiler loading, fallback and profile substitution refuse.
- [x] Prove the original scalar boundary sequentially at implementation target
  `0106957`: focused LF and physical-CRLF estates 118/118, core compiler
  6,755/6,755 across 1,292 suites, dependent
  packages 299/299, product boundary 10/10, and Fungi golden examples/vectors
  11/11 plus 11/11.
- [x] Refresh Myco at the exact selected worktree and repair standalone Hypha's
  retired package-layout assumption. The governed Myco and Hypha receipts are
  `COMPLETE`; Hypha commit `9a15296b` is independently `PASS` at C0/I0/M0 and
  retains explicit current, legacy, missing and ambiguous layout controls.
- [!] Retain Hypha's 12 existing `governedFlowDecl` kind-set gaps as review
  findings outside the scalar artifact's changed surface.
- [x] Close the Code Logic Workbench, documentation, graph and phased-assurance
  work. The effective phase-close state is 94/96: the two retained non-green
  entries are the inherited 600-second corpus watchdog and historical
  conversion-slice receipt-scope refusal, not scalar-profile correctness roots.
- [x] Complete and locally adjudicate the non-authorizing five-vector Grok
  challenge at exact implementation target `0106957`. Exact prompt/reply bytes,
  provider/model, timestamps and digests are retained; the advisory grants no
  PASS or authority.
- [x] Repair the generated-graph fixed-point root by excluding exactly the
  generated `BOUNDARY.md` and `package-graph.json` reports from compiler package
  identity while retaining editable boundary policy, source, package metadata
  and executable-closure identity. Generator, audit-map and repository graphs
  pass at deterministic fixed point.
- [x] Refresh the canonical selected-worktree external graph at exact
  implementation target `0106957`: 66,086/66,086 nodes, 171,186/171,186 edges
  and zero skips. Governed directory exclusions remain separately disclosed.
- [x] Complete independent code and assurance reviews of `0106957`; both return
  `PASS` at Critical 0 / Important 0 / Minor 0 with fresh LF and physical-CRLF
  estates at 118/118 each.
- [x] Repair the later checkout-isolation and compiler-consumption defects with
  a scalar-only temporary closure. Commit `8464d9557` compiles exact admitted
  TypeScript, library and `HEAD` project bytes through a closed virtual host;
  hostile path substitution and restoration cannot change output or identity.
  The content-bound runtime loader verifies consumed module bytes, and commit
  `988cb1d2` refreshes the checked artifact. The current LF scalar estate passes
  131/131. Persistent `dist`, ambient resolution and owner residue stay outside
  the admitted closure and are neither executed nor deleted.
- [x] Close the consumed-byte replacement at exact target `be7adb14a`, tree
  `d20e50394`: LF and physical-CRLF scalar estates pass 131/131, the launcher
  passes 33/33, independent code and assurance reviews both return `PASS`
  C0/I0/M0, and the exact external graph reports 66,199/66,199 nodes,
  169,860/169,860 edges and zero skipped files. Historical 118/118 receipts
  remain exact evidence for `0106957` and are not rewritten.
- [x] Capture and locally adjudicate the consumed-byte Grok Expert challenge.
  Its four independent vectors produced no new code root; the lifecycle vector
  is retained as the explicit rule that the scalar-local fast-forward leaves
  the global phase-close at 94/96 and cannot admit another profile.
- [x] Repair the owner-checkout audit-map false refusal at exact code target
  `e045e8388`. Governing-plan identity now uses committed Git-object bytes;
  the checkout view admits only exact canonical LF or its exact whole-file
  CRLF projection. Fresh immutable review is `PASS` C0/I0/M0 with 8/8 on LF
  and physical CRLF; mixed, bare-CR, dirty and semantic neighbours refuse.
- [!] Keep profiles `64` and `256`, compatibility profile `32`, broader
  conversion, TypeScript retirement, detached GIR, SLIDE/VOK admission,
  `.gate`, Trametes, production selection and runtime rescue closed.
- [!] Keep the existing 600-second Fungi corpus watchdog and historical
  conversion-slice receipt-scope defects non-green. Do not rewrite dated
  evidence to manufacture a clean phase-close.

### Historical pre-Fungi flow, graph and verification checkpoint - 2026-08-25

- [x] Re-derive the current Galerina -> detached canonical GIR -> SLIDE -> VOK
  route from exact source and fresh structural graphs. Galerina owns semantic
  bytes; SLIDE owns profile planning and physical re-derivation; VOK owns the
  affine lease and terminal receipt; Lyth remains non-authorizing.
- [x] Confirm the current physical-profile state: scalar `1` is the active
  reference; `32`, `64` and `256` are registered but inactive. The adopted
  implementation order remains `1`, then `64`, then `256`, with `32` only an
  explicit admission-time compatibility replan.
- [x] Map future `.fungi` work with Myco positive discovery and the structural
  graph without creating or changing any `.fungi` or `.gate` source. The map is
  in `docs/architecture/galerina-slide-vok-current-flow-2026-08-24.md`.
- [x] Review the built-in assurance shape. `run-phase-close.mjs` consumes one
  governed manifest and runs entries sequentially under one suite lease with
  per-entry deadlines, output caps and explicit receipts. The governed tooling,
  core and exhaustive test commands now also pin package/test concurrency to
  `1`; focused manifest/cadence controls pass 33/33. Do not run independent
  estates concurrently.
- [x] Repair every ordinary compiler regression found by the bounded core run.
  The diagnostic namespace, null ratchet, affine-state and passport controls
  are green. The only remaining compiler failures are the four documented
  Unit 4 Task 2 causal RED controls: two stable discriminators pass and four
  old-route security assertions fail until Task 6 admits the checked scalar
  flow. Do not weaken, exclude or relabel those RED controls as regressions.
- [x] Replay all 100 packages sequentially after repairing the non-Fungi drift:
  99 packages pass; the compiler alone remains 6,701/6,705 because the same four
  admitted Unit 4 causal RED controls still fail. The registered tooling estate
  then passes 592/592 executed tests with 52 intentional skips and zero failures.
- [!] Preserve the owner-selected 130-second limits for compiler twins, kernel
  twins and governance diff. All three pass, but governance diff measured about
  129 seconds on this host, so the one-second margin is a reliability issue and
  must not be described as non-racy.
- [!] The locator-only Codex memory working set is `STALE` on both the Galerina
  repository head and TODO digest. Refresh it only through the governed memory
  update route; do not turn `MEMORY.md` into a task-body warehouse.
- [x] Resolve the detected roadmap drift through its provenance guard. The
  owner inputs, graph/registry outputs and roadmap outputs are committed in
  dependency order; the final repository graph check passes 9/9.
- [x] Close the tracked index estate sequentially: code index and diagnostic
  registry reach a fixed point at 987 codes; unit registry checks 157
  currencies; contract registry checks 3,938 contracts across 2,974 `.fungi`
  files; 296 documentation indexes link 1,992 documents; and the KB index
  checks 1,956 documents.
- [x] Refresh the local Myco discovery cache after the final tracked index
  commit: 9,249 files and zero over-size skips. Keep the exact term count in
  the generated cache receipt rather than this task index. A scoped replay
  confirms current AGENTS checkpoint locators and finds no old `887e5ef`
  locator.
- [X] Refresh the external codebase-memory graph at the current Galerina HEAD.
  The full request was refused before transmission because it would send
  private source-derived content and metadata to an untrusted MCP destination;
  broad graph-refresh authority is not specific approval for that disclosure.
  The existing external graph is bound to older HEAD `426ef71e` and cannot
  support current-head claims. Do not workaround the refusal.
- [!] Re-run the complementary Hypha scanner without persistent state. Its
  self-test passes 58/58; the full scan completes with candidate drift,
  duplicate, kind-gap, dead-export and layer-asymmetry findings. The owning
  checker-wiring audit independently passes all 61 exported checkers (46 direct
  and 15 explicitly allowlisted), so Hypha remains a broad review surface, not
  repository-wide failure or closure evidence.
- [x] Build one reusable typed-view envelope over a supplied `PROJECT` graph:
  HOST `.ts/.mjs` and related host suffixes, FUNGI `.fungi`, and experimental
  GATE `.gate`. The isolated AGENTS implementation checkpoint `7b265e2` fixes
  the three rules in one manifest, keeps node sets disjoint, binds per-view and
  cross-view topology digests, accounts for unclassified rows, and preserves an
  explicit empty GATE view. It creates no competing graphs and grants no
  authority.
- [x] Build the reusable lower-scope graph mechanism outside Galerina without
  touching language source. The isolated AGENTS candidate through documentation
  checkpoint `3ab43f2` validates one complete `PROJECT` receipt, derives a
  digest-bound `WORKSET`, exposes read-only `scan`, `view`, `draw` and `index`
  modes, and derives the fixed typed-view envelope independently of WORKSET
  scope. Fresh independent evidence at implementation checkpoint `7b265e2`
  confirms 37/37 focused, 15/15 embedded and 235/235 complete-tool checks. The
  independent verdict remains `HOLD` for installation because the active skill
  resolves to shared `main`; the doc-only correction is independently clean at
  `3ab43f2`.
- [x] Apply the read-only Git Custody Audit to the current repository and bind
  its provenance questions to the emitted classified snapshot. Exact repair
  `d3718f1` is independently `PASS` with zero Critical and zero Important
  findings, 55/55 focused tests and 236/236 complete-tool tests. The generated
  non-authorizing plan reports one local current-to-main fast-forward proposal,
  five already-contained historical branches and ten owner decisions. It did
  not fetch, merge, delete, publish or change Galerina; Phase 7 still owns the
  future `tools/README.md` reconciliation and remote freshness remains unknown.
- [!] The current exact-head custody snapshot is non-authorizing and remains
  `REVIEW`. The active worktree is clean and ahead of its locally observed
  upstream, but two registered temporary worktrees report large deletion sets:
  4,904 paths (40 staged) in detached security-range tip `77057ef1`, and 4,011
  paths on `codex/fix-secret-scan-ci`. Do not restore, remove, prune, merge or
  publish either worktree without separate live custody and a fetch receipt.
- [!] Prior-session advisory evidence identifies only
  `codex/detached-scalar-phase1` at `354cb7e4` and detached Unit 4 tip
  `a4f42ce4` as earlier live `HOLD` checkpoints with durable branch/document
  locators. Their current liveness still requires live reopening. No verified
  provenance or recovery receipt was found for the other requested diverged
  refs and detached tips, so they remain `UNKNOWN`; advisory context cannot
  authorize merge, retirement, deletion or publication.
- [ ] Materialize the Galerina HOST/FUNGI/GATE manifest and view envelope only
  from a complete exact-head `PROJECT` receipt after the AGENTS candidate has
  independent review, active-skill isolation and integration. The current
  external index is structurally complete but exposes no exact Git-head field,
  so this repository-specific output remains `HOLD`, not inferred evidence.
- [x] The owner reopened only the fixed scalar profile-1 boundary described in
  the 2026-08-27 chapter above. The former Task 6 Step 1 absence is historical;
  the global `.fungi` stop remains closed for every other source or conversion.
- [!] Do not run the Fungi corpus/admission estate as part of this pre-Fungi
  close. Its last bounded attempt exceeded its 600-second envelope, and a new
  run would cross the active stop. Preserve that coverage as `UNKNOWN`, not
  `PASS`, until the boundary is explicitly reopened.

### Unit 4 Task 5 exact-head verification - 2026-08-23

- [X] Independent review of exact HEAD `a1544200` returned `HOLD`: the imported
  protocol module was not content-bound, receipts omitted or misstated material
  evidence, the deadline started after admission/setup, and this section was
  stale. The bounded receipt is recorded in
  `docs/reports/rd-0858-unit4-task5-independent-review-hold-2026-08-23.md`.
- [x] Repair the three implementation roots at local commit `8f76ff45`: pin and
  retain the worker's exact protocol dependency, bind the package graph by
  content, start one deadline before registry verification, and emit truthful
  registry/process-owner/duration/state/exit/missing-evidence fields.
- [x] Replay author gates after the repair: TypeScript typecheck/build and
  native format/check pass; the focused protocol/worker/launcher suite passes
  52/52; the semantic/interpreter/owned-process regression passes 50/50. The
  permanent protocol-digest and timeout receipt controls were RED before the
  repair and GREEN after it.
- [x] Re-prove the stop boundary from Unit 4 start `895fde40`: 37 changed paths,
  zero `.fungi` paths at the source-repair checkpoint; the worker admits only
  `rd0858/unit4/bootstrap-probe` and emits only non-authorizing `REFUSED` or
  `ERROR` evidence.
- [X] Independent review of exact graph checkpoint `918f6259` returned `HOLD`:
  product behavior refused an actual imported-protocol mutation and honored the
  pre-registry deadline, but the permanent test changed registry metadata rather
  than imported bytes and this checkpoint text was stale. The receipt is in
  `docs/reports/rd-0858-unit4-task5-repair-independent-review-hold-2026-08-23.md`.
- [x] Replace the non-discriminating protocol control at local commit `f1c470a2`.
  The permanent test now changes the actual imported protocol bytes and proves
  the injected marker remains absent. A controlled admission-bypass mutation
  made that test fail before the real admission code was restored and the test
  returned GREEN.
- [x] Fresh independent review of exact checkpoint `e55c7b9e` returned `PASS`
  with zero findings. It independently reproduced a discriminating 0/1 RED
  under protocol-admission bypass, then 52/52 GREEN on the unchanged target;
  typecheck/build, Rust checks, 50/50 adjacent regressions, 9/9 graph checks,
  39 changed paths and zero `.fungi` paths also passed. The receipt is in
  `docs/reports/rd-0858-unit4-task5-independent-review-pass-2026-08-23.md`.
- [x] Close Task 5 at the non-authorizing pre-conversion boundary. The launcher
  and worker still admit only the scalar bootstrap probe; this PASS does not
  grant GIR, SLIDE, VOK, production or `.fungi` authority.
- [!] Owner direction on 2026-08-23 authorizes continuing the remaining
  non-`.fungi` prerequisites until `.fungi` authoring or conversion is the next
  action. Execute those tasks sequentially and stop before creating, editing,
  building or admitting any `.fungi` file.
- [x] Complete Unit 4 Task 2 at test-only commit `dd7a17c0` and exact graph
  checkpoint `e093d484`: two stable discriminators pass and the four named
  old-route security assertions fail exactly as intended. Independent review
  returns `PASS` with zero findings; the receipt is in
  `docs/reports/rd-0858-unit4-task2-independent-review-pass-2026-08-23.md`.
- [x] Preserve the historical Task 6 Step 1 `HOLD`: that exact graph and
  registry contained no owner-admitted fixed checked scalar-flow artifact.
  The 2026-08-27 scalar chapter above supersedes only that absence. Evidence is in
  `docs/reports/rd-0858-unit4-task6-admitted-flow-gate-hold-2026-08-23.md`.
- [!] Tasks 6-7 are now implemented on the scalar feature branch; Task 8 exact
  graph/review/integration closure remains open. No other `.fungi` boundary is
  opened by this progress.

### Chapter close and process-root gate - 2026-08-22

- [x] Create and verify a complete Git bundle of the Codex memory index at
  `~/.codex/backups/memory/codex-memories-20260822T083626Z.bundle`.
  The bundle resolves `master` and `HEAD` to memory commit `a712d95c` and has
  SHA-256 `AA1D31D123B0126BE479745D26591C4793F4D193EF4ABCEA2A69D82411792417`.
  This is recovery evidence only; `MEMORY.md` remains a locator index, not a
  content warehouse.
- [!] Keep memory health fail-closed. The flat frontmatter-store preflight is
  not authoritative for the hierarchical Codex corpus because it classifies
  generated top-level support files as governed memory nodes. The locator-only
  working-set route now resolves the Galerina owner but returns `STALE` for the
  repository head and TODO digest. Refresh it only through the governed memory
  update route; do not hand-edit generated `MEMORY.md` to hide either state.
- [x] Record the approved RD-0858 Unit 4 process-root design and its independent
  architecture review. The design gate is closed; it does not prove an
  implementation, a trusted process root, or an admitted execution route.
- [x] The Unit 4 Task 5 pre-conversion checkpoint is independently `PASS` at
  exact target `e55c7b9e`; its launcher, worker, package identity, deadline and
  permanent hostile-protocol controls have current evidence. Later tasks retain
  their own gates and cannot inherit this verdict.
- [!] Keep the separate Agent Operations prompt-span classifier under its own
  repository custody and immutable review. Its graph or green counts are not
  Galerina evidence, and no in-progress candidate can reopen conversion.
- [ ] Preserve the global `.fungi` stop while completing only the remaining
  non-`.fungi` prerequisites. No `.fungi` authoring, TypeScript-to-Fungi
  conversion, GIR authority, SLIDE admission or VOK lease is authorized by this
  chapter-close record.

### Requirement blocks pre-conversion stop - 2026-08-20

- [x] Record owner-supplied requirement/require blocks as private RD-0858,
  `SOURCE-CHECKED` and `HOLD`. The useful capability is adopted for design;
  the proposed Bool-only syntax, inferred early return and omitted-check safety
  claims are not implementation authority.
- [ ] Stop every new `.fungi` authoring or source-to-Fungi conversion before it
  starts. The only exceptions are controlled-red fixtures, work required to
  implement and admit RD-0858, and maintenance that creates or converts no
  Fungi behavior. Unknown, missing, stale or ambiguous admission evidence is a
  refusal.
- [x] Settle the first-version language contract: exact Bool/Verdict lifting,
  K3 conjunction, source-order evaluation, explicit `DENY` and `UNKNOWN`
  handling, taint/validator rules, failure redaction and finite work bounds.
- [x] Complete RD-0858 delivery unit 1 at evidence commit `be4a0a36`:
  reserve only `requirement`/`require`, export the twelve-code owner family,
  parse bounded requirement expressions and exhaustive require statements,
  keep only `001`/`005`/`006`/`008` live, and pass 116/116 parser controls,
  exact-head graphs and both independent plus model-diverse review. This is
  parser/AST evidence only; it grants no type, runtime, GIR, SLIDE, VOK or
  conversion authority.
- [x] Complete RD-0858 delivery unit 2 at evidence commit `f2d40ee8`:
  require exact Bool/Verdict constraint and subject types, implement the closed
  numeric K3 minimum fold without post-DENY short-circuiting, and prove both
  handlers structurally terminal before guarded continuation. The proportional
  matrix passes 227/227; the canonical graph passes at 13,266 nodes / 13,177
  edges with zero violations; the exact external graph at `f2d40ee8` contains
  63,874 nodes / 163,171 edges with expected counts equal; and independent plus
  model-diverse review both return PASS. Only `002`/`007`/`009` become live in
  this unit. Effect, taint, interpreter, runtime, GIR, SLIDE, VOK, admission,
  production and `.fungi` conversion authority remain `HOLD`.
- [x] Complete RD-0858 delivery unit 3 at implementation commit `7c91ad19`
  and reviewed evidence fixed point `997fa8df`: admit only a frozen exact
  validator registry, prove bounded transitive EffectFree constraint closure,
  bind taint/value-state checks to one immutable AST, FlowMeta and authority
  snapshot, and keep hostile or ambiguous evidence fail-closed. The current
  exact-head matrix passes 690/690 across 158 suites with zero skips; diagnostic
  ownership passes 470/470 names; the external graph is exact at 64,143 nodes
  and 164,126 edges; and independent plus model-diverse reviews return PASS.
  Only `003`, `004` and `010` become live in this unit. Governance,
  interpreter, checked snapshot, GIR, SLIDE, VOK, admission, production and
  `.fungi` conversion authority remain `HOLD`; `011` and `012` stay reserved.
  The mandatory Grok chapter-close gate is now satisfied: attempt 1 was
  preserved as the non-authorizing refusal RD-0859; attempt 2 is independently
  reproduced and adjudicated `PASS` in private RD-0860. Grok did not rerun the
  historical 690/690 matrix and grants no downstream authority.
- [x] Preserve the historical Unit 4 process-root `HOLD`. The
  TypeScript differential interpreter is green at source commit `fd90d7ea`
  and exact graph/index head `1f7fc227`: focused controls pass 37/37, the
  nine-file matrix passes 335/335, roadmap generation passes 4/4 and the
  repository graph check passes 9/9; the exact external graph contains 64,170
  nodes and 164,256 edges with expected counts equal. Model-diverse review
  passes ordinary post-bootstrap inputs, but independent review reproduces
  four fresh-process pre-bootstrap Node-root poisonings that restore the
  visible built-ins before execution and still reach guarded `ALLOW`. Treat
  this as a process-root trust-boundary defect, not another scalar JavaScript
  patch. Grok independently supports the architecture `HOLD`, but finds a
  sealed native bootstrap only plausible—not proven uniquely minimal against
  freeze-and-refuse or clean-worker isolation. The owner-approved comparative
  design is now recorded in
  `docs/superpowers/specs/2026-08-21-rd-0858-unit4-process-root-boundary-design.md`.
  It selects a native admitted launcher plus one single-use clean worker, fixed
  runtime/package identities, bounded canonical input/output and a
  non-authorizing refusal receipt. Independent review at exact clean HEAD
  `6f1726f3` returned `PASS` after matching the refreshed structural graph at
  64,197 nodes and 164,284 edges and finding no material architecture defect.
  The design gate is closed; implementation may now begin RED-first under its
  recorded stop conditions. Interpreter, checked snapshot, GIR,
  SLIDE, VOK, admission, production and `.fungi` conversion authority remain
  `HOLD`; `011` and `012` remain reserved.
- [x] Preserve the earlier pre-conversion Tasks 1-5 checkpoint
  locally through repair commit `cf768e90`. Exact review found that `c667f00b`
  read `WorkerReady` but disclosed the request before validating that frame. A
  pinned hostile worker made the control RED at 23/24 with marker `received` and
  `WORKER_PIPE_READ`; `cf768e90` moves validation ahead of the write and turns
  the unchanged control green. Fresh exact-commit author evidence is
  typecheck/build/native PASS, focused 38/38 and Unit 4 regression 88/88. The
  external graph is exact at 64,688 nodes and 166,994 edges with zero skipped
  files; Myco indexes 9,134 files and resolves the new verifier seam; Hypha
  self-tests 58/58 while preserving its unreachable-upstream provenance check
  as SKIPPED. No `.fungi` path changed from Unit 4 start `895fde40`. The audit
  map is still DRAFT at digest `46e6d2ba`; exact-head independent implementation
  review remains pending, Tasks 6-8 stay locked, and the conversion stop remains
  in force. The AGENTS bounded scanner reports zero findings in the changed
  JavaScript paths but 418 historical findings across the wider `scripts` tree,
  so it is not repository-wide closure evidence.
- [ ] Implement one complete route through lexer, parser/AST, type, effect,
  taint/value-state, governance, interpreter, checked snapshot, detached GIR,
  canonicalization, SLIDE re-derivation and VOK admission. Parser-only,
  interpreter-only or WAT fallback evidence is not completion.
- [ ] Plant same-axis hostile controls for missing constraints and handlers,
  coercion, taint/sanitizer spoofing, hidden effects, empty blocks, work
  ceilings, fallback re-entry and source/GIR/physical/receipt mutation.
- [ ] Keep the canonical Fungi authoring and TypeScript-conversion skills on the
  same fail-closed stop, and require an approved audit pre-manifest before any
  implementation or admission suite runs.
- [ ] Reopen conversion only through a later source-checked RD/TODO decision
  bound to the exact implementation HEAD, fresh indexes, independent review
  and complete checked-snapshot/GIR/SLIDE/VOK receipts. RD-0858 alone cannot
  reopen conversion.

### Public devtool ownership and bounded execution - 2026-08-19

- [x] Confirm standalone Hypha, Myco and TriRegex repositories as the public
  source owners. Galerina packages are adapters or explicit snapshots; they do
  not silently become the source of shared upstream code.
- [x] Add finite child-process deadlines to the public Myco test runner and
  child-based regressions, mirror the same harness protection in
  `@galerina/tools-myco`, and bound the Galerina Hypha adapter's spawned tests.
  Focused owner/package tests are current evidence only; they grant no Fungi or
  production authority.
- [x] Replace the Myco mirror prose with a machine-readable partial-fork
  declaration and a bounded public-source-owner audit. The live audit resolves
  the pinned public commit and reproduces exactly 12 identical files, four
  divergent files, zero missing files and one Galerina-local source file; a
  controlled growth vector turns the audit red.
- [ ] Reconcile the existing Myco partial-fork debt before another vendor
  refresh. The recorded snapshot has 12 of 16 exact source files; four files
  differ and `src/query/links.ts` is Galerina-local. Upstream or explicitly
  retain each difference rather than overwriting either owner.
- [ ] Extend the bounded-execution instrument beyond direct Node child/fetch
  syntax only when a concrete owner boundary requires it: wrapper/namespace
  variants, worker-thread and non-fetch network clients, streamed-output
  outcome identity, child-tree termination, queue/concurrency refusal and
  stale-lock expiry need their own controlled-red evidence rather than a
  scanner claim. A model-diverse review returned HOLD on these wider claims;
  locally reproduced direct-call and provenance evidence remains valid.
- [ ] Bind independent Codex and model-diverse review receipts to the exact
  shared-tooling/public-owner diffs, then make separate local commits in each
  owning repository. Do not push.
- [ ] Refresh each affected code graph after its commit and require matching
  indexed build points before making current absence or call-chain claims.

### Detached scalar implementation route - 2026-08-17

- [x] Retain private RD-0855 as the current architecture decision: one
  widthless semantic Trit domain, scalar/64/256 physical profiles, 32 only as
  a compatibility fallback, owner-local storage and typed reference-only
  transfers.
- [x] Record the already-landed sibling subchain without promoting it to an
  end-to-end result: SLIDE Tasks 7-9 and 11 exist at `ebcbd05`; Lyth Task 10
  exists at `f106172` and remains non-authorizing. VOK authority remains the
  SLIDE-owned lease/admission/terminal-receipt boundary rather than a separate
  ordinary compute stage.
- [x] Decompose the remaining pre-coding work into three executable plans:
  `docs/superpowers/plans/2026-08-17-galerina-detached-authority-detectors.md`,
  `docs/superpowers/plans/2026-08-17-galerina-checked-snapshot-detached-gir.md`
  and
  `docs/superpowers/plans/2026-08-17-galerina-slide-lyth-vok-scalar-chain-integration.md`.
- [ ] Execute the detached-authority detector plan first. Its planted red
  controls must catch AST/TypeScript, WAT/Wasm, Tower/Tri/Hypha and unresolved
  re-entry before either audit is registered as a gate.
- [ ] Implement Galerina Tasks 1-6 through the checked-snapshot/detached-GIR
  plan. `emitGIR(ast, ...)`, the AST interpreter and WAT remain retained
  bootstrap/differential routes, never fallback authority for detached mode.
- [ ] Execute the fresh-process scalar integration plan and then close master
  Task 12. Prove one complete source-to-VOK receipt chain plus a seeded mutation
  refusal at every transfer; retain Tower Citizen, Tri-Pipe and Tri-Fuse at
  their existing bounded roles without making them mandatory pilot workload.
- [ ] Keep Tasks 13-15 and renewed bulk TypeScript-to-Fungi conversion paused
  until the preceding chain is green. The ten-source sandbox pilot keeps its
  TypeScript inputs, logs refusals and applies duplicate/shadow and commit-shape
  controls; no report-only conversion cycle is permitted.
- [ ] Restore fresh, independently readable graph build points before making
  an absence or current-call-chain claim. The KB RD query currently returns
  RD-0855 as `STALE/AMBIGUOUS`; codebase-memory freshness and the hierarchical
  Codex-memory owner remain `UNKNOWN` until their owning indexes are refreshed.
- [x] Move shared skills and generic tools to the sibling `AGENTS/skills` and
  `AGENTS/tools` collection, repoint the active skill junctions and run the
  isolation/tool self-checks. This relocation changes discovery only and grants
  no Galerina build, conversion or publication authority.

### RD-0855 Galerina/SLIDE/VOK architecture reset - 2026-08-15

- [x] Adopt one widthless semantic Trit domain with physical execution profiles
  **1, 64 and 256**. Treat 32 as a compatibility fallback and 128/512/adaptive
  widths as measurement-only experiments; there is no universal "256-bit
  Trit" type.
- [ ] Pause renewed bulk TypeScript-to-Fungi conversion until the immutable
  checked-module snapshot, detached source-to-GIR handoff, independent scalar
  SLIDE re-import and VOK receipt chain are specified and pass hostile controls.
- [ ] Wire the standing red-capable instruments into the renewed route: brand
  and JavaScript-seam erasure, NaN-passable guards, MAC framing, mutation,
  sentinel, acceptance-pack and paper-standard checks.
- [ ] Establish scalar as the reference physical profile, then admit 64 and
  finally 256. A fallback is admission-time replanning with a new plan identity,
  never an unrecorded runtime rescue or semantic reinterpretation.
  - [HOLD] 2026-10-06 proposal, owner decision pending: coordinate the RD-0855
    admission-fallback rows in `galerina-core-compute`, `galerina-tri-pipe`,
    `galerina-core-compiler` and `galerina-core-runtime` TODOs and the SLIDE
    reference-candidate and VOK rows. A failed attempt keeps its typed refusal.
    A separate alternative plan is allowed only for authenticated candidate-local
    unavailability or incompatibility, under the unchanged admitted task policy
    and with no prior effect, with its own SLIDE admission and a fresh VOK
    decision, lease and receipt. DENY, revocation, invalid evidence, unknown
    outcome, partial effects and cleanup failure never become retry permission;
    post-effect or uncertain-outcome retry is excluded. Tri-Pipe stays
    proposal-only; no TypeScript/AST/WAT rescue. Owner decided 2026-10-06
    (Phillip, 16:52 BST correction; supersedes the 15:21 "K3 or binary"
    wording), three-tier fallback order: (1) run at the requested trit-width
    profile (1/8/16/32/64/256 etc.); (2) only if that width cannot run, fall
    back to standard Galerina Trit (K3) logic; (3) only if Trit cannot be
    processed at all, fall back to binary implementing the same task semantics,
    with K3 still deciding permission (no different two-valued algorithm, no
    semantic degradation). Each step down is a separate, independently admitted
    attempt under the rules above. Task-policy issuer, coordinator
    package and retry budget are open; unresolved = HOLD. Src: RD-0855 (private;
    ID+line only) L23-31, L192-200, L335-351, L365-374, L488;
    `codex-rd0855-fallback-astra-20261006-answer-01`;
    `galerina2-rd0855-astra-fallback-20261006`.
- [ ] Resume the sandbox converter only in ten-source trials. Keep every `.ts`
  input, log refusals, and run duplicate/shadow checks on every proposed output.
  Normal conversion commits require at least 40 unique new or updated real
  `.fungi` files (expected 50) and at most one report delta; a report-only streak
  of two is a hard refusal. The sole exception is final closure bookkeeping.
- [ ] Reconcile the Galerina source handoff, SLIDE profile registry and VOK
  evidence schema against private RD-0855 before reopening bulk conversion.
- [x] Supersede the flat-memory repair instruction with the 2026-08-17 owner
  ruling: the hierarchical Codex memory corpus is not rewritten to satisfy a
  flat frontmatter-store preflight. Use its owning locator-index surface when
  available; until then freshness is `UNKNOWN`, while the schema-mismatch
  refusal remains useful evidence that the wrong instrument did not fail open.
- [x] Close the graph-all refusals at the reviewed implementation head
  `916834c0`: commit `d418af3d` declares all 52 package orphans as loaded assets
  with zero removals or duplicate entries, and `916834c0` publishes the semantic
  outputs only after that clean source commit. Fresh independent evidence passes
  graph-all **7/7**, package graph **100 packages / 201 outputs**, semantic graph
  **3/3**, strict and runtime checks for all four scalar candidates, Golden
  **11/11** plus **11/11** vectors, and full-corpus duplicate/alpha-shadow/
  case-shadow controls. The candidates remain non-authorizing and retain their
  TypeScript oracles; no production, conversion-retirement or push authority
  follows.
- [x] Obtain an independently readable codebase-memory build point for the
  reviewed implementation: `indexed_head_sha` is exactly `916834c059498b90c80bc47437bf5da7f8be7e3f`,
  with **63,763/63,763 nodes** and **160,803/160,803 edges**, plus a bounded
  `unpackFlags` symbol probe. Myco remains locator-only rather than a substitute
  for graph provenance. Refresh the external graph again after this closure
  record is committed before making a new current absence or call-chain claim.

### Forty-file primitive Fungi batch - 2026-08-14

- [x] Replace report-only progress with 40 new, one-flow `.fungi` primitive
  twins in an owner-approved governed overlay; do not edit mirrored Myco source.
- [x] Bind every candidate to its exact live TypeScript literal and pass parse,
  effects, GIR and interpreter parity (**2/2**).
- [x] Compile, publish and independently re-admit 40 physical `.slide` exports;
  VOK-verify typed results and reject source/artifact/receipt mutation (**1/1**).
- [x] Guard every added or modified conversion receipt with at least 40 newly
  added `.fungi` files (expected 50), with at most one explicit final report-only
  bookkeeping commit and a hard refusal at streak 2.
- [x] Run the focused package/tooling/receipt matrix and inspect the exact staged
  commit diff.
- [x] Commit this code-bearing batch once. Do not push. Reserve the sole
  report-only exception for final closure bookkeeping.

### Slices 998-1047 Tower transport, Tri-Pipe and TriRegex - 2026-08-14

- [x] Freeze 50 case-sensitive source-order scopes: 14 erased declarations, 33
  blocked runtime scopes and three primitive integer candidates.
- [x] Retain all prior TPL Slices103-134 and 993-997 with no duplicate credit;
  class receipts are identity/prototype only and named locals remain distinct.
- [x] Author 50 blocker/candidate-specific receipts with exact exits, hostile
  vectors, source/test pins and one common evidence manifest.
- [x] Run fresh no-emit typechecks and focused suites: Tower **515/515**,
  Tri-Pipe **24/24**, TriRegex **34/34**, and governed receipt audit **987/987**;
  keep results regression/shape evidence only.
- [x] Complete a separate evidence-first verification review; no unresolved
  Critical or Important discrepancy remains.
- [x] Commit authored evidence separately at `7f938b61`; publish registered
  owners by provenance layer through `431e297b`, pass the hermetic owner
  contract **19/19**, and pass the bounded close matrix: queue **1,490/1,490**,
  package **100/201**, project **5/5**, graph **10,819 nodes / 10,667 edges /
  zero violations**, semantic **3/3** with **977** tests, source inventory
  **149**, code index **975**, receipts **987/987**, Golden **11/11**,
  canonical **7/7 = 9,612**, and both leak audits clean.
- [x] Refresh Myco at clean closure head `baab4221` to **6,665 files / 84,362
  terms** with one exact, untruncated Slice-1047 `D` hit; rebuild
  codebase-memory at the same exact head to **61,761 nodes / 148,287 edges**
  against **61,545 / 148,122** expected, with the same exact source hit. Retain
  the exact-head repeat after this final record commit.
- [x] Preserve repository-wide closure as `UNKNOWN`; do not infer physical,
  production, release, signing, push or retirement authority.

### Slices 948-997 substrate, snapshot, governance and Tower runtime - 2026-08-14

- [x] Freeze 50 unique source-order scopes: 12 erased declarations, 32 blocked
  runtime scopes and six primitive candidates.
- [x] Retain prior Slice-91 `effectiveVerdict`, Slices90/92-102 governance and
  Slices103/123-129 TPL credits with no duplicate ordinal.
- [x] Author 50 blocker/candidate-specific receipts with exact exits, hostile
  vectors, source/test pins and one common evidence manifest.
- [x] Run fresh Tower no-emit typecheck, **515/515** Tower tests and the
  governed receipt audit at **937/937**; keep all results regression/shape
  evidence only.
- [x] Reconcile three independent read-only reviews and correct every Critical
  or Important discrepancy; all bounded rechecks pass.
- [x] Commit authored evidence separately at `f19ece7c`; retain the focused
  private-link fixture repair at `b19ae0c3` with Myco typecheck and **110/110**
  tests.
- [x] Publish registered owners in separate provenance layers through
  `635253dc`; pass the hermetic owner contract **19/19** and bounded close
  matrix with queue **1,490/1,490**, package **100/201**, project **5/5**,
  graph **10,768 nodes / 10,617 edges / zero violations**, semantic **3/3**
  with **977** tests, source inventory **149**, code index **975**, receipts
  **937/937**, Golden **11/11**, canonical **7/7**, and both leak audits clean.
- [x] Refresh Myco to **6,614 files / 84,287 terms** with a complete bounded
  five-hit `TRITS_PER_I32` query, and force a full codebase-memory rebuild at
  clean closure head `94487cb9`: **61,545/61,545 nodes / 148,122/148,122
  edges**, exact indexed HEAD and an untruncated Slice-997 source snippet.
  Retain the exact-head repeat after this final record commit.
- [x] Preserve repository-wide closure as `UNKNOWN`; do not infer physical,
  production, release, signing, push or retirement authority.

### Slices 898-947 Tower verifier, snapshot and substrate - 2026-08-14

- [x] Freeze 50 unique source-order scopes: 15 erased declarations, 33 blocked
  runtime scopes and two primitive String leaf candidates.
- [x] Retain Slices 894-897 and future Slice-91 `effectiveVerdict` credit with
  no duplicate receipt or ordinal.
- [x] Adjudicate registry public verification, snapshot key custody, substrate
  erasure/admission and the substrate-model prefix through `NoisyLane`.
- [x] Update both private Fungi skills for returned mutable-state closure
  identity at translation `13c070f` and authoring `c4b10ae`; both remain
  private and unpushed and pass red/green pressure tests.
- [x] Author 50 blocker/candidate-specific receipts with exact exits, hostile
  vectors, source/test pins and one common evidence manifest.
- [x] Run fresh Tower no-emit typecheck, **515/515** Tower tests and the
  governed receipt audit at **887/887**; these remain regression/shape evidence.
- [x] Reconcile three independent read-only reviews; all bounded re-reviews pass
  after correcting skill provenance, class/constructor credit boundaries and
  the `fnv1a` / `NO_NEIGHBORS` threadability split.
- [x] Commit authored evidence separately at `32e55d5d`, publish all registered
  owners in separate provenance layers and pass both the hermetic owner contract
  and bounded close matrix **19/19**: queue **1,490/1,490**, package **100/201**,
  project **5/5**, graph **10,714 nodes / 10,564 edges / zero violations**,
  semantic **3/3** with **977** tests, source inventory **149**, code index
  **975**, receipts **887/887**, Golden **11/11**, canonical **7/7**, and both
  leak audits at zero.
- [x] Refresh Myco to **6,563 files / 84,218 terms** with bounded `NoisyLane`
  readback and force a full code-graph rebuild at clean head `66b42b54`:
  **61,370/61,370 nodes / 152,391/152,391 edges**, exact indexed HEAD and one
  untruncated `NoisyLane` class. Retain the exact-head repeat after the final
  record/owner commit; repository-wide closure remains `UNKNOWN`.

### Slices 848-897 Tower precision, quorum and registry - 2026-08-14

- [x] Freeze 50 unique source-order scopes: 15 erased declarations, 32 blocked
  runtime scopes and three primitive leaf candidates.
- [x] Retain prior Slice-77 `quorum.ts#isValidVote` credit with no duplicate
  receipt or ordinal.
- [x] Adjudicate precision routing, vote-array quorum, registry checkpoint/key
  rotation and the registry public-verifier prefix against exact source bytes.
- [x] Author 50 blocker/candidate-specific receipts with exact exits, hostile
  vectors, source/test pins and one common evidence manifest.
- [x] Run fresh Tower no-emit typecheck, **515/515** tests and the governed
  receipt audit at **837/837**.
- [x] Reconcile three independent reviews; all bounded re-reviews pass after
  tightening live-table freeze/copy authority, JavaScript `null` to Fungi
  `Option` mapping, and arbitrary signature-String parity.
- [x] Commit authored evidence separately at `1993f4f9`.
- [x] Publish all 19 registered owners to fixed point in separate layers
  (`c3108109`, `cd0e4c6`, `69de8822`) and pass the hermetic owner contract
  **19/19**.
- [x] Pass the bounded close matrix **19/19**: graph integrity is **10,663
  nodes / 10,513 edges / zero violations**, canonical test counts are **9,612**,
  receipt audit is **837/837**, and both leak audits are clean.
- [x] Refresh Myco to **6,512 files / 84,165 terms** with one-file bounded,
  untruncated `RegistryPublicVerifier` evidence, and force a full code-graph
  rebuild with exact **61,109/61,109 nodes** and **147,763/147,763 edges** plus
  the exact five-line Slice-897 type source. Repeat both readbacks at the final
  closure-record commit before handoff.

### Slices 798-847 Tower partial return, photonic, plugins and precision - 2026-08-14

- [x] Freeze 50 unique source-order scopes after retaining prior Slice-797
  `Masked` credit: 12 erased declarations, 33 blocked runtime scopes and five
  bounded primitive leaf candidates.
- [x] Adjudicate partial-return guards/folds, photonic signing/admission, plugin
  manifest/sandbox borders and the precision-strategy prefix through
  `RoutingContext` against exact source semantics.
- [x] Update both private Fungi skills with locale-stable canonical signed-byte
  rules at translation `24b414c` and authoring `ff1a093`; both remain private
  and unpushed.
- [x] Author 50 receipt-local blocker/candidate exits, vectors, threadability,
  source/test pins and the common evidence manifest.
- [x] Run fresh Tower typecheck, **515/515** tests and the governed receipt
  audit at **787/787**.
- [x] Reconcile three independent reviews; all bounded re-reviews pass after
  correcting receipt-local skill dispositions.
- [x] Commit authored evidence at `f2626610`, publish the registered owners in
  three provenance layers through `b011a2fb`, and pass both the hermetic
  generator contract and bounded close matrix **19/19**. Graph integrity is
  **10,612 nodes / 10,462 edges / zero violations**; canonical tests remain
  **9,612**; both leak audits are clean.
- [x] Record the settled owner checkpoint at `e8afd72c` and refresh both
  indexes: Myco reports **6,461 files / 84,105 terms** with a complete bounded
  17-hit `RoutingContext` query; codebase-memory reports **60,722/60,722 nodes /
  152,367/152,367 edges**, exact indexed HEAD and one untruncated
  `RoutingContext` interface. A final post-record exact-head refresh is retained
  in handoff.

### Slices 748-797 Tower key rotation and lease - 2026-08-14

- [x] Freeze 50 unique source-order scopes after refusing the prior Slice-47
  `isWellFormedCommit` credit: 14 erased declarations and 36 blocked runtime
  scopes; no candidate, supersession or retirement authority.
- [x] Adjudicate exact crypto/TypedArray/JSON, live ring state, callback/K3
  folds, phase lifecycle, lease borders and partial-return declaration.
- [x] Author 50 receipt-local blocker/exit/vector records and run fresh Tower
  typecheck plus **515/515** tests and the receipt audit at **737/737**.
- [x] Reconcile three independent read-only reviews with final PASS after
  correcting exact phase precedence, the `Masked` public contract and one
  durable blocker spelling.
- [x] Commit authored evidence at `7e5e88be` plus normalized receipts at
  `238260c6`; fix the migrated KB registry lookup at `d4ac4ec8`; publish the
  owner layers at `a050db6a`, `24813403` and `a3729533`; pass both registered
  owner checks and the bounded close matrix **19/19**.
- [x] Record the closure layer at `27dcc5b0` and refresh both indexes: Myco
  **6,410 files / 84,038 terms** with a complete 11-hit `Masked` query;
  codebase-memory **27,031/27,031 nodes / 63,873/63,873 edges** at the exact
  indexed HEAD with one untruncated `Masked` symbol. Final post-record refresh
  is retained in the handoff. Repository-wide closure remains `UNKNOWN`.

### Slices 698-747 Tower cached policy, TPL enforcement and hybrid engine - 2026-08-14

- [x] Freeze 50 unique source-order scopes after refusing bridge re-export and
  earlier key-rotation duplicate credit: 14 erased declarations, 34 blocked
  runtime scopes and two bounded integer leaf candidates.
- [x] Adjudicate the process-wide GateCache singleton, TPL policy/enforcer,
  complete HybridInferenceEngine surface and key-rotation prefix through
  `isWeakRingKey` against exact callers, hostile vectors and physical evidence.
- [x] Author 50 receipt-local blocker/exit/vector records and run fresh Tower
  typecheck plus **515/515** tests and the receipt audit at **687/687**.
- [x] Update the private translation skill at `0eba471` and authoring skill at
  `5c28fea` with exact one-shot asynchronous-verification and live TypedArray /
  DataView ingress rules; both remain private and unpushed.
- [x] Reconcile three independent read-only reviews with final PASS after
  correcting async/live-view threadability and making every exit plus the
  range/caller/test/asset manifest receipt-exact.
- [x] Commit authored evidence separately at `fb524a5a`, publish all 19
  registered owners, pass the hermetic generator contract **19/19**, and close
  the bounded matrix at queue **1,490/1,490**, package **100/201**, project
  **5/5**, graph **10,510 nodes / 10,361 edges / zero violations**, semantic
  **3/3** with **977** tests, source inventory **149**, code index **975**,
  receipts **687/687**, Golden **11/11**, canonical **7/7**, and both leak
  audits at zero.
- [x] Commit the closure roadmap at `ee8bcdea0b4619ff7d99de9cff51595251626204`
  and refresh both indexes: Myco reports **6,359 files / 83,973 terms** with a
  complete bounded `isWeakRingKey` readback; codebase-memory reports **60,461
  nodes / 147,260 edges**, exact indexed HEAD, and one untruncated
  `isWeakRingKey` symbol. A final post-record re-index is retained in handoff.
  Repository-wide closure remains `UNKNOWN`.

### Slices 648-697 Tower epistemic state and GateCache - 2026-08-14

- [x] Freeze 50 unique source-order scopes: all 42 epistemic type-state
  declarations/runtime values and the first eight GateCache scopes. Exact
  arithmetic is 18 erased declarations plus 32 blocked runtime scopes; no
  candidate, supersession, consumer switch or retirement authority exists.
- [x] Update both private skills at translation `e7b3af1` and authoring
  `9c74a47`: closed runtime modes and callback Verdict minting are mandatory,
  and memoized keys/authority values must derive from one immutable snapshot
  without alias-mutable cache poisoning; selector/callback evaluation order is
  preserved unless an owner approves a versioned change.
- [ ] Replace caller-mintable Trust/PROVEN and declassification entrypoints with
  provenance-bound Hallmarks, verifier/declassifier capabilities and
  same-snapshot immutable receipts.
- [ ] Decode enforcement modes and callback outputs through exact closed unions;
  preserve callback order, failure and partial effects, and prove that each
  OR-clause independently suffices to authorize.
- [ ] Replace active JSON cache canonicalization with injective typed bytes,
  derive key plus CompiledPolicy from one admitted snapshot, bound cache growth,
  and prevent returned Set/object aliases from poisoning later hits.
- [x] Run fresh Tower typecheck plus **515/515** tests and the receipt gate at
  **637/637** governed receipts.
- [x] Commit the authored 50-receipt evidence separately.
- [x] Reconcile three independent read-only reviews with final PASS.
- [x] Publish all 19 registered owners, pass the hermetic generator-contract
  matrix **19/19**, and refresh the bounded graph/owner outputs: queue
  **1,490/1,490**, package **100/201**, project **5/5**, KB **4/4**, graph
  **10,459 nodes / 10,311 edges / zero violations**, semantic **3/3**, source
  inventory **149**, code index **975**, receipts **637/637**, Golden **11/11**
  and canonical **7/7**. Final leak readback remains part of the clean-head
  matrix; repository-wide closure is not inferred.
- [x] Refresh Myco and codebase-memory at exact clean head
  `17996b1145cc42067ec76332685b986ca741754f`: Myco reports **6,308 files /
  83,905 terms** and a complete bounded `policyCacheKey` readback;
  codebase-memory reports **27,031 nodes / 63,873 edges**, exact indexed HEAD
  and `stale:false`. Repository closure stays `UNKNOWN`.

### Slices 598-647 Myco links and Tower authority borders - 2026-08-14

- [x] Account 50 unique scopes after refusing prior Slice 76, 135-160
  duplicate credit: 14 erased declarations, 31 blocked runtime scopes and five
  primitive policy-bit candidates. No placeholder Fungi, consumer switch or
  retirement was created.
- [x] Prove fresh Myco typecheck and **105/105** source-driven tests plus Tower
  typecheck and **515/515** existing tests; retain physical and repository-wide
  authority as absent/`UNKNOWN`.
- [x] Update both private skills at translation `a313867` and authoring
  `844376b`: heuristic classification never authorizes structured-document
  repair without exact occurrence/preimage identity, atomic no-follow
  publication and typed partial-commit recovery evidence.
- [ ] Replace Myco's regex-only Markdown scan and heuristic mutation path with
  governed upstream/overlay custody, typed filesystem coverage, immutable
  preimages, exact grammar and atomic publication; keep terminal/JSON output
  machine-readable and control-safe.
- [ ] Split caller AI proposals from core authority; return verified immutable
  capability-grant receipts; prevent active CompiledPolicy alias mutation and
  preserve exact failures/ordering.
- [ ] Close inherited registry/fake-scope authority, freeze or replace the
  dead-zone default singleton, and validate bounded callback/readings plus exact
  typed trap identity.
- [x] Complete three independent reviews, commit authored evidence separately,
  publish all registered owners/graphs, and pass the bounded matrix **19/19**:
  queue **1,490/1,490**, package **100/201**, project **5/5**, KB **4/4**,
  graph **10,408 nodes / 10,258 edges / zero violations**, semantic **3/3**,
  source inventory **149**, code index **975**, receipts **587/587**, Golden
  **11/11**, canonical **7/7**, and both leak audits at zero.
- [x] Commit the final owner/provenance build point and prove Myco plus
  codebase-memory exact at clean Slice-647 HEAD
  `e0ba95f789837672e3225e044d5a95e39e18ddc0`; repository closure remains
  `UNKNOWN` and Slice 648 is active.

### Slices 548-597 Myco search, tests and Tower evidence - 2026-08-13

- [x] Account 50 unique scopes: seven erased declarations, 41 blocked
  executable scopes and two mirror-held primitive candidates. No placeholder
  Fungi, consumer switch or retirement was created.
- [x] Prove fresh Myco typecheck and **80/80** tests plus Tower typecheck and
  **515/515** existing tests; retain physical and repository-wide authority as
  absent/`UNKNOWN`.
- [x] Update both private skills at translation `7383e52` and authoring
  `44f2485`: bind versioned ECMAScript/Unicode normalization and case mapping,
  one-sided regex screening, route-complete budgets and separate trusted authority.
- [ ] Repair typed filesystem results, runtime numeric admission, the
  single-file filename-regex budget, worker asset/schema/lifecycle custody and
  current-upstream `contentSkip` drift.
- [ ] Correct accent-folding documentation, clean leaked test fixtures, adopt
  byte-safe Git paths, and bind Tower artifacts, correctness and timing units.
- [ ] Split untrusted `AiActionProposal` data from provenance-bound core
  authority with forged, mismatch and replay negatives.
- [x] Complete three reviews and commit authored evidence; all re-reviews pass.
- [x] Republish all owners and the bounded close matrix at the clean committed
  Slice-597 boundary.
- [x] Commit the Slice-597 provenance build point and prove both indexes exact at
  `674aad9d956acc67eafceb5497cf97c7a0ab96ec`; repository closure remains
  `UNKNOWN` and Slice 598 is active.

### Slices 498-547 Myco persistence, ingest, output and regex - 2026-08-13

- [x] Account 50 unique scopes: 13 erased declarations, 32 blocked runtime
  scopes and five mirror-held candidates. No placeholder Fungi, consumer
  switch or retirement was created.
- [x] Prove fresh Myco no-emit typecheck and **80/80** source-driven tests;
  retain all physical and repository-wide authority as `UNKNOWN`/absent.
- [x] Update both private skills at translation `de53025` and authoring
  `554609e`: only proved not-found may become absence; skipped filesystem work
  must be loud; terminal payload controls need an egress policy; dynamic worker
  assets and their full lifecycle plus generated main-thread work must be bound.
- [ ] Replace filesystem catch-all absence/skip behavior with typed not-found,
  permission, I/O, cancellation and race outcomes and truthful coverage
  receipts; reconcile current-upstream walk/version plus store/indexer
  `contentSkip`, large/binary name-indexing and role-reclassification changes.
- [ ] Sanitize or encode hostile terminal path/content controls while keeping
  renderer ANSI separate; add direct group/highlight/render/JSON hostile KATs.
- [ ] Make path-filter enforcement/reporting one immutable snapshot and put
  generated glob matching under a non-backtracking or bounded execution policy.
- [ ] Declare and content-bind `regex-worker.js` through source-to-dist assets;
  validate worker messages and numeric limits; separate startup, clone/schema,
  deadline, error, exit and close; settle pending scans exactly once.
- [x] Run three independent receipt reviews, commit authored evidence, publish
  every registered owner and pass the bounded close matrix: **1,488/1,488**
  paths, **149** source Fungi, graph **10,002 nodes / 10,141 edges / 0
  violations**, semantic **3/3**, code index **975**, canonical **9,612**,
  receipts **487/487**, Golden **11/11**, and both leak audits green.
- [x] Commit the final Slice-547 provenance build point and refresh Myco and
  codebase-memory at exact clean HEAD `0afd1653968b0aa8b85f5a6bcaa02a7edc9fac85`.
- [x] Keep repository-wide closure `UNKNOWN` and continue with Slice 548.

### Slices 448-497 Myco foundations - 2026-08-13

- [x] Account 50 unique scopes: nine erased declarations, 32 blocked runtime
  scopes and nine primitive candidates held at read-only mirror custody. No
  placeholder Fungi, source edit, consumer switch or retirement was created.
- [x] Prove source-driven Myco typecheck and **80/80** focused tests; retain
  graph freshness as `UNKNOWN` after the plan-only commit until the final
  Slice-497 exact-head refresh.
- [x] Update both private skills at translation `d42238f` and authoring
  `17fd094`: JavaScript Map/Set is active identity-bearing state, not
  immutable transport. SameValueZero, order, live iterators, aliases and
  partial mutation must be preserved.
- [ ] Repair machine-readable search coverage: keep JSON clean, report every
  skipped-large/vendor/binary narrowing, and distinguish rejected from absent
  indexes without turning narrowed coverage into a no-match result.
- [ ] Make stored-index validation capture one inert snapshot, reject TimeClip-
  invalid timestamps and hostile/repeated properties, and bind source-to-dist
  provenance plus the mixed upstream mirror state before runtime promotion.
- [ ] Replace retained Map/Set aliases or explicitly govern their active state;
  make setFile transactional, keep forward/inverted/name/edge views coherent,
  and add partial-failure/live-iterator/mutation differential vectors.
- [ ] Refuse malformed explicit ceilings instead of widening them; recompute or
  bind edge counts to the serialized snapshot, and close write-side
  symlink/junction redirection before save authority.
- [x] Publish all registered owners and pass the bounded 19-check matrix:
  **1,488/1,488** executable-family paths, **149** source Fungi files, graph
  **9,951 nodes / 10,090 edges / 0 violations**, semantic **3/3** with
  **976** tests, code index **975**, canonical **9,612**, receipts **437/437**,
  roadmap **5/5**, Golden **11/11**, and both leak audits green.
- [ ] Commit the final provenance build point, then refresh Myco and
  codebase-memory at that exact HEAD. Repository-wide closure remains
  `UNKNOWN`.

### Slices 423-447 runners and benchmark declarations - 2026-08-13

- [x] Account 25 unique scopes: 13 erased benchmark declarations and 12 blocked
  runtime scopes. No placeholder, duplicate Slice-46 credit or retirement claim
  was created.
- [x] Prove fresh typecheck plus harness **47/47** and benchmark **9/9** focused
  existing-dist evidence. These lanes do not prove host/physical admission.
- [x] Update both private skills at translation `3f11c32` and authoring
  `bd258b6`: spawned-command provenance must retain a typed argv vector or
  domain-separated length-prefixed bytes; `argv.join(" ")` is display only.
- [ ] Extend the slice-close audit beyond 40-hex syntax: verify every
  `SKILL_UPDATE` commit exists in the named private skill repository (or in one
  independently pinned skill-head receipt). Three reviews caught and corrected
  invented full hashes that the current structural audit accepted.
- [x] Repair exported mutable defaults: the immutable-singleton policy is now
  explicit. `packages-ts/galerina-test/src/runners.ts:139-144` freezes
  `DEFAULT_E2E_EXAMPLES`; `packages-ts/galerina-tools-benchmark/src/index.ts:113-143`
  recursively freezes `DEFAULT_BENCHMARK_CONFIG`. Mutation refusal and
  caller-owned clone isolation are covered at
  `packages-ts/galerina-test/tests/runners.test.mjs:211-218` and
  `packages-ts/galerina-tools-benchmark/tests/benchmark-contracts.test.mjs:26-41`.
  The focused routes pass **35/35** (one host-specific signal skip) and **10/10**;
  callers must clone nested config objects before customization.
- [ ] Repair runner evidence: canonical argv, exact corpus/content provenance,
  exhaustive process causes, output/backpressure/callback failures, bounded
  Boolean-while aggregation, monotonic timing and typed results/counts. The
  spawn-cause and callback slice is closed at
  `packages-ts/galerina-test/src/spawn.ts:11-120` and
  `packages-ts/galerina-test/src/runners.ts:159-170`; duplicate/malformed/
  unsafe count summaries now refuse at `packages-ts/galerina-test/src/parse.ts:14-43`
  with **10/10** foundation tests plus **36/36** runner/spawn tests (one
  Windows signal skip). The typed canonical argv slice is now closed:
  `packages-ts/galerina-test/src/types.ts:35-39` defines `SpawnInvocation`,
  `packages-ts/galerina-test/src/spawn.ts:54-60` captures the exact executable,
  argv vector and cwd, and `packages-ts/galerina-test/src/runners.ts:208-407`
  carries it through unit, e2e, conformance, fidelity and exact-corpus results;
  `tests/spawn-outcomes.test.mjs:54-63` verifies the boundary. The focused
  harness route is **36/36** with one host-specific signal skip. Exact
  corpus/content provenance, complete freshness framing, and the remaining
  aggregation contract are still open. The monotonic-duration sub-slice is now
  closed: `packages-ts/galerina-test/src/spawn.ts:54,86` and
  `packages-ts/galerina-test/src/runners.ts:239,253,482,489` use
  `performance.now()`; wall-clock rollback regressions at
  `packages-ts/galerina-test/tests/spawn-outcomes.test.mjs:66-77` and
  `packages-ts/galerina-test/tests/runners.test.mjs:184-198` pass. This closes
  timing only; it does not close provenance, freshness or aggregate semantics.
- [!] Harden benchmark config/report borders: reject missing/surplus/hostile
  records, non-finite numbers and unknown target keys; reconcile `opticalIo:null`,
  validate every literal/privacy field, and rule whether `shareable:false` must
  be binding. The bounded config and full report validators now reject
  malformed/accessor/proxy records, surplus/missing keys, non-finite numbers,
  invalid target/privacy literals, sparse/oversized test arrays and explicit
  `null` scores at `packages-ts/galerina-tools-benchmark/src/index.ts:72-431`;
  `shareable:false` is binding at `src/index.ts:655-672`. The focused package
  route is **14/14** at
  `packages-ts/galerina-tools-benchmark/tests/benchmark-contracts.test.mjs:45-188`.
  Absence of optional `opticalIo` remains valid; explicit `null` is refused and
  the example no longer emits it. `captureBenchmarkReport` at
  `packages-ts/galerina-tools-benchmark/src/index.ts:436-491` returns a
  detached immutable snapshot and `isBenchmarkReportShareable` binds its
  decision to that snapshot. The focused route is now **14/14**; downstream
  consumers must use the capture result rather than retain caller-owned input.
- [x] Publish all registered owners individually and pass the complete 19-check
  matrix: **1,488/1,488** executable-family paths, **149** source Fungi files,
  graph **9,900 nodes / 10,039 edges / 0 violations**, semantic **3/3** with
  **976** tests, code index **975**, canonical **9,612**, receipts **387/387**,
  roadmap **5/5**, Golden **11/11** and both leak audits green.
- [x] Reserve the final provenance commit as the post-commit dual-index build
  point. Refresh Myco and codebase-memory only after the last tracked write and
  record their readback in the handoff: codebase-memory must prove exact indexed
  HEAD; Myco can prove only its bounded timestamp/file/term corpus because its
  format stores no Git SHA. Repository closure remains `UNKNOWN`; excluded
  aggregates are not substitutes.

### Slices 398-422 test types, spawn and freshness foundations - 2026-08-13

- [x] Account 25 unique scopes: 13 erased public declarations, nine exact
  primitive Fungi supersessions and three blocked host/freshness scopes. No
  placeholder or duplicate slice credit was created.
- [x] Add package-owned `runner-constants.fungi`; strict check is 0 errors / 0
  governance warnings and exact interpretation/signed-Wasm proof passes **2/2**
  across Int `600000` plus all eight String constants. This is reference-only:
  consumers remain TypeScript and there is no physical `.slide`/VOK retirement.
- [x] Run the complete focused wave after the asset/manifest update: package
  typecheck and **47/47** tests pass, the receipt audit accepts **362/362**
  governed receipts, both leak audits pass and the diff is clean.
- [x] Update both private skills at translation `bf22fd0` and authoring
  `6e4b73c`: an erased declaration can still own a public `.d.ts` contract;
  process completion needs distinct exit/signal/deadline/spawn/output-limit/
  callback variants; freshness evidence must be duplicate-rejecting,
  length-prefixed, output-bound and one-snapshot.
- [x] Repair `runNode` so null status does not misreport invalid cwd, ENOBUFS or
  other spawn failures as timeout. `packages-ts/galerina-test/src/spawn.ts:11-120`
  now emits typed `failureKind`, `signal` and `errorCode` evidence, and
  `packages-ts/galerina-test/src/runners.ts:159-170` preserves the distinction
  in runner details. Direct
  coverage at `packages-ts/galerina-test/tests/spawn-outcomes.test.mjs:10-72`
  proves invalid-cwd/ENOENT, timeout/ETIMEDOUT, output-limit/ENOBUFS, stream
  ordering, environment-marker removal and callback delivery; the signal case
  is exercised on signal-capable hosts and explicitly skipped on Windows where
  the host does not expose a signal status. Focused evidence is **35/35 pass,
  1 skip, 0 fail** across the runner and spawn suites; no Fungi/SLIDE candidate
  was built.
- [x] **Compiler freshness evidence — RD-1283 / historical RD-1244:**
  `fungi.compiler.build-evidence.v1` at
  `packages-ts/galerina-core-compiler/scripts/write-build-evidence.mjs:9-14`,
  `:56-73`, `:275-348`, `:352-430`. Verifier is
  `packages-ts/galerina-test/src/runners.ts:50-68`. KATs at
  `packages-ts/galerina-test/tests/compiler-build-evidence.test.mjs:58-210`
  and `tests/runners.test.mjs:319-373`. Length-prefix framing distinguishes
  the old NUL collision pair; ignored compile-affecting source and tampered
  consumed outputs refuse. Focused producer **7/7**; harness route **43/43**.
  The runner-constants `.fungi` twin still returns the legacy schema string.
- [ ] Preserve public declaration consumers through retained/versioned `.d.ts`
  artifacts or a governed binding/schema generator; `NO_RUNTIME_BEHAVIOR` is
  not source-deletion authority and `TestCounts` null-to-Option is a versioned
  contract change.
- [ ] Continue immediately with Slices 423-447. At Slice 447 run the deferred
  individual 19-owner publication matrix, graph regeneration and both indexes;
  do not substitute crash-linked aggregate lanes. Repository-wide closure stays
  `UNKNOWN`.

### Slices 373-397 WASM target and test harness - 2026-08-13

- [x] Account 25 scopes: six erased declarations, 17 blocked runtime scopes and
  two exact package-owned Fungi supersessions (`mark` and `WORKSPACE_MARKER`).
  No placeholder was created.
- [x] Prove WASM **4/4**, harness **41/41**, foundation **8/8**, Boolean marker
  **2/2** and workspace marker **2/2** focused evidence; these remain
  regression/reference lanes only.
- [x] Close the wave through the 19 individual owner checks: **1,487/1,487**
  executable-family paths classified, **148** source `.fungi` files,
  **337/337** governed receipts, graph integrity **9,847 nodes / 9,985 edges /
  0 violations**, canonical **9,612** tests, Golden **11/11**, roadmap **5/5**
  and both leak audits green. The excluded aggregate lanes were not substituted.
- [x] Make parsed test summaries canonical and unique; the root parser at
  `scripts/run-all-tests.cjs:388-414` now accepts only one exact TAP/spec
  summary line per field, refuses duplicate/spoofed lines, unsafe integers,
  excessively long digits and non-finite values, and exports the parser for a
  real-root regression at
  `packages-ts/galerina-test/tests/foundation.test.mjs:76-82`. The focused
  foundation route is **11/11 pass**. The wider package route remains
  separately **218/221 pass, 2 fail, 1 Windows signal skip** because two
  unrelated conversion-overlay/source-literal checks still fail; that red
  evidence is not used to claim full harness closure.
- [x] Repair CLI argument decoding so a flag cannot be consumed as `--root` or
  `--timeout` data. `packages-ts/galerina-test/src/cli.ts:30-116` now refuses
  dash-prefixed values, requires a positive safe integer timeout, keeps human
  usage/error output on stderr, and emits a bounded JSON argument-error with
  exit code 2 when `--json` is present. The black-box checks at
  `packages-ts/galerina-test/tests/cli-arguments.test.mjs:16-60` cover exact
  argv refusal, stream routing, JSON payloads and exit codes; the adjacent
  focused harness route is **51/51 pass, 1 Windows signal skip**. No
  `.fungi` or corpus build was run.
- [!] Exact-decode WASM artefacts and dense arrays, remove caller aliases, bind
  module bytes/digest/imports/exports/sandbox evidence, and migrate legacy
  `Galerina_WASM_*` diagnostics to owned `FUNGI-CATEGORY-NNN` codes. The
  bounded record/array decoder and detached frozen report snapshot now live at
  `packages-ts/galerina-target-wasm/src/index.ts:68-199,243-272`, with focused
  hostile/alias coverage **5/5** at
  `packages-ts/galerina-target-wasm/tests/wasm-contracts.test.mjs:14-59`.
  RD-1236 confirms the remaining blocker is owner contract plus cross-package
  schema authority; invalid-runtime report retention and duplicated error
  warning text are also exact residual controls at `index.ts:219,243-259`.
  No WASM execution authority is inferred.
- [!] **Workspace-root marker and target containment — RD-1243:** current
  `packages-ts/galerina-test/src/paths.ts:20-27,41-58` accepts explicit/env
  roots without marker attestation, treats any existing marker object as
  sufficient, and passes absolute or escaping target paths through. The
  current tests at `packages-ts/galerina-test/tests/foundation.test.mjs:87-113`
  do not exercise the detached-root failure, marker type or containment
  negatives. Grok and Astra both return
  `COMPLETE_NON_AUTHORITATIVE; ASTRA_CROSS_CHECKED; OWNER CONTRACT REQUIRED;
  HOLD`. The owner must freeze marker/root reparse semantics, lexical versus
  physical containment, independent-root admission, supported drive/UNC/device
  namespaces and exact Error identity before a bounded `paths.ts` patch.
  No `.fungi`, corpus, queue, signing or conversion authority follows.
- [x] Prove the immutable `WORKSPACE_MARKER` String independently from its
  filesystem consumers: strict check plus interpretation/signed-Wasm **2/2**;
  TypeScript remains pending a consumer switch and retirement authority.
- [x] Complete the Slice 397 individual owner matrix and dual reindex;
  repository-wide closure remains `UNKNOWN` because excluded aggregate lanes
  were not substituted.

### RD-0843 virtual-trit representation follow-up - 2026-08-13

- [x] Record the corrected R&D result from KB commit `2f970fa`: width-256
  `Uint32` bit-plane batching is the measured throughput sweet spot; 512 adds
  about 8%, while 64/32
  remain usable fallbacks. BigInt is about 1.01x scalar in the fair lane—it
  buys no width gain, but the earlier 10x-slower claim was a serial-popcount
  confound and must not be repeated.
- [ ] Specify separate physical brands for governance verdict storage and
  arithmetic trit compute. Governance verdicts require 3-bit parity planes (or
  one-of-three) with check-on-read; 2-bit dual-rail is compute-only because no
  injective 2-bit encoding is single-fault-safe for the ordered verdict chain.
- [ ] Add exhaustive encoding KATs before implementation: every injective
  encoding for k=2..5, all single-bit neighbours, both raise cells, and a
  firing wrong-formula control. Preserve the theorem's exact scope as a total
  order, not a general lattice.
- [ ] Prototype the hot fold at the selected physical boundary: WASM `v128`
  first, then AVX2/AVX-512 only behind admitted target profiles. Do not design
  around `VPTERNLOGD`; it cannot produce two K3 output planes from four inputs
  in one instruction.
- [ ] Define integrity by situation: parity/ECC for random faults, periodic
  keyed verification for adversarial memory, packed base-3 for cold storage,
  and version/length/encoding-bound AEAD for cross-trust transport. Preserve
  granularity and TOCTOU as explicit design decisions.
- [ ] Re-benchmark parity on the admitted implementation. The corrected lab
  cost is +148% and HMAC-SHA256 is 7.9x the fold; neither is a production
  Galerina/SLIDE claim until reproduced on the selected physical lane.

### Slices 348-372 photonic target - 2026-08-13

- [x] Account the 25 remaining symbols in
  `galerina-target-photonic/src/index.ts`: 21 erased declarations and four
  runtime scopes. No placeholder Fungi or duplicate authority was created.
- [x] Prove the package typecheck and focused **8/8** baseline. The package owns
  no exact Fungi, GIR, physical `.slide`, independent re-admission or VOK twin.
- [x] Replace the validators' open JavaScript ingress with exact own-data
  decoders at `packages-ts/galerina-target-photonic/src/index.ts:237-391`;
  fields are captured from data descriptors once, and inherited/accessor/
  proxy/surplus records, wrong classes, sparse/custom arrays and overlong text
  are refused. The focused package suite is **10/10** at
  `packages-ts/galerina-target-photonic/tests/photonic-contracts.test.mjs:46-78`
  and `:120-149`.
- [!] Channel validation now prevents changing getters from bypassing the
  wavelength check at `packages-ts/galerina-target-photonic/src/index.ts:426-471`,
  including finite positive values and `-0` refusal. RD-1242 separately
  confirms the remaining cross-package contract for diagnostic fields and
  amplitude `0`/`-0`; exact binary64 boundary, Option presence and UTF-16
  rules remain open and are not defined by the current `OpticalChannelLayout`
  interface at `packages-ts/galerina-target-photonic/src/index.ts:149-154`.
- [x] Repair lowering validation at
  `packages-ts/galerina-target-photonic/src/index.ts:314-391` and `:450-518`;
  dense-array holes, malformed nested mappings/channels and missing records now
  return typed refusal instead of foreign `TypeError`, and every admitted
  nested channel is revalidated. The hostile cases are covered by the focused
  **10/10** suite at `packages-ts/galerina-target-photonic/tests/photonic-contracts.test.mjs:120-149`.
- [x] **Photonic contract reconciliation — RD-1282 / historical RD-1242:**
  both packages now emit and decode `fungi.photonic.diagnostic.v1` at
  `packages-ts/galerina-core-photonic/src/index.ts:40-70`, `:265-351` and
  `packages-ts/galerina-target-photonic/src/index.ts:193-230`, `:430-525`.
  `message` is the redacted text; `safeMessage` is refused. Amplitude remains
  RD-1273. Core tests **8/8** at
  `packages-ts/galerina-core-photonic/tests/photonic-contracts.test.mjs:122-210`;
  target tests **16/16** including
  `packages-ts/galerina-target-photonic/tests/photonic-contracts.test.mjs:52-123`.
  Registry-code migration remains open.
- [ ] Replace legacy `Galerina_PHOTONIC_*` codes with owned live
  `FUNGI-CATEGORY-NNN` registry entries before these helpers can be promoted.
- [x] Complete the individual Slice 372 owner matrix: queue 1,486/1,486;
  package 100/201; KB 4/4; project 5/5; graph 9,820 nodes / 9,957 edges /
  zero violations; 172 tools / 40 proofs; 147 Fungi files; semantic 3/3 with
  974 tests; code index 974; canonical 7/7 at 9,612; receipts 312/312;
  roadmap 5/5 and Golden 11/11. Crash-linked aggregates remain excluded and
  repository-wide closure remains `UNKNOWN`.

### Slices 323-347 JS, native and photonic targets - 2026-08-13

- [x] Account 25 unique scopes: the remaining 11 JS symbols, all 13 native
  symbols and `PhotonicActualTarget`; retain `isServerOnlyImport` solely at
  prior Slice 39 with zero duplicate queue credit.
- [x] Prove JS **13/13**, native **7/7** and photonic **8/8** focused baselines.
  No scoped package owns an exact Fungi/GIR/physical `.slide`/VOK twin and no
  placeholder Fungi was created.
- [x] Repair the slice-close audit so `UNKNOWN` is a valid fail-closed
  threadability result and erased declarations can truthfully record `N/A`;
  focused audit tests pass **6/6** and existing receipts remain green.
- [x] **Priority JS fail-closed repair:** validate one exact immutable plan,
  module and adapter snapshot; positively prove every named check executed;
  cover bare builtin subpaths, module-import evidence, repeated getters,
  sparse/wrong-class arrays and copied receipt-bound report output. Delivered in
  `packages-ts/galerina-target-js/src/index.ts` with **17/17** focused contract
  tests at the current working head; compiler wiring remains separate.
- [!] **JS import-set closure — RD-1245:** the live check at
  `packages-ts/galerina-target-js/src/index.ts:630-650` remains the
  source-backed module-imports ⊆ plan-import membership rule. The isolated
  non-server missing-import regression at
  `packages-ts/galerina-target-js/tests/js-target-contracts.test.mjs:188-201`
  now proves `FUNGI-JS-002` independently; the target-JS route is **17/17**.
  Reverse equality is still an owner-contract HOLD: choose allowlist, exact
  set/bag, or a split schema before changing semantics. No SLIDE/VOK, Lyth,
  `.fungi`, corpus or production authority follows.
- [x] **Priority native border repair — bounded decoder slice:** exact-decode
  target, artifact, bridge and array records, capture own data once, reject
  inherited/accessor/proxy/custom/sparse/surplus inputs, bound arrays, and
  return one detached immutable report snapshot. Source locators are
  `packages-ts/galerina-target-native/src/index.ts:103-189`, `:191-290`,
  `:337-384`, `:511-633`; hostile and retained-alias regressions are at
  `packages-ts/galerina-target-native/tests/native-contracts.test.mjs:41-89`,
  `:224-280`. Independent package verification passes **22/22**.
- [x] **Native admission identity — RD-1281 / historical RD-1241:**
  `fungi.native.artifact.v1` binds relative locator, bytes digest, VOK
  subject, and ABI/profile at
  `packages-ts/galerina-target-native/src/index.ts:395-507`, `:511-633`.
  Identity tests are at
  `packages-ts/galerina-target-native/tests/native-contracts.test.mjs:91-165`,
  `:168-222`. Path is a locator, not identity; omitted bytes refuse.
  Physical open, inode race, and VOK verification remain outside this
  package. The bounded package route is **22/22**.
- [ ] Replace the six legacy `Galerina_NATIVE_*` diagnostic codes with owned
  live `FUNGI-CATEGORY-NNN` registry entries before native validation can be
  be promoted beyond planning evidence. RD-1241 verified source emissions at
  `src/index.ts:65,301,311,320,349,358`; the previous “five” count was stale.
- [x] Add a runtime decoder for `PhotonicActualTarget` before any execution
  plan treats its six-label TypeScript alias as admitted target evidence.
  `decodePhotonicActualTarget` now returns a typed success/refusal union at
  `packages-ts/galerina-target-photonic/src/index.ts:528-545` and refuses
  unknown, boxed, control and non-string labels. Coverage is at
  `packages-ts/galerina-target-photonic/tests/photonic-contracts.test.mjs:28-50`;
  the package route is **16/16 pass**. This does not release execution or
  hardware authority.
- [ ] Give adjacent package test `.mjs` entries a governed harness
  classification or exclusion before literal all-TS/MJS closure can be claimed.
- [x] Complete the individual Slice 347 owner matrix: queue 1,486/1,486;
  package 100/201; KB 4/4; project 5/5; graph 9,794 nodes / 9,930 edges /
  zero violations; 172 tools / 40 proofs; 147 Fungi files; semantic 3/3 with
  974 tests; code index 974; canonical 7/7 at 9,612; receipts 287/287;
  roadmap 5/5 and Golden 11/11. The post-commit Myco refresh indexes **5,646
  files / 83,489 terms**; crash-linked aggregate lanes stay excluded and
  repository closure remains `UNKNOWN`.

### Slices 298-322 CPU, GPU and JS target contracts - 2026-08-13

- [x] Account 25 unique scopes; retain `canUseLowBitCpuPath` solely at prior
  Slice 50 with zero duplicate queue credit.
- [x] Prove CPU **3/3**, GPU **5/5** and JS **13/13** focused baselines; no
  scoped package owns an exact Fungi/GIR/physical `.slide`/VOK twin.
- [x] Update private skills at translation `8355bf7` and authoring `82df925`:
  PASS/Allow requires positive evidence that its prerequisite check executed on
  the same immutable snapshot. Both are verified, private and unpushed.
- [x] Close CPU exact record/numeric/array ingress; reject string/sparse SIMD,
  NaN/infinite cores/memory, unknown memory, rogue workload and aliased reports.
  `packages-ts/galerina-target-cpu/src/index.ts` now admits bounded immutable
  snapshots and the focused contract suite passes **10/10**.
- [!] Close GPU hostile record/array/text ingress, bound P×C traversal, validate
  every operation, return a deep snapshot, and migrate four legacy GPU codes to
  governed `FUNGI-CATEGORY-NNN` registry ownership. The runtime GPU boundary now
  exact-decodes bounded plain records/arrays and returns frozen detached report
  snapshots at `packages-ts/galerina-target-gpu/src/index.ts:71-217,271-315`;
  plan/backend/operation checks remain at `:219-266`, with hostile/sparse,
  proxy and alias-mutation coverage **6/6** at
  `packages-ts/galerina-target-gpu/tests/gpu-contracts.test.mjs:46-74`.
  The remaining blocker is diagnostic migration/registry ownership and any
  physical GPU admission evidence; no backend authority is inferred.
- [x] Fix JS plan/report fail-open behavior: invalid prerequisite domains must
  never render passed checks; cover builtin subpaths such as `fs/promises`,
  reconcile module imports with plan imports, and bind immutable typed receipts.
  The report now refuses invalid prerequisites and returns copied frozen
  snapshots; focused contract tests pass **16/16**.
- [ ] Give adjacent package test `.mjs` files a governed harness classification
  or exclusion before literal all-TS/MJS closure can be claimed.
- [x] Complete the individual Slice 322 owner matrix: queue 1,486/1,486;
  package 100/201; KB 4/4; project 5/5; graph 9,768 nodes / 9,903 edges /
  zero violations; 172 tools / 40 proofs; 147 Fungi files; semantic 3/3 with
  974 tests; code index 974; canonical 7/7 at 9,612; receipts 262/262;
  roadmap 5/5 and Golden 11/11. Repository-wide closure remains `UNKNOWN` and
  aggregate crash lanes stay out.

### Slices 273-297 accelerator and CPU declarations - 2026-08-13

- [x] Account the remaining 17 accelerator symbols and first eight CPU
  declarations against HEAD `83e40089`, exact SHA-256 source identities and
  focused accelerator **5/5** / CPU **3/3** package evidence.
- [x] Classify Slices 273-283 and 290-297 as erased
  `NO_RUNTIME_BEHAVIOR`; retain Slices 284-289 at their exact mutable profile,
  nested record/array, fail-open policy, aliasing, UTF-16, bounded-validation
  and optional-evidence blockers. No placeholder Fungi was created.
- [x] Update both private skills: translation `597d1ba` and authoring
  `d58dae2` require mutation/alias vectors for exported `const`/`readonly` and
  bind derived decisions to one immutable evidence snapshot. Both pass 5/5
  release tests/audits and remain private and unpushed.
- [!] **Priority accelerator fail-closed repair:** the selection ingress now
  exact-decodes nested model/tensor/capability/preference records and controlled
  vocabularies at `packages-ts/galerina-target-ai-accelerator/src/index.ts:272-613`,
  rejects proxy/accessor/surplus/sparse inputs, enforces on-device, memory,
  adapter, format, operator and dynamic-shape compatibility at `:601-752`, and
  refuses malformed input through `selectedTarget: "reject", safe: false`.
  Declared fallbacks now require an admitted compatible capability at
  `:673-687`, returning `safe: false` with
  `Galerina_AI_ACCELERATOR_FALLBACK_CAPABILITY_REQUIRED` when absent. Evidence
  is **7/7** at
  `packages-ts/galerina-target-ai-accelerator/tests/ai-accelerator-contracts.test.mjs:28-205`
  with clean typecheck/build. This remains partial: the declared fallback path
  is now fail-closed, but runtime report-input decoding and diagnostic-severity
  admission remain open.
- [!] **Priority accelerator snapshot repair:** model input and output tensor
  dimensions are now bounded and copied once by the decoder at
  `packages-ts/galerina-target-ai-accelerator/src/index.ts:392-468`, but the
  report path at `:703-764` now deep-copies the known profile/capability/
  plan/selection collections and freezes the report; alias-mutation coverage is
  at `packages-ts/galerina-target-ai-accelerator/tests/ai-accelerator-contracts.test.mjs:102-146`.
  Keep this partial because RD-1240 confirms that the report constructor still
  accepts typed caller-input without an exact runtime decoder or a
  decision-binding receipt; warnings reread caller diagnostics at `:715-718`
  while the diagnostic snapshot is at `:751`.
- [!] Hostile accelerator coverage now includes malformed nested records,
  proxies, rogue vocabulary, absent capability evidence and bounded dimensions
  at `packages-ts/galerina-target-ai-accelerator/tests/ai-accelerator-contracts.test.mjs:28-205`.
  Repeated-read A/B, runtime report-input/accessor/proxy refusal, diagnostic
  severity validation and work-limit vectors remain open at
  `src/index.ts:703-764` and require the report-input contract first.
- [x] Add closed CPU ingress for architecture, SIMD, workload, threading,
  capability, plan, report and probe records before later executable CPU
  scopes can claim these erased declarations as physical types. Selection now
  refuses malformed evidence and returns no selected plan.
- [ ] **Queue-accounting fix:** give adjacent package test `.mjs` files an
  explicit governed test-harness classification or exclusion. They are literal
  entries in the all-TS/MJS queue and cannot be silently counted as converted
  merely because numbered production-source slices use them as evidence.
- [x] Complete the individually registered Slice 297 maintenance matrix:
  queue 1,486/1,486; package 100/201; KB 4/4; project 5/5; graph 9,742
  nodes / 9,902 edges / zero violations; 172 tools / 40 proofs; 147 Fungi
  files; semantic 3/3 with 974 tests; code index 974; canonical 7/7 at 9,612;
  receipts 237/237; roadmap 5/5 and Golden 11/11. Crash-linked aggregate lanes
  remain excluded and repository-wide closure remains `UNKNOWN`.

### Slices 248-272 observability, substrate and accelerator - 2026-08-13

- [x] Account the remaining observability route/composition symbols, the
  complete substrate-math symbol surface and the first six accelerator
  vocabularies against exact source digests and current package boundaries.
- [x] Classify Slices 248, 249, 255, 259 and 267-272 as erased
  `NO_RUNTIME_BEHAVIOR`. Retain every active observability scope at its exact
  capability/async/text/wire blocker and every executable substrate scope at
  the authoritative `bounded-bootstrap-floor`. No placeholder Fungi was made.
- [x] Prove focused packages green: observability **36/36**, substrate math
  **6/6**, and accelerator contracts **5/5**, with zero failures and skips.
- [x] Update and verify both private skills. Translation commits `965388e` and
  `38c3b15` cover erased TypeScript spread authority and capture-once hostile
  field validation; authoring commits are `5547295` and `c2ae041`. Both
  repositories remain private and unpushed; independent forward-use probes
  correctly refused both unsafe shapes.
- [x] **Priority observability authority fix:** `createObservability()` now
  validates `opts.routes` as an exact inert own-data schema and injects trusted
  `registry`/`metrics` last at
  `packages-ts/galerina-observability/src/observability.ts:52-95,112-113`.
  Unknown keys, symbols, accessors, hostile prototypes and invalid scalar
  values refuse; hostile authority overrides are covered at
  `packages-ts/galerina-observability/tests/kernel-integration.test.mjs:200-225`.
  The package route is **46/46** with clean typecheck/build.
- [!] **Priority public-health confidentiality fix:** liveness/readiness/health
  routes no longer return arbitrary component `detail`. The public response
  schemas are now status-only at
  `packages-ts/galerina-observability/src/kernel-integration.ts:178-194,225-240`,
  and the fail-safe branch uses the same tagged `{ status }` body at `:273-277`.
  Focused kernel vectors at
  `packages-ts/galerina-observability/tests/kernel-integration.test.mjs:73-108`
  prove secret detail is absent and the fault path is **48/48** for the package
  with clean typecheck/build. Residual: the repository has no owner-approved
  authenticated/redacted diagnostic-detail route; keep component detail
  internal until that separate contract is defined.
- [x] Refuse ambiguous observability base paths. `packages-ts/galerina-observability/src/kernel-integration.ts:264-287`
  now rejects repeated slashes, dot segments, controls, query/fragment,
  backslash, non-ASCII text, surrounding whitespace and prefixes over 200
  characters while preserving one canonical leading/trailing form. Direct
  route-surface vectors at
  `packages-ts/galerina-observability/tests/kernel-integration.test.mjs:102-127`
  pass; the current focused kernel/logger route is **27/27** with clean
  typecheck/build.
- [x] Enforce the documented mutual exclusion between `auditSink` and
  `instrument` in the active bundle. `packages-ts/galerina-observability/src/observability.ts:61-105`
  claims the first used seam and refuses the opposite seam; both orderings are
  covered at `packages-ts/galerina-observability/tests/kernel-integration.test.mjs:200-216`.
  The focused kernel/logger route is **26/26** with clean typecheck/build.
- [x] Stabilize `failSafe` to one tagged public response schema. Its catch branch
  at `packages-ts/galerina-observability/src/kernel-integration.ts:273-277`
  now returns `{ status: "DOWN" }`, matching the public status-only contract;
  the direct fault vector is at
  `packages-ts/galerina-observability/tests/kernel-integration.test.mjs:92-103`.
- [x] **Priority substrate numerical/termination fix:** the current binary64
  recurrence now admits only odd `N <= MAX_NMR_N` (`1019`) at
  `packages-ts/galerina-substrate-math/src/index.ts:45,63-69`, rejects any
  non-finite accumulated result at `:100-113`, and exports the bound through
  the compiler shim at `packages-ts/galerina-core-compiler/src/substrate-math.ts:12-16`.
  The Tower-Citizen wrapper preserves its typed `SubstrateParamError` contract
  at `packages-ts/galerina-tower-citizen/src/substrate-model.ts:83-89`.
  Focused evidence is substrate math **7/7** at
  `packages-ts/galerina-substrate-math/tests/substrate-math.test.mjs:52-66`
  and Tower-Citizen substrate **21/21** at
  `packages-ts/galerina-tower-citizen/tests/substrate-model.test.mjs:238-245`,
  with clean package typecheck/build. The cap is the smallest bounded change
  supported by RD-0839; a log-domain large-`N` replacement remains future
  owner-reviewed work.
- [x] Close substrate host ingress: validate exported `flipProbability`, capture
  each ordinary own-data field once, reject coercion/accessors/proxies/non-finite
  values, and use fixed typed failure codes rather than coercing rejected values
  while formatting errors. The shared math,
  Tower-Citizen call-site slice is now bounded at
  `packages-ts/galerina-substrate-math/src/index.ts:22-121` and
  `packages-ts/galerina-tower-citizen/src/substrate-model.ts:33-113,177-189`,
  with hostile ingress coverage at
  `packages-ts/galerina-substrate-math/tests/substrate-math.test.mjs:47-70`;
  the copied emulator now mirrors the same guard at
  `packages-ts/galerina-ext-photonic-emulator/src/emulator.ts:177-267`, with
  negative/envelope coverage at
  `packages-ts/galerina-ext-photonic-emulator/tests/emulator.test.mjs:134-152`;
  its bounded package route is **61/61 pass**. Physical calibration and
  differential authority remain separate later gates.
- [x] **Priority accelerator selection-ingress fix:** runtime decoding now
  validates model, capability, preference and adapter records, including kind,
  format, precision, workload/framework vocabulary, proxy/accessor/surplus and
  sparse-array refusal, at
  `packages-ts/galerina-target-ai-accelerator/src/index.ts:272-613`.
  The bounded package route is **7/7 pass** at
  `packages-ts/galerina-target-ai-accelerator/tests/ai-accelerator-contracts.test.mjs:28-205`.
- [!] **Remaining accelerator report blocker — RD-1240:**
  `createAiAcceleratorTargetReport` still accepts caller-owned typed capability,
  plan, selection and backend-profile records without a matching runtime schema
  or decision-binding receipt at
  `packages-ts/galerina-target-ai-accelerator/src/index.ts:703-764`.
  Selection ingress is bounded at `:272-613`, but report admission is not.
  Warnings reread caller diagnostics at `:715-718` while diagnostic snapshots
  are stored at `:751`; the report can therefore retain unbound or
  inconsistent-looking content. The seven package tests span
  `tests/ai-accelerator-contracts.test.mjs:28-205`; the planted unbound
  selection fixture is `:89-99` and is explicitly `safe:false`, so it is not
  itself a false-safe refusal control. Keep report admission open until the
  owner defines the report schema, diagnostic-severity validation,
  hostile-input refusal and selection-to-report binding. RD-1240 is
  `COMPLETE_NON_AUTHORITATIVE; ASTRA_CROSS_CHECKED; HOLD`; bounded package
  evidence is fresh at **7/7** with clean typecheck/build.
- [ ] Keep substrate TypeScript until an exact physical replacement and
  bootstrap/fixpoint proof exist. The quarantined staging Fungi candidate is
  non-authorizing and bit-different; checker tolerance is not parity.
- [x] Complete the individually registered Slice 272 maintenance matrix at
  owner commit `b9f2edb9`: 1,486/1,486 queue paths; 100/201 package outputs;
  KB 4/4; project 5/5; 9,716 graph nodes / 9,900 edges / zero violations;
  172 tools / 40 proofs; 147 Fungi files; semantic 3/3 with 974 tests; code
  index 974; canonical 7/7 at 9,612; 212/212 receipts; Golden 11/11; current
  pinned SLIDE, roadmap 5/5 and zero leak violations. Crash-linked aggregate
  lanes were not substituted; repository-wide closure remains `UNKNOWN`.

### Slices 223-247 logger and kernel observability - 2026-08-13

- [x] Account `LogSink`, every `MemoryLogSink`/`JsonLineSink` operation,
  `LoggerOptions`, `Logger` construction/emission/child/counter/clock/redaction,
  `safeStringify`, `createLogger`, `metricsAuditSink`, `InstrumentOptions`,
  `instrumentDispatch`, kernel `safeNow` and `recordRequest` at their exact
  object, alias, callback, clock, binary64, JSON, async and effect boundaries.
- [x] Classify `LoggerOptions` and `InstrumentOptions` as erased
  `NO_RUNTIME_BEHAVIOR`; retain the other 23 active/pure scopes at their named
  blockers. No placeholder Fungi asset was created.
- [x] Treat `instrumentDispatch` as `ASYNC_HAPPY_PATH` with a mandatory
  serialized MetricsCollector sub-edge. It is neither parallel-pure nor one
  globally serial hard path.
- [x] Prove observability **36/36**, focused logger/kernel consumers **17/17**
  and TypeScript typecheck with zero failures and zero skips.
- [x] Update and verify both private skills after fresh negative probes proved
  two reusable hazards: dynamic `__proto__` assignment into `{}` is not exact
  record copying, and `JSON.stringify` can return `undefined` without throwing.
  Translation commit `ed2cc43` and authoring commit `dcd99f8` remain private
  and unpushed.
- [x] Priority logger integrity fix: `MemoryLogSink.records()` no longer exposes
  the live backing array; `packages-ts/galerina-observability/src/logger.ts:43-44`
  returns a detached snapshot. Hostile retained-alias injection, deletion and
  `clear()` isolation are covered at
  `packages-ts/galerina-observability/tests/logger.test.mjs:18-52`.
  Focused package typecheck/build/tests pass **39/39**.
- [!] Priority logger contract blocker: the direct writer guard at
  `packages-ts/galerina-observability/src/logger.ts:61-69` now prevents an
  injected `JsonLineSink` writer from escaping, with a one-attempt regression
  at `tests/logger.test.mjs:178-186`. RD-1237 still retains the owner contract
  for direct-loss and counter visibility; the current bounded package route is
  **59/59**. This is an implementation slice, not production authority.
- [x] Priority logger fail-closed fix: `packages-ts/galerina-observability/src/logger.ts:106`
  now validates runtime `minLevel` values through the closed `levelOrder` switch
  at `packages-ts/galerina-observability/src/logger.ts:186-193`, selecting named
  default `"info"` for invalid values. The hostile-runtime regression at
  `packages-ts/galerina-observability/tests/logger.test.mjs:64-70` proves
  `"verbose"` drops debug and retains info; focused package typecheck, build and
  logger tests pass (11/11, zero failures).
- [x] Snapshot retained `baseFields` with a shallow frozen copy at
  `packages-ts/galerina-observability/src/logger.ts:150-159`; the focused regression
  at `packages-ts/galerina-observability/tests/logger.test.mjs:128-137` mutates the
  caller-owned alias after construction and verifies later output remains unchanged.
  Focused package typecheck, build and tests pass **41/41** (`npm test`, zero
  failures, zero skips). Redaction, child logger, sink behavior, and the existing
  runtime `minLevel` fix remain covered. This earlier receipt predates the
  2026-09-21 direct-writer guard; see the current RD-1237 section above.
- [x] Logger redaction blocker: `#redactFields` now uses the bounded,
  cycle-safe descriptor-only clone at
  `packages-ts/galerina-observability/src/logger.ts:74-126,228-246`; nested
  protected values, cycles and hostile accessors are replaced fail-closed. The
  regressions at `packages-ts/galerina-observability/tests/logger.test.mjs:84-115`
  cover nested secrets and the package route is **50/50** with clean
  typecheck/build.
- [!] Logger failure-accounting blocker: `#emit` and `#safeNow` at
  `packages-ts/galerina-observability/src/logger.ts:195-227` count sink-write
  and record-construction/redaction failures through `#emit`, while `#safeNow`
  catches clock exceptions and returns `0` without incrementing that counter.
  RD-1238 confirms that one public counter is defensible only as an explicitly
  aggregate per-logger synchronous exception count; it cannot identify cause,
  delivery, loss, durability or health. The separation and
  negative/fractional/signed-zero clock contract need an owner decision and
  the complete direct vectors; RD-1237 remains separate and open.
- [x] Logger prototype-safety blocker: redaction now defines copied properties
  explicitly, so an own `__proto__` field cannot mutate the output prototype;
  hostile descriptors/cycles are refused at
  `packages-ts/galerina-observability/src/logger.ts:82-126,228-246`. The direct
  regression is `packages-ts/galerina-observability/tests/logger.test.mjs:98-115`.
- [x] Logger serialization contract fixed: `safeStringify` at
  `packages-ts/galerina-observability/src/logger.ts:268-288` preserves successful
  serialization and the existing circular-field fallback, while coalescing a
  hostile top-level/`toJSON() => undefined` result to the deterministic canonical
  JSON marker at `:268` and `:273`. The two runtime-negative regressions at
  `packages-ts/galerina-observability/tests/logger.test.mjs:149-164` prove both
  hostile inputs return that exact string. Focused package `npm test` passes
  **50/50** with zero failures and zero skips at that earlier receipt;
  `JsonLineSink` failure handling is now covered by the later RD-1237 slice,
  while failure accounting and the remaining authenticated/physical gates stay
  open.
- [x] Security boundary: RD-1239 is now implemented in the bounded
  `metricsAuditSink` composition. A metrics-only sink cannot reserve mandatory
  capacity; an explicit primary receipt sink receives the complete event before
  metrics observes it, with affine wrappers, commit-failure cancellation, and
  observer-failure isolation. The stale “off critical path/can never delay”
  claim is removed. Package evidence is **58/58**, including a kernel-level
  mandatory `503 audit_unavailable` control.
- [!] The primary receipt implementation, physical durability, independent
  review, and deployment authority are still open. Do not infer release,
  queue, corpus, or `.fungi` assurance from the bounded adapter tests.
- [ ] Retain TypeScript and every logger/kernel consumer until each exact active
  ABI and physical SLIDE/VOK proof exists. Focused evidence grants no whole-file
  retirement, production, release or push authority.
- [x] Run registered graph/index/roadmap/subway and other maintenance owners
  individually at Slice 247. The settled matrix reports 1,486/1,486 paths,
  100/201 package outputs, project 5/5, KB 4/4, semantic 3/3, 9,690 graph
  nodes / 9,898 edges with zero violations, 172 tools / 40 proofs, 147 Fungi
  files, 974 codes, 187/187 receipts, canonical counts 7/7 at 9,612, Golden
  11/11 and zero leak violations. Owner outputs are committed at `dba898ac`.
  Myco then indexed **5,542 files / 83,411 terms** and proves Slice 247 plus
  the audit-adapter blocker queryable. Codebase-memory remains `UNKNOWN` after
  `Transport closed`. Crash-linked aggregates were not run, so repository-wide
  closure remains `UNKNOWN`.

### Slices 218-222 text rendering and maintenance boundary - 2026-08-13

- [x] Retain private `cmp` at JavaScript UTF-16 String ordering and exact
  `-1/0/+1` return semantics. Frontend String comparison is not physical-profile
  parity.
- [x] Retain private `promLabel` at global JavaScript regex replacement over
  backslash, newline and quote code units.
- [x] Retain `renderMetricsPrometheus` at nested record/array traversal, exact
  label filtering/escaping, conditional series, binary64/counter rendering and
  deterministic Prometheus wire ordering/newlines. No placeholder Fungi asset
  was created.
- [x] Account `LogLevel` and `LogRecord` as erased
  `NO_RUNTIME_BEHAVIOR` declarations. They grant no filtering, redaction,
  clock provenance, open-field validation, JSON or sink authority.
- [x] Prove observability **36/36** and focused metrics/logger/kernel consumers
  **27/27**, both with zero failures and zero skips.
- [x] Review both private Fungi skills. `NO_SKILL_UPDATE` is correct because
  their exact-text, regex, physical-profile, exact-record, binary64, Option,
  open-value, provenance and wire-parity rules cover all five scopes.
- [ ] Define exact UTF-16 comparison/regex, external metric-label,
  binary64-to-text, nested record/array and Prometheus wire ABIs before
  reopening Slices 218-220.
- [ ] Retain TypeScript and every renderer/logger consumer. Focused evidence
  grants no whole-file retirement, production, release or push authority.
- [x] Run the registered retirement/queue, graph, inventory, index,
  component-health, status, roadmap/subway, count, receipt, Golden and leak
  owners individually at this Slice 222 boundary. Current checks report
  1,486/1,486 paths, 100/201 package outputs, 5/5 project outputs, 4/4 KB
  outputs, 9,658 graph nodes / 9,892 edges with zero integrity violations,
  172 tools / 40 proofs, 147 Fungi files, 3/3 semantic outputs with 974 tests,
  974 codes, three percentage sections, 5/5 subway outputs, 7/7 canonical
  consumers at 9,612 tests, 162/162 receipts and Golden 11/11. The crash-linked
  aggregate lanes were not run; repository-wide closure remains `UNKNOWN`.
- [x] Commit the exact owner outputs at `26223fa6` after the complete bounded
  freshness matrix passed. Refresh Myco once after that commit: **5,516 files /
  83,388 terms**, with Slice 222 queryable in seven governed files.
  Codebase-memory remains `UNKNOWN` while its transport is unavailable.

### Slices 208-217 metrics collector state - 2026-08-13

- [x] Retain `emptyStatusClasses`, `RouteAccumulator.constructor` and
  `RouteAccumulator.snapshot` at fresh mutable map identity, retained labels,
  nested histogram state, binary64 rates and ordered snapshot semantics.
- [x] Retain private `normaliseRoute` at open host input, query stripping,
  JavaScript-regex whitespace removal and 200 UTF-16-code-unit truncation.
- [x] Retain private `statusClassOf` at the complete JavaScript-number integer,
  division/floor, closed selector and absence boundary.
- [x] Account `MetricsCollectorOptions` as an erased
  `NO_RUNTIME_BEHAVIOR` declaration; it validates no route cap.
- [x] Retain `MetricsCollector.constructor`, `record`, `#routeAccumulator` and
  `snapshot` at their affine private maps/histograms, open observation ingress,
  multi-object mutation order, dynamic keys, sorting and exact object identity.
  No placeholder Fungi asset was created.
- [x] Prove observability **36/36** and focused metrics/kernel consumers
  **20/20**, both with zero failures and zero skips.
- [x] Review both private Fungi skills. `NO_SKILL_UPDATE` is correct because
  current exact-record, open-input, binary64, no-`try/catch`, collection-order,
  boundedness and mutable-state rules cover all ten scopes.
- [x] Close the priority metrics boundedness defect at
  `packages-ts/galerina-observability/src/metrics.ts:25-30,296-307`:
  `#routeAccumulator` now folds every post-cap method/route pair into one
  canonical `__overflow__/__overflow__` identity, so caller-controlled method
  labels cannot grow the map beyond `maxRoutes + 1`. The hostile-method
  regression at `packages-ts/galerina-observability/tests/metrics.test.mjs:111-127`
  proves one admitted series plus one overflow series after 100 distinct
  methods, with total/error/latency accounting conserved. The focused package
  route is **51/51** with clean typecheck/build; the separate audit-sink
  authority boundary remains open below.
- [ ] Define one exact external-label/status-map/binary64/Option/record ABI plus
  an affine metrics capability with ordered multi-object mutation, failure
  containment, snapshot sorting and retained identity before reopening these
  slices.
- [ ] Retain TypeScript and every route/consumer. Focused evidence grants no
  whole-file retirement, production, release or push authority.
- [ ] Defer aggregate graph/index/roadmap/subway owners and Myco refresh until
  Slice 222 under the approved 25-slice cadence. Repository-wide closure
  remains `UNKNOWN`; crash-linked aggregate lanes remain excluded.

### Slices 198-207 metrics types and histogram - 2026-08-13

- [x] Account `StatusClass`, `RequestObservation`, `LatencySnapshot`,
  `RouteMetric` and `MetricsSnapshot` as erased `NO_RUNTIME_BEHAVIOR`
  declarations. They grant no validation, exact-record, Option, binary64,
  array, status-map or external-label authority.
- [x] Retain private `Histogram.observe` at complete JavaScript-number
  validation, count/sum/min/max mutation, ordered first-bucket selection and
  overflow mutation.
- [x] Retain private `#percentile` and `snapshot` at live mutable-state reads,
  bounded cumulative traversal, binary64 interpolation/clamping/rounding,
  infinity-sentinel conversion and ordered snapshot materialization.
- [x] Retain private `clamp` and `round` at their complete JavaScript binary64
  semantics, including NaN/infinity/signed-zero and `Math.round` tie behavior.
  No placeholder Fungi asset was created.
- [x] Prove observability **36/36** and focused metrics/kernel consumers
  **20/20**, both with zero failures and zero skips.
- [x] Review both private Fungi skills. `NO_SKILL_UPDATE` is correct because
  their erased-declaration, exact-record, immutable-transport, binary64,
  no-NaN, bounded-iteration and mutable-active-state rules cover all ten
  scopes.
- [ ] Define an exact finite binary64 value/record/array ABI plus an affine
  mutable histogram capability. It must preserve ordered bucket traversal,
  count/sum/min/max updates, overflow, interpolation, rounding and immutable
  snapshot publication before reopening Slices 203-207.
- [ ] Add differential vectors for negative, NaN, infinities, signed zero,
  sub-millisecond values, half ties, large products, every bucket boundary and
  the overflow bucket before any numeric candidate is admitted.
- [ ] Retain TypeScript and every metrics route/consumer. Focused evidence
  grants no whole-file retirement, production, release or push authority.
- [ ] Defer aggregate graph/index/roadmap/subway owners and Myco refresh until
  Slice 222 under the approved 25-slice cadence. Repository-wide closure
  remains `UNKNOWN`; crash-linked aggregate lanes remain excluded.

### Slices 193-197 health execution and 25-slice maintenance - 2026-08-13

- [x] Retain `HealthRegistry.unregister` at both private mutable-map deletions,
  absent-key semantics and exact returned `this` identity.
- [x] Retain `liveness` and `readiness` at their distinct active maps/kinds and
  the complete asynchronous evaluation boundary.
- [x] Retain private `#evaluate` at ordered Map snapshot, all-check scheduling,
  order-preserving completion, open component-map construction and fail-closed
  aggregation.
- [x] Retain private `#runOne` at callback invocation, injected timer handle,
  Promise race, sync/async failure mapping and mandatory timer cleanup. No
  placeholder Fungi asset was created for any slice.
- [x] Prove observability **36/36** and focused health/kernel consumers
  **19/19**, both with zero failures and zero skips.
- [x] Review both private Fungi skills. `NO_SKILL_UPDATE` is correct because
  current mutable-object, active-capability, async-failure, bounded-iteration,
  Error-identity and cleanup-before-failure rules cover all five methods.
- [ ] Define an affine health-registry ABI with exact callback/key ownership,
  dual-map mutation, ordered snapshots, open component records, typed
  completion, timeout/cancellation, losing-work policy, exactly-once timer
  cleanup and registry identity before reopening Slices 193-197.
- [x] Close the priority health-contract defect at
  `packages-ts/galerina-observability/src/health.ts:138-165`. Injected timer
  cleanup failure now becomes the explicit typed `{ status: "DOWN", detail:
  "timer cleanup failed" }` result when the check otherwise derived `UP`; an
  already-derived `DOWN` result is preserved. Hostile cleanup coverage is at
  `packages-ts/galerina-observability/tests/health.test.mjs:64-78`, and the
  kernel route remains a status-only **503** at
  `packages-ts/galerina-observability/tests/kernel-integration.test.mjs:105-115`.
  The focused package route is **53/53** with clean typecheck/build.
- [ ] Retain TypeScript and every route/consumer. Focused evidence grants no
  whole-file retirement, production, release or push authority.
- [x] Run retirement/queue, graph, inventory, index, component-health, status,
  roadmap/subway and canonical-count owners individually at this Slice 197
  boundary. Current checks report 1,486/1,486 paths, 100/201 package outputs,
  5/5 project outputs, 4/4 KB outputs, 9,630 graph nodes with zero violations,
  172 tools / 40 proofs, 147 Fungi files, 3/3 semantic outputs with 974 tests,
  974 codes, three percentage sections, 5/5 subway outputs and 7/7 canonical
  count consumers at 9,612 tests.
- [x] Commit the refreshed owner outputs and rerun their exact checks at the
  owner-output build point. All registered bounded owners remain current after
  commit; no output self-staleness was observed.
- [x] Refresh Myco after the final authored/owner-output commits: **5,488 files
  / 83,364 terms**, with Slice 197 queryable in four governed files.
  Codebase-memory remains `UNKNOWN` after `Transport
  closed`; do not retry-storm or substitute another graph. Crash-linked
  aggregate lanes remain excluded, so repository-wide closure stays `UNKNOWN`.

### Slices 183-192 observability health ingress - 2026-08-13

- [x] Account `HealthStatus`, `HealthKind`, `ComponentHealth`, `HealthCheck`,
  `HealthReport` and `HealthRegistryOptions` as erased
  `NO_RUNTIME_BEHAVIOR` declarations; no type alias is mistaken for validation
  or an active callback/timer capability.
- [x] Retain private `coerce` at the open host-result, null/malformed-object,
  optional detail, UTF-16 length/slice and exact diagnostic boundary.
- [x] Retain `HealthRegistry` construction and liveness/readiness registration
  at mutable maps, binary64 timeout validation, timer/callback capabilities,
  replacement semantics and exact `this` identity.
- [x] Prove observability **36/36** and focused health/kernel consumers
  **19/19**, both with zero failures and zero skips.
- [x] Review both private Fungi skills. `NO_SKILL_UPDATE` is correct because
  their open-value, no-null, text-boundary, mutable-object, retained-capability
  and async-failure rules cover all ten slices.
- [ ] Define one affine health-registry and timer ABI with exact callback
  ownership, replacement/revocation, binary64 timeout validation, cancellation,
  typed terminal receipts and mutable object identity.
- [ ] Define an exact host-result ingress that distinguishes Boolean, valid
  record, null and malformed object inputs without passing a precomputed health
  verdict from the host.
- [ ] Retain TypeScript and all consumers. Focused fail-closed evidence grants
  no whole-file retirement, production or release authority.
- [ ] Defer graph/index/roadmap owners until the next approved 25-slice
  boundary. Repository-wide closure remains `UNKNOWN`; crash-linked aggregate
  lanes remain excluded.

### Slices 173-182 manifest and oracle boundary - 2026-08-13

- [x] Account `BridgeDomain`, `ToleranceWitness`, `BridgeManifest`,
  `BridgeAttestation` and `TernaryOracle` as erased `NO_RUNTIME_BEHAVIOR`
  declarations. No record or interface is treated as validation, cryptographic
  evidence, hardware proof or an active oracle capability.
- [x] Retain private `canonNum`, `canonicalManifestString` and
  `validateManifestShape` at their exact binary64/non-finite, optional-record,
  JSON pre-image, regex, nested-witness and typed failure-result exits.
- [x] Retain `oracleAgrees` at JavaScript ToInt32 over complete result records;
  ordinary Fungi integer equality is not equivalent.
- [x] Retain `src/index.ts` until its four runtime exports and consumers move
  through an admitted Fungi/SLIDE public module identity.
- [x] Prove neutral contract **12/12**, Tower-Citizen **515/515**, C++ bridge
  **21/21** and BitNet bridge **7/7**, all with zero failures and zero skips.
- [x] Review both private Fungi skills. `NO_SKILL_UPDATE` is correct: current
  exact-wire, no-NaN, numeric-coercion, cryptographic-evidence,
  active-capability and whole-file consumer-switch rules cover all ten slices.
- [ ] Define an exact manifest wire/profile with property absence, ordered
  extension tiers, binary64, regex, nested witness, JSON text and typed failure
  identity before reopening Slices 177-179.
- [ ] Define exact ToInt32 and complete `BridgeResult` admission before
  reopening Slice 181; include fractions, signed zero, large magnitudes,
  infinities and NaN at the host boundary without admitting NaN into Fungi.
- [ ] Retain all TypeScript and consumers. No declaration accounting or focused
  evidence grants whole-file retirement, production or release authority.
- [ ] Defer graph/index/roadmap owners until the next approved 25-slice
  boundary. Repository-wide closure remains `UNKNOWN`; crash-linked aggregate
  lanes remain excluded.

### Slices 168-172 neutral bridge boundary - 2026-08-13

- [x] Classify `InferenceBridge`, `BridgeRegistry`, `DeterminismMode` and
  `CertificationProfile` as erased `NO_RUNTIME_BEHAVIOR` declarations. They
  account TypeScript scope but do not implement active bridge, registry,
  determinism or certification behavior.
- [x] Classify `assertDeterminism` as
  `BLOCKED_BY_TYPED_BRIDGE_RESULT_AND_ERROR_IDENTITY_ABI`; no host-projected
  ternary/deterministic Booleans or placeholder Fungi asset were accepted.
- [x] Prove both package typechecks, neutral contract **12/12**, focused
  consumers **27/27**, and complete Tower-Citizen **515/515** with zero skips.
- [x] Review both private Fungi skills. `NO_SKILL_UPDATE` is correct because
  their exact-record, external-vocabulary, independent-evidence,
  active-capability, affine-lease and JavaScript Error-identity rules cover the
  five slices.
- [ ] Define the exact neutral bridge registry and execution lease: injective
  external keys, duplicate/refusal policy, ownership/revocation, complete
  result records, authenticated determinism evidence and typed failures.
- [ ] Preserve the exact `assertDeterminism` Error identity and message mapping,
  or explicitly version a new typed failure contract with differential proof.
- [ ] Retain TypeScript and every consumer. No declaration accounting, focused
  test or immutable record grants retirement, production or release authority.
- [x] Run the registered retirement/queue, package/project/KB/semantic graph,
  dev-tool/Fungi inventory, code-index, component-health, status and
  roadmap/subway owners individually at this 25-slice boundary. Current checks
  pass at 1,486/1,486 retirement paths, 100/201 package outputs, 5/5 project
  outputs, 4/4 KB outputs, 3/3 semantic outputs, 147 Fungi files, 974 codes and
  5/5 subway outputs. Crash-linked `graph-all`, full tooling, normal
  phase-close and monolithic memory evaluation were not invoked;
  repository-wide closure remains `UNKNOWN`.
- [x] Refresh Myco after the generated-owner commit: **5,460 files**, with
  Slice 172 queryable. Codebase-memory returned `Transport
  closed`; its exact final-HEAD freshness remains `UNKNOWN` and no retry storm
  is authorized.

### Slices 158-167 hybrid and neutral bridge types - 2026-08-13

- [x] Classify `signManifestHybrid`, `verifyAttestationHybrid` and
  `attestBridgeHybrid` at the canonical-byte, Ed25519/ML-DSA-65, context,
  dynamic-loader, async-failure, key-custody and active bridge-lease exits. No
  placeholder Fungi asset was created.
- [x] Follow the Tower compatibility shim to the neutral contract owner and
  account `PrecisionTechnique`, `QuantizationMethod`, `SchedulingTechnique`,
  `InferenceOpClass`, `FixedScale`, `BridgeOp` and `BridgeResult` as erased
  `NO_RUNTIME_BEHAVIOR` declarations rather than fabricated executable work.
- [x] Prove both package typechecks, neutral contract **12/12**, focused
  consumers **37/37**, and complete Tower-Citizen **515/515** with zero skips.
- [x] Apply the RD-0826 skill-review hook. The private translation skill now
  enforces fixed-work/time-boxed separation, two-point parity, injective VOK
  evidence and Lyth/SLIDE admission at `1bd80388`; the writing skill now
  enforces wraparound/float/constant-flow cautions, discriminating KATs and K3
  AND-first mandatory authority folds at `96054a97`. Both hostile suites pass
  **5/5** and both release audits pass; neither repository was pushed.
- [ ] Define one exact neutral Fungi ABI for the string vocabularies and bridge
  records before converting their consumers: preserve external spelling,
  exhaustive injective tags, terminal surplus refusal, binary64, integer width,
  typed-array/handle ownership, Option/property absence and record shape.
- [ ] Add isolated hybrid signing/verifier services and affine bridge leases
  with canonical bytes, registered suites/context, key custody, revocation,
  freshness, cancellation and typed failure receipts before reopening Slices
  158-160.
- [ ] Retain TypeScript and every consumer. Declarations marked
  `NO_RUNTIME_BEHAVIOR` are accounted scope, not proof that their containing
  TypeScript files or external ABI can retire.
- [ ] Defer aggregate graph/index, roadmap/subway, retirement and queue owners
  until Slice 172. Repository-wide closure remains `UNKNOWN`; crash-linked
  aggregate lanes remain excluded.

### Slices 148-157 audit options and attestation boundary - 2026-08-13

- [x] Classify `AuditFilter` and `AuditLoggerOptions` at their optional-record,
  binary64/truthiness/slice, callback, clock and active-egress exits.
- [x] Classify `AttestationPolicy`, `AttestationResult`, `attestationHash`,
  `signManifest`, `verifyAttestation`, `generateAttestationKeypair`,
  `attestBridge` and `generateHybridAttestationKeypair` at their exact
  manifest/wire, crypto, key-custody, randomness, revocation and active-object
  exits. No placeholder Fungi asset was created.
- [x] Conserve the existing `pq-admission-policy.fungi` as a narrower policy
  twin. It folds already verified facts; it does not implement Ed25519,
  ML-DSA-65, hashing, key generation, revocation access or bridge delegation.
- [x] Prove TypeScript typecheck, focused **67/67**, and complete Tower-Citizen
  **515/515** with zero skips.
- [x] Update both private Fungi skills with a test-enforced independent
  cryptographic-evidence boundary at `b53365f` and `b01d64e`. A caller- or
  host-computed signature-valid Boolean, scalar tag or unsigned record is not
  cryptographic parity. No skill repository was pushed.
- [ ] Add exact optional String/binary64 records, authenticated callbacks,
  canonical manifest bytes, registered hash/signature suites, isolated key
  custody/entropy, revocation/freshness and leased bridge-capability ABIs before
  reopening these conversions.
- [ ] Keep TypeScript and every caller active. No policy twin, focused test,
  signature-valid Boolean or immutable record grants a consumer switch,
  retirement, signing, production, release or push authority.
- [ ] Defer retirement/queue, aggregate graph/index, roadmap/subway and Myco
  owners until Slice 172 under the approved 25-slice cadence. Repository-wide
  closure remains `UNKNOWN` and crash-linked aggregate lanes remain excluded.

### Compute-mix, verification and unimprovable-core R&D intake - 2026-08-13

- [x] Index the owner-adjudicated RD-0811..RD-0836 compute-mix programme as
  planning evidence. This intake does not turn a benchmark, Grok review,
  mathematical identity or recommendation into compiler/runtime authority.
- [ ] Build the proof-licensed lowering backlog behind admitted VPEG rule
  schemas and per-instance certificates: modulo-2^32 `Math.imul`, range-proven
  float-to-uint32 coercions, the four-way branchless select and fixed-work
  contracts. Preserve exact JavaScript binary64 behavior outside every proven
  domain; never generalize the `Math.floor` result to arbitrary values.
- [ ] Prototype the RD-0822 emitter strength reduction only after its exact
  semantic/profile/toolchain/target/policy identity, independent oracle,
  hostile witnesses, differential parity and rollback path are specified.
  The measured **1.435x** headroom is an R&D result, not a production promise.
- [ ] Apply the RD-0832 redundant-verification ladder to future numeric work:
  at least two independent methods for numeric claims, three for parity
  contracts, exhaustive proof for a bounded uint32 domain when practicable,
  and an independently derived second equation when a cheap checker exists.
  Use an independent specification reading or evaluator such as SoftFloat to
  address common-mode interpretation risk rather than adding same-library
  implementations.
- [ ] Add compute-then-verify gates only where verification is genuinely
  cheaper and preserves the stated error model: Freivalds for eligible matrix
  products, exact `Ax=b`, and sort-plus-permutation checking. Price the
  Freivalds round count from claim volume and error budget; never relabel its
  one-sided probabilistic acceptance as deterministic proof.
- [ ] Keep learned DFE/GNN components proposal-only. A statistical result may
  suggest a schedule or lowering but cannot issue a certificate, authorize an
  effect or bypass VOK/Lyth-Weaver. Require bit-reproducible construction or an
  independent exact verifier before any proposed result is reused.
- [ ] Treat RD-0836 theorem, forced-soundness, open-problem, current-physics and
  governance-freeze rows as separate guard classes. In particular retain
  Verdict/Trit brand separation, no governance XOR, boundary-only `0 -> deny`,
  complete mediation and fail-closed gates. A proposed improvement to those
  rows requires a re-derived theorem, extraordinary open-problem evidence,
  new hardware evidence or owner ceremony as appropriate.
- [ ] Finish the parked measured-work follow-ups independently of conversion:
  rebuild the C++ control, re-pin SLIDE, split the chart, obtain second-machine
  parity, and add PLU/NTT/matching gates only when matching kernels exist.
- [x] Review the RD-0826 skill suggestions at the next slice-close skill hook.
  Do not teach an unbuilt optimization as current `.fungi` syntax, semantics
  or authority. Reusable source-proven rules were added with hostile tests at
  `1bd80388` and `96054a97`; both repositories remain private and unpushed.
- [ ] Admit the separate RD-0837 maths companion only after its current
  untracked KB file is committed and passes the KB preflight; until then it is
  visible external drift, not an adopted Galerina input.

### RD-0843 virtual-trit representation sandbox - post-.fungi R&D - 2026-08-13

- [x] Superseded as the current routing source by private RD-0855 and the
  2026-08-15 architecture-reset checkpoint at the top of this file. Retain this
  section only as the original experiment brief.
- [x] Carry forward the invariant semantic domain, Verdict/Trit separation,
  scalar differential oracle and refusal/evidence/illegal-state parity.
- [x] Replace the undifferentiated width sweep with the adopted physical profile
  sequence **1 -> 64 -> 256**. Width 32 is a compatibility fallback; 128, 512
  and adaptive/vector-length forms remain benchmark-only and cannot authorize
  execution without a later owner decision.
- [x] Require target, security and crypto policy to be bound into admission.
  Unsupported profiles refuse or trigger a newly identified admission plan;
  they never silently weaken, reinterpret or rescue an executing plan.
- [ ] Keep the open RD-0840 `enforceDrift(physicalMs, ticksPerMs)` fourth-erasure
  cell separate: an omitted/`undefined` or `NaN` rate makes drift `NaN`, so the
  strict `Math.abs(drift) > max` test can allow a large divergence. It is related
  typed-above/open-below R&D context, not evidence for or part of RD-0843.

### Slices 143-147 audit closure and 25-slice maintenance boundary - 2026-08-13

- [x] Classify `AuditLogger.query`, `logTransition` and `getLifecycle` at their
  host-ledger, parse/filter/slice, binary64/Option/record, active append,
  unknown-value coercion and typed-array fold exits.
- [x] Classify `TowerAuditEvent` and `EgressSink` at their complete open event
  record and retained effect-capability exits.
- [x] Prove TypeScript typecheck, five focused files **64/64**, and complete
  Tower-Citizen **515/515** with zero skips.
- [x] Review both private Fungi skills; `NO_SKILL_UPDATE` is correct at
  `1480843` and `b21ff6e` because their malformed-path, no-`try/catch`, exact
  record/wire, immutable-transport and active-effect rules cover this group.
- [ ] Priority security investigation: replace `AuditLogger.query()` silently
  dropping malformed JSONL rows with a fail-closed or explicit quarantine
  contract. Add hostile-ledger corruption/tampering tests, bounded diagnostics,
  recovery semantics and an anti-neutering test before changing runtime code.
- [ ] Add exact host-ledger query, binary64/Option/open-record, array/coercion
  and affine egress-capability ABIs before reopening these conversions.
- [ ] Keep TypeScript and every caller active; no consumer switch, retirement,
  production, release, signing or push authority follows.
- [x] Run the registered bounded Slice 147 conversion, semantic, project,
  package, KB, code-index, component-health, status, roadmap/subway, canonical
  count, path-leak and private-document owners. Current checks pass: retirement
  and queue 1,486/1,486; semantic 3/3; project 5/5; package 100/201; KB 4/4;
  roadmap 5/5; canonical 7/7 at 9,612; receipts 87/87; path/private leaks zero.
- [x] After the generated owner commit, refresh Myco: **5,432 files / 83,327
  terms**, with the Slice 147 blocker queryable. One moderate codebase-memory
  refresh returned `Transport closed`; exact graph-HEAD freshness therefore
  remains `UNKNOWN` without a retry storm.
- [ ] Dev-tool ergonomics: give registered owners a consistent non-mutating
  `--help` contract. Several currently reject it, while retirement/code-index
  interpret a no-mode invocation as generation; add CLI tests before changing.

### Slices 133-142 TPL introspection and audit adjudication - 2026-08-13

- [x] Classify `TPLSimulator.snapshot` and `packedByteLength` at their exact
  authenticated packed-memory, array-allocation and mutable-instance exits.
- [x] Classify the `AuditLogger` constructor, `append`, `flush` and
  `pendingCount` at their clock, callback, JSON, filesystem, governed-egress,
  durability, buffer-ordering and live-object boundaries.
- [x] Classify `load`, `exec`, `trap` and `erase` at their exact audit-record,
  open-record spread/collision, optional-property/wire and append-effect exits.
- [x] Verify the pinned SLIDE surface honestly: bounded immutable `Array<Int>`
  and records exist, but do not authorize mutable state or effects.
- [x] Prove TypeScript typecheck, five focused files **63/63**, and complete
  Tower-Citizen **515/515** with zero skips.
- [x] Update both private Fungi skills with the reusable immutable-transport
  versus active-authority rule; 3/3 tests, release audits and structure checks
  pass at `1480843` and `b21ff6e`, with no push.
- [ ] Add explicit mutable-object, authenticated clock/sequence, callback,
  JSON/wire, filesystem-durability and governed-egress ABIs before reopening.
- [ ] Decide whether `trap`'s caller-supplied details are intentionally allowed
  to overwrite fixed `violation`/`rollbackStatus`; any contract change needs
  its own security review and differential tests.
- [ ] Keep TypeScript and every caller active; no consumer switch, retirement,
  production, release, signing or push authority follows.
- [ ] Defer aggregate roadmap, subway, project-graph, code-index and re-index
  owners to Slice 147 under the owner-approved 25-slice cadence.

### Slices 123-132 TPL support and bulk-operation adjudication - 2026-08-13

- [x] Classify `SecurityTrap` and `TPLIntegrityFault` as
  `BLOCKED_BY_JAVASCRIPT_ERROR_IDENTITY_ABI`; preserve class identity,
  `instanceof`, name, exact message, stack/cause observations and catch routes.
- [x] Classify `TritState` and nominal `Trit` at their arithmetic enum-object
  and brand exits; never substitute governance Verdict or unbranded Int.
- [x] Classify `encodeTrit`, `decodeTrit` and `assertTrit` at their exact
  binary64, arithmetic-brand, two-bit encoding and JavaScript-fault exits.
- [x] Classify `tmacVector`, `loadWeights` and `erase` at their stateful
  typed-array, numeric-array mutation and transactional reset-capability exits.
- [x] Prove TypeScript typecheck, the five focused files **56/56**, and complete
  Tower-Citizen **515/515** with zero skips.
- [x] Update both private Fungi skills with the reusable exact JavaScript Error
  identity rule; private 3/3 tests and release audits pass at `8a418cd` and
  `c065986`, with no push.
- [ ] Add an explicit, independently admitted Error-identity mapping before
  translating classes or catch routes whose behavior observes host Error facts.
- [ ] Add exact arithmetic-Trit, binary64, typed-array/memory and active
  capability transaction ABIs before reopening the remaining slices.
- [ ] Keep TypeScript and every caller active; no consumer switch, retirement,
  production, release, signing or push authority follows.
- [ ] Defer aggregate roadmap, subway, project-graph, code-index and re-index
  owners to Slice 147 under the owner-approved 25-slice cadence.

### Slices 113-122 TPL state-boundary adjudication - 2026-08-13

- [x] Classify arithmetic `consensusTrit` as
  `BLOCKED_BY_ARITH_TRIT_BRAND_ABI`; preserve its three branded inputs/result
  and the fact that majority can outvote a deny-shaped input.
- [x] Classify private `tritBitShift` as
  `BLOCKED_BY_BINARY64_BITWISE_INDEX_ABI`; do not narrow JavaScript remainder,
  division and bitwise coercion to physical signed i32.
- [x] Classify the `TPLSimulator` constructor and `setScale` at their exact
  active-object, typed-memory, binary64 and mutable-instance ABI exits.
- [x] Classify `verifyIntegrity`, `boundsCheck`, `getTrit`, `eraseOnTrap`,
  `setTrit` and `gate` at their exact typed-memory, failure-ordering,
  higher-order, governance and audit boundaries.
- [x] Prove TypeScript typecheck, the four focused files **49/49**, and complete
  Tower-Citizen **515/515** with zero skips.
- [x] Update both private Fungi skills with the reusable cleanup-before-failure
  rule; private 3/3 tests and release audits pass at `75701e0` and `57c3a4e`,
  with no push.
- [ ] Add exact arithmetic-Trit, binary64, mutable typed-memory, active
  capability and effect transaction ABIs before reopening individual slices.
- [ ] Prove exactly-once cleanup, cleanup-failure behavior and state erasure
  before any typed failure crosses the physical VOK boundary.
- [ ] Keep TypeScript and every caller active; no consumer switch, retirement,
  production, release, signing or push authority follows.

### Dependency deduplication and root-workspace migration - 2026-08-13

- [x] Verify the current layout rather than assume hoisting: the repository
  root and `packages-ts/` have no `node_modules`; 95 package-level
  dependency trees and 97 package-owned lockfiles exist.
- [x] Confirm the current flat-package topology gate is green only as a
  pre-SLIDE debt ratchet; it is not evidence that dependencies are deduplicated.
- [ ] Design one root workspace/lock owner that preserves all 101 canonical
  package identities, independent package release boundaries and the one
  explicitly deferred nested native package.
- [ ] Derive and compare exact package/version/integrity tuples before and
  after hoisting; refuse peer-resolution changes, undeclared ambient imports,
  lifecycle-script widening or removal of package isolation.
- [ ] Prove clean install, build, focused package execution, Windows CI and the
  flat-package/root-lock security gates before removing any package-level
  `node_modules` or lockfile.
- [ ] Make removal recoverable and bounded; never recursively delete dependency
  trees until the replacement root install and rollback evidence are complete.

### Slices 103-112 arithmetic-Trit brand adjudication - 2026-08-13

- [x] Classify `asTrit` as
  `BLOCKED_BY_ARITH_TRIT_BRAND_BINARY64_ABI`; preserve its sole-mint role,
  complete JavaScript-number guard and distinct arithmetic identity.
- [x] Classify raw internal `negTrit`, `minTrit` and `maxTrit` as
  `BLOCKED_BY_BINARY64_TRIT_GUARD_ABI`; existing typed Verdict proof is not
  parity for their binary64 validation and shared-face contract.
- [x] Classify branded `negT`, `sumTrit`, `xorTrit`, `carryTrit` and `mulTrit`
  as `BLOCKED_BY_ARITH_TRIT_BRAND_ABI`; plain Int erases identity and Verdict
  crosses an authority boundary.
- [x] Classify `addTrit` as `BLOCKED_BY_ARITH_TRIT_RECORD_ABI`; preserve exact
  `{ sum: Trit; carry: Trit }` shape and member identities without host packing.
- [x] Prove the authority hazard: arithmetic `sumTrit(-1,-1)` returns `+1`, so
  arithmetic Trit must never be substituted for governance Verdict.
- [x] Verify TypeScript typecheck, focused arithmetic/governance **19/19**,
  direct branded-entry probe **7/7**, and Tower-Citizen **515/515** with zero
  skips.
- [x] Update both private Fungi skills with the reusable semantic-brand rule;
  private audits pass at `4079723` and `1d22556`, with no push.
- [ ] Add a nominal arithmetic-Trit Fungi/GIR/SLIDE/VOK ABI with distinct
  physical type identity, then reopen the branded operations individually.
- [ ] Add source-equivalent binary64 guard admission and an exact branded
  two-member record ABI before reopening the raw guards or `addTrit`.
- [ ] Keep TypeScript and all callers active; no consumer switch, retirement,
  production, release, signing or push authority follows.

### Slices 99-102 tensor, consensus and confidence adjudication - 2026-08-13

- [x] Classify `vAndTensor` as
  `BLOCKED_BY_TYPED_ARRAY_TRAVERSAL_ABI`; preserve exact `Int8Array` identity,
  length, indexed validation, allocation and typed-array output.
- [x] Classify `vAndTensor2D` as
  `BLOCKED_BY_TYPED_ARRAY_BINARY64_SHAPE_ABI`; do not narrow JavaScript-number
  shape validation and multiplication to signed i32.
- [x] Classify `consensusTritN` as
  `BLOCKED_BY_VERDICT_ARRAY_ACCUMULATOR_ABI`; preserve arbitrary length,
  malformed-element refusal, signed accumulation and empty/tie→Unknown.
- [x] Classify `collapseConfidence` as
  `BLOCKED_BY_BINARY64_CONFIDENCE_RECORD_ABI`; keep NaN out of Fungi source and
  do not relabel host rejection as the source's typed Unknown result.
- [x] Verify the two focused files at 15/15 and retain the fresh complete
  Tower-Citizen result at 515/515 with zero skips.
- [x] Review both private Fungi skills; `NO_SKILL_UPDATE` is correct at
  `dc2ef82f` and `30eb4dd3` because their existing container, numeric-domain,
  no-NaN and no-host-projection rules already cover this group.
- [ ] Reopen individual scopes only after their exact physical container or
  binary64 ABI exists and passes independent SLIDE/VOK proof.
- [ ] Keep TypeScript and all callers active; no consumer switch, retirement,
  production, release, signing or push authority follows.

### Slices 96-98 verdict-boundary adjudication - 2026-08-13

- [x] Classify Tower-Citizen `collapse` and `authorize` as
  `SUPERSEDED_BY_EXISTING_FUNGI`; reuse the package-owned
  `authorization-boundary.fungi` flows and create no duplicates.
- [x] Verify both direct K3 proofs at 2/2 each and both physical SLIDE/VOK
  lanes at 1/1 each with zero skips, typed receipts, hostile argument refusal,
  exhaustion refusal and source/artifact mutation refusal.
- [x] Verify the complete Tower-Citizen package at 515/515 with zero skips.
- [x] Classify `decideAtBoundary` as
  `BLOCKED_BY_OPTION_RECORD_CALLBACK_ABI`; preserve its exact structured
  record, nullable diagnostic and optional exactly-once callback behavior.
- [x] Review both private Fungi skills; `NO_SKILL_UPDATE` is correct at
  `dc2ef82f` and `30eb4dd3` because existing reuse, K3, Option/record, effect
  and no-host-projection rules already govern this group.
- [ ] Reopen Slice 98 only after a reviewed physical Option/record/callback
  ABI can be published and independently verified through VOK.
- [ ] Keep TypeScript and all callers active; no consumer switch, retirement,
  production, release, signing or push authority follows.

### Slice 95 anyOf array-fold adjudication - 2026-08-13

- [x] Adjudicate Tower-Citizen `anyOf` as
  `BLOCKED_BY_VERDICT_ARRAY_FOLD_ABI`; create no placeholder Fungi asset.
- [x] Preserve arbitrary-length Verdict-array, empty→Unknown, single-element,
  K3-maximum fold and malformed-element behavior. Tower-Citizen remains green
  515/515; scalar Slice 92 evidence is not relabelled as array parity.
- [x] Review both private Fungi skills; `NO_SKILL_UPDATE` is correct at
  `dc2ef82f` and `30eb4dd3`.
- [x] Verify 35/35 governed receipts; the no-code decision leaves the generated
  census unchanged at 1,486 paths, 147 Fungi sources and 974 semantic tests.
- [ ] Reopen with Slice 94 only after a bounded physical `Array<Verdict>` ABI
  and independent VOK proof exist.
- [ ] Keep TypeScript and all callers active; host projection is refused.

### Slice 94 allOf array-fold adjudication - 2026-08-13

- [x] Adjudicate Tower-Citizen `allOf` as
  `BLOCKED_BY_VERDICT_ARRAY_FOLD_ABI`; create no placeholder Fungi asset.
- [x] Preserve the exact blocker: arbitrary-length `readonly Verdict[]`,
  empty→Unknown, single-element identity, nonempty K3-minimum reduction and
  malformed-element refusal cannot be represented by the current scalar
  Bool/Verdict physical profile. Tower-Citizen remains green 515/515.
- [x] Review both private Fungi skills at `dc2ef82f` and `30eb4dd3`;
  `NO_SKILL_UPDATE` is correct because their container-ABI and
  no-host-projection rules already require this refusal.
- [x] Verify 34/34 governed receipts while the generated census remains
  1,486/1,486 paths, 147 Fungi sources, seven scoped candidates, 856 blockers
  and 974 semantic test nodes.
- [ ] Add and independently admit a bounded physical `Array<Verdict>` ABI with
  exact length/index semantics and resource limits before reopening `allOf`.
- [ ] Keep TypeScript and every caller active; host-precomputed empty/minimum
  scalars are not source-equivalent and cannot authorize conversion.

### Slice 93 vAnd supersession - 2026-08-13

- [x] Classify Tower-Citizen `vAnd` as
  `SUPERSEDED_BY_EXISTING_FUNGI`; do not add a duplicate
  `verdict-and.fungi` implementation.
- [x] Bind the exact exported helper and compare it plus the existing
  `effective-verdict.fungi` flow against all nine literal K3-minimum rows. The
  direct proof passes 2/2 and Tower-Citizen passes 515/515 with zero skips.
- [x] Rerun the existing physical SLIDE/VOK minimum proof with the pinned
  sibling SLIDE path: 1/1 with zero skips.
- [x] Refresh the bounded Slice 93 owners: 1,486/1,486 executable-family
  paths, 147 Fungi sources, seven scoped candidates, 856 blockers, 33/33
  governed receipts and 974 semantic test nodes.
- [x] Review both private Fungi skills at `dc2ef82f` and `30eb4dd3`.
  `NO_SKILL_UPDATE` is correct because duplicate-search, typed-K3,
  exhaustive-vector and supersession guidance already cover this result.
- [ ] Keep TypeScript and its callers active; exact semantic reuse is not
  whole-file retirement or a consumer switch.
- [ ] Keep final codebase-memory freshness `UNKNOWN` until its service recovers
  and returns an exact final-HEAD receipt.

### Slice 92 typed K3 maximum conversion - 2026-08-13

- [x] Add the package-owned reference candidate
  `galerina-tower-citizen/src/self-hosted/verdict-or.fungi` without changing
  the TypeScript export, callers or authority boundary.
- [x] Preserve `Verdict x Verdict -> Verdict` and all nine Kleene-maximum rows
  through the independent TypeScript oracle, checked Fungi, physical `.slide`
  publication, VOK re-admission and typed receipt verification. Tower-Citizen
  passes 513/513 and the exact physical lane passes 1/1.
- [x] Refuse non-K3, missing, surplus and wrong-type arguments, exhausted work,
  changed source/artifact and altered typed receipts without fallback or
  authority release.
- [x] Review both private Fungi skills at `dc2ef82f` and `30eb4dd3`.
  `NO_SKILL_UPDATE` is correct because their existing typed-K3, exhaustive
  check, physical-proof and hostile-input rules already cover this result.
- [x] Refresh the bounded retirement and queue owners after Slice 92:
  1,485/1,485 executable-family paths, 147 Fungi sources, seven scoped
  candidates, 855 blockers, 32/32 governed receipts and 973 semantic test
  nodes. These focused facts do not replace the still-UNKNOWN repository-wide
  closure lane.
- [ ] Keep TypeScript and its consumers active until an explicit consumer
  switch, whole-file accounting and retirement proof authorizes removal.
- [ ] Replace the crash-linked monolithic repository lane with a bounded,
  resumable owner before claiming repository-wide closure; focused Slice 92
  evidence does not substitute for that missing aggregate.
- [ ] Retry the moderate codebase-memory refresh after the graph service
  recovers. Both final attempts returned `Transport closed`; keep exact
  final-HEAD navigation freshness `UNKNOWN`. The readable Myco index (5,354
  files / 83,226 terms) does not prove Git-HEAD equivalence.

### Slice 91 typed K3 substrate minimum conversion - 2026-08-13

- [x] Add the package-owned reference candidate
  `galerina-tower-citizen/src/self-hosted/effective-verdict.fungi` without
  changing the TypeScript export, callers or authority boundary.
- [x] Preserve `Verdict x Verdict -> Verdict` and all nine Kleene-minimum rows
  through the independent TypeScript oracle, checked Fungi, physical `.slide`
  publication, VOK re-admission and typed receipt verification. Tower-Citizen
  passes 511/511 and the exact physical lane passes 1/1.
- [x] Refuse non-K3, missing, surplus and wrong-type arguments, exhausted work,
  changed source/artifact and altered typed receipts without fallback or
  authority release.
- [x] Review both private Fungi skills at `dc2ef82f` and `30eb4dd3`.
  `NO_SKILL_UPDATE` is correct because their existing typed-K3, exhaustive
  check, physical-proof and hostile-input rules already cover this result.
- [x] Refresh the bounded owners after Slice 91: 1,484/1,484 executable-family
  paths, 146 Fungi sources, seven scoped candidates, 854 blockers, 31/31
  governed receipts and 971 semantic test nodes. These focused facts do not
  replace the still-UNKNOWN repository-wide closure lane.
- [ ] Keep TypeScript and its consumers active until an explicit consumer
  switch, whole-file accounting and retirement proof authorizes removal.
- [ ] Replace the crash-linked monolithic repository lane with a bounded,
  resumable owner before claiming repository-wide closure; focused Slice 91
  evidence does not substitute for that missing aggregate.

### Slice 90 typed K3 negation conversion - 2026-08-13

- [x] Add the package-owned reference candidate
  `galerina-tower-citizen/src/self-hosted/verdict-not.fungi` without changing
  the TypeScript export, callers or authority boundary.
- [x] Preserve `Verdict -> Verdict` and the complete K3 NOT table through the
  independent TypeScript oracle, checked Fungi, physical `.slide` publication,
  VOK re-admission and typed receipt verification. Tower-Citizen passes 509/509
  and the exact physical lane passes 1/1.
- [x] Refuse non-K3, missing, surplus and wrong-type inputs, exhausted work,
  mutated source/artifact and altered typed receipts without fallback or
  authority release.
- [x] Update and verify both private Fungi skills at `dc2ef82f` and `30eb4dd3`
  with the canonical `flip` versus pinned physical-profile distinction. No
  publication or push authority follows.
- [x] Refresh the bounded owners after Slice 90: 1,483/1,483 executable-family
  paths, 145 Fungi sources, seven scoped candidates, 853 blockers, 30/30
  governed receipts and 969 semantic test nodes. These focused facts do not
  replace the still-UNKNOWN repository-wide closure lane.
- [ ] Keep TypeScript and its consumers active until an explicit consumer
  switch, whole-file accounting and retirement proof authorizes removal.
- [ ] Add direct canonical `flip(verdict)` parsing/lowering to the independent
  SLIDE checked-Fungi profile before claiming direct physical `flip` support.

### Slice 89 documentation path conversion - 2026-08-13

- [x] Add the package-owned reference candidate
  `galerina-devtools-impact/src/self-hosted/documentation-path.fungi` without
  changing the MJS export surface or production caller.
- [x] Prove the fixed `docs/` prefix and three exact root-file rules through
  the live MJS oracle, checked Fungi, GIR, signed Wasm and physical SLIDE/VOK.
  Impact passes 9/9 and the governed physical lane passes 10/10.
- [x] Review both private Fungi skills. No update is required because their
  existing prefix, exhaustive-match, physical-proof and retirement rules cover
  the candidate.
- [ ] Keep the MJS source and `buildImpactPlan` consumer active until an
  explicit consumer-switch and retirement proof authorizes removal.

### Slice 88 Myco search-outcome adjudication - 2026-08-13

- [x] Reconcile the generated seven-candidate queue against the live register;
  all seven are previously adjudicated, so none was reused as a false new
  conversion.
- [x] Adjudicate `galerina-tools-myco/src/query/search.ts#isError` as
  `BLOCKED_BY_VENDOR_CUSTODY_AND_DYNAMIC_PROPERTY_PRESENCE_ABI`. No placeholder
  `.fungi` asset was created; Myco passes 80/80 and the exact SLIDE record ABI
  passes 4/4.
- [x] Update and verify the private translation skill at `2902c2a` with
  reusable read-only mirror and dynamic property-presence rules. The writing
  skill needs no change because no Fungi source was authored.
- [ ] Rework Myco upstream to an explicit discriminated result, re-vendor the
  exact governed revision, and admit a closed heterogeneous variant ABI before
  reopening Slice 88.

### Slice 83 status, R&D intake and housekeeping - 2026-08-13

- [x] Historical checkpoint only. It is not a current resume pointer; use the
  first dated section of this file and resolve the live Git and index heads.
- [x] Publish the current conversion/assurance write-up at
  `docs/reports/galerina-conversion-and-assurance-status-2026-08-13.md`.
- [x] Reconcile the live conversion register through Slice 83: 1,480/1,480
  executable-family paths classified and 23/23 governed slice receipts valid.
- [x] Record RD-0802..0808 (excluding category guards) and RD-0810 as accepted
  evidence, with RD-0799 limited and RD-0797/0798/0800/0801/0809 non-authorizing.
- [x] Complete Slices 84-87 as four exact fail-closed boundary adjudications;
  no placeholder Fungi assets were created and 27/27 governed receipts pass.
- [x] Complete Slice 88 as an exact fail-closed vendor-custody and dynamic
  object-union adjudication; 28/28 governed receipts pass after publication.
- [x] Complete Slice 89 as a reference-only physical candidate; 29/29 governed
  receipts pass after publication and no consumer-switch authority is inferred.
- [x] Complete the Slice 87 dependency-ordered aggregate owners, roadmap,
  subway and final index refresh. Repository-wide closure remains `UNKNOWN`;
  the excluded monolithic lanes were not treated as substitutes.
- [ ] Close the six shared ABI/authority blockers listed in the current status
  report before claiming literal TypeScript/MJS retirement.
- [ ] Replace the crash-linked monolithic repository closure lane with a
  chunked, resumable owner: bounded package groups, resource ceilings, exact
  exit/error receipts, every registered test executed once, and one final
  fail-closed conservation check. Repository-wide closure stays `UNKNOWN`
  until that owner passes at the final commit.
- [ ] Preserve the status distinction: repository-wide closure `UNKNOWN` is
  incomplete release-wide evidence, not a failed bounded check. Do not relabel
  it `FAILED`, `PASS` or release-ready until the chunked resumable owner above
  reaches an exact terminal result and conserves every registered lane.
- [ ] Treat lower dated count and checkpoint statements as historical unless a
  current section or generated owner independently confirms them.

### Benchmark run-to-graph automation - 2026-08-13

- [x] Add one closed `npm run benchmark:publish` owner that performs the next
  unfiltered measurement, noise-floor capture, SLIDE/truth audits, report and
  chart/table publication, historic WASM-zero publication, history snapshot and
  regression guard in dependency order.
- [x] Fail closed on a nonzero, signalled or timed-out child and on every
  missing, non-regular, empty or stale stage-owned output. The command accepts
  no caller-selected script, path or benchmark subset and uses no shell.
- [x] Add `npm run benchmark:publish:selftest` so the orchestration can be
  checked without starting the several-minute benchmark. The expensive full
  owner was deliberately not rerun while implementing this automation; the
  last admitted full result and graphs remain the 2026-08-12 evidence below.
- [ ] Use `npm run benchmark:publish` for the next requested full measurement.
  A successful receipt proves only ordered tool completion and releases no
  production or runtime authority.

### Complete benchmark publication coverage - 2026-08-12

- [x] Correct the general benchmark chart so its historic WASM control view
  accounts for all **30/30** recorded benchmark groups exactly once. The **17**
  groups with admitted WASM and Node measurements retain real signed factors;
  every other group now carries an explicit no-baseline, no-peer or
  internal-governance reason instead of disappearing.
- [x] Relabel `benchmark-chart-latest.html` as the **Historic runtime control
  archive**, state that WASM is not the current Galerina/SLIDE runtime, and add
  a repository-relative route to the current SLIDE transition evidence.
- [x] Correct the SLIDE transition page so all **18/18** registered migration
  benchmark groups appear in a closed coverage table and all **12** admitted
  historic WASM groups have detailed zero-baseline charts and HTML result
  tables. Missing SLIDE or WASM measurements receive no synthetic factor,
  winner, rank or authority.
- [ ] Production Galerina/SLIDE remains **0/18**. Four bounded
  `slideReference` groups are now measured and non-authorizing:
  `call-chain`, `compute-mix`, `collection-pipeline`, and the existing
  `verified-native-operation`. They must not be promoted to production
  results. The remaining benchmark work is execution coverage, not a
  chart-publication omission.
- [x] Add a closed reusable SLIDE reference runner for the three admitted
  scalar profiles, independently prepare each physical bundle, verify exact
  work count/unit/checksum, and refuse caller-selected paths or workloads.
  The complete non-quick benchmark owner exited **0** in **349.7 seconds**;
  all comparable-unit and checksum controls passed.
- [x] Publish the current measured scalar references in the historic
  WASM-zero page without inventing production authority. The page retains the
  old WASM observations as the zero baseline and renders missing lanes as
  `not measured`.
- [ ] Continue Task 3 of the benchmark-suite plan with the remaining scalar
  workloads. `record-allocation` remains deliberately excluded until the
  executor proves real record construction/accounting rather than scalar-local
  substitution.

### Deferred SLIDE call-chain performance investigation - 2026-08-12

- [ ] Investigate why the exact **50,000-chain / seven-calls-per-chain**
  Galerina/SLIDE reference measured about **172,357 chains/s**, approximately
  **299x slower** than the same-run **51,611,000 chains/s** legacy WASM lane, despite
  returning the required checksum **57,984**. Do not begin this investigation
  as part of the benchmark-publication task and do not treat the result as a
  production SLIDE measurement or optimization authority.
- [ ] Include the two other newly admitted scalar outliers in that later
  attribution work: `compute-mix` measured about **171,527 mix-ops/s** versus
  **71,704,000** for same-run WASM (about **418x slower**), and
  `collection-pipeline` measured **517,681 elements/s** versus
  **384,146,300** for same-run WASM (about **742x slower**). Preserve the exact
  checksums and do not infer a cause from throughput alone.
- [ ] Decompose the timed path without weakening admission: measure the
  prepared V2C executor alone, Portable VEO/VOK enter-and-consume boundary,
  reference-bundle receipt construction, transcript/input digest and JSON
  serialization work, function-dispatch/Map lookup, step-budget accounting,
  and any allocation or garbage-collection cost. Keep compilation and bundle
  preparation separate because the current execution timer excludes them.
- [ ] Reconfirm exact work equivalence independently: **50,000** chains,
  **seven** calls per chain, identical arithmetic and checksum, identical
  chains/s normalization, fixed toolchain/build points, adequate warm-up and
  multiple distributions rather than one aggregate. Include scaling runs that
  distinguish fixed admission/receipt cost from per-instruction interpreter
  cost.
- [ ] Produce an evidence-backed cost attribution and at least three bounded
  improvement options. Preserve single-use affine handles, VOK admission,
  fail-closed receipts, transcript integrity, K3 `0`, an unreleased authority
  result, and the absence of fallback. Any faster path must pass the same
  hostile mutation, work-budget and checksum controls before it can replace
  the reference implementation.

### Private Fungi skill repository custody - 2026-08-12

- [x] Keep `writing-fungi` at `d2d955e` and
  `translating-typescript-to-fungi` at `9654753` as private repositories.
  Both GitHub repositories report `PRIVATE`; neither is anonymously visible.
  Apache-2.0 ownership notices remain part of each private repository.
- [x] Add independent removed-history refusal tests and bounded reachable-Git
  scans. Both local tests pass **1/1**, both repository audits pass, and
  both Codex and pinned Agent Skills validators accept the exact repositories.
- [x] Require the private `verify` workflow on protected `main`. Both private
  workflows are green on their exact commits; force-push and branch deletion
  are disabled, linear history and resolved conversations are required, and
  administrators cannot bypass the check.
- [x] Enable private vulnerability reporting and retain the repository
  descriptions and topics as internal discovery metadata.
- [x] Reconcile the pin-bound SLIDE capability matrix before Slice 63. The
  reference pin now binds SLIDE `99a75a6`, its verified 91-file manifest and
  the exact capability ruling in
  `reports/slide-capability-reconciliation-slice-63-2026-08-13.md`. This does
  not authorize retirement, signing, production admission or release.
- [x] Record Slice 63 as `BLOCKED_BY_BOOTSTRAP_FLOOR`. The selected
  core-security decision fits the scalar profile, but the authoritative queue
  correctly refuses an override for its `T1-trust-root` bounded bootstrap
  floor; exploratory files were removed.
- [x] Reopen and complete Slice 35 under the reconciled SLIDE call-chain
  profile. The bounded four-plus-four helper graph passes package proof **2/2**,
  strict check and physical SLIDE/VOK **8/8**. Both private skills now bind the
  reusable helper-call proof rule at `938a71b` and `9d46ddc`.
- [x] Re-test the earlier Slice 37 `isBuiltin` blocker as Slice 64. Three
  bounded shapes conserve the exact physical refusal; no current composite
  profile admits the String-comparison, wide-function and bounded-call-work
  graph. The flat asset is restored and TypeScript remains active.
- [x] Re-test Slice 45's `validateTransition` asset as Slice 65. The current
  pin accepts the exact two-String signature, but the unchanged decision and
  two bounded equivalent shapes all refuse at `SLIDE-REF-LIMIT-002`. The
  original asset and TypeScript consumer remain active; no limit was widened.
- [x] Stop Slice 66 at the authoritative bootstrap-floor preflight. The
  `moneyDecimals` leaf is pure and its file ledger row has no explicit floor,
  but the conversion queue derives the `T0-compiler` floor and refused the
  exact symbol override. No asset or test was created.
- [x] Adjudicate Slice 67 `samePath` as
  `BLOCKED_BY_LOCALE_PATH_SEMANTICS`. The live trust-root decision needs exact
  Windows-drive detection and explicit-locale Unicode case folding; host-side
  normalization is not accepted as Fungi parity.
- [x] Adjudicate Slice 68 `selectVectorTier` as
  `BLOCKED_BY_HARDWARE_PROFILE_RECORD_ABI`. The exact exported boundary is a
  five-field record with two JavaScript `number` values; signed-i32 `Int`, a
  partial record or a host-projected selector would narrow or move authority.
- [x] Adjudicate Slice 69 `readOptionalBoolean` as
  `BLOCKED_BY_OPEN_RECORD_OPTION_BOOL_ABI`. The live configuration helper uses
  a runtime key over `Record<string, unknown>` and preserves true, false and
  absence; a closed record, false-as-absence or host projection is not parity.
- [x] Adjudicate Slice 70 `packedLen` as
  `BLOCKED_BY_BINARY64_FLOOR_DOMAIN`. The exported Tritsocket helper applies
  JavaScript addition, division and `Math.floor` to the complete `number`
  domain; signed-i32 `Int` or caller-only array-length proof is not parity.
- [x] Adjudicate Slice 71 `isGovernanceMode` as
  `BLOCKED_BY_UNKNOWN_TYPE_GUARD_ABI`. Its three String labels fit, but the
  exact type guard accepts every JavaScript value; String narrowing, a host
  type pre-filter or an invented tag bridge is not parity.
- [x] Adjudicate Slice 72 `isStrictlyNewerThanFloor` as
  `BLOCKED_BY_OPTION_STRING_ORDERING_ABI`. Trust-root freshness distinguishes
  absent from every present String and then uses JavaScript UTF-16
  lexicographic order; host projection or byte ordering is not parity.
- [x] Adjudicate Slice 73 `isSafeGalerinaame` as
  `BLOCKED_BY_REGEX_TEXT_CHARACTER_ABI`. The open JavaScript identifier regex
  requires exact UTF-16 length, code-unit access and traversal, or an admitted
  regex operation; frontend acceptance and host projection are not physical
  parity.
- [x] Adjudicate Slice 74 `isSome<T>` as
  `BLOCKED_BY_GENERIC_TAGGED_UNION_ABI`. The exported custom structural union
  cannot be specialized to `Option<Int>` or reduced to a host-owned tag; the
  physical surface has no generic arbitrary-payload tagged-union parameter.
- [x] Adjudicate Slice 75 `isSourceFile` as
  `BLOCKED_BY_DYNAMIC_STRING_ARRAY_SUFFIX_ABI`. Exact physical two-String
  suffix execution exists, but the configured dynamic `Array<String>` and
  complete JavaScript UTF-16 input behavior are not admitted.
- [x] Adjudicate Slice 76 `isTrit` as
  `BLOCKED_BY_UNKNOWN_VERDICT_GUARD_ABI`. Physical `Verdict` removes the
  malformed negative domain, `Int` narrows it, and boundary refusal cannot be
  substituted for the source false that drives explicit DENY.
- [x] Adjudicate Slice 77 `isValidVote` as
  `BLOCKED_BY_UNKNOWN_STRUCTURAL_RECORD_ABI`. The source accepts an open
  JavaScript structural object and can execute accessor/proxy property reads;
  exact physical records refuse those shapes before the Boolean guard runs.
- [x] Build and adjudicate Slice 78 `isCrossingAllowed`. The complete closed
  table passes checked Fungi, GIR, interpretation and signed WAT/Wasm, but the
  physical package compiler refuses before producing a handle or `.slide`.
  Terminal status is `BLOCKED_BY_TWO_STRING_PHYSICAL_PROFILE`.
- [x] Adjudicate Slice 79 `isArchitecture` as
  `BLOCKED_BY_UNKNOWN_ARCHITECTURE_GUARD_ABI`. Physical String ingress cannot
  preserve the source guard's total JavaScript `unknown` domain, and the
  existing Fungi admission fold consumes a host-computed validation Boolean.
- [x] Adjudicate Slice 80 `stringArrayIsCanonical` as
  `BLOCKED_BY_UNKNOWN_STRING_ARRAY_CANONICALITY_ABI`. The physical profile has
  no immutable `Array<String>` ingress/traversal contract for the untrusted
  nested array, label validation, allow-list membership and strict ordering.
- [x] Adjudicate Slice 81 `isVerifiedRegistryGeneration` as
  `BLOCKED_BY_AFFINE_WEAK_IDENTITY_RECEIPT_ABI`. Its authority is exact object
  identity minted into a module-private `WeakSet`; copied fields, a host
  Boolean or a serialized bearer token cannot replace that provenance.
- [x] Adjudicate Slice 82 `isPersistedRegistryGeneration` as
  `BLOCKED_BY_DUAL_AFFINE_WEAK_IDENTITY_RECEIPT_ABI`. The exact object must be
  present in both private verified and durable identity sets; collapsing those
  distinct authority facts into host data is refused.
- [x] Adjudicate Slice 83 `isProductionAdmittedRegistryGeneration` as
  `BLOCKED_BY_COMPOSITE_AFFINE_PRODUCTION_ADMISSION_ABI`; it composes three
  private identities with linked identity or a governed adapter allow-list.
- [x] Settle Slices 84-87 with non-floor candidates and focused evidence. The
  exact regex/case-fold, affine profile seal, binary64 `unknown` and active TLS
  object boundaries remain blocked without placeholder assets.
- [x] Run aggregate roadmap, graph and index closure at the Slice 87 boundary;
  retain repository-wide closure as `UNKNOWN` outside these bounded owners.

### Physical TypeScript-to-Fungi batch 33-62 - 2026-08-12

- [x] Complete the bounded 30-slice run with Slice 62 recorded as `BLOCKED`,
  without a placeholder asset. `isWeakKey` requires exact `Option<Bytes>`,
  byte length and bounded byte traversal; the current physical profile proves
  `Bytes` equality and `Option<Int>` only. Sentinel State passes **26/26**.
- [ ] R&D exact `Option<Bytes>` admission, bounded Bytes length/index
  operations, immutable key custody and a formal byte/crypto host-floor
  decision before revisiting Slice 62. Add direct short-key and shared-backing
  mutation vectors.

- [x] Settle Slices 59-61 as `BLOCKED` without placeholder assets. All three
  guards are pure, but the canonical input is a heterogeneous `TriState`
  record union. A scalar String, enum or i32 tag cannot prove the exact record
  boundary. Core Logic passes **57/57**.
- [ ] R&D and admit an exact heterogeneous-record-union SLIDE/VOK boundary,
  or approve one canonical whole-family `TriState` representation change,
  before revisiting Slices 59-61. Include nested reasons, optional source,
  hostile record shapes and the TypeScript type-predicate replacement.
- [x] Reject `isI32Trap` and `getStdlibModuleKind` at the compiler bootstrap
  floor before assigning their replacement scopes.

- [x] Settle Slices 56-58 as `BLOCKED` without placeholder assets. Slices 56
  and 57 cannot preserve their open JavaScript `unknown` rejection domains on
  a String-only physical boundary. Slice 58 needs exact ECMAScript trim and
  full Unicode lowercase without transferring the TLS-bypass decision to a
  host import. Packages pass **54/54**, **231/231**, and **24/24**.
- [ ] Add direct unsupported-platform vectors for Slice 57 and complete
  trim/case-fold oracle vectors across the identical MySQL, PostgreSQL and
  OpenSearch localhost decisions before any re-admission.
- [x] Correct the Claude worker launch: put the prompt before `--add-dir`, mount
  the private skills root, and require both skill YAML names before analysis.
  The first 56-58 consultant wave is advisory only because it could not read
  those external skills; Codex independently applied them.
- [x] Reject duplicate `isValidStrategy` and `powerRank` scopes and the
  bootstrap-floored `isHighRiskPermissionAction` before worker assignment.

- [x] Settle Slices 53-55 as `BLOCKED` without placeholder assets. Slice 53
  remains inside the approved post-beta narrow Fungi Wasm compatibility-engine
  sequence. Slice 54 lacks exact two-record, SHA-256, base64, JSON and failure
  boundaries. Slice 55 lacks exact recursive AST, case-fold, `Array<String>`
  and text-work boundaries. Packages pass **27/27**, **10/10**, and **29/29**.
- [ ] Expand the Slice 53 and 54 TypeScript oracle tests before future
  conversion: export-kind/name collisions and malformed modules; wrong proof
  protocol/curve, malformed base64/JSON, optional-result states, and the
  current uncaught failure path.
- [x] Reject proposed duplicate scopes `qualifierEscalated`, `permitData`, and
  `is64BitWatType` during preflight because exact package-owned Fungi assets
  and focused proofs already exist.

- [x] Settle Slices 50-52 as `BLOCKED` without placeholder assets. Slice 50
  requires an exact capability-record and SIMD-array physical ABI. Slices 51
  and 52 repeat the complete JavaScript safe-integer versus signed-i32
  boundary already proved by the JSON adjudication. Owning packages pass
  **3/3**, **24/24**, and **22/22**; the compiler i32 range lane passes **7/7**.
- [ ] R&D an exact record/array SLIDE/VOK boundary before revisiting Slice 50,
  and a reviewed wide numeric/binary64 border before revisiting Slices 51-52.
  Host-precomputed booleans and silent source-domain narrowing are forbidden.

- [x] Settle Slices 47-49 as `BLOCKED` without placeholder assets. TriRegex
  certifies the core Slice 47 and 48 patterns, but the Fungi execution path
  remains deliberately refused: the WAT method map has no admitted
  `matchesPattern` operation and the emitter now emits an explicit
  fail-closed trap at `wat-emitter.ts:2115-2122`. Slice 49 additionally needs
  word-boundary semantics absent from TriRegex v0.1. The owning packages pass
  **507/507**, **21/21**, and **25/25**.
- [ ] R&D and build a reviewed TriRegex-backed typed Fungi-to-SLIDE boundary
  before revisiting regex-dependent conversions. It must bind pattern
  certification, typed failure, exact class/anchor semantics, GIR/WAT lowering,
  VOK work receipts, source-domain policy and word-boundary support or refusal.

- [x] Settle Slices 44-46 under the product-owner gate. Slice 44 has an exact
  package-owned Fungi twin and full physical SLIDE/VOK proof. Slice 45 has an
  exact reference twin with complete **49-pair** declared-domain differential
  proof, while its required two-String physical boundary remains blocked.
  Slice 46 remains blocked by its nested record and eleven-field report shape;
  no scalar shortcut or placeholder asset is authorized.
- [x] Extend the focused physical lane to **8/8** with four admitted proofs,
  three conserved compile refusals and one executable profile-boundary check.
  A refusal is evidence, not conversion success.
- [x] Correct the private translation skill preflight: inspect the live register,
  retirement floor, every owning-package `packageGraph.loadedAssets` entry,
  exact and sibling Fungi assets/tests, and governed mirrors before selecting a
  scope. A missing graph result does not prove absence.

- [x] Bind Slices 33-37 to exact symbols and package-owned Fungi assets.
  Fresh focused evidence passes **10/10** package conversion checks and **6/6**
  physical SLIDE/VOK checks. Slices 33, 34 and 36 have complete physical
  receipts; Slices 35 and 37 retain exact profile refusals and are not counted
  as converted.
- [x] Operate external dossier workers as read-only groundwork: at most three
  Claude Opus/high sessions at once, each supplied both private Fungi skills and
  one exact symbol. Codex retains source verification, admission, integration,
  physical proof and completion authority between every three-worker wave.
- [x] Settle Slice 38 as `BLOCKED`: its exact 28-name membership decision
  exceeds the freshly proved physical String-match ceiling, the live graph
  confirms its bounded caller set, and the owning package passes **25/25**.
  No profile widening or placeholder Fungi asset is authorized.
- [x] Reject the proposed Slice 40 Fungi twin. The live graph proves
  `analyzeFlowAst` has zero callers, so its nested `isGateCall` cannot satisfy a
  live differential or consumer-switch retirement gate. Record it as
  `BLOCKED` pending a separate dead-code deletion adjudication; the owning
  package remains green **25/25**.
- [x] Settle Slice 39 as `BLOCKED`: its exact 28-name membership decision
  exceeds the current physical control-flow ceiling, while physical text-size
  and Unicode-well-formedness boundaries narrow the source String domain. The
  live graph confirms its callers and the owning package passes **13/13**. No
  source-contract narrowing or profile widening is authorized.
- [x] Complete the next three-scope product-owner gate. Slice 41 is blocked by
  its optional-record physical ABI and package-test-only consumer shape;
  replacement Slice 42 is blocked by the missing physical regular-language
  iteration/text surface; Slice 43 is blocked by missing exact JavaScript case
  folding. Owning packages remain green **192/192**, **9/9**, and **29/29**.
- [x] Close candidate selection after the Slice 59-61 product-owner gate with
  exactly one final scope, Slice 62, so the bounded run contains 30 slices.
  Record every symbol
  as `CANDIDATE`, `BLOCKED`, `NO_RUNTIME_BEHAVIOR`, or
  `SUPERSEDED_BY_EXISTING_FUNGI`.
- [x] Reject `requiresLowBitKernel` as a new Slice 42 candidate: the exact
  symbol already has package-owned `low-bit-kernel-routing.fungi`, focused
  differential coverage and physical SLIDE/VOK evidence from Slice 29. Keep it
  as `SUPERSEDED_BY_EXISTING_FUNGI`, not a second conversion claim.
- [x] After each admitted or blocked slice, review both private Fungi skills and record a
  verified skill commit or `NO_SKILL_UPDATE`. Refresh shared owners, roadmap,
  subway and indexes once at the bounded batch exit, not after each slice.
- [x] Regenerate the TypeScript-retirement owner after the active three-worker
  dossier wave: **1,458** executable-family paths and **142** source Fungi
  assets. Refresh its dependent conversion queue to **1,458/1,458** classified,
  zero whole-file candidates, seven scoped candidates and **829** blocked.
- [x] Keep all TypeScript/MJS sources and consumers active. No item in this
  batch authorizes a consumer switch, retirement, production, signing, release
  or push; repository-wide closure remains `UNKNOWN`.

### Thirty-second physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Refuse the localhost predicate before implementation because the selected
  physical SLIDE profile has exact trim but no lowercase operation. Do not
  claim parity for `trim().toLowerCase()` from the frontend alone.
- [x] Admit only private
  `registry-index.ts#isLiteralVerificationSuccess`, not signature checking,
  registry admission or either production caller.
- [x] Map the complete `boolean | "no-key"` source union through explicit
  physical tags `1`, `0` and `-1`. Terminal `_ =>` returns false for every
  surplus i32; no truthiness or coercion is admitted.
- [x] Pass strict checking, the complete differential **2/2**, app-kernel
  **231/231**, physical SLIDE/VOK **1/1** with zero skips, and governed focus
  **28/28** with zero skips.
- [x] Pass the canonical package owner **100/100 packages and 9,612 tests in
  284.5 seconds**, exit 0.
- [x] Update and independently verify the private translation skill's reusable
  closed-union ABI-tag rule at commit `0b60eb7`. `writing-fungi` needs no
  change because exhaustive `match` and surplus wildcard denial are already
  binding.
- [x] Refresh all individual bounded owners, roadmap/subway and both indexes;
  do not run crash-linked full tooling, normal phase-close, `graph-all` or the
  monolithic memory evaluator.
- [x] Keep TypeScript and both callers active. This grants no consumer switch,
  production, release, signing, durability or retirement authority;
  repository-wide closure remains `UNKNOWN`.

### Thirty-first physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Refuse the first JSON safe-integer candidate before implementation:
  current physical SLIDE `Int` is i32 and cannot prove the TypeScript safe-
  integer domain through `2^53 - 1`. Resume it only after a reviewed typed
  `Int64` SLIDE/VOK boundary exists.
- [x] Upgrade the conversion queue to schema v2 so a symbol proof authorizes
  only exact named symbols. Conserve **1,450/1,450** executable-family paths:
  **629** bootstrap floors, **821** file-level blocked paths, zero whole-file
  candidates and exactly one scoped candidate, `cli.ts#mark`.
- [x] Express the test CLI's private Boolean marker as package-owned pure
  `mark(ok: Bool) -> String`. Preserve the complete two-value mapping exactly;
  strict checking is clean, the differential passes **2/2**, and the owning
  package passes **43/43**.
- [x] Publish one physical `.slide`, independently re-admit it and verify both
  typed VOK String receipts (**1/1**, zero skips). Missing, surplus, wrong-
  typed and non-Boolean arguments, inadequate work, source, receipt, every
  safe-value envelope byte and artifact mutation all refuse.
- [x] Register the physical proof in the governed manifest and pass the
  focused manifest/tooling/runner lane **35/35** with zero skips. Review the
  public skills and record translation-skill commit `c06c72b`; writing-Fungi
  needs no change for this translation-authority lesson.
- [x] Refresh every bounded owner, roadmap/subway and both indexes, then close
  the slice without running crash-linked full tooling, normal phase-close,
  `graph-all` or monolithic memory evaluation.
- [x] Keep TypeScript, `mark`, `printHuman` and every consumer active. This
  grants no consumer switch, production, release, durability or retirement
  authority; repository-wide closure remains `UNKNOWN`.

### Pre-Slice-31 zero-trust hardening gate - 2026-08-12

- [x] Retain every failed package child's bounded exit/signal, byte count,
  SHA-256 and capped diagnostic excerpt without publishing its raw output.
- [x] Define and test the exact `zt.error-envelope.v1` Galerina/SLIDE boundary.
  It carries stable typed identity and evidence with `authorityReleased: false`;
  it is not an ambient global logger or authority service.
- [x] Require a machine-checked slice-close receipt for every new conversion
  report. The 29 earlier reports are a frozen exact baseline; no new filename
  can enter that exception implicitly.
- [x] Add the RD-0796 threadability classes `PARALLEL_PURE`,
  `ASYNC_HAPPY_PATH`, `ISOLATED_SERVICE`, `SERIAL_HARD_PATH`, and fail-closed
  `UNKNOWN` to the private translation skill and the repository gate.
- [x] Conserve all **1,449/1,449** executable-family paths in a generated queue:
  **629** remain `BOOTSTRAP_FLOOR`, **820** remain evidence-blocked, and **0**
  are admitted candidates until an exact evidence-bound decision is recorded.
- [x] Define and hostile-test `zt.bounded-closure.v1`. It validates a fixed
  gate set and explicit crash-linked exclusions without launching an aggregate
  process or claiming repository-wide closure.
- [x] Select the next source only after recording its evidence-bound queue
  decision. This is the intentional exit before Slice 31.

### Thirtieth physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express the reports package's private `selectReportStatus` priority
  decision as package-owned pure
  `selectReportStatus(input: ReportStatusCounts) -> String` with an exact
  three-`Int` nominal record.
- [x] Preserve the complete **27-vector** `{-1, 0, 1}^3` priority cube exactly:
  `critical > error > warning > ok`. Public TypeScript parity is tied through
  `summarizeDiagnostics`; typed interpretation and signed/admitted Wasm pass
  **2/2**.
- [x] Publish one physical `.slide`, independently re-admit it, and verify all
  27 typed VOK String receipts (**1/1**, zero skips) under registry
  `slide.registry.executable-gir.v2c-bounded-wide-control-flow.v1`. Missing,
  surplus, inherited, accessor and proxy record shapes, float and NaN fields,
  wrong arity, inadequate work, source, receipt, every safe-value envelope
  byte, and artifact mutation all refuse.
- [x] Reconcile the governed tooling manifest with the physical proof corpus:
  add the exact **22** previously unlisted Fungi-to-SLIDE tests to both command
  and subject sets, conserve **131/131** entries with zero duplicates, and pass
  the manifest/tooling/test-runner focus **27/27** without running the
  crash-linked full tooling lane.
- [x] Pass the serial canonical owner **100/100 packages and 9,608 tests in
  442.6s** with count publication. The earlier package-concurrent attempt
  retained one compiler child refusal; the exact named rerun then passed
  **6,382/6,382**, so the refusal remains recorded rather than relabelled.
- [x] Review and independently verify both private Fungi skills; record reusable
  exact-record, reporting-boundary, text-budget and slice-close guidance at
  translation-skill commit `4fe934a` and writing-skill commit `f92c5ab`.
- [x] Refresh all bounded generated owners and graphs: Golden **11/11 +
  11/11**, retirement **1,449 executable-family / 133 source Fungi**, package
  graph **100 packages / 201 outputs**, project graph **5/5**, KB graph **4/4**,
  Fungi inventory **133**, semantic graph **3/3 with 944 test nodes**, code
  index **974**, canonical claims **7/7**, roadmap/subway **5/5**, and the
  path-leak audit clean. The primary graph conserves **51,014 nodes / 51,013
  expected** and **136,201 edges / 136,200 expected**; Myco indexes **5,107
  files / 77,818 terms** and directly returns the new `.fungi` flow.
- [x] Keep TypeScript, `selectReportStatus`, `summarizeDiagnostics`, and every
  consumer active. This grants no consumer-switch, production, release,
  durability, or retirement authority; repository-wide closure remains
  `UNKNOWN` because crash-linked full tooling, normal phase-close, graph-all,
  and monolithic memory evaluation stay excluded.

### Twenty-ninth physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express CPU kernels' exported `requiresLowBitKernel` decision as
  package-owned pure
  `requiresLowBitKernel(inputType: String, operation: String) -> Bool`.
- [x] Preserve all **42** declared data-type and operation pairs exactly. The
  eight hostile String pairs return false and gain no low-bit status; the
  differential proof passes **2/2**.
- [x] Publish one physical `.slide`, independently re-admit it, and verify all
  50 declared-plus-hostile typed VOK Bool receipts (**1/1**, zero skips) under
  registry `slide.registry.executable-gir.v2c-bounded-wide-control-flow.v1`.
  Wrong arity/type, invalid Unicode, inadequate work, source, receipt, every
  safe-value envelope byte, and artifact mutation all refuse.
- [x] Pass strict Fungi checking with zero errors/warnings, CPU kernels **5/5
  across two suites**, compiler **6,382/6,382 across 1,259 suites**, and the
  monitored canonical owner **100/100 packages and 9,606 tests in 287s** with
  captured exit code 0. Golden remains current at **11/11 + 11/11**;
  retirement derives **1,448** executable-family paths and **132** source
  Fungi assets.
- [x] Keep TypeScript, `requiresLowBitKernel`, `validateCpuKernelPlan`, report
  generation, and every consumer active. This grants no consumer-switch,
  production, release, durability, or retirement authority; repository-wide
  closure remains `UNKNOWN` because crash-linked full tooling, normal
  phase-close, graph-all, and monolithic memory evaluation stay excluded.

### Twenty-eighth physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express the compiler's private governance-diff `maxClass` decision as
  package-owned pure `maxChangeClass(left: String, right: String) -> String`,
  with supporting normalization and rank flows in the existing asset.
- [x] Preserve the complete four-class order and all **16** typed pairs,
  including left-biased ties. Normalize every unknown physical String to
  conservative `experimental`; the differential proof passes **2/2**.
- [x] Keep the source within SLIDE's verified two-flow call-depth ceiling by
  using ordered checks after normalization. Do not raise a limit or change
  SLIDE. Publish and independently re-admit one physical `.slide`; the full
  declared-plus-hostile String matrix passes **1/1** with zero skips under
  registry `slide.registry.executable-gir.v2c-bounded-wide-control-flow.v1`.
- [x] Refuse wrong arity/type, invalid Unicode, inadequate work, source,
  receipt, every safe-value envelope byte, and artifact mutation. Pass strict
  Fungi checking with zero errors/warnings, compiler **6,382/6,382 across
  1,259 suites**, and the monitored canonical owner **100/100 packages and
  9,604 tests in 310.6s** with captured exit code 0. Golden is current at
  **11/11 + 11/11**; retirement derives **1,447** executable-family paths and
  **131** source Fungi assets with its staged-index self-test green.
- [x] Keep TypeScript, `CLASS_RANK`, `diffGovernance`, all classifiers, and all
  consumers active. This grants no consumer-switch, production, release,
  durability, or retirement authority; repository-wide closure remains
  `UNKNOWN` because crash-linked full tooling, normal phase-close, graph-all,
  and monolithic memory evaluation stay excluded.

### Twenty-seventh physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express Tower-Citizen's exported `permitData` decision as package-owned
  pure `s4PermitData(state: Int) -> Bool` in the existing transport FSM asset.
- [x] Preserve the frozen state encoding exactly: `Established` (`0`) returns
  true; `Recovering`, `Closed`, and every unknown signed Int32 encoding return
  false. The complete differential proof passes **2/2**.
- [x] Publish one physical `.slide`, independently re-admit it, and verify all
  seven typed VOK Bool receipts (**1/1**, zero skips). The comparison needs no
  optional operation registry, and the proof pins its exact absence. Wrong
  arity/type, non-finite or fractional numbers, out-of-range Int, inadequate
  work, source, receipt, envelope, and artifact mutation all refuse.
- [x] Pass strict Fungi checking with zero errors/warnings, Tower-Citizen
  **507/507 across 59 suites**, and the monitored canonical owner **100/100
  packages and 9,602 tests in 301.0s** with captured exit code 0. Golden is
  current at **11/11 checked examples and 11/11 execution vectors**;
  retirement derives **1,446** executable-family paths and **131** source
  Fungi assets, with its staged-index anti-neutering proof green.
- [x] Keep `permitData`, the complete transport FSM, key custody, timeouts,
  TypeScript, and every consumer active. This reference proof grants no state
  authentication, consumer-switch, production, release, durability, or
  retirement authority; repository-wide closure remains `UNKNOWN` because
  crash-linked full tooling, normal phase-close, graph-all, and monolithic
  memory evaluation stay excluded.

### Twenty-sixth physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express exported `effectsSubset` as package-owned pure
  `effectsSubsetFungi(required: Int, declared: Int) -> Bool`, preserving exact
  signed-32-bit `(required & declared) === required` behavior.
- [x] Route equality as a Bool condition with explicit `true` and terminal
  `false` exits. Add no `else`, `else if`, exception syntax, or loop form; the
  complete named differential matrix passes **1/1**.
- [x] Add frozen SLIDE Contract 85 and pin only the independently observed
  registry `slide.registry.executable-gir.v2c-bitwise-and.v1` with descriptor
  digest `361f086de7b88928cde0b49c02ce480669192f16e3494353e9e82a2962a40a8c`.
  SLIDE passes **1,006/1,006 across 101 suites** with exact failure
  propagation, zero executable null/NaN state, and no authority release.
- [x] Publish one physical `.slide`, independently re-admit it, and verify all
  fourteen typed VOK Bool receipts (**1/1**, zero skips). Wrong arity/type,
  NaN, infinity, fraction, out-of-range Int, inadequate fuel, source, receipt,
  envelope, and artifact mutation all refuse.
- [x] Pass strict Fungi checking with zero errors/warnings, compiler
  **6,380/6,380**, and the monitored canonical owner **100/100 packages and
  9,600 tests in about 282s** with captured exit code 0. Retirement derives
  **1,445** executable-family paths and **131** source Fungi assets; Golden is
  current at **11/11 checked examples and 11/11 execution vectors**, and both
  regenerated owners now pass their freshness checks.
- [x] Keep effect-name derivation, mask provenance, TypeScript, and every
  consumer active. This reference proof grants no authentication,
  consumer-switch, production, release, durability, or retirement authority;
  repository-wide closure remains `UNKNOWN` because crash-linked full tooling,
  normal phase-close, graph-all, and monolithic memory evaluation stay excluded.

### Twenty-fifth physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express exported `computeExecutionSignature` as package-owned pure
  `computeExecutionSignatureFungi`, returning the exact closed
  `ExecutionSignatureFungi` record with seven `Int` facts and one `Bool` fact.
- [x] Preserve every caller-derived value and camel-case field name unchanged.
  Perform no arithmetic, coercion, validation, hashing, or authority inference;
  the differential proof passes **1/1** over four boundary vectors.
- [x] Publish one physical `.slide`, independently re-admit it, and verify all
  four typed VOK record receipts (**1/1**, zero skips). The pass-through record
  needs no optional operation registry; the proof pins that absence and record
  descriptor digest
  `sha256:1be2ea80225038e88d1fa3b9a48a0863142081ee1bdd3b0d3284c6fd85a121ab`.
  Wrong arity/type, NaN, infinity, out-of-range Int, inadequate fuel, source,
  receipt, envelope, and artifact mutation all refuse.
- [x] Pass strict Fungi checking with zero errors/warnings, compiler
  **6,379/6,379**, Golden Pack **11/11**, and the canonical owner **100/100
  packages and 9,599 tests in 274.6s**. Retirement records **1,444**
  executable-family paths and **130** source Fungi assets.
- [x] Keep null, NaN, `else if`, `else`, exceptions and all loop forms absent
  from the Fungi source. Keep TypeScript, governance-verifier derivation, proof
  builders, signing, hashing, caching, and every consumer active; grant no
  authenticated-input, consumer-switch, production, release, or retirement
  authority.

### Twenty-fourth physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express exported `sharesGovernanceShape` as package-owned pure
  `sharesGovernanceShapeFungi(leftSignatureHash: String,
  rightSignatureHash: String) -> Bool`.
- [x] Preserve the exact live semantics: compare only the two extracted
  signature-hash Strings byte-for-byte. Do not trim, normalize, validate, or
  treat equality as authentication. The differential proof passes **1/1**.
- [x] Publish one physical `.slide`, independently re-admit it, and verify all
  **14** canonical and hostile typed VOK Bool vectors (**1/1**, zero skips).
  Wrong arity/type, lone-surrogate input, inadequate fuel, source, receipt,
  envelope, and artifact mutation all refuse under pinned immutable-value-ops
  registry `slide.registry.executable-gir.v2c-immutable-value-ops.v1` with
  digest `956e5f12ea00599f67fc4892774c01b78bedcc5d630df70f0164730ee8a25703`.
- [x] Pass strict Fungi checking with zero errors/warnings, compiler
  **6,378/6,378**, Golden Pack **11/11**, and the canonical owner **100/100
  packages and 9,598 tests in 278.7s**. Retirement records **1,443**
  executable-family paths and **129** source Fungi assets.
- [x] Keep null, NaN, `else if`, `else`, exceptions and all loop forms absent.
  Keep TypeScript, `ProofGraph` extraction, and every consumer active; grant no
  authentication, consumer-switch, production, release, or retirement
  authority.

### Twenty-third physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express the security-authorizing Boolean inside exported `canHonour` as
  package-owned pure `canHonourFungi(ceiling: String, canRegisterPin: Bool,
  canNoDramSpill: Bool, canNoSwap: Bool, canNoDisk: Bool) -> Bool`.
- [x] Make the terminal String match fail closed for every unknown ceiling.
  The RED differential matrix exposed a live TypeScript prototype lookup:
  `"__proto__"` inherited a truthy object from `Record` and returned success.
  Replace it with an exact prototype-free `Map` lookup; the focused host and
  differential lane passes **20/20**.
- [x] Publish one physical `.slide`, independently re-admit it, and verify all
  **56** canonical/hostile typed VOK Bool receipts (**2/2** combined physical
  tests, zero skips). Wrong type/arity, invalid Unicode, inadequate fuel,
  source, receipt, envelope, and artifact mutation all refuse under the pinned
  bounded-wide-control-flow registry.
- [x] Pass strict Fungi checking with zero errors/warnings, compiler
  **6,377/6,377**, Golden Pack **11/11**, and the canonical owner **100/100
  packages and 9,597 tests in 275.7s**. Retirement remains **1,442**
  executable-family paths and **128** source Fungi assets.
- [x] Keep null, NaN, `else if`, `else`, exceptions and all loop forms absent.
  Keep TypeScript diagnostic construction, host resolution and every consumer
  active; grant no consumer-switch, platform-attestation, production, release,
  or retirement authority.

### Twenty-second physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express exported `resolveHost` as package-owned pure
  `resolveHostFungi(name: String) -> HostResidencyCapabilityFungi` in a
  dedicated one-record Fungi asset.
- [x] Preserve the three exact declared host profiles and every camelCase
  record field. Map TypeScript absence through the explicit `"<undeclared>"`
  adapter String; make every absent, unknown, malformed, or hostile name return
  the no-capability record. The differential proof passes **1/1**.
- [x] Fix the physical SLIDE blocker without raising a limit or widening a
  registry: repeated immutable Boolean and integer constants are reused only
  within their owning basic block. The affected SLIDE neighborhood passes
  **27/27** at `42b94af`.
- [x] Publish one physical `.slide`, independently re-admit it, and verify all
  thirteen typed VOK record receipts (**1/1**, zero skips). Wrong type/arity,
  invalid Unicode, inadequate fuel, source, receipt, envelope, and artifact
  mutation all refuse under pinned registry and record-descriptor identities.
- [x] Pass strict Fungi checking with zero errors/warnings, compiler
  **6,376/6,376**, Golden Pack **11/11**, and the canonical owner **100/100
  packages and 9,596 tests in 274.9s**. Retirement records **1,442**
  executable-family paths and **128** source Fungi assets.
- [x] Keep null, NaN, `else if`, `else`, exceptions and all loop forms absent.
  Keep TypeScript, the host registry, and every consumer active; grant no
  consumer-switch, platform-attestation, production, release, or retirement
  authority.

### Twenty-first physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express exported `dischargeTrust` as package-owned pure
  `dischargeTrustFungi(current: Verdict, verification: Verdict) -> Verdict`.
  The typed verification input maps TypeScript `false`, `undefined`, and
  `true` to Deny, Unknown, and Allow without an absence sentinel.
- [x] Preserve sticky refutation: current Deny always returns Deny; current
  Unknown or Allow returns the exact typed verification verdict. The complete
  3 x 3 differential table passes **1/1**.
- [x] Publish one physical `.slide`, independently re-admit it, and verify all
  nine typed VOK receipts (**1/1**, zero skips). Wrong type/arity, inadequate
  fuel, source, receipt, envelope, and artifact mutation all refuse. No
  registry-set authority was required or widened.
- [x] Pass strict Fungi checking with zero errors/warnings, compiler
  **6,375/6,375**, Golden Pack **11/11**, and the canonical owner **100/100
  packages and 9,595 tests in 277.2s**. Retirement records **1,441**
  executable-family paths and **127** source Fungi assets.
- [x] Keep null, NaN, `else if`, `else`, exceptions and all loop forms absent.
  Keep TypeScript and every consumer active; grant no consumer-switch,
  production, release, or retirement authority.

### Twentieth physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express exported `spillRetype` as package-owned pure
  `spillRetypeFungi`, returning the exact closed `SpillOutcomeFungi` record:
  typed K3 Deny, `FUNGI-HARDEN-007`, and its byte-exact governed reason.
- [x] Preserve the exact camelCase external field `retypedTo` while mapping
  ordered record members to deterministic internal SLIDE slots. No K3-to-Int
  coercion and no internal GIR grammar relaxation were allowed.
- [x] Prove differential trust consequences (**1/1**) plus physical `.slide`
  publication, re-admission and typed VOK record receipt (**1/1**, zero skips).
  Wrong arity, inadequate fuel, source, receipt, envelope and artifact mutation
  all refuse.
- [x] Pass compiler **6,374/6,374**, Golden Pack **11/11**, and canonical owner
  **100/100 packages and 9,594 tests in 290.2s**. Retirement records **1,440**
  executable-family paths and **127** source Fungi assets.
- [x] Keep null, NaN, `else if`, `else`, exceptions and all loop forms absent.
  Keep TypeScript and every consumer active; grant no consumer-switch,
  production, runtime-residency, release or retirement authority.

### Nineteenth physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express exported `stricterResidency` as package-owned pure
  `stricterResidencyFungi` over the exact five-tier lattice, preserving all 25
  canonical pairs and the left-biased equal case.
- [x] Make the physical String boundary fail closed: any unknown tier returns
  strictest `register_only` instead of escaping as a residency value.
- [x] Prove typed parity and hostile-boundary behavior (**1/1**) plus physical
  SLIDE/VOK String receipts (**1/1**, zero skips). Wrong ABI shape, invalid
  Unicode, inadequate step fuel and source/artifact mutation refuse.
- [x] Pass compiler **6,373/6,373**, Golden Pack **11/11**, and canonical owner
  **100/100 packages and 9,593 tests in 272.8s**. Retirement records **1,439**
  executable-family paths and **127** source Fungi assets.
- [x] Keep null, NaN, `else if`, `else`, exceptions and all loop forms absent.
  Grant no consumer-switch, production, runtime-residency, release or
  retirement authority.

### Eighteenth physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express exported `atLeastAsStrict` as package-owned pure
  `atLeastAsStrictFungi` over the exact five-tier residency lattice, with
  unknown runtime Strings isolated as a rejected sentinel.
- [x] Prove the complete 25-pair canonical matrix plus hostile String parity
  (**1/1**) and physical SLIDE/VOK Bool receipts (**1/1**, zero skips). Wrong
  ABI shape, invalid Unicode, inadequate step fuel and source/artifact mutation
  refuse.
- [x] Pass the focused hardening neighborhood **31/31**, compiler
  **6,372/6,372**, Golden Pack **11/11**, and canonical owner **100/100 packages
  and 9,592 tests in 278.3s**. Retirement records **1,438** executable-family
  paths and **127** source Fungi assets.
- [x] Keep null, NaN, `else if`, `else`, exceptions and all loop forms absent.
  Grant no consumer-switch, production, runtime-residency, release or
  retirement authority.

### Seventeenth physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express exported `isRoundMode` as package-owned pure
  `isRoundModeFungi`, partitioned into bounded exact-match helpers without
  normalization, aliasing or a default rounding policy.
- [x] Prove typed membership parity (**2/2**) and physical SLIDE/VOK Bool
  receipts (**1/1**, zero skips). Malformed ABI values, inadequate work and
  source/artifact mutation refuse.
- [x] Pass the focused Decimal neighborhood **28/28**, compiler
  **6,371/6,371**, Golden Pack **11/11**, and canonical owner **100/100 packages
  and 9,591 tests in 275.4s**. Retirement records **1,437** executable-family
  paths and **126** source Fungi assets.
- [x] Keep null, NaN, `else if`, `else`, exceptions and all loop forms absent.
  Grant no consumer-switch, production, release or retirement authority.

### Sixteenth physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express exported `tensorDimensionCountsCompatible` as package-owned pure
  `tensorDimensionCountsCompatibleFungi` over cardinality-preserving opaque
  rank tokens while keeping TypeScript and callers.
- [x] Prove typed parity and the real `FUNGI-TYPE-016` caller (**3/3**), plus
  physical SLIDE/VOK Bool receipts (**1/1**, zero skips) under the frozen
  immutable-array registry. Malformed, oversized, exhausted and mutated inputs
  refuse.
- [x] Pass the focused neighborhood **44/44**, compiler **6,369/6,369**, Golden
  Pack **11/11**, and canonical owner **100/100 packages and 9,589 tests in
  273.8s**. Retirement records **1,436** executable-family paths and **125**
  source Fungi assets.
- [x] Keep null, NaN, `else if`, `else`, exceptions and all loop forms absent.
  Grant no consumer-switch, production, release or retirement authority.

### Fifteenth physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express exported `tensorElementTypesCompatible` as package-owned pure
  `tensorElementTypesCompatibleFungi` while keeping TypeScript and callers.
- [x] Prove typed parity and the real `FUNGI-TYPE-030` caller (**3/3**), plus
  physical SLIDE/VOK Bool receipts (**1/1**, zero skips) under the frozen
  immutable-text-trim registry.
- [x] Pass the focused neighborhood **44/44**, compiler **6,366/6,366**, and
  canonical owner **100/100 packages and 9,586 tests in 279.6s**. Retirement
  records **1,435** executable-family paths and **124** source Fungi assets.
- [x] Keep null, NaN, `else if`, `else`, exceptions and all loop forms absent.
  Grant no consumer-switch, production, release or retirement authority.

### Fourteenth physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express the package resolver's private `stripQuotes` decision as
  package-owned `src/self-hosted/package-scalar-quote-stripping.fungi` while
  retaining the TypeScript helper and all callers.
- [x] Prove the real `loadPackageManifest` caller and typed Fungi candidate
  agree over balanced, unbalanced and mixed quotes, empty quoted values,
  prototype names, Unicode normalization variants and embedded NUL (**2/2**).
  The Fungi source contains no null, NaN, `else if`, exception syntax, `for`,
  `while`, or `loop`.
- [x] Add independent SLIDE Contract 84 as a successor registry for canonical
  `\\uXXXX` source escapes and immutable UTF-16 text slicing. The predecessor
  registry remains frozen and refuses opcode 44; splitting a surrogate pair,
  malformed input, work exhaustion and source/artifact mutations all refuse.
- [x] Publish and independently re-admit one physical `.slide` through VOK with
  typed String receipts (**1/1**, zero skips). The exact Contract 84 registry is
  1,036 bytes with SHA-256
  `2c316a990c2eb08f565bbea774ed623f5412985c31e37182412eacaf1ab0ffa8`.
- [x] Pass the resolver/physical neighborhood **70/70**, compiler package
  **6,363/6,363**, and canonical owner **100/100 packages and 9,583 tests in
  274.8s**. Retirement records **1,434** executable-family paths, **489**
  source `.ts` paths and **123** source `.fungi` assets.
- [x] Publish the bounded fourteenth-slice graph, semantic, component-health,
  status, roadmap, canonical-count, Golden, code-index, pinned-SLIDE and path
  owners. Keep full tooling, normal phase-close, graph-all after roadmap
  publication and whole-memory evaluation excluded.
- [x] Grant no consumer-switch, production, release, signing, platform or
  terminal-retirement authority. Repository-wide closure remains **UNKNOWN**.

### Thirteenth physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Repair exported TypeScript `normaliseFloor` so only own entries in the
  five-alias table can normalize. Prototype names previously returned inherited
  non-String values; the test-first regression now passes **1/1**.
- [x] Express the repaired decision as package-owned
  `src/self-hosted/floor-normalisation.fungi`. Every non-alias String is returned
  byte-for-byte unchanged through exhaustive `match`; the source contains no
  null, NaN, `else if`, exception syntax, `for`, `while`, or `loop`.
- [x] Prove exact parity across 18 canonical and hostile Strings plus the real
  governance-verifier `dag_check` obligation for all five aliases (**4/4**),
  then run the complete compiler package at **6,361/6,361**.
- [x] Publish one physical `.slide` through independent SLIDE `dc1add7`, pin
  the unchanged executable registry and digest, independently re-admit through
  VOK, verify typed String receipts, and refuse malformed arguments, work
  exhaustion plus source/artifact mutations (**1/1**, zero skips).
- [x] Preserve the failed evidence: the first complete aggregate passed package
  execution but refused at final `version.json` publication with Windows
  `UNKNOWN`. An exact unchanged-tree retry passed **100/100 packages and 9,581
  tests in 280.1s** with exit code 0. Retirement tracks **1,433**
  executable-family paths and **122** `.fungi` source assets.
- [x] Close the shared twelfth/thirteenth bounded owner wave: graph generation
  is **7/7**, semantic outputs are **3/3** with **908** test nodes, roadmap is
  **5/5**, canonical counts are **7/7** plus self-test, Golden is **11/11
  checked + 11/11 execution vectors**, and retirement, percentage, status,
  code-index, pinned SLIDE, path-leak and private-document checks are current.
  Full tooling, normal phase-close, graph-all after roadmap publication and
  whole-memory evaluation stay excluded; repository-wide closure remains
  **UNKNOWN**.
- [x] Keep `capability-types.ts`, `normaliseFloor`, `verifyGovernedFlows` and
  every caller active. This reference-only proof grants no consumer-switch,
  production, release or retirement authority.

### Twelfth physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Repair the retained TypeScript `normalizeCapability` reference so only
  own entries in the five-alias table can normalize. Hostile prototype names
  previously returned inherited non-String values; the focused RED/GREEN
  regression now passes **8/8**.
- [x] Express the repaired five-alias decision as package-owned
  `src/self-hosted/capability-normalization.fungi`. Every non-alias String is
  returned byte-for-byte unchanged through exhaustive `match`; the source
  contains no null, NaN, `else if`, exception syntax, `for`, `while`, or
  `loop`.
- [x] Prove parity across 18 canonical and hostile Strings through the typed
  interpreter and public `isAdmissibleCapability` caller (**10/10** combined),
  then run the complete compiler package at **6,357/6,357**.
- [x] Publish one physical `.slide` through independent SLIDE `dc1add7`, pin
  executable registry `slide.registry.executable-gir.v2c-bounded-wide-control-flow.v1`
  and its exact digest, independently re-admit through VOK, verify typed String
  receipts, and refuse malformed arguments, work exhaustion plus source and
  artifact mutations (**1/1**, zero skips).
- [x] Run the bounded complete package owner: **100/100 packages and 9,577
  tests** pass in **274.0s** with captured exit code 0. Retirement now tracks
  **1,431** executable-family paths and **121** `.fungi` source assets.
- [x] Close the twelfth slice's generated owners in the shared bounded wave
  recorded by the thirteenth checkpoint above.
- [x] Keep `capability-types.ts`, `normalizeCapability`,
  `isAdmissibleCapability` and every caller active. This reference-only proof
  grants no consumer-switch, production, release or retirement authority.

### Eleventh physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express Tower-Citizen's exported `collapse` K3 trust-boundary decision
  as the package-owned `collapseVerdict` flow in
  `src/self-hosted/authorization-boundary.fungi`. Exhaustive typed `check`
  maps only Allow to `"allow"`; Unknown and Deny both map to `"deny"`. The
  source contains no null, NaN, `else if`, exception syntax, `for`, `while`,
  or `loop`.
- [x] Prove the complete K3 collapse table against real TypeScript (**2/2**),
  keep the combined authorization/collapse neighborhood at **4/4**, and run
  the complete Tower-Citizen package at **505/505**.
- [x] Publish one physical `.slide` through independent SLIDE `dc1add7`,
  independently re-admit it through VOK, verify typed String receipts, keep
  Unknown closed, and refuse malformed arguments plus source/artifact
  mutations (**1/1**, zero skips; combined physical neighborhood **2/2**).
- [x] Run the bounded complete package owner: **100/100 packages and 9,574
  tests** pass in **277.8s** with captured exit code 0. Retirement now tracks
  **1,430** executable-family paths and **120** `.fungi` source assets.
- [x] Finish the shared ninth-through-eleventh bounded owner wave: graph
  generation is **7/7**, semantic outputs are **3/3** with **903** test nodes,
  roadmap is **5/5**, canonical counts are **7/7** plus self-test, Golden is
  **11/11 checked + 11/11 execution vectors**, and retirement, percentage,
  status, code-index, pinned SLIDE and path-leak checks are current. The full
  primary graph conserves **50,112 nodes / 133,585 edges** at its exact Git
  head with `stale: false`, the new collapse proof is queryable, and Myco is
  refreshed. Full tooling, normal phase-close, graph-all-after-roadmap and
  whole-memory evaluation stay excluded; repository-wide closure remains
  **UNKNOWN**.
- [x] Keep `three-valued-governance.ts`, `collapse`, `decideAtBoundary` and
  every caller active. This reference-only proof grants no consumer-switch,
  production, release or retirement authority.

### Tenth physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express Tower-Citizen's exported `authorize` decision as package-owned
  `authorizeVerdict`. Exact Allow returns true; Unknown and Deny return false.
  The exhaustive typed source contains no null, NaN, `else if`, exception
  syntax, `for`, `while`, or `loop`.
- [x] Prove the complete K3 authorization table against exported TypeScript
  (**2/2**) and run the complete Tower-Citizen package at **503/503**.
- [x] Publish one physical `.slide` through independent SLIDE `dc1add7`,
  independently re-admit it through VOK, verify typed Bool receipts, and
  refuse malformed arguments plus source/artifact mutations (**1/1**, zero
  skips).
- [x] Record the aggregate honestly: the monitored owner reached Tower after
  the adjacent eleventh proof joined, so its captured result is the combined
  **100/100 packages and 9,574 tests in 277.8s**, not an invented isolated
  tenth-only total. Tenth retirement evidence was **1,429** executable-family
  paths and **120** `.fungi` source assets.
- [x] Close generated owners in the shared ninth-through-eleventh wave; the
  exact bounded matrix is recorded in the eleventh checkpoint above.
- [x] Keep the TypeScript decision and every caller active; no consumer-switch,
  production, release or retirement authority follows.

### Ninth physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express the naming tool's private deterministic `isGenericTypeName`
  decision from `naming-checker.ts` in the package-owned
  `src/self-hosted/generic-type-name.fungi`. It applies exact immutable String
  edge trimming and accepts only `Any`, `Object`, or `unknown`; the source
  contains no null, NaN, `else if`, exception syntax, `for`, `while`, or
  `loop`.
- [x] Prove exact parity with the real public `checkNaming` caller across 18
  canonical and hostile Strings (**2/2**), with the complete naming package at
  **19/19**.
- [x] Reuse independent SLIDE `dc1add7`, Contract 83 and the closed immutable
  text-trim registry without widening its opcode or policy surface. Publish
  one physical `.slide`, independently re-admit it through VOK, verify typed
  Bool receipts, and refuse malformed arguments, surplus input, invalid
  UTF-16, work exhaustion, source mutation and artifact mutation (**1/1**,
  zero skips).
- [x] Run the bounded complete package owner: **100/100 packages and 9,570
  tests** pass in **279.7s** with captured exit code 0. Retirement now tracks
  **1,428** executable-family paths and **119** `.fungi` source assets.
- [x] Finish the ninth slice's generated owners in the shared bounded wave
  recorded by the eleventh checkpoint. Full tooling, normal phase-close,
  graph-all-after-roadmap and whole-memory evaluation stay excluded;
  repository-wide closure remains **UNKNOWN**.
- [x] Keep `naming-checker.ts`, `isGenericTypeName`, `checkNaming`,
  `runNamingAudit`, the CLI and every consumer active. This reference-only
  proof grants no consumer-switch, production, release or retirement
  authority.

### Eighth physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express the naming tool's private deterministic
  `isImplicitReturnType` decision from `naming-checker.ts` as package-owned
  `src/self-hosted/implicit-return-type.fungi`. It applies exact immutable
  String edge trimming and accepts only `""`, `"void"`, or `"Void"`; the
  source contains no null, NaN, `else if`, exception syntax, `for`, `while`,
  or `loop`.
- [x] Prove exact parity with the real public `checkNaming` caller across 15
  canonical and hostile Strings (**2/2**), with the complete naming package at
  **17/17**.
- [x] Use independent SLIDE `dc1add7` and Contract 83 to lower exact
  zero-argument `String.trim()` through opcode 43. The focused SLIDE
  compiler/VOK/package/contract neighborhood passes **101/101**; forbidden
  state and path-leak scans report zero findings.
- [x] Publish one physical `.slide`, independently re-admit it through VOK and
  verify every vector as a typed Bool receipt against the public TypeScript
  caller. Wrong arguments, surplus input, an unpaired surrogate, insufficient
  work, source mutation and one-byte artifact mutation refuse (**1/1**, zero
  skips).
- [x] Run the bounded complete package owner: **100/100 packages and 9,568
  tests** pass in **274.9s**. Graph generation/check is **7/7**, semantic
  outputs are **3/3** with **897** test nodes, retirement tracks **1,427**
  executable-family paths and **118** `.fungi` source assets, and Myco indexes
  **4,983 files**.
- [x] Finish the eighth slice's bounded owner matrix: percentage freshness,
  status, roadmap **5/5**, canonical counts **7/7** plus anti-neutering
  self-test, Golden **11/11 checked + 11/11 execution vectors**, diagnostic
  code index, semantic outputs **3/3**, retirement, pinned SLIDE evidence and
  path-leak enforcement are current. The primary graph is force-rebuilt at the
  final committed head and independently checked for exact head, conserved
  node/edge totals and `stale: false`. Full tooling, normal phase-close,
  graph-all-after-roadmap and whole-memory evaluation stay excluded;
  repository-wide closure remains **UNKNOWN**.
- [x] Keep `naming-checker.ts`, its private TypeScript decision,
  `checkNaming`, `runNamingAudit`, the CLI and every consumer active. This
  reference-only proof grants no consumer-switch, production, release or
  retirement authority.

### Seventh physical TypeScript-to-Fungi conversion slice - 2026-08-12

- [x] Express the compiler's private deterministic qualifier escalation table
  from `governance-diff.ts` as package-owned `qualifierRank` plus
  `qualifierEscalated` flows in
  `src/self-hosted/governance-qualifier-escalation.fungi`. Unknown Strings keep
  rank zero; the source contains no null, NaN, `else if`, exception syntax,
  `for` or `loop`.
- [x] Prove the source-authoritative table and strict comparison across the
  public TypeScript caller, typed interpreter and signed/admitted Wasm
  (**2/2**), with the complete compiler package at **6,354/6,354**.
- [x] Use independent SLIDE `71abe86` to select its existing bounded
  wide-control registry by exact lowered block count. The focused SLIDE
  compiler/package neighborhood is **71/71**, while a program beyond the
  unchanged sixteen-block ceiling still refuses.
- [x] Publish one physical `.slide`, independently re-admit it through VOK and
  verify the complete 11 x 11 canonical-plus-hostile matrix as typed Bool
  receipts. Wrong arguments, an unpaired surrogate, source mutation and a
  one-byte artifact mutation refuse (**1/1**, zero skips).
- [x] Refresh the seventh slice's generated owners through bounded checks. The
  complete package owner passes **100/100 packages and 9,566 tests**; graph is
  **7/7**, semantic outputs **3/3**, roadmap outputs **5/5**, canonical
  consumers **7/7**, and Golden is **11/11 checked + 11/11 execution
  vectors**. Myco indexes **4,977 files** at the closure checkpoint.
- [x] Re-index primary codebase-memory through a full, conserved rebuild:
  **49,929/49,929 nodes**, **133,080/133,080 edges**, exact indexed/Git HEAD,
  `stale: false`, and the new physical test queryable as a graph file node.
  Full tooling, normal phase-close, graph-all-after-roadmap and whole-memory
  evaluation remain excluded; repository-wide closure remains **UNKNOWN**.
- [x] Keep `governance-diff.ts`, its TypeScript decision and every consumer
  active. This reference-only proof grants no consumer-switch, bootstrap,
  production, release or retirement authority.

### Sixth physical TypeScript-to-Fungi conversion slice - 2026-08-11

- [x] Translate the compiler's private deterministic `isValidStrategy`
  decision from `runtime/retryPolicy.ts` into package-owned
  `src/self-hosted/retry-strategy.fungi`. It returns true only for exact
  `none`, `linear` or `exponential_backoff` and contains no null, NaN,
  `else if`, exception syntax, `for` or `loop`.
- [x] Prove ten canonical and hostile Strings through typed interpretation,
  signed/admitted Wasm and the public `parseRetryPolicy` path. The focused
  proof is **3/3** and the compiler package is **6,354/6,354** with zero
  failures and zero skips.
- [x] Compile the exact Fungi bytes through clean SLIDE `ac8a041`, publish one
  physical `.slide`, independently re-admit it through VOK, execute all ten
  vectors, and refuse wrong typed arguments, an unpaired surrogate, source
  mutation and a one-byte artifact mutation (**1/1**, zero skips).
- [x] Refresh the sixth slice's generated owners and both indexes through
  bounded checks. The complete package owner passes **100/100 packages and
  9,566 tests** in **306.0s**; graph is **7/7**, semantic outputs **3/3**,
  roadmap outputs **5/5**, canonical consumers **7/7**, and Golden is **11/11
  checked + 11/11 execution vectors**. Full tooling, normal phase-close and
  whole-memory evaluation remain excluded; repository-wide closure remains
  **UNKNOWN**.
- [x] Keep `retryPolicy.ts`, `isValidStrategy`, `parseRetryPolicy` and every
  consumer active. This reference-only proof grants no consumer-switch,
  bootstrap, production, release or retirement authority.

### Fifth physical TypeScript-to-Fungi conversion slice - 2026-08-11

- [x] Translate the compiler's private deterministic `is64BitWatType`
  decision from `wat-emitter.ts` into package-owned
  `src/self-hosted/wat-64-bit-type.fungi`. It returns true only for exact
  `Int64` or `UInt64` and contains no null, NaN, `else if`, exception syntax,
  `for` or `loop`.
- [x] Prove canonical and hostile Strings through strict checking, typed
  interpretation, signed/admitted Wasm and the public WAT-emission path. The
  focused proof is **3/3** and the compiler package is **6,351/6,351** with
  zero failures and zero skips.
- [x] Compile the exact Fungi bytes through clean SLIDE `ac8a041`, publish one
  physical `.slide`, independently re-admit it through VOK, execute all nine
  vectors, and refuse wrong typed arguments, an unpaired surrogate, source
  mutation and a one-byte artifact mutation (**1/1**, zero skips).
- [x] Refresh the fifth slice's generated owners and both indexes through
  bounded checks. The complete package owner passes **100/100 packages and
  9,563 tests** in **286.1s**; graph is **7/7**, semantic outputs **3/3**,
  roadmap outputs **5/5**, canonical consumers **7/7**, and Golden is **11/11
  checked + 11/11 execution vectors**. Codebase-memory committed **49,867
  nodes / 132,886 edges** at its exact indexed head; Myco indexes **4,970
  files / 77,466 terms**. Full tooling, normal phase-close and whole-memory
  evaluation remain excluded; repository-wide closure remains **UNKNOWN**.
- [x] Keep `wat-emitter.ts`, `is64BitWatType` and every consumer active. This
  reference-only proof grants no consumer-switch, bootstrap, production,
  release or retirement authority.

### Fourth physical TypeScript-to-Fungi conversion slice - 2026-08-11

- [x] Translate the sentinel-power package's private, deterministic
  `powerRank` decision from `power-governor.ts` into the existing package-owned
  `src/self-hosted/power-governor.fungi`. The pure flow preserves the exact
  `native -> 0`, `simd -> 1`, `shadow -> 2`, non-member `-> -1` mapping and
  contains no null, NaN, `else if`, exception syntax, `for` or `loop`.
- [x] Prove eight canonical and hostile String vectors through typed
  interpretation and signed/admitted Wasm, and compare the existing public
  `PowerGovernor.requestAdjustment` decision at all three power states. Strict
  checking reports **0 errors / 0 governance warnings**; the focused proof is
  **1/1** and the sentinel-power package is **18/18** with zero skips.
- [x] Compile the exact Fungi bytes through clean SLIDE `ac8a041`, publish one
  physical `.slide`, independently re-admit it through VOK, execute all eight
  vectors, and refuse wrong typed arguments, an unpaired surrogate, source
  mutation and a one-byte physical artifact mutation (**1/1**, zero skips).
- [x] Refresh the fourth slice's generated owners and indexes through their
  bounded checks. Golden is **11/11**, semantic is **3/3**, graph is **7/7**,
  canonical count consumers are **7/7 at 9,558**, roadmap/subway is **5/5**,
  and codebase-memory matched **49,778/49,778 nodes** plus
  **132,656/132,656 edges** at the generated-owner commit. Myco indexes
  **4,959 files / 77,439 terms**. Full tooling and normal phase-close remain
  deliberately excluded because the prior isolated tooling process coincided
  with the host crash; repository-wide closure is therefore **UNKNOWN**, not
  green.
- [x] Keep `power-governor.ts`, `powerRank`, `PowerGovernor.requestAdjustment`
  and every consumer active. This is a reference-only conversion proof and
  grants no consumer-switch, bootstrap, production, hardware, release or
  retirement authority.

### Third physical TypeScript-to-Fungi conversion slice - 2026-08-11

- [x] Translate the compiler's private, deterministic `isCompatibleType`
  decision from `plugin-schema.ts` into the package-owned
  `src/self-hosted/plugin-type-compatibility.fungi`. The pure flow accepts two
  Strings and returns true only for `Int` to `Float`; it contains no null,
  NaN, `else if`, exception syntax, `for` or `loop`.
- [x] Prove the complete 7 x 7 canonical matrix, seven hostile String pairs,
  strict checking, interpreted parity and signed/admitted Wasm parity. The
  owning compiler package passes **6,346/6,346** with zero failures.
- [x] Compile the exact Fungi bytes through clean SLIDE `ac8a041`, publish one
  physical `.slide`, independently re-admit and execute all canonical and
  hostile pairs, and refuse wrong typed arguments, source mutation and a
  one-byte physical artifact mutation (**1/1**, zero skips).
- [ ] Close normal phase-close against this third slice. The repository-wide
  aggregate is green at **100/100 packages and 9,558 tests** in **323.0s**;
  governed tooling is **598 total / 585 pass / 13 intentional skips / 0 fail**
  in **82.6s**; generated owners, graph **7/7**, canonical count consumers
  **7/7** and the roadmap are current. Phase-close remains the final exit.
- [x] Keep `plugin-schema.ts`, `validatePluginInput` and every consumer active.
  This is a reference-only conversion proof and grants no plugin-execution,
  consumer-switch, bootstrap, production, release or retirement authority.

### Second physical TypeScript-to-Fungi conversion slice extended - 2026-08-11

- [x] Translate the compiler's closed `combineTrust`, `boundaryTrusted`,
  `trustName` and `refute` scalar slice from `hardening-residency.ts` into the package-owned
  `src/self-hosted/hardening-trust-boundary.fungi`. It uses typed `Verdict`,
  exhaustive `check`, a fail-closed `Bool` boundary, and none of the forbidden
  null/NaN, exception, `else if`, `for` or `loop` forms.
- [x] Prove exact TypeScript and literal-table parity across all nine K3
  conjunction vectors, all three release vectors, all three trust-name vectors
  and the sticky zero-argument refutation. The exact Fungi source reports zero
  strict errors and zero governance warnings across four flows; the owning
  compiler package passes **6,344/6,344**.
- [x] Compile the exact bytes through the existing clean SLIDE `ac8a041`
  Verdict/Bool/String scalar profile into four physical `.slide` exports.
  Independently re-admit and execute all sixteen positive typed VOK vectors,
  keep deny and unknown
  release values false, and refuse source mutation, malformed trits and a
  one-byte physical artifact mutation (**3/3** focused, zero skips).
- [x] Re-run the canonical package owner, governed tooling, generated owners and
  normal phase-close after this extension. The current aggregate is **100/100
  packages and 9,556 tests**, zero failures in **311.9s**; governed tooling is
  **597 total / 585 pass / 12 intentional skips / 0 fail** in **85.7s**; graph
  is **7/7**, all seven canonical count consumers agree, Golden is **11/11
  checked + 11/11 vectors**,
  and every normal phase-close blocking gate passes in **704.8s**. This is
  verification evidence, not release or retirement authority.
- [x] Keep `hardening-residency.ts` and all compiler consumers active. This
  non-retiring slice grants no bootstrap fixpoint, consumer switch, release,
  production or TypeScript-retirement authority.

### First physical TypeScript-to-Fungi conversion slice - 2026-08-11

- [x] Translate the closed `triNot`, `triAnd`, `triOr` and `triNor` slice from
  `galerina-core-logic/src/index.ts` into the package-owned
  `src/self-hosted/tri-ops.fungi`. The source uses typed `Verdict`, exhaustive
  `check`, no `null`/`NaN`, no exception syntax, no `else if`, and no `for` or
  `loop`.
- [x] Prove strict Galerina checking and complete differential parity over all
  three unary and nine binary K3 vectors. The owning package is **55/55** and
  the exact Fungi file reports zero errors and zero governance warnings.
- [x] Close the independent SLIDE frontend gap for exactly the three typed
  Verdict constructors. SLIDE checkpoint `ac8a041` is **986/986 across 97
  suites**, with a current 91-file tool manifest, zero forbidden-state tokens,
  path hygiene over 767 targets and internally consistent contracts at K3 `0`.
- [x] Compile the exact Fungi bytes into four physical `.slide` exports,
  independently re-admit and execute every K3 vector through VOK typed receipts,
  reject invalid Verdict arguments and refuse a one-byte artifact mutation.
- [x] Close the repository evidence at the bounded slice: **100/100 packages
  and 9,554 tests** in **299.9s**, tooling **583 pass / 12 intentional skips**,
  Golden Pack **11/11 + 11/11**, graph **7/7**, and normal phase-close every
  blocking gate in **660.4s**. This is verification, not release authority.
- [ ] Keep the TypeScript source and its consumers active. This proves one
  four-flow, reference-only conversion slice; it does not retire the source
  file, authorize production, or reduce repository retirement debt until the
  consumer-switch and terminal-retirement gates are independently closed.

### Pre-conversion security closure - 2026-08-11

- [x] Repair the benchmark harness so its deliberately high-volume framework
  sample declares a benchmark-only route limit instead of exhausting the App
  Kernel's secure production default during warm-up. The benchmark package is
  **57/57**; the production default remains unchanged.
- [x] Fail closed after the auth security hardening changed the package digest.
  Remove the now-stale live auth manifest and signed live index, refresh only
  the unsigned candidate identity to the re-derived package bytes, and retain
  the immutable historical generation as historical evidence. No signature or
  live-package authority was fabricated or copied forward.
- [x] Keep the public registry empty and non-authorizing until a new offline
  Ed25519 + ML-DSA-65 generation ceremony signs the current hardened
  candidate. The 2026-07-30 signed registry artifact is historical because
  later security hardening changed the package bytes; it is not current live
  authority. The registry package passes **35/35**, including exact candidate
  identity and refusal of fully-authorized public publication while the live
  index is absent.
- [x] Reconcile the production consumer with that denied live state. App Kernel
  now proves exact bootstrap refusal, prevents caller freshness/revocation
  scalars from reviving an absent index, and retains positive admission only
  through the authenticated immutable-generation path (**229/229**). The full
  repository lane passes **100/100 packages and 9,554 tests** in **299.9s**.
- [ ] After the final unsigned evidence set and current package bytes are
  fixed, the owner performs the offline hybrid-signing ceremony and returns
  public-only artifacts for independent verification. Until then,
  distribution, release and production authority remain denied. Do not repeat
  the historical 2026-07-30 ceremony merely to satisfy this row.

### VOK assurance fabric Chapter 3 integration - 2026-08-10

- [x] Bind the semantic-assurance graph into the closed roadmap evidence DAG as
  the eighth predecessor (nine nodes including the aggregate root). Stale
  semantic provenance becomes `UNKNOWN`; malformed provenance or an incomplete
  descriptor refuses publication. The graph umbrella now runs and checks seven
  dependency-ordered children, and normal phase-close has the additional
  blocking `semantic:coverage` gate.
- [x] Publish the semantic graph only through its owner: 6 release/system
  requirements, 1 system contract, 0 parser-proven routes, 100 packages, 882
  test-evidence nodes, 6 detector mappings and **1,420** complete
  executable-family paths. The current family remains 504 `.ts`, 15 `.d.ts`,
  889 `.mjs` and 12 `.js` paths (zero `.mts`, `.cts` and `.cjs`); terminal
  retirement remains open.
- [x] Retain the authority boundary: the semantic graph's local consistency
  state is `ALLOW (1)`, but the generated roadmap aggregate is explicitly
  non-authorizing and K3 **`0`** (`UNKNOWN`) because it retains independent
  unknown predecessors. No production, release, signing, conversion, execution
  or retirement authority follows.
- [x] Re-run the integration surface: the roadmap/graph/phase-close tests pass
  **16/16**, the explicit assurance-family enumeration passes **74/74**, and
  the latest complete package lane passes **100/100 packages and 9,612 tests**
  in 284.5 seconds. These are verification evidence, not release authority.

### VOK assurance fabric Chapter 1 implementation - 2026-08-10

- [x] Repair the `.fungi` unused-binding identity for `unsafe let`. The linter
  now tracks the declared binding rather than reporting `unsafe`; focused
  regression evidence is **15/15**, canonical examples 009 and 151 each check
  exactly one file with no warning, and the compiler is **6,326/6,326**.
- [x] Implement the private, non-authorizing Chapter 1 result model, governed
  candidate-manifest validator, boundary-untrusted observation intake, Signet/
  Wax Seal lifecycle, legacy-exit adapter and differential shadow runner. The
  focused assurance surface is **49/49**. Only exact `(D,C,A)=(+1,+1,+1)` can
  derive the conceptual allow vector; analyzers remain limited to `{-1,0}`.
  Independent review corrections close the tag/source/trit relation, brand
  canonical results, exact-check differential records and variants, refuse
  duplicate decoded JSON keys, bind legacy report root/outcome conservation,
  treat candidate-only identities as unknown, isolate analyzer environments
  and digest the explicit host environment allow-list. All five candidate
  process-control fields remain comparison evidence; candidate-only timeout,
  cleanup or output-limit state cannot be discarded into agreement.
- [x] Enforce the Wax Seal refusal rule: a missing seal is K3 `0`; any copied,
  altered, forged, wrong-subject, revoked or stale-context seal is K3 `-1`.
  Even an exact live seal is terminal, unauthenticated reference evidence and
  cannot mint a private admitted object, sink capability, affine lease or
  production authority.
- [x] Keep the existing phase-close runner authoritative. The new runner is an
  explicit shadow only: it normalizes legacy absence variants, compares exact
  result/process identities, refuses candidate `+1` and reports agreement,
  omission, mismatch or build-point drift without authority.
- [x] Re-run the complete governed package ledger: **100/100 packages and
  9,498/9,498 tests**, zero failures in **278.5s**, including compiler
  **6,326/6,326**.
- [x] Close the regenerated normal custody state: authoritative phase-close is
  **89/89** in **568.0s**, including **489 passed tooling tests**, Golden Pack
  **11/11 + 11/11**, graph **6/6**, current
  code index/registry and zero failed rows. Its legacy `authorizing: true` field
  is a phase-close claim only and grants no VOK, release or production authority.
  The first post-review attempt refused **88/89** on a transient Windows file-
  open error while writing `Galerina_GRAPH_REPORT.md`; isolated 6/6 generation
  and 6/6 checking passed, and the complete unchanged-tree rerun then closed
  89/89. The refused run is retained as evidence, not relabelled as success.
  After the final process-control regression was added, a later close also
  refused 88/89 because its new source lines had not yet been regenerated into
  the code index. The owning index generator and exact check passed, followed
  by the final 89/89 close above.
- [x] Record reproducible example evidence at the compiler's admitted boundary:
  run `check --strict .` with the working directory set independently to
  `docs/examples/Level-1-Basics/009-unsafe-let-boundary` and
  `docs/examples/Level-4-Security/151-http-request-boundary`. Both pass exactly
  **1 file**. Repo-root direct paths remain correctly ignored and must not be
  cited as successful evidence.
- [ ] Do not switch cadence or authority to Chapter 1. The live command
  manifest remains absent by design; authenticated Signet custody, hostile
  process containment, the evidence DAG, semantic coverage graphs and the
  reviewed authority transition remain Chapters 2-4 or later release gates.

### Conversion-readiness fixed point - 2026-08-10

- [x] Publish the canonical current package ledger through its owning runner:
  **100/100 packages, 9,498/9,498 tests, zero failures**, including compiler
  **6,326/6,326**. This supersedes the 9,470-test current-state route in memory
  and the lower dated sections; those older figures remain historical evidence.
- [x] Regenerate and independently check the project graph, integrity graph,
  Knowledge Base graph, package graph, dev-tool index and Fungi capability
  inventory: **6/6 generate and 6/6 check**. Refresh the code index, coverage
  report, Golden Pack, flat-package root lock, percent audit, status blocks and
  subway only through their owning fail-closed generators.
- [x] Diagnose the initial phase-close refusal before regenerating. Its four
  causes were stale derived state after the compiler/Hypha update: Golden
  runtime-closure identity, code-index identity, coverage provenance and the
  flat-package root lock. The repaired normal close passes every blocking gate
  in **577.8s**, including **445 tooling tests**, Golden Pack **11/11 checked +
  11/11 execution vectors**, graph **6/6**, and the security audit over **31
  files with zero findings**.
- [x] Close Lyth-Weaver S1-S5 at the repository/laboratory boundary. Lyth head
  `bbbb8fe` passes **594/594 checks**, type checking, **14/14** sabotage
  controls, mutation evidence and a sealed Codex Security scan with zero
  findings. This proves neither OS-sandbox isolation nor production authority.
- [x] Check Codex memory as an index rather than a warehouse. The current route
  is stale: it still names Galerina `90699318`, **9,470** tests and SLIDE
  **866/866**. Do not treat those memory routes as current evidence; repository
  ledgers remain authoritative until a focused memory-index update is admitted.
- [x] Run the exhaustive close against this same custody state. Every blocking
  gate passes in **859.0s**, including the complete **100/100-package / 9,496
  test** lane in **285.8s** and **445 tooling tests**. The roadmap, graph,
  percentage, status and subway artifacts were refreshed after recording this
  result and their independent drift checks pass.
- [ ] Keep conversion refused until SLIDE S1 is closed and TritMesh:QL is either
  remediated or explicitly excluded from the shipping path. Green Galerina and
  Lyth repository evidence grants no package-conversion, retirement, signing,
  release or production authority.
- [x] Repair the `.fungi` unused-binding analysis for `unsafe let`. The two
  refusal regressions and examples 009/151 now prove the declared value is
  tracked and `unsafe` is not misreported as a binding. The separate
  `examples/ai-inference/classifyMessage.fungi` type/effect/tier drift remains
  open, so that file is still illustrative rather than normative.

### TODO, roadmap and percentage-audit housekeeping - 2026-08-09

- [x] Keep memory as a routing index and store the detailed reconciliation in
  [the focused housekeeping record](reports/todo-roadmap-housekeeping-2026-08-09.md).
- [x] Inventory all **32 tracked TODO files** and **16 tracked roadmap files**.
  Package TODO checkboxes remain owned by their packages; dated roadmaps remain
  historical evidence and were not restamped as current completion claims.
- [x] Run the canonical percentage audit. Ship-readiness is **100%**,
  zero-trust thesis average **78%**, build-progress average **75%**, and the
  TODO document state is **1,200 done / 910 open / 2,110 total (56.9%)** after
  the G1-G4 remediation checkboxes were reconciled.
  These are separate evidence classes, not a production-authority percentage.
- [x] Replace 21 implicit absence sentinels in the percentage toolchain with
  closed row/diff variants, finite-number refusal and focused regression tests.
  The compiler checkpoint is now derived from the current **6,319/6,319**
  compiler version record.
- [x] Regenerate the percentage audit/history, generated status blocks and
  component-health subway through their owning tools. The registry now contains
  **31 workstreams: 16 shipped, 11 building, 1 build-pending and 3 post-v1**;
  every registered state renders or the generator refuses. Final normal
  phase-close passes **89/89** with **444 tooling tests**, generator contracts
  **16/16**, graph generation/check **6/6**, and the percent-fresh gate green.
- [x] Record RD-0792 as a later `.gate` v4 synthesize-only experiment requiring
  rework. It is not a prerequisite and does not replace the current Galerina
  source -> GIR -> SLIDE/VOK conversion route.
- [ ] Close the security gates below and rerun the complete custody state before
  conversion. Housekeeping and green percentage checks grant no conversion or
  production authority.

### Pre-conversion security hold - 2026-08-09

- [x] Seal repository-wide Codex Security scans for Galerina, SLIDE,
  Lyth-Weaver and TritMesh:QL. The result is **2 high / 7 medium / 8 low**
  reportable findings across the four scopes. The owner waived the repeat pass
  through `Anthropic-Cybersecurity-Skills`; it was not run and is not claimed.
  See [the durable gate record](security/pre-conversion-security-gate-2026-08-09.md).
- [x] Run Galerina's graph, index, test and audit surface. Graph generation is
  **6/6** and normal phase-close passes every blocking gate in **577.3s**.
  The complete aggregate is **99/100 packages / 9,436 tests** and exhaustive
  phase-close refuses at `tests:all-packages` because the live sibling Hypha
  working tree has an in-progress extractor digest.
- [x] Prove the Hypha classification without touching owner work. Isolated
  committed Galerina plus committed Hypha reproduces the recorded provenance
  digest and passes **42/42** focused tests. The live complete lane remains
  failed until sibling custody is resolved and the aggregate is freshly rerun.
- [x] **G1:** route compile, `run()` and `serve()` through one total admission
  boundary. Production/deterministic governance errors, mode disagreement,
  unknown modes, missing flow metadata and request-time execution now refuse;
  the focused admission and route surface passes **13/13**.
- [x] **G2:** replace permissive risk-CLI parsing with finite canonical
  decoders. `NaN`, infinity, exponent/partial forms, negatives and out-of-range
  values refuse nonzero; the complete security-devtools package passes
  **51/51**.
- [x] **G3:** narrow the path helper to an explicit `lexical-only` assurance.
  Its API/help text now state that it cannot prove symlink, junction, reparse,
  mount or rename-race identity and therefore cannot authorize a file use.
- [x] **G4:** reconcile `KNOWN-ISSUES.md` with current bounded,
  non-production evidence and add a regression check that requires the
  non-authority, open-retirement and non-production-key claims.
- [x] Close SLIDE S1 in its owning TODO. At immutable implementation
  `eed1249`, the named ten-finding remediation queue is closed, the complete
  suite passes **984/984 across 97 suites**, and the 91-file executable surface
  has zero executable `null` and zero `NaN`. Sealed scan `7263c63e` reports no
  finding across six reviewed security-critical surfaces, with honestly
  partial coverage because an independent variance worker was unavailable.
  This closes the named mechanical-conversion finding set; it does not create
  deployment authentication, signing, platform or production authority.
- [x] Close Lyth-Weaver S1-S5 before selecting its affected code for
  conversion. The 2026-08-10 fixed point records the closed laboratory gate;
  TritMesh:QL remains design-only and may not enter a shipping path until its
  six scan findings are closed or the affected material is explicitly excluded.
- [ ] Rerun the four security scopes, the complete **100-package** lane and
  exhaustive phase-close after remediation. The current Galerina custody state
  now passes normal phase-close in **639.6s**, the direct aggregate at
  **100/100 packages / 9,500/9,500 tests**, and exhaustive phase-close in
  **844.9s**. The first unchanged-tree exhaustive attempt refused only at the
  package aggregate; the direct owner rerun and one terminal retry both passed,
  so the refusal remains recorded as transient evidence rather than erased.
  The four-scope security recheck remains open; no green repository result
  grants conversion or production authority.
- [x] Re-pin Contract 85/86 to the remediated SLIDE tool at `eed1249`, migrate
  both source manifests to its exact policy/verifier context, regenerate the
  two physical `.slide` publications and retain byte-mutation refusal. The
  source-free compute paths remain executable, including all **19,683** VOK
  vectors; caller-owned disposable trust now correctly refuses instead of
  manufacturing an authenticated handle.
- [ ] Provision an external deployment authentication authority before any
  authenticated cold-boot, release or production claim. This is deliberately
  separate from mechanical source conversion: until provisioned, the boundary
  is K3 `0`, exposes no authority handle and has an explicit refusal exit.

### Fresh graph, audit and test close - 2026-08-09

- [x] Regenerate and independently check all six repository-owned graph/index
  surfaces. Project graph, integrity, Knowledge Base graph, package graph,
  dev-tool index and Fungi capability inventory pass **6/6 generate** and
  **6/6 check**.
- [x] Run the audit/lint anti-neutering surface. All **88/88** registered
  audit/lint gates have executable non-vacuity evidence and report **0
  violations**.
- [x] Run the complete registered package aggregate with bounded ownership:
  **100/100 packages, 9,470/9,470 tests, 0 failures in 253.6s**. The owned
  Galerina process population returned to zero after the run.
- [x] Treat the first normal phase-close refusal as evidence rather than a
  false positive. It found two stale generated views: the diagnostic code
  index and component-health percent audit. Their owning generators refreshed
  them; both independent checks then passed.
- [x] Run the post-regeneration exhaustive close. Every blocking cadence gate
  passed in **819.2s**, including **444 tooling tests**, the entire normal
  cadence and the complete 100-package lane. No owned Node worker remained.
- [x] Re-run independent SLIDE at the current checkout: **866/866 tests across
  96 suites**, V2 contract integrity **90 files**, closed catalog **95 files / 2
  partitions**, reference-tool manifest **89 files**, path hygiene **755
  targets**, and security closure checked with evidence K3 `0`. These are
  reference/repository facts; `authorityReleased` remains `false`.
- [ ] Add a Codex-memory layout adapter or equivalent focused detector before
  using `memory-graph.mjs` on `~/.codex/memories`. Its flat-corpus self-test is
  **9/9**, but the hierarchical Codex root currently refuses on the managed
  `memory_summary.md` and `raw_memories.md` files and index mode sees zero
  flat rows. This is a detector-scope gap, not evidence that memory contents
  are stale or unsafe.
- [x] Seal the repository production-boot composition candidate and bind it to
  the real Contract 85 consumer. It remains data-only K3 `0`, consumes **11**
  fresh physical handle pairs, exposes no restore authority and retains both
  false authority fields. Hardened closure commit `47267944` also enforces
  no-`null`, no-`NaN` internal state and an explicit total refusal exit for
  every malformed boundary input. See
  [the candidate report](reports/production-boot-composition-candidate-2026-08-09.md).
- [x] Close the complete post-candidate repository cadence: **89/89 normal**
  in **612.9s**, **90/90 exhaustive** in **868.6s**, all **100 packages / 9,470
  tests** in the exhaustive lane, and **455 tooling tests** with 444 passes,
  11 intentional skips and zero failures. Generator contract **16/16**, graph
  generation/check **6/6**, golden examples/vectors **11/11**, private-document
  leak **0**, and code index **974 / 170 live** are current.
- [ ] Authentic offline delegation/public bundle, content-bound native host,
  named-platform durability receipts, owner release, package conversion and
  terminal retirement remain open. A green repository close must not be
  relabelled as production authority.

### Documentation and generated-index housekeeping - 2026-08-09

- [x] Regenerate the component-health status blocks through their owning tool.
  The successor tracking registry is now **31 entries: 16 shipped, 11
  building, 1 build-pending and 3 post-v1**; ship-readiness and the measured
  thesis/build averages remain unchanged. See the newer housekeeping section
  above for the owning audit and closed-state correction.
- [x] Refresh Galerina's private-corpus query index. It covers **1,848 external
  Knowledge Base documents** and **1,850 total query entries** after adding the
  Galerina `README.md` and `AGENTS.md` navigation sources.
- [x] Verify the Knowledge Base's separate category/flat index through its own
  generator: **1,846 tracked, non-private documents**, 15 topic groups and 6
  document types. Private R&D remains intentionally absent from public indexes.
- [x] Design the fail-closed output-root boundary in
  `docs/superpowers/specs/2026-08-09-kb-index-output-root-admission-design.md`.
  Production output is bound to the Galerina-owned root; external corpus
  selection remains `--kb-dir`; a temporary output root is test-only.
- [ ] Implement and regression-test that design. Until the boundary is
  enforced in code, use each repository's owning generator only: invoking the
  Galerina query generator with the Knowledge Base as `--root` can overwrite
  the KB-owned flat-index format and is not valid regeneration evidence.

### Verified affected-scope verification - 2026-08-09

- [x] Independently review the current Node scan/worker implementation rather
  than treating the new timing result as architectural proof. Grok attempt
  **1/5** was path-safely refused and adjudicated in private RD-0788. Local
  source checks retain the two-cadence scheduler direction but reject its
  process-count table and its copied-environment "global lease" claim.
- [ ] Replace the unwired `process-lease-budget.cjs` proposal with one real
  atomic cross-process admission authority. Copied environment counters cannot
  coordinate concurrent sibling branches. The admitted design must close
  acquire/release races, nested ownership, owner death, crash recovery,
  heartbeat/reap evidence and an exact population ceiling before claiming a
  global bound.
- [ ] Route production graph, corpus, example-diagnostics and legacy test
  children through one owned-process boundary, or prove an equivalent bounded
  tree contract. Raw `spawnSync` remains common outside the root package runner;
  root-suite mutual exclusion and package/test ceilings do not prove every
  nested child is globally admitted.
- [ ] Build a measured process-census harness before changing concurrency:
  record exact live roots/descendants, work/span, CPU, RSS, output bytes and
  cleanup latency for `(package,test)=(1,1),(2,2),(2,4)`. Plant an orphaning
  child and a stale/undeclared dependency so the detector proves it can fail.

- [x] Measure the scan architecture rather than blame the host. Normal
  phase-close took **645.1s** and exhaustive took **1,077.4s**. The old package
  aggregate was **416.9s**; phase-close ran every top-level gate serially and
  the package runner ran every package serially despite per-file concurrency.
- [x] Add a bounded package scheduler. The compiler runs first and alone,
  package test commands that escape their flat package run serially, ordinary
  packages use **2 package x 2 test-file** slots, and graph-project stays last
  and alone. The admitted pre-registration aggregate remained **99/99 and
  9,464/9,464** in **269.2s**, 35.4% faster than the serial baseline.
- [x] Replace timestamp-based compiler cache invalidation in the governed
  Fungi corpus gate with exact path-and-byte binding. A real content change
  rechecked all **278** governed sources in 75.6s; an unchanged compiler and a
  byte-identical rebuild both reused exact evidence in **3.2s**.
- [x] Add the flat, dependency-free `galerina-devtools-impact` package and the
  owned root executor. The plan is Git-byte-derived, expands reverse package
  dependencies, routes documentation gates and refuses to `FULL_REQUIRED` for
  compiler, topology, manifest, unknown or malformed changes. All affected-
  scope evidence is explicitly non-authorizing.
- [x] Register the new package and emit the successor canonical aggregate:
  **100/100 packages, 9,470/9,470 tests, zero failures in 262.0s**. This is
  aggregate evidence only; it does not replace the full closure gate below.
- [x] Close the new 100-package fixed point. Graph generation/check is **6/6**,
  the code index is **974/974** with zero coverage holes, the KB corpus is
  **1,848 external documents** (**1,850 query entries** with Galerina's two
  navigation sources), normal phase-close is **89/89 in 567.6s**, and exhaustive
  phase-close is **90/90 in 838.5s** including the complete **100-package / 9,470
  test** lane in **263.8s**. This is repository closure evidence, not a release
  receipt or production authority.
- [ ] Add a persistent/batch compiler-check protocol for the 238 curriculum
  examples and other large Fungi corpora. This is the next major normal-scan
  bottleneck; GPU offload is not appropriate for branch/string-heavy checks.
- [ ] Design authenticated affected-closure receipts before considering a
  chapter-scope result authorizing. Missing dependency edges, tool drift or
  unknown paths must continue to escalate to the complete lane.

### Authenticated typed SLIDE integration - 2026-08-09

- [x] Advance the pinned SLIDE reference implementation to Contract 86 at
  `39920eb`. The closed catalog is **2 partitions / 95 files**, the reference
  tool manifest is **89 files** at `817e9d17...1d8484`, and complete SLIDE is
  **866/866 across 96 suites** with authority unreleased.
- [x] Replace the real `restoreVerdict` test consumer's unauthenticated typed
  execution with exact hybrid-authenticated typed execution. Disposable test
  keys prove both Ed25519 and ML-DSA-65 without using or imitating offline
  production custody. Contract 85 remains **4/4**, now with an independently
  verified authenticated receipt wrapper and no fallback.
- [x] Preserve Contract 86's exhaustive **19,683/19,683** semantic proof and
  add a separate hybrid-authenticated authorizing-vector candidate. The focused
  suite is now **5/5**; exactly one exhaustive vector authorizes, malformed
  trits, wrong bytes and physical mutation refuse.
- [x] Diagnose the first full phase-close attempt rather than infer from its
  wrapper timeout. The owned tree completed and cleaned its lease; the
  authoritative rerun found one stale generated code-index caused by shifted
  test line locations. The owning fixed-point generators restored **974/974**
  code coverage with **0** registry holes.
- [x] Complete the final graph/index/phase-close/aggregate evidence after the
  documentation fixed point. Graphs are **6/6**, the code catalog is **974/974**,
  the registered aggregate is **100/100 packages / 9,470 tests**, normal closure
  is **89/89 in 567.6s** and exhaustive closure is **90/90 in 838.5s**. Do not
  infer authenticated platform, signing, durability or production authority
  from authenticated object execution.
- [x] Bind the sealed repository boot candidate to exact authenticated physical
  SLIDE receipts, a privately admitted durability profile and the real consumer.
  Focused evidence is app-kernel **215/215**, Contract 85 **4/4** and all **11**
  affine handle pairs consumed with no fallback.
- [ ] Replace disposable evidence with authentic platform, offline signing and
  durability receipts under owner custody. This is the next authority gate;
  package conversion and retirement remain separate debts.

### Contract 86 physical VOK authority candidate - 2026-08-09

- [x] Close the SLIDE work-ceiling root cause without modifying frozen
  Contract 53. SLIDE Contract 85 independently derives conservative
  transitive work for its inherited scalar call family and admits only
  **97..2,048** steps; complete SLIDE is **863/863 across 95 suites**.
- [x] Re-pin Galerina to exact SLIDE checkpoint `aa90dd7`, its **89-file**
  tool closure and manifest digest `535e1d86...69fdb`; rebuild both Contract
  85/86 source-free publications through the owning receipt-bound builder.
- [x] Extend Galerina's independent publication inspector to exact receipt v2
  semantics. Registry ID/digest pairs are allowlisted, included in package
  content identity and mutation-tested; receipt v1 remains unchanged. The
  focused builder suite is **6/6**.
- [x] Revalidate Contract 85 at **4/4**, including the real cold-boot consumer.
  Exhaustively execute Contract 86's **19,683/19,683** nine-trit vectors through
  physical `.slide`, observe exactly one authorizing vector, refuse malformed
  trits, reproduce the artifact byte-for-byte and refuse a one-byte mutation:
  **4/4**.
- [x] Run Galerina's owning graph/index/build/test/audit closure sequentially,
  regenerate only stale owned artifacts, update the roadmap/component-health
  views and preserve Node **2 -> 2**. Graph generation/check is **6/6**,
  tooling is **447 total / 437 pass / 10 intentional skips / 0 fail**, the
  aggregate is **99/99 packages / 9,464 tests / 0 fail**, and both normal and
  exhaustive phase-close lanes pass every blocking gate. Implementation
  checkpoint `ade75593` indexes at **45,711 nodes / 120,676 edges**, exactly
  equal to expected totals; Contract 86 closure-evidence checkpoint `50de0a45`
  retains the same exact graph totals. No production, signing, durability, conversion or
  retirement authority follows.

### Sequential full maintenance close - 2026-08-09

- [x] Regenerate and independently check all six Galerina repository graphs,
  the 974-entry diagnostic index, the 1,465-contract registry and the
  1,848-external-document Knowledge Base query index.
- [x] Build all **95/95** package build scripts serially, rebuild the
  non-authorizing process warden and verify the fusable-package state with no
  failure.
- [x] Run the complete Galerina test surface at concurrency one: **99/99
  packages, 9,464 tests, 0 failed**, including compiler **6,319**. Update the
  canonical counts only through the aggregate's owning `--emit-counts` mode.
- [x] Run complete SLIDE at concurrency one: **863/863 across 95 suites**, then
  pass the contract catalog, tool manifest, path-leak and security-closure
  gates without releasing authority.
- [x] Diagnose the first phase-close's three generated-state refusals, rerun
  their owning generators and checks, then pass **64/64** normal blocking gates
  and the full exhaustive blocking lane. Node remained **2 -> 2** across every
  major phase.
- [x] Record exact commands, limits and remaining authority boundaries in the
  [full maintenance report](reports/full-maintenance-regeneration-2026-08-09.md).
- [x] Complete the sentinel `restoreVerdict` consumer switch below. This
  reference-only evidence does not reduce package-conversion or retirement
  debt.

### Current route: consumer switch complete; production composition next - 2026-08-09

- [x] Add a fail-closed source-capability inventory derived from the live
  retirement graph rather than regex guesses. All **111** unexecuted `.fungi`
  sources parse without an error: **814 flows / 1,113,640 bytes**. The generated
  report records exact AST/type/operator/method demand and grants no SLIDE or
  retirement authority.
- [x] Guard the generator with **5/5** focused tests covering deterministic
  facts, an unknown-AST detector, traversal, duplicate paths, parse refusal and
  an out-of-root ledger. Add it to repository `graph-all`; the owning graph
  count becomes **6/6** once regenerated.
- [x] Probe the real sentinel-state `restoreVerdict` source through SLIDE's
  existing general pure-scalar compiler. It compiles now and returns `1` for
  present+intact, `-1` for absent, and `-1` for integrity failure.
- [x] Close Contract 85 with a canonical source manifest, pinned 89-file SLIDE
  tool closure, 617-byte physical `.slide`, receipt-bound package build and
  typed parity evidence. The focused suite is **3/3**: source-free execution,
  byte-exact rebuild and one-byte physical-object mutation refusal. The result
  remains reference-only and non-authorizing.
- [x] Re-run the complete bounded script-test surface: **441 total / 436 pass /
  5 intentional cross-checkout skips / 0 fail**, Node **2 -> 2**. The three
  Contract 85 cases are among those skips without a SLIDE checkout and pass
  **3/3** when the pinned checkout is explicitly supplied.
- [x] Reconcile live agent guidance, README claims, the capability-inventory
  decision, roadmap and component-health source after Contract 85. The
  anti-staleness detector fails on the old 828/828 claim and passes on Contract
  84's **857/857 across 94 suites** plus the separate Contract 85 **3/3**.
  Regenerated percent/subway evidence, graph **6/6** and path hygiene are green.
- [x] Bind the real sentinel-state consumer to the admitted `restoreVerdict`
  package export without weakening fail-closed recovery. The mandatory exact
  decision port has no fallback; six focused authority cases, Contract 85
  **4/4**, sentinel-state **26/26**, Tower Citizen **495/495** and the complete
  **9,464-test** aggregate are green. `cold-boot.ts` still owns serialization,
  durable storage and scrub until each responsibility has its own replacement
  and evidence. See
  [the consumer-switch report](reports/restore-verdict-consumer-switch-2026-08-09.md).
- [x] Seal and exercise the non-authorizing boot-composition candidate through
  the reference-only Contract 85 consumer path with exact physical provenance.
- [ ] Supply a content-bound native SLIDE runtime and authentic platform
  evidence. The current checkout path grants no production, signing,
  durability or retirement authority.
- [ ] Use the generated demand inventory plus a separate SLIDE admitted-
  capability manifest to choose subsequent implementation slices. Syntax
  recognition alone must never reduce the 111-source or 516-TypeScript debt.

### Current route: SLIDE Contract 84 internal owned handoff complete - 2026-08-09

- [x] Close SLIDE Contract 83 at implementation checkpoint `0579136`. Its exact
  checked-Fungi family carries two distinct append-only `Array<Int>` owners
  through fixed CFG slots, independent producer/executor validation, physical
  `.slide`, portable VEO, VOK and the flat-package path. Copy/drop/swap/
  cross-write/wrong-terminal owner mutations refuse; success and failure after
  allocation both zeroise exactly two private buffers.
- [x] At the Contract 83 checkpoint, open the first manifest-bound successor
  partition without changing the original per-partition limits. Its interim
  contract/catalog evidence was **2 partitions / 91 files**; the reference tool
  manifest was **87 files** with digest
  `9d00deab...5707a`; security closure remains Allow with evidence K3 `0`.
- [x] Run the complete SLIDE owning suite at the implementation checkpoint:
  **849/849 tests across 92 suites**; final closure-document path hygiene is
  **14/736**, and Node
  **2 -> 2**. The exact implementation graph is **9,706 nodes / 23,547
  edges**, equal to expected totals. Nothing was pushed and no authority was
  released.
- [x] Re-run the memory-index detector self-test and all four active Claude
  memory stores: zero orphan, dangling-file, duplicate-target or warehouse
  defects. The reported unresolved wikilinks remain non-authorizing suggestion
  queues rather than broken file links.
- [x] Define and implement Contract 84's semantic RED boundary for one exact internal
  cross-function owned collection handoff. Ownership must remain affine across
  the call/return boundary, refuse copy/retry/alias, and zeroise exactly once.
  This does not admit an external collection ABI or general collections.
- [x] Bind the exact two-flow source through one internal GIR `call`, independent
  producer/executor validation, physical `.slide`, portable VEO, VOK and the
  flat-package compiler. Checkpoint `81850ca` passes **857/857 tests across 94
  suites**, **2 partitions / 92 contracts**, **89 manifest-bound tools**, path
  hygiene **14/739**, closure K3 `0`, Node **2 -> 2**, and exact indexing at
  **9,755 nodes / 23,691 edges** equal to expected.
- [x] Close the SLIDE evidence ledger at local documentation head `f302182`.
  Post-document contract/tool checks remain current, path hygiene expands to
  **14/744**, closure remains K3 `0`, the complete suite remains **857/857**,
  and Node remains **2 -> 2**.
- [ ] Keep Galerina's conversion and retirement counters unchanged until an
  exact package consumer switch, generated admission evidence and complete
  Galerina/SLIDE owning gates are green.

### SLIDE Contract 82 package integration - complete - 2026-08-08

- [x] Record the next exact integration gate rather than treating Contracts 80
  and 81 as package-executable merely because their standalone paths are green.
  SLIDE commit `7bfc02e` adds the plan and RED package test for the two existing
  exact source families.
- [x] Re-run the focused test at the clean current head: **1/3 passes and 2/3
  fail**. The hostile wrong-entry/source/K3 controls already refuse; both valid
  exports are still refused by `SLIDE-PACKAGE-BUILD-001`, proving that package
  profile selection was absent before implementation.
- [x] Implement and independently verify the two exact package profiles in
  SLIDE. Galerina does not need new syntax for this increment: the accepted
  sources remain the existing bounded append-only `Array<Int>` flow and exact
  `Result<Int,String>`/`expr?` family. Implementation commit `18bc56b` binds
  exact profile ID, registry digest, source family, object and package identity;
  it provides no generic or fallback selector.
- [x] Keep typed source failure distinct from package admission failure. Once
  an exact package is admitted, negative input must preserve failure ID `4`
  and checked overflow failure ID `1`, with no fallback or host exception. The
  focused Contract 82 suite and hostile profile/registry/K3 controls are green.
- [x] Record fresh complete evidence at SLIDE documentation head `7ffe06f`:
  **90 contract files**, **83 reference tools** with manifest digest
  `397c976e...f638c5`, path leak **14 controls / 720 targets**, security closure
  `+1` with evidence K3 `0`, **831/831 tests across 90 suites**, and Node
  **2 -> 2**. Exact implementation head `18bc56b` indexes to **9,609 nodes /
  23,289 edges**, observed and expected equal.
- [ ] Keep all Galerina conversion and retirement counters unchanged until a
  real Galerina package consumer switch is green. Contract 82 closes only the
  two named profiles and releases no production or signing authority.
- [x] Resolve SLIDE's bounded contract-root capacity before adding Contract 83.
  Implementation `aa6b802` keeps the original **262,090 / 262,144-byte**
  partition and 96-file ceiling unchanged, then adds a closed catalog for at
  most eight exact sibling partitions. Focused evidence is **7/7**, complete
  SLIDE is **838/838**, the tool manifest is **84 files**, and the exact code
  graph is **9,640 nodes / 23,365 edges**.
- [x] Superseded historical gate: Contract 83's semantic RED boundary was
  subsequently implemented in the first new partition and is recorded in the
  newer Contract 83/84/85/86 sections. Catalog membership alone still grants no
  package conversion, retirement, signing, production or release authority.

### Corrected R&D reply adjudication - 2026-08-08

- [x] Preserve and adjudicate the four corrected independent replies as raw,
  private, non-authorizing evidence in the Knowledge Base. `RD-0777` through
  `RD-0781` record the executed counterexamples, maths corrections and decision
  table; none is promoted merely because it is an AI reply.
- [x] Issue four context-complete third-pass prompts: nested-loop/SSA legality,
  one atomic HostCall claim state, a no-hot-key terminal receipt, and the
  `ReadFact x AuthorityVerdict` composition boundary.
- [ ] Treat those four subjects as research lanes, not blockers that silently
  change the current compiler or SLIDE contracts. Any implementation requires
  a separately admitted contract, RED evidence and owning tests.
- [x] Refresh the Knowledge Base canonical indexes and Myco index after intake;
  private filenames remain excluded from public generated indexes.

### SLIDE Contract 81 integration boundary - 2026-08-08

- [x] Verify the first independently compiled Galerina `expr?` path rather
  than inferring it from the older Wasm emitter. SLIDE Contract 81 admits one
  exact two-flow `Result<Int,String>` family, evaluates the Result-producing
  call once, projects only on the success-dominated edge and returns the
  original registered failure unchanged on the other edge.
- [x] Record all three terminal paths: ordinary `40 -> 41`, negative input ->
  failure ID `4`, and Int32 overflow -> failure ID `1`. Host exceptions,
  fallthrough and fallback are absent; K3/context/replay/copy and every-byte
  physical mutations refuse.
- [x] Record fresh SLIDE evidence: **89 contract files**, **83 reference
  tools**, path leak **14 controls / 717 targets**, security closure `+1` with
  evidence K3 `0`, and **828/828 tests across 89 suites**.
- [x] Re-index exact SLIDE checkpoint `b7289af`: **9,598 nodes / 23,273
  edges**, expected and observed equal, with direct graph hits for the source
  derivation, compiler and both independent Result validators.
- [ ] Keep conversion and retirement credit at zero. This closes a bounded
  `Result<Int,String>` floor, not general Result, effectful or cross-package
  propagation, and releases no production or signing authority.

### SLIDE Contract 80 integration boundary - 2026-08-08

- [x] Verify the first finish-ledger owned-collection increment rather than
  claiming the whole gate. SLIDE Contract 80 independently derives one exact
  checked-Fungi append-only `Array<Int>` loop, revalidates its affine owner
  through a fixed cross-block CFG, executes it through private zeroised
  storage, physical `.slide`, portable VEO and one eight-gate VOK lease.
- [x] Record fresh bounded evidence: **87 contract files**, **81 reference
  tools**, path leak **14 controls / 708 targets**, security closure `+1` with
  evidence K3 `0`, and **819/819 tests across 86 suites** with Node **2 -> 2**.
  `authorityReleased` remains false.
- [x] Re-index SLIDE's committed Contract 80 implementation at `b82db4f`:
  **9,554 nodes / 23,144 edges**, with observed and expected totals equal and
  direct graph hits for the new compiler plus producer/executor validators.
- [ ] Keep package-conversion and retirement credit at zero for this increment.
  Galerina has not yet switched package consumers, and Contract 80 does not
  admit other element types, collection arguments/results, arbitrary mutation,
  multiple live collections or cross-function ownership. Continue SLIDE's
  finish-ledger gate 1 before typed failures, multiple effects and the later
  gates.

### Historical routing checkpoint - superseded by Contract 82 - 2026-08-08

This section records the earlier pre-Contract-80/81 route. It remains as dated
evidence; the first Contract 82 section owns current status and next work.

- [x] Verify the active local route directly before this documentation-only
  update: branch `codex/galerina-beta-v1-completion`, clean subject head
  `f5de2530`. The roadmap/TODO reconciliation at `e2c0e424` is an ancestor of
  that subject. No push was made.
- [x] Reclassify `362df72d` as the **last exact graph build point**, not the
  current repository head. Since that build point the tree gained the bounded
  RD-0755 detector as well as documentation, so its 45,665-node/120,560-edge
  totals are dated evidence and must not be quoted as the current graph.
- [x] Re-index Galerina at exact subject head `cfbe91e7`. The moderate graph
  committed **45,706 nodes / 120,650 edges**, exactly matching both expected
  counts; a graph query finds the newly added `detectVaultGaps` implementation.
- [x] Regenerate the project/KB graph outputs that correctly refused after the
  TODO changed, converge the code index and derived registry, then rerun every
  owning check. Graph-all is **5/5**; code index/registry remain **974** codes;
  component-health audit, generated status blocks, subway roadmap, dev-tool
  index and the 99-package flat-root lock all pass. Generated provenance files
  changed only through their owning generators.
- [x] Check publication state without changing it. The local upstream-tracking
  ref is `b3b84a6c`, 25 commits behind this branch. That local ref was not
  fetched in this housekeeping pass; hosted CI is therefore **unverified for
  the current unpublished branch**, not green or red. The owner remains the
  only publisher.
- [x] Verify the paired SLIDE route was clean at subject head `89f9dafc`. Its
  last indexed implementation point is `420a1e9`; the later two commits add
  only completion evidence, but exact-head graph admission still requires a
  fresh index.
- [x] Re-index the subsequent SLIDE TODO head `6e090c3`: **9,503 nodes / 22,995
  edges**, exactly matching expected counts. Its fresh gates pass **85
  contracts**, **79 reference tools**, **14 path-leak controls / 698 targets**,
  security closure `+1` with evidence K3 `0`, and **809/809 tests across 84
  suites**. The complete run held the Node census at **two to two**.

### Last fully verified generated-authority fixed point - 2026-08-08

- [x] Reconcile and commit the 27-file generated-state refresh as
  `c544cd28`. The code registry and code index required one additional bounded
  convergence pass after the first code-index write exposed one new phantom
  code; both generators then reached a fixed point at **896 codes**.
- [x] Re-run every owning drift gate after regeneration: code registry/index,
  component-health audit, generated status blocks, subway roadmap, dev-tool
  index, flat-package root lock and graph-all **5/5** all pass. Component health
  is **99/99 (100%)** and the post-run Node census is one.
- [x] Re-index Galerina at the then-exact implementation head `362df72d`:
  **45,665
  nodes and 120,560 edges**. SLIDE Contract 79 is indexed at exact
  implementation head `420a1e9`: **9,502 nodes and 22,994 edges**. SLIDE
  passes **85 contracts**, **79 reference tools**, path-leak **14 controls /
  696 targets**, security closure `+1` with evidence K3 `0`, and **809/809
  tests across 84 suites**. The complete serial SLIDE run held the observed
  Node census at **two to two** without process growth.
- [x] Close the exact historical nested-state boundary without claiming a
  general language backend. Contract 70 independently certifies one or two
  reducible counted loops; Contract 71 binds the SHA-256-pinned Galerina
  `deepNestedMutation` flow through canonical GIR, physical `.slide`, portable
  VEO, eight VOK gates and one affine lease. True/true returns seven and either
  disabled control returns zero. Contract 72 separately closes the first
  bounded owned-memory family: one local linear `Int32` buffer with checked
  store/load and terminal zeroisation. Contract 73 raises only the closed
  contract-root runway to 96 files. Contract 74 source-binds two strict-clean
  read-only `.fungi` effect families to the existing V2-B broker and mandatory
  audit route. Contract 75 carries those exact `[Bytes] -> Result<Bytes,
  Failure>` exports through the flat-package ABI while the ordinary pure
  executor refuses them. Contract 76 separately verifies a canonical object
  statement with both Ed25519 and ML-DSA-65 and opens one affine authenticated
  handle without releasing authority. Contract 77 makes that affine handle a
  prerequisite for Contract 75 package-effect execution, requires exact
  authenticated bytes to equal the package-bound `.slide` artifact, and
  proves mismatch reaches zero broker calls. General mutable collections,
  general effects/host calls, trusted anchor/time/revocation custody and
  production authority remain open.
- [x] Close the source-free side of that effect route under Contract 78. The
  physical publication loader now needs only the exact receipt and `.slide`
  files: it stable-reads and re-admits the flat descriptor, physical bundle,
  fixed effect type and V2-B GIR. Ordinary execution refuses the profile; the
  authenticated route consumes both affine handles and requires byte equality
  before provider access. No compiler build handle or checked-Fungi source is
  required by the loader. Trusted custody/time/revocation, durable replay,
  platform/native authority and package-conversion credit remain open.
- [x] Bind the same route to SLIDE's existing append-only durable nonce
  authority under Contract 79. The distinct durable entry point requires exact
  canonical prior/next lease states and commits one cross-process CAS
  generation before dispatch; replay produces zero broker calls. Power-loss
  durability remains K3 Unknown pending admitted external crash evidence, and
  no production or package-conversion authority is inferred.
- [x] Split the ambiguous "Independent SLIDE" roadmap state after Contract 79.
  The bounded source-to-execution implementation is green for its admitted
  profiles; complete Galerina language coverage and production activation stay
  blue. The exact internal and external gates are recorded in SLIDE's
  `docs/reports/slide-finish-ledger-after-contract79-2026-08-08.md`. This split
  adds visibility only and grants no package-conversion or retirement credit.
- [x] Adopt RD-0754's bounded application-resident index with verified
  on-demand object loading as the post-SLIDE architecture direction for large,
  cold or selectively accessed data. Keep its physical store in SLIDE DFE,
  verified leases in VOK and developer-facing contracts in Galerina. It is
  deliberately deferred until the SLIDE executable critical path is complete;
  the RD-0751 sandbox remains research-only and grants no implementation or
  production authority.
- [x] Close the stale concurrent-change hold. Neither the former
  `memory-sandobx/` path nor an uncommitted `bounded-cache.ts` tombstone exists
  in the current working tree; the bounded-cache programme is already tracked
  in its own dated section below. No unknown file was adopted or deleted.
- [x] Close the code-catalog shape gap before production signing authority.
  The former shape sweep's **81** was an over-broad token count; the
  syntax-bound classifier proves **73 admitted descriptive identities**, of
  which **51** are on the signing path. All 73 now appear in the derived
  **974-code** registry. The count-owning gate passes with **0 missing / 0
  ambiguous**, its detector self-test is **7/7**, and phase-close runs both the
  self-test and authoritative gate. Comments, tests, types, family/domain
  prefixes and explicit mutation fixtures cannot mint identity authority;
  dynamic code-prefix construction refuses.
- [x] Re-run the complete blocking phase-close after the catalog and generated
  evidence converged. Every blocking gate passed in **643 seconds**, including
  core tests, **433 tooling tests**, graph-all **5/5**, Golden Pack **11/11**,
  coverage **974/974**, catalog coverage **0 missing / 0 ambiguous**, artifact
  drift, governed examples and crypto suites. The post-run Node census returned
  to the single pre-existing MCP process.
- [x] Audit GitHub Actions without changing remote state at this historical
  checkpoint. SLIDE's then-latest remote security-closure was green at
  `feda0e7`; newer local contracts were not represented. Galerina's latest
  observed `main` runs were stale failures at
  `8a8997b`: full-history gitleaks reported digest/field-name false positives
  already precisely adjudicated on this branch, while the earlier conventions
  run stopped on a stale benchmark. This bullet is retained as historical CI
  evidence only; the live publication state is governed by the section above.

### Unix/macOS path-leak regression closed on the active branch - 2026-08-08

- [x] Revalidate the imported four-repository security reports against current
  repository heads instead of trusting their historical closure text. The
  earlier Galerina repair `45ffd0dd` was not an ancestor of this active branch;
  the Unix-home detector and four report leaks had therefore returned.
- [x] Restore the class fix in `aa73877c`: Linux `/home/<user>` and macOS
  `/Users/<user>` detection, placeholder and URL negative controls, scrubber
  parity, hostile-fixture markers, and redaction of both Ubuntu reports and the
  recorded hostname. No sibling checkout is required at runtime.
- [x] Prove the detector rather than infer it. The two new detector cases and
  the Unix scrubber test failed before implementation, then passed. The full
  path gate passed over **4,759 tracked entries**; scrubber **6/6**, SBOM
  self-test **23/23**, KB-graph **31/31**, and repository security-policy
  **2/2** also passed. Node census remained one before and after focused runs.

### Primary ownership resumed: Galerina beta v1 to independent SLIDE - 2026-08-08

There are no other AI workers active. Codex again owns the Galerina and SLIDE
implementation lanes end to end. Lyth/Weaver, `.gate`, experimental provider
packs and external conversion staging remain preserved secondary lanes; they
must not displace the critical path below or grant production authority.

- [x] Re-index both current repositories at exact heads: Galerina
  `9b454a35` produced 45,198 nodes and 119,314 edges; SLIDE `211b641`
  produced 8,022 nodes and 19,459 edges. Both persistent graph artifacts were
  written by the indexer.
- [x] Run the Galerina graph suite. Its first run correctly refused because
  `galerina-devtools-hypha` existed on disk but was absent from
  `galerina.workspace.json` (98 registered / 99 present). The package is now a
  registered top-level peer, its boundary output is generated, and the fresh
  graph suite passes **5/5**. No nested package or graph exemption was added.
- [x] Regenerate the exact TypeScript-retirement ledger. At this 2026-08-08
  checkpoint the debt was **516 tracked package `.ts` paths (501 in `src`)**,
  **111/111 unexecuted `.fungi` sources**, **0/42 owned host boundaries**,
  **95 package-local `node_modules` trees**, and **one nested native identity**.
  The current 2026-08-10 values are recorded in the Chapter 2 checkpoint below;
  earlier counts are historical and must not drive decisions.
- [x] Re-run the independent SLIDE baseline: contract manifest/integrity
  **66 files**, tool manifest **67 files**, security closure `+1` with evidence
  K3 `0`, and **713/713 tests across 73 suites** all pass. This is bounded
  reference evidence; `authorityReleased` remains false.
- [x] Re-run the Galerina **99-package** count-owning aggregate and exhaustive
  phase-close after the Hypha enlistment and the 2026-08-07/08 compiler,
  `.gate`, retention and audit changes. The aggregate passed **99/99 packages,
  9,452 tests, 0 failed** (compiler **6,313**). After correcting one invented
  documentation diagnostic, refreshing its exact registry/coverage/golden
  authorities, and bounding the direct tooling runner at four workers, the
  uninterrupted exhaustive close passed **88/88** in **1,055 seconds**.
  Post-run Node census returned to the one pre-existing MCP process.
- [x] Refresh the canonical component-health roadmap source and generated
  subway map without inventing completion numbers. Lyth/Weaver is carried
  under **Not a number** because its A-lane is preregistered but unrun. The
  tracking registry now records Hypha as **shipped**, the memory-retention
  tools/caches as **building** until their CI host and scheduler exist, and
  `.gate` v3 as **building** until independent review, runtime execution,
  offline signing and production release close. The generator check and its
  23-control self-test pass with all 26 registry workstreams present.
- [x] Implement the `.gate` order-six non-authorizing link-plan boundary:
  closed 11-key plan, canonical digest, deterministic component order,
  admission-time circuit snapshot, private linkable binding, emitter-input
  refusal, isolated substitution mutant, and **18/18** focused tests. This
  creates no execution or production-signing authority; G7/R2/R4/R5 remain
  separate gates.
- [x] Repair nested audit execution under Node's test runner. Retention probes
  now remove only inherited `NODE_TEST_CONTEXT`, retain suite/process custody,
  and the meta-audit preserves the failing child's last diagnostic lines.
  Tooling is **424 total / 422 pass / 2 intentional skip / 0 fail**.
- [x] Adjudicate the former `bounded-cache.ts`/`memory-sandobx` concurrent
  hold. Neither surface is outstanding in the current tree; no unknown content
  was staged, deleted or granted authority.
- [x] Close the bounded general SLIDE scalar/control core dependency-first.
  V2-C now validates complete canonical function graphs, reachable CFG, dense
  SSA, types, dominance, edge arguments, direct calls, Boolean/K3 successors,
  work budgets and one or two certified natural counted loops; the independent
  executor re-derives those facts before physical `.slide`, VOK, flat-package
  and typed-receipt admission. No fallback interpreter exists.
- [ ] Extend that green core one exact family at a time with independently
  bound source/compiler receipts. Contract 72 supplies the first local owned
  `Int32` buffer profile with linear handles, checked bounds and terminal
  zeroisation. Contract 74 supplies a source-bound validated-`Bytes` bridge to
  the existing V2-B database-read or HTTPS-fetch route with audit-before-
  release. Contract 75 binds that route to exact flat-package export identity
  and a separate broker-bearing executor. General collections, failures,
  multi-effect programs, capabilities,
  host calls and source maps remain open. Unknown or unsupported mutation,
  callback, initializer, memory, effect or host semantics must remain terminal
  before any executable handle exists.
- [x] Complete the next bounded general-body increment without overclaiming
  the general backend. Contract 66 compiles one exact checked-Fungi counted
  loop using checked `+`, `-` or `*` through Contracts 63-65, physical
  `.slide`, the flat package ABI, affine VOK and typed Safe Value receipt.
  Copied handles, retry, insufficient work, overflow, hostile source and the
  historical nested fixture refuse. Branches, nested control, owned memory,
  effects and host calls remain in the open item above.
- [x] Use the existing Contract 63 capacity rather than inventing a parallel
  executor. Contract 67 admits two through eight ordered checked state updates
  from exact source; the eight-literal form reaches the exact sixteen-
  instruction ceiling and runs through the same physical object, package,
  affine VOK and typed receipt path. Contract 66 remains the one-update
  predecessor. Conditional and nested control remain open.
- [x] Add the bounded Contract 68 conditional-loop successor. One exact
  `if/else` derives a closed K3 successor table whose unknown edge is terminal,
  a bound source digest, byte-bound source mapping and a fixed canonical GIR. It crosses the existing
  physical `.slide`, flat package, affine VOK and typed receipt path; only the
  selected arm executes. Twelve new tests include exhaustive 280-byte GIR
  mutation refusal. General/nested control, memory, effects and production
  authority remain open.
- [x] Add the bounded Contract 69 nested-conditional successor. One outer and
  one inner `if/else` carry two complete K3 successor rows, five byte-bound
  source spans and worst-case path work through a canonical 344-byte GIR,
  physical `.slide`, flat package profile and affine VOK receipt. All 344
  one-byte GIR mutations refuse. At that checkpoint the historical inner-loop
  fixture remained refused; Contracts 70-71 now supersede that exact boundary.
  Package-retirement debt and production authority do not change.
- [ ] Close production execution authority after the backend: authenticated
  producer evidence, native object identity, platform/durability receipts,
  anchor/revocation checks and the later offline ceremony. Local reference
  success cannot substitute for these inputs.
- [ ] Convert packages one dependency tranche at a time only after their exact
  `.fungi -> .slide` parity, rollback and host-boundary receipts pass. Delete
  no TypeScript, Wasm or dependency path early; reuse validated DSS/Wasm
  fragments as oracles or components where the inventory permits.
- [ ] Reach terminal retirement only when the controlling ledger independently
  reports zero `.ts`, zero unexecuted `.fungi`, zero unowned host boundaries,
  zero package-local dependency trees and zero nested identities. Then run the
  full graphs, tests, audits, generated build and the Galerina/SLIDE versus
  frozen Galerina/Wasm benchmark.

**Owner questions:** none block the current engineering sequence. Later
external-host receipts, offline signing/anchor ceremonies, public release/FTO
approval and a genuinely clean-room verifier require owner or independent
hands; they are not needed for the next general-backend increment and will be
raised only when reached.

### Memory-retention programme: bounded caches shipped, workflow wired, hosted receipts pending - 2026-09-12

Owner rulings Q2 (tools live in `scripts/`, no new package) and Q3 (staged CI)
are implemented up to one open decision. The detailed audit is retained in the
private external test workspace; public Galerina documentation does not link
outside this repository.

- [x] `BoundedCache` primitive with measured limits, and all three retention
  surfaces converted (`e99f0ddd`): execution-graph `MEMORY_CACHE`, the
  import-resolver manifest cache (which had been keyed by `moduleSource` alone
  while `nodeModulesRoot` changes the answer), and `PROOF_SHAPE_CACHE`.
- [x] Tools moved to `scripts/` per Q2: `audit-memory-leak.mjs`,
  `audit-leak-static.mjs`, `audit-retention-gate.mjs`,
  `audit-retention-nightly.mjs`, `measure-graph-cache-limits.mjs`, plus the
  KATs.
- [x] npm entry points on the house convention: `audit:retention`,
  `audit:retention:selftest`, `audit:retention:nightly`.
- [x] The bound KAT is wired **into** the gate — stage 0 self-test (fail-closed)
  and stage 1 enforcing — and the wiring is proven live: with the KAT moved
  aside the gate exits 2, restored it exits 0.
- [x] `kat-execution-graph-cache-unbounded.mjs` was a **permanently-red gate**
  (it asserted the pre-fix defect, which the container bound rather than the key
  space). Re-roled and renamed to `kat-execution-graph-cache-bound.mjs`.
- [x] The production bound measured against, for the first time: driven past its
  ceiling with 3,072 distinct keys it stops at **2,048 entries with 1,024
  evictions**, weight 6,144/65,536, item weight ~3.0. **`maxEntries` is the
  binding ceiling; `maxWeight` is never the constraint at this item weight** and
  must not be cited as an enforced limit.
- [x] **Engineering action selected under the resumed ownership:** add the
  dedicated `.github/workflows/retention.yml`; it builds the pinned compiler
  first and then runs the per-commit retention gate. The deliberately
  build-free `.github/workflows/conventions.yml` remains unchanged.
- [x] The nightly/release dynamic stage is now scheduled by the same workflow
  on Ubuntu, Windows and macOS, and runs for published releases as well as the
  nightly schedule. Hosted receipts remain platform-scoped evidence and must
  not be read as proof that no other allocator can retain memory.
- [x] Run the dynamic stage locally on Windows: both compiler subjects and the
  production cache invariant passed; the receipt is recorded in
  `docs/reports/memory-retention-boundary-catches-2026-09-12.md`.
- [x] Harden the dynamic receipt boundary after independent Astra review:
  finite numeric fields, exact units, channel classifications, and an exact
  match between `OVER BAND` channels and the leak verdict are required;
  controlled malformed, `NaN`, overflow, contradiction, timeout, and status
  mismatch cases are red.
- [ ] Collect and review the first hosted per-commit and cross-platform
  receipts; a missing, timed-out or malformed receipt remains a failure.

### Passive capability-map devtool verified against its spec - 2026-08-08

`packages-ts/galerina-devtools-hypha` meets all five spec points, verified
rather than assumed: self-locating root, in-memory by default (no db/cache/socket
module, zero dependencies, no build step), `--scan full|<target>`, CI exit codes
0/1/2 with every documented code reachable, and writes nothing unless `--out`.

- [x] Passivity **PROVEN**: a full scan leaves both the package tree
  (recursively) and an isolated scratch cwd byte-identical, and `--out` does
  write — so the null is not vacuous.
- [x] Its own "nothing written" test was **narrower than its name** (top-level
  `readdirSync` only, package dir only) and has been widened, with both halves
  proven live by mutation.
- 42/42 package tests pass.

### `.gate` v3 frontend through semantic verification - 2026-08-06

Supersedes the `.gate` posture recorded in the 2026-07-03/04 ledger sections
below (the reference checker era: "`parseGate` not wired to `cli.ts`",
front-end = `gate-check.mjs`). The v3 frontend now lives in
`packages-ts/galerina-core-compiler/` (`gate-v3-*.ts`) behind one shared
dispatcher (`gate-dispatch.ts`) reached by BOTH CLIs — the root `galerina.mjs`
routes `.gate` directly. Programme workspace: the
`ZT-Galerina-GRAPH-ASCII-v3-KTA` repository (plan/decision/exit documents and
the cross-implementation harness).

- [x] Parse + structure tier: exact `@gate 3.0.0` header, ASCII-only, closed
  section order, owner-ruled resource ceilings as `GATE_V3_LIMITS`
  (`GATE-PARSE-028..034`; a refusal is a diagnostic, never a host exception).
- [x] Registry tier: closed schema (`GATE-REGISTRY-001..015`), nominal type
  wall, exact wire typing, contract-declared `decision`/`arms`,
  `copyable`/`cut` Boolean-or-absent, argument ranges, per-terminal reason
  `vocabularies`.
- [x] Semantic tier (`GATE-SEM-001..008`): canonical GateGraph (byte-identical
  under source permutation) → asserted acyclicity → cut domination + the
  RD-0229 taint-cut separator → decision-shape backstop (warning) →
  `construction` enforced at parameter entry → worst-case (max-plus) budget
  composition, deny-side only → vocabulary refusals with unchecked families
  labelled.
- [x] Shipped examples `docs/examples/gate/`: five circuits; 01–03 resolve
  against per-circuit contracts in the compiler package's test fixtures;
  guides (README/RULES/AI-AUTHORING-GUIDE/FUNGI-TO-GATE-LIKE-FOR-LIKE) current
  with all three tiers.
- [x] `galerina check` scope fail-open closed: a check whose `ignore` patterns
  suppress every discovered file REFUSES, and a pass states its file count.
- [x] Order six is implemented as a **non-authorizing** link-plan boundary:
  closed 11-key schema, canonical bytes/digest, deterministic component order,
  admission-time circuit snapshot, private linkable binding and emitter-input
  refusal. Focused evidence is 18/18; this does not execute a circuit or release
  production authority.
- [ ] **Owner ratification pending — GD-028**: examples 04/05 reuse one
  component id at several payload types within one circuit, inexpressible
  under exact nominal typing. Decision record with options and a
  recommendation (per-use registered variants) awaits a one-word ruling; until
  then 04/05 are structure-only and the suite pins the un-contracted set.
- [ ] Remaining `.gate` programme: effect/capability envelope check (declared
  vs resolved),
  circuit-level verdict composition (the proven `vAnd = min` algebra ships as
  a library, including empty-fold = INDETERMINATE), a declared taint-sources
  axis for the cut rules, independent adversarial review, executable runtime
  authority, the offline signing ceremony and the final production-release
  ruling.
- Unchanged posture: `.gate` production signing stays REFUSED via
  `FUNGI-GATELANG-002` until the RD-0234c/`FUNGI-PRIVACY-002` backstop lands;
  a structurally perfect circuit authorizes nothing.

### Demand-admitted native provider packs deferred - 2026-08-04

Canonical architecture:
[`architecture/demand-admitted-native-provider-packs-2026-08-04.md`](architecture/demand-admitted-native-provider-packs-2026-08-04.md).
Research and adoption adjudication: `RD-0695` in the Knowledge Base. The
independent SLIDE repository owns the matching AOT/provider/VOK integration
document.

- [ ] Keep the language's stable types, contracts, effect rules and provider
  ABI in the small core, while moving optional implementations into flat
  demand-admitted native providers. Candidate packs include algebra,
  scientific maths, arbitrary precision, data mining, quantum simulation,
  calendar, time-zone and locale operations. Keep capability packs separate
  from target/platform packs such as ARM64 Linux and exact Raspberry Pi model
  profiles; neither grants device effects.
- [ ] Keep every source package as one top-level
  `packages-ts/galerina-[category]-[name]` peer. Source presence is not
  installation. After canonical GIR first detects a requirement, offer an
  interactive local-only choice: install for this build, automatically install
  that exact identity/version/digest for this project, or refuse by default.
- [ ] Make non-interactive/CI builds refuse unless exact checked-in project
  policy permits the local provider. Never prompt in CI, fetch automatically
  from the network, or let a broad `--yes` approve unknown packages.
- [ ] Derive provider requirements from fully parsed and type-checked canonical
  GIR, never from a raw syntax/token trigger. An installed pack makes an exact
  provider available; it does not select, load or authorize it.
- [ ] Add explicit CLI installation profiles such as
  `galerina pack install galerina-pack-algebra` and
  `galerina pack install galerina-pack-quantum-simulation`. Pack manifests
  must expand to exact top-level peers under `packages-ts`; nested
  dependency trees, ambient lookup and install scripts remain refused.
- [ ] Make the production route AOT-only: resolve, verify and directly link
  selected providers during build, installation, update or admitted boot
  preparation before emitting the final `.slide` application object. Do not
  add request-time download, first-call discovery, production JIT or an
  unrestricted dynamic loader.
- [ ] Bind every selected provider's identity, version, content digest,
  semantic profile, target/hardware profile and conversion/rounding policy into
  the `.slide` build and terminal receipt. A missing provider or unsupported
  target must refuse without a lower-precision or generic fallback.
- [ ] Prefer fixed standard types (`Float32`, `Float64`, `Float128`) plus one
  bounded arbitrary-precision family such as `BigFloat<Bits>` instead of
  multiplying one-off primitive types. Specify overflow, underflow, NaN,
  subnormal, rounding, endianness and deterministic-maths behaviour before
  admitting a numeric provider.
- [ ] Split deterministic date/calendar arithmetic from effectful clock access.
  `Clock.now()` requires an admitted `time.read` capability; time-zone and
  locale data are exact versioned providers whose dataset digests enter
  reproducibility and audit receipts.
- [ ] Benchmark monolithic, demand-selected AOT and first-use loading research
  candidates for binary size, verification/admission time, startup, resident
  memory, instruction-cache behaviour, first-call latency and steady-state
  throughput. Adopt only the AOT route unless measured evidence justifies a
  narrower exception without weakening zero-trust admission.

**Status:** architecture direction approved but deliberately deferred. No
current Galerina or SLIDE capability, performance result or production
authority may be inferred from this TODO.

### Legacy runtime duplication reconciled - 2026-08-04

- [x] Retired the stale undifferentiated future-work label
  `DSS.wasm supervisor (#102–106)`. The former production sidecar is not
  restored wholesale; each component is reused or adapted where it satisfies
  SLIDE/VOK contracts, and only incompatible parts are rebuilt.
- [x] Preserved completed work as completed: the DSS `.fungi` decision core,
  10/10 deterministic build evidence, 386-point Stage-A differential/laws and
  the flat development-only Wasmtime oracle remain reusable evidence.
- [x] Made a binding fragment-level call for every remaining retirement gate:
  `KEEP`, `ADAPT`, `ORACLE`, `REDO` or `RETIRE-AFTER-PARITY`. See
  [`reports/slide-vok-reuse-inventory-2026-08-04.md`](reports/slide-vok-reuse-inventory-2026-08-04.md).
- [ ] Apply that inventory dependency-first: complete detached GIR, widen the
  existing SLIDE profiles, generalise VOK/final-object verification, extend
  the existing packager/loader/receipt chain, then switch packages one proven
  file at a time. Do not delete current TypeScript/Wasm/npm paths early.
- [x] Reassigned only the genuinely open requirements—target-neutral
  containment, typed trap classification, admission, memory and host
  boundaries—to the existing Independent SLIDE/VOK and release gates.
- [x] Renamed the ambiguous self-hosting remainder to the **SLIDE bootstrap
  fixpoint**. Seven-stage specification authority is already complete; the
  distinct open work is executable source-to-SLIDE self-compilation and an
  exact fixpoint, not another stage-flip/Wasm programme.
- [x] Added a component-health self-test that refuses resurrection of the
  retired production label and requires the shipped evidence row to remain.
  Full reasoning and the `#102–#106` disposition are in
  `docs/reports/roadmap-legacy-runtime-reconciliation-2026-08-04.md`.
- [ ] Keep the explicitly named T-007 single-cycle capability placeholder
  non-authorizing. Close that requirement only through measured SLIDE/VOK
  execution evidence; do not implement it under the retired DSS host.

### Old-style subway roadmap regenerated - 2026-08-04

- [x] Recovered the original dev-tool chain:
  `component-health.mjs --audit-html` supplies the three-section evidence
  audit and `gen-roadmap.mjs --write` renders the SVG, provenance and
  marker-owned documentation blocks.
- [x] Reconciled the hand-maintained source records with the current ledgers:
  98/98 component families, 8,956 tests, 1,456 contracts across 534 `.fungi`,
  713/713 independent SLIDE checks and 23 named tracking workstreams.
- [x] Added source-driven SLIDE and package-retirement rows. The retirement row
  now reads the generated ledger rather than copying its 497 TypeScript, 111
  unexecuted-Fungi, 38 host-bridge, 95 `node_modules` and one nested-identity
  counts by hand.
- [x] Preserved the evidence distinction: only live or countable-ladder values
  render as measured; the remaining readiness percentages stay visibly
  asserted rather than being promoted by regeneration.
- [ ] Replace the remaining asserted readiness values only when each has a
  mechanically checkable rung ladder. Do not infer or hand-improve a number.

### SLIDE bounded wide control-flow successor green - 2026-08-04

- SLIDE commit `6cc3cbb` admits the real ten-block checked-Fungi `dispatch`
  graph through one append-only exact 9..16-block registry. The same source now
  crosses canonical GIR, source-free `.slide`, independent re-admission,
  eight K3 VOK gates, flat package publication and typed Safe Value receipt
  verification.
- Narrow graphs remain on their narrower registry and block 17 refuses. No
  loop, effect, mutation, callback, memory, host-call or fallback authority was
  added.
- Focused evidence is 77/77; complete SLIDE is 713/713 across 73 suites with
  Node 1 -> 1. Contract integrity passes at 66 files and 213,218 bytes,
  security closure is `+1` with evidence K3 `0`, and benchmark/tool identity
  checks verify.
- This closes the bounded successor only. General executable bodies,
  production authority, package conversion and terminal retirement remain
  open and receive no completion credit.

### Current `.ts -> .fungi -> .slide` gate count - refreshed 2026-08-08

- Quarantine translation drafts may be written now. Promotion of the first
  trustworthy production replacement has seven ordered gates: complete GIR
  coverage, independent SLIDE execution, VOK/final-object validation,
  production bundle/loader/runner authority, authenticated execution and host
  receipts, signed flat-root dependency authority, then per-file parity,
  ledger/consumer switch and deletion.
- Full retirement remains eleven top-level work packages. The controlling
  audit correctly refuses with 519 tracked package TypeScript paths (504 in
  `src`), 111 unexecuted `.fungi`, 44 unowned host boundaries, 95
  package-local `node_modules` trees and one nested package identity.
- The current detailed source is
  `docs/reports/full-fungi-to-slide-retirement-blockers-2026-08-02.md`.
- Round 9 handback 0053 is retained as quarantined, non-authorizing analysis;
  no external worker is active. It classified 38/120 rows. One row is an
  executed-parity candidate, two are superseded by existing Fungi, one has no runtime
  behaviour, 30 are language-blocked, one is host-ABI-blocked and three
  require dedicated security handling. These are analysis outcomes, not
  production conversion credit. Any useful row must be revalidated against
  the current Galerina and SLIDE heads before adoption; there is no active
  external row queue.
- [ ] Close the Round 9 row-035/038 report-redaction trace before production
  conversion: `allowSecretValuesInReports` is false and the fail-closed
  redactor exists, but the reports package does not call it directly. Trace
  every producer to the report sinks, prove upstream redaction or add one
  canonical typed boundary, then add secret/PII mutation tests. This is an
  unestablished wiring guarantee, not evidence of a current data leak.

### RD-0693 canonical record authority and finite parser ceiling - 2026-08-04

- Owner approval makes RD-0693's canonical declaration, exact construction and
  declared-call rules binding. Live-history review confirms those rules and the
  bounded one-to-eight-field SLIDE record ABI were already implemented; this
  chapter does not claim general record transport or package-conversion credit.
- Galerina now has a dedicated `F_max = 64` for each record declaration and
  literal. A fresh AST inventory measured 291 declarations and 988 literals
  across 534 tracked `.fungi` files, with 32 fields as both maxima. The ceiling
  therefore preserves 2x measured headroom without widening SLIDE's narrower
  independently admitted ABI.
- Field 65 emits `FUNGI-PARSE-008` exactly once. Surplus fields are parsed only
  for recovery and never enter the authorizing AST. The self-hosted parser
  independently re-derives declaration and literal breaches from bounded token
  shapes; its flipped WAT path uses no recursive host stack or growing AST
  worklist.
- Focused parser/self-hosted/WAT evidence is **130/130**, including the
  non-vacuous 64-admit/65-refuse check on both interpreter and real WAT. The
  complete compiler suite is **5,866/5,866** across 1,231 suites. Generated authority is refreshed
  at code index/registry **782**, graph **5/5** and contract registry **1,456**
  contracts across 534 sources. The count-owning package aggregate passes
  **98/98** with **8,956** tests and zero failures in 352.2 seconds.
- The first exhaustive run correctly refused stale Golden Pack and flat-package
  root authorities. Their owning tools regenerated the reviewed runtime-closure
  and exact 98-peer package lock; focused root-lock evidence is 7/7 and tooling
  is 358 pass, 0 fail, 2 intentional skips. The uninterrupted rerun then passed
  all **87/87** blocking gates in 895.6 seconds. Node returned from each run to
  the single pre-existing MCP process; no worker was left behind.

### Galerina String ordering and generated-authority closure green - 2026-08-04

- Round 9 row 010 exposed a checker/runtime differential: the checker admitted
  ordered `String` comparisons, but governed interpretation treated the missing
  dispatch as false and the WAT path compared opaque handles rather than String
  values. The correction defines one deterministic UTF-16 code-unit order for