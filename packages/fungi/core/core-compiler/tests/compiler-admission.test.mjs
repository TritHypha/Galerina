// compiler-admission.test.mjs - End-to-end compiler admission through AutoPrize and OptArgus.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as host from "../host/pipeline.mjs";
import { optArgusFormulationHash } from "../host/optargus.mjs";
import { buildAdmission, compileSource } from "../wasm/build-admission.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const NAME = "compiler_admission_policy";
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const id = (s) => sha("fixture:" + s);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel));
const wasmBytes = read("wasm/" + NAME + ".wasm");
const wasm = new WebAssembly.Instance(new WebAssembly.Module(wasmBytes)).exports;
const policy = read("src/" + NAME + ".fungi").toString("utf8");
const CANDIDATE = "@version 1\npure flow addOne(x: Int) -> Int contract { effects {} } { if x < 0 { return 0 } if x > 1000 { return 1000 } return x + 1 }\n";
const OTHER = "@version 1\npure flow addOne(x: Int) -> Int contract { effects {} } { if x < 0 { return 0 } if x > 1000 { return 1000 } return x + 2 }\n";
const compiledCandidate = await compileSource("candidate", CANDIDATE);
const SOURCE_HASH = sha(CANDIDATE);
const ARTIFACT_HASH = sha(compiledCandidate.wasm);

function autoPrizeFixture() {
  return {
    candidate: {
      numerical: {
        operations: 4, ulpPerOperation: 1, ulpBudget: 8, fixedPointError: 2, errorBudget: 10,
        sumAbsMagnitude: 100, resultMagnitude: 50, maxAmplification: 4,
        peakMagnitude: 1000, magnitudeLimit: 2000,
        denormalK3: 1, finiteK3: 1, format: 1, formatK3: 1, roundingK3: 1, residualK3: 1,
      },
      formal: {
        proofK3: 1, invariantK3: 1, executableProofK3: 1,
        witnessHash: SOURCE_HASH, subjectHash: ARTIFACT_HASH, proofEpoch: 7, expiresEpoch: 9,
      },
      compiler: {
        irNodes: 100, irBudget: 200, loopIterations: 16, loopBudget: 32, boundedK3: 1,
        registers: 8, registerBudget: 16, spills: 0, spillBudget: 4,
        instructions: 300, instructionBudget: 500,
        deterministicK3: 1, importCount: 0, noUbK3: 1,
      },
      memory: {
        alignment: 64, baseOffset: 128, simdBytes: 16, cacheLineBytes: 64,
        structStride: 64, structBytes: 48, bufferBytes: 4096,
        accessOffset: 0, accessBytes: 64, linearMemoryBytes: 65536,
        boundsK3: 1, alignedAccessK3: 1, pageBudgetBytes: 4096,
      },
    },
    context: { authorizationK3: 1, currentEpoch: 7, expectedWitnessHash: SOURCE_HASH, expectedSubjectHash: ARTIFACT_HASH },
  };
}

function formulation() {
  return {
    direction: 1,
    variables: [
      { lower: 0, upper: 10, kind: 1 },
      { lower: 0, upper: 1, kind: 2 },
    ],
    objective: [3, 2],
    constraints: [
      { coefficients: [1, 1], relation: 1, rhs: 5 },
      { coefficients: [1, 0], relation: 3, rhs: 2 },
      { coefficients: [0, 1], relation: 2, rhs: 1 },
    ],
  };
}

function bind(f) {
  const a = f.candidate.model.audit;
  a.statementHash = optArgusFormulationHash(f.context.statement).sha256 ?? id("invalid");
  a.modelHash = optArgusFormulationHash(f.candidate.model.formulation).sha256 ?? id("invalid");
  a.solverHash = optArgusFormulationHash(f.candidate.model.solver).sha256 ?? id("invalid");
  f.candidate.benchmark.modelHash = a.modelHash;
  return f;
}

function optArgusFixture() {
  const evaluationCases = [id("eval-1"), id("eval-2")];
  const evaluationSeeds = [11, 12];
  const runs = [];
  for (const caseHash of evaluationCases) {
    for (const seed of evaluationSeeds) {
      runs.push({ caseHash, seed, baselineCost: 100, candidateCost: 90, baselineCorrectK3: 1, candidateCorrectK3: 1 });
    }
  }
  return bind({
    candidate: {
      model: {
        formulation: formulation(),
        solver: formulation(),
        solution: [2, 1],
        objectiveValue: 8,
        audit: {
          statementHash: "", modelHash: "", solverHash: "",
          checkerId: id("checker"), epoch: 5, expiresEpoch: 5,
          objectiveK3: 1, variablesK3: 1, constraintsK3: 1, implementationK3: 1,
        },
      },
      benchmark: { modelHash: "", configurationHash: id("configuration"), runs },
    },
    context: {
      authorizationK3: 1,
      currentEpoch: 5,
      modelerId: id("modeler"),
      checkerId: id("checker"),
      statement: formulation(),
      benchmark: {
        tuningCases: [id("tune-1"), id("tune-2")],
        evaluationCases,
        tuningSeeds: [1, 2],
        evaluationSeeds,
        configurationHash: id("configuration"),
        frozenEpoch: 3,
        evaluationEpoch: 4,
        selectedConfigurations: 1,
        freshEvaluationK3: 1,
        representativeK3: 1,
        comparableEnvironmentK3: 1,
        minimumImprovement: 40,
      },
    },
  });
}

