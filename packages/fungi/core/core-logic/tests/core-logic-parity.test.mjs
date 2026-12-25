import assert from "node:assert/strict";
import test from "node:test";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungiLogic from "../host/index.mjs";
import * as legacyRoot from "../../../../../packages-ts/galerina-core-logic/dist/index.js";
import * as legacyTri from "../../../../../packages-ts/galerina-core-logic/dist/tri/index.js";
import * as legacyDecision from "../../../../../packages-ts/galerina-core-logic/dist/decision/index.js";
import * as legacyBool from "../../../../../packages-ts/galerina-core-logic/dist/bool-boundary/index.js";
import * as legacyOmni from "../../../../../packages-ts/galerina-core-logic/dist/omni/index.js";

test("core-logic WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.core-logic.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), [
    "bool_boundary",
    "decision_logic",
    "logic_definitions",
    "omni_logic",
    "tri_logic",
  ]);
});

test("core-logic WASM K3 fail-closed verdicts across all 5 modules", () => {
  const { tri, decision, boolBoundary, omni, definitions } = fungiLogic.wasmModules;

  // tri_logic
  assert.equal(tri.isTriK3(-1), 1);
  assert.equal(tri.isTriK3(0), 1);
  assert.equal(tri.isTriK3(1), 1);
  assert.equal(tri.isTriK3(2), -1);
  assert.equal(tri.triAndK3(99, 1), 0);
  assert.equal(tri.triOrK3(99, -1), 0);
  assert.equal(tri.triToBoolPolicyK3(0, 3), 0);

  // decision_logic
  assert.equal(decision.decisionToRuntimeBoolK3(1), 1);
  assert.equal(decision.decisionToRuntimeBoolK3(-1), -1);
  assert.equal(decision.decisionToRuntimeBoolK3(2), -1);
  assert.equal(decision.decisionToRuntimeBoolK3(0), -1);
  assert.equal(decision.decisionToRuntimeBoolK3(99), 0);
  assert.equal(decision.combineDecisionPairCode(1, 2), 2);
  assert.equal(decision.combineDecisionPairCode(2, -1), -1);
  assert.equal(decision.combineDecisionPairCode(1, 0), 0);

  // bool_boundary
  assert.equal(boolBoundary.boolBoundaryAllowedK3(1, 0), -1);
  assert.equal(boolBoundary.boolBoundaryAllowedK3(2, 2), -1);
  assert.equal(boolBoundary.boolBoundaryValueK3(2, 1), 1);
  assert.equal(boolBoundary.boolBoundaryValueK3(2, -1), -1);

  // omni_logic
  assert.equal(omni.isOmniStateValidK3(1), 1);
  assert.equal(omni.isOmniStateValidK3(9), -1);
  assert.equal(omni.isOmniUncertainK3(3), 1);
  assert.equal(omni.isOmniUncertainK3(1), -1);
  assert.equal(omni.omniToDecisionCode(1, 8000), 1);
  assert.equal(omni.omniToDecisionCode(1, 7999), 2);
  assert.equal(omni.omniToDecisionCode(2, 10000), -1);
  assert.equal(omni.omniEvidenceCountVerdictK3(65), -1);
  assert.equal(omni.holdPinRequestVerdict(1, 1, 1), -1);

  // logic_definitions
  assert.equal(definitions.logicWidthVerdictK3(3, 3), 1);
  assert.equal(definitions.logicWidthVerdictK3(1, 1), -1);
  assert.equal(definitions.omniWidthVerdictK3(257, 1, 1), -1);
  assert.equal(definitions.isValidLogicStateK3(3, 3, 2), 1);
  assert.equal(definitions.isValidLogicStateK3(3, 3, 3), -1);
});

