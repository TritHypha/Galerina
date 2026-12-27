// branch-exit-lowering.mjs - Slice 11: verify branch exits in .fungi source and in GIR, WAT and WASM.
// Bounded to pure flows over Int, Bool, Verdict and Result<Int,String>.
// K3: +1 verified, 0 UNKNOWN, -1 DENY. A verification result grants no effect authority.
import crypto from "node:crypto";
import { isProxy } from "node:util/types";
import { lex } from "./lexer.mjs";
import { parseProgram } from "./parser.mjs";
import { emitVerifiedUnoptimizedGIR, computeGIRHash } from "./gir.mjs";
import { upgradeGirV1ToV2 } from "./gir-v2.mjs";
import { loadBranchExitPolicy } from "./termination-branch-proof.mjs";

export const BRANCH_EXIT_SCHEMA = "galerina.core-compiler.branch-exit-lowering.v1";

class Stop {
  constructor(verdict, reason) {
    this.verdict = verdict;
    this.reason = reason;
  }
}
function deny(reason) { throw new Stop(-1, reason); }
function unknown(reason) { throw new Stop(0, reason); }
function sha(bytes) { return crypto.createHash("sha256").update(bytes).digest("hex"); }
function kids(n) { return n && Array.isArray(n.children) ? n.children : []; }
function isObj(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }

function policy() {
  const ex = loadBranchExitPolicy();
  if (!ex) deny("policy_integrity");
  return (name, ...args) => {
    const fn = ex[name];
    if (typeof fn !== "function") deny("policy_export_missing");
    const out = fn(...args);
    if (out !== -1 && out !== 0 && out !== 1) deny("policy_invalid_k3");
    return out;
  };
}
function requireK3(v, reason) {
  if (v === 1) return;
  if (v === 0) unknown(reason);
  deny(reason);
}
function meet(a, b) {
  if ((a !== -1 && a !== 0 && a !== 1) || (b !== -1 && b !== 0 && b !== 1)) return -1;
  if (a === -1 || b === -1) return -1;
  if (a === 0 || b === 0) return 0;
  return 1;
}
function failure(e) {
  if (e instanceof Stop) return { verdict: e.verdict, reason: e.reason };
  return { verdict: -1, reason: "malformed_input" };
}
function receipt(verdict, reason, extra = {}) {
  return Object.freeze({
    schema: BRANCH_EXIT_SCHEMA,
    verdict,
    admit: verdict === 1,
    enforcementVerdict: verdict === 1 ? 1 : -1,
    reason,
    ...extra,
  });
}

// Capture inert JSON-like data once. Compiler GIR metadata contains JSON nulls,
// which are retained only as metadata and never admitted as source values.
function snapshot(root) {
  let count = 0;
  const active = [];
  function visit(v, depth) {
    count += 1;
    if (count > 30000 || depth > 80) deny("evidence_limit");
    if (v === null || typeof v === "string" || typeof v === "boolean") return v;
    if (typeof v === "number") {
      if (!Number.isFinite(v)) deny("nonfinite_evidence");
      return v;
    }
    if (typeof v !== "object" || isProxy(v)) deny("invalid_evidence");
    if (active.includes(v)) deny("cyclic_evidence");
    active.push(v);
    let out;
    if (Array.isArray(v)) {
      if (Object.getPrototypeOf(v) !== Array.prototype) deny("invalid_array");
      out = [];
      const len = Object.getOwnPropertyDescriptor(v, "length").value;
      if (Reflect.ownKeys(v).length !== len + 1) deny("invalid_array");
      for (let i = 0; i < len; i += 1) {
        const d = Object.getOwnPropertyDescriptor(v, String(i));
        if (!d || !("value" in d) || !d.enumerable) deny("invalid_array");
        out.push(visit(d.value, depth + 1));
      }
    } else {
      const proto = Object.getPrototypeOf(v);
      if (proto !== Object.prototype && proto !== null) deny("invalid_object");
      out = {};
      for (const k of Reflect.ownKeys(v)) {
        if (typeof k !== "string" || k === "__proto__" || k === "constructor" || k === "prototype") deny("invalid_key");
        const d = Object.getOwnPropertyDescriptor(v, k);
        if (!d || !("value" in d) || !d.enumerable) deny("accessor_evidence");
        out[k] = visit(d.value, depth + 1);
      }
    }
    active.pop();
    return out;
  }
  return visit(root, 0);
}
function canonical(v) {
  if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]";
  if (isObj(v)) return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canonical(v[k])).join(",") + "}";
  return JSON.stringify(v);
}
function same(a, b) { return canonical(a) === canonical(b); }

function isDigit(c) { return c >= 48 && c <= 57; }
function decimal(s) {
  if (typeof s !== "string" || s.length === 0 || s.length > 11) return undefined;
  let i = s[0] === "-" ? 1 : 0;
  if (i === s.length) return undefined;
  if (s.length - i > 1 && s[i] === "0") return undefined;
  for (let j = i; j < s.length; j += 1) if (!isDigit(s.charCodeAt(j))) return undefined;
  const n = Number(s);
  if (!Number.isInteger(n) || n < -2147483648 || n > 2147483647) return undefined;
  return n === 0 ? 0 : n;
}
function ident(s) {
  if (typeof s !== "string" || s.length === 0 || s.length > 128) return false;
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    const alpha = (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
    if (!alpha && !(i > 0 && isDigit(c))) return false;
  }
  return s !== "__proto__" && s !== "constructor" && s !== "prototype";
}

const C = (v) => ({ e: "const", v });
const OP = (op, ...args) => ({ e: "op", op, args });
const CMP = Object.freeze({
  "==": "i32.eq", "!=": "i32.ne", "<": "i32.lt_s", "<=": "i32.le_s", ">": "i32.gt_s", ">=": "i32.ge_s",
});

function scanSource(source, p) {
  const lx = lex(source, "branch-exit.fungi");
  if ((lx.diagnostics ?? []).some((d) => d.severity === "error")) deny("source_lex_error");
  const tokens = (lx.tokens ?? []).filter((t) => !["whitespace", "newline", "comment", "docComment", "govComment", "genComment", "eof"].includes(t.kind));
  let forbidden = 0;
  let previous = "";
  for (const t of tokens) {
    const text = typeof t.value === "string" ? t.value : "";
    if (t.kind !== "string" && t.kind !== "char") {
      const lower = text.toLowerCase();
      if (["elseif", "elif", "try", "catch", "throw", "null", "nan", "undefined", "default"].includes(lower)) forbidden += 1;
      if (previous === "else" && text === "if") forbidden += 1;
      if (lower.startsWith("cached")) forbidden += 1;
      previous = text;
    } else {
      previous = "";
    }
  }
  requireK3(p("beForbiddenK3", forbidden), "source_forbidden_construct"); // gate-source-forbidden
}

function binding(decl) {
  if (!decl || typeof decl.value !== "string") deny("source_binding");
  const parts = decl.value.split(":");
  if (parts.length !== 2) unknown("source_binding_type_missing");
  const name = parts[0].trim();
  const type = parts[1].trim();
  if (!ident(name)) deny("source_binding_name");
  if (!["Int", "Bool", "Verdict"].includes(type)) unknown("source_unsupported_type");
  return { name, type };
}

const isNamedArgument = node => node?.kind === "identifier" && kids(node).length > 0;

function bindBranchArguments(args, params) {
  if (args.length !== params.length) deny("source_call_arity");
  const names = params.map(p => p.name);
  if (names.some((name, i) => !name || names.indexOf(name) !== i)) deny("source_call_parameters");
  const bound = params.map(() => undefined);
  let named = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    let index = i;
    let value = arg;
    if (isNamedArgument(arg)) {
      named = true;
      if (kids(arg).length !== 1 || !kids(arg)[0]) deny("source_call_named_argument");
      index = names.indexOf(arg.value);
      if (index < 0) deny("source_call_unknown_argument");
      value = kids(arg)[0];
    } else if (named) {
      deny("source_call_positional_after_named");
    }
    if (!value || bound[index] !== undefined) deny("source_call_duplicate_argument");
    bound[index] = value;
  }
  if (bound.some(value => value === undefined)) deny("source_call_arity");
  return bound;
}

