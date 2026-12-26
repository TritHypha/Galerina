import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  AUTOPRIZE_EXPERIMENTS_WASM_PIN, EXPERIMENTS, DEFAULT_CONFIGURATION,
  checkRoundingWitness, checkExperimentIsolation, checkMatrixOutput,
  evaluateExperimentEvidence, runAutoPrizeExperiments,
} from "../host/index.mjs";
import { buildAutoPrizeExperiments } from "../wasm/build-wasm.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "autoprize_experiments.fungi.mutations.json"), "utf8"));
const allow = () => 1;
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");

function retained(r) {
  assert.equal(r.selectedDefault, "baseline");
  assert.equal(r.defaultChanged, false);
  assert.equal(r.fullPromotion, 0);
  assert.equal(r.exit, r.verdict === 1 ? 1 : -1);
}

function fixture() {
  const session = "synthetic-session";
  const evidence = {};
  for (const e of EXPERIMENTS) {
    const entry = { initialStage: e.name + ":initial", confirmationStage: e.name + ":confirmation", initial: [], confirmation: [] };
    for (const phase of ["initial", "confirmation"]) {
      for (let index = 0; index < 16; index++) {
        const stage = entry[phase + "Stage"];
        entry[phase].push({
          session, stage, experiment: e.name, index, setting: Math.floor(index / 2) % 4,
          baselineId: stage + ":" + index + ":a",
          candidateId: stage + ":" + index + ":b",
          order: index % 2 === 0 ? 1 : 2,
          control: { ...e.control }, candidate: { ...e.candidate },
          baselineElapsed: 10000, candidateElapsed: 9000,
          baselineCpu: 100, candidateCpu: 90,
          baselineAccuracy: 1, candidateAccuracy: 1,
        });
      }
    }
    evidence[e.name] = entry;
  }
  return { authorize: allow, session, evidence };
}

function evaluate(change) {
  const f = fixture();
  change(f);
  const r = evaluateExperimentEvidence(f);
  retained(r);
  return r;
}

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildAutoPrizeExperiments();
  const b = await buildAutoPrizeExperiments();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "autoprize_experiments.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, AUTOPRIZE_EXPERIMENTS_WASM_PIN.bytes);
  assert.equal(sha256(bytes), AUTOPRIZE_EXPERIMENTS_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with independent reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "autoprize_experiments.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.equal(catalogue.targets[0].tests.length, 256);
  for (const t of catalogue.targets[0].tests) {
    assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
  }
});

test("fixed-point Winograd witness agrees with binary32 across additional inputs", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "autoprize_experiments.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  const f = Math.fround, scale = 16777216;
  for (let n = 0; n <= 200; n++) {
    const v = Math.floor(n * scale / 200);
    const z = v / scale;
    const s1 = f(z + 1), s2 = f(s1 - 1), s3 = f(1 - z), s4 = f(1 - s2);
    const p5 = f(s1 * -2), p6 = f(s2 * 3), p7 = f(s3 * 2);
    const u2 = f(1 + p6), u3 = f(u2 + p7);
    const expected = [0, f(f(u2 + s4) + p5), f(u3 - 4), f(u3 + p5)];
    const direct = [0, 0, z - 1, 1 - z];
    for (let i = 0; i < 4; i++) {
      assert.equal(ex.aeWinogradWitness(v, i), expected[i] * scale || 0);
      assert.equal(ex.aeDirectWitness(v, i), direct[i] * scale || 0);
    }
  }
});

test("rounding witness distinguishes Winograd from direct multiplication", () => {
  const r = checkRoundingWitness({ authorize: allow });
  retained(r);
  assert.equal(r.verdict, 1);
  assert.equal(Object.isFrozen(r), true);
  assert.deepEqual(r.cases[0].direct, [0, 0, 0, 0]);
  assert.deepEqual(r.cases[0].winograd, [0, 0, 0, 0]);
  assert.equal(r.cases[0].maxError, 0);
  assert.deepEqual(r.cases[1].direct, [0, 0, -1 + 2 ** -24, 1 - 2 ** -24]);
  assert.deepEqual(r.cases[1].winograd, [0, 0, -1, 1]);
  assert.equal(r.cases[1].maxError, 2 ** -24);
});

