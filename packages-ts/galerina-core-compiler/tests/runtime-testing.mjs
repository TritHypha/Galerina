// Test-only access to interpreter/WASM primitives. Product code imports the package root.
export * from "../dist/index.js";
export { executeFlow, tryPureFlowSync, executeFlowSync } from "../dist/interpreter.js";
export { executeWASMFlow } from "../dist/wat-assembler.js";
export {
  WAT_HEAP_BASE,
  createHostRuntime,
  admitAndInstantiate,
  invokeAdmittedExport,
  createLowLevelWasmExecutor,
} from "../../galerina-core-runtime-wasm/dist/test-internals.js";
