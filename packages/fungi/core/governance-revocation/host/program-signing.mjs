// Automatic program signing through the delegated certificate service.
// Developers never receive or manage the issuer's private key.
import fs from "node:fs";
import net from "node:net";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  PROGRAM_POLICY_FILE, createProgramCertificateAuthority, programManifestDigest,
  publicText, draftProgramCertificatePolicy,
} from "../../generic-hardware-evidence/host/certificates.mjs";
import { loadPolicy, loadGovernanceRevocations } from "./index.mjs";
import { requiresRootSigningTrust } from "../../../../../governance/profile.mjs";

const INSTALL = fileURLToPath(new URL("../../../../../", import.meta.url));
const LIMIT = 65536;

function present(file) {
  try { fs.lstatSync(file); return true; }
  catch (e) {
    if (e.code === "ENOENT") return false;
    throw e;
  }
}

// A project without its own governance directory uses the public trust files
// shipped with this CLI, but only for delegated program signing. An existing
// project governance directory is never replaced by a fallback.
export function delegatedGovernanceRoot(cwd = ".") {
  if (present(path.join(cwd, "governance"))) return cwd;
  if (present(path.join(INSTALL, PROGRAM_POLICY_FILE))) return INSTALL;
  return cwd;
}

export function hasProgramDelegation(root) {
  return present(path.join(root, PROGRAM_POLICY_FILE));
}

export function programServiceEndpoint(root) {
  const real = fs.realpathSync(root);
  const normalized = process.platform === "win32" ? real.toLowerCase() : real;
  const id = createHash("sha256").update(normalized).digest("hex").slice(0, 32);
  if (process.platform === "win32") return "\\\\.\\pipe\\galerina-program-certificates-" + id;
  return path.join(os.tmpdir(), "galerina-program-" + id + ".sock");
}

function readMessages(socket, onMessage) {
  let data = Buffer.alloc(0);
  let done = false;
  socket.on("data", chunk => {
    if (done) return;
    data = Buffer.concat([data, chunk]);
    if (data.length > LIMIT) {
      done = true;
      socket.destroy(new Error("program certificate message is too large"));
      return;
    }
    const end = data.indexOf(10);
    if (end >= 0) {
      done = true;
      try {
        if (end !== data.length - 1) throw new Error("unexpected program certificate data");
        onMessage(JSON.parse(data.subarray(0, end).toString("utf8")));
      } catch (e) {
        socket.destroy(e);
      }
    }
  });
}

export async function startProgramCertificateServer({ root, issuerPrivateKey }) {
  const authority = createProgramCertificateAuthority({ root });
  const issuer = authority.openIssuer(issuerPrivateKey);
  recordProgramDelegation(root);
  const endpoint = programServiceEndpoint(root);
  const server = net.createServer(socket => {
    socket.setTimeout(5000, () => socket.destroy());
    socket.on("error", () => {});
    readMessages(socket, request => {
      try {
        if (!request || typeof request !== "object" || Array.isArray(request) ||
            Object.keys(request).sort().join(",") !== "manifestDigest,publicKey") {
          throw new Error("invalid program certificate request");
        }
        const certificate = issuer.issue(request.publicKey, request.manifestDigest);
        socket.end(JSON.stringify({ ok: true, certificate }) + "\n");
      } catch (e) {
        socket.end(JSON.stringify({ ok: false, error: String(e?.message || e) }) + "\n");
      }
    });
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(endpoint, () => {
      server.removeListener("error", reject);
      resolve();
    });
  });
  if (process.platform !== "win32") fs.chmodSync(endpoint, 0o600);
  return server;
}

async function requestCertificate(root, request) {
  const directory = process.env.GALERINA_CERTIFICATE_SERVICE_DIR;
  const caller = process.env.GALERINA_CERTIFICATE_CALLER;
  const callerDirectory = process.env.GALERINA_CERTIFICATE_CALLER_DIR;
  if (directory !== undefined || caller !== undefined || callerDirectory !== undefined) {
    if (!directory || !caller || !callerDirectory) {
      throw new Error("protected certificate service configuration is incomplete");
    }
    const service = await import("../../certificate-service/host/index.mjs");
    const callerPrivateKey = await service.loadCallerKey({ directory: callerDirectory, caller });
    const result = await service.requestCertificateService({
      root, directory, caller, callerPrivateKey,
      purpose: "program-certificates.issue", payload: request,
    });
    return result.certificate;
  }
  return requestLegacyCertificate(root, request);
}

