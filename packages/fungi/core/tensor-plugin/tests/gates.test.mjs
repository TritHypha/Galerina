import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gate } from "../artifacts.mjs";
import { compile } from "../wasm/build.mjs";

const MIN = -2147483648, MAX = 2147483647;
const DENY = -1, UNKNOWN = 0, ALLOW = 1;
const tensor = "admitTensorK3", device = "admitTensorDeviceK3", completion = "admitTensorCompletionK3";
const within = (x, lo, hi) => x >= lo && x <= hi;

// Independent integer oracles. Compare canonical buffer sizes directly, without
// trusting the submitted counts or summing potentially unbounded arguments.
const oracle = {
  [tensor](op, dtype, rank, m, n, k, sa, sb, offset, align, a, b, out, bits, budget) {
    if (!within(op, 1, 6) || !within(dtype, 1, 2)) return UNKNOWN;
    if (![m, n, k].every(x => within(x, 1, 256)) || (op !== 1 && k !== 1)) return DENY;
    if (rank !== 2 || offset !== 0 || align !== 4 || bits !== 32 || (op === 5 && dtype === 2)) return DENY;
    const width = op === 1 ? k : n;
    const rightRows = op === 1 ? k : op === 2 ? m : 0;
    const resultWidth = op === 6 ? 1 : n;
    const bytes = 4 * (m * (width + resultWidth) + n * rightRows);
    return sa === width && sb === (rightRows ? n : 0) && a === m * width && b === n * rightRows &&
      out === m * resultWidth && within(budget, bytes, 3 * 256 * 256 * 4) ? ALLOW : DENY;
  },
  [device](temp, slowdown, power, board, limit, util, flags, age, free) {
    if (!within(age, 0, 2000) || temp <= 0 || slowdown !== 90 || board !== 190000 || limit < 105000) return UNKNOWN;
    if (limit > 115000) return DENY;
    if (power < 1) return UNKNOWN;
    if (power > limit || temp > 69) return DENY;
    if (util < 0) return UNKNOWN;
    if (util > 65 || flags || free < 1088) return DENY;
    return free <= 6144 ? ALLOW : UNKNOWN;
  },
  [completion](dispatch, transfer, expected, verified) {
    if (dispatch <= 0) return UNKNOWN;
    if (dispatch > 20000) return DENY;
    if (dispatch > transfer) return UNKNOWN;
    if (transfer > 2000000) return DENY;
    if (!within(expected, 1, 256 * 256)) return UNKNOWN;
    return expected === verified ? ALLOW : DENY;
  },
};

// Stream the Cartesian product, reusing one row even for the nine-axis grid.
function product(axes, visit, row = [], axis = 0) {
  if (axis === axes.length) return visit(row);
  for (const value of axes[axis]) {
    row[axis] = value;
    product(axes, visit, row, axis + 1);
  }
}

function sweep(t, name, generate) {
  const counts = { cells: 0, allows: 0, unknowns: 0, denials: 0, badAllows: 0, traps: 0, mismatches: 0 };
  const expected = oracle[name], actual = gate[name];
  let first;
  generate(row => {
    counts.cells++;
    const want = expected(...row);
    let got;
    try {
      got = actual(...row);
    } catch (error) {
      if (!(error instanceof WebAssembly.RuntimeError)) throw error;
      counts.traps++;
      first ??= { row: [...row], reason: gate.__fungi_trap_reason_get() };
      return;
    }
    if (got === ALLOW) counts.allows++;
    if (got === UNKNOWN) counts.unknowns++;
    if (got === DENY) counts.denials++;
    if (got !== want) {
      if (got === ALLOW) counts.badAllows++;
      counts.mismatches++;
      first ??= { row: [...row], want, got };
    }
  });
  t.diagnostic(name + " " + JSON.stringify(counts));
  assert.equal(first, undefined, JSON.stringify(first));
  assert.ok(counts.allows && counts.unknowns && counts.denials);
  return counts.cells;
}

function layout(op, dtype, m, n, k) {
  // Keep derived ABI arguments representable even on extreme invalid shapes.
  const x = within(m, 0, 257) ? m : 1;
  const y = within(n, 0, 257) ? n : 1;
  const z = within(k, 0, 257) ? k : 1;
  const a = op === 1 ? x * z : x * y;
  const b = op === 1 ? z * y : op === 2 ? a : 0;
  const out = op === 6 ? x : x * y;
  return [op, dtype, 2, m, n, k, op === 1 ? k : n, op <= 2 ? n : 0, 0, 4, a, b, out, 32, 4 * (a + b + out)];
}

