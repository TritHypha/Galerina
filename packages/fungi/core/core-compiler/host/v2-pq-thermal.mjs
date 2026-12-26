// v2-pq-thermal.mjs - Slice V2-4 zero-dependency host adapter for:
//   - Post-Quantum Constant-Time & Secret-Taint Isolation (gir.ct.*, gir.slice.ct_eq, gir.array.fixed_*)
//   - NIST FIPS 203/204/205 (ML-KEM, ML-DSA, SLH-DSA) fixed parameter & zero-heap array validators
//   - Hardware thermal hysteresis, multi-sensor telemetry, Lyth-Weaver CPU/GPU work admission,
//     and Wasmtime fuel & epoch-deadline budget enforcement (gir.budget.*, RD-0513, RD-0711)
//
// Zero legacy TS imports, zero JS regexes, zero dynamic collections, and guaranteed linear-memory zero-scrubbing in finally.
import { v2PqThermalPolicy, withStagedPairBytes } from "./_k3.mjs";

export const CT_SLICE_MAX_FOOTPRINT = 32768;

export const PQ_ALG_FAMILY = Object.freeze({
  ML_KEM: 1,
  ML_DSA: 2,
  SLH_DSA: 3,
});

const PQ_ALG_FAMILY_BY_NAME = Object.freeze({
  "ML-KEM": 1,
  "FIPS-203": 1,
  "ML-DSA": 2,
  "FIPS-204": 2,
  "SLH-DSA": 3,
  "FIPS-205": 3,
});

export const PQ_PARAM_SETS = Object.freeze({
  "ML-KEM-512": Object.freeze({ algFamily: 1, paramSetId: 512, pkBytes: 800, skBytes: 1632, ctOrSigBytes: 768 }),
  "ML-KEM-768": Object.freeze({ algFamily: 1, paramSetId: 768, pkBytes: 1184, skBytes: 2400, ctOrSigBytes: 1088 }),
  "ML-KEM-1024": Object.freeze({ algFamily: 1, paramSetId: 1024, pkBytes: 1568, skBytes: 3168, ctOrSigBytes: 1568 }),
  "ML-DSA-44": Object.freeze({ algFamily: 2, paramSetId: 44, pkBytes: 1312, skBytes: 2560, ctOrSigBytes: 2420 }),
  "ML-DSA-65": Object.freeze({ algFamily: 2, paramSetId: 65, pkBytes: 1952, skBytes: 4032, ctOrSigBytes: 3309 }),
  "ML-DSA-87": Object.freeze({ algFamily: 2, paramSetId: 87, pkBytes: 2592, skBytes: 4896, ctOrSigBytes: 4627 }),
  "SLH-DSA-128s": Object.freeze({ algFamily: 3, paramSetId: 128, pkBytes: 32, skBytes: 64, ctOrSigBytes: 7856 }),
  "SLH-DSA-192s": Object.freeze({ algFamily: 3, paramSetId: 192, pkBytes: 48, skBytes: 96, ctOrSigBytes: 16224 }),
  "SLH-DSA-256s": Object.freeze({ algFamily: 3, paramSetId: 256, pkBytes: 64, skBytes: 128, ctOrSigBytes: 29792 }),
});

export const CORE_THERMAL_LIMITS = Object.freeze({
  RESUME_TENTHS_C: 700,
  PAUSE_TENTHS_C: 750,
  HARD_STOP_TENTHS_C: 900,
  DEFAULT_MAX_SENSOR_AGE_MS: 5000,
  DEFAULT_MAX_SENSOR_DELTA_TENTHS_C: 50,
});

function toFlag(v, fallback) {
  if (v === undefined) return fallback;
  if (v === true) return 1;
  if (v === false) return 0;
  if (typeof v === "number" && Number.isInteger(v)) return v;
  return -2;
}

function toIntOrSentinel(v, sentinel) {
  if (typeof v === "number" && Number.isInteger(v) && v >= -2147483648 && v <= 2147483647) {
    return v;
  }
  return sentinel;
}

function toByteView(input) {
  if (input instanceof Uint8Array) return input;
  if (typeof Buffer !== "undefined" && Buffer.isBuffer(input)) return input;
  return null;
}

export function ctSecretTaintGateK3({
  secretBranch = false,
  secretIndex = false,
  secretVarTimeOp = false,
  secretEarlyExit = false,
} = {}) {
  return v2PqThermalPolicy.ctSecretTaintGateK3(
    toFlag(secretBranch, -2),
    toFlag(secretIndex, -2),
    toFlag(secretVarTimeOp, -2),
    toFlag(secretEarlyExit, -2),
  );
}

