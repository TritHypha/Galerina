// Full direct and inherited contract content for canonical GIR.
// No dependency on the compiler, to avoid import cycles.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";
import { verifyGirContractMetadata } from "../../gir-contract-metadata/host/index.mjs";
import { verifyGirContractSets } from "../../gir-contract-sets/host/index.mjs";

export const GIR_CONTRACT_CONTENT_SCHEMA = "fungi.gir.contract-content.v1";
export const GIR_CONTRACT_CONTENT_WASM_PIN = Object.freeze({
  bytes: 496,
  sha256: "d0dbb4a47be16b147a90302e2797e2267959e46160b026a5fcfffdb6cc9f6a5c",
  imports: 0,
});
const PINS = Object.freeze({
  "src/gir_contract_content.fungi": "e3bf79aece60414d8c2c0376867d2bcf89d237daff679a776cfe66b0ec6d4de3",
  "wasm/gir_contract_content.wat": "6e6f60d88b2ce326c3400f2fef25cfaaa80295f659c7ec324bc3cd33586b984c",
  "wasm/gir_contract_content.wasm": "d0dbb4a47be16b147a90302e2797e2267959e46160b026a5fcfffdb6cc9f6a5c"
});

function fail(reason) {
  const error = new Error("gir-contract-content: " + reason);
  error.code = "FUNGI-GIR-CONTRACT-CONTENT";
  throw error;
}

export function loadGirContractContentPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch");
    if (name === "wasm/gir_contract_content.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== GIR_CONTRACT_CONTENT_WASM_PIN.bytes) fail("artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) fail("WASM imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

function record(value) {
  if (value === null || typeof value !== "object" || isProxy(value) || Array.isArray(value)) fail("invalid record");
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) fail("invalid record");
}

function field(value, key) {
  const d = Object.getOwnPropertyDescriptor(value, key);
  if (d === undefined) {
    if (key in value) fail("inherited field");
    return undefined;
  }
  if (!("value" in d)) fail("accessor field");
  return d.value;
}

function array(value, max = 65536) {
  if (!Array.isArray(value) || isProxy(value) || Object.getPrototypeOf(value) !== Array.prototype) fail("invalid list");
  const length = Object.getOwnPropertyDescriptor(value, "length").value;
  if (length > max) fail("list limit exceeded");
  if (Reflect.ownKeys(value).length !== length + 1) fail("invalid list entries");
  const out = [];
  for (let i = 0; i < length; i++) {
    const d = Object.getOwnPropertyDescriptor(value, String(i));
    if (!d || !("value" in d) || !d.enumerable) fail("invalid list entry");
    out.push(d.value);
  }
  return out;
}

function children(node) {
  record(node);
  const value = field(node, "children");
  return value === undefined ? [] : array(value);
}

function admit(policy, verdict, reason) {
  if (policy.ccExitK3(verdict) !== 1) fail(reason);
}

function limit(policy, count, category) {
  if (count > 65536) fail("contract content limit exceeded");
  admit(policy, policy.ccLimitK3(count, category), "contract content limit exceeded");
}

function text(value, budget, policy) {
  if (typeof value !== "string") fail("invalid contract text");
  budget.chars += value.length;
  limit(policy, budget.chars, 3);
  return value;
}

function keyAllowed(key) {
  if (typeof key !== "string") fail("symbol field");
  if (key === "__proto__" || key === "constructor" || key === "prototype" || key === "toJSON") fail("reserved field");
  return key;
}

