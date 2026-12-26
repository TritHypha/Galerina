import { after, before, test } from "node:test";
import { createRequire } from "node:module";
const { cleanGitEnvironment } = createRequire(import.meta.url)("../../../../../scripts/lib/test-git-environment.cjs");
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  GALERINA_ROOT, classifyPassiveObservation, digest, loadPassiveGate,
  parseClosedJson, runPassiveMutations, validatePassiveConfig,
} from "../host/passive-runner.mjs";
import { generateMutants, PASSIVE_CLASSES } from "../host/passive-generate.mjs";
import { passiveTestMode, PROJECT_CONFIG } from "../host/passive-cli.mjs";
import { buildPassiveGate } from "../wasm/build-passive-mutation.mjs";

const roots = [];
const CLI = path.join(GALERINA_ROOT, "galerina.mjs");
const ROOT_RUNNER = path.join(GALERINA_ROOT, "scripts", "run-all-tests.cjs");
const SELF = "packages/fungi/core/mutation-testing/passive-self.json";

function temp(prefix = "galerina-passive-test-") {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), prefix));
  roots.push(dir);
  return dir;
}
function write(root, relative, content) {
  const file = path.join(root, ...relative.split("/"));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content, null, 2) + "\n");
  return file;
}
function mutationDirs() {
  return fs.readdirSync(os.tmpdir()).filter(n => n.startsWith("galerina-passive-mut-")).sort();
}
function cleanEnv() {
  const env = cleanGitEnvironment(process.env);
  delete env.NODE_TEST_CONTEXT;
  return env;
}
function cli(args, cwd = GALERINA_ROOT) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd, env: cleanEnv(), encoding: "utf8", timeout: 120000, windowsHide: true });
}
function summary(report) {
  return JSON.stringify({
    status: report.status,
    behavioral: { ...report.behavioral, results: report.behavioral.results.map(r => [r.id, r.status, r.reason]) },
    equivalent: { ...report.equivalent, results: report.equivalent.results.map(r => [r.id, r.status, r.reason]) },
    errors: report.errors,
  });
}

const APP = "@version 1\n\npure flow appAdmit(level: Int, cancelled: Int, workerActive: Int, left: Int, right: Int) -> Int\ncontract {\n  intent { \"Admit a user application operation only for valid inputs; comments and contracts are not mutated: left && right.\" }\n  effects {}\n}\n{\n  if level < -1 { return 0 }\n  if level > 10 { return 0 }\n  if cancelled == 1 { return -1 }\n  if workerActive == 1 { return 0 }\n  if left == -1 { return -1 }\n  if level >= 10 { return -1 }\n  if left == 1 && right == 1 { return 1 }\n  return 0\n}\n";

const T = (flow, args, expected) => ({ flow, args, expected });
const APP_TESTS = [
  T("appAdmit", [-128, 0, 0, 1, 1], 0),
  T("appAdmit", [11, 0, 0, 1, 1], 0),
  T("appAdmit", [2, 1, 0, 1, 1], -1),
  T("appAdmit", [2, 0, 1, 1, 1], 0),
  T("appAdmit", [2, 0, 0, -1, 0], -1),
  T("appAdmit", [2, 0, 0, 1, 1], 1),
  T("appAdmit", [2, 0, 0, 1, 0], 0),
  T("appAdmit", [10, 0, 0, 1, 1], -1),
  T("appAdmit", [9, 0, 0, 1, 1], 1),
];
const M = (id, faultClass, find, replace, kind = "behavioral", reason) => ({
  id, claim: "appAdmit", faultClass, kind, find, replace,
  ...(reason === undefined ? {} : { reason }),
});
const APP_MUTANTS = [
  M("drop", "GUARD_DROP_OR_WIDEN", "if level > 10 { return 0 }", ""),
  M("widen", "GUARD_DROP_OR_WIDEN", "if level > 10 { return 0 }", "if level > 12 { return 0 }"),
  M("boundary", "BOUNDARY_OFF_BY_ONE", "if level >= 10 { return -1 }", "if level > 10 { return -1 }"),
  M("dominance", "DENY_OVER_UNKNOWN_DOMINANCE", "if left == -1 { return -1 }", "if left == -1 { return 0 }"),
  M("wire", "OUT_OF_DOMAIN_AND_WIRE_MINUS_128", "if level < -1 { return 0 }", "if level < -1 && level != -128 { return 0 }"),
  M("cancel", "CANCEL_WORKER_WITHHOLDING", "if cancelled == 1 { return -1 }", "if cancelled == 1 { return 1 }"),
  M("worker", "CANCEL_WORKER_WITHHOLDING", "if workerActive == 1 { return 0 }", "if workerActive == 1 { return 1 }"),
  M("and-or", "AND_TO_OR_SWAP", "left == 1 && right == 1", "left == 1 || right == 1"),
  M("equivalent", "BOUNDARY_OFF_BY_ONE", "if level >= 10 { return -1 }", "if level > 9 { return -1 }",
    "equivalent", "For every signed 32-bit integer, level >= 10 and level > 9 are identical."),
];

