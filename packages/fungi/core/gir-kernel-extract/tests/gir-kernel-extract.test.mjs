import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  checkGirKernelExtract, verifyGirKernelExtractCertificate, executeGirKernelExtract,
  lowerGirKernelToWgsl, GIR_KERNEL_EXTRACT_WASM_PIN,
} from "../host/index.mjs";
import { solveGirKernelExtract } from "../host/solver.mjs";
import { verifyStructure } from "../host/verify.mjs";
import { buildGirKernelExtract } from "../wasm/build-wasm.mjs";
import { compileSource } from "../../core-compiler/host/pipeline.mjs";
import { compilePure } from "../../mutation-testing/wasm/build-passive-mutation.mjs";
import { verifyWgslBackendCertificate } from "../../wgsl-backend/host/index.mjs";
import { runPassiveMutations, formatPassiveReport } from "../../mutation-testing/host/passive-runner.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "src", "gir_kernel_extract.fungi.mutations.json"), "utf8"));
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const authorize = () => 1;

function flow(name, params, body, { qualifier = "pure", extra = "" } = {}) {
  return qualifier + " flow " + name + "(" + params + ") -> Int\n" +
    "contract {\n  intent { \"Compute a value.\" }\n  effects {}\n" + extra + "}\n{\n" + body + "\n}\n";
}
const moduleOf = (...flows) => "@version 1\n\n" + flows.join("\n");
const single = (body, params = "left: Int", options = {}) => moduleOf(flow("kernel", params, body, options));
const problem = (source = single("  return left"), extra = {}) => ({
  source, flow: "kernel", length: 3, storage: "transient", publicData: 1,
  generation: 7, currentGeneration: 7, byteBudget: 81920, ...extra,
});
const run = (p = problem(), extra = {}) => checkGirKernelExtract({ problem: p, authorize, ...extra });
function certificateOf(r) {
  assert.ok(r.report, JSON.stringify(r));
  const { advisory, ...certificate } = structuredClone(r.report);
  assert.equal(advisory, 1);
  return certificate;
}
async function certificate(p = problem()) {
  return certificateOf(await run(p));
}
const verify = (p, c, extra = {}) => verifyGirKernelExtractCertificate({ problem: p, certificate: c, authorize, ...extra });
async function execute(p, inputs) {
  const c = await certificate(p);
  return executeGirKernelExtract({ problem: p, certificate: c, inputs, authorize });
}
function refused(r, verdict, reason) {
  assert.equal(r.exit, -1, JSON.stringify(r).slice(0, 1500));
  assert.notEqual(r.verdict, 1);
  if (verdict !== undefined) assert.equal(r.verdict, verdict, JSON.stringify(r).slice(0, 1500));
  if (reason !== undefined) assert.equal(r.reason, reason, JSON.stringify(r).slice(0, 1500));
  assert.equal(r.runtimeGuard, "retain");
  assert.equal(Object.hasOwn(r, "report"), false);
}
function accepted(r, reason = "kernel-extracted") {
  assert.equal(r.verdict, 1, JSON.stringify(r).slice(0, 1500));
  assert.equal(r.exit, 1);
  assert.equal(r.reason, reason);
  assert.equal(r.runtimeGuard, "retain");
}
const routing = () => ({
  estCpuUs: 10000, estGpuTotalUs: 1000, hasSimd: 1, hasGpuShader: 1,
  gpuTempC: 50, gpuSlowdownTempC: 90, gpuPowerW: 60, gpuBoardLimitW: 160,
  gpuUtilPct: 30, gpuThrottleFlags: 0, cpuTempC: 50, telemetryAgeMs: 10, gpuPresent: 1,
});

const helpers = [
  flow("meetK3", "left: Int, right: Int", "  if left <= right { return left }\n  return right"),
  flow("joinK3", "left: Int, right: Int", "  if left >= right { return left }\n  return right"),
  flow("negateK3", "value: Int", "  match value {\n    0 => return 0\n    1 => return -1\n    _ => return 1\n  }"),
];
const k3Source = moduleOf(...helpers, flow("kernel", "left: Int, right: Int",
  "  let both: Int = meetK3(left, right)\n  let either: Int = joinK3(left, right)\n  let inverse: Int = negateK3(both)\n  return meetK3(either, inverse)"));