function grant(challenge) {
  return {
    authorizationK3: 1,
    action: challenge.action,
    phase: challenge.phase,
    nonce: challenge.nonce,
    sourceHash: challenge.sourceHash,
    artifactHash: challenge.artifactHash,
    autoPrizeEpoch: 7,
    optArgusEpoch: 5,
  };
}

function fixture(action = "benchmark") {
  const ap = autoPrizeFixture();
  ap.candidate.formal.witnessHash = SOURCE_HASH;
  ap.candidate.formal.subjectHash = ARTIFACT_HASH;
  const oa = optArgusFixture();
  delete oa.context.authorizationK3;
  delete oa.context.currentEpoch;
  return {
    action,
    autoPrize: { candidate: ap.candidate, sourceHash: SOURCE_HASH, artifactHash: ARTIFACT_HASH },
    optArgus: { candidate: oa.candidate, context: oa.context, sourceHash: SOURCE_HASH, artifactHash: ARTIFACT_HASH },
    authorize: (challenge) => grant(challenge),
  };
}

async function exercise(h, request, expected, label = "", source = CANDIDATE) {
  let calls = 0;
  const out = await h.runCompilerAdmission(source, request, () => {
    calls += 1;
    return "released";
  });
  assert.equal(out.verdict, expected, label + " " + JSON.stringify({ reasons: out.reasons, checks: out.checks, ap: out.autoPrize?.reasons, oa: out.optArgus?.reasons }));
  assert.equal(out.admitted, expected === 1, label);
  assert.equal(out.executed, expected === 1, label);
  assert.equal(calls, expected === 1 ? 1 : 0, label + " callback count");
  return out;
}

function normalize(v) {
  return v === 1 ? 1 : (v === 0 ? 0 : -1);
}
function oracle(values) {
  const n = values.map(normalize);
  if (n.includes(-1)) return -1;
  if (n.includes(0)) return 0;
  return 1;
}

function wasmOracle(ex) {
  for (const v of [-2147483648, -2, -1, 0, 1, 2, 2147483647]) {
    assert.equal(ex.caEvidenceK3(v), normalize(v), "evidence " + v);
    assert.equal(ex.caImportsK3(v), v === 0 ? 1 : -1, "imports " + v);
    assert.equal(ex.caActionK3(v), v === 1 || v === 2 ? 1 : (v === 0 ? 0 : -1), "action " + v);
  }
  for (const a of [-2, -1, 0, 1, 2]) {
    for (const b of [-2, -1, 0, 1, 2]) assert.equal(ex.caAndK3(a, b), oracle([a, b]));
  }
  const base = [1, 1, 1, 1, 1, 1, 1, 1, 1];
  assert.equal(ex.caAdmissionK3(...base), 1);
  base[8] = 2;
  assert.equal(ex.caAdmissionK3(...base), 1);
  base[8] = 1;
  for (let i = 0; i < 8; i++) {
    for (const v of [-2, -1, 0, 2]) {
      const args = [...base];
      args[i] = v;
      assert.equal(ex.caAdmissionK3(...args), normalize(v), "single " + i + "=" + v);
      for (let j = 0; j < 8; j++) {
        if (i === j) continue;
        const mixed = [...args];
        mixed[j] = 0;
        assert.equal(ex.caAdmissionK3(...mixed), oracle(mixed.slice(0, 8)), "mixed " + i + "," + j);
      }
    }
  }
  for (const action of [-1, 0, 3]) {
    assert.equal(ex.caAdmissionK3(...base.slice(0, 8), action), action === 0 ? 0 : -1);
    assert.equal(ex.caAdmissionK3(-1, ...base.slice(1, 8), action), -1);
  }
  const compiler = [1, 1, 1, 1, 0, 1];
  assert.equal(ex.caCompilerK3(...compiler), 1);
  for (let i = 0; i < compiler.length; i++) {
    for (const v of [-1, 0, 1, 2]) {
      const args = [...compiler];
      args[i] = v;
      const expected = i === 4 ? (v === 0 ? 1 : -1) : normalize(v);
      assert.equal(ex.caCompilerK3(...args), expected, "compiler " + i + "=" + v);
    }
  }
}

