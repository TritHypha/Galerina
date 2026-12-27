// Verified resolution of explicit module imports.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { isDocumentedBuiltinName } from "../../immutable-binding-integrity/host/index.mjs";
import { TypeId, resolveTypeId, TYPE_QUALIFIERS } from "../../core-compiler/host/type-policy.mjs";

export const VERIFIED_IMPORT_RESOLUTION_WASM_PIN = Object.freeze({
  bytes: 1398,
  sha256: "d90aa9baa0b7f196e48bd2242720635220eb0c92122f5bc73ca3a389053fae1a",
  imports: 0,
});
const PINS = Object.freeze({
  "src/verified_import_resolution.fungi": "2b07c0d0de1ed645244ce0343e1eb5471e3b78d48cf30365e53f4e757df82132",
  "wasm/verified_import_resolution.wat": "8ec7beb693663ee76041e7404557a475433cd134e970d2ba425045d30d5c642f",
  "wasm/verified_import_resolution.wasm": "d90aa9baa0b7f196e48bd2242720635220eb0c92122f5bc73ca3a389053fae1a"
});

export function loadVerifiedImportResolutionPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) throw new Error("verified-import-resolution: artifact pin mismatch");
    if (name === "wasm/verified_import_resolution.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== VERIFIED_IMPORT_RESOLUTION_WASM_PIN.bytes) throw new Error("verified-import-resolution: artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("verified-import-resolution: WASM imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

const FLOWS = ["pureFlowDecl", "flowDecl", "secureFlowDecl", "guardedFlowDecl", "governedFlowDecl", "fnDecl"];
const TYPES = ["typeDecl", "recordDecl", "enumDecl", "hallmarkDecl", "bitfieldDecl", "resourceDecl"];
const VALUES = ["letDecl", "mutDecl", "readonlyDecl", "staticDecl"];
const RESERVED = ["CON", "PRN", "AUX", "NUL", "COM0", "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
  "LPT0", "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9"];
const CODES = Object.freeze({
  path: ["FUNGI-MODULE-002", "IMPORT_PATH_REFUSED"],
  cycle: ["FUNGI-MODULE-003", "CIRCULAR_IMPORT"],
  missing: ["FUNGI-MODULE-004", "IMPORTED_MODULE_NOT_FOUND"],
  syntax: ["FUNGI-MODULE-007", "IMPORT_SYNTAX_REFUSED"],
  module: ["FUNGI-MODULE-008", "IMPORTED_MODULE_INVALID"],
  limit: ["FUNGI-MODULE-009", "IMPORT_LIMIT_EXCEEDED"],
  name: ["FUNGI-MODULE-010", "IMPORTED_NAME_NOT_EXPORTED"],
  ambiguous: ["FUNGI-MODULE-011", "AMBIGUOUS_IMPORTED_NAME"],
});

class Refusal {
  constructor(diagnostic) { this.diagnostic = diagnostic; }
}

function children(node) {
  return node && Array.isArray(node.children) ? node.children : [];
}

function findImports(ast) {
  const found = [];
  const stack = [{ node: ast, top: false }];
  const seen = new WeakSet();
  while (stack.length > 0) {
    const { node, top } = stack.pop();
    if (!node || typeof node !== "object" || seen.has(node)) continue;
    seen.add(node);
    if (node.kind === "importDecl") found.push({ node, top });
    const list = children(node);
    for (let i = list.length - 1; i >= 0; i--) stack.push({ node: list[i], top: node === ast });
  }
  return found;
}

function bindingName(value) {
  if (typeof value !== "string") return "";
  const colon = value.indexOf(":");
  const head = (colon < 0 ? value : value.slice(0, colon)).trim();
  const parts = head.split(" ").filter(part => part.length > 0);
  return parts.length > 0 ? parts[parts.length - 1] : "";
}

function declaration(node) {
  if (!node || typeof node.value !== "string") return undefined;
  let kind = 0;
  let name = "";
  if (FLOWS.includes(node.kind)) {
    kind = 1;
    if (node.kind === "governedFlowDecl") {
      const parts = node.value.split(":");
      name = parts.length >= 3 ? parts.slice(2).join(":") : "";
    } else name = node.value.trim();
  } else if (TYPES.includes(node.kind)) {
    kind = 2;
    name = node.value.split("<")[0].trim();
  } else if (VALUES.includes(node.kind)) {
    kind = 3;
    name = bindingName(node.value);
  }
  return kind !== 0 && name !== "" ? { name, kind } : undefined;
}

function addDeclaration(table, name, kind, marker) {
  if (Object.hasOwn(table, name)) table[name].count += 1;
  else table[name] = { kind, count: 1, marker };
}

function moduleDeclarations(ast) {
  const table = Object.create(null);
  for (const node of children(ast)) {
    let marker = 0;
    if (node && Object.hasOwn(node, "visibility")) {
      if (node.visibility === "export") marker = 1;
      else if (node.visibility === "private") marker = 2;
      else marker = -1;
    }
    const d = declaration(node);
    if (d) addDeclaration(table, d.name, d.kind, marker);
    if (node && node.kind === "enumDecl") {
      for (const variant of children(node)) {
        if (variant && variant.kind === "enumVariant" && typeof variant.value === "string") {
          const name = variant.value.split("(")[0].trim();
          if (name !== "") addDeclaration(table, name, 4, marker);
        }
      }
    }
  }
  return table;
}

function visibilityMode(ast) {
  return children(ast).some(node => node && Object.hasOwn(node, "visibility")) ? 1 : 2;
}

function parseSpecifier(value) {
  if (typeof value !== "string" || value.length > 4096 || !value.startsWith('"')) return undefined;
  const end = value.indexOf('"', 1);
  if (end < 0) return undefined;
  const specifier = value.slice(1, end);
  const rest = value.slice(end + 1).trim();
  if (rest !== "") {
    if (rest.includes("\n") || rest.includes("\r")) return undefined;
    if (rest.startsWith("//") || rest.startsWith(";;")) return specifier;
    if (rest.startsWith("/*") && rest.endsWith("*/") && rest.length >= 4) {
      const inner = rest.slice(2, -2);
      if (!inner.includes("*/") && !inner.includes("/*")) return specifier;
    }
    return undefined;
  }
  return specifier;
}

function parseImportDeclaration(value) {
  const plain = parseSpecifier(value);
  if (plain !== undefined) return { specifier: plain, selected: undefined };
  if (typeof value !== "string" || value.length > 4096 || !value.startsWith("{")) return undefined;
  const close = value.indexOf("}");
  if (close < 0) return undefined;
  const inner = value.slice(1, close).trim();
  const rest = value.slice(close + 1).trim();
  if (!rest.startsWith("from ")) return undefined;
  const specifier = parseSpecifier(rest.slice(5).trim());
  if (specifier === undefined || inner === "") return undefined;
  const selected = inner.split(",").map(name => name.trim());
  for (let i = 0; i < selected.length; i++) {
    const name = selected[i];
    if (name === "" || !identifierStart(name.charCodeAt(0))) return undefined;
    for (let j = 1; j < name.length; j++) if (!identifierPart(name.charCodeAt(j))) return undefined;
    if (selected.indexOf(name) !== i) return undefined;
  }
  return { specifier, selected };
}

function identifierStart(c) {
  return (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
}
function identifierPart(c) {
  return identifierStart(c) || (c >= 48 && c <= 57);
}
function typeNames(value) {
  const out = [];
  let word = "";
  for (let i = 0; i <= value.length; i++) {
    const c = i < value.length ? value.charCodeAt(i) : 0;
    if (identifierPart(c)) word += value[i];
    else if (word !== "") {
      if (identifierStart(word.charCodeAt(0)) && !TYPE_QUALIFIERS.includes(word)) out.push(word);
      word = "";
    }
  }
  return out;
}

function lstatOptional(file) {
  try { return fs.lstatSync(file); }
  catch (error) {
    if (error && (error.code === "ENOENT" || error.code === "ENOTDIR")) return undefined;
    throw error;
  }
}

// The nearest enclosing Git repository is the allowed root. A standalone file
// outside a repository may import only from its own directory and below it.
function allowedRoot(absolute) {
  const start = path.dirname(absolute);
  let dir = start;
  while (true) {
    if (lstatOptional(path.join(dir, ".git")) !== undefined) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return start;
    dir = parent;
  }
}

function safeName(value) {
  const text = typeof value === "string" ? value : "";
  let out = "";
  for (let i = 0; i < text.length && i < 160; i++) {
    const c = text.charCodeAt(i);
    out += c >= 32 && c <= 126 ? text[i] : "?";
  }
  return out;
}

/**
 * Verify the plain-import graph of a program. The parser and structural checker
 * are supplied by the compiler so that this adapter does not create a module cycle.
 * No resolution result is retained between compilations.
 */
export function checkVerifiedImports(ast, file = "input.fungi", compiler = {}) {
  if (!ast || typeof ast !== "object") return [];
  const initial = findImports(ast);
  if (initial.length === 0) return [];

  const diagnosticFile = typeof file === "string" ? file : "input.fungi";
  let currentFile = diagnosticFile;
  function deny(kind, node, message) {
    const [code, name] = CODES[kind];
    const location = node && node.location && typeof node.location === "object"
      ? { file: currentFile, line: node.location.line ?? 1, column: node.location.column ?? 1 }
      : { file: currentFile, line: 1, column: 1 };
    throw new Refusal({ code, name, severity: "error", message, location,
      suggestedFix: "Use an explicit relative import of a .fungi file inside the allowed root, and use only names declared at the top level of that file." });
  }

  try {
    const policy = loadVerifiedImportResolutionPolicy();
    const allowed = verdict => policy.viExitK3(verdict) === 1;
    if (typeof compiler.parse !== "function" || typeof compiler.structure !== "function")
      deny("module", ast, "Cannot verify imports because the compiler parser is unavailable.");
    if (typeof file !== "string" || file === "" || file.includes("\0"))
      deny("path", initial[0].node, "Cannot verify imports without a valid source file path.");

    const absolute = path.resolve(file);
    const discovered = allowedRoot(absolute);
    let root;
    try { root = fs.realpathSync.native(discovered); }
    catch { deny("path", initial[0].node, "Cannot verify imports because the source directory cannot be resolved."); }
    const entryParts = path.relative(discovered, absolute).split(path.sep);
    if (entryParts.length === 0 || entryParts.some(part => part === "" || part === "." || part === ".."))
      deny("path", initial[0].node, "Cannot verify imports because the source file is outside the allowed root.");

    // The entry file and its parent directories must not redirect resolution through links.
    let entryWalk = root;
    for (let i = 0; i < entryParts.length; i++) {
      entryWalk = path.join(entryWalk, entryParts[i]);
      const st = lstatOptional(entryWalk);
      if (st === undefined) {
        if (i === entryParts.length - 1) break;
        deny("path", initial[0].node, "Cannot verify imports because the source directory does not exist.");
      }
      if (st.isSymbolicLink()) deny("path", initial[0].node, "Cannot verify imports because the source path contains a symbolic link or junction.");
      if (i < entryParts.length - 1 && !st.isDirectory()) deny("path", initial[0].node, "Cannot verify imports because the source directory is invalid.");
      if (i === entryParts.length - 1 && !st.isFile()) deny("path", initial[0].node, "Cannot verify imports because the source path is not a regular file.");
    }

    let totalBytes = 0;
    const recordDep = typeof compiler.onDependencyRead === "function" ? compiler.onDependencyRead : null;
    function readModule(parts, node) {
      const shown = parts.join("/");
      function recordAbsent() {
        if (recordDep !== null) recordDep({ kind: "absent", id: "import:" + shown });
      }
      let current = root;
      let st;
      for (let i = 0; i < parts.length; i++) {
        let entries;
        try { entries = fs.readdirSync(current); }
        catch (error) {
          if (error && (error.code === "ENOENT" || error.code === "ENOTDIR")) {
            recordAbsent();
            deny("missing", node, "Imported module '" + shown + "' was not found.");
          }
          deny("module", node, "Imported module '" + shown + "' cannot be read.");
        }
        if (!entries.includes(parts[i])) {
          recordAbsent();
          deny("missing", node, "Imported module '" + shown + "' was not found with the exact path spelling.");
        }
        current = path.join(current, parts[i]);
        st = lstatOptional(current);
        if (st === undefined) {
          recordAbsent();
          deny("missing", node, "Imported module '" + shown + "' was not found.");
        }
        if (st.isSymbolicLink()) deny("path", node, "Imported module '" + shown + "' passes through a symbolic link or junction.");
        if (i < parts.length - 1 && !st.isDirectory()) {
          recordAbsent();
          deny("missing", node, "Imported module '" + shown + "' was not found.");
        }
      }
      if (!st || !allowed(policy.viFileK3(st.isFile() ? 1 : 3, st.size > 2147483647 ? 2147483647 : st.size))) {
        if (st && st.isFile()) deny("limit", node, "Imported module '" + shown + "' exceeds the imported file size limit.");
        deny("path", node, "Imported module '" + shown + "' is not a regular file.");
      }
      let fd;
      let bytes;
      try {
        const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0) | (fs.constants.O_NONBLOCK ?? 0);
        fd = fs.openSync(current, flags);
        const opened = fs.fstatSync(fd);
        if (!opened.isFile() || opened.dev !== st.dev || opened.ino !== st.ino || opened.size !== st.size)
          deny("path", node, "Imported module '" + shown + "' changed while it was being opened.");
        const buffer = Buffer.alloc(opened.size + 1);
        let length = 0;
        while (length < buffer.length) {
          const count = fs.readSync(fd, buffer, length, buffer.length - length, length);
          if (count === 0) break;
          length += count;
        }
        const after = fs.fstatSync(fd);
        const final = lstatOptional(current);
        if (length !== opened.size || after.size !== opened.size || after.mtimeMs !== opened.mtimeMs ||
            final === undefined || final.isSymbolicLink() || final.dev !== opened.dev || final.ino !== opened.ino ||
            fs.realpathSync.native(current) !== current)
          deny("path", node, "Imported module '" + shown + "' changed while it was being read.");
        bytes = buffer.subarray(0, length);
      } catch (error) {
        if (error instanceof Refusal) throw error;
        deny("module", node, "Imported module '" + shown + "' cannot be read.");
      } finally {
        if (fd !== undefined) fs.closeSync(fd);
      }
      if (recordDep !== null) {
        recordDep({ kind: "present", id: "import:" + shown, digest: createHash("sha256").update(bytes).digest("hex") });
      }
      totalBytes += bytes.length;
      if (totalBytes > 8388608) deny("limit", node, "The import graph exceeds the total imported source size limit.");
      try { return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes); }
      catch { deny("module", node, "Imported module '" + shown + "' is not valid UTF-8."); }
    }

    const modules = [];
    const active = [];
    function identity(parts) {
      const joined = parts.join("/");
      return process.platform === "win32" ? joined.toLowerCase() : joined;
    }

    function visit(mod, depth) {
      active.push(mod);
      const previousFile = currentFile;
      for (const entry of findImports(mod.ast)) {
        currentFile = mod.display;
        const node = entry.node;
        const imported = parseImportDeclaration(node.value);
        if (imported === undefined)
          deny("syntax", node, "Unsupported or malformed import. Use a quoted relative .fungi path, optionally preceded by a named import list.");
        const specifier = imported.specifier;
        const segments = specifier.split("/");
        const last = segments[segments.length - 1];
        const relative = specifier.startsWith("./") || specifier.startsWith("../") ? 1 : 0;
        const fungiFile = last.endsWith(".fungi") && last.length > 6 ? 1 : 0;
        if (!allowed(policy.viPathK3(Math.min(specifier.length, 2147483647), relative, fungiFile, entry.top ? 1 : 0)))
          deny("path", node, "Import '" + safeName(specifier) + "' must be a top-level relative path to a .fungi file.");
        for (let i = 0; i < specifier.length; i++) {
          if (!allowed(policy.viCharK3(specifier.charCodeAt(i))))
            deny("path", node, "Import '" + safeName(specifier) + "' contains a forbidden path character.");
        }
        const parts = mod.parts.slice(0, -1);
        for (const segment of segments) {
          const reserved = RESERVED.includes(segment.split(".")[0].toUpperCase()) ? 1 : 0;
          const kind = policy.viSegment(Math.min(segment.length, 2147483647),
            segment.length > 0 ? segment.charCodeAt(0) : 0,
            segment.length > 1 ? segment.charCodeAt(1) : 0,
            segment.length > 0 ? segment.charCodeAt(segment.length - 1) : 0, reserved);
          if (kind < 0) deny("path", node, "Import '" + safeName(specifier) + "' contains an empty, hidden, reserved or ambiguous path segment.");
          const next = policy.viStep(Math.min(parts.length, 2147483647), kind);
          if (next < 0) deny("path", node, "Import '" + safeName(specifier) + "' escapes the allowed root or exceeds the path depth limit.");
          if (kind === 1) parts.push(segment);
          else if (kind === 3) parts.pop();
          if (parts.length !== next) deny("path", node, "Import path resolution did not agree with the verified policy.");
        }
        const key = identity(parts);
        let dep = modules.find(m => m.key === key);
        let state = 1;
        if (active.some(m => m.key === key)) state = 3;
        else if (dep !== undefined) state = 2;
        if (!allowed(policy.viGraphK3(state, modules.length, depth + 1))) {
          if (state === 3) {
            const start = active.findIndex(m => m.key === key);
            const chain = [...active.slice(start).map(m => m.parts.join("/")), parts.join("/")].join(" -> ");
            deny("cycle", node, "Circular import detected: " + chain + ".");
          }
          deny("limit", node, "The import graph exceeds the module count or import depth limit.");
        }
        if (dep === undefined) {
          currentFile = mod.display;
          const source = readModule(parts, node);
          const display = parts.join("/");
          let parsed;
          try { parsed = compiler.parse(source.replaceAll("\r\n", "\n"), path.join(root, ...parts), { requireVersionHeader: true }); }
          catch { deny("module", node, "Imported module '" + display + "' could not be parsed."); }
          if (!parsed || !parsed.ast || !Array.isArray(parsed.diagnostics) ||
              parsed.diagnostics.some(d => !d || d.severity === "error") ||
              Object.hasOwn(parsed.ast, "parseErrors"))
            deny("module", node, "Imported module '" + display + "' contains syntax errors.");
          if (compiler.structure(parsed.ast, parsed.flows ?? [], display) !== undefined)
            deny("module", node, "Imported module '" + display + "' has an invalid program structure.");
          dep = { key, parts, display, ast: parsed.ast, deps: [], edges: [], declarations: moduleDeclarations(parsed.ast), visibilityMode: visibilityMode(parsed.ast) };
          modules.push(dep);
          visit(dep, depth + 1);
        }
        if (!mod.deps.includes(dep)) mod.deps.push(dep);
        mod.edges.push({ dep, selected: imported.selected });
        currentFile = mod.display;
        if (imported.selected !== undefined) {
          for (const name of imported.selected) {
            const d = Object.hasOwn(dep.declarations, name) ? dep.declarations[name] : undefined;
            if (d === undefined)
              deny("name", node, "Cannot import '" + safeName(name) + "': module '" + dep.parts.join("/") + "' does not export it.");
            const visibility = policy.viVisibility(dep.visibilityMode, d.marker);
            if (!allowed(policy.viExportK3(visibility, Math.min(d.count, 2147483647)))) {
              if (d.count !== 1)
                deny("ambiguous", node, "'" + safeName(name) + "' is declared more than once in imported module '" + dep.parts.join("/") + "'.");
              deny("name", node, "Cannot import '" + safeName(name) + "': it is private to module '" + dep.parts.join("/") + "' and is not exported.");
            }
          }
        }
      }
      currentFile = previousFile;
      active.pop();
    }

    const entry = { key: identity(entryParts), parts: entryParts, display: diagnosticFile, ast, deps: [], edges: [], declarations: moduleDeclarations(ast), visibilityMode: visibilityMode(ast) };
    modules.push(entry);
    visit(entry, 0);

    for (const mod of modules) {
      currentFile = mod.display;
      const own = mod.declarations;
      const pluginAliases = Object.create(null);
      for (const node of children(mod.ast)) {
        if (node && (node.kind === "importPluginDecl" || node.kind === "assimilatedPluginDecl") && typeof node.value === "string")
          pluginAliases[node.value] = true;
      }

      function resolve(node, name, usage, local) {
        if (local) return;
        const candidates = [];
        const selected = mod.edges.filter(edge => edge.selected !== undefined && edge.selected.includes(name));
        let hiddenSource;
        const edges = selected.length > 0 ? selected : mod.edges.filter(edge => edge.selected === undefined);
        for (const edge of edges) {
          const dep = edge.dep;
          if (Object.hasOwn(dep.declarations, name)) {
            const d = dep.declarations[name];
            const visibility = policy.viVisibility(dep.visibilityMode, d.marker);
            if (visibility !== 1 && visibility !== 3) {
              hiddenSource = dep;
              continue;
            }
            if (!allowed(policy.viExportK3(visibility, Math.min(d.count, 2147483647))))
              deny("ambiguous", node, "'" + safeName(name) + "' is declared more than once in imported module '" + dep.parts.join("/") + "'.");
            candidates.push({ dep, kind: d.kind });
          }
        }
        for (const edge of mod.edges) {
          if (edge.selected !== undefined && !edge.selected.includes(name) && Object.hasOwn(edge.dep.declarations, name) && hiddenSource === undefined)
            hiddenSource = edge.dep;
        }
        let resolution = 0;
        if (Object.hasOwn(own, name) || Object.hasOwn(pluginAliases, name)) {
          resolution = candidates.length > 0 ? 4 : 1;
        } else if (candidates.length > 1) resolution = 4;
        else if (candidates.length === 1) resolution = 3;
        else if (usage === 2 || usage === 3) {
          if (resolveTypeId(name) !== TypeId.Unknown || isDocumentedBuiltinName(name)) resolution = 2;
        } else if (isDocumentedBuiltinName(name)) resolution = 2;

        // A private or unselected imported declaration must not fall back to a built-in of the same name.
        if (resolution === 2 && hiddenSource !== undefined) resolution = 0;
        if (!allowed(policy.viNameK3(resolution))) {
          if (resolution === 4) deny("ambiguous", node, "'" + safeName(name) + "' is ambiguous because more than one module or declaration provides it.");
          if (hiddenSource !== undefined)
            deny("name", node, "Cannot use '" + safeName(name) + "': it is not exported to this module by imported module '" + hiddenSource.parts.join("/") + "'.");
          let privateSource;
          for (const dep of mod.deps) {
            if (containsNestedName(dep.ast, name)) { privateSource = dep; break; }
          }
          if (privateSource)
            deny("name", node, "Cannot use '" + safeName(name) + "': it is local to imported module '" + privateSource.parts.join("/") + "' and is not exported.");
          deny("name", node, "Cannot resolve '" + safeName(name) + "': it is not declared in this module, exported by a direct import, or a documented built-in.");
        }
        if (resolution === 3 && !allowed(policy.viUseK3(candidates[0].kind, usage)))
          deny("name", node, "Cannot use imported name '" + safeName(name) + "' from '" + candidates[0].dep.parts.join("/") + "' in this context.");
      }

      const rootScope = { parent: undefined, names: Object.create(null) };
      const stack = [{ node: mod.ast, scope: rootScope, parent: undefined }];
      const seen = new WeakSet();
      while (stack.length > 0) {
        const item = stack.pop();
        if (item.declare !== undefined) {
          item.scope.names[item.declare] = true;
          continue;
        }
        const node = item.node;
        if (!node || typeof node !== "object") continue;
        if (seen.has(node)) deny("module", node, "Cannot verify imported names because the program structure is shared or cyclic.");
        seen.add(node);
        let current = item.scope;
        const list = children(node);
        if (FLOWS.includes(node.kind) || ["block", "matchArm", "checkArm", "prefilterArm", "ensureDecl"].includes(node.kind))
          current = { parent: current, names: Object.create(null) };
        if (node.kind === "fnDecl" && item.parent !== mod.ast) {
          const d = declaration(node);
          if (d) item.scope.names[d.name] = true;
        }
        const visible = name => {
          for (let s = current; s; s = s.parent) if (Object.hasOwn(s.names, name)) return true;
          return false;
        };

        if (node.kind === "callExpr" && node.callStyle === "method" && list[0]?.kind === "identifier" && typeof list[0].value === "string") {
          const receiver = list[0].value;
          if (!visible(receiver) && !Object.hasOwn(own, receiver) && !Object.hasOwn(pluginAliases, receiver)) {
            const imported = mod.deps.some(dep => Object.hasOwn(dep.declarations, receiver));
            const first = receiver.charAt(0);
            if (imported) {
              const available = mod.edges.some(edge => {
                if (!Object.hasOwn(edge.dep.declarations, receiver)) return false;
                if (edge.selected !== undefined && !edge.selected.includes(receiver)) return false;
                const d = edge.dep.declarations[receiver];
                const visibility = policy.viVisibility(edge.dep.visibilityMode, d.marker);
                return allowed(policy.viExportK3(visibility, Math.min(d.count, 2147483647)));
              });
              if (!available) resolve(node, receiver, 2, false);
            } else if (first >= "A" && first <= "Z" && !isDocumentedBuiltinName(receiver)) {
              resolve(node, receiver, 2, false);
            }
          }
        }
        if (node.kind === "callExpr" && node.callStyle !== "method") {
          const raw = node.value;
          if (raw === "#record" || raw === "#record-update") {
            if (typeof node.typeName === "string" && node.typeName !== "") resolve(node, node.typeName, 3, false);
          } else {
            const name = typeof raw === "string" && raw.startsWith("step:") ? raw.slice(5) : raw;
            if (typeof name !== "string" || name === "") deny("name", node, "Cannot resolve a call with a missing or malformed target.");
            const dot = name.indexOf(".");
            if (dot > 0) {
              const receiver = name.slice(0, dot);
              if (!visible(receiver)) {
                if (Object.hasOwn(own, receiver) || Object.hasOwn(pluginAliases, receiver)) {
                  // The receiver is declared by this module.
                } else if (mod.deps.some(dep => Object.hasOwn(dep.declarations, receiver))) {
                  resolve(node, receiver, 2, false);
                } else if (!isDocumentedBuiltinName(receiver)) {
                  resolve(node, name, 1, false);
                }
              }
            } else resolve(node, name, 1, visible(name));
          }
        } else if (node.kind === "typeRef" && typeof node.value === "string") {
          for (const name of typeNames(node.value)) resolve(node, name, 2, false);
        }

        const next = [];
        if (VALUES.includes(node.kind)) {
          for (const child of list) next.push({ node: child, scope: current, parent: node });
          next.push({ declare: bindingName(node.value), scope: current });
        } else if (node.kind === "paramDecl") {
          current.names[bindingName(node.value)] = true;
          for (const child of list) next.push({ node: child, scope: current, parent: node });
        } else if (node.kind === "forEachStmt") {
          const loop = { parent: current, names: Object.create(null) };
          if (list.length > 0) next.push({ node: list[0], scope: current, parent: node });
          next.push({ declare: typeof node.value === "string" ? node.value : "", scope: loop });
          for (const child of list.slice(1)) next.push({ node: child, scope: loop, parent: node });
        } else {
          if (node.kind === "matchArm" && node.value !== "__guard__" && list.length === 2 && list[0]?.kind === "identifier" && typeof list[0].value === "string")
            current.names[list[0].value] = true;
          for (const child of list) next.push({ node: child, scope: current, parent: node });
        }
        for (let i = next.length - 1; i >= 0; i--) stack.push(next[i]);
      }
    }
    return [];
  } catch (error) {
    if (error instanceof Refusal) return [error.diagnostic];
    const [code, name] = CODES.module;
    return [{ code, name, severity: "error",
      message: "Cannot verify module imports because the import check could not be completed.",
      location: { file: currentFile, line: 1, column: 1 } }];
  }
}

function containsNestedName(ast, name) {
  const stack = [];
  for (const top of children(ast)) for (const child of children(top)) stack.push(child);
  const seen = new WeakSet();
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node || typeof node !== "object" || seen.has(node)) continue;
    seen.add(node);
    const d = declaration(node);
    if (d && d.name === name) return true;
    if (node.kind === "paramDecl" && bindingName(node.value) === name) return true;
    for (const child of children(node)) stack.push(child);
  }
  return false;
}
