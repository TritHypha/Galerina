import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  CONVENTION,
  METHOD_TIER,
  parseConvention,
  parseMethodTier,
  loadMethodCallAbiPolicy,
  resolveMethodK3,
  verifyPostLinkCallAbiK3,
  checkMethodResolutionAndCallAbi,
} from "../host/index.mjs";
import { buildMethodCallAbi } from "../wasm/build-wasm.mjs";
import { compilePure } from "../../mutation-testing/wasm/build-passive-mutation.mjs";
import { runCompilerPipeline } from "../../core-compiler/host/pipeline.mjs";
import { validateLinkTable, LINK_TABLE_SCHEMA } from "../../core-compiler/host/v2-memory-link.mjs";
import { parseProgram } from "../../core-compiler/host/parser.mjs";
import { emitGIR } from "../../core-compiler/host/gir.mjs";

const SRC_URL = new URL("../src/method_call_abi.fungi", import.meta.url);
const BOUNDARY_TOKENS = [-2147483648, -1, 0, 1, 2, 7, 2147483647];
const K3_SET = new Set([-1, 0, 1]);

test("1. zero-import WASM build is deterministic, valid, and matches manifest pin", async () => {
  const manifest = await buildMethodCallAbi({ write: false });
  assert.equal(manifest.imports, 0);
  assert.equal(manifest.exports.length, 9);
  const policy = loadMethodCallAbiPolicy();
  assert.equal(policy.wasmSha256, manifest.artifacts["wasm/method_call_abi.wasm"].sha256);
  assert.equal(policy.wasmBytes, manifest.artifacts["wasm/method_call_abi.wasm"].bytes);
});

test("2. K3 boundary grid enforces closed set {-1, 0, +1} with zero bypass cells", () => {
  const p = loadMethodCallAbiPolicy();

  // mcaExitK3: only +1 -> +1; everything else -> -1
  for (const v of BOUNDARY_TOKENS) {
    const out = p.mcaExitK3(v);
    assert.equal(out, v === 1 ? 1 : -1, "mcaExitK3 bypass on " + v);
  }

  // mcaAndK3: full boundary cartesian grid
  for (const a of BOUNDARY_TOKENS) {
    for (const b of BOUNDARY_TOKENS) {
      const out = p.mcaAndK3(a, b);
      assert.ok(K3_SET.has(out), "mcaAndK3 left closed K3 set");
      if (a === 1 && b === 1) assert.equal(out, 1);
      else assert.notEqual(out, 1, "mcaAndK3 false allow on " + a + "," + b);
    }
  }

  // mcaParamConventionK3: exact match in {1,2,3} only
  for (const a of BOUNDARY_TOKENS) {
    for (const b of BOUNDARY_TOKENS) {
      const out = p.mcaParamConventionK3(a, b);
      assert.ok(K3_SET.has(out));
      const shouldAllow = (a === 1 || a === 2 || a === 3) && a === b;
      assert.equal(out === 1, shouldAllow, "mcaParamConventionK3 unexpected allow on " + a + "," + b);
    }
  }

  // mcaCallArityK3: exact match within 0..64 only
  for (const a of BOUNDARY_TOKENS) {
    for (const b of BOUNDARY_TOKENS) {
      const out = p.mcaCallArityK3(a, b, 64);
      assert.ok(K3_SET.has(out));
      const shouldAllow = a >= 0 && a <= 64 && a === b;
      assert.equal(out === 1, shouldAllow, "mcaCallArityK3 unexpected allow on " + a + "," + b);
    }
  }

  // mcaReturnTypeK3: only (1, 1, 1) -> +1
  for (const a of BOUNDARY_TOKENS) {
    for (const b of BOUNDARY_TOKENS) {
      for (const m of [-1, 0, 1, 2]) {
        const out = p.mcaReturnTypeK3(a, b, m);
        assert.ok(K3_SET.has(out));
        assert.equal(out === 1, a === 1 && b === 1 && m === 1);
      }
    }
  }

  // mcaMethodTierPickK3: never allows receiverKnown != 1 or count >= 2 in winning tier
  for (const rk of [-1, 0, 1, 2]) {
    for (const c1 of [-1, 0, 1, 2]) {
      for (const c2 of [0, 1, 2]) {
        const out = p.mcaMethodTierPickK3(rk, c1, c2, 0, 0);
        assert.ok(K3_SET.has(out));
        const expectedAllow = rk === 1 && ((c1 === 1) || (c1 === 0 && c2 === 1));
        assert.equal(out === 1, expectedAllow, "mcaMethodTierPickK3 bypass");
      }
    }
  }
});