// Copy every semantic field. Only source locations on syntax nodes are omitted.
function copy(value, budget, policy, astNode, depth = 0) {
  budget.nodes++;
  limit(policy, budget.nodes, 1);
  limit(policy, depth, 2);
  if (astNode) record(value);
  if (typeof value === "string") return text(value, budget, policy);
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || Object.is(value, -0)) fail("unsupported contract number");
    return value;
  }
  if (value === null || typeof value !== "object" || isProxy(value)) fail("unsupported contract content");
  if (budget.seen.has(value)) fail("repeated or cyclic contract content");
  budget.seen.add(value);
  if (Array.isArray(value)) {
    return Object.freeze(array(value, 4096).map(item => copy(item, budget, policy, false, depth + 1)));
  }
  record(value);
  const keys = Reflect.ownKeys(value).map(keyAllowed).sort();
  if (astNode) {
    const kind = field(value, "kind");
    if (typeof kind !== "string" || kind.length === 0 || kind.length > 128) fail("invalid contract node");
  }
  const out = {};
  for (const key of keys) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !("value" in d)) fail("accessor field");
    if (!d.enumerable) fail("non-enumerable field");
    if (astNode && key === "location") {
      if (budget.stored) fail("source location is not canonical contract content");
      continue;
    }
    text(key, budget, policy);
    if (astNode && key === "children") {
      out[key] = Object.freeze(array(d.value, 4096).map(item => copy(item, budget, policy, true, depth + 1)));
      budget.nodes++;
      limit(policy, budget.nodes, 1);
    } else {
      out[key] = copy(d.value, budget, policy, false, depth + 1);
    }
  }
  return Object.freeze(out);
}

function validName(name) {
  if (typeof name !== "string" || name.length < 1 || name.length > 128) return false;
  for (let i = 0; i < name.length; i++) {
    const c = name.charCodeAt(i);
    const letter = (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
    const digit = c >= 48 && c <= 57;
    if (!letter && !(i > 0 && digit)) return false;
  }
  return true;
}

function contractsOf(flowNode) {
  const contracts = [];
  for (const child of children(flowNode)) {
    record(child);
    if (field(child, "kind") === "contractDecl") contracts.push(child);
  }
  return contracts;
}

function flowNameOf(flowNode) {
  record(flowNode);
  const kind = field(flowNode, "kind");
  const value = field(flowNode, "value");
  if (typeof value !== "string" || value.length === 0) fail("invalid flow");
  if (kind === "governedFlowDecl") {
    const parts = value.split(":");
    if (parts.length < 3 || parts[0] !== "governed" || !parts[1]) fail("invalid governed flow");
    const name = parts.slice(2).join(":");
    if (name.length === 0) fail("invalid governed flow");
    return name;
  }
  if (["pureFlowDecl", "flowDecl", "secureFlowDecl", "guardedFlowDecl"].includes(kind)) return value;
  return fail("invalid flow");
}

function refuseUnsupportedNested(roots) {
  const stack = [...roots];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node || typeof node !== "object") continue;
    if (node.kind === "identifier" && (node.value === "unsupported:nested-contract" || node.value === "unsupported:contract-section-content" || node.value === "unsupported:access-secrets-contract" || node.value === "unsupported:contract-declaration" || node.value === "unsupported:contract-subblock-integrity" || node.value === "unsupported:type-assumption-integrity" || node.value === "unsupported:record-enum-integrity" || node.value === "unsupported:api-declaration-integrity" || node.value === "unsupported:policy-declaration-integrity"))
      fail("unsupported or malformed nested contract content");
    for (const child of node.children ?? []) stack.push(child);
  }
}

