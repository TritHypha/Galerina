// Operating-system protected storage. There is no plaintext fallback.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { connectSecretBus } from "./dbus.mjs";
import { loadCertificateServicePolicy } from "./policy.mjs";

const DPAPI_SHA256 = "02db9e7d52193149b4a44e98fd178e340642178e243aa2441c6cdca5399d8cb4";
const fail = message => { throw new Error("certificate service storage: " + message); };
const hash = value => createHash("sha256").update(value).digest("hex");

export function present(file) {
  try { fs.lstatSync(file); return true; }
  catch (e) { if (e.code === "ENOENT") return false; throw e; }
}

export function inside(parent, child) {
  const norm = p => process.platform === "win32" ? p.toLowerCase() : p;
  const rel = path.relative(norm(parent), norm(child));
  return rel === "" || (!rel.startsWith(".." + path.sep) && rel !== ".." && !path.isAbsolute(rel));
}

function windows(directory, operation, extra = {}) {
  const file = new URL("./windows-dpapi.ps1", import.meta.url);
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.isSymbolicLink()) fail("invalid Windows storage adapter");
  const script = fs.readFileSync(file);
  if (hash(script) !== DPAPI_SHA256) fail("Windows storage adapter pin mismatch");
  const systemRoot = process.env.SystemRoot;
  if (typeof systemRoot !== "string" || !path.win32.isAbsolute(systemRoot)) fail("Windows directory is unavailable");
  const exe = path.win32.join(systemRoot, process.arch === "ia32" && process.env.PROCESSOR_ARCHITEW6432 ? "Sysnative" : "System32",
    "WindowsPowerShell", "v1.0", "powershell.exe");
  const env = { SystemRoot: systemRoot, windir: systemRoot };
  for (const k of ["TEMP", "TMP", "LOCALAPPDATA", "USERPROFILE"]) {
    if (typeof process.env[k] === "string") env[k] = process.env[k];
  }
  const input = Buffer.from(JSON.stringify({ directory, operation, ...extra }), "utf8");
  try {
    const r = spawnSync(exe, ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand",
      Buffer.from(script.toString("utf8"), "utf16le").toString("base64")],
      { input, env, cwd: systemRoot, windowsHide: true, shell: false, timeout: 20000, maxBuffer: 1024 * 1024 });
    if (r.error || r.status !== 0) fail("Windows DPAPI or directory protection is unavailable or refused");
    const out = r.stdout.toString("utf8").trim();
    if (operation === "init" || operation === "check") {
      if (out !== "OK") fail("invalid Windows storage response");
      return undefined;
    }
    const data = Buffer.from(out, "base64");
    if (data.length === 0 || data.toString("base64") !== out) fail("invalid Windows storage response");
    return data;
  } finally { input.fill(0); }
}

function checkLocation(directory, root) {
  if (typeof directory !== "string" || !path.isAbsolute(directory)) fail("state directory must be an absolute path");
  const resolved = path.resolve(directory);
  const parent = fs.realpathSync(path.dirname(resolved));
  const actual = present(resolved) ? fs.realpathSync(resolved) : path.join(parent, path.basename(resolved));
  if (root !== undefined) {
    const project = fs.realpathSync(root);
    if (inside(project, actual) || inside(actual, project)) fail("state directory must be separate from the project");
  }
  if (present(resolved)) {
    const st = fs.lstatSync(resolved);
    if (!st.isDirectory() || st.isSymbolicLink()) fail("state directory is invalid or linked");
  }
  return actual;
}

export function checkProtectedFile(file) {
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.isSymbolicLink() || st.size > 1024 * 1024) fail("invalid protected file");
  if (process.platform !== "win32" && (st.uid !== process.getuid() || (st.mode & 0o077) !== 0)) {
    fail("file must be owned by the current user and inaccessible to other users");
  }
  return fs.readFileSync(file);
}

