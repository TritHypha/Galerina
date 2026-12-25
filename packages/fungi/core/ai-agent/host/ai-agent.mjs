// ai-agent.mjs - ESM host adapter for Galerina ai-agent (@galerina/ai-agent).
//
// Pure token, pattern, vocabulary, scope, quantity, digest-format, chain-comparison,
// contract, governance, and declaration decisions live in zero-import .fungi WASM:
//   agent_token_validators   - type/tool names, sha256 digest format, wildcard and scope
//                              markers, "://" scan, UTF-16 code-unit classes, vocabularies,
//                              quantity unit factors
//   agent_contract_policy    - definition, limits, tool permissions, task groups, merge, report
//   agent_governance_policy  - manifests, bus, gateway, MCP, leases, authority, quarantine,
//                              sandbox, approvals, loop protection, audit chain
//   agent_declaration_policy - declaration parser limits and lowering checks
// Blank-after-trim checks (full ECMAScript trim set), strict string equality, trim, and
// Set-semantics snapshots come from @galerina/core-helpers via ./_k3.mjs.
// The host only marshals values, iterates collections, and builds result objects.
// sha256Hex stays on the host: v1 .fungi has no wrapping 32-bit arithmetic and no
// writable linear memory for digest output.
// Public API shapes, diagnostics, and edge-case semantics match
// archive-ts-packages/galerina-ai-agent. 0 imports from packages-ts/, 0 JS regexes, 0 JS Sets.

import {
  wasm,
  b,
  tokenK3,
  vocabCode,
  hasWildcardK3,
  hasScopeControlK3,
  hasSchemeSeparatorK3,
  scopeStartsAbsoluteK3,
  isDotDotSegmentK3,
  unitIsJsWhitespace,
  unitIsDotExcluded,
  stringsEqualK3,
  isNonBlankTrimmedK3,
  trimJsWhitespace,
  setSnapshot,
  snapshotHas,
} from "./_k3.mjs";

const tv = wasm.tokenValidators;
const cp = wasm.contractPolicy;
const gp = wasm.governancePolicy;
const dp = wasm.declarationPolicy;

export const wasmModules = Object.freeze({
  contractPolicy: cp,
  governancePolicy: gp,
  declarationPolicy: dp,
  tokenValidators: tv,
});

// Violation verdicts: +1 violation, -1 ok. UNKNOWN (0) fails closed as a violation.
function bad(v) {
  return v !== -1;
}

// Branch condition decided by the contract WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return cp.conditionVerdictK3(b(condition)) === 1;
}

function sameValueZero(a, c) {
  if (a === c) return true;
  return a !== a && c !== c;
}

// Strict equality (+1 equal, -1 unequal); strings compared by core-helpers byte equality
// (lone-surrogate safe). Non-string pairs use SameValue? No: legacy uses === / !==.
function strictEqualK3(a, c) {
  if (typeof a === "string" && typeof c === "string") {
    const v = stringsEqualK3(a, c);
    if (v === 1 || v === -1) return v;
  }
  return a === c ? 1 : -1;
}

function strictEqual(a, c) {
  return strictEqualK3(a, c) === 1;
}

// Legacy trim().length > 0 / === 0. Non-strings throw the native TypeError.
const isNonEmpty = (value) => value.trim().length > 0;
function nonBlankOf(nonEmpty) {
  return nonEmpty ? 1 : -1;
}

function jsTrim(value) {
  if (typeof value !== "string") return value.trim();
  const t = trimJsWhitespace(value);
  if (t === null) return value.trim();
  return t;
}

// Regex.prototype.test coerces its argument with ToString.
function coerced(value) {
  if (typeof value === "string") return value;
  return String(value);
}

function typeNameValidK3(value) {
  return tokenK3("isAgentTypeNameK3", coerced(value));
}

function toolNameValidK3(value) {
  return tokenK3("isAgentToolNameK3", coerced(value));
}

function sha256DigestValidK3(value) {
  return tokenK3("isSha256DigestK3", coerced(value));
}

function wildcardAfterNonBlankK3(value, nonBlank) {
  if (nonBlank !== 1) return -1;
  return hasWildcardK3(coerced(value));
}

// ---------------------------------------------------------------- contract

export function agentDiagnostic(code, severity, message, path) {
  return {
    code,
    severity,
    message,
    ...(path === undefined ? {} : { path }),
  };
}

export function validateAgentLimits(limits, path = "limits") {
  const diagnostics = [];
  if (bad(cp.notGreaterThanZeroViolationK3(b(limits.timeoutMs > 0)))) {
    diagnostics.push(agentDiagnostic("Galerina_AGENT_TIMEOUT_REQUIRED", "error", "Agent limits require a positive timeout.", path + ".timeoutMs"));
  }
  if (bad(cp.notGreaterThanZeroViolationK3(b(limits.memoryBytes > 0)))) {
    diagnostics.push(agentDiagnostic("Galerina_AGENT_MEMORY_LIMIT_REQUIRED", "error", "Agent limits require a positive memory budget.", path + ".memoryBytes"));
  }
  if (bad(cp.notGreaterThanZeroViolationK3(b(limits.maxToolCalls > 0)))) {
    diagnostics.push(agentDiagnostic("Galerina_AGENT_TOOL_CALL_LIMIT_REQUIRED", "error", "Agent limits require a positive maximum tool-call count.", path + ".maxToolCalls"));
  }
  if (bad(cp.optionalPositiveViolationK3(b(limits.maxTokens !== undefined), b(limits.maxTokens > 0)))) {
    diagnostics.push(agentDiagnostic("Galerina_AGENT_MAX_TOKENS_INVALID", "error", "Agent max token budget, when set, must be positive.", path + ".maxTokens"));
  }
  if (bad(cp.optionalPositiveViolationK3(b(limits.rateLimitPerMinute !== undefined), b(limits.rateLimitPerMinute > 0)))) {
    diagnostics.push(agentDiagnostic("Galerina_AGENT_RATE_LIMIT_INVALID", "error", "Agent rate limit, when set, must be positive.", path + ".rateLimitPerMinute"));
  }
  return diagnostics;
}

function mapGet(entries, key) {
  for (let i = 0; i < entries.length; i += 1) {
    if (sameValueZero(entries[i][0], key)) return { found: true, value: entries[i][1] };
  }
  return { found: false, value: undefined };
}

function mapSet(entries, key, value) {
  for (let i = 0; i < entries.length; i += 1) {
    if (sameValueZero(entries[i][0], key)) {
      entries[i][1] = value;
      return;
    }
  }
  entries.push([key, value]);
}

export function validateAgentToolPermissions(tools, path = "tools") {
  const diagnostics = [];
  const decisionByTool = [];
  tools.forEach((permission, index) => {
    if (bad(cp.blankViolationK3(nonBlankOf(permission.tool.trim().length > 0)))) {
      diagnostics.push(agentDiagnostic("Galerina_AGENT_TOOL_NAME_REQUIRED", "error", "Agent tool permission requires a tool name.", path + "." + index + ".tool"));
      return;
    }
    const previous = mapGet(decisionByTool, permission.tool);
    if (bad(cp.toolConflictViolationK3(b(previous.found), b(!strictEqual(previous.value, permission.decision))))) {
      diagnostics.push(agentDiagnostic("Galerina_AGENT_TOOL_PERMISSION_CONFLICT", "error", "Tool \"" + permission.tool + "\" is both allowed and denied; fail-closed resolves to deny.", path + "." + index));
    }
    mapSet(decisionByTool, permission.tool, permission.decision);
  });
  return diagnostics;
}

export function validateAgentDefinition(definition) {
  const diagnostics = [];
  if (bad(cp.blankViolationK3(nonBlankOf(definition.name.trim().length > 0)))) {
    diagnostics.push(agentDiagnostic("Galerina_AGENT_NAME_REQUIRED", "error", "Agent definition requires a name.", "name"));
  }
  if (bad(cp.blankViolationK3(nonBlankOf(definition.inputType.trim().length > 0)))) {
    diagnostics.push(agentDiagnostic("Galerina_AGENT_INPUT_TYPE_REQUIRED", "error", "Agent definition requires an input type.", "inputType"));
  }
  if (bad(cp.blankViolationK3(nonBlankOf(definition.outputType.trim().length > 0)))) {
    diagnostics.push(agentDiagnostic("Galerina_AGENT_OUTPUT_TYPE_REQUIRED", "error", "Agent definition requires an output type.", "outputType"));
  }
  diagnostics.push(...validateAgentToolPermissions(definition.tools));
  diagnostics.push(...validateAgentLimits(definition.limits));
  return diagnostics;
}

