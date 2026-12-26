# Next Fungi conversion work

## Scope and tools

Prioritise product decisions and runtime logic. Retain host I/O, build tooling,
platform adapters and verification shadows until their consumers can safely
switch. The existing selective conversion scope remains applicable.

Use the existing TypeScript-to-Fungi sandbox for supported candidates and its
inventory and verification commands. Its implementation is under
`scripts/lib/ts-to-fungi-sandbox/`. Use the Fungi compiler and the kernel twin
audit for source checks. The three cross-project helpers have distinct roles.

| Helper | Work it can do now | Evidence it cannot supply |
| --- | --- | --- |
| Galerina | Classify source, lower eligible symbols into sandbox candidates, verify receipts, compile `.fungi`, and compare against the source and retained kernel twins. | A sandbox candidate or passing source check does not prove a production consumer switch. |
| SLIDE and VOK | Independently re-derive and verify exact subjects on a selected physical profile, then provide owner-scoped execution or admission evidence where the current interface supports it. | A green Galerina test, a record-shaped receipt, or candidate digest does not recreate live authority. |
| Lyth-Weaver | Supply proof-work, eligibility, and measured experimental evidence for bounded candidates. | Experimental eligibility or a compute match cannot authorize production, hardware dispatch, or TypeScript retirement. |

The three sandbox stages are a separate mechanism. The classifier chooses a
supported symbol, the lowerer creates a candidate, and the evidence stage
checks it. These stages run inside Galerina and do not replace SLIDE/VOK or
Lyth-Weaver responsibilities.

## Immediate candidates

| Source | Disposition | Next check |
| --- | --- | --- |
| `galerina-core-sentinel-power/src/power-governor.ts` | Existing `src/self-hosted/power-governor.fungi` covers several scalar decisions. | Compare each exported behaviour and boundary, including unknown tier names and invalid numeric readings. Keep host and error handling until parity is proved. |
| `galerina-core-sentinel-power/src/thermal-envelope.ts` | Host validation retained for now. | Check finite floating-point ordering and `PowerFault` behaviour. The existing Fungi Boolean gate covers ordering only. Do not narrow accepted values silently. |
| `galerina-core-compute/src/scheduling/responsibilities.ts` | Candidate for symbol-level inspection of the closed membership predicates. | Check each string set and unknown input behaviour. Keep object inspection, frozen records and diagnostics in the host until the ABI is proved. Planning-only status remains unchanged. |
| `packages/fungi/core/compute-pacing/passive-supervisor.mjs` | Retain the host adapter. | Keep OS observation, timers and cancellation in the host. The new aggregate decision lives in `passive_dispatch_budget.fungi`. Verify real dispatch coverage separately. |

## Sequence

1. Record exact source and caller identities, supported profiles and existing
   twins. Classify each symbol as ready, check, repair, accepted or retained.
2. Inspect supported symbols with `node scripts/ts-to-fungi-sandbox.mjs inspect`.
   Use a sandbox output location and the command's required file and symbol
   arguments. Keep refusal receipts. The sandbox cannot switch consumers.
3. Compile candidates and compare distinguishing cases against the exact
   original, including invalid inputs, order and failure effects. Repair
   compiler defects independently of unrelated candidates.
4. Obtain physical profile evidence from SLIDE/VOK where required. Record
   Lyth evidence as non-authorizing. Switch consumers only with the relevant
   owner and runtime evidence. Retain TypeScript sources and shadows. Retirement requires explicit owner instruction.

This is a bounded plan for the named sources. It is not a repository-wide
inventory or a claim that the remaining TypeScript is convertible.

## Current inventory snapshot

`git ls-files 'packages-ts/**/*.ts'`, excluding declarations and test/spec paths,
returned 727 tracked files on 2026-12-23. The refreshed retirement graph reports
722 executable source `.ts` files, 31 same-stem `.fungi` twins, 152 compiler-core
files at fixpoint, 26 bootstrap-floor files, and 513 files in migration #38.
The counts use different scopes. The generated graph check now passes. Neither
the 727-file snapshot nor the executable-source count is a conversion
denominator.

