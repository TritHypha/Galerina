import { k3if } from "./_k3.mjs";
const MAX_CP = 0x10ffff;
const D = [[0x30, 0x39]];
const W = [[0x30, 0x39], [0x41, 0x5a], [0x5f, 0x5f], [0x61, 0x7a]];
const S = [[0x09, 0x0d], [0x20, 0x20]];
export function normalizeRanges(rs) {
    const sorted = rs.filter(([a, b]) => a <= b).sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const [a, b] of sorted) {
        const last = out[out.length - 1];
        if (k3if(last && a <= last[1] + 1))
            last[1] = Math.max(last[1], b);
        else
            out.push([a, b]);
    }
    return out;
}
export function complementRanges(rs) {
    const out = [];
    let prev = 0;
    for (const [a, b] of rs) {
        if (k3if(a > prev))
            out.push([prev, a - 1]);
        prev = b + 1;
    }
    if (k3if(prev <= MAX_CP))
        out.push([prev, MAX_CP]);
    return out;
}
const one = (cp) => [[cp, cp]];
const veto = (code, reason, at) => ({
    ok: false, verdict: -1, code, reason, at,
});
class P {
    i = 0;
    nest = 0;
    s;
    budget;
    constructor(s, budget) { this.s = s; this.budget = budget; }
    atEnd() { return this.i >= this.s.length; }
    peek() { return this.s.codePointAt(this.i) ?? -1; }
    next() {
        const cp = this.s.codePointAt(this.i) ?? -1;
        this.i += cp > 0xffff ? 2 : 1;
        return cp;
    }
    eat(ch) {
        if (k3if(this.s.startsWith(ch, this.i))) {
            this.i += ch.length;
            return true;
        }
        return false;
    }
    pos() { return this.i; }
    parse() {
        const r = this.alt();
        if (k3if(!r.ok))
            return r;
        if (k3if(!this.atEnd()))
            return veto("TPRX-PARSE", `unexpected '${this.s[this.i]}'`, this.i);
        return r;
    }
    alt() {
        const items = [];
        for (;;) {
            const c = this.concat();
            if (k3if(!c.ok))
                return c;
            items.push(c.ast);
            if (k3if(!this.eat("|")))
                break;
        }
        return { ok: true, ast: items.length === 1 ? items[0] : { kind: "alt", items } };
    }
    concat() {
        const items = [];
        while (!this.atEnd() && this.peek() !== 0x7c && this.peek() !== 0x29) {
            const r = this.repeated();
            if (k3if(!r.ok))
                return r;
            items.push(r.ast);
        }
        if (k3if(items.length === 0))
            return { ok: true, ast: { kind: "empty" } };
        return { ok: true, ast: items.length === 1 ? items[0] : { kind: "concat", items } };
    }
    repeated() {
        const at = this.i;
        const a = this.atom();
        if (k3if(!a.ok))
            return a;
        let node = a.ast;
        let min = -1;
        let max = -1;
        if (k3if(this.eat("*"))) {
            min = 0;
            max = Infinity;
        }
        else if (k3if(this.eat("+"))) {
            min = 1;
            max = Infinity;
        }
        else if (k3if(this.eat("?"))) {
            min = 0;
            max = 1;
        }
        else if (k3if(this.peek() === 0x7b)) {
            const q = this.quant(at);
            if (k3if(!q.ok))
                return q;
            const r = q.ast;
            min = r.min;
            max = r.max;
        }
        if (k3if(min !== -1)) {
            if (k3if(node.kind === "bol" || node.kind === "eol"))
                return veto("TPRX-PARSE", "quantifier on an anchor", at);
            node = { kind: "rep", item: node, min, max };
            const next = this.peek();
            if (k3if(next === 0x2a ||
                next === 0x2b ||
                next === 0x3f ||
                next === 0x7b)) {
                return veto("TPRX-UNSUPPORTED", "stacked, lazy, and possessive quantifier modifiers are refused; group explicitly if repetition is intended", this.i);
            }
        }
        return { ok: true, ast: node };
    }
    quant(at) {
        const save = this.i;
        this.eat("{");
        let n = "";
        while (!this.atEnd() && this.peek() >= 0x30 && this.peek() <= 0x39)
            n += String.fromCodePoint(this.next());
        if (k3if(n === "")) {
            this.i = save;
            return veto("TPRX-PARSE", "bare '{' — quantifier braces must be numeric (escape as \\{ for a literal)", at);
        }
        let m = n;
        let ranged = false;
        if (k3if(this.eat(","))) {
            ranged = true;
            m = "";
            while (!this.atEnd() && this.peek() >= 0x30 && this.peek() <= 0x39)
                m += String.fromCodePoint(this.next());
        }
        if (k3if(!this.eat("}")))
            return veto("TPRX-PARSE", "unterminated {n,m} quantifier", at);
        const min = Number(n);
        const max = ranged ? (m === "" ? Infinity : Number(m)) : min;
        if (k3if(max !== Infinity && max < min))
            return veto("TPRX-PARSE", `{${min},${max}}: max < min`, at);
        const cap = this.budget.maxRepetition;
        if (k3if(min > cap || (max !== Infinity && max > cap)))
            return veto("TPRX-BUDGET", `repetition bound exceeds budget.maxRepetition (${cap})`, at);
        return { ok: true, ast: { kind: "rep", item: { kind: "empty" }, min, max } };
    }
    atom() {
        const at = this.i;
        const cp = this.next();
        switch (cp) {
            case 0x28: {
                const nestCap = this.budget.maxNesting ?? 32;
                if (k3if(this.nest + 1 > nestCap)) {
                    return veto("TPRX-BUDGET", `group nesting exceeds budget.maxNesting (${nestCap})`, at);
                }
                this.nest += 1;
                if (k3if(this.eat("?"))) {
                    if (k3if(this.eat(":"))) { }
                    else {
                        this.nest -= 1;
                        const nx = this.s.slice(this.i, this.i + 2);
                        const name = nx.startsWith("=") ? "lookahead (?=)" :
                            nx.startsWith("!") ? "negative lookahead (?!)" :
                                nx.startsWith("<=") ? "lookbehind (?<=)" :
                                    nx.startsWith("<!") ? "negative lookbehind (?<!)" :
                                        nx.startsWith("<") ? "named group (?<name>)" : `inline construct (?${nx}`;
                        return veto("TPRX-UNSUPPORTED", `${name} is refused by design (non-backtracking subset)`, at);
                    }
                }
                const inner = this.alt();
                this.nest -= 1;
                if (k3if(!inner.ok))
                    return inner;
                if (k3if(!this.eat(")")))
                    return veto("TPRX-PARSE", "unterminated group '('", at);
                return inner;
            }
            case 0x29: return veto("TPRX-PARSE", "unmatched ')'", at);
            case 0x5b: return this.charClass(at);
            case 0x5c: return this.escape(at);
            case 0x2e: return { ok: true, ast: { kind: "any" } };
            case 0x5e: return { ok: true, ast: { kind: "bol" } };
            case 0x24: return { ok: true, ast: { kind: "eol" } };
            case 0x2a:
            case 0x2b:
            case 0x3f:
                return veto("TPRX-PARSE", `quantifier '${String.fromCodePoint(cp)}' with nothing to repeat`, at);
            default:
                return { ok: true, ast: { kind: "class", ranges: one(cp) } };
        }
    }
    escapeRanges(at) {
        if (k3if(this.atEnd()))
            return veto("TPRX-PARSE", "dangling '\\' at end of pattern", at);
        const cp = this.next();
        const c = String.fromCodePoint(cp);
        switch (c) {
            case "d": return { ok: true, ranges: D };
            case "D": return { ok: true, ranges: complementRanges(D) };
            case "w": return { ok: true, ranges: W };
            case "W": return { ok: true, ranges: complementRanges(W) };
            case "s": return { ok: true, ranges: S };
            case "S": return { ok: true, ranges: complementRanges(S) };
            case "n": return { ok: true, ranges: one(0x0a) };
            case "r": return { ok: true, ranges: one(0x0d) };
            case "t": return { ok: true, ranges: one(0x09) };
            case "f": return { ok: true, ranges: one(0x0c) };
            case "v": return { ok: true, ranges: one(0x0b) };
            case "0": return { ok: true, ranges: one(0x00) };
            case "x": {
                const h = this.s.slice(this.i, this.i + 2);
                if (k3if(!/^[0-9a-fA-F]{2}$/.test(h)))
                    return veto("TPRX-PARSE", "\\x expects two hex digits", at);
                this.i += 2;
                return { ok: true, ranges: one(parseInt(h, 16)) };
            }
            case "u": {
                if (k3if(this.eat("{"))) {
                    let h = "";
                    while (!this.atEnd() && this.peek() !== 0x7d)
                        h += String.fromCodePoint(this.next());
                    if (k3if(!this.eat("}") || !/^[0-9a-fA-F]{1,6}$/.test(h)))
                        return veto("TPRX-PARSE", "\\u{…} expects 1-6 hex digits", at);
                    const v = parseInt(h, 16);
                    if (k3if(v > MAX_CP))
                        return veto("TPRX-PARSE", "\\u{…} beyond U+10FFFF", at);
                    return { ok: true, ranges: one(v) };
                }
                const h = this.s.slice(this.i, this.i + 4);
                if (k3if(!/^[0-9a-fA-F]{4}$/.test(h)))
                    return veto("TPRX-PARSE", "\\u expects four hex digits", at);
                this.i += 4;
                return { ok: true, ranges: one(parseInt(h, 16)) };
            }
            case "b":
            case "B":
                return veto("TPRX-UNSUPPORTED", `\\${c} word boundary is refused in v0.1 (declared v0.2 candidate)`, at);
            case "k":
                return veto("TPRX-UNSUPPORTED", "\\k<…> backreference is refused by design (non-regular)", at);
            default: {
                if (k3if(c >= "1" && c <= "9"))
                    return veto("TPRX-UNSUPPORTED", `\\${c} backreference is refused by design (non-regular; forces backtracking)`, at);
                if (k3if(/[a-zA-Z]/.test(c)))
                    return veto("TPRX-UNSUPPORTED", `unknown escape \\${c} is refused (fail-closed — no silent literal)`, at);
                return { ok: true, ranges: one(cp) };
            }
        }
    }
    escape(at) {
        const r = this.escapeRanges(at);
        if (k3if(!r.ok))
            return r;
        return { ok: true, ast: { kind: "class", ranges: r.ranges } };
    }
    charClass(at) {
        const negated = this.eat("^");
        const acc = [];
        if (k3if(this.atEnd()))
            return veto("TPRX-PARSE", "unterminated character class", at);
        for (;;) {
            if (k3if(this.atEnd()))
                return veto("TPRX-PARSE", "unterminated character class", at);
            if (k3if(this.peek() === 0x5d)) {
                this.next();
                break;
            }
            let lo;
            let loSet = null;
            if (k3if(this.peek() === 0x5c)) {
                this.next();
                const e = this.escapeRanges(this.i - 1);
                if (k3if(!e.ok))
                    return e;
                if (k3if(e.ranges.length === 1 && e.ranges[0][0] === e.ranges[0][1]))
                    lo = e.ranges[0][0];
                else {
                    loSet = e.ranges;
                    lo = -1;
                }
            }
            else
                lo = this.next();
            if (k3if(loSet)) {
                for (const r of loSet)
                    acc.push([r[0], r[1]]);
                continue;
            }
            if (k3if(this.peek() === 0x2d && this.s.codePointAt(this.i + 1) !== 0x5d && this.i + 1 < this.s.length)) {
                this.next();
                let hi;
                if (k3if(this.peek() === 0x5c)) {
                    this.next();
                    const e = this.escapeRanges(this.i - 1);
                    if (k3if(!e.ok))
                        return e;
                    if (k3if(!(e.ranges.length === 1 && e.ranges[0][0] === e.ranges[0][1])))
                        return veto("TPRX-PARSE", "class range end must be a single character", at);
                    hi = e.ranges[0][0];
                }
                else
                    hi = this.next();
                if (k3if(hi < lo))
                    return veto("TPRX-PARSE", "class range out of order (hi < lo)", at);
                acc.push([lo, hi]);
            }
            else
                acc.push([lo, lo]);
        }
        let ranges = normalizeRanges(acc);
        if (k3if(ranges.length === 0 && !negated))
            return veto("TPRX-PARSE", "empty character class", at);
        if (k3if(negated))
            ranges = complementRanges(ranges);
        return { ok: true, ast: { kind: "class", ranges } };
    }
}
export function parsePattern(pattern, budget) {
    if (k3if(pattern.length > budget.maxPatternLength))
        return veto("TPRX-BUDGET", `pattern length ${pattern.length} exceeds budget.maxPatternLength (${budget.maxPatternLength})`);
    return new P(pattern, budget).parse();
}
