#!/usr/bin/env node
// Delegated revocation-list renewal and independent root denial.
// Root operations never read private keys. The delegated issuer key is accepted
// only from standard input. Every command writes a new, separate output file.
import fs from "node:fs";
import path from "node:path";
import { createPrivateKey, createPublicKey, sign, verify } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  loadRegistry, verifyRegistryObject, revocationSigningBytes,
} from "../../../../../governance/revocation-registry.mjs";
import {
  assertRevocationFormat, assertRevocationFreshness, loadFreshnessPolicy,
  preservesRevocations, readRevocationCheckpoint, revocationDigest,
  revocationEntries, revocationInstant,
} from "./index.mjs";
import {
  DELEGATION_SCHEMA, DENIALS_SCHEMA, MAX_RENEWAL_DELEGATION_DAYS, RENEWAL_PURPOSE,
  assertSeparateRenewalIssuer, canonicalRenewal, delegatedRevocationBytes,
  loadRenewalDelegation, loadRenewalDenials, plain, readPublicJson,
  renewalDelegationBytes, renewalDenialsBytes, renewalKeyId, renewalKeyText,
  renewalRoot, validateRenewalDelegation, validateRenewalDenials,
  verifyDelegatedRevocation,
} from "./delegation.mjs";

const DAY = 86400000;
const ID = /^[0-9a-f]{16}$/;
const fail = message => { throw new Error(message); };

function rootPublic(root) {
  const anchor = readPublicJson(root, "governance/trust-anchor.json");
  const id = anchor?.registrySigningRootKeyId;
  if (typeof id !== "string" || !ID.test(id)) fail("invalid pinned registry root");
  const pem = fs.readFileSync(path.join(root, "governance", "signing-key-" + id + ".pub.pem"), "utf8");
  return { id, pem };
}

export function authenticatedRenewalSource(root, now = Date.now()) {
  const current = loadRegistry(root);
  if (!plain(current)) fail("current revocation registry is missing");
  const pin = rootPublic(root);
  if (current.schemaVersion !== 1 && current.schemaVersion !== 2) fail("unsupported current revocation registry format");
  if (current.appendOnly !== true) fail("current revocation registry is not append-only");
  revocationEntries(current);
  if (Object.hasOwn(current, "renewalDelegation")) {
    assertRevocationFormat(current);
    const v = verifyDelegatedRevocation(root, current, now, { allowExpired: true });
    if (loadFreshnessPolicy().revocationDelegationK3(...v.flags) !== 1) fail("current delegated revocation list is refused");
  } else if (current.signature?.keyId !== pin.id || !verifyRegistryObject(current, pin.pem).valid) {
    fail("current revocation registry is not signed by the pinned root");
  }
  if (current.schemaVersion === 2) assertRevocationFormat(current);
  const checkpoint = readRevocationCheckpoint(root);
  if (checkpoint !== undefined) {
    if (current.schemaVersion !== 2) fail("refusing to issue from a legacy list after version 2 was recorded");
    if (current.sequence < checkpoint.sequence) fail("current revocation registry was rolled back");
    if (current.sequence === checkpoint.sequence && revocationDigest(current) !== checkpoint.digest) {
      fail("current revocation registry conflicts with the recorded list at the same sequence");
    }
    if (!preservesRevocations(checkpoint, current)) fail("current revocation registry removed or changed a recorded revocation");
  }
  return { current, pin, checkpoint };
}

function mergeEntries(groups) {
  const out = new Map();
  for (const group of groups) {
    for (const e of group ?? []) {
      if (out.has(e.keyId)) {
        if (canonicalRenewal(out.get(e.keyId)) !== canonicalRenewal(e)) {
          fail("conflicting revocation entries for " + e.keyId);
        }
      } else out.set(e.keyId, structuredClone(e));
    }
  }
  return [...out.values()];
}

function addRevocations(revoked, ids, reason, now) {
  if (reason !== undefined && (typeof reason !== "string" || reason.trim().length === 0 || reason.length > 1000 || ids.length === 0)) {
    fail("--reason requires at least one --revoke and 1 to 1000 characters");
  }
  for (const id of ids) {
    if (typeof id !== "string" || !ID.test(id)) fail("invalid key id to revoke");
    if (!revoked.some(e => e.keyId === id)) {
      revoked.push({ keyId: id, revokedAt: new Date(now).toISOString(), ...(reason !== undefined ? { reason } : {}) });
    }
  }
  return revoked;
}

function denialEntries(root) {
  return (loadRenewalDenials(root)?.denied ?? []).map(e => ({ ...e }));
}