export function checkProtectedDirectory(directory, root) {
  const actual = checkLocation(directory, root);
  if (!present(actual)) fail("protected state directory is missing");
  if (process.platform === "win32") windows(actual, "check");
  else if (process.platform === "linux") {
    const st = fs.lstatSync(actual);
    if (st.uid !== process.getuid() || (st.mode & 0o077) !== 0) {
      fail("state directory must be owned by the current user and inaccessible to other users");
    }
  } else fail("this operating system has no supported protected storage");
  return actual;
}

export function initializeProtectedDirectory(directory, root) {
  const actual = checkLocation(directory, root);
  if (present(actual)) fail("state directory already exists; refusing to overwrite it");
  if (process.platform === "win32") windows(actual, "init");
  else if (process.platform === "linux") fs.mkdirSync(actual, { mode: 0o700 });
  else fail("this operating system has no supported protected storage");
  return checkProtectedDirectory(actual, root);
}

export function writeExclusive(file, data) {
  const fd = fs.openSync(file, "wx", 0o600);
  try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); }
  finally { fs.closeSync(fd); }
}

export function replaceProtected(file, data) {
  if (present(file)) checkProtectedFile(file);
  const temp = file + "." + randomBytes(8).toString("hex") + ".tmp";
  try {
    writeExclusive(temp, data);
    fs.renameSync(temp, file);
  } finally { fs.rmSync(temp, { force: true }); }
}

export async function withStorageLock(directory, action) {
  const lock = path.join(directory, "storage.lock");
  let fd;
  try { fd = fs.openSync(lock, "wx", 0o600); }
  catch (e) {
    if (e.code === "EEXIST") fail("storage is locked; refusing concurrent changes");
    throw e;
  }
  try { return await action(); }
  finally { fs.closeSync(fd); fs.unlinkSync(lock); }
}

const SECRET = "/org/freedesktop/secrets";
const SERVICE = "org.freedesktop.Secret.Service";
const variant = (type, value) => ({ type, value });

async function linux(action) {
  const bus = await connectSecretBus();
  try { return await action(bus); }
  finally { bus.close(); }
}

async function search(bus, id) {
  const attrs = [["application", "galerina-certificate-service"], ["entry", id]];
  const [unlocked, locked] = await bus.call(SECRET, SERVICE, "SearchItems", "a{ss}", [attrs]);
  if (locked.length !== 0) fail("Linux secret entry is locked");
  if (unlocked.length > 1) fail("duplicate Linux secret entries");
  return unlocked;
}

function validEntry(entry) {
  if (typeof entry !== "string" || !/^(issuer-(hardware|program|revocation)|caller-[a-z0-9][a-z0-9-]{0,63})$/.test(entry)) {
    fail("invalid storage entry");
  }
}

