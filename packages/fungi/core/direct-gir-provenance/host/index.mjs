// Verified direct GIR provenance.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { diagnosticEmissionK3, refuseParseErrors } from "../../diagnostic-emission-gate/host/index.mjs";
import { validateCoreSyntaxSafety } from "../../core-compiler/host/syntax-safety.mjs";
import { checkI32OverflowRanges } from "../../core-compiler/host/i32-range.mjs";
import { checkImmutableBindings } from "../../immutable-binding-integrity/host/index.mjs";
import { checkVerifiedImports } from "../../verified-import-resolution/host/index.mjs";
import { checkPluginCapabilityGrants } from "../../plugin-capability-grants/host/index.mjs";
import { checkMethodResolutionAndCallAbi } from "../../method-call-abi/host/index.mjs";
import {
  upgradeGirV1ToV2,
  downgradeGirV2ToV1,
  validateGirV2ProgramInvariantsK3,
  admitBoundBackendGirV2,
  verifyReleasedBackendGirV2,
} from "../../core-compiler/host/gir-v2.mjs";
import { verifyIncrementalArtifactReuse } from "../../incremental-compile/host/index.mjs";
import { normalizeCapability, capabilityToBitmask } from "../../core-compiler/host/effect-policy.mjs";
import { resolveGovernanceMode } from "../../core-compiler/host/governance-policy.mjs";
import { parseTypeString, resolveTypeId } from "../../core-compiler/host/type-policy.mjs";
import { deriveProgramEffects, recordedEffectCovered } from "./effects.mjs";
import { checkReturnTypes as deriveReturnTypeDiagnostics } from "./return-types.mjs";

export { deriveProgramEffects, recordedEffectCovered };