export function validateAgentTaskGroupPlan(plan) {
  const diagnostics = [];
  if (bad(cp.blankViolationK3(nonBlankOf(plan.name.trim().length > 0)))) {
    diagnostics.push(agentDiagnostic("Galerina_AGENT_TASK_GROUP_NAME_REQUIRED", "error", "Agent task group requires a name.", "name"));
  }
  if (bad(cp.notGreaterThanZeroViolationK3(b(plan.timeoutMs > 0)))) {
    diagnostics.push(agentDiagnostic("Galerina_AGENT_TASK_GROUP_TIMEOUT_REQUIRED", "error", "Agent task group requires a positive timeout.", "timeoutMs"));
  }
  if (bad(cp.zeroLengthViolationK3(b(plan.agents.length === 0)))) {
    diagnostics.push(agentDiagnostic("Galerina_AGENT_TASK_GROUP_EMPTY", "error", "Agent task group requires at least one member agent.", "agents"));
  }
  return diagnostics;
}



export function applyAgentMergePolicy(findings, policy) {
  const included = [];
  const dropped = [];
  const warnings = [];
  for (const finding of findings) {
    const evidenceRequired = policy.requireEvidenceFor.includes(finding.severity);
    const evidenceBlank = evidenceRequired ? finding.evidence.trim().length === 0 : false;
    const low = finding.confidence < policy.minimumConfidence;
    const actionCode = typeof policy.lowConfidenceAction === "string" ? vocabCode("lowConfidenceActionCode", policy.lowConfidenceAction) : -1;
    const action = cp.mergeFindingAction(b(evidenceRequired), b(evidenceBlank), b(low), actionCode);
    if (action === 1) {
      dropped.push(finding);
      warnings.push("Dropped " + finding.severity + " finding \"" + finding.title + "\": evidence required but missing.");
      continue;
    }
    if (action === 2) {
      dropped.push(finding);
      warnings.push("Dropped low-confidence finding \"" + finding.title + "\" (" + finding.confidence + " < " + policy.minimumConfidence + ").");
      continue;
    }
    if (action === 3 || action === 4) {
      included.push(finding);
      warnings.push(action === 3
        ? "Low-confidence finding \"" + finding.title + "\" retained for human review."
        : "Low-confidence finding \"" + finding.title + "\" included with warning.");
      continue;
    }
    included.push(finding);
  }
  return { included, dropped, warnings };
}

export function createAgentReport(input) {
  const unsafeToolsUsed = input.unsafeToolsUsed ?? [];
  const rawFindings = input.findings ?? [];
  const outcome = input.mergePolicy === undefined
    ? { included: rawFindings, dropped: [], warnings: [] }
    : applyAgentMergePolicy(rawFindings, input.mergePolicy);
  const warnings = [...outcome.warnings];
  const notPassed = input.runs.filter((run) => cp.runNotPassedK3(b(strictEqual(run.status, "passed"))) === 1);
  for (const run of notPassed) {
    warnings.push("Agent \"" + run.name + "\" did not pass (status: " + run.status + ").");
  }
  for (const tool of unsafeToolsUsed) {
    warnings.push("Unsafe tool \"" + tool + "\" was used and requires review.");
  }
  let hasHighImpactFinding = false;
  for (const finding of outcome.included) {
    const code = typeof finding.severity === "string" ? vocabCode("severityCode", finding.severity) : -1;
    if (cp.highImpactSeverityK3(code) === 1) hasHighImpactFinding = true;
  }
  const humanReviewRequired = gp.positiveCountK3(notPassed.length) === 1
    || gp.positiveCountK3(unsafeToolsUsed.length) === 1
    || hasHighImpactFinding;
  const reviewK3 = cp.humanReviewRequiredK3(b(notPassed.length > 0), b(unsafeToolsUsed.length > 0), b(hasHighImpactFinding));
  return {
    flow: input.flow,
    parallel: input.parallel,
    timeoutMs: input.timeoutMs,
    agents: input.runs.map((run) => ({
      name: run.name,
      status: run.status,
      toolCalls: run.toolCalls,
      memoryBytes: run.memoryBytes,
      durationMs: run.durationMs,
    })),
    unsafeToolsUsed,
    humanReviewRequired: reviewK3 !== -1,
    warnings,
  };
}

// ---------------------------------------------------------------- governance

function deny(code, message, path) {
  return { code, severity: "error", message, path };
}

function verdict(diagnostics) {
  return { allowed: gp.governanceAllowedK3(diagnostics.length) === 1, diagnostics };
}

function isPositiveFinite(value) {
  return gp.conditionVerdictK3(b(Number.isFinite(value) && value > 0)) === 1;
}

export function validateSupervisedTaskGroup(plan, definitions) {
  const diagnostics = [];
  const byName = [];
  for (const definition of definitions) mapSet(byName, definition.name, definition);
  const seen = [];
  plan.agents.forEach((name, index) => {
    const path = "agents." + index;
    if (k3if(snapshotHas(seen, name))) {
      diagnostics.push(deny("Galerina_AGENT_TASK_GROUP_DUPLICATE_MEMBER", "Agent \"" + name + "\" appears twice in one group.", path));
      return;
    }
    seen.push(name);
    const found = mapGet(byName, name);
    if (k3if(!found.found)) {
      diagnostics.push(deny("Galerina_AGENT_TASK_GROUP_UNKNOWN_MEMBER", "Agent \"" + name + "\" has no definition; undeclared agents never run.", path));
      return;
    }
    const definition = found.value;
    if (bad(gp.notFlagViolationK3(b(definition.limits.timeoutMs <= plan.timeoutMs)))) {
      diagnostics.push(deny("Galerina_AGENT_TASK_GROUP_MEMBER_OUTLIVES_GROUP", "Agent \"" + name + "\" timeout exceeds the group timeout.", path));
    }
  });
  if (bad(gp.flagViolationK3(b(plan.agents.length === 0)))) {
    diagnostics.push(deny("Galerina_AGENT_TASK_GROUP_EMPTY", "Agent task group requires at least one member agent.", "agents"));
  }
  if (bad(gp.notFlagViolationK3(b(isPositiveFinite(plan.timeoutMs))))) {
    diagnostics.push(deny("Galerina_AGENT_TASK_GROUP_TIMEOUT_REQUIRED", "Agent task group requires a positive finite timeout.", "timeoutMs"));
  }
  return verdict(diagnostics);
}

function capabilityClassCode(value) {
  if (typeof value !== "string") return -1;
  return vocabCode("capabilityClassCode", value);
}

function classificationRankCode(value) {
  if (typeof value !== "string") return -1;
  return vocabCode("dataClassificationRank", value);
}

export const DATA_CLASSIFICATION_RANK = Object.freeze({
  public: 0,
  internal: 1,
  confidential: 2,
  secret: 3,
});