function derive(program, flowNode, name, contracts, policy) {
  const budget = { nodes: 0, chars: 0, seen: new Set() };
  const direct = contracts.map(c => copy(c, budget, policy, true));
  const refs = [];
  for (const contract of contracts) {
    for (const entry of children(contract)) {
      record(entry);
      if (field(entry, "kind") !== "identifier") continue;
      const value = field(entry, "value");
      if (typeof value !== "string") continue;
      if (value === "use" || value.startsWith("use:")) {
        if (children(entry).length !== 0) fail("invalid contract set reference");
        const ref = value === "use" ? "" : value.slice(4);
        if (!validName(ref)) fail("invalid contract set reference");
        refs.push(ref);
        limit(policy, refs.length, 4);
      }
    }
  }
  const inherited = [];
  if (refs.length > 0) {
    record(program);
    if (field(program, "kind") !== "program") fail("program unavailable");
    const declarations = [];
    for (const node of children(program)) {
      record(node);
      if (field(node, "kind") === "contractSetDecl") declarations.push(node);
    }
    const seen = [];
    for (const ref of refs) {
      const found = declarations.filter(d => field(d, "value") === ref);
      admit(policy, policy.ccResolveK3(found.length, seen.includes(ref) ? 1 : 0), "contract set reference denied");
      seen.push(ref);
      const declaration = found[0];
      for (const section of children(declaration)) {
        record(section);
        if (field(section, "kind") !== "identifier" ||
            !["rules:block", "events:block", "audit:block", "types:block"].includes(field(section, "value"))) {
          fail("unsupported contract set section");
        }
      }
      const content = copy(declaration, budget, policy, true);
      const stack = [...(content.children ?? [])];
      while (stack.length > 0) {
        const node = stack.pop();
        if (node.kind === "contractSetDecl" ||
            (node.kind === "identifier" && typeof node.value === "string" &&
             (node.value === "use" || node.value.startsWith("use:")))) {
          fail("nested contract sets are forbidden");
        }
        for (const child of node.children ?? []) stack.push(child);
      }
      inherited.push(Object.freeze({ contractSet: content, name: ref }));
    }
  }
  if (typeof name !== "string" || name.length === 0) fail("invalid flow name");
  text(name, budget, policy);
  refuseUnsupportedNested([...direct, ...inherited.map(item => item.contractSet)]);
  return Object.freeze({
    direct: Object.freeze(direct),
    flow: name,
    inherited: Object.freeze(inherited),
    schema: GIR_CONTRACT_CONTENT_SCHEMA,
  });
}

export function createGirContractContentReader(program) {
  let policy;
  return (flowNode, name) => {
    const contracts = contractsOf(flowNode);
    if (contracts.length === 0) return undefined;
    if (policy === undefined) policy = loadGirContractContentPolicy();
    return derive(program, flowNode, name, contracts, policy);
  };
}

function exact(value, keys) {
  record(value);
  const own = Reflect.ownKeys(value);
  if (own.length !== keys.length) fail("unexpected contract content fields");
  const out = {};
  for (const key of keys) {
    if (!own.includes(key)) fail("unexpected contract content fields");
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !("value" in d) || !d.enumerable) fail("invalid contract content field");
    out[key] = d.value;
  }
  return out;
}

// Capture stored content with the same accounting used when the compiler emits it.
function captureContent(value, policy) {
  const v = exact(value, ["direct", "flow", "inherited", "schema"]);
  if (v.schema !== GIR_CONTRACT_CONTENT_SCHEMA) fail("unsupported contract content schema");
  const budget = { nodes: 0, chars: 0, seen: new Set(), stored: true };
  const direct = array(v.direct, 4096).map(c => copy(c, budget, policy, true));
  const inherited = array(v.inherited, 64).map(item => {
    const entry = exact(item, ["name", "contractSet"]);
    if (!validName(entry.name)) fail("invalid inherited contract name");
    return Object.freeze({ contractSet: copy(entry.contractSet, budget, policy, true), name: entry.name });
  });
  if (typeof v.flow !== "string" || v.flow.length === 0) fail("invalid flow name");
  text(v.flow, budget, policy);
  refuseUnsupportedNested([...direct, ...inherited.map(item => item.contractSet)]);
  return Object.freeze({
    direct: Object.freeze(direct),
    flow: v.flow,
    inherited: Object.freeze(inherited),
    schema: GIR_CONTRACT_CONTENT_SCHEMA,
  });
}

function contains(program, flowNode) {
  record(program);
  if (field(program, "kind") !== "program") fail("program unavailable");
  const stack = [program];
  const seen = new Set();
  while (stack.length > 0) {
    const node = stack.pop();
    if (node === flowNode) return true;
    record(node);
    if (seen.has(node)) fail("repeated or cyclic syntax tree");
    seen.add(node);
    if (seen.size > 65536) fail("syntax tree limit exceeded");
    const list = children(node);
    for (let i = list.length - 1; i >= 0; i--) stack.push(list[i]);
  }
  return false;
}

function result(verdict, reason, extra = {}) {
  const v = verdict === 1 || verdict === 0 || verdict === -1 ? verdict : -1;
  return Object.freeze({ verdict: v, exit: v === 1 ? 1 : -1, reason, runtimeGuard: "retain", ...extra });
}

