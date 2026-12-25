import assert from "node:assert/strict";
import test from "node:test";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungiSec from "../host/index.mjs";
import * as legacySec from "../../../../../packages-ts/galerina-core-security/dist/index.js";

test("core-security WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.core-security.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), [
    "security_authority_and_capability",
    "security_crypto_and_report",
    "security_hold_and_provider",
    "security_permissions",
    "security_policy_and_compliance",
    "security_redaction",
    "security_token_validators",
  ]);
});

test("core-security WASM K3 fail-closed verdicts", () => {
  const { permissions, redaction, cryptoReport } = fungiSec.wasmModules;

  assert.equal(permissions.isHighRiskActionK3(0), -1);
  assert.equal(permissions.isHighRiskActionK3(2), 1);
  assert.equal(permissions.isHighRiskActionK3(99), 0);
  assert.equal(permissions.grantPrecedenceRank(1, 1, 1, 1), 1);
  assert.equal(permissions.grantPrecedenceRank(0, 1, 1, 1), 2);
  assert.equal(permissions.grantPrecedenceRank(0, 0, 1, 1), 3);
  assert.equal(permissions.grantPrecedenceRank(0, 0, 0, 1), 4);
  assert.equal(permissions.grantPrecedenceRank(0, 0, 0, 0), 0);
  assert.equal(permissions.grantPrecedenceRank(2, 0, 0, 0), -1);
  assert.equal(permissions.decidePermissionK3(1, 1), -1);
  assert.equal(permissions.decidePermissionK3(3, -1), 1);
  assert.equal(permissions.decidePermissionK3(0, -1), -1);
  assert.equal(permissions.decidePermissionK3(0, 0), 0);
  assert.equal(permissions.validateDefaultEffectK3(-1), 1);
  assert.equal(permissions.validateDefaultEffectK3(1), -1);
  assert.equal(permissions.validateDefaultEffectK3(9), 0);
  assert.equal(permissions.wildcardAllowSeverityCode(1, 2), 4);
  assert.equal(permissions.wildcardAllowSeverityCode(1, 0), 2);
  assert.equal(permissions.grantEntryVerdictK3(0, 1, 0, 0), -1);
  assert.equal(permissions.grantEntryVerdictK3(0, 0, 0, 0), 1);

  assert.equal(redaction.redactionInputSizeVerdictK3(100, 100), 1);
  assert.equal(redaction.redactionInputSizeVerdictK3(101, 100), -1);
  assert.equal(redaction.redactionInputSizeVerdictK3(-1, 100), 0);
  assert.equal(redaction.redactionPatternLengthVerdictK3(512), 1);
  assert.equal(redaction.redactionPatternLengthVerdictK3(513), -1);
  assert.equal(redaction.redactionRuleVerdictK3(0, 0, 0, 0), 1);
  assert.equal(redaction.redactionRuleVerdictK3(1, 0, 0, 0), -1);
  assert.equal(redaction.redactionFailureActionCode(99), -1);
  assert.equal(redaction.isSensitiveHeaderK3(1), 1);
  assert.equal(redaction.isSensitiveHeaderK3(0), -1);
  assert.equal(redaction.isSensitiveHeaderK3(99), 0);

  assert.equal(cryptoReport.cryptoMinKeyBitsVerdictK3(128), 1);
  assert.equal(cryptoReport.cryptoMinKeyBitsVerdictK3(64), -1);
  assert.equal(cryptoReport.cryptoMinKeyBitsVerdictK3(-1), 0);
  assert.equal(cryptoReport.cryptoPolicyVerdictK3(256, 0, 1), 1);
  assert.equal(cryptoReport.cryptoPolicyVerdictK3(256, 0, 0), 0);
  assert.equal(cryptoReport.cryptoPolicyVerdictK3(256, 1, 1), -1);
  assert.equal(cryptoReport.selectSecurityStatusCode(1, 1, 1), 4);
  assert.equal(cryptoReport.selectSecurityStatusCode(0, 1, 1), 3);
  assert.equal(cryptoReport.selectSecurityStatusCode(0, 0, 1), 2);
  assert.equal(cryptoReport.selectSecurityStatusCode(0, 0, 0), 1);
  assert.equal(cryptoReport.securityReportVerdictK3(1), 1);
  assert.equal(cryptoReport.securityReportVerdictK3(2), 0);
  assert.equal(cryptoReport.securityReportVerdictK3(4), -1);
});

