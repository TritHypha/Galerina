// Verified enforcement of denied response fields.
import fs from "node:fs";
import { createHash } from "node:crypto";

export const RESPONSE_DENIAL_WASM_PIN = Object.freeze({
  bytes: 729,
  sha256: "797acabb0e52db0aadb03f2411588f1011c6679aa2f63e889aa89e4b7d485bd3",
  imports: 0,
});
const PINS = Object.freeze({
  "src/response_denial.fungi": "50614784684ec20b6abe719e94104b0cd7c896c304a344e44d73c2220f874f8f",
  "wasm/response_denial.wat": "91012a5fed32070544100d832754f6055aa59b1ee3e433bebec0f9d95cfe6e40",
  "wasm/response_denial.wasm": "797acabb0e52db0aadb03f2411588f1011c6679aa2f63e889aa89e4b7d485bd3"
});

export function loadResponseDenialPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) throw new Error("response-denial: artifact pin mismatch");
    if (name === "wasm/response_denial.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== RESPONSE_DENIAL_WASM_PIN.bytes) throw new Error("response-denial: artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) throw new Error("response-denial: WASM imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

const SAFE = Object.freeze({ k: "safe" });
const unknown = reason => ({ k: "unknown", reason });
const deniedValue = field => ({ k: "denied", field });

function kids(n) {
  if (!n || typeof n !== "object") throw new Error("invalid syntax node");
  if (n.children === undefined) return [];
  if (!Array.isArray(n.children)) throw new Error("invalid syntax children");
  return n.children;
}
function isFlow(n) {
  return n && (n.kind === "pureFlowDecl" || n.kind === "flowDecl" || n.kind === "secureFlowDecl" ||
    n.kind === "guardedFlowDecl" || n.kind === "governedFlowDecl");
}
function word(s) {
  if (typeof s !== "string" || s.length === 0) return false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    const letter = (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
    if (!letter && !(i > 0 && c >= 48 && c <= 57)) return false;
  }
  return true;
}
function bindingName(raw) {
  if (typeof raw !== "string") return null;
  let s = raw.trim();
  for (const prefix of ["unsafe ", "safe ", "readonly "]) {
    if (s.startsWith(prefix)) s = s.slice(prefix.length).trim();
  }
  const colon = s.indexOf(":");
  if (colon >= 0) s = s.slice(0, colon).trim();
  return word(s) ? s : null;
}
function scalarType(raw) {
  if (typeof raw !== "string") return false;
  let s = raw.trim();
  for (const prefix of ["unsafe ", "safe ", "tainted ", "protected ", "redacted ", "secret "]) {
    if (s.startsWith(prefix)) s = s.slice(prefix.length).trim();
  }
  return ["Int", "Bool", "String", "Float", "Float32", "Float64", "Decimal", "Char", "UInt", "Int32", "Int64", "U8", "U32", "U64"].includes(s);
}
function clone(env) {
  return env.map(scope => scope.map(b => ({ name: b.name, v: b.v })));
}
function lookup(env, name) {
  for (let i = env.length - 1; i >= 0; i--) {
    for (let j = env[i].length - 1; j >= 0; j--) {
      if (env[i][j].name === name) return env[i][j];
    }
  }
  return undefined;
}
function union(a, b) {
  if (JSON.stringify(a) === JSON.stringify(b)) return a;
  const values = [];
  for (const v of [...(a.k === "union" ? a.values : [a]), ...(b.k === "union" ? b.values : [b])]) {
    if (!values.some(x => JSON.stringify(x) === JSON.stringify(v))) values.push(v);
  }
  if (values.length > 16) return unknown("too many possible values");
  return { k: "union", values };
}
function merge(a, b) {
  if (a.length !== b.length) throw new Error("inconsistent analysis scopes");
  return a.map((scope, i) => {
    const out = scope.map(binding => {
      const other = b[i].find(x => x.name === binding.name);
      return { name: binding.name, v: other ? union(binding.v, other.v) : binding.v };
    });
    for (const other of b[i]) {
      if (!scope.some(x => x.name === other.name)) out.push({ name: other.name, v: unknown("binding declared in only one branch") });
    }
    return out;
  });
}

function analyze(flow, denied, programFlows, p, invocation = null, exposed = null) {
  const ctx = invocation ?? { stack: [flow], budget: { steps: 0 } };
  let verdict = 1;
  let returns = 0;
  const findings = [];
  const combine = (a, b) => p.rdCombineK3(a, b);
  function report(v, node, message) {
    verdict = combine(verdict, v);
    if (v !== 1 && !findings.some(f => f.message === message)) {
      findings.push({ verdict: v, location: node?.location ?? flow.location, message });
    }
  }
  function tick(depth) {
    ctx.budget.steps++;
    if (ctx.budget.steps > 20000 || depth > 100) throw new Error("response analysis limit exceeded");
  }
  function deniedPath(path) {
    for (const d of denied) {
      if (path === d || path.endsWith("." + d)) return d;
    }
    return null;
  }
  function shadowed(name, env) {
    return lookup(env, name) !== undefined || programFlows.some(f => f.value === name);
  }
  function isMasked(v) {
    return v.k === "safe" && v.masked === true;
  }
  function containsDenied(v, path = "") {
    if (v.k === "denied") return v.field;
    if ((v.k === "object" || v.k === "field") && v.deniedInput !== undefined) return v.deniedInput;
    if (v.k === "record") {
      for (const f of v.fields) {
        const next = path === "" ? f.name : path + "." + f.name;
        const label = deniedPath(next);
        if (label !== null && !isMasked(f.v)) return label;
        const d = containsDenied(f.v, next);
        if (d) return d;
      }
    }
    if (v.k === "union") {
      for (const x of v.values) {
        const d = containsDenied(x, path);
        if (d) return d;
      }
    }
    return null;
  }

  // Preserve the path through which a value was extracted, including dotted denials.
  function attachPath(v, prefix) {
    if (v.k === "denied" || isMasked(v)) return v;
    const d = deniedPath(prefix);
    if (d !== null) return deniedValue(d);
    if (v.k === "object" || v.k === "field") {
      const aliases = [...(v.aliases ?? [])];
      if (v.path !== prefix && !aliases.includes(prefix)) aliases.push(prefix);
      if (aliases.length > 16) return unknown("too many field paths");
      return aliases.length > 0 ? { ...v, aliases } : v;
    }
    if (v.k === "record") {
      return { k: "record", fields: v.fields.map(f => ({ name: f.name, v: attachPath(f.v, prefix + "." + f.name) })) };
    }
    if (v.k === "union") {
      let out;
      for (const x of v.values) {
        const y = attachPath(x, prefix);
        out = out === undefined ? y : union(out, y);
      }
      return out ?? unknown("empty union");
    }
    return v;
  }
  function attachLocal(v, name) {
    if (v.k === "safe") return v;
    return attachPath(v, name);
  }

  function release(v, node, path = "") {
    if (v.k === "record") {
      for (const f of v.fields) {
        const next = path === "" ? f.name : path + "." + f.name;
        const d = deniedPath(next);
        const masked = f.v.k === "safe" && f.v.masked === true ? 1 : 0;
        const fieldVerdict = p.rdFieldK3(d === null ? 0 : 1, masked, 1);
        if (fieldVerdict !== 1) report(fieldVerdict, node, "returns field '" + d + "' which is denied by contract.response.denies");
        release(f.v, node, next);
      }
      return;
    }
    if (v.k === "union") {
      for (const x of v.values) release(x, node, path);
      return;
    }
    const code = v.k === "safe" ? 1 : v.k === "denied" ? 2 : v.k === "unknown" ? 3 : v.k === "object" ? 4 : 0;
    const r = p.rdReleaseK3(code);
    if (r !== 1) {
      if (v.k === "denied") report(r, node, "returns field '" + v.field + "' which is denied by contract.response.denies");
      else report(r, node, "cannot verify that the returned value excludes fields denied by contract.response.denies" +
        (v.reason ? " (" + v.reason + ")" : v.k === "object" ? " (whole object '" + v.path + "')" : ""));
    }
  }

  function project(base, name) {
    if (base.k === "union") {
      let out;
      for (const x of base.values) {
        const y = project(x, name);
        out = out === undefined ? y : union(out, y);
      }
      return out ?? unknown("empty union");
    }
    if (base.k === "denied") return base;
    if (base.k === "record") {
      const fields = base.fields.filter(f => f.name === name);
      if (fields.length !== 1) return unknown("record field '" + name + "' is unavailable or duplicated");
      const d = deniedPath(name);
      if (d !== null && !(fields[0].v.k === "safe" && fields[0].v.masked === true)) return deniedValue(d);
      return attachPath(fields[0].v, name);
    }
    if (base.k === "object" || base.k === "field") {
      if (base.deniedInput !== undefined) return deniedValue(base.deniedInput);
      const path = base.path + "." + name;
      const aliases = (base.aliases ?? []).map(a => a + "." + name);
      for (const candidate of [path, ...aliases]) {
        const d = deniedPath(candidate);
        if (d !== null) return deniedValue(d);
      }
      if (base.unverifiedInput !== undefined) return unknown(base.unverifiedInput);
      return aliases.length > 0 ? { k: "field", path, aliases } : { k: "field", path };
    }
    if (base.k === "safe") {
      const d = deniedPath(name);
      return d === null ? unknown("member access on a scalar value") : deniedValue(d);
    }
    const d = deniedPath(name);
    return d === null ? unknown(base.reason ?? "unknown member access") : deniedValue(d);
  }

  // Field projections are releasable; convert them at the release boundary.
  function releasable(v) {
    if (v.k === "field") return SAFE;
    if (v.k === "record") return { k: "record", fields: v.fields.map(f => ({ name: f.name, v: releasable(f.v) })) };
    if (v.k === "union") return { k: "union", values: v.values.map(releasable) };
    return v;
  }
  function explicitRecords(v) {
    if (v.k === "record") return true;
    if (v.k === "union") return v.values.length > 0 && v.values.every(explicitRecords);
    return false;
  }
  function checkExposure(v, node, path = "") {
    if (v.k === "union") {
      if (v.values.length === 0) report(0, node, "cannot verify that the returned value contains only fields listed in contract.response.exposes (empty union)");
      for (const x of v.values) checkExposure(x, node, path);
      return;
    }
    if (v.k === "record") {
      for (const field of v.fields) {
        const next = path === "" ? field.name : path + "." + field.name;
        const listed = exposed.some(e => next === e || next.startsWith(e + ".")) ? 1 : 0;
        const container = exposed.some(e => e.startsWith(next + ".")) ? 1 : 0;
        const decision = p.rdExposeK3(listed, container, explicitRecords(field.v) ? 1 : 0);
        if (decision === -1) report(-1, node, "returns field '" + next + "' which is not listed in contract.response.exposes");
        else if (decision !== 1) report(decision === 0 ? 0 : -1, node, "cannot verify that the returned field '" + next + "' contains only fields listed in contract.response.exposes");
        checkExposure(field.v, node, next);
      }
      return;
    }
    if (path === "") {
      report(0, node, "cannot verify that the returned value contains only fields listed in contract.response.exposes (expected an explicit record)");
    }
  }
  function output(v, node) {
    release(releasable(v), node);
    if (exposed !== null) checkExposure(v, node);
  }

  function argument(n, env, depth) {
    if (n.kind === "identifier" && kids(n).length > 0) {
      if (kids(n).length !== 1) return { label: n.value, v: unknown("invalid named argument") };
      return { label: n.value, v: expr(kids(n)[0], env, depth + 1) };
    }
    return { label: null, v: expr(n, env, depth + 1) };
  }

  function wrapped(args, env, depth, node) {
    const values = [];
    for (const a of args) {
      const arg = argument(a, env, depth);
      if (arg.label !== null) values.push({ k: "record", fields: [{ name: arg.label, v: arg.v }] });
      else values.push(arg.v);
    }
    if (values.length === 0) return unknown("empty response wrapper");
    let out = values[0];
    for (let i = 1; i < values.length; i++) out = { k: "union", values: [out, values[i]] };
    return out;
  }

  function isResponseCall(n, env) {
    const c = kids(n);
    return n.kind === "callExpr" && n.callStyle === "method" && c[0]?.kind === "identifier" &&
      c[0].value === "Response" && kids(c[0]).length === 0 && !shadowed("Response", env);
  }

  function convert(v) {
    if (v.k === "union") {
      if (v.values.length === 0) return unknown("empty union");
      let out = SAFE;
      for (const x of v.values) {
        const y = convert(x);
        if (y.k === "denied") return y;
        if (y.k !== "safe") out = y;
      }
      return out;
    }
    const code = v.k === "safe" ? 1 : v.k === "denied" ? 2 : v.k === "unknown" ? 3 :
      v.k === "object" ? 4 : v.k === "field" ? 5 : 6;
    const decision = p.rdConvertK3(code);
    if (decision === 1) return SAFE;
    if (v.k === "denied") return v;
    return unknown("conversion of an unverified value");
  }

  // Whole input objects and unknown values may carry denied data into an external result.
  function unverifiedInput(v) {
    if (v.k === "object") {
      if (v.unverifiedInput !== undefined) return v.unverifiedInput;
      if (v.inputObject === true) return "external call received whole input object '" + v.path + "'";
      return null;
    }
    if (v.k === "unknown") return v.reason ?? "external call received an unknown value";
    if (v.k === "record") {
      for (const f of v.fields) {
        const reason = unverifiedInput(f.v);
        if (reason !== null) return reason;
      }
    }
    if (v.k === "union") {
      for (const x of v.values) {
        const reason = unverifiedInput(x);
        if (reason !== null) return reason;
      }
    }
    return null;
  }

  function callHelper(n, callee, args, env) {
    const fail = reason => {
      report(0, n, "cannot verify helper '" + String(callee) + "' (" + reason + ")");
      return unknown(reason);
    };
    if (lookup(env, callee)) return fail("helper is shadowed by a local binding");
    if (n.callStyle !== undefined) return fail("unsupported helper call");
    const matches = programFlows.filter(f => f.value === callee);
    const helper = matches[0];
    const active = helper !== undefined && ctx.stack.includes(helper) ? 1 : 0;
    const decision = p.rdHelperK3(matches.length, active, ctx.stack.length - 1);
    if (decision !== 1) {
      if (active === 1) return fail("recursive helper call");
      if (matches.length !== 1) return fail("helper declaration is missing or ambiguous");
      return fail("helper call depth limit exceeded");
    }
    const params = kids(helper).filter(x => x.kind === "paramDecl");
    if (params.length !== args.length) return fail("helper argument count does not match");
    const names = params.map(x => bindingName(x.value));
    for (let i = 0; i < names.length; i++) {
      if (names[i] === null || names.indexOf(names[i]) !== i) return fail("invalid helper parameters");
    }
    const bound = [];
    let named = false;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      let index = i;
      if (a.label !== null) {
        named = true;
        index = names.indexOf(a.label);
      } else if (named) return fail("positional argument follows a named argument");
      if (index < 0 || bound[index] !== undefined) return fail("unknown or duplicate helper argument");
      bound[index] = a.v;
    }
    for (let i = 0; i < params.length; i++) {
      if (bound[i] === undefined) return fail("missing helper argument");
    }
    const sub = { stack: [...ctx.stack, helper], budget: ctx.budget, values: [], bound };
    const result = analyze(helper, denied, programFlows, p, sub, exposed);
    verdict = combine(verdict, result.verdict);
    for (const f of result.findings) {
      if (!findings.some(x => x.message === f.message)) findings.push(f);
    }
    if (result.verdict !== 1) return unknown("helper '" + String(callee) + "' could not be verified");
    if (sub.values.length === 0) return fail("helper has no verifiable return");
    let out = sub.values[0];
    for (let i = 1; i < sub.values.length; i++) out = union(out, sub.values[i]);
    return out;
  }

  function updateRecord(base, updates) {
    if (base.k === "denied") return base;
    if (base.k === "union") {
      let out;
      for (const x of base.values) {
        const y = updateRecord(x, updates);
        out = out === undefined ? y : union(out, y);
      }
      return out ?? unknown("empty union");
    }
    if (base.k !== "record") {
      const d = containsDenied(base);
      if (d !== null) return deniedValue(d);
      return unknown("record update of an unverified value");
    }
    let fields = base.fields.map(f => ({ name: f.name, v: f.v }));
    for (const u of updates) {
      if (u.spread) {
        if (u.v.k !== "record") {
          const d = containsDenied(u.v);
          return d !== null ? deniedValue(d) : unknown("record spread of an unverified value");
        }
        const merged = updateRecord({ k: "record", fields }, u.v.fields.map(f => ({ spread: false, name: f.name, v: f.v })));
        if (merged.k !== "record") return merged;
        fields = merged.fields;
      } else {
        fields = fields.filter(f => f.name !== u.name);
        fields.push({ name: u.name, v: u.v });
      }
    }
    return { k: "record", fields };
  }

  function expr(n, env, depth = 0) {
    tick(depth);
    const c = kids(n);
    switch (n.kind) {
      case "numberLiteral":
      case "boolLiteral":
      case "charLiteral":
        return SAFE;
      case "stringLiteral":
        if (typeof n.value === "string" && (n.value.includes("$" + "{") || n.value.includes("#" + "{")))
          return unknown("interpolated string");
        return SAFE;
      case "identifier": {
        if (c.length > 0) return unknown("unexpected labeled value");
        const b = lookup(env, n.value);
        if (b) return b.v;
        const d = typeof n.value === "string" ? deniedPath(n.value) : null;
        if (d !== null) return deniedValue(d);
        return unknown("unresolved value '" + String(n.value) + "'");
      }
      case "memberExpr": {
        if (c.length !== 1 || typeof n.value !== "string") return unknown("invalid member access");
        let base;
        if (c[0].kind === "identifier" && kids(c[0]).length === 0 && !lookup(env, c[0].value)) {
          const root = c[0].value;
          const d = deniedPath(root);
          base = d !== null ? deniedValue(d) : { k: "object", path: root };
        } else base = expr(c[0], env, depth + 1);
        return project(base, n.value);
      }
      case "errorPropagation":
        if (c.length !== 1) return unknown("invalid error propagation");
        return expr(c[0], env, depth + 1);
      case "listLiteral": {
        let out;
        for (const item of c) {
          const v = expr(item, env, depth + 1);
          out = out === undefined ? v : union(out, v);
        }
        return out ?? SAFE;
      }
      case "unaryExpr":
      case "binaryExpr": {
        let result = SAFE;
        for (const item of c) {
          const v = expr(item, env, depth + 1);
          const d = containsDenied(v);
          if (d !== null) return deniedValue(d);
          const parts = v.k === "union" ? v.values : [v];
          for (const part of parts) {
            if (part.k !== "safe" && part.k !== "field") result = unknown("operation on an unverified value");
          }
        }
        return result;
      }
      case "callExpr": {
        if (n.value === "#record") {
          const fields = [];
          for (const f of c) {
            if (f.kind !== "identifier" || !word(f.value) || kids(f).length !== 1)
              return unknown("unsupported record field");
            fields.push({ name: f.value, v: expr(kids(f)[0], env, depth + 1) });
          }
          return { k: "record", fields };
        }
        const method = n.callStyle === "method";
        if (isResponseCall(n, env)) {
          if (!["ok", "okJson", "created", "err", "error", "json"].includes(n.value))
            return unknown("unsupported response constructor");
          const v = wrapped(c.slice(1), env, depth, n);
          output(v, n);
          return v;
        }
        if (!method && (n.value === "Ok" || n.value === "Err" || n.value === "Some") && !shadowed(n.value, env)) {
          return wrapped(c, env, depth, n);
        }
        if (!method && (n.value === "redact" || n.value === "seal") && !shadowed(n.value, env)) {
          if (c.length !== 1) return unknown("invalid redaction call");
          expr(c[0], env, depth + 1);
          return { k: "safe", masked: true };
        }
        if (n.value === "#record-update") {
          if (c.length === 0 || c[0].kind !== "identifier" || c[0].value !== "#spread" || kids(c[0]).length !== 1)
            return unknown("invalid record update");
          const base = expr(kids(c[0])[0], env, depth + 1);
          const updates = [];
          for (const f of c.slice(1)) {
            if (f.kind !== "identifier" || kids(f).length !== 1) return unknown("unsupported record update");
            if (f.value === "#spread") updates.push({ spread: true, v: expr(kids(f)[0], env, depth + 1) });
            else if (word(f.value)) updates.push({ spread: false, name: f.value, v: expr(kids(f)[0], env, depth + 1) });
            else return unknown("unsupported record update");
          }
          return updateRecord(base, updates);
        }
        if (method && (n.value === "toString" || n.value === "length") && c.length === 1) {
          const base = expr(c[0], env, depth + 1);
          const d = containsDenied(base);
          if (d !== null) return deniedValue(d);
          return convert(base);
        }
        const args = c.map(a => argument(a, env, depth));
        if (!method && typeof n.value === "string") {
          const callee = n.value.startsWith("step:") ? n.value.slice(5) : n.value;
          if (programFlows.some(f => f.value === callee)) return callHelper(n, callee, args, env);
        }
        let unverified = null;
        for (let i = 0; i < args.length; i++) {
          const a = args[i];
          let d = containsDenied(a.v);
          if (d === null && a.label !== null && !isMasked(a.v)) d = deniedPath(a.label);
          if (d !== null) {
            // An external result derived from denied data remains denied in every projection.
            return { k: "object", path: String(n.value), deniedInput: d };
          }
          const receiver = method && i === 0 && c[0].kind === "identifier" &&
            kids(c[0]).length === 0 && !lookup(env, c[0].value);
          if (!receiver && unverified === null) unverified = unverifiedInput(a.v);
        }
        if (unverified !== null) return { k: "object", path: String(n.value), unverifiedInput: unverified };
        return { k: "object", path: String(n.value) };
      }
      case "matchExpr": {
        if (c.length < 2) return unknown("invalid match");
        const subject = expr(c[0], env, depth + 1);
        let merged;
        let result;
        for (const arm of c.slice(1)) {
          if (arm.kind !== "matchArm") return unknown("invalid match arm");
          const ac = kids(arm);
          if (ac.length < 1 || ac.length > 2) return unknown("invalid match arm");
          const branch = clone(env);
          branch.push([]);
          if (ac.length === 2) {
            const binding = ac[0];
            if (binding.kind !== "identifier" || !word(binding.value)) return unknown("invalid match binding");
            // A wrapper stores its payload directly, so the binding carries the matched value.
            branch[branch.length - 1].push({ name: binding.value, v: subject });
          }
          const body = ac[ac.length - 1];
          let v;
          if (body.kind === "block" && body.value === "(expr)") {
            const bc = kids(body);
            v = bc.length === 1 ? expr(bc[0], branch, depth + 1) : unknown("invalid match expression");
          } else if (body.kind === "block") {
            for (const s of kids(body)) stmt(s, branch, depth + 1);
            v = unknown("match block without an expression");
          } else if (body.kind === "returnStmt") {
            stmt(body, branch, depth + 1);
            v = undefined;
          } else if (body.kind === "letDecl" || body.kind === "mutDecl" || body.kind === "assignStmt") {
            stmt(body, branch, depth + 1);
            v = unknown("match statement without an expression");
          } else {
            v = expr(body, branch, depth + 1);
          }
          branch.pop();
          merged = merged === undefined ? branch : merge(merged, branch);
          if (v !== undefined) result = result === undefined ? v : union(result, v);
        }
        if (merged !== undefined) env.splice(0, env.length, ...merged);
        return result ?? unknown("match without a value");
      }
      default:
        return unknown("unsupported expression '" + String(n.kind) + "'");
    }
  }

  function stmt(n, env, depth = 0) {
    tick(depth);
    const c = kids(n);
    switch (n.kind) {
      case "block": {
        if (n.value === "(expr)") {
          for (const e of c) expr(e, env, depth + 1);
          return;
        }
        env.push([]);
        for (const s of c) stmt(s, env, depth + 1);
        env.pop();
        return;
      }
      case "letDecl":
      case "mutDecl":
      case "readonlyDecl": {
        const name = bindingName(n.value);
        if (name === null || c.length !== 1) {
          report(0, n, "cannot verify a local binding in a flow with denied response fields");
          return;
        }
        const v = attachLocal(expr(c[0], env, depth + 1), name);
        const scope = env[env.length - 1];
        const existing = scope.find(b => b.name === name);
        if (existing) existing.v = v;
        else scope.push({ name, v });
        return;
      }
      case "assignStmt": {
        const b = lookup(env, n.value);
        if (!b || c.length !== 1) {
          report(0, n, "cannot verify an assignment in a flow with denied response fields");
          return;
        }
        b.v = attachLocal(expr(c[0], env, depth + 1), b.name);
        return;
      }
      case "returnStmt": {
        returns++;
        if (c.length !== 1) {
          report(0, n, "cannot verify a return in a flow with denied response fields");
          return;
        }
        const v = expr(c[0], env, depth + 1);
        if (invocation !== null) {
          invocation.values.push(v);
          return;
        }
        if (v.k === "object" && v.deniedInput) output(deniedValue(v.deniedInput), n);
        else output(v, n);
        return;
      }
      case "ifStmt": {
        if (c.length < 2 || c.length > 3) {
          report(0, n, "cannot verify a conditional in a flow with denied response fields");
          return;
        }
        expr(c[0], env, depth + 1);
        const first = clone(env);
        stmt(c[1], first, depth + 1);
        const second = clone(env);
        if (c.length === 3) stmt(c[2], second, depth + 1);
        env.splice(0, env.length, ...merge(first, second));
        return;
      }
      case "whileStmt": {
        if (c.length !== 2) {
          report(0, n, "cannot verify a loop in a flow with denied response fields");
          return;
        }
        for (let i = 0; i < 5; i++) {
          expr(c[0], env, depth + 1);
          const branch = clone(env);
          stmt(c[1], branch, depth + 1);
          const next = merge(env, branch);
          const same = JSON.stringify(next) === JSON.stringify(env);
          env.splice(0, env.length, ...next);
          if (same) return;
        }
        report(0, n, "cannot verify a loop in a flow with denied response fields");
        return;
      }
      case "matchExpr":
        expr(n, env, depth + 1);
        return;
      case "computeTargetBlock":
        return;
      case "identifier":
        if (typeof n.value === "string" && n.value.startsWith("emit:") && c.length === 0) return;
        report(0, n, "cannot verify a statement in a flow with denied response fields");
        return;
      default:
        report(0, n, "cannot verify statement '" + String(n.kind) + "' in a flow with denied response fields");
    }
  }

  const children = kids(flow);
  const env = [[]];
  const parameters = children.filter(c => c.kind === "paramDecl");
  for (let paramIndex = 0; paramIndex < parameters.length; paramIndex++) {
    const param = parameters[paramIndex];
    const name = bindingName(param.value);
    if (name === null) {
      report(0, param, "cannot verify a parameter in a flow with denied response fields");
      continue;
    }
    if (invocation !== null) {
      const actual = invocation.bound[paramIndex];
      env[0].push({ name, v: actual === undefined ? unknown("missing helper argument") : attachPath(actual, name) });
      continue;
    }
    const type = kids(param).find(c => c.kind === "typeRef");
    const d = deniedPath(name);
    const v = d !== null ? deniedValue(d) :
      type && scalarType(type.value) ? SAFE : { k: "object", path: name, inputObject: true };
    env[0].push({ name, v });
  }
  const bodies = children.filter(c => c.kind === "block");
  if (bodies.length !== 1) {
    report(0, flow, "cannot verify the body of a flow with denied response fields");
  } else {
    stmt(bodies[0], env, depth0());
  }
  verdict = p.rdFinishK3(verdict, returns);
  if (verdict !== 1 && findings.length === 0)
    findings.push({ verdict, location: flow.location, message: "cannot verify a return in a flow with denied response fields" });
  return { verdict, exit: p.rdExitK3(verdict), findings };
}
function depth0() { return 0; }