// The WASM backend accepts positional arguments. Give it an equivalent positional program,
// while keeping every proof and source hash tied to the original source.
function positionalBranchSource(source, analysis, p) {
  const calls = [];
  const stack = [];
  for (const f of kids(analysis.parsed.ast)) {
    for (const c of kids(f)) if (c?.kind === "block") stack.push(c);
  }
  const seen = new WeakSet();
  while (stack.length > 0) {
    const n = stack.pop();
    if (!n || typeof n !== "object" || seen.has(n)) continue;
    seen.add(n);
    if (n.kind === "callExpr" && kids(n).some(isNamedArgument)) calls.push(n);
    for (const c of kids(n)) stack.push(c);
  }
  if (calls.length === 0) return source;

  const lx = lex(source, "branch-exit.fungi");
  if ((lx.diagnostics ?? []).some(d => d.severity === "error")) deny("source_lex_error");
  const tokens = (lx.tokens ?? []).filter(t => !["whitespace", "newline", "comment", "docComment", "govComment", "genComment", "eof"].includes(t.kind));
  const declarations = kids(analysis.parsed.ast);
  const rewrites = [];
  for (const call of calls) {
    if (call.callStyle !== undefined) unknown("source_unsupported_call");
    const declaration = declarations.filter(f => f.value === call.value);
    if (declaration.length !== 1) deny("source_call_named_argument");
    const params = kids(declaration[0]).filter(c => c.kind === "paramDecl").map(binding);
    const args = kids(call);
    const bound = bindBranchArguments(args, params);
    const at = tokens.findIndex(t => t.start === call.location?.offset);
    if (at < 0 || tokens[at].value !== call.value || tokens[at + 1]?.value !== "(") deny("source_call_rewrite");
    const open = tokens[at + 1];
    const segments = [];
    let segmentStart = at + 2;
    const delimiters = [];
    let close = undefined;
    for (let i = at + 2; i < tokens.length; i++) {
      const t = tokens[i];
      const symbol = t.kind === "symbol" || t.kind === "operator";
      if (symbol && t.value === ")" && delimiters.length === 0) {
        close = t;
        if (segmentStart < i) segments.push([segmentStart, i]);
        break;
      }
      if (symbol && [ "(", "[", "{" ].includes(t.value)) delimiters.push(t.value);
      else if (symbol && [ ")", "]", "}" ].includes(t.value)) {
        const previous = delimiters.pop();
        const expected = t.value === ")" ? "(" : t.value === "]" ? "[" : "{";
        if (previous !== expected) deny("source_call_rewrite");
      } else if (symbol && t.value === "," && delimiters.length === 0) {
        if (segmentStart === i) deny("source_call_rewrite");
        segments.push([segmentStart, i]);
        segmentStart = i + 1;
      }
    }
    if (!close || segments.length !== args.length) deny("source_call_rewrite");
    const values = bound.map(value => {
      const i = args.findIndex(arg => isNamedArgument(arg) ? kids(arg)[0] === value : arg === value);
      if (i < 0) deny("source_call_rewrite");
      const [first, end] = segments[i];
      let start = tokens[first].start;
      if (isNamedArgument(args[i])) {
        if (end - first < 3 || tokens[first].value !== args[i].value || tokens[first + 1].value !== ":") deny("source_call_rewrite");
        start = tokens[first + 1].end;
      }
      return { start, end: tokens[end - 1].end };
    });
    rewrites.push({ start: open.end, end: close.start, values });
  }
  rewrites.sort((a, b) => a.start - b.start);

  function render(start, end, depth = 0) {
    if (depth > 64) unknown("source_depth_limit");
    let out = "";
    let cursor = start;
    for (const rewrite of rewrites) {
      if (rewrite.start < cursor || rewrite.end > end) continue;
      out += source.slice(cursor, rewrite.start);
      out += rewrite.values.map(v => "\n" + render(v.start, v.end, depth + 1) + "\n").join(",");
      cursor = rewrite.end;
    }
    return out + source.slice(cursor, end);
  }
  const normalized = render(0, source.length);
  const checked = analyzeSource(normalized, p);
  if (!same(checked.flows, analysis.flows) || !same(checked.strings, analysis.strings)) deny("source_call_rewrite");
  return normalized;
}

function analyzeSource(source, p) {
  if (source === undefined) unknown("source_missing");
  if (typeof source !== "string" || source.length === 0) deny("source_invalid");
  if (Buffer.byteLength(source, "utf8") > 65536) deny("source_limit");
  if (source.includes("\r") || source.charCodeAt(0) === 0xfeff || Buffer.from(source, "utf8").toString("utf8") !== source) deny("source_encoding");
  scanSource(source, p);
  const parsed = parseProgram(source, "branch-exit.fungi", { requireVersionHeader: true });
  if ((parsed.diagnostics ?? []).some((d) => d.severity === "error")) deny("source_parse_error");
  const nodes = kids(parsed.ast);
  if (nodes.length === 0) deny("source_no_flows");
  const signatures = [];
  for (const n of nodes) {
    if (n.kind !== "pureFlowDecl") unknown("source_unsupported_declaration");
    if (!ident(n.value) || signatures.some((s) => s.name === n.value)) deny("source_flow_name");
    const ch = kids(n);
    for (const c of ch) {
      if (!["paramDecl", "typeRef", "contractDecl", "block"].includes(c.kind)) unknown("source_unsupported_flow_member");
    }
    const params = ch.filter((c) => c.kind === "paramDecl").map(binding);
    const returns = ch.filter((c) => c.kind === "typeRef");
    const bodies = ch.filter((c) => c.kind === "block");
    if (returns.length !== 1 || bodies.length !== 1) deny("source_flow_shape");
    const returnType = returns[0].value;
    if (!["Int", "Bool", "Result<Int,String>"].includes(returnType)) unknown("source_unsupported_return_type");
    signatures.push({ name: n.value, params, returnType, body: bodies[0] });
  }

  const strings = [];
  const flows = [];
  for (const sig of signatures) {
    const ctx = { sig, locals: 0, calls: [], depth: 0 };
    const scope = [];
    for (const param of sig.params) {
      if (scope.some((s) => s.name === param.name)) deny("source_duplicate_binding");
      scope.push({ ...param, index: ctx.locals++ });
    }

    function enter() {
      ctx.depth += 1;
      if (ctx.depth > 64) deny("source_depth_limit");
    }
    function lookup(name, sc) {
      for (let i = sc.length - 1; i >= 0; i -= 1) if (sc[i].name === name) return sc[i];
      return deny("source_unbound_identifier");
    }
    function expect(x, type) {
      if (x.type !== type) deny("source_type_mismatch");
      return x.node;
    }
    function expr(n, sc) {
      if (!n || typeof n !== "object") deny("source_expression_missing");
      enter();
      try {
        const ch = kids(n);
        if (n.kind === "numberLiteral") {
          const v = decimal(String(n.value));
          if (v === undefined) unknown("source_unsupported_number");
          return { node: C(v), type: "Int" };
        }
        if (n.kind === "boolLiteral") {
          if (n.value !== "true" && n.value !== "false" && n.value !== true && n.value !== false) deny("source_boolean");
          return { node: C(n.value === "true" || n.value === true ? 1 : 0), type: "Bool" };
        }
        if (n.kind === "identifier") {
          if (ch.length > 0) deny("source_unexpected_labeled_value");
          const s = lookup(n.value, sc);
          return { node: { e: "get", i: s.index }, type: s.type };
        }
        if (n.kind === "unaryExpr" && ch.length === 1) {
          const a = expr(ch[0], sc);
          if (n.value === "-") {
            const v = expect(a, "Int");
            if (v.e !== "const") unknown("source_unsupported_arithmetic");
            const neg = -v.v;
            if (neg < -2147483648 || neg > 2147483647) deny("source_integer_range");
            return { node: C(neg === 0 ? 0 : neg), type: "Int" };
          }
          if (n.value === "!") return { node: OP("i32.eqz", expect(a, "Bool")), type: "Bool" };
          return unknown("source_unsupported_unary");
        }
        if (n.kind === "binaryExpr" && ch.length === 2) {
          const a = expr(ch[0], sc);
          const b = expr(ch[1], sc);
          if (Object.prototype.hasOwnProperty.call(CMP, n.value)) {
            if (a.type !== b.type || !["Int", "Bool"].includes(a.type)) deny("source_comparison_type");
            if (a.type === "Bool" && n.value !== "==" && n.value !== "!=") deny("source_comparison_type");
            return { node: OP(CMP[n.value], a.node, b.node), type: "Bool" };
          }
          if (n.value === "&&" || n.value === "||") {
            const left = expect(a, "Bool");
            const right = expect(b, "Bool");
            return {
              node: n.value === "&&"
                ? { e: "select", c: left, a: right, b: C(0) }
                : { e: "select", c: left, a: C(1), b: right },
              type: "Bool",
            };
          }
          if (n.value === "-") {
            const left = expect(a, "Int");
            const right = expect(b, "Int");
            if (left.e === "const" && right.e === "const") {
              const v = left.v - right.v;
              if (v < -2147483648 || v > 2147483647) deny("source_integer_range");
              return { node: C(v === 0 ? 0 : v), type: "Int" };
            }
          }
          return unknown("source_unsupported_expression");
        }
        if (n.kind === "callExpr") {
          if ((n.value === "Ok" || n.value === "Err") && ch.some(isNamedArgument)) deny("source_call_named_argument");
          if (n.value === "Ok") {
            if (ch.length !== 1) deny("source_result_arity");
            return { node: { e: "ok", args: [expect(expr(ch[0], sc), "Int")] }, type: "Result<Int,String>" };
          }
          if (n.value === "Err") {
            if (ch.length !== 1 || ch[0].kind !== "stringLiteral" || typeof ch[0].value !== "string") unknown("source_unsupported_error");
            let value;
            try { value = JSON.parse(ch[0].value); } catch { unknown("source_unsupported_error"); }
            if (typeof value !== "string" || value.length === 0) deny("source_empty_error");
            if (!strings.includes(value)) strings.push(value);
            return { node: { e: "err", value }, type: "Result<Int,String>" };
          }
          const target = signatures.find((s) => s.name === n.value);
          if (!target) unknown("source_unsupported_call");
          if (ch.length !== target.params.length) deny("source_call_arity");
          let args = ch;
          if (ch.some(isNamedArgument)) {
            if (n.callStyle !== undefined) unknown("source_unsupported_call");
            if (sc.some((s) => s.name === n.value)) deny("source_call_shadowed");
            args = bindBranchArguments(ch, target.params);
          }
          if (!ctx.calls.includes(target.name)) ctx.calls.push(target.name);
          return {
            node: { e: "call", name: target.name, args: args.map((c, i) => expect(expr(c, sc), target.params[i].type)) },
            type: target.returnType,
          };
        }
        if (["ifStmt", "matchExpr", "checkExpr", "whileStmt", "loopStmt"].includes(n.kind)) unknown("source_unsupported_control_expression");
        return unknown("source_unsupported_expression");
      } finally {
        ctx.depth -= 1;
      }
    }

    // Analyze a statement list. Every accepted list exits on every path.
    function sequence(stmts, outerScope) {
      enter();
      try {
        const sc = outerScope.slice();
        const out = [];
        for (let i = 0; i < stmts.length; i += 1) {
          const st = stmts[i];
          if (!st || typeof st !== "object") deny("source_statement_missing");
          const ch = kids(st);
          const last = i === stmts.length - 1;
          if (st.kind === "letDecl") {
            const b = binding(st);
            if (ch.length !== 1) deny("source_let_shape");
            if (sc.some((s) => s.name === b.name)) deny("source_duplicate_binding");
            const value = expect(expr(ch[0], sc), b.type);
            const index = ctx.locals++;
            sc.push({ ...b, index });
            out.push({ s: "let", i: index, value });
            continue;
          }
          if (st.kind === "returnStmt") {
            if (ch.length !== 1) deny("source_return_value_missing");
            if (!last) deny("source_unreachable_after_exit");
            out.push({ s: "return", value: expect(expr(ch[0], sc), sig.returnType) });
            return out;
          }
          if (st.kind === "ifStmt") {
            if (ch.length !== 2 && ch.length !== 3) deny("source_if_shape");
            const cond = expect(expr(ch[0], sc), "Bool");
            if (ch[1]?.kind !== "block") deny("source_if_then_missing");
            let chained = 0;
            if (ch.length === 3) {
              if (ch[2]?.kind === "ifStmt") chained = 1;
              else if (ch[2]?.kind === "block" && kids(ch[2])[0]?.kind === "ifStmt") chained = 1;
              else if (ch[2]?.kind !== "block") deny("source_if_else_shape");
            }
            if (chained === 1) {
              requireK3(p("beSourceIfK3", 1, 1, 1), "source_forbidden_else_chain"); // gate-source-chain
            }
            const yes = capture(() => sequence(kids(ch[1]), sc));
            let no;
            if (ch.length === 3) {
              if (!last) deny("source_unreachable_after_exit");
              no = capture(() => sequence(kids(ch[2]), sc));
            } else if (!last) {
              // Golden 001: the false path is the explicit terminal continuation.
              no = capture(() => sequence(stmts.slice(i + 1), sc));
            } else {
              no = { verdict: -1, reason: "source_if_missing_else" };
            }
            const v = p("beSourceIfK3", yes.verdict, no.verdict, 0);
            if (v !== 1) {
              const bad = yes.verdict !== 1 && (yes.verdict === -1 || no.verdict === 1) ? yes : no;
              requireK3(v, bad.reason ?? "source_if_exit"); // gate-source-if
            }
            out.push({ s: "if", cond, yes: yes.value, no: no.value, guarded: ch.length === 2 });
            return out;
          }
          if (st.kind === "matchExpr") {
            if (!last) deny("source_unreachable_after_exit");
            if (ch.length < 2) deny("source_match_empty");
            const selector = expr(ch[0], sc);
            if (!["Int", "Bool"].includes(selector.type)) unknown("source_unsupported_match_selector");
            const arms = ch.slice(1);
            let armsK3 = 1;
            let armFailure;
            const converted = [];
            let otherwise;
            let wildcardK3 = -1;
            let wildcardReason = "source_match_missing_terminal_wildcard";
            const patterns = [];
            for (let j = 0; j < arms.length; j += 1) {
              const arm = arms[j];
              if (arm?.kind !== "matchArm") deny("source_match_arm_shape");
              const ac = kids(arm);
              if (ac.length !== 1) deny("source_match_arm_shape");
              const body = ac[0].kind === "block" ? kids(ac[0]) : ac;
              const result = capture(() => sequence(body, sc));
              armsK3 = meet(armsK3, result.verdict);
              if (result.verdict !== 1 && (!armFailure || result.verdict === -1)) armFailure = result;
              if (arm.value === "_") {
                if (j !== arms.length - 1 || otherwise !== undefined) deny("source_match_nonterminal_wildcard");
                otherwise = result.value ?? [];
                if (result.verdict === 1) {
                  // The wildcard must itself return or contain only terminating branches.
                  if (ac[0].kind !== "returnStmt" && ac[0].kind !== "block") deny("source_match_wildcard_return");
                  wildcardK3 = 1; // Default values are checked on every symbolic path by executeIR.
                  wildcardReason = "source_match_permissive_default";
                } else {
                  wildcardK3 = result.verdict;
                  wildcardReason = result.reason;
                }
              } else {
                let pattern;
                if (selector.type === "Bool") {
                  if (arm.value === "true") pattern = 1;
                  else if (arm.value === "false") pattern = 0;
                } else {
                  pattern = decimal(arm.value);
                }
                if (pattern === undefined) unknown("source_unsupported_match_pattern");
                if (patterns.includes(pattern)) deny("source_match_duplicate_pattern");
                patterns.push(pattern);
                converted.push({ pattern, body: result.value ?? [] });
              }
            }
            const v = p("beSourceMatchK3", arms.length, armsK3, wildcardK3);
            if (v !== 1) {
              let reason = wildcardReason;
              if (armFailure && (armFailure.verdict === -1 || wildcardK3 !== -1)) reason = armFailure.reason;
              requireK3(v, reason); // gate-source-match
            }
            out.push({ s: "match", selector: selector.node, arms: converted, otherwise });
            return out;
          }
          if (st.kind === "checkExpr") {
            if (!last) deny("source_unreachable_after_exit");
            if (ch.length < 1) deny("source_check_shape");
            const selector = expect(expr(ch[0], sc), "Verdict");
            const arms = Object.create(null);
            const counts = { deny: 0, ambig: 0, if: 0 };
            let armsK3 = 1;
            let armFailure;
            for (const arm of ch.slice(1)) {
              if (arm?.kind !== "checkArm" || !["deny", "ambig", "if"].includes(arm.value)) deny("source_check_arm_shape");
              counts[arm.value] += 1;
              const ac = kids(arm);
              if (ac.length !== 1 || ac[0].kind !== "block") deny("source_check_arm_shape");
              const result = capture(() => sequence(kids(ac[0]), sc));
              armsK3 = meet(armsK3, result.verdict);
              if (result.verdict !== 1 && (!armFailure || result.verdict === -1)) armFailure = result;
              arms[arm.value] = result.value ?? [];
            }
            const v = p("beSourceCheckK3", counts.deny, counts.ambig, counts.if, armsK3);
            if (v !== 1) {
              const reason = armFailure?.reason ?? "source_check_requires_three_arms";
              requireK3(v, reason); // gate-source-check
            }
            out.push({ s: "check", selector, deny: arms.deny, ambig: arms.ambig, allow: arms.if });
            return out;
          }
          if (st.kind === "block") unknown("source_unsupported_nested_block");
          if (["whileStmt", "loopStmt", "forStmt", "breakStmt", "continueStmt"].includes(st.kind)) unknown("source_unsupported_loop");
          if (["mutDecl", "assignStmt"].includes(st.kind)) unknown("source_unsupported_mutable_state");
          deny("source_fallthrough_statement");
        }
        deny("source_missing_exit");
      } finally {
        ctx.depth -= 1;
      }
    }

    const body = sequence(kids(sig.body), scope);
    flows.push({ name: sig.name, params: sig.params.map((x) => x.type), returnType: sig.returnType, body, calls: ctx.calls });
  }

  // Recursive calls are outside this bounded branch proof.
  const visit = (name, stack, done) => {
    if (stack.includes(name)) unknown("source_recursive_call");
    if (done.includes(name)) return;
    const f = flows.find((x) => x.name === name);
    for (const c of f.calls) visit(c, stack.concat([name]), done);
    done.push(name);
  };
  const done = [];
  for (const f of flows) visit(f.name, [], done);

  const paths = [];
  const regions = [];
  for (const f of flows) paths.push({ name: f.name, paths: executeIR(f, regions, p) });
  return { parsed, flows, strings, paths, regions };
}