function config(mutants = APP_MUTANTS, tests = APP_TESTS, extra = {}) {
  return {
    schema: "galerina.passive-mutations.v1",
    targets: [{ id: "app", source: "app.fungi", tests, ...(mutants === null ? {} : { mutants }), ...extra }],
  };
}
function appFixture(cfg = config(), source = APP) {
  const root = temp();
  write(root, "app.fungi", source);
  write(root, "galerina.mutations.json", cfg);
  return root;
}

let initialTemp;
before(() => { initialTemp = mutationDirs(); });
after(() => {
  for (const root of roots) fs.rmSync(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
});

test("classification gate rebuilds byte-identically with zero imports and passes strict checks", async () => {
  const manifest = await buildPassiveGate();
  assert.equal(manifest.imports, 0);
  assert.equal(manifest.artifacts["wasm/passive_mutation_gate.wasm"].sha256,
    "cfc4abd23ee4081077e79d95ab852bb0e28faa37b9dbce8011adbd9d34bd2c77");
  const result = cli(["check", "packages/fungi/core/mutation-testing/src/passive-mutation-gate.fungi", "--strict-types", "--strict-governance"]);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /0 errors, 0 governance warnings/);
});

test("default Galerina CLI tests cover compiler, runtime and governance with all six fault classes", () => {
  const cfg = JSON.parse(fs.readFileSync(path.join(GALERINA_ROOT, PROJECT_CONFIG), "utf8"));
  const files = cfg.targets.map(t => path.join(GALERINA_ROOT, t.source));
  const beforeHashes = files.map(f => digest(fs.readFileSync(f)));
  const result = cli(["test", "--json"]);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.verdict, 1);
  const report = output.reports[0];
  assert.deepEqual(report.targets.map(t => t.id), ["compiler", "runtime", "memory-envelope"]);
  assert.equal(report.behavioral.total, 13);
  assert.equal(report.behavioral.killed, 13, summary(report));
  assert.equal(report.behavioral.survived, 0);
  assert.equal(report.behavioral.unresolved, 0);
  assert.equal(report.equivalent.total, 1);
  assert.equal(report.equivalent.consistent, 1);
  assert.deepEqual([...new Set(report.behavioral.results.map(r => r.faultClass))].sort(), [...PASSIVE_CLASSES].sort());
  assert.deepEqual(files.map(f => digest(fs.readFileSync(f))), beforeHashes);
  assert.equal(report.integrity.sourcesUnchanged, true);
  assert.equal(report.integrity.temporaryDirectoriesRemoved, true);
  assert.deepEqual(mutationDirs(), initialTemp);
});

test("user application CLI runs explicit and generated catalogues by default", () => {
  const root = appFixture(config(APP_MUTANTS, APP_TESTS, { requireAllClasses: true }));
  const file = path.join(root, "app.fungi");
  const original = fs.readFileSync(file);
  const result = cli(["test", "app.fungi", "--json"], root);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const report = JSON.parse(result.stdout).reports[0];
  assert.equal(report.behavioral.killed, 8, summary(report));
  assert.equal(report.equivalent.consistent, 1);
  assert.deepEqual(report.claims.map(c => c.claim), ["appAdmit"]);
  assert.equal(report.claims[0].behavioral.length, 8);
  assert.equal(report.claims[0].equivalent.length, 1);
  assert.deepEqual(fs.readFileSync(file), original);
  assert.deepEqual(fs.readdirSync(root).sort(), ["app.fungi", "galerina.mutations.json"]);

  write(root, "app.fungi.mutations.json", config(null, APP_TESTS, { generate: { limit: 6 } }));
  const generated = cli(["test", "app.fungi", "--json"], root);
  const auto = JSON.parse(generated.stdout).reports[0];
  assert.equal(auto.behavioral.total, 6, generated.stdout + generated.stderr);
  assert.deepEqual([...new Set(auto.behavioral.results.map(r => r.faultClass))].sort(), [...PASSIVE_CLASSES].sort());
  assert.equal(generated.status, auto.verdict === 1 ? 0 : 1);

  const disabled = cli(["test", root, "--no-mutations", "--json"]);
  assert.equal(disabled.status, 0, disabled.stdout + disabled.stderr);
  const baseline = JSON.parse(disabled.stdout).reports[0];
  assert.equal(baseline.baselineOnly, true);
  assert.equal(baseline.behavioral.total, 0);
  assert.deepEqual(baseline.baselineResults, [{ target: "app", passed: true, assertions: APP_TESTS.length }]);
});

