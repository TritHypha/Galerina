import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { RESPONSE_CONTRACT_WASM_PIN, createResponseContractReader } from "../host/index.mjs";
import { buildResponseContract } from "../wasm/build-wasm.mjs";
import { compileSource, checkSource } from "../../core-compiler/host/pipeline.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { lex } from "../../core-compiler/host/lexer.mjs";
import { upgradeGirV1ToV2 } from "../../core-compiler/host/gir-v2.mjs";
import { verifyGirV2ContractContent } from "../../gir-contract-content/host/index.mjs";
import { checkGirKernelExtract, verifyGirKernelExtractCertificate } from "../../gir-kernel-extract/host/index.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "response_contract.fungi.mutations.json"), "utf8"));
const options = { file: "kernel.fungi", requireVersionHeader: true, governanceMode: "production", target: "gir" };

function source(entries, { section = "response", inherited = false } = {}) {
  return [
    "@version 1",
    ...(inherited ? ["contract set Shared {", "audit {", "require audit.write", "}", "}"] : []),
    "pure flow kernel(left: Int) -> " + (section === "response" && entries.some(e => e.startsWith("exposes")) ? "Response" : "Int"),
    "contract {",
    'intent { "Compute a value." }',
    "effects {}",
    ...(inherited ? ["use Shared"] : []),
    section + " {",
    ...entries,
    "}",
    "}", "{", section === "response" && entries.some(e => e.startsWith("exposes")) ? "return {}" : "return left", "}", "",
  ].join("\n");
}
async function compile(text) {
  const c = await compileSource(text, options);
  assert.equal(c.ok, true, JSON.stringify(c.diagnostics));
  return c;
}
function sections(flow) {
  return flow.contractContent.direct[0].children.filter(n => n.value === "response:block" || n.value === "errors:block");
}
function values(nodes) {
  return nodes.flatMap(n => n.value === "returns:block" ? ["returns:block", ...values(n.children)] : [n.value]);
}
function flowNode(c) {
  return c.ast.children.find(n => n.kind === "pureFlowDecl");
}
function verify(c, gir) {
  return verifyGirV2ContractContent({ program: c.ast, flowNode: flowNode(c), gir });
}
function tokens(text) {
  return lex(text).tokens.filter(t => t.kind !== "eof").map(t => ({ kind: t.kind, value: t.value }));
}
function withheld(c, label) {
  assert.equal(c.ok, false, label);
  assert.equal(c.pipelineVerdict, -1, label);
  assert.equal(c.gir, null, label);
  assert.equal(c.girHash, null, label);
  assert.equal(c.wasm, null, label);
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildResponseContract();
  const b = await buildResponseContract();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "response_contract.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, RESPONSE_CONTRACT_WASM_PIN.bytes);
  assert.equal(sha256(bytes), RESPONSE_CONTRACT_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "response_contract.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("response declarations preserve exposure and denial in GIR v1 and v2", async () => {
  const c = await compile(source([
    "returns PatientProfileResponse",
    "exposes { patientId name, dateOfBirth }",
    "denies {",
    "  email",
    "  patient.nhsNumber; secret",
    "}",
  ]));
  const expected = [
    "returns:PatientProfileResponse",
    "exposes:patientId", "exposes:name", "exposes:dateOfBirth",
    "denies:email", "denies:patient.nhsNumber", "denies:secret",
  ];
  const v2 = upgradeGirV1ToV2(c.gir);
  for (const flow of [c.gir.flows[0], v2.flows[0]]) {
    assert.deepEqual(values(sections(flow)[0].children), expected);
    assert.deepEqual(flow.effects.declared, []);
    assert.deepEqual(flow.paramTypes, ["Int"]);
  }
  assert.equal(verify(c, v2).verdict, 1);

  const changed = await compile(source([
    "returns PatientProfileResponse",
    "exposes { patientId name, dateOfBirth }",
    "exposes { email }",
    "denies { patient.nhsNumber secret }",
  ]));
  assert.notEqual(c.girHash, changed.girHash);
});

