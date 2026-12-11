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

def tile():
    center = (5,-3,1)
    old = (F(4), F(1), F(1,2))
    new = (F(1,2),F(1,2),F(1,4))
    tol = F(2)
    savings = [a-b for a,b in zip(old,new)]
    order = sorted(range(3), key=lambda i:(-savings[i], i))
    def radius(S):
        return sum(new[i] if i in S else old[i] for i in range(3))
    def interval(S):
        r = radius(S)
        return [str(sum(center)-r),str(sum(center)+r)]
    alternatives = [S for k in range(4) for S in combinations(range(3),k)]
    for k in range(4):
        check(radius(order[:k]) == min(radius(S) for S in alternatives if len(S)==k))
    selected = next(order[:k] for k in range(4) if radius(order[:k]) <= tol)
    check(selected == [0] and interval([]) == ["-5/2","17/2"] and interval(selected) == ["1","5"])
    # Endpoint enumeration independently checks Minkowski interval bounds, correlations allowed.
    for S in alternatives:
        rr = [new[i] if i in S else old[i] for i in range(3)]
        values = [sum(center)+dot(v,rr) for v in product((-1,1),repeat=3)]
        check([str(min(values)),str(max(values))] == interval(S))
    # Incorrect root-sum-square sign: 3-sqrt(2²+2²)>0 yet both errors can equal -2.
    check(3**2 > 2**2+2**2 and (100-2)+(-97-2)==-1)
    return dict(before=interval([]),after=interval(selected),retry_index=selected,subsets=len(alternatives),
                endpoint_cases=len(alternatives)*8,wrong_RSS_positive_truth=-1)

if __name__ == "__main__":
    print(json.dumps(tile(), sort_keys=True, indent=2))
