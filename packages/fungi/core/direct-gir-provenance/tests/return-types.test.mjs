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

async function refused(text) {
  const p = parse(text);
  for (const [ast, flows, opts] of [
    [p.ast, p.flows, {}],
    [p.ast, p.flows, { skipChecks: true, verified: true, typeOk: true }],
    [structuredClone(p.ast), structuredClone(p.flows), { source: text, file: "returns.fungi", requireVersionHeader: true }],
  ]) {
    let result;
    assert.throws(() => { result = emitGIR(ast, flows, [], opts); }, error => {
      assert.equal(error.diagnosticGate, true, text + "\n" + error.message);
      assert.ok(error.diagnostics.some(d => d.code === "FUNGI-TYPE-008" && d.severity === "error"), text + "\n" + show(error.diagnostics));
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
    assert.ok(c.diagnostics.some(d => d.code === "FUNGI-TYPE-008" && d.severity === "error"), text + "\n" + show(c.diagnostics));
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

test("literal, binding, parameter and local call mismatches withhold GIR and WASM", async () => {
  await refused(program(flow("kernel", "Int", 'return "text"')));
  await refused(program(flow("kernel", "String", "return 1")));
  await refused(program(flow("kernel", "Bool", "return 'a'")));
  await refused(program(flow("kernel", "Int", 'let first = "text"\nlet second = first\nreturn second')));
  await refused(program(flow("kernel", "Int", "return value", "value: String")));
  await refused(program(
    flow("helper", "String", 'return "text"'),
    flow("kernel", "Int", "return helper()"),
  ));
  await refused(program(flow("kernel", "Int", "return left + 1 > 2", "left: Int")));
  await refused(program(flow("kernel", "Result<Int, String>", 'return Ok("text")')));
  await refused(program(flow("kernel", "Option<Int>", 'return Some("text")')));
});

test("mismatches inside branches, loops and match arms are refused", async () => {
  await refused(program(flow("kernel", "Int", 'if left == 0 { return "text" }\nreturn left', "left: Int")));
  await refused(program(flow("kernel", "Int", 'if left == 0 { return 1 } else { return false }', "left: Int")));
  await refused(program(flow("kernel", "Int", "match left {\n  0 => return true\n  _ => return left\n}", "left: Int")));
  await refused(program(flow("kernel", "Int", "match value {\n  Some(inner) => return inner\n  None => return 0\n  _ => return 0\n}", "value: Option<String>")));
  await refused(program(flow("kernel", "Int", "while left > 0 {\n  return false\n}\nreturn left", "left: Int")));
});

test("matching returns, aliases and documented numeric conversions remain accepted", async () => {
  await accepted(program(flow("kernel", "Int", "return left", "left: Int")));
  await accepted(program(flow("kernel", "Int", "return left", "left: Int32")));
  await accepted(program(flow("kernel", "Int32", "return left", "left: Int")));
  await accepted(program(flow("kernel", "Int64", "return left", "left: Int")));
  await accepted(program(flow("kernel", "Float", "return left", "left: Int")));
  await accepted(program(flow("kernel", "Float64", "return 1.5")));
  await accepted(program(flow("kernel", "UInt8", "return 7")));
  await accepted(program(flow("kernel", "UInt8", "return left", "left: Byte")));
  await accepted(program("type Count = Int", flow("kernel", "Count", "return left", "left: Int")));
  await accepted(program(flow("kernel", "Result<Int, String>", "return Ok(left)", "left: Int")));
  await accepted(program(flow("kernel", "String", 'return "text"')));
  await accepted(program(
    flow("helper", "Int", "if left == 0 { return 0 }\nreturn helper(left - 1)", "left: Int"),
    flow("kernel", "Int", "let value = helper(2)\nreturn value"),
  ));
  await accepted(program(flow("kernel", "String", "match value {\n  Some(inner) => return inner\n  None => return \"missing\"\n  _ => return \"missing\"\n}", "value: Option<String>")));
});

test("integer narrowing is refused while literal and widening conversions are preserved", async () => {
  await refused(program(flow("kernel", "Int", "return left", "left: Int64")));
  await refused(program(flow("kernel", "UInt64", "return left", "left: Int64")));
  const p = parse(program(flow("kernel", "Int", "return left", "left: Int64")));
  assert.deepEqual(checkReturnTypes(p.ast, p.flows)[0].typeMismatch, { fromType: "Int64", toType: "Int", site: "return" });
});

test("unresolved types remain unknown and do not become definite mismatches", async () => {
  await accepted(program(flow("kernel", "Int", "return value", "value: Auto")));
  await accepted(program(flow("kernel", "Auto", 'return "text"')));
  await accepted(program(flow("kernel", "Int", "return external(left)", "left: Int")));
  await accepted(program("type LoopA = LoopB", "type LoopB = LoopA", flow("kernel", "LoopA", "return 1")));
  const policy = loadDirectGirProvenancePolicy();
  for (const value of [-2147483648, -1, 0, 1, 2, 7, 2147483647]) {
    assert.equal(policy.dpReturnTypeK3(value), value === 1 ? 1 : value === 0 ? 0 : -1);
  }
});

test("lexical shadowing and nested functions use their own types", async () => {
  await accepted(program(flow("kernel", "Int", [
    "if left == 0 {",
    '  let inner = "text"',
    "  return 1",
    "}",
    "return left",
  ].join("\n"), "left: Int")));
  const text = program(flow("kernel", "Int", [
    "fn inner() -> String {",
    '  return "text"',
    "}",
    "return left",
  ].join("\n"), "left: Int"));
  const p = parse(text);
  assert.deepEqual(checkReturnTypes(p.ast, p.flows), []);
});
