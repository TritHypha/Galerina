// Verified branch-local lowering and lexical scope checks. No compiler dependency.
import fs from "node:fs";
import { createHash } from "node:crypto";
import { isProxy } from "node:util/types";

export const BRANCH_LOCAL_LOWERING_WASM_PIN = Object.freeze({
  bytes: 386,
  sha256: "c7d3fdd200a7401c7ee8ae8355c66daf24e19db34fe5b1b0530547ec458b07b8",
  imports: 0,
});
const PINS = Object.freeze({
  "src/branch_local_lowering.fungi": "0d299fe4252088385b3fec522449aad88041aeca0acfc47363afe3f2614195e6",
  "wasm/branch_local_lowering.wat": "0f79c86b9dee57dd47b42eac6e475ef2c825d8ebc9b0702637638f32616f1cc3",
  "wasm/branch_local_lowering.wasm": "c7d3fdd200a7401c7ee8ae8355c66daf24e19db34fe5b1b0530547ec458b07b8",
});

function fail(reason) {
  throw new Error("branch-local-lowering: " + reason);
}

export function loadBranchLocalLoweringPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch");
    if (name === "wasm/branch_local_lowering.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== BRANCH_LOCAL_LOWERING_WASM_PIN.bytes) fail("artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) fail("WASM imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

function field(value, key) {
  if (value === null || typeof value !== "object" || isProxy(value) || Array.isArray(value)) fail("invalid syntax node");
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) fail("invalid syntax node");
  const d = Object.getOwnPropertyDescriptor(value, key);
  if (d === undefined) {
    if (key in value) fail("inherited field");
    return undefined;
  }
  if (!("value" in d)) fail("accessor field");
  return d.value;
}

function children(node) {
  const list = field(node, "children");
  if (list === undefined) return [];
  if (!Array.isArray(list) || isProxy(list) || Object.getPrototypeOf(list) !== Array.prototype) fail("invalid child list");
  const length = Object.getOwnPropertyDescriptor(list, "length").value;
  if (length > 65536) fail("syntax limit exceeded");
  const out = [];
  for (let i = 0; i < length; i++) {
    const d = Object.getOwnPropertyDescriptor(list, String(i));
    if (!d || !("value" in d)) fail("invalid child entry");
    out.push(d.value);
  }
  return out;
}

const DECLARATIONS = new Set(["letDecl", "mutDecl", "readonlyDecl"]);

export function branchBindingName(node) {
  const value = field(node, "value");
  if (value === undefined) return "";
  if (typeof value !== "string") fail("invalid binding name");
  return (value.split(":")[0] ?? "").trim().replace(/^(?:unsafe|safe)\s+/, "");
}

function snapshot(root) {
  let count = 0;
  const active = new Set();
  function copy(node, depth) {
    count++;
    if (count > 100000 || depth > 256) fail("syntax limit exceeded");
    if (active.has(node)) fail("cyclic syntax tree");
    const kind = field(node, "kind");
    const value = field(node, "value");
    if (typeof kind !== "string") fail("invalid syntax node");
    active.add(node);
    const out = { kind, value: typeof value === "string" ? value : "", original: node, children: children(node).map(c => copy(c, depth + 1)) };
    active.delete(node);
    return out;
  }
  return copy(root, 0);
}

const bit = value => value ? 1 : 0;

