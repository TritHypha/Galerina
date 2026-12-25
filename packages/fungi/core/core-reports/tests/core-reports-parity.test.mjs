import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungi from "../host/index.mjs";
import * as legacy from "../../../../../archive-ts-packages/galerina-core-reports/dist/index.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");
const HOST_DIR = path.resolve(HERE, "..", "host");
const TS = "2026-01-01T00:00:00Z";

// Capture either the value or the error a call produced (sync or async), so
// thrown edge cases are compared as well as returned values.
async function outcome(fn) {
  try {
    const value = await fn();
    return { ok: true, value };
  } catch (error) {
    return { ok: false, name: error?.name, message: error?.message };
  }
}

let comparisons = 0;
async function same(label, fCall, lCall) {
  const a = await outcome(fCall);
  const b = await outcome(lCall);
  assert.deepEqual(a, b, label);
  if (a.ok && b.ok) {
    assert.equal(JSON.stringify(a.value ?? null), JSON.stringify(b.value ?? null), "json:" + label);
    if (a.value !== null && typeof a.value === "object") {
      assert.equal(Object.isFrozen(a.value), Object.isFrozen(b.value), "frozen:" + label);
    }
  }
  comparisons += 1;
  return b;
}

test("core-reports WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.core-reports.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), [
    "reports_audit_admission",
    "reports_contract_admission",
    "reports_numeric_policy",
    "reports_status_policy",
    "reports_token_validators",
    "reports_vocab_and_redaction",
  ]);
  const wasmExports = Object.values(manifest.modules).reduce((n, list) => n + list.length, 0);
  assert.equal(wasmExports, 307);
  const pureFlows = Object.values(manifest.modules).reduce((n, list) => n + list.filter((e) => !e.startsWith("__fungi_")).length, 0);
  assert.equal(pureFlows, 303);
  for (const name of Object.keys(manifest.modules)) {
    const mod = new WebAssembly.Module(fs.readFileSync(path.join(WASM_DIR, name + ".wasm")));
    assert.equal(WebAssembly.Module.imports(mod).length, 0, name + " imports");
  }
});

test("core-reports host exports exactly the legacy public API (plus wasmModules)", () => {
  const fk = Object.keys(fungi).filter((k) => k !== "wasmModules").sort();
  assert.deepEqual(fk, Object.keys(legacy).sort());
  assert.equal(fk.length, 127);
  for (const key of fk) {
    assert.equal(typeof fungi[key], typeof legacy[key], key);
    if (typeof legacy[key] !== "function") {
      assert.deepEqual(fungi[key], legacy[key], key);
      assert.equal(JSON.stringify(fungi[key]), JSON.stringify(legacy[key]), key);
    }
  }
  assert.deepEqual(Object.keys(fungi.wasmModules).sort(), ["auditAdmission", "contractAdmission", "numericPolicy", "statusPolicy", "tokenValidators", "vocabAndRedaction"]);
});

