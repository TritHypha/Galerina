// lowering-plan.mjs - Zero-import .fungi/WASM-backed Phase 21 lowering plan adapter (Stage 2 Slice 5).
// Pure zero-trust host adapter: no regexes, no internal Set/Map, no legacy TS imports.
import { girLowering, withStagedUtf16, mapSnapshot, b } from "./_k3.mjs";

const TYPED_ARRAY_ELEMENTS = Object.freeze([
  "",
  "Float32",
  "Float64",
  "Int8",
  "Int16",
  "Int32",
]);

const TYPED_ARRAY_NAMES = Object.freeze([
  "",
  "Float32Array",
  "Float64Array",
  "Int8Array",
  "Int16Array",
  "Int32Array",
]);

export const ELEMENT_TYPE_TO_TYPED_ARRAY = mapSnapshot([
  ["Float32", "Float32Array"],
  ["Float64", "Float64Array"],
  ["Int8", "Int8Array"],
  ["Int16", "Int16Array"],
  ["Int32", "Int32Array"],
]);

function typedArrayIdWasm(elementType) {
  if (typeof elementType !== "string" || elementType.length === 0 || elementType.length > 128) return 0;
  return withStagedUtf16(girLowering, elementType, (len) => girLowering.typedArrayElementId(0, len));
}

export function buildTypedArrayLoweringPlan(girFlow) {
  const entries = [];
  const tensors = Array.isArray(girFlow?.tensors) ? girFlow.tensors : [];
  for (const tensor of tensors) {
    const id = typedArrayIdWasm(tensor?.elementType);
    if (id < 1 || id > 5) continue;
    entries.push({
      bindingName: tensor.name,
      elementType: TYPED_ARRAY_ELEMENTS[id],
      lengthExpression: tensor.shape,
      jsTypedArray: TYPED_ARRAY_NAMES[id],
    });
  }
  return {
    schemaVersion: "fungi.lowering.v1",
    flowName: "unknown",
    entries,
  };
}

export const PRODUCTION_ERASURE = Object.freeze({
  intentStrings: true,
  suggestedFixes: true,
  whyExplanations: true,
  contractComments: true,
});

export const DEV_ERASURE = Object.freeze({
  intentStrings: false,
  suggestedFixes: false,
  whyExplanations: false,
  contractComments: false,
});

function isGenericQualifierWasm(qualifier) {
  if (typeof qualifier !== "string" || qualifier.length === 0 || qualifier.length > 128) return false;
  return withStagedUtf16(girLowering, qualifier, (len) => girLowering.isGenericFlowQualifier(0, len)) === 1;
}

export function buildMonomorphisationPlan(flows) {
  const candidates = [];
  const list = Array.isArray(flows) ? flows : [];
  for (const flow of list) {
    if (isGenericQualifierWasm(flow?.qualifier)) {
      candidates.push({
        flowName: flow.name,
        genericParams: ["T"],
        specialisations: [],
      });
    }
  }
  return {
    schemaVersion: "fungi.mono.v1",
    candidates,
  };
}

function isFusableOpWasm(op) {
  if (typeof op !== "string" || op.length === 0 || op.length > 128) return false;
  return withStagedUtf16(girLowering, op, (len) => girLowering.isFusableTensorOp(0, len)) === 1;
}

function fusedGroupName(ops) {
  const parts = [];
  for (const op of ops) {
    const suffix = op.startsWith("Tensor.") ? op.slice("Tensor.".length) : op;
    parts.push(suffix);
  }
  return "fused_" + parts.join("_");
}

export function buildKernelFusionPlan(tensors, tensorOps) {
  const firstTensor = Array.isArray(tensors) ? tensors[0] : undefined;
  const flowName = firstTensor !== undefined ? firstTensor.name : "unknown";
  const groups = [];
  let currentGroup = [];
  const ops = Array.isArray(tensorOps) ? tensorOps : [];
  for (const op of ops) {
    if (isFusableOpWasm(op)) {
      currentGroup.push(op);
    } else {
      if (girLowering.fusionGroupEligibleK3(currentGroup.length) === 1) {
        groups.push({
          ops: [...currentGroup],
          fusedName: fusedGroupName(currentGroup),
          wasmSimdEligible: true,
          gpuEligible: true,
        });
      }
      currentGroup = [];
    }
  }
  if (girLowering.fusionGroupEligibleK3(currentGroup.length) === 1) {
    groups.push({
      ops: [...currentGroup],
      fusedName: fusedGroupName(currentGroup),
      wasmSimdEligible: true,
      gpuEligible: true,
    });
  }
  return {
    schemaVersion: "fungi.fusion.v1",
    flowName,
    groups,
  };
}

function isZeroAllocOpWasm(op) {
  if (typeof op !== "string" || op.length === 0 || op.length > 128) return false;
  const id = withStagedUtf16(girLowering, op, (len) => girLowering.classifyLazyIteratorOp(0, len));
  return girLowering.isZeroAllocIteratorOp(id) === 1;
}

export function buildLazyIteratorChain(source, stages) {
  const list = Array.isArray(stages) ? stages : [];
  let allPure = true;
  let allZeroAlloc = true;
  let estimatedAllocations = 0;
  for (const stage of list) {
    if (!stage?.pure) allPure = false;
    if (!isZeroAllocOpWasm(stage?.op)) {
      allZeroAlloc = false;
      estimatedAllocations += 1;
    }
  }
  const fusable = girLowering.lazyChainFusableK3(b(allPure), b(allZeroAlloc)) === 1;
  return {
    source,
    stages: list,
    fusable,
    estimatedAllocations,
  };
}
