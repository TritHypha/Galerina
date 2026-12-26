// Untrusted generator for forward-only parallel kernel instructions.
import { OP, BINARY, binary, children, literal, localName, refuse, k3Helper, validName } from "./compiler.mjs";

export function generateK3(context) {
  const none = { compatible: 0, nodes: [], result: 0 };
  const root = context.root;
  const env = new Map(root.params.map((p, i) => [p, i]));
  const nodes = [];
  const fail = Symbol("not-k3");
  const need = condition => { if (!condition) throw fail; };

  function expression(n, depth = 0) {
    need(depth <= 32 && n);
    if (n.kind === "identifier" && children(n).length === 0) {
      need(env.has(n.value));
      return env.get(n.value);
    }
    need(n.kind === "callExpr" && !env.has(n.value));
    const helper = context.flow(n.value);
    const op = k3Helper(helper);
    const args = children(n);
    need(op !== 0 && args.length === helper.params.length);
    const values = args.map(a => expression(a, depth + 1));
    need(nodes.length < 8);
    nodes.push([op, values[0], op === 3 ? 0 : values[1]]);
    return root.params.length + nodes.length - 1;
  }

  try {
    const self = k3Helper(root);
    if (self !== 0) {
      return { compatible: 1, nodes: [[self, 0, self === 3 ? 0 : 1]], result: root.params.length };
    }
    const body = children(root.body);
    need(body.length > 0);
    for (let i = 0; i < body.length - 1; i++) {
      const s = body[i];
      need(s.kind === "letDecl" && children(s).length === 1);
      const name = localName(s);
      need(!env.has(name));
      env.set(name, expression(children(s)[0]));
    }
    const last = body[body.length - 1];
    need(last.kind === "returnStmt" && children(last).length === 1);
    const result = expression(children(last)[0]);
    return { compatible: 1, nodes, result };
  } catch (e) {
    if (e === fail) return none;
    throw e;
  }
}

