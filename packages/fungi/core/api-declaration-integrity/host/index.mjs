// Verified API declarations.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isValidTypeExpression, isTypeComment } from "../../type-assumption-integrity/host/index.mjs";

export const API_DECLARATION_INTEGRITY_WASM_PIN = Object.freeze({
  bytes: 152,
  sha256: "4624862983f11ef988beaf58bb6eb6c5afdb162b92b4bf4eb5f1c50d31273b01",
  imports: 0,
});
const PINS = Object.freeze({
  "src/api_declaration_integrity.fungi": "188beb9b4568431fd1b2770fac17f25539ca2ae552a1e9446187f5b3a9c9580e",
  "wasm/api_declaration_integrity.wat": "5b67c22cad32585213680f59eb64cebe6f62102fa46d697749cbbc0e1f475e9d",
  "wasm/api_declaration_integrity.wasm": "4624862983f11ef988beaf58bb6eb6c5afdb162b92b4bf4eb5f1c50d31273b01"
});

function fail(reason) {
  throw new Error("api-declaration-integrity: " + reason);
}

export function loadApiDeclarationIntegrityPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch");
    if (name === "wasm/api_declaration_integrity.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== API_DECLARATION_INTEGRITY_WASM_PIN.bytes) fail("artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) fail("WASM imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

let policy;
function check(valid, complete) {
  if (policy === undefined) policy = loadApiDeclarationIntegrityPolicy();
  return policy.adExitK3(policy.adCheckK3(1, valid === true ? 1 : 0, complete === true ? 1 : 0));
}

const dict = o => Object.assign(Object.create(null), o);
const word = t => !!t && (t.kind === "identifier" || t.kind === "keyword") && typeof t.value === "string" && t.value.length > 0;
const punct = (t, v) => !!t && (t.kind === "symbol" || t.kind === "operator") && t.value === v;
const str = t => {
  if (!t || t.kind !== "string" || typeof t.value !== "string" || t.value.length < 3) return false;
  const q = t.value[0];
  return (q === '"' || q === "'") && t.value[t.value.length - 1] === q && t.value.slice(1, -1).trim().length > 0;
};
const positive = t => {
  if (!t || t.kind !== "number" || typeof t.value !== "string" || t.value.length === 0) return false;
  for (let i = 0; i < t.value.length; i++) {
    const c = t.value.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return Number.isSafeInteger(Number(t.value)) && Number(t.value) > 0;
};

const REQUIRED = "required";
const SCHEMA = dict({
  route: dict({
    request: "type", response: "type", errors: "names", timeout: "duration", max_body_size: "size",
    handler: "path", crash_boundary: "path", require_header: "string",
    auth: ["auth", "block:auth"], csrf: REQUIRED, user_interaction: REQUIRED, audit: REQUIRED,
    idempotency_key: REQUIRED, idempotency: ["not_required", "block:idempotency"], reason: "string",
    params: "fields", query: "fields", body: "block:body", limits: "block:limits",
    memory: "block:memory", queue: "block:queue", verify: ["block:verify", "hmac"],
    middleware: "middleware", rate_limit: "block:rate_limit",
  }),
  auth: dict({ provider: "path", bearer: REQUIRED, dpop: REQUIRED, scopes: "strings" }),
  idempotency: dict({
    key: "idempotencyKey", ttl: "duration", conflict: "string", payload_mismatch: "string",
    required: "boolean", header: "string",
  }),
  body: dict({
    content_type: "string", max_size: "size", parse_mode: "string", unknown_fields: "string",
    duplicate_keys: "string", mode: "string",
  }),
  limits: dict({ rate: "string", max_concurrent: "number", timeout: "duration", memory: "size" }),
  memory: dict({
    max_request_body: "size", max_decoded_body: "size", max_handler_memory: "size",
    reject_on_exceed: "boolean", max_buffer: "size", stream_to_object_store: "boolean",
  }),
  queue: dict({ target: "string", response: "string" }),
  verify: dict({ capability: "capability" }),
  capability: dict({
    action: "string", resource: "path", bind_request_body: "boolean", nonce: REQUIRED,
    expires_within: "duration",
  }),
  hmac: dict({ secret: "secret", payload: "raw_body", header: "string" }),
  rate_limit: dict({ key: "path", limit: "number", window: "duration", on_exceeded: "path" }),
});

class Invalid extends Error {}
function deny(message) { throw new Invalid(message); }

function join(tokens) {
  let out = "";
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const prev = tokens[i - 1];
    if (i > 0) {
      const tight = punct(t, ".") || punct(prev, ".") || punct(t, "<") || punct(t, ">") ||
        punct(prev, "<") || punct(t, ",") || punct(t, ")") || punct(t, "]") ||
        punct(prev, "[") || punct(prev, "(");
      const unit = prev.kind === "number" && word(t);
      if (!tight && !unit) out += " ";
    }
    out += t.value;
  }
  return out;
}

// Parse a complete api declaration. Throws Invalid for unrecognized or malformed content.
function parseApi(input) {
  if (!Array.isArray(input) || input.length > 8192) deny("API declaration is missing or too large.");
  const ts = input.filter(t => !isTypeComment(t) && t.kind !== "eof");
  let i = 0;
  const cur = () => ts[i];
  const skip = () => { while (cur() && cur().kind === "newline") i++; };
  const expect = v => { if (!punct(cur(), v)) deny("Expected '" + v + "'."); i++; };

  if (!word(cur()) || cur().value !== "api") deny("Expected api.");
  i++;
  const name = cur();
  if (!name || name.kind !== "identifier" || !name.value) deny("API declaration requires a name.");
  i++;
  skip();
  expect("{");

  const line = () => {
    const out = [];
    while (cur() && cur().kind !== "newline" && !punct(cur(), "{") && !punct(cur(), "}")) {
      if (punct(cur(), "[")) {
        let depth = 0;
        do {
          const t = cur();
          if (!t) deny("Unclosed list.");
          if (punct(t, "[")) depth++;
          if (punct(t, "]")) depth--;
          if (punct(t, "{") || punct(t, "}")) deny("Unexpected brace in list.");
          if (t.kind !== "newline") out.push(t);
          i++;
        } while (depth > 0);
        continue;
      }
      out.push(cur());
      i++;
    }
    return out;
  };

  const dotted = a => {
    if (a.length === 0 || a.length % 2 === 0) return false;
    return a.every((t, n) => n % 2 === 0 ? word(t) : punct(t, "."));
  };
  const list = (a, item) => {
    if (a.length < 2 || !punct(a[0], "[") || !punct(a[a.length - 1], "]")) return false;
    if (a.length === 2) return true;
    let start = 1;
    for (let n = 1; n < a.length; n++) {
      if (n === a.length - 1 || punct(a[n], ",")) {
        if (!item(a.slice(start, n))) return false;
        start = n + 1;
      }
    }
    return true;
  };
  const quantity = (a, units) => a.length === 2 && positive(a[0]) && word(a[1]) && units.includes(a[1].value);

  const value = (spec, a) => {
    switch (spec) {
      case "type": return isValidTypeExpression(a);
      case "path": return dotted(a);
      case "string": return a.length === 1 && str(a[0]);
      case "number": return a.length === 1 && positive(a[0]);
      case "duration": return quantity(a, ["ms", "s", "m", "h", "d"]);
      case "size": return quantity(a, ["b", "kb", "mb", "gb"]);
      case "boolean": return a.length === 1 && word(a[0]) && ["true", "false"].includes(a[0].value);
      case "required": return a.length === 1 && word(a[0]) && a[0].value === "required";
      case "not_required": return a.length === 1 && str(a[0]) && a[0].value.slice(1, -1) === "not_required";
      case "raw_body": return a.length === 1 && word(a[0]) && a[0].value === "raw_body";
      case "names": return list(a, x => x.length === 1 && word(x[0]));
      case "strings": return list(a, x => x.length === 1 && str(x[0]));
      case "middleware": return list(a, x =>
        (x.length === 1 && word(x[0])) ||
        (x.length === 4 && word(x[0]) && punct(x[1], "(") && str(x[2]) && punct(x[3], ")")));
      case "auth":
        return value("required", a) ||
          (a.length === 4 && word(a[0]) && a[0].value === "required" && word(a[1]) &&
           word(a[2]) && a[2].value === "using" && word(a[3]));
      case "idempotencyKey":
        return dotted(a) || (a.length === 2 && word(a[0]) && a[0].value === "header" && str(a[1]));
      case "secret":
        return a.length === 2 && word(a[0]) && a[0].value === "env" && str(a[1]);
      default: return false;
    }
  };

  const endEntry = () => {
    if (cur() && cur().kind === "newline") { skip(); return; }
    if (punct(cur(), "}")) return;
    deny("Expected the end of an API entry.");
  };

  const block = (section, depth) => {
    if (depth > 8) deny("API declaration is nested too deeply.");
    expect("{");
    const children = [];
    const seen = [];
    skip();
    while (!punct(cur(), "}")) {
      const key = cur();
      if (!key) deny("API block is not closed.");
      if (!word(key)) deny("Unexpected token in API block.");
      i++;
      const k = key.value;
      if (seen.includes(k)) deny("Duplicate API entry '" + k + "'.");
      seen.push(k);

      if (section === "fields") {
        expect(":");
        const a = [];
        while (cur() && cur().kind !== "newline" && !punct(cur(), "}") && !punct(cur(), ",")) {
          a.push(cur()); i++;
        }
        if (!isValidTypeExpression(a)) deny("Invalid type for API field '" + k + "'.");
        children.push({ kind: "apiEntry", value: k, arguments: join(a) });
        if (punct(cur(), ",")) i++;
        skip();
        continue;
      }

      const schema = SCHEMA[section];
      const spec = schema ? schema[k] : undefined;
      if (spec === undefined) deny("Unrecognized API entry '" + k + "'.");
      const options = Array.isArray(spec) ? spec : [spec];
      const a = line();

      if (punct(cur(), "{")) {
        let nested;
        for (const option of options) {
          if (option === "fields" && a.length === 0) nested = "fields";
          else if (option.startsWith("block:") && a.length === 0) nested = option.slice(6);
          else if (option === "hmac" && a.length === 1 && word(a[0]) && a[0].value === "hmac_sha256") nested = "hmac";
          else if (option === "capability" && value("required", a)) nested = "capability";
        }
        if (nested === undefined) deny("Unexpected block for API entry '" + k + "'.");
        const inner = block(nested, depth + 1);
        children.push({ kind: "apiEntry", value: k, ...(a.length ? { arguments: join(a) } : {}), children: inner });
        endEntry();
        continue;
      }

      if (!options.some(option => value(option, a))) deny("Invalid value for API entry '" + k + "'.");
      children.push({ kind: "apiEntry", value: k, arguments: join(a) });
      endEntry();
    }
    i++;
    return children;
  };

  const routes = [];
  const seenRoutes = [];
  skip();
  while (!punct(cur(), "}")) {
    const method = cur();
    if (!method) deny("API declaration is not closed.");
    if (!word(method) || !["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"].includes(method.value))
      deny("Expected an HTTP method in API declaration.");
    i++;
    const routePath = cur();
    if (!str(routePath) || routePath.value[1] !== "/") deny("API route requires a path beginning with '/'.");
    i++;
    const id = method.value + " " + routePath.value;
    if (seenRoutes.includes(id)) deny("Duplicate API route " + id + ".");
    seenRoutes.push(id);
    skip();
    const children = block("route", 0);
    routes.push({ kind: "apiRoute", value: id, children });
    endEntry();
    skip();
  }
  i++;
  skip();
  if (i !== ts.length) deny("Unexpected content after API declaration.");
  return { kind: "apiDecl", value: "api " + name.value, children: routes };
}

export function readApiDeclaration(tokens, closed = true) {
  try {
    const node = parseApi(tokens);
    if (check(true, closed) !== 1) return { verdict: -1, message: "API declaration is not closed." };
    return { verdict: 1, node };
  } catch (error) {
    if (error instanceof Invalid) {
      check(false, closed);
      return { verdict: -1, message: error.message };
    }
    throw error;
  }
}

export function refuseGovernanceDeclaration() {
  return check(false, true);
}

// Stored GIR keeps the source tokens so that conversion can revalidate every entry.
function canonical(v) {
  if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + canonical(v[k])).join(",") + "}";
  return JSON.stringify(v);
}

