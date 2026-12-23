import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, writeFileSync, chmodSync, linkSync, rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {loadEnvAnchorBeta, EnvAnchorRefused} from "../../host/env-anchor-beta-host.mjs";

test("real platform evidence controls synthetic environment admission", async t => {
  const dir = mkdtempSync(join(tmpdir(), "gal-platform-mode-"));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const good = join(dir, "good.env");
  const malformed = join(dir, "malformed.env");
  const missing = join(dir, "missing.env");
  const value = "ab".repeat(16);
  writeFileSync(good, "TEST_CANARY=" + value + "\n", {mode: 0o600});
  writeFileSync(malformed, "invalid synthetic line\n", {mode: 0o600});
  chmodSync(good, 0o600);
  chmodSync(malformed, 0o600);
  let probes = 0;
  const options = envPath => ({
    envPath, manifest: [{name: "TEST_CANARY", hexBytes: 16}],
    argv: [], modeClass: 0, faultProbe: () => { probes++; return false; }
  });
  async function refused(path, code, extra = {}) {
    await assert.rejects(() => loadEnvAnchorBeta({...options(path), ...extra}), error => {
      assert.ok(error instanceof EnvAnchorRefused);
      assert.equal(error.code, code);
      assert.equal(error.key, "");
      assert.equal(String(error).includes(value), false);
      return true;
    });
  }
  await refused(missing, 181);
  await refused(good, 180, {modeClass: 1});
  if (process.platform !== "linux") {
    await refused(good, 181);
    await refused(malformed, 181);
    assert.equal(probes, 0);
    return;
  }
  await refused(malformed, 111);
  chmodSync(good, 0o644);
  await refused(good, 180);
  chmodSync(good, 0o600);
  const alias = join(dir, "alias.env");
  linkSync(good, alias);
  await refused(good, 181);
  await refused(alias, 181);
  rmSync(alias);
  const admitted = await loadEnvAnchorBeta(options(good));
  assert.equal(admitted.provider.has("TEST_CANARY"), true);
  admitted.provider.dispose();
  return;
});
