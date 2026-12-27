import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  classifyFailClosedRuntimeErrorK3,
  isFailClosedRuntimeError,
  flowGovernedPathRequiredK3,
} from "../host/interpreter-ops.mjs";
import * as L from "../../../../../packages-ts/galerina-core-compiler/dist/index.js";
import {
  executeFlow,
  executeFlowSync,
  parseProgram,
} from "../../../../../packages-ts/galerina-core-compiler/tests/runtime-testing.mjs";

const NESTED_INVARIANT_SRC = `@version 1

pure flow inner_pre(x: Int) -> Int
contract {
  effects {}
  invariant {
    ensure x > 0
  }
}
{
  return x + 1
}

pure flow inner_post(x: Int) -> Int
contract {
  effects {}
  invariant {
    ensure result > 0
  }
}
{
  return x - 10
}

pure flow mid_pre(x: Int) -> Int
contract { effects {} }
{
  let v = inner_pre(x)
  return v + 2
}

pure flow mid_post(x: Int) -> Int
contract { effects {} }
{
  let v = inner_post(x)
  return v + 2
}

flow inner_fault() -> Int
contract { effects {} }
{
  fault "inner-boom"
  return 1
}

flow passthrough(a: Int) -> Int
contract { effects {} }
{
  return 77
}

pure flow outer_pure_pre() -> Int
contract { effects {} }
{
  return mid_pre(-5)
}

pure flow outer_pure_post() -> Int
contract { effects {} }
{
  return mid_post(5)
}

flow outer_pre_let() -> Int
contract { effects {} }
{
  let unused = inner_pre(-5)
  fault "after-nested-invariant"
  return 99
}

flow outer_pre_mut() -> Int
contract { effects {} }
{
  mut unused = inner_pre(-5)
  return 99
}

flow outer_pre_stmt() -> Int
contract { effects {} }
{
  inner_pre(-5)
  return 99
}

flow outer_pre_assign() -> Int
contract { effects {} }
{
  mut a = 1
  a = inner_pre(-5)
  return 99
}

flow outer_pre_ok() -> Result<Int, String>
contract { effects {} }
{
  return Ok(inner_pre(-5))
}

flow outer_pre_arith() -> Int
contract { effects {} }
{
  return 1 + inner_pre(-5)
}

flow outer_pre_call_arg() -> Int
contract { effects {} }
{
  return passthrough(inner_pre(-5))
}

flow outer_pre_match() -> Int
contract { effects {} }
{
  match inner_pre(-5) {
    _ => return 99
  }
}

flow outer_pre_while() -> Int
contract { effects {} }
{
  while inner_pre(-5) {
    return 11
  }
  return 99
}

flow outer_pre_record() -> Int
contract { effects {} }
{
  let r = { a: inner_pre(-5) }
  return 99
}

flow outer_post_let() -> Int
contract { effects {} }
{
  let unused = inner_post(5)
  fault "after-nested-invariant"
  return 99
}

flow outer_post_stmt() -> Int
contract { effects {} }
{
  inner_post(5)
  return 99
}

flow outer_post_ok() -> Result<Int, String>
contract { effects {} }
{
  return Ok(inner_post(5))
}

flow outer_post_arith() -> Int
contract { effects {} }
{
  return 1 + inner_post(5)
}

flow outer_post_call_arg() -> Int
contract { effects {} }
{
  return passthrough(inner_post(5))
}

flow outer_post_match() -> Int
contract { effects {} }
{
  match inner_post(5) {
    _ => return 99
  }
}

flow outer_post_while() -> Int
contract { effects {} }
{
  while inner_post(5) {
    return 11
  }
  return 99
}

flow outer_fault_let() -> Int
contract { effects {} }
{
  let u = inner_fault()
  return 99
}

flow outer_good() -> Int
contract { effects {} }
{
  let a = mid_pre(5)
  let b = mid_post(20)
  return a + b
}
`;

const WASM_NESTED_SRC = `@version 1

pure flow inner_pre(x: Int) -> Int
contract {
  effects {}
  invariant {
    ensure x > 0
  }
}
{
  return x + 1
}

pure flow inner_post(x: Int) -> Int
contract {
  effects {}
  invariant {
    ensure result > 0
  }
}
{
  return x - 10
}

pure flow outer_pre_bad() -> Int
contract { effects {} }
{
  let unused = inner_pre(-5)
  return 99
}

pure flow outer_post_bad() -> Int
contract { effects {} }
{
  let unused = inner_post(5)
  return 99
}

pure flow outer_good() -> Int
contract { effects {} }
{
  let a = inner_pre(5)
  let b = inner_post(20)
  return a + b
}
`;

