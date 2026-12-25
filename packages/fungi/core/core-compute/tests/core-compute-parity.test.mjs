import assert from "node:assert/strict";
import test from "node:test";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import * as legacy from "../../../../../archive-ts-packages/galerina-core-compute/dist/index.js";

// Run a call and capture either its value or the error it raised, so thrown
// edge cases are compared as well as returned values.
function outcome(fn) {
  try {
    return { ok: true, value: fn() };
  } catch (error) {
    return { ok: false, name: error?.name, message: error?.message };
  }
}

function same(label, fCall, lCall) {
  const a = outcome(fCall);
  const b = outcome(lCall);
  assert.deepEqual(a, b, label);
  if (a.ok && b.ok && a.value !== null && typeof a.value === "object") {
    assert.equal(Object.isFrozen(a.value), Object.isFrozen(b.value), `frozen:${label}`);
    assert.equal(JSON.stringify(a.value), JSON.stringify(b.value), `json:${label}`);
  }
  return b;
}

const workload = (over = {}) => ({
  id: "w1",
  kind: "scalar",
  dataShape: { rank: 1, dimensions: [8], elementType: "f32", byteSize: 32, sensitive: false, streamable: false },
  deployment: { environment: "test", onDevice: true, networkAllowed: false },
  operationCount: 10,
  memoryMb: 16,
  deterministic: true,
  effects: [],
  requiredCapabilities: [],
  preferredTargets: ["cpu"],
  fallbackTargets: ["wasm"],
  ...over,
});

const profile = (over = {}) => ({
  target: "cpu",
  supportedEffects: [],
  forbiddenEffects: [],
  requiredCapabilities: [],
  memoryLimitMb: 1024,
  allowsSensitiveData: true,
  ...over,
});

test("core-compute WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.core-compute.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), [
    "compute_governance_admission",
    "compute_gpu_optical",
    "compute_plan_selection",
    "compute_workload_compatibility",
  ]);
  const flows = Object.values(manifest.modules).reduce((n, list) => n + list.length, 0);
  assert.equal(flows, 71);
});

test("core-compute host exports exactly the legacy public API (plus wasmModules)", async () => {
  const fk = Object.keys(fungi).filter((k) => k !== "wasmModules").sort();
  assert.deepEqual(fk, Object.keys(legacy).sort());
  for (const key of fk) {
    assert.equal(typeof fungi[key], typeof legacy[key], key);
    if (typeof legacy[key] !== "function") {
      assert.deepEqual(fungi[key], legacy[key], key);
      assert.equal(JSON.stringify(fungi[key]), JSON.stringify(legacy[key]), key);
    }
  }
});