| Package | Files | First action |
| --- | ---: | --- |
| `galerina-core-compiler` | 160 | Classify product compiler symbols separately from bootstrap and generated code. |
| `galerina-tower-citizen` | 46 | Check runtime consumers and existing Fungi twins. |
| `galerina-core-cli` | 44 | Separate user-facing behavior from build and command I/O. |
| `galerina-framework-app-kernel` | 41 | Inspect runtime exports and their host boundaries. |
| `galerina-core-compute` | 30 | Start with the four closed responsibility predicates listed above. |
| `galerina-core-reports` | 30 | Establish shipped consumers before translating reporting helpers. |

The Fungi compiler and kernel twin checks provide additional verification.
Run candidates through the actual consumer and profile checks before counting
a production conversion.

## Conversion discovery completed

The local code graph was refreshed at the current Galerina HEAD and its exact
status check passed. The sandbox inventory then classified 12,045 tracked
source symbols: 1,315 `SUPPORTED`, 10,726 `BLOCKED`, and 4 `MANUAL_REVIEW`.
These are symbol counts, not file counts. The largest blocker groups are
unsupported control flow or missing explicit types, public declaration-only
contracts, active object identity and mutation, and unresolved host calls.

The first ten discovery results are mostly scalar constants. Discovery also
reported 12 existing Fungi shadows and 13 source identity refusals before
selecting them. A focused source classification found that
`power-governor.ts` has no supported symbols, `thermal-envelope.ts` has no
supported symbols, and `responsibilities.ts` has one supported symbol,
`COMPUTE_AUDIT_SCHEMA_VERSION`, out of 26.

That schema constant was converted in the sandbox and passed compiler and
physical evidence checks. The signed receipt was re-verified as valid. It
records `consumerSwitched: false`, `typescriptRetired: false`, and
`productionAuthorityReleased: false`. This proves the current path can
translate a simple constant. It does not establish a useful runtime conversion
or a replacement for the blocked functions.

The inventory and discovery outputs are local under
`build/ts-to-fungi-sandbox/`. The candidate and receipt are under
`build/ts-to-fungi-sandbox/inspect-compute-schema-2026-12-23/`. Nothing from
these sandbox outputs was copied into a product package.

During inventory, the sandbox rejected valid tracked source below
`packages-ts/galerina-core-cli/src/build/` because its path guard treated every
`build` segment as generated output. The guard now requires a canonical
`packages-ts/<package>/src/` source path, rejects dependency and distribution
segments, and permits a real `src/build/` source directory. The converter test
also checks malformed UTF-8 directly instead of relying on this checkout to
contain an invalid source file. The complete sandbox test suite passes 52/52.

## Flow documentation and single-symbol check

Generated candidates identify the exact TypeScript source and symbol, retain a
non-authorizing warning, and include `// @cause` and `// @effect` comments.
The compiled `contract` carries the flow intent; `pure flow` declares no host
effects. These line comments do not enter the signed governance manifest. The
selected SLIDE profile currently accepts one contract clause and does not parse
`;;` annotations. Add governance annotations or explicit effect clauses only
after the exact selected profile supports and verifies them; never strip them
before physical verification. See `docs/language/fungi/02-contracts.md` and
`examples/foundations/comment-styles-example.fungi` for the language rules.

On 2026-12-23, the single-symbol check for
`responsibilities.ts#COMPUTE_AUDIT_SCHEMA_VERSION` passed Galerina compilation,
value comparison and independent SLIDE/VOK checks using synthetic passive
admission (`scripts/tests/ts-to-fungi-single-flow.test.mjs`). It proves only
that constant on the tested profile. Real CLI execution remains refused without
trusted hardware evidence. The source consumer was not switched and TypeScript
was not retired. The sandbox now uses the supervised public runtime entry;
its tests use explicitly synthetic admission.

## Three conversion helpers

Use the three available authoring helpers as a staged workflow. They are skills
for this work, not runtime plugins installed into the Galerina application.

| Helper | Apply it to | Required output |
| --- | --- | --- |
| `code-logic-workbench` | Establish graph-bound source, consumer and call-path scope; produce a bounded candidate workset. | Evidence-backed locators and a `READY`, `CHECK`, `REPAIR`, `ACCEPTED` or `RETAINED` classification. Its proposal never authorizes conversion. |
| `translating-typescript-to-fungi` | Preserve actual TypeScript behavior, effects, failure order, host boundaries and identity while evaluating each symbol. | A selective conversion or an exact semantic blocker; no token-by-token rewrite and no assumed parity. |
| `writing-fungi` | Author only candidates whose current syntax and semantics are compiler-proved. | Explicitly exited, typed `.fungi` source with compiler and differential evidence for its named stage. |

