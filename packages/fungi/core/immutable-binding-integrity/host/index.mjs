// Verified immutable binding integrity.
import fs from "node:fs";
import { createHash } from "node:crypto";

export const IMMUTABLE_BINDING_INTEGRITY_WASM_PIN = Object.freeze({
  bytes: 117,
  sha256: "52c036b9228dc2ba6136788f02705b897e6bd6c01af16c5ff05756df68356613",
  imports: 0,
});
const PINS = Object.freeze({
  "src/immutable_binding_integrity.fungi": "2bea48afc47e5ad20db9958de611b80b7d1216f79fcfbf5ffe81e7de0d2af0e2",
  "wasm/immutable_binding_integrity.wat": "7262d0bbec021c9037b9bfc8d621785679dc477cbfba17af1fb363c156c35f47",
  "wasm/immutable_binding_integrity.wasm": "52c036b9228dc2ba6136788f02705b897e6bd6c01af16c5ff05756df68356613"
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
    if (item.exit) { active.pop(); continue; }
    if (item.declare) { declare(item.scope, item.declare, item.kind); continue; }
    const node = item.node;
    if (!node || typeof node !== "object") continue;
    if (active.includes(node)) {
      diagnostics.push({ code: "FUNGI-BINDING-005", name: "IMMUTABLE_BINDING_REASSIGNED", severity: "error",
        message: "Cannot verify binding assignments because the program AST is cyclic.", location: { file, line: 1, column: 1 } });
      return diagnostics;
    }
    active.push(node);
    stack.push({ exit: true });
    const children = Array.isArray(node.children) ? node.children : [];
    let current = item.scope;
    if (FLOWS.includes(node.kind) || node.kind === "block" || node.kind === "matchArm" || node.kind === "checkArm" || node.kind === "prefilterArm") {
      current = scope(current);
    }
    const next = [];
    const pushChildren = (s, list = children) => { for (const child of list) next.push({ node: child, scope: s }); };

    if (DECLARATIONS.includes(node.kind)) {
      pushChildren(current);
      next.push({ declare: bindingName(node.value), kind: declarationKind(node), scope: current });
    } else if (node.kind === "paramDecl") {
      declare(current, bindingName(node.value), declarationKind(node));
      pushChildren(current);
    } else if (node.kind === "forEachStmt") {
      const loop = scope(current);
      if (children.length > 0) next.push({ node: children[0], scope: current });
      declare(loop, typeof node.value === "string" ? node.value : "", 2);
      pushChildren(loop, children.slice(1));
    } else {
      if (node.kind === "matchArm" && node.value !== "__guard__" && children.length === 2 && children[0]?.kind === "identifier") {
        declare(current, typeof children[0].value === "string" ? children[0].value : "", 2);
      }
      if (node.kind === "assignStmt") {
        const name = typeof node.value === "string" ? node.value : "";
        const binding = lookup(current, name);
        // Unresolved names include compute-block outputs; preserve their existing handling.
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
