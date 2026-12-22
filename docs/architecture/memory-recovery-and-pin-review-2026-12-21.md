# Memory recovery and historical build review

21 December 2026 · Phase 2 · Incomplete · Deployment on hold

## Recovery boundary

The [host controller](../../packages/fungi/memory/host/owner.mjs) is the only component in this experiment with access to both the budget ledger and its companion issuer database. Its [witness rules](../../packages/fungi/memory/src/owner-witness.fungi) require a verified predecessor before the controller issues an epoch. Only a verified, matching journal permits a new reservation. An unavailable witness records UNKNOWN where evidence can be recorded. A confirmed content difference records DENY. Either result withholds access and exits −1.

A trusted operator must provision an empty store once and protect both database files from workers and journal writers. A restart opens the existing pair using the previous epoch. The host checks the ledger identity, the issuer’s epoch and the registered journals before advancing both epochs in one SQLite transaction. A new boot fences the previous controller. Recovery keeps outstanding charges in quarantine. Do not discard either database to clear a refusal.

The issuer stores the journal path and file identity, byte length, record count, final digest and SHA-256 of the complete file. The host checks a bounded read through a file descriptor, appends a refusal, flushes it, reads the result back and conditionally advances the external record. A crash between the append and the update leaves a mismatch. Preserve both copies for review. The host must stop on storage errors. There is no automatic reset or repair.

A journal holds at most 4,096 records of at most 512 bytes each. The controller permits at most 4,096 registered journals with an aggregate limit of 8 MiB. The [recovery tests](../../packages/fungi/memory/tests/owner/witness.test.mjs) cover recomputed links, a replacement receipt, old content, lost bytes, changed order, removal, identity substitution, a missing issuer and a stale ledger. They also check that a pending ticket cannot dispatch after journal damage.

### Missing registrations and lost debits, 22 December 2026

Two synthetic replays on the previous controller each admitted five incorrect restarts. A snapshot could lose a journal registration, restore a prior tail alongside older journal bytes, replace the issuer with a byte-identical file, discard an outstanding debit or change a record's allocation. Verifying just the surviving entries left those cases undetected.

Each protected database now stores the same digest of the ordered records from both files. The digest binds the two file identities, the controller limits and epoch, the issuer state, the full anchor list and every charge with its allocation, generation and state. The host checks both observations before following any registered journal path. It uses the existing compiled witness to distinguish missing evidence from a proven disagreement. A missing or malformed proof is UNKNOWN. A confirmed mismatch is DENY. Both exit −1. A valid digest still requires the original content checks.

Every change takes the write lock on the attached pair, rechecks the previous observations, applies the conditional change, writes both proofs and checks the resulting state before commit. This includes the separate interrupted-write stages below. A failure to record the second proof rolls back the debit. Recovery requires the supported schema and SQLite rollback journalling on both files. Keep older files for independent review. There is no automatic upgrade.

The checks read at most 4,097 rows from each list and refuse more than 4,096. This adds work proportional to the recorded history per observation. The 256-cancellation replay checks logical retention and file growth only. No throughput, physical erasure or production qualification follows. This local check needs at least one intact protected record. Rolling back both files and all journals together still requires an independent witness. The pair authenticates no consumer cleanup. See the [three-boundary review](memory-rd-1413-1415-release-review.md).

### Check every registered journal during live work

On 22 December two runs showed that the controller could reserve memory for one owner after a different journal on the same ledger disappeared or changed. The restart check already covered the whole group. The live check read only the requesting owner’s journal. The database proofs could still agree while a journal on disk differed.

The host now reads the registered journals in epoch and allocation order while it holds both database locks. It checks the proposed state before committing a registration, refusal update, reservation, dispatch, acknowledgement or release. For an append it compares the new bytes with the proposed anchor. A second check after recording dispatch runs before the worker starts. Recovery checks the group before advancing the epoch and before commit. The checks cover closed owners and earlier epochs.

The controller checks the aggregate byte budget before reading files. A file must have the recorded identity and length before the controller allocates a read buffer. The existing Fungi witness combines observations. Missing evidence stays UNKNOWN unless a confirmed disagreement gives DENY. Both stop the operation at −1. Once the controller observes a journal failure, replacing the bytes cannot reauthorise that session. Preserve the files, investigate and start a fresh controller only with verified evidence. A stale receipt alone does not establish journal damage.

