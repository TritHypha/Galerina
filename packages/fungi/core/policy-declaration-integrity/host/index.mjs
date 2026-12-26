// Verified policy declarations.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isValidTypeExpression, isTypeComment } from "../../type-assumption-integrity/host/index.mjs";

export const POLICY_DECLARATION_INTEGRITY_WASM_PIN = Object.freeze({
  bytes: 152,
  sha256: "990d057e7bd5cd72fff3ebb4ca28282dcb5a2fc864cbd61b16ad044d18e5d793",
  imports: 0,
});
const PINS = Object.freeze({
  "src/policy_declaration_integrity.fungi": "8614b140218ac2eab99f669254ff0b8a17110111adb167731420db48cd744872",
  "wasm/policy_declaration_integrity.wat": "2227a53e2e8dd499bc7c5dbaa978c25b0e469e1d497c47402552eefc6100a818",
  "wasm/policy_declaration_integrity.wasm": "990d057e7bd5cd72fff3ebb4ca28282dcb5a2fc864cbd61b16ad044d18e5d793"
});

function fail(reason) {
  throw new Error("policy-declaration-integrity: " + reason);
}

export function loadPolicyDeclarationIntegrityPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch");
    if (name === "wasm/policy_declaration_integrity.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== POLICY_DECLARATION_INTEGRITY_WASM_PIN.bytes) fail("artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) fail("WASM imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

let policy;
function check(valid, complete) {
  if (policy === undefined) policy = loadPolicyDeclarationIntegrityPolicy();
  return policy.pdExitK3(policy.pdCheckK3(1, valid === true ? 1 : 0, complete === true ? 1 : 0));
}

const word = t => !!t && (t.kind === "identifier" || t.kind === "keyword") && typeof t.value === "string" && t.value.length > 0;
const punct = (t, v) => !!t && (t.kind === "symbol" || t.kind === "operator") && t.value === v;
const str = t => {
  if (!t || t.kind !== "string" || typeof t.value !== "string" || t.value.length < 3) return false;
  const q = t.value[0];
  return (q === '"' || q === "'") && t.value[t.value.length - 1] === q && t.value.slice(1, -1).trim().length > 0;
};
const integer = t => {
  if (!t || t.kind !== "number" || typeof t.value !== "string" || t.value.length === 0) return false;
  const v = t.value;
  for (let i = 0; i < v.length; i++) {
    const c = v.charCodeAt(i);
    if (c >= 48 && c <= 57) continue;
    if (v[i] === "_" && i > 0 && i < v.length - 1 && v[i - 1] !== "_") continue;
    return false;
  }
  return Number.isSafeInteger(Number(v.split("_").join("")));
};
const dotted = a => a.length > 0 && a.length % 2 === 1 && a.every((t, n) => n % 2 === 0 ? word(t) : punct(t, "."));

class Invalid extends Error {}
function deny(message) { throw new Invalid(message); }

function join(tokens) {
  let out = "";
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const prev = tokens[i - 1];
    if (i > 0) {
      const tight = punct(t, ".") || punct(prev, ".") || punct(t, "<") || punct(t, ">") ||
        punct(prev, "<") || punct(t, ",") || punct(t, ")") || punct(prev, "(");
      const unit = prev.kind === "number" && word(t);
      if (!tight && !unit) out += " ";
    }
    out += t.value;
  }
  return out;
}

const entry = (value, a) => ({ kind: "policyEntry", value, arguments: join(a) });