export function generateCode(context) {
  const code = [];
  const inputCount = context.root.params.length;

  function emit(op, a = 0, b = 0, c = 0) {
    if (code.length >= 256) refuse(0, "kernel-limit");
    code.push([op, a, b, c]);
    return inputCount + code.length - 1;
  }
  const here = () => code.length;

  function inline(f, args, stack, depth) {
    if (stack.includes(f.name)) refuse(-1, "recursive-call");
    if (stack.length >= 8) refuse(0, "kernel-limit");
    const root = stack.length === 0;
    const frame = {
      f,
      stack: [...stack, f.name],
      declared: new Set(f.params),
      slot: root ? -1 : emit(OP.slot),
      exits: [],
    };
    const env = new Map(f.params.map((p, i) => [p, args[i]]));
    const ended = block(f.body, env, frame, depth + 1);
    if (!ended) refuse(-1, "missing-exit");
    for (const index of frame.exits) code[index][3] = here();
    return frame.slot;
  }

  function expression(n, env, frame, depth) {
    if (depth > 32) refuse(0, "kernel-limit");
    if (!n || typeof n !== "object") refuse(-1, "invalid-expression");
    const c = children(n);
    const lit = literal(n);
    if (lit.known) return emit(OP.const, lit.value);
    if (n.kind === "identifier" && c.length === 0) {
      if (!env.has(n.value)) refuse(0, "unsupported-identifier");
      return env.get(n.value);
    }
    if (n.kind === "unaryExpr" && n.value === "-" && c.length === 1) {
      return emit(OP.neg, expression(c[0], env, frame, depth + 1));
    }
    if (n.kind === "binaryExpr" && c.length === 2 && binary(n.value) !== 0) {
      const op = binary(n.value);
      const left = expression(c[0], env, frame, depth + 1);
      const right = expression(c[1], env, frame, depth + 1);
      return emit(op, left, right);
    }
    if (n.kind === "callExpr" && validName(n.value)) {
      if (env.has(n.value)) refuse(-1, "invalid-call");
      const helper = context.flow(n.value);
      if (c.length !== helper.params.length) refuse(-1, "invalid-call");
      const args = c.map(a => expression(a, env, frame, depth + 1));
      return inline(helper, args, frame.stack, depth + 1);
    }
    return refuse(0, "unsupported-expression");
  }

  function finish(value, frame) {
    if (frame.slot === -1) emit(OP.ret, value);
    else {
      frame.exits.push(here());
      emit(OP.yield, frame.slot, value, 0);
    }
  }

  function arm(n, env, frame, depth) {
    if (n?.kind === "block") return block(n, new Map(env), frame, depth + 1);
    if (n?.kind === "returnStmt") {
      const c = children(n);
      if (c.length !== 1) refuse(-1, "invalid-return");
      finish(expression(c[0], env, frame, depth + 1), frame);
      return true;
    }
    return refuse(0, "unsupported-branch");
  }

  function block(n, env, frame, depth) {
    if (depth > 32) refuse(0, "kernel-limit");
    if (n?.kind !== "block") refuse(0, "unsupported-statement");
    let ended = false;
    for (const s of children(n)) {
      if (ended) refuse(-1, "unreachable-statement");
      const c = children(s);
      if (s.kind === "letDecl" && c.length === 1) {
        const name = localName(s);
        if (frame.declared.has(name)) refuse(-1, "duplicate-binding");
        const value = expression(c[0], env, frame, depth + 1);
        frame.declared.add(name);
        env.set(name, value);
      } else if (s.kind === "returnStmt" && c.length === 1) {
        finish(expression(c[0], env, frame, depth + 1), frame);
        ended = true;
      } else if (s.kind === "ifStmt" && (c.length === 2 || c.length === 3)) {
        if (c[1].kind !== "block" || (c.length === 3 && c[2].kind !== "block")) refuse(0, "unsupported-branch");
        const condition = expression(c[0], env, frame, depth + 1);
        const branch = here();
        emit(OP.branch, condition, 0);
        const first = arm(c[1], env, frame, depth);
        if (!first) refuse(-1, "missing-exit");
        code[branch][2] = here();
        if (c.length === 3) {
          const second = arm(c[2], env, frame, depth);
          if (!second) refuse(-1, "missing-exit");
          ended = true;
        }
      } else if (s.kind === "matchExpr" && c.length >= 2) {
        const value = expression(c[0], env, frame, depth + 1);
        const seen = new Set();
        for (let i = 1; i < c.length; i++) {
          const a = c[i];
          if (a.kind !== "matchArm" || children(a).length !== 1) refuse(-1, "invalid-match");
          const last = i === c.length - 1;
          let branch = -1;
          if (last) {
            if (a.value !== "_") refuse(-1, "invalid-match");
          } else {
            if (typeof a.value !== "string" || !/^(0|[1-9][0-9]{0,9})$/.test(a.value)) refuse(0, "unsupported-match");
            const pattern = Number(a.value);
            if (pattern > 2147483647 || seen.has(pattern)) refuse(-1, "invalid-match");
            seen.add(pattern);
            const constant = emit(OP.const, pattern);
            const equal = emit(BINARY["=="], value, constant);
            branch = here();
            emit(OP.branch, equal, 0);
          }
          if (!arm(children(a)[0], env, frame, depth)) refuse(-1, "missing-exit");
          if (branch !== -1) code[branch][2] = here();
        }
        ended = true;
      } else {
        refuse(0, "unsupported-statement");
      }
    }
    return ended;
  }

  inline(context.root, context.root.params.map((_, i) => i), [], 0);
  return code;
}

export function solveGirKernelExtract(context, problem, binding) {
  const code = generateCode(context);
  const k3 = generateK3(context);
  const inputCount = context.root.params.length;
  const totalBytes = (inputCount + 1) * problem.length * 4;
  const branches = code.filter(i => i[0] === OP.branch || i[0] === OP.jump).length;
  const parallel = totalBytes <= problem.byteBudget && (branches === 0 || k3.compatible === 1);
  return {
    schema: "galerina.gir-kernel-extract.v1",
    binding,
    sourceSha256: context.sourceSha256,
    girSha256: context.girSha256,
    flow: problem.flow,
    dependencies: [...context.admitted.keys()],
    kernel: {
      schema: "fungi.gir.v2",
      tag: parallel ? "lockstep-pure" : "scalar",
      inputCount,
      length: problem.length,
      totalBytes,
      code,
      k3,
    },
    runtimeGuard: "retain",
  };
}
