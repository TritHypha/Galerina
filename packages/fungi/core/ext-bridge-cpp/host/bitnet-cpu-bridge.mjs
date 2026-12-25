/**
 * bitnet-cpu-bridge.mjs — governed CPU ternary bridge backed by zero-import
 * .fungi WASM (ext_bridge_cpp_bridge_policy) and @galerina/tower-citizen.
 */
import { assertDeterminism } from "../../inference-bridge-contract/host/index.mjs";
import { StubTernaryBridge, GovernanceEnforcer } from "../../tower-citizen/host/index.mjs";
import { loadNativeAddon } from "./addon-loader.mjs";
import { detectCpu } from "./hardware-detect.mjs";
import { bridgePolicy, b } from "./_k3.mjs";

export class BitNetCpuBridge {
  bridgeId = "bitnet-cpu";
  technique = "ternary";
  nativeAvailable;
  manifest;
  cpu;
  native;
  reference;
  governance;
  initialized = false;
  alwaysCheckDeterminism = true;

  constructor(logger, governance) {
    const load = loadNativeAddon();
    this.native = load.addon;
    this.nativeAvailable = load.loaded;
    this.cpu = detectCpu();
    this.governance = governance ?? new GovernanceEnforcer();
    this.reference = new StubTernaryBridge(logger, this.governance);
    this.manifest = {
      bridgeId: this.bridgeId,
      packageName: "@galerina/ext-bridge-cpp",
      packageHash: "0".repeat(64),
      ...(bridgePolicy.manifestIncludeAddonHashK3(b(load.addonHash !== undefined)) === 1
        ? { nativeAddonHash: load.addonHash }
        : {}),
      sourceEngine: "microsoft/BitNet",
      precision: "ternary",
      layoutVersion: "i2s-v1",
      hardwareIdentity: `${this.cpu.arch}-${this.cpu.kernelFamily}`,
      determinismMode: "exact",
      certificationProfile: "dev",
    };
  }

  initialize() {
    const action = bridgePolicy.cpuInitActionCode(b(this.initialized), b(Boolean(this.native)));
    if (action === 1) return;
    if (action === 2) {
      this.native.init();
      this.native.setThreads(this.cpu.cores);
    }
    this.initialized = true;
  }

  shutdown() {
    const action = bridgePolicy.cpuShutdownActionCode(b(Boolean(this.native)), b(this.initialized));
    if (action === 1) {
      this.native.free();
    }
    this.initialized = false;
  }

  /** Standard 2 — Governance Signal: COMMIT gate = 0 -> +1 transition ONLY, deny-by-default. */
  canCommit() {
    return this.governance.checkTransition(0, 1).allowed;
  }

  execute(op) {
    if (bridgePolicy.cpuInitActionCode(b(this.initialized), b(Boolean(this.native))) !== 1) {
      this.initialize();
    }
    const t0 = Date.now();
    // Always compute the simulator reference (the determinism oracle).
    const ref = this.reference.execute(op);
    const hasNative = b(Boolean(this.native));
    if (hasNative === 0) {
      // Confirm simulator-only path via WASM policy without invoking canCommit() on simulator path.
      bridgePolicy.cpuExecutePlanCode(0, 0, 0);
      return {
        value: ref.value,
        executedNatively: false,
        bridgeId: this.bridgeId,
        technique: this.technique,
        latencyMs: Date.now() - t0,
        deterministic: true,
      };
    }
    const canCommitFlag = b(Boolean(this.canCommit()));
    const weightsIsI32 = b(op.weights instanceof Int32Array);
    const plan = bridgePolicy.cpuExecutePlanCode(1, canCommitFlag, weightsIsI32);
    if (plan === -1 || plan === 0) {
      throw new Error(
        "[CITIZEN_STANDARD_VIOLATION]: GovernanceEnforcer denied the COMMIT transition " +
        "(0 -> +1) — Standard 2 (Governance Signal) blocks native BitNet execution. " +
        "Fail-closed: no native addon call is made.",
      );
    }
    if (plan === -2) {
      throw new Error("[BITNET_CPU]: native path requires packed Int32Array weights (zero-copy)");
    }
    const nativeValue = this.native.tmac(op.weights, op.activations, op.count, op.scale, op.offset ?? 0);
    const result = {
      value: nativeValue,
      executedNatively: true,
      bridgeId: this.bridgeId,
      technique: this.technique,
      latencyMs: Date.now() - t0,
      deterministic: true,
    };
    const alwaysCheck = b(Boolean(this.alwaysCheckDeterminism));
    const detVerdict = bridgePolicy.cpuDeterminismVerdictK3(alwaysCheck, b(nativeValue === ref.value));
    if (alwaysCheck === 1) {
      if (detVerdict !== 1) {
        throw new Error(
          `[CITIZEN_STANDARD_VIOLATION]: native BitNet result ${nativeValue} ≠ ` +
          `simulator reference ${ref.value} — Standard 1 (TPL Determinism) breached`,
        );
      }
      assertDeterminism(result);
    }
    return result;
  }
}
