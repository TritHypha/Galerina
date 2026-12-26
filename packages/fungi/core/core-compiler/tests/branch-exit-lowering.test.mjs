import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";
import * as core from "../host/index.mjs";
import { assembleBranchWat as assembleWAT } from "../wasm/build-branch-exit.mjs";
import { upgradeGirV1ToV2 } from "../host/gir-v2.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PKG = path.resolve(HERE, "..");
const REPO = path.resolve(PKG, "../../../..");
const HOST = path.join(PKG, "host", "branch-exit-lowering.mjs");
const POLICY = path.join(PKG, "src", "compiler_termination_branch_policy.fungi");
const golden = (name) => fs.readFileSync(path.join(REPO, "docs", "examples", "golden", name), "utf8");
const G1 = golden("001-bool-if.fungi");
const G3 = golden("003-result-match.fungi");
const G4 = golden("004-k3-check.fungi");
const program = (sig, body) => "@version 1\npure flow f(" + sig + " {\n" + body + "\n}\n";
const M = program("a: Int) -> Int", "  match a {\n    1 => return 10\n    _ => return -1\n  }");
const EXPLICIT = program("a: Bool) -> Int", "  if a { return 777 } else { return -1 }");

function expect(r, verdict, reason = undefined) {
  assert.equal(r.verdict, verdict, JSON.stringify({ verdict: r.verdict, reason: r.reason, stages: r.stages }));
  assert.equal(r.admit, verdict === 1);
  assert.equal(r.enforcementVerdict, verdict === 1 ? 1 : -1);
  if (reason !== undefined) assert.equal(r.reason, reason);
}
function change(text, from, to) {
  assert.ok(text.includes(from), "missing fixture text: " + from);
  return text.replace(from, () => to);
}
async function binary(wat) {
  const a = await assembleWAT(wat);
  assert.equal(a.valid, true, a.error ?? JSON.stringify(a.diagnostics));
  return Buffer.from(a.wasm);
}
function moduleWat(params, body) {
  return "(module\n (func $f " + params + " (result i32)\n" + body + "\n )\n (export \"f\" (func $f))\n)\n";
}
const cache = new Map();
async function compiled(source) {
  if (!cache.has(source)) {
    const r = await core.proveBranchExitLowering(source);
    expect(r, 1);
    cache.set(source, r);
  }
  return cache.get(source);
}
function copyArtifacts(r) {
  return {
    gir: structuredClone(r.artifacts.gir),
    wat: r.artifacts.wat,
    wasm: Buffer.from(r.artifacts.wasm),
  };
}
async function lowered(h, source, wat, verdict, reason = undefined) {
  expect(h.verifyBranchExitWat(source, wat), verdict, reason);
  const a = await assembleWAT(wat);
  if (a.valid && a.wasm) expect(h.verifyBranchExitWasm(source, Buffer.from(a.wasm)), verdict, reason === undefined ? undefined : reason.replace(/^wat_/, "wasm_"));
  else assert.equal(verdict, -1, "only denied fixtures may fail assembly");
}

test("Slice 11: golden 001, 003 and 004 verify from source through GIR, WAT and WASM", async () => {
  for (const [source, name, exits] of [[G1, "boolToInt", 2], [G3, "selectModeResult", 3], [G4, "durabilityEvidence", 7]]) {
    const s = core.proveSourceBranchExits(source);
    expect(s, 1);
    assert.deepEqual(s.flows, [{ name, exits }]);
    const r = await compiled(source);
    assert.deepEqual(Object.values(r.stages).map((x) => x.verdict), [1, 1, 1, 1, 1]);
    expect(await core.proveBranchExitLowering(source, copyArtifacts(r)), 1);
    expect(core.verifyBranchExitGir(source, r.artifacts.gir), 1);
  }
  const a = (await compiled(G1)).artifacts.wasm;
  const one = new WebAssembly.Instance(new WebAssembly.Module(a)).exports;
  assert.equal(one.boolToInt(1), 777);
  assert.equal(one.boolToInt(0), 333);

  const three = new WebAssembly.Instance(new WebAssembly.Module((await compiled(G3)).artifacts.wasm), {
    host: { __result_ok: (v) => 100 + v, __result_err: (v) => -100 - v },
  }).exports;
  assert.equal(three.selectModeResult(1), 110);
  assert.equal(three.selectModeResult(2), 120);
  assert.equal(three.selectModeResult(9), -101);

  const four = new WebAssembly.Instance(new WebAssembly.Module((await compiled(G4)).artifacts.wasm)).exports;
  assert.equal(four.durabilityEvidence(-1, 1, 0), -1);
  assert.equal(four.durabilityEvidence(-128, 1, 0), 0);
  assert.equal(four.durabilityEvidence(1, 0, 0), -1);
  assert.equal(four.durabilityEvidence(1, 1, 1), -1);
  assert.equal(four.durabilityEvidence(1, 1, 0), 0);
  assert.throws(() => four.durabilityEvidence(7, 1, 0), WebAssembly.RuntimeError);
});

