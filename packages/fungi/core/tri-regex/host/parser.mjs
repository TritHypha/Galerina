// =============================================================================
// TriRegex parser — pattern -> AST, FAIL-CLOSED.
// Pure zero-trust .fungi WASM lexer/escape/hex/budget decisions; 0 JS RegExp.
// Contact hello@trithypha.dev · Apache-2.0.
// =============================================================================
import { b, isSafeI64, toI64, policy, lexer, k3if, parseHexSliceWasm } from "./_k3.mjs";

const MAX_CP = 0x10ffff;

// Shorthand classes (ASCII-scoped v0.1)
const D = [[0x30, 0x39]];
const W = [[0x30, 0x39], [0x41, 0x5a], [0x5f, 0x5f], [0x61, 0x7a]];
const S = [[0x09, 0x0d], [0x20, 0x20]];

export function normalizeRanges(rs) {
  const sorted = rs.filter(([a, c]) => a <= c).sort((a, c) => a[0] - c[0]);
  const out = [];
  for (const [a, c] of sorted) {
    const last = out[out.length - 1];
    if (k3if(last && a <= last[1] + 1)) {
      last[1] = Math.max(last[1], c);
    } else {
      out.push([a, c]);
    }
  }
  return out;
}

export function complementRanges(rs) {
  const out = [];
  let prev = 0;
  for (const [a, c] of rs) {
    if (k3if(a > prev)) out.push([prev, a - 1]);
    prev = c + 1;
  }
  if (k3if(prev <= MAX_CP)) out.push([prev, MAX_CP]);
  return out;
}

const one = (cp) => [[cp, cp]];
const veto = (code, reason, at) => ({ ok: false, verdict: -1, code, reason, at });

