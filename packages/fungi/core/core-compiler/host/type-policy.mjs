// type-policy.mjs - Zero-import .fungi/WASM-backed TypeId registry, qualifier stripping,
// type-lattice compatibility, tensor compatibility, and EffectFlags bitset host adapter (Stage 2 Slice 4).
// Pure zero-trust host adapter: 0 JS regexes, 0 internal Set/Map, 0 legacy TS imports.
import { typePolicy, setSnapshot, snapshotHas, withStagedUtf16 } from "./_k3.mjs";

export const TypeId = Object.freeze({
  Unknown: 0,
  Void: 1,
  Unit: 2,
  Bool: 3,
  Tri: 4,
  Int: 5,
  Int8: 6,
  Int16: 7,
  Int32: 8,
  Int64: 9,
  UInt8: 10,
  UInt16: 11,
  UInt32: 12,
  UInt64: 13,
  Float16: 14,
  Float32: 15,
  Float64: 16,
  Double: 17,
  Decimal: 18,
  String: 19,
  Char: 20,
  SecureString: 21,
  Byte: 22,
  Bytes: 23,
  Timestamp: 24,
  Duration: 25,
  Date: 26,
  Time: 27,
  DateTime: 28,
  Json: 29,
  Array: 30,
  List: 31,
  Set: 32,
  Map: 33,
  Option: 34,
  Result: 35,
  Tensor: 36,
  AnyTensor: 37,
  Vector: 38,
  Matrix: 39,
  Hash: 40,
  Signature: 41,
  Secret: 42,
  Request: 43,
  Response: 44,
  Context: 45,
  Money: 46,
  Brand: 47,
  Prompt: 48,
  Embedding: 49,
  Classification: 50,
  ModelOutput: 51,
  AuditRecord: 52,
  AuditProof: 53,
  ExecutionPlan: 54,
  RuntimeReport: 55,
});

export const TYPE_QUALIFIERS = Object.freeze(["protected", "redacted", "unsafe", "safe", "secret"]);

export const EffectFlags = Object.freeze({
  None: 0,
  DatabaseRead: 1 << 0,
  DatabaseWrite: 1 << 1,
  NetworkOutbound: 1 << 2,
  AuditWrite: 1 << 3,
  AiInference: 1 << 4,
  NetworkInbound: 1 << 5,
  StorageRead: 1 << 6,
  StorageWrite: 1 << 7,
  CryptoVerify: 1 << 8,
  SecretAccess: 1 << 9,
  StateRead: 1 << 10,
  StateWrite: 1 << 11,
  MessagePublish: 1 << 12,
  ModelTrain: 1 << 13,
  TelemetryRead: 1 << 14,
  InferenceInvoke: 1 << 15,
  InferenceLoad: 1 << 16,
  UnmappedEffect: 1 << 30,
});

export const ComputeCompatibilityFlags = Object.freeze({
  None: 0,
  TensorCompilable: 1 << 0,
  PureMath: 1 << 1,
  FixedShape: 1 << 2,
  NoDynamicBranch: 1 << 3,
  ReadonlyInputs: 1 << 4,
  SIMDCompatible: 1 << 5,
  QuantizationSafe: 1 << 6,
});

export const FUNGI_TYPE_030 = Object.freeze({
  code: "FUNGI-TYPE-030",
  name: "TENSOR_ELEMENT_TYPE_MISMATCH",
  severity: "error",
  message: "Tensor element types do not match. Float32 and Int8 tensors cannot be combined without explicit conversion.",
  why: "Mixed-precision tensor operations produce undefined results on GPU/NPU targets. All tensors in an operation must share the same element type, or use explicit quantize()/dequantize().",
  suggestedFix: "Use dequantize() to convert Int8 to Float32 before the operation, or quantize() to convert Float32 to Int8.",
});

export const FUNGI_TYPE_031 = Object.freeze({
  code: "FUNGI-TYPE-031",
  name: "TENSOR_DIMENSION_MISMATCH",
  severity: "error",
  message: "Tensor dimension counts do not match. [768] (rank 1) cannot be used where [Batch, 768] (rank 2) is expected.",
  why: "Rank mismatch causes silent shape errors in tensor operations. NPU/GPU kernels require matching rank at compile time.",
  suggestedFix: "Use Tensor.unsqueeze() to add a batch dimension, or Tensor.squeeze() to remove one.",
});

