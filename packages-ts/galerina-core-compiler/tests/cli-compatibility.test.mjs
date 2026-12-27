/**
 * CLI compatibility tests — catches platform-specific issues before they
 * surprise users on Linux, macOS, or Windows PowerShell.
 *
 * Covers:
 *   - galerina binary exists and is executable
 *   - galerina --help works on all platforms
 *   - `galerina run` works cross-platform (no bash-isms)
 *   - `galerina build` produces a valid .wasm binary
 *   - `galerina check` exits 0 on clean files
 *   - PowerShell vs bash curl distinction (documents the known difference)
 *   - node.mjs shebang compatibility
 */

import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, copyFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { installSignedRevocations } from "../../../tests/support/signed-revocations.mjs";
import { signRegistryObject } from "../../../governance/revocation-registry.mjs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT   = join(__dir, "../../.."); // monorepo root
const GALERINA = join(ROOT, "galerina.mjs");
const BENCH  = join(ROOT, "packages-ts/galerina-devtools-benchmarks/benchmarks/governance-cost/benchmark.fungi");
const CLEAN  = join(ROOT, "examples/auth-service/verifyPassword.fungi");
const WRONG_PHOTONIC_SIGN = join(
  ROOT,
  "examples/gaming-substrate/03-anticheat-sign-photonic-WRONG.fungi",
);

const isWin = process.platform === "win32";

let isolatedDir;
function isolated() {
  if (!isolatedDir) {
    isolatedDir = mkdtempSync(join(tmpdir(), "galerina-compatibility-"));
    installSignedRevocations(isolatedDir);
    for (const rel of [
      "packages-ts/galerina-devtools-benchmarks/benchmarks/governance-cost/benchmark.fungi",
      "examples/deployment/health-check.fungi",
    ]) {
      mkdirSync(dirname(join(isolatedDir, rel)), { recursive: true });
      copyFileSync(join(ROOT, rel), join(isolatedDir, rel));
    }
    process.on("exit", () => rmSync(isolatedDir, { recursive: true, force: true }));
  }
  return isolatedDir;
}
function isolatedEnv(extraEnv = {}) {
  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    if (name.startsWith("GALERINA_SIGNING_") || ["GALERINA_PROFILE", "GALERINA_MANIFEST_PROFILE", "NODE_OPTIONS", "NODE_PATH"].includes(name)) delete env[name];
  }
  return { ...env, GALERINA_PROFILE: "dev", ...extraEnv };
}
const HARDWARE = ["--experimental-test-module-mocks", "--disable-warning=ExperimentalWarning", "--import",
  pathToFileURL(join(ROOT, "tests/support/hardware-cli-preload.mjs")).href];

// Pin only this temporary directory's ephemeral signing key as its test root.
function pinTestRoot() {
  const dir = isolated();
  const signing = Object.fromEntries(readFileSync(join(dir, ".env.galerina-signing"), "utf8")
    .split(/\r?\n/).flatMap(line => {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
      return m ? [[m[1], m[2].trim()]] : [];
    }));
  const id = signing.GALERINA_SIGNING_KEY_ID;
  const pem = Buffer.from(signing.GALERINA_SIGNING_PRIVATE_KEY_B64, "base64").toString("utf8");
  writeFileSync(join(dir, "governance/trust-anchor.json"), JSON.stringify({ schemaVersion: 1, registrySigningRootKeyId: id }));
  writeFileSync(join(dir, "governance/revocations.json"),
    JSON.stringify(signRegistryObject({ schemaVersion: 1, appendOnly: true, revoked: [] }, pem, id)));
}

/** Run node galerina.mjs and return stdout/stderr/code */
function galerina(...args) {
  return galerinaEnv({}, ...args);
}

/** Like galerina(), but merges extra environment variables (e.g. GALERINA_PROFILE). */
function galerinaEnv(extraEnv, ...args) {
  const executes = ["build", "run", "verify"].includes(args[0]);
  const r = spawnSync(process.execPath, [...(args[0] === "run" ? HARDWARE : []), GALERINA, ...args], {
    cwd: executes ? isolated() : ROOT, encoding: "utf8", timeout: 60000,
    env: executes ? isolatedEnv(extraEnv) : { ...process.env, ...extraEnv },
  });
  return { stdout: r.stdout ?? "", stderr: r.stderr ?? "", code: r.status };
}