export function createBranchLocalLowering() {
  const policy = loadBranchLocalLoweringPolicy();
  const shadows = new WeakMap();
  function decide(result) {
    if (result === -1) fail("DENY");
    if (result === 0 || result === 1) return result;
    fail("invalid policy verdict");
  }
  return Object.freeze({
    needsBranchLocals(branch) {
      const tree = snapshot(branch);
      const last = tree.children[tree.children.length - 1];
      if (last === undefined) return false;
      const declared = new Set(tree.children.slice(0, -1).filter(n => DECLARATIONS.has(n.kind)).map(branchBindingName));
      let referenced = false;
      function visit(n) {
        if (n.kind === "callExpr" && n.value === "#record") {
          for (const entry of n.children) {
            if (entry.kind === "identifier") entry.children.forEach(visit);
            else visit(entry);
          }
          return;
        }
        if (n.kind === "identifier" && declared.has(n.value)) referenced = true;
        n.children.forEach(visit);
      }
      visit(last);
      return decide(policy.blBranchK3(bit(declared.size > 0), bit(referenced))) === 1;
    },
    returnsFromNested(nested) {
      return decide(policy.blNestedK3(bit(nested))) === 1;
    },
    declaration(shadow, collision) {
      const result = policy.blDeclareK3(bit(shadow), bit(collision));
      if (result === 1 || result === 2) return result;
      fail("branch binding shadows an existing binding or is malformed");
    },
    checkScope(body, outerNames) {
      const tree = snapshot(body);
      const branchNames = new Set();
      function collect(n, root) {
        if (root) {
          for (const child of n.children) collect(child, false);
          return;
        }
        if (DECLARATIONS.has(n.kind)) branchNames.add(branchBindingName(n));
        for (const child of n.children) collect(child, false);
      }
      // Only declarations below the function's root block are branch-local.
      for (const child of tree.children) {
        for (const nested of child.children) collect(nested, false);
      }
      if (branchNames.size === 0) return;

      const scopes = [new Set(outerNames)];
      const visible = name => scopes.some(s => s.has(name));
      function reference(name) {
        const result = policy.blScopeK3(bit(visible(name)), bit(branchNames.has(name)));
        if (result === 1) return;
        if (result === 0 && !branchNames.has(name)) return; // Other unresolved names remain the emitter's responsibility.
        fail("DENY: branch-local binding '" + name + "' is used outside its scope");
      }
      function scoped(names, action) {
        scopes.push(new Set(names));
        try { action(); } finally { scopes.pop(); }
      }
      function walk(n) {
        switch (n.kind) {
          case "block":
            scoped([], () => n.children.forEach(walk));
            return;
          case "letDecl":
          case "mutDecl":
          case "readonlyDecl":
            n.children.forEach(walk);
            shadows.set(n.original, visible(branchBindingName(n)));
            scopes[scopes.length - 1].add(branchBindingName(n));
            return;
          case "identifier":
            reference(n.value);
            n.children.forEach(walk);
            return;
          case "assignStmt":
            reference(n.value.trim().split(/[.\[]/)[0].trim());
            n.children.forEach(walk);
            return;
          case "callExpr":
            if (n.value === "#record") {
              for (const entry of n.children) {
                if (entry.kind === "identifier") entry.children.forEach(walk);
                else walk(entry);
              }
              return;
            }
            n.children.forEach(walk);
            return;
          case "matchArm": {
            const bindings = [];
            const leading = n.children.slice(0, -1);
            if (n.value !== "__guard__") {
              for (const entry of leading) if (entry.kind === "identifier") bindings.push(entry.value);
            }
            scoped(bindings, () => {
              if (n.value === "__guard__") n.children.forEach(walk);
              else {
                for (const entry of leading) if (entry.kind !== "identifier") walk(entry);
                const last = n.children[n.children.length - 1];
                if (last !== undefined) walk(last);
              }
            });
            return;
          }
          case "forEachStmt": {
            const name = (n.value || "item").split(":")[0].trim();
            if (n.children[0] !== undefined) walk(n.children[0]);
            scoped([name], () => n.children.slice(1).forEach(walk));
            return;
          }
          case "fnDecl":
            scoped(
              n.children.filter(c => c.kind === "paramDecl").map(branchBindingName),
              () => n.children.forEach(walk),
            );
            return;
          case "typeRef":
          case "paramDecl":
            return;
          default:
            n.children.forEach(walk);
        }
      }
      walk(tree);
    },
    shadows(node) {
      return shadows.get(node) === true;
    },
    copyShadow(from, to) {
      if (shadows.has(from)) shadows.set(to, shadows.get(from));
    },
  });
}

// A cheap structural scan keeps unrelated flows independent of this package.
export function flowNeedsBranchScopeCheck(body) {
  const stack = [];
  for (const child of body?.children ?? []) {
    for (const nested of child?.children ?? []) stack.push(nested);
  }
  const seen = new Set();
  while (stack.length > 0) {
    const n = stack.pop();
    if (n === null || typeof n !== "object" || seen.has(n)) continue;
    seen.add(n);
    if (DECLARATIONS.has(n.kind)) return true;
    if (Array.isArray(n.children)) for (const child of n.children) stack.push(child);
  }
  return false;
}

export function createBranchLocalContext(body, outerNames) {
  let policy;
  const get = () => {
    if (policy === undefined) policy = createBranchLocalLowering();
    return policy;
  };
  if (flowNeedsBranchScopeCheck(body)) get().checkScope(body, outerNames);

  const sourceNames = new Set(outerNames);
  const declarationCounts = new Map();
  {
    const stack = [body];
    const seen = new Set();
    while (stack.length > 0) {
      const n = stack.pop();
      if (n === null || typeof n !== "object" || seen.has(n)) continue;
      seen.add(n);
      if (typeof n.value === "string") {
        sourceNames.add(n.value);
        if (DECLARATIONS.has(n.kind)) {
          const name = branchBindingName(n);
          sourceNames.add(name);
          declarationCounts.set(name, (declarationCounts.get(name) ?? 0) + 1);
        }
      }
      if (Array.isArray(n.children)) for (const child of n.children) stack.push(child);
    }
  }

  return {
    nestedReturn(nested) {
      if (!nested) return false;
      return get().returnsFromNested(true);
    },
    lowerBranch(branch, ctx) {
      const stmts = branch.children ?? [];
      if (!stmts.slice(0, -1).some(n => DECLARATIONS.has(n.kind))) return ctx.emitLast(branch, ctx.vars);
      const p = get();
      if (!p.needsBranchLocals(branch)) return ctx.emitLast(branch, ctx.vars);

      const occupied = new Set();
      for (const decl of ctx.localDecls) {
        const m = /^\(local\s+\$([^\s)]+)/.exec(decl);
        if (m) occupied.add(m[1]);
      }
      for (const value of ctx.vars.values()) occupied.add(value.startsWith("$") ? value.slice(1) : value);

      const replacements = new Map();
      const declared = new Set();
      let serial = 0;
      for (const stmt of stmts.slice(0, -1)) {
        if (!DECLARATIONS.has(stmt.kind)) continue;
        const name = branchBindingName(stmt);
        if (name === "") fail("DENY: branch binding has no name");
        const shadow = p.shadows(stmt) || declared.has(name);
        const collision = occupied.has(name) || ctx.vars.has(name) || /^p[0-9]+$/.test(name) || (declarationCounts.get(name) ?? 0) > 1;
        const decision = p.declaration(shadow, collision);
        declared.add(name);
        let emitted = name;
        if (decision === 2) {
          do {
            emitted = "__branch_local_" + serial++;
          } while (occupied.has(emitted) || sourceNames.has(emitted) || ctx.vars.has(emitted));
          replacements.set(stmt, emitted);
        }
        occupied.add(emitted);
      }

      function clone(n, mapping) {
        if (n.kind === "block") {
          const local = new Map(mapping);
          return { ...n, children: (n.children ?? []).map(c => clone(c, local)) };
        }
        if (DECLARATIONS.has(n.kind)) {
          const name = branchBindingName(n);
          const kids = (n.children ?? []).map(c => clone(c, mapping));
          let value = n.value;
          if (replacements.has(n)) {
            const next = replacements.get(n);
            const colon = value.indexOf(":");
            const before = colon < 0 ? value : value.slice(0, colon);
            const after = colon < 0 ? "" : value.slice(colon);
            const prefix = /^\s*(?:(?:unsafe|safe)\s+)?/.exec(before)[0];
            value = prefix + next + before.slice(prefix.length + name.length) + after;
            mapping.set(name, next);
          } else {
            mapping.delete(name);
          }
          const out = { ...n, value, children: kids };
          p.copyShadow(n, out);
          return out;
        }
        if (n.kind === "callExpr" && n.value === "#record") {
          return {
            ...n,
            children: (n.children ?? []).map(c => c.kind === "identifier"
              ? { ...c, children: (c.children ?? []).map(x => clone(x, mapping)) }
              : clone(c, mapping)),
          };
        }
        if (n.kind === "matchArm") {
          const local = new Map(mapping);
          const kids = n.children ?? [];
          if (n.value !== "__guard__") {
            for (const entry of kids.slice(0, -1)) if (entry.kind === "identifier") local.delete(entry.value);
          }
          return {
            ...n,
            children: kids.map((c, i) => n.value !== "__guard__" && i < kids.length - 1 && c.kind === "identifier"
              ? c : clone(c, local)),
          };
        }
        if (n.kind === "forEachStmt") {
          const local = new Map(mapping);
          local.delete((n.value || "item").split(":")[0].trim());
          return { ...n, children: (n.children ?? []).map((c, i) => clone(c, i === 0 ? mapping : local)) };
        }
        const out = { ...n };
        if (n.children !== undefined) out.children = n.children.map(c => clone(c, mapping));
        if (n.kind === "identifier" && mapping.has(n.value)) out.value = mapping.get(n.value);
        if (n.kind === "assignStmt" && typeof n.value === "string") {
          const base = n.value.trim().split(/[.\[]/)[0].trim();
          if (mapping.has(base)) out.value = mapping.get(base) + n.value.trim().slice(base.length);
        }
        return out;
      }

      const lowered = replacements.size > 0 ? clone(branch, new Map()) : branch;
      const branchVars = new Map(ctx.vars);
      // A renamed binding must not be confused with a leaked binding from another branch.
      const lines = [];
      const savedTypes = ctx.saveTypes();
      try {
        ctx.emitStatements({ ...lowered, children: lowered.children.slice(0, -1) }, branchVars, lines);
        const result = ctx.emitLast(lowered, branchVars);
        return ["(block (result i32)", ...lines.map(line => "  " + line), "  " + result, ")"].join("\n");
      } finally {
        ctx.restoreTypes(savedTypes);
      }
    },
  };
}
