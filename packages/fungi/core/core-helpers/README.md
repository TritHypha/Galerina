# @galerina/core-helpers

Zero-trust helper library for **Galerina's own core packages** inside the trusted computing base (TCB).
Apps built with `.fungi` are kept apart from this core TCB package: they use the separate, strictly pure,
zero-capability `@galerina/fungi-helpers` package (planned), so app helper changes never touch Galerina's core TCB.
It packages the recurring pure helpers that the `data-*` migrations kept re-implementing, as
`.fungi` sources compiled to deterministic, zero-import `.wasm`, plus a small host API.

K3 convention: `+1` verified proceed, `0` UNKNOWN withhold, `-1` DENY.

## Layout

- `src/k3_helpers.fungi`: `isBinaryFlag`, `isK3Verdict`, `vAndK3`, `vOrK3`, `vNotK3`, `conditionVerdictK3`, `requirementSatisfiedK3`, `optionalRefValidK3`, `impliesK3`, `shortCircuitOrMissingK3`.
- `src/bounds_helpers.fungi`: `isNonNegativeSafeI64K3`, `isPositiveSafeI64K3`, `isPositiveFiniteK3`, `isZeroLengthK3`, `nextScanIndex`, `deriveExportReportOutcome`, `deriveRestoreReportOutcome`, `deriveReportStatusCode`.
- `src/text_and_bytes_helpers.fungi`: `bytesEqualK3`, `isNonBlankTrimmedK3`, `trimStartByte`, `trimEndByte`, `asciiLowerByte`, `eqAsciiLowerByte`, `checksumAlgorithmExpectedHexLen`, `isKnownChecksumAlgorithmK3`, `validateChecksumDigestK3`, `isSafeRelativePathK3`.
- `wasm/build-wasm.mjs`: `--write` builds; no flag verifies byte-for-byte against `wasm/build-manifest.json`.
- `host/_k3.mjs`: `loadZeroImportWasm`, `isSafeI32`, `isSafeI64`, `toI64`, `callByteValidator`, `callTwoStringEqualK3`, `isNonBlankWasmK3`, `trimBoundsWasm`, `setSnapshot`, `snapshotHas`, with scratch-memory scrubbing.
- `host/index.mjs`: public API (`k3`, `bounds`, `text`, plus the host utilities).

## Semantics worth knowing

- Trim helpers use the full ECMAScript `TrimString` whitespace set. That set has 25 code points: U+0009..U+000D, U+0020, U+00A0, U+1680, U+2000..U+200A, U+2028, U+2029, U+202F, U+205F, U+3000, U+FEFF. U+200B, U+180E and U+0085 are not whitespace.
- `impliesK3(X, Y)` means "applies when X, require Y". When X is `-1` the result is `+1` and Y is ignored. When X is UNKNOWN the result is `+1` only if Y is `+1`, otherwise `0`.
- `shortCircuitOrMissingK3(first, second)`: a `+1` first operand returns `+1` without inspecting the second; an UNKNOWN first operand returns `0`.
- `isPositiveFiniteK3` takes host observations (`v > 0`, `Number.isFinite(v)`) as flags, so no Float enters WASM.
- Report count accounting checks `verified + failed <= total` as `failed <= total && verified <= total - failed`, so no Int64 addition can overflow.
- `isSafeRelativePathK3(base, len, rejectBlankAfterTrim, rejectLeadingSeparators, rejectDriveLetters, rejectDotDotSegments)` takes binary policy flags. Embedded NUL bytes are always rejected. Non-binary flags yield `0`.
- Checksum algorithms are matched by bytes (`sha256`, `sha384`, `sha512`, `blake3`), so `constructor`, `__proto__` and `toString` are unknown.
- String equality falls back to native strict equality when either string carries a lone surrogate, because UTF-8 maps every lone surrogate to U+FFFD.

## Use from a Galerina core host adapter

```js
import { k3, bounds, isNonBlankTrimmedK3, isSafeRelativePathK3, validateChecksumDigestK3 } from "../core-helpers/host/index.mjs";

const both = k3.vAndK3(1, -1);                       // -1
const applies = k3.impliesK3(-1, 0);                 // +1 (does not apply)
const count = bounds.isNonNegativeSafeI64K3(3);      // +1
const named = isNonBlankTrimmedK3("\u3000name");      // +1
const safe = isSafeRelativePathK3("reports/a.json"); // +1
const digest = validateChecksumDigestK3("sha256", "a".repeat(64)); // +1
```

Adjust the relative path to the importing package; the package root is `packages/fungi/core/core-helpers`.

## Use from a core `.fungi` module

v1 `.fungi` supports relative source imports (see `packages/fungi/core/k3-derived-ops/src/gated-derived.fungi`).
A core module can import a helper module by relative path:

```text
@version 1
import "../../packages/fungi/core/core-helpers/src/k3_helpers.fungi"
```

Imported flows share names with local copies, so an importing module must not redeclare `isBinaryFlag`.
Until the compiler offers package-level `std/*` imports, copying the needed flows remains valid; this
library is the v1 baseline those v2 `std/*` imports can evolve from.

## Verify

```text
node wasm/build-wasm.mjs --write
node wasm/build-wasm.mjs
node --test tests/core-helpers.test.mjs
```
