// Verified immutable binding integrity.
import fs from "node:fs";
import { createHash } from "node:crypto";

export const IMMUTABLE_BINDING_INTEGRITY_WASM_PIN = Object.freeze({
  bytes: 330,
  sha256: "777b0645fb5d1568d8d83b5f20e21cff370b38742d7f867653968033825697af",
  imports: 0,
});
const PINS = Object.freeze({
  "src/immutable_binding_integrity.fungi": "fed17f8bdceb1a1e08e5eb7a282e8f90cea7196fba59d05153e92cc3cf007c95",
  "wasm/immutable_binding_integrity.wat": "1d4d1147c24b5f1f1b04b59dcba7533a6dbc56e622c8de9a8411c15ba14c21fb",
  "wasm/immutable_binding_integrity.wasm": "777b0645fb5d1568d8d83b5f20e21cff370b38742d7f867653968033825697af"
});

function fail(reason) {
  throw new Error("immutable-binding-integrity: " + reason);
}

export function loadImmutableBindingIntegrityPolicy() {
  let wasm;
  for (const [name, pin] of Object.entries(PINS)) {
    const bytes = fs.readFileSync(new URL("../" + name, import.meta.url));
    if (createHash("sha256").update(bytes).digest("hex") !== pin) fail("artifact pin mismatch");
    if (name === "wasm/immutable_binding_integrity.wasm") wasm = bytes;
  }
  if (!wasm || wasm.length !== IMMUTABLE_BINDING_INTEGRITY_WASM_PIN.bytes) fail("artifact size mismatch");
  const module = new WebAssembly.Module(wasm);
  if (WebAssembly.Module.imports(module).length !== 0) fail("WASM imports are forbidden");
  return new WebAssembly.Instance(module, {}).exports;
}

let policy;
function verdict(binding) {
  if (policy === undefined) policy = loadImmutableBindingIntegrityPolicy();
  return policy.ibExitK3(policy.ibAssignK3(binding));
}

const COMPUTE_TARGETS = ["cpu", "gpu", "npu", "apu", "best", "wasm", "photonic", "quantum", "low_bit_ai", "ternary_ai"];
const COMPUTE_FALLBACKS = ["cpu", "gpu", "npu", "apu", "wasm", "photonic", "quantum", "low_bit_ai", "ternary_ai"];

function computeContext(node, enclosing, inFlow) {
  const body = Array.isArray(node.children) ? node.children[0] : undefined;
  const entries = body && Array.isArray(body.children) ? body.children : [];
  const fallbacks = entries.filter(e => e && e.kind === "identifier" && typeof e.value === "string" && e.value.startsWith("fallback:"))
    .map(e => e.value.slice("fallback:".length));
  const fallbackOk = fallbacks.every(f => COMPUTE_FALLBACKS.includes(f)) && (node.value === "cpu" || fallbacks.length > 0);
  return {
    node, body, enclosing, outputs: [],
    knownTarget: COMPUTE_TARGETS.includes(node.value),
    fallbackOk,
    inFlow,
  };
}

const FLOWS = ["pureFlowDecl", "flowDecl", "secureFlowDecl", "guardedFlowDecl", "governedFlowDecl", "fnDecl"];
const DECLARATIONS = ["letDecl", "mutDecl", "readonlyDecl", "staticDecl"];

function bindingName(value) {
  if (typeof value !== "string") return "";
  const colon = value.indexOf(":");
  const head = (colon < 0 ? value : value.slice(0, colon)).trim();
  const parts = head.split(" ").filter(part => part.length > 0);
  return parts.length > 0 ? parts[parts.length - 1] : "";
}

function scope(parent) {
  return { parent, vars: Object.create(null) };
}

const SCALAR_TYPES = ["Int", "Int8", "Int16", "Int32", "Int64", "UInt8", "UInt16", "UInt32", "UInt64",
  "Bool", "Boolean", "String", "SecureString", "Float", "Float16", "Float32", "Float64", "Double", "Decimal", "Char", "Byte"];

