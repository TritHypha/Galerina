import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";

import { decodeCBOR, encodeCBOR } from "../dist/manifest-generator.js";
import { signRegistryObject } from "../../../governance/revocation-registry.mjs";
import { freshRevocations, resetTestRevocationCheckpoint } from "../../../tests/support/fresh-revocations.mjs";
import { installMemorySigner } from "../../../tests/support/memory-signer.mjs";

const REPO = join(import.meta.dirname, "..", "..", "..");
const CLI = join(REPO, "galerina.mjs");
const SOURCE = `@version 1
pure flow answer() -> Int {
  return 42
}
`;

const INVOCATION_PROBE = `
import { writeFileSync } from "node:fs";

const instantiate = WebAssembly.instantiate.bind(WebAssembly);
WebAssembly.instantiate = async (...args) => {
  const result = await instantiate(...args);
  const exports = Object.fromEntries(Object.entries(result.instance.exports).map(([name, value]) => [
    name,
    name === "answer" && typeof value === "function"
      ? (...callArgs) => {
          writeFileSync(process.env.GALERINA_TEST_INVOKE_MARKER, "entered");
          return Reflect.apply(value, undefined, callArgs);
        }
      : value,
  ]));
  return { ...result, instance: { exports } };
};
`;

let fixtureEnv = {};
function run(args, env, cwd, nodeArgs = []) {
  const childEnv = { ...process.env };
  for (const name of Object.keys(childEnv)) {
    if (name.startsWith("GALERINA_SIGNING_") || name === "GALERINA_MANIFEST_PROFILE"
      || name === "GIT_DIR" || name === "GIT_WORK_TREE" || name === "GIT_INDEX_FILE"
      || name === "GIT_OBJECT_DIRECTORY" || name === "GIT_ALTERNATE_OBJECT_DIRECTORIES"
      || name === "NODE_OPTIONS" || name === "NODE_PATH") {
      delete childEnv[name];
    }
  }
  const hardwareArgs = args[0] === "run"
    ? ["--experimental-test-module-mocks", "--import", pathToFileURL(join(REPO, "tests", "support", "hardware-cli-preload.mjs")).href]
    : [];
  return spawnSync(
    process.execPath,
    [...hardwareArgs, ...nodeArgs, CLI, ...args],
    {
      cwd,
      encoding: "utf8",
      env: { ...childEnv, GALERINA_PROFILE: "dev", ...fixtureEnv, ...env },
      shell: false,
      timeout: 120_000,
    },
  );
}

function output(result) {
  return `${result.stdout ?? ""}${result.stderr ?? ""}`;
}

