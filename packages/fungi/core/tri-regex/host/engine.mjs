// =============================================================================
// TriRegex engine — non-backtracking streaming state-set simulation.
// Streaming verdicts, latch semantics, early exit, fresh-start injection, and
// K3 end-of-stream collapse are decided by zero-import WASM policies.
// Contact hello@trithypha.dev · Apache-2.0.
// =============================================================================
import { inRangesWithCost } from "./compile.mjs";
import { b, toI64, engine } from "./_k3.mjs";

const INF = 0x7fffffff;

export const NO_CHAR_RANGES = Object.freeze([]);

export class TriMatcher {
  constructor(c, uniformScan) {
    this.c = c;
    this.uniformScan = uniformScan;
  }
  test(input) {
    const s = this.stream();
    s.feed(input);
    const out = s.end();
    return { ...out, stats: s.stats() };
  }
  tables() {
    const c = this.c;
    const charRanges = [];
    const eolSlot = [];
    const rows = [];
    const matchOnConsume = [];
    const eolResolves = [];
    for (let s = 0; s < c.slots; s++) {
      const instr = c.prog[c.slotToInstr[s]];
      charRanges.push(
        instr.op === "char"
          ? Object.freeze(instr.ranges.map((r) => Object.freeze([r[0], r[1]])))
          : NO_CHAR_RANGES,
      );
      eolSlot.push(instr.op === "eol");
      rows.push(Object.freeze(Array.from(c.rows[s] ?? new Uint32Array(0))));
      matchOnConsume.push((c.matchOnConsume[s] ?? 0) !== 0);
      eolResolves.push((c.eolResolves[s] ?? 0) !== 0);
    }
    return Object.freeze({
      slots: c.slots,
      words: c.words,
      charRanges: Object.freeze(charRanges),
      eolSlot: Object.freeze(eolSlot),
      rows: Object.freeze(rows),
      matchOnConsume: Object.freeze(matchOnConsume),
      initStart: Object.freeze({ bits: Object.freeze(Array.from(c.initStart.bits)), matched: c.initStart.matched }),
      initMid: Object.freeze({ bits: Object.freeze(Array.from(c.initMid.bits)), matched: c.initMid.matched }),
      anchoredStart: c.anchoredStart,
      eolResolves: Object.freeze(eolResolves),
      endFreshMatches: Object.freeze([c.endFreshMatches[0], c.endFreshMatches[1]]),
    });
  }
  stream() {
    const c = this.c;
    const words = c.words;
    let cur = new Uint32Array(words);
    let nxt = new Uint32Array(words);
    let curStart = new Int32Array(c.slots).fill(INF);
    let nxtStart = new Int32Array(c.slots).fill(INF);
    let pos = 0;
    let matched = false;
    let matchStart = INF;
    let matchEnd = -1;
    let curMinStart = INF;
    let impossible = false;
    const stats = { chars: 0, steps: 0, maxActive: 0 };
    let ended;

    cur.set(c.initStart.bits);
    stats.steps += words;
    for (let s = 0; s < c.slots; s++) {
      stats.steps++;
      if ((cur[s >> 5] >>> (s & 31)) & 1) {
        curStart[s] = 0;
        curMinStart = 0;
      }
    }
    if (c.initStart.matched) {
      matched = true;
      matchStart = 0;
      matchEnd = 0;
    }

    const latch = (st, en) => {
      if (engine.shouldLatchSpanK3(b(matched), toI64(st), toI64(en), toI64(matchStart), toI64(matchEnd)) === 1) {
        matched = true;
        matchStart = st;
        matchEnd = en;
      }
    };

    const feedChar = (cp) => {
      if (engine.shouldEarlyExitK3(b(matched), b(this.uniformScan), toI64(curMinStart), toI64(matchStart)) === 1) {
        pos++;
        stats.chars++;
        return;
      }
      if (engine.shouldInjectFreshStartK3(toI64(pos), b(c.anchoredStart), b(matched)) === 1) {
        const im = c.initMid;
        for (let w = 0; w < words; w++) {
          cur[w] = (cur[w] | im.bits[w]) >>> 0;
          stats.steps++;
        }
        for (let s = 0; s < c.slots; s++) {
          stats.steps++;
          if ((im.bits[s >> 5] >>> (s & 31)) & 1 && curStart[s] > pos) curStart[s] = pos;
        }
        if (im.matched) latch(pos, pos);
      }
      nxt.fill(0);
      nxtStart.fill(INF);
      let active = 0;
      let minNext = INF;
      for (let s = 0; s < c.slots; s++) {
        stats.steps++;
        if (!((cur[s >> 5] >>> (s & 31)) & 1)) continue;
        active++;
        const instr = c.prog[c.slotToInstr[s]];
        if (instr.op !== "char") continue;
        const rangeResult = inRangesWithCost(cp, instr.ranges);
        stats.steps += rangeResult.comparisons;
        if (!rangeResult.matched) continue;
        const row = c.rows[s];
        for (let w = 0; w < words; w++) {
          nxt[w] = (nxt[w] | row[w]) >>> 0;
          stats.steps++;
        }
        const st = curStart[s];
        for (let t = 0; t < c.slots; t++) {
          stats.steps++;
          if ((row[t >> 5] >>> (t & 31)) & 1 && nxtStart[t] > st) nxtStart[t] = st;
        }
        if (st < minNext) minNext = st;
        if (c.matchOnConsume[s]) latch(st, pos + 1);
      }
      if (active > stats.maxActive) stats.maxActive = active;
      const t1 = cur; cur = nxt; nxt = t1;
      const t2 = curStart; curStart = nxtStart; nxtStart = t2;
      curMinStart = minNext;
      pos++;
      stats.chars++;
      const allZero = cur.every((w) => w === 0);
      if (engine.shouldMarkImpossibleK3(b(matched), b(c.anchoredStart), b(allZero)) === 1) {
        impossible = true;
      }
    };

    return {
      feed: (chunk) => {
        if (ended !== undefined) {
          throw new Error("TPRX-STREAM: feed() called after end()");
        }
        for (const ch of chunk) feedChar(ch.codePointAt(0));
        return engine.streamFeedVerdictK3(b(matched), b(impossible));
      },
      end: () => {
        if (ended !== undefined) return ended;
        for (let s = 0; s < c.slots; s++) {
          stats.steps++;
          if (!((cur[s >> 5] >>> (s & 31)) & 1)) continue;
          const instr = c.prog[c.slotToInstr[s]];
          if (instr.op === "eol" && c.eolResolves[s]) latch(curStart[s], pos);
        }
        const endFreshAtPos = c.endFreshMatches[pos === 0 ? 1 : 0];
        if (engine.shouldEndFreshMatchK3(b(matched), toI64(pos), b(c.anchoredStart), b(endFreshAtPos)) === 1) {
          latch(pos, pos);
        }
        const finalVerdict = engine.streamEndCollapseVerdictK3(b(matched));
        ended = finalVerdict === 1 ? { verdict: 1, span: [matchStart, matchEnd] } : { verdict: -1 };
        return ended;
      },
      stats: () => ({ ...stats }),
    };
  }
}