test("3. unified method resolver enforces strict tier precedence, refuses same-tier ambiguity, and withholds unknown receiver", () => {
  const candidates = [
    { tier: "Intrinsic", owner: "*", member: "copy", target: "intrinsic::copy", params: [], returnType: "Self" },
    { tier: "Companion", owner: "Key", member: "copy", target: "Key.copy", params: [], returnType: "Key" },
    { tier: "Companion", owner: "Key", member: "name", target: "Key.name", params: [], returnType: "String" },
    { tier: "TraitHelper", owner: "Key", member: "name", target: "Named.name_helper", params: [], returnType: "String" },
    { tier: "TraitMethod", owner: "Key", member: "hash", target: "HashA.hash", params: [], returnType: "Int" },
    { tier: "TraitMethod", owner: "Key", member: "hash", target: "HashB.hash", params: [], returnType: "Int" },
    { tier: "TraitHelper", owner: "Key", member: "describe", target: "Show.describe", params: [], returnType: "String" },
    { tier: "TraitMethod", owner: "Key", member: "describe", target: "Fmt.describe", params: [], returnType: "String" },
  ];

  // Tier 1 Intrinsic beats Tier 2 Companion
  const r1 = resolveMethodK3({ receiverHead: "view Key", member: "copy", candidates });
  assert.equal(r1.verdict, 1);
  assert.equal(r1.exitVerdict, 1);
  assert.equal(r1.tier, METHOD_TIER.INTRINSIC);
  assert.equal(r1.chosen.target, "intrinsic::copy");

  // Tier 2 Companion beats Tier 3 TraitHelper (and strips outer view/read wrappers)
  const r2 = resolveMethodK3({ receiverHead: "read view Key<Int>", member: "name", candidates });
  assert.equal(r2.verdict, 1);
  assert.equal(r2.tier, METHOD_TIER.COMPANION);
  assert.equal(r2.chosen.target, "Key.name");

  // Tier 3 TraitHelper beats Tier 4 TraitMethod
  const r3 = resolveMethodK3({ receiverHead: "Key", member: "describe", candidates });
  assert.equal(r3.verdict, 1);
  assert.equal(r3.tier, METHOD_TIER.TRAIT_HELPER);
  assert.equal(r3.chosen.target, "Show.describe");

  // Two matches in same tier (TraitMethod) => -1 DENY AMBIGUOUS_METHOD
  const amb = resolveMethodK3({ receiverHead: "Key", member: "hash", candidates });
  assert.equal(amb.verdict, -1);
  assert.equal(amb.exitVerdict, -1);
  assert.equal(amb.reason, "AMBIGUOUS_METHOD");
  assert.deepEqual(amb.ambiguousTargets, ["HashA.hash", "HashB.hash"]);

  // Unresolved receiver => 0 UNKNOWN PENDING_RECEIVER, exitVerdict -1
  const pending = resolveMethodK3({ receiverHead: "", member: "name", candidates });
  assert.equal(pending.verdict, 0);
  assert.equal(pending.exitVerdict, -1);
  assert.equal(pending.reason, "PENDING_RECEIVER");

  // Missing method => -1 DENY MISSING_METHOD
  const miss = resolveMethodK3({ receiverHead: "Key", member: "nonexistent", candidates });
  assert.equal(miss.verdict, -1);
  assert.equal(miss.exitVerdict, -1);
  assert.equal(miss.reason, "MISSING_METHOD");
});

