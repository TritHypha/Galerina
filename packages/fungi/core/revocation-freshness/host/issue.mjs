#!/usr/bin/env node
// Prepare and verify version 2 revocation lists for offline root signing.
// This tool never reads private keys and never replaces governance/revocations.json.
import fs from "node:fs";
import path from "node:path";
import { createPublicKey, verify } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  loadRegistry, verifyRegistryObject, revocationSigningBytes,
} from "../../../../../governance/revocation-registry.mjs";
import {
  MAX_REVOCATION_VALIDITY_MS, assertRevocationFormat, assertRevocationFreshness,
  preservesRevocations, readRevocationCheckpoint, revocationDigest, revocationEntries, revocationInstant,
} from "./index.mjs";

const fail = message => { throw new Error(message); };
const plain = v => v !== null && typeof v === "object" && !Array.isArray(v);

function rootInfo(root) {
  const anchor = JSON.parse(fs.readFileSync(path.join(root, "governance", "trust-anchor.json"), "utf8"));
  const id = anchor.registrySigningRootKeyId;
  if (typeof id !== "string" || !/^[0-9a-f]{16}$/.test(id)) fail("invalid pinned registry root");
  const pem = fs.readFileSync(path.join(root, "governance", "signing-key-" + id + ".pub.pem"), "utf8");
  const key = createPublicKey(pem);
  if (key.asymmetricKeyType !== "ed25519") fail("pinned registry root is not Ed25519");
  return { id, pem, key };
}

function authenticatedCurrent(root) {
  const current = loadRegistry(root);
  if (!plain(current)) fail("current revocation registry is missing");
  const pin = rootInfo(root);
  if (current.schemaVersion !== 1 && current.schemaVersion !== 2) fail("unsupported current revocation registry format");
  if (current.appendOnly !== true) fail("current revocation registry is not append-only");
  if (current.signature?.keyId !== pin.id || !verifyRegistryObject(current, pin.pem).valid) {
    fail("current revocation registry is not signed by the pinned root");
  }
  revocationEntries(current);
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

export function draftRevocationList(root, { days = 7, revoke = [], reason, now = Date.now() } = {}) {
  if (reason !== undefined && (typeof reason !== "string" || reason.trim().length === 0 || reason.length > 1000 || revoke.length === 0)) {
    fail("--reason requires at least one --revoke and 1 to 1000 characters");
  }
  if (!Number.isInteger(days) || days < 1 || days * 86400000 > MAX_REVOCATION_VALIDITY_MS) {
    fail("validity must be a whole number of days from 1 to 30");
  }
  if (!Number.isFinite(now)) fail("invalid current time");
  const { current, pin, checkpoint } = authenticatedCurrent(root);
  const previousSequence = current.schemaVersion === 2 ? current.sequence : 0;
  const sequence = Math.max(previousSequence, checkpoint?.sequence ?? 0) + 1;
  if (!Number.isSafeInteger(sequence)) fail("revocation sequence is exhausted");
  if (current.schemaVersion === 2 && now < revocationInstant(current.issuedAt)) {
    fail("current time is earlier than the previous issuance time");
  }
  const revoked = structuredClone(current.revoked);
  for (const id of revoke) {
    if (typeof id !== "string" || !/^[0-9a-f]{16}$/.test(id)) fail("invalid key id to revoke");
    if (!revoked.some(e => e.keyId === id)) {
      revoked.push({ keyId: id, revokedAt: new Date(now).toISOString(), ...(reason !== undefined ? { reason } : {}) });
    }
  }
  if (revoked.some(e => e.keyId === pin.id)) fail("the pinned root is revoked");
  const draft = {
    schemaVersion: 2,
    appendOnly: true,
    ...(Object.hasOwn(current, "note") ? { note: current.note } : {}),
    issuedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + days * 86400000).toISOString(),
    sequence,
    revoked,
  };
  const known = new Set(["schemaVersion", "appendOnly", "note", "issuedAt", "expiresAt", "sequence", "revoked", "signature"]);
  for (const k of Object.keys(current)) {
    if (!known.has(k)) fail("current revocation registry contains an unknown field: " + k);
  }
  if (!preservesRevocations(current, draft)) fail("draft does not preserve existing revocations");
  assertRevocationFreshness(draft, now);
  return draft;
}

