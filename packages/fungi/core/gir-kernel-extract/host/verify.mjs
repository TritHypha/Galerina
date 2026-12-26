// Independent correspondence check between compiler syntax and extracted instructions.
import { OP, children, literal, localName, refuse, k3Helper, validName } from "./compiler.mjs";

const operators = new Map([
  ["+", 3], ["-", 4], ["*", 5],
  ["<", 7], ["<=", 8], [">", 9], [">=", 10], ["==", 11], ["!=", 12],
]);

export function verifyCorrespondence(policy, context, code) {
  let cursor = 0;
  const inputCount = context.root.params.length;
  const used = [context.root.name];

  function take(op, a = 0, b = 0, c = 0) {
    if (cursor >= code.length) refuse(-1, "extraction-mismatch");
    const index = cursor++;
    const actual = code[index];
    const expected = [op, a, b, c];
    for (let i = 0; i < 4; i++) {
      if (policy.geSameK3(expected[i], actual[i]) !== 1) refuse(-1, "extraction-mismatch");
    }
    return inputCount + index;
  }

  function call(f, args, stack, depth) {
    if (stack.includes(f.name)) refuse(-1, "recursive-call");
    if (stack.length >= 8 || depth > 32) refuse(0, "kernel-limit");
    if (!used.includes(f.name)) used.push(f.name);
    const isRoot = stack.length === 0;
    const slot = isRoot ? -1 : take(OP.slot);
    const scope = {
      stack: [...stack, f.name],
      slot,
      names: new Set(f.params),
      pending: [],
    };
    const env = new Map();
    f.params.forEach((p, i) => env.set(p, args[i]));
    if (!statements(f.body, env, scope, depth + 1)) refuse(-1, "missing-exit");
    for (const p of scope.pending) {
      if (policy.geSameK3(cursor, code[p][3]) !== 1) refuse(-1, "extraction-mismatch");
    }
    return slot;
  }

  function expr(n, env, scope, depth) {
    if (depth > 32) refuse(0, "kernel-limit");
    if (!n || typeof n !== "object") refuse(-1, "invalid-expression");
    const c = children(n);
    const constant = literal(n);
    if (constant.known) return take(OP.const, constant.value);
    switch (n.kind) {
      case "identifier":
        if (c.length === 0 && env.has(n.value)) return env.get(n.value);
        return refuse(0, "unsupported-identifier");
      case "unaryExpr":
        if (n.value === "-" && c.length === 1) return take(OP.neg, expr(c[0], env, scope, depth + 1));
        return refuse(0, "unsupported-expression");
      case "binaryExpr": {
        if (c.length !== 2 || !operators.has(n.value)) return refuse(0, "unsupported-expression");
        const left = expr(c[0], env, scope, depth + 1);
        const right = expr(c[1], env, scope, depth + 1);
        return take(operators.get(n.value), left, right);
      }
      case "callExpr": {
        if (!validName(n.value)) return refuse(0, "unsupported-expression");
        if (env.has(n.value)) return refuse(-1, "invalid-call");
        const helper = context.flow(n.value);
        if (c.length !== helper.params.length) return refuse(-1, "invalid-call");
        const args = [];
        for (const a of c) args.push(expr(a, env, scope, depth + 1));
        return call(helper, args, scope.stack, depth + 1);
      }
      default:
        return refuse(0, "unsupported-expression");
    }
  }

  function exit(n, env, scope, depth) {
    const c = children(n);
    if (c.length !== 1) refuse(-1, "invalid-return");
    const value = expr(c[0], env, scope, depth + 1);
    if (scope.slot === -1) take(OP.ret, value);
    else {
      const index = cursor;
      take(OP.yield, scope.slot, value, cursor < code.length ? code[cursor][3] : 0);
      scope.pending.push(index);
    }
    return true;
  }

  function branchBody(n, env, scope, depth, allowReturn) {
    let ended;
    if (n?.kind === "block") ended = statements(n, new Map(env), scope, depth + 1);
    else if (allowReturn && n?.kind === "returnStmt") ended = exit(n, env, scope, depth + 1);
    else return refuse(0, "unsupported-branch");
    if (!ended) refuse(-1, "missing-exit");
    return true;
  }

  function conditional(condition) {
    const index = cursor;
    take(OP.branch, condition, index < code.length ? code[index][2] : 0);
    return index;
  }

  function close(index) {
    if (policy.geSameK3(cursor, code[index][2]) !== 1) refuse(-1, "extraction-mismatch");
  }

  function statements(n, env, scope, depth) {
    if (depth > 32) refuse(0, "kernel-limit");
    if (n?.kind !== "block") return refuse(0, "unsupported-statement");
    const list = children(n);
    for (let j = 0; j < list.length; j++) {
      const s = list[j];
      const c = children(s);
      let ended = false;
      if (s.kind === "letDecl" && c.length === 1) {
        const name = localName(s);
        if (scope.names.has(name)) refuse(-1, "duplicate-binding");
        const value = expr(c[0], env, scope, depth + 1);
        scope.names.add(name);
        env.set(name, value);
      } else if (s.kind === "returnStmt" && c.length === 1) {
        ended = exit(s, env, scope, depth);
      } else if (s.kind === "ifStmt" && (c.length === 2 || c.length === 3)) {
        const condition = expr(c[0], env, scope, depth + 1);
        const index = conditional(condition);
        branchBody(c[1], env, scope, depth, false);
        close(index);
        if (c.length === 3) {
          branchBody(c[2], env, scope, depth, false);
          ended = true;
        }
      } else if (s.kind === "matchExpr" && c.length >= 2) {
        const value = expr(c[0], env, scope, depth + 1);
        const patterns = [];
        for (let i = 1; i < c.length; i++) {
          const a = c[i];
          if (a.kind !== "matchArm" || children(a).length !== 1) refuse(-1, "invalid-match");
          let index = -1;
          if (i === c.length - 1) {
            if (a.value !== "_") refuse(-1, "invalid-match");
          } else {
            if (typeof a.value !== "string" || !/^(0|[1-9][0-9]{0,9})$/.test(a.value)) refuse(0, "unsupported-match");
            const p = Number(a.value);
            if (p > 2147483647 || patterns.includes(p)) refuse(-1, "invalid-match");
            patterns.push(p);
            const constant = take(OP.const, p);
            index = conditional(take(OP.eq, value, constant));
          }
          branchBody(children(a)[0], env, scope, depth, true);
          if (index !== -1) close(index);
        }
        ended = true;
      } else {
        refuse(0, "unsupported-statement");
      }
      if (ended) {
        if (j !== list.length - 1) refuse(-1, "unreachable-statement");
        return true;
      }
    }
    return false;
  }

  call(context.root, context.root.params.map((_, i) => i), [], 0);
  if (cursor !== code.length) refuse(-1, "extraction-mismatch");
  return used;
}