function capture(fn) {
  try {
    return { verdict: 1, value: fn() };
  } catch (e) {
    if (e instanceof Stop) return { verdict: e.verdict, reason: e.reason };
    throw e;
  }
}

// --- Symbolic execution of the branch-control IR ---

function closed(o, required, optional = []) {
  if (!isObj(o)) deny("ir_malformed");
  for (const k of required) if (!Object.prototype.hasOwnProperty.call(o, k)) deny("ir_malformed");
  for (const k of Object.keys(o)) if (!required.includes(k) && !optional.includes(k)) deny("ir_malformed");
}
function irExpr(x, st, depth = 0) {
  if (depth > 64 || !isObj(x)) deny("ir_malformed_expression");
  const sub = (y) => irExpr(y, st, depth + 1);
  switch (x.e) {
    case "const":
      closed(x, ["e", "v"]);
      if (!Number.isInteger(x.v) || x.v < -2147483648 || x.v > 2147483647) deny("ir_malformed_expression");
      return ["c", x.v];
    case "get":
      closed(x, ["e", "i"]);
      if (!Number.isInteger(x.i) || x.i < 0 || x.i >= st.locals.length || st.locals[x.i] === undefined) deny("ir_uninitialized_local");
      return st.locals[x.i];
    case "op":
      closed(x, ["e", "op", "args"]);
      if (!Array.isArray(x.args)) deny("ir_malformed_expression");
      if (x.op === "i32.eqz" && x.args.length === 1) return [x.op, sub(x.args[0])];
      if (BINARY.includes(x.op) && x.args.length === 2) return [x.op, sub(x.args[0]), sub(x.args[1])];
      return deny("ir_malformed_expression");
    case "select":
      closed(x, ["e", "c", "a", "b"]);
      return ["select", sub(x.c), sub(x.a), sub(x.b)];
    case "ok":
      closed(x, ["e", "args"]);
      if (!Array.isArray(x.args) || x.args.length !== 1) deny("ir_malformed_expression");
      return ["ok", sub(x.args[0])];
    case "err":
      closed(x, ["e", "value"]);
      if (typeof x.value !== "string" || x.value.length === 0) deny("ir_malformed_expression");
      return ["err", x.value];
    case "call":
      closed(x, ["e", "name", "args"]);
      if (!ident(x.name) || !Array.isArray(x.args)) deny("ir_malformed_expression");
      return ["call", x.name, ...x.args.map(sub)];
    default:
      return deny("ir_malformed_expression");
  }
}
const BINARY = Object.freeze([
  "i32.eq", "i32.ne", "i32.lt_s", "i32.lt_u", "i32.gt_s", "i32.gt_u",
  "i32.le_s", "i32.le_u", "i32.ge_s", "i32.ge_u",
  "i32.add", "i32.sub", "i32.mul", "i32.and", "i32.or", "i32.xor",
]);
function branchState(st, cond, truth) {
  return { stack: (st.stack ?? []).slice(), locals: st.locals.slice(), conds: st.conds.concat([[cond, truth]]), tables: (st.tables ?? []).slice() };
}
function limitPaths(out) {
  if (out.length > 256) unknown("path_limit");
}
function validVerdict(v) {
  return ["i32.eqz", ["i32.or", ["i32.eq", v, ["c", -1]], ["i32.or", ["i32.eq", v, ["c", -128]], ["i32.eq", v, ["c", 1]]]]];
}

