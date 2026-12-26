// Compiler intake for kernel extraction. The compiler, not the caller, supplies purity and protection evidence.
import { createHash } from "node:crypto";
import { compileSource } from "../../core-compiler/host/pipeline.mjs";
import { computeGIRHash } from "../../core-compiler/host/gir.mjs";
import { upgradeGirV1ToV2, computeGIRV2Hash } from "../../core-compiler/host/gir-v2.mjs";
import { verifyGirV2ContractContent } from "../../gir-contract-content/host/index.mjs";
import { findUnscopedAccess, hasUnscopedGirAccess } from "../../module-access-scope/host/index.mjs";

export const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
export const MIN = -2147483648;
export const MAX = 2147483647;
export const integer = (v, lo = MIN, hi = MAX) =>
  typeof v === "number" && Number.isInteger(v) && !Object.is(v, -0) && v >= lo && v <= hi;

export class Refusal extends Error {
  constructor(verdict, reason) {
    super(reason);
    this.verdict = verdict;
    this.reason = reason;
  }
}
export function refuse(verdict, reason) {
  throw new Refusal(verdict, reason);
}
export const children = node => Array.isArray(node?.children) ? node.children : [];
export const OP = Object.freeze({
  const: 1, copy: 2, add: 3, sub: 4, mul: 5, neg: 6,
  lt: 7, le: 8, gt: 9, ge: 10, eq: 11, ne: 12,
  branch: 13, jump: 14, ret: 15, slot: 16, yield: 17,
});
export const BINARY = Object.freeze({
  "+": 3, "-": 4, "*": 5, "<": 7, "<=": 8, ">": 9, ">=": 10, "==": 11, "!=": 12,
});
export const binary = op => typeof op === "string" && Object.hasOwn(BINARY, op) ? BINARY[op] : 0;

const NAME = /^[A-Za-z][A-Za-z0-9_]{0,79}$/;
export const validName = v => typeof v === "string" && NAME.test(v);

export function literal(node) {
  if (node?.kind === "numberLiteral" && children(node).length === 0 &&
      typeof node.value === "string" && /^(0|[1-9][0-9]{0,9})$/.test(node.value)) {
    const v = Number(node.value);
    if (integer(v)) return { known: true, value: v };
  }
  if (node?.kind === "unaryExpr" && node.value === "-" && children(node).length === 1) {
    const c = children(node)[0];
    if (c?.kind === "numberLiteral" && children(c).length === 0 &&
        typeof c.value === "string" && /^(0|[1-9][0-9]{0,9})$/.test(c.value)) {
      const v = -Number(c.value);
      if (Number.isInteger(v) && v >= MIN && v <= 0) return { known: true, value: v === 0 ? 0 : v };
    }
  }
  return { known: false, value: 0 };
}

function declaration(raw, allowBare = false) {
  if (typeof raw !== "string") refuse(-1, "invalid-declaration");
  const parts = raw.split(":");
  if (parts.length === 1 && allowBare && validName(parts[0].trim())) return parts[0].trim();
  if (parts.length !== 2 || !validName(parts[0].trim())) refuse(0, "unsupported-declaration");
  const type = parts[1].trim();
  if (type.startsWith("protected ")) refuse(-1, "protected-flow");
  if (type !== "Int") refuse(0, "unsupported-type");
  return parts[0].trim();
}
export const localName = node => declaration(node.value, true);

function intType(node) {
  return node?.kind === "typeRef" && node.value === "Int" && children(node).length === 0 &&
    (node.typeStructure === undefined ||
      (node.typeStructure.kind === "type" && node.typeStructure.name === "Int" &&
       node.typeStructure.generic === false && Array.isArray(node.typeStructure.args) &&
       node.typeStructure.args.length === 0));
}

