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

The three pure flows in [enforcement-exits.fungi](src/enforcement-exits.fungi) decide whether the extracted facts meet these rules. The CLI translates the source tree and lowered instructions into facts and reports `FUNGI-EXIT-ENFORCEMENT` when the contract fails. A refusal fails the strict check. The check does not execute the submitted flow or certify other commands.

## Retaining a decision at the module boundary

[Required exports](required-exports.json) records the two reviewed modules, their public decision names, parameter order, ordered guards and independent authority input. A guard with one name checks that input directly. A longer list gives the called flow followed by its arguments. The compiler verifies the file digest before reading the entries. The CLI checks both the source path and its canonical location relative to this compiler. Losing the alias, changing a checked argument, swapping authority with evidence or removing the export fails the strict check.

[Bound exits](src/bound-exits.fungi) evaluates these binding facts and checks local callers. A flow that calls a decision must itself return `EnforcementExit`. Bind the result to a local, check it against 1 and require an additional independent authority input. An ordinary integer caller could ignore a denial or replace it with success. Strict mode refuses that use even when its current body happens to preserve the result.

## Limits of the proof

This is a module contract. Unregistered modules can still remove a local declaration and annotation together. An unrelated program can use the same names. When inspecting trees directly, the caller must supply the correct source identity. The independent registry belongs to the reviewed compiler and must be maintained when moving a registered module. The review covers calls in the same syntax tree. Separately linked code, external callers and release tooling need their own checks.

Ordinary flows may return evidence including 0. This check alone cannot identify every legacy enforcement point, prove a called flow used its arguments honestly, or establish that independent inputs came from different trusted sources. The caller must verify origin, freshness and scope for every operation. Never reuse a past approval.

Run `node --test packages/fungi/core/strict-exits/tests/*.test.mjs` from the repository root to check source refusals, module bindings, lowering faults and compiled behaviour.
