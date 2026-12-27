// host/gir-cfg-lowering.mjs - Slice 92 AST-to-CFG block-level lowering for GIR v2.
// Emits deterministic basic blocks with gir.fuel_check, gir.thermal_check,
// named secret loads/allocs, taint-tracked branch terminators, and all-exit gir.scrub.
// Zero legacy-TS imports, 0 JS regexes, 0 JS Set/Map.

export const GIR_CFG_LOWERING_VERSION = "fungi.gir.cfg.v1";

function parseBinding(raw) {
  let input = typeof raw === "string" ? raw.trim() : "";
  if (input.startsWith("unsafe ")) input = input.slice("unsafe ".length).trim();
  if (input.startsWith("safe ")) input = input.slice("safe ".length).trim();
  const colon = input.indexOf(":");
  if (colon < 0) return { name: input, type: "" };
  return {
    name: input.slice(0, colon).trim(),
    type: input.slice(colon + 1).trim(),
  };
}

function isSecretType(typeStr) {
  if (typeof typeStr !== "string") return false;
  const t = typeStr.trim();
  return (
    t.startsWith("protected ") ||
    t === "protected" ||
    t === "Secret" ||
    t.startsWith("Secret<") ||
    t.startsWith("SecretBuf") ||
    t.startsWith("SecretBytes") ||
    t.startsWith("SecretInt") ||
    t.startsWith("SecretKey")
  ) || hasSecretPostfix(t);
}

function hasSecretPostfix(t) {
  const tokens = t.split(" ");
  let seen = false;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i].trim();
    if (token.length === 0) continue;
    if (seen && (token === "protected" || token === "secret" || token === "tainted")) return true;
    seen = true;
  }
  return false;
}

function cloneMapObj(src) {
  const out = Object.create(null);
  const keys = Object.keys(src);
  for (let i = 0; i < keys.length; i++) {
    out[keys[i]] = src[keys[i]];
  }
  return out;
}

function mergeMapObjs(a, b) {
  const out = cloneMapObj(a);
  const keys = Object.keys(b);
  for (let i = 0; i < keys.length; i++) {
    if (b[keys[i]]) out[keys[i]] = true;
  }
  return out;
}

function sortedTrueKeys(obj) {
  const keys = Object.keys(obj);
  const out = [];
  for (let i = 0; i < keys.length; i++) {
    if (obj[keys[i]]) out.push(keys[i]);
  }
  out.sort();
  return out;
}

function addUnique(arr, item) {
  for (let i = 0; i < arr.length; i++) {
    if (arr[i] === item) return;
  }
  arr.push(item);
}

function extractFlowBodyBlock(flowNode) {
  if (!flowNode || !Array.isArray(flowNode.children)) return null;
  let lastBlock = null;
  for (let i = 0; i < flowNode.children.length; i++) {
    const ch = flowNode.children[i];
    if (ch && ch.kind === "block") lastBlock = ch;
  }
  return lastBlock;
}

function extractFlowParams(flowNode) {
  const params = [];
  if (!flowNode || !Array.isArray(flowNode.children)) return params;
  for (let i = 0; i < flowNode.children.length; i++) {
    const ch = flowNode.children[i];
    if (ch && ch.kind === "paramDecl") {
      const parsed = parseBinding(ch.value ?? "");
      if (parsed.name.length > 0) params.push(parsed);
    }
  }
  return params;
}

function collectDeclaredLocalNames(node, out) {
  if (!node || typeof node !== "object") return;
  if (node.kind === "letDecl" || node.kind === "mutDecl" || node.kind === "readonlyDecl") {
    const parsed = parseBinding(node.value ?? "");
    if (parsed.name.length > 0) out[parsed.name] = true;
  }
  if (Array.isArray(node.children)) {
    for (let i = 0; i < node.children.length; i++) {
      collectDeclaredLocalNames(node.children[i], out);
    }
  }
}