test("generator ignores comments, strings and contracts and covers all six classes", () => {
  const generated = generateMutants(APP, { limit: 128 });
  assert.deepEqual([...new Set(generated.map(m => m.faultClass))].sort(), [...PASSIVE_CLASSES].sort());
  for (const m of generated) {
    assert.equal(APP.split(m.find).length, 2);
    assert.equal(m.claim, "appAdmit");
    assert.equal(m.kind, "behavioral");
    assert.equal(APP.slice(m.start, m.end).includes("contract"), false);
  }
  const comments = APP.replace("  if level < -1", "  // if level < -1 && level > 0 { return -1 }\n  if level < -1");
  for (const m of generateMutants(comments, { limit: 128 })) {
    assert.equal(comments.slice(0, m.start).split("\n").at(-1).includes("//"), false);
  }
  assert.throws(() => generateMutants(APP, { limit: 0 }));
});

test("survivors, compile errors, runtime traps and disproved equivalents remain separate", async () => {
  const mutants = [
    APP_MUTANTS[0],
    M("survivor", "BOUNDARY_OFF_BY_ONE", "if level > 10 { return 0 }", "if level > 11 { return 0 }"),
    M("compile", "GUARD_DROP_OR_WIDEN", "if cancelled == 1 { return -1 }", "if cancelled == 1 { return + }"),
    M("missing", "GUARD_DROP_OR_WIDEN", "this text does not exist", "return 1"),
    M("false-equivalent", "AND_TO_OR_SWAP", "left == 1 && right == 1", "left == 1 || right == 1",
      "equivalent", "Deliberately incorrect equivalence declaration."),
    APP_MUTANTS.at(-1),
  ];
  // 11 is tested, so use a narrower change that the supplied tests do not observe.
  mutants[1] = M("survivor", "BOUNDARY_OFF_BY_ONE", "if level > 10 { return 0 }", "if level > 10 || level == 20 { return 0 }");
  const root = appFixture(config(mutants));
  const report = await runPassiveMutations({ root, configName: "galerina.mutations.json" });
  const byId = Object.fromEntries([...report.behavioral.results, ...report.equivalent.results].map(r => [r.id, r]));
  assert.equal(byId.drop.status, "KILLED", summary(report));
  assert.equal(byId.survivor.status, "SURVIVED", summary(report));
  assert.equal(byId.compile.status, "UNRESOLVED");
  assert.equal(byId.compile.reason, "compile-error");
  assert.equal(byId.missing.status, "UNRESOLVED");
  assert.equal(byId.missing.reason, "invalid-edit");
  assert.equal(byId["false-equivalent"].status, "DISPROVED");
  assert.equal(byId.equivalent.status, "CONSISTENT");
  assert.deepEqual(
    [report.behavioral.total, report.behavioral.killed, report.behavioral.survived, report.behavioral.unresolved],
    [4, 1, 1, 2]);
  assert.deepEqual(
    [report.equivalent.total, report.equivalent.consistent, report.equivalent.disproved, report.equivalent.unresolved],
    [2, 1, 1, 0]);
  assert.notEqual(report.verdict, 1);
  assert.deepEqual(mutationDirs(), initialTemp);
});

