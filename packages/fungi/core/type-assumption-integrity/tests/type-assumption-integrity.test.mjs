import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { TYPE_ASSUMPTION_INTEGRITY_WASM_PIN, loadTypeAssumptionIntegrityPolicy, createTypeAssumptionIntegrityReader } from "../host/index.mjs";
import { buildTypeAssumptionIntegrity } from "../wasm/build-wasm.mjs";
import { compileSource, checkSource } from "../../core-compiler/host/pipeline.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { emitGIR, computeGIRHash } from "../../core-compiler/host/gir.mjs";
import { upgradeGirV1ToV2, downgradeGirV2ToV1, computeGIRV2Hash } from "../../core-compiler/host/gir-v2.mjs";
import { verifyGirV2ContractContent } from "../../gir-contract-content/host/index.mjs";
import { checkGirKernelExtract, verifyGirKernelExtractCertificate } from "../../gir-kernel-extract/host/index.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "type_assumption_integrity.fungi.mutations.json"), "utf8"));
const options = { file: "kernel.fungi", requireVersionHeader: true, governanceMode: "production", target: "gir" };
const show = value => JSON.stringify(value, (_, v) => typeof v === "bigint" ? String(v) : v);
const marker = () => ({ kind: "identifier", value: "unsupported:type-assumption-integrity" });

