// core-root.mjs — thin ESM host adapter for Galerina Core Root (@galerina/core).
//
// Diagnostic severity, error-count, trace-status/decision, v1 scope classification,
// v1 scope admission, and production-maturity claim K3 verdicts execute inside the
// compiled zero-import .wasm modules built from packages/fungi/core/core-root/src/*.fungi.

import { readFileSync } from "node:fs";
import * as legacyCore from "../../../../../archive-ts-packages/galerina-core/dist/index.js";

function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`core-root: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  diagnostic: loadWasm("diagnostic_policy"),
  v1Scope: loadWasm("v1_scope_policy"),
});

const b = (cond) => (cond ? 1 : 0);

const SEV_TO_CODE = { info: 0, warning: 1, error: 2 };
const CLASS_CODE_TO_NAME = ["unknown", "admitted", "post_v1", "excluded_from_core"];

export const CONTENT_BLOCK_TYPES = legacyCore.CONTENT_BLOCK_TYPES;
export const V1_SCOPE_SCHEMA = legacyCore.V1_SCOPE_SCHEMA;
export const MATURITY_CHECKLIST_PATH = legacyCore.MATURITY_CHECKLIST_PATH;
export const V1_ADMITTED_TARGETS = legacyCore.V1_ADMITTED_TARGETS;
export const V1_POST_TARGETS = legacyCore.V1_POST_TARGETS;
export const V1_POST_DOMAIN_PACKAGES = legacyCore.V1_POST_DOMAIN_PACKAGES;
export const EXCLUDED_FROM_CORE = legacyCore.EXCLUDED_FROM_CORE;

export function createCompilerDiagnostic(code, name, severity, message, location, suggestedFix) {
  const sevCode = Object.prototype.hasOwnProperty.call(SEV_TO_CODE, severity) ? SEV_TO_CODE[severity] : -1;
  if (wasm.diagnostic.severityVerdictK3(sevCode) !== 1) {
    throw new Error(`Invalid diagnostic severity: ${String(severity)}`);
  }
  return {
    code,
    name,
    severity,
    message,
    ...(location === undefined ? {} : { location }),
    ...(suggestedFix === undefined ? {} : { suggestedFix }),
  };
}

export function hasErrors(diagnostics) {
  let errCount = 0;
  for (const d of diagnostics) {
    const code = Object.prototype.hasOwnProperty.call(SEV_TO_CODE, d.severity) ? SEV_TO_CODE[d.severity] : -1;
    if (wasm.diagnostic.severityMatchesFilter(code, 2) === 1) errCount++;
  }
  return wasm.diagnostic.hasErrorsVerdictK3(errCount) === -1;
}

export function filterBySeverity(diagnostics, severity) {
  const filterCode = Object.prototype.hasOwnProperty.call(SEV_TO_CODE, severity) ? SEV_TO_CODE[severity] : -1;
  return diagnostics.filter((d) => {
    const dCode = Object.prototype.hasOwnProperty.call(SEV_TO_CODE, d.severity) ? SEV_TO_CODE[d.severity] : -1;
    return wasm.diagnostic.severityMatchesFilter(dCode, filterCode) === 1;
  });
}

export function classifyV1Scope(token) {
  const isAdmitted = V1_ADMITTED_TARGETS.includes(token);
  const isPostV1 = V1_POST_TARGETS.includes(token) || V1_POST_DOMAIN_PACKAGES.includes(token);
  const isExcluded = EXCLUDED_FROM_CORE.includes(token);
  const code = wasm.v1Scope.scopeClassCode(b(isAdmitted), b(isPostV1), b(isExcluded));
  return CLASS_CODE_TO_NAME[code] ?? "unknown";
}

function asToken(value) {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function claimProductionMaturity(input) {
  const path = asToken(input?.checklistPath) ?? "";
  const code = wasm.v1Scope.maturityClaimCode(b(path === MATURITY_CHECKLIST_PATH), b(input?.claimed === false));
  const verdict = wasm.v1Scope.maturityClaimVerdictK3(b(path === MATURITY_CHECKLIST_PATH), b(input?.claimed === false));
  if (code === 1) {
    return Object.freeze({
      schema: V1_SCOPE_SCHEMA,
      status: "REFUSED",
      token: path,
      scopeClass: "unknown",
      v1Core: false,
      diagnostics: Object.freeze([
        Object.freeze({
          code: "Galerina_CORE_V1_MATURITY_CHECKLIST",
          severity: "error",
          message: "Production-maturity claims must use docs/language-core-maturity-roadmap.md as the checklist.",
          path: "checklistPath",
        }),
      ]),
    });
  }
  if (code === 2 || verdict !== 1) {
    return Object.freeze({
      schema: V1_SCOPE_SCHEMA,
      status: "REFUSED",
      token: path,
      scopeClass: "admitted",
      v1Core: false,
      diagnostics: Object.freeze([
        Object.freeze({
          code: "Galerina_CORE_V1_MATURITY_CLAIM",
          severity: "error",
          message: "This package must not claim production maturity; the checklist is a gate, not a clearance.",
          path: "claimed",
        }),
      ]),
    });
  }
  return Object.freeze({
    schema: V1_SCOPE_SCHEMA,
    status: "ADMITTED",
    token: path,
    scopeClass: "admitted",
    v1Core: true,
    diagnostics: Object.freeze([]),
  });
}

// Wrap any v1 scope admission decision through the pure WASM verdict gate.
export function gateV1ScopeDecision(rawDecision, rawInput) {
  const tokenPresent = asToken(rawInput) !== undefined;
  const classCode = CLASS_CODE_TO_NAME.indexOf(rawDecision.scopeClass);
  const wasmAllowed = wasm.v1Scope.scopeDecisionAllowed(b(tokenPresent), classCode) === 1;
  const verdict = wasm.v1Scope.scopeAdmissionVerdictK3(b(tokenPresent), classCode);
  const admitted = wasmAllowed && verdict === 1 && rawDecision.diagnostics.length === 0;
  return Object.freeze({
    ...rawDecision,
    status: admitted ? "ADMITTED" : "REFUSED",
    v1Core: admitted,
  });
}

export function admitV1CoreTarget(target) {
  return gateV1ScopeDecision(legacyCore.admitV1CoreTarget(target), target);
}

export function admitV1CorePackage(name) {
  return gateV1ScopeDecision(legacyCore.admitV1CorePackage(name), name);
}

export function admitV1CoreLogicType(name) {
  return gateV1ScopeDecision(legacyCore.admitV1CoreLogicType(name), name);
}

export function admitV1SyntaxFamily(name) {
  return gateV1ScopeDecision(legacyCore.admitV1SyntaxFamily(name), name);
}

export function admitV1MatchForm(name) {
  return gateV1ScopeDecision(legacyCore.admitV1MatchForm(name), name);
}

export function admitV1PatternFamily(name) {
  return gateV1ScopeDecision(legacyCore.admitV1PatternFamily(name), name);
}

export function admitV1BindingKind(name) {
  return gateV1ScopeDecision(legacyCore.admitV1BindingKind(name), name);
}

export function admitV1Visibility(name) {
  return gateV1ScopeDecision(legacyCore.admitV1Visibility(name), name);
}

export function admitV1ConsoleMode(name) {
  return gateV1ScopeDecision(legacyCore.admitV1ConsoleMode(name), name);
}

export function admitV1ComputeSelector(name) {
  return gateV1ScopeDecision(legacyCore.admitV1ComputeSelector(name), name);
}

export function admitV1JwtAlgorithm(name) {
  return gateV1ScopeDecision(legacyCore.admitV1JwtAlgorithm(name), name);
}

export function admitV1ApiPolicyFamily(name) {
  return gateV1ScopeDecision(legacyCore.admitV1ApiPolicyFamily(name), name);
}

export function admitV1CryptoPolicyReport(name) {
  return gateV1ScopeDecision(legacyCore.admitV1CryptoPolicyReport(name), name);
}

export function admitV1HardwareProofFlag(name) {
  return gateV1ScopeDecision(legacyCore.admitV1HardwareProofFlag(name), name);
}

export function admitV1PqWarning(name) {
  return gateV1ScopeDecision(legacyCore.admitV1PqWarning(name), name);
}
