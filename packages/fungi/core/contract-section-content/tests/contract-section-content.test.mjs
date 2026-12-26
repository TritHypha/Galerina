import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CONTRACT_SECTION_CONTENT_WASM_PIN, createContractSectionContentReader } from "../host/index.mjs";
import { buildContractSectionContent } from "../wasm/build-wasm.mjs";
import { compileSource, checkSource } from "../../core-compiler/host/pipeline.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { emitGIR } from "../../core-compiler/host/gir.mjs";
import { upgradeGirV1ToV2 } from "../../core-compiler/host/gir-v2.mjs";
import { verifyGirV2ContractContent } from "../../gir-contract-content/host/index.mjs";
import { checkGirKernelExtract, verifyGirKernelExtractCertificate } from "../../gir-kernel-extract/host/index.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "contract_section_content.fungi.mutations.json"), "utf8"));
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
    .filter(n => typeof n.value === "string" && n.value.endsWith(":block") )
    .map(tree);
}
function flowNode(ast) {
  return ast.children.find(n => n.kind === "pureFlowDecl");
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildContractSectionContent();
  const b = await buildContractSectionContent();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "contract_section_content.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, CONTRACT_SECTION_CONTENT_WASM_PIN.bytes);
  assert.equal(sha256(bytes), CONTRACT_SECTION_CONTENT_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "contract_section_content.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("documented section content is preserved in GIR v1 and v2", async () => {
  const c = await compile(source([
    "model {",
    "uses ClassifierModel",
    'reads ["customers", "inventory"] // model inputs',
    "writes []",
    "}",
    "events {",
    "emits: [OrderPlaced, OrderRejected]",
    "emits OtherEvent",
    "}",
    "effects {",
    "database.read",
    "audit {",
    "on: always",
    "level: partial",
    'includes: [request.method, request.headers["Authorization"]]',
    "excludes: [",
    "result.email,",
    "result.dateOfBirth",
    "]",
    "}",
    "reports {",
    "runtime: true",
    'name: "patient-report"',
    "fields: [context.actor.id]",
    "on: write_success",
    'compliance: ["uk_gdpr"]',
    "}",
    "}",
    "privacy {",
    "fields: [",
    'request.body["demographics"]["firstName"],',
    "email",
    "]",
    "}",
  ].join("\n")));
  const expected = [
    ["effects:block", []],
    ["model:block", ["uses:ClassifierModel", ["reads:list", ['"customers"', '"inventory"']], ["writes:list", []]]],
    ["events:block", ["emits:OrderPlaced", "emits:OrderRejected", "emits:OtherEvent"]],
    ["effects:block", [
      "effect:database.read",
      ["audit:block", [
        "decl:on : always",
        "decl:level : partial",
        'decl:includes : [ request . method , request . headers [ "Authorization" ] ]',
        "decl:excludes : [ result . email , result . dateOfBirth ]",
      ]],
      ["reports:block", [
        "decl:runtime : true",
        'decl:name : "patient-report"',
        "decl:fields : [ context . actor . id ]",
        "decl:on : write_success",
        'decl:compliance : [ "uk_gdpr" ]',
      ]],
    ]],
    ["privacy:block", ['decl:fields : [ request . body [ "demographics" ] [ "firstName" ] , email ]']],
  ];
  const v2 = upgradeGirV1ToV2(c.gir);
  assert.deepEqual(content(c.gir), expected);
  assert.deepEqual(content(v2), expected);
  assert.equal(verifyGirV2ContractContent({ program: c.ast, flowNode: flowNode(c.ast), gir: v2 }).verdict, 1);

  const changed = JSON.parse(JSON.stringify(v2));
  const model = changed.flows[0].contractContent.direct[0].children.find(n => n.value === "model:block");
  model.children.find(n => n.value === "reads:list").children.pop();
  assert.notEqual(verifyGirV2ContractContent({ program: c.ast, flowNode: flowNode(c.ast), gir: changed }).verdict, 1);

  const metadata = await compile(source("effects {\naudit {\non: always\n}\n}"));
  assert.deepEqual(metadata.gir.flows[0].effects.declared, []);
  const empty = await compile(source("events { emits: [] }"));
  assert.deepEqual(content(empty.gir), [["effects:block", []], ["events:block", [["emits:list", []]]]]);
});