test("4. post-link call ABI verifier enforces arity, read/write/move conventions, return type, and unique callees", () => {
  const callees = [
    {
      id: "vault.seal",
      params: [
        { convention: "read", type: "Bytes" },
        { convention: "write", type: "Region" },
        { convention: "move", type: "SecretBuf" },
      ],
      returnType: "Int",
    },
  ];

  // Happy path
  const ok = verifyPostLinkCallAbiK3({
    callees,
    calls: [{
      caller: "app.main",
      callee: "vault.seal",
      args: [{ convention: "view" }, { convention: "mut" }, { convention: "own" }],
      expectedReturnType: "Int",
    }],
  });
  assert.equal(ok.verdict, 1);
  assert.equal(ok.exitVerdict, 1);
  assert.equal(ok.failures.length, 0);

  // Arity mismatch
  const badArity = verifyPostLinkCallAbiK3({
    callees,
    calls: [{
      caller: "app.main",
      callee: "vault.seal",
      args: [{ convention: "read" }, { convention: "write" }],
      expectedReturnType: "Int",
    }],
  });
  assert.equal(badArity.verdict, -1);
  assert.equal(badArity.exitVerdict, -1);
  assert.ok(badArity.failures[0].includes("ARITY_MISMATCH"));

  // Ownership convention violation: passing read to write (Blood call_abi.blood classic bug!)
  const badConv = verifyPostLinkCallAbiK3({
    callees,
    calls: [{
      caller: "app.main",
      callee: "vault.seal",
      args: [{ convention: "read" }, { convention: "read" }, { convention: "move" }],
      expectedReturnType: "Int",
    }],
  });
  assert.equal(badConv.verdict, -1);
  assert.equal(badConv.exitVerdict, -1);
  assert.ok(badConv.failures[0].includes("CONVENTION_MISMATCH"));

  // Unknown convention => 0 UNKNOWN, production link refused (exitVerdict -1)
  const unkConv = verifyPostLinkCallAbiK3({
    callees,
    calls: [{
      caller: "app.main",
      callee: "vault.seal",
      args: [{ convention: "read" }, { convention: "unknown" }, { convention: "move" }],
      expectedReturnType: "Int",
    }],
  });
  assert.equal(unkConv.verdict, 0);
  assert.equal(unkConv.exitVerdict, -1);

  // Return type mismatch => -1 DENY
  const badRet = verifyPostLinkCallAbiK3({
    callees,
    calls: [{
      caller: "app.main",
      callee: "vault.seal",
      args: [{ convention: "read" }, { convention: "write" }, { convention: "move" }],
      expectedReturnType: "Bool",
    }],
  });
  assert.equal(badRet.verdict, -1);
  assert.equal(badRet.exitVerdict, -1);
  assert.ok(badRet.failures[0].includes("RETURN_TYPE_MISMATCH"));

  // Duplicate callee => -1 DENY AMBIGUOUS_CALLEE
  const dupCallee = verifyPostLinkCallAbiK3({
    callees: [...callees, { ...callees[0] }],
    calls: [{
      caller: "app.main",
      callee: "vault.seal",
      args: [{ convention: "read" }, { convention: "write" }, { convention: "move" }],
      expectedReturnType: "Int",
    }],
  });
  assert.equal(dupCallee.verdict, -1);
  assert.equal(dupCallee.exitVerdict, -1);
  assert.ok(dupCallee.failures[0].includes("AMBIGUOUS_CALLEE"));
});

test("5. v2-memory-link validateLinkTable enforces post-link call ABI when calls are present", () => {
  const hA = "a".repeat(64);
  const hB = "b".repeat(64);
  const baseTable = {
    schema: LINK_TABLE_SCHEMA,
    entries: [
      {
        module: "core.helpers",
        exportName: "seal",
        tier: "core-helpers",
        wasmSha256: hA,
        ambientImports: [],
        dependsOn: [],
        params: [{ convention: "read" }, { convention: "write" }],
        returnType: "Int",
      },
      {
        module: "fungi.app",
        exportName: "run",
        tier: "fungi-helpers",
        wasmSha256: hB,
        ambientImports: [],
        dependsOn: ["core.helpers"],
        params: [],
        returnType: "Int",
      },
    ],
  };

  // Valid cross-module call
  const good = validateLinkTable({
    ...baseTable,
    calls: [{
      caller: "fungi.app.run",
      callee: "core.helpers.seal",
      args: [{ convention: "read" }, { convention: "write" }],
      expectedReturnType: "Int",
    }],
  }, { expectedHashes: { "core.helpers": hA, "fungi.app": hB } });
  assert.equal(good.verdict, 1);
  assert.equal(good.callAbiVerdict, 1);
  assert.equal(good.callAbiFailures.length, 0);

  // Refused cross-module call: read passed to write param
  const bad = validateLinkTable({
    ...baseTable,
    calls: [{
      caller: "fungi.app.run",
      callee: "core.helpers.seal",
      args: [{ convention: "read" }, { convention: "read" }],
      expectedReturnType: "Int",
    }],
  }, { expectedHashes: { "core.helpers": hA, "fungi.app": hB } });
  assert.equal(bad.verdict, -1);
  assert.equal(bad.callAbiVerdict, -1);
  assert.ok(bad.callAbiFailures.length > 0);
});

