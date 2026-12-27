// gir.mjs - Zero-import .fungi/WASM-backed GIR lowering, canonical hashing,
// schemaVersion BK-4/A4 gate, flow-posture decoder, fault-handler matrix, and IR validation
// host adapter (Stage 2 Slice 5).
// Pure zero-trust host adapter: no regexes, no internal Set/Map, no legacy TS imports.
import { createHash } from "node:crypto";
import { girPolicy, withStagedUtf16, mapSnapshot, isMapSnapshot, b } from "./_k3.mjs";
import { NodeFlags, parseProgram } from "./parser.mjs";
import { verifyDirectEmission, assertGirStructure, deriveProgramEffects, recordedEffectCovered } from "../../direct-gir-provenance/host/index.mjs";
import { effectsToFlags } from "./type-policy.mjs";
import { buildTypedArrayLoweringPlan } from "./lowering-plan.mjs";
import { createGirContractMetadataReader } from "../../gir-contract-metadata/host/index.mjs";
import { createGirContractSetsReader } from "../../gir-contract-sets/host/index.mjs";
import { createGirContractContentReader } from "../../gir-contract-content/host/index.mjs";
import { checkResponseDenials } from "../../response-denial/host/index.mjs";
import { assertAccessScope } from "../../module-access-scope/host/index.mjs";
import { copyModuleTypeDeclarations, validModuleTypeDeclarations } from "../../record-enum-integrity/host/index.mjs";
import { copyApiDeclarations, validApiDeclarations } from "../../api-declaration-integrity/host/index.mjs";
import { copyPolicyDeclarations, validPolicyDeclarations, refusePolicyDeclaration } from "../../policy-declaration-integrity/host/index.mjs";
import { refuseParseErrors } from "../../diagnostic-emission-gate/host/index.mjs";

export const GIR_SCHEMA_VERSION = "fungi.gir.v1";

const CAPABILITY_BY_ID = Object.freeze([
  "",
  "host.database.read",
  "host.database.write",
  "host.audit.write",
  "host.network.outbound",
  "host.network.inbound",
  "host.ai.inference",
  "host.filesystem.read",
  "host.filesystem.write",
  "host.email.send",
  "host.ai.inference.invoke",
  "host.ai.inference.load",
]);

export const EFFECT_TO_CAPABILITY = mapSnapshot([
  ["database.read", "host.database.read"],
  ["database.write", "host.database.write"],
  ["audit.write", "host.audit.write"],
  ["network.outbound", "host.network.outbound"],
  ["network.inbound", "host.network.inbound"],
  ["ai.inference", "host.ai.inference"],
  ["storage.read", "host.filesystem.read"],
  ["storage.write", "host.filesystem.write"],
  ["email.send", "host.email.send"],
  ["inference.invoke", "host.ai.inference.invoke"],
  ["inference.load", "host.ai.inference.load"],
]);

const FAULT_SIGNALS = Object.freeze([
  "on_timeout_fault",
  "on_rotation_fault",
  "on_denial_fault",
  "on_substrate_fault",
]);

const FAULT_ACTION_BY_ID = Object.freeze([
  "halt",
  "halt",
  "quarantine",
  "retry",
  "fallback",
  "log",
]);

const POSTURE_BY_ID = Object.freeze(["", "flow", "secure", "pure", "guarded"]);

// --- 1. BK-4/A4 GIR Schema Version & IR Validation Kernels ---

export function validateGirSchemaVersionK3(schemaVersion) {
  if (typeof schemaVersion !== "string") return 0;
  if (schemaVersion.length === 0) return 0;
  if (schemaVersion.length > 128) return -1;
  return withStagedUtf16(girPolicy, schemaVersion, (len) => girPolicy.girSchemaVersionK3(0, len));
}

export function assertGirSchemaVersion(schemaVersion, caller = "validateGIR") {
  const verdict = validateGirSchemaVersionK3(schemaVersion);
  if (verdict !== 1) {
    throw new Error(
      caller + ": " + (schemaVersion === undefined ? "MISSING" : "unsupported") +
      " GIR schemaVersion " + JSON.stringify(schemaVersion) +
      ' — expected "fungi.gir.v1" (BK-4/A4 fail-closed)',
    );
  }
}

export function classifyLoweringSchemaVersion(schemaVersion) {
  if (typeof schemaVersion !== "string" || schemaVersion.length === 0 || schemaVersion.length > 128) return 0;
  return withStagedUtf16(girPolicy, schemaVersion, (len) => girPolicy.loweringSchemaVersionId(0, len));
}

export function girEffectEnvelopeK3(observedCount, uncoveredCount) {
  return girPolicy.girEffectEnvelopeK3(observedCount, uncoveredCount);
}

export function girProofVerdictK3(obliged, objectionCount) {
  return girPolicy.girProofVerdictK3(b(Boolean(obliged)), objectionCount);
}