test("WASM is deterministic, valid, pinned and has zero imports", async () => {
  const a = await buildGirKernelExtract();
  const b = await buildGirKernelExtract();
  assert.deepEqual(a, b);
  const bytes = fs.readFileSync(path.join(root, "wasm", "gir_kernel_extract.wasm"));
  assert.equal(WebAssembly.validate(bytes), true);
  assert.equal(bytes.length, GIR_KERNEL_EXTRACT_WASM_PIN.bytes);
  assert.equal(sha256(bytes), GIR_KERNEL_EXTRACT_WASM_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
});

test("policy agrees with reference assertions", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "gir_kernel_extract.wasm"));
  const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.ok(catalogue.targets[0].tests.length <= 256);
  for (const t of catalogue.targets[0].tests) assert.equal(ex[t.flow](...t.args), t.expected, JSON.stringify(t));
});

test("straight-line integer flow is extracted from the compiler and bound to its source and GIR", async () => {
  const p = problem(single("  let total: Int = left + right\n  let difference: Int = total - 3\n  return -(difference * 2)", "left: Int, right: Int"));
  const r = await run(p);
  accepted(r);
  assert.equal(r.report.kernel.schema, "fungi.gir.v2");
  assert.equal(r.report.kernel.tag, "lockstep-pure");
  assert.equal(r.report.kernel.inputCount, 2);
  assert.equal(r.report.kernel.totalBytes, 36);
  assert.equal(r.report.sourceSha256, sha256(p.source));
  assert.match(r.report.girSha256, /^sha256:[0-9a-f]{64}$/);
  assert.deepEqual(r.report.dependencies, ["kernel"]);
  assert.equal(Object.isFrozen(r.report), true);
  assert.equal(Object.isFrozen(r.report.kernel.code), true);
  accepted(await verify(p, certificateOf(r)));
  const executed = await execute(p, [[1, 2, -4], [4, 5, 6]]);
  accepted(executed, "kernel-executed");
  assert.deepEqual(executed.report.values, [-4, -8, 2]);
});

test("extracted kernels agree with compiler-produced WASM", async () => {
  const sources = [
    single("  if left < -10 { return -10 }\n  if left > 10 { return 10 }\n  return left * 3"),
    single("  if left == 0 {\n    return 7\n  } else {\n    return 6\n  }"),
    single("  match left {\n    0 => return 4\n    2 => {\n      return 8\n    }\n    _ => return 9\n  }"),
    moduleOf(flow("inner", "value: Int", "  if value < 0 { return -1 }\n  return value"),
      flow("outer", "value: Int", "  return inner(value)"),
      flow("kernel", "left: Int", "  return outer(left)")),
  ];
  const inputs = [-12, -1, 0, 2, 10, 11];
  for (const source of sources) {
    const compiled = await compilePure(source, "reference.fungi");
    const ex = new WebAssembly.Instance(compiled.module, {}).exports;
    const expected = inputs.map(v => ex.kernel(v));
    const r = await execute(problem(source, { length: inputs.length }), [inputs]);
    accepted(r, "kernel-executed");
    assert.deepEqual(r.report.values, expected);
  }
});

test("local bindings inside branches are preserved during extraction", async () => {
  const p = problem(single("  if left == 0 {\n    let first: Int = 7\n    return first\n  } else {\n    let second: Int = 6\n    return second\n  }"));
  const r = await execute(p, [[0, 1, -1]]);
  accepted(r, "kernel-executed");
  assert.deepEqual(r.report.values, [7, 6, 6]);
});

test("branching kernels retain scalar execution and do not evaluate untaken branches", async () => {
  const p = problem(single("  if left == 0 {\n    return 5\n  } else {\n    return left * 2147483647\n  }"));
  const r = await run(p);
  assert.equal(r.verdict, 0);
  assert.equal(r.exit, -1);
  assert.equal(r.reason, "scalar-retained");
  assert.equal(r.report.kernel.tag, "scalar");
  const ok = await execute(p, [[0, 1, -1]]);
  accepted(ok, "kernel-executed");
  assert.deepEqual(ok.report.values, [5, 2147483647, -2147483647]);
  refused(await execute(p, [[0, 2, 1]]), -1, "arithmetic-overflow");
});

