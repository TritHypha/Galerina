import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { GIR_CONTRACT_SETS_WASM_PIN, createGirContractSetsReader, verifyGirContractSets } from "../host/index.mjs";
import { buildGirContractSets } from "../wasm/build-wasm.mjs";
import { compileSource, checkSource } from "../../core-compiler/host/pipeline.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { emitGIR, emitVerifiedUnoptimizedGIR } from "../../core-compiler/host/gir.mjs";
import { upgradeGirV1ToV2 } from "../../core-compiler/host/gir-v2.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "gir_contract_sets.fungi.mutations.json"), "utf8"));

const base = Object.freeze({
  hasIntent: true, hasPrivacy: false, hasAuditRequirements: false,
  hasSensitivityQualifiers: false, effectCount: 0,
});
const meta = changes => ({ ...base, ...changes });

function flow(entries = ["use Shared"], name = "kernel") {
  return [
    "pure flow " + name + "(left: Int) -> Int",
    "contract {",
    '  intent { "Compute a value." }',
    ...(entries.some(e => e.startsWith("effects")) ? [] : ["  effects {}"]),
    ...entries.map(e => "  " + e),
    "}", "{", "  return left", "}", "",
  ].join("\n");
}
function set(name, body = ["audit {", "  require audit.write", "}"]) {
  return ["contract set " + name + " {", ...body, "}", ""].join("\n");
}
const text = (...parts) => ["@version 1", "", ...parts].join("\n");
const options = { file: "kernel.fungi", requireVersionHeader: true, governanceMode: "production", target: "gir" };
async function compile(source) {
  const c = await compileSource(source, options);
  assert.equal(c.ok, true, JSON.stringify(c.diagnostics));
  return c;
}
function evidence(c, name = "kernel") {
  const v2 = upgradeGirV1ToV2(c.gir);
  return {
    program: c.ast,
    flowNode: c.ast.children.find(n => (n.kind === "pureFlowDecl" || n.kind === "secureFlowDecl") && n.value === name),
    contract: c.gir.flows.find(f => f.name === name).contract,
    upgradedContract: v2.flows.find(f => f.name === name).contract,
  };
}
function refused(c, code) {
  assert.equal(c.ok, false, JSON.stringify(c.diagnostics));
  assert.equal(c.pipelineVerdict, -1);
  assert.ok(c.diagnostics.some(d => d.code === code && d.severity === "error"), JSON.stringify(c.diagnostics));
  assert.equal(c.gir, null);
  assert.equal(c.girHash, null);
  assert.equal(c.wasm, null);
}
function verdict(r, expected) {
  assert.equal(r.verdict, expected, JSON.stringify(r));
  assert.equal(r.exit, expected === 1 ? 1 : -1);
  assert.equal(r.runtimeGuard, "retain");
  if (expected !== 1) {
    assert.equal(Object.hasOwn(r, "metadata"), false);
    assert.equal(Object.hasOwn(r, "contractSets"), false);
  }
}

const id = (value, children = []) => ({ kind: "identifier", value, children });
const decl = (value, children = []) => ({ kind: "contractSetDecl", value, children });
function fixture(declarations = [decl("Shared", [id("audit:block")])], refs = [id("use:Shared")]) {
  const f = {
    kind: "pureFlowDecl", value: "kernel",
    children: [{ kind: "contractDecl", children: [{ kind: "intentDecl", value: "Compute a value." }, ...refs] }],
  };
  return { kind: "program", children: [...declarations, f] };
}
function emit(ast) {
  return emitGIR(ast, [{ name: "kernel", qualifier: "pure", declaredEffects: [] }], []).gir;
}
function emitSource(source) {
  const parsed = parseProgram(source, "kernel.fungi", { requireVersionHeader: true });
  assert.deepEqual(parsed.diagnostics.filter(d => d.severity === "error"), []);
  return emitVerifiedUnoptimizedGIR(parsed.ast, parsed.flows, []).gir;
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildGirContractSets();
  const b = await buildGirContractSets();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "gir_contract_sets.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, GIR_CONTRACT_SETS_WASM_PIN.bytes);
  assert.equal(sha256(bytes), GIR_CONTRACT_SETS_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "gir_contract_sets.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("inherited sections are recorded in GIR v1 and GIR v2 without adding effects", async () => {
  const cases = [
    [[], base],
    [["audit {", "  require audit.write", "}"], meta({ hasAuditRequirements: true })],
    [["audit {}"], meta({ hasAuditRequirements: true })],
    [["rules {", "  require redaction before audit.write", "}"], meta({ hasSensitivityQualifiers: true })],
    [["events {", "  emits Changed", "}"], meta({ hasSensitivityQualifiers: true })],
    [["types {", "  type X = Int", "}"], base],
    [["rules {", "  deny network.read", "}", "audit {", "  require audit.write", "}"],
      meta({ hasAuditRequirements: true, hasSensitivityQualifiers: true })],
  ];
  for (const [body, expected] of cases) {
    const c = await compile(text(set("Shared", body), flow()));
    const e = evidence(c);
    assert.deepEqual(e.contract, expected, JSON.stringify(body));
    assert.deepEqual(e.upgradedContract, expected, JSON.stringify(body));
    assert.deepEqual(c.gir.flows[0].effects.declared, []);
    const r = verifyGirContractSets(e);
    verdict(r, 1);
    assert.deepEqual(r.metadata, expected);
    assert.equal(r.contractSets[0].name, "Shared");
    assert.equal(Object.isFrozen(r.contractSets[0].sections), true);
  }
});

