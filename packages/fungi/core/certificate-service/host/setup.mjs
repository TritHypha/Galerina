// Two-step, resumable activation of the protected certificate service.
// Root private keys are never read by these commands.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import {
  approvalDraftBytes, attachApproval, certificateServiceEndpoint, createCertificateServiceManager, PURPOSES,
} from "./index.mjs";
import { approvalCanonical } from "./approval.mjs";
import { loadCertificateServicePolicy } from "./policy.mjs";
import { withSetupLock } from "./setup-lock.mjs";
import {
  checkProtectedDirectory, checkProtectedFile, initializeProtectedDirectory, inside, present,
  replaceProtected,
} from "./storage.mjs";
import {
  defaultCertificateConnection, defaultConnectionDirectory, isDefaultCertificateService,
  prepareDefaultCertificateCallers,
} from "./client.mjs";
import {
  DELEGATION_FILE, PROGRAM_POLICY_FILE, createCertificateAuthority, createProgramCertificateAuthority,
} from "../../generic-hardware-evidence/host/certificates.mjs";
import {
  RENEWAL_DELEGATION_FILE, assertSeparateRenewalIssuer, loadRenewalDenials, readPublicJson,
  renewalRoot, verifyDelegatedRevocation,
} from "../../revocation-freshness/host/delegation.mjs";
import { authenticatedRenewalSource } from "../../revocation-freshness/host/renewal.mjs";
import {
  assertRevocationFreshness, loadFreshnessPolicy, preservesRevocations, readRevocationCheckpoint, revocationDigest,
} from "../../revocation-freshness/host/index.mjs";
import { loadTrustedRevocationSnapshot } from "../../../../../governance/revocation-registry.mjs";

const SETUP = "setup.json";
export const ACTIVATION_FILE = "activation.json";
const REVOKED = "governance/revocations.json";
const REQUIRED = "governance/program-certificate-required.json";
const REQUIRED_DOC = { schema: "galerina-program-certificate-required/v1" };
const NAMES = ["revocation", "hardware", "program"];
const DEST = { hardware: DELEGATION_FILE, program: PROGRAM_POLICY_FILE, revocation: RENEWAL_DELEGATION_FILE };
const fail = message => { throw new Error("certificate service setup: " + message); };
const plain = v => v !== null && typeof v === "object" && !Array.isArray(v);
const json = v => JSON.stringify(v, null, 2) + "\n";
const sha = v => createHash("sha256").update(v).digest("hex");
const digest = v => sha(approvalCanonical(v));
const same = (a, b) => a !== undefined && b !== undefined && approvalCanonical(a) === approvalCanonical(b);

function exact(v, keys, optional = []) {
  if (!plain(v) || keys.some(k => !Object.hasOwn(v, k)) ||
      Object.keys(v).some(k => !keys.includes(k) && !optional.includes(k))) fail("malformed record");
  return v;
}
function readBytes(file, max = 1024 * 1024) {
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.isSymbolicLink() || st.size > max) fail("invalid input file: " + file);
  return fs.readFileSync(file);
}
function parse(bytes) {
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}
function protectedJson(file) { return parse(checkProtectedFile(file)); }

export function defaultApprovalPaths() {
  const home = os.userInfo().homedir;
  return {
    request: path.join(home, "galerina-approval-request.json"),
    approval: path.join(home, "galerina-approval.json"),
  };
}

function rootFingerprint(root) {
  const pin = renewalRoot(root);
  return digest({
    id: pin.id,
    ed: pin.ed.export({ type: "spki", format: "der" }).toString("base64"),
    ml: pin.ml.export({ type: "spki", format: "der" }).toString("base64"),
  });
}

function outputPath(root, file) {
  const target = path.resolve(file);
  const parent = fs.realpathSync(path.dirname(target));
  const actual = path.join(parent, path.basename(target));
  if (inside(fs.realpathSync(root), actual)) fail("write the approval request outside the project");
  return actual;
}

function temporary(file, data, mode = 0o644) {
  const temp = path.join(path.dirname(file), "." + path.basename(file) + "." + randomBytes(8).toString("hex") + ".tmp");
  try {
    const fd = fs.openSync(temp, "wx", mode);
    try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); }
    finally { fs.closeSync(fd); }
    return temp;
  } catch (e) {
    fs.rmSync(temp, { force: true });
    throw e;
  }
}

