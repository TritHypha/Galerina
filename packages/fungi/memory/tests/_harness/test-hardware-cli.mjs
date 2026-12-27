// Separate test-only entry point for memory tests. The production CLI never imports it.
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { registerHooks } from "node:module";
import { createTestCpuEvidence, TEST_SCENARIOS } from "./test-cpu-evidence.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "..");

function refuse(message) {
  console.error("TEST-ONLY REFUSED: " + message);
  process.exit(2);
}

const [scenario, cli, command, ...rest] = process.argv.slice(2);
if (!process.execArgv.includes("--experimental-test-module-mocks")) refuse("Node module mocking is required");
if (!TEST_SCENARIOS.includes(scenario)) refuse("unknown evidence scenario");
if (command !== "run" || !rest.includes("--invoke")) refuse("only run --invoke is supported");
if (typeof cli !== "string") refuse("missing CLI");
const target = resolve(cli);
const normal = resolve(REPO, "galerina.mjs");
const mutant = dirname(target) === REPO && /^__s2ga_mutant_[0-9]+_galerina\.mjs$/.test(basename(target));
if (target !== normal && !mutant) refuse("unexpected CLI path");

const { mock } = await import("node:test");
const evidenceUrl = pathToFileURL(resolve(REPO, "packages/fungi/core/hardware-sensor-plugin/cpu-evidence.mjs"));
const original = await import(evidenceUrl.href);
const fixture = createTestCpuEvidence(original.verifyCpuEvidence, scenario);
const exports = {
  verifyCpuEvidence: original.verifyCpuEvidence,
  readCpuEvidence: fixture.read,
};
// Node 24.12 and later accept "exports"; earlier Node 24 releases use "namedExports".
const [major, minor] = process.versions.node.split(".").map(Number);
const options = major > 24 || (major === 24 && minor >= 12) ? { exports } : { namedExports: exports };
mock.module(evidenceUrl, options);

// Give only the hardware sensor module synthetic, low CPU-load counters.
// Every other module keeps the operating system's real CPU measurements.
const sensorUrl = pathToFileURL(resolve(REPO, "packages/fungi/core/hardware-sensor-plugin/index.mjs")).href;
const highLoad = scenario === "high-load";
const syntheticOs = "data:text/javascript," + encodeURIComponent(
  "let tick = 0; export function cpus() { tick += 100; return Array.from({ length: 8 }, () => ({ times: { user: " +
  (highLoad ? "tick * 9 / 10" : "tick / 10") + ", nice: 0, sys: 0, idle: " +
  (highLoad ? "tick / 10" : "tick") + ", irq: 0 } })); }"
);
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL === sensorUrl && specifier === "node:os") {
      return { url: syntheticOs, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
process.argv = [process.execPath, target, command, ...rest];
await import(pathToFileURL(target).href);