test("core-reports WASM K3 fail-closed verdicts", () => {
  const { statusPolicy: s, auditAdmission: a, contractAdmission: c } = fungi.wasmModules;
  for (const mod of [s, a, c]) {
    assert.equal(mod.isBinaryFlag(0), 1);
    assert.equal(mod.isBinaryFlag(1), 1);
    for (const bad of [2, -1, 7, 2147483647, -2147483648]) assert.equal(mod.isBinaryFlag(bad), 0);
  }
  assert.equal(s.reportStatusCode(1, 1, 1), 4);
  assert.equal(s.reportStatusCode(0, 1, 1), 3);
  assert.equal(s.reportStatusCode(0, 0, 1), 2);
  assert.equal(s.reportStatusCode(0, 0, 0), 1);
  assert.equal(s.reportStatusCode(2, 0, 0), 0);
  assert.equal(s.reportStatusCode(0, -1, 0), 0);
  assert.equal(s.blankTextVerdictK3(1), 1);
  assert.equal(s.blankTextVerdictK3(0), -1);
  assert.equal(s.blankTextVerdictK3(3), 0);
  assert.equal(s.kindMismatchVerdictK3(1), 1);
  assert.equal(s.kindMismatchVerdictK3(0), -1);
  assert.equal(s.kindMismatchVerdictK3(-2), 0);
  assert.equal(s.storageUnknownVerdictK3(1), 1);
  assert.equal(s.storageUnknownVerdictK3(0), -1);
  assert.equal(s.storageUnknownVerdictK3(9), 0);
  assert.equal(s.consoleModeCode(1), 1);
  assert.equal(s.consoleModeCode(0), 2);
  assert.equal(s.consoleModeCode(5), 0);
  assert.equal(s.consoleLevelAdmissionK3(1, 1), 1);
  assert.equal(s.consoleLevelAdmissionK3(1, 0), -1);
  assert.equal(s.consoleLevelAdmissionK3(0, 1), -1);
  assert.equal(s.consoleLevelAdmissionK3(1, 2), 0);
  assert.equal(s.digestCountVerdictK3(1, 1), 1);
  assert.equal(s.digestCountVerdictK3(1, 0), -1);
  assert.equal(s.digestCountVerdictK3(0, 1), -1);
  assert.equal(s.digestCountVerdictK3(4, 1), 0);
  assert.equal(s.routeAuthVerdictK3(1, 1), 1);
  assert.equal(s.routeAuthVerdictK3(0, 1), -1);
  assert.equal(s.routeAuthVerdictK3(1, 0), -1);
  assert.equal(s.routeAuthVerdictK3(1, 8), 0);

  assert.equal(a.recordShapeVerdictK3(1), 1);
  assert.equal(a.recordShapeVerdictK3(0), -1);
  assert.equal(a.recordShapeVerdictK3(2), 0);
  assert.equal(a.closedSetVerdictK3(1, 1), 1);
  assert.equal(a.closedSetVerdictK3(1, 0), -1);
  assert.equal(a.closedSetVerdictK3(0, 1), -1);
  assert.equal(a.closedSetVerdictK3(1, 3), 0);
  assert.equal(a.scalarValidityVerdictK3(1), 1);
  assert.equal(a.scalarValidityVerdictK3(0), -1);
  assert.equal(a.scalarValidityVerdictK3(-1), 0);
  assert.equal(a.optionalFieldCode(0, 0), 0);
  assert.equal(a.optionalFieldCode(1, 1), 1);
  assert.equal(a.optionalFieldCode(1, 0), -1);
  assert.equal(a.optionalFieldCode(1, 6), 2);
  assert.equal(a.secretMaterialVerdictK3(1), 1);
  assert.equal(a.secretMaterialVerdictK3(0), -1);
  assert.equal(a.secretMaterialVerdictK3(2), 0);
  assert.equal(a.auditSafetyVerdictK3(0), 1);
  assert.equal(a.auditSafetyVerdictK3(1), -1);
  assert.equal(a.auditSafetyVerdictK3(4), 0);
  assert.equal(a.problemFreeVerdictK3(0), 1);
  assert.equal(a.problemFreeVerdictK3(1), -1);
  assert.equal(a.problemFreeVerdictK3(2), 0);
  assert.equal(a.auditPathVerdictK3(1, 1, 0), 1);
  assert.equal(a.auditPathVerdictK3(0, 1, 0), -1);
  assert.equal(a.auditPathVerdictK3(1, 0, 0), -1);
  assert.equal(a.auditPathVerdictK3(1, 1, 1), -1);
  assert.equal(a.auditPathVerdictK3(1, 1, 2), 0);
  assert.equal(a.duplicateIdentityVerdictK3(1), 1);
  assert.equal(a.duplicateIdentityVerdictK3(0), -1);
  assert.equal(a.duplicateIdentityVerdictK3(3), 0);
  assert.equal(a.effectAllowedConsistencyK3(1, 0, 0), 1);
  assert.equal(a.effectAllowedConsistencyK3(1, 1, 0), -1);
  assert.equal(a.effectAllowedConsistencyK3(1, 0, 1), -1);
  assert.equal(a.effectAllowedConsistencyK3(0, 0, 0), -1);
  assert.equal(a.effectAllowedConsistencyK3(1, 0, 2), 0);
  assert.equal(a.effectTransitiveConsistencyK3(1, 0), 1);
  assert.equal(a.effectTransitiveConsistencyK3(1, 1), -1);
  assert.equal(a.effectTransitiveConsistencyK3(0, 0), -1);
  assert.equal(a.effectTransitiveConsistencyK3(5, 0), 0);
  assert.equal(a.proofVerifiedVerdictK3(1, 1, 1), 1);
  assert.equal(a.proofVerifiedVerdictK3(0, 1, 1), -1);
  assert.equal(a.proofVerifiedVerdictK3(1, 0, 1), -1);
  assert.equal(a.proofVerifiedVerdictK3(1, 1, 0), -1);
  assert.equal(a.proofVerifiedVerdictK3(1, 1, 2), 0);
  assert.equal(a.proofReportVerifiedK3(1, 1), 1);
  assert.equal(a.proofReportVerifiedK3(1, 0), -1);
  assert.equal(a.proofReportVerifiedK3(0, 1), -1);
  assert.equal(a.proofReportVerifiedK3(2, 1), 0);
  assert.equal(a.proofReportAppendUnverifiedK3(0, 1), 1);
  assert.equal(a.proofReportAppendUnverifiedK3(1, 1), -1);
  assert.equal(a.proofReportAppendUnverifiedK3(0, 0), -1);
  assert.equal(a.proofReportAppendUnverifiedK3(0, 3), 0);
  assert.equal(a.reportCompleteVerdictK3(0, 0), 1);
  assert.equal(a.reportCompleteVerdictK3(1, 0), -1);
  assert.equal(a.reportCompleteVerdictK3(0, 1), -1);
  assert.equal(a.reportCompleteVerdictK3(0, 2), 0);

  assert.equal(c.specialistV1ExecutableK3(1, 1), 1);
  assert.equal(c.specialistV1ExecutableK3(0, 1), -1);
  assert.equal(c.specialistV1ExecutableK3(1, 0), -1);
  assert.equal(c.specialistV1ExecutableK3(1, 2), 0);
  assert.equal(c.nonCpuAvailableClaimK3(1, 0), 1);
  assert.equal(c.nonCpuAvailableClaimK3(1, 1), -1);
  assert.equal(c.nonCpuAvailableClaimK3(0, 0), -1);
  assert.equal(c.nonCpuAvailableClaimK3(1, 4), 0);
  assert.equal(c.acceleratorAdmittedK3(1, 1), 1);
  assert.equal(c.acceleratorAdmittedK3(0, 1), -1);
  assert.equal(c.acceleratorAdmittedK3(1, 0), -1);
  assert.equal(c.acceleratorAdmittedK3(3, 1), 0);
  assert.equal(c.nonCpuAdmittedClaimK3(1, 0), 1);
  assert.equal(c.nonCpuAdmittedClaimK3(1, 1), -1);
  assert.equal(c.nonCpuAdmittedClaimK3(0, 0), -1);
  assert.equal(c.nonCpuAdmittedClaimK3(2, 0), 0);
  assert.equal(c.fallbackNoneFromCpuK3(1, 1), 1);
  assert.equal(c.fallbackNoneFromCpuK3(1, 0), -1);
  assert.equal(c.fallbackNoneFromCpuK3(0, 1), -1);
  assert.equal(c.fallbackNoneFromCpuK3(1, 9), 0);
  assert.equal(c.sensitivityAllowedK3(0, 4), 1);
  assert.equal(c.sensitivityAllowedK3(4, 4), 1);
  assert.equal(c.sensitivityAllowedK3(3, 1), -1);
  assert.equal(c.sensitivityAllowedK3(-1, 1), 0);
  assert.equal(c.sensitivityAllowedK3(1, 5), 0);
  assert.equal(c.claimedBooleanDisagreesK3(1, 1), 1);
  assert.equal(c.claimedBooleanDisagreesK3(1, 0), -1);
  assert.equal(c.claimedBooleanDisagreesK3(0, 1), -1);
  assert.equal(c.claimedBooleanDisagreesK3(1, 2), 0);
  assert.equal(c.contractCountVerdictK3(1, 1, 1), 1);
  assert.equal(c.contractCountVerdictK3(0, 1, 1), -1);
  assert.equal(c.contractCountVerdictK3(1, 0, 1), -1);
  assert.equal(c.contractCountVerdictK3(1, 1, 0), -1);
  assert.equal(c.contractCountVerdictK3(1, 1, 2), 0);
  assert.equal(c.cpuLoadVerdictK3(1, 1, 1), 1);
  assert.equal(c.cpuLoadVerdictK3(1, 0, 1), -1);
  assert.equal(c.cpuLoadVerdictK3(0, 1, 1), -1);
  assert.equal(c.cpuLoadVerdictK3(1, 1, 0), -1);
  assert.equal(c.cpuLoadVerdictK3(1, 1, 7), 0);
  assert.equal(c.healthCountVerdictK3(1, 1, 1), 1);
  assert.equal(c.healthCountVerdictK3(1, 0, 1), -1);
  assert.equal(c.healthCountVerdictK3(1, 1, 0), -1);
  assert.equal(c.healthCountVerdictK3(2, 1, 1), 0);
  assert.equal(c.tokenCheckCode(1, 1, 1), 1);
  assert.equal(c.tokenCheckCode(1, 0, 1), 3);
  assert.equal(c.tokenCheckCode(1, 0, 0), 2);
  assert.equal(c.tokenCheckCode(0, 0, 0), 2);
  assert.equal(c.tokenCheckCode(0, 1, 1), 3);
  assert.equal(c.tokenCheckCode(2, 0, 1), 0);
  assert.equal(c.tokenCheckCode(1, 2, 1), 0);
  assert.equal(c.holdRequestCode(1, 1, 1), 1);
  assert.equal(c.holdRequestCode(0, 0, 1), 2);
  assert.equal(c.holdRequestCode(0, 1, 0), 2);
  assert.equal(c.holdRequestCode(0, 1, 1), 3);
  assert.equal(c.holdRequestCode(2, 1, 1), 0);
  assert.equal(c.holdForbiddenActK3(), -1);
});

const md = (kind = "build") => ({ schemaVersion: "0.1.0", kind, name: "n", projectName: "p", generatedAt: TS, generator: { name: "g", version: "1" } });

