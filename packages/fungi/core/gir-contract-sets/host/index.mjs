// Verified resolution of reusable contract sets for GIR.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";
import { deriveGirContractMetadata } from "../../gir-contract-metadata/host/index.mjs";

export const GIR_CONTRACT_SETS_WASM_PIN = Object.freeze({
  bytes: 536,
  sha256: "ebc7a325a6093c5029dc365b296b0eaa037fcef7ab71d97a16d35f4747cb7c0e",
  imports: 0,
});
const PINS = Object.freeze({
  "src/gir_contract_sets.fungi": "cc7e26b7df85d68c57552835e59dd13308b11fb71dc72bdb533c30206baecfba",
  "wasm/gir_contract_sets.wat": "5a1b67dd7d39ec1c24c55c794f4733e5571e3640ea5271843abc5f2479981076",
  "wasm/gir_contract_sets.wasm": "ebc7a325a6093c5029dc365b296b0eaa037fcef7ab71d97a16d35f4747cb7c0e"
});

function fail(reason, code = "FUNGI-GIR-CONTRACT-SET") {
  const error = new Error("gir-contract-sets: " + reason);
  error.code = code;
  throw error;
}

export function loadGirContractSetsPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch");
    if (name === "wasm/gir_contract_sets.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== GIR_CONTRACT_SETS_WASM_PIN.bytes) fail("artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) fail("WASM imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

function checkRecord(value) {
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

function list(value) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || isProxy(value) || Object.getPrototypeOf(value) !== Array.prototype) fail("invalid list");
  const length = Object.getOwnPropertyDescriptor(value, "length").value;
  if (length > 65536) fail("list limit exceeded");
  const out = [];
  for (let i = 0; i < length; i++) {
    const d = Object.getOwnPropertyDescriptor(value, String(i));
    if (!d || !("value" in d)) fail("invalid list entry");
    out.push(d.value);
  }
  return out;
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

function references(flowNode) {
  checkRecord(flowNode);
  const refs = [];
  let entries = 0;
  for (const child of list(field(flowNode, "children"))) {
    checkRecord(child);
    if (field(child, "kind") !== "contractDecl") continue;
    for (const entry of list(field(child, "children"))) {
      entries++;
      if (entries > 65536) fail("contract entry limit exceeded");
      checkRecord(entry);
      if (field(entry, "kind") !== "identifier") continue;
      const value = field(entry, "value");
      if (typeof value !== "string") continue;
      if (value === "use" || value.startsWith("use:")) {
        if (list(field(entry, "children")).length !== 0) fail("invalid contract set reference");
        refs.push(value === "use" ? "" : value.slice(4));
        if (refs.length > 64) fail("contract set reference limit exceeded");
      }
    }
  }
  return refs;
}

const META_KEYS = ["hasIntent", "hasPrivacy", "hasAuditRequirements", "hasSensitivityQualifiers", "effectCount"];

function captureMetadata(value) {
  if (value === undefined) return undefined;
  checkRecord(value);
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string" || !META_KEYS.includes(key)) fail("unexpected metadata field");
  }
  const out = {};
  for (const key of META_KEYS) out[key] = field(value, key);
  return out;
}

function sectionCode(entry) {
  checkRecord(entry);
  if (field(entry, "kind") !== "identifier") fail("unsupported contract set section");
  switch (field(entry, "value")) {
    case "rules:block": return 1;
    case "events:block": return 2;
    case "audit:block": return 3;
    case "types:block": return 4;
    default: return fail("unsupported contract set section");
  }
}

function snapshot(node, budget, depth = 0) {
  budget.count++;
  if (budget.count > 4096 || depth > 32) fail("contract set content limit exceeded");
  checkRecord(node);
  const kind = field(node, "kind");
  const value = field(node, "value");
  if (typeof kind !== "string" || kind.length > 128) fail("invalid contract set content");
  if (value !== undefined && (typeof value !== "string" || value.length > 65536)) fail("invalid contract set content");
  if (kind === "contractSetDecl" || (kind === "identifier" && typeof value === "string" && (value === "use" || value.startsWith("use:")))) {
    fail("nested contract sets are forbidden");
  }
  const children = list(field(node, "children")).map(child => snapshot(child, budget, depth + 1));
  return Object.freeze({ kind, ...(value === undefined ? {} : { value }), children: Object.freeze(children) });
}

function contains(program, flowNode) {
  const stack = [program];
  const seen = new Set();
  while (stack.length > 0) {
    const node = stack.pop();
    if (node === flowNode) return true;
    checkRecord(node);
    if (seen.has(node)) fail("repeated or cyclic syntax tree");
    seen.add(node);
    if (seen.size > 65536) fail("syntax tree limit exceeded");
    const children = list(field(node, "children"));
    for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
  }
  return false;
}

