// governance-policy.mjs - Zero-import .fungi/WASM-backed governance-mode ladder,
// governance-diff classifier, and network destination security-policy host adapter (Stage 2 Slice 2).
// Pure zero-trust host adapter: no regexes, no internal Set/Map, no legacy TS imports.
import { governancePolicy, b, withStagedUtf16 } from "./_k3.mjs";

const MODE_BY_ID = Object.freeze(["lean", "auto", "full"]);

const GOVERNANCE_REASON_BY_CODE = Object.freeze({
  1: "full: every gate, audit, capability check, and hard floor runs (default/forced).",
  2: "auto → lean: flow is EffectFree and taint-clean — there is nothing to enforce.",
  3: "auto → full: flow has a declared/inferred effect or taint-to-sink.",
  4: "lean: flow is EffectFree and taint-clean — there is nothing to enforce.",
  5: "lean requested but flow is not EffectFree/taint-clean — safety override to full.",
});

function classifyModeWasm(mode) {
  if (typeof mode !== "string" || mode.length === 0 || mode.length > 64) return -1;
  return withStagedUtf16(governancePolicy, mode, (n) => governancePolicy.classifyGovernanceModeId(0, n));
}

export function resolveGovernanceMode(input) {
  const projectDefault = input?.projectDefault ?? "full";
  const flowRequest = input?.flowRequest ?? projectDefault;
  const projectId = classifyModeWasm(projectDefault);
  const flowId = classifyModeWasm(flowRequest);
  const effFree = b(input?.effectFree === true);
  const taintClean = b(input?.taintClean === true);

  const diagnostics = [];
  const optDownRejected = governancePolicy.governanceOptDownRejected(projectId, flowId) === 1;
  const effectiveId = governancePolicy.governanceEffectiveMode(projectId, flowId);
  const effectiveMode = MODE_BY_ID[effectiveId] ?? "full";

  if (optDownRejected) {
    diagnostics.push(
      "FUNGI-CONFIG-GOV-001: flow requested governance:" + flowRequest +
      " but the project ceiling is " + projectDefault +
      "; opt-down past the ceiling is rejected — using " + projectDefault + "."
    );
  }

  const tierId = governancePolicy.governanceResolveTier(effectiveId, effFree, taintClean);
  const tier = tierId === 0 ? "lean" : "full";
  const reasonCode = governancePolicy.governanceReasonCode(effectiveId, effFree, taintClean);
  const reason = GOVERNANCE_REASON_BY_CODE[reasonCode] ?? GOVERNANCE_REASON_BY_CODE[1];

  if (governancePolicy.governanceLeanOverrideDiag(effectiveId, effFree, taintClean) === 1) {
    diagnostics.push(
      "FUNGI-CONFIG-GOV-002: flow requested governance:lean but has a declared/inferred effect or taint-to-sink; forced to full (lean cannot relax a gate that exists)."
    );
  }

  return { tier, effectiveMode, reason, optDownRejected, diagnostics };
}

// ---------------------------------------------------------------------------
// Phase 32 Governance Diff (governance-diff.ts)
// ---------------------------------------------------------------------------

const CHANGE_CLASS_BY_ID = Object.freeze(["neutral", "tightening", "expansion", "experimental"]);

const CHANGE_CLASS_LABEL = Object.freeze({
  neutral: "NEUTRAL      — 1 reviewer",
  tightening: "TIGHTENING   — 1 reviewer + automated checks",
  expansion: "EXPANSION    — 2 reviewers including security/governance owner",
  experimental: "EXPERIMENTAL — architecture review + conformance rerun + signed release",
});

function classifyQualifierRankWasm(qualifier) {
  if (typeof qualifier !== "string" || qualifier.length === 0 || qualifier.length > 64) return 0;
  return withStagedUtf16(governancePolicy, qualifier, (n) => governancePolicy.classifyQualifierRank(0, n));
}

export function flowShape(flow) {
  return {
    name: flow.name,
    qualifier: flow.qualifier,
    effects: [...flow.declaredEffects].sort(),
  };
}

function buildStringPresenceTable(items) {
  const table = Object.create(null);
  for (let i = 0; i < items.length; i++) {
    table[items[i]] = true;
  }
  return table;
}

function buildSummary(added, removed, changed, widens) {
  const parts = [];
  if (added.length > 0) parts.push(added.length + " added");
  if (removed.length > 0) parts.push(removed.length + " removed");
  if (changed.length > 0) parts.push(changed.length + " changed");
  const head = parts.length > 0 ? parts.join(", ") : "no governance changes";
  const flag = widens ? " ⚠ WIDENS AUTHORITY — review required" : " ✓ no authority widening";
  return head + flag;
}

