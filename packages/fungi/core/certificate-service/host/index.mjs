// Shared certificate service manager. Issuer private keys never leave the service.
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import {
  createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, verify,
} from "node:crypto";
import {
  DELEGATION_FILE, PROGRAM_POLICY_FILE, createCertificateAuthority, createProgramCertificateAuthority,
  draftCertificatePolicy, draftProgramCertificatePolicy, keyIdOf, publicText,
} from "../../generic-hardware-evidence/host/certificates.mjs";
import {
  RENEWAL_DELEGATION_FILE, RENEWAL_PURPOSE, assertSeparateRenewalIssuer, loadRenewalDelegation,
  loadRenewalDenials, readPublicJson, renewalRoot,
} from "../../revocation-freshness/host/delegation.mjs";
import { readRevocationCheckpoint } from "../../revocation-freshness/host/index.mjs";
import { draftRenewalDelegation, renewDelegatedRevocations } from "../../revocation-freshness/host/renewal.mjs";
import { loadCertificateServicePolicy } from "./policy.mjs";
import {
  checkProtectedDirectory, checkProtectedFile, createProtectedStorage, inside, present,
  replaceProtected, withStorageLock, writeExclusive,
} from "./storage.mjs";
import {
  BUNDLE_ALGORITHM, approvalBytes, approvalCanonical, approvalManifest, verifyBundledDelegation,
} from "./approval.mjs";

export const PURPOSES = Object.freeze({
  hardware: "hardware-sensor-certificates.issue",
  program: "program-certificates.issue",
  revocation: RENEWAL_PURPOSE,
});
const FILES = Object.freeze({
  hardware: DELEGATION_FILE,
  program: PROGRAM_POLICY_FILE,
  revocation: RENEWAL_DELEGATION_FILE,
});
const LIMIT = 1024 * 1024;
const plain = v => v !== null && typeof v === "object" && !Array.isArray(v);
const fail = message => { throw new Error("certificate service: " + message); };
const hash = v => createHash("sha256").update(approvalCanonical(v)).digest("hex");

function exact(v, keys, optional = []) {
  if (!plain(v)) fail("malformed request or record");
  for (const k of keys) if (!Object.hasOwn(v, k)) fail("missing field: " + k);
  for (const k of Object.keys(v)) if (!keys.includes(k) && !optional.includes(k)) fail("unknown field: " + k);
}
function purposeName(value) {
  const name = Object.keys(PURPOSES).find(k => k === value || PURPOSES[k] === value);
  if (!name) fail("unknown purpose");
  return name;
}
function callerId(id) {
  if (typeof id !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)) fail("invalid caller identifier");
  return id;
}
function decodePublic(text) {
  if (typeof text !== "string") fail("invalid public key");
  const b = Buffer.from(text, "base64");
  if (b.toString("base64") !== text) fail("invalid public key");
  const key = createPublicKey({ key: b, format: "der", type: "spki" });
  if (key.asymmetricKeyType !== "ed25519") fail("expected an Ed25519 public key");
  return key;
}
function readJson(file) {
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(checkProtectedFile(file)));
}
const json = v => JSON.stringify(v, null, 2) + "\n";

export function certificateServiceEndpoint(directory) {
  const real = fs.realpathSync(directory);
  if (process.platform === "win32") {
    return "\\\\.\\pipe\\galerina-certificate-service-" + createHash("sha256").update(real.toLowerCase()).digest("hex").slice(0, 32);
  }
  const endpoint = path.join(real, "service.sock");
  if (Buffer.byteLength(endpoint) > 100) fail("state directory path is too long for a local socket");
  return endpoint;
}

function rootBinding(root) {
  const real = fs.realpathSync(root);
  return createHash("sha256").update(process.platform === "win32" ? real.toLowerCase() : real).digest("hex");
}

export function callerRequestBytes(challenge, binding, request) {
  return Buffer.concat([
    Buffer.from("galerina.certificate-service.request.v1\0", "utf8"),
    Buffer.from(approvalCanonical({
      challenge, binding, caller: request.caller, purpose: request.purpose, payload: request.payload,
    }), "utf8"),
  ]);
}

