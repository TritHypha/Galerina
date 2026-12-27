# @galerina/native-aot-backend-fungi (Slice 89)

Cranelift native AOT backend, minimal W^X Rust trampoline, deterministic reference interpreter, and 3-way differential parity harness (**Interpreter <-> Zero-Import WASM <-> Cranelift Native x86-64**).

## Zero-Trust Architecture

1. **Zero-Import `.fungi` Policy Gate (`src/native_aot_backend.fungi`)**
   - 10 pure K3 flows compiled with `--strict-types --strict-governance` to byte-identical zero-import WASM (`wasm/native_aot_backend.wasm`, 0 imports).
   - Governs closed subset opcodes, exact pre-operation fuel metering (allowing exact consumption to `0` and returning clean K3 `0` withhold on exhaustion), checked `i32` overflow refusal (`-1`), minimal W^X trampoline boundaries, deterministic build reproducibility, mandatory Slice 87 `VerifiedUnit` enforcement, and 3-way differential parity.
2. **Minimal Cranelift 0.134.4 Native AOT Compiler + W^X Trampoline (`native/`)**
   - `src/ir.rs` and `src/codegen.rs` enforce `#![forbid(unsafe_code)]`.
   - Compiles verified closed-subset scalar `fungi.gir.v2` flows to deterministic x86-64 machine code and COFF/ELF `.obj` files (`enable_probestack=true`, `enable_nan_canonicalization=true`, zero timestamps).
   - Pure scalar register ABI: `extern "C" fn(i64, i64, i64, i64, i64) -> i64` — **zero writable raw pointers are ever exposed to generated native code**.
   - `src/trampoline.rs` enforces strict OS W^X (`RW -> RX -> RW -> volatile zeroize + SeqCst fence -> FREE`, never `RWX`), runs inside a separate OS child process, and is structured for Verus deductive verification (honestly marked `verusVerified: false` in `v2-aot-contract.mjs` admission until Verus is installed and proves `trampoline.rs`).
3. **Mandatory Slice 87 Program-Bound `VerifiedUnit`**
   - Every native entry point (`lowerVerifiedGirV2ToNativeSubset`, `compileVerifiedGirV2ToNative`, `executeVerifiedNativeFlow`) requires a fresh `VerifiedUnit` bound to `cranelift-aot` and the exact canonical GIR v2 program.

## Verification

```bash
node ./packages/fungi/core/native-aot-backend/wasm/build-wasm.mjs
node --test ./packages/fungi/core/native-aot-backend/tests/native-aot-backend.test.mjs
```

DEPLOYMENT HOLD, Step Y, and Step Z remain unchanged.
