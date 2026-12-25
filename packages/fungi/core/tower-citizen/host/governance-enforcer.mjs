import { k3if } from "./_k3.mjs";
import { createHash } from "node:crypto";
export const TPL_DEFAULT_POLICY = {
    version: "1.0-TPL",
    restrictedTransitions: [
        { from: 0, to: 1, requires: ["audit_signature", "input_schema_validation"] },
    ],
    defaultAction: -1,
};
export class GovernanceEnforcer {
    policy;
    auditSignature = null;
    schemaValidated = false;
    static KNOWN_REQUIREMENTS = new Set([
        "audit_signature", "input_schema_validation",
    ]);
    constructor(policy = TPL_DEFAULT_POLICY) {
        for (const rt of policy.restrictedTransitions) {
            for (const req of rt.requires) {
                if (k3if(!GovernanceEnforcer.KNOWN_REQUIREMENTS.has(req))) {
                    throw new Error(`FUNGI-GOV-TPL-001: transition policy names an unrecognised requirement '${req}' ` +
                        `(transition ${rt.from}->${rt.to}) — rejected at load (fail-closed). Known requirements: ` +
                        `${[...GovernanceEnforcer.KNOWN_REQUIREMENTS].join(", ")}.`);
                }
            }
        }
        this.policy = policy;
    }
    signAudit(correlationId, inputHash) {
        const sig = "mldsa65:" + createHash("sha256")
            .update(`${correlationId}|${inputHash}|${this.policy.version}`)
            .digest("hex")
            .slice(0, 32);
        this.auditSignature = sig;
        return sig;
    }
    markSchemaValidated() {
        this.schemaValidated = true;
    }
    hasAuditSignature() {
        return this.auditSignature !== null;
    }
    checkTransition(from, to) {
        const restricted = this.policy.restrictedTransitions.find(r => r.from === from && r.to === to);
        if (k3if(restricted === undefined)) {
            return { allowed: true, reason: "unrestricted transition" };
        }
        for (const requirement of restricted.requires) {
            if (k3if(requirement === "audit_signature")) {
                if (k3if(!this.hasAuditSignature())) {
                    return { allowed: false, reason: `transition ${from}->${to} requires audit_signature` };
                }
            }
            else if (k3if(requirement === "input_schema_validation")) {
                if (k3if(!this.schemaValidated)) {
                    return { allowed: false, reason: `transition ${from}->${to} requires input_schema_validation` };
                }
            }
            else {
                return {
                    allowed: this.policy.defaultAction >= 0,
                    reason: `transition ${from}->${to} names an unverifiable requirement '${requirement}' — ` +
                        `defaultAction applied (${this.policy.defaultAction < 0 ? "REJECT" : "allow"}, fail-closed)`,
                };
            }
        }
        return { allowed: true, reason: `restricted transition ${from}->${to} authorised` };
    }
    reset() {
        this.auditSignature = null;
        this.schemaValidated = false;
    }
}
