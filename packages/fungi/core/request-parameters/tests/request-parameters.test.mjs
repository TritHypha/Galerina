import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { REQUEST_PARAMETERS_WASM_PIN, createRequestParameterReader, createRequestParameterRestrictionReader } from "../host/index.mjs";
import { buildRequestParameters } from "../wasm/build-wasm.mjs";
import { compileSource, checkSource } from "../../core-compiler/host/pipeline.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { lex } from "../../core-compiler/host/lexer.mjs";
import { upgradeGirV1ToV2 } from "../../core-compiler/host/gir-v2.mjs";
import { verifyGirV2ContractContent } from "../../gir-contract-content/host/index.mjs";
import { deriveGirContractMetadata } from "../../gir-contract-metadata/host/index.mjs";
import { checkGirKernelExtract, verifyGirKernelExtractCertificate } from "../../gir-kernel-extract/host/index.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "request_parameters.fungi.mutations.json"), "utf8"));
const options = { file: "kernel.fungi", requireVersionHeader: true, governanceMode: "production", target: "gir" };

function source(entries, { section = "request", inherited = false, raw = false } = {}) {
  return [
    "@version 1",
    ...(inherited ? ["contract set Shared {", "audit {", "require audit.write", "}", "}"] : []),
    "pure flow kernel(left: Int) -> Int",
    "contract {",
    'intent { "Compute a value." }',
    "effects {}",
    ...(inherited ? ["use Shared"] : []),
    section + " {",
    ...(raw ? entries : ["params {", ...entries, "}"]),
    "}",
    "}", "{", "return left", "}", "",
  ].join("\n");
}
async function compile(text) {
  const c = await compileSource(text, options);
  assert.equal(c.ok, true, JSON.stringify(c.diagnostics));
  return c;
}
function paramsOf(flow) {
  const request = flow.contractContent.direct[0].children.find(n => n.value === "request:block");
  return request.children.filter(n => n.value === "params:block").flatMap(n => n.children);
}
function flowNode(c) {
  return c.ast.children.find(n => n.kind === "pureFlowDecl");
}
function verify(c, v2) {
  return verifyGirV2ContractContent({ program: c.ast, flowNode: flowNode(c), gir: v2 });
}
function tokens(text) {
  return lex(text).tokens.filter(t => t.kind !== "eof" && t.kind !== "newline").map(t => ({ kind: t.kind, value: t.value }));
}
function withheld(c, label) {
  assert.equal(c.ok, false, label);
  assert.equal(c.pipelineVerdict, -1, label);
  assert.equal(c.gir, null, label);
  assert.equal(c.girHash, null, label);
  assert.equal(c.wasm, null, label);
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildRequestParameters();
  const b = await buildRequestParameters();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "request_parameters.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, REQUEST_PARAMETERS_WASM_PIN.bytes);
  assert.equal(sha256(bytes), REQUEST_PARAMETERS_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "request_parameters.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("typed request parameters and security labels survive GIR v1 and v2", async () => {
  const labels = [
    ["", 0], ["safe", 0], ["unsafe", 1], ["tainted", 1],
    ["protected", 2], ["redacted", 2], ["secret", 2],
  ];
  for (const [label, restriction] of labels) {
    const type = (label ? label + " " : "") + "String";
    const c = await compile(source(["id: " + type]));
    const expected = [{
      kind: "requestParamDecl",
      value: "id: " + type,
      name: "id",
      ...(label ? { securityLabel: label } : {}),
      restriction,
      children: [{
        kind: "typeRef",
        value: type,
        typeStructure: { kind: "type", name: "String", generic: false, args: [], ...(label ? { securityLabel: label } : {}) },
      }],
    }];
    assert.deepEqual(paramsOf(c.gir.flows[0]), expected);
    const v2 = upgradeGirV1ToV2(c.gir);
    assert.deepEqual(paramsOf(v2.flows[0]), expected);
    assert.equal(verify(c, v2).verdict, 1);
    for (const flow of [c.gir.flows[0], v2.flows[0]]) {
      assert.equal(flow.contract.hasSensitivityQualifiers, restriction >= 1);
      assert.equal(flow.contract.hasPrivacy, restriction === 2);
      assert.deepEqual(flow.paramTypes, ["Int"]);
      assert.deepEqual(flow.effects.declared, []);
    }
  }
});

