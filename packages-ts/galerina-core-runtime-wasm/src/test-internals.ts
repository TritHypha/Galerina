/** Repository test harness only; deliberately excluded from package exports. */
export * from "./index.js";
export {
  createHostRuntime,
  admitAndInstantiate,
  invokeAdmittedExport,
} from "./wasm-runtime.js";
export { createLowLevelWasmExecutor, createBorderSafeRuntimeDeps } from "./seam-adapters.js";
export type { HostRuntime, AdmissionResult } from "./wasm-runtime.js";
