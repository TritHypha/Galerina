import test from "node:test";
import assert from "node:assert/strict";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { createHash } from "node:crypto";
import { emitExpr, emitGIR, emitVerifiedUnoptimizedGIR } from "../../core-compiler/host/gir.mjs";
import { proveBranchExitLowering, verifyBranchExitGir, verifyBranchExitWat, verifyBranchExitWasm } from "../../core-compiler/host/branch-exit-lowering.mjs";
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
      // Response-denial analysis refuses before the diagnostic gate and carries its own error code.
      if ([].concat(code).includes("FUNGI-GOV-003") && error.code === "FUNGI-GOV-003") {
        assert.ok(Array.isArray(error.diagnostics), text);
      } else {
        assert.equal(error.diagnosticGate, true, text + "\n" + error.message);
      }
      assert.ok(error.diagnostics.some(d => [].concat(code).includes(d.code) && d.severity === "error"), text + "\n" + show(error.diagnostics));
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
    assert.ok(c.diagnostics.some(d => [].concat(code).includes(d.code) && d.severity === "error"), text + "\n" + show(c.diagnostics));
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

test("positional arguments before named arguments and fully named calls remain valid", async () => {
  for (const call of ["h(1, 2)", "h(1, b: 2)", "h(a: 1, b: 2)", "h(b: 2, a: 1)", "step h(1, b: 2)"]) {
    await accepted(program(h, flow("kernel", "Int", "return " + call)));
  }
  await accepted(program(
    flow("first", "Int", "fn add(x: Int) -> Int {\nreturn x\n}\nreturn add(1)"),
    flow("kernel", "Int", "fn add(x: Int) -> Int {\nreturn x\n}\nreturn add(2)"),
  ));
});

test("positional arguments after named arguments are refused on every path", async () => {
  for (const call of [
    "h(b: 2, 1)",
    "h(a: 1, 2)",
    "step h(b: 2, 1)",
    "h(1, h(b: 2, 1))",
    "external(b: 2, 1)",
  ]) await refused(program(h, flow("kernel", "Int", "return " + call)), "FUNGI-TYPE-005");
  await refused(program(h, flow("kernel", "Int", "fn helper(a: Int, b: Int) -> Int {\nreturn a\n}\nreturn helper(b: 2, 1)")), "FUNGI-TYPE-005");
  await refused(program(flow("kernel", "Int", "return Receiver.send(b: 2, 1)")), "FUNGI-TYPE-005");
});

test("mixed and reordered calls cannot bypass response denial", async () => {
  const helper = flow("h", "Response", "return { name: a }", "a: String, b: String");
  const kernel = body => [
    "pure flow kernel(user: User) -> Response",
    "contract {",
    'intent { "Compute a value." }',
    "effects {}",
    "response {",
    "denies { email }",
    "}",
    "}",
    "{",
    body,
    "}",
  ].join("\n");
  await accepted(program(helper, kernel("return h(user.name, b: user.email)")));
  for (const call of [
    "h(b: user.name, user.email)",
    "h(a: user.name, user.email)",
    "step h(b: user.email, user.name)",
  ]) {
    const text = program(helper, kernel("return " + call));
    const p = parse(text);
    assert.ok(checkReturnTypes(p.ast, p.flows).some(d => d.code === "FUNGI-TYPE-005"), text);
    await refused(text, ["FUNGI-TYPE-005", "FUNGI-GOV-003"]);
  }
  for (const call of ["h(user.email, b: user.name)", "h(b: user.name, a: user.email)"]) {
    await refused(program(helper, kernel("return " + call)), "FUNGI-GOV-003");
  }
});

test("duplicate and ambiguous flow declarations are refused", async () => {
  await refused(program(h, flow("h", "Int", "return 0"), flow("kernel", "Int", "return h()")), "FUNGI-NAME-002");
  await refused(program(h, h, flow("kernel", "Int", "return 1")), "FUNGI-NAME-002");
  const governed = "governed floor_3 flow h() -> Int\ncontract {\nintent { \"Compute a value.\" }\neffects {}\n}\n{\nreturn 0\n}";
  await refused(program(h, governed, flow("kernel", "Int", "return 1")), "FUNGI-NAME-002");
  await refused(program(flow("kernel", "Int", "fn helper() -> Int {\nreturn 1\n}\nfn helper() -> Int {\nreturn 2\n}\nreturn helper()")), "FUNGI-NAME-002");
  await refused(program(h, flow("kernel", "Int", "fn h(x: Int) -> Int {\nreturn x\n}\nreturn h(1)")), "FUNGI-NAME-002");
  await refused(program(flow("h", "Int", "return a", "a: Int, a: Int"), flow("kernel", "Int", "return h(1, 2)")), "FUNGI-NAME-002");
  const policy = loadDirectGirProvenancePolicy();
  for (const value of [-2147483648, -1, 0, 1, 2, 7, 2147483647]) {
    assert.equal(policy.dpUnambiguousCallK3(value), value === 1 ? 1 : value === 0 ? 0 : -1);
  }
});

const returnedExpression = (p, flowIndex = 1) => p.ast.children[flowIndex].children.at(-1).children.at(-1).children[0];
const withoutLocations = value => JSON.parse(JSON.stringify(value, (key, v) => key === "location" ? undefined : v));