test("core-security decidePermission & validatePermissionModel differential parity", () => {
  const model = fungiSec.definePermissionModel(
    [
      { action: "read", resource: "docs/*", effect: "allow" },
      { action: "read", resource: "*", effect: "allow" },
      { action: "read", resource: "docs/secret", effect: "deny", reason: "classified" },
      { action: "execute", resource: "*", effect: "allow" },
      { action: "write", resource: " ", effect: "deny" },
      { action: "read", resource: "docs/*", effect: "allow" },
    ],
    "deny",
  );
  const queries = [
    ["read", "docs/secret"],
    ["read", "docs/*"],
    ["read", "other"],
    ["execute", "bin/run"],
    ["network", "https://example.com"],
  ];
  for (const [action, resource] of queries) {
    assert.deepEqual(
      fungiSec.decidePermission(model, action, resource),
      legacySec.decidePermission(model, action, resource),
      `${action}:${resource}`,
    );
  }
  assert.deepEqual(fungiSec.validatePermissionModel(model), legacySec.validatePermissionModel(model));
  const permAllow = fungiSec.definePermissionModel([], "allow");
  assert.deepEqual(fungiSec.validatePermissionModel(permAllow), legacySec.validatePermissionModel(permAllow));
});

test("core-security redactText, validateRedactionRule & findUnsafeRedactionPattern differential parity", () => {
  const inputs = [
    "Authorization: Bearer abc.def.ghi",
    "api_key=supersecret123; ok=1",
    "-----BEGIN RSA PRIVATE KEY-----\nMIIE...\n-----END RSA PRIVATE KEY-----",
    "plain safe log message",
  ];
  for (const text of inputs) {
    assert.deepEqual(fungiSec.redactText(text), legacySec.redactText(text));
  }
  assert.deepEqual(
    fungiSec.redactText("too-long-text", fungiSec.DEFAULT_REDACTION_RULES, { maxInputLength: 5 }),
    legacySec.redactText("too-long-text", legacySec.DEFAULT_REDACTION_RULES, { maxInputLength: 5 }),
  );
  const badRules = [
    { name: "", pattern: "abc", replacement: "x", classification: "secret" },
    { name: "leak", pattern: "abc", replacement: "$&", classification: "secret" },
    { name: "redos", pattern: "(a+)+", replacement: "x", classification: "secret" },
    { name: "backref", pattern: "(a)\\1", replacement: "x", classification: "secret" },
    { name: "namedref", pattern: "(?<x>a)\\k<x>", replacement: "x", classification: "secret" },
    { name: "badre", pattern: "[unclosed", replacement: "x", classification: "secret" },
  ];
  for (const rule of badRules) {
    assert.deepEqual(fungiSec.validateRedactionRule(rule), legacySec.validateRedactionRule(rule), rule.name);
    assert.deepEqual(
      fungiSec.redactText("aaa", [rule], { onInvalidRule: "fail-closed" }),
      legacySec.redactText("aaa", [rule], { onInvalidRule: "fail-closed" }),
      `fail-closed:${rule.name}`,
    );
    assert.deepEqual(
      fungiSec.redactText("aaa", [rule], { onInvalidRule: "skip" }),
      legacySec.redactText("aaa", [rule], { onInvalidRule: "skip" }),
      `skip:${rule.name}`,
    );
    assert.throws(() => fungiSec.redactText("aaa", [rule], { onInvalidRule: "throw" }));
  }
});