export function validateAgentManifest(manifest) {
  const diagnostics = [];
  if (bad(gp.blankViolationK3(nonBlankOf(isNonEmpty(manifest.name))))) diagnostics.push(deny("Galerina_AGENT_MANIFEST_NAME_REQUIRED", "Agent manifest requires a name.", "name"));
  if (bad(gp.blankViolationK3(nonBlankOf(isNonEmpty(manifest.version))))) diagnostics.push(deny("Galerina_AGENT_MANIFEST_VERSION_REQUIRED", "Agent manifest requires a version.", "version"));
  if (bad(gp.signatureMissingViolationK3(b(manifest.signatureRequired === true)))) {
    diagnostics.push(deny("Galerina_AGENT_MANIFEST_UNSIGNED", "Agent manifests must require a signature; unsigned manifests are refused.", "signatureRequired"));
  }
  if (bad(gp.codeNotDeclaredViolationK3(classificationRankCode(manifest.maxDataClassification)))) {
    diagnostics.push(deny("Galerina_AGENT_MANIFEST_CLASSIFICATION_INVALID", "Manifest maximum data classification is not declared.", "maxDataClassification"));
  }
  const classByCapability = [];
  manifest.grants.forEach((grant, index) => {
    const path = "grants." + index;
    if (bad(gp.codeNotDeclaredViolationK3(capabilityClassCode(grant.capabilityClass)))) {
      diagnostics.push(deny("Galerina_AGENT_MANIFEST_GRANT_CLASS_INVALID", "Grant capability class is not declared.", path + ".capabilityClass"));
    }
    if (bad(gp.blankOrWildcardViolationK3(nonBlankOf(isNonEmpty(grant.capability)), wildcardAfterNonBlankK3(grant.capability, nonBlankOf(isNonEmpty(grant.capability)))))) {
      diagnostics.push(deny("Galerina_AGENT_MANIFEST_GRANT_WILDCARD", "Grants must name one exact capability.", path + ".capability"));
    }
    if (bad(gp.blankOrWildcardViolationK3(nonBlankOf(isNonEmpty(grant.scope)), wildcardAfterNonBlankK3(grant.scope, nonBlankOf(isNonEmpty(grant.scope)))))) {
      diagnostics.push(deny("Galerina_AGENT_MANIFEST_GRANT_UNSCOPED", "Grants must carry one exact, non-wildcard scope.", path + ".scope"));
    }
    const previous = mapGet(classByCapability, grant.capability);
    if (bad(gp.classMixedViolationK3(b(previous.found), b(!strictEqual(previous.value, grant.capabilityClass))))) {
      diagnostics.push(deny("Galerina_AGENT_MANIFEST_CLASS_MIXED", "Capability \"" + grant.capability + "\" is granted under two classes.", path));
    }
    mapSet(classByCapability, grant.capability, grant.capabilityClass);
  });
  manifest.effects.forEach((effect, index) => {
    if (bad(gp.effectUngrantedViolationK3(b(mapGet(classByCapability, effect).found)))) {
      diagnostics.push(deny("Galerina_AGENT_MANIFEST_EFFECT_UNGRANTED", "Effect \"" + effect + "\" has no matching grant.", "effects." + index));
    }
  });
  return verdict(diagnostics);
}

export function routeAgentMessage(message, channels) {
  const at = channels.findIndex((candidate) => strictEqual(candidate.topic, message.topic));
  if (k3if(at < 0)) return verdict([deny("Galerina_AGENT_BUS_UNKNOWN_TOPIC", "Topic \"" + message.topic + "\" is not declared.", "topic")]);
  const channel = channels[at];
  const diagnostics = [];
  if (bad(gp.notFlagViolationK3(b(strictEqual(channel.payloadType, message.payloadType))))) diagnostics.push(deny("Galerina_AGENT_BUS_PAYLOAD_TYPE", "Payload type does not match the channel type.", "payloadType"));
  if (bad(gp.notFlagViolationK3(b(channel.allowedSenders.includes(message.from))))) diagnostics.push(deny("Galerina_AGENT_BUS_SENDER", "Sender \"" + message.from + "\" is not allowed on this topic.", "from"));
  if (bad(gp.notFlagViolationK3(b(channel.allowedReceivers.includes(message.to))))) diagnostics.push(deny("Galerina_AGENT_BUS_RECEIVER", "Receiver \"" + message.to + "\" is not allowed on this topic.", "to"));
  if (bad(gp.busClassificationViolationK3(classificationRankCode(message.classification), classificationRankCode(channel.clearance)))) {
    diagnostics.push(deny("Galerina_AGENT_BUS_CLASSIFICATION", "Message classification exceeds the channel clearance.", "classification"));
  }
  return verdict(diagnostics);
}

export function evaluateToolGatewayCall(call, definition, policy) {
  const diagnostics = [];
  if (bad(gp.notFlagViolationK3(b(strictEqual(call.agent, definition.name))))) diagnostics.push(deny("Galerina_AGENT_GATEWAY_IDENTITY", "Call identity does not match the agent definition.", "agent"));
  const permissions = definition.tools.filter((permission) => strictEqual(permission.tool, call.tool));
  const allAllow = permissions.every((permission) => strictEqual(permission.decision, "allow"));
  if (bad(gp.gatewayToolDeniedViolationK3(permissions.length, b(allAllow)))) diagnostics.push(deny("Galerina_AGENT_GATEWAY_TOOL_DENIED", "Tool \"" + call.tool + "\" is not allowed for this agent.", "tool"));
  let secretHit = false;
  for (const marker of policy.secretMarkers) {
    const markerNonBlank = nonBlankOf(isNonEmpty(marker));
    const markerContained = markerNonBlank === 1 ? call.argumentText.includes(marker) : false;
    if (gp.secretMarkerHitK3(markerNonBlank, b(markerContained)) === 1) secretHit = true;
  }
  if (k3if(secretHit)) {
    diagnostics.push(deny("Galerina_AGENT_GATEWAY_SECRET_IN_ARGUMENTS", "Tool arguments carry secret material.", "argumentText"));
  }
  if (bad(gp.gatewayMemoryViolationK3(b(Number.isFinite(call.requestedMemoryBytes) && call.requestedMemoryBytes > 0), b(call.requestedMemoryBytes <= definition.limits.memoryBytes)))) {
    diagnostics.push(deny("Galerina_AGENT_GATEWAY_MEMORY", "Requested memory is not within the agent budget.", "requestedMemoryBytes"));
  }
  const outcome = gp.gatewayClassificationOutcome(classificationRankCode(call.classification), b(call.cacheable === true ? true : Boolean(call.cacheable)));
  if (outcome === 1 || outcome === -1 && classificationRankCode(call.classification) < 0) {
    diagnostics.push(deny("Galerina_AGENT_GATEWAY_CLASSIFICATION", "Tool call data classification is not declared.", "classification"));
  } else if (outcome === 2) {
    diagnostics.push(deny("Galerina_AGENT_GATEWAY_CACHE", "Confidential and secret results are never cached.", "cacheable"));
  }
  return verdict(diagnostics);
}

export function admitMcpTools(descriptors, pins) {
  const admitted = [];
  const refused = [];
  for (const descriptor of descriptors) {
    const at = pins.findIndex((candidate) => strictEqual(candidate.server, descriptor.server));
    let code = "";
    if (at < 0) {
      code = "Galerina_AGENT_MCP_SERVER_UNPINNED";
    } else {
      const pin = pins[at];
      const outcome = gp.mcpAdmissionOutcome(1, sha256DigestValidK3(pin.serverDigest), strictEqualK3(pin.serverDigest, descriptor.serverDigest), b(pin.allowedTools.includes(descriptor.tool)));
      if (outcome === 2 || outcome === -1) code = "Galerina_AGENT_MCP_SERVER_DIGEST";
      else if (outcome === 3) code = "Galerina_AGENT_MCP_TOOL_NOT_ALLOWED";
    }
    if (code.length > 0) refused.push({ server: descriptor.server, tool: descriptor.tool, code });
    else admitted.push(descriptor.server + "/" + descriptor.tool);
  }
  return { schema: "galerina.ai-agent.mcp-boundary-report.v1", admitted, refused, descriptionsTrusted: false };
}

function withinScope(child, parent) {
  const prefix = parent + "/";
  return gp.scopeWithinK3(b(strictEqual(child, parent)), b(child.startsWith(prefix))) === 1;
}