function executeIR(f, regions, p, stage = "source") {
  if (!isObj(f) || !Array.isArray(f.params) || !Array.isArray(f.body)) deny("ir_malformed_flow");
  const out = [];
  const localRegions = [];
  function addRegion(kind, st) {
    const r = { flow: f.name, kind, conds: st.conds.slice() };
    localRegions.push(r);
    return r;
  }
  function run(stmts, st, depth) {
    if (depth > 64) deny("ir_depth_limit");
    if (!Array.isArray(stmts)) deny("ir_malformed_block");
    let cur = { stack: [], locals: st.locals.slice(), conds: st.conds.slice(), tables: [] };
    for (let i = 0; i < stmts.length; i += 1) {
      const s = stmts[i];
      if (!isObj(s)) deny("ir_malformed_statement");
      if (s.s === "let") {
        closed(s, ["s", "i", "value"]);
        if (!Number.isInteger(s.i) || s.i < f.params.length || s.i > 1024) deny("ir_malformed_local");
        cur.locals[s.i] = irExpr(s.value, cur);
        continue;
      }
      if (i !== stmts.length - 1) deny("ir_unreachable_join");
      if (s.s === "return") {
        closed(s, ["s", "value"]);
        out.push({ exit: "return", value: irExpr(s.value, cur), conds: cur.conds });
        limitPaths(out);
        return;
      }
      if (s.s === "if") {
        closed(s, ["s", "cond", "yes", "no"], ["guarded"]);
        const c = irExpr(s.cond, cur);
        if (!Array.isArray(s.yes) || !Array.isArray(s.no)) deny("ir_if_missing_branch");
        run(s.yes, branchState(cur, c, 1), depth + 1);
        run(s.no, branchState(cur, c, 0), depth + 1);
        return;
      }
      if (s.s === "match") {
        closed(s, ["s", "selector", "arms", "otherwise"]);
        if (!Array.isArray(s.arms)) deny("ir_malformed_match");
        if (!Array.isArray(s.otherwise)) deny("ir_match_missing_wildcard");
        const selector = irExpr(s.selector, cur);
        let rest = cur;
        for (const arm of s.arms) {
          closed(arm, ["pattern", "body"]);
          if (!Number.isInteger(arm.pattern)) deny("ir_malformed_match");
          const c = ["i32.eq", selector, ["c", arm.pattern]];
          run(arm.body, branchState(rest, c, 1), depth + 1);
          rest = branchState(rest, c, 0);
        }
        addRegion("default", rest);
        run(s.otherwise, rest, depth + 1);
        return;
      }
      if (s.s === "check") {
        closed(s, ["s", "selector", "deny", "ambig", "allow"]);
        const v = irExpr(s.selector, cur);
        const guard = validVerdict(v);
        const bad = branchState(cur, guard, 1);
        out.push({ exit: "trap", conds: bad.conds });
        let rest = branchState(cur, guard, 0);
        const arms = [[-1, "deny"], [-128, "ambig"], [1, "allow"]];
        for (const [value, name] of arms) {
          const c = ["i32.eq", v, ["c", value]];
          const arm = branchState(rest, c, 1);
          if (name !== "allow") addRegion(name, arm);
          run(s[name], arm, depth + 1);
          rest = branchState(rest, c, 0);
        }
        out.push({ exit: "trap", conds: rest.conds });
        limitPaths(out);
        return;
      }
      deny("ir_unknown_statement");
    }
    deny("ir_fallthrough");
  }
  run(f.body, { locals: f.params.map((_, i) => ["in", i]), conds: [], stack: [], tables: [] }, 0);
  checkRegions(localRegions, out, f.returnType, p, stage);
  if (regions) for (const r of localRegions) regions.push(r);
  return out;
}

function prefix(pathConds, conds) {
  if (pathConds.length < conds.length) return false;
  for (let i = 0; i < conds.length; i += 1) if (!same(pathConds[i], conds[i])) return false;
  return true;
}
function symbolicSafe(path) {
  if (path.exit !== "return") return false;
  const v = path.value;
  return v[0] === "err" || (v[0] === "c" && (v[1] === -1 || v[1] === 0));
}
function defaultKindOfPaths(paths, start) {
  if (paths.length === 0) return 0;
  let permissive = 0;
  let safe = 0;
  for (const path of paths) {
    if (symbolicSafe(path)) {
      safe += 1;
      continue;
    }
    permissive += 1;
    if (path.exit !== "return") return 3;
    let verified = false;
    for (let i = start; i < path.conds.length; i += 1) {
      const c = path.conds[i][0];
      if (c[0] !== "c") verified = true;
    }
    if (!verified) return 3;
  }
  if (permissive === 0) return 1;
  return safe > 0 ? 2 : 3;
}
function symbolicResultKind(path, returnType) {
  if (path.exit !== "return") return 3;
  const v = path.value;
  if (v[0] === "err") return 1;
  if (v[0] === "c") {
    if (returnType === "Bool") return v[1] === 0 ? 1 : 3;
    if (v[1] === -1) return 1;
    if (v[1] === 0) return 2;
  }
  return 3;
}
function checkRegions(regions, paths, returnType, p, stage) {
  for (const r of regions) {
    const selected = paths.filter((path) => prefix(path.conds, r.conds));
    if (r.kind === "default") {
      const kind = defaultKindOfPaths(selected, r.conds.length);
      if (stage === "source") {
        requireK3(p("beSourceDefaultK3", kind), "source_match_permissive_default"); // gate-source-default
      } else {
        if (selected.length === 0) deny(stage + "_branch_preservation");
        requireK3(p("beLoweredDefaultK3", kind), stage + "_permissive_default"); // gate-lowered-default
      }
    } else {
      const arm = r.kind === "deny" ? 1 : 2;
      if (selected.length === 0) deny(stage + "_k3_arm_missing");
      for (const path of selected) {
        const kind = symbolicResultKind(path, returnType);
        if (stage === "source") {
          requireK3(p("beSourceK3ArmK3", arm, kind), "source_k3_" + r.kind + "_changed"); // gate-source-k3
        } else {
          requireK3(p("beLoweredK3ArmK3", arm, kind), stage + "_k3_" + r.kind + "_changed"); // gate-lowered-k3
        }
      }
    }
  }
}

// --- Independent WASM binary decoder ---

const OPS = Object.freeze({
  0x45: "i32.eqz",
  0x46: "i32.eq", 0x47: "i32.ne", 0x48: "i32.lt_s", 0x49: "i32.lt_u",
  0x4a: "i32.gt_s", 0x4b: "i32.gt_u", 0x4c: "i32.le_s", 0x4d: "i32.le_u",
  0x4e: "i32.ge_s", 0x4f: "i32.ge_u",
  0x6a: "i32.add", 0x6b: "i32.sub", 0x6c: "i32.mul",
  0x71: "i32.and", 0x72: "i32.or", 0x73: "i32.xor",
});

function copyBytes(v) {
  if (v === undefined) unknown("wasm_missing");
  if (isProxy(v) || !(v instanceof Uint8Array)) deny("wasm_invalid_bytes");
  if (v.length > 262144) deny("wasm_limit");
  return Buffer.from(v);
}