// Verify types, forward control flow and definite initialization on every path.
export function verifyStructure(policy, code, inputCount) {
  const count = code.length;
  if (policy.geRangeK3(count, 1, 256) !== 1) refuse(-1, "invalid-kernel");
  const incoming = Array.from({ length: count }, () => undefined);
  incoming[0] = new Set(Array.from({ length: inputCount }, (_, i) => i));
  const types = Array(inputCount + count).fill(0);
  for (let i = 0; i < inputCount; i++) types[i] = 1;

  function propagate(destination, state) {
    if (destination < 0 || destination >= count) refuse(-1, "invalid-kernel");
    if (incoming[destination] === undefined) incoming[destination] = new Set(state);
    else {
      for (const r of incoming[destination]) {
        if (!state.has(r)) incoming[destination].delete(r);
      }
    }
  }

  let branches = 0;
  for (let pc = 0; pc < count; pc++) {
    const state = incoming[pc];
    if (state === undefined) refuse(-1, "unreachable-instruction");
    const [op, a, b, c] = code[pc];
    const next = new Set(state);
    const output = inputCount + pc;
    const requireValue = (ref, type) => {
      const actual = ref >= 0 && ref < types.length ? (types[ref] === 3 ? 1 : types[ref]) : 0;
      if (policy.geReferenceK3(ref, pc, inputCount, state.has(ref) ? 1 : 0, actual, type) !== 1) {
        refuse(-1, "invalid-reference");
      }
    };
    const jump = destination => {
      if (policy.geJumpK3(pc, destination, count) !== 1) refuse(-1, "invalid-jump");
    };
    let falls = true;
    if (op === OP.const) {
      if (b !== 0 || c !== 0) refuse(-1, "invalid-kernel");
      types[output] = 1;
    } else if (op === OP.copy || op === OP.neg) {
      if (b !== 0 || c !== 0) refuse(-1, "invalid-kernel");
      requireValue(a, 1);
      types[output] = 1;
    } else if (op >= OP.add && op <= OP.mul || op >= OP.lt && op <= OP.ne) {
      if (c !== 0) refuse(-1, "invalid-kernel");
      requireValue(a, 1);
      requireValue(b, 1);
      types[output] = op >= OP.lt ? 2 : 1;
    } else if (op === OP.branch) {
      if (c !== 0) refuse(-1, "invalid-kernel");
      requireValue(a, 2);
      jump(b);
      branches++;
      propagate(b, next);
    } else if (op === OP.jump) {
      if (b !== 0 || c !== 0) refuse(-1, "invalid-kernel");
      jump(a);
      branches++;
      propagate(a, next);
      falls = false;
    } else if (op === OP.ret) {
      if (b !== 0 || c !== 0) refuse(-1, "invalid-kernel");
      requireValue(a, 1);
      falls = false;
    } else if (op === OP.slot) {
      if (a !== 0 || b !== 0 || c !== 0) refuse(-1, "invalid-kernel");
      types[output] = 3;
    } else if (op === OP.yield) {
      const slotType = a >= 0 && a < types.length ? types[a] : 0;
      if (policy.geSlotK3(a, pc, inputCount, slotType) !== 1) refuse(-1, "invalid-reference");
      requireValue(b, 1);
      jump(c);
      next.add(a);
      propagate(c, next);
      falls = false;
    } else {
      refuse(-1, "invalid-kernel");
    }
    if (types[output] === 1 || types[output] === 2) next.add(output);
    if (falls) propagate(pc + 1, next);
  }
  return branches;
}

