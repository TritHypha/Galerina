// sentinel-power.mjs — thin ESM host adapter for Galerina Sentinel Power (LSP).
//
// All thermal-envelope validation, state classification, kernel-tier down-tiering,
// and kill-switch verdicts execute inside the compiled zero-import .wasm modules
// built from packages/fungi/core/sentinel-power/src/*.fungi.

import { readFileSync } from "node:fs";

function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`sentinel-power: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  traps: loadWasm("sentinel_power_traps"),
  envelope: loadWasm("thermal_envelope"),
  governor: loadWasm("power_governor"),
});

/** Deterministic power/thermal fault. */
export class PowerFault extends Error {
  constructor(code, message) {
    super(message);
    this.name = "PowerFault";
    this.code = code;
    Object.setPrototypeOf(this, PowerFault.prototype);
  }
}

const b = (cond) => (cond ? 1 : 0);
const STATES = ["NOMINAL", "THROTTLED", "SAFETY", "TERMINAL"];
const KERNELS = ["native", "simd", "shadow"];

/** Validate that an envelope satisfies 0 < throttleC < safeC < criticalC and all finite. */
export function validateEnvelope(e) {
  const allFinite =
    e != null &&
    Number.isFinite(e.throttleC) &&
    Number.isFinite(e.safeC) &&
    Number.isFinite(e.criticalC);
  const verdict = wasm.envelope.validateEnvelopeFlagsK3(
    b(allFinite),
    b(allFinite && 0 < e.throttleC),
    b(allFinite && e.throttleC < e.safeC),
    b(allFinite && e.safeC < e.criticalC),
  );
  if (verdict !== 1) {
    throw new PowerFault(
      "LSP-ENV-001",
      `invalid thermal envelope: require 0 < throttleC < safeC < criticalC, got ` +
        `throttleC=${e?.throttleC}, safeC=${e?.safeC}, criticalC=${e?.criticalC}`,
    );
  }
}

export const AEROSPACE_ENVELOPE = {
  throttleC: 70,
  safeC: 85,
  criticalC: 95,
};

/** PowerGovernor — the Tower's Environmental Governor. */
export class PowerGovernor {
  #envelope;
  #sensor;
  #lastReading = 0;

  constructor(envelope, opts) {
    validateEnvelope(envelope);
    this.#envelope = envelope;
    if (opts && opts.sensor !== undefined) {
      this.#sensor = opts.sensor;
    }
  }

  /** Set the latest temperature manually (for tests / no-sensor operation). */
  setReading(tempC) {
    if (wasm.governor.readingVerdictK3(b(Number.isFinite(tempC))) !== 1) {
      throw new PowerFault("LSP-READ-001", "temperature reading must be a finite number");
    }
    this.#lastReading = tempC;
  }

  /** Current temperature: injected sensor if present, else last set reading. */
  read() {
    const tempC = this.#sensor !== undefined ? this.#sensor() : this.#lastReading;
    if (wasm.governor.readingVerdictK3(b(Number.isFinite(tempC))) !== 1) {
      throw new PowerFault("LSP-READ-001", "temperature reading must be a finite number");
    }
    return tempC;
  }

  /** Deterministically evaluate the current reading into a PowerDecision. */
  evaluate() {
    const tempC = this.read();
    const { throttleC, safeC, criticalC } = this.#envelope;
    const stateCode = wasm.governor.classifyStateFlags(
      b(tempC >= criticalC),
      b(tempC >= safeC),
      b(tempC >= throttleC),
    );
    const kernelRank = wasm.governor.kernelForState(stateCode);
    if (stateCode < 0 || kernelRank < 0) {
      throw new PowerFault("LSP-READ-001", "temperature classification failed closed");
    }
    const state = STATES[stateCode];
    const kernel = KERNELS[kernelRank];

    let reason;
    if (state === "NOMINAL") {
      reason = `tempC=${tempC} below throttle ${throttleC}C: full-power native kernel`;
    } else if (state === "THROTTLED") {
      reason = `tempC=${tempC} in [${throttleC},${safeC})C: down-tiered to simd kernel`;
    } else if (state === "SAFETY") {
      reason = `tempC=${tempC} in [${safeC},${criticalC})C: safety band, shadow kernel only`;
    } else {
      reason = `tempC=${tempC} at/above critical ${criticalC}C: TERMINAL — kill-switch warranted`;
    }

    return { state, kernel, tempC, reason };
  }

  /** Request to run a specific kernel tier (down-tiering allowed, up-tiering denied). */
  requestAdjustment(targetKernel) {
    const decision = this.evaluate();
    const permitted = decision.kernel;
    const targetRank = KERNELS.indexOf(targetKernel);
    const permittedRank = KERNELS.indexOf(permitted);
    const verdict = wasm.governor.adjustmentVerdictK3(targetRank, permittedRank);
    const allowedRank = wasm.governor.allowedKernelRank(targetRank, permittedRank);
    const allowed = allowedRank >= 0 ? KERNELS[allowedRank] : permitted;

    if (verdict === 1) {
      return {
        granted: true,
        allowed,
        reason: `granted: ${targetKernel} is permitted at ${decision.state} (band ceiling: ${permitted})`,
      };
    }

    return {
      granted: false,
      allowed,
      reason: `denied: ${targetKernel} exceeds the power ceiling at ${decision.state}; clamped to ${permitted}`,
    };
  }

  /** Kill-switch assertion: throws PowerFault LSP-CRITICAL-001 iff TERMINAL. */
  assertWithinEnvelope() {
    const decision = this.evaluate();
    const stateCode = STATES.indexOf(decision.state);
    if (wasm.governor.killSwitchVerdictK3(stateCode) !== 1) {
      throw new PowerFault("LSP-CRITICAL-001", `thermal kill-switch: ${decision.reason}`);
    }
  }
}
