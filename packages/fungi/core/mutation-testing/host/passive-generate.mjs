// Automatic, lexical mutation catalogue for standalone .fungi modules.
// Comments, strings and contracts are never mutation sites.
export const PASSIVE_CLASSES = Object.freeze([
  "GUARD_DROP_OR_WIDEN",
  "BOUNDARY_OFF_BY_ONE",
  "DENY_OVER_UNKNOWN_DOMINANCE",
  "OUT_OF_DOMAIN_AND_WIRE_MINUS_128",
  "CANCEL_WORKER_WITHHOLDING",
  "AND_TO_OR_SWAP",
]);

const K3_PAIRS = [
  ["k3MemAnd", "k3MemOr"],
  ["k3And", "k3Or"],
  ["k3AND", "k3OR"],
];

// Mask non-code characters while preserving offsets.
export function maskFungi(source) {
  const out = source.split("");
  const hide = (a, b) => {
    for (let k = a; k < b; k++) if (out[k] !== "\n" && out[k] !== "\r") out[k] = " ";
  };
  for (let i = 0; i < source.length;) {
    const start = i;
    if (source.startsWith("//", i)) {
      while (i < source.length && source[i] !== "\n") i++;
      hide(start, i);
    } else if (source.startsWith("/*", i)) {
      let depth = 1;
      i += 2;
      while (i < source.length && depth > 0) {
        if (source.startsWith("/*", i)) { depth++; i += 2; }
        else if (source.startsWith("*/", i)) { depth--; i += 2; }
        else i++;
      }
      hide(start, i);
    } else if (source[i] === '"' || source[i] === "'") {
      const quote = source[i++];
      while (i < source.length) {
        if (source[i] === "\\") { i = Math.min(source.length, i + 2); continue; }
        if (source[i++] === quote) break;
      }
      hide(start, i);
    } else i++;
  }
  let masked = out.join("");
  // Hide contract blocks, including their nested braces.
  const contracts = /\bcontract\s*\{/g;
  let m;
  while ((m = contracts.exec(masked)) !== null) {
    let depth = 0;
    let end = m.index + m[0].length - 1;
    for (; end < masked.length; end++) {
      if (masked[end] === "{") depth++;
      if (masked[end] === "}") depth--;
      if (depth === 0) { end++; break; }
    }
    hide(m.index, end);
    masked = out.join("");
    contracts.lastIndex = end;
  }
  return masked;
}

function count(text, part) {
  let n = 0;
  for (let i = text.indexOf(part); i !== -1; i = text.indexOf(part, i + 1)) n++;
  return n;
}

export function generateMutants(source, { limit = 12 } = {}) {
  if (typeof source !== "string") throw new Error("source must be text");
  if (!Number.isInteger(limit) || limit < 1 || limit > 128) throw new Error("generation limit must be an integer from 1 to 128");
  const masked = maskFungi(source);
  const flows = [...masked.matchAll(/\b(?:pure\s+|secure\s+)?flow\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)]
    .map(m => ({ name: m[1], start: m.index }));
  const buckets = new Map(PASSIVE_CLASSES.map(c => [c, []]));
  const seen = new Set();

  function add(faultClass, start, end, replacement) {
    const flow = flows.filter(f => f.start <= start).at(-1);
    if (!flow) return;
    // Expand to a unique surrounding span so repeated guards remain addressable.
    let a = start;
    let b = end;
    while (a === b || count(source, source.slice(a, b)) !== 1) {
      const before = a;
      const after = b;
      if (a > 0) {
        const prev = source.lastIndexOf("\n", a - 2);
        a = prev < 0 ? 0 : prev + 1;
      }
      if ((a === b || count(source, source.slice(a, b)) !== 1) && b < source.length) {
        const next = source.indexOf("\n", b + 1);
        b = next < 0 ? source.length : next + 1;
      }
      if (a === before && b === after) return;
    }
    const find = source.slice(a, b);
    const replace = source.slice(a, start) + replacement + source.slice(end, b);
    if (find === replace || find.length > 8192 || replace.length > 8192) return;
    const key = JSON.stringify([start, end, replacement]);
    if (seen.has(key)) return;
    seen.add(key);
    buckets.get(faultClass).push({
      claim: flow.name,
      faultClass,
      kind: "behavioral",
      find,
      replace,
      line: source.slice(0, start).split("\n").length,
      start,
      end,
      replacement,
    });
  }

  const guards = /\bif\s+([^{}\n]+?)\s*\{\s*return\s+(-?\d+)\s*\}/g;
  for (const g of masked.matchAll(guards)) {
    const start = g.index;
    const end = start + g[0].length;
    const condition = g[1].trim();
    const returned = g[2];
    const valueEnd = start + g[0].lastIndexOf(returned) + returned.length;
    const valueStart = valueEnd - returned.length;

    // Drop the guard entirely, or widen the admitted domain by suppressing its refusal.
    add("GUARD_DROP_OR_WIDEN", start, end, "");
    if (returned === "-1" || returned === "0") {
      const conditionStart = start + g[0].indexOf(g[1], 2);
      const literal = /^(.+?)\s*(<|<=|>|>=)\s*(-?\d+)$/.exec(condition);
      let widened = "(" + condition + ") && false";
      if (literal) {
        const n = Number(literal[3]);
        const next = literal[2].startsWith("<") ? n - 2 : n + 2;
        if (Number.isInteger(next) && next >= -2147483648 && next <= 2147483647) {
          widened = literal[1] + " " + literal[2] + " " + next;
        }
      } else {
        const variable = /^(.+?)\s*(<|<=|>|>=)\s*([A-Za-z_][A-Za-z0-9_]*)$/.exec(condition);
        if (variable) widened = variable[1] + " " + variable[2] + " " + variable[3] + (variable[2].startsWith("<") ? " - 2" : " + 2");
      }
      add("GUARD_DROP_OR_WIDEN", conditionStart, conditionStart + g[1].length, widened);
    }

    if ((condition.includes("== -1") || condition.includes("!= 1")) && returned === "-1") {
      add("DENY_OVER_UNKNOWN_DOMINANCE", valueStart, valueEnd, "0");
    }
    if (/cancel|worker/i.test(condition) && (returned === "-1" || returned === "0")) {
      add("CANCEL_WORKER_WITHHOLDING", valueStart, valueEnd, "1");
    }
    if (returned === "-1" || returned === "0") {
      const lower = /^([A-Za-z_][A-Za-z0-9_]*)\s*(<|<=)\s*(-?\d+)$/.exec(condition);
      const upper = /^([A-Za-z_][A-Za-z0-9_]*)\s*(>|>=)\s*(-?\d+)$/.exec(condition);
      if (lower) {
        const variable = lower[1];
        const conditionStart = start + g[0].indexOf(g[1], 2);
        add("OUT_OF_DOMAIN_AND_WIRE_MINUS_128", conditionStart, conditionStart + g[1].length,
          "(" + condition + ") && " + variable + " != -128");
      } else if (upper) {
        const variable = upper[1];
        const conditionStart = start + g[0].indexOf(g[1], 2);
        const n = Number(upper[3]);
        if (n < 2147483647) {
          add("OUT_OF_DOMAIN_AND_WIRE_MINUS_128", conditionStart, conditionStart + g[1].length,
            "(" + condition + ") && " + variable + " != " + (n + 1));
        }
      }
      const exact = /^([A-Za-z_][A-Za-z0-9_]*)\s*(==|!=)\s*(-?\d+)$/.exec(condition);
      if (exact && exact[3] === "-128") {
        add("OUT_OF_DOMAIN_AND_WIRE_MINUS_128", valueStart, valueEnd, "1");
      }
    }
  }

  // Limit operator mutations to flow bodies, excluding declarations and signatures.
  const bodyRanges = [];
  for (let f = 0; f < flows.length; f++) {
    const limitEnd = f + 1 < flows.length ? flows[f + 1].start : masked.length;
    const open = masked.indexOf("{", flows[f].start);
    if (open < 0 || open >= limitEnd) continue;
    let depth = 0;
    for (let i = open; i < limitEnd; i++) {
      if (masked[i] === "{") depth++;
      if (masked[i] === "}") depth--;
      if (depth === 0) { bodyRanges.push([open, i + 1]); break; }
    }
  }
  const inBody = i => bodyRanges.some(([a, b]) => i >= a && i < b);

  for (const op of masked.matchAll(/<=|>=|==|!=|&&|\|\||=>|->|<|>/g)) {
    const i = op.index;
    if (!inBody(i)) continue;
    const value = op[0];
    const boundary = { "<": "<=", "<=": "<", ">": ">=", ">=": ">" };
    if (Object.hasOwn(boundary, value)) {
      add("BOUNDARY_OFF_BY_ONE", i, i + value.length, boundary[value]);
    }
    if (value === "&&") add("AND_TO_OR_SWAP", i, i + 2, "||");
  }
  for (const [andName, orName] of K3_PAIRS) {
    for (const call of masked.matchAll(new RegExp("\\b" + andName + "\\s*\\(", "g"))) {
      if (!inBody(call.index)) continue;
      add("AND_TO_OR_SWAP", call.index, call.index + andName.length, orName);
    }
  }

  // Round-robin across classes keeps a bounded default run diverse.
  const selected = [];
  for (let round = 0; selected.length < limit; round++) {
    let any = false;
    for (const faultClass of PASSIVE_CLASSES) {
      const item = buckets.get(faultClass)[round];
      if (!item) continue;
      any = true;
      selected.push({ id: "auto-" + (selected.length + 1), ...item });
      if (selected.length === limit) break;
    }
    if (!any) break;
  }
  return selected;
}