// Independently verify the optional K3 description against the selected compiler flow.
export function verifyK3(policy, context, claimed) {
  const root = context.root;
  const nodes = claimed.nodes;
  const inputCount = root.params.length;
  for (let i = 0; i < nodes.length; i++) {
    const [op, left, right] = nodes[i];
    if (policy.geK3NodeK3(op, left, right, inputCount + i) !== 1) refuse(-1, "k3-mismatch");
  }

  // Build the expected description by scanning statements and expressions in source order.
  const bindings = new Map(root.params.map((name, i) => [name, i]));
  let position = 0;
  function expectNode(op, left, right) {
    const n = nodes[position];
    if (!n || n[0] !== op || n[1] !== left || n[2] !== right) refuse(-1, "k3-mismatch");
    position++;
    return inputCount + position - 1;
  }
  const unsupported = Symbol("unsupported");
  const expected = [];
  function collect(n, depth = 0) {
    if (depth > 32 || !n) throw unsupported;
    const c = children(n);
    if (n.kind === "identifier" && c.length === 0 && bindings.has(n.value)) return bindings.get(n.value);
    if (n.kind !== "callExpr" || bindings.has(n.value)) throw unsupported;
    const op = k3Helper(context.flow(n.value));
    if (op === 0 || c.length !== (op === 3 ? 1 : 2)) throw unsupported;
    const left = collect(c[0], depth + 1);
    const right = op === 3 ? 0 : collect(c[1], depth + 1);
    if (expected.length >= 8) throw unsupported;
    expected.push([op, left, right]);
    return inputCount + expected.length - 1;
  }

  let compatible = true;
  let result = 0;
  try {
    const self = k3Helper(root);
    if (self !== 0) {
      expected.push([self, 0, self === 3 ? 0 : 1]);
      result = inputCount;
    } else {
      const body = children(root.body);
      if (body.length === 0) throw unsupported;
      for (let i = 0; i < body.length; i++) {
        const s = body[i];
        const c = children(s);
        if (c.length !== 1) throw unsupported;
        if (i < body.length - 1) {
          if (s.kind !== "letDecl") throw unsupported;
          const name = localName(s);
          if (bindings.has(name)) throw unsupported;
          bindings.set(name, collect(c[0]));
        } else {
          if (s.kind !== "returnStmt") throw unsupported;
          result = collect(c[0]);
        }
      }
    }
  } catch (e) {
    if (e !== unsupported) throw e;
    compatible = false;
  }
  if (!compatible) {
    if (claimed.compatible !== 0 || nodes.length !== 0 || claimed.result !== 0) refuse(-1, "k3-mismatch");
    return 0;
  }
  if (claimed.compatible !== 1 || nodes.length !== expected.length || claimed.result !== result) {
    refuse(-1, "k3-mismatch");
  }
  for (const [op, left, right] of expected) expectNode(op, left, right);
  return 1;
}