test("requirements, separators, dotted types and nested generic labels are preserved", async () => {
  const c = await compile(source([
    "require patient.id",
    "id: unsafe String, count: Int",
    "items: List<Model.unsafe, Map<String, protected Int>>",
    "other: Bool; last: safe String",
    "require trace.id",
  ]));
  const p = paramsOf(c.gir.flows[0]);
  assert.deepEqual(p.map(n => n.value), [
    "require:patient.id",
    "id: unsafe String",
    "count: Int",
    "items: List<Model.unsafe, Map<String, protected Int>>",
    "other: Bool",
    "last: safe String",
    "require:trace.id",
  ]);
  assert.equal(p[3].restriction, 2);
  assert.equal(p[3].children[0].typeStructure.args[1].args[1].securityLabel, "protected");
  assert.equal(c.gir.flows[0].contract.hasPrivacy, true);
  assert.equal(verify(c, upgradeGirV1ToV2(c.gir)).verdict, 1);
  assert.deepEqual(paramsOf((await compile(source([]))).gir.flows[0]), []);
});

test("changing or removing a recorded security label is detected", async () => {
  const a = await compile(source(["id: unsafe String"]));
  const b = await compile(source(["id: tainted String"]));
  assert.deepEqual(a.gir.flows[0].contract, b.gir.flows[0].contract);
  assert.notEqual(a.girHash, b.girHash);
  for (const mutate of [
    list => { list.splice(0, 1); },
    list => { delete list[0].securityLabel; },
    list => { list[0].children[0].typeStructure.securityLabel = "safe"; },
    list => { list[0].restriction = 0; },
  ]) {
    const v2 = JSON.parse(JSON.stringify(upgradeGirV1ToV2(a.gir)));
    const request = v2.flows[0].contractContent.direct[0].children.find(n => n.value === "request:block");
    mutate(request.children[0].children);
    assert.notEqual(verify(a, v2).verdict, 1);
  }
  const c = await compile(source(["id: protected String"]));
  const node = structuredClone(flowNode(c));
  const contract = node.children.find(n => n.kind === "contractDecl");
  const param = contract.children.find(n => n.value === "request:block").children[0].children[0];
  param.restriction = 0;
  assert.throws(() => deriveGirContractMetadata(node), /restriction mismatch/);
  param.restriction = 2;
  param.securityLabel = "safe";
  assert.throws(() => createRequestParameterRestrictionReader()(contract), /restriction mismatch/);
});

test("unrecognized and malformed request parameters withhold GIR and WASM", async () => {
  const malformed = [
    ["mystery id"],
    ["id"],
    ["id:"],
    [": String"],
    ["id: unknown String"],
    ["id: unsafe"],
    ["id: unsafe protected String"],
    ["id: String extra"],
    ["id: String,"],
    [", id: String"],
    ["id: String,, count: Int"],
    ["id: List<>"],
    ["id: List<String"],
    ["id: String>"],
    ["id: List<String,>"],
    ["id: Model."],
    ["id: .Model"],
    ["id: Model..Type"],
    ["id: 123"],
    ['id: "String"'],
    ["id = String"],
    ["id: String", "id: Int"],
    ["id: String, id: Int"],
    ["id: String", "}", "params {", "id: Int"],
    ["id: { String }", "other: Int"],
    ["id: String require trace"],
    ["id: String", "require"],
  ];
  const variants = malformed.map(entries => source(entries));
  variants.push(source(["params id: String"], { raw: true }));
  variants.push(source(["id: String"], { section: "response" }));
  for (const text of variants) {
    const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
    assert.ok(parsed.diagnostics.some(d => (d.code === "FUNGI-CONTRACT-023" || d.code === "FUNGI-CONTRACT-022") && d.severity === "error"), text + "\n" + JSON.stringify(parsed.diagnostics));
    withheld(await compileSource(text, options), text);
  }
  const truncated = source(["params {", "id: String"], { raw: true }).replace("}\n}\n{\nreturn left\n}\n", "");
  const truncatedParse = parseProgram(truncated, "kernel.fungi", { requireVersionHeader: true });
  assert.ok(truncatedParse.diagnostics.some(d => d.code === "FUNGI-PARSE-001" && d.severity === "error"));
  const truncatedCompile = await compileSource(truncated, options);
  assert.equal(truncatedCompile.ok, false);
  assert.equal(truncatedCompile.wasm, null);

  const bad = source(["mystery id"]);
  const checked = await checkSource(bad, options);
  assert.equal(checked.ok, false);
  assert.equal(checked.gir, null);
  const wasm = await compileSource(bad, { ...options, target: "wasm-standalone", watSource: "(module)" });
  assert.equal(wasm.ok, false);
  assert.equal(wasm.wasm, null);
});

