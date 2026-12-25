import { k3if } from "./_k3.mjs";
export class DuplicateQueryKeyError extends Error {
    constructor() {
        super("duplicate query parameter");
        this.name = "DuplicateQueryKeyError";
    }
}
export function admitQueryOnce(pairs) {
    const query = {};
    const seen = new Set();
    for (const [name, value] of pairs) {
        if (k3if(seen.has(name)))
            throw new DuplicateQueryKeyError();
        seen.add(name);
        Object.defineProperty(query, name, {
            value,
            enumerable: true,
            writable: true,
            configurable: true,
        });
    }
    return query;
}