function createAtomic(file, data) {
  const temp = temporary(file, data);
  try { fs.linkSync(temp, file); }
  finally { fs.rmSync(temp, { force: true }); }
}

function parentDirectories(root, relative, create = false) {
  const parts = relative.split("/");
  let dir = root;
  for (const part of parts.slice(0, -1)) {
    dir = path.join(dir, part);
    if (!present(dir)) {
      if (!create) return;
      fs.mkdirSync(dir);
    }
    const st = fs.lstatSync(dir);
    if (!st.isDirectory() || st.isSymbolicLink()) fail("invalid trust directory: " + relative);
  }
}

function destination(root, relative) {
  parentDirectories(root, relative, false);
  const file = path.join(root, relative);
  if (!present(file)) return undefined;
  return parse(readBytes(file, 4 * 1024 * 1024));
}

function install(root, relative, value) {
  parentDirectories(root, relative, true);
  const current = destination(root, relative);
  if (current !== undefined) {
    if (!same(current, value)) fail("refusing to overwrite existing file: " + relative);
    return;
  }
  createAtomic(path.join(root, relative), json(value));
}

function requestOf(state) {
  const bytes = approvalDraftBytes(state.draft);
  return {
    schema: "galerina.certificate-service-approval-request/v1",
    requestSha256: digest(state.draft),
    signingBytesSha256: sha(bytes),
    draft: state.draft,
  };
}

function loadState(manager) {
  const file = path.join(manager.directory, SETUP);
  if (!present(file)) fail("setup has not started; run the setup command first");
  const s = exact(protectedJson(file),
    ["schema", "binding", "rootFingerprint", "audience", "days", "out", "approvalFile", "phase", "issuers"],
    ["draft", "previousExportSha256", "signed", "originalRevocations", "pending"]);
  if (s.schema !== "galerina.certificate-service-setup/v1" ||
      !["preparing", "prepared", "activating", "active"].includes(s.phase) || !plain(s.issuers)) {
    fail("invalid setup record");
  }
  if (s.binding !== manager.binding) fail("setup belongs to another project");
  if (s.rootFingerprint !== rootFingerprint(manager.root)) fail("pinned root changed since setup");
  if (s.phase !== "preparing") approvalDraftBytes(s.draft);
  return s;
}

function saveState(manager, state) {
  replaceProtected(path.join(manager.directory, SETUP), json(state));
}

function expired(draft, now = Date.now()) {
  return Object.keys(PURPOSES).some(name => {
    const d = draft.delegations[name];
    const end = Date.parse(name === "revocation" ? d.expiresAt : d.notAfter);
    return !Number.isFinite(end) || now >= end;
  });
}

function revokedIds(root) {
  const ids = new Set();
  const current = readPublicJson(root, REVOKED);
  for (const e of current.revoked ?? []) ids.add(e.keyId);
  const checkpoint = readRevocationCheckpoint(root);
  for (const e of checkpoint?.revoked ?? []) ids.add(e.keyId);
  for (const id of checkpoint?.deniedIssuers ?? []) ids.add(id);
  for (const e of loadRenewalDenials(root)?.denied ?? []) ids.add(e.keyId);
  return ids;
}

function checkIssuers(root, draft, keys) {
  const pin = renewalRoot(root);
  const revoked = revokedIds(root);
  if (revoked.has(pin.id)) fail("the pinned root is revoked");
  const reserved = new Set([pin.id]);
  const gov = path.join(root, "governance");
  for (const name of fs.readdirSync(gov)) {
    const m = /^(?:signing-key-|registry-delegation-)([0-9a-f]{16})(?:\.|\-)/.exec(name);
    if (m) reserved.add(m[1]);
  }
  const seen = new Set();
  for (const name of Object.keys(PURPOSES)) {
    const d = draft.delegations[name];
    if (!keys[name] || d.issuer?.keyId !== keys[name].keyId || d.issuer?.publicKey !== keys[name].publicKey ||
        d.rootKeyId !== pin.id) fail("approval does not match the protected issuer: " + name);
    if (seen.has(d.issuer.keyId)) fail("issuer keys must be separate");
    seen.add(d.issuer.keyId);
    if (reserved.has(d.issuer.keyId)) fail("issuer must be separate from existing governance keys: " + name);
    if (revoked.has(d.issuer.keyId)) fail("issuer is REVOKED: " + name);
  }
}

