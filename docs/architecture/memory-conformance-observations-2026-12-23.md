# Memory conformance observations — 23 December 2026

The requirement-by-requirement status is in the
[memory completion evidence register](memory-goal-evidence-register.md).

This is bounded local evidence for the memory completion plan. It does not close the plan, authorize deployment, or change Step Z.

## M08, M18 and M19 retention profile

The existing synthetic `retention-profile.mjs --capacity` completed successfully with Node's explicit GC enabled. It settled 4,095 tickets, abandoned one additional ticket and checked four subsequent epochs. The retained identity count remained 4,096. Each later request was withheld with memory DENY, while the unresolved 4,096-byte charge remained quarantined.

The 100 sampled rows reported RSS 57,946,112–82,132,992 bytes, heapUsed 5,990,192–6,843,336 bytes and disk 45,188–192,644 bytes. These are observations from one Windows process. They include runtime overhead and do not establish a physical memory ceiling, erasure or cross-process accounting. The profile uses synthetic data and observations after explicit GC.

## Other focused checks

- Galerina K3 derived operations, checked wire, window, overrun, class evidence, charge history and budget tests passed 83/83.
- SLIDE selected Int64 compatibility and adapter tests passed 71/71. Explicit exit, cleanup and scheduling tests passed 27/27. Selected cross-repository prerequisite and parity tests exited successfully.
- Lyth-Weaver typecheck passed. The selected scalar, strand and capability checks and their planted-error controls passed in the preceding conformance review.

## Interpretation

The lifecycle policy uses internal ALLOW=1, UNKNOWN=0, DENY=-1. Wire UNKNOWN=-128 and the withholding exit -1 are distinct conventions. A successful prerequisite check does not establish full parity.

Remaining work includes production caller migration, full cross-profile identity and lifetime evidence, physical and platform measurements, independent exact-subject SLIDE/VOK admission, and owner decisions. Coordinated rollback and independent epoch authority remain deferred. Preserve existing failed and skipped evidence.

The local execution logs are retained with the research receipts under the M08 capacity profile and focused test names. The repository had pre-existing working-tree changes during testing. No release or clean-commit claim is made.

## Mixed retention and retained-reference control

The standalone synthetic `mixed-retention.mjs` completed with exit 0. It issued 4,096 tickets over 32 rounds, retained 32 quarantined allocations totalling 229,376 charged bytes, and checked four further epochs at capacity. The 100 process samples reported RSS 58,363,904–103,583,744 bytes, heapUsed 5,992,640–6,888,256 bytes and disk 45,188–209,028 bytes. These figures include the test process and database. They do not establish a physical allocation bound.

The `--retain` control exited -1 with `M08 evidence UNKNOWN` after the first dropped-reference sample still reported one live reference. This is the expected refusal for that control. The successful run and incomplete control logs are retained as `mixed-retention.log` and `mixed-retention-control.log` in the conformance receipts. The latter contains stdout only. The refusal was observed on stderr. Garbage collection observations do not establish erasure or authorize a refund.

The standalone `packages/fungi/memory/tests/owner/mixed-retention-report.mjs` summarises a complete profile by stage. Run it with `node` and the log path. It checks the expected sample sequence and completion marker, and refuses incomplete or reordered recordings. Its tests passed 2/2, and the retained-reference log was rejected. The generated `mixed-retention-summary.json` is stored with the receipts. This host-side reporting tool does not participate in production admission.

## Typed Verdict execution

`golden-verdict-execution.test.mjs` compiles golden 004 directly and invokes its WebAssembly export. All three arms and both Boolean parameters were exercised. The emitted typed Verdict ABI accepts −1, −128 and +1. Raw zero and the tested unlisted values trap. This ABI differs from the internal integer K3 convention used by the lifecycle policy. The golden example deliberately withholds on every path. This test proves execution of that example only. It does not establish the complete compiler-wide exit rule.

`golden-control-execution.test.mjs` also executes both Boolean exits and the bounded-loop example at negative, zero and positive limits. The governed CLI executes golden 003 for both listed modes and the named `MODE` fallback. These are example-level checks, with a 15-second subprocess deadline for each CLI invocation. Together with the typed Verdict and retention-report tests, 6/6 focused tests passed.

## Checked interval operations

`packages/fungi/core/k3-widths/src/checked-interval.fungi` adds standalone inclusive interval width, containment and overlap checks for signed 8-, 16- and 32-bit ranges carried by Int. Unsupported widths remain UNKNOWN unless an independently invalid interval or comparison proves refusal. The operations do not narrow values or perform stores. The strict source check passed and the three focused tests compared compiled results with a BigInt reference, including signed boundaries and unsupported widths. Native width enforcement, consumer integration and cross-repository qualification remain open.

## SLIDE compatibility and signed remainder

The complete `v2c-galerina-conformance.test.mjs` and `v2d-reference-validator.test.mjs` files passed 12/12 on the current checkouts. The selected Int64 bundle, execution parity, boundary and Galerina integration files passed with them, 77/77 overall. The receipt is `slide-compatibility-and-int64.log` in the conformance receipts. These passing results include an explicit hold test, so they do not establish full #06 semantic parity.

`tests/galerina-checked-int64.test.mjs` records a remaining difference for signed remainder at Int64 minimum divided by −1. Galerina's governed execution and WebAssembly return 0. SLIDE V2-C and V2-F report OVERFLOW, exit −1 and release no value. The test deliberately preserves the hold. Resolution needs a shared remainder contract and corresponding implementation review before #06 sign-off. The earlier authorization for three Fungi runtime files does not cover changing SLIDE's JavaScript execution implementation.

The selected SLIDE linear-memory bounds, division/remainder parity and cross-repository prerequisite tests also passed 58/58. Their receipt is `slide-memory-parity.log`. The prerequisite check explicitly releases no authority. These checks cover selected cases and do not close the full M01–M20 or #13 cross-repository requirements.

The ordinary Lyth-Weaver KAT runner completed 30 suites and 1,239 checks with zero reported failures. `lyth-full-kat.log` contains its output. This is the local KAT baseline. It does not establish whole-request memory ownership, P4 approval or cross-repository admission.

## Lowered loop progress

The strict-exit checker now requires the emitted fuel counter to be a declared i32 local with exactly one write. The Fungi `exitFuelProgress` policy checks the observed increment and ceiling after the checker identifies the canonical counter and guard. The two new focused tests cover the supported counter and altered lowered loop forms. The strict golden loop check passed. This proves the supported emitted loop shape only. External calls, worker waits and cleanup still need independent termination evidence.

