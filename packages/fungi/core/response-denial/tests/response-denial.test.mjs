import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { RESPONSE_DENIAL_WASM_PIN, checkResponseDenials } from "../host/index.mjs";
import { buildResponseDenial } from "../wasm/build-wasm.mjs";
import { compileSource, checkSource } from "../../core-compiler/host/pipeline.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { emitGIR } from "../../core-compiler/host/gir.mjs";
import { upgradeGirV1ToV2 } from "../../core-compiler/host/gir-v2.mjs";
import { verifyGirV2ContractContent } from "../../gir-contract-content/host/index.mjs";
import { checkGirKernelExtract } from "../../gir-kernel-extract/host/index.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "response_denial.fungi.mutations.json"), "utf8"));
const options = { file: "kernel.fungi", requireVersionHeader: true, governanceMode: "production", target: "gir" };

function source(body, { denied = "email nhsNumber", inherited = false, extra = "" } = {}) {
  return [
    "@version 1",
    ...(inherited ? ["contract set Shared {", "audit {", "require audit.write", "}", "}"] : []),
    extra,
    "pure flow kernel(user: User, flag: Bool, left: Int) -> Int",
    "contract {",
    'intent { "Compute a value." }',
    "effects {}",
    ...(inherited ? ["use Shared"] : []),
    "response {",
    "denies { " + denied + " }",
    "}",
    "}",
    "{",
    body,
    "}",
    "",
  ].join("\n");
}
function withheld(c, label) {
  assert.equal(c.ok, false, label);
  assert.equal(c.pipelineVerdict, -1, label);
  assert.equal(c.gir, null, label);
  assert.equal(c.girHash, null, label);
  assert.equal(c.wasm, null, label);
}
async function refuses(body, verdict, opts) {
  const text = source(body, opts);
  const c = await compileSource(text, options);
  withheld(c, text + "\n" + JSON.stringify(c.diagnostics, (_, v) => typeof v === "bigint" ? String(v) : v));
  const ds = c.diagnostics.filter(d => d.code === "FUNGI-GOV-003");
  assert.ok(ds.length > 0, text + "\n" + JSON.stringify(c.diagnostics, (_, v) => typeof v === "bigint" ? String(v) : v));
  assert.ok(ds.some(d => d.verdict === verdict), text + "\n" + JSON.stringify(ds));
  return c;
}
async function accepts(body, opts, returnType) {
  let text = source(body, opts);
  if (returnType !== undefined) text = text.replace("pure flow kernel(user: User, flag: Bool, left: Int) -> Int", "pure flow kernel(user: User, flag: Bool, left: Int) -> " + returnType);
  const c = await compileSource(text, options);
  assert.equal(c.ok, true, text + "\n" + JSON.stringify(c.diagnostics, (_, v) => typeof v === "bigint" ? String(v) : v));
  return c;
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildResponseDenial();
  const b = await buildResponseDenial();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "response_denial.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, RESPONSE_DENIAL_WASM_PIN.bytes);
  assert.equal(sha256(bytes), RESPONSE_DENIAL_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "response_denial.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("safe returns compile and preserve denial rules in GIR v1 and v2", async () => {
  for (const body of [
    "return left",
    "return { name: user.name, count: left + 1 }",
    "let hidden = user.email\nreturn { name: user.name }",
    "let record = { email: user.email, name: user.name }\nreturn { name: record.name }",
    "if flag { return { name: user.name } }\nreturn { name: \"anonymous\" }",
    "return match flag {\n1 => 1\n_ => 0\n}",
    "return { email: redact(user.email), name: user.name }",
  ]) await accepts(body, undefined, body.includes("return {") ? "Response" : undefined);
  await accepts("return [left, 2, 3]", undefined, "Array<Int>");
  await accepts("return { name: user.name.toString() }", undefined, "Response");

  await accepts("let name = user.name\nreturn Ok(Response.ok({ name: name }))", undefined, "Result<Response, Error>");
  const c = await accepts("return { name: user.name }", { inherited: true }, "Response");
  const v2 = upgradeGirV1ToV2(c.gir);
  const flowNode = c.ast.children.find(n => n.kind === "pureFlowDecl");
  assert.equal(verifyGirV2ContractContent({ program: c.ast, flowNode, gir: v2 }).verdict, 1);
  for (const gir of [c.gir, v2]) {
    const serialized = JSON.stringify(gir.flows[0].contractContent);
    assert.ok(serialized.includes("denies:email"));
    assert.ok(serialized.includes("denies:nhsNumber"));
  }
});