// Only declarations that establish a scalar value make a direct call to that binding invalid.
function scalarDeclaration(node) {
  const children = Array.isArray(node.children) ? node.children : [];
  const ref = children.find(c => c && c.kind === "typeRef");
  let annotated = "";
  if (typeof node.value === "string") {
    const colon = node.value.indexOf(":");
    if (colon >= 0) annotated = node.value.slice(colon + 1).trim();
  }
  if (ref !== undefined) {
    const type = typeof ref.value === "string" ? ref.value.trim() : "";
    return SCALAR_TYPES.includes(type) && (annotated === "" || annotated === type);
  }
  if (annotated !== "") return SCALAR_TYPES.includes(annotated);
  if (node.kind === "paramDecl") return false;
  const init = children[0];
  return !!init && ["numberLiteral", "stringLiteral", "boolLiteral", "charLiteral"].includes(init.kind);
}

function declare(s, name, kind, scalar = false) {
  if (name === "") return;
  if (s.scalars === undefined) s.scalars = Object.create(null);
  s.scalars[name] = scalar === true;
  // A later declaration in the same scope cannot turn an immutable binding into a mutable one.
  if (Object.hasOwn(s.vars, name) && s.vars[name] !== 1 && kind === 1) return;
  s.vars[name] = kind;
}

function scalarBinding(s, name) {
  for (let current = s; current; current = current.parent) {
    if (Object.hasOwn(current.vars, name)) return current.scalars !== undefined && current.scalars[name] === true;
  }
  return false;
}

function lookup(s, name) {
  for (let current = s; current; current = current.parent) {
    if (Object.hasOwn(current.vars, name)) return current.vars[name];
  }
  return 0;
}

function declarationKind(node) {
  if (node.kind === "mutDecl") return 1;
  if (node.kind === "readonlyDecl") return 3;
  if (node.kind === "paramDecl" && typeof node.value === "string" && node.value.startsWith("readonly ")) return 3;
  return 2;
}


function names(groups) {
  const out = Object.create(null);
  for (const group of groups) for (const name of group.split(" ")) if (name !== "") out[name] = true;
  return Object.freeze(out);
}

// Closed vocabulary from the language reference, the standard library registry and the native lowering tables.
// Resolving a name here does not grant permission to perform an effect.
const BUILTIN_READS = names([
  "AI AUD AccountId AccountsDB Actor AiError Allow Ambig AnyTensor ApiError",
  "Argon2 Array AuditLog AuditProof AuditRecord AuthError AuthToken Authority BCrypt BitOps32",
  "Bool Boolean Brand Byte Bytes CAD CHF CardNumber Channel Char",
  "Chemistry Classification ClassificationResult Classifier ClassifierModel ClinicalActor Clock CloseCap ConsentRecord Console",
  "Context CreateOrderRequest CreateOrderResponse CreatePatientRequest Crypto Css Csv CurrencyCode CustomerId Database",
  "Date DateOfBirth DateTime Db Deadline Decimal DecodeError Deny Diagnosis Dom",
  "Double Duration DynamicShape EUR Email EmailError EmailService Embedding EmbeddingModel EmbeddingResult",
  "Env Err Error ExecutionPlan ExportError File FileName FileSystem FinancialActor Float",
  "Float16 Float32 Float64 GBP Hash HealthError HealthRecord Hostname Html Http",
  "Int Int16 Int32 Int64 Int8 Invoice InvoiceId JPY Js Json",
  "JsonArray JsonBool JsonNull JsonNumber JsonObject JsonString LabResult Label Ldap List",
  "Log Map Math Matrix MedicalRecord Model ModelOutput Money Network NetworkError",
  "NhsNumber NoSql None NotificationError NotificationService Ok Option Order OrderError OrderId",
  "OrdersDB ParseError Password Path Patient PatientDB PatientError PatientId PatientName PatientProfileRequest",
  "PatientProfileResponse PatientReadRequest PatientRecord PatientsDB PaymentError PaymentMethodId PaymentService PaymentsDB PermissionError PhoneNumber",
  "Physics Policy Port Probability Process Product ProductId Prompt Random ReadOnlyView",
  "Record RecordError Reference ReferralError Regex Request Response Result RiskModel RiskScore",
  "Runtime RuntimeReport Score Script Secret Secrets SecureString SessionId Set Shell",
  "Signature Slice Some SortCode Sql Statistics String TPU TenantId Tensor",
  "Time Timestamp Token TraceId TransactionId Tri UInt16 UInt32 UInt64 UInt8",
  "USD Unit Url User UserError UserId UsersDB ValidationError Vector Verdict",
  "Void WebhookError WebhookEvent WebhookId Xml accounts ai append aud audit",
  "cad charAt charCount chf concat constantTimeEquals contains context count crypto",
  "database email encrypt endsWith env eur false first fs gbp",
  "get hkd http https includes indexOf isDigit isLetter isLower isNone",
  "isSome isUpper isWhitespace jpy json last length nzd orders parse",
  "patients payments print println range record redact sanitize seal secret",
  "sgd slice startsWith toInt toStr toString toml trim true unit",
  "unwrapOr usd users validate vault",
]);
export function isDocumentedBuiltinName(name) {
  return typeof name === "string" && Object.hasOwn(BUILTIN_READS, name);
}

