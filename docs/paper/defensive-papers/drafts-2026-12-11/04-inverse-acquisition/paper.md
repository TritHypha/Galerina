# A feasible-set contract for selecting an inverse measurement

**Subject tags:** `kleene-k3`, `logic-and`, `mathematics`, `formal-methods`, `research-methods`, `photonic`, `analogue-photonics`, `ternary-representation`
**Subject tag basis:** AUTHORED

**Design-stage defensive draft · 11 December 2026 · Novelty disclaimed.**

**Abstract (04-diameter, 04-status).** We specify a bounded-error feasible-set
interface that chooses one acquisition to reduce uncertainty about a scalar task.
For a justified finite library, the worst remaining task diameter equals the
largest task gap between candidates with overlapping prediction intervals. A
separate software status retains incompatible or ambiguous inferences explicitly.

## Task diameter under one bounded-noise acquisition

Ma et al. study computational spectrometer inverse design and reconstruction;
Simsek et al. study neural-network inference for microring dispersion metrology.
They motivate inverse sensing and its model dependence. This note does not reproduce
their devices or validate the finite library below. It specifies ordinary
set-membership sensing with one-step minimax acquisition, novelty disclaimed.
[Ma et al., DOI 10.1002/nap2.70054](https://doi.org/10.1002/nap2.70054)
· [Simsek et al., DOI 10.1002/nap2.70269](https://doi.org/10.1002/nap2.70269)

Let S be a finite, justified library containing the true spectrum x, and t:S→R
the scalar task. A permitted row h produces scalar reading v=hx+e with |e|≤ε,
ε≥0. Reading and task coordinates are normalized, with known conversion coefficients
in h. Existing readings define a feasible subset F⊆S by their joint bounded-error
constraints. This specification assumes those constraints and forward model are
current and valid. For a candidate next row, define

\[
D(h)=\max_{x,x'\in F:\ |h(x-x')|\le2\varepsilon}
              |t(x)-t(x')|.
\]

For nonempty F, include diagonal pairs, so the maximum exists and may be zero.
**Proof (04-diameter).** Candidate x permits readings in the closed interval
[hx−ε,hx+ε]. Two intervals overlap iff |h(x−x')|≤2ε. Any pair in one posterior
feasible set must overlap and therefore has task gap≤D(h). Conversely each
overlapping pair admits a common reading, attaining its task gap in a feasible set.
Taking the largest pair proves equality with the worst posterior task diameter.
This is a one-step finite-library result, not a continuous-spectrum or multi-step
optimality theorem.

Among feasible equal-cost rows select the smallest D(h), breaking ties by declared
menu order. For S={(2,0),(1,1),(0,2)}, exact prior sum x1+x2=2 and t=x1, take
rows (1,1),(1,0),(1,−1) and ε=1/2. Their predicted centers are respectively
(2,2,2), (2,1,0) and (2,0,−2), so their worst task diameters are 2,1,0. Thus the
difference row identifies the task within this specified library and error model.
The endpoint-enumeration oracle agrees for three rows at ε=0,1/2,1,2: twelve
comparisons. Original arithmetic is exact rational.

For any nonempty posterior feasible set, the hull of task values [a,b] contains
the true task under the premises. A midpoint estimate has absolute error≤(b−a)/2
in task units. A chosen diameter tolerance δ≥0 can therefore bound an estimate;
it does not alone select a numerical trit without a declared decoding region.

**Falsifiers and ordinary control.** Closed-interval equality matters. At ε=1,
difference reading 1 permits both (2,0) and (1,1); touching prediction intervals
do not establish uniqueness. More seriously, an omitted physical spectrum
(1/4,7/4) has the same sum 2 and can yield difference reading −2 with error −1/2.
The library would report t=0 while its actual t is 1/4. A singleton, small residual
or nominal matrix rank does not repair excluded truth. Ordinary feasible-set and
minimax code using the same information returns the same row and uncertainties.

## Deferring a numerical trit while the inverse is ambiguous

**Benefit to Trit/K3 compute (04-status).** A numerical ternary consumer can keep
an ambiguous task unresolved and request a measurement that separates the remaining
task values, instead of quantizing one arbitrary inverse solution into a definite
trit. The benefit is a conditional correctness and acquisition policy; no sensitivity,
photon-budget, energy or throughput improvement has been demonstrated.

The typed bridge consumes the feasible set, model-validity evidence, task tolerance
and decoding regions. Empty F means MODEL_INCOMPATIBLE with the specified model;
large task diameter means UNRESOLVED; a compatible task hull inside the declared
region can support a bounded numerical decision. Incompatibility is not arithmetic
−1 or a proof of a physically false spectrum. Unknown model validity remains unknown
even if the computed library hull is a singleton.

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

For exact scalar recovery the initial feasible task values 0,1,2 remain unresolved;
the difference row with ε=1/2 isolates a task value **conditional on library coverage**.
Removing that condition admits the off-library false certificate above. Software
logic cannot establish missing coverage by itself. Ordinary tagged feasible sets
provide the same separation of payload and evidence; neither yields authorization.

```mermaid
flowchart LR
  A[Current model and justified library] --> B[Feasible task hull]
  B --> C{Compatible and decision resolved?}
  C -->|yes| D[Bounded task and separate evidence]
  C -->|ambiguous| E[Select feasible next row by worst task gap]
  E --> B
  C -->|incompatible or stale| F[Model review or fallback]
```

The original schematic is conceptual. A signed difference row may require balanced
detection or two exposures, violating the equal-cost premise. A physical study needs
blind ground truth, held-out spectra, model misspecification tests, feasible rows,
joint detector/model errors and matched photon/time costs. It must compare ordinary
set-membership acquisition on exactly the same information.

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