test("core-compute WASM K3 fail-closed verdicts", () => {
  const { planSelection: p, workloadCompatibility: c, gpuOptical: g, governanceAdmission: a } = fungi.wasmModules;
  for (const mod of [p, c, g, a]) {
    assert.equal(mod.isBinaryFlag(0), 1);
    assert.equal(mod.isBinaryFlag(1), 1);
    assert.equal(mod.isBinaryFlag(2), 0);
    assert.equal(mod.isBinaryFlag(-1), 0);
  }
  assert.equal(p.planNameVerdictK3(0), 1);
  assert.equal(p.planNameVerdictK3(1), -1);
  assert.equal(p.planNameVerdictK3(7), 0);
  assert.equal(p.fallbackDuplicateVerdictK3(1), 1);
  assert.equal(p.fallbackDuplicateVerdictK3(0), -1);
  assert.equal(p.fallbackDuplicateVerdictK3(3), 0);
  assert.equal(p.budgetVerdictCode(0, 1), 0);
  assert.equal(p.budgetVerdictCode(1, 1), -1);
  assert.equal(p.budgetVerdictCode(1, 0), 1);
  assert.equal(p.budgetVerdictCode(1, 5), 2);
  assert.equal(p.candidateAvailableVerdictK3(1), 1);
  assert.equal(p.candidateAvailableVerdictK3(0), -1);
  assert.equal(p.candidateAvailableVerdictK3(-3), 0);
  assert.equal(p.selectionFallbackFlagK3(0), -1);
  assert.equal(p.selectionFallbackFlagK3(2), 1);
  assert.equal(p.selectionFallbackFlagK3(-1), 0);
  assert.equal(p.noPreferenceOutcomeCode(1), 1);
  assert.equal(p.noPreferenceOutcomeCode(0), 2);
  assert.equal(p.noPreferenceOutcomeCode(9), 0);

  assert.equal(c.workloadRecordVerdictK3(1), 1);
  assert.equal(c.workloadRecordVerdictK3(0), -1);
  assert.equal(c.workloadRecordVerdictK3(4), 0);
  assert.equal(c.effectCompatibilityCode(1, 1), 1);
  assert.equal(c.effectCompatibilityCode(0, 0), 2);
  assert.equal(c.effectCompatibilityCode(0, 1), 3);
  assert.equal(c.effectCompatibilityCode(2, 1), 0);
  assert.equal(c.memoryLimitCode(0, 0, 0), 0);
  assert.equal(c.memoryLimitCode(1, 1, 0), 1);
  assert.equal(c.memoryLimitCode(1, 1, 1), -1);
  assert.equal(c.memoryLimitCode(1, 0, 0), -1);
  assert.equal(c.memoryLimitCode(1, 3, 0), 2);
  assert.equal(c.sensitiveDataVerdictK3(1, 0), 1);
  assert.equal(c.sensitiveDataVerdictK3(1, 1), -1);
  assert.equal(c.sensitiveDataVerdictK3(0, 0), -1);
  assert.equal(c.compatibilityLevelCode(1, 1, 0, 0), 4);
  assert.equal(c.compatibilityLevelCode(0, 1, 0, 0), 1);
  assert.equal(c.compatibilityLevelCode(0, 1, 1, 0), 2);
  assert.equal(c.compatibilityLevelCode(0, 0, 0, 1), 3);
  assert.equal(c.compatibilityLevelCode(0, 0, 0, 0), 5);
  assert.equal(c.compatibilityLevelCode(0, 0, 0, 2), 0);
  assert.equal(c.recommendationCandidateCode(0, 0), 0);
  assert.equal(c.recommendationCandidateCode(1, 0), 1);
  assert.equal(c.recommendationCandidateCode(1, 1), 2);

  assert.equal(g.structuralValidityVerdictK3(1), -1);
  assert.equal(g.structuralValidityVerdictK3(0), 1);
  assert.equal(g.gpuInterestVerdictK3(0, 0, 0, 0, 0), -1);
  assert.equal(g.gpuInterestVerdictK3(0, 1, 0, 0, 0), 1);
  assert.equal(g.gpuSuitabilityCode(0, 1), 1);
  assert.equal(g.gpuSuitabilityCode(1, 1), 2);
  assert.equal(g.gpuSuitabilityCode(1, 0), 3);
  assert.equal(g.gpuPrecisionCode(0, 1), 1);
  assert.equal(g.gpuPrecisionCode(1, 1), 2);
  assert.equal(g.gpuPrecisionCode(1, 0), 3);
  assert.equal(g.gpuMinParallelism(1), 256);
  assert.equal(g.gpuMinParallelism(0), 1);
  assert.equal(g.gpuPlanDiagnosticMask(1, 1, 1), 7);
  assert.equal(g.gpuPlanDiagnosticMask(0, 0, 0), 0);
  assert.equal(g.gpuPlanDiagnosticMask(2, 0, 0), -1);
  assert.equal(g.gpuFallbackReasonCode(1, 1), 1);
  assert.equal(g.gpuFallbackReasonCode(0, 1), 2);
  assert.equal(g.gpuFallbackReasonCode(0, 0), 3);
  assert.equal(g.gpuVendorAdapterAdmissionK3(1), -1);
  assert.equal(g.opticalNeedCode(1, 1, 1), 1);
  assert.equal(g.opticalNeedCode(0, 1, 1), 2);
  assert.equal(g.opticalNeedCode(0, 0, 1), 3);
  assert.equal(g.opticalNeedCode(0, 0, 0), 4);
  assert.equal(g.opticalModeCode(1), 2);
  assert.equal(g.opticalModeCode(2), 3);
  assert.equal(g.opticalModeCode(4), 1);
  assert.equal(g.opticalModeCode(5), 1);
  assert.equal(g.opticalModeCode(42), 0);
  assert.equal(g.opticalRoutingModeAdmissionK3(1), -1);
  assert.equal(g.isDistributedGraphAdmitted(), 0);

  assert.equal(a.effectEntryCode(0, 0), 1);
  assert.equal(a.effectEntryCode(1, 1), 2);
  assert.equal(a.effectEntryCode(1, 0), 3);
  assert.equal(a.effectAdmissionK3(1), 1);
  assert.equal(a.effectAdmissionK3(0), -1);
  assert.equal(a.capabilityFreezeVerdictK3(1, 1, 0), 1);
  assert.equal(a.capabilityFreezeVerdictK3(1, 1, 1), -1);
  assert.equal(a.specialistFreezeVerdictK3(1, 1, 0), 1);
  assert.equal(a.specialistSensitivityVerdictK3(0, 1, 1), -1);
  assert.equal(a.specialistSensitivityVerdictK3(1, 0, 1), -1);
  assert.equal(a.specialistSensitivityVerdictK3(1, 1, 1), 1);
  assert.equal(a.rd0855SkipClassCode(1, 1, 1), 1);
  assert.equal(a.rd0855SkipClassCode(0, 1, 1), 2);
  assert.equal(a.rd0855SkipClassCode(0, 0, 0), 3);
  assert.equal(a.rd0855SkipClassCode(0, 0, 1), 4);
  assert.equal(a.rd0855K3StateConflictK3(1, 1), 1);
  assert.equal(a.rd0855K3StateConflictK3(1, 0), -1);
  assert.equal(a.rd0855SkipEligibilityCode(1, 0), 1);
  assert.equal(a.rd0855SkipEligibilityCode(0, 1), 2);
  assert.equal(a.rd0855SkipEligibilityCode(0, 0), 3);
  assert.equal(a.rd0855BinaryGateCode(1, 0), 1);
  assert.equal(a.rd0855BinaryGateCode(0, 0), 2);
  assert.equal(a.rd0855BinaryGateCode(0, 1), 3);
  assert.equal(a.holdRequestDecisionCode(1, 1, 1), 1);
  assert.equal(a.holdRequestDecisionCode(0, 0, 1), 2);
  assert.equal(a.holdRequestDecisionCode(0, 1, 0), 2);
  assert.equal(a.holdRequestDecisionCode(0, 1, 1), 3);
  assert.equal(a.holdRequestDecisionCode(2, 1, 1), 0);
  assert.equal(a.quantumHoldRefusalK3(), -1);
});

