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

const decls = [
  "record Inner { count: Int, price: Decimal }",
  "record Person { name: String, inner: Inner }",
  "record Other { name: String, inner: Inner }",
  "type PersonAlias = Person",
  "type PersonResult = Result<Person, String>",
  "type Inline = record { flag: Bool }",
].join("\n");
const good = '{ name: "Ada", inner: { count: 1, price: 2.5 } }';

test("valid named, contextual, nested and aliased records compile", async () => {
  await accepted(program(decls, flow("kernel", "Person", "return " + good)));
  await accepted(program(decls, flow("kernel", "PersonAlias", "return PersonAlias { inner: { price: 1.5, count: 2 }, name: \"Ada\" }")));
  await accepted(program(decls, flow("kernel", "PersonResult", "return Ok(" + good + ")")));
  await accepted(program(decls, flow("kernel", "Inline", "return { flag: true }")));
  await accepted(program(decls,
    flow("take", "Int", "return person.inner.count", "person: Person"),
    flow("kernel", "Int", [
      "let first: Person = " + good,
      "mut second: PersonAlias = first",
      "second = { ...first, name: \"Grace\" }",
      "let inferred = Person " + good,
      "return take(inferred)",
    ].join("\n")),
  ));
  await accepted(program(decls, flow("kernel", "String", "return person.name", "person: Person")));
  await accepted(program(flow("kernel", "Int", "let local = { anything: 1 }\nreturn external(local)")));
});

test("record literals refuse unknown, missing, duplicate and wrongly typed fields", async () => {
  const bad = [
    '{ name: "Ada" }',
    '{ name: "Ada", inner: { count: 1, price: 2.5 }, extra: 1 }',
    '{ name: "Ada", name: "Grace", inner: { count: 1, price: 2.5 } }',
    '{ name: 1, inner: { count: 1, price: 2.5 } }',
    '{ name: "Ada", inner: { count: "1", price: 2.5 } }',
    'Other { name: "Ada", inner: { count: 1, price: 2.5 } }',
  ];
  for (const value of bad) {
    await refused(program(decls, flow("kernel", "Person", "return " + value)), "FUNGI-TYPE-008");
    await refused(program(decls, flow("kernel", "Int", "let person: Person = " + value + "\nreturn 0")));
    await refused(program(decls, flow("kernel", "Int", "mut person: Person = " + good + "\nperson = " + value + "\nreturn 0")));
    await refused(program(decls,
      flow("take", "Int", "return 0", "person: Person"),
      flow("kernel", "Int", "return take(person: " + value + ")")), "FUNGI-TYPE-005");
  }
  await refused(program(decls, flow("kernel", "PersonResult", 'return Ok({ name: "Ada" })')), "FUNGI-TYPE-008");
  await refused(program(decls, flow("kernel", "Int", "let person: Person = " + good + "\nlet changed: Person = { ...person, extra: 1 }\nreturn 0")));
});

test("member access infers field types in every checked context", async () => {
  const params = "person: Person";
  await refused(program(decls, flow("kernel", "Int", "return person.name", params)), "FUNGI-TYPE-008");
  await refused(program(decls, flow("kernel", "Int", "let value: String = person.inner.count\nreturn 0", params)));
  await refused(program(decls, flow("kernel", "Int", "mut value: String = \"a\"\nvalue = person.inner.count\nreturn 0", params)));
  await refused(program(decls,
    flow("take", "Int", "return 0", "value: Bool"),
    flow("kernel", "Int", "return take(person.name)", params)), "FUNGI-TYPE-005");
});

test("unknown fields on closed records are refused and unresolved receivers remain unknown", async () => {
  await refused(program(decls, flow("kernel", "Int", "let value = person.missing\nreturn 0", "person: Person")));
  await refused(program(decls, flow("kernel", "Int", "if person.inner.missing == 1 { return 1 }\nreturn 0", "person: Person")));
  await refused(program(decls, flow("kernel", "Int", "match left {\n0 => {\nlet value = person.missing\nreturn 1\n}\n_ => return 0\n}", "person: Person, left: Int")));
  await accepted(program(decls, flow("kernel", "Int", "let value = person.anything\nreturn 0", "person: Auto")));
  await accepted(program(decls, flow("kernel", "Int", "let value = external(1).anything\nreturn 0")));
  const policy = loadDirectGirProvenancePolicy();
  for (const value of [-2147483648, -1, 0, 1, 2, 7, 2147483647]) {
    assert.equal(policy.dpRecordTypeK3(value), value === 1 ? 1 : value === 0 ? 0 : -1);
  }
});