test("direct, renamed and nested denied fields are refused", async () => {
  for (const body of [
    "return user.email",
    "return { email: 1 }",
    "return { contact: user.email }",
    "let a = user.email\nreturn a",
    "let a = user.email\nlet b = a\nreturn { contact: b }",
    "readonly a = user.nhsNumber\nreturn [a]",
    "return { outer: { inner: user.email } }",
    "return Response.ok(email: 1)",
    "return user.email.toString()",
    "return user.email + 1",
    "let r = Response.ok({ email: user.email })\nreturn 1",
    "return helper(user.email)",
  ]) await refuses(body, -1);

  await refuses("return user.profile.email", -1, { denied: "user.profile.email" });
  await refuses("return { profile: { code: 1 } }", -1, { denied: "profile.code" });
});

test("conditional branches, matches, assignments and loops are checked", async () => {
  for (const body of [
    "if flag { return user.email }\nreturn 1",
    "if flag { return 1 }\nreturn user.email",
    "if flag { return 1 } else { return user.email }",
    "mut x = 1\nif flag {\nx = user.email\n}\nreturn x",
    "mut x = 1\nwhile flag {\nx = user.email\n}\nreturn x",
    "while flag {\nreturn user.email\n}\nreturn 1",
    "match flag {\n1 => return user.email\n_ => return 0\n}",
    "return match flag {\n1 => user.email\n_ => 0\n}",
  ]) await refuses(body, -1);
});

test("unverifiable flows with denied fields fail closed", async () => {
  for (const body of [
    "return user",
    "return helper(user)",
    "return missing",
    "let x = user.email\nforEach",
    "return",
    "let x = 1",
  ]) await refuses(body, 0);

  const extra = [
    "pure flow redact(value: Int) -> Int",
    "contract {",
    'intent { "Return a value." }',
    "effects {}",
    "}",
    "{",
    "return value",
    "}",
  ].join("\n");
  await refuses("return { email: redact(user.email) }", -1, { extra });

  const text = source("return user.email");
  const checked = await checkSource(text, options);
  assert.equal(checked.ok, false);
  assert.equal(checked.gir, null);
  const wasm = await compileSource(text, { ...options, target: "wasm-standalone", watSource: "(module)" });
  assert.equal(wasm.ok, false);
  assert.equal(wasm.wasm, null);

  const parsed = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
  assert.throws(() => emitGIR(parsed.ast, parsed.flows ?? [], []), { code: "FUNGI-GOV-003" });
  assert.ok(checkResponseDenials({ kind: "program", children: "invalid" }).length > 0);
});

