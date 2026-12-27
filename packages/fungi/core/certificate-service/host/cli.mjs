#!/usr/bin/env node
// Foreground administration and operation of the shared certificate service.
// This command does not install or register an operating-system service.
import fs from "node:fs";
import path from "node:path";
import { createPublicKey } from "node:crypto";
import { fileURLToPath } from "node:url";
import { checkProtectedDirectory, initializeProtectedDirectory } from "./storage.mjs";
import {
  approvalDraftBytes, attachApproval, createCallerKey, createCertificateServiceManager,
  loadCallerKey, requestCertificateService, startCertificateService, writeServiceOutput,
} from "./index.mjs";
import { publicText } from "../../generic-hardware-evidence/host/certificates.mjs";
import {
  defaultCertificateConnection, initializeDefaultCertificateService, isDefaultCertificateService,
  prepareDefaultCertificateCallers, saveCertificateConnection,
} from "./client.mjs";

const commands = {
  setup: ["--state", "--root", "--audience", "--days", "--out"],
  activate: ["--state", "--root", "--approval", "--ed25519", "--mldsa"],
  init: ["--state", "--root"],
  provision: ["--state", "--root", "--purpose"],
  public: ["--state", "--root", "--out-dir"],
  "caller-create": ["--caller-state", "--caller"],
  "caller-register": ["--state", "--root", "--caller", "--public", "--purpose"],
  "caller-disable": ["--state", "--root", "--caller"],
  "draft-approval": ["--state", "--root", "--audience", "--days", "--out"],
  "approval-bytes": ["--root", "--draft", "--out"],
  "attach-approval": ["--root", "--draft", "--ed25519", "--mldsa", "--out-dir"],
  connect: ["--root", "--purpose", "--state", "--caller-state", "--caller"],
  serve: ["--state", "--root"],
  request: ["--state", "--root", "--caller-state", "--caller", "--purpose", "--payload", "--out"],
};

