# @galerina/native-aot-backend-fungi (Slice 89 + Slice 90)

Cranelift native AOT backend, minimal W^X Rust trampoline, deterministic reference interpreter, secret-bearing constant-time scalar lowering with all-exit erasure, and 3-way differential parity harness (**Interpreter <-> Zero-Import WASM <-> Cranelift Native x86-64**).

## Zero-Trust Architecture

1. **Zero-Import `.fungi` Policy Gate (`src/native_aot_backend.fungi`)**
   - 14 pure K3 flows compiled with `--strict-types --strict-governance` to byte-identical zero-import WASM (`wasm/native_aot_backend.wasm`, 1,424 B, 0 imports).
   - Governs closed subset opcodes (including `11 = ct_select`), exact pre-operation fuel metering (allowing exact consumption to `0` and returning clean K3 `0` withhold on exhaustion), checked `i32` overflow refusal (`-1`), minimal W^X trampoline boundaries, deterministic build reproducibility, mandatory Slice 87 `VerifiedUnit` enforcement, independent native-executable self-verification (`nabNativeSelfVerifyGateK3`), compiler-derived secret taint & constant-time enforcement (`nabSecretTaintGateK3`), mandatory all-exit secret erasure (`nabSecretScrubGateK3`), and 3-way differential parity.
2. **Hardened Cranelift 0.134.4 Native AOT Compiler + W^X Trampoline (`native/`)**
   - `src/ir.rs` and `src/codegen.rs` enforce `#![forbid(unsafe_code)]`; `src/main.rs` enforces `#![deny(unsafe_code)]`.
   - **Independent self-verification inside `galerina-native-aot.exe`:** Before compiling or running anything, Rust independently enforces stdin (`2 MiB`) and vector (`256`) caps, validates schema `galerina.native-subset-ir.v2`, recomputes the canonical length-framed `module_sha256` and checks it in constant time against the `attestation` envelope (using no environment-variable secret keys), requires explicit `secret_params` taint declarations (missing => K3 `0 UNKNOWN`), runs independent compiler-derived secret taint analysis (refusing secret-dependent `if`/`match` branches and raw secret return leaks with K3 `-1 DENY`), and runs a post-lowering CLIF IR verifier proving every exit block (`+1` ALLOW, `0` UNKNOWN fuel exhaustion, `-1` DENY overflow/refusal) scrubs every secret `StackSlot` with `0`, executes `fence`, and verifies zero residue on read-back (forcing K3 `-1 DENY` on non-zero residue).
   - **Honest trust-boundary limitation:** Because `galerina-native-aot.exe` is a local child process without a hardware- or OS-protected signing key held outside the caller's trust domain, a local caller able to spawn the binary directly can craft a well-formed `attestation` JSON object. Security enforcement against direct invocation therefore rests on Rust's independent self-verification of IR, taint/CT rules, post-lowering CLIF scrub proof, and W^X zero-pointer execution—not on the transport envelope alone.
   - Pure scalar register ABI: `extern "C" fn(i64, i64, i64, i64, i64) -> i64` — **zero writable raw pointers are ever exposed to generated native code**.
   - `src/trampoline.rs` enforces strict OS W^X (`RW -> RX -> RW -> volatile zeroize + SeqCst fence -> FREE`, never `RWX`) on both normal and error paths (Windows and Unix), runs inside a separate OS child process, and is structured for Verus deductive verification (honestly marked `verusVerified: false` until Verus is installed and proves `trampoline.rs`).
3. **Mandatory Slice 87 Program-Bound `VerifiedUnit`**
   - Every native entry point (`lowerVerifiedGirV2ToNativeSubset`, `compileVerifiedGirV2ToNative`, `executeVerifiedNativeFlow`) requires a fresh `VerifiedUnit` bound to `cranelift-aot` and the exact canonical GIR v2 program.

## Verification

```bash
node ./packages/fungi/core/native-aot-backend/wasm/build-wasm.mjs
node --test ./packages/fungi/core/native-aot-backend/tests/native-aot-backend.test.mjs
```

DEPLOYMENT HOLD, Step Y, and Step Z remain unchanged.

## Slice 94: Full Block-Level GIR v2 CFG Guard Enforcement & Passive Multi-Platform Thermal Gate

