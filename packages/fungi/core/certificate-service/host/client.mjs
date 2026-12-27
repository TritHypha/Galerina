// Client connections to the authenticated protected certificate service.
// Configuration contains only paths and caller names, never keys.
import fs from "node:fs";
import os from "node:os";
import { generateKeyPairSync, createPrivateKey } from "node:crypto";
import path from "node:path";
import { createPublicKey } from "node:crypto";
import { loadCertificateServicePolicy } from "./policy.mjs";
import {
  checkProtectedDirectory, checkProtectedFile, initializeProtectedDirectory,
  createProtectedStorage, present, replaceProtected, withStorageLock, writeExclusive,
} from "./storage.mjs";

const SCHEMA = "galerina.certificate-service-connections/v1";
const fail = message => { throw new Error("protected certificate service: " + message); };
const plain = v => v !== null && typeof v === "object" && !Array.isArray(v);

export const LEGACY_PROGRAM_SERVICE_DISABLED =
  "The unauthenticated program certificate service is disabled. Use packages/fungi/core/certificate-service/host/cli.mjs serve for the authenticated protected certificate service.";

export function defaultConnectionDirectory() {
  return path.join(os.userInfo().homedir, ".galerina-cs");
}

function validateConnection(c) {
  if (!plain(c) || Object.keys(c).sort().join(",") !== "caller,callerDirectory,directory") {
    fail("invalid connection configuration");
  }
  if (typeof c.directory !== "string" || !path.isAbsolute(c.directory) ||
      typeof c.callerDirectory !== "string" || !path.isAbsolute(c.callerDirectory) ||
      typeof c.caller !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(c.caller)) {
    fail("connection requires absolute directories and a valid caller");
  }
  return { directory: c.directory, callerDirectory: c.callerDirectory, caller: c.caller };
}

export function defaultCertificateConnection(purpose, configDirectory = defaultConnectionDirectory()) {
  if (!["program", "hardware"].includes(purpose)) {
    fail("no connection is configured for " + purpose +
      "; configure one with packages/fungi/core/certificate-service/host/cli.mjs connect");
  }
  return {
    directory: path.join(configDirectory, "s"),
    callerDirectory: path.join(configDirectory, "c"),
    caller: "local-" + purpose,
  };
}

export function isDefaultCertificateService(directory, configDirectory = defaultConnectionDirectory()) {
  const normalize = p => {
    const resolved = path.resolve(p);
    return process.platform === "win32" ? resolved.toLowerCase() : resolved;
  };
  return normalize(directory) === normalize(path.join(configDirectory, "s"));
}

export function initializeDefaultCertificateService(root, configDirectory = defaultConnectionDirectory()) {
  if (!present(configDirectory)) initializeProtectedDirectory(configDirectory, root);
  const dir = checkProtectedDirectory(configDirectory, root);
  const service = path.join(dir, "s");
  const callers = path.join(dir, "c");
  if (present(service) || present(callers)) fail("default service directory already exists; refusing to overwrite it");
  initializeProtectedDirectory(service, root);
  initializeProtectedDirectory(callers, root);
  return service;
}