export function ctSelectGateK3({
  condMask,
  operandSecretTaint = true,
  hasBranchlessLowering = true,
} = {}) {
  return v2PqThermalPolicy.ctSelectGateK3(
    toIntOrSentinel(condMask, -2),
    toFlag(operandSecretTaint, -2),
    toFlag(hasBranchlessLowering, -2),
  );
}

export function ctSliceCompareContractGateK3({
  lenA,
  lenB,
  maxFootprint = CT_SLICE_MAX_FOOTPRINT,
  secretTainted = true,
  usesCtKernel = true,
  scrubOnExit = true,
} = {}) {
  return v2PqThermalPolicy.ctSliceCompareContractGateK3(
    toIntOrSentinel(lenA, -1),
    toIntOrSentinel(lenB, -1),
    toIntOrSentinel(maxFootprint, 0),
    toFlag(secretTainted, -2),
    toFlag(usesCtKernel, -2),
    toFlag(scrubOnExit, -2),
  );
}

export function ctSliceEqualsBytesK3(bytesA, bytesB) {
  const a = toByteView(bytesA);
  const b = toByteView(bytesB);
  if (!a || !b) return 0;
  if (a.length > CT_SLICE_MAX_FOOTPRINT || b.length > CT_SLICE_MAX_FOOTPRINT) return 0;
  return withStagedPairBytes(v2PqThermalPolicy, a, b, (lenA, lenB) =>
    v2PqThermalPolicy.ctSliceEqualsBytesK3(lenA, lenB),
  );
}

export function validatePqParamSetK3({
  algFamily,
  paramSetId,
  pkBytes,
  skBytes,
  ctOrSigBytes,
} = {}) {
  let famCode = 0;
  if (typeof algFamily === "number" && Number.isInteger(algFamily)) {
    famCode = algFamily;
  } else if (typeof algFamily === "string" && Object.prototype.hasOwnProperty.call(PQ_ALG_FAMILY_BY_NAME, algFamily)) {
    famCode = PQ_ALG_FAMILY_BY_NAME[algFamily];
  }
  return v2PqThermalPolicy.validatePqParamSetK3(
    famCode,
    toIntOrSentinel(paramSetId, -1),
    toIntOrSentinel(pkBytes, -1),
    toIntOrSentinel(skBytes, -1),
    toIntOrSentinel(ctOrSigBytes, -1),
  );
}

export function validateFixedArrayContractK3({
  elemSizeBytes,
  fixedLen,
  maxTotalBytes,
  dynamicHeapAlloc = false,
  indexVerified = true,
} = {}) {
  return v2PqThermalPolicy.validateFixedArrayContractK3(
    toIntOrSentinel(elemSizeBytes, 0),
    toIntOrSentinel(fixedLen, -1),
    toIntOrSentinel(maxTotalBytes, 0),
    toFlag(dynamicHeapAlloc, -2),
    toFlag(indexVerified, -2),
  );
}

export function validateThermalThresholdsK3({
  resumeTenthsC = CORE_THERMAL_LIMITS.RESUME_TENTHS_C,
  pauseTenthsC = CORE_THERMAL_LIMITS.PAUSE_TENTHS_C,
  hardStopTenthsC = CORE_THERMAL_LIMITS.HARD_STOP_TENTHS_C,
} = {}) {
  return v2PqThermalPolicy.validateThermalThresholdsK3(
    toIntOrSentinel(resumeTenthsC, -1),
    toIntOrSentinel(pauseTenthsC, -1),
    toIntOrSentinel(hardStopTenthsC, -1),
  );
}

export function thermalTelemetryValidityK3({
  sensorPresent = true,
  tempTenthsC,
  sensorAgeMs = 0,
  maxSensorAgeMs = CORE_THERMAL_LIMITS.DEFAULT_MAX_SENSOR_AGE_MS,
  sensorDeltaTenthsC = 0,
  maxDeltaTenthsC = CORE_THERMAL_LIMITS.DEFAULT_MAX_SENSOR_DELTA_TENTHS_C,
} = {}) {
  return v2PqThermalPolicy.thermalTelemetryValidityK3(
    toFlag(sensorPresent, -2),
    toIntOrSentinel(tempTenthsC, -1),
    toIntOrSentinel(sensorAgeMs, -1),
    toIntOrSentinel(maxSensorAgeMs, 0),
    toIntOrSentinel(sensorDeltaTenthsC, -1),
    toIntOrSentinel(maxDeltaTenthsC, -1),
  );
}