test("changed, nonfinite and missing witness outputs are refused", () => {
  const good = [[0, 0, 0, 0], [0, 0, -1, 1]];
  assert.equal(checkRoundingWitness({ authorize: allow, outputs: good }).verdict, 1);
  for (const bad of [0, 1, NaN, Infinity, -Infinity, "1", null]) {
    const outputs = structuredClone(good);
    outputs[1][2] = bad;
    const r = checkRoundingWitness({ authorize: allow, outputs });
    assert.equal(r.verdict, -1);
    assert.equal(Object.hasOwn(r, "cases"), false);
    retained(r);
  }
  const missing = structuredClone(good);
  missing[1][2] = undefined;
  assert.equal(checkRoundingWitness({ authorize: allow, outputs: missing }).verdict, 0);
  assert.equal(checkRoundingWitness({ authorize: allow, outputs: undefined }).verdict, 0);
  missing[0][0] = NaN;
  assert.equal(checkRoundingWitness({ authorize: allow, outputs: missing }).verdict, -1);
  assert.equal(checkRoundingWitness({ authorize: allow, outputs: [[0, 0, 0, 0]] }).verdict, -1);
});

test("matrix checks reject corruption and nonfinite output", () => {
  assert.equal(checkMatrixOutput([1, 0, -1], [1, 0, -1]).verdict, 1);
  assert.equal(checkMatrixOutput([0.002], [0]).verdict, 1);
  assert.equal(checkMatrixOutput([0.002001], [0]).verdict, -1);
  assert.equal(checkMatrixOutput([1, 1, -1], [1, 0, -1]).verdict, -1);
  assert.equal(checkMatrixOutput([NaN], [0]).verdict, -1);
  assert.equal(checkMatrixOutput([Infinity], [0]).verdict, -1);
  assert.equal(checkMatrixOutput([1], [1, 2]).verdict, -1);
  assert.equal(checkMatrixOutput(undefined, [0]).verdict, 0);
  assert.equal(checkMatrixOutput([undefined], [0]).verdict, 0);
});

test("each experiment changes exactly its declared factor", () => {
  assert.deepEqual(EXPERIMENTS.map(e => e.name), ["layout", "alignment", "scratch-padding", "prefetch"]);
  for (const e of EXPERIMENTS) {
    assert.equal(checkExperimentIsolation(e.factor, e.control, e.candidate).verdict, 1);
    assert.equal(checkExperimentIsolation(e.factor, e.control, e.control).verdict, -1);
    const combined = { ...e.candidate, padding: e.candidate.padding === 0 ? 16 : 0, prefetch: e.candidate.prefetch === 0 ? 1 : 0 };
    assert.equal(checkExperimentIsolation(e.factor, e.control, combined).verdict, -1);
  }
  assert.equal(checkExperimentIsolation(0, EXPERIMENTS[0].control, EXPERIMENTS[0].candidate).verdict, 0);
  assert.equal(checkExperimentIsolation(1, undefined, EXPERIMENTS[0].candidate).verdict, 0);
  assert.deepEqual(DEFAULT_CONFIGURATION, { layout: 0, offset: 0, padding: 0, prefetch: 0 });
});

test("complete synthetic evidence permits review only and retains the default", () => {
  const r = evaluateExperimentEvidence(fixture());
  retained(r);
  assert.equal(r.verdict, 1);
  assert.equal(r.diagnosticOnly, true);
  assert.equal(r.experiments.length, 4);
  assert.equal(Object.isFrozen(r.experiments[0].initial), true);
});