test("Slice 11: explicit branches, verified defaults, local bindings and GIR v2 are supported", async () => {
  const fixtures = [
    EXPLICIT,
    M,
    program("a: Int, ok: Bool) -> Int", "  let x: Int = a\n  match x {\n    1 => return 1\n    _ => {\n      if ok { return 1 }\n      return -1\n    }\n  }"),
    program("a: Int, b: Bool) -> Int", "  if a < 0 { return -1 }\n  if a == 3 && b { return 1 }\n  return 0"),
    program("a: Bool, b: Bool) -> Bool", "  if a || b { return true }\n  return false"),
    program("a: Int) -> Int", "  match a {\n    _ => return 0\n  }"),
    "@version 1\npure flow helper(a: Int) -> Int {\n  if a == 1 { return -1 }\n  return 0\n}\npure flow f(a: Int) -> Int {\n  if a == 2 { return helper(a) }\n  return -1\n}\n",
  ];
  for (const source of fixtures) expect(await compiled(source), 1);

  const r = await compiled(G1);
  const base = structuredClone(r.artifacts.gir);
  const control = base.branchControl;
  delete base.branchControl;
  const v2 = JSON.parse(JSON.stringify(upgradeGirV1ToV2(base)));
  v2.branchControl = control;
  expect(core.verifyBranchExitGir(G1, v2), 1);
});

const SOURCE_NEGATIVES = [
  ["missing else", program("a: Bool) -> Int", "  if a { return 777 }"), "source_if_missing_else"],
  ["then fall-through", program("a: Bool) -> Int", "  if a { let x: Int = 2 } else { return -1 }"), "source_missing_exit"],
  ["else fall-through", program("a: Bool) -> Int", "  if a { return 1 } else { let x: Int = 2 }"), "source_missing_exit"],
  ["else if", program("a: Bool, b: Bool) -> Int", "  if a { return 1 } else if b { return 0 } else { return -1 }"), "source_forbidden_construct"],
  ["elseif", program("a: Bool) -> Int", "  elseif a { return 1 }\n  return -1"), "source_forbidden_construct"],
  ["elif", program("a: Bool) -> Int", "  elif a { return 1 }\n  return -1"), "source_forbidden_construct"],
  ["disguised else chain", program("a: Bool, b: Bool) -> Int", "  if a { return 1 } else { if b { return 0 } else { return -1 } }"), "source_forbidden_else_chain"],
  ["missing wildcard", program("a: Int) -> Int", "  match a {\n    1 => return 10\n  }"), "source_match_missing_terminal_wildcard"],
  ["nonterminal wildcard", program("a: Int) -> Int", "  match a {\n    _ => return -1\n    1 => return 10\n  }"), "source_match_nonterminal_wildcard"],
  ["match arm fall-through", program("a: Int) -> Int", "  match a {\n    1 => 10\n    _ => return -1\n  }"), "source_fallthrough_statement"],
  ["permissive wildcard", change(M, "_ => return -1", "_ => return 1"), "source_match_permissive_default"],
  ["permissive Result wildcard", change(G3, '_ => return Err("MODE")', "_ => return Ok(1)"), "source_match_permissive_default"],
  ["constant verification", program("a: Int) -> Int", "  match a {\n    1 => return 10\n    _ => {\n      if true { return 1 }\n      return -1\n    }\n  }"), "source_match_permissive_default"],
  ["default keyword", change(M, "_ => return -1", "default => return -1"), "source_forbidden_construct"],
  ["missing ambig", change(G4, "    ambig: { return 0 }\n", ""), "source_parse_error"],
  ["deny grants", change(G4, "deny: { return 0 - 1 }", "deny: { return 1 }"), "source_k3_deny_changed"],
  ["ambig grants", change(G4, "ambig: { return 0 }", "ambig: { return 1 }"), "source_k3_ambig_changed"],
  ["cached authorization", program("a: Bool) -> Int", "  let cachedGrant: Bool = a\n  if cachedGrant { return 1 }\n  return -1"), "source_forbidden_construct"],
  ["try", program("a: Bool) -> Int", "  try { return 1 }\n  return -1"), "source_forbidden_construct"],
  ["NULL", program("a: Bool) -> Int", "  if a { return NULL }\n  return -1"), "source_forbidden_construct"],
  ["NaN", program("a: Bool) -> Int", "  if a { return NaN }\n  return -1"), "source_forbidden_construct"],
  ["unreachable join", program("a: Bool) -> Int", "  if a { return 1 } else { return -1 }\n  return 1"), "source_unreachable_after_exit"],
];

