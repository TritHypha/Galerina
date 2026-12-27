// Derives effects from calls in a verified program AST. No result is retained between calls.
const CALL_EFFECTS = Object.freeze(Object.assign(Object.create(null), {
  "database.find": ["database.read"],
  "database.get": ["database.read"],
  "database.select": ["database.read"],
  "database.query": ["database.read"],
  "database.insert": ["database.write"],
  "database.update": ["database.write"],
  "database.delete": ["database.write"],
  "database.upsert": ["database.write"],
  "cache.get": ["cache.read"],
  "cache.set": ["cache.write"],
  "cache.delete": ["cache.write"],
  "http.get": ["network.outbound"],
  "http.post": ["network.outbound"],
  "http.put": ["network.outbound"],
  "http.patch": ["network.outbound"],
  "http.delete": ["network.outbound"],
  "https.get": ["network.outbound"],
  "https.post": ["network.outbound"],
  "https.put": ["network.outbound"],
  "https.patch": ["network.outbound"],
  "https.delete": ["network.outbound"],
  "AuditLog.write": ["audit.write"],
  "audit.write": ["audit.write"],
  "audit.log": ["audit.write"],
  "fs.read": ["storage.read"],
  "fs.readText": ["storage.read"],
  "fs.readBytes": ["storage.read"],
  "fs.write": ["storage.write"],
  "fs.writeText": ["storage.write"],
  "fs.writeBytes": ["storage.write"],
  "File.readText": ["storage.read"],
  "File.readBytes": ["storage.read"],
  "ai.inference": ["ai.inference"],
  "Model.run": ["ai.inference"],
  "Classifier.classify": ["ai.inference"],
  "inference.invoke": ["inference.invoke"],
  "inference.load": ["inference.load"],
  "HybridInferenceEngine.infer": ["inference.invoke"],
  "InferenceEngine.infer": ["inference.invoke"],
  "BitNetBridge.infer": ["inference.invoke"],
  "InferenceEngine.loadModel": ["inference.load"],
  "InferenceEngine.registerModel": ["inference.load"],
  "HybridInferenceEngine.seal": ["inference.invoke"],
  "email.send": ["network.outbound","email.send"],
  "EmailService.send": ["network.outbound","email.send"],
  "process.spawn": ["process.spawn"],
  "Process.spawn": ["process.spawn"],
  "RecordStore.findById": ["database.read"],
  "DynamicModelRegistry.load": ["inference.load"],
  "OpticalProjection.forward": ["ai.inference"],
  "QuantumOptimiser.run": ["ai.inference"],
  "QuantumSimulator.run": ["ai.inference"],
  "PatientDB.get": ["database.read","pii.read"],
  "PatientDB.getEmail": ["database.read","pii.read"],
  "PatientDB.findById": ["database.read","pii.read"],
  "PatientsDB.find": ["database.read","pii.read"],
  "PatientsDB.findById": ["database.read","pii.read"],
  "PatientsDB.search": ["database.read","pii.read"],
  "HealthDB.get": ["database.read","phi.read"],
  "Crypto.verify": ["crypto.verify"],
  "crypto.verify": ["crypto.verify"],
  "Crypto.sign": ["crypto.sign"],
  "crypto.sign": ["crypto.sign"],
  "Crypto.encrypt": ["crypto.encrypt"],
  "print": ["log.write"],
  "println": ["log.write"],
  "console.log": ["log.write"],
  "console.print": ["log.write"],
  "console.println": ["log.write"],
  "console.write": ["log.write"],
  "Console.log": ["log.write"],
  "Console.print": ["log.write"],
  "Console.println": ["log.write"],
  "Console.write": ["log.write"],
  "Log.write": ["log.write"],
  "log.write": ["log.write"],
  "readFile": ["storage.read"],
  "writeFile": ["storage.write"],
  "File.read": ["storage.read"],
  "File.write": ["storage.write"],
  "File.writeText": ["storage.write"],
  "File.writeBytes": ["storage.write"],
  "Env.get": ["secret.read"],
  "env.get": ["secret.read"],
  "env.secret": ["secret.read"],
  "secret.read": ["secret.read"],
  "secret.get": ["secret.read"],
  "Http.get": ["network.outbound"],
  "Http.post": ["network.outbound"],
  "Http.put": ["network.outbound"],
  "Http.patch": ["network.outbound"],
  "Http.delete": ["network.outbound"],
  "shell.execute": ["shell.execute"],
  "Shell.execute": ["shell.execute"],
  "worker.spawn": ["worker.spawn"],
  "event.schedule": ["event.schedule"],
  "Time.now": ["clock.read"],
  "Time.nowMs": ["clock.read"],
  "Crypto.decrypt": ["crypto.decrypt"],
  "Crypto.seal": ["crypto.seal"],
  "BCrypt.verify": ["crypto.verify"],
  "BCrypt.hash": ["crypto.verify"],
  "Password.verify": ["crypto.verify"],
  "Password.hash": ["crypto.verify"],
  "Password.migrate": ["crypto.verify"],
  "Argon2.verify": ["crypto.verify"],
  "Argon2.hash": ["crypto.verify"],
  "Secrets.get": ["secret.read"],
  "vault.secret": ["secret.read"],
  "Random.secureBytes": ["random.generate"],
  "Random.bytes": ["random.generate"],
  "Clock.now": ["clock.read"],
}));

