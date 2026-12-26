import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { POLICY_DECLARATION_INTEGRITY_WASM_PIN, loadPolicyDeclarationIntegrityPolicy, readPolicyDeclaration } from "../host/index.mjs";
import { buildPolicyDeclarationIntegrity } from "../wasm/build-wasm.mjs";
import { compileSource, checkSource } from "../../core-compiler/host/pipeline.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { emitGIR, computeGIRHash, validateGirProgramInvariantsK3 } from "../../core-compiler/host/gir.mjs";
import { upgradeGirV1ToV2, downgradeGirV2ToV1, computeGIRV2Hash, validateGirV2ProgramInvariantsK3 } from "../../core-compiler/host/gir-v2.mjs";
import { checkGirKernelExtract, verifyGirKernelExtractCertificate } from "../../gir-kernel-extract/host/index.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "policy_declaration_integrity.fungi.mutations.json"), "utf8"));
const options = { file: "kernel.fungi", requireVersionHeader: true, governanceMode: "production", target: "gir" };
const show = value => JSON.stringify(value, (_, v) => typeof v === "bigint" ? String(v) : v);
const marker = () => ({ kind: "identifier", value: "unsupported:policy-declaration-integrity" });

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
  const a = await buildPolicyDeclarationIntegrity();
  const b = await buildPolicyDeclarationIntegrity();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "policy_declaration_integrity.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, POLICY_DECLARATION_INTEGRITY_WASM_PIN.bytes);
  assert.equal(sha256(bytes), POLICY_DECLARATION_INTEGRITY_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const ex = loadPolicyDeclarationIntegrityPolicy();
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

const top = prefix => source("", undefined, "", prefix);
const strip = value => JSON.parse(JSON.stringify(value, (k, v) => k === "location" ? undefined : v));

const inline = (text, declaration) => {
  const at = text.lastIndexOf("{\nreturn left\n}");
  assert.ok(at >= 0);
  return text.slice(0, at) + declaration + "\n" + text.slice(at);
};

test("module and inline policies preserve documented content in GIR v1 and v2", async () => {
  const body = [
    'purpose "data-processing"',
    'lawfulBasis "legitimate_interest"',
    "retentionDays 30",
    'allow protected Email to "patient"',
    "allow Payment",
    "deny Result<RawCard, Error>",
    "require payment.write",
    "parent_policy: ParentPolicy",
    "permitted_effects { database.write, audit.write }",
    'permitted_capabilities { SystemCapability.X("a", 2) }',
    "enforced_limits { max_memory_ceiling: 16MB, max_compute_budget: 5_000 }",
    "emergency {",
    "  on invariant_failure { deny network.outbound  quarantine }",
    "}",
  ].join("\n");
  const modulePolicy = "policy Named {\n" + body + "\n}";
  const inlinePolicy = 'policy { purpose "inline"; retentionDays 0 }';
  const text = inline(top(modulePolicy), inlinePolicy);
  const c = await compile(text);
  assert.equal(c.gir.policyDeclarations.length, 1);
  const stored = c.gir.policyDeclarations[0];
  assert.equal(stored.value, "Named");
  assert.deepEqual(stored.children.map(e => e.value), [
    "purpose", "lawfulBasis", "retentionDays", "allow", "allow", "deny", "require",
    "parent_policy", "permitted_effects", "permitted_capabilities", "enforced_limits", "emergency",
  ]);
  assert.equal(stored.children[1].arguments, '"legitimate_interest"');
  assert.equal(stored.children[2].arguments, "30");
  assert.equal(stored.children[3].arguments, 'protected Email to "patient"');
  assert.deepEqual(stored.children[8].children.map(e => e.value), ["database.write", "audit.write"]);
  assert.deepEqual(stored.children[10].children, [
    { kind: "policyEntry", value: "max_memory_ceiling", arguments: "16MB" },
    { kind: "policyEntry", value: "max_compute_budget", arguments: "5_000" },
  ]);
  assert.deepEqual(stored.children[11].children, [{
    kind: "policyEntry", value: "on invariant_failure", children: [
      { kind: "policyEntry", value: "deny", arguments: "network.outbound" },
      { kind: "policyEntry", value: "quarantine" },
    ],
  }]);
  assert.deepEqual(stored, strip(c.ast.children.find(n => n.kind === "policyDecl")));
  assert.deepEqual(c.gir.flows[0].policies[0].children, [
    { kind: "policyEntry", value: "purpose", arguments: '"inline"' },
    { kind: "policyEntry", value: "retentionDays", arguments: "0" },
  ]);
  assert.equal(validateGirProgramInvariantsK3(c.gir), 1);
  const v2 = upgradeGirV1ToV2(c.gir);
  assert.equal(validateGirV2ProgramInvariantsK3(v2), 1);
  assert.deepEqual(v2.policyDeclarations, c.gir.policyDeclarations);
  assert.deepEqual(v2.flows[0].policies, c.gir.flows[0].policies);
  assert.equal(computeGIRHash(downgradeGirV2ToV1(v2)), computeGIRHash(c.gir));
  for (const changedText of [text.replace("retentionDays 30", "retentionDays 31"), text.replace("retentionDays 0", "retentionDays 1")]) {
    const changed = await compile(changedText);
    assert.notEqual(computeGIRHash(changed.gir), computeGIRHash(c.gir));
    assert.notEqual(computeGIRV2Hash(upgradeGirV1ToV2(changed.gir)), computeGIRV2Hash(v2));
  }
  const sameLine = await compile(source().replace("{\nreturn left\n}", 'policy { purpose "x" } { return left }'));
  assert.equal(sameLine.gir.flows[0].policies.length, 1);
  const plain = await compile(source());
  assert.equal(Object.hasOwn(plain.gir, "policyDeclarations"), false);
  assert.equal(Object.hasOwn(plain.gir.flows[0], "policies"), false);
});

test("repository policy examples retain their content", async () => {
  const files = [
    "docs/examples/Level-5-Governance/211-policy-block-allows-purpose/example.fungi",
    "docs/examples/Level-5-Governance/212-policy-purpose-mismatch/example.fungi",
    "docs/examples/Level-5-Governance/213-governance-summary-example/example.fungi",
    "docs/examples/Level-9-Enterprise/462-policy-purpose/example.fungi",
    "docs/examples/Level-9-Enterprise/463-policy-mismatch/example.fungi",
    "docs/examples/Level-9-Enterprise/465-enterprise-summary/example.fungi",
    "tests/owasp/owasp-a05-security-misconfiguration.fungi",
    "tests/patterns/pattern-08-emergency-policy.fungi",
  ];
  for (const file of files) {
    let text = fs.readFileSync(path.resolve(root, "../../../..", file), "utf8");
    if (file === "tests/patterns/pattern-08-emergency-policy.fungi") {
      // The original pattern uses a payment service that it never declares.
      const rejected = await compileSource(text, { ...options, file, requireVersionHeader: false });
      assert.equal(rejected.ok, false, file);
      assert.equal(rejected.gir, null, file);
      assert.equal(rejected.wasm, null, file);
      assert.deepEqual(rejected.diagnostics.filter(d => d.code === "FUNGI-NAME-001").map(d => d.message), [
        "Cannot read 'payment_service': it is not declared in the current scope.",
      ], file);
      text = text.replace("monitoredPaymentProcessor(readonly payload: MonitoredPayload)",
        "monitoredPaymentProcessor(readonly payload: MonitoredPayload, payment_service: Context)");
    }
    const c = await compileSource(text, { ...options, file, requireVersionHeader: false });
    assert.equal(c.ok, true, file + "\n" + show(c.diagnostics));
    const policies = [...(c.gir.policyDeclarations ?? []), ...c.gir.flows.flatMap(f => f.policies ?? [])];
    assert.equal(policies.length, 1, file);
    assert.ok(policies[0].children.length > 0, file);
    if (text.includes("lawfulBasis")) assert.ok(policies[0].children.some(e => e.value === "lawfulBasis"), file);
    if (text.includes("retentionDays")) assert.ok(policies[0].children.some(e => e.value === "retentionDays"), file);
  }
});

test("malformed module and inline policies withhold GIR and WASM", async () => {
  const bodies = [
    'unknown "x"',
    "purpose",
    'purpose ""',
    'purpose "x" extra',
    'purpose "x"\npurpose "y"',
    "lawfulBasis",
    "retentionDays",
    "retentionDays -1",
    "retentionDays 1.5",
    'retentionDays "30"',
    "allow",
    "allow Payment to",
    "allow Payment to process",
    "allow List<>",
    "deny",
    "deny RawCard extra",
    "require",
    "require payment.",
    "parent_policy:",
    "permitted_effects",
    'permitted_effects { "database.write" }',
    "permitted_effects { , database.write }",
    "permitted_effects { database.write,, audit.write }",
    "permitted_capabilities { SystemCapability.X( } ",
    "enforced_limits { max_memory_ceiling: }",
    "enforced_limits { max_memory_ceiling 16MB }",
    "enforced_limits { a: 1, a: 2 }",
    "emergency { unknown }",
    "emergency { on { deny network.outbound } }",
    "emergency { on any_failure }",
    "emergency { on any_failure { } }",
    "emergency { on any_failure { deny } }",
    "emergency { on any_failure { allow network.outbound } }",
    "emergency { on any_failure { grant network.outbound } }",
    "unknown { deny X }",
  ];
  const declarations = bodies.map(body => "policy {\n" + body + "\n}");
  declarations.push("policy", "policy Named", "policy Named extra { }", "policy { } extra");
  for (const declaration of declarations) {
    for (const text of [top(declaration), inline(source(), declaration)]) {
      await refuses(text);
      withheld(await checkSource(text, options), text);
      withheld(await compileSource(text, { ...options, target: "wasm-standalone", watSource: "(module)" }), text);
    }
  }
  for (const text of [
    source() + 'policy { purpose "x"\n',
    source().replace("{\nreturn left\n}", 'policy { purpose "x"\n'),
  ]) await refuses(text);

  const good = inline(top('policy { purpose "x" }'), 'policy { purpose "y" }');
  const watSource = fs.readFileSync(path.join(root, "wasm", "policy_declaration_integrity.wat"), "utf8");
  const wasmBytes = new Uint8Array(fs.readFileSync(path.join(root, "wasm", "policy_declaration_integrity.wasm")));
  for (const extra of [{ watSource }, { wasmBytes }]) {
    const wasm = await compileSource(good, { ...options, target: "wasm-standalone", ...extra });
    assert.equal(wasm.ok, true, show(wasm.diagnostics));
    assert.ok(wasm.wasm);
    for (const bad of [top("policy { deny }"), inline(source(), "policy { deny }")]) {
      withheld(await compileSource(bad, { ...options, target: "wasm-standalone", ...extra }), bad);
    }
  }

  const recovered = parseProgram(top("policy Named extra\ntype Kept = String"), "kernel.fungi", { requireVersionHeader: true });
  assert.ok(recovered.ast.children.some(n => n.kind === "typeDecl" && n.value === "Kept"), show(recovered.diagnostics));
});

test("direct GIR emission refuses policies that cannot be preserved", async () => {
  const c = await compile(top('policy { purpose "x" }'));
  const parsed = parseProgram(top('policy { purpose "x" }'), "kernel.fungi", { requireVersionHeader: true });
  const policy = parsed.ast.children.find(n => n.kind === "policyDecl");
  const flow = parsed.ast.children.find(n => n.kind === "pureFlowDecl");
  assert.ok(policy && flow);
  const emit = children => emitGIR({ ...parsed.ast, children }, parsed.flows ?? [], []);
  const code = error => error.code === "FUNGI-CONTRACT-034";
  assert.throws(() => emit([{ kind: "policyDecl", value: "policy", children: [] }, flow]), code);
  assert.throws(() => emit([{ kind: "wrapper", children: [policy] }, flow]), code);
  const inner = parseProgram(inline(source(), 'policy { purpose "x" }'), "kernel.fungi", { requireVersionHeader: true });
  assert.throws(() => emitGIR(inner.ast, [], []), code);
  const changed = { ...policy, children: [] };
  assert.throws(() => emit([changed, flow]), code);
  assert.ok(c.gir);
});

test("GIR validation, upgrade and downgrade refuse malformed stored policies", async () => {
  const c = await compile(inline(top('policy { purpose "x" }'), 'policy { purpose "y" }'));
  const v2 = upgradeGirV1ToV2(c.gir);
  const clone = () => JSON.parse(JSON.stringify(c.gir.policyDeclarations));
  const changedChild = clone();
  changedChild[0].children[0].arguments = '"other"';
  const changedToken = clone();
  changedToken[0].policyTokens.find(t => t.value === "purpose").value = "unknown";
  const extra = clone();
  extra[0].extra = true;
  for (const bad of [[marker()], changedChild, changedToken, extra, "invalid"]) {
    for (const mode of ["module", "flow"]) {
      const change = g => mode === "module" ? { ...g, policyDeclarations: bad } :
        { ...g, flows: g.flows.map(f => ({ ...f, policies: bad })) };
      const a = change(c.gir);
      const b = change(v2);
      assert.equal(validateGirProgramInvariantsK3(a), -1);
      assert.equal(validateGirV2ProgramInvariantsK3(b), -1);
      assert.throws(() => upgradeGirV1ToV2(a), error => error.code === "FUNGI-CONTRACT-034");
      assert.throws(() => downgradeGirV2ToV1(b), error => error.code === "FUNGI-CONTRACT-034");
    }
  }
});

test("kernel extraction refuses malformed policies", async () => {
  const authorize = () => 1;
  const problem = text => ({
    source: text, flow: "kernel", length: 3, storage: "transient", publicData: 1,
    generation: 7, currentGeneration: 7, byteBudget: 81920,
  });
  const base = prefix => source("", 'intent = "Compute a value."', "", prefix);
  const good = await checkGirKernelExtract({ problem: problem(base("")), authorize });
  assert.equal(good.verdict, 1, show(good));
  const { advisory, ...certificate } = structuredClone(good.report);
  assert.equal(advisory, 1);
  for (const text of [
    base('policy { unknown "x" }'),
    inline(base(""), "policy { deny }"),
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

test("reader and loader refuse malformed input and tampered artifacts", async () => {
  assert.equal(readPolicyDeclaration([], false).verdict, -1);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-policy-declaration-integrity-"));
  try {
    const copy = path.join(dir, "policy-declaration-integrity");
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(copy, sub), { recursive: true });
    const files = ["host/index.mjs", "src/policy_declaration_integrity.fungi", "wasm/policy_declaration_integrity.wat", "wasm/policy_declaration_integrity.wasm"];
    for (const f of files) fs.copyFileSync(path.join(root, f), path.join(copy, f));
    for (const dep of ["type-assumption-integrity", "core-compiler"]) {
      fs.symlinkSync(path.resolve(root, "..", dep), path.join(dir, dep), "junction");
    }
    const isolated = await import(pathToFileURL(path.join(copy, "host", "index.mjs")).href);
    for (const name of files.slice(1)) {
      const original = fs.readFileSync(path.join(copy, name));
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(path.join(copy, name), changed);
      assert.throws(() => isolated.loadPolicyDeclarationIntegrityPolicy(), /artifact pin mismatch/);
      fs.writeFileSync(path.join(copy, name), original);
    }
  } finally {
    for (const dep of ["type-assumption-integrity", "core-compiler"]) {
      const link = path.join(dir, dep);
      if (fs.existsSync(link)) fs.unlinkSync(link);
    }
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "policy_declaration_integrity.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 9);
  assert.equal(r.behavioral.killed, 9);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