function decodeWasm(input) {
  const bytes = copyBytes(input);
  let pos = 0;
  let end = bytes.length;
  const byte = () => {
    if (pos >= end) deny("wasm_truncated");
    return bytes[pos++];
  };
  const u32 = () => {
    let result = 0;
    for (let i = 0; i < 5; i += 1) {
      const b = byte();
      if (i === 4 && b > 15) deny("wasm_invalid_leb");
      result += (b & 127) * (2 ** (7 * i));
      if ((b & 128) === 0) return result;
    }
    return deny("wasm_invalid_leb");
  };
  const s32 = () => {
    let result = 0;
    for (let i = 0; i < 5; i += 1) {
      const b = byte();
      result |= (b & 127) << (7 * i);
      if ((b & 128) === 0) {
        if (i < 4 && (b & 64) !== 0) result |= (-1 << (7 * (i + 1)));
        return result | 0;
      }
    }
    return deny("wasm_invalid_leb");
  };
  const str = () => {
    const n = u32();
    if (n > end - pos) deny("wasm_truncated");
    const slice = bytes.subarray(pos, pos + n);
    pos += n;
    const s = slice.toString("utf8");
    if (!Buffer.from(s, "utf8").equals(slice)) deny("wasm_invalid_string");
    return s;
  };
  const count = () => {
    const n = u32();
    if (n > 10000) deny("wasm_limit");
    return n;
  };
  if (bytes.length < 8 || bytes[0] !== 0 || bytes[1] !== 0x61 || bytes[2] !== 0x73 || bytes[3] !== 0x6d ||
      bytes[4] !== 1 || bytes[5] !== 0 || bytes[6] !== 0 || bytes[7] !== 0) deny("wasm_invalid_header");
  pos = 8;
  const types = [];
  const imports = [];
  const functionTypes = [];
  const exportsList = [];
  const codes = [];
  const seen = [];
  while (pos < bytes.length) {
    end = bytes.length;
    const id = byte();
    const size = u32();
    if (size > bytes.length - pos) deny("wasm_truncated");
    const sectionEnd = pos + size;
    end = sectionEnd;
    if (id !== 0) {
      if (seen.includes(id)) deny("wasm_duplicate_section");
      seen.push(id);
    }
    if (id === 0) {
      pos = sectionEnd;
    } else if (id === 1) {
      const n = count();
      for (let i = 0; i < n; i += 1) {
        if (byte() !== 0x60) unknown("wasm_unsupported_type");
        const pc = count();
        for (let j = 0; j < pc; j += 1) if (byte() !== 0x7f) unknown("wasm_unsupported_type");
        const rc = count();
        for (let j = 0; j < rc; j += 1) if (byte() !== 0x7f) unknown("wasm_unsupported_type");
        if (rc !== 1) deny("wasm_invalid_result");
        types.push(pc);
      }
    } else if (id === 2) {
      const n = count();
      for (let i = 0; i < n; i += 1) {
        const module = str();
        const name = str();
        if (byte() !== 0) deny("wasm_forbidden_import");
        const t = u32();
        if (module !== "host" || !["__result_ok", "__result_err"].includes(name) || types[t] !== 1) deny("wasm_forbidden_import");
        if (imports.includes(module + "." + name)) deny("wasm_duplicate_import");
        imports.push(module + "." + name);
      }
    } else if (id === 3) {
      const n = count();
      for (let i = 0; i < n; i += 1) {
        const t = u32();
        if (types[t] === undefined) deny("wasm_invalid_type");
        functionTypes.push(t);
      }
    } else if (id === 5) {
      const n = count();
      if (n !== 1) deny("wasm_invalid_memory");
      const flags = byte();
      if (flags !== 0 && flags !== 1) deny("wasm_invalid_memory");
      u32();
      if (flags === 1) u32();
    } else if (id === 7) {
      const n = count();
      for (let i = 0; i < n; i += 1) {
        const name = str();
        const kind = byte();
        const index = u32();
        if (exportsList.some((e) => e.name === name)) deny("wasm_duplicate_export");
        if (kind === 2 && name === "memory" && index === 0) continue;
        if (kind !== 0) deny("wasm_invalid_export");
        exportsList.push({ name, index });
      }
    } else if (id === 10) {
      const n = count();
      for (let i = 0; i < n; i += 1) {
        const bodySize = u32();
        if (bodySize > sectionEnd - pos) deny("wasm_truncated");
        const bodyEnd = pos + bodySize;
        end = bodyEnd;
        let locals = 0;
        const groups = count();
        for (let j = 0; j < groups; j += 1) {
          locals += count();
          if (locals > 1024) deny("wasm_limit");
          if (byte() !== 0x7f) unknown("wasm_unsupported_local");
        }
        const blockType = () => {
          const b = byte();
          if (b === 0x40) return false;
          if (b === 0x7f) return true;
          return unknown("wasm_unsupported_block_type");
        };
        const parse = (depth) => {
          if (depth > 64) deny("wasm_depth_limit");
          const out = [];
          while (true) {
            const op = byte();
            if (op === 0x0b) return { out, stop: "end" };
            if (op === 0x05) return { out, stop: "else" };
            if (op === 0x00) out.push({ op: "unreachable" });
            else if (op === 0x01) out.push({ op: "nop" });
            else if (op === 0x02 || op === 0x03) {
              const result = blockType();
              const inner = parse(depth + 1);
              if (inner.stop !== "end") deny("wasm_unexpected_else");
              if (op === 0x03) unknown("wasm_unsupported_loop");
              out.push({ op: "block", result, body: inner.out });
            } else if (op === 0x04) {
              const result = blockType();
              const yes = parse(depth + 1);
              const ins = { op: "if", result, yes: yes.out };
              if (yes.stop === "else") {
                const no = parse(depth + 1);
                if (no.stop !== "end") deny("wasm_unexpected_else");
                ins.no = no.out;
              }
              out.push(ins);
            } else if (op === 0x0c || op === 0x0d) out.push({ op: op === 0x0c ? "br" : "br_if", arg: u32() });
            else if (op === 0x0e) {
              const nTargets = count();
              const targets = [];
              for (let j = 0; j < nTargets; j += 1) targets.push(u32());
              out.push({ op: "br_table", targets, arg: u32() });
            } else if (op === 0x0f) out.push({ op: "return" });
            else if (op === 0x10) out.push({ op: "call", arg: u32() });
            else if (op === 0x1a) out.push({ op: "drop" });
            else if (op === 0x20 || op === 0x21 || op === 0x22) {
              out.push({ op: op === 0x20 ? "local.get" : op === 0x21 ? "local.set" : "local.tee", arg: u32() });
            } else if (op === 0x41) out.push({ op: "i32.const", arg: s32() });
            else if (Object.prototype.hasOwnProperty.call(OPS, op)) out.push({ op: OPS[op] });
            else if ([0x06, 0x07, 0x08, 0x18, 0x19, 0x1f].includes(op)) deny("wasm_forbidden_exception");
            else unknown("wasm_unsupported_opcode");
          }
        };
        const body = parse(0);
        if (body.stop !== "end" || pos !== bodyEnd) deny("wasm_invalid_body");
        codes.push({ locals, body: body.out });
        end = sectionEnd;
      }
    } else {
      unknown("wasm_unsupported_section");
    }
    if (pos !== sectionEnd) deny("wasm_section_trailing_bytes");
    end = bytes.length;
  }
  if (codes.length !== functionTypes.length) deny("wasm_function_count");
  const names = imports.slice();
  for (let i = 0; i < codes.length; i += 1) {
    const index = imports.length + i;
    const ex = exportsList.filter((e) => e.index === index);
    if (ex.length !== 1) deny("wasm_function_export");
    names.push(ex[0].name);
  }
  for (const e of exportsList) if (e.index < imports.length || e.index >= names.length) deny("wasm_invalid_export");
  const resolveCalls = (list) => {
    for (const ins of list) {
      if (ins.op === "call") {
        if (names[ins.arg] === undefined) deny("wasm_invalid_call");
        ins.arg = names[ins.arg];
      } else if (ins.op === "if") {
        resolveCalls(ins.yes);
        if (ins.no !== undefined) resolveCalls(ins.no);
      } else if (ins.op === "block") resolveCalls(ins.body);
    }
  };
  const functions = codes.map((c, i) => {
    resolveCalls(c.body);
    return { name: names[imports.length + i], params: types[functionTypes[i]], locals: c.locals, body: c.body };
  });
  if (!WebAssembly.validate(bytes)) deny("wasm_invalid_binary");
  return { imports, functions };
}

// --- Independent WAT decoder ---

function watTree(text) {
  if (text === undefined) unknown("wat_missing");
  if (typeof text !== "string") deny("wat_invalid");
  if (text.length > 262144) deny("wat_limit");
  const root = [];
  const stack = [root];
  let i = 0;
  const ws = (c) => c === " " || c === "\n" || c === "\t" || c === "\r";
  while (i < text.length) {
    const c = text[i];
    if (ws(c)) { i += 1; continue; }
    if (c === ";" && text[i + 1] === ";") {
      while (i < text.length && text[i] !== "\n") i += 1;
      continue;
    }
    if (c === "(" && text[i + 1] === ";") {
      let depth = 1;
      i += 2;
      while (i < text.length && depth > 0) {
        if (text[i] === "(" && text[i + 1] === ";") { depth += 1; i += 2; }
        else if (text[i] === ";" && text[i + 1] === ")") { depth -= 1; i += 2; }
        else i += 1;
      }
      if (depth !== 0) deny("wat_unterminated_comment");
      continue;
    }
    if (c === "(") {
      const list = [];
      stack[stack.length - 1].push(list);
      stack.push(list);
      if (stack.length > 128) deny("wat_depth_limit");
      i += 1;
      continue;
    }
    if (c === ")") {
      if (stack.length === 1) deny("wat_unbalanced");
      stack.pop();
      i += 1;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      let escaped = false;
      while (j < text.length) {
        if (!escaped && text[j] === '"') break;
        if (!escaped && text[j] === "\\") escaped = true;
        else escaped = false;
        j += 1;
      }
      if (j >= text.length) deny("wat_unterminated_string");
      let value;
      try { value = JSON.parse(text.slice(i, j + 1)); } catch { deny("wat_invalid_string"); }
      stack[stack.length - 1].push({ str: value });
      i = j + 1;
      continue;
    }
    let j = i;
    while (j < text.length && !ws(text[j]) && text[j] !== "(" && text[j] !== ")" && text[j] !== '"') {
      if (text[j] === ";" && text[j + 1] === ";") break;
      j += 1;
    }
    if (j === i) deny("wat_invalid_token");
    stack[stack.length - 1].push(text.slice(i, j));
    i = j;
  }
  if (stack.length !== 1) deny("wat_unbalanced");
  if (root.length !== 1 || !Array.isArray(root[0]) || root[0][0] !== "module") deny("wat_invalid_module");
  return root[0];
}
function watString(x) {
  if (!isObj(x) || typeof x.str !== "string") deny("wat_expected_string");
  return x.str;
}
function dollar(x) { return typeof x === "string" && x.startsWith("$") && x.length > 1; }

