// effect-policy.mjs - Zero-import .fungi/WASM-backed capability ontology, V_DPM bitmask,
// admission border, emergency monotonicity, tower floor, and effect-mask lattice host adapter (Stage 2 Slice 2).
// Pure zero-trust host adapter: no regexes, no internal Set/Map, no legacy TS imports.
import { effectPolicy, setSnapshot, withStagedUtf16 } from "./_k3.mjs";

export const SystemCapabilityType = Object.freeze({
  NetworkOutbound: "network.outbound",
  StorageWrite: "storage.write",
  SecretAccess: "secret.access",
  AuditWrite: "audit.write",
  DatabaseWrite: "database.write",
  AiInference: "ai.inference",
  ShellExecute: "shell.execute",
  NativeCall: "native.call",
  PaymentCharge: "payment.charge",
  PiiRead: "pii.read",
  PhiRead: "phi.read",
  PhiWrite: "phi.write",
  LedgerMutate: "ledger.mutate",
  NetworkInbound: "network.inbound",
  DatabaseRead: "database.read",
});

export const EmergencySignalType = Object.freeze({
  InvariantFailure: "invariant_failure",
  CapabilityDenied: "capability_denied",
  FuelExhausted: "fuel_exhausted",
  ManifestTampered: "manifest_tampered",
  QuarantineRequest: "quarantine_request",
  AnyFailure: "any_failure",
});

export const FloorType = Object.freeze({
  Execution: "floor_1",
  Containment: "floor_2",
  ProofZone: "floor_3",
  Attestation: "floor_4",
});

const CANONICAL_CAP_NAMES = Object.freeze([
  "",
  "network.outbound",
  "network.inbound",
  "storage.write",
  "secret.access",
  "secret.read",
  "audit.write",
  "database.write",
  "ai.inference",
  "shell.execute",
  "native.call",
  "payment.charge",
  "pii.read",
  "phi.read",
  "phi.write",
  "ledger.mutate",
  "database.read",
  "network.*",
  "storage.*",
  "database.*",
  "db.read",
  "db.write",
  "filesystem.read",
  "filesystem.write",
  "time.read",
  "clock.read",
  "log.write",
  "storage.read",
  "audit.read",
  "state.read",
  "state.write",
  "crypto.sign",
  "crypto.verify",
  "memory.alloc",
]);

const CANONICAL_FLOOR_NAMES = Object.freeze([
  "",
  "floor_1",
  "floor_2",
  "floor_3",
  "floor_4",
]);

function createReadonlyStringSet(items) {
  const snap = setSnapshot(items);
  const table = Object.create(null);
  for (let i = 0; i < snap.length; i++) {
    table[snap[i]] = true;
  }
  const api = {
    get size() {
      return snap.length;
    },
    has(value) {
      return typeof value === "string" && Object.prototype.hasOwnProperty.call(table, value);
    },
    forEach(cb, thisArg) {
      for (let i = 0; i < snap.length; i++) {
        cb.call(thisArg, snap[i], snap[i], api);
      }
    },
    values() {
      return snap[Symbol.iterator]();
    },
    keys() {
      return snap[Symbol.iterator]();
    },
    entries() {
      const pairs = [];
      for (let i = 0; i < snap.length; i++) {
        pairs.push([snap[i], snap[i]]);
      }
      return pairs[Symbol.iterator]();
    },
    [Symbol.iterator]() {
      return snap[Symbol.iterator]();
    },
  };
  return Object.freeze(api);
}

export const CAPABILITY_BIT_POSITION = Object.freeze({
  "network.outbound": 0,
  "network.inbound": 0,
  "storage.write": 1,
  "secret.access": 2,
  "secret.read": 2,
  "audit.write": 3,
  "database.write": 4,
  "ai.inference": 5,
  "shell.execute": 6,
  "native.call": 7,
  "payment.charge": 20,
  "pii.read": 21,
  "phi.read": 22,
  "phi.write": 23,
  "database.read": -1,
});

const KNOWN_CAPABILITY_LIST = Object.freeze([
  "network.outbound",
  "network.inbound",
  "storage.write",
  "secret.access",
  "secret.read",
  "audit.write",
  "database.write",
  "ai.inference",
  "shell.execute",
  "native.call",
  "payment.charge",
  "pii.read",
  "phi.read",
  "phi.write",
  "ledger.mutate",
  "database.read",
  "network.*",
  "storage.*",
  "database.*",
]);