test("report metadata, diagnostics, builders, validation and serialisation parity", async () => {
  for (const opts of [{}, { projectVersion: "1.0" }, { generatedAt: TS }, { generator: { packageName: "pkg" } }, { sourceRoot: "src", buildId: "b" }]) {
    await same("metadata " + JSON.stringify(opts), () => fungi.createReportMetadata({ kind: "build", name: "n", projectName: "p", generatedAt: TS, ...opts }), () => legacy.createReportMetadata({ kind: "build", name: "n", projectName: "p", generatedAt: TS, ...opts }));
  }
  await same("metadata clock", () => typeof fungi.createReportMetadata({ kind: "runtime", name: "n", projectName: "p" }).generatedAt, () => typeof legacy.createReportMetadata({ kind: "runtime", name: "n", projectName: "p" }).generatedAt);
  for (const g of [undefined, {}, { name: "x" }, { version: "2", packageName: "p" }]) {
    await same("generator " + JSON.stringify(g), () => (g === undefined ? fungi.defineReportGenerator() : fungi.defineReportGenerator(g)), () => (g === undefined ? legacy.defineReportGenerator() : legacy.defineReportGenerator(g)));
  }
  for (const o of [{}, { path: "a" }, { source: { path: "a", line: 1 } }, { packageName: "p", suggestedFix: "f", redacted: true }]) {
    await same("diagnostic " + JSON.stringify(o), () => fungi.createReportDiagnostic("C", "error", "m", o), () => legacy.createReportDiagnostic("C", "error", "m", o));
  }
  const sevs = ["info", "warning", "error", "critical"];
  for (let mask = 0; mask < 16; mask++) {
    const ds = sevs.filter((_, i) => mask & (1 << i)).map((sv, i) => legacy.createReportDiagnostic("C" + i, sv, "m" + i));
    await same("summary " + mask, () => fungi.summarizeDiagnostics(ds), () => legacy.summarizeDiagnostics(ds));
  }
  const builders = [
    ["createBuildReport", { metadata: md(), targets: ["wasm"], artifacts: [{ path: "a", kind: "wasm" }], durationMs: 5 }],
    ["createSecurityReport", { metadata: md("security"), redactedSecrets: 2 }],
    ["createTargetReport", { metadata: md("target"), fallbackUsed: true }],
    ["createRuntimeReport", { metadata: md("runtime"), mode: "checked", startedAt: TS }],
    ["createAsyncReport", { metadata: md("async"), awaitPoints: 2, structuredConcurrency: false }],
    ["createStorageReport", { metadata: md("storage"), storage: { kind: "unknown" } }],
    ["createStorageReport", { metadata: md("storage"), storage: { kind: "nvme" }, conservativeCache: false }],
    ["createBuildCacheReport", { metadata: md("build-cache"), maxSizeBytes: 10 }],
    ["createTaskReport", { metadata: md("task"), taskName: "t", dryRun: true }],
    ["createProcessingReport", { metadata: md("processing"), flow: "f", totalItems: 3, successfulItems: 2, failedItems: 1, checkpoint: "c" }],
    ["createAiGuideReport", { metadata: md("ai-guide"), tokenEstimate: 10 }],
    ["createIntentReport", { metadata: md("intent"), flows: [{ name: "a", status: "missing_intent" }, { name: "b", status: "mismatch" }] }],
    ["createSafetyReport", { metadata: md("safety"), flows: [{ name: "a", safetyLevel: "safe" }, { name: "b", safetyLevel: "unsafe" }], experimentalInProduction: 1 }],
    ["createFlowTraceReport", { metadata: md("flow-trace"), redactedFields: 2 }],
    ["createCustomReport", { metadata: md("custom"), data: { a: 1 } }],
    ["createCustomReport", { metadata: md("build") }],
  ];
  for (const [fn, input] of builders) {
    await same(fn + " " + JSON.stringify(input.storage ?? input.flows ?? null), () => fungi[fn](input), () => legacy[fn](input));
    const r = legacy[fn](input);
    for (const variant of [r, { ...r, metadata: { ...r.metadata, name: "  " } }, { ...r, metadata: { ...r.metadata, projectName: "" } }, { ...r, kind: "other" }, { ...r, diagnostics: [legacy.createReportDiagnostic(" ", "info", "x"), legacy.createReportDiagnostic("ok", "info", "y")] }]) {
      await same("validate " + fn, () => fungi.validateLoReport(variant), () => legacy.validateLoReport(variant));
    }
    await same("serialize " + fn, () => fungi.serializeReportJson(r), () => legacy.serializeReportJson(r));
  }
});

test("AI digest and console policy parity", async () => {
  const texts = ["hello", "", "Bearer abcdefghijk", "bearer x", "C:\\Users\\phill\\x", "/home/u/file", "\\\\server\\share", "~/x", "file:///etc/passwd", "token=abc", "api_key: zzz", "AKIA1234567890ABCDEFGHIJKLMNOP1234", "a\u0001b\tc", "x".repeat(5000), " padded  text "];
  for (const t of texts) {
    await same("aiSafeText " + JSON.stringify(t.slice(0, 20)), () => fungi.aiSafeText(t), () => legacy.aiSafeText(t));
    await same("aiSafeText max " + JSON.stringify(t.slice(0, 20)), () => fungi.aiSafeText(t, 12), () => legacy.aiSafeText(t, 12));
    await same("redactAuditText", () => fungi.redactAuditText(t), () => legacy.redactAuditText(t));
  }
  for (const p of ["", "src/a.ts", "C:/x", "/abs", "//unc", "~x", "http://x", "../up", "a/../b", ".\\rel", "a\\b"]) {
    await same("aiSafePath " + p, () => fungi.aiSafePath(p), () => legacy.aiSafePath(p));
  }
  const diags = [
    legacy.createReportDiagnostic("E1", "error", "bad"),
    legacy.createReportDiagnostic("W1", "warning", "warn", { path: "/home/x" }),
    legacy.createReportDiagnostic("C1", "critical", "secret", { redacted: true }),
    legacy.createReportDiagnostic("bad code!", "info", "i", { source: { path: "src/a.ts", line: 3 } }),
    legacy.createReportDiagnostic("X", "weird", "u"),
  ];
  await same("aiErrorDigest", () => fungi.aiErrorDigest(diags), () => legacy.aiErrorDigest(diags));
  await same("aiErrorDigest many", () => fungi.aiErrorDigest(Array.from({ length: 60 }, (_, i) => legacy.createReportDiagnostic("E" + i, "error", "m"))), () => legacy.aiErrorDigest(Array.from({ length: 60 }, (_, i) => legacy.createReportDiagnostic("E" + i, "error", "m"))));
  for (const inp of [{ name: "x" }, { name: "bad name!", version: "1.0.0", packages: ["b", "a", "a"], targets: ["wasm"], flowCount: 3, routeCount: -1, diagnostics: { errors: 1, warnings: 2 } }, { name: "p", version: "??", flowCount: 1.5 }, { name: "p", packages: Array.from({ length: 55 }, (_, i) => "p" + String(i).padStart(2, "0")) }]) {
    await same("aiProjectDigest " + JSON.stringify(inp).slice(0, 40), () => fungi.aiProjectDigest(inp), () => legacy.aiProjectDigest(inp));
  }
  await same("aiRouteDigest", () => fungi.aiRouteDigest([{ method: "get", path: "/a?b=1" }, { method: "x", path: "q", auth: "none" }, { method: "POST", path: "/b#c", auth: "required" }, { method: "PUT", path: "/a", auth: "maybe" }, { method: "GET", path: "/sp ace" }]), () => legacy.aiRouteDigest([{ method: "get", path: "/a?b=1" }, { method: "x", path: "q", auth: "none" }, { method: "POST", path: "/b#c", auth: "required" }, { method: "PUT", path: "/a", auth: "maybe" }, { method: "GET", path: "/sp ace" }]));
  await same("aiTypeDigest", () => fungi.aiTypeDigest([{ name: "T", kind: "record", fields: [{ name: "a", type: "String" }, { name: "pw", type: "String", secret: true }] }, { name: "bad name", kind: "enum" }]), () => legacy.aiTypeDigest([{ name: "T", kind: "record", fields: [{ name: "a", type: "String" }, { name: "pw", type: "String", secret: true }] }, { name: "bad name", kind: "enum" }]));

  for (const mode of ["debug", "production", "weird", "", undefined]) {
    await same("consolePolicy " + mode, () => fungi.consolePolicy(mode), () => legacy.consolePolicy(mode));
  }
  const cyclic = { a: 1 }; cyclic.self = cyclic;
  const getter = {}; Object.defineProperty(getter, "x", { get() { throw new Error("no"); }, enumerable: true });
  const values = ["text", "token=abc", 42, 10n, true, null, undefined, Symbol.for("s"), () => 1, [1, "a", { b: 2 }], { a: 1, password: "p", nested: { apiKey: "k", ok: [1, 2] } }, { kind: "SecureString" }, cyclic, getter, new Date(0), new Map(), { deep: { a: { b: { c: { d: { e: 1 } } } } } }, Object.fromEntries(Array.from({ length: 120 }, (_, i) => ["k" + i, i])), "é".repeat(3000)];
  for (const v of values) {
    await same("renderConsoleValue " + typeof v, () => fungi.renderConsoleValue(v), () => legacy.renderConsoleValue(v));
    await same("summarizeLargeJson " + typeof v, () => fungi.summarizeLargeJson(v), () => legacy.summarizeLargeJson(v));
  }
  for (const scope of [{ b: 2, a: "x", password: "p", n: 1, long: "y".repeat(80), s: { kind: "SecureString" } }, getter, [], null, { "odd key": 1 }]) {
    await same("renderConsoleScope", () => fungi.renderConsoleScope(scope), () => legacy.renderConsoleScope(scope));
  }
  for (const mode of ["debug", "production", "other"]) {
    const run = (lib) => {
      const r = lib.createConsoleRecorder(mode);
      const lines = [];
      for (const level of lib.CONSOLE_LEVELS) {
        lines.push(r.emit(level, "hello", { password: "x", a: 1 }));
        lines.push(r.emit(level, { scope: 1 }));
      }
      lines.push(r.emit("log"));
      return { lines, report: r.report() };
    };
    await same("recorder " + mode, () => run(fungi), () => run(legacy));
    await same("recorder unknown level " + mode, () => fungi.createConsoleRecorder(mode).emit("nope", 1), () => legacy.createConsoleRecorder(mode).emit("nope", 1));
  }
});

