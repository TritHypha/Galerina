import test, {after} from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {createHash} from "node:crypto";
import {fileURLToPath, pathToFileURL} from "node:url";
import {compile} from "../../core/tensor-plugin/wasm/build.mjs";
import {buildK3AclFinalAuthority} from "../wasm/k3-acl-final-authority.mjs";
import {K3_ACL_FINAL_AUTHORITY_PIN} from "../host/k3-acl-final-authority.mjs";

const MEMORY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FUNGI = path.resolve(MEMORY, "..");
const sha = bytes => createHash("sha256").update(bytes).digest("hex");

const FILES = [
  "memory/host/k3-acl-caller.mjs",
  "memory/host/k3-acl-final-authority.mjs",
  "memory/host/governed-memory.mjs",
  "memory/host/phase3-custody-gates.mjs",
  "memory/wasm/k3_acl_caller_gate.wasm",
  "memory/wasm/k3_acl_final_authority.wasm",
  "memory/wasm/governed_memory.wasm",
  "memory/wasm/phase3_custody_gates.wasm",
  "core/k3-acl/wasm/k3_acl.wasm",
];
const WASM_FILES = FILES.filter(f => f.endsWith(".wasm"));
const FINAL = "memory/host/k3-acl-final-authority.mjs";
const GOVERNED = "memory/host/governed-memory.mjs";
const PHASE3 = "memory/host/phase3-custody-gates.mjs";
const SHARED = "memory/host/k3-acl-caller.mjs";
const FINAL_WASM = "memory/wasm/k3_acl_final_authority.wasm";

const base = fs.mkdtempSync(path.join(os.tmpdir(), "galerina-rd3579-"));
after(() => fs.rmSync(base, {recursive: true, force: true}));
const originals = Object.fromEntries(FILES.map(f => [f, fs.readFileSync(path.join(FUNGI, f))]));
const at = f => path.join(base, ...f.split("/"));
for (const f of FILES) {
  fs.mkdirSync(path.dirname(at(f)), {recursive: true});
  fs.writeFileSync(at(f), originals[f]);
}
let serial = 0;
async function load() {
  serial += 1;
  const url = f => pathToFileURL(at(f)).href + "?rd3579=" + serial;
  // All callers in one isolated instance must share the same final module.
  // Rewriting imports below gives every instance a fresh module graph.
  return {
    governed: await import(url(GOVERNED)),
    phase3: await import(url(PHASE3)),
  };
}

function restore() {
  for (const f of FILES) fs.writeFileSync(at(f), originals[f]);
}

function versionImports() {
  serial += 1;
  for (const f of FILES.filter(x => x.endsWith(".mjs"))) {
    const file = at(f);
    const text = fs.readFileSync(file, "utf8");
    const changed = text.replace(/from "(\.{1,2}\/[^"?]+\.mjs)"/g, (_, spec) => 'from "' + spec + "?rd3579=" + serial + '"');
    fs.writeFileSync(file, changed);
  }
}

async function isolated() {
  versionImports();
  return load();
}

const CALLERS = ["governed", "governed-check", "protected"];

function fixture(h, caller) {
  const memory = h.governed.createGovernedMemory();
  const tag = memory.register("flow.bob", "protected", "Secret");
  const resource = caller === "protected" ? "mem.ledger" : tag.id;
  const state = {
    acl: {
      readable: 1, integrity: 1, complete: 1, current: 1, authoritative: 1, applicable: 1,
      entries: [{principal: "flow.bob", resource, action: "write", effect: 1}],
    },
    effectAuth: 1,
    cachedAuth: 0,
    action: "write",
    callbacks: 0,
    reads: 0,
    onRead: undefined,
    onEffect: undefined,
    source: undefined,
    useSource: false,
  };
  const aclSource = () => {
    state.reads += 1;
    if (state.onRead) state.onRead();
    return state.acl;
  };
  function call(extra = {}) {
    const request = {
      principal: "flow.bob",
      resource,
      action: state.action,
      aclSource: state.useSource ? state.source : aclSource,
      effectAuth: state.effectAuth,
      cachedAuth: state.cachedAuth,
      providerVerified: 1,
      operationMatch: 1,
      permissionCurrent: 1,
      ownerAllocIdPresent: 1,
      evidenceFresh: 1,
      executeEffect: () => {
        state.callbacks += 1;
        if (state.onEffect) state.onEffect();
      },
      ...extra,
    };
    if (caller === "protected") return h.phase3.evaluateProtectedInputWithAclRD3579(request);
    if (caller === "governed-check") return memory.canAccessWithAclK3(tag.id, "flow.bob", request);
    return memory.accessWithAcl(tag.id, "flow.bob", request);
  }
  return {state, call, memory, tag, resource, caller};
}