test("forward declarations and multiple sets preserve direct restrictions", async () => {
  const c = await compile(text(
    flow(["use First", "use Second", "privacy { secret }", "effects { database.write }"]).replace("pure flow kernel", "secure flow kernel"),
    flow([], "other"),
    set("First", ["rules {", "  deny network.read", "}"]),
    set("Second"),
  ));
  const expected = meta({ hasPrivacy: true, hasAuditRequirements: true, hasSensitivityQualifiers: true, effectCount: 1 });
  assert.deepEqual(c.gir.flows[0].contract, expected);
  assert.deepEqual(c.gir.flows[1].contract, base);
  const r = verifyGirContractSets(evidence(c));
  verdict(r, 1);
  assert.deepEqual(r.contractSets.map(s => s.name), ["First", "Second"]);
  verdict(verifyGirContractSets(evidence(c, "other")), 0);
});

test("documented contract-set examples resolve or report the missing set", async () => {
  const examples = path.resolve(root, "../../../../docs/examples/Level-5-Governance");
  const valid = await compile(fs.readFileSync(path.join(examples, "215-contract-set", "example.fungi"), "utf8"));
  assert.equal(valid.gir.flows[0].contract.hasAuditRequirements, true);
  assert.equal(valid.gir.flows[0].contract.hasSensitivityQualifiers, true);
  assert.equal(valid.gir.flows[0].contract.effectCount, 2);
  const invalid = await compileSource(fs.readFileSync(path.join(examples, "217-contract-set-validation", "example.fungi"), "utf8"), options);
  refused(invalid, "FUNGI-GOV-011");
});

test("missing, duplicate and malformed references return compiler diagnostics", async () => {
  const missing = text(flow(["use Missing"]));
  refused(await compileSource(missing, options), "FUNGI-GOV-011");
  refused(await checkSource(missing, options), "FUNGI-GOV-011");
  refused(await compileSource(missing, { ...options, target: "wasm-standalone", watSource: "(module)" }), "FUNGI-GOV-011");
  refused(await compileSource(text(set("Shared"), set("Shared"), flow()), options), "FUNGI-GIR-CONTRACT-SET");
  refused(await compileSource(text(set("Shared"), flow(["use Shared", "use Shared"])), options), "FUNGI-GIR-CONTRACT-SET");
  refused(await compileSource(text(set("Shared"), flow(["use SHARED"])), options), "FUNGI-GOV-011");
  const unnamed = await compileSource(text(set("Shared"), flow(["use"])), options);
  assert.equal(unnamed.ok, false);
  assert.equal(unnamed.gir, null);
  assert.throws(() => emit(fixture([])), { code: "FUNGI-GOV-011" });
});

