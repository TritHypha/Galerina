import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { API_DECLARATION_INTEGRITY_WASM_PIN, loadApiDeclarationIntegrityPolicy, readApiDeclaration } from "../host/index.mjs";
import { buildApiDeclarationIntegrity } from "../wasm/build-wasm.mjs";
import { compileSource, checkSource } from "../../core-compiler/host/pipeline.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { emitGIR, computeGIRHash, validateGirProgramInvariantsK3 } from "../../core-compiler/host/gir.mjs";
import { upgradeGirV1ToV2, downgradeGirV2ToV1, computeGIRV2Hash, validateGirV2ProgramInvariantsK3 } from "../../core-compiler/host/gir-v2.mjs";
import { checkGirKernelExtract, verifyGirKernelExtractCertificate } from "../../gir-kernel-extract/host/index.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "api_declaration_integrity.fungi.mutations.json"), "utf8"));
const options = { file: "kernel.fungi", requireVersionHeader: true, governanceMode: "production", target: "gir" };
const show = value => JSON.stringify(value, (_, v) => typeof v === "bigint" ? String(v) : v);
const marker = () => ({ kind: "identifier", value: "unsupported:api-declaration-integrity" });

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
  assert.ok(parsed.diagnostics.some(d => d.code === "FUNGI-CONTRACT-033" && d.severity === "error"), text + "\n" + show(parsed.diagnostics));
  withheld(await compileSource(text, options), text);
  assert.throws(() => emitGIR(parsed.ast, parsed.flows ?? [], []), error => error.code === "FUNGI-CONTRACT-033" || error.code === "FUNGI-CONTRACT-029", text);
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildApiDeclarationIntegrity();
  const b = await buildApiDeclarationIntegrity();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "api_declaration_integrity.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, API_DECLARATION_INTEGRITY_WASM_PIN.bytes);
  assert.equal(sha256(bytes), API_DECLARATION_INTEGRITY_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const ex = loadApiDeclarationIntegrityPolicy();
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

const top = prefix => source("", undefined, "", prefix);
const strip = value => JSON.parse(JSON.stringify(value, (k, v) => k === "location" ? undefined : v));

test("documented API declarations are preserved in GIR v1 and v2", async () => {
  const api = [
    "api OrdersApi {",
    '  GET "/orders/{id}" {',
    "    params {",
    "      id: OrderId",
    "    }",
    "    response Array<OrderResponse>",
    "    errors [",
    "      InvalidOrder,",
    "      MissingOrder",
    "    ]",
    "    timeout 5s",
    "    auth {",
    "      bearer required",
    '      scopes ["orders.read"]',
    "    }",
    '    middleware [request_id, rate_limit("orders-list")]',
    "    handler Orders.get // comment",
    "  }",
    '  POST "/orders" {',
    "    request CreateOrderRequest",
    "    handler createOrder",
    "  }",
    "}",
  ].join("\n");
  const c = await compile(top(api));
  assert.equal(c.gir.apiDeclarations.length, 1);
  const stored = c.gir.apiDeclarations[0];
  assert.equal(stored.value, "api OrdersApi");
  assert.deepEqual(stored.children.map(r => r.value), ['GET "/orders/{id}"', 'POST "/orders"']);
  const entries = stored.children[0].children;
  assert.deepEqual(entries.map(e => e.value), ["params", "response", "errors", "timeout", "auth", "middleware", "handler"]);
  assert.deepEqual(entries[0].children, [{ kind: "apiEntry", value: "id", arguments: "OrderId" }]);
  assert.equal(entries[1].arguments, "Array<OrderResponse>");
  assert.equal(entries[2].arguments, "[InvalidOrder, MissingOrder]");
  assert.equal(entries[3].arguments, "5s");
  assert.deepEqual(entries[4].children, [
    { kind: "apiEntry", value: "bearer", arguments: "required" },
    { kind: "apiEntry", value: "scopes", arguments: '["orders.read"]' },
  ]);
  assert.equal(entries[6].arguments, "Orders.get");
  assert.ok(stored.apiTokens.some(t => t.value === '"orders-list"'));
  assert.deepEqual(stored, strip(c.ast.children.find(n => n.kind === "apiDecl")));
  assert.equal(validateGirProgramInvariantsK3(c.gir), 1);
  const v2 = upgradeGirV1ToV2(c.gir);
  assert.equal(validateGirV2ProgramInvariantsK3(v2), 1);
  assert.deepEqual(v2.apiDeclarations, c.gir.apiDeclarations);
  assert.equal(computeGIRHash(downgradeGirV2ToV1(v2)), computeGIRHash(c.gir));
  const changed = await compile(top(api.replace("timeout 5s", "timeout 6s")));
  assert.notEqual(computeGIRHash(changed.gir), computeGIRHash(c.gir));
  assert.notEqual(computeGIRV2Hash(upgradeGirV1ToV2(changed.gir)), computeGIRV2Hash(v2));
  const plain = await compile(source());
  assert.equal(Object.hasOwn(plain.gir, "apiDeclarations"), false);
});

test("repository API examples retain their content", () => {
  for (const file of [
    "archive-ts-packages/galerina-core/examples/api-orders.fungi",
    "packages-ts/galerina-framework-app-kernel/examples/typed-api-boundary.fungi",
  ]) {
    const text = fs.readFileSync(path.resolve(root, "../../../..", file), "utf8");
    const parsed = parseProgram(text, file, { requireVersionHeader: false });
    assert.deepEqual(parsed.diagnostics.filter(d => d.code === "FUNGI-CONTRACT-033"), [], file);
    const api = parsed.ast.children.find(n => n.kind === "apiDecl");
    assert.ok(api && api.children.length > 0 && api.children[0].kind === "apiRoute", file);
  }
});

test("malformed API declarations are refused", async () => {
  const route = body => 'api A {\n GET "/x" {\n' + body + "\n }\n}";
  for (const declaration of [
    "api A",
    "api { }",
    'api A extra { GET "/x" { } }',
    'api A : { GET "/x" { } }',
    'api A { GET "/x" { handler h }',
    'api A { unknown "/x" { } }',
    'api A { GET "x" { } }',
    "api A { GET x { } }",
    'api A { GET "/x" { }\n GET "/x" { } }',
    'api A { GET "/x" { } } extra',
    route("unknown value"),
    route("handler"),
    route("handler h extra"),
    route("handler h\nhandler other"),
    route("request List<>"),
    route("timeout 5"),
    route("timeout 0s"),
    route("timeout 5kb"),
    route("errors [A,, B]"),
    route("errors [A"),
    route("auth { bearer optional }"),
    route("auth { unknown required }"),
    route("csrf optional"),
    route("params { id OrderId }"),
    route("params { id: Int\nid: Int }"),
    route("middleware [rate_limit(x)]"),
    route("body { unknown_fields }"),
    route("handler h response R"),
  ]) await refuses(top(declaration));

  const text = top("api A extra\ntype Kept = String");
  const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
  assert.ok(parsed.ast.children.some(n => n.kind === "typeDecl" && n.value === "Kept"), show(parsed.diagnostics));

  for (const bad of [top("api A extra { }"), top("governance { x }")]) {
    withheld(await checkSource(bad, options), bad);
    withheld(await compileSource(bad, { ...options, target: "wasm-standalone", watSource: "(module)" }), bad);
  }
});

test("inert governance blocks remain refused and withhold GIR", async () => {
  for (const text of [
    top("governance { x }"),
    top("governance"),
    top("governance extra { x }"),
    source("governance { x }"),
    source("governance"),
  ]) {
    const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
    assert.ok(parsed.diagnostics.some(d => d.code === "FUNGI-SYNTAX-013" && d.severity === "error"), text + "\n" + show(parsed.diagnostics));
    withheld(await compileSource(text, options), text);
    assert.throws(() => emitGIR(parsed.ast, parsed.flows ?? [], []), error => error.code === "FUNGI-CONTRACT-033", text);
  }
});

test("GIR validation, upgrade and downgrade refuse malformed stored API declarations", async () => {
  const c = await compile(top('api A { GET "/x" { handler h } }'));
  const v2 = upgradeGirV1ToV2(c.gir);
  const clone = () => JSON.parse(JSON.stringify(c.gir.apiDeclarations));
  const changedChild = clone();
  changedChild[0].children[0].children[0].arguments = "other";
  const changedToken = clone();
  changedToken[0].apiTokens.find(t => t.value === "handler").value = "unknown";
  const extra = clone();
  extra[0].extra = true;
  for (const bad of [[marker()], changedChild, changedToken, extra, "invalid"]) {
    const a = { ...c.gir, apiDeclarations: bad };
    const b = { ...v2, apiDeclarations: bad };
    assert.equal(validateGirProgramInvariantsK3(a), -1);
    assert.equal(validateGirV2ProgramInvariantsK3(b), -1);
    assert.throws(() => upgradeGirV1ToV2(a), error => error.code === "FUNGI-CONTRACT-033");
    assert.throws(() => downgradeGirV2ToV1(b), error => error.code === "FUNGI-CONTRACT-033");
  }
});

test("kernel extraction refuses malformed API and governance declarations", async () => {
  const authorize = () => 1;
  const problem = text => ({
    source: text, flow: "kernel", length: 3, storage: "transient", publicData: 1,
    generation: 7, currentGeneration: 7, byteBudget: 81920,
  });
  const good = await checkGirKernelExtract({ problem: problem(source("", 'intent = "Compute a value."')), authorize });
  assert.equal(good.verdict, 1, show(good));
  const { advisory, ...certificate } = structuredClone(good.report);
  assert.equal(advisory, 1);
  for (const text of [
    source("", 'intent = "Compute a value."', "", "api A extra { }"),
    source("", 'intent = "Compute a value."', "", "api A { GET \"/x\" { unknown y } }"),
    source("", 'intent = "Compute a value."', "", "governance { x }"),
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
  assert.equal(readApiDeclaration([], false).verdict, -1);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-api-declaration-integrity-"));
  try {
    const copy = path.join(dir, "api-declaration-integrity");
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(copy, sub), { recursive: true });
    const files = ["host/index.mjs", "src/api_declaration_integrity.fungi", "wasm/api_declaration_integrity.wat", "wasm/api_declaration_integrity.wasm"];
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
      assert.throws(() => isolated.loadApiDeclarationIntegrityPolicy(), /artifact pin mismatch/);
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
    configName: "api_declaration_integrity.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 9);
  assert.equal(r.behavioral.killed, 9);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
