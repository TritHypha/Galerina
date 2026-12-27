// Start the activated protected certificate service on demand.
// The service exits after ten minutes without connections.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  certificateServiceEndpoint, createCertificateServiceManager, probeCertificateService, startCertificateService,
} from "./index.mjs";
import { checkProtectedDirectory, checkProtectedFile, present, replaceProtected } from "./storage.mjs";
import { loadCertificateServicePolicy } from "./policy.mjs";
import { pause, trySetupLock, withSetupLock } from "./setup-lock.mjs";

const ACTIVATION = "activation.json";
const ERROR = "autostart-error.json";
const IDLE = 10 * 60 * 1000;
const fail = message => { throw new Error("protected certificate service: " + message); };

export function hasCertificateActivation(directory) {
  return present(path.join(directory, ACTIVATION));
}

async function verify(root, directory) {
  const setup = await import("./setup.mjs");
  const manager = createCertificateServiceManager({ root, directory });
  setup.verifyActivation(manager);
  if (loadCertificateServicePolicy().certificateServiceStartK3(1, 1, 1) !== 1) {
    fail("automatic start refused by policy");
  }
  return manager;
}

function forwardedArguments() {
  const out = [];
  const args = process.execArgv;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--experimental-test-module-mocks" || arg.startsWith("--import=")) out.push(arg);
    else if (arg === "--import" && i + 1 < args.length) {
      out.push(arg, args[++i]);
    }
  }
  return out;
}

export async function ensureCertificateService({ root, directory }) {
  if (!hasCertificateActivation(directory)) return false;
  const dir = checkProtectedDirectory(directory, root);
  if (await probeCertificateService(root, dir) === "running") return false;

  return withSetupLock(dir, "autostart.lock", async () => {
    if (await probeCertificateService(root, dir) === "running") return false;
    await verify(root, dir);
    const errorFile = path.join(dir, ERROR);
    if (present(errorFile)) {
      checkProtectedFile(errorFile);
      fs.unlinkSync(errorFile);
    }
    const env = { ...process.env };
    delete env.NODE_OPTIONS;
    delete env.NODE_PATH;
    const child = spawn(process.execPath, [
      ...forwardedArguments(), fileURLToPath(import.meta.url),
      fs.realpathSync(root), dir,
    ], {
      detached: true, stdio: "ignore", windowsHide: true, shell: false, cwd: dir, env,
    });
    let exited = false;
    let spawnError;
    child.once("error", e => { spawnError = e; exited = true; });
    child.once("exit", () => { exited = true; });
    child.unref();
    const deadline = Date.now() + 60000;
    try {
      while (Date.now() < deadline) {
        if (spawnError) throw spawnError;
        if (await probeCertificateService(root, dir) === "running") return true;
        if (exited) {
          let detail = "";
          if (present(errorFile)) {
            try { detail = ": " + String(JSON.parse(checkProtectedFile(errorFile).toString("utf8")).error); }
            catch { detail = ""; }
          }
          fail("automatic service start failed" + detail);
        }
        await pause(150);
      }
      fail("automatic service start timed out");
    } catch (e) {
      if (!exited) {
        try { child.kill(); } catch {}
      }
      throw e;
    }
  }, 65000);
}

async function run(root, directory) {
  const dir = checkProtectedDirectory(directory, root);
  let release;
  try {
    await verify(root, dir);
    release = trySetupLock(dir, "service-run.lock");
    if (release === undefined) fail("another on-demand service is already running");
    const endpoint = certificateServiceEndpoint(dir);
    if (process.platform !== "win32" && present(endpoint)) {
      const st = fs.lstatSync(endpoint);
      if (!st.isSocket() || st.uid !== process.getuid()) fail("refusing to replace an invalid service socket");
      if (await probeCertificateService(root, dir) !== "unavailable") fail("service is already running");
      const again = fs.lstatSync(endpoint);
      if (again.ino !== st.ino || again.dev !== st.dev) fail("service socket changed during startup");
      fs.unlinkSync(endpoint);
    }
    const service = await startCertificateService({ root, directory: dir, idleTimeoutMs: IDLE });
    for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => { void service.close(); });
    // Release the lifetime lock when the process exits, including idle shutdown.
    process.once("exit", () => {
      try { release(); } catch {}
    });
  } catch (e) {
    if (release) {
      try { release(); } catch {}
    }
    try {
      replaceProtected(path.join(dir, ERROR), JSON.stringify({ error: String(e?.message || e).slice(0, 1000) }) + "\n");
    } catch {}
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 4) {
    process.exitCode = 1;
  } else {
    try { await run(process.argv[2], process.argv[3]); }
    catch { process.exitCode = 1; }
  }
}