// Prepare separate, purpose-limited caller keys for the same operating-system
// account. Existing disabled callers remain disabled. Missing keys are never
// replaced automatically.
export async function prepareDefaultCertificateCallers({
  root, configDirectory = defaultConnectionDirectory(), storage, callerStorage,
}) {
  const dir = checkProtectedDirectory(configDirectory, root);
  const service = await import("./index.mjs");
  const defaults = defaultCertificateConnection("program", dir);
  const manager = service.createCertificateServiceManager({
    root, directory: defaults.directory, ...(storage ? { storage } : {}),
  });
  const callers = callerStorage ?? createProtectedStorage({ directory: defaults.callerDirectory, root });
  return withStorageLock(dir, async () => {
    for (const purpose of ["program", "hardware"]) {
      const { caller } = defaultCertificateConnection(purpose, dir);
      const entry = "caller-" + caller;
      const marker = path.join(dir, "automatic-" + purpose + ".initialized");
      const pending = path.join(dir, "automatic-" + purpose + ".pending");
      const existing = manager.callers().find(c => c.id === caller);
      let exists = await callers.exists(entry);
      const markerText = "galerina.certificate-service.automatic/v1\n";
      if (present(pending) && checkProtectedFile(pending).toString("utf8") !== markerText) {
        fail("invalid default caller setup record: " + caller);
      }
      if (!present(marker)) {
        if (existing || exists) fail("default caller already exists without automatic setup record: " + caller);
        if (!present(pending)) writeExclusive(pending, markerText);
        writeExclusive(marker, markerText);
      } else if (checkProtectedFile(marker).toString("utf8") !== markerText) {
        fail("invalid default caller setup record: " + caller);
      }
      const resuming = present(pending);
      if (!exists && !existing && resuming) {
        const pair = generateKeyPairSync("ed25519");
        const secret = pair.privateKey.export({ type: "pkcs8", format: "der" });
        try { await callers.create(entry, secret); }
        finally { secret.fill(0); }
        exists = true;
      }
      if (!exists || (!existing && !resuming)) fail("default caller setup is incomplete or missing: " + caller);
      const secret = await callers.load(entry);
      let publicKey;
      try {
        publicKey = createPublicKey(createPrivateKey({ key: secret, format: "der", type: "pkcs8" }))
          .export({ type: "spki", format: "der" }).toString("base64");
      } finally { secret.fill(0); }
      if (!existing) {
        await manager.registerCaller({ id: caller, publicKey, purposes: [service.PURPOSES[purpose]] });
      } else if (existing.publicKey !== publicKey ||
          existing.purposes.length !== 1 || existing.purposes[0] !== service.PURPOSES[purpose]) {
        fail("default caller registration does not match: " + caller);
      }
      if (resuming) fs.unlinkSync(pending);
    }
  });
}

function readConnections(configDirectory) {
  if (!present(configDirectory)) return {};
  const dir = checkProtectedDirectory(configDirectory);
  const file = path.join(dir, "connections.json");
  if (!present(file)) return {};
  const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(checkProtectedFile(file)));
  if (!plain(data) || data.schema !== SCHEMA ||
      Object.keys(data).some(k => !["schema", "program", "hardware", "revocation"].includes(k))) {
    fail("invalid connection configuration");
  }
  const out = {};
  for (const name of ["program", "hardware", "revocation"]) {
    if (Object.hasOwn(data, name)) out[name] = validateConnection(data[name]);
  }
  return out;
}

export async function saveCertificateConnection(purpose, connection, configDirectory = defaultConnectionDirectory(), root = undefined) {
  if (!["program", "hardware", "revocation"].includes(purpose)) fail("unknown connection purpose");
  const c = validateConnection(connection);
  checkProtectedDirectory(c.directory);
  checkProtectedFile(path.join(c.callerDirectory, "caller-" + c.caller + ".protected"));
  if (!present(configDirectory)) initializeProtectedDirectory(configDirectory, root);
  const dir = checkProtectedDirectory(configDirectory);
  return withStorageLock(dir, async () => {
    const connections = readConnections(dir);
    if (Object.hasOwn(connections, purpose)) fail("connection already exists for " + purpose + "; refusing to overwrite it");
    connections[purpose] = c;
    replaceProtected(path.join(dir, "connections.json"), JSON.stringify({ schema: SCHEMA, ...connections }, null, 2) + "\n");
    return c;
  });
}