function expect(f, result, verdict, reason, label = "") {
  const msg = f.caller + " " + label;
  assert.equal(result.verdict, verdict, msg + ": verdict");
  assert.equal(result.exit, verdict, msg + ": exit");
  assert.equal(result.reason, reason, msg + ": reason");
  assert.equal(result.admitted, verdict === 1, msg + ": admitted");
}

function counts(f) {
  return {
    callbacks: f.state.callbacks,
    log: f.memory.getAccessLog(f.tag.id).length,
  };
}

function refused(f, result, verdict, reason, before, label = "") {
  expect(f, result, verdict, reason, label);
  assert.equal(result.effectCount, 0, f.caller + " " + label + ": effect count");
  assert.deepEqual(counts(f), before, f.caller + " " + label + ": no side effect");
}

function decisionOracle(h) {
  for (const caller of CALLERS) {
    {
      const f = fixture(h, caller);
      const result = f.call();
      expect(f, result, 1, "ADMITTED", "valid");
      assert.equal(result.reasonCode, 1);
      assert.equal(result.entitlement, 1);
      assert.equal(result.permission, 1);
      assert.equal(result.aclSourceVerdict, 1);
      assert.equal(result.custodyVerdict, 1);
      assert.equal(f.state.reads, 1);
      if (caller === "governed-check") {
        assert.equal(result.effectCount, 0);
        assert.deepEqual(counts(f), {callbacks: 0, log: 0});
      } else {
        assert.equal(result.effectCount, 1);
        assert.deepEqual(counts(f), {callbacks: 1, log: caller === "governed" ? 1 : 0});
      }
    }
    for (const effectAuth of [1, 0, -1]) {
      const f = fixture(h, caller);
      // RD-3579: an audit record of a write is not a grant to write.
      f.state.acl.entries = [{principal: "flow.bob", resource: f.resource, action: "read", effect: 1}];
      f.state.acl.audit = [{principal: "flow.bob", resource: f.resource, action: "write", effect: 1}];
      f.state.effectAuth = effectAuth;
      const result = f.call();
      refused(f, result, -1, "ACL_ABSENT_GRANT_DENY", {callbacks: 0, log: 0}, "absent");
      assert.equal(result.reasonCode, 4);
      assert.equal(result.entitlement, -1);
      assert.equal(result.permission, -1);
      assert.equal(result.aclSourceVerdict, 1);
    }
    for (const field of ["readable", "integrity", "complete", "current", "authoritative", "applicable"]) {
      for (const value of [0, -1, undefined, 2]) {
        const f = fixture(h, caller);
        f.state.acl[field] = value;
        const result = f.call();
        refused(f, result, 0, "ACL_UNAVAILABLE_UNKNOWN", {callbacks: 0, log: 0}, field + "=" + value);
        assert.equal(result.reasonCode, 3);
        assert.equal(result.entitlement, 0);
        assert.equal(result.permission, 0);
        assert.equal(result.aclSourceVerdict, 0);
      }
    }
    {
      const f = fixture(h, caller);
      f.state.effectAuth = -1;
      const result = f.call();
      refused(f, result, -1, "EFFECT_AUTH_DENY", {callbacks: 0, log: 0}, "effect denied");
      assert.equal(result.reasonCode, 6);
      assert.equal(result.entitlement, 1);
      assert.equal(result.permission, -1);
    }
    for (const effectAuth of [0, undefined, 2, "1"]) {
      const f = fixture(h, caller);
      f.state.effectAuth = effectAuth;
      const result = f.call();
      refused(f, result, 0, "EFFECT_AUTH_UNKNOWN", {callbacks: 0, log: 0}, "effect unknown");
      assert.equal(result.reasonCode, 7);
      assert.equal(result.entitlement, 1);
    }
    {
      const f = fixture(h, caller);
      f.state.acl.entries[0].effect = 0;
      const result = f.call();
      refused(f, result, 0, "ACL_AMBIGUOUS_GRANT_UNKNOWN", {callbacks: 0, log: 0}, "ambiguous");
      assert.equal(result.reasonCode, 5);
    }
    {
      const f = fixture(h, caller);
      f.state.acl.grant = -1;
      refused(f, f.call(), 0, "ACL_UNAVAILABLE_UNKNOWN", {callbacks: 0, log: 0}, "conflicting representations");
    }
    {
      const f = fixture(h, caller);
      f.state.useSource = true;
      f.state.source = () => { throw new Error("synthetic ACL offline"); };
      refused(f, f.call(), 0, "ACL_UNAVAILABLE_UNKNOWN", {callbacks: 0, log: 0}, "offline");
    }
    {
      const f = fixture(h, caller);
      f.state.useSource = true;
      f.state.source = () => ({
        readable: 1, integrity: 1, complete: 1, current: 1, authoritative: 1, applicable: 1,
        audit: [{principal: "flow.bob", resource: f.resource, action: "write", effect: 1}],
      });
      refused(f, f.call(), 0, "ACL_UNAVAILABLE_UNKNOWN", {callbacks: 0, log: 0}, "audit only");
    }
    for (const cachedAuth of [1, true, 2]) {
      const f = fixture(h, caller);
      f.state.cachedAuth = cachedAuth;
      refused(f, f.call(), -1, "CACHED_AUTH_DENY", {callbacks: 0, log: 0}, "cached");
    }
    {
      const f = fixture(h, caller);
      if (caller === "protected") {
        refused(f, f.call({operationMatch: -1}), -1, "MEMORY_CUSTODY_DENY", {callbacks: 0, log: 0}, "custody denied");
        refused(f, f.call({evidenceFresh: 0}), 0, "MEMORY_CUSTODY_UNKNOWN", {callbacks: 0, log: 0}, "custody unknown");
      } else {
        const foreign = f.memory.register("flow.alice", "protected", "Secret");
        const request = {
          action: "write",
          effectAuth: 1,
          aclSource: () => ({
            readable: 1, integrity: 1, complete: 1, current: 1, authoritative: 1, applicable: 1, grant: 1,
          }),
          executeEffect: () => { f.state.callbacks += 1; },
        };
        const result = caller === "governed"
          ? f.memory.accessWithAcl(foreign.id, "flow.bob", request)
          : f.memory.canAccessWithAclK3(foreign.id, "flow.bob", request);
        refused(f, result, -1, "MEMORY_CUSTODY_DENY", {callbacks: 0, log: 0}, "foreign custody");
        assert.deepEqual(f.memory.getAccessLog(foreign.id), []);
        const missing = caller === "governed"
          ? f.memory.accessWithAcl("gv-missing", "flow.bob", request)
          : f.memory.canAccessWithAclK3("gv-missing", "flow.bob", request);
        assert.notEqual(missing.verdict, 1);
        assert.equal(missing.admitted, false);
        assert.equal(f.state.callbacks, 0);
      }
    }
    {
      const f = fixture(h, caller);
      // A grant for another resource or principal cannot authorize this request.
      f.state.acl.entries = [
        {principal: "flow.alice", resource: f.resource, action: "write", effect: 1},
        {principal: "flow.bob", resource: "mem.other", action: "write", effect: 1},
      ];
      refused(f, f.call(), -1, "ACL_ABSENT_GRANT_DENY", {callbacks: 0, log: 0}, "binding");
    }
    if (caller !== "protected") {
      for (const action of ["", 0, 7]) {
        const f = fixture(h, caller);
        f.state.acl.entries[0].action = "read";
        f.state.action = action;
        refused(f, f.call(), 0, "ACL_UNAVAILABLE_UNKNOWN", {callbacks: 0, log: 0}, "malformed action");
      }
      const f = fixture(h, caller);
      f.state.acl.entries[0].action = "read";
      f.state.action = undefined;
      expect(f, f.call(), 1, "ADMITTED", "omitted action defaults to read");
    }
  }
}