function exportRequest(root, state) {
  const target = outputPath(root, state.out);
  if (target !== state.out) fail("approval request output directory changed");
  const data = json(requestOf(state));
  if (present(target)) {
    const existing = readBytes(target);
    if (existing.equals(Buffer.from(data))) return;
    if (state.previousExportSha256 && sha(existing) === state.previousExportSha256) {
      const temp = temporary(target, data);
      try { fs.renameSync(temp, target); }
      finally { fs.rmSync(temp, { force: true }); }
      return;
    }
    fail("approval request output already exists and differs; refusing to overwrite it: " + target);
  }
  createAtomic(target, data);
}

async function initialize(root, directory, configDirectory) {
  if (directory === undefined) {
    if (!present(configDirectory)) initializeProtectedDirectory(configDirectory, root);
    const base = checkProtectedDirectory(configDirectory, root);
    const service = path.join(base, "s");
    const callers = path.join(base, "c");
    return withSetupLock(base, "setup-init.lock", async () => {
      if (!present(service)) initializeProtectedDirectory(service, root);
      if (!present(callers)) initializeProtectedDirectory(callers, root);
      checkProtectedDirectory(callers, root);
      return checkProtectedDirectory(service, root);
    });
  }
  if (!present(directory)) initializeProtectedDirectory(directory, root);
  return checkProtectedDirectory(directory, root);
}

export async function prepareCertificateSetup({
  root, directory, audience, days, out, storage, callerStorage,
  configDirectory = defaultConnectionDirectory(), checkpoint = () => {},
}) {
  root = fs.realpathSync(root);
  if (audience !== undefined && !["development", "production"].includes(audience)) fail("invalid audience");
  if (days !== undefined && (!Number.isInteger(days) || days < 1 || days > 90)) fail("delegation validity must be 1 to 90 days");
  const fingerprint = rootFingerprint(root);
  // Refuse an unauthenticated or missing revocation list before creating keys.
  const dirDefault = directory ?? path.join(configDirectory, "s");
  const existingSetup = present(dirDefault) && present(path.join(dirDefault, SETUP));
  if (!existingSetup) {
    authenticatedRenewalSource(root);
    for (const relative of Object.values(DEST)) {
      if (destination(root, relative) !== undefined) {
        fail("a delegation is already installed; refusing to replace it: " + relative);
      }
    }
  }
  if (out !== undefined) outputPath(root, out);
  const useDefault = directory === undefined || isDefaultCertificateService(directory, configDirectory);
  const dir = await initialize(root, useDefault ? undefined : path.resolve(directory), configDirectory);
  certificateServiceEndpoint(dir);
  return withSetupLock(dir, "setup.lock", async () => {
    const manager = createCertificateServiceManager({ root, directory: dir, ...(storage ? { storage } : {}) });
    let state;
    if (present(path.join(dir, SETUP))) {
      state = loadState(manager);
      if (audience !== undefined && audience !== state.audience) fail("setup already exists with a different audience");
      if (days !== undefined && days !== state.days) fail("setup already exists with a different validity period");
      if (out !== undefined && outputPath(root, out) !== state.out) fail("setup already exists with a different output file");
    } else {
      if (present(path.join(dir, ACTIVATION_FILE))) fail("activation record exists without setup record");
      const defaults = defaultApprovalPaths();
      const target = outputPath(root, out ?? defaults.request);
      if (inside(dir, target)) fail("write the approval request outside the protected service directory");
      if (present(target)) fail("approval request output already exists; refusing to overwrite it: " + target);
      const approvalFile = out === undefined ? defaults.approval :
        path.join(path.dirname(target), path.basename(target).replace(/\.json$/i, "") + ".approved.json");
      if (approvalFile === target) fail("approval output must differ from the request");
      state = {
        schema: "galerina.certificate-service-setup/v1", binding: manager.binding,
        rootFingerprint: fingerprint, audience: audience ?? "production", days: days ?? 30,
        out: target, approvalFile, phase: "preparing", issuers: {},
      };
      saveState(manager, state);
    }
    checkpoint("setup-started");

    const keys = await manager.prepareIssuers({
      createMissing: state.phase === "preparing",
      expected: state.issuers,
      onCreated(name, record) {
        if (state.issuers[name] !== record.publicKey) {
          state.issuers[name] = record.publicKey;
          saveState(manager, state);
        }
        checkpoint("issuer-" + name);
      },
    });

    if (isDefaultCertificateService(dir, configDirectory)) {
      await prepareDefaultCertificateCallers({
        root, configDirectory, ...(storage ? { storage } : {}), ...(callerStorage ? { callerStorage } : {}),
      });
    }
    checkpoint("callers-prepared");

    if (state.phase === "active") {
      verifyActivation(manager);
      return { status: "active", directory: dir, request: state.out };
    }
    if (state.phase === "preparing" || (state.phase === "prepared" && expired(state.draft))) {
      const previous = state.draft ? sha(json(requestOf(state))) : undefined;
      const draft = manager.draftApproval({ audience: state.audience, days: state.days });
      checkIssuers(root, draft, keys);
      state.draft = draft;
      state.phase = "prepared";
      if (previous) state.previousExportSha256 = previous;
      saveState(manager, state);
    }
    checkIssuers(root, state.draft, keys);
    checkpoint("draft-saved");
    exportRequest(root, state);
    if (state.previousExportSha256 !== undefined) {
      delete state.previousExportSha256;
      saveState(manager, state);
    }
    checkpoint("request-exported");
    const request = requestOf(state);
    return {
      status: state.phase,
      request: state.out,
      requestSha256: request.requestSha256,
      returnApprovalTo: state.approvalFile,
      audience: state.audience,
      expiresAt: state.draft.delegations.revocation.expiresAt,
      issuers: Object.fromEntries(Object.entries(keys).map(([name, r]) => [name, r.keyId])),
    };
  });
}

