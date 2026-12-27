import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  OPENAI_POLICY,
  defineNetworkPolicy,
  productionNetworkPolicy,
  validateNetworkPolicy,
} from "../host/index.mjs";
import { wasm } from "../host/_k3.mjs";

const errors = (p) => validateNetworkPolicy(p).filter((d) => d.severity === "error").map((d) => d.code);
const warnings = (p) => validateNetworkPolicy(p).filter((d) => d.severity === "warning").map((d) => d.code);
const openaiAllow = {
  direction: "outbound",
  protocol: "https",
  effect: "allow",
  hosts: ["api.openai.com"],
  ports: [443],
};

describe("core-network WASM K3 policy upgrade gates (zero-import fail-closed)", () => {
  it("aiProviderGovernanceVerdictK3 cartesian grid: only the single zero-trust happy path returns +1", () => {
    let allowCount = 0;
    for (let a = 0; a <= 1; a++)
      for (let b = 0; b <= 1; b++)
        for (let c = 0; c <= 1; c++)
          for (let d = 0; d <= 1; d++)
            for (let e = 0; e <= 1; e++)
              for (let f = 0; f <= 1; f++)
                for (let g = 0; g <= 1; g++) {
                  const v = wasm.governance.aiProviderGovernanceVerdictK3(a, b, c, d, e, f, g);
                  const expected = (a === 1 && b === 1 && c === 1 && d === 0 && e === 0 && f === 1 && g === 1) ? 1 : -1;
                  assert.equal(v, expected, `grid(${a},${b},${c},${d},${e},${f},${g})`);
                  if (v === 1) allowCount += 1;
                }
    assert.equal(allowCount, 1);
  });

  it("all new K3 gates return 0 (UNKNOWN) on out-of-domain host tokens", () => {
    const badTokens = [-1, 2, 7, 2147483647, -2147483648];
    for (const tok of badTokens) {
      assert.equal(wasm.governance.defaultAliasVerdictK3(tok, 1, 1), 0);
      assert.equal(wasm.governance.defaultAliasVerdictK3(1, tok, 1), 0);
      assert.equal(wasm.governance.defaultAliasVerdictK3(1, 1, tok), 0);
      assert.equal(wasm.governance.plainHttpUpgradeVerdictK3(tok, 0), 0);
      assert.equal(wasm.governance.plainHttpUpgradeVerdictK3(1, tok), 0);
      assert.equal(wasm.governance.aiProviderGovernanceVerdictK3(tok, 1, 1, 0, 0, 1, 1), 0);
      assert.equal(wasm.governance.aiProviderGovernanceVerdictK3(1, 1, 1, 0, tok, 1, 1), 0);
      assert.equal(wasm.governance.aiProviderGovernanceVerdictK3(1, 1, 1, 0, 0, tok, 1), 0);
      assert.equal(wasm.governance.aiProviderEndpointsDeclaredVerdictK3(tok), 0);
      assert.equal(wasm.governance.requireRateLimitsFlagVerdictK3(tok, 1), 0);
      assert.equal(wasm.governance.requireRateLimitsFlagVerdictK3(1, tok), 0);
      assert.equal(wasm.governance.inboundRateLimitsCoverageVerdictK3(tok, 1), 0);
      assert.equal(wasm.governance.inboundRateLimitsCoverageVerdictK3(1, tok), 0);
    }
  });
});

