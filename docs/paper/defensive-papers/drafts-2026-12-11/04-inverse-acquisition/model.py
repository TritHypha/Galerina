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

def inverse():
    library=((2,0),(1,1),(0,2))
    rows=((1,1),(1,0),(1,-1))
    def worst(row,epsilon):
        return max(abs(a[0]-b[0]) for a,b in product(library,repeat=2)
                   if abs(dot(row,a)-dot(row,b))<=2*epsilon)
    def brute(row,epsilon):
        # Any two overlapping closed intervals contain a left endpoint of one.
        endpoints={dot(row,x)+u*epsilon for x in library for u in (-1,1)}
        feasible=[[x[0] for x in library if abs(dot(row,x)-y)<=epsilon] for y in endpoints]
        return max(max(s)-min(s) for s in feasible if s)
    def classify(y,epsilon,delta):
        candidates=[x[0] for x in library if abs(dot(rows[2],x)-y)<=epsilon]
        if not candidates:
            return "MODEL_INCOMPATIBLE"
        if max(candidates)-min(candidates)<=delta:
            return "TASK_BOUNDED"
        return "UNRESOLVED"
    noise=F(1,2)
    scores=[worst(row,noise) for row in rows]
    for epsilon in (F(0),noise,F(1),F(2)):
        for row in rows:
            check(worst(row,epsilon)==brute(row,epsilon))
    check(scores==[2,1,0])
    check(worst(rows[-1],F(1))==1)
    out_of_library=(F(1,4),F(7,4))
    # A point outside the declared library masquerades as a library member at the boundary.
    check(dot(rows[0],out_of_library)==2 and abs(dot(rows[-1],out_of_library)+2)==noise)
    at_one = [x for x in library if abs(dot(rows[2],x)-1) <= 1]
    check(at_one==[(2,0),(1,1)])
    states=[classify(2,noise,0),classify(1,F(1),0),classify(5,noise,0)]
    check(states==["TASK_BOUNDED","UNRESOLVED","MODEL_INCOMPATIBLE"])
    return dict(worst_task_diameters=scores,noise="1/2",chosen_row=rows[scores.index(min(scores))],
                diameter_at_epsilon_one=worst(rows[2],F(1)),intersection_at_reading_one=at_one,
                off_library_task="1/4",apparent_task=0,ordinary_endpoint_comparisons=12,
                classification_controls=states)

if __name__ == "__main__":
    print(json.dumps(inverse(), sort_keys=True, indent=2))
