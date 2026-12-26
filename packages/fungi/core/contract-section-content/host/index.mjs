// Verified preservation of contract section content.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";

export const CONTRACT_SECTION_CONTENT_WASM_PIN = Object.freeze({
  bytes: 272,
  sha256: "448901102e11ea888916b8876c11364ef8c5dd58b6f107f15d1e5585481d9663",
  imports: 0,
});
const PINS = Object.freeze({
  "src/contract_section_content.fungi": "109cd3aaffd28db508308c10e8a0f27473ceb0f0af1e70738a432774379b95af",
  "wasm/contract_section_content.wat": "1646531bec0855e63af0f5fe3fd089e3d0a96ce482e316bcf2d641553fb15f4c",
  "wasm/contract_section_content.wasm": "448901102e11ea888916b8876c11364ef8c5dd58b6f107f15d1e5585481d9663"
});

function fail(reason) {
  throw new Error("contract-section-content: " + reason);
}

export function loadContractSectionContentPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch");
    if (name === "wasm/contract_section_content.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== CONTRACT_SECTION_CONTENT_WASM_PIN.bytes) fail("artifact size mismatch");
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
function isComment(t) {
  return ["comment", "docComment", "govComment", "genComment"].includes(t.kind);
}

// Modes: 1 model reads/writes, 2 event emission list, 3 effects audit/reports,
// 4 privacy fields, 0 unrecognized content.
export function createContractSectionContentReader() {
  let policy;
  const load = () => {
    if (policy === undefined) policy = loadContractSectionContentPolicy();
    return policy;
  };
  return (mode, section, tokens, closed = true) => {
    const p = load();
    try {
      if (typeof section !== "string" || typeof closed !== "boolean") fail("invalid context");
      const sections = ["model", "events", "effects", "privacy"];
      const sectionCode = sections.indexOf(section) + 1;
      if (p.csExitK3(p.csContextK3(mode, sectionCode)) !== 1) fail("unrecognized contract section content");
      const captured = capture(tokens, 2048).map(t => {
        const kind = data(t, "kind");
        const value = data(t, "value");
        if (typeof kind !== "string" || typeof value !== "string") fail("invalid token");
        const location = Object.getOwnPropertyDescriptor(t, "location");
        if (location && !("value" in location)) fail("accessor location");
        return { kind, value, location: location ? location.value : undefined };
      });
      let chars = 0;
      for (const t of captured) {
        chars += t.value.length;
        if (chars > 16384) fail("contract section limit exceeded");
      }
      const ts = captured.filter(t => !isComment(t));
      while (ts.length > 0 && ts[ts.length - 1].kind === "newline") ts.pop();
      const node = (value, location, children) => ({
        kind: "identifier",
        value,
        ...(location === undefined ? {} : { location }),
        ...(children === undefined ? {} : { children }),
      });
      const entries = [];
      const head = ts[0];
      if (!isWord(head)) fail("missing declaration");

      // Parse a bracketed list and return its items.
      function list(parts, kind) {
        const xs = parts.filter(t => t.kind !== "newline");
        if (xs.length < 2 || !isPunct(xs[0], "[") || !isPunct(xs[xs.length - 1], "]")) fail("expected a bracketed list");
        const items = [];
        let i = 1;
        const end = xs.length - 1;
        while (i < end) {
          const start = i;
          if (kind === "string") {
            if (!isString(xs[i])) fail("expected a non-empty string");
            i++;
          } else if (kind === "event") {
            if (xs[i].kind !== "identifier" || !word(xs[i].value)) fail("expected an event name");
            i++;
          } else {
            if (!isWord(xs[i])) fail("expected a field path");
            i++;
            while (i < end) {
              if (isPunct(xs[i], ".")) {
                if (!isWord(xs[i + 1]) || i + 1 >= end) fail("malformed field path");
                i += 2;
              } else if (isPunct(xs[i], "[")) {
                if (!isString(xs[i + 1]) || !isPunct(xs[i + 2], "]") || i + 2 >= end) fail("malformed field index");
                i += 3;
              } else break;
            }
          }
          const value = xs.slice(start, i).map(t => t.value).join(" ");
          if (items.some(item => item.value === value)) fail("duplicate list entry");
          items.push(node(value, xs[start].location));
          if (i < end) {
            if (!isPunct(xs[i], ",")) fail("expected a list separator");
            i++;
            if (i === end) fail("missing list entry after separator");
          }
        }
        return items;
      }

      if (mode === 1) {
        if (head.value !== "reads" && head.value !== "writes") fail("unsupported model declaration");
        entries.push(node(head.value + ":list", head.location, list(ts.slice(1), "string")));
      } else if (mode === 2) {
        if (head.value !== "emits" || !isPunct(ts[1], ":")) fail("unsupported event declaration");
        const items = list(ts.slice(2), "event");
        if (items.length === 0) entries.push(node("emits:list", head.location, []));
        else for (const item of items) entries.push(node("emits:" + item.value, item.location));
      } else if (mode === 4) {
        if (head.value !== "fields" || !isPunct(ts[1], ":")) fail("unsupported privacy declaration");
        list(ts.slice(2), "path");
        entries.push(node("decl:" + ts.filter(t => t.kind !== "newline").map(t => t.value).join(" "), head.location));
      } else if (mode === 3) {
        if (head.value !== "audit" && head.value !== "reports") fail("unsupported effects configuration");
        if (ts.length < 3 || !isPunct(ts[1], "{") || !isPunct(ts[ts.length - 1], "}")) fail("expected an effects configuration block");
        const lines = [];
        let line = [];
        let depth = 0;
        for (const t of ts.slice(2, ts.length - 1)) {
          if (t.kind === "newline") {
            if (depth === 0 && line.length > 0) {
              lines.push(line);
              line = [];
            }
            continue;
          }
          if (isPunct(t, "[")) depth++;
          if (isPunct(t, "]")) depth--;
          if (depth < 0 || depth > 16) fail("unbalanced or excessive list nesting");
          line.push(t);
        }
        if (line.length > 0) lines.push(line);
        const fields = [];
        const seen = [];
        for (const parts of lines) {
          const key = parts[0];
          if (!isWord(key) || !isPunct(parts[1], ":") || parts.length < 3) fail("malformed effects configuration field");
          if (seen.includes(key.value)) fail("duplicate effects configuration field");
          seen.push(key.value);
          const value = parts.slice(2);
          const single = value.length === 1 ? value[0] : undefined;
          let allowed = false;
          if (head.value === "audit") {
            if (key.value === "on") allowed = isWord(single) && single.value === "always";
            if (key.value === "level") allowed = isWord(single) && (single.value === "full" || single.value === "partial");
            if (["includes", "excludes", "redact"].includes(key.value)) {
              list(value, "path");
              allowed = true;
            }
          } else {
            if (key.value === "runtime") allowed = isWord(single) && (single.value === "true" || single.value === "false");
            if (key.value === "name") allowed = isString(single);
            if (key.value === "on") allowed = isWord(single) && single.value === "write_success";
            if (key.value === "fields") {
              list(value, "path");
              allowed = true;
            }
            if (key.value === "compliance") {
              list(value, "string");
              allowed = true;
            }
          }
          if (!allowed) fail("unsupported effects configuration field or value");
          fields.push(node("decl:" + parts.map(t => t.value).join(" "), key.location));
        }
        entries.push(node(head.value + ":block", head.location, fields));
      }
      const verdict = p.csFinishK3(1, closed ? 1 : 0);
      if (p.csExitK3(verdict) !== 1) fail("incomplete contract section content");
      return Object.freeze({ verdict: 1, exit: 1, entries });
    } catch (error) {
      return Object.freeze({ verdict: -1, exit: -1, entries: [], reason: error instanceof Error ? error.message : "invalid contract section content" });
    }
  };
}
