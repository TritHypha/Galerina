// index.mjs — public surface of packages/fungi/core/sentinel-memory.
export {
  wasm,
  SecurityTrap,
  HardenedBorderViolation,
  ALIGN_BYTES,
  MemoryValidator,
  StaticMemoryPool,
  SegmentationController,
  TPLStateBuffer,
  PhotonicBridgeInterface,
  LocalSramBus,
} from "./sentinel-memory.mjs";