describe("Zero-import .fungi K3 gates for nested-flow invariant propagation", () => {
  it("classifies fail-closed runtimeError classes as DENY (-1) and soft/non-errors as ALLOW (+1)", () => {
    const hardCases = [
      ["[Flow 'f'] FUNGI-INV-000 trap 'ERR' fired", 1],
      ["[Flow 'f'] violated pre-condition 'ensure x > 0' — fail-closed (FUNGI-INV-001).", 2],
      ["[Flow 'f'] violated output post-condition 'ensure result > 0' — fail-closed (FUNGI-INV-002).", 3],
      ["[Flow 'f'] FUNGI-INV-005 violated body-local invariant", 4],
      ["[Flow 'f'] FUNGI-INV-006 non-bool body-local invariant", 4],
      ["[Flow 'f'] parameter 'x' DENIED admission (FUNGI-ADMIT-001).", 5],
      ["[Flow 'f'] admission predicate could not be evaluated (FUNGI-ADMIT-002).", 5],
      ["[Flow 'f'] fault: inner-boom", 6],
      ["IntegerOverflow", 7],
      ["DivisionByZero", 7],
      ["FloatNonFinite", 7],
      ["[Flow 'f'] Compute budget exceeded", 8],
      ["[Flow 'f'] Loop exceeded maximum iteration count", 8],
      ["[Flow 'f'] Recursion depth exceeded", 8],
    ];
    for (const [message, expectedClass] of hardCases) {
      const res = classifyFailClosedRuntimeErrorK3({ __tag: "runtimeError", message });
      assert.equal(res.verdict, -1, `expected -1 for ${message}`);
      assert.equal(res.failureClass, expectedClass, `class mismatch for ${message}`);
      assert.equal(res.mustPropagate, true);
      assert.equal(isFailClosedRuntimeError({ __tag: "runtimeError", message }), true);
    }

    const soft = classifyFailClosedRuntimeErrorK3({ __tag: "runtimeError", message: "Field 'foo' not found" });
    assert.equal(soft.verdict, 1);
    assert.equal(soft.failureClass, 0);
    assert.equal(soft.mustPropagate, false);

    const malformed = classifyFailClosedRuntimeErrorK3({ __tag: "runtimeError", message: 12345 });
    assert.equal(malformed.verdict, 0);
    assert.equal(malformed.mustPropagate, true);

    const okVal = classifyFailClosedRuntimeErrorK3({ __tag: "int", value: 42 });
    assert.equal(okVal.verdict, 1);
    assert.equal(okVal.mustPropagate, false);
  });

  it("enforces K3 governed-path admission across Cartesian boundary grid", () => {
    const tokens = [false, true, 0, 1, -1, 2, null, undefined, "true"];
    for (const d of tokens) {
      for (const c of tokens) {
        const res = flowGovernedPathRequiredK3(d, c);
        assert.ok(res.verdict === -1 || res.verdict === 0 || res.verdict === 1);
        if (d === false && c === false) {
          assert.equal(res.verdict, 1);
          assert.equal(res.requiresGovernedPath, false);
        } else if (typeof d === "boolean" && typeof c === "boolean") {
          assert.equal(res.verdict, -1);
          assert.equal(res.requiresGovernedPath, true);
        } else {
          assert.equal(res.verdict, 0);
          assert.equal(res.requiresGovernedPath, true);
        }
      }
    }
  });
});