test("inherited contract sets cannot introduce request parameters or hide direct ones", async () => {
  const c = await compile(source(["id: redacted String"], { inherited: true }));
  const v2 = upgradeGirV1ToV2(c.gir);
  assert.equal(paramsOf(v2.flows[0])[0].securityLabel, "redacted");
  assert.equal(v2.flows[0].contractContent.inherited.length, 1);
  assert.equal(v2.flows[0].contract.hasPrivacy, true);
  assert.equal(v2.flows[0].contract.hasAuditRequirements, true);
  assert.equal(verify(c, v2).verdict, 1);

  withheld(await compileSource(source(["mystery id"], { inherited: true }), options), "inherited malformed");
  for (const entry of ["id: unsafe String", "mystery id"]) {
    const text = [
      "@version 1",
      "contract set Shared {",
      "request {",
      "params {",
      entry,
      "}",
      "}",
      "}",
      "pure flow kernel(left: Int) -> Int",
      "contract {",
      'intent { "Compute a value." }',
      "effects {}",
      "use Shared",
      "}",
      "{",
      "return left",
      "}",
      "",
    ].join("\n");
    withheld(await compileSource(text, options), entry);
  }
});

test("kernel extraction refuses flows with request parameters", async () => {
  const authorize = () => 1;
  const problem = text => ({
    source: text, flow: "kernel", length: 3, storage: "transient", publicData: 1,
    generation: 7, currentGeneration: 7, byteBudget: 81920,
  });
  const baseline = [
    "@version 1", "", "pure flow kernel(left: Int) -> Int", "contract {",
    'intent { "Compute a value." }', "effects {}", "}", "{", "return left", "}", "",
  ].join("\n");
  const good = await checkGirKernelExtract({ problem: problem(baseline), authorize });
  assert.equal(good.verdict, 1, JSON.stringify(good));
  const { advisory, ...certificate } = structuredClone(good.report);
  assert.equal(advisory, 1);
  for (const entries of [[], ["id: String"], ["id: unsafe String"], ["id: protected String"], ["mystery id"]]) {
    const p = problem(source(entries));
    const r = await checkGirKernelExtract({ problem: p, authorize });
    assert.notEqual(r.verdict, 1, JSON.stringify(entries));
    assert.equal(r.exit, -1);
    assert.equal(Object.hasOwn(r, "report"), false);
    const v = await verifyGirKernelExtractCertificate({ problem: p, certificate, authorize });
    assert.notEqual(v.verdict, 1);
    assert.equal(v.exit, -1);
  }
});

test("documented request parameter examples retain every declaration", async () => {
  const examples = [
    ["Level-5-Governance/218-errors-contract", ["require:patientId"]],
    ["Level-5-Governance/224-contract-best-practices", ["require:patientId"]],
    ["Level-5-Governance/226-full-16-section-minimal", ["id: unsafe String"]],
    ["Level-7-AI/369-ai-classification-flow", ["text: unsafe String"]],
    ["Level-9-Enterprise/468-full-contract-model", ["patientId: unsafe String"]],
    ["Level-9-Enterprise/469-contract-financial-payment", ["amount: unsafe String", "currency: unsafe String", "recipientId: unsafe String", "reference: unsafe String"]],
    ["Level-9-Enterprise/470-contract-healthcare-search", ["query: unsafe String", "limit: unsafe String"]],
    ["Level-9-Enterprise/471-medical-medication-check", ["requestPatientId: unsafe String", "requestMedA: unsafe String", "requestMedB: unsafe String"]],
  ];
  for (const [name, expected] of examples) {
    const file = path.resolve(root, "../../../../docs/examples", name, "example.fungi");
    let text = fs.readFileSync(file, "utf8");
    if (name === "Level-9-Enterprise/470-contract-healthcare-search") {
      // The original returns an opaque search result, which response denial enforcement refuses.
      const rejected = await compileSource(text, options);
      assert.equal(rejected.ok, false, name);
      assert.equal(rejected.gir, null, name);
      assert.equal(rejected.wasm, null, name);
      assert.ok(rejected.diagnostics.some(d => d.code === "FUNGI-GOV-003"), name);
      const original = "return Ok(Response.okJson(results))";
      assert.ok(text.includes(original), name);
      text = text.replace(original, "return Ok(Response.okJson({ matchScore: 0 }))");
    }
    const replacements = [
      ["Level-7-AI/369-ai-classification-flow", "label: label.toString()", "label: label.text"],
      ["Level-7-AI/369-ai-classification-flow", "confidence: confidence.toString()", "confidence: confidence.text"],
      ["Level-9-Enterprise/469-contract-financial-payment", "transactionId: payment.id", "transactionId: \"redacted\""],
      ["Level-9-Enterprise/469-contract-financial-payment", "timestamp: payment.timestamp", "timestamp: \"redacted\""],
    ].filter(r => r[0] === name);
    if (replacements.length > 0) {
      // The original converts an opaque result or projects a result derived from denied data.
      const rejected = await compileSource(text, options);
      assert.equal(rejected.ok, false, name);
      assert.equal(rejected.gir, null, name);
      assert.equal(rejected.wasm, null, name);
      assert.ok(rejected.diagnostics.some(d => d.code === "FUNGI-GOV-003"), name);
      for (const [, original, replacement] of replacements) {
        assert.ok(text.includes(original), name);
        text = text.split(original).join(replacement);
      }
    }
    const c = await compile(text);
    const flow = c.gir.flows.find(f => f.contractContent?.direct?.[0]?.children.some(n => n.value === "request:block"));
    assert.ok(flow, name);
    assert.deepEqual(paramsOf(flow).map(n => n.value), expected, name);
    assert.deepEqual(paramsOf(upgradeGirV1ToV2(c.gir).flows.find(f => f.name === flow.name)).map(n => n.value), expected, name);
  }
});