test("isDistributedGraphAdmitted is false on both sides", () => {
  assert.equal(fungi.isDistributedGraphAdmitted(), false);
  assert.equal(legacy.isDistributedGraphAdmitted(), false);
});

test("compute plan validation, selection, offload and report parity", () => {
  const plans = [
    { name: "p", workload: "general", preferredTarget: "cpu", fallbackTargets: ["wasm"], requiredCapabilities: [], reportTargetSelection: true },
    { name: "  ", workload: "general", preferredTarget: "cpu", fallbackTargets: ["cpu"], requiredCapabilities: [], reportTargetSelection: false },
    { name: "b", workload: "vector", preferredTarget: "gpu", fallbackTargets: [], budget: { memoryBytes: 0, timeoutMs: -1 }, requiredCapabilities: [], reportTargetSelection: true },
    { name: "b2", workload: "vector", preferredTarget: "gpu", fallbackTargets: [], budget: { memoryBytes: NaN, timeoutMs: 5 }, requiredCapabilities: [], reportTargetSelection: true },
    { name: "b3", workload: "vector", preferredTarget: "gpu", fallbackTargets: [], budget: {}, requiredCapabilities: [], reportTargetSelection: true },
  ];
  for (const [i, plan] of plans.entries()) same(`validateComputePlan:${i}`, () => fungi.validateComputePlan(plan), () => legacy.validateComputePlan(plan));

  const caps = [
    [],
    [{ target: "cpu", features: [], available: true }],
    [{ target: "gpu", features: [], available: false }, { target: "wasm", features: [], available: true }],
    [{ target: "npu", features: [], available: true }],
  ];
  const policies = [
    { workload: "general", prefer: ["gpu", "wasm", "cpu"], fallbackRequired: true, report: true },
    { workload: "general", prefer: ["gpu", "wasm"], fallbackRequired: false, report: false },
    { workload: "general", prefer: [], fallbackRequired: true, report: true },
    { workload: "general", prefer: [], fallbackRequired: false, report: true },
  ];
  for (const [i, policy] of policies.entries()) {
    for (const [j, cap] of caps.entries()) {
      same(`selectComputeTarget:${i}:${j}`, () => fungi.selectComputeTarget(policy, cap), () => legacy.selectComputeTarget(policy, cap));
    }
  }
  const prefs = [
    { prefer: "npu", fallback: ["cpu"], allowSilentFallback: false, reportFallback: true },
    { prefer: "ai_accelerator", fallback: [], allowSilentFallback: false, reportFallback: true },
    { prefer: "gpu", fallback: ["wasm", "cpu"], allowSilentFallback: false, reportFallback: false },
    { prefer: "cpu", fallback: ["cpu"], allowSilentFallback: false, reportFallback: true },
  ];
  for (const [i, pref] of prefs.entries()) {
    for (const [j, cap] of caps.entries()) {
      same(`selectPreferredComputeTarget:${i}:${j}`, () => fungi.selectPreferredComputeTarget(pref, cap), () => legacy.selectPreferredComputeTarget(pref, cap));
    }
  }

  const offloads = [
    { flow: "f", workload: "general", stages: [], verifyWithCpuReference: true, report: true },
    { flow: " ", workload: "general", stages: [{ name: "", target: "gpu", operations: [], dataMovement: [{ from: "host", to: "target", bytes: -1, reason: "r" }] }], verifyWithCpuReference: true, report: true },
    { flow: "f", workload: "matrix", stages: [
      { name: "s1", target: "gpu", operations: ["matmul"], dataMovement: [{ from: "host", to: "accelerator", bytes: 64, reason: "r" }], fallbackTarget: "cpu" },
      { name: "s2", target: "cpu", operations: ["reduce"], dataMovement: [] },
    ], verifyWithCpuReference: false, report: true },
  ];
  for (const [i, plan] of offloads.entries()) {
    for (const [j, cap] of caps.entries()) {
      same(`createComputeOffloadReport:${i}:${j}`, () => fungi.createComputeOffloadReport(plan, cap), () => legacy.createComputeOffloadReport(plan, cap));
    }
  }
  const inputs = [{}, { plans }, { plans, capabilities: caps[1], offloadPlans: offloads }, { offloadPlans: offloads }];
  for (const [i, input] of inputs.entries()) same(`createComputeReport:${i}`, () => fungi.createComputeReport(input), () => legacy.createComputeReport(input));
});