test("runtime guards deny overflow and preserve signed 32-bit boundaries", async () => {
  for (const [expression, values] of [
    ["left + 1", [2147483647, 0, 0]],
    ["left - 1", [-2147483648, 0, 0]],
    ["left * 2", [1073741824, 0, 0]],
    ["-left", [-2147483648, 0, 0]],
  ]) {
    refused(await execute(problem(single("  return " + expression)), [values]), -1, "arithmetic-overflow");
  }
  const r = await execute(problem(single("  if left == -2147483648 { return -2147483648 }\n  return 2147483647")),
    [[-2147483648, 0, 2147483647]]);
  accepted(r, "kernel-executed");
  assert.deepEqual(r.report.values, [-2147483648, 2147483647, 2147483647]);
});

test("privacy contract recorded in GIR is denied and remains checked through AST inspection", async () => {
  const secret = single("  return left", "left: Int", { extra: "  privacy { secret }\n" });
  const compiled = await compileSource(secret, { requireVersionHeader: true, governanceMode: "production" });
  assert.equal(compiled.ok, true);
  assert.equal(compiled.gir.flows[0].contract.hasPrivacy, true);
  const contract = compiled.ast.children[0].children.find(c => c.kind === "contractDecl");
  assert.ok(contract.children.some(c => c.kind === "identifier" && c.value === "privacy:block"));
  refused(await run(problem(secret)), -1, "flow-ineligible");

  const called = moduleOf(
    flow("hidden", "value: Int", "  return value", { extra: "  privacy { secret }\n" }),
    flow("kernel", "left: Int", "  return hidden(left)"),
  );
  refused(await run(problem(called)), -1, "flow-ineligible");

  const publicCertificate = await certificate(problem());
  refused(await verify(problem(secret), publicCertificate), -1, "flow-ineligible");

  for (const extra of ["  audit { secret }\n", "  sensitivity { secret }\n"]) {
    refused(await run(problem(single("  return left", "left: Int", { extra }))), -1);
  }
});

test("nonpure, protected and unsupported flows release no kernel", async () => {
  refused(await run(problem(single("  return left", "left: Int", { qualifier: "secure" }))), -1, "flow-ineligible");
  refused(await run(problem(single("  let hidden: protected Int = left\n  return hidden"))), -1);
  refused(await run(problem(moduleOf(
    flow("hidden", "value: Int", "  let stored: protected Int = value\n  return stored"),
    flow("kernel", "left: Int", "  return hidden(left)"),
  ))), -1);
  refused(await run(problem(single("  return left / 2"))), 0, "unsupported-expression");
  refused(await run(problem(single("  if left < 0 && left > -5 { return 1 }\n  return left"))), 0, "unsupported-expression");
  refused(await run(problem(single("  return 0x10"))), 0, "unsupported-expression");
  refused(await run(problem(single("  return left", "left: Bool"))));
  refused(await run(problem(single("  return left\n  return 2"))), -1);
  refused(await run(problem(single("  let left: Int = 2\n  return left"))), -1);
  refused(await run(problem(single("  return kernel(left)"))), -1);
  refused(await run(problem(single("  return left"), { flow: "absent" })), 0, "flow-unavailable");
  refused(await run(problem("pure flow broken")), -1, "compiler-refused");
});

test("caller cannot override compiler-derived evidence", async () => {
  for (const field of ["purity", "uniform", "bounded", "effectCount"]) {
    refused(await run({ ...problem(), [field]: 1 }), -1, "invalid-input");
  }
});