const rt = { runtimeId: "rt1", environment: "test", target: "cpu", processId: "p1" };
const ev = { schemaVersion: "galerina.runtime.audit.v1", eventId: "e1", timestamp: TS, category: "effect", status: "allowed", message: "ok", runtime: rt };

test("runtime audit, redaction, JSONL, denial and evidence parity", async () => {
  const events = [ev, { ...ev, eventId: "bad id" }, { ...ev, eventId: "" }, { ...ev, timestamp: "2026-13-01T00:00:00Z" }, { ...ev, timestamp: "2026-02-30T00:00:00Z" }, { ...ev, timestamp: "2026-01-01T00:00:00.123Z" }, { ...ev, timestamp: "2026-01-01T00:00:00+00:00" }, { ...ev, category: "x" }, { ...ev, status: "started" }, { ...ev, extra: 1 }, { ...ev, runtime: { ...rt, region: "" } }, { ...ev, runtime: { ...rt, region: "eu" } }, { ...ev, runtime: { ...rt, target: "quantum" } }, { ...ev, runtime: null }, { ...ev, runtime: { ...rt, z: 1 } }, { ...ev, message: "" }, { ...ev, message: "x".repeat(2049) }, { ...ev, message: "Bearer abcdefghijkl" }, { ...ev, metadata: { a: 1 } }, { ...ev, metadata: { b: "2", a: "1" } }, { ...ev, metadata: [] }, { ...ev, references: [{ type: "proof", id: "p" }] }, { ...ev, references: [{ type: "x", id: "p" }] }, { ...ev, effect: "" }, { ...ev, capability: "c", destination: "d" }, { ...ev, schemaVersion: "v0" }, null, [], "x", 5];
  for (const e of events) {
    const label = "audit " + JSON.stringify(e)?.slice(0, 70);
    await same(label, () => fungi.validateRuntimeAuditEvent(e), () => legacy.validateRuntimeAuditEvent(e));
    await same("safety " + label, () => fungi.validateAuditSafety(e), () => legacy.validateAuditSafety(e));
    await same("serialize " + label, () => fungi.serializeAuditEvent(e), () => legacy.serializeAuditEvent(e));
    await same("secret " + label, () => fungi.containsSecretMaterial(e), () => legacy.containsSecretMaterial(e));
  }
  const cyclic = { a: {} }; cyclic.a.up = cyclic;
  let deep = "leaf"; for (let i = 0; i < 20; i++) deep = { deep };
  for (const v of [cyclic, deep, { password: "x" }, { passwordCount: 2 }, { cookieName: "sid" }, { refreshInterval: 5 }, { apiKey: "k" }, { connectionString: "x" }, "-----BEGIN RSA PRIVATE KEY-----", "sk_live_abc", { nested: [{ token: "t" }] }, new Date(), Object.create({ inherited: 1 })]) {
    await same("containsSecretMaterial " + typeof v, () => fungi.containsSecretMaterial(v), () => legacy.containsSecretMaterial(v));
  }
  for (const v of ["a", "A1._:-", "", "-a", "a".repeat(128), "a".repeat(129), 1, null, "a b"]) {
    await same("isAuditId " + JSON.stringify(v), () => fungi.isAuditId(v), () => legacy.isAuditId(v));
  }
  for (const v of [TS, "2026-01-01T00:00:00.1Z", "2026-01-01T00:00:00.1234Z", "2026-02-30T00:00:00Z", "2026-01-01 00:00:00Z", 5]) {
    await same("isAuditTimestamp " + JSON.stringify(v), () => fungi.isAuditTimestamp(v), () => legacy.isAuditTimestamp(v));
  }
  for (const v of [{ type: "proof", id: "p" }, { type: "proof", id: "p", x: 1 }, { type: "zz", id: "p" }, null, []]) {
    await same("isRuntimeAuditReference " + JSON.stringify(v), () => fungi.isRuntimeAuditReference(v), () => legacy.isRuntimeAuditReference(v));
  }
  for (const e of events.slice(0, 12)) {
    for (const fp of ["f.jsonl", "", 3, "a\0b", null]) {
      const run = async (lib) => { const written = []; await lib.appendAuditEvent(e, fp, async (p, line) => { written.push([p, line]); }); return written; };
      await same("append " + JSON.stringify(fp), () => run(fungi), () => run(legacy));
    }
  }
  await same("append failure propagates", async () => { await fungi.appendAuditEvent(ev, "f", async () => { throw new Error("disk"); }); }, async () => { await legacy.appendAuditEvent(ev, "f", async () => { throw new Error("disk"); }); });

  const den = { denialId: "d1", timestamp: TS, category: "policy", reason: "r", runtimeId: "rt1" };
  const denials = [den, { ...den, category: "zz" }, { ...den, policyId: "!" }, { ...den, policyId: "p1", effect: "e", capability: "c", destination: "d", diagnostics: ["X-1"], references: [{ type: "denial", id: "d" }] }, { ...den, reason: "" }, { ...den, diagnostics: [1] }, { ...den, references: [{}] }, { ...den, reason: "Bearer abcdefghijk" }, {}];
  for (const d of denials) {
    await same("denial " + JSON.stringify(d).slice(0, 50), () => fungi.createDenialReport(d), () => legacy.createDenialReport(d));
  }
  const built = [legacy.createDenialReport(den), legacy.createDenialReport(denials[3]), { ...legacy.createDenialReport(den), extra: 1 }, { ...legacy.createDenialReport(den), schemaVersion: "x" }, null, []];
  for (const d of built) {
    await same("validateDenial " + JSON.stringify(d)?.slice(0, 50), () => fungi.validateDenialReport(d), () => legacy.validateDenialReport(d));
    await same("serializeDenial " + JSON.stringify(d)?.slice(0, 50), () => fungi.serializeDenialReport(d), () => legacy.serializeDenialReport(d));
  }

  const cap = { schemaVersion: "galerina.evidence.v1", evidenceId: "c1", generatedAt: TS, capability: "cap", decision: "allow", reason: "r", references: [] };
  const eff = { schemaVersion: "galerina.evidence.v1", evidenceId: "f1", generatedAt: TS, effect: "e", declared: true, inferred: false, transitive: false, allowed: true, reason: "r" };
  const caps = [cap, { ...cap, decision: "deny", policyId: "p1" }, { ...cap, decision: "maybe" }, { ...cap, policyId: "!" }, { ...cap, references: 1 }, { ...cap, extra: 1 }, null];
  const effs = [eff, { ...eff, declared: false, inferred: false, allowed: true }, { ...eff, transitive: true }, { ...eff, declared: "y" }, { ...eff, allowed: false, declared: false }, null];
  for (const c of caps) await same("cap val " + JSON.stringify(c), () => fungi.validateCapabilityEvidence(c), () => legacy.validateCapabilityEvidence(c));
  for (const e of effs) await same("eff val " + JSON.stringify(e), () => fungi.validateEffectEvidence(e, "p"), () => legacy.validateEffectEvidence(e, "p"));
  const params = { eventId: "e9", timestamp: TS, runtime: rt };
  for (const c of caps) await same("cap event", () => fungi.capabilityEvidenceAuditEvent(c, params), () => legacy.capabilityEvidenceAuditEvent(c, params));
  for (const e of effs) await same("eff event", () => fungi.effectEvidenceAuditEvent(e, params), () => legacy.effectEvidenceAuditEvent(e, params));
  await same("cap event bad params", () => fungi.capabilityEvidenceAuditEvent(cap, undefined), () => legacy.capabilityEvidenceAuditEvent(cap, undefined));
  const hostileRuntime = {}; Object.defineProperty(hostileRuntime, "runtimeId", { get() { throw new Error("hostile"); }, enumerable: true });
  await same("cap event hostile runtime", () => fungi.capabilityEvidenceAuditEvent(cap, { ...params, runtime: hostileRuntime }), () => legacy.capabilityEvidenceAuditEvent(cap, { ...params, runtime: hostileRuntime }));

  const base = { runtimeId: "rt1", target: "cpu", environment: "test", generatedAt: TS, capabilityDecisions: caps.filter((c) => c !== null), effectDecisions: effs.filter((e) => e !== null) };
  const builds = [base, { ...base, capabilityDecisions: [cap, { ...cap }] }, { ...base, runtimeId: "bad id" }, { ...base, target: "quantum" }, { ...base, environment: "" }, { ...base, generatedAt: "x" }, { ...base, denialReferences: [{ type: "denial", id: "d" }, { type: "proof", id: "p" }], proofReferences: [{ type: "proof", id: "p" }, {}] }];
  for (const b of builds) {
    await same("buildRuntimeEvidence " + JSON.stringify(b).slice(0, 50), () => fungi.buildRuntimeEvidence(b), () => legacy.buildRuntimeEvidence(b));
    const lf = await outcome(() => legacy.buildRuntimeEvidence(b));
    if (lf.ok) await same("summarizeRuntimeEvidence", () => fungi.summarizeRuntimeEvidence(lf.value), () => legacy.summarizeRuntimeEvidence(lf.value));
  }
});