function requestLegacyCertificate(root, request) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(programServiceEndpoint(root));
    let settled = false;
    const fail = e => {
      if (settled) return;
      settled = true;
      socket.destroy();
      reject(e);
    };
    socket.setTimeout(5000, () => fail(new Error("program certificate service timed out")));
    socket.on("error", e => fail(new Error("program certificate service unavailable: " + e.message)));
    socket.on("close", () => fail(new Error("program certificate service closed without a certificate")));
    socket.on("connect", () => socket.write(JSON.stringify(request) + "\n"));
    readMessages(socket, response => {
      if (settled) return;
      if (!response || response.ok !== true) {
        fail(new Error("program certificate service refused: " + String(response?.error ?? "invalid response")));
        return;
      }
      settled = true;
      socket.end();
      resolve(response.certificate);
    });
  });
}

function authorityVerdict(production, authority, revoked = 0) {
  return loadPolicy().governanceAuthorityK3(production ? 1 : 0, authority, revoked);
}

export async function signDelegatedManifest(root, manifest, { production, signingInput }) {
  const authority = createProgramCertificateAuthority({ root });
  const status = authority.status();
  if (status.verdict !== 1) throw new Error("program certificate delegation refused: " + status.reason);
  if (production && status.audience !== "production") {
    throw new Error("development program certificate delegation cannot sign for production");
  }
  const { governanceSignature: _omit, ...body } = manifest;
  const pair = generateKeyPairSync("ed25519");
  const certificate = await requestCertificate(root, {
    publicKey: publicText(pair.publicKey),
    manifestDigest: programManifestDigest(body),
  });
  const checked = authority.verify(certificate, body);
  if (!checked.subject.export({ type: "spki", format: "der" }).equals(pair.publicKey.export({ type: "spki", format: "der" }))) {
    throw new Error("program certificate does not match the generated key");
  }
  if (authorityVerdict(production, checked.audience === "production" ? 1 : 2) !== 1) {
    throw new Error("program certificate audience refused");
  }
  const signature = sign(null, Buffer.from(signingInput(body, "jcs")), pair.privateKey).toString("base64");
  return {
    ...body,
    governanceSignature: {
      algorithm: "Ed25519",
      keyId: checked.id,
      signature,
      canon: "jcs",
      signedAt: new Date().toISOString(),
      certificate,
    },
  };
}

export function isDelegatedSignature(sig) {
  return !!sig && typeof sig === "object" && !Array.isArray(sig) && Object.hasOwn(sig, "certificate");
}

export function verifyDelegatedManifest(root, manifest, { production, signingInput }) {
  const sig = manifest?.governanceSignature;
  if (!isDelegatedSignature(sig)) throw new Error("delegated program certificate is missing");
  if (sig.algorithm !== "Ed25519" || sig.canon !== "jcs" || sig.sigAlgorithm !== undefined) {
    throw new Error("unsupported delegated program signature");
  }
  const { governanceSignature: _omit, ...body } = manifest;
  const checked = createProgramCertificateAuthority({ root }).verify(sig.certificate, body);
  if (checked.id !== sig.keyId) throw new Error("program certificate key ID mismatch");
  if (authorityVerdict(production, checked.audience === "production" ? 1 : 2) !== 1) {
    throw new Error("development program certificate is not trusted in production");
  }
  if (typeof sig.signature !== "string" ||
      !verify(null, Buffer.from(signingInput(body, "jcs")), checked.subject, Buffer.from(sig.signature, "base64"))) {
    throw new Error("delegated program signature verification FAILED");
  }
  return checked.id;
}

export function delegatedManifestExpired(root, manifest) {
  const sig = manifest?.governanceSignature;
  if (!isDelegatedSignature(sig)) return false;
  return createProgramCertificateAuthority({ root }).expired(sig.certificate, manifest);
}

function publicFile(root, relative) {
  const file = path.join(root, relative);
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.isSymbolicLink() || st.size > LIMIT) throw new Error("invalid public governance file");
  return fs.readFileSync(file);
}