test("unrecognized content inside a contract set fails closed", async () => {
  for (const body of [
    ["privacy secret"],
    ["effects database.write"],
    ["use Other"],
    [","],
    ["privacy { secret }"],
    ["{ }"],
    ["audit"],
  ]) {
    const source = text(set("Shared", body), flow());
    const parsed = parseProgram(source, "kernel.fungi", { requireVersionHeader: true });
    assert.ok(parsed.diagnostics.some(d => d.severity === "error"), JSON.stringify(body));
    const c = await compileSource(source, options);
    assert.equal(c.ok, false, JSON.stringify(body));
    assert.equal(c.gir, null, JSON.stringify(body));
    assert.ok(c.diagnostics.some(d => d.code === "FUNGI-GIR-CONTRACT-SET" || (["privacy secret", "effects database.write", "audit"].includes(body[0]) && d.code === "FUNGI-CONTRACT-030" && d.severity === "error")), JSON.stringify(c.diagnostics));
  }
  const unused = await compileSource(text(set("Shared", ["privacy secret"]), flow([])), options);
  assert.equal(unused.ok, false);
  assert.ok(unused.diagnostics.some(d => d.code === "FUNGI-SYNTAX-011" && d.severity === "error"));
});

test("contract sets without a name or body are refused", async () => {
  const noBody = await compileSource(text("contract set Shared", flow()), options);
  refused(noBody, "FUNGI-PARSE-001");
  const noName = await compileSource(text("contract set {", "}", flow([])), options);
  assert.equal(noName.ok, false);
  assert.ok(noName.diagnostics.some(d => d.code === "FUNGI-PARSE-001"));
});

test("only program-level declarations resolve and contract sets cannot grant effects", () => {
  const nested = fixture([]);
  nested.children.unshift({ kind: "block", children: [decl("Shared", [id("audit:block")])] });
  assert.throws(() => emit(nested), { code: "FUNGI-GOV-011" });
  for (const section of ["effects:block", "privacy:block", "permissions:block", "audit:", "use:Other"]) {
    assert.throws(() => emit(fixture([decl("Shared", [id(section)])])), { code: "FUNGI-GIR-CONTRACT-SET" });
  }
  assert.throws(() => emit(fixture([decl("Shared", [id("rules:block", [id("use:Other")])])])), /nested contract sets/);
  for (const name of ["", "<unknown>", "1Shared", "Shared.Other", "A".repeat(129)]) {
    assert.throws(() => emit(fixture([decl(name)], [id("use:" + name)])), { code: "FUNGI-GIR-CONTRACT-SET" });
  }
  assert.throws(() => emit(fixture([decl("Shared")], [id("use:Shared", [id("extra")])])), /invalid contract set reference/);
  const proto = fixture([], [id("use:__proto__")]);
  assert.throws(() => emit(proto), { code: "FUNGI-GOV-011" });
  const declaredProto = fixture([decl("__proto__", [id("audit:block")])], [id("use:__proto__")]);
  assert.throws(() => emit(declaredProto), { code: "FUNGI-GIR-PROVENANCE" });
  assert.equal(emitSource(text(set("__proto__"), flow(["use __proto__"]))).flows[0].contract.hasAuditRequirements, true);
});

test("flows without references retain their direct metadata", () => {
  const ast = fixture([decl("Shared", [id("effects:block")])], [id("privacy:block")]);
  assert.throws(() => emit(ast), { code: "FUNGI-GIR-PROVENANCE" });
  assert.deepEqual(emitSource(text(set("Shared", []), flow(["privacy { secret }"]))).flows[0].contract, meta({ hasPrivacy: true }));
  const f = ast.children[1];
  const direct = meta({ hasPrivacy: true });
  assert.equal(createGirContractSetsReader(ast)(f, direct), direct);
});

test("reference and content limits are enforced", () => {
  const names = Array.from({ length: 65 }, (_, i) => "Set" + i);
  const declarations = names.map(n => decl(n));
  const refs = names.map(n => id("use:" + n));
  assert.deepEqual(emitSource(text(...names.slice(0, 64).map(n => set(n, [])), flow(names.slice(0, 64).map(n => "use " + n)))).flows[0].contract, base);
  assert.throws(() => emit(fixture(declarations, refs)), /reference limit/);
  const many = Array.from({ length: 4096 }, () => id("decl:deny network.read"));
  assert.throws(() => emit(fixture([decl("Shared", [id("rules:block", many)])])), /content limit/);
  let deep = id("decl:end");
  for (let i = 0; i < 34; i++) deep = id("decl:nested", [deep]);
  assert.throws(() => emit(fixture([decl("Shared", [id("rules:block", [deep])])])), /content limit/);
});