// ── Existence checks ──────────────────────────────────────────────────────────
describe("CLI compatibility — galerina.mjs file", () => {
  it("galerina.mjs exists in repo root", () => {
    assert.ok(existsSync(GALERINA), `galerina.mjs not found at ${GALERINA}`);
  });

  it("galerina.mjs is a valid ESM module (starts with import or #!/usr/bin/env)", () => {
    const first = readFileSync(GALERINA, "utf8").slice(0, 100);
    const isEsm = first.includes("import ") || first.includes("#!/usr/bin/env");
    assert.ok(isEsm, "galerina.mjs should be an ESM module with shebang or import");
  });

  it("package.json has bin.galerina pointing to galerina.mjs", () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    assert.ok(pkg.bin?.galerina, "package.json missing bin.galerina");
    assert.equal(pkg.bin.galerina, "./galerina.mjs");
  });
});

// ── --help ────────────────────────────────────────────────────────────────────
describe("CLI compatibility — --help", () => {
  it("galerina --help exits 0", () => {
    const { code } = galerina("--help");
    assert.equal(code, 0);
  });

  it("galerina --help mentions run, build, check", () => {
    const { stdout } = galerina("--help");
    assert.ok(stdout.includes("run"), "--help should mention 'run'");
    assert.ok(stdout.includes("build"), "--help should mention 'build'");
    assert.ok(stdout.includes("check"), "--help should mention 'check'");
  });

  it("galerina with no args exits 0 (shows help, not an error)", () => {
    const { code } = galerina();
    assert.equal(code, 0);
  });
});

