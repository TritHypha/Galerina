import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  GIR_CONTRACT_CONTENT_SCHEMA, GIR_CONTRACT_CONTENT_WASM_PIN,
  createGirContractContentReader, createGirContractContentUpgradeCheck, verifyGirV2ContractContent,
} from "../host/index.mjs";
import { buildGirContractContent } from "../wasm/build-wasm.mjs";
import { compileSource } from "../../core-compiler/host/pipeline.mjs";
import { emitGIR } from "../../core-compiler/host/gir.mjs";
import { upgradeGirV1ToV2, downgradeGirV2ToV1, computeGIRV2Hash } from "../../core-compiler/host/gir-v2.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "gir_contract_content.fungi.mutations.json"), "utf8"));
const options = { file: "kernel.fungi", requireVersionHeader: true, governanceMode: "production", target: "gir" };

function flow(entries = [], name = "kernel", header = "contract") {
  return [
    "pure flow " + name + "(left: Int) -> Int",
    header + " {",
    '  intent { "Compute a value." }',
    "  effects {}",
    ...entries.map(e => "  " + e),
    "}", "{", "  return left", "}", "",
  ].join("\n");
}
function set(name, rule = "deny network.read") {
  return ["contract set " + name + " {", "rules {", "  " + rule, "}", "audit {", "  require audit.write", "}", "}", ""].join("\n");
}
const text = (...parts) => ["@version 1", "", ...parts].join("\n");
async function compile(source) {
  const c = await compileSource(source, options);
  assert.equal(c.ok, true, JSON.stringify(c.diagnostics));
  return c;
}
function evidence(c, name = "kernel") {
  const v2 = upgradeGirV1ToV2(c.gir);
  return {
    program: c.ast,
    flowNode: c.ast.children.find(n => n.kind === "pureFlowDecl" && n.value === name),
    gir: { schemaVersion: v2.schemaVersion, flows: JSON.parse(JSON.stringify(v2.flows)) },
  };
}
function verdict(r, expected) {
  assert.equal(r.verdict, expected, JSON.stringify(r));
  assert.equal(r.exit, expected === 1 ? 1 : -1);
  assert.equal(r.runtimeGuard, "retain");
  assert.equal(Object.hasOwn(r, "contractContent"), expected === 1);
}
function strip(node) {
  const out = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === "location") continue;
    out[key] = key === "children" ? value.map(strip) : value;
  }
  return out;
}
const id = (value, children = []) => ({ kind: "identifier", value, children });
function fixture(entries = [id("privacy:block", [id("decl:secret")])]) {
  const f = { kind: "pureFlowDecl", value: "kernel", children: [{ kind: "contractDecl", children: entries }] };
  return { kind: "program", children: [f] };
}
function readFixture(program) {
  return createGirContractContentReader(program)(program.children[0], "kernel");
}
const sample = () => text(
  flow(["privacy { secret }", "limits {", "  maxFuel 100", "}", "use First", "use Second"]),
  set("First"),
  set("Second", "deny filesystem.read"),
);

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildGirContractContent();
  const b = await buildGirContractContent();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "gir_contract_content.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, GIR_CONTRACT_CONTENT_WASM_PIN.bytes);
  assert.equal(sha256(bytes), GIR_CONTRACT_CONTENT_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "gir_contract_content.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("direct and inherited contract content survives GIR v2 upgrade and downgrade", async () => {
  const c = await compile(sample());
  const e = evidence(c);
  const content = c.gir.flows[0].contractContent;
  assert.equal(content.schema, GIR_CONTRACT_CONTENT_SCHEMA);
  assert.equal(content.flow, "kernel");
  assert.deepEqual(content.direct, e.flowNode.children.filter(n => n.kind === "contractDecl").map(strip));
  assert.deepEqual(content.inherited.map(s => s.name), ["First", "Second"]);
  for (const inherited of content.inherited) {
    const declaration = c.ast.children.find(n => n.kind === "contractSetDecl" && n.value === inherited.name);
    assert.deepEqual(inherited.contractSet, strip(declaration));
  }
  assert.deepEqual(e.gir.flows[0].contractContent, content);
  assert.deepEqual(downgradeGirV2ToV1(upgradeGirV1ToV2(c.gir)).flows[0].contractContent, content);
  assert.deepEqual(c.gir.flows[0].effects.declared, []);
  assert.equal(Object.isFrozen(content), true);
  assert.equal(Object.isFrozen(content.direct[0].children), true);
  const r = verifyGirV2ContractContent(e);
  verdict(r, 1);
  assert.deepEqual(r.contractContent, content);
  assert.equal(JSON.stringify(content).includes('"location"'), false);
});