let copyBase;
let serial = 0;
function isolatedRoot() {
  if (copyBase !== undefined) return path.join(copyBase, "packages", "fungi", "core", "core-compiler");
  copyBase = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-admission-"));
  const core = path.join(copyBase, "packages", "fungi", "core");
  const dest = path.join(core, "core-compiler");
  fs.mkdirSync(dest, { recursive: true });
  for (const sub of ["src", "host", "wasm"]) {
    fs.cpSync(path.join(ROOT, sub), path.join(dest, sub), { recursive: true });
  }
  fs.copyFileSync(path.join(ROOT, "package.json"), path.join(dest, "package.json"));
  fs.cpSync(path.resolve(ROOT, "..", "core-helpers"), path.join(core, "core-helpers"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "gir-contract-metadata"), path.join(core, "gir-contract-metadata"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "gir-contract-sets"), path.join(core, "gir-contract-sets"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "gir-contract-content"), path.join(core, "gir-contract-content"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "contract-requirements"), path.join(core, "contract-requirements"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "request-parameters"), path.join(core, "request-parameters"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "response-contract"), path.join(core, "response-contract"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "response-denial"), path.join(core, "response-denial"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "nested-contract"), path.join(core, "nested-contract"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "contract-section-content"), path.join(core, "contract-section-content"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "access-secrets-contract"), path.join(core, "access-secrets-contract"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "module-access-scope"), path.join(core, "module-access-scope"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "contract-declaration"), path.join(core, "contract-declaration"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "contract-subblock-integrity"), path.join(core, "contract-subblock-integrity"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "type-assumption-integrity"), path.join(core, "type-assumption-integrity"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "record-enum-integrity"), path.join(core, "record-enum-integrity"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "api-declaration-integrity"), path.join(core, "api-declaration-integrity"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "policy-declaration-integrity"), path.join(core, "policy-declaration-integrity"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "diagnostic-emission-gate"), path.join(core, "diagnostic-emission-gate"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "direct-gir-provenance"), path.join(core, "direct-gir-provenance"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "immutable-binding-integrity"), path.join(core, "immutable-binding-integrity"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "verified-import-resolution"), path.join(core, "verified-import-resolution"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "plugin-capability-grants"), path.join(core, "plugin-capability-grants"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "method-call-abi"), path.join(core, "method-call-abi"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "post-opt-gir-validator"), path.join(core, "post-opt-gir-validator"), { recursive: true });
  fs.cpSync(path.resolve(ROOT, "..", "incremental-compile"), path.join(core, "incremental-compile"), { recursive: true });
  const build = path.join(dest, "wasm", "build-admission.mjs");
  const text = fs.readFileSync(build, "utf8");
  const legacy = ["..", "..", "..", "..", "..", ["packages", "ts"].join("-"), "galerina-core-compiler", "dist", "index.js"].join("/");
  assert.equal(text.split(legacy).length - 1, 1);
  fs.writeFileSync(build, text.replace(legacy, new URL(legacy, pathToFileURL(path.join(ROOT, "wasm", "build-admission.mjs"))).href));
  return dest;
}
after(() => {
  if (copyBase !== undefined) fs.rmSync(copyBase, { recursive: true, force: true });
});

async function importIsolated() {
  serial += 1;
  return import(pathToFileURL(path.join(isolatedRoot(), "host", "pipeline.mjs")).href + "?admission=" + serial);
}

async function integrityOracle(h, dir, quick = false) {
  await exercise(h, fixture(), 1, "intact");
  const files = [
    "wasm/" + NAME + ".wasm",
    "wasm/admission-manifest.json",
    "src/" + NAME + ".fungi",
    "wasm/" + NAME + ".wat",
    "wasm/compiler_autoprize_policy.wasm",
    "wasm/compiler_optargus_policy.wasm",
  ];
  for (const rel of files) {
    const file = path.join(dir, rel);
    const original = fs.readFileSync(file);
    const flipped = Buffer.from(original);
    flipped[flipped.length - 1] ^= 1;
    const variants = [flipped];
    if (!quick) {
      variants.push(original.subarray(0, original.length - 1), Buffer.concat([original, Buffer.from([0])]));
      if (rel.endsWith(".wasm")) variants.push(Buffer.concat([original, Buffer.from([0, 2, 1, 120])]));
    }
    try {
      for (const v of variants) {
        fs.writeFileSync(file, v);
        await exercise(h, fixture(), -1, "tampered " + rel);
      }
      if (!quick) {
        fs.unlinkSync(file);
        await exercise(h, fixture(), -1, "missing " + rel);
      }
      fs.writeFileSync(file, original);
      // Tampering during the final asynchronous authorization must also block release.
      const f = fixture();
      f.authorize = (c) => {
        if (c.phase === "release") fs.writeFileSync(file, flipped);
        return grant(c);
      };
      await exercise(h, f, -1, "late tamper " + rel);
    } finally {
      fs.writeFileSync(file, original);
    }
  }
  // Same-length changes that leave a valid WASM module must still fail the hash pin.
  {
    const file = path.join(dir, "wasm", NAME + ".wasm");
    const original = fs.readFileSync(file);
    const changed = Buffer.from(original);
    const memory = Buffer.from([5, 5, 1, 1, 2, 0x80, 0x10]);
    const index = changed.indexOf(memory);
    assert.ok(index >= 0);
    changed[index + 4] = 3;
    assert.equal(WebAssembly.validate(changed), true);
    try {
      fs.writeFileSync(file, changed);
      await exercise(h, fixture(), -1, "valid but unpinned WASM");
    } finally {
      fs.writeFileSync(file, original);
    }
  }
  // A semantically equivalent manifest with different bytes must fail its pin.
  {
    const file = path.join(dir, "wasm", "admission-manifest.json");
    const original = fs.readFileSync(file);
    try {
      fs.writeFileSync(file, Buffer.concat([original, Buffer.from(" ")]));
      await exercise(h, fixture(), -1, "manifest whitespace change");
    } finally {
      fs.writeFileSync(file, original);
    }
  }
  // A rewritten manifest must not make a rewritten WASM acceptable.
  const wf = path.join(dir, "wasm", NAME + ".wasm");
  const mf = path.join(dir, "wasm", "admission-manifest.json");
  const wo = fs.readFileSync(wf);
  const mo = fs.readFileSync(mf);
  try {
    const changed = Buffer.concat([wo, Buffer.from([0, 2, 1, 120])]);
    const manifest = JSON.parse(mo.toString("utf8"));
    manifest.artifacts["wasm/" + NAME + ".wasm"] = { bytes: changed.length, sha256: sha(changed) };
    fs.writeFileSync(wf, changed);
    fs.writeFileSync(mf, JSON.stringify(manifest));
    await exercise(h, fixture(), -1, "rewritten manifest");
  } finally {
    fs.writeFileSync(wf, wo);
    fs.writeFileSync(mf, mo);
  }
  await exercise(h, fixture(), 1, "restored");
}