export function attenuateLease(parent, child, nowMs) {
  const diagnostics = [];
  if (bad(gp.leaseParentExpiredViolationK3(b(parent.expiresAtMs > nowMs)))) diagnostics.push(deny("Galerina_AGENT_LEASE_PARENT_EXPIRED", "The parent lease has expired.", "parent.expiresAtMs"));
  if (bad(gp.notFlagViolationK3(b(strictEqual(child.capability, parent.capability))))) diagnostics.push(deny("Galerina_AGENT_LEASE_CAPABILITY_WIDENED", "A derived lease must keep the parent capability.", "capability"));
  if (bad(gp.notFlagViolationK3(b(withinScope(child.scope, parent.scope))))) diagnostics.push(deny("Galerina_AGENT_LEASE_SCOPE_WIDENED", "A derived lease scope must stay within the parent scope.", "scope"));
  if (bad(gp.leaseExpiryWidenedViolationK3(b(child.expiresAtMs <= parent.expiresAtMs), b(child.expiresAtMs > nowMs)))) diagnostics.push(deny("Galerina_AGENT_LEASE_EXPIRY_WIDENED", "A derived lease may not outlive its parent.", "expiresAtMs"));
  if (bad(gp.leaseUsesWidenedViolationK3(b(Number.isSafeInteger(child.maxUses)), b(child.maxUses > 0), b(child.maxUses <= parent.maxUses)))) diagnostics.push(deny("Galerina_AGENT_LEASE_USES_WIDENED", "A derived lease may not allow more uses.", "maxUses"));
  return verdict(diagnostics);
}

export function decideAiCapabilityRequest(input) {
  const diagnostics = [];
  const request = input.request;
  if (bad(gp.codeNotDeclaredViolationK3(capabilityClassCode(request.capabilityClass)))) diagnostics.push(deny("Galerina_AGENT_AUTHORITY_CLASS_INVALID", "Capability class is not declared.", "request.capabilityClass"));
  if (bad(gp.notKernelViolationK3(b(strictEqual(input.decidedByKind, "authority-kernel"))))) diagnostics.push(deny("Galerina_AGENT_AUTHORITY_NOT_KERNEL", "Only the authority kernel may decide capability requests.", "decidedByKind"));
  if (bad(gp.flagViolationK3(b(strictEqual(input.decidedBy, request.requester))))) diagnostics.push(deny("Galerina_AGENT_AUTHORITY_SELF_GRANT", "A requester may never decide its own request.", "decidedBy"));
  if (bad(gp.blankViolationK3(nonBlankOf(isNonEmpty(request.justification))))) diagnostics.push(deny("Galerina_AGENT_AUTHORITY_JUSTIFICATION", "Capability requests must carry a justification.", "request.justification"));
  if (bad(gp.blankOrWildcardViolationK3(nonBlankOf(isNonEmpty(request.scope)), wildcardAfterNonBlankK3(request.scope, nonBlankOf(isNonEmpty(request.scope)))))) diagnostics.push(deny("Galerina_AGENT_AUTHORITY_UNSCOPED", "Capability requests must carry an exact scope.", "request.scope"));
  const requestClassCode = capabilityClassCode(request.capabilityClass);
  const approvalIdNonBlank = requestClassCode === 1 || requestClassCode === 3 ? 1 : nonBlankOf(isNonEmpty(input.humanApprovalId));
  if (bad(gp.authorityHumanApprovalViolationK3(requestClassCode, approvalIdNonBlank))) {
    diagnostics.push(deny("Galerina_AGENT_AUTHORITY_HUMAN_APPROVAL", "Class \"" + request.capabilityClass + "\" needs a recorded human approval.", "humanApprovalId"));
  }
  return verdict(diagnostics);
}

function replaceBackslashes(scope, path) {
  if (typeof scope !== "string") {
    if (path === undefined) scope.replace("\\", "/");
    else path.replace("\\", "/");
  }
  let out = "";
  for (let i = 0; i < scope.length; i += 1) {
    const ch = scope[i];
    out += ch === "\\" ? "/" : ch;
  }
  return out;
}

function stripTrailingSlashes(path) {
  let end = path.length;
  while (end > 0 && path.charCodeAt(end - 1) === 47) end -= 1;
  return path.slice(0, end);
}

const normalisePath = (path) => stripTrailingSlashes(replaceBackslashes(path, path));

const underRoot = (path, root) => {
  const p = normalisePath(path);
  const r = normalisePath(root);
  return strictEqual(p, r) || p.startsWith(r + "/");
};

function hasDotDotSegment(path) {
  const parts = path.split("/");
  for (const part of parts) {
    if (isDotDotSegmentK3(part) === 1) return true;
  }
  return false;
}

export function createSelfModificationReport(agent, intents, policy) {
  const refusedTrustRootWrites = [];
  const refusedSelfModifications = [];
  const allowedWrites = [];
  for (const intent of intents) {
    const traversal = hasDotDotSegment(normalisePath(intent.path));
    let trust = false;
    for (const root of policy.trustRoots) {
      if (underRoot(intent.path, root)) trust = true;
    }
    let self = false;
    for (const root of policy.selfDefinitionPaths) {
      if (underRoot(intent.path, root)) self = true;
    }
    const outcome = gp.selfModificationOutcome(b(traversal), b(trust), b(strictEqual(intent.agent, agent)), b(self));
    if (outcome === 1 || outcome === -1) refusedTrustRootWrites.push(intent.path);
    else if (outcome === 2) refusedSelfModifications.push(intent.path);
    else allowedWrites.push(intent.path);
  }
  return {
    schema: "galerina.ai-agent.self-modification-report.v1",
    agent,
    refusedTrustRootWrites,
    refusedSelfModifications,
    allowedWrites,
    humanReviewRequired: gp.positiveCountK3(refusedTrustRootWrites.length + refusedSelfModifications.length) === 1,
  };
}

const QUARANTINE_EDGES = Object.freeze({
  quarantined: ["reviewed", "rejected"],
  reviewed: ["released", "rejected"],
  released: [],
  rejected: [],
});

function quarantineStateCode(value) {
  if (typeof value !== "string") return -1;
  return vocabCode("quarantineStateCode", value);
}

export function transitionQuarantine(record, next) {
  const diagnostics = [];
  if (bad(gp.quarantineDigestViolationK3(strictEqualK3(next.artifactDigest, record.artifactDigest), sha256DigestValidK3(next.artifactDigest)))) diagnostics.push(deny("Galerina_AGENT_QUARANTINE_DIGEST", "The artifact digest must be a sha256 digest and may not change.", "artifactDigest"));
  if (bad(gp.notFlagViolationK3(b(strictEqual(next.authorAgent, record.authorAgent))))) diagnostics.push(deny("Galerina_AGENT_QUARANTINE_AUTHOR", "The author may not change.", "authorAgent"));
  const fromCode = quarantineStateCode(record.state);
  let edgeAllowed;
  if (fromCode >= 1) {
    edgeAllowed = gp.quarantineEdgeAllowedK3(fromCode, quarantineStateCode(next.state)) === 1;
  } else {
    // Undeclared source state: reproduce the legacy lookup (throws when the entry has no includes).
    edgeAllowed = QUARANTINE_EDGES[record.state].includes(next.state);
  }
  if (k3if(!edgeAllowed)) diagnostics.push(deny("Galerina_AGENT_QUARANTINE_TRANSITION", "Transition " + record.state + " -> " + next.state + " is not allowed.", "state"));
  if (gp.quarantineReviewRequiredK3(quarantineStateCode(next.state)) === 1) {
    if (bad(gp.quarantineSelfReviewViolationK3(nonBlankOf(isNonEmpty(next.reviewer)), b(strictEqual(next.reviewer, next.authorAgent))))) diagnostics.push(deny("Galerina_AGENT_QUARANTINE_SELF_REVIEW", "Review needs a reviewer other than the author.", "reviewer"));
    if (bad(gp.blankViolationK3(nonBlankOf(isNonEmpty(next.reviewEvidence))))) diagnostics.push(deny("Galerina_AGENT_QUARANTINE_EVIDENCE", "Review needs recorded evidence.", "reviewEvidence"));
  }
  return verdict(diagnostics);
}

