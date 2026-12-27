# Changelog

All notable changes to Galerina are documented here (format: [Keep a Changelog](https://keepachangelog.com)).

## [Unreleased]

### Security
- **Added Slice 98 `--worker-internal` bypass closure and zero-`FUNGI-EXIT-CHAIN` strict governance (`@galerina/native-aot-backend-fungi`).**
  Hardened `packages/fungi/core/native-aot-backend/native/src/main.rs` (`#![forbid(unsafe_code)]`) so no
  execution path can skip runtime thermal supervision: bare `--worker-internal` without `--stop-signal-file`
  is refused (`-1 DENY`), and `--worker-internal` runs its own live background thermal monitor thread
  (`Arc<AtomicI32>` polling `--thermal-feed-file`, live wall-clock signed freshness, and `--stop-signal-file`)
  checked before and after every vector while never spoofing `rust_self_supervised`. Refactored all 9
  pre-existing Slice 89–90 flows in `packages/fungi/core/native-aot-backend/src/native_aot_backend.fungi` to
  flat `match`/helper K3 form, eliminating all 47 `FUNGI-EXIT-CHAIN` diagnostics (`galerina.mjs check ...
  --strict-types --strict-governance` now exits `0` with `0` errors and `0` warnings across 42 flows;
  `native_aot_backend.wasm` 2,674 B, 0 imports, SHA-256
  `afea8508f1fcafcc57a45dca744c0a3986af50d60ec166bcf08d320d441f5d3b`, byte-identical x2).
- **Added Slice 97 mandatory default runtime thermal supervision, direct Rust self-supervision, and cooperative-stop vs forced-kill erasure honesty (`@galerina/native-aot-backend-fungi`).**
  Extended `packages/fungi/core/native-aot-backend/src/native_aot_backend.fungi` to 31 pure K3 flows
  (`native_aot_backend.wasm` 2,348 B, 0 imports, SHA-256
  `070c1320751ab89931e711f29ab716666cf9fd631c9504191ba9a4b405252c7d`, byte-identical x2; 0 strict diagnostics
  on Slice 94–97 flows), adding `nabForcedKillNoAllowK3` and `nabSlice97SupervisionGateK3`. Upgraded
  `galerina-native-aot.exe` (`native/src/main.rs`, `#![forbid(unsafe_code)]`) so direct `compile_and_run`
  invocations automatically self-supervise an isolated W^X worker child (`--worker-internal`), actively polling
  `--thermal-feed-file` and/or live wall-clock signed freshness during and after execution. Wired
  `verifyThreeWayNativeParity` through `executeSupervisedNativeFlow` by default and required mandatory
  self-supervision and verified erasure in `executeVerifiedNativeFlow`. Implemented cooperative stop first
  (`--stop-signal-file`) with explicit buffer zeroing and verified all-exit `gir.scrub` receipt, falling back
  to bounded forced kill (`child.kill()`) with honest `secret_erasure_verified: false`
  (`"forced_kill_os_reclaim_unverified"`) and zero result release on any stopped run.
- **Added Slice 96 during-execution passive thermal supervision for isolated native AOT execution (`@galerina/native-aot-backend-fungi`).**
  Extended `packages/fungi/core/native-aot-backend/src/native_aot_backend.fungi` to 29 pure K3 flows
  (`native_aot_backend.wasm` 2,227 B, 0 imports, SHA-256
  `b4bd28484c1b467a5f913b09d6fabb88fd289791cd2999e3317213336a995192`, byte-identical x2; 0 strict diagnostics
  on Slice 94–96 flows), adding `nabRuntimeThermalPollGateK3` and `nabSlice96AdmissionK3`. Added
  `executeSupervisedNativeFlow` in `host/index.mjs` to supervise the isolated W^X `galerina-native-aot.exe`
  child process with continuous passive signed thermal polling (pre-, mid-, and post-execution) while preserving
  all Slice 95 Ed25519 signature, safety-ceiling, and wall-clock replay checks, and upgraded Rust `compile_and_run`
  in `native/src/main.rs` to independently re-verify signed thermal readings before every vector and after
  completion. Stops/withholds at `>= 75.0 C`, stale, or unavailable (`0 UNKNOWN`); hard-stops at `>= 90.0 C`,
  forged signature, or loosened ceiling (`-1 DENY`); preserves verified all-exit secret erasure and guarantees
  zero result release from any stopped run.
- **Added Slice 95 zero-trust hardening for SLIDE/VOK program-bound handoff and authenticated native thermal gating (`@galerina/post-opt-gir-validator-fungi`, `@galerina/native-aot-backend-fungi`).**
  Tightened `evaluateSlideVokGirV2Admission` (`FUNGI-OPT-008`) to require a fresh, canonically recomputed
  `galerina.tri-pipe.slide-admission-request.v1` bound to the exact verified GIR v2 digest; standalone
  `vokFreshness` without a bound `slideRequest` is refused (`-1 DENY`), missing/stale requests withhold
  (`0 UNKNOWN`), and SLIDE remains strictly read-only with zero runtime authority.
  Extended `packages/fungi/core/native-aot-backend/src/native_aot_backend.fungi` to 27 pure K3 flows
  (`native_aot_backend.wasm` 2,113 B, 0 imports, SHA-256
  `d866f4b4fdb9c7d1c697711e8f3b8f3c801ac6838e6818c04477f1f900aa96d1`, byte-identical x2) adding `nabAtMostK3`
  and `nabAuthenticatedThermalGateK3`, locking thermal safety ceilings across `.fungi`, JS, and Rust
  (`<= 5000 ms`, `<= 75.0 C` pause, `<= 90.0 C` hard stop; only stricter limits allowed). Upgraded
  `galerina-native-aot.exe` (`ed25519-dalek v2.2.0` `verify_strict`, `#![forbid(unsafe_code)]`, offline build)
  and `host/index.mjs` to require Ed25519-authenticated thermal readings by default against an out-of-band
  trusted public key (refusing self-supplied keys in `thermal_reading`, withholding when key/signature is
  missing), and bound `sampled_at_ms` wall-clock freshness + optional challenge nonce so signed readings cannot
  be replayed indefinitely. Documented honestly that thermal guards are enforced statically in `gir_cfg_blocks`
  and dynamically before (not mid-) W^X guest execution.
- **Added Slice 94 independent Rust block-level GIR v2 CFG guard enforcement and hardware-agnostic passive thermal gate (`@galerina/native-aot-backend-fungi`).**
  Extended `packages/fungi/core/native-aot-backend/src/native_aot_backend.fungi` to 25 pure K3 flows
  (`native_aot_backend.wasm` 1,989 B, 0 imports, SHA-256
  `d17c5e800435f4fcbbe02ceef9140e76dc6422b3080d17d6570c014fb03841c7`, byte-identical across 2 builds; 0 strict
  diagnostics on all Slice 94 flows), adding `nabCfgGuardEnforcementGateK3`, `nabPassiveThermalGateK3`, and
  `nabSlice94AdmissionK3`. Upgraded `galerina-native-aot.exe` (`native/src/ir.rs`, `native/src/thermal.rs`,
  `native/src/main.rs`, `#![forbid(unsafe_code)]`) and `host/index.mjs` so every native module carries and
  cryptographically hashes Slice 92's `gir_cfg_blocks`, and Rust independently enforces entry-block and
  loop-cycle `gir.fuel_check` and `gir.thermal_check`, all-exit `gir.scrub` secret erasure, and constant-time
  CFG branch checks (missing `gir_cfg_blocks` => K3 `0 UNKNOWN`; missing/weakened guards => K3 `-1 DENY`).
  Added hardware-agnostic passive thermal monitoring (`galerina.passive-thermal-reading.v1`, supporting `cpu`,
  `arm`, `gpu`, `soc`, `multi`; no HWiNFO dependency; Linux/ARM sysfs passive probe in `readPassiveThermalReading`)
  that fails closed on missing, stale, warm/pause (`>= 75.0 C` => K3 `0 UNKNOWN`), or unsafe hard-stop
  (`>= 90.0 C` => K3 `-1 DENY`) readings before any native machine code executes. Kept WASM + SLIDE/VOK hybrid
  and eventual WASM replacement intact.
- **Added Slice 93 strict `FUNGI-EXIT-CHAIN` closure and WASM-independent SLIDE/VOK GIR v2 guard-verified admission gate (`@galerina/post-opt-gir-validator`, `@galerina/core-compiler`).**
  Refactored `pogvAndK3`, `pogvWitnessSoundnessK3`, and `pogvIntervalCertBindingK3` in
  `packages/fungi/core/post-opt-gir-validator/src/post_opt_gir_validator.fungi` to eliminate all 12 pre-existing
  `FUNGI-EXIT-CHAIN` diagnostics without weakening the checker or altering K3 semantics (`galerina.mjs check
  --strict-types --strict-governance` now exits `0` with `0` errors and `0` governance warnings across 20 flows),
  and added `pogvSlideVokAdmissionGateK3` (`post_opt_gir_validator.wasm` 1,562 B, 0 imports, SHA-256
  `285537beff8f4b04036b21188f3479d7b322b58cc8ba85a6728eadfa9ab47552`, byte-identical across 2 builds). Added
  `evaluateSlideVokGirV2Admission` (`FUNGI-OPT-008`, `galerina.slide-vok.gir-v2-handoff.v1`, re-exported from
  `core-compiler/host`) connecting mandatory bound `"slide"` `VerifiedUnit` verification, full block-level CFG
  lowering, all-exit secret scrub and entry/loop fuel & thermal dominance checks, and fresh `@galerina/tri-pipe`
  SLIDE/VOK admission request binding while strictly refusing cached authorization, `requireVerifiedUnit: false`,
  wrong-backend units, mismatched `artifactDigest`, and forbidden authority fields (`authorityReleased: false`,
  `admissionAuthority: false`; read-only with respect to SLIDE).
- **Added Slice 92 full block-level CFG lowering in GIR v2 and fail-closed refusal of legacy summary-only programs (`@galerina/core-compiler`, `@galerina/post-opt-gir-validator`, `@galerina/native-aot-backend-fungi`).**
  Extended `packages/fungi/core/post-opt-gir-validator/src/post_opt_gir_validator.fungi` to 14 pure K3 flows
  (`post_opt_gir_validator.wasm` 1,333 B, 0 imports, SHA-256
  `97bdfac63d58c806f014bb2fea8d789e690e2bfb561c8556a1397e1527bad866`, byte-identical across 2 builds), adding
  `pogvFullBlockLoweringGateK3`. Added `packages/fungi/core/core-compiler/host/gir-cfg-lowering.mjs` and wired
  `emitGIR` / `upgradeGirV1ToV2` so every compiled `.fungi` flow emits full block-level CFGs containing
  `gir.fuel_check`, `gir.thermal_check`, named secret loads/allocs/copies (including fixed-point loop-carried taint
  and postfix secret types), taint-tracked branch and conditional-trap terminators, and all-exit `gir.scrub`.
  Updated `post-opt-gir-validator/host/index.mjs` to refuse legacy summary-only flows without blocks, incomplete
  lowering, unmaterialized or over-claimed `securityGuards` counts (`FUNGI-OPT-007`), and unguarded entry blocks
  while enforcing all-exit secret erasure (including `return`, `withhold`, `deny`, `trap`, `budget_stop`,
  `thermal_stop`) and loop-cycle fuel/thermal dominance (`FUNGI-OPT-005`). Kept GIR v2 lowering and validation
  independent of WASM for the WASM + SLIDE/VOK hybrid and eventual full WASM replacement.
- **Added Slice 91 CFG-placement security guard & all-exit secret scrub verifier plus program/operation-bound Interval Certificates v2 (`@galerina/post-opt-gir-validator`, `@galerina/core-compiler`).**
  Extended `packages/fungi/core/post-opt-gir-validator/src/post_opt_gir_validator.fungi` to 13 pure K3 flows
  (`post_opt_gir_validator.wasm` 1,276 B, 0 imports, SHA-256
  `c8d974a557faba940ac6e7231750c795b973ed8655a01b744e8b47e996bf1a8c`, byte-identical across 2 builds,
  `--strict-types --strict-governance` 0 errors / 0 warnings), adding `pogvCfgGuardPlacementK3`,
  `pogvIntervalCertBindingK3`, and `pogvSecurityInvariantV2K3`. Upgraded `post-opt-gir-validator/host/index.mjs`
  from aggregate guard counts to per-flow and CFG-level placement verification (`FUNGI-OPT-005`): all-exit secret
  scrub post-dominance (including `+1` return, `0` withhold, `-1` deny, and `budget_stop`/`thermal_stop` exits
  with named secret-slot liveness), fuel and thermal guard dominance across reachable exits and loop cycles,
  constant-time refusal of secret-dependent branches (`-1`) and unknown branch taint (`0`), and refusal of
  dead-block relocation or cross-flow guard smuggling. Added domain-separated length-framed SHA-256 bound interval
  certificates (`galerina.k3.interval-certificate.v2.bound`, `FUNGI-OPT-006`) bound to `programDigest`, `flowName`,
  `opId`, `bitWidth` (32/64), and signedness with local BigInt bounds re-check (re-exported from `core-compiler/host`),
  keeping GIR v2 verification backend-agnostic and independent of WASM so WASM can later be replaced by SLIDE/VOK.
- **Added Slice 90 native executable independent self-verification and secret-bearing constant-time native AOT flows with all-exit erasure (`@galerina/native-aot-backend-fungi`).**
  Extended `packages/fungi/core/native-aot-backend/src/native_aot_backend.fungi` to 14 pure K3 flows
  (`native_aot_backend.wasm` 1,424 B, 0 imports, SHA-256
  `f3afd505b0befa79eefcc0bbce4e1c049d6d51aa5f5dea0676463b6a7c30b7b7`, byte-identical across 2 builds,
  `--strict-types --strict-governance` 0 errors / 0 warnings), adding `nabNativeSelfVerifyGateK3`,
  `nabSecretTaintGateK3`, `nabSecretScrubGateK3`, `nabSlice90AdmissionK3`, and subset opcode `11 = ct_select`.
  Hardened `galerina-native-aot.exe` (`native/src/main.rs`, `ir.rs`, `codegen.rs`, `trampoline.rs`) to
  independently verify canonical length-framed `module_sha256` and `galerina.native-verified-unit-attestation.v1`
  binding (without environment-variable secrets), enforce `2 MiB` stdin and `256` vector caps, require
  explicit `secret_params` taint declarations (missing => K3 `0 UNKNOWN`), run independent compiler-derived
  secret taint analysis refusing secret-dependent `if`/`match` branches and raw secret return leaks (K3 `-1 DENY`),
  lower `ct_select` to branchless Cranelift `select` (x86-64 `cmov`), allocate dedicated `StackSlot`s for every
  secret parameter/local, scrub + `fence` + read-back verify zero residue on every exit (`+1` ALLOW, `0` UNKNOWN
  fuel exhaustion, `-1` DENY overflow/refusal) with a post-lowering CLIF IR verifier before emitting machine code,
  and volatile-zeroize Unix `mprotect(RX)` error paths before `munmap`. Honestly documents that without an
  out-of-caller-domain verification key, direct-invocation enforcement comes from Rust's independent self-verification
  rather than the JSON attestation envelope alone; Verus verification remains unrun (`verusVerified: false`).
- **Added Slice 89 Cranelift native AOT backend, minimal W^X Rust trampoline, and 3-way differential parity (`@galerina/native-aot-backend-fungi`).**
  Added zero-import `.fungi` K3 policy `packages/fungi/core/native-aot-backend/src/native_aot_backend.fungi`
  (10 pure K3 flows, `native_aot_backend.wasm` 1,030 B, 0 imports, SHA-256
  `5055cb6802b4658b1b8f6eaf5dad25d17d3e5505833a7668aaa532b1c5ffcd17`, byte-identical across 2 builds,
  `--strict-types --strict-governance` 0 errors / 0 warnings). Added minimal offline Rust Cranelift
  0.134.4 AOT compiler and process-isolated OS W^X trampoline (`packages/fungi/core/native-aot-backend/native/`)
  lowering verified closed-subset pure scalar `fungi.gir.v2` flows to deterministic byte-identical
  x86-64 machine code and COFF/ELF `.obj` files with pure scalar register ABI (zero writable raw
  pointers exposed to guest code), exact pre-operation fuel metering (allowing exact consumption to
  0 and clean K3 `0` withhold on exhaustion), and Cranelift hardware-checked `i32` overflow refusal
  (K3 `-1` DENY). Enforces mandatory Slice 87 program-bound `VerifiedUnit` (`cranelift-aot`) at
  every native entry point, verifies 3-way differential parity across Interpreter, Zero-Import WASM,
  and Cranelift Native x86-64 (including production `post_opt_gir_validator.fungi`), and wires real
  native `.obj` SHA-256 into `v2-aot-contract.mjs` while honestly keeping Verus trampoline admission
  withheld until Verus proves `trampoline.rs`.
- **Added Slice 88 zero-trust incremental compilation cache hardening (`@galerina/incremental-compile`).**
  Added `incOutputBindingK3` to `packages/fungi/core/incremental-compile/src/incremental_compile.fungi`
  (11 pure K3 flows, `incremental_compile.wasm` 887 B, 0 imports, SHA-256
  `32ac62846852452d6a9f79b7214c3f805a37c4a4079bcb1342ef4afebfb10f4c`, byte-identical across builds).
  Binds `options.wasmBytes` into the cache key (failing closed on invalid input), binds cached GIR and
  WASM reuse to the current compilation's freshly derived expected digests to defeat valid-program and
  valid-WASM substitution even with recomputed hashes, enforces a closed top-level cache entry schema
  with atomic disk writes, defaults missing `cleanParityK3` in `planSelectiveTestRerun` to `0`
  (`UNKNOWN`) and integrates selective test planning into `runCompilerPipeline`, computes a full
  compiler module-graph digest (`computeCurrentCompilerDigest`) while refusing caller overrides, records
  actual dependency reads in `verified-import-resolution` and `plugin-capability-grants` while
  blocking prefix spoofing, and preserves mandatory Slice 87 program-bound `VerifiedUnit` minting on
  every cache hit.
- **Added Slice 87 mandatory program-bound `VerifiedUnit` at compiler pipeline, direct emission and native backend entry points.**
  Added `pogvBoundBackendGateK3` to `packages/fungi/core/post-opt-gir-validator/src/post_opt_gir_validator.fungi`
  (10 pure K3 flows, `post_opt_gir_validator.wasm` 1,028 B, 0 imports, SHA-256
  `ecec0b09187d09ea5d5d53c6848a527a34d3fb2e54c946b03f7f2b6a02de796e`).
  Direct emission and native compilation withhold output unless a fresh verification binds the
  `VerifiedUnit` to the actual program and backend target; the pipeline binds rewrites to its canonical
  GIR and emits the verified rewritten program. Added `emitVerifiedUnoptimizedGIR` for legitimate
  unoptimized programs through fresh identity verification, and shared GIR v1 helpers in
  `post-opt-gir-validator/host/gir-v1-base.mjs`.
- **Added Slice 86 zero-trust content-addressed incremental compilation and selective test rerun gate (`@galerina/incremental-compile`, Blood #4).**
  Added zero-import `.fungi` K3 policy `packages/fungi/core/incremental-compile/src/incremental_compile.fungi`
  (10 pure K3 flows, `incremental_compile.wasm` 838 B, 0 imports, SHA-256
  `10bc00b1eef0899f8f9106702e6e014daa7acd8392f598bc4f953c68b00b73aa`, byte-identical across builds)
  and pinned host verifier `packages/fungi/core/incremental-compile/host/index.mjs`, wired into
  `core-compiler/host/pipeline.mjs` (`runCompilerPipeline`), `core-compiler/host/index.mjs`, and
  `direct-gir-provenance/host/index.mjs`. Binds artifact reuse to length-framed, variant-tagged
  256-bit SHA-256 keys over source, canonical tracked dependency reads (including negative/absent
  reads, `FUNGI-INC-001`), pinned compiler digest, current security policy digest, and allowlisted
  target (file timestamps are never authoritative); denies any entry storing cached authorization,
  `VerifiedUnit`, or capability grants (`FUNGI-INC-002`); verifies constant-time key and recomputed
  GIR/WASM/envelope digests (`FUNGI-INC-003`); mandates current security checks, GIR/GIR v2
  invariants, fresh post-opt validation, and fresh `VerifiedUnit` minting on every hit
  (`FUNGI-INC-004`); enforces bounded outside-checkout cache storage (`FUNGI-INC-005`); and adds
  selective test rerun planning with warm-vs-clean parity.
- **Added Slice 85 always-on post-optimization GIR v2 rewrite validator and unforgeable `VerifiedUnit` backend admission gate (`@galerina/post-opt-gir-validator`, Blood #3).**
  Added zero-import `.fungi` K3 policy `packages/fungi/core/post-opt-gir-validator/src/post_opt_gir_validator.fungi`
  (9 flows, `post_opt_gir_validator.wasm` 937 B, 0 imports, SHA-256
  `e996a6645171bee0bfca24947d5e91bb93ef60be7c53bf3758c72da9b6231610`, byte-identical across builds)
  and pinned host verifier `packages/fungi/core/post-opt-gir-validator/host/index.mjs`, wired into
  `core-compiler/host/gir-v2.mjs`, `core-compiler/host/pipeline.mjs` (`runCompilerPipeline`),
  `core-compiler/host/v2-aot-contract.mjs` (`buildClifLoweringPlan`, `buildVerifiedClifLoweringPlan`,
  `evaluateNativeAotAdmission`, `evaluateVerifiedNativeAotAdmission`), `core-compiler/host/index.mjs`,
  and `direct-gir-provenance/host/index.mjs`. Validates `(before, after)` GIR v2 pairs against
  closed-set single-pass witnesses (`sroa`, `jump_to_match`, `byte_load_merge`, `inline`,
  `branch_narrowing`, `identity`), refuses any optimization that alters signatures/contracts/effects
  (`FUNGI-OPT-001`), removes or weakens `scrub`/`fuel`/`thermal`/`ct_pq` guards or loosens
  `budgetEnvelope` (`FUNGI-OPT-002`), mutates IR without a disjoint homogeneous witness or violates
  monotonic ownership narrowing (`FUNGI-OPT-003`), or attempts backend emission without an authentic
  process-HMAC-bound `VerifiedUnit` (`FUNGI-OPT-004`).
- **Added Slice 83 root-controlled plugin import resolution and exact dependency-chain capability grants (`@galerina/plugin-capability-grants`).**
  Added zero-import `.fungi` K3 policy `packages/fungi/core/plugin-capability-grants/src/plugin_capability_grants.fungi`
  (10 flows, `plugin_capability_grants.wasm` 1,051 B, 0 imports, SHA-256
  `6d2a30b5ee447c7f2addd69840381c83c45bca6d9faaccd4ff36113aa0ee05b3`, byte-identical across builds)
  and host verifier `packages/fungi/core/plugin-capability-grants/host/index.mjs`, wired into both
  `packages/fungi/core/core-compiler/host/pipeline.mjs` (`runCompilerPipeline`) and
  `packages/fungi/core/direct-gir-provenance/host/index.mjs` (`emitGIR`). Enforces zero-trust
  default-deny for all plugins including local plugins, exact dependency-chain root grants
  (e.g. `Http->Tls`) with monotonic attenuation and explicit-deny precedence, fresh-read SHA-256
  content-digest pinning, exact-name callback allowlists (refusing wildcards), cycle/path-escape
  refusal, and per-use K3 re-verification (`verifyPluginCapabilityUseK3`).
- **Closed nested-flow invariant fail-open propagation gaps and added zero-import `.fungi` K3 gates.**
  Added `nestedFlowFailurePropagationK3` and `flowGovernedPathRequiredK3` to
  `packages/fungi/core/core-compiler/src/compiler_interpreter_ops.fungi` (compiled to
  byte-identical zero-import WASM and wired in `host/interpreter-ops.mjs`). Fixed
  `packages-ts/galerina-core-compiler/src/interpreter.ts` so nested pre-condition
  (`FUNGI-INV-001`), post-condition (`FUNGI-INV-002`), body-local invariant
  (`FUNGI-INV-005/006`), K3 parameter admission (`FUNGI-ADMIT-001/002`), and audited
  `fault` (`FUNGI-FAULT-001`) failures propagate fail-closed through bindings, statements,
  call arguments, `match`, `while`, `forEach`, and record literals/updates, and made
  `flowRequiresGovernedPath` walk transitively called flows so `SyncInterpreter` and
  `pureFastPath` cannot bypass nested invariants. Added end-to-end interpreter and compiled
  WASM regression tests in `packages/fungi/core/core-compiler/tests/nested-invariant-propagation.test.mjs`.
- **Ported zero-trust `aiProviders` and `NetworkPolicy` upgrade K3 gates into `packages/fungi/core/core-network`.**
  `validateNetworkPolicy` now enforces zero-import WASM K3 gates for optional `default`,
  `allowPlainHttp`, `aiProviders`, and `requireRateLimits` fields, refusing `allowPii: true`,
  `requireRedaction: false`, missing audit/capability/no-secrets flags, invalid or undeclared
  AI provider endpoints, and `allowPlainHttp: true` while keeping `productionNetworkPolicy`
  frozen and unchanged.
- **Ported typed response contract and `nosniff`/`no-store` K3 gates into `framework-app-kernel` and `framework-api-server`.**
  Handler responses are admitted through zero-import WASM K3 status (200–599) and header gates
  (blocking invalid names, case-duplicates, CR/LF/NUL values, kernel-owned framing/security
  headers, JSON `content-type` overrides, and active media types on raw bytes). Every kernel
  and API-server response carries `x-content-type-options: nosniff` and default
  `cache-control: no-store`, and `writeResponse` rejects invalid wire statuses fail-closed.
- **Updated `docs/architecture/fungi-v2-gir-v2-joint-spec.md` to match `main` and cross-repo GIR v2 schemas.**
  Recorded the implemented Slices V2-1 through V2-4 `core-compiler` modules (27 zero-import WASM
  modules, 1,172 flows) and documented the non-breaking schema boundary between Galerina
  (`fungi.gir.v2`), SLIDE (`slide.*` executable GIR profiles), and `lyth-weaver`.
- **Hardened the self-hosted GIR boundary used by the SLIDE R1 prerequisite.**
  Missing nested flows can no longer execute an empty sentinel and return
  `Int(0)`; missing or surplus call arguments now terminate. Self-hosted
  arithmetic is checked as Int32 with terminal range, overflow, and
  division-by-zero traps, including guard shapes that remain safe under eager
  Wasm Boolean evaluation.
- **Closed malformed-K3 and checked-trap wrapping gaps found by the SLIDE G1
  vertical-slice probe.** Every declared Verdict input is now checked at the
  tree-walker and Wasm ABI boundary, with exact `check`/`prefilter` validation
  retained as defense in depth; forged fourth trits trap instead of inheriting
  an ALLOW/defer branch. Hard checked arithmetic and liveness traps also
  propagate through `Ok`/`Err`/`Some` instead of becoming apparent application
  success or handleable data.
- **Made named source traps executable and auditable in the tree-walker.**
  `trap CONDITION : ERROR_CODE` had been parsed, governed, and lowered to WAT
  but silently discarded by the reference runtime. It now terminates with
  `FUNGI-INV-000`, records `trapKind`, propagates through nested flows, and
  excludes flows from fast tiers lacking equivalent enforcement. Canonical
  admission and rejection service regressions are aligned with the exact
  allow-lists. Full compiler suite: 5,205/5,205.
- **Signing-key trust-root rotation (RD-0368).** The registry-signing trust root was rotated from the
  interim `ab46f4c7e2797b9b` — whose private half was **lost** (it did not survive a workstation rebuild),
  freezing the revocation registry — to the hybrid Ed25519 + ML-DSA-65 key `21415420b447e219`.
  `governance/revocations.json` was re-signed under the new root and `governance/trust-anchor.json`
  re-pinned (with `rotatedFrom`/`rotatedAt`/`rotationRef`); the `8eecf4187ebc9341` revocation is preserved
  (append-only). Verified: `assertRegistryTrustworthy` valid + pinned; full suite 92/92 · 7,104. Added
  `governance/key-inventory.mjs` (fail-closed signing-key retire/archive audit).

### Changed
- **Source-file rename `.spore` → `.fungi` and diagnostic codes `SPORE-` → `FUNGI-` completed and
  verified.** The extension/code sweep was finished and audited end-to-end (full suite 60/60 · 5,903
  tests · 0 fail; graph, security audit `0 critical/0 high`, benchmarks all green).
- **Knowledge Base relocated out of the repo** to the sibling `../ZTF-Knowledge-Bases` (pre-release IP
  protection). Tooling that reads the KB (`galerina-devtools-kb-graph`, the compiler
  diagnostic-namespace conformance test) now resolves it via the **`GALERINA_KB_DIR`** environment
  variable (default order: env → in-repo `docs/Knowledge-Bases/` if restored → sibling KB).

### Fixed
- **Residual `LogicN` → `Galerina` stragglers** the earlier brand sweep missed — 91 occurrences across
  self-hosted `.fungi` sources, benchmark/example flows, and `devtools-project-graph` package metadata
  (including the stale `@logicn/…` package identity in its lockfile). Fixed via an auditable codemod.
- **Lexer generated-comment marker `//spore:` → `//fungi:`** — it was a char-by-char `peek()` check
  invisible to a text find-replace.
- **`app-kernel` `LogicnKernelRequest/Response` → `GalerinaKernelRequest/Response`** — the file carried a
  legitimate NUL delimiter byte, so the codemod had skipped it as "binary".
- **Restored the root-signed `greeting.lmanifest.json`** fixture whose signature the migration had
  invalidated (the offline re-sign to make it fungi-consistent is still owed — now under the rotated root
  `21415420b447e219`, since the interim `ab46f4c7` root was lost; see RD-0368).

### Added
- **Canonical typed-ID SLIDE R1 semantic-body boundary.** The closed logical
  fixture now exports from `.fungi` as a deterministic 282-byte RFC 8949 CBOR map with
  definite containers, ascending unsigned keys, shortest integers, and UTF-8
  text. A separately implemented `.fungi` reference-vector validator admits
  only the exact body, rejects every one of 282 single-byte mutations plus
  truncation/surplus input, and pins the non-authoritative body checksum
  `sha256:93a49e788c40df6b2f3887e0e2268bdef8954d20fad7e708e0e28dab253e0c17`.
  A second independent `.fungi` path structurally parses canonical CBOR and
  classifies key, opcode, type, failure, K3-successor, and suffix drift.
  A closed-profile `.fungi` executor then proves typed ALLOW, DENY,
  INDETERMINATE, and overflow results in a fresh process without fixture
  source/AST or WAT. General instruction-driven interpretation, the
  The SLIDE-domain semantic digest is independently pinned in tests and the
  implementation report; signed SLIDE payload and `.slide` bundle remain open.
- **Compiler-owned SLIDE R1 logical adapter.** The self-hosted GIR `FlowEntry`
  now carries derived signature/effect metadata. A new `.fungi` adapter
  validates the owner-confirmed fixture, derives the existing preflight
  request, and materializes one closed four-block logical R1 program only
  after ALLOW. It is not canonical CBOR, a digest-bound artifact, or a SLIDE
  bundle. Full compiler suite: 5,270/5,270.
- **Self-hosted K3 handoff for the bounded SLIDE fixture shape.** The `.fungi`
  lexer, parser, GIR emitter, and runtime now preserve `check` as one explicit
  `check_k3` node with exactly three labelled successors and exact
  DENY/INDETERMINATE/ALLOW dispatch. Generic return types are retained in full.
  This is an in-memory prerequisite, not canonical R1 serialization or SLIDE
  execution. Full compiler suite: 5,257/5,257.
- **SLIDE v2 G1 compiler capability probe.** Added a checked `.fungi` fixture,
  standing walker/Wasm differential, exact post-GIR AST dependency inventory,
  and current-vs-proposed capability matrix. This is evidence for current
  Galerina semantics, not a claim that canonical SLIDE payload export or a
  `.slide` bundle exists.
- **`scripts/brand-audit.mjs`** — a binary-safe residual-brand + `@`-scope auditor. It reads every file
  as raw bytes (so NUL-containing files that `grep`/`ripgrep` skip as "binary" are still scanned) and
  substring-matches every form (`@spore`, `/spore`, `sporeX`, case variants), enumerating every
  `@`-scope so a broken/renamed import scope cannot hide. CI-usable (exit 1 on any straggler).
- **`scripts/fix-logicn-brand.mjs`** — the paired auditable codemod (dry-run by default).

## [1.0.0-beta.2] - 2026-06-24

This beta packages the Stage-A production-hardened compiler/runtime, the governed admission
border, and the post-quantum signing surfaces for full testing. Scope is stated honestly in
[KNOWN-ISSUES.md](KNOWN-ISSUES.md): what is production-grade (compiler, governance verifier,
admission gate) vs simulated/aspirational (DSS.wasm isolation, photonic Tower, Stage-B
self-hosting beyond `tokenize`). 60/60 packages · 6,075 tests · 0 fail — snapshot at this beta's date.

### Added (this beta)
- **Opt-in hybrid Ed25519+ML-DSA-65 `.lmanifest` signing (#34).** `galerina build`/`verify`/`run`
  sign + verify the admission manifest with a post-quantum hybrid signature when a `keygen --hybrid`
  key is present; `GALERINA_MANIFEST_PROFILE=certified` mandates it (fail-secure, no PQ downgrade).
  Default Ed25519 path unchanged.
- **`@galerina/ext-secrets-spore` — env.spore sealed secrets.** Optional, encrypted-at-rest replacement
  for plaintext `.env`, edited through a governed in-memory-only CLI (never argv, no temp file,
  no `$EDITOR`, in-arena zero-wipe). Thin orchestration over `@galerina/ext-spore`; not auto-loaded.
- **`FUNGI-TIER-001` flow-kind tier floor (production-gated).** A `flow`/`guarded` flow that touches a
  secure-tier effect (egress, secret/crypto material, high-consequence sink) is floored to `secure`
  in `build-production`/`build-deterministic`, closing the under-declared-tier fail-open.
- **`scripts/component-health.mjs`** — per-component v1.0 readiness matrix (test/build/orphan gaps).

### Security — Phase 1 Audit (2026-06-16): 8/8 criticals + highs cleared
Adversarial Gate-6 audit (37 raised · 32 confirmed). **All Critical and High findings are patched and
verified**; the codebase is in a fail-closed, deterministic state — 48/48 packages · 4,481 tests · 0 fail at that snapshot.

- **VSC-001 (critical)** — closed a taint-escape: `isGovernedSink` is now a strict superset of the
  authoritative `SINK_REQUIREMENTS`, so unsafe/tainted values no longer reach `response.body` /
  `ai.remoteInference` / `network.outbound` / `log.write` / bare `database.write` unchecked.
- **VSC-002 (high)** — `trap` is no longer a taint declassifier; declassification requires an explicit
  `validate.*` / `sanitize.*` / `redact()` gate.
- **VSC-003 (high)** — member-expression receivers (`client.http.post`, `ctx.secrets.get`, …) no longer
  bypass the secret/egress recognizers.
- **GOV-001 (high)** — ratified `permitted_effects` K3 semantics (omitted = neutral · empty `{}` = deny-all
  · populated = allow-listed) and strict `conforms_to` resolution (fatal in production/deterministic).
- **GOV-003 (high)** — denied response fields can no longer leak via member/positional returns.
- **CRYPTO-001 (high)** — certified mode mandates the ML-DSA public key (no silent post-quantum downgrade).
- **CRYPTO-002 (medium)** — the Tier-3 ffsim admission gate requires hybrid attestation by default.
- **CRYPTO-003 (high)** — the governance signature now binds the tamper-evidence fields (`hardwareSeal`,
  `epilogueReceipt`, `liabilityProfile`, `physicalHardeningTier`).

### Added
- **`galerina deps --write` source-writer (R&D 0045 — Phase 3c; owner: silently overwrite).** `rewriteGeneratedComments(source, genByFlow)`
  injects/refreshes each flow's `//fungi:` block **in the source file**, directly above its declaration —
  **silently overwriting** the old contiguous `//fungi:` block (the generated tier is machine-owned). It
  touches **only `//fungi:` lines** — never a human `//` line, a `contract`, or any code (a human line that
  merely contains "USEDBY" is left alone); idempotent; preserves indentation; fail-closed (refuses a file
  with parse errors). So `galerina deps app.fungi --write` graphs the app and writes the `//fungi: USES`/`USEDBY`/
  `IMPACT`/`COMPLEXITY` comments back automatically. The rewrite logic is a unit-tested pure function. +6 tests.
- **Stable-Dependencies enforcement — `FUNGI-ARCH-002` (R&D 0045 — Phase 3b; owner: always a hard error).** A
  cross-flow governance pass: a **more-stable** flow (lower `contract.architecture` volatility) may **not**
  depend on a **more-volatile** one (the Stable Dependencies Principle). E.g. a `volatility: LOW` flow that
  calls a `volatility: HIGH` flow → **`FUNGI-ARCH-002` error in every profile**. Edges are the *observed*
  flow→flow call graph (you can't lie about what you call); only flows that **declare** a volatility
  participate (an undeclared flow is "unknown" → not checked → no false positives). Modeled on the existing
  `FUNGI-GOV-013` caller/callee-property twin. +5 tests; registered in `compiler-diagnostics.md`.
- **`contract.architecture { volatility, depends_on }` parse-only block (R&D 0045 — Phase 2b).** A new
  contract sub-block declaring **volatility-based decomposition** metadata: `volatility: LOW|MED|HIGH` (how
  often the flow changes) + `depends_on [FlowA, FlowB]` (the *authored* dependency intent, which the observed
  `//fungi:USES` should agree with). Parse-only — registered as a contract section so it parses clean — plus a
  **fail-closed value check** (`FUNGI-ARCH-001`): an invalid volatility token is a hard error; a missing
  volatility is allowed (treated as the most-volatile HIGH downstream). The Stable-Dependencies enforcement
  (a LOW flow may not depend on a HIGH one) is a later, gated pass. +4 tests.
- **`//fungi:USES` / `//fungi:USEDBY` / `//fungi:IMPACT` flow-dependency analysis + `galerina deps` (R&D 0045 — Phase 2).**
  `analyzeFlowDependencies(ast)` computes the observed flow→flow call graph per flow: **USES** (upstream
  callees), **USEDBY** (direct callers / "dependants"), and **IMPACT** (transitive downstream blast-radius;
  `0` ⟹ *safe to delete*). `renderDependencyComments()` emits the canonical generated-tier lines
  (`//fungi:USES: (2) …`, `//fungi:USEDBY: (1) …`, `//fungi:IMPACT: (0) — safe to delete`). New read-only CLI:
  `galerina deps <file.fungi> [--flow <name>]` graphs the app and prints the `//fungi:` comments (no source mutation
  yet — the source-writer is a later phase, gated on the human-edit decision). Naming standardised on the
  clean antonym pair **USES** (what I call) / **USEDBY** (who calls me); recursion/self-calls and
  stdlib/method calls are excluded. +8 tests.
- **`//fungi:COMPLEXITY` cyclomatic complexity metric (R&D 0045 — Phase 1c).** `cyclomaticComplexity(node)` =
  `1 + decision points` (if / while / for-each / match arm / `&&` / `||`). `renderComplexityComment()` emits
  `//fungi:COMPLEXITY: N` and stays **silent at complexity 1** (the owner's low-noise rule). Surfaced per flow in
  `galerina deps`. +6 tests.
- **`FUNGI-HW-004` UnknownHardwareTarget — yellow hardware uncertainty (R&D 0045 — Phase 1b).** A `contract.hardware`
  target that is not in `HARDWARE_TRUST_PROFILES` was previously a **silent `continue`** (the uncertainty was
  invisible). It now emits a **yellow `FUNGI-HW-004` warning** (K3 INDETERMINATE — *not* a red error): the build
  proceeds, and the warning clears automatically once the target becomes registered (a driver/profile update
  collapses the uncertainty into verification). Advisory only — a target *declaration* is not a governed sink
  (where INDETERMINATE must still fail closed). +3 tests; registered in `compiler-diagnostics.md`.
- **`//fungi:` generated-comment tier (R&D 0045, structured-engineering metadata — Phase 1a).** The lexer now
  emits a distinct **`genComment`** token for `//fungi:…` lines, scanned *before* the plain `//` branch so a
  generated line can never collapse into a human `comment` (fail-closed tier separation). This completes the
  four-tier comment model: `//` human · **`//fungi:` CLI/compiler-generated** (DependsOn/Complexity/Volatility/WARN,
  tooling-owned + overwritable) · `///` doc · `;;` system/governance (manifest-bound). The parser skips
  `genComment` (preserved in the token stream for tooling), exactly as it skips the other comment kinds.
  Purely additive tokenisation — no grammar or runtime-semantics change. +6 lexer tests. Keystone for the
  upcoming `//fungi:DependsOn`/`//fungi:Complexity` auto-generation and the `graph --target` report.
- **AOT #2 — branch-folding + dead-arm DCE (WAT emitter).** `foldToBool` folds a compile-time-constant
  `if` condition (bool literals, `!`, const-int comparisons, const `&&`/`||`) to true/false; the emitter
  then emits **only the taken arm inline** — the dead arm and its locals are never emitted. Semantics-
  preserving (the interpreter evaluates the same constant condition and takes the same branch → WASM ≡
  interpreter, 0014-safe); arms emit with explicit `(return …)` so they're valid at any position. A
  non-constant condition is unaffected. Composes on AOT #1 (a folded-constant comparison now drives the
  fold). +6 tests (drop-then / drop-else / `!`+`&&` / no-else fall-through / dynamic-unchanged / fidelity).
- **DbC output post-conditions (0040 / #70).** `invariant { ensure result … }` now expresses an OUTPUT
  post-condition over a flow's return value, enforced **fail-closed at the single flow exit**: a return
  value violating the post-condition becomes a `runtimeError` (`FUNGI-INV-002`) and never escapes — the same
  posture as the i32 trap (Fork-A) / 0038. The magic `result` symbol is recognised by the symbol resolver
  and governance verifier *only* inside an `ensure` (so `ensure result <= 100` is accepted; genuine typos
  still raise `FUNGI-NAME-001`/`FUNGI-INV-004`). Enforcement holds on **every interpreter tier**: the async
  tree-walker enforces the gate, and a post-condition flow is excluded from the bytecode VM / sync
  fast-path / ExecutionGraph fast-path / pure-flow cache (which return early and would bypass it). On the
  WASM tier, a **straight-line** post-condition flow now emits a **single-exit gate** (`$galerina_result`):
  the tail value is captured, each output post-condition is checked against it, and a violation **traps
  (`unreachable`)** — so output post-conditions are enforced on WASM too, byte-matched to the interpreter
  (WASM ≡ interp at the boundary). A flow with a **nested/early return** still declines to the governed
  interpreter (the early-return → `br $galerina_exit` rewrite is the remaining follow-up). Previously
  `ensure result …` was hard-*rejected* at compile time — a fail-safe capability gap, now a working
  fail-closed contract. +14 tests (interpreter fail-closed, three-tier fast-path fidelity, two exported-tier
  bypass fixes, and WASM single-exit enforcement). Follow-ups: early-return single-exit rewrite, Z3 discharge
  of decidable bounds (0024 track), `result.taint`/`result.cardinality` as compile-time governance metadata.
- **AOT #1 — constant-expression folding (WAT emitter).** `foldToInt` now folds `const <op> const` arithmetic
  at build time via the *checked* i32 ops → emits `(i32.const RESULT)` instead of the runtime op (also lets
  `static NAME = 60*24` resolve). Trap-safe: an overflowing/div0 constant is NOT folded (the runtime checked
  op is emitted → fails closed, Fork-A=TRAP/0038-consistent). Fidelity-safe: folding is semantics-preserving,
  so WASM ≡ interpreter (tests in `wat-const-fold.test.mjs`). The R&D-0036 #1 lever (proven 1.64× / 7.1×
  code-size); branch-folding + dead-arm DCE (#2) is the next step.
- **`for x in list where <guard> { … }` — filtered iteration.** `where` is promoted from reserved-future
  to an active keyword: the loop body runs only for items where the guard is truthy. Works in the
  interpreter and lowers to WASM as an `(if guard (then body))` inside the for-in loop (the index always
  advances), byte-identical across tiers (tests in `where-filter.test.mjs`). Guard form — no masking, so no
  K3 trit-0 aliasing concern.
- **#128(b) / GAP-4 — `forEachStmt` (for-in) WASM lowering.** A `for x in list { … }` loop now lowers to
  a real counted WASM loop over the host array bridge (`__array_length` / `__array_get`) instead of the
  fail-closed `(unreachable)` trap. Executes correctly and is byte-identical to the reference tree-walker
  (tests in `wat-forin-execution.test.mjs`).
- **Fail-closed invariant test suite** (`fail-closed-invariant.test.mjs`) — a global guard that a checked-op
  trap (overflow, div0) must fail the flow closed regardless of where its result lands (return / dead
  binding / discarded-in-loop / nested in an expression). All 6 cases pass (permanent guards) after the
  0038 fix below.

### Fixed
- **i32-overflow fail-OPEN (soundness, R&D 0038).** A checked-op trap (`IntegerOverflow` / `DivisionByZero`)
  became a `runtimeError` *value*; assigned to a never-returned binding (or nested past one, e.g.
  `(seed*K)+C`) it was silently discarded and the flow completed with a wrong result (arithmetic-threshold
  returned `63248` while the WASM tier trapped). Now a checked trap propagates out of binding/expression
  statements and through binary operands (incl. `&&`/`||`), failing the flow closed regardless of placement
  — completing Fork-A=TRAP. Narrowed to checked traps so soft runtimeErrors (e.g. a missing field) keep
  value semantics. compute-mix + arithmetic-threshold now fail closed fast (0–4 ms, clean `IntegerOverflow`).
- **Pure-flow sync fast-path infinite loop (R&D 0032 completion).** `tryPureFlowSync` had no loop cap and
  swallowed non-`SyncReturn` throws → a post-Fork-A overflow spun forever (hung the compute-mix benchmark
  ~31 min). Now bails to the bounded trapping tree-walker + caps the loop.
- **Bytecode VM** — added a loop-iteration cap (`runBytecode` back-edge counting) and re-keyed the
  compile cache from flow-name-only to per-AST (`WeakMap<AstNode,…>`), removing a wrong-result hazard.
- `crypto-ops` benchmark now measures ML-DSA-65 + hybrid Ed25519+ML-DSA-65 signatures (PQ-tax visibility).
- KB §7a — ratified domain-guard `permitted_effects` state machine.
- Roadmap #125–#128 (CLI governed-run, parser-level bitwise hint, shape-stable governance objects, GAP-4).

### Deferred to Phase 2
Semantic mediums (VSC-004/005, GOV-002/004), CRYPTO-004 (versioning), engine integration, and the safe
maintenance subset (REDUN-001, STYLE/INFO). See `docs/Knowledge-Bases/galerina-build-roadmap.md`.