test("classification depends only on behavioural assertions and fails closed", () => {
  const gate = loadPassiveGate();
  const tests = [T("f", [], 1), T("f", [], 1)];
  const obs = values => ({ status: "ok", values, signatures: ["->Int", "->Int"] });
  const base = obs([1, 1]);
  assert.equal(classifyPassiveObservation(gate, "behavioral", tests, base, obs([1, 1])).verdict, -1);
  assert.equal(classifyPassiveObservation(gate, "behavioral", tests, base, { ...obs([1, 1]), sha256: "different" }).verdict, -1);
  assert.equal(classifyPassiveObservation(gate, "behavioral", tests, base, obs([1, -1])).verdict, 1);
  assert.equal(classifyPassiveObservation(gate, "equivalent", tests, base, obs([1, 1])).verdict, 1);
  assert.equal(classifyPassiveObservation(gate, "equivalent", tests, base, obs([1, -1])).verdict, -1);
  for (const status of ["compile-error", "timeout", "worker-crash", "runtime-error", "signature-error", "cancelled", "unknown"]) {
    assert.equal(classifyPassiveObservation(gate, "behavioral", tests, base, { status }).verdict, 0);
  }
  assert.equal(classifyPassiveObservation(gate, "behavioral", tests, obs([0, 1]), obs([-1, -1])).verdict, 0);
  assert.equal(classifyPassiveObservation(gate, "behavioral", tests, base, { status: "ok", values: [1], signatures: [] }).verdict, 0);
  assert.equal(classifyPassiveObservation(gate, "behavioral", tests, base, { ...obs([-1, -1]), signatures: ["Int->Int", "->Int"] }).verdict, 0);
  assert.equal(classifyPassiveObservation(gate, "unknown", tests, base, obs([-1, -1])).verdict, 0);
  assert.equal(classifyPassiveObservation(gate, "behavioral", tests, base, obs([-1, -1]), true).verdict, 0);
  assert.equal(classifyPassiveObservation(gate, "behavioral", [], base, base).verdict, 0);
});

function faultWorker(root) {
  const real = pathToFileURL(path.join(GALERINA_ROOT, "packages/fungi/core/mutation-testing/host/passive-worker.mjs")).href;
  const log = path.join(root, "worker-log.jsonl");
  const file = path.join(root, "fault-worker.mjs");
  fs.writeFileSync(file, [
    'import fs from "node:fs";',
    'import { fork } from "node:child_process";',
    'import { fileURLToPath } from "node:url";',
    'const child = fork(fileURLToPath(' + JSON.stringify(real) + '), [], { stdio: ["ignore", "ignore", "ignore", "ipc"], windowsHide: true });',
    'child.on("message", message => process.send(message));',
    'process.on("disconnect", () => { child.kill(); process.exit(0); });',
    'process.on("message", message => {',
    '  const text = fs.readFileSync(message.job.file, "utf8");',
    '  fs.appendFileSync(' + JSON.stringify(log) + ', JSON.stringify({ file: message.job.file, text }) + "\\n");',
    '  if (text.includes("// FAULT-TIMEOUT")) return;',
    '  if (text.includes("// FAULT-CRASH")) { child.kill(); process.exit(3); }',
    '  if (text.includes("// FAULT-UNKNOWN")) { process.send({ id: message.id, result: { status: "mystery" } }); return; }',
    '  if (text.includes("// FAULT-CHANGE")) fs.appendFileSync(' + JSON.stringify(path.join(root, "app.fungi")) + ', "\\n// external change\\n");',
    '  child.send(message);',
    '});',
  ].join("\n") + "\n");
  return { file, log };
}

test("worker timeouts, crashes and unknown results are unresolved and isolated copies are removed", async () => {
  const mutants = [
    M("timeout", "GUARD_DROP_OR_WIDEN", "if level > 10 { return 0 }", "// FAULT-TIMEOUT"),
    M("crash", "GUARD_DROP_OR_WIDEN", "if level > 10 { return 0 }", "// FAULT-CRASH"),
    M("unknown", "GUARD_DROP_OR_WIDEN", "if level > 10 { return 0 }", "// FAULT-UNKNOWN"),
    APP_MUTANTS[0],
  ];
  const root = appFixture(config(mutants));
  const worker = faultWorker(root);
  const report = await runPassiveMutations({
    root, configName: "galerina.mutations.json", timeoutMs: 4000, workerPathForTesting: worker.file,
  });
  assert.deepEqual(report.behavioral.results.map(r => [r.id, r.status, r.reason]), [
    ["timeout", "UNRESOLVED", "timeout"],
    ["crash", "UNRESOLVED", "worker-crash"],
    ["unknown", "UNRESOLVED", "unclassified"],
    ["drop", "KILLED", "behavioral-assertion-failed"],
  ], summary(report));
  assert.equal(report.verdict, 0);
  const logs = fs.readFileSync(worker.log, "utf8").trim().split("\n").map(JSON.parse);
  assert.equal(logs.length, 5);
  assert.equal(new Set(logs.map(l => path.dirname(l.file))).size, 5);
  for (const log of logs) {
    assert.equal(log.file.startsWith(root + path.sep), false);
    assert.equal(fs.existsSync(path.dirname(log.file)), false);
  }
  assert.equal(fs.readFileSync(path.join(root, "app.fungi"), "utf8"), APP);
  assert.deepEqual(mutationDirs(), initialTemp);
});