function inspectExpr(node, tainted, ops, nestedSecretBranches = null) {
  if (!node || typeof node !== "object") return false;
  let isSecret = false;

  if (node.kind === "identifier") {
    const name = typeof node.value === "string" ? node.value.trim() : "";
    if (name.length > 0 && tainted[name] === true) {
      isSecret = true;
    }
  }

  let childrenSecret = false;
  if (Array.isArray(node.children)) {
    for (let i = 0; i < node.children.length; i++) {
      if (inspectExpr(node.children[i], tainted, ops, nestedSecretBranches)) {
        childrenSecret = true;
      }
    }
  }
  if (childrenSecret) isSecret = true;

  if ((node.kind === "matchExpr" || node.kind === "checkExpr") && Array.isArray(node.children) && node.children.length > 0) {
    if (nestedSecretBranches && inspectExpr(node.children[0], tainted, [])) {
      nestedSecretBranches.count += 1;
    }
  }

  if (node.kind === "callExpr") {
    const fnName = typeof node.value === "string" ? node.value.trim() : "";
    const lower = fnName.toLowerCase();
    if (lower === "ct_select" || lower.startsWith("ct_") || lower.startsWith("const_time")) {
      ops.push({
        opcode: "gir." + lower,
        family: "ct_pq",
        taint: isSecret ? "secret" : "public",
      });
    } else if (
      lower === "secret_alloc" ||
      lower === "secret_load" ||
      lower === "secret_buf" ||
      lower === "secretbuf"
    ) {
      isSecret = true;
    }
  }

  return isSecret;
}

function isSimpleExprKind(kind) {
  return (
    kind === "identifier" ||
    kind === "numberLiteral" ||
    kind === "boolLiteral" ||
    kind === "stringLiteral" ||
    kind === "binaryExpr" ||
    kind === "unaryExpr" ||
    kind === "callExpr" ||
    kind === "memberExpr" ||
    kind === "indexExpr" ||
    kind === "arrayLiteral" ||
    kind === "recordLiteral"
  );
}

function isNonExecDeclKind(kind) {
  return (
    kind === "contractDecl" ||
    kind === "intentDecl" ||
    kind === "effectsDecl" ||
    kind === "accessDecl" ||
    kind === "policyDecl" ||
    kind === "faultHandlerDecl" ||
    kind === "paramDecl" ||
    kind === "typeRef"
  );
}

function emitScrubsForLive(ops, liveSecrets) {
  const slots = sortedTrueKeys(liveSecrets);
  for (let i = 0; i < slots.length; i++) {
    ops.push({
      opcode: "gir.scrub",
      secretSlot: slots[i],
    });
  }
}

function countBlockGuards(blocks) {
  let scrub = 0;
  let fuel = 0;
  let thermal = 0;
  let constantTime = 0;
  for (let i = 0; i < blocks.length; i++) {
    const ops = blocks[i].ops;
    for (let j = 0; j < ops.length; j++) {
      const op = ops[j];
      const name = typeof op.opcode === "string" ? op.opcode.toLowerCase() : "";
      const guard = typeof op.guard === "string" ? op.guard.toLowerCase() : "";
      const fam = typeof op.family === "string" ? op.family.toLowerCase() : "";
      if (name.includes("scrub") || name.includes("zeroize") || name.includes("region_free")) scrub += 1;
      if (name.includes("fuel") || guard === "fuel") fuel += 1;
      if (name.includes("thermal") || name.includes("temp") || guard === "thermal") thermal += 1;
      if (fam === "ct_pq" || name.includes("ct_") || name.includes("const_time")) constantTime += 1;
    }
  }
  return { scrub, fuel, thermal, constantTime };
}

