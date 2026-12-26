import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CONTRACT_REQUIREMENTS_WASM_PIN, createContractRequirementReader, normalizeContractRequirement } from "../host/index.mjs";
import { buildContractRequirements } from "../wasm/build-wasm.mjs";
import { compileSource, checkSource } from "../../core-compiler/host/pipeline.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { upgradeGirV1ToV2 } from "../../core-compiler/host/gir-v2.mjs";
import { verifyGirV2ContractContent } from "../../gir-contract-content/host/index.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "contract_requirements.fungi.mutations.json"), "utf8"));
const options = { file: "kernel.fungi", requireVersionHeader: true, governanceMode: "production", target: "gir" };

function source(section, entries, inherited = false) {
  const block = [section + " {", ...entries.map(e => "  " + e), "}"];
  return [
    "@version 1",
    ...(inherited ? ["contract set Shared {", ...block, "}"] : []),
    "pure flow kernel(left: Int) -> Int",
    "contract {",
    '  intent { "Compute a value." }',
    "  effects {}",
    ...(inherited ? ["use Shared"] : block),
    "}", "{", "  return left", "}", "",
  ].join("\n");
}
function sectionOf(c, section, inherited = false) {
  const content = c.gir.flows[0].contractContent;
  const nodes = inherited ? content.inherited[0].contractSet.children : content.direct[0].children;
  return nodes.find(n => n.value === section + ":block");
}
async function compile(text) {
  const c = await compileSource(text, options);
  assert.equal(c.ok, true, JSON.stringify(c.diagnostics));
  return c;
}
const word = value => ({ kind: "identifier", value });
const dot = () => ({ kind: "symbol", value: "." });

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildContractRequirements();
  const b = await buildContractRequirements();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "contract_requirements.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, CONTRACT_REQUIREMENTS_WASM_PIN.bytes);
  assert.equal(sha256(bytes), CONTRACT_REQUIREMENTS_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "contract_requirements.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("direct and inherited requirements preserve dotted names in GIR v1 and v2", async () => {
  const entries = [
    "require audit.write",
    "require runtime report",
    "require redaction before audit.write",
    "require compiler.graph.read before graph.query",
    "require _private2",
  ];
  const expected = [
    "require:audit.write",
    "require:runtime.report",
    "require:redaction.before.audit.write",
    "require:compiler.graph.read.before.graph.query",
    "require:_private2",
  ];
  for (const inherited of [false, true]) {
    const c = await compile(source("audit", entries, inherited));
    assert.deepEqual(sectionOf(c, "audit", inherited).children.map(n => n.value), expected);
    const v2 = upgradeGirV1ToV2(c.gir);
    const r = verifyGirV2ContractContent({
      program: c.ast,
      flowNode: c.ast.children.find(n => n.kind === "pureFlowDecl"),
      gir: v2,
    });
    assert.equal(r.verdict, 1, JSON.stringify(r));
    assert.equal(c.gir.flows[0].contract.hasAuditRequirements, true);
    assert.deepEqual(c.gir.flows[0].effects.declared, []);
  }
});

test("nested request parameters use the same requirement grammar", async () => {
  const c = await compile(source("request", ["params {", "  require patientId", "  require patient.id", "  require actor require trace.id", "}"]));
  assert.deepEqual(sectionOf(c, "request").children[0].children.map(n => n.value), [
    "require:patientId",
    "require:patient.id",
    "require:actor.require.trace.id",
  ]);
});

test("inline repeated requirements retain the existing separator", async () => {
  const c = await compile(source("safety", ["require deterministic_execution require bounded.runtime"]));
  assert.deepEqual(sectionOf(c, "safety").children.map(n => n.value), [
    "require:deterministic_execution.require.bounded.runtime",
  ]);
  const semi = await compile(source("context", ["require actor; require trace.id"]));
  assert.deepEqual(sectionOf(semi, "context").children.map(n => n.value), ["require:actor", "require:trace.id"]);
});

