import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, writeFileSync, unlinkSync} from "node:fs";
import {createHash} from "node:crypto";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {compile} from "../../core/tensor-plugin/wasm/build.mjs";
import {buildK3AclCallerGate} from "../wasm/k3-acl-caller-gate.mjs";
import {
  K3_ACL_CALLER_PINS,
  loadPinnedZeroImportWasm,
  createMemoryAclCaller,
  evaluateMemoryAclAccess,
} from "../host/k3-acl-caller.mjs";
import {evaluateProtectedInputWithAclRD3579} from "../host/phase3-custody-gates.mjs";
import {createGovernedMemory} from "../host/governed-memory.mjs";

const K3_ACL_SRC_URL = new URL("../../core/k3-acl/src/k3_acl.fungi", import.meta.url);
const K3_ACL_WASM_URL = new URL("../../core/k3-acl/wasm/k3_acl.wasm", import.meta.url);
const K3_ACL_MANIFEST_URL = new URL("../../core/k3-acl/wasm/build-manifest.json", import.meta.url);
const CALLER_SRC_URL = new URL("../src/k3-acl-caller-gate.fungi", import.meta.url);
const CALLER_WASM_URL = new URL("../wasm/k3_acl_caller_gate.wasm", import.meta.url);
const CALLER_HOST_URL = new URL("../host/k3-acl-caller.mjs", import.meta.url);

function makeVerifiedAcl(entries) {
  return () => ({
    readable: 1,
    integrity: 1,
    complete: 1,
    current: 1,
    authoritative: 1,
    applicable: 1,
    entries,
  });
}

function makeHealthyProtectedInput(overrides) {
  return {
    providerVerified: 1,
    operationMatch: 1,
    cachedAuth: 0,
    permissionCurrent: 1,
    ownerAllocIdPresent: 1,
    evidenceFresh: 1,
    principal: "flow.alice",
    resource: "mem.region.1",
    action: "read",
    effectAuth: 1,
    aclSource: makeVerifiedAcl([
      {principal: "flow.alice", resource: "mem.region.1", action: "read", effect: 1},
    ]),
    ...overrides,
  };
}

// ============================================================================
// 1. WASM Manifest Pinning, Byte-Identical Reproduction & Host Hygiene
// ============================================================================

test("RD-3579 WASM artifacts match SHA-256 pins, reproduce byte-identically x2, and have zero imports", async () => {
  const k3Manifest = JSON.parse(readFileSync(K3_ACL_MANIFEST_URL, "utf8"));
  const k3Bytes = readFileSync(K3_ACL_WASM_URL);
  assert.equal(K3_ACL_CALLER_PINS.k3Acl.loaded, true);
  assert.equal(k3Bytes.length, K3_ACL_CALLER_PINS.k3Acl.bytes);
  assert.equal(k3Bytes.length, k3Manifest.artifacts["wasm/k3_acl.wasm"].bytes);
  assert.equal(createHash("sha256").update(k3Bytes).digest("hex"), K3_ACL_CALLER_PINS.k3Acl.sha256);
  assert.equal(createHash("sha256").update(k3Bytes).digest("hex"), k3Manifest.artifacts["wasm/k3_acl.wasm"].sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(k3Bytes)).length, 0);

  const callerBytes = readFileSync(CALLER_WASM_URL);
  assert.equal(K3_ACL_CALLER_PINS.callerGate.loaded, true);
  assert.equal(callerBytes.length, K3_ACL_CALLER_PINS.callerGate.bytes);
  assert.equal(createHash("sha256").update(callerBytes).digest("hex"), K3_ACL_CALLER_PINS.callerGate.sha256);
  assert.equal(WebAssembly.Module.imports(new WebAssembly.Module(callerBytes)).length, 0);

  const build1 = await buildK3AclCallerGate();
  const build2 = await buildK3AclCallerGate();
  assert.deepEqual(build1, build2);
  assert.deepEqual(build1, callerBytes);
});