const KNOWN_NON_WILDCARD_LIST_TEXT = KNOWN_CAPABILITY_LIST.filter((c) => !c.includes("*")).join(", ");

export const KNOWN_CAPABILITIES = createReadonlyStringSet(KNOWN_CAPABILITY_LIST);

export const CAPABILITY_ALIASES = Object.freeze({
  "db.read": "database.read",
  "db.write": "database.write",
  "filesystem.read": "storage.read",
  "filesystem.write": "storage.write",
  "time.read": "clock.read",
});

export const ADMISSION_EXTRA_CAPABILITIES = Object.freeze([
  "clock.read",
  "log.write",
  "storage.read",
  "audit.read",
  "state.read",
  "state.write",
  "crypto.sign",
  "crypto.verify",
  "memory.alloc",
]);

export const ADMISSION_CAPABILITIES = createReadonlyStringSet([
  ...KNOWN_CAPABILITY_LIST.filter((c) => !c.includes("*")),
  ...ADMISSION_EXTRA_CAPABILITIES,
]);

export const KNOWN_SIGNALS = createReadonlyStringSet([
  "invariant_failure",
  "capability_denied",
  "fuel_exhausted",
  "manifest_tampered",
  "quarantine_request",
  "any_failure",
]);

export const KNOWN_FLOORS = createReadonlyStringSet([
  "floor_1",
  "floor_2",
  "floor_3",
  "floor_4",
  "execution",
  "containment",
  "proof",
  "proof_zone",
  "attestation",
]);

function classifyCapabilityIdWasm(name) {
  if (typeof name !== "string" || name.length === 0 || name.length > 64) return 0;
  return withStagedUtf16(effectPolicy, name, (n) => effectPolicy.classifyCapabilityId(0, n));
}

export function capabilityToBitmask(effect) {
  const id = classifyCapabilityIdWasm(effect);
  return effectPolicy.capabilityBitmask(id);
}

export function resolveCompositeBitmask(effect) {
  const id = classifyCapabilityIdWasm(effect);
  return effectPolicy.resolveCompositeBitmaskById(id);
}

export function normalizeCapability(name) {
  if (typeof name !== "string") return "";
  const id = classifyCapabilityIdWasm(name);
  if (id === 0) return name;
  const normId = effectPolicy.normalizeCapabilityId(id);
  return normId === id ? name : (CANONICAL_CAP_NAMES[normId] ?? name);
}

export function isAdmissibleCapability(name) {
  const id = classifyCapabilityIdWasm(name);
  return effectPolicy.isAdmissibleCapabilityId(id) === 1;
}

export function isKnownEmergencySignal(signal) {
  if (typeof signal !== "string" || signal.length === 0 || signal.length > 64) return false;
  return withStagedUtf16(effectPolicy, signal, (n) => effectPolicy.classifyEmergencySignalId(0, n)) > 0;
}

export function normaliseFloor(name) {
  if (typeof name !== "string") return "";
  if (name.length === 0 || name.length > 64) return name;
  const id = withStagedUtf16(effectPolicy, name, (n) => effectPolicy.classifyFloorId(0, n));
  if (id === 0) return name;
  const normId = effectPolicy.normalizeFloorId(id);
  return CANONICAL_FLOOR_NAMES[normId] ?? name;
}

export function validateTransitionMonotonicity(t) {
  const errors = [];
  if (!t || !Array.isArray(t.deny)) return errors;
  for (let i = 0; i < t.deny.length; i++) {
    const cap = t.deny[i];
    const id = classifyCapabilityIdWasm(cap);
    const verdict = effectPolicy.validateDenyCapMonotonicityK3(id);
    if (verdict !== 1) {
      errors.push(
        "Emergency transition on '" + t.signal + "' denies unknown capability '" + cap + "'. " +
        "Known capabilities: " + KNOWN_NON_WILDCARD_LIST_TEXT
      );
    }
  }
  return errors;
}

export function effectMaskSubsetK3(observedMask, declaredMask) {
  if (!Number.isInteger(observedMask) || !Number.isInteger(declaredMask)) return 0;
  return effectPolicy.effectMaskSubsetK3(observedMask, declaredMask);
}

export function effectMaskMonotoneClearK3(beforeMask, afterMask) {
  if (!Number.isInteger(beforeMask) || !Number.isInteger(afterMask)) return 0;
  return effectPolicy.effectMaskMonotoneClearK3(beforeMask, afterMask);
}