export function resolveTypeId(typeName) {
  if (typeof typeName !== "string" || typeName.length === 0) return TypeId.Unknown;
  if (typeName.length <= 128) {
    return withStagedUtf16(typePolicy, typeName, (n) => typePolicy.resolveTypeIdSlice(0, n));
  }
  const ltIdx = typeName.indexOf("<");
  const head = (ltIdx >= 0 ? typeName.slice(0, ltIdx) : typeName).trim();
  if (head.length === 0 || head.length > 128) return TypeId.Unknown;
  return withStagedUtf16(typePolicy, head, (n) => typePolicy.resolveTypeIdSlice(0, n));
}

export function classifyGovernanceQualifier(raw) {
  if (typeof raw !== "string" || raw.length === 0) return undefined;
  const slice = raw.length <= 128 ? raw : raw.slice(0, 128);
  const code = withStagedUtf16(typePolicy, slice, (n) => typePolicy.classifyGovernanceQualifier(0, n));
  if (code === 1) return "protected";
  if (code === 2) return "redacted";
  return undefined;
}

export function isNumericTypeId(id) {
  return typePolicy.isNumericTypeId(id | 0) === 1;
}

export function isOrderableTypeId(id) {
  return typePolicy.isOrderableTypeId(id | 0) === 1;
}

export function isBinaryFloatTypeId(id) {
  return typePolicy.isBinaryFloatTypeId(id | 0) === 1;
}

export function isWideningSourceTypeId(id) {
  return typePolicy.isWideningSourceTypeId(id | 0) === 1;
}

export function effectsToFlags(effects) {
  let mask = EffectFlags.None;
  for (const effect of effects) {
    if (typeof effect !== "string" || effect.length === 0 || effect.length > 64) {
      mask |= EffectFlags.UnmappedEffect;
      continue;
    }
    const bit = withStagedUtf16(typePolicy, effect, (n) => typePolicy.effectNameToFlagBit(0, n));
    mask |= (1 << bit);
  }
  return mask;
}

export function effectsSubset(required, declared) {
  return typePolicy.effectsSubsetK3(required | 0, declared | 0) === 1;
}

function isAllAsciiDigits(s) {
  if (s.length === 0) return false;
  for (let i = 0; i < s.length; i++) {
    const cu = s.charCodeAt(i);
    if (cu < 48 || cu > 57) return false;
  }
  return true;
}

export function parseTensorType(typeName) {
  const INVALID = { elementType: "", dimensions: [], valid: false };
  if (typeof typeName !== "string") return INVALID;
  const trimmed = typeName.trim();
  if (!trimmed.startsWith("Tensor<") || !trimmed.endsWith(">")) return INVALID;

  const inner = trimmed.slice("Tensor<".length, -1).trim();
  const commaIdx = inner.indexOf(",");
  if (commaIdx === -1) return INVALID;

  const elementType = inner.slice(0, commaIdx).trim();
  const shapeRaw = inner.slice(commaIdx + 1).trim();
  if (!shapeRaw.startsWith("[") || !shapeRaw.endsWith("]")) return INVALID;

  const dimStr = shapeRaw.slice(1, -1).trim();
  const dimParts = dimStr === "" ? [] : dimStr.split(",").map((s) => s.trim());
  const dimensions = dimParts.map((d) => {
    const n = Number(d);
    return Number.isFinite(n) && isAllAsciiDigits(d) ? n : "dynamic";
  });
  return { elementType, dimensions, valid: true };
}

export function tensorElementTypesCompatible(expected, actual) {
  if (typeof expected !== "string" || typeof actual !== "string") return false;
  return expected.trim() === actual.trim();
}

export function tensorDimensionCountsCompatible(expected, actual) {
  if (!Array.isArray(expected) || !Array.isArray(actual)) return false;
  return typePolicy.tensorDimensionCountsCompatibleK3(expected.length, actual.length) === 1;
}