const TYPE_DECLARATIONS = ["typeDecl", "recordDecl", "enumDecl", "hallmarkDecl", "bitfieldDecl", "resourceDecl"];
const METADATA = ["contractDecl", "typeRef", "effectRef", "typeDecl", "recordDecl", "enumDecl", "authorityDecl",
  "policyDecl", "accessDecl", "secretsBlock", "credentialDecl", "rotationDecl", "attributeDecl", "importDecl",
  "importPluginDecl", "assimilatedPluginDecl", "routeDecl", "apiDecl", "hallmarkDecl", "bitfieldDecl"];

function moduleName(node) {
  if (typeof node.value !== "string") return "";
  if (node.kind === "governedFlowDecl") {
    const parts = node.value.split(":");
    return parts.length >= 3 && parts[0] === "governed" ? parts.slice(2).join(":") : "";
  }
  if (FLOWS.includes(node.kind)) return node.value.trim();
  if (DECLARATIONS.includes(node.kind)) return bindingName(node.value);
  return node.value.split("<")[0].trim();
}

// Module-level names are visible throughout the module. Local bindings are excluded.
function collectModule(ast, table, origin) {
  const pending = Array.isArray(ast?.children) ? [...ast.children] : [];
  const seen = new WeakSet();
  while (pending.length > 0) {
    const node = pending.pop();
    if (!node || typeof node !== "object" || seen.has(node)) continue;
    seen.add(node);
    let name = "";
    let kind = 0;
    if (FLOWS.includes(node.kind)) { name = moduleName(node); kind = 1; }
    else if (TYPE_DECLARATIONS.includes(node.kind)) { name = moduleName(node); kind = 2; }
    else if (DECLARATIONS.includes(node.kind)) { name = moduleName(node); kind = 1; }
    else if (node.kind === "importPluginDecl" || node.kind === "assimilatedPluginDecl") { name = moduleName(node); kind = 1; }
    else if (node.kind === "vaultDecl") {
      name = "vault"; kind = 1;
      if (Array.isArray(node.children) && node.children.some(entry => entry && entry.kind === "vaultEntryDecl")) {
        if (!Object.hasOwn(table, "secure")) table.secure = { kind: 1, origin };
      }
    }
    else if (node.kind === "intentDecl" && typeof node.value === "string" && node.value.startsWith("event:")) {
      name = node.value.slice(6).trim(); kind = 1;
    }
    if (name !== "" && !Object.hasOwn(table, name)) table[name] = { kind, origin };
    if (node.kind === "enumDecl" && Array.isArray(node.children)) {
      for (const variant of node.children) {
        if (variant && variant.kind === "enumVariant" && typeof variant.value === "string") {
          const v = variant.value.split("(")[0].trim();
          if (v !== "" && !Object.hasOwn(table, v)) table[v] = { kind: 1, origin };
        }
      }
    }
    if ((node.kind === "gateDecl" || node.kind === "guardDecl") && Array.isArray(node.children)) {
      for (const child of node.children) pending.push(child);
    }
  }
}