test("every experiment and confirmation stage is required", () => {
  for (const e of EXPERIMENTS) {
    assert.equal(evaluate(f => { delete f.evidence[e.name]; }).verdict, 0);
    assert.equal(evaluate(f => { f.evidence[e.name].confirmation.pop(); }).verdict, -1);
    assert.equal(evaluate(f => { f.evidence[e.name].confirmation.splice(-2); }).verdict, 0);
    assert.equal(evaluate(f => { f.evidence[e.name].initial[0].candidateAccuracy = -1; }).verdict, -1);
  }
});

test("replayed, foreign, reordered and combined measurements are denied", () => {
  assert.equal(evaluate(f => {
    f.evidence.layout.confirmation[0].baselineId = f.evidence.layout.initial[0].baselineId;
  }).verdict, -1);
  assert.equal(evaluate(f => {
    f.evidence.prefetch.initial[0].candidateId = f.evidence.alignment.initial[0].candidateId;
  }).verdict, -1);
  assert.equal(evaluate(f => { f.evidence.layout.initial[0].session = "old-session"; }).verdict, -1);
  assert.equal(evaluate(f => { f.evidence.layout.confirmation[0].stage = "layout:initial"; }).verdict, -1);
  assert.equal(evaluate(f => { f.evidence.layout.initial[0].order = 2; }).verdict, -1);
  assert.equal(evaluate(f => { f.evidence.layout.initial[0].candidate.padding = 16; }).verdict, -1);
  assert.equal(evaluate(f => { f.evidence.layout.initial[0].setting = 3; }).verdict, -1);
});

test("insufficient gains on either clock or too few winning settings withhold", () => {
  assert.equal(evaluate(f => {
    for (const p of f.evidence.layout.initial) p.candidateElapsed = 10000;
  }).verdict, 0);
  assert.equal(evaluate(f => {
    for (const p of f.evidence.alignment.confirmation) p.candidateCpu = 100;
  }).verdict, 0);
  assert.equal(evaluate(f => {
    for (const p of f.evidence.prefetch.initial) {
      if (p.setting < 2) p.candidateCpu = 100;
    }
  }).verdict, 0);
  assert.equal(evaluate(f => { f.evidence.layout.initial[0].baselineCpu = 0; }).verdict, 0);
  assert.equal(evaluate(f => { f.evidence.layout.initial[0].baselineElapsed = -1; }).verdict, -1);
  assert.equal(evaluate(f => {
    f.evidence.layout.initial[0].baselineCpu = 0;
    f.evidence.prefetch.confirmation[0].candidateAccuracy = -1;
  }).verdict, -1);
});

test("authorization is fresh and refusal prevents release", () => {
  for (const value of [0, -1, -128, 2, undefined, true]) {
    const r = runAutoPrizeExperiments({ authorize: () => value, repetitions: 1 });
    retained(r);
    assert.equal(r.verdict, value === 0 || value === undefined ? 0 : -1);
    assert.equal(Object.hasOwn(r, "evidence"), false);
  }
  const calls = [];
  const r = runAutoPrizeExperiments({
    authorize: action => { calls.push(action); return action === "experiment:alignment" ? -1 : 1; },
    repetitions: 1,
  });
  assert.equal(r.verdict, -1);
  assert.deepEqual(calls, ["start-experiments", "experiment:layout", "experiment:alignment"]);
  assert.equal(Object.hasOwn(r, "evidence"), false);

  const final = fixture();
  final.authorize = action => action === "release-experiment-review" ? 0 : 1;
  const refused = evaluateExperimentEvidence(final);
  assert.equal(refused.verdict, 0);
  assert.equal(Object.hasOwn(refused, "experiments"), false);
  assert.equal(checkRoundingWitness({ authorize: () => { throw new Error("unavailable"); } }).verdict, 0);
  assert.equal(runAutoPrizeExperiments(undefined).verdict, 0);
});

