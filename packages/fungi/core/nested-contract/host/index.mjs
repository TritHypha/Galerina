// Verified preservation of model constraints and generic nested contract blocks.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";

export const NESTED_CONTRACT_WASM_PIN = Object.freeze({
  bytes: 423,
  sha256: "6f1eddb1722f476226c9e1b993c57656042f5fe54ff833cfd11b3ee745398b7a",
  imports: 0,
});
const PINS = Object.freeze({
  "src/nested_contract.fungi": "09de1f9e098379c76af3c4a0987a6221d4318e941cfddc8f703f16b3bedfc88a",
  "wasm/nested_contract.wat": "a0122edfec2a3ba2007be17b4b5ce503700a1cae2caba03f5ea0071f3e8b85c1",
  "wasm/nested_contract.wasm": "6f1eddb1722f476226c9e1b993c57656042f5fe54ff833cfd11b3ee745398b7a"
});

function fail(reason) {
  throw new Error("nested-contract: " + reason);
}

export function loadNestedContractPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch");
    if (name === "wasm/nested_contract.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== NESTED_CONTRACT_WASM_PIN.bytes) fail("artifact size mismatch");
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
function number(s) {
  if (s.length === 0 || s.length > 256) return false;
  let dots = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 46) {
      dots++;
      if (dots > 1 || i === 0 || i === s.length - 1) return false;
    } else if (c < 48 || c > 57) return false;
  }
  return true;
}
function codeOf(t) {
  if (t.kind === "identifier" || t.kind === "keyword") return word(t.value) ? 1 : 0;
  if (t.kind === "number") return number(t.value) ? 2 : 0;
  if (t.kind === "string") return t.value.length >= 2 && t.value.startsWith('"') && t.value.endsWith('"') ? 3 : 0;
  if (t.kind === "symbol" || t.kind === "operator") {
    if (t.value === ".") return 4;
    if (t.value === ":") return 5;
    if (t.value === ",") return 6;
    if (["(", "[", "{"].includes(t.value)) return 7;
    if ([")", "]", "}"].includes(t.value)) return 8;
    if (["<", ">", "<=", ">=", "=", "==", "!=", "+", "-", "*", "/", "%", "?"].includes(t.value)) return 9;
  }
  return 0;
}
function isPunct(t, value) {
  return t !== undefined && (t.kind === "symbol" || t.kind === "operator") && t.value === value;
}
function isWord(t) {
  return t !== undefined && (t.kind === "identifier" || t.kind === "keyword");
}

// Generic types are recognized only in typed field values; other uses of < and >
// remain comparison operators.
function genericTypeClosers(parts) {
  const closers = [];
  function parseType(start, depth, found) {
    if (depth > 8 || !isWord(parts[start])) return -1;
    let i = start + 1;
    while (isPunct(parts[i], ".") && isWord(parts[i + 1])) i += 2;
    if (isPunct(parts[i], "<")) {
      i++;
      while (true) {
        i = parseType(i, depth + 1, found);
        if (i < 0) return -1;
        if (isPunct(parts[i], ",")) {
          i++;
          continue;
        }
        if (isPunct(parts[i], ">")) {
          found.push(i);
          i++;
          break;
        }
        return -1;
      }
    }
    if (isPunct(parts[i], "?")) i++;
    return i;
  }
  for (let i = 0; i < parts.length; i++) {
    if (!isPunct(parts[i], ":")) continue;
    let start = i + 1;
    if (isWord(parts[start]) && (parts[start].value === "safe" || parts[start].value === "unsafe") && isWord(parts[start + 1])) start++;
    let end = start;
    if (!isWord(parts[end])) continue;
    end++;
    while (isPunct(parts[end], ".") && isWord(parts[end + 1])) end += 2;
    if (!isPunct(parts[end], "<")) continue;
    const found = [];
    const after = parseType(start, 0, found);
    if (after < 0) fail("malformed generic type");
    const next = parts[after];
    if (next !== undefined && !isPunct(next, ",") && codeOf(next) !== 8) fail("malformed generic type");
    for (const index of found) closers.push(index);
  }
  return closers;
}