async function hostOracle(h) {
  for (const action of ["benchmark", "claim"]) {
    const f = fixture(action);
    const challenges = [];
    f.authorize = async (c) => {
      challenges.push(c);
      return grant(c);
    };
    let calls = 0;
    const out = await h.runCompilerAdmission(CANDIDATE, f, (payload) => {
      calls += 1;
      assert.equal(payload.action, action);
      assert.equal(payload.source, CANDIDATE);
      assert.equal(sha(payload.wasm), ARTIFACT_HASH);
      assert.equal(payload.decision.verdict, 1);
      assert.equal(Object.isFrozen(payload), true);
      return 42;
    });
    assert.equal(out.verdict, 1, JSON.stringify(out));
    assert.equal(out.result, 42);
    assert.equal(calls, 1);
    assert.equal(Object.isFrozen(out), true);
    assert.deepEqual({ ...out.properties }, {
      sourceHash: SOURCE_HASH,
      artifactHash: ARTIFACT_HASH,
      girHash: out.properties.girHash,
      importCount: 0,
      artifactBytes: compiledCandidate.wasm.length,
      flowCount: 1,
      deterministicK3: 1,
    });
    assert.deepEqual(challenges.map((c) => c.phase), ["autoprize", "optargus", "release"]);
    assert.equal(new Set(challenges.map((c) => c.nonce)).size, 3);
    for (const c of challenges) {
      assert.equal(c.sourceHash, SOURCE_HASH);
      assert.equal(c.artifactHash, ARTIFACT_HASH);
      assert.equal(c.action, action);
      assert.equal(Object.isFrozen(c), true);
    }
  }

  for (const v of [-1, 0]) {
    const cases = [
      ["AutoPrize", (f) => { f.autoPrize.candidate.formal.proofK3 = v; }],
      ["OptArgus", (f) => { f.optArgus.candidate.model.audit.objectiveK3 = v; }],
      ["AutoPrize authorization", (f) => changeGrant(f, "autoprize", (g) => { g.authorizationK3 = v; })],
      ["OptArgus authorization", (f) => changeGrant(f, "optargus", (g) => { g.authorizationK3 = v; })],
      ["release authorization", (f) => changeGrant(f, "release", (g) => { g.authorizationK3 = v; })],
    ];
    for (const [label, edit] of cases) {
      const f = fixture();
      edit(f);
      await exercise(h, f, v, label + " " + v);
    }
  }

  const missing = [
    (f) => { delete f.autoPrize; },
    (f) => { delete f.optArgus; },
    (f) => { delete f.authorize; },
    (f) => { delete f.action; },
    (f) => { delete f.autoPrize.candidate; },
    (f) => { delete f.optArgus.candidate; },
    (f) => { delete f.optArgus.context; },
    (f) => { delete f.autoPrize.candidate.memory; },
    (f) => { delete f.autoPrize.sourceHash; },
    (f) => { delete f.autoPrize.artifactHash; },
    (f) => { delete f.optArgus.sourceHash; },
    (f) => { delete f.optArgus.artifactHash; },
    (f) => { f.authorize = () => undefined; },
  ];
  for (let i = 0; i < missing.length; i++) {
    const f = fixture();
    missing[i](f);
    await exercise(h, f, 0, "missing " + i);
    const d = fixture();
    missing[i](d);
    if (d.optArgus?.candidate) d.optArgus.candidate.model.audit.objectiveK3 = -1;
    else if (d.autoPrize?.candidate) d.autoPrize.candidate.formal.proofK3 = -1;
    else d.action = "deploy";
    await exercise(h, d, -1, "missing plus denial " + i);
  }

  for (const gate of ["autoPrize", "optArgus"]) {
    for (const field of ["sourceHash", "artifactHash"]) {
      const f = fixture();
      f[gate][field] = id("different");
      await exercise(h, f, -1, gate + " mismatched " + field);
    }
  }
  for (const field of ["witnessHash", "subjectHash"]) {
    const f = fixture();
    f.autoPrize.candidate.formal[field] = id("different formal");
    const out = await exercise(h, f, -1, "formal " + field);
    assert.equal(out.checks[field === "witnessHash" ? "sourceBinding" : "artifactBinding"], -1);
  }

  for (const phase of ["autoprize", "optargus", "release"]) {
    for (const field of ["sourceHash", "artifactHash"]) {
      const f = fixture();
      changeGrant(f, phase, (g) => { g[field] = id("wrong authorization"); });
      await exercise(h, f, -1, phase + " authorization " + field);
    }
    for (const field of ["nonce", "phase", "action"]) {
      const f = fixture();
      changeGrant(f, phase, (g) => { g[field] = "replayed"; });
      await exercise(h, f, -1, phase + " replay " + field);
    }
  }

  const epoch = fixture();
  changeGrant(epoch, "release", (g) => { g.autoPrizeEpoch = 8; });
  await exercise(h, epoch, -1, "epoch changed before release");

  const spoof = fixture();
  spoof.autoPrize.candidate.compiler.importCount = 1;
  await exercise(h, spoof, -1, "spoofed import count");

  const nondeterministic = fixture();
  nondeterministic.autoPrize.candidate.compiler.deterministicK3 = -1;
  await exercise(h, nondeterministic, -1, "denied determinism");

  await exercise(h, fixture(), -1, "different source", OTHER);
  await exercise(h, fixture(), -1, "parse failure", "@version 1\npure flow broken( -> \n");
  await exercise(h, fixture(), -1, "type failure", "@version 1\npure flow addOne(x: Int) -> Int { return true }\n");
  {
    const bad = "@version 1\npure flow addOne(x: Int) -> Int { return true }\n";
    const f = fixture();
    const hbad = sha(bad);
    f.autoPrize.sourceHash = hbad;
    f.optArgus.sourceHash = hbad;
    f.autoPrize.candidate.formal.witnessHash = hbad;
    const out = await exercise(h, f, -1, "type failure with matching source binding", bad);
    assert.equal(out.checks.compiler, -1);
  }
  for (const v of [-1, 0]) {
    const f = fixture();
    changeGrant(f, "release", (g) => { g.authorizationK3 = v; });
    const out = await exercise(h, f, v, "final authorization component");
    assert.equal(out.checks.authorization, v);
  }
  await exercise(h, fixture(), -1, "empty program", "@version 1\n");
  let missingCalls = 0;
  const missingSource = await h.runCompilerAdmission(undefined, fixture(), () => { missingCalls += 1; });
  assert.equal(missingSource.verdict, 0, "missing source");
  assert.equal(missingSource.executed, false);
  assert.equal(missingCalls, 0);
}

