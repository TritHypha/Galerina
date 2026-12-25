import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compile} from "../../../core/tensor-plugin/wasm/build.mjs";
import {createGovernedMemory} from "../../host/governed-memory.mjs";
import {buildGovernedMemory} from "../../wasm/governed-memory.mjs";
import {createGovernedMemory as createTsGovernedMemory} from "../../../../../packages-ts/galerina-core-compiler/dist/runtime/governedMemory.js";

const source = readFileSync(new URL("../../src/governed-memory.fungi", import.meta.url), "utf8");
const {exports: gate} = await compile(source, "governed-memory.fungi");

test("governed_memory.wasm reproduces identically and has zero host imports", async () => {
  const a = await buildGovernedMemory();
  const b = await buildGovernedMemory();
  assert.deepEqual(a, b);
  assert.deepEqual(a, readFileSync(new URL("../../wasm/governed_memory.wasm", import.meta.url)));
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(a)).length, 0);
});

test("governedCanAccessK3 enforces K3 allow (+1), unknown (0), and deny (-1) across all combinations", () => {
  let cases = 0;
  for (const registered of [-1, 0, 1, 2])
  for (const ownerMatches of [-1, 0, 1, 2])
  for (const accessorPresent of [-1, 0, 1, 2])
  for (const qualifierCode of [-1, 0, 1, 2, 3])
  for (const evidence of [-1, 0, 1, 2]) {
    let expected = 0;
    if (evidence !== 1) expected = 0;
    else if (registered === 0) expected = -1;
    else if (registered !== 1) expected = 0;
    else if (accessorPresent === 0) expected = -1;
    else if (accessorPresent !== 1) expected = 0;
    else if (qualifierCode === 0) expected = 0;
    else if (qualifierCode !== 1 && qualifierCode !== 2) expected = -1;
    else if (ownerMatches === 1) expected = 1;
    else if (ownerMatches === 0) expected = -1;
    else expected = 0;
    const actual = gate.governedCanAccessK3(registered, ownerMatches, accessorPresent, qualifierCode, evidence);
    assert.equal(actual, expected, JSON.stringify([registered, ownerMatches, accessorPresent, qualifierCode, evidence]));
    assert.equal(gate.governedCanAccessExit(actual), actual === 1 ? 1 : -1);
    cases++;
  }
  assert.equal(cases, 1280);
});

test("governedRegisterK3 and governedAccessRecordK3 enforce bounds and presence", () => {
  assert.equal(gate.governedRegisterK3(1, 1, 1, 1, 100), 1);
  assert.equal(gate.governedRegisterK3(1, 2, 1, 100, 100), 1);
  assert.equal(gate.governedRegisterK3(0, 1, 1, 1, 100), -1);
  assert.equal(gate.governedRegisterK3(1, 1, 0, 1, 100), -1);
  assert.equal(gate.governedRegisterK3(1, 3, 1, 1, 100), -1);
  assert.equal(gate.governedRegisterK3(1, 0, 1, 1, 100), 0);
  assert.equal(gate.governedRegisterK3(1, 1, 1, 101, 100), -1);
  assert.equal(gate.governedRegisterK3(1, 1, 1, 0, 100), 0);
  assert.equal(gate.governedRegisterK3(1, 1, 1, 1, 0), 0);

  assert.equal(gate.governedAccessRecordK3(1, 1, 0, 10), 1);
  assert.equal(gate.governedAccessRecordK3(1, 1, 9, 10), 1);
  assert.equal(gate.governedAccessRecordK3(1, 1, 10, 10), -1);
  assert.equal(gate.governedAccessRecordK3(0, 1, 0, 10), -1);
  assert.equal(gate.governedAccessRecordK3(1, 0, 0, 10), -1);
  assert.equal(gate.governedAccessRecordK3(1, 1, -1, 10), 0);
  assert.equal(gate.governedAccessRecordK3(1, 1, 0, 0), 0);
});

test("Fungi host adapter matches frozen TypeScript governedMemory oracle", () => {
  const fungiMem = createGovernedMemory();
  const tsMem = createTsGovernedMemory();
  assert.equal(fungiMem.getAll().length, tsMem.getAll().length);

  const f1 = fungiMem.register("authFlow", "protected", "Email");
  const t1 = tsMem.register("authFlow", "protected", "Email");
  const f2 = fungiMem.register("medFlow", "redacted", "PatientId");
  const t2 = tsMem.register("medFlow", "redacted", "PatientId");
  assert.equal(f1.id, t1.id);
  assert.equal(f2.id, t2.id);

  for (const [id, accessor] of [
    [f1.id, "authFlow"],
    [f1.id, "attackerFlow"],
    [f1.id, ""],
    [f2.id, "medFlow"],
    [f2.id, "authFlow"],
    ["nonexistent", "authFlow"],
    ["nonexistent", ""],
  ]) {
    assert.equal(fungiMem.canAccess(id, accessor), tsMem.canAccess(id, accessor), JSON.stringify([id, accessor]));
  }

  assert.equal(fungiMem.canAccessK3(f1.id, "authFlow"), 1);
  assert.equal(fungiMem.canAccessK3(f1.id, "attackerFlow"), -1);
  assert.equal(fungiMem.canAccessK3("nonexistent", "authFlow"), -1);

  fungiMem.access(f1.id, "readerA");
  fungiMem.access(f1.id, "readerB");
  fungiMem.access("nonexistent", "readerC");
  tsMem.access(t1.id, "readerA");
  tsMem.access(t1.id, "readerB");
  tsMem.access("nonexistent", "readerC");
  assert.deepEqual([...fungiMem.getAccessLog(f1.id)], [...tsMem.getAccessLog(t1.id)]);
  assert.deepEqual([...fungiMem.getAccessLog("nonexistent")], [...tsMem.getAccessLog("nonexistent")]);
  assert.equal(fungiMem.getAll().length, tsMem.getAll().length);
});

test("negative control catches fail-open mutation on foreign accessor", async () => {
  const guard = "if ownerMatches == 0 { return -1 }";
  assert.equal(source.split(guard).length, 2);
  const mutant = await compile(source.replace(guard, "if ownerMatches == 0 { return 1 }"), "governed-mutant.fungi");
  assert.equal(gate.governedCanAccessK3(1, 0, 1, 1, 1), -1);
  assert.equal(mutant.exports.governedCanAccessK3(1, 0, 1, 1, 1), 1);
});
