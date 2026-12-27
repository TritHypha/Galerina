import { spawnIsolatedCli } from "../support/isolated-cli.mjs";
// Regression for dogfooding #3: `galerina run <f> --invoke <flow> [args]` used to marshal CLI args
// with `.map(Number)`, so BOTH "true" and "false" became NaN → i32 0 → false — a wrong-but-plausible
// Bool argument silently fizzled to `false` with no error. The fix marshals Bool literals (true/false
// → 1/0) and fails LOUDLY (exit 2) on anything un-parseable, instead of silently coercing to 0.

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const FIXTURE = join(ROOT, "build", "__cli_marshal_test.fungi");

function run(...args) {
  const r = spawnIsolatedCli(process.execPath, ["galerina.mjs", "run", FIXTURE, "--invoke", "boolToInt", ...args],
    { cwd: ROOT, encoding: "utf-8", timeout: 60000 });
  return { status: r.status, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

let governedFixtureId = 0;
function runGoverned(flowSource, flowName, ...args) {
  governedFixtureId += 1;
  const fixture = join(ROOT, "build", `__governed_marshal_${governedFixtureId}.fungi`);
  writeFileSync(fixture, `@version 1\n${flowSource}\n`);
  try {
    const r = spawnIsolatedCli(
      process.execPath,
      ["galerina.mjs", "run", fixture, "--invoke", flowName, ...args, "--governed"],
      { cwd: ROOT, encoding: "utf-8", timeout: 60000 },
    );
    return { status: r.status, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
  } finally {
    try { rmSync(fixture, { force: true }); } catch { /* ignore */ }
  }
}

before(() => {
  mkdirSync(dirname(FIXTURE), { recursive: true });
  // Distinct, unlikely return values so the marshalled bool is unambiguous in the output.
  writeFileSync(FIXTURE, `@version 1\npure flow boolToInt(b: Bool) -> Int {\n  if b { return 777 }\n  return 333\n}\n`);
});
after(() => { try { rmSync(FIXTURE, { force: true }); } catch { /* ignore */ } });

test("Bool literals marshal distinctly (true→1→777, false→0→333), not silently to one value", () => {
  const t = run("true");
  const f = run("false");
  assert.equal(t.status, 0, t.out);
  assert.equal(f.status, 0, f.out);
  assert.match(t.out, /777/, "true must marshal to 1 → boolToInt returns 777");
  assert.doesNotMatch(t.out, /333/, "true must NOT fall through to the false branch (the old silent bug)");
  assert.match(f.out, /333/, "false must marshal to 0 → boolToInt returns 333");
});

test("an un-parseable invoke arg fails LOUDLY (exit 2 + clear message), never silently to 0", () => {
  const r = run("garbage");
  assert.equal(r.status, 2, r.out);
  assert.match(r.out, /not a valid Int or Bool/);
});

// dogfooding #2: a flow that EXISTS but is not WASM-exportable (a secure/effectful flow) used to
// report "Flow 'main' not found" — implying it doesn't exist. Now it explains the WASM-surface limit.
test("a secure/effectful flow gives a CLEAR 'not in the WASM surface' diagnostic, not 'not found'", () => {
  const f2 = join(ROOT, "build", "__cli_marshal_secure.fungi");
  writeFileSync(f2,
    `@version 1\npure flow collapse(v: Int) -> Int { if v == 1 { return 1 } return -1 }\n\n` +
    `secure flow main() -> Result<Void, Error>\ncontract { intent { "demo" } }\n{\n` +
    `  return Ok()\n}\n`);
  try {
    const r = spawnIsolatedCli(process.execPath, ["galerina.mjs", "run", f2, "--invoke", "main"],
      { cwd: ROOT, encoding: "utf-8", timeout: 60000 });
    const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
    assert.equal(r.status, 1, out);
    assert.match(out, /NOT in the WASM --invoke surface/, "must explain main is not WASM-exportable");
    assert.match(out, /Invokable here.*collapse/, "must list the invokable pure flows");
    assert.match(out, /--governed/, "must point the user to the governed runtime (#125)");
    const r2 = spawnIsolatedCli(process.execPath, ["galerina.mjs", "run", f2, "--invoke", "nope"],
      { cwd: ROOT, encoding: "utf-8", timeout: 60000 });
    assert.match(`${r2.stdout ?? ""}${r2.stderr ?? ""}`, /No flow named 'nope'/, "absent flow gets the other branch");
  } finally {
    try { rmSync(f2, { force: true }); } catch { /* ignore */ }
  }
});

// #125 secure-flow-run: `--governed` runs a flow through the FULL governed runtime (contract
// enforcer + fail-closed capability host granting only declared effects + audit), instead of the
// raw WASM --invoke surface. It is the path for secure/effectful flows the WASM surface rejects.
test("--governed runs a flow through the governed runtime and prints its value (exit 0)", () => {
  const f = join(ROOT, "build", "__g_clean.fungi");
  writeFileSync(f, `@version 1\npure flow answer() -> Int { return 42 }\n`);
  try {
    const r = spawnIsolatedCli(process.execPath, ["galerina.mjs", "run", f, "--invoke", "answer", "--governed"],
      { cwd: ROOT, encoding: "utf-8", timeout: 60000 });
    const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
    assert.equal(r.status, 0, out);
    assert.match(out, /\b42\b/, "must print the flow's value");
    assert.match(out, /governed/, "must announce the governed runtime");
  } finally {
    try { rmSync(f, { force: true }); } catch { /* ignore */ }
  }
});

test("--governed refuses a scalar for an Array parameter before the empty path executes", () => {
  const result = runGoverned(
    "pure flow listLen(values: Array<Int>) -> Int { return values.count() }",
    "listLen",
    "7",
  );
  assert.equal(result.status, 2, result.out);
  assert.match(result.out, /cannot marshal.*Array<Int>/i);
  assert.doesNotMatch(result.out, /governed · flow=listLen/);
});

test("--governed refuses missing and surplus positional arguments", () => {
  const source = "pure flow add(a: Int, b: Int) -> Int { return a + b }";
  for (const args of [["1"], ["1", "2", "3"]]) {
    const result = runGoverned(source, "add", ...args);
    assert.equal(result.status, 2, result.out);
    assert.match(result.out, /expected 2.*received/i);
    assert.doesNotMatch(result.out, /governed · flow=add/);
  }
});

test("--governed marshals scalar values from declared types", () => {
  const stringResult = runGoverned(
    "pure flow echo(v: String) -> String { return v }",
    "echo",
    "42",
  );
  const boolResult = runGoverned(
    "pure flow choose(v: Bool) -> Int { if v { return 1 } return 0 }",
    "choose",
    "true",
  );
  const intResult = runGoverned(
    "pure flow echo(v: Int) -> Int { return v }",
    "echo",
    "-42",
  );
  assert.equal(stringResult.status, 0, stringResult.out);
  assert.match(stringResult.out, /"42"/);
  assert.equal(boolResult.status, 0, boolResult.out);
  assert.match(boolResult.out, /\b1\b/);
  assert.equal(intResult.status, 0, intResult.out);
  assert.match(intResult.out, /-42/);
});

test("--governed refuses malformed declared scalar values", () => {
  const boolResult = runGoverned(
    "pure flow echo(v: Bool) -> Bool { return v }",
    "echo",
    "yes",
  );
  assert.equal(boolResult.status, 2, boolResult.out);
  assert.match(boolResult.out, /argument #1.*Bool/i);

  for (const value of ["1.5", "1e3", "9007199254740992"]) {
    const intResult = runGoverned(
      "pure flow echo(v: Int) -> Int { return v }",
      "echo",
      value,
    );
    assert.equal(intResult.status, 2, intResult.out);
    assert.match(intResult.out, /argument #1.*Int/i);
  }
});

test("--governed fails closed when a discarded call emits a runtime diagnostic", () => {
  const result = runGoverned(
    `pure flow grow(seed: Int) -> Int {
  mut items: Array<Int> = []
  items.totallyFakeMethodXyzzy(seed)
  return items.count()
}`,
    "grow",
    "7",
  );

  assert.equal(result.status, 1, result.out);
  assert.match(result.out, /FUNGI-RUNTIME-002.*Unresolved call/i);
  assert.match(result.out, /FAILED \(fail-closed\)/i);
  assert.doesNotMatch(result.out, /governed .* flow=grow/i);
});

test("--governed is FAIL-CLOSED: a governance violation refuses to run (exit 1 + FUNGI diagnostic)", () => {
  const f = join(ROOT, "build", "__g_violation.fungi");
  // console.log without an import → FUNGI-NAME-001; the governed run must refuse, not execute.
  writeFileSync(f, `@version 1\nflow leaky() -> Int {\n  console.log("hi")\n  return 1\n}\n`);
  try {
    const r = spawnIsolatedCli(process.execPath, ["galerina.mjs", "run", f, "--invoke", "leaky", "--governed"],
      { cwd: ROOT, encoding: "utf-8", timeout: 60000 });
    const out = `${r.stdout ?? ""}${r.stderr ?? ""}`;
    assert.equal(r.status, 1, out);
    assert.match(out, /FUNGI-[A-Z]+-\d+/, "must surface the governance diagnostic");
    assert.match(out, /fail-closed/i, "must announce it refused fail-closed");
  } finally {
    try { rmSync(f, { force: true }); } catch { /* ignore */ }
  }
});