test("Slice 11: source violations deny and missing or unsupported source remains unknown", async () => {
  for (const [name, source, reason] of SOURCE_NEGATIVES) {
    const r = core.proveSourceBranchExits(source);
    assert.equal(r.verdict, -1, name + ": " + JSON.stringify(r));
    assert.equal(r.reason, reason, name);
    expect(await core.proveBranchExitLowering(source), -1, reason);
  }
  expect(core.proveSourceBranchExits(undefined), 0);
  expect(await core.proveBranchExitLowering(undefined), 0);
  expect(core.proveSourceBranchExits(42), -1);
  expect(core.proveSourceBranchExits(golden("008-while-bool-guard.fungi")), 0, "source_unsupported_mutable_state");
  expect(core.proveSourceBranchExits(program("a: Bool) -> Int", "  while a {\n    return 1\n  }\n  return -1")), 0, "source_unsupported_loop");
  expect(core.proveSourceBranchExits(program("a: Bool) -> Int", '  // elseif and cached decisions in comments are ignored\n  if a { return 1 }\n  return -1')), 1);
});

async function loweredNegatives() {
  const one = (await compiled(G1)).artifacts.wat;
  const three = (await compiled(G3)).artifacts.wat;
  const four = (await compiled(G4)).artifacts.wat;
  const m = (await compiled(M)).artifacts.wat;
  const ex = (await compiled(EXPLICIT)).artifacts.wat;
  return [
    ["missing else", G1, change(one, "(i32.const 333)", "(unreachable)"), "wat_branch_preservation"],
    ["then fall-through", G1, change(one, "(return (i32.const 777))", "(nop)"), "wat_if_fallthrough"],
    ["else fall-through", M, change(m, "(return (i32.const -1))", "(nop)"), "wat_if_fallthrough"],
    ["removed match else", M, change(m, "(else\n", "(else\n").replace(/\(else\s+\(return \(i32\.const -1\)\)\s*\)/, ""), "wat_permissive_default"],
    ["permissive wildcard", M, change(m, "(i32.const -1)", "(i32.const 1)"), "wat_permissive_default"],
    ["permissive Result wildcard", G3, change(three, "(call $host___result_err (i32.const 1))", "(call $host___result_ok (i32.const 1))"), "wat_permissive_default"],
    ["changed condition", G1, change(one, "(local.get $p0)", "(i32.eqz (local.get $p0))"), "wat_branch_preservation"],
    ["changed explicit else", EXPLICIT, change(ex, "(i32.const -1)", "(i32.const 0)"), "wat_branch_preservation"],
    ["unguarded join", M, change(m, "(unreachable)", "(i32.const 1)"), "wat_unguarded_join"],
    ["deny grants", G4, change(four, "(return (i32.const -1))", "(return (i32.const 1))"), "wat_k3_deny_changed"],
    ["ambig grants", G4, change(four, "(return (i32.const 0))", "(return (i32.const 1))"), "wat_k3_ambig_changed"],
    ["removed Verdict guard", G4, change(four, "(then (unreachable))", "(then (return (i32.const 1)))"), "wat_branch_preservation"],
    ["function fall-through", G1, moduleWat("(param $p0 i32)", "(if (local.get $p0) (then (return (i32.const 777))))").replaceAll("$f", "$boolToInt").replaceAll('"f"', '"boolToInt"'), "wat_fallthrough"],
  ];
}

test("Slice 11: injected WAT and WASM violations are rejected independently of valid source", async () => {
  for (const [name, source, wat, reason] of await loweredNegatives()) {
    expect(core.proveSourceBranchExits(source), 1);
    const w = core.verifyBranchExitWat(source, wat);
    assert.equal(w.verdict, -1, name + ": " + JSON.stringify(w));
    assert.equal(w.reason, reason, name);
    const a = await assembleWAT(wat);
    if (a.valid && a.wasm) {
      const b = core.verifyBranchExitWasm(source, Buffer.from(a.wasm));
      assert.equal(b.verdict, -1, name + " wasm: " + JSON.stringify(b));
      assert.equal(b.reason, reason.replace(/^wat_/, "wasm_"), name);
      const artifacts = copyArtifacts(await compiled(source));
      artifacts.wat = wat;
      artifacts.wasm = Buffer.from(a.wasm);
      expect(await core.proveBranchExitLowering(source, artifacts), -1);
    }
  }
});

