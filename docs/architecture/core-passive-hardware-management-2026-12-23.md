# Core passive hardware management

## Required design

Every Galerina compute dispatch must be subject to the core policy throughout
execution. Applications may request work. They cannot set thermal limits,
disable monitoring, grant dispatch authority or override a refusal. A `.fungi`
configuration may request a stricter bound within a reviewed device profile.
The core must reject any attempt to relax the profile. This is a design
requirement and is not yet proved for every entry point.

Passive providers observe supported hardware through read-only interfaces.
The host owns sampling, freshness and cancellation. Pure `.fungi` policies
evaluate evidence and return K3 `1` ALLOW, `0` UNKNOWN or `-1` DENY. Only a
fresh ALLOW permits a bounded slice. Unknown, missing, expired or refused
evidence withholds new work. The host must enforce the decision at dispatch
and bound the time until a running slice can stop. Hardware and OS protection
remain enabled. Galerina does not set fan speed, clocks, power limits or OS
thermal policy. It may reduce its own allocation or stop its own work.

Aim for steady, modest work with measured headroom. Use background sampling,
bounded slices, conservative ramp-up and hysteresis to avoid repeated hot/cold
cycles. Green operation need not sleep after each slice. If cooling or loss of
evidence requires a hold, the hold wins. No software can guarantee an absence
of hardware protection events under all ambient conditions or other workloads.

## Evidence and gaps

The current sensor plugin binds exactly one RTX 2060 and a narrow power profile.
It uses NVML and HWiNFO shared memory on Windows. It is not a generic driver.
The live read on 2026-12-23 found GPU telemetry available and CPU telemetry
unavailable, with combined verdict UNKNOWN. HWiNFO running alone did not prove
that the required shared-memory readings were available. A later process and
command-path check found no HWiNFO executable running or on PATH. The CPU-only
read also returned `UNKNOWN` because no provider key is enrolled. The tests
pass by checking the expected refusal. No sustained-load qualification was
performed.