## Golden manifest review

`scripts/fungi-golden-probe.mjs --check` refused the saved manifest. A fresh build produced 11 checked examples, eight executed examples and 11 execution vectors. Comparing saved and current manifests found three changed fields: the probe-runner digest, runtime-closure file count (375 to 320) and runtime-closure digest. Example evidence and execution results were unchanged. The comparison copy is `fungi-golden-current.json` in the conformance receipts.

The runner changed in a committed help-handling change. The closure includes the current `galerina.mjs`, compiler `dist` files and governance files. Compiler `dist` files are untracked and the saved manifest has no per-file closure inventory. The count difference cannot be attributed precisely from that manifest alone. Local checker edits also change the closure digest. The historical manifest was left intact pending review of the build and closure differences.

An isolated compiler build with output directed to the conformance receipts exited 2. The separate no-emit typecheck also exited 2 with 13 diagnostics in cli.ts, involving missing Node declarations and resulting implicit parameter types. See compiler-typecheck.log. The emitted isolated files were not used as verification artifacts. No TypeScript source or installed compiler output was changed. A successful reproducible build remains necessary before replacing the saved closure fingerprint.

The isolated compiler build was subsequently repeated successfully using a separate configuration that points to the installed Lyth Node type declarations (22.20.1) and excludes the compiler's globals.d.ts shim. Both runs emitted 320 files with zero byte differences. The emitted files also matched their corresponding installed files byte for byte. Five installed files had no counterpart in the isolated output: build-evidence.json, flow-kinds.d.ts, flow-kinds.js, hallmark-non-authorities.json and .myco/index.json. This comparison does not establish when or why those files entered the installed directory. The default typecheck still fails with its original configuration. The alternative build provides limited reproducibility evidence and does not authorize refreshing the historical manifest.

## Complete local owner test set

The current worktree passed 208/208 tests across the 20
`packages/fungi/memory/tests/owner/*.test.mjs` files with no skips.
`all-owner-tests-current.log` retains the output in the conformance receipts.
The suite includes synthetic refusal, restart and ownership cases. It does not
establish independent hardware admission or authorize the deferred recovery
work.

## Local call depth

The strict source checker now propagates the longest local call chain in
topological order and applies a 256-frame Fungi policy. The boundary tests
accept 256 frames, refuse 257 and reject a cycle. This source check does not
prove total work, external-call termination or lowered call-target parity.

## Local source work bound

The strict checker now counts conservative local source visits across
repeated calls and loop regions, with saturating arithmetic and a Fungi
policy limit of 1,000,000,000. Tests cover repeated calls, nested loops,
calls inside loops and the policy boundary. The strict regression set
passed 19/19 after these additions. The owner-budget source and golden
bounded-loop example also passed strict checking. This measure excludes
external work and is conditional on separately verified lowering fuel.

## Strict memory route conformance

The initial strict check passed 29 of 32 memory source files. The route and
kernel each contained three nested, side-effect-free integer comparisons with
a shared refusal. They now use an equivalent short-circuit conjunction.
Both files pass strict checking. The release-commit-point file still fails
the explicit-exit rule and was left unchanged.

The route test suite initially exposed a line-ending mismatch and then the
expected historical body-pin mismatch. The line endings were restored to LF.
The new strict-condition-equivalence test reconstructs the old nested bodies
and checks their original reviewed hashes before comparing the new pins.
The updated clash table retains the same bound unit for each flow.
The complete route, kernel, end-to-end and rewrite regression run passed
175/175 with no skips. See `strict-memory-route-reviewed.log`.
The linked owner policy still reproduces its existing pinned bytes.
This is functional conformance evidence for the changed conditions. It does
not establish independent release admission or resolve deferred recovery.

## Release guard strict rewrite

The previously failing release-commit-point source now passes strict checking.
Only the release guard's nested comparisons were combined. The coordinated
rollback and epoch-authority design remains deferred and unchanged.

The new linked owner policy is 9,003 bytes, SHA-256
`da713c8ce59a4affcabee51e1182df126ca8d839c392ed6a92912a364a42b92d`.
The equivalence test reconstructs the old linked source and reproduces the
previous 8,973-byte policy digest
`e78dd7a6eba9e0faf04ff118543785c42b3c3bdc4a3b84e81e7085ed33619da4`.
It compares one million combinations of representative integer values.
The guard only compares these inputs with fixed small constants, so the
samples include each relevant equality class and multiple other values.
The host pin and local artifact were updated together.

All 32 memory Fungi files passed strict checking. The owner suite passed
209/209. The release-commit-point suite initially failed one mutation fixture
because its old source pattern no longer existed. The fixture now mutates the
same decision in the new syntax. The rerun passed 82/82. Logs are retained
in the conformance receipts. No deployment or Step Z approval follows.

## Source-work correction and SLIDE strict checks

The earlier 1,000,000,000-visit ceiling was an arbitrary compiler limit.
It rejected the three SLIDE runtime sources. The current checker instead
bounds the representation of the conservative source-visit estimate to
8,192 bits. It refuses overflow of that proof representation. This is
not a practical runtime budget. Each loop uses the standalone fuel
upper bound, subject to separate lowering verification. External work
is excluded.

The three SLIDE runtime sources still fail strict checking for other
reasons. The logs in `slide-strict-current.log` report unresolved branch
exits, match arms, typed refusal calls and a Verdict arm in each file.
No strict clearance is claimed for those sources. The strict checker
regression suite passed 16/16 after the representation change.

## SLIDE comparison refactor verification

The three authorized self-hosted V2-A, V2-C and V2-D Fungi runtimes now
use explicit-return pure functions for the greater-than-or-equal encoding.
V2-A also uses an explicit-return function for selecting the Boolean edge.
The existing SLIDE V2-C/V2-D conformance suites passed 12/12 after the change.
Receipt: D:\memory-research\24-conformance-receipts\slide-comparison-refactor.log.

Strict governance remains incomplete for these standalone source files.
The current exit diagnostics are V2-A ARM 12, AUTH 7, FALSE 8, TRUE 2,
V2-C ARM 12, AUTH 4, FALSE 19, TRUE 5, and V2-D ARM 15, AUTH 5,
FALSE 25, TRUE 7. Standalone checks also lack the imported type context.
These counts describe diagnostics, not independent defects. Existing
instruction loops and refusal helpers require further explicit-exit analysis.
The compatibility result does not establish strict governance completion.

