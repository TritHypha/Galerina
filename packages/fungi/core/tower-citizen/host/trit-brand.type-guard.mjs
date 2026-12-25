import { Verdict, vAnd } from "./three-valued-governance.mjs";
import { asTrit, sumTrit } from "./tpl-simulator.mjs";
export function __tritBrandTypeGate() {
    const v = Verdict.ALLOW;
    const t = asTrit(1);
    sumTrit(v, v);
    vAnd(t, t);
    sumTrit(t, t);
    vAnd(v, v);
}
