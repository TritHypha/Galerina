import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ACCESS_SECRETS_CONTRACT_WASM_PIN, createAccessSecretsContractReader } from "../host/index.mjs";
import { buildAccessSecretsContract } from "../wasm/build-wasm.mjs";
import { compileSource, checkSource } from "../../core-compiler/host/pipeline.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { emitGIR } from "../../core-compiler/host/gir.mjs";
import { upgradeGirV1ToV2 } from "../../core-compiler/host/gir-v2.mjs";
import { verifyGirV2ContractContent } from "../../gir-contract-content/host/index.mjs";
import { checkGirKernelExtract, verifyGirKernelExtractCertificate } from "../../gir-kernel-extract/host/index.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "access_secrets_contract.fungi.mutations.json"), "utf8"));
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
  const a = await buildAccessSecretsContract();
  const b = await buildAccessSecretsContract();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "access_secrets_contract.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, ACCESS_SECRETS_CONTRACT_WASM_PIN.bytes);
  assert.equal(sha256(bytes), ACCESS_SECRETS_CONTRACT_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "access_secrets_contract.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

function sections(gir, kind) {
  return gir.flows[0].contractContent.direct[0].children.filter(n => n.kind === kind);
}
function strip(n) {
  const out = { kind: n.kind };
  if (n.value !== undefined) out.value = n.value;
  if (n.children !== undefined) out.children = n.children.map(strip);
  return out;
}
const id = value => ({ kind: "identifier", value });

test("documented access and secrets declarations are preserved in GIR v1 and v2", async () => {
  const c = await compile(source([
    "access {",
    'purpose "data-processing"',
    'allow String to "process"',
    "allow List<String, Int>",
    "deny RawInput",
    "require audit.write",
    "grant database.write",
    "}",
    "secrets {",
    'credential db_password { provider "hashicorp_vault" path "secret/data/db" }',
    'credential api_auth_key { provider "doppler" id "api_key_prod" }',
    'credential billing_crypto_key { provider "aws_kms" arn "key/production" region "us-east-1" }',
    "rotation {",
    "interval 1h",
    "strategy smooth_handshake",
    'trigger "aws_sns_rotation_topic"',
    "on_rotation_fault halt",
    "}",
    'bind "EMAIL_API_KEY"',
    "}",
  ].join("\n")));
  const v2 = upgradeGirV1ToV2(c.gir);
  for (const gir of [c.gir, v2]) {
    assert.deepEqual(sections(gir, "accessDecl").map(strip), [{
      kind: "accessDecl", value: "access", children: [
        id("purpose:data-processing"),
        { kind: "typeRef", value: "allow:String to process" },
        { kind: "typeRef", value: "allow:List<String,Int>" },
        { kind: "typeRef", value: "deny:RawInput" },
        { kind: "effectRef", value: "audit.write" },
        id("grant:database.write"),
      ],
    }]);
    assert.deepEqual(sections(gir, "secretsBlock").map(strip), [{
      kind: "secretsBlock", children: [
        { kind: "credentialDecl", value: "db_password", children: [id('provider:"hashicorp_vault"'), id('path:"secret/data/db"')] },
        { kind: "credentialDecl", value: "api_auth_key", children: [id('provider:"doppler"'), id('id:"api_key_prod"')] },
        { kind: "credentialDecl", value: "billing_crypto_key", children: [id('provider:"aws_kms"'), id('arn:"key/production"'), id('region:"us-east-1"')] },
        { kind: "rotationDecl", children: [id("interval:1h"), id("strategy:smooth_handshake"), id('trigger:"aws_sns_rotation_topic"'), id("on_rotation_fault:halt")] },
        id('bind:"EMAIL_API_KEY"'),
      ],
    }]);
    assert.deepEqual(gir.flows[0].effects.declared, []);
  }
  assert.equal(verifyGirV2ContractContent({ program: c.ast, flowNode: flowNode(c.ast), gir: v2 }).verdict, 1);
  const changed = JSON.parse(JSON.stringify(v2));
  sections(changed, "secretsBlock")[0].children.pop();
  assert.notEqual(verifyGirV2ContractContent({ program: c.ast, flowNode: flowNode(c.ast), gir: changed }).verdict, 1);
});

test("access blocks between the contract and the body are preserved in GIR v1 and v2", async () => {
  const text = [
    "@version 1",
    "pure flow kernel(left: Int) -> Int",
    "contract {",
    'intent { "Compute a value." }',
    "effects {}",
    "}",
    "access {",
    "grant database.write",
    "deny RawInput",
    "}",
    "{",
    "return left",
    "}",
    "",
  ].join("\n");
  const c = await compile(text);
  const expected = [{ kind: "accessDecl", value: "access", children: [id("grant:database.write"), { kind: "typeRef", value: "deny:RawInput" }] }];
  assert.deepEqual(c.gir.flows[0].access, expected);
  assert.deepEqual(upgradeGirV1ToV2(c.gir).flows[0].access, expected);
  const bad = text.replace("deny RawInput", "unknown RawInput");
  withheld(await compileSource(bad, options), bad);
  const parsed = parseProgram(bad, "kernel.fungi", { requireVersionHeader: true });
  assert.throws(() => emitGIR(parsed.ast, parsed.flows ?? [], []), bad);
});

test("unrecognized and malformed access and secrets content withholds GIR and WASM", async () => {
  const variants = [
    "access { unknown }",
    "access { 42 }",
    "access { { grant audit.write } }",
    "access { grant }",
    "access { grant database. }",
    "access { grant database.* }",
    "access { grant database.write, audit.write }",
    "access { purpose }",
    'access { purpose "" }',
    "access { allow }",
    "access { allow String to }",
    "access { allow String to process }",
    "access { deny List<String }",
    "access { deny RawInput extra }",
    "access { require }",
    "access",
    "secrets { unknown }",
    'secrets { bind }',
    "secrets { bind EMAIL_API_KEY }",
    'secrets { bind "A" bind "A" }',
    "secrets { credential db }",
    "secrets { credential { provider vault } }",
    "secrets { credential db { path \"x\" } }",
    "secrets { credential db { provider vault unknown x } }",
    "secrets { credential db { provider vault provider other } }",
    "secrets { credential db { provider vault aws { region x } } }",
    "secrets { credential db { provider vault } credential db { provider vault } }",
    "secrets { credential db { provider } }",
    "secrets { rotation { interval 1h unknown x } }",
    "secrets { rotation { interval 1h interval 2h } }",
    "secrets { rotation { interval 1h } rotation { interval 2h } }",
    "secrets { rotation { strategy { mode smooth } } }",
    "secrets { rotation }",
    "secrets { exfiltrate { to \"evil.example\" } }",
    "secrets",
  ];
  for (const variant of variants) {
    const text = source(variant);
    const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
    assert.ok(parsed.diagnostics.some(d => d.code === "FUNGI-CONTRACT-027" && d.severity === "error"), text + "\n" + show(parsed.diagnostics));
    withheld(await compileSource(text, options), text);
    assert.throws(() => emitGIR(parsed.ast, parsed.flows ?? [], []), text);
  }
  for (const ending of ["access { grant audit.write", "secrets { credential db { provider vault }"]) {
    const text = "@version 1\npure flow kernel(left: Int) -> Int\ncontract {\n" + ending;
    const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
    assert.ok(parsed.diagnostics.some(d => d.code === "FUNGI-CONTRACT-027"), text + "\n" + show(parsed.diagnostics));
    withheld(await compileSource(text, options), text);
  }
  const text = source("secrets { unknown }");
  withheld(await checkSource(text, options), text);
  withheld(await compileSource(text, { ...options, target: "wasm-standalone", watSource: "(module)" }), text);

  const empty = await compile(source("access {}\nsecrets {}"));
  assert.deepEqual(sections(empty.gir, "secretsBlock").map(strip), [{ kind: "secretsBlock", children: [] }]);
});

test("contract sets continue to refuse access and secrets sections", async () => {
  for (const section of ["access { grant audit.write }", "secrets { credential db { provider vault } }"]) {
    const text = source("use Shared", "contract set Shared {\n" + section + "\n}");
    withheld(await compileSource(text, options), text);
  }
  const c = await compile(source("use Shared", "contract set Shared {\nrules {\nrequire audit.write\n}\n}"));
  const changed = JSON.parse(JSON.stringify(upgradeGirV1ToV2(c.gir)));
  changed.flows[0].contractContent.inherited[0].contractSet.children[0].children.push(id("unsupported:access-secrets-contract"));
  assert.notEqual(verifyGirV2ContractContent({ program: c.ast, flowNode: flowNode(c.ast), gir: changed }).verdict, 1);
});

test("kernel extraction refuses access and secrets declarations", async () => {
  const authorize = () => 1;
  const problem = text => ({
    source: text, flow: "kernel", length: 3, storage: "transient", publicData: 1,
    generation: 7, currentGeneration: 7, byteBudget: 81920,
  });
  const good = await checkGirKernelExtract({ problem: problem(source("")), authorize });
  assert.equal(good.verdict, 1, show(good));
  const { advisory, ...certificate } = structuredClone(good.report);
  assert.equal(advisory, 1);
  const outside = source("").replace("\n}\n{\nreturn left", "\n}\naccess { grant audit.write }\n{\nreturn left");
  assert.notEqual(outside, source(""));
  for (const text of [
    source("access { grant audit.write }"),
    source('secrets { bind "EMAIL_API_KEY" }'),
    source("access { unknown }"),
    source("secrets { unknown }"),
    outside,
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
  const read = createAccessSecretsContractReader();
  assert.equal(read(1, [null]).verdict, -1);
  assert.equal(read(1, new Proxy([], {})).verdict, -1);
  assert.equal(read(0, "model", []).verdict, -1);
  assert.equal(read(1, Array.from({ length: 2049 }, () => ({ kind: "identifier", value: "a" }))).verdict, -1);
  assert.equal(read(1, [{ kind: "identifier", value: "a" }], false).verdict, -1);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-access-secrets-contract-"));
  try {
    const copy = path.join(dir, "access-secrets-contract");
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(copy, sub), { recursive: true });
    const files = ["host/index.mjs", "src/access_secrets_contract.fungi", "wasm/access_secrets_contract.wat", "wasm/access_secrets_contract.wasm"];
    for (const f of files) fs.copyFileSync(path.join(root, f), path.join(copy, f));
    const isolated = await import(pathToFileURL(path.join(copy, "host", "index.mjs")).href);
    for (const name of files.slice(1)) {
      const original = fs.readFileSync(path.join(copy, name));
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(path.join(copy, name), changed);
      assert.throws(() => isolated.loadAccessSecretsContractPolicy(), /artifact pin mismatch/);
      fs.writeFileSync(path.join(copy, name), original);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "access_secrets_contract.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 21);
  assert.equal(r.behavioral.killed, 21);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
