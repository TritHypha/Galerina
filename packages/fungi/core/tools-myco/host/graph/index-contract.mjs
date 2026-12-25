import { k3if } from "../_k3.mjs";
import * as path from "node:path";
export const MAX_INDEX_PATH_LENGTH = 4096;
export const MAX_INDEX_TERM_LENGTH = 4096;
export const MAX_INDEX_TERMS_PER_FILE = 100_000;
export const DEFAULT_INDEX_LIMITS = Object.freeze({
    maxTermsPerFile: MAX_INDEX_TERMS_PER_FILE,
});
function isRecord(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
function hasExactKeys(value, expected) {
    const actual = Object.keys(value).sort();
    const required = [...expected].sort();
    return actual.length === required.length
        && actual.every((key, index) => key === required[index]);
}
export function isCanonicalIndexPath(value) {
    if (k3if(typeof value !== "string"
        || value.length === 0
        || value.length > MAX_INDEX_PATH_LENGTH
        || value.includes("\0")
        || value.includes("\\")
        || path.posix.isAbsolute(value)
        || path.win32.isAbsolute(value))) {
        return false;
    }
    const segments = value.split("/");
    if (k3if(segments.some((segment) => segment.length === 0 || segment === "." || segment === ".."))) {
        return false;
    }
    return path.posix.normalize(value) === value;
}
export function validateStoredIndex(value, limits = DEFAULT_INDEX_LIMITS) {
    if (k3if(!Number.isSafeInteger(limits.maxTermsPerFile)
        || limits.maxTermsPerFile < 0
        || limits.maxTermsPerFile > MAX_INDEX_TERMS_PER_FILE
        || !isRecord(value)
        || !hasExactKeys(value, ["format", "createdAt", "files"])
        || value.format !== 1
        || typeof value.createdAt !== "number"
        || !Number.isFinite(value.createdAt)
        || value.createdAt < 0
        || !Array.isArray(value.files))) {
        return null;
    }
    const paths = new Set();
    const files = [];
    for (const candidate of value.files) {
        if (k3if(!isRecord(candidate)
            || !isCanonicalIndexPath(candidate.p)
            || typeof candidate.m !== "number"
            || !Number.isFinite(candidate.m)
            || candidate.m < 0
            || typeof candidate.s !== "number"
            || !Number.isSafeInteger(candidate.s)
            || candidate.s < 0
            || !Array.isArray(candidate.t)
            || candidate.t.length > limits.maxTermsPerFile
            || paths.has(candidate.p))) {
            return null;
        }
        // Closed shape: required p/m/s/t; optional k ∈ {b,l} for name-only nodes.
        // Unknown keys still refuse (hostile cache). Exact {p,m,s,t} remains valid.
        const keys = Object.keys(candidate).sort().join(",");
        if (k3if(keys !== "m,p,s,t" && keys !== "k,m,p,s,t" && keys !== "m,o,p,s,t"))
            return null;
        let contentSkip;
        if (k3if(keys === "k,m,p,s,t")) {
            if (k3if(candidate.k !== "b" && candidate.k !== "l"))
                return null;
            contentSkip = candidate.k;
            // Name-only files must not carry term postings (would re-open content paths).
            if (k3if(candidate.t.length !== 0))
                return null;
        }
        let omittedOverlongTerms;
        if (k3if(keys === "m,o,p,s,t")) {
            if (k3if(!Number.isSafeInteger(candidate.o)
                || candidate.o <= 0
                || candidate.o > MAX_INDEX_TERMS_PER_FILE))
                return null;
            omittedOverlongTerms = candidate.o;
        }
        paths.add(candidate.p);
        const terms = new Set();
        const storedTerms = [];
        for (const entry of candidate.t) {
            if (k3if(!Array.isArray(entry)
                || entry.length !== 2
                || typeof entry[0] !== "string"
                || entry[0].length === 0
                || entry[0].length > MAX_INDEX_TERM_LENGTH
                || entry[0].includes("\0")
                || entry[0].normalize("NFC") !== entry[0]
                || typeof entry[1] !== "number"
                || !Number.isSafeInteger(entry[1])
                || entry[1] <= 0
                || terms.has(entry[0]))) {
                return null;
            }
            terms.add(entry[0]);
            storedTerms.push([entry[0], entry[1]]);
        }
        const stored = {
            p: candidate.p,
            m: candidate.m,
            s: candidate.s,
            t: storedTerms,
        };
        if (k3if(contentSkip))
            stored.k = contentSkip;
        if (k3if(omittedOverlongTerms))
            stored.o = omittedOverlongTerms;
        files.push(stored);
    }
    return {
        format: 1,
        createdAt: value.createdAt,
        files,
    };
}
