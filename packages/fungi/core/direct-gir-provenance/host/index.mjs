// Verified direct GIR provenance.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { diagnosticEmissionK3, refuseParseErrors } from "../../diagnostic-emission-gate/host/index.mjs";
import { validateCoreSyntaxSafety } from "../../core-compiler/host/syntax-safety.mjs";
import { checkI32OverflowRanges } from "../../core-compiler/host/i32-range.mjs";
import { checkImmutableBindings } from "../../immutable-binding-integrity/host/index.mjs";

export const DIRECT_GIR_PROVENANCE_WASM_PIN = Object.freeze({
  bytes: 238,
  sha256: "7deaa76aebe452904295208858990f85510302e87d96535cde7a5b0119965594",
  imports: 0,
});
const PINS = Object.freeze({
  "src/direct_gir_provenance.fungi": "d8d163e33e035f841bd3704eb731dc1a46009e6ad1235c4653459f38386abec3",
  "wasm/direct_gir_provenance.wat": "e4661430fef0e25f9a10975626abf6320aa30d2568edef90805862a77c860042",
  "wasm/direct_gir_provenance.wasm": "7deaa76aebe452904295208858990f85510302e87d96535cde7a5b0119965594"
});

function fail(reason) {
  throw new Error("direct-gir-provenance: " + reason);
}

export function loadDirectGirProvenancePolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch");
    if (name === "wasm/direct_gir_provenance.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== DIRECT_GIR_PROVENANCE_WASM_PIN.bytes) fail("artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) fail("WASM imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

let policy;
function check(provenance, unchanged, validated) {
  if (policy === undefined) policy = loadDirectGirProvenancePolicy();
  return policy.dpExitK3(policy.dpCheckK3(provenance ? 1 : 0, unchanged ? 1 : 0, validated));
}

// Private parser records cannot be forged by adding properties to an AST.
const records = new WeakMap();

function canonical(value, active) {
  if (value === undefined) return "u";
  if (value === null) return "null";
  const type = typeof value;
  if (type === "number" && !Number.isFinite(value)) throw new Error("non-finite AST value");
  if (type === "string" || type === "number" || type === "boolean") return type[0] + JSON.stringify(value);
  if (type === "bigint") return "B" + String(value);
  if (type !== "object") throw new Error("unsupported AST value");
  if (active.includes(value)) throw new Error("cyclic AST value");
  const array = Array.isArray(value);
  const proto = Object.getPrototypeOf(value);
  if (array ? proto !== Array.prototype : (proto !== Object.prototype && proto !== null)) throw new Error("unsupported AST object");
  const keys = [];
  for (const key of Reflect.ownKeys(value)) {
    if (array && key === "length") continue;
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (typeof key !== "string" || !d || !d.enumerable || !Object.hasOwn(d, "value")) throw new Error("unsupported AST property");
    if (array) {
      const index = Number(key);
      if (!Number.isInteger(index) || index < 0 || index >= value.length || String(index) !== key) throw new Error("unsupported AST array property");
    }
    keys.push(key);
  }
  active.push(value);
  let out;
  if (array) {
    const parts = [];
    for (let i = 0; i < value.length; i++) {
      const d = Object.getOwnPropertyDescriptor(value, String(i));
      parts.push(canonical(d ? d.value : undefined, active));
    }
    out = "[" + parts.join(",") + "]";
  } else {
    out = "{" + keys.sort().map(k => JSON.stringify(k) + ":" + canonical(Object.getOwnPropertyDescriptor(value, k).value, active)).join(",") + "}";
  }
  active.pop();
  return out;
}

function fingerprint(value) {
  try {
    return createHash("sha256").update(canonical(value, [])).digest("hex");
  } catch {
    return undefined;
  }
}

export function recordParsedProgram(ast, flows, source, file, options) {
  if (!ast || typeof ast !== "object") return ast;
  records.set(ast, Object.freeze({
    source,
    file,
    requireVersionHeader: options?.requireVersionHeader === true,
    ast: fingerprint(ast),
    flows: fingerprint(flows ?? []),
    parseErrors: Object.hasOwn(ast, "parseErrors") ? Object.freeze((Array.isArray(ast.parseErrors) ? ast.parseErrors : []).map(e => Object.freeze({ ...e }))) : undefined,
  }));
  return ast;
}

function refuse(message, diagnostics = []) {
  const first = diagnostics.find(d => d && d.severity === "error") ?? diagnostics[0];
  const error = new Error(message);
  error.code = first && typeof first.code === "string" ? first.code : "FUNGI-GIR-PROVENANCE";
  error.diagnostics = diagnostics;
  error.diagnosticGate = true;
  throw error;
}

// Each nested object or array adds one level. The deepest tracked corpus program is far below this.
export const GIR_STRUCTURE_LIMITS = Object.freeze({ depth: 3072, expanded: 2000000 });

function inspectGraph(root) {
  if (root === null || typeof root !== "object") return 1;
  const done = new WeakMap();
  const active = new WeakSet();
  const stack = [{ value: root, depth: 0, exit: false }];
  let edges = 0;
  try {
    while (stack.length > 0) {
      const item = stack.pop();
      const value = item.value;
      if (item.exit) {
        let height = 0;
        let size = 1;
        for (const child of item.children) {
          const summary = done.get(child);
          if (summary === undefined) return 0;
          if (summary.height + 1 > height) height = summary.height + 1;
          size += summary.size;
          if (size > GIR_STRUCTURE_LIMITS.expanded) return 4;
        }
        if (item.depth + height > GIR_STRUCTURE_LIMITS.depth) return 3;
        active.delete(value);
        done.set(value, { height, size });
        continue;
      }
      if (active.has(value)) return 2;
      if (item.depth > GIR_STRUCTURE_LIMITS.depth) return 3;
      const previous = done.get(value);
      if (previous !== undefined) {
        if (item.depth + previous.height > GIR_STRUCTURE_LIMITS.depth) return 3;
        continue;
      }
      const array = Array.isArray(value);
      const proto = Object.getPrototypeOf(value);
      if (array ? proto !== Array.prototype : (proto !== Object.prototype && proto !== null)) return 5;
      const children = [];
      for (const key of Reflect.ownKeys(value)) {
        if (array && key === "length") continue;
        const d = Object.getOwnPropertyDescriptor(value, key);
        if (!d || !Object.hasOwn(d, "value")) return 5;
        const child = d.value;
        if (child !== null && typeof child === "object") {
          edges += 1;
          if (edges > GIR_STRUCTURE_LIMITS.expanded) return 4;
          children.push(child);
        }
      }
      active.add(value);
      stack.push({ value, depth: item.depth, exit: true, children });
      for (let i = children.length - 1; i >= 0; i--) stack.push({ value: children[i], depth: item.depth + 1, exit: false });
    }
  } catch {
    return 5;
  }
  return 1;
}

// Iterative preflight: runs before any other traversal of the AST or its flows.
export function girStructureDiagnostic(ast, flows, file = "input.fungi") {
  const inputs = [["program AST", ast], ["flows", flows]];
  for (const [label, input] of inputs) {
    const structure = inspectGraph(input);
    if (policy === undefined) policy = loadDirectGirProvenancePolicy();
    if (policy.dpExitK3(policy.dpStructureK3(structure)) === 1) continue;
    let code = "FUNGI-GIR-STRUCTURE";
    let name = "GIR_STRUCTURE_REFUSED";
    let reason = "contains an unsupported or unreadable object or property";
    if (structure === 2) {
      code = "FUNGI-GIR-CYCLE";
      name = "GIR_CYCLIC_STRUCTURE";
      reason = "contains a cycle";
    } else if (structure === 3) {
      code = "FUNGI-GIR-DEPTH";
      name = "GIR_DEPTH_LIMIT";
      reason = "exceeds the maximum nesting depth of " + GIR_STRUCTURE_LIMITS.depth;
    } else if (structure === 4) {
      code = "FUNGI-GIR-SIZE";
      name = "GIR_SIZE_LIMIT";
      reason = "exceeds the maximum traversal size of " + GIR_STRUCTURE_LIMITS.expanded + " objects";
    }
    return Object.freeze({
      code, name, severity: "error",
      message: "GIR withheld because the " + label + " " + reason + ".",
      file: typeof file === "string" ? file : "input.fungi",
    });
  }
  return undefined;
}

export function assertGirStructure(ast, flows, file = "input.fungi") {
  const diagnostic = girStructureDiagnostic(ast, flows, file);
  if (diagnostic !== undefined) refuse(diagnostic.message, [diagnostic]);
  return 1;
}

export function verifyDirectEmission(ast, flows, opts, reparse) {
  let record = ast && typeof ast === "object" ? records.get(ast) : undefined;
  let originalErrors = [];
  if (opts && Object.hasOwn(opts, "source")) {
    if (typeof opts.source !== "string") refuse("GIR withheld because the supplied source is not a string.");
    const parsed = reparse(opts.source, opts.file ?? "input.fungi", { requireVersionHeader: opts.requireVersionHeader === true });
    const supplied = records.get(parsed.ast);
    if (record && (record.ast !== supplied?.ast || record.flows !== supplied?.flows))
      refuse("GIR withheld because the supplied source does not match the parsed program.");
    record = supplied;
    originalErrors = parsed.diagnostics ?? [];
    refuseParseErrors(parsed.ast);
  }
  if (!record) refuse("GIR withheld because the program AST has no parser provenance. Parse the source again or supply the original source.");
  if (record.parseErrors !== undefined) {
    const first = record.parseErrors[0];
    refuse(first ? "GIR withheld because the program has errors: " + first.message : "GIR withheld because the program has errors.",
      record.parseErrors.length > 0 ? [...record.parseErrors] : [{ code: "FUNGI-PARSE-001", severity: "error", message: "Invalid diagnostic." }]);
  }

  const astHash = fingerprint(ast);
  const flowHash = fingerprint(flows ?? []);
  const unchanged = astHash !== undefined && flowHash !== undefined && astHash === record.ast && flowHash === record.flows;
  if (!unchanged) {
    check(true, false, 0);
    refuse("GIR withheld because the program AST or its flows differ from the parsed source.");
  }

  const text = record.source.replaceAll("\r\n", "\n");
  const safety = validateCoreSyntaxSafety({ text, file: record.file ?? "input.fungi" });
  const safetyDiagnostics = Array.isArray(safety) ? safety : safety?.diagnostics;
  const ranges = checkI32OverflowRanges(ast, { strictUnknownAsError: opts?.strictUnknownAsError === true });
  const rangeDiagnostics = ranges?.diagnostics;
  if (!Array.isArray(safetyDiagnostics) || !Array.isArray(rangeDiagnostics))
    refuse("GIR withheld because validation diagnostics are missing.");
  const bindingDiagnostics = checkImmutableBindings(ast, record.file ?? "input.fungi");
  if (!Array.isArray(bindingDiagnostics)) refuse("GIR withheld because binding diagnostics are missing.");
  const diagnostics = [...originalErrors, ...safetyDiagnostics, ...rangeDiagnostics, ...bindingDiagnostics];
  const valid = diagnosticEmissionK3(diagnostics) === 1;
  if (check(true, true, valid ? 1 : 0) !== 1) {
    refuse("GIR withheld because syntax-safety or range validation failed.", diagnostics.filter(d => diagnosticEmissionK3([d]) !== 1));
  }
  return 1;
}
