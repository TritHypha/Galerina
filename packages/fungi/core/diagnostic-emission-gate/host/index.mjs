// Verified diagnostic emission gate.
import fs from "node:fs";
import { createHash } from "node:crypto";

export const DIAGNOSTIC_EMISSION_GATE_WASM_PIN = Object.freeze({
  bytes: 123,
  sha256: "03f00dca2aa8bd8e129b3fd4860273e98a0da44b9e63afc8fb302a93775f768e",
  imports: 0,
});
const PINS = Object.freeze({
  "src/diagnostic_emission_gate.fungi": "c76a070f0af0999055b517fa7e82614d07b0ccc3d9bebcf5e42b9343ad3610f7",
  "wasm/diagnostic_emission_gate.wat": "219a40ac153b5462c8a5fddd825d3b2ded0370e5cdfbf94746c7aba88011533a",
  "wasm/diagnostic_emission_gate.wasm": "03f00dca2aa8bd8e129b3fd4860273e98a0da44b9e63afc8fb302a93775f768e"
});

function fail(reason) {
  throw new Error("diagnostic-emission-gate: " + reason);
}

export function loadDiagnosticEmissionGatePolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch");
    if (name === "wasm/diagnostic_emission_gate.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== DIAGNOSTIC_EMISSION_GATE_WASM_PIN.bytes) fail("artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) fail("WASM imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

let policy;
function check(severity) {
  if (policy === undefined) policy = loadDiagnosticEmissionGatePolicy();
  return policy.dgExitK3(policy.dgCheckK3(severity));
}

// Returns +1 only when every diagnostic is a warning or informational.
export function diagnosticEmissionK3(diagnostics) {
  if (!Array.isArray(diagnostics)) return -1;
  let verdict = 1;
  for (let i = 0; i < diagnostics.length; i++) {
    const d = diagnostics[i];
    let severity = 0;
    if (d && typeof d === "object") {
      if (d.severity === "error") severity = 1;
      else if (d.severity === "warning") severity = 2;
      else if (d.severity === "info") severity = 3;
    }
    if (check(severity) !== 1) verdict = -1;
  }
  return verdict;
}

// Record errors on the parsed program so that direct GIR emission also refuses it.
export function markParseErrors(ast, diagnostics) {
  if (diagnosticEmissionK3(diagnostics) === 1) return ast;
  const errors = diagnostics.filter(d => diagnosticEmissionK3([d]) !== 1)
    .map(d => ({ code: typeof d?.code === "string" ? d.code : "FUNGI-PARSE-001",
      severity: "error", message: typeof d?.message === "string" ? d.message : "Invalid diagnostic." }));
  if (ast && typeof ast === "object") {
    Object.defineProperty(ast, "parseErrors", {
      value: Object.freeze(errors.map(e => Object.freeze(e))),
      enumerable: true, writable: false, configurable: false,
    });
  }
  return ast;
}

export function refuseParseErrors(ast) {
  if (!ast || typeof ast !== "object" || !("parseErrors" in ast)) return;
  const errors = Array.isArray(ast.parseErrors) ? ast.parseErrors : [];
  const first = errors[0];
  const error = new Error(first && typeof first.message === "string"
    ? "GIR withheld because the program has errors: " + first.message
    : "GIR withheld because the program has errors.");
  error.code = first && typeof first.code === "string" ? first.code : "FUNGI-PARSE-001";
  error.diagnostics = errors;
  error.diagnosticGate = true;
  throw error;
}
