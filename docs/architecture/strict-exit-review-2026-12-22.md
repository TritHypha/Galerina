# Strict exit review

## Decision

Keep the existing compiler frozen pending review. This checkpoint records an isolated comparison against Galerina `1436cfd04`. No compiler, existing evidence or executable was replaced. The [exit requirements](../ROADMAP.md#every-logic-path-requires-an-exit) still apply. Deployment remains on hold.

## What was measured

The baseline and proposed strict check ran on the same 183 files under `packages/fungi/` and the 11 golden examples. Each command used both strict flags. The comparison reuses the baseline compiler and adds one diagnostic pass to a separate copy of the command. It compares the parsed flow and lowered WebAssembly text. It cannot prove the complete control graph or the compiled SLIDE route.

| Scope | Baseline passed | Candidate passed | Files |
| --- | ---: | ---: | ---: |
| Golden examples | 11 | 11 | 11 |
| Memory including negative fixtures | 35 | 15 | 37 |
| Packages including memory | 164 | 86 | 183 |

The 19 baseline refusals include two intentional narrowing fixtures and 17 product files with existing pipeline errors. The proposal raised findings in 94 files, 16 of which already failed the baseline. The other 78 were newly refused. None of the previously refused files passed. A diagnostic counts an item for review and does not by itself prove a defective operation.

All five files beginning with `owner-` in the memory source directory passed, including the new release comparison. Twenty other memory files were flagged. Most contain nested tests that rejoin a continuation instead of returning inside the branch. Changing such a guard to return success could skip a later refusal. Check each continuation and its effects before changing any flow. Require the existing behavioural tests and independent denial controls on every conversion.

## Limits of the proposed checks

The candidate detected 32 source controls and two dropped lower-level exits. The three positive controls include a legal comment that contains forbidden words. The proposal checks syntax, recognisable cached or default decisions, missing arms, some recursion and loop cases, and the count of lowered exits. Counting cannot detect every redirected branch. Name checks cannot establish the origin of an authorisation. Whole-program data flow, host adapters and execution bounds still require independent checks. The owner must separately review any compiler exception.

Golden 006 declares its structured argument execution unavailable. The current WebAssembly text contains unsupported-operation traps. The source check remains clean and the comparison reports the withheld body separately. Do not count an unsupported body as execution evidence.

The saved golden runtime closure covered 320 files with digest `29f485dd1a7ca195607e707b2acf3dcb131e46aa75a89bcf5a2104b3b5b6997c`. Following the golden runner's ordered path and byte framing, the installed closure covered 375 files with digest `b2989d4fb4ef9f3c6fbd6ed853520d5ff1707e090dc529cfa7b80a6d1bba120c`. The file count differs by 55. The saved digest alone cannot identify each added or removed file. Reconstruct the historical build and compare per-file manifests before considering any refresh.

## Reproduction

Use the Phase 3 review handback with the separate proposed patch, scan and full file inventory. The two command result digests were `c8d4c68d5320660e8111652a313cb5c379cc8f5ce523fd600996fa54e5f70f79` for baseline and `dbbccd54ff318f1a789befcfe1403b0ba298733af24c4fe4eb0ac95480419c90` for the proposal. Preserve the original golden manifest and negative cases.