test("direct-only contracts preserve conformance bindings and type structures", async () => {
  const guard = fs.readFileSync(path.resolve(root, "../../../../examples/foundations/guard-domain-ceiling.fungi"), "utf8");
  const { parseProgram } = await import("../../core-compiler/host/parser.mjs");
  const parsed = parseProgram(guard, "guard.fungi");
  const reader = createGirContractContentReader(parsed.ast);
  const found = [];
  const walk = n => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n.children) && n.children.some(c => c.kind === "contractDecl" && c.conformsTo !== undefined)) {
      found.push(reader(n, n.value));
    }
    for (const c of n.children ?? []) walk(c);
  };
  walk(parsed.ast);
  assert.ok(found.some(c => c.direct.some(d => d.conformsTo === "PaymentServiceGuard")));

  const c = await compile(text(flow(["types {", "  type X = Result<Int, String>", "}", "privacy { secret }"])));
  const e = evidence(c);
  const types = c.gir.flows[0].contractContent.direct[0].children.find(n => n.value === "types:block");
  assert.deepEqual(types.children[0].children[0].typeStructure, {
    kind: "type", name: "Result", generic: true,
    args: [
      { kind: "type", name: "Int", generic: false, args: [] },
      { kind: "type", name: "String", generic: false, args: [] },
    ],
  });
  assert.deepEqual(c.gir.flows[0].contractContent.inherited, []);
  verdict(verifyGirV2ContractContent(e), 1);
});

test("inherited type structures are preserved", async () => {
  const c = await compile(text(
    ["contract set Shared {", "types {", "  type X = Int", "}", "}", ""].join("\n"),
    flow(["use Shared"]),
  ));
  const e = evidence(c);
  const section = e.gir.flows[0].contractContent.inherited[0].contractSet.children[0];
  assert.equal(section.children[0].children[0].typeStructure.name, "Int");
  verdict(verifyGirV2ContractContent(e), 1);
  delete section.children[0].children[0].typeStructure;
  verdict(verifyGirV2ContractContent(e), -1);
});

test("content changes affect the canonical hash even when summary flags stay the same", async () => {
  const a = await compile(text(set("Shared", "deny network.read"), flow(["use Shared"])));
  const b = await compile(text(set("Shared", "deny network.write"), flow(["use Shared"])));
  assert.deepEqual(a.gir.flows[0].contract, b.gir.flows[0].contract);
  const av = upgradeGirV1ToV2(a.gir);
  const bv = upgradeGirV1ToV2(b.gir);
  assert.notEqual(computeGIRV2Hash(av), computeGIRV2Hash(bv));
  const e = evidence(a);
  e.gir.flows[0].contractContent = evidence(b).gir.flows[0].contractContent;
  verdict(verifyGirV2ContractContent(e), -1);
});

test("source locations do not affect canonical contract content", async () => {
  const a = await compile(sample());
  const b = await compile(sample().replace("@version 1", "@version 1\n\n"));
  assert.deepEqual(a.gir.flows[0].contractContent, b.gir.flows[0].contractContent);
  const e = evidence(a);
  const content = e.gir.flows[0].contractContent;
  e.gir.flows[0].contractContent = Object.fromEntries(Object.entries(content).reverse());
  verdict(verifyGirV2ContractContent(e), 1);
  e.gir.flows[0].contractContent.direct[0].location = { line: 1 };
  verdict(verifyGirV2ContractContent(e), -1);
});

