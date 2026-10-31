// MEM-R30d (gap 4.6/H13): the .fungi version of the MEM-R30b integer-width narrowing rule,
// packages/fungi/memory/src/int-narrowing.fungi, checked flow by flow against the reference in
// galerina.mjs (classifyIntegerWidthDiagnostic, integerNarrowingDiagnostics, withoutIntegerWidthHandled,
// INT_NARROW_CODE). Phillip's decision 2026-10-31: narrowing 64-to-32 is checked and refuses with
// FUNGI-INT-NARROW-001 / K3 DENY; no wrap, no truncation; Int is an alias of Int32. TypeScript stays frozen.
// Every result here comes from really running the compiled .fungi flows through `galerina.mjs run --invoke`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  REPO, FUNGI_PATH, WIDTH_NAMES, UNKNOWN_IDS, nameOf, diag, withBuilt, invokeMany, mapLimit,
} from "./harness.mjs";

const G = await import(pathToFileURL(join(REPO, "galerina.mjs")).href);
const { classifyIntegerWidthDiagnostic, integerNarrowingDiagnostics, withoutIntegerWidthHandled, INT_NARROW_CODE,
  INVOKE_INTEGER_RANGES, normalizeIntegerWidth } = G;

const CLASS_ID = Object.freeze({ ALIAS: 1, WIDENING: 2, NARROWING: 3 });
const refClass = (fromId, toId) => {
  const c = classifyIntegerWidthDiagnostic(diag(8, "error", fromId, toId));
  return c === null ? 0 : CLASS_ID[c];
};
const refWire = (fromId, toId) => {
  const c = refClass(fromId, toId);
  return c === 0 ? 0x80 : c === 3 ? 0xff : 0x01;
};
const FROM_IDS = [...UNKNOWN_IDS, ...WIDTH_NAMES.keys()].filter((id) => id !== 0 || UNKNOWN_IDS.includes(0));
const ALL_FROM = [...new Set([...UNKNOWN_IDS, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])];

test("the id table matches galerina.mjs exactly (names, alias, ranges)", () => {
  assert.equal(WIDTH_NAMES.size, 10);
  for (const [id, name] of WIDTH_NAMES) {
    assert.ok(Object.hasOwn(INVOKE_INTEGER_RANGES, name), name);
    assert.equal(normalizeIntegerWidth(name) === undefined, false, name);
    assert.equal(id === 1, name === "Int");
  }
  assert.deepEqual([...WIDTH_NAMES.values()].sort(), Object.keys(INVOKE_INTEGER_RANGES).sort());
  for (const id of UNKNOWN_IDS) assert.equal(normalizeIntegerWidth(nameOf(id)), undefined, String(id));
  // The .fungi header documents the same table.
  const src = readFileSync(FUNGI_PATH, "utf8");
  for (const [id, name] of WIDTH_NAMES) assert.match(src, new RegExp(`\\b${id} ${name}\\b`, "u"), `${id} ${name}`);
});

test("the .fungi file checks clean and has no Int64-typed slot or arithmetic on a value", () => {
  const src = readFileSync(FUNGI_PATH, "utf8");
  assert.doesNotMatch(src, /:\s*(Int64|UInt64)\b/u, "only width ids flow through, never a wide value");
  assert.doesNotMatch(src, /->\s*(Int64|UInt64)\b/u);
  assert.match(src, /^@version 1$/mu);
});

test("classifyRow over every from id equals the galerina.mjs reference (all 10x10 pairs plus unknown ids)", async () => {
  await withBuilt(async (file) => {
    const got = await invokeMany(file, ALL_FROM.map((id) => ["classifyRow", [id]]));
    for (const [i, fromId] of ALL_FROM.entries()) {
      let want = 0;
      for (let toId = 1; toId <= 10; toId += 1) want += refClass(fromId, toId) * 4 ** (toId - 1);
      assert.equal(got[i], want, `classifyRow(${fromId}) [${nameOf(fromId)}]`);
    }
  });
});

test("verdictRow (the gate) admits exactly the ALLOW pairs; DENY and UNKNOWN both refuse", async () => {
  await withBuilt(async (file) => {
    const got = await invokeMany(file, ALL_FROM.map((id) => ["verdictRow", [id]]));
    for (const [i, fromId] of ALL_FROM.entries()) {
      let want = 0;
      for (let toId = 1; toId <= 10; toId += 1) want += (refWire(fromId, toId) === 0x01 ? 1 : 0) * 2 ** (toId - 1);
      assert.equal(got[i], want, `verdictRow(${fromId})`);
    }
  });
});

