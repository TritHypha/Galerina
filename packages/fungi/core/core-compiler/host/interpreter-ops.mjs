// interpreter-ops.mjs - Zero-import .fungi/WASM-backed interpreter binary dispatch,
// 31-bit tagged-int boxing, bytecode VM compiler & executor, and register VM opcode
// kernels (Stage 2 Slice 7).
// Pure zero-trust host adapter: 0 JS regexes, 0 internal Set/Map, 0 legacy TS imports.
import { interpreterOps, withStagedUtf16 } from "./_k3.mjs";
import {
  i32AddChecked,
  i32SubChecked,
  i32MulChecked,
  i32DivChecked,
  i32ModChecked,
  i32NegChecked,
} from "./i32-range.mjs";
import { flowDeclaresUnlowerable64 } from "./numeric-lowering.mjs";

// ---------------------------------------------------------------------------
// Sentinel Values
// ---------------------------------------------------------------------------

export const FUNGI_VOID = Object.freeze({ __tag: "void" });
export const FUNGI_NONE = Object.freeze({ __tag: "none" });

// ---------------------------------------------------------------------------
// O(1) Binary Dispatch Tag & Key Kernels (WASM-backed)
// ---------------------------------------------------------------------------

export function dispatchTagId(tag) {
  if (typeof tag !== "string" || tag.length === 0 || tag.length > 256) return 0;
  return withStagedUtf16(interpreterOps, tag, (len) => interpreterOps.dispatchTagId(len));
}

export function dispatchOpId(op) {
  if (typeof op !== "string" || op.length === 0 || op.length > 256) return 0;
  return withStagedUtf16(interpreterOps, op, (len) => interpreterOps.dispatchOpId(len));
}

export function dispatchKey(leftTag, op, rightTag) {
  const l = dispatchTagId(leftTag);
  const o = dispatchOpId(op);
  const r = dispatchTagId(rightTag);
  return interpreterOps.packDispatchKey(l, o, r);
}

// ---------------------------------------------------------------------------
// 31-bit Signed Tagged Integer Boxing (WASM-backed)
// ---------------------------------------------------------------------------

export const MAX_TAGGED = interpreterOps.maxTaggedInt();
export const MIN_TAGGED = interpreterOps.minTaggedInt();

export function fitsTagged(n) {
  if (typeof n !== "number" || !Number.isInteger(n) || n < -2147483648 || n > 2147483647) return false;
  return interpreterOps.fitsTaggedIntK3(n) === 1;
}

export function tagInt(n) {
  const signed = interpreterOps.tagIntSigned(n | 0);
  return signed >>> 0;
}

export function isTagged(v) {
  if (typeof v !== "number" || !Number.isFinite(v)) return false;
  return interpreterOps.isTaggedIntK3(v | 0) === 1;
}

export function untag(v) {
  return interpreterOps.untagInt(v | 0);
}

// ---------------------------------------------------------------------------
// Bytecode VM (WASM-backed opcode validation, K3 logic, liveness & checked i32)
// ---------------------------------------------------------------------------

export const Op = Object.freeze({
  LOAD_CONST: 1,
  LOAD_LOCAL: 2,
  STORE_LOCAL: 3,
  ADD: 10,
  SUB: 11,
  MUL: 12,
  DIV: 13,
  MOD: 14,
  LT: 20,
  LE: 21,
  GT: 22,
  GE: 23,
  EQ: 24,
  NE: 25,
  AND: 30,
  OR: 31,
  NOT: 32,
  NEG: 33,
  JUMP: 40,
  JUMP_IF_FALSE: 41,
  CALL: 50,
  RETURN: 60,
  HALT: 99,
});

class BytecodeUnsupported {
  constructor(reason) {
    this.reason = reason;
  }
}

function stripUnderscores(raw) {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    if (raw.charCodeAt(i) !== 95) out += raw[i];
  }
  return out;
}

class BytecodeCompiler {
  constructor(flowName, ast = null) {
    this.flowName = flowName;
    this.ast = ast;
    this.code = [];
    this.slots = Object.create(null);
    this.nextSlot = 0;
  }

