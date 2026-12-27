import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CONTRACT_SUBBLOCK_INTEGRITY_WASM_PIN, loadContractSubblockIntegrityPolicy, createContractSubblockIntegrityReader } from "../host/index.mjs";
import { buildContractSubblockIntegrity } from "../wasm/build-wasm.mjs";
import { compileSource, checkSource } from "../../core-compiler/host/pipeline.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { emitGIR } from "../../core-compiler/host/gir.mjs";
import { upgradeGirV1ToV2 } from "../../core-compiler/host/gir-v2.mjs";
import { verifyGirV2ContractContent } from "../../gir-contract-content/host/index.mjs";
import { checkGirKernelExtract, verifyGirKernelExtractCertificate } from "../../gir-kernel-extract/host/index.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "contract_subblock_integrity.fungi.mutations.json"), "utf8"));
const options = { file: "kernel.fungi", requireVersionHeader: true, governanceMode: "production", target: "gir" };
const show = value => JSON.stringify(value, (_, v) => typeof v === "bigint" ? String(v) : v);
const marker = () => ({ kind: "identifier", value: "unsupported:contract-subblock-integrity" });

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
  assert.ok(parsed.diagnostics.some(d => d.code === "FUNGI-CONTRACT-030" && d.severity === "error"), text + "\n" + show(parsed.diagnostics));
  withheld(await compileSource(text, options), text);
  assert.throws(() => emitGIR(parsed.ast, parsed.flows ?? [], []), error => error.code === "FUNGI-CONTRACT-030" || error.code === "FUNGI-CONTRACT-029", text);
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildContractSubblockIntegrity();
  const b = await buildContractSubblockIntegrity();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "contract_subblock_integrity.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, CONTRACT_SUBBLOCK_INTEGRITY_WASM_PIN.bytes);
  assert.equal(sha256(bytes), CONTRACT_SUBBLOCK_INTEGRITY_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const ex = loadContractSubblockIntegrityPolicy();
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

const sections = gir => gir.flows[0].contractContent.direct[0].children
  .filter(n => n.kind === "identifier" && n.value !== "effects:block" || n.kind === "identifier" && n.value === "effects:block" && n.children?.length > 0)
  .map(n => [n.value, (n.children ?? []).map(c => c.value)]);

test("documented section content is preserved in GIR v1 and v2", async () => {
  const cases = [
    ["request { accepts PatientLookupRequest }", [["request:block", ["accepts:PatientLookupRequest"]]]],
    ["request { accepts json  requires body }", [["request:block", ["accepts:json", "decl:requires body"]]]],
    ["request { accepts String accepts Int }", [["request:block", ["accepts:String", "accepts:Int"]]]],
    ["model { uses ClassifierModel\nreads RecordStore }", [["model:block", ["uses:ClassifierModel", "reads:RecordStore"]]]],
    ['model { reads ["customers"]\nwrites [] }', null],
    ["events { emits Created ;; comment\nemits: [Updated, Deleted] }", [["events:block", ["emits:Created", "emits:Updated", "emits:Deleted"]]]],
    ["effects { database.write, audit.write // comment\n}", [["effects:block", ["effect:database.write", "effect:audit.write"]]]],
    ["retries { retry network { attempts 3 } // comment\n}", [["retries:block", ["decl:retry network { attempts 3 }"]]]],
    ["limits { max 3 { a }\n}", [["limits:block", ["decl:max 3 { a }"]]]],
    ["privacy {}", [["privacy:block", []]]],
  ];
  for (const [extra, expected] of cases) {
    const secure = extra.startsWith("effects ");
    const text = secure ? source(extra).replace("pure flow kernel", "secure flow kernel") : source(extra);
    const c = await compile(text);
    const v2 = upgradeGirV1ToV2(c.gir);
    assert.deepEqual(v2.flows[0].contractContent, c.gir.flows[0].contractContent, extra);
    if (expected !== null) assert.deepEqual(sections(c.gir), expected, extra);
    const flowNode = c.ast.children.find(n => n.kind === (secure ? "secureFlowDecl" : "pureFlowDecl"));
    assert.equal(verifyGirV2ContractContent({ program: c.ast, flowNode, gir: v2 }).verdict, 1, extra);
  }
  for (const effect of ["network.*", "*"]) {
    const text = source("effects { " + effect + " }");
    const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
    assert.equal(parsed.diagnostics.some(d => d.code === "FUNGI-CONTRACT-030"), false, show(parsed.diagnostics));
    const contract = parsed.ast.children[0].children.find(n => n.kind === "contractDecl");
    assert.equal(contract.children.find(n => n.value === "effects:block").children[0].value, "effect:" + effect);
  }
});

test("recognized sections without braces or without a closing brace are refused", async () => {
  for (const section of ["privacy", "effects", "events", "model", "request", "audit", "rules", "types", "retries", "limits"]) {
    await refuses(source(section));
  }
  await refuses(source("privacy: secret"));
  await refuses('@version 1\npure flow kernel(left: Int) -> Int\ncontract {\nintent { "Compute a value." }\nprivacy {\nphi name\n');
  await refuses(source("use Shared", undefined, "", "contract set Shared {\nrules\n}"));
});

test("named directives require exactly one name", async () => {
  for (const extra of [
    "request { accepts }",
    'request { accepts "String" }',
    "request { accepts String extra }",
    "request { accepts String, Int }",
    "request { accepts List<String> }",
    "model { uses }",
    "model { uses Patient extra }",
    "model { reads }",
    "model { reads Patient.extra }",
    "events { emits }",
    "events { emits Created extra }",
    "events { emits Created, Deleted }",
    "events { emits 42 }",
    "request { accepts String { extra } }",
  ]) await refuses(source(extra));
});

test("malformed effect paths are refused", async () => {
  for (const effect of [
    "database.", "database..write", "database.*.write", "database.*.*",
    "database.42", 'database."write"', "database.write:secret", "database.write/other",
  ]) await refuses(source("effects { " + effect + " }"));
});

test("content after a nested block on the same line is refused", async () => {
  for (const extra of [
    "limits { max 3 { a } extra }",
    "limits { max 3 { a } { b } }",
    "retries { retry network { attempts 3 } extra }",
    "retries { retry network { attempts 3 }, extra }",
    "retries { retry network { attempts 3 }",
  ]) {
    const text = extra === "retries { retry network { attempts 3 }" ?
      '@version 1\npure flow kernel(left: Int) -> Int\ncontract {\nintent { "Compute a value." }\nretries { retry network { attempts 3 }\n' :
      source(extra);
    await refuses(text);
  }
  const bad = source("request { accepts }");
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
    source("privacy"),
    source("events { emits }"),
    source("limits { max 3 { a } extra }"),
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
  const r = createContractSubblockIntegrityReader();
  assert.equal(r.section(false, true), -1);
  assert.equal(r.section(true, false), -1);
  assert.equal(r.directive("request", "accepts", null, null), -1);
  assert.equal(r.effectStep(false, null), -1);
  assert.equal(r.nested(false, null), -1);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-contract-subblock-integrity-"));
  try {
    const copy = path.join(dir, "contract-subblock-integrity");
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(copy, sub), { recursive: true });
    const files = ["host/index.mjs", "src/contract_subblock_integrity.fungi", "wasm/contract_subblock_integrity.wat", "wasm/contract_subblock_integrity.wasm"];
    for (const f of files) fs.copyFileSync(path.join(root, f), path.join(copy, f));
    const isolated = await import(pathToFileURL(path.join(copy, "host", "index.mjs")).href);
    for (const name of files.slice(1)) {
      const original = fs.readFileSync(path.join(copy, name));
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(path.join(copy, name), changed);
      assert.throws(() => isolated.loadContractSubblockIntegrityPolicy(), /artifact pin mismatch/);
      fs.writeFileSync(path.join(copy, name), original);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "contract_subblock_integrity.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 13);
  assert.equal(r.behavioral.killed, 13);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
