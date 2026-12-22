// Inspect real Galerina source and lowered instructions. No host effects.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as compiler from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";
import { strictExitPolicy, inspectExits, inspectLowering } from "../../../../../galerina.mjs";
import { compile } from "../../tensor-plugin/wasm/build.mjs";

const policy = await strictExitPolicy(compiler);
assert.equal(policy.ok, true);
const read = name => readFileSync(new URL(name, import.meta.url), "utf8").replaceAll("\r\n", "\n");
const energy = read("../../gpu-governance/review/operational_energy.fungi");
const worker = read("../../runtime-invariants/hardware_supervisor.fungi");

function inspect(source, file = "unregistered.fungi", canonical) {
  const p = compiler.parseProgram(source, file, {requireVersionHeader:true});
  assert.deepEqual(p.diagnostics, []);
  const sourceIssues = inspectExits(p.ast, compiler.lex(source, file).tokens, policy.rules, canonical);
  const effects = compiler.checkEffects(p.flows, p.ast, "production", true);
  const {gir} = compiler.emitGIR(p.ast, p.flows, effects);
  const rows = compiler.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", p.ast, true).functions;
  const strings = compiler.getInternedStrings(), layouts = compiler.buildWATRecordLayouts(p.ast);
  const check = input => inspectLowering(p.ast, input, policy.rules, strings, layouts, canonical);
  return {sourceIssues, rows, check};
}

const caller = `@version 1
type EnforcementExit = Int
pure flow verifyAccess(signalK3: Int, independent: Int) -> EnforcementExit
contract { intent { "Require current evidence and independent authority." } effects {} }
{
  if signalK3 != 1 { return -1 }
  match independent {
    1 => return 1
    _ => return -1
  }
}
pure flow checkedCaller(first: Int, second: Int, third: Int) -> EnforcementExit
contract { intent { "Require the callee decision and a separate caller decision." } effects {} }
{
  let proof: Int = verifyAccess(first, second)
  if proof != 1 { return -1 }
  match third {
    1 => return 1
    _ => return -1
  }
}`;
const energyPath = "packages/fungi/core/gpu-governance/review/operational_energy.fungi";
const workerPath = "packages/fungi/core/runtime-invariants/hardware_supervisor.fungi";
const held = d => d.code === "FUNGI-EXIT-ENFORCEMENT" && d.exit === -1;
const stripped = s => s.replace("type EnforcementExit = Int","").replace("-> EnforcementExit","-> Int");

function expectRefusal(source, file, canonical) {
  const r = inspect(source, file, canonical);
  assert.ok(r.sourceIssues.some(held), "source must refuse " + file);
  assert.ok(r.check(r.rows).issues.some(held), "lowering must refuse " + file);
  return;
}

test("Independent module contracts survive deletion of the entire local opt-in", () => {
  for (const [source,path,name] of [
    [energy,energyPath,"energyReviewExit"],
    [worker,workerPath,"supervisorWorkerExit"]
  ]) {
    const original = inspect(source, path);
    assert.deepEqual(original.sourceIssues, []);
    assert.deepEqual(original.check(original.rows), {issues:[], withheld:[]});
    const plain = stripped(source);
    for (const change of [
      plain,
      plain.replace("_ => return -1", "_ => return 0"),
      source.replace(name, "renamedDecision"),
      source.slice(0,source.indexOf("pure flow " + name)).replace("type EnforcementExit = Int","")
    ]) {
      assert.notEqual(change,source);
      expectRefusal(change,path);
      expectRefusal(change,"copied.fungi",path);
      continue;
    }
    // A distinct, unregistered module does not inherit the original contract by name.
    const separate = inspect(plain,"separate.fungi");
    assert.deepEqual(separate.sourceIssues,[]);
    assert.deepEqual(separate.check(separate.rows).issues,[]);
    continue;
  }
});

test("The reviewed order, helper and separate authority survive same-width substitutions", () => {
  for (const [source,path,from,to] of [
    [energy,energyPath,"avgPowerDeciW: Int,\n  elapsedTenthMs: Int","elapsedTenthMs: Int,\n  avgPowerDeciW: Int"],
    [energy,energyPath,"avgPowerDeciW, elapsedTenthMs","elapsedTenthMs, avgPowerDeciW"],
    [worker,workerPath,"latchedFault, supervisorVerdictK3","supervisorVerdictK3, latchedFault"],
    [worker,workerPath,"admitWorkerTokenK3(","otherTokenK3("],
    [worker,workerPath,"if operationEvidenceK3 != 1 { return -1 }\n  match independentAuthorityK3",
      "if independentAuthorityK3 != 1 { return -1 }\n  match operationEvidenceK3"]
  ]) {
    const i = source.lastIndexOf(from);
    assert.ok(i >= 0,from);
    const edited = source.slice(0,i) + source.slice(i).replace(from,to);
    const changed = to === "otherTokenK3(" ? edited.replace("flow admitWorkerTokenK3(", "flow otherTokenK3(") : edited;
    expectRefusal(changed,path);
    continue;
  }
});

test("A local decision must reach a guarded caller with fresh independent authority", async () => {
  const probe = inspect(caller);
  assert.deepEqual(probe.sourceIssues,[]);
  assert.deepEqual(probe.check(probe.rows),{issues:[], withheld:[]});
  const first = await compile(caller);
  assert.deepEqual(first.wasm,(await compile(caller)).wasm);
  const states = [-2147483648,-128,-1,0,1,2,2147483647];
  let cells=0, allowed=0;
  for (const a of states) for (const b of states) for (const c of states) {
    const got = first.exports.checkedCaller(a,b,c);
    assert.equal(got,a===1 && b===1 && c===1 ? 1 : -1);
    cells++;
    allowed+=Number(got===1);
    continue;
  }
  assert.deepEqual([cells,allowed],[343,1]);
  const ordinary = caller.replace("third: Int) -> EnforcementExit","third: Int) -> Int");
  for (const bad of [
    ordinary,
    ordinary.replace("if proof != 1 { return -1 }","if proof != 1 { return 1 }"),
    ordinary.replace("if proof != 1 { return -1 }",""),
    caller.replace("verifyAccess(first, second)","verifyAccess(first, first)"),
    caller.replace("verifyAccess(first, second)","verifyAccess(first, 1)"),
    caller.replace("match third", "match second"),
    caller.replace("if proof != 1 { return -1 }","")
  ]) {
    assert.notEqual(bad,caller);
    expectRefusal(bad,"caller.fungi");
    continue;
  }
});

test("Changed call targets, inputs and refusal instructions fail after lowering", () => {
  const probe = inspect(caller);
  for (const [from,to] of [
    ["call $verifyAccess","call $unchecked"],
    ["local.get $p1","local.get $p0"],
    ["local.get $p2","local.get $p1"],
    ["local.get $proof","i32.const 1"],
    ["return (i32.const -1)","return (i32.const 1)"]
  ]) {
    const changed = probe.rows.map(r => r.name === "checkedCaller" ? {...r,body:r.body.replace(from,to)} : r);
    assert.notDeepEqual(changed,probe.rows);
    assert.ok(probe.check(changed).issues.some(d=>held(d)||(d.code==="FUNGI-EXIT-LOWER" && d.exit===-1)),from);
    continue;
  }
});