test("host/k3-acl-caller.mjs enforces zero packages-ts, zero Set/Map, zero regexes, and finally scrubbing", () => {
  const src = readFileSync(CALLER_HOST_URL, "utf8");
  assert.equal(src.includes("packages-ts"), false);
  assert.equal(src.includes("new Set"), false);
  assert.equal(src.includes("new Map"), false);
  assert.equal(src.includes("new RegExp"), false);
  assert.equal(src.includes("finally"), true);
  assert.equal(src.includes("scrubBytes"), true);
  assert.equal(src.includes("scrubWasmMemory"), true);
});

// ============================================================================
// 2. Explicit Grant (+1), Absent Grant (-1, DENY), and Unavailable ACL (0, UNKNOWN)
// ============================================================================

test("RD-3579 explicit grant (+1) admits real memory callers, executes effect once, and scrubs scratch", () => {
  const scratch1 = new Uint8Array([0xde, 0xad, 0xbe, 0xef]);
  let ran1 = 0;
  const direct = evaluateMemoryAclAccess({
    principal: "flow.alice",
    resource: "mem.region.1",
    action: "read",
    aclSource: makeVerifiedAcl([
      {principal: "flow.alice", resource: "mem.region.1", action: "read", effect: 1},
    ]),
    effectAuth: 1,
    memoryCustodyVerdict: 1,
    scratchBuffer: scratch1,
    executeEffect: () => { ran1++; },
  });
  assert.equal(direct.verdict, 1);
  assert.equal(direct.exit, 1);
  assert.equal(direct.admitted, true);
  assert.equal(direct.entitlement, 1);
  assert.equal(direct.permission, 1);
  assert.equal(direct.aclSourceVerdict, 1);
  assert.equal(direct.reason, "ADMITTED");
  assert.equal(direct.effectCount, 1);
  assert.equal(ran1, 1);
  assert.deepEqual([...scratch1], [0, 0, 0, 0]);

  const scratch2 = new Uint8Array([1, 2, 3, 4]);
  let ran2 = 0;
  const p3 = evaluateProtectedInputWithAclRD3579(makeHealthyProtectedInput({
    scratchBuffer: scratch2,
    executeEffect: () => { ran2++; },
  }));
  assert.equal(p3.verdict, 1);
  assert.equal(p3.admitted, true);
  assert.equal(p3.custodyVerdict, 1);
  assert.equal(p3.entitlement, 1);
  assert.equal(p3.permission, 1);
  assert.equal(p3.reason, "ADMITTED");
  assert.equal(p3.effectCount, 1);
  assert.equal(ran2, 1);
  assert.deepEqual([...scratch2], [0, 0, 0, 0]);

  const gm = createGovernedMemory();
  const tag = gm.register("flow.alice", "protected", "Secret");
  const scratch3 = new Uint8Array([9, 8, 7]);
  let ran3 = 0;
  const gmRes = gm.accessWithAcl(tag.id, "flow.alice", {
    action: "read",
    effectAuth: 1,
    scratchBuffer: scratch3,
    aclSource: makeVerifiedAcl([
      {principal: "flow.alice", resource: tag.id, action: "read", effect: 1},
    ]),
    executeEffect: () => { ran3++; },
  });
  assert.equal(gmRes.verdict, 1);
  assert.equal(gmRes.admitted, true);
  assert.equal(gmRes.reason, "ADMITTED");
  assert.equal(gmRes.effectCount, 1);
  assert.equal(ran3, 1);
  assert.deepEqual(gm.getAccessLog(tag.id), ["flow.alice"]);
  assert.deepEqual([...scratch3], [0, 0, 0]);
});

