import test from "node:test";
import assert from "node:assert/strict";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { emitGIR, emitVerifiedUnoptimizedGIR } from "../../core-compiler/host/gir.mjs";
import { compileSource, checkSource } from "../../core-compiler/host/pipeline.mjs";
import { checkFlowSignatures, checkEffectResults, checkGovernanceMode } from "../host/index.mjs";

const source = (declared = "") => [
  "@version 1",
  "flow kernel(left: Int) -> Int",
  "contract {",
  '  intent { "Compute a value." }',
  "  effects { " + declared + " }",
  "}",
  "{",
  "  return left",
  "}",
  "",
].join("\n");
const parse = (text = source()) => parseProgram(text, "kernel.fungi", { requireVersionHeader: true });
const denied = { projectDefault: "full", flowRequest: "lean" };

function refused(fn, code) {
  let result;
  assert.throws(() => { result = fn(); }, error => {
    assert.equal(error.code, code, error.message);
    assert.equal(error.diagnosticGate, true);
    assert.ok(error.diagnostics.some(d => d.code === code && d.severity === "error"));
    return true;
  });
  assert.equal(result, undefined);
}

test("direct emission and the pipeline refuse a governance opt-down", async () => {
  const text = source();
  const p = parse(text);
  refused(() => emitGIR(p.ast, p.flows, [], { governanceMode: denied }), "FUNGI-CONFIG-GOV-001");
  refused(() => emitGIR(structuredClone(p.ast), structuredClone(p.flows), [], {
    source: text, file: "kernel.fungi", requireVersionHeader: true, governanceMode: denied,
  }), "FUNGI-CONFIG-GOV-001");
  for (const compile of [compileSource, checkSource]) {
    const c = await compile(text, { file: "kernel.fungi", requireVersionHeader: true, governanceMode: denied });
    assert.equal(c.ok, false);
    assert.equal(c.gir, null);
    assert.equal(c.girHash, null);
    assert.equal(c.wasm, null);
    assert.ok(c.diagnostics.some(d => d.code === "FUNGI-CONFIG-GOV-001" && d.severity === "error"));
  }
});

test("caller options cannot bypass governance or effect checks", () => {
  const p = parse();
  const bypasses = [
    { skipGovernance: true },
    { skipChecks: true },
    { verified: true },
    { authorized: true },
    { release: false },
    { strictUnknownAsError: false },
    { govOk: true },
    { effectOk: true },
    { typeOk: true },
  ];
  for (const bypass of bypasses) {
    refused(() => emitGIR(p.ast, p.flows, [], { ...bypass, governanceMode: denied }), "FUNGI-CONFIG-GOV-001");
    refused(() => emitGIR(p.ast, p.flows, [{ flowName: "kernel", observedEffects: ["network.outbound"] }], bypass), "FUNGI-GIR-EFFECT");
  }
});

test("every emission rechecks governance without reusing an earlier decision", () => {
  const p = parse();
  const mode = { projectDefault: "full", flowRequest: "full" };
  assert.ok(emitVerifiedUnoptimizedGIR(p.ast, p.flows, [], { governanceMode: mode }).gir);
  mode.flowRequest = "lean";
  refused(() => emitGIR(p.ast, p.flows, [], { governanceMode: mode }), "FUNGI-CONFIG-GOV-001");
  mode.flowRequest = "full";
  assert.ok(emitVerifiedUnoptimizedGIR(p.ast, p.flows, [], { governanceMode: mode }).gir);

  const unreadable = { get projectDefault() { throw new Error("unreadable"); } };
  refused(() => emitGIR(p.ast, p.flows, [], { governanceMode: unreadable }), "FUNGI-CONFIG-GOV-001");
});

test("undeclared, duplicate-hidden and malformed effect results withhold GIR", () => {
  const p = parse();
  const violation = { flowName: "kernel", observedEffects: ["network.outbound"] };
  refused(() => emitGIR(p.ast, p.flows, [violation]), "FUNGI-GIR-EFFECT");
  refused(() => emitGIR(p.ast, p.flows, [violation, { flowName: "kernel", observedEffects: [] }]), "FUNGI-GIR-EFFECT");
  refused(() => emitGIR(p.ast, p.flows, [{ flowName: "kernel", observedEffects: "network.outbound" }]), "FUNGI-GIR-EFFECT");
  refused(() => emitGIR(p.ast, p.flows, "invalid"), "FUNGI-GIR-EFFECT");
  const accessor = { flowName: "kernel" };
  let calls = 0;
  Object.defineProperty(accessor, "observedEffects", { get() { calls++; return []; }, enumerable: true });
  // Lowering reads the supplied results before the final verification; the check itself must not call the getter.
  assert.equal(checkEffectResults(p.flows, [accessor])[0].code, "FUNGI-GIR-EFFECT");
  assert.equal(calls, 0);
  assert.throws(() => emitGIR(p.ast, p.flows, [accessor]), { code: "FUNGI-GIR-EFFECT" });
});

test("declared effects, default governance and valid type signatures still emit GIR", async () => {
  const text = source("audit.write");
  const p = parse(text);
  for (const opts of [{}, { governanceMode: "production" }, { governanceMode: { projectDefault: "full", flowRequest: "full" } }]) {
    const e = emitVerifiedUnoptimizedGIR(p.ast, p.flows, [{ flowName: "kernel", observedEffects: ["audit.write"] }], opts);
    assert.equal(e.gir.flows[0].effects.status, "compliant");
  }
  assert.deepEqual(checkFlowSignatures(p.flows), []);
  assert.equal(checkGovernanceMode(undefined).ok, true);
  const c = await compileSource(text, { file: "kernel.fungi", requireVersionHeader: true });
  assert.equal(c.ok, true);
  assert.ok(c.gir);
});