An untouched ticket may still be cancelled once against the verified ledger. After dispatch the charge stays held if the controller cannot verify release. It records quarantine when both protected stores allow that transition. A read of the totals describes the ledger only. It cannot grant work.

The database locks serialise the controllers. A separate filesystem writer could still change a journal between observations. Protect the directories and stop on host I/O errors. These checks add a bounded read of the registered history at each protected step. They do not prove continuous integrity, detect coordinated rollback of all copies or establish an acceptable production latency.

### Verify the charge calculation before restart

On 22 December a synthetic writer used the same columns and recorded a charge of 8,192 bytes for 4,097 requested bytes. Its totals view counted one page per allocation. Twice the old controller accepted the row proofs, advanced to epoch 2 and reported only 4,096 bytes held. The ledger still contained the full charge. Matching rows alone were insufficient.

The controller now compares the stored table and view definitions in each database with its own declarations. It checks up to five declared objects per file, enough to detect an extra object in either layout. SQLite's automatic indexes have no independent declaration. A missing required definition gives UNKNOWN. A conflicting definition or an additional declared object gives DENY. Both withhold at −1. Renaming a live proof table now withholds before the prepared proof read. The controller also calculates used bytes and occupied slots directly from outstanding charge rows for inspection and conditional insertion. The format check deliberately refuses unreviewed layout changes, even compatible ones. Preserve the files for review.

The [witness tests](../../packages/fungi/memory/tests/owner/witness.test.mjs) also start two separate controllers with the same predecessor. One reservation is already outstanding. Only one successor can claim the last page. The old controller cannot refund its ticket. The following restart must retain both charges in quarantine. This covers previously provisioned files. Initial creation, native storage failures and a rollback of every trusted copy still need separate controls.