function workloadVariants() {
  const hostile = workload();
  Object.defineProperty(hostile, "kind", { enumerable: true, get() { throw new Error("hostile"); } });
  const hostileShape = workload({ dataShape: {} });
  Object.defineProperty(hostileShape.dataShape, "rank", { enumerable: true, get() { throw new Error("hostile"); } });
  return [
    workload(),
    null, undefined, 5, "w", [],
    workload({ id: "" }), workload({ id: 3 }), workload({ kind: "weird" }),
    workload({ operationCount: -1 }), workload({ operationCount: 1.5 }), workload({ memoryMb: "1" }),
    workload({ deterministic: "yes" }), workload({ effects: [""] }), workload({ effects: "x" }),
    workload({ requiredCapabilities: [1] }), workload({ preferredTargets: ["quantum"] }), workload({ fallbackTargets: null }),
    workload({ dataShape: null }), workload({ dataShape: [] }),
    workload({ dataShape: { rank: 2, dimensions: [1], elementType: "", byteSize: -1, sensitive: 1, streamable: "n" } }),
    workload({ deployment: null }), workload({ deployment: [] }),
    workload({ deployment: { environment: "prod", onDevice: 1, networkAllowed: "x" } }),
    hostile, hostileShape,
    Object.create(null),
  ];
}

test("workload validation and compatibility parity", () => {
  const variants = workloadVariants();
  for (const [i, w] of variants.entries()) {
    same(`validateComputeWorkload:${i}`, () => fungi.validateComputeWorkload(w), () => legacy.validateComputeWorkload(w));
    same(`isRuntimeTarget:${i}`, () => fungi.isRuntimeTarget(w), () => legacy.isRuntimeTarget(w));
  }
  for (const t of [...legacy.RUNTIME_TARGETS, "quantum", "", 1, null]) {
    same(`isRuntimeTarget:${String(t)}`, () => fungi.isRuntimeTarget(t), () => legacy.isRuntimeTarget(t));
  }

  const profiles = [
    profile(),
    profile({ target: "gpu", supportedEffects: ["parallel_compute"], forbiddenEffects: ["storage.read"], requiredCapabilities: ["GpuRuntime"], memoryLimitMb: undefined }),
    profile({ target: "wasm", memoryLimitMb: -1 }),
    profile({ target: "wasm", memoryLimitMb: NaN }),
    profile({ target: "wasm", memoryLimitMb: 1 }),
    profile({ target: "native", allowsSensitiveData: false }),
    profile({ target: "edge" }),
  ];
  const workloads = [
    workload(),
    workload({ effects: ["storage.read", "parallel_compute", "mystery"] }),
    workload({ requiredCapabilities: ["GpuRuntime"] }),
    workload({ memoryMb: 2048 }),
    workload({ dataShape: { ...workload().dataShape, sensitive: true } }),
    workload({ preferredTargets: ["gpu"], fallbackTargets: ["cpu", "wasm"] }),
    workload({ preferredTargets: [], fallbackTargets: [] }),
  ];
  for (const [i, w] of workloads.entries()) {
    for (const [j, p] of profiles.entries()) {
      same(`validateTarget:${i}:${j}`, () => fungi.validateTarget(w, p), () => legacy.validateTarget(w, p));
    }
    for (const list of [[], profiles, [...profiles, profile()], profiles.slice(0, 2)]) {
      same(`buildCompatibilityReport:${i}`, () => fungi.buildCompatibilityReport(w, list), () => legacy.buildCompatibilityReport(w, list));
    }
  }
  for (const [i, w] of variants.entries()) {
    same(`buildCompatibilityReport invalid:${i}`, () => fungi.buildCompatibilityReport(w, profiles), () => legacy.buildCompatibilityReport(w, profiles));
  }
});