Windows identifies the machine as an Intel Core i9-9900K (16 logical threads)
and RTX 2060. [Intel specifies a 100°C junction temperature](https://www.intel.com/content/www/us/en/products/sku/186605/intel-core-i99900k-processor-16m-cache-up-to-5-00-ghz/specifications.html).
This is a specification reference, not proof of cooling capacity or permission
to operate near that temperature. The CPU headroom policy uses a 15°C margin.
The named HWiNFO shared mapping does not authenticate the producer. Live reads
therefore retain the observed verdict for diagnostics and withhold ALLOW with
`UNVERIFIED_CPU_MAPPING`. A trusted, device-bound provider is still required.
The host also checks measured system CPU utilization and conservatively adds
all reserved threads when evaluating the 50% ceiling.

The Windows host now has a signed-evidence client for the fixed local pipe
`GalerinaThermalEvidence-v1`. No provider key is enrolled and no service is
installed, so this route currently returns UNKNOWN. Each request sends a fresh
256-bit challenge. The response is a canonical base64 payload and Ed25519
signature separated by a period, followed by a newline. The signed JSON array
contains the protocol version, issuer ID, device ID, CPU model, challenge,
temperature in °C, power in W, clock in MHz, throttle flag and sample age in ms.
The client checks the release-managed device-specific public key, identity,
challenge, bounds and age. Missing or invalid evidence cannot admit work.
The service must independently bind its measurements to the local physical CPU
and protect its signing key and endpoint. Enrollment requires a reviewed,
authenticated provider and protected deployment of the matching public key.
No example or test key is eligible for production enrollment.
The current unprivileged session could not verify TPM availability because
Windows `Get-Tpm` requires administrator privileges. A read-only Windows
provider-list query did enumerate `Microsoft Platform Crypto Provider`, but
Windows returned `NTE_DEVICE_NOT_READY` for that provider. TPM-backed key
custody is therefore unavailable or unverified in this session. No elevation or
key enrollment was attempted.
[Microsoft's CNG provider documentation](https://learn.microsoft.com/en-us/windows/win32/seccertenroll/cng-key-storage-providers)
identifies the Platform Crypto Provider as TPM-backed, but the page does not
specify its supported signing algorithms. Microsoft documents
[`NCryptEnumAlgorithms`](https://learn.microsoft.com/en-us/windows/win32/api/ncrypt/nf-ncrypt-ncryptenumalgorithms)
as the runtime API for enumerating algorithms supported by a selected provider.
The current Ed25519 client protocol therefore still needs an exact provider and
algorithm compatibility check. If the enrolled provider cannot sign Ed25519,
the service and client need a versioned, reviewed signature-suite change before
deployment; silently substituting a software provider is refused.

Windows exposed an ACPI thermal zone without a usable reading on this host.
[Microsoft documents thermal zones](https://learn.microsoft.com/en-us/windows-hardware/drivers/kernel/passive-and-active-cooling-modes)
as platform regions. A zone label alone cannot establish CPU package identity.
[Linux coretemp](https://docs.kernel.org/hwmon/coretemp.html) and
[kernel throttle counters](https://docs.kernel.org/admin-guide/thermal/intel_thermal_throttle.html)
provide a separate platform route worth qualifying. Linux support is not yet
implemented in the live provider.

The existing `.fungi` pacing policies specify bounded slices, a thermal hold,
and desktop CPU headroom. Their tests exercise synthetic inputs. The current
sensor adapter alone does not demonstrate mandatory enforcement at every
CPU/GPU entry point or continuous monitoring across a full run. The host
must provide a trusted profile, device identity, monotonic freshness, an
enforced dispatch boundary and cancellation evidence. The current fixed
profile and sensor labels need separate qualification for each supported device.

The offline `audit:hardware-politeness` command checks pinned artifacts,
recompiles the three policy sources, and exercises refusal and pacing tests.
The build-dependent conventions CI job runs it after building the compiler.
The audit detected a thermal WASM/source mismatch. The thermal artifact was
rebuilt from the current source and the manifest pin updated. The audit does
not qualify a machine or certify deployment. An independent review of the
changed artifacts and enforcement coverage remains necessary.
On 2026-12-23 the full command passed 64 policy, evidence and static-coverage
tests, 22 supervisor host lifecycle tests, 4 developer CLI process tests, and
5 compiler public-boundary tests (95 total). A static guard confirms there is
no direct production caller of `createGovernedRuntimeExecutor` in this
repository; it does not establish the seam's external install or consumer
reachability.
Static coverage includes the developer CLI `run` child-process boundary and
cancellation wiring. The supervisor suite includes an aggregate CPU reservation
ceiling check: concurrent sessions fill the cap, the next request is withheld
before its callback starts, and capacity returns only after the admitted
operations settle. CLI process tests prove refusal prevents spawn and
cancellation terminates and waits for the child. Live raw and governed CLI invocations
both returned exit code 2 with a refusal because this machine has no current
trusted CPU evidence. The synthetic host tests establish worker lifecycle and
governed result parity; they do not substitute for a trusted sensor provider or
live ALLOW evidence. A direct developer CLI `run` request also returned exit
code 2 with the passive-policy refusal, before the compiler child could run.

The full `galerina-core-cli` package build remains unverified: its prerequisite
`galerina-devtools-project-graph` build currently fails on missing Node type
declarations and an unrelated `Promise<void> | undefined` error. The changed
CLI source passes an isolated TypeScript compile; this is narrower than a full
package build or integration suite.

## Standards and evidence

- [ISO/IEC 25010:2023](https://www.iso.org/standard/78176.html) provides a
  product quality model for defining reliability and performance measures.
- [ISO 31000:2018](https://www.iso.org/standard/31000) provides risk-management
  guidance for documenting hazards, treatment and residual risk.
- [ISO/IEC 21031:2024](https://www.iso.org/standard/86612.html) describes software
  carbon intensity. A power budget alone does not establish an SCI score.
- [Microsoft thermal management](https://learn.microsoft.com/en-us/windows-hardware/design/device-experiences/thermal-management-in-windows)
  describes platform-owned thermal policy.
- [NVIDIA clock event reasons](https://docs.nvidia.com/deploy/nvml-api/latest/api/group__nvmlClocksEventReasons.html)
  distinguish several reasons for reduced clocks. Treat unsupported readings
  as unavailable evidence.
- [Linux hwmon](https://docs.kernel.org/hwmon/sysfs-interface.html) defines
  sensor interfaces and warns that sensor labels and physical associations vary.

These references guide design. No ISO certification or complete conformity
assessment is claimed.

## Next verification steps

1. Enumerate all CPU/GPU dispatch paths and require the core admission gate.
2. Qualify read-only providers per OS and device, including unsupported sensors,
   stale readings, sensor identity and independent reference readings. For
   Windows, require a supported authenticated provider with verified device
   attribution and freshness. A running HWiNFO process or a named mapping alone
   cannot establish the producer's identity. Do not install a driver or change
   firmware or operating-system settings as part of observation.
3. Establish protected profile bounds and test attempts to loosen or bypass them.
4. Run bounded, supervised steady-state tests on qualified hardware. Record
   temperature margin, throttle reasons, utilization, power, slice latency,
   sensor age, holds, restarts and errors. Test cooling recovery synthetically
   without deliberately overheating hardware.
5. Bind results to the build, device and policy identity. Keep unqualified
   devices at UNKNOWN and require independent review before release.

## Lyth-Weaver and thread coordination

Galerina owns the mandatory passive hardware policy and its dispatch boundary.
Lyth-Weaver's current primary role is reuse of admission-proof work. Its
execution scheduler is a laboratory track. Neither a reuse hit nor a lab
worker receipt grants execution authority. SLIDE independently re-derives
admission and VOK owns one-use execution authority.

Any future integration must carry the current hardware policy and fresh
observations to the actual worker dispatch boundary. The host must account for
all active workers together, reserve OS headroom, and bound concurrent slices.
Reused proof bytes cannot reuse a thermal decision. A worker must not start
or continue new slices on UNKNOWN or DENY. Cancellation and resource release
need explicit receipts. Test concurrent workers, stale observations, policy
changes, worker loss and cancellation with synthetic fixtures first.

`worker_coordination.fungi` defines the K3 composition of hardware evidence,
SLIDE admission, VOK authority, owner lease, exact subject and current epoch.
Its pinned WASM is checked exhaustively by the build audit. It does not verify
receipts or grant authority. The owning host must bind those facts to their
independent sources before using the result. `passive-worker.mjs` supplies a
host-owned worker lifecycle that waits for exit before releasing the resource
reservation. It does not yet connect Lyth production execution to this policy.

The same Fungi module now exposes `planLythWorkerQuotaK3`. It treats the Lyth
requested thread count as an untrusted scheduling hint and clamps it to the
policy maximum and independently supplied free-thread headroom, but only after
hardware, capacity freshness, SLIDE, VOK, owner, subject and epoch gates pass.
It returns a count; it does not issue a lease, validate the host's evidence, or
wire a production Lyth scheduler. The build audit checks all combinations of
the seven K3 gate inputs plus quota clamping and invalid counts. Host integration
must still source each input authoritatively and account for all concurrent
workers globally.

This is a coordination requirement. Production integration and mandatory
coverage of every thread path remain unproved. Lyth-Weaver's current production
restrictions remain in force.

## Current implementation boundary

`compute-pacing/passive_dispatch_budget.fungi` evaluates aggregate CPU and GPU
reservations with fixed ceilings. Its pinned WASM and the host supervisor
check fresh sensor evidence before and after cooperative slices, and request
another observation every 250 ms during a renewable session. The 750 ms lease
expires if a poll cannot renew it from fresh ALLOW evidence. A refused reading
requests cancellation. Sampling itself may take longer than the interval. The tensor
host now uses this supervisor for CPU reference tiles, GPU worker startup and
dispatch, and result verification. Crypto, compression and vector-search native
workers start only after admission and are stopped on cancellation. Vector
reference searches and graph walks use bounded slices. Compression's per-chunk
hash, frame parse/encode and stream digest operations now also run inside the
passive CPU slice gate; static coverage checks guard these call sites. Missing
evidence withholds work, including CPU fallback.
CPU-only and GPU observations have separate providers. CPU-only work can use
the signed CPU evidence path without a GPU. No production device keys or
trusted Windows evidence service are installed, so this path currently
withholds work on this machine. GPU work additionally requires the supported
GPU readings. Sensor processes close after an idle period.

The JavaScript adapter cannot preempt a blocked event loop or an uncooperative
native operation. It requests cancellation and checks elapsed time, then keeps
the reservation until the operation settles. Shutdown requests cancellation and
reports unconfirmed termination if work does not settle. Both raw WASM and
governed interpreter calls through `galerina.mjs` now run in terminable workers
under renewable passive sessions. The governed worker uses the canonical
compiler runtime and returns validated values, diagnostics and effect evidence
after exit. A host test compares these with a direct compiler reference under
synthetic ALLOW evidence. Live raw and governed CLI calls were refused because
trusted CPU evidence is unavailable on this machine.

Fungi K3 policy pins a 250 ms polling cadence and 750 ms lease. It checks that
the lease is at least two polls and at most 2000 ms. Each session renews only
from fresh ALLOW evidence and retains its reservation until actual worker exit.
Short CPU/GPU slices are capped at 100/20 ms and check evidence at admission and
completion. Tensor and vector input snapshots are admitted through bounded CPU
slices before copying or validating bulk data. Static checks cover the raw and
governed primary CLI routes, core process adapters, tensor/vector preparation,
compression CPU transforms, and the known uncovered public runtime routes.
Host tests also fill the aggregate CPU reservation ceiling concurrently, prove
the next request is withheld before its callback starts, and verify capacity is
released only after the admitted operations settle. This verifies supervisor
accounting; it does not enable a production Lyth scheduler.

The supported compiler package root now exports `run()` and `serve()` through
`runtime-entry.ts`. Each public `run()` executes `runCore()` in a terminable
worker owned by the passive supervisor. Public `serve()` routes each admitted
request through that same public `run()` boundary. The package `exports` map
limits installed consumers to the package root so `runtime.js` is not a public
subpath. Raw interpreter entry points (`executeFlow`, sync interpreter calls),
raw `executeWASMFlow`, and raw WASM host/instantiate/invoke helpers are no longer
exported by the package roots. The helper that bundles low-level WASM
capabilities for the governed runtime is also withheld from the installed
WASM package root. Existing semantic and boundary tests use an
explicit repository-only test harness; the passive raw-WASM worker imports its
private runtime host module directly and remains under the host supervisor.
The already-supervised governed CLI worker calls the internal
`runCore()` entry directly to avoid nested workers. The public API test uses a
synthetic ALLOW supervisor and verifies result parity, per-request serve
dispatch, and refusal of callback providers before worker creation.

The package-root boundary preserves grants and ordinary options by sending an
explicitly copied structured input. `cryptoProvider` and `cryptoProviderV2`
are asynchronous host callbacks that cannot be cloned or safely preempted by
this boundary; public `run()` now returns a typed passive refusal when either
is supplied. A worker-safe, bounded and cancellable provider contract is still
needed to restore those options. Attestation private keys stay in the host;
the worker builds the unsigned attestation and the host signs it in a bounded
passive CPU slice. This is an explicit compatibility limitation, not silent
option dropping.

Coverage still has important limits. Public `serve()` performs route preflight
and listener startup on the host thread; individual user flows are worker
supervised. The main supervisor is process-local and does not establish a
machine-wide thread budget. Internal test harness paths are repository
implementation details and are not a security boundary against code with direct
filesystem access. `galerina-core-runtime::createGovernedRuntimeExecutor`
remains a separate synchronous injectable seam with no passive-supervisor
integration; source search found no direct in-repository caller, but its install and
consumer boundary still needs review before calling the supported runtime
surface fully closed. No TypeScript policy logic duplicates the `.fungi` decision.
No trusted CPU evidence service/key is enrolled on this machine, so live
package-root execution remains refused.
Production hardware qualification and Lyth production integration remain open.

The build audit also inventories direct process imports under core and checks
the reviewed adapter wiring. This static check does not prove all execution
paths or prevent arbitrary JavaScript from spawning work. Synthetic sensor
tests exercise native crypto, compression and search integration. Real-hardware
tests report a skip when required evidence is unavailable.

Offline tests compare tiled results with the CPU reference and exercise
missing-evidence refusal. Sustained successful operation cannot be verified
on the current machine while CPU temperature evidence is unavailable.