export function checkResponseDenials(program) {
  const diagnostics = [];
  let policy;
  try {
    const flows = [];
    const stack = [program];
    let visited = 0;
    while (stack.length > 0) {
      const n = stack.pop();
      if (!n || typeof n !== "object") continue;
      if (++visited > 100000) throw new Error("program analysis limit exceeded");
      if (isFlow(n)) flows.push(n);
      if (n.kind === "contractDecl") continue;
      for (const c of kids(n)) stack.push(c);
    }
    flows.reverse();
    for (const flow of flows) {
      const denied = [];
      let exposed = null;
      let invalidExposure = false;
      for (const contract of kids(flow).filter(c => c.kind === "contractDecl")) {
        for (const section of kids(contract)) {
          if (section.kind === "identifier" && section.value === "response:block") {
            for (const entry of kids(section)) {
              if (entry.kind === "identifier" && typeof entry.value === "string" && entry.value.startsWith("denies:"))
                denied.push(entry.value.slice(7));
              if (entry.kind === "identifier" && typeof entry.value === "string" && entry.value.startsWith("exposes:")) {
                if (exposed === null) exposed = [];
                if (entry.value === "exposes:block") {
                  if (!Array.isArray(entry.children) || entry.children.length !== 0) invalidExposure = true;
                } else {
                  const name = entry.value.slice(8);
                  if (name.split(".").every(word)) exposed.push(name);
                  else invalidExposure = true;
                }
              } else if (entry.kind === "identifier" && entry.value === "unsupported:response-contract") {
                if (exposed === null) exposed = [];
                invalidExposure = true;
              }
            }
          }
        }
      }
      if (denied.length === 0 && exposed === null) continue;
      if (policy === undefined) policy = loadResponseDenialPolicy();
      let result;
      try {
        if (invalidExposure) throw new Error("invalid contract.response.exposes declaration");
        result = analyze(flow, denied, flows, policy, null, exposed);
      } catch (error) {
        result = { verdict: 0, exit: -1, findings: [{ verdict: 0, location: flow.location, message: "cannot verify denied response fields (" + error.message + ")" }] };
      }
      if (result.exit !== 1) {
        for (const f of result.findings) {
          diagnostics.push({
            code: "FUNGI-GOV-003",
            name: f.verdict === -1 ? (f.message.includes("which is not listed in contract.response.exposes") ? "UNEXPOSED_DATA_IN_RESPONSE" : "PROTECTED_DATA_IN_RESPONSE") : "RESPONSE_DENIAL_UNVERIFIED",
            severity: "error",
            message: "Flow '" + String(flow.value) + "' " + f.message + ".",
            location: f.location,
            suggestedFix: "Remove the denied field, return an explicit record of allowed fields, or use redact().",
            verdict: f.verdict,
          });
        }
      }
    }
  } catch (error) {
    diagnostics.push({
      code: "FUNGI-GOV-003",
      name: "RESPONSE_DENIAL_UNVERIFIED",
      severity: "error",
      message: "Cannot verify denied response fields (" + error.message + ").",
      verdict: 0,
    });
  }
  return diagnostics;
}
