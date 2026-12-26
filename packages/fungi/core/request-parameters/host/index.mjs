// Verified parsing of typed request parameters.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";

export const REQUEST_PARAMETERS_WASM_PIN = Object.freeze({
  bytes: 777,
  sha256: "9a3eeaa608894048dc5b198e53652ce246e2d686c437408b2b1b5a36c08ffe56",
  imports: 0,
});
const PINS = Object.freeze({
  "src/request_parameters.fungi": "890d658c992347f2b529deda6c1f0f5b0b1f0f03a6c9bb87d85add67b058bea2",
  "wasm/request_parameters.wat": "0879cb97764517798ffd1ce684072e701ad7c43459bef7194e6cf868d60ccf61",
  "wasm/request_parameters.wasm": "9a3eeaa608894048dc5b198e53652ce246e2d686c437408b2b1b5a36c08ffe56"
});

function fail(reason) {
  throw new Error("request-parameters: " + reason);
}

export function loadRequestParametersPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch");
    if (name === "wasm/request_parameters.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== REQUEST_PARAMETERS_WASM_PIN.bytes) fail("artifact size mismatch");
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

function labelCode(label) {
  switch (label) {
    case "safe": return 1;
    case "unsafe": return 2;
    case "tainted": return 3;
    case "protected": return 4;
    case "redacted": return 5;
    case "secret": return 6;
    default: return 0;
  }
}

function denied(verdict = -1) {
  return Object.freeze({ verdict: verdict === 0 ? 0 : -1, exit: -1, runtimeGuard: "retain" });
}

function parse(tokens, duplicates, policy) {
  try {
    if (!Array.isArray(tokens) || isProxy(tokens) || Object.getPrototypeOf(tokens) !== Array.prototype) fail("invalid tokens");
    const length = data(tokens, "length");
    if (length > 128 || Reflect.ownKeys(tokens).length !== length + 1) fail("invalid token list");
    const captured = [];
    let chars = 0;
    for (let i = 0; i < length; i++) {
      const token = data(tokens, String(i));
      const kind = data(token, "kind");
      const value = data(token, "value");
      if (typeof kind !== "string" || typeof value !== "string") fail("invalid token");
      chars += value.length;
      if (chars > 1024) fail("request parameter limit exceeded");
      captured.push({ kind, value });
    }
    let state = 0;
    let depth = 0;
    let restriction = 0;
    for (let i = 0; i < captured.length; i++) {
      const { kind, value } = captured[i];
      let code = 0;
      if (kind === "identifier" || (kind === "keyword" && i > 0)) {
        if (value.length === 0) fail("empty word");
        for (let j = 0; j < value.length; j++) {
          if (policy.rpExitK3(policy.rpCharK3(value.charCodeAt(j), j === 0 ? 1 : 0)) !== 1) fail("invalid word");
        }
        const label = labelCode(value);
        code = i > 0 && state !== 5 && label !== 0 ? 3 : 1;
        if (code === 3) {
          const r = policy.rpRestriction(label);
          if (r < 0 || r > 2) fail("invalid security label");
          if (r > restriction) restriction = r;
        }
      } else if (kind === "symbol" || kind === "operator") {
        if (value === ":") code = 2;
        else if (value === ".") code = 4;
        else if (value === "<") code = 5;
        else if (value === ">") code = 6;
        else if (value === ",") code = 7;
      }
      state = policy.rpStep(state, code, depth);
      if (state < 1) fail("malformed request parameter");
      if (code === 5) depth++;
      if (code === 6) depth--;
    }
    const name = captured.length > 0 ? captured[0].value : "";
    const duplicate = duplicates.includes(name) ? 1 : 0;
    const verdict = policy.rpFinishK3(state, depth, duplicate);
    if (policy.rpExitK3(verdict) !== 1) return denied(verdict);

    let pos = 2;
    function type() {
      let label;
      if (labelCode(captured[pos].value) !== 0) label = captured[pos++].value;
      let typeName = captured[pos++].value;
      while (pos < captured.length && captured[pos].value === ".") {
        pos++;
        typeName += "." + captured[pos++].value;
      }
      const args = [];
      let generic = false;
      if (pos < captured.length && captured[pos].value === "<") {
        generic = true;
        pos++;
        args.push(type());
        while (pos < captured.length && captured[pos].value === ",") {
          pos++;
          args.push(type());
        }
        if (pos >= captured.length || captured[pos].value !== ">") fail("unclosed generic type");
        pos++;
      }
      const text = (label === undefined ? "" : label + " ") + typeName + (generic ? "<" + args.map(a => a.text).join(", ") + ">" : "");
      const structure = {
        kind: "type",
        name: typeName,
        generic,
        args: args.map(a => a.structure),
        ...(label === undefined ? {} : { securityLabel: label }),
      };
      return { text, structure, label };
    }
    const parsed = type();
    if (pos !== captured.length) fail("unexpected request parameter content");
    return Object.freeze({
      verdict: 1,
      exit: 1,
      runtimeGuard: "retain",
      parameter: {
        kind: "requestParamDecl",
        value: name + ": " + parsed.text,
        name,
        ...(parsed.label === undefined ? {} : { securityLabel: parsed.label }),
        restriction,
        children: [{ kind: "typeRef", value: parsed.text, typeStructure: parsed.structure }],
      },
    });
  } catch {
    return denied(-1);
  }
}

export function createRequestParameterReader() {
  let policy;
  return (tokens, duplicates = []) => {
    if (policy === undefined) policy = loadRequestParametersPolicy();
    if (!Array.isArray(duplicates) || isProxy(duplicates)) return denied(-1);
    return parse(tokens, duplicates, policy);
  };
}

// Derive conservative restrictions from stored request parameter declarations.
export function createRequestParameterRestrictionReader() {
  let policy;
  return contract => {
    let restriction = 0;
    const list = value => {
      if (value === undefined || value === null) return [];
      if (!Array.isArray(value) || isProxy(value)) fail("invalid contract list");
      const out = [];
      const length = data(value, "length");
      if (length > 65536) fail("contract list limit exceeded");
      for (let i = 0; i < length; i++) out.push(data(value, String(i)));
      return out;
    };
    const optional = (object, key) => {
      if (object === null || typeof object !== "object" || isProxy(object)) fail("invalid contract node");
      const d = Object.getOwnPropertyDescriptor(object, key);
      if (d === undefined) {
        if (key in object) fail("inherited contract field");
        return undefined;
      }
      if (!("value" in d)) fail("accessor field");
      return d.value;
    };
    for (const entry of list(optional(contract, "children"))) {
      if (optional(entry, "kind") !== "identifier" || optional(entry, "value") !== "request:block") continue;
      for (const section of list(optional(entry, "children"))) {
        if (optional(section, "kind") !== "identifier" || optional(section, "value") !== "params:block") continue;
        for (const param of list(optional(section, "children"))) {
          if (optional(param, "kind") !== "requestParamDecl") continue;
          const r = optional(param, "restriction");
          if (!Number.isInteger(r) || r < 0 || r > 2) fail("invalid request parameter restriction");
          if (policy === undefined) policy = loadRequestParametersPolicy();
          // Recompute from the stored type structure; do not trust a weaker stored summary.
          const children = list(optional(param, "children"));
          if (children.length !== 1) fail("invalid request parameter type");
          let actual = 0;
          const stack = [optional(children[0], "typeStructure")];
          let count = 0;
          while (stack.length > 0) {
            const t = stack.pop();
            count++;
            if (count > 128) fail("request parameter type limit exceeded");
            const label = optional(t, "securityLabel");
            const code = label === undefined ? 0 : labelCode(label);
            if (label !== undefined && code === 0) fail("invalid security label");
            const v = policy.rpRestriction(code);
            if (v < 0 || v > 2) fail("invalid security label");
            if (v > actual) actual = v;
            for (const arg of list(optional(t, "args"))) stack.push(arg);
          }
          const top = optional(param, "securityLabel");
          const first = optional(children[0], "typeStructure");
          if (top !== optional(first, "securityLabel") || r !== actual) fail("request parameter restriction mismatch");
          if (actual > restriction) restriction = actual;
        }
      }
    }
    return restriction;
  };
}