test("request parameter limits and hostile token inputs fail closed", () => {
  const read = createRequestParameterReader();
  const empty = read([]);
  assert.equal(empty.verdict, 0);
  assert.equal(empty.exit, -1);
  assert.equal(Object.hasOwn(empty, "parameter"), false);
  const word = value => ({ kind: "identifier", value });
  const symbol = value => ({ kind: "symbol", value });
  const nested = depth => tokens("id: " + "List<".repeat(depth) + "String" + ">".repeat(depth));
  assert.equal(read(nested(8)).verdict, 1);
  assert.equal(read(nested(9)).verdict, -1);
  assert.equal(read(tokens("id: " + "a".repeat(1021))).verdict, 1);
  assert.equal(read(tokens("id: " + "a".repeat(1022))).verdict, -1);
  const dotted = count => [word("id"), symbol(":"), ...Array.from({ length: count }, (_, i) => i % 2 === 0 ? word("A") : symbol("."))];
  assert.equal(read(dotted(125)).verdict, 1);
  assert.equal(read(dotted(127)).verdict, -1);

  let reads = 0;
  const accessor = { kind: "identifier" };
  Object.defineProperty(accessor, "value", { enumerable: true, get() { reads++; return "id"; } });
  for (const input of [
    undefined, null, {}, new Array(1), [accessor, symbol(":"), word("String")],
    new Proxy(tokens("id: String"), {}), [new Proxy(word("id"), {})],
    [word("é"), symbol(":"), word("String")],
    [word("id"), symbol(":"), word("String.Other")],
    [word(""), symbol(":"), word("String")],
    [{ kind: "string", value: "id" }, symbol(":"), word("String")],
    [word("id"), symbol(":"), { kind: "identifier", value: 1 }],
  ]) {
    const r = read(input);
    assert.equal(r.verdict, -1);
    assert.equal(r.exit, -1);
    assert.equal(Object.hasOwn(r, "parameter"), false);
  }
  assert.equal(read(tokens("id: String"), null).verdict, -1);
  assert.equal(reads, 0);
});

test("tampered policy artifacts are refused by a new reader", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-request-parameters-"));
  try {
    const copy = path.join(dir, "request-parameters");
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(copy, sub), { recursive: true });
    const files = ["host/index.mjs", "src/request_parameters.fungi", "wasm/request_parameters.wat", "wasm/request_parameters.wasm"];
    for (const f of files) fs.copyFileSync(path.join(root, f), path.join(copy, f));
    const isolated = await import(pathToFileURL(path.join(copy, "host", "index.mjs")).href);
    assert.equal(isolated.createRequestParameterReader()(tokens("id: String")).verdict, 1);
    for (const name of files.slice(1)) {
      const original = fs.readFileSync(path.join(copy, name));
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(path.join(copy, name), changed);
      assert.throws(() => isolated.createRequestParameterReader()(tokens("id: String")), /artifact pin mismatch/);
      fs.writeFileSync(path.join(copy, name), original);
    }
    assert.equal(isolated.createRequestParameterReader()(tokens("id: String")).verdict, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "request_parameters.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 108);
  assert.equal(r.behavioral.killed, 108);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