test("contract pattern documentation retains its model, event, effect and privacy content", async () => {
  const dir = path.resolve(root, "../../../../docs/patterns/contracts");
  const files = fs.readdirSync(dir).filter(f => f.startsWith("0") && f.endsWith(".md"));
  assert.equal(files.length, 8);
  for (const file of files) {
    const lines = fs.readFileSync(path.join(dir, file), "utf8").split(/\r?\n/);
    const sections = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (["    model {", "    effects {", "    events {", "    privacy {"].includes(line)) {
        const block = [line];
        while (++i < lines.length) {
          block.push(lines[i]);
          if (lines[i] === "    }") break;
        }
        sections.push(block.join("\n"));
      }
    }
    assert.ok(sections.length >= 2, file);
    const text = ["@version 1", "pure flow kernel(left: Int) -> Int", "contract {", 'intent { "Compute a value." }', ...sections, "}", "{", "return left", "}", ""].join("\n");
    const c = await compile(text);
    const stored = show(c.gir.flows[0].contractContent.direct);
    assert.ok(stored.includes("reads:list"), file);
    assert.ok(stored.includes("audit:block"), file);
    assert.deepEqual(c.gir.flows[0].effects.declared, [], file);
    assert.deepEqual(content(upgradeGirV1ToV2(c.gir)), content(c.gir), file);
  }
});

test("unrecognized and malformed section content withholds GIR and WASM", async () => {
  const variants = [
    'privacy {\n"secret"\n}',
    "privacy {\n404\n}",
    "privacy {\n,\n}",
    "privacy { { hidden } }",
    "privacy {\n@\n}",
    "effects {\n42\n}",
    "effects {\naudit {\nunknown: always\n}\n}",
    "effects {\naudit {\nlevel: unknown\n}\n}",
    "effects {\naudit {\non: always\non: always\n}\n}",
    "effects {\naudit {\non: always level: full\n}\n}",
    "effects {\naudit {\non: always\n} extra\n}",
    "effects {\naudit {\nincludes: [request..method]\n}\n}",
    "effects {\nreports {\nruntime: yes\n}\n}",
    "model {\nreads [users]\n}",
    'model {\nreads ["users" "orders"]\n}',
    'model {\nreads ["users",]\n}',
    'model {\nreads ["users", "users"]\n}',
    'model {\nreads [""]\n}',
    'model {\nreads ["users"] extra\n}',
    'model {\nreads ["users"\n}',
    'model {\nwrites [3]\n}',
    'privacy {\nreads ["users"]\n}',
    "events {\nemits: [OrderPlaced,, OrderRejected]\n}",
    'events {\nemits: ["OrderPlaced"]\n}',
    "events {\nemits: OrderPlaced\n}",
    "audit {\nemits: [OrderPlaced]\n}",
    "privacy {\nfields: [\nemail,\n]\n}",
    "privacy {\nfields: [\nemail\n}",
  ];
  for (const variant of variants) {
    const text = source(variant);
    const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
    const movedToSubblockCheck = ['privacy {\nreads ["users"]\n}', "events {\nemits: OrderPlaced\n}", "audit {\nemits: [OrderPlaced]\n}"].includes(variant);
    assert.ok(parsed.diagnostics.some(d => (d.code === "FUNGI-CONTRACT-026" || (movedToSubblockCheck && d.code === "FUNGI-CONTRACT-030")) && d.severity === "error"), text + "\n" + show(parsed.diagnostics));
    withheld(await compileSource(text, options), text);
    assert.throws(() => emitGIR(parsed.ast, parsed.flows ?? [], []), text);
  }
  for (const ending of ['model {\nreads ["users"', "effects {\naudit {\non: always"]) {
    const text = "@version 1\npure flow kernel(left: Int) -> Int\ncontract {\n" + ending;
    const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
    assert.ok(parsed.diagnostics.some(d => d.code === "FUNGI-CONTRACT-026"), text + "\n" + show(parsed.diagnostics));
    withheld(await compileSource(text, options), text);
  }
  const text = source('privacy {\n"secret"\n}');
  withheld(await checkSource(text, options), text);
  withheld(await compileSource(text, { ...options, target: "wasm-standalone", watSource: "(module)" }), text);
});

