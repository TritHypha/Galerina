import {openSync, readSync, closeSync} from "node:fs";
import {createHash} from "node:crypto";
import {observeMemoryPlatform} from "./platform-observation.mjs";

const pin = "9f23f01ca48669a30714beb97fbcfce373070944f44837f179de98baeab6e499";

// A diagnostic module failure never supplies a positive verdict.
function loadProfile() {
  let fd;
  try {
    fd = openSync(new URL("../wasm/platform_profile.wasm", import.meta.url), "r");
    const buffer = Buffer.alloc(337);
    let count = 0;
    while (count < buffer.length) {
      const n = readSync(fd, buffer, count, buffer.length - count, null);
      if (n === 0) break;
      count += n;
    }
    closeSync(fd);
    fd = undefined;
    const bytes = buffer.subarray(0, count);
    if (count !== 336 || createHash("sha256").update(bytes).digest("hex") !== pin) return false;
    if (!WebAssembly.validate(bytes)) return false;
    const module = new WebAssembly.Module(bytes);
    if (WebAssembly.Module.imports(module).length !== 0) return false;
    return new WebAssembly.Instance(module).exports;
  } catch {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { return false; }
    }
    return false;
  }
}

const ceilingPin = "3fa7522247e3d5ca998371c6fc5a9c73b91aa10598d2e05b16ae9abb7c577a93";
function loadCeiling() {
  let fd;
  try {
    fd = openSync(new URL("../wasm/platform_ceiling.wasm", import.meta.url), "r");
    const buffer = Buffer.alloc(188);
    let count = 0;
    while (count < buffer.length) {
      const n = readSync(fd, buffer, count, buffer.length - count, null);
      if (n === 0) break;
      count += n;
    }
    closeSync(fd);
    fd = undefined;
    const bytes = buffer.subarray(0, count);
    if (count !== 187 || createHash("sha256").update(bytes).digest("hex") !== ceilingPin) return false;
    if (!WebAssembly.validate(bytes)) return false;
    const module = new WebAssembly.Module(bytes);
    if (WebAssembly.Module.imports(module).length !== 0) return false;
    return new WebAssembly.Instance(module).exports;
  } catch {
    if (fd !== undefined) {
      try { closeSync(fd); } catch { return false; }
    }
    return false;
  }
}

const profile = loadProfile();
const ceilingGate = loadCeiling();

// This reports numeric compatibility only. It cannot issue a reservation.
export function inspectPlatformPayloadBounds(ceiling) {
  const observation = observeMemoryPlatform();
  let bounds = 0;
  const ceilingSafe = Number.isSafeInteger(ceiling) ? 1 : 0;
  const isolationUnproven = observation.reason === "ISOLATION_UNPROVEN" ? 1 : 0;
  if (ceilingGate && ceilingGate.platformCeilingAdmitK3(profile ? 1 : 0, ceilingSafe, ceilingSafe === 1 ? ceiling : 0, isolationUnproven) === 1) {
    const unlimited = observation.locked.kind === "UNLIMITED";
    const limit = unlimited ? 0 : Math.min(observation.locked.bytes, 67108864);
    const kind = ceilingGate.platformLimitKind(unlimited ? 1 : 0);
    bounds = profile.platformPayloadBoundsK3(observation.page, ceiling, kind, limit, 1);
  }
  const exit = profile ? profile.platformPayloadBoundsExit(bounds, observation.evidence) : -1;
  return Object.freeze({bounds, isolation: observation.evidence, exit, reason: observation.reason});
}

if (import.meta.main) {
  const argument = process.argv[2];
  const ceiling = typeof argument === "string" && /^[0-9]{1,10}$/.test(argument) ? Number(argument) : 0;
  const report = inspectPlatformPayloadBounds(ceiling);
  console.log(JSON.stringify(report));
  process.exitCode = report.exit === 1 ? 0 : 1;
}
