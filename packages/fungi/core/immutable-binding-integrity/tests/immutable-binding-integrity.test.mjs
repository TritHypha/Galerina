import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { IMMUTABLE_BINDING_INTEGRITY_WASM_PIN, loadImmutableBindingIntegrityPolicy, checkImmutableBindings } from "../host/index.mjs";
import { buildImmutableBindingIntegrity } from "../wasm/build-wasm.mjs";
import { compileSource, checkSource } from "../../core-compiler/host/pipeline.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { emitGIR, emitVerifiedUnoptimizedGIR } from "../../core-compiler/host/gir.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "immutable_binding_integrity.fungi.mutations.json"), "utf8"));
const wat = fs.readFileSync(path.join(root, "wasm", "immutable_binding_integrity.wat"), "utf8");
const options = { file: "kernel.fungi", requireVersionHeader: true, governanceMode: "production", target: "gir" };
const parse = text => parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
const program = (body, params = "left: Int", prefix = "") =>
  ["@version 1", prefix, "flow kernel(" + params + ") -> Int {", ...body, "}", ""].join("\n");

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildImmutableBindingIntegrity();
  const b = await buildImmutableBindingIntegrity();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "immutable_binding_integrity.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, IMMUTABLE_BINDING_INTEGRITY_WASM_PIN.bytes);
  assert.equal(sha256(bytes), IMMUTABLE_BINDING_INTEGRITY_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const ex = loadImmutableBindingIntegrityPolicy();
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

const invalid = [
  ["let", program(["let x = 1", "x = 2", "return x"])],
  ["typed let", program(["let x: Int = 1", "x = 2", "return x"])],
  ["unsafe let", program(["unsafe let x: Int = 1", "x = 2", "return x"])],
  ["safe let", program(["safe let x: Int = 1", "x = 2", "return x"])],
  ["readonly", program(["readonly x: Int = 1", "x = 2", "return x"])],
  ["static", program(["static X = 1", "X = 2", "return X"])],
  ["top-level static", program(["X = 2", "return X"], "left: Int", "static X = 1")],
  ["parameter", program(["left = 2", "return left"])],
  ["readonly parameter", program(["left = 2", "return left"], "readonly left: Int")],
  ["tainted parameter", program(["left = 2", "return left"], "tainted left: Int")],
  ["nested branch", program(["let x = 1", "if left == 1 {", "x = 2", "return x", "}", "return x"])],
  ["loop", program(["let x = 1", "while left == 1 {", "x = 2", "return x", "}", "return x"])],
  ["match arm", program(["let x = 1", "match x {", "1 => x = 2", "_ => return x", "}", "return x"])],
  ["match binding", program(["match left {", "Some(v) => { v = 2 }", "_ => return left", "}", "return left"])],
  ["for loop", program(["for i in left {", "i = 2", "}", "return left"])],
  ["immutable shadow", program(["mut x = 1", "if left == 1 {", "let x = 2", "x = 3", "return x", "}", "x = 4", "return x"])],
  ["same-scope redeclaration", program(["let x = 1", "mut x = 2", "x = 3", "return x"])],
  ["special name", program(["let __proto__ = 1", "__proto__ = 2", "return left"])],
];

test("immutable reassignment withholds GIR and WASM on every compilation path", async () => {
  for (const [label, text] of invalid) {
    const parsed = parse(text);
    assert.deepEqual(parsed.diagnostics.filter(d => d.severity === "error"), [], label);
    const found = checkImmutableBindings(parsed.ast, "kernel.fungi");
    assert.equal(found.length, 1, label + " " + JSON.stringify(found));
    assert.equal(found[0].code, "FUNGI-BINDING-005", label);
    assert.throws(() => emitGIR(parsed.ast, parsed.flows, []), { code: "FUNGI-BINDING-005" }, label);
    assert.throws(() => emitGIR(structuredClone(parsed.ast), structuredClone(parsed.flows), [], {
      source: text, file: "kernel.fungi", requireVersionHeader: true,
    }), { code: "FUNGI-BINDING-005" }, label);
    const results = [
      await compileSource(text, options),
      await checkSource(text, options),
      await compileSource(text, { ...options, target: "wasm-standalone", watSource: wat }),
    ];
    for (const c of results) {
      assert.equal(c.ok, false, label);
      assert.equal(c.gir, null, label);
      assert.equal(c.girHash, null, label);
      assert.equal(c.wasm, null, label);
      assert.equal(c.diagnostics.filter(d => d.code === "FUNGI-BINDING-005" && d.severity === "error").length, 1, label + " " + JSON.stringify(c.diagnostics));
    }
  }
});

test("mutable bindings and separate scopes remain valid", async () => {
  const valid = [
    program(["mut x = 1", "x = 2", "return x"]),
    program(["mut x: Int = 1", "while x < 3 {", "x = x + 1", "}", "return x"]),
    program(["unsafe mut x: Int = 1", "x = 2", "return x"]),
    program(["let x = 1", "if left == 1 {", "mut x = 2", "x = 3", "return x", "}", "return x"]),
    program(["mut x = 1", "if left == 1 {", "let x = 2", "return x", "}", "x = 4", "return x"]),
    program(["mut x = 1", "match left {", "Some(v) => { x = 2 }", "_ => return x", "}", "return x"]),
    program(["let x = 1", "let y = x", "return y"]),
    ["@version 1", "flow first() -> Int {", "let x = 1", "return x", "}", "flow second() -> Int {", "mut x = 1", "x = 2", "return x", "}", ""].join("\n"),
  ];
  for (const text of valid) {
    const parsed = parse(text);
    assert.deepEqual(parsed.diagnostics.filter(d => d.severity === "error"), [], text);
    assert.deepEqual(checkImmutableBindings(parsed.ast), [], text);
    assert.ok(emitVerifiedUnoptimizedGIR(parsed.ast, parsed.flows, []).gir, text);
    const c = await compileSource(text, { ...options, target: "wasm-standalone", watSource: wat });
    assert.equal(c.ok, true, text + "\n" + JSON.stringify(c.diagnostics));
    assert.ok(c.gir, text);
    assert.ok(c.wasm, text);
  }
});

test("assignments to undeclared and out-of-scope names withhold GIR and WASM", async () => {
  const cases = [
    ["undeclared", program(["x = 2", "return left"]), "FUNGI-NAME-001"],
    ["out of scope", program(["if left == 1 {", "mut x = 1", "return x", "}", "x = 2", "return left"]), "FUNGI-NAME-001"],
    ["before declaration", program(["x = 2", "mut x = 1", "return x"]), "FUNGI-NAME-001"],
    ["other flow", ["@version 1", "flow first() -> Int {", "mut x = 1", "return x", "}", "flow kernel() -> Int {", "x = 2", "return 1", "}", ""].join("\n"), "FUNGI-NAME-001"],
    ["after loop", program(["for i in left {", "let y = i", "}", "i = 2", "return left"]), "FUNGI-NAME-001"],
    ["after match", program(["match left {", "Some(v) => { return v }", "_ => return left", "}", "v = 2", "return left"]), "FUNGI-NAME-001"],
    ["special name", program(["__proto__ = 2", "return left"]), "FUNGI-NAME-001"],
    ["ordinary output", program(["output = 2", "return left"]), "FUNGI-NAME-001"],
    ["missing fallback", program(["compute target gpu {", "output = left", "}", "return left"]), "FUNGI-TARGET-001"],
    ["invalid fallback", program(["compute target gpu {", "fallback weird", "output = left", "}", "return left"]), "FUNGI-TARGET-001"],
    ["unknown target", program(["compute target weird {", "fallback cpu", "output = left", "}", "return left"]), "FUNGI-NAME-001"],
    ["remote target", program(["compute target remote {", "fallback cpu", "output = left", "}", "return left"]), "FUNGI-NAME-001"],
    ["nested compute assignment", program(["compute target cpu {", "if left == 1 {", "output = left", "}", "}", "return left"]), "FUNGI-NAME-001"],
    ["repeated compute output", program(["compute target cpu {", "output = left", "output = 2", "}", "return output"]), "FUNGI-BINDING-005"],
    ["compute output after block", program(["compute target cpu {", "output = left", "}", "output = 2", "return output"]), "FUNGI-BINDING-005"],
    ["compute overwrites immutable", program(["let output = 1", "compute target cpu {", "output = left", "}", "return output"]), "FUNGI-BINDING-005"],
  ];
  for (const [label, text, code] of cases) {
    const parsed = parse(text);
    assert.deepEqual(parsed.diagnostics.filter(d => d.severity === "error"), [], label + " " + JSON.stringify(parsed.diagnostics));
    assert.throws(() => emitGIR(parsed.ast, parsed.flows, []), { code }, label);
    assert.throws(() => emitGIR(structuredClone(parsed.ast), structuredClone(parsed.flows), [], {
      source: text, file: "kernel.fungi", requireVersionHeader: true,
    }), { code }, label);
    for (const c of [
      await compileSource(text, options),
      await checkSource(text, options),
      await compileSource(text, { ...options, target: "wasm-standalone", watSource: wat }),
    ]) {
      assert.equal(c.ok, false, label);
      assert.equal(c.gir, null, label);
      assert.equal(c.girHash, null, label);
      assert.equal(c.wasm, null, label);
      assert.ok(c.diagnostics.some(d => d.code === code && d.severity === "error"), label + " " + JSON.stringify(c.diagnostics));
    }
  }
});

test("documented compute outputs and mutable assignments remain valid", async () => {
  const cases = [
    program(["compute target gpu {", "fallback cpu", "output = left", "}", "return output"]),
    program(["compute target best {", "fallback gpu", "fallback cpu", "score = left", "}", "return score"]),
    program(["compute target cpu {", "score = left", "}", "return score"]),
    program(["mut x = 1", "x = 2", "compute target cpu {", "x = 3", "}", "return x"]),
    fs.readFileSync(path.resolve(root, "../../../..", "archive-ts-packages/galerina-core/examples/gpu-plan.fungi"), "utf8"),
    fs.readFileSync(path.resolve(root, "../../../..", "archive-ts-packages/galerina-core/examples/photonic-plan.fungi"), "utf8"),
  ];
  for (const text of cases) {
    const parsed = parse(text);
    assert.deepEqual(checkImmutableBindings(parsed.ast), [], text);
    assert.ok(emitVerifiedUnoptimizedGIR(parsed.ast, parsed.flows, []).gir, text);
    const c = await compileSource(text, { ...options, target: "wasm-standalone", watSource: wat });
    assert.equal(c.ok, true, text + "\n" + JSON.stringify(c.diagnostics));
    assert.ok(c.gir, text);
    assert.ok(c.wasm, text);
  }
});

test("reads of undeclared and out-of-scope names withhold GIR and WASM", async () => {
  const cases = [
    ["undeclared", program(["return missing"]), "missing"],
    ["capitalized out of scope", program(["if left == 1 {", "let Missing = 1", "return Missing", "}", "return Missing"]), "Missing"],
    ["out of scope", program(["if left == 1 {", "let x = 1", "return x", "}", "return x"]), "x"],
    ["before declaration", program(["let y = x", "let x = 1", "return y"]), "x"],
    ["self initializer", program(["let x = x", "return x"]), "x"],
    ["other flow", ["@version 1", "flow first(x: Int) -> Int {", "return x", "}", "flow kernel() -> Int {", "return x", "}", ""].join("\n"), "x"],
    ["loop collection", program(["for i in i {", "let y = i", "}", "return left"]), "i"],
    ["after loop", program(["for i in left {", "let y = i", "}", "return i"]), "i"],
    ["after match", program(["match left {", "Some(v) => { return v }", "_ => return left", "}", "return v"]), "v"],
    ["guard", program(["match left {", "when missing => return left", "_ => return left", "}"]), "missing"],
    ["member", program(["return missing.field"]), "missing"],
    ["method receiver", program(["return missing.field(left)"]), "missing"],
    ["record value", program(["return { field: missing }"]), "missing"],
    ["named argument", program(["return Ok(field: missing)"]), "missing"],
    ["list", program(["return [left, missing]"]), "missing"],
    ["assignment value", program(["mut x = 1", "x = missing", "return x"]), "missing"],
    ["special name", program(["return __proto__"]), "__proto__"],
    ["constructor name", program(["return constructor"]), "constructor"],
    ["result outside postcondition", program(["return result"]), "result"],
    ["compute unknown read", program(["compute target cpu {", "output = missing", "}", "return output"]), "missing"],
    ["compute self read", program(["compute target cpu {", "output = output + 1", "}", "return output"]), "output"],
    ["compute local leak", program(["compute target cpu {", "let inside = left", "output = inside", "}", "return inside"]), "inside"],
    ["top-level static", program(["return left"], "left: Int", "static X = missing"), "missing"],
  ];
  for (const [label, text, name] of cases) {
    const parsed = parse(text);
    assert.deepEqual(parsed.diagnostics.filter(d => d.severity === "error"), [], label + " " + JSON.stringify(parsed.diagnostics));
    const found = checkImmutableBindings(parsed.ast, "kernel.fungi");
    assert.ok(found.some(d => d.code === "FUNGI-NAME-001" && d.message.includes("'" + name + "'")), label + " " + JSON.stringify(found));
    assert.throws(() => emitGIR(parsed.ast, parsed.flows, []), { code: "FUNGI-NAME-001" }, label);
    assert.throws(() => emitGIR(structuredClone(parsed.ast), structuredClone(parsed.flows), [], {
      source: text, file: "kernel.fungi", requireVersionHeader: true,
    }), { code: "FUNGI-NAME-001" }, label);
    for (const c of [
      await compileSource(text, options),
      await checkSource(text, options),
      await compileSource(text, { ...options, target: "wasm-standalone", watSource: wat }),
    ]) {
      assert.equal(c.ok, false, label);
      assert.equal(c.gir, null, label);
      assert.equal(c.girHash, null, label);
      assert.equal(c.wasm, null, label);
      assert.ok(c.diagnostics.some(d => d.code === "FUNGI-NAME-001" && d.severity === "error"), label);
    }
  }
});

test("built-ins, parameters, patterns, module declarations and compute outputs remain readable", async () => {
  const cases = [
    program(["return left"]),
    program(["return left"], "readonly left: Int"),
    program(["return left"], "tainted left: Int"),
    program(["let a = None", "let b = Some(left)", "let c = Ok(left)", "let d = Err(left)", "return Array.len([left])"]),
    program(["return Verdict.Allow"]),
    program(["return redact(left)"]),
    program(["return LIMIT"], "left: Int", "static LIMIT = 3"),
    program(["return later(left)"], "left: Int", "pure flow later(x: Int) -> Int {\n return x\n}"),
    program(["return later(left)", ], "left: Int") + "pure flow later(x: Int) -> Int {\n return x\n}\n",
    program(["return Color.Red"], "left: Int", "enum Color {\n Red\n Blue\n}"),
    program(["return Pair { value: left }"], "left: Int", "record Pair {\n value: Int\n}").replace("flow kernel(left: Int) -> Int", "flow kernel(left: Int) -> Pair"),
    program(["let pair = { first: left, second: 2 }", "return pair.first"]),
    program(["let pair = { ...left, second: 2 }", "return left"]),
    program(["for i in left {\n let y = i\n}", "return left"]),
    program(["match left {", "Some(v) => { return v }", "_ => return left", "}"]),
    program(["match left {", "when left == 1 => return left", "_ => return 0", "}"]),
    program(["fn helper(x: Int) -> Int {", "return x", "}", "return helper(left)"]),
    program(["return step helper(left)"], "left: Int", "pure flow helper(x: Int) -> Int {\n return x\n}"),
    program(["compute target gpu {", "fallback cpu", "output = left", "second = output", "}", "return second"]),
    ["@version 1", "flow kernel(left: Int) -> Int", "contract {", "invariant {", "ensure result == left", "}", "}", "{", "return left", "}", ""].join("\n"),
  ];
  for (const text of cases) {
    const parsed = parse(text);
    assert.deepEqual(parsed.diagnostics.filter(d => d.severity === "error"), [], text + "\n" + JSON.stringify(parsed.diagnostics));
    assert.deepEqual(checkImmutableBindings(parsed.ast, "kernel.fungi"), [], text);
    assert.ok(emitVerifiedUnoptimizedGIR(parsed.ast, parsed.flows, []).gir, text);
    const c = await compileSource(text, { ...options, target: "wasm-standalone", watSource: wat });
    assert.equal(c.ok, true, text + "\n" + JSON.stringify(c.diagnostics));
    assert.ok(c.gir, text);
    assert.ok(c.wasm, text);
  }
});

test("declared secure vault state remains readable", async () => {
  const prefix = ["vault secure {", "  loginCount: Int {", "    allow kernel read", "  }", "}"].join(String.fromCharCode(10));
  const text = program(["return secure.loginCount"], "left: Int", prefix);
  assert.deepEqual(checkImmutableBindings(parse(text).ast, "kernel.fungi"), []);
  const c = await compileSource(text, options);
  assert.equal(c.ok, true, JSON.stringify(c.diagnostics, (k, v) => typeof v === "bigint" ? String(v) : v));
  const missing = program(["return secure.loginCount"]);
  const d = checkImmutableBindings(parse(missing).ast, "kernel.fungi");
  assert.equal(d.length, 1);
  assert.equal(d[0].code, "FUNGI-NAME-001");
});

test("cyclic and missing syntax trees fail closed", () => {
  const ast = { kind: "program", children: [] };
  ast.children.push(ast);
  assert.equal(checkImmutableBindings(ast)[0].code, "FUNGI-BINDING-005");
  assert.equal(checkImmutableBindings(null)[0].severity, "error");
});

test("reader and loader refuse malformed input and tampered artifacts", async () => {
  assert.equal(checkImmutableBindings(undefined)[0].code, "FUNGI-BINDING-005");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-immutable-binding-integrity-"));
  const links = [];
  try {
    for (const name of []) {
      const link = path.join(dir, name);
      fs.symlinkSync(path.resolve(root, "..", name), link, process.platform === "win32" ? "junction" : "dir");
      links.push(link);
    }
    const copy = path.join(dir, "immutable-binding-integrity");
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(copy, sub), { recursive: true });
    const files = ["host/index.mjs", "src/immutable_binding_integrity.fungi", "wasm/immutable_binding_integrity.wat", "wasm/immutable_binding_integrity.wasm"];
    for (const f of files) fs.copyFileSync(path.join(root, f), path.join(copy, f));
    const isolated = await import(pathToFileURL(path.join(copy, "host", "index.mjs")).href);
    for (const name of files.slice(1)) {
      const original = fs.readFileSync(path.join(copy, name));
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(path.join(copy, name), changed);
      assert.throws(() => isolated.loadImmutableBindingIntegrityPolicy(), /artifact pin mismatch/);
      fs.writeFileSync(path.join(copy, name), original);
    }
  } finally {
    for (const link of links) fs.unlinkSync(link);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "immutable_binding_integrity.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 24);
  assert.equal(r.behavioral.killed, 24);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});

test("direct calls to out-of-scope, scalar or unqualified runtime targets withhold GIR and WASM", async () => {
  const cases = [
    ["@version 1", "flow first() -> Int {", "fn helper() -> Int {", "return 1", "}", "return helper()", "}",
      "flow kernel() -> Int {", "return helper()", "}", ""].join("\n"),
    ["@version 1", "flow first(Helper: Int) -> Int {", "return Helper", "}",
      "flow kernel() -> Int {", "return Helper()", "}", ""].join("\n"),
    program(["return helper(left)", "fn helper(x: Int) -> Int {", "return x", "}"]),
    program(["return step helper(left)"], "left: Int", "flow first() -> Int {\nfn helper(x: Int) -> Int {\nreturn x\n}\nreturn helper(1)\n}"),
    program(["return left(1)"]),
    program(["return step left(1)"]),
    program(["let value = 1", "return value()"]),
    program(["let Value: Bool = true", "return Value()"]),
    program(["return security(left)"]),
    program(["return console(left)"]),
    program(["return shell(left)"]),
    program(["return sink_monitor(left)"]),
  ];
  for (const text of cases) {
    const parsed = parse(text);
    assert.deepEqual(parsed.diagnostics.filter(d => d.severity === "error"), [], text + "\n" + JSON.stringify(parsed.diagnostics));
    const found = checkImmutableBindings(parsed.ast, "kernel.fungi");
    assert.ok(found.some(d => d.code === "FUNGI-NAME-001" && d.message.startsWith("Cannot call")), text + "\n" + JSON.stringify(found));
    assert.throws(() => emitGIR(parsed.ast, parsed.flows, []), { code: "FUNGI-NAME-001" }, text);
    assert.throws(() => emitGIR(structuredClone(parsed.ast), structuredClone(parsed.flows), [], {
      source: text, file: "kernel.fungi", requireVersionHeader: true,
    }), { code: "FUNGI-NAME-001" }, text);
    for (const c of [
      await compileSource(text, options),
      await checkSource(text, options),
      await compileSource(text, { ...options, target: "wasm-standalone", watSource: wat }),
    ]) {
      assert.equal(c.ok, false, text);
      assert.equal(c.gir, null, text);
      assert.equal(c.girHash, null, text);
      assert.equal(c.wasm, null, text);
      assert.ok(c.diagnostics.some(d => d.code === "FUNGI-NAME-001" && d.severity === "error"), text);
    }
  }
  for (const value of [undefined, "", "step:", "#unknown", 7]) {
    const parsed = parse(program(["return helper(left)"], "left: Int", "pure flow helper(x: Int) -> Int {\nreturn x\n}"));
    const flow = parsed.ast.children[1];
    const call = flow.children.at(-1).children[0].children[0];
    assert.equal(call.kind, "callExpr");
    call.value = value;
    assert.ok(checkImmutableBindings(parsed.ast).some(d => d.code === "FUNGI-NAME-001" &&
      d.message === "Cannot resolve a call with a missing or malformed target."), String(value));
  }
});

test("declared flows, local functions, built-ins and plugin aliases remain valid call targets", () => {
  const cases = [
    program(["return helper(left)"], "left: Int", "pure flow helper(x: Int) -> Int {\nreturn x\n}"),
    program(["return step helper(left)"], "left: Int", "pure flow helper(x: Int) -> Int {\nreturn x\n}"),
    program(["fn helper(x: Int) -> Int {", "return x", "}", "return helper(left)"]),
    program(["return Some(left)"]),
    program(["return redact(left)"]),
    program(["let pair = { value: left }", "return Array.len([pair.value])"]),
    program(["return console.log(left)"]),
    program(["return Console.log(left)"]),
    program(["return Color.Red"], "left: Int", "enum Color {\nRed\nBlue\n}"),
    program(["return Analytics.run(left)"], "left: Int",
      'import plugin safe "./analytics.fungi" as Analytics { contract { access { grant ai.inference } } }'),
    program(["fn helper(x: Int) -> Int {", "return x", "}", "if left == 1 {", "let helper = 2", "return helper", "}", "return helper(left)"]),
  ];
  for (const text of cases) {
    const parsed = parse(text);
    assert.deepEqual(parsed.diagnostics.filter(d => d.severity === "error"), [], text + "\n" + JSON.stringify(parsed.diagnostics));
    assert.deepEqual(checkImmutableBindings(parsed.ast, "kernel.fungi"), [], text);
  }
});
