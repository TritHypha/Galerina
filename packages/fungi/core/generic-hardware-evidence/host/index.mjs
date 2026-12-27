// Fixed production entry point for generic passive hardware evidence.
import { createPublicKey } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { discoverHardware, discoverHardwareAsync, createHwinfoAdapter } from "./adapters.mjs";
import { createWindowsHwinfoReader } from "./hwinfo-windows.mjs";
import { createCertificateAuthority, draftCertificatePolicy, DELEGATION_FILE } from "./certificates.mjs";
import { createSensorService } from "./service.mjs";
import { productionHardwareIssuer } from "../../certificate-service/host/client.mjs";

const repository = fileURLToPath(new URL("../../../../../", import.meta.url));
const authority = createCertificateAuthority({ root: repository });

export function certificateStatus() {
  return authority.status();
}

// Request certificates only from the authenticated protected service.
// Do not generate an issuer, read developer environment files, or accept trust
// from arguments or environment.
export function startHardwareEvidenceService() {
  if (arguments.length !== 0) throw new Error("production hardware service accepts no overrides");
  return createSensorService({ hardware: discoverHardware(), authority,
    issuer: productionHardwareIssuer(repository, authority) });
}

export function discoverProductionHardware() {
  if (arguments.length !== 0) throw new Error("production hardware discovery accepts no overrides");
  const hardware = discoverHardware();
  return Object.freeze({ devices: hardware.devices, errors: hardware.errors });
}

// Live discovery, including read-only Windows HWiNFO capture.
// Production admission remains fail-closed without a dedicated root delegation.
export async function startLiveHardwareEvidenceService() {
  if (arguments.length !== 0) throw new Error("production hardware service accepts no overrides");
  const reader = process.platform === "win32" ? createWindowsHwinfoReader() : undefined;
  try {
    const hardware = reader
      ? await discoverHardwareAsync({ hwinfo: createHwinfoAdapter({ snapshot: () => reader.snapshot() }) })
      : discoverHardware();
    return createSensorService({ hardware, authority,
      issuer: productionHardwareIssuer(repository, authority), onClose: () => reader?.close() });
  } catch (e) {
    reader?.close();
    throw e;
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === "status") {
    const service = await startLiveHardwareEvidenceService();
    try {
      const devices = [];
      for (const d of service.devices) {
        const result = await service.read(d.kind);
        const found = result.devices.find(x => x.deviceId === d.id);
        devices.push({ device: d, verdict: found?.verdict ?? 0, reason: found?.reason ?? result.reason,
          reading: found?.reading });
      }
      console.log(JSON.stringify({ certificates: certificateStatus(), devices, errors: service.errors }, null, 2));
    } finally { service.close(); }
  } else if (args.length === 2 && args[0] === "draft-policy") {
    // Print only. The owner reviews and signs offline; nothing is installed.
    const file = path.resolve(args[1]);
    if (!file.endsWith(".pub.pem")) throw new Error("draft-policy requires a public .pub.pem file");
    const st = fs.lstatSync(file);
    if (!st.isFile() || st.isSymbolicLink() || st.size > 4096) throw new Error("invalid public key file");
    const text = fs.readFileSync(file, "utf8");
    if (!text.startsWith("-----BEGIN PUBLIC KEY-----")) throw new Error("expected a public key");
    const anchor = JSON.parse(fs.readFileSync(path.join(repository, "governance", "trust-anchor.json"), "utf8"));
    const draft = draftCertificatePolicy({ rootKeyId: anchor.registrySigningRootKeyId,
      issuerPublicKey: createPublicKey(text), issuedAt: new Date().toISOString() });
    console.log(JSON.stringify({ destination: DELEGATION_FILE, signatureDomain: "galerina.certificate-policy.sig.v1",
      unsignedPolicy: draft }, null, 2));
  } else {
    throw new Error("usage: index.mjs status | draft-policy <issuer.pub.pem>");
  }
}