export const DIRECT_GIR_PROVENANCE_WASM_PIN = Object.freeze({
  bytes: 730,
  sha256: "0f64171e7d1c3083ad587c22f09ce963f34ae6fc976580955d4ba60e5e0e8b34",
  imports: 0,
});
const PINS = Object.freeze({
  "src/direct_gir_provenance.fungi": "6d4a8207757c620bc1f3923073d8115aeda5ffd50ec0229780d61564be41f547",
  "wasm/direct_gir_provenance.wat": "147bdc1afcb67fd6fd308ff1b06ea6931956b4cb96e9be952f2dd3ce43056e3c",
  "wasm/direct_gir_provenance.wasm": "0f64171e7d1c3083ad587c22f09ce963f34ae6fc976580955d4ba60e5e0e8b34"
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

export function buildEffectSummaries(flows, derived) {
  const summaries = [];
  for (let i = 0; i < flows.length; i++) {
    const f = flows[i];
    const rawEffects = Array.isArray(f.declaredEffects) ? f.declaredEffects : [];
    const normalized = [];
    let bitmask = 0;
    for (let j = 0; j < rawEffects.length; j++) {
      const cap = normalizeCapability(rawEffects[j]);
      if (cap) {
        normalized.push(cap);
        bitmask = bitmask | capabilityToBitmask(cap);
      }
    }
    summaries.push({
      flowName: f.name,
      qualifier: f.qualifier ?? "pure",
      declaredEffects: rawEffects,
      observedEffects: derived && Object.hasOwn(derived.observed, f.name) ? [...derived.observed[f.name]] : [],
      normalizedCapabilities: normalized,
      effectBitmask: bitmask,
      diagnostics: [],
    });
  }
  return summaries;
}

export function checkFlowSignatures(flows) {
  const diagnostics = [];
  for (let i = 0; i < flows.length; i++) {
    const f = flows[i];
    if (typeof f.returnType === "string" && f.returnType.trim() !== "") {
      const parsed = parseTypeString(f.returnType);
      const tid = resolveTypeId(parsed.base);
      if (tid === 0 && parsed.base !== "Void" && parsed.base !== "Unknown") {
        // User-defined nominal types (records/enums/aliases) are allowed in Stage-B programs.
      }
    }
  }
  return diagnostics;
}

export function checkReturnTypes(ast, flows, file = "input.fungi") {
  const diagnostics = deriveReturnTypeDiagnostics(ast, flows, file, comparison => {
    if (policy === undefined) policy = loadDirectGirProvenancePolicy();
    return policy.dpReturnTypeK3(comparison);
  }, comparison => {
    if (policy === undefined) policy = loadDirectGirProvenancePolicy();
    return policy.dpAssignmentTypeK3(comparison);
  }, comparison => {
    if (policy === undefined) policy = loadDirectGirProvenancePolicy();
    return policy.dpRecordTypeK3(comparison);
  }, comparison => {
    if (policy === undefined) policy = loadDirectGirProvenancePolicy();
    return policy.dpCompositeTypeK3(comparison);
  }, comparison => {
    if (policy === undefined) policy = loadDirectGirProvenancePolicy();
    return policy.dpCallBindingK3(comparison);
  }, comparison => {
    if (policy === undefined) policy = loadDirectGirProvenancePolicy();
    return policy.dpUnambiguousCallK3(comparison);
  });
  if (!Array.isArray(diagnostics)) throw new Error("return-type diagnostics are missing");
  return diagnostics;
}

export function checkGovernanceMode(mode) {
  let resolved;
  try {
    resolved = resolveGovernanceMode(mode ?? "production");
  } catch {
    resolved = undefined;
  }
  const diagnostics = [];
  const ok = Boolean(resolved && !resolved.optDownRejected && Array.isArray(resolved.diagnostics) &&
    resolved.diagnostics.every(d => !(d && d.severity === "error")));
  if (!ok) {
    const reasons = Array.isArray(resolved?.diagnostics) ? resolved.diagnostics.map(d => typeof d === "string" ? d : String(d?.message ?? "")) : [];
    diagnostics.push(Object.freeze({
      code: "FUNGI-CONFIG-GOV-001",
      name: "GOVERNANCE_MODE_REFUSED",
      severity: "error",
      message: "GIR withheld because the governance mode was refused." + (reasons.length > 0 ? " " + reasons.join(" ") : ""),
    }));
  }
  return { resolved, ok, diagnostics };
}

// Every supplied effect result is checked, including entries later replaced by a duplicate.
export function checkEffectResults(flows, effectResults, file = "input.fungi") {
  const diagnostics = [];
  const add = (code, name, message) => diagnostics.push(Object.freeze({ code, name, severity: "error", message, file }));
  if (effectResults === undefined || effectResults === null) return diagnostics;
  try {
    if (!Array.isArray(effectResults)) {
      add("FUNGI-GIR-EFFECT", "GIR_EFFECT_REFUSED", "GIR withheld because the effect results are not an array.");
      return diagnostics;
    }
    const list = flows ?? [];
    for (let i = 0; i < effectResults.length; i++) {
      const entry = Object.getOwnPropertyDescriptor(effectResults, String(i));
      if (!entry) continue;
      if (!Object.hasOwn(entry, "value")) {
        add("FUNGI-GIR-EFFECT", "GIR_EFFECT_REFUSED", "GIR withheld because an effect result is an accessor.");
        continue;
      }
      const result = entry.value;
      if (!result || typeof result !== "object" || typeof result.flowName !== "string") continue;
      const observedDescriptor = Object.getOwnPropertyDescriptor(result, "observedEffects");
      if (observedDescriptor && !Object.hasOwn(observedDescriptor, "value")) {
        add("FUNGI-GIR-EFFECT", "GIR_EFFECT_REFUSED", "GIR withheld because observed effects are an accessor.");
        continue;
      }
      const observed = result.observedEffects;
      if (observed === undefined || observed === null) continue;
      if (!Array.isArray(observed)) {
        add("FUNGI-GIR-EFFECT", "GIR_EFFECT_REFUSED", "GIR withheld because observed effects for flow '" + result.flowName + "' are not an array.");
        continue;
      }
      for (const flow of list) {
        if (flow.name !== result.flowName) continue;
        const declared = Array.isArray(flow.declaredEffects) ? flow.declaredEffects : [];
        for (let j = 0; j < observed.length; j++) {
          const d = Object.getOwnPropertyDescriptor(observed, String(j));
          if (!d || !Object.hasOwn(d, "value") || typeof d.value !== "string" || !declared.includes(d.value)) {
            const shown = d && Object.hasOwn(d, "value") && typeof d.value === "string" ? d.value : "<invalid>";
            add("FUNGI-GIR-EFFECT", "GIR_EFFECT_REFUSED", "GIR withheld because flow '" + result.flowName + "' reports effect '" + shown + "', which the flow does not declare.");
          }
        }
      }
    }
  } catch {
    add("FUNGI-GIR-EFFECT", "GIR_EFFECT_REFUSED", "GIR withheld because the effect results could not be read.");
  }
  return diagnostics;
}

export function verifyDirectEmission(ast, flows, opts, reparse, effectResults = [], candidateGir = undefined) {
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
  const importDiagnostics = checkVerifiedImports(ast, record.file ?? "input.fungi", { parse: reparse, structure: girStructureDiagnostic });
  if (!Array.isArray(importDiagnostics)) refuse("GIR withheld because import diagnostics are missing.");
  const pluginDiagnostics = checkPluginCapabilityGrants(ast, record.file ?? "input.fungi", { parse: reparse, structure: girStructureDiagnostic, ...(opts?.pluginPolicy ?? {}) });
  if (!Array.isArray(pluginDiagnostics)) refuse("GIR withheld because plugin capability diagnostics are missing.");
  const callAbiDiagnostics = checkMethodResolutionAndCallAbi(ast, record.file ?? "input.fungi", opts?.callAbiPolicy ?? {});
  if (!Array.isArray(callAbiDiagnostics)) refuse("GIR withheld because method resolution and call ABI diagnostics are missing.");
  const postOptDiagnostics = [];
  const incrementalDiagnostics = [];
  if (opts?.incrementalCacheEntry !== undefined) {
    const incReuse = verifyIncrementalArtifactReuse(opts.incrementalCacheEntry, opts?.incrementalExpected ?? {}, {
      file: record.file ?? "input.fungi",
      computeGirHash: opts?.computeGirHash,
    });
    if (!incReuse || !incReuse.ok) {
      incrementalDiagnostics.push(...(incReuse?.diagnostics ?? [{ code: "FUNGI-INC-004", severity: "error", message: "GIR withheld because incremental artifact reuse verification failed." }]));
    }
  }
  const checkedBindings = [...bindingDiagnostics, ...importDiagnostics, ...pluginDiagnostics, ...callAbiDiagnostics, ...postOptDiagnostics, ...incrementalDiagnostics];
  const file = record.file ?? "input.fungi";
  let derived;
  let typeDiagnostics;
  let effectDiagnostics;
  let governance;
  try {
    typeDiagnostics = [...checkFlowSignatures(flows ?? [])];
    // Preserve the root-cause diagnostic for undeclared or invalid bindings; emission is still refused below.
    if (diagnosticEmissionK3(checkedBindings) === 1) typeDiagnostics.push(...checkReturnTypes(ast, flows ?? [], file));
    derived = deriveProgramEffects(ast, flows ?? [], file);
    buildEffectSummaries(flows ?? [], derived);
    effectDiagnostics = checkEffectResults(flows ?? [], effectResults, file);
    governance = checkGovernanceMode(opts?.governanceMode);
  } catch {
    refuse("GIR withheld because type-signature, effect or governance checks could not be completed.");
  }
  if (!Array.isArray(typeDiagnostics) || !Array.isArray(effectDiagnostics) || !governance || !Array.isArray(governance.diagnostics))
    refuse("GIR withheld because type-signature, effect or governance diagnostics are missing.");
  if (!derived || !Array.isArray(derived.diagnostics)) refuse("GIR withheld because derived effect diagnostics are missing.");
  if (policy === undefined) policy = loadDirectGirProvenancePolicy();
  const derivedVerdict = policy.dpExitK3(policy.dpDerivedEffectsK3(diagnosticEmissionK3(derived.diagnostics) === 1 ? 1 : -1));
  if (derivedVerdict !== 1) {
    refuse("GIR withheld because the program performs forbidden or undeclared effects.",
      derived.diagnostics.length > 0 ? derived.diagnostics : [{ code: "FUNGI-EFFECT-003", severity: "error", message: "GIR withheld because derived effects could not be verified." }]);
  }

  const stageDiagnostics = [...typeDiagnostics, ...effectDiagnostics, ...governance.diagnostics];
  if (policy === undefined) policy = loadDirectGirProvenancePolicy();
  const stageVerdict = policy.dpExitK3(policy.dpReleaseK3(
    diagnosticEmissionK3(typeDiagnostics) === 1 ? 1 : -1,
    diagnosticEmissionK3(effectDiagnostics) === 1 ? 1 : -1,
    governance.ok === true && diagnosticEmissionK3(governance.diagnostics) === 1 ? 1 : -1,
  ));
  if (stageVerdict !== 1) {
    const refused = stageDiagnostics.filter(d => diagnosticEmissionK3([d]) !== 1);
    refuse("GIR withheld because type-signature, effect or governance validation failed.", refused.length > 0 ? refused : [{
      code: "FUNGI-GIR-PROVENANCE", severity: "error", message: "GIR withheld because type-signature, effect or governance validation failed.",
    }]);
  }

  const diagnostics = [...originalErrors, ...safetyDiagnostics, ...rangeDiagnostics, ...checkedBindings];
  const valid = diagnosticEmissionK3(diagnostics) === 1;
  if (check(true, true, valid ? 1 : 0) !== 1) {
    refuse("GIR withheld because syntax-safety or range validation failed.", diagnostics.filter(d => diagnosticEmissionK3([d]) !== 1));
  }

  // Slice 87: mandatory bound VerifiedUnit gate on every direct GIR release.
  const backendTarget = typeof opts?.backendTarget === "string" ? opts.backendTarget : "gir";
  if (!candidateGir || typeof candidateGir !== "object") {
    refuse("GIR withheld because the canonical candidate GIR is missing.", [
      { code: "FUNGI-OPT-004", severity: "error", message: "GIR withheld because the canonical candidate GIR is missing.", file },
    ]);
  }
  let canonicalGirV2;
  try {
    canonicalGirV2 = upgradeGirV1ToV2(candidateGir);
  } catch {
    refuse("GIR withheld because canonical GIR v2 upgrade failed.", [
      { code: "FUNGI-OPT-001", severity: "error", message: "GIR withheld because canonical GIR v2 upgrade failed.", file },
    ]);
  }
  const bound = admitBoundBackendGirV2({
    canonicalGirV2,
    postOptRewrite: opts?.postOptRewrite,
    verifiedUnit: opts?.verifiedUnit,
    backendTarget,
    file,
    declaredHashes: [opts?.expectedAfterHash],
    allowFreshIdentity: false,
    requestOptions: opts,
    reverifyGirV2: validateGirV2ProgramInvariantsK3,
  });
  if (!bound || !bound.ok || !bound.verifiedUnit) {
    const diags = Array.isArray(bound?.diagnostics) && bound.diagnostics.length > 0
      ? bound.diagnostics
      : [{ code: "FUNGI-OPT-004", severity: "error", message: "GIR withheld because VerifiedUnit binding failed.", file }];
    refuse("GIR withheld because post-optimization VerifiedUnit binding failed.", diags);
  }
  let emittedGir = candidateGir;
  if (bound.changed) {
    try {
      emittedGir = downgradeGirV2ToV1(bound.girV2);
    } catch {
      refuse("GIR withheld because the verified GIR v2 rewrite cannot be emitted consistently as GIR v1.", [
        { code: "FUNGI-OPT-004", severity: "error", message: "GIR withheld because the verified GIR v2 rewrite cannot be emitted consistently as GIR v1.", file },
      ]);
    }
  }
  let releasedGirV2;
  try {
    const reupgraded = upgradeGirV1ToV2(emittedGir);
    releasedGirV2 = bound.changed ? { ...reupgraded, sourceV1Hash: canonicalGirV2.sourceV1Hash } : reupgraded;
  } catch {
    refuse("GIR withheld because released GIR could not be reverified as GIR v2.", [
      { code: "FUNGI-OPT-004", severity: "error", message: "GIR withheld because released GIR could not be reverified as GIR v2.", file },
    ]);
  }
  const releaseCheck = verifyReleasedBackendGirV2(bound.verifiedUnit, releasedGirV2, backendTarget, file);
  if (!releaseCheck || !releaseCheck.ok) {
    const diags = Array.isArray(releaseCheck?.diagnostics) && releaseCheck.diagnostics.length > 0
      ? releaseCheck.diagnostics
      : [{ code: "FUNGI-OPT-004", severity: "error", message: "GIR withheld because emitted GIR does not match the VerifiedUnit.", file }];
    refuse("GIR withheld because emitted GIR does not match the VerifiedUnit.", diags);
  }
  return Object.freeze({ ok: true, gir: emittedGir, verifiedUnit: bound.verifiedUnit });
}