function freshnessOracle(h) {
  for (const caller of CALLERS) {
    const changes = [
      [s => { s.acl.entries = []; }, -1, "ACL_ABSENT_GRANT_DENY"],
      [s => { s.acl.complete = 0; }, 0, "ACL_UNAVAILABLE_UNKNOWN"],
      [s => { s.acl.current = 0; }, 0, "ACL_UNAVAILABLE_UNKNOWN"],
      [s => { s.effectAuth = -1; }, -1, "EFFECT_AUTH_DENY"],
      [s => { s.effectAuth = 0; }, 0, "EFFECT_AUTH_UNKNOWN"],
    ];
    for (const [change, verdict, reason] of changes) {
      const f = fixture(h, caller);
      const saved = structuredClone(f.state.acl);
      expect(f, f.call(), 1, "ADMITTED", "first call");
      const before = counts(f);
      change(f.state);
      refused(f, f.call(), verdict, reason, before, "second call");
      assert.equal(f.state.reads, 2);
      f.state.acl = saved;
      f.state.effectAuth = 1;
      expect(f, f.call(), 1, "ADMITTED", "restored fresh grant");
      assert.equal(f.state.reads, 3);
    }
    {
      const f = fixture(h, caller);
      const scratch = new Uint8Array([1, 2, 3]);
      f.state.effectAuth = -1;
      refused(f, f.call({scratchBuffer: scratch}), -1, "EFFECT_AUTH_DENY", {callbacks: 0, log: 0}, "scrub");
      assert.deepEqual([...scratch], [0, 0, 0]);
    }
  }
  for (const caller of ["governed", "protected"]) {
    const f = fixture(h, caller);
    f.state.onEffect = () => { throw new Error("synthetic effect failure"); };
    assert.throws(() => f.call(), /synthetic effect failure/);
    assert.equal(f.state.callbacks, 1, "a failed effect is never retried");
  }
}

