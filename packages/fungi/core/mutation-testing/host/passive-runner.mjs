// Passive mutation runner for Galerina project modules and user .fungi applications.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { generateMutants, PASSIVE_CLASSES } from "./passive-generate.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const GALERINA_ROOT = path.resolve(HERE, "../../../../..");
export const CONFIG_NAME = "galerina.mutations.json";
const WORKER = path.join(HERE, "passive-worker.mjs");
const GATE_PATH = path.resolve(HERE, "../wasm/passive_mutation_gate.wasm");
const GATE_SOURCE = path.resolve(HERE, "../src/passive-mutation-gate.fungi");
export const GATE_SHA256 = "cfc4abd23ee4081077e79d95ab852bb0e28faa37b9dbce8011adbd9d34bd2c77";
const GATE_SOURCE_SHA256 = "e26de9706f35ae5e243c66846391826dea885735bf861a58cdad57406cd628e4";

export const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const i32 = n => typeof n === "number" && Number.isInteger(n) && !Object.is(n, -0) && n >= -2147483648 && n <= 2147483647;
const identifier = s => typeof s === "string" && /^[A-Za-z][A-Za-z0-9_-]{0,79}$/.test(s);
const flowName = s => typeof s === "string" && /^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(s);

function fail(message) { throw new Error("PASSIVE-MUTATION: " + message); }

function closed(value, required, optional = [], label = "object") {
  if (value === null || typeof value !== "object" || Array.isArray(value)) fail(label + " must be an object");
  for (const key of required) if (!Object.hasOwn(value, key)) fail(label + " missing " + key);
  for (const key of Object.keys(value)) {
    if (!required.includes(key) && !optional.includes(key)) fail(label + " has unknown field " + key);
  }
  return value;
}

// Reject duplicate JSON object keys rather than silently accepting the last value.
export function parseClosedJson(text) {
  const value = JSON.parse(text);
  let i = 0;
  const ws = () => { while (i < text.length && /\s/.test(text[i])) i++; };
  const str = () => {
    const start = i++;
    while (i < text.length) {
      if (text[i] === "\\") { i += 2; continue; }
      if (text[i++] === '"') break;
    }
    return JSON.parse(text.slice(start, i));
  };
  const walk = depth => {
    if (depth > 64) fail("JSON nesting is too deep");
    ws();
    if (text[i] === "{") {
      i++; ws();
      const keys = new Set();
      if (text[i] === "}") { i++; return; }
      while (i < text.length) {
        ws();
        const key = str();
        if (keys.has(key) || ["__proto__", "constructor", "prototype"].includes(key)) fail("duplicate or forbidden JSON key");
        keys.add(key);
        ws(); i++; // colon
        walk(depth + 1); ws();
        if (text[i++] === "}") return;
      }
    } else if (text[i] === "[") {
      i++; ws();
      if (text[i] === "]") { i++; return; }
      while (i < text.length) {
        walk(depth + 1); ws();
        if (text[i++] === "]") return;
      }
    } else if (text[i] === '"') {
      str();
    } else {
      while (i < text.length && !/[\s,\]}]/.test(text[i])) i++;
    }
  };
  walk(0);
  return value;
}

function contained(root, candidate) {
  const rel = path.relative(root, candidate);
  return rel !== "" && rel !== ".." && !rel.startsWith(".." + path.sep) && !path.isAbsolute(rel);
}

function canonicalRoot(root) {
  const absolute = path.resolve(root);
  const st = fs.lstatSync(absolute);
  if (!st.isDirectory() || st.isSymbolicLink()) fail("root must be an ordinary directory");
  return fs.realpathSync.native(absolute);
}

