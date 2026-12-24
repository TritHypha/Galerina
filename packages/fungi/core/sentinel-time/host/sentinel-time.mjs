// sentinel-time.mjs — thin ESM host adapter for Galerina Sentinel Time (LST).
//
// All governed validation, overflow checks, and drift-gate verdicts execute
// inside the compiled zero-import .wasm modules built from
// packages/fungi/core/sentinel-time/src/*.fungi.

import { readFileSync } from "node:fs";

function loadWasm(name) {
  const bytes = readFileSync(new URL(`../wasm/${name}.wasm`, import.meta.url));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`sentinel-time: ${name}.wasm must have zero imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasm = Object.freeze({
  traps: loadWasm("sentinel_time_traps"),
  clock: loadWasm("logical_clock"),
  gate: loadWasm("synchronization_gate"),
});

/** Deterministic timing-governance fault (init / advance / drift). */
export class PrecisionFault extends Error {
  constructor(code, message) {
    super(message);
    this.name = "PrecisionFault";
    this.code = code;
    Object.setPrototypeOf(this, PrecisionFault.prototype);
  }
}

const b = (cond) => (cond ? 1 : 0);

/** Deterministic monotonic counter. Single source of "now" for governed timing. */
export class LogicalClock {
  #tick;
  #startTick;

  constructor(startTick = 0) {
    const code = wasm.clock.startTickTrapCode(b(Number.isSafeInteger(startTick)), b(startTick >= 0));
    if (code !== 0) {
      throw new PrecisionFault("LST-INIT-001", `startTick must be a non-negative safe integer, got ${startTick}`);
    }
    this.#startTick = startTick;
    this.#tick = startTick;
  }

  /** Increment by 1 and return the NEW tick. */
  tick() {
    const code = wasm.clock.tickTrapCode(b(this.#tick >= Number.MAX_SAFE_INTEGER));
    if (code !== 0) {
      throw new PrecisionFault("LST-OVF-001", "logical clock exceeded MAX_SAFE_INTEGER");
    }
    this.#tick += 1;
    return this.#tick;
  }

  /** Current tick WITHOUT incrementing. */
  now() {
    return this.#tick;
  }

  /** Increment by n (non-negative safe integer) and return the new tick. */
  advance(n) {
    const isSafe = Number.isSafeInteger(n);
    const isNonNeg = isSafe && n >= 0;
    const willOverflow = isNonNeg && (this.#tick + n > Number.MAX_SAFE_INTEGER);
    const code = wasm.clock.advanceTrapCode(b(isSafe), b(isNonNeg), b(willOverflow));
    if (code === 2) {
      throw new PrecisionFault("LST-ADV-001", `advance amount must be a non-negative safe integer, got ${n}`);
    }
    if (code !== 0) {
      throw new PrecisionFault("LST-OVF-001", "logical clock exceeded MAX_SAFE_INTEGER");
    }
    this.#tick += n;
    return this.#tick;
  }

  /** Reset the clock to start (non-negative safe integer). Re-anchors startTick. */
  reset(start = 0) {
    const code = wasm.clock.startTickTrapCode(b(Number.isSafeInteger(start)), b(start >= 0));
    if (code !== 0) {
      throw new PrecisionFault("LST-INIT-001", `startTick must be a non-negative safe integer, got ${start}`);
    }
    this.#startTick = start;
    this.#tick = start;
  }

  /** The tick the clock was anchored at (construction or last reset). */
  get startTick() {
    return this.#startTick;
  }
}

/** Maps physical time to logical ticks at boot, then guards drift against a StabilityEnvelope. */
export class SynchronizationGate {
  #clock;
  #envelope;
  #bootPhysicalMs = null;
  #bootTick = 0;

  constructor(clock, envelope) {
    const present = envelope != null;
    const isSafe = present && Number.isSafeInteger(envelope.maxDriftTicks);
    const isNonNeg = isSafe && envelope.maxDriftTicks >= 0;
    const code = wasm.gate.envelopeTrapCode(b(present), b(isSafe), b(isNonNeg));
    if (code !== 0) {
      throw new PrecisionFault("LST-SYNC-002", "maxDriftTicks must be a non-negative safe integer");
    }
    this.#clock = clock;
    this.#envelope = { maxDriftTicks: envelope.maxDriftTicks };
  }

  /** Record the boot mapping: this physical instant corresponds to clock.now(). */
  syncToPhysical(physicalMs) {
    const code = wasm.gate.syncToPhysicalTrapCode(b(Number.isFinite(physicalMs)));
    if (code !== 0) {
      throw new PrecisionFault("LST-SYNC-002", "physicalMs must be a finite number");
    }
    this.#bootPhysicalMs = physicalMs;
    this.#bootTick = this.#clock.now();
  }

  /** Ticks expected since boot given a nominal rate, for a later physical time. */
  expectedTicks(physicalMs, ticksPerMs) {
    const code = wasm.gate.expectedTicksTrapCode(
      b(this.#bootPhysicalMs !== null),
      b(Number.isFinite(physicalMs)),
      b(Number.isFinite(ticksPerMs)),
      b(Number.isFinite(ticksPerMs) && ticksPerMs > 0),
    );
    if (code === 4) {
      throw new PrecisionFault("LST-SYNC-001", "syncToPhysical must be called before expectedTicks");
    }
    if (code !== 0) {
      throw new PrecisionFault("LST-SYNC-002", "physicalMs and ticksPerMs must be finite, and ticksPerMs must be positive");
    }
    return (physicalMs - this.#bootPhysicalMs) * ticksPerMs;
  }

  /** Actual ticks elapsed minus expected ticks. Positive = clock ran fast. */
  driftTicks(physicalMs, ticksPerMs) {
    const now = this.#clock.now();
    if (wasm.gate.driftFiniteTrapCode(b(Number.isFinite(now)), 1) !== 0) {
      throw new PrecisionFault("LST-SYNC-002", "logical clock now() must be finite");
    }
    const actual = now - this.#bootTick;
    const drift = actual - this.expectedTicks(physicalMs, ticksPerMs);
    if (wasm.gate.driftFiniteTrapCode(1, b(Number.isFinite(drift))) !== 0) {
      throw new PrecisionFault("LST-SYNC-002", "computed drift must be finite");
    }
    return drift;
  }

  /** Fault deterministically if |drift| exceeds the envelope. Requires a prior sync. */
  enforceDrift(physicalMs, ticksPerMs) {
    if (wasm.gate.enforceDriftTrapCode(b(this.#bootPhysicalMs !== null), 1, 0) === 4) {
      throw new PrecisionFault("LST-SYNC-001", "syncToPhysical must be called before enforceDrift");
    }
    const drift = this.driftTicks(physicalMs, ticksPerMs);
    const driftFinite = Number.isFinite(drift);
    const exceeds = driftFinite && Math.abs(drift) > this.#envelope.maxDriftTicks;
    const code = wasm.gate.enforceDriftTrapCode(1, b(driftFinite), b(exceeds));
    if (code !== 0) {
      throw new PrecisionFault(
        "LST-DRIFT-001",
        `logical clock drift ${drift} ticks exceeds envelope ${this.#envelope.maxDriftTicks}`,
      );
    }
  }
}
