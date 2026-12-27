import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  GIR_CONTRACT_METADATA_WASM_PIN,
  deriveGirContractMetadata,
  createGirContractMetadataReader,
  verifyGirContractMetadata,
} from "../host/index.mjs";
import { buildGirContractMetadata } from "../wasm/build-wasm.mjs";
import { compileSource } from "../../core-compiler/host/pipeline.mjs";
import { emitGIR, emitVerifiedUnoptimizedGIR } from "../../core-compiler/host/gir.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { upgradeGirV1ToV2, computeGIRV2Hash } from "../../core-compiler/host/gir-v2.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "gir_contract_metadata.fungi.mutations.json"), "utf8"));

const base = Object.freeze({
  hasIntent: true,
  hasPrivacy: false,
  hasAuditRequirements: false,
  hasSensitivityQualifiers: false,
  effectCount: 0,
});
const meta = changes => ({ ...base, ...changes });

function source(entries = [], qualifier = "pure") {
  return [
    "@version 1", "",
    qualifier + " flow kernel(left: Int) -> Int",
    "contract {",
    '  intent { "Compute a value." }',
    ...(entries.some(e => e.startsWith("effects")) ? [] : ["  effects {}"]),
    ...entries.map(e => "  " + e),
    "}", "{", "  return left", "}", "",
  ].join("\n");
}

async function compile(entries = [], qualifier = "pure") {
  const compiled = await compileSource(source(entries, qualifier), {
    file: "kernel.fungi", requireVersionHeader: true, governanceMode: "production", target: "gir",
  });
  assert.equal(compiled.ok, true, JSON.stringify(compiled.diagnostics));
  return compiled;
}

function evidence(compiled) {
  const v2 = upgradeGirV1ToV2(compiled.gir);
  return {
    flowNode: compiled.ast.children[0],
    contract: compiled.gir.flows[0].contract,
    upgradedContract: v2.flows[0].contract,
  };
}

const id = (value, children = []) => ({ kind: "identifier", value, children });
const flowOf = (...contracts) => ({
  kind: "pureFlowDecl", value: "kernel",
  children: contracts.map(children => ({ kind: "contractDecl", children })),
});

function verdict(result, expected) {
  assert.equal(result.verdict, expected, JSON.stringify(result));
  assert.equal(result.exit, expected === 1 ? 1 : -1);
  assert.equal(result.runtimeGuard, "retain");
  if (expected !== 1) assert.equal(Object.hasOwn(result, "metadata"), false);
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildGirContractMetadata();
  const b = await buildGirContractMetadata();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "gir_contract_metadata.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, GIR_CONTRACT_METADATA_WASM_PIN.bytes);
  assert.equal(sha256(bytes), GIR_CONTRACT_METADATA_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "gir_contract_metadata.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("compiler records every contract restriction in GIR v1 and GIR v2", async () => {
  const cases = [
    [[], base],
    [["privacy { secret }"], meta({ hasPrivacy: true })],
    [["privacy {}"], meta({ hasPrivacy: true })],
    [["secrets { }"], meta({ hasPrivacy: true })],
    [["audit { audit.write }"], meta({ hasAuditRequirements: true })],
    [["limits { max 3 }"], meta({ hasSensitivityQualifiers: true })],
    [["effects { database.write audit.write }"], meta({ effectCount: 2 })],
    [["privacy { secret }", "audit { audit.write }", "limits { max 3 }", "effects { database.write }"],
      meta({ hasPrivacy: true, hasAuditRequirements: true, hasSensitivityQualifiers: true, effectCount: 1 })],
  ];
  for (const [entries, expected] of cases) {
    const compiled = await compile(entries, entries.some(e => e.startsWith("effects")) ? "secure" : "pure");
    const e = evidence(compiled);
    assert.deepEqual(e.contract, expected, JSON.stringify(entries));
    assert.deepEqual(e.upgradedContract, expected, JSON.stringify(entries));
    const r = verifyGirContractMetadata(e);
    verdict(r, 1);
    assert.deepEqual(r.metadata, expected);
    assert.equal(r.publicVerdict, expected === base ? 1 : -1);
  }
});

