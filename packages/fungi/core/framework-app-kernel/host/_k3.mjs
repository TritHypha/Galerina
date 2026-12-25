// _k3.mjs - Zero-import WASM K3 policy loader for @galerina/framework-app-kernel.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");
const UTF8_ENCODER = new TextEncoder();

function loadWasm(name) {
  const bytes = fs.readFileSync(path.join(WASM_DIR, name + ".wasm"));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(name + ".wasm must have 0 imports");
  }
  return new WebAssembly.Instance(mod).exports;
}

export const policy = loadWasm("framework_app_kernel_policy");
export const idempotencyPolicy = loadWasm("idempotency_replay_policy");
export const rateLimitPolicy = loadWasm("rate_limit_workload_policy");
export const authBoundaryPolicy = loadWasm("auth_provider_boundary");
export const requestValidationPolicy = loadWasm("request_validation_policy");
export const scopeRolePolicy = loadWasm("scope_role_policy");
export const structuredAwaitPolicy = loadWasm("structured_await_policy");
export const queueJobContractPolicy = loadWasm("queue_job_contract");
export const registryDurabilityAdmissionPolicy = loadWasm("registry_durability_admission");
export const routePolicy = loadWasm("route_policy");
export const typedApiBoundaryPolicy = loadWasm("typed_api_boundary");
export const runtimeAuditReportPolicy = loadWasm("runtime_audit_report_format");
export const registryTokenValidators = loadWasm("registry_token_validators");
export const wasmModules = Object.freeze({
  policy,
  idempotencyPolicy,
  rateLimitPolicy,
  authBoundaryPolicy,
  requestValidationPolicy,
  scopeRolePolicy,
  structuredAwaitPolicy,
  queueJobContractPolicy,
  registryDurabilityAdmissionPolicy,
  routePolicy,
  typedApiBoundaryPolicy,
  runtimeAuditReportPolicy,
  registryTokenValidators,
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
export function k3if(condition) {
  return policy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// Fail-closed i32 range guard before passing untrusted JS numbers to WASM i32 parameters.
export function isSafeI32(value) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= -2147483648 && value <= 2147483647;
}

// Validate a UTF-8 string through a zero-import Slice.readU8 WASM K3 flow and scrub scratch memory.
export function evalSliceK3(wasmExports, fnName, value, maxBytes) {
  if (typeof value !== "string") return -1;
  const bytes = UTF8_ENCODER.encode(value);
  if (bytes.length > maxBytes) return -1;
  const mem = new Uint8Array(wasmExports.memory.buffer);
  if (bytes.length > mem.length) return 0;
  if (bytes.length > 0) mem.set(bytes, 0);
  const verdict = wasmExports[fnName](0, bytes.length);
  if (bytes.length > 0) mem.fill(0, 0, bytes.length);
  return verdict;
}
