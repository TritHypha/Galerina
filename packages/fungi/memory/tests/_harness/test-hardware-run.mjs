// Test-only launcher and result parser for memory execution tests.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ENTRY = fileURLToPath(new URL("./test-hardware-cli.mjs", import.meta.url));

export function spawnTestHardware(argv, options, scenario = "allow") {
  if (!Array.isArray(argv) || argv.length < 3 || argv[1] !== "run") {
    throw new Error("test hardware launcher requires a run invocation");
  }
  return spawnSync(process.execPath,
    ["--experimental-test-module-mocks", "--disable-warning=ExperimentalWarning", ENTRY, scenario, ...argv],
    options);
}

export function parseMemoryInvocation(r) {
  const text = (r.stdout || "") + (r.stderr || "");
  const fail = (reason) => {
    const detail = r.error ? " " + r.error.message : "";
    const signal = r.signal ? " signal " + r.signal : "";
    throw new Error(reason + ": memory test invocation returned no value (exit " + String(r.status) + signal + ")." +
      detail + "\n" + text);
  };
  if (r.error || r.status !== 0) fail("INVOKE_VALUE_ABSENT");
  const stdout = r.stdout || "";
  const m = stdout.match(/=>\s*(-?\d+)\s*$/m) || stdout.match(/(-?\d+)\s*$/);
  if (!m) fail("INVOKE_VALUE_ABSENT");
  const value = Number(m[1]);
  if (Number.isSafeInteger(value) !== true) fail("INVOKE_VALUE_NOT_SAFE_INTEGER");
  return { status: r.status, text, present: true, reason: "INVOKE_VALUE_PRESENT", value };
}

// Return refusal metadata so negative tests can inspect an expected refusal.
// No numeric value is supplied: reading value reports the failure explicitly.
export function inspectMemoryInvocation(r) {
  const text = (r.stdout || "") + (r.stderr || "");
  const absent = (reason) => {
    const detail = r.error ? " " + r.error.message : "";
    const signal = r.signal ? " signal " + r.signal : "";
    const message = reason + ": memory test invocation returned no value (exit " + String(r.status) + signal + ")." +
      detail + "\n" + text;
    const result = { status: r.status, text, present: false, reason, message };
    Object.defineProperty(result, "value", {
      enumerable: false,
      get() { throw new Error(message); },
    });
    return Object.freeze(result);
  };
  if (r.error || r.status !== 0) {
    return absent(/(?:^|\n)REFUSED:/.test(text) ? "INVOKE_REFUSED" : "INVOKE_FAILED");
  }
  const stdout = r.stdout || "";
  const m = stdout.match(/=>\s*(-?\d+)\s*$/m) || stdout.match(/(-?\d+)\s*$/);
  if (!m) return absent("INVOKE_VALUE_ABSENT");
  const value = Number(m[1]);
  if (Number.isSafeInteger(value) !== true) return absent("INVOKE_VALUE_NOT_SAFE_INTEGER");
  return { status: r.status, text, present: true, reason: "INVOKE_VALUE_PRESENT", value };
}