## Verification-only worker separation

The production owner host no longer loads or launches the Rust worker.
A properly authorised request without a qualified production backend returns
PLATFORM with cleanup PENDING. Its reservation remains unissued and can be
cancelled once. No memory backing or wipe is claimed.

The isolated test-copy transport in tests/owner/simulated-dispatch.mjs
exercises the receipt and failure transitions with synthetic results.
The Rust worker remains available for independent verification. Production
dispatch requires a separately qualified implementation and evidence.
The full owner suite passed 210/210 after the separation. See
D:\memory-research\24-conformance-receipts\verification-only-worker-owner-final.log.
This does not close the platform admission or cross-repository obligations.

## Checked Int64 remainder admission

The standalone Fungi `signedRemainder64Admission` checks the same two
exceptional operands as the checked SLIDE profile. It constructs the signed
minimum using representable Int64 intermediates. Strict source and lowering
checks passed. The compiled gate was compared with V2-C and V2-F on 100
boundary pairs, including zero divisors and MIN/-1.

This is a proposed checked-route gate. The original unguarded Galerina
remainder still returns zero for MIN/-1. No change to language arithmetic or
SLIDE execution has been made. The existing #06 hold remains until the gate
is bound to the actual route and the independent parity test verifies it.

## Signed 64-bit word conversion

The standalone Fungi word adapter accepts two signed 32-bit lanes carried
in Int64 and refuses either out-of-range lane before joining. Its inverse
splits an Int64 into signed high and low lanes. Both use exact Int64
arithmetic and preserve two's-complement representation.

Strict source and lowering checks passed. Boundary pairs were compared with
BigInt and both SLIDE Int64 executors. The split/join round trip also covered
1,013 boundary and deterministic generated values. Invalid lanes were tested
on each side. The adapter is not yet bound into the production foreign
boundary or CLI, so their conversion obligations remain open.

## V2-A explicit instruction outcomes

The authorised V2-A Fungi runtime now represents callee and entry instruction
outcomes explicitly. Focused tests cover successful execution, overflow,
malformed instructions, budget boundaries and entry parameter/comparison
binding. All 3 focused tests passed. SLIDE V2-C/D compatibility passed 12/12
after the entry change, as recorded in the external conformance receipts.

This evidence does not establish full strict governance compliance for the
complete runtime. Remaining diagnostics require separate review. No wider
TypeScript source changes or production release authority are claimed.

## Signed interval checks

The standalone checked-interval Fungi module validates inclusive signed 8-,
16- and 32-bit intervals. Unsupported widths return UNKNOWN, and reversed or
out-of-range intervals return DENY. Containment and overlap preserve denial
precedence. Strict type and governance checks passed with zero diagnostics.
The combined runtime check passed 17/17, including independent integer
reference comparisons and deterministic compilation. These checks remain
standalone until the relevant consumer is explicitly integrated.

## Owner-issued generation transition and current cross-repository checks

The linked Galerina Fungi owner policy now calculates the next generation
from the checked owner, allocation, generation and evidence. The host
publishes that value only after a successful reservation. A terminal or
mismatched generation cannot produce a next handle. Initial identity and
epoch issuance still depend on the external owner. Cross-repository
adoption and production qualification remain open.

The regenerated owner policy is 9,096 bytes, SHA-256
e8ec1bccd07cd034f9afdeec074ff8a06d6781d48fed07cdfe929b3c89c2179b.
The complete owner suite passed 211/211 after updating the pin and preserving
the historical release-guard comparison against its previous policy.
The first run failed two old pin assertions. Both failures remain recorded in
owner-generation-full.log. The successful run is owner-generation-full-final.log
in D:\memory-research\24-conformance-receipts.

SLIDE passed 12/12 V2-C/D compatibility checks and 59/59 focused memory,
lease and Int64 tests. Lyth K3, strand and scalar-route checks passed,
including each sabotage control. The corresponding logs are in the same
receipt directory. These runs do not demonstrate a common physical allocator,
complete M01–M20 parity, or release authority.

## Governed ledger transitions

The linked owner policy now lists the permitted ledger transitions. A
transition to quarantine retains the charge even with incomplete evidence.
Dispatch and release require positive proof. The host also checks the
stored identity and source state in its conditional update. The production
cancellation path checks the unissued refund policy before requesting release.
The dispatch and completion transitions are exercised only in the isolated
verification simulation. They do not qualify a production backend.

The owner policy is 9,321 bytes, SHA-256
8446c73eec119119c43d37627c1f68e8e8148e5d61e5a70697422589d288dd6d.
The transition table was checked against 480 boundary combinations.
The full owner suite passed 212/212 in owner-transition-full-final.log.
The earlier run had one outdated mutation anchor. It was corrected and
the complete suite rerun. Both logs are retained in
D:\memory-research\24-conformance-receipts.

## Whole-request resource policy

The new standalone request-memory Fungi gate covers retained bytes, snapshots,
proofs, active workers and results. It requires complete and disjoint measured
evidence and checks each component against the remaining ceiling before
subtraction. Strict checks passed and the compiled gate matched a BigInt
reference for 200,000 boundary combinations.

This is a policy component for W08. It is not yet bound to independently
measured Lyth worker, snapshot and result ownership. No production grant or
physical memory guarantee follows from the numeric check.

## Current mixed-retention observation

The synthetic owner profile completed 4,096 issued handles over 32 epochs,
with 32 quarantines and 229,376 bytes still charged at the final ceiling.
The report admitted all 100 expected observation rows. See
D:\memory-research\24-conformance-receipts\mixed-retention-current.log
and mixed-retention-current-summary.json. The profile measures process and
disk usage and verifies the ledger rows. It does not establish indefinite
retention bounds, physical erasure, or production worker custody.

## Logical reservation integration

The owner debit now applies reservationMemoryK3 after the existing chunk
check. The whole-request policy shares the same bounded subtraction.
This verifies logical capacity only. Physical worker, snapshot, proof and
result measurements remain unbound and require independent evidence.

The rebuilt owner budget is 2,383 bytes, SHA-256
fdca8d2ebbc1693ae348b2fc1d8995f84c035359fd0a49f60e28af766373cf25.
The complete owner suite and request-memory tests passed 214/214 in
owner-reservation-final.log under D:\memory-research\24-conformance-receipts.
The byte-bound negative control verifies each guard independently and
checks that weakening both changes the verdict. Release readiness remains
unproven.