function changeGrant(f, phase, edit) {
  f.authorize = (c) => {
    const g = grant(c);
    if (c.phase === phase) edit(g);
    return g;
  };
}

async function hostileOracle(h) {
  const invalid = [
    ["caller wasm", (f) => { f.wasmBytes = compiledCandidate.wasm; }],
    ["caller wat", (f) => { f.watSource = compiledCandidate.wat.toString(); }],
    ["caller verdict", (f) => { f.verdict = 1; }],
    ["cached OptArgus authorization", (f) => { f.optArgus.context.authorizationK3 = 1; }],
    ["cached OptArgus epoch", (f) => { f.optArgus.context.currentEpoch = 5; }],
    ["static authorization", (f) => { f.authorize = 1; }],
    ["unknown action", (f) => { f.action = "deploy"; }],
    ["malformed hash", (f) => { f.autoPrize.sourceHash = "xyz"; }],
    ["nonfinite", (f) => { f.autoPrize.candidate.numerical.operations = Number.NaN; }],
    ["proxy", (f) => { f.autoPrize.candidate = new Proxy(f.autoPrize.candidate, {}); }],
    ["oversized evidence", (f) => { f.autoPrize.candidate.extra = "x".repeat(4097); }],
    ["authorization throws", (f) => { f.authorize = () => { throw new Error("unavailable"); }; }],
    ["authorization malformed", (f) => changeGrant(f, "release", (g) => { g.authorizationK3 = true; })],
    ["prototype key", (f) => { f.autoPrize.candidate = JSON.parse('{"__proto__":{"polluted":1}}'); }],
  ];
  for (const [label, edit] of invalid) {
    const f = fixture();
    edit(f);
    await exercise(h, f, -1, label);
  }
  let reads = 0;
  const getter = fixture();
  Object.defineProperty(getter.autoPrize, "sourceHash", { enumerable: true, get() { reads += 1; return SOURCE_HASH; } });
  await exercise(h, getter, -1, "getter");
  assert.equal(reads, 0);

  await exercise(h, fixture(), -1, "oversized source", " ".repeat(h.COMPILER_ADMISSION_LIMITS.sourceBytes + 1));
  await exercise(h, fixture(), -1, "non-string source", { toString() { throw new Error("must not coerce"); } });
  await exercise(h, fixture(), -1, "CRLF source", CANDIDATE.replaceAll("\n", "\r\n"));
  await exercise(h, undefined, 0, "missing request");
  await exercise(h, null, -1, "invalid request");

  const noCallback = await h.runCompilerAdmission(CANDIDATE, fixture());
  assert.equal(noCallback.verdict, 0);
  assert.equal(noCallback.executed, false);
  const badCallback = await h.runCompilerAdmission(CANDIDATE, fixture(), 1);
  assert.equal(badCallback.verdict, -1);
  assert.equal(badCallback.executed, false);
}

