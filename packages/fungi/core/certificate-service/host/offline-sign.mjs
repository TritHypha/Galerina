#!/usr/bin/env node
// Standalone offline signer. Run only on the offline machine that holds the
// root keys. This file uses only Node.js built-in modules.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { createHash, createPrivateKey, createPublicKey, sign, verify } from "node:crypto";
import { fileURLToPath } from "node:url";

const fail = message => { throw new Error(message); };
const plain = v => v !== null && typeof v === "object" && !Array.isArray(v);
const sha = v => createHash("sha256").update(v).digest("hex");

export function canonical(v) {
  if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]";
  if (plain(v)) return "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + canonical(v[k])).join(",") + "}";
  if (v === undefined) fail("undefined value");
  return JSON.stringify(v);
}
function exact(v, keys) {
  if (!plain(v) || Object.keys(v).sort().join(",") !== [...keys].sort().join(",")) fail("malformed approval request");
}
function read(file) {
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.isSymbolicLink() || st.size > 1024 * 1024) fail("invalid input file: " + file);
  return fs.readFileSync(file);
}

export function inspectApprovalRequest(request, now = Date.now()) {
  exact(request, ["schema", "requestSha256", "signingBytesSha256", "draft"]);
  if (request.schema !== "galerina.certificate-service-approval-request/v1") fail("unsupported approval request");
  const draft = request.draft;
  exact(draft, ["schema", "delegations", "approval"]);
  if (draft.schema !== "galerina.certificate-service-approval-draft/v1") fail("unsupported approval draft");
  exact(draft.delegations, ["hardware", "program", "revocation"]);
  const purposes = {
    hardware: "hardware-sensor-certificates.issue",
    program: "program-certificates.issue",
    revocation: "revocation-list.renew",
  };
  const entries = [];
  const ids = new Set();
  const rootKeyId = draft.delegations.hardware?.rootKeyId;
  for (const name of ["hardware", "program", "revocation"]) {
    const d = draft.delegations[name];
    if (!plain(d) || Object.hasOwn(d, "rootSignature") || d.rootKeyId !== rootKeyId) fail("invalid delegation: " + name);
    const purpose = name === "revocation" ? d.purpose :
      (Array.isArray(d.roles) && d.roles.length === 1 ? d.roles[0] : undefined);
    const schema = {
      hardware: "galerina-certificate-policy/v1",
      program: "galerina-program-certificate-policy/v1",
      revocation: "galerina.revocation-renewal-delegation/v1",
    }[name];
    if (d.schema !== schema || purpose !== purposes[name]) fail("unexpected delegation purpose: " + name);
    const key = createPublicKey({ key: Buffer.from(d.issuer?.publicKey ?? "", "base64"), format: "der", type: "spki" });
    const id = sha(key.export({ type: "spki", format: "der" })).slice(0, 16);
    if (key.asymmetricKeyType !== "ed25519" || id !== d.issuer.keyId || id === rootKeyId || ids.has(id)) {
      fail("invalid or duplicate issuer key: " + name);
    }
    ids.add(id);
    const start = Date.parse(name === "revocation" ? d.issuedAt : d.notBefore);
    const end = Date.parse(name === "revocation" ? d.expiresAt : d.notAfter);
    if (!Number.isFinite(start) || !Number.isFinite(end) || now < start || now >= end ||
        end - start > 90 * 86400000) fail("delegation is not active or has an invalid lifetime: " + name);
    if (name === "program" && !["development", "production"].includes(d.audience)) fail("invalid program audience");
    if (name === "revocation") {
      if (!plain(d.baseline) || !Array.isArray(d.baseline.revoked) || !Number.isSafeInteger(d.maxListDays)) {
        fail("invalid revocation delegation");
      }
    } else if (!Number.isSafeInteger(d.maxCertificateMs) || d.maxCertificateMs < 1) {
      fail("invalid certificate lifetime: " + name);
    }
    entries.push({ purpose, digest: sha(canonical(d)), issuerKeyId: id });
  }
  const manifest = { schema: "galerina.certificate-service-approval/v1", rootKeyId, delegations: entries };
  if (canonical(manifest) !== canonical(draft.approval)) fail("approval manifest does not match the displayed delegations");
  const bytes = Buffer.concat([
    Buffer.from("galerina.certificate-service-approval.sig.v1", "utf8"),
    Buffer.from([0]),
    Buffer.from(canonical(manifest), "utf8"),
  ]);
  if (request.requestSha256 !== sha(canonical(draft)) || request.signingBytesSha256 !== sha(bytes)) {
    fail("approval request digest mismatch");
  }
  return { bytes, rootKeyId };
}