function readCallers(dir) {
  const file = path.join(dir, "callers.json");
  if (!present(file)) return [];
  const data = readJson(file);
  exact(data, ["schema", "callers"]);
  if (data.schema !== "galerina.certificate-service-callers/v1" || !Array.isArray(data.callers)) fail("invalid caller registry");
  const ids = new Set(), keys = new Set();
  for (const c of data.callers) {
    exact(c, ["id", "publicKey", "purposes", "enabled"]);
    callerId(c.id);
    decodePublic(c.publicKey);
    if (ids.has(c.id) || keys.has(c.publicKey)) fail("duplicate caller");
    if (typeof c.enabled !== "boolean" || !Array.isArray(c.purposes) || c.purposes.length === 0 ||
        new Set(c.purposes).size !== c.purposes.length ||
        c.purposes.some(p => !Object.values(PURPOSES).includes(p))) fail("invalid caller permissions");
    ids.add(c.id); keys.add(c.publicKey);
  }
  return data.callers;
}

function publicRecord(dir, name) {
  const file = path.join(dir, "issuer-" + name + ".public.json");
  if (!present(file)) fail("issuer key is not provisioned: " + name);
  const r = readJson(file);
  exact(r, ["schema", "purpose", "keyId", "publicKey"]);
  if (r.schema !== "galerina.certificate-service-public/v1" || r.purpose !== PURPOSES[name] ||
      keyIdOf(decodePublic(r.publicKey)) !== r.keyId) fail("invalid issuer public record");
  return r;
}

