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

## Loop progress after lowering

The standalone lowering check requires the emitter's declared i32 fuel local, one increment by one, the matching unsigned ceiling check and a back edge to the same loop. WebAssembly locals initialise to zero. The Fungi `exitFuelProgress` flow checks the supported initial value, increment and bounded ceiling. A missing or changed component leaves loop evidence UNKNOWN and the strict check withholds. This covers the current emitted loop shape. It does not prove termination of external calls, workers or host cleanup.

## Local call depth

The source checker orders the local call graph and propagates the longest
active frame count from each entry. The Fungi policy accepts 1 through 256
frames, including the entry frame. Cycles remain unproved and are refused
separately. This is a strict compiler profile limit. It does not bound the
total number of calls, external work or worker waits. Lowered call target
agreement and runtime resource limits require separate evidence.

## Local source work

The strict checker conservatively counts source nodes, including all branches,
repeated local call sites and up to 100,001 evaluations of each supported loop
region. It propagates costs in reverse call order. Nested loops multiply the
bound. Cycles are refused separately. The Fungi policy checks that the bound
fits the 8,192-bit proof representation. Larger bounds saturate and are refused.

This is a bound on the defined source-visit measure, not a practical execution
budget. A very large finite bound can still be impractical. It depends on the
separate lowered loop-fuel check and does not bound external calls, runtime
instruction cost, memory, or wall-clock time. Source and lowered call-target
agreement still require independent checks.

## Unsupported lowering

With both strict flags, a body reported as unsupported by the standalone
emitter now produces FUNGI-EXIT-LOWER-UNKNOWN and exits nonzero. Source-only
acceptance cannot establish executable exits. The golden array Option example
is source-valid but currently cannot lower its structured array argument.
The strict check therefore refuses it until lowering is supported.
