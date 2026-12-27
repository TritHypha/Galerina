// Test-only CLI launcher. Runs in an isolated temporary directory with an
// ephemeral signed revocation registry and synthetic hardware evidence.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { installSignedRevocations } from "./signed-revocations.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PRELOAD = pathToFileURL(path.join(REPO, "tests/support/hardware-cli-preload.mjs")).href;
let dir;
let cached = null;
let cachedReceipt = null;

function developmentReceipt(output) {
  const prefix = "Development verification receipt (public): ";
  const line = String(output).split(String.fromCharCode(10)).map(l => l.trim()).find(l => l.startsWith(prefix));
  return line ? line.slice(prefix.length).trim() : null;
}

function isolated() {
  if (!dir) {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-isolated-cli-"));
    installSignedRevocations(dir);
    process.on("exit", () => fs.rmSync(dir, { recursive: true, force: true }));
  }
  return dir;
}

function cleanEnv(base = process.env, preserveProfile = false) {
  const env = { ...base };
  for (const name of Object.keys(env)) {
    if (name.startsWith("GALERINA_SIGNING_") || ["GALERINA_PROFILE", "GALERINA_MANIFEST_PROFILE", "NODE_OPTIONS", "NODE_PATH"].includes(name)) {
      delete env[name];
    }
  }
  if (preserveProfile) {
    if (Object.hasOwn(base, "GALERINA_PROFILE")) env.GALERINA_PROFILE = base.GALERINA_PROFILE;
  } else {
    env.GALERINA_PROFILE = "dev";
  }
  return env;
}

export function spawnIsolatedCli(executable, argv, options = {}) {
  const cwd = isolated();
  const originalCwd = options.cwd ?? process.cwd();
  const args = [...argv];
  args[0] = path.resolve(originalCwd, args[0]);
  if (typeof args[2] === "string" && args[2].endsWith(".fungi")) args[2] = path.resolve(originalCwd, args[2]);
  const { preserveProfile = false, ...spawnOptions } = options;
  const env = cleanEnv(options.env ?? process.env, preserveProfile);
  const opts = { ...spawnOptions, cwd, env };

  // Older fixtures use leading underscores, which are not admitted build names.
  if (["run", "build"].includes(args[1]) && typeof args[2] === "string" && path.basename(args[2]).startsWith("_") && fs.existsSync(args[2])) {
    const copy = path.join(cwd, "fixture-" + path.basename(args[2]).replace(/^_+/, ""));
    fs.copyFileSync(args[2], copy);
    args[2] = copy;
  }

  if (args[1] !== "run") return spawnSync(executable, args, opts);

  // Build first so the invocation under test sees a signed manifest.
  // Reuse the previous build only when the CLI and source are unchanged.
  const buildDir = path.join(cwd, "build");
  let identity = null;
  if (typeof args[2] === "string" && fs.existsSync(args[2]) && fs.statSync(args[2]).isFile()) {
    identity = createHash("sha256")
      .update(JSON.stringify([args[0], args[2], env.GALERINA_PROFILE ?? ""]))
      .update(fs.readFileSync(args[0]))
      .update(fs.readFileSync(args[2]))
      .digest("hex");
  }
  if (identity === null || cached !== identity) {
    cached = null;
    fs.rmSync(buildDir, { recursive: true, force: true });
    const built = spawnSync(executable, [args[0], "build", args[2]], {
      cwd, env, encoding: "utf8", timeout: options.timeout ?? 120000,
    });
    if (built.status !== 0) {
      fs.rmSync(buildDir, { recursive: true, force: true });
      // Return the compiler refusal for programs that cannot be built. This keeps
      // compile-time diagnostics visible to tests that previously ran source directly.
      return { ...built, stdout: (built.stdout ?? ""), stderr: (built.stderr ?? "") };
    }
    cached = identity;
    cachedReceipt = developmentReceipt(built.stdout ?? "");
  }
  const runArgs = [...args];
  // Execute the exact artifact built above, using only its public receipt.
  if (cachedReceipt && !runArgs.includes("--dev-receipt")) {
    runArgs.splice(3, 0, "--signed-artifact", "--dev-receipt", cachedReceipt);
  }
  return spawnSync(executable,
    ["--experimental-test-module-mocks", "--disable-warning=ExperimentalWarning", "--import", PRELOAD, ...runArgs],
    opts);
}