test("undocumented colon form of privacy is refused instead of dropping its value", async () => {
  const compiled = await compileSource(source(["privacy: secret"]), {
    file: "kernel.fungi", requireVersionHeader: true, governanceMode: "production", target: "gir",
  });
  assert.equal(compiled.ok, false);
  assert.ok(compiled.diagnostics.some(d => d.code === "FUNGI-CONTRACT-029" && d.severity === "error"));
  assert.equal(compiled.gir, null);
  assert.equal(compiled.wasm, null);
});

test("secure flows and separate flows retain their own contract metadata", async () => {
  const secure = await compile(["privacy { secret }"], "secure");
  assert.equal(secure.gir.flows[0].contract.hasPrivacy, true);
  const first = source(["privacy { secret }"]);
  const second = source([]).replace("@version 1\n", "").replace("flow kernel", "flow other");
  const compiled = await compileSource(first + "\n" + second, {
    file: "kernel.fungi", requireVersionHeader: true, governanceMode: "production", target: "gir",
  });
  assert.equal(compiled.ok, true, JSON.stringify(compiled.diagnostics));
  assert.deepEqual(compiled.gir.flows.map(f => [f.name, f.contract.hasPrivacy]), [["kernel", true], ["other", false]]);
});

test("corrected privacy metadata changes the GIR v2 binding", async () => {
  const compiled = await compile(["privacy { secret }"]);
  const v2 = upgradeGirV1ToV2(compiled.gir);
  const altered = structuredClone({ ...compiled.gir, flows: compiled.gir.flows.map(f => ({
    ...f, capabilities: Object.fromEntries(f.capabilities),
  })) });
  altered.flows[0].contract.hasPrivacy = false;
  assert.notEqual(computeGIRV2Hash(v2), computeGIRV2Hash(upgradeGirV1ToV2(altered)));
});

test("legacy contract entries remain supported", () => {
  const legacy = (value, children = []) => ({ kind: "contractSetDecl", value, children });
  assert.deepEqual(deriveGirContractMetadata(flowOf([
    legacy("intent"), legacy("privacy"), legacy("audit"), legacy("sensitivity"),
    legacy("effects", [id("effect:database.write")]),
  ])), meta({ hasPrivacy: true, hasAuditRequirements: true, hasSensitivityQualifiers: true, effectCount: 1 }));
  assert.deepEqual(deriveGirContractMetadata(flowOf([legacy("limits")])),
    { ...base, hasIntent: false, hasSensitivityQualifiers: true });
});

test("duplicate contracts and sections cannot clear restrictions", () => {
  const f = flowOf(
    [id("effects:block", [id("effect:database.write")]), id("privacy:block")],
    [id("privacy:block"), id("effects:block", [id("effect:audit.write")]), id("audit:block")],
  );
  assert.deepEqual(deriveGirContractMetadata(f),
    { ...base, hasIntent: false, hasPrivacy: true, hasAuditRequirements: true, effectCount: 2 });
});

test("unrelated entries and nested content do not become contract declarations", () => {
  const f = flowOf([
    { kind: "intentDecl", value: "Compute a value." },
    id("privacy"), id("privacyPolicy:block"), id("audit:other"),
    id("rules:block", [id("privacy:block")]),
    { kind: "attributeDecl", value: "privacy:block" },
  ]);
  assert.deepEqual(deriveGirContractMetadata(f), base);
  assert.equal(deriveGirContractMetadata({ kind: "pureFlowDecl", children: [] }), undefined);
});

test("emitter uses the corrected metadata for supplied syntax trees", () => {
  const f = flowOf([id("privacy:block"), id("effects:block", [id("effect:database.write")])]);
  assert.throws(() => emitGIR({ kind: "program", children: [f] }, [
    { name: "kernel", qualifier: "pure", declaredEffects: [] },
  ], []), { code: "FUNGI-GIR-PROVENANCE" });
  const parsed = parseProgram(source(["privacy { secret }", "effects { database.write }"], "secure"), "kernel.fungi", { requireVersionHeader: true });
  const { gir } = emitVerifiedUnoptimizedGIR(parsed.ast, parsed.flows, []);
  assert.equal(gir.flows[0].contract.hasPrivacy, true);
  assert.equal(gir.flows[0].contract.effectCount, 1);
});

