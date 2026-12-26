// Verified preservation of contract subblock integrity.
import fs from "node:fs";
import { createHash } from "node:crypto";

export const CONTRACT_SUBBLOCK_INTEGRITY_WASM_PIN = Object.freeze({
  bytes: 214,
  sha256: "7e9c741f57382157ae78810637ab5c777e645846dc86d8607fc9d5afc653a252",
  imports: 0,
});
const PINS = Object.freeze({
  "src/contract_subblock_integrity.fungi": "2725c97cb86488892b20ff4d3e33438db711f24bdead2b26542e468ddd2a2957",
  "wasm/contract_subblock_integrity.wat": "bb743dfb1f24788ded7b3c82a97a1728371588b194b56e1b4690cbdb15a3729d",
  "wasm/contract_subblock_integrity.wasm": "7e9c741f57382157ae78810637ab5c777e645846dc86d8607fc9d5afc653a252"
});

function fail(reason) {
  throw new Error("contract-subblock-integrity: " + reason);
}

export function loadContractSubblockIntegrityPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch");
    if (name === "wasm/contract_subblock_integrity.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== CONTRACT_SUBBLOCK_INTEGRITY_WASM_PIN.bytes) fail("artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) fail("WASM imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

function word(t) {
  return !!t && (t.kind === "identifier" || t.kind === "keyword") && typeof t.value === "string" && t.value.length > 0;
}
function boundary(t) {
  return !!t && (t.kind === "newline" || t.kind === "eof" || (t.kind === "symbol" && t.value === "}"));
}

// A further directive on the same line starts a separate declaration.
function startsAnother(section, directive, t) {
  if (!word(t)) return false;
  const v = t.value;
  if (v === "require") return true;
  if (section === "request") return ["accepts", "requires", "params"].includes(v);
  if (section === "model") return ["uses", "reads", "writes", "constraints"].includes(v);
  if (section === "events") return v === "emits";
  if (section === "response" || section === "errors") return ["returns", "exposes", "denies"].includes(v);
  return v === directive;
}

// Parts: 1 section braces, 2 named directive, 3 effect path, 4 nested declaration.
export function createContractSubblockIntegrityReader() {
  let policy;
  const load = () => {
    if (policy === undefined) policy = loadContractSubblockIntegrityPolicy();
    return policy;
  };
  const check = (part, valid, complete) => {
    const p = load();
    return p.csExitK3(p.csCheckK3(part, valid === true ? 1 : 0, complete === true ? 1 : 0));
  };
  return Object.freeze({
    section(braced, closed) {
      return check(1, braced, closed);
    },
    directive(section, directive, name, next) {
      const valid = ["accepts", "uses", "reads", "emits"].includes(directive) &&
        word(name) && (directive !== "emits" || name.kind === "identifier");
      const complete = boundary(next) || startsAnother(section, directive, next);
      return check(2, valid, complete);
    },
    effectStep(previousWildcard, next) {
      const p = load();
      let kind = 0;
      if (word(next)) kind = 1;
      if (next && next.kind === "operator" && next.value === "*") kind = 2;
      return p.csExitK3(p.csEffectStepK3(previousWildcard === true ? 1 : 0, kind));
    },
    effect(valid, next) {
      // Effects may be separated by whitespace, newlines or commas.
      const complete = boundary(next) || word(next) ||
        (!!next && next.kind === "symbol" && next.value === ",") ||
        (!!next && next.kind === "operator" && next.value === "*");
      return check(3, valid, complete);
    },
    nested(closed, next) {
      return check(4, closed, boundary(next));
    },
  });
}