test("altered, removed and reordered content is denied", async () => {
  const c = await compile(sample());
  const mutations = [
    x => { x.direct[0].children[0].value = "Changed intent."; },
    x => { x.direct[0].children.splice(2, 1); },
    x => { x.direct.push({ kind: "contractDecl", children: [] }); },
    x => { x.inherited.pop(); },
    x => { x.inherited.reverse(); },
    x => { x.inherited[0].name = "Second"; },
    x => { x.inherited[0].contractSet.children[0].children[0].value = "decl:allow network.read"; },
    x => { x.flow = "other"; },
    x => { x.schema = "fungi.gir.contract-content.v0"; },
    x => { x.extra = true; },
    x => { delete x.direct; },
  ];
  for (const mutate of mutations) {
    const e = evidence(c);
    mutate(e.gir.flows[0].contractContent);
    verdict(verifyGirV2ContractContent(e), -1);
  }
  for (const source of [sample(), text(flow(["privacy { secret }"]))]) {
    const e = evidence(await compile(source));
    e.gir.flows[0].contract.hasPrivacy = false;
    verdict(verifyGirV2ContractContent(e), -1);
  }
});

test("missing evidence is unknown and denial dominates unknown", async () => {
  const c = await compile(sample());
  let e = evidence(c);
  verdict(verifyGirV2ContractContent({ ...e, gir: undefined }), 0);
  e = evidence(c);
  e.gir.flows = [];
  verdict(verifyGirV2ContractContent(e), 0);
  e = evidence(c);
  delete e.gir.flows[0].contractContent;
  verdict(verifyGirV2ContractContent(e), 0);
  e.gir.flows[0].contract.hasPrivacy = false;
  verdict(verifyGirV2ContractContent(e), -1);
  e = evidence(c);
  delete e.gir.flows[0].contract;
  verdict(verifyGirV2ContractContent(e), 0);
  const legacy = structuredClone({ ...c.gir, flows: JSON.parse(JSON.stringify(c.gir.flows)) });
  delete legacy.flows[0].contractContent;
  assert.equal(Object.hasOwn(upgradeGirV1ToV2(legacy).flows[0], "contractContent"), false);
  const noContract = { kind: "pureFlowDecl", value: "kernel", children: [] };
  verdict(verifyGirV2ContractContent({ program: { kind: "program", children: [noContract] }, flowNode: noContract }), 0);
});

test("wrong versions, foreign flows and duplicate flows are denied", async () => {
  const c = await compile(sample());
  let e = evidence(c);
  verdict(verifyGirV2ContractContent({ ...e, gir: c.gir }), -1);
  verdict(verifyGirV2ContractContent({ ...e, flowNode: structuredClone(e.flowNode) }), -1);
  verdict(verifyGirV2ContractContent({ ...e, extra: true }), -1);
  verdict(verifyGirV2ContractContent(undefined), -1);
  e.gir.flows.push(structuredClone(e.gir.flows[0]));
  verdict(verifyGirV2ContractContent(e), -1);
  e = evidence(c);
  const duplicate = structuredClone(e.flowNode);
  verdict(verifyGirV2ContractContent({
    ...e, program: { kind: "program", children: [...e.program.children, duplicate] },
  }), -1);
});

test("accessors, proxies and unsafe fields are refused without reading accessors", async () => {
  const c = await compile(sample());
  let reads = 0;
  const e = evidence(c);
  Object.defineProperty(e.gir.flows[0], "contractContent", { enumerable: true, get() { reads++; return {}; } });
  verdict(verifyGirV2ContractContent(e), -1);
  verdict(verifyGirV2ContractContent(new Proxy(evidence(c), {})), -1);

  const accessor = { kind: "identifier", children: [] };
  Object.defineProperty(accessor, "value", { enumerable: true, get() { reads++; return "secret"; } });
  const cyclic = { kind: "identifier", value: "cycle", children: [] };
  cyclic.children.push(cyclic);
  const bad = [
    accessor,
    new Proxy(id("x"), {}),
    cyclic,
    id("x", new Array(1)),
    { kind: "identifier", value: 1n },
    { kind: "identifier", extra: Number.NaN },
    { kind: "identifier", extra: -0 },
    { kind: "identifier", extra: null },
    JSON.parse('{"kind":"identifier","__proto__":{"polluted":true}}'),
    { kind: "identifier", toJSON() { return {}; } },
    { kind: "identifier", [Symbol("hidden")]: "x" },
  ];
  for (const entry of bad) assert.throws(() => readFixture(fixture([entry])), { code: "FUNGI-GIR-CONTRACT-CONTENT" });
  assert.equal(reads, 0);
});