test("custody, generation, layout and budget checks fail closed", async () => {
  refused(await run(problem(undefined, { storage: "stored" })), -1, "custody-or-generation-refused");
  refused(await run(problem(undefined, { publicData: -1 })), -1, "custody-or-generation-refused");
  refused(await run(problem(undefined, { publicData: 0 })), 0, "custody-or-generation-refused");
  refused(await run(problem(undefined, { currentGeneration: 8 })), -1, "custody-or-generation-refused");
  for (const length of [0, 2097153, -1, 1.5, -0]) refused(await run(problem(undefined, { length })), -1, "invalid-problem");
  accepted(await run(problem(undefined, { length: 2097152, byteBudget: 16777216 })));
  const small = await run(problem(undefined, { byteBudget: 23 }));
  assert.equal(small.verdict, 0);
  assert.equal(small.reason, "buffer-budget");
  assert.equal(small.report.kernel.tag, "scalar");
  accepted(await run(problem(undefined, { byteBudget: 24 })));
  for (const source of ["", "\ufeff" + single("  return left"), single("  return left").replaceAll("\n", "\r\n"),
    "x".repeat(65537), "\ud800"]) {
    refused(await run(problem(source)), -1, "invalid-source");
  }
});

test("forged certificates and changed requests are denied", async () => {
  const p = problem(single("  return left + 1"));
  const original = await certificate(p);
  const changes = [
    c => { c.binding = "0".repeat(64); },
    c => { c.sourceSha256 = "0".repeat(64); },
    c => { c.girSha256 = "sha256:" + "0".repeat(64); },
    c => { c.flow = "other"; },
    c => { c.runtimeGuard = "remove"; },
    c => { c.dependencies = ["kernel", "other"]; },
    c => { c.kernel.tag = "scalar"; },
    c => { c.kernel.schema = "fungi.gir.v1"; },
    c => { c.kernel.totalBytes += 4; },
    c => { c.kernel.length = 2; },
    c => { c.kernel.code[1][0] = 4; },
    c => { c.kernel.code[0][1] = 2; },
    c => { c.kernel.code.pop(); },
    c => { c.kernel.code.push([15, 0, 0, 0]); },
    c => { c.kernel.k3 = { compatible: 1, nodes: [], result: 0 }; },
    c => { c.kernel.extra = 1; },
  ];
  for (const change of changes) {
    const c = structuredClone(original);
    change(c);
    refused(await verify(p, c), -1);
  }
  refused(await verify({ ...p, source: single("  return left + 2") }, original), -1, "binding-mismatch");
  refused(await verify({ ...p, generation: 8, currentGeneration: 8 }, original), -1, "binding-mismatch");
  refused(await verify(p, undefined), 0, "invalid-input");
  refused(await run(p, {
    solve: (context, captured, binding) => {
      const c = solveGirKernelExtract(context, captured, binding);
      c.kernel.code[0][1] = 99;
      return c;
    },
  }), -1, "extraction-mismatch");
});

test("structural verifier rejects backward jumps, uninitialized registers and type errors", () => {
  const bytes = fs.readFileSync(path.join(root, "wasm", "gir_kernel_extract.wasm"));
  const policy = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  assert.equal(verifyStructure(policy, [[15, 0, 0, 0]], 1), 0);
  const invalid = [
    [[1, 1, 0, 0], [14, 1, 0, 0], [15, 0, 0, 0]],
    [[1, 0, 0, 0], [11, 0, 1, 0], [13, 2, 4, 0], [1, 5, 0, 0], [15, 4, 0, 0]],
    [[11, 0, 0, 0], [15, 1, 0, 0]],
    [[13, 0, 1, 0], [15, 0, 0, 0]],
    [[15, 0, 0, 0], [15, 0, 0, 0]],
    [[1, 0, 0, 0]],
    [[16, 0, 0, 0], [15, 1, 0, 0]],
    [[99, 0, 0, 0]],
  ];
  for (const code of invalid) assert.throws(() => verifyStructure(policy, code, 1));
});

test("execution rejects malformed inputs and captures data before asynchronous work", async () => {
  const p = problem();
  const c = await certificate(p);
  for (const inputs of [[[1, 2]], [[1, 2, 3], [1, 2, 3]], [[1, 2, 2147483648]], [[1, 2, -0]], [[1, 2, "3"]], [new Array(3)]]) {
    refused(await executeGirKernelExtract({ problem: p, certificate: c, inputs, authorize }), -1, "invalid-inputs");
  }
  refused(await executeGirKernelExtract({ problem: p, certificate: c, inputs: undefined, authorize }), 0);
  const inputs = [[1, 2, 3]];
  const pending = executeGirKernelExtract({ problem: p, certificate: c, inputs, authorize });
  inputs[0][0] = 99;
  p.source = single("  return 0");
  c.kernel.code[0][1] = 99;
  const r = await pending;
  accepted(r, "kernel-executed");
  assert.deepEqual(r.report.values, [1, 2, 3]);

  let accessed = false;
  const accessor = problem();
  Object.defineProperty(accessor, "source", { enumerable: true, get() { accessed = true; return single("  return left"); } });
  refused(await run(accessor), -1);
  assert.equal(accessed, false);
  refused(await run(new Proxy(problem(), {})), -1);
});