const ALIASES = Object.freeze(Object.assign(Object.create(null), {
  "network": "network.outbound",
  "database": "database.read",
  "filesystem": "storage.read",
  "secret": "secret.read",
  "ai": "ai.inference",
  "audit": "audit.write",
  "pii": "pii.read",
  "phi": "phi.read",
  "pii.write": "database.write",
  "http.get": "network.outbound",
  "http.post": "network.outbound",
  "http.put": "network.outbound",
  "http.delete": "network.outbound",
  "http.patch": "network.outbound",
  "file.read": "storage.read",
  "file.write": "storage.write",
  "ai.remoteInference": "ai.inference",
  "crypto.password.verify": "crypto.verify",
  "ai.infer": "ai.inference",
  "secret.access": "secret.read",
  "ai.inference.invoke": "inference.invoke",
  "ai.inference.load": "inference.load",
}));

const FLOW_KINDS = ["pureFlowDecl", "flowDecl", "secureFlowDecl", "guardedFlowDecl", "governedFlowDecl", "fnDecl"];
const BINDINGS = ["letDecl", "mutDecl", "readonlyDecl", "staticDecl"];
const METADATA = ["contractDecl", "typeRef", "effectRef", "accessDecl", "policyDecl", "typeDecl", "recordDecl", "enumDecl"];
// Compute blocks may run pure model inference; every other derived effect is forbidden there.
const COMPUTE_ALLOWED = ["ai.inference", "compute.cpu", "compute.gpu", "compute.npu"];

function canonicalEffect(name) {
  if (typeof name !== "string") return "";
  const raw = name.startsWith("effect:") ? name.slice(7).trim() : name.trim();
  const value = raw.startsWith("allow ") ? raw.slice(6).trim() : raw;
  return Object.hasOwn(ALIASES, value) ? ALIASES[value] : value;
}

function declaredOf(values) {
  const out = [];
  if (!Array.isArray(values)) return out;
  for (const value of values) {
    if (value === "allow" || value === "effect:allow") continue;
    const e = canonicalEffect(value);
    if (e !== "" && !out.includes(e)) out.push(e);
  }
  return out;
}

function childrenOf(node) {
  return node && Array.isArray(node.children) ? node.children : [];
}

function bindingName(value) {
  if (typeof value !== "string") return "";
  const colon = value.indexOf(":");
  const parts = (colon < 0 ? value : value.slice(0, colon)).trim().split(" ").filter(p => p !== "");
  return parts.length > 0 ? parts[parts.length - 1] : "";
}

function flowName(node) {
  if (typeof node.value !== "string") return "";
  if (node.kind === "governedFlowDecl") {
    const parts = node.value.split(":");
    return parts.length >= 3 ? parts.slice(2).join(":") : "";
  }
  return node.value.trim();
}

function receiverPath(node) {
  const parts = [];
  let current = node;
  while (current && typeof current === "object") {
    if (current.kind === "identifier" && typeof current.value === "string") {
      parts.push(current.value);
      parts.reverse();
      return parts.join(".");
    }
    if (current.kind !== "memberExpr" || typeof current.value !== "string") return "";
    parts.push(current.value);
    current = childrenOf(current)[0];
  }
  return "";
}

