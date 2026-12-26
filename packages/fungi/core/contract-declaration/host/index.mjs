// Verified preservation of contract declaration.
import fs from "node:fs";
import { createHash } from "node:crypto";

export const CONTRACT_DECLARATION_WASM_PIN = Object.freeze({
  bytes: 230,
  sha256: "f74f7fb89111cf2f8d71817741b3f48f8d4371b2b7d5786f7330bf7e3d4191f1",
  imports: 0,
});
const PINS = Object.freeze({
  "src/contract_declaration.fungi": "67fe87590a98df64377755679ba0c8a6aca594ff74d176b710e6ecee4264b6a1",
  "wasm/contract_declaration.wat": "d7d9da8eb3ace6e6bd0a2dc0d12e3a9a2219dfb85b05e139e0b5cf2b6009b4cb",
  "wasm/contract_declaration.wasm": "f74f7fb89111cf2f8d71817741b3f48f8d4371b2b7d5786f7330bf7e3d4191f1"
});

function fail(reason) {
  throw new Error("contract-declaration: " + reason);
}

export function loadContractDeclarationPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch");
    if (name === "wasm/contract_declaration.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== CONTRACT_DECLARATION_WASM_PIN.bytes) fail("artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) fail("WASM imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

const SEPARATORS = ["newline", "comment", "docComment", "govComment", "genComment"];
const CLAUSES = [
  "types", "intent", "events", "governance", "rules", "audit", "use", "targets", "examples",
  "request", "response", "model", "context", "effects", "permissions", "errors", "timeouts",
  "retries", "limits", "privacy", "observability", "resilience", "invariant", "substrate",
  "architecture", "memory", "economics", "lineage", "ai", "value", "safety", "hardware",
  "cyber_physical_hardening", "hardening", "liability", "secrets", "epilogue", "assuming", "access",
];
const FLOW_CLAUSES = ["compute", "contract", "prefer", "with", "authority", "policy"];

function token(t) {
  if (!t || typeof t !== "object") return { kind: "", value: "" };
  return { kind: typeof t.kind === "string" ? t.kind : "", value: typeof t.value === "string" ? t.value : "" };
}
function isWord(t) { return t.kind === "identifier" || t.kind === "keyword"; }
function isSymbol(t, v) { return t.kind === "symbol" && t.value === v; }
function isClause(t) {
  if (isSymbol(t, "@")) return true;
  if (!isWord(t)) return false;
  if (t.value === "intent") return t.kind === "keyword";
  return CLAUSES.includes(t.value);
}
function isName(t) {
  if (t.kind !== "identifier" || t.value.length < 1 || t.value.length > 256) return false;
  for (let i = 0; i < t.value.length; i++) {
    const c = t.value.charCodeAt(i);
    const letter = (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
    const digit = c >= 48 && c <= 57;
    if (!letter && !(i > 0 && digit)) return false;
  }
  return true;
}
function isText(t) {
  return t.kind === "string" && t.value.length > 2 && t.value.startsWith('"') &&
    t.value.endsWith('"') && t.value.slice(1, -1).trim().length > 0;
}
function list(tokens) {
  if (!Array.isArray(tokens) || tokens.length > 2048) return null;
  return tokens.map(token);
}

// Parts: 1 header, 2 body presence/closure, 3 contract clause, 4 contract set reference.
// Intent forms: 1 block, 2 bare string, 3 assignment.
export function createContractDeclarationReader() {
  let policy;
  const load = () => {
    if (policy === undefined) policy = loadContractDeclarationPolicy();
    return policy;
  };
  const contract = (part, valid, complete) => {
    const p = load();
    return p.cdExitK3(p.cdContractK3(part, valid ? 1 : 0, complete ? 1 : 0));
  };
  return Object.freeze({
    header(tokens) {
      const ts = list(tokens);
      if (ts === null) return -1;
      const significant = ts.filter(t => !SEPARATORS.includes(t.kind));
      const closed = significant.length > 0 && isSymbol(significant[significant.length - 1], "]");
      const valid = significant.length === 5 &&
        isSymbol(significant[0], "[") &&
        isWord(significant[1]) && significant[1].value === "conforms_to" &&
        isSymbol(significant[2], ":") &&
        isName(significant[3]) &&
        isSymbol(significant[4], "]");
      return contract(1, valid, closed);
    },
    body(opened, closed) {
      return contract(2, opened === true, closed === true);
    },
    clause(t) {
      return contract(3, isClause(token(t)), true);
    },
    reference(t) {
      return contract(4, token(t).kind === "identifier" && token(t).value.length > 0, true);
    },
    intent(form, tokens, terminated) {
      const p = load();
      const ts = list(tokens);
      if (ts === null) return -1;
      const significant = ts.filter(t => !SEPARATORS.includes(t.kind));
      let count = significant.length;
      if (count === 1 && !isText(significant[0])) count = 0;
      return p.cdExitK3(p.cdIntentK3(form, count, terminated === true ? 1 : 0));
    },
    endsIntent(t, inContract) {
      const k = token(t);
      if (k.kind === "newline" || k.kind === "eof" || isSymbol(k, "}")) return true;
      if (isClause(k)) return true;
      if (inContract !== true && isWord(k) && FLOW_CLAUSES.includes(k.value)) return true;
      return false;
    },
  });
}