  slotFor(name) {
    if (!(name in this.slots)) {
      this.slots[name] = this.nextSlot++;
    }
    return this.slots[name];
  }

  compile(flowNode) {
    if (flowDeclaresUnlowerable64(flowNode)) {
      throw new BytecodeUnsupported("flow declares a 64-bit scalar (Int64/UInt64) — defer to the tree-walker");
    }
    const children = flowNode.children ?? [];
    const paramNames = [];
    for (let i = 0; i < children.length; i++) {
      const p = children[i];
      if (p.kind !== "paramDecl") continue;
      const raw = p.value ?? "";
      const colonIdx = raw.indexOf(":");
      const name = (colonIdx >= 0 ? raw.slice(0, colonIdx) : raw).trim();
      const declType = (colonIdx >= 0 ? raw.slice(colonIdx + 1) : "Int").trim();
      const intOk = declType.length <= 256 && withStagedUtf16(interpreterOps, declType, (len) => interpreterOps.bytecodeIntTypeValidK3(len) === 1);
      if (!intOk) {
        throw new BytecodeUnsupported("non-integer param type: " + declType);
      }
      paramNames.push(name);
      this.slotFor(name);
    }

    let body;
    for (let i = 0; i < children.length; i++) {
      if (children[i].kind === "block") {
        body = children[i];
        break;
      }
    }
    if (body === undefined) throw new BytecodeUnsupported("no body block");

    this.compileBlock(body);
    this.code.push(Op.LOAD_CONST, 0, Op.RETURN);

    return {
      code: Int32Array.from(this.code),
      localCount: this.nextSlot,
      paramNames,
      flowName: this.flowName,
    };
  }

  compileBlock(block) {
    const stmts = block.children ?? [];
    for (let i = 0; i < stmts.length; i++) {
      this.compileStmt(stmts[i]);
    }
  }

  compileStmt(stmt) {
    switch (stmt.kind) {
      case "letDecl":
      case "mutDecl": {
        const raw = stmt.value ?? "";
        const colonIdx = raw.indexOf(":");
        const name = (colonIdx >= 0 ? raw.slice(0, colonIdx) : raw).trim();
        const init = stmt.children?.[0];
        if (init !== undefined) this.compileExpr(init);
        else this.code.push(Op.LOAD_CONST, 0);
        this.code.push(Op.STORE_LOCAL, this.slotFor(name));
        break;
      }
      case "assignStmt": {
        const name = (stmt.value ?? "").trim();
        const expr = stmt.children?.[0];
        if (expr !== undefined) this.compileExpr(expr);
        else this.code.push(Op.LOAD_CONST, 0);
        this.code.push(Op.STORE_LOCAL, this.slotFor(name));
        break;
      }
      case "returnStmt": {
        const expr = stmt.children?.[0];
        if (expr !== undefined) this.compileExpr(expr);
        else this.code.push(Op.LOAD_CONST, 0);
        this.code.push(Op.RETURN);
        break;
      }
      case "ifStmt": {
        const [condNode, thenBlock, elseBlock] = stmt.children ?? [];
        if (condNode === undefined) throw new BytecodeUnsupported("if without condition");
        this.compileExpr(condNode);
        this.code.push(Op.JUMP_IF_FALSE);
        const elseJumpAddr = this.code.length;
        this.code.push(0);

        if (thenBlock !== undefined) this.compileNestedBlock(thenBlock);

        if (elseBlock !== undefined) {
          this.code.push(Op.JUMP);
          const endJumpAddr = this.code.length;
          this.code.push(0);
          this.code[elseJumpAddr] = this.code.length;
          if (elseBlock.kind === "ifStmt") this.compileStmt(elseBlock);
          else this.compileNestedBlock(elseBlock);
          this.code[endJumpAddr] = this.code.length;
        } else {
          this.code[elseJumpAddr] = this.code.length;
        }
        break;
      }
      case "whileStmt": {
        const [condNode, bodyBlock] = stmt.children ?? [];
        if (condNode === undefined) throw new BytecodeUnsupported("while without condition");
        const loopStart = this.code.length;
        this.compileExpr(condNode);
        this.code.push(Op.JUMP_IF_FALSE);
        const endJumpAddr = this.code.length;
        this.code.push(0);
        if (bodyBlock !== undefined) this.compileNestedBlock(bodyBlock);
        this.code.push(Op.JUMP, loopStart);
        this.code[endJumpAddr] = this.code.length;
        break;
      }
      case "block":
        this.compileBlock(stmt);
        break;
      default:
        throw new BytecodeUnsupported("statement: " + stmt.kind);
    }
  }