export function copyApiDeclarations(declarations, fromAst = false) {
  const invalid = () => {
    const error = new Error("unsupported or malformed API declaration");
    error.code = "FUNGI-CONTRACT-033";
    throw error;
  };
  if (!Array.isArray(declarations)) return invalid();
  return declarations.map(d => {
    if (!d || typeof d !== "object" || Array.isArray(d) || d.kind !== "apiDecl") return invalid();
    const allowed = fromAst ? ["kind", "value", "children", "location", "apiTokens"] : ["kind", "value", "children", "apiTokens"];
    if (Object.keys(d).some(k => !allowed.includes(k))) return invalid();
    if (!Array.isArray(d.apiTokens)) return invalid();
    const tokens = d.apiTokens.map(t => {
      if (!t || typeof t !== "object" || Array.isArray(t) || Object.keys(t).some(k => !["kind", "value"].includes(k)) ||
          typeof t.kind !== "string" || typeof t.value !== "string") return invalid();
      return { kind: t.kind, value: t.value };
    });
    const parsed = readApiDeclaration(tokens, true);
    if (parsed.verdict !== 1) return invalid();
    if (d.value !== parsed.node.value || canonical(d.children) !== canonical(parsed.node.children)) return invalid();
    return { ...parsed.node, apiTokens: tokens };
  });
}

export function validApiDeclarations(gir) {
  if (!gir || typeof gir !== "object") return false;
  if (gir.apiDeclarations === undefined) return true;
  try {
    copyApiDeclarations(gir.apiDeclarations);
    return true;
  } catch {
    return false;
  }
}