test("Slice 11: linear WAT, direct branches and branch tables preserve explicit exits", async () => {
  const direct = program("a: Int) -> Int", "  return -1");
  const linear = moduleWat("(param $p0 i32)", "local.get $p0\nif\ni32.const 777\nreturn\nelse\ni32.const 333\nreturn\nend\nunreachable").replaceAll("$f", "$boolToInt").replaceAll('"f"', '"boolToInt"');
  // Golden 001 uses a guard; an equivalent explicit pair preserves the same path conditions.
  await lowered(core, G1, linear, 1);

  const table = moduleWat("(param $p0 i32)", `
    block
      block
        local.get $p0
        br_table 0 1
      end
      i32.const 10
      return
    end
    i32.const -1
    return`);
  // A table dispatch differs structurally from the compiler's match lowering,
  // so it is not accepted as a substitute for that source.
  expect(core.verifyBranchExitWat(M, table), -1, "wat_branch_preservation");

  const returns = moduleWat("(param $p0 i32)", "i32.const -1\nlocal.get $p0\nbr_table 0 0");
  expect(core.verifyBranchExitWat(direct, returns), -1, "wat_branch_preservation");
  const permissive = moduleWat("(param $p0 i32)", "i32.const 1\nlocal.get $p0\nbr_table 0 0");
  await lowered(core, direct, permissive, -1, "wat_branch_table_default");
  const permissiveDispatch = change(table, "i32.const -1", "i32.const 1");
  await lowered(core, M, permissiveDispatch, -1, "wat_branch_table_default");

  const br = moduleWat("(param $p0 i32)", "i32.const -1\nbr 0");
  await lowered(core, direct, br, 1);
  const blockJoin = moduleWat("(param $p0 i32)", `
    block
      local.get $p0
      br_if 0
    end
    i32.const -1
    return`);
  await lowered(core, direct, blockJoin, -1, "wat_unguarded_join");

  const loop = moduleWat("(param $p0 i32)", "loop\nend\ni32.const -1\nreturn");
  expect(core.verifyBranchExitWat(direct, loop), 0, "wat_unsupported_loop");
  const loopAsm = await assembleWAT(loop);
  assert.equal(loopAsm.valid, true);
  expect(core.verifyBranchExitWasm(direct, Buffer.from(loopAsm.wasm)), 0, "wasm_unsupported_loop");
});

test("Slice 11: GIR tampering, missing artifacts and cross-artifact mismatches fail closed", async () => {
  const r = await compiled(M);
  let a = copyArtifacts(r);
  a.gir.branchControl.flows[0].body[0].otherwise = [{ s: "return", value: { e: "const", v: 1 } }];
  expect(core.verifyBranchExitGir(M, a.gir), -1, "gir_permissive_default");
  expect(await core.proveBranchExitLowering(M, a), -1, "gir_permissive_default");

  a = copyArtifacts(r);
  delete a.gir.branchControl.flows[0].body[0].otherwise;
  expect(core.verifyBranchExitGir(M, a.gir), -1, "ir_malformed");

  a = copyArtifacts(r);
  a.gir.branchControl.flows[0].body[0].arms[0].body = [{ s: "return", value: { e: "const", v: 11 } }];
  expect(core.verifyBranchExitGir(M, a.gir), -1, "gir_branch_preservation");

  a = copyArtifacts(r);
  a.gir.branchControl.sourceHash = "0".repeat(64);
  expect(core.verifyBranchExitGir(M, a.gir), -1, "gir_source_binding");

  a = copyArtifacts(r);
  a.gir.flows[0].qualifier = "flow";
  expect(core.verifyBranchExitGir(M, a.gir), -1, "gir_metadata_mismatch");

  a = copyArtifacts(r);
  a.wasm = Buffer.from((await compiled(G1)).artifacts.wasm);
  const mismatch = await core.proveBranchExitLowering(M, a);
  expect(mismatch, -1);
  assert.equal(mismatch.stages.binding.reason, "wat_wasm_mismatch");

  for (const key of ["gir", "wat", "wasm"]) {
    a = copyArtifacts(r);
    delete a[key];
    expect(await core.proveBranchExitLowering(M, a), 0, key + "_missing");
  }
  a = copyArtifacts(r);
  delete a.gir;
  a.wat = "(module";
  expect(await core.proveBranchExitLowering(M, a), -1);

  expect(core.verifyBranchExitWat(M, undefined), 0);
  expect(core.verifyBranchExitWasm(M, undefined), 0);
  expect(core.verifyBranchExitGir(M, undefined), 0);
  expect(core.verifyBranchExitWat(M, "(module"), -1);
  expect(core.verifyBranchExitWasm(M, new Uint8Array([0, 1, 2])), -1);
  expect(core.verifyBranchExitWasm(M, (await compiled(M)).artifacts.wasm.subarray(0, 20)), -1);

  let reads = 0;
  a = copyArtifacts(r);
  Object.defineProperty(a, "wat", { enumerable: true, get() { reads += 1; return r.artifacts.wat; } });
  expect(await core.proveBranchExitLowering(M, a), -1, "artifacts_accessor");
  assert.equal(reads, 0);

  const negative = program("a: Int) -> Int", "  match a {\n    -1 => return -1\n    _ => return 0\n  }");
  expect(core.proveSourceBranchExits(negative), -1, "source_parse_error");
  expect(await core.proveBranchExitLowering(negative), -1);
});