For RD-1414, count the storage behind each known consumer copy. The separate review exercise reserves one page for a one-byte source and one more before making an independent clone. A shared view uses the original storage. Transferring the clone moves it to the receiver. The receiver still reads the marker after the original is cleared. The exercise withholds output and keeps unresolved reservations on restart, even when both known locations read zero. These logical reservations cannot establish a complete inventory of external copies. See [M05 and the three boundaries](memory-rd-1413-1415-release-review.md#consumer-owned-copies-and-m05).

### Interrupted refusal writes

An earlier version could resume after the process stopped just before a write or after a zero-byte write. The file and its saved digest still matched. In both cases a second controller admitted a new 4,096-byte reservation in the diagnostic. Partial bytes already triggered a refusal.

The controller now records `WRITING` in the issuer in its own durable transaction before appending anything. The marker applies to the whole controller, including its other allocations. The controller checks the old record, writes and flushes the refusal, verifies the bytes, updates the external record and verifies that update. Only then can it commit `SEALED`. A failed write or an interruption after updating the anchor but before sealing keeps further operations and restart closed. Uncertain restart evidence stays UNKNOWN and enforcement exits −1.

The [isolated child](../../packages/fungi/memory/tests/owner/refusal-stop.mjs) stops at defined points in a synthetic refusal. Its parent enforces an eight-second timeout per child, verifies the stop code and checks actual journal and issuer contents. It attempts recovery twice for each incomplete case. The complete case must still accept a fresh allocation with the next epoch and release the unused ticket.

**Compatibility.** Earlier issuer databases have no journal state. The host refuses to resume them even when their log is empty. Preserve their history for independent review. Do not fill in a state, recreate the pair, or infer a successful write from a matching file. No migration is included. The test covers process interruption after the marker commits. It cannot establish that an incoming request reached the controller before that first durable boundary, or guarantee survival of physical media failure.

**Limits.** A process with permission to replace both trusted databases and the entire history can defeat this local boundary. The host relies on a private directory, a trusted provisioner and ordinary SQLite durable transactions. Machine-wide storage protection, an independent remote witness, physical rollback resistance and Windows access-control lists remain unverified. Legacy diagnostic assertions and native I/O errors can still interrupt the host. This experiment makes no general claim that all host failures return a typed result.

## Eight Windows permission cases

On Windows the empty test file reported mode 0666 for each requested mode 0600, 0640 and 0604. The process did not expose effective user identity. Ubuntu reported each distinct mode and confirmed the owner. The divergence starts before parsing.

The [file reader](../../packages/fungi/memory/host/env-anchor-beta-host.mjs) now requires evidence from the opened descriptor. Where owner evidence is missing, the refusal carries code 181, evidence 0 and exit −1. Confirmed excessive access keeps code 180. The reader avoids following a final link, checks the regular file and owner, bounds the read, checks for changes, clears the buffer and closes the descriptor. The fixture awaits its callback before it releases the temporary file. The existing assertions still require their expected results.

Windows continues to withhold eight operations before they can reach the POSIX assertions. Both Ubuntu passes reached all ten checks including the new owner-evidence case. A trusted Windows owner and access-control adapter would need its own review. Never turn missing evidence into an owner-only mode.

## Two greeting signature cases

The signed greeting manifest matches the original Git content after normalising line endings. This working copy has an untracked public verification file at the location resolved by the loader. The loader checks the filesystem. Both settings of the unsigned policy reached an invalid-signature refusal before any registry call. An empty temporary verification directory reproduced the missing-public-file refusal and the registry denial with one registry call when unsigned input was explicitly allowed in the diagnostic.

This explains why S6-D2-D2 and S6-D2-D4 stop early here. It does not establish which signature or public file is authoritative. The owner must independently check their provenance and decide how to handle the mismatch. No key, signature, policy or registry assertion was changed.

## Three historical module comparisons

The [read-only reproduction](../../packages/fungi/memory/tests/owner/reproduce-pins.mjs) reads the three original assets and their source units from Git revision `46b547f3f8b32f14e3734c374d5f01c2ee718c2d`. Run `node packages/fungi/memory/tests/owner/reproduce-pins.mjs` from the repository root. The two runs agreed byte for byte.

| Case | Shipped bytes | Rebuilt bytes | Shipped SHA-256 | Rebuilt SHA-256 |
| --- | ---: | ---: | --- | --- |
| EA-H1 environment anchor | 6091 | 6302 | `f87b2ad4924db3bddee0c7b6f2ccd7ccbafd68e4d81e0cf226638f7197d5b1c4` | `4514d959004f8ba84d0eb570bd949cb330182b144d9ecaf26ed96b1bc776cc6a` |
| S5-R2a secret gate | 8170 | 8389 | `5b11c9d4e8ae92cdfdd930a112211c1996b791a2beaf24560699fb4416da37cd` | `7c936ff03b9f0081902e940842744ac0b0679d7039827727b28e26458baed5c9` |
| S6-R3c query custody | 1595 | 1738 | `d9982e86efb1e7d6226d9e00cfe321061d362665f5ff68e4029584c629f348cf` | `e0dfb1ac2750ec424865665b9d2cbddda3d94361c94b42e6a6d62d29f102e317` |

Each fresh module adds `__fungi_trap_reason_get` and `__fungi_trap_reason_clear`. The change includes the trap-reason register and writes that clear or record a reason. Removing just those declarations, functions, exports and writes from temporary WebAssembly text and reassembling it recreated each original binary exactly. This isolates the byte changes for the three assets. It does not authorise new pins or establish runtime equivalence for every input. Retain the shipped bytes and hashes until a separate owner review.

## Remaining runtime work

The [versioned transcript](../../packages/fungi/memory/tests/owner/replay-v1.test.mjs) compares explicit expectations, direct compiled decisions, and actual host outcomes including usage, generation and journal count. The 47 cases cover one successful baseline, M01 through M20, lifecycle boundaries, page limits, permission, wire values and operation codes. Three cases reserve capacity. The frozen Rust runtime can check the final permission and memory verdicts in the signed wire format. Its interface does not independently derive the owner reasons or reproduce the full journal and budget state. Mark full parity UNKNOWN.

The public owner consumer cannot reserve memory on its own. The earlier TypeScript provider can still start a custodian, and the Rust store still probes the arena independently. The public Rust primitive also exists outside this controller. The unmodified runtime needs an owner decision before migration. The isolated worker in this experiment handles synthetic zero-data checks only. Keep release and deployment closed.
