// Targeted behavioural mutations of the passive host runner.
// Every mutant is written to a temporary directory; the checkout is only read.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RUNNER = path.resolve(HERE, "../host/passive-runner.mjs");
const PROBE = path.join(HERE, "passive-host-probe.mjs");
const sha = b => createHash("sha256").update(b).digest("hex");

export const HOST_MUTANTS = [
  ["compile-error-as-killed", 'return unresolved(known.includes(mutant?.status) ? mutant.status : "unclassified");',
    'return { verdict: 1, reason: "compile-error", failedTests: [] };'],
  ["ignore-baseline-mismatch", 'if (baseline.values.some((v, i) => v !== tests[i].expected)) return unresolved("baseline-assertion-failed");', ""],
  ["ignore-signature-mismatch", 'if (baseline.signatures.some((s, i) => s !== mutant.signatures[i])) return unresolved("signature-error");', ""],
  ["ignore-cancellation", 'if (cancelled) return unresolved("cancelled");', ""],
  ["invert-behavioural-verdict", "const verdict = gate.passiveMutationVerdictK3(", "const verdict = -gate.passiveMutationVerdictK3("],
  ["accept-duplicate-json", 'if (keys.has(key) || ["__proto__", "constructor", "prototype"].includes(key))', 'if (["__proto__", "constructor", "prototype"].includes(key))'],
  ["skip-temp-cleanup", "fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });", ""],
  ["ignore-source-change", "if (current !== file || digest(readOrdinary(current)) !== snapshot.sha256) changed = true;", ""],
  ["merge-equivalent-results", 'const bucket = mutant.kind === "equivalent" ? equivalent : behavioral;', "const bucket = behavioral;"],
  ["count-unresolved-as-killed", "if (result.verdict === 0) bucket.unresolved++;",
    'if (result.verdict === 0 && mutant.kind === "behavioral") behavioral.killed++;\n        else if (result.verdict === 0) bucket.unresolved++;'],
];

HOST_MUTANTS.push(
  ["admit-surviving-mutants", "for (const record of [...behavioral.results, ...equivalent.results]) {\n        verdict =",
    "for (const record of []) {\n        verdict ="],
  ["reuse-baseline-for-mutants", "else observation = await isolated(edited, target.tests);",
    "else observation = await isolated(text, target.tests);"],
);

function relocate(text) {
  const originalUrl = pathToFileURL(RUNNER);
  let relocated = text.replace(/from\s+"(\.{1,2}\/[^"]+)"/g, (_, relative) =>
    "from " + JSON.stringify(new URL(relative, originalUrl).href));
  relocated = relocated.replaceAll("import.meta.url", JSON.stringify(originalUrl.href));
  return relocated;
}

function execute(dir, text, index) {
  const file = path.join(dir, "runner-" + index + ".mjs");
  fs.writeFileSync(file, relocate(text), { flag: "wx" });
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, [PROBE, file], {
    encoding: "utf8", timeout: 60000, windowsHide: true, env, maxBuffer: 1024 * 1024,
  });
  if (!result.error && !result.signal && result.status === 0 && result.stdout.trim() === "PASSIVE-PROBE-PASSED") return "SURVIVED";
  if (!result.error && !result.signal && result.status === 10 && result.stdout.trim() === "PASSIVE-PROBE-ASSERTION-FAILED") return "KILLED";
  return "UNRESOLVED";
}

export function runHostMutations() {
  const original = fs.readFileSync(RUNNER);
  const probe = fs.readFileSync(PROBE);
  const text = original.toString("utf8").replaceAll("\r\n", "\n");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-passive-host-"));
  const results = [];
  try {
    assert.equal(execute(dir, text, "baseline"), "SURVIVED", "host mutation baseline must pass");
    for (const [index, [id, find, replace]] of HOST_MUTANTS.entries()) {
      assert.equal(text.split(find).length, 2, id + " must match exactly once");
      const edited = text.replace(find, () => replace);
      results.push({ id, status: execute(dir, edited, index) });
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
  }
  assert.equal(sha(fs.readFileSync(RUNNER)), sha(original), "runner source changed");
  assert.equal(sha(fs.readFileSync(PROBE)), sha(probe), "probe source changed");
  assert.equal(fs.existsSync(dir), false);
  return results;
}

if (import.meta.main) {
  const results = runHostMutations();
  for (const r of results) console.log(r.id + ": " + r.status);
  const killed = results.filter(r => r.status === "KILLED").length;
  console.log("Host runner mutants: " + killed + "/" + results.length + " killed");
  process.exitCode = killed === results.length ? 0 : 1;
}