test("inheritance and kernel extraction cannot bypass denied response fields", async () => {
  await refuses("return user.email", -1, { inherited: true });

  const inherited = [
    "@version 1",
    "contract set Shared {",
    "response {",
    "denies { email }",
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
  withheld(await compileSource(inherited, options), inherited);

  for (const body of ["return left", "return user.email"]) {
    const r = await checkGirKernelExtract({
      problem: {
        source: source(body), flow: "kernel", length: 3, storage: "transient", publicData: 1,
        generation: 7, currentGeneration: 7, byteBudget: 81920,
      },
      authorize: () => 1,
    });
    assert.notEqual(r.verdict, 1);
    assert.equal(r.exit, -1);
    assert.equal(Object.hasOwn(r, "report"), false);
  }
});

test("documented examples distinguish leaking, safe and unverifiable responses", async () => {
  const base = path.resolve(root, "../../../../docs/examples");
  const cases = [
    ["Level-5-Governance/219-response-denies", -1],
    ["Level-5-Governance/224-contract-best-practices", 1],
    ["Level-5-Governance/226-full-16-section-minimal", 1],
    ["Level-7-AI/369-ai-classification-flow", 0],
    ["Level-9-Enterprise/467-protected-response-body", -1],
    ["Level-9-Enterprise/468-full-contract-model", 1],
    ["Level-9-Enterprise/469-contract-financial-payment", -1],
    ["Level-9-Enterprise/470-contract-healthcare-search", 0],
    ["Level-9-Enterprise/471-medical-medication-check", 1],
  ];
  for (const [name, expected] of cases) {
    const text = fs.readFileSync(path.join(base, name, "example.fungi"), "utf8");
    const c = await compileSource(text, options);
    if (expected === 1) assert.equal(c.ok, true, name + ": " + JSON.stringify(c.diagnostics, (_, v) => typeof v === "bigint" ? String(v) : v));
    else {
      withheld(c, name);
      assert.ok(c.diagnostics.some(d => d.code === "FUNGI-GOV-003" && d.verdict === expected), name + ": " + JSON.stringify(c.diagnostics, (_, v) => typeof v === "bigint" ? String(v) : v));
    }
  }
});

function helper(name, params, body) {
  return [
    "pure flow " + name + "(" + params + ") -> Int",
    "contract {",
    'intent { "Return a value." }',
    "effects {}",
    "}",
    "{",
    body,
    "}",
    "",
  ].join("\n");
}

test("local helper bodies are analyzed with positional and named arguments", async () => {
  const identity = helper("h", "a: Int", "return a");
  await accepts("return h(left)", { extra: identity });
  await accepts("return h(a: left)", { extra: identity });
  await accepts("return step h(left)", { extra: identity });
  await accepts("return h(user)", { extra: helper("h", "a: User", "return { contact: a.name }").replace("-> Int", "-> Response") }, "Response");
  await accepts("return { email: h(user.email) }", { extra: helper("h", "a: Int", "return redact(a)") }, "Response");
  await accepts("return h(user)", {
    extra: helper("h", "a: User", "return g(a)") + helper("g", "b: User", "return b.name"),
  });
  await accepts("return h(user)", {
    extra: helper("h", "a: User", "let r = { email: a.email, name: a.name }\nreturn r.name"),
  });

  for (const [body, extra] of [
    ["return h(user)", helper("h", "a: User", "return { contact: a.email }")],
    ["return h(user).contact", helper("h", "a: User", "return { contact: a.email }")],
    ["return h(user.email)", identity],
    ["return step h(user.email)", identity],
    ["return h(a: user.email)", identity],
    ["return h(user)", helper("h", "a: User", "return g(a)") + helper("g", "b: User", "return { wrapped: b.email }")],
    ["return h(user)", helper("h", "a: User", "if a.flag {\nreturn 1\n}\nreturn a.email")],
    ["let z = h(left)\nreturn 1", helper("h", "a: Int", "let r = Response.ok({ email: a })\nreturn 1")],
    ["return h(left)", helper("h", "email: Int", "return email")],
  ]) await refuses(body, -1, { extra });
});

test("recursive, ambiguous and unverifiable helper calls fail closed", async () => {
  const identity = helper("h", "a: Int", "return a");
  for (const [body, extra] of [
    ["return h(left)", helper("h", "a: Int", "return h(a)")],
    ["return h(left)", helper("h", "a: Int", "return g(a)") + helper("g", "b: Int", "return h(b)")],
    ["return kernel(user, flag, left)", ""],
    ["let z = h(left)\nreturn 1", helper("h", "a: Int", "return h(a)")],
    ["return h(left)", identity + identity],
    ["let h = 1\nreturn h(left)", identity],
    ["return h()", identity],
    ["return h(left, left)", identity],
    ["return h(b: left)", identity],
    ["return h(a: left, a: left)", helper("h", "a: Int, b: Int", "return a")],
    ["return h(left)", helper("h", "a: Int", "let x = a")],
    ["return h(left)", helper("h", "a: Int", "return missing")],
    ["return h(user)", helper("h", "a: User", "return a")],
  ]) await refuses(body, 0, { extra });

  let chain = "";
  for (let i = 0; i < 9; i++) chain += helper("h" + i, "a: Int", i === 8 ? "return a" : "return h" + (i + 1) + "(a)");
  await accepts("return h1(left)", { extra: chain });
  await refuses("return h0(left)", 0, { extra: chain });
});

test("renamed, nested and updated record fields retain denied data", async () => {
  for (const body of [
    "let r = { contact: user.email }\nreturn r.contact",
    "let r = { outer: { inner: [user.email] } }\nreturn r.outer.inner",
    "let r = { contact: user.email }\nreturn { other: r }",
    "let r = { name: left }\nlet s = { ...r, contact: user.email }\nreturn s.contact",
    "let r = { contact: user.email }\nlet s = { ...r, name: left }\nreturn s.contact",
    "let r = { name: left }\nlet s = { ...r, ...{ contact: user.email } }\nreturn s.contact",
    "let r = { contact: user.email }\nreturn r.contact.toString()",
  ]) await refuses(body, -1);

  await accepts("let r = { name: left }\nlet s = { ...r, contact: user.email }\nreturn s.name");
  await accepts("let r = { contact: user.email }\nlet s = { ...r, contact: left }\nreturn s.contact");
  await refuses("let r = { ...user, name: left }\nreturn r.name", 0);

  await refuses("let r = { profile: user.data }\nreturn r.profile.code", -1, { denied: "profile.code" });
  await refuses("let profile = user.data\nreturn profile.code", -1, { denied: "profile.code" });
  await refuses("let r = { profile: { code: user.data, other: left } }\nreturn r.profile", -1, { denied: "profile.code" });
  await refuses("return h(user.data)", -1, { denied: "profile.code", extra: helper("h", "profile: User", "return profile.code") });
  await accepts("let r = { profile: { code: user.data, other: left } }\nreturn r.profile.other", { denied: "profile.code" });
});

test("external results and conversions do not release denied or opaque data", async () => {
  for (const body of [
    "let x = External.make(user.email)\nreturn x.name",
    "let x = External.make({ contact: user.email })\nreturn { other: x.name }",
    "let x = External.make(user.email)\nlet y = External.other(x)\nreturn y.name",
    "let x = user.email.transform()\nreturn x.name",
    "let x = External.make({ email: 1 })\nreturn x.name",
    "return External.make(email: left).name",
    "let x = External.make(user.email)\nreturn x.toString()",
    "let x = External.make(user.email)\nreturn x.length()",
    "let x = External.make(user.email)\nreturn x.name + 1",
  ]) await refuses(body, -1);

  for (const body of [
    "return user.toString()",
    "return user.length()",
    "let x = External.make(left)\nreturn x.toString()",
    "let x = External.make(left)\nreturn x.length()",
    "let x = { name: left }\nreturn x.toString()",
    "let x = External.make(user)\nreturn x.name",
    "let x = External.make({ wrapped: user })\nreturn x.name",
    "let x = External.make(missing)\nreturn x.name",
    "return missing.toString()",
  ]) await refuses(body, 0);

  for (const body of [
    "return left.toString()",
    "return user.name.toString()",
    "return user.name.length()",
    "return [left, 2].length()",
    "let x = External.make(user.name)\nreturn x.name",
    "let x = External.make(redact(user.email))\nreturn x.name",
    "let x = External.make(left)\nlet y = External.other(x)\nreturn y.name",
  ]) await accepts(body);
});

function exposureSource(body, { exposes = "name status", denies = null, extra = "" } = {}) {
  return [
    "@version 1",
    extra,
    "pure flow kernel(user: User, flag: Bool, left: Int) -> Int",
    "contract {",
    'intent { "Compute a value." }',
    "effects {}",
    "response {",
    "exposes { " + exposes + " }",
    ...(denies === null ? [] : ["denies { " + denies + " }"]),
    "}",
    "}",
    "{",
    body,
    "}",
    "",
  ].join("\n");
}

test("response.exposes allows only declared output fields", async () => {
  for (const body of [
    "return { name: user.username, status: 1 }",
    "return { name: left }",
    "return {}",
    "let r = { name: user.username }\nreturn Ok(Response.ok(r))",
    "return [{ name: 1 }, { status: 2 }]",
    "if flag {\nreturn { name: 1 }\n}\nreturn { status: 2 }",
  ]) {
    let text = exposureSource(body);
    if (body.includes("return Ok(")) text = text.replace("-> Int", "-> Result<Response, Error>");
    else if (body === "return [{ name: 1 }, { status: 2 }]") text = text.replace("-> Int", "-> Array<Auto>");
    else if (body.includes("return {")) text = text.replace("-> Int", "-> Response");
    const c = await compileSource(text, options);
    assert.equal(c.ok, true, text + "\n" + JSON.stringify(c.diagnostics, (_, v) => typeof v === "bigint" ? String(v) : v));
  }

  const refused = [
    ["return { name: 1, other: 2 }", -1],
    ["return { other: redact(user.email) }", -1],
    ["let r = { other: 2 }\nlet s = r\nreturn s", -1],
    ["let r = { name: 1 }\nreturn { ...r, other: 2 }", -1],
    ["if flag {\nreturn { name: 1 }\n}\nreturn { other: 2 }", -1],
    ["mut r = { name: 1 }\nr = { other: 2 }\nreturn r", -1],
    ["return [{ name: 1 }, { other: 2 }]", -1],
    ["return Response.ok(other: 1)", -1],
    ["let r = Response.ok({ other: 1 })\nreturn { name: 1 }", -1],
    ["return left", 0],
    ["return user.name", 0],
    ["return user", 0],
    ["return External.make(left)", 0],
    ["return missing", 0],
    ["let r = { name: 1 }", 0],
  ];
  for (const [body, verdict] of refused) {
    const text = exposureSource(body);
    const c = await compileSource(text, options);
    withheld(c, text);
    assert.ok(c.diagnostics.some(d => d.code === "FUNGI-GOV-003" && d.verdict === verdict), text + "\n" + JSON.stringify(c.diagnostics, (_, v) => typeof v === "bigint" ? String(v) : v));
  }

  const denied = await compileSource(exposureSource("return { other: 2 }"), options);
  assert.ok(denied.diagnostics.some(d => d.name === "UNEXPOSED_DATA_IN_RESPONSE"));
  const empty = await compileSource(exposureSource("return { name: 1 }", { exposes: "" }), options);
  withheld(empty, "empty allowlist");
  const both = await compileSource(exposureSource("return { name: user.email }", { denies: "email" }), options);
  withheld(both, "denial remains enforced");
  assert.ok(both.diagnostics.some(d => d.name === "PROTECTED_DATA_IN_RESPONSE"));
});

test("response.exposes follows helper flows and dotted nested fields", async () => {
  const check = async (body, exposes, expected, extra = "") => {
    let text = exposureSource(body, { exposes, extra });
    if (expected === 1) text = text.replaceAll("-> Int\ncontract", "-> Response\ncontract");
    const c = await compileSource(text, options);
    if (expected === 1) assert.equal(c.ok, true, text + "\n" + JSON.stringify(c.diagnostics, (_, v) => typeof v === "bigint" ? String(v) : v));
    else {
      withheld(c, text);
      assert.ok(c.diagnostics.some(d => d.code === "FUNGI-GOV-003" && d.verdict === expected), text + "\n" + JSON.stringify(c.diagnostics, (_, v) => typeof v === "bigint" ? String(v) : v));
    }
  };
  await check("return h(left)", "name", 1, helper("h", "a: Int", "return { name: a }"));
  await check("return h(left)", "name", -1, helper("h", "a: Int", "return { other: a }"));
  await check("return step h(left)", "name", -1, helper("h", "a: Int", "return { other: a }"));
  await check("let z = h(left)\nreturn { name: 1 }", "name", -1, helper("h", "a: Int", "let r = Response.ok({ other: a })\nreturn 1"));
  await check("return h(left)", "name", 0, helper("h", "a: Int", "return h(a)"));
  await check("return { profile: { name: user.name } }", "profile.name", 1);
  await check("return { profile: { name: user.name, other: 1 } }", "profile.name", -1);
  await check("return { profile: user.profile }", "profile.name", 0);
  await check("return { profile: { name: user.name, other: 1 } }", "profile", 1);
  await check("return { name: 1 }", "name", 1);

  const parsed = parseProgram(exposureSource("return { name: 1 }"), "kernel.fungi", { requireVersionHeader: true });
  const flow = parsed.ast.children.find(n => n.kind === "pureFlowDecl");
  const section = flow.children.find(n => n.kind === "contractDecl").children.find(n => n.value === "response:block");
  section.children[0].value = "exposes:";
  assert.ok(checkResponseDenials(parsed.ast).some(d => d.code === "FUNGI-GOV-003" && d.verdict === 0));

  const text = exposureSource("return { other: 1 }");
  const p2 = parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
  assert.throws(() => emitGIR(p2.ast, p2.flows ?? [], []), { code: "FUNGI-GOV-003" });
});

test("tampered policy artifacts are refused", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-response-denial-"));
  try {
    const copy = path.join(dir, "response-denial");
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(copy, sub), { recursive: true });
    const files = ["host/index.mjs", "src/response_denial.fungi", "wasm/response_denial.wat", "wasm/response_denial.wasm"];
    for (const f of files) fs.copyFileSync(path.join(root, f), path.join(copy, f));
    const isolated = await import(pathToFileURL(path.join(copy, "host", "index.mjs")).href);
    const parsed = parseProgram(source("return left"), "kernel.fungi", { requireVersionHeader: true });
    assert.deepEqual(isolated.checkResponseDenials(parsed.ast), []);
    for (const name of files.slice(1)) {
      const original = fs.readFileSync(path.join(copy, name));
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(path.join(copy, name), changed);
      const ds = isolated.checkResponseDenials(parsed.ast);
      assert.equal(ds.length, 1);
      assert.equal(ds[0].code, "FUNGI-GOV-003");
      assert.match(ds[0].message, /artifact pin mismatch/);
      fs.writeFileSync(path.join(copy, name), original);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "response_denial.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 77);
  assert.equal(r.behavioral.killed, 77);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