export function thermalHysteresisGateK3({
  tempTenthsC,
  wasPaused = false,
  resumeTenthsC = CORE_THERMAL_LIMITS.RESUME_TENTHS_C,
  pauseTenthsC = CORE_THERMAL_LIMITS.PAUSE_TENTHS_C,
  hardStopTenthsC = CORE_THERMAL_LIMITS.HARD_STOP_TENTHS_C,
  telemetryVerdict = 1,
} = {}) {
  return v2PqThermalPolicy.thermalHysteresisGateK3(
    toIntOrSentinel(tempTenthsC, -1),
    toFlag(wasPaused, -2),
    toIntOrSentinel(resumeTenthsC, -1),
    toIntOrSentinel(pauseTenthsC, -1),
    toIntOrSentinel(hardStopTenthsC, -1),
    toIntOrSentinel(telemetryVerdict, -2),
  );
}

export function evaluateThermalPolicy({
  sensorPresent = true,
  tempTenthsC,
  wasPaused = false,
  sensorAgeMs = 0,
  maxSensorAgeMs = CORE_THERMAL_LIMITS.DEFAULT_MAX_SENSOR_AGE_MS,
  sensorDeltaTenthsC = 0,
  maxDeltaTenthsC = CORE_THERMAL_LIMITS.DEFAULT_MAX_SENSOR_DELTA_TENTHS_C,
  resumeTenthsC = CORE_THERMAL_LIMITS.RESUME_TENTHS_C,
  pauseTenthsC = CORE_THERMAL_LIMITS.PAUSE_TENTHS_C,
  hardStopTenthsC = CORE_THERMAL_LIMITS.HARD_STOP_TENTHS_C,
} = {}) {
  const thresholdsVerdict = validateThermalThresholdsK3({
    resumeTenthsC,
    pauseTenthsC,
    hardStopTenthsC,
  });
  const telemetryVerdict = thermalTelemetryValidityK3({
    sensorPresent,
    tempTenthsC,
    sensorAgeMs,
    maxSensorAgeMs,
    sensorDeltaTenthsC,
    maxDeltaTenthsC,
  });
  const verdict = thermalHysteresisGateK3({
    tempTenthsC,
    wasPaused,
    resumeTenthsC,
    pauseTenthsC,
    hardStopTenthsC,
    telemetryVerdict,
  });
  return Object.freeze({
    verdict,
    thresholdsVerdict,
    telemetryVerdict,
    admit: verdict === 1,
    shouldPause: verdict === 0,
    shouldHardStop: verdict === -1,
  });
}

export function hardwareWorkAdmissionGateK3({
  totalLogicalThreads,
  requestedThreads,
  minFreeThreads = 1,
  gpuPowerLimitW = 0,
  requestedGpuPowerW = 0,
  modifiesHardwareSettings = false,
} = {}) {
  return v2PqThermalPolicy.hardwareWorkAdmissionGateK3(
    toIntOrSentinel(totalLogicalThreads, 0),
    toIntOrSentinel(requestedThreads, -1),
    toIntOrSentinel(minFreeThreads, -1),
    toIntOrSentinel(gpuPowerLimitW, -1),
    toIntOrSentinel(requestedGpuPowerW, -1),
    toFlag(modifiesHardwareSettings, -2),
  );
}

export function wasmtimeBudgetEnvelopeGateK3({
  consumeFuelEnabled = true,
  maxFuel,
  fuelConsumed = 0,
  epochInterruptionEnabled = true,
  epochDeadlineTicks,
  elapsedEpochTicks = 0,
  loweredDeadlineInFlight = false,
} = {}) {
  return v2PqThermalPolicy.wasmtimeBudgetEnvelopeGateK3(
    toFlag(consumeFuelEnabled, -2),
    toIntOrSentinel(maxFuel, 0),
    toIntOrSentinel(fuelConsumed, -1),
    toFlag(epochInterruptionEnabled, -2),
    toIntOrSentinel(epochDeadlineTicks, 0),
    toIntOrSentinel(elapsedEpochTicks, -1),
    toFlag(loweredDeadlineInFlight, -2),
  );
}

export function wasmtimeFuelExhaustionExitK3({
  fuelRemaining,
  epochRemaining,
} = {}) {
  return v2PqThermalPolicy.wasmtimeFuelExhaustionExitK3(
    toIntOrSentinel(fuelRemaining, -1),
    toIntOrSentinel(epochRemaining, -1),
  );
}

export function combinePqThermalVerdictsK3({
  ctV = 0,
  pqV = 0,
  thermalV = 0,
  hwV = 0,
  budgetV = 0,
} = {}) {
  return v2PqThermalPolicy.combinePqThermalVerdictsK3(
    toIntOrSentinel(ctV, -2),
    toIntOrSentinel(pqV, -2),
    toIntOrSentinel(thermalV, -2),
    toIntOrSentinel(hwV, -2),
    toIntOrSentinel(budgetV, -2),
  );
}
