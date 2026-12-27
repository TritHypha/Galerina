import test, { beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { VERIFIED_IMPORT_RESOLUTION_WASM_PIN, loadVerifiedImportResolutionPolicy, checkVerifiedImports } from "../host/index.mjs";
import { buildVerifiedImportResolution } from "../wasm/build-wasm.mjs";
import { compileSource, checkSource } from "../../core-compiler/host/pipeline.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { emitGIR, emitVerifiedUnoptimizedGIR } from "../../core-compiler/host/gir.mjs";
import { girStructureDiagnostic } from "../../direct-gir-provenance/host/index.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repository = path.resolve(root, "../../../..");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "verified_import_resolution.fungi.mutations.json"), "utf8"));
const wat = fs.readFileSync(path.join(root, "wasm", "verified_import_resolution.wat"), "utf8");

let base;
let project;
let links;
beforeEach(() => {
  base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "galerina-verified-imports-")));
  project = path.join(base, "project");
  fs.mkdirSync(path.join(project, ".git"), { recursive: true });
  links = [];
});
afterEach(() => {
  for (const link of links) fs.unlinkSync(link);
  fs.rmSync(base, { recursive: true, force: true });
});

function put(name, text) {
  const file = path.join(project, ...name.split("/"));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
}
const mod = (...lines) => ["@version 1", ...lines, ""].join("\n");
const flow = (name, body = "return 1", prefix = "") =>
  prefix + "pure flow " + name + "() -> Int\ncontract {\n  intent { \"Return a test value.\" }\n  effects {}\n}\n{\n  " + body + "\n}";
const caller = (imports, body = "return exported()") => mod(...imports, flow("kernel", body));

function direct(text, file = path.join(project, "main.fungi")) {
  const parsed = parseProgram(text, file, { requireVersionHeader: true });
  return checkVerifiedImports(parsed.ast, file, { parse: parseProgram, structure: girStructureDiagnostic });
}

async function accepted(text, file = path.join(project, "main.fungi")) {
  put(path.relative(project, file).split(path.sep).join("/"), text);
  const parsed = parseProgram(text, file, { requireVersionHeader: true });
  assert.deepEqual(parsed.diagnostics.filter(d => d.severity === "error"), []);
  assert.ok(emitVerifiedUnoptimizedGIR(parsed.ast, parsed.flows, []).gir);
  for (const run of [compileSource, checkSource]) {
    const result = await run(text, { file, requireVersionHeader: true, governanceMode: "production", target: "gir" });
    assert.equal(result.ok, true, JSON.stringify(result.diagnostics));
  }
}