test("GIR expressions preserve named argument values in parameter order", async () => {
  const helper = flow("h", "Int", "return a", "a: Int, b: Int");
  const expression = (call, extra = []) => {
    const p = parse(program(helper, flow("kernel", "Int", "return " + call, "a: Int, b: Int"), ...extra));
    return { p, expr: returnedExpression(p) };
  };
  for (const [named, positional] of [
    ["h(1, b: 2)", "h(1, 2)"],
    ["h(a: 1, b: 2)", "h(1, 2)"],
    ["h(b: 2, a: 1)", "h(1, 2)"],
    ["h(b: h(b: 3, a: 2), a: b)", "h(b, h(2, 3))"],
    ["step h(b: 2, a: 1)", "step h(1, 2)"],
  ]) {
    const a = expression(named);
    const b = expression(positional);
    assert.deepEqual(withoutLocations(emitExpr(a.expr, a.p.ast)), withoutLocations(emitExpr(b.expr)), named);
    assert.throws(() => emitExpr(a.expr), error => error.code === "FUNGI-TYPE-005", named);
  }

  const local = parse(program(
    flow("first", "Int", "fn add(x: Int, y: Int) -> Int {\nreturn x\n}\nreturn add(y: 2, x: 1)"),
    flow("second", "Int", "fn add(y: Int, x: Int) -> Int {\nreturn x\n}\nreturn add(y: 2, x: 1)"),
  ));
  assert.deepEqual(emitExpr(returnedExpression(local, 0), local.ast).args.map(a => a.value), ["1", "2"]);
  assert.deepEqual(emitExpr(returnedExpression(local, 1), local.ast).args.map(a => a.value), ["2", "1"]);

  for (const call of [
    "h(b: 2, 1)", "h(a: 1, a: 2)", "h(1, a: 2)", "h(1, unknown: 2)",
    "h(a: 1)", "external(a: 1, b: 2)", "Receiver.send(a: 1, b: 2)",
  ]) {
    const a = expression(call);
    assert.throws(() => emitExpr(a.expr, a.p.ast), error => error.code === "FUNGI-TYPE-005", call);
  }
  const duplicate = expression("h(b: 2, a: 1)", [helper]);
  assert.throws(() => emitExpr(duplicate.expr, duplicate.p.ast), error => error.code === "FUNGI-TYPE-005");
  const shadowed = parse(program(helper, flow("kernel", "Int", "return h(b: 2, a: 1)", "h: Int")));
  assert.throws(() => emitExpr(returnedExpression(shadowed), shadowed.ast), error => error.code === "FUNGI-TYPE-005");

  const malformed = expression("h(b: 2, a: 1)");
  malformed.expr.children[0].children.push(structuredClone(malformed.expr.children[0].children[0]));
  assert.throws(() => emitExpr(malformed.expr, malformed.p.ast), error => error.code === "FUNGI-TYPE-005");
});

test("branch-exit GIR, WAT and WASM execute named arguments in parameter order", async () => {
  const helper = flow("h", "Int", "if a == 7 { return b }\nreturn 0", "a: Int, b: Int");
  const make = call => program(helper, flow("kernel", "Int", "return " + call, "a: Int, b: Int"));
  const expected = await proveBranchExitLowering(make("h(7, h(7, 1))"));
  assert.equal(expected.verdict, 1, show(expected));
  for (const call of [
    "h(7, b: h(7, 1))",
    "h(a: 7, b: h(b: 1, a: 7))",
    "h(b: h(b: 1, a: 7), a: 7)",
    "h(b: h(7, b: 1), a: 7,)",
    "h(b: h(7, 1), // preserve the following argument\n a: 7)",
  ]) {
    const source = make(call);
    const r = await proveBranchExitLowering(source);
    assert.equal(r.verdict, 1, call + "\n" + show({ reason: r.reason, stages: r.stages }));
    assert.deepEqual(r.artifacts.gir.branchControl.flows, expected.artifacts.gir.branchControl.flows, call);
    assert.equal(r.artifacts.gir.branchControl.sourceHash, createHash("sha256").update(source).digest("hex"));
    const instance = new WebAssembly.Instance(new WebAssembly.Module(r.artifacts.wasm));
    assert.equal(instance.exports.kernel(100, 200), 1, call);
    assert.equal(verifyBranchExitGir(source, r.artifacts.gir).verdict, 1);
    assert.equal(verifyBranchExitWat(source, r.artifacts.wat).verdict, 1);
    assert.equal(verifyBranchExitWasm(source, r.artifacts.wasm).verdict, 1);

    const wrong = await proveBranchExitLowering(make("h(a, b)"));
    assert.equal(wrong.verdict, 1);
    assert.notEqual(verifyBranchExitWat(source, wrong.artifacts.wat).verdict, 1, call);
    assert.notEqual(verifyBranchExitWasm(source, wrong.artifacts.wasm).verdict, 1, call);
  }
  for (const call of ["h(b: 2, 1)", "h(a: 1, a: 2)", "h(1, a: 2)", "h(1, unknown: 2)", "h(a: 1)", "Ok(a: 1)"]) {
    const r = await proveBranchExitLowering(make(call));
    assert.notEqual(r.verdict, 1, call);
    assert.equal(r.admit, false, call);
    assert.equal(r.artifacts, undefined, call);
  }
});
