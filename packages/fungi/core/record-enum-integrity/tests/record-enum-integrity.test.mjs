import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { RECORD_ENUM_INTEGRITY_WASM_PIN, loadRecordEnumIntegrityPolicy, createRecordEnumIntegrityReader } from "../host/index.mjs";
import { buildRecordEnumIntegrity } from "../wasm/build-wasm.mjs";
import { compileSource, checkSource } from "../../core-compiler/host/pipeline.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { emitGIR, computeGIRHash, validateGirProgramInvariantsK3 } from "../../core-compiler/host/gir.mjs";
import { upgradeGirV1ToV2, downgradeGirV2ToV1, computeGIRV2Hash, validateGirV2ProgramInvariantsK3 } from "../../core-compiler/host/gir-v2.mjs";
import { verifyGirV2ContractContent } from "../../gir-contract-content/host/index.mjs";
import { checkGirKernelExtract, verifyGirKernelExtractCertificate } from "../../gir-kernel-extract/host/index.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "record_enum_integrity.fungi.mutations.json"), "utf8"));
const options = { file: "kernel.fungi", requireVersionHeader: true, governanceMode: "production", target: "gir" };
const show = value => JSON.stringify(value, (_, v) => typeof v === "bigint" ? String(v) : v);
const marker = () => ({ kind: "identifier", value: "unsupported:record-enum-integrity" });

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
  assert.ok(parsed.diagnostics.some(d => d.code === "FUNGI-CONTRACT-032" && d.severity === "error"), text + "\n" + show(parsed.diagnostics));
  withheld(await compileSource(text, options), text);
  assert.throws(() => emitGIR(parsed.ast, parsed.flows ?? [], []), error => error.code === "FUNGI-CONTRACT-032" || error.code === "FUNGI-CONTRACT-029", text);
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildRecordEnumIntegrity();
  const b = await buildRecordEnumIntegrity();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "record_enum_integrity.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, RECORD_ENUM_INTEGRITY_WASM_PIN.bytes);
  assert.equal(sha256(bytes), RECORD_ENUM_INTEGRITY_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const ex = loadRecordEnumIntegrityPolicy();
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

const top = prefix => source("", undefined, "", prefix);
const strip = value => JSON.parse(JSON.stringify(value, (k, v) => k === "location" ? undefined : v));

test("standalone records and enums are preserved in source order in GIR v1 and v2", async () => {
  const prefix = [
    "record Patient {",
    "  patientId: redacted String",
    "  readonly history: List<Int>",
    '  brand: Brand<String, "Patient">',
    "  shape: Tensor<Float32, [1, 64]>",
    "  mask: view(read | secret)",
    "}",
    "type Alias = String",
    "enum Status { Ready, Done Waiting } // comment",
  ].join("\n");
  const c = await compile(top(prefix));
  assert.deepEqual(c.gir.typeDeclarations, [
    { kind: "recordDecl", value: "Patient", children: [
      { kind: "paramDecl", value: "patientId: redacted String" },
      { kind: "paramDecl", value: "history: List<Int>", readonly: true },
      { kind: "paramDecl", value: 'brand: Brand<String,"Patient">' },
      { kind: "paramDecl", value: "shape: Tensor<Float32,[1,64]>" },
      { kind: "paramDecl", value: "mask: view(read|secret)" },
    ] },
    strip(c.ast.children.find(n => n.kind === "typeDecl")),
    { kind: "enumDecl", value: "Status", children: [
      { kind: "enumVariant", value: "Ready" },
      { kind: "enumVariant", value: "Done" },
      { kind: "enumVariant", value: "Waiting" },
    ] },
  ]);
  assert.deepEqual(c.gir.typeDeclarations, strip(c.ast.children.filter(n => ["recordDecl", "typeDecl", "enumDecl"].includes(n.kind))));
  assert.equal(validateGirProgramInvariantsK3(c.gir), 1);
  const v2 = upgradeGirV1ToV2(c.gir);
  assert.equal(validateGirV2ProgramInvariantsK3(v2), 1);
  assert.deepEqual(v2.typeDeclarations, c.gir.typeDeclarations);
  const down = downgradeGirV2ToV1(v2);
  assert.deepEqual(down.typeDeclarations, c.gir.typeDeclarations);
  assert.equal(computeGIRHash(down), computeGIRHash(c.gir));
  const changed = { ...c.gir, typeDeclarations: JSON.parse(JSON.stringify(c.gir.typeDeclarations)) };
  changed.typeDeclarations[2].children[0].value = "Other";
  assert.notEqual(computeGIRHash(changed), computeGIRHash(c.gir));
  assert.notEqual(computeGIRV2Hash(upgradeGirV1ToV2(changed)), computeGIRV2Hash(v2));
});

test("keyword field names on separate lines are preserved", async () => {
  const c = await compile(top("record R {\n  type: String\n  flow: String\n}\ntype I = record {\n  type: String\n  record: Int\n}"));
  assert.deepEqual(c.gir.typeDeclarations[0].children.map(f => f.value), ["type: String", "flow: String"]);
  assert.deepEqual(c.gir.typeDeclarations[1].children[0].children.map(f => f.value), ["type: String", "record: Int"]);
});

test("malformed standalone records and enums are refused", async () => {
  for (const declaration of [
    "record R",
    "record { x: Int }",
    "record R<T> { x: T }",
    "record R {}",
    "record R { x }",
    "record R { x: }",
    "record R { x: Int, x: String }",
    "record R { , x: Int }",
    "record R { x: Int,, y: Int }",
    "record R { x: Int = 1 }",
    "record R { x: List<Int }",
    "record R { x: Int } extra",
    "record R { x: Int",
    "record R { " + Array.from({ length: 65 }, (_, i) => "f" + i + ": Int").join(", ") + " }",
    "enum E",
    "enum { X }",
    "enum E {}",
    "enum E { X X }",
    "enum E { , X }",
    "enum E { X,, Y }",
    "enum E { X(Int) }",
    "enum E { X 42 }",
    "enum E { X } extra",
    "enum E { X",
  ]) await refuses(top(declaration));
  for (const bad of [top("record R { x }"), top("enum E { X X }")]) {
    withheld(await checkSource(bad, options), bad);
    withheld(await compileSource(bad, { ...options, target: "wasm-standalone", watSource: "(module)" }), bad);
  }
});

test("standalone record fields with wrong generic arity report FUNGI-TYPE-009", async () => {
  for (const declaration of ["record R { x: Tensor<Float32> }", "record R { x: List<Int, String> }", "record R { x: List<> }"]) {
    const text = top(declaration);
    const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
    assert.deepEqual(parsed.diagnostics.map(d => d.code), ["FUNGI-TYPE-009"], text + "\n" + show(parsed.diagnostics));
    withheld(await compileSource(text, options), text);
    assert.throws(() => emitGIR(parsed.ast, parsed.flows ?? [], []), error => error.code === "FUNGI-CONTRACT-032");
  }
  const example = fs.readFileSync(path.resolve(root, "../../../..", "docs/examples/Level-7-AI/362-ai-invalid-tensor-arity/example.fungi"), "utf8");
  const c = await compileSource(example, { ...options, requireVersionHeader: false });
  withheld(c, example);
  assert.ok(c.diagnostics.some(d => d.code === "FUNGI-TYPE-009"), show(c.diagnostics));
});

test("GIR validation, upgrade and downgrade refuse malformed stored records and enums", async () => {
  const c = await compile(top("record R { x: Int }\nenum E { X Y }"));
  const v2 = upgradeGirV1ToV2(c.gir);
  const rec = children => ({ kind: "recordDecl", value: "R", children });
  const bad = [
    [marker()],
    [rec([])],
    [rec([{ kind: "paramDecl", value: "x" }])],
    [rec([{ kind: "paramDecl", value: "x: List<>" }])],
    [rec([{ kind: "paramDecl", value: "x: Int extra" }])],
    [rec([{ kind: "paramDecl", value: "x: Int", readonly: false }])],
    [rec([{ kind: "paramDecl", value: "x: Int" }, { kind: "paramDecl", value: "x: Int" }])],
    [rec([{ kind: "enumVariant", value: "X" }])],
    [{ kind: "enumDecl", value: "E", children: [] }],
    [{ kind: "enumDecl", value: "E", children: [{ kind: "enumVariant", value: "X" }, { kind: "enumVariant", value: "X" }] }],
    [{ kind: "enumDecl", value: "E", children: [{ kind: "enumVariant", value: "X" }], extra: true }],
    [{ kind: "enumDecl", value: "<unknown>", children: [{ kind: "enumVariant", value: "X" }] }],
  ];
  for (const declarations of bad) {
    const a = { ...c.gir, typeDeclarations: declarations };
    const b = { ...v2, typeDeclarations: declarations };
    assert.equal(validateGirProgramInvariantsK3(a), -1, show(declarations));
    assert.equal(validateGirV2ProgramInvariantsK3(b), -1, show(declarations));
    assert.throws(() => upgradeGirV1ToV2(a), error => ["FUNGI-CONTRACT-031", "FUNGI-CONTRACT-032"].includes(error.code));
    assert.throws(() => downgradeGirV2ToV1(b), error => ["FUNGI-CONTRACT-031", "FUNGI-CONTRACT-032"].includes(error.code));
  }
});

test("kernel extraction refuses malformed records and enums", async () => {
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
    source("", 'intent = "Compute a value."', "", "record R { x }"),
    source("", 'intent = "Compute a value."', "", "enum E { X X }"),
    source("", 'intent = "Compute a value."', "", "record R { x: List<> }"),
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
  const r = createRecordEnumIntegrityReader();
  assert.equal(r.declaration("record", null, [], null, false).verdict, -1);
  assert.equal(r.declaration("enum", null, [], null, false).verdict, -1);
  assert.equal(r.declaration("other", null, [], null, false).verdict, -1);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-record-enum-integrity-"));
  try {
    const copy = path.join(dir, "record-enum-integrity");
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(copy, sub), { recursive: true });
    const files = ["host/index.mjs", "src/record_enum_integrity.fungi", "wasm/record_enum_integrity.wat", "wasm/record_enum_integrity.wasm"];
    for (const f of files) fs.copyFileSync(path.join(root, f), path.join(copy, f));
    for (const dep of ["type-assumption-integrity", "core-compiler"]) {
      fs.symlinkSync(path.resolve(root, "..", dep), path.join(dir, dep), "junction");
    }
    const isolated = await import(pathToFileURL(path.join(copy, "host", "index.mjs")).href);
    for (const name of files.slice(1)) {
      const original = fs.readFileSync(path.join(copy, name));
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(path.join(copy, name), changed);
      assert.throws(() => isolated.loadRecordEnumIntegrityPolicy(), /artifact pin mismatch/);
      fs.writeFileSync(path.join(copy, name), original);
    }
  } finally {
    for (const dep of ["type-assumption-integrity", "core-compiler"]) {
      const link = path.join(dir, dep);
      if (fs.existsSync(link)) fs.unlinkSync(link);
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "record_enum_integrity.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 9);
  assert.equal(r.behavioral.killed, 9);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
