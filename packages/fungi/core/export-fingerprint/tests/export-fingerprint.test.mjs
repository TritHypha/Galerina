import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { checkExportFingerprint, verifyExportFingerprintCertificate, EXPORT_FINGERPRINT_WASM_PIN } from "../host/index.mjs";
import { solveExportFingerprint, fingerprintConsumer } from "../host/solver.mjs";
import { buildExportFingerprint } from "../wasm/build-wasm.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "export_fingerprint.fungi.mutations.json"), "utf8"));
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const authorize = () => 1;

function flow(name, extra = {}) {
  return {
    name,
    visibility: "exported",
    params: [{ name: "value", type: "Int" }],
    returns: "Int",
    effects: [],
    contract: "ensure result >= 0",
    inlining: -1,
    pure: 1,
    body: "return value",
    calls: [],
    ...extra,
  };
}
function consumer(snapshot, name, imports) {
  const artifact = "cached artifact for " + name;
  return {
    name,
    imports,
    artifact,
    artifactDigest: sha256(artifact),
    fingerprint: fingerprintConsumer(snapshot, imports).fingerprint,
  };
}
function seal(p) {
  p.consumers = p.consumers.map(c => consumer(p.previous, c.name, c.imports));
  return p;
}
function basic() {
  const previous = {
    module: "library",
    compiler: sha256("compiler-v1"),
    policyVersion: 1,
    checked: 1,
    flows: [
      flow("api", { calls: ["helper"] }),
      flow("inlineApi", { inlining: 1, body: "return helper(value)", calls: ["helper"] }),
      flow("other", { calls: ["api"] }),
      flow("helper", { visibility: "private", calls: ["leaf"] }),
      flow("leaf", { visibility: "private" }),
    ],
  };
  return {
    previous,
    current: structuredClone(previous),
    consumers: [
      consumer(previous, "first", ["api"]),
      consumer(previous, "second", ["inlineApi"]),
      consumer(previous, "third", ["other"]),
    ],
  };
}
const find = (snapshot, name) => snapshot.flows.find(f => f.name === name);
const actions = r => r.report.consumers.map(c => c.action);
const run = (problem = basic(), extra = {}) => checkExportFingerprint({ problem, authorize, ...extra });
function certificate(problem = basic()) {
  let saved;
  checkExportFingerprint({ problem, authorize, solve: (p, b) => { saved = solveExportFingerprint(p, b); return saved; } });
  assert.ok(saved);
  return structuredClone(saved);
}
const verify = (problem, cert, extra = {}) => verifyExportFingerprintCertificate({ problem, certificate: cert, authorize, ...extra });

function refused(r, verdict, reason) {
  assert.equal(r.exit, -1, JSON.stringify(r));
  assert.notEqual(r.verdict, 1);
  if (verdict !== undefined) assert.equal(r.verdict, verdict, JSON.stringify(r));
  if (reason !== undefined) assert.equal(r.reason, reason, JSON.stringify(r));
  assert.equal(r.runtimeGuard, "retain");
  assert.equal(Object.hasOwn(r, "report"), false, JSON.stringify(r));
}
function accepted(r) {
  assert.equal(r.verdict, 1, JSON.stringify(r));
  assert.equal(r.exit, 1);
  assert.equal(r.reason, "export-fingerprint-verified");
  assert.equal(r.runtimeGuard, "retain");
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildExportFingerprint();
  const b = await buildExportFingerprint();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "export_fingerprint.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, EXPORT_FINGERPRINT_WASM_PIN.bytes);
  assert.equal(sha256(bytes), EXPORT_FINGERPRINT_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "export_fingerprint.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("unchanged modules and reordered declarations allow downstream reuse", () => {
  const p = basic();
  const r = run(p);
  accepted(r);
  assert.deepEqual(actions(r), ["skip", "skip", "skip"]);
  assert.equal(r.report.skipped, 3);
  assert.equal(r.report.rebuild, 0);
  assert.equal(Object.isFrozen(r), true);
  assert.equal(Object.isFrozen(r.report), true);
  assert.equal(Object.isFrozen(r.report.consumers[0]), true);
  assert.deepEqual(verify(p, certificate(p)), r);
  p.current.flows.reverse();
  p.current.flows.push(flow("added"));
  const reordered = run(p);
  accepted(reordered);
  assert.deepEqual(actions(reordered), ["skip", "skip", "skip"]);
  assert.deepEqual(reordered.report.consumers, r.report.consumers);
});

