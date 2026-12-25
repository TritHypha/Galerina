import { k3if } from "./_k3.mjs";
/**
 * @galerina/ext-bridge-cpp — native CPU/GPU execution bridges for the Tower
 *
 * The first real implementations of the InferenceBridge contract defined in
 * @galerina/tower-citizen. Brings BitNet ternary kernels (MIT, <GitHub>\BitNet)
 * to the governed runtime, with the native addon as a documented seam and the
 * TPLSimulator as the deterministic fallback.
 */
export { BitNetCpuBridge } from "./bitnet-cpu-bridge.mjs";
export { BitNetGpuBridge } from "./bitnet-gpu-bridge.mjs";
export { detectCpu, detectGpu } from "./hardware-detect.mjs";
export { loadNativeAddon, snapshotAddonFile, stageAddonBytes, MAX_ADDON_BYTES, } from "./addon-loader.mjs";
import { BitNetCpuBridge } from "./bitnet-cpu-bridge.mjs";
import { BitNetGpuBridge } from "./bitnet-gpu-bridge.mjs";
/**
 * Build the best available ternary bridge for this machine:
 *   - GPU bridge if an NVIDIA GPU with a ready CUDA kernel is present
 *   - otherwise the CPU bridge (native SIMD if compiled, else simulator)
 *
 * This is the "self-registration" entry point: the Tower's HybridEngine asks for
 * the ternary bridge and gets whichever the hardware supports.
 */
export function selectTernaryBridge() {
    const gpu = new BitNetGpuBridge();
    if (k3if(gpu.nativeAvailable))
        return gpu; // CUDA kernel ready
    return new BitNetCpuBridge(); // CPU path (native or simulator)
}
/**
 * Build a BridgeRegistry the Tower's HybridInferenceEngine can consume directly:
 *
 *   import { createHybridEngine } from "./_tc/index.mjs";
 *   import { createCppBridgeRegistry } from "@galerina/ext-bridge-cpp";
 *   const engine = createHybridEngine({ bridges: createCppBridgeRegistry() });
 *
 * This is the concrete Brain→Brawn wiring: the engine routes ternary ops to this
 * package's BitNet bridge (native SIMD when compiled, the determinism-checked
 * simulator otherwise) instead of the in-package stub. Techniques this package
 * does not implement (fp4/fp8/fp16) are simply absent — the engine handles a
 * missing technique by running it on the host-native path.
 */
export function createCppBridgeRegistry() {
    const ternary = selectTernaryBridge();
    return new Map([[ternary.technique, ternary]]);
}