function source(extra = "", intent = 'intent { "Compute a value." }', header = "", prefix = "") {
  return [
    "@version 1", prefix,
    "pure flow kernel(left: Int) -> Int",
    "contract " + header + " {",
    intent,
    ...(extra.startsWith("effects ") ? [] : ["effects {}"]),
    extra,
    "}",
    "{", "return left", "}", "",
  ].join("\n");
}
async function compile(text) {
  const c = await compileSource(text, options);
  assert.equal(c.ok, true, text + "\n" + show(c.diagnostics));
  return c;
}
function withheld(c, label) {
  assert.equal(c.ok, false, label);
  assert.equal(c.pipelineVerdict, -1, label);
  assert.equal(c.gir, null, label);
  assert.equal(c.girHash, null, label);
  assert.equal(c.wasm, null, label);
}
async function refuses(text) {
  const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
  assert.ok(parsed.diagnostics.some(d => d.code === "FUNGI-CONTRACT-031" && d.severity === "error"), text + "\n" + show(parsed.diagnostics));
  withheld(await compileSource(text, options), text);
  assert.throws(() => emitGIR(parsed.ast, parsed.flows ?? [], []), error => error.code === "FUNGI-CONTRACT-031" || error.code === "FUNGI-CONTRACT-029", text);
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildTypeAssumptionIntegrity();
  const b = await buildTypeAssumptionIntegrity();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "type_assumption_integrity.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, TYPE_ASSUMPTION_INTEGRITY_WASM_PIN.bytes);
  assert.equal(sha256(bytes), TYPE_ASSUMPTION_INTEGRITY_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const ex = loadTypeAssumptionIntegrityPolicy();
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

const top = prefix => source("", undefined, "", prefix);
const content = gir => gir.flows[0].contractContent.direct[0].children;
const strip = value => JSON.parse(JSON.stringify(value, (k, v) => k === "location" ? undefined : v));

test("module-level aliases, inline enums and inline records are preserved in GIR v1 and v2", async () => {
  const prefix = [
    "type Simple = String // comment",
    'type PatientId = Brand<String, "PatientId">',
    "type MatrixData = Result<Tensor<Float32, [Batch, 64]>, Error>",
    'type Auth = Authority<"slide.vok.admitted-object.v1">',
    "type Masked = view(read | secret)",
    "type PatientError = enum {",
    "  NotFound, Unauthorized",
    "}",
    "type Claims = record { readonly sub: redacted String readonly exp: Timestamp }",
    "type Pair = record {",
    "  first: List<Int>,",
    "  second: protected String,",
    "}",
  ].join("\n");
  const c = await compile(top(prefix));
  const ast = c.ast.children.filter(n => n.kind === "typeDecl");
  assert.deepEqual(c.gir.typeDeclarations, strip(ast));
  assert.deepEqual(c.gir.typeDeclarations.map(t => t.value),
    ["Simple", "PatientId", "MatrixData", "Auth", "Masked", "PatientError", "Claims", "Pair"]);
  assert.equal(c.gir.typeDeclarations[1].children[0].value, 'Brand<String,"PatientId">');
  assert.deepEqual(c.gir.typeDeclarations[5].children[0].children,
    [{ kind: "enumVariant", value: "NotFound" }, { kind: "enumVariant", value: "Unauthorized" }]);
  assert.deepEqual(c.gir.typeDeclarations[6].children[0].children, [
    { kind: "paramDecl", value: "sub: redacted String", readonly: true },
    { kind: "paramDecl", value: "exp: Timestamp", readonly: true },
  ]);
  assert.deepEqual(c.gir.typeDeclarations[7].children[0].children.map(f => f.value),
    ["first: List<Int>", "second: protected String"]);
  const v2 = upgradeGirV1ToV2(c.gir);
  assert.deepEqual(v2.typeDeclarations, c.gir.typeDeclarations);
  assert.deepEqual(downgradeGirV2ToV1(v2).typeDeclarations, c.gir.typeDeclarations);
  const changed = { ...c.gir, typeDeclarations: JSON.parse(JSON.stringify(c.gir.typeDeclarations)) };
  changed.typeDeclarations[0].children[0].value = "Int";
  assert.notEqual(computeGIRHash(changed), computeGIRHash(c.gir));
  assert.notEqual(computeGIRV2Hash(upgradeGirV1ToV2(changed)), computeGIRV2Hash(v2));
  const plain = await compile(source());
  assert.equal(Object.hasOwn(plain.gir, "typeDeclarations"), false);
  assert.equal(Object.hasOwn(upgradeGirV1ToV2(plain.gir), "typeDeclarations"), false);
});

test("contract and inherited types and assumptions are preserved", async () => {
  const c = await compile(source([
    "types { type A = String }",
    "types { type E = enum { X Y } }",
    "types { type R = record { x: Int } }",
    'assuming(other, "claim")',
    'assuming(other, "claim") { note "text" }',
    'assuming(\n other,\n "multiline"\n) {}',
  ].join("\n")));
  const v2 = upgradeGirV1ToV2(c.gir);
  assert.deepEqual(v2.flows[0].contractContent, c.gir.flows[0].contractContent);
  const types = content(c.gir).filter(n => n.value === "types:block").map(n => n.children[0]);
  assert.deepEqual(types.map(t => t.value), ["A", "E", "R"]);
  assert.equal(types[1].children[0].children.length, 2);
  assert.equal(types[2].children[0].children[0].value, "x: Int");
  const assumptions = content(c.gir).filter(n => n.kind === "assumingDecl");
  assert.deepEqual(assumptions.map(a => [a.flowRef, a.claim, a.children.map(n => n.value)]), [
    ["other", '"claim"', []],
    ["other", '"claim"', ["note", '"text"']],
    ["other", '"multiline"', []],
  ]);
  const inherited = await compile(source("use Shared", undefined, "", "contract set Shared {\ntypes { type A = enum { X Y } }\n}"));
  const iv2 = upgradeGirV1ToV2(inherited.gir);
  assert.deepEqual(iv2.flows[0].contractContent, inherited.gir.flows[0].contractContent);
  assert.ok(show(iv2.flows[0].contractContent.inherited).includes('"enumVariant"'));
  const flowNode = inherited.ast.children.find(n => n.kind === "pureFlowDecl");
  assert.equal(verifyGirV2ContractContent({ program: inherited.ast, flowNode, gir: iv2 }).verdict, 1);
});

const badTypes = [
  "type A",
  "type A String",
  "type = String",
  "type A =",
  "type A = String extra",
  "type A = String | Int",
  "type A = List<String,>",
  "type A = List<String",
  "type A = List<42>",
  'type A = Brand<String, "">',
  "type A = Brand<String, 42>",
  "type A = Tensor<Float32, []>",
  "type A = Tensor<Float32, [1,]>",
  "type A = Tensor<Float32, [0, 2]>",
  "type A = protected",
  "type A = view",
  "type A = view()",
  "type A = view(read |)",
  "type A = view(read secret)",
  "type A = enum",
  "type A = enum {}",
  "type A = enum { X X }",
  "type A = enum { , X }",
  "type A = enum { X,, Y }",
  "type A = enum { X 42 }",
  "type A = enum { X Y } extra",
  "type A = record",
  "type A = record {}",
  "type A = record { x }",
  "type A = record { x: }",
  "type A = record { x: Int, x: String }",
  "type A = record { x: Int extra }",
  "type A = record { x: List<,> }",
  "type A = record { x: Int } extra",
  "type A = record { " + Array.from({ length: 65 }, (_, i) => "f" + i + ": Int").join(", ") + " }",
];

test("malformed module-level and contract type declarations are refused", async () => {
  for (const declaration of badTypes) {
    await refuses(top(declaration));
    await refuses(source("types { " + declaration + "\n}"));
  }
  await refuses(top("type A = enum { X Y"));
  await refuses(top("type A = record { x: Int"));
  const legacy = top("type A { x: Int }");
  const parsed = parseProgram(legacy, "kernel.fungi", { requireVersionHeader: true });
  assert.ok(parsed.diagnostics.some(d => d.code === "FUNGI-PARSE-007"));
  withheld(await compileSource(legacy, options), legacy);
  assert.throws(() => emitGIR(parsed.ast, parsed.flows ?? [], []), error => error.code === "FUNGI-CONTRACT-031");
});

test("generic arity errors retain FUNGI-TYPE-009 and withhold output", async () => {
  for (const declaration of ["type A = List<>", "type A = List<String, Int>", "type A = Result<String>",
    "type A = Result<Tensor<Float32>, AiError>", "type A = record { x: Tensor<Float32> }"]) {
    for (const text of [top(declaration), source("types { " + declaration + "\n}")]) {
      const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
      assert.deepEqual(parsed.diagnostics.map(d => d.code), ["FUNGI-TYPE-009"], text + "\n" + show(parsed.diagnostics));
      withheld(await compileSource(text, options), text);
      assert.throws(() => emitGIR(parsed.ast, parsed.flows ?? [], []), error => error.code === "FUNGI-CONTRACT-031", text);
    }
  }
  const mixed = top("type A = List<> extra");
  const parsed = parseProgram(mixed, "kernel.fungi", { requireVersionHeader: true });
  assert.ok(parsed.diagnostics.some(d => d.code === "FUNGI-CONTRACT-031"), show(parsed.diagnostics));
  withheld(await compileSource(mixed, options), mixed);
});

test("malformed assumptions are refused", async () => {
  for (const declaration of [
    "assuming",
    "assuming()",
    "assuming other",
    'assuming(other "claim")',
    'assuming(, "claim")',
    "assuming(other,)",
    "assuming(other, claim)",
    'assuming(other, "")',
    'assuming(other, " ")',
    'assuming("other", "claim")',
    'assuming(other, "claim", extra)',
    'assuming(other, "claim"',
    'assuming(other, "claim") { nested { note } }',
    'assuming(other, "claim") { 42 }',
    'assuming(other, "claim") { "" }',
  ]) await refuses(source(declaration));
  await refuses('@version 1\npure flow kernel(left: Int) -> Int\ncontract {\nassuming(other, "claim") { note');
  const ambiguous = source('assuming(other, "claim") { note');
  withheld(await compileSource(ambiguous, options), ambiguous);
  for (const bad of [top("type A = String extra"), source("assuming()")]) {
    withheld(await checkSource(bad, options), bad);
    withheld(await compileSource(bad, { ...options, target: "wasm-standalone", watSource: "(module)" }), bad);
  }
});

test("GIR v2 upgrade and verification refuse stored failure markers and malformed types", async () => {
  const c = await compile(source("use Shared", undefined, "", "type A = String\ncontract set Shared {\ntypes { type B = Int }\n}"));
  for (const inherited of [false, true]) {
    const copy = {
      ...c.gir,
      flows: c.gir.flows.map(f => ({ ...f, contractContent: JSON.parse(JSON.stringify(f.contractContent)) })),
    };
    const stored = copy.flows[0].contractContent;
    if (inherited) stored.inherited[0].contractSet.children.push(marker());
    else stored.direct[0].children.push(marker());
    assert.throws(() => upgradeGirV1ToV2(copy), error => error.code === "FUNGI-GIR-CONTRACT-CONTENT");
  }
  const v2 = upgradeGirV1ToV2(c.gir);
  const changed = { ...v2, flows: v2.flows.map(f => ({ ...f, contractContent: JSON.parse(JSON.stringify(f.contractContent)) })) };
  changed.flows[0].contractContent.direct[0].children.push(marker());
  const flowNode = c.ast.children.find(n => n.kind === "pureFlowDecl");
  assert.notEqual(verifyGirV2ContractContent({ program: c.ast, flowNode, gir: changed }).verdict, 1);
  for (const bad of [[marker()], [{ kind: "typeDecl", value: "A" }], "invalid"]) {
    assert.throws(() => upgradeGirV1ToV2({ ...c.gir, typeDeclarations: bad }), error => error.code === "FUNGI-CONTRACT-031");
    assert.throws(() => downgradeGirV2ToV1({ ...v2, typeDeclarations: bad }), error => error.code === "FUNGI-CONTRACT-031");
  }
});

test("kernel extraction refuses malformed types and assumptions", async () => {
  const authorize = () => 1;
  const problem = text => ({
    source: text, flow: "kernel", length: 3, storage: "transient", publicData: 1,
    generation: 7, currentGeneration: 7, byteBudget: 81920,
  });
  const good = await checkGirKernelExtract({ problem: problem(source("", 'intent = "Compute a value."')), authorize });
  assert.equal(good.verdict, 1, show(good));
  const { advisory, ...certificate } = structuredClone(good.report);
  assert.equal(advisory, 1);
  for (const text of [
    source("types { type A = String extra }", 'intent = "Compute a value."'),
    source("assuming()", 'intent = "Compute a value."'),
    source("", 'intent = "Compute a value."', "", "type A"),
  ]) {
    const p = problem(text);
    const r = await checkGirKernelExtract({ problem: p, authorize });
    assert.notEqual(r.verdict, 1, text);
    assert.equal(r.exit, -1);
    assert.equal(Object.hasOwn(r, "report"), false);
    const v = await verifyGirKernelExtractCertificate({ problem: p, certificate, authorize });
    assert.notEqual(v.verdict, 1);
    assert.equal(v.exit, -1);
  }
});

test("reader and loader refuse malformed input and tampered artifacts", async () => {
  const r = createTypeAssumptionIntegrityReader();
  assert.equal(r.alias(null, [], null, false), -1);
  assert.equal(r.inline("enum", null, [], null, false, false).verdict, -1);
  assert.equal(r.assumption([], false), -1);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-type-assumption-integrity-"));
  try {
    const copy = path.join(dir, "type-assumption-integrity");
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(copy, sub), { recursive: true });
    const files = ["host/index.mjs", "src/type_assumption_integrity.fungi", "wasm/type_assumption_integrity.wat", "wasm/type_assumption_integrity.wasm"];
    for (const f of files) fs.copyFileSync(path.join(root, f), path.join(copy, f));
    const isolated = await import(pathToFileURL(path.join(copy, "host", "index.mjs")).href);
    for (const name of files.slice(1)) {
      const original = fs.readFileSync(path.join(copy, name));
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(path.join(copy, name), changed);
      assert.throws(() => isolated.loadTypeAssumptionIntegrityPolicy(), /artifact pin mismatch/);
      fs.writeFileSync(path.join(copy, name), original);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "type_assumption_integrity.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 9);
  assert.equal(r.behavioral.killed, 9);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