function decodeSignature(value) {
  if (typeof value !== "string" || value.length === 0 || value.length > 8192) fail("invalid signature encoding");
  const bytes = Buffer.from(value, "base64");
  if (bytes.toString("base64") !== value) fail("invalid signature encoding");
  return bytes;
}

function readApproval(state, options) {
  if (options.ed25519 !== undefined || options.mldsa !== undefined) {
    if (options.approval !== undefined || options.ed25519 === undefined || options.mldsa === undefined) {
      fail("provide either one approval file or both signature files");
    }
    return {
      schema: "galerina.certificate-service-signed-approval/v1",
      requestSha256: digest(state.draft),
      ed25519Signature: readBytes(options.ed25519, 8192).toString("base64"),
      mlDsa65Signature: readBytes(options.mldsa, 8192).toString("base64"),
    };
  }
  const file = options.approval ?? state.approvalFile;
  if (!present(file) && options.approval === undefined && state.signed !== undefined) return state.signed;
  if (!present(file)) fail("returned approval is missing: " + file);
  return parse(readBytes(file, 65536));
}

function verifyApproval(manager, state, approval) {
  exact(approval, ["schema", "requestSha256", "ed25519Signature", "mlDsa65Signature"]);
  if (approval.schema !== "galerina.certificate-service-signed-approval/v1") fail("invalid approval format");
  if (approval.requestSha256 !== digest(state.draft)) fail("approval is for a different request");
  return attachApproval(manager.root, state.draft,
    decodeSignature(approval.ed25519Signature), decodeSignature(approval.mlDsa65Signature));
}

function fresh(list) {
  try { assertRevocationFreshness(list); return true; }
  catch { return false; }
}

function includesDenials(root, list) {
  return (loadRenewalDenials(root)?.denied ?? []).every(e => list.revoked.some(x => x.keyId === e.keyId));
}

function assertPreserved(root, state, list, current) {
  const groups = [
    { revoked: state.draft.delegations.revocation.baseline.revoked },
    { revoked: state.originalRevocations },
  ];
  if (current !== undefined) groups.push(current);
  const checkpoint = readRevocationCheckpoint(root);
  if (checkpoint !== undefined) groups.push(checkpoint);
  if (!groups.every(g => preservesRevocations(g, list))) fail("revocation list would remove or change an existing revocation");
}