export function attachRevocationSignature(root, draft, signatureBytes, now = Date.now()) {
  if (!plain(draft) || Object.hasOwn(draft, "signature")) fail("expected an unsigned version 2 draft");
  assertRevocationFreshness(draft, now);
  const { current, pin, checkpoint } = authenticatedCurrent(root);
  if (!Buffer.isBuffer(signatureBytes) || signatureBytes.length !== 64) fail("expected a raw 64-byte Ed25519 signature");
  if (!verify(null, revocationSigningBytes(draft), pin.key, signatureBytes)) fail("signature does not match the pinned root");
  const minimum = Math.max(current.schemaVersion === 2 ? current.sequence : 0, checkpoint?.sequence ?? 0);
  if (draft.sequence <= minimum) fail("draft sequence is not greater than the current sequence");
  if (!preservesRevocations(current, draft)) fail("draft removed or changed an existing revocation");
  if (current.schemaVersion === 2 && revocationInstant(draft.issuedAt) < revocationInstant(current.issuedAt)) {
    fail("draft issuance time is earlier than the previous issuance time");
  }
  if (revocationEntries(draft).some(e => e.keyId === pin.id)) fail("the pinned root is revoked");
  return {
    ...draft,
    signature: { keyId: pin.id, algorithm: "ed25519", value: signatureBytes.toString("base64") },
  };
}

export function verifyPreparedRevocationList(root, signed, now = Date.now()) {
  assertRevocationFreshness(signed, now);
  const { current, pin, checkpoint } = authenticatedCurrent(root);
  if (signed.signature?.keyId !== pin.id || !verifyRegistryObject(signed, pin.pem).valid) {
    fail("signature does not match the pinned root");
  }
  const minimum = Math.max(current.schemaVersion === 2 ? current.sequence : 0, checkpoint?.sequence ?? 0);
  if (signed.sequence <= minimum) fail("prepared list sequence is not greater than the current sequence");
  if (!preservesRevocations(current, signed)) fail("prepared list removed or changed an existing revocation");
  if (current.schemaVersion === 2 && revocationInstant(signed.issuedAt) < revocationInstant(current.issuedAt)) {
    fail("prepared list issuance time is earlier than the previous issuance time");
  }
  if (revocationEntries(signed).some(e => e.keyId === pin.id)) fail("the pinned root is revoked");
  return signed;
}

function writeNew(root, out, bytes) {
  const target = path.resolve(out);
  const live = path.resolve(root, "governance", "revocations.json");
  const normalize = p => process.platform === "win32" ? p.toLowerCase() : p;
  if (normalize(target) === normalize(live) || path.basename(target).toLowerCase() === "revocations.json") {
    fail("write to a separate output file; this tool does not replace revocations.json");
  }
  fs.writeFileSync(target, bytes, { flag: "wx", mode: 0o644 });
}

function main(args) {
  const [command, ...rest] = args;
  const opts = { root: ".", revoke: [] };
  const allowed = {
    draft: ["--root", "--out", "--days", "--revoke", "--reason"],
    "signing-bytes": ["--root", "--draft", "--out"],
    attach: ["--root", "--draft", "--signature", "--out"],
    verify: ["--root", "--signed"],
  };
  if (!Object.hasOwn(allowed, command ?? "")) {
    fail("usage: issue.mjs draft --root <dir> --out <file> [--days <1-30>] [--revoke <keyId>]... [--reason <text>] | signing-bytes --draft <file> --out <file> | attach --root <dir> --draft <file> --signature <raw-file> --out <file> | verify --root <dir> --signed <file>");
  }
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
  if (command === "verify") {
    if (!opts.signed) fail("--signed is required");
    const signed = verifyPreparedRevocationList(opts.root, JSON.parse(fs.readFileSync(opts.signed, "utf8")));
    console.log("Verified version 2 revocation list: sequence " + signed.sequence + ", expires " + signed.expiresAt + ", revoked entries " + signed.revoked.length);
    return;
  }
  if (!opts.out) fail("--out is required");
  const readDraft = () => {
    if (!opts.draft) fail("--draft is required");
    const d = JSON.parse(fs.readFileSync(opts.draft, "utf8"));
    if (!plain(d) || Object.hasOwn(d, "signature")) fail("expected an unsigned version 2 draft");
    assertRevocationFormat(d);
    return d;
  };
  if (command === "draft") {
    if (opts.days !== undefined && !/^[0-9]+$/.test(opts.days)) fail("invalid --days");
    const draft = draftRevocationList(opts.root, { days: opts.days === undefined ? 7 : Number(opts.days), revoke: opts.revoke, ...(opts.reason !== undefined ? { reason: opts.reason } : {}) });
    writeNew(opts.root, opts.out, JSON.stringify(draft, null, 2) + "\n");
  } else if (command === "signing-bytes") {
    writeNew(opts.root, opts.out, revocationSigningBytes(readDraft()));
  } else {
    if (!opts.signature) fail("--signature is required");
    const signed = attachRevocationSignature(opts.root, readDraft(), fs.readFileSync(opts.signature));
    writeNew(opts.root, opts.out, JSON.stringify(signed, null, 2) + "\n");
  }
  console.log("Wrote " + opts.out);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); }
  catch (e) {
    console.error("REFUSED: " + e.message);
    process.exitCode = 1;
  }
}