test("K3 wire bytes on the named decision cases and on unknown widths", async () => {
  const cases = [
    [9, 1], [9, 2], [10, 9], [9, 10], [8, 1], [1, 9], [8, 9], [1, 2], [2, 1], [5, 6], [6, 5],
    [0, 2], [2, 0], [11, 9], [-1, 1], [9, 99],
  ];
  await withBuilt(async (file) => {
    const wire = await invokeMany(file, cases.map(([f, t]) => ["narrowVerdictWire", [f, t]]));
    const admit = await invokeMany(file, cases.map(([f, t]) => ["narrowAdmits", [f, t]]));
    for (const [i, [f, t]] of cases.entries()) {
      assert.equal(wire[i], refWire(f, t), `wire ${nameOf(f)} -> ${nameOf(t)}`);
      assert.ok([0x01, 0x80, 0xff].includes(wire[i]), "closed codec: only 0x01 / 0x80 / 0xFF");
      assert.equal(admit[i], wire[i] === 0x01 ? 1 : 0, `gate ${f} -> ${t}`);
    }
    // The decision's named cases, spelled out.
    assert.equal(wire[0], 0xff, "Int64 -> Int is DENY");
    assert.equal(wire[2], 0xff, "UInt64 -> Int64 is DENY");
    assert.equal(wire[3], 0xff, "Int64 -> UInt64 is DENY");
    assert.equal(wire[5], 0x01, "Int -> Int64 widens");
    assert.equal(wire[7], 0x01, "Int -> Int32 is one type");
    assert.equal(wire[11], 0x80, "unknown width is UNKNOWN, and refused");
  });
});

test("lift to FUNGI-INT-NARROW-001 and the advisory filter match galerina.mjs on every site and severity", async () => {
  const pairs = [[9, 1], [1, 9], [1, 2], [10, 9], [6, 5], [0, 2], [9, 11]];
  const sources = [2, 5, 8, 3, 0];
  const severities = [["error", 1], ["warning", 0], ["info", 2]];
  const lifts = [];
  const keeps = [];
  for (const s of sources) {
    for (const [f, t] of pairs) {
      keeps.push([s, f, t]);
      for (const sev of severities) lifts.push([s, sev, f, t]);
    }
  }
  await withBuilt(async (file) => {
    const gotLift = await invokeMany(file, lifts.map(([s, [, e], f, t]) => ["liftsToNarrowDeny", [s, e, f, t]]));
    for (const [i, [s, [sev], f, t]] of lifts.entries()) {
      const want = integerNarrowingDiagnostics([diag(s, sev, f, t)]).length;
      assert.equal(gotLift[i], want, `lift src ${s} ${sev} ${nameOf(f)} -> ${nameOf(t)}`);
    }
    const gotKeep = await invokeMany(file, keeps.map(([s, f, t]) => ["keepsAdvisory", [s, f, t]]));
    for (const [i, [s, f, t]] of keeps.entries()) {
      const want = withoutIntegerWidthHandled([diag(s, "error", f, t)]).length;
      assert.equal(gotKeep[i], want, `advisory src ${s} ${nameOf(f)} -> ${nameOf(t)}`);
    }
  });
});

test("refusal code and reason text are the reference's, and the refusal never names a value", async () => {
  await withBuilt(async (file) => {
    const [code, reason] = await invokeMany(file, [["intNarrowCode", []], ["intNarrowReason", []]], { text: true });
    assert.equal(code, INT_NARROW_CODE);
    const ref = integerNarrowingDiagnostics([diag(8, "error", 9, 1)]);
    assert.equal(ref.length, 1);
    assert.equal(reason, ref[0].reason);
    assert.equal(ref[0].verdict, "DENY");
  });
});

test("unknown ids are never classified, whatever the other side is (fail closed, never relaxed)", async () => {
  const cases = [];
  for (const u of UNKNOWN_IDS) for (const k of [1, 2, 9, 10]) cases.push([u, k], [k, u]);
  await withBuilt(async (file) => {
    const got = await invokeMany(file, cases.map(([f, t]) => ["classifyWidthPair", [f, t]]));
    for (const [i, [f, t]] of cases.entries()) {
      assert.equal(got[i], 0, `${f} -> ${t}`);
      assert.equal(refClass(f, t), 0);
    }
  });
});

// Keep mapLimit referenced for the mutant test file, which shares this harness.
void mapLimit;
void FROM_IDS;