test("shape domain product and all single and pairwise layout boundaries", t => {
  const dims = [MIN, 0, 1, 2, 255, 256, 257, MAX];
  const ops = [MIN, 0, 1, 2, 3, 4, 5, 6, 7, MAX];
  const types = [MIN, 0, 1, 2, 3, MAX];
  const cells = sweep(t, tensor, visit => {
    product([ops, types, dims, dims, dims], row => visit(layout(...row)));
    const fields = [2, 6, 7, 8, 9, 10, 11, 12, 13, 14];
    const edges = [MIN, -128, -1, 0, 1, 2, 3, 4, 16, 32, 64, 255, 256, 257, 65535, 65536, 65537, 786431, 786432, 786433, MAX];
    for (let op = 1; op <= 6; op++) for (const dtype of [1, 2]) {
      for (const [m, n, k] of [[2, 3, 4], [255, 256, 255], [256, 256, 256]]) {
        const base = layout(op, dtype, m, n, op === 1 ? k : 1);
        const probes = base.map(x => [...new Set([...edges, x - 1, x + 1])].filter(v => v !== x));
        for (const i of fields) for (const a of probes[i]) {
          const row = base.with(i, a);
          visit(row);
          for (const j of fields) if (j > i) {
            for (const b of probes[j]) visit(row.with(j, b));
          }
        }
      }
    }
  });
  assert.equal(cells, 753490);
});

test("device telemetry boundary product", t => {
  const axes = [
    [MIN, 0, 1, 69, 70, MAX], [MIN, 89, 90, 91, MAX],
    [MIN, 0, 1, 105000, 105001, 115000, 115001, MAX], [MIN, 189999, 190000, 190001, MAX],
    [MIN, 104999, 105000, 115000, 115001, MAX], [MIN, -1, 0, 65, 66, MAX],
    [MIN, -1, 0, 1, MAX], [MIN, -1, 0, 2000, 2001, MAX], [MIN, 1087, 1088, 6144, 6145, MAX],
  ];
  assert.equal(sweep(t, device, visit => product(axes, visit)), 7776000);
});

test("dispatch, transfer and verification coverage boundary product", t => {
  const cells = [MIN, -1, 0, 1, 2, 65535, 65536, 65537, MAX];
  const axes = [
    [MIN, -1, 0, 1, 2, 19999, 20000, 20001, MAX],
    [MIN, -1, 0, 1, 2, 19999, 20000, 20001, 1999999, 2000000, 2000001, MAX],
    cells, cells,
  ];
  assert.equal(sweep(t, completion, visit => product(axes, visit)), 8748);
});

const source = readFileSync(new URL("../src/tensor.fungi", import.meta.url), "utf8");
const matrix = layout(1, 1, 2, 3, 4);
const sample = [69, 90, 105000, 190000, 115000, 65, 0, 2000, 1088];
const mutants = [
  [tensor, "rank != 2", "rank != 3", matrix.with(2, 3)],
  [tensor, "strideA != k", "strideA != n", matrix.with(6, 3)],
  [tensor, "cells * 4", "cells * 3", matrix.with(14, matrix[14] - 1)],
  [tensor, "dtype != 1", "dtype != 2", layout(5, 2, 2, 3, 1)],
  [tensor, "countOut != m", "countOut != plane", layout(4, 1, 2, 3, 1).with(0, 6)],
  [device, "ageMs > 2000", "ageMs > 2001", sample.with(7, 2001)],
  [device, "tempC >= 70", "tempC > 70", sample.with(0, 70)],
  [device, "limitMw > 115000", "limitMw > 115001", sample.with(4, 115001)],
  [device, "flags != 0", "flags < 0", sample.with(6, 1)],
  [device, "freeMiB < 1088", "freeMiB < 1087", sample.with(8, 1087)],
  [completion, "dispatchUs > 20000", "dispatchUs > 20001", [20001, 20001, 1, 1]],
  [completion, "transferUs > 2000000", "transferUs > 2000001", [1, 2000001, 1, 1]],
  [completion, "verifiedCells != expectedCells", "verifiedCells > expectedCells", [1, 1, 2, 1]],
];
for (const [name, anchor, change, row] of mutants) {
  test(`behavioral mutant caught for ${anchor}`, async () => {
    assert.equal(source.split(anchor).length, 2);
    const expected = oracle[name](...row);
    assert.notEqual(expected, ALLOW);
    assert.equal(gate[name](...row), expected);
    const mutant = await compile(source.replace(anchor, change));
    // Compilation errors and traps must fail the test, never count as a kill.
    const actual = mutant.exports[name](...row);
    assert.throws(() => assert.equal(actual, expected), { name: "AssertionError", actual: ALLOW, expected });
  });
}