export function lowerFlowAstToCfg(flowNode, opts = {}) {
  const bodyBlock = extractFlowBodyBlock(flowNode);
  if (!flowNode || !bodyBlock) {
    return {
      entryBlockId: "b0",
      blocks: [],
      hasSecrets: false,
      requireFuelDominance: true,
      requireThermalDominance: true,
      securityGuards: { scrub: 0, fuel: 0, thermal: 0, constantTime: 0 },
      cfgLowering: {
        version: GIR_CFG_LOWERING_VERSION,
        complete: false,
        hasLoop: false,
        hasSecrets: false,
        secretSlots: [],
        unsupportedKinds: [flowNode ? "missing_flow_body" : "missing_flow_ast"],
      },
    };
  }

  const blocks = [];
  const blockById = Object.create(null);
  let nextId = 0;

  function createBlock() {
    const id = "b" + nextId;
    nextId += 1;
    const blk = { id, ops: [], terminator: null };
    blocks.push(blk);
    blockById[id] = blk;
    return blk;
  }

  const params = extractFlowParams(flowNode);
  const declaredLocals = Object.create(null);
  collectDeclaredLocalNames(bodyBlock, declaredLocals);

  const entrySecretSlots = [];
  const allSecretSlots = [];
  const taintedInit = Object.create(null);
  const liveInit = Object.create(null);

  for (let i = 0; i < params.length; i++) {
    if (isSecretType(params[i].type)) {
      addUnique(entrySecretSlots, params[i].name);
      addUnique(allSecretSlots, params[i].name);
      taintedInit[params[i].name] = true;
      liveInit[params[i].name] = true;
    }
  }

  const extraProtected = Array.isArray(opts.protectedValues) ? opts.protectedValues : [];
  for (let i = 0; i < extraProtected.length; i++) {
    const item = extraProtected[i];
    const name = typeof item === "string" ? item.trim() : (item && typeof item.name === "string" ? item.name.trim() : "");
    if (name.length === 0) continue;
    addUnique(allSecretSlots, name);
    if (!declaredLocals[name]) {
      addUnique(entrySecretSlots, name);
      taintedInit[name] = true;
      liveInit[name] = true;
    }
  }

  let complete = true;
  let hasLoop = false;
  const nestedSecretBranches = { count: 0 };
  const unsupportedKinds = [];

  const entryBlock = createBlock();
  entryBlock.ops.push({ opcode: "gir.fuel_check", guard: "fuel" });
  entryBlock.ops.push({ opcode: "gir.thermal_check", guard: "thermal" });
  for (let i = 0; i < entrySecretSlots.length; i++) {
    entryBlock.ops.push({
      opcode: "gir.secret_load",
      secretSlot: entrySecretSlots[i],
      taint: "secret",
    });
  }

  function lowerStmtList(stmts, state, loopCtx) {
    let cur = state;
    for (let i = 0; i < stmts.length; i++) {
      if (!cur || cur.terminated) break;
      cur = lowerStmt(stmts[i], cur, loopCtx);
    }
    return cur;
  }

  function lowerStmt(stmt, state, loopCtx) {
    if (!stmt || typeof stmt !== "object" || state.terminated) return state;
    const kind = stmt.kind;

    if (isNonExecDeclKind(kind)) return state;

    if (kind === "block") {
      return lowerStmtList(Array.isArray(stmt.children) ? stmt.children : [], state, loopCtx);
    }

    if (kind === "letDecl" || kind === "mutDecl" || kind === "readonlyDecl") {
      const parsed = parseBinding(stmt.value ?? "");
      const initNode = Array.isArray(stmt.children) && stmt.children.length > 0 ? stmt.children[0] : null;
      const exprSecret = initNode ? inspectExpr(initNode, state.tainted, state.block.ops, nestedSecretBranches) : false;
      let declaredProtected = false;
      for (let p = 0; p < extraProtected.length; p++) {
        const item = extraProtected[p];
        const name = typeof item === "string" ? item.trim() : (item && typeof item.name === "string" ? item.name.trim() : "");
        if (name.length > 0 && name === parsed.name) declaredProtected = true;
      }
      const declSecret = isSecretType(parsed.type) || exprSecret || declaredProtected || state.tainted[parsed.name] === true;
      if (declSecret && parsed.name.length > 0) {
        state.tainted[parsed.name] = true;
        state.liveSecrets[parsed.name] = true;
        addUnique(allSecretSlots, parsed.name);
        state.block.ops.push({
          opcode: "gir.secret_alloc",
          secretSlot: parsed.name,
          taint: "secret",
        });
      } else {
        state.block.ops.push({
          opcode: kind === "mutDecl" ? "gir.mut" : "gir.let",
          target: parsed.name,
          taint: "public",
        });
      }
      return state;
    }

    if (kind === "assignStmt") {
      const target = typeof stmt.value === "string" ? stmt.value.trim() : "";
      const rhs = Array.isArray(stmt.children) && stmt.children.length > 0 ? stmt.children[0] : null;
      const rhsSecret = rhs ? inspectExpr(rhs, state.tainted, state.block.ops, nestedSecretBranches) : false;
      if (rhsSecret && target.length > 0) {
        state.tainted[target] = true;
        state.liveSecrets[target] = true;
        addUnique(allSecretSlots, target);
        state.block.ops.push({
          opcode: "gir.secret_copy",
          secretSlot: target,
          taint: "secret",
        });
      } else {
        state.block.ops.push({
          opcode: "gir.assign",
          target,
          taint: "public",
        });
      }
      return state;
    }

    if (kind === "trapDecl" && Array.isArray(stmt.children) && stmt.children.length > 0) {
      // A conditional trap exits only when its condition holds; the other path continues.
      const condSecret = inspectExpr(stmt.children[0], state.tainted, state.block.ops, nestedSecretBranches);
      const trapBlock = createBlock();
      const continueBlock = createBlock();
      state.block.terminator = {
        kind: "branch",
        thenTarget: trapBlock.id,
        elseTarget: continueBlock.id,
        condTaint: condSecret ? "secret" : "public",
        secretCondition: condSecret,
      };
      emitScrubsForLive(trapBlock.ops, state.liveSecrets);
      trapBlock.terminator = { kind: "trap" };
      return {
        block: continueBlock,
        tainted: cloneMapObj(state.tainted),
        liveSecrets: cloneMapObj(state.liveSecrets),
        terminated: false,
      };
    }

    if (kind === "trapDecl" || kind === "trapStmt") {
      emitScrubsForLive(state.block.ops, state.liveSecrets);
      state.block.terminator = { kind: "trap" };
      return { block: state.block, tainted: state.tainted, liveSecrets: state.liveSecrets, terminated: true };
    }

    if (kind === "returnStmt") {
      const retExpr = Array.isArray(stmt.children) && stmt.children.length > 0 ? stmt.children[0] : null;
      const retSecret = retExpr ? inspectExpr(retExpr, state.tainted, state.block.ops, nestedSecretBranches) : false;
      emitScrubsForLive(state.block.ops, state.liveSecrets);
      state.block.terminator = {
        kind: "return",
        returnTaint: retSecret ? "secret" : "public",
      };
      return { block: state.block, tainted: state.tainted, liveSecrets: state.liveSecrets, terminated: true };
    }

    if (kind === "ifStmt") {
      const ch = Array.isArray(stmt.children) ? stmt.children : [];
      const condNode = ch[0] ?? null;
      const thenNode = ch[1] ?? null;
      const elseNode = ch.length >= 3 ? ch[2] : null;
      const condSecret = condNode ? inspectExpr(condNode, state.tainted, state.block.ops, nestedSecretBranches) : false;

      const thenBlock = createBlock();
      const elseBlock = createBlock();
      state.block.terminator = {
        kind: "branch",
        thenTarget: thenBlock.id,
        elseTarget: elseBlock.id,
        condTaint: condSecret ? "secret" : "public",
        secretCondition: condSecret,
      };

      const thenState = lowerStmt(
        thenNode,
        { block: thenBlock, tainted: cloneMapObj(state.tainted), liveSecrets: cloneMapObj(state.liveSecrets), terminated: false },
        loopCtx,
      );

      let elseState;
      if (elseNode) {
        elseState = lowerStmt(
          elseNode,
          { block: elseBlock, tainted: cloneMapObj(state.tainted), liveSecrets: cloneMapObj(state.liveSecrets), terminated: false },
          loopCtx,
        );
      } else {
        elseState = {
          block: elseBlock,
          tainted: cloneMapObj(state.tainted),
          liveSecrets: cloneMapObj(state.liveSecrets),
          terminated: false,
        };
      }

      if (thenState.terminated && elseState.terminated) {
        return { block: state.block, tainted: state.tainted, liveSecrets: state.liveSecrets, terminated: true };
      }

      const joinBlock = createBlock();
      let mergedTainted = Object.create(null);
      let mergedLive = Object.create(null);
      if (!thenState.terminated) {
        thenState.block.terminator = { kind: "jump", target: joinBlock.id };
        mergedTainted = mergeMapObjs(mergedTainted, thenState.tainted);
        mergedLive = mergeMapObjs(mergedLive, thenState.liveSecrets);
      }
      if (!elseState.terminated) {
        elseState.block.terminator = { kind: "jump", target: joinBlock.id };
        mergedTainted = mergeMapObjs(mergedTainted, elseState.tainted);
        mergedLive = mergeMapObjs(mergedLive, elseState.liveSecrets);
      }
      return { block: joinBlock, tainted: mergedTainted, liveSecrets: mergedLive, terminated: false };
    }

    if (kind === "whileStmt") {
      hasLoop = true;
      const ch = Array.isArray(stmt.children) ? stmt.children : [];
      const condNode = ch[0] ?? null;
      const bodyNode = ch[1] ?? null;

      const headerBlock = createBlock();
      const bodyBlock = createBlock();
      const exitBlock = createBlock();

      state.block.terminator = { kind: "jump", target: headerBlock.id };

      // Re-lower until loop-carried secret taint reaches a fixed point.
      const savedBlocks = blocks.length;
      const savedNextId = nextId;
      const savedComplete = complete;
      const savedUnsupported = unsupportedKinds.slice();
      let loopTainted = cloneMapObj(state.tainted);
      let loopLive = cloneMapObj(state.liveSecrets);
      let bodyState;
      let loopCtx;

      while (true) {
        // Loop header always emits fuel and thermal guards for loop-cycle dominance.
        headerBlock.ops = [
          { opcode: "gir.fuel_check", guard: "fuel" },
          { opcode: "gir.thermal_check", guard: "thermal" },
        ];
        bodyBlock.ops = [];
        bodyBlock.terminator = null;
        const condSecret = condNode ? inspectExpr(condNode, loopTainted, headerBlock.ops, nestedSecretBranches) : false;
        headerBlock.terminator = {
          kind: "branch",
          thenTarget: bodyBlock.id,
          elseTarget: exitBlock.id,
          condTaint: condSecret ? "secret" : "public",
          secretCondition: condSecret,
        };

        loopCtx = { headerId: headerBlock.id, exitId: exitBlock.id, continues: [], breaks: [] };
        bodyState = lowerStmt(
          bodyNode,
          { block: bodyBlock, tainted: cloneMapObj(loopTainted), liveSecrets: cloneMapObj(loopLive), terminated: false },
          loopCtx,
        );

        let backTainted = cloneMapObj(loopTainted);
        let backLive = cloneMapObj(loopLive);
        const backStates = loopCtx.continues.slice();
        if (!bodyState.terminated) backStates.push(bodyState);
        for (let i = 0; i < backStates.length; i++) {
          backTainted = mergeMapObjs(backTainted, backStates[i].tainted);
          backLive = mergeMapObjs(backLive, backStates[i].liveSecrets);
        }
        const changed =
          sortedTrueKeys(backTainted).length !== sortedTrueKeys(loopTainted).length ||
          sortedTrueKeys(backLive).length !== sortedTrueKeys(loopLive).length;
        if (!changed) break;

        loopTainted = backTainted;
        loopLive = backLive;
        for (let i = savedBlocks; i < blocks.length; i++) delete blockById[blocks[i].id];
        blocks.length = savedBlocks;
        nextId = savedNextId;
        complete = savedComplete;
        unsupportedKinds.length = 0;
        for (let i = 0; i < savedUnsupported.length; i++) unsupportedKinds.push(savedUnsupported[i]);
      }

      if (!bodyState.terminated) {
        bodyState.block.terminator = { kind: "jump", target: headerBlock.id };
      }

      let exitTainted = mergeMapObjs(loopTainted, bodyState.tainted);
      let exitLive = mergeMapObjs(loopLive, bodyState.liveSecrets);
      for (let i = 0; i < loopCtx.breaks.length; i++) {
        exitTainted = mergeMapObjs(exitTainted, loopCtx.breaks[i].tainted);
        exitLive = mergeMapObjs(exitLive, loopCtx.breaks[i].liveSecrets);
      }
      return { block: exitBlock, tainted: exitTainted, liveSecrets: exitLive, terminated: false };
    }

    if (kind === "matchExpr" || kind === "checkExpr") {
      const ch = Array.isArray(stmt.children) ? stmt.children : [];
      const scrutinee = ch[0] ?? null;
      const arms = ch.slice(1);
      const condSecret = scrutinee ? inspectExpr(scrutinee, state.tainted, state.block.ops, nestedSecretBranches) : false;

      if (arms.length === 0) {
        complete = false;
        addUnique(unsupportedKinds, kind + ":no_arms");
        return state;
      }

      const armBlocks = [];
      const armTargets = [];
      for (let i = 0; i < arms.length; i++) {
        const ab = createBlock();
        armBlocks.push(ab);
        armTargets.push(ab.id);
      }

      state.block.terminator = {
        kind: "match",
        targets: armTargets,
        condTaint: condSecret ? "secret" : "public",
        secretCondition: condSecret,
      };

      const openArmStates = [];
      for (let i = 0; i < arms.length; i++) {
        const arm = arms[i];
        const armChildren = Array.isArray(arm?.children) ? arm.children : [];
        let armState = {
          block: armBlocks[i],
          tainted: cloneMapObj(state.tainted),
          liveSecrets: cloneMapObj(state.liveSecrets),
          terminated: false,
        };
        if (
          arm?.kind === "matchArm" &&
          armChildren.length >= 2 &&
          armChildren[0]?.kind === "identifier"
        ) {
          const binding = typeof armChildren[0].value === "string" ? armChildren[0].value.trim() : "";
          if (binding.length > 0 && condSecret) {
            armState.tainted[binding] = true;
            armState.liveSecrets[binding] = true;
            addUnique(allSecretSlots, binding);
            armState.block.ops.push({ opcode: "gir.secret_copy", secretSlot: binding, taint: "secret" });
          }
          armState = lowerStmtList(armChildren.slice(1), armState, loopCtx);
        } else if (armChildren.length === 0) {
          // Empty arm falls through.
        } else {
          armState = lowerStmtList(armChildren, armState, loopCtx);
        }
        if (!armState.terminated) {
          openArmStates.push(armState);
        }
      }

      if (openArmStates.length === 0) {
        return { block: state.block, tainted: state.tainted, liveSecrets: state.liveSecrets, terminated: true };
      }

      const joinBlock = createBlock();
      let mergedTainted = Object.create(null);
      let mergedLive = Object.create(null);
      for (let i = 0; i < openArmStates.length; i++) {
        openArmStates[i].block.terminator = { kind: "jump", target: joinBlock.id };
        mergedTainted = mergeMapObjs(mergedTainted, openArmStates[i].tainted);
        mergedLive = mergeMapObjs(mergedLive, openArmStates[i].liveSecrets);
      }
      return { block: joinBlock, tainted: mergedTainted, liveSecrets: mergedLive, terminated: false };
    }

    if (kind === "continueStmt") {
      if (!loopCtx) {
        complete = false;
        addUnique(unsupportedKinds, "continue_outside_loop");
        return state;
      }
      state.block.terminator = { kind: "jump", target: loopCtx.headerId };
      loopCtx.continues.push({ tainted: cloneMapObj(state.tainted), liveSecrets: cloneMapObj(state.liveSecrets) });
      return { block: state.block, tainted: state.tainted, liveSecrets: state.liveSecrets, terminated: true };
    }

    if (kind === "breakStmt") {
      if (!loopCtx) {
        complete = false;
        addUnique(unsupportedKinds, "break_outside_loop");
        return state;
      }
      state.block.terminator = { kind: "jump", target: loopCtx.exitId };
      loopCtx.breaks.push({ tainted: cloneMapObj(state.tainted), liveSecrets: cloneMapObj(state.liveSecrets) });
      return { block: state.block, tainted: state.tainted, liveSecrets: state.liveSecrets, terminated: true };
    }

    if (isSimpleExprKind(kind)) {
      const exprSecret = inspectExpr(stmt, state.tainted, state.block.ops, nestedSecretBranches);
      state.block.ops.push({
        opcode: kind === "callExpr" ? "gir.call" : "gir.expr",
        taint: exprSecret ? "secret" : "public",
      });
      return state;
    }

    complete = false;
    addUnique(unsupportedKinds, String(kind || "unknown"));
    return state;
  }

  const endState = lowerStmt(
    bodyBlock,
    { block: entryBlock, tainted: taintedInit, liveSecrets: liveInit, terminated: false },
    null,
  );

  if (!endState.terminated) {
    emitScrubsForLive(endState.block.ops, endState.liveSecrets);
    endState.block.terminator = { kind: "return", returnTaint: "public" };
  }

  if (nestedSecretBranches.count > 0) {
    complete = false;
    addUnique(unsupportedKinds, "nested_secret_dependent_match");
  }

  const securityGuards = countBlockGuards(blocks);

  return {
    entryBlockId: entryBlock.id,
    blocks,
    hasSecrets: allSecretSlots.length > 0,
    requireFuelDominance: true,
    requireThermalDominance: true,
    securityGuards,
    cfgLowering: {
      version: GIR_CFG_LOWERING_VERSION,
      complete,
      hasLoop,
      hasSecrets: allSecretSlots.length > 0,
      secretSlots: allSecretSlots,
      unsupportedKinds,
    },
  };
}

export function applyCfgLoweringToGirFlow(girFlow, flowNode, extraProtectedValues = null) {
  const protectedValues = Array.isArray(extraProtectedValues)
    ? extraProtectedValues
    : (Array.isArray(girFlow?.protected_values) ? girFlow.protected_values : []);
  const lowered = lowerFlowAstToCfg(flowNode, {
    protectedValues,
    flowName: girFlow?.name,
  });
  girFlow.entryBlockId = lowered.entryBlockId;
  girFlow.blocks = lowered.blocks;
  girFlow.hasSecrets = lowered.hasSecrets;
  girFlow.requireFuelDominance = lowered.requireFuelDominance;
  girFlow.requireThermalDominance = lowered.requireThermalDominance;
  girFlow.securityGuards = lowered.securityGuards;
  girFlow.cfgLowering = lowered.cfgLowering;
  if (Array.isArray(extraProtectedValues)) {
    girFlow.protected_values = extraProtectedValues;
  }
  return girFlow;
}