function safeFile(root, relative, extension) {
  if (typeof relative !== "string" || relative.length === 0 || relative.length > 1024) fail("invalid file path");
  if (path.isAbsolute(relative) || path.win32.isAbsolute(relative) || relative.includes("\\") || relative.includes("\0") || relative.includes(":")) {
    fail("file paths must be relative and use forward slashes");
  }
  const parts = relative.split("/");
  for (const part of parts) {
    if (!part || part === "." || part === ".." || part.toLowerCase().startsWith(".env") || part.toLowerCase() === ".git") {
      fail("unsafe file path");
    }
  }
  if (!relative.endsWith(extension)) fail("expected a " + extension + " file");
  let current = root;
  for (let i = 0; i < parts.length; i++) {
    current = path.join(current, parts[i]);
    const st = fs.lstatSync(current);
    if (st.isSymbolicLink()) fail("linked paths are refused");
    if (i < parts.length - 1 && !st.isDirectory()) fail("parent path is not a directory");
  }
  if (!contained(root, current)) fail("file path escapes root");
  const real = fs.realpathSync.native(current);
  if (!contained(root, real)) fail("file path escapes root");
  return current;
}

function readOrdinary(file, limit = 1024 * 1024) {
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.isSymbolicLink() || st.nlink !== 1 || st.size > limit) fail("expected a bounded ordinary file");
  const bytes = fs.readFileSync(file);
  if (bytes.length > limit) fail("file exceeds size limit");
  return bytes;
}

function decode(bytes) {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) fail("UTF-8 BOM is refused");
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export function loadPassiveGate() {
  const bytes = readOrdinary(GATE_PATH);
  if (digest(bytes) !== GATE_SHA256 || digest(readOrdinary(GATE_SOURCE)) !== GATE_SOURCE_SHA256) {
    fail("classification gate pin mismatch");
  }
  const module = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(module).length !== 0) fail("classification gate has imports");
  return new WebAssembly.Instance(module, {}).exports;
}

export function validatePassiveConfig(config) {
  closed(config, ["schema", "targets"], ["timeoutMs"], "configuration");
  if (config.schema !== "galerina.passive-mutations.v1") fail("unsupported configuration schema");
  const timeoutMs = config.timeoutMs ?? 15000;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000) fail("timeoutMs must be from 1 to 120000");
  if (!Array.isArray(config.targets) || config.targets.length < 1 || config.targets.length > 32) fail("targets must contain 1 to 32 entries");
  const targetIds = new Set();
  for (const target of config.targets) {
    closed(target, ["id", "source", "tests"], ["mutants", "generate", "requireAllClasses"], "target");
    if (!identifier(target.id) || targetIds.has(target.id)) fail("invalid or duplicate target id");
    targetIds.add(target.id);
    if (typeof target.source !== "string") fail("target source must be a path");
    if (!Array.isArray(target.tests) || target.tests.length < 1 || target.tests.length > 256) fail("tests must contain 1 to 256 behavioural assertions");
    for (const t of target.tests) {
      closed(t, ["flow", "args", "expected"], [], "behavioural test");
      if (!flowName(t.flow) || !Array.isArray(t.args) || t.args.length > 32 || !t.args.every(i32) || !i32(t.expected)) {
        fail("invalid behavioural test");
      }
    }
    if (target.requireAllClasses !== undefined && typeof target.requireAllClasses !== "boolean") fail("requireAllClasses must be boolean");
    if (target.generate !== undefined) {
      closed(target.generate, [], ["limit"], "generate");
      const limit = target.generate.limit ?? 12;
      if (!Number.isInteger(limit) || limit < 1 || limit > 128) fail("generate.limit must be from 1 to 128");
    }
    if (target.mutants !== undefined) {
      if (!Array.isArray(target.mutants) || target.mutants.length > 256) fail("mutants must be an array of at most 256 entries");
      const ids = new Set();
      for (const m of target.mutants) {
        closed(m, ["id", "claim", "faultClass", "kind", "find", "replace"], ["reason"], "mutant");
        if (!identifier(m.id) || ids.has(m.id) || m.id.startsWith("auto-")) fail("invalid, reserved or duplicate mutant id");
        ids.add(m.id);
        if (typeof m.claim !== "string" || !m.claim.trim() || m.claim.length > 200) fail("mutant requires a claim");
        if (!PASSIVE_CLASSES.includes(m.faultClass)) fail("unknown fault class");
        if (!["behavioral", "equivalent"].includes(m.kind)) fail("mutant kind must be behavioral or equivalent");
        if (typeof m.find !== "string" || !m.find.length || m.find.length > 8192 ||
            typeof m.replace !== "string" || m.replace.length > 8192 || m.find === m.replace) fail("invalid mutant edit");
        if (m.kind === "equivalent") {
          if (typeof m.reason !== "string" || !m.reason.trim() || m.reason.length > 1000) fail("equivalent mutant requires a reason");
        } else if (m.reason !== undefined) fail("reason is only valid for equivalent mutants");
      }
    }
  }
  return config;
}