export function validateGirProgramInvariantsK3(gir) {
  if (!gir || typeof gir !== "object") return 0;
  if (!validModuleTypeDeclarations(gir)) return -1;
  if (!validApiDeclarations(gir)) return -1;
  if (!validPolicyDeclarations(gir)) return -1;
  const schemaK3 = validateGirSchemaVersionK3(gir.schemaVersion);
  const hasFlows = Array.isArray(gir.flows);
  const hasEntryPoints = Array.isArray(gir.entryPoints);
  let invalidFlowCount = 0;
  if (hasFlows) {
    for (const f of gir.flows) {
      if (!f || typeof f !== "object" || typeof f.name !== "string" || f.name.length === 0) {
        invalidFlowCount += 1;
      } else if (!f.effects || (f.effects.status !== "compliant" && f.effects.status !== "violation")) {
        invalidFlowCount += 1;
      }
    }
  }
  return girPolicy.validateGirProgramInvariantsK3(schemaK3, b(hasFlows), b(hasEntryPoints), invalidFlowCount);
}

export function validateWasmImportStringK3(wasmImport) {
  if (typeof wasmImport !== "string" || wasmImport.length === 0 || wasmImport.length > 128) return 0;
  return withStagedUtf16(girPolicy, wasmImport, (len) => girPolicy.validateWasmImportStringK3(0, len));
}

export function wasmImportStringToWATImport(wasmImport, effect) {
  if (validateWasmImportStringK3(wasmImport) !== 1) {
    return Object.freeze({ kind: "none", reason: "missing-colon" });
  }
  const colonIdx = wasmImport.indexOf(":");
  return Object.freeze({
    kind: "found",
    value: {
      module: wasmImport.slice(0, colonIdx),
      name: wasmImport.slice(colonIdx + 1),
      effect,
      type: { params: ["i32", "i32"], results: ["i32"] },
    },
  });
}

// --- 2. Flow Declaration & Posture Decoder (WASM-backed) ---

function flowDeclKindId(kind) {
  if (typeof kind !== "string" || kind.length === 0 || kind.length > 128) return 0;
  return withStagedUtf16(girPolicy, kind, (len) => girPolicy.classifyFlowDeclKind(0, len));
}

export function decodeFlowDecl(node) {
  if (!node || typeof node !== "object") return undefined;
  const kindId = flowDeclKindId(node.kind);
  if (kindId === 5) {
    const parts = (node.value ?? "").split(":");
    const floor = parts[1];
    const name = parts.slice(2).join(":");
    if (parts.length < 3 || parts[0] !== "governed" || !floor || !name) {
      return { error: "malformed governedFlowDecl value: " + JSON.stringify(node.value) };
    }
    return { name, floor };
  }
  if (kindId >= 1 && kindId <= 4) {
    return { name: node.value ?? "" };
  }
  return undefined;
}

export function decodeFlowPosture(node) {
  const decoded = decodeFlowDecl(node);
  if (decoded === undefined || "error" in decoded) return decoded;
  const kindId = flowDeclKindId(node.kind);
  const flags = node.flags ?? NodeFlags.None;
  const isPure = (flags & NodeFlags.IsPure) !== 0 ? 1 : 0;
  const isSecure = (flags & NodeFlags.IsSecure) !== 0 ? 1 : 0;
  let floorId = 0;
  if (typeof decoded.floor === "string" && decoded.floor.length > 0 && decoded.floor.length <= 128) {
    floorId = withStagedUtf16(girPolicy, decoded.floor, (len) => girPolicy.classifyGovernedSecureFloor(0, len));
  }
  const postureId = girPolicy.validateFlowPosture(kindId, isPure, isSecure, floorId);
  if (postureId === -1) {
    return { error: "contradictory flow posture flags for " + node.kind + " " + JSON.stringify(decoded.name) };
  }
  if (postureId === -2) {
    return { error: "unsupported governed-secure floor " + JSON.stringify(decoded.floor) + " for " + JSON.stringify(decoded.name) };
  }
  return postureId >= 1 && postureId <= 4 ? POSTURE_BY_ID[postureId] : undefined;
}

export function isFlowDeclNamed(node, name) {
  const decoded = decodeFlowDecl(node);
  return decoded !== undefined && !("error" in decoded) && decoded.name === name;
}

export function declaredFlowName(node) {
  const decoded = decodeFlowDecl(node);
  if (decoded === undefined || "error" in decoded || decoded.name === "") return undefined;
  return decoded.name;
}

// --- 3. GIR Expression Emission (WASM-backed) ---

const EXPRESSION_FLOWS = ["pureFlowDecl", "flowDecl", "secureFlowDecl", "guardedFlowDecl", "governedFlowDecl", "fnDecl"];
const expressionChildren = node => node && Array.isArray(node.children) ? node.children : [];
const isNamedArgument = node => node?.kind === "identifier" && Array.isArray(node.children) && node.children.length > 0;

function refuseExpressionBinding(message) {
  const error = new Error("FUNGI-TYPE-005: " + message);
  error.code = "FUNGI-TYPE-005";
  throw error;
}

function expressionBindingName(value) {
  if (typeof value !== "string") return "";
  const colon = value.indexOf(":");
  const left = colon < 0 ? value : value.slice(0, colon);
  const words = left.trim().split(" ").filter(word => word !== "");
  return words.length > 0 ? words[words.length - 1] : "";
}