test("execution proof parity", async () => {
  const files = { manifest: "m", audit: "a", evidence: "e", denials: "d", artefact: "x" };
  const io = { readFile: async (p) => "content-" + p, now: () => TS };
  for (const input of ["", "abc", "é", "x".repeat(1000)]) {
    await same("sha256 " + input.length, () => fungi.sha256(input), () => legacy.sha256(input));
    await same("sha256Hex string", () => fungi.sha256Hex(input), () => legacy.sha256Hex(input));
  }
  for (const n of [0, 1, 55, 56, 63, 64, 65, 200]) {
    const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 37) & 0xff);
    await same("sha256Bytes " + n, () => Array.from(fungi.sha256Bytes(bytes)), () => Array.from(legacy.sha256Bytes(bytes)));
    await same("sha256Hex bytes " + n, () => fungi.sha256Hex(bytes), () => legacy.sha256Hex(bytes));
  }
  const paths = { manifest: "manifest", audit: "audit", evidence: "evidence", denials: "denials", artefact: "artefact" };
  await same("hashProofInputs", () => fungi.hashProofInputs(paths, io), () => legacy.hashProofInputs(paths, io));
  await same("hashProofInputs bytes", () => fungi.hashProofInputs(paths, { ...io, readFile: async () => new Uint8Array([1, 2]) }), () => legacy.hashProofInputs(paths, { ...io, readFile: async () => new Uint8Array([1, 2]) }));
  await same("hashProofInputs missing path", () => fungi.hashProofInputs({ ...paths, audit: "" }, io), () => legacy.hashProofInputs({ ...paths, audit: "" }, io));
  await same("hashProofInputs read fail", () => fungi.hashProofInputs(paths, { ...io, readFile: async () => { throw new Error("io"); } }), () => legacy.hashProofInputs(paths, { ...io, readFile: async () => { throw new Error("io"); } }));
  await same("hashProofInputs bad type", () => fungi.hashProofInputs(paths, { ...io, readFile: async () => 5 }), () => legacy.hashProofInputs(paths, { ...io, readFile: async () => 5 }));
  const proof = await legacy.buildExecutionProof(paths, io);
  await same("buildExecutionProof", () => fungi.buildExecutionProof(paths, io), () => legacy.buildExecutionProof(paths, io));
  await same("proofIdFor", () => fungi.proofIdFor(proof.hashes), () => legacy.proofIdFor(proof.hashes));
  const proofs = [proof, { ...proof, proofId: "proof-" + "0".repeat(24) }, { ...proof, schemaVersion: "x" }, { ...proof, generatedAt: "x" }, { ...proof, extra: 1 }, { ...proof, hashes: { ...proof.hashes, extra: "0".repeat(64) } }, { ...proof, hashes: { ...proof.hashes, auditSha256: "XYZ" } }, { ...proof, hashes: null }, null, [], "p"];
  for (const p of proofs) {
    await same("proof shape " + JSON.stringify(p)?.slice(0, 60), () => fungi.validateExecutionProofShape(p), () => legacy.validateExecutionProofShape(p));
    await same("validate proof " + JSON.stringify(p)?.slice(0, 60), () => fungi.validateExecutionProof(p, paths, io), () => legacy.validateExecutionProof(p, paths, io));
    await same("validate proof changed", () => fungi.validateExecutionProof(p, paths, { readFile: async (x) => "changed-" + x }), () => legacy.validateExecutionProof(p, paths, { readFile: async (x) => "changed-" + x }));
    await same("validate proof io fail", () => fungi.validateExecutionProof(p, paths, { readFile: async () => { throw new Error("io"); } }), () => legacy.validateExecutionProof(p, paths, { readFile: async () => { throw new Error("io"); } }));
    for (const v of [true, false, "true", undefined]) {
      await same("proof report " + v, () => fungi.createProofReport(p, v), () => legacy.createProofReport(p, v));
    }
  }
  void files;
});