describe("NetworkPolicy upgrade fields (zero-trust defaults)", () => {
  it("the frozen production policy is unchanged and still validates cleanly", () => {
    assert.ok(Object.isFrozen(productionNetworkPolicy));
    for (const key of ["default", "allowPlainHttp", "aiProviders", "requireRateLimits"]) {
      assert.equal(key in productionNetworkPolicy, false, key);
    }
    assert.deepEqual(errors(productionNetworkPolicy), []);
  });

  it("default is an alias that must be deny and match defaultEffect", () => {
    assert.deepEqual(errors(defineNetworkPolicy("a", { default: "deny" })), []);
    assert.ok(errors(defineNetworkPolicy("b", { default: "allow" })).includes("Galerina_NETWORK_DEFAULT_ALLOW"));
    assert.ok(errors(defineNetworkPolicy("c", { default: "allow", defaultEffect: "allow" })).includes("Galerina_NETWORK_DEFAULT_ALLOW"));
  });

  it("allowPlainHttp: true (or non-false) is refused; false or absent is fine", () => {
    assert.ok(errors(defineNetworkPolicy("p", { allowPlainHttp: true })).includes("Galerina_NETWORK_PLAINTEXT_HTTP_ALLOWED"));
    assert.ok(errors(defineNetworkPolicy("p2", { allowPlainHttp: "yes" })).includes("Galerina_NETWORK_PLAINTEXT_HTTP_ALLOWED"));
    assert.deepEqual(errors(defineNetworkPolicy("p", { allowPlainHttp: false })), []);
  });

  it("aiProviders refuse allowPii:true, requireRedaction:false, missing audit/cap/secrets, invalid or undeclared endpoints", () => {
    assert.deepEqual(errors(defineNetworkPolicy("ai", { endpoints: [openaiAllow], aiProviders: [OPENAI_POLICY] })), []);
    assert.deepEqual(errors(defineNetworkPolicy("ai", { aiProviders: [OPENAI_POLICY] })), ["Galerina_NETWORK_AI_PROVIDER_ENDPOINT_UNDECLARED"]);
    const wildcard = defineNetworkPolicy("ai", { endpoints: [{ ...openaiAllow, hosts: ["*"] }], aiProviders: [OPENAI_POLICY] });
    assert.deepEqual(errors(wildcard), ["Galerina_NETWORK_AI_PROVIDER_ENDPOINT_UNDECLARED"]);
    const badCases = [
      { auditRequired: false },
      { allowSecretsInPrompt: true },
      { allowPii: true },
      { allowPii: undefined },
      { requireRedaction: false },
      { requireRedaction: undefined },
      { requireApiKeyCapability: "" },
      { allowedEndpoints: [] },
      { allowedEndpoints: ["https://api.openai.com/v1"] },
      { allowedEndpoints: ["api.openai.com?x=1"] },
      { allowedEndpoints: ["*.openai.com"] },
      { allowedEndpoints: [" api.openai.com"] },
    ];
    for (const bad of badCases) {
      assert.deepEqual(
        errors(defineNetworkPolicy("ai", { endpoints: [openaiAllow], aiProviders: [{ ...OPENAI_POLICY, ...bad }] })),
        ["Galerina_NETWORK_AI_PROVIDER_INVALID"],
        JSON.stringify(bad),
      );
    }
    assert.deepEqual(
      errors(defineNetworkPolicy("ai", { endpoints: [openaiAllow], aiProviders: [OPENAI_POLICY, OPENAI_POLICY] })),
      ["Galerina_NETWORK_AI_PROVIDER_INVALID"],
    );
    assert.deepEqual(
      errors(defineNetworkPolicy("ai", { aiProviders: "openai" })),
      ["Galerina_NETWORK_AI_PROVIDER_INVALID"],
    );
  });

  it("requireRateLimits: absent means inbound allow rules want a rate limit; false warns", () => {
    const inbound = { direction: "inbound", protocol: "https", effect: "allow", ports: [443] };
    assert.ok(warnings(defineNetworkPolicy("in", { endpoints: [inbound] })).includes("Galerina_NETWORK_RATE_LIMIT_REQUIRED"));
    assert.ok(!warnings(defineNetworkPolicy("in", { endpoints: [inbound], rateLimits: [{ name: "per-ip", limit: "100/minute", scope: "ip" }] })).includes("Galerina_NETWORK_RATE_LIMIT_REQUIRED"));
    assert.ok(warnings(defineNetworkPolicy("off", { requireRateLimits: false })).includes("Galerina_NETWORK_RATE_LIMIT_REQUIRED"));
    assert.ok(!warnings(defineNetworkPolicy("none", {})).includes("Galerina_NETWORK_RATE_LIMIT_REQUIRED"));
  });
});
