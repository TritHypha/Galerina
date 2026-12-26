// Verified immutable binding integrity.
import fs from "node:fs";
import { createHash } from "node:crypto";

export const IMMUTABLE_BINDING_INTEGRITY_WASM_PIN = Object.freeze({
  bytes: 195,
  sha256: "5505cce8fc6321760f0cabce5bd5eea3f931499f4f9b58ea0d7232c36e93b0e6",
  imports: 0,
});
const PINS = Object.freeze({
  "src/immutable_binding_integrity.fungi": "e0d063629e4f302f4300b2b13491bd3c0fead78da83d71fb85b7f6596e574c13",
  "wasm/immutable_binding_integrity.wat": "56661bed703645b9b333c236111ea5dad2e3aa94b6d0e1009d79e51b651fd19b",
  "wasm/immutable_binding_integrity.wasm": "5505cce8fc6321760f0cabce5bd5eea3f931499f4f9b58ea0d7232c36e93b0e6"
});

function fail(reason) {
  throw new Error("immutable-binding-integrity: " + reason);
}

export function loadImmutableBindingIntegrityPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch");
    if (name === "wasm/immutable_binding_integrity.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== IMMUTABLE_BINDING_INTEGRITY_WASM_PIN.bytes) fail("artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) fail("WASM imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

let policy;
function verdict(binding) {
  if (policy === undefined) policy = loadImmutableBindingIntegrityPolicy();
  return policy.ibExitK3(policy.ibAssignK3(binding));
}

const COMPUTE_TARGETS = ["cpu", "gpu", "npu", "apu", "best", "wasm", "photonic", "quantum", "low_bit_ai", "ternary_ai"];
const COMPUTE_FALLBACKS = ["cpu", "gpu", "npu", "apu", "wasm", "photonic", "quantum", "low_bit_ai", "ternary_ai"];

function computeContext(node, enclosing, inFlow) {
  const body = Array.isArray(node.children) ? node.children[0] : undefined;
  const entries = body && Array.isArray(body.children) ? body.children : [];
  const fallbacks = entries.filter(e => e && e.kind === "identifier" && typeof e.value === "string" && e.value.startsWith("fallback:"))
    .map(e => e.value.slice("fallback:".length));
  const fallbackOk = fallbacks.every(f => COMPUTE_FALLBACKS.includes(f)) && (node.value === "cpu" || fallbacks.length > 0);
  return {
    node, body, enclosing, outputs: [],
    knownTarget: COMPUTE_TARGETS.includes(node.value),
    fallbackOk,
    inFlow,
  };
}

const FLOWS = ["pureFlowDecl", "flowDecl", "secureFlowDecl", "guardedFlowDecl", "governedFlowDecl", "fnDecl"];
const DECLARATIONS = ["letDecl", "mutDecl", "readonlyDecl", "staticDecl"];

function bindingName(value) {
  if (typeof value !== "string") return "";
  const colon = value.indexOf(":");
  const head = (colon < 0 ? value : value.slice(0, colon)).trim();
  const parts = head.split(" ").filter(part => part.length > 0);
  return parts.length > 0 ? parts[parts.length - 1] : "";
}

function scope(parent) {
  return { parent, vars: Object.create(null) };
}

function declare(s, name, kind) {
  if (name === "") return;
  // A later declaration in the same scope cannot turn an immutable binding into a mutable one.
  if (Object.hasOwn(s.vars, name) && s.vars[name] !== 1 && kind === 1) return;
  s.vars[name] = kind;
}

function lookup(s, name) {
  for (let current = s; current; current = current.parent) {
    if (Object.hasOwn(current.vars, name)) return current.vars[name];
  }
  return 0;
}

function declarationKind(node) {
  if (node.kind === "mutDecl") return 1;
  if (node.kind === "readonlyDecl") return 3;
  if (node.kind === "paramDecl" && typeof node.value === "string" && node.value.startsWith("readonly ")) return 3;
  return 2;
}

export function checkImmutableBindings(ast, file = "input.fungi") {
  const diagnostics = [];
  if (!ast || typeof ast !== "object") {
    return [{ code: "FUNGI-BINDING-005", name: "IMMUTABLE_BINDING_REASSIGNED", severity: "error",
      message: "Cannot verify binding assignments because the program AST is missing.", location: { file, line: 1, column: 1 } }];
  }
  const root = scope(undefined);
  if (Array.isArray(ast.children)) {
    for (const child of ast.children) {
      if (child && child.kind === "staticDecl") declare(root, bindingName(child.value), 2);
    }
  }
  const active = [];
  const stack = [{ node: ast, scope: root }];
  while (stack.length > 0) {
    const item = stack.pop();
    if (item.exit) {
      active.pop();
      if (item.computeExit) {
        for (const name of item.computeExit.outputs) declare(item.computeExit.enclosing, name, 2);
      }
      continue;
    }
    if (item.declare) { declare(item.scope, item.declare, item.kind); continue; }
    const node = item.node;
    if (!node || typeof node !== "object") continue;
    if (active.includes(node)) {
      diagnostics.push({ code: "FUNGI-BINDING-005", name: "IMMUTABLE_BINDING_REASSIGNED", severity: "error",
        message: "Cannot verify binding assignments because the program AST is cyclic.", location: { file, line: 1, column: 1 } });
      return diagnostics;
    }
    active.push(node);
    let compute = item.compute;
    let inFlow = item.inFlow === true;
    if (FLOWS.includes(node.kind)) { compute = undefined; inFlow = true; }
    if (node.kind === "computeTargetBlock") {
      compute = computeContext(node, item.scope, inFlow);
      stack.push({ exit: true, computeExit: compute });
    } else {
      stack.push({ exit: true });
    }
    const children = Array.isArray(node.children) ? node.children : [];
    let current = item.scope;
    if (FLOWS.includes(node.kind) || node.kind === "block" || node.kind === "matchArm" || node.kind === "checkArm" || node.kind === "prefilterArm") {
      current = scope(current);
    }
    const next = [];
    const pushChildren = (s, list = children) => { for (const child of list) next.push({ node: child, scope: s, compute, inFlow, parent: node }); };

    if (DECLARATIONS.includes(node.kind)) {
      pushChildren(current);
      next.push({ declare: bindingName(node.value), kind: declarationKind(node), scope: current });
    } else if (node.kind === "paramDecl") {
      declare(current, bindingName(node.value), declarationKind(node));
      pushChildren(current);
    } else if (node.kind === "forEachStmt") {
      const loop = scope(current);
      if (children.length > 0) next.push({ node: children[0], scope: current, compute, inFlow, parent: node });
      declare(loop, typeof node.value === "string" ? node.value : "", 2);
      pushChildren(loop, children.slice(1));
    } else {
      if (node.kind === "matchArm" && node.value !== "__guard__" && children.length === 2 && children[0]?.kind === "identifier") {
        declare(current, typeof children[0].value === "string" ? children[0].value : "", 2);
      }
      if (node.kind === "assignStmt") {
        const name = typeof node.value === "string" ? node.value : "";
        const binding = lookup(current, name);
        if (binding === 0) {
          const location = node.location ?? { file, line: 1, column: 1 };
          if (compute) {
            const direct = compute.inFlow && name !== "" && item.parent === compute.body;
            const hasValue = children.length === 1 && children[0] !== null && typeof children[0] === "object";
            if (policy === undefined) policy = loadImmutableBindingIntegrityPolicy();
            const allowed = policy.ibExitK3(policy.ibComputeOutputK3(direct ? 1 : 0, compute.knownTarget ? 1 : 0, compute.fallbackOk ? 1 : 0, hasValue ? 1 : 0));
            if (allowed === 1) {
              declare(current, name, 2);
              compute.outputs.push(name);
            } else {
              const missingFallback = compute.knownTarget && !compute.fallbackOk;
              diagnostics.push({
                code: missingFallback ? "FUNGI-TARGET-001" : "FUNGI-NAME-001",
                name: missingFallback ? "COMPUTE_TARGET_FALLBACK_MISSING" : "UNDECLARED_NAME",
                severity: "error",
                message: "Cannot define compute output '" + name + "'. A compute output must be a direct assignment in a compute block with a recognized target, a valid fallback where required, and a value.",
                location,
                suggestedFix: "Write the output directly inside a supported compute block and add a fallback such as 'fallback cpu'.",
              });
            }
          } else {
            diagnostics.push({
              code: "FUNGI-NAME-001",
              name: "UNDECLARED_NAME",
              severity: "error",
              message: "Cannot assign to '" + name + "': it is not declared in the current scope.",
              location,
              suggestedFix: "Declare '" + name + "' with mut before assigning to it.",
            });
          }
        }
        if (binding !== 0 && verdict(binding) !== 1) {
          diagnostics.push({
            code: "FUNGI-BINDING-005",
            name: "IMMUTABLE_BINDING_REASSIGNED",
            severity: "error",
            message: "Cannot reassign immutable binding '" + name + "'. Use 'mut' if reassignment is intended.",
            location: node.location ?? { file, line: 1, column: 1 },
            suggestedFix: "Declare '" + name + "' with mut if reassignment is intended, or bind the new value to a different name.",
          });
        }
      }
      pushChildren(current);
    }
    for (let i = next.length - 1; i >= 0; i--) stack.push(next[i]);
  }
  return diagnostics;
}