function tamperOracle(h) {
  for (const file of WASM_FILES) {
    const callers = file.endsWith("governed_memory.wasm")
      ? ["governed", "governed-check"]
      : file.endsWith("phase3_custody_gates.wasm") ? ["protected"] : CALLERS;
    for (const caller of callers) {
      const f = fixture(h, caller);
      expect(f, f.call(), 1, "ADMITTED", "before tamper " + file);
      const before = counts(f);
      const original = originals[file];
      // Use a same-size mutation that remains valid WebAssembly, so only the
      // integrity pin can reject it.
      let flipped;
      for (let i = 8; i < original.length; i++) {
        const candidate = Buffer.from(original);
        candidate[i] ^= 1;
        if (WebAssembly.validate(candidate)) {
          flipped = candidate;
          break;
        }
      }
      assert.ok(flipped, "valid same-size tamper for " + file);
      const variants = [
        ["same-size", () => fs.writeFileSync(at(file), flipped)],
        ["extended", () => fs.writeFileSync(at(file), Buffer.concat([original, Buffer.from([0])]))],
        ["truncated", () => fs.writeFileSync(at(file), original.subarray(0, original.length - 1))],
        ["missing", () => fs.unlinkSync(at(file))],
      ];
      try {
        for (const [name, apply] of variants) {
          apply();
          const reads = f.state.reads;
          refused(f, f.call(), 0, "WASM_UNVERIFIED_UNKNOWN", before, file + " " + name);
          assert.equal(f.state.reads, reads, file + " " + name + ": refuse before reading ACL");
          fs.writeFileSync(at(file), original);
        }
        f.state.onRead = () => fs.writeFileSync(at(file), flipped);
        refused(f, f.call(), 0, "WASM_UNVERIFIED_UNKNOWN", before, file + " during ACL read");
      } finally {
        f.state.onRead = undefined;
        fs.writeFileSync(at(file), original);
      }
      expect(f, f.call(), 1, "ADMITTED", "restored " + file);
    }
  }
}