test("classical CLI admits a trusted fixture and refuses invalid signature or revocation evidence", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "galerina-classical-refusal-"));
  try {
    const fixture = await installMemorySigner(cwd);
    fixtureEnv = fixture.env;
    writeFileSync(join(cwd, "answer.fungi"), SOURCE);

    const build = run(["build", "answer.fungi"], {}, cwd);
    assert.equal(build.status, 0, output(build));

    const verifyControl = run(["verify", "answer.fungi"], {}, cwd);
    assert.equal(verifyControl.status, 0, output(verifyControl));

    // Only this fixture's in-memory key establishes its test trust root.
    const signing = fixture.env;
    const keyId = signing.GALERINA_SIGNING_KEY_ID;
    assert.match(keyId, /^[0-9a-f]{16}$/);
    assert.ok(signing.GALERINA_SIGNING_PRIVATE_KEY_B64, "fixture must supply its key");
    assert.equal(existsSync(join(cwd, ".env.galerina-signing")), false);
    const privatePem = fixture.privatePem;
    const governance = join(cwd, "governance");
    const pinPath = join(governance, "trust-anchor.json");
    const registryPath = join(governance, "revocations.json");
    const registryBody = freshRevocations(cwd);
    const signedRegistry = signRegistryObject(registryBody, privatePem, keyId);
    const restoreRegistry = () => {
      const currentPin = existsSync(pinPath) ? JSON.parse(readFileSync(pinPath, "utf8")) : null;
      if (currentPin?.registrySigningRootKeyId !== keyId) resetTestRevocationCheckpoint(cwd);
      writeFileSync(pinPath, JSON.stringify({ schemaVersion: 1, registrySigningRootKeyId: keyId }));
      writeFileSync(registryPath, JSON.stringify(signedRegistry));
    };
    restoreRegistry();

    const invocationMarker = join(cwd, "answer-invoked.txt");
    const invocationProbe = join(cwd, "invocation-probe.mjs");
    writeFileSync(invocationProbe, INVOCATION_PROBE);

    const runControl = run(
      ["run", "answer.fungi", "--invoke", "answer"],
      { GALERINA_PROFILE: "production", GALERINA_TEST_INVOKE_MARKER: invocationMarker },
      cwd,
      ["--import", pathToFileURL(invocationProbe).href],
    );
    assert.equal(runControl.status, 0, output(runControl));
    assert.equal(runControl.stdout.trim().split(/\r?\n/).at(-1), "42");
    assert.equal(readFileSync(invocationMarker, "utf8"), "entered");

    await t.test("unknown or denied hardware evidence still refuses execution", () => {
      for (const scenario of ["unknown", "deny"]) {
        const refused = run(
          ["run", "answer.fungi", "--invoke", "answer"],
          { GALERINA_PROFILE: "production", GALERINA_TEST_HARDWARE: scenario },
          cwd,
        );
        assert.equal(refused.status, 2, output(refused));
        assert.match(output(refused), /passive hardware ALLOW evidence/);
      }
    });

    await t.test("separate pinned registry signer permits an empty revocation snapshot", () => {
      const registrySigner = generateKeyPairSync("ed25519");
      let registryKeyId = randomBytes(8).toString("hex");
      while (registryKeyId === keyId) registryKeyId = randomBytes(8).toString("hex");
      const registryPrivatePem = registrySigner.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
      const registryPublicPem = registrySigner.publicKey.export({ type: "spki", format: "pem" }).toString();
      // This subtest installs an independent registry root in the disposable fixture.
      resetTestRevocationCheckpoint(cwd);
      const emptyRegistry = signRegistryObject(registryBody, registryPrivatePem, registryKeyId);
      writeFileSync(join(governance, `signing-key-${registryKeyId}.pub.pem`), registryPublicPem);
      writeFileSync(pinPath, JSON.stringify({ schemaVersion: 1, registrySigningRootKeyId: registryKeyId }));
      writeFileSync(registryPath, JSON.stringify(emptyRegistry));

      // A separate registry root validates the revocation snapshot, but does not
      // by itself authorize this program signer for production.
      const separateRootProduction = run(
        ["run", "answer.fungi", "--invoke", "answer"],
        { GALERINA_PROFILE: "production" },
        cwd,
      );
      assert.equal(separateRootProduction.status, 1, output(separateRootProduction));
      assert.match(output(separateRootProduction), /FUNGI-MANIFEST-DEVELOPMENT-KEY/);

      const separateRootControl = run(
        ["run", "answer.fungi", "--invoke", "answer"],
        { GALERINA_PROFILE: "dev" },
        cwd,
      );
      assert.equal(separateRootControl.status, 0, output(separateRootControl));
      assert.equal(separateRootControl.stdout.trim().split(/\r?\n/).at(-1), "42");
    });

    // A production bypass of any independent trust requirement must turn a
    // refusal below into success, failing the corresponding assertion.
    const refusals = [
      ["missing snapshot", () => rmSync(registryPath), /registry is MISSING/],
      ["unsigned snapshot", () => writeFileSync(registryPath, JSON.stringify(registryBody)), /registry is UNSIGNED/],
      ["wrong pinned root", () => writeFileSync(pinPath, JSON.stringify({
        schemaVersion: 1, registrySigningRootKeyId: keyId === "0000000000000000" ? "1111111111111111" : "0000000000000000",
      })), /rogue-signer rejected/],
      ["tampered signed payload", () => writeFileSync(registryPath, JSON.stringify({ ...signedRegistry, appendOnly: false })), /signature INVALID/],
      ["signed non-append-only snapshot", () => writeFileSync(registryPath, JSON.stringify(
        signRegistryObject({ ...registryBody, appendOnly: false }, privatePem, keyId),
      )), /not a pinned, signed, append-only v2 snapshot/],
    ];
    for (const [name, mutate, reason] of refusals) {
      await t.test(name, () => {
        restoreRegistry();
        mutate();
        const refused = run(["run", "answer.fungi", "--invoke", "answer"], { GALERINA_PROFILE: "production" }, cwd);
        assert.equal(refused.status, 1, output(refused));
        assert.match(output(refused), /FUNGI-MANIFEST-INVALID/);
        assert.match(output(refused), reason);
      });
    }
    restoreRegistry();

    await t.test("revocation refuses before dispatching the wrapped answer export", () => {
      const registrySigner = generateKeyPairSync("ed25519");
      let registryKeyId = randomBytes(8).toString("hex");
      while (registryKeyId === keyId) registryKeyId = randomBytes(8).toString("hex");
      const registryPrivatePem = registrySigner.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
      const registryPublicPem = registrySigner.publicKey.export({ type: "spki", format: "pem" }).toString();
      const revokedRegistry = signRegistryObject(
        freshRevocations(cwd, [keyId]),
        registryPrivatePem,
        registryKeyId,
      );
      writeFileSync(join(governance, `signing-key-${registryKeyId}.pub.pem`), registryPublicPem);
      resetTestRevocationCheckpoint(cwd);
      writeFileSync(pinPath, JSON.stringify({ schemaVersion: 1, registrySigningRootKeyId: registryKeyId }));
      writeFileSync(registryPath, JSON.stringify(revokedRegistry));
      rmSync(invocationMarker, { force: true });

      const refused = run(
        ["run", "answer.fungi", "--invoke", "answer"],
        { GALERINA_PROFILE: "production", GALERINA_TEST_INVOKE_MARKER: invocationMarker },
        cwd,
        ["--import", pathToFileURL(invocationProbe).href],
      );
      assert.equal(refused.status, 1, output(refused));
      assert.match(output(refused), /FUNGI-MANIFEST-REVOKED-KEY/);
      assert.doesNotMatch(refused.stdout, /^42\r?$/m);
      assert.equal(existsSync(invocationMarker), false, "revoked flow export dispatch must not be attempted");
    });

    const cborPath = join(cwd, "build", "answer.lmanifest");
    const canonical = readFileSync(cborPath);
    const decoded = decodeCBOR(new Uint8Array(canonical)).value;
    writeFileSync(
      cborPath,
      Buffer.from(encodeCBOR({
        ...decoded,
        governanceSignature: {
          ...decoded.governanceSignature,
          canon: "legacy",
        },
      })),
    );
    const legacy = run(
      ["run", "answer.fungi", "--invoke", "answer"],
      { GALERINA_PROFILE: "production" },
      cwd,
    );
    assert.equal(legacy.status, 1);
    assert.match(output(legacy), /FUNGI-MANIFEST-LEGACY-FORMAT/);
    writeFileSync(cborPath, canonical);

    mkdirSync(governance, { recursive: true });
    writeFileSync(
      join(governance, "trust-anchor.json"),
      JSON.stringify({
        schemaVersion: 1,
        registrySigningRootKeyId: "missing-test-root",
      }),
    );
    writeFileSync(
      join(governance, "revocations.json"),
      JSON.stringify({ schemaVersion: 1, revoked: [] }),
    );
    const registryRefusal = run(["verify", "answer.fungi"], {}, cwd);
    assert.equal(registryRefusal.status, 1);
    assert.match(output(registryRefusal), /FUNGI-REVOCATION-REGISTRY/);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