test("effects, capabilities, GPU and optical planning parity", () => {
  const effectLists = [undefined, null, "x", [], ["high_memory", "parallel_compute"], ["accelerator"], ["high_memory", "high_memory", "nope", 3]];
  for (const [i, list] of effectLists.entries()) {
    same(`validateComputeEffectNames:${i}`, () => fungi.validateComputeEffectNames(list), () => legacy.validateComputeEffectNames(list));
    same(`validateComputeEffectNames path:${i}`, () => fungi.validateComputeEffectNames(list, "p"), () => legacy.validateComputeEffectNames(list, "p"));
    same(`isComputeEffectName:${i}`, () => fungi.isComputeEffectName(list), () => legacy.isComputeEffectName(list));
  }
  for (const list of [[], ["high_memory"], ["accelerator", "optical_io", "parallel_compute"], ["unknown"]]) {
    same(`assertComputeEffectsAdmissible`, () => fungi.assertComputeEffectsAdmissible(list), () => legacy.assertComputeEffectsAdmissible(list));
    for (const e of list) same(`isV1ActiveComputeEffect:${e}`, () => fungi.isV1ActiveComputeEffect(e), () => legacy.isV1ActiveComputeEffect(e));
  }
  const claims = [null, [], 3, {}, { name: "ComputeRuntime", availability: "available" }, { name: "GpuRuntime", availability: "available" },
    { name: "GpuRuntime", availability: "planning_only" }, { name: "x", availability: "available" }, { name: "ComputeRuntime", availability: "maybe" },
    { name: "ComputeRuntime", availability: "available", extra: 1 }];
  for (const [i, c] of claims.entries()) {
    same(`validateComputeRuntimeCapabilityClaim:${i}`, () => fungi.validateComputeRuntimeCapabilityClaim(c), () => legacy.validateComputeRuntimeCapabilityClaim(c));
    same(`validateComputeRuntimeCapabilityClaim path:${i}`, () => fungi.validateComputeRuntimeCapabilityClaim(c, "q"), () => legacy.validateComputeRuntimeCapabilityClaim(c, "q"));
    same(`isComputeRuntimeCapabilityName:${i}`, () => fungi.isComputeRuntimeCapabilityName(c), () => legacy.isComputeRuntimeCapabilityName(c));
  }

  const gpuWorkloads = [
    ...workloadVariants(),
    workload({ kind: "matrix" }), workload({ preferredTargets: ["gpu"] }), workload({ effects: ["accelerator"] }),
    workload({ effects: ["parallel_compute"] }), workload({ operationCount: 10_000 }), workload({ memoryMb: 512 }),
    workload({ dataShape: { ...workload().dataShape, sensitive: true } }),
    workload({ kind: "tensor", dataShape: { ...workload().dataShape, elementType: "f16" } }),
    workload({ kind: "ai_inference", dataShape: { ...workload().dataShape, elementType: "int8" } }),
    workload({ dataShape: { ...workload().dataShape, elementType: "weird" } }),
    workload({ dataShape: { ...workload().dataShape, elementType: "constructor" } }),
    workload({ kind: "batch", dataShape: { ...workload().dataShape, sensitive: true, elementType: "bf16" } }),
  ];
  for (const [i, w] of gpuWorkloads.entries()) {
    same(`estimateGpuSuitability:${i}`, () => fungi.estimateGpuSuitability(w), () => legacy.estimateGpuSuitability(w));
    const plan = same(`buildGpuPlan:${i}`, () => fungi.buildGpuPlan(w), () => legacy.buildGpuPlan(w));
    if (plan.ok) same(`createGpuPlanReport:${i}`, () => fungi.createGpuPlanReport(plan.value), () => legacy.createGpuPlanReport(plan.value));
    same(`estimateOpticalNeed:${i}`, () => fungi.estimateOpticalNeed(w), () => legacy.estimateOpticalNeed(w));
    same(`buildOpticalPlan:${i}`, () => fungi.buildOpticalPlan(w), () => legacy.buildOpticalPlan(w));
  }
  const opticalWorkloads = [
    workload({ kind: "route" }), workload({ dataShape: { ...workload().dataShape, streamable: true } }),
    workload({ kind: "stream" }), workload({ memoryMb: 1024 }),
    workload({ dataShape: { ...workload().dataShape, byteSize: 64 * 1024 * 1024 } }),
    workload({ preferredTargets: ["optical_io"] }), workload({ preferredTargets: ["photonic"] }),
    workload({ effects: ["optical_io"] }), workload({ requiredCapabilities: ["OpticalTransport"] }),
    workload({ deployment: { environment: "test", onDevice: false, networkAllowed: true } }),
    workload({ kind: "batch" }), workload({ operationCount: 10_000 }),
    workload({ kind: "route", dataShape: { ...workload().dataShape, sensitive: true } }),
    workload({ kind: "stream", deployment: { environment: "test", onDevice: false, networkAllowed: true }, dataShape: { ...workload().dataShape, sensitive: true } }),
    workload({ kind: "route", deployment: { environment: "test", onDevice: false, networkAllowed: true } }),
  ];
  for (const [i, w] of opticalWorkloads.entries()) {
    same(`estimateOpticalNeed optical:${i}`, () => fungi.estimateOpticalNeed(w), () => legacy.estimateOpticalNeed(w));
    same(`buildOpticalPlan optical:${i}`, () => fungi.buildOpticalPlan(w), () => legacy.buildOpticalPlan(w));
  }

  for (const reason of ["gpu_not_admitted", "sensitive_data", "workload_invalid"]) {
    same(`cpuGpuFallback:${reason}`, () => fungi.cpuGpuFallback(reason), () => legacy.cpuGpuFallback(reason));
    same(`cpuOpticalFallback:${reason}`, () => fungi.cpuOpticalFallback(reason), () => legacy.cpuOpticalFallback(reason));
  }
  same("opticalFallback", () => fungi.opticalFallback("network_io", "network_disallowed"), () => legacy.opticalFallback("network_io", "network_disallowed"));
  for (const v of ["FUNGI-COMPUTE-001", "FUNGI-COMPUTE-007", "x", 1, null, "toString"]) {
    same(`isFungiComputeCode:${String(v)}`, () => fungi.isFungiComputeCode(v), () => legacy.isFungiComputeCode(v));
  }
  for (const v of ["low", "high", "x", 1]) {
    same(`isGpuSuitability:${String(v)}`, () => fungi.isGpuSuitability(v), () => legacy.isGpuSuitability(v));
    same(`isGpuPrecision:${String(v)}`, () => fungi.isGpuPrecision(v), () => legacy.isGpuPrecision(v));
  }
  for (const v of ["cuda", "rocm", "x", 1, null]) {
    same(`isGpuVendorAdapter:${String(v)}`, () => fungi.isGpuVendorAdapter(v), () => legacy.isGpuVendorAdapter(v));
    same(`isGpuVendorAdapterAdmitted:${String(v)}`, () => fungi.isGpuVendorAdapterAdmitted(v), () => legacy.isGpuVendorAdapterAdmitted(v));
  }
  for (const v of ["direct", "unspecified", "x", 1]) {
    same(`isOpticalRoutingMode:${String(v)}`, () => fungi.isOpticalRoutingMode(v), () => legacy.isOpticalRoutingMode(v));
    same(`isOpticalRoutingModeAdmitted:${String(v)}`, () => fungi.isOpticalRoutingModeAdmitted(v), () => legacy.isOpticalRoutingModeAdmitted(v));
  }
  for (const v of ["none", "topology_aware", "x"]) {
    same(`isOpticalNeed:${v}`, () => fungi.isOpticalNeed(v), () => legacy.isOpticalNeed(v));
  }
  for (const v of ["none", "photonic_planning_only", "x"]) {
    same(`isOpticalRecommendedMode:${v}`, () => fungi.isOpticalRecommendedMode(v), () => legacy.isOpticalRecommendedMode(v));
  }
  for (const v of ["cpu", "cluster_runtime", "x"]) {
    same(`isOpticalFallbackTarget:${v}`, () => fungi.isOpticalFallbackTarget(v), () => legacy.isOpticalFallbackTarget(v));
  }
  for (const v of ["source", "unspecified", "x"]) {
    same(`isDistributedGraphRole:${v}`, () => fungi.isDistributedGraphRole(v), () => legacy.isDistributedGraphRole(v));
  }
  for (const v of ["optical_plan", "x"]) {
    same(`isPhotonicAuditCategory:${v}`, () => fungi.isPhotonicAuditCategory(v), () => legacy.isPhotonicAuditCategory(v));
  }
});