export function createProtectedStorage({ directory, root }) {
  const dir = checkProtectedDirectory(directory, root);
  if (process.platform !== "win32" && process.platform !== "linux") fail("this operating system has no supported protected storage");
  const identity = process.platform === "win32" ? dir.toLowerCase() : dir;
  const binding = entry => hash("galerina.certificate-service.storage.v1\0" + identity + "\0" + entry);
  const marker = entry => path.join(dir, entry + ".protected");

  async function exists(entry) {
    validEntry(entry);
    if (present(marker(entry))) return true;
    if (process.platform === "linux") return linux(async bus => (await search(bus, binding(entry))).length !== 0);
    return false;
  }

  return Object.freeze({
    directory: dir,
    backend: process.platform === "win32" ? "windows-dpapi-current-user" : "linux-secret-service",
    exists,
    async create(entry, secret) {
      validEntry(entry);
      if (!Buffer.isBuffer(secret) || secret.length === 0 || secret.length > 16384) fail("invalid secret");
      return withStorageLock(dir, async () => {
        checkProtectedDirectory(dir, root);
        const found = await exists(entry);
        if (loadCertificateServicePolicy().certificateServiceCreateK3(1, found ? 1 : 0) !== 1) {
          fail("entry already exists or cannot be created; refusing to overwrite it");
        }
        const id = binding(entry);
        const payload = Buffer.from(JSON.stringify({ schema: "galerina.protected-key/v1", binding: id, secret: secret.toString("base64") }));
        try {
          if (process.platform === "win32") {
            const encrypted = windows(dir, "protect", {
              file: marker(entry), data: payload.toString("base64"),
              entropy: Buffer.from(id, "hex").toString("base64"),
            });
            writeExclusive(marker(entry), JSON.stringify({
              schema: "galerina.protected-entry/v1", backend: "windows-dpapi-current-user",
              data: encrypted.toString("base64"),
            }) + "\n");
          } else {
            await linux(async bus => {
              const [collection] = await bus.call(SECRET, SERVICE, "ReadAlias", "s", ["default"]);
              if (!collection || collection === "/") fail("Linux default secret collection is unavailable");
              const [, session] = await bus.call(SECRET, SERVICE, "OpenSession", "sv", ["plain", variant("s", "")]);
              // Reserve the entry before contacting the secret store. A failed
              // or interrupted creation remains blocked instead of being retried over it.
              writeExclusive(marker(entry), JSON.stringify({
                schema: "galerina.protected-entry/v1", backend: "linux-secret-service",
              }) + "\n");
              if ((await search(bus, id)).length !== 0) fail("entry already exists; refusing to overwrite it");
              const properties = [
                ["org.freedesktop.Secret.Item.Label", variant("s", "Galerina certificate service " + entry)],
                ["org.freedesktop.Secret.Item.Attributes", variant("a{ss}", [
                  ["application", "galerina-certificate-service"], ["entry", id],
                ])],
              ];
              const [item, prompt] = await bus.call(collection, "org.freedesktop.Secret.Collection", "CreateItem",
                "a{sv}(oayays)b", [properties, [session, Buffer.alloc(0), payload, "application/octet-stream"], false]);
              if (prompt !== "/" || !item || item === "/") fail("Linux secret collection refused creation or requires unlocking");
            });
          }
        } finally { payload.fill(0); }
      });
    },
    async load(entry) {
      validEntry(entry);
      checkProtectedDirectory(dir, root);
      const policy = loadCertificateServicePolicy();
      if (!present(marker(entry))) {
        policy.certificateServiceLoadK3(1, 0, 0);
        fail("protected key is missing");
      }
      const record = JSON.parse(checkProtectedFile(marker(entry)).toString("utf8"));
      const id = binding(entry);
      let payload;
      if (process.platform === "win32") {
        if (record?.schema !== "galerina.protected-entry/v1" || record.backend !== "windows-dpapi-current-user" ||
            typeof record.data !== "string" || Object.keys(record).sort().join(",") !== "backend,data,schema") {
          fail("invalid Windows protected entry");
        }
        payload = windows(dir, "unprotect", {
          file: marker(entry), data: record.data, entropy: Buffer.from(id, "hex").toString("base64"),
        });
      } else {
        if (record?.schema !== "galerina.protected-entry/v1" || record.backend !== "linux-secret-service" ||
            Object.keys(record).sort().join(",") !== "backend,schema") fail("invalid Linux protected entry");
        payload = await linux(async bus => {
          const items = await search(bus, id);
          if (items.length !== 1) fail("protected key is missing");
          const [, session] = await bus.call(SECRET, SERVICE, "OpenSession", "sv", ["plain", variant("s", "")]);
          const [secret] = await bus.call(items[0], "org.freedesktop.Secret.Item", "GetSecret", "o", [session]);
          if (!Array.isArray(secret) || secret[0] !== session || !Buffer.isBuffer(secret[2])) fail("invalid Linux secret response");
          return secret[2];
        });
      }
      try {
        let decoded;
        try { decoded = JSON.parse(payload.toString("utf8")); }
        catch { fail("protected key is unreadable"); }
        const bound = decoded?.schema === "galerina.protected-key/v1" && decoded.binding === id &&
          typeof decoded.secret === "string";
        if (policy.certificateServiceLoadK3(1, 1, bound ? 1 : 0) !== 1) fail("protected key is bound to another entry");
        const secret = Buffer.from(decoded.secret, "base64");
        if (secret.length === 0 || secret.toString("base64") !== decoded.secret) fail("protected key is unreadable");
        return secret;
      } finally { payload.fill(0); }
    },
  });
}