test("evidence, policy, risk and specialist report parity", async () => {
  const cap = { schemaVersion: "galerina.evidence.v1", evidenceId: "c1", generatedAt: TS, capability: "cap", decision: "allow", reason: "r", references: [] };
  const eff = { schemaVersion: "galerina.evidence.v1", evidenceId: "f1", generatedAt: TS, effect: "e", declared: false, inferred: true, transitive: false, allowed: true, reason: "r" };
  const denial = legacy.createDenialReport({ denialId: "d1", timestamp: TS, category: "policy", reason: "r", runtimeId: "rt1", policyId: "p1", diagnostics: ["FUNGI-1", "free text"] });
  const lines = [JSON.stringify(ev), JSON.stringify({ ...ev, eventId: "e2", timestamp: "2026-01-02T00:00:00Z", status: "denied" }), JSON.stringify(ev), "{bad", "", 5, JSON.stringify({ ...ev, eventId: "e3", category: "zz" }), ""];
  for (const ls of [lines, [], [""], null, ["x".repeat(70000)]]) {
    for (const t of [TS, "x"]) {
      await same("audit report", () => fungi.createAuditReport(ls, t), () => legacy.createAuditReport(ls, t));
    }
  }
  await same("cap report", () => fungi.createCapabilityReport([cap, cap, { ...cap, evidenceId: "c2", decision: "deny", policyId: "p" }, {}], TS), () => legacy.createCapabilityReport([cap, cap, { ...cap, evidenceId: "c2", decision: "deny", policyId: "p" }, {}], TS));
  await same("cap report not array", () => fungi.createCapabilityReport(null, TS), () => legacy.createCapabilityReport(null, TS));
  await same("eff report", () => fungi.createEffectReport([eff, { ...eff, evidenceId: "f2", allowed: false, declared: true }, eff, {}], TS), () => legacy.createEffectReport([eff, { ...eff, evidenceId: "f2", allowed: false, declared: true }, eff, {}], TS));
  await same("eff report bad ts", () => fungi.createEffectReport([eff], "x"), () => legacy.createEffectReport([eff], "x"));
  await same("denial summary", () => fungi.createDenialReportSummary([denial, denial, {}], TS), () => legacy.createDenialReportSummary([denial, denial, {}], TS));

  const tsCases = [TS, "bad"];
  const reportCalls = [
    ["createPolicyIndexReport", [{ policyId: "p1", kind: "network" }, { policyId: "p1", kind: "data" }, { policyId: "p2", kind: "zz" }, { policyId: "!", kind: "data" }, { policyId: "p3", kind: "data", extra: 1 }, 4]],
    ["createPolicyDefinitionsReport", [{ policyId: "p1", kind: "network", fieldNames: ["a", "b"] }, { policyId: "p2", kind: "data", fieldNames: ["bad name"] }, { policyId: "p3", kind: "data", fieldNames: "x" }]],
    ["createPolicyEffectiveReport", [{ subjectId: "s", policyId: "p", decision: "deny" }, { subjectId: "s", policyId: "p", decision: "allow" }, { subjectId: "s", policyId: "p", decision: "maybe" }]],
    ["createPolicyConflictReport", [{ conflictId: "c", kind: "priority_tie", policyIds: ["a", "b"] }, { conflictId: "c", kind: "priority_tie", policyIds: ["a"] }, { conflictId: "d", kind: "zz", policyIds: ["a"] }, { conflictId: "e", kind: "duplicate_id", policyIds: [] }, { conflictId: "f", kind: "duplicate_id", policyIds: ["a"], diagnosticCodes: ["FUNGI-X"] }]],
    ["createMaliciousDataReport", [{ findingId: "f", severity: "high" }, { findingId: "f", severity: "low" }, { findingId: "g", severity: "low", kind: "taint_flow" }, { findingId: "h", severity: "nope" }, { findingId: "i", severity: "info", payload: "x" }]],
    ["createExploitResistanceReport", [{ findingId: "f", severity: "critical", diagnosticCodes: ["FUNGI-A"] }]],
    ["createResourceBudgetReport", []],
    ["createTaintFlowReport", "nope"],
    ["createHardwareRiskReport", [{ findingId: "f", severity: "medium" }]],
    ["createSpecialistHardwareReport", [{ targetId: "t1", hardwareClass: "cpu", availability: "available" }, { targetId: "t2", hardwareClass: "gpu", availability: "available" }, { targetId: "t3", hardwareClass: "gpu", availability: "planning_only" }, { targetId: "t1", hardwareClass: "cpu", availability: "unknown" }, { targetId: "t4", hardwareClass: "zz", availability: "unknown" }]],
    ["createAcceleratorCapabilityReport", [{ targetId: "t1", hardwareClass: "cpu", capabilityIds: ["c"], admitted: true }, { targetId: "t2", hardwareClass: "gpu", capabilityIds: [], admitted: true }, { targetId: "t3", hardwareClass: "gpu", capabilityIds: [], admitted: false }, { targetId: "t4", hardwareClass: "cpu", capabilityIds: [], admitted: 1 }, { targetId: "t5", hardwareClass: "cpu", capabilityIds: ["!"], admitted: true }]],
    ["createAcceleratorFallbackReport", [{ fromClass: "cpu", toTarget: "none" }, { fromClass: "gpu", toTarget: "none" }, { fromClass: "gpu", toTarget: "cpu" }, { fromClass: "gpu", toTarget: "wasm", diagnosticCodes: ["FUNGI-B"] }, { fromClass: "zz", toTarget: "cpu" }]],
    ["createDataSensitivityReport", [{ targetId: "a", maxSensitivity: "internal", requestedSensitivity: "public" }, { targetId: "b", maxSensitivity: "public", requestedSensitivity: "secret" }, { targetId: "c", maxSensitivity: "public", requestedSensitivity: "secret", allowed: true }, { targetId: "d", maxSensitivity: "secret", requestedSensitivity: "public", allowed: false }, { targetId: "e", maxSensitivity: "secret", requestedSensitivity: "public", allowed: "no" }, { targetId: "f", maxSensitivity: "zz", requestedSensitivity: "public" }]],
    ["createPrecisionCompatibilityReport", [{ targetId: "a", requested: "fp16", supported: ["fp16"] }, { targetId: "b", requested: "fp16", supported: ["fp32"] }, { targetId: "c", requested: "fp16", supported: ["fp32"], compatible: true }, { targetId: "d", requested: "fp16", supported: ["fp16"], compatible: false }, { targetId: "e", requested: "zz", supported: [] }, { targetId: "f", requested: "fp16", supported: ["zz"] }]],
  ];
  for (const [fn, items] of reportCalls) {
    for (const t of tsCases) {
      await same(fn + " " + t, () => fungi[fn](items, t), () => legacy[fn](items, t));
    }
  }
  for (const inp of [{ tokens: ["empty"], policyCount: 1 }, { tokens: ["empty"], summaryText: "x" }, { tokens: ["nope"] }, { tokens: [], policyCount: -1 }, { tokens: [], allowCount: 1.5 }, { tokens: [], denyCount: 100001 }, { tokens: "x" }, null, [], { tokens: ["deny_default", "allow_present"], conflictCount: 2 }]) {
    await same("ai summary " + JSON.stringify(inp), () => fungi.createPolicyAiSummaryReport(inp, TS), () => legacy.createPolicyAiSummaryReport(inp, TS));
  }
  const hostile = { policyId: "p" }; Object.defineProperty(hostile, "kind", { get() { throw new Error("hostile"); }, enumerable: true });
  await same("policy index hostile getter", () => fungi.createPolicyIndexReport([hostile], TS), () => legacy.createPolicyIndexReport([hostile], TS));
});

test("runtime health, scheduler evidence and HOLD pin parity", async () => {
  const health = { timestamp: TS, runtime: "rt1", cpuLoad: -0, memoryUsageMb: 1, schedulerQueueDepth: 0, activeExecutions: 0, fallbackCount: 0, denialCount: 0 };
  const getter = { ...health }; Object.defineProperty(getter, "cpuLoad", { get() { return 1; }, enumerable: true });
  const healths = [health, { ...health, cpuLoad: 0.5 }, { ...health, cpuLoad: NaN }, { ...health, cpuLoad: Infinity }, { ...health, cpuLoad: -1 }, { ...health, cpuLoad: "1" }, { ...health, memoryUsageMb: 1.5 }, { ...health, denialCount: -0 }, { ...health, activeExecutions: 2 ** 53 }, { ...health, runtime: "Bearer abcdefghijk" }, { ...health, runtime: "bad id" }, { ...health, runtime: 4 }, { ...health, timestamp: "x" }, { ...health, extra: 1 }, (({ denialCount, ...rest }) => rest)(health), null, [], "x", getter, Object.create(health), Object.assign(Object.create(null), health)];
  for (const h of healths) {
    await same("health " + JSON.stringify(h), () => fungi.validateRuntimeHealth(h), () => legacy.validateRuntimeHealth(h));
    await same("health ser " + JSON.stringify(h), () => fungi.serializeRuntimeHealth(h), () => legacy.serializeRuntimeHealth(h));
  }
  const scheds = [
    { category: "scheduler", event: "execution_queued", traceId: "t", queue: "q", priority: "normal" },
    { category: "scheduler", event: "task_scheduled", traceId: "t", scheduler: "s", task: "k", target: "cpu" },
    { category: "scheduler", event: "task_scheduled", traceId: "t", scheduler: "s", task: "k", target: "zz" },
    { category: "scheduler", event: "task_scheduled", traceId: "t", scheduler: "s", task: "k", queue: "q", target: "cpu" },
    { category: "scheduler", event: "execution_queued", traceId: "Bearer abcdefghij", queue: "q", priority: "normal" },
    { category: "scheduler", event: "execution_queued", traceId: "t", queue: "bad id", priority: "normal" },
    { category: "scheduler", event: "execution_queued", traceId: "t", queue: "q" },
    { category: "scheduler", event: "other", traceId: "t" },
    { category: "x", event: "execution_queued" },
    { event: "execution_queued" },
    null, [], 3,
  ];
  for (const sc of scheds) {
    await same("sched " + JSON.stringify(sc), () => fungi.validateSchedulerEvidence(sc), () => legacy.validateSchedulerEvidence(sc));
    await same("sched ser " + JSON.stringify(sc), () => fungi.serializeSchedulerEvidence(sc), () => legacy.serializeSchedulerEvidence(sc));
  }
  const withSymbol = { topic: "scheduler-as-v1" }; withSymbol[Symbol("s")] = 1;
  const accessor = {}; Object.defineProperty(accessor, "topic", { get() { return "scheduler-as-v1"; }, enumerable: true });
  const holds = [{ topic: "scheduler-as-v1" }, { topic: "fungi-audit-codes" }, { topic: "audit-categories-10" }, { topic: "v1-trace-correlation" }, { topic: "nope" }, {}, null, [], "x", 4, { topic: "scheduler-as-v1", lease: 1 }, { nested: { deep: { authority: true } } }, Object.create(null), withSymbol, accessor, new Date(), { topic: "scheduler-as-v1", extra: { a: 1 } }];
  for (const h of holds) {
    await same("hold " + typeof h, () => fungi.prepareCoreReportsHoldRequest(h), () => legacy.prepareCoreReportsHoldRequest(h));
  }
  for (const fn of ["mintFungiAuditCodes", "expandRuntimeAuditCategoriesToTen", "addV1TraceCorrelationKey", "convertSchedulerEvidenceToV1Audit"]) {
    for (const arg of [undefined, {}, { topic: "x" }]) await same(fn, () => fungi[fn](arg), () => legacy[fn](arg));
  }
});

