import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { emitGIR, emitVerifiedUnoptimizedGIR } from "../../core-compiler/host/gir.mjs";
import { compileSource, checkSource } from "../../core-compiler/host/pipeline.mjs";
import { buildEffectSummaries, deriveProgramEffects, loadDirectGirProvenancePolicy } from "../host/index.mjs";

const flow = (kind, name, body, declared = "") => [
  kind + " " + name + "(left: Int) -> Int",
  "contract {",
  '  intent { "Compute a value." }',
  "  effects { " + declared + " }",
  "}",
  "{",
  body,
  "}",
].join("\n");
const program = (...flows) => ["@version 1", ...flows, ""].join("\n");
const parse = text => parseProgram(text, "effects.fungi", { requireVersionHeader: true });
const wasmBytes = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]);
const options = { file: "effects.fungi", requireVersionHeader: true, target: "wasm-standalone", wasmBytes };

async function refused(text, code) {
  const p = parse(text);
  for (const [ast, flows, opts] of [
    [p.ast, p.flows, {}],
    [p.ast, p.flows, { skipChecks: true, verified: true, effectOk: true }],
    [structuredClone(p.ast), structuredClone(p.flows), { source: text, file: "effects.fungi", requireVersionHeader: true }],
  ]) {
    let result;
    assert.throws(() => { result = emitGIR(ast, flows, [], opts); }, error => {
      assert.equal(error.diagnosticGate, true, text + "\n" + error.message);
      assert.ok(error.diagnostics.some(d => d.code === code && d.severity === "error"), text + "\n" + JSON.stringify(error.diagnostics, (_, v) => typeof v === "bigint" ? String(v) : v));
      return true;
    }, text);
    assert.equal(result, undefined);
  }
  for (const compile of [compileSource, checkSource]) {
    const c = await compile(text, options);
    assert.equal(c.ok, false, text);
    assert.equal(c.gir, null, text);
    assert.equal(c.girHash, null, text);
    assert.equal(c.wasm, null, text);
    assert.ok(c.diagnostics.some(d => d.code === code && d.severity === "error"), text + "\n" + JSON.stringify(c.diagnostics, (_, v) => typeof v === "bigint" ? String(v) : v));
  }
}

async function accepted(text) {
  const p = parse(text);
  const direct = emitVerifiedUnoptimizedGIR(p.ast, p.flows, []);
  assert.ok(direct.gir, text);
  const c = await compileSource(text, options);
  assert.equal(c.ok, true, text + "\n" + JSON.stringify(c.diagnostics, (_, v) => typeof v === "bigint" ? String(v) : v));
  assert.ok(c.gir);
  assert.ok(c.wasm);
  return { direct: direct.gir, pipeline: c };
}
const effectsOf = (gir, name) => gir.flows.find(f => f.name === name).effects;

test("pure flows refuse direct, aliased and transitive side effects", async () => {
  const calls = [
    "print(left)", "console.log(left)", "AuditLog.write(left)", "OrdersDB.insert(left)",
    "Database.insert(left)", "http.get(left)", "fs.readText(left)", "Secrets.get(left)",
    "Clock.now()", "Random.bytes(left)", "Crypto.decrypt(left)",
  ];
  for (const call of calls) {
    await refused(program(flow("pure flow", "kernel", call + "\nreturn left")), "FUNGI-EFFECT-003");
  }
  await refused(program(flow("pure flow", "kernel", "let output = print\nlet again = output\nagain(left)\nreturn left")), "FUNGI-EFFECT-003");
  await refused(program(flow("pure flow", "kernel", "let output = AuditLog\noutput.write(left)\nreturn left")), "FUNGI-EFFECT-003");
  await refused(program(
    flow("pure flow", "outer", "return middle(left)"),
    flow("pure flow", "middle", "return inner(left)"),
    flow("pure flow", "inner", "print(left)\nreturn left"),
  ), "FUNGI-EFFECT-003");
  await refused(program(
    flow("pure flow", "outer", "return helper(left)"),
    flow("guarded flow", "helper", "return left", "database.read"),
  ), "FUNGI-EFFECT-003");
  await refused(program(flow("pure flow", "kernel", "return left", "database.read")), "FUNGI-EFFECT-003");
});

test("recursive and mutually recursive flows terminate and retain transitive effects", async () => {
  const pure = program(
    flow("pure flow", "first", "if left == 0 { return 0 }\nreturn second(left - 1)"),
    flow("pure flow", "second", "return first(left)"),
  );
  const ok = await accepted(pure);
  assert.deepEqual(effectsOf(ok.direct, "first").observed, []);

  const impure = program(
    flow("pure flow", "first", "if left == 0 { return 0 }\nreturn second(left - 1)"),
    flow("pure flow", "second", "print(left)\nreturn first(left)"),
  );
  await refused(impure, "FUNGI-EFFECT-003");

  const declared = program(
    flow("secure flow", "first", "if left == 0 { return 0 }\nreturn second(left - 1)", "audit.write"),
    flow("secure flow", "second", "AuditLog.write(left)\nreturn first(left)", "audit.write"),
  );
  const result = await accepted(declared);
  assert.deepEqual(effectsOf(result.direct, "first").observed, ["audit.write"]);
  assert.deepEqual(effectsOf(result.pipeline.gir, "second").observed, ["audit.write"]);

  let chain = [];
  for (let i = 0; i < 200; i++) {
    chain.push(flow("pure flow", "chain" + i, i === 199 ? "print(left)\nreturn left" : "return chain" + (i + 1) + "(left)"));
  }
  const p = parse(program(...chain));
  const derived = deriveProgramEffects(p.ast, p.flows);
  assert.deepEqual(derived.observed.chain0, ["log.write"]);
  assert.equal(derived.diagnostics.length, 200);
});

