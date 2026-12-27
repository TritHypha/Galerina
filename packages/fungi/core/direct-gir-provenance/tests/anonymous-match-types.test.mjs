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

const decls = "record Person { name: String, age: Int }";
const m = (...arms) => "match flag {\n" + arms.map((a, i) => (i === arms.length - 1 ? "_" : String(i)) + " => " + a).join("\n") + "\n}";

test("anonymous records are refused where a non-record type is expected", async () => {
  const rec = '{ name: "Ada", age: 1 }';
  await refused(program(flow("kernel", "Int", "return " + rec)), "FUNGI-TYPE-008");
  await refused(program(flow("kernel", "Int", "let value: String = " + rec + "\nreturn 0")));
  await refused(program(flow("kernel", "Int", "mut value: Int = 1\nvalue = " + rec + "\nreturn 0")));
  await refused(program(flow("take", "Int", "return 0", "value: Bool"), flow("kernel", "Int", "return take(" + rec + ")")), "FUNGI-TYPE-005");
  await refused(program(flow("kernel", "Int", "let value = " + rec + "\nreturn value")), "FUNGI-TYPE-008");
  await refused(program(flow("kernel", "Option<Int>", "return Some(" + rec + ")")), "FUNGI-TYPE-008");
});

test("anonymous records preserve contextual adoption and member access", async () => {
  await accepted(program(decls, flow("kernel", "Person", 'let person = { name: "Ada", age: 1 }\nreturn person')));
  await accepted(program(decls, flow("kernel", "Person", 'return { name: "Ada", age: 1 }')));
  await accepted(program(flow("kernel", "String", 'let person = { name: "Ada", nested: { age: 1 } }\nreturn person.name')));
  await accepted(program(flow("kernel", "Response", 'return { name: "Ada" }')));
  await refused(program(decls, flow("kernel", "Person", 'let person = { name: "Ada" }\nreturn person')), "FUNGI-TYPE-008");
  await refused(program(flow("kernel", "Int", 'let person = { name: "Ada", nested: { age: 1 } }\nreturn person.name')), "FUNGI-TYPE-008");
  await refused(program(flow("kernel", "Int", 'let person = { name: "Ada" }\nlet missing = person.age\nreturn 0')));
  await refused(program(flow("kernel", "Int", 'let person = { name: "Ada" }\nlet age: Int = person.name\nreturn 0')));
});

test("match expressions infer compatible results including bound and local values", async () => {
  await accepted(program(flow("kernel", "Int", "return " + m("1", "{ let local = 2\nlocal }"), "flag: Int")));
  await accepted(program(flow("kernel", "Float", "return " + m("1", "2.5"), "flag: Int")));
  await accepted(program(flow("kernel", "UInt8", "return " + m("1", "2"), "flag: Int")));
  await accepted(program(flow("kernel", "Decimal", "return " + m("1.5", "2.5"), "flag: Int")));
  await accepted(program(decls, flow("kernel", "Person", "return " + m('Person { name: "Ada", age: 1 }', 'Person { name: "Grace", age: 2 }'), "flag: Int")));
  await accepted(program(flow("kernel", "String", "return match value {\nSome(inner) => inner\n_ => \"none\"\n}", "value: Option<String>")));
  await accepted(program(flow("kernel", "Int", "return " + m("return 1", "2"), "flag: Int")));
  await accepted(program(flow("kernel", "Int", "return " + m("external(1)", "external(2)"), "flag: Int")));
  await accepted(program(flow("kernel", "Int", "mut changed = 0\nmatch flag {\n0 => { changed = 1 }\n_ => { changed = 2 }\n}\nreturn changed", "flag: Int")));
});

test("match expressions refuse incompatible arms and expected-type mismatches", async () => {
  const mixed = m("1", '"text"');
  await refused(program(flow("kernel", "Int", "return " + mixed, "flag: Int")), "FUNGI-TYPE-008");
  await refused(program(flow("kernel", "Int", "let value = " + mixed + "\nreturn 0", "flag: Int")));
  await refused(program(flow("kernel", "Int", "let value: String = " + m("1", "2") + "\nreturn 0", "flag: Int")));
  await refused(program(flow("kernel", "Int", "mut value: String = \"a\"\nvalue = " + m("1", "2") + "\nreturn 0", "flag: Int")));
  await refused(program(flow("take", "Int", "return 0", "value: Bool"), flow("kernel", "Int", "return take(" + m("1", "2") + ")", "flag: Int")), "FUNGI-TYPE-005");
  await refused(program(flow("kernel", "Int", "return match value {\nSome(inner) => inner\n_ => 0\n}", "value: Option<String>")), "FUNGI-TYPE-008");
  await refused(program(decls, flow("kernel", "Person", "return " + m('Person { name: "Ada", age: 1 }', 'Person { name: "Grace" }'), "flag: Int")), "FUNGI-TYPE-008");
  await refused(program(flow("kernel", "Int", "return " + m("external(1)", '"text"'), "flag: Int")), "FUNGI-TYPE-008");
  const policy = loadDirectGirProvenancePolicy();
  for (const value of [-2147483648, -1, 0, 1, 2, 7, 2147483647]) {
    assert.equal(policy.dpCompositeTypeK3(value), value === 1 ? 1 : value === 0 ? 0 : -1);
  }
});