// Local bindings declared anywhere in the program, used to detect out-of-scope reads
// of capitalized names. Ordinary variable reads are always checked.
function collectLocalNames(ast) {
  const out = Object.create(null);
  const pending = [ast];
  const seen = new WeakSet();
  while (pending.length > 0) {
    const node = pending.pop();
    if (!node || typeof node !== "object" || seen.has(node)) continue;
    seen.add(node);
    const children = Array.isArray(node.children) ? node.children : [];
    if (DECLARATIONS.includes(node.kind) || node.kind === "paramDecl") {
      const name = bindingName(node.value);
      if (name !== "") out[name] = true;
    } else if (node.kind === "forEachStmt" && typeof node.value === "string") {
      out[node.value] = true;
    } else if (node.kind === "matchArm" && node.value !== "__guard__" && children.length === 2 && children[0]?.kind === "identifier" && typeof children[0].value === "string") {
      out[children[0].value] = true;
    } else if (node.kind === "computeTargetBlock") {
      const body = children[0];
      for (const entry of body && Array.isArray(body.children) ? body.children : []) {
        if (entry && entry.kind === "assignStmt" && typeof entry.value === "string") out[entry.value] = true;
      }
    } else if (node.kind === "fnDecl" && typeof node.value === "string") {
      out[node.value] = true;
    }
    for (const child of children) pending.push(child);
  }
  return out;
}

function isDirective(node, parent) {
  if (node.kind !== "identifier" || typeof node.value !== "string") return false;
  const colon = node.value.indexOf(":");
  if (colon <= 0) return false;
  if (parent?.kind !== "block" && parent?.kind !== "matchArm") return false;
  return ["fallback", "prefer", "deny", "allow", "runtime", "learn", "optimise", "preserve", "emit", "audit"].includes(node.value.slice(0, colon));
}

