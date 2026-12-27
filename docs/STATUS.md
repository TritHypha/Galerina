# Galerina Current Status

**Last updated:** 2026-12-27 (UTC+0)  
**Latest verified commit on `main`:** `9fa9e1685ad092704cdbd4f7cdeed634d6763f09` (Slice 107)  
**Full backlog and history:** [docs/TODO.md](TODO.md) (index to lossless split files under `docs/todo/`)  
**Roadmap:** [docs/ROADMAP.md](ROADMAP.md)

## Current State

- **Phase 3 Memory & Native AOT (Slices 99-107 on `main`):**
  - Single shared persistent Rust `MemoryOwner` (`galerina-memory-owner` 0.2.0, `#![forbid(unsafe_code)]`, zero external unsafe code) serving `rust-owner`, `wasm-hybrid`, and `slide-vok-bridge` over loopback-only (`127.0.0.1:0`) mutually-authenticated IPC encrypted with pure safe Rust RFC 8439 ChaCha20-Poly1305 AEAD (zero plaintext fallback, directional keys, sequence exhaustion refusal at 16,384, explicit key/buffer scrubbing).
  - Per-operation Ed25519-signed grants (`galerina.secure-memory-grant.v2`) and monotonic signed revocation snapshots (`galerina.secure-memory-revocation.v2`) bound to OS-CSPRNG 128-bit session nonces and program digests; zero cached authorization.
  - Ed25519-signed binary manifest (`galerina.signed-binary-manifest.v1`) covering both `galerina-memory-owner` (`0.2.0`) and `galerina-native-aot` (`0.1.0`) verified against out-of-band `GALERINA_TRUSTED_BINARY_AUTHORITY_PUBKEY_HEX` and `GALERINA_SIGNED_BINARY_MANIFEST_PATH`, with platform/version/minVersion anti-rollback, revocation, expiry, fd-verified staging into owner-private temp dirs, and minimal child env (unsigned `pinned-native-aot.sha256.json` and `GALERINA_PINNED_NATIVE_AOT_SHA256` removed from the normal path).
  - Cranelift native AOT (`galerina-native-aot` 0.1.0) lowers GIR v2 `CapPtr`/`SecretBuf` ops with passive Ed25519 thermal supervision, cooperative stop, secret-taint enforcement, and unconditional verified M05 erasure on exit.
  - Pure `.fungi` K3 policy modules (`secure-memory-handles.fungi`, `native_aot_backend.fungi`) pass `--strict-types --strict-governance` with 0 errors / 0 warnings and deterministic zero-import WASM builds.
- **Architecture direction:** Galerina currently uses a WASM hybrid with SLIDE/VOK for flexibility; WASM will eventually be replaced entirely. Plugins live in `.fungi` under `packages/fungi/core/<plugin-name>/` and memory logic under `packages/fungi/memory/`.
- **Holds & governance boundaries (unchanged):**
  - **DEPLOYMENT HOLD**, **Step Y**, and **Step Z** remain in force.
  - Owner holds root keys offline; owner-ceremony gates require explicit owner action.
  - Full compiler self-hosting, physical copy custody, independent authority, and production host qualification remain open gates.
  - Coordinated rollback and independent epoch protection remain deferred by owner direction.

## Known Issues

- **Pre-existing AGENTS `drift-check.mjs` findings (2):**
  - `packages/fungi/memory/evidence/s5-arena-flake/findings.md`: `MISSING_FILE` (`src/secret-arena-provider.ts`).
  - `packages/fungi/memory/evidence/s6-1-lane-d/findings.md`: `MISSING_FILE` (`tests/audit-async.test.mjs`).
- **Historical S10 / restricted Windows memory inventory:** restricted Windows inventory retains 14 failures, 65 skips, and 1 TODO (signing case `K3U-R7` withheld); historical S10 receipt remains stale (see `docs/architecture/memory-conformance-observations-2026-12-23.md`).
- **Strict lowering gap:** structured `Array`/`Option` golden example is refused under `--strict-governance` with `FUNGI-EXIT-LOWER-UNKNOWN` until executable lowering is implemented.
- **WASM hybrid transitional state:** WASM policy oracles remain in place alongside Cranelift native AOT and SLIDE/VOK until full native/SLIDE replacement is complete.

## Next Steps

1. **Unified double-run verification script:** add one maintained verification script under `scripts/` that runs all existing checks twice (strict types/governance, byte-identical zero-import WASM x2, all 6 Node suites x2 sequentially, both Rust crates x2, mutation kills, AGENTS drift check, path-leak guard, UTF-8 no-BOM LF encoding checks) and returns only a concise summary and any failures (fail-closed on missing/skipped checks).
2. **Automatic passive hardware sensor setup:** start Galerina's own passive hardware sensor service with an ephemeral in-memory signing key supporting any hardware (any CPU, ARM, GPU) without manual key enrollment.
3. **GIR v2 & `.fungi` v2 resilience/stability + Blood review items:** incorporate thermal/throttling/stability lessons, dependency-scoped plugin permissions, consistent method resolution and post-link call checks, and remaining M01-M20 behavioral mappings.
4. **Owner-ceremony and sign-off gates:** tracked in [docs/todo/2026-12-active-milestones.md](todo/2026-12-active-milestones.md) (awaiting owner approval).