function callbackOracle(h) {
  // The ACL provider cannot replace a callback captured before authorization.
  for (const caller of ["governed", "protected"]) {
    const memory = h.governed.createGovernedMemory();
    const tag = memory.register("flow.bob", "protected", "Secret");
    const resource = caller === "protected" ? "mem.ledger" : tag.id;
    let original = 0;
    let replaced = 0;
    const request = {
      principal: "flow.bob", resource, action: "write", effectAuth: 1,
      providerVerified: 1, operationMatch: 1, cachedAuth: 0,
      permissionCurrent: 1, ownerAllocIdPresent: 1, evidenceFresh: 1,
      aclSource: () => {
        request.executeEffect = () => { replaced += 1; };
        return {readable: 1, integrity: 1, complete: 1, current: 1, authoritative: 1, applicable: 1, grant: 1};
      },
      executeEffect: () => { original += 1; },
    };
    const result = caller === "protected"
      ? h.phase3.evaluateProtectedInputWithAclRD3579(request)
      : memory.accessWithAcl(tag.id, "flow.bob", request);
    assert.equal(result.verdict, 1);
    assert.equal(result.effectCount, 1);
    assert.equal(original, 1);
    assert.equal(replaced, 0);
  }
}

function fullOracle(h) {
  decisionOracle(h);
  freshnessOracle(h);
  callbackOracle(h);
  tamperOracle(h);
}

test("RD-3579 final authority policy is pinned, zero-import and reproducible", async () => {
  const bytes = fs.readFileSync(path.join(FUNGI, FINAL_WASM));
  assert.equal(bytes.length, K3_ACL_FINAL_AUTHORITY_PIN.bytes);
  assert.equal(sha(bytes), K3_ACL_FINAL_AUTHORITY_PIN.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length, 0);
  const built = await buildK3AclFinalAuthority();
  assert.deepEqual(built.wasm, bytes);
  const source = fs.readFileSync(path.join(MEMORY, "src", "k3-acl-final-authority.fungi"), "utf8");
  assert.equal((source.match(/^pure flow /gm) || []).length, 4);
  assert.equal(/\b(elseif|elif|try|catch|throw|null|NaN)\b|else\s+if/i.test(source), false);
  for (const line of source.split("\n")) {
    const t = line.trim();
    if (t.startsWith("if ")) assert.match(t, /^if .+ \{ return .+ \}$/);
  }
  const matches = source.match(/match [^{]+\{([^]*?)\n  \}/g) || [];
  assert.equal(matches.length, 1);
  for (const match of matches) assert.match(match, /_ => return 0\s*\}$/);
});

test("RD-3579 real callers distinguish absent grants, incomplete evidence and effect denial", async () => {
  restore();
  decisionOracle(await isolated());
});

test("RD-3579 real callers authorize every call afresh and never retry effects", async () => {
  restore();
  const h = await isolated();
  freshnessOracle(h);
  callbackOracle(h);
});

test("RD-3579 real callers fail closed when any policy WASM changes after startup", async () => {
  restore();
  tamperOracle(await isolated());
});

// Final policy inputs:
// integrity, cachedAuth, aclSource, entitlement, effectAuth, permission,
// custody, previousVerdict, previousReason.
const OK = [1, 0, 1, 1, 1, 1, 1, 1, 1];
function vector(changes) {
  const names = ["integrity", "cachedAuth", "aclSource", "entitlement", "effectAuth", "permission", "custody", "previousVerdict", "previousReason"];
  const v = [...OK];
  for (const [name, value] of Object.entries(changes)) v[names.indexOf(name)] = value;
  return v;
}
const VECTORS = [
  [OK, 1, 1],
  [vector({integrity: 0}), 0, 0],
  [vector({cachedAuth: 1}), 2, -1],
  [vector({previousReason: 0}), 0, 0],
  [vector({entitlement: -1, permission: -1, previousVerdict: -1, previousReason: 4}), 4, -1],
  [vector({entitlement: -1, permission: 0, previousVerdict: 0, previousReason: 4}), 3, 0],
  [vector({effectAuth: -1, permission: -1, previousVerdict: -1, previousReason: 6}), 6, -1],
  [vector({aclSource: 0, entitlement: -1, permission: -1}), 3, 0],
  [vector({aclSource: 0, entitlement: 1, effectAuth: -1}), 3, 0],
  [vector({custody: -1}), 8, -1],
  [vector({entitlement: 0}), 5, 0],
  [vector({entitlement: 0, effectAuth: -1}), 5, 0],
  [vector({entitlement: 99}), 3, 0],
  [vector({effectAuth: 0}), 7, 0],
  [vector({permission: 0}), 7, 0],
  [vector({custody: 0}), 9, 0],
  [vector({permission: -1}), 3, 0],
  [vector({previousVerdict: 0}), 10, 0],
  [vector({previousReason: 3}), 10, 0],
];