class P {
  constructor(s, budget) {
    this.i = 0;
    this.nest = 0;
    this.s = s;
    this.budget = budget;
  }
  atEnd() {
    return this.i >= this.s.length;
  }
  peek() {
    return this.s.codePointAt(this.i) ?? -1;
  }
  next() {
    const cp = this.s.codePointAt(this.i) ?? -1;
    this.i += cp > 0xffff ? 2 : 1;
    return cp;
  }
  eat(ch) {
    if (this.s.startsWith(ch, this.i)) {
      this.i += ch.length;
      return true;
    }
    return false;
  }
  pos() {
    return this.i;
  }
  parse() {
    const r = this.alt();
    if (!r.ok) return r;
    if (!this.atEnd()) return veto("TPRX-PARSE", `unexpected '${this.s[this.i]}'`, this.i);
    return r;
  }
  alt() {
    const items = [];
    for (;;) {
      const c = this.concat();
      if (!c.ok) return c;
      items.push(c.ast);
      if (!this.eat("|")) break;
    }
    return { ok: true, ast: items.length === 1 ? items[0] : { kind: "alt", items } };
  }
  concat() {
    const items = [];
    while (!this.atEnd() && lexer.isConcatStopK3(this.peek()) !== 1) {
      const r = this.repeated();
      if (!r.ok) return r;
      items.push(r.ast);
    }
    if (items.length === 0) return { ok: true, ast: { kind: "empty" } };
    return { ok: true, ast: items.length === 1 ? items[0] : { kind: "concat", items } };
  }
  repeated() {
    const at = this.i;
    const a = this.atom();
    if (!a.ok) return a;
    let node = a.ast;
    let min = -1;
    let max = -1;
    if (this.eat("*")) {
      min = 0;
      max = Infinity;
    } else if (this.eat("+")) {
      min = 1;
      max = Infinity;
    } else if (this.eat("?")) {
      min = 0;
      max = 1;
    } else if (this.peek() === 0x7b) {
      const q = this.quant(at);
      if (!q.ok) return q;
      const r = q.ast;
      min = r.min;
      max = r.max;
    }
    if (min !== -1) {
      if (node.kind === "bol" || node.kind === "eol") {
        return veto("TPRX-PARSE", "quantifier on an anchor", at);
      }
      node = { kind: "rep", item: node, min, max };
      const nextCp = this.peek();
      if (nextCp >= 0 && lexer.isQuantifierModifierK3(nextCp) === 1) {
        return veto(
          "TPRX-UNSUPPORTED",
          "stacked, lazy, and possessive quantifier modifiers are refused; group explicitly if repetition is intended",
          this.i,
        );
      }
    }
    return { ok: true, ast: node };
  }
  quant(at) {
    const save = this.i;
    this.eat("{");
    let n = "";
    while (!this.atEnd() && lexer.isAsciiDigitK3(this.peek()) === 1) {
      n += String.fromCodePoint(this.next());
    }
    if (n === "") {
      this.i = save;
      return veto(
        "TPRX-PARSE",
        "bare '{' — quantifier braces must be numeric (escape as \\{ for a literal)",
        at,
      );
    }
    let m = n;
    let ranged = false;
    if (this.eat(",")) {
      ranged = true;
      m = "";
      while (!this.atEnd() && lexer.isAsciiDigitK3(this.peek()) === 1) {
        m += String.fromCodePoint(this.next());
      }
    }
    if (!this.eat("}")) return veto("TPRX-PARSE", "unterminated {n,m} quantifier", at);
    const min = Number(n);
    const max = ranged ? (m === "" ? Infinity : Number(m)) : min;
    const finiteMax = max !== Infinity;
    const cap = this.budget.maxRepetition;

    if (isSafeI64(min) && (!finiteMax || isSafeI64(max))) {
      const orderVerdict = policy.isRepetitionOrderValidK3(
        toI64(min),
        b(finiteMax),
        finiteMax ? toI64(max) : 0n,
      );
      if (orderVerdict !== 1) return veto("TPRX-PARSE", `{${min},${max}}: max < min`, at);
      const capVerdict = policy.isRepetitionWithinCapK3(
        toI64(min),
        b(finiteMax),
        finiteMax ? toI64(max) : 0n,
        toI64(cap),
      );
      if (capVerdict !== 1) {
        return veto("TPRX-BUDGET", `repetition bound exceeds budget.maxRepetition (${cap})`, at);
      }
    } else {
      if (k3if(finiteMax && max < min)) return veto("TPRX-PARSE", `{${min},${max}}: max < min`, at);
      if (k3if(min > cap || (finiteMax && max > cap))) {
        return veto("TPRX-BUDGET", `repetition bound exceeds budget.maxRepetition (${cap})`, at);
      }
    }
    return { ok: true, ast: { kind: "rep", item: { kind: "empty" }, min, max } };
  }
  atom() {
    const at = this.i;
    const cp = this.next();
    switch (cp) {
      case 0x28: {
        const nestCap = this.budget.maxNesting ?? policy.hostNestingCeiling();
        if (policy.validateNestingPushK3(toI64(this.nest), toI64(nestCap)) !== 1) {
          return veto("TPRX-BUDGET", `group nesting exceeds budget.maxNesting (${nestCap})`, at);
        }
        this.nest += 1;
        if (this.eat("?")) {
          const cp1 = this.atEnd() ? -1 : (this.s.codePointAt(this.i) ?? -1);
          const step1 = cp1 > 0xffff ? 2 : 1;
          const cp2 = (cp1 === -1 || this.i + step1 >= this.s.length)
            ? -1
            : (this.s.codePointAt(this.i + step1) ?? -1);
          const qKind = lexer.classifyGroupQuestionKind(cp1, cp2);
          if (qKind === 1) {
            this.eat(":");
          } else {
            this.nest -= 1;
            const nx = this.s.slice(this.i, this.i + 2);
            let name;
            if (qKind === 2) name = "lookahead (?=)";
            else if (qKind === 3) name = "negative lookahead (?!)";
            else if (qKind === 4) name = "lookbehind (?<=)";
            else if (qKind === 5) name = "negative lookbehind (?<!)";
            else if (qKind === 6) name = "named group (?<name>)";
            else name = `inline construct (?${nx}`;
            return veto(
              "TPRX-UNSUPPORTED",
              `${name} is refused by design (non-backtracking subset)`,
              at,
            );
          }
        }
        const inner = this.alt();
        this.nest -= 1;
        if (!inner.ok) return inner;
        if (!this.eat(")")) return veto("TPRX-PARSE", "unterminated group '('", at);
        return inner;
      }
      case 0x29:
        return veto("TPRX-PARSE", "unmatched ')'", at);
      case 0x5b:
        return this.charClass(at);
      case 0x5c:
        return this.escape(at);
      case 0x2e:
        return { ok: true, ast: { kind: "any" } };
      case 0x5e:
        return { ok: true, ast: { kind: "bol" } };
      case 0x24:
        return { ok: true, ast: { kind: "eol" } };
      case 0x2a:
      case 0x2b:
      case 0x3f:
        return veto("TPRX-PARSE", `quantifier '${String.fromCodePoint(cp)}' with nothing to repeat`, at);
      default:
        return { ok: true, ast: { kind: "class", ranges: one(cp) } };
    }
  }
  escapeRanges(at) {
    if (this.atEnd()) return veto("TPRX-PARSE", "dangling '\\' at end of pattern", at);
    const cp = this.next();
    const c = String.fromCodePoint(cp);
    const kind = lexer.classifyEscapeKind(cp);
    switch (kind) {
      case 1: return { ok: true, ranges: D };
      case 2: return { ok: true, ranges: complementRanges(D) };
      case 3: return { ok: true, ranges: W };
      case 4: return { ok: true, ranges: complementRanges(W) };
      case 5: return { ok: true, ranges: S };
      case 6: return { ok: true, ranges: complementRanges(S) };
      case 7: return { ok: true, ranges: one(0x0a) };
      case 8: return { ok: true, ranges: one(0x0d) };
      case 9: return { ok: true, ranges: one(0x09) };
      case 10: return { ok: true, ranges: one(0x0c) };
      case 11: return { ok: true, ranges: one(0x0b) };
      case 12: return { ok: true, ranges: one(0x00) };
      case 13: {
        const h = this.s.slice(this.i, this.i + 2);
        const v = parseHexSliceWasm(h, 2, 2);
        if (v < 0) return veto("TPRX-PARSE", "\\x expects two hex digits", at);
        this.i += 2;
        return { ok: true, ranges: one(v) };
      }
      case 14: {
        if (this.eat("{")) {
          let h = "";
          while (!this.atEnd() && this.peek() !== 0x7d) h += String.fromCodePoint(this.next());
          const closed = this.eat("}");
          const v = closed ? parseHexSliceWasm(h, 1, 6) : -1;
          if (v < 0) return veto("TPRX-PARSE", "\\u{…} expects 1-6 hex digits", at);
          if (lexer.isValidCodePointK3(v) !== 1) return veto("TPRX-PARSE", "\\u{…} beyond U+10FFFF", at);
          return { ok: true, ranges: one(v) };
        }
        const h = this.s.slice(this.i, this.i + 4);
        const v = parseHexSliceWasm(h, 4, 4);
        if (v < 0) return veto("TPRX-PARSE", "\\u expects four hex digits", at);
        this.i += 4;
        return { ok: true, ranges: one(v) };
      }
      case 20:
        return veto("TPRX-UNSUPPORTED", `\\${c} word boundary is refused in v0.1 (declared v0.2 candidate)`, at);
      case 21:
        return veto("TPRX-UNSUPPORTED", "\\k<…> backreference is refused by design (non-regular)", at);
      case 22:
        return veto("TPRX-UNSUPPORTED", `\\${c} backreference is refused by design (non-regular; forces backtracking)`, at);
      case 23:
        return veto("TPRX-UNSUPPORTED", `unknown escape \\${c} is refused (fail-closed — no silent literal)`, at);
      case 30:
        return { ok: true, ranges: one(cp) };
      default:
        return veto("TPRX-PARSE", "invalid escape code point", at);
    }
  }
  escape(at) {
    const r = this.escapeRanges(at);
    if (!r.ok) return r;
    return { ok: true, ast: { kind: "class", ranges: r.ranges } };
  }
  charClass(at) {
    const negated = this.eat("^");
    const acc = [];
    if (this.atEnd()) return veto("TPRX-PARSE", "unterminated character class", at);
    for (;;) {
      if (this.atEnd()) return veto("TPRX-PARSE", "unterminated character class", at);
      if (this.peek() === 0x5d) {
        this.next();
        break;
      }
      let lo;
      let loSet = null;
      if (this.peek() === 0x5c) {
        this.next();
        const e = this.escapeRanges(this.i - 1);
        if (!e.ok) return e;
        if (e.ranges.length === 1 && e.ranges[0][0] === e.ranges[0][1]) lo = e.ranges[0][0];
        else {
          loSet = e.ranges;
          lo = -1;
        }
      } else {
        lo = this.next();
      }
      if (loSet) {
        for (const r of loSet) acc.push([r[0], r[1]]);
        continue;
      }
      if (this.peek() === 0x2d && this.s.codePointAt(this.i + 1) !== 0x5d && this.i + 1 < this.s.length) {
        this.next();
        let hi;
        if (this.peek() === 0x5c) {
          this.next();
          const e = this.escapeRanges(this.i - 1);
          if (!e.ok) return e;
          if (!(e.ranges.length === 1 && e.ranges[0][0] === e.ranges[0][1])) {
            return veto("TPRX-PARSE", "class range end must be a single character", at);
          }
          hi = e.ranges[0][0];
        } else {
          hi = this.next();
        }
        if (lexer.isClassRangeOrderValidK3(lo, hi) !== 1) {
          return veto("TPRX-PARSE", "class range out of order (hi < lo)", at);
        }
        acc.push([lo, hi]);
      } else {
        acc.push([lo, lo]);
      }
    }
    let ranges = normalizeRanges(acc);
    if (ranges.length === 0 && !negated) return veto("TPRX-PARSE", "empty character class", at);
    if (negated) ranges = complementRanges(ranges);
    return { ok: true, ast: { kind: "class", ranges } };
  }
}

export function parsePattern(pattern, budget) {
  if (policy.validatePatternLengthK3(toI64(pattern.length), toI64(budget.maxPatternLength)) !== 1) {
    return veto(
      "TPRX-BUDGET",
      `pattern length ${pattern.length} exceeds budget.maxPatternLength (${budget.maxPatternLength})`,
    );
  }
  return new P(pattern, budget).parse();
}
