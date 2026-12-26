// Behavioural probe for targeted mutations of the passive mutation host runner.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

const runner = await import(pathToFileURL(process.argv[2]).href);
const root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), "galerina-passive-probe-"));
const before = new Set(fs.readdirSync(os.tmpdir()).filter(n => n.startsWith("galerina-passive-mut-")));
let exit = 0;
try {
  const source = [
    "@version 1", "",
    "pure flow admit(value: Int) -> Int",
    "contract {", '  intent { "Admit only the value one." }', "  effects {}", "}",
    "{", "  if value != 1 { return -1 }", "  return 1", "}", "",
  ].join("\n");
  fs.writeFileSync(path.join(root, "app.fungi"), source);
  const tests = [{ flow: "admit", args: [1], expected: 1 }, { flow: "admit", args: [0], expected: -1 }];
  const mutant = (id, find, replace, kind = "behavioral") => ({
    id, claim: "admit", faultClass: "GUARD_DROP_OR_WIDEN", kind, find, replace,
    ...(kind === "equivalent" ? { reason: "Declared control." } : {}),
  });
  const config = mutants => ({ schema: "galerina.passive-mutations.v1", targets: [{ id: "app", source: "app.fungi", tests, mutants }] });
  const save = cfg => fs.writeFileSync(path.join(root, "galerina.mutations.json"), JSON.stringify(cfg));
  const run = extra => runner.runPassiveMutations({ root, configName: "galerina.mutations.json", ...extra });

  const gate = runner.loadPassiveGate();
  const obs = values => ({ status: "ok", values, signatures: ["Int->Int", "Int->Int"] });
  const classify = (b, m, cancelled = false) => runner.classifyPassiveObservation(gate, "behavioral", tests, b, m, cancelled).verdict;

  assert.equal(classify(obs([1, -1]), { status: "compile-error" }), 0);
  assert.equal(classify(obs([1, -1]), { status: "timeout" }), 0);
  assert.equal(classify(obs([1, -1]), obs([1, -1])), -1);
  assert.equal(classify(obs([1, -1]), obs([1, 1])), 1);
  assert.equal(classify(obs([0, -1]), obs([1, 1])), 0);
  assert.equal(classify(obs([1, -1]), { status: "ok", values: [1, 1], signatures: ["->Int", "Int->Int"] }), 0);
  assert.equal(classify(obs([1, -1]), obs([1, 1]), true), 0);
  assert.equal(runner.classifyPassiveObservation(gate, "behavioral", tests, obs([0, -1]), obs([1, 1])).reason, "baseline-assertion-failed");
  assert.equal(runner.classifyPassiveObservation(gate, "behavioral", tests, obs([1, -1]), { status: "compile-error" }, true).reason, "cancelled");
  assert.throws(() => runner.parseClosedJson('{"a":1,"a":2}'));

  save(config([
    mutant("kill", "if value != 1 { return -1 }", ""),
    mutant("survive", "return 1\n}", "return 1\n}\n// unchanged behaviour"),
    mutant("compile", "if value != 1 { return -1 }", "if value != 1 { return + }"),
    mutant("equivalent", "if value != 1 { return -1 }", "if 1 != value { return -1 }", "equivalent"),
  ]));
  const report = await run();
  assert.deepEqual(
    [report.behavioral.total, report.behavioral.killed, report.behavioral.survived, report.behavioral.unresolved],
    [3, 1, 1, 1]);
  assert.deepEqual([report.equivalent.total, report.equivalent.consistent], [1, 1]);
  assert.equal(report.verdict, -1);
  assert.equal(report.integrity.sourcesUnchanged, true);
  assert.equal(report.integrity.temporaryDirectories, 5);
  assert.deepEqual(fs.readdirSync(os.tmpdir()).filter(n => n.startsWith("galerina-passive-mut-") && !before.has(n)), []);
  assert.equal(fs.readFileSync(path.join(root, "app.fungi"), "utf8"), source);

  save(config([mutant("survive", "return 1\n}", "return 1\n}\n// unchanged behaviour")]));
  assert.equal((await run()).verdict, -1);

  const escaped = config([mutant("kill", "if value != 1 { return -1 }", "")]);
  escaped.targets[0].source = "../" + path.basename(root) + "/app.fungi";
  const refused = await runner.runPassiveMutations({ root, config: escaped });
  assert.equal(refused.verdict, 0);
  assert.ok(refused.errors.length > 0);

  const worker = path.join(root, "change-worker.mjs");
  fs.writeFileSync(worker, [
    'import fs from "node:fs";',
    'process.on("message", message => {',
    '  const text = fs.readFileSync(message.job.file, "utf8");',
    '  const changed = !text.includes("if value != 1");',
    '  if (changed) fs.appendFileSync(' + JSON.stringify(path.join(root, "app.fungi")) + ', "// external change\\n");',
    '  process.send({ id: message.id, result: { status: "ok", values: changed ? [1, 1] : [1, -1], signatures: ["Int->Int", "Int->Int"] } });',
    '});',
  ].join("\n"));
  save(config([mutant("kill", "if value != 1 { return -1 }", "")]));
  const drift = await run({ workerPathForTesting: worker });
  assert.equal(drift.verdict, -1);
  assert.equal(drift.integrity.sourcesUnchanged, false);
  assert.equal(drift.behavioral.results[0].status, "UNRESOLVED");
  assert.equal(fs.readFileSync(path.join(root, "app.fungi"), "utf8"), source + "// external change\n");
} catch (error) {
  if (error && error.code === "ERR_ASSERTION") {
    console.log("PASSIVE-PROBE-ASSERTION-FAILED");
    console.error(error.stack);
    exit = 10;
  } else {
    console.error(error);
    exit = 11;
  }
} finally {
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
  for (const name of fs.readdirSync(os.tmpdir())) {
    if (name.startsWith("galerina-passive-mut-") && !before.has(name)) {
      fs.rmSync(path.join(os.tmpdir(), name), { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
    }
  }
}
if (exit === 0) console.log("PASSIVE-PROBE-PASSED");
process.exitCode = exit;