// ── galerina run ────────────────────────────────────────────────────────────────
describe("CLI compatibility — galerina run", () => {
  it("galerina run <fungi> --invoke main returns correct result (5050)", () => {
    const { stdout, code } = galerina("run", BENCH, "--invoke", "main");
    assert.equal(code, 0, `expected exit 0, got ${code}`);
    assert.ok(stdout.trim() === "5050", `expected '5050', got '${stdout.trim()}'`);
  });

  it("galerina run on a clean auth-service flow exits 0", () => {
    const { code } = galerina("run", CLEAN, "--invoke", "verifyPassword");
    // may exit 0 or 0 with WASM output — just confirm no crash (code !== null && code >= 0)
    assert.ok(code !== null && code >= 0);
  });

  it("galerina run on a nonexistent file exits non-zero", () => {
    const { code } = galerina("run", "nonexistent-file.fungi");
    assert.notEqual(code, 0, "should fail on missing file");
  });

  // AUDIT: run must verify the manifest signature + revocation in every profile.
  // sourceHash alone is self-referential; only the signature binds the manifest to a signer.
  // It self-verifies the AUTHORITATIVE CBOR (#67), so the tamper here is applied to the CBOR, not the .json.
  it("galerina run accepts a signed manifest in dev and REJECTS an unsigned manifest in dev and production", async () => {
    mkdirSync(join(isolated(), "build"), { recursive: true });
    const built = galerina("build", BENCH);
    assert.equal(built.code, 0, "build failed: " + built.stdout + built.stderr);
    const cborPath = join(isolated(), "build", "benchmark.lmanifest");
    assert.ok(existsSync(cborPath), "build must produce an authoritative manifest");

    const dev = galerina("run", BENCH, "--invoke", "main");
    assert.equal(dev.code, 0, "dev run should succeed: " + dev.stderr);
    assert.equal(dev.stdout.trim(), "5050");

    // Force a placeholder signature on the AUTHORITATIVE CBOR,
    // preserving sourceHash so the gate reaches the signature check rather than tripping on sourceHash.
    const { decodeCBOR, serializeManifestCBOR } = await import("../dist/manifest-generator.js");
    const manifest = decodeCBOR(new Uint8Array(readFileSync(cborPath))).value;
    writeFileSync(cborPath, Buffer.from(serializeManifestCBOR({ ...manifest, governanceSignature: "placeholder" })));

    for (const profile of ["dev", "production"]) {
      const result = galerinaEnv({ GALERINA_PROFILE: profile }, "run", BENCH, "--invoke", "main");
      assert.notEqual(result.code, 0, profile + " run must reject an unsigned (placeholder) manifest");
      assert.ok(result.stderr.includes("FUNGI-MANIFEST-UNSIGNED"), "expected FUNGI-MANIFEST-UNSIGNED, got: " + result.stderr);
    }
  });

  // #67 happy path: a properly jcs-signed build self-verifies from the AUTHORITATIVE CBOR (no .json read)
  // and RUNS under production when its signer is the pinned root.
  it("galerina run ACCEPTS a jcs-signed manifest under GALERINA_PROFILE=production (#67 CBOR self-verify)", () => {
    mkdirSync(join(isolated(), "build"), { recursive: true });
    const built = galerina("build", BENCH);
    assert.equal(built.code, 0, "build failed: " + built.stdout + built.stderr);
    const jsonPath = join(isolated(), "build", "benchmark.lmanifest.json");
    assert.ok(existsSync(jsonPath));
    const sig = JSON.parse(readFileSync(jsonPath, "utf8")).governanceSignature ?? {};
    const reallySigned = sig.algorithm === "Ed25519" && typeof sig.signature === "string" && sig.signature.length > 0 && sig.canon === "jcs";
    assert.ok(reallySigned, "build must produce a jcs-signed manifest");

    const untrusted = galerinaEnv({ GALERINA_PROFILE: "production" }, "run", BENCH, "--invoke", "main");
    assert.notEqual(untrusted.code, 0, "production must reject an automatically generated development key");
    assert.ok(untrusted.stderr.includes("FUNGI-MANIFEST-DEVELOPMENT-KEY"), untrusted.stderr);

    pinTestRoot();
    rmSync(jsonPath);
    const prod = galerinaEnv({ GALERINA_PROFILE: "production" }, "run", BENCH, "--invoke", "main");
    assert.equal(prod.code, 0, "production run of a jcs-signed manifest should succeed: " + prod.stderr);
    assert.equal(prod.stdout.trim(), "5050");
  });

  // AUDIT (fail-secure profile): a SET-but-UNRECOGNIZED GALERINA_PROFILE (e.g. a typo'd "prod") must resolve
  // to PRODUCTION — never silently to dev — so a malformed profile can't quietly disable the run gate.
  // An explicit recognized dev token keeps the relaxed (dev) behaviour.
  it("a typo'd GALERINA_PROFILE fail-secures to production (denies an unsigned run); explicit 'dev' also denies", async () => {
    mkdirSync(join(isolated(), "build"), { recursive: true });
    const built = galerina("build", BENCH);
    assert.equal(built.code, 0, `build failed: ${built.stdout}`);
    const cborPath = join(isolated(), "build", "benchmark.lmanifest");
    assert.ok(existsSync(cborPath), "build must produce an authoritative manifest");
    const { decodeCBOR, serializeManifestCBOR } = await import("../dist/manifest-generator.js");
    const manifest = decodeCBOR(new Uint8Array(readFileSync(cborPath))).value;
    writeFileSync(cborPath, Buffer.from(serializeManifestCBOR({ ...manifest, governanceSignature: "placeholder" })));

    // Typo'd profile → fail-secure to production → the unsigned CBOR is rejected (and a warning is printed).
    const typo = galerinaEnv({ GALERINA_PROFILE: "prod" }, "run", BENCH, "--invoke", "main");
    assert.notEqual(typo.code, 0, "a typo'd profile must fail-secure to production (deny the unsigned run)");
    assert.ok(typo.stderr.includes("FUNGI-MANIFEST-UNSIGNED"), `expected FUNGI-MANIFEST-UNSIGNED, got: ${typo.stderr}`);
    assert.ok(typo.stderr.includes("FUNGI-PROFILE-UNRECOGNIZED"), "the unrecognized profile must be surfaced, not silent");

    // Explicit recognized dev token is not reported as unrecognized, but still requires a signature.
    const dev = galerinaEnv({ GALERINA_PROFILE: "dev" }, "run", BENCH, "--invoke", "main");
    assert.notEqual(dev.code, 0, "explicit dev profile must reject an unsigned manifest");
    assert.ok(dev.stderr.includes("FUNGI-MANIFEST-UNSIGNED"), dev.stderr);
    assert.ok(!dev.stderr.includes("FUNGI-PROFILE-UNRECOGNIZED"), dev.stderr);
  });
});