For each batch: graph/workset first, semantic classification second, Fungi
authoring third, then compiler and differential checks. Keep host adapters where
they own OS, filesystem, process, timers or device I/O. Such adapters still need
their embedded decision logic classified; calling a file an adapter does not
remove its logic from the conversion inventory. A passing candidate remains
separate from semantic execution, SLIDE/VOK evidence, production cutover and
TypeScript retirement.

## What is ready now

| Action | State | Safe next step |
| --- | --- | --- |
| Use the three conversion helpers | Ready. `code-logic-workbench`, `translating-typescript-to-fungi`, and `writing-fungi` are authoring/review skills, not runtime plugins. | Apply them in that order to a fresh, graph-bound workset. |
| Convert the previously selected schema constant | Already demonstrated in the sandbox; receipt explicitly says no consumer switch, retirement or production authority. | Keep it as pipeline evidence; do not count it as production conversion. |
| Select a real runtime candidate | Not ready from the current named examples. The reviewed power/thermal files classify no supported symbols, and the compute example supports only a schema constant. | Refresh the exact-head graph and consumer paths, then select a supported pure decision with a real caller. |
| Author and verify a selected candidate | Ready only after source identity, caller, types and failure behavior are bound. | Produce `.fungi`, compile it, and differential-check boundaries and exits against the exact source. |
| Replace a TypeScript consumer or retire its source | Not established by sandbox evidence. | Require a separately proven runtime boundary, SLIDE/VOK evidence where applicable, and no remaining callers or fallback. |

The package-root compiler `run()` now uses a terminable worker under the pinned
Fungi K3 policy; `serve()` routes each user flow through that public entry. The
normal compiler and WASM package roots withhold direct interpreter execution,
raw WASM invocation and host-instantiation functions. A repository-only test
harness keeps semantic tests explicit about those lower-level calls. The
governed CLI worker calls `runCore()` directly only inside its own already
supervised worker, and package export maps restrict installed callers to the
reviewed entry surfaces. `core-command.ts` starts every compiler child command
inside a renewable CPU session. These host integrations are not Fungi conversion
candidates: the `.fungi` modules own decisions, while host adapters own workers,
processes, OS observation and cancellation. The public runtime explicitly
refuses caller-supplied crypto callbacks because arbitrary functions cannot be
cloned or preempted safely. Attestation signing keys stay in the host and are
used after worker execution under a bounded CPU slice. Remaining work includes
qualifying a real CPU evidence provider, supervising or bounding serve
preflight/listener startup, proving machine-wide thread accounting, and
connecting Lyth production scheduling without altering SLIDE/VOK authority.

The immediate conversion order is: (1) the supported scalar constant already
demonstrated by the sandbox; (2) independent closed pure predicates when a fresh
consumer-bound graph shows real use; (3) larger pure product/compiler logic
after the relevant type, control-flow and effect blockers are resolved; (4)
host and orchestration code only when Galerina has a proved boundary for its
effects. Current discovery makes `responsibilities.ts` the only named candidate
with a supported symbol. `power-governor.ts` and `thermal-envelope.ts` remain
blocked at the current classifier profile. The compiler worker and CLI process
gaps in passive hardware coverage are host boundaries and must first be
classified against their actual dispatch purpose; moving their OS/process
behavior into `.fungi` would not be a valid shortcut.

### Right-now workset after passive core changes

1. Keep hardware decisions in `packages/fungi/core/compute-pacing/` and the
   `.fungi` policy; preserve sensor reads, timers, workers, process control and
   device access in bounded host adapters.
2. Refresh the exact-head caller graph before each candidate batch. From the
   existing named examples, only `COMPUTE_AUDIT_SCHEMA_VERSION` is supported;
   it has no production consumer switch. There is not yet a behavior-bearing
   source in the named examples that is ready for a production conversion.
3. Apply `code-logic-workbench`, then `translating-typescript-to-fungi`, then
   `writing-fungi` only to a new graph-bound candidate set. They are authoring
   skills, not production Galerina plugins. The sandbox's own classify/lower/
   evidence steps are separate and cannot stand in for SLIDE/VOK or Lyth.
