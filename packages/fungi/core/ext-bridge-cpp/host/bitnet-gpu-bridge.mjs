/**
 * bitnet-gpu-bridge.mjs — governed GPU ternary bridge (detection + CUDA seam)
 * backed by zero-import .fungi WASM (ext_bridge_cpp_bridge_policy + hardware_policy)
 * and @galerina/tower-citizen.
 */
import { StubTernaryBridge, GovernanceEnforcer } from "../../tower-citizen/host/index.mjs";
import { detectGpu } from "./hardware-detect.mjs";
import { bridgePolicy, hardwarePolicy, b } from "./_k3.mjs";

export class BitNetGpuBridge {
  bridgeId = "bitnet-gpu";
  technique = "ternary";
  nativeAvailable;
  gpu;
  reference;
  governance;

  constructor(logger, governance) {
    this.gpu = detectGpu();
    this.nativeAvailable = hardwarePolicy.gpuNativeAvailableK3(
      b(Boolean(this.gpu.available)),
      b(Boolean(this.gpu.cudaKernelReady)),
    ) === 1;
    this.governance = governance ?? new GovernanceEnforcer();
    this.reference = new StubTernaryBridge(logger, this.governance);
  }

  initialize() {}
  shutdown() {}

  /** Whether a GPU was physically detected (independent of kernel readiness). */
  gpuDetected() {
    return this.gpu.available;
  }

  canCommit() {
    return this.governance.checkTransition(0, 1).allowed;
  }

  execute(op) {
    const t0 = Date.now();
    const ref = this.reference.execute(op);
    const nativeFlag = b(Boolean(this.nativeAvailable));
    const canCommitFlag = nativeFlag === 1 ? b(Boolean(this.canCommit())) : 0;
    const gate = bridgePolicy.gpuExecuteGateVerdictK3(nativeFlag, canCommitFlag);
    if (gate !== 1) {
      throw new Error(
        "[CITIZEN_STANDARD_VIOLATION]: GovernanceEnforcer denied the COMMIT transition (0 -> +1) — " +
        "Standard 2 (Governance Signal) blocks native BitNet GPU execution. Fail-closed.",
      );
    }
    return {
      value: ref.value,
      executedNatively: this.nativeAvailable,
      bridgeId: this.bridgeId,
      technique: this.technique,
      latencyMs: Date.now() - t0,
      deterministic: true,
    };
  }
}