test("6. compiler pipeline and direct GIR emission refuse arity mismatch, ambiguous methods, and failing post-link ABI", async () => {
  const goodSrc = `@version 1
pure flow add(a: Int, b: Int) -> Int
contract {
  intent { "Add two ints." }
  effects {}
}
{
  return a + b
}

pure flow main(x: Int) -> Int
contract {
  intent { "Call add with exact arity." }
  effects {}
}
{
  return add(x, 1)
}
`;
  const goodRes = await runCompilerPipeline(goodSrc, { file: "good.fungi", strictTypes: true, strictGovernance: true });
  const goodErrors = (goodRes.diagnostics ?? []).filter(d => d.severity === "error");
  assert.equal(goodErrors.length, 0);

  // Arity mismatch: add(x) passes 1 arg instead of 2
  const badAritySrc = `@version 1
pure flow add(a: Int, b: Int) -> Int
contract {
  intent { "Add two ints." }
  effects {}
}
{
  return a + b
}

pure flow main(x: Int) -> Int
contract {
  intent { "Call add with wrong arity." }
  effects {}
}
{
  return add(x)
}
`;
  const badRes = await runCompilerPipeline(badAritySrc, { file: "bad-arity.fungi", strictTypes: true, strictGovernance: true });
  assert.ok((badRes.diagnostics ?? []).some(d => d.code === "FUNGI-LINK-001"), "pipeline must emit FUNGI-LINK-001");
  const parsedBad = parseProgram(badAritySrc, "bad-arity.fungi", { requireVersionHeader: true });
  assert.throws(() => emitGIR(parsedBad.ast, parsedBad.flows, [], { file: "bad-arity.fungi" }), /withheld|refused|FUNGI/i);

  // Ambiguous method call via callAbiPolicy.methodTable
  const methodSrc = `@version 1
pure flow main(k: Int) -> Int
contract {
  intent { "Invoke ambiguous method." }
  effects {}
}
{
  return k.hash()
}
`;
  const ambPolicy = {
    methodTable: [
      { tier: "TraitMethod", owner: "Int", member: "hash", target: "HashA.hash", params: [], returnType: "Int" },
      { tier: "TraitMethod", owner: "Int", member: "hash", target: "HashB.hash", params: [], returnType: "Int" },
    ],
  };
  const ambRes = await runCompilerPipeline(methodSrc, { file: "amb.fungi", strictTypes: true, strictGovernance: true, callAbiPolicy: ambPolicy });
  assert.ok((ambRes.diagnostics ?? []).some(d => d.code === "FUNGI-METHOD-001"), "pipeline must emit FUNGI-METHOD-001");
  const parsedAmb = parseProgram(methodSrc, "amb.fungi", { requireVersionHeader: true });
  assert.throws(() => emitGIR(parsedAmb.ast, parsedAmb.flows, [], { file: "amb.fungi", callAbiPolicy: ambPolicy }), /withheld|refused|FUNGI/i);

  // Failing postLink ABI refused by both pipeline and emitGIR
  const badPostLink = {
    postLink: {
      callees: [{ id: "m.fn", params: [{ convention: "write" }], returnType: "Int" }],
      calls: [{ caller: "main", callee: "m.fn", args: [{ convention: "read" }], expectedReturnType: "Int" }],
    },
  };
  const plRes = await runCompilerPipeline(goodSrc, { file: "good.fungi", strictTypes: true, strictGovernance: true, callAbiPolicy: badPostLink });
  assert.ok((plRes.diagnostics ?? []).some(d => d.code === "FUNGI-LINK-004"), "pipeline must emit FUNGI-LINK-004");
  const parsedGood = parseProgram(goodSrc, "good.fungi", { requireVersionHeader: true });
  assert.throws(() => emitGIR(parsedGood.ast, parsedGood.flows, [], { file: "good.fungi", callAbiPolicy: badPostLink }), /withheld|refused|FUNGI/i);
});