test("1. Admission artifacts are pinned, zero-import, and reproducible across two builds", async () => {
  assert.equal(wasmBytes.length, host.COMPILER_ADMISSION_WASM_PIN.bytes);
  assert.equal(sha(wasmBytes), host.COMPILER_ADMISSION_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(wasmBytes)).length, 0);
  const first = await compileSource(NAME, policy);
  const second = await compileSource(NAME, policy);
  assert.deepEqual(first.wasm, second.wasm);
  assert.deepEqual(first.wasm, wasmBytes);
  assert.deepEqual(first.wat, read("wasm/" + NAME + ".wat"));
  const manifest = await buildAdmission({ write: false });
  assert.equal(manifest.imports, 0);
  assert.deepEqual(first.exports, ["caEvidenceK3", "caAndK3", "caActionK3", "caImportsK3", "caCompilerK3", "caAdmissionK3"]);
  const pkg = JSON.parse(read("package.json").toString("utf8"));
  assert.equal(pkg.exports["./admission"], "./host/pipeline.mjs");
  assert.equal(pkg.scripts["build:admission-wasm"], "node wasm/build-admission.mjs --write");
  assert.equal(pkg.scripts["verify:admission-wasm"], "node wasm/build-admission.mjs");
  assert.equal(pkg.scripts["test:admission"], "node --test --test-concurrency=1 tests/compiler-admission.test.mjs");
});

test("2. Admission policy follows explicit-exit zero-trust control flow", () => {
  assert.equal((policy.match(/^pure flow /gm) || []).length, 6);
  assert.equal(/\b(elseif|elif|try|catch|throw|null|NaN)\b|else\s+if/i.test(policy), false);
  for (const line of policy.split("\n")) {
    const t = line.trim();
    if (t.startsWith("if ")) assert.match(t, /^if .+ \{ return .+ \}$/);
  }
  const matches = policy.match(/match [^{]+\{([^]*?)\n  \}/g) || [];
  assert.equal(matches.length, 2);
  for (const m of matches) assert.match(m, /_ => return -1\s*\}$/);
  wasmOracle(wasm);
});

test("3. Live pipeline admits valid candidates and preserves denial and unknown verdicts", async () => {
  await hostOracle(host);
});

test("4. Hostile, oversized and caller-supplied compiler properties are rejected", async () => {
  await hostileOracle(host);
});

test("5. Evidence is snapshotted, authorization is fresh, and callback errors are not retried", async () => {
  const f = fixture();
  let firstNonce;
  f.authorize = (c) => {
    if (firstNonce === undefined) firstNonce = c.nonce;
    f.autoPrize.candidate.formal.proofK3 = -1;
    return grant(c);
  };
  await exercise(host, f, 1, "snapshot before mutation");
  await exercise(host, f, -1, "next call sees mutated evidence");

  const revoked = fixture();
  let authorized = true;
  revoked.authorize = (c) => ({ ...grant(c), authorizationK3: authorized ? 1 : -1 });
  await exercise(host, revoked, 1, "first authorization");
  authorized = false;
  await exercise(host, revoked, -1, "revoked between calls");

  const replay = fixture();
  replay.authorize = (c) => ({ ...grant(c), nonce: firstNonce });
  await exercise(host, replay, -1, "previous call nonce");

  let calls = 0;
  await assert.rejects(host.runCompilerAdmission(CANDIDATE, fixture(), () => {
    calls += 1;
    throw new Error("callback failed");
  }), /callback failed/);
  assert.equal(calls, 1);

  const bench = fixture();
  delete bench.action;
  assert.equal((await host.runCompilerBenchmark(CANDIDATE, bench, () => "b")).action, "benchmark");
  assert.equal((await host.releaseCompilerClaim(CANDIDATE, bench, () => "c")).action, "claim");
  let wrong = 0;
  const mismatch = await host.releaseCompilerClaim(CANDIDATE, fixture("benchmark"), () => { wrong += 1; });
  assert.equal(mismatch.verdict, -1);
  assert.equal(wrong, 0);
});

test("6. Existing runCompilerPipeline compilation behavior is unchanged", async () => {
  const before = await host.runCompilerPipeline(CANDIDATE);
  await exercise(host, fixture(), 1, "admission");
  const afterRun = await host.runCompilerPipeline(CANDIDATE);
  for (const r of [before, afterRun]) {
    assert.equal(r.ok, true);
    assert.equal(r.target, "gir");
    assert.equal(r.sourceHash, SOURCE_HASH);
    assert.equal(r.wasm, null);
    assert.equal(r.wasmHash, null);
    assert.equal(r.stageMask, 127);
    assert.equal(r.pipelineVerdict, 1);
  }
  assert.equal(before.girHash, afterRun.girHash);
  const standalone = await host.runCompilerPipeline(CANDIDATE, { target: "wasm-standalone", wasmBytes: compiledCandidate.wasm });
  assert.equal(standalone.ok, true);
  assert.equal(standalone.wasmHash, ARTIFACT_HASH);
  const failed = await host.runCompilerPipeline("", { requireVersionHeader: true });
  assert.equal(failed.ok, false);
  assert.equal(failed.pipelineVerdict, -1);
  // The normal pipeline also refuses a returned value that does not match the declared return type.
  const legacy = await host.runCompilerPipeline("@version 1\npure flow addOne(x: Int) -> Int { return true }\n");
  assert.equal(legacy.ok, false);
  assert.equal(legacy.gir, null);
  assert.ok(legacy.diagnostics.some(d => d.code === "FUNGI-TYPE-008"));
});