export function verifyActivation(manager) {
  const root = manager.root;
  const file = path.join(manager.directory, ACTIVATION_FILE);
  const record = exact(protectedJson(file), ["schema", "binding", "rootFingerprint", "delegations"]);
  if (record.schema !== "galerina.certificate-service-activation/v1" || record.binding !== manager.binding) {
    fail("activation record is invalid or belongs to another project");
  }
  if (record.rootFingerprint !== rootFingerprint(root)) fail("pinned root changed since activation");
  exact(record.delegations, Object.keys(PURPOSES));
  const snapshot = loadTrustedRevocationSnapshot(root);
  const delegations = manager.verifyActiveDelegations();
  for (const name of Object.keys(PURPOSES)) {
    if (delegations[name] !== record.delegations[name]) fail("installed delegation differs from the activated delegation: " + name);
  }
  if (!same(destination(root, REQUIRED), REQUIRED_DOC)) fail("program delegation requirement is missing or invalid");
  for (const [name, authority] of [
    ["hardware", createCertificateAuthority({ root })],
    ["program", createProgramCertificateAuthority({ root })],
  ]) {
    const status = authority.status();
    if (status.verdict !== 1) fail(name + " delegation refused: " + String(status.reason ?? "unknown"));
  }
  return { sequence: snapshot.sequence, expiresAt: snapshot.expiresAt };
}

function activationRecord(manager, attached) {
  return {
    schema: "galerina.certificate-service-activation/v1",
    binding: manager.binding,
    rootFingerprint: rootFingerprint(manager.root),
    delegations: Object.fromEntries(Object.keys(PURPOSES).map(name => [name, digest(attached[name].document)])),
  };
}