// mode 1: model constraints. mode 2: generic nested contract block.
export function createNestedContractReader() {
  let policy;
  const load = () => {
    if (policy === undefined) policy = loadNestedContractPolicy();
    return policy;
  };
  return (mode, section, tokens, braced = true, closed = true) => {
    const p = load();
    try {
      if (typeof section !== "string" || typeof braced !== "boolean" || typeof closed !== "boolean") fail("invalid context");
      if (p.ncExitK3(p.ncContextK3(mode, section === "model" ? 1 : 0, braced ? 1 : 0)) !== 1) fail("unsupported context");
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
        if (chars > 16384) fail("nested contract limit exceeded");
      }
      const entries = [];
      const add = (value, location) => entries.push({
        kind: "identifier",
        value,
        ...(location === undefined ? {} : { location }),
      });
      let balanced = 1;
      let complete = 1;

      if (mode === 1) {
        let previous = 0;
        for (const t of captured) {
          if (t.kind === "newline" || ["comment", "docComment", "govComment", "genComment"].includes(t.kind)) continue;
          const code = codeOf(t);
          if (p.ncExitK3(p.ncTokenK3(1, code, previous === 0 ? 1 : 0)) !== 1) fail("unsupported model constraint");
          if (code === 6) {
            if (previous !== 1) fail("misplaced constraint separator");
            previous = 6;
          } else {
            add(t.value, t.location);
            previous = 1;
          }
        }
      } else {
        const lines = [];
        let line = [];
        let depth = 0;
        for (const t of captured) {
          if (["comment", "docComment", "govComment", "genComment"].includes(t.kind)) continue;
          if (t.kind === "newline") {
            if (depth === 0 && line.length > 0) {
              lines.push(line);
              line = [];
            }
            continue;
          }
          if (isPunct(t, "{")) depth++;
          if (isPunct(t, "}")) depth--;
          if (depth < 0) fail("unmatched closing brace");
          if (depth > 16) fail("nested contract depth exceeded");
          line.push(t);
        }
        if (line.length > 0) lines.push(line);

        for (const parts of lines) {
          const stack = [];
          const genericClosers = genericTypeClosers(parts);
          let closedDeeperBlock = false;
          for (let i = 0; i < parts.length; i++) {
            const t = parts[i];
            const code = codeOf(t);
            if (p.ncExitK3(p.ncTokenK3(2, code, i === 0 ? 1 : 0)) !== 1) fail("unsupported nested contract content");
            if (closedDeeperBlock) fail("content follows a deeper nested block on the same line");
            const prev = parts[i - 1];
            const next = parts[i + 1];
            if (code === 4) {
              if (!isWord(prev) || !isWord(next)) fail("malformed dotted path");
            }
            if (code === 5) {
              if (!isWord(prev) || next === undefined) fail("malformed field declaration");
              const n = codeOf(next);
              if (![1, 2, 3, 7].includes(n) && !(n === 9 && isPunct(next, "-"))) fail("missing field value");
            }
            if (code === 6) {
              const before = prev === undefined ? 0 : codeOf(prev);
              if (![1, 2, 3, 8].includes(before) && !isPunct(prev, ">") && !isPunct(prev, "?")) fail("misplaced separator");
              if (next !== undefined && (codeOf(next) === 6 || codeOf(next) === 8)) fail("misplaced separator");
            }
            if (code === 7) {
              if (t.value === "{" && stack.length > 0) fail("misplaced nested block");
              stack.push(t.value);
              if (stack.length > 16) fail("nested contract depth exceeded");
            }
            if (code === 8) {
              const open = stack.pop();
              const expected = t.value === ")" ? "(" : t.value === "]" ? "[" : "{";
              if (open !== expected) {
                balanced = 0;
                fail("unbalanced delimiter");
              }
              if (t.value === "}") closedDeeperBlock = true;
            }
            if (code === 9 && t.value !== "?" && !genericClosers.includes(i)) {
              if (next === undefined) {
                complete = 0;
                fail("incomplete declaration");
              }
              if (t.value !== ">" && t.value !== "-") {
                const n = codeOf(next);
                if (n === 4 || n === 5 || n === 6 || n === 8) fail("missing operand");
              }
            }
          }
          if (stack.length > 0) {
            balanced = 0;
            fail("unbalanced delimiter");
          }
          add("decl:" + parts.map(t => t.value).join(" "), parts[0].location);
        }
      }
      const verdict = p.ncFinishK3(balanced, complete, closed ? 1 : 0);
      if (p.ncExitK3(verdict) !== 1) fail("incomplete nested contract block");
      return Object.freeze({ verdict: 1, exit: 1, entries });
    } catch (error) {
      return Object.freeze({ verdict: -1, exit: -1, entries: [], reason: error instanceof Error ? error.message : "invalid nested contract" });
    }
  };
}