test("invalid inherited references and content limits fail closed", () => {
  for (const entries of [[id("use:Missing")], [id("use")], [id("use:Shared", [id("extra")])]]) {
    assert.throws(() => readFixture(fixture(entries)), { code: "FUNGI-GIR-CONTRACT-CONTENT" });
  }
  const program = fixture([id("use:Shared")]);
  program.children.push({ kind: "contractSetDecl", value: "Shared", children: [id("rules:block", [id("use:Other")])] });
  assert.throws(() => readFixture(program), /nested contract sets/);

  assert.throws(() => readFixture(fixture([id("x".repeat(65536))])), /limit exceeded/);
  assert.throws(() => readFixture(fixture(Array.from({ length: 4096 }, () => id("x")))), /limit exceeded/);
  let deep = id("end");
  for (let i = 0; i < 65; i++) deep = id("nested", [deep]);
  assert.throws(() => readFixture(fixture([deep])), /limit exceeded/);
});

test("compiler pipeline withholds output when contract content cannot be recorded", async () => {
  const source = text(flow(["intent {", '  "' + "a".repeat(65536) + '"', "}"]));
  const c = await compileSource(source, options);
  assert.equal(c.ok, false);
  assert.equal(c.gir, null);
  assert.equal(c.wasm, null);
  assert.ok(c.diagnostics.some(d => d.code === "FUNGI-GIR-CONTRACT-CONTENT" && d.severity === "error"), JSON.stringify(c.diagnostics).slice(0, 2000));

  const program = fixture([id("x".repeat(65536))]);
  assert.throws(() => emitGIR(program, [{ name: "kernel", qualifier: "pure", declaredEffects: [] }], []), {
    code: "FUNGI-GIR-CONTRACT-CONTENT",
  });
});

test("upgrade refuses lost, changed or misbound contract content", async () => {
  const c = await compile(sample());
  const before = JSON.parse(JSON.stringify(c.gir.flows[0]));
  const check = createGirContractContentUpgradeCheck();
  assert.doesNotThrow(() => check(before, structuredClone(before)));
  const lost = structuredClone(before);
  delete lost.contractContent;
  assert.throws(() => check(before, lost), /lost during upgrade/);
  const changed = structuredClone(before);
  changed.contractContent.inherited.pop();
  assert.throws(() => check(before, changed), /changed during upgrade/);
  const misbound = structuredClone(before);
  misbound.name = "other";
  assert.throws(() => check(before, misbound), /flow mismatch/);
  const invalid = JSON.parse(JSON.stringify(c.gir));
  invalid.flows[0].contractContent.flow = "other";
  assert.throws(() => upgradeGirV1ToV2(invalid), /flow mismatch/);
});

test("tampered policy artifacts are refused on every load", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-slice38-"));
  try {
    const copy = path.join(dir, "gir-contract-content");
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(copy, sub), { recursive: true });
    for (const dep of ["gir-contract-metadata", "gir-contract-sets", "request-parameters"]) {
      fs.cpSync(path.resolve(root, "..", dep), path.join(dir, dep), { recursive: true });
    }
    const files = ["host/index.mjs", "src/gir_contract_content.fungi", "wasm/gir_contract_content.wat", "wasm/gir_contract_content.wasm"];
    for (const f of files) fs.copyFileSync(path.join(root, f), path.join(copy, f));
    const isolated = await import(pathToFileURL(path.join(copy, "host", "index.mjs")).href);
    const e = evidence(await compile(sample()));
    verdict(isolated.verifyGirV2ContractContent(e), 1);
    for (const name of files.slice(1)) {
      const original = fs.readFileSync(path.join(copy, name));
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(path.join(copy, name), changed);
      assert.throws(() => isolated.createGirContractContentReader(e.program)(e.flowNode, "kernel"), /artifact pin mismatch/);
      verdict(isolated.verifyGirV2ContractContent(e), -1);
      fs.writeFileSync(path.join(copy, name), original);
    }
    verdict(isolated.verifyGirV2ContractContent(e), 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "gir_contract_content.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 54);
  assert.equal(r.behavioral.killed, 54);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