test("malformed requirements are diagnosed and compiler output is withheld", async () => {
  const malformed = [
    "require",
    "require .audit",
    "require audit.",
    "require audit..write",
    "require audit...write",
    "require 123",
    "require audit.2write",
    "require *",
    'require "audit.write"',
    "require audit.write,",
    "require audit + write",
    "require require actor",
    "require actor require",
    "require actor require require trace",
    "require actor. require trace",
    "require actor require .trace",
  ];
  for (const entry of malformed) {
    const variants = [
      source("audit", [entry]),
      source("audit", [entry], true),
      source("request", ["params {", "  " + entry, "}"]),
    ];
    for (const text of variants) {
      const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
      assert.ok(parsed.diagnostics.some(d => d.code === "FUNGI-CONTRACT-022" && d.severity === "error"), entry + ": " + JSON.stringify(parsed.diagnostics));
      const c = await compileSource(text, options);
      assert.equal(c.ok, false, entry);
      assert.equal(c.pipelineVerdict, -1, entry);
      assert.equal(c.gir, null, entry);
      assert.equal(c.girHash, null, entry);
      assert.equal(c.wasm, null, entry);
    }
  }
  const text = source("audit", ["require"]);
  const checked = await checkSource(text, options);
  assert.equal(checked.ok, false);
  assert.equal(checked.gir, null);
  const wasm = await compileSource(text, { ...options, target: "wasm-standalone", watSource: "(module)" });
  assert.equal(wasm.ok, false);
  assert.equal(wasm.wasm, null);
});

test("unused contract sets also refuse malformed requirements", () => {
  const text = ["@version 1", "contract set Unused {", "audit { require audit..write }", "}", ""].join("\n");
  const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
  assert.ok(parsed.diagnostics.some(d => d.code === "FUNGI-CONTRACT-022"));
});

test("documented contract examples retain corrected requirements", async () => {
  const file = path.resolve(root, "../../../../docs/examples/Level-5-Governance/215-contract-set/example.fungi");
  const c = await compile(fs.readFileSync(file, "utf8"));
  const serialized = JSON.stringify(c.gir.flows[0].contractContent);
  assert.ok(serialized.includes("require:audit.write"), serialized);
  assert.ok(serialized.includes("require:validation.before.database.write"), serialized);
  assert.equal(serialized.includes("..."), false);
});

test("requirement limits and hostile token inputs fail closed", () => {
  const empty = normalizeContractRequirement([]);
  assert.equal(empty.verdict, 0);
  assert.equal(empty.exit, -1);
  assert.equal(Object.hasOwn(empty, "value"), false);

  assert.equal(normalizeContractRequirement([word("a".repeat(1024))]).verdict, 1);
  assert.equal(normalizeContractRequirement([word("a".repeat(1025))]).verdict, -1);
  assert.equal(normalizeContractRequirement(Array.from({ length: 256 }, () => word("a"))).verdict, 1);
  assert.equal(normalizeContractRequirement(Array.from({ length: 257 }, () => word("a"))).verdict, -1);
  assert.equal(normalizeContractRequirement(Array.from({ length: 128 }, () => word("a"))).verdict, 1);
  const many = [];
  for (let i = 0; i < 129; i++) {
    if (i > 0) many.push(dot());
    many.push(word("a"));
  }
  assert.equal(many.length, 257);
  assert.equal(normalizeContractRequirement(many).verdict, -1);
  assert.equal(normalizeContractRequirement(many.slice(0, 255)).verdict, 1);

  let reads = 0;
  const accessor = { kind: "identifier" };
  Object.defineProperty(accessor, "value", { enumerable: true, get() { reads++; return "audit"; } });
  for (const input of [
    undefined, null, {}, new Array(1), [accessor], new Proxy([word("a")], {}),
    [new Proxy(word("a"), {})], [word("é")], [word("a.b")], [word("")],
    [{ kind: "string", value: "audit" }], [{ kind: "identifier", value: 1 }],
  ]) {
    const r = normalizeContractRequirement(input);
    assert.equal(r.verdict, -1);
    assert.equal(r.exit, -1);
    assert.equal(Object.hasOwn(r, "value"), false);
  }
  assert.equal(reads, 0);
});

test("tampered policy artifacts are refused by a new parser", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-slice39-"));
  try {
    const copy = path.join(dir, "contract-requirements");
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(copy, sub), { recursive: true });
    const files = ["host/index.mjs", "src/contract_requirements.fungi", "wasm/contract_requirements.wat", "wasm/contract_requirements.wasm"];
    for (const f of files) fs.copyFileSync(path.join(root, f), path.join(copy, f));
    const isolated = await import(pathToFileURL(path.join(copy, "host", "index.mjs")).href);
    assert.equal(isolated.createContractRequirementReader()([word("audit"), dot(), word("write")]).value, "require:audit.write");
    for (const name of files.slice(1)) {
      const original = fs.readFileSync(path.join(copy, name));
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(path.join(copy, name), changed);
      assert.throws(() => isolated.createContractRequirementReader()([word("audit")]), /artifact pin mismatch/);
      fs.writeFileSync(path.join(copy, name), original);
    }
    assert.equal(isolated.normalizeContractRequirement([word("audit")]).verdict, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "contract_requirements.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 56);
  assert.equal(r.behavioral.killed, 56);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