test("RD-3579 verified ACL with absent grant or explicit deny returns DENY (-1) immediately with 0 effects", () => {
  const absentCases = [
    {name: "empty verified ACL", entries: []},
    {
      name: "different principal",
      entries: [{principal: "flow.bob", resource: "mem.region.1", action: "read", effect: 1}],
    },
    {
      name: "different action",
      entries: [{principal: "flow.alice", resource: "mem.region.1", action: "write", effect: 1}],
    },
    {
      name: "explicit deny dominates allow",
      entries: [
        {principal: "flow.alice", resource: "mem.region.1", action: "read", effect: 1},
        {principal: "flow.alice", resource: "mem.region.1", action: "read", effect: -1},
      ],
    },
  ];

  for (const c of absentCases) {
    let ran = 0;
    const res = evaluateMemoryAclAccess({
      principal: "flow.alice",
      resource: "mem.region.1",
      action: "read",
      aclSource: makeVerifiedAcl(c.entries),
      effectAuth: 1,
      memoryCustodyVerdict: 1,
      executeEffect: () => { ran++; },
    });
    assert.equal(res.verdict, -1, c.name + ": verdict must be DENY (-1)");
    assert.equal(res.admitted, false, c.name);
    assert.equal(res.entitlement, -1, c.name + ": entitlement must be -1");
    assert.equal(res.permission, -1, c.name + ": permission must be -1");
    assert.equal(res.aclSourceVerdict, 1, c.name + ": ACL source was verified readable");
    assert.equal(res.reason, "ACL_ABSENT_GRANT_DENY", c.name);
    assert.equal(res.reasonCode, 4, c.name);
    assert.equal(res.effectCount, 0, c.name);
    assert.equal(ran, 0, c.name);
  }

  let p3Ran = 0;
  const p3 = evaluateProtectedInputWithAclRD3579(makeHealthyProtectedInput({
    aclSource: makeVerifiedAcl([]),
    executeEffect: () => { p3Ran++; },
  }));
  assert.equal(p3.verdict, -1);
  assert.equal(p3.admitted, false);
  assert.equal(p3.reason, "ACL_ABSENT_GRANT_DENY");
  assert.equal(p3.effectCount, 0);
  assert.equal(p3Ran, 0);

  const gm = createGovernedMemory();
  const tag = gm.register("flow.alice", "protected", "Secret");
  let gmRan = 0;
  const gmRes = gm.accessWithAcl(tag.id, "flow.alice", {
    action: "read",
    effectAuth: 1,
    aclSource: makeVerifiedAcl([]),
    executeEffect: () => { gmRan++; },
  });
  assert.equal(gmRes.verdict, -1);
  assert.equal(gmRes.admitted, false);
  assert.equal(gmRes.reason, "ACL_ABSENT_GRANT_DENY");
  assert.equal(gmRes.effectCount, 0);
  assert.equal(gmRan, 0);
  assert.deepEqual(gm.getAccessLog(tag.id), []);
});