test("7. security mutation-kill suite: 10/10 K3 policy mutants killed (0 survivors)", async () => {
  const baseSrc = readFileSync(SRC_URL, "utf8");
  const mutants = [
    {
      name: "M1: mcaExitK3 admits UNKNOWN (0) as +1",
      needle: "      1 => return 1\n      _ => return -1",
      replace: "      1 => return 1\n      0 => return 1\n      _ => return -1",
      check: ex => assert.equal(ex.mcaExitK3(0), -1),
    },
    {
      name: "M2: mcaAndK3 treats left == 0 as +1",
      needle: "if left == 0 { return 0 } else {",
      replace: "if left == 0 { return 1 } else {",
      check: ex => assert.equal(ex.mcaAndK3(0, 1), 0),
    },
    {
      name: "M3: mcaMethodTierPickK3 admits >=2 intrinsic matches",
      needle: "if intrinsicCount == 1 { return 1 } else { return -1 }",
      replace: "if intrinsicCount >= 1 { return 1 } else { return -1 }",
      check: ex => assert.equal(ex.mcaMethodTierPickK3(1, 2, 0, 0, 0), -1),
    },
    {
      name: "M4: mcaMethodTierPickK3 admits >=2 companion matches",
      needle: "if companionCount == 1 { return 1 } else { return -1 }",
      replace: "if companionCount >= 1 { return 1 } else { return -1 }",
      check: ex => assert.equal(ex.mcaMethodTierPickK3(1, 0, 2, 0, 0), -1),
    },
    {
      name: "M5: mcaMethodTierPickK3 admits unresolved receiver (0) as +1",
      needle: "if receiverKnown == 0 { return 0 } else {",
      replace: "if receiverKnown == 0 { return 1 } else {",
      check: ex => assert.equal(ex.mcaMethodTierPickK3(0, 1, 0, 0, 0), 0),
    },
    {
      name: "M6: mcaCallArityK3 drops exact arity equality",
      needle: "if argCount == paramCount { return 1 } else { return -1 }",
      replace: "if argCount >= 0 { return 1 } else { return -1 }",
      check: ex => assert.equal(ex.mcaCallArityK3(1, 2, 64), -1),
    },
    {
      name: "M7: mcaParamConventionK3 allows read->write mismatch",
      needle: "if callerConv == calleeConv { return 1 } else { return -1 }",
      replace: "if callerConv <= calleeConv { return 1 } else { return -1 }",
      check: ex => assert.equal(ex.mcaParamConventionK3(1, 2), -1),
    },
    {
      name: "M8: mcaParamConventionK3 allows unknown convention (0) as +1",
      needle: "if callerConv == 0 { return 0 } else {",
      replace: "if callerConv == 0 { return 1 } else {",
      check: ex => assert.equal(ex.mcaParamConventionK3(0, 1), 0),
    },
    {
      name: "M9: mcaReturnTypeK3 admits return type mismatch",
      needle: "                      1 => return 1\n                      0 => return 0\n                      _ => return -1",
      replace: "                      1 => return 1\n                      0 => return 0\n                      _ => return 1",
      check: ex => assert.equal(ex.mcaReturnTypeK3(1, 1, -1), -1),
    },
    {
      name: "M10: mcaProductionLinkGateK3 ignores allCallsVerdict",
      needle: "    let a: Int = mcaAndK3(linkTableVerdict, allCallsVerdict)\n    return mcaAndK3(a, methodVerdict)",
      replace: "    let a: Int = mcaAndK3(linkTableVerdict, methodVerdict)\n    return a",
      check: ex => assert.equal(ex.mcaProductionLinkGateK3(1, 1, -1, 1), -1),
    },
  ];

  let killed = 0;
  for (const m of mutants) {
    const idx = baseSrc.indexOf(m.needle);
    assert.notEqual(idx, -1, "mutant needle missing: " + m.name);
    const mutated = baseSrc.slice(0, idx) + m.replace + baseSrc.slice(idx + m.needle.length);
    const compiled = await compilePure(mutated, "mutant.fungi");
    const inst = new WebAssembly.Instance(compiled.module, {});
    let survived = false;
    try {
      m.check(inst.exports);
      survived = true;
    } catch {
      killed += 1;
    }
    assert.equal(survived, false, "MUTANT SURVIVED: " + m.name);
  }
  assert.equal(killed, mutants.length);
});

test("8. parseConvention and parseMethodTier handle valid and invalid tokens fail-closed", () => {
  assert.equal(parseConvention("read"), CONVENTION.READ);
  assert.equal(parseConvention("view"), CONVENTION.READ);
  assert.equal(parseConvention("write"), CONVENTION.WRITE);
  assert.equal(parseConvention("mut"), CONVENTION.WRITE);
  assert.equal(parseConvention("move"), CONVENTION.MOVE);
  assert.equal(parseConvention("own"), CONVENTION.MOVE);
  assert.equal(parseConvention("unknown"), CONVENTION.UNKNOWN);
  assert.equal(parseConvention("bogus"), -1);
  assert.equal(parseConvention(99), -1);

  assert.equal(parseMethodTier("Intrinsic"), METHOD_TIER.INTRINSIC);
  assert.equal(parseMethodTier("Companion"), METHOD_TIER.COMPANION);
  assert.equal(parseMethodTier("TraitHelper"), METHOD_TIER.TRAIT_HELPER);
  assert.equal(parseMethodTier("TraitMethod"), METHOD_TIER.TRAIT_METHOD);
  assert.equal(parseMethodTier("Other"), -1);
});
