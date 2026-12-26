import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { NESTED_CONTRACT_WASM_PIN, createNestedContractReader } from "../host/index.mjs";
import { buildNestedContract } from "../wasm/build-wasm.mjs";
import { compileSource, checkSource } from "../../core-compiler/host/pipeline.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { emitGIR } from "../../core-compiler/host/gir.mjs";
import { upgradeGirV1ToV2 } from "../../core-compiler/host/gir-v2.mjs";
import { verifyGirV2ContractContent } from "../../gir-contract-content/host/index.mjs";
import { checkGirKernelExtract, verifyGirKernelExtractCertificate } from "../../gir-kernel-extract/host/index.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "nested_contract.fungi.mutations.json"), "utf8"));
const options = { file: "kernel.fungi", requireVersionHeader: true, governanceMode: "production", target: "gir" };

function source(contract, prefix = "") {
  return [
    "@version 1",
    prefix,
    "pure flow kernel(left: Int) -> Int",
    "contract {",
    'intent { "Compute a value." }',
    "effects {}",
    contract,
    "}",
    "{",
    "return left",
    "}",
    "",
  ].join("\n");
}
const show = value => JSON.stringify(value, (_, v) => typeof v === "bigint" ? String(v) : v);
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
function tree(n) {
  return n.children === undefined ? n.value : [n.value, n.children.map(tree)];
}
function content(gir) {
  return gir.flows[0].contractContent.direct[0].children
    .filter(n => typeof n.value === "string" && n.value.endsWith(":block") && n.value !== "effects:block")
    .map(tree);
}
function flowNode(ast) {
  return ast.children.find(n => n.kind === "pureFlowDecl");
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildNestedContract();
  const b = await buildNestedContract();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "nested_contract.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, NESTED_CONTRACT_WASM_PIN.bytes);
  assert.equal(sha256(bytes), NESTED_CONTRACT_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "nested_contract.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("model constraints and nested declarations are preserved in GIR v1 and v2", async () => {
  const c = await compile(source([
    "model {",
    "uses ClassifierModel",
    "constraints {",
    "maxTokens",
    "temperature, active_only",
    "}",
    "}",
    "errors {",
    "expose {",
    "ApiError.NotFound",
    "ApiError.Internal",
    "}",
    "}",
    "timeouts {",
    "network {",
    "timeout 3 seconds // network deadline",
    "label \"external network\"",
    "}",
    "}",
    "request {",
    "body {",
    "email: unsafe String",
    "tags: List<String>",
    "}",
    "}",
    "retries {",
    "database {",
    "backoff {",
    "attempts 2",
    "}",
    "}",
    "}",
  ].join("\n")));
  const expected = [
    ["model:block", ["uses:ClassifierModel", ["constraints:block", ["maxTokens", "temperature", "active_only"]]]],
    ["errors:block", [["expose:block", ["decl:ApiError . NotFound", "decl:ApiError . Internal"]]]],
    ["timeouts:block", [["network:block", ["decl:timeout 3 seconds", 'decl:label "external network"']]]],
    ["request:block", [["body:block", ["decl:email : unsafe String", "decl:tags : List < String >"]]]],
    ["retries:block", [["database:block", ["decl:backoff { attempts 2 }"]]]],
  ];
  const v2 = upgradeGirV1ToV2(c.gir);
  assert.deepEqual(content(c.gir), expected);
  assert.deepEqual(content(v2), expected);
  assert.equal(verifyGirV2ContractContent({ program: c.ast, flowNode: flowNode(c.ast), gir: v2 }).verdict, 1);
  assert.deepEqual(c.gir.flows[0].effects.declared, []);

  const changed = JSON.parse(JSON.stringify(v2));
  const model = changed.flows[0].contractContent.direct[0].children.find(n => n.value === "model:block");
  model.children.find(n => n.value === "constraints:block").children.pop();
  assert.notEqual(verifyGirV2ContractContent({ program: c.ast, flowNode: flowNode(c.ast), gir: changed }).verdict, 1);

  const empty = await compile(source("model {\nconstraints {}\n}\nerrors {\nexpose {}\n}"));
  assert.deepEqual(content(empty.gir), [["model:block", [["constraints:block", []]]], ["errors:block", [["expose:block", []]]]]);
});

