import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DIRECT_GIR_PROVENANCE_WASM_PIN, loadDirectGirProvenancePolicy, verifyDirectEmission } from "../host/index.mjs";
import { buildDirectGirProvenance } from "../wasm/build-wasm.mjs";
import { compileSource } from "../../core-compiler/host/pipeline.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { emitGIR, emitVerifiedUnoptimizedGIR, analyzeGirLowering } from "../../core-compiler/host/gir.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "direct_gir_provenance.fungi.mutations.json"), "utf8"));
const options = { file: "kernel.fungi", requireVersionHeader: true, governanceMode: "production", target: "gir" };
const show = value => JSON.stringify(value, (_, v) => typeof v === "bigint" ? String(v) : v);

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
test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildDirectGirProvenance();
  const b = await buildDirectGirProvenance();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "direct_gir_provenance.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, DIRECT_GIR_PROVENANCE_WASM_PIN.bytes);
  assert.equal(sha256(bytes), DIRECT_GIR_PROVENANCE_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const ex = loadDirectGirProvenancePolicy();
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

const parse = text => parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
const body = text => source().replace("return left", text);
const provenance = { code: "FUNGI-GIR-PROVENANCE" };

test("unchanged parsed programs emit GIR, including programs with warnings", async () => {
  for (const text of [source(), body("return left - 1"), source().replaceAll("\n", "\r\n")]) {
    const parsed = parse(text);
    assert.ok(emitVerifiedUnoptimizedGIR(parsed.ast, parsed.flows, []).gir);
    const rebuilt = JSON.parse(JSON.stringify(parsed.ast));
    assert.ok(emitVerifiedUnoptimizedGIR(rebuilt, structuredClone(parsed.flows), [], {
      source: text, file: "kernel.fungi", requireVersionHeader: true,
    }).gir);
    await compile(text);
  }
});

test("rebuilt ASTs without source provenance are refused", () => {
  const parsed = parse(source());
  for (const ast of [
    { ...parsed.ast },
    structuredClone(parsed.ast),
    JSON.parse(JSON.stringify(parsed.ast)),
    { kind: "program", children: [] },
  ]) {
    assert.throws(() => emitGIR(ast, parsed.flows, []), provenance);
  }
  const bad = parse(body("let = 1\nreturn left"));
  const { parseErrors, ...stripped } = bad.ast;
  assert.ok(parseErrors.length > 0);
  assert.throws(() => emitGIR(stripped, bad.flows, []), provenance);
  assert.throws(() => emitGIR(stripped, bad.flows, [], {
    source: body("let = 1\nreturn left"), file: "kernel.fungi", requireVersionHeader: true,
  }), { code: "FUNGI-PARSE-001" });
});

test("modified ASTs and flows are refused", () => {
  const parsed = parse(source());
  parsed.ast.children[0].value = "changed";
  assert.throws(() => emitGIR(parsed.ast, parsed.flows, []), provenance);

  const second = parse(source());
  const flows = structuredClone(second.flows);
  flows[0].declaredEffects = ["network.outbound"];
  assert.throws(() => emitGIR(second.ast, flows, []), provenance);
  assert.throws(() => emitGIR(second.ast, [], []), provenance);

  const cyclic = parse(source());
  cyclic.ast.children.push(cyclic.ast);
  assert.throws(() => verifyDirectEmission(cyclic.ast, cyclic.flows, {}, parseProgram), provenance);
});

test("accessors, hidden properties and non-finite values are refused", () => {
  const mutations = [
    ast => { const value = ast.children[0].value; Object.defineProperty(ast.children[0], "value", { get() { return value; }, enumerable: true, configurable: true }); },
    ast => { Object.defineProperty(ast, "hidden", { value: 1, enumerable: false }); },
    ast => { ast[Symbol("extra")] = 1; },
    ast => { ast.children.extra = 1; },
    ast => { ast.extra = NaN; },
  ];
  for (const mutate of mutations) {
    const parsed = parse(source());
    mutate(parsed.ast);
    assert.throws(() => verifyDirectEmission(parsed.ast, parsed.flows, {}, parseProgram), provenance);
  }
});

test("lowering analysis returns only a summary and never GIR", () => {
  const parsed = parse(source());
  assert.deepEqual(analyzeGirLowering(parsed.ast, parsed.flows), { diagnostics: [], flowCount: 1 });
  const bad = parse(body("let = 1\nreturn left"));
  assert.throws(() => analyzeGirLowering(bad.ast, bad.flows), { code: "FUNGI-PARSE-001" });
});

test("supplied source must match the AST and flows", () => {
  const parsed = parse(source());
  const rebuilt = { ...parsed.ast };
  for (const opts of [
    { source: body("return left - 1"), file: "kernel.fungi", requireVersionHeader: true },
    { source: 1 },
    { source: source(), file: "other.fungi", requireVersionHeader: true },
  ]) {
    assert.throws(() => emitGIR(rebuilt, parsed.flows, [], opts), provenance);
    assert.throws(() => emitGIR(parsed.ast, parsed.flows, [], opts), provenance);
  }
});

test("direct emission applies syntax-safety and range checks", async () => {
  const files = [
    ["docs/examples/golden/008-while-bool-guard.fungi", "FUNGI-BINDING-004"],
  ];
  for (const [file, code] of files) {
    const text = fs.readFileSync(path.resolve(root, "../../../..", file), "utf8");
    const parsed = parseProgram(text, file, { requireVersionHeader: false });
    assert.deepEqual(parsed.diagnostics.filter(d => d.severity === "error"), [], file);
    assert.throws(() => emitGIR(parsed.ast, parsed.flows, []), { code }, file);
    withheld(await compileSource(text, { ...options, file, requireVersionHeader: false }), file);
  }
  const varSource = ["@version 1", "pure flow kernel(left: Int) -> Int {", " var x = 1", " return left", "}", ""].join("\n");
  const varParsed = parse(varSource);
  assert.deepEqual(varParsed.diagnostics.filter(d => d.severity === "error"), []);
  assert.throws(() => emitGIR(varParsed.ast, varParsed.flows, []), { code: "FUNGI-SYNTAX-001" });
  withheld(await compileSource(varSource, options), varSource);
  const overflow = parse(body("return 2147483647 + 1"));
  assert.throws(() => emitGIR(overflow.ast, overflow.flows, []), { code: "FUNGI-INT-OVF-001" });
  const unknown = body("return left - 1");
  const parsed = parse(unknown);
  assert.ok(emitVerifiedUnoptimizedGIR(parsed.ast, parsed.flows, []).gir);
  assert.throws(() => emitGIR(parsed.ast, parsed.flows, [], { strictUnknownAsError: true }), { code: "FUNGI-INT-OVF-002" });
  withheld(await compileSource(unknown, { ...options, strictUnknownAsError: true }), unknown);
});

test("reader and loader refuse malformed input and tampered artifacts", async () => {
  assert.throws(() => verifyDirectEmission({ kind: "program", children: [] }, [], {}, () => { throw new Error("unexpected reparse"); }), { code: "FUNGI-GIR-PROVENANCE" });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-direct-gir-provenance-"));
  const links = [];
  try {
    for (const name of ["diagnostic-emission-gate", "core-compiler", "core-helpers", "immutable-binding-integrity", "verified-import-resolution", "plugin-capability-grants", "method-call-abi", "post-opt-gir-validator", "incremental-compile"]) {
      const link = path.join(dir, name);
      fs.symlinkSync(path.resolve(root, "..", name), link, process.platform === "win32" ? "junction" : "dir");
      links.push(link);
    }
    const copy = path.join(dir, "direct-gir-provenance");
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(copy, sub), { recursive: true });
    const files = ["host/index.mjs", "host/effects.mjs", "host/return-types.mjs", "src/direct_gir_provenance.fungi", "wasm/direct_gir_provenance.wat", "wasm/direct_gir_provenance.wasm"];
    for (const f of files) fs.copyFileSync(path.join(root, f), path.join(copy, f));
    const isolated = await import(pathToFileURL(path.join(copy, "host", "index.mjs")).href);
    for (const name of files.slice(3)) {
      const original = fs.readFileSync(path.join(copy, name));
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(path.join(copy, name), changed);
      assert.throws(() => isolated.loadDirectGirProvenancePolicy(), /artifact pin mismatch/);
      fs.writeFileSync(path.join(copy, name), original);
    }
  } finally {
    for (const link of links) fs.unlinkSync(link);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "direct_gir_provenance.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 53);
  assert.equal(r.behavioral.killed, 53);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