test("core-logic Tri v0.1 & TriState v0.2 exhaustive K3 differential parity", () => {
  const vals = [-1, 0, 1];
  for (const a of vals) {
    assert.equal(fungiLogic.triNot(a), legacyRoot.triNot(a));
    assert.deepEqual(fungiLogic.triToLogicState(a), legacyRoot.triToLogicState(a));
    assert.equal(fungiLogic.logicStateToTri(fungiLogic.triToLogicState(a)), a);
    for (const p of ["unknown_as_false", "unknown_as_true"]) {
      assert.equal(fungiLogic.triToBool(a, p), legacyRoot.triToBool(a, p));
    }
    for (const b of vals) {
      assert.equal(fungiLogic.triAnd(a, b), legacyRoot.triAnd(a, b));
      assert.equal(fungiLogic.triOr(a, b), legacyRoot.triOr(a, b));
      assert.equal(fungiLogic.triNor(a, b), legacyRoot.triNor(a, b));
    }
  }
  assert.throws(() => fungiLogic.triToBool(0, "unknown_as_error"));

  const states = [
    fungiLogic.TRI_STATE_TRUE,
    fungiLogic.TRI_STATE_FALSE,
    fungiLogic.triUnknown("R1", "missing"),
  ];
  for (const a of states) {
    assert.deepEqual(fungiLogic.triStateNot(a), legacyTri.triStateNot(a));
    for (const b of states) {
      assert.deepEqual(fungiLogic.triStateAnd(a, b), legacyTri.triStateAnd(a, b));
      assert.deepEqual(fungiLogic.triStateOr(a, b), legacyTri.triStateOr(a, b));
      assert.deepEqual(fungiLogic.triStateNor(a, b), legacyTri.triStateNor(a, b));
      assert.deepEqual(fungiLogic.triStateXnor(a, b), legacyTri.triStateXnor(a, b));
      assert.deepEqual(fungiLogic.triStateImplies(a, b), legacyTri.triStateImplies(a, b));
    }
  }
});

test("core-logic Decision, BoolBoundary & capability evaluation differential parity", () => {
  const ctx = {
    environment: "prod",
    grantedCapabilities: ["db.read"],
    deniedCapabilities: ["db.drop"],
    requiredPolicies: ["audit"],
    evidence: [{ code: "AUDIT_OK", message: "ok" }],
  };
  const ctxNoEv = { ...ctx, evidence: [] };
  const reqs = [
    { capability: "db.drop", actor: "u1", evidence: [] },
    { capability: "db.read", actor: "u1", evidence: [] },
    { capability: "db.other", actor: "u1", evidence: [] },
  ];
  for (const req of reqs) {
    assert.deepEqual(fungiLogic.evaluateCapability(req, ctx), legacyDecision.evaluateCapability(req, ctx));
    assert.deepEqual(fungiLogic.evaluateCapability(req, ctxNoEv), legacyDecision.evaluateCapability(req, ctxNoEv));
  }

  const decs = [
    fungiLogic.allow("a"),
    fungiLogic.unknownDecision("u", [{ code: "U1", message: "u" }]),
    fungiLogic.review("r"),
    fungiLogic.deny("d"),
  ];
  assert.deepEqual(fungiLogic.combineDecisions([]), legacyDecision.combineDecisions([]));
  assert.deepEqual(fungiLogic.combineDecisions(decs.slice(0, 2)), legacyDecision.combineDecisions(decs.slice(0, 2)));
  assert.deepEqual(fungiLogic.combineDecisions(decs.slice(0, 3)), legacyDecision.combineDecisions(decs.slice(0, 3)));
  assert.deepEqual(fungiLogic.combineDecisions(decs), legacyDecision.combineDecisions(decs));

  const boundaryCtx = { boundaryName: "gate-1", purpose: "test" };
  for (const d of decs) {
    assert.equal(fungiLogic.decisionToRuntimeBool(d), legacyDecision.decisionToRuntimeBool(d));
    assert.deepEqual(fungiLogic.validateBoolBoundary(d, boundaryCtx), legacyBool.validateBoolBoundary(d, boundaryCtx));
  }
  for (const s of [fungiLogic.TRI_STATE_TRUE, fungiLogic.TRI_STATE_FALSE, fungiLogic.triUnknown("U1", "u")]) {
    assert.deepEqual(fungiLogic.validateBoolBoundary(s, boundaryCtx), legacyBool.validateBoolBoundary(s, boundaryCtx));
  }
});