test("core-reports host adapters have zero packages-ts/ runtime imports", () => {
  const hostFiles = fs.readdirSync(HOST_DIR).filter((f) => f.endsWith(".mjs"));
  assert.equal(hostFiles.length >= 3, true);
  for (const f of hostFiles) {
    const text = fs.readFileSync(path.join(HOST_DIR, f), "utf8");
    for (const line of text.split("\n")) {
      if (/^\s*import\b/.test(line) || /\bfrom\s+["']/.test(line) || /\bimport\s*\(/.test(line)) {
        assert.equal(line.includes("packages-ts"), false, f + ": " + line);
      }
    }
  }
});

test("reports_token_validators direct K3 validators, constant-time equality, and fail-closed bounds", () => {
  const tv = fungi.wasmModules.tokenValidators;
  const enc = new TextEncoder();
  const mem = new Uint8Array(tv.memory.buffer);
  const call1 = (fn, str) => {
    const bytes = enc.encode(str);
    mem.set(bytes, 0);
    const out = tv[fn](0, bytes.length);
    mem.fill(0, 0, bytes.length);
    return out;
  };
  const call2 = (fn, a, b) => {
    const ba = enc.encode(a);
    const bb = enc.encode(b);
    mem.set(ba, 0);
    mem.set(bb, ba.length);
    const out = tv[fn](0, ba.length, ba.length, bb.length);
    mem.fill(0, 0, ba.length + bb.length);
    return out;
  };

  assert.equal(tv.isBinaryFlag(0), 1);
  assert.equal(tv.isBinaryFlag(1), 1);
  assert.equal(tv.isBinaryFlag(2), 0);
  assert.equal(tv.isBinaryFlag(-1), 0);

  // Out-of-bounds lengths fail closed to 0 (UNKNOWN)
  assert.equal(tv.isNonBlankTrimmedK3(0, -1), 0);
  assert.equal(tv.isNonBlankTrimmedK3(0, 65537), 0);
  assert.equal(tv.isAuditIdK3(0, -1), 0);
  assert.equal(tv.isHex64LowerK3(0, -1), 0);
  assert.equal(tv.bytesEqualK3(0, -1, 0, 1), 0);
  assert.equal(tv.aiSafePathClass(0, -1), -1);

  // Non-blank trimmed UTF-8 whitespace
  assert.equal(call1("isNonBlankTrimmedK3", ""), -1);
  assert.equal(call1("isNonBlankTrimmedK3", " \t\n\r\u00a0\ufeff "), -1);
  assert.equal(call1("isNonBlankTrimmedK3", "  report-1  "), 1);

  // Constant-time bytesEqualK3
  assert.equal(call2("bytesEqualK3", "a".repeat(64), "a".repeat(64)), 1);
  assert.equal(call2("bytesEqualK3", "a".repeat(64), "a".repeat(63) + "b"), -1);

  // Token/ID/code validators
  assert.equal(call1("isAuditIdK3", "evt-01:ok.a_b"), 1);
  assert.equal(call1("isAuditIdK3", "-bad"), -1);
  assert.equal(call1("isAuditIdK3", "a".repeat(129)), -1);
  assert.equal(call1("isIsoUtcFormatK3", "2026-01-01T00:00:00Z"), 1);
  assert.equal(call1("isIsoUtcFormatK3", "2026-01-01T00:00:00.123Z"), 1);
  assert.equal(call1("isIsoUtcFormatK3", "2026-01-01T00:00:00+00:00"), -1);
  assert.equal(call1("isHex64LowerK3", "0123456789abcdef".repeat(4)), 1);
  assert.equal(call1("isHex64LowerK3", "0123456789ABCDEF".repeat(4)), -1);
  assert.equal(call1("isProofIdK3", "proof-" + "a".repeat(24)), 1);
  assert.equal(call1("isProofIdK3", "proof-" + "A".repeat(24)), -1);
  assert.equal(call1("isDigestNameK3", "@galerina/core-reports:1"), 1);
  assert.equal(call1("isDigestNameK3", "bad name"), -1);
  assert.equal(call1("isDigestVersionK3", "1.2.3-beta+4"), 1);
  assert.equal(call1("isDigestVersionK3", "1.2.3 beta"), -1);
  assert.equal(call1("isRoutePathAsciiK3", "/api/v1/health"), 1);
  assert.equal(call1("isRoutePathAsciiK3", "api/v1"), -1);
  assert.equal(call1("isRoutePathAsciiK3", "/api/v1 bad"), -1);
  assert.equal(call1("isJsIdentifierK3", "_foo$1"), 1);
  assert.equal(call1("isJsIdentifierK3", "1foo"), -1);
  assert.equal(call1("isDiagnosticCodeK3", "FUNGI_REPORT-001"), 1);
  assert.equal(call1("isDiagnosticCodeK3", "1BAD"), -1);
  assert.equal(call1("isPolicyIdK3", "pol.alpha_1-a"), 1);
  assert.equal(call1("isPolicyIdK3", "9bad"), -1);
  assert.equal(call1("isFungiCodeK3", "FUNGI-REPORT-001"), 1);
  assert.equal(call1("isFungiCodeK3", "FUNGI-bad"), -1);
  assert.equal(call1("isFieldNameK3", "field_1"), 1);
  assert.equal(call1("isFieldNameK3", "field-1"), -1);
  assert.equal(call1("isAuditPathValidK3", "audit.jsonl"), 1);
  assert.equal(call1("isAuditPathValidK3", ""), -1);
  assert.equal(call1("isAuditPathValidK3", "bad\0path"), -1);

  // Path classifier
  assert.equal(call1("aiSafePathClass", ""), 0);
  assert.equal(call1("aiSafePathClass", "/etc/passwd"), 1);
  assert.equal(call1("aiSafePathClass", "C:/Users/secret"), 1);
  assert.equal(call1("aiSafePathClass", "~/secret"), 1);
  assert.equal(call1("aiSafePathClass", "file:///etc/passwd"), 1);
  assert.equal(call1("aiSafePathClass", "src/../secret.txt"), 2);
  assert.equal(call1("aiSafePathClass", "src/app.fungi"), 3);
});

test("reports_vocab_and_redaction direct K3 vocabularies, ranks, and secret/field screening", () => {
  const vr = fungi.wasmModules.vocabAndRedaction;
  const enc = new TextEncoder();
  const mem = new Uint8Array(vr.memory.buffer);
  const call1 = (fn, str, ...extra) => {
    const bytes = enc.encode(str);
    mem.set(bytes, 0);
    const out = vr[fn](0, bytes.length, ...extra);
    mem.fill(0, 0, bytes.length);
    return out;
  };

  assert.equal(vr.isRuntimeTargetK3(0, -1), 0);
  assert.equal(vr.containsSecretPatternK3(0, -1), 0);
  assert.equal(vr.isAuditSensitiveFieldNameK3(0, 4, 99), 0);

  assert.equal(call1("isRuntimeAuditStatusK3", "verified"), 1);
  assert.equal(call1("isRuntimeAuditStatusK3", "bogus"), -1);
  assert.equal(call1("isRuntimeTargetK3", "optical_io"), 1);
  assert.equal(call1("isRuntimeTargetK3", "quantum"), -1);
  assert.equal(call1("isHttpMethodK3", "PATCH"), 1);
  assert.equal(call1("isHttpMethodK3", "TRACE"), -1);
  assert.equal(call1("isHoldTopicK3", "scheduler-as-v1"), 1);
  assert.equal(call1("isHoldTopicK3", "other"), -1);
  assert.equal(call1("isHoldAuthorityKeyK3", "vokLease"), 1);
  assert.equal(call1("isHoldAuthorityKeyK3", "topic"), -1);

  assert.equal(call1("sensitivityRankCode", "public"), 0);
  assert.equal(call1("sensitivityRankCode", "secret"), 4);
  assert.equal(call1("sensitivityRankCode", "toString"), -1);
  assert.equal(call1("diagnosticSeverityRankCode", "critical"), 0);
  assert.equal(call1("diagnosticSeverityRankCode", "info"), 3);
  assert.equal(call1("diagnosticSeverityRankCode", "unknown"), -1);

  // Secret pattern screening
  assert.equal(call1("containsSecretPatternK3", "clean audit message"), -1);
  assert.equal(call1("containsSecretPatternK3", "leaked sk_live_abc123"), 1);
  assert.equal(call1("containsSecretPatternK3", "leaked sk_test_999"), 1);
  assert.equal(call1("containsSecretPatternK3", "Authorization: bearer abcdefgh1234"), 1);
  assert.equal(call1("containsSecretPatternK3", "-----BEGIN RSA PRIVATE KEY-----"), 1);
  assert.equal(call1("containsSecretPatternK3", "myBearer token12345678"), -1);

  // Sensitive field-name screening
  assert.equal(call1("isAuditSensitiveFieldNameK3", "apiKey", 1), 1);
  assert.equal(call1("isAuditSensitiveFieldNameK3", "cookieName", 1), -1);
  assert.equal(call1("isAuditSensitiveFieldNameK3", "refreshInterval", 2), -1);
  assert.equal(call1("isAuditSensitiveFieldNameK3", "tokenCount", 2), -1);
  assert.equal(call1("isAuditSensitiveFieldNameK3", "tokenCount", 1), 1);
  assert.equal(call1("isConsoleSensitiveNameK3", "connectionString"), 1);
  assert.equal(call1("isConsoleSensitiveNameK3", "connection_string"), 1);
  assert.equal(call1("isConsoleSensitiveNameK3", "api_key"), 1);
  assert.equal(call1("isConsoleSensitiveNameK3", "displayName"), -1);
});

test("reports_numeric_policy direct K3 Int64 bounds and dump/status limits", () => {
  const np = fungi.wasmModules.numericPolicy;
  assert.equal(np.isBinaryFlag(0), 1);
  assert.equal(np.isBinaryFlag(1), 1);
  assert.equal(np.isBinaryFlag(2), 0);

  assert.equal(np.nonNegativeInt64VerdictK3(1, 0n), 1);
  assert.equal(np.nonNegativeInt64VerdictK3(1, 9007199254740991n), 1);
  assert.equal(np.nonNegativeInt64VerdictK3(1, -1n), -1);
  assert.equal(np.nonNegativeInt64VerdictK3(0, 5n), -1);
  assert.equal(np.nonNegativeInt64VerdictK3(2, 5n), 0);

  assert.equal(np.boundedCountInt64VerdictK3(1, 100000n, 100000n), 1);
  assert.equal(np.boundedCountInt64VerdictK3(1, 100001n, 100000n), -1);
  assert.equal(np.boundedCountInt64VerdictK3(1, -1n, 100000n), -1);
  assert.equal(np.boundedCountInt64VerdictK3(1, 0n, -1n), 0);

  assert.equal(np.boundedItemCountI64(75n, 50n), 50n);
  assert.equal(np.truncatedItemCountI64(75n, 50n), 25n);
  assert.equal(np.truncatedItemCountI64(10n, 50n), 0n);

  assert.equal(np.consoleDumpDepthVerdictK3(3, 4), 1);
  assert.equal(np.consoleDumpDepthVerdictK3(4, 4), -1);
  assert.equal(np.consoleDumpDepthVerdictK3(-1, 4), 0);
  assert.equal(np.consoleDumpKeysVerdictK3(99, 100), 1);
  assert.equal(np.consoleDumpKeysVerdictK3(100, 100), -1);
  assert.equal(np.consoleDumpBytesVerdictK3(4096, 4096), 1);
  assert.equal(np.consoleDumpBytesVerdictK3(4097, 4096), -1);
  assert.equal(np.secretScanDepthVerdictK3(15, 16), 1);
  assert.equal(np.secretScanDepthVerdictK3(16, 16), -1);

  assert.equal(np.reportStatusFromCountsCode(1n, 0n, 0n), 4);
  assert.equal(np.reportStatusFromCountsCode(0n, 1n, 0n), 3);
  assert.equal(np.reportStatusFromCountsCode(0n, 0n, 1n), 2);
  assert.equal(np.reportStatusFromCountsCode(0n, 0n, 0n), 1);
  assert.equal(np.reportStatusFromCountsCode(-1n, 0n, 0n), 0);
});

test("WASM scratch memory is scrubbed to zero after secret & token calls", () => {
  // Exercise both tokenValidators and vocabAndRedaction with sensitive inputs
  assert.equal(fungi.containsSecretMaterial("sk_live_SUPERSECRET12345"), true);
  assert.equal(fungi.containsSecretMaterial("Bearer supersecrettoken987654321"), true);
  assert.equal(fungi.containsSecretMaterial("-----BEGIN RSA PRIVATE KEY-----"), true);
  assert.equal(fungi.isAuditId("evt-secret-check-001"), true);
  assert.equal(fungi.isAuditTimestamp("2026-01-01T00:00:00Z"), true);
  fungi.renderConsoleScope({ apiKey: "secret-val", okField: "safe" });

  const tvMem = new Uint8Array(fungi.wasmModules.tokenValidators.memory.buffer);
  const vrMem = new Uint8Array(fungi.wasmModules.vocabAndRedaction.memory.buffer);
  assert.equal(tvMem.every((b) => b === 0), true, "tokenValidators WASM memory must be scrubbed");
  assert.equal(vrMem.every((b) => b === 0), true, "vocabAndRedaction WASM memory must be scrubbed");
});

test("all 11 archived legacy core-reports test suites pass against the fungi host via redirect-loader", () => {
  const legacyTestDir = path.resolve(HERE, "..", "..", "..", "..", "..", "archive-ts-packages", "galerina-core-reports", "tests");
  const loaderUrl = pathToFileURL(path.join(HERE, "redirect-loader.mjs")).href;
  const hostEntry = path.join(HOST_DIR, "index.mjs");
  const testFiles = fs.readdirSync(legacyTestDir).filter((f) => f.endsWith(".test.mjs")).sort();
  assert.equal(testFiles.length, 11);
  for (const tf of testFiles) {
    const full = path.join(legacyTestDir, tf);
    const res = spawnSync(process.execPath, ["--import", `data:text/javascript,import { register } from "node:module"; register(${JSON.stringify(loaderUrl)});`, "--test", full], {
      env: {
        ...process.env,
        FUNGI_PARITY_PKG: "core-reports",
        FUNGI_PARITY_HOST: hostEntry,
      },
      encoding: "utf8",
    });
    assert.equal(res.status, 0, `Legacy suite ${tf} failed:\n${res.stdout}\n${res.stderr}`);
  }
});
