import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DIAGNOSTIC_EMISSION_GATE_WASM_PIN, loadDiagnosticEmissionGatePolicy, diagnosticEmissionK3 } from "../host/index.mjs";
import { buildDiagnosticEmissionGate } from "../wasm/build-wasm.mjs";
import { compileSource, checkSource, runCompilerPipeline } from "../../core-compiler/host/pipeline.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { emitGIR, emitVerifiedUnoptimizedGIR } from "../../core-compiler/host/gir.mjs";
import { checkGirKernelExtract, verifyGirKernelExtractCertificate } from "../../gir-kernel-extract/host/index.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "diagnostic_emission_gate.fungi.mutations.json"), "utf8"));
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
async function refuses(text) {
  const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
  assert.ok(parsed.diagnostics.some(d => d.code === "FUNGI-CONTRACT-034" && d.severity === "error"), text + "\n" + show(parsed.diagnostics));
  withheld(await compileSource(text, options), text);
  assert.throws(() => emitGIR(parsed.ast, parsed.flows ?? [], []), error => error.code === "FUNGI-CONTRACT-034" || error.code === "FUNGI-CONTRACT-029", text);
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildDiagnosticEmissionGate();
  const b = await buildDiagnosticEmissionGate();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "diagnostic_emission_gate.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, DIAGNOSTIC_EMISSION_GATE_WASM_PIN.bytes);
  assert.equal(sha256(bytes), DIAGNOSTIC_EMISSION_GATE_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const ex = loadDiagnosticEmissionGatePolicy();
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

const watSource = fs.readFileSync(path.join(root, "wasm", "diagnostic_emission_gate.wat"), "utf8");
const wasmBytes = new Uint8Array(fs.readFileSync(path.join(root, "wasm", "diagnostic_emission_gate.wasm")));
const paths = [
  options,
  { ...options, target: "check-only" },
  { ...options, target: "wasm-standalone", watSource },
  { ...options, target: "wasm-standalone", wasmBytes },
  { ...options, target: "interpreter" },
];
const body = text => source().replace("return left", text);

test("error diagnostics withhold GIR and WASM on every compilation path", async () => {
  const cases = [
    ["FUNGI-PARSE-001", body("let = 1\nreturn left")],
    ["FUNGI-PARSE-003", body('let x = "abc\nreturn left')],
    ["FUNGI-SYNTAX-015", source().replace("@version 1\n", "")],
    ["FUNGI-SYNTAX-014", source().replace("@version 1", "@version 99")],
    ["FUNGI-SYNTAX-005", source("", undefined, "", "fn helper() { return 1 }")],
    ["FUNGI-SYNTAX-006", source("", undefined, "", "let globalValue = 1")],
    ["FUNGI-INT-OVF-001", body("return 2147483647 + 1")],
    ["FUNGI-INT-OVF-002", body("return left - 1")],
  ];
  for (const [code, text] of cases) {
    for (const pathOptions of paths) {
      const opts = { ...pathOptions, strictUnknownAsError: code === "FUNGI-INT-OVF-002" };
      for (const run of [compileSource, checkSource, runCompilerPipeline]) {
        const c = await run(text, opts);
        const label = code + " " + opts.target + "\n" + text + "\n" + show(c.diagnostics);
        assert.ok(c.diagnostics.some(d => d.code === code && d.severity === "error"), label);
        withheld(c, label);
        assert.equal(c.wasmHash, null, label);
        assert.equal(c.wasmValidated, false, label);
      }
    }
    if (code !== "FUNGI-INT-OVF-001" && code !== "FUNGI-INT-OVF-002") {
      const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
      assert.ok(parsed.ast.parseErrors.length > 0, text);
      for (const ast of [parsed.ast, { ...parsed.ast }, JSON.parse(JSON.stringify(parsed.ast))]) {
        assert.throws(() => emitGIR(ast, parsed.flows ?? [], []), error => error.code === parsed.ast.parseErrors[0].code, text);
      }
    }
  }
});

test("repository examples with error diagnostics withhold output", async () => {
  const files = [
    "docs/examples/golden/008-while-bool-guard.fungi",
    "docs/examples/Level-2-Types/070-auto-invalid/example.fungi",
    "docs/examples/Level-3-Effects/112-local-fn-cannot-declare-effects/example.fungi",
    "docs/examples/Level-1-Basics/020-invalid-fn-top-level/example.fungi",
    "docs/examples/Level-1-Basics/022-no-toplevel-let/example.fungi",
    "docs/examples/Level-1-Basics/Proposed-024-vault-global-basic/example.fungi",
  ];
  for (const file of files) {
    const text = fs.readFileSync(path.resolve(root, "../../../..", file), "utf8");
    const c = await compileSource(text, { ...options, file, requireVersionHeader: false, target: "wasm-standalone", wasmBytes });
    assert.ok(c.diagnostics.some(d => d.severity === "error"), file);
    withheld(c, file);
  }
});

test("warnings and valid programs still emit GIR and WASM", async () => {
  for (const text of [source(), body("return left - 1")]) {
    for (const opts of paths.slice(2, 4)) {
      const c = await compileSource(text, opts);
      assert.equal(c.ok, true, show(c.diagnostics));
      assert.ok(c.gir);
      assert.ok(c.wasm);
      assert.equal(Object.hasOwn(c.ast, "parseErrors"), false);
      if (text.includes("left - 1")) {
        assert.deepEqual(c.diagnostics.map(d => [d.code, d.severity]), [["FUNGI-INT-OVF-002", "warning"]]);
      }
    }
  }
  const parsed = parseProgram(body("return left - 1"), "kernel.fungi", { requireVersionHeader: true });
  assert.ok(emitVerifiedUnoptimizedGIR(parsed.ast, parsed.flows, []).gir);
});

test("rejected governance and malformed AST markers withhold output", async () => {
  const c = await compileSource(source(), {
    ...paths[3],
    governanceMode: { projectDefault: "full", flowRequest: "lean" },
  });
  assert.equal(c.governanceMode.optDownRejected, true, show(c.governanceMode));
  withheld(c, "governance opt-down");

  const parsed = parseProgram(source(), "kernel.fungi", { requireVersionHeader: true });
  for (const marker of [[], null, "invalid"]) {
    assert.throws(() => emitGIR({ ...parsed.ast, parseErrors: marker }, parsed.flows, []), error => error.code === "FUNGI-PARSE-001");
  }
});

test("diagnostic gate admits only warnings and informational diagnostics", () => {
  assert.equal(diagnosticEmissionK3([]), 1);
  assert.equal(diagnosticEmissionK3([{ severity: "warning" }, { severity: "info" }]), 1);
  for (const d of [
    { severity: "error" }, { severity: "fatal" }, { severity: "ERROR" },
    { severity: "" }, {}, null, "warning",
  ]) {
    assert.equal(diagnosticEmissionK3([{ severity: "warning" }, d]), -1, show(d));
    assert.equal(diagnosticEmissionK3([d, { severity: "info" }]), -1, show(d));
  }
  assert.equal(diagnosticEmissionK3(new Array(1)), -1);
});

test("invalid WASM, imported WASM and unsupported targets withhold output", async () => {
  const imported = new Uint8Array([0,97,115,109,1,0,0,0, 1,4,1,96,0,0, 2,7,1,1,109,1,102,0,0]);
  assert.equal(WebAssembly.validate(imported), true);
  for (const extra of [
    { target: "wasm-standalone", wasmBytes: imported },
    { target: "wasm-standalone", wasmBytes: new Uint8Array([1, 2, 3]) },
    { target: "wasm-standalone" },
    { target: "unknown" },
  ]) {
    const c = await compileSource(source(), { ...options, ...extra });
    assert.equal(c.ok, false);
    assert.equal(c.gir, null);
    assert.equal(c.girHash, null);
    assert.equal(c.wasm, null);
    assert.equal(c.wasmHash, null);
  }
});

test("kernel extraction refuses programs with parse errors", async () => {
  const authorize = () => 1;
  const problem = text => ({
    source: text, flow: "kernel", length: 3, storage: "transient", publicData: 1,
    generation: 7, currentGeneration: 7, byteBudget: 81920,
  });
  const base = source("", 'intent = "Compute a value."');
  const good = await checkGirKernelExtract({ problem: problem(base), authorize });
  assert.equal(good.verdict, 1, show(good));
  const { advisory, ...certificate } = structuredClone(good.report);
  assert.equal(advisory, 1);
  const p = problem(base.replace("return left", "let = 1\nreturn left"));
  const r = await checkGirKernelExtract({ problem: p, authorize });
  assert.notEqual(r.verdict, 1);
  assert.equal(r.exit, -1);
  assert.equal(Object.hasOwn(r, "report"), false);
  const v = await verifyGirKernelExtractCertificate({ problem: p, certificate, authorize });
  assert.notEqual(v.verdict, 1);
  assert.equal(v.exit, -1);
});

test("reader and loader refuse malformed input and tampered artifacts", async () => {
  assert.equal(diagnosticEmissionK3(null), -1);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-diagnostic-emission-gate-"));
  try {
    const copy = path.join(dir, "diagnostic-emission-gate");
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(copy, sub), { recursive: true });
    const files = ["host/index.mjs", "src/diagnostic_emission_gate.fungi", "wasm/diagnostic_emission_gate.wat", "wasm/diagnostic_emission_gate.wasm"];
    for (const f of files) fs.copyFileSync(path.join(root, f), path.join(copy, f));
    const isolated = await import(pathToFileURL(path.join(copy, "host", "index.mjs")).href);
    for (const name of files.slice(1)) {
      const original = fs.readFileSync(path.join(copy, name));
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(path.join(copy, name), changed);
      assert.throws(() => isolated.loadDiagnosticEmissionGatePolicy(), /artifact pin mismatch/);
      fs.writeFileSync(path.join(copy, name), original);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "diagnostic_emission_gate.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 8);
  assert.equal(r.behavioral.killed, 8);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