// Recovery depends only on the pinned root and the local checkpoint. It does not
// require a valid signature from the previously delegated issuer.
function recoverySource(root) {
  const pin = rootPublic(root);
  const checkpoint = readRevocationCheckpoint(root);
  let loaded;
  try { loaded = loadRenewalDelegation(root); }
  catch (e) {
    // A damaged delegation must not prevent root recovery when a checkpoint exists.
    if (checkpoint === undefined) throw e;
  }
  let current;
  try { current = authenticatedRenewalSource(root).current; }
  catch { current = undefined; }

  if (!checkpoint && !loaded && !current) fail("no authenticated revocation source is available for recovery");

  // Prefer the latest recorded entries. Denial entries use the same representation
  // when a renewal issuer is added to a recovered list.
  const groups = [];
  if (loaded) groups.push(loaded.delegation.baseline.revoked);
  if (checkpoint) groups.push(checkpoint.revoked);
  if (current) groups.push(current.revoked);
  const revoked = mergeEntries(groups);
  for (const e of denialEntries(root)) {
    if (!revoked.some(x => x.keyId === e.keyId)) revoked.push(e);
  }
  const sequences = [
    checkpoint?.sequence ?? 0,
    current?.schemaVersion === 2 ? current.sequence : 0,
    loaded?.delegation.baseline.sequence ?? 0,
  ];
  const source = current ?? (loaded ? loaded.delegation.baseline : {});
  const times = [checkpoint?.issuedAt, current?.schemaVersion === 2 ? current.issuedAt : undefined]
    .filter(Boolean).map(revocationInstant);
  return {
    pin, revoked, sequence: Math.max(...sequences),
    ...(Object.hasOwn(source, "note") ? { note: source.note } : {}),
    latest: times.length ? Math.max(...times) : -Infinity,
  };
}

export function draftRenewalDelegation(root, issuerPublicKey, {
  days = MAX_RENEWAL_DELEGATION_DAYS, listDays = 7, now = Date.now(), recovery = false,
} = {}) {
  if (!Number.isInteger(days) || days < 1 || days > MAX_RENEWAL_DELEGATION_DAYS) fail("delegation validity must be 1 to 90 days");
  if (!Number.isInteger(listDays) || listDays < 1 || listDays > 30) fail("list validity must be 1 to 30 days");
  const rootPin = renewalRoot(root);
  const key = issuerPublicKey?.type === "public" ? issuerPublicKey : createPublicKey(issuerPublicKey);
  if (key.asymmetricKeyType !== "ed25519") fail("renewal issuer must be Ed25519");

  let baseline;
  if (recovery) {
    const r = recoverySource(root);
    baseline = {
      sequence: r.sequence,
      digest: revocationDigest({ recovery: true, sequence: r.sequence, revoked: r.revoked }),
      revoked: r.revoked,
      ...(Object.hasOwn(r, "note") ? { note: r.note } : {}),
    };
  } else {
    const { current } = authenticatedRenewalSource(root, now);
    const known = new Set(["schemaVersion", "appendOnly", "note", "issuedAt", "expiresAt", "sequence", "revoked", "signature", "renewalDelegation"]);
    for (const k of Object.keys(current)) if (!known.has(k)) fail("current revocation registry contains an unknown field: " + k);
    baseline = {
      sequence: current.schemaVersion === 2 ? current.sequence : 0,
      digest: revocationDigest(current),
      revoked: structuredClone(current.revoked),
      ...(Object.hasOwn(current, "note") ? { note: current.note } : {}),
    };
  }

  const checkpoint = readRevocationCheckpoint(root);
  let previousSerial = checkpoint?.delegation?.serial ?? 0;
  const existing = readPublicJson(root, "governance/revocation-renewal-delegation.json", true);
  if (existing !== undefined && Number.isSafeInteger(existing.serial)) previousSerial = Math.max(previousSerial, existing.serial);
  const issuerId = renewalKeyId(key);
  if ((checkpoint?.deniedIssuers ?? []).includes(issuerId) ||
      denialEntries(root).some(e => e.keyId === issuerId)) fail("renewal issuer is REVOKED");

  const d = {
    schema: DELEGATION_SCHEMA,
    purpose: RENEWAL_PURPOSE,
    serial: previousSerial + 1,
    rootKeyId: rootPin.id,
    issuer: { keyId: issuerId, publicKey: renewalKeyText(key) },
    issuedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + days * DAY).toISOString(),
    maxListDays: listDays,
    baseline,
  };
  validateRenewalDelegation(d);
  assertSeparateRenewalIssuer(root, d);
  return d;
}

