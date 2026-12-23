// Inspect real Galerina source and lowered instructions. No host effects.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as compiler from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";
import { strictExitPolicy, inspectExits, inspectLowering } from "../../../../../galerina.mjs";
import { compile, sha } from "../../tensor-plugin/wasm/build.mjs";

const policy = await strictExitPolicy(compiler);
assert.equal(policy.ok, true);
const read = name => readFileSync(new URL(name, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const energy = read("../../gpu-governance/review/operational_energy.fungi");
const worker = read("../../runtime-invariants/hardware_supervisor.fungi");

function inspect(source) {
  const file = "terminal.fungi";
  const p = compiler.parseProgram(source, file, {requireVersionHeader:true});
  assert.deepEqual(p.diagnostics, []);
  const sourceIssues = inspectExits(p.ast, compiler.lex(source, file).tokens, policy.rules);
  const effects = compiler.checkEffects(p.flows, p.ast, "production", true);
  const {gir} = compiler.emitGIR(p.ast, p.flows, effects);
  const rows = compiler.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", p.ast, true).functions;
  const strings = compiler.getInternedStrings(), layouts = compiler.buildWATRecordLayouts(p.ast);
  const check = input => inspectLowering(p.ast, input, policy.rules, strings, layouts);
  return {sourceIssues, rows, check};
}

const sample = `@version 1
type EnforcementExit = Int
pure flow verifyAccess(signalK3: Int, independent: Int) -> EnforcementExit
contract { intent { "Require current evidence and independent authority." } effects {} }
{
  if signalK3 != 1 { return -1 }
  match independent {
    1 => return 1
    _ => return -1
  }
}`;

const held = issue => issue.code === "FUNGI-EXIT-ENFORCEMENT" && issue.exit === -1;

test("Unsupported executable lowering cannot pass the strict CLI", () => {
  const root = fileURLToPath(new URL("../../../../../", import.meta.url));
  const result = spawnSync(process.execPath, ["galerina.mjs", "check",
    "docs/examples/golden/006-array-get-option.fungi", "--strict-types", "--strict-governance"],
    {cwd: root, encoding: "utf8", timeout: 30000});
  assert.notEqual(result.status, 0);
  assert.match(result.stdout + result.stderr, /FUNGI-EXIT-LOWER-UNKNOWN|Executable exit cannot be proved/);
  return;
});

test("A declared terminal flow is binary and an ordinary evidence flow can still report UNKNOWN", async () => {
  const observation = sample.replace("type EnforcementExit = Int", "").replace("-> EnforcementExit","-> Int")
    .replace("_ => return -1", "_ => return 0");
  for (const source of [sample, observation, energy, worker]) {
    const r = inspect(source);
    assert.deepEqual(r.sourceIssues, []);
    assert.deepEqual(r.check(r.rows), {issues:[], withheld:[]});
  }
  const data = await compile(observation);
  assert.equal(data.exports.verifyAccess(1, 0), 0);
  const decision = await compile(sample);
  const states = [-2147483648, -128, -1, 0, 1, 2, 2147483647];
  for (const x of states) for (const y of states) {
    assert.equal(decision.exports.verifyAccess(x,y), x === 1 && y === 1 ? 1 : -1);
  }
});

test("Declaring the enforcement contract leaves the two executable modules byte-identical", async () => {
  for (const source of [energy, worker]) {
    const plain = source.replace("type EnforcementExit = Int", "").replace("-> EnforcementExit", "-> Int");
    assert.notEqual(source, plain);
    const before = await compile(plain);
    const after = await compile(source);
    assert.deepEqual(after.wasm, before.wasm);
    assert.deepEqual(after.wasm, (await compile(source)).wasm);
    console.log("terminal wasm", sha(after.wasm));
  }
});

test("Source and lowering both refuse invalid guards, dropped evidence and wrong fallback values", () => {
  const changes = [
    [sample,"signalK3 != 1","signalK3 == 1"],
    [sample,"signalK3 != 1","signalK3 != 0"],
    [sample,"signalK3 != 1","independent != 1"],
    [sample,"match independent","match signalK3"],
    [sample,"if signalK3 != 1 { return -1 }",""],
    [sample,"{ return -1 }","{ return 1 }"],
    [sample,"{ return -1 }","{ return 0 }"],
    [sample,"1 => return 1","0 => return 1"],
    [sample,"1 => return 1","1 => return 0"],
    [sample,"_ => return -1","_ => return independent"],
    [sample,"_ => return -1","_ => return -128"],
    [sample,"_ => return -1","_ => return 0"],
    [sample,"_ => return -1","_ => return 1"],
    [energy,"_ => return -1","_ => return 0"],
    [energy,"if supervisorTokenK3 != 1 { return -1 }",""],
    [worker,"if token != 1 { return -1 }",""],
    [worker,"if operationEvidenceK3 != 1 { return -1 }",""],
    [worker,"_ => return -1","_ => return 0"],
  ];
  for (const [source, from, to] of changes) {
    assert.equal(source.split(from).length, 2, from);
    const r = inspect(source.replace(from, to));
    assert.ok(r.sourceIssues.some(held), from);
    assert.ok(r.check(r.rows).issues.some(held), from);
  }
  assert.equal(changes.length, 18);
});

test("The declaration cannot be silently redefined, removed or hidden by a second alias", () => {
  for (const source of [
    sample.replace("type EnforcementExit = Int", ""),
    sample.replace("type EnforcementExit = Int", "type EnforcementExit = Int32"),
    sample.replace("-> EnforcementExit", "-> Int"),
    sample.replace("pure flow", "type Wrapped = EnforcementExit\npure flow").replace("-> EnforcementExit", "-> Wrapped"),
  ]) {
    assert.ok(inspect(source).sourceIssues.some(held));
  }
});

test("Lowering rejects changed carriers, selectors, guards and result paths", () => {
  const r = inspect(sample);
  const change = (a,b) => row => ({...row, body:row.body.replace(a,b)});
  const changes = [
    row => ({...row, returnType:"Int"}),
    row => ({...row, type:{...row.type, results:["i64"]}}),
    row => ({...row, type:{...row.type, params:["i64","i32"]}}),
    row => ({...row, namedParams:row.namedParams.slice(1)}),
    row => ({...row, body:"unreachable ;; unsupported-in-WASM"}),
    change("i32.ne", "i32.eq"),
    change("i32.ne", "f64.ne"),
    change("local.get $p1","local.get $p0"),
    change("return (i32.const -1)", "return (i32.const 1)"),
    change("return (i32.const 1)", "return (i32.const 0)"),
    change(/\(return \(i32\.const -1\)\)(?![\s\S]*\(return )/, "(return (i32.const 0))"),
    change(/\(return \(i32\.const -1\)\)(?![\s\S]*\(return )/, "(return (i64.const -1))"),
  ];
  for (const mutate of changes) {
    const rows = r.rows.map(row => row.name === "verifyAccess" ? mutate(row) : row);
    assert.notDeepEqual(rows, r.rows);
    const errors = r.check(rows).issues;
    assert.ok(errors.some(d => held(d) || (d.code === "FUNGI-EXIT-LOWER" && d.exit === -1)));
  }
  assert.equal(changes.length, 12);
});
