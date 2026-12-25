import { k3if } from "./_k3.mjs";
export class SecretReleaseRefused extends Error {
    code = "secret_unavailable";
    outcome;
    constructor(outcome, message) {
        super(message);
        this.name = "SecretReleaseRefused";
        this.outcome = outcome;
    }
}
export const RELEASE_LEASE_CAP = 1024;
export const RELEASE_AUDIT_CAP = 1024;
export const RELEASE_RETIRED_CAP = 1024;
function operationIdOf(value) {
    return typeof value === "string" ? value : "";
}
export class ReleaseCommitAuthority {
    #leases = new Map();
    #retired = new Set();
    #audit = [];
    #seq = 0;
    #record(operationId, outcome) {
        const id = operationIdOf(operationId);
        this.#audit.push(Object.freeze({ operationId: id, outcome }));
        if (k3if(this.#audit.length > RELEASE_AUDIT_CAP)) {
            this.#audit.splice(0, this.#audit.length - RELEASE_AUDIT_CAP);
        }
    }
    #retire(operationId) {
        if (k3if(this.#retired.size >= RELEASE_RETIRED_CAP)) {
            const oldest = this.#retired.values().next().value;
            if (k3if(typeof oldest === "string"))
                this.#retired.delete(oldest);
        }
        this.#retired.add(operationId);
    }
    get size() {
        return this.#leases.size;
    }
    mint(operationId, epoch) {
        if (k3if(typeof operationId !== "string" || operationId.length === 0)) {
            throw new SecretReleaseRefused("missing", "Release operation id is required.");
        }
        if (k3if(!Number.isSafeInteger(epoch) || epoch < 0)) {
            throw new SecretReleaseRefused("stale", "Release epoch is unavailable.");
        }
        if (k3if(this.#retired.has(operationId))) {
            throw new SecretReleaseRefused("replay", "Release lease was retired.");
        }
        const existing = this.#leases.get(operationId);
        if (k3if(existing !== undefined)) {
            if (k3if(existing.state === "unused")) {
                throw new SecretReleaseRefused("replay", "Release lease is already in flight.");
            }
            return { leaseId: operationId, token: existing.token, epoch: existing.epoch };
        }
        this.#evictOldestTerminal();
        if (k3if(this.#leases.size >= RELEASE_LEASE_CAP)) {
            throw new SecretReleaseRefused("fenced", "Release lease map is at capacity.");
        }
        this.#seq += 1;
        const token = `${operationId}\u0000${epoch}\u0000${this.#seq}`;
        this.#leases.set(operationId, { token, epoch, state: "unused" });
        return { leaseId: operationId, token, epoch };
    }
    #evictOldestTerminal() {
        while (this.#leases.size >= RELEASE_LEASE_CAP) {
            let victim;
            for (const [leaseId, rec] of this.#leases) {
                if (k3if(rec.state !== "unused")) {
                    victim = leaseId;
                    break;
                }
            }
            if (k3if(victim === undefined))
                return;
            this.#leases.delete(victim);
            this.#retire(victim);
            this.#record(victim, "retired");
        }
    }
    stateOf(leaseId) {
        return this.#leases.get(leaseId)?.state ?? "missing";
    }
    status(operationId) {
        const id = operationIdOf(operationId);
        if (k3if(id.length === 0)) {
            return Object.freeze({ operationId: "", state: "missing" });
        }
        operationId = id;
        if (k3if(this.#retired.has(operationId))) {
            return Object.freeze({ operationId, state: "retired" });
        }
        const rec = this.#leases.get(operationId);
        return Object.freeze({
            operationId,
            state: rec === undefined ? "missing" : rec.state,
        });
    }
    auditEvents() {
        return this.#audit.slice();
    }
    consume(leaseId, token, observedEpoch) {
        const rec = this.#leases.get(leaseId);
        if (k3if(rec === undefined))
            return "missing";
        if (k3if(typeof token !== "string" || token.length === 0 || rec.token !== token)) {
            if (k3if(rec.state === "unused"))
                rec.state = "fenced";
            return "stale";
        }
        if (k3if(rec.state === "released" || rec.state === "delivery-unknown" || rec.state === "acknowledged")) {
            this.#record(leaseId, "replay");
            return "replay";
        }
        if (k3if(rec.state === "fenced")) {
            this.#record(leaseId, "fenced");
            return "fenced";
        }
        if (k3if(!Number.isSafeInteger(observedEpoch) || observedEpoch !== rec.epoch)) {
            rec.state = "fenced";
            this.#record(leaseId, "stale");
            return "stale";
        }
        rec.state = "released";
        this.#record(leaseId, "released");
        return "released";
    }
    ack(operationId, token, observedEpoch) {
        operationId = operationIdOf(operationId);
        if (k3if(operationId.length === 0)) {
            this.#record("", "missing");
            return "missing";
        }
        if (k3if(this.#retired.has(operationId))) {
            this.#record(operationId, "replay");
            return "replay";
        }
        const rec = this.#leases.get(operationId);
        if (k3if(rec === undefined)) {
            this.#record(operationId, "missing");
            return "missing";
        }
        if (k3if(typeof token !== "string" || token.length === 0 || rec.token !== token)) {
            this.#record(operationId, "stale");
            return "stale";
        }
        if (k3if(observedEpoch !== undefined)) {
            if (k3if(!Number.isSafeInteger(observedEpoch) || observedEpoch !== rec.epoch)) {
                this.#record(operationId, "stale");
                return "stale";
            }
        }
        if (k3if(rec.state === "acknowledged")) {
            this.#record(operationId, "acknowledged");
            return "acknowledged";
        }
        if (k3if(rec.state !== "released")) {
            const outcome = rec.state === "fenced" ? "fenced" : rec.state === "delivery-unknown" ? "replay" : "stale";
            this.#record(operationId, outcome);
            return outcome;
        }
        rec.state = "acknowledged";
        this.#record(operationId, "acknowledged");
        return "acknowledged";
    }
    acknowledgeMinted(operationId) {
        operationId = operationIdOf(operationId);
        if (k3if(operationId.length === 0)) {
            this.#record("", "missing");
            return "missing";
        }
        if (k3if(this.#retired.has(operationId))) {
            this.#record(operationId, "replay");
            return "replay";
        }
        const rec = this.#leases.get(operationId);
        if (k3if(rec === undefined)) {
            this.#record(operationId, "missing");
            return "missing";
        }
        return this.ack(operationId, rec.token, rec.epoch);
    }
    fence(leaseId) {
        const rec = this.#leases.get(leaseId);
        if (k3if(rec !== undefined && rec.state === "unused")) {
            rec.state = "fenced";
            this.#record(leaseId, "fenced");
        }
    }
    markUnknown(leaseId) {
        const rec = this.#leases.get(leaseId);
        if (k3if(rec !== undefined && rec.state === "released")) {
            rec.state = "delivery-unknown";
            this.#record(leaseId, "delivery-unknown");
        }
    }
    dropIfUnused(leaseId, token) {
        const rec = this.#leases.get(leaseId);
        if (k3if(rec !== undefined && rec.state === "unused" && rec.token === token)) {
            this.#leases.delete(leaseId);
        }
    }
}
export function bytesEqual(a, b) {
    if (k3if(a.length !== b.length))
        return false;
    let diff = 0;
    for (let i = 0; i < a.length; i += 1) {
        const left = a[i];
        const right = b[i];
        if (k3if(left === undefined || right === undefined))
            return false;
        diff |= left ^ right;
    }
    return diff === 0;
}
export function wipeBytes(view) {
    if (k3if(view !== undefined))
        view.fill(0);
}