export function diffGovernance(before, after) {
  const beforeMap = Object.create(null);
  const beforeOrder = [];
  for (let i = 0; i < before.length; i++) {
    const shape = flowShape(before[i]);
    if (!Object.prototype.hasOwnProperty.call(beforeMap, shape.name)) {
      beforeOrder.push(shape.name);
    }
    beforeMap[shape.name] = shape;
  }

  const afterMap = Object.create(null);
  const afterOrder = [];
  for (let i = 0; i < after.length; i++) {
    const shape = flowShape(after[i]);
    if (!Object.prototype.hasOwnProperty.call(afterMap, shape.name)) {
      afterOrder.push(shape.name);
    }
    afterMap[shape.name] = shape;
  }

  const added = [];
  const removed = [];
  const changed = [];
  let overallClassId = 0;

  // Added flows (in after, not in before)
  for (let i = 0; i < afterOrder.length; i++) {
    const name = afterOrder[i];
    if (!Object.prototype.hasOwnProperty.call(beforeMap, name)) {
      const shape = afterMap[name];
      const afterRank = classifyQualifierRankWasm(shape.qualifier);
      const widens = governancePolicy.flowDeltaWidensAuthority(shape.effects.length, 0, afterRank, 1) === 1;
      const clsId = governancePolicy.classifyFlowDeltaClass(shape.effects.length, 0, 0, afterRank, 1);
      overallClassId = governancePolicy.maxChangeClass(overallClassId, clsId);
      added.push({
        name,
        change: "added",
        qualifierAfter: shape.qualifier,
        effectsAdded: shape.effects,
        effectsRemoved: [],
        widensAuthority: widens,
        changeClass: CHANGE_CLASS_BY_ID[clsId] ?? "expansion",
      });
    }
  }

  // Removed flows (in before, not in after)
  for (let i = 0; i < beforeOrder.length; i++) {
    const name = beforeOrder[i];
    if (!Object.prototype.hasOwnProperty.call(afterMap, name)) {
      const shape = beforeMap[name];
      overallClassId = governancePolicy.maxChangeClass(overallClassId, 1);
      removed.push({
        name,
        change: "removed",
        qualifierBefore: shape.qualifier,
        effectsAdded: [],
        effectsRemoved: shape.effects,
        widensAuthority: false,
        changeClass: "tightening",
      });
    }
  }

  // Changed flows (in both, but different shape)
  for (let i = 0; i < afterOrder.length; i++) {
    const name = afterOrder[i];
    if (!Object.prototype.hasOwnProperty.call(beforeMap, name)) continue;
    const beforeShape = beforeMap[name];
    const afterShape = afterMap[name];

    const beforeSet = buildStringPresenceTable(beforeShape.effects);
    const afterSet = buildStringPresenceTable(afterShape.effects);
    const effectsAdded = afterShape.effects.filter((e) => !Object.prototype.hasOwnProperty.call(beforeSet, e));
    const effectsRemoved = beforeShape.effects.filter((e) => !Object.prototype.hasOwnProperty.call(afterSet, e));
    const qualifierChanged = beforeShape.qualifier !== afterShape.qualifier;

    if (effectsAdded.length === 0 && effectsRemoved.length === 0 && !qualifierChanged) {
      continue;
    }

    const beforeRank = classifyQualifierRankWasm(beforeShape.qualifier);
    const afterRank = classifyQualifierRankWasm(afterShape.qualifier);
    const widens = governancePolicy.flowDeltaWidensAuthority(effectsAdded.length, beforeRank, afterRank, 0) === 1;
    const clsId = governancePolicy.classifyFlowDeltaClass(
      effectsAdded.length,
      effectsRemoved.length,
      beforeRank,
      afterRank,
      0,
    );
    overallClassId = governancePolicy.maxChangeClass(overallClassId, clsId);

    changed.push({
      name,
      change: "changed",
      qualifierBefore: beforeShape.qualifier,
      qualifierAfter: afterShape.qualifier,
      effectsAdded,
      effectsRemoved,
      widensAuthority: widens,
      changeClass: CHANGE_CLASS_BY_ID[clsId] ?? "expansion",
    });
  }

  const widensAuthority = added.some((d) => d.widensAuthority) || changed.some((d) => d.widensAuthority);
  const summary = buildSummary(added, removed, changed, widensAuthority);

  return {
    schemaVersion: "fungi.govdiff.v1",
    added,
    removed,
    changed,
    widensAuthority,
    changeClass: CHANGE_CLASS_BY_ID[overallClassId] ?? "neutral",
    summary,
  };
}