test("inherited contract sets preserve valid content and refuse invalid content", async () => {
  const goodSet = "contract set Shared {\nevents {\nemits: [OrderPlaced, OrderRejected]\n}\n}";
  const c = await compile(source("use Shared", goodSet));
  for (const gir of [c.gir, upgradeGirV1ToV2(c.gir)]) {
    const inherited = show(gir.flows[0].contractContent.inherited);
    assert.ok(inherited.includes("emits:OrderPlaced"));
    assert.ok(inherited.includes("emits:OrderRejected"));
  }
  assert.equal(verifyGirV2ContractContent({ program: c.ast, flowNode: flowNode(c.ast), gir: upgradeGirV1ToV2(c.gir) }).verdict, 1);

  for (const set of [
    "contract set Shared {\nrules {\n30\n}\n}",
    "contract set Shared {\nevents {\nemits: [OrderPlaced,]\n}\n}",
  ]) {
    const text = source("use Shared", set);
    withheld(await compileSource(text, options), text);
    const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
    assert.ok(parsed.diagnostics.some(d => d.code === "FUNGI-CONTRACT-026"), text);
    assert.throws(() => emitGIR(parsed.ast, parsed.flows ?? [], []), text);
  }
  const changed = JSON.parse(JSON.stringify(upgradeGirV1ToV2(c.gir)));
  changed.flows[0].contractContent.inherited[0].contractSet.children[0].children.push({ kind: "identifier", value: "unsupported:contract-section-content" });
  assert.notEqual(verifyGirV2ContractContent({ program: c.ast, flowNode: flowNode(c.ast), gir: changed }).verdict, 1);
});

test("kernel extraction refuses contracts containing additional section content", async () => {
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
    source('model {\nreads ["users"]\n}'),
    source('privacy {\n"secret"\n}'),
    source("use Shared", "contract set Shared {\nrules {\n30\n}\n}"),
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
  const read = createContractSectionContentReader();
  assert.equal(read(1, "model", [null]).verdict, -1);
  assert.equal(read(1, "model", new Proxy([], {})).verdict, -1);
  assert.equal(read(0, "model", []).verdict, -1);
  assert.equal(read(1, "model", Array.from({ length: 2049 }, () => ({ kind: "identifier", value: "a" }))).verdict, -1);
  assert.equal(read(1, "model", [{ kind: "identifier", value: "a" }], false).verdict, -1);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-contract-section-content-"));
  try {
    const copy = path.join(dir, "contract-section-content");
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(copy, sub), { recursive: true });
    const files = ["host/index.mjs", "src/contract_section_content.fungi", "wasm/contract_section_content.wat", "wasm/contract_section_content.wasm"];
    for (const f of files) fs.copyFileSync(path.join(root, f), path.join(copy, f));
    const isolated = await import(pathToFileURL(path.join(copy, "host", "index.mjs")).href);
    for (const name of files.slice(1)) {
      const original = fs.readFileSync(path.join(copy, name));
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(path.join(copy, name), changed);
      assert.throws(() => isolated.loadContractSectionContentPolicy(), /artifact pin mismatch/);
      fs.writeFileSync(path.join(copy, name), original);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "contract_section_content.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 17);
  assert.equal(r.behavioral.killed, 17);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
