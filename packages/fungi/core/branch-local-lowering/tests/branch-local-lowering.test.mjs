import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { BRANCH_LOCAL_LOWERING_WASM_PIN, createBranchLocalLowering, loadBranchLocalLoweringPolicy } from "../host/index.mjs";
import { buildBranchLocalLowering } from "../wasm/build-wasm.mjs";
import { compilePure } from "../../mutation-testing/wasm/build-passive-mutation.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const compiler = await import(new URL("../../../../../packages-ts/galerina-core-compiler/dist/index.js", import.meta.url).href);
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "branch_local_lowering.fungi.mutations.json"), "utf8"));

function source(body) {
  return [
    "@version 1", "",
    "pure flow run(left: Int) -> Int",
    "contract {",
    '  intent { "Test branch-local bindings." }',
    "  effects {}",
    "}", "{", body, "}", "",
  ].join("\n");
}

function emit(body) {
  const p = compiler.parseProgram(source(body), "case.fungi", { requireVersionHeader: true });
  assert.deepEqual(p.diagnostics.filter(d => d.severity === "error"), []);
  const effects = compiler.checkEffects(p.flows, p.ast, "production", true);
  const { gir } = compiler.emitGIR(p.ast, p.flows, effects);
  return compiler.renderWAT(compiler.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", p.ast, true));
}

async function execute(body, expected) {
  const a = await compilePure(source(body));
  const b = await compilePure(source(body));
  assert.deepEqual(a.wasm, b.wasm);
  assert.equal(WebAssembly.Module.imports(a.module).length, 0);
  const instance = await WebAssembly.instantiate(a.module);
  assert.deepEqual(expected.map((_, input) => instance.exports.run(input)), expected, a.wat.toString());
  return a.wat.toString();
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildBranchLocalLowering();
  const b = await buildBranchLocalLowering();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "branch_local_lowering.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, BRANCH_LOCAL_LOWERING_WASM_PIN.bytes);
  assert.equal(sha256(bytes), BRANCH_LOCAL_LOWERING_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const ex = loadBranchLocalLoweringPolicy();
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("local binding in the then branch executes", async () => {
  await execute("if left == 0 {\n let doubled: Int = 6\n return doubled\n} else {\n return 7\n}", [6, 7, 7]);
});

test("local binding in the else branch executes", async () => {
  await execute("if left == 0 {\n return 7\n} else {\n let doubled: Int = 6\n return doubled\n}", [7, 6, 6]);
});

test("sibling branches can declare the same name independently", async () => {
  await execute("if left == 0 {\n let first: Int = 6\n let second: Int = first\n return second\n} else {\n let first: Int = 8\n return first\n}", [6, 8, 8]);
});

test("nested conditional returns execute in both branches", async () => {
  await execute([
    "if left == 0 {",
    "  let first: Int = 6",
    "  if left == 0 {",
    "    let second: Int = first",
    "    return second",
    "  } else {",
    "    return 8",
    "  }",
    "} else {",
    "  if left == 1 {",
    "    let third: Int = 9",
    "    return third",
    "  } else {",
    "    return 10",
    "  }",
    "}",
  ].join("\n"), [6, 9, 10]);
});

test("nested conditional without local bindings returns from the function", async () => {
  await execute("if left == 0 {\n if left == 0 {\n return 6\n } else {\n return 8\n }\n}\nreturn 10", [6, 10, 10]);
});

test("branch locals do not collide with generated parameter names or later declarations", async () => {
  await execute("if left == 0 {\n let p0: Int = 6\n return p0\n} else {\n return left\n}", [6, 1, 2]);
  await execute("if left == 0 {\n if left == 0 {\n let first: Int = 6\n return first\n } else {\n return 8\n }\n}\nlet first: Int = 3\nreturn first", [6, 3, 3]);
});

test("mutable and readonly branch bindings execute", async () => {
  await execute("if left == 0 {\n mut first: Int = 6\n first = 8\n return first\n} else {\n readonly second: Int = 9\n return second\n}", [8, 9, 9]);
  await execute("if left == 0 {\n mut p0: Int = 6\n p0 = 8\n return p0\n} else {\n return left\n}", [8, 1, 2]);
});

test("outer bindings remain visible inside and after branches", async () => {
  await execute("let outer: Int = 3\nif left == 0 {\n let inner: Int = outer\n return inner\n}\nreturn outer", [3, 3, 3]);
  await execute("if left == 0 {\n let first: Int = 6\n return first\n}\nreturn left", [6, 1, 2]);
});

const denied = [
  ["after the branch", "if left == 0 {\n let first: Int = 6\n return first\n}\nreturn first"],
  ["in the sibling branch", "if left == 0 {\n let first: Int = 6\n return first\n} else {\n return first\n}"],
  ["in its own initializer", "if left == 0 {\n let first: Int = first\n return first\n} else {\n return 7\n}"],
  ["before its declaration", "if left == 0 {\n let second: Int = first\n let first: Int = 6\n return second\n} else {\n return 7\n}"],
  ["in the condition", "if first == 0 {\n let first: Int = 6\n return first\n} else {\n return 7\n}"],
  ["outside a nested branch", "if left == 0 {\n if left == 0 {\n let first: Int = 6\n return first\n } else {\n return first\n }\n} else {\n return 7\n}"],
  ["outside a constant branch", "if 1 == 1 {\n let first: Int = 6\n return 5\n} else {\n return 8\n}\nreturn first"],
];
for (const [name, body] of denied) {
  test("rejects use of a branch-local binding " + name, async () => {
    assert.throws(() => emit(body), /branch-local-lowering: DENY: branch-local binding 'first' is used outside its scope/);
    await assert.rejects(() => compilePure(source(body)), /branch-local-lowering: DENY/);
  });
}

test("rejects assignment to a branch-local binding outside its scope", () => {
  assert.throws(() => emit("if left == 0 {\n mut first: Int = 6\n return first\n}\nfirst = 8\nreturn 7"), /branch-local-lowering: DENY/);
});

test("rejects a newly lowered branch binding that shadows an outer binding", () => {
  assert.throws(() => emit("let first: Int = 3\nif left == 0 {\n let first: Int = 6\n return first\n} else {\n return first\n}"), /branch-local-lowering: .*shadow/);
});

test("preserves existing lowering for previously working branches", () => {
  const body = wat => wat.slice(wat.indexOf("(func $run"), wat.indexOf('(export "run"')).trim();
  assert.equal(body(emit("if left == 0 {\n return 6\n} else {\n return 7\n}")), [
    "(func $run (param $p0 i32) (result i32)",
    "    (if (result i32) (i32.eq (local.get $p0) (i32.const 0))",
    "      (then (i32.const 6))",
    "      (else (i32.const 7))",
    "    )",
    "  )",
  ].join("\n"));
  assert.equal(body(emit("if left == 0 {\n let first: Int = 6\n return 5\n} else {\n return 7\n}")), body(emit("if left == 0 {\n return 5\n} else {\n return 7\n}")));
  assert.equal(body(emit("if left == 0 {\n let first: Int = 6\n return first\n}\nreturn 7")), [
    "(func $run (param $p0 i32) (result i32)",
    "    (local $first i32)",
    "    (if (i32.eq (local.get $p0) (i32.const 0))",
    "      (then",
    "        (local.set $first (i32.const 6))",
    "        (return (local.get $first))",
    "      )",
    "    )",
    "    (i32.const 7)",
    "  )",
  ].join("\n"));
});

test("refuses malformed syntax trees and accessor fields", () => {
  const policy = createBranchLocalLowering();
  assert.throws(() => policy.checkScope(null, []), /branch-local-lowering/);
  const cyclic = { kind: "block", children: [] };
  cyclic.children.push(cyclic);
  assert.throws(() => policy.checkScope(cyclic, []), /branch-local-lowering/);
  let reads = 0;
  const accessor = { kind: "block", get children() { reads++; return []; } };
  assert.throws(() => policy.checkScope(accessor, []), /branch-local-lowering/);
  assert.equal(reads, 0);
  assert.throws(() => policy.checkScope(new Proxy({ kind: "block", children: [] }, {}), []), /branch-local-lowering/);
});

test("passive mutation runner kills every behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "branch_local_lowering.fungi.mutations.json",
  });
  console.log(formatPassiveReport(r));
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, catalogue.targets[0].mutants.filter(m => m.kind === "behavioral").length);
  assert.equal(r.behavioral.killed, r.behavioral.total);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