function expressionFlowName(node) {
  if (node.kind === "fnDecl") return typeof node.value === "string" ? node.value.trim() : "";
  const name = declaredFlowName(node);
  return typeof name === "string" ? name.trim() : "";
}

// Named arguments need the declarations that determine parameter order.
function bindExpressionArguments(node, context, enclosing) {
  if (!context || typeof context !== "object") {
    refuseExpressionBinding("Named arguments require the program declarations to emit GIR.");
  }
  if (typeof node.value !== "string" || node.callStyle !== undefined || node.value.startsWith("#")) {
    refuseExpressionBinding("Cannot resolve named arguments for this call.");
  }
  const name = node.value.startsWith("step:") ? node.value.slice(5) : node.value;

  // Locate the enclosing flows so local functions and shadowed names resolve correctly.
  let chains = [];
  const start = enclosing ?? context;
  const pending = [{ node: start, chain: [] }];
  const seen = new WeakSet();
  while (pending.length > 0) {
    const item = pending.pop();
    const n = item.node;
    if (!n || typeof n !== "object" || seen.has(n)) continue;
    seen.add(n);
    const chain = EXPRESSION_FLOWS.includes(n.kind) ? [...item.chain, n] : item.chain;
    if (n === node) chains.push(chain);
    for (const c of expressionChildren(n)) pending.push({ node: c, chain });
  }
  if (chains.length === 0 && enclosing !== undefined) {
    if (!enclosing || !EXPRESSION_FLOWS.includes(enclosing.kind)) refuseExpressionBinding("Invalid enclosing flow for named arguments.");
    chains = [[enclosing]];
  }
  if (chains.length === 0 && EXPRESSION_FLOWS.includes(context.kind)) chains = [[context]];
  if (chains.length === 0) chains = [[]];

  const moduleFlows = [];
  const modulePending = EXPRESSION_FLOWS.includes(context.kind) ? [context] : [...expressionChildren(context)];
  const moduleSeen = new WeakSet();
  while (modulePending.length > 0) {
    const n = modulePending.pop();
    if (!n || typeof n !== "object" || moduleSeen.has(n)) continue;
    moduleSeen.add(n);
    if (EXPRESSION_FLOWS.includes(n.kind)) moduleFlows.push(n);
    else if (["gateDecl", "guardDecl", "routeDecl"].includes(n.kind)) {
      for (const c of expressionChildren(n)) modulePending.push(c);
    }
  }

  const resolve = chain => {
    let callee;
    let resolved = false;
    for (let i = chain.length - 1; i >= 0 && !resolved; i--) {
      const owner = chain[i];
      const locals = [];
      let shadowed = false;
      const scan = expressionChildren(owner).map(n => n);
      const visited = new WeakSet();
      while (scan.length > 0) {
        const n = scan.pop();
        if (!n || typeof n !== "object" || visited.has(n)) continue;
        visited.add(n);
        if (n.kind === "fnDecl") {
          if (expressionFlowName(n) === name) locals.push(n);
          continue;
        }
        if (EXPRESSION_FLOWS.includes(n.kind) || n.kind === "contractDecl") continue;
        if (["paramDecl", "letDecl", "mutDecl", "readonlyDecl", "staticDecl", "assignStmt"].includes(n.kind) &&
            expressionBindingName(n.value) === name) shadowed = true;
        if (n.kind === "forEachStmt" && n.value === name) shadowed = true;
        if (n.kind === "matchArm") {
          const ac = expressionChildren(n);
          if (ac.length === 2 && ac[0]?.kind === "identifier" && ac[0].value === name) shadowed = true;
        }
        for (const c of expressionChildren(n)) scan.push(c);
      }
      if (shadowed || locals.length > 1) refuseExpressionBinding("Call to '" + name + "' has an ambiguous or shadowed callee.");
      if (locals.length === 1) {
        callee = locals[0];
        resolved = true;
      }
    }
    if (!resolved) {
      const matches = moduleFlows.filter(f => expressionFlowName(f) === name);
      if (matches.length !== 1) refuseExpressionBinding("Cannot resolve a unique declaration for named arguments to '" + name + "'.");
      callee = matches[0];
    }
    return callee;
  };
  const callee = resolve(chains[0]);
  for (const chain of chains.slice(1)) {
    if (resolve(chain) !== callee) refuseExpressionBinding("Call to '" + name + "' has different declarations in different flows.");
  }

  const params = expressionChildren(callee).filter(c => c?.kind === "paramDecl").map(c => expressionBindingName(c.value));
  if (params.some((p, i) => p === "" || params.indexOf(p) !== i)) {
    refuseExpressionBinding("Flow '" + name + "' has invalid or duplicate parameters.");
  }
  const args = expressionChildren(node);
  if (args.length !== params.length) refuseExpressionBinding("Call to '" + name + "' has the wrong number of arguments.");
  const bound = params.map(() => undefined);
  let named = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    let index = i;
    let value = arg;
    if (isNamedArgument(arg)) {
      named = true;
      if (arg.children.length !== 1 || !arg.children[0]) refuseExpressionBinding("Call to '" + name + "' has a malformed named argument.");
      index = params.indexOf(arg.value);
      value = arg.children[0];
      if (index < 0) refuseExpressionBinding("Call to '" + name + "' has unknown named argument '" + String(arg.value) + "'.");
    } else if (named) {
      refuseExpressionBinding("Call to '" + name + "' passes a positional argument after a named argument.");
    }
    if (!value || bound[index] !== undefined) refuseExpressionBinding("Call to '" + name + "' has a missing or duplicate argument.");
    bound[index] = value;
  }
  if (bound.some(value => value === undefined)) refuseExpressionBinding("Call to '" + name + "' is missing an argument.");
  return bound;
}