test("RD-3579 unavailable/unreadable/corrupt/stale/truncated/missing ACL returns UNKNOWN (0) and never DENY (-1) or ALLOW (+1)", () => {
  const unavailableCases = [
    {name: "missing aclSource (undefined)", aclSource: undefined},
    {name: "missing aclSource (null)", aclSource: null},
    {name: "non-function aclSource", aclSource: {grant: 1}},
    {name: "throwing aclSource (I/O error)", aclSource: () => { throw new Error("EIO"); }},
    {name: "null observation", aclSource: () => null},
    {
      name: "unreadable ACL (readable=0)",
      aclSource: () => ({readable: 0, integrity: 1, complete: 1, current: 1, authoritative: 1, applicable: 1, grant: -1}),
    },
    {
      name: "unreadable ACL (readable=-1)",
      aclSource: () => ({readable: -1, integrity: 1, complete: 1, current: 1, authoritative: 1, applicable: 1, grant: 1}),
    },
    {
      name: "corrupt ACL (integrity=0)",
      aclSource: () => ({readable: 1, integrity: 0, complete: 1, current: 1, authoritative: 1, applicable: 1, grant: 1}),
    },
    {
      name: "truncated/incomplete ACL (complete=0)",
      aclSource: () => ({readable: 1, integrity: 1, complete: 0, current: 1, authoritative: 1, applicable: 1, entries: []}),
    },
    {
      name: "stale ACL (current=0)",
      aclSource: () => ({readable: 1, integrity: 1, complete: 1, current: 0, authoritative: 1, applicable: 1, entries: []}),
    },
    {
      name: "non-authoritative ACL (authoritative=0)",
      aclSource: () => ({readable: 1, integrity: 1, complete: 1, current: 1, authoritative: 0, applicable: 1, grant: 1}),
    },
    {
      name: "inapplicable ACL (applicable=0)",
      aclSource: () => ({readable: 1, integrity: 1, complete: 1, current: 1, authoritative: 1, applicable: 0, grant: 1}),
    },
    {
      name: "corrupt entry inside entries array",
      aclSource: () => ({
        readable: 1, integrity: 1, complete: 1, current: 1, authoritative: 1, applicable: 1,
        entries: [{principal: "flow.alice", resource: "mem.region.1", action: "read", effect: 99}],
      }),
    },
    {
      name: "missing grant and entries fields",
      aclSource: () => ({readable: 1, integrity: 1, complete: 1, current: 1, authoritative: 1, applicable: 1}),
    },
  ];

  for (const c of unavailableCases) {
    let ran = 0;
    const res = evaluateMemoryAclAccess({
      principal: "flow.alice",
      resource: "mem.region.1",
      action: "read",
      aclSource: c.aclSource,
      effectAuth: 1,
      memoryCustodyVerdict: 1,
      executeEffect: () => { ran++; },
    });
    assert.equal(res.verdict, 0, c.name + ": must withhold as UNKNOWN (0), never -1 or +1");
    assert.notEqual(res.verdict, -1, c.name + ": unavailable ACL must NOT be conflated with absent-grant DENY (-1)");
    assert.notEqual(res.verdict, 1, c.name + ": unavailable ACL must NEVER fail open to ALLOW (+1)");
    assert.equal(res.admitted, false, c.name);
    assert.equal(res.entitlement, 0, c.name);
    assert.equal(res.permission, 0, c.name);
    assert.equal(res.aclSourceVerdict, 0, c.name);
    assert.equal(res.reason, "ACL_UNAVAILABLE_UNKNOWN", c.name);
    assert.equal(res.reasonCode, 3, c.name);
    assert.equal(res.effectCount, 0, c.name);
    assert.equal(ran, 0, c.name);
  }

  // Out-of-domain grant on otherwise readable ACL -> UNKNOWN (0), never DENY or ALLOW
  for (const badGrant of [2, -2, -128, NaN, null, "allow"]) {
    const res = evaluateMemoryAclAccess({
      principal: "flow.alice",
      resource: "mem.region.1",
      action: "read",
      aclSource: () => ({
        readable: 1, integrity: 1, complete: 1, current: 1, authoritative: 1, applicable: 1,
        grant: badGrant,
      }),
      effectAuth: 1,
      memoryCustodyVerdict: 1,
    });
    assert.equal(res.verdict, 0);
    assert.equal(res.entitlement, 0);
    assert.equal(res.permission, 0);
    assert.equal(res.admitted, false);
    assert.equal(res.reason, "ACL_AMBIGUOUS_GRANT_UNKNOWN");
  }

  // Verify real Phase 3 and governed-memory callers also withhold as UNKNOWN (0)
  const p3 = evaluateProtectedInputWithAclRD3579(makeHealthyProtectedInput({
    aclSource: () => { throw new Error("ACL_STORE_OFFLINE"); },
  }));
  assert.equal(p3.verdict, 0);
  assert.equal(p3.admitted, false);
  assert.equal(p3.reason, "ACL_UNAVAILABLE_UNKNOWN");
  assert.equal(p3.effectCount, 0);

  const gm = createGovernedMemory();
  const tag = gm.register("flow.alice", "protected", "Secret");
  const gmRes = gm.accessWithAcl(tag.id, "flow.alice", {
    action: "read",
    effectAuth: 1,
    aclSource: undefined,
  });
  assert.equal(gmRes.verdict, 0);
  assert.equal(gmRes.admitted, false);
  assert.equal(gmRes.reason, "ACL_UNAVAILABLE_UNKNOWN");
  assert.equal(gmRes.effectCount, 0);
  assert.deepEqual(gm.getAccessLog(tag.id), []);
});