## Cross-repository K3 and bounds comparison

The explicit cross-repository test compares the current Galerina Fungi
lifecycle gate, SLIDE canonical wire decoder and operators, and Lyth canonical
decoder and bitplane operators. All 256 byte values, all nine K3 pairs and
the 140 shared signed-Int32 aligned-page range cases passed. A recompiled
in-memory conjunction mutation was detected. The shared range comparison
excludes unsigned values above Int32 and memory64.

Run
ode --test packages/fungi/memory/tests/cross-repository-k3.test.mjs
with sibling SLIDE and lyth-weaver checkouts. The receipt is
D:\memory-research\24-conformance-receipts\cross-repository-k3-current.log.
SLIDE HEAD 5488f3f85242a7c5eda9cc91a3c11902199c2805,
Lyth HEAD 1a2e659cb213917b052fe4c4b5b88d0ee580bad1.
This verifies the named shared boundary only. It does not establish
M01–M20 cross-repository lifecycle closure, actual copy custody, or release.

## Lifecycle evidence reconciliation

The M numbers below follow the local Galerina mapping in
[memory ownership](memory-completion-post-mr30-2026-12-21.md#local-lifecycle-mapping).
They are working mappings, not proof of identical external requirements.
The SLIDE references are reference-fixture observations. Lyth references
are bounded laboratory observations from MEMORY-PROOF-2026-12-22.md and the
scalar/rope tests. A dash means no equivalent independent observation
has been established for this row.

| Local obligation | SLIDE observation | Lyth observation | Remaining qualification |
| --- | --- | --- | --- |
| M01 cleanup | v2d-explicit-exits uncertain cleanup | isolated rope termination | Actual owned allocation cleanup |
| M02 live ownership | lease identity recheck | scalar pending identity | Shared issuer |
| M03 generation | lease identity and reuse | scalar generation binding | Shared generation authority |
| M04 wipe order | M05 local consumer readback | W08 worker exit | Physical wipe and readback |
| M05 copies | v2d-lease-evidence consumer copy | W08 copy custody limitation | Unobserved copies |
| M06 stale identity | lease reuse refusal | scalar changed input refusal | All legacy routes |
| M07 stuck bytes | worker fault quarantine | rope unproved termination | Persistent charge |
| M08 retention | consumed handles under repeated refusal | W08 pool ceiling | Long-run physical retention |
| M09 exclusive lease | simultaneous final-page requests | pending scalar limit | Shared concurrent owner |
| M10 expiry | lease deadline | scalar deadline | Trusted clock across owners |
| M11 cancellation | worker fault and cancellation | rope cancellation | Independent stop proof |
| M12 restart | unproved worker quarantine | unproved termination | Restart authority deferred |
| M13 reset | — | — | Reset with live aliases |
| M14 erase | local consumer readback | — | All physical copies |
| M15 alias | consumer-owned copy survives wipe | — | Alias lifetime enforcement |
| M16 epoch | lease identity recheck | scalar process identity | Independent epoch authority deferred |
| M17 allocation | lease identity recheck | scalar slot binding | Shared allocation issuer |
| M18 consumed | repeated consumed handles | — | Long-run shared history |
| M19 quarantine | worker fault quarantine | rope charged on uncertainty | Cross-process accounting |
| M20 complete evidence | missing cleanup suppresses result | scalar fresh verification | Full evidence across every route |

This inventory leaves the lifecycle programme open. A related fixture
observation is not a conformance verdict for the complete obligation.

Fresh cross-repository execution passed 31/31 selected SLIDE tests, including
compatibility and lease/exit checks. Lyth K3, strand, scalar and capability
runners each exited successfully. Logs are in
D:\memory-research\24-conformance-receipts under slide-cross-current and
lyth-{k3,strand,scalar,capability}-cross-current. These are reference tests,
with no physical custody or release qualification.

## Scalar reference snapshot recheck

The Galerina cross-repository verification driver now takes owned copies of
source, checked artifact and resource ceiling before awaiting the reference
route. It rechecks the live inputs after the route and after Lyth binding.
A changed input closes the review without a positive result. Three synthetic
mutations during the first wait were refused, and each unissued reservation
was cancelled. The fresh run made six route calls and retained the existing
65,536-byte quarantine. See scalar-snapshot-current.log in the conformance
receipts. This is reference-only evidence and does not qualify a production
backend. Observations cannot detect a change reversed between checks.

The strict source sweep checked all 32 memory source files and five selected
core policies, with zero failures.

## Current full focused run

The combined strict-exit, lifecycle, checked-width, cross-repository and owner
test run passed 303/303 with zero skips. See memory-full-current.log in the
conformance receipts. This covers the selected local suite and its stated
reference profiles. It does not establish production backend qualification,
all legacy caller migration, or the deferred independent recovery authority.

## Whole-request mutation observations

The standalone request-memory policy now has eight compiled behavioral mutation
checks in scripts/tests/fungi-request-memory-mutations.test.mjs. All eight
predicted faults were detected, covering denial precedence, incomplete evidence,
negative evidence and exact capacity boundaries. The application verifier also
passed its six existing checks in the same invocation, for 7/7 tests total.

The first attempt was withheld because the Windows process-warden receipt did
not match its build. Rebuilding the verification tool with
node scripts/build-process-warden.mjs restored the verified boundary. No
production memory qualification follows from these synthetic logical checks.

## Workspace-wide test attempt

The unscoped runner refused inherited Git environment overrides. A second
invocation removed those overrides from its child environment only. It reached
multiple unrelated package failures and was stopped by the 120-second
invocation limit before completing. The workspace-wide result remains UNKNOWN.
The focused memory and mutation results above do not establish a clean
workspace-wide result.

## Owner suite revalidation

The current owner suite passed 212/212 with no skips. The complete output is in
D:\memory-research\24-conformance-receipts\owner-current-final.log. The
controller loads eight pinned modules, including the recovery evidence module.
The host documentation now lists all eight. These local tests do not qualify
physical memory custody or authorize the deferred recovery design.

## Linked page and whole-request parity

The new owner/request-budget-parity test compares the shipped page-debit
policy with whole-request accounting and an exact BigInt reference across
210 boundary combinations. It verifies the compiled bytes against the stored
module first. The full owner suite now passes 213/213 with no skips.
See D:\memory-research\24-conformance-receipts\owner-page-parity-final.log.
This covers logical charges for one measured mapping. It does not measure
physical memory or establish completeness of all request components.

## Consumed-handle and quarantine admission

The lifecycle admission test now exercises consumed-handle and quarantine
verdicts independently alongside class, completeness and cancellation flags.
It compares 16,384 boundary combinations with the reference composition.
Two additional compiled mutations omit each verdict in turn and are detected.
The lifecycle suite passed 54/54 with no skips. See
D:\memory-research\24-conformance-receipts\lifecycle-consumed-quarantine.log.
This verifies the logical admission composition, including malformed trits.
It does not establish physical retention or complete caller adoption.

The same suite now checks M18 and M19 directly across 512 boundary triples
each, including signed extremes and missing evidence.

## Named lifecycle predicate coverage

The lifecycle suite now calls each named M01–M20 export directly against an
independent reference over 71,460 boundary vectors. The vectors include
signed extremes, malformed evidence and the terminal generation boundary.
This verifies the local predicate assignments in the lifecycle mapping.
It does not establish that every external caller implements those obligations
or that physical cleanup occurred. The run passed 59/59 with no skips,
including 39 compiled mutation checks. See
D:\memory-research\24-conformance-receipts\lifecycle-all-obligations.log.

Four additional compiled controls cover the terminal generation, equal wipe
and release ticks, and exact consumed-handle and quarantine limits.

## Cross-repository resource ceiling

The cross-repository test now encodes and decodes the Lyth workload ceiling,
binds its byte limit to the Galerina whole-request policy, and compares the
same disjoint range to SLIDE linear-memory bounds. All 3,072 synthetic
combinations agreed with exact integer arithmetic. A changed but valid
ceiling has a different digest, and malformed or duplicate resource rows
refuse. The focused suite passed 6/6 with no skips. See
D:\memory-research\24-conformance-receipts\cross-repository-budget.log.

The comparison uses aligned, signed-Int32-sized logical ranges. Lyth supplies
the encoded ceiling, not an independent physical memory measurement.
This does not establish whole-request physical custody or production admission.

## Journal host I/O outcomes

The owner now translates synchronous host I/O failures at the Node boundary.
Creation, read, append, sync, verification and close have explicit refusal
outcomes. The diagnostic journal verifier returns false on refusal.
The host boundary uses exception translation solely for synchronous Node APIs.
Governed Fungi has no exception handling.

Isolated tests injected write, sync and close failures and checked missing
creation paths. The full owner suite passed 215/215 with no skips.
See D:\memory-research\24-conformance-receipts\owner-io-final.log.
Other host initialization and database paths remain to be qualified.


## Control bootstrap I/O outcomes

Control loading now withholds admission on failed path observation, open, descriptor observation, read or close. An opened descriptor is closed after failed descriptor observation or read. A failed close still withholds admission. Five isolated fault injections check that no ledger or journal is provisioned. The full owner suite passed 220/220 with no skips. See D:\memory-research\24-conformance-receipts\owner-bootstrap-io.log. Database initialization and transaction failure paths remain unqualified.


## Ledger host failures

Ledger startup translates host failures into an inactive port and attempts to close any opened SQLite connection. Partially provisioned files remain for inspection. An exception during a public ledger operation fences the session and withholds subsequent operations. Closing remains available. No failed operation is retried or reported as successful.

Tests cover an unavailable parent directory, an injected failure after opening the database, and a failed observation. The full owner suite passed 223/223 with no skips. See D:\memory-research\24-conformance-receipts\owner-ledger-io-final.log. This boundary translates synchronous exceptions, including unexpected host programming errors, into refusal. Independent physical custody and coordinated rollback remain unqualified.


## Owner registration at provisioning

The host now requires a registered ledger with the matching current epoch before opening an owner journal. Invalid identities, missing or foreign ports and mismatched epochs return a blocked owner without creating a journal. Legacy callers without a registered port now receive refusal. The existing owner tests were updated to exercise this intentional interface change.

The full owner suite passed 224/224 with no skips. See D:\memory-research\24-conformance-receipts\owner-registration.log. This establishes the local provisioning condition. Migration of external callers and shared production identity remain open.


## Explicit owner interface refusals

Closed or failed owners now return a blocked result for handle and anchor reads. The legacy consume entry refuses malformed requests without throwing or evaluating accessors. It cannot issue a reservation. Tests cover closed handles, malformed integers, proxies and accessor observations.

The full owner suite passed 225/225 with no skips. See D:\memory-research\24-conformance-receipts\owner-explicit-exits.log. These are host interface outcomes. Fungi remains responsible for the policy decisions. Production caller migration and physical custody remain open.


## Linked logical payload budget

The owner debit now calls the shared request-memory rule after the chunk and slot check. This ledger supplies the retained and prospective logical payload charges. The other category arguments are zero for this logical payload ledger only. They do not attest to measured physical overhead or authorize dispatch.

Strict Fungi checking passed with zero errors and warnings. The regenerated budget artifact matches its source and host pin. The full owner suite passed 225/225 with no skips. See D:\memory-research\24-conformance-receipts\owner-logical-budget-linked-final.log. The initial run exposed a mutation fixture that assumed two byte guards. The fixture now verifies that the additional remainder guard still refuses when the other two are weakened. Physical custody and production migration remain open.


## Cross-repository linked owner debit

The cross-repository suite now compares the compiled owner debit to SLIDE linear ranges and decoded Lyth resource ceilings across 420 page, capacity and slot combinations. It also supplies a decoded ceiling to a local ledger and checks full-capacity reservation, refusal, cancellation and repeated cancellation. These are synthetic observations. Lyth and SLIDE do not share the live ledger or its authority.

The suite passed 8/8 with no skips. See D:\memory-research\24-conformance-receipts\cross-repository-linked-owner.log. W06/M03 shared issuance and W08 physical resource qualification remain open.


## SLIDE reference lifecycle under a Lyth ceiling

The cross-repository suite now prepares and executes the SLIDE memory reference fixture with a decoded Lyth ceiling. The local Fungi check admits the fixture's logical semantic size. A reduced SLIDE memory budget refuses before opening the region. The successful reference receipt reports logical closure and explicitly makes no physical erasure or authority claim.

The suite passed 9/9 with no skips. See D:\memory-research\24-conformance-receipts\cross-repository-slide-lifecycle.log. This remains a reference comparison. It does not establish a shared production owner, actual physical custody or W06/W08 completion.


## Authorized runtime Int32 slot boundaries

A Galerina-side test loads the three authorized self-hosted Fungi runtimes with their source dependencies. It checks missing slots, stored signed Int32 endpoints and intermediate values, and out-of-range slot identifiers. The test uses the installed compiler interpreter. No TypeScript source was modified for this verification.

The combined V2-C/D runtime and boundary run passed 16/16 with no skips. See D:\memory-research\24-conformance-receipts\runtime-int32-boundaries.log. This verifies the sampled values and missing-slot behavior. It does not establish physical memory custody or shared ownership.

The same test compares each runtime's greater-than-or-equal flow against 81 signed-Int32 boundary pairs, for 243 comparisons total. The final combined run passed 16/16. See D:\memory-research\24-conformance-receipts\runtime-int32-boundaries-final.log.

## Linked lease generation binding

The local owner now checks the issued owner, allocation and generation against the current owner through the compiled Fungi policy. A reservation may complete at its exact successor generation. Terminal generation cannot issue another lease. The host rechecks the journal before dispatch. The owner policy artifact SHA-256 is 3364d819bfc816cbd309ac26fb112bc811ce044501843d653ea15bc65cca44f7. Strict checking passed with zero errors and warnings. The full owner suite passed 227/227 with no skips. See D:\memory-research\24-conformance-receipts\owner-lease-binding.log. Shared production authority and physical custody remain unverified.

## Reviewed SLIDE reference handoff

The cross-repository check now obtains a local reservation review, bounds SLIDE reference execution with the reviewed logical bytes and steps, and checks identity and generation. A copied review is refused, a reduced memory budget refuses before opening, and the original review can be completed only once. Cancellation releases the untouched reservation. No production ticket is passed to SLIDE and no physical erasure is claimed. The suite passed 10/10 with no skips. See D:\memory-research\24-conformance-receipts\cross-repository-reservation-review.log.

## Current strict memory source check

All 32 files in packages/fungi/memory/src passed the current CLI check with both strict flags. This checks source conformance under the installed compiler. It does not establish production custody or independent release authority.

## Timed retention observation

The standalone long-retention.mjs held 128 consumed tickets for 65 seconds while a separate unissued reservation remained charged. Nine samples reported RSS 58,048,512–63,336,448 bytes and heapUsed 6,295,792–6,394,088 bytes. The expired window refused a new reservation. Reopening retained the 4,096-byte charge as quarantined. Collection did not establish erasure or physical custody. This is a single synthetic Windows process, and longer workloads and platform qualification remain open.

Run
ode --expose-gc packages/fungi/memory/tests/owner/long-retention.mjs 65000. The default is 65 seconds. The optional duration is 1,000–3,600,000 milliseconds. Evidence is in D:\memory-research\24-conformance-receipts\long-retention-65s-final.log.

## Signed Int64 route evidence

The new checked-int64-arithmetic.fungi provides signed add, subtract, multiply and divide with bounds checked before evaluating the operation. A refused record carries a placeholder that must not be consumed. Strict checking passed with zero warnings. The focused tests compared 900 boundary combinations with exact BigInt and both SLIDE V2-C/V2-F profiles, plus 1,024 deterministic Fungi-versus-BigInt cases. Both tests passed. See D:\memory-research\24-conformance-receipts\checked-int64-arithmetic.log.

This evidence covers signed checked arithmetic only. SLIDE failure reason codes, unsigned and wrapping operations, bit operations, full route integration and independent release qualification remain separate obligations. No SLIDE production source was changed.

## Signed wide linear-memory ranges

The new linear-range64.fungi checks page alignment, index width, nonnegative signed carriers and remaining capacity before admitting a range. It avoids adding start and length. Strict checks passed, and 1,458 cases agreed with SLIDE checkLinearRange. The focused arithmetic and range run passed 5/5. See D:\memory-research\24-conformance-receipts\int64-range-final.log.

This reference profile excludes unsigned values above the signed Int64 maximum. It has not been integrated into SLIDE or the production memory owner. Full unsigned coverage and production route admission remain open.

## Unsigned linear-memory ranges

The two-word Fungi range profile now covers all unsigned 64-bit addresses and lengths, including a separate marker for a memory size of exactly 2^64 bytes. It validates each word and page alignment, carries the endpoint explicitly and refuses sums beyond the memory size. It also supports the i32 profile. The strict check passed. Tests compared 1,203 boundary cases and 1,000 deterministic samples with SLIDE, and checked malformed lanes and full markers. All 4 tests passed. See D:\memory-research\24-conformance-receipts\unsigned-range-final.log.

The range profile remains a pure reference. No production allocation, physical custody or release authority follows from it.

The cross-repository suite also compares the unsigned Fungi range with SLIDE and the linked owner debit against decoded Lyth ceilings. It passed 10/10 with no skips. See D:\memory-research\24-conformance-receipts\cross-repository-wide-range.log.

## Scalar access and copy bounds

The unsigned Fungi profile now checks static offsets and complete access widths, and checks both ranges before a copy. It performs no memory operation. Strict checking passed. The focused suite passed 7/7, including 4,050 scalar accesses and 4,096 copy comparisons against SLIDE. Overlap and empty ranges follow the SLIDE reference. See D:\memory-research\24-conformance-receipts\linear-copy-final.log. These checks do not establish physical copy custody or production admission.

## WebAssembly engine comparison

The bounded engine comparison passed 2/2 tests. It checked 144 scalar loads
and 216 memory.copy cases against actual WebAssembly execution, including
out-of-range traps. See D:\memory-research\24-conformance-receipts\linear-range-engine.log.
This establishes agreement for the tested cases only. The Fungi predicates
remain reference checks and do not establish production ownership or erasure.

## Owner suite revalidation

The complete local owner suite passed 227/227 with no skipped tests in the
current checkout. The run included the 1,562,500-cell recovery comparison and
18/18 behavioural mutation controls. See
D:\memory-research\24-conformance-receipts\owner-current-final.log.
The recovery comparison is synthetic and does not resolve the deferred
independent epoch authority or coordinated rollback work.

The combined current cross-repository, WebAssembly engine and unsigned range
run passed 19/19 with no skips. See
D:\memory-research\24-conformance-receipts\cross-current-final.log.
These results cover reference comparisons and do not qualify physical custody.

The current strict-exit test directory passed 16/16 with no skips. It includes
source and lowered-contract refusals and bounded loop progress checks. See
D:\memory-research\24-conformance-receipts\strict-exits-current-final.log.
Compiler-wide coverage remains subject to the documented supported forms.

## Restricted Windows recheck

Two passes ran the tracked memory test inventory with the K3U-R7 signing case
withheld and Q48_CRASHCELL disabled. Each pass reported 1,564 tests, 1,484
passes, 14 failures, 65 skips and one TODO. The separate group passed 199/199
in each pass. The totals include both groups. The 170 tracked test files
exclude newly untracked test files. Logs are in
D:\memory-research\24-conformance-receipts\restricted-windows-{1,2}-{5,3}.log.

The failures remain visible. S6-D2-D2/D4 encounter an invalid greeting
signature before their expected decisions. S6-D2-D3 is a TODO requiring owner
action. EA-H1, S5-R2a and S6-R3c compare historical assets with current
compiler output. S10-R1 P2 binds its historical receipt to the current CLI
hash, which changed during strict-exit work. These pins and receipts were not
replaced. The eight EA-R6/R7/R11/R13/H4 failures encounter mode UNKNOWN on
Windows before the Linux-only file admission path. The host returns 181 and
does not read the file. This is fail-closed behaviour and leaves the
Linux-specific downstream expectations unverified on Windows.

## Historical admission model

The current checkout refuses the old owner-policy pin before the historical
model runs. Both attempts reported the changed hash. Two further runs against
an isolated snapshot of the original pinned Git blobs passed 6/6, with
960 cases per module. Logs are historical-admission-{1,2}.log and
historical-pinned-pass{1,2}.log in the conformance receipts directory.
The current integrated owner budget is checked separately. The historical
snapshot cannot establish current integrated equivalence.

## Research index freshness

The RD query gold control passed 12/12. Queries for RD-3579, RD-1413–1415
and RD-1673 returned STALE. RD-3579 also reported PRIVATE custody and an
AMBIGUOUS decision. The indexed source commit was
3d731ee033abb75f80609fb80e7e5042dec28781. These results do not supply current
authority. The KB indexes were not regenerated.

## Separate current S10 review

The historical S10 receipt remains unchanged. A separate synthetic receipt,
S10-current-memory-review.json, was generated using the existing S10 generator
with its output redirected to an isolated directory. Two generations produced
SHA-256 a55e343eef473bc99beabdc182b9aa47c3629b7f534c9aeca06225a74de91560.
The new current-memory-review test passed twice. It checks current toolchain
and unit hashes, replays every recorded invocation, and re-derives stage
classifiers and the composed outcome. The outcome remains 106 Indeterminate,
with no production clearance. A later source change invalidates the receipt.
See s10-current-review-{1,2}.log in the conformance receipts directory.
This separate evidence does not change the historical S10-R1 P2 failure.

## Repeated gate checks

The core memory envelope, lifecycle, B5 and K3 ACL suites passed 151/151
twice. The two SLIDE compatibility suites passed 12/12 twice. The receipts
are core-memory-gates-{1,2}.log and slide-gate-{1,2}.log.

The documentation drift check returned 1 twice for existing missing references.
Its logs are drift-{1,2}.log. A scan of 67 changed text files and two binary
files found two absolute-path references in historical docs/TODO.md entries.
Both references already appear in HEAD. No new path reference was found in
the scanned files. Behavioural claims are outside the drift tool's scope.

The Lyth algebra, strand, scalar-route and capability KAT runners each exited
successfully twice. Logs are kat-{algebra,strand,scalar-route,capability}-gate-{1,2}.log
in the conformance receipts directory. These checks remain laboratory evidence.

The S10 generator now supports
`node packages/fungi/memory/tests/s10-composed/gen-composed-receipt.mjs --review-output <new-directory>`.
Review output uses exclusive file creation. Two independent output directories
reproduced the current review hash. Reusing an existing output directory was
refused. The historical default output remains unchanged.

## Strict unknown lowering correction

The strict CLI previously reported unsupported bodies as withheld while
returning success. It now emits a hard UNKNOWN refusal with exit -1 for
unsupported executable lowering. The new CLI regression test passed with
the 17/17 strict-exit suite. All 32 memory source checks passed twice and
the owner suite passed 227/227 twice. Ten of eleven golden strict checks
passed twice. The remaining example, 006-array-get-option.fungi, uses a
structured array argument unsupported by the standalone emitter. Its
source-only example remains intact. Lowering support is open.

The separate S10 current review was regenerated after the CLI changed.
Its SHA-256 is 749ff941e5d55966ee2948f137d793a11116dfff3cafb798be5ccb1452f6a9bd.
Two generations matched and two replay tests passed. The previous review
was preserved in the isolated conformance receipts directory. The historical
S10 receipt was not changed. See owner-strict-unknown-{1,2}.log and
s10-strict-review-{1,2}.log for the current runs.

## Platform observations

The read-only platform observer now reads the Linux auxiliary vector and
locked-memory limit from the current process. On this WSL2 instance it reported
4,096-byte pages and a 67,108,864-byte soft locked-memory limit. It returns
ISOLATION_UNPROVEN with evidence 0 because it cannot establish other consumers
of the allowance. Windows returns PLATFORM_UNKNOWN. The linked Fungi profile
and debit both refuse this observation. Parser and linked-policy tests passed
4/4 on Windows twice and on WSL2 once. No production access was issued.
Provisioning still requires independent evidence of isolation or accounted
outside usage. See platform-observation-{1,2}.log in the receipts directory.

## Environment mode evidence by platform

A new synthetic test exercises actual host admission on each platform.
Windows refuses valid, malformed and missing files with 181 before any
provider is created. WSL2 admits the owner-only file, refuses group access
and refuses both hard-linked names. The test passed twice on each platform.
The original host and mode suites also passed 9/9 twice on WSL2.
See env-platform-{windows,wsl}-{1,2}.log and env-native-wsl-{1,2}.log.
The historical Windows expectations remain failed and unchanged. Windows
security-descriptor qualification remains unproved.

### Independent Linux observation comparison

The platform observation test now compares the reported page size and locked-memory limit with independently decoded /proc/self/auxv and /proc/self/limits values. Two WSL runs passed 5/5. Two Windows runs passed 4/4 with the Linux-only comparison skipped. Both platforms retain evidence 0 and exit -1 for unproved isolation. This does not establish exclusive custody or production admission.


### Fungi mixed-verdict composition

Removed the admission policy's early returns for ambiguous CLI, reply and restart observations. Each gate now decodes its own observation before lifecycle composition, preserving independent DENY verdicts. The host performs one policy evaluation. The new policy is 9,392 bytes with SHA-256 eddf67a5182c20c8d1df10fa1f6231968be89effd17535ba2d923fcd9eab0144. Historical policy hashes are reconstructed in isolated verification tests. Owner suites passed 232/232 with one Linux-only skip on Windows in two runs. The first full run exposed a historical reconstruction fixture that was corrected before the repeated runs. See owner-fungi-composition-{4,5}.log. Physical custody remains unproved.


The operation-range check also precedes decoding an ambiguous reply. An invalid operation remains DENY with reply -128. The final two runs passed 232 tests with one Linux-only skip. The earlier runs predate this additional check. Historical pin reconstruction retains the previous ordering in isolated test inputs.


### Platform payload bounds diagnostic

The separately pinned platform_profile.wasm compares a proposed ceiling with observed locked-memory limits using platform-profile.fungi. Its numeric result cannot grant a reservation. The host diagnostic reads the current platform observation and requires separate isolation evidence for a positive exit. On Windows the report was PLATFORM_UNKNOWN with bounds 0 and exit -1. On WSL2 the 64 MiB numeric bound was compatible with the observed limit, with ISOLATION_UNPROVEN and exit -1. The 1,080-case matrix and two negative controls passed twice on each platform. The artifact rebuild also matched. Run node packages/fungi/memory/host/platform-profile.mjs 67108864 to inspect this machine. Exit code 1 means withheld. Production admission remains unconnected and unqualified.


### Derived K3 admission checks

The new gated-derived.fungi composes XOR and XNOR with explicit completeness checks and retains the existing gated implication. Exactly-one uses the checked ordered frame and requires separate completeness. The independent truth-table test covers all trit pairs, malformed operands and evidence, 1,092 complete frames through six lanes, and 4,096-lane boundary frames. The new artifact reproduces with SHA-256 9701ba49e316177bce0f29a1309449ac29f5bb44987398c929dceef7144ea0f3. The missing-evidence mutant is detected. The cross-repository check compares the same trits with SLIDE scalar and Lyth bitplane compositions. Focused checks passed twice. These are pure comparisons and confer no production authority. Full profile and Rust/VOK parity remain unproved.

### Derived K3 independent VOK comparison

A verification-only Rust probe uses the existing VOK canonical decoder and
authority verdict as conjunction. The probe derives the other operators and
compares all 18 operand/completeness combinations with the Fungi artifact.
Both Linux/WSL runs passed. Native Windows cannot compile the current VOK
custodian because it imports Unix file descriptors, so the test explicitly
skips there. VOK has no native derived-operator API in this comparison. This
checks the specified compositions only and grants no production authority.

The versioned derived-cases-v1.json fixture now binds the 18 cases and
expected wire results across the independent JavaScript tables, Fungi,
SLIDE, Lyth compositions and Linux VOK-based probe. Both Windows cross-suite
runs passed 16/16. The VOK probe passed twice on WSL.

### Signed-width independent verification

The verification-only Rust oracle uses checked conversions and checked
negation for the Int8, Int16 and Int32 profiles. It compares 8,640 original
carrier, destination, range and evidence combinations with the Fungi checks.
Two Windows and two WSL runs passed. The oracle does not perform stores or
establish that every compiler or host ingress preserves source width. It is
verification evidence only.

The cross-repository suite additionally compares 168 shared signed-width
conversion cases with SLIDE. Both Windows runs passed 12/12. SLIDE supports
Int64 conversion beyond this Int8/16/32 Fungi carrier profile. The explicit
Int64 boundary check retains UNKNOWN on the narrower Fungi side. No Lyth
signed-width conversion equivalence is claimed.

### Cross-repository retention and route evidence

The new cross-repository retention test compares the logical two-request
capacity boundary with Fungi and SLIDE range checks, then exercises the real
Lyth isolated-worker cancellation path. Capacity remains unavailable during
settlement and is available again after confirmed worker exit. The comparison
rounds the Lyth logical envelope up to SLIDE's 64 KiB page size. Two Windows
and two WSL runs passed. This does not measure physical memory or establish
shared ownership between the three runtimes.

The existing Lyth scalar-route and capability KATs each passed twice. Their
checks include request mutation, epoch drift, timeouts without early refund,
generation replay, worker death and quarantine. The scalar route exercised
the sibling SLIDE route and checked the Galerina producer pins. These are
bounded laboratory profiles with no release authority. Full M01–M20 adoption
and independent physical custody remain unverified.

### Bounded host composition recheck

The synthetic candidate/epoch/pacing host review and worker cancellation
review ran alongside the derived and width checks. Both WSL runs passed
11/11. Windows passed 10 with the Linux-only VOK comparison skipped. The
candidate/epoch/pacing grid covers 15,625 cases and the supervisor grid
115,248. These runs exercise synthetic host composition and worker results.
Physical GPU telemetry, device dispatch and production qualification remain
unproved.

### Timed synthetic retention observations

The Windows five-minute `long-retention.mjs` run completed in 300,057 ms.
Its 31 held samples ranged from 58,109,952 to 63,393,792 RSS bytes. Expiry
withheld admission and the reopened ledger retained the 4,096-byte charge.
See `long-retention-300s-current.log` in the conformance receipts directory.

The mixed-retention test now accepts an optional `--pace-ms` delay of 1–10,000
milliseconds per churn epoch. The Windows 10,000 ms run completed 4,096
issuances over 32 epochs, retained 32 quarantined charges totalling 229,376
bytes, and refused further allocation in four full-capacity epochs. Its 101
samples ranged from 57,831,424 to 83,460,096 RSS bytes. See
`mixed-retention-paced-20261223.log` in the conformance receipts directory.
RSS is process-wide and includes runtime and database overhead. These runs
measure logical accounting and observed residency only. They do not prove
physical erasure, exclusive custody or a long-term production bound.

### Local lifecycle predicate witnesses

`packages/fungi/core/memory-lifecycle/tests/lifecycle-case-witnesses.test.mjs`
checks each of the 20 exported local predicates directly. Both runs passed
20/20. Each has an acceptance and an unknown witness. M01–M19 also have a
denial witness. M20 checks completeness alone and has no separate denial
input. These tests cover the local predicate contract. They do not establish
cross-repository ownership or physical effects.