test("recognized K3 kernels lower through the WGSL backend with derived evidence", async () => {
  const p = problem(k3Source, { length: 1048576, byteBudget: 41943040 });
  const c = await certificate(p);
  assert.equal(c.kernel.tag, "lockstep-pure");
  assert.deepEqual(c.kernel.k3, { compatible: 1, nodes: [[1, 0, 1], [2, 0, 1], [3, 2, 0], [1, 3, 4]], result: 5 });
  const actions = [];
  const r = await lowerGirKernelToWgsl({
    problem: p, certificate: c, routing: routing(),
    authorize: action => { actions.push(action); return 1; },
  });
  accepted(r, "kernel-wgsl-verified");
  assert.equal(r.report.inputDomain, "k3");
  assert.equal(r.report.problem.purity, 1);
  assert.equal(r.report.problem.effectCount, 0);
  assert.ok(actions.includes("gir-kernel-extract-wgsl"));
  assert.equal(verifyWgslBackendCertificate({
    problem: r.report.problem, certificate: r.report.certificate, authorize,
  }).verdict, 1);

  const values = await execute(problem(k3Source), [[1, 0, -1], [-1, 1, 1]]);
  accepted(values, "kernel-executed");
  assert.deepEqual(values.report.values, [1, 0, 1]);

  const forged = structuredClone(c);
  forged.kernel.k3.nodes[0][0] = 2;
  refused(await verify(p, forged), -1, "k3-mismatch");

  refused(await lowerGirKernelToWgsl({ problem: p, certificate: c, routing: { ...routing(), gpuTempC: 90 }, authorize }), 0, "wgsl-cpu-retained");
  refused(await lowerGirKernelToWgsl({
    problem: p, certificate: c, routing: routing(),
    authorize: action => action === "gir-kernel-extract-wgsl" ? -1 : 1,
  }), -1);

  const arithmetic = problem(single("  return left + 1"));
  refused(await lowerGirKernelToWgsl({
    problem: arithmetic, certificate: await certificate(arithmetic), routing: routing(), authorize,
  }), 0, "wgsl-kernel-unsupported");

  const direct = problem(moduleOf(helpers[0]), { flow: "meetK3", length: 1048576, byteBudget: 41943040 });
  accepted(await lowerGirKernelToWgsl({
    problem: direct, certificate: await certificate(direct), routing: routing(), authorize,
  }), "kernel-wgsl-verified");
});

test("authorization is fresh and cancellation withholds every result", async () => {
  const actions = [];
  accepted(await run(problem(), { authorize: action => { actions.push(action); return 1; } }));
  assert.deepEqual(actions, ["gir-kernel-extract-start", "gir-kernel-extract-release"]);
  for (const verdict of [0, -1, 2, undefined]) {
    const expected = verdict === 0 || verdict === undefined ? 0 : -1;
    refused(await run(problem(), { authorize: () => verdict }), expected, "request-refused");
    refused(await run(problem(), {
      authorize: action => action === "gir-kernel-extract-release" ? verdict : 1,
    }), expected, "release-refused");
  }
  refused(await run(problem(), { authorize: () => { throw new Error("unavailable"); } }), 0, "request-refused");
  const controller = new AbortController();
  controller.abort();
  refused(await run(problem(), { signal: controller.signal }), -1, "request-refused");
  const during = new AbortController();
  refused(await run(problem(), {
    signal: during.signal,
    authorize: action => { if (action === "gir-kernel-extract-release") during.abort(); return 1; },
  }), -1, "release-refused");
  refused(await run(problem(), { signal: {} }), -1);
});

