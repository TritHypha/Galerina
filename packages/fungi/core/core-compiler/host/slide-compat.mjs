// slide-compat.mjs - Pinned, fail-closed SLIDE V2-A/C/D compatibility verifier.
// Runs a fixed verification suite only. It never exposes raw execution and releases no authority.
import crypto from "node:crypto";
import fs from "node:fs";
import { isProxy } from "node:util/types";

export const SLIDE_COMPAT_WASM_PIN = Object.freeze({
  file: "compiler_slide_compat_policy.wasm",
  bytes: 560,
  sha256: "51538784e951f8eba202abc5139f6ae4077c54804649ffaeadb98feecb9f47f5",
  imports: 0,
});

const POLICY_PINS = Object.freeze([
  Object.freeze(["src/compiler_slide_compat_policy.fungi", 3236, "4920eb62be70bea01eec4f5e43b76a6d1fc5ea82843281d92c37ff14d214fead"]),
  Object.freeze(["wasm/compiler_slide_compat_policy.wat", 4794, "ea5806170924ca492d5fd0d30c0169441d578dd188afb37d2da8b88e9411ea7a"]),
  Object.freeze(["wasm/compiler_slide_compat_policy.wasm", SLIDE_COMPAT_WASM_PIN.bytes, SLIDE_COMPAT_WASM_PIN.sha256]),
  Object.freeze(["wasm/slide-compat-manifest.json", 961, "9628802ada485a5199127b756ad24d8c2fd81074acb19baf49efc5b222103040"]),
]);
const FIXTURE_SHA256 = "5e621d60d274eac5647982a249d9a216bd4eb5852bb0c192770e2c41534d12c1";
const FORBIDDEN_PUBLIC = Object.freeze([
  "executeFlow", "executeFlowSync", "tryPureFlowSync", "executeWASMFlow",
  "admitAndInstantiate", "invokeAdmittedExport", "createHostRuntime",
]);
export const SLIDE_COMPAT_DEFAULT_BUDGETS = Object.freeze({ steps: 112, copies: 4096, depth: 4, memory: 12, guards: 1 });
const BUDGET_KEYS = Object.freeze(["steps", "copies", "depth", "memory", "guards"]);

const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const isK3 = (v) => v === -1 || v === 0 || v === 1;
const int = (value) => ({ __tag: "int", value });
const isInt32 = (v) => typeof v === "number" && Number.isInteger(v) && !Object.is(v, -0) && v >= -2147483648 && v <= 2147483647;

function record(v) {
  if (v === null || typeof v !== "object" || isProxy(v) || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}

// Capture a closed record once without invoking getters or proxy traps.
function closed(v, keys) {
  if (v === undefined) return { state: 0, values: Object.create(null) };
  if (!record(v)) return { state: -1, values: Object.create(null) };
  const values = Object.create(null);
  let state = 1;
  for (const k of Reflect.ownKeys(v)) {
    if (typeof k !== "string" || !keys.includes(k)) { state = -1; continue; }
    const d = Object.getOwnPropertyDescriptor(v, k);
    if (!d || !("value" in d) || !d.enumerable) { state = -1; continue; }
    values[k] = d.value;
  }
  return { state, values };
}

function meet(a, b) {
  if (!isK3(a) || !isK3(b) || a === -1 || b === -1) return -1;
  if (a === 0 || b === 0) return 0;
  return 1;
}

export function loadSlideCompatPolicy() {
  let wasm;
  for (const [rel, bytes, digest] of POLICY_PINS) {
    const data = fs.readFileSync(new URL("../" + rel, import.meta.url));
    if ((bytes !== 0 && data.length !== bytes) || sha(data) !== digest) throw new Error("SLIDE_COMPAT_POLICY_INTEGRITY");
    if (rel === "wasm/compiler_slide_compat_policy.wasm") wasm = data;
  }
  const mod = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(mod).length !== 0) throw new Error("SLIDE_COMPAT_POLICY_IMPORTS");
  return new WebAssembly.Instance(mod).exports;
}

function call(ex, name, args) {
  const fn = ex[name];
  if (typeof fn !== "function" || fn.length !== args.length) throw new Error("SLIDE_COMPAT_POLICY_EXPORT");
  for (const a of args) if (!isInt32(a)) throw new Error("SLIDE_COMPAT_POLICY_INPUT");
  const out = fn(...args);
  if (!isK3(out)) throw new Error("SLIDE_COMPAT_POLICY_OUTPUT");
  return out;
}