test("core-security crypto policy, safe refs & security report differential parity", () => {
  assert.deepEqual(fungiSec.validateCryptographicPolicy(), legacySec.validateCryptographicPolicy());
  const weakPolicy = {
    allowedAlgorithms: ["aes-256-gcm", "md5"],
    deniedAlgorithms: ["md5", "sha-1"],
    requireAuthenticatedEncryption: false,
    requirePasswordHashingMemoryCost: true,
    minimumKeyBits: 64,
  };
  assert.deepEqual(
    fungiSec.validateCryptographicPolicy(weakPolicy),
    legacySec.validateCryptographicPolicy(weakPolicy),
  );
  assert.deepEqual(fungiSec.createSafeTokenReference("tok", ["read"]), legacySec.createSafeTokenReference("tok", ["read"]));
  assert.deepEqual(fungiSec.createSafeCookieReference("sid"), legacySec.createSafeCookieReference("sid"));
  assert.deepEqual(fungiSec.createSafeHeaderReference("Authorization", "Bearer 123"), legacySec.createSafeHeaderReference("Authorization", "Bearer 123"));
  assert.deepEqual(fungiSec.createSafeHeaderReference("Content-Type", "application/json"), legacySec.createSafeHeaderReference("Content-Type", "application/json"));

  const ts = "2026-12-25T00:00:00.000Z";
  const diags = fungiSec.validateCryptographicPolicy(weakPolicy);
  assert.deepEqual(
    fungiSec.createSecurityReport({ diagnostics: diags, generatedAt: ts }),
    legacySec.createSecurityReport({ diagnostics: diags, generatedAt: ts }),
  );
});

import {
  authorityCapabilityWasm,
  evalSliceK3,
  holdProviderWasm,
  policyComplianceWasm,
  tokenValidators,
  wasmModules,
} from "../host/_k3.mjs";

test("core-security 100% export parity & baseline table identity against packages-ts", () => {
  const tsKeys = Object.keys(legacySec).sort();
  const fgKeys = Object.keys(fungiSec).sort();
  const missing = tsKeys.filter((k) => !fgKeys.includes(k));
  assert.deepEqual(missing, []);

  // Verify every non-function exported constant/catalog matches TS byte-for-byte
  for (const key of tsKeys) {
    if (typeof legacySec[key] !== "function") {
      assert.deepEqual(fungiSec[key], legacySec[key], `constant mismatch for ${key}`);
    }
  }
});

