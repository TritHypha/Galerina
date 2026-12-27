// Test-only persistent child for exercising the production hardware entry points.
import * as production from "../../packages/fungi/core/generic-hardware-evidence/host/index.mjs";

let service;
process.on("message", async message => {
  try {
    if (message === "close") {
      service?.close();
      process.exit(0);
    }
    if (message === "restart") {
      service?.close();
      service = undefined;
    }
    if (!service) {
      service = message === "live"
        ? await production.startLiveHardwareEvidenceService()
        : production.startHardwareEvidenceService();
    }
    process.send({ result: await service.read("combined") });
  } catch (e) {
    process.send({ error: String(e?.stack || e) });
  }
});
process.on("disconnect", () => { service?.close(); process.exit(0); });