async function refused(text, code, file = path.join(project, "main.fungi")) {
  const parsed = parseProgram(text, file, { requireVersionHeader: true });
  assert.throws(() => emitGIR(parsed.ast, parsed.flows, []), error => {
    assert.equal(error.code, code, error.message + " " + JSON.stringify(error.diagnostics));
    return true;
  });
  assert.throws(() => emitGIR(structuredClone(parsed.ast), structuredClone(parsed.flows), [], {
    source: text, file, requireVersionHeader: true,
  }), { code });
  const results = [
    await compileSource(text, { file, requireVersionHeader: true, governanceMode: "production", target: "gir" }),
    await checkSource(text, { file, requireVersionHeader: true, governanceMode: "production", target: "gir" }),
    await compileSource(text, { file, requireVersionHeader: true, governanceMode: "production", target: "wasm-standalone", watSource: wat }),
  ];
  for (const result of results) {
    assert.equal(result.ok, false);
    assert.equal(result.gir, null);
    assert.equal(result.wasm, null);
    assert.ok(result.diagnostics.some(d => d.code === code && d.severity === "error"), code + " " + JSON.stringify(result.diagnostics));
  }
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildVerifiedImportResolution();
  const b = await buildVerifiedImportResolution();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "verified_import_resolution.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, VERIFIED_IMPORT_RESOLUTION_WASM_PIN.bytes);
  assert.equal(sha256(bytes), VERIFIED_IMPORT_RESOLUTION_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const ex = loadVerifiedImportResolutionPolicy();
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("explicit exports, legacy module declarations, types and diamond graphs are accepted", async () => {
  put("shared.fungi", mod(flow("common", "return 1", "export ")));
  put("lib/a.fungi", mod('import "../shared.fungi"', flow("exported", "return common()", "export "),
    flow("hidden", "return 2", "private "), "export record Pair {", "  x: Int", "}"));
  put("lib/b.fungi", mod('import "../shared.fungi"', flow("other", "return common()")));
  await accepted(caller(['import "./lib/a.fungi" // merge exported declarations', 'import "./lib/b.fungi"']));
  await accepted(caller(['import { exported, Pair } from "./lib/a.fungi"'],
    "let pair: Pair = Pair { x: 1 }\n  return exported()"));
  put("legacy.fungi", mod(flow("exported")));
  await accepted(caller(['import "./legacy.fungi"']));
});

test("private, unmarked and nested declarations cannot be imported", async () => {
  put("lib.fungi", mod(
    flow("exported", "return hidden()", "export "),
    flow("hidden", "return 2", "private "),
    flow("unmarked", "return 3"),
    "private record SecretRecord {\n  x: Int\n}",
    "export pure flow outer() -> Int\ncontract {\n  intent { \"Use a local function.\" }\n  effects {}\n}\n{\n  fn nested() -> Int {\n    return 1\n  }\n  return nested()\n}",
  ));
  await accepted(caller(['import "./lib.fungi"']));
  for (const name of ["hidden", "unmarked", "nested", "absent"]) {
    await refused(caller(['import "./lib.fungi"'], "return " + name + "()"), "FUNGI-MODULE-010");
    await refused(caller(['import { ' + name + ' } from "./lib.fungi"'], "return 1"), "FUNGI-MODULE-010");
  }
  await refused(mod('import "./lib.fungi"', "pure flow kernel(value: SecretRecord) -> Int {\n  return 1\n}"), "FUNGI-MODULE-010");
  await refused(caller(['import "./lib.fungi"'], "return SecretRecord { x: 1 }"), "FUNGI-MODULE-010");
  put("private-only.fungi", mod(flow("exported", "return 1", "private ")));
  await refused(caller(['import "./private-only.fungi"']), "FUNGI-MODULE-010");
  put("builtin.fungi", mod(flow("print", "return 1", "private ")));
  const builtin = direct(caller(['import "./builtin.fungi"'], "return print()"));
  assert.equal(builtin[0]?.code, "FUNGI-MODULE-010");
});

test("invalid visibility modifiers are parse errors", () => {
  for (const declaration of ['export import "./lib.fungi"', "export export pure flow a() -> Int { return 1 }", "private", "export 1"]) {
    const parsed = parseProgram(mod(declaration), path.join(project, "main.fungi"), { requireVersionHeader: true });
    assert.ok(parsed.diagnostics.some(d => d.severity === "error"), declaration);
  }
});

test("named imports select one module and ambiguous calls remain refused", async () => {
  put("a.fungi", mod(flow("exported", "return 1"), flow("other", "return 2")));
  put("b.fungi", mod(flow("exported", "return 3")));
  await refused(caller(['import "./a.fungi"', 'import "./b.fungi"']), "FUNGI-MODULE-011");
  await accepted(caller(['import "./a.fungi"', 'import "./b.fungi"', 'import { exported } from "./b.fungi"']));
  await refused(caller(['import { exported } from "./a.fungi"', 'import { exported } from "./b.fungi"']), "FUNGI-MODULE-011");
  await refused(caller(['import { exported } from "./a.fungi"'], "return other()"), "FUNGI-MODULE-010");
  await refused(mod('import "./a.fungi"', flow("exported"), flow("kernel", "return exported()")), "FUNGI-MODULE-011");
  put("types.fungi", mod("export record Pair {\n  x: Int\n}"));
  await refused(caller(['import "./types.fungi"'], "return Pair()"), "FUNGI-MODULE-010");
});

test("sibling functions and transitive imports are not implicitly available", async () => {
  put("sibling.fungi", mod(flow("sibling")));
  put("middle.fungi", mod('import "./sibling.fungi"', flow("exported", "return sibling()")));
  await accepted(caller(['import "./middle.fungi"']));
  await refused(caller(['import "./middle.fungi"'], "return sibling()"), "FUNGI-MODULE-010");
  await refused(caller(['import "./middle.fungi"'], "return Undocumented.run()"), "FUNGI-MODULE-010");
});

test("missing, invalid and changed imported modules are refused", async () => {
  const text = caller(['import "./lib.fungi"']);
  await refused(text, "FUNGI-MODULE-004");
  put("lib.fungi", mod(flow("exported")));
  await accepted(text);
  put("lib.fungi", mod(flow("renamed")));
  await refused(text, "FUNGI-MODULE-010");
  put("lib.fungi", mod("pure flow exported( -> Int {"));
  await refused(text, "FUNGI-MODULE-008");
  put("lib.fungi", Buffer.from([0xff, 0xfe, 0xfd]));
  await refused(text, "FUNGI-MODULE-008");
  put("lib.fungi", flow("exported"));
  await refused(text, "FUNGI-MODULE-008");
  fs.rmSync(path.join(project, "lib.fungi"));
  fs.mkdirSync(path.join(project, "lib.fungi"));
  await refused(text, "FUNGI-MODULE-002");
  fs.rmdirSync(path.join(project, "lib.fungi"));
  put("Lib.fungi", mod(flow("exported")));
  await refused(text, "FUNGI-MODULE-004");
});

test("direct and indirect import cycles are refused", async () => {
  put("main.fungi", caller(['import "./main.fungi"']));
  await refused(caller(['import "./main.fungi"']), "FUNGI-MODULE-003");
  put("a.fungi", mod('import "./b.fungi"', flow("exported")));
  put("b.fungi", mod('import "./a.fungi"'));
  await refused(caller(['import "./a.fungi"']), "FUNGI-MODULE-003");
  put("b.fungi", mod('import "./main.fungi"'));
  await refused(caller(['import "./a.fungi"']), "FUNGI-MODULE-003");
});

test("paths outside the allowed root and nonportable paths are refused", async () => {
  fs.writeFileSync(path.join(base, "outside.fungi"), mod(flow("exported")));
  put("lib.fungi", mod(flow("exported")));
  put(".hidden/lib.fungi", mod(flow("exported")));
  const paths = [
    "../outside.fungi", "./../outside.fungi", "../project/lib.fungi", "/lib.fungi",
    "C:/lib.fungi", "C:lib.fungi", "./lib.txt", "lib.fungi", "./lib",
    "./.hidden/lib.fungi", ".//lib.fungi", "./lib.fungi/", "./%2e%2e/outside.fungi",
    "./CON.fungi", "./lib.fungi.", "./dir./lib.fungi",
  ];
  for (const p of paths) await refused(caller(['import "' + p + '"']), "FUNGI-MODULE-002");
  await refused(caller(['import ".\\\\lib.fungi"']), "FUNGI-MODULE-002");
  put("escape.fungi", mod('import "../outside.fungi"', flow("exported")));
  await refused(caller(['import "./escape.fungi"']), "FUNGI-MODULE-002");
});

test("a standalone directory is its own allowed root", () => {
  fs.rmdirSync(path.join(project, ".git"));
  put("sub/lib.fungi", mod(flow("exported")));
  put("lib.fungi", mod(flow("exported")));
  const file = put("sub/main.fungi", caller(['import "../lib.fungi"']));
  const d = direct(caller(['import "../lib.fungi"']), file);
  assert.equal(d[0]?.code, "FUNGI-MODULE-002");
  assert.deepEqual(direct(caller(['import "./lib.fungi"']), file), []);
});

test("symbolic links and junctions inside the root are refused", async () => {
  const outside = path.join(base, "outside");
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, "lib.fungi"), mod(flow("exported")));
  put("inside/lib.fungi", mod(flow("exported")));
  for (const [name, destination] of [["outlink", outside], ["inlink", path.join(project, "inside")]]) {
    const link = path.join(project, name);
    fs.symlinkSync(destination, link, process.platform === "win32" ? "junction" : "dir");
    links.push(link);
    await refused(caller(['import "./' + name + '/lib.fungi"']), "FUNGI-MODULE-002");
  }
});