test("7. Tampered or missing admission, AutoPrize and OptArgus artifacts block release", async () => {
  const dir = isolatedRoot();
  await integrityOracle(await importIsolated(), dir);
});

const POLICY_MUTANTS = [
  ["evidence-unknown-allows", "caEvidenceK3", "0 => return 0", "0 => return 1"],
  ["evidence-malformed-unknown", "caEvidenceK3", "_ => return -1", "_ => return 0"],
  ["conjunction-left-denial", "caAndK3", "if x == -1 { return -1 }", "if x == -1 { return 0 }"],
  ["conjunction-right-denial", "caAndK3", "if y == -1 { return -1 }", "if y == -1 { return 1 }"],
  ["conjunction-left-unknown", "caAndK3", "if x == 0 { return 0 }", "if x == 0 { return 1 }"],
  ["conjunction-right-unknown", "caAndK3", "if y == 0 { return 0 }", "if y == 0 { return -1 }"],
  ["imports-allowed", "caImportsK3", "if importCount == 0 { return 1 }", "if importCount >= 0 { return 1 }"],
  ["action-unknown-allows", "caActionK3", "0 => return 0", "0 => return 1"],
  ["compiler-pipeline", "caCompilerK3", "caAndK3(pipelineK3, targetK3)", "caAndK3(1, targetK3)"],
  ["compiler-artifact", "caCompilerK3", "caAndK3(stagesK3, artifactK3)", "caAndK3(stagesK3, 1)"],
  ["compiler-determinism", "caCompilerK3", "caAndK3(caImportsK3(importCount), deterministicK3)", "caAndK3(caImportsK3(importCount), 1)"],
  ["admission-compiler", "caAdmissionK3", "caAndK3(compilerK3, caAndK3(autoPrizeK3, optArgusK3))", "caAndK3(1, caAndK3(autoPrizeK3, optArgusK3))"],
  ["admission-autoprize", "caAdmissionK3", "caAndK3(autoPrizeK3, optArgusK3)", "caAndK3(1, optArgusK3)"],
  ["admission-optargus", "caAdmissionK3", "caAndK3(autoPrizeK3, optArgusK3)", "caAndK3(autoPrizeK3, 1)"],
  ["admission-source", "caAdmissionK3", "caAndK3(sourceBindingK3, artifactBindingK3)", "caAndK3(1, artifactBindingK3)"],
  ["admission-artifact", "caAdmissionK3", "caAndK3(sourceBindingK3, artifactBindingK3)", "caAndK3(sourceBindingK3, 1)"],
  ["admission-authorization", "caAdmissionK3", "caAndK3(authorizationK3, integrityK3)", "caAndK3(1, integrityK3)"],
  ["admission-integrity", "caAdmissionK3", "caAndK3(authorizationK3, integrityK3)", "caAndK3(authorizationK3, 1)"],
  ["admission-input", "caAdmissionK3", "caAndK3(inputK3, caActionK3(action))", "caAndK3(1, caActionK3(action))"],
];

function mutateFlow(src, name, find, edit) {
  const start = src.indexOf("pure flow " + name + "(");
  assert.ok(start >= 0, "missing flow " + name);
  const next = src.indexOf("\npure flow ", start + 1);
  const end = next < 0 ? src.length : next;
  const body = src.slice(start, end);
  assert.equal(body.split(find).length - 1, 1, name + " mutation anchor: " + find);
  return src.slice(0, start) + body.replace(find, () => edit) + src.slice(end);
}

test("8. Targeted admission .fungi mutants recompiled to WASM are all killed", async (t) => {
  let killed = 0;
  const failures = [];
  for (const [name, flow, find, edit] of POLICY_MUTANTS) {
    try {
      const built = await compileSource(NAME, mutateFlow(policy, flow, find, edit));
      const mod = new WebAssembly.Module(built.wasm);
      assert.equal(WebAssembly.Module.imports(mod).length, 0, name);
      assert.notDeepEqual(built.wasm, wasmBytes, name);
      let detected = false;
      try {
        wasmOracle(new WebAssembly.Instance(mod).exports);
      } catch (err) {
        if (err && err.code === "ERR_ASSERTION") detected = true;
        else throw err;
      }
      assert.equal(detected, true, name + " survived");
      killed += 1;
    } catch (err) {
      failures.push(name + ": " + String(err && err.message).slice(0, 300));
    }
  }
  assert.deepEqual(failures, []);
  assert.equal(killed, POLICY_MUTANTS.length);
  t.diagnostic("policy mutants killed: " + killed + "/" + POLICY_MUTANTS.length);
});

