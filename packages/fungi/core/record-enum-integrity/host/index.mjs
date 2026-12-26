// Verified standalone record and enum declarations.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { lex } from "../../core-compiler/host/lexer.mjs";
import {
  createTypeAssumptionIntegrityReader, copyTypeDeclarations,
  findGenericArityErrors, findRecordFieldArityErrors, isValidTypeExpression, isTypeComment,
} from "../../type-assumption-integrity/host/index.mjs";

export const RECORD_ENUM_INTEGRITY_WASM_PIN = Object.freeze({
  bytes: 152,
  sha256: "55f23d9ff61430ffdfb9a603f55f7130f4344da5319f81bfcc660f9559bc60ac",
  imports: 0,
});
const PINS = Object.freeze({
  "src/record_enum_integrity.fungi": "2a6df13027199e57bfab85e33a36b0965d3eef7ef72f0891913a02c926a4104b",
  "wasm/record_enum_integrity.wat": "1b324c3010049572a1c722c2fd0fd7c78b92a2fa7fa387287037d3e5ef2f4236",
  "wasm/record_enum_integrity.wasm": "55f23d9ff61430ffdfb9a603f55f7130f4344da5319f81bfcc660f9559bc60ac"
});

function fail(reason) {
  throw new Error("record-enum-integrity: " + reason);
}

export function loadRecordEnumIntegrityPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch");
    if (name === "wasm/record_enum_integrity.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== RECORD_ENUM_INTEGRITY_WASM_PIN.bytes) fail("artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) fail("WASM imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

let policy;
function check(part, valid, complete) {
  if (policy === undefined) policy = loadRecordEnumIntegrityPolicy();
  return policy.reExitK3(policy.reCheckK3(part, valid === true ? 1 : 0, complete === true ? 1 : 0));
}

function identifier(value) {
  if (typeof value !== "string" || value.length === 0) return false;
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    const letter = (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
    const digit = c >= 48 && c <= 57;
    if (!letter && !(i > 0 && digit) && c < 128) return false;
    if (c >= 128 && value[i].trim() === "") return false;
  }
  return true;
}

function storedTypeTokens(type) {
  let source = type;
  if (type.startsWith("view:")) source = "view(" + type.slice(5) + ")";
  const result = lex(source, "gir");
  if (!result || !Array.isArray(result.tokens) || (result.diagnostics ?? []).length > 0) return undefined;
  return result.tokens.filter(t => t.kind !== "eof");
}

export function createRecordEnumIntegrityReader() {
  const types = createTypeAssumptionIntegrityReader();
  return Object.freeze({
    declaration(kind, name, body, next, closed) {
      const part = kind === "record" ? 1 : kind === "enum" ? 2 : 0;
      const eof = { kind: "eof" };
      const parsed = types.inline(kind, name, body, eof, false, closed);
      const complete = closed === true && !!next && (next.kind === "newline" || next.kind === "eof");
      const arity = [];
      let onlyArity = false;
      if (parsed.verdict !== 1 && kind === "record") {
        const diagnostic = types.inline(kind, name, body, next, false, closed, arity);
        onlyArity = diagnostic.verdict === 1 && arity.length > 0;
      }
      const verdict = check(part, parsed.verdict === 1, complete);
      return { verdict, members: verdict === 1 ? parsed.members : [], arity, onlyArity };
    },
  });
}

function copyRecordEnum(node, fromAst) {
  const invalid = () => {
    const error = new Error("unsupported or malformed record or enum declaration");
    error.code = "FUNGI-CONTRACT-032";
    throw error;
  };
  const plain = o => !!o && typeof o === "object" && !Array.isArray(o);
  const keys = (o, allowed) => Object.keys(o).every(k => allowed.includes(k) || (fromAst && k === "location"));
  if (!plain(node) || !["recordDecl", "enumDecl"].includes(node.kind)) return invalid();
  if (!keys(node, ["kind", "value", "children"]) || !identifier(node.value) || !Array.isArray(node.children)) return invalid();
  const record = node.kind === "recordDecl";
  if (node.children.length === 0 || (record && node.children.length > 64)) return invalid();
  const names = [];
  const children = [];
  for (const child of node.children) {
    if (!plain(child) || typeof child.value !== "string") return invalid();
    let name;
    if (record) {
      if (child.kind !== "paramDecl" || !keys(child, ["kind", "value", "readonly"])) return invalid();
      const split = child.value.indexOf(": ");
      if (split < 1) return invalid();
      name = child.value.slice(0, split);
      const type = child.value.slice(split + 2);
      const tokens = storedTypeTokens(type);
      if (!tokens || tokens.some(t => t.kind === "newline" || isTypeComment(t)) || !isValidTypeExpression(tokens)) return invalid();
      if (child.readonly !== undefined && child.readonly !== true) return invalid();
    } else {
      if (child.kind !== "enumVariant" || !keys(child, ["kind", "value"])) return invalid();
      name = child.value;
    }
    if (!identifier(name) || names.includes(name)) return invalid();
    names.push(name);
    children.push({ kind: child.kind, value: child.value, ...(child.readonly === true ? { readonly: true } : {}) });
  }
  if (check(record ? 1 : 2, true, true) !== 1) return invalid();
  return { kind: node.kind, value: node.value, children };
}

// Module-level aliases, records and enums retain their source order.
export function copyModuleTypeDeclarations(declarations, fromAst = false) {
  if (!Array.isArray(declarations)) return copyTypeDeclarations(declarations, fromAst);
  return declarations.map(d => d && typeof d === "object" && (d.kind === "recordDecl" || d.kind === "enumDecl")
    ? copyRecordEnum(d, fromAst)
    : copyTypeDeclarations([d], fromAst)[0]);
}

export function validModuleTypeDeclarations(gir) {
  if (!gir || typeof gir !== "object") return false;
  if (gir.typeDeclarations === undefined) return true;
  try {
    copyModuleTypeDeclarations(gir.typeDeclarations);
    return true;
  } catch {
    return false;
  }
}

export { findGenericArityErrors, findRecordFieldArityErrors };
