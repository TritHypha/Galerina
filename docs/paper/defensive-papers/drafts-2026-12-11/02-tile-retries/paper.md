# Retrying optical tiles to meet an output-radius guarantee

**Subject tags:** `kleene-k3`, `logic-and`, `mathematics`, `formal-methods`, `research-methods`, `photonic`, `analogue-photonics`, `photonic-computing`, `ternary-representation`
**Subject tag basis:** AUTHORED

**Design-stage defensive draft · 11 December 2026 · Novelty disclaimed.**

**Abstract (02-radius, 02-status).** We specify a selective retry policy for a sum
of bounded optical tile estimates. Under independent, equal-cost retry opportunities,
sorting guaranteed radius reductions minimizes retry count for an additive error
target. A separate software status prevents a zero-crossing interval from being
silently converted to a definite numerical sign trit.

## Minimum retry count for an additive output bound

Giamougiannis et al. already study tiled optical multiplication and dynamic layer
precision. Their measured system motivates the context; it does not supply the
deterministic error enclosures assumed here. We disclose an ordinary interval
scheduler specification, with novelty disclaimed. [Giamougiannis et al.,
DOI 10.1515/nanoph-2022-0423](https://doi.org/10.1515/nanoph-2022-0423)

Let real tile contributions x_i estimate a fixed output y=Σx_i. Estimates c_i and
simultaneous deterministic radii r_i satisfy |x_i−c_i|≤r_i, all in common output
units. The triangle inequality gives |y−Σc_i|≤R=Σr_i even for correlated errors.
A radius is an absolute error guarantee, not a standard deviation. A retry of tile
i guarantees radius r'_i≤r_i. Opportunities are independent in the scheduling sense:
one chosen retry does not alter another's guaranteed reduction. This assumption
does not assert statistical independence of errors. Each tile has one opportunity,
all retries have equal cost, and the target is stable.

For a retry set A, define s_i=r_i−r'_i≥0 and R(A)=Σr_i−Σ_{i∈A}s_i.
Choose the k largest s_i, breaking ties by tile index. If a chosen saving is smaller
than an omitted saving, exchange them without increasing R(A). Repeating exchanges
reaches the sorted prefix, proving it minimizes radius at each cardinality k.
Consequently the shortest prefix satisfying R(A)≤τ, for τ≥0, minimizes retry count
**for this additive radius guarantee** (02-radius). If the full prefix fails, report
the target unmet and use the declared fallback. This is not a sign-optimal,
latency-optimal or unequal-cost theorem.

Take normalized c=(5,−3,1), r=(4,1,1/2), r'=(1/2,1/2,1/4) and τ=2.
The initial center is 3 and radius 11/2, giving [−5/2,17/2]. The savings are
(7/2,1/2,1/4). Retrying tile 0 alone gives radius 2 and, for the unchanged observed
centers in this fixture, [1,5]. No-retry fails τ; this one retry succeeds.
The artifact checks all eight retry subsets and their 64 signed corners. All sums
are exact fractions. In a real retry, centers may change: recompute the center and
output interval from the actual new reading. Radius minimization does not predict
its new sign or guarantee a sign becomes decisive.

**Falsifier and ordinary control.** Centers 100 and −97 sum to 3. With radii 2
each, the valid errors −2,−2 make the true sum −1. A root-sum-square radius √8
would nevertheless claim positivity because 3>√8. It is invalid as a deterministic
enclosure here. A conventional interval accumulator using the same sorting rule
makes identical decisions. Fixed precision and a digital fallback are necessary
physical comparators; none was benchmarked in this note.

## A sign trit with a separate evidence channel

**Benefit to Trit/K3 compute (02-status).** A numerical ternary consumer can request
additional work while its declared requirements remain unmet. A radius-only
consumer stops at R≤τ; a sign-only consumer stops when its interval certifies a
sign; a consumer requiring both checks both. This avoids silently accepting an
unsupported sign or uniformly rerunning every tile. This is
a conditional work-selection opportunity, with no measured throughput or energy gain.

The typed bridge consumes a current interval [a,b] with units and a declared sign
task. It can certify +1 if a>0, −1 if b<0, and exact zero only if a=b=0. Otherwise
the sign remains unresolved. For a quantizer with a finite zero region, its thresholds
and tie rules must instead be declared and the whole interval must lie in one region.
Arithmetic zero is a valid value, not missing evidence. Here [−5/2,17/2] cannot
certify a sign; [1,5] certifies +1 under the model.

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

The K3 status concerns validity of the numerical decision: coverage, target stability
and decoding-region inclusion are prerequisites. Erasing the bridge by assigning
sign(center), or mapping UNKNOWN to numeric zero, changes the result on the initial
fixture. The ordinary alternative is a tagged value plus explicit Boolean validity.
Both keep numerical payload and epistemic state separate. Neither grants authority
to execute an external effect.

```mermaid
flowchart LR
  A[Bounded tile estimates] --> B[Sum center and radii]
  B --> C{Target bound and sign resolved?}
  C -->|no| D{Unused retry opportunity?}
  D -->|yes| F[Consume one next largest saving and reread]
  F --> B
  D -->|no| G[Terminal bounded fallback or unresolved result]
  C -->|yes| E[Numeric trit with separate evidence]
```

The diagram illustrates a consumer requiring both conditions. Each retry is used
at most once, so there are at most as many retry steps as tiles; fallback is a
terminal alternative, never an edge back into this loop. The radius-minimum theorem
does not prove a minimum retry count for sign or for both requirements.
For center 2, radius 1, retry radius and τ both 1/2, the sign is already positive
but the radius target still needs a retry. For center 0 and unchanged radius 1/2,
the radius target is met while sign may stay unresolved after all opportunities.
These are distinct stopping conditions.

The schematic is an original specification illustration. Physical evaluation needs
joint coverage tests including bias and drift, actual retry/recentering behavior,
ADC/DAC and settling costs, fallback rates and matched task correctness. Unknown
or unequal retry costs invalidate any inference from retry count to elapsed time.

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
