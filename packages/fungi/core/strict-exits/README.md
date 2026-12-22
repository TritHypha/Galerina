# Galerina enforcement exits

A pure flow can declare that it makes a final decision. Under both `--strict-types` and `--strict-governance`, the local alias `EnforcementExit` gives that flow a checked result contract. Evidence can remain UNKNOWN internally. At this boundary the only permitted results are 1 for explicit agreement and -1 for refusal.

```fungi
@version 1
type EnforcementExit = Int
pure flow verifyAccess(signalK3: Int, independent: Int) -> EnforcementExit
contract { intent { "Require current evidence and independent authority." } effects {} }
{
  if signalK3 != 1 { return -1 }
  match independent {
    1 => return 1
    _ => return -1
  }
}
```

## What the checker requires

- Declare the alias once as `Int` and use it directly as the pure flow's result. Use distinct `Int` parameters.
- Check every evidence input once. Each guard compares a parameter or a local call result with 1 using `!=` and returns -1 on disagreement. For a local result, bind one call to a fresh name and pass its evidence parameters directly. Consume every binding.
- Reserve one independent input for the final match. Only the literal 1 selects approval. The wildcard must return -1. Zero, out-of-range values and ambiguous evidence therefore withhold approval.
- After lowering, keep the declared result, signed integer parameters and a single i32 result. Preserve the literal refusal exits and the final 1 and -1 arms.

The three pure flows in [enforcement-exits.fungi](src/enforcement-exits.fungi) decide whether the extracted facts meet these rules. The CLI translates the source tree and lowered instructions into facts and reports `FUNGI-EXIT-ENFORCEMENT` when the contract fails. A compiler refusal withholds the build. It does not execute the flow.

## Limits of the proof

This is an explicit language contract. Removing both the declaration and the annotation leaves an ordinary integer flow. Ordinary flows may return evidence including 0. This check alone cannot identify every legacy enforcement point, prove a called flow used its arguments honestly, or establish that independent inputs came from different trusted sources. The caller must verify origin, freshness and scope for every operation. Never reuse a past approval.

The energy review and hardware supervisor demonstrate the contract. Run `node --test packages/fungi/core/strict-exits/tests/enforcement.test.mjs` from the repository root to check source refusals, lowering faults and compiled behaviour.