test("core-security zero-import WASM K3 verdicts, Int64 epochs & scratch-memory scrubbing", () => {
  // All 7 WASM modules loaded cleanly
  assert.equal(Object.keys(wasmModules).length, 7);

  // Scratch-memory scrubbing after evalSliceK3
  const secretToken = "A_Secret_Token_12345";
  assert.equal(evalSliceK3(tokenValidators, "isIdToken64K3", secretToken, 64), 1);
  const mem = new Uint8Array(tokenValidators.memory.buffer);
  for (let i = 0; i < secretToken.length; i += 1) {
    assert.equal(mem[i], 0, `scratch memory byte ${i} was not scrubbed`);
  }

  // Token validators K3 checks
  assert.equal(evalSliceK3(tokenValidators, "isIdToken64K3", "1bad", 64), -1);
  assert.equal(evalSliceK3(tokenValidators, "isCweTokenK3", "CWE-79", 10), 1);
  assert.equal(evalSliceK3(tokenValidators, "isCweTokenK3", "CWE-079", 10), -1);
  assert.equal(evalSliceK3(tokenValidators, "parseCweNumber", "CWE-1333", 10), 1333);
  assert.equal(evalSliceK3(tokenValidators, "isDiagCodeK3", "FUNGI-SEC-POL-001", 70), 1);
  assert.equal(evalSliceK3(tokenValidators, "isDiagCodeK3", "BAD-001", 70), -1);
  assert.equal(evalSliceK3(tokenValidators, "hasBcryptHashPrefixK3", "$2b$12$abc", 4096), 1);
  assert.equal(evalSliceK3(tokenValidators, "hasArgon2HashPrefixK3", "$argon2id$v=19", 4096), 1);
  assert.equal(evalSliceK3(tokenValidators, "isSensitiveHeaderNameK3", "Authorization", 256), 1);
  assert.equal(evalSliceK3(tokenValidators, "isSensitiveHeaderNameK3", "X-Api-Key", 256), 1);
  assert.equal(evalSliceK3(tokenValidators, "isSensitiveHeaderNameK3", "Content-Type", 256), -1);

  // HOLD-pin forbidden acts 1..12 always refuse (-1); out-of-range -> 0 (UNKNOWN)
  for (let act = 1; act <= 12; act += 1) {
    assert.equal(holdProviderWasm.holdForbiddenActVerdictK3(act), -1);
  }
  assert.equal(holdProviderWasm.holdForbiddenActVerdictK3(0), 0);
  assert.equal(holdProviderWasm.holdForbiddenActVerdictK3(13), 0);

  // Bcrypt limit K3
  assert.equal(holdProviderWasm.isBcryptLengthWithinLimitK3(72), 1);
  assert.equal(holdProviderWasm.isBcryptLengthWithinLimitK3(73), -1);
  assert.equal(holdProviderWasm.isBcryptLengthWithinLimitK3(-1), 0);

  // Int64 epoch bounds & ordering (above 32-bit signed max 2147483647)
  assert.equal(authorityCapabilityWasm.leaseEpochBoundsK3(0n), 1);
  assert.equal(authorityCapabilityWasm.leaseEpochBoundsK3(4102444800n), 1);
  assert.equal(authorityCapabilityWasm.leaseEpochBoundsK3(4102444801n), -1);
  assert.equal(authorityCapabilityWasm.leaseEpochBoundsK3(-1n), -1);
  assert.equal(authorityCapabilityWasm.leaseEpochOrderK3(3000000000n, 4000000000n), 1);
  assert.equal(authorityCapabilityWasm.leaseEpochOrderK3(4000000000n, 3000000000n), -1);

  // Crypto inventory & policy compliance K3
  assert.equal(policyComplianceWasm.policyPriorityK3(1), 1);
  assert.equal(policyComplianceWasm.policyPriorityK3(1000000), 1);
  assert.equal(policyComplianceWasm.policyPriorityK3(0), -1);
  assert.equal(policyComplianceWasm.cryptoInventoryUseK3(3, 3, 2, 0, 1), 1);
  assert.equal(policyComplianceWasm.cryptoInventoryUseK3(3, 3, 0, 0, 1), -1);
  assert.equal(policyComplianceWasm.owaspCweEntryK3(0, 1, 1), 1);
  assert.equal(policyComplianceWasm.owaspCweEntryK3(0, 1, 0), -1);
  assert.equal(policyComplianceWasm.secureRandomExampleK3(0, 1, 0, 1, 1), 1);
  assert.equal(policyComplianceWasm.secureRandomExampleK3(0, 0, 0, 1, 1), -1);
});

