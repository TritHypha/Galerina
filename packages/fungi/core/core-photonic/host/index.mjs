// index.mjs — public surface of packages/fungi/core/core-photonic.
export {
  wasm,
  PHOTONIC_DIAGNOSTIC_SCHEMA,
  defineOpticalSignal,
  validateOpticalSignal,
  validatePhotonicMapping,
  validatePhotonicPlan,
  createPhotonicReport,
  decodePhotonicDiagnostic,
  CORE_PHOTONIC_HOLD_PIN_SCHEMA,
  CORE_PHOTONIC_HOLD_TOPICS,
  prepareCorePhotonicHoldRequest,
  implementPostV1PhotonicSimulation,
  admitOpticalTransportMode,
  implementPhotonicRuntimePlanner,
  rewriteFungiPhotonicMeanings,
  addExperimentalPhotonicTransport,
} from "./core-photonic.mjs";