export function validateSandboxPolicy(policy) {
  const diagnostics = [];
  if (bad(gp.sandboxSpawnViolationK3(b(strictEqual(policy.processSpawn, "deny"))))) diagnostics.push(deny("Galerina_AGENT_SANDBOX_SPAWN", "Agent sandboxes never spawn processes.", "processSpawn"));
  const networkCode = typeof policy.network === "string" ? vocabCode("networkModeCode", policy.network) : -1;
  if (bad(gp.codeNotDeclaredViolationK3(networkCode))) diagnostics.push(deny("Galerina_AGENT_SANDBOX_NETWORK_INVALID", "Network mode is not declared.", "network"));
  const fsCode = typeof policy.filesystem === "string" ? vocabCode("filesystemModeCode", policy.filesystem) : -1;
  if (bad(gp.codeNotDeclaredViolationK3(fsCode))) {
    diagnostics.push(deny("Galerina_AGENT_SANDBOX_FILESYSTEM_INVALID", "Filesystem mode is not declared.", "filesystem"));
  }
  if (bad(gp.sandboxNetworkContradictionK3(b(networkCode === 1), b(policy.networkAllowlist.length > 0)))) diagnostics.push(deny("Galerina_AGENT_SANDBOX_NETWORK_CONTRADICTION", "A denied network may not carry an allowlist.", "networkAllowlist"));
  let badHost = false;
  if (policy.network === "allowlist") {
    badHost = policy.networkAllowlist.some((host) => bad(gp.blankOrWildcardViolationK3(nonBlankOf(isNonEmpty(host)), wildcardAfterNonBlankK3(host, nonBlankOf(isNonEmpty(host))))));
  }
  if (bad(gp.sandboxAllowlistViolationK3(b(networkCode === 2), b(policy.networkAllowlist.length === 0), b(badHost)))) {
    diagnostics.push(deny("Galerina_AGENT_SANDBOX_NETWORK_ALLOWLIST", "Allowlisted networks need exact, non-wildcard hosts.", "networkAllowlist"));
  }
  return verdict(diagnostics);
}

export function evaluateHumanApprovalGate(action, requester, approvals, nowMs) {
  let approved = false;
  for (const approval of approvals) {
    if (approved) break;
    // Legacy && chain: each operand is only evaluated when all earlier ones hold.
    const actionEqual = strictEqual(approval.action, action);
    const idNonBlank = actionEqual ? nonBlankOf(isNonEmpty(approval.approvalId)) : -1;
    const approverNonBlank = actionEqual && idNonBlank === 1 ? nonBlankOf(isNonEmpty(approval.approver)) : -1;
    const approverDiffers = actionEqual && idNonBlank === 1 && approverNonBlank === 1 ? !strictEqual(approval.approver, requester) : false;
    const expiryFinite = actionEqual && idNonBlank === 1 && approverNonBlank === 1 && approverDiffers ? Number.isFinite(approval.expiresAtMs) : false;
    const expiryAfterNow = expiryFinite ? approval.expiresAtMs > nowMs : false;
    const v = gp.approvalValidK3(b(actionEqual), idNonBlank, approverNonBlank, b(approverDiffers), b(expiryFinite), b(expiryAfterNow));
    if (v === 1) approved = true;
  }
  return approved
    ? verdict([])
    : verdict([deny("Galerina_AGENT_APPROVAL_REQUIRED", "Action \"" + action + "\" has no valid human approval.", "approvals")]);
}

export function createLoopProtectionReport(observations, limits) {
  const terminated = [];
  const healthy = [];
  for (const o of observations) {
    const outcome = gp.loopProtectionOutcome(b(o.iterations <= limits.maxIterations), b(o.crashes <= limits.maxCrashes), b(o.identicalOutputsInARow <= limits.maxIdenticalOutputs));
    if (outcome === 1) terminated.push({ agent: o.agent, reason: "iterations" });
    else if (outcome === 2) terminated.push({ agent: o.agent, reason: "crashes" });
    else if (outcome === 3) terminated.push({ agent: o.agent, reason: "stalled" });
    else healthy.push(o.agent);
  }
  return { schema: "galerina.ai-agent.loop-protection-report.v1", terminated, healthy };
}
export const AI_AUDIT_GENESIS = `sha256:${"0".repeat(64)}`;
const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
// Dependency-free SHA-256 over the UTF-8 bytes of `text` (tests cross-check node:crypto).
export function sha256Hex(text) {
    const bytes = new TextEncoder().encode(text);
    const bitLength = bytes.length * 8;
    const padded = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
    padded.set(bytes);
    padded[bytes.length] = 0x80;
    const view = new DataView(padded.buffer);
    view.setUint32(padded.length - 8, Math.floor(bitLength / 0x100000000));
    view.setUint32(padded.length - 4, bitLength >>> 0);
    const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const w = new Uint32Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let offset = 0; offset < padded.length; offset += 64) {
        for (let i = 0; i < 16; i += 1)
            w[i] = view.getUint32(offset + i * 4);
        for (let i = 16; i < 64; i += 1) {
            const a = w[i - 15];
            const b = w[i - 2];
            const s0 = rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3);
            const s1 = rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
        }
        let [a, b, c, d, e, f, g, hh] = [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7]];
        for (let i = 0; i < 64; i += 1) {
            const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
            const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
            hh = g;
            g = f;
            f = e;
            e = (d + t1) >>> 0;
            d = c;
            c = b;
            b = a;
            a = (t1 + t2) >>> 0;
        }
        const add = [a, b, c, d, e, f, g, hh];
        for (let i = 0; i < 8; i += 1)
            h[i] = (h[i] + add[i]) >>> 0;
    }
    return Array.from(h, (word) => word.toString(16).padStart(8, "0")).join("");
}
const auditPayload = (sequence, agent, action, detail, previousDigest) => JSON.stringify(["galerina.ai-agent.audit.v1", sequence, agent, action, detail, previousDigest]);
export function appendAiAuditEntry(log, agent, action, detail) {
    const previousDigest = log.length === 0 ? AI_AUDIT_GENESIS : log[log.length - 1].digest;
    const sequence = log.length;
    const digest = `sha256:${sha256Hex(auditPayload(sequence, agent, action, detail, previousDigest))}`;
    return Object.freeze([...log, Object.freeze({ sequence, agent, action, detail, previousDigest, digest })]);
}
// Any edited, removed, reordered or inserted entry breaks the chain and is reported.
export function verifyAiAuditLog(log) {
    let previousDigest = AI_AUDIT_GENESIS;
    for (let index = 0; index < log.length; index += 1) {
        const entry = log[index];
        const expected = `sha256:${sha256Hex(auditPayload(index, entry.agent, entry.action, entry.detail, previousDigest))}`;
        if (k3if(entry.sequence !== index || entry.previousDigest !== previousDigest || entry.digest !== expected)) {
            return verdict([deny("Galerina_AGENT_AUDIT_CHAIN_BROKEN", `Audit chain breaks at entry ${index}.`, `${index}`)]);
        }
        previousDigest = entry.digest;
    }
    return verdict([]);
}

// Agent declaration syntax and the compiler-facing contract.
//
// This module defines the canonical `agent Name { ... }` source form and the
// AgentDeclarationNode a compiler front end produces for it, plus a reference
// parser and the lowering into AgentDefinition. core-compiler grammar wiring is
// not part of this module: a compiler hands its parsed node to
// lowerAgentDeclaration, which applies the same checks as validateAgentDefinition.
//
// Zero-trust defaults (Grok Bot 2026-10-05, standing permission; owner may revisit):
// - input, output and limits { timeout, memory, max_tool_calls } are required.
// - Tools not listed are denied. An allow scope must be an exact relative scope:
//   no wildcards, absolute paths, drive letters or `..` segments.
// - failure defaults to fail_group, the most conservative behaviour.
// - Unknown or duplicate clauses and limit keys are refused. The docs/MULTI_AGENT_RUNTIME
//   form's `model`, `visibility` and `deny [...]` clauses are not admitted in v1.
// - A declaration with any error is left out of the result (fail closed).
// - Diagnostics carry line numbers and codes only; source text is never echoed.
//
// Canonical form:
//
//   agent DocumentationAgent {
//     input ProjectReviewRequest
//     output AgentResult
//     tools {
//       repo.read allow "./src"
//       security.scan allow
//       shell deny
//     }
//     effects [filesystem_read]
//     permissions [project.read]
//     failure return_typed_error
//     limits {
//       timeout 30s
//       memory 128mb
//       max_tool_calls 50
//       max_tokens 12000
//       rate_limit_per_minute 60
//     }
//   }

// ---------------------------------------------------------------- declaration

export const AGENT_DECLARATION_SCHEMA = "galerina.ai-agent.declaration.v1";
export const MAX_AGENT_SOURCE_BYTES = 65_536;
export const MAX_AGENT_DECLARATIONS = 64;
export const MAX_AGENT_TOOLS = 128;
export const MAX_AGENT_LINE_LENGTH = 1_024;