function fingerprint(key) {
  return createHash("sha256").update(key.export({ type: "spki", format: "der" })).digest("hex");
}

// Production accepts only the pinned root or a root-delegated manifest signer.
// A public key merely present in governance/ is a development identity.
export async function assertManifestAuthority(root, keyId, production) {
  const gate = loadGovernanceRevocations(root);
  gate.assertAllowed(keyId);
  if (!production) {
    try {
      assertProgramDelegationNotRemoved(".");
    } catch (e) {
      // Only an independently root-authorized signer may still be admitted.
      try {
        await assertManifestAuthority(root, keyId, true);
      } catch (authorityError) {
        throw new Error(e.message + "; " + authorityError.message);
      }
      return;
    }
    if (authorityVerdict(false, 2) !== 1) throw new Error("manifest signer authority refused");
    return;
  }
  const anchor = JSON.parse(publicFile(root, "governance/trust-anchor.json").toString("utf8"));
  const rootId = anchor.registrySigningRootKeyId;
  gate.assertAllowed(rootId);
  if (keyId === rootId) {
    if (authorityVerdict(true, 1) !== 1) throw new Error("manifest signer authority refused");
    return;
  }
  const { verifyRegistryAuthorityDelegation } = await import("../../framework-app-kernel/host/registry-authority.mjs");
  const rootEd = createPublicKey(publicFile(root, "governance/signing-key-" + rootId + ".pub.pem"));
  let rootMl;
  try {
    const raw = Buffer.from(publicFile(root, "governance/signing-key-" + rootId + ".mldsa.pub.b64").toString("utf8").trim(), "base64");
    rootMl = createPublicKey({ key: { kty: "AKP", alg: "ML-DSA-65", pub: raw.toString("base64url") }, format: "jwk" });
  } catch {
    rootMl = undefined;
  }
  const signer = createPublicKey(publicFile(root, "governance/signing-key-" + keyId + ".pub.pem"));
  let signerMl;
  try {
    signerMl = Buffer.from(publicFile(root, "governance/signing-key-" + keyId + ".mldsa.pub.b64").toString("utf8").trim(), "base64");
  } catch {
    signerMl = undefined;
  }
  const names = fs.readdirSync(path.join(root, "governance"))
    .filter(n => new RegExp("^registry-delegation-" + keyId + "-v[1-9][0-9]*\\.json$").test(n));
  let allowed = false;
  if (rootMl && signerMl) {
    // Only the highest installed version is considered, so an older delegation
    // cannot restore authority after a newer one expires or changes.
    names.sort((a, b) => Number(b.match(/-v([0-9]+)\.json$/)[1]) - Number(a.match(/-v([0-9]+)\.json$/)[1]));
    if (names.length) {
      const delegation = JSON.parse(publicFile(root, "governance/" + names[0]).toString("utf8"));
      try {
        const check = key => (message, signature) => verify(null, Buffer.from(message), key, Buffer.from(signature, "base64"));
        verifyRegistryAuthorityDelegation(delegation, {
          expectedRootKeyId: rootId,
          at: new Date().toISOString(),
          minSerial: 0,
          requiredRoles: ["package-manifest.sign"],
          isRevoked: id => gate.isRevoked(id),
          verifyRoot: { ed25519: check(rootEd), mlDsa65: check(rootMl) },
        });
        allowed = delegation.operational.keyId === keyId &&
          delegation.operational.ed25519PublicKeySha256 === fingerprint(signer) &&
          delegation.operational.mlDsa65PublicKeySha256 === createHash("sha256").update(signerMl).digest("hex");
      } catch {
        allowed = false;
      }
    }
  }
  if (authorityVerdict(true, allowed ? 1 : 2) !== 1) {
    throw new Error("FUNGI-MANIFEST-DEVELOPMENT-KEY: signing key is not authorized for production by the pinned root");
  }
}

// Automatic source runs never provision or read persistent development keys.
export const AUTOMATIC_RUN_SIGNING = "GALERINA_AUTOMATIC_RUN_SIGNING";

export const PROGRAM_DELEGATION_RECORD = "governance/program-certificate-required.json";

