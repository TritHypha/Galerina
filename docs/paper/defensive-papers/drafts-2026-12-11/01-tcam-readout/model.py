"""Original reader artifact. Apache-2.0. Python 3.10+, standard library only.
Finite synthetic specification checks, not device validation.
"""
from collections import Counter
from fractions import Fraction as F
from itertools import combinations, product
import json

def check(condition):
    if not condition:
        raise ValueError("inconsistent fixture")

def dot(a, b):
    return sum(x * y for x, y in zip(a, b, strict=True))

def optical_count(query, stored):
    transmit = {"0": (0, 1), "1": (1, 0), "X": (0, 0)}
    compare = {"0": (1, 0), "1": (0, 1), "X": (0, 0)}
    return sum(dot(transmit[q], compare[s]) for q, s in zip(query, stored, strict=True))

def exact(query, stored):
    return all(q == s or q == "X" or s == "X" for q, s in zip(query, stored, strict=True))

def tcam():
    histogram = Counter()
    retained = excluded = truth_matches = 0
    windows = ((a, b) for a in range(4) for b in range(a, 4))
    windows = tuple(windows)
    for q, s in product(product("01X", repeat=3), repeat=2):
        k = optical_count(q, s)
        truth = exact(q, s)
        check((k == 0) == truth)
        histogram[k] += 1
        for lo, hi in windows:
            if not lo <= k <= hi:
                continue
            # Any unresolved word is retained. Verify every survivor electronically.
            keep = lo == 0
            check((keep and exact(q, s)) == truth)
            check(keep == (0 in range(lo, hi + 1)))  # conventional possible-count set
            retained += int(keep)
            excluded += int(not keep)
            truth_matches += int(truth)
    # Whole-array result tracks distinct physical IDs, including duplicate payloads.
    db = [(17, "0X0", (0, 1)), (18, "0X0", (0, 0)), (19, "1X1", (1, 2))]
    ids = [i for i, w, (lo, hi) in db if lo == 0 and exact("000", w)]
    check(ids == [17, 18] and optical_count("000", "1X1") == 2)
    # A missing read on mismatch, wrongly promoted to wildcard match, gives false match.
    # A stale exclusion from another row removes a true match even with exact final checks.
    stale = [(i, w, (1, 1) if i == 17 else b) for i, w, b in db]
    stale_ids = [i for i, w, (lo, hi) in stale if lo == 0 and exact("000", w)]
    lost = sorted(set(ids)-set(stale_ids))
    check(lost == [17])
    definite_mismatches = [None, 0, 0]
    promoted = not any(bit for bit in definite_mismatches if bit is not None)
    check(promoted and not exact("000", "100"))
    check(sum(histogram.values()) == 9**3)
    return dict(count_histogram=[histogram[i] for i in range(4)], valid_window_cases=retained+excluded,
                retained=retained, pruned=excluded, true_match_cases=truth_matches,
                matching_ids=ids, stale_positive_lower_bound_on_id17_loses=lost,
                missing_promoted_to_match_false_positive=["000","100"])

if __name__ == "__main__":
    print(json.dumps(tcam(), sort_keys=True, indent=2))
