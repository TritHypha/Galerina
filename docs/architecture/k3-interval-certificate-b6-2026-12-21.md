# K3 interval certificate re-check

**Date:** 2026-12-21 (Europe/London)
**Status:** Local contract record. It admits nothing, flips no Step Y flag, and leaves DEPLOYMENT HOLD and Step Z as they stand.
**Module:** `packages/fungi/core/k3-discharge/src/k3_discharge.fungi`
**Base:** Galerina `2b36aa9d21fb8c231d1cd936d9bb9a8f48d86475`

`docs/TODO.md` at this base is git blob `3ed4c1bc3a0d626995394a1057b9ca68863619dd` and was not edited. `docs/ROADMAP.md` is git blob `a13531c807ec0c19c45f8cf808a94cbcc2c01e90` and was not edited. The source section is the heading "Rattle-derived compiler, verification, and speed roadmap - 2026-12-20 (GMT)". This row takes the smallest self-contained piece of that section's high tier: an untrusted interval claim plus a trusted re-check. The rest of that section stays open.

## What this row records

Internal codes are ALLOW `1`, UNKNOWN `0`, DENY `-1`. Wire `-128` is out of domain. These codes are not arithmetic.

`k6Elide` returns ALLOW only for the token tuple trusted `1`, claim `1`, certificate binding `1`, re-check `1`, unproved `-1`. An in-domain trusted DENY returns DENY before the claim is treated as permission. Any out-of-domain token, including `2` and wire `-128`, returns UNKNOWN before that DENY is used. UNKNOWN trusted, a certificate binding other than `1`, a missing re-check, and unproved `1` or `0` all return UNKNOWN. UNKNOWN keeps the runtime trap.

`k6FromSolver` returns UNKNOWN for every input. A solver claim is not an elision result. There is no `--unproved` mode. The unproved token `1` is the refused bypass, and it returns UNKNOWN.

The TypeScript re-checker lives in `packages-ts/galerina-core-compiler/src/invariant-discharge.ts`. `foldStaticVerdict` is still the only constant-fold oracle. The new functions do not widen it.

`certificateBinding` accepts one plain own-data object whose keys are exactly `schema`, `obligation`, `lo`, `hi`, `bound`, `claimed`, and `digest`. The schema is `galerina.k3.interval-certificate.v1`. Obligations are `lt`, `le`, `gt`, and `ge`. `lo`, `hi`, and `bound` are canonical integer text: `0`, or an optional minus and digits with no leading zero. The digest is the lowercase SHA-256 hex of this preimage, with newline separators and no trailing newline:

```
galerina.k3.interval-certificate.v1
<obligation>
<lo>
<hi>
<bound>
<claimed>
```

Comparisons use `BigInt`. An inverted interval is UNKNOWN and is not a proof. A malformed object, a getter, a surplus key, a non-canonical integer, or a digest mismatch leaves `certBound` at `0`. When the integers and the obligation still parse, the trusted trit is the recomputation, including when the digest does not match.

`runtimeTrapDisposition` is the ensure emitter's only elision predicate. Exactly `1` is `elide`. Exactly `-1` is `error`. Every other value, including `0`, `2`, and wire `-128`, is `keep`. `packages-ts/galerina-core-compiler/src/wat-emitter.ts` calls that predicate at the two existing ensure sites. Constant-fold elision of `ensure true` and retention of a runtime operand stay as they were. Interval certificates are not attached to emitted ensures.

## Packages-ts files

The TypeScript freeze was lifted for this row on 2026-12-21. The edits are these three files:

| File | Why it is in this commit |
|---|---|
| `packages-ts/galerina-core-compiler/src/invariant-discharge.ts` | Appends the certificate re-checker, the five-token elision gate, and `runtimeTrapDisposition`. `foldStaticVerdict` is unchanged. |
| `packages-ts/galerina-core-compiler/src/wat-emitter.ts` | The two existing ensure elision sites call `runtimeTrapDisposition` instead of a private `=== 1` / `=== -1` pair. |
| `packages-ts/galerina-core-compiler/tests/invariant-discharge.test.mjs` | Pins the re-checker, the forged certificate, the `BigInt` comparison past `2^53`, and the keep-on-UNKNOWN disposition. |

No other `packages-ts/` file is part of this row. `dist/` is a local compile product and is not committed.

## Artifact pins

Built with `requireVersionHeader`, `strictUnknownAsError`, effect mode `production`, and target `wasm-standalone`. `builtAt` in `packages/fungi/core/k3-discharge/wasm/build-manifest.json` is `2026-12-21T15:34:13.197Z`.

| Artifact | Bytes | SHA-256 |
|---|---|---|
| `src/k3_discharge.fungi` | 1609 | `2dd3a975d00109a4d467e2ff6aaa0b8a0731ab181e3e7fddc5e29d93e1ef4afe` |
| `wasm/k3_discharge.wat` | 2227 | `cb5379ee7c0a9df35bbd2b2df607c0dca0bfc7061d6edec8accb61575a1fd380` |
| `wasm/k3_discharge.wasm` | 285 | `f32bcb1a502cac6cd747cf7e9290f6bcda06937ef0de99a21a397ac73166c582` |

The differential twin is `dischargeElision` against `k6Elide` on the closed token set `{-1, 0, 1, 2, -128}` for each of the five arguments. The suite asserts that the only ALLOW cell is the proved tuple above, and that an unproved obligation does not lose its runtime guard.

## Left for a later row

This commit is the certificate re-check and the checked token gate. The following stay open, with the reason:

- Full omega-lite or DBM relational solver, and branch-sensitive narrowing inside the i32 range checker. One commit cannot carry that solver and its independent proof.
- Attaching an interval certificate to an `ensure`, a bounds trap, or an i32 overflow trap so that a `+1` re-check removes that trap. The traps stay. The disposition predicate is ready for that later wiring.
- `--only <flow>`, copy-pasteable `require` / `ensure` witness stubs, GIR scalar replacement, dense `br_table` lowering, flat SoA scratch pools, and export fingerprinting.
- A reference-twin harness beyond this token grid. Step Y to Step Z readiness is not claimed. No readiness flag is flipped.
- `gpu-plan`, `security-gate`, loop-envelope generalization, and any edit under `packages/fungi/memory/`, `packages/fungi/products/`, `k3-acl`, `memory-envelope`, `memory-lifecycle`, `k3-widths`, `post-mr30-b5`, `k3-derived-ops`, `gpu-governance`, or `passive-offload`.

Nothing here is production clearance. Nothing here is wired into memory.