// ============================================================================
// 3. Valid Grant Without Effect Permission, K3 Composition & Zero Cached Auth
// ============================================================================

test("RD-3579 valid grant (+1) without effect permission keeps entitlement=+1 and blocks effect", () => {
  const unk = evaluateMemoryAclAccess({
    principal: "flow.alice",
    resource: "mem.region.1",
    action: "read",
    aclSource: makeVerifiedAcl([
      {principal: "flow.alice", resource: "mem.region.1", action: "read", effect: 1},
    ]),
    effectAuth: 0,
    memoryCustodyVerdict: 1,
  });
  assert.equal(unk.entitlement, 1);
  assert.equal(unk.permission, 0);
  assert.equal(unk.verdict, 0);
  assert.equal(unk.admitted, false);
  assert.equal(unk.reason, "EFFECT_AUTH_UNKNOWN");
  assert.equal(unk.effectCount, 0);

  const den = evaluateMemoryAclAccess({
    principal: "flow.alice",
    resource: "mem.region.1",
    action: "read",
    aclSource: makeVerifiedAcl([
      {principal: "flow.alice", resource: "mem.region.1", action: "read", effect: 1},
    ]),
    effectAuth: -1,
    memoryCustodyVerdict: 1,
  });
  assert.equal(den.entitlement, 1);
  assert.equal(den.permission, -1);
  assert.equal(den.verdict, -1);
  assert.equal(den.admitted, false);
  assert.equal(den.reason, "EFFECT_AUTH_DENY");
  assert.equal(den.effectCount, 0);
});

test("RD-3579 K3 composition preserves DENY (-1) > UNKNOWN (0) > ALLOW (+1) and forbids cached auth", () => {
  const vals = [-1, 0, 1];
  for (const grant of vals) {
    for (const custody of vals) {
      const res = evaluateMemoryAclAccess({
        principal: "flow.alice",
        resource: "mem.region.1",
        action: "read",
        aclSource: () => ({
          readable: 1, integrity: 1, complete: 1, current: 1, authoritative: 1, applicable: 1,
          grant,
        }),
        effectAuth: 1,
        memoryCustodyVerdict: custody,
      });
      const expected = (grant === -1 || custody === -1) ? -1 : (grant === 1 && custody === 1 ? 1 : 0);
      assert.equal(res.verdict, expected, "grant=" + grant + " custody=" + custody);
      assert.equal(res.admitted, expected === 1);
    }
  }

  // Cached authorisation is unconditionally denied even when everything else is +1
  const cached = evaluateProtectedInputWithAclRD3579(makeHealthyProtectedInput({cachedAuth: 1}));
  assert.equal(cached.verdict, -1);
  assert.equal(cached.admitted, false);
  assert.equal(cached.reason, "CACHED_AUTH_DENY");
  assert.equal(cached.effectCount, 0);

  // Zero cached authorisation: live revocation takes effect on the very next call
  let mode = "grant";
  const dynamicAcl = () => {
    if (mode === "grant") {
      return {
        readable: 1, integrity: 1, complete: 1, current: 1, authoritative: 1, applicable: 1,
        entries: [{principal: "flow.alice", resource: "mem.region.1", action: "read", effect: 1}],
      };
    }
    if (mode === "revoked") {
      return {
        readable: 1, integrity: 1, complete: 1, current: 1, authoritative: 1, applicable: 1,
        entries: [],
      };
    }
    throw new Error("ACL_STORE_DOWN");
  };

  const r1 = evaluateMemoryAclAccess({
    principal: "flow.alice", resource: "mem.region.1", action: "read",
    aclSource: dynamicAcl, effectAuth: 1, memoryCustodyVerdict: 1,
  });
  assert.equal(r1.verdict, 1);
  assert.equal(r1.reason, "ADMITTED");

  mode = "revoked";
  const r2 = evaluateMemoryAclAccess({
    principal: "flow.alice", resource: "mem.region.1", action: "read",
    aclSource: dynamicAcl, effectAuth: 1, memoryCustodyVerdict: 1,
  });
  assert.equal(r2.verdict, -1);
  assert.equal(r2.reason, "ACL_ABSENT_GRANT_DENY");

  mode = "offline";
  const r3 = evaluateMemoryAclAccess({
    principal: "flow.alice", resource: "mem.region.1", action: "read",
    aclSource: dynamicAcl, effectAuth: 1, memoryCustodyVerdict: 1,
  });
  assert.equal(r3.verdict, 0);
  assert.equal(r3.reason, "ACL_UNAVAILABLE_UNKNOWN");
});