test("unsupported import syntax and excessive import graphs are refused", async () => {
  put("lib.fungi", mod(flow("exported")));
  for (const line of [
    'import * from "./lib.fungi"',
    'import { } from "./lib.fungi"',
    'import { exported, exported } from "./lib.fungi"',
    'import { exported as other } from "./lib.fungi"',
    'import "./lib.fungi" as Lib',
    'import "./lib.fungi" "./other.fungi"',
    'import "./lib.fungi" /* comment */ extra',
  ]) {
    const d = direct(caller([line]));
    assert.equal(d[0]?.code, "FUNGI-MODULE-007", line + " " + JSON.stringify(d));
  }
  await refused(caller(['import * from "./lib.fungi"']), "FUNGI-MODULE-007");
  for (let i = 0; i < 66; i++) put("chain" + i + ".fungi", mod('import "./chain' + (i + 1) + '.fungi"'));
  put("chain66.fungi", mod(flow("exported")));
  assert.equal(direct(caller(['import "./chain0.fungi"']))[0]?.code, "FUNGI-MODULE-009");
  const many = [];
  for (let i = 0; i < 128; i++) {
    put("wide" + i + ".fungi", mod());
    many.push('import "./wide' + i + '.fungi"');
  }
  assert.equal(direct(caller(many, "return 1"))[0]?.code, "FUNGI-MODULE-009");
  put("large.fungi", "@version 1\n" + " ".repeat(1048576));
  assert.equal(direct(caller(['import "./large.fungi"'], "return 1"))[0]?.code, "FUNGI-MODULE-009");
});

test("memory modules select the intended exported functions", async () => {
  for (const name of ["kernel", "auth-verify-route", "auth-verify-e2e", "owner-policy"]) {
    const file = path.join(repository, "packages", "fungi", "memory", "src", name + ".fungi");
    const text = fs.readFileSync(file, "utf8");
    const parsed = parseProgram(text, file, { requireVersionHeader: true });
    assert.deepEqual(checkVerifiedImports(parsed.ast, file, { parse: parseProgram, structure: girStructureDiagnostic }), [], name);
    assert.ok(emitVerifiedUnoptimizedGIR(parsed.ast, parsed.flows, []).gir, name);
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "verified_import_resolution.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 42);
  assert.equal(r.behavioral.killed, 42);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
