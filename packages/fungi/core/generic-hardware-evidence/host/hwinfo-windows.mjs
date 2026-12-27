// Persistent read-only capture of Windows HWiNFO shared memory.
// Uses the operating system's Windows PowerShell on x64 and ARM64.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const SCRIPT_SHA256 = "c47b348590e72b062f251e447a0e72d5db46931a790d47a9866854e6da3c5f85";
const MAX_SNAPSHOT = 4194304;
const MAX_LINE = Math.ceil(MAX_SNAPSHOT / 3) * 4 + 64;

export function createWindowsHwinfoReader() {
  let child, ready, pending, closed = false, seq = 0, buffer = "";

  function fail(reason = "HWiNFO shared memory is unavailable") {
    const p = pending;
    pending = undefined;
    if (p) { clearTimeout(p.timer); p.reject(new Error(reason)); }
    const c = child;
    child = undefined;
    if (c) {
      try { c.stdin.end(); } catch {}
      try { c.kill(); } catch {}
    }
  }

  function start() {
    if (closed) return Promise.reject(new Error("HWiNFO reader is closed"));
    if (ready) return ready;
    ready = new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) { settled = true; reject(new Error("HWiNFO reader startup timed out")); }
        fail();
      }, 10000);
      const startupFailed = () => {
        clearTimeout(timer);
        if (!settled) { settled = true; reject(new Error("HWiNFO reader is unavailable")); }
        fail();
      };
      try {
        if (process.platform !== "win32") throw new Error("Windows is required");
        const file = new URL("./hwinfo-reader.ps1", import.meta.url);
        const st = fs.lstatSync(file);
        if (!st.isFile() || st.isSymbolicLink() || st.size > 16384) throw new Error("invalid HWiNFO reader");
        const script = fs.readFileSync(file);
        if (createHash("sha256").update(script).digest("hex") !== SCRIPT_SHA256) throw new Error("HWiNFO reader pin mismatch");
        const systemRoot = process.env.SystemRoot;
        if (typeof systemRoot !== "string" || !path.win32.isAbsolute(systemRoot)) throw new Error("Windows directory is unavailable");
        // A 32-bit process on 64-bit Windows must use the native system directory.
        const exe = path.win32.join(systemRoot, process.arch === "ia32" && process.env.PROCESSOR_ARCHITEW6432 ? "Sysnative" : "System32",
          "WindowsPowerShell", "v1.0", "powershell.exe");
        const env = { SystemRoot: systemRoot, windir: systemRoot };
        for (const k of ["TEMP", "TMP", "LOCALAPPDATA", "USERPROFILE"]) {
          if (typeof process.env[k] === "string") env[k] = process.env[k];
        }
        const c = spawn(exe, ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand",
          Buffer.from(script.toString("utf8"), "utf16le").toString("base64")],
          { cwd: systemRoot, env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true, shell: false });
        child = c;
        buffer = "";
        c.on("error", startupFailed);
        c.on("close", () => { if (child === c || !settled) startupFailed(); });
        for (const stream of [c.stdin, c.stdout, c.stderr]) stream.on("error", startupFailed);
        c.stderr.on("data", startupFailed);
        c.stdout.setEncoding("ascii");
        c.stdout.on("data", chunk => {
          if (child !== c) return;
          buffer += chunk;
          if (buffer.length > MAX_LINE) { startupFailed(); return; }
          let lf;
          while ((lf = buffer.indexOf("\n")) >= 0) {
            const line = buffer.slice(0, lf).replace(/\r$/, "");
            buffer = buffer.slice(lf + 1);
            if (!settled) {
              if (line !== "READY") { startupFailed(); return; }
              settled = true;
              clearTimeout(timer);
              resolve();
              continue;
            }
            const p = pending;
            if (!p) { startupFailed(); return; }
            const match = /^([0-9]+) (OK|ERR)(?: ([A-Za-z0-9+/]+={0,2}))?$/.exec(line);
            if (!match || Number(match[1]) !== p.seq) { startupFailed(); return; }
            pending = undefined;
            clearTimeout(p.timer);
            if (match[2] === "ERR" && match[3] === undefined) {
              p.reject(new Error("HWiNFO shared memory is unavailable or changed during capture"));
              continue;
            }
            if (match[2] !== "OK" || !match[3]) {
              p.reject(new Error("invalid HWiNFO reader response"));
              startupFailed();
              return;
            }
            const data = Buffer.from(match[3], "base64");
            if (data.length < 44 || data.length > MAX_SNAPSHOT || data.toString("base64") !== match[3]) {
              p.reject(new Error("invalid HWiNFO reader response"));
              startupFailed();
              return;
            }
            p.resolve(data);
          }
        });
      } catch {
        startupFailed();
      }
    });
    return ready;
  }

  return Object.freeze({
    start,
    async snapshot() {
      await start();
      if (closed || !child || pending) throw new Error("HWiNFO reader is unavailable or busy");
      if (seq >= 4294967295) { fail(); throw new Error("HWiNFO reader sequence exhausted"); }
      const id = ++seq;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => fail("HWiNFO capture timed out"), 900);
        pending = { seq: id, resolve, reject, timer };
        child.stdin.write(String(id) + "\n");
      });
    },
    close() {
      if (closed) return;
      closed = true;
      fail("HWiNFO reader is closed");
    },
  });
}