// ============================================================================
// 4. Negative Controls: Tampered / Unpinned WASM Fails Closed
// ============================================================================

test("RD-3579 negative control: tampered, wrong-size, or missing WASM fails closed", () => {
  const wrongPin = "0".repeat(64);
  assert.equal(
    loadPinnedZeroImportWasm(K3_ACL_WASM_URL, K3_ACL_CALLER_PINS.k3Acl.bytes, wrongPin),
    false,
  );
  assert.equal(
    loadPinnedZeroImportWasm(K3_ACL_WASM_URL, K3_ACL_CALLER_PINS.k3Acl.bytes + 1, K3_ACL_CALLER_PINS.k3Acl.sha256),
    false,
  );

  const tmpPath = join(tmpdir(), "k3_acl_tampered_" + process.pid + "_" + Date.now() + ".wasm");
  try {
    const tampered = Buffer.from(readFileSync(K3_ACL_WASM_URL));
    tampered[tampered.length - 1] ^= 0x01;
    writeFileSync(tmpPath, tampered);
    assert.equal(
      loadPinnedZeroImportWasm(pathToFileURL(tmpPath), K3_ACL_CALLER_PINS.k3Acl.bytes, K3_ACL_CALLER_PINS.k3Acl.sha256),
      false,
    );
  } finally {
    try { unlinkSync(tmpPath); } catch { /* ignore */ }
  }

  let ran = 0;
  const unverifiedK3 = createMemoryAclCaller({k3AclGate: false});
  const res1 = unverifiedK3.evaluateMemoryAclAccess({
    principal: "flow.alice", resource: "mem.region.1", action: "read",
    aclSource: makeVerifiedAcl([{principal: "flow.alice", resource: "mem.region.1", action: "read", effect: 1}]),
    effectAuth: 1, memoryCustodyVerdict: 1,
    executeEffect: () => { ran++; },
  });
  assert.equal(res1.verdict, 0);
  assert.equal(res1.admitted, false);
  assert.equal(res1.reason, "WASM_UNVERIFIED_UNKNOWN");
  assert.equal(res1.effectCount, 0);
  assert.equal(ran, 0);

  const unverifiedCaller = createMemoryAclCaller({callerGate: false});
  const res2 = unverifiedCaller.evaluateMemoryAclAccess({
    principal: "flow.alice", resource: "mem.region.1", action: "read",
    aclSource: makeVerifiedAcl([{principal: "flow.alice", resource: "mem.region.1", action: "read", effect: 1}]),
    effectAuth: 1, memoryCustodyVerdict: 1,
    executeEffect: () => { ran++; },
  });
  assert.equal(res2.verdict, 0);
  assert.equal(res2.admitted, false);
  assert.equal(res2.reason, "WASM_UNVERIFIED_UNKNOWN");
  assert.equal(res2.effectCount, 0);
  assert.equal(ran, 0);
});

// ============================================================================
// 5. Live-Compiled WASM Mutation Suite (11/11 Mutants Must Be Killed)
// ============================================================================