test("compute blocks refuse side effects and allow pure computation and inference", async () => {
  const compute = body => "compute target cpu {\n" + body + "\n}\nreturn left";
  await refused(program(flow("secure flow", "kernel", compute("print(left)"))), "FUNGI-COMPUTE-009");
  await refused(program(flow("secure flow", "kernel", compute("let value = readFile(left)"), "storage.read")), "FUNGI-COMPUTE-009");
  await refused(program(
    flow("secure flow", "kernel", compute("let value = helper(left)"), "clock.read"),
    flow("secure flow", "helper", "let now = Clock.now()\nreturn left", "clock.read"),
  ), "FUNGI-COMPUTE-009");
  await accepted(program(flow("pure flow", "kernel", compute("let value = left + 1"))));
  await accepted(program(flow("secure flow", "kernel", compute("let value = Model.run(left)"), "ai.inference")));
  await accepted(program(flow("secure flow", "kernel", "print(left)\n" + compute("let value = left + 1"))));
});

test("observed effects come from calls and valid effectful flows remain accepted", async () => {
  const unused = await accepted(program(flow("secure flow", "kernel", "return left", "database.read")));
  assert.deepEqual(effectsOf(unused.direct, "kernel"), { declared: ["database.read"], observed: [], status: "compliant" });
  assert.deepEqual(effectsOf(unused.pipeline.gir, "kernel").observed, []);
  assert.deepEqual(unused.pipeline.effects[0].observedEffects, []);

  const cases = [
    ["print(left)", "", ["log.write"]],
    ["AuditLog.write(left)", "allow audit", ["audit.write"]],
    ["http.get(left)", "network", ["network.outbound"]],
    ["Database.insert(left)", "database.write", ["database.write"]],
    ["Database.query(left)", "database.read", ["database.read"]],
    ["PatientsDB.find(left)", "database.read pii.read", ["database.read", "pii.read"]],
  ];
  for (const [call, declared, expected] of cases) {
    const r = await accepted(program(flow("secure flow", "kernel", "let value = " + call + "\nreturn left", declared)));
    assert.deepEqual(effectsOf(r.direct, "kernel").observed, expected, call);
    assert.deepEqual(effectsOf(r.pipeline.gir, "kernel").observed, expected, call);
    assert.equal(effectsOf(r.direct, "kernel").status, "compliant", call);
    assert.equal(effectsOf(r.pipeline.gir, "kernel").status, "compliant", call);
  }

  await refused(program(flow("flow", "kernel", "AuditLog.write(left)\nreturn left")), "FUNGI-EFFECT-001");
  await refused(program(flow("secure flow", "kernel", "let value = PatientsDB.find(left)\nreturn left", "database.read phi.read")), "FUNGI-EFFECT-001");
  await refused(program(
    flow("secure flow", "outer", "return inner(left)"),
    flow("secure flow", "inner", "AuditLog.write(left)\nreturn left", "audit.write"),
  ), "FUNGI-EFFECT-001");

  const local = await accepted(program(
    flow("pure flow", "print", "return left"),
    flow("pure flow", "kernel", "return print(left)"),
  ));
  assert.deepEqual(effectsOf(local.direct, "kernel").observed, []);

  const p = parse(program(flow("pure flow", "kernel", "return left")));
  assert.deepEqual(buildEffectSummaries(p.flows)[0].observedEffects, []);
  assert.throws(() => emitGIR(p.ast, p.flows, [{ flowName: "kernel", observedEffects: ["audit.write"] }]), { code: "FUNGI-GIR-EFFECT" });
});

test("the documented patient example declares personal data access explicitly", async () => {
  const file = new URL("../../../../../examples/healthcare/getPatient.fungi", import.meta.url);
  const text = fs.readFileSync(file, "utf8");
  const p = parseProgram(text, "getPatient.fungi", { requireVersionHeader: false });
  const r = emitVerifiedUnoptimizedGIR(p.ast, p.flows, []);
  assert.deepEqual(effectsOf(r.gir, "getPatient").observed, ["database.read", "pii.read", "audit.write"]);
  const c = await compileSource(text, { file: "getPatient.fungi", requireVersionHeader: false });
  assert.equal(c.ok, true, JSON.stringify(c.diagnostics, (_, v) => typeof v === "bigint" ? String(v) : v));
});

test("derived effect policy releases only a verified result", () => {
  const policy = loadDirectGirProvenancePolicy();
  for (const value of [-2147483648, -1, 0, 1, 2, 7, 2147483647]) {
    assert.equal(policy.dpDerivedEffectsK3(value), value === 1 ? 1 : value === 0 ? 0 : -1);
    assert.equal(policy.dpExitK3(policy.dpDerivedEffectsK3(value)), value === 1 ? 1 : -1);
  }
});
