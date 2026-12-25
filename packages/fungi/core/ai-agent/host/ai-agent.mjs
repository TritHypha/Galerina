// ai-agent.mjs - Thin ESM host adapter for Galerina ai-agent (Product Packages Wave, Batch 1).
//
// Pure decision policies live in .fungi modules compiled to zero-import WASM under ../wasm/.
// Every Boolean branch condition observed by this adapter is decided by the WASM
// conditionVerdictK3 policy (+1 holds, -1 does not hold, 0 UNKNOWN -> branch not taken,
// fail closed). Public API shapes, diagnostics, and edge-case semantics match
// packages-ts/galerina-ai-agent. This adapter has 0 imports from packages-ts/.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");

function loadWasm(name) {
  const bytes = fs.readFileSync(path.join(WASM_DIR, name + ".wasm"));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(name + ".wasm must have 0 imports");
  }
  return new WebAssembly.Instance(mod).exports;
}

export const wasmModules = Object.freeze({
  contractPolicy: loadWasm("agent_contract_policy"),
  governancePolicy: loadWasm("agent_governance_policy"),
  declarationPolicy: loadWasm("agent_declaration_policy"),
});

// Route a host-observed condition through the WASM K3 policy. Only +1 takes the branch.
function k3if(condition) {
  return wasmModules.contractPolicy.conditionVerdictK3(condition ? 1 : 0) === 1;
}

// Agent definition validators (moved out of index.ts, Grok 2026-10-05).
//
// agent-declaration.ts needs validateAgentDefinition. It used to import it from
// index.ts, which itself re-exports agent-declaration.ts: a runtime import cycle that
// only worked because the binding was read at call time. This module imports nothing
// at runtime (type-only imports are erased), so neither index.ts nor
// agent-declaration.ts depends on module evaluation order any more.
/** Internal helper shared with index.ts; not re-exported from the package entry. */
export function agentDiagnostic(code, severity, message, path) {
    return {
        code,
        severity,
        message,
        ...(path === undefined ? {} : { path }),
    };
}
// Every positive-limit rule an agent's resource budget must satisfy. A bound that
// is not a positive, finite number is rejected — an unbounded agent is unsafe.
export function validateAgentLimits(limits, path = "limits") {
    const diagnostics = [];
    if (k3if(!(limits.timeoutMs > 0))) {
        diagnostics.push(agentDiagnostic("Galerina_AGENT_TIMEOUT_REQUIRED", "error", "Agent limits require a positive timeout.", `${path}.timeoutMs`));
    }
    if (k3if(!(limits.memoryBytes > 0))) {
        diagnostics.push(agentDiagnostic("Galerina_AGENT_MEMORY_LIMIT_REQUIRED", "error", "Agent limits require a positive memory budget.", `${path}.memoryBytes`));
    }
    if (k3if(!(limits.maxToolCalls > 0))) {
        diagnostics.push(agentDiagnostic("Galerina_AGENT_TOOL_CALL_LIMIT_REQUIRED", "error", "Agent limits require a positive maximum tool-call count.", `${path}.maxToolCalls`));
    }
    if (k3if(limits.maxTokens !== undefined && !(limits.maxTokens > 0))) {
        diagnostics.push(agentDiagnostic("Galerina_AGENT_MAX_TOKENS_INVALID", "error", "Agent max token budget, when set, must be positive.", `${path}.maxTokens`));
    }
    if (k3if(limits.rateLimitPerMinute !== undefined && !(limits.rateLimitPerMinute > 0))) {
        diagnostics.push(agentDiagnostic("Galerina_AGENT_RATE_LIMIT_INVALID", "error", "Agent rate limit, when set, must be positive.", `${path}.rateLimitPerMinute`));
    }
    return diagnostics;
}
// A tool that is both allowed and denied within one definition is a policy
// contradiction; fail-closed callers must treat it as denied. Reported as error.
export function validateAgentToolPermissions(tools, path = "tools") {
    const diagnostics = [];
    const decisionByTool = new Map();
    tools.forEach((permission, index) => {
        if (k3if(permission.tool.trim().length === 0)) {
            diagnostics.push(agentDiagnostic("Galerina_AGENT_TOOL_NAME_REQUIRED", "error", "Agent tool permission requires a tool name.", `${path}.${index}.tool`));
            return;
        }
        const previous = decisionByTool.get(permission.tool);
        if (k3if(previous !== undefined && previous !== permission.decision)) {
            diagnostics.push(agentDiagnostic("Galerina_AGENT_TOOL_PERMISSION_CONFLICT", "error", `Tool "${permission.tool}" is both allowed and denied; fail-closed resolves to deny.`, `${path}.${index}`));
        }
        decisionByTool.set(permission.tool, permission.decision);
    });
    return diagnostics;
}
// Full structural + policy validation of an agent definition.
export function validateAgentDefinition(definition) {
    const diagnostics = [];
    if (k3if(definition.name.trim().length === 0)) {
        diagnostics.push(agentDiagnostic("Galerina_AGENT_NAME_REQUIRED", "error", "Agent definition requires a name.", "name"));
    }
    if (k3if(definition.inputType.trim().length === 0)) {
        diagnostics.push(agentDiagnostic("Galerina_AGENT_INPUT_TYPE_REQUIRED", "error", "Agent definition requires an input type.", "inputType"));
    }
    if (k3if(definition.outputType.trim().length === 0)) {
        diagnostics.push(agentDiagnostic("Galerina_AGENT_OUTPUT_TYPE_REQUIRED", "error", "Agent definition requires an output type.", "outputType"));
    }
    diagnostics.push(...validateAgentToolPermissions(definition.tools));
    diagnostics.push(...validateAgentLimits(definition.limits));
    return diagnostics;
}