export async function activateCertificateSetup({
  root, directory, approval, ed25519, mldsa, storage, callerStorage,
  configDirectory = defaultConnectionDirectory(), checkpoint = () => {},
}) {
  root = fs.realpathSync(root);
  const dir = checkProtectedDirectory(path.resolve(directory ?? path.join(configDirectory, "s")), root);
  return withSetupLock(dir, "setup.lock", async () => {
    const manager = createCertificateServiceManager({ root, directory: dir, ...(storage ? { storage } : {}) });
    const state = loadState(manager);
    if (state.phase === "preparing") fail("setup is incomplete; run the setup command again");

    // Verify the returned approval completely before changing any file.
    const returned = readApproval(state, { approval, ed25519, mldsa });
    const attached = verifyApproval(manager, state, returned);
    const keys = await manager.prepareIssuers({ createMissing: false, expected: state.issuers });
    checkIssuers(root, state.draft, keys);
    assertSeparateRenewalIssuer(root, state.draft.delegations.revocation);

    for (const name of NAMES) {
      const item = attached[name];
      if (item.destination !== DEST[name]) fail("unexpected delegation destination");
      if (Buffer.byteLength(json(item.document)) > 65536 && name !== "revocation") fail("delegation is too large");
      const current = destination(root, item.destination);
      if (current !== undefined && !same(current, item.document)) {
        fail("refusing to overwrite existing delegation: " + item.destination);
      }
      if (current === undefined && state.phase === "active") {
        fail("activated delegation is missing: " + item.destination);
      }
    }
    const required = destination(root, REQUIRED);
    if (required !== undefined && !same(required, REQUIRED_DOC)) fail("invalid program delegation requirement");

    const activation = path.join(dir, ACTIVATION_FILE);
    const expectedActivation = activationRecord(manager, attached);
    if (present(activation) && !same(protectedJson(activation), expectedActivation)) {
      fail("existing activation record conflicts with this approval");
    }

    if (state.phase === "active") {
      const snapshot = loadTrustedRevocationSnapshot(root);
      assertPreserved(root, state, readPublicJson(root, REVOKED));
      manager.verifyActiveDelegations();
      if (!present(activation)) {
        if (!same(destination(root, REQUIRED), REQUIRED_DOC)) fail("program delegation requirement is missing");
        replaceProtected(activation, json(expectedActivation));
      }
      verifyActivation(manager);
      return { status: "active", directory: dir, revocationSequence: snapshot.sequence, expiresAt: snapshot.expiresAt };
    }

    const current = readPublicJson(root, REVOKED);
    const pendingInstalled = state.pending !== undefined && same(current, state.pending.list);
    if (!pendingInstalled) {
      // Before the renewal delegation is installed, a delegated current list
      // could not be authenticated. Initial activation requires the existing
      // root-signed list or the list saved by this activation.
      if (Object.hasOwn(current, "renewalDelegation")) {
        if (state.phase !== "activating") fail("initial activation requires the existing root-signed revocation list");
      }
      const source = authenticatedRenewalSource(root).current;
      if (!preservesRevocations({ revoked: state.draft.delegations.revocation.baseline.revoked }, source)) {
        fail("current revocation list removed or changed a revocation from the approved baseline");
      }
      if (state.originalRevocations !== undefined &&
          !preservesRevocations({ revoked: state.originalRevocations }, source)) {
        fail("current revocation list removed or changed an existing revocation");
      }
      if (source.schemaVersion === 2 && source.sequence < state.draft.delegations.revocation.baseline.sequence) {
        fail("current revocation list was rolled back");
      }
      const baseline = state.draft.delegations.revocation.baseline;
      if (revocationDigest(source) !== baseline.digest &&
          Object.hasOwn(source, "note") !== Object.hasOwn(baseline, "note")) {
        fail("current revocation list changed since the approval request");
      }
    }

    if (loadCertificateServicePolicy().certificateServiceActivateK3(1, 1, 1) !== 1) {
      fail("activation refused by policy");
    }

    if (isDefaultCertificateService(dir, configDirectory)) {
      await prepareDefaultCertificateCallers({
        root, configDirectory, ...(storage ? { storage } : {}), ...(callerStorage ? { callerStorage } : {}),
      });
      const callers = manager.callers();
      for (const purpose of ["program", "hardware"]) {
        const c = defaultCertificateConnection(purpose, configDirectory);
        if (!callers.some(x => x.id === c.caller)) fail("default caller is missing: " + c.caller);
      }
    }

    if (state.phase !== "activating") {
      state.phase = "activating";
      state.originalRevocations = structuredClone(current.revoked);
    }
    state.signed = structuredClone(returned);
    saveState(manager, state);
    checkpoint("approval-saved");

    // Require delegated program signing before publishing the program delegation.
    install(root, REQUIRED, REQUIRED_DOC);
    checkpoint("required-installed");
    for (const name of NAMES) {
      install(root, attached[name].destination, attached[name].document);
      checkpoint("installed-" + name);
    }

    let nowCurrent = readPublicJson(root, REVOKED);
    let list;
    if (state.pending !== undefined && same(nowCurrent, state.pending.list)) {
      if (fresh(state.pending.list) && includesDenials(root, state.pending.list)) list = state.pending.list;
    } else if (state.pending !== undefined &&
               state.pending.previousDigest === revocationDigest(nowCurrent) &&
               fresh(state.pending.list) && includesDenials(root, state.pending.list)) {
      list = state.pending.list;
    }

    if (list === undefined) {
      list = await manager.createInitialRevocations();
      nowCurrent = readPublicJson(root, REVOKED);
      assertPreserved(root, state, list, nowCurrent);
      state.pending = { list, previousDigest: revocationDigest(nowCurrent) };
      saveState(manager, state);
    }
    checkpoint("revocations-saved");

    const verified = verifyDelegatedRevocation(root, list);
    if (loadFreshnessPolicy().revocationDelegationK3(...verified.flags) !== 1) fail("new revocation list was refused");
    assertRevocationFreshness(list);
    const before = readPublicJson(root, REVOKED);
    assertPreserved(root, state, list, before);
    if (!same(before, list)) {
      if (revocationDigest(before) !== state.pending.previousDigest) fail("revocation list changed during activation; retry");
      const file = path.join(root, REVOKED);
      const original = readBytes(file, 4 * 1024 * 1024);
      const temp = temporary(file, json(list));
      try {
        if (!readBytes(file, 4 * 1024 * 1024).equals(original)) fail("revocation list changed during activation; retry");
        fs.renameSync(temp, file);
      } finally { fs.rmSync(temp, { force: true }); }
    }
    checkpoint("revocations-installed");

    const snapshot = loadTrustedRevocationSnapshot(root);
    assertPreserved(root, state, readPublicJson(root, REVOKED));
    manager.verifyActiveDelegations();
    for (const [name, authority] of [
      ["hardware", createCertificateAuthority({ root })],
      ["program", createProgramCertificateAuthority({ root })],
    ]) {
      const status = authority.status();
      if (status.verdict !== 1) fail(name + " delegation refused: " + String(status.reason ?? "unknown"));
    }

    state.phase = "active";
    saveState(manager, state);
    checkpoint("activation-recorded");
    if (!present(activation)) replaceProtected(activation, json(expectedActivation));
    verifyActivation(manager);
    return {
      status: "active", directory: dir, revocationSequence: snapshot.sequence,
      expiresAt: snapshot.expiresAt, revoked: snapshot.keyIds.length,
      installed: [REQUIRED, ...NAMES.map(name => attached[name].destination), REVOKED],
    };
  });
}
