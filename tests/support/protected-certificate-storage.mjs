// Test-only storage for repeated regression tests. Production code never imports it.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export function isolatedPath(value) {
  const actual = fs.realpathSync(value);
  const temp = fs.realpathSync(os.tmpdir());
  const rel = path.relative(temp, actual);
  if (!rel || rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel)) {
    throw new Error("certificate test support requires an isolated temporary directory");
  }
  return actual;
}

export function testStorageFactory(keyHex) {
  const key = Buffer.from(keyHex, "hex");
  return ({ directory }) => {
    const dir = isolatedPath(directory);
    const file = entry => {
      if (!/^(issuer-(hardware|program|revocation)|caller-[a-z0-9][a-z0-9-]{0,63})$/.test(entry)) {
        throw new Error("invalid test storage entry");
      }
      return path.join(dir, entry + ".protected");
    };
    return {
      directory: dir,
      async exists(entry) { return fs.existsSync(file(entry)); },
      async create(entry, secret) {
        const iv = randomBytes(12);
        const cipher = createCipheriv("aes-256-gcm", key, iv);
        cipher.setAAD(Buffer.from(file(entry)));
        const data = Buffer.concat([cipher.update(secret), cipher.final()]);
        fs.writeFileSync(file(entry), JSON.stringify({
          iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64"), data: data.toString("base64"),
        }), { flag: "wx", mode: 0o600 });
      },
      async load(entry) {
        const record = JSON.parse(fs.readFileSync(file(entry), "utf8"));
        const cipher = createDecipheriv("aes-256-gcm", key, Buffer.from(record.iv, "base64"));
        cipher.setAAD(Buffer.from(file(entry)));
        cipher.setAuthTag(Buffer.from(record.tag, "base64"));
        return Buffer.concat([cipher.update(Buffer.from(record.data, "base64")), cipher.final()]);
      },
    };
  };
}