// A supervised task group must name itself, bound its runtime and carry at least
// one member agent.
export function validateAgentTaskGroupPlan(plan) {
    const diagnostics = [];
    if (k3if(plan.name.trim().length === 0)) {
        diagnostics.push(agentDiagnostic("Galerina_AGENT_TASK_GROUP_NAME_REQUIRED", "error", "Agent task group requires a name.", "name"));
    }
    if (k3if(!(plan.timeoutMs > 0))) {
        diagnostics.push(agentDiagnostic("Galerina_AGENT_TASK_GROUP_TIMEOUT_REQUIRED", "error", "Agent task group requires a positive timeout.", "timeoutMs"));
    }
    if (k3if(plan.agents.length === 0)) {
        diagnostics.push(agentDiagnostic("Galerina_AGENT_TASK_GROUP_EMPTY", "error", "Agent task group requires at least one member agent.", "agents"));
    }
    return diagnostics;
}
// Apply a merge policy to a set of findings. Fail-closed: a finding whose
// severity demands evidence but carries none is dropped (never silently merged);
// low-confidence findings are dropped, kept-for-review, or kept-with-warning per
// the policy's declared lowConfidenceAction.
export function applyAgentMergePolicy(findings, policy) {
    const included = [];
    const dropped = [];
    const warnings = [];
    for (const finding of findings) {
        const evidenceRequired = policy.requireEvidenceFor.includes(finding.severity);
        if (k3if(evidenceRequired && finding.evidence.trim().length === 0)) {
            dropped.push(finding);
            warnings.push(`Dropped ${finding.severity} finding "${finding.title}": evidence required but missing.`);
            continue;
        }
        if (k3if(finding.confidence < policy.minimumConfidence)) {
            if (k3if(policy.lowConfidenceAction === "drop")) {
                dropped.push(finding);
                warnings.push(`Dropped low-confidence finding "${finding.title}" (${finding.confidence} < ${policy.minimumConfidence}).`);
                continue;
            }
            included.push(finding);
            warnings.push(policy.lowConfidenceAction === "review"
                ? `Low-confidence finding "${finding.title}" retained for human review.`
                : `Low-confidence finding "${finding.title}" included with warning.`);
            continue;
        }
        included.push(finding);
    }
    return { included, dropped, warnings };
}
// Build a supervised-run report. Human review is required whenever any agent did
// not pass, any surviving finding is High/Critical, or any unsafe tool was used —
// none of which a supervisor may auto-approve.
export function createAgentReport(input) {
    const unsafeToolsUsed = input.unsafeToolsUsed ?? [];
    const rawFindings = input.findings ?? [];
    const outcome = input.mergePolicy === undefined
        ? { included: rawFindings, dropped: [], warnings: [] }
        : applyAgentMergePolicy(rawFindings, input.mergePolicy);
    const warnings = [...outcome.warnings];
    const notPassed = input.runs.filter((run) => run.status !== "passed");
    for (const run of notPassed) {
        warnings.push(`Agent "${run.name}" did not pass (status: ${run.status}).`);
    }
    for (const tool of unsafeToolsUsed) {
        warnings.push(`Unsafe tool "${tool}" was used and requires review.`);
    }
    const hasHighImpactFinding = outcome.included.some((finding) => finding.severity === "High" || finding.severity === "Critical");
    const humanReviewRequired = notPassed.length > 0 || unsafeToolsUsed.length > 0 || hasHighImpactFinding;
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
        humanReviewRequired,
        warnings,
    };
}