test("Slice 11: enforcement requires a fresh authorization on every call", async () => {
  let calls = 0;
  const first = await core.enforceBranchExitLowering(G1, async (hashes) => {
    calls += 1;
    assert.equal(hashes.source.length, 64);
    return 1;
  });
  assert.equal(first.enforcementVerdict, 1);
  const second = await core.enforceBranchExitLowering(G1, async () => { calls += 1; return 0; });
  assert.equal(second.evidenceVerdict, 1);
  assert.equal(second.authorization, 0);
  assert.equal(second.enforcementVerdict, -1);
  assert.equal(calls, 2);
  const missing = await core.enforceBranchExitLowering(undefined, async () => { calls += 1; return 1; });
  assert.equal(missing.evidenceVerdict, 0);
  assert.equal(missing.enforcementVerdict, -1);
  assert.equal(calls, 2);
});

async function compilePolicy(source, name) {
  const parsed = L.parseProgram(source, name + ".fungi", { requireVersionHeader: true });
  assert.deepEqual((parsed.diagnostics ?? []).filter((d) => d.severity === "error"), []);
  assert.deepEqual((L.checkTypes(parsed.ast).diagnostics ?? []).filter((d) => d.severity === "error"), []);
  const fx = L.checkEffects(parsed.flows, parsed.ast, "production", true);
  const { gir } = L.emitGIR(parsed.ast, parsed.flows, fx);
  const wat = L.renderWAT(L.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", parsed.ast, true));
  const wasm = await binary(wat);
  const mod = new WebAssembly.Module(wasm);
  assert.equal(WebAssembly.Module.imports(mod).length, 0);
  return new WebAssembly.Instance(mod).exports;
}

const POLICY_MUTANTS = [
  ["source-if-chain", "beSourceIfK3", "if chained == 1 { return -1 }", "if chained == 1 { return 1 }", (w) => w.beSourceIfK3(1, 1, 1), -1],
  ["source-if-exit", "beSourceIfK3", "return exits", "return 1", (w) => w.beSourceIfK3(1, 0, 0), 0],
  ["source-if-deny", "beSourceIfK3", "if exits == -1 { return -1 }", "if exits == -1 { return 1 }", (w) => w.beSourceIfK3(-1, 1, 2), -1],
  ["source-match-empty", "beSourceMatchK3", "if armCount <= 0 { return -1 }", "if armCount < 0 { return -1 }", (w) => w.beSourceMatchK3(0, 1, 1), -1],
  ["source-match-wildcard", "beSourceMatchK3", "return lpAndK3(armsK3, wildcardK3)", "return lpAndK3(armsK3, 1)", (w) => w.beSourceMatchK3(1, 1, -1), -1],
  ["source-default", "beSourceDefaultK3", "_ => return -1", "_ => return 1", (w) => w.beSourceDefaultK3(3), -1],
  ["source-default-unknown", "beSourceDefaultK3", "0 => return 0", "0 => return -1", (w) => w.beSourceDefaultK3(0), 0],
  ["source-check-deny", "beSourceCheckK3", "if denyCount != 1 { return -1 }", "if denyCount != 1 { return 1 }", (w) => w.beSourceCheckK3(0, 1, 1, 1), -1],
  ["source-check-ambig", "beSourceCheckK3", "if ambigCount != 1 { return -1 }", "if ambigCount != 1 { return 1 }", (w) => w.beSourceCheckK3(1, 0, 1, 1), -1],
  ["source-check-if", "beSourceCheckK3", "if allowCount != 1 { return -1 }", "if allowCount != 1 { return 1 }", (w) => w.beSourceCheckK3(1, 1, 0, 1), -1],
  ["source-k3-deny", "beSourceK3ArmK3", "if resultKind == 1 { return 1 }\n    return -1", "if resultKind == 1 { return 1 }\n    return 1", (w) => w.beSourceK3ArmK3(1, 3), -1],
  ["source-k3-ambig", "beSourceK3ArmK3", "if resultKind == 2 { return 1 }\n    return -1", "if resultKind == 2 { return 1 }\n    return 1", (w) => w.beSourceK3ArmK3(2, 3), -1],
  ["source-forbidden", "beForbiddenK3", "if forbiddenCount > 0 { return -1 }", "if forbiddenCount > 0 { return 1 }", (w) => w.beForbiddenK3(1), -1],
  ["lowered-if-then", "beLoweredIfK3", "if a == -1 { return -1 }", "if a == -1 { return 1 }", (w) => w.beLoweredIfK3(-1, 1), -1],
  ["lowered-if-else", "beLoweredIfK3", "if b == -1 { return -1 }", "if b == -1 { return 1 }", (w) => w.beLoweredIfK3(1, -1), -1],
  ["lowered-if-unknown", "beLoweredIfK3", "if b == 0 { return 0 }", "if b == 0 { return 1 }", (w) => w.beLoweredIfK3(1, 0, ), -1],
  ["lowered-join", "beLoweredJoinK3", "_ => return -1", "_ => return 1", (w) => w.beLoweredJoinK3(2), -1],
  ["lowered-default", "beLoweredDefaultK3", "if kind == 0 { return 0 }\n  return -1", "if kind == 0 { return 0 }\n  return 1", (w) => w.beLoweredDefaultK3(3), -1],
  ["lowered-default-unknown", "beLoweredDefaultK3", "if kind == 0 { return 0 }", "if kind == 0 { return 1 }", (w) => w.beLoweredDefaultK3(0), 0],
  ["lowered-table-empty", "beLoweredTableK3", "if targetCount <= 0 { return -1 }", "if targetCount < 0 { return -1 }", (w) => w.beLoweredTableK3(0, 1, 1), -1],
  ["lowered-table-default", "beLoweredTableK3", "if fallback == -1 { return -1 }", "if fallback == -1 { return 1 }", (w) => w.beLoweredTableK3(1, 1, -1), -1],
  ["lowered-k3-deny", "beLoweredK3ArmK3", "if resultKind == 1 { return 1 }\n      return -1", "if resultKind == 1 { return 1 }\n      return 1", (w) => w.beLoweredK3ArmK3(1, 3), -1],
  ["lowered-k3-ambig", "beLoweredK3ArmK3", "if resultKind == 2 { return 1 }\n      return -1", "if resultKind == 2 { return 1 }\n      return 1", (w) => w.beLoweredK3ArmK3(2, 3), -1],
  ["binding-missing", "beBindingK3", "if present == 0 { return 0 }", "if present == 0 { return 1 }", (w) => w.beBindingK3(0, 1), 0],
  ["binding-mismatch", "beBindingK3", "if equal == 0 { return -1 }", "if equal == 0 { return 1 }", (w) => w.beBindingK3(1, 0), -1],
  ["compose-gir", "beComposeK3", "let a: Int = lpAndK3(sourceK3, girK3)", "let a: Int = lpAndK3(sourceK3, 1)", (w) => w.beComposeK3(1, -1, 1, 1, 1), -1],
  ["compose-wat", "beComposeK3", "let b: Int = lpAndK3(watK3, wasmK3)", "let b: Int = lpAndK3(1, wasmK3)", (w) => w.beComposeK3(1, 1, -1, 1, 1), -1],
  ["compose-wasm", "beComposeK3", "let b: Int = lpAndK3(watK3, wasmK3)", "let b: Int = lpAndK3(watK3, 1)", (w) => w.beComposeK3(1, 1, 1, 0, 1), 0],
  ["compose-binding", "beComposeK3", "return lpAndK3(c, bindingK3)", "return lpAndK3(c, 1)", (w) => w.beComposeK3(1, 1, 1, 1, -1), -1],
  ["enforce-verdict", "beEnforceK3", "if verdict != 1 { return -1 }", "if verdict != 1 { return 1 }", (w) => w.beEnforceK3(0, 1), -1],
  ["enforce-authorization", "beEnforceK3", "if authorization != 1 { return -1 }", "if authorization != 1 { return 1 }", (w) => w.beEnforceK3(1, 0), -1],
];
POLICY_MUTANTS[15][4] = (w) => w.beLoweredIfK3(1, 0);
POLICY_MUTANTS[15][5] = 0;

test("Slice 11: targeted .fungi policy mutants recompiled to WASM are all killed", async (t) => {
  const source = fs.readFileSync(POLICY, "utf8");
  const canonical = new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(path.join(PKG, "wasm", "compiler_termination_branch_policy.wasm")))).exports;
  let killed = 0;
  const failures = [];
  for (const [id, name, find, edit, probe, expected] of POLICY_MUTANTS) {
    try {
      const start = source.indexOf("pure flow " + name + "(");
      assert.ok(start >= 0, id);
      const next = source.indexOf("\npure flow ", start + 1);
      const end = next < 0 ? source.length : next;
      const body = source.slice(start, end);
      assert.equal(body.split(find).length - 1, 1, id + " mutation anchor");
      assert.equal(probe(canonical), expected, id + " canonical");
      const mutated = source.slice(0, start) + body.replace(find, () => edit) + source.slice(end);
      const w = await compilePolicy(mutated, id);
      assert.notEqual(probe(w), expected, id + " survived");
      killed += 1;
    } catch (e) {
      failures.push(id + ": " + String(e && e.message).slice(0, 300));
    }
  }
  assert.deepEqual(failures, []);
  assert.equal(killed, POLICY_MUTANTS.length);
  t.diagnostic("Slice 11 policy mutants killed: " + killed + "/" + POLICY_MUTANTS.length);
});