function parsePolicy(input) {
  if (!Array.isArray(input) || input.length > 8192) deny("Policy declaration is missing or too large.");
  for (const t of input) {
    if (!t || typeof t !== "object" || typeof t.kind !== "string" || typeof t.value !== "string")
      deny("Policy declaration contains an invalid token.");
  }
  const ts = input.filter(t => !isTypeComment(t) && t.kind !== "eof");
  let i = 0;
  const cur = () => ts[i];
  const skip = () => { while (cur() && cur().kind === "newline") i++; };
  const expect = v => { if (!punct(cur(), v)) deny("Expected '" + v + "'."); i++; };
  const name = () => {
    if (!word(cur())) deny("Expected a name in policy declaration.");
    return ts[i++];
  };
  const line = () => {
    const out = [];
    while (cur() && cur().kind !== "newline" && !punct(cur(), "{") && !punct(cur(), "}")) {
      out.push(cur()); i++;
    }
    return out;
  };
  const endEntry = () => {
    if (cur() && cur().kind === "newline") { skip(); return; }
    if (punct(cur(), "}")) return;
    deny("Expected the end of a policy entry.");
  };

  // Read comma- or newline-separated items inside a nested block.
  const items = item => {
    skip();
    expect("{");
    const out = [];
    skip();
    while (!punct(cur(), "}")) {
      if (!cur()) deny("Policy block is not closed.");
      const a = [];
      let parens = 0;
      while (cur() && cur().kind !== "newline" && !(parens === 0 && punct(cur(), ",")) && !punct(cur(), "{") && !punct(cur(), "}")) {
        if (punct(cur(), "(")) parens++;
        if (punct(cur(), ")")) parens--;
        if (parens < 0) deny("Unexpected closing parenthesis in policy list.");
        a.push(cur()); i++;
      }
      if (a.length === 0) deny("Unexpected or empty policy list entry.");
      out.push(item(a));
      skip();
      if (punct(cur(), ",")) {
        i++;
        skip();
      }
    }
    i++;
    return out;
  };

  const pathItem = kind => a => {
    if (!dotted(a)) deny("Invalid " + kind + " entry.");
    return { kind: "policyEntry", value: join(a) };
  };

  if (!word(cur()) || cur().value !== "policy") deny("Expected policy.");
  i++;
  let policyName = "policy";
  if (cur() && cur().kind === "identifier") {
    if (!word(cur())) deny("Policy declaration has an invalid name.");
    policyName = cur().value;
    i++;
  }
  skip();
  expect("{");
  const children = [];
  const seen = [];
  const singular = ["purpose", "lawfulBasis", "retentionDays", "parent_policy", "permitted_effects",
    "permitted_capabilities", "enforced_limits", "emergency"];
  skip();
  while (!punct(cur(), "}")) {
    const key = cur();
    if (!key) deny("Policy declaration is not closed.");
    if (!word(key)) deny("Unexpected token in policy declaration.");
    i++;
    const k = key.value;
    if (singular.includes(k)) {
      if (seen.includes(k)) deny("Duplicate policy entry '" + k + "'.");
      seen.push(k);
    }
    const a = line();
    if (k === "purpose") {
      if (a.length !== 1 || !(str(a[0]) || word(a[0]))) deny("Policy purpose requires a non-empty string or name.");
      children.push(entry(k, a));
    } else if (k === "lawfulBasis") {
      if (a.length !== 1 || !str(a[0])) deny("Policy lawfulBasis requires a non-empty string.");
      children.push(entry(k, a));
    } else if (k === "retentionDays") {
      if (a.length !== 1 || !integer(a[0])) deny("Policy retentionDays requires a non-negative integer.");
      children.push(entry(k, a));
    } else if (k === "allow") {
      const to = a.findIndex(t => word(t) && t.value === "to");
      const type = to < 0 ? a : a.slice(0, to);
      if (!isValidTypeExpression(type)) deny("Policy allow requires a valid type.");
      if (to >= 0 && (a.length !== to + 2 || !str(a[to + 1]))) deny("Policy allow action requires a non-empty string.");
      children.push(entry(k, a));
    } else if (k === "deny") {
      if (!isValidTypeExpression(a)) deny("Policy deny requires a valid type.");
      children.push(entry(k, a));
    } else if (k === "require") {
      if (!dotted(a)) deny("Policy require requires an effect name.");
      children.push(entry(k, a));
    } else if (k === "parent_policy") {
      const parent = punct(a[0], ":") ? a.slice(1) : a;
      if (parent.length !== 1 || parent[0].kind !== "identifier" || !word(parent[0]))
        deny("Policy parent_policy requires a parent name.");
      children.push(entry(k, parent));
    } else if (["permitted_effects", "permitted_capabilities", "enforced_limits", "emergency"].includes(k)) {
      if (a.length !== 0) deny("Unexpected content before policy block '" + k + "'.");
      let inner = [];
      if (k === "permitted_effects") {
        inner = items(pathItem(k));
      } else if (k === "permitted_capabilities") {
        inner = items(c => {
          const open = c.findIndex(t => punct(t, "("));
          const base = open < 0 ? c : c.slice(0, open);
          if (!dotted(base)) deny("Invalid permitted capability.");
          if (open >= 0) {
            if (c.length < open + 2 || !punct(c[c.length - 1], ")")) deny("Invalid permitted capability arguments.");
            const args = c.slice(open + 1, -1);
            if (args.length > 0) {
              let start = 0;
              for (let n = 0; n <= args.length; n++) {
                if (n === args.length || punct(args[n], ",")) {
                  const arg = args.slice(start, n);
                  if (!(dotted(arg) || (arg.length === 1 && (str(arg[0]) || integer(arg[0])))))
                    deny("Invalid permitted capability argument.");
                  start = n + 1;
                }
              }
            }
          }
          return { kind: "policyEntry", value: join(c) };
        });
      } else if (k === "enforced_limits") {
        const limits = [];
        inner = items(c => {
          if (c.length < 3 || !word(c[0]) || !punct(c[1], ":")) deny("Policy limit requires 'name: value'.");
          if (limits.includes(c[0].value)) deny("Duplicate policy limit '" + c[0].value + "'.");
          limits.push(c[0].value);
          const v = c.slice(2);
          const numeric = (v.length === 1 && integer(v[0])) ||
            (v.length === 2 && integer(v[0]) && word(v[1]) &&
             ["b", "kb", "mb", "gb", "KB", "MB", "GB", "ms", "s", "m", "h", "d"].includes(v[1].value));
          if (!numeric && !(v.length === 1 && (str(v[0]) || word(v[0])))) deny("Invalid policy limit value.");
          return entry(c[0].value, v);
        });
      } else {
        skip();
        expect("{");
        const signals = [];
        skip();
        while (!punct(cur(), "}")) {
          if (!cur()) deny("Emergency block is not closed.");
          if (!word(cur()) || cur().value !== "on") deny("Expected 'on' in emergency block.");
          i++;
          const signal = name().value;
          if (signals.includes(signal)) deny("Duplicate emergency signal '" + signal + "'.");
          signals.push(signal);
          skip();
          expect("{");
          const actions = [];
          skip();
          while (!punct(cur(), "}")) {
            const action = name();
            if (action.value === "deny") {
              const path = [name()];
              while (punct(cur(), ".")) {
                path.push(ts[i++]);
                path.push(name());
              }
              actions.push(entry("deny", path));
            } else if (["quarantine", "emergency", "halt"].includes(action.value)) {
              actions.push({ kind: "policyEntry", value: action.value });
            } else {
              deny("Unsupported emergency action '" + action.value + "'. Emergency actions may only restrict capabilities.");
            }
            skip();
            if (punct(cur(), ",")) {
              i++;
              skip();
            }
          }
          i++;
          if (actions.length === 0) deny("Emergency transition requires an action.");
          inner.push({ kind: "policyEntry", value: "on " + signal, children: actions });
          skip();
        }
        i++;
      }
      children.push({ kind: "policyEntry", value: k, children: inner });
    } else {
      deny("Unrecognized policy entry '" + k + "'.");
    }
    endEntry();
    skip();
  }
  i++;
  skip();
  if (i !== ts.length) deny("Unexpected content after policy declaration.");
  return { kind: "policyDecl", value: policyName, children };
}

