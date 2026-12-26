// Verified preservation of module access scope.
import fs from "node:fs";
import { createHash } from "node:crypto";

export const MODULE_ACCESS_SCOPE_WASM_PIN = Object.freeze({
  bytes: 176,
  sha256: "b15b0090ace220f9fc13f960c96bcb8bf006919605ddd9e9b62d4abf9a9fb176",
  imports: 0,
});
const PINS = Object.freeze({
  "src/module_access_scope.fungi": "6115da942bdf5d1c5c173a802e722db39e6dfd3ac13527ca75014f8ea9ee21f3",
  "wasm/module_access_scope.wat": "c290ea1fd92a9affb8ec65d886b32685d70c57e460df5c4d928bfed10e123538",
  "wasm/module_access_scope.wasm": "b15b0090ace220f9fc13f960c96bcb8bf006919605ddd9e9b62d4abf9a9fb176"
});

function fail(reason) {
  throw new Error("module-access-scope: " + reason);
}

export function loadModuleAccessScopePolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch");
    if (name === "wasm/module_access_scope.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== MODULE_ACCESS_SCOPE_WASM_PIN.bytes) fail("artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) fail("WASM imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

const FLOWS = ["pureFlowDecl", "flowDecl", "secureFlowDecl", "guardedFlowDecl", "governedFlowDecl"];
const PLUGINS = ["importPluginDecl", "assimilatedPluginDecl"];
const MODULE_FIELDS = ["access", "accessDecl", "moduleAccess", "module_access"];

function refusal() {
  const error = new Error("access is only documented for flows and plugin import contracts; module-level access is refused");
  error.code = "FUNGI-CONTRACT-028";
  return error;
}

// Returns the access declarations whose scope is not documented.
export function findUnscopedAccess(ast) {
  const found = [];
  if (!ast || typeof ast !== "object") return found;
  const stack = [{ node: ast, parent: null, inFlow: false }];
  let policy;
  while (stack.length > 0) {
    const { node, parent, inFlow } = stack.pop();
    if (!node || typeof node !== "object") continue;
    if (node.kind === "accessDecl") {
      let scope = 4;
      if (parent !== null && FLOWS.includes(parent.kind)) scope = 1;
      if (parent !== null && parent.kind === "contractDecl" && parent.flowContract === true) scope = 2;
      if (parent !== null && parent.kind === "contractDecl" && parent.pluginContract === true) scope = 5;
      if (parent !== null && parent.kind === "program") scope = 3;
      if (policy === undefined) policy = loadModuleAccessScopePolicy();
      if (policy.maExitK3(policy.maScopeK3(scope)) !== 1) found.push(node);
    }
    if (Array.isArray(node.children)) {
      const marker = {
        kind: node.kind,
        flowContract: node.kind === "contractDecl" && inFlow,
        pluginContract: node.kind === "contractDecl" && parent !== null && PLUGINS.includes(parent.kind),
      };
      const nestedFlow = inFlow || FLOWS.includes(node.kind);
      for (let i = node.children.length - 1; i >= 0; i--) {
        stack.push({ node: node.children[i], parent: marker, inFlow: nestedFlow });
      }
    }
  }
  return found;
}

export function assertAccessScope(ast) {
  if (findUnscopedAccess(ast).length > 0) throw refusal();
}

// Serialized GIR stores access only within the flow that declares it.
export function hasUnscopedGirAccess(gir) {
  if (!gir || typeof gir !== "object") return false;
  for (const name of MODULE_FIELDS) {
    if (Object.hasOwn(gir, name)) return true;
  }
  if (Array.isArray(gir.flows)) {
    for (const flow of gir.flows) {
      if (flow && typeof flow === "object" &&
          (Object.hasOwn(flow, "moduleAccess") || Object.hasOwn(flow, "module_access"))) return true;
    }
  }
  // Check module-level containers and each flow's own access declarations.
  for (const key of Object.keys(gir)) {
    if (key === "flows") continue;
    const stack = [gir[key]];
    let visited = 0;
    while (stack.length > 0) {
      const node = stack.pop();
      if (!node || typeof node !== "object") continue;
      visited += 1;
      if (visited > 100000 || node.kind === "accessDecl") return true;
      for (const value of Object.values(node)) stack.push(value);
    }
  }
  if (Array.isArray(gir.flows)) {
    for (const flow of gir.flows) {
      if (!flow || typeof flow !== "object") continue;
      if (Object.hasOwn(flow, "access")) {
        if (!Array.isArray(flow.access)) return true;
        for (const node of flow.access) {
          if (!node || typeof node !== "object" || node.kind !== "accessDecl") return true;
        }
      }
      if (flow.kind === "accessDecl") return true;
    }
  }
  return false;
}

export function assertNoModuleAccessInGir(gir) {
  if (!gir || typeof gir !== "object") return;
  const present = hasUnscopedGirAccess(gir) ? 1 : 0;
  const policy = loadModuleAccessScopePolicy();
  if (policy.maExitK3(policy.maUpgradeK3(present)) !== 1) throw refusal();
}
