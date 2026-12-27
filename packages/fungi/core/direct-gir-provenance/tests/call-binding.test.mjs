import test from "node:test";
import assert from "node:assert/strict";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { emitGIR, emitVerifiedUnoptimizedGIR } from "../../core-compiler/host/gir.mjs";
import { compileSource, checkSource } from "../../core-compiler/host/pipeline.mjs";
import { checkReturnTypes, loadDirectGirProvenancePolicy } from "../host/index.mjs";

const show = value => JSON.stringify(value, (_, v) => typeof v === "bigint" ? String(v) : v);
const flow = (name, ret, body, params = "") => [
  "pure flow " + name + "(" + params + ") -> " + ret,
  "contract {",
  '  intent { "Compute a value." }',
  "  effects {}",
  "}",
  "{",
  body,
  "}",
].join("\n");
const program = (...parts) => ["@version 1", ...parts, ""].join("\n");
const parse = text => parseProgram(text, "returns.fungi", { requireVersionHeader: true });
const wasmBytes = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]);
const options = { file: "returns.fungi", requireVersionHeader: true, target: "wasm-standalone", wasmBytes };

async function refused(text, code = "FUNGI-TYPE-002") {
  const p = parse(text);
  for (const [ast, flows, opts] of [
    [p.ast, p.flows, {}],
    [p.ast, p.flows, { skipChecks: true, verified: true, typeOk: true }],
    [structuredClone(p.ast), structuredClone(p.flows), { source: text, file: "returns.fungi", requireVersionHeader: true }],
  ]) {
    let result;
    assert.throws(() => { result = emitGIR(ast, flows, [], opts); }, error => {
      assert.equal(error.diagnosticGate, true, text + "\n" + error.message);
      assert.ok(error.diagnostics.some(d => d.code === code && d.severity === "error"), text + "\n" + show(error.diagnostics));
      return true;
    }, text);
    assert.equal(result, undefined);
  }
  for (const compile of [compileSource, checkSource]) {
    const c = await compile(text, options);
    assert.equal(c.ok, false, text);
    assert.equal(c.gir, null, text);
    assert.equal(c.girHash, null, text);
    assert.equal(c.wasm, null, text);
    assert.ok(c.diagnostics.some(d => d.code === code && d.severity === "error"), text + "\n" + show(c.diagnostics));
  }
}

async function accepted(text) {
  const p = parse(text);
  assert.deepEqual(checkReturnTypes(p.ast, p.flows), [], text);
  assert.ok(emitVerifiedUnoptimizedGIR(p.ast, p.flows, []).gir, text);
  const c = await compileSource(text, options);
  assert.equal(c.ok, true, text + "\n" + show(c.diagnostics));
  assert.ok(c.gir);
  assert.ok(c.wasm);
}

const h = flow("h", "Int", "return a", "a: Int, b: Int");

test("local calls preserve positional, named and step argument forms", async () => {
  for (const call of [
    "h(1, 2)",
    "h(a: 1, b: 2)",
    "h(b: 2, a: 1)",
    "h(1, b: 2)",
    "step h(1, 2)",
    "step h(b: 2, a: 1)",
  ]) await accepted(program(h, flow("kernel", "Int", "return " + call)));
  await accepted(program(flow("kernel", "Int", "return h(1, 2)"), h));
  await accepted(program(flow("zero", "Int", "return 0"), flow("kernel", "Int", "return zero()")));
  await accepted(program(flow("kernel", "Int", "fn helper(x: Int) -> Int {\nreturn x\n}\nreturn helper(x: 1)")));
  await accepted(program(flow("h", "Int", "return a", "readonly a: Int, tainted b: Int"), flow("kernel", "Int", "return h(1, 2)")));
  await accepted(program(flow("h", "Int", "return a", "a: Int where a >= 0"), flow("kernel", "Int", "return h(1)")));
});

test("local calls refuse missing required arguments and extra arguments", async () => {
  for (const call of ["h()", "h(1)", "h(a: 1)", "h(1, 2, 3)", "h(a: 1, b: 2, c: 3)", "step h(1)", "step h(1, 2, 3)"]) {
    await refused(program(h, flow("kernel", "Int", "return " + call)), call.includes("c:") ? "FUNGI-TYPE-005" : "FUNGI-TYPE-007");
  }
  await refused(program(flow("zero", "Int", "return 0"), flow("kernel", "Int", "return zero(1)")), "FUNGI-TYPE-007");
  await refused(program(h, flow("kernel", "Int", "let value = h(1)\nreturn 0")), "FUNGI-TYPE-007");
  await refused(program(h, flow("kernel", "Int", "return h(1, h(2))")), "FUNGI-TYPE-007");
  await refused(program(flow("kernel", "Int", "fn helper(x: Int) -> Int {\nreturn x\n}\nreturn helper()")), "FUNGI-TYPE-007");
});

test("local calls refuse unknown and duplicate named arguments", async () => {
  for (const call of [
    "h(a: 1, c: 2)",
    "h(a: 1, a: 2)",
    "h(a: 1, b: 2, b: 3)",
    "h(1, a: 2)",
    "step h(b: 1, b: 2)",
    "h(a: 1, __proto__: 2)",
  ]) await refused(program(h, flow("kernel", "Int", "return " + call)), "FUNGI-TYPE-005");
});

test("unresolved and shadowed calls remain unchecked", async () => {
  await accepted(program(flow("kernel", "Int", "return external(1, unknown: 2)")));
  const p = parse(program(h, flow("kernel", "Int", "return callback(1, 2, 3)", "callback: Int")));
  assert.deepEqual(checkReturnTypes(p.ast, p.flows), []);
  const duplicate = parse(program(h, flow("h", "Int", "return 0"), flow("kernel", "Int", "return h()")));
  assert.deepEqual(checkReturnTypes(duplicate.ast, duplicate.flows).filter(d => d.code === "FUNGI-TYPE-007"), []);
  const policy = loadDirectGirProvenancePolicy();
  for (const value of [-2147483648, -1, 0, 1, 2, 7, 2147483647]) {
    assert.equal(policy.dpCallBindingK3(value), value === 1 ? 1 : value === 0 ? 0 : -1);
  }
});
