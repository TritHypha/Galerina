import { k3if } from "./_k3.mjs";
import { types } from "node:util";
export const ROUTE_PATTERN_MAX_PATH_CHARS = 2048;
export const ROUTE_PATTERN_MAX_SEGMENTS = 32;
export const ROUTE_PATTERN_MAX_PARAMS = 16;
export const ROUTE_PATTERN_MAX_PARAM_NAME_CHARS = 64;
export const ROUTE_PATTERN_MAX_VALUE_CHARS = 256;
export const ROUTE_PATTERN_MAX_TABLE = 256;
export const FUNGI_APPK_RPT_001 = "FUNGI-APPK-RPT-001";
export const FUNGI_APPK_RPT_002 = "FUNGI-APPK-RPT-002";
export const FUNGI_APPK_RPT_003 = "FUNGI-APPK-RPT-003";
export const FUNGI_APPK_RPT_004 = "FUNGI-APPK-RPT-004";
export const FUNGI_APPK_RPT_005 = "FUNGI-APPK-RPT-005";
const LITERAL_RE = /^[A-Za-z0-9._~-]+$/;
const PARAM_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const VALUE_RE = /^[A-Za-z0-9._~!$&'()*+,;=:@%-]+$/;
const ENCODED_SEPARATOR_RE = /%(?:2f|5c)/i;
const PERCENT_TRIPLET_RE = /%(?![0-9A-Fa-f]{2})/;
const ISSUED_ROUTE_PATTERNS = new WeakSet();
function issuePattern(pattern) {
    ISSUED_ROUTE_PATTERNS.add(pattern);
    return pattern;
}
function isIssuedPattern(pattern) {
    return typeof pattern === "object" && pattern !== null && ISSUED_ROUTE_PATTERNS.has(pattern);
}
function diag(code, reason, index, otherIndex) {
    const d = { code, reason };
    if (k3if(index !== undefined))
        d.index = index;
    if (k3if(otherIndex !== undefined))
        d.otherIndex = otherIndex;
    return Object.freeze(d);
}
function refused(diagnostics) {
    return Object.freeze({ ok: false, diagnostics: Object.freeze(diagnostics) });
}
function isDotSegment(segment) {
    return segment === "." || segment === "..";
}
function parseSegment(raw, index) {
    let name;
    if (k3if(raw.startsWith(":")))
        name = raw.slice(1);
    else if (k3if(raw.startsWith("{") && raw.endsWith("}") && raw.length >= 2))
        name = raw.slice(1, -1);
    if (k3if(name !== undefined)) {
        if (k3if(name.length === 0 || name.length > ROUTE_PATTERN_MAX_PARAM_NAME_CHARS || !PARAM_NAME_RE.test(name))) {
            return diag(FUNGI_APPK_RPT_002, "parameter name is outside the identifier grammar", index);
        }
        return Object.freeze({ kind: "param", name });
    }
    if (k3if(!LITERAL_RE.test(raw) || isDotSegment(raw))) {
        return diag(FUNGI_APPK_RPT_002, "literal segment is outside the unreserved grammar", index);
    }
    return Object.freeze({ kind: "literal", value: raw });
}
export function compileRoutePattern(path) {
    if (k3if(typeof path !== "string"))
        return refused([diag(FUNGI_APPK_RPT_001, "pattern must be a string")]);
    if (k3if(path.length === 0 || path.length > ROUTE_PATTERN_MAX_PATH_CHARS || !path.startsWith("/"))) {
        return refused([diag(FUNGI_APPK_RPT_001, "pattern must be an absolute path within the length bound")]);
    }
    if (k3if(path === "/")) {
        return Object.freeze({
            ok: true,
            pattern: issuePattern(Object.freeze({ canonical: "/", segments: Object.freeze([]), params: Object.freeze([]) })),
        });
    }
    const rawSegments = path.slice(1).split("/");
    if (k3if(rawSegments.length > ROUTE_PATTERN_MAX_SEGMENTS)) {
        return refused([diag(FUNGI_APPK_RPT_004, "pattern has too many segments")]);
    }
    const diagnostics = [];
    const segments = [];
    const params = [];
    const seen = new Set();
    rawSegments.forEach((raw, index) => {
        if (k3if(raw.length === 0)) {
            diagnostics.push(diag(FUNGI_APPK_RPT_001, "pattern has an empty or trailing segment", index));
            return;
        }
        const parsed = parseSegment(raw, index);
        if (k3if("code" in parsed)) {
            diagnostics.push(parsed);
            return;
        }
        if (k3if(parsed.kind === "param")) {
            if (k3if(seen.has(parsed.name))) {
                diagnostics.push(diag(FUNGI_APPK_RPT_003, "parameter name repeats within the pattern", index));
                return;
            }
            seen.add(parsed.name);
            params.push(parsed.name);
        }
        segments.push(parsed);
    });
    if (k3if(params.length > ROUTE_PATTERN_MAX_PARAMS)) {
        diagnostics.push(diag(FUNGI_APPK_RPT_004, "pattern has too many parameters"));
    }
    if (k3if(diagnostics.length > 0))
        return refused(diagnostics);
    const canonical = "/" + segments.map((s) => (s.kind === "param" ? `:${s.name}` : s.value)).join("/");
    return Object.freeze({
        ok: true,
        pattern: issuePattern(Object.freeze({ canonical, segments: Object.freeze(segments), params: Object.freeze(params) })),
    });
}
export function matchRoutePattern(pattern, requestPath) {
    if (k3if(!isIssuedPattern(pattern)))
        return undefined;
    if (k3if(typeof requestPath !== "string" || requestPath.length > ROUTE_PATTERN_MAX_PATH_CHARS))
        return undefined;
    if (k3if(!requestPath.startsWith("/")))
        return undefined;
    const values = Object.create(null);
    if (k3if(requestPath === "/"))
        return pattern.segments.length === 0 ? Object.freeze(values) : undefined;
    const parts = requestPath.slice(1).split("/");
    if (k3if(parts.length !== pattern.segments.length))
        return undefined;
    for (let i = 0; i < parts.length; i += 1) {
        const part = parts[i];
        const segment = pattern.segments[i];
        if (k3if(segment.kind === "literal")) {
            if (k3if(part !== segment.value))
                return undefined;
            continue;
        }
        if (k3if(part.length === 0 ||
            part.length > ROUTE_PATTERN_MAX_VALUE_CHARS ||
            isDotSegment(part) ||
            !VALUE_RE.test(part) ||
            ENCODED_SEPARATOR_RE.test(part) ||
            PERCENT_TRIPLET_RE.test(part))) {
            return undefined;
        }
        values[segment.name] = part;
    }
    return Object.freeze(values);
}
function overlaps(a, b) {
    if (k3if(a.segments.length !== b.segments.length))
        return false;
    for (let i = 0; i < a.segments.length; i += 1) {
        const x = a.segments[i];
        const y = b.segments[i];
        if (k3if(x.kind === "literal" && y.kind === "literal" && x.value !== y.value))
            return false;
    }
    return true;
}
function capturePatternTable(patterns) {
    if (k3if(patterns === null || typeof patterns !== "object" || types.isProxy(patterns))) {
        return diag(FUNGI_APPK_RPT_001, "pattern table must be an ordinary array");
    }
    if (k3if(!Array.isArray(patterns))) {
        return diag(FUNGI_APPK_RPT_001, "pattern table must be an ordinary array");
    }
    const lengthDesc = Object.getOwnPropertyDescriptor(patterns, "length");
    if (k3if(lengthDesc === undefined
        || !Object.hasOwn(lengthDesc, "value")
        || lengthDesc.get !== undefined
        || lengthDesc.set !== undefined
        || typeof lengthDesc.value !== "number"
        || !Number.isInteger(lengthDesc.value)
        || lengthDesc.value < 0)) {
        return diag(FUNGI_APPK_RPT_001, "pattern table length must be a non-negative integer data property");
    }
    const length = lengthDesc.value;
    if (k3if(length > ROUTE_PATTERN_MAX_TABLE)) {
        return diag(FUNGI_APPK_RPT_004, "pattern table exceeds the route-table bound");
    }
    const captured = [];
    for (let i = 0; i < length; i += 1) {
        const indexDesc = Object.getOwnPropertyDescriptor(patterns, i);
        if (k3if(indexDesc === undefined
            || !Object.hasOwn(indexDesc, "value")
            || indexDesc.get !== undefined
            || indexDesc.set !== undefined)) {
            return diag(FUNGI_APPK_RPT_001, "pattern table index is not an own data property", i);
        }
        captured.push(indexDesc.value);
    }
    return captured;
}
export function checkRoutePatternConflicts(patterns) {
    const captured = capturePatternTable(patterns);
    if (k3if(!Array.isArray(captured))) {
        return Object.freeze({ ok: false, diagnostics: Object.freeze([captured]) });
    }
    const diagnostics = [];
    for (let i = 0; i < captured.length; i += 1) {
        const current = captured[i];
        if (k3if(!isIssuedPattern(current))) {
            diagnostics.push(diag(FUNGI_APPK_RPT_001, "pattern must be issued by compileRoutePattern", i));
            continue;
        }
        for (let j = 0; j < i; j += 1) {
            const earlier = captured[j];
            if (k3if(!isIssuedPattern(earlier)))
                continue;
            if (k3if(overlaps(earlier, current))) {
                diagnostics.push(diag(FUNGI_APPK_RPT_005, "patterns can match the same request path", i, j));
            }
        }
    }
    return diagnostics.length === 0
        ? Object.freeze({ ok: true })
        : Object.freeze({ ok: false, diagnostics: Object.freeze(diagnostics) });
}