test("scheduler, planner, audit, specialist and HOLD pin parity", () => {
  const claimInputs = [null, [], 1, {}, { name: "fairness", availability: "planning_only" }, { name: "fairness", availability: "refused" },
    { name: "fairness", availability: "available" }, { name: "nope", availability: "planning_only" },
    { name: "parallelism", availability: "planning_only" }, { name: "fairness", availability: "planning_only", extra: 1 },
    Object.assign(Object.create(null), { name: "queue_depth", availability: "refused" }),
    Object.create({ name: "fairness", availability: "refused" }),
    Object.defineProperty({ availability: "refused" }, "name", { get() { return "fairness"; }, enumerable: true }),
    Object.defineProperty({ availability: "refused" }, "name", { value: "fairness", enumerable: false })];
  for (const [i, c] of claimInputs.entries()) {
    same(`validateSchedulerResponsibilityClaim:${i}`, () => fungi.validateSchedulerResponsibilityClaim(c), () => legacy.validateSchedulerResponsibilityClaim(c));
    same(`validatePlannerResponsibilityClaim:${i}`, () => fungi.validatePlannerResponsibilityClaim(c), () => legacy.validatePlannerResponsibilityClaim(c));
  }
  const events = [null, {},
    { schemaVersion: "galerina.compute.audit-event.v0.1", kind: "planner", subject: "memory", outcome: "planned" },
    { schemaVersion: "galerina.compute.audit-event.v0.1", kind: "scheduler", subject: "fairness", outcome: "refused" },
    { schemaVersion: "galerina.compute.audit-event.v0.1", kind: "fallback", subject: "cpu_fallback", outcome: "fallback_selected" },
    { schemaVersion: "galerina.compute.audit-event.v0.1", kind: "distributed_execution", subject: "not_admitted", outcome: "not_admitted" },
    { schemaVersion: "v0", kind: "planner", subject: "fairness", outcome: "done" },
    { schemaVersion: "galerina.compute.audit-event.v0.1", kind: "planner", subject: 5, outcome: "planned" },
    { schemaVersion: "galerina.compute.audit-event.v0.1", kind: "other", subject: 5, outcome: "planned" },
    { schemaVersion: "galerina.compute.audit-event.v0.1", kind: "other", subject: "x", outcome: "planned" }];
  for (const [i, e] of events.entries()) {
    same(`validateComputeAuditEventShape:${i}`, () => fungi.validateComputeAuditEventShape(e), () => legacy.validateComputeAuditEventShape(e));
    same(`buildComputeAuditEvent:${i}`, () => fungi.buildComputeAuditEvent(e), () => legacy.buildComputeAuditEvent(e));
  }
  same("defaultSchedulerResponsibilityClaims", () => fungi.defaultSchedulerResponsibilityClaims(), () => legacy.defaultSchedulerResponsibilityClaims());
  same("defaultPlannerResponsibilityClaims", () => fungi.defaultPlannerResponsibilityClaims(), () => legacy.defaultPlannerResponsibilityClaims());
  for (const v of ["fairness", "memory", "planner", "planned", "x", 1]) {
    same(`isSchedulerResponsibility:${v}`, () => fungi.isSchedulerResponsibility(v), () => legacy.isSchedulerResponsibility(v));
    same(`isPlannerResponsibility:${v}`, () => fungi.isPlannerResponsibility(v), () => legacy.isPlannerResponsibility(v));
    same(`isComputeAuditEventKind:${v}`, () => fungi.isComputeAuditEventKind(v), () => legacy.isComputeAuditEventKind(v));
    same(`isComputeAuditOutcome:${v}`, () => fungi.isComputeAuditOutcome(v), () => legacy.isComputeAuditOutcome(v));
  }

  const target = (over = {}) => ({ schema: "galerina.compute.specialist-hardware.v1", id: "t1", hardwareClass: "cpu", vendor: "generic", availability: "available", auditRequired: true, features: ["a"], ...over });
  const targets = [null, [], 3, target(), target({ hardwareClass: "gpu" }), target({ hardwareClass: "gpu", availability: "planning_only" }),
    target({ schema: "x" }), target({ id: "1bad" }), target({ hardwareClass: "quantum" }), target({ vendor: "" }), target({ availability: "maybe" }),
    target({ auditRequired: false }), target({ maxDataSensitivity: "secret" }), target({ maxDataSensitivity: "nope" }), target({ maxDataSensitivity: "toString" }),
    target({ features: "a" }), target({ features: ["a", "a"] }), target({ features: [1] }), target({ extra: 1 })];
  for (const [i, t] of targets.entries()) {
    same(`validateSpecialistHardwareTarget:${i}`, () => fungi.validateSpecialistHardwareTarget(t), () => legacy.validateSpecialistHardwareTarget(t));
    same(`validateSpecialistHardwareTarget path:${i}`, () => fungi.validateSpecialistHardwareTarget(t, "z"), () => legacy.validateSpecialistHardwareTarget(t, "z"));
    for (const s of ["public", "internal", "confidential", "restricted", "secret", "nope", undefined]) {
      same(`specialistTargetAllowsSensitivity:${i}:${String(s)}`, () => fungi.specialistTargetAllowsSensitivity(t, s), () => legacy.specialistTargetAllowsSensitivity(t, s));
    }
    if (t !== null && typeof t === "object" && !Array.isArray(t)) {
      same(`freezeSpecialistHardwareTarget:${i}`, () => fungi.freezeSpecialistHardwareTarget(t), () => legacy.freezeSpecialistHardwareTarget(t));
    }
  }
  for (const v of ["cpu", "fpga", "x"]) {
    same(`isSpecialistHardwareClass:${v}`, () => fungi.isSpecialistHardwareClass(v), () => legacy.isSpecialistHardwareClass(v));
    same(`isV1ActiveSpecialistClass:${v}`, () => fungi.isV1ActiveSpecialistClass(v), () => legacy.isV1ActiveSpecialistClass(v));
  }

  const holdInputs = [null, undefined, [], 3, "x", {}, { topic: "quantum-target" }, { topic: "quantum-planning-rules" }, { topic: "quantum-execution" },
    { topic: "other" }, { topic: 1 }, { topic: "quantum-target", lease: true }, { topic: "quantum-target", nested: { deep: { qpu: 1 } } },
    { topic: "quantum-target", nested: { get x() { return 1; } } }, Object.create({ topic: "quantum-target" }),
    Object.assign(Object.create(null), { topic: "quantum-execution" }), new Date()];
  for (const [i, h] of holdInputs.entries()) {
    same(`prepareCoreComputeHoldRequest:${i}`, () => fungi.prepareCoreComputeHoldRequest(h), () => legacy.prepareCoreComputeHoldRequest(h));
    same(`admitQuantumRuntimeTarget:${i}`, () => fungi.admitQuantumRuntimeTarget(h), () => legacy.admitQuantumRuntimeTarget(h));
    same(`implementQuantumPlanningRules:${i}`, () => fungi.implementQuantumPlanningRules(h), () => legacy.implementQuantumPlanningRules(h));
    same(`executeQuantumCompute:${i}`, () => fungi.executeQuantumCompute(h), () => legacy.executeQuantumCompute(h));
  }
});

