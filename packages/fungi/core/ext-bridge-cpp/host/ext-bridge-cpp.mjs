/**
 * @galerina/ext-bridge-cpp — native CPU/GPU execution bridges for the Tower
 */
import { bridgePolicy, b } from "./_k3.mjs";
export { BitNetCpuBridge } from "./bitnet-cpu-bridge.mjs";
export { BitNetGpuBridge } from "./bitnet-gpu-bridge.mjs";
export { detectCpu, detectGpu } from "./hardware-detect.mjs";
export { loadNativeAddon, snapshotAddonFile, stageAddonBytes, MAX_ADDON_BYTES } from "./addon-loader.mjs";
import { BitNetCpuBridge } from "./bitnet-cpu-bridge.mjs";
import { BitNetGpuBridge } from "./bitnet-gpu-bridge.mjs";

export function selectTernaryBridge() {
  const gpu = new BitNetGpuBridge();
  if (bridgePolicy.selectTernaryBridgeCode(b(Boolean(gpu.nativeAvailable))) === 1) {
    return gpu;
  }
  return new BitNetCpuBridge();
}

export function createCppBridgeRegistry() {
  const ternary = selectTernaryBridge();
  return Reflect.construct(Map, [[[ternary.technique, ternary]]]);
}
