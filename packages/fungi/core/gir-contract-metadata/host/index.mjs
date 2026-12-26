// Verified derivation of GIR contract metadata. No dependency on the compiler, to avoid import cycles.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";
import { createRequestParameterRestrictionReader } from "../../request-parameters/host/index.mjs";

export const GIR_CONTRACT_METADATA_WASM_PIN = Object.freeze({
  bytes: 1097,
  sha256: "8a6e69b97facd6b82d8629a1f3df13d11ffcbabf005750ae2aaec018797bf31e",
  imports: 0,
});
const PINS = Object.freeze({
  "src/gir_contract_metadata.fungi": "311ef5e8972622d0f9a58497fc9ac4f41b668c043f13967659b978c35470677e",
  "wasm/gir_contract_metadata.wat": "3c839e4e0d9c52c469e6fa29dc4bd1ea1808389b63373291667bf6d798485bec",
  "wasm/gir_contract_metadata.wasm": "8a6e69b97facd6b82d8629a1f3df13d11ffcbabf005750ae2aaec018797bf31e"
});

function fail(reason) {
  throw new Error("gir-contract-metadata: " + reason);
}

export function loadGirContractMetadataPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch");
    if (name === "wasm/gir_contract_metadata.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== GIR_CONTRACT_METADATA_WASM_PIN.bytes) fail("artifact size mismatch");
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

function categoryOf(name) {
  switch (name) {
    case "intent": return 1;
    case "privacy": return 2;
    case "audit": return 3;
    case "sensitivity": return 4;
    case "limits": return 4;
    case "effects": return 5;
    default: return 0;
  }
}

function classify(entry) {
  checkRecord(entry);
  const kind = field(entry, "kind");
  if (typeof kind !== "string") fail("invalid contract entry");
  if (kind === "intentDecl") return { representation: 4, category: 1 };
  if (kind === "secretsBlock") return { representation: 5, category: 2 };
  if (kind !== "contractSetDecl" && kind !== "identifier") return { representation: 0, category: 0 };
  const value = field(entry, "value");
  if (typeof value !== "string") {
    if (kind === "contractSetDecl") fail("invalid contract entry");
    return { representation: 0, category: 0 };
  }
  if (kind === "contractSetDecl") return { representation: 1, category: categoryOf(value) };
  const colon = value.indexOf(":");
  if (colon < 0) return { representation: 0, category: 0 };
  const category = categoryOf(value.slice(0, colon));
  if (category === 0) return { representation: 0, category: 0 };
  const suffix = value.slice(colon + 1);
  if (suffix === "block") return { representation: 2, category };
  if (suffix === "" || category === 2) return { representation: 3, category };
  return { representation: 0, category: 0 };
}

function data(value) {
  if (!Number.isInteger(value) || value < 0) fail("contract metadata denied");
  return value;
}

export function createGirContractMetadataReader() {
  let policy;
  return flowNode => {
    checkRecord(flowNode);
    const children = list(field(flowNode, "children"));
    let hasContract = false;
    for (const child of children) {
      checkRecord(child);
      if (field(child, "kind") === "contractDecl") hasContract = true;
    }
    if (!hasContract) return undefined;
    if (policy === undefined) policy = loadGirContractMetadataPolicy();
    return deriveGirContractMetadata(flowNode, policy);
  };
}

export function deriveGirContractMetadata(flowNode, suppliedPolicy) {
  checkRecord(flowNode);
  const contracts = [];
  for (const child of list(field(flowNode, "children"))) {
    checkRecord(child);
    if (field(child, "kind") === "contractDecl") contracts.push(child);
  }
  if (contracts.length === 0) return undefined;
  const policy = suppliedPolicy ?? loadGirContractMetadataPolicy();
  const readRestrictions = createRequestParameterRestrictionReader();
  const flags = [0, 0, 0, 0];
  let effectCount = 0;
  let entries = 0;
  for (const contract of contracts) {
    for (const entry of list(field(contract, "children"))) {
      entries++;
      if (entries > 65536) fail("contract entry limit exceeded");
      const { representation, category } = classify(entry);
      for (let i = 0; i < flags.length; i++) {
        flags[i] = data(policy.cmMerge(flags[i], representation, category, i + 1));
      }
      const isEffects = data(policy.cmEntry(representation, category, 5));
      const count = isEffects === 1 ? list(field(entry, "children")).length : 0;
      effectCount = data(policy.cmEffectCount(effectCount, representation, category, count));
    }
    const restriction = readRestrictions(contract);
    if (restriction >= 1) flags[3] = 1;
    if (restriction === 2) flags[1] = 1;
  }
  return {
    hasIntent: flags[0] === 1,
    hasPrivacy: flags[1] === 1,
    hasAuditRequirements: flags[2] === 1,
    hasSensitivityQualifiers: flags[3] === 1,
    effectCount,
  };
}

const META_KEYS = ["hasIntent", "hasPrivacy", "hasAuditRequirements", "hasSensitivityQualifiers", "effectCount"];

function captureMetadata(value) {
  if (value === undefined) return undefined;
  checkRecord(value);
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string" || !META_KEYS.includes(key)) fail("unexpected metadata field");
  }
  const out = Object.create(null);
  for (const key of META_KEYS) out[key] = field(value, key);
  return out;
}

function encoded(value) {
  if (value === undefined) return 2;
  if (value === false) return 0;
  if (value === true) return 1;
  return -1;
}

function result(verdict, reason, extra = {}) {
  const v = verdict === 1 || verdict === 0 || verdict === -1 ? verdict : -1;
  return Object.freeze({ verdict: v, exit: v === 1 ? 1 : -1, reason, runtimeGuard: "retain", ...extra });
}

// Verify metadata in both GIR versions against the compiler syntax tree.
// This verifies consistency only; it does not authorize execution or deployment.
export function verifyGirContractMetadata(input) {
  try {
    checkRecord(input);
    const keys = ["flowNode", "contract", "upgradedContract"];
    for (const key of Reflect.ownKeys(input)) {
      if (typeof key !== "string" || !keys.includes(key)) fail("unexpected input field");
    }
    const flowNode = field(input, "flowNode");
    const contract = captureMetadata(field(input, "contract"));
    const upgraded = captureMetadata(field(input, "upgradedContract"));
    const policy = loadGirContractMetadataPolicy();
    const expected = deriveGirContractMetadata(flowNode, policy);
    if (expected === undefined) return result(0, "contract-unavailable");
    let verdict = 1;
    for (const actual of [contract, upgraded]) {
      if (actual === undefined) {
        verdict = policy.cmAndK3(verdict, 0);
        continue;
      }
      for (let i = 0; i < 4; i++) {
        const key = META_KEYS[i];
        verdict = policy.cmAndK3(verdict, policy.cmFieldK3(encoded(expected[key]), encoded(actual[key])));
      }
      const count = actual.effectCount;
      const countVerdict = count === undefined ? 0 :
        (Number.isInteger(count) && !Object.is(count, -0) ? policy.cmCountK3(expected.effectCount, count) : -1);
      verdict = policy.cmAndK3(verdict, countVerdict);
    }
    if (policy.cmExitK3(verdict) !== 1) return result(verdict, verdict === 0 ? "metadata-unavailable" : "metadata-mismatch");
    const publicVerdict = policy.cmPublicK3(
      encoded(expected.hasPrivacy),
      encoded(expected.hasAuditRequirements),
      encoded(expected.hasSensitivityQualifiers),
      expected.effectCount,
    );
    return result(1, "metadata-verified", { metadata: Object.freeze({ ...expected }), publicVerdict });
  } catch {
    return result(-1, "metadata-refused");
  }
}