test("unrecognized and malformed nested content withholds GIR and WASM", async () => {
  const variants = [
    "model {\nconstraints {\nmaxTokens 100\n}\n}",
    "model {\nconstraints {\n100\n}\n}",
    'model {\nconstraints {\n"active_only"\n}\n}',
    "model {\nconstraints {\nactive.only\n}\n}",
    "model {\nconstraints {\n, active_only\n}\n}",
    "model {\nconstraints {\nactive_only,, read_only\n}\n}",
    "model {\nconstraints {\ninner { active_only }\n}\n}",
    "model {\nconstraints active_only\n}",
    "privacy {\nconstraints { active_only }\n}",
    'errors {\nexpose {\n"message"\n}\n}',
    "errors {\nexpose {\n404\n}\n}",
    "errors {\nexpose {\n,\nmessage\n}\n}",
    "errors {\nexpose {\nApiError.\n}\n}",
    "errors {\nexpose {\nApiError..NotFound\n}\n}",
    "errors {\nexpose {\nmessage,, code\n}\n}",
    "request {\nbody {\nemail:\n}\n}",
    "timeouts {\nnetwork {\ntimeout [ 3 seconds\n}\n}",
    "timeouts {\nnetwork {\ntimeout (3 seconds]\n}\n}",
    "request {\nbody {\ntags: List<String\n}\n}",
    "request {\nbody {\ntags: List<>\n}\n}",
    "request {\nbody {\ntags: String>\n}\n}",
    "timeouts {\nnetwork {\ntimeout 3 +\n}\n}",
    "timeouts {\nnetwork {\ntimeout 3 @\n}\n}",
    "retries {\ndatabase {\nbackoff { attempts 2 } extra\n}\n}",
    "retries {\ndatabase {\n{ attempts 2 }\n}\n}",
  ];
  for (const variant of variants) {
    const text = source(variant);
    const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
    assert.ok(parsed.diagnostics.some(d => d.code === "FUNGI-CONTRACT-025" && d.severity === "error"), text + "\n" + show(parsed.diagnostics));
    const c = await compileSource(text, options);
    withheld(c, text);
    assert.throws(() => emitGIR(parsed.ast, parsed.flows ?? [], []), text);
  }
  for (const ending of ["model {\nconstraints {\nactive_only", "errors {\nexpose {\nmessage"]) {
    const text = "@version 1\npure flow kernel(left: Int) -> Int\ncontract {\n" + ending;
    const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
    assert.ok(parsed.diagnostics.some(d => d.code === "FUNGI-CONTRACT-025"), text + "\n" + show(parsed.diagnostics));
    withheld(await compileSource(text, options), text);
  }
  const text = source("model {\nconstraints { maxTokens 100 }\n}");
  withheld(await checkSource(text, options), text);
  withheld(await compileSource(text, { ...options, target: "wasm-standalone", watSource: "(module)" }), text);
});

test("inherited contract sets preserve valid nested content and refuse invalid content", async () => {
  const goodSet = "contract set Shared {\nrules {\nretention {\ndays 30\n}\n}\n}";
  const c = await compile(source("use Shared", goodSet));
  for (const gir of [c.gir, upgradeGirV1ToV2(c.gir)]) {
    assert.ok(show(gir.flows[0].contractContent.inherited).includes("decl:days 30"));
  }
  assert.equal(verifyGirV2ContractContent({ program: c.ast, flowNode: flowNode(c.ast), gir: upgradeGirV1ToV2(c.gir) }).verdict, 1);

  for (const set of [
    "contract set Shared {\nrules {\nretention {\n30\n}\n}\n}",
    "contract set Shared {\nrules {\nconstraints { active_only }\n}\n}",
    "contract set Shared {\nmodel {\nconstraints { active_only }\n}\n}",
  ]) {
    const text = source("use Shared", set);
    withheld(await compileSource(text, options), text);
    const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
    assert.ok(parsed.diagnostics.some(d => d.severity === "error"), text);
    assert.throws(() => emitGIR(parsed.ast, parsed.flows ?? [], []), text);
  }

  const bad = parseProgram(source("use Shared", "contract set Shared {\nrules {\nretention {\n30\n}\n}\n}"), "kernel.fungi", { requireVersionHeader: true });
  assert.ok(show(bad.ast).includes("unsupported:nested-contract"));
  const changed = JSON.parse(JSON.stringify(upgradeGirV1ToV2(c.gir)));
  changed.flows[0].contractContent.inherited[0].contractSet.children[0].children[0].children.push({ kind: "identifier", value: "unsupported:nested-contract" });
  assert.notEqual(verifyGirV2ContractContent({ program: c.ast, flowNode: flowNode(c.ast), gir: changed }).verdict, 1);
});

test("kernel extraction refuses contracts containing model constraints or nested blocks", async () => {
  const authorize = () => 1;
  const problem = text => ({
    source: text, flow: "kernel", length: 3, storage: "transient", publicData: 1,
    generation: 7, currentGeneration: 7, byteBudget: 81920,
  });
  const good = await checkGirKernelExtract({ problem: problem(source("")), authorize });
  assert.equal(good.verdict, 1, show(good));
  const { advisory, ...certificate } = structuredClone(good.report);
  assert.equal(advisory, 1);
  for (const text of [
    source("model {\nconstraints { active_only }\n}"),
    source("model {\nconstraints { active_only 1 }\n}"),
    source("errors {\nexpose { message }\n}"),
    source("errors {\nexpose { 1 }\n}"),
    source("use Shared", "contract set Shared {\nrules {\nretention {\n30\n}\n}\n}"),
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

test("reader refuses hostile input and tampered policy artifacts", async () => {
  const read = createNestedContractReader();
  assert.equal(read(2, "errors", [null]).verdict, -1);
  assert.equal(read(2, "errors", new Proxy([], {})).verdict, -1);
  assert.equal(read(3, "errors", []).verdict, -1);
  assert.equal(read(1, "model", Array.from({ length: 2049 }, () => ({ kind: "identifier", value: "a" }))).verdict, -1);
  assert.equal(read(1, "model", [{ kind: "identifier", value: "a" }], true, false).verdict, -1);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-nested-contract-"));
  try {
    const copy = path.join(dir, "nested-contract");
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(copy, sub), { recursive: true });
    const files = ["host/index.mjs", "src/nested_contract.fungi", "wasm/nested_contract.wat", "wasm/nested_contract.wasm"];
    for (const f of files) fs.copyFileSync(path.join(root, f), path.join(copy, f));
    const isolated = await import(pathToFileURL(path.join(copy, "host", "index.mjs")).href);
    for (const name of files.slice(1)) {
      const original = fs.readFileSync(path.join(copy, name));
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(path.join(copy, name), changed);
      assert.throws(() => isolated.loadNestedContractPolicy(), /artifact pin mismatch/);
      fs.writeFileSync(path.join(copy, name), original);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "nested_contract.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 31);
  assert.equal(r.behavioral.killed, 31);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