export function draftRenewalDenial(root, ids, now = Date.now()) {
  if (!Array.isArray(ids) || ids.length === 0) fail("at least one issuer to revoke is required");
  const pin = renewalRoot(root);
  const previous = loadRenewalDenials(root);
  const checkpoint = readRevocationCheckpoint(root);
  if (previous === undefined && checkpoint?.denials !== undefined) fail("recorded renewal denial notice is missing");
  const denied = structuredClone(previous?.denied ?? []);
  for (const id of ids) {
    if (typeof id !== "string" || !ID.test(id)) fail("invalid key id to revoke");
    if (id === pin.id) fail("the pinned root cannot be denied as a renewal issuer");
    if (!denied.some(e => e.keyId === id)) denied.push({ keyId: id, revokedAt: new Date(now).toISOString() });
  }
  return validateRenewalDenials({
    schema: DENIALS_SCHEMA,
    rootKeyId: pin.id,
    serial: Math.max(previous?.serial ?? 0, checkpoint?.denials?.serial ?? 0) + 1,
    denied,
  });
}

export function renewalAuthorizationBytes(d) {
  if (!plain(d) || Object.hasOwn(d, "rootSignature")) fail("expected an unsigned renewal authorization");
  if (d.schema === DELEGATION_SCHEMA) {
    validateRenewalDelegation(d);
    return renewalDelegationBytes(d);
  }
  if (d.schema === DENIALS_SCHEMA) {
    validateRenewalDenials(d);
    return renewalDenialsBytes(d);
  }
  fail("unsupported renewal authorization");
}

export function attachRenewalAuthorization(root, d, edSignature, mlSignature, now = Date.now()) {
  const bytes = renewalAuthorizationBytes(d);
  const pin = renewalRoot(root);
  if (d.rootKeyId !== pin.id) fail("renewal authorization root mismatch");
  if (!Buffer.isBuffer(edSignature) || edSignature.length !== 64 || !verify(null, bytes, pin.ed, edSignature)) {
    fail("Ed25519 signature does not match the pinned root");
  }
  if (!Buffer.isBuffer(mlSignature) || !verify(null, bytes, pin.ml, mlSignature)) {
    fail("ML-DSA-65 signature does not match the pinned root");
  }
  if (d.schema === DELEGATION_SCHEMA) {
    if (now < revocationInstant(d.issuedAt) || now >= revocationInstant(d.expiresAt)) fail("renewal delegation is not active");
    assertSeparateRenewalIssuer(root, d);
  }
  return {
    ...d,
    rootSignature: {
      algorithm: "Ed25519+ML-DSA-65",
      keyId: pin.id,
      ed25519Signature: edSignature.toString("base64"),
      mlDsa65Signature: mlSignature.toString("base64"),
    },
  };
}

