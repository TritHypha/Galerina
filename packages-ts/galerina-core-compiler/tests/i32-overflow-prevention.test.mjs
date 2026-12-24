/**
 * i32 Overflow Prevention, Trap-Reason Register, Re-Check-Gated Proposals & Anti-Vacuity Mutants
 * TS-freeze exception (owner-approved 2026-12-19, t1194s5790).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as L from "./runtime-testing.mjs";

async function compileAndInstantiate(src) {
  const p = L.parseProgram(src.trimStart(), "ovf.fungi");
  const parseErrs = (p.diagnostics ?? []).filter((d) => d.severity === "error");
  assert.equal(parseErrs.length, 0, "parse errors: " + parseErrs.map((e) => e.message).join("; "));
  const fx = L.checkEffects(p.flows, p.ast);
  const { gir } = L.emitGIR(p.ast, p.flows, fx);
  const wat = L.renderWAT(L.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", p.ast, true));
  const asm = await L.assembleWAT(wat);
  assert.ok(asm.valid && asm.diagnostics.length === 0, "WAT assembly failed: " + JSON.stringify(asm.diagnostics));
  const { instance } = await WebAssembly.instantiate(asm.wasm, {});
  return { wat, instance, parsed: p };
}

const PRE_FIX_LAPLACE = `
@version 1
pure flow laplaceShrinkScoreBp(hits: Int, n: Int, parentBp: Int, prior: Int) -> Int
contract { effects {} }
{
  if hits < 0 { return -1 }
  if n < 0 { return -1 }
  if hits > n { return -1 }
  if parentBp < 0 { return -1 }
  if parentBp > 10000 { return -1 }
  if prior < 1 { return -1 }
  let denom: Int = n + prior
  let numer: Int = hits * 10000 + prior * parentBp
  return numer / denom
}
`;

describe("K3 i32 interval/range overflow checker (TS-freeze exception 2026-12-19)", () => {
  it("flags pre-fix laplaceShrinkScoreBp as FUNGI-INT-OVF-002 (UNKNOWN) and promotes to error in strict mode", () => {
    const p = L.parseProgram(PRE_FIX_LAPLACE, "pre_fix.fungi");
    const tc = L.checkTypes(p.ast);
    const ovf = tc.diagnostics.filter((d) => d.code === L.FUNGI_INT_OVF_UNPROVEN);
    assert.ok(ovf.length >= 1, "expected FUNGI-INT-OVF-002 on unbounded hits * 10000");
    assert.equal(ovf[0].verdict, "UNKNOWN");
    const strict = L.checkI32OverflowRanges(p.ast, { strictUnknownAsError: true });
    assert.ok(strict.diagnostics.every((d) => d.severity === "error"), "strict mode must promote UNKNOWN to error");
  });

  it("flags definite overflow (FUNGI-INT-OVF-001, K3 DENY, compile error) on constant and guarded expressions", () => {
    const src = `
@version 1
pure flow constMul() -> Int contract { effects {} } { return 2000000000 * 2000000000 }
pure flow constAdd() -> Int contract { effects {} } { return 2147483647 + 1 }
pure flow constSub() -> Int contract { effects {} } { return -2147483648 - 1 }
pure flow guardedLaplace(hits: Int) -> Int contract { effects {} } {
  if hits < 214749 { return 0 }
  return hits * 10000
}
pure flow negMin(x: Int) -> Int contract { effects {} } {
  if x != -2147483648 { return 0 }
  return -x
}
`;
    const p = L.parseProgram(src, "definite.fungi");
    const res = L.checkI32OverflowRanges(p.ast);
    const denies = res.diagnostics.filter((d) => d.code === L.FUNGI_INT_OVF_DEFINITE);
    assert.equal(denies.length, 5, "all 5 definite overflow flows must emit FUNGI-INT-OVF-001 DENY");
    for (const d of denies) {
      assert.equal(d.severity, "error", "RD-0239: definite overflow must be a compile error, never a warning");
      assert.equal(d.verdict, "DENY");
    }
    // checkTypes must surface the exact same compile errors automatically for direct compiler callers
    const tc = L.checkTypes(p.ast);
    const tcDenies = tc.diagnostics.filter((d) => d.code === L.FUNGI_INT_OVF_DEFINITE && d.severity === "error");
    assert.equal(tcDenies.length, 5);
  });

  it("proves bounded expressions and repo-owned fixture 100% safe (0 DENY, 0 UNKNOWN, COMPLETE coverage)", () => {
    const safeSrc = `
@version 1
pure flow bounded(a: Int, b: Int) -> Int contract { effects {} } {
  if a < 0 { return -1 }
  if a > 1000 { return -1 }
  if b < 0 { return -1 }
  if b > 1000 { return -1 }
  return a * b + 42
}
`;
    const pSafe = L.parseProgram(safeSrc, "safe.fungi");
    const rSafe = L.checkI32OverflowRanges(pSafe.ast);
    assert.equal(rSafe.diagnostics.length, 0);

    // Audit #16: repository-owned bounded Laplace shrinkage fixture (no external D:/ path dependency)
    const boundedLaplaceSrc = [
      "@version 1",
      "pure flow laplaceBounded(hits: Int, total: Int, priorBp: Int) -> Int contract { effects {} } {",
      "  if hits < 0 { return -1 }",
      "  if hits > 10000 { return -1 }",
      "  if total < 1 { return -1 }",
      "  if total > 10000 { return -1 }",
      "  if priorBp < 0 { return -1 }",
      "  if priorBp > 10000 { return -1 }",
      "  let num: Int = hits * 10000 + priorBp * 10",
      "  let den: Int = total + 10",
      "  return num / den",
      "}"
    ].join("\n");
    const pFix = L.parseProgram(boundedLaplaceSrc, "bounded_laplace_fixture.fungi", { requireVersionHeader: true });
    const rFix = L.checkI32OverflowRanges(pFix.ast);
    assert.equal(rFix.definiteOverflowCount, 0);
    assert.equal(rFix.unprovenOverflowCount, 0);
    assert.equal(rFix.analysisCoverage, "COMPLETE");
  });
});

describe("WASM runtime i32 trap-reason register (keeps deliberate unreachable trap intact)", () => {
  it("records distinct trap reasons for add(1), sub(2), mul(3), neg(4) and pre-fix laplaceShrinkScoreBp", async () => {
    const src = `
@version 1
pure flow doAdd(a: Int, b: Int) -> Int contract { effects {} } { return a + b }
pure flow doSub(a: Int, b: Int) -> Int contract { effects {} } { return a - b }
pure flow doMul(a: Int, b: Int) -> Int contract { effects {} } { return a * b }
pure flow doNeg(a: Int) -> Int contract { effects {} } { return -a }
`;
    const { instance } = await compileAndInstantiate(src);
    const ex = instance.exports;
    assert.equal(typeof ex.__fungi_trap_reason_get, "function");
    assert.equal(typeof ex.__fungi_trap_reason_clear, "function");
    assert.equal(ex.__fungi_trap_reason_get(), L.I32_TRAP_REASON.NONE);

    // 1. Add overflow
    assert.throws(() => ex.doAdd(2147483647, 1), WebAssembly.RuntimeError);
    assert.equal(ex.__fungi_trap_reason_get(), L.I32_TRAP_REASON.I32_ADD_OVERFLOW);
    assert.equal(L.decodeI32TrapReason(ex.__fungi_trap_reason_get()), "i32_add_overflow");
    ex.__fungi_trap_reason_clear();
    assert.equal(ex.__fungi_trap_reason_get(), 0);

    // 2. Sub overflow
    assert.throws(() => ex.doSub(-2147483648, 1), WebAssembly.RuntimeError);
    assert.equal(ex.__fungi_trap_reason_get(), L.I32_TRAP_REASON.I32_SUB_OVERFLOW);
    assert.equal(L.decodeI32TrapReason(ex.__fungi_trap_reason_get()), "i32_sub_overflow");
    ex.__fungi_trap_reason_clear();

    // 3. Mul overflow
    assert.throws(() => ex.doMul(2000000000, 2000000000), WebAssembly.RuntimeError);
    assert.equal(ex.__fungi_trap_reason_get(), L.I32_TRAP_REASON.I32_MUL_OVERFLOW);
    assert.equal(L.decodeI32TrapReason(ex.__fungi_trap_reason_get()), "i32_mul_overflow");
    ex.__fungi_trap_reason_clear();

    // 4. Neg overflow (-INT32_MIN)
    assert.throws(() => ex.doNeg(-2147483648), WebAssembly.RuntimeError);
    assert.equal(ex.__fungi_trap_reason_get(), L.I32_TRAP_REASON.I32_NEG_OVERFLOW);
    assert.equal(L.decodeI32TrapReason(ex.__fungi_trap_reason_get()), "i32_neg_overflow");

    // 5. Real reproduction pin: pre-fix laplaceShrinkScoreBp(214749, 214749, 5000, 20)
    const { instance: lapInst } = await compileAndInstantiate(PRE_FIX_LAPLACE);
    assert.throws(() => lapInst.exports.laplaceShrinkScoreBp(214749, 214749, 5000, 20), WebAssembly.RuntimeError);
    assert.equal(lapInst.exports.__fungi_trap_reason_get(), L.I32_TRAP_REASON.I32_MUL_OVERFLOW);
    assert.equal(L.decodeI32TrapReason(lapInst.exports.__fungi_trap_reason_get()), "i32_mul_overflow");
  });
});

describe("Re-check-gated overflow fix proposals (RD-0702 / RD-0755 / RD-0438)", () => {
  it("never auto-applies owner-approval width widening and gates candidate edits on recheck", () => {
    const p = L.parseProgram(PRE_FIX_LAPLACE, "pre_fix.fungi");
    const res = L.checkI32OverflowRanges(p.ast);
    const out = L.proposeOverflowAutoFix(PRE_FIX_LAPLACE, res.diagnostics, 1, () => 0);
    assert.ok(out.skippedOwnerApprovalCount >= 1, "width-widening proposals must require owner approval");
    assert.equal(out.outcome.accepted, false, "no silent mutation when no machine FixEdit is attached");
    assert.equal(out.outcome.fixedSource, PRE_FIX_LAPLACE);

    // Synthetic candidate FixEdit: accepted ONLY when recheck improves/preserves error count, rejected on regression or throw
    const src = "@version 1\npure flow f() -> Int contract { effects {} } { return 2000000000 * 2000000000 }\n";
    const p2 = L.parseProgram(src, "f.fungi");
    const r2 = L.checkI32OverflowRanges(p2.ast);
    const withGoodEdit = [{
      ...r2.diagnostics[0],
      proposals: [{
        kind: "guard-insertion",
        requiresOwnerApproval: false,
        summary: "rescale constant",
        explain: "rescale",
        fixEdit: { line: 2, column: 55, endColumn: 78, replacement: "2000 * 2000" },
      }],
    }];
    const recheckFn = (candidate) => {
      const cp = L.parseProgram(candidate, "f.fungi");
      const errs = (cp.diagnostics ?? []).filter((d) => d.severity === "error").length;
      return errs + L.checkI32OverflowRanges(cp.ast).definiteOverflowCount;
    };
    const good = L.proposeOverflowAutoFix(src, withGoodEdit, 1, recheckFn);
    assert.equal(good.outcome.accepted, true);
    assert.ok(good.outcome.fixedSource.includes("2000 * 2000"));

    const bad = L.proposeOverflowAutoFix(src, withGoodEdit, 0, () => 99);
    assert.equal(bad.outcome.accepted, false);
    assert.equal(bad.outcome.fixedSource, src);

    const throwing = L.proposeOverflowAutoFix(src, withGoodEdit, 1, () => { throw new Error('boom'); });
    assert.equal(throwing.outcome.accepted, false);
    assert.equal(throwing.outcome.fixedSource, src);
  });
});

describe("Anti-vacuity mutants: mutating trap guard or reason register MUST be caught", () => {
  it("M1: stripping global.set $__fungi_trap_reason from WAT is caught by trap-reason readback", async () => {
    const { wat } = await compileAndInstantiate(PRE_FIX_LAPLACE);
    const mutatedWat = wat.replace("(global.set $__fungi_trap_reason (i32.const 3))", "(nop)");
    assert.notEqual(mutatedWat, wat, "mutant anchor must match");
    const asm = await L.assembleWAT(mutatedWat);
    assert.ok(asm.valid);
    const { instance } = await WebAssembly.instantiate(asm.wasm, {});
    assert.throws(() => instance.exports.laplaceShrinkScoreBp(214749, 214749, 5000, 20), WebAssembly.RuntimeError);
    assert.notEqual(instance.exports.__fungi_trap_reason_get(), L.I32_TRAP_REASON.I32_MUL_OVERFLOW, 'mutant M1 must fail the MUL_OVERFLOW assertion');
  });

  it("M2: stripping unreachable from $fungi_checked_mul_i32 turns fail-closed trap into silent wrap (caught)", async () => {
    const { wat } = await compileAndInstantiate(PRE_FIX_LAPLACE);
    const mutatedWat = wat.replace("(global.set $__fungi_trap_reason (i32.const 3)) unreachable", "(global.set $__fungi_trap_reason (i32.const 3))");
    assert.notEqual(mutatedWat, wat, "mutant M2 anchor must match");
    const asm = await L.assembleWAT(mutatedWat);
    assert.ok(asm.valid);
    const { instance } = await WebAssembly.instantiate(asm.wasm, {});
    let trapped = false;
    try { instance.exports.laplaceShrinkScoreBp(214749, 214749, 5000, 20); } catch { trapped = true; }
    assert.equal(trapped, false, "mutant M2 must silently wrap instead of trapping, proving our trap assertion is non-vacuous");
  });
});

describe("2026-12-20 Audit regression suite (#01, #02, #03, #07, #08, #09, #12)", () => {
  it("#01: galerina.mjs check refuses definite signed i32 overflow (FUNGI-INT-OVF-001) unconditionally", async () => {
    const { spawnSync } = await import("node:child_process");
    const os = await import("node:os");
    const path = await import("node:path");
    const tmp = path.join(os.tmpdir(), "galerina-ovf-01-" + Date.now() + ".fungi");
    fs.writeFileSync(tmp, "@version 1\npure flow boom() -> Int contract { effects {} } { return 2147483647 + 1 }\n", "utf8");
    const cli = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..", "..", "..", "galerina.mjs");
    const res = spawnSync(process.execPath, [cli, "check", tmp], { encoding: "utf8" });
    assert.notEqual(res.status, 0, "galerina check must refuse definite overflow");
    assert.match((res.stdout || "") + (res.stderr || ""), /FUNGI-INT-OVF-001/);
  });

  it("#02: foldStaticVerdict uses exact BigInt arithmetic beyond 2^53 and refuses floats as UNKNOWN", async () => {
    const inv = await import("../dist/invariant-discharge.js");
    const eqAst = { kind: "binaryExpr", value: "==", children: [{ kind: "numberLiteral", value: "9007199254740993" }, { kind: "numberLiteral", value: "9007199254740992" }] };
    assert.equal(inv.foldStaticVerdict(eqAst), -1, "2^53+1 == 2^53 must be -1 (DENY), never +1 via parseFloat");
    const fltAst = { kind: "binaryExpr", value: ">", children: [{ kind: "numberLiteral", value: "1.5" }, { kind: "numberLiteral", value: "1.0" }] };
    assert.equal(inv.foldStaticVerdict(fltAst), 0, "float literal comparison must stay 0 (UNKNOWN)");
  });

  it("#03: unsupported expressions in arithmetic report UNKNOWN coverage and FUNGI-INT-OVF-002", () => {
    const src = "@version 1\npure flow helper(x: Int) -> Int contract { effects {} } { return x }\npure flow caller(a: Int) -> Int contract { effects {} } { return helper(a) + 1 }\n";
    const p = L.parseProgram(src, "uncovered.fungi");
    const r = L.checkI32OverflowRanges(p.ast);
    assert.equal(r.analysisCoverage, "UNKNOWN");
    assert.ok(r.uncoveredExpressionCount >= 1);
    assert.ok(r.unprovenOverflowCount >= 1, "arithmetic on uncovered expression must emit FUNGI-INT-OVF-002");
  });

  it("#08 & #09: trap-reason resets on next call and 0 - INT32_MIN reports SUB(2) while -x reports NEG(4)", async () => {
    const src = "@version 1\npure flow zeroSub(x: Int) -> Int contract { effects {} } { return 0 - x }\npure flow unaryNeg(x: Int) -> Int contract { effects {} } { return -x }\npure flow safeAdd(a: Int, b: Int) -> Int contract { effects {} } { return a + b }\n";
    const { instance } = await compileAndInstantiate(src);
    const ex = instance.exports;
    assert.throws(() => ex.zeroSub(-2147483648), WebAssembly.RuntimeError);
    assert.equal(ex.__fungi_trap_reason_get(), L.I32_TRAP_REASON.I32_SUB_OVERFLOW, "0 - x must preserve SUB(2) identity");
    // #08: next successful call clears trap reason automatically without manual __fungi_trap_reason_clear()
    assert.equal(ex.safeAdd(1, 2), 3);
    assert.equal(ex.__fungi_trap_reason_get(), L.I32_TRAP_REASON.NONE, "trap reason must reset at function entry");
    assert.throws(() => ex.unaryNeg(-2147483648), WebAssembly.RuntimeError);
    assert.equal(ex.__fungi_trap_reason_get(), L.I32_TRAP_REASON.I32_NEG_OVERFLOW, "unary -x must report NEG(4)");
  });

  it("#12: computeAutoFix rejects equal-count error swap when structured diagnostics are verified", () => {
    const edit = [{ line: 1, column: 1, endLine: 1, endColumn: 2, replacement: "b" }];
    const swapOut = L.computeAutoFix("a", edit, 1, () => [{ code: "ERR-B", severity: "error" }], { originalDiagnostics: [{ code: "ERR-A", severity: "error" }] });
    assert.equal(swapOut.accepted, false, "swapping ERR-A for new ERR-B must be rejected");
    const noopNum = L.computeAutoFix("a", edit, 1, () => 1);
    assert.equal(noopNum.accepted, false, "equal numeric error count (1 -> 1) must be rejected");
  });
});

describe("i32-range-checker loop-floor + division soundness (Review 1 regression)", () => {
  it("does NOT keep minFloor across a subsequent division in a while loop body", () => {
    const src = `@version 1
pure flow loopFloorDivOverflow(n: Int) -> Int contract { effects {} } {
  if n < 10 { return 0 }
  if n > 20 { return 0 }
  let x: Int = n
  let i: Int = 0
  while i < 1 {
    if x < 10 { x = 10 }
    x = x / 2
    i = i + 1
  }
  let delta: Int = x - 10
  return -2147483648 + delta
}`;
    const p = L.parseProgram(src, "loop-floor-div.fungi");
    const r = L.checkI32OverflowRanges(p.ast, { strictUnknownAsError: true });
    assert.ok(r.diagnostics.length >= 1, "post-clamp division must invalidate minFloor and flag potential underflow");
    assert.ok(r.diagnostics.some((d) => d.code === "FUNGI-INT-OVF-002"));
  });

  it("does NOT preserve a <= b relation across a while loop when one side has a floor clamp", () => {
    const src = `@version 1
pure flow loopLeClamp(a0: Int, b0: Int) -> Int contract { effects {} } {
  if a0 < 10 { return 0 }
  if a0 > 100 { return 0 }
  if b0 < 10 { return 0 }
  if b0 > 100 { return 0 }
  if a0 > b0 { return 0 }
  let a: Int = a0
  let b: Int = b0
  let i: Int = 0
  while i < 1 {
    a = a / 2
    if a < 10 { a = 10 }
    b = b / 2
    i = i + 1
  }
  // b can become 5 while a is clamped to 10; b >= 10 must NOT be inferred via stale a <= b
  let d: Int = b - 10
  return -2147483648 + d
}`;
    const p = L.parseProgram(src, "loop-le-clamp.fungi");
    const r = L.checkI32OverflowRanges(p.ast, { strictUnknownAsError: true });
    assert.ok(r.diagnostics.length >= 1, "floor clamp on a must invalidate a <= b so b >= 10 is not falsely inferred");
    assert.ok(r.diagnostics.some((d) => d.code === "FUNGI-INT-OVF-002"));
  });

  it("still accepts valid end-of-body floor clamp after division (x = x / 2; if x < 10 { x = 10 })", () => {
    const src = `@version 1
pure flow loopDivThenClampSafe(n: Int) -> Int contract { effects {} } {
  if n < 10 { return 0 }
  if n > 20 { return 0 }
  let x: Int = n
  let i: Int = 0
  while i < 1 {
    x = x / 2
    if x < 10 { x = 10 }
    i = i + 1
  }
  let delta: Int = x - 10
  return -2147483648 + delta
}`;
    const p = L.parseProgram(src, "loop-div-then-clamp.fungi");
    const r = L.checkI32OverflowRanges(p.ast, { strictUnknownAsError: true });
    assert.equal(r.diagnostics.length, 0, "division followed by unconditional end-of-body floor clamp preserves x >= 10");
  });
});