export function createCertificateServiceManager({ root, directory, storage }) {
  root = fs.realpathSync(root);
  const dir = checkProtectedDirectory(directory, root);
  // Tests may inject an isolated storage adapter through this library option.
  // The command line always uses operating-system protected storage.
  const store = storage ?? createProtectedStorage({ directory: dir, root });
  const binding = rootBinding(root);

  function publicKeys() {
    const out = {};
    for (const name of Object.keys(PURPOSES)) {
      if (present(path.join(dir, "issuer-" + name + ".public.json"))) out[name] = publicRecord(dir, name);
    }
    return out;
  }

  async function provision(selection = "all") {
    const names = selection === "all" ? Object.keys(PURPOSES) : [purposeName(selection)];
    for (const name of names) {
      if (present(path.join(dir, "issuer-" + name + ".public.json")) || await store.exists("issuer-" + name)) {
        fail("issuer key already exists; refusing to overwrite it: " + name);
      }
    }
    const generated = names.map(name => ({ name, pair: generateKeyPairSync("ed25519") }));
    const ids = new Set(Object.values(publicKeys()).map(r => r.keyId));
    for (const c of readCallers(dir)) ids.add(keyIdOf(decodePublic(c.publicKey)));
    for (const { pair } of generated) {
      const id = keyIdOf(pair.publicKey);
      if (ids.has(id)) fail("generated issuer key is not separate");
      ids.add(id);
    }
    const out = {};
    for (const { name, pair } of generated) {
      const secret = pair.privateKey.export({ type: "pkcs8", format: "der" });
      try { await store.create("issuer-" + name, secret); }
      finally { secret.fill(0); }
      const record = {
        schema: "galerina.certificate-service-public/v1", purpose: PURPOSES[name],
        keyId: keyIdOf(pair.publicKey), publicKey: publicText(pair.publicKey),
      };
      writeExclusive(path.join(dir, "issuer-" + name + ".public.json"), json(record));
      out[name] = record;
    }
    return out;
  }

  async function registerCaller({ id, publicKey, purposes }) {
    callerId(id);
    const key = decodePublic(publicKey);
    if (!Array.isArray(purposes) || purposes.length === 0) fail("caller requires at least one purpose");
    const normalized = purposes.map(p => PURPOSES[purposeName(p)]);
    if (new Set(normalized).size !== normalized.length) fail("duplicate caller purpose");
    return withStorageLock(dir, async () => {
      const callers = readCallers(dir);
      if (callers.some(c => c.id === id || c.publicKey === publicKey)) fail("caller already exists; refusing to overwrite it");
      if (Object.values(publicKeys()).some(r => r.publicKey === publicKey)) fail("caller key must differ from issuer keys");
      const pin = renewalRoot(root);
      if (keyIdOf(pin.ed) === keyIdOf(key)) fail("caller key must differ from the root");
      callers.push({ id, publicKey, purposes: normalized, enabled: true });
      replaceProtected(path.join(dir, "callers.json"), json({ schema: "galerina.certificate-service-callers/v1", callers }));
      return callers[callers.length - 1];
    });
  }

  async function disableCaller(id) {
    callerId(id);
    return withStorageLock(dir, async () => {
      const callers = readCallers(dir);
      const c = callers.find(x => x.id === id);
      if (!c) fail("unknown caller");
      c.enabled = false;
      replaceProtected(path.join(dir, "callers.json"), json({ schema: "galerina.certificate-service-callers/v1", callers }));
    });
  }

  function delegation(name) {
    const now = Date.now();
    const record = publicRecord(dir, name);
    const d = readPublicJson(root, FILES[name], true);
    if (d === undefined) fail("root delegation is missing for " + PURPOSES[name]);
    if (name === "hardware" || name === "program") {
      const authority = name === "hardware" ? createCertificateAuthority({ root }) : createProgramCertificateAuthority({ root });
      const status = authority.status();
      if (status.verdict !== 1) fail("root delegation refused for " + PURPOSES[name] + ": " + String(status.reason ?? "unknown"));
      if (status.issuerKeyId !== record.keyId) fail("stored issuer does not match the root delegation");
    } else {
      const loaded = loadRenewalDelegation(root);
      if (!loaded) fail("root delegation is missing for " + PURPOSES[name]);
      if (now < loaded.start || now >= loaded.end) fail("renewal delegation is not active");
      if (loaded.delegation.issuer.keyId !== record.keyId ||
          loaded.delegation.issuer.publicKey !== record.publicKey) fail("stored issuer does not match the root delegation");
      const checkpoint = readRevocationCheckpoint(root);
      const denials = loadRenewalDenials(root);
      if (checkpoint?.denials !== undefined && denials === undefined) fail("recorded renewal denial notice is missing");
      if (denials?.denied.some(e => e.keyId === record.keyId) ||
          checkpoint?.deniedIssuers?.includes(record.keyId) ||
          checkpoint?.revoked.some(e => e.keyId === record.keyId)) fail("renewal issuer is REVOKED");
      if (checkpoint?.delegation !== undefined) {
        const previous = checkpoint.delegation;
        if (loaded.delegation.serial < previous.serial ||
            (loaded.delegation.serial === previous.serial && loaded.digest !== previous.digest)) {
          fail("renewal delegation was rolled back or conflicts");
        }
      }
      const current = readPublicJson(root, "governance/revocations.json");
      if (current?.schemaVersion === 2) {
        // An expired list may be renewed, but a list that revokes this issuer
        // cannot authorize further renewal.
        if (Array.isArray(current.revoked) && current.revoked.some(e => e?.keyId === record.keyId)) {
          fail("renewal issuer is REVOKED");
        }
      }
    }
    if (d.issuer?.keyId !== record.keyId || d.issuer?.publicKey !== record.publicKey) {
      fail("stored issuer does not match the root delegation");
    }
    return { d, record, digest: hash(d) };
  }

  function separated(name, record) {
    for (const [other, r] of Object.entries(publicKeys())) {
      if (other !== name && (r.keyId === record.keyId || r.publicKey === record.publicKey)) return false;
    }
    for (const other of Object.keys(PURPOSES)) {
      if (other === name) continue;
      const d = readPublicJson(root, FILES[other], true);
      if (d !== undefined && (d?.issuer?.keyId === record.keyId || d?.issuer?.publicKey === record.publicKey)) return false;
    }
    if (readCallers(dir).some(c => c.publicKey === record.publicKey)) return false;
    return true;
  }

  function checkRollback(name, current) {
    const file = path.join(dir, "delegation-state.json");
    const marker = path.join(dir, "delegation-state.initialized");
    let state = {};
    if (present(file)) {
      const data = readJson(file);
      exact(data, ["schema", "binding", "delegations"]);
      if (data.schema !== "galerina.certificate-service-state/v1" || data.binding !== binding || !plain(data.delegations)) {
        fail("delegation state is invalid or belongs to another project");
      }
      state = data.delegations;
    } else if (present(marker)) fail("delegation state is missing");

    const previous = state[name];
    if (previous !== undefined) {
      exact(previous, ["serial", "digest"]);
      if (current.d.serial < previous.serial ||
          (current.d.serial === previous.serial && current.digest !== previous.digest)) return false;
    }
    if (previous === undefined || previous.serial !== current.d.serial) {
      state[name] = { serial: current.d.serial, digest: current.digest };
      if (!present(marker)) writeExclusive(marker, "galerina.certificate-service-state/v1\n");
      replaceProtected(file, json({ schema: "galerina.certificate-service-state/v1", binding, delegations: state }));
    }
    return true;
  }

  function authenticate(challenge, request) {
    exact(request, ["caller", "purpose", "payload", "signature"]);
    callerId(request.caller);
    const caller = readCallers(dir).find(c => c.id === request.caller);
    if (!caller || !caller.enabled) fail("caller authentication failed");
    if (typeof request.signature !== "string") fail("caller authentication failed");
    const sig = Buffer.from(request.signature, "base64");
    if (sig.length !== 64 || sig.toString("base64") !== request.signature ||
        !verify(null, callerRequestBytes(challenge, binding, request), decodePublic(caller.publicKey), sig)) {
      fail("caller authentication failed");
    }
    return caller;
  }

  async function handle(challenge, request) {
    const caller = authenticate(challenge, request);
    if (!Object.values(PURPOSES).includes(request.purpose)) fail("unknown purpose");
    const name = purposeName(request.purpose);
    const policy = loadCertificateServicePolicy();
    const permitted = caller.purposes.includes(request.purpose) ? 1 : 0;
    if (permitted !== 1) {
      policy.certificateServiceRequestK3(1, 0, 0, 0, 0);
      fail("caller is not permitted to use " + request.purpose);
    }

    let current;
    try { current = delegation(name); }
    catch (e) {
      policy.certificateServiceRequestK3(1, 1, 0, 0, 0);
      throw e;
    }
    const separate = separated(name, current.record) ? 1 : 0;
    const fresh = separate && checkRollback(name, current) ? 1 : 0;
    if (policy.certificateServiceRequestK3(1, permitted, 1, separate, fresh) !== 1) {
      fail("request refused by certificate service policy");
    }

    const payload = request.payload;
    if (name === "hardware") {
      exact(payload, ["publicKey", "device"]);
      exact(payload.device, ["id", "kind"]);
    } else if (name === "program") {
      exact(payload, ["publicKey", "manifestDigest"]);
    } else {
      exact(payload, [], ["days", "revoke", "reason"]);
      if (payload.revoke !== undefined && !Array.isArray(payload.revoke)) fail("invalid revocation list");
    }

    const secret = await store.load("issuer-" + name);
    let privateKey;
    try {
      privateKey = createPrivateKey({ key: secret, format: "der", type: "pkcs8" });
    } finally { secret.fill(0); }
    if (publicText(createPublicKey(privateKey)) !== current.record.publicKey) fail("stored private key does not match its public record");

    // Recheck authorization after asynchronous storage access.
    const callerAgain = authenticate(challenge, request);
    const again = delegation(name);
    const separateAgain = separated(name, again.record) ? 1 : 0;
    const freshAgain = again.digest === current.digest && checkRollback(name, again) ? 1 : 0;
    if (loadCertificateServicePolicy().certificateServiceRequestK3(
      1, callerAgain.purposes.includes(request.purpose) ? 1 : 0, 1, separateAgain, freshAgain) !== 1) {
      fail("authorization changed before signing");
    }

    if (name === "hardware") {
      const subject = decodePublic(payload.publicKey);
      if (Object.values(publicKeys()).some(r => r.publicKey === payload.publicKey)) fail("subject key must differ from issuer keys");
      return { certificate: createCertificateAuthority({ root }).openIssuer(privateKey).issue(subject, payload.device) };
    }
    if (name === "program") {
      if (Object.values(publicKeys()).some(r => r.publicKey === payload.publicKey)) fail("subject key must differ from issuer keys");
      return { certificate: createProgramCertificateAuthority({ root }).openIssuer(privateKey).issue(payload.publicKey, payload.manifestDigest) };
    }

    const options = {};
    if (payload.days !== undefined) options.days = payload.days;
    if (payload.revoke !== undefined) options.revoke = payload.revoke;
    if (payload.reason !== undefined) options.reason = payload.reason;

    // Keep one outstanding renewal so concurrent or repeated requests cannot
    // produce conflicting lists with the same sequence.
    const pendingFile = path.join(dir, "pending-renewal.json");
    const installed = readPublicJson(root, "governance/revocations.json");
    if (present(pendingFile)) {
      const pending = readJson(pendingFile);
      exact(pending, ["schema", "list", "requestDigest"]);
      if (pending.schema !== "galerina.certificate-service-renewal/v1") fail("invalid pending renewal");
      const installedSequence = installed?.schemaVersion === 2 ? installed.sequence : 0;
      if (pending.list.sequence > installedSequence && Date.parse(pending.list.expiresAt) > Date.now() &&
          pending.list.renewalDelegation === approvalDigest(current.d)) {
        if (pending.requestDigest === hash(payload)) return { revocations: pending.list };
        fail("a renewed revocation list is awaiting installation");
      }
    }
    const list = renewDelegatedRevocations(root, privateKey, options);
    replaceProtected(pendingFile, json({
      schema: "galerina.certificate-service-renewal/v1", list, requestDigest: hash(payload),
    }));
    return { revocations: list };
  }

  function draftApproval({ audience = "development", days = 30 } = {}) {
    if (!Number.isInteger(days) || days < 1 || days > 90) fail("delegation validity must be 1 to 90 days");
    const pin = renewalRoot(root);
    const issuedAt = new Date().toISOString();
    const keys = Object.fromEntries(Object.keys(PURPOSES).map(name => [name, decodePublic(publicRecord(dir, name).publicKey)]));
    const serial = name => {
      const existing = readPublicJson(root, FILES[name], true);
      let previous = existing !== undefined && Number.isSafeInteger(existing.serial) ? existing.serial : 0;
      const stateFile = path.join(dir, "delegation-state.json");
      if (present(stateFile)) {
        const state = readJson(stateFile);
        if (state.binding !== binding) fail("delegation state belongs to another project");
        previous = Math.max(previous, state.delegations?.[name]?.serial ?? 0);
      }
      return previous + 1;
    };
    const hardware = draftCertificatePolicy({
      rootKeyId: pin.id, issuerPublicKey: keys.hardware, serial: serial("hardware"), issuedAt, lifetimeDays: days,
    });
    const program = draftProgramCertificatePolicy({
      rootKeyId: pin.id, issuerPublicKey: keys.program, serial: serial("program"), issuedAt, lifetimeDays: days, audience,
    });
    const revocation = draftRenewalDelegation(root, keys.revocation, { days, listDays: Math.min(7, days) });
    assertSeparateRenewalIssuer(root, revocation);
    const delegations = { hardware, program, revocation };
    for (const name of Object.keys(PURPOSES)) {
      if (!separated(name, publicRecord(dir, name))) fail("issuer keys must be separate");
    }
    const list = [hardware, program, revocation];
    if (new Set(list.map(d => d.issuer.keyId)).size !== 3) fail("issuer keys must be separate");
    return {
      schema: "galerina.certificate-service-approval-draft/v1",
      delegations,
      approval: approvalManifest(list),
    };
  }

  // Resumable setup reuses every existing protected issuer key. A missing
  // public record is reconstructed from the existing private key.
  async function prepareIssuers({ createMissing = false, expected = {}, onCreated = () => {} } = {}) {
    const pin = renewalRoot(root);
    const out = {};
    for (const name of Object.keys(PURPOSES)) {
      const file = path.join(dir, "issuer-" + name + ".public.json");
      const hasPublic = present(file);
      const hasSecret = await store.exists("issuer-" + name);
      if (hasPublic && !hasSecret) fail("issuer private key is missing; refusing to replace it: " + name);
      if (!hasPublic && !hasSecret) {
        if (Object.hasOwn(expected, name)) fail("previously prepared issuer key is missing; refusing to replace it: " + name);
        if (!createMissing) fail("issuer key is not provisioned: " + name);
        await provision(name);
      }
      const secret = await store.load("issuer-" + name);
      let publicKey;
      try {
        const privateKey = createPrivateKey({ key: secret, format: "der", type: "pkcs8" });
        if (privateKey.asymmetricKeyType !== "ed25519") fail("invalid stored issuer key: " + name);
        publicKey = createPublicKey(privateKey);
      } finally { secret.fill(0); }
      const record = {
        schema: "galerina.certificate-service-public/v1", purpose: PURPOSES[name],
        keyId: keyIdOf(publicKey), publicKey: publicText(publicKey),
      };
      if (present(file)) {
        if (approvalCanonical(publicRecord(dir, name)) !== approvalCanonical(record)) {
          fail("stored private key does not match its public record: " + name);
        }
      } else {
        writeExclusive(file, json(record));
      }
      if (record.keyId === keyIdOf(pin.ed)) fail("issuer key must differ from the root");
      if (Object.hasOwn(expected, name) && expected[name] !== record.publicKey) {
        fail("issuer key changed since setup: " + name);
      }
      out[name] = record;
      onCreated(name, record);
    }
    for (const name of Object.keys(PURPOSES)) {
      if (!separated(name, out[name])) fail("issuer keys must be separate");
    }
    return out;
  }

  async function createInitialRevocations() {
    const current = delegation("revocation");
    const secret = await store.load("issuer-revocation");
    let privateKey;
    try { privateKey = createPrivateKey({ key: secret, format: "der", type: "pkcs8" }); }
    finally { secret.fill(0); }
    if (publicText(createPublicKey(privateKey)) !== current.record.publicKey) {
      fail("stored private key does not match its public record");
    }
    const again = delegation("revocation");
    const separate = separated("revocation", again.record) ? 1 : 0;
    const fresh = again.digest === current.digest && checkRollback("revocation", again) ? 1 : 0;
    if (loadCertificateServicePolicy().certificateServiceRequestK3(1, 1, 1, separate, fresh) !== 1) {
      fail("authorization changed before signing");
    }
    return renewDelegatedRevocations(root, privateKey, {});
  }

  function verifyActiveDelegations() {
    const out = {};
    for (const name of Object.keys(PURPOSES)) {
      const current = delegation(name);
      if (!separated(name, current.record) || !checkRollback(name, current)) {
        fail("active delegation is not separate or was rolled back: " + name);
      }
      out[name] = current.digest;
    }
    return out;
  }

  return Object.freeze({
    root, directory: dir, binding, provision, publicKeys, registerCaller, disableCaller,
    callers: () => structuredClone(readCallers(dir)),
    handle, draftApproval, prepareIssuers, createInitialRevocations, verifyActiveDelegations,
  });
}

