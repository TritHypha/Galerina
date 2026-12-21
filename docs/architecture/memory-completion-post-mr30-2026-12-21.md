# Memory ownership after MEM-R30

## Decision

DEPLOYMENT HOLD remains in place. Step Z is unchanged. The new entry is available for local evaluation. No research item is closed. The existing Rust worker, TypeScript consumers and the other repositories still need independent adoption and review.

## Who can authorise a request

The trusted caller reserves a fresh positive epoch, one positive allocation ID and a positive starting generation. It supplies a new journal path in a private directory. `createOwner` in `packages/fungi/memory/host/owner.mjs` owns the expected identity for that allocation. Callers use `handle()` to obtain the current identity and `consume(request)` to check one operation. The host accepts only the exact own data fields, represented as signed 32-bit integers. It rejects proxies, getters, undeclared fields and oversized values before the WebAssembly boundary. The owner inserts the expected identity itself.

`ownerAdmissionK3` in `packages/fungi/memory/src/owner-policy.fungi` composes the shared envelope, lifecycle and B5 contracts. The host advances the generation only on ALLOW. Exhaustion at 2147483646 withholds admission. No local generation wraps. The caller must protect the epoch allocator against reuse across process restarts and obtain trustworthy facts for the clock, copy tracking, cleanup, worker state and resource limits. The module checks the supplied evidence. It cannot observe the actual allocation or erase a buffer.

A valid decision is 1 for ALLOW, 0 for UNKNOWN or -1 for DENY. DENY dominates UNKNOWN within that domain. A reserved wire value of -128 on the reply, CLI or restart field withholds as UNKNOWN before composition. A detected reused identity is recorded and denied by the host even with a malformed reply. Malformed requests rejected before decoding have no trusted identity to journal. Ops 0 through 6 refuse malformed replies including 2, 110 and 111. The older arena state machine treats foreign replies as unsafe and keeps disposal terminal.

### What is linked

- The envelope checks epoch, allocation, exact generation and room for its successor. Child memory, fuel and step counts must fit the parent. Chunk accounting checks remaining capacity and active slots before admitting work. Cancellation or an active worker during cancellation withholds the operation.
- The lifecycle contract supplies the twenty predicates below. The extended `k3LifeAdmit` ABI requires two additional verdicts, consumed handles and quarantine. Callers must rebuild against this signature. The owner also checks cleanup, ownership, wipe order, epoch and allocation explicitly.
- The B5 predicates cover clock effects and epoch, high and low integer lanes, signed narrowing, CLI and operation verdicts. Byte bounds are checked before subtraction. The linked foreign integer check provides a second guard. The release step also runs the existing release guard with a bounded result packer.
- The owner links checks from the arena, cleanup, region keys, release, kernel, authentication, time, narrowing and foreign boundary units. The linker selects named pure flows and redirects the release packer in the compiler input. It compares fresh compiler output with all four stored modules. The host pins the import-free owner module by SHA-256. The legacy packed numbers 100, 140, 150 and mismatch code 3 remain available to older diagnostic callers. They confer no authority at this entry. Legacy callers can still bypass this new entry until they migrate.

### Local lifecycle mapping

These names describe the checks implemented here. Numbers without a separately verified external definition are local assignments pending reconciliation with the programme owner. Having a function for each number does not establish cross-repository compliance.

