# Task-scoped reuse of optical mesh calibrations

**Subject tags:** `kleene-k3`, `logic-and`, `mathematics`, `formal-methods`, `research-methods`, `photonic`, `analogue-photonics`, `photonic-computing`, `ternary-representation`
**Subject tag basis:** AUTHORED

**Design-stage defensive draft · 11 December 2026 · Novelty disclaimed.**

**Abstract (03-drift, 03-status).** We specify a task-scoped calibration-reuse test
for a linear drift model. Monitor observations determine a scalar task exactly in
the noiseless unrestricted model iff their nullspace is invisible to the task.
Bounded monitor and model errors yield a sufficient reuse condition. A separate
software status binds that condition to the current task and calibration epoch.

## Observability and the task-specific reuse bound

Pai et al. study monitoring of feedforward photonic networks. Pentangelo et al.
study calibrated high-fidelity photonic processors. These are source contexts and
prior art; neither establishes the linear drift enclosure in this specification.
[Pai et al., DOI 10.1515/nanoph-2022-0527](https://doi.org/10.1515/nanoph-2022-0527)
· [Pentangelo et al., DOI 10.1515/nanoph-2023-0636](https://doi.org/10.1515/nanoph-2023-0636)

Let d∈R^p be drift, H∈R^(m×p) the monitor map and G∈R^(1×p) a scalar task map.
Coordinates are normalized; rows include the stated conversion between monitor
and task units. The claim concerns **unrestricted** finite-dimensional linear d.
Noiseless task identifiability holds iff ker H⊆ker G, equivalently G=LH for some
row L∈R^(1×m).

**Proof (03-drift).** If v∈ker H but Gv≠0, then d=0 and d=v have identical
monitor observations and different tasks, so identification is impossible. Conversely,
define L on im H by L(Hd)=Gd. It is well-defined because equal monitor values arise from drift vectors that differ
by a vector in ker H, which the task annihilates: explicitly,
Hd=Hd' implies d−d'∈ker H, hence Gd=Gd'. Extend this linear functional to the complete
monitor space; then G=LH. For restricted drift sets this nullspace condition need
not be necessary, so that generalization is withheld.

For actual monitor readings y=Hd+e, assume |e_j|≤ε_j simultaneously and a task-model
remainder |r|≤ρ. Then the task change is Gd+r=Ly−Le+r and

\[
|Gd+r|\le |Ly|+\sum_j|L_j|\varepsilon_j+\rho=:B(y).
\]

All terms have task units. Valid current bindings and B(y)≤τ suffice to reuse this
calibration **for that task tolerance τ**, not to certify the entire processor.
The remainder must include permitted nonlinearity, drift between observation and
use, loss/reference errors and the validity range. A time-to-live label alone
does not prove any of these bounds.

Use H with rows (1,1,0),(0,1,1), G=(1,2,1), L=(1,1), ε=(1/8,1/4),
ρ=1/16 and τ=1/2 in normalized units. At y=(0,0), B=1/8+1/4+1/16=7/16≤1/2.
The artifact checks G=LH, all 125 integer d vectors in {−2,…,2}³ and all eight
monitor/remainder signed-error corners per vector: 1,000 cases. The algebra proves
the unrestricted linear identity; this finite enumeration is a falsification aid,
not its general proof or a physical experiment.

**Removal tests and ordinary control.** Remove the second monitor. Drift (1,−1,0)
leaves the first reading zero but changes Gd by −1. Remove epoch equality instead:
cached zero readings can hide current drift (0,1,0), whose task shift is 2>1/2.
A conventional versioned calibration cache using the same monitor and tolerance
checks returns the same reuse decisions. The condition is established linear
observability plus interval propagation, with no novelty or logical-superiority claim.

## Typed reuse status for a ternary computation

**Benefit to Trit/K3 compute (03-status).** A numerical ternary pipeline may reuse
a calibration that remains sufficient for its particular trit-dependent task while
holding an expired or unobserved calibration unresolved. This could avoid unnecessary
whole-device recharacterization; the saved effort and physical false-reuse rate have
not been measured.

The bridge consumes task identity, topology and calibration epoch, wavelength,
polarization, probes, loss/reference convention, temperature/drift envelope,
observation time, tolerance and a valid bound. It produces the software predicate
“reuse is justified for this task now.” A proven scope mismatch or failed tolerance
calls for recharacterization; missing facts cannot establish reuse.

The software evidence type has the labels FALSE, UNKNOWN and TRUE. In the truth order
FALSE < UNKNOWN < TRUE, Strong Kleene AND takes the minimum:

| AND | FALSE | UNKNOWN | TRUE |
|---|---|---|---|
| FALSE | FALSE | FALSE | FALSE |
| UNKNOWN | FALSE | UNKNOWN | UNKNOWN |
| TRUE | FALSE | UNKNOWN | TRUE |

The table is reproducible directly by taking the minimum of each pair. Equivalently,
use two ordinary flags: any established contradiction makes the conjunction FALSE;
otherwise any missing prerequisite makes it UNKNOWN; otherwise it is TRUE.
Only TRUE satisfies the named software prerequisite. UNKNOWN requests further evidence
or a bounded fallback. This is a specification, with no claim of an implemented
compiler rule. A logical status is neither a probability nor a numerical trit.
There is no conversion to quantum states and no quantum-computing result.

With valid current zero readings the fixture meets its tolerance. Missing epoch
evidence makes that prerequisite UNKNOWN. Dropping the epoch check produces the
stale-reading counterexample above. A correct calibration status does not transform
an analogue field into a logical truth, repair an incorrect numerical encoding or
certify arbitrary other tasks. Any effect still needs its separate permission.

```mermaid
flowchart LR
  A[Current scoped monitor observations] --> B[Task bound B]
  C[Epoch and model validity] --> D{All prerequisites established?}
  B --> D
  D -->|yes and bound within tolerance| E[Reuse for named task]
  D -->|missing or failed| F[Reobserve or recharacterize]
```

The original diagram describes the interface. A hardware claim needs calibrated
monitor/model/remainder bounds, held-out drift directions and task errors, false-reuse
counts, phase-sensitive observability where required, plus monitoring and
recharacterization costs on matched tasks. Published high fidelity or small average
loss alone cannot supply these premises.

**Reader reproduction.** Run `python -I -B model.py` from this directory and compare
the parsed JSON with `results.json`; key ordering is immaterial. Two fresh executions
of this standalone artifact agreed on CPython 3.14.6, Windows 10 build 19045,
Intel64 Family 6 Model 158 Stepping 12 (GenuineIntel). Computation uses exact integers
and rational numbers for all decisions. These are finite synthetic checks, without
timing, power, device, implementation or general security measurements. The Python
source is readable and uses only the standard library; no network or hardware is used.

**Declarations.** Type/tier: design-stage defensive engineering composition, novelty
disclaimed; local draft, not a public disclosure or patent claim. Authorship and AI
assistance: prepared with Codex and Astra under the repository owner's direction,
using public primary sources and original synthetic calculations; final named
authorship and responsibility require confirmation before submission. Funding:
none declared for this draft. Competing interests: none declared for this draft.
These are the archive's drafting defaults, not an investigation of author finances.
Data and artifacts: adjacent `model.py`, `results.json` and `sources.json`; no
personal data, device data or confidential implementation is used. Licence:
Apache-2.0 for original prose/code; cited third-party works retain their own licences.
No legal clearance, patentability, freedom-to-operate, filing, professional approval
or external-publication permission is established. Admission receipts are advisory.