function approvalDigest(d) {
  // Renewal lists refer to the digest of the complete signed delegation.
  return hash(d);
}

export function approvalDraftBytes(draft) {
  exact(draft, ["schema", "delegations", "approval"]);
  if (draft.schema !== "galerina.certificate-service-approval-draft/v1") fail("invalid approval draft");
  exact(draft.delegations, ["hardware", "program", "revocation"]);
  const list = [draft.delegations.hardware, draft.delegations.program, draft.delegations.revocation];
  const manifest = approvalManifest(list);
  if (approvalCanonical(manifest) !== approvalCanonical(draft.approval)) fail("approval draft does not match its manifest");
  return approvalBytes(manifest);
}

export function attachApproval(root, draft, edSignature, mlSignature, now = Date.now()) {
  approvalDraftBytes(draft);
  const pin = renewalRoot(root);
  const signature = {
    algorithm: BUNDLE_ALGORITHM, keyId: pin.id,
    ed25519Signature: edSignature.toString("base64"),
    mlDsa65Signature: mlSignature.toString("base64"),
    approval: draft.approval,
  };
  const out = {};
  for (const name of Object.keys(PURPOSES)) {
    const d = draft.delegations[name];
    if (!verifyBundledDelegation(d, signature, pin)) fail("combined approval is not signed by the pinned root");
    const start = Date.parse(name === "revocation" ? d.issuedAt : d.notBefore);
    const end = Date.parse(name === "revocation" ? d.expiresAt : d.notAfter);
    if (!Number.isFinite(start) || !Number.isFinite(end) || now < start || now >= end) fail("combined approval is not active");
    out[name] = { destination: FILES[name], document: { ...d, rootSignature: signature } };
  }
  return out;
}