export function readPolicyDeclaration(tokens, closed = true) {
  try {
    const node = parsePolicy(tokens);
    if (check(true, closed) !== 1) return { verdict: -1, message: "Policy declaration is not closed." };
    return { verdict: 1, node };
  } catch (error) {
    if (error instanceof Invalid) {
      check(false, closed);
      return { verdict: -1, message: error.message };
    }
    throw error;
  }
}

export function refusePolicyDeclaration() {
  const error = new Error("unsupported or malformed policy declaration");
  error.code = "FUNGI-CONTRACT-034";
  throw error;
}

function canonical(v) {
  if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + canonical(v[k])).join(",") + "}";
  return JSON.stringify(v);
}

export function copyPolicyDeclarations(declarations, fromAst = false) {
  const invalid = refusePolicyDeclaration;
  if (!Array.isArray(declarations)) return invalid();
  return Array.from(declarations, d => {
    if (!d || typeof d !== "object" || Array.isArray(d) || d.kind !== "policyDecl") return invalid();
    const allowed = fromAst ? ["kind", "value", "children", "location", "policyTokens"] : ["kind", "value", "children", "policyTokens"];
    if (Object.keys(d).some(k => !allowed.includes(k))) return invalid();
    if (!Array.isArray(d.policyTokens)) return invalid();
    const tokens = Array.from(d.policyTokens, t => {
      if (!t || typeof t !== "object" || Array.isArray(t) || Object.keys(t).some(k => !["kind", "value"].includes(k)) ||
          typeof t.kind !== "string" || typeof t.value !== "string") return invalid();
      return { kind: t.kind, value: t.value };
    });
    const parsed = readPolicyDeclaration(tokens, true);
    if (parsed.verdict !== 1) return invalid();
    if (d.value !== parsed.node.value || canonical(d.children) !== canonical(parsed.node.children)) return invalid();
    return { ...parsed.node, policyTokens: tokens };
  });
}

export function checkStoredPolicies(gir) {
  if (!gir || typeof gir !== "object") return;
  if (Object.hasOwn(gir, "policyDeclarations")) copyPolicyDeclarations(gir.policyDeclarations);
  if (Array.isArray(gir.flows)) {
    for (const flow of gir.flows) {
      if (flow && typeof flow === "object" && Object.hasOwn(flow, "policies")) copyPolicyDeclarations(flow.policies);
    }
  }
}

export function validPolicyDeclarations(gir) {
  if (!gir || typeof gir !== "object") return false;
  try {
    checkStoredPolicies(gir);
    return true;
  } catch {
    return false;
  }
}