export function emitExpr(node, context = undefined, enclosing = undefined) {
  const kind = typeof node?.kind === "string" ? node.kind : "";
  const isRecordCall = kind === "callExpr" && node?.value === "#record" ? 1 : 0;
  const exprId = kind.length > 0 && kind.length <= 128
    ? withStagedUtf16(girPolicy, kind, (len) => girPolicy.classifyGirExprKind(0, len, isRecordCall))
    : 0;

  if (exprId === 1) {
    return {
      kind: "recordLiteral",
      fields: (node.children ?? []).map((child) => ({
        name: child.value ?? "<field>",
        value: child.children?.[0] !== undefined ? emitExpr(child.children[0], context, enclosing) : { kind: "void" },
        ...(child.location !== undefined ? { location: child.location } : {}),
      })),
      ...(node.location !== undefined ? { location: node.location } : {}),
    };
  }
  if (exprId === 2) {
    return {
      kind: "callExpr",
      name: node.value ?? "<call>",
      args: (expressionChildren(node).some(isNamedArgument) && !(typeof node.value === "string" && node.value.startsWith("#"))
        ? bindExpressionArguments(node, context, enclosing)
        : (node.children ?? [])).map((child) => emitExpr(child, context, enclosing)),
      ...(node.location !== undefined ? { location: node.location } : {}),
    };
  }
  if (exprId === 3) {
    if (isNamedArgument(node)) refuseExpressionBinding("A labeled value cannot be emitted as a standalone identifier.");
    return {
      kind: "identifier",
      name: node.value ?? "<id>",
      ...(node.location !== undefined ? { location: node.location } : {}),
    };
  }
  if (exprId === 4) {
    return {
      kind: "stringLiteral",
      value: node.value ?? "",
      ...(node.location !== undefined ? { location: node.location } : {}),
    };
  }
  if (exprId === 5) {
    return {
      kind: "numberLiteral",
      value: node.value ?? "",
      ...(node.location !== undefined ? { location: node.location } : {}),
    };
  }
  return { kind: "void" };
}

// --- 4. AST Helpers & GIR Flow Emission ---

export function findNodes(root, kind) {
  const found = [];
  function walk(node) {
    if (!node) return;
    if (node.kind === kind) found.push(node);
    for (const child of node.children ?? []) walk(child);
  }
  walk(root);
  return found;
}