function workerEnvironment() {
  const env = {};
  for (const key of ["SystemRoot", "SYSTEMROOT", "WINDIR", "PATH", "Path", "TEMP", "TMP", "TMPDIR", "HOME", "USERPROFILE"]) {
    if (typeof process.env[key] === "string") env[key] = process.env[key];
  }
  return env;
}

class WorkerSession {
  constructor(workerPath = WORKER) {
    this.workerPath = workerPath;
    this.child = null;
    this.sequence = 0;
  }

  start() {
    const child = fork(this.workerPath, [], {
      cwd: os.tmpdir(),
      env: workerEnvironment(),
      execArgv: [],
      stdio: ["ignore", "ignore", "ignore", "ipc"],
      windowsHide: true,
      serialization: "json",
    });
    this.child = child;
    child.on("error", () => {});
    return child;
  }

  async stop() {
    const child = this.child;
    this.child = null;
    if (!child) return;
    if (child.exitCode !== null || child.signalCode !== null) return;
    await new Promise(resolve => {
      child.once("exit", resolve);
      child.kill("SIGKILL");
    });
  }

  async run(job, timeoutMs, signal) {
    if (signal?.aborted) return { status: "cancelled" };
    const child = this.child ?? this.start();
    const id = ++this.sequence;
    const result = await new Promise(resolve => {
      let done = false;
      const finish = value => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        child.off("message", onMessage);
        child.off("exit", onExit);
        child.off("error", onError);
        signal?.removeEventListener("abort", onAbort);
        resolve(value);
      };
      const onMessage = message => {
        if (!message || message.id !== id || !message.result || typeof message.result !== "object") {
          finish({ status: "protocol-error" });
          return;
        }
        finish(message.result);
      };
      const onExit = () => finish({ status: "worker-crash" });
      const onError = () => finish({ status: "worker-crash" });
      const onAbort = () => finish({ status: "cancelled" });
      const timer = setTimeout(() => finish({ status: "timeout" }), timeoutMs);
      child.on("message", onMessage);
      child.on("exit", onExit);
      child.on("error", onError);
      signal?.addEventListener("abort", onAbort, { once: true });
      try {
        child.send({ id, job }, error => { if (error) finish({ status: "worker-crash" }); });
      } catch {
        finish({ status: "worker-crash" });
      }
    });
    if (["timeout", "worker-crash", "protocol-error", "cancelled"].includes(result.status)) await this.stop();
    return result;
  }
}

function validObservation(result, tests) {
  return result?.status === "ok" &&
    Array.isArray(result.values) && result.values.length === tests.length && result.values.every(i32) &&
    Array.isArray(result.signatures) && result.signatures.length === tests.length &&
    result.signatures.every(s => typeof s === "string");
}

export function classifyPassiveObservation(gate, kind, tests, baseline, mutant, cancelled = false) {
  const unresolved = reason => ({ verdict: 0, reason, failedTests: [] });
  try {
    if (cancelled) return unresolved("cancelled");
    if (!validObservation(baseline, tests)) return unresolved("baseline-" + (baseline?.status && baseline.status !== "ok" ? baseline.status : "invalid"));
    if (baseline.values.some((v, i) => v !== tests[i].expected)) return unresolved("baseline-assertion-failed");
    if (!validObservation(mutant, tests)) {
      const known = ["compile-error", "timeout", "worker-crash", "runtime-error", "signature-error", "cancelled", "protocol-error", "invalid-edit"];
      return unresolved(known.includes(mutant?.status) ? mutant.status : "unclassified");
    }
    if (baseline.signatures.some((s, i) => s !== mutant.signatures[i])) return unresolved("signature-error");
    let folded;
    const failedTests = [];
    for (let i = 0; i < tests.length; i++) {
      const assertion = gate.passiveMutationAssertK3(baseline.values[i], mutant.values[i], tests[i].expected);
      if (assertion === 1) failedTests.push(i);
      folded = i === 0 ? assertion : gate.passiveMutationFoldK3(folded, assertion);
    }
    const control = gate.passiveMutationControlK3(cancelled ? 1 : 0, 1, 1);
    const verdict = gate.passiveMutationVerdictK3(kind === "behavioral" ? 1 : kind === "equivalent" ? 2 : 0, control, folded, tests.length);
    if (![1, 0, -1].includes(verdict)) return unresolved("unclassified");
    if (verdict === 0) return unresolved("unclassified");
    const reason = kind === "equivalent"
      ? (verdict === 1 ? "equivalent-consistent" : "equivalent-disproved")
      : (verdict === 1 ? "behavioral-assertion-failed" : "behavioral-tests-passed");
    return { verdict, reason, failedTests };
  } catch {
    return unresolved("unclassified");
  }
}