const AGENT_LIMIT_FIELDS = ["timeoutMs", "memoryBytes", "maxToolCalls", "maxTokens", "rateLimitPerMinute"];

function diag(code, message, line) {
  return Object.freeze({ code, severity: "error", message, path: "line:" + line });
}

function isWs(text, i) {
  return unitIsJsWhitespace(text.charCodeAt(i));
}

function skipWs(text, i) {
  while (i < text.length && isWs(text, i)) i += 1;
  return i;
}

function skipNonWs(text, i) {
  while (i < text.length && !isWs(text, i)) i += 1;
  return i;
}

function startsWithAt(text, word, i) {
  if (i + word.length > text.length) return false;
  for (let k = 0; k < word.length; k += 1) {
    if (text.charCodeAt(i + k) !== word.charCodeAt(k)) return false;
  }
  return true;
}

function allDotMatch(text, from, to) {
  for (let i = from; i < to; i += 1) {
    if (unitIsDotExcluded(text.charCodeAt(i))) return false;
  }
  return true;
}

/** Remove a trailing "//" comment that is not inside a double-quoted string. */
function stripComment(text) {
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const ch = text[index];
    if (ch === "\"") quoted = !quoted;
    else if (!quoted && ch === "/" && text[index + 1] === "/") return text.slice(0, index);
  }
  return text;
}

// ^agent\s+(\S+)\s*\{$  -> captured name or null
function matchHeader(text) {
  if (text.length === 0 || text.charCodeAt(text.length - 1) !== 123) return null;
  const body = text.slice(0, text.length - 1);
  if (!startsWithAt(body, "agent", 0)) return null;
  let i = 5;
  if (i >= body.length || !isWs(body, i)) return null;
  i = skipWs(body, i);
  const start = i;
  i = skipNonWs(body, i);
  const end = i;
  i = skipWs(body, i);
  if (i !== body.length || end === start) return null;
  return body.slice(start, end);
}

// ^(input|output)\s+(\S+)$ or ^failure\s+(\S+)$ -> { clause, value } or null
function matchKeywordValue(text, keywords) {
  for (const kw of keywords) {
    if (!startsWithAt(text, kw, 0)) continue;
    let i = kw.length;
    if (i >= text.length || !isWs(text, i)) continue;
    i = skipWs(text, i);
    const start = i;
    i = skipNonWs(text, i);
    if (i !== text.length || i === start) continue;
    return { clause: kw, value: text.slice(start) };
  }
  return null;
}

// ^(effects|permissions)\s*\[(.*)$ -> { clause, rest } or null
function matchListStart(text) {
  for (const kw of ["effects", "permissions"]) {
    if (!startsWithAt(text, kw, 0)) continue;
    const i = skipWs(text, kw.length);
    if (i >= text.length || text.charCodeAt(i) !== 91) continue;
    if (!allDotMatch(text, i + 1, text.length)) continue;
    return { clause: kw, rest: text.slice(i + 1) };
  }
  return null;
}

// ^tools\s*\{$ or ^limits\s*\{$
function matchBlockStart(text, kw) {
  if (!startsWithAt(text, kw, 0)) return false;
  const i = skipWs(text, kw.length);
  return i === text.length - 1 && text.charCodeAt(i) === 123;
}

// ^(\S+)\s+(allow|deny)(?:\s+"([^"]*)")?$ -> { tool, decision, scope } or null
function matchToolLine(text) {
  let i = skipNonWs(text, 0);
  if (i === 0) return null;
  const tool = text.slice(0, i);
  if (i >= text.length || !isWs(text, i)) return null;
  i = skipWs(text, i);
  let decision = null;
  if (startsWithAt(text, "allow", i)) decision = "allow";
  else if (startsWithAt(text, "deny", i)) decision = "deny";
  if (decision === null) return null;
  i += decision.length;
  if (i === text.length) return { tool, decision, scope: undefined };
  const j = skipWs(text, i);
  if (j >= text.length || text.charCodeAt(j) !== 34) return null;
  if (text.charCodeAt(text.length - 1) !== 34 || text.length - 1 <= j) return null;
  const scope = text.slice(j + 1, text.length - 1);
  for (let k = 0; k < scope.length; k += 1) {
    if (scope.charCodeAt(k) === 34) return null;
  }
  return { tool, decision, scope };
}

// ^([a-z_]+)\s+(\S+)$ -> { key, raw } or null
function matchLimitLine(text) {
  let i = 0;
  while (i < text.length) {
    const c = text.charCodeAt(i);
    const lower = c >= 97 && c <= 122;
    if (!lower && c !== 95) break;
    i += 1;
  }
  if (i === 0) return null;
  const key = text.slice(0, i);
  if (i >= text.length || !isWs(text, i)) return null;
  i = skipWs(text, i);
  const start = i;
  i = skipNonWs(text, i);
  if (i !== text.length || i === start) return null;
  return { key, raw: text.slice(start) };
}

function isSafeScope(scope) {
  if (typeof scope.length === "number" && bad(dp.scopeLengthViolationK3(scope.length))) return false;
  if (typeof scope === "string" && hasScopeControlK3(scope) !== -1) return false;
  const normal = replaceBackslashes(scope);
  if (scopeStartsAbsoluteK3(normal) !== -1) return false;
  if (hasSchemeSeparatorK3(normal) !== -1) return false;
  return !hasDotDotSegment(normal);
}

// ^([0-9]{1,12})([a-z]{0,2})$ ; kind 1 timeout, 2 memory, 3 count
function parseQuantity(text, kind) {
  let i = 0;
  while (i < text.length && text.charCodeAt(i) >= 48 && text.charCodeAt(i) <= 57) i += 1;
  if (i === 0 || i > 12) return undefined;
  const digits = text.slice(0, i);
  const unit = text.slice(i);
  if (unit.length > 2) return undefined;
  for (let k = 0; k < unit.length; k += 1) {
    const c = unit.charCodeAt(k);
    if (c < 97 || c > 122) return undefined;
  }
  const amount = Number(digits);
  const factor = tokenK3("quantityUnitFactor", unit, kind);
  if (factor <= 0) return undefined;
  const value = amount * factor;
  return Number.isSafeInteger(value) ? value : undefined;
}

function splitLines(source) {
  if (typeof source !== "string") return source.split("\n");
  const text = source;
  const lines = [];
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) === 10) {
      let end = i;
      if (end > start && text.charCodeAt(end - 1) === 13) end -= 1;
      lines.push(text.slice(start, end));
      start = i + 1;
    }
  }
  lines.push(text.slice(start));
  return lines;
}

function parseListRows(rows) {
  const last = rows.at(-1) ?? "";
  const close = last.indexOf("]");
  if (close < 0 || jsTrim(last.slice(close + 1)).length !== 0) return undefined;
  const bodies = [...rows.slice(0, -1), last.slice(0, close)];
  const items = [];
  for (const body of bodies) {
    let row = jsTrim(body);
    if (row.length === 0) continue;
    if (row.endsWith(",")) row = row.slice(0, -1);
    for (const part of row.split(",")) {
      const item = jsTrim(part);
      if (toolNameValidK3(item) !== 1) return undefined;
      items.push(item);
    }
  }
  const unique = setSnapshot(items);
  return dp.listDuplicateViolationK3(unique.length, items.length) === -1 ? items : undefined;
}

