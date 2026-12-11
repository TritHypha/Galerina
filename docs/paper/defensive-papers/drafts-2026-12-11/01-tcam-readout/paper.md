# Exact result sets from uncertain optical TCAM readout

**Subject tags:** `kleene-k3`, `logic-and`, `mathematics`, `formal-methods`, `research-methods`, `photonic`, `analogue-photonics`, `photonic-computing`
**Subject tag basis:** AUTHORED

**Design-stage defensive draft · 11 December 2026 · Novelty disclaimed.**

**Abstract (01-counts, 01-status).** We specify a complete-result contract connecting
an uncertain aggregate TCAM reading to an exact masked comparator. Sound count
intervals may exclude proven mismatches; every remaining row receives exact checking.
Completion evidence remains separate from the intentional wildcard. The construction
has the same decisions as a conventional digital possible-count filter.

## Preserving complete masked search results

The optical TCAM architecture of London et al. is prior art, including the dual-rail
encoding and multiplexed aggregate readout. This note adds an explicit hypothetical
software interface; it does not reproduce or improve that device. [London et al.,
DOI 10.1515/nanoph-2023-0406](https://doi.org/10.1515/nanoph-2023-0406)

For a positive integer word length n, query and stored symbols belong to {0,1,X}.
Here X is an intentional don't-care symbol. Transmit 0,1,X as (0,1),(1,0),(0,0)
and represent stored 0,1,X as (1,0),(0,1),(0,0). At position j their dot product
is one exactly for 0/1 or 1/0, and zero for the other seven symbol pairs. Therefore

\[
m(q,w)=\sum_{j=1}^{n}t(q_j)\cdot s(w_j)
\]

is the integer number of conflicting positions, in units of mismatches. Exact
masked equality holds iff m=0. Assume a fixed query, a complete manifest of distinct
row IDs, stable exact reference words, and a common database/calibration epoch.
An admitted reading for each row supplies integers 0≤L≤m≤U≤n. These are **assumed
sound deterministic enclosures**, not confidence intervals inferred from RMS noise.
A missing reading supplies [0,n]. A mismatched row/query/epoch reading is discarded;
use that full interval, a stable digital reference, or explicitly incomplete output.

The algorithm excludes only rows with L>0. It checks every survivor electronically
against the stable exact word and returns its row ID iff masked equality holds.
If a required reference is unavailable, it returns an incomplete status rather than
claiming an exact set. Distinct IDs are retained even for duplicate word payloads.

**Proof (01-counts).** Every true match has m=0, forcing L=0, so it survives.
Every returned survivor passes the exact predicate, so no mismatch is returned.
The complete manifest and exact check of all survivors establish both containments
between returned and true ID sets. This proves equality under the premises. It says
nothing about soundness of a physical enclosure or database capture.

For n=3 the generating polynomial (7+2z)^3 has coefficients 343,294,84,8 for
m=0,1,2,3. There are 9³=729 ordered word pairs. Crossing each pair with every
nonempty integer interval containing its true m produces 3,672 cases: 1,242
exclusions and 2,430 survivors. The exact comparator preserves all matches.
In a separate database fixture, matching duplicate words at IDs 17 and 18 both
remain in the output; payload deduplication would change the requested result.

**Falsifiers and ordinary control.** Attaching stale interval [1,1] to true-match
ID 17 removes it even when survivors are checked perfectly. Thus exact final checking
cannot repair an unsound earlier exclusion. Treating missing data as a wildcard can
report 000 as matching 100. Removing the exact check admits that false match.
An ordinary digital comparator with validity plus feasible mismatch-count bits
implements precisely the same retention predicate, 0∈[L,U]. A full digital scan
is the exact fallback; this note claims no logical advantage over it.

## Trit wildcard and software evidence

**Benefit to Trit/K3 compute (01-status).** A ternary search can retain uncertain
candidates while distinguishing a verified empty result from an incomplete search.
It can potentially avoid exact reads for conclusively excluded rows. Whether those
avoided reads pay for acquisition, calibration and verification is unmeasured.

The typed bridge consumes the reading's integer enclosure, its row/query/epoch
bindings, manifest completeness and exact-reference availability. It produces
software evidence for the predicate “this result set is complete and exact.”
The TCAM X is valid payload; it never means UNKNOWN evidence and is not the
balanced-ternary numerical digit zero.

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

For example, (UNKNOWN AND TRUE)=UNKNOWN if snapshot completeness is unavailable.
Returning an empty set without that status would collapse incomplete-empty into
verified-empty. Without an exact reference for any retained row, completion cannot
be TRUE. Authentication, authorization and effects require their own independent
checks; an optical match supplies none of them.

```mermaid
flowchart LR
  A[Complete ID snapshot and bound reading] --> B{Lower bound positive?}
  B -->|yes| C[Exclude this row]
  B -->|no or missing reading| D[Exact masked comparison]
  D --> E[Matching IDs plus completion status]
```

The original schematic illustrates the conditional contract, not a device design.
Before a physical benefit can be claimed, measure enclosure coverage and matched
recall, capture coherence, exact-read availability and full end-to-end costs against
the ordinary equivalent. Arbitrary analogue errors can violate the proof's premises.
The source reports patent-related interests; that is a reason for caution, not an
opinion on the applicability of any claim to this software composition.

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