test("non-inline body edits skip downstream rebuilds while inline dependencies rebuild", () => {
  const p = basic();
  find(p.current, "api").body = "return helper(value) + 1";
  let r = run(p);
  accepted(r);
  assert.deepEqual(actions(r), ["skip", "skip", "skip"]);

  find(p.current, "leaf").body = "return 2";
  r = run(p);
  accepted(r);
  assert.deepEqual(actions(r), ["skip", "rebuild", "skip"]);
  assert.equal(r.report.rebuild, 1);
  const c = certificate(p);
  assert.deepEqual(c.consumers[0].current, [{ flow: "api", included: ["api"] }]);
  assert.deepEqual(c.consumers[1].current, [{ flow: "inlineApi", included: ["helper", "inlineApi", "leaf"] }]);

  const q = basic();
  find(q.current, "inlineApi").body = "return 3";
  assert.deepEqual(actions(run(q)), ["skip", "rebuild", "skip"]);
});

test("exported interface changes rebuild only dependent consumers", () => {
  const changes = [
    f => { f.params[0].type = "Bool"; },
    f => { f.params[0].name = "input"; },
    f => { f.params.push({ name: "extra", type: "Int" }); },
    f => { f.returns = "Verdict"; },
    f => { f.contract = "require value > 0"; },
    f => { f.effects = ["read"]; f.pure = -1; },
    f => { f.pure = 0; },
    f => { f.inlining = 1; },
    f => { f.inlining = 0; },
    f => { f.visibility = "private"; },
  ];
  for (const change of changes) {
    const p = basic();
    change(find(p.current, "api"));
    const r = run(p);
    accepted(r);
    assert.deepEqual(actions(r), ["rebuild", "skip", "skip"]);
  }
  const p = basic();
  p.current.flows = p.current.flows.filter(f => f.name !== "api");
  find(p.current, "other").calls = [];
  const r = run(p);
  accepted(r);
  assert.deepEqual(actions(r), ["rebuild", "skip", "skip"]);
});

test("unknown inlining and cycles include transitive bodies conservatively", () => {
  const p = basic();
  for (const s of [p.previous, p.current]) {
    find(s, "api").inlining = 0;
    find(s, "leaf").calls = ["api", "other"];
  }
  seal(p);
  find(p.current, "leaf").body = "return 9";
  const r = run(p);
  accepted(r);
  assert.deepEqual(actions(r), ["rebuild", "rebuild", "skip"]);
  assert.deepEqual(certificate(p).consumers[0].current[0].included, ["api", "helper", "leaf", "other"]);

  const q = basic();
  for (const s of [q.previous, q.current]) find(s, "inlineApi").calls = ["api"];
  seal(q);
  find(q.current, "api").body = "return 4";
  assert.deepEqual(actions(run(q)), ["skip", "skip", "skip"]);
  find(q.current, "api").returns = "Bool";
  assert.deepEqual(actions(run(q)), ["rebuild", "rebuild", "skip"]);
});

test("compiler policy and checking evidence changes prevent stale reuse", () => {
  for (const change of [
    p => { p.current.compiler = sha256("compiler-v2"); },
    p => { p.current.policyVersion = 2; },
    p => { p.current.checked = 0; },
    p => { p.previous.checked = 0; },
  ]) {
    const p = basic();
    change(p);
    seal(p);
    const r = run(p);
    assert.equal(r.verdict, 0, JSON.stringify(r));
    assert.equal(r.exit, -1);
    assert.equal(r.runtimeGuard, "retain");
    assert.deepEqual(actions(r), ["rebuild", "rebuild", "rebuild"]);
    const c = certificate(p);
    c.consumers[0].action = "skip";
    refused(verify(p, c), -1, "action-denied");
  }
  for (const side of ["previous", "current"]) {
    const p = basic();
    p[side].checked = -1;
    refused(run(p), -1, "invalid-problem");
  }
});