| Predicate | Obligation |
| --- | --- |
| k3LifeM01Cleanup | Require completed cleanup. |
| k3LifeM02Ownership | A live allocation is required. |
| k3LifeM03Generation | Withhold the terminal generation. |
| k3LifeM04WipeOrder | Wipe must finish before release. |
| k3LifeM05Custody | Refuse untracked positive copies. |
| k3LifeM06Stale | Reject a stale handle. |
| k3LifeM07Stuck | Quarantine stuck bytes. |
| k3LifeM08Retention | Bound total retained resources. |
| k3LifeM09Lease | Prevent concurrent leases. |
| k3LifeM10Expiry | Expire at the deadline. |
| k3LifeM11Cancel | Refuse cancellation and unfinished work. |
| k3LifeM12Restart | Withhold uncertain restart. |
| k3LifeM13Reset | Prevent retention across reset. |
| k3LifeM14Erase | Require erase evidence. |
| k3LifeM15Alias | Refuse expired aliases. |
| k3LifeM16Epoch | Bind owner epoch. |
| k3LifeM17Allocation | Bind allocation identity. |
| k3LifeM18Consumed | Bound consumed handles independently. |
| k3LifeM19Quarantine | Bound quarantine storage independently. |
| k3LifeM20Complete | Admit only complete evidence. |

## Refused reuse

For a decoded stale or consumed handle the host appends a sequence, owner epoch, allocation ID, expected and observed generations, observed identity, class, consumed flag, verdict -1 and the previous digest. It hashes the canonical record, synchronises the file and validates the chain against the in-memory anchor. The journal holds up to 4096 entries, each at most 512 bytes. The host withholds further work on full, failed or corrupt storage. The owner never resumes an existing journal.

A reviewer must protect the latest count and digest separately. A digest chain by itself cannot distinguish a full rewrite or rollback with a replacement anchor. File sync alone cannot certify directory durability or survive every hardware failure. No durable cross-process epoch service, privileged storage or crash-recovery protocol is provided here.

## Scope of verification

Use `node packages/fungi/memory/wasm/link.mjs` for the byte comparison and `node --test packages/fungi/memory/tests/owner/owner.test.mjs` for the owner checks. The test compiles an isolated probe against the existing VOK range implementation. It compares 512 range inputs with JavaScript, B5 and the owner policy. The wider 23,424 comparisons enumerate small Cartesian products per claim with the other arguments fixed. They cover JavaScript and compiled policy behaviour. The existing Rust authority has no matching API for the full set of decisions. Full three-way parity is unverified.

Thirty recompiled behavioural changes exercise the guards. Some redundant guards require a direct function witness. For example, the second foreign-span guard still refuses an invalid index after a deliberate weakening of the first guard. The tests also check reordered, modified and truncated refusal histories against a retained checkpoint.

## Remaining work

- Reconcile the example greeting signature. The loader reports an invalid signature before the missing-key or registry paths under test. No signing material or signature was changed.
- Review three historical pins. Building the original Git sources twice with the current CLI produced the same differences each time. The environment anchor grew from 6091 to 6302 bytes, the secret gate from 8170 to 8389 and query custody from 1595 to 1738. Each fresh build adds `__fungi_trap_reason_get` and `__fungi_trap_reason_clear`. These are observed differences. Replacing pins requires a separate review.
- The stock API server dependency built offline. The four tests blocked by its absence then passed. Eight synthetic host checks failed under Windows file modes. All nine host and mode checks passed in Ubuntu. The 63 Linux-only cases there recorded 56 passes and seven existing pending obligations. S10 remains at 106. The two crash checks require an excluded Python runtime.
- Investigate the Linux secret arena second-reservation assertion in `packages-ts/galerina-core-runtime/native/vok-authority/tests/secret_arena.rs` at line 143. Under Ubuntu on WSL2 the process reported a 64 MiB locked-memory limit with no effective capabilities. Two probes using the original Rust library each confirmed a second 64 MiB reservation succeeded while the first allocation was live. The locked byte counter stayed at zero. The second reservation was released without allocating its pages. No conclusion about other kernels follows from this. Keep the refusal assertion intact.
- Measure long-lived retention, prove actual erase and copy custody, protect journal anchoring and epoch issuance, and migrate remaining callers.
- SLIDE owns #06 SLIDE Int64 V2-C/V2-F lowering. Cross-repository lyth-weaver parity wiring is still open. Neither external repository changed.