function occurrences(text, find) {
  let n = 0;
  for (let at = text.indexOf(find); at !== -1; at = text.indexOf(find, at + 1)) n++;
  return n;
}

function applyMutant(text, mutant) {
  if (Number.isInteger(mutant.start) && Number.isInteger(mutant.end)) {
    return text.slice(0, mutant.start) + mutant.replacement + text.slice(mutant.end);
  }
  if (occurrences(text, mutant.find) !== 1) return null;
  const at = text.indexOf(mutant.find);
  return text.slice(0, at) + mutant.replace + text.slice(at + mutant.find.length);
}

function statusName(kind, verdict) {
  if (verdict === 0) return "UNRESOLVED";
  if (kind === "equivalent") return verdict === 1 ? "CONSISTENT" : "DISPROVED";
  return verdict === 1 ? "KILLED" : "SURVIVED";
}

export function loadPassiveConfig(rootInput, configName = CONFIG_NAME) {
  const root = canonicalRoot(rootInput);
  const file = safeFile(root, configName, ".json");
  const bytes = readOrdinary(file);
  const config = validatePassiveConfig(parseClosedJson(decode(bytes)));
  return { root, file, bytes, config };
}

export function existsEntry(file) {
  try { fs.lstatSync(file); return true; }
  catch (error) { if (error.code === "ENOENT") return false; throw error; }
}

