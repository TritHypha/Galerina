import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { MODULE_ACCESS_SCOPE_WASM_PIN, loadModuleAccessScopePolicy, findUnscopedAccess, assertAccessScope, hasUnscopedGirAccess, assertNoModuleAccessInGir } from "../host/index.mjs";
import { buildModuleAccessScope } from "../wasm/build-wasm.mjs";
import { compileSource, checkSource } from "../../core-compiler/host/pipeline.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { emitGIR } from "../../core-compiler/host/gir.mjs";
import { upgradeGirV1ToV2, validateGirV2ProgramInvariantsK3, validateDowngradeEligibilityK3, downgradeGirV2ToV1 } from "../../core-compiler/host/gir-v2.mjs";
import { checkGirKernelExtract, verifyGirKernelExtractCertificate } from "../../gir-kernel-extract/host/index.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "module_access_scope.fungi.mutations.json"), "utf8"));
const options = { file: "kernel.fungi", requireVersionHeader: true, governanceMode: "production", target: "gir" };
const show = value => JSON.stringify(value, (_, v) => typeof v === "bigint" ? String(v) : v);
const refused = error => error.code === "FUNGI-CONTRACT-028";

function source(contract = "", prefix = "", boundary = "", suffix = "") {
  return [
    "@version 1", prefix,
    "pure flow kernel(left: Int) -> Int",
    "contract {",
    'intent { "Compute a value." }',
    "effects {}",
    contract,
    "}",
    boundary,
    "{", "return left", "}",
    suffix, "",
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
const access = () => ({ kind: "accessDecl", value: "access", children: [] });

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildModuleAccessScope();
  const b = await buildModuleAccessScope();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "module_access_scope.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, MODULE_ACCESS_SCOPE_WASM_PIN.bytes);
  assert.equal(sha256(bytes), MODULE_ACCESS_SCOPE_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const ex = loadModuleAccessScopePolicy();
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

const moduleBlocks = [
  "access {}",
  "access { deny RawInput }",
  "access { grant audit.write }",
  'access { purpose "data-processing" }',
  "access { require audit.write }",
  'access { allow String to "process" }',
  "access { deny RawInput }\naccess { grant audit.write }",
];

test("module-level access is refused before and after flows", async () => {
  for (const block of moduleBlocks) {
    for (const text of [
      source("", block),
      source("", "", "", block),
      source("access { grant audit.write }", block, "access { grant database.write }"),
    ]) {
      const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
      assert.ok(parsed.diagnostics.some(d => d.code === "FUNGI-CONTRACT-028" && d.severity === "error"), text + "\n" + show(parsed.diagnostics));
      withheld(await compileSource(text, options), text);
      assert.throws(() => emitGIR(parsed.ast, parsed.flows ?? [], []), refused, text);
    }
  }
  const text = source("", "access { deny RawInput }");
  withheld(await checkSource(text, options), text);
  withheld(await compileSource(text, { ...options, target: "wasm-standalone", watSource: "(module)" }), text);
});

test("documented flow and plugin import access remain admitted", async () => {
  const c = await compile(source("access { grant audit.write }", "", "access { deny RawInput }"));
  const v2 = upgradeGirV1ToV2(c.gir);
  for (const gir of [c.gir, v2]) {
    assert.equal(hasUnscopedGirAccess(gir), false);
    assert.doesNotThrow(() => assertNoModuleAccessInGir(gir));
    assert.equal(gir.flows[0].access.length, 1);
    assert.equal(gir.flows[0].contractContent.direct[0].children.filter(n => n.kind === "accessDecl").length, 1);
  }
  assert.equal(validateGirV2ProgramInvariantsK3(v2), 1);
  assert.deepEqual(downgradeGirV2ToV1(v2).flows[0].access, c.gir.flows[0].access);

  for (const kind of ["pureFlowDecl", "flowDecl", "secureFlowDecl", "guardedFlowDecl", "governedFlowDecl"]) {
    const ast = { kind: "program", children: [{ kind, children: [
      access(),
      { kind: "contractDecl", children: [access()] },
    ] }] };
    assert.deepEqual(findUnscopedAccess(ast), []);
  }
  for (const mode of ["safe", "assimilate"]) {
    const text = '@version 1\nimport plugin ' + mode + ' "./plugins/payment.fungi" as Pay {\ncontract {\naccess { grant audit.write }\n}\n}\n';
    const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
    assert.equal(parsed.diagnostics.some(d => d.code === "FUNGI-CONTRACT-028"), false, show(parsed.diagnostics));
    assert.equal(parsed.ast.children[0].children.some(n => n.kind === "contractDecl" && n.children.some(c => c.kind === "accessDecl")), true);
  }
});

test("access in other undocumented AST locations is refused", async () => {
  const c = await compile(source());
  for (const kind of ["contractDecl", "governanceDecl", "apiDecl", "authorityDecl", "block", "importDecl", "contractSetDecl", "unknown"]) {
    const ast = structuredClone(c.ast);
    const node = access();
    ast.children.push({ kind, children: [node] });
    assert.deepEqual(findUnscopedAccess(ast), [node], kind);
    assert.throws(() => emitGIR(ast, [], []), refused, kind);
  }
  const nested = access();
  assert.deepEqual(findUnscopedAccess({ kind: "program", children: [
    { kind: "pureFlowDecl", children: [{ kind: "block", children: [nested] }] },
  ] }), [nested]);
  const rootAccess = access();
  assert.throws(() => assertAccessScope(rootAccess), refused);

  const standalone = source("", "contract {\naccess { deny RawInput }\n}");
  const parsed = parseProgram(standalone, "kernel.fungi", { requireVersionHeader: true });
  assert.ok(parsed.diagnostics.some(d => d.code === "FUNGI-CONTRACT-028"), show(parsed.diagnostics));
  withheld(await compileSource(standalone, options), standalone);
});

test("GIR v2 upgrade, validation and downgrade refuse module-level access", async () => {
  const c = await compile(source("", "", "access { deny RawInput }"));
  const v2 = upgradeGirV1ToV2(c.gir);
  const mutations = [
    g => { g.access = [access()]; },
    g => { g.access = []; },
    g => { g.accessDecl = access(); },
    g => { g.moduleAccess = null; },
    g => { g.module_access = []; },
    g => { g.flows[0].moduleAccess = [access()]; },
    g => { g.flows[0].module_access = [access()]; },
    g => { g.metadata = { nested: [access()] }; },
    g => { g.flows[0].access = null; },
    g => { g.flows[0].access = [{ kind: "identifier", value: "access" }]; },
  ];
  for (const change of mutations) {
    const one = { ...c.gir, flows: c.gir.flows.map(f => ({ ...f })) };
    change(one);
    assert.equal(hasUnscopedGirAccess(one), true);
    assert.throws(() => upgradeGirV1ToV2(one), refused);
    const two = { ...v2, flows: v2.flows.map(f => ({ ...f })) };
    change(two);
    assert.equal(validateGirV2ProgramInvariantsK3(two), -1);
    assert.equal(validateDowngradeEligibilityK3(two), -1);
    assert.throws(() => downgradeGirV2ToV1(two));
  }
});

test("kernel extraction refuses modules containing module-level access", async () => {
  const authorize = () => 1;
  const problem = text => ({
    source: text, flow: "kernel", length: 3, storage: "transient", publicData: 1,
    generation: 7, currentGeneration: 7, byteBudget: 81920,
  });
  const good = await checkGirKernelExtract({ problem: problem(source()), authorize });
  assert.equal(good.verdict, 1, show(good));
  const { advisory, ...certificate } = structuredClone(good.report);
  assert.equal(advisory, 1);
  for (const block of moduleBlocks) {
    for (const text of [source("", block), source("", "", "", block)]) {
      const p = problem(text);
      const r = await checkGirKernelExtract({ problem: p, authorize });
      assert.notEqual(r.verdict, 1, text);
      assert.equal(r.exit, -1);
      assert.equal(Object.hasOwn(r, "report"), false);
      const v = await verifyGirKernelExtractCertificate({ problem: p, certificate, authorize });
      assert.notEqual(v.verdict, 1);
      assert.equal(v.exit, -1);
    }
  }
});

test("tampered policy artifacts are refused", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-module-access-scope-"));
  try {
    const copy = path.join(dir, "module-access-scope");
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(copy, sub), { recursive: true });
    const files = ["host/index.mjs", "src/module_access_scope.fungi", "wasm/module_access_scope.wat", "wasm/module_access_scope.wasm"];
    for (const f of files) fs.copyFileSync(path.join(root, f), path.join(copy, f));
    const isolated = await import(pathToFileURL(path.join(copy, "host", "index.mjs")).href);
    for (const name of files.slice(1)) {
      const original = fs.readFileSync(path.join(copy, name));
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(path.join(copy, name), changed);
      assert.throws(() => isolated.loadModuleAccessScopePolicy(), /artifact pin mismatch/);
      fs.writeFileSync(path.join(copy, name), original);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "module_access_scope.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 13);
  assert.equal(r.behavioral.killed, 13);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
