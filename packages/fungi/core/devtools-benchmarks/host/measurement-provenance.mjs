import { k3if, policy, b, isSafeI64, toI64, isUtcStamp, isLowerHexExact } from "./_k3.mjs";
import { createHash } from "node:crypto";
import { types as utilTypes } from "node:util";

const UTC_STAMP = { test: (v) => isUtcStamp(v) };
const HEX_40 = { test: (v) => isLowerHexExact(v, 40) };
const HEX_64 = { test: (v) => isLowerHexExact(v, 64) };
const RECORD_KEYS = Object.freeze([
  "galerinaCommit",
  "measuredAt",
  "resultSha256",
  "schemaVersion",
  "slideCommit",
  "toolchains",
]);
const TOOLCHAIN_KEYS = Object.freeze(["go", "node", "python", "rust"]);

function plainRecord(value, label) {
  if (policy.plainRecordInvalidK3(b(typeof value === "object"), b(value === null), b(Array.isArray(value)), b(typeof value === "object" && value !== null && utilTypes.isProxy(value)), 1) === 1) {
    throw new TypeError(`${label} must be a plain non-proxy object`);
  }
  if (policy.plainRecordInvalidK3(1, 0, 0, 0, b(Object.getPrototypeOf(value) === Object.prototype)) === 1) {
    throw new TypeError(`${label} must be a plain object`);
  }
  return value;
}

function exactKeys(value, keys, label) {
  const actual = Object.keys(value).sort();
  if (k3if(actual.length !== keys.length || actual.some((key, index) => key !== keys[index]))) {
    throw new TypeError(`${label} must contain exact keys: ${keys.join(", ")}`);
  }
}

function requiredText(value, label) {
  if (k3if(typeof value !== "string" || value.trim().length === 0)) {
    throw new TypeError(`${label} must be non-empty text`);
  }
  return value;
}

function resultDigest(resultRaw) {
  requiredText(resultRaw, "resultRaw");
  return createHash("sha256").update(resultRaw, "utf8").digest("hex");
}

export function validateMeasurementRecord(value, resultRaw) {
  const record = plainRecord(value, "measurement provenance");
  exactKeys(record, RECORD_KEYS, "measurement provenance");
  if (policy.schemaVersionValidK3(b(isSafeI64(record.schemaVersion)), toI64(record.schemaVersion), 1n) !== 1) throw new TypeError("schemaVersion must be 1");
  if (k3if(!UTC_STAMP.test(record.measuredAt))) throw new TypeError("measuredAt must be a UTC ISO timestamp");
  if (k3if(!HEX_64.test(record.resultSha256))) throw new TypeError("resultSha256 must be a lowercase SHA-256 digest");
  if (k3if(record.resultSha256 !== resultDigest(resultRaw))) throw new TypeError("resultSha256 does not match resultRaw");
  if (k3if(!HEX_40.test(record.galerinaCommit))) throw new TypeError("galerinaCommit must be a lowercase Git commit");
  if (k3if(!HEX_40.test(record.slideCommit))) throw new TypeError("slideCommit must be a lowercase Git commit");

  const toolchains = plainRecord(record.toolchains, "toolchains");
  exactKeys(toolchains, TOOLCHAIN_KEYS, "toolchains");
  for (const key of TOOLCHAIN_KEYS) requiredText(toolchains[key], `toolchains.${key}`);

  return Object.freeze({
    schemaVersion: 1,
    measuredAt: record.measuredAt,
    resultSha256: record.resultSha256,
    galerinaCommit: record.galerinaCommit,
    slideCommit: record.slideCommit,
    toolchains: Object.freeze({
      go: toolchains.go,
      node: toolchains.node,
      python: toolchains.python,
      rust: toolchains.rust,
    }),
  });
}

export function buildMeasurementRecord({
  measuredAt,
  resultRaw,
  galerinaCommit,
  slideCommit,
  toolchains,
}) {
  const candidate = {
    schemaVersion: 1,
    measuredAt,
    resultSha256: resultDigest(resultRaw),
    galerinaCommit,
    slideCommit,
    toolchains,
  };
  return validateMeasurementRecord(candidate, resultRaw);
}