function decodeWat(text) {
  const mod = watTree(text);
  const imports = [];
  const funcs = [];
  const exportsList = [];
  let memories = 0;
  for (const field of mod.slice(1)) {
    if (!Array.isArray(field)) deny("wat_invalid_module");
    if (field[0] === "memory") {
      memories += 1;
      if (memories !== 1) deny("wat_invalid_memory");
      for (const n of field.slice(1)) if (decimal(n) === undefined) deny("wat_invalid_memory");
    } else if (field[0] === "import") {
      if (field.length !== 4 || !Array.isArray(field[3])) deny("wat_forbidden_import");
      const module = watString(field[1]);
      const name = watString(field[2]);
      const d = field[3];
      if (module !== "host" || !["__result_ok", "__result_err"].includes(name)) deny("wat_forbidden_import");
      if (d[0] !== "func" || !dollar(d[1]) || d.length !== 4) deny("wat_forbidden_import");
      const pa = d[2], re = d[3];
      if (!Array.isArray(pa) || pa[0] !== "param" || pa[pa.length - 1] !== "i32" || (pa.length !== 2 && pa.length !== 3) ||
          !Array.isArray(re) || re.length !== 2 || re[0] !== "result" || re[1] !== "i32") deny("wat_forbidden_import");
      const full = module + "." + name;
      if (imports.some((x) => x.full === full || x.label === d[1])) deny("wat_duplicate_import");
      imports.push({ full, label: d[1] });
    } else if (field[0] === "func") {
      if (!dollar(field[1])) deny("wat_function_name");
      funcs.push(field);
    } else if (field[0] === "export") {
      if (field.length !== 3 || !Array.isArray(field[2]) || field[2].length !== 2) deny("wat_invalid_export");
      const name = watString(field[1]);
      const d = field[2];
      if (d[0] === "memory" && name === "memory" && d[1] === "0") continue;
      if (d[0] !== "func") deny("wat_invalid_export");
      if (exportsList.some((e) => e.name === name)) deny("wat_duplicate_export");
      exportsList.push({ name, target: d[1] });
    } else {
      unknown("wat_unsupported_module_field");
    }
  }

  const callNames = imports.map((x) => ({ label: x.label, name: x.full }));
  const exported = [];
  for (let i = 0; i < funcs.length; i += 1) {
    const f = funcs[i];
    const ex = exportsList.filter((e) => e.target === f[1] || e.target === String(imports.length + i));
    if (ex.length !== 1) deny("wat_function_export");
    if (callNames.some((x) => x.label === f[1] || x.name === ex[0].name)) deny("wat_duplicate_function");
    callNames.push({ label: f[1], name: ex[0].name });
    exported.push(ex[0].name);
  }
  if (exportsList.length !== funcs.length) deny("wat_invalid_export");

  const functions = funcs.map((f, fi) => {
    const locals = [];
    let params = 0;
    let results = 0;
    let i = 2;
    for (; i < f.length; i += 1) {
      const d = f[i];
      if (!Array.isArray(d) || !["param", "local", "result"].includes(d[0])) break;
      if (d[0] === "result") {
        if (d.length !== 2 || d[1] !== "i32") unknown("wat_unsupported_type");
        results += 1;
      } else {
        if (d.length === 2 && d[1] === "i32") locals.push(undefined);
        else if (d.length === 3 && dollar(d[1]) && d[2] === "i32") {
          if (locals.includes(d[1])) deny("wat_duplicate_local");
          locals.push(d[1]);
        } else unknown("wat_unsupported_type");
        if (d[0] === "param") {
          if (params !== locals.length - 1) deny("wat_invalid_parameter");
          params += 1;
        }
      }
    }
    if (results !== 1) deny("wat_invalid_result");
    const localIndex = (x) => {
      const n = decimal(x);
      if (n !== undefined && n >= 0 && n < locals.length) return n;
      const idx = dollar(x) ? locals.indexOf(x) : -1;
      if (idx < 0) deny("wat_invalid_local");
      return idx;
    };
    const callName = (x) => {
      const n = decimal(x);
      if (n !== undefined && n >= 0 && n < callNames.length) return callNames[n].name;
      const found = callNames.find((c) => c.label === x);
      if (!found) deny("wat_invalid_call");
      return found.name;
    };
    const label = (x, labels) => {
      const n = decimal(x);
      if (n !== undefined && n >= 0 && n < labels.length) return n;
      if (dollar(x)) {
        for (let j = labels.length - 1; j >= 0; j -= 1) if (labels[j] === x) return labels.length - 1 - j;
      }
      return deny("wat_invalid_label");
    };
    const isLabel = (x) => dollar(x) || (typeof x === "string" && decimal(x) !== undefined);

    function parseSub(nodes, labels, depth, stopAtElse) {
      // Find the matching terminator for this linear block.
      let nesting = 0;
      let split = -1;
      let stop = "";
      for (let j = 0; j < nodes.length; j += 1) {
        const n = nodes[j];
        if (n === "block" || n === "loop" || n === "if") nesting += 1;
        else if (n === "end") {
          if (nesting === 0) { split = j; stop = "end"; break; }
          nesting -= 1;
        } else if (n === "else" && nesting === 0) {
          if (!stopAtElse) deny("wat_unexpected_else");
          split = j; stop = "else"; break;
        }
      }
      if (split < 0) deny("wat_unterminated_block");
      const out = parseSequence(nodes.slice(0, split), labels, depth);
      return { out, stop, consumed: split + 1 };
    }

    function parseSequence(nodes, labels, depth) {
      if (depth > 64) deny("wat_depth_limit");
      let cursor = 0;
      const out = [];
      const get = () => {
        if (cursor >= nodes.length) deny("wat_missing_immediate");
        return nodes[cursor++];
      };
      const peek = () => nodes[cursor];

      function simple(op, getX, peekX) {
        if (op === "i32.const") {
          const v = decimal(getX());
          if (v === undefined) deny("wat_invalid_constant");
          return { op, arg: v };
        }
        if (op === "local.get" || op === "local.set" || op === "local.tee") return { op, arg: localIndex(getX()) };
        if (op === "call") return { op, arg: callName(getX()) };
        if (op === "br" || op === "br_if") return { op, arg: label(getX(), labels) };
        if (op === "br_table") {
          const all = [];
          while (isLabel(peekX())) all.push(label(getX(), labels));
          if (all.length === 0) deny("wat_invalid_table");
          const arg = all.pop();
          return { op, targets: all, arg };
        }
        if (["unreachable", "nop", "return", "drop", "i32.eqz"].includes(op) || BINARY.includes(op)) return { op };
        if (["try", "catch", "throw", "try_table", "throw_ref", "rethrow"].includes(op)) deny("wat_forbidden_exception");
        return unknown("wat_unsupported_opcode");
      }
      function readHeader(getX, peekX, inner) {
        if (dollar(peekX())) inner[inner.length - 1] = getX();
        const p = peekX();
        if (Array.isArray(p) && p[0] === "result") {
          getX();
          if (p.length !== 2 || p[1] !== "i32") unknown("wat_unsupported_block_type");
          return true;
        }
        return false;
      }

      while (cursor < nodes.length) {
        const n = get();
        if (Array.isArray(n)) {
          if (n.length === 0 || typeof n[0] !== "string") deny("wat_invalid_instruction");
          const op = n[0];
          let k = 1;
          const fg = () => {
            if (k >= n.length) deny("wat_missing_immediate");
            return n[k++];
          };
          const fp = () => n[k];
          if (op === "if" || op === "block" || op === "loop") {
            const inner = labels.concat([undefined]);
            const result = readHeader(fg, fp, inner);
            if (op === "loop") unknown("wat_unsupported_loop");
            if (op === "block") {
              out.push({ op, result, body: parseSequence(n.slice(k), inner, depth + 1) });
              continue;
            }
            const condition = [];
            let yes;
            let no;
            for (; k < n.length; k += 1) {
              const part = n[k];
              if (Array.isArray(part) && part[0] === "then") {
                if (yes !== undefined || no !== undefined) deny("wat_invalid_if");
                yes = parseSequence(part.slice(1), inner, depth + 1);
              } else if (Array.isArray(part) && part[0] === "else") {
                if (yes === undefined || no !== undefined) deny("wat_invalid_if");
                no = parseSequence(part.slice(1), inner, depth + 1);
              } else {
                if (yes !== undefined) deny("wat_invalid_if");
                condition.push(part);
              }
            }
            if (yes === undefined) deny("wat_invalid_if");
            for (const c of parseSequence(condition, labels, depth + 1)) out.push(c);
            const ins = { op: "if", result, yes };
            if (no !== undefined) ins.no = no;
            out.push(ins);
            continue;
          }
          const ins = simple(op, fg, fp);
          for (const c of parseSequence(n.slice(k), labels, depth + 1)) out.push(c);
          out.push(ins);
        } else if (typeof n === "string") {
          if (n === "if" || n === "block" || n === "loop") {
            const inner = labels.concat([undefined]);
            const result = readHeader(get, peek, inner);
            if (n === "loop") unknown("wat_unsupported_loop");
            const first = parseSub(nodes.slice(cursor), inner, depth + 1, n === "if");
            cursor += first.consumed;
            if (n === "block") {
              out.push({ op: "block", result, body: first.out });
            } else {
              const ins = { op: "if", result, yes: first.out };
              if (first.stop === "else") {
                const second = parseSub(nodes.slice(cursor), inner, depth + 1, false);
                cursor += second.consumed;
                ins.no = second.out;
              }
              out.push(ins);
            }
          } else {
            out.push(simple(n, get, peek));
          }
        } else deny("wat_invalid_instruction");
      }
      return out;
    }
    return { name: exported[fi], params, locals: locals.length - params, body: parseSequence(f.slice(i), [f[1]], 0) };
  });
  return { imports: imports.map((x) => x.full), functions };
}

// --- Lowered control-flow analysis, shared by independently decoded WAT and WASM ---