export function renewDelegatedRevocations(root, issuerPrivateKey, {
  days, revoke = [], reason, now = Date.now(),
} = {}) {
  const loaded = loadRenewalDelegation(root);
  if (!loaded) fail("renewal delegation is missing");
  const { delegation: d, digest, start, end } = loaded;
  if (now < start || now >= end) fail("renewal delegation is not active");
  const lifetime = days ?? d.maxListDays;
  if (!Number.isInteger(lifetime) || lifetime < 1 || lifetime > d.maxListDays) {
    fail("list validity exceeds the renewal delegation");
  }
  const key = issuerPrivateKey?.type === "private" ? issuerPrivateKey : createPrivateKey(issuerPrivateKey);
  if (renewalKeyId(createPublicKey(key)) !== d.issuer.keyId) fail("issuer key does not match the renewal delegation");

  const checkpoint = readRevocationCheckpoint(root);
  const denials = loadRenewalDenials(root);
  if ((checkpoint?.deniedIssuers ?? []).includes(d.issuer.keyId) ||
      denials?.denied.some(e => e.keyId === d.issuer.keyId)) fail("renewal issuer is REVOKED");

  const current = loadRegistry(root);
  let previous;
  let previousSequence;
  let previousIssued = -Infinity;

  // The root-signed delegation itself authorizes the first delegated list.
  // This removes the need for a separately root-signed initial version 2 list.
  const isBaseline = current !== null && revocationDigest(current) === d.baseline.digest;
  if (isBaseline) {
    previous = d.baseline;
    previousSequence = d.baseline.sequence;
    if (current.schemaVersion === 2) previousIssued = revocationInstant(current.issuedAt);
  } else {
    let authenticated;
    try { authenticated = authenticatedRenewalSource(root, now).current; }
    catch (e) {
      // A replacement delegation can start from its own root-signed baseline
      // when the previous issuer is no longer trusted. Never do so after this
      // delegation has already produced a recorded list.
      const alreadyUsed = checkpoint?.delegation?.digest === digest;
      if (alreadyUsed || d.serial === 1) throw e;
      authenticated = undefined;
    }
    if (authenticated !== undefined) {
      previous = authenticated;
      previousSequence = authenticated.schemaVersion === 2 ? authenticated.sequence : 0;
      if (authenticated.schemaVersion === 2) previousIssued = revocationInstant(authenticated.issuedAt);
    } else {
      previous = d.baseline;
      previousSequence = d.baseline.sequence;
    }
  }

  if (checkpoint !== undefined) {
    if (checkpoint.sequence > previousSequence) fail("current revocation registry was rolled back");
    if (!preservesRevocations(checkpoint, previous)) fail("current revocation registry removed or changed a recorded revocation");
    previousIssued = Math.max(previousIssued, revocationInstant(checkpoint.issuedAt));
    if (checkpoint.delegation !== undefined) {
      if (d.serial < checkpoint.delegation.serial ||
          (d.serial === checkpoint.delegation.serial && digest !== checkpoint.delegation.digest)) {
        fail("renewal delegation was rolled back or conflicts");
      }
    }
  }
  if (now < previousIssued) fail("current time is earlier than the previous issuance time");

  const revoked = mergeEntries([d.baseline.revoked, previous.revoked]);
  for (const e of denialEntries(root)) if (!revoked.some(x => x.keyId === e.keyId)) revoked.push(e);
  addRevocations(revoked, revoke, reason, now);
  if (revoked.some(e => e.keyId === d.rootKeyId)) fail("the pinned root is revoked");
  if (revoked.some(e => e.keyId === d.issuer.keyId)) fail("renewal issuer is REVOKED");

  const sequence = Math.max(previousSequence, d.baseline.sequence, checkpoint?.sequence ?? 0) + 1;
  if (!Number.isSafeInteger(sequence)) fail("revocation sequence is exhausted");
  const body = {
    schemaVersion: 2,
    appendOnly: true,
    ...(Object.hasOwn(d.baseline, "note") ? { note: d.baseline.note } : {}),
    issuedAt: new Date(now).toISOString(),
    expiresAt: new Date(Math.min(now + lifetime * DAY, end)).toISOString(),
    sequence,
    revoked,
    renewalDelegation: digest,
  };
  assertRevocationFreshness(body, now);
  const signed = {
    ...body,
    signature: {
      keyId: d.issuer.keyId,
      algorithm: "ed25519",
      value: sign(null, delegatedRevocationBytes(body), key).toString("base64"),
    },
  };
  const checked = verifyDelegatedRevocation(root, signed, now);
  if (loadFreshnessPolicy().revocationDelegationK3(...checked.flags) !== 1) fail("renewal delegation policy refused the list");
  return signed;
}

export function draftRootRecovery(root, { days = 7, revoke = [], reason, now = Date.now() } = {}) {
  if (!Number.isInteger(days) || days < 1 || days > 30) fail("validity must be a whole number of days from 1 to 30");
  const r = recoverySource(root);
  if (now < r.latest) fail("current time is earlier than the previous issuance time");
  const revoked = addRevocations(structuredClone(r.revoked), revoke, reason, now);
  if (revoked.some(e => e.keyId === r.pin.id)) fail("the pinned root is revoked");
  const sequence = r.sequence + 1;
  if (!Number.isSafeInteger(sequence)) fail("revocation sequence is exhausted");
  const draft = {
    schemaVersion: 2, appendOnly: true,
    ...(Object.hasOwn(r, "note") ? { note: r.note } : {}),
    issuedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + days * DAY).toISOString(),
    sequence, revoked,
  };
  assertRevocationFreshness(draft, now);
  return draft;
}

export function attachRootRecovery(root, draft, signature, now = Date.now()) {
  if (!plain(draft) || Object.hasOwn(draft, "signature") || Object.hasOwn(draft, "renewalDelegation")) {
    fail("expected an unsigned root recovery list");
  }
  assertRevocationFreshness(draft, now);
  const r = recoverySource(root);
  if (!Buffer.isBuffer(signature) || signature.length !== 64 || !verify(null, revocationSigningBytes(draft), r.pin.pem, signature)) {
    fail("signature does not match the pinned root");
  }
  if (draft.sequence <= r.sequence) fail("recovery sequence is not greater than the recorded sequence");
  if (!preservesRevocations({ revoked: r.revoked }, draft)) fail("recovery list removed or changed a recorded revocation");
  if (revocationInstant(draft.issuedAt) < r.latest) fail("recovery issuance time moved backwards");
  if (draft.revoked.some(e => e.keyId === r.pin.id)) fail("the pinned root is revoked");
  return { ...draft, signature: { keyId: r.pin.id, algorithm: "ed25519", value: signature.toString("base64") } };
}