  compileNestedBlock(node) {
    if (node.kind === "block") this.compileBlock(node);
    else this.compileStmt(node);
  }

  compileExpr(expr) {
    switch (expr.kind) {
      case "numberLiteral": {
        const raw = stripUnderscores(expr.value ?? "0");
        if (raw.includes(".")) throw new BytecodeUnsupported("float literal");
        const n = parseInt(raw, 10);
        if (!Number.isSafeInteger(n) || n > 0x7fffffff || n < -0x80000000) {
          throw new BytecodeUnsupported("integer out of i32 range");
        }
        this.code.push(Op.LOAD_CONST, n);
        break;
      }
      case "boolLiteral":
        this.code.push(Op.LOAD_CONST, expr.value === "true" ? 1 : 0);
        break;
      case "identifier": {
        const name = expr.value ?? "";
        if (name === "true") { this.code.push(Op.LOAD_CONST, 1); break; }
        if (name === "false") { this.code.push(Op.LOAD_CONST, 0); break; }
        if (!(name in this.slots)) throw new BytecodeUnsupported("unknown identifier: " + name);
        this.code.push(Op.LOAD_LOCAL, this.slots[name]);
        break;
      }
      case "binaryExpr": {
        const opStr = expr.value ?? "";
        const op = opStr.length <= 256
          ? withStagedUtf16(interpreterOps, opStr, (len) => interpreterOps.bytecodeBinopFromStr(len))
          : 0;
        if (op === 0) throw new BytecodeUnsupported("binary op: " + opStr);
        const [l, r] = expr.children ?? [];
        if (l === undefined || r === undefined) throw new BytecodeUnsupported("binary missing operand");
        this.compileExpr(l);
        this.compileExpr(r);
        this.code.push(op);
        break;
      }
      case "unaryExpr": {
        const operand = expr.children?.[0];
        if (operand === undefined) throw new BytecodeUnsupported("unary missing operand");
        this.compileExpr(operand);
        if (expr.value === "-") this.code.push(Op.NEG);
        else if (expr.value === "!") this.code.push(Op.NOT);
        else throw new BytecodeUnsupported("unary op: " + expr.value);
        break;
      }
      case "callExpr":
        throw new BytecodeUnsupported("callExpr: " + (expr.value ?? ""));
      default:
        throw new BytecodeUnsupported("expression: " + expr.kind);
    }
  }
}

function i32Trap(r) {
  if (typeof r === "string") throw new Error(r);
  return r;
}

