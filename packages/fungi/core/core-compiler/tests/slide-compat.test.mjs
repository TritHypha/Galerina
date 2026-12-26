// slide-compat.test.mjs - Bounded SLIDE V2-A/C/D compatibility, passive-public boundary, and mutation tests.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as host from "../host/slide-compat.mjs";
import * as backend from "../wasm/slide-compat-backend.mjs";
import { buildSlideCompat, compileSource } from "../wasm/build-slide-compat.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const REPO = path.resolve(ROOT, "..", "..", "..", "..");
const NAME = "compiler_slide_compat_policy";
const HOST_URL = pathToFileURL(path.join(ROOT, "host", "slide-compat.mjs")).href;
const BACKEND_URL = pathToFileURL(path.join(ROOT, "wasm", "slide-compat-backend.mjs")).href;
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel));
const policy = read("src/" + NAME + ".fungi").toString("utf8");

const grant = (challenge) => ({ ...challenge, authorizationK3: 1 });
const FORBIDDEN = ["executeFlow", "executeFlowSync", "tryPureFlowSync", "executeWASMFlow",
  "admitAndInstantiate", "invokeAdmittedExport", "createHostRuntime"];

// Each isolated import gets its own backend controls and optional host mutation.
const cases = new Map();
let sequence = 0;
const CONTROL = Symbol.for("galerina.slide-compat.test-controls");
globalThis[CONTROL] = cases;
globalThis[Symbol.for("galerina.slide-compat.test-replay")] = new Map();

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL) {
      const parent = new URL(context.parentURL);
      const id = parent.searchParams.get("scase");
      if (id !== null && specifier === "../wasm/slide-compat-backend.mjs") {
        return { url: BACKEND_URL + "?scase=" + id, shortCircuit: true };
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (!url.startsWith("file:")) return nextLoad(url, context);
    const u = new URL(url);
    const id = u.searchParams.get("scase");
    if (id === null) return nextLoad(url, context);
    const control = cases.get(id);
    u.search = "";
    if (u.href === HOST_URL) {
      let source = fs.readFileSync(fileURLToPath(u), "utf8");
      if (control.hostMutation) {
        const list = Array.isArray(control.hostMutation[0]) ? control.hostMutation : [control.hostMutation];
        for (const [from, to] of list) source = replaceOnce(source, from, to);
      }
      if (control.policyDir) {
        source = replaceOnce(source, 'new URL("../" + rel, import.meta.url)',
          "new URL(rel, " + JSON.stringify(pathToFileURL(control.policyDir + path.sep).href) + ")");
      }
      return { format: "module", source, shortCircuit: true };
    }
    if (u.href === BACKEND_URL) {
      const source = [
        "import * as base from " + JSON.stringify(BACKEND_URL) + ";",
        "const replay = globalThis[Symbol.for('galerina.slide-compat.test-replay')];",
        "function encode(k, v) {",
        "  if (v instanceof Map) return { map: [...v] };",
        "  if (v instanceof Uint8Array) return { bytes: Buffer.from(v).toString('hex') };",
        "  return v;",
        "}",
        "const c = globalThis[Symbol.for('galerina.slide-compat.test-controls')].get(" + JSON.stringify(id) + ");",
        "export const RUNTIME_PINS = base.RUNTIME_PINS;",
        "export async function publicCompiler() {",
        "  const p = await base.publicCompiler();",
        "  c.publicReads++;",
        "  if (c.expose && (!c.exposeOnRelease || c.publicReads > 1)) return { ...p, [c.expose]: () => {} };",
        "  return p;",
        "}",
        "export function readRuntimeSources() {",
        "  const s = base.readRuntimeSources();",
        "  c.sourceReads++;",
        "  if (c.changeSource && (!c.changeOnRelease || c.sourceReads > 1)) {",
        "    return s.map((x) => x.file === c.changeSource.file ? { file: x.file, text: c.changeSource.edit(x.text) } : x);",
        "  }",
        "  return s;",
        "}",
        "export function readFixtures() {",
        "  const b = Buffer.from(base.readFixtures());",
        "  if (c.changeFixture) b[b.length - 2] ^= 1;",
        "  return b;",
        "}",
        "export async function independentReference() {",
        "  if (c.missingReference) return undefined;",
        "  const r = await base.independentReference();",
        "  if (c.changeReference) return { ...r, v2c: Buffer.alloc(0) };",
        "  if (c.changeDifferential) return { ...r, executeV2D(...args) { return { ...r.executeV2D(...args), value: 12345 }; } };",
        "  return r;",
        "}",
        "async function preparedRuntime(sources) {",
        "  const key = 'prepared';",
        "  if (!replay.has(key)) replay.set(key, await base.prepareRuntime(sources));",
        "  return replay.get(key);",
        "}",
        "export async function prepareRuntime(sources) {",
        "  c.prepared++;",
        "  const r = await preparedRuntime(sources);",
        "  return {",
        "    async execute(name, entries) {",
        "      c.executions++;",
        "      const key = JSON.stringify([name, entries], encode);",
        "      let value;",
        "      if (replay.has(key)) value = structuredClone(replay.get(key));",
        "      else {",
        "        value = await r.execute(name, entries);",
        "        replay.set(key, structuredClone(value));",
        "      }",
        "      return c.transform ? c.transform(name, value, entries) : value;",
        "    },",
        "    close() { c.closed++; },",
        "  };",
        "}",
      ].join("\n");
      return { format: "module", source, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

function replaceOnce(source, from, to) {
  const at = source.indexOf(from);
  assert.notEqual(at, -1, "mutation target missing: " + from);
  assert.equal(source.indexOf(from, at + from.length), -1, "mutation target ambiguous: " + from);
  return source.slice(0, at) + to + source.slice(at + from.length);
}

async function isolated(options = {}) {
  const id = String(++sequence);
  const control = { publicReads: 0, sourceReads: 0, prepared: 0, executions: 0, closed: 0, ...options };
  cases.set(id, control);
  const mod = await import(HOST_URL + "?scase=" + id);
  return { mod, control };
}

function withheld(result, verdict, reason) {
  assert.equal(result.admitted, false, JSON.stringify(result));
  assert.equal(result.authorityReleased, false);
  assert.deepEqual(result.checks, []);
  if (verdict !== undefined) assert.equal(result.verdict, verdict, JSON.stringify(result));
  if (reason !== undefined) assert.deepEqual(result.reasons, [reason]);
}


test("public compiler keeps raw execution absent and the verifier exports no raw executor", async () => {
  const compiler = await backend.publicCompiler();
  for (const name of FORBIDDEN) {
    assert.equal(Object.hasOwn(compiler, name), false, name);
    assert.equal(host.checkPassivePublicCompiler({ ...compiler, [name]: () => {} }), -1, name);
  }
  assert.equal(typeof compiler.run, "function");
  assert.equal(host.checkPassivePublicCompiler(compiler), 1);
  assert.equal(host.checkPassivePublicCompiler(undefined), 0);
  assert.equal(host.checkPassivePublicCompiler(new Proxy(compiler, {})), -1);
  for (const name of FORBIDDEN) assert.equal(Object.hasOwn(host, name), false, name);
  assert.equal(Object.hasOwn(backend, "executeFlow"), false);
});

test("policy rebuilds byte-identically twice as a pinned zero-import WASM module", async () => {
  const a = await buildSlideCompat();
  const b = await buildSlideCompat();
  assert.deepEqual(a, b);
  const wasm = read("wasm/" + NAME + ".wasm");
  assert.equal(wasm.length, host.SLIDE_COMPAT_WASM_PIN.bytes);
  assert.equal(sha(wasm), host.SLIDE_COMPAT_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(wasm)).length, 0);
  assert.equal(a.imports, 0);
});

test("all five original scenarios pass with full Int32 Option values and bounded V2-C/D execution", async () => {
  const phases = [];
  const nonces = [];
  const result = await host.runSlideCompatibility({
    authorize(c) {
      phases.push(c.phase);
      nonces.push(c.nonce);
      assert.equal(Object.isFrozen(c), true);
      return grant(c);
    },
  });
  assert.equal(result.verdict, 1, JSON.stringify(result));
  assert.equal(result.admitted, true);
  assert.equal(result.executed, true);
  assert.equal(result.authorityReleased, false);
  assert.deepEqual(phases, ["execute", "release"]);
  assert.notEqual(nonces[0], nonces[1]);
  const names = result.checks.map((c) => c.name);
  for (const profile of ["V2-A", "V2-C", "V2-D"]) {
    for (const value of [-2147483648, -1, 0, 2147483647]) assert.ok(names.includes(profile + " present " + value));
    assert.ok(names.includes(profile + " absent 0"));
    assert.ok(names.includes(profile + " malformed"));
  }
  for (const name of ["V2-C success", "V2-C bounds -1", "V2-C step budget refusal",
    "V2-D index -1 {}", "V2-D index 2 {}", 'V2-D index 1 {"memory":11}']) {
    assert.ok(names.includes(name), name);
  }
  assert.equal(result.checks.length, 56);
  assert.ok(result.checks.every((c) => c.verdict === 1));
});

test("restricted backend refuses arbitrary flows, altered sources, and use after close", async () => {
  const sources = backend.readRuntimeSources();
  const runtime = await backend.prepareRuntime(sources);
  await assert.rejects(runtime.execute("answer", []), /SLIDE_COMPAT_FLOW/);
  runtime.close();
  await assert.rejects(runtime.execute("emptySLIDEV2AValueStore", []), /SLIDE_COMPAT_FLOW/);
  const altered = sources.map((s, i) => i === 0 ? { ...s, text: s.text + "\n" } : s);
  await assert.rejects(backend.prepareRuntime(altered), /SLIDE_COMPAT_SOURCE/);
});

test("missing, denied, replayed, and malformed authorization withhold execution", async () => {
  const { mod, control } = await isolated();
  withheld(await mod.runSlideCompatibility(undefined), 0, "AUTHORIZATION");
  withheld(await mod.runSlideCompatibility({}), 0, "AUTHORIZATION");
  withheld(await mod.runSlideCompatibility({ authorize: () => undefined }), 0, "AUTHORIZATION");
  withheld(await mod.runSlideCompatibility({ authorize: (c) => ({ ...grant(c), authorizationK3: 0 }) }), 0, "AUTHORIZATION");
  withheld(await mod.runSlideCompatibility({ authorize: (c) => ({ ...grant(c), authorizationK3: -1 }) }), -1, "AUTHORIZATION");
  for (const key of ["action", "phase", "nonce", "sourceHash", "artifactHash"]) {
    withheld(await mod.runSlideCompatibility({ authorize: (c) => ({ ...grant(c), [key]: "stale" }) }), -1, "AUTHORIZATION");
  }
  withheld(await mod.runSlideCompatibility({ authorize: () => { throw new Error("unavailable"); } }), -1, "AUTHORIZATION");
  assert.equal(control.prepared, 0);

  let first;
  const replay = await isolated();
  withheld(await replay.mod.runSlideCompatibility({
    authorize(c) {
      if (!first) { first = grant(c); return first; }
      return first;
    },
  }), -1, "VERIFICATION_WITHHELD");
  assert.equal(replay.control.closed, 1);
});

test("closed input rejects accessors, proxies, surplus fields, and unbounded budgets", async () => {
  const { mod, control } = await isolated();
  let reads = 0;
  const accessor = {};
  Object.defineProperty(accessor, "authorize", { enumerable: true, get() { reads++; return grant; } });
  withheld(await mod.runSlideCompatibility(accessor), -1, "INPUT_INVALID");
  assert.equal(reads, 0);
  withheld(await mod.runSlideCompatibility(new Proxy({}, {})), -1, "INPUT_INVALID");
  withheld(await mod.runSlideCompatibility({ authorize: grant, source: "pure flow x() -> Int { return 1 }" }), -1, "INPUT_INVALID");
  withheld(await mod.runSlideCompatibility(JSON.parse('{"__proto__":{"authorize":1}}')), -1, "INPUT_INVALID");

  const defaults = host.SLIDE_COMPAT_DEFAULT_BUDGETS;
  for (const [key, value] of [["steps", 0], ["steps", 113], ["copies", -1], ["copies", 4097],
    ["depth", 5], ["memory", 13], ["guards", 2], ["steps", 1.5], ["memory", 2147483648n]]) {
    withheld(await mod.runSlideCompatibility({ authorize: grant, budgets: { ...defaults, [key]: value } }), -1, "BUDGET_INVALID");
  }
  const missing = { ...defaults };
  delete missing.memory;
  withheld(await mod.runSlideCompatibility({ authorize: grant, budgets: missing }), 0, "BUDGET_MISSING");
  assert.equal(control.prepared, 0);
});

test("exposed public execution, sentinel regressions, and changed sources or fixtures stop before execution", async () => {
  for (const name of FORBIDDEN) {
    const x = await isolated({ expose: name });
    withheld(await x.mod.runSlideCompatibility({ authorize: grant }), -1, "PASSIVE_PUBLIC_BOUNDARY");
    assert.equal(x.control.prepared, 0);
  }
  const changes = [
    [{ file: "slide-v2c-runtime.fungi", edit: (s) => s + "\n// 2147483649\n" }, "OPTION_ENCODING"],
    [{ file: "slide-v2a-runtime.fungi", edit: (s) => s.replace(/(pure flow slideV2AStoreRead\([\s\S]*?\) -> )Option<Int>/, "$1Int") }, "OPTION_ENCODING"],
    [{ file: "slide-v2d-runtime.fungi", edit: (s) => s + "\n// changed\n" }, "SOURCE_BINDING"],
  ];
  for (const [changeSource, reason] of changes) {
    const x = await isolated({ changeSource });
    withheld(await x.mod.runSlideCompatibility({ authorize: grant }), -1, reason);
    assert.equal(x.control.prepared, 0);
  }
  for (const [options, verdict] of [[{ changeFixture: true }, -1], [{ changeReference: true }, -1], [{ missingReference: true }, 0]]) {
    const x = await isolated(options);
    withheld(await x.mod.runSlideCompatibility({ authorize: grant }), verdict, "FIXTURE_BINDING");
    assert.equal(x.control.prepared, 0);
  }
});

test("tampered policy artifacts fail closed", async () => {
  for (const rel of ["src/" + NAME + ".fungi", "wasm/" + NAME + ".wat", "wasm/" + NAME + ".wasm", "wasm/slide-compat-manifest.json"]) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-slide-compat-"));
    try {
      for (const f of ["src/" + NAME + ".fungi", "wasm/" + NAME + ".wat", "wasm/" + NAME + ".wasm", "wasm/slide-compat-manifest.json"]) {
        fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
        fs.copyFileSync(path.join(ROOT, f), path.join(dir, f));
      }
      const target = path.join(dir, rel);
      const data = fs.readFileSync(target);
      data[data.length - 1] ^= 1;
      fs.writeFileSync(target, data);
      const x = await isolated({ policyDir: dir });
      withheld(await x.mod.runSlideCompatibility({ authorize: grant }), -1, "POLICY_INTEGRITY");
      assert.equal(x.control.prepared, 0);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

function mutateRecord(value, changes) {
  const fields = new Map(value.fields);
  for (const [k, v] of Object.entries(changes)) fields.set(k, { ...fields.get(k), value: v });
  return { ...value, fields };
}

const runtimeFaults = [
  ["bare Int32 minimum", (name, value) => name === "slideV2CRuntimeRead" && value.__tag === "some" ? value.value : value],
  ["absent slot reported present", (name, value) => name === "slideV2AStoreRead" && value.__tag === "none"
    ? { __tag: "some", value: { __tag: "int", value: 0 } } : value],
  ["changed V2-C result", (name, value) => name === "executeSLIDEV2CWithAllBudgets" && value.fields.get("status").value === "SUCCEEDED"
    ? mutateRecord(value, { value: 9 }) : value],
  ["released authority", (name, value) => name === "executeSLIDEV2DWithAllBudgets"
    ? mutateRecord(value, { authorityReleased: true }) : value],
  ["budget refusal turned into success", (name, value) => name === "executeSLIDEV2DWithAllBudgets" && value.fields.get("status").value === "REFUSED"
    ? mutateRecord(value, { status: "SUCCEEDED" }) : value],
];

test("runtime deviations and changes before release withhold the verification result", async () => {
  for (const [label, transform] of runtimeFaults) {
    const x = await isolated({ transform });
    const result = await x.mod.runSlideCompatibility({ authorize: grant });
    withheld(result, -1, "VERIFICATION_WITHHELD");
    assert.equal(x.control.closed, 1, label);
  }
  for (const options of [
    { changeDifferential: true },
    { expose: "executeFlow", exposeOnRelease: true },
    { changeSource: { file: "slide-v2d-runtime.fungi", edit: (s) => s + "\n" }, changeOnRelease: true },
  ]) {
    const x = await isolated(options);
    withheld(await x.mod.runSlideCompatibility({ authorize: grant }), -1, "VERIFICATION_WITHHELD");
  }
  const lower = await host.runSlideCompatibility({
    authorize: grant,
    budgets: { ...host.SLIDE_COMPAT_DEFAULT_BUDGETS, steps: 1 },
  });
  withheld(lower, -1, "VERIFICATION_WITHHELD");
});

function instantiate(compiled) {
  const mod = new WebAssembly.Module(compiled.wasm);
  assert.equal(WebAssembly.Module.imports(mod).length, 0);
  return new WebAssembly.Instance(mod).exports;
}

// Independent expected values for the policy's decision table.
function expectedAnd(values) {
  if (values.some((v) => v !== 0 && v !== 1)) return -1;
  if (values.some((v) => v === 0)) return 0;
  return 1;
}

function checkPolicy(ex) {
  const k3 = [-1, 0, 1, 2];
  for (const v of k3) {
    assert.equal(ex.scEvidenceK3(v), expectedAnd([v]));
    assert.equal(ex.scInt32K3(v), expectedAnd([v]));
    for (const w of k3) {
      assert.equal(ex.scAndK3(v, w), expectedAnd([v, w]));
      assert.equal(ex.scEncodingK3(v, w), expectedAnd([v, w]));
    }
  }
  const good = [112, 4096, 4, 12, 1];
  assert.equal(ex.scBudgetK3(...good), 1);
  assert.equal(ex.scBudgetK3(1, 0, 0, 0, 0), 1);
  const bad = [[0, 0], [0, 113], [1, -1], [1, 4097], [2, -1], [2, 5], [3, -1], [3, 13], [4, -1], [4, 2]];
  for (const [i, v] of bad) {
    const args = [...good];
    args[i] = v;
    assert.equal(ex.scBudgetK3(...args), -1, JSON.stringify(args));
  }
  for (const v of [-2147483648, -1, 0, 1, 2147483647]) {
    assert.equal(ex.scSlotK3(1, 1, 1, v, v), 1);
    assert.equal(ex.scSlotK3(1, 0, 1, v, v), -1);
    assert.equal(ex.scSlotK3(-1, 1, 1, v, v), -1);
    assert.equal(ex.scSlotK3(0, 1, 1, v, v), 0);
  }
  assert.equal(ex.scSlotK3(1, 1, 1, -2147483648, 0), -1);
  assert.equal(ex.scSlotK3(1, 0, 0, 0, 0), 1);
  assert.equal(ex.scSlotK3(1, 1, 0, 0, 0), -1);
  assert.equal(ex.scSlotK3(1, 0, 2, 0, 0), -1);
  for (const [name, count] of [["scAdmissionK3", 8], ["scResultK3", 4]]) {
    const all = Array(count).fill(1);
    assert.equal(ex[name](...all), 1, name);
    for (let i = 0; i < count; i++) {
      for (const v of [-1, 0, 2]) {
        const args = [...all];
        args[i] = v;
        assert.equal(ex[name](...args), expectedAnd(args), name + " " + JSON.stringify(args));
      }
    }
  }
}

function inFlow(name, from, to) {
  const start = policy.indexOf("pure flow " + name + "(");
  assert.notEqual(start, -1, name);
  const next = policy.indexOf("\npure flow ", start + 1);
  const end = next < 0 ? policy.length : next;
  return policy.slice(0, start) + replaceOnce(policy.slice(start, end), from, to) + policy.slice(end);
}

test("targeted .fungi and WASM policy mutants are all killed", async (t) => {
  checkPolicy(host.loadSlideCompatPolicy());
  const mutants = [
    ["unknown evidence allowed", "scEvidenceK3", "0 => return 0", "0 => return 1"],
    ["malformed evidence allowed", "scEvidenceK3", "_ => return -1", "_ => return 1"],
    ["denial ignored", "scAndK3", "if x == -1 { return -1 }", "if x == -1 { return 1 }"],
    ["unknown ignored", "scAndK3", "if y == 0 { return 0 }", "if y == 0 { return 1 }"],
    ["Option reader requirement removed", "scEncodingK3", "scAndK3(optionReaders, sentinelFree)", "scAndK3(1, sentinelFree)"],
    ["sentinel requirement removed", "scEncodingK3", "scAndK3(optionReaders, sentinelFree)", "scAndK3(optionReaders, 1)"],
    ["step ceiling removed", "scBudgetK3", "steps > 112", "steps > 113"],
    ["zero steps admitted", "scBudgetK3", "steps < 1", "steps < 0"],
    ["copy ceiling removed", "scBudgetK3", "copies > 4096", "copies > 4097"],
    ["depth ceiling removed", "scBudgetK3", "depth > 4", "depth > 5"],
    ["memory ceiling removed", "scBudgetK3", "memory > 12", "memory > 13"],
    ["guard ceiling removed", "scBudgetK3", "guards > 1", "guards > 2"],
    ["invalid carrier admitted", "scInt32K3", "return scEvidenceK3(carrier)", "return 1"],
    ["bare integer slot admitted", "scSlotK3", "if e != 1 { return e }", "if e != 1 { return 1 }"],
    ["slot value mismatch admitted", "scSlotK3", "if actual == expected { return 1 }", "if actual == expected { return 1 }\n    return 1"],
    ["absent slot admitted as present", "scSlotK3", "if present == 0 { return 1 }", "if present == 0 { return 1 }\n  if present == 1 { return 1 }"],
    ["passive-public admission bypass", "scAdmissionK3", "scAndK3(passivePublic, scEncodingK3(optionReaders, sentinelFree))", "scAndK3(1, scEncodingK3(optionReaders, sentinelFree))"],
    ["encoding admission bypass", "scAdmissionK3", "scAndK3(passivePublic, scEncodingK3(optionReaders, sentinelFree))", "scAndK3(passivePublic, 1)"],
    ["source binding bypass", "scAdmissionK3", "scAndK3(sourceBinding, fixtureBinding)", "scAndK3(1, fixtureBinding)"],
    ["fixture binding bypass", "scAdmissionK3", "scAndK3(sourceBinding, fixtureBinding)", "scAndK3(sourceBinding, 1)"],
    ["integrity bypass", "scAdmissionK3", "scAndK3(scAndK3(sourceBinding, fixtureBinding), integrity)", "scAndK3(scAndK3(sourceBinding, fixtureBinding), 1)"],
    ["budget admission bypass", "scAdmissionK3", "scAndK3(budget, authorization)", "scAndK3(1, authorization)"],
    ["authorization admission bypass", "scAdmissionK3", "scAndK3(budget, authorization)", "scAndK3(budget, 1)"],
    ["failed verification released", "scResultK3", "scAndK3(verification, authorityWithheld)", "scAndK3(1, authorityWithheld)"],
    ["released authority ignored", "scResultK3", "scAndK3(verification, authorityWithheld)", "scAndK3(verification, 1)"],
    ["final passive-public bypass", "scResultK3", "scAndK3(passivePublic, authorization)", "scAndK3(1, authorization)"],
    ["final authorization bypass", "scResultK3", "scAndK3(passivePublic, authorization)", "scAndK3(passivePublic, 1)"],
  ];
  let killed = 0;
  for (const [label, name, from, to] of mutants) {
    const compiled = await compileSource(NAME, inFlow(name, from, to));
    const ex = instantiate(compiled);
    assert.throws(() => checkPolicy(ex), { name: "AssertionError" }, label);
    killed++;
  }
  assert.equal(killed, mutants.length);
  t.diagnostic("SLIDE compatibility policy mutants killed: " + killed + "/" + mutants.length);
});

test("targeted host-bypass mutants are all killed", async (t) => {
  const sentinel = { file: "slide-v2c-runtime.fungi", edit: (s) => s + "\n// 2147483649\n" };
  const mutants = [
    ["passive-public check bypass",
      ["if (publicK3 !== 1) return blocked(publicK3, \"PASSIVE_PUBLIC_BOUNDARY\");", ""],
      async (mod) => {
        withheld(await mod.runSlideCompatibility({ authorize: grant }), -1, "PASSIVE_PUBLIC_BOUNDARY");
      }, { expose: "executeFlow" }],
    ["complete passive-public bypass",
      [
        ["if (publicK3 !== 1) return blocked(publicK3, \"PASSIVE_PUBLIC_BOUNDARY\");", ""],
        ["publicK3, inspected.optionReaders", "1, inspected.optionReaders"],
      ],
      async (mod, control) => {
        withheld(await mod.runSlideCompatibility({ authorize: grant }), -1, "PASSIVE_PUBLIC_BOUNDARY");
        assert.equal(control.prepared, 0);
      }, { expose: "executeFlow" }],
    ["sentinel inspection bypass",
      ['if (text.split("_").join("").includes("2147483649")) sentinelFree = -1;', ""],
      async (mod) => {
        withheld(await mod.runSlideCompatibility({ authorize: grant }), -1, "OPTION_ENCODING");
      }, { changeSource: sentinel }],
    ["admission bypass",
      ["if (admission !== 1) {", "if (false && admission !== 1) {"],
      async (mod, control) => {
        withheld(await mod.runSlideCompatibility({}));
        assert.equal(control.prepared, 0);
      }, {}],
    ["authorization nonce bypass",
      ['for (const k of ["action", "phase", "nonce", "sourceHash", "artifactHash"]) {', 'for (const k of ["action", "phase", "sourceHash", "artifactHash"]) {'],
      async (mod) => {
        withheld(await mod.runSlideCompatibility({ authorize: (c) => ({ ...grant(c), nonce: "stale" }) }), -1, "AUTHORIZATION");
      }, {}],
    ["final authorization bypass",
      ['const finalAuth = await authorize(req.authorize, "release", binding, nonces);', "const finalAuth = 1;"],
      async (mod) => {
        withheld(await mod.runSlideCompatibility({
          authorize: (c) => c.phase === "release" ? { ...grant(c), authorizationK3: -1 } : grant(c),
        }), -1, "VERIFICATION_WITHHELD");
      }, {}],
    ["budget ceiling bypass",
      ['if (budgetK3 !== 1) return blocked(budgetK3, "BUDGET_INVALID");', ""],
      async (mod) => {
        withheld(await mod.runSlideCompatibility({
          authorize: grant, budgets: { ...host.SLIDE_COMPAT_DEFAULT_BUDGETS, memory: 13 },
        }), -1, "BUDGET_INVALID");
      }, {}],
    ["bare integer accepted as Option",
      ["return { encoding: -1, present: -1, value: 0 };",
        'if (v && v.__tag === "int") return { encoding: 1, present: 1, value: v.value };\n  return { encoding: -1, present: -1, value: 0 };'],
      async (mod) => {
        withheld(await mod.runSlideCompatibility({ authorize: grant }), -1, "VERIFICATION_WITHHELD");
      }, { transform: runtimeFaults[0][1] }],
    ["failed verification released",
      ["if (final !== 1) {", "if (false && final !== 1) {"],
      async (mod) => {
        withheld(await mod.runSlideCompatibility({ authorize: grant }), -1, "VERIFICATION_WITHHELD");
      }, { changeDifferential: true }],
    ["independent reference bypass",
      ["matches(out, expected) && same(out, independent)", "matches(out, expected)"],
      async (mod) => {
        withheld(await mod.runSlideCompatibility({ authorize: grant }), -1, "VERIFICATION_WITHHELD");
      }, { changeDifferential: true }],
    ["source binding bypass",
      ["if (bytes.length !== pin.bytes || sha(bytes) !== pin.sha256) sourceBinding = -1;", ""],
      async (mod) => {
        withheld(await mod.runSlideCompatibility({ authorize: grant }), -1, "SOURCE_BINDING");
      }, { changeSource: { file: "slide-v2d-runtime.fungi", edit: (s) => s + "\n// changed\n" } }],
    ["fixture binding bypass",
      ["let fixtureBinding = sha(fixtureBytes) === FIXTURE_SHA256 ? 1 : -1;", "let fixtureBinding = 1;"],
      async (mod) => {
        withheld(await mod.runSlideCompatibility({ authorize: grant }), -1, "FIXTURE_BINDING");
      }, { changeFixture: true }],
    ["final source change bypass",
      ["const finalBinding = finalHash === binding.sourceHash && sha(Buffer.from(backend.readFixtures())) === FIXTURE_SHA256 ? 1 : -1;",
        "const finalBinding = 1;"],
      async (mod) => {
        withheld(await mod.runSlideCompatibility({ authorize: grant }), -1, "VERIFICATION_WITHHELD");
      }, { changeSource: { file: "slide-v2d-runtime.fungi", edit: (s) => s + "\n" }, changeOnRelease: true }],
  ];

  let killed = 0;
  let total = 0;
  for (const [label, mutation, probe, options] of mutants) {
    total++;
    // Confirm the unmutated host satisfies the same probe.
    const normal = await isolated(options);
    await probe(normal.mod, normal.control);
    const x = await isolated({ ...options, hostMutation: mutation });
    await assert.rejects(probe(x.mod, x.control), { name: "AssertionError" }, label);
    killed++;
  }

  {
    total++;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-slide-compat-"));
    try {
      for (const f of ["src/" + NAME + ".fungi", "wasm/" + NAME + ".wat", "wasm/" + NAME + ".wasm", "wasm/slide-compat-manifest.json"]) {
        fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
        fs.copyFileSync(path.join(ROOT, f), path.join(dir, f));
      }
      // Change the manifest only; the WASM itself remains valid.
      fs.appendFileSync(path.join(dir, "wasm", "slide-compat-manifest.json"), " ");
      const probe = async (mod) => {
        assert.throws(() => mod.loadSlideCompatPolicy(), /SLIDE_COMPAT_POLICY_INTEGRITY/);
      };
      await probe((await isolated({ policyDir: dir })).mod);
      const x = await isolated({
        policyDir: dir,
        hostMutation: ['if ((bytes !== 0 && data.length !== bytes) || sha(data) !== digest) throw new Error("SLIDE_COMPAT_POLICY_INTEGRITY");', ""],
      });
      await assert.rejects(probe(x.mod), { name: "AssertionError" });
      killed++;
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  assert.equal(killed, total);
  t.diagnostic("SLIDE compatibility host mutants killed: " + killed + "/" + total);
});

test("reintroduced runtime sentinel comparison is detected before execution", async () => {
  const changeSource = {
    file: "slide-v2c-runtime.fungi",
    edit(s) {
      const target = "if valueSlot.present == false {";
      assert.ok(s.includes(target));
      return s.replace(target, "if valueSlot.value == -2147483649 {");
    },
  };
  const x = await isolated({ changeSource });
  withheld(await x.mod.runSlideCompatibility({ authorize: grant }), -1, "OPTION_ENCODING");
  assert.equal(x.control.prepared, 0);
  const mutated = changeSource.edit(backend.readRuntimeSources().find((s) => s.file === changeSource.file).text);
  assert.equal(host.inspectSlideCompatSources(
    backend.readRuntimeSources().map((s) => s.file === changeSource.file ? { ...s, text: mutated } : s),
  ).sentinelFree, -1);
});

test("package exports and scripts point to the restricted verifier", () => {
  const pkg = JSON.parse(read("package.json").toString("utf8"));
  assert.equal(pkg.exports["./slide-compat"], "./host/slide-compat.mjs");
  assert.equal(pkg.scripts["test:slide-compat"], "node --test --test-concurrency=1 tests/slide-compat.test.mjs");
  assert.ok(fs.existsSync(path.join(REPO, "packages-ts", "galerina-core-compiler", "tests", "runtime-passive-public.test.mjs")));
});
