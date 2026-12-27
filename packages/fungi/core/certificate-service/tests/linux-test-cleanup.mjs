// Removes only the uniquely identified Secret Service entry of a disposable test fixture.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { connectSecretBus } from "../host/dbus.mjs";

export async function removeLinuxTestEntry(directory, entry) {
  const real = fs.realpathSync(directory);
  const temp = fs.realpathSync(os.tmpdir());
  if (!real.startsWith(path.join(temp, "gcs-"))) throw new Error("cleanup requires a disposable test directory");
  const id = createHash("sha256").update("galerina.certificate-service.storage.v1\0" + real + "\0" + entry).digest("hex");
  const bus = await connectSecretBus();
  try {
    const [unlocked, locked] = await bus.call("/org/freedesktop/secrets", "org.freedesktop.Secret.Service",
      "SearchItems", "a{ss}", [[["application", "galerina-certificate-service"], ["entry", id]]]);
    if (locked.length !== 0) throw new Error("test secret is locked");
    for (const item of unlocked) {
      const [prompt] = await bus.call(item, "org.freedesktop.Secret.Item", "Delete");
      if (prompt !== "/") throw new Error("test secret deletion requires a prompt");
    }
  } finally { bus.close(); }
}