export function approvalSummary(request) {
  const { draft } = request;
  const lines = [
    "Galerina offline approval",
    "Root key: " + draft.approval.rootKeyId,
    "Request SHA-256: " + request.requestSha256,
    "",
  ];
  const labels = {
    hardware: "Hardware certificate issuer",
    program: "Program certificate issuer",
    revocation: "Revocation-list renewal issuer",
  };
  for (const name of ["hardware", "program", "revocation"]) {
    const d = draft.delegations[name];
    const key = createPublicKey({ key: Buffer.from(d.issuer.publicKey, "base64"), format: "der", type: "spki" });
    lines.push(labels[name]);
    lines.push("  Issuer key ID: " + d.issuer.keyId);
    lines.push("  Issuer public key SHA-256: " + sha(key.export({ type: "spki", format: "der" })));
    lines.push("  Purpose: " + (name === "revocation" ? d.purpose : d.roles[0]));
    if (name === "program") lines.push("  Audience: " + JSON.stringify(d.audience));
    if (name === "revocation") {
      lines.push("  Maximum revocation-list lifetime (days): " + JSON.stringify(d.maxListDays));
      lines.push("  Existing revocations: " + JSON.stringify(d.baseline?.revoked ?? []));
    } else {
      lines.push("  Maximum certificate lifetime (ms): " + JSON.stringify(d.maxCertificateMs));
    }
    lines.push("  Valid from (UTC): " + new Date(name === "revocation" ? d.issuedAt : d.notBefore).toISOString());
    lines.push("  Expires (UTC): " + new Date(name === "revocation" ? d.expiresAt : d.notAfter).toISOString());
    lines.push("");
  }
  lines.push("Complete delegations:");
  lines.push(JSON.stringify(draft.delegations, null, 2));
  return lines.join("\n");
}

async function confirm() {
  const input = readline.createInterface({ input: process.stdin, terminal: false });
  process.stderr.write("Type approve to sign all three delegations with both root keys: ");
  try {
    for await (const line of input) return line === "approve";
    return false;
  } finally { input.close(); }
}

function privateKey(file, type) {
  let data;
  try {
    data = read(file);
    const key = createPrivateKey(data);
    if (key.asymmetricKeyType !== type) throw new Error("wrong key type");
    return key;
  } catch {
    fail("could not read the " + type + " root private key");
  } finally {
    if (data) data.fill(0);
  }
}

async function main(args) {
  const [command, requestFile, ...rest] = args;
  const usage = "usage: offline-sign.mjs review <request> | extract <request> <signing-bytes-out> | sign <request> <ed25519-key> <mldsa65-key> <approval-out>";
  if (!requestFile) fail(usage);
  const request = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(read(requestFile)));
  const { bytes, rootKeyId } = inspectApprovalRequest(request);
  if (command === "review" && rest.length === 0) {
    console.log(approvalSummary(request));
    console.log("Signing bytes SHA-256: " + request.signingBytesSha256);
    return;
  }
  if (command === "extract" && rest.length === 1) {
    fs.writeFileSync(rest[0], bytes, { flag: "wx", mode: 0o644 });
    console.log("Wrote " + rest[0]);
    return;
  }
  if (command === "sign" && rest.length === 3) {
    const [edFile, mlFile, out] = rest;
    if (fs.existsSync(out)) fail("output already exists; refusing to overwrite it");
    console.error(approvalSummary(request));
    if (!await confirm()) fail("approval was not confirmed; nothing was signed");
    inspectApprovalRequest(request);
    const ed = privateKey(edFile, "ed25519");
    const ml = privateKey(mlFile, "ml-dsa-65");
    const edPublic = createPublicKey(ed);
    if (sha(edPublic.export({ type: "spki", format: "der" })).slice(0, 16) !== rootKeyId) {
      fail("Ed25519 key does not match the root named in the request");
    }
    const edSignature = sign(null, bytes, ed);
    const mlSignature = sign(null, bytes, ml);
    if (!verify(null, bytes, edPublic, edSignature) || !verify(null, bytes, createPublicKey(ml), mlSignature)) {
      fail("generated signature failed verification");
    }
    fs.writeFileSync(out, JSON.stringify({
      schema: "galerina.certificate-service-signed-approval/v1",
      requestSha256: request.requestSha256,
      ed25519Signature: edSignature.toString("base64"),
      mlDsa65Signature: mlSignature.toString("base64"),
    }, null, 2) + "\n", { flag: "wx", mode: 0o644 });
    console.log("Wrote " + out);
    return;
  }
  fail(usage);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await main(process.argv.slice(2)); }
  catch (e) {
    console.error("REFUSED: " + String(e?.message || e));
    process.exitCode = 1;
  }
}
