// Verified normalization of contract requirement tokens.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";

export const CONTRACT_REQUIREMENTS_WASM_PIN = Object.freeze({
  bytes: 469,
  sha256: "925dd72186cee8b4a68929541b7ebd41d4ff5d6904407a1cbc4ff7d15c6c1add",
  imports: 0,
});
const PINS = Object.freeze({
  "src/contract_requirements.fungi": "221c311e3217a4a01b40560e7edc400648fb7b16ea5f009ca3359b88541c4eb3",
  "wasm/contract_requirements.wat": "3752b91dc0d7d2f818de7b9472512776c10c1a12b8c4e25352d251fdacbdf8d6",
  "wasm/contract_requirements.wasm": "925dd72186cee8b4a68929541b7ebd41d4ff5d6904407a1cbc4ff7d15c6c1add"
});

function fail(reason) {
  throw new Error("contract-requirements: " + reason);
}

export function loadContractRequirementsPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch");
    if (name === "wasm/contract_requirements.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== CONTRACT_REQUIREMENTS_WASM_PIN.bytes) fail("artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) fail("WASM imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

function data(object, key) {
  if (object === null || typeof object !== "object" || isProxy(object)) fail("invalid input");
  const d = Object.getOwnPropertyDescriptor(object, key);
  if (!d || !("value" in d)) fail("invalid input field");
  return d.value;
}

function result(verdict, value) {
  if (verdict === 1) return Object.freeze({ verdict: 1, exit: 1, value: "require:" + value, runtimeGuard: "retain" });
  return Object.freeze({ verdict: verdict === 0 ? 0 : -1, exit: -1, runtimeGuard: "retain" });
}

function normalize(tokens, policy) {
  try {
    if (!Array.isArray(tokens) || isProxy(tokens) || Object.getPrototypeOf(tokens) !== Array.prototype) fail("invalid tokens");
    const length = data(tokens, "length");
    if (length > 256 || Reflect.ownKeys(tokens).length !== length + 1) fail("invalid token list");
    let state = 0;
    let value = "";
    for (let i = 0; i < length; i++) {
      const token = data(tokens, String(i));
      const kind = data(token, "kind");
      const text = data(token, "value");
      if (typeof kind !== "string" || typeof text !== "string") fail("invalid token");
      let code = 0;
      if (kind === "identifier" || kind === "keyword") {
        if (text.length === 0 || text.length > 1024) fail("invalid word");
        for (let j = 0; j < text.length; j++) {
          if (policy.crExitK3(policy.crCharK3(text.charCodeAt(j), j === 0 ? 1 : 0)) !== 1) fail("invalid word");
        }
        code = text === "require" ? 3 : 1;
      } else if (kind === "symbol" && text === ".") {
        code = 2;
      }
      state = policy.crStep(state, code);
      if (state < 1 || state > 3) fail("malformed requirement");
      if (code !== 2) value += (value.length === 0 ? "" : ".") + text;
      if (value.length > 1024) fail("requirement limit exceeded");
    }
    const verdict = policy.crFinishK3(state, length, value.length);
    return result(policy.crExitK3(verdict) === 1 ? 1 : verdict === 0 ? 0 : -1, value);
  } catch {
    return result(-1, "");
  }
}

export function createContractRequirementReader() {
  let policy;
  return tokens => {
    if (policy === undefined) policy = loadContractRequirementsPolicy();
    return normalize(tokens, policy);
  };
}

export function normalizeContractRequirement(tokens) {
  return createContractRequirementReader()(tokens);
}