const rd = (over = {}) => ({
  taskId: "task",
  admittedTaskPolicyId: "policy",
  proposedTaskPolicyId: "policy",
  refusedAttemptId: "a1",
  proposedPlanId: "a2",
  priorAttemptIds: ["a1"],
  requestedTritWidth: 32,
  requestedTier: "requested-width",
  skipClass: "unavailable",
  effectOccurred: false,
  k3TritRunnable: true,
  k3TritUnprocessable: false,
  binarySemantics: "same",
  proposedTier: "k3-trit",
  proposedTritWidth: 1,
  budget: { ...legacy.DEFAULT_TASK_ATTEMPT_BUDGET },
  usage: { ...legacy.DEFAULT_TASK_ATTEMPT_USAGE },
  ...over,
});

test("RD-0855 alternative plan parity", () => {
  const budgets = [legacy.DEFAULT_TASK_ATTEMPT_BUDGET, {}, { maxAttempts: 0, deadlineMs: -1, cpuMs: 1.5, memoryBytes: "1", acceleratorMs: -1 },
    { maxAttempts: 1, deadlineMs: 1, cpuMs: 1, memoryBytes: 1, acceleratorMs: 0 }];
  for (const [i, b] of budgets.entries()) same(`validateTaskAttemptBudget:${i}`, () => fungi.validateTaskAttemptBudget(b), () => legacy.validateTaskAttemptBudget(b));

  const requests = [rd()];
  const overrides = [
    { taskId: "" }, { admittedTaskPolicyId: " " }, { proposedTaskPolicyId: "other" }, { refusedAttemptId: "" }, { proposedPlanId: 4 },
    { priorAttemptIds: null }, { priorAttemptIds: [""] }, { requestedTier: "x" }, { proposedTier: "x" }, { binarySemantics: "x" },
    { effectOccurred: 1 }, { k3TritRunnable: "y" }, { k3TritRunnable: true, k3TritUnprocessable: true },
    { budget: {} }, { usage: {} }, { usage: { ...legacy.DEFAULT_TASK_ATTEMPT_USAGE, attemptsAlready: 2 } },
    { usage: { ...legacy.DEFAULT_TASK_ATTEMPT_USAGE, elapsedMs: 10_000 } },
    { usage: { ...legacy.DEFAULT_TASK_ATTEMPT_USAGE, cpuMs: 5_001 } },
    { usage: { ...legacy.DEFAULT_TASK_ATTEMPT_USAGE, memoryBytes: 1e12 } },
    { usage: { ...legacy.DEFAULT_TASK_ATTEMPT_USAGE, acceleratorMs: 1 } },
    { proposedPlanId: "a1" }, { priorAttemptIds: ["a2"] }, { requestedTritWidth: 0 }, { proposedTritWidth: -1 },
    { proposedTritWidth: 8 }, { proposedTritWidth: 32 },
    { effectOccurred: true }, { skipClass: "deny" }, { skipClass: "unknown_outcome" }, { skipClass: "nope" }, { skipClass: "budget_exhausted" },
    { skipClass: "incompatible" }, { skipClass: "unregistered_width" },
    { proposedTier: "requested-width" }, { requestedTier: "k3-trit" }, { k3TritRunnable: false }, { proposedTritWidth: 32 },
    { proposedTier: "binary-same-semantics", requestedTier: "k3-trit", proposedTritWidth: 1 },
    { proposedTier: "binary-same-semantics", requestedTier: "k3-trit", k3TritRunnable: false, k3TritUnprocessable: true },
    { proposedTier: "binary-same-semantics", requestedTier: "k3-trit", k3TritRunnable: false, k3TritUnprocessable: true, binarySemantics: "degraded" },
    { proposedTier: "binary-same-semantics", requestedTier: "k3-trit", k3TritRunnable: false, k3TritUnprocessable: true, binarySemantics: "different-two-valued" },
    { proposedTier: "binary-same-semantics", requestedTier: "requested-width", k3TritRunnable: false, k3TritUnprocessable: true },
    { proposedTier: "binary-same-semantics", requestedTier: "k3-trit", k3TritRunnable: false, k3TritUnprocessable: false },
    { proposedTier: "binary-same-semantics", requestedTier: "k3-trit", proposedTritWidth: 8, k3TritRunnable: false, k3TritUnprocessable: true },
  ];
  for (const o of overrides) requests.push(rd(o));
  for (const [i, r] of requests.entries()) {
    same(`classifyPlanSkip:${i}`, () => fungi.classifyPlanSkip(r), () => legacy.classifyPlanSkip(r));
    same(`proposeAlternativePlan:${i}`, () => fungi.proposeAlternativePlan(r), () => legacy.proposeAlternativePlan(r));
  }
  for (const r of [rd({ effectOccurred: "yes" }), rd({ proposedTaskPolicyId: "z", skipClass: "deny" })]) {
    same("classifyPlanSkip truthy", () => fungi.classifyPlanSkip(r), () => legacy.classifyPlanSkip(r));
  }
});