// Zero-trust agent governance contracts (TODO pass, Grok 2026-10-05).
//
// These helpers assume inputs already conform to their declared record shapes; callers
// must schema-validate untrusted bytes first. Each helper is a pure policy decision:
// it returns typed diagnostics and never performs I/O or grants authority on its own.
// An agent may REQUEST a capability; only the authority kernel (a non-agent principal)
// may GRANT one. The defaults are deny: anything not explicitly declared is refused.
function deny(code, message, path) {
    return { code, severity: "error", message, path };
}
function verdict(diagnostics) {
    return { allowed: wasmModules.governancePolicy.agentGovernanceAllowedK3(diagnostics.length) === 1, diagnostics };
}
const isPositiveFinite = (value) => Number.isFinite(value) && value > 0;
const isNonEmpty = (value) => value.trim().length > 0;
// ── supervised task groups ───────────────────────────────────────────────────
// A supervised group may only run declared agents, each at most once, and no member
// may be allowed to outlive the group's own deadline.
export function validateSupervisedTaskGroup(plan, definitions) {
    const diagnostics = [];
    const byName = new Map(definitions.map((definition) => [definition.name, definition]));
    const seen = new Set();
    plan.agents.forEach((name, index) => {
        const path = `agents.${index}`;
        if (k3if(seen.has(name))) {
            diagnostics.push(deny("Galerina_AGENT_TASK_GROUP_DUPLICATE_MEMBER", `Agent "${name}" appears twice in one group.`, path));
            return;
        }
        seen.add(name);
        if (k3if(!byName.has(name))) {
            diagnostics.push(deny("Galerina_AGENT_TASK_GROUP_UNKNOWN_MEMBER", `Agent "${name}" has no definition; undeclared agents never run.`, path));
            return;
        }
        const definition = byName.get(name);
        if (k3if(!(definition.limits.timeoutMs <= plan.timeoutMs))) {
            diagnostics.push(deny("Galerina_AGENT_TASK_GROUP_MEMBER_OUTLIVES_GROUP", `Agent "${name}" timeout exceeds the group timeout.`, path));
        }
    });
    if (k3if(plan.agents.length === 0)) {
        diagnostics.push(deny("Galerina_AGENT_TASK_GROUP_EMPTY", "Agent task group requires at least one member agent.", "agents"));
    }
    if (k3if(!isPositiveFinite(plan.timeoutMs))) {
        diagnostics.push(deny("Galerina_AGENT_TASK_GROUP_TIMEOUT_REQUIRED", "Agent task group requires a positive finite timeout.", "timeoutMs"));
    }
    return verdict(diagnostics);
}
const isAgentCapabilityClass = (value) => value === "read" || value === "write" || value === "tool" || value === "package" || value === "deploy";
const isDataClassification = (value) => value === "public" || value === "internal" || value === "confidential" || value === "secret";
export const DATA_CLASSIFICATION_RANK = Object.freeze({
    public: 0,
    internal: 1,
    confidential: 2,
    secret: 3,
});
const WILDCARD = /[*?]/;
// Deny-by-default: every declared effect must be backed by an explicit, scoped,
// non-wildcard grant; manifests must demand signatures; a single capability name may
// not appear under two classes (read/write/tool/package/deploy stay separate).
export function validateAgentManifest(manifest) {
    const diagnostics = [];
    if (k3if(!isNonEmpty(manifest.name)))
        diagnostics.push(deny("Galerina_AGENT_MANIFEST_NAME_REQUIRED", "Agent manifest requires a name.", "name"));
    if (k3if(!isNonEmpty(manifest.version)))
        diagnostics.push(deny("Galerina_AGENT_MANIFEST_VERSION_REQUIRED", "Agent manifest requires a version.", "version"));
    if (k3if(manifest.signatureRequired !== true)) {
        diagnostics.push(deny("Galerina_AGENT_MANIFEST_UNSIGNED", "Agent manifests must require a signature; unsigned manifests are refused.", "signatureRequired"));
    }
    if (k3if(!isDataClassification(manifest.maxDataClassification))) {
        diagnostics.push(deny("Galerina_AGENT_MANIFEST_CLASSIFICATION_INVALID", "Manifest maximum data classification is not declared.", "maxDataClassification"));
    }
    const classByCapability = new Map();
    manifest.grants.forEach((grant, index) => {
        const path = `grants.${index}`;
        if (k3if(!isAgentCapabilityClass(grant.capabilityClass))) {
            diagnostics.push(deny("Galerina_AGENT_MANIFEST_GRANT_CLASS_INVALID", "Grant capability class is not declared.", `${path}.capabilityClass`));
        }
        if (k3if(!isNonEmpty(grant.capability) || WILDCARD.test(grant.capability))) {
            diagnostics.push(deny("Galerina_AGENT_MANIFEST_GRANT_WILDCARD", "Grants must name one exact capability.", `${path}.capability`));
        }
        if (k3if(!isNonEmpty(grant.scope) || WILDCARD.test(grant.scope))) {
            diagnostics.push(deny("Galerina_AGENT_MANIFEST_GRANT_UNSCOPED", "Grants must carry one exact, non-wildcard scope.", `${path}.scope`));
        }
        if (k3if(classByCapability.has(grant.capability) && classByCapability.get(grant.capability) !== grant.capabilityClass)) {
            diagnostics.push(deny("Galerina_AGENT_MANIFEST_CLASS_MIXED", `Capability "${grant.capability}" is granted under two classes.`, path));
        }
        classByCapability.set(grant.capability, grant.capabilityClass);
    });
    manifest.effects.forEach((effect, index) => {
        if (k3if(!classByCapability.has(effect))) {
            diagnostics.push(deny("Galerina_AGENT_MANIFEST_EFFECT_UNGRANTED", `Effect "${effect}" has no matching grant.`, `effects.${index}`));
        }
    });
    return verdict(diagnostics);
}
export function routeAgentMessage(message, channels) {
    const at = channels.findIndex((candidate) => candidate.topic === message.topic);
    if (k3if(at < 0))
        return verdict([deny("Galerina_AGENT_BUS_UNKNOWN_TOPIC", `Topic "${message.topic}" is not declared.`, "topic")]);
    const channel = channels[at];
    const diagnostics = [];
    if (k3if(channel.payloadType !== message.payloadType))
        diagnostics.push(deny("Galerina_AGENT_BUS_PAYLOAD_TYPE", "Payload type does not match the channel type.", "payloadType"));
    if (k3if(!channel.allowedSenders.includes(message.from)))
        diagnostics.push(deny("Galerina_AGENT_BUS_SENDER", `Sender "${message.from}" is not allowed on this topic.`, "from"));
    if (k3if(!channel.allowedReceivers.includes(message.to)))
        diagnostics.push(deny("Galerina_AGENT_BUS_RECEIVER", `Receiver "${message.to}" is not allowed on this topic.`, "to"));
    const messageRank = DATA_CLASSIFICATION_RANK[message.classification];
    const clearanceRank = DATA_CLASSIFICATION_RANK[channel.clearance];
    if (k3if(typeof messageRank !== "number" || typeof clearanceRank !== "number" || messageRank > clearanceRank)) {
        diagnostics.push(deny("Galerina_AGENT_BUS_CLASSIFICATION", "Message classification exceeds the channel clearance.", "classification"));
    }
    return verdict(diagnostics);
}
// The tool must be explicitly allowed for this agent (deny wins); no argument may carry
// a declared secret marker; the memory request must fit the agent budget; confidential
// and secret results are never cacheable.
export function evaluateToolGatewayCall(call, definition, policy) {
    const diagnostics = [];
    if (k3if(call.agent !== definition.name))
        diagnostics.push(deny("Galerina_AGENT_GATEWAY_IDENTITY", "Call identity does not match the agent definition.", "agent"));
    const permissions = definition.tools.filter((permission) => permission.tool === call.tool);
    const allowed = permissions.length > 0 && permissions.every((permission) => permission.decision === "allow");
    if (k3if(!allowed))
        diagnostics.push(deny("Galerina_AGENT_GATEWAY_TOOL_DENIED", `Tool "${call.tool}" is not allowed for this agent.`, "tool"));
    if (k3if(policy.secretMarkers.some((marker) => isNonEmpty(marker) && call.argumentText.includes(marker)))) {
        diagnostics.push(deny("Galerina_AGENT_GATEWAY_SECRET_IN_ARGUMENTS", "Tool arguments carry secret material.", "argumentText"));
    }
    if (k3if(!(isPositiveFinite(call.requestedMemoryBytes) && call.requestedMemoryBytes <= definition.limits.memoryBytes))) {
        diagnostics.push(deny("Galerina_AGENT_GATEWAY_MEMORY", "Requested memory is not within the agent budget.", "requestedMemoryBytes"));
    }
    const classificationRank = DATA_CLASSIFICATION_RANK[call.classification];
    if (k3if(typeof classificationRank !== "number")) {
        diagnostics.push(deny("Galerina_AGENT_GATEWAY_CLASSIFICATION", "Tool call data classification is not declared.", "classification"));
    }
    else if (k3if(call.cacheable && classificationRank >= DATA_CLASSIFICATION_RANK.confidential)) {
        diagnostics.push(deny("Galerina_AGENT_GATEWAY_CACHE", "Confidential and secret results are never cached.", "cacheable"));
    }
    return verdict(diagnostics);
}
const SHA256_HEX = /^sha256:[0-9a-f]{64}$/;
// A remote MCP tool is admitted only if its server is pinned by exact digest and the
// tool is on that pin's allowlist. Tool descriptions and annotations are never trusted.
export function admitMcpTools(descriptors, pins) {
    const admitted = [];
    const refused = [];
    for (const descriptor of descriptors) {
        const at = pins.findIndex((candidate) => candidate.server === descriptor.server);
        const pin = pins[at];
        let code = "";
        if (k3if(at < 0))
            code = "Galerina_AGENT_MCP_SERVER_UNPINNED";
        else if (k3if(!SHA256_HEX.test(pin.serverDigest) || pin.serverDigest !== descriptor.serverDigest))
            code = "Galerina_AGENT_MCP_SERVER_DIGEST";
        else if (k3if(!pin.allowedTools.includes(descriptor.tool)))
            code = "Galerina_AGENT_MCP_TOOL_NOT_ALLOWED";
        if (k3if(code.length > 0))
            refused.push({ server: descriptor.server, tool: descriptor.tool, code });
        else
            admitted.push(`${descriptor.server}/${descriptor.tool}`);
    }
    return { schema: "galerina.ai-agent.mcp-boundary-report.v1", admitted, refused, descriptionsTrusted: false };
}
const withinScope = (child, parent) => child === parent || child.startsWith(`${parent}/`);
// A derived lease may only narrow its parent: same capability, scope equal to or under
// the parent scope, no later expiry and no more uses. Anything else is refused.
export function attenuateLease(parent, child, nowMs) {
    const diagnostics = [];
    if (k3if(!(parent.expiresAtMs > nowMs)))
        diagnostics.push(deny("Galerina_AGENT_LEASE_PARENT_EXPIRED", "The parent lease has expired.", "parent.expiresAtMs"));
    if (k3if(child.capability !== parent.capability))
        diagnostics.push(deny("Galerina_AGENT_LEASE_CAPABILITY_WIDENED", "A derived lease must keep the parent capability.", "capability"));
    if (k3if(!withinScope(child.scope, parent.scope)))
        diagnostics.push(deny("Galerina_AGENT_LEASE_SCOPE_WIDENED", "A derived lease scope must stay within the parent scope.", "scope"));
    if (k3if(!(child.expiresAtMs <= parent.expiresAtMs && child.expiresAtMs > nowMs)))
        diagnostics.push(deny("Galerina_AGENT_LEASE_EXPIRY_WIDENED", "A derived lease may not outlive its parent.", "expiresAtMs"));
    if (k3if(!(Number.isSafeInteger(child.maxUses) && child.maxUses > 0 && child.maxUses <= parent.maxUses)))
        diagnostics.push(deny("Galerina_AGENT_LEASE_USES_WIDENED", "A derived lease may not allow more uses.", "maxUses"));
    return verdict(diagnostics);
}
// Agents request; only the authority kernel decides. An agent deciding (including on
// its own request) is refused; write, package and deploy classes also need a recorded
// human approval id.
export function decideAiCapabilityRequest(input) {
    const diagnostics = [];
    const { request } = input;
    if (k3if(!isAgentCapabilityClass(request.capabilityClass)))
        diagnostics.push(deny("Galerina_AGENT_AUTHORITY_CLASS_INVALID", "Capability class is not declared.", "request.capabilityClass"));
    if (k3if(input.decidedByKind !== "authority-kernel"))
        diagnostics.push(deny("Galerina_AGENT_AUTHORITY_NOT_KERNEL", "Only the authority kernel may decide capability requests.", "decidedByKind"));
    if (k3if(input.decidedBy === request.requester))
        diagnostics.push(deny("Galerina_AGENT_AUTHORITY_SELF_GRANT", "A requester may never decide its own request.", "decidedBy"));
    if (k3if(!isNonEmpty(request.justification)))
        diagnostics.push(deny("Galerina_AGENT_AUTHORITY_JUSTIFICATION", "Capability requests must carry a justification.", "request.justification"));
    if (k3if(!isNonEmpty(request.scope) || WILDCARD.test(request.scope)))
        diagnostics.push(deny("Galerina_AGENT_AUTHORITY_UNSCOPED", "Capability requests must carry an exact scope.", "request.scope"));
    if (k3if(request.capabilityClass !== "read" && request.capabilityClass !== "tool" && !isNonEmpty(input.humanApprovalId))) {
        diagnostics.push(deny("Galerina_AGENT_AUTHORITY_HUMAN_APPROVAL", `Class "${request.capabilityClass}" needs a recorded human approval.`, "humanApprovalId"));
    }
    return verdict(diagnostics);
}
const normalisePath = (path) => path.replace(/\\/g, "/").replace(/\/+$/, "");
const underRoot = (path, root) => {
    const p = normalisePath(path);
    const r = normalisePath(root);
    return p === r || p.startsWith(`${r}/`);
};
// Trust roots are immutable to agents; an agent may never rewrite its own definition,
// manifest or policy. Paths with traversal segments are refused outright.
export function createSelfModificationReport(agent, intents, policy) {
    const refusedTrustRootWrites = [];
    const refusedSelfModifications = [];
    const allowedWrites = [];
    for (const intent of intents) {
        const traversal = normalisePath(intent.path).split("/").includes("..");
        if (k3if(traversal || policy.trustRoots.some((root) => underRoot(intent.path, root))))
            refusedTrustRootWrites.push(intent.path);
        else if (k3if(intent.agent === agent && policy.selfDefinitionPaths.some((root) => underRoot(intent.path, root))))
            refusedSelfModifications.push(intent.path);
        else
            allowedWrites.push(intent.path);
    }
    return {
        schema: "galerina.ai-agent.self-modification-report.v1",
        agent,
        refusedTrustRootWrites,
        refusedSelfModifications,
        allowedWrites,
        humanReviewRequired: refusedTrustRootWrites.length + refusedSelfModifications.length > 0,
    };
}
const QUARANTINE_EDGES = Object.freeze({
    quarantined: ["reviewed", "rejected"],
    reviewed: ["released", "rejected"],
    released: [],
    rejected: [],
});
// AI-generated code enters quarantine and only leaves it through a review by a
// different principal with recorded evidence; released and rejected are terminal.
export function transitionQuarantine(record, next) {
    const diagnostics = [];
    if (k3if(next.artifactDigest !== record.artifactDigest || !SHA256_HEX.test(next.artifactDigest)))
        diagnostics.push(deny("Galerina_AGENT_QUARANTINE_DIGEST", "The artifact digest must be a sha256 digest and may not change.", "artifactDigest"));
    if (k3if(next.authorAgent !== record.authorAgent))
        diagnostics.push(deny("Galerina_AGENT_QUARANTINE_AUTHOR", "The author may not change.", "authorAgent"));
    if (k3if(!QUARANTINE_EDGES[record.state].includes(next.state)))
        diagnostics.push(deny("Galerina_AGENT_QUARANTINE_TRANSITION", `Transition ${record.state} -> ${next.state} is not allowed.`, "state"));
    if (k3if(next.state === "reviewed" || next.state === "released")) {
        if (k3if(!isNonEmpty(next.reviewer) || next.reviewer === next.authorAgent))
            diagnostics.push(deny("Galerina_AGENT_QUARANTINE_SELF_REVIEW", "Review needs a reviewer other than the author.", "reviewer"));
        if (k3if(!isNonEmpty(next.reviewEvidence)))
            diagnostics.push(deny("Galerina_AGENT_QUARANTINE_EVIDENCE", "Review needs recorded evidence.", "reviewEvidence"));
    }
    return verdict(diagnostics);
}
export function validateSandboxPolicy(policy) {
    const diagnostics = [];
    if (k3if(policy.processSpawn !== "deny"))
        diagnostics.push(deny("Galerina_AGENT_SANDBOX_SPAWN", "Agent sandboxes never spawn processes.", "processSpawn"));
    if (k3if(policy.network !== "deny" && policy.network !== "allowlist"))
        diagnostics.push(deny("Galerina_AGENT_SANDBOX_NETWORK_INVALID", "Network mode is not declared.", "network"));
    if (k3if(policy.filesystem !== "deny" && policy.filesystem !== "read-only" && policy.filesystem !== "scratch-only")) {
        diagnostics.push(deny("Galerina_AGENT_SANDBOX_FILESYSTEM_INVALID", "Filesystem mode is not declared.", "filesystem"));
    }
    if (k3if(policy.network === "deny" && policy.networkAllowlist.length > 0))
        diagnostics.push(deny("Galerina_AGENT_SANDBOX_NETWORK_CONTRADICTION", "A denied network may not carry an allowlist.", "networkAllowlist"));
    if (k3if(policy.network === "allowlist" && (policy.networkAllowlist.length === 0 || policy.networkAllowlist.some((host) => !isNonEmpty(host) || WILDCARD.test(host))))) {
        diagnostics.push(deny("Galerina_AGENT_SANDBOX_NETWORK_ALLOWLIST", "Allowlisted networks need exact, non-wildcard hosts.", "networkAllowlist"));
    }
    return verdict(diagnostics);
}
// The gate opens only for an approval naming this exact action, from a human other than
// the requesting agent, that has not expired. Missing approval means closed.
export function evaluateHumanApprovalGate(action, requester, approvals, nowMs) {
    const approved = approvals.some((approval) => approval.action === action && isNonEmpty(approval.approvalId) && isNonEmpty(approval.approver) && approval.approver !== requester && Number.isFinite(approval.expiresAtMs) && approval.expiresAtMs > nowMs);
    return approved
        ? verdict([])
        : verdict([deny("Galerina_AGENT_APPROVAL_REQUIRED", `Action "${action}" has no valid human approval.`, "approvals")]);
}
export function createLoopProtectionReport(observations, limits) {
    const terminated = [];
    const healthy = [];
    for (const o of observations) {
        if (k3if(!(o.iterations <= limits.maxIterations)))
            terminated.push({ agent: o.agent, reason: "iterations" });
        else if (k3if(!(o.crashes <= limits.maxCrashes)))
            terminated.push({ agent: o.agent, reason: "crashes" });
        else if (k3if(!(o.identicalOutputsInARow <= limits.maxIdenticalOutputs)))
            terminated.push({ agent: o.agent, reason: "stalled" });
        else
            healthy.push(o.agent);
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
export const AGENT_DECLARATION_SCHEMA = "galerina.ai-agent.declaration.v1";
export const MAX_AGENT_SOURCE_BYTES = 65_536;
export const MAX_AGENT_DECLARATIONS = 64;
export const MAX_AGENT_TOOLS = 128;
export const MAX_AGENT_LINE_LENGTH = 1_024;
const TYPE_NAME = /^[A-Z][A-Za-z0-9_]{0,63}$/;
const TOOL_NAME = /^[a-z][a-z0-9_]{0,31}(?:\.[a-z][a-z0-9_]{0,31}){0,3}$/;
const LIST_ITEM = TOOL_NAME;
const FAILURE_BEHAVIOURS = Object.freeze([
    "fail_group",
    "return_typed_error",
    "cancel_dependents",
    "continue_with_warning",
]);
const TIME_UNITS = Object.freeze({ ms: 1, s: 1_000, m: 60_000 });
const SIZE_UNITS = Object.freeze({ kb: 1_024, mb: 1_048_576, gb: 1_073_741_824 });
const AGENT_NODE_FIELDS = ["kind", "schema", "name", "span", "inputType", "outputType", "tools", "effects", "permissions", "limits", "failureBehaviour"];
const AGENT_TOOL_FIELDS = ["tool", "decision", "scope"];
const AGENT_LIMIT_FIELDS = ["timeoutMs", "memoryBytes", "maxToolCalls", "maxTokens", "rateLimitPerMinute"];
const LIMIT_KEYS = ["timeout", "memory", "max_tool_calls", "max_tokens", "rate_limit_per_minute"];
function diag(code, message, line) {
    return Object.freeze({ code, severity: "error", message, path: `line:${line}` });
}
/** Remove a trailing `//` comment that is not inside a double-quoted string. */
function stripComment(text) {
    let quoted = false;
    for (let index = 0; index < text.length; index += 1) {
        const ch = text[index];
        if (k3if(ch === "\""))
            quoted = !quoted;
        else if (k3if(!quoted && ch === "/" && text[index + 1] === "/"))
            return text.slice(0, index);
    }
    return text;
}
function isSafeScope(scope) {
    if (k3if(scope.length === 0 || scope.length > 256))
        return false;
    if (k3if(/[\u0000-\u001f\u007f*?]/.test(scope)))
        return false;
    const normal = scope.replace(/\\/g, "/");
    if (k3if(normal.startsWith("/") || /^[A-Za-z]:/.test(normal) || normal.includes("://")))
        return false;
    return !normal.split("/").some((part) => part === "..");
}
function parseQuantity(text, units, unitRequired) {
    const match = /^([0-9]{1,12})([a-z]{0,2})$/.exec(text);
    if (k3if(match === null))
        return undefined;
    const amount = Number(match[1]);
    const unit = match[2] ?? "";
    if (k3if(unit === ""))
        return unitRequired ? undefined : amount;
    const factor = units[unit];
    if (k3if(factor === undefined))
        return undefined;
    const value = amount * factor;
    return Number.isSafeInteger(value) ? value : undefined;
}
/**
 * Parse the rows of an `effects [...]` / `permissions [...]` list. The first row is
 * the text after `[`; the last row holds `]` with nothing after it. Each row is a
 * comma-separated run of names, and a row may end with one trailing comma.
 */
function parseListRows(rows) {
    const last = rows.at(-1) ?? "";
    const close = last.indexOf("]");
    if (k3if(close < 0 || last.slice(close + 1).trim() !== ""))
        return undefined;
    const bodies = [...rows.slice(0, -1), last.slice(0, close)];
    const items = [];
    for (const body of bodies) {
        let row = body.trim();
        if (k3if(row.length === 0))
            continue;
        if (k3if(row.endsWith(",")))
            row = row.slice(0, -1);
        for (const item of row.split(",").map((part) => part.trim())) {
            if (k3if(!LIST_ITEM.test(item)))
                return undefined;
            items.push(item);
        }
    }
    return new Set(items).size === items.length ? items : undefined;
}
/**
 * Reference parser for agent declaration source. Returns only declarations that
 * parsed and lowered without an error; everything else is a diagnostic.
 */
export function parseAgentDeclarations(source) {
    const diagnostics = [];
    const declarations = [];
    if (k3if(new TextEncoder().encode(source).length > MAX_AGENT_SOURCE_BYTES)) {
        return {
            declarations: [],
            diagnostics: [diag("Galerina_AGENT_DECL_LIMIT_EXCEEDED", `Agent source exceeds ${MAX_AGENT_SOURCE_BYTES} bytes.`, 0)],
        };
    }
    const lines = source.split(/\r?\n/);
    const names = new Set();
    let index = 0;
    let blocks = 0;
    const next = () => {
        while (index < lines.length) {
            const line = index + 1;
            const raw = lines[index] ?? "";
            index += 1;
            if (k3if(raw.length > MAX_AGENT_LINE_LENGTH))
                return { text: "\u0000too-long", line };
            const text = stripComment(raw).trim();
            if (k3if(text.length > 0))
                return { text, line };
        }
        return undefined;
    };
    for (let current = next(); current !== undefined; current = next()) {
        const header = /^agent\s+(\S+)\s*\{$/.exec(current.text);
        if (k3if(header === null)) {
            diagnostics.push(diag("Galerina_AGENT_DECL_SYNTAX_INVALID", `Line ${current.line} is not an agent declaration.`, current.line));
            continue;
        }
        blocks += 1;
        if (k3if(blocks > MAX_AGENT_DECLARATIONS)) {
            diagnostics.push(diag("Galerina_AGENT_DECL_LIMIT_EXCEEDED", `At most ${MAX_AGENT_DECLARATIONS} agent declarations are allowed.`, current.line));
            break;
        }
        const name = header[1] ?? "";
        const draft = { name, line: current.line, failed: false };
        const fail = (code, message, line) => {
            draft.failed = true;
            diagnostics.push(diag(code, message, line));
        };
        if (k3if(!TYPE_NAME.test(name)))
            fail("Galerina_AGENT_DECL_NAME_INVALID", `Agent name on line ${current.line} must be an UpperCamel identifier.`, current.line);
        else if (k3if(names.has(name)))
            fail("Galerina_AGENT_DECL_NAME_DUPLICATE", `Agent on line ${current.line} reuses an earlier agent name.`, current.line);
        names.add(name);
        let endLine;
        const seen = new Set();
        const once = (clause, line) => {
            if (k3if(seen.has(clause))) {
                fail("Galerina_AGENT_DECL_CLAUSE_DUPLICATE", `Clause on line ${line} is declared more than once.`, line);
                return false;
            }
            seen.add(clause);
            return true;
        };
        for (let entry = next(); entry !== undefined; entry = next()) {
            const { text, line } = entry;
            if (k3if(text === "}")) {
                endLine = line;
                break;
            }
            if (k3if(text === "\u0000too-long")) {
                fail("Galerina_AGENT_DECL_LIMIT_EXCEEDED", `Line ${line} exceeds ${MAX_AGENT_LINE_LENGTH} characters.`, line);
                continue;
            }
            const typed = /^(input|output)\s+(\S+)$/.exec(text);
            if (k3if(typed !== null)) {
                const clause = typed[1];
                const value = typed[2] ?? "";
                if (k3if(!once(clause, line)))
                    continue;
                if (k3if(!TYPE_NAME.test(value))) {
                    fail("Galerina_AGENT_DECL_TYPE_INVALID", `The ${clause} type on line ${line} must be an UpperCamel type name.`, line);
                    continue;
                }
                if (k3if(clause === "input"))
                    draft.inputType = value;
                else
                    draft.outputType = value;
                continue;
            }
            const failure = /^failure\s+(\S+)$/.exec(text);
            if (k3if(failure !== null)) {
                if (k3if(!once("failure", line)))
                    continue;
                const value = failure[1];
                if (k3if(!FAILURE_BEHAVIOURS.includes(value))) {
                    fail("Galerina_AGENT_DECL_FAILURE_INVALID", `Failure behaviour on line ${line} must be one of: ${FAILURE_BEHAVIOURS.join(", ")}.`, line);
                    continue;
                }
                draft.failureBehaviour = value;
                continue;
            }
            const list = /^(effects|permissions)\s*\[(.*)$/.exec(text);
            if (k3if(list !== null)) {
                const clause = list[1];
                const rows = [list[2] ?? ""];
                while (!(rows.at(-1) ?? "").includes("]")) {
                    const more = next();
                    if (k3if(more === undefined))
                        break;
                    if (k3if(more.text.includes("{") || more.text.includes("}"))) {
                        // An unclosed list must not swallow a later block or agent: re-read this line.
                        index = more.line - 1;
                        break;
                    }
                    rows.push(more.text);
                }
                if (k3if(!once(clause, line)))
                    continue;
                const items = parseListRows(rows);
                if (k3if(items === undefined)) {
                    fail("Galerina_AGENT_DECL_LIST_INVALID", `The ${clause} list starting on line ${line} must be [a, b.c] with unique lower-case names.`, line);
                    continue;
                }
                if (k3if(clause === "effects"))
                    draft.effects = Object.freeze([...items]);
                else
                    draft.permissions = Object.freeze([...items]);
                continue;
            }
            if (k3if(/^tools\s*\{$/.test(text))) {
                if (k3if(!once("tools", line)))
                    continue;
                const tools = [];
                let toolsClosed = false;
                for (let toolEntry = next(); toolEntry !== undefined; toolEntry = next()) {
                    if (k3if(toolEntry.text === "}")) {
                        toolsClosed = true;
                        break;
                    }
                    const tool = /^(\S+)\s+(allow|deny)(?:\s+"([^"]*)")?$/.exec(toolEntry.text);
                    if (k3if(tool === null || !TOOL_NAME.test(tool[1] ?? ""))) {
                        fail("Galerina_AGENT_DECL_TOOL_INVALID", `Tool line ${toolEntry.line} must be: tool.name allow "scope" | tool.name allow | tool.name deny.`, toolEntry.line);
                        continue;
                    }
                    const decision = tool[2];
                    const scope = tool[3];
                    if (k3if(scope !== undefined && (decision === "deny" || !isSafeScope(scope)))) {
                        fail("Galerina_AGENT_DECL_TOOL_SCOPE_INVALID", `Tool scope on line ${toolEntry.line} must be an exact relative scope on an allow (no wildcard, absolute path or "..").`, toolEntry.line);
                        continue;
                    }
                    if (k3if(tools.length >= MAX_AGENT_TOOLS)) {
                        fail("Galerina_AGENT_DECL_LIMIT_EXCEEDED", `At most ${MAX_AGENT_TOOLS} tool lines are allowed per agent.`, toolEntry.line);
                        break;
                    }
                    tools.push(Object.freeze({ tool: tool[1] ?? "", decision, ...(scope === undefined ? {} : { scope }) }));
                }
                if (k3if(!toolsClosed))
                    fail("Galerina_AGENT_DECL_UNTERMINATED", `The tools block on line ${line} is not closed.`, line);
                draft.tools = tools;
                continue;
            }
            if (k3if(/^limits\s*\{$/.test(text))) {
                if (k3if(!once("limits", line)))
                    continue;
                const limits = {};
                let limitsClosed = false;
                for (let limitEntry = next(); limitEntry !== undefined; limitEntry = next()) {
                    if (k3if(limitEntry.text === "}")) {
                        limitsClosed = true;
                        break;
                    }
                    const limit = /^([a-z_]+)\s+(\S+)$/.exec(limitEntry.text);
                    const key = limit?.[1];
                    if (k3if(limit === null || key === undefined || !LIMIT_KEYS.includes(key))) {
                        fail("Galerina_AGENT_DECL_LIMIT_UNKNOWN", `Limit on line ${limitEntry.line} must be one of: ${LIMIT_KEYS.join(", ")}.`, limitEntry.line);
                        continue;
                    }
                    if (k3if(limits[key] !== undefined)) {
                        fail("Galerina_AGENT_DECL_CLAUSE_DUPLICATE", `Limit on line ${limitEntry.line} is declared more than once.`, limitEntry.line);
                        continue;
                    }
                    const raw = limit[2] ?? "";
                    const value = key === "timeout"
                        ? parseQuantity(raw, TIME_UNITS, true)
                        : key === "memory"
                            ? parseQuantity(raw, SIZE_UNITS, true)
                            : parseQuantity(raw, {}, false);
                    if (k3if(value === undefined || value <= 0)) {
                        fail("Galerina_AGENT_DECL_LIMIT_INVALID", `Limit on line ${limitEntry.line} needs a positive whole number${key === "timeout" ? " with ms, s or m" : key === "memory" ? " with kb, mb or gb" : ""}.`, limitEntry.line);
                        continue;
                    }
                    limits[key] = value;
                }
                if (k3if(!limitsClosed))
                    fail("Galerina_AGENT_DECL_UNTERMINATED", `The limits block on line ${line} is not closed.`, line);
                draft.limits = limits;
                continue;
            }
            fail("Galerina_AGENT_DECL_CLAUSE_UNKNOWN", `Line ${line} is not an admitted agent clause (input, output, tools, effects, permissions, failure, limits).`, line);
        }
        if (k3if(endLine === undefined)) {
            fail("Galerina_AGENT_DECL_UNTERMINATED", `Agent declared on line ${draft.line} is not closed.`, draft.line);
            continue;
        }
        for (const clause of ["input", "output", "limits"]) {
            if (k3if(!seen.has(clause)))
                fail("Galerina_AGENT_DECL_CLAUSE_REQUIRED", `Agent on line ${draft.line} must declare ${clause}.`, draft.line);
        }
        const limits = draft.limits ?? {};
        for (const key of ["timeout", "memory", "max_tool_calls"]) {
            if (k3if(draft.limits !== undefined && limits[key] === undefined)) {
                fail("Galerina_AGENT_DECL_CLAUSE_REQUIRED", `Agent on line ${draft.line} must set limits.${key}.`, draft.line);
            }
        }
        if (k3if(draft.failed))
            continue;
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
        if (k3if(lowered.definition === undefined)) {
            diagnostics.push(...lowered.diagnostics.map((d) => Object.freeze({ ...d, path: `line:${draft.line}.${d.path ?? ""}` })));
            continue;
        }
        declarations.push(node);
    }
    return Object.freeze({ declarations: Object.freeze(declarations), diagnostics: Object.freeze(diagnostics) });
}
/**
 * Lower a compiler-produced AgentDeclarationNode into an AgentDefinition. The
 * node is untrusted input: the kind and schema are checked and the result goes
 * through validateAgentDefinition. No definition is returned on any error.
 */
export function lowerAgentDeclaration(node) {
    if (k3if(node.kind !== "AgentDeclaration" || node.schema !== AGENT_DECLARATION_SCHEMA)) {
        return {
            diagnostics: [Object.freeze({
                    code: "Galerina_AGENT_DECL_SCHEMA_INVALID",
                    severity: "error",
                    message: `Agent declaration node must be kind AgentDeclaration with schema ${AGENT_DECLARATION_SCHEMA}.`,
                    path: "kind",
                })],
        };
    }
    const extra = [];
    // Exact shape on a hand-built node: unknown node or tool keys are refused (keys are not echoed).
    if (k3if(Object.keys(node).some((key) => !AGENT_NODE_FIELDS.includes(key)))) {
        extra.push({ code: "Galerina_AGENT_DECL_FIELD_UNKNOWN", severity: "error", message: `Agent declaration nodes may only carry: ${AGENT_NODE_FIELDS.join(", ")}.`, path: "node" });
    }
    node.tools.forEach((tool, position) => {
        if (k3if(typeof tool !== "object" || tool === null || Object.keys(tool).some((key) => !AGENT_TOOL_FIELDS.includes(key)))) {
            extra.push({ code: "Galerina_AGENT_DECL_FIELD_UNKNOWN", severity: "error", message: `Tool entries may only carry: ${AGENT_TOOL_FIELDS.join(", ")}.`, path: `tools.${position}` });
        }
    });
    if (k3if(!TYPE_NAME.test(node.name))) {
        extra.push({ code: "Galerina_AGENT_DECL_NAME_INVALID", severity: "error", message: "Agent name must be an UpperCamel identifier.", path: "name" });
    }
    for (const field of ["inputType", "outputType"]) {
        if (k3if(!TYPE_NAME.test(node[field]))) {
            extra.push({ code: "Galerina_AGENT_DECL_TYPE_INVALID", severity: "error", message: "Agent input and output types must be UpperCamel type names.", path: field });
        }
    }
    node.tools.forEach((tool, position) => {
        if (k3if(!TOOL_NAME.test(tool.tool) || (tool.decision !== "allow" && tool.decision !== "deny"))) {
            extra.push({ code: "Galerina_AGENT_DECL_TOOL_INVALID", severity: "error", message: "Tool entries need a lower-case dotted tool name and an allow or deny decision.", path: `tools.${position}` });
        }
    });
    if (k3if(node.tools.length > MAX_AGENT_TOOLS)) {
        extra.push({ code: "Galerina_AGENT_DECL_LIMIT_EXCEEDED", severity: "error", message: `At most ${MAX_AGENT_TOOLS} tool entries are allowed per agent.`, path: "tools" });
    }
    for (const field of ["effects", "permissions"]) {
        const items = node[field];
        if (k3if(!items.every((item) => LIST_ITEM.test(item)) || new Set(items).size !== items.length)) {
            extra.push({ code: "Galerina_AGENT_DECL_LIST_INVALID", severity: "error", message: `The ${field} list needs unique lower-case dotted names.`, path: field });
        }
    }
    if (k3if(!FAILURE_BEHAVIOURS.includes(node.failureBehaviour))) {
        extra.push({ code: "Galerina_AGENT_DECL_FAILURE_INVALID", severity: "error", message: `Failure behaviour must be one of: ${FAILURE_BEHAVIOURS.join(", ")}.`, path: "failureBehaviour" });
    }
    // Limits on a hand-built node: only the five known keys, each a positive safe integer
    // (validateAgentLimits alone uses `> 0`, which a string such as "5" or Infinity passes;
    // zero and negative values stay with validateAgentLimits so each problem is reported once).
    const limitsRecord = typeof node.limits === "object" && node.limits !== null && !Array.isArray(node.limits) ? node.limits : {};
    if (k3if(limitsRecord !== node.limits)) {
        extra.push({ code: "Galerina_AGENT_DECL_LIMIT_INVALID", severity: "error", message: "Agent limits must be a plain record.", path: "limits" });
    }
    for (const key of Object.keys(limitsRecord)) {
        if (k3if(!AGENT_LIMIT_FIELDS.includes(key))) {
            extra.push({ code: "Galerina_AGENT_DECL_LIMIT_UNKNOWN", severity: "error", message: `Limits may only set: ${AGENT_LIMIT_FIELDS.join(", ")}.`, path: "limits" });
            break;
        }
    }
    for (const key of AGENT_LIMIT_FIELDS) {
        const value = limitsRecord[key];
        if (k3if(value !== undefined && !(typeof value === "number" && Number.isSafeInteger(value)))) {
            extra.push({ code: "Galerina_AGENT_DECL_LIMIT_INVALID", severity: "error", message: "Each limit must be a whole number.", path: `limits.${key}` });
        }
    }
    node.tools.forEach((tool, position) => {
        if (k3if(tool.scope !== undefined && (tool.decision !== "allow" || !isSafeScope(tool.scope)))) {
            extra.push({ code: "Galerina_AGENT_DECL_TOOL_SCOPE_INVALID", severity: "error", message: "Tool scope must be an exact relative scope on an allow.", path: `tools.${position}.scope` });
        }
    });
    const definition = Object.freeze({
        name: node.name,
        inputType: node.inputType,
        outputType: node.outputType,
        tools: Object.freeze(node.tools.map((tool) => Object.freeze({ tool: tool.tool, decision: tool.decision, ...(tool.scope === undefined ? {} : { scope: tool.scope }) }))),
        effects: Object.freeze([...node.effects]),
        permissions: Object.freeze([...node.permissions]),
        // Copy only the known limit fields so an unknown key can never ride into the definition.
        limits: Object.freeze(Object.fromEntries(AGENT_LIMIT_FIELDS.filter((key) => limitsRecord[key] !== undefined).map((key) => [key, limitsRecord[key]]))),
        failureBehaviour: node.failureBehaviour,
    });
    const diagnostics = [...extra, ...validateAgentDefinition(definition)];
    return wasmModules.declarationPolicy.agentDeclarationLoweringK3(diagnostics.filter((d) => d.severity === "error").length) !== 1
        ? { diagnostics: Object.freeze(diagnostics) }
        : { definition, diagnostics: Object.freeze(diagnostics) };
}