export async function compileProblem(policy, problem) {
  const compiled = await compileSource(problem.source, {
    file: "kernel.fungi",
    requireVersionHeader: true,
    governanceMode: "production",
    target: "gir",
  });
  if (!compiled || compiled.ok !== true) refuse(-1, "compiler-refused");
  if (!Array.isArray(compiled.diagnostics) ||
      compiled.diagnostics.some(d => d.severity === "error" ||
        (d.severity === "warning" && d.code !== "FUNGI-INT-OVF-002"))) {
    refuse(-1, "compiler-diagnostic");
  }
  const sourceSha256 = sha256(problem.source);
  if (compiled.sourceHash !== sourceSha256) refuse(-1, "compiler-binding-mismatch");
  const gir = compiled.gir;
  if (!gir || gir.schemaVersion !== "fungi.gir.v1" || compiled.girHash !== computeGIRHash(gir)) {
    refuse(-1, "compiler-binding-mismatch");
  }
  if (hasUnscopedGirAccess(gir) || findUnscopedAccess(compiled.ast).length > 0) refuse(-1, "module-access-refused");
  const v2 = upgradeGirV1ToV2(gir);
  if (hasUnscopedGirAccess(v2)) refuse(-1, "module-access-refused");
  if (v2.schemaVersion !== "fungi.gir.v2" || v2.sourceV1Hash !== compiled.girHash) {
    refuse(-1, "compiler-binding-mismatch");
  }
  const ast = compiled.ast;
  if (ast?.kind !== "program" || !Array.isArray(ast.children)) refuse(-1, "compiler-refused");
  if (ast.children.length < 1 || ast.children.length > 32) refuse(0, "module-limit");

  const declarations = new Map();
  for (const node of ast.children) {
    if (!["pureFlowDecl", "flowDecl", "secureFlowDecl", "guardedFlowDecl", "governedFlowDecl"].includes(node?.kind)) {
      refuse(0, "unsupported-module");
    }
    if (typeof node.value !== "string" || declarations.has(node.value)) refuse(-1, "duplicate-or-invalid-flow");
    declarations.set(node.value, node);
  }

  const admitted = new Map();
  function flow(name) {
    if (admitted.has(name)) return admitted.get(name);
    const node = declarations.get(name);
    if (!node) refuse(0, "flow-unavailable");
    const matches = v2.flows.filter(g => g.name === name);
    if (matches.length !== 1) refuse(-1, "gir-flow-mismatch");
    const g = matches[0];
    const cs = children(node);
    if (cs.some(c => c?.kind === "contractDecl")) {
      const content = verifyGirV2ContractContent({ program: ast, flowNode: node, gir: v2 });
      if (content.verdict !== 1) refuse(content.verdict === 0 ? 0 : -1, "gir-contract-content-" + (content.verdict === 0 ? "unavailable" : "refused"));
    }
    const contracts = cs.filter(c => c.kind === "contractDecl");
    const contract = contracts.length === 1 ? contracts[0] : undefined;
    const cc = children(contract);
    let contractState = 0;
    if (contract) {
      const intents = cc.filter(c => c.kind === "intentDecl" && children(c).length === 0);
      const effectBlocks = cc.filter(c => c.kind === "identifier" && c.value === "effects:block" && children(c).length === 0);
      contractState = cc.length === 2 && intents.length === 1 && effectBlocks.length === 1 ? 1 : -1;
    }

    if (!g.effects || !Array.isArray(g.effects.declared) || !Array.isArray(g.effects.observed) ||
        !Array.isArray(g.protected_values) || !Array.isArray(g.tensors) || !g.capabilities ||
        typeof g.capabilities.size !== "number") refuse(0, "gir-evidence-missing");

    let restricted = 0;
    if (g.protected_values.length > 0 || g.tensors.length > 0 || g.capabilities.size > 0 ||
        g.allowedEffectsMask !== 0 || g.effects.status !== "compliant" ||
        g.audit?.protected_values_redacted !== true ||
        Object.hasOwn(g, "target_affinity") || Object.hasOwn(g, "faultHandlers") ||
        Object.hasOwn(g, "typedArrayLoweringPlan")) restricted = 1;
    if (!g.contract || g.contract.hasPrivacy !== false || g.contract.hasAuditRequirements !== false ||
        g.contract.hasSensitivityQualifiers !== false || g.contract.effectCount !== 0) restricted = 1;
    if (!g.execution || !Array.isArray(g.execution.preferred) || !Array.isArray(g.execution.denied) ||
        g.execution.preferred.length !== 1 || g.execution.preferred[0] !== "cpu" ||
        g.execution.denied.length !== 0 || g.execution.fallback !== null) restricted = 1;

    const posture = node.kind === "pureFlowDecl" && g.qualifier === "pure" ? 1 : -1;
    const effectCount = g.effects.declared.length + g.effects.observed.length;
    const verdict = policy.geFlowK3(posture, effectCount, restricted, contractState);
    if (verdict !== 1) refuse(verdict === 0 ? 0 : -1, "flow-ineligible");
    if (node.flags !== 33) refuse(-1, "flow-ineligible");

    if (cs.length < 4 || cs.length > 7) refuse(0, "unsupported-signature");
    const params = cs.slice(0, -3);
    const [ret, con, body] = cs.slice(-3);
    if (con !== contract || body?.kind !== "block" || !intType(ret)) refuse(0, "unsupported-signature");
    const names = params.map(p => {
      if (p.kind !== "paramDecl") refuse(0, "unsupported-signature");
      const pc = children(p);
      if (pc.length !== 1 || !intType(pc[0])) {
        if (typeof p.value === "string" && p.value.includes("protected ")) refuse(-1, "protected-flow");
        refuse(0, "unsupported-type");
      }
      return declaration(p.value);
    });
    if (new Set(names).size !== names.length) refuse(-1, "duplicate-binding");
    if (!Array.isArray(g.paramTypes) || g.paramTypes.length !== names.length ||
        g.paramTypes.some(t => t !== "Int")) refuse(-1, "gir-flow-mismatch");
    const out = { name, node, params: names, body };
    admitted.set(name, out);
    return out;
  }

  const root = flow(problem.flow);
  return { flow, root, sourceSha256, girSha256: computeGIRV2Hash(v2), admitted };
}