test("verification denies altered metadata in either GIR version", async () => {
  const e = evidence(await compile(["privacy { secret }", "audit { audit.write }", "limits { max 3 }",
    "effects { database.write }"], "secure"));
  for (const version of ["contract", "upgradedContract"]) {
    for (const key of ["hasIntent", "hasPrivacy", "hasAuditRequirements", "hasSensitivityQualifiers"]) {
      verdict(verifyGirContractMetadata({ ...e, [version]: { ...e[version], [key]: !e[version][key] } }), -1);
      verdict(verifyGirContractMetadata({ ...e, [version]: { ...e[version], [key]: 1 } }), -1);
    }
    for (const count of [0, 2, -1, -0, 1.5, "1", null, 65537]) {
      verdict(verifyGirContractMetadata({ ...e, [version]: { ...e[version], effectCount: count } }), -1);
    }
    verdict(verifyGirContractMetadata({ ...e, [version]: { ...e[version], extra: true } }), -1);
  }
});

test("missing metadata is unknown and denial dominates unknown", async () => {
  const e = evidence(await compile());
  verdict(verifyGirContractMetadata({ ...e, upgradedContract: undefined }), 0);
  const partial = { ...e.contract };
  delete partial.hasPrivacy;
  verdict(verifyGirContractMetadata({ ...e, contract: partial }), 0);
  verdict(verifyGirContractMetadata({
    ...e, contract: partial, upgradedContract: { ...e.upgradedContract, hasPrivacy: true },
  }), -1);
  verdict(verifyGirContractMetadata({ flowNode: { kind: "pureFlowDecl", children: [] } }), 0);
  verdict(verifyGirContractMetadata(undefined), -1);
});

test("accessors, proxies and malformed syntax trees are denied without reading accessors", async () => {
  const e = evidence(await compile());
  let reads = 0;
  const accessor = { kind: "identifier" };
  Object.defineProperty(accessor, "value", { enumerable: true, get() { reads++; return "privacy:block"; } });
  const bad = [
    flowOf([accessor]),
    flowOf([new Proxy(id("privacy:block"), {})]),
    flowOf([null]),
    flowOf(new Array(1)),
    { kind: "pureFlowDecl", children: "privacy" },
    flowOf([{ kind: "contractSetDecl" }]),
    flowOf([Object.assign(Object.create({ value: "privacy:block" }), { kind: "identifier" })]),
  ];
  for (const f of bad) {
    assert.throws(() => deriveGirContractMetadata(f), /gir-contract-metadata/);
    verdict(verifyGirContractMetadata({ ...e, flowNode: f }), -1);
  }
  const contract = { ...e.contract };
  Object.defineProperty(contract, "hasPrivacy", { enumerable: true, get() { reads++; return false; } });
  verdict(verifyGirContractMetadata({ ...e, contract }), -1);
  verdict(verifyGirContractMetadata(new Proxy(e, {})), -1);
  verdict(verifyGirContractMetadata({ ...e, extra: 1 }), -1);
  assert.equal(reads, 0);
});

test("effect counts above the supported bound are denied", () => {
  const half = Array.from({ length: 32769 }, () => id("effect:database.write"));
  const f = flowOf([id("effects:block", half), id("effects:block", half)]);
  assert.throws(() => createGirContractMetadataReader()(f), /gir-contract-metadata/);
});

test("tampered policy artifacts are refused on every load", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-slice35-"));
  try {
    const copy = path.join(dir, "gir-contract-metadata");
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(copy, sub), { recursive: true });
    fs.cpSync(path.resolve(root, "..", "request-parameters"), path.join(dir, "request-parameters"), { recursive: true });
    const files = ["host/index.mjs", "src/gir_contract_metadata.fungi",
      "wasm/gir_contract_metadata.wat", "wasm/gir_contract_metadata.wasm"];
    for (const f of files) fs.copyFileSync(path.join(root, f), path.join(copy, f));
    const isolated = await import(pathToFileURL(path.join(copy, "host", "index.mjs")).href);
    const f = flowOf([id("privacy:block")]);
    assert.equal(isolated.deriveGirContractMetadata(f).hasPrivacy, true);
    for (const name of files.slice(1)) {
      const original = fs.readFileSync(path.join(copy, name));
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(path.join(copy, name), changed);
      assert.throws(() => isolated.deriveGirContractMetadata(f), /artifact pin mismatch/);
      verdict(isolated.verifyGirContractMetadata({ flowNode: f, contract: {}, upgradedContract: {} }), -1);
      fs.writeFileSync(path.join(copy, name), original);
    }
    assert.equal(isolated.deriveGirContractMetadata(f).hasPrivacy, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "gir_contract_metadata.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 61);
  assert.equal(r.behavioral.killed, 61);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