- Extended `src/native_aot_backend.fungi` to 25 pure K3 flows (`wasm/native_aot_backend.wasm`, 1,989 B, 0 imports, SHA-256 `d17c5e800435f4fcbbe02ceef9140e76dc6422b3080d17d6570c014fb03841c7`, byte-identical across 2 builds; 0 strict diagnostics on all Slice 94 flows), adding `nabCfgGuardEnforcementGateK3`, `nabPassiveThermalGateK3`, and `nabSlice94AdmissionK3`.
- `galerina-native-aot.exe` (`native/src/ir.rs`, `native/src/thermal.rs`, `native/src/main.rs`, `#![forbid(unsafe_code)]`) independently verifies Slice 92's full block-level GIR v2 CFG guards on every flow (bound into canonical `module_sha256`): entry-block `gir.fuel_check` and `gir.thermal_check`, loop-cycle dominance of `gir.fuel_check` and `gir.thermal_check`, all-exit `gir.scrub` secret erasure (with reload-after-scrub refusal), and constant-time refusal of secret-dependent CFG branches. Missing `gir_cfg_blocks` fails closed with K3 `0 UNKNOWN`; missing or weakened guards fail closed with K3 `-1 DENY`.
- Added hardware-agnostic passive thermal enforcement (`galerina.passive-thermal-reading.v1`, supporting `cpu`, `arm`, `gpu`, `soc`, `multi` — no HWiNFO dependency). Missing, stale (`sensor_age_ms > max_sensor_age_ms`), or warm/pause (`>= 75.0 C`) readings withhold fail-closed with K3 `0 UNKNOWN`; unsafe hard-stop (`>= 90.0 C`) or invalid readings refuse with K3 `-1 DENY` before any native code runs.

## Slice 95: Thermal Safety Ceiling Lock, Independent Rust+JS Ed25519 Sensor Authentication & Replay-Resistant Freshness

- Extended `src/native_aot_backend.fungi` to 27 pure K3 flows (`wasm/native_aot_backend.wasm`, 2,113 B, 0 imports, SHA-256 `d866f4b4fdb9c7d1c697711e8f3b8f3c801ac6838e6818c04477f1f900aa96d1`, byte-identical across 2 builds; 0 strict diagnostics on all Slice 94–95 flows), adding `nabAtMostK3` and `nabAuthenticatedThermalGateK3` and locking `nabThermalThresholdValidK3` to never allow readings to loosen default safety ceilings (`max_sensor_age_ms <= 5000`, `pause_tenths_c <= 750`, `hard_stop_tenths_c <= 900`; stricter limits remain permitted).
- Upgraded `galerina-native-aot.exe` (`native/Cargo.toml`, `native/src/thermal.rs`, `native/src/main.rs`, `#![forbid(unsafe_code)]`, offline `ed25519-dalek v2.2.0`) and `host/index.mjs` to enforce the same safety ceilings and require cryptographically authenticated Ed25519 hardware-sensor readings by default against an out-of-band trusted public key (`--trusted-sensor-pubkey-hex` / `GALERINA_TRUSTED_SENSOR_PUBKEY_HEX`; self-supplied key fields inside `thermal_reading` are refused with K3 `-1 DENY`; missing key or missing signature withholds with K3 `0 UNKNOWN`; forged/rogue signatures refuse with K3 `-1 DENY`).
- Prevented indefinite replay of signed readings by binding `sampled_at_ms` (UTC epoch ms) into the canonical length-framed preimage and checking wall-clock elapsed age (`effective_age_ms = max(sensor_age_ms, now_ms - sampled_at_ms) <= max_sensor_age_ms`, rejecting future-dated readings beyond 1,000 ms skew) plus optional per-execution challenge nonce (`--expected-thermal-nonce`).
- **Honest enforcement boundary:** Fuel is enforced statically in `gir_cfg_blocks` and dynamically **during** execution in compiled x86-64 machine code; thermal guards are enforced statically in `gir_cfg_blocks` (entry + loop cycles) and dynamically **before** native execution (`verify_passive_thermal_reading` prior to `run_native_code_wx`), not mid-execution inside the W^X guest code (which uses a pure scalar register ABI with zero host pointers/callbacks). What remains for production deployment is wiring a hardware-backed sensor-signing daemon and governance-pinned certificate chain (`generic-hardware-evidence/certificate-policy.json`) to supply the out-of-band trusted public key.