test("malformed host inputs and accessors are rejected without invoking getters", () => {
  let reads = 0;
  const accessor = { get authorize() { reads++; return allow; } };
  assert.equal(runAutoPrizeExperiments(accessor).verdict, -1);
  assert.equal(reads, 0);
  assert.equal(runAutoPrizeExperiments(new Proxy({ authorize: allow }, {})).verdict, -1);
  assert.equal(runAutoPrizeExperiments(JSON.parse('{"__proto__":{"authorize":1}}')).verdict, -1);
  assert.equal(runAutoPrizeExperiments({ authorize: allow, extra: 1 }).verdict, -1);
  assert.equal(runAutoPrizeExperiments({ authorize: allow, repetitions: 0 }).verdict, -1);
  assert.equal(runAutoPrizeExperiments({ authorize: allow, repetitions: 201 }).verdict, -1);
  assert.equal(evaluate(f => { f.evidence.layout.initial[0].baselineElapsed = NaN; }).verdict, -1);
});

test("live experiments run fresh balanced pairs for all four factors", () => {
  const first = runAutoPrizeExperiments({ authorize: allow, repetitions: 1 });
  const second = runAutoPrizeExperiments({ authorize: allow, repetitions: 1 });
  retained(first); retained(second);
  assert.equal(first.reason, "experiment-review");
  assert.equal(second.reason, "experiment-review");
  assert.notEqual(first.session, second.session);
  const ids = new Set();
  for (const r of [first, second]) {
    assert.equal(r.experiments.length, 4);
    for (const e of r.experiments) {
      for (const phase of ["initial", "confirmation"]) {
        const s = e[phase];
        assert.equal(s.pairs, 16);
        assert.equal(s.forward, 8);
        assert.equal(s.reverse, 8);
        assert.equal(s.accuracyFailures, 0);
        for (const p of r.evidence[e.name][phase]) {
          assert.equal(p.baselineAccuracy, 1);
          assert.equal(p.candidateAccuracy, 1);
          ids.add(p.baselineId); ids.add(p.candidateId);
        }
      }
    }
  }
  assert.equal(ids.size, 512);
  assert.notEqual(first.verdict, -1);
  const replay = evaluateExperimentEvidence({ authorize: allow, session: second.session, evidence: structuredClone(first.evidence) });
  assert.equal(replay.verdict, -1);
});

test("tampered artifacts are refused on the next operation", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-autoprize-experiments-"));
  try {
    for (const name of [
      "host/index.mjs", "src/autoprize_experiments.fungi", "wasm/autoprize_experiments.wat",
      "wasm/autoprize_experiments.wasm", "wasm/build-manifest.json",
    ]) {
      fs.mkdirSync(path.dirname(path.join(temp, name)), { recursive: true });
      fs.copyFileSync(path.join(root, name), path.join(temp, name));
    }
    fs.writeFileSync(path.join(temp, "package.json"), '{"type":"module"}\n');
    const copy = await import(pathToFileURL(path.join(temp, "host", "index.mjs")).href);
    assert.equal(copy.checkRoundingWitness({ authorize: allow }).verdict, 1);
    for (const name of [
      "src/autoprize_experiments.fungi", "wasm/autoprize_experiments.wat",
      "wasm/autoprize_experiments.wasm", "wasm/build-manifest.json",
    ]) {
      const file = path.join(temp, name);
      const original = fs.readFileSync(file);
      const changed = Buffer.from(original);
      changed[changed.length - 1] ^= 1;
      fs.writeFileSync(file, changed);
      const r = copy.checkRoundingWitness({ authorize: allow });
      assert.equal(r.verdict, -1);
      assert.equal(r.reason, "host-integrity-or-execution");
      retained(r);
      fs.writeFileSync(file, original);
    }
    assert.equal(copy.checkRoundingWitness({ authorize: allow }).verdict, 1);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

test("passive mutation runner kills every targeted behavioural mutant", async () => {
  const r = await runPassiveMutations({
    root: path.join(root, "src"),
    configName: "autoprize_experiments.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 59);
  assert.equal(r.behavioral.killed, 59);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