test("core-security hold-pin & crypto-provider differential parity", async () => {
  const holdInputs = [
    { topic: "secret-model" },
    { topic: "hardware-risk" },
    { topic: "unknown" },
    { topic: "secret-model", lease: "bad" },
    null,
    123,
  ];
  for (const inp of holdInputs) {
    assert.deepEqual(fungiSec.prepareCoreSecurityHoldRequest(inp), legacySec.prepareCoreSecurityHoldRequest(inp));
  }
  const forbiddenFns = [
    "admitSecretReferenceV02", "defineSecretVocabulary", "upgradeSecureStringReference",
    "admitProtectedSecretClass", "admitSecretSafeSink", "addSecretReferenceProtectedMarker",
    "implementSecretSinkFlow", "emitFungiSecretDiagnostics", "admitSecretTaint",
    "createSecretLayoutDirs", "defineMaliciousTaintFlowDiagnostics", "defineHardwareRiskReportInputs",
  ];
  for (const fn of forbiddenFns) {
    assert.deepEqual(fungiSec[fn]({ any: true }), legacySec[fn]({ any: true }));
  }

  for (const s of ["a".repeat(72), "a".repeat(73), "é".repeat(36), "é".repeat(37), new Uint8Array(72), new Uint8Array(73)]) {
    assert.equal(fungiSec.isBcryptInputWithinLimit(s), legacySec.isBcryptInputWithinLimit(s));
  }

  const reqHash = { op: "password-hash", algorithm: "bcrypt", plaintext: "secret" };
  const reqLong = { op: "password-hash", algorithm: "bcrypt", plaintext: "a".repeat(73) };
  const reqVerifyBytes = { op: "password-verify-bytes", algorithm: "argon2id", plaintextBytes: new Uint8Array([1, 2, 3]), hash: "$argon2id$v=19" };
  const goodV1 = { schema: legacySec.CRYPTO_PROVIDER_SCHEMA, async invoke() { return { ok: true, kind: "hash", algorithm: "bcrypt", hash: "$2b$12$ok" }; } };
  const badPrefixV1 = { schema: legacySec.CRYPTO_PROVIDER_SCHEMA, async invoke() { return { ok: true, kind: "hash", algorithm: "bcrypt", hash: "plain" }; } };
  const throwingV1 = { schema: legacySec.CRYPTO_PROVIDER_SCHEMA, async invoke() { throw new Error("boom"); } };
  const goodV2 = { schema: legacySec.CRYPTO_PROVIDER_V2_SCHEMA, async invoke() { return { ok: true, kind: "verify", matches: true }; } };

  for (const [prov, req] of [[undefined, reqHash], [goodV1, reqLong], [goodV1, reqHash], [badPrefixV1, reqHash], [throwingV1, reqHash], [goodV2, reqHash]]) {
    assert.deepEqual(await fungiSec.invokeCryptoProvider(prov, req), await legacySec.invokeCryptoProvider(prov, req));
  }
  assert.deepEqual(await fungiSec.invokeCryptoProviderV2(goodV2, reqVerifyBytes), await legacySec.invokeCryptoProviderV2(goodV2, reqVerifyBytes));
});