// Recognize helper bodies whose behavior on K3 inputs is meet, join or negation.
export function k3Helper(f) {
  const s = children(f.body);
  const id = (n, name) => n?.kind === "identifier" && n.value === name && children(n).length === 0;
  const returned = n => n?.kind === "returnStmt" && children(n).length === 1 ? children(n)[0] : undefined;
  const branchReturn = n => {
    if (n?.kind !== "block" || children(n).length !== 1) return undefined;
    return returned(children(n)[0]);
  };
  if (f.params.length === 2 && s.length === 2 && s[0].kind === "ifStmt") {
    const [l, r] = f.params;
    const c = children(s[0]);
    if (c.length === 2 && c[0].kind === "binaryExpr" && children(c[0]).length === 2 &&
        id(children(c[0])[0], l) && id(children(c[0])[1], r) &&
        id(branchReturn(c[1]), l) && id(returned(s[1]), r)) {
      if (c[0].value === "<" || c[0].value === "<=") return 1;
      if (c[0].value === ">" || c[0].value === ">=") return 2;
    }
  }
  if (f.params.length === 1 && s.length === 1 && s[0].kind === "matchExpr") {
    const c = children(s[0]);
    if (c.length === 4 && id(c[0], f.params[0])) {
      const expected = [["0", 0], ["1", -1], ["_", 1]];
      if (expected.every(([pattern, value], i) => {
        const arm = c[i + 1];
        if (arm.kind !== "matchArm" || arm.value !== pattern || children(arm).length !== 1) return false;
        const inner = children(arm)[0];
        const valueNode = inner.kind === "block" ? branchReturn(inner) : returned(inner);
        const lit = literal(valueNode);
        return lit.known && lit.value === value;
      })) return 3;
    }
  }
  return 0;
}
