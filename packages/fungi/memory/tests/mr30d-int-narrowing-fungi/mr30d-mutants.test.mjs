// MEM-R30d mutants: each mutant changes one rule in a temp copy of int-narrowing.fungi. The same
// reference comparison as mr30d-int-narrowing-fungi.test.mjs must catch every one (killed), and the
// unmutated file must pass the same probe (so a kill is the mutation, not a broken probe).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { REPO, FUNGI_PATH, UNKNOWN_IDS, diag, withBuilt, invokeMany } from "./harness.mjs";

const G = await import(pathToFileURL(join(REPO, "galerina.mjs")).href);
const { classifyIntegerWidthDiagnostic, integerNarrowingDiagnostics, withoutIntegerWidthHandled } = G;
const CLASS_ID = Object.freeze({ ALIAS: 1, WIDENING: 2, NARROWING: 3 });
const refClass = (f, t) => {
  const c = classifyIntegerWidthDiagnostic(diag(8, "error", f, t));
  return c === null ? 0 : CLASS_ID[c];
};
const FROM = [...UNKNOWN_IDS, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const LIFT = [[8, "error", 1, 9, 1], [8, "warning", 0, 9, 1], [3, "error", 1, 9, 1], [2, "error", 1, 1, 9]];
const KEEP = [[8, 1, 2], [8, 9, 1], [5, 1, 9], [3, 9, 1]];

/** true when the built source agrees with the reference on every probe. */
async function agrees(sourceText) {
  return withBuilt(async (file) => {
    const calls = [
      ...FROM.map((id) => ["classifyRow", [id]]),
      ...FROM.map((id) => ["verdictRow", [id]]),
      ...LIFT.map(([s, , e, f, t]) => ["liftsToNarrowDeny", [s, e, f, t]]),
      ...KEEP.map(([s, f, t]) => ["keepsAdvisory", [s, f, t]]),
    ];
    const got = await invokeMany(file, calls);
    const want = [
      ...FROM.map((f) => { let w = 0; for (let t = 1; t <= 10; t += 1) w += refClass(f, t) * 4 ** (t - 1); return w; }),
      ...FROM.map((f) => { let w = 0; for (let t = 1; t <= 10; t += 1) w += (refClass(f, t) === 1 || refClass(f, t) === 2 ? 1 : 0) * 2 ** (t - 1); return w; }),
      ...LIFT.map(([s, sev, , f, t]) => integerNarrowingDiagnostics([diag(s, sev, f, t)]).length),
      ...KEEP.map(([s, f, t]) => withoutIntegerWidthHandled([diag(s, "error", f, t)]).length),
    ];
    return got.every((v, i) => v === want[i]);
  }, sourceText);
}

const MUTANTS = [
  ["same-sign fit becomes strict (Int -> Int32 style widening lost)", "    if fromBits <= toBits {", "    if fromBits < toBits {"],
  ["unsigned into signed allowed at equal width (UInt64 -> Int64 admitted)", "    if fromBits < toBits {\n      return 1\n    }\n    return 0\n  }\n  return 0", "    if fromBits <= toBits {\n      return 1\n    }\n    return 0\n  }\n  return 0"],
  ["Int no longer an alias of Int32", "  if id == 1 {\n    return 2\n  }", "  if id == 1 {\n    return 1\n  }\n  if id == 0 {\n    return 0\n  }"],
  ["UNKNOWN width admitted by the gate (0x80 becomes 0x01)", "  if c == 0 {\n    return 128\n  }", "  if c == 0 {\n    return 1\n  }"],
  ["Int64 treated as 32 bits (64-to-32 silently fits)", "  if n == 9 {\n    return 64\n  }", "  if n == 9 {\n    return 32\n  }"],
  ["severity ignored (warnings lifted to DENY)", "  if isError != 1 {\n    return 0\n  }", "  if isError < 0 {\n    return 0\n  }"],
  ["off-shape source code classified (FUNGI-TYPE-003 re-reported)", "  if sourceCode == 8 {\n    return 3\n  }\n  return 0", "  if sourceCode == 8 {\n    return 3\n  }\n  return 3"],
];

test("unmutated file agrees with the reference on the mutant probe", async () => {
  assert.equal(await agrees(readFileSync(FUNGI_PATH, "utf8")), true);
});

for (const [name, from, to] of MUTANTS) {
  test(`mutant killed: ${name}`, async () => {
    const src = readFileSync(FUNGI_PATH, "utf8");
    assert.equal(src.split(from).length, 2, `mutation site must occur exactly once: ${name}`);
    assert.equal(await agrees(src.replace(from, to)), false, `survived: ${name}`);
  });
}
