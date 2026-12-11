# A Scheme A output-stage ledger and Scheme B bound certificate for a dated threshold-KEM source

**Subject tags:** `kleene-k3`, `logic-and`, `mathematics`, `formal-methods`, `research-methods`, `crypto`, `governance`
**Subject tag basis:** AUTHORED

**Design-stage defensive draft · 11 December 2026 · Novelty disclaimed.**

**Abstract (05-rounds, 05-certificate, 05-status).** We disclose a public output-stage
ledger for Scheme A and exact rational certificate for Scheme B-512 in a dated
threshold-KEM source. These concern separate constructions; neither transfers
a correctness guarantee to the other scheme or to other ranks.
Shared and reconstructed outputs have different interactive depths. Three printed
moment upper limits in the inspected copy fail, while its conditional final
Chernoff bound survives. A public budget interface retains an unspecified stage
as UNKNOWN without exposing private ciphertext consistency.

## Round counts depend on the output stage

The source is Ta, Liu, Chau and Wang, *Threshold Key Encapsulation Mechanisms via
MPC: ML-KEM Compatibility and Optimisation*, Cryptology ePrint Archive 2026/2220.
This note inspects the public mirror dated 28 September 2026 at
[version 20260928T162347Z](https://opencryptology.org/2026/2220/versions/20260928T162347Z.pdf),
SHA-256 `6cb4ca8ef56dd47fbfbc6dad2e5267f5e98143314f9d842c8d03d271fafc3318`.
The [IACR landing record](https://eprint.iacr.org/2026/2220) identifies the source;
the latest official PDF and history returned 403 on inspection. Their current
contents are **NOT_VERIFIABLE**. Findings below attach only to the pinned mirror.
Template conference/DOI/ISBN fields in that copy are not adopted as real identifiers.

[FIPS 203](https://doi.org/10.6028/NIST.FIPS.203) provides ciphertext sizes and the
32-byte fallback secret. [FIPS 202](https://doi.org/10.6028/NIST.FIPS.202) specifies
SHAKE256's 136-byte rate and 24-round permutation. The interpretation of one
permutation round as one interactive nonlinear layer belongs to the source's MPC
schedule, not to these standards. Under the inspected **Scheme A** graph the validation and fallback
branches run concurrently, followed by one mux round and optionally one batched
opening round. With ciphertext length c bytes:

\[
b=\lfloor(32+c)/136\rfloor+1,\quad
r_f=24b,\quad r_s=\max(r_v,r_f)+1,\quad r_o=r_s+1.
\]

The extra block term accounts for SHAKE padding, including an exactly full message
block. b is an integer block count and depths are interactive rounds, not seconds.

| ML-KEM rank | Ciphertext bytes | Padded blocks | Validation | Fallback | Shared | Opened |
|---|---:|---:|---:|---:|---:|---:|
| 2 | 768 | 6 | 95 | 144 | 145 | 146 |
| 3 | 1088 | 9 | 71 | 216 | 217 | 218 |
| 4 | 1568 | 12 | 72 | 288 | 289 | 290 |

For reproduction, validation depth is
6+24+24·ceil(64η/136)+1+6+ceil(log2((k+1)256)), with η=3,2,2 for ranks k=2,3,4.
These are schedule assumptions from the inspected construction, not an independently
implemented MPC protocol. The mirror abstract's tuple 145/218/290 mixes shared and
opened stages. Its shared tuple is 145/217/289. Replacing max by a serial sum changes
the dependency model and overcounts this graph. This explicit stage ledger is the
engineering contract (05-rounds), with novelty disclaimed and no new cryptography.

## Three printed moment bounds and their conditional certificate

Equations 89–96 in Appendix B.3 of the dated mirror concern **Scheme B-512**,
rank 2 with independently sampled coins. Their final numerical bound averages
over key generation; it is not a uniform bound for every fixed key pair. This
calculation supplies no Scheme A or higher-rank correctness result.
Let X,Y be independent CBD3 variables and
Z an independent CBD2 variable. CBDη is the difference of two sums of η fair bits.
Its 2^(2η) equiprobable bit strings define a finite distribution. At θ=9/25 let
M33=E exp(θXY), M32=E exp(θXZ), M2=E exp(θZ), all dimensionless.

Enumerating the 64 and 16 bit strings, pairing counts, and bounding exponentials
by outward rational intervals gives the following lower endpoints, rounded down:

| Moment | Printed strict upper cutoff | Verified lower endpoint |
|---|---:|---:|
| M33 | 1.17 | 1.175245515455 |
| M32 | 1.10 | 1.108663832374 |
| M2 | 1.06 | 1.066575526820 |

Thus all three printed upper cutoffs fail on these bytes (05-certificate). The
artifact avoids floating-point comparisons: for a=9/25 bound exp(a) below by
Σ(j=0..20) a^j/j!, and above by that sum plus
(a^21/21!)/(1−a/22). Successive omitted-term ratios are at most a/22, proving
the positive geometric upper tail. Outward decimal rational rounding widens these
bounds. Integer powers preserve their order; negative powers reverse endpoints.
Finite weighted sums then enclose each moment.

For each noise coefficient, assume the printed independent sampling model with
512 products of each type and one CBD2 term; symmetry absorbs negacyclic signs.
For integer noise, remaining within ±831 suffices under the stated decoding
threshold. Exponential Markov at threshold 832 bounds each tail. A union bound
over two tails and 256 coefficients does not need independence **between**
coefficient events. The resulting conditional upper-bound expression is

\[
B=512\exp(-832\theta)(M33\,M32)^{512}M2.
\]

Exact outward arithmetic encloses 2^227 B in
[0.683235529867,0.683235529874]. Integer-power comparisons give
2^(-227.55)<B<2^(-227.54)<2^(-227.5). For example, for upper endpoint h,
h^50·2^27<1 certifies the −227.54 comparison; lower endpoint l has
l^100·2^55>1. The conditional event probability is **at most B**; the lower
bound on B is never a lower bound on failure probability. The verifier's
threshold-831 mutant fails even the weaker upper target 2^(-227.5).
The surviving conditional arithmetic bound is not a full security proof,
implementation failure measurement or assertion about a later official revision.

## Trit/K3 handling of a public round budget

**Benefit to Trit/K3 compute (05-status).** An output-stage-aware public scheduler
can budget cryptographic computation accurately and hold an ambiguous request,
instead of using one mixed round count. This is accounting and evidence handling;
it supplies no new cryptographic strength, faster cryptography or ternary packing.

The typed bridge consumes public schedule/version, output stage, integer round
budget and the requested rank. For rank 3 with a 217-round cap, shared output
meets the cap, opened output needs 218 and fails it, and an unspecified stage
remains UNKNOWN. Ordinary three-way branching implements the same rule.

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

The interface checks a fixed triple of public preconditions only. The executable helper
retains DENY for an established FALSE; otherwise it holds a missing, malformed
or unrecognized input rather than permitting it. This is a bounded synthetic
interface, not a production envelope parser. In the artifact's 27 three-predicate
public envelopes, each paired with two synthetic private-world tags, public traces
agree. A deliberately leaking rule that copies the private tag into the admitted
public decision changes one pair. These symbolic cases are a falsification control,
not deployment noninterference, constant-time evidence or a protocol implementation.
Ciphertext consistency and implicit rejection stay private inside standard
decapsulation; the public status is not a replacement for that cryptographic check.

```mermaid
flowchart LR
  A[Public rank, schedule, output stage and round cap] --> B[K3 public budget decision]
  B -->|established| C[Ordinary private decapsulation boundary]
  B -->|missing stage| D[Hold for public clarification]
  B -->|cap insufficient| E[Decline schedule]
```

The original schematic specifies the separation. Removing the stage field confuses
217 shared rounds with 218 opened rounds. A real implementation trace, authoritative
dated full text and full protocol/security review would be separate evidence.
This certificate neither attacks third-party systems nor discloses an estate weakness.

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