export function checkImmutableBindings(ast, file = "input.fungi") {
  const diagnostics = [];
  if (!ast || typeof ast !== "object") {
    return [{ code: "FUNGI-BINDING-005", name: "IMMUTABLE_BINDING_REASSIGNED", severity: "error",
      message: "Cannot verify binding assignments because the program AST is missing.", location: { file, line: 1, column: 1 } }];
  }
  const root = scope(undefined);
  if (Array.isArray(ast.children)) {
    for (const child of ast.children) {
      if (child && child.kind === "staticDecl") declare(root, bindingName(child.value), 2, scalarDeclaration(child));
    }
  }

  // Separate read tables preserve the existing rules for assignments.
  const moduleNames = Object.create(null);
  collectModule(ast, moduleNames, 1);
  const localNames = collectLocalNames(ast);
  function checkRead(node, name, s, hidden, qualified) {
    let resolution = 0;
    if (typeof name === "string" && name !== "" && name !== hidden) {
      if (lookup(s, name) !== 0) resolution = 1;
      else if (Object.hasOwn(moduleNames, name)) resolution = moduleNames[name].origin;
      else if (Object.hasOwn(BUILTIN_READS, name)) resolution = 2;
      else if (qualified && ["security", "sink_monitor", "console", "shell"].includes(name)) resolution = 2;
    }
    if (policy === undefined) policy = loadImmutableBindingIntegrityPolicy();
    if (policy.ibExitK3(policy.ibReadK3(resolution)) !== 1) {
      const shown = typeof name === "string" ? name : "";
      diagnostics.push({
        code: "FUNGI-NAME-001",
        name: "UNDECLARED_NAME",
        severity: "error",
        message: "Cannot read '" + shown + "': it is not declared in the current scope.",
        location: node.location ?? { file, line: 1, column: 1 },
        suggestedFix: "Declare '" + shown + "' before using it, or pass it as a parameter.",
      });
    }
  }
  const active = [];
  const stack = [{ node: ast, scope: root }];
  while (stack.length > 0) {
    const item = stack.pop();
    if (item.exit) {
      active.pop();
      if (item.computeExit) {
        for (const name of item.computeExit.outputs) declare(item.computeExit.enclosing, name, 2);
      }
      continue;
    }
    if (item.declare) { declare(item.scope, item.declare, item.kind, item.scalar); continue; }
    const node = item.node;
    if (!node || typeof node !== "object") continue;
    if (active.includes(node)) {
      diagnostics.push({ code: "FUNGI-BINDING-005", name: "IMMUTABLE_BINDING_REASSIGNED", severity: "error",
        message: "Cannot verify binding assignments because the program AST is cyclic.", location: { file, line: 1, column: 1 } });
      return diagnostics;
    }
    active.push(node);
    let compute = item.compute;
    let inFlow = item.inFlow === true;
    if (FLOWS.includes(node.kind)) { compute = undefined; inFlow = true; }
    if (node.kind === "computeTargetBlock") {
      compute = computeContext(node, item.scope, inFlow);
      stack.push({ exit: true, computeExit: compute });
    } else {
      stack.push({ exit: true });
    }
    const children = Array.isArray(node.children) ? node.children : [];
    let current = item.scope;
    if (FLOWS.includes(node.kind) || node.kind === "block" || node.kind === "matchArm" || node.kind === "checkArm" || node.kind === "prefilterArm") {
      current = scope(current);
    }
    let reads = item.reads === true;
    let hidden = item.hidden;
    if (FLOWS.includes(node.kind)) reads = true;
    if (item.parent === ast && node.kind === "staticDecl") reads = true;
    if (METADATA.includes(node.kind)) reads = false;
    if (node.kind === "ensureDecl" && inFlow) {
      reads = true;
      current = scope(current);
      if (lookup(current, "result") === 0) declare(current, "result", 2);
    }
    if (node.kind === "fnDecl" && item.parent !== ast) declare(item.scope, moduleName(node), 2);
    if (reads) {
      const parent = item.parent;
      if (node.kind === "identifier") {
        const patternBinding = parent?.kind === "matchArm" && parent.value !== "__guard__" &&
          Array.isArray(parent.children) && parent.children.length === 2 && parent.children[0] === node;
        const label = parent?.kind === "callExpr" && children.length > 0;
        const first = typeof node.value === "string" ? node.value.charAt(0) : "";
        const capitalized = first >= "A" && first <= "Z";
        const checked = !capitalized || Object.hasOwn(localNames, node.value);
        if (!patternBinding && !label && !isDirective(node, parent) && node.value !== "<error>" && checked) {
          const qualified = Array.isArray(parent?.children) && parent.children[0] === node &&
            (parent.kind === "memberExpr" || (parent.kind === "callExpr" && parent.callStyle === "method"));
          checkRead(node, node.value, current, hidden, qualified);
        }
      }
    }
    if (reads && node.kind === "callExpr" && node.callStyle !== "method") {
      const raw = node.value;
      if (raw !== "#record" && raw !== "#record-update") {
        const name = typeof raw === "string" && raw.startsWith("step:") ? raw.slice(5) : raw;
        const malformed = typeof name !== "string" || name === "" || name.startsWith("#");
        const local = !malformed && lookup(current, name) !== 0 && name !== hidden;
        let resolution = -2;
        let message = "";
        if (malformed) {
          resolution = 0;
          message = "Cannot resolve a call with a missing or malformed target.";
        } else if (local && scalarBinding(current, name)) {
          resolution = 0;
          message = "Cannot call '" + name + "': it is a scalar value, not a callable declaration.";
        } else if (!local) {
          const runtimeNamespace = ["security", "sink_monitor", "console", "shell"].includes(name);
          if (Object.hasOwn(localNames, name) || runtimeNamespace) {
            if (name === hidden) resolution = 0;
            else if (Object.hasOwn(moduleNames, name)) resolution = moduleNames[name].origin;
            else if (Object.hasOwn(BUILTIN_READS, name)) resolution = 2;
            else resolution = 0;
            message = "Cannot call '" + name + "': it is not declared in the current scope.";
          }
        }
        if (resolution !== -2) {
          if (policy === undefined) policy = loadImmutableBindingIntegrityPolicy();
          if (policy.ibExitK3(policy.ibCallK3(resolution)) !== 1) {
            diagnostics.push({
              code: "FUNGI-NAME-001",
              name: "UNDECLARED_NAME",
              severity: "error",
              message,
              location: node.location ?? { file, line: 1, column: 1 },
              suggestedFix: "Call a flow or local function declared in the current scope.",
            });
          }
        }
      }
    }
    const next = [];
    const pushChildren = (s, list = children) => { for (const child of list) next.push({ node: child, scope: s, compute, inFlow, parent: node }); };

    if (DECLARATIONS.includes(node.kind)) {
      pushChildren(current);
      next.push({ declare: bindingName(node.value), kind: declarationKind(node), scope: current, scalar: scalarDeclaration(node) });
    } else if (node.kind === "paramDecl") {
      declare(current, bindingName(node.value), declarationKind(node), scalarDeclaration(node));
      pushChildren(current);
    } else if (node.kind === "forEachStmt") {
      const loop = scope(current);
      if (children.length > 0) next.push({ node: children[0], scope: current, compute, inFlow, parent: node });
      declare(loop, typeof node.value === "string" ? node.value : "", 2);
      pushChildren(loop, children.slice(1));
    } else {
      if (node.kind === "matchArm" && node.value !== "__guard__" && children.length === 2 && children[0]?.kind === "identifier") {
        declare(current, typeof children[0].value === "string" ? children[0].value : "", 2);
      }
      if (node.kind === "assignStmt") {
        const name = typeof node.value === "string" ? node.value : "";
        const binding = lookup(current, name);
        if (binding === 0) {
          const location = node.location ?? { file, line: 1, column: 1 };
          if (compute) {
            const direct = compute.inFlow && name !== "" && item.parent === compute.body;
            const hasValue = children.length === 1 && children[0] !== null && typeof children[0] === "object";
            if (policy === undefined) policy = loadImmutableBindingIntegrityPolicy();
            const allowed = policy.ibExitK3(policy.ibComputeOutputK3(direct ? 1 : 0, compute.knownTarget ? 1 : 0, compute.fallbackOk ? 1 : 0, hasValue ? 1 : 0));
            if (allowed === 1) {
              declare(current, name, 2);
              compute.outputs.push(name);
              hidden = name;
            } else {
              const missingFallback = compute.knownTarget && !compute.fallbackOk;
              diagnostics.push({
                code: missingFallback ? "FUNGI-TARGET-001" : "FUNGI-NAME-001",
                name: missingFallback ? "COMPUTE_TARGET_FALLBACK_MISSING" : "UNDECLARED_NAME",
                severity: "error",
                message: "Cannot define compute output '" + name + "'. A compute output must be a direct assignment in a compute block with a recognized target, a valid fallback where required, and a value.",
                location,
                suggestedFix: "Write the output directly inside a supported compute block and add a fallback such as 'fallback cpu'.",
              });
            }
          } else {
            diagnostics.push({
              code: "FUNGI-NAME-001",
              name: "UNDECLARED_NAME",
              severity: "error",
              message: "Cannot assign to '" + name + "': it is not declared in the current scope.",
              location,
              suggestedFix: "Declare '" + name + "' with mut before assigning to it.",
            });
          }
        }
        if (binding !== 0 && verdict(binding) !== 1) {
          diagnostics.push({
            code: "FUNGI-BINDING-005",
            name: "IMMUTABLE_BINDING_REASSIGNED",
            severity: "error",
            message: "Cannot reassign immutable binding '" + name + "'. Use 'mut' if reassignment is intended.",
            location: node.location ?? { file, line: 1, column: 1 },
            suggestedFix: "Declare '" + name + "' with mut if reassignment is intended, or bind the new value to a different name.",
          });
        }
      }
      pushChildren(current);
    }
    for (let i = next.length - 1; i >= 0; i--) {
      next[i].reads = reads;
      next[i].hidden = hidden;
      stack.push(next[i]);
    }
  }
  return diagnostics;
}