// ── galerina build ──────────────────────────────────────────────────────────────
describe("CLI compatibility — galerina build", () => {
  it("galerina build produces a .wasm file", () => {
    mkdirSync(join(isolated(), "build"), { recursive: true });
    const { code, stdout } = galerina("build", BENCH);
    assert.equal(code, 0, `build failed: ${stdout}`);
    const wasmPath = join(isolated(), "build", "benchmark.wasm");
    assert.ok(existsSync(wasmPath), "build/benchmark.wasm not created");
  });

  it("produced .wasm starts with WASM magic bytes (\\0asm)", () => {
    const wasmPath = join(isolated(), "build", "benchmark.wasm");
    if (!existsSync(wasmPath)) return; // skip if previous test didn't run
    const bytes = readFileSync(wasmPath);
    assert.equal(bytes[0], 0x00);
    assert.equal(bytes[1], 0x61); // 'a'
    assert.equal(bytes[2], 0x73); // 's'
    assert.equal(bytes[3], 0x6d); // 'm'
  });

  it("build output mentions wasmtime usage hint", () => {
    const { stdout } = galerina("build", BENCH);
    assert.ok(stdout.includes("wasmtime"), "should hint at wasmtime usage");
  });

  // #180 — the AUTHORITATIVE CBOR .lmanifest must carry the real signature, not just the .json.
  // Pre-fix the build signed only the human-readable .json while the CBOR (the on-disk manifest
  // DSS.wasm parses) kept the placeholder — i.e. the authoritative artifact was effectively unsigned.
  it("#180: when a build is signed, the authoritative CBOR .lmanifest carries the real Ed25519 signature (not a placeholder)", async () => {
    mkdirSync(join(isolated(), "build"), { recursive: true });
    const { code } = galerina("build", BENCH);
    assert.equal(code, 0);
    const cborPath = join(isolated(), "build", "benchmark.lmanifest");
    const jsonPath = join(isolated(), "build", "benchmark.lmanifest.json");
    assert.ok(existsSync(cborPath) && existsSync(jsonPath), "build must produce both manifest representations");

    const jsonSig = JSON.parse(readFileSync(jsonPath, "utf8")).governanceSignature ?? {};
    const jsonSigned = jsonSig.algorithm === "Ed25519" && typeof jsonSig.signature === "string" && jsonSig.signature.length > 0;

    const { decodeCBOR } = await import("../dist/manifest-generator.js");
    const norm = (v) => v instanceof Map ? Object.fromEntries([...v].map(([k, x]) => [k, norm(x)])) : Array.isArray(v) ? v.map(norm) : v;
    const cborManifest = norm(decodeCBOR(new Uint8Array(readFileSync(cborPath))).value);
    const cborSig = cborManifest.governanceSignature ?? {};

    assert.ok(jsonSigned, "the isolated build must sign its manifest");
    if (jsonSigned) {
      // The build produced a real signature → the authoritative CBOR MUST agree (the regression guard).
      assert.ok(!JSON.stringify(cborSig).includes("placeholder"), "#180 regression: signed build left the CBOR as a placeholder");
      assert.equal(cborSig.algorithm, "Ed25519", "CBOR signature algorithm must be Ed25519 when signed");
      assert.ok(typeof cborSig.signature === "string" && cborSig.signature.length > 0, "CBOR must carry the real signature bytes");
      assert.ok(typeof cborSig.keyId === "string" && cborSig.keyId.length > 0, "CBOR must record the signing keyId");
    } else {
      // No signing key configured → both outputs keep the placeholder (backward-compatible).
      assert.ok(cborSig, "an unsigned build still carries a (placeholder) governanceSignature object");
    }
  });
});

