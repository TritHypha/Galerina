# @galerina/dense-switch

Verified dense \`br_table\` lowering for K3 and enum matches. This package addresses part of the medium-priority GIR optimization work in the Rattle-derived compiler section of Galerina's roadmap. The generator in \`host/solver.mjs\` is untrusted. The checker in \`src/dense_switch.fungi\` compiles to zero-import WASM and independently verifies every lowering.

K3 values are \`+1\` verified, \`0\` UNKNOWN withhold, and \`-1\` DENY. Every enforcement exit other than \`+1\` returns \`-1\`. Every result retains the runtime guard.

## Problem model

A problem contains \`tableBudget\` and \`switches\`.

- \`tableBudget\` is the total number of available dense table entries, from 0 to 64.
- \`switches\` contains 1 to 8 independent matches.
- Each match has \`kind\` (\`k3\` or \`enum\`), \`cases\`, \`fallback\`, \`targets\` and \`optimization\`.
- \`cases\` contains 1 to 32 distinct signed 32-bit keys, each with a \`target\` index.
- \`targets\` contains 1 to 32 terminal exits, each with a K3 \`verdict\` and a signed 32-bit \`value\`. UNKNOWN and DENY exits must have value 0.
- \`fallback\` is the required default target index. An enum default must be UNKNOWN or DENY. A K3 default must be DENY.
- A K3 match must declare all three keys, \`-1\`, \`0\` and \`+1\`, and each must lead to an exit with the same K3 verdict.
- \`optimization\` is \`+1\` when dense lowering is permitted, \`0\` when that evidence is unknown, and \`-1\` when dense lowering is forbidden.

## Certificates and lowering

The checker considers matches in input order. A match uses a dense table only when its optimization evidence is \`+1\`, it has at least 2 cases, the distance from its smallest to its largest key plus one is at most 32, and that table fits in the remaining budget. The table starts at the smallest key. Entries without a case go to the default target. All other matches retain ordered linear comparisons. A later, smaller table may still use a budget that was insufficient for an earlier match.

The certificate carries a SHA-256 binding to the complete problem and one lowered match per original match, including its terminal exits. The binding detects a mismatch; it does not authenticate the generator.

After verification, the host encodes the verified lowering as a standalone, zero-import WASM module. The report contains this module as hexadecimal text in \`wasm\` and its hash in \`wasmSha256\`. Each exported function \`switch0\`, \`switch1\`, and so on takes one signed 32-bit input and returns \`[verdict, value]\`. The host encoder is part of the trusted boundary; tests execute the emitted module against the original matches.

If a valid certificate uses no dense table, the result is UNKNOWN with exit \`-1\` and an advisory report of the retained linear matches. Invalid problems, invalid certificates, missing authorization and cancellation release no report.

## Use

\`\`\`js
import { checkDenseSwitch } from "./host/index.mjs";

const result = checkDenseSwitch({
  problem: {
    tableBudget: 3,
    switches: [{
      kind: "k3",
      cases: [{ key: 1, target: 0 }, { key: 0, target: 1 }, { key: -1, target: 2 }],
      fallback: 2,
      targets: [{ verdict: 1, value: 42 }, { verdict: 0, value: 0 }, { verdict: -1, value: 0 }],
      optimization: 1,
    }],
  },
  authorize: () => 1, // Replace with the caller's fresh authorization check.
});
\`\`\`

\`verifyDenseSwitchCertificate({ problem, certificate, authorize })\` checks a supplied certificate. Both functions accept an optional \`AbortSignal\` as \`signal\`. \`checkDenseSwitch\` also accepts an optional synchronous \`solve(problem, binding)\` function. Authorization is requested at the start and again before release, and the pinned policy artifacts are reloaded before release.

Run the local read-only command from this package directory:

\`\`\`text
node host/cli.mjs <problem.json>
\`\`\`

The command reads a UTF-8 JSON problem of at most 256 KiB and rejects duplicate JSON keys. It exits with 0 only when at least one match uses a dense table and the lowering is verified, 1 when the check is unknown or denied, and 2 for a usage or input-reading error.

## Limits

This is a standalone checker for bounded, caller-supplied matches. It emits a separate WASM module and is not wired into the compiler pipeline. Extracting matches from compiler GIR and integrating the lowering remain open.

## Verify

Run from this package directory:

\`\`\`text
node ../../../../galerina.mjs check src/dense_switch.fungi --strict-types --strict-governance
node wasm/build-wasm.mjs
node --test --test-concurrency=1 tests/dense-switch.test.mjs
\`\`\`

The build script compiles twice and compares the results with the committed artifacts. \`node wasm/build-wasm.mjs --write\` writes rebuilt artifacts; update the pins in \`host/index.mjs\` if they change. The tests include the passive mutation catalogue in \`src/dense_switch.fungi.mutations.json\`.