function messages(socket, onMessage) {
  let data = Buffer.alloc(0);
  let done = false;
  socket.on("data", chunk => {
    if (done) return;
    data = Buffer.concat([data, chunk]);
    if (data.length > LIMIT) {
      done = true;
      socket.destroy();
      return;
    }
    const end = data.indexOf(10);
    if (end >= 0) {
      done = true;
      try {
        if (end !== data.length - 1) throw new Error("unexpected data");
        onMessage(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(data.subarray(0, end))));
      } catch { socket.destroy(); }
    }
  });
}

export async function startCertificateService(options) {
  const manager = createCertificateServiceManager(options);
  const endpoint = certificateServiceEndpoint(manager.directory);
  if (process.platform !== "win32" && present(endpoint)) {
    fail("service socket already exists; refusing to replace it");
  }
  let queue = Promise.resolve();
  const sockets = new Set();
  let lastActivity = Date.now();
  let idleTimer;
  let closing = false;
  const server = net.createServer(socket => {
    if (closing || sockets.size >= 32) { socket.destroy(); return; }
    lastActivity = Date.now();
    sockets.add(socket);
    socket.on("close", () => { sockets.delete(socket); lastActivity = Date.now(); });
    socket.on("error", () => {});
    socket.setTimeout(30000, () => socket.destroy());
    const challenge = randomBytes(32).toString("hex");
    const issued = Date.now();
    messages(socket, request => {
      queue = queue.then(async () => {
        try {
          if (Date.now() - issued > 30000 || Date.now() < issued) fail("request challenge expired");
          const result = await manager.handle(challenge, request);
          const response = JSON.stringify({ ok: true, result }) + "\n";
          if (Buffer.byteLength(response) > LIMIT) fail("response is too large");
          socket.end(response);
        } catch (e) {
          socket.end(JSON.stringify({ ok: false, error: String(e?.message || "request refused") }) + "\n");
        }
      });
    });
    socket.write(JSON.stringify({ challenge, binding: manager.binding }) + "\n");
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(endpoint, () => {
      server.removeListener("error", reject);
      resolve();
    });
  });

  if (process.platform !== "win32") fs.chmodSync(endpoint, 0o600);
  let closed;
  const close = () => {
    if (!closed) {
      closing = true;
      if (idleTimer !== undefined) clearInterval(idleTimer);
      closed = (async () => {
        for (const socket of sockets) socket.destroy();
        await new Promise(resolve => server.close(resolve));
        await queue;
      })();
    }
    return closed;
  };
  if (options.idleTimeoutMs !== undefined) {
    const idle = options.idleTimeoutMs;
    if (!Number.isSafeInteger(idle) || idle < 100) fail("invalid service idle timeout");
    idleTimer = setInterval(() => {
      if (sockets.size === 0 && Date.now() - lastActivity >= idle) void close();
    }, Math.min(1000, Math.max(50, Math.floor(idle / 4))));
  }
  return Object.freeze({ endpoint, close });
}