const HOST_MUTANTS = [
  ["callback-bypass", "if (decision.verdict !== 1) {\n    return Object.freeze({ ...decision, executed: false });", "if (false) {\n    return Object.freeze({ ...decision, executed: false });", "host"],
  ["callback-twice", "const result = await callback(payload);", "await callback(payload);\n  const result = await callback(payload);", "host"],
  ["ignore-wasm-hash", 'if (admSha(wasm) !== COMPILER_ADMISSION_WASM_PIN.sha256) throw new Error("admission: WASM integrity mismatch");', "", "integrity"],
  ["ignore-manifest", 'if (admSha(manifestBytes) !== ADM_MANIFEST_SHA256) throw new Error("admission: manifest integrity mismatch");', "", "integrity"],
  ["ignore-policy-source", 'if (bytes.length !== pin.bytes || admSha(bytes) !== pin.sha256) throw new Error("admission: source integrity mismatch");', "", "integrity"],
  ["integrity-failure-unknown", 'return admBlocked(-1, "HOST_INTEGRITY");', 'return admBlocked(0, "HOST_INTEGRITY");', "integrity"],
  ["ignore-hash-mismatch", "if (actual !== claimed) return -1;", "if (false) return -1;", "host"],
  ["ignore-final-authorization", "for (const auth of [authAp, authOa, authFinal]) {", "for (const auth of [authAp, authOa]) {", "host"],
  ["ignore-nonce", "state = admMeet(state, freshness(v.nonce, challenge.nonce));", "", "host"],
  ["ignore-autoprize", "const autoPrizeK3 = admMeet(admMeet(autoPrize.verdict, finalAp.verdict), admExplicitDenial(ap.candidate));", "const autoPrizeK3 = 1;", "host"],
  ["ignore-optargus", "const optArgusK3 = admMeet(admMeet(optArgus.verdict, finalOa.verdict), admMeet(admExplicitDenial(oa.candidate), admExplicitDenial(oa.context)));", "const optArgusK3 = 1;", "host"],
  ["ignore-compiler-error", 'return { state: -1, reason: "COMPILER_ERROR" };', 'return { state: 0, reason: "COMPILER_ERROR" };', "host"],
  ["unknown-becomes-deny", "if (a === 0 || b === 0) return 0;", "if (a === 0 || b === 0) return -1;", "host"],
  ["ignore-derived-properties", "input = admMeet(input, prepared.state);", "input = admMeet(input, 1);", "host"],
  ["accept-extra-request-fields", 'if (typeof k !== "string" || !keys.includes(k)) state = -1;', 'if (false) state = -1;', "hostile"],
  ["ignore-source-bound", "source.length > COMPILER_ADMISSION_LIMITS.sourceBytes ||\n      Buffer.byteLength(source, \"utf8\") > COMPILER_ADMISSION_LIMITS.sourceBytes ||", "false ||", "source-bound"],
  ["ignore-explicit-denial", "const optArgusK3 = admMeet(admMeet(optArgus.verdict, finalOa.verdict), admMeet(admExplicitDenial(oa.candidate), admExplicitDenial(oa.context)));", "const optArgusK3 = admMeet(optArgus.verdict, finalOa.verdict);", "host"],
  ["ignore-epoch-change", "authorization = admMeet(authorization, admEpochConsistency(authAp, authFinal));", "", "epoch"],
];

test("9. Targeted host bypass mutants in pipeline.mjs are all killed", async (t) => {
  const dir = isolatedRoot();
  const file = path.join(dir, "host", "pipeline.mjs");
  const original = read("host/pipeline.mjs").toString("utf8");
  let killed = 0;
  const failures = [];
  try {
    for (const [name, find, edit, kind] of HOST_MUTANTS) {
      try {
        assert.equal(original.split(find).length - 1, 1, name + " mutation anchor");
        fs.writeFileSync(file, original.replace(find, () => edit), "utf8");
        const h = await importIsolated();
        let detected = false;
        try {
          if (kind === "integrity") await integrityOracle(h, dir, true);
          else if (kind === "hostile") await hostileOracle(h);
          else if (kind === "source-bound") {
            const out = await exercise(h, fixture(), -1, "source bound", CANDIDATE + "//" + "x".repeat(65536));
            assert.equal(out.checks.input, -1);
          } else if (kind === "epoch") {
            const f = fixture();
            f.autoPrize.candidate.formal.expiresEpoch = 9;
            changeGrant(f, "release", (g) => { g.optArgusEpoch = 6; });
            const out = await exercise(h, f, -1, "epoch");
            assert.equal(out.checks.authorization, -1);
          } else await hostOracle(h);
        } catch (err) {
          if (err && err.code === "ERR_ASSERTION") detected = true;
          else throw err;
        }
        assert.equal(detected, true, name + " survived");
        killed += 1;
      } catch (err) {
        failures.push(name + ": " + String(err && err.message).slice(0, 300));
      }
    }
  } finally {
    fs.writeFileSync(file, original, "utf8");
  }
  assert.deepEqual(failures, []);
  assert.equal(killed, HOST_MUTANTS.length);
  t.diagnostic("host mutants killed: " + killed + "/" + HOST_MUTANTS.length);
});
