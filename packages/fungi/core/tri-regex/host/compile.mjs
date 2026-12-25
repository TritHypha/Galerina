// =============================================================================
// TriRegex compiler — AST -> Thompson NFA -> precomputed epsilon-closure rows +
// the cost certificate. Pure zero-trust WASM budget & certificate math; 0 throw.
// Contact hello@trithypha.dev · Apache-2.0.
// =============================================================================
import { toI64, policy, engine, binarySearchRangesWasm } from "./_k3.mjs";

function makeBudgetVeto(reason) {
  return { ok: false, verdict: -1, code: "TPRX-BUDGET", reason };
}

class Emitter {
  constructor(budget) {
    this.prog = [];
    this.budget = budget;
    this.veto = null;
  }
  push(i) {
    if (this.veto !== null) return -1;
    this.prog.push(i);
    if (policy.validateInstructionCountK3(toI64(this.prog.length), toI64(this.budget.maxInstructions)) !== 1) {
      this.veto = makeBudgetVeto(
        `expanded automaton exceeds budget.maxInstructions (${this.budget.maxInstructions}) — pattern refused, not run slowly`,
      );
      return -1;
    }
    return this.prog.length - 1;
  }
  finish() {
    this.push({ op: "match" });
  }
  emit(n) {
    if (this.veto !== null) return;
    switch (n.kind) {
      case "empty": return;
      case "bol": this.push({ op: "bol" }); return;
      case "eol": this.push({ op: "eol" }); return;
      case "any": this.push({ op: "char", ranges: [[0x00, 0x09], [0x0b, 0x10ffff]] }); return;
      case "class": this.push({ op: "char", ranges: n.ranges }); return;
      case "concat":
        for (const c of n.items) {
          this.emit(c);
          if (this.veto !== null) return;
        }
        return;
      case "alt": this.emitAlt(n.items); return;
      case "rep": this.emitRep(n); return;
    }
  }
  emitAlt(items) {
    if (this.veto !== null || items.length === 0) return;
    if (items.length === 1) {
      this.emit(items[0]);
      return;
    }
    const [head, ...rest] = items;
    const s = this.push({ op: "split", x: -1, y: -1 });
    if (this.veto !== null) return;
    this.prog[s].x = this.prog.length;
    this.emit(head);
    if (this.veto !== null) return;
    const j = this.push({ op: "jmp", x: -1 });
    if (this.veto !== null) return;
    this.prog[s].y = this.prog.length;
    this.emitAlt(rest);
    if (this.veto !== null) return;
    this.prog[j].x = this.prog.length;
  }
  emitRep(n) {
    const { item, min, max } = n;
    for (let k = 0; k < min; k++) {
      this.emit(item);
      if (this.veto !== null) return;
    }
    if (max === Infinity) {
      const s = this.push({ op: "split", x: -1, y: -1 });
      if (this.veto !== null) return;
      this.prog[s].x = this.prog.length;
      this.emit(item);
      if (this.veto !== null) return;
      this.push({ op: "jmp", x: s });
      if (this.veto !== null) return;
      this.prog[s].y = this.prog.length;
      return;
    }
    for (let k = min; k < max; k++) {
      const s = this.push({ op: "split", x: -1, y: -1 });
      if (this.veto !== null) return;
      this.prog[s].x = this.prog.length;
      this.emit(item);
      if (this.veto !== null) return;
      this.prog[s].y = this.prog.length;
    }
  }
}

export function compileAst(ast, budget, patternLength) {
  const em = new Emitter(budget);
  em.emit(ast);
  em.finish();
  if (em.veto !== null) return em.veto;

  const prog = em.prog;
  const n = prog.length;

  const instrToSlot = new Int32Array(n).fill(-1);
  const slotList = [];
  for (let i = 0; i < n; i++) {
    const op = prog[i].op;
    if (op === "char" || op === "eol") {
      instrToSlot[i] = slotList.length;
      slotList.push(i);
    }
  }
  const slotToInstr = Int32Array.from(slotList);
  const slots = slotList.length;
  const words = Number(engine.computeWords(toI64(slots)));

  function walk(from, atStart, atEnd, parkEol) {
    const bits = new Uint32Array(words);
    let matched = false;
    const visited = new Uint8Array(n);
    const stack = [...from];
    while (stack.length) {
      const i = stack.pop();
      if (i < 0 || i >= n || visited[i]) continue;
      visited[i] = 1;
      const ins = prog[i];
      switch (ins.op) {
        case "char":
          bits[instrToSlot[i] >> 5] = (bits[instrToSlot[i] >> 5] | (1 << (instrToSlot[i] & 31))) >>> 0;
          break;
        case "eol":
          if (parkEol) bits[instrToSlot[i] >> 5] = (bits[instrToSlot[i] >> 5] | (1 << (instrToSlot[i] & 31))) >>> 0;
          else if (atEnd) stack.push(i + 1);
          break;
        case "bol":
          if (atStart) stack.push(i + 1);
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
    if (prog[i].op === "char") {
      const c = walk([i + 1], false, false, true);
      rows[s] = c.bits;
      matchOnConsume[s] = c.matched ? 1 : 0;
    } else {
      rows[s] = new Uint32Array(0);
    }
  }

  const initStart = walk([0], true, false, true);
  const initMid = walk([0], false, false, true);
  const anchoredStart = !initMid.matched && initMid.bits.every((w) => w === 0);

  const eolResolves = new Uint8Array(slots);
  for (let s = 0; s < slots; s++) {
    const i = slotToInstr[s];
    if (prog[i].op === "eol") {
      eolResolves[s] = walk([i + 1], false, true, false).matched ? 1 : 0;
    }
  }
  const endFreshMatches = [
    walk([0], false, true, false).matched,
    walk([0], true, true, false).matched,
  ];

  let maxRangeComparisons = 0;
  for (const ins of prog) {
    if (ins.op !== "char" || ins.ranges.length === 0) continue;
    const comps = engine.rangeSearchComparisons(ins.ranges.length);
    if (comps > maxRangeComparisons) maxRangeComparisons = comps;
  }

  const perCharWorkBound = Number(
    engine.computePerCharWorkBound(toI64(words), toI64(slots), toI64(maxRangeComparisons)),
  );
  const boundaryWorkBound = Number(
    engine.computeBoundaryWorkBound(toI64(words), toI64(slots)),
  );
  const memoryBoundBytes = Number(
    engine.computeMemoryBoundBytes(toI64(slots), toI64(words), toI64(n)),
  );

  const certificate = {
    instructions: n,
    restingStates: slots,
    perCharWorkBound,
    boundaryWorkBound,
    maxRangeComparisons,
    memoryBoundBytes,
    patternLength,
    anchoredStart,
  };

  return {
    prog,
    slotToInstr,
    instrToSlot,
    slots,
    words,
    rows,
    matchOnConsume,
    initStart,
    initMid,
    anchoredStart,
    certificate,
    eolResolves,
    endFreshMatches,
  };
}

export function inRangesWithCost(cp, ranges) {
  return binarySearchRangesWasm(cp, ranges);
}

export function inRanges(cp, ranges) {
  return binarySearchRangesWasm(cp, ranges).matched;
}
