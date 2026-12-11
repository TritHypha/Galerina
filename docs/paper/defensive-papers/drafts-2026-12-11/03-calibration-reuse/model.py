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

def mesh():
    H=((1,1,0),(0,1,1))
    task=(1,2,1)
    e=(F(1,8),F(1,4))
    remainder=F(1,16)
    radius=sum(e)+remainder
    check(tuple(sum(c) for c in zip(*H))==task)
    check(radius==F(7,16) and radius <= F(1,2))
    cases=0
    for d in product(range(-2,3),repeat=3):
        observed=tuple(dot(row,d) for row in H)
        check(sum(observed)==dot(task,d))
        for sign in product((-1,1),repeat=3):
            y=sum(observed)+dot(sign[:2],e)
            actual=dot(task,d)+sign[2]*remainder
            check(abs(actual-y)<=radius)
            cases+=1
    blind=(1,-1,0)
    check(dot(H[0],blind)==0 and dot(task,blind)==-1)
    current=(0,1,0)
    check(dot(task,current)==2)
    return dict(endpoint_cases=cases,zero_monitors_task_interval=[str(-radius),str(radius)],
                tolerance="1/2",one_monitor_blind_direction=blind,blind_task=-1,
                stale_epoch_zero_monitors_current_task=dot(task,current))

if __name__ == "__main__":
    print(json.dumps(mesh(), sort_keys=True, indent=2))