export function parseAgentDeclarations(source) {
  const diagnostics = [];
  const declarations = [];

  if (bad(dp.countAboveViolationK3(new TextEncoder().encode(source).length, MAX_AGENT_SOURCE_BYTES))) {
    return {
      declarations: [],
      diagnostics: [diag("Galerina_AGENT_DECL_LIMIT_EXCEEDED", "Agent source exceeds " + MAX_AGENT_SOURCE_BYTES + " bytes.", 0)],
    };
  }

  const lines = splitLines(source);
  const names = [];
  let index = 0;
  let blocks = 0;

  const next = () => {
    while (index < lines.length) {
      const line = index + 1;
      const raw = lines[index] ?? "";
      index += 1;
      if (raw.length > MAX_AGENT_LINE_LENGTH) return { text: "\u0000too-long", line };
      const text = jsTrim(stripComment(raw));
      if (text.length > 0) return { text, line };
    }
    return undefined;
  };

  for (let current = next(); current !== undefined; current = next()) {
    const name = matchHeader(current.text);
    if (name === null) {
      diagnostics.push(diag("Galerina_AGENT_DECL_SYNTAX_INVALID", "Line " + current.line + " is not an agent declaration.", current.line));
      continue;
    }
    blocks += 1;
    if (bad(dp.countAboveViolationK3(blocks, MAX_AGENT_DECLARATIONS))) {
      diagnostics.push(diag("Galerina_AGENT_DECL_LIMIT_EXCEEDED", "At most " + MAX_AGENT_DECLARATIONS + " agent declarations are allowed.", current.line));
      break;
    }
    const draft = { name, line: current.line, failed: false };
    const fail = (code, message, line) => {
      draft.failed = true;
      diagnostics.push(diag(code, message, line));
    };
    if (typeNameValidK3(name) !== 1) fail("Galerina_AGENT_DECL_NAME_INVALID", "Agent name on line " + current.line + " must be an UpperCamel identifier.", current.line);
    else if (snapshotHas(names, name)) fail("Galerina_AGENT_DECL_NAME_DUPLICATE", "Agent on line " + current.line + " reuses an earlier agent name.", current.line);
    names.push(name);

    let endLine;
    const seen = [];
    const once = (clause, line) => {
      if (snapshotHas(seen, clause)) {
        fail("Galerina_AGENT_DECL_CLAUSE_DUPLICATE", "Clause on line " + line + " is declared more than once.", line);
        return false;
      }
      seen.push(clause);
      return true;
    };

    for (let entry = next(); entry !== undefined; entry = next()) {
      const { text, line } = entry;
      if (text === "}") {
        endLine = line;
        break;
      }
      if (text === "\u0000too-long") {
        fail("Galerina_AGENT_DECL_LIMIT_EXCEEDED", "Line " + line + " exceeds " + MAX_AGENT_LINE_LENGTH + " characters.", line);
        continue;
      }
      const typed = matchKeywordValue(text, ["input", "output"]);
      if (typed !== null) {
        const clause = typed.clause;
        const value = typed.value;
        if (!once(clause, line)) continue;
        if (typeNameValidK3(value) !== 1) {
          fail("Galerina_AGENT_DECL_TYPE_INVALID", "The " + clause + " type on line " + line + " must be an UpperCamel type name.", line);
          continue;
        }
        if (clause === "input") draft.inputType = value;
        else draft.outputType = value;
        continue;
      }
      const failure = matchKeywordValue(text, ["failure"]);
      if (failure !== null) {
        if (!once("failure", line)) continue;
        const value = failure.value;
        if (vocabCode("failureBehaviourCode", value) === -1) {
          fail("Galerina_AGENT_DECL_FAILURE_INVALID", "Failure behaviour on line " + line + " must be one of: fail_group, return_typed_error, cancel_dependents, continue_with_warning.", line);
          continue;
        }
        draft.failureBehaviour = value;
        continue;
      }
      const list = matchListStart(text);
      if (list !== null) {
        const clause = list.clause;
        const rows = [list.rest];
        while (!(rows.at(-1) ?? "").includes("]")) {
          const more = next();
          if (more === undefined) break;
          if (more.text.includes("{") || more.text.includes("}")) {
            index = more.line - 1;
            break;
          }
          rows.push(more.text);
        }
        if (!once(clause, line)) continue;
        const items = parseListRows(rows);
        if (items === undefined) {
          fail("Galerina_AGENT_DECL_LIST_INVALID", "The " + clause + " list starting on line " + line + " must be [a, b.c] with unique lower-case names.", line);
          continue;
        }
        if (clause === "effects") draft.effects = Object.freeze([...items]);
        else draft.permissions = Object.freeze([...items]);
        continue;
      }
      if (matchBlockStart(text, "tools")) {
        if (!once("tools", line)) continue;
        const tools = [];
        let toolsClosed = false;
        for (let toolEntry = next(); toolEntry !== undefined; toolEntry = next()) {
          if (toolEntry.text === "}") {
            toolsClosed = true;
            break;
          }
          const tool = matchToolLine(toolEntry.text);
          if (tool === null || toolNameValidK3(tool.tool) !== 1) {
            fail("Galerina_AGENT_DECL_TOOL_INVALID", "Tool line " + toolEntry.line + " must be: tool.name allow \"scope\" | tool.name allow | tool.name deny.", toolEntry.line);
            continue;
          }
          const decision = tool.decision;
          const scope = tool.scope;
          if (scope !== undefined && (decision === "deny" || !isSafeScope(scope))) {
            fail("Galerina_AGENT_DECL_TOOL_SCOPE_INVALID", "Tool scope on line " + toolEntry.line + " must be an exact relative scope on an allow (no wildcard, absolute path or \"..\").", toolEntry.line);
            continue;
          }
          if (tools.length >= MAX_AGENT_TOOLS) {
            fail("Galerina_AGENT_DECL_LIMIT_EXCEEDED", "At most " + MAX_AGENT_TOOLS + " tool lines are allowed per agent.", toolEntry.line);
            break;
          }
          tools.push(Object.freeze({ tool: tool.tool, decision, ...(scope === undefined ? {} : { scope }) }));
        }
        if (!toolsClosed) fail("Galerina_AGENT_DECL_UNTERMINATED", "The tools block on line " + line + " is not closed.", line);
        draft.tools = tools;
        continue;
      }
      if (matchBlockStart(text, "limits")) {
        if (!once("limits", line)) continue;
        const limits = {};
        let limitsClosed = false;
        for (let limitEntry = next(); limitEntry !== undefined; limitEntry = next()) {
          if (limitEntry.text === "}") {
            limitsClosed = true;
            break;
          }
          const limit = matchLimitLine(limitEntry.text);
          const key = limit === null ? undefined : limit.key;
          const keyCode = key === undefined ? -1 : vocabCode("limitKeyCode", key);
          if (limit === null || key === undefined || keyCode === -1) {
            fail("Galerina_AGENT_DECL_LIMIT_UNKNOWN", "Limit on line " + limitEntry.line + " must be one of: timeout, memory, max_tool_calls, max_tokens, rate_limit_per_minute.", limitEntry.line);
            continue;
          }
          if (limits[key] !== undefined) {
            fail("Galerina_AGENT_DECL_CLAUSE_DUPLICATE", "Limit on line " + limitEntry.line + " is declared more than once.", limitEntry.line);
            continue;
          }
          const raw = limit.raw;
          const value = keyCode === 1
            ? parseQuantity(raw, 1)
            : keyCode === 2
              ? parseQuantity(raw, 2)
              : parseQuantity(raw, 3);
          if (bad(dp.limitValueInvalidViolationK3(b(value === undefined), b(value > 0)))) {
            fail("Galerina_AGENT_DECL_LIMIT_INVALID", "Limit on line " + limitEntry.line + " needs a positive whole number" + (keyCode === 1 ? " with ms, s or m" : keyCode === 2 ? " with kb, mb or gb" : "") + ".", limitEntry.line);
            continue;
          }
          limits[key] = value;
        }
        if (!limitsClosed) fail("Galerina_AGENT_DECL_UNTERMINATED", "The limits block on line " + line + " is not closed.", line);
        draft.limits = limits;
        continue;
      }
      fail("Galerina_AGENT_DECL_CLAUSE_UNKNOWN", "Line " + line + " is not an admitted agent clause (input, output, tools, effects, permissions, failure, limits).", line);
    }

    if (endLine === undefined) {
      fail("Galerina_AGENT_DECL_UNTERMINATED", "Agent declared on line " + draft.line + " is not closed.", draft.line);
      continue;
    }
    for (const clause of ["input", "output", "limits"]) {
      if (!snapshotHas(seen, clause)) fail("Galerina_AGENT_DECL_CLAUSE_REQUIRED", "Agent on line " + draft.line + " must declare " + clause + ".", draft.line);
    }
    const limits = draft.limits ?? {};
    for (const key of ["timeout", "memory", "max_tool_calls"]) {
      if (draft.limits !== undefined && limits[key] === undefined) {
        fail("Galerina_AGENT_DECL_CLAUSE_REQUIRED", "Agent on line " + draft.line + " must set limits." + key + ".", draft.line);
      }
    }
    if (draft.failed) continue;

    const node = Object.freeze({
      kind: "AgentDeclaration",
      schema: AGENT_DECLARATION_SCHEMA,
      name: draft.name,
      span: Object.freeze({ line: draft.line, endLine }),
      inputType: draft.inputType ?? "",
      outputType: draft.outputType ?? "",
      tools: Object.freeze([...(draft.tools ?? [])]),
      effects: draft.effects ?? Object.freeze([]),
      permissions: draft.permissions ?? Object.freeze([]),
      limits: Object.freeze({
        timeoutMs: limits.timeout ?? 0,
        memoryBytes: limits.memory ?? 0,
        maxToolCalls: limits.max_tool_calls ?? 0,
        ...(limits.max_tokens === undefined ? {} : { maxTokens: limits.max_tokens }),
        ...(limits.rate_limit_per_minute === undefined ? {} : { rateLimitPerMinute: limits.rate_limit_per_minute }),
      }),
      failureBehaviour: draft.failureBehaviour ?? "fail_group",
    });
    const lowered = lowerAgentDeclaration(node);
    if (lowered.definition === undefined) {
      diagnostics.push(...lowered.diagnostics.map((d) => Object.freeze({ ...d, path: "line:" + draft.line + "." + (d.path ?? "") })));
      continue;
    }
    declarations.push(node);
  }

  return Object.freeze({ declarations: Object.freeze(declarations), diagnostics: Object.freeze(diagnostics) });
}

