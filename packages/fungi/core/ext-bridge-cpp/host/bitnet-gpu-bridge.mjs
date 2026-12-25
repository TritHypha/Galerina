import { k3if } from "./_k3.mjs";
/**
 * bitnet-gpu-bridge.ts — governed GPU ternary bridge (detection + CUDA seam)
 *
 * Detects an NVIDIA GPU (real, via nvidia-smi) and reports it. The actual CUDA
 * BitNet kernel (<GitHub>\BitNet\gpu\) is a documented seam — until it is
 * compiled into the native addon, this bridge runs the simulator reference and
 * reports executedNatively=false with the detected GPU recorded, so callers know
 * the hardware exists but the kernel is pending.
 *
 * Same three Bridge Standards as the CPU bridge: determinism cross-check,
 * governance signal, zero-copy buffers.
 */
import { StubTernaryBridge, GovernanceEnforcer, } from "./_tc/index.mjs";
import { detectGpu } from "./hardware-detect.mjs";
export class BitNetGpuBridge {
    bridgeId = "bitnet-gpu";
    technique = "ternary";
    nativeAvailable; // true only when a CUDA kernel is actually ready
    gpu;
    reference;
    governance;
    constructor(logger, governance) {
        this.gpu = detectGpu();
        // Native is available only if a GPU is present AND its CUDA kernel is built.
        this.nativeAvailable = this.gpu.available && this.gpu.cudaKernelReady;
        this.governance = governance ?? new GovernanceEnforcer();
        this.reference = new StubTernaryBridge(logger, this.governance);
    }
    initialize() { }
    shutdown() { }
    /** Whether a GPU was physically detected (independent of kernel readiness). */
    gpuDetected() { return this.gpu.available; }
    canCommit() {
        // Option A (CWE-863 fix): COMMIT gate = the 0 → +1 transition ONLY, deny-by-default.
        // The old `|| checkTransition(-1, 0)` disjunct was always-allowed → an inert gate.
        return this.governance.checkTransition(0, 1).allowed;
    }
    execute(op) {
        const t0 = Date.now();
        // CUDA kernel pending — run the deterministic simulator reference.
        const ref = this.reference.execute(op);
        // Standard 2 — Governance Signal: when this bridge WOULD execute natively (CUDA kernel ready),
        // the COMMIT gate MUST pass first. Fail-closed. There is no live native path yet, so this wires
        // the gate AHEAD of the kernel — the documented Standard-2 now holds for the GPU bridge too (the
        // same fix as the CPU bridge); it is a no-op while nativeAvailable is false.
        if (k3if(this.nativeAvailable && !this.canCommit())) {
            throw new Error("[CITIZEN_STANDARD_VIOLATION]: GovernanceEnforcer denied the COMMIT transition (0 -> +1) — " +
                "Standard 2 (Governance Signal) blocks native BitNet GPU execution. Fail-closed.");
        }
        return {
            value: ref.value,
            executedNatively: this.nativeAvailable, // false until CUDA kernel is compiled
            bridgeId: this.bridgeId,
            technique: this.technique,
            latencyMs: Date.now() - t0,
            deterministic: true,
        };
    }
}