export function runBytecode(program, args, maxIterations = 100_000) {
  const code = program.code;
  const locals = new Int32Array(program.localCount);
  for (let i = 0; i < args.length && i < program.localCount; i++) {
    locals[i] = args[i] | 0;
  }
  const stack = new Int32Array(256);
  let sp = 0;
  let pc = 0;
  let backEdges = 0;

  while (pc < code.length) {
    const op = code[pc++];
    if (interpreterOps.bytecodeOpValidK3(op) !== 1 || op === Op.CALL) {
      throw new Error(
        "Unknown bytecode opcode " + op + " at pc=" + (pc - 1) +
        " — fail-closed (corrupt/truncated bytecode, or an opcode the VM was not updated for)",
      );
    }
    switch (op) {
      case Op.LOAD_CONST:  stack[sp++] = code[pc++]; break;
      case Op.LOAD_LOCAL:  stack[sp++] = locals[code[pc++]]; break;
      case Op.STORE_LOCAL: locals[code[pc++]] = stack[--sp]; break;

      case Op.ADD: { const b = stack[--sp]; stack[sp - 1] = i32Trap(i32AddChecked(stack[sp - 1], b)); break; }
      case Op.SUB: { const b = stack[--sp]; stack[sp - 1] = i32Trap(i32SubChecked(stack[sp - 1], b)); break; }
      case Op.MUL: { const b = stack[--sp]; stack[sp - 1] = i32Trap(i32MulChecked(stack[sp - 1], b)); break; }
      case Op.DIV: { const b = stack[--sp]; stack[sp - 1] = i32Trap(i32DivChecked(stack[sp - 1], b)); break; }
      case Op.MOD: { const b = stack[--sp]; stack[sp - 1] = i32Trap(i32ModChecked(stack[sp - 1], b)); break; }

      case Op.LT:
      case Op.LE:
      case Op.GT:
      case Op.GE:
      case Op.EQ:
      case Op.NE: {
        const b = stack[--sp];
        stack[sp - 1] = interpreterOps.bytecodeCmpOp(op, stack[sp - 1], b);
        break;
      }

      case Op.AND:
      case Op.OR: {
        const b = stack[--sp];
        stack[sp - 1] = interpreterOps.bytecodeLogicOp(op, stack[sp - 1], b);
        break;
      }
      case Op.NOT:
        stack[sp - 1] = interpreterOps.bytecodeLogicOp(Op.NOT, stack[sp - 1], 0);
        break;
      case Op.NEG:
        stack[sp - 1] = i32Trap(i32NegChecked(stack[sp - 1]));
        break;

      case Op.JUMP: {
        const target = code[pc];
        if (target < pc) {
          backEdges += 1;
          if (interpreterOps.bytecodeBackEdgeGateK3(target, pc, backEdges, maxIterations) !== 1) {
            throw new Error("Loop exceeded maximum iteration count (" + maxIterations + ") — fail-closed");
          }
        }
        pc = target;
        break;
      }
      case Op.JUMP_IF_FALSE: {
        const t = code[pc++];
        if (stack[--sp] === 0) {
          if (t < pc) {
            backEdges += 1;
            if (interpreterOps.bytecodeBackEdgeGateK3(t, pc, backEdges, maxIterations) !== 1) {
              throw new Error("Loop exceeded maximum iteration count (" + maxIterations + ") — fail-closed");
            }
          }
          pc = t;
        }
        break;
      }

      case Op.RETURN: return stack[--sp];
      case Op.HALT:   return sp > 0 ? stack[sp - 1] : 0;
    }
  }
  return sp > 0 ? stack[sp - 1] : 0;
}

let BYTECODE_CACHE = new WeakMap();

export function compileToBytecode(ast, flowName) {
  let perAst = BYTECODE_CACHE.get(ast);
  if (perAst === undefined) {
    perAst = Object.create(null);
    BYTECODE_CACHE.set(ast, perAst);
  }
  if (flowName in perAst) return perAst[flowName];

  const children = ast.children ?? [];
  let flowNode;
  for (let i = 0; i < children.length; i++) {
    const c = children[i];
    if (c.value !== flowName) continue;
    const kindOk = typeof c.kind === "string" && c.kind.length <= 256 &&
      withStagedUtf16(interpreterOps, c.kind, (len) => interpreterOps.bytecodeFlowKindValidK3(len) === 1);
    if (kindOk) {
      flowNode = c;
      break;
    }
  }
  if (flowNode === undefined) {
    perAst[flowName] = null;
    return null;
  }

  try {
    const program = new BytecodeCompiler(flowName, ast).compile(flowNode);
    perAst[flowName] = program;
    return program;
  } catch (e) {
    if (e instanceof BytecodeUnsupported) {
      perAst[flowName] = null;
      return null;
    }
    throw e;
  }
}

