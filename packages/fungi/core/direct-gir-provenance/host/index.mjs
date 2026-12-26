// Verified direct GIR provenance.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { diagnosticEmissionK3, refuseParseErrors } from "../../diagnostic-emission-gate/host/index.mjs";
import { validateCoreSyntaxSafety } from "../../core-compiler/host/syntax-safety.mjs";
import { checkI32OverflowRanges } from "../../core-compiler/host/i32-range.mjs";
import { checkImmutableBindings } from "../../immutable-binding-integrity/host/index.mjs";

export const DIRECT_GIR_PROVENANCE_WASM_PIN = Object.freeze({
  bytes: 141,
  sha256: "347499ca404893219ca0ac3d876a39fda0af3382b4961533b703b30e8ce35dbf",
  imports: 0,
});
const PINS = Object.freeze({
  "src/direct_gir_provenance.fungi": "c0b162ee91fd654fdd4429dab65f660d0122f64446372caecd04147e99f6d595",
  "wasm/direct_gir_provenance.wat": "694e54f86cb3b320b2a4416132975791e2f530f394420f86304ca273eb964fe4",
  "wasm/direct_gir_provenance.wasm": "347499ca404893219ca0ac3d876a39fda0af3382b4961533b703b30e8ce35dbf"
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
