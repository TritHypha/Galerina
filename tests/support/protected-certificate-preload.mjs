// Test-only preload. Redirects the account home and, when requested, key storage
// and hardware discovery to disposable fixtures. Production never imports it.
import { isMainThread } from "node:worker_threads";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isolatedPath, testStorageFactory } from "./protected-certificate-storage.mjs";

if (!process.execArgv.includes("--experimental-test-module-mocks")) {
  throw new Error("certificate test preload requires --experimental-test-module-mocks");
}
const configFile = process.env.GALERINA_TEST_CERTIFICATES;
if (!configFile) throw new Error("certificate test preload requires a fixture");
isolatedPath(path.dirname(configFile));
const config = JSON.parse(fs.readFileSync(configFile, "utf8"));
const home = isolatedPath(config.home);

if (isMainThread) {
  const { mock } = await import("node:test");
  const install = (name, exports) => mock.module(name, { exports });
  const userInfo = (...args) => ({ ...os.userInfo(...args), homedir: home });
  install("node:os", { ...os, userInfo, default: { ...os, userInfo } });

  if (config.testStorageKey) {
    const url = new URL("../../packages/fungi/core/certificate-service/host/storage.mjs", import.meta.url);
    const original = await import(url.href);
    install(url, { ...original, createProtectedStorage: testStorageFactory(config.testStorageKey) });
  }

  if (config.hardwareRoot) {
    const root = isolatedPath(config.hardwareRoot);
    const repository = path.resolve(fileURLToPath(new URL("../../", import.meta.url)));
    const certUrl = new URL("../../packages/fungi/core/generic-hardware-evidence/host/certificates.mjs", import.meta.url);
    const certs = await import(certUrl.href);
    install(certUrl, {
      ...certs,
      createCertificateAuthority(options) {
        const selected = path.resolve(options.root) === repository ? root : options.root;
        return certs.createCertificateAuthority({ ...options, root: selected });
      },
    });
    const clientUrl = new URL("../../packages/fungi/core/certificate-service/host/client.mjs", import.meta.url);
    const client = await import(clientUrl.href);
    install(clientUrl, {
      ...client,
      productionHardwareIssuer(selected, authority) {
        return client.productionHardwareIssuer(path.resolve(selected) === repository ? root : selected, authority);
      },
    });
    const readerUrl = new URL("../../packages/fungi/core/generic-hardware-evidence/host/hwinfo-windows.mjs", import.meta.url);
    const readers = await import(readerUrl.href);
    install(readerUrl, { ...readers, createWindowsHwinfoReader: () => ({ snapshot: async () => { throw new Error("synthetic reader"); }, close() {} }) });
    const adapterUrl = new URL("../../packages/fungi/core/generic-hardware-evidence/host/adapters.mjs", import.meta.url);
    const adapters = await import(adapterUrl.href);
    const devices = [
      { id: "test:cpu:0", kind: "cpu", vendor: "arm", model: "ARM Cortex", arch: "arm64", adapter: "test" },
      { id: "test:gpu:0", kind: "gpu", vendor: "amd", model: "AMD Radeon", arch: "arm64", adapter: "test" },
    ];
    const hardware = () => ({
      devices, errors: [],
      async read(id) {
        const d = devices.find(x => x.id === id);
        return { schema: "galerina-hardware-evidence/v2", deviceId: d.id, kind: d.kind, vendor: d.vendor,
          model: d.model, arch: d.arch, tempC: 50, limitC: 100, powerW: 30, ratedW: 160,
          clockMHz: 2000, utilPct: 20, throttle: 0, ageMs: 0 };
      },
    });
    install(adapterUrl, { ...adapters, discoverHardware: hardware, discoverHardwareAsync: async () => hardware() });
  }

  if (config.syntheticSupervisor) {
    await import("./hardware-cli-preload.mjs");
  }
}