describe("End-to-end nested-flow invariant fail-closed propagation (interpreter)", () => {
  const parsed = parseProgram(NESTED_INVARIANT_SRC, "nested-invariant.fungi", { requireVersionHeader: true });
  const parseErrors = parsed.diagnostics.filter((d) => d.severity === "error");
  assert.deepEqual(parseErrors, []);

  const preFailFlows = [
    "outer_pre_let",
    "outer_pre_mut",
    "outer_pre_stmt",
    "outer_pre_assign",
    "outer_pre_ok",
    "outer_pre_arith",
    "outer_pre_call_arg",
    "outer_pre_match",
    "outer_pre_while",
    "outer_pre_record",
  ];

  for (const flowName of preFailFlows) {
    it(`propagates nested pre-condition FUNGI-INV-001 fail-closed in ${flowName}`, async () => {
      const r = await executeFlow(flowName, new Map(), parsed.ast, parsed.flows);
      assert.equal(r.value.__tag, "runtimeError", `${flowName} must not return success`);
      assert.match(r.value.message, /FUNGI-INV-001/);
      assert.equal(r.diagnostics.some((d) => d.code === "FUNGI-INV-001"), true);
      assert.equal(r.diagnostics.some((d) => d.code === "FUNGI-FAULT-001"), false);
      assert.equal(JSON.stringify(r.diagnostics).includes("after-nested-invariant"), false);
    });
  }

  const postFailFlows = [
    "outer_post_let",
    "outer_post_stmt",
    "outer_post_ok",
    "outer_post_arith",
    "outer_post_call_arg",
    "outer_post_match",
    "outer_post_while",
  ];

  for (const flowName of postFailFlows) {
    it(`propagates nested post-condition FUNGI-INV-002 fail-closed in ${flowName}`, async () => {
      const r = await executeFlow(flowName, new Map(), parsed.ast, parsed.flows);
      assert.equal(r.value.__tag, "runtimeError", `${flowName} must not return success`);
      assert.match(r.value.message, /FUNGI-INV-002/);
      assert.equal(r.diagnostics.some((d) => d.code === "FUNGI-INV-002"), true);
      assert.equal(r.diagnostics.some((d) => d.code === "FUNGI-FAULT-001"), false);
      assert.equal(JSON.stringify(r.diagnostics).includes("after-nested-invariant"), false);
    });
  }

  it("propagates nested audited fault FUNGI-FAULT-001 fail-closed", async () => {
    const r = await executeFlow("outer_fault_let", new Map(), parsed.ast, parsed.flows);
    assert.equal(r.value.__tag, "runtimeError");
    assert.match(r.value.message, /inner-boom/);
    assert.equal(r.diagnostics.some((d) => d.code === "FUNGI-FAULT-001"), true);
  });

  it("refuses SyncInterpreter and pureFastPath bypass when a transitive callee has invariants", async () => {
    assert.equal(executeFlowSync("outer_pure_pre", new Map(), parsed.ast, parsed.flows), null);
    assert.equal(executeFlowSync("outer_pure_post", new Map(), parsed.ast, parsed.flows), null);

    const fastPre = await executeFlow(
      "outer_pure_pre",
      new Map(),
      parsed.ast,
      parsed.flows,
      undefined,
      undefined,
      { pureFastPath: true },
    );
    assert.equal(fastPre.value.__tag, "runtimeError");
    assert.match(fastPre.value.message, /FUNGI-INV-001/);

    const fastPost = await executeFlow(
      "outer_pure_post",
      new Map(),
      parsed.ast,
      parsed.flows,
      undefined,
      undefined,
      { pureFastPath: true },
    );
    assert.equal(fastPost.value.__tag, "runtimeError");
    assert.match(fastPost.value.message, /FUNGI-INV-002/);
  });

  it("succeeds normally when nested pre-conditions and post-conditions hold", async () => {
    const r = await executeFlow("outer_good", new Map(), parsed.ast, parsed.flows);
    assert.deepEqual(r.value, { __tag: "int", value: 20 });
    assert.deepEqual(r.diagnostics, []);
  });
});

describe("End-to-end nested-flow invariant fail-closed propagation (compiled WASM)", () => {
  it("traps unreachable on nested pre-condition and post-condition violations and succeeds on valid inputs", async () => {
    const parsed = parseProgram(WASM_NESTED_SRC, "wasm-nested.fungi", { requireVersionHeader: true });
    const fx = L.checkEffects(parsed.flows, parsed.ast, "production", true);
    const { gir } = L.emitGIR(parsed.ast, parsed.flows, fx);
    const watMod = L.buildWATModuleFromGIR(gir, undefined, "wasm-standalone", parsed.ast, true);
    const wat = L.renderWAT(watMod);
    const asm = await L.assembleWAT(wat);
    assert.equal(asm.valid, true, asm.error ?? "assembleWAT failed");

    const mod = new WebAssembly.Module(Buffer.from(asm.wasm));
    assert.equal(WebAssembly.Module.imports(mod).length, 0);
    const inst = new WebAssembly.Instance(mod);

    assert.equal(inst.exports.outer_good(), 16);
    assert.throws(() => inst.exports.outer_pre_bad(), /unreachable/);
    assert.throws(() => inst.exports.outer_post_bad(), /unreachable/);
  });
});