const NUMERIC_TYPE_NAMES = setSnapshot([
  "Int", "Int8", "Int16", "Int32", "Int64",
  "UInt8", "UInt16", "UInt32", "UInt64",
  "Float", "Float16", "Float32", "Float64",
  "Decimal", "Byte",
]);

function firstNonSpaceWord(s) {
  let end = s.length;
  for (let i = 0; i < s.length; i++) {
    const cu = s.charCodeAt(i);
    if (cu === 32 || cu === 9 || cu === 10 || cu === 13 || cu === 11 || cu === 12 || cu === 160) {
      end = i;
      break;
    }
  }
  return s.slice(0, end).trim();
}

export function parseTypeString(raw) {
  let input = raw.trim();
  const qual = classifyGovernanceQualifier(input);
  if (qual === "protected") input = input.slice("protected ".length).trim();
  else if (qual === "redacted") input = input.slice("redacted ".length).trim();

  const ltIdx = input.indexOf("<");
  const baseSection = ltIdx === -1 ? input : input.slice(0, ltIdx);
  const base = firstNonSpaceWord(baseSection);

  if (ltIdx === -1) return { base, args: [] };
  const gtIdx = input.lastIndexOf(">");
  if (gtIdx === -1) return { base, args: [] };

  const innerStr = input.slice(ltIdx + 1, gtIdx).trim();
  if (innerStr === "") return { base, args: [] };

  const args = [];
  let depth = 0;
  let current = "";
  for (let i = 0; i < innerStr.length; i++) {
    const ch = innerStr[i];
    if (ch === "<" || ch === "[") {
      depth++;
      current += ch;
    } else if (ch === ">" || ch === "]") {
      depth--;
      current += ch;
    } else if (ch === "," && depth === 0) {
      const t = current.trim();
      if (t !== "") args.push(t);
      current = "";
    } else {
      current += ch;
    }
  }
  const lastArg = current.trim();
  if (lastArg !== "") args.push(lastArg);
  return { base, args };
}

function genericArgumentsCompatible(declared, inferred) {
  if (declared.length === 0 || inferred.length === 0) return true;
  if (declared.length !== inferred.length) return false;
  for (let i = 0; i < declared.length; i++) {
    if (!isAssignmentCompatible(declared[i], inferred[i])) return false;
  }
  return true;
}

export function isAssignmentCompatible(declared, inferred) {
  if (declared === inferred) return true;
  if (declared === "Auto" || declared === "" || inferred === "" || inferred === "Auto") return true;

  const declaredId = resolveTypeId(declared);
  const inferredId = resolveTypeId(inferred);
  const isWideningSource =
    typePolicy.isWideningSourceTypeId(inferredId) === 1 ||
    inferred === "Float" ||
    inferred === "Decimal" ||
    inferred === "Byte";
  const fastV = typePolicy.typeAssignmentFastPathK3(declaredId, inferredId, isWideningSource ? 1 : 0);
  if (fastV === -1) return false;

  let nInferred = inferred;
  if (nInferred.startsWith("protected ")) nInferred = nInferred.slice(10).trim();
  else if (nInferred.startsWith("redacted ")) nInferred = nInferred.slice(9).trim();
  if (declared === nInferred) return true;

  if (declared.startsWith("Authority<") || nInferred.startsWith("Authority<")) return false;

  const declaredRef = parseTypeString(declared);
  const inferredRef = parseTypeString(nInferred);
  if (declaredRef.base === inferredRef.base) {
    return genericArgumentsCompatible(declaredRef.args, inferredRef.args);
  }

  if (nInferred === "Int" && snapshotHas(NUMERIC_TYPE_NAMES, declared)) return true;
  if (nInferred === "Float" && (declared === "Float" || declared.startsWith("Float"))) return true;
  if (nInferred === "Decimal" && (declared === "Decimal" || declared.startsWith("Float"))) return true;
  if (nInferred === "Byte" && (declared === "Byte" || declared === "UInt8")) return true;

  if (inferredRef.base === "Result" && declaredRef.base === "Result") return true;
  if (inferredRef.base === "Option" && declaredRef.base === "Option") return true;
  if (inferredRef.base === "Money" && declaredRef.base === "Money") return true;
  if (nInferred === "Void" && declared === "Void") return true;

  return false;
}
