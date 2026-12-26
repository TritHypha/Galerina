// numeric-lowering.mjs - Zero-import .fungi/WASM-backed 64-bit numeric lowering adapter (Stage 2 Slice 5).
// Pure zero-trust host adapter: no regexes, no internal Set/Map, no legacy TS imports.
import { girLowering, withStagedUtf16, setSnapshot } from "./_k3.mjs";

export const I64_MIN = -(1n << 63n);
export const I64_MAX = (1n << 63n) - 1n;
export const U64_MIN = 0n;
export const U64_MAX = (1n << 64n) - 1n;

export const BACKEND_UNLOWERABLE_SCALAR = setSnapshot([]);
export const FAST_TIER_UNLOWERABLE_SCALAR = setSnapshot(["Int64", "UInt64", "Decimal", "Float32", "Float16"]);
export const SYNC_TIER_UNLOWERABLE_SIGNATURE_SCALAR = setSnapshot(["Int64", "UInt64", "Float32", "Float16"]);

export function numericBaseType(typeSection) {
  if (typeof typeSection !== "string" || typeSection.length === 0) return "";
  const slice = typeSection.length <= 128 ? typeSection : typeSection.slice(0, 128);
  return withStagedUtf16(girLowering, slice, (len) => {
    const start = girLowering.numericBaseTypeStart(0, len);
    if (start < 0) return "";
    const end = girLowering.numericBaseTypeEnd(0, len, start);
    if (end <= start) return "";
    return slice.slice(start, end);
  });
}

export function isI64LiteralError(r) {
  return typeof r === "string";
}

function stripSignAndUnderscores(rawText) {
  const trimmed = rawText.trim();
  let start = 0;
  if (trimmed.length > 0 && (trimmed[0] === "+" || trimmed[0] === "-")) {
    start = 1;
    while (start < trimmed.length && trimmed.charCodeAt(start) <= 32) start += 1;
  }
  let clean = "";
  for (let i = start; i < trimmed.length; i++) {
    if (trimmed[i] !== "_") clean += trimmed[i];
  }
  return clean;
}

export function parseI64Literal(rawText) {
  if (typeof rawText !== "string" || rawText.length === 0 || rawText.length > 128) return "NotIntegral";
  const syntax = withStagedUtf16(girLowering, rawText, (len) => girLowering.validateIntLiteralSyntax(0, len));
  if (syntax === 0) return "NotIntegral";
  const neg = syntax < 0;
  const clean = stripSignAndUnderscores(rawText);
  if (clean.length === 0) return "NotIntegral";
  const magnitude = BigInt(clean);
  const value = neg ? -magnitude : magnitude;
  if (value < I64_MIN || value > I64_MAX) return "OutOfRange";
  return value;
}

export function parseU64Literal(rawText) {
  if (typeof rawText !== "string" || rawText.length === 0 || rawText.length > 128) return "NotIntegral";
  const syntax = withStagedUtf16(girLowering, rawText, (len) => girLowering.validateIntLiteralSyntax(0, len));
  if (syntax === 0) return "NotIntegral";
  const neg = syntax < 0;
  const clean = stripSignAndUnderscores(rawText);
  if (clean.length === 0) return "NotIntegral";
  const magnitude = BigInt(clean);
  if (neg && magnitude !== 0n) return "OutOfRange";
  if (magnitude < U64_MIN || magnitude > U64_MAX) return "OutOfRange";
  return magnitude;
}

function bindingDeclaredBase(bindingValue) {
  let rest = typeof bindingValue === "string" ? bindingValue : "";
  if (rest.startsWith("unsafe ")) rest = rest.slice("unsafe ".length).trim();
  else if (rest.startsWith("safe ")) rest = rest.slice("safe ".length).trim();
  const colon = rest.indexOf(":");
  return colon === -1 ? "" : numericBaseType(rest.slice(colon + 1));
}

function isUnlowerableScalarWasm(baseName, syncSignatureOnly) {
  if (typeof baseName !== "string" || baseName.length === 0 || baseName.length > 128) return false;
  const scalarId = withStagedUtf16(girLowering, baseName, (len) => girLowering.classifyNumericScalarTier(0, len));
  if (syncSignatureOnly) return girLowering.isSyncTierUnlowerableSignature(scalarId) === 1;
  return girLowering.isFastTierUnlowerable(scalarId) === 1;
}

function isNumericBindKind(kind) {
  return kind === "letDecl" || kind === "mutDecl" || kind === "readonlyDecl";
}

function scanFlowForScalars(flowNode, syncSignatureOnly) {
  const stack = [flowNode];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) continue;
    if (node.kind === "paramDecl") {
      if (isUnlowerableScalarWasm(bindingDeclaredBase(node.value ?? ""), syncSignatureOnly)) return true;
    } else if (node.kind === "typeRef") {
      if (isUnlowerableScalarWasm(numericBaseType(node.value ?? ""), syncSignatureOnly)) return true;
    } else if (isNumericBindKind(node.kind)) {
      if (isUnlowerableScalarWasm(bindingDeclaredBase(node.value ?? ""), false)) return true;
    }
    const children = node.children;
    if (Array.isArray(children)) {
      for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
    }
  }
  return false;
}

const unlowerable64Cache = new WeakMap();
const syncTierUnlowerableCache = new WeakMap();

export function flowDeclaresUnlowerable64(flowNode) {
  if (!flowNode || typeof flowNode !== "object") return false;
  const cached = unlowerable64Cache.get(flowNode);
  if (cached !== undefined) return cached;
  const result = scanFlowForScalars(flowNode, false);
  unlowerable64Cache.set(flowNode, result);
  return result;
}

export function flowDeclaresSyncTierUnlowerable(flowNode) {
  if (!flowNode || typeof flowNode !== "object") return false;
  const cached = syncTierUnlowerableCache.get(flowNode);
  if (cached !== undefined) return cached;
  const result = scanFlowForScalars(flowNode, true);
  syncTierUnlowerableCache.set(flowNode, result);
  return result;
}