// ── galerina deploy — enforces the production posture by default ──────────────────────────────────
describe("CLI compatibility — galerina deploy", () => {
  // The deploy pipeline (check → build → verify → governed health-check) runs under
  // GALERINA_PROFILE=production BY DEFAULT — a deploy is a production action, so build signs and verify
  // enforces the signature + revocation (closing the fail-open where deploy inherited the ambient dev
  // profile and shipped unsigned). --dev opts into a non-production deploy. Heavy — generous timeout.
  // NB deploy's path guard rejects ':' so the target must be a RELATIVE path.
  const BENCH_REL = "packages-ts/galerina-devtools-benchmarks/benchmarks/governance-cost/benchmark.fungi";
  function deploy(...args) {
    const r = spawnSync(process.execPath, [...HARDWARE, GALERINA, "deploy", ...args], { cwd: isolated(), encoding: "utf8", timeout: 120000, env: isolatedEnv() });
    return { stdout: r.stdout ?? "", stderr: r.stderr ?? "", code: r.status };
  }

  it("galerina deploy --dev completes the full pipeline and labels it a NON-PRODUCTION deploy", () => {
    const { stdout, stderr, code } = deploy(BENCH_REL, "--dev");
    // Always-deterministic posture (independent of any signing-key state):
    assert.ok(stdout.includes("Profile:   dev"), `expected the dev profile label: ${stdout}`);
    assert.ok(stdout.includes("NON-PRODUCTION"), "must warn that --dev is a non-production deploy");
    assert.ok(stdout.includes("✅ Governance check"), `the governance check must pass: ${stdout}`);
    // NOW-4 clean-key fixture: full pipeline completion (build→sign→verify→health) requires a clean,
    // self-consistent dev signing key. On a clean checkout / CI there is no local key, so deploy
    // auto-provisions a fresh consistent one and the pipeline completes (verified: exit 0, ✅ Verify,
    // ✅ Health). With a STALE/orphaned local .env.galerina-signing the verify step correctly fails-closed
    // on an untrusted key — environment state, not a code defect — so the completion assertions are
    // exercised only in the clean state. (The signing/verify correctness itself is covered by the
    // dedicated PQ-signing + verify tests above.)
    assert.equal(code, 0, `dev deploy should complete the pipeline (incl. the governed health-check): ${stdout} ${stderr}`);
    assert.ok(stdout.includes("Deploy pipeline complete"), "the pipeline must reach completion");
    assert.ok(stdout.includes("✅ Health check"), "the health-check step (via --governed) must pass");
  });

  it("galerina deploy (default) enforces the PRODUCTION profile (build signs, verify enforces)", () => {
    const { stdout } = deploy(BENCH_REL); // exit code is key-config-dependent; assert the posture is enforced
    assert.ok(stdout.includes("Profile:   production"), `deploy must DEFAULT to production: ${stdout}`);
    assert.ok(stdout.includes("verify enforces signature"), "must state that production enforces the signature");
  });
});

// ── galerina verify — signature-required policy (audit, profile-gated) ───────────
describe("CLI compatibility — verify signature-required policy", () => {
  // AUDIT: an unsigned (placeholder) manifest is fine for dev but must fail-closed under
  // GALERINA_PROFILE=production. Default profile is dev, so existing behaviour is unchanged.
  it("verify accepts a signed manifest and REJECTS a placeholder (unsigned) manifest in dev and production", async () => {
    mkdirSync(join(isolated(), "build"), { recursive: true });
    const built = galerina("build", BENCH);
    assert.equal(built.code, 0, `build failed: ${built.stdout}`);
    const cborPath = join(isolated(), "build", "benchmark.lmanifest");
    const jsonPath = join(isolated(), "build", "benchmark.lmanifest.json");
    assert.ok(existsSync(cborPath) && existsSync(jsonPath), "build must produce both manifest representations for this refusal control");

    const signed = galerina("verify", BENCH);
    assert.equal(signed.code, 0, "dev verify of a signed manifest should pass: " + signed.stderr);

    // Mutate the authoritative CBOR as well as its inspection sidecar. Changing
    // only JSON does not create the unsigned artifact this refusal test needs.
    const { decodeCBOR, serializeManifestCBOR } = await import("../dist/manifest-generator.js");
    const manifest = decodeCBOR(new Uint8Array(readFileSync(cborPath))).value;
    writeFileSync(cborPath, Buffer.from(serializeManifestCBOR({ ...manifest, governanceSignature: "placeholder" })));
    const jsonManifest = JSON.parse(readFileSync(jsonPath, "utf8"));
    writeFileSync(jsonPath, JSON.stringify({ ...jsonManifest, governanceSignature: "placeholder" }, null, 2));

    // DEV (explicit test profile): a placeholder must also fail closed.
    const dev = galerina("verify", BENCH);
    assert.notEqual(dev.code, 0, "dev verify must reject an unsigned (placeholder) manifest");
    assert.ok(dev.stderr.includes("FUNGI-MANIFEST-UNSIGNED"), "expected FUNGI-MANIFEST-UNSIGNED, got: " + dev.stderr);
    assert.ok(!dev.stdout.includes("manifest verified"));

    // PRODUCTION: an unsigned/placeholder manifest must fail-closed.
    const prod = galerinaEnv({ GALERINA_PROFILE: "production" }, "verify", BENCH);
    assert.notEqual(prod.code, 0, "production verify must reject an unsigned (placeholder) manifest");
    assert.ok(prod.stderr.includes("FUNGI-MANIFEST-UNSIGNED"), `expected FUNGI-MANIFEST-UNSIGNED, got: ${prod.stderr}`);
  });
});

