"""Reader check of two printed calculations. Python 3, standard library only."""
from collections import Counter
from fractions import Fraction as F
from itertools import product
from math import factorial, log2
import json


def cbd_counts(eta):
    # Enumerate fair input bits directly, without using the paper's binomial formula.
    counts = Counter()
    for bits in product((0, 1), repeat=2 * eta):
        counts[sum(bits[:eta]) - sum(bits[eta:])] += 1
    return counts


def product_counts(left, right):
    counts = Counter()
    for x, n in left.items():
        for y, m in right.items():
            counts[x * y] += n * m
    return counts


def exp_interval(t):
    # Positive Taylor series: ratios after degree 20 are at most t/22.
    partial = sum(t**j / factorial(j) for j in range(21))
    upper = partial + (t**21 / factorial(21)) / (1 - t/22)
    den = 10**16
    return F((partial * den).__floor__(), den), F((upper * den).__ceil__(), den)


def moment_interval(counts, base):
    low, high = base
    lower = sum(weight * (low if k >= 0 else high)**k for k, weight in counts.items()) / counts.total()
    upper = sum(weight * (high if k >= 0 else low)**k for k, weight in counts.items()) / counts.total()
    scale = 10**14
    return F((lower * scale).__floor__(), scale), F((upper * scale).__ceil__(), scale)


def threshold_test(moments, base, threshold):
    # The true two-sided, union-bounded Chernoff expression lies between these fractions.
    lo = 512 * (moments[0][0] * moments[1][0])**512 * moments[2][0] / base[1]**threshold
    hi = 512 * (moments[0][1] * moments[1][1])**512 * moments[2][1] / base[0]**threshold
    scale = 10**12
    low_mantissa = F((lo * 2**227 * scale).__floor__(), scale)
    high_mantissa = F((hi * 2**227 * scale).__ceil__(), scale)
    return low_mantissa, high_mantissa


def noise():
    cbd3, cbd2 = cbd_counts(3), cbd_counts(2)
    laws = (product_counts(cbd3,cbd3), product_counts(cbd3,cbd2), cbd2)
    assert [d.total() for d in laws] == [4096,1024,16]
    assert all(d[k] == d[-k] for d in laws for k in d)
    base = exp_interval(F(9,25))
    intervals = [moment_interval(d, base) for d in laws]
    false_caps = (F(117,100), F(110,100), F(106,100))
    assert all(lo > cap for (lo,_),cap in zip(intervals,false_caps))
    low, high = threshold_test(intervals, base, 832)
    # log2 B < -227.54 iff (B*2^227)^50*2^27 < 1.
    assert high**50 * 2**27 < 1
    assert low**100 * 2**55 > 1  # log2 B > -227.55
    mutant_low, _ = threshold_test(intervals, base, 831)
    assert mutant_low**2 * 2 > 1  # altered failure threshold fails the <2^-227.5 check
    return {"exp_0p36_interval":[str(x) for x in base],
            "moment_fractions":[[str(x) for x in pair] for pair in intervals],
            "moment_lower_decimal":[float(p[0]) for p in intervals],
            "normalized_B_2pow227_interval":[str(low),str(high)],
            "log2_B_approx":log2(float((low+high)/2))-227,
            "certified":"2^-227.55 < B < 2^-227.54 < 2^-227.5",
            "conditional_event_probability":"at most B, no lower bound",
            "mutant_change":"832 to 831","mutant_fails_weaker_target":True}


def rounds():
    rows=[]
    for rank,du,dv,eta in ((2,10,4,3),(3,10,4,2),(4,11,5,2)):
        ct_bytes=32*(rank*du+dv)
        blocks=(32+ct_bytes)//136+1
        m=(rank+1)*256
        validation=6+24+24*((64*eta+135)//136)+1+6+(m-1).bit_length()
        # Topological edges are explicit so serializing the two branches is a real mutant.
        def finish(join):
            return join(validation,24*blocks)+1
        shared=finish(max)
        opened=shared+1
        serial=finish(lambda a,b:a+b)
        assert serial>opened
        rows.append(dict(rank=rank,ciphertext_bytes=ct_bytes,SHAKE_blocks=blocks,
                         fallback=24*blocks,validation=validation,shared=shared,opened=opened,
                         serial_mutant=serial))
    abstract=[145,218,290]
    tables=[145,217,289]
    assert [r["shared"] for r in rows]==tables
    assert all(abstract!=[r[stage] for r in rows] for stage in ("shared","opened"))
    return rows


def authorize(evidence):
    # Strong Kleene conjunction on public evidence only. No ciphertext is processed.
    if type(evidence) not in (tuple, list):
        return "HOLD"
    if any(type(value) is str and value == "FALSE" for value in evidence):
        return "DENY"
    labels = ("FALSE", "UNKNOWN", "TRUE")
    if len(evidence) != 3 or any(type(value) is not str or value not in labels for value in evidence):
        return "HOLD"
    if "UNKNOWN" in evidence:
        return "HOLD"
    return "ALLOW"


def budget_gate(stage, budget, row):
    if stage not in ("shared","opened"):
        return "UNKNOWN"
    return "TRUE" if row[stage]<=budget else "FALSE"


def governance(row):
    # Only the synthetic test driver varies the private-world label.
    labels=("TRUE","FALSE","UNKNOWN")
    pairs=0
    detected=0
    for public in product(labels,repeat=3):
        def observe(world, mutant=False):
            decision = authorize(public)
            # A synthetic tag checks that worlds actually differ internally.
            internal_tag = "candidate" if world else "fallback"
            public_trace = ("preflight", decision)
            if mutant and decision == "ALLOW" and world:
                public_trace = ("preflight", "DENY")
            return internal_tag, public_trace
        first, second = observe(False), observe(True)
        assert first[0] != second[0] and first[1] == second[1]
        bad_first, bad_second = observe(False, True), observe(True, True)
        pairs += 1
        detected += bad_first[1] != bad_second[1]
    axis={stage:authorize(("TRUE","TRUE",budget_gate(stage,217,row))) for stage in ("shared","opened","unspecified")}
    assert axis=={"shared":"ALLOW","opened":"DENY","unspecified":"HOLD"}
    assert detected==1 and authorize(("TRUE","UNKNOWN","TRUE"))=="HOLD"
    malformed = [authorize(value) for value in ((), ("TRUE","TRUE"), ("TRUE","TRUE","UNRECOGNIZED"), ("FALSE",), None)]
    assert malformed == ["HOLD", "HOLD", "HOLD", "DENY", "HOLD"]
    return {"three_public_predicates":27,"two_world_pairs":pairs,"leak_mutant_detected":detected,
            "A768_budget_217":axis,"malformed_public_evidence":malformed,"scope":"public symbolic model, no runtime or packing measurement"}


if __name__=="__main__":
    r=rounds()
    print(json.dumps(dict(rounds=r,noise=noise(),policy=governance(r[1])),sort_keys=True,indent=2))