// Verify one flow's full contract content and summary flags in GIR v2 against the compiler syntax tree.
// Consistency evidence only; this does not authorize execution or deployment.
export function verifyGirV2ContractContent(input) {
  try {
    record(input);
    const allowed = ["program", "flowNode", "gir"];
    for (const key of Reflect.ownKeys(input)) {
      if (typeof key !== "string" || !allowed.includes(key)) fail("unexpected input field");
    }
    const program = field(input, "program");
    const flowNode = field(input, "flowNode");
    const gir = field(input, "gir");
    const policy = loadGirContractContentPolicy();
    if (!contains(program, flowNode)) fail("flow is not part of the program");
    const name = flowNameOf(flowNode);
    const stack = [program];
    const seen = new Set();
    let declarations = 0;
    while (stack.length > 0) {
      const node = stack.pop();
      record(node);
      if (seen.has(node)) fail("repeated or cyclic syntax tree");
      seen.add(node);
      if (seen.size > 65536) fail("syntax tree limit exceeded");
      const kind = field(node, "kind");
      if (["pureFlowDecl", "flowDecl", "secureFlowDecl", "guardedFlowDecl", "governedFlowDecl"].includes(kind)) {
        const value = field(node, "value");
        if (typeof value === "string") {
          const candidate = kind === "governedFlowDecl" ? value.split(":").slice(2).join(":") : value;
          if (candidate === name) declarations++;
        }
      }
      for (const child of children(node)) stack.push(child);
    }
    if (declarations !== 1) fail("duplicate flow declaration");
    const contracts = contractsOf(flowNode);
    if (contracts.length === 0) return result(0, "contract-unavailable");
    const expected = derive(program, flowNode, name, contracts, policy);
    if (gir === undefined) return result(0, "gir-unavailable");
    record(gir);
    if (field(gir, "schemaVersion") !== "fungi.gir.v2") fail("GIR v2 required");
    const matches = [];
    for (const flow of array(field(gir, "flows"))) {
      record(flow);
      if (field(flow, "name") === name) matches.push(flow);
    }
    if (matches.length > 1) fail("duplicate GIR flow");
    if (matches.length === 0) return result(0, "gir-flow-unavailable");
    const flow = matches[0];
    const actual = field(flow, "contractContent");
    const summary = field(flow, "contract");

    let contentVerdict = 0;
    if (actual !== undefined) {
      const captured = captureContent(actual, policy);
      const same = JSON.stringify(captured) === JSON.stringify(expected);
      contentVerdict = policy.ccCompareK3(1, same ? 1 : 0);
      if (contentVerdict !== 1) return result(-1, "contract-content-mismatch");
    }

    let summaryVerdict;
    if (expected.inherited.length > 0) {
      summaryVerdict = verifyGirContractSets({ program, flowNode, contract: summary, upgradedContract: summary }).verdict;
    } else {
      summaryVerdict = verifyGirContractMetadata({ flowNode, contract: summary, upgradedContract: summary }).verdict;
    }
    const verdict = policy.ccAndK3(contentVerdict, summaryVerdict);
    if (policy.ccExitK3(verdict) !== 1) {
      return result(verdict, verdict === 0 ? "contract-content-unavailable" : "contract-summary-mismatch");
    }
    return result(1, "contract-content-verified", { contractContent: expected });
  } catch {
    return result(-1, "contract-content-refused");
  }
}

// Check that an upgrade preserved the serialized contract content exactly.
export function createGirContractContentUpgradeCheck() {
  let policy;
  return (before, after) => {
    record(before);
    record(after);
    const a = field(before, "contractContent");
    const b = field(after, "contractContent");
    if (a === undefined && b === undefined) return;
    if (policy === undefined) policy = loadGirContractContentPolicy();
    if (a === undefined || b === undefined) fail("contract content lost during upgrade");
    const left = captureContent(a, policy);
    const right = captureContent(b, policy);
    if (left.flow !== field(before, "name") || right.flow !== field(after, "name")) fail("contract content flow mismatch");
    admit(policy, policy.ccCompareK3(1, JSON.stringify(left) === JSON.stringify(right) ? 1 : 0), "contract content changed during upgrade");
  };
}