// Public, persistent evidence that this trust root requires delegated signing.
// It grants no authority; its presence only prevents a weaker signing path.
export function recordProgramDelegation(root) {
  if (!hasProgramDelegation(root)) throw new Error("program certificate delegation is missing");
  const gov = path.join(root, "governance");
  const st = fs.lstatSync(gov);
  if (!st.isDirectory() || st.isSymbolicLink()) throw new Error("invalid governance directory for program delegation");
  const marker = path.join(root, PROGRAM_DELEGATION_RECORD);
  try {
    fs.writeFileSync(marker, JSON.stringify({ schema: "galerina-program-certificate-required/v1" }) + "\n", { flag: "wx", mode: 0o644 });
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    const existing = fs.lstatSync(marker);
    if (!existing.isFile() || existing.isSymbolicLink()) throw new Error("invalid program delegation record");
  }
}

function gitRecordsDelegation(root) {
  let gitRoot = path.resolve(root);
  while (!present(path.join(gitRoot, ".git"))) {
    const parent = path.dirname(gitRoot);
    if (parent === gitRoot) return false;
    gitRoot = parent;
  }
  const relative = path.relative(gitRoot, path.resolve(root, PROGRAM_POLICY_FILE)).split(path.sep).join("/");
  const env = { ...process.env };
  for (const name of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR"]) delete env[name];
  const git = args => {
    const r = spawnSync("git", ["-C", gitRoot, ...args], { encoding: "utf8", timeout: 10000, windowsHide: true, env });
    if (r.error || r.status === null) {
      throw new Error("FUNGI-MANIFEST-DELEGATION: cannot determine whether a program delegation was removed");
    }
    return r;
  };
  const index = git(["ls-files", "--", relative]);
  if (index.status !== 0) throw new Error("FUNGI-MANIFEST-DELEGATION: cannot read Git index for program delegation");
  if (index.stdout.trim() !== "") return true;
  const head = git(["rev-parse", "--verify", "-q", "HEAD"]);
  if (head.status !== 0) {
    const refs = git(["show-ref"]);
    if (refs.status === 1 && refs.stdout.trim() === "") return false;
    throw new Error("FUNGI-MANIFEST-DELEGATION: cannot read Git history for program delegation");
  }
  const history = git(["log", "HEAD", "-1", "--format=%H", "--", relative]);
  if (history.status !== 0) throw new Error("FUNGI-MANIFEST-DELEGATION: cannot read Git history for program delegation");
  return history.stdout.trim() !== "";
}

function artifactsRecordDelegation(cwd, outDir) {
  const dirs = new Set([path.resolve(cwd, "build")]);
  if (outDir) dirs.add(path.resolve(cwd, outDir));
  for (const dir of dirs) {
    if (!present(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      if (!name.endsWith(".lmanifest") && !name.endsWith(".lmanifest.json")) continue;
      const file = path.join(dir, name);
      const st = fs.lstatSync(file);
      if (!st.isFile() || st.isSymbolicLink()) {
        throw new Error("FUNGI-MANIFEST-DELEGATION: cannot inspect existing manifest for a removed delegation");
      }
      const bytes = fs.readFileSync(file);
      if (name.endsWith(".json")) {
        try {
          if (isDelegatedSignature(JSON.parse(bytes.toString("utf8"))?.governanceSignature)) return true;
        } catch {
          // The admission gate refuses unreadable manifests.
        }
      } else if (bytes.includes(Buffer.from("certificate"))) {
        try {
          const m = JSON.parse(bytes.toString("utf8"));
          if (isDelegatedSignature(m?.governanceSignature)) return true;
        } catch {
          // CBOR stores the certificate as a nested map under governanceSignature.
          // A delegated signature always records the program-manifest.sign scope.
          if (bytes.includes(Buffer.from("program-manifest.sign"))) return true;
        }
      }
    }
  }
  return false;
}

export function assertProgramDelegationNotRemoved(cwd = ".", outDir = undefined) {
  const root = delegatedGovernanceRoot(cwd);
  if (hasProgramDelegation(root)) return;
  const roots = [cwd];
  if (path.resolve(cwd) !== path.resolve(INSTALL)) roots.push(INSTALL);
  for (const candidate of roots) {
    if (present(path.join(candidate, PROGRAM_POLICY_FILE))) {
      throw new Error("FUNGI-MANIFEST-DELEGATION: the installed CLI requires delegated program signing; refusing a development fallback");
    }
    if (present(path.join(candidate, PROGRAM_DELEGATION_RECORD)) || gitRecordsDelegation(candidate)) {
      throw new Error("FUNGI-MANIFEST-DELEGATION: required program certificate delegation is missing; refusing a development fallback");
    }
  }
  if (artifactsRecordDelegation(cwd, outDir)) {
    throw new Error("FUNGI-MANIFEST-DELEGATION: previous program delegation is missing; refusing a development fallback");
  }
}

export function automaticSigningMode(cwd = ".") {
  const root = delegatedGovernanceRoot(cwd);
  if (hasProgramDelegation(root)) return "delegated";
  assertProgramDelegationNotRemoved(cwd);
  return "ephemeral";
}

export function isEphemeralSignature(sig) {
  return !!sig && typeof sig === "object" && !Array.isArray(sig) && Object.hasOwn(sig, "ephemeralDevelopment");
}

function decodePublic(text) {
  if (typeof text !== "string") throw new Error("ephemeral development public key is missing");
  const key = createPublicKey({ key: Buffer.from(text, "base64"), format: "der", type: "spki" });
  if (key.asymmetricKeyType !== "ed25519") throw new Error("ephemeral development key must be Ed25519");
  return key;
}

export function signEphemeralDevelopmentManifest(root, manifest, { production, signingInput }) {
  if (production !== false || requiresRootSigningTrust()) throw new Error("FUNGI-MANIFEST-DEVELOPMENT-KEY: ephemeral development keys cannot sign for production");
  if (automaticSigningMode(".") !== "ephemeral") throw new Error("delegated program signing is required");
  const gate = loadGovernanceRevocations(root);
  const pair = generateKeyPairSync("ed25519");
  const publicKey = publicText(pair.publicKey);
  const id = createHash("sha256").update(pair.publicKey.export({ type: "spki", format: "der" })).digest("hex").slice(0, 16);
  gate.assertAllowed(id);
  if (authorityVerdict(false, 2) !== 1) throw new Error("ephemeral development signer refused");
  const { governanceSignature: _omit, ...body } = manifest;
  const signature = sign(null, Buffer.from(signingInput(body, "jcs")), pair.privateKey).toString("base64");
  return {
    ...body,
    governanceSignature: {
      algorithm: "Ed25519", keyId: id, signature, canon: "jcs",
      signedAt: new Date().toISOString(),
      ephemeralDevelopment: "isolated-run",
      publicKey,
    },
  };
}

// The embedded public key detects damage only. Execution also requires the
// public key received over the private pipe from this invocation's build.
// A public receipt lets a later development step verify one exact build.
// The caller must retain it from the build output; it is never loaded from
// the project, and it contains no private key.
export function createDevelopmentReceipt(publicKey, manifestBytes) {
  decodePublic(publicKey);
  const encoded = Buffer.from(publicKey, "base64").toString("base64url");
  return "dev1." + encoded + "." + createHash("sha256").update(manifestBytes).digest("hex");
}

export function readDevelopmentReceipt(args) {
  const indexes = args.flatMap((a, i) => a === "--dev-receipt" || (typeof a === "string" && a.startsWith("--dev-receipt=")) ? [i] : []);
  if (indexes.length === 0) return undefined;
  if (requiresRootSigningTrust()) {
    throw new Error("FUNGI-MANIFEST-DEVELOPMENT-KEY: development receipts require an explicit development or test profile");
  }
  if (indexes.length !== 1 || args[indexes[0]] !== "--dev-receipt") {
    throw new Error("FUNGI-MANIFEST-EPHEMERAL: supply exactly one --dev-receipt <receipt>");
  }
  const value = args[indexes[0] + 1];
  const m = typeof value === "string" ? /^dev1[.]([A-Za-z0-9_-]+)[.]([0-9a-f]{64})$/.exec(value) : null;
  if (!m) throw new Error("FUNGI-MANIFEST-EPHEMERAL: invalid development receipt");
  const publicKey = Buffer.from(m[1], "base64url").toString("base64");
  decodePublic(publicKey);
  return Object.freeze({ publicKey, manifestSha256: m[2] });
}

export function assertDevelopmentReceipt(receipt, manifest, manifestBytes) {
  if (!receipt) throw new Error("FUNGI-MANIFEST-EPHEMERAL: development receipt is missing");
  if (requiresRootSigningTrust()) {
    throw new Error("FUNGI-MANIFEST-DEVELOPMENT-KEY: development receipts require an explicit development or test profile");
  }
  if (!isEphemeralSignature(manifest?.governanceSignature) ||
      receipt.publicKey !== manifest.governanceSignature.publicKey ||
      receipt.manifestSha256 !== createHash("sha256").update(manifestBytes).digest("hex")) {
    throw new Error("FUNGI-MANIFEST-TAMPER: manifest does not match the development receipt");
  }
}

export function verifyEphemeralDevelopmentManifest(root, manifest, { production, signingInput, session = undefined, integrityOnly = false }) {
  const sig = manifest?.governanceSignature;
  if (!production) assertProgramDelegationNotRemoved(".");
  if (production !== false || requiresRootSigningTrust()) throw new Error("FUNGI-MANIFEST-DEVELOPMENT-KEY: ephemeral development signature is not trusted in production");
  if (!isEphemeralSignature(sig) || sig.ephemeralDevelopment !== "isolated-run" ||
      sig.algorithm !== "Ed25519" || sig.canon !== "jcs" || sig.sigAlgorithm !== undefined ||
      Object.hasOwn(sig, "certificate")) {
    throw new Error("invalid ephemeral development signature");
  }
  if (!integrityOnly) {
    if (!session || session.publicKey !== sig.publicKey) {
      throw new Error("ephemeral development signature is not bound to this run");
    }
  }
  const key = decodePublic(sig.publicKey);
  const id = createHash("sha256").update(key.export({ type: "spki", format: "der" })).digest("hex").slice(0, 16);
  if (id !== sig.keyId) throw new Error("ephemeral development key ID mismatch");
  loadGovernanceRevocations(root).assertAllowed(id);
  const { governanceSignature: _omit, ...body } = manifest;
  if (typeof sig.signature !== "string" ||
      !verify(null, Buffer.from(signingInput(body, "jcs")), key, Buffer.from(sig.signature, "base64"))) {
    throw new Error("FUNGI-MANIFEST-TAMPER: ephemeral development signature verification FAILED");
  }
  if (authorityVerdict(false, 2) !== 1) throw new Error("ephemeral development signer refused");
  return id;
}

// Before replacing a manifest for an edited source file, authenticate the old
// manifest. Unsigned, tampered, or revoked manifests are never replaced here.
export async function verifyPreviousSourceManifest(root, manifest, { production, signingInput, manifestSigCanon }) {
  const sig = manifest?.governanceSignature;
  if (!sig || typeof sig !== "object" || Array.isArray(sig) || !sig.algorithm || !sig.keyId ||
      typeof sig.signature !== "string" || !sig.signature || sig.signature === "placeholder") {
    throw new Error("FUNGI-MANIFEST-UNSIGNED: existing manifest is unsigned");
  }
  loadGovernanceRevocations(root).assertAllowed(sig.keyId);
  if (isEphemeralSignature(sig)) {
    return verifyEphemeralDevelopmentManifest(root, manifest, { production, signingInput, integrityOnly: true });
  }
  if (isDelegatedSignature(sig)) {
    if (delegatedManifestExpired(root, manifest)) {
      // expired() has already authenticated the certificate, delegation and revocations.
      const checked = createProgramCertificateAuthority({ root }).expired(sig.certificate, manifest);
      if (!checked) throw new Error("delegated program certificate refused");
      const key = decodePublic(sig.certificate.body.publicKey);
      const { governanceSignature: _omit, ...body } = manifest;
      if (sig.algorithm !== "Ed25519" || sig.canon !== "jcs" || sig.sigAlgorithm !== undefined ||
          sig.keyId !== sig.certificate.body.subjectKeyId ||
          !verify(null, Buffer.from(signingInput(body, "jcs")), key, Buffer.from(sig.signature, "base64"))) {
        throw new Error("FUNGI-MANIFEST-TAMPER: delegated program signature verification FAILED");
      }
      if (authorityVerdict(production, sig.certificate.body.audience === "production" ? 1 : 2) !== 1) {
        throw new Error("development program certificate is not trusted in production");
      }
      return sig.keyId;
    }
    return verifyDelegatedManifest(root, manifest, { production, signingInput });
  }

  const { assertManifestSigner } = await import("./index.mjs");
  assertManifestSigner(root, sig.keyId);
  await assertManifestAuthority(root, sig.keyId, production);
  const { governanceSignature: _omit, ...body } = manifest;
  const hybrid = sig.sigAlgorithm === "fungi.gov.sig.v2" || sig.algorithm === "Ed25519+ML-DSA-65" || sig.signature.includes("|");
  const pub = createPublicKey(publicFile(root, "governance/signing-key-" + sig.keyId + ".pub.pem"));
  if (hybrid) {
    if (!sig.bodyHash || sig.sigAlgorithm !== "fungi.gov.sig.v2" || !sig.signature.includes("|")) {
      throw new Error("FUNGI-MANIFEST-PQ-REQUIRED: incomplete hybrid signature");
    }
    const bodyHash = createHash("sha256").update(Buffer.from(signingInput(body, manifestSigCanon(sig)))).digest("hex");
    if (sig.bodyHash !== "sha256:" + bodyHash) throw new Error("FUNGI-MANIFEST-TAMPER: hybrid manifest body hash mismatch");
    const cc = await import(new URL("../../../../../packages-ts/galerina-core-compiler/dist/index.js", import.meta.url).href);
    const envelope = cc.makeManifestEnvelope(bodyHash, manifest.generatedAt);
    envelope.governanceSignature = { algorithm: "fungi.gov.sig.v2", signerKeyId: sig.keyId, signature: sig.signature, signedAt: sig.signedAt };
    const ml = Buffer.from(publicFile(root, "governance/signing-key-" + sig.keyId + ".mldsa.pub.b64").toString("utf8").trim(), "base64");
    const ok = await cc.verifyGovernanceSignatureHybrid(envelope,
      new Uint8Array(pub.export({ type: "spki", format: "der" })), new Uint8Array(ml));
    if (!ok) throw new Error("FUNGI-MANIFEST-TAMPER: hybrid manifest signature verification FAILED");
    return sig.keyId;
  }
  if (manifestSigCanon(sig) !== "jcs") throw new Error("FUNGI-MANIFEST-LEGACY-FORMAT: existing manifest uses a legacy signature");
  if (!verify(null, Buffer.from(signingInput(body, "jcs")), pub, Buffer.from(sig.signature, "base64"))) {
    throw new Error("FUNGI-MANIFEST-TAMPER: manifest signature verification FAILED");
  }
  return sig.keyId;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  try {
    if (args.length === 3 && args[0] === "draft-policy" && ["development", "production"].includes(args[2])) {
      const root = process.cwd();
      const anchor = JSON.parse(publicFile(root, "governance/trust-anchor.json").toString("utf8"));
      const pem = fs.readFileSync(args[1], "utf8");
      if (!pem.includes("-----BEGIN PUBLIC KEY-----") || pem.includes("PRIVATE KEY")) throw new Error("a public key is required");
      const draft = draftProgramCertificatePolicy({
        rootKeyId: anchor.registrySigningRootKeyId,
        issuerPublicKey: createPublicKey(pem),
        audience: args[2],
        issuedAt: new Date().toISOString(),
      });
      console.log(JSON.stringify({ destination: PROGRAM_POLICY_FILE, signatureDomain: "galerina.program-certificate-policy.sig.v1", unsignedPolicy: draft }, null, 2));
    } else if (args.length === 1 && args[0] === "serve") {
      // The protected service manager supplies the delegated issuer key on stdin.
      const chunks = [];
      let size = 0;
      for await (const chunk of process.stdin) {
        size += chunk.length;
        if (size > LIMIT) throw new Error("issuer input is too large");
        chunks.push(chunk);
      }
      const key = createPrivateKey(Buffer.concat(chunks));
      const server = await startProgramCertificateServer({ root: process.cwd(), issuerPrivateKey: key });
      console.error("Galerina program certificate service is listening.");
      for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => server.close());
    } else {
      throw new Error("usage: program-signing.mjs draft-policy <issuer.pub.pem> <development|production> | serve");
    }
  } catch (e) {
    console.error(String(e?.message || e));
    process.exitCode = 1;
  }
}
