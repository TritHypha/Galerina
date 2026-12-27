// Isolation and refusal tests for the test-only signed hardware evidence used by memory tests.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createTestCpuEvidence } from "../_harness/test-cpu-evidence.mjs";
import { parseMemoryInvocation, spawnTestHardware } from "../_harness/test-hardware-run.mjs";
import { readCpuEvidence, verifyCpuEvidence } from "../../../core/hardware-sensor-plugin/cpu-evidence.mjs";
import { sensors } from "../../../core/hardware-sensor-plugin/index.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "..", "..", "..", "..", "..");
const CLI = join(REPO, "galerina.mjs");
const ENTRY = resolve(HERE, "..", "_harness", "test-hardware-cli.mjs");
const PROGRAM = [
  "@version 1",
  "pure flow one(n: Int) -> Int",
  "contract {",
  '  intent { "Return the admitted integer." }',
  "}",
  "{",
  "  return n",
  "}",
  "",
].join("\n");

function withProgram(fn) {
  const dir = mkdtempSync(join(tmpdir(), "galerina-test-hardware-"));
  try {
    const file = join(dir, "probe.fungi");
    writeFileSync(file, PROGRAM);
    return fn(file, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function refused(r, label) {
  const text = (r.stdout || "") + (r.stderr || "");
  assert.equal(r.status, 2, label + ": " + text);
  assert.equal((r.stdout || "").trim(), "", label + " must not print a value: " + text);
  assert.match(r.stderr || "", /REFUSED: (raw WASM invocation|governed execution) requires current passive hardware ALLOW evidence/, label + ": " + text);
}

test("test-only signed evidence admits raw and governed execution", () => {
  withProgram((file) => {
    const raw = spawnTestHardware([CLI, "run", file, "--invoke", "one", "7"], { encoding: "utf8", cwd: REPO, timeout: 120000 });
    assert.equal(parseMemoryInvocation(raw).value, 7);
    const governed = spawnTestHardware([CLI, "run", file, "--invoke", "one", "7", "--governed"], { encoding: "utf8", cwd: REPO, timeout: 120000 });
    assert.equal(governed.status, 0, (governed.stdout || "") + (governed.stderr || ""));
    assert.match(governed.stdout, /^7\s*$/m);
  });
});

test("test-only execution refuses missing, stale, tampered, denied, wrongly signed and replayed evidence", async () => {
  for (const scenario of ["missing", "stale", "tampered", "denied", "wrong-key", "replayed"]) {
    const fixture = createTestCpuEvidence(verifyCpuEvidence, scenario);
    const value = await fixture.read();
    if (scenario === "denied") {
      assert.deepEqual(value, [49, 29, 3600, 1, 10], "denied evidence has a valid signature and a throttling flag");
    } else {
      assert.equal(value, undefined, scenario);
      assert.equal(fixture.counts().verified, 0, scenario);
    }
  }
  assert.throws(() => createTestCpuEvidence(verifyCpuEvidence, "unlisted"), /unknown test hardware evidence scenario/);

  withProgram((file) => {
    for (const scenario of ["missing", "stale", "tampered", "denied", "wrong-key", "replayed"]) {
      for (const governed of [false, true]) {
        const args = [CLI, "run", file, "--invoke", "one", "7", ...(governed ? ["--governed"] : [])];
        const r = spawnTestHardware(args, { encoding: "utf8", cwd: REPO, timeout: 120000 }, scenario);
        refused(r, scenario + (governed ? " governed" : " raw"));
        assert.throws(() => parseMemoryInvocation(r), /INVOKE_VALUE_ABSENT.*exit 2/s);
      }
    }
  });
});

test("test-only execution still refuses high CPU load with valid signed evidence", () => {
  withProgram((file) => {
    for (const governed of [false, true]) {
      const args = [CLI, "run", file, "--invoke", "one", "7", ...(governed ? ["--governed"] : [])];
      refused(spawnTestHardware(args, { encoding: "utf8", cwd: REPO, timeout: 120000 }, "high-load"), "high CPU load");
    }
  });
});

test("production verifier and CLI refuse missing and test-signed evidence", async () => {
  const fixture = createTestCpuEvidence(verifyCpuEvidence, "allow");
  const { encoded, nonce } = fixture.frame();
  assert.throws(() => verifyCpuEvidence(encoded, nonce, Object.freeze({})), /unknown evidence issuer/);
  assert.equal(await readCpuEvidence(), undefined);
  const production = sensors("cpu");
  try {
    const sample = await production.read();
    assert.notEqual(sample.verdict, 1);
  } finally {
    await production.close();
  }

  withProgram((file, dir) => {
    const config = join(dir, "galerina.check.json");
    writeFileSync(config, JSON.stringify({ testHardware: true, scenario: "allow", evidence: encoded }));
    const env = {
      ...process.env,
      NODE_ENV: "test",
      GALERINA_TEST_HARDWARE: "allow",
      GALERINA_CPU_EVIDENCE: encoded,
      GALERINA_CONFIG: config,
    };
    for (const governed of [false, true]) {
      const tail = governed ? ["--governed"] : [];
      const base = [CLI, "run", file, "--invoke", "one", "7"];
      refused(spawnSync(process.execPath, [...base, ...tail], { encoding: "utf8", cwd: dir, timeout: 120000 }), "production missing evidence");
      refused(spawnSync(process.execPath, [...base, ...tail], { encoding: "utf8", cwd: dir, env, timeout: 120000 }), "production environment and configuration");
      const flagged = spawnSync(process.execPath, [...base, "--test-hardware", ...tail], { encoding: "utf8", cwd: dir, env, timeout: 120000 });
      assert.notEqual(flagged.status, 0);
      assert.equal((flagged.stdout || "").trim(), "");
    }
  });
});

test("test-only entry point refuses to run without module mocking or for other commands", () => {
  withProgram((file) => {
    const noMock = spawnSync(process.execPath, [ENTRY, "allow", CLI, "run", file, "--invoke", "one", "7"], { encoding: "utf8", cwd: REPO, timeout: 120000 });
    assert.equal(noMock.status, 2);
    assert.match(noMock.stderr, /TEST-ONLY REFUSED/);
    const other = spawnSync(process.execPath, ["--experimental-test-module-mocks", "--disable-warning=ExperimentalWarning", ENTRY, "allow", CLI, "build", file], { encoding: "utf8", cwd: REPO, timeout: 120000 });
    assert.equal(other.status, 2);
    assert.match(other.stderr, /TEST-ONLY REFUSED/);
  });
});

test("production files do not reference the test-only hardware entry points", () => {
  const listed = spawnSync("git", ["ls-files", "-z"], { cwd: REPO, encoding: "utf8", maxBuffer: 100e6 });
  assert.equal(listed.status, 0, listed.stderr);
  const names = ["test-cpu-evidence", "test-hardware-cli", "test-hardware-run"];
  const hits = [];
  for (const file of listed.stdout.split("\0").filter(Boolean)) {
    if (file.startsWith("packages/fungi/memory/tests/")) continue;
    if (!/\.(?:mjs|cjs|js|ts|mts|cts|json|fungi)$/.test(file)) continue;
    let text;
    try { text = readFileSync(join(REPO, file), "utf8"); } catch { continue; }
    if (names.some((name) => text.includes(name))) hits.push(file);
  }
  assert.deepEqual(hits, []);
  const evidence = readFileSync(join(REPO, "packages/fungi/core/hardware-sensor-plugin/cpu-evidence.mjs"), "utf8");
  assert.match(evidence, /const anchors = Object\.freeze\(\{\}\);/);
});

test("memory result parser reports refusals and never substitutes zero", () => {
  assert.equal(parseMemoryInvocation({ status: 0, stdout: "0\n", stderr: "" }).value, 0);
  assert.equal(parseMemoryInvocation({ status: 0, stdout: "-1\n", stderr: "" }).value, -1);
  assert.throws(() => parseMemoryInvocation({ status: 2, stdout: "", stderr: "REFUSED: missing evidence 0" }), /INVOKE_VALUE_ABSENT[\s\S]*REFUSED: missing evidence 0/);
  assert.throws(() => parseMemoryInvocation({ status: 0, stdout: "", stderr: "diagnostic 0" }), /INVOKE_VALUE_ABSENT/);
  assert.throws(() => parseMemoryInvocation({ status: null, signal: "SIGTERM", stdout: "", stderr: "" }), /SIGTERM/);
  assert.throws(() => parseMemoryInvocation({ status: 0, stdout: "99999999999999999999\n", stderr: "" }), /INVOKE_VALUE_NOT_SAFE_INTEGER/);
});
