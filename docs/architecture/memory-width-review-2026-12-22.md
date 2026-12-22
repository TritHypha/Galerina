# Memory width and K3 review, 22 December 2026

**INCOMPLETE.** [Roadmap step 5](../ROADMAP.md#L156) and the [three research boundaries](../ROADMAP.md#L603) remain open. The [status ledger](../../governance/status-ledger.json#L48) requires a protected operation crossing all three. None of these checks provides that authority. Step Z and deployment stay on hold.

## What the checks distinguish

- RD-1413 needs a trusted input type. The same bits can carry an integer or a verdict. In the [existing comparison](../../packages/fungi/core/k3-widths/src/k3_widths.fungi), `k3wReadInt` withholds the numbers −1, 0 and 1 by value. In the [new diagnostic](../../packages/fungi/core/k3-widths/src/typed-boundary-review.fungi), signed tag 10 admits all three inside their bounds. Verdict tag 20 refuses them as integers. Missing type stays UNKNOWN. Tags are synthetic witnesses. A caller must never get to assert its own type, provenance or grant.
- RD-1414 needs a checked extent before any store and a cleanup owner afterward. The review checks the source, destination and both endpoints before conversion. Negation of each signed minimum refuses without performing it. An i32 carrier cannot witness a whole Int64. The existing pair check handles its signed minimum separately. This diagnostic neither stores nor owns memory.
- RD-1415 needs complete release evidence and independent authority. `reviewExit` models withholding with −1 unless all three inputs are exactly positive. Logical implication can be true with missing evidence. The tests use the gated operation, then a separate exit. No release, retry, receipt or delivery is implemented here.

## Repeated observations

Each of two passes compared 524,320 signed cases, 7,920 store decisions and 1,092 legal exactly-one rows against independent expected values. No differences, traps or unexpected positive decisions in those comparisons. Exactly-one is bounded to one through six active trits. The fold keeps separate propositions for zero positives and one positive. It rejects malformed trits and padding. Two positives with any unknown still give DENY. The tests also check every XOR and XNOR pair, both implication completeness states, inactive slots and malformed exits.

The versioned wire fixture `468a1b3321ed7a1ce294f566e0693b96720eb5a2384eb744bdc08509a0e56b97` has 256 byte cases. Galerina, SLIDE, Lyth-Weaver and a separate JavaScript calculation agree on three canonical values and 253 refusals. Rust/VOK independently replayed the same fixture as a verification tool. SLIDE and VOK distinguish bare zero. Galerina's byte reader returns invalid code 2 and Lyth-Weaver reports a noncanonical byte. Neither code is a grant. UNKNOWN maps from byte 128 to signed −128 and becomes 0 only at explicit internal conversion. No application effects were invoked. Wider parity of reasons, effects and post-operation state remains UNKNOWN.

## What blocks native support

A pure identity and a separate literal flow compiled through the strict pure standalone WASM helper returned 128 for Int8 and 32768 for Int16. Identity also returned −129 and −32769. Both runs reproduced the gap. Merely accepting the spelling of a width cannot enforce its range. Preserve the source width and the declared type through lowering and check literals, arguments, intermediate values and results before narrowing or storing. Checked range types and native enforcement stay unverified. The review operates on already validated i32 carriers. A host must reject out-of-domain values before a WASM call can coerce them.

Keep the [different F1/F2/F4 meanings](post-mr30-b5-2026-12-21.md#label-map) separate. The 41 post-MR30 checks exercise clock effects, epoch zero, high and low words, command-line verdicts, operation replies and signed narrowing in a model. The 128 tests covering MR30, MR30b, MR30d and the two existing K3 modules do not close compiler or consumer gaps. The frozen compiler and historical pins are unchanged.

## Reproduce the new comparison

From a prepared Galerina tree run both commands twice. The test builds in memory and compares the bytes.

```powershell
node galerina.mjs check packages/fungi/core/k3-widths/src/typed-boundary-review.fungi --strict-types --strict-governance
node --test packages/fungi/core/k3-widths/tests/typed-boundary-review.test.mjs
```
