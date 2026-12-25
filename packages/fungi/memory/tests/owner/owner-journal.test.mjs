import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile} from "../../../core/tensor-plugin/wasm/build.mjs";
import {buildJournal} from "../../wasm/journal.mjs";

const source = readFileSync(new URL("../../src/owner-journal.fungi", import.meta.url), "utf8");
const {exports: gate} = await compile(source, "owner-journal.fungi");

test("owner_journal.wasm reproduces identically and has zero host imports", async () => {
  const a = await buildJournal();
  const b = await buildJournal();
  assert.deepEqual(a, b);
  assert.deepEqual(a, readFileSync(new URL("../../wasm/owner_journal.wasm", import.meta.url)));
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(a)).length, 0);
});

test("journalAnchorBoundsK3 enforces count, bytes, path, identity, and digest bounds", () => {
  assert.equal(gate.journalAnchorBoundsK3(0, 0, 1, 1, 1, 1), 1);
  assert.equal(gate.journalAnchorBoundsK3(4096, 2097152, 4096, 1, 1, 1), 1);
  assert.equal(gate.journalAnchorBoundsK3(-1, 0, 1, 1, 1, 1), 0);
  assert.equal(gate.journalAnchorBoundsK3(4097, 0, 1, 1, 1, 1), 0);
  assert.equal(gate.journalAnchorBoundsK3(0, -1, 1, 1, 1, 1), 0);
  assert.equal(gate.journalAnchorBoundsK3(0, 2097153, 1, 1, 1, 1), 0);
  assert.equal(gate.journalAnchorBoundsK3(0, 0, 0, 1, 1, 1), 0);
  assert.equal(gate.journalAnchorBoundsK3(0, 0, 4097, 1, 1, 1), 0);
  assert.equal(gate.journalAnchorBoundsK3(0, 0, 10, 0, 1, 1), 0);
  assert.equal(gate.journalAnchorBoundsK3(0, 0, 10, 1, 0, 1), 0);
  assert.equal(gate.journalAnchorBoundsK3(0, 0, 10, 1, 1, 0), 0);
});

test("journalSetHeaderK3 and journalSetAccumulateK3 enforce transaction and budget caps", () => {
  assert.equal(gate.journalSetHeaderK3(1, 0), 1);
  assert.equal(gate.journalSetHeaderK3(1, 4096), 1);
  assert.equal(gate.journalSetHeaderK3(1, 4097), -1);
  assert.equal(gate.journalSetHeaderK3(0, 10), 0);
  assert.equal(gate.journalSetHeaderK3(1, -1), 0);

  assert.equal(gate.journalSetAccumulateK3(0, 2097152), 1);
  assert.equal(gate.journalSetAccumulateK3(6291456, 2097152), 1);
  assert.equal(gate.journalSetAccumulateK3(6291457, 2097152), -1);
  assert.equal(gate.journalSetAccumulateK3(0, 2097153), 0);
  assert.equal(gate.journalSetAccumulateK3(-1, 0), 0);
  assert.equal(gate.journalSetAccumulateK3(0, -1), 0);
  assert.equal(gate.journalSetAccumulateK3(8388609, 0), -1);
});

test("journalSetCombineK3 implements strong Kleene K3 conjunction", () => {
  for (const a of [-1, 0, 1])
  for (const b of [-1, 0, 1]) {
    const expected = a === -1 || b === -1 ? -1 : (a === 1 && b === 1 ? 1 : 0);
    assert.equal(gate.journalSetCombineK3(a, b), expected, JSON.stringify([a, b]));
  }
});

test("negative control catches raised 8 MiB journal-set budget cap", async () => {
  const guard = "if runningTotal + entryBytes > 8388608 { return -1 }";
  assert.equal(source.split(guard).length, 2);
  const mutant = await compile(source.replace(guard, "if runningTotal + entryBytes > 8388608 { return 1 }"), "journal-mutant.fungi");
  assert.equal(gate.journalSetAccumulateK3(8000000, 500000), -1);
  assert.equal(mutant.exports.journalSetAccumulateK3(8000000, 500000), 1);
});