// Inspect the local endpoint without sending a signed request.
export function probeCertificateService(root, directory) {
  const endpoint = certificateServiceEndpoint(directory);
  const binding = rootBinding(root);
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(endpoint);
    let buffer = Buffer.alloc(0);
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (error) reject(error); else resolve(value);
    };
    socket.setTimeout(5000, () => finish(new Error("certificate service timed out")));
    socket.on("error", e => {
      if (e.code === "ENOENT" || e.code === "ECONNREFUSED") finish(undefined, "unavailable");
      else finish(new Error("certificate service unavailable: " + e.message));
    });
    socket.on("close", () => finish(new Error("certificate service closed without a response")));
    socket.on("data", chunk => {
      try {
        buffer = Buffer.concat([buffer, chunk]);
        if (buffer.length > 4096) fail("invalid service challenge");
        const end = buffer.indexOf(10);
        if (end < 0) return;
        const message = JSON.parse(buffer.subarray(0, end).toString("utf8"));
        exact(message, ["challenge", "binding"]);
        if (end !== buffer.length - 1 || typeof message.challenge !== "string" ||
            !/^[0-9a-f]{64}$/.test(message.challenge) || message.binding !== binding) {
          fail("invalid service challenge");
        }
        finish(undefined, "running");
      } catch (e) { finish(e); }
    });
  });
}