function scrub(ex) {
  if (ex && ex.memory instanceof WebAssembly.Memory) new Uint8Array(ex.memory.buffer).fill(0);
}

export function checkPassivePublicCompiler(compiler) {
  if (compiler === undefined || compiler === null) return 0;
  if ((typeof compiler !== "object" && typeof compiler !== "function") || isProxy(compiler)) return -1;
  try {
    for (const name of FORBIDDEN_PUBLIC) {
      if (name in compiler) return -1;
    }
    if (typeof compiler.run !== "function") return 0;
    return 1;
  } catch {
    return -1;
  }
}

function flowHeader(text, name) {
  const marker = "pure flow " + name + "(";
  const start = text.indexOf(marker);
  if (start < 0 || text.indexOf(marker, start + marker.length) >= 0) return "";
  const end = text.indexOf("contract", start);
  if (end < 0) return "";
  return text.slice(start, end);
}

export function inspectSlideCompatSources(sources) {
  if (!Array.isArray(sources)) return Object.freeze({ optionReaders: 0, sentinelFree: 0, sourceBinding: 0 });
  const readers = [
    ["slide-v2a-runtime.fungi", "slideV2AStoreRead"],
    ["slide-v2c-runtime.fungi", "slideV2CRuntimeRead"],
    ["slide-v2d-runtime.fungi", "slideV2DRuntimeRead"],
  ];
  let optionReaders = 1;
  let sentinelFree = 1;
  for (const [file, reader] of readers) {
    const matches = sources.filter((s) => s && s.file === file);
    if (matches.length === 0) { optionReaders = meet(optionReaders, 0); sentinelFree = meet(sentinelFree, 0); continue; }
    if (matches.length !== 1 || typeof matches[0].text !== "string") { optionReaders = -1; sentinelFree = -1; continue; }
    const text = matches[0].text;
    const header = flowHeader(text, reader);
    const arrow = header.lastIndexOf("->");
    if (arrow < 0 || header.slice(arrow + 2).trim() !== "Option<Int>") optionReaders = -1;
    if (text.split("_").join("").includes("2147483649")) sentinelFree = -1;
  }
  return Object.freeze({ optionReaders, sentinelFree });
}

function field(v, name) {
  if (!v || v.__tag !== "record" || !(v.fields instanceof Map) || !v.fields.has(name)) {
    throw new Error("SLIDE_COMPAT_RESULT");
  }
  return v.fields.get(name);
}

function scalar(v, tag) {
  if (!v || v.__tag !== tag) throw new Error("SLIDE_COMPAT_RESULT");
  return v.value;
}

function flatten(v) {
  if (!v || v.__tag !== "record" || !(v.fields instanceof Map)) throw new Error("SLIDE_COMPAT_RESULT");
  const out = Object.create(null);
  for (const [name, value] of v.fields) {
    if (name === "decision") continue;
    if (!value || !["int", "string", "bool"].includes(value.__tag)) throw new Error("SLIDE_COMPAT_RESULT");
    out[name] = value.value;
  }
  return out;
}

function same(a, b) {
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  const ak = Object.keys(a).sort();
  const bk = Object.keys(b).sort();
  if (ak.length !== bk.length) return false;
  for (let i = 0; i < ak.length; i++) {
    if (ak[i] !== bk[i] || !Object.is(a[ak[i]], b[ak[i]])) return false;
  }
  return true;
}

function matches(actual, expected) {
  for (const k of Object.keys(expected)) {
    if (!Object.hasOwn(actual, k) || !Object.is(actual[k], expected[k])) return false;
  }
  return true;
}

function blocked(verdict, reason, executed = false) {
  return Object.freeze({ verdict, admitted: false, executed, authorityReleased: false, checks: Object.freeze([]), reasons: Object.freeze([reason]) });
}

async function authorize(fn, phase, binding, nonces) {
  if (fn === undefined) return 0;
  const challenge = Object.freeze({
    action: "slide-compat-verify",
    phase,
    nonce: crypto.randomBytes(32).toString("hex"),
    sourceHash: binding.sourceHash,
    artifactHash: binding.artifactHash,
  });
  if (nonces.includes(challenge.nonce)) return -1;
  nonces.push(challenge.nonce);
  try {
    const response = await fn(challenge);
    if (response === undefined) return 0;
    const c = closed(response, ["authorizationK3", "action", "phase", "nonce", "sourceHash", "artifactHash"]);
    let state = c.state;
    const g = c.values;
    state = meet(state, g.authorizationK3 === undefined ? 0 : (isK3(g.authorizationK3) ? g.authorizationK3 : -1));
    for (const k of ["action", "phase", "nonce", "sourceHash", "artifactHash"]) {
      state = meet(state, g[k] === undefined ? 0 : (g[k] === challenge[k] ? 1 : -1));
    }
    return state;
  } catch {
    return -1;
  }
}