function builtinEffects(name, locals, aliases) {
  if (name === "") return [];
  let full = name.split("::").join(".");
  const dot = full.indexOf(".");
  const root = dot < 0 ? full : full.slice(0, dot);
  if (Object.hasOwn(aliases, root)) full = aliases[root] + (dot < 0 ? "" : full.slice(dot));
  else if (dot >= 0 && Object.hasOwn(locals, root)) {
    // A local value shadows a standard-library module, but not the documented database naming convention.
    const db = root.endsWith("DB") && root.length > 2;
    if (!db) return [];
  }
  if (Object.hasOwn(CALL_EFFECTS, full)) return CALL_EFFECTS[full];
  const first = full.indexOf(".");
  if (first < 0) return [];
  const receiver = full.slice(0, first);
  const rest = full.slice(first + 1);
  const method = rest.split(".")[0];
  if (receiver.length > 2 && receiver.endsWith("DB")) {
    if (method === "insert" || method === "delete" || method.startsWith("update")) return ["database.write"];
    return ["database.read"];
  }
  if (receiver === "Database") {
    const writes = ["insert", "update", "delete", "upsert", "write", "save", "create"];
    for (const w of writes) if (method.startsWith(w)) return ["database.write"];
    if (method === "bulkInsert" || method === "record" || method === "remove") return ["database.write"];
    return ["database.read"];
  }
  if (receiver.endsWith("Api") && receiver.length > 3 && (method === "charge" || method === "send")) return ["network.outbound"];
  if (receiver.endsWith("Adapter") && receiver.length > 7) return ["network.outbound"];
  if (receiver === "EmailService") return ["network.outbound"];
  if ((receiver.endsWith("Gateway") || receiver.endsWith("Service") || receiver.endsWith("Client")) &&
      ["send", "fetch", "connect", "refer"].includes(method)) return ["network.outbound"];
  if (receiver === "FileSystem") return ["storage.write"];
  if (receiver.endsWith("Model") && ["run", "infer", "forward", "embed", "classify", "classifyWithKey", "confidence", "score"].includes(method)) return ["ai.inference"];
  if ((receiver.endsWith("Payment") || receiver.endsWith("PaymentGateway") || receiver.endsWith("PaymentService")) &&
      (method === "charge" || method === "initiate")) return ["payment.charge"];
  if (receiver.endsWith("Payment") && receiver.length > 7) return ["payment.charge"];
  if (receiver.endsWith("Payments") && receiver.length > 8) return ["payment.charge"];
  if (receiver === "Host") return ["desktop.user.read"];
  if (receiver.startsWith("Native")) return ["native.call"];
  if (Object.hasOwn(BROAD_MODULE_EFFECTS, receiver)) return [BROAD_MODULE_EFFECTS[receiver]];
  return [];
}

// Unknown methods on capitalised effectful modules still require that module's broad authority.
const BROAD_MODULE_EFFECTS = Object.freeze(Object.assign(Object.create(null), {
  "File": "storage.read", "FileSystem": "storage.read", "Http": "network.outbound",
  "Database": "database.read", "AuditLog": "audit.write", "Secrets": "secret.read",
  "Env": "secret.read", "EmailService": "email.send", "AI": "ai.inference",
  "Model": "ai.inference", "Classifier": "ai.inference", "Clock": "clock.read",
}));

function addEffect(list, effect, call, node) {
  for (const existing of list) if (existing.effect === effect) return;
  list.push({ effect, call, location: node?.location });
}

