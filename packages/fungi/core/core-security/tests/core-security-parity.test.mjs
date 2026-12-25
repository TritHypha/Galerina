import assert from "node:assert/strict";
import test from "node:test";
import { buildAll } from "../wasm/build-wasm.mjs";
import * as fungiSec from "../host/index.mjs";
import * as legacySec from "../../../../../packages-ts/galerina-core-security/dist/index.js";

test("core-security WASM manifest matches compiled .fungi sources byte-for-byte", async () => {
  const manifest = await buildAll({ write: false });
  assert.equal(manifest.schema, "galerina.core-security.wasm-manifest.v1");
  assert.deepEqual(Object.keys(manifest.modules).sort(), [
    "security_crypto_and_report",
    "security_permissions",
    "security_redaction",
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
