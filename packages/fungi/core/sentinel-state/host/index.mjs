// index.mjs — public surface of packages/fungi/core/sentinel-state.
export {
  wasm,
  SecurityTrap,
  HardenedBorderViolation,
  StateSerializer,
  AtomicWriter,
  refuseSnapshotSpecialFile,
  ColdBootOrchestrator,
  createWasmRestoreVerdictAuthority,
  RESTORE_VERDICT_PACKAGE_IDENTITY,
  RESTORE_VERDICT_EXPORT_NAME,
  ROLLBACK_FLOOR_NAME,
} from "./sentinel-state.mjs";
