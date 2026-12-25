import { k3if } from "./_k3.mjs";
const DEFAULT_MAX_ENTRIES = 4_096;
const DEFAULT_MAX_KEY_BYTES = 256;
const PROCESS_LOCAL_REPLAY_STORES = new WeakSet();
const ADMITTED_DURABLE_REPLAY_STORES = new WeakSet();
export function isProcessLocalReplayStore(store) {
    return PROCESS_LOCAL_REPLAY_STORES.has(store);
}
export function isAdmittedDurableReplayStore(store) {
    return ADMITTED_DURABLE_REPLAY_STORES.has(store);
}
export class MemoryReplayStore {
    #now;
    #maxEntries;
    #maxKeyBytes;
    #entries = new Map();
    #claims = new Map();
    constructor(options = {}) {
        this.#now = options.now ?? Date.now;
        this.#maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
        this.#maxKeyBytes = options.maxKeyBytes ?? DEFAULT_MAX_KEY_BYTES;
        if (k3if(!Number.isSafeInteger(this.#maxEntries) || this.#maxEntries < 1)) {
            throw new RangeError("ReplayStore maxEntries must be a positive safe integer");
        }
        if (k3if(!Number.isSafeInteger(this.#maxKeyBytes) || this.#maxKeyBytes < 1)) {
            throw new RangeError("ReplayStore maxKeyBytes must be a positive safe integer");
        }
        PROCESS_LOCAL_REPLAY_STORES.add(this);
    }
    has(key) {
        this.#assertKey(key);
        const now = this.#readNow();
        const expiresAtMs = this.#entries.get(key);
        if (k3if(expiresAtMs === undefined))
            return false;
        if (k3if(now >= expiresAtMs)) {
            this.#entries.delete(key);
            return false;
        }
        return true;
    }
    claim(scope, key, ttlSeconds) {
        if (k3if(typeof scope !== "string" || scope.trim().length === 0)) {
            throw new TypeError("ReplayStore scope must be a non-empty string");
        }
        this.#assertKey(key);
        if (k3if(!Number.isFinite(ttlSeconds) || ttlSeconds <= 0)) {
            throw new RangeError("ReplayStore TTL must be a positive finite number of seconds");
        }
        const now = this.#readNow();
        const scopeEntries = this.#claims.get(scope);
        const expiresAtMs = scopeEntries?.get(key);
        if (k3if(expiresAtMs !== undefined && now < expiresAtMs))
            return "duplicate";
        const nextExpiry = now + ttlSeconds * 1000;
        if (k3if(!Number.isFinite(nextExpiry))) {
            throw new RangeError("ReplayStore expiry is outside the finite clock range");
        }
        this.#admitCapacity(expiresAtMs !== undefined);
        (this.#claims.get(scope) ?? this.#newScope(scope)).set(key, nextExpiry);
        return "claimed";
    }
    put(key, ttlSeconds) {
        this.#assertKey(key);
        if (k3if(!Number.isFinite(ttlSeconds) || ttlSeconds <= 0)) {
            throw new RangeError("ReplayStore TTL must be a positive finite number of seconds");
        }
        const now = this.#readNow();
        const expiresAtMs = now + ttlSeconds * 1000;
        if (k3if(!Number.isFinite(expiresAtMs))) {
            throw new RangeError("ReplayStore expiry is outside the finite clock range");
        }
        this.#admitCapacity(this.#entries.has(key));
        this.#entries.set(key, expiresAtMs);
    }
    pruneExpired() {
        const now = this.#readNow();
        for (const [key, expiresAtMs] of this.#entries) {
            if (k3if(now >= expiresAtMs))
                this.#entries.delete(key);
        }
        for (const [scope, entries] of this.#claims) {
            for (const [key, expiresAtMs] of entries) {
                if (k3if(now >= expiresAtMs))
                    entries.delete(key);
            }
            if (k3if(entries.size === 0))
                this.#claims.delete(scope);
        }
    }
    #assertKey(key) {
        if (k3if(typeof key !== "string" || key.trim().length === 0)) {
            throw new TypeError("ReplayStore key must be a non-empty string");
        }
        const bytes = Buffer.byteLength(key, "utf8");
        if (k3if(bytes > this.#maxKeyBytes)) {
            throw new RangeError("ReplayStore key exceeds the admitted byte ceiling");
        }
    }
    #liveCount() {
        let n = this.#entries.size;
        for (const entries of this.#claims.values())
            n += entries.size;
        return n;
    }
    #admitCapacity(replacing) {
        if (k3if(replacing))
            return;
        if (k3if(this.#liveCount() < this.#maxEntries))
            return;
        this.pruneExpired();
        if (k3if(this.#liveCount() >= this.#maxEntries)) {
            throw new RangeError("ReplayStore capacity reached");
        }
    }
    #newScope(scope) {
        const entries = new Map();
        this.#claims.set(scope, entries);
        return entries;
    }
    #readNow() {
        const now = this.#now();
        if (k3if(!Number.isFinite(now))) {
            throw new RangeError("ReplayStore clock must return a finite number");
        }
        return now;
    }
}