function executeLowered(fn, module, sourceFlow, strings, p, stage) {
  const done = [];
  let steps = 0;
  let labelSerial = 0;
  let tableSerial = 0;
  const tables = [];
  const clone = (s) => ({ stack: s.stack.slice(), locals: s.locals.slice(), conds: s.conds.slice(), tables: s.tables.slice() });
  const pop = (s) => {
    if (s.stack.length === 0) deny(stage + "_stack_underflow");
    return s.stack.pop();
  };
  const merge = (a, b) => {
    for (const x of b.active) a.active.push(x);
    for (const x of b.jumps) a.jumps.push(x);
  };
  const target = (labels, depth) => {
    if (!Number.isInteger(depth) || depth < 0 || depth >= labels.length) deny(stage + "_invalid_branch_target");
    return labels[labels.length - 1 - depth];
  };
  function transfer(s, lab, result) {
    if (lab.kind === "function") {
      if (s.stack.length !== 1) deny(stage + "_invalid_return");
      done.push({ exit: "return", value: s.stack[0], conds: s.conds, tables: s.tables });
    } else {
      result.jumps.push({ label: lab.id, state: s });
    }
  }
  function local(index) {
    if (!Number.isInteger(index) || index < 0 || index >= fn.params + fn.locals) deny(stage + "_invalid_local");
    return index;
  }

  function run(list, initial, labels, depth) {
    if (depth > 64) deny(stage + "_depth_limit");
    const result = { active: [], jumps: [] };
    let active = [initial];
    for (let i = 0; i < list.length; i += 1) {
      const ins = list[i];
      if (active.length === 0) {
        const deadTrap = i === list.length - 1 && ins.op === "unreachable";
        requireK3(p("beLoweredJoinK3", deadTrap ? 1 : 2), stage + "_unguarded_join"); // gate-lowered-join
        break;
      }
      const next = { active: [], jumps: [] };
      for (const original of active) {
        steps += 1;
        if (steps > 20000) unknown(stage + "_analysis_limit");
        const s = clone(original);
        const op = ins.op;
        if (op === "i32.const") s.stack.push(["c", ins.arg]);
        else if (op === "local.get") {
          const v = s.locals[local(ins.arg)];
          if (v === undefined) deny(stage + "_uninitialized_local");
          s.stack.push(v);
        } else if (op === "local.set") s.locals[local(ins.arg)] = pop(s);
        else if (op === "local.tee") {
          const v = pop(s);
          s.locals[local(ins.arg)] = v;
          s.stack.push(v);
        } else if (op === "i32.eqz") s.stack.push([op, pop(s)]);
        else if (BINARY.includes(op)) {
          const b = pop(s);
          const a = pop(s);
          s.stack.push([op, a, b]);
        } else if (op === "call") {
          let arity;
          if (ins.arg === "host.__result_ok" || ins.arg === "host.__result_err") arity = 1;
          else {
            const callee = module.functions.find((f) => f.name === ins.arg);
            if (!callee) deny(stage + "_invalid_call");
            arity = callee.params;
          }
          const args = [];
          for (let j = 0; j < arity; j += 1) args.unshift(pop(s));
          if (ins.arg === "host.__result_ok") s.stack.push(["ok", args[0]]);
          else if (ins.arg === "host.__result_err") {
            const h = args[0];
            if (h[0] !== "c" || h[1] < 1 || h[1] > strings.length) deny(stage + "_invalid_error_result");
            s.stack.push(["err", strings[h[1] - 1]]);
          } else s.stack.push(["call", ins.arg, ...args]);
        } else if (op === "return") {
          if (s.stack.length !== 1) deny(stage + "_invalid_return");
          done.push({ exit: "return", value: s.stack[0], conds: s.conds, tables: s.tables });
          continue;
        } else if (op === "unreachable") {
          done.push({ exit: "trap", conds: s.conds, tables: s.tables });
          continue;
        } else if (op === "nop") {
          // A no-op does not create an exit; the surrounding arm is still checked.
        } else if (op === "drop") {
          deny(stage + "_dropped_exit_value");
        } else if (op === "br") {
          transfer(s, target(labels, ins.arg), next);
          continue;
        } else if (op === "br_if") {
          const c = pop(s);
          const lab = target(labels, ins.arg);
          transfer(branchState(s, c, 1), lab, next);
          next.active.push(branchState(s, c, 0));
          continue;
        } else if (op === "br_table") {
          const c = pop(s);
          const id = tableSerial++;
          const table = { id, count: ins.targets.length };
          tables.push(table);
          if (ins.targets.length === 0) deny(stage + "_empty_branch_table");
          for (let j = 0; j <= ins.targets.length; j += 1) {
            const isDefault = j === ins.targets.length;
            const b = clone(s);
            b.conds.push([["table", c, isDefault ? "default" : j], 1]);
            if (isDefault) b.tables.push(id);
            transfer(b, target(labels, isDefault ? ins.arg : ins.targets[j]), next);
          }
          continue;
        } else if (op === "block") {
          const lab = { id: labelSerial++, kind: "block" };
          const inner = run(ins.body, s, labels.concat([lab]), depth + 1);
          const jumped = inner.jumps.filter((j) => j.label === lab.id);
          for (const j of inner.jumps) if (j.label !== lab.id) next.jumps.push(j);
          if (inner.active.length > 0 && jumped.length > 0) {
            requireK3(p("beLoweredJoinK3", 2), stage + "_unguarded_join"); // gate-block-join
          }
          for (const a of inner.active) next.active.push(a);
          for (const j of jumped) next.active.push(j.state);
          continue;
        } else if (op === "if") {
          const c = pop(s);
          const lab = { id: labelSerial++, kind: "if" };
          const yes = run(ins.yes, branchState(s, c, 1), labels.concat([lab]), depth + 1);
          const no = ins.no !== undefined
            ? run(ins.no, branchState(s, c, 0), labels.concat([lab]), depth + 1)
            : { active: [branchState(s, c, 0)], jumps: [] };

          if (ins.result) {
            if (ins.no === undefined) deny(stage + "_value_if_missing_else");
            const armValue = (arm) => {
              if (arm.jumps.length !== 0) return -1;
              return arm.active.every((a) => a.stack.length === s.stack.length + 1) ? 1 : -1;
            };
            requireK3(p("beLoweredIfK3", armValue(yes), armValue(no)), stage + "_if_fallthrough"); // gate-lowered-value-if
            // A value-producing if consumed by a later instruction is a short-circuit expression.
            if (i < list.length - 1 && yes.active.length === 1 && no.active.length === 1 &&
                same(yes.active[0].locals, s.locals) && same(no.active[0].locals, s.locals)) {
              const combined = clone(s);
              combined.stack.push(["select", c, yes.active[0].stack[s.stack.length], no.active[0].stack[s.stack.length]]);
              next.active.push(combined);
              continue;
            }
            merge(next, yes);
            merge(next, no);
            continue;
          }

          if (s.stack.length !== 0) deny(stage + "_unexpected_branch_stack");
          const yesExit = yes.active.length === 0 && yes.jumps.length === 0 ? 1 : -1;
          const noExit = ins.no === undefined || (no.active.length === 0 && no.jumps.length === 0) ? 1 : -1;
          requireK3(p("beLoweredIfK3", yesExit, noExit), stage + "_if_fallthrough"); // gate-lowered-if
          if (ins.no === undefined) {
            for (const a of no.active) next.active.push(a);
          }
          continue;
        } else {
          unknown(stage + "_unsupported_instruction");
        }
        next.active.push(s);
      }
      for (const j of next.jumps) result.jumps.push(j);
      active = next.active;
      if (active.length + done.length > 1024) unknown(stage + "_path_limit");
    }
    result.active = active;
    return result;
  }

  const locals = [];
  for (let i = 0; i < fn.params; i += 1) locals.push(["in", i]);
  for (let i = 0; i < fn.locals; i += 1) locals.push(undefined);
  const result = run(fn.body, { stack: [], locals, conds: [], tables: [] }, [{ id: labelSerial++, kind: "function" }], 0);
  if (result.jumps.length !== 0) deny(stage + "_invalid_branch_target");
  for (const s of result.active) {
    if (s.stack.length !== 1) deny(stage + "_fallthrough"); // gate-function-end
    done.push({ exit: "return", value: s.stack[0], conds: s.conds, tables: s.tables });
  }
  for (const t of tables) {
    const defaults = done.filter((d) => d.tables.includes(t.id));
    let defaultK3 = 1;
    if (defaults.length === 0) defaultK3 = -1;
    for (const d of defaults) if (!symbolicSafe(d)) defaultK3 = -1;
    requireK3(p("beLoweredTableK3", t.count, 1, defaultK3), stage + "_branch_table_default"); // gate-lowered-table
  }
  return done.map((d) => d.exit === "return"
    ? { exit: "return", value: d.value, conds: d.conds }
    : { exit: "trap", conds: d.conds });
}

function checkLoweredModule(module, analysis, p, stage) {
  const expectedImports = [];
  const usesOk = analysis.paths.some((f) => canonical(f.paths).includes('["ok",'));
  const usesErr = analysis.paths.some((f) => canonical(f.paths).includes('["err",'));
  for (const imp of module.imports) {
    if (imp === "host.__result_ok" && usesOk) expectedImports.push(imp);
    else if (imp === "host.__result_err" && usesErr) expectedImports.push(imp);
    else deny(stage + "_unexpected_import");
  }
  if (module.functions.length !== analysis.flows.length) deny(stage + "_function_count");
  const paths = [];
  for (let i = 0; i < analysis.flows.length; i += 1) {
    const f = analysis.flows[i];
    const lowered = module.functions[i];
    if (lowered.name !== f.name || lowered.params !== f.params.length) deny(stage + "_function_signature");
    const actual = executeLowered(lowered, module, f, analysis.strings, p, stage);
    checkRegions(analysis.regions.filter((r) => r.flow === f.name), actual, f.returnType, p, stage);
    requireK3(p("beBindingK3", 1, same(actual, analysis.paths[i].paths) ? 1 : 0), stage + "_branch_preservation"); // gate-lowered-preservation
    paths.push({ name: f.name, paths: actual });
  }
  return paths;
}

// --- Public verification API ---

