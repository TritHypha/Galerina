// Explicit reporting of refused and missing memory test results.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { inspectMemoryInvocation } from "../_harness/test-hardware-run.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

test("memory result reporting preserves actual zero and negative values", () => {
  for (const value of [0, -1, 42]) {
    assert.deepEqual(inspectMemoryInvocation({ status: 0, stdout: String(value) + "\n", stderr: "" }),
      { status: 0, text: String(value) + "\n", present: true, reason: "INVOKE_VALUE_PRESENT", value });
  }
  assert.equal(inspectMemoryInvocation({ status: 0, stdout: "one => 7\n", stderr: "" }).value, 7);
});

test("memory result reporting distinguishes refusals, process failures and missing values", () => {
  const cases = [
    [{ status: 2, stdout: "", stderr: "REFUSED: missing hardware evidence 0\n" }, "INVOKE_REFUSED", /REFUSED: missing hardware evidence/],
    [{ status: 2, stdout: "0\n", stderr: "REFUSED: wrong arity\n" }, "INVOKE_REFUSED", /REFUSED: wrong arity/],
    [{ status: 1, stdout: "0\n", stderr: "runtime failure\n" }, "INVOKE_FAILED", /runtime failure/],
    [{ status: null, signal: "SIGTERM", stdout: "", stderr: "" }, "INVOKE_FAILED", /SIGTERM/],
    [{ status: 0, error: new Error("spawn failed"), stdout: "0\n", stderr: "" }, "INVOKE_FAILED", /spawn failed/],
    [{ status: 0, stdout: "", stderr: "diagnostic 0\n" }, "INVOKE_VALUE_ABSENT", /diagnostic 0/],
    [{ status: 0, stdout: "99999999999999999999\n", stderr: "" }, "INVOKE_VALUE_NOT_SAFE_INTEGER", /99999999999999999999/],
  ];
  for (const [input, reason, detail] of cases) {
    const r = inspectMemoryInvocation(input);
    assert.equal(r.present, false);
    assert.equal(r.reason, reason);
    assert.equal(r.status, input.status);
    assert.match(r.message, detail);
    assert.equal(Object.hasOwn(JSON.parse(JSON.stringify(r)), "value"), false);
    assert.throws(() => r.value, (e) => e.message.startsWith(reason + ":") && detail.test(e.message));
  }
});

test("memory test harnesses do not replace missing invocation results with zero", () => {
  const root = dirname(HERE);
  const offenders = [];
  for (const dir of readdirSync(root, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    for (const file of readdirSync(join(root, dir.name))) {
      if (!file.endsWith(".test.mjs")) continue;
      const text = readFileSync(join(root, dir.name, file), "utf8");
      if (/reason:\s*"INVOKE_VALUE_(?:ABSENT|NOT_SAFE_INTEGER)"[^\n]*value:\s*0/.test(text)) {
        offenders.push(dir.name + "/" + file);
      }
    }
  }
  assert.deepEqual(offenders, []);
});
