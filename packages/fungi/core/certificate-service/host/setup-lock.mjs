// Recoverable lock for setup, activation, and on-demand service startup.
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { checkProtectedFile, present, writeExclusive } from "./storage.mjs";

const fail = message => { throw new Error("certificate service setup: " + message); };
export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

function acquire(file) {
  const token = randomBytes(16).toString("hex");
  const data = JSON.stringify({ pid: process.pid, token }) + "\n";
  const temp = file + "." + token + ".tmp";
  try {
    writeExclusive(temp, data);
    fs.linkSync(temp, file);
    return data;
  } catch (e) {
    if (e.code === "EEXIST") return undefined;
    throw e;
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function owner(file) {
  if (!present(file)) return undefined;
  const data = checkProtectedFile(file).toString("utf8");
  let value;
  try { value = JSON.parse(data); } catch { fail("invalid lock: " + path.basename(file)); }
  if (!value || Object.keys(value).sort().join(",") !== "pid,token" ||
      !Number.isSafeInteger(value.pid) || value.pid < 1 || typeof value.token !== "string") {
    fail("invalid lock: " + path.basename(file));
  }
  let alive = true;
  try { process.kill(value.pid, 0); }
  catch (e) {
    if (e.code === "ESRCH") alive = false;
    else if (e.code !== "EPERM") throw e;
  }
  return { data, alive };
}

function release(file, data) {
  if (present(file) && checkProtectedFile(file).toString("utf8") === data) fs.unlinkSync(file);
}

export function trySetupLock(directory, name) {
  const file = path.join(directory, name);
  let data = acquire(file);
  if (data === undefined) {
    const current = owner(file);
    if (current && !current.alive) {
      const recovery = file + ".recovery";
      const guard = acquire(recovery);
      if (guard !== undefined) {
        try {
          const again = owner(file);
          if (again && !again.alive && again.data === current.data) fs.unlinkSync(file);
          data = acquire(file);
        } finally { release(recovery, guard); }
      }
    }
  }
  if (data === undefined) return undefined;
  let released = false;
  return () => {
    if (!released) { released = true; release(file, data); }
  };
}

export async function withSetupLock(directory, name, action, waitMs = 0) {
  const deadline = Date.now() + waitMs;
  let unlock = trySetupLock(directory, name);
  while (unlock === undefined && Date.now() < deadline) {
    await pause(100);
    unlock = trySetupLock(directory, name);
  }
  if (unlock === undefined) fail("another operation holds " + name + "; retry after it finishes");
  try { return await action(); }
  finally { unlock(); }
}