test("RD-3579 live-compiled WASM mutation suite kills 11/11 mutants protecting absent-grant vs unavailable-ACL", async () => {
  const callerSrc = readFileSync(CALLER_SRC_URL, "utf8");
  const k3AclSrc = readFileSync(K3_ACL_SRC_URL, "utf8");

  const callerMutants = [
    {
      name: "M01: unavailable ACL coerced to absent-grant DENY (-1) in k3CallerEntitlementFromAcl",
      find: "if aclSourceOk != 1 { return 0 }",
      replace: "if aclSourceOk != 1 { return -1 }",
      check: (caller) => {
        const r = caller.evaluateMemoryAclAccess({
          principal: "a", resource: "r", action: "read",
          aclSource: () => ({readable: 0, integrity: 1, complete: 1, current: 1, authoritative: 1, applicable: 1, grant: 1}),
          effectAuth: 1, memoryCustodyVerdict: 1,
        });
        assert.equal(r.entitlement, 0);
      },
    },
    {
      name: "M02: unavailable ACL coerced to ALLOW (+1) in k3CallerEntitlementFromAcl",
      find: "if aclSourceOk != 1 { return 0 }",
      replace: "if aclSourceOk != 1 { return 1 }",
      check: (caller) => {
        const r = caller.evaluateMemoryAclAccess({
          principal: "a", resource: "r", action: "read",
          aclSource: () => ({readable: 0, integrity: 1, complete: 1, current: 1, authoritative: 1, applicable: 1, grant: 1}),
          effectAuth: 1, memoryCustodyVerdict: 1,
        });
        assert.equal(r.entitlement, 0);
      },
    },
    {
      name: "M03: absent grant (-1) coerced to UNKNOWN (0) in k3CallerEntitlementFromAcl",
      find: "if rawGrant == -1 { return -1 }",
      replace: "if rawGrant == -1 { return 0 }",
      check: (caller) => {
        const r = caller.evaluateMemoryAclAccess({
          principal: "a", resource: "r", action: "read",
          aclSource: makeVerifiedAcl([]),
          effectAuth: 1, memoryCustodyVerdict: 1,
        });
        assert.equal(r.entitlement, -1);
      },
    },
    {
      name: "M04: absent grant (-1) coerced to ALLOW (+1) in k3CallerEntitlementFromAcl",
      find: "if rawGrant == -1 { return -1 }",
      replace: "if rawGrant == -1 { return 1 }",
      check: (caller) => {
        const r = caller.evaluateMemoryAclAccess({
          principal: "a", resource: "r", action: "read",
          aclSource: makeVerifiedAcl([]),
          effectAuth: 1, memoryCustodyVerdict: 1,
        });
        assert.equal(r.entitlement, -1);
      },
    },
    {
      name: "M05: bypass readable check in k3CallerAclSourceVerdict",
      find: "if readable != 1 { return 0 }",
      replace: "if readable == 99 { return 0 }",
      check: (caller) => {
        const r = caller.evaluateMemoryAclAccess({
          principal: "a", resource: "r", action: "read",
          aclSource: () => ({readable: 0, integrity: 1, complete: 1, current: 1, authoritative: 1, applicable: 1, grant: 1}),
          effectAuth: 1, memoryCustodyVerdict: 1,
        });
        assert.equal(r.verdict, 0);
        assert.equal(r.reason, "ACL_UNAVAILABLE_UNKNOWN");
      },
    },
    {
      name: "M06: bypass integrity check in k3CallerAclSourceVerdict",
      find: "if integrity != 1 { return 0 }",
      replace: "if integrity == 99 { return 0 }",
      check: (caller) => {
        const r = caller.evaluateMemoryAclAccess({
          principal: "a", resource: "r", action: "read",
          aclSource: () => ({readable: 1, integrity: 0, complete: 1, current: 1, authoritative: 1, applicable: 1, grant: 1}),
          effectAuth: 1, memoryCustodyVerdict: 1,
        });
        assert.equal(r.verdict, 0);
        assert.equal(r.reason, "ACL_UNAVAILABLE_UNKNOWN");
      },
    },
    {
      name: "M07: bypass cachedAuth denial in k3CallerComposeAuthorityK3",
      find: "if cachedAuth != 0 { return -1 }",
      replace: "if cachedAuth == 99 { return -1 }",
      check: (caller) => {
        const r = caller.evaluateMemoryAclAccess({
          principal: "a", resource: "r", action: "read",
          aclSource: makeVerifiedAcl([{principal: "a", resource: "r", action: "read", effect: 1}]),
          effectAuth: 1, memoryCustodyVerdict: 1, cachedAuth: 1,
        });
        assert.equal(r.verdict, -1);
      },
    },
    {
      name: "M08: UNKNOWN hides DENY in k3CallerComposeAuthorityK3",
      find: "if aclPermission == -1 { return -1 }",
      replace: "if aclPermission == -1 { return 0 }",
      check: (caller) => {
        const r = caller.evaluateMemoryAclAccess({
          principal: "a", resource: "r", action: "read",
          aclSource: makeVerifiedAcl([]),
          effectAuth: 1, memoryCustodyVerdict: 0,
        });
        assert.equal(r.verdict, -1);
      },
    },
    {
      name: "M09: conflate absent-grant reason code (4) with unavailable-ACL reason code (3)",
      find: "if entitlement == -1 { return 4 }",
      replace: "if entitlement == -1 { return 3 }",
      check: (caller) => {
        const r = caller.evaluateMemoryAclAccess({
          principal: "a", resource: "r", action: "read",
          aclSource: makeVerifiedAcl([]),
          effectAuth: 1, memoryCustodyVerdict: 1,
        });
        assert.equal(r.reason, "ACL_ABSENT_GRANT_DENY");
      },
    },
  ];

  let killed = 0;
  for (const m of callerMutants) {
    assert.equal(callerSrc.includes(m.find), true, "mutant target missing: " + m.name);
    const mutated = callerSrc.replace(m.find, m.replace);
    const compiled = await compile(mutated, "k3-acl-caller-gate.fungi");
    const mutatedCaller = createMemoryAclCaller({callerGate: compiled.exports});
    assert.throws(() => m.check(mutatedCaller), "mutant survived: " + m.name);
    killed++;
  }

  const k3AclMutants = [
    {
      name: "M10: bypass k3AclEvidenceUsable in k3_acl.fungi",
      find: "if k3AclEvidenceUsable(completeness, currency, authorityToken, applicability) != 1 { return 0 }",
      replace: "if k3AclEvidenceUsable(completeness, currency, authorityToken, applicability) == 99 { return 0 }",
      check: (caller) => {
        const r = caller.evaluateMemoryAclAccess({
          principal: "a", resource: "r", action: "read",
          aclSource: () => ({readable: 1, integrity: 1, complete: 0, current: 1, authoritative: 1, applicable: 1, grant: 1}),
          effectAuth: 1, memoryCustodyVerdict: 1,
        });
        assert.equal(r.permission, 0);
        assert.equal(r.verdict, 0);
      },
    },
    {
      name: "M11: bypass effectAuth in k3_acl.fungi",
      find: "if grant == 1 { return k3AclAnd(1, effectAuth) }",
      replace: "if grant == 1 { return k3AclAnd(1, 1) }",
      check: (caller) => {
        const r = caller.evaluateMemoryAclAccess({
          principal: "a", resource: "r", action: "read",
          aclSource: makeVerifiedAcl([{principal: "a", resource: "r", action: "read", effect: 1}]),
          effectAuth: 0, memoryCustodyVerdict: 1,
        });
        assert.equal(r.permission, 0);
        assert.equal(r.verdict, 0);
      },
    },
  ];

  for (const m of k3AclMutants) {
    assert.equal(k3AclSrc.includes(m.find), true, "mutant target missing: " + m.name);
    const mutated = k3AclSrc.replace(m.find, m.replace);
    const compiled = await compile(mutated, "k3_acl.fungi");
    const mutatedCaller = createMemoryAclCaller({k3AclGate: compiled.exports});
    assert.throws(() => m.check(mutatedCaller), "mutant survived: " + m.name);
    killed++;
  }

  assert.equal(killed, 11);
});