// Internal worker override is used only by failure-path tests; configuration cannot select code.
export async function runPassiveMutations(options) {
  const started = Date.now();
  const snapshots = new Map();
  const behavioral = { total: 0, killed: 0, survived: 0, unresolved: 0, results: [] };
  const equivalent = { total: 0, consistent: 0, disproved: 0, unresolved: 0, results: [] };
  const errors = [];
  const targets = [];
  const baselineResults = [];
  let gate;
  let session;
  let cleanupOk = true;
  let tempDirectories = 0;
  let changed = false;
  let root;

  const verify = () => {
    for (const [file, snapshot] of snapshots) {
      try {
        const current = safeFile(root, snapshot.relative, snapshot.extension);
        if (current !== file || digest(readOrdinary(current)) !== snapshot.sha256) changed = true;
      } catch {
        changed = true;
      }
    }
    return !changed;
  };
  const snapshot = (relative, extension) => {
    const file = safeFile(root, relative, extension);
    const bytes = readOrdinary(file);
    if (snapshots.has(file)) {
      if (snapshots.get(file).sha256 !== digest(bytes)) { changed = true; fail("input changed while reading"); }
    } else snapshots.set(file, { relative, extension, sha256: digest(bytes) });
    return bytes;
  };

  try {
    gate = loadPassiveGate();
    root = canonicalRoot(options.root);
    let config;
    if (options.configName !== undefined) {
      const bytes = snapshot(options.configName, ".json");
      config = validatePassiveConfig(parseClosedJson(decode(bytes)));
    } else {
      config = validatePassiveConfig(structuredClone(options.config));
    }
    if (options.selectSource !== undefined) {
      const selected = config.targets.filter(t => path.resolve(root, t.source) === path.resolve(root, options.selectSource));
      if (selected.length === 0) throw new Error("configuration contains no target for " + options.selectSource);
      config = { ...config, targets: selected };
    }
    const timeoutMs = options.timeoutMs ?? config.timeoutMs ?? 15000;
    if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000) fail("invalid timeout");
    const tempBase = fs.realpathSync.native(os.tmpdir());
    if (tempBase === root || contained(root, tempBase)) fail("temporary directory must be outside the tested root");

    const prepared = [];
    for (const target of config.targets) {
      const bytes = snapshot(target.source, ".fungi");
      const original = decode(bytes);
      const text = original.replaceAll("\r\n", "\n");
      const generated = target.generate !== undefined || target.mutants === undefined
        ? generateMutants(text, { limit: target.generate?.limit ?? 12 })
        : [];
      const mutants = [...(target.mutants ?? []), ...generated];
      if (mutants.length === 0) errors.push(target.id + ": no mutants");
      if (mutants.length > 256) fail("too many mutants for " + target.id);
      const missingClasses = PASSIVE_CLASSES.filter(c => !mutants.some(m => m.kind === "behavioral" && m.faultClass === c));
      for (const m of mutants) {
        if (gate.passiveMutationClassK3(PASSIVE_CLASSES.indexOf(m.faultClass) + 1) !== 1) fail("invalid fault class");
      }
      if (target.requireAllClasses && missingClasses.length) errors.push(target.id + ": missing fault classes " + missingClasses.join(", "));
      prepared.push({ target, text, mutants });
      targets.push({
        id: target.id,
        source: target.source,
        mutants: mutants.length,
        missingClasses,
      });
    }

    session = new WorkerSession(options.workerPathForTesting ?? WORKER);
    const isolated = async (text, tests) => {
      const dir = fs.mkdtempSync(path.join(tempBase, "galerina-passive-mut-"));
      tempDirectories++;
      try {
        const file = path.join(dir, "case.fungi");
        fs.writeFileSync(file, text, { encoding: "utf8", flag: "wx", mode: 0o600 });
        return await session.run({ file, tests }, timeoutMs, options.signal);
      } finally {
        try {
          fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
          if (fs.existsSync(dir)) cleanupOk = false;
        } catch {
          cleanupOk = false;
        }
      }
    };

    for (const { target, text, mutants } of prepared) {
      let baseline = { status: "cancelled" };
      if (!options.signal?.aborted && verify()) baseline = await isolated(text, target.tests);
      if (options.baselineOnly === true) {
        const passed = validObservation(baseline, target.tests) &&
          baseline.values.every((v, i) => v === target.tests[i].expected);
        baselineResults.push({ target: target.id, passed, assertions: target.tests.length });
        if (!passed) errors.push(target.id + ": baseline behavioural tests did not pass");
        continue;
      }
      for (const mutant of mutants) {
        let result;
        if (!verify()) {
          result = { verdict: 0, reason: "source-changed", failedTests: [] };
        } else if (options.signal?.aborted) {
          result = { verdict: 0, reason: "cancelled", failedTests: [] };
        } else {
          const edited = applyMutant(text, mutant);
          let observation;
          if (edited === null || edited === text) observation = { status: "invalid-edit" };
          else observation = await isolated(edited, target.tests);
          result = classifyPassiveObservation(gate, mutant.kind, target.tests, baseline, observation, options.signal?.aborted === true);
          if (!verify()) result = { verdict: 0, reason: "source-changed", failedTests: [] };
        }
        const record = {
          target: target.id,
          id: mutant.id,
          claim: mutant.claim,
          faultClass: mutant.faultClass,
          kind: mutant.kind,
          status: statusName(mutant.kind, result.verdict),
          verdict: result.verdict,
          reason: result.reason,
          failedTests: result.failedTests,
          ...(mutant.kind === "equivalent" ? { equivalenceReason: mutant.reason } : {}),
        };
        const bucket = mutant.kind === "equivalent" ? equivalent : behavioral;
        bucket.total++;
        bucket.results.push(record);
        if (result.verdict === 0) bucket.unresolved++;
        else if (mutant.kind === "equivalent") {
          if (result.verdict === 1) equivalent.consistent++;
          else equivalent.disproved++;
        } else if (result.verdict === 1) behavioral.killed++;
        else behavioral.survived++;
        // Yield between sequential mutants so other desktop work can run.
        await new Promise(resolve => setTimeout(resolve, 2));
      }
    }
  } catch (error) {
    errors.push(error instanceof Error ? error.message : "mutation run failed");
  } finally {
    if (session) {
      try { await session.stop(); }
      catch { cleanupOk = false; }
    }
    if (root) verify();
  }

  let verdict = 0;
  try {
    if (gate) {
      const integrity = changed ? -1 : cleanupOk && snapshots.size > 0 ? 1 : 0;
      verdict = gate.passiveMutationAdmitK3(behavioral.total, behavioral.unresolved + equivalent.unresolved, integrity);
      for (const record of [...behavioral.results, ...equivalent.results]) {
        verdict = gate.passiveMutationCombineK3(verdict, record.verdict);
      }
      if (options.baselineOnly === true) {
        verdict = baselineResults.length > 0 && baselineResults.length === targets.length &&
          baselineResults.every(r => r.passed) ? 1 : 0;
        verdict = gate.passiveMutationCombineK3(verdict, integrity);
      }
      if (errors.length || options.signal?.aborted) verdict = gate.passiveMutationCombineK3(verdict, 0);
    }
  } catch {
    verdict = 0;
  }
  const claims = [];
  for (const record of [...behavioral.results, ...equivalent.results]) {
    let claim = claims.find(c => c.target === record.target && c.claim === record.claim);
    if (!claim) {
      claim = { target: record.target, claim: record.claim, behavioral: [], equivalent: [] };
      claims.push(claim);
    }
    claim[record.kind].push({ id: record.id, faultClass: record.faultClass, status: record.status });
  }
  return {
    schema: "galerina.passive-mutations.report.v1",
    verdict,
    status: verdict === 1 ? "PASS" : verdict === -1 ? "FAIL" : "UNRESOLVED",
    behavioral,
    equivalent,
    claims,
    targets,
    errors,
    integrity: {
      sourcesUnchanged: snapshots.size > 0 && !changed,
      temporaryDirectoriesRemoved: cleanupOk,
      temporaryDirectories: tempDirectories,
      files: [...snapshots.values()].map(s => ({ path: s.relative, sha256: s.sha256 })),
    },
    ...(options.baselineOnly === true ? { baselineOnly: true, baselineResults } : {}),
    durationMs: Date.now() - started,
  };
}