test("source changes during a run are detected and never overwritten", async () => {
  const root = appFixture(config([
    M("change", "GUARD_DROP_OR_WIDEN", "if level > 10 { return 0 }", "// FAULT-CHANGE"),
    APP_MUTANTS[1],
  ]));
  const worker = faultWorker(root);
  const report = await runPassiveMutations({ root, configName: "galerina.mutations.json", workerPathForTesting: worker.file });
  assert.equal(report.verdict, -1, summary(report));
  assert.equal(report.integrity.sourcesUnchanged, false);
  assert.deepEqual(report.behavioral.results.map(r => r.reason), ["source-changed", "source-changed"]);
  assert.equal(fs.readFileSync(path.join(root, "app.fungi"), "utf8"), APP + "\n// external change\n");
  assert.deepEqual(mutationDirs(), initialTemp);
});

test("failed baselines, cancellation and empty catalogues cannot pass", async () => {
  const bad = appFixture(config([APP_MUTANTS[0]], [T("appAdmit", [2, 0, 0, 1, 1], -1)]));
  const baseline = await runPassiveMutations({ root: bad, configName: "galerina.mutations.json" });
  assert.equal(baseline.verdict, 0);
  assert.equal(baseline.behavioral.results[0].reason, "baseline-assertion-failed");

  const root = appFixture(config([APP_MUTANTS[0]]));
  const controller = new AbortController();
  controller.abort();
  const cancelled = await runPassiveMutations({ root, configName: "galerina.mutations.json", signal: controller.signal });
  assert.equal(cancelled.verdict, 0);
  assert.equal(cancelled.behavioral.results[0].reason, "cancelled");

  const empty = appFixture(config([]));
  const none = await runPassiveMutations({ root: empty, configName: "galerina.mutations.json" });
  assert.equal(none.verdict, 0);
  assert.ok(none.errors.length > 0);
  assert.deepEqual(mutationDirs(), initialTemp);
});

test("runtime traps in a mutant are unresolved", async () => {
  const source = "@version 1\n\npure flow divide(value: Int, divisor: Int) -> Int\ncontract {\n  intent { \"Return a value, withholding the result when the second input is zero.\" }\n  effects {}\n}\n{\n  if divisor == 0 { return 0 }\n  return value\n}\n";
  const root = appFixture(config(
    [M("trap", "GUARD_DROP_OR_WIDEN", "if divisor == 0 { return 0 }", "if divisor == 0 { return missingValue }")],
    [T("divide", [8, 0], 0), T("divide", [8, 2], 8)],
  ), source);
  const report = await runPassiveMutations({ root, configName: "galerina.mutations.json" });
  assert.equal(report.behavioral.results[0].status, "UNRESOLVED", summary(report));
  assert.equal(report.behavioral.results[0].reason, "runtime-error", summary(report));
  assert.equal(report.verdict, 0);
});

test("unsafe configuration and missing behavioural tests are refused", async () => {
  const root = appFixture();
  for (const source of ["../app.fungi", ".env.fungi", "/app.fungi", "C:/app.fungi", "app.json"]) {
    const cfg = config();
    cfg.targets[0].source = source;
    const report = await runPassiveMutations({ root, config: cfg });
    assert.equal(report.verdict, 0, source);
    assert.ok(report.errors.length > 0);
  }
  assert.throws(() => parseClosedJson('{"a":1,"a":2}'));
  assert.throws(() => parseClosedJson('{"__proto__":{}}'));
  const noReason = structuredClone(config());
  delete noReason.targets[0].mutants.at(-1).reason;
  assert.throws(() => validatePassiveConfig(noReason));
  const executable = config();
  executable.targets[0].command = "node anything";
  assert.throws(() => validatePassiveConfig(executable));

  const empty = temp();
  write(empty, "app.fungi", APP);
  assert.equal(cli(["test", "app.fungi", "--json"], empty).status, 1);
  assert.equal(cli(["test", "--mutations", "--no-mutations"], root).status, 2);
  assert.equal(cli(["test", "--unknown"], root).status, 2);
});