test("tampered cached artifacts and stale consumer fingerprints are denied", () => {
  const p = basic();
  p.consumers[0].artifact += " changed";
  refused(run(p), -1, "invalid-problem");
  const q = basic();
  q.consumers[1].fingerprint = "0".repeat(64);
  refused(run(q), -1, "cached-fingerprint-mismatch");
  const s = basic();
  find(s.previous, "api").returns = "Bool";
  refused(run(s), -1, "cached-fingerprint-mismatch");
  const t = basic();
  t.consumers[0].artifactDigest = t.consumers[0].artifactDigest.toUpperCase();
  refused(run(t), -1, "invalid-problem");
});

test("forged fingerprints inclusions and actions are denied", () => {
  const p = basic();
  find(p.current, "inlineApi").body = "return 5";
  const changes = [
    c => { c.consumers[0].currentFingerprint = "f".repeat(64); },
    c => { c.consumers[0].previousFingerprint = "f".repeat(64); },
    c => { c.consumers[1].current[0].included.pop(); },
    c => { c.consumers[1].previous[0].included = []; },
    c => { c.consumers[0].current[0].included.push("leaf"); },
    c => { c.consumers[0].current[0].flow = "other"; },
    c => { c.consumers[0].name = "other"; },
    c => { c.consumers[1].action = "skip"; },
    c => { c.consumers[0].action = "rebuild"; },
    c => { c.consumers[0].action = "unknown"; },
    c => { c.consumers.reverse(); },
    c => { c.consumers.push(structuredClone(c.consumers[0])); },
    c => { c.consumers[0].extra = "x"; },
  ];
  for (const change of changes) {
    const c = certificate(p);
    change(c);
    refused(verify(p, c), -1);
  }
  const partial = certificate(p);
  partial.consumers.pop();
  refused(verify(p, partial), 0, "certificate-incomplete");
  const c = certificate(p);
  find(p.current, "api").body = "return 8";
  refused(verify(p, c), -1, "binding-mismatch");
  const bad = certificate(p);
  bad.schema = "other";
  refused(verify(p, bad), -1, "binding-mismatch");
  refused(verify(p, undefined), 0, "invalid-request");
});

test("malformed missing and unresolved module data are refused", () => {
  const changes = [
    p => { p.current.module = "different"; },
    p => { p.current.flows.push(structuredClone(p.current.flows[0])); },
    p => { find(p.current, "api").calls = ["absent"]; },
    p => { find(p.current, "api").calls = ["helper", "helper"]; },
    p => { find(p.current, "inlineApi").pure = 0; },
    p => { find(p.current, "inlineApi").effects = ["write"]; },
    p => { p.consumers[0].imports = ["helper"]; },
    p => { p.consumers[0].imports = ["absent"]; },
    p => { p.consumers[0].imports = []; },
    p => { p.consumers[1].name = "first"; },
    p => { p.current.flows[0].name = "__proto__"; },
    p => { p.current.flows[0].returns = "UnknownType"; },
    p => { p.current.flows[0].body = "\r"; },
    p => { p.current.flows[0].body = "\ud800"; },
    p => { p.current.flows[0].body = "e\u0301"; },
    p => { p.current.flows[0].body = "x".repeat(2049); },
    p => { p.current.policyVersion = 0; },
    p => { p.current.policyVersion = -0; },
    p => { p.current.checked = 2; },
    p => { p.consumers = []; },
    p => { p.extra = 1; },
  ];
  for (const change of changes) {
    const p = basic();
    change(p);
    refused(run(p), -1, "invalid-problem");
  }
  const p = basic();
  delete p.current.compiler;
  refused(run(p), 0, "invalid-problem");
  p.current.policyVersion = 0;
  refused(run(p), -1, "invalid-problem");
});

