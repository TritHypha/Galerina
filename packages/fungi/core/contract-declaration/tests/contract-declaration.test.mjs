import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CONTRACT_DECLARATION_WASM_PIN, loadContractDeclarationPolicy, createContractDeclarationReader } from "../host/index.mjs";
import { buildContractDeclaration } from "../wasm/build-wasm.mjs";
import { compileSource, checkSource } from "../../core-compiler/host/pipeline.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { emitGIR } from "../../core-compiler/host/gir.mjs";
import { upgradeGirV1ToV2 } from "../../core-compiler/host/gir-v2.mjs";
import { verifyGirV2ContractContent } from "../../gir-contract-content/host/index.mjs";
import { checkGirKernelExtract, verifyGirKernelExtractCertificate } from "../../gir-kernel-extract/host/index.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "contract_declaration.fungi.mutations.json"), "utf8"));
const options = { file: "kernel.fungi", requireVersionHeader: true, governanceMode: "production", target: "gir" };
const show = value => JSON.stringify(value, (_, v) => typeof v === "bigint" ? String(v) : v);
const marker = () => ({ kind: "identifier", value: "unsupported:contract-declaration" });

function source(extra = "", intent = 'intent { "Compute a value." }', header = "", prefix = "") {
  return [
    "@version 1", prefix,
    "pure flow kernel(left: Int) -> Int",
    "contract " + header + " {",
    intent,
    "effects {}",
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
  assert.ok(parsed.diagnostics.some(d => d.code === "FUNGI-CONTRACT-029" && d.severity === "error"), text + "\n" + show(parsed.diagnostics));
  withheld(await compileSource(text, options), text);
  assert.throws(() => emitGIR(parsed.ast, parsed.flows ?? [], []), error => error.code === "FUNGI-CONTRACT-029", text);
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildContractDeclaration();
  const b = await buildContractDeclaration();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "contract_declaration.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, CONTRACT_DECLARATION_WASM_PIN.bytes);
  assert.equal(sha256(bytes), CONTRACT_DECLARATION_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const ex = loadContractDeclarationPolicy();
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("documented intent forms are preserved in GIR v1 and v2", async () => {
  for (const intent of [
    'intent { "Compute a value." }',
    'intent "Compute a value."',
    'intent = "Compute a value."',
    'intent {\n// comment\n"Compute a value."\n;; comment\n}',
    'intent "Compute a value.";',
    'intent = "Compute a value." ;; comment',
  ]) {
    const c = await compile(source("", intent));
    const v2 = upgradeGirV1ToV2(c.gir);
    for (const gir of [c.gir, v2]) {
      assert.equal(gir.flows[0].intent.declared, "Compute a value.", intent);
      assert.deepEqual(gir.flows[0].contractContent.direct[0].children[0], { kind: "intentDecl", value: "Compute a value." }, intent);
    }
    const flowNode = c.ast.children.find(n => n.kind === "pureFlowDecl");
    assert.equal(verifyGirV2ContractContent({ program: c.ast, flowNode, gir: v2 }).verdict, 1);
  }
  const single = '@version 1\npure flow kernel(left: Int) -> Int\ncontract { intent "Compute a value." effects {} }\n{ return left }\n';
  assert.equal((await compile(single)).gir.flows[0].intent.declared, "Compute a value.");

  for (const intent of ['intent "Outside."', 'intent = "Outside."', 'intent { "Outside." }']) {
    const text = '@version 1\npure flow kernel(left: Int) -> Int\n' + intent + '\ncontract { effects {} }\n{ return left }\n';
    const c = await compile(text);
    assert.equal(c.gir.flows[0].intent.declared, "Outside.");
    assert.equal(upgradeGirV1ToV2(c.gir).flows[0].intent.declared, "Outside.");
  }
});

test("conformance headers and contract set references are preserved", async () => {
  const prefix = "guard PaymentServiceGuard {\npermitted_effects {\naudit.write\n}\n}\ncontract set Shared {\nrules {\nrequire audit.write\n}\n}";
  const c = await compile(source("use Shared", 'intent = "Compute a value."', "[conforms_to: PaymentServiceGuard]", prefix));
  for (const gir of [c.gir, upgradeGirV1ToV2(c.gir)]) {
    assert.equal(gir.flows[0].contractContent.direct[0].conformsTo, "PaymentServiceGuard");
    assert.equal(gir.flows[0].contractContent.inherited[0].name, "Shared");
  }
});

test("unknown contract content and malformed contract declarations are refused", async () => {
  for (const extra of [
    "mystery", "42", '"text"', ",", ":", "=", "]", "version: \"1.0\"",
    "security { classification: internal }", "{ }", "use", 'use "Shared"',
  ]) await refuses(source(extra));

  for (const header of [
    "[]", "[conforms_to PaymentServiceGuard]", "[conforms_to:]",
    "[other: PaymentServiceGuard]", '[conforms_to: "PaymentServiceGuard"]',
    "[conforms_to: PaymentServiceGuard extra]", "[conforms_to: PaymentServiceGuard.Other]",
    "[conforms_to: PaymentServiceGuard, Other]", "[conforms_to: PaymentServiceGuard",
    "[conforms_to: PaymentServiceGuard] [conforms_to: PaymentServiceGuard]",
  ]) await refuses(source("", undefined, header));

  for (const text of [
    "@version 1\ncontract\n",
    "@version 1\ncontract Named {\n}\n",
    "@version 1\ncontract [conforms_to: PaymentServiceGuard]\n",
    '@version 1\npure flow kernel(left: Int) -> Int\ncontract\n',
    '@version 1\npure flow kernel(left: Int) -> Int\ncontract {\nintent "Compute a value."\n',
    '@version 1\npure flow kernel(left: Int) -> Int\ncontract\n{\nreturn left\n}\n',
  ]) await refuses(text);
});

test("extra, missing and malformed intent content is refused", async () => {
  for (const intent of [
    "intent", "intent {}", "intent { }", 'intent ""', 'intent { "" }', 'intent = ""',
    'intent { "   " }', "intent something", "intent = something", "intent =",
    'intent : "Compute a value."', 'intent == "Compute a value."',
    'intent { "Compute a value." "extra" }', 'intent { "Compute a value." extra }',
    'intent { { "Compute a value." } }', 'intent { = "Compute a value." }',
    'intent "Compute a value." "extra"', 'intent = "Compute a value." + "extra"',
    'intent "Compute a value." { }', 'intent { "Compute a value.", }',
  ]) await refuses(source("", intent));

  for (const text of [
    '@version 1\nintent "Top." extra\n',
    '@version 1\npure flow kernel(left: Int) -> Int\nintent "Outside." extra\ncontract { effects {} }\n{ return left }\n',
    '@version 1\npure flow kernel(left: Int) -> Int\ncontract {\nintent { "Compute a value."\n',
  ]) await refuses(text);

  const bad = source("mystery");
  withheld(await checkSource(bad, options), bad);
  withheld(await compileSource(bad, { ...options, target: "wasm-standalone", watSource: "(module)" }), bad);
});

test("GIR v2 upgrade and verification refuse stored failure markers", async () => {
  const c = await compile(source("use Shared", undefined, "", "contract set Shared {\nrules {\nrequire audit.write\n}\n}"));
  for (const inherited of [false, true]) {
    const copy = {
      ...c.gir,
      flows: c.gir.flows.map(f => ({ ...f, contractContent: JSON.parse(JSON.stringify(f.contractContent)) })),
    };
    const content = copy.flows[0].contractContent;
    if (inherited) content.inherited[0].contractSet.children.push(marker());
    else content.direct[0].children.push(marker());
    assert.throws(() => upgradeGirV1ToV2(copy), error => error.code === "FUNGI-GIR-CONTRACT-CONTENT");
  }
  const v2 = upgradeGirV1ToV2(c.gir);
  const changed = { ...v2, flows: v2.flows.map(f => ({ ...f, contractContent: JSON.parse(JSON.stringify(f.contractContent)) })) };
  changed.flows[0].contractContent.direct[0].children.push(marker());
  const flowNode = c.ast.children.find(n => n.kind === "pureFlowDecl");
  assert.notEqual(verifyGirV2ContractContent({ program: c.ast, flowNode, gir: changed }).verdict, 1);
});

test("kernel extraction refuses malformed contracts and intents", async () => {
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
    source("mystery"),
    source("", 'intent { "Compute a value." "extra" }'),
    source("", undefined, "[conforms_to PaymentServiceGuard]"),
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
  const r = createContractDeclarationReader();
  assert.equal(r.header(null), -1);
  assert.equal(r.intent(1, null, true), -1);
  assert.equal(r.clause(null), -1);
  assert.equal(r.body(false, true), -1);
  assert.equal(r.body(true, false), -1);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-contract-declaration-"));
  try {
    const copy = path.join(dir, "contract-declaration");
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(copy, sub), { recursive: true });
    const files = ["host/index.mjs", "src/contract_declaration.fungi", "wasm/contract_declaration.wat", "wasm/contract_declaration.wasm"];
    for (const f of files) fs.copyFileSync(path.join(root, f), path.join(copy, f));
    const isolated = await import(pathToFileURL(path.join(copy, "host", "index.mjs")).href);
    for (const name of files.slice(1)) {
      const original = fs.readFileSync(path.join(copy, name));
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(path.join(copy, name), changed);
      assert.throws(() => isolated.loadContractDeclarationPolicy(), /artifact pin mismatch/);
      fs.writeFileSync(path.join(copy, name), original);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "contract_declaration.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 17);
  assert.equal(r.behavioral.killed, 17);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
