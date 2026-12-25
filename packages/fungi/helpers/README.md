# @galerina/fungi-helpers

Standalone helper library for **apps built with `.fungi`**.

K3 convention: `+1` verified proceed, `0` UNKNOWN withhold, `-1` DENY.

## Zero-trust boundary: fungi-helpers vs core-helpers

| Package | Location | Audience |
|---|---|---|
| `@galerina/core-helpers` | `packages/fungi/core/core-helpers` | Galerina's own core packages, inside the trusted computing base (TCB) |
| `@galerina/fungi-helpers` | `packages/fungi/helpers` | Apps built with `.fungi`, outside the core TCB |

`packages/fungi/helpers` is a sibling of `packages/fungi/core/`. It imports nothing from
`packages/fungi/core/` and nothing from the legacy compiler tree at runtime, so helper changes made
for apps never touch Galerina's core TCB, and apps cannot reach core-only primitives through it.
The build tool (`wasm/build-wasm.mjs`) invokes the repository compiler only to produce the committed
`.wasm` artifacts; the runtime host never loads the compiler.

### Guarantees

- **Pure and stateless.** Every `.fungi` flow is `pure` with `effects {}`. No module-level mutable state is exposed.
- **Zero WASM imports.** All three modules declare no imports; the loader refuses any module that does.
- **Zero capability.** No filesystem, network, or environment access at call time (the loader only reads this package's own bundled `.wasm` bytes), no secrets, no authority or governance enforcement.
- **Per-caller isolation.** `createFungiHelpers()` instantiates fresh WASM instances, each with its own linear memory, so two apps or two tenants never share WASM memory.
- **Scratch scrubbing.** Every text call zeroes the scratch bytes it staged, in `finally`.
- **Exact UTF-16.** Text is staged as UTF-16 big-endian code units, so lone surrogates compare exactly (no U+FFFD collapse).
- **Host hygiene.** No regular expressions, no `Set` or `Map` constructors; collections are null-prototype and insertion-ordered, so `__proto__`, `constructor`, and `toString` are ordinary keys.

## Layout

- `src/app_k3_helpers.fungi`: `isBinaryFlag`, `isValidK3`, `notK3`, `andK3`, `orK3`, `impliesK3`, `all2K3`, `all3K3`, `any2K3`, `any3K3`, `boolToK3`, `requireAllowK3`, `coalesceUnknownK3`.
- `src/app_bounds_helpers.fungi`: `clampInt`, `inRangeIntK3`, `inRangeInt64K3`, `checkedAddBounded` (+ `checkedAddBoundedK3`), `checkedSubBounded` (+ `checkedSubBoundedK3`), `validSliceRangeK3`, `windowEnd`, `nextWindowStart`, `percentToBpsK3`.
- `src/app_text_helpers.fungi`: `isJsWhitespaceUnit`, `trimStartUnit`, `trimEndUnit`, `isNonBlankTrimmedK3`, `equalsStagedK3`, `startsWithK3`, `endsWithK3`, `indexOfBounded`, `isAsciiIdentK3`, `isSlugK3`, `isHexK3`, `isDecimalDigitsK3`, `isSemverK3`, `isSafePathSegmentK3`, `isSafeSingleLineK3`.
- `wasm/build-wasm.mjs`: `--write` builds; `--verify` checks byte-for-byte against `wasm/build-manifest.json`.
- `host/_wasm.mjs`: zero-import loader, fresh instantiation, UTF-16 staging, scratch scrubbing.
- `host/index.mjs`: `createFungiHelpers()`, convenience `k3`, `bounds`, `text`, and collection helpers.
- `tests/fungi-helpers.test.mjs`: verification suite.

## Semantics worth knowing

- K3 combinators use strict Kleene logic: `0 AND -1 = -1`, `0 OR +1 = +1`, and `0 -> 0 = +1`. `impliesK3(a, b)` is `not a OR b`. Out-of-domain inputs yield `0`, except `requireAllowK3`, which returns `-1` for any input other than `+1` or `0`.
- `coalesceUnknownK3(v, orElse)` returns `orElse` only when `v` is `0`.
- `checkedAddBounded` / `checkedSubBounded` work on Int64 (BigInt or safe-integer Number). The host returns the result as BigInt, or `null` when the result overflows Int64 or falls outside `[lo, hi]`. Overflow is detected before the operation, including at the Int64 minimum and maximum.
- `validSliceRangeK3(start, length, total)` checks `start + length <= total` without adding, so it cannot overflow.
- `indexOfBounded` returns the code-unit index, `-1` when absent, `-2` when `maxScan` candidate positions were exhausted first, and `-3` on invalid input.
- Strings longer than 32,768 UTF-16 code units, or pairs whose combined length exceeds that, return the UNKNOWN result for that helper.
- Trim uses the full ECMAScript `TrimString` set of 25 code points: U+0009..U+000D, U+0020, U+00A0, U+1680, U+2000..U+200A, U+2028, U+2029, U+202F, U+205F, U+3000, U+FEFF.
- `isHexK3(s, lowerOnly)`: `lowerOnly = true` accepts `0-9a-f` only; the default accepts either case.
- `isDecimalDigitsK3` accepts an optional leading `-` followed by one or more ASCII digits.
- `isSemverK3` validates Semantic Versioning 2.0.0 (`MAJOR.MINOR.PATCH` with optional pre-release and build metadata, no leading zeros in numeric identifiers).
- `isSafePathSegmentK3` accepts one path segment and rejects empty, `.`, `..`, NUL, `/`, `\`, and `:`.
- `isSafeSingleLineK3` rejects U+0000..U+001F, U+007F..U+009F, U+2028, and U+2029.

## Use from an app host

```js
import { createFungiHelpers } from "../helpers/host/index.mjs";

// One isolated helper set per app or tenant.
const app = createFungiHelpers();

const allowed = app.k3.all2K3(1, app.k3.requireAllowK3(verdict));
const end = app.bounds.windowEnd(0, 4096, fileLength);
const name = app.text.trimJsWhitespace(rawName);
const safe = app.text.isSafePathSegmentK3(name);      // +1 safe, -1 unsafe, 0 UNKNOWN
const version = app.text.isSemverK3("1.2.3-rc.1");
const seen = app.createNullSet();
seen.add("__proto__");
```

Adjust the relative path to the importing app; the package root is `packages/fungi/helpers`.
Module-level `k3`, `bounds`, and `text` exports are convenient for single-tenant scripts; they share one
private default instance whose scratch is scrubbed after every call. Multi-tenant hosts should use
`createFungiHelpers()`.

## Use from an app `.fungi` module

The `.fungi` sources in `src/` have zero imports and can be copied into an app, or imported by relative
path where the toolchain supports it. v1 standalone WASM does not yet link imported flow bodies across
modules, so copying the needed flows is the reliable v1 route.

## Verify

```text
node wasm/build-wasm.mjs --write
node wasm/build-wasm.mjs --verify
node --test tests/fungi-helpers.test.mjs
```