test("accessors proxies and inherited or unexpected data are refused", () => {
  let reads = 0;
  const p = basic();
  Object.defineProperty(p.current, "module", { enumerable: true, get() { reads++; return "library"; } });
  refused(run(p), -1);
  assert.equal(reads, 0);
  refused(run(new Proxy(basic(), {})), -1);
  const inherited = Object.create(basic());
  refused(run(inherited), -1);
  const sparse = basic();
  delete sparse.consumers[0];
  refused(run(sparse), -1);
  const q = basic();
  const c = certificate(q);
  Object.defineProperty(c.consumers[0], "action", { enumerable: true, get() { reads++; return "skip"; } });
  refused(verify(q, c), -1);
  assert.equal(reads, 0);
  refused(verify(q, new Proxy(certificate(q), {})), -1);
  const proto = basic();
  Object.defineProperty(proto, "__proto__", { value: {}, enumerable: true });
  refused(run(proto), -1);
});

test("generated changes agree with an independent dependency reference", () => {
  let seed = 30;
  const next = n => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return (seed >>> 8) % n; };
  for (let trial = 0; trial < 60; trial++) {
    const p = basic();
    for (const s of [p.previous, p.current]) {
      for (const f of s.flows) f.calls = [];
    }
    const edges = p.previous.flows.map(() => p.previous.flows.map(() => next(4) === 0));
    const modes = p.previous.flows.map(() => [-1, 0, 1][next(3)]);
    for (const s of [p.previous, p.current]) {
      s.flows.forEach((f, i) => {
        f.inlining = modes[i];
        f.calls = s.flows.filter((_, j) => edges[i][j]).map(x => x.name);
      });
    }
    seal(p);
    const changed = next(p.current.flows.length);
    const signature = next(3) === 0;
    if (signature) p.current.flows[changed].returns = "Bool";
    else p.current.flows[changed].body = "return 11";

    const expected = p.consumers.map(c => {
      const fs0 = p.previous.flows;
      const reach = new Set([fs0.findIndex(f => f.name === c.imports[0])]);
      for (let step = 0; step < fs0.length; step++) {
        for (const i of [...reach]) {
          if (fs0[i].visibility === "private" || modes[i] !== -1) {
            edges[i].forEach((edge, j) => { if (edge) reach.add(j); });
          }
        }
      }
      const affected = reach.has(changed) &&
        (signature || fs0[changed].visibility === "private" || modes[changed] !== -1);
      return affected ? "rebuild" : "skip";
    });
    const r = run(p);
    assert.ok(r.report, JSON.stringify(r));
    assert.deepEqual(actions(r), expected, "trial " + trial);
  }
});

test("maximum bounded module and consumer counts are supported", () => {
  const p = basic();
  const flows = Array.from({ length: 16 }, (_, i) => flow("f" + i, {
    inlining: 1,
    calls: Array.from({ length: 16 }, (_, j) => "f" + j),
  }));
  p.previous.flows = flows;
  p.current.flows = structuredClone(flows);
  p.consumers = Array.from({ length: 16 }, (_, i) =>
    consumer(p.previous, "c" + i, flows.slice(0, 8).map(f => f.name)));
  const r = run(p);
  accepted(r);
  assert.equal(r.report.skipped, 16);
  p.consumers.push(consumer(p.previous, "extra", ["f0"]));
  refused(run(p), -1, "invalid-problem");
});