export function resolveCertificateConnection(purpose, { configDirectory = defaultConnectionDirectory(), env = process.env } = {}) {
  if (!["program", "hardware", "revocation"].includes(purpose)) fail("unknown connection purpose");
  const saved = readConnections(configDirectory)[purpose];
  let selected = saved;
  // Hardware production connections never accept environment overrides.
  if (purpose === "program") {
    const values = [
      env.GALERINA_CERTIFICATE_SERVICE_DIR,
      env.GALERINA_CERTIFICATE_CALLER_DIR,
      env.GALERINA_CERTIFICATE_CALLER,
    ];
    if (values.some(v => v !== undefined)) {
      if (values.some(v => typeof v !== "string" || v.length === 0)) {
        fail("configuration is incomplete");
      }
      const explicit = validateConnection({ directory: values[0], callerDirectory: values[1], caller: values[2] });
      if (saved && JSON.stringify(saved) !== JSON.stringify(explicit)) {
        fail("environment configuration conflicts with the saved connection");
      }
      selected = explicit;
    }
  }
  if (!selected && ["program", "hardware"].includes(purpose)) {
    const automatic = defaultCertificateConnection(purpose, configDirectory);
    if (!present(automatic.directory) ||
        !present(path.join(automatic.callerDirectory, "caller-" + automatic.caller + ".protected"))) {
      fail("default authenticated service is unavailable for " + purpose +
        "; start it with packages/fungi/core/certificate-service/host/cli.mjs serve");
    }
    checkProtectedDirectory(configDirectory);
    checkProtectedDirectory(automatic.directory);
    checkProtectedFile(path.join(automatic.callerDirectory, "caller-" + automatic.caller + ".protected"));
    selected = automatic;
  }
  const configured = selected ? 1 : 0;
  if (loadCertificateServicePolicy().certificateServiceRouteK3(configured, 1) !== 1) {
    fail("no connection is configured for " + purpose +
      "; configure one with packages/fungi/core/certificate-service/host/cli.mjs connect");
  }
  return Object.freeze({ ...selected });
}

export async function requestProtectedCertificate({ root, purpose, payload, connection }) {
  const c = validateConnection(connection ?? resolveCertificateConnection(purpose));
  if (loadCertificateServicePolicy().certificateServiceRouteK3(1, 1) !== 1) fail("connection refused by policy");
  if (!["program", "hardware", "revocation"].includes(purpose)) fail("unknown connection purpose");
  checkProtectedDirectory(c.directory, root);
  checkProtectedDirectory(c.callerDirectory, root);
  const service = await import("./index.mjs");
  const callerPrivateKey = await service.loadCallerKey({ directory: c.callerDirectory, caller: c.caller });
  const automatic = await import("./autostart.mjs");
  const request = () => service.requestCertificateService({
    root, directory: c.directory, caller: c.caller, callerPrivateKey,
    purpose: service.PURPOSES[purpose], payload,
  });
  await automatic.ensureCertificateService({ root, directory: c.directory });
  try { return await request(); }
  catch (e) {
    // Retry only when no connection was made, for example if an idle service
    // stopped between the readiness check and the request.
    if (e?.connectionUnavailable !== true || !automatic.hasCertificateActivation(c.directory)) throw e;
    await automatic.ensureCertificateService({ root, directory: c.directory });
    return request();
  }
}

export function createProtectedHardwareIssuer({ root, authority, connection }) {
  const c = validateConnection(connection ?? resolveCertificateConnection("hardware"));
  return Object.freeze({
    asynchronous: true,
    async issue(publicKey, device) {
      const status = authority.status();
      if (status.verdict !== 1) fail("hardware delegation refused: " + String(status.reason ?? "unknown"));
      const encoded = (publicKey?.type === "public" ? publicKey : createPublicKey(publicKey)).export({ type: "spki", format: "der" }).toString("base64");
      const result = await requestProtectedCertificate({
        root, purpose: "hardware", connection: c,
        payload: { publicKey: encoded, device: { id: device.id, kind: device.kind } },
      });
      const certificate = result?.certificate;
      if (authority.verifyCertificate(certificate, { deviceId: device.id, kind: device.kind }) !== 1 ||
          certificate.body.publicKey !== encoded) {
        fail("hardware certificate failed verification");
      }
      return certificate;
    },
    // Closing a sensor discards its in-memory sensor key. The protected service
    // does not expose a remote certificate-revocation operation.
    revoke() {},
  });
}

export function productionHardwareIssuer(root, authority) {
  // Do not inspect user configuration until a dedicated hardware issuer exists.
  if (authority.status().verdict !== 1) return undefined;
  return Object.freeze({
    asynchronous: true,
    async issue(publicKey, device) {
      return createProtectedHardwareIssuer({ root, authority }).issue(publicKey, device);
    },
    // Retiring a sensor discards its in-memory key; its certificate expires.
    revoke() {},
  });
}
