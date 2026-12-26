// Verified parsing of response and error contract declarations.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";

export const RESPONSE_CONTRACT_WASM_PIN = Object.freeze({
  bytes: 594,
  sha256: "66fe2fc5de78e0b026c636e9875c8e9045d650b7305542de066f4482f4b8ec10",
  imports: 0,
});
const PINS = Object.freeze({
  "src/response_contract.fungi": "17e6e66b224e0b4b7377a63db82d5254e62de8511fb8469155a433e058bd6876",
  "wasm/response_contract.wat": "77e1a28fbdd9c4e8ade6c048e65511345f7825b8dd604938d799708a946a6bbf",
  "wasm/response_contract.wasm": "66fe2fc5de78e0b026c636e9875c8e9045d650b7305542de066f4482f4b8ec10"
});

function fail(reason) {
  throw new Error("response-contract: " + reason);
}

export function loadResponseContractPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch");
    if (name === "wasm/response_contract.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== RESPONSE_CONTRACT_WASM_PIN.bytes) fail("artifact size mismatch");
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

function capture(array, limit) {
  if (!Array.isArray(array) || isProxy(array) || Object.getPrototypeOf(array) !== Array.prototype) fail("invalid list");
  const length = data(array, "length");
  if (length > limit || Reflect.ownKeys(array).length !== length + 1) fail("invalid list");
  const out = [];
  for (let i = 0; i < length; i++) out.push(data(array, String(i)));
  return out;
}

function denied(verdict = -1) {
  return Object.freeze({ verdict: verdict === 0 ? 0 : -1, exit: -1, runtimeGuard: "retain" });
}

function isSecurityLabel(value) {
  return value === "safe" || value === "unsafe" || value === "tainted" ||
    value === "protected" || value === "redacted" || value === "secret";
}

// mode: 1 = braced list, 2 = single inline return type.
export function createResponseContractReader() {
  let policy;
  const load = () => {
    if (policy === undefined) policy = loadResponseContractPolicy();
    return policy;
  };
  const read = (directive, section, tokens, mode = 1, opposite = []) => {
    const p = load();
    try {
      const d = directive === "returns" ? 1 : directive === "exposes" ? 2 : directive === "denies" ? 3 : 0;
      const s = section === "response" ? 1 : section === "errors" ? 2 : 0;
      if (p.rcExitK3(p.rcContextK3(d, s)) !== 1) fail("unsupported section");
      if (mode === 2 && directive !== "returns") fail("unsupported inline declaration");
      const captured = capture(tokens, 1024);
      const others = capture(opposite, 65536);
      const entries = [];
      let state = 0;
      let chars = 0;
      let lineBreak = false;
      for (const token of captured) {
        const kind = data(token, "kind");
        const value = data(token, "value");
        if (typeof kind !== "string" || typeof value !== "string") fail("invalid token");
        if (kind === "newline") {
          lineBreak = true;
          continue;
        }
        chars += value.length;
        if (chars > 8192) fail("response contract limit exceeded");
        let code = 0;
        if (kind === "identifier" || kind === "keyword") {
          if (value.length === 0 || value.length > 256) fail("invalid word");
          for (let j = 0; j < value.length; j++) {
            if (p.rcExitK3(p.rcCharK3(value.charCodeAt(j), j === 0 ? 1 : 0)) !== 1) fail("invalid word");
          }
          code = 1;
        } else if (kind === "symbol" || kind === "operator") {
          if (value === ".") code = 2;
          else if (value === ",") code = 3;
        }
        const previous = state;
        if (lineBreak && (code === 2 || previous === 2)) fail("dotted path split across lines");
        lineBreak = false;
        state = p.rcStep(state, code, mode);
        if (state < 1) fail("malformed response declaration");
        if (code === 1) {
          if (previous === 2) entries[entries.length - 1].name += "." + value;
          else {
            const location = Object.getOwnPropertyDescriptor(token, "location");
            if (location && !("value" in location)) fail("accessor location");
            entries.push({ name: value, location: location ? location.value : undefined });
          }
        }
      }
      const verdict = p.rcFinishK3(state, mode);
      if (p.rcExitK3(verdict) !== 1) return denied(verdict);
      for (const entry of entries) {
        // A label must not be recorded as a separate returned type.
        if (directive === "returns" && isSecurityLabel(entry.name.split(".")[0])) fail("unsupported labeled return type");
        if (directive === "exposes" || directive === "denies") {
          let conflict = 0;
          for (const other of others) {
            if (typeof other !== "string") fail("invalid opposite field");
            if (other === entry.name || other.startsWith(entry.name + ".") || entry.name.startsWith(other + ".")) conflict = 1;
          }
          if (p.rcExitK3(p.rcConflictK3(conflict)) !== 1) fail("field is both exposed and denied");
        }
      }
      return Object.freeze({
        verdict: 1,
        exit: 1,
        runtimeGuard: "retain",
        entries: entries.map(e => ({
          kind: "identifier",
          value: directive + ":" + e.name,
          ...(e.location === undefined ? {} : { location: e.location }),
        })),
      });
    } catch {
      return denied(-1);
    }
  };
  read.conflicts = (exposed, denied) => {
    const p = load();
    try {
      const left = capture(exposed, 65536);
      const right = capture(denied, 65536);
      let conflict = 0;
      for (const a of left) {
        if (typeof a !== "string") fail("invalid exposed field");
        for (const b of right) {
          if (typeof b !== "string") fail("invalid denied field");
          if (a === b || a.startsWith(b + ".") || b.startsWith(a + ".")) conflict = 1;
        }
      }
      return p.rcExitK3(p.rcConflictK3(conflict));
    } catch {
      return -1;
    }
  };
  return read;
}