test("tampered policy and arithmetic artifacts are refused", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-gir-kernel-extract-"));
  const links = [];
  try {
    const core = path.resolve(root, "..");
    for (const name of ["gir-kernel-extract", "guard-proof"]) {
      fs.cpSync(path.join(core, name), path.join(dir, name), { recursive: true });
    }
    // Reuse compiler dependencies without duplicating their trees.
    for (const name of ["core-compiler", "wgsl-backend", "gir-contract-content", "gir-contract-metadata", "gir-contract-sets", "request-parameters", "response-contract", "response-denial", "nested-contract", "contract-section-content", "access-secrets-contract", "module-access-scope", "contract-declaration", "contract-subblock-integrity", "type-assumption-integrity", "record-enum-integrity", "api-declaration-integrity", "policy-declaration-integrity", "diagnostic-emission-gate", "direct-gir-provenance", "immutable-binding-integrity", "verified-import-resolution", "plugin-capability-grants", "method-call-abi", "post-opt-gir-validator", "incremental-compile"]) {
      const link = path.join(dir, name);
      fs.symlinkSync(path.join(core, name), link, process.platform === "win32" ? "junction" : "dir");
      links.push(link);
    }
    const copy = await import(pathToFileURL(path.join(dir, "gir-kernel-extract", "host", "index.mjs")).href);
    accepted(await copy.checkGirKernelExtract({ problem: problem(), authorize }));
    const artifacts = [
      "gir-kernel-extract/src/gir_kernel_extract.fungi",
      "gir-kernel-extract/wasm/gir_kernel_extract.wat",
      "gir-kernel-extract/wasm/gir_kernel_extract.wasm",
      "guard-proof/src/guard_proof.fungi",
      "guard-proof/wasm/guard_proof.wat",
      "guard-proof/wasm/guard_proof.wasm",
    ];
    for (const name of artifacts) {
      const file = path.join(dir, name);
      const original = fs.readFileSync(file);
      fs.writeFileSync(file, Buffer.concat([original, Buffer.from([0])]));
      refused(await copy.checkGirKernelExtract({ problem: problem(), authorize }), 0, "operation-unresolved");
      fs.writeFileSync(file, original);
    }
    const file = path.join(dir, "gir-kernel-extract", "wasm", "gir_kernel_extract.wasm");
    refused(await copy.checkGirKernelExtract({
      problem: problem(),
      authorize: action => {
        if (action === "gir-kernel-extract-release") fs.appendFileSync(file, Buffer.from([0]));
        return 1;
      },
    }), 0, "operation-unresolved");
  } finally {
    for (const link of links) fs.unlinkSync(link);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("command line extracts a kernel and refuses invalid input", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-gir-kernel-extract-cli-"));
  try {
    const file = path.join(dir, "problem.json");
    const cli = (...args) => spawnSync(process.execPath, [path.join(root, "host", "cli.mjs"), ...args], { encoding: "utf8", timeout: 15000 });
    fs.writeFileSync(file, JSON.stringify(problem()));
    const ok = cli(file);
    assert.equal(ok.status, 0, ok.stderr);
    accepted(JSON.parse(ok.stdout));
    fs.writeFileSync(file, JSON.stringify(problem(undefined, { byteBudget: 0 })));
    const unknown = cli(file);
    assert.equal(unknown.status, 1);
    assert.equal(JSON.parse(unknown.stdout).exit, -1);
    assert.equal(cli().status, 2);
    assert.equal(cli(file, "--extra").status, 2);
    fs.writeFileSync(file, '{"flow":"a","flow":"b"}');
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
    configName: "gir_kernel_extract.fungi.mutations.json",
  });
  assert.equal(r.verdict, 1, formatPassiveReport(r));
  assert.equal(r.behavioral.total, 67);
  assert.equal(r.behavioral.killed, 67);
  assert.equal(r.behavioral.survived, 0);
  assert.equal(r.behavioral.unresolved, 0);
  assert.equal(r.equivalent.total, 1);
  assert.equal(r.equivalent.consistent, 1);
  assert.equal(r.integrity.sourcesUnchanged, true);
  assert.equal(r.integrity.temporaryDirectoriesRemoved, true);
});
