import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
import * as compiler from "../../packages-ts/galerina-core-compiler/dist/index.js";

const root = fileURLToPath(new URL("../../packages-ts/galerina-core-compiler/src/self-hosted/", import.meta.url));
const files = ["logical-model", "validator", "cbor-importer", "runtime"];
const source = files.map((name, i) => {
  const text = readFileSync(join(root, "slide-v2a-" + name + ".fungi"), "utf8");
  return i === 0 ? text : text.replace(/^@version 1\r?\n/, "");
}).join("\n");
const parsed = compiler.parseProgram(source, "slide-v2a-step-test.fungi", {requireVersionHeader: true});
assert.deepEqual(parsed.diagnostics.filter(d => d.severity === "error"), []);
assert.deepEqual(compiler.checkTypes(parsed.ast).diagnostics.filter(d => d.severity === "error"), []);

async function run(name, args = new Map()) {
  const result = await compiler.executeFlow(name, args, parsed.ast, parsed.flows,
    undefined, undefined, {pureFastPath: false});
  assert.equal(result.audit.result, "ok", JSON.stringify(result.audit));
  return result.value;
}
const int = value => ({__tag: "int", value});
function field(record, name) {
  assert.equal(record.__tag, "record");
  assert.ok(record.fields.has(name));
  return record.fields.get(name).value;
}

test("V2-A explicit instruction outcomes preserve callee results and budgets", async () => {
  const fn = await run("materializeSLIDEV2ACallee");
  for (const [argument, budget, ok, value, failure, steps] of [
    [0, 4, true, 1, 0, 4],
    [-2147483648, 4, true, -2147483647, 0, 4],
    [2147483646, 4, true, 2147483647, 0, 4],
    [2147483647, 4, false, 0, 1, 3],
    [2, 0, false, 0, 4, 0],
    [2, 1, false, 0, 4, 1],
    [2, 2, false, 0, 4, 2],
    [2, 3, false, 0, 4, 3],
  ]) {
    const result = await run("executeSLIDEV2ACallee", new Map([
      ["function", fn], ["argument", int(argument)], ["stepBudget", int(budget)],
    ]));
    assert.deepEqual(["ok", "value", "failureId", "steps"].map(k => field(result, k)),
      [ok, value, failure, steps]);
  }
});

test("V2-A malformed instruction outcomes retain the original step count", async () => {
  const baseline = await run("materializeSLIDEV2ACallee");
  for (const [index, fieldName, changed, expectedSteps] of [
    [0, "opcodeId", 99, 0],
    [0, "immediate", 1, 0],
    [2, "opcodeId", 99, 2],
  ]) {
    const fn = structuredClone(baseline);
    const block = fn.fields.get("blocks").items[0];
    const instruction = block.fields.get("instructions").items[index];
    instruction.fields.get(fieldName).value = changed;
    const result = await run("executeSLIDEV2ACallee", new Map([
      ["function", fn], ["argument", int(2)], ["stepBudget", int(10)],
    ]));
    assert.deepEqual(["ok", "value", "failureId", "steps"].map(k => field(result, k)),
      [false, 0, 4, expectedSteps]);
  }
});

test("V2-A entry outcomes bind parameters, comparisons and refusals", async () => {
  const fn = await run("materializeSLIDEV2ACallee");
  const instructions = fn.fields.get("blocks").items[0].fields.get("instructions").items;
  let store = await run("emptySLIDEV2AValueStore");
  async function step(base, opcode, immediate, resultId) {
    const instruction = structuredClone(instructions[base]);
    for (const [key, value] of [["opcodeId", opcode], ["immediate", immediate], ["resultId", resultId]]) {
      instruction.fields.get(key).value = value;
    }
    return run("slideV2AEntryStep", new Map([
      ["store", store], ["instruction", instruction], ["left", int(7)],
      ["right", int(3)], ["admission", int(1)],
    ]));
  }
  async function slot(id) {
    const result = await run("slideV2ASlot", new Map([["store", store], ["resultId", int(id)]]));
    return [field(result, "present"), field(result, "value")];
  }
  for (const [index, expected] of [[0, 7], [1, 3], [2, 1]]) {
    const result = await step(0, 1, index, index);
    assert.deepEqual([field(result, "failureId"), field(result, "counted")], [0, 1]);
    store = result.fields.get("store");
    assert.deepEqual(await slot(index), [true, expected]);
  }
  const compared = await step(2, 4, 0, 3);
  store = compared.fields.get("store");
  assert.deepEqual(await slot(3), [true, 1]);
  for (const [base, opcode, immediate, failure] of [[0, 1, 3, 4], [0, 99, 0, 6]]) {
    const result = await step(base, opcode, immediate, 4);
    assert.deepEqual([field(result, "failureId"), field(result, "counted")], [failure, 0]);
  }
  store = await run("emptySLIDEV2AValueStore");
  const absent = await step(2, 4, 0, 3);
  assert.deepEqual([field(absent, "failureId"), field(absent, "counted")], [5, 0]);
});

test("V2-A K3 exit indexing rejects invalid boundary values", async () => {
  for (const [value, expected] of [[-2147483648, -1], [-2, -1], [-1, 1], [0, 2], [1, 0], [2, -1], [2147483647, -1]]) {
    assert.deepEqual(await run("slideV2AExitIndex", new Map([["admission", int(value)]])), int(expected));
  }
});
