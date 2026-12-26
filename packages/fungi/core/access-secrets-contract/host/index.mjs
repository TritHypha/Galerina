// Verified preservation of access and secrets contract.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";

export const ACCESS_SECRETS_CONTRACT_WASM_PIN = Object.freeze({
  bytes: 319,
  sha256: "5f6acb93689afa54026378f41466ca95e4aefd22afa7f54ce98bdedd55a97544",
  imports: 0,
});
const PINS = Object.freeze({
  "src/access_secrets_contract.fungi": "54b3c63549f8abab8fdc7a391207a4fedd1248a32803557d3bb2a1ed3d47b365",
  "wasm/access_secrets_contract.wat": "f233a026efdf7655d3e86b45e7ac9fa6aff67a185e95ef2299eea2f10cc4150e",
  "wasm/access_secrets_contract.wasm": "5f6acb93689afa54026378f41466ca95e4aefd22afa7f54ce98bdedd55a97544"
});

function fail(reason) {
  throw new Error("access-secrets-contract: " + reason);
}

export function loadAccessSecretsContractPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch");
    if (name === "wasm/access_secrets_contract.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== ACCESS_SECRETS_CONTRACT_WASM_PIN.bytes) fail("artifact size mismatch");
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
function word(s) {
  if (typeof s !== "string" || s.length === 0 || s.length > 256) return false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    const letter = (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
    const digit = c >= 48 && c <= 57;
    if (!letter && !(i > 0 && digit)) return false;
  }
  return true;
}
function isPunct(t, value) {
  return t !== undefined && (t.kind === "symbol" || t.kind === "operator") && t.value === value;
}
function isWord(t) {
  return t !== undefined && (t.kind === "identifier" || t.kind === "keyword") && word(t.value);
}
function isString(t) {
  return t !== undefined && t.kind === "string" && t.value.length > 2 && t.value.startsWith('"') && t.value.endsWith('"');
}
function isNumber(t) {
  if (t === undefined || t.kind !== "number" || t.value.length === 0 || t.value.length > 256) return false;
  let dots = 0;
  for (let i = 0; i < t.value.length; i++) {
    const c = t.value.charCodeAt(i);
    if (c === 46) {
      dots++;
      if (dots > 1 || i === 0 || i === t.value.length - 1) return false;
    } else if (c < 48 || c > 57) return false;
  }
  return true;
}

const DIRECTIVES = [
  "purpose", "allow", "deny", "require", "grant",
  "credential", "rotation", "bind",
  "provider", "path", "id", "arn", "region",
  "interval", "strategy", "trigger", "on_rotation_fault",
];

// Mode 1: access. Mode 2: secrets.
export function createAccessSecretsContractReader() {
  let policy;
  const load = () => {
    if (policy === undefined) policy = loadAccessSecretsContractPolicy();
    return policy;
  };
  return (mode, tokens, closed = true) => {
    const p = load();
    try {
      if ((mode !== 1 && mode !== 2) || typeof closed !== "boolean") fail("invalid context");
      const captured = capture(tokens, 2048).map(t => {
        const kind = data(t, "kind");
        const value = data(t, "value");
        if (typeof kind !== "string" || typeof value !== "string") fail("invalid token");
        const location = Object.getOwnPropertyDescriptor(t, "location");
        if (location && !("value" in location)) fail("accessor location");
        const duration = Object.getOwnPropertyDescriptor(t, "duration");
        if (duration && !("value" in duration)) fail("accessor duration");
        return { kind, value, location: location ? location.value : undefined, duration: duration ? duration.value === true : false };
      });
      let chars = 0;
      for (const t of captured) {
        chars += t.value.length;
        if (chars > 16384) fail("access or secrets limit exceeded");
      }
      const ts = captured.filter(t => !["newline", "comment", "docComment", "govComment", "genComment"].includes(t.kind));
      let i = 0;
      const node = (kind, value, location, children) => ({
        kind,
        ...(value === undefined ? {} : { value }),
        ...(location === undefined ? {} : { location }),
        ...(children === undefined ? {} : { children }),
      });
      const expect = value => {
        if (!isPunct(ts[i], value)) fail("expected '" + value + "'");
        i++;
      };
      const directive = context => {
        const t = ts[i];
        let code = 0;
        if (isWord(t)) {
          for (let d = 0; d < DIRECTIVES.length; d++) {
            if (DIRECTIVES[d] === t.value && p.asDirectiveK3(context, d + 1) === 1) code = d + 1;
          }
        }
        if (p.asExitK3(p.asDirectiveK3(context, code)) !== 1) fail("unrecognized directive");
        i++;
        return t;
      };
      const dotted = () => {
        if (!isWord(ts[i])) fail("expected a name");
        let value = ts[i++].value;
        while (isPunct(ts[i], ".")) {
          i++;
          if (!isWord(ts[i])) fail("malformed dotted path");
          value += "." + ts[i++].value;
        }
        return value;
      };
      const type = depth => {
        if (depth > 8 || !isWord(ts[i])) fail("expected a type");
        const base = ts[i++].value;
        if (base === "view" && isPunct(ts[i], "(")) {
          i++;
          const caps = [];
          while (true) {
            if (!isWord(ts[i])) fail("malformed view type");
            caps.push(ts[i++].value);
            if (!isPunct(ts[i], "|")) break;
            i++;
          }
          expect(")");
          return "view:" + caps.join("|");
        }
        let value = base;
        if ((base === "protected" || base === "redacted") && isWord(ts[i])) value += " " + ts[i++].value;
        if (isPunct(ts[i], "<")) {
          i++;
          const args = [];
          while (true) {
            args.push(type(depth + 1));
            if (!isPunct(ts[i], ",")) break;
            i++;
          }
          expect(">");
          value += "<" + args.join(",") + ">";
        }
        return value;
      };

      const children = [];
      if (mode === 1) {
        while (i < ts.length) {
          const d = directive(1);
          if (d.value === "purpose") {
            const v = ts[i++];
            if (!isString(v) && !isWord(v)) fail("purpose requires a value");
            children.push(node("identifier", "purpose:" + (isString(v) ? v.value.slice(1, -1) : v.value), d.location));
          } else if (d.value === "allow" || d.value === "deny") {
            const t = type(0);
            let action = "";
            if (d.value === "allow" && isWord(ts[i]) && ts[i].value === "to") {
              i++;
              if (!isString(ts[i])) fail("allow action requires a non-empty string");
              action = " to " + ts[i++].value.slice(1, -1);
            }
            children.push(node("typeRef", d.value + ":" + t + action, d.location));
          } else if (d.value === "require") {
            children.push(node("effectRef", dotted(), d.location));
          } else if (d.value === "grant") {
            children.push(node("identifier", "grant:" + dotted(), d.location));
          }
        }
      } else {
        const names = [];
        let rotations = 0;
        while (i < ts.length) {
          const d = directive(2);
          if (d.value === "bind") {
            const v = ts[i++];
            if (!isString(v)) fail("bind requires a non-empty secret name");
            const binding = "bind:" + v.value;
            if (names.includes(binding)) fail("duplicate secret binding");
            names.push(binding);
            children.push(node("identifier", binding, d.location));
            continue;
          }
          let name;
          if (d.value === "credential") {
            if (!isWord(ts[i])) fail("credential requires a name");
            name = ts[i++].value;
            if (names.includes("credential:" + name)) fail("duplicate credential");
            names.push("credential:" + name);
          } else {
            rotations++;
            if (rotations > 1) fail("duplicate rotation block");
          }
          expect("{");
          const context = d.value === "credential" ? 3 : 4;
          const fields = [];
          const seen = [];
          while (i < ts.length && !isPunct(ts[i], "}")) {
            const f = directive(context);
            if (seen.includes(f.value)) fail("duplicate " + d.value + " field");
            seen.push(f.value);
            const v = ts[i++];
            let value;
            if (f.value === "interval" && isNumber(v)) {
              value = v.value;
              if (ts[i] !== undefined && ts[i].kind === "identifier" && ts[i].duration) value += ts[i++].value;
            } else if (isWord(v) || isString(v)) {
              value = v.value;
            } else {
              fail("missing or malformed " + d.value + " field value");
            }
            fields.push(node("identifier", f.value + ":" + value, f.location));
          }
          expect("}");
          if (d.value === "credential") {
            if (!seen.includes("provider")) fail("credential requires a provider");
            children.push(node("credentialDecl", name, d.location, fields));
          } else {
            children.push(node("rotationDecl", undefined, d.location, fields));
          }
        }
      }
      const verdict = p.asFinishK3(1, closed ? 1 : 0);
      if (p.asExitK3(verdict) !== 1) fail("incomplete access or secrets block");
      return Object.freeze({ verdict: 1, exit: 1, entries: children });
    } catch (error) {
      return Object.freeze({ verdict: -1, exit: -1, entries: [], reason: error instanceof Error ? error.message : "invalid access or secrets content" });
    }
  };
}