4. For each candidate, preserve exact inputs, exits, UNKNOWN behavior, effects
   and failure order; compile the `.fungi`, run discriminating differential
   cases, then prove its real consumer and authority path before switching.
5. Do not count the 727-file snapshot, the 1,315 supported symbols, or the
   existing schema constant as a migration percentage. First build candidate
   batches with callers and lifecycle ownership; host-only effects and
   declaration/bootstrap files need their own disposition.

## 2026-12-26 status update

Since this plan was written, `main` gained core-compiler Slices 1–8 (through `3c02f72be`), the `.fungi` v2 + GIR v2 joint specification (`afe9f07a4`), Slices V2-1 to V2-5 (`bc0aeb13f` to `1b43477b3`), the automated mutation-testing module (`1cc60203b`) and Stage 0 Decision 3 `@galerina/fungi-schemas` (`6e8c7031b`, 27/27 tracked `.d.ts` files covered). TypeScript sources and shadows remain in place. Deleting the 27 tracked `.d.ts` files and retiring `packages-ts/` await explicit owner instruction.

R&D follow-ups relevant to conversion, from the ZTF-Knowledge-Bases 2026-12-26 combined report (`95754d4a8`):

- RD-3981: deterministic property-based checks beside `packages/fungi/core/mutation-testing/`. Reproduced in Slice 5 (`6a826f448`): `packages/fungi/core/mutation-testing/src/property-testing.fungi` `9` flows, `property_testing.wasm` `1,334` B, `0` imports, `20/20` sequential tests ×2, `30/30` mutation kills.
- AutoPrize numerical-error prediction and formal verification: reject unsafe `.fungi` v2 / GIR v2 numeric schedules before benchmarking. Reproduced in Slice 6 (`7b5ae719a`): `packages/fungi/core/core-compiler/src/compiler_autoprize_policy.fungi` `40` flows, `compiler_autoprize_policy.wasm` `3,957` B, `0` imports, `54/54` sequential `core-compiler` tests ×2, `37/37` mutation kills; related R&D: RD-1119, RD-1122, RD-1126, RD-3998.
- FrontierOR OptArgus and algorithm-configuration pitfalls: modelling-error detection and benchmark anti-overfitting controls for parity and benchmark claims. Reproduced in Slice 7 (`8fa83d6ef`): `packages/fungi/core/core-compiler/src/compiler_optargus_policy.fungi` `22` flows, `compiler_optargus_policy.wasm` `2,564` B, `0` imports, `68/68` sequential `core-compiler` tests ×2, `40/40` mutation kills; source checklists arXiv 2605.11738 and arXiv 1705.06058.

Memory-side R&D slices committed on `main`: Slice 1 (`1b8bb9b7d`) RD-3976 and RD-3979, Slice 2 (`c4d7de3c1`) RD-3978 and RD-3980, Slice 3 (`b50ed5540`) RD-3986, Slice 4 (`292e2bd41`) RD-3977, and Slice 5 (`6a826f448`) RD-3981. TypeScript sources and shadows remain in place.

Slices 8–9 committed on `main`: Slice 8 (`baa1474e1`) AutoPrize and OptArgus admission wired into `packages/fungi/core/core-compiler/host/pipeline.mjs` (`runCompilerAdmission`, `runCompilerBenchmark`, `releaseCompilerClaim`), bound to the same source and artifact hashes. `packages/fungi/core/core-compiler/src/compiler_admission_policy.fungi` `6` flows, `compiler_admission_policy.wasm` `411` B, `0` imports, `77/77` sequential `core-compiler` tests ×2, `37/37` Slice 8 mutation kills. Slice 9 (`f74140012`) RD-3579 final authority gate enforced by `packages/fungi/memory/host/governed-memory.mjs` (`canAccessWithAclK3`, `accessWithAcl`) and `packages/fungi/memory/host/phase3-custody-gates.mjs` (`evaluateProtectedInputWithAclRD3579`), with fresh policy verification on every call. `packages/fungi/memory/src/k3-acl-final-authority.fungi` `4` flows, `k3_acl_final_authority.wasm` `467` B, `0` imports, `113/113` sequential related tests ×2, `53/53` mutation kills (26 policy, 27 host).