function girMetadata(gir) {
  const copy = JSON.parse(JSON.stringify(gir, (_k, v) => v));
  delete copy.generatedAt;
  delete copy.branchControl;
  return copy;
}
function plainGir(gir) {
  return JSON.parse(JSON.stringify(gir));
}
function makeGir(source, analysis) {
  const emitted = emitVerifiedUnoptimizedGIR(analysis.parsed.ast, analysis.parsed.flows, []);
  if ((emitted.diagnostics ?? []).some((d) => d.severity === "error")) deny("gir_emission_error");
  const gir = plainGir(emitted.gir);
  // Compiler GIR v1 carries flow metadata. Attach the control-flow IR used by this proof.
  gir.branchControl = {
    schema: "galerina.branch-control.v1",
    sourceHash: sha(Buffer.from(source, "utf8")),
    flows: analysis.flows.map((f) => ({ name: f.name, params: f.params, returnType: f.returnType, body: f.body })),
  };
  return snapshot(gir);
}
function checkGir(source, analysis, input, p) {
  if (input === undefined) unknown("gir_missing");
  const gir = snapshot(input);
  if (!isObj(gir)) deny("gir_invalid");
  if (gir.branchControl === undefined) unknown("gir_branch_control_missing");
  const bc = gir.branchControl;
  closed(bc, ["schema", "sourceHash", "flows"]);
  if (bc.schema !== "galerina.branch-control.v1" || !Array.isArray(bc.flows)) deny("gir_invalid");
  requireK3(p("beBindingK3", 1, bc.sourceHash === sha(Buffer.from(source, "utf8")) ? 1 : 0), "gir_source_binding"); // gate-gir-source
  const expected = makeGir(source, analysis);
  const metadata = girMetadata(gir);
  if (gir.schemaVersion === "fungi.gir.v2") {
    const base = plainGir(expected);
    delete base.branchControl;
    // generatedAt is part of the v1 hash only when present; rebuild with the supplied timestamp.
    if (gir.generatedAt !== undefined) base.generatedAt = gir.generatedAt;
    else delete base.generatedAt;
    const aligned = plainGir(upgradeGirV1ToV2(base));
    if (!same(metadata, girMetadata(aligned))) deny("gir_metadata_mismatch");
  } else if (!same(metadata, girMetadata(expected))) {
    deny("gir_metadata_mismatch"); // gate-gir-metadata
  }
  if (bc.flows.length !== analysis.flows.length) deny("gir_function_count");
  for (let i = 0; i < bc.flows.length; i += 1) {
    const f = bc.flows[i];
    closed(f, ["name", "params", "returnType", "body"]);
    const expectedFlow = analysis.flows[i];
    if (f.name !== expectedFlow.name || !same(f.params, expectedFlow.params) || f.returnType !== expectedFlow.returnType) deny("gir_function_signature");
    const paths = executeIR(f, [], p, "gir");
    checkRegions(analysis.regions.filter((r) => r.flow === f.name), paths, f.returnType, p, "gir");
    requireK3(p("beBindingK3", 1, same(paths, analysis.paths[i].paths) ? 1 : 0), "gir_branch_preservation"); // gate-gir-preservation
  }
  return 1;
}

function guarded(fn) {
  try {
    return fn();
  } catch (e) {
    const f = failure(e);
    return receipt(f.verdict, f.reason);
  }
}

export function proveSourceBranchExits(source) {
  return guarded(() => {
    const p = policy();
    const a = analyzeSource(source, p);
    return receipt(1, "source_branch_exits_verified", {
      sourceHash: sha(Buffer.from(source, "utf8")),
      flows: a.paths.map((f) => ({ name: f.name, exits: f.paths.length })),
    });
  });
}

export function verifyBranchExitGir(source, gir) {
  return guarded(() => {
    const p = policy();
    const a = analyzeSource(source, p);
    checkGir(source, a, gir, p);
    return receipt(1, "gir_branch_exits_verified");
  });
}

export function verifyBranchExitWat(source, wat) {
  return guarded(() => {
    const p = policy();
    const a = analyzeSource(source, p);
    if (wat === undefined) unknown("wat_missing");
    checkLoweredModule(decodeWat(wat), a, p, "wat");
    return receipt(1, "wat_branch_exits_verified");
  });
}

export function verifyBranchExitWasm(source, wasm) {
  return guarded(() => {
    const p = policy();
    const a = analyzeSource(source, p);
    if (wasm === undefined) unknown("wasm_missing");
    checkLoweredModule(decodeWasm(copyBytes(wasm)), a, p, "wasm");
    return receipt(1, "wasm_branch_exits_verified");
  });
}

function captureArtifacts(artifacts) {
  if (artifacts === undefined) return undefined;
  if (!isObj(artifacts) || isProxy(artifacts)) deny("artifacts_invalid");
  const proto = Object.getPrototypeOf(artifacts);
  if (proto !== Object.prototype && proto !== null) deny("artifacts_invalid");
  const out = Object.create(null);
  for (const k of Reflect.ownKeys(artifacts)) {
    if (!["gir", "wat", "wasm"].includes(k)) deny("artifacts_unexpected_field");
    const d = Object.getOwnPropertyDescriptor(artifacts, k);
    if (!d || !("value" in d) || !d.enumerable) deny("artifacts_accessor");
    const v = d.value;
    if (v === undefined) out[k] = undefined;
    else if (k === "gir") out[k] = snapshot(v);
    else if (k === "wasm") out[k] = copyBytes(v);
    else {
      if (typeof v !== "string") deny("wat_invalid");
      out[k] = v;
    }
  }
  return out;
}

async function compileTwice(source) {
  let backend;
  try {
    backend = await import("../wasm/build-branch-exit.mjs");
  } catch {
    return unknown("compiler_unavailable");
  }
  try {
    const first = await backend.compileBranchCandidate(source);
    const second = await backend.compileBranchCandidate(source);
    return { first, second };
  } catch {
    return deny("compiler_rejected_source");
  }
}

export async function proveBranchExitLowering(source, artifacts = undefined) {
  try {
    const p = policy();
    const supplied = captureArtifacts(artifacts);
    const analysis = analyzeSource(source, p);
    const { first, second } = await compileTwice(positionalBranchSource(source, analysis, p));
    const deterministic = first.wasm.equals(second.wasm) && first.wat.equals(second.wat);
    requireK3(p("beBindingK3", 1, deterministic ? 1 : 0), "compiler_nondeterministic"); // gate-deterministic

    const checked = supplied ?? {
      gir: makeGir(source, analysis),
      wat: first.wat.toString("utf8"),
      wasm: Buffer.from(first.wasm),
    };
    const stage = (fn) => {
      try {
        fn();
        return { verdict: 1, reason: "verified" };
      } catch (e) {
        return failure(e);
      }
    };
    const gir = stage(() => checkGir(source, analysis, checked.gir, p));
    const wat = stage(() => {
      if (checked.wat === undefined) unknown("wat_missing");
      checkLoweredModule(decodeWat(checked.wat), analysis, p, "wat");
    });
    const wasm = stage(() => {
      if (checked.wasm === undefined) unknown("wasm_missing");
      checkLoweredModule(decodeWasm(checked.wasm), analysis, p, "wasm");
    });

    let binding = { verdict: 1, reason: "verified" };
    try {
      if (checked.wat === undefined || checked.wasm === undefined || checked.gir === undefined) unknown("artifact_missing");
      const backend = await import("../wasm/build-branch-exit.mjs");
      const assembled = await backend.assembleBranchWat(checked.wat);
      const equal = assembled && assembled.valid && assembled.wasm && Array.isArray(assembled.diagnostics) &&
        assembled.diagnostics.length === 0 && Buffer.from(assembled.wasm).equals(checked.wasm);
      requireK3(p("beBindingK3", 1, equal ? 1 : 0), "wat_wasm_mismatch"); // gate-wat-wasm
      const reproduced = first.wasm.equals(checked.wasm) && first.wat.toString("utf8") === checked.wat;
      requireK3(p("beBindingK3", 1, reproduced ? 1 : 0), "artifact_compiler_mismatch"); // gate-reproduced
    } catch (e) {
      binding = failure(e);
    }

    const verdict = p("beComposeK3", 1, gir.verdict, wat.verdict, wasm.verdict, binding.verdict);
    const stages = { source: { verdict: 1, reason: "verified" }, gir, wat, wasm, binding };
    let reason = "branch_exits_verified";
    if (verdict !== 1) {
      const bad = [gir, wat, wasm, binding].find((x) => x.verdict === -1) ??
        [gir, wat, wasm, binding].find((x) => x.verdict !== 1);
      reason = bad ? bad.reason : "branch_exits_rejected";
    }
    if (verdict !== 1) return receipt(verdict, reason, { stages });
    const hashes = Object.freeze({
      source: sha(Buffer.from(source, "utf8")),
      gir: computeGIRHash(checked.gir),
      wat: sha(Buffer.from(checked.wat, "utf8")),
      wasm: sha(checked.wasm),
    });
    return receipt(1, reason, {
      stages,
      hashes,
      artifacts: {
        gir: snapshot(checked.gir),
        wat: checked.wat,
        wasm: Buffer.from(checked.wasm),
      },
    });
  } catch (e) {
    const f = failure(e);
    return receipt(f.verdict, f.reason);
  }
}

// Every enforcement call re-verifies the artifacts and asks for fresh authorization.
export async function enforceBranchExitLowering(source, authorize, artifacts = undefined) {
  try {
    const proof = await proveBranchExitLowering(source, artifacts);
    let authorization = 0;
    if (proof.verdict === 1 && typeof authorize === "function") {
      try {
        const answer = await authorize(proof.hashes);
        authorization = answer === 1 || answer === 0 || answer === -1 ? answer : -1;
      } catch {
        authorization = -1;
      }
    }
    const p = policy();
    const exit = p("beEnforceK3", proof.verdict, authorization);
    return Object.freeze({
      schema: BRANCH_EXIT_SCHEMA,
      evidenceVerdict: proof.verdict,
      authorization,
      enforcementVerdict: exit,
      admit: exit === 1,
      reason: exit === 1 ? "authorized" : proof.verdict === 1 ? "authorization_withheld" : proof.reason,
    });
  } catch (e) {
    const f = failure(e);
    return Object.freeze({
      schema: BRANCH_EXIT_SCHEMA,
      evidenceVerdict: f.verdict,
      authorization: 0,
      enforcementVerdict: -1,
      admit: false,
      reason: f.reason,
    });
  }
}