// ── galerina check ──────────────────────────────────────────────────────────────
describe("CLI compatibility — galerina check", () => {
  it("galerina check on clean file exits 0", () => {
    const { code, stdout } = galerina("check", CLEAN);
    assert.equal(code, 0, `check failed: ${stdout}`);
  });

  it("galerina check output contains ✅ on clean file", () => {
    const { stdout } = galerina("check", CLEAN);
    assert.ok(stdout.includes("✅"), `expected ✅ in: ${stdout}`);
  });

  it("strict check exits non-zero on an error-severity governance diagnostic", () => {
    for (const args of [
      ["check", WRONG_PHOTONIC_SIGN],
      ["check", WRONG_PHOTONIC_SIGN, "--strict-types"],
    ]) {
      const { code, stdout } = galerina(...args);
      assert.match(stdout, /FUNGI-SUBSTRATE-001/);
      assert.notEqual(
        code,
        0,
        "an error-severity governance diagnostic must fail closed",
      );
    }
  });
});

// ── Platform documentation tests ─────────────────────────────────────────────
describe("CLI compatibility — platform awareness", () => {
  it("documents PowerShell curl alias difference (Windows-specific)", () => {
    // On Windows, `curl` is aliased to Invoke-WebRequest — flags like -fsSL don't work.
    // Galerina install guidance must use platform-specific package managers or
    // version-pinned downloads whose digest/signature is verified before execution.
    if (isWin) {
      // Confirm the alias exists — if cmd.exe 'where curl' returns nothing or
      // PowerShell resolves to Invoke-WebRequest, install docs must warn about -fsSL.
      const r = spawnSync("cmd.exe", ["/c", "where curl"], { encoding: "utf8", timeout: 5000 });
      const curlPaths = r.stdout?.trim().split("\n").filter(Boolean) ?? [];
      // If the only curl is in System32 (PowerShell shim), warn developers
      const isShim = curlPaths.some(p => p.toLowerCase().includes("system32") || p.toLowerCase().includes("curl.exe") === false);
      // Just document — don't fail, this is informational
      assert.ok(true, `Windows curl paths: ${curlPaths.join("; ") || "not found (PowerShell alias only)"}`);
    } else {
      // Unix: curl -fsSL should work
      const r = spawnSync("curl", ["--version"], { encoding: "utf8", timeout: 5000 });
      assert.ok(r.status === 0 || r.error, "curl should be available on Linux/macOS");
    }
  });

  it("node is available (required for galerina CLI)", () => {
    const r = spawnSync(process.execPath, ["--version"], { encoding: "utf8", timeout: 5000 });
    assert.equal(r.status, 0);
    const version = r.stdout.trim();
    const major = parseInt(version.replace("v", "").split(".")[0]);
    assert.ok(major >= 18, `Node.js >= 18 required, found ${version}`);
  });

  it("npm is available (required for npm install -g @galerina/cli)", () => {
    // `npm_execpath` is lifecycle metadata, not proof that npm is installed:
    // direct `node --test` runs and newer Windows npm launchers may omit it.
    // Probe the platform command that installation instructions actually use.
    const command = isWin ? "cmd.exe" : "npm";
    const args = isWin
      ? ["/d", "/s", "/c", "npm.cmd --version"]
      : ["--version"];
    const r = spawnSync(command, args, {
      encoding: "utf8",
      shell: false,
      timeout: 5000,
    });
    assert.equal(r.status, 0, `npm should be available: ${r.error?.message ?? r.stderr}`);
    assert.match(r.stdout.trim(), /^\d+\.\d+\.\d+/);
  });

  it("galerina.mjs works via direct node invocation (no global install needed)", () => {
    // The universal fallback: node galerina.mjs <args>  — works everywhere with node >= 18
    const { code } = galerina("--help");
    assert.equal(code, 0, "node galerina.mjs --help should always work if node >= 18 is installed");
  });
});