function findFlowNode(ast, name) {
  function walk(node) {
    if (!node) return undefined;
    const kid = flowDeclKindId(node.kind);
    if (kid >= 1 && kid <= 4 && node.value === name) return node;
    for (const child of node.children ?? []) {
      const found = walk(child);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  return walk(ast);
}

function findArtifactFlowNode(ast, name) {
  const ordinary = findFlowNode(ast, name);
  if (ordinary !== undefined) return ordinary;
  function walk(node) {
    if (!node) return undefined;
    if (node.kind === "governedFlowDecl" && decodeFlowPosture(node) === "secure" && isFlowDeclNamed(node, name)) {
      return node;
    }
    for (const child of node.children ?? []) {
      const found = walk(child);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  return walk(ast);
}

function findGovernedFlowNode(ast, name) {
  function walk(node) {
    if (!node) return undefined;
    const posture = node.kind === "governedFlowDecl" ? decodeFlowPosture(node) : undefined;
    if (node.kind === "governedFlowDecl" && (posture === "guarded" || posture === "secure") && isFlowDeclNamed(node, name)) {
      return node;
    }
    for (const child of node.children ?? []) {
      const found = walk(child);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  return walk(ast);
}

function uniqueStrings(values) {
  const seen = Object.create(null);
  const out = [];
  for (const v of values) {
    if (!(v in seen)) {
      seen[v] = true;
      out.push(v);
    }
  }
  return out;
}

function stripStringQuotes(value) {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1);
  }
  return value;
}

function extractParamTypes(flowNode) {
  return findNodes(flowNode, "paramDecl").map((decl) => {
    const raw = decl.value ?? "";
    const colon = raw.indexOf(":");
    if (colon < 0) return "Int";
    return raw.slice(colon + 1).trim();
  });
}

function extractIntent(flowNode) {
  const intentNode = findNodes(flowNode, "intentDecl")[0];
  const value = intentNode?.value?.trim();
  return value === undefined || value === "" ? null : stripStringQuotes(value);
}

function parseBindingValue(raw) {
  let input = raw.trim();
  if (input.startsWith("unsafe ")) input = input.slice("unsafe ".length).trim();
  if (input.startsWith("safe ")) input = input.slice("safe ".length).trim();
  const colon = input.indexOf(":");
  if (colon < 0) return undefined;
  const name = input.slice(0, colon).trim();
  const type = input.slice(colon + 1).trim();
  if (name === "" || type === "") return undefined;
  return { name, type };
}

function extractProtectedValues(flowNode) {
  const declarations = [
    ...findNodes(flowNode, "letDecl"),
    ...findNodes(flowNode, "mutDecl"),
    ...findNodes(flowNode, "readonlyDecl"),
  ];
  const values = [];
  for (const declaration of declarations) {
    const parsed = parseBindingValue(declaration.value ?? "");
    if (parsed?.type.startsWith("protected ") === true) {
      values.push({
        name: parsed.name,
        type: parsed.type.slice("protected ".length).trim(),
      });
    }
  }
  return values;
}

function hasIdentifierDescendant(node, value) {
  if (!node) return false;
  if (node.kind === "identifier" && node.value === value) return true;
  return (node.children ?? []).some((child) => hasIdentifierDescendant(child, value));
}

function isRedactedInFlow(flowNode, protectedName) {
  return findNodes(flowNode, "callExpr").some(
    (call) => call.value === "redact" && hasIdentifierDescendant(call, protectedName),
  );
}

function defaultExecution() {
  return { preferred: ["cpu"], denied: [], fallback: null };
}

function flattenComputeEntries(node) {
  if (node.kind === "block" || node.kind === "computeTargetBlock") {
    const out = [];
    for (const child of node.children ?? []) {
      for (const item of flattenComputeEntries(child)) out.push(item);
    }
    return out;
  }
  return [node];
}

function identifiersFromNode(node) {
  if (!node) return [];
  if (node.kind === "identifier" && node.value !== undefined) return [node.value];
  const out = [];
  for (const child of node.children ?? []) {
    for (const item of identifiersFromNode(child)) out.push(item);
  }
  return out;
}

function extractExecution(flowNode) {
  const compute = findNodes(flowNode, "computeTargetBlock")[0];
  if (compute === undefined) return defaultExecution();
  const preferred = [];
  const denied = [];
  let fallback = null;
  const entries = flattenComputeEntries(compute);
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    if (entry?.kind !== "identifier") continue;
    if (entry.value === "prefer") {
      preferred.push(...identifiersFromNode(entries[index + 1]));
    } else if (entry.value === "deny") {
      denied.push(...identifiersFromNode(entries[index + 1]));
    } else if (entry.value === "fallback") {
      const next = entries[index + 1];
      if (next?.kind === "identifier" && next.value !== undefined) fallback = next.value;
    }
  }
  return {
    preferred: preferred.length > 0 ? uniqueStrings(preferred) : ["cpu"],
    denied: uniqueStrings(denied),
    fallback,
  };
}

function buildProofs(effects, intent, audit, protectedValues) {
  const proofs = [
    {
      name: "effects_declared",
      status: effects.status === "compliant" ? "satisfied" : "failed",
    },
  ];
  if (intent.declared !== null) {
    proofs.push({ name: "intent_matches_behavior", status: "satisfied" });
  }
  if (audit.protected_values_redacted) {
    proofs.push({ name: "protected_values_redacted", status: "satisfied" });
  } else if (protectedValues.length > 0) {
    proofs.push({ name: "protected_values_redacted", status: "missing" });
  }
  return proofs;
}

function startsWithAsciiLetter(text) {
  const t = text.trim();
  if (t.length === 0) return false;
  const c = t.charCodeAt(0);
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
}

function extractTensors(flowNode) {
  const declarations = [
    ...findNodes(flowNode, "paramDecl"),
    ...findNodes(flowNode, "letDecl"),
    ...findNodes(flowNode, "mutDecl"),
    ...findNodes(flowNode, "readonlyDecl"),
  ];
  const tensors = [];
  for (const decl of declarations) {
    const parsed = parseBindingValue(decl.value ?? "");
    if (parsed === undefined) continue;
    const typeStr = parsed.type;
    if (!typeStr.startsWith("Tensor<") && typeStr !== "AnyTensor") continue;
    if (typeStr === "AnyTensor") {
      tensors.push({
        name: parsed.name,
        type: typeStr,
        elementType: "Unknown",
        shape: "Erased",
        photonic_compatible: false,
        wasmSimdCompatible: false,
        gpuCompatible: false,
        npuCompatible: false,
        apuSharedMemoryCandidate: false,
        fixedShape: false,
        quantized: false,
      });
      continue;
    }
    const inner = typeStr.slice("Tensor<".length, typeStr.lastIndexOf(">")).trim();
    const firstComma = inner.indexOf(",");
    const elementType = firstComma === -1 ? inner.trim() : inner.slice(0, firstComma).trim();
    const shape = firstComma === -1 ? "Unknown" : inner.slice(firstComma + 1).trim();

    const isFloatType = elementType.length > 0 && elementType.length <= 128
      ? withStagedUtf16(girPolicy, elementType, (len) => girPolicy.isPhotonicFloatElement(0, len)) === 1
      : false;
    const isQuantized = elementType === "Int8";
    const isConcreteShape = shape.includes("[") || shape === "DynamicShape";
    const isFixedShape = shape.includes("[") && !shape.split(",").some((d) => startsWithAsciiLetter(d));

    const mask = girPolicy.girTensorCompatMask(b(isFloatType), b(isQuantized), b(isConcreteShape), b(isFixedShape));
    tensors.push({
      name: parsed.name,
      type: typeStr,
      elementType,
      shape,
      photonic_compatible: (mask & 1) !== 0,
      wasmSimdCompatible: (mask & 2) !== 0,
      gpuCompatible: (mask & 4) !== 0,
      npuCompatible: (mask & 8) !== 0,
      apuSharedMemoryCandidate: (mask & 16) !== 0,
      fixedShape: isFixedShape,
      quantized: isQuantized,
    });
  }
  return tensors;
}

function inferTargetAffinity(declaredEffects, tensors) {
  const hasAiInference = declaredEffects.includes("ai.inference");
  const allPhotonic = tensors.length > 0 && tensors.every((t) => t.photonic_compatible);
  const mode = girPolicy.girTargetAffinityMode(b(hasAiInference), tensors.length, b(allPhotonic));
  if (mode === 1) {
    return {
      suggested: ["npu", "gpu", "cpu"],
      reason: "ai.inference effect benefits from NPU or GPU acceleration",
    };
  }
  if (mode === 2) {
    return {
      suggested: ["photonic"],
      reason: "all tensor types are photonic-compatible",
    };
  }
  if (mode === 3) {
    return {
      suggested: ["photonic", "npu", "gpu", "cpu"],
      reason: "photonic-compatible tensors detected; ai.inference effect benefits from NPU or GPU acceleration",
    };
  }
  return undefined;
}

function splitWhitespaceTokens(text) {
  const tokens = [];
  let cur = "";
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 32 || c === 9 || c === 10 || c === 13) {
      if (cur.length > 0) {
        tokens.push(cur);
        cur = "";
      }
    } else {
      cur += text[i];
    }
  }
  if (cur.length > 0) tokens.push(cur);
  return tokens;
}

function extractFaultHandlers(flowNode) {
  const declared = Object.create(null);
  const contractNode = (flowNode.children ?? []).find((c) => c.kind === "contractDecl");
  const resBlock = (contractNode?.children ?? []).find(
    (c) => c.kind === "identifier" && c.value === "resilience:block",
  );
  if (resBlock !== undefined) {
    for (const child of resBlock.children ?? []) {
      const v = child.value ?? "";
      if (!v.startsWith("decl:on_")) continue;
      const parts = splitWhitespaceTokens(v.slice("decl:".length));
      const signal = parts[0] ?? "";
      const sigId = signal.length > 0 && signal.length <= 128
        ? withStagedUtf16(girPolicy, signal, (len) => girPolicy.classifyFaultSignal(0, len))
        : 0;
      if (sigId < 1 || sigId > 4) continue;
      const actionRaw = parts[1] ?? "";
      const target = parts[2];
      declared[signal] = target !== undefined ? { action: actionRaw, target } : { action: actionRaw };
    }
  }
  return FAULT_SIGNALS.map((signal, idx) => {
    const sigId = idx + 1;
    const d = declared[signal];
    if (d === undefined) {
      return { signal, action: "halt", source: "inferred-default" };
    }
    const actId = d.action.length > 0 && d.action.length <= 128
      ? withStagedUtf16(girPolicy, d.action, (len) => girPolicy.coerceFaultActionId(sigId, 0, len))
      : 1;
    const action = FAULT_ACTION_BY_ID[actId] ?? "halt";
    if (action === "fallback" && d.target !== undefined) {
      return { signal, action, target: d.target, source: "declared" };
    }
    return { signal, action, source: "declared" };
  });
}

function resolveEffectCapability(effectName) {
  if (typeof effectName === "string" && effectName.length > 0 && effectName.length <= 128) {
    const id = withStagedUtf16(girPolicy, effectName, (len) => girPolicy.effectToCapabilityId(0, len));
    if (id >= 1 && id <= 11) return CAPABILITY_BY_ID[id];
  }
  return "host." + effectName;
}

function accessContent(node) {
  return {
    kind: node.kind,
    ...(node.value !== undefined ? { value: node.value } : {}),
    ...(node.children !== undefined ? { children: node.children.map(accessContent) } : {}),
  };
}

export function emitGIR(ast, flows, effectResults, opts = {}) {
  return lowerGIR(ast, flows, effectResults, opts, true);
}

// Termination analysis checks lowering coverage only and never releases GIR.
export function analyzeGirLowering(ast, flows) {
  const result = lowerGIR(ast, flows, [], {}, false);
  return Object.freeze({
    diagnostics: Object.freeze([...result.diagnostics]),
    flowCount: Array.isArray(result.gir?.flows) ? result.gir.flows.length : 0,
  });
}

function lowerGIR(ast, flows, effectResults, opts, release) {
  assertGirStructure(ast, flows);
  assertAccessScope(ast);
  // Access blocks may also appear outside a contract, including at module level.
  const pending = [ast];
  const policyNodes = [];
  while (pending.length > 0) {
    const node = pending.pop();
    if (!node || typeof node !== "object") continue;
    if (node.kind === "identifier" && node.value === "unsupported:api-declaration-integrity") {
      const error = new Error("unsupported or malformed API or governance declaration");
      error.code = "FUNGI-CONTRACT-033";
      throw error;
    }
    if (node.kind === "identifier" && node.value === "unsupported:policy-declaration-integrity") refusePolicyDeclaration();
    if (node.kind === "policyDecl") policyNodes.push(node);
    if (node.kind === "governanceDecl") {
      const error = new Error("inert governance declaration");
      error.code = "FUNGI-CONTRACT-033";
      throw error;
    }
    if (node.kind === "identifier" && node.value === "unsupported:record-enum-integrity") {
      const error = new Error("unsupported or malformed record or enum declaration");
      error.code = "FUNGI-CONTRACT-032";
      throw error;
    }
    if (node.kind === "identifier" && node.value === "unsupported:type-assumption-integrity") {
      const error = new Error("unsupported or malformed type or assumption declaration");
      error.code = "FUNGI-CONTRACT-031";
      throw error;
    }
    if (node.kind === "identifier" && node.value === "unsupported:contract-subblock-integrity") {
      const error = new Error("unsupported or malformed contract section content");
      error.code = "FUNGI-CONTRACT-030";
      throw error;
    }
    if (node.kind === "identifier" && node.value === "unsupported:contract-declaration") {
      const error = new Error("unsupported or malformed contract or intent declaration");
      error.code = "FUNGI-CONTRACT-029";
      throw error;
    }
    if (node.kind === "identifier" && node.value === "unsupported:access-secrets-contract") {
      const error = new Error("unsupported or malformed access or secrets content");
      error.code = "FUNGI-CONTRACT-027";
      throw error;
    }
    if (Array.isArray(node.children)) for (const child of node.children) pending.push(child);
  }
  const responseDenials = checkResponseDenials(ast);
  if (responseDenials.length > 0) {
    const error = new Error(responseDenials.map(d => d.message).join(" "));
    error.code = "FUNGI-GOV-003";
    error.diagnostics = responseDenials;
    throw error;
  }
  const resultByFlow = Object.create(null);
  for (const r of effectResults ?? []) {
    if (r && typeof r.flowName === "string") resultByFlow[r.flowName] = r;
  }

  const typeDeclarations = copyModuleTypeDeclarations((ast?.children ?? []).filter(child => child && ["typeDecl", "recordDecl", "enumDecl"].includes(child.kind)), true);

  const modulePolicies = (ast?.children ?? []).filter(child => child && child.kind === "policyDecl");
  const policyDeclarations = copyPolicyDeclarations(modulePolicies, true);
  const emittedPolicies = [...modulePolicies];

  const apiDeclarations = copyApiDeclarations((ast?.children ?? []).filter(child => child && child.kind === "apiDecl"), true);

  const entryPoints = [];
  for (const child of ast?.children ?? []) {
    if (child.kind === "routeDecl" && child.value !== undefined) {
      const flowChild = (child.children ?? []).find(
        (c) => c.kind === "identifier" && c.value?.startsWith("flow:"),
      );
      if (flowChild?.value !== undefined) {
        const flowName = flowChild.value.slice("flow:".length);
        if (flowName !== "" && !entryPoints.includes(flowName)) {
          entryPoints.push(flowName);
        }
      }
    }
  }

  const readContractMetadata = createGirContractMetadataReader();
  const readContractSets = createGirContractSetsReader(ast);
  const readContractContent = createGirContractContentReader(ast);
  // Observed effects come from the program itself; caller-supplied results can only add to them.
  const derivedEffects = deriveProgramEffects(ast, flows, "input.fungi").observed;
  const girFlows = (flows ?? []).map((flow) => {
    const flowNode = findArtifactFlowNode(ast, flow.name);
    const effectResult = resultByFlow[flow.name];
    const observed = [...(Object.hasOwn(derivedEffects, flow.name) ? derivedEffects[flow.name] : [])];
    for (const supplied of effectResult?.observedEffects ?? []) {
      if (!observed.includes(supplied)) observed.push(supplied);
    }
    let uncovered = 0;
    for (const e of observed) {
      if (!recordedEffectCovered(flow, e)) uncovered += 1;
    }
    const envVerdict = girPolicy.girEffectEnvelopeK3(observed.length, uncovered);
    const effectsStatus = envVerdict === 1 ? "compliant" : "violation";

    const protectedValues = flowNode === undefined ? [] : extractProtectedValues(flowNode);
    const protectedValuesRedacted =
      flowNode === undefined || protectedValues.every((value) => isRedactedInFlow(flowNode, value.name));
    const declaredIntent = flowNode === undefined ? null : extractIntent(flowNode);
    const intent = {
      declared: declaredIntent,
      status: declaredIntent === null ? null : "satisfied",
    };
    const audit = { protected_values_redacted: protectedValuesRedacted };
    const effects = {
      declared: [...flow.declaredEffects],
      observed,
      status: effectsStatus,
    };

    const tensors = flowNode === undefined ? [] : extractTensors(flowNode);
    const loweringPlanRaw = buildTypedArrayLoweringPlan({ tensors });
    const loweringPlan = { ...loweringPlanRaw, flowName: flow.name };
    const targetAffinity = inferTargetAffinity(flow.declaredEffects, tensors);

    const declaredEffects = [...flow.declaredEffects];
    const capabilities = mapSnapshot(declaredEffects.map((e) => [e, resolveEffectCapability(e)]));
    const directContractMeta = flowNode === undefined ? undefined : readContractMetadata(flowNode);
    const contractMeta = flowNode === undefined ? undefined : readContractSets(flowNode, directContractMeta);
    const contractContent = flowNode === undefined ? undefined : readContractContent(flowNode, flow.name);
    const allowedEffectsMask = effectsToFlags(flow.declaredEffects);

    let paramTypes = flowNode === undefined ? undefined : extractParamTypes(flowNode);
    if (paramTypes === undefined || paramTypes.length === 0) {
      const govNode = findGovernedFlowNode(ast, flow.name);
      if (govNode !== undefined) {
        const govParams = extractParamTypes(govNode);
        if (govParams.length > 0) paramTypes = govParams;
      }
    }

    const standaloneAccess = flowNode === undefined ? [] :
      (flowNode.children ?? []).filter(child => child.kind === "accessDecl").map(accessContent);
    const flowPolicyNodes = flowNode === undefined ? [] :
      (flowNode.children ?? []).filter(child => child && child.kind === "policyDecl");
    const flowPolicies = copyPolicyDeclarations(flowPolicyNodes, true);
    for (const policyNode of flowPolicyNodes) emittedPolicies.push(policyNode);
    const faultHandlers = flowNode === undefined ? [] : extractFaultHandlers(flowNode);
    const hasDeclaredFault = faultHandlers.some((h) => h.source === "declared");

    return {
      name: flow.name,
      qualifier: flow.qualifier,
      effects,
      intent,
      protected_values: protectedValues,
      audit,
      execution: flowNode === undefined ? defaultExecution() : extractExecution(flowNode),
      proofs: buildProofs(effects, intent, audit, protectedValues),
      tensors,
      ...(targetAffinity !== undefined ? { target_affinity: targetAffinity } : {}),
      capabilities,
      ...(contractMeta !== undefined ? { contract: contractMeta } : {}),
      ...(contractContent !== undefined ? { contractContent } : {}),
      ...(standaloneAccess.length > 0 ? { access: standaloneAccess } : {}),
      ...(flowPolicies.length > 0 ? { policies: flowPolicies } : {}),
      allowedEffectsMask,
      ...(loweringPlan.entries.length > 0 ? { typedArrayLoweringPlan: loweringPlan } : {}),
      ...(paramTypes !== undefined && paramTypes.length > 0 ? { paramTypes } : {}),
      ...(hasDeclaredFault ? { faultHandlers } : {}),
    };
  });

  // Every policy must be carried into GIR; never emit a program that loses one.
  for (const policyNode of policyNodes) {
    if (!emittedPolicies.includes(policyNode)) refusePolicyDeclaration();
  }

  // Preserve the more specific refusals above; refuse every other parse error here.
  refuseParseErrors(ast);
  if (release !== false) verifyDirectEmission(ast, flows, opts, parseProgram, effectResults);

  return {
    gir: {
      schemaVersion: GIR_SCHEMA_VERSION,
      generatedAt: new Date().toISOString(),
      flows: girFlows,
      entryPoints,
      ...(typeDeclarations.length > 0 ? { typeDeclarations } : {}),
      ...(apiDeclarations.length > 0 ? { apiDeclarations } : {}),
      ...(policyDeclarations.length > 0 ? { policyDeclarations } : {}),
      ...(opts.sourceHash !== undefined ? { sourceHash: opts.sourceHash } : {}),
    },
    diagnostics: [],
  };
}

// --- 5. Canonical GIR Hash ---

function replacer(_key, value) {
  if (value === undefined) return undefined;
  if (value instanceof Map || isMapSnapshot(value)) {
    const plain = {};
    for (const [k, v] of value) {
      plain[String(k)] = v;
    }
    return plain;
  }
  return value;
}

function sortKeys(value) {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(sortKeys);
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  const out = {};
  for (const k of keys) out[k] = sortKeys(value[k]);
  return out;
}

function canonicaliseGIR(gir) {
  const obj = JSON.parse(JSON.stringify(gir, replacer));
  delete obj.generatedAt;
  delete obj.girHash;
  return sortKeys(obj);
}

export function computeGIRHash(gir) {
  const canonical = canonicaliseGIR(gir);
  const json = JSON.stringify(canonical);
  return "sha256:" + createHash("sha256").update(json, "utf8").digest("hex");
}