function resolve(program, flowNode, refs, base, policy) {
  checkRecord(program);
  if (field(program, "kind") !== "program") fail("program unavailable");
  if (!contains(program, flowNode)) fail("flow is not part of the program");
  const metadata = captureMetadata(base);
  if (metadata === undefined) fail("contract metadata unavailable");
  for (const key of META_KEYS.slice(0, 4)) {
    if (typeof metadata[key] !== "boolean") fail("invalid contract metadata");
  }
  if (!Number.isInteger(metadata.effectCount) || Object.is(metadata.effectCount, -0) ||
      metadata.effectCount < 0 || metadata.effectCount > 65536) fail("invalid contract metadata");

  const declarations = [];
  for (const node of list(field(program, "children"))) {
    checkRecord(node);
    if (field(node, "kind") === "contractSetDecl") {
      declarations.push({ name: field(node, "value"), node });
    }
  }

  let audit = metadata.hasAuditRequirements ? 1 : 0;
  let sensitivity = metadata.hasSensitivityQualifiers ? 1 : 0;
  const budget = { count: 0 };
  const sets = [];
  const seenNames = [];
  for (const name of refs) {
    const found = declarations.filter(d => d.name === name);
    const decision = policy.csResolveK3(validName(name) ? 1 : 0, found.length, seenNames.includes(name) ? 1 : 0);
    if (policy.csExitK3(decision) !== 1) {
      if (validName(name) && found.length === 0) {
        fail("referenced contract set is not declared at program scope", "FUNGI-GOV-011");
      }
      fail("contract set reference denied");
    }
    seenNames.push(name);
    const sections = [];
    for (const entry of list(field(found[0].node, "children"))) {
      const section = sectionCode(entry);
      audit = policy.csMerge(audit, section, 1);
      sensitivity = policy.csMerge(sensitivity, section, 2);
      if ((audit !== 0 && audit !== 1) || (sensitivity !== 0 && sensitivity !== 1)) fail("contract set section denied");
      sections.push(snapshot(entry, budget));
    }
    sets.push(Object.freeze({ name, sections: Object.freeze(sections) }));
  }
  return {
    metadata: Object.freeze({
      hasIntent: metadata.hasIntent,
      hasPrivacy: metadata.hasPrivacy,
      hasAuditRequirements: audit === 1,
      hasSensitivityQualifiers: sensitivity === 1,
      effectCount: metadata.effectCount,
    }),
    sets: Object.freeze(sets),
  };
}

export function createGirContractSetsReader(program) {
  let policy;
  return (flowNode, base) => {
    const refs = references(flowNode);
    if (refs.length === 0) return base;
    if (policy === undefined) policy = loadGirContractSetsPolicy();
    return resolve(program, flowNode, refs, base, policy).metadata;
  };
}

function encoded(value, key) {
  if (value === undefined) return -1;
  if (key === "effectCount") {
    if (!Number.isInteger(value) || Object.is(value, -0) || value < 0 || value > 65536) fail("invalid effect count");
    return value;
  }
  if (value === false) return 0;
  if (value === true) return 1;
  return fail("invalid metadata flag");
}

function result(verdict, reason, extra = {}) {
  const v = verdict === 1 || verdict === 0 || verdict === -1 ? verdict : -1;
  return Object.freeze({ verdict: v, exit: v === 1 ? 1 : -1, reason, runtimeGuard: "retain", ...extra });
}

// Verify both GIR versions against the program. This does not authorize execution.
export function verifyGirContractSets(input) {
  try {
    checkRecord(input);
    const keys = ["program", "flowNode", "contract", "upgradedContract"];
    for (const key of Reflect.ownKeys(input)) {
      if (typeof key !== "string" || !keys.includes(key)) fail("unexpected input field");
    }
    const program = field(input, "program");
    const flowNode = field(input, "flowNode");
    const contract = captureMetadata(field(input, "contract"));
    const upgraded = captureMetadata(field(input, "upgradedContract"));
    const policy = loadGirContractSetsPolicy();
    const refs = references(flowNode);
    const base = deriveGirContractMetadata(flowNode);
    if (base === undefined) return result(0, "contract-unavailable");
    if (refs.length === 0) return result(0, "contract-set-reference-unavailable");
    const resolved = resolve(program, flowNode, refs, base, policy);
    let verdict = 1;
    for (const actual of [contract, upgraded]) {
      if (actual === undefined) {
        verdict = policy.csAndK3(verdict, 0);
        continue;
      }
      for (const key of META_KEYS) {
        const expected = encoded(resolved.metadata[key], key);
        const observed = encoded(actual[key], key);
        verdict = policy.csAndK3(verdict, policy.csFieldK3(expected, observed));
      }
    }
    if (policy.csExitK3(verdict) !== 1) {
      return result(verdict, verdict === 0 ? "metadata-unavailable" : "metadata-mismatch");
    }
    return result(1, "contract-sets-verified", { metadata: resolved.metadata, contractSets: resolved.sets });
  } catch {
    return result(-1, "contract-sets-refused");
  }
}