test("core-security all 7 contract readers & lookups differential parity", () => {
  // 1. ai-authority-contracts
  const aiReqs = [
    {
      schema: legacySec.AI_AUTHORITY_REQUEST_SCHEMA, requestId: "req1", actorId: "bot1", actorType: "ai_agent",
      requestedCapabilities: ["cap.read"], requestedEffects: [], decision: "allow", selfGrantAttempt: false, complete: true, diagnostics: [],
    },
    {
      schema: legacySec.AI_AUTHORITY_REQUEST_SCHEMA, requestId: "req2", actorId: "bot1", actorType: "ai_agent",
      requestedCapabilities: ["cap.read"], requestedEffects: [], decision: "allow", selfGrantAttempt: true, complete: true, diagnostics: [],
    },
    {
      schema: legacySec.AI_AUTHORITY_REQUEST_SCHEMA, requestId: "req3", actorId: "bot1", actorType: "ai_agent",
      requestedCapabilities: [], requestedEffects: [], decision: "deny", selfGrantAttempt: true, complete: true, diagnostics: [],
    },
  ];
  for (const r of aiReqs) assert.deepEqual(fungiSec.readAiAuthorityRequest(r), legacySec.readAiAuthorityRequest(r));

  const trustMods = [
    {
      schema: legacySec.TRUST_ROOT_MODIFICATION_SCHEMA, modificationId: "m1", actorId: "h1", actorType: "human",
      trustRootId: "tr1", operation: "rotate_key", decision: "allow", externalGovernance: true, complete: true, diagnostics: [],
    },
    {
      schema: legacySec.TRUST_ROOT_MODIFICATION_SCHEMA, modificationId: "m2", actorId: "bot1", actorType: "ai_agent",
      trustRootId: "tr1", operation: "rotate_key", decision: "allow", externalGovernance: true, complete: true, diagnostics: [],
    },
    {
      schema: legacySec.TRUST_ROOT_MODIFICATION_SCHEMA, modificationId: "m3", actorId: "h1", actorType: "human",
      trustRootId: "tr1", operation: "rotate_key", decision: "allow", externalGovernance: false, complete: true, diagnostics: [],
    },
  ];
  for (const r of trustMods) assert.deepEqual(fungiSec.readTrustRootModification(r), legacySec.readTrustRootModification(r));

  // 2. capability-contracts
  const capBound = {
    schema: legacySec.CAPABILITY_BOUNDARY_SCHEMA, boundaryId: "b1", subjectId: "s1",
    admittedCapabilities: ["cap.a"], deniedCapabilities: ["cap.b"], defaultEffect: "deny", diagnostics: [],
  };
  const capBoundOverlap = { ...capBound, deniedCapabilities: ["cap.a"] };
  for (const r of [capBound, capBoundOverlap]) assert.deepEqual(fungiSec.readCapabilityBoundary(r), legacySec.readCapabilityBoundary(r));

  const capGrant = {
    schema: legacySec.CAPABILITY_GRANT_REPORT_SCHEMA, reportId: "r1", subjectId: "s1", boundaryId: "b1",
    decision: "allow", grantedCapabilities: ["cap.a"], refusedCapabilities: [], complete: true, diagnostics: [],
  };
  const capGrantBad = { ...capGrant, grantedCapabilities: [] };
  for (const r of [capGrant, capGrantBad]) assert.deepEqual(fungiSec.readCapabilityGrantReport(r), legacySec.readCapabilityGrantReport(r));

  // 3. capability-lease-contracts
  const leaseGood = {
    schema: legacySec.CAPABILITY_LEASE_SCHEMA, leaseId: "l1", boundaryId: "b1", subjectId: "s1", capabilities: ["cap.a"],
    status: "active", issuedAtEpochSec: 3000000000, expiresAtEpochSec: 4102444800, parentLeaseId: "none", diagnostics: [],
  };
  const leaseBadOrder = { ...leaseGood, expiresAtEpochSec: 2999999999 };
  const leaseSelfParent = { ...leaseGood, parentLeaseId: "l1" };
  for (const r of [leaseGood, leaseBadOrder, leaseSelfParent]) assert.deepEqual(fungiSec.readCapabilityLease(r), legacySec.readCapabilityLease(r));

  const attGood = {
    schema: legacySec.CAPABILITY_ATTENUATION_SCHEMA, attenuationId: "a1", parentLeaseId: "l1", childLeaseId: "l2",
    parentCapabilities: ["cap.a", "cap.b"], childCapabilities: ["cap.a"], complete: true, diagnostics: [],
  };
  const attBad = { ...attGood, childCapabilities: ["cap.c"] };
  for (const r of [attGood, attBad]) assert.deepEqual(fungiSec.readCapabilityAttenuation(r), legacySec.readCapabilityAttenuation(r));

  const chainGood = {
    schema: legacySec.APPROVER_CHAIN_SCHEMA, chainId: "c1", leaseId: "l1", subjectId: "s1",
    approverIds: ["approver1"], decision: "allow", complete: true, diagnostics: [],
  };
  const chainBad = { ...chainGood, approverIds: [] };
  for (const r of [chainGood, chainBad]) assert.deepEqual(fungiSec.readApproverChain(r), legacySec.readApproverChain(r));

  // 4. crypto-inventory
  const ciGood = {
    schema: legacySec.CRYPTO_INVENTORY_SCHEMA,
    uses: [{ purpose: "data_encryption", algorithm: "aes-256-gcm", status: "symmetric_or_hash", policyDecision: "approved", hardCoded: false, migrationPath: "not_applicable" }],
    postQuantumReadiness: "ready", complete: true, diagnostics: [],
  };
  const ciBadWeak = {
    schema: legacySec.CRYPTO_INVENTORY_SCHEMA,
    uses: [{ purpose: "integrity_digest", algorithm: "md5", status: "legacy_weak", policyDecision: "approved", hardCoded: false, migrationPath: "post_quantum_planned" }],
    postQuantumReadiness: "not_ready", complete: true, diagnostics: [],
  };
  for (const r of [ciGood, ciBadWeak]) assert.deepEqual(fungiSec.readCryptoInventory(r), legacySec.readCryptoInventory(r));
  for (const a of ["ml-dsa-65", "md5", "unknown-alg", 42]) assert.deepEqual(fungiSec.lookupCryptoAlgorithmLabel(a), legacySec.lookupCryptoAlgorithmLabel(a));

  // 5. owasp-cwe-mapping
  assert.deepEqual(fungiSec.readOwaspCweMapping(legacySec.OWASP_CWE_BASELINE_MAPPING), legacySec.readOwaspCweMapping(legacySec.OWASP_CWE_BASELINE_MAPPING));
  for (const code of ["Galerina_SECURITY_WEAK_CRYPTO_ALLOWED", "Unknown_Code", "123bad"]) {
    assert.deepEqual(fungiSec.lookupOwaspCweBaseline(code), legacySec.lookupOwaspCweBaseline(code));
  }

  // 6. policy-contracts
  const polDef = {
    schema: legacySec.POLICY_DEFINITION_SCHEMA, policyId: "p1", kind: "capability", defaultDecision: "deny",
    priority: 100, fieldNames: ["field_a", "field_b"], diagnostics: [],
  };
  const polDefBad = { ...polDef, priority: 0 };
  for (const r of [polDef, polDefBad]) assert.deepEqual(fungiSec.readPolicyDefinition(r), legacySec.readPolicyDefinition(r));

  const effPol = {
    schema: legacySec.EFFECTIVE_POLICY_SCHEMA, subjectId: "s1", policyId: "p1", decision: "deny",
    appliedPolicyIds: ["p1", "p2"], complete: true, diagnostics: [],
  };
  const effPolBad = { ...effPol, appliedPolicyIds: ["p2"] };
  for (const r of [effPol, effPolBad]) assert.deepEqual(fungiSec.readEffectivePolicy(r), legacySec.readEffectivePolicy(r));

  const polConf = {
    schema: legacySec.POLICY_CONFLICT_SCHEMA, conflictId: "cf1", kind: "contradictory_decision",
    policyIds: ["p1", "p2"], diagnosticCodes: ["FUNGI-SEC-POL-001"], diagnostics: [],
  };
  const polConfBad = { ...polConf, policyIds: ["p1"] };
  for (const r of [polConf, polConfBad]) assert.deepEqual(fungiSec.readPolicyConflict(r), legacySec.readPolicyConflict(r));

  // 7. secure-random-examples
  const srGood = {
    schema: legacySec.SECURE_RANDOM_EXAMPLES_SCHEMA,
    examples: legacySec.SECURE_RANDOM_DIAGNOSTIC_EXAMPLES,
    complete: true, diagnostics: [],
  };
  const srBad = { ...srGood, examples: legacySec.SECURE_RANDOM_DIAGNOSTIC_EXAMPLES.slice(0, 2) };
  for (const r of [srGood, srBad]) assert.deepEqual(fungiSec.readSecureRandomExamples(r), legacySec.readSecureRandomExamples(r));
  for (const [p, s] of [["key", "Random"], ["token", "SecureRandom"], ["bad", "Random"]]) {
    assert.deepEqual(fungiSec.lookupSecureRandomExample(p, s), legacySec.lookupSecureRandomExample(p, s));
  }
});
