// Tests may change only a private copy. A failed assertion must leave the checkout intact.
import { after } from "node:test";
import assert from "node:assert/strict";
import { lstatSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { uniqueFungiFile } from "./unique-build-name.mjs";

export function mutationCopy(source) {
  const name = basename(source);
  assert.match(name, /^(?:[a-z0-9-]+\.fungi|encode\.mjs|rfc3986\.mjs)$/);
  assert.ok(lstatSync(source).isFile(), "mutation fixture must be a regular file");
  const baseline = readFileSync(source);
  const dir = mkdtempSync(join(tmpdir(), "memory-mutant-"));
  const file = name.endsWith(".fungi") ? uniqueFungiFile(dir) : join(dir, name);
  writeFileSync(file, baseline, { flag: "wx", mode: 0o600 });
  const created = lstatSync(file, { bigint: true });
  assert.ok(created.isFile());
  assert.deepEqual(readFileSync(file), baseline);
  after(() => {
    const final = lstatSync(file, { bigint: true });
    assert.ok(final.isFile());
    assert.equal(final.dev, created.dev);
    assert.equal(final.ino, created.ino);
    const restored = readFileSync(file);
    unlinkSync(file);
    rmdirSync(dir);
    assert.ok(restored.equals(baseline), name + " mutation left unrestored bytes");
    assert.ok(readFileSync(source).equals(baseline), name + " changed during the test");
  });
  return file;
}