export function tryRunBytecode(ast, flows, flowName, args) {
  let flow;
  for (let i = 0; i < flows.length; i++) {
    if (flows[i].name === flowName) {
      flow = flows[i];
      break;
    }
  }
  if (flow === undefined || flow.qualifier !== "pure") return null;
  const program = compileToBytecode(ast, flowName);
  if (program === null) return null;
  return runBytecode(program, args);
}

export function clearBytecodeCache() {
  BYTECODE_CACHE = new WeakMap();
}

// ---------------------------------------------------------------------------
// Register VM Opcode Recognizer (WASM-backed)
// ---------------------------------------------------------------------------

export function registerOpcodeCode(name) {
  if (typeof name !== "string" || name.length === 0 || name.length > 256) return 0;
  return withStagedUtf16(interpreterOps, name, (len) => interpreterOps.registerOpcodeCode(len));
}

export function isValidRegisterOpcode(name) {
  return registerOpcodeCode(name) >= 1;
}

// ---------------------------------------------------------------------------
// Nested-Flow Fail-Closed RuntimeError & Governed-Path K3 Gates (WASM-backed)
// ---------------------------------------------------------------------------

const EXACT_TRAP_LABELS = [
  "IntegerOverflow",
  "DivisionByZero",
  "DecimalOverflow",
  "DecimalDivisionByZero",
  "MoneyOverflow",
  "MoneyDivisionByZero",
  "MoneyCurrencyMismatch",
  "FloatNonFinite",
];

export function classifyFailureMessageClass(message) {
  if (typeof message !== "string") return -1;
  if (message.includes("FUNGI-INV-000 trap")) return 1;
  if (message.includes("(FUNGI-INV-001)")) return 2;
  if (message.includes("(FUNGI-INV-002)")) return 3;
  if (
    message.includes("FUNGI-INV-005 ") ||
    message.includes("FUNGI-INV-006 ") ||
    message.includes("(FUNGI-INV-005)") ||
    message.includes("(FUNGI-INV-006)")
  ) return 4;
  if (message.includes("(FUNGI-ADMIT-001)") || message.includes("(FUNGI-ADMIT-002)")) return 5;
  if (message.includes("] fault: ")) return 6;
  if (EXACT_TRAP_LABELS.includes(message)) return 7;
  if (
    message.includes("Compute budget exceeded") ||
    message.includes("Loop exceeded maximum iteration") ||
    message.includes("Recursion depth exceeded")
  ) return 8;
  return 0;
}

export function classifyFailClosedRuntimeErrorK3(value) {
  if (value === null || typeof value !== "object") {
    const verdict = interpreterOps.nestedFlowFailurePropagationK3(0, 0);
    return { verdict, failureClass: 0, mustPropagate: verdict !== 1 };
  }
  const tag = Object.prototype.hasOwnProperty.call(value, "__tag") ? value.__tag : undefined;
  if (tag !== "runtimeError") {
    const verdict = interpreterOps.nestedFlowFailurePropagationK3(0, 0);
    return { verdict, failureClass: 0, mustPropagate: verdict !== 1 };
  }
  const msg = Object.prototype.hasOwnProperty.call(value, "message") ? value.message : undefined;
  const failureClass = classifyFailureMessageClass(msg);
  const verdict = interpreterOps.nestedFlowFailurePropagationK3(1, failureClass);
  return { verdict, failureClass, mustPropagate: verdict !== 1 };
}

export function isFailClosedRuntimeError(value) {
  return classifyFailClosedRuntimeErrorK3(value).mustPropagate;
}

export function flowGovernedPathRequiredK3(directRequiresGov, calleeRequiresGov) {
  const d = directRequiresGov === true ? 1 : directRequiresGov === false ? 0 : -1;
  const c = calleeRequiresGov === true ? 1 : calleeRequiresGov === false ? 0 : -1;
  const verdict = interpreterOps.flowGovernedPathRequiredK3(d, c);
  return { verdict, requiresGovernedPath: verdict !== 1 };
}