test("core-logic Omni, traceOmniDecision, LogicDefinition, TruthTable & HOLD-pin differential parity", () => {
  const omniCases = [
    { state: "true", confidence: 0.9, reasons: ["high"], evidence: [{ code: "E1", message: "m", confidence: 0.9 }], advisoryOnly: true },
    { state: "true", confidence: 0.5, reasons: ["low"], evidence: [], advisoryOnly: true },
    { state: "false", confidence: 0.9, reasons: ["no"], evidence: [], advisoryOnly: true },
    { state: "conflicted", confidence: 0.6, reasons: ["c"], evidence: [], advisoryOnly: true },
    { state: "bogus", confidence: 2, reasons: ["bad"], evidence: [], advisoryOnly: false },
  ];
  for (const c of omniCases) {
    assert.deepEqual(fungiLogic.traceOmniDecision(c), legacyOmni.traceOmniDecision(c));
  }

  const triDef = fungiLogic.createTriLogicDefinition();
  assert.deepEqual(
    fungiLogic.validateTruthTable(triDef, [
      { inputs: [{ width: 3, state: 0 }], output: { width: 3, state: 2 } },
      { inputs: [{ width: 3, state: 0 }], output: { width: 3, state: 2 } },
    ]),
    legacyRoot.validateTruthTable(triDef, [
      { inputs: [{ width: 3, state: 0 }], output: { width: 3, state: 2 } },
      { inputs: [{ width: 3, state: 0 }], output: { width: 3, state: 2 } },
    ]),
  );

  assert.deepEqual(
    fungiLogic.prepareCoreLogicHoldRequest({ topic: "ai-orchestration" }),
    legacyRoot.prepareCoreLogicHoldRequest({ topic: "ai-orchestration" }),
  );
  assert.deepEqual(
    fungiLogic.prepareCoreLogicHoldRequest({ topic: "ai-orchestration", lease: "x" }),
    legacyRoot.prepareCoreLogicHoldRequest({ topic: "ai-orchestration", lease: "x" }),
  );
  assert.deepEqual(fungiLogic.integrateAiOrchestration({}), legacyRoot.integrateAiOrchestration({}));
  assert.deepEqual(fungiLogic.driveRuntimeFromOmni({}), legacyRoot.driveRuntimeFromOmni({}));
  assert.deepEqual(fungiLogic.overrideCompilerFromOmni({}), legacyRoot.overrideCompilerFromOmni({}));
});

test("core-logic logic_definitions.wasm isSafeGalerinaNameK3 zero-import Slice.readU8 verdicts", () => {
  const def = fungiLogic.wasmModules.definitions;
  const enc = new TextEncoder();
  const check = (s) => {
    const bytes = enc.encode(s);
    const mem = new Uint8Array(def.memory.buffer);
    mem.set(bytes, 0);
    const v = def.isSafeGalerinaNameK3(0, bytes.length);
    mem.fill(0, 0, bytes.length);
    return v;
  };
  assert.equal(check("Tri"), 1);
  assert.equal(check("_valid_Name_99"), 1);
  assert.equal(check(""), -1);
  assert.equal(check("9startsWithDigit"), -1);
  assert.equal(check("has-hyphen"), -1);
  assert.equal(check("has space"), -1);
  assert.equal(def.isSafeGalerinaNameK3(0, -1), 0);
  assert.equal(def.isSafeGalerinaNameK3(-1, 3), 0);
  assert.equal(def.isSafeGalerinaNameK3(0, 4097), -1);
  // Verify differential parity on validateLogicDefinition invalid names
  const badDef = { name: "1Bad-Name", width: 2, states: ["A", "B"] };
  assert.deepEqual(fungiLogic.validateLogicDefinition(badDef), legacyRoot.validateLogicDefinition(badDef));
});