function hasUnknownKey(obj, codeFn) {
  for (const key of Object.keys(obj)) {
    if (vocabCode(codeFn, key) === -1) return true;
  }
  return false;
}

export function lowerAgentDeclaration(node) {
  const kindOk = typeof node.kind === "string" && vocabCode("declarationKindCode", node.kind) === 1;
  const schemaOk = typeof node.schema === "string" && vocabCode("declarationKindCode", node.schema) === 2;
  if (bad(dp.schemaInvalidViolationK3(b(kindOk), b(schemaOk)))) {
    return {
      diagnostics: [Object.freeze({
        code: "Galerina_AGENT_DECL_SCHEMA_INVALID",
        severity: "error",
        message: "Agent declaration node must be kind AgentDeclaration with schema " + AGENT_DECLARATION_SCHEMA + ".",
        path: "kind",
      })],
    };
  }
  const extra = [];
  if (hasUnknownKey(node, "nodeFieldCode")) {
    extra.push({ code: "Galerina_AGENT_DECL_FIELD_UNKNOWN", severity: "error", message: "Agent declaration nodes may only carry: kind, schema, name, span, inputType, outputType, tools, effects, permissions, limits, failureBehaviour.", path: "node" });
  }
  node.tools.forEach((tool, position) => {
    const objectFlag = typeof tool === "object" && tool !== null;
    const unknown = objectFlag ? hasUnknownKey(tool, "toolFieldCode") : false;
    if (bad(dp.toolEntryShapeViolationK3(b(objectFlag), b(unknown)))) {
      extra.push({ code: "Galerina_AGENT_DECL_FIELD_UNKNOWN", severity: "error", message: "Tool entries may only carry: tool, decision, scope.", path: "tools." + position });
    }
  });
  if (typeNameValidK3(node.name) !== 1) {
    extra.push({ code: "Galerina_AGENT_DECL_NAME_INVALID", severity: "error", message: "Agent name must be an UpperCamel identifier.", path: "name" });
  }
  for (const field of ["inputType", "outputType"]) {
    if (typeNameValidK3(node[field]) !== 1) {
      extra.push({ code: "Galerina_AGENT_DECL_TYPE_INVALID", severity: "error", message: "Agent input and output types must be UpperCamel type names.", path: field });
    }
  }
  node.tools.forEach((tool, position) => {
    const toolNameK3 = toolNameValidK3(tool.tool);
    const decisionCode = typeof tool.decision === "string" ? vocabCode("decisionCode", tool.decision) : -1;
    if (bad(dp.loweringToolInvalidViolationK3(toolNameK3, decisionCode))) {
      extra.push({ code: "Galerina_AGENT_DECL_TOOL_INVALID", severity: "error", message: "Tool entries need a lower-case dotted tool name and an allow or deny decision.", path: "tools." + position });
    }
  });
  if (bad(dp.countAboveViolationK3(node.tools.length, MAX_AGENT_TOOLS))) {
    extra.push({ code: "Galerina_AGENT_DECL_LIMIT_EXCEEDED", severity: "error", message: "At most " + MAX_AGENT_TOOLS + " tool entries are allowed per agent.", path: "tools" });
  }
  for (const field of ["effects", "permissions"]) {
    const items = node[field];
    const allValid = items.every((item) => toolNameValidK3(item) === 1);
    const unique = setSnapshot(items);
    if (!allValid || dp.listDuplicateViolationK3(unique.length, items.length) !== -1) {
      extra.push({ code: "Galerina_AGENT_DECL_LIST_INVALID", severity: "error", message: "The " + field + " list needs unique lower-case dotted names.", path: field });
    }
  }
  const failureCode = typeof node.failureBehaviour === "string" ? vocabCode("failureBehaviourCode", node.failureBehaviour) : -1;
  if (failureCode === -1) {
    extra.push({ code: "Galerina_AGENT_DECL_FAILURE_INVALID", severity: "error", message: "Failure behaviour must be one of: fail_group, return_typed_error, cancel_dependents, continue_with_warning.", path: "failureBehaviour" });
  }
  const limitsRecord = typeof node.limits === "object" && node.limits !== null && !Array.isArray(node.limits) ? node.limits : {};
  if (limitsRecord !== node.limits) {
    extra.push({ code: "Galerina_AGENT_DECL_LIMIT_INVALID", severity: "error", message: "Agent limits must be a plain record.", path: "limits" });
  }
  for (const key of Object.keys(limitsRecord)) {
    if (vocabCode("limitFieldCode", key) === -1) {
      extra.push({ code: "Galerina_AGENT_DECL_LIMIT_UNKNOWN", severity: "error", message: "Limits may only set: timeoutMs, memoryBytes, maxToolCalls, maxTokens, rateLimitPerMinute.", path: "limits" });
      break;
    }
  }
  for (const key of AGENT_LIMIT_FIELDS) {
    const value = limitsRecord[key];
    if (bad(dp.loweringLimitInvalidViolationK3(b(value !== undefined), b(typeof value === "number" && Number.isSafeInteger(value))))) {
      extra.push({ code: "Galerina_AGENT_DECL_LIMIT_INVALID", severity: "error", message: "Each limit must be a whole number.", path: "limits." + key });
    }
  }
  node.tools.forEach((tool, position) => {
    if (tool.scope !== undefined && (tool.decision !== "allow" || !isSafeScope(tool.scope))) {
      extra.push({ code: "Galerina_AGENT_DECL_TOOL_SCOPE_INVALID", severity: "error", message: "Tool scope must be an exact relative scope on an allow.", path: "tools." + position + ".scope" });
    }
  });
  const definition = Object.freeze({
    name: node.name,
    inputType: node.inputType,
    outputType: node.outputType,
    tools: Object.freeze(node.tools.map((tool) => Object.freeze({ tool: tool.tool, decision: tool.decision, ...(tool.scope === undefined ? {} : { scope: tool.scope }) }))),
    effects: Object.freeze([...node.effects]),
    permissions: Object.freeze([...node.permissions]),
    limits: Object.freeze(Object.fromEntries(AGENT_LIMIT_FIELDS.filter((key) => limitsRecord[key] !== undefined).map((key) => [key, limitsRecord[key]]))),
    failureBehaviour: node.failureBehaviour,
  });
  const diagnostics = [...extra, ...validateAgentDefinition(definition)];
  let errorCount = 0;
  for (const d of diagnostics) {
    if (d.severity === "error") errorCount += 1;
  }
  return dp.agentDeclarationLoweringK3(errorCount) !== 1
    ? { diagnostics: Object.freeze(diagnostics) }
    : { definition, diagnostics: Object.freeze(diagnostics) };
}