async function main(args) {
  const [command, ...rest] = args;
  if (!Object.hasOwn(commands, command ?? "")) throw new Error("usage: cli.mjs " + Object.keys(commands).join(" | "));
  const opts = {};
  const purposes = [];
  for (let i = 0; i < rest.length; i += 2) {
    const name = rest[i], value = rest[i + 1];
    if (!commands[command].includes(name) || value === undefined || value.startsWith("--")) {
      throw new Error("invalid argument: " + name);
    }
    if (command === "caller-register" && name === "--purpose") { purposes.push(value); continue; }
    if (Object.hasOwn(opts, name.slice(2))) throw new Error("duplicate argument: " + name);
    opts[name.slice(2)] = value;
  }
  const need = name => {
    if (opts[name] === undefined) throw new Error("--" + name + " is required");
    return opts[name];
  };
  const root = path.resolve(opts.root ?? ".");
  const read = name => JSON.parse(fs.readFileSync(need(name), "utf8"));
  const print = value => console.log(JSON.stringify(value, null, 2));
  const state = () => opts.state ?? defaultCertificateConnection("program").directory;
  const manager = () => createCertificateServiceManager({ root, directory: state() });

  if (command === "setup") {
    const { prepareCertificateSetup } = await import("./setup.mjs");
    const days = opts.days === undefined ? undefined : (/^[0-9]+$/.test(opts.days) ? Number(opts.days) : -1);
    print(await prepareCertificateSetup({
      root, ...(opts.state !== undefined ? { directory: path.resolve(opts.state) } : {}),
      ...(opts.audience !== undefined ? { audience: opts.audience } : {}),
      ...(days !== undefined ? { days } : {}),
      ...(opts.out !== undefined ? { out: opts.out } : {}),
    }));
  } else if (command === "activate") {
    const { activateCertificateSetup } = await import("./setup.mjs");
    print(await activateCertificateSetup({
      root, ...(opts.state !== undefined ? { directory: path.resolve(opts.state) } : {}),
      ...(opts.approval !== undefined ? { approval: opts.approval } : {}),
      ...(opts.ed25519 !== undefined ? { ed25519: opts.ed25519 } : {}),
      ...(opts.mldsa !== undefined ? { mldsa: opts.mldsa } : {}),
    }));
  } else if (command === "init") {
    print({ initialized: opts.state === undefined
      ? initializeDefaultCertificateService(root)
      : initializeProtectedDirectory(opts.state, root) });
  } else if (command === "provision") {
    print(await manager().provision(opts.purpose ?? "all"));
  } else if (command === "public") {
    const keys = manager().publicKeys();
    if (opts["out-dir"] !== undefined) {
      for (const [name, record] of Object.entries(keys)) {
        const pem = createPublicKey({ key: Buffer.from(record.publicKey, "base64"), format: "der", type: "spki" })
          .export({ type: "spki", format: "pem" });
        writeServiceOutput(root, path.join(opts["out-dir"], name + ".pub.pem"), pem);
      }
    }
    print(keys);
  } else if (command === "caller-create") {
    const created = await createCallerKey({ directory: need("caller-state"), caller: need("caller") });
    const pem = createPublicKey({ key: Buffer.from(created.publicKey, "base64"), format: "der", type: "spki" })
      .export({ type: "spki", format: "pem" });
    print({ ...created, publicKeyPem: pem });
  } else if (command === "caller-register") {
    const pem = fs.readFileSync(need("public"), "utf8");
    if (!pem.includes("-----BEGIN PUBLIC KEY-----") || pem.includes("PRIVATE KEY")) throw new Error("a public key is required");
    print(await manager().registerCaller({ id: need("caller"), publicKey: publicText(createPublicKey(pem)), purposes }));
  } else if (command === "caller-disable") {
    await manager().disableCaller(need("caller"));
    print({ disabled: need("caller") });
  } else if (command === "draft-approval") {
    const days = opts.days === undefined ? 30 : (/^[0-9]+$/.test(opts.days) ? Number(opts.days) : -1);
    const draft = manager().draftApproval({ audience: opts.audience ?? "development", days });
    writeServiceOutput(root, need("out"), JSON.stringify(draft, null, 2) + "\n");
    print({ written: need("out") });
  } else if (command === "approval-bytes") {
    writeServiceOutput(root, need("out"), approvalDraftBytes(read("draft")));
    print({ written: need("out") });
  } else if (command === "attach-approval") {
    const attached = attachApproval(root, read("draft"),
      fs.readFileSync(need("ed25519")), fs.readFileSync(need("mldsa")));
    const out = need("out-dir");
    for (const name of Object.keys(attached)) {
      if (fs.existsSync(path.join(out, name + ".signed.json"))) throw new Error("output already exists: " + name);
    }
    for (const [name, value] of Object.entries(attached)) {
      writeServiceOutput(root, path.join(out, name + ".signed.json"), JSON.stringify(value.document, null, 2) + "\n");
    }
    print(Object.fromEntries(Object.entries(attached).map(([name, value]) => [path.join(out, name + ".signed.json"), value.destination])));
  } else if (command === "connect") {
    const purpose = need("purpose");
    if (!["program", "hardware", "revocation"].includes(purpose)) throw new Error("unknown connection purpose");
    const m = manager();
    const saved = await saveCertificateConnection(purpose, {
      directory: m.directory,
      callerDirectory: path.resolve(need("caller-state")),
      caller: need("caller"),
    }, undefined, root);
    print({ connected: purpose, ...saved });
  } else if (command === "serve") {
    const directory = state();
    if (isDefaultCertificateService(directory)) await prepareDefaultCertificateCallers({ root });
    const service = await startCertificateService({ root, directory });
    console.error("Galerina certificate service is listening.");
    for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => { void service.close(); });
  } else if (command === "request") {
    const out = need("out");
    if (fs.existsSync(out)) throw new Error("output already exists");
    const caller = need("caller");
    const callerPrivateKey = await loadCallerKey({ directory: need("caller-state"), caller });
    const purpose = need("purpose");
    const payload = read("payload");
    const directory = state();
    const { ensureCertificateService } = await import("./autostart.mjs");
    checkProtectedDirectory(directory, root);
    await ensureCertificateService({ root, directory });
    const result = await requestCertificateService({
      root, directory, caller, callerPrivateKey,
      purpose, payload,
    });
    writeServiceOutput(root, out, JSON.stringify(result, null, 2) + "\n");
    print({ written: out });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await main(process.argv.slice(2)); }
  catch (e) {
    console.error("REFUSED: " + String(e?.message || e));
    process.exitCode = 1;
  }
}
