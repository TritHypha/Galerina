// CLI and normal-test-runner integration for passive mutation testing.
import path from "node:path";
import fs from "node:fs";
import {
  CONFIG_NAME, GALERINA_ROOT, combinePassiveReports, existsEntry,
  formatPassiveReport, runPassiveMutations,
} from "./passive-runner.mjs";

export const PROJECT_CONFIG = "packages/fungi/core/mutation-testing/passive-project.json";

function samePath(a, b) {
  try {
    const x = fs.realpathSync.native(a);
    const y = fs.realpathSync.native(b);
    return process.platform === "win32" ? x.toLowerCase() === y.toLowerCase() : x === y;
  } catch {
    return false;
  }
}

function failure(message) {
  return {
    schema: "galerina.passive-mutations.report.v1",
    verdict: 0,
    status: "UNRESOLVED",
    behavioral: { total: 0, killed: 0, survived: 0, unresolved: 0, results: [] },
    equivalent: { total: 0, consistent: 0, disproved: 0, unresolved: 0, results: [] },
    claims: [],
    targets: [],
    errors: [message],
    integrity: { sourcesUnchanged: false, temporaryDirectoriesRemoved: true, temporaryDirectories: 0, files: [] },
    durationMs: 0,
  };
}

async function configured(root, configName, extra = {}) {
  try {
    return await runPassiveMutations({ root, configName, ...extra });
  } catch (error) {
    return failure(error instanceof Error ? error.message : "mutation run failed");
  }
}

export function passiveTestMode({ root, scope, requested }) {
  if (requested === "off") return "disabled";
  if (requested === "on") return "enabled";
  if (requested !== undefined) throw new Error("invalid mutation mode");
  if (scope === "all" && samePath(root, GALERINA_ROOT)) return "enabled";
  if (existsEntry(path.join(root, CONFIG_NAME))) return "configured";
  return "disabled";
}

export async function runPassiveTestPhase({ root, scope, requested, packagesComplete }) {
  const mode = passiveTestMode({ root, scope, requested });
  if (mode === "disabled") return { mode, verdict: 1, reports: [] };
  if (!packagesComplete) {
    return { mode, verdict: 0, reports: [failure("package tests did not complete successfully; mutation testing withheld")] };
  }
  const reports = [];
  const canonical = samePath(root, GALERINA_ROOT);
  if (canonical && mode === "enabled") reports.push(await configured(GALERINA_ROOT, PROJECT_CONFIG));
  if (existsEntry(path.join(root, CONFIG_NAME))) reports.push(await configured(root, CONFIG_NAME));
  if (!canonical && reports.length === 0 && requested === "on") {
    reports.push(failure("no " + CONFIG_NAME + " found in the tested root"));
  }
  return { mode, verdict: combinePassiveReports(reports), reports };
}

export const TEST_USAGE =
  "Usage: galerina test [file.fungi | directory] [--mutations | --no-mutations] [--mutation-config <relative.json>] [--json]\n" +
  "Runs behavioural tests and, by default, passive mutation testing for the selected .fungi code.";

export async function runTestCli(args, { cwd = process.cwd(), stdout = process.stdout, stderr = process.stderr } = {}) {
  let target;
  let json = false;
  let mode;
  let configName;
  try {
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      if (arg === "--help" || arg === "-h") {
        stdout.write(TEST_USAGE + "\n");
        return 0;
      } else if (arg === "--json") {
        if (json) throw new Error("duplicate --json");
        json = true;
      } else if (arg === "--mutations" || arg === "--no-mutations") {
        if (mode !== undefined) throw new Error("mutation mode may be specified only once");
        mode = arg === "--mutations" ? "on" : "off";
      } else if (arg === "--mutation-config") {
        if (configName !== undefined || !args[i + 1] || args[i + 1].startsWith("--")) {
          throw new Error("--mutation-config requires one relative JSON path");
        }
        configName = args[++i];
      } else if (arg.startsWith("--")) {
        throw new Error("unknown option " + arg);
      } else {
        if (target !== undefined) throw new Error("only one test target may be specified");
        target = arg;
      }
    }
  } catch (error) {
    stderr.write("galerina test: " + error.message + "\n" + TEST_USAGE + "\n");
    return 2;
  }

  const controller = new AbortController();
  const abort = () => controller.abort();
  process.once("SIGINT", abort);
  process.once("SIGTERM", abort);
  const extra = { signal: controller.signal, ...(mode === "off" ? { baselineOnly: true } : {}) };
  const reports = [];
  try {
    const selected = path.resolve(cwd, target ?? ".");
    const st = fs.lstatSync(selected);
    if (st.isSymbolicLink()) throw new Error("linked test targets are refused");
    if (st.isDirectory()) {
      if (configName !== undefined) {
        reports.push(await configured(selected, configName, extra));
      } else {
        if (samePath(selected, GALERINA_ROOT)) reports.push(await configured(GALERINA_ROOT, PROJECT_CONFIG, extra));
        if (existsEntry(path.join(selected, CONFIG_NAME))) reports.push(await configured(selected, CONFIG_NAME, extra));
      }
      if (reports.length === 0) throw new Error("no " + CONFIG_NAME + " found; provide behavioural tests for the application");
    } else if (st.isFile() && selected.endsWith(".fungi")) {
      const root = path.dirname(selected);
      const name = path.basename(selected);
      const sidecar = name + ".mutations.json";
      const chosen = configName ?? (existsEntry(path.join(root, sidecar)) ? sidecar : CONFIG_NAME);
      reports.push(await configured(root, chosen, { ...extra, selectSource: name }));
    } else {
      throw new Error("test target must be a .fungi file or a directory");
    }
  } catch (error) {
    reports.push(failure(error instanceof Error ? error.message : "test failed"));
  } finally {
    process.removeListener("SIGINT", abort);
    process.removeListener("SIGTERM", abort);
  }

  const verdict = combinePassiveReports(reports);
  if (json) stdout.write(JSON.stringify({ verdict, reports }, null, 2) + "\n");
  else for (const report of reports) stdout.write(formatPassiveReport(report));
  return verdict === 1 ? 0 : 1;
}