test("error variants, dotted inline returns and empty blocks are preserved", async () => {
  const c = await compile(source([
    "returns {",
    "  ApiError.NotFound, ApiError.Unauthorised",
    "  ApiError.Internal // final variant",
    "}",
    "returns ApiError.Other",
    "returns {}",
  ], { section: "errors" }));
  const expected = [
    "returns:block", "returns:ApiError.NotFound", "returns:ApiError.Unauthorised", "returns:ApiError.Internal",
    "returns:ApiError.Other", "returns:block",
  ];
  assert.deepEqual(values(sections(c.gir.flows[0])[0].children), expected);
  const v2 = upgradeGirV1ToV2(c.gir);
  assert.deepEqual(values(sections(v2.flows[0])[0].children), expected);
  assert.equal(verify(c, v2).verdict, 1);

  const empty = await compile(source(["exposes {}", "denies {}"]));
  assert.deepEqual(values(sections(empty.gir.flows[0])[0].children), ["exposes:block"]);
  withheld(await compileSource(source(["exposes {}", "denies {}"]).replace("return {}", "return left").replace("-> Response", "-> Int"), options), "empty allowlist");
});

test("changing or removing response restrictions in GIR is detected", async () => {
  const c = await compile(source(["returns { ApiError.NotFound }", "exposes { name }", "denies { email }"]));
  for (const mutate of [
    list => { list.pop(); },
    list => { list[2].value = "exposes:email"; },
    list => { list[0].children.splice(0, 1); },
    list => { list[0].children[0].value = "returns:ApiError.Other"; },
  ]) {
    const v2 = JSON.parse(JSON.stringify(upgradeGirV1ToV2(c.gir)));
    mutate(sections(v2.flows[0])[0].children);
    assert.notEqual(verify(c, v2).verdict, 1);
  }
});

test("unrecognized, malformed and conflicting declarations withhold GIR and WASM", async () => {
  const variants = [];
  for (const directive of ["returns", "exposes", "denies"]) {
    for (const content of [
      "*", "a *", "123", '"email"', ".email", "email.", "email..name",
      ", email", "email,", "email,, name", "email: String", "List<String>",
      "{ email }", "email = other", "email?", "email.\nname", "email\n.name",
    ]) variants.push(source([directive + " { " + content + " }"]));
  }
  variants.push(
    source(["exposes email"]),
    source(["denies email"]),
    source(["returns"]),
    source(["returns A B"]),
    source(["returns List<String>"]),
    source(["returns protected String"]),
    source(["returns { protected String }"]),
    source(["exposes { email }", "denies { email }"]),
    source(["denies { patient }", "exposes { patient.email }"]),
    source(["exposes { patient.email }", "denies { patient }"]),
    source(["exposes { email }", "}", "response {", "denies { email }"]),
    source(["denies { email }", "}", "response {", "exposes { email }"]),
    source(["exposes { email }"], { section: "errors" }),
    source(["denies { email }"], { section: "request" }),
    source(["returns { A }"], { section: "context" }),
  );
  for (const text of variants) {
    const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
    assert.ok(parsed.diagnostics.some(d => d.code === "FUNGI-CONTRACT-024" && d.severity === "error"), text + "\n" + JSON.stringify(parsed.diagnostics));
    withheld(await compileSource(text, options), text);
  }
  const bad = source(["denies { email * }"]);
  const checked = await checkSource(bad, options);
  assert.equal(checked.ok, false);
  assert.equal(checked.gir, null);
  const wasm = await compileSource(bad, { ...options, target: "wasm-standalone", watSource: "(module)" });
  assert.equal(wasm.ok, false);
  assert.equal(wasm.wasm, null);

  const truncated = "@version 1\npure flow kernel(left: Int) -> Int\ncontract {\nresponse {\ndenies {\nemail\n";
  const truncatedParse = parseProgram(truncated, "kernel.fungi", { requireVersionHeader: true });
  assert.ok(truncatedParse.diagnostics.some(d => d.code === "FUNGI-CONTRACT-024"));
  withheld(await compileSource(truncated, options), truncated);
});