export function deriveProgramEffects(ast, flows, file = "input.fungi") {
  const units = [];
  const byName = Object.create(null);
  const unitOf = new WeakMap();
  const metadata = Object.create(null);
  for (const flow of Array.isArray(flows) ? flows : []) {
    if (flow && typeof flow.name === "string" && !Object.hasOwn(metadata, flow.name)) metadata[flow.name] = flow;
  }

  // Collect flow declarations, including those nested in gates and guards.
  const pending = [{ node: ast, owner: undefined }];
  const seen = new WeakSet();
  while (pending.length > 0) {
    const { node, owner } = pending.pop();
    if (!node || typeof node !== "object" || seen.has(node)) continue;
    seen.add(node);
    let current = owner;
    if (FLOW_KINDS.includes(node.kind)) {
      const name = flowName(node);
      const nested = node.kind === "fnDecl" && owner !== undefined;
      const meta = !nested && Object.hasOwn(metadata, name) ? metadata[name] : undefined;
      let declared = meta ? declaredOf(meta.declaredEffects) : [];
      if (!meta) {
        for (const child of childrenOf(node)) {
          if (child?.kind !== "contractDecl") continue;
          for (const entry of childrenOf(child)) {
            if (entry?.kind === "identifier" && typeof entry.value === "string" && entry.value === "effects:block") {
              declared = declaredOf(childrenOf(entry).map(e => e?.value).filter(v => typeof v === "string"));
            }
          }
        }
      }
      current = {
        id: units.length, name, node, parent: owner,
        pure: node.kind === "pureFlowDecl" || meta?.qualifier === "pure",
        declared, effects: [], calls: [], computes: [],
        locals: Object.create(null), aliases: Object.create(null), nested: Object.create(null),
      };
      units.push(current);
      unitOf.set(node, current);
      if (nested) {
        if (!Object.hasOwn(owner.nested, name)) owner.nested[name] = [];
        owner.nested[name].push(current);
      } else {
        if (!Object.hasOwn(byName, name)) byName[name] = [];
        byName[name].push(current);
      }
    }
    const children = childrenOf(node);
    for (let i = children.length - 1; i >= 0; i--) pending.push({ node: children[i], owner: current });
  }

  function resolveLocal(unit, name) {
    for (let u = unit; u; u = u.parent) {
      if (Object.hasOwn(u.nested, name)) return u.nested[name];
    }
    return Object.hasOwn(byName, name) ? byName[name] : undefined;
  }

  for (const unit of units) {
    const nodes = [];
    const stack = childrenOf(unit.node).map(node => ({ node, compute: undefined }));
    const visited = new WeakSet();
    while (stack.length > 0) {
      const item = stack.pop();
      const node = item.node;
      if (!node || typeof node !== "object" || visited.has(node)) continue;
      visited.add(node);
      if (METADATA.includes(node.kind)) continue;
      if (FLOW_KINDS.includes(node.kind)) continue;
      let compute = item.compute;
      if (node.kind === "computeTargetBlock") {
        compute = { node, effects: [], calls: [] };
        unit.computes.push(compute);
      }
      nodes.push({ node, compute });
      if (BINDINGS.includes(node.kind) || node.kind === "paramDecl") {
        const name = bindingName(node.value);
        if (name !== "") {
          unit.locals[name] = true;
          const rhs = childrenOf(node)[0];
          if (BINDINGS.includes(node.kind) && rhs?.kind === "identifier" && typeof rhs.value === "string") {
            unit.aliases[name] = rhs.value;
          }
        }
      }
      const children = childrenOf(node);
      for (let i = children.length - 1; i >= 0; i--) stack.push({ node: children[i], compute });
    }

    // Resolve alias chains iteratively; a cyclic chain stops at the first repeated name.
    for (const name of Object.keys(unit.aliases)) {
      const chain = [name];
      let value = unit.aliases[name];
      while (Object.hasOwn(unit.aliases, value) && !chain.includes(value)) {
        chain.push(value);
        value = unit.aliases[value];
      }
      unit.aliases[name] = value;
    }

    const locals = Object.create(null);
    const aliases = Object.create(null);
    const lineage = [];
    for (let u = unit; u; u = u.parent) lineage.unshift(u);
    for (const u of lineage) {
      Object.assign(locals, u.locals);
      for (const n of Object.keys(u.locals)) delete aliases[n];
      Object.assign(aliases, u.aliases);
    }
    for (const { node, compute } of nodes) {
      if (node.kind !== "callExpr" || typeof node.value !== "string" || node.value === "#record") continue;
      let name = node.value;
      if (name.startsWith("step:")) name = name.slice(5);
      const method = node.callStyle === "method";
      if (method) {
        const receiver = receiverPath(childrenOf(node)[0]);
        if (receiver === "") continue;
        name = receiver + "." + name;
      }
      let local;
      if (!method) {
        local = resolveLocal(unit, name);
        if (!local && Object.hasOwn(aliases, name)) local = resolveLocal(unit, aliases[name]);
      }
      if (local) {
        for (const callee of local) {
          unit.calls.push({ callee, call: name, node });
          if (compute) compute.calls.push({ callee, call: name, node });
        }
        continue;
      }
      for (const effect of builtinEffects(name, locals, aliases)) {
        addEffect(unit.effects, effect, name, node);
        if (compute) addEffect(compute.effects, effect, name, node);
      }
    }
  }

  function closure(initialEffects, initialCalls, start, includeContracts = true) {
    const effects = [...initialEffects];
    const visited = new WeakSet();
    if (start) visited.add(start);
    const stack = [...initialCalls].reverse();
    while (stack.length > 0) {
      const edge = stack.pop();
      const callee = edge.callee;
      if (visited.has(callee)) continue;
      visited.add(callee);
      for (const e of callee.effects) addEffect(effects, e.effect, edge.call, edge.node);
      // A non-pure callee's declared effects are part of its contract.
      if (includeContracts && !callee.pure) {
        for (const e of callee.declared) addEffect(effects, e, edge.call, edge.node);
      }
      for (let i = callee.calls.length - 1; i >= 0; i--) stack.push(callee.calls[i]);
    }
    return effects;
  }

  const diagnostics = [];
  const observed = Object.create(null);
  function report(code, name, unit, message, location, suggestedFix) {
    diagnostics.push({
      code, name, severity: "error", message,
      location: location ?? unit.node.location ?? { file, line: 1, column: 1 },
      suggestedFix,
    });
  }

  for (const unit of units) {
    const effects = closure(unit.effects, unit.calls, unit);
    const actual = closure(unit.effects, unit.calls, unit, false);
    if (unit.node.kind !== "fnDecl" || unit.parent === undefined) {
      const list = Object.hasOwn(observed, unit.name) ? observed[unit.name] : [];
      for (const e of actual) if (!list.includes(e.effect)) list.push(e.effect);
      observed[unit.name] = list;
    }

    if (unit.pure) {
      if (unit.declared.length > 0) {
        report("FUNGI-EFFECT-003", "EFFECT_BOUNDARY_VIOLATION", unit,
          "Pure flow '" + unit.name + "' declares effects " + unit.declared.join(", ") + ". Pure flows must have no effects.",
          unit.node.location, "Remove the effects declaration, or change the pure flow to a guarded or secure flow.");
      }
      for (const e of effects) {
        report("FUNGI-EFFECT-003", "EFFECT_BOUNDARY_VIOLATION", unit,
          "Pure flow '" + unit.name + "' uses '" + e.effect + "' through '" + e.call + "', which is forbidden in pure flows.",
          e.location, "Move this call to a guarded or secure flow and declare the required effect.");
      }
    } else if (unit.node.kind !== "fnDecl") {
      for (const e of effects) {
        // Console output is permitted in non-pure flows without a separate capability declaration.
        if (e.effect === "log.write") continue;
        if (!covered(unit.declared, e.effect)) {
          report("FUNGI-EFFECT-001", "UNDECLARED_EFFECT", unit,
            "Flow '" + unit.name + "' uses effect '" + e.effect + "' through '" + e.call + "', which is not declared.",
            e.location, "Add '" + e.effect + "' to the flow's effects declaration.");
        }
      }
    }

    for (const compute of unit.computes) {
      const inside = closure(compute.effects, compute.calls, undefined);
      for (const e of inside) {
        if (COMPUTE_ALLOWED.includes(e.effect)) continue;
        report("FUNGI-COMPUTE-009", "COMPUTE_BLOCK_NOT_PURE", unit,
          "Compute block in flow '" + unit.name + "' uses '" + e.effect + "' through '" + e.call + "'. Compute blocks must be pure.",
          e.location ?? compute.node.location, "Move the effectful call outside the compute block and pass its result into the block.");
      }
    }
  }
  return { observed, diagnostics };
}

export function covered(declared, effect) {
  if (declared.includes(effect)) return true;
  if (effect === "inference.invoke" && declared.includes("ai.inference")) return true;
  return false;
}

// Used when recording whether the effects emitted in GIR are covered by the flow's declaration.
export function recordedEffectCovered(flow, effect) {
  if (Array.isArray(flow.declaredEffects) && flow.declaredEffects.includes(effect)) {
    return !(flow.qualifier === "pure");
  }
  if (flow.qualifier === "pure") return false;
  if (effect === "log.write") return true;
  return covered(declaredOf(flow.declaredEffects), canonicalEffect(effect));
}