function policyOracle(ex) {
  for (const [input, code, verdict] of VECTORS) {
    const actual = ex.k3FinalAuthorityReason(...input);
    assert.equal(actual, code, "final reason for " + JSON.stringify(input));
    assert.equal(ex.k3FinalAuthorityVerdict(actual), verdict, "final verdict for " + JSON.stringify(input));
  }
  for (const code of [0, 3, 5, 7, 9, 10, 11, -1, 99]) {
    assert.equal(ex.k3FinalAuthorityVerdict(code), 0, "unknown or withholding code " + code);
  }
}

const POLICY_MUTANTS = [
  ["integrity", "k3FinalAuthorityReason", "if integrity != 1 { return 0 }", "if integrity == 99 { return 0 }"],
  ["cached", "k3FinalAuthorityReason", "if cachedAuth != 0 { return 2 }", "if cachedAuth == 99 { return 2 }"],
  ["previous-unverified", "k3FinalAuthorityReason", "if previousReason == 0 { return 0 }", "if previousReason == 99 { return 0 }"],
  ["ignore-acl-denial", "k3FinalAuthorityReason", "if denial != 0 { return denial }", "if denial == 99 { return denial }"],
  ["custody-deny", "k3FinalAuthorityReason", "if custody == -1 { return 8 }", "if custody == 99 { return 8 }"],
  ["incomplete-as-absent", "k3FinalAuthorityReason", "if aclSource != 1 { return 3 }", "if aclSource != 1 { return 4 }"],
  ["ambiguous", "k3FinalAuthorityReason", "if entitlement == 0 { return 5 }", "if entitlement == 0 { return 3 }"],
  ["malformed-entitlement", "k3FinalAuthorityReason", "if entitlement != 1 { return 3 }", "if entitlement == 98 { return 3 }"],
  ["unknown-effect", "k3FinalAuthorityReason", "if effectAuth != 1 { return 7 }", "if effectAuth == 98 { return 7 }"],
  ["unknown-permission", "k3FinalAuthorityReason", "if permission == 0 { return 7 }", "if permission == 98 { return 7 }"],
  ["unknown-custody", "k3FinalAuthorityReason", "if custody != 1 { return 9 }", "if custody == 98 { return 9 }"],
  ["denied-permission", "k3FinalAuthorityReason", "if permission != 1 { return 3 }", "if permission == 98 { return 3 }"],
  ["previous-verdict", "k3FinalAuthorityReason", "if previousVerdict != 1 { return 10 }", "if previousVerdict == 98 { return 10 }"],
  ["previous-reason", "k3FinalAuthorityReason", "if previousReason != 1 { return 10 }", "if previousReason == 98 { return 10 }"],
  ["unusable-source-denial", "k3FinalAclDenial", "if aclSource != 1 { return 0 }", "if aclSource == 98 { return 0 }"],
  ["absent-conflated", "k3FinalAbsentDenial", "if permission == -1 { return 4 }", "if permission == -1 { return 6 }"],
  ["absent-inconsistent", "k3FinalAbsentDenial", "if permission == -1 { return 4 }", "if permission != 98 { return 4 }"],
  ["effect-denial-on-ambiguous", "k3FinalAclDenial", "if entitlement != 1 { return 0 }", "if entitlement == 98 { return 0 }"],
  ["effect-denial-ignored", "k3FinalAclDenial", "if effectAuth == -1 { return 6 }", "if effectAuth == 98 { return 6 }"],
  ["absent-ignored", "k3FinalAclDenial", "if entitlement == -1 { return k3FinalAbsentDenial(permission) }", "if entitlement == 98 { return k3FinalAbsentDenial(permission) }"],
  ["admit-verdict", "k3FinalAuthorityVerdict", "1 => return 1", "1 => return 0"],
  ["cached-verdict", "k3FinalAuthorityVerdict", "2 => return -1", "2 => return 0"],
  ["absent-verdict", "k3FinalAuthorityVerdict", "4 => return -1", "4 => return 1"],
  ["effect-verdict", "k3FinalAuthorityVerdict", "6 => return -1", "6 => return 0"],
  ["custody-verdict", "k3FinalAuthorityVerdict", "8 => return -1", "8 => return 0"],
  ["unknown-verdict", "k3FinalAuthorityVerdict", "_ => return 0", "_ => return 1"],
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

function detected(fn) {
  try {
    fn();
  } catch (err) {
    if (err && err.code === "ERR_ASSERTION") return true;
    throw err;
  }
  return false;
}

test("RD-3579 targeted final-policy mutants are all killed", async t => {
  const source = fs.readFileSync(path.join(MEMORY, "src", "k3-acl-final-authority.fungi"), "utf8");
  policyOracle(new WebAssembly.Instance(new WebAssembly.Module(originals[FINAL_WASM])).exports);
  let killed = 0;
  const failures = [];
  try {
    for (const [name, flow, find, edit] of POLICY_MUTANTS) {
      try {
        restore();
        const built = await compile(mutateFlow(source, flow, find, edit), "k3-acl-final-authority.fungi");
        const mod = new WebAssembly.Module(built.wasm);
        assert.equal(WebAssembly.Module.imports(mod).length, 0);
        assert.notDeepEqual(built.wasm, originals[FINAL_WASM]);
        const direct = detected(() => policyOracle(new WebAssembly.Instance(mod).exports));

        // Install the mutant only in the isolated copy and repin that copy,
        // then exercise the real callers as well.
        fs.writeFileSync(at(FINAL_WASM), built.wasm);
        const host = originals[FINAL].toString("utf8");
        const repinned = host
          .replace(K3_ACL_FINAL_AUTHORITY_PIN.sha256, sha(built.wasm))
          .replace("bytes: " + K3_ACL_FINAL_AUTHORITY_PIN.bytes + ",", "bytes: " + built.wasm.length + ",");
        fs.writeFileSync(at(FINAL), repinned);
        const h = await isolated();
        const live = detected(() => decisionOracle(h));
        assert.equal(direct || live, true, name + " survived");
        killed += 1;
      } catch (err) {
        failures.push(name + ": " + String(err && err.message).slice(0, 400));
      }
    }
  } finally {
    restore();
  }
  assert.deepEqual(failures, []);
  assert.equal(killed, POLICY_MUTANTS.length);
  t.diagnostic("RD-3579 policy mutants killed: " + killed + "/" + POLICY_MUTANTS.length);
});

const HOST_MUTANTS = [
  ["governed-bypass", GOVERNED, "if (!isFreshMemoryAclAdmission(decision)) return decision;", "if (false) return decision;"],
  ["governed-double-callback", GOVERNED, "      callback();", "      callback();\n      callback();"],
  ["governed-skip-callback", GOVERNED, "      callback();", "      void callback;"],
  ["governed-skip-access", GOVERNED, "    access(id, accessorFlow);\n    if (typeof callback", "    if (typeof callback"],
  ["governed-double-access", GOVERNED, "    access(id, accessorFlow);\n    if (typeof callback", "    access(id, accessorFlow);\n    access(id, accessorFlow);\n    if (typeof callback"],
  ["governed-ignore-custody-pin", GOVERNED, "return verifyFreshCustodyWasm(new URL", "return 1 || verifyFreshCustodyWasm(new URL"],
  ["governed-malformed-action", GOVERNED, 'if (action === undefined) return "read";', 'if (typeof action !== "string" || action.length === 0) return "read";'],
  ["governed-drop-effect-auth", GOVERNED,
    "const decision = evaluateFreshMemoryAclAuthority({\n      principal: accessorFlow,\n      resource: id,\n      action: governedAclAction(req),\n      aclSource: req.aclSource,\n      effectAuth: req.effectAuth,",
    "const decision = evaluateFreshMemoryAclAuthority({\n      principal: accessorFlow,\n      resource: id,\n      action: governedAclAction(req),\n      aclSource: req.aclSource,\n      effectAuth: 1,"],
  ["protected-bypass", PHASE3, "if (isFreshMemoryAclAdmission(aclDecision)) {", "if (true) {"],
  ["protected-double-callback", PHASE3, "        callback();", "        callback();\n        callback();"],
  ["protected-skip-callback", PHASE3, "        callback();", "        void callback;"],
  ["protected-ignore-custody-pin", PHASE3, "() => verifyFreshCustodyWasm(", "() => 1 || verifyFreshCustodyWasm("],
  ["protected-drop-cached-auth", PHASE3,
    "let aclDecision = evaluateFreshMemoryAclAuthority({\n      principal: input.principal,\n      resource: input.resource,\n      action: input.action,\n      aclSource: input.aclSource,\n      effectAuth: input.effectAuth,\n      cachedAuth: input.cachedAuth,",
    "let aclDecision = evaluateFreshMemoryAclAuthority({\n      principal: input.principal,\n      resource: input.resource,\n      action: input.action,\n      aclSource: input.aclSource,\n      effectAuth: input.effectAuth,\n      cachedAuth: 0,"],
  ["final-ignore-initial-integrity", FINAL, "if (!policies[0] || !policies[1] || !policies[2]) return withheld(0);", "if (!policies[0] || !policies[1]) return withheld(0);"],
  ["final-ignore-recheck", FINAL, "if (!rechecked[0] || !rechecked[1] || !rechecked[2]) return withheld(0);", "if (false) return withheld(0);"],
  ["final-ignore-custody-recheck", FINAL, "if (custodyCheck() !== 1) return withheld(0);\n\n    const cachedFlag", "if (false) return withheld(0);\n\n    const cachedFlag"],
  ["final-accept-conflicts", FINAL, 'if (Object.hasOwn(raw, "entries") && Object.hasOwn(raw, "grant")) {', "if (false) {"],
  ["final-force-effect-auth", FINAL, "k3(decision.entitlement),\n      k3(effectAuth),", "k3(decision.entitlement),\n      1,"],
  ["final-ignore-cached", FINAL, "const cachedFlag = cachedAuth === 0 || cachedAuth === false || cachedAuth === undefined ? 0 : 1;", "const cachedFlag = 0;"],
  ["final-force-admission", FINAL, "const admitted = verdict === 1 && code === 1 && decision.admitted === true;", "const admitted = true;"],
  ["final-conflate-reasons", FINAL, '4: "ACL_ABSENT_GRANT_DENY",', '4: "ACL_UNAVAILABLE_UNKNOWN",'],
  ["final-skip-scrub", FINAL, "    scrubBytes(scratch);", "    void scratch;"],
  ["custody-verifier-open", FINAL, "if (!policy) return 0;", "if (!policy) return 1;"],
  ["shared-ignore-hash", SHARED, 'if (createHash("sha256").update(bytes).digest("hex") !== expectedSha256) return false;', ""],
  ["protected-drop-effect-auth", PHASE3, "effectAuth: input.effectAuth,", "effectAuth: 1,"],
  ["governed-check-drop-effect-auth", GOVERNED,
    "return evaluateFreshMemoryAclAuthority({\n      principal: accessorFlow,\n      resource: id,\n      action: governedAclAction(req),\n      aclSource: req.aclSource,\n      effectAuth: req.effectAuth,",
    "return evaluateFreshMemoryAclAuthority({\n      principal: accessorFlow,\n      resource: id,\n      action: governedAclAction(req),\n      aclSource: req.aclSource,\n      effectAuth: 1,"],
  ["shared-audit-as-grant", SHARED, "const resolved = resolveGrantFromEntries(raw.entries, principal, resource, action);", "const resolved = resolveGrantFromEntries([...(raw.entries || []), ...(raw.audit || [])], principal, resource, action);"],
];

test("RD-3579 targeted real-caller host bypass mutants are all killed", async t => {
  restore();
  fullOracle(await isolated());
  let killed = 0;
  const failures = [];
  try {
    for (const [name, file, find, edit] of HOST_MUTANTS) {
      try {
        restore();
        const original = originals[file].toString("utf8");
        assert.equal(original.split(find).length - 1, 1, name + " mutation anchor");
        fs.writeFileSync(at(file), original.replace(find, () => edit), "utf8");
        const h = await isolated();
        assert.equal(detected(() => fullOracle(h)), true, name + " survived");
        killed += 1;
      } catch (err) {
        failures.push(name + ": " + String(err && err.message).slice(0, 400));
      }
    }
  } finally {
    restore();
  }
  assert.deepEqual(failures, []);
  assert.equal(killed, HOST_MUTANTS.length);
  t.diagnostic("RD-3579 host mutants killed: " + killed + "/" + HOST_MUTANTS.length);
});