test("inherited contract sets cannot introduce response declarations or hide direct ones", async () => {
  const c = await compile(source(["exposes { name }", "denies { email }"], { inherited: true }));
  const v2 = upgradeGirV1ToV2(c.gir);
  assert.deepEqual(values(sections(v2.flows[0])[0].children), ["exposes:name", "denies:email"]);
  assert.equal(v2.flows[0].contractContent.inherited.length, 1);
  assert.equal(v2.flows[0].contract.hasAuditRequirements, true);
  assert.equal(verify(c, v2).verdict, 1);
  withheld(await compileSource(source(["denies { * }"], { inherited: true }), options), "inherited malformed");

  for (const section of ["response", "errors"]) {
    for (const entry of ["returns { ApiError.NotFound }", "denies { email }", "exposes { * }"]) {
      const text = [
        "@version 1",
        "contract set Shared {",
        section + " {",
        entry,
        "}",
        "}",
        "pure flow kernel(left: Int) -> Int",
        "contract {",
        'intent { "Compute a value." }',
        "effects {}",
        "use Shared",
        "}",
        "{",
        "return left",
        "}",
        "",
      ].join("\n");
      withheld(await compileSource(text, options), text);
    }
  }
});

test("kernel extraction refuses flows with response or error declarations", async () => {
  const authorize = () => 1;
  const problem = text => ({
    source: text, flow: "kernel", length: 3, storage: "transient", publicData: 1,
    generation: 7, currentGeneration: 7, byteBudget: 81920,
  });
  const baseline = [
    "@version 1", "", "pure flow kernel(left: Int) -> Int", "contract {",
    'intent { "Compute a value." }', "effects {}", "}", "{", "return left", "}", "",
  ].join("\n");
  const good = await checkGirKernelExtract({ problem: problem(baseline), authorize });
  assert.equal(good.verdict, 1, JSON.stringify(good));
  const { advisory, ...certificate } = structuredClone(good.report);
  assert.equal(advisory, 1);
  for (const text of [
    source(["returns Int"]),
    source(["exposes { name }"]),
    source(["denies { email }"]),
    source(["denies { * }"]),
    source(["returns { ApiError.NotFound }"], { section: "errors" }),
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

test("documented response and error examples retain every declaration", async () => {
  const examples = path.resolve(root, "../../../../docs/examples");
  const files = [];
  const walk = dir => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.name === "example.fungi") files.push(file);
    }
  };
  walk(examples);
  let checked = 0;
  for (const file of files.sort()) {
    const text = fs.readFileSync(file, "utf8");
    const expected = [];
    let block = null;
    for (const raw of text.split("\n")) {
      const line = raw.trim();
      if (block !== null) {
        if (line === "}") { block = null; continue; }
        for (const word of line.split(/\s+/).filter(Boolean)) expected.push(block + ":" + word);
        continue;
      }
      const match = /^(returns|exposes|denies)\s+(.*)$/.exec(line);
      if (!match) continue;
      const [, directive, rest] = match;
      if (directive === "returns" && rest.startsWith("{")) expected.push("returns:block");
      if (rest === "{") { block = directive; continue; }
      if (rest.startsWith("{") && rest.endsWith("}")) {
        for (const word of rest.slice(1, -1).trim().split(/\s+/).filter(Boolean)) expected.push(directive + ":" + word);
      } else expected.push(directive + ":" + rest);
    }
    if (expected.length === 0) continue;
    checked++;
    const normalized = file.replaceAll("\\", "/");
    const refused = normalized.includes("/219-response-denies/") ||
      normalized.includes("/467-protected-response-body/") ||
      normalized.includes("/470-contract-healthcare-search/") ||
      normalized.includes("/369-ai-classification-flow/") ||
      normalized.includes("/469-contract-financial-payment/");
    if (refused) {
      // These examples return denied data or an opaque result; check preservation in the AST.
      const parsed = parseProgram(text, file, { requireVersionHeader: true });
      const actual = [];
      const visit = n => {
        if (!n || typeof n !== "object") return;
        if (n.kind === "identifier" && (n.value === "response:block" || n.value === "errors:block")) {
          actual.push(...values((n.children ?? []).filter(e =>
            e.value.startsWith("returns:") || e.value.startsWith("exposes:") || e.value.startsWith("denies:"))));
          return;
        }
        for (const child of n.children ?? []) visit(child);
      };
      visit(parsed.ast);
      assert.deepEqual(actual, expected, file);
      const rejected = await compileSource(text, options);
      withheld(rejected, file);
      assert.ok(rejected.diagnostics.some(d => d.code === "FUNGI-GOV-003"), file);
      continue;
    }
    const c = await compile(text);
    const collect = gir => gir.flows.flatMap(f => f.contractContent ? sections(f).flatMap(s => values(s.children.filter(n =>
          n.value.startsWith("returns:") || n.value.startsWith("exposes:") || n.value.startsWith("denies:")))) : []);
    assert.deepEqual(collect(c.gir), expected, file);
    assert.deepEqual(collect(upgradeGirV1ToV2(c.gir)), expected, file);
  }
  assert.equal(checked, 15);
});

test("response contract limits and hostile token inputs fail closed", () => {
  const read = createResponseContractReader();
  const word = value => ({ kind: "identifier", value });
  const empty = read("returns", "response", [], 2);
  assert.equal(empty.verdict, 0);
  assert.equal(empty.exit, -1);
  assert.equal(Object.hasOwn(empty, "entries"), false);

  assert.equal(read("exposes", "response", Array.from({ length: 1024 }, () => word("a"))).verdict, 1);
  assert.equal(read("exposes", "response", Array.from({ length: 1025 }, () => word("a"))).verdict, -1);
  assert.equal(read("exposes", "response", [word("a".repeat(256))]).verdict, 1);
  assert.equal(read("exposes", "response", [word("a".repeat(257))]).verdict, -1);
  assert.equal(read("exposes", "response", Array.from({ length: 32 }, () => word("a".repeat(256)))).verdict, 1);
  assert.equal(read("exposes", "response", [...Array.from({ length: 32 }, () => word("a".repeat(256))), word("a")]).verdict, -1);

  let reads = 0;
  const accessor = { kind: "identifier" };
  Object.defineProperty(accessor, "value", { enumerable: true, get() { reads++; return "email"; } });
  for (const input of [
    undefined, null, {}, new Array(1), [accessor], new Proxy([word("email")], {}),
    [new Proxy(word("email"), {})], [word("é")], [word("a.b")], [word("")],
    [{ kind: "string", value: "email" }], [{ kind: "identifier", value: 1 }],
  ]) {
    const r = read("denies", "response", input);
    assert.equal(r.verdict, -1);
    assert.equal(r.exit, -1);
    assert.equal(Object.hasOwn(r, "entries"), false);
  }
  assert.equal(read("denies", "response", tokens("email"), 1, null).verdict, -1);
  assert.equal(read("unknown", "response", tokens("email")).verdict, -1);
  assert.equal(read("denies", "response", tokens("email"), 2).verdict, -1);
  assert.equal(read.conflicts(["email"], ["email"]), -1);
  assert.equal(read.conflicts(["name"], ["email"]), 1);
  assert.equal(reads, 0);
});

test("tampered policy artifacts are refused by a new reader", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-response-contract-"));
  try {
    const copy = path.join(dir, "response-contract");
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(copy, sub), { recursive: true });
    const files = ["host/index.mjs", "src/response_contract.fungi", "wasm/response_contract.wat", "wasm/response_contract.wasm"];
    for (const f of files) fs.copyFileSync(path.join(root, f), path.join(copy, f));
    const isolated = await import(pathToFileURL(path.join(copy, "host", "index.mjs")).href);
    assert.equal(isolated.createResponseContractReader()("denies", "response", tokens("email")).verdict, 1);
    for (const name of files.slice(1)) {
      const original = fs.readFileSync(path.join(copy, name));
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(path.join(copy, name), changed);
      assert.throws(() => isolated.createResponseContractReader()("denies", "response", tokens("email")), /artifact pin mismatch/);
      fs.writeFileSync(path.join(copy, name), original);
    }
    assert.equal(isolated.createResponseContractReader()("denies", "response", tokens("email")).verdict, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "response_contract.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 79);
  assert.equal(r.behavioral.killed, 79);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