let serial = 0;
async function withHost(transform, fn, backendMode = "normal") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-branch-exit-"));
  try {
    fs.mkdirSync(path.join(dir, "host"));
    fs.mkdirSync(path.join(dir, "wasm"));
    let source = transform(fs.readFileSync(HOST, "utf8"));
    for (const dep of ["lexer.mjs", "parser.mjs", "gir.mjs", "gir-v2.mjs", "termination-branch-proof.mjs"]) {
      const anchor = 'from "./' + dep + '"';
      assert.equal(source.split(anchor).length - 1, 1, dep);
      source = source.replace(anchor, () => "from " + JSON.stringify(pathToFileURL(path.join(PKG, "host", dep)).href));
    }
    const backendUrl = pathToFileURL(path.join(PKG, "wasm", "build-branch-exit.mjs")).href;
    fs.writeFileSync(path.join(dir, "wasm", "build-branch-exit.mjs"), [
      "import { compileBranchCandidate as real } from " + JSON.stringify(backendUrl) + ";",
      "export { assembleBranchWat } from " + JSON.stringify(backendUrl) + ";",
      "let calls = 0;",
      "export async function compileBranchCandidate(source) {",
      "  const r = await real(source);",
      "  calls += 1;",
      backendMode === "nondeterministic" ? "  if (calls === 2) return { wat: r.wat, wasm: Buffer.concat([r.wasm, Buffer.from([0])]) };" : "",
      backendMode === "different" ? "  return { wat: Buffer.from(r.wat.toString('utf8') + '\\n'), wasm: r.wasm };" : "",
      "  return r;",
      "}",
    ].join("\n"));
    const file = path.join(dir, "host", "branch-exit-lowering.mjs");
    fs.writeFileSync(file, source);
    serial += 1;
    return await fn(await import(pathToFileURL(file).href + "?v=" + serial));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function bypass(gate) {
  return (source) => {
    const lines = source.split("\n");
    const hits = lines.map((line, i) => line.endsWith("// gate-" + gate) ? i : -1).filter((i) => i >= 0);
    assert.equal(hits.length, 1, gate + " mutation anchor");
    lines[hits[0]] = "";
    return lines.join("\n");
  };
}
function outcome(r) {
  return JSON.stringify({ verdict: r.verdict, reason: r.reason, binding: r.stages?.binding?.reason });
}

test("Slice 11: targeted host bypass mutants are all killed", async (t) => {
  const negatives = await loweredNegatives();
  const fixture = (name) => {
    const found = negatives.find((x) => x[0] === name);
    assert.ok(found, name);
    return found;
  };
  const sourceCase = (name) => {
    const found = SOURCE_NEGATIVES.find((x) => x[0] === name);
    assert.ok(found, name);
    return found[1];
  };
  const mr = await compiled(M);
  const girCase = (edit) => {
    const g = structuredClone(mr.artifacts.gir);
    edit(g);
    return g;
  };
  const direct = program("a: Int) -> Int", "  return -1");
  const watProbe = (name) => (h) => {
    const [, source, wat] = fixture(name);
    return h.verifyBranchExitWat(source, wat);
  };

  const cases = [
    ["source-forbidden", (h) => h.proveSourceBranchExits(sourceCase("elseif"))],
    ["source-chain", (h) => h.proveSourceBranchExits(sourceCase("disguised else chain"))],
    ["source-if", (h) => h.proveSourceBranchExits(sourceCase("missing else"))],
    ["source-match", (h) => h.proveSourceBranchExits(sourceCase("missing wildcard"))],
    ["source-check", (h) => h.proveSourceBranchExits(change(G4, "ambig: { return 0 }", "ambig: { let x: Int = 0 }"))],
    ["source-default", (h) => h.proveSourceBranchExits(sourceCase("permissive wildcard"))],
    ["source-k3", (h) => h.proveSourceBranchExits(sourceCase("deny grants"))],
    ["lowered-default", watProbe("permissive wildcard")],
    ["lowered-k3", watProbe("ambig grants")],
    ["lowered-join", watProbe("unguarded join")],
    ["block-join", (h) => h.verifyBranchExitWat(direct, moduleWat("(param $p0 i32)", "block\nlocal.get $p0\nbr_if 0\nend\ni32.const -1\nreturn"))],
    ["lowered-value-if", (h) => h.verifyBranchExitWat(EXPLICIT, moduleWat("(param $p0 i32)", "(if (result i32) (local.get $p0) (then (i32.const 777) (i32.const 777)) (else (i32.const -1)))"))],
    ["lowered-if", watProbe("then fall-through")],
    ["function-end", watProbe("function fall-through")],
    ["lowered-table", (h) => h.verifyBranchExitWat(direct, moduleWat("(param $p0 i32)", "i32.const 1\nlocal.get $p0\nbr_table 0 0"))],
    ["lowered-preservation", watProbe("changed condition")],
    ["gir-source", (h) => h.verifyBranchExitGir(M, girCase((g) => { g.branchControl.sourceHash = "0".repeat(64); }))],
    ["gir-metadata", (h) => h.verifyBranchExitGir(M, girCase((g) => { g.flows[0].qualifier = "flow"; }))],
    ["gir-preservation", (h) => h.verifyBranchExitGir(M, girCase((g) => { g.branchControl.flows[0].body[0].arms[0].body[0].value.v = 11; }))],
    ["deterministic", (h) => h.proveBranchExitLowering(M), "nondeterministic"],
    ["wat-wasm", (h) => {
      const a = copyArtifacts(mr);
      a.wasm = Buffer.from(a.wasm);
      return h.proveBranchExitLowering(M, { ...a, wasm: new Uint8Array([0]) });
    }],
    ["reproduced", (h) => h.proveBranchExitLowering(M, copyArtifacts(mr)), "different"],
  ];

  let killed = 0;
  const failures = [];
  for (const [gate, probe, mode = "normal"] of cases) {
    try {
      const baseline = await withHost((s) => s, async (h) => {
        expect(h.proveSourceBranchExits(G1), 1);
        return outcome(await probe(h));
      }, mode);
      assert.equal(JSON.parse(baseline).verdict, -1, gate + " canonical baseline: " + baseline);
      const mutated = await withHost(bypass(gate), async (h) => outcome(await probe(h)), mode);
      assert.notEqual(mutated, baseline, gate + " survived");
      killed += 1;
    } catch (e) {
      failures.push(gate + ": " + String(e && e.message).slice(0, 400));
    }
  }
  assert.deepEqual(failures, []);
  assert.equal(killed, cases.length);
  t.diagnostic("Slice 11 host mutants killed: " + killed + "/" + cases.length);
});

test("Slice 11: policy integrity is checked again on every verification", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-branch-pin-"));
  try {
    for (const sub of ["src", "host", "wasm"]) fs.mkdirSync(path.join(dir, sub));
    for (const rel of [
      "src/compiler_termination_branch_policy.fungi",
      "wasm/compiler_termination_branch_policy.wat",
      "wasm/compiler_termination_branch_policy.wasm",
      "wasm/build-manifest.json",
    ]) fs.copyFileSync(path.join(PKG, rel), path.join(dir, rel));
    let term = fs.readFileSync(path.join(PKG, "host", "termination-branch-proof.mjs"), "utf8");
    for (const dep of ["_k3.mjs", "lexer.mjs", "parser.mjs", "gir.mjs"]) {
      term = term.replace('from "./' + dep + '"', () => "from " + JSON.stringify(pathToFileURL(path.join(PKG, "host", dep)).href));
    }
    fs.writeFileSync(path.join(dir, "host", "termination-branch-proof.mjs"), term);
    let host = fs.readFileSync(HOST, "utf8");
    for (const dep of ["lexer.mjs", "parser.mjs", "gir.mjs", "gir-v2.mjs", "wasm-encode.mjs"]) {
      host = host.replace('from "./' + dep + '"', () => "from " + JSON.stringify(pathToFileURL(path.join(PKG, "host", dep)).href));
    }
    fs.writeFileSync(path.join(dir, "host", "branch-exit-lowering.mjs"), host);
    const h = await import(pathToFileURL(path.join(dir, "host", "branch-exit-lowering.mjs")).href);
    expect(h.proveSourceBranchExits(G1), 1);
    const wasmPath = path.join(dir, "wasm", "compiler_termination_branch_policy.wasm");
    const bytes = fs.readFileSync(wasmPath);
    bytes[bytes.length - 1] ^= 1;
    fs.writeFileSync(wasmPath, bytes);
    expect(h.proveSourceBranchExits(G1), -1, "policy_integrity");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
