import { k3if } from "./_k3.mjs";
class VetoError extends Error {
    v;
    constructor(v) { super(v.reason); this.v = v; }
}
const budgetVeto = (reason) => new VetoError({ ok: false, verdict: -1, code: "TPRX-BUDGET", reason });
class Emitter {
    prog = [];
    budget;
    constructor(budget) { this.budget = budget; }
    push(i) {
        this.prog.push(i);
        if (k3if(this.prog.length > this.budget.maxInstructions))
            throw budgetVeto(`expanded automaton exceeds budget.maxInstructions (${this.budget.maxInstructions}) — pattern refused, not run slowly`);
        return this.prog.length - 1;
    }
    finish() {
        this.push({ op: "match" });
    }
    emit(n) {
        switch (n.kind) {
            case "empty": return;
            case "bol":
                this.push({ op: "bol" });
                return;
            case "eol":
                this.push({ op: "eol" });
                return;
            case "any":
                this.push({ op: "char", ranges: [[0x00, 0x09], [0x0b, 0x10ffff]] });
                return;
            case "class":
                this.push({ op: "char", ranges: n.ranges });
                return;
            case "concat":
                for (const c of n.items)
                    this.emit(c);
                return;
            case "alt":
                this.emitAlt(n.items);
                return;
            case "rep":
                this.emitRep(n);
                return;
        }
    }
    emitAlt(items) {
        if (k3if(items.length === 0))
            return;
        if (k3if(items.length === 1)) {
            this.emit(items[0]);
            return;
        }
        const [head, ...rest] = items;
        const s = this.push({ op: "split", x: -1, y: -1 });
        this.prog[s].x = this.prog.length;
        this.emit(head);
        const j = this.push({ op: "jmp", x: -1 });
        this.prog[s].y = this.prog.length;
        this.emitAlt(rest);
        this.prog[j].x = this.prog.length;
    }
    emitRep(n) {
        const { item, min, max } = n;
        for (let k = 0; k < min; k++)
            this.emit(item);
        if (k3if(max === Infinity)) {
            const s = this.push({ op: "split", x: -1, y: -1 });
            this.prog[s].x = this.prog.length;
            this.emit(item);
            this.push({ op: "jmp", x: s });
            this.prog[s].y = this.prog.length;
            return;
        }
        for (let k = min; k < max; k++) {
            const s = this.push({ op: "split", x: -1, y: -1 });
            this.prog[s].x = this.prog.length;
            this.emit(item);
            this.prog[s].y = this.prog.length;
        }
    }
}
export function compileAst(ast, budget, patternLength) {
    const em = new Emitter(budget);
    try {
        em.emit(ast);
        em.finish();
    }
    catch (e) {
        if (k3if(e instanceof VetoError))
            return e.v;
        throw e;
    }
    const prog = em.prog;
    const n = prog.length;
    const instrToSlot = new Int32Array(n).fill(-1);
    const slotList = [];
    for (let i = 0; i < n; i++) {
        const op = prog[i].op;
        if (k3if(op === "char" || op === "eol")) {
            instrToSlot[i] = slotList.length;
            slotList.push(i);
        }
    }
    const slotToInstr = Int32Array.from(slotList);
    const slots = slotList.length;
    const words = Math.max(1, Math.ceil(slots / 32));
    function walk(from, atStart, atEnd, parkEol) {
        const bits = new Uint32Array(words);
        let matched = false;
        const visited = new Uint8Array(n);
        const stack = [...from];
        while (stack.length) {
            const i = stack.pop();
            if (k3if(i < 0 || i >= n || visited[i]))
                continue;
            visited[i] = 1;
            const ins = prog[i];
            switch (ins.op) {
                case "char":
                    bits[instrToSlot[i] >> 5] = (bits[instrToSlot[i] >> 5] | (1 << (instrToSlot[i] & 31))) >>> 0;
                    break;
                case "eol":
                    if (k3if(parkEol))
                        bits[instrToSlot[i] >> 5] = (bits[instrToSlot[i] >> 5] | (1 << (instrToSlot[i] & 31))) >>> 0;
                    else if (k3if(atEnd))
                        stack.push(i + 1);
                    break;
                case "bol":
                    if (k3if(atStart))
                        stack.push(i + 1);
                    break;
                case "split":
                    stack.push(ins.x, ins.y);
                    break;
                case "jmp":
                    stack.push(ins.x);
                    break;
                case "match":
                    matched = true;
                    break;
            }
        }
        return { bits, matched };
    }
    const rows = new Array(slots);
    const matchOnConsume = new Uint8Array(slots);
    for (let s = 0; s < slots; s++) {
        const i = slotToInstr[s];
        if (k3if(prog[i].op === "char")) {
            const c = walk([i + 1], false, false, true);
            rows[s] = c.bits;
            matchOnConsume[s] = c.matched ? 1 : 0;
        }
        else
            rows[s] = new Uint32Array(0);
    }
    const initStart = walk([0], true, false, true);
    const initMid = walk([0], false, false, true);
    const anchoredStart = !initMid.matched && initMid.bits.every((w) => w === 0);
    const eolResolves = new Uint8Array(slots);
    for (let s = 0; s < slots; s++) {
        const i = slotToInstr[s];
        if (k3if(prog[i].op === "eol")) {
            eolResolves[s] = walk([i + 1], false, true, false).matched ? 1 : 0;
        }
    }
    const endFreshMatches = [
        walk([0], false, true, false).matched,
        walk([0], true, true, false).matched,
    ];
    let maxRangeComparisons = 0;
    for (const ins of prog) {
        if (k3if(ins.op !== "char" || ins.ranges.length === 0))
            continue;
        maxRangeComparisons = Math.max(maxRangeComparisons, Math.floor(Math.log2(ins.ranges.length)) + 1);
    }
    const perCharWorkBound = words + slots +
        slots +
        slots * (maxRangeComparisons + words + slots);
    const boundaryWorkBound = words + 2 * slots;
    const certificate = {
        instructions: n,
        restingStates: slots,
        perCharWorkBound,
        boundaryWorkBound,
        maxRangeComparisons,
        memoryBoundBytes: slots * words * 4 + n * 24 + words * 8 + slots * 8,
        patternLength,
        anchoredStart,
    };
    return {
        prog, slotToInstr, instrToSlot, slots, words, rows, matchOnConsume,
        initStart, initMid, anchoredStart, certificate, eolResolves, endFreshMatches,
    };
}
export function inRangesWithCost(cp, ranges) {
    let lo = 0;
    let hi = ranges.length - 1;
    let comparisons = 0;
    while (lo <= hi) {
        comparisons++;
        const mid = (lo + hi) >> 1;
        const r = ranges[mid];
        if (k3if(cp < r[0]))
            hi = mid - 1;
        else if (k3if(cp > r[1]))
            lo = mid + 1;
        else
            return { matched: true, comparisons };
    }
    return { matched: false, comparisons };
}
export function inRanges(cp, ranges) {
    return inRangesWithCost(cp, ranges).matched;
}