export async function requestCertificateService({ root, directory, caller, callerPrivateKey, purpose, payload }) {
  callerId(caller);
  const name = purposeName(purpose);
  const endpoint = certificateServiceEndpoint(directory);
  const binding = rootBinding(root);
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(endpoint);
    let buffer = Buffer.alloc(0);
    let sent = false, settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (error) reject(error); else resolve(value);
    };
    socket.setTimeout(30000, () => finish(new Error("certificate service timed out")));
    socket.on("error", e => {
      const error = new Error("certificate service unavailable: " + e.message);
      if (!sent && (e.code === "ENOENT" || e.code === "ECONNREFUSED")) error.connectionUnavailable = true;
      finish(error);
    });
    socket.on("close", () => finish(new Error("certificate service closed without a response")));
    socket.on("data", chunk => {
      try {
        buffer = Buffer.concat([buffer, chunk]);
        if (buffer.length > LIMIT) fail("response is too large");
        const end = buffer.indexOf(10);
        if (end < 0) return;
        const message = JSON.parse(buffer.subarray(0, end).toString("utf8"));
        buffer = buffer.subarray(end + 1);
        if (!sent) {
          exact(message, ["challenge", "binding"]);
          if (typeof message.challenge !== "string" || !/^[0-9a-f]{64}$/.test(message.challenge) ||
              message.binding !== binding || buffer.length !== 0) fail("invalid service challenge");
          const request = { caller, purpose: PURPOSES[name], payload };
          const signature = sign(null, callerRequestBytes(message.challenge, binding, request), callerPrivateKey).toString("base64");
          sent = true;
          socket.write(JSON.stringify({ ...request, signature }) + "\n");
          return;
        }
        if (buffer.length !== 0) fail("unexpected service response");
        if (!plain(message) || message.ok !== true) fail("request refused: " + String(message?.error ?? "invalid response"));
        finish(undefined, message.result);
      } catch (e) { finish(e); }
    });
  });
}

export async function loadCallerKey({ directory, caller }) {
  callerId(caller);
  const store = createProtectedStorage({ directory });
  const secret = await store.load("caller-" + caller);
  try { return createPrivateKey({ key: secret, format: "der", type: "pkcs8" }); }
  finally { secret.fill(0); }
}

export async function createCallerKey({ directory, caller }) {
  callerId(caller);
  const store = createProtectedStorage({ directory });
  const pair = generateKeyPairSync("ed25519");
  const secret = pair.privateKey.export({ type: "pkcs8", format: "der" });
  try { await store.create("caller-" + caller, secret); }
  finally { secret.fill(0); }
  return { id: caller, publicKey: publicText(pair.publicKey) };
}

export function writeServiceOutput(root, out, data) {
  const target = path.resolve(out);
  const parent = fs.realpathSync(path.dirname(target));
  const project = fs.realpathSync(root);
  if (inside(project, parent)) fail("write output to a separate directory outside the project");
  fs.writeFileSync(target, data, { flag: "wx", mode: 0o644 });
}