export function combinePassiveReports(reports) {
  if (!Array.isArray(reports) || reports.length === 0) return 0;
  try {
    const gate = loadPassiveGate();
    let verdict = reports[0].verdict;
    for (let i = 1; i < reports.length; i++) verdict = gate.passiveMutationCombineK3(verdict, reports[i].verdict);
    return [1, 0, -1].includes(verdict) ? verdict : 0;
  } catch {
    return 0;
  }
}

export function formatPassiveReport(report) {
  if (report.baselineOnly) {
    const lines = ["Behavioural tests: " + report.status + " (mutation testing disabled by --no-mutations)"];
    for (const r of report.baselineResults) lines.push("  " + r.target + ": " + (r.passed ? "passed" : "failed") + " (" + r.assertions + " assertions)");
    for (const error of report.errors) lines.push("  Error: " + error);
    lines.push("  Sources unchanged: " + report.integrity.sourcesUnchanged + "; temporary directories removed: " + report.integrity.temporaryDirectoriesRemoved);
    return lines.join("\n") + "\n";
  }
  const b = report.behavioral;
  const e = report.equivalent;
  const lines = [
    "Passive mutation testing: " + report.status,
    "  Behavioral mutants: " + b.killed + " killed, " + b.survived + " survived, " + b.unresolved + " unresolved (" + b.total + " total)",
    "  Equivalent mutants: " + e.consistent + " consistent, " + e.disproved + " disproved, " + e.unresolved + " unresolved (" + e.total + " total)",
  ];
  for (const r of [...b.results, ...e.results]) {
    if (r.verdict !== 1) lines.push("  " + r.status + " " + r.target + "/" + r.id + " [" + r.claim + "; " + r.faultClass + "]: " + r.reason);
  }
  for (const error of report.errors) lines.push("  Error: " + error);
  lines.push("  Sources unchanged: " + report.integrity.sourcesUnchanged + "; temporary directories removed: " + report.integrity.temporaryDirectoriesRemoved);
  return lines.join("\n") + "\n";
}