function workspace(withConfig = true, cfg = config([APP_MUTANTS[0]]), passing = true) {
  const root = temp("galerina-passive-workspace-");
  write(root, "galerina.workspace.json", { packages: ["packages-ts/custom"] });
  write(root, "governance/tooling-policy.json", { schemaVersion: 1, packageNoTest: {}, toolExceptions: {}, generators: {} });
  write(root, "packages-ts/custom/package.json", {
    name: "@galerina/custom",
    scripts: { test: "node --test run-tests.test.mjs" },
  });
  write(root, "packages-ts/custom/run-tests.test.mjs",
    "import test from 'node:test';\ntest('fixture', () => { " + (passing ? "" : "throw new Error('fixture failure'); ") + "});\n");
  write(root, "app.fungi", APP);
  if (withConfig) write(root, "galerina.mutations.json", cfg);
  return root;
}
function rootRun(root, ...args) {
  return spawnSync(process.execPath, [ROOT_RUNNER, "--root", root, "--json", ...args], {
    cwd: GALERINA_ROOT, env: cleanEnv(), encoding: "utf8", timeout: 120000, windowsHide: true,
  });
}

test("normal workspace test command automatically runs configured application mutations", () => {
  assert.equal(passiveTestMode({ root: GALERINA_ROOT, scope: "all" }), "enabled");
  assert.equal(passiveTestMode({ root: GALERINA_ROOT, scope: "all", requested: "off" }), "disabled");
  assert.equal(passiveTestMode({ root: GALERINA_ROOT, scope: "core", requested: "on" }), "enabled");

  const root = workspace();
  const automatic = rootRun(root);
  assert.equal(automatic.status, 0, automatic.stdout + automatic.stderr);
  const report = JSON.parse(automatic.stdout);
  assert.equal(report.passiveMutations.mode, "configured");
  assert.equal(report.passiveMutations.reports[0].behavioral.killed, 1);

  const disabled = rootRun(root, "--no-mutations");
  assert.equal(disabled.status, 0, disabled.stdout + disabled.stderr);
  assert.equal(Object.hasOwn(JSON.parse(disabled.stdout), "passiveMutations"), false);

  const listed = rootRun(root, "--list");
  assert.equal(listed.status, 0, listed.stdout + listed.stderr);
  assert.equal(Object.hasOwn(JSON.parse(listed.stdout), "passiveMutations"), false);

  const survivor = workspace(true, config([
    M("survivor", "BOUNDARY_OFF_BY_ONE", "if level > 10 { return 0 }", "if level > 10 || level == 20 { return 0 }"),
  ]));
  const failed = rootRun(survivor);
  assert.equal(failed.status, 1, failed.stdout + failed.stderr);
  assert.equal(JSON.parse(failed.stdout).passiveMutations.reports[0].behavioral.survived, 1);

  const absent = workspace(false);
  const plain = rootRun(absent);
  assert.equal(plain.status, 0, plain.stdout + plain.stderr);
  assert.equal(Object.hasOwn(JSON.parse(plain.stdout), "passiveMutations"), false);
  const opted = rootRun(absent, "--mutations");
  assert.equal(opted.status, 1, opted.stdout + opted.stderr);
  assert.equal(JSON.parse(opted.stdout).passiveMutations.verdict, 0);

  const broken = rootRun(workspace(true, config([APP_MUTANTS[0]]), false));
  assert.equal(broken.status, 1, broken.stdout + broken.stderr);
  assert.equal(JSON.parse(broken.stdout).passiveMutations.verdict, 0);

  const conflict = rootRun(root, "--mutations", "--no-mutations");
  assert.equal(conflict.status, 3);
});

test("the new classification gate kills every targeted behavioural mutant", async () => {
  const report = await runPassiveMutations({ root: GALERINA_ROOT, configName: SELF });
  assert.equal(report.verdict, 1, summary(report));
  assert.equal(report.behavioral.total, 48);
  assert.equal(report.behavioral.killed, 48);
  assert.equal(report.equivalent.consistent, 2);
  assert.equal(report.integrity.sourcesUnchanged, true);
  assert.equal(report.integrity.temporaryDirectoriesRemoved, true);
});