function slotObservation(v) {
  if (v && v.__tag === "none" && Object.keys(v).length === 1) return { encoding: 1, present: 0, value: 0 };
  if (v && v.__tag === "some" && Object.keys(v).length === 2 && v.value && v.value.__tag === "int" && isInt32(v.value.value)) {
    return { encoding: 1, present: 1, value: v.value.value };
  }
  return { encoding: -1, present: -1, value: 0 };
}

// Verify the fixed compatibility suite. Authorization is requested twice with
// distinct nonces: before any runtime execution and before releasing the result.
export async function runSlideCompatibility(request) {
  let ex;
  let runtime;
  let executed = false;
  try {
    const top = closed(request, ["authorize", "budgets"]);
    if (top.state === -1) return blocked(-1, "INPUT_INVALID");
    const req = top.values;
    if (req.authorize !== undefined && (typeof req.authorize !== "function" || isProxy(req.authorize))) {
      return blocked(-1, "INPUT_INVALID");
    }
    const budgets = req.budgets === undefined ? SLIDE_COMPAT_DEFAULT_BUDGETS : undefined;
    let budget;
    if (budgets) budget = budgets;
    else {
      const b = closed(req.budgets, BUDGET_KEYS);
      if (b.state !== 1) return blocked(-1, "BUDGET_INVALID");
      budget = b.values;
      for (const k of BUDGET_KEYS) if (budget[k] === undefined) return blocked(0, "BUDGET_MISSING");
    }
    for (const k of BUDGET_KEYS) if (!isInt32(budget[k])) return blocked(-1, "BUDGET_INVALID");

    try { ex = loadSlideCompatPolicy(); }
    catch { return blocked(-1, "POLICY_INTEGRITY"); }

    const budgetK3 = call(ex, "scBudgetK3", BUDGET_KEYS.map((k) => budget[k]));
    if (budgetK3 !== 1) return blocked(budgetK3, "BUDGET_INVALID");

    let backend;
    try { backend = await import("../wasm/slide-compat-backend.mjs"); }
    catch { return blocked(0, "BACKEND_UNAVAILABLE"); }

    const publicK3 = checkPassivePublicCompiler(await backend.publicCompiler());
    if (publicK3 !== 1) return blocked(publicK3, "PASSIVE_PUBLIC_BOUNDARY");

    const sources = backend.readRuntimeSources();
    const inspected = inspectSlideCompatSources(sources);
    let sourceBinding = 1;
    if (!Array.isArray(sources) || sources.length !== backend.RUNTIME_PINS.length) sourceBinding = -1;
    else {
      for (let i = 0; i < sources.length; i++) {
        const pin = backend.RUNTIME_PINS[i];
        const s = sources[i];
        if (!s || s.file !== pin.file || typeof s.text !== "string") { sourceBinding = -1; break; }
        const bytes = Buffer.from(s.text, "utf8");
        if (bytes.length !== pin.bytes || sha(bytes) !== pin.sha256) sourceBinding = -1;
      }
    }

    const fixtureBytes = Buffer.from(backend.readFixtures());
    let fixtureBinding = sha(fixtureBytes) === FIXTURE_SHA256 ? 1 : -1;
    let fixtures;
    let reference;
    if (fixtureBinding === 1) {
      fixtures = JSON.parse(fixtureBytes.toString("utf8"));
      reference = await backend.independentReference();
      if (reference === undefined) fixtureBinding = 0;
      else if (
        !Buffer.from(reference.v2c).equals(Buffer.from(fixtures.v2c.hex, "hex")) ||
        !Buffer.from(reference.v2d).equals(Buffer.from(fixtures.v2d.hex, "hex"))
      ) fixtureBinding = -1;
    }

    const binding = {
      sourceHash: sha(JSON.stringify(sources.map((s) => [s.file, sha(Buffer.from(s.text, "utf8"))]))),
      artifactHash: sha(JSON.stringify([SLIDE_COMPAT_WASM_PIN.sha256, sha(fixtureBytes), BUDGET_KEYS.map((k) => budget[k])])),
    };
    const nonces = [];
    const firstAuth = await authorize(req.authorize, "execute", binding, nonces);
    const admission = call(ex, "scAdmissionK3", [
      publicK3, inspected.optionReaders, inspected.sentinelFree, sourceBinding,
      fixtureBinding, 1, budgetK3, firstAuth,
    ]);
    if (admission !== 1) {
      let reason = "ADMISSION_WITHHELD";
      if (inspected.optionReaders !== 1 || inspected.sentinelFree !== 1) reason = "OPTION_ENCODING";
      if (reason === "ADMISSION_WITHHELD" && sourceBinding !== 1) reason = "SOURCE_BINDING";
      if (reason === "ADMISSION_WITHHELD" && fixtureBinding !== 1) reason = "FIXTURE_BINDING";
      if (reason === "ADMISSION_WITHHELD" && firstAuth !== 1) reason = "AUTHORIZATION";
      return blocked(admission, reason);
    }

    runtime = await backend.prepareRuntime(sources);
    executed = true;
    const checks = [];
    let verification = 1;
    let authorityWithheld = 1;
    const check = (name, ok) => {
      const verdict = ok === true ? 1 : -1;
      checks.push(Object.freeze({ name, verdict }));
      verification = call(ex, "scAndK3", [verification, verdict]);
    };
    const runFlow = (name, entries = []) => runtime.execute(name, entries);

    const profiles = [
      ["V2-A", "emptySLIDEV2AValueStore", "slideV2AStoreValue", "slideV2AStoreRead", "malformedV2AStoreForTest", false],
      ["V2-C", "emptySLIDEV2CRuntimeStore", "slideV2CRuntimeStoreValue", "slideV2CRuntimeRead", "malformedV2CStoreForTest", true],
      ["V2-D", "emptySLIDEV2DRuntimeStore", "slideV2DRuntimeStoreValue", "slideV2DRuntimeRead", "malformedV2DStoreForTest", true],
    ];
    for (const [profile, emptyName, storeName, readName, malformedName, hasFailure] of profiles) {
      const empty = await runFlow(emptyName);
      for (const value of [-2147483648, -2147483647, -1, 0, 1, 2147483646, 2147483647]) {
        const carrier = call(ex, "scInt32K3", [isInt32(value) ? 1 : -1]);
        const args = [["store", empty], ["resultId", int(0)], ["value", int(value)]];
        if (hasFailure) args.push(["failureId", int(0)]);
        const stored = await runFlow(storeName, args);
        const observed = slotObservation(await runFlow(readName, [["store", stored], ["resultId", int(0)]]));
        const verdict = call(ex, "scSlotK3", [observed.encoding, observed.present, 1, observed.value, value]);
        check(profile + " present " + String(value), carrier === 1 && verdict === 1);
      }
      for (const id of [-1, 0, 47, 48]) {
        const observed = slotObservation(await runFlow(readName, [["store", empty], ["resultId", int(id)]]));
        check(profile + " absent " + String(id), call(ex, "scSlotK3", [observed.encoding, observed.present, 0, observed.value, 0]) === 1);
      }
      const malformed = await runFlow(malformedName);
      const observed = slotObservation(await runFlow(readName, [["store", malformed], ["resultId", int(0)]]));
      check(profile + " malformed", call(ex, "scSlotK3", [observed.encoding, observed.present, 0, observed.value, 0]) === 1);
    }

    const body = (hex) => ({ __tag: "bytes", value: Uint8Array.from(Buffer.from(hex, "hex")) });
    const cHex = fixtures.v2c.hex;
    const dHex = fixtures.v2d.hex;

    const observe = (value) => {
      const out = flatten(value);
      if (out.authorityReleased !== false) authorityWithheld = -1;
      return out;
    };

    const importedC = await runFlow("decodeSLIDEV2CProgram", [["bytes", body(cHex)]]);
    const decisionC = field(importedC, "decision");
    const verdictC = field(decisionC, "verdict");
    check("V2-C independent fixture admitted", verdictC && verdictC.value === 1 &&
      scalar(field(importedC, "consumed"), "int") === 732 &&
      scalar(field(importedC, "authorityReleased"), "bool") === false);

    const executeC = (index) => runFlow("executeSLIDEV2CWithAllBudgets", [
      ["body", body(cHex)], ["checkedIndex", int(index)],
      ["runtimeStepBudget", int(Math.min(96, budget.steps))],
      ["runtimeCopyBudget", int(budget.copies)],
      ["runtimeDepthBudget", int(budget.depth)],
    ]);
    const cSuccess = observe(await executeC(2));
    check("V2-C success", matches(cSuccess, { status: "SUCCEEDED", value: 8, failureId: 0, steps: 15, copiedBytes: 56, authorityReleased: false }));
    for (const index of [-1, 3, -2147483648, 2147483647]) {
      const out = observe(await executeC(index));
      check("V2-C bounds " + String(index), matches(out, { status: "FAILED", value: 0, failureId: 4, authorityReleased: false }));
    }
    const cRefused = observe(await runFlow("executeSLIDEV2CWithAllBudgets", [
      ["body", body(cHex)], ["checkedIndex", int(2)], ["runtimeStepBudget", int(1)],
      ["runtimeCopyBudget", int(4096)], ["runtimeDepthBudget", int(4)],
    ]));
    check("V2-C step budget refusal", matches(cRefused, { status: "REFUSED", value: 0, authorityReleased: false }));

    const cases = [
      [-1, {}], [0, {}], [1, {}], [2, {}], [3, {}],
      [-2147483648, {}], [2147483647, {}],
      [1, { steps: 16, copies: 56, depth: 3, memory: 12, guards: 1 }],
      [1, { steps: 15 }], [1, { copies: 55 }], [1, { depth: 2 }],
      [1, { memory: 11 }], [1, { guards: 0 }],
    ];
    for (const [index, overrides] of cases) {
      const b = { ...SLIDE_COMPAT_DEFAULT_BUDGETS, ...overrides };
      // The caller's budgets cap every execution in this verification.
      for (const k of BUDGET_KEYS) if (b[k] > budget[k]) b[k] = budget[k];
      const out = observe(await runFlow("executeSLIDEV2DWithAllBudgets", [
        ["body", body(dHex)], ["checkedIndex", int(index)],
        ["runtimeStepBudget", int(b.steps)], ["runtimeCopyBudget", int(b.copies)],
        ["runtimeDepthBudget", int(b.depth)], ["runtimeMemoryBudget", int(b.memory)],
        ["runtimeGuardBudget", int(b.guards)],
      ]));
      const independent = reference.executeV2D(Buffer.from(dHex, "hex"), index, b);
      let expected;
      if (b.steps < 16 || b.copies < 56 || b.depth < 3 || b.memory < 12 || b.guards < 1) {
        expected = { status: "REFUSED", value: 0, failureId: 4, steps: 0, authorityReleased: false };
      } else if (index < 0 || index > 2) {
        expected = { status: "FAILED", value: 0, failureId: 4, guardedAccesses: 0, observedElements: 0, authorityReleased: false };
      } else {
        expected = { status: "SUCCEEDED", value: [3, 5, 8][index], failureId: 0, steps: 16, semanticMemoryBytes: 12, authorityReleased: false };
      }
      check("V2-D index " + String(index) + " " + JSON.stringify(overrides),
        matches(out, expected) && same(out, independent));
    }

    runtime.close();
    runtime = undefined;

    // Reverify the policy and public boundary before releasing any result.
    const fresh = loadSlideCompatPolicy();
    scrub(fresh);
    const finalPublic = checkPassivePublicCompiler(await backend.publicCompiler());
    const finalSources = backend.readRuntimeSources();
    const finalHash = sha(JSON.stringify(finalSources.map((s) => [s.file, sha(Buffer.from(s.text, "utf8"))])));
    const finalBinding = finalHash === binding.sourceHash && sha(Buffer.from(backend.readFixtures())) === FIXTURE_SHA256 ? 1 : -1;
    const finalAuth = await authorize(req.authorize, "release", binding, nonces);
    const final = call(ex, "scResultK3", [
      call(ex, "scAndK3", [verification, finalBinding]), authorityWithheld, finalPublic, finalAuth,
    ]);
    if (final !== 1) {
      return Object.freeze({
        verdict: final, admitted: false, executed: true, authorityReleased: false,
        checks: Object.freeze([]), reasons: Object.freeze(["VERIFICATION_WITHHELD"]),
      });
    }
    return Object.freeze({
      verdict: 1, admitted: true, executed: true, authorityReleased: false,
      sourceHash: binding.sourceHash, artifactHash: binding.artifactHash,
      checks: Object.freeze(checks), reasons: Object.freeze([]),
    });
  } catch {
    return blocked(-1, "VERIFICATION_ERROR", executed);
  } finally {
    if (runtime) runtime.close();
    scrub(ex);
  }
}