export function renderGovernanceDiff(diff) {
  const lines = [];
  lines.push("Governance Diff (" + diff.summary + ")");
  lines.push("Change class: " + CHANGE_CLASS_LABEL[diff.changeClass]);
  lines.push("");

  for (let i = 0; i < diff.added.length; i++) {
    const d = diff.added[i];
    const eff = d.effectsAdded.length > 0 ? " effects { " + d.effectsAdded.join(" ") + " }" : "";
    lines.push("  + " + d.name + " (" + d.qualifierAfter + ")" + eff + (d.widensAuthority ? "  ⚠" : ""));
  }
  for (let i = 0; i < diff.removed.length; i++) {
    const d = diff.removed[i];
    lines.push("  - " + d.name + " (" + d.qualifierBefore + ") REMOVED");
  }
  for (let i = 0; i < diff.changed.length; i++) {
    const d = diff.changed[i];
    const adds = d.effectsAdded.map((e) => "+" + e);
    const rems = d.effectsRemoved.map((e) => "-" + e);
    const qual = d.qualifierBefore !== d.qualifierAfter ? " [" + d.qualifierBefore + "→" + d.qualifierAfter + "]" : "";
    lines.push("  ~ " + d.name + qual + " " + [...adds, ...rems].join(" ") + (d.widensAuthority ? "  ⚠" : ""));
  }

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Network Destination & Anti-Abuse Security Policy (security-policy.ts)
// ---------------------------------------------------------------------------

export const ANTI_ABUSE_EFFECTS = Object.freeze({
  ProcessSpawn: "process.spawn",
  NetworkDestination: "network.destination",
  EventSchedule: "event.schedule",
  WorkerSpawn: "worker.spawn",
});

export const PRIVATE_IP_RANGES = Object.freeze([
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "::1/128",
  "fc00::/7",
]);

export const FUNGI_NET_001 = Object.freeze({
  code: "FUNGI-NET-001",
  name: "NETWORK_DESTINATION_DENIED",
  severity: "error",
  message: "Network call target is not in the flow's declared network allowlist.",
  why: "Unrestricted network.outbound allows any internet endpoint to be called, enabling data exfiltration, C2 communication, and fan-out DDoS. Explicit allowlists make abuse detectable and blockable.",
  suggestedFix: "Add the destination to the contract: contract { network { allow host \"api.example.com\" } }",
});

export const FUNGI_NET_002 = Object.freeze({
  code: "FUNGI-NET-002",
  name: "PRIVATE_RANGE_ACCESS",
  severity: "error",
  message: "Network call resolved to a private or reserved IP address. This is blocked to prevent SSRF attacks.",
  why: "DNS rebinding can make an allowed hostname resolve to an internal IP. Checking the resolved IP (not just the hostname) prevents attackers from using DNS manipulation to reach internal services.",
  suggestedFix: "Remove the deny private_ranges restriction if internal network access is intentionally required, or add explicit internal service capabilities.",
});

export const FUNGI_RUNTIME_006 = Object.freeze({
  code: "FUNGI-RUNTIME-006",
  name: "RATE_LIMIT_EXCEEDED",
  severity: "error",
  message: "A declared contract limit was exceeded. The flow has been aborted.",
  why: "Contract limits exist to prevent accidental and deliberate abuse. A flow that exceeds its declared limits is operating outside its governance contract.",
  suggestedFix: "Either increase the limit in the contract (if the limit is wrong) or fix the code to operate within bounds.",
});

export const FUNGI_ANTI_ABUSE_001 = Object.freeze({
  code: "FUNGI-ANTI-ABUSE-001",
  name: "UNGOVERNES_BACKGROUND_EXECUTION",
  severity: "error",
  message: "Background execution (process.spawn, worker.spawn, event.schedule) requires an explicit effect declaration. Undeclared background execution bypasses governance.",
  why: "Covert background workers can exfiltrate data, communicate with C2 servers, or spawn unbounded compute — all outside the governance contract. Requiring an explicit declaration makes spawn attempts detectable and blockable.",
  suggestedFix: "Declare the required effect in the contract: contract { effects { process.spawn } }",
});

const ALLOW_HOST_PREFIX_LEN = "decl:allow host ".length;

export function parseNetworkDestinationPolicy(networkBlockChildren) {
  const allowedHosts = [];
  let denyWildcard = false;
  let denyPrivateRanges = false;

  for (let i = 0; i < networkBlockChildren.length; i++) {
    const v = networkBlockChildren[i]?.value ?? "";
    if (typeof v !== "string" || v.length === 0) continue;
    // Stage at most 64 code units (all 3 decl prefixes/strings are <= 24 chars)
    const prefixSample = v.length > 64 ? v.slice(0, 64) : v;
    const kind = withStagedUtf16(governancePolicy, prefixSample, (n) => governancePolicy.classifyNetworkDecl(0, n));
    if (kind === 1) {
      allowedHosts.push(v.slice(ALLOW_HOST_PREFIX_LEN).trim());
    } else if (kind === 2 && v.length === 18) {
      denyWildcard = true;
    } else if (kind === 3 && v.length === 24) {
      denyPrivateRanges = true;
    }
  }

  return { allowedHosts, denyWildcard, denyPrivateRanges };
}

export function isHostAllowed(hostname, policy) {
  const allowlist = Array.isArray(policy?.allowedHosts) ? policy.allowedHosts : [];
  const inAllowlist = allowlist.includes(hostname);
  const verdict = governancePolicy.networkHostDecisionK3(
    allowlist.length,
    b(inAllowlist),
    b(Boolean(policy?.denyWildcard)),
  );
  return verdict === 1;
}