test("authorization is fresh at start and release", () => {
  for (const value of [0, -1, -128, true, undefined]) {
    const expected = value === 0 || value === undefined ? 0 : -1;
    let calls = 0;
    refused(run(basic(), { authorize: () => value, solve: (p, b) => { calls++; return solveExportFingerprint(p, b); } }), expected, "request-refused");
    assert.equal(calls, 0);
    refused(run(basic(), { authorize: action => action === "export-fingerprint-release" ? value : 1 }), expected, "release-refused");
  }
  const actions = [];
  accepted(run(basic(), { authorize: action => { actions.push(action); return 1; } }));
  assert.deepEqual(actions, ["export-fingerprint-start", "export-fingerprint-release"]);
  refused(run(basic(), { authorize: () => { throw new Error("unavailable"); } }), 0);
  refused(run(basic(), { authorize: undefined }), 0);
  refused(run(basic(), { solve: () => { throw new Error("unavailable"); } }), 0);
});

test("caller changes and cancellation cannot alter or release unverified evidence", () => {
  const p = basic();
  const c = certificate(p);
  const r = verify(p, c, {
    authorize: action => {
      if (action === "export-fingerprint-release") {
        c.consumers.length = 0;
        p.current.policyVersion = 2;
      }
      return 1;
    },
  });
  accepted(r);
  assert.equal(r.report.skipped, 3);

  const before = new AbortController();
  before.abort();
  refused(run(basic(), { signal: before.signal }), -1, "request-refused");
  const during = new AbortController();
  refused(run(basic(), {
    signal: during.signal,
    authorize: action => { if (action === "export-fingerprint-release") during.abort(); return 1; },
  }), -1, "release-refused");
  refused(run(basic(), { signal: {} }), -1);
});

test("tampered policy artifacts are refused at start and before release", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-export-fingerprint-"));
  try {
    for (const name of ["host/index.mjs", "host/solver.mjs", "src/export_fingerprint.fungi", "wasm/export_fingerprint.wat", "wasm/export_fingerprint.wasm"]) {
      fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      fs.copyFileSync(path.join(root, name), path.join(dir, name));
    }
    const copy = await import(pathToFileURL(path.join(dir, "host", "index.mjs")).href);
    accepted(copy.checkExportFingerprint({ problem: basic(), authorize }));
    for (const name of ["src/export_fingerprint.fungi", "wasm/export_fingerprint.wat", "wasm/export_fingerprint.wasm"]) {
      const file = path.join(dir, name);
      const original = fs.readFileSync(file);
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(file, changed);
      refused(copy.checkExportFingerprint({ problem: basic(), authorize }), 0, "operation-unresolved");
      fs.writeFileSync(file, original);
    }
    refused(copy.checkExportFingerprint({
      problem: basic(),
      authorize: action => {
        if (action === "export-fingerprint-release") fs.appendFileSync(path.join(dir, "wasm", "export_fingerprint.wasm"), Buffer.from([0]));
        return 1;
      },
    }), 0, "operation-unresolved");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("command line runs export fingerprint and refuses invalid input", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-export-fingerprint-cli-"));
  try {
    const file = path.join(dir, "problem.json");
    const cli = (...args) => spawnSync(process.execPath, [path.join(root, "host", "cli.mjs"), ...args], { encoding: "utf8", timeout: 15000 });
    fs.writeFileSync(file, JSON.stringify(basic()));
    const ok = cli(file);
    assert.equal(ok.status, 0, ok.stderr);
    accepted(JSON.parse(ok.stdout));
    const p = basic();
    p.current.policyVersion = 2;
    fs.writeFileSync(file, JSON.stringify(p));
    const unknown = cli(file);
    assert.equal(unknown.status, 1);
    assert.equal(JSON.parse(unknown.stdout).exit, -1);
    assert.equal(cli(file).status, 1);
    assert.equal(cli().status, 2);
    assert.equal(cli(file, "--extra").status, 2);
    fs.writeFileSync(file, '{"nodes":[],"nodes":[]}');
    assert.equal(cli(file).status, 2);
    fs.writeFileSync(file, Buffer.from([0xef, 0xbb, 0xbf, 0x7b, 0x7d]));
    assert.equal(cli(file).status, 2);
    fs.writeFileSync(file, " ".repeat(262145));
    assert.equal(cli(file).status, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "export_fingerprint.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 160);
  assert.equal(r.behavioral.killed, 160);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});