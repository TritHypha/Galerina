// Verified type aliases and assumption declarations.
import fs from "node:fs";
import { createHash } from "node:crypto";

export const TYPE_ASSUMPTION_INTEGRITY_WASM_PIN = Object.freeze({
  bytes: 152,
  sha256: "878beed07bc621012a66bdc2b14abf31d950a26e731cbfe2f74be0afac204bd1",
  imports: 0,
});
const PINS = Object.freeze({
  "src/type_assumption_integrity.fungi": "9f6c04ef40710fde4d48cd0b902fb1c171a561cb19f37d19676a778f8a44df12",
  "wasm/type_assumption_integrity.wat": "1bdff18ca26c0a3bb7dc6a129d0eaf1c86f3dc34e0b9475837770e474a0f848c",
  "wasm/type_assumption_integrity.wasm": "878beed07bc621012a66bdc2b14abf31d950a26e731cbfe2f74be0afac204bd1"
});

function fail(reason) {
  throw new Error("type-assumption-integrity: " + reason);
}

export function loadTypeAssumptionIntegrityPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch");
    if (name === "wasm/type_assumption_integrity.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== TYPE_ASSUMPTION_INTEGRITY_WASM_PIN.bytes) fail("artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) fail("WASM imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

export function isTypeComment(t) {
  return !!t && ["comment", "docComment", "govComment", "genComment"].includes(t.kind);
}
function word(t) {
  return !!t && (t.kind === "identifier" || t.kind === "keyword") && typeof t.value === "string" && t.value.length > 0;
}
function sym(t, value) {
  return !!t && (t.kind === "symbol" || t.kind === "operator") && t.value === value;
}
function nonemptyString(t) {
  if (!t || t.kind !== "string" || typeof t.value !== "string" || t.value.length < 3) return false;
  const q = t.value[0];
  if ((q !== '"' && q !== "'") || t.value[t.value.length - 1] !== q) return false;
  return t.value.slice(1, -1).trim().length > 0;
}
function dimension(t) {
  if (word(t)) return true;
  if (!t || t.kind !== "number" || typeof t.value !== "string" || t.value.length === 0) return false;
  for (let i = 0; i < t.value.length; i++) {
    const c = t.value.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return Number(t.value) > 0;
}

const T = "type";
const GENERICS = Object.assign(Object.create(null), {
  Option: [T], Result: [T, T], Array: [T], List: [T], Set: [T], Map: [T, T],
  Channel: [T], Vector: [T, "dim"], Matrix: [T, "dim", "dim"], Money: ["tag"],
  Tensor: [T, "shape"], ReadOnlyView: [T], Brand: [T, "tag"], Authority: ["tag"],
  Embedding: ["dim"], Secret: [T], ZipPair: [T, T],
});

// Read one type expression starting at cursor.index. Returns false on malformed input.
function readType(tokens, cursor, depth = 0) {
  if (depth > 64) return false;
  const take = () => tokens[cursor.index++];
  let base = take();
  if (!word(base)) return false;
  if (base.value === "view") {
    if (!sym(take(), "(")) return false;
    const caps = [];
    for (;;) {
      const cap = take();
      if (!word(cap) || caps.includes(cap.value)) return false;
      caps.push(cap.value);
      const next = take();
      if (sym(next, ")")) return true;
      if (!sym(next, "|")) return false;
    }
  }
  if (base.value === "protected" || base.value === "redacted") {
    base = take();
    if (!word(base) || base.value === "protected" || base.value === "redacted" || base.value === "view") return false;
  }
  if (base.value === "enum" || base.value === "record") return false;
  if (!sym(tokens[cursor.index], "<")) return true;
  cursor.index++;
  const roles = GENERICS[base.value];
  let count = 0;
  // Diagnostic-only mode records arity errors and continues checking the remaining syntax.
  if (cursor.arity !== undefined && roles !== undefined && sym(tokens[cursor.index], ">")) {
    cursor.index++;
    cursor.arity.push({ name: base.value, expected: roles.length, actual: 0 });
    return true;
  }
  for (;;) {
    let role = roles === undefined ? T : roles[count];
    if (roles !== undefined && count >= roles.length) {
      if (cursor.arity === undefined) return false;
      const extra = tokens[cursor.index];
      if (extra && extra.kind === "string") role = "tag";
      else if (extra && extra.kind === "number") role = "dim";
      else if (sym(extra, "[")) role = "shape";
      else role = T;
    }
    if (role === T) {
      if (!readType(tokens, cursor, depth + 1)) return false;
    } else if (role === "tag") {
      const t = take();
      if (!word(t) && !nonemptyString(t)) return false;
    } else if (role === "dim") {
      if (!dimension(take())) return false;
    } else if (role === "shape") {
      if (!sym(take(), "[")) return false;
      for (;;) {
        if (!dimension(take())) return false;
        if (sym(tokens[cursor.index], "]")) {
          cursor.index++;
          break;
        }
        if (!sym(take(), ",")) return false;
      }
    }
    count++;
    const next = take();
    if (sym(next, ">")) break;
    if (!sym(next, ",")) return false;
  }
  if (cursor.arity !== undefined && roles !== undefined && count !== roles.length) {
    cursor.arity.push({ name: base.value, expected: roles.length, actual: count });
    return true;
  }
  return roles === undefined || count === roles.length;
}

// Find generic arity errors in an otherwise well-formed type expression.
// This function never admits a declaration.
export function findGenericArityErrors(input) {
  if (!Array.isArray(input) || input.length > 8192) return [];
  const tokens = clean(input);
  const cursor = { index: 0, arity: [] };
  if (!readType(tokens, cursor) || cursor.index !== tokens.length) return [];
  return cursor.arity;
}

export function findRecordFieldArityErrors(input) {
  if (!Array.isArray(input) || input.length > 8192) return [];
  const tokens = clean(input);
  const errors = [];
  for (let i = 0; i < tokens.length; i++) {
    if (!sym(tokens[i], ":")) continue;
    const cursor = { index: i + 1, arity: [] };
    if (readType(tokens, cursor)) errors.push(...cursor.arity);
  }
  return errors;
}

export function isValidTypeExpression(input) {
  if (!Array.isArray(input) || input.length === 0 || input.length > 8192) return false;
  const cursor = { index: 0 };
  return readType(input, cursor) && cursor.index === input.length;
}

function clean(tokens) {
  return tokens.filter(t => t.kind !== "newline" && !isTypeComment(t));
}

function render(tokens) {
  let out = "";
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (i > 0 && (word(t) || t.kind === "string" || t.kind === "number") &&
        (word(tokens[i - 1]) || tokens[i - 1].kind === "string" || tokens[i - 1].kind === "number")) out += " ";
    out += t.value;
  }
  return out;
}

// Parts: 1 type alias, 2 inline enum, 3 inline record, 4 assumption.
export function createTypeAssumptionIntegrityReader() {
  let policy;
  const check = (part, valid, complete) => {
    if (policy === undefined) policy = loadTypeAssumptionIntegrityPolicy();
    return policy.taExitK3(policy.taCheckK3(part, valid === true ? 1 : 0, complete === true ? 1 : 0));
  };
  const boundary = (next, nested) => !!next &&
    (next.kind === "newline" || next.kind === "eof" || (nested === true && next.kind === "symbol" && next.value === "}"));

  return Object.freeze({
    alias(name, input, next, nested) {
      const tokens = clean(input);
      let valid = !!name && name.kind === "identifier" && typeof name.value === "string" && name.value.length > 0;
      if (tokens.length === 0 || input.length > 8192) valid = false;
      const cursor = { index: 0 };
      if (valid && (!readType(tokens, cursor) || cursor.index !== tokens.length)) valid = false;
      return check(1, valid, boundary(next, nested));
    },
    inline(kind, name, input, next, nested, closed, arity = undefined) {
      const tokens = clean(input);
      const members = [];
      const names = [];
      let valid = !!name && name.kind === "identifier" && typeof name.value === "string" && name.value.length > 0;
      if (input.length > 8192) valid = false;
      const cursor = arity === undefined ? { index: 0 } : { index: 0, arity };
      while (valid && cursor.index < tokens.length) {
        let readonly = false;
        let field = tokens[cursor.index++];
        if (kind === "record" && word(field) && field.value === "readonly" && !sym(tokens[cursor.index], ":")) {
          readonly = true;
          field = tokens[cursor.index++];
        }
        if (!word(field) || names.includes(field.value)) {
          valid = false;
          break;
        }
        names.push(field.value);
        if (kind === "enum") {
          members.push({ kind: "enumVariant", value: field.value, token: field });
        } else {
          if (!sym(tokens[cursor.index++], ":")) {
            valid = false;
            break;
          }
          const start = cursor.index;
          if (!readType(tokens, cursor)) {
            valid = false;
            break;
          }
          const fieldTokens = tokens.slice(start, cursor.index);
          const type = render(fieldTokens);
          members.push({
            kind: "paramDecl",
            value: field.value + ": " + type,
            ...(readonly ? { readonly: true } : {}),
            token: field,
          });
        }
        if (sym(tokens[cursor.index], ",")) cursor.index++;
      }
      if (members.length === 0 || (kind === "record" && members.length > 64)) valid = false;
      if (kind !== "enum" && kind !== "record") valid = false;
      const verdict = check(kind === "enum" ? 2 : 3, valid, closed === true && boundary(next, nested));
      return { verdict, members: verdict === 1 ? members : [] };
    },
    assumption(tokens, closed) {
      const ts = clean(tokens);
      let valid = ts.length >= 5 &&
        sym(ts[0], "(") && !!ts[1] && ts[1].kind === "identifier" && word(ts[1]) &&
        sym(ts[2], ",") && nonemptyString(ts[3]) && sym(ts[4], ")");
      if (valid) {
        if (ts.length !== 5) {
          if (!sym(ts[5], "{") || !sym(ts[ts.length - 1], "}")) valid = false;
          for (let i = 6; valid && i < ts.length - 1; i++) {
            if (!word(ts[i]) && !nonemptyString(ts[i])) valid = false;
          }
        }
      }
      return check(4, valid, closed === true);
    },
  });
}

// Preserve module-level aliases without source locations.
export function copyTypeDeclarations(declarations, fromAst = false) {
  const invalid = () => {
    const error = new Error("unsupported or malformed type declaration");
    error.code = "FUNGI-CONTRACT-031";
    throw error;
  };
  if (!Array.isArray(declarations)) return invalid();
  let count = 0;
  const copyNode = (node, depth) => {
    count++;
    if (count > 65536 || depth > 8 || !node || typeof node !== "object" || Array.isArray(node)) return invalid();
    if (!["typeDecl", "typeRef", "enumVariant", "paramDecl"].includes(node.kind)) return invalid();
    if (typeof node.value !== "string" || node.value.length === 0) return invalid();
    const allowed = ["kind", "value", "children", "typeStructure", "readonly", "linear"];
    if (fromAst) allowed.push("location");
    for (const key of Object.keys(node)) if (!allowed.includes(key)) return invalid();
    const out = { kind: node.kind, value: node.value };
    if (node.readonly !== undefined) {
      if (node.readonly !== true || node.kind !== "paramDecl") return invalid();
      out.readonly = true;
    }
    if (node.linear !== undefined) {
      if (node.linear !== true || node.kind !== "typeDecl") return invalid();
      out.linear = true;
    }
    if (node.typeStructure !== undefined) {
      if (node.kind !== "typeRef") return invalid();
      out.typeStructure = copyStructure(node.typeStructure, 0);
    }
    if (node.children !== undefined) {
      if (!Array.isArray(node.children)) return invalid();
      out.children = node.children.map(child => copyNode(child, depth + 1));
    }
    if (node.kind === "typeDecl") {
      if (depth !== 0) return invalid();
      if (node.linear === true) {
        if (node.children !== undefined) return invalid();
      } else if (!node.children || node.children.length !== 1 || node.children[0]?.kind !== "typeRef") return invalid();
    } else if (depth === 0) return invalid();
    return out;
  };
  const copyStructure = (s, depth) => {
    count++;
    if (count > 65536 || depth > 64 || !s || typeof s !== "object" || Array.isArray(s)) return invalid();
    if (s.kind === "payload" || s.kind === "invalid") {
      if (Object.keys(s).some(k => k !== "kind")) return invalid();
      return { kind: s.kind };
    }
    if (s.kind !== "type" || typeof s.name !== "string" || typeof s.generic !== "boolean" || !Array.isArray(s.args)) return invalid();
    if (Object.keys(s).some(k => !["kind", "name", "generic", "args"].includes(k))) return invalid();
    return { kind: "type", name: s.name, generic: s.generic, args: s.args.map(a => copyStructure(a, depth + 1)) };
  };
  return declarations.map(d => copyNode(d, 0));
}