test("verification denies altered metadata in either GIR version", async () => {
  const e = evidence(await compile(text(set("Shared"), flow())));
  for (const version of ["contract", "upgradedContract"]) {
    for (const key of ["hasIntent", "hasPrivacy", "hasAuditRequirements", "hasSensitivityQualifiers"]) {
      verdict(verifyGirContractSets({ ...e, [version]: { ...e[version], [key]: !e[version][key] } }), -1);
      verdict(verifyGirContractSets({ ...e, [version]: { ...e[version], [key]: 1 } }), -1);
    }
    for (const count of [1, -1, -0, 1.5, "1", null, 65537]) {
      verdict(verifyGirContractSets({ ...e, [version]: { ...e[version], effectCount: count } }), -1);
    }
    verdict(verifyGirContractSets({ ...e, [version]: { ...e[version], extra: true } }), -1);
  }
});

test("missing metadata is unknown and denial dominates unknown", async () => {
  const e = evidence(await compile(text(set("Shared"), flow())));
  verdict(verifyGirContractSets({ ...e, upgradedContract: undefined }), 0);
  const partial = { ...e.contract };
  delete partial.hasAuditRequirements;
  verdict(verifyGirContractSets({ ...e, contract: partial }), 0);
  verdict(verifyGirContractSets({
    ...e, contract: partial, upgradedContract: { ...e.upgradedContract, hasAuditRequirements: false },
  }), -1);
  verdict(verifyGirContractSets(undefined), -1);
});

test("accessors, proxies, foreign flows and malformed trees are denied", async () => {
  const e = evidence(await compile(text(set("Shared"), flow())));
  let reads = 0;
  const accessor = { kind: "identifier", children: [] };
  Object.defineProperty(accessor, "value", { enumerable: true, get() { reads++; return "audit:block"; } });
  const bad = [
    fixture([decl("Shared", [accessor])]),
    fixture([new Proxy(decl("Shared"), {})]),
    fixture([decl("Shared", new Array(1))]),
    fixture([decl("Shared", [Object.assign(Object.create({ value: "audit:block" }), { kind: "identifier" })])]),
  ];
  for (const program of bad) {
    verdict(verifyGirContractSets({ ...e, program, flowNode: program.children[1] }), -1);
  }
  verdict(verifyGirContractSets({ ...e, flowNode: structuredClone(e.flowNode) }), -1);
  verdict(verifyGirContractSets({ ...e, program: { kind: "block", children: e.program.children } }), -1);
  const cyclic = fixture();
  cyclic.children.unshift(cyclic);
  verdict(verifyGirContractSets({ ...e, program: cyclic, flowNode: cyclic.children[2] }), -1);
  verdict(verifyGirContractSets(new Proxy(e, {})), -1);
  verdict(verifyGirContractSets({ ...e, extra: 1 }), -1);
  assert.equal(reads, 0);
});

test("tampered policy artifacts are refused on every load", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-slice37-"));
  try {
    const copy = path.join(dir, "gir-contract-sets");
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(copy, sub), { recursive: true });
    fs.cpSync(path.resolve(root, "..", "gir-contract-metadata"), path.join(dir, "gir-contract-metadata"), { recursive: true });
    fs.cpSync(path.resolve(root, "..", "request-parameters"), path.join(dir, "request-parameters"), { recursive: true });
    const files = ["host/index.mjs", "src/gir_contract_sets.fungi", "wasm/gir_contract_sets.wat", "wasm/gir_contract_sets.wasm"];
    for (const f of files) fs.copyFileSync(path.join(root, f), path.join(copy, f));
    const isolated = await import(pathToFileURL(path.join(copy, "host", "index.mjs")).href);
    const program = fixture();
    const flowNode = program.children[1];
    const contract = meta({ hasAuditRequirements: true });
    const input = { program, flowNode, contract, upgradedContract: contract };
    verdict(isolated.verifyGirContractSets(input), 1);
    for (const name of files.slice(1)) {
      const original = fs.readFileSync(path.join(copy, name));
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(path.join(copy, name), changed);
      assert.throws(() => isolated.createGirContractSetsReader(program)(flowNode, base), /artifact pin mismatch/);
      verdict(isolated.verifyGirContractSets(input), -1);
      fs.writeFileSync(path.join(copy, name), original);
    }
    verdict(isolated.verifyGirContractSets(input), 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "gir_contract_sets.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 69);
  assert.equal(r.behavioral.killed, 69);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