function writeNew(root, out, bytes) {
  const target = path.resolve(out);
  const parent = fs.realpathSync(path.dirname(target));
  const governance = fs.realpathSync(path.join(root, "governance"));
  const norm = p => process.platform === "win32" ? p.toLowerCase() : p;
  const rel = path.relative(norm(governance), norm(parent));
  if (rel === "" || (!rel.startsWith(".." + path.sep) && rel !== ".." && !path.isAbsolute(rel))) {
    fail("write to a separate output directory outside governance");
  }
  fs.writeFileSync(target, bytes, { flag: "wx", mode: 0o644 });
}

async function stdinKey() {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 65536) fail("issuer input is too large");
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  try { return createPrivateKey(bytes); }
  finally { bytes.fill(0); }
}

async function main(args) {
  const [command, ...rest] = args;
  const allowed = {
    "draft-delegation": ["--root", "--issuer-public", "--days", "--list-days", "--out"],
    "recover-delegation": ["--root", "--issuer-public", "--days", "--list-days", "--out"],
    "draft-denial": ["--root", "--revoke", "--out"],
    "signing-bytes": ["--root", "--draft", "--out"],
    "attach": ["--root", "--draft", "--ed25519", "--mldsa", "--out"],
    "renew": ["--root", "--days", "--revoke", "--reason", "--out"],
    "recover": ["--root", "--days", "--revoke", "--reason", "--out"],
    "attach-recovery": ["--root", "--draft", "--signature", "--out"],
  };
  if (!Object.hasOwn(allowed, command ?? "")) fail("usage: renewal.mjs " + Object.keys(allowed).join(" | "));
  const opts = { root: ".", revoke: [] };
  const seen = new Set();
  for (let i = 0; i < rest.length; i += 2) {
    const name = rest[i], value = rest[i + 1];
    if (!allowed[command].includes(name) || value === undefined || value.startsWith("--")) fail("invalid argument: " + name);
    if (name === "--revoke") opts.revoke.push(value);
    else {
      if (seen.has(name)) fail("duplicate argument: " + name);
      seen.add(name);
      opts[name.slice(2)] = value;
    }
  }
  const need = name => { if (opts[name] === undefined) fail("--" + name + " is required"); return opts[name]; };
  const number = name => {
    if (opts[name] === undefined) return undefined;
    if (!/^[0-9]+$/.test(opts[name])) fail("invalid --" + name);
    return Number(opts[name]);
  };
  const read = name => JSON.parse(fs.readFileSync(need(name), "utf8"));
  const out = need("out");
  const reason = opts.reason !== undefined ? { reason: opts.reason } : {};
  let result;
  if (command === "draft-delegation" || command === "recover-delegation") {
    const pem = fs.readFileSync(need("issuer-public"), "utf8");
    if (!pem.includes("-----BEGIN PUBLIC KEY-----") || pem.includes("PRIVATE KEY")) fail("a public key is required");
    result = draftRenewalDelegation(opts.root, createPublicKey(pem), {
      days: number("days") ?? MAX_RENEWAL_DELEGATION_DAYS,
      listDays: number("list-days") ?? 7,
      recovery: command === "recover-delegation",
    });
  } else if (command === "draft-denial") {
    result = draftRenewalDenial(opts.root, opts.revoke);
  } else if (command === "signing-bytes") {
    result = renewalAuthorizationBytes(read("draft"));
  } else if (command === "attach") {
    result = attachRenewalAuthorization(opts.root, read("draft"),
      fs.readFileSync(need("ed25519")), fs.readFileSync(need("mldsa")));
  } else if (command === "renew") {
    const days = number("days");
    result = renewDelegatedRevocations(opts.root, await stdinKey(), {
      ...(days !== undefined ? { days } : {}), revoke: opts.revoke, ...reason,
    });
  } else if (command === "recover") {
    result = draftRootRecovery(opts.root, { days: number("days") ?? 7, revoke: opts.revoke, ...reason });
  } else if (command === "attach-recovery") {
    result = attachRootRecovery(opts.root, read("draft"), fs.readFileSync(need("signature")));
  }
  writeNew(opts.root, out, Buffer.isBuffer(result) ? result : JSON.stringify(result, null, 2) + "\n");
  console.log("Wrote " + out);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await main(process.argv.slice(2)); }
  catch (e) {
    console.error("REFUSED: " + e.message);
    process.exitCode = 1;
  }
}
