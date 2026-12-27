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

test("annotated binding initializers refuse mismatched values", async () => {
  await refused(program(flow("kernel", "Int", 'let count: Int = "42"\nreturn 0')));
  await refused(program(flow("kernel", "Int", "mut count: Int = true\nreturn 0")));
  await refused(program(flow("kernel", "Int", 'readonly count: String = 1\nreturn 0')));
  await refused(program(flow("kernel", "Int", "let count: Int = value\nreturn 0", "value: String")));
  await refused(program(flow("kernel", "Int", "let count: Int = value\nreturn 0", "value: Int64")));
  await refused(program(
    flow("helper", "String", 'return "text"'),
    flow("kernel", "Int", "let count: Int = helper()\nreturn 0"),
  ));
  await refused(program(flow("kernel", "Int", 'if left == 0 {\nlet count: Int = "text"\nreturn 1\n}\nreturn left', "left: Int")));
  await refused(program(flow("kernel", "Int", 'match value {\nSome(inner) => {\nlet count: Int = inner\nreturn count\n}\n_ => return 0\n}', "value: Option<String>")));
});

test("assignments to typed bindings refuse mismatched values", async () => {
  await refused(program(flow("kernel", "Int", 'mut count: Int = 1\ncount = "text"\nreturn 0')));
  await refused(program(flow("kernel", "Int", 'mut count = 1\ncount = false\nreturn 0')));
  await refused(program(flow("kernel", "Int", "mut count: Int = 1\ncount = value\nreturn 0", "value: Int64")));
  await refused(program(flow("kernel", "Int", 'mut count: Int = 1\nwhile count > 0 {\ncount = "text"\nreturn 0\n}\nreturn count')));
  await refused(program(flow("kernel", "Int", 'mut count = 1\ncount = "text"\ncount = false\nreturn 0')));
  const p = parse(program(flow("kernel", "Int", 'let count: Int = "text"\nreturn 0')));
  assert.deepEqual(checkReturnTypes(p.ast, p.flows)[0].typeMismatch, { fromType: "String", toType: "Int", site: "assignment" });
});

test("arguments to known local flows refuse positional and named mismatches", async () => {
  const helper = flow("helper", "Int", "return first", "first: Int, second: String");
  const arg = "FUNGI-TYPE-005";
  await refused(program(helper, flow("kernel", "Int", 'return helper("text", "ok")')), arg);
  await refused(program(helper, flow("kernel", "Int", 'return helper(second: 2, first: 1)')), arg);
  await refused(program(helper, flow("kernel", "Int", 'return helper(1, second: false)')), arg);
  await refused(program(helper, flow("kernel", "Int", 'let result = helper(value, "ok")\nreturn result', "value: Int64")), arg);
  await refused(program(helper, flow("kernel", "Int", 'if left == 0 { return helper(left, left) }\nreturn left', "left: Int")), arg);
  await refused(program(helper, flow("kernel", "Int", 'match left {\n0 => return helper(true, "ok")\n_ => return left\n}', "left: Int")), arg);
  await refused(program(flow("helper", "Int", 'return helper("text")', "first: Int")), arg);
  const p = parse(program(helper, flow("kernel", "Int", 'return helper(1, 2)')));
  assert.deepEqual(checkReturnTypes(p.ast, p.flows)[0].typeMismatch, { fromType: "Int", toType: "String", site: "argument" });
});

test("bindings and arguments preserve aliases, conversions and contextual literals", async () => {
  await accepted(program(
    "type Count = Int",
    flow("helper", "Int", "return first", "first: Count, second: Float, third: Decimal"),
    flow("kernel", "Int", [
      "let a: Count = value",
      "let b: Int64 = a",
      "let c: Float = a",
      "let d: UInt8 = 7",
      "let e: Decimal = 19.99",
      "let f: Decimal = -1.25",
      "mut g: Int32 = a",
      "g = a",
      "let h: Result<Int, String> = Ok(a)",
      "return helper(third: 2.50, second: a, first: g)",
    ].join("\n"), "value: Int32"),
  ));
  await accepted(program(flow("kernel", "Decimal", "return 19.99")));
  await accepted(program(flow("kernel", "Int", "let a: UInt8 = value\nreturn 0", "value: Byte")));
});

test("Float bindings do not become Decimal and unresolved values remain unknown", async () => {
  await refused(program(flow("kernel", "Int", "let price: Decimal = value\nreturn 0", "value: Float")));
  await refused(program(flow("kernel", "Int", "let price: Decimal = value\nreturn 0", "value: String")));
  await accepted(program(flow("helper", "Int", "return 0", "first: Int"), flow("kernel", "Int", [
    "let a: Int = value",
    "let b: Auto = \"text\"",
    "mut c: String = external(a)",
    "c = external(a)",
    "return helper(value)",
  ].join("\n"), "value: Auto")));
  await accepted(program(
    flow("helper", "Int", "return 0", "first: Auto"),
    flow("kernel", "Int", 'return helper("text")'),
  ));
  await accepted(program(flow("kernel", "Int", 'let a: String = "text"\nif left == 0 {\nlet a2: Int = left\nreturn a2\n}\nreturn left', "left: Int")));
  const policy = loadDirectGirProvenancePolicy();
  for (const value of [-2147483648, -1, 0, 1, 2, 7, 2147483647]) {
    assert.equal(policy.dpAssignmentTypeK3(value), value === 1 ? 1 : value === 0 ? 0 : -1);
  }
});
