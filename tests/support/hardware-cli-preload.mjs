// Test-only preload. The production CLI never imports this module.
// It supplies synthetic hardware evidence only to an explicitly launched test process.
import { isMainThread } from "node:worker_threads";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

if (!process.execArgv.includes("--experimental-test-module-mocks")) {
  throw new Error("test hardware preload requires --experimental-test-module-mocks");
}
const cwd = fs.realpathSync(process.cwd());
const temp = fs.realpathSync(os.tmpdir());
const rel = path.relative(temp, cwd);
if (!rel || rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel)) {
  throw new Error("test hardware preload requires an isolated temporary working directory");
}

if (isMainThread) {
  const { mock } = await import("node:test");
  const scenario = process.env.GALERINA_TEST_HARDWARE ?? "allow";
  if (!["allow", "unknown", "deny"].includes(scenario)) throw new Error("unknown test hardware scenario");
  const verdict = scenario === "allow" ? 1 : scenario === "deny" ? -1 : 0;
  const source = new URL("../../packages/fungi/core/generic-hardware-evidence/host/supervisor-provider.mjs", import.meta.url);
  const exports = {
    createSupervisorProvider: (startService, kind) => {
      if (kind !== "cpu" && kind !== "gpu") throw new Error("unknown hardware scope");
      return {
        async read() {
          return { ok: true, verdict, at: performance.now(), cpu: { utilPct: 0 }, provenance: "TEST_ONLY" };
        },
        async close() {},
      };
    },
  };
  const [major, minor] = process.versions.node.split(".").map(Number);
  mock.module(source, major > 24 || (major === 24 && minor >= 12) ? { exports } : { namedExports: exports });
}
