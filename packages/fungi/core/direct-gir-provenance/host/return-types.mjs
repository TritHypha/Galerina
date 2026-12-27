// Checks returned values, binding initializers, assignments, local call arguments and record fields against declared types.
// An expression whose type cannot be determined remains UNKNOWN and produces no mismatch.
import { isAssignmentCompatible, parseTypeString } from "../../core-compiler/host/type-policy.mjs";

const FLOWS = ["pureFlowDecl", "flowDecl", "secureFlowDecl", "guardedFlowDecl", "governedFlowDecl", "fnDecl"];
const BINDINGS = ["letDecl", "mutDecl", "readonlyDecl", "staticDecl"];
const SKIP = ["contractDecl", "typeRef", "effectRef", "accessDecl", "policyDecl", "typeDecl", "recordDecl", "enumDecl", "ensureDecl"];
const QUALIFIERS = ["protected", "redacted", "unsafe", "safe", "secret", "tainted", "readonly"];
const INTEGERS = ["Int", "Int8", "Int16", "Int32", "Int64", "UInt8", "UInt16", "UInt32", "UInt64", "Byte"];
const FLOATS = ["Float", "Float16", "Float32", "Float64", "Double"];
const NUMERIC = [...INTEGERS, ...FLOATS, "Decimal"];
const KNOWN = [...NUMERIC, "Bool", "String", "Char", "SecureString", "Bytes", "Timestamp", "Duration", "Date", "Time", "DateTime",
  "Array", "List", "Set", "Map", "Option", "Result", "Money", "Verdict", "Tri"];
// Int is an alias of Int32. Only lossless integer widening is implicit.
const WIDTHS = Object.freeze(Object.assign(Object.create(null), {
  Int: [32, true], Int32: [32, true], Int8: [8, true], Int16: [16, true],
  UInt8: [8, false], Byte: [8, false], UInt16: [16, false], UInt32: [32, false],
  Int64: [64, true], UInt64: [64, false],
}));
function integerFits(from, to) {
  const [fb, fs] = WIDTHS[from];
  const [tb, ts] = WIDTHS[to];
  if (fs === ts) return fb <= tb;
  if (!fs && ts) return fb < tb;
  return false;
}
function integerLiteral(n) {
  if (n?.kind === "unaryExpr" && (n.value === "-" || n.value === "+")) n = children(n)[0];
  return n?.kind === "numberLiteral" && numberType(n.value) === "Int";
}
// A fractional literal takes the Decimal type from its context; a Float binding does not.
function decimalLiteral(n) {
  if (n?.kind === "unaryExpr" && (n.value === "-" || n.value === "+")) n = children(n)[0];
  return n?.kind === "numberLiteral" && numberType(n.value) === "Float";
}
const UNCERTAIN = ["", "Auto", "Unknown", "UNKNOWN", "Any", "_"];

const dict = () => Object.create(null);
const children = node => node && Array.isArray(node.children) ? node.children : [];

function stripQualifiers(raw) {
  let value = typeof raw === "string" ? raw.trim() : "";
  for (let changed = true; changed;) {
    changed = false;
    for (const q of QUALIFIERS) {
      if (value.startsWith(q + " ")) {
        value = value.slice(q.length).trim();
        changed = true;
      }
    }
  }
  return value;
}

function splitBinding(value) {
  if (typeof value !== "string") return { name: "", type: "" };
  const colon = value.indexOf(":");
  const left = (colon < 0 ? value : value.slice(0, colon)).trim();
  const words = left.split(" ").filter(w => w !== "");
  return {
    name: words.length > 0 ? words[words.length - 1] : "",
    type: colon < 0 ? "" : value.slice(colon + 1).trim(),
  };
}

function flowName(node) {
  if (typeof node.value !== "string") return "";
  if (node.kind === "governedFlowDecl") {
    const parts = node.value.split(":");
    return parts.length >= 3 ? parts.slice(2).join(":") : "";
  }
  return node.value.trim();
}

function numberType(value) {
  const v = String(value ?? "").trim();
  if (v.startsWith("0x") || v.startsWith("0X") || v.startsWith("0b") || v.startsWith("0B") || v.startsWith("0o") || v.startsWith("0O")) return "Int";
  if (v.includes(".") || v.includes("e") || v.includes("E")) return "Float";
  return "Int";
}

function parameterInfo(child) {
  const p = splitBinding(child.value);
  const ref = children(child).find(x => x?.kind === "typeRef");
  return { name: p.name, type: ref && typeof ref.value === "string" ? ref.value : p.type };
}

export function checkReturnTypes(ast, flows, file = "input.fungi", decide, decideAssignment = decide, decideRecord = decideAssignment, decideComposite = decideRecord, decideCall = decideComposite, decideUnambiguous = decideCall) {
  const diagnostics = [];
  const aliases = dict();
  const nominal = dict();
  const topFlows = dict();
  const metadata = dict();
  for (const f of Array.isArray(flows) ? flows : []) {
    if (f && typeof f.name === "string" && !Object.hasOwn(metadata, f.name)) metadata[f.name] = f;
  }

  const declaredReturn = node => {
    const name = flowName(node);
    const ref = children(node).find(c => c?.kind === "typeRef");
    if (ref && typeof ref.value === "string") return ref.value;
    if (Object.hasOwn(metadata, name) && typeof metadata[name].returnType === "string") return metadata[name].returnType;
    return "";
  };

  const collect = [ast];
  const seen = new WeakSet();
  while (collect.length > 0) {
    const n = collect.pop();
    if (!n || typeof n !== "object" || seen.has(n)) continue;
    seen.add(n);
    if (n.kind === "typeDecl" && typeof n.value === "string") {
      const ref = children(n).find(c => c?.kind === "typeRef");
      if (ref && typeof ref.value === "string") {
        const name = n.value.trim();
        if (Object.hasOwn(aliases, name) && aliases[name] !== ref.value) aliases[name] = "";
        else aliases[name] = ref.value;
      }
    } else if ((n.kind === "recordDecl" || n.kind === "enumDecl") && typeof n.value === "string") {
      nominal[n.value.trim()] = n.kind === "recordDecl" ? "record" : "enum";
    }
    for (const c of children(n)) collect.push(c);
  }

  // Closed record schemas. Ambiguous or conflicting declarations remain UNKNOWN.
  const recordSchemas = dict();
  const inlineRecords = dict();
  function registerRecord(name, nodes) {
    if (Object.hasOwn(recordSchemas, name)) {
      recordSchemas[name] = undefined;
      return;
    }
    const fields = dict();
    for (const field of nodes) {
      if (field?.kind !== "paramDecl" || typeof field.value !== "string") {
        recordSchemas[name] = undefined;
        return;
      }
      const colon = field.value.indexOf(":");
      const fieldName = colon < 0 ? "" : field.value.slice(0, colon).trim();
      if (fieldName === "" || Object.hasOwn(fields, fieldName)) {
        recordSchemas[name] = undefined;
        return;
      }
      fields[fieldName] = field.value.slice(colon + 1).trim();
    }
    recordSchemas[name] = fields;
  }
  const schemaPending = [ast];
  const schemaSeen = new WeakSet();
  while (schemaPending.length > 0) {
    const n = schemaPending.pop();
    if (!n || typeof n !== "object" || schemaSeen.has(n)) continue;
    schemaSeen.add(n);
    if (typeof n.value === "string") {
      const name = n.value.trim();
      if (n.kind === "recordDecl") registerRecord(name, children(n));
      else if (n.kind === "typeDecl") {
        const ref = children(n).find(c => c?.kind === "typeRef");
        if (ref?.value === "record") {
          registerRecord(name, children(ref));
          inlineRecords[name] = true;
        }
      }
    }
    for (const c of children(n)) schemaPending.push(c);
  }
  for (const name of Object.keys(recordSchemas)) {
    if ((Object.hasOwn(aliases, name) && !Object.hasOwn(inlineRecords, name)) ||
        (Object.hasOwn(nominal, name) && nominal[name] !== "record")) {
      recordSchemas[name] = undefined;
    }
  }

  // Resolve a type and the aliases inside its generic arguments, stopping on cycles.
  function resolve(raw) {
    let value = stripQualifiers(raw);
    const chain = [];
    while (Object.hasOwn(aliases, value)) {
      if (Object.hasOwn(inlineRecords, value)) return value;
      if (chain.includes(value)) return "";
      chain.push(value);
      value = stripQualifiers(aliases[value]);
    }
    return value;
  }

  function baseOf(type) {
    return parseTypeString(resolve(type)).base;
  }

  function known(type) {
    const t = resolve(type);
    if (UNCERTAIN.includes(t)) return false;
    const base = parseTypeString(t).base;
    if (Object.hasOwn(nominal, base) || (Object.hasOwn(recordSchemas, base) && recordSchemas[base])) return true;
    return KNOWN.includes(base);
  }

  const anonymousRecords = dict();
  const anonymousKeys = dict();
  let anonymousCount = 0;
  function anonymousType(fields) {
    const names = Object.keys(fields).sort();
    const key = JSON.stringify(names.map(name => [name, resolve(fields[name])]));
    if (Object.hasOwn(anonymousKeys, key)) return anonymousKeys[key];
    const name = "#AnonymousRecord" + String(++anonymousCount);
    anonymousRecords[name] = fields;
    anonymousKeys[key] = name;
    return name;
  }
  const isAnonymous = type => Object.hasOwn(anonymousRecords, type);
  function displayTypeOnce(type) {
    if (typeof type !== "string" || !type.includes("#AnonymousRecord")) return type;
    let out = "";
    let i = 0;
    while (i < type.length) {
      const at = type.indexOf("#AnonymousRecord", i);
      if (at < 0) { out += type.slice(i); break; }
      out += type.slice(i, at);
      let end = at + "#AnonymousRecord".length;
      while (end < type.length && type[end] >= "0" && type[end] <= "9") end++;
      const name = type.slice(at, end);
      if (isAnonymous(name)) {
        const fields = anonymousRecords[name];
        out += "{ " + Object.keys(fields).map(f => f + ": " + (fields[f] || "Auto")).join(", ") + " }";
      } else out += name;
      i = end;
    }
    return out;
  }

  function displayType(type) {
    let value = type;
    for (let i = 0; i < 64 && typeof value === "string" && value.includes("#AnonymousRecord"); i++) {
      value = displayTypeOnce(value);
    }
    return value;
  }

  function compareAnonymous(expected, actual, depth) {
    const ea = isAnonymous(expected);
    const aa = isAnonymous(actual);
    const ef = ea ? anonymousRecords[expected] : Object.hasOwn(recordSchemas, expected) ? recordSchemas[expected] : undefined;
    const af = aa ? anonymousRecords[actual] : Object.hasOwn(recordSchemas, actual) ? recordSchemas[actual] : undefined;
    if (ef && af) {
      if (depth >= 16) return 0;
      const en = Object.keys(ef), an = Object.keys(af);
      if (en.length !== an.length || en.some(name => !Object.hasOwn(af, name))) return -1;
      let result = 1;
      for (const name of en) {
        const c = compare(ef[name], af[name], depth + 1);
        if (c === -1) return -1;
        if (c === 0) result = 0;
      }
      return result;
    }
    if (aa) {
      // HTTP responses and JSON values may be written as anonymous records.
      if (expected === "Response" || expected === "Json" || expected === "Record") return 1;
      if (!known(expected)) return 0;
      return -1;
    }
    if (ea) {
      if (!known(actual)) return 0;
      return -1;
    }
    return 0;
  }

  // +1 compatible, 0 unknown, -1 definite mismatch.
  function compare(expectedRaw, actualRaw, depth = 0) {
    const expected = resolve(expectedRaw);
    const actual = resolve(actualRaw);
    if (UNCERTAIN.includes(expected) || UNCERTAIN.includes(actual)) return 0;
    if (expected === actual) return 1;
    if (isAnonymous(expected) || isAnonymous(actual)) return compareAnonymous(expected, actual, depth);
    const e = parseTypeString(expected);
    const a = parseTypeString(actual);
    if (Object.hasOwn(WIDTHS, expected) && Object.hasOwn(WIDTHS, actual)) {
      return integerFits(actual, expected) ? 1 : -1;
    }
    if (e.base === a.base) {
      if (e.args.length === 0 || a.args.length === 0) return 1;
      if (e.args.length !== a.args.length) return 0;
      if (depth >= 16) return 0;
      let result = 1;
      for (let i = 0; i < e.args.length; i++) {
        const c = compare(e.args[i], a.args[i], depth + 1);
        if (c === -1) return -1;
        if (c === 0) result = 0;
      }
      return result;
    }
    if (!known(expected) || !known(actual)) return 0;
    if (isAssignmentCompatible(expected, actual)) return 1;
    if (expected === "Double" && a.base === "Float") return 1;
    return -1;
  }

  // Contextual numeric literals keep their contextual type inside constructors and records.
  // Only direct literals are contextual; a previously inferred binding retains its own type.
  function compareExpression(expectedRaw, expr, actualRaw, s, depth = 0) {
    const ordinary = compare(expectedRaw, actualRaw);
    if (ordinary !== -1 || !expr || depth >= 16) return ordinary;
    const expected = resolve(expectedRaw);
    const actual = resolve(actualRaw);
    if ((integerLiteral(expr) && Object.hasOwn(WIDTHS, expected)) ||
        (decimalLiteral(expr) && expected === "Decimal")) return 1;

    if (isRecordLiteral(expr) && typeof expr.typeName !== "string" && isAnonymous(actual)) {
      const ef = isAnonymous(expected) ? anonymousRecords[expected] :
        Object.hasOwn(recordSchemas, expected) ? recordSchemas[expected] : undefined;
      if (!ef) return ordinary;
      const af = anonymousRecords[actual];
      const en = Object.keys(ef), an = Object.keys(af);
      if (en.length !== an.length || en.some(name => !Object.hasOwn(af, name))) return -1;
      const values = dict();
      for (const field of children(expr)) {
        if (field?.kind === "identifier" && typeof field.value === "string" && !Object.hasOwn(values, field.value)) {
          values[field.value] = children(field)[0];
        }
      }
      let result = 1;
      for (const name of en) {
        const c = compareExpression(ef[name], values[name], af[name], s, depth + 1);
        if (c === -1) return -1;
        if (c === 0) result = 0;
      }
      return result;
    }

    if (expr.kind === "callExpr" && expr.callStyle !== "method" && ["Ok", "Err", "Some"].includes(expr.value) &&
        !lookup(s, expr.value) && !Object.hasOwn(topFlows, expr.value)) {
      const e = parseTypeString(expected), a = parseTypeString(actual);
      const index = expr.value === "Err" ? 1 : 0;
      const payload = children(expr)[0];
      if (e.base !== a.base || e.args.length !== a.args.length || index >= e.args.length || !payload) return ordinary;
      let result = 1;
      for (let i = 0; i < e.args.length; i++) {
        const c = i === index ? compareExpression(e.args[i], payload, a.args[i], s, depth + 1) : compare(e.args[i], a.args[i]);
        if (c === -1) return -1;
        if (c === 0) result = 0;
      }
      return result;
    }

    if (expr.kind === "matchExpr") {
      const c = children(expr);
      const subject = c[0] ? infer(c[0], s) : "";
      let result = 1;
      let count = 0;
      for (const arm of c.slice(1)) {
        if (arm?.kind !== "matchArm") return ordinary;
        const r = armResult(arm, matchArmScope(arm, s, subject));
        if (!r.expr || DIVERGING.includes(r.expr.kind)) continue;
        if (NON_VALUE.includes(r.expr.kind)) return ordinary;
        count++;
        const v = compareExpression(expected, r.expr, infer(r.expr, r.s), r.s, depth + 1);
        if (v === -1) return -1;
        if (v === 0) result = 0;
      }
      return count > 0 ? result : ordinary;
    }
    return ordinary;
  }

  const isRecordLiteral = n => n?.kind === "callExpr" && n.value === "#record" && n.callStyle !== "method";
  const checkedRecords = new WeakSet();
  const siteCodes = {
    return: ["FUNGI-TYPE-008", "INVALID_RETURN_TYPE"],
    assignment: ["FUNGI-TYPE-002", "TYPE_MISMATCH"],
    argument: ["FUNGI-TYPE-005", "INVALID_ARGUMENT_TYPE"],
  };

  function recordDiagnostic(n, s, site, message, mismatch) {
    const verdict = decideRecord ? decideRecord(-1) : -1;
    if (verdict === 1 || verdict === 0) return;
    const [code, name] = siteCodes[site];
    const d = {
      code, name, severity: "error", message,
      location: n.location ?? s.flow?.node.location ?? { file, line: 1, column: 1 },
      suggestedFix: "Use only the fields declared by the record, and provide every required field exactly once.",
    };
    if (mismatch) d.typeMismatch = mismatch;
    diagnostics.push(d);
  }

  const checkedMatches = new WeakSet();
  function compositeDiagnostic(n, s, site, message, from, to) {
    const [code, name] = siteCodes[site];
    diagnostics.push({
      code, name, severity: "error", message,
      typeMismatch: { fromType: resolve(from), toType: resolve(to), site },
      location: n.location ?? s.flow?.node.location ?? { file, line: 1, column: 1 },
      suggestedFix: "Make every match arm produce a value compatible with the expected type.",
    });
  }

  function checkMatchContext(n, expected, s, site, pending) {
    if (checkedMatches.has(n)) return;
    checkedMatches.add(n);
    const c = children(n);
    const subject = c[0] ? infer(c[0], s) : "";
    const values = [];
    let statementArm = false;
    for (const arm of c.slice(1)) {
      if (arm?.kind !== "matchArm") continue;
      const result = armResult(arm, matchArmScope(arm, s, subject));
      const expr = result.expr;
      if (!expr || DIVERGING.includes(expr.kind)) continue;
      if (NON_VALUE.includes(expr.kind)) { statementArm = true; continue; }
      const actual = infer(expr, result.s);
      values.push({ expr, s: result.s, actual });
      pending.push({ expected, expr, s: result.s });
    }

    let reported = false;
    if (!UNCERTAIN.includes(expected)) {
      for (const value of values) {
        const expr = value.expr;
        // Direct record literals are checked field by field against a declared record.
        if (isRecordLiteral(expr) && Object.hasOwn(recordSchemas, expected) && recordSchemas[expected]) continue;
        const literal = (integerLiteral(expr) && Object.hasOwn(WIDTHS, expected)) ||
          (decimalLiteral(expr) && expected === "Decimal");
        const comparison = literal ? 1 : compareExpression(expected, expr, value.actual, value.s);
        const verdict = decideComposite ? decideComposite(comparison) : comparison;
        if (verdict !== 1 && verdict !== 0) {
          compositeDiagnostic(expr, value.s, site,
            "Match arm produces '" + value.actual + "' but the expected type is '" + expected + "'.",
            value.actual, expected);
          reported = true;
        }
      }
    }
    if (reported || statementArm) return;
    let joined = "";
    for (const value of values) {
      const actual = resolve(value.actual);
      if (UNCERTAIN.includes(actual)) continue;
      if (joined === "") { joined = actual; continue; }
      const next = joinTypes(joined, actual);
      if (next !== "") { joined = next; continue; }
      // Contextual literals can make different numeric arms valid for one expected type.
      if (!UNCERTAIN.includes(expected)) {
        const allCompatible = values.every(v => {
          const e = v.expr;
          return (integerLiteral(e) && Object.hasOwn(WIDTHS, expected)) ||
            (decimalLiteral(e) && expected === "Decimal") ||
            compareExpression(expected, v.expr, v.actual, v.s) !== -1;
        });
        if (allCompatible) continue;
      }
      const verdict = decideComposite ? decideComposite(-1) : -1;
      if (verdict !== 1 && verdict !== 0) {
        compositeDiagnostic(value.expr, value.s, site,
          "Match arms produce incompatible types '" + joined + "' and '" + actual + "'.",
          actual, joined);
      }
      break;
    }
  }

  function checkRecordContext(expectedRaw, expr, initialContextScope, site) {
    const pending = [{ expected: expectedRaw, expr }];
    const seenContext = new WeakSet();
    while (pending.length > 0) {
      const item = pending.pop();
      const n = item.expr;
      if (!n || typeof n !== "object" || seenContext.has(n)) continue;
      seenContext.add(n);
      const expected = resolve(item.expected);
      const s = item.s ?? initialContextScope;
      if (n.kind === "callExpr" && n.callStyle !== "method" && ["Ok", "Err", "Some"].includes(n.value) &&
          !lookup(s, n.value) && !Object.hasOwn(topFlows, n.value)) {
        const p = parseTypeString(expected);
        let payload = "";
        if ((n.value === "Ok" && p.base === "Result") || (n.value === "Some" && p.base === "Option")) payload = p.args[0] ?? "";
        else if (n.value === "Err" && p.base === "Result") payload = p.args[1] ?? "";
        if (children(n)[0]) pending.push({ expected: payload, expr: children(n)[0], s });
        continue;
      }
      if (n.kind === "matchExpr") {
        checkMatchContext(n, expected, s, site, pending);
        continue;
      }
      const update = n.kind === "callExpr" && n.value === "#record-update" && n.callStyle !== "method";
      if (!isRecordLiteral(n) && !update) continue;
      if (checkedRecords.has(n)) continue;
      checkedRecords.add(n);

      let recordName = expected;
      let fields = Object.hasOwn(recordSchemas, expected) ? recordSchemas[expected] : undefined;
      const named = isRecordLiteral(n) && typeof n.typeName === "string" ? resolve(n.typeName) : "";
      if (named !== "" && Object.hasOwn(recordSchemas, named) && recordSchemas[named]) {
        // A named literal is checked against its own declaration; a different expected type
        // is reported by the ordinary compatibility check.
        if (!fields || named !== expected) {
          recordName = named;
          fields = recordSchemas[named];
        }
      }
      if (update && !fields) {
        const spreads = children(n).filter(f => f?.kind === "identifier" && f.value === "#spread");
        if (spreads.length === 1) {
          const base = resolve(infer(children(spreads[0])[0], s));
          if (Object.hasOwn(recordSchemas, base) && recordSchemas[base]) {
            recordName = base;
            fields = recordSchemas[base];
          }
        }
      }

      const present = dict();
      const problems = [];
      for (const field of children(n)) {
        if (update && field?.kind === "identifier" && field.value === "#spread") continue;
        if (field?.kind !== "identifier" || typeof field.value !== "string") continue;
        const name = field.value;
        if (Object.hasOwn(present, name)) {
          problems.push("duplicate field '" + name + "'");
          continue;
        }
        present[name] = field;
        if (fields && !Object.hasOwn(fields, name)) problems.push("unknown field '" + name + "'");
      }
      if (fields && !update) {
        for (const name of Object.keys(fields)) {
          if (!Object.hasOwn(present, name)) problems.push("missing field '" + name + "'");
        }
      }
      if (problems.length > 0) {
        const label = fields ? "Record literal does not match '" + recordName + "'" : "Record literal is invalid";
        recordDiagnostic(n, s, site, label + ": " + problems.join("; ") + ".");
      }
      if (!fields) continue;
      for (const name of Object.keys(present)) {
        if (!Object.hasOwn(fields, name)) continue;
        const value = children(present[name])[0];
        if (!value) continue;
        const fieldType = fields[name];
        pending.push({ expected: fieldType, expr: value, s });
        const actual = infer(value, s);
        const literal = (integerLiteral(value) && Object.hasOwn(WIDTHS, resolve(fieldType))) ||
          (decimalLiteral(value) && resolve(fieldType) === "Decimal");
        const comparison = literal || handledComposite(fieldType, value) ? 1 : compareExpression(fieldType, value, actual, s);
        const verdict = decideRecord ? decideRecord(comparison) : comparison;
        if (verdict !== 1 && verdict !== 0) {
          recordDiagnostic(present[name], s, site,
            "Record '" + recordName + "' field '" + name + "' expects '" + fieldType + "' but received '" + actual + "'.",
            { fromType: resolve(actual), toType: resolve(fieldType), site });
        }
      }
    }
  }

  const root = { parent: undefined, vars: dict(), flow: undefined };
  const scope = (parent, flow = parent?.flow) => ({ parent, vars: dict(), flow });
  function lookup(s, name) {
    for (let c = s; c; c = c.parent) if (Object.hasOwn(c.vars, name)) return c.vars[name];
    return undefined;
  }
  function declare(s, name, type, annotated = false, declaredType = annotated ? type : "") {
    if (name !== "") s.vars[name] = { type: type ?? "", annotated, declaredType: declaredType ?? "", initialType: type ?? "" };
  }

  function handledComposite(expected, expr) {
    if (expr?.kind === "matchExpr") return true;
    const e = resolve(expected);
    return isRecordLiteral(expr) && typeof expr.typeName !== "string" &&
      Object.hasOwn(recordSchemas, e) && !!recordSchemas[e];
  }

  function refusedAssignment(expected, expr, s) {
    if (!expected || !expr) return undefined;
    if (handledComposite(expected, expr)) return undefined;
    const actual = infer(expr, s);
    const literalWidening = (integerLiteral(expr) && Object.hasOwn(WIDTHS, resolve(expected))) ||
        (decimalLiteral(expr) && resolve(expected) === "Decimal");
    const comparison = literalWidening ? 1 : compareExpression(expected, expr, actual, s);
    const verdict = decideAssignment ? decideAssignment(comparison) : comparison;
    return verdict !== 1 && verdict !== 0 ? { actual } : undefined;
  }

  function assignmentDiagnostic(n, s, name, expected, actual) {
    diagnostics.push({
      code: "FUNGI-TYPE-002",
      name: "TYPE_MISMATCH",
      severity: "error",
      message: "Cannot assign '" + actual + "' to '" + expected + "'. Binding: '" + name + "'.",
      typeMismatch: { fromType: resolve(actual), toType: resolve(expected), site: "assignment" },
      location: n.location ?? s.flow?.node.location ?? { file, line: 1, column: 1 },
      suggestedFix: "Use a value of type '" + expected + "', or correct the type declaration of '" + name + "'.",
    });
  }

  // Every parameter of a known local flow must receive exactly one argument.
  function checkCallBinding(n, s, name, callee, params) {
    const names = params.map(p => p.name);
    // An unresolved or malformed signature remains UNKNOWN.
    if (names.some((p, i) => p === "" || names.indexOf(p) !== i)) return;
    const args = children(n);
    const bound = params.map(() => false);
    const problems = [];
    const report = (node, code, label, message) => {
      problems.push({ node, code, label, message });
    };
    let positional = 0;
    let extra = false;
    let unknown = false;
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      let index;
      if (arg?.kind === "identifier" && children(arg).length === 1) {
        index = names.indexOf(arg.value);
        if (index < 0) {
          unknown = true;
          report(arg, "FUNGI-TYPE-005", "INVALID_ARGUMENT",
            "Call to '" + name + "' has unknown named argument '" + String(arg.value) + "'.");
          continue;
        }
      } else {
        index = positional++;
        if (index >= params.length) {
          extra = true;
          continue;
        }
      }
      if (bound[index]) {
        report(arg, "FUNGI-TYPE-005", "INVALID_ARGUMENT",
          "Call to '" + name + "' supplies parameter '" + names[index] + "' more than once.");
        continue;
      }
      bound[index] = true;
    }
    const missing = [];
    for (let i = 0; i < params.length; i++) {
      if (!bound[i]) missing.push("'" + names[i] + "'");
    }
    if (extra) {
      report(n, "FUNGI-TYPE-007", "INVALID_ARGUMENT_COUNT",
        "Flow '" + name + "' expects " + String(params.length) + " argument" + (params.length === 1 ? "" : "s") +
        " but received " + String(args.length) + ".");
    }
    // An unknown label already explains why its intended parameter may be unbound.
    if (missing.length > 0 && !unknown) {
      report(n, "FUNGI-TYPE-007", "INVALID_ARGUMENT_COUNT",
        "Call to '" + name + "' is missing required argument" + (missing.length === 1 ? " " : "s ") + missing.join(", ") + ".");
    }
    for (const problem of problems) {
      const verdict = decideCall ? decideCall(-1) : -1;
      if (verdict === 1 || verdict === 0) continue;
      diagnostics.push({
        code: problem.code, name: problem.label, severity: "error", message: problem.message,
        location: problem.node?.location ?? n.location ?? s.flow?.node.location ?? { file, line: 1, column: 1 },
        suggestedFix: "Supply each declared parameter of '" + name + "' exactly once.",
      });
    }
  }

  function checkCallArguments(n, s) {
    if (typeof n.value !== "string" || n.callStyle === "method") return;
    const name = n.value.startsWith("step:") ? n.value.slice(5) : n.value;
    if (name.startsWith("#")) return;
    const local = lookup(s, name);
    let callee;
    if (local) callee = local.flow;
    else if (Object.hasOwn(topFlows, name) && topFlows[name].length === 1) callee = topFlows[name][0];
    if (!callee) return;
    const params = children(callee).filter(c => c?.kind === "paramDecl").map(parameterInfo);
    const args = children(n);
    checkCallBinding(n, s, name, callee, params);
    let positional = 0;
    for (let i = 0; i < args.length; i++) {
      let expr = args[i];
      let index = -1;
      if (expr?.kind === "identifier" && children(expr).length === 1) {
        index = params.findIndex(p => p.name === expr.value);
        expr = children(expr)[0];
      } else {
        index = positional;
        positional++;
      }
      if (index < 0 || index >= params.length) continue;
      const expected = params[index].type;
      checkRecordContext(expected, expr, s, "argument");
      const mismatch = refusedAssignment(expected, expr, s);
      if (mismatch) {
        diagnostics.push({
          code: "FUNGI-TYPE-005",
          name: "INVALID_ARGUMENT_TYPE",
          severity: "error",
          message: "Argument " + String(index + 1) + " to '" + name + "' expects '" + expected + "' but received '" + mismatch.actual + "'.",
          typeMismatch: { fromType: resolve(mismatch.actual), toType: resolve(expected), site: "argument" },
          location: expr.location ?? n.location ?? s.flow?.node.location ?? { file, line: 1, column: 1 },
          suggestedFix: "Pass a value of type '" + expected + "' for parameter '" + params[index].name + "'.",
        });
      }
    }
  }

  // Module-level flows are visible regardless of declaration order.
  const modulePending = [...children(ast)];
  const moduleSeen = new WeakSet();
  while (modulePending.length > 0) {
    const n = modulePending.pop();
    if (!n || typeof n !== "object" || moduleSeen.has(n)) continue;
    moduleSeen.add(n);
    if (FLOWS.includes(n.kind)) {
      const name = flowName(n);
      if (!Object.hasOwn(topFlows, name)) topFlows[name] = [];
      topFlows[name].push(n);
      continue;
    }
    if (n.kind === "gateDecl" || n.kind === "guardDecl" || n.kind === "routeDecl") {
      for (const c of children(n)) modulePending.push(c);
    }
  }

  function calleeType(s, name) {
    const local = lookup(s, name);
    if (local) return local.flow ? declaredReturn(local.flow) : "";
    if (Object.hasOwn(topFlows, name) && topFlows[name].length === 1) return declaredReturn(topFlows[name][0]);
    return "";
  }

  const DIVERGING = ["returnStmt", "trapDecl"];
  const NON_VALUE = ["assignStmt", "letDecl", "mutDecl", "readonlyDecl", "staticDecl", "ifStmt", "whileStmt", "forEachStmt", "fnDecl"];

  function matchArmScope(arm, s, subject) {
    const armScope = scope(s);
    const ac = children(arm);
    if (arm.value !== "__guard__" && ac.length === 2 && ac[0]?.kind === "identifier" && typeof ac[0].value === "string") {
      let payload = "";
      const p = parseTypeString(resolve(subject));
      if ((arm.value === "Ok" && p.base === "Result") || (arm.value === "Some" && p.base === "Option")) payload = p.args[0] ?? "";
      else if (arm.value === "Err" && p.base === "Result") payload = p.args[1] ?? "";
      if (UNCERTAIN.includes(payload)) payload = "";
      declare(armScope, ac[0].value, payload);
    }
    return armScope;
  }

  function bindingInfo(n) {
    const b = splitBinding(n.value);
    const c = children(n);
    const init = c.find(x => x && x.kind !== "typeRef");
    const ref = c.find(x => x?.kind === "typeRef");
    const annotation = b.type || (ref && typeof ref.value === "string" ? ref.value : "");
    return { name: b.name, init, annotation };
  }

  function applyBlockAssignment(s, n, type) {
    const b = lookup(s, typeof n.value === "string" ? n.value : "");
    if (b && !b.annotated && (b.type === "" || type === "" || resolve(b.type) !== resolve(type))) {
      // Do not change the caller's binding while inferring a nested block.
      s.vars[n.value] = { ...b, type: "" };
    }
  }

  // Resolve the value produced by a match arm, including local bindings in a block.
  function armResult(arm, s) {
    let n = children(arm).at(-1);
    const seenBlocks = new WeakSet();
    while (n && n.kind === "block") {
      if (seenBlocks.has(n)) return { expr: undefined, s };
      seenBlocks.add(n);
      const c = children(n);
      if (c.length === 0) return { expr: undefined, s };
      s = scope(s);
      for (let i = 0; i < c.length - 1; i++) {
        const st = c[i];
        if (st && BINDINGS.includes(st.kind)) {
          const b = bindingInfo(st);
          const type = b.annotation || (b.init ? infer(b.init, s) : "");
          declare(s, b.name, type, b.annotation !== "");
        } else if (st?.kind === "assignStmt") {
          applyBlockAssignment(s, st, children(st)[0] ? infer(children(st)[0], s) : "");
        } else if (st?.kind === "fnDecl") {
          s.vars[flowName(st)] = { type: "", flow: st };
        }
      }
      n = c[c.length - 1];
    }
    return { expr: n, s };
  }

  function joinTypes(aRaw, bRaw, depth = 0) {
    const a = resolve(aRaw), b = resolve(bRaw);
    if (UNCERTAIN.includes(a) || UNCERTAIN.includes(b) || depth >= 16) return "";
    if (a === b) return a;
    if (isAnonymous(a) && isAnonymous(b)) {
      const af = anonymousRecords[a], bf = anonymousRecords[b];
      const an = Object.keys(af), bn = Object.keys(bf);
      if (an.length !== bn.length || an.some(name => !Object.hasOwn(bf, name))) return "";
      const fields = dict();
      for (const name of an) fields[name] = joinTypes(af[name], bf[name], depth + 1);
      return anonymousType(fields);
    }
    if (isAnonymous(a) && Object.hasOwn(recordSchemas, b) && recordSchemas[b]) return compare(b, a, depth + 1) === 1 ? b : "";
    if (isAnonymous(b) && Object.hasOwn(recordSchemas, a) && recordSchemas[a]) return compare(a, b, depth + 1) === 1 ? a : "";
    if (Object.hasOwn(WIDTHS, a) && Object.hasOwn(WIDTHS, b)) {
      if (integerFits(a, b)) return b;
      if (integerFits(b, a)) return a;
      for (const candidate of ["Int16", "Int32", "Int64"]) {
        if (integerFits(a, candidate) && integerFits(b, candidate)) return candidate;
      }
      return "";
    }
    const pa = parseTypeString(a), pb = parseTypeString(b);
    if (pa.base === pb.base && ["Array", "List", "Set", "Map", "Option", "Result"].includes(pa.base)) {
      if (pa.args.length === 0) return b;
      if (pb.args.length === 0) return a;
      if (pa.args.length !== pb.args.length) return "";
      const args = [];
      for (let i = 0; i < pa.args.length; i++) {
        const x = resolve(pa.args[i]), y = resolve(pb.args[i]);
        if (UNCERTAIN.includes(x)) args.push(y || "Auto");
        else if (UNCERTAIN.includes(y)) args.push(x);
        else {
          const joined = joinTypes(x, y, depth + 1);
          if (joined === "") return "";
          args.push(joined);
        }
      }
      return pa.base + "<" + args.join(", ") + ">";
    }
    if (compare(b, a, depth + 1) === 1) return b;
    if (compare(a, b, depth + 1) === 1) return a;
    return "";
  }

  function infer(rootNode, initialScope) {
    const types = new WeakMap();
    let currentScope = initialScope;
    const stack = [];
    const append = Array.prototype.push;
    stack.push = function (...items) {
      for (const entry of items) if (entry.s === undefined) entry.s = currentScope;
      return append.apply(this, items);
    };
    stack.push({ node: rootNode, done: false, s: initialScope });
    const get = n => n && typeof n === "object" && types.has(n) ? types.get(n) : "";
    while (stack.length > 0) {
      const item = stack.pop();
      const n = item.node;
      if (!n || typeof n !== "object") continue;
      const s = item.s ?? initialScope;
      currentScope = s;
      const c = children(n);
      if (item.phase === "matchSubject") {
        const subject = get(c[0]);
        const arms = [];
        for (const arm of c.slice(1)) {
          if (arm?.kind !== "matchArm") continue;
          const body = children(arm).at(-1);
          arms.push({ body, s: matchArmScope(arm, s, subject) });
        }
        stack.push({ node: n, phase: "matchEnd", s, arms });
        for (const arm of arms) if (arm.body) stack.push({ node: arm.body, done: false, s: arm.s });
        continue;
      }
      if (item.phase === "matchEnd") {
        let joined = "";
        let unknown = false;
        let count = 0;
        for (const arm of item.arms) {
          let end = arm.body;
          const seenEnd = new WeakSet();
          while (end?.kind === "block" && !seenEnd.has(end)) {
            seenEnd.add(end);
            end = children(end).at(-1);
          }
          if (end && DIVERGING.includes(end.kind)) continue;
          count++;
          const value = get(arm.body);
          if (UNCERTAIN.includes(resolve(value))) { unknown = true; continue; }
          if (joined === "") joined = value;
          else {
            joined = joinTypes(joined, value);
            if (joined === "") { unknown = true; break; }
          }
        }
        types.set(n, count > 0 && !unknown ? joined : "");
        continue;
      }
      if (item.phase === "block") {
        if (item.binding) {
          const b = item.binding;
          declare(s, b.name, b.annotation || get(b.init), b.annotation !== "");
          item.binding = undefined;
        }
        if (item.assignment) {
          applyBlockAssignment(s, item.assignment, get(children(item.assignment)[0]));
          item.assignment = undefined;
        }
        if (item.index >= c.length) {
          types.set(n, "");
          continue;
        }
        const st = c[item.index++];
        if (item.index === c.length) {
          stack.push({ node: n, phase: "blockEnd", s, value: st });
          if (st) stack.push({ node: st, done: false, s });
          continue;
        }
        if (st && BINDINGS.includes(st.kind)) {
          item.binding = bindingInfo(st);
          stack.push(item);
          if (item.binding.init) stack.push({ node: item.binding.init, done: false, s });
        } else if (st?.kind === "assignStmt") {
          item.assignment = st;
          stack.push(item);
          if (children(st)[0]) stack.push({ node: children(st)[0], done: false, s });
        } else {
          if (st?.kind === "fnDecl") s.vars[flowName(st)] = { type: "", flow: st };
          stack.push(item);
        }
        continue;
      }
      if (item.phase === "blockEnd") {
        types.set(n, get(item.value));
        continue;
      }
      if (item.spread) {
        types.set(n, get(c[0]));
        continue;
      }
      if (!item.done) {
        if (n.kind === "matchExpr") {
          stack.push({ node: n, phase: "matchSubject", s });
          if (c[0]) stack.push({ node: c[0], done: false, s });
          continue;
        }
        if (n.kind === "block") {
          stack.push({ node: n, phase: "block", s: scope(s), index: 0 });
          continue;
        }
        stack.push({ node: n, done: true });
        if (isRecordLiteral(n) && typeof n.typeName !== "string") {
          for (const field of c) {
            if (field?.kind === "identifier" && children(field)[0]) stack.push({ node: children(field)[0], done: false });
          }
          continue;
        }
        if (n.kind === "unaryExpr" || n.kind === "binaryExpr") {
          for (const child of c) stack.push({ node: child, done: false });
        } else if (n.kind === "memberExpr") {
          if (c[0]) stack.push({ node: c[0], done: false });
        } else if (n.kind === "callExpr" && n.value === "#record-update") {
          const spreads = c.filter(f => f?.kind === "identifier" && f.value === "#spread");
          if (spreads.length === 1 && children(spreads[0])[0]) {
            stack.push({ node: spreads[0], done: true, spread: true });
            stack.push({ node: children(spreads[0])[0], done: false });
          }
        } else if (n.kind === "callExpr" && n.callStyle !== "method" && ["Ok", "Err", "Some"].includes(n.value) && !lookup(s, n.value) && !Object.hasOwn(topFlows, n.value)) {
          if (c[0]) stack.push({ node: c[0], done: false });
        }
        continue;
      }
      let t = "";
      if (n.kind === "numberLiteral") t = numberType(n.value);
      else if (n.kind === "stringLiteral") t = "String";
      else if (n.kind === "charLiteral") t = "Char";
      else if (n.kind === "boolLiteral") t = "Bool";
      else if (n.kind === "identifier" && typeof n.value === "string") {
        const b = lookup(s, n.value);
        if (b) t = b.type;
        else if (n.value === "None") t = "Option";
      } else if (n.kind === "memberExpr") {
        const receiver = resolve(get(c[0]));
        if (typeof n.value === "string") {
          if (Object.hasOwn(recordSchemas, receiver) && recordSchemas[receiver]) {
            const fields = recordSchemas[receiver];
            if (Object.hasOwn(fields, n.value)) t = fields[n.value];
          } else if (isAnonymous(receiver)) {
            const fields = anonymousRecords[receiver];
            if (Object.hasOwn(fields, n.value)) t = fields[n.value];
          }
        }
      } else if (n.kind === "unaryExpr") {
        const inner = get(c[0]);
        if (n.value === "!") t = baseOf(inner) === "Bool" ? "Bool" : "";
        else if (n.value === "-" || n.value === "+") t = NUMERIC.includes(baseOf(inner)) ? inner : "";
      } else if (n.kind === "binaryExpr") {
        const l = baseOf(get(c[0]));
        const r = baseOf(get(c[1]));
        const op = n.value;
        if (["==", "!=", "<", "<=", ">", ">="].includes(op)) {
          if (l !== "" && r !== "" && known(l) && known(r)) t = "Bool";
        } else if (op === "&&" || op === "||" || op === "and" || op === "or") {
          if (l === "Bool" && r === "Bool") t = "Bool";
          else if (l === "Verdict" && r === "Verdict") t = "Verdict";
        } else if (op === "+" && l === "String" && r === "String") t = "String";
        else if (["+", "-", "*", "/", "%"].includes(op) && NUMERIC.includes(l) && NUMERIC.includes(r)) {
          if (l === r) t = l;
          else if (l === "Decimal" || r === "Decimal") t = "Decimal";
          else if (FLOATS.includes(l) || FLOATS.includes(r)) t = "Float";
          else if (l === "Int64" || r === "Int64") t = "Int64";
        }
      } else if (n.kind === "callExpr" && typeof n.value === "string" && n.callStyle !== "method") {
        const name = n.value.startsWith("step:") ? n.value.slice(5) : n.value;
        const local = lookup(s, name);
        if (!local && !Object.hasOwn(topFlows, name) && ["Ok", "Err", "Some"].includes(name)) {
          const payload = get(c[0]);
          if (name === "Some") t = payload ? "Option<" + payload + ">" : "Option";
          else if (name === "Ok") t = payload ? "Result<" + payload + ", Auto>" : "Result";
          else t = payload ? "Result<Auto, " + payload + ">" : "Result";
        } else if (name === "#record") {
          if (typeof n.typeName === "string") {
            const named = resolve(n.typeName);
            if (Object.hasOwn(recordSchemas, named) && recordSchemas[named]) t = named;
          } else {
            const fields = dict();
            for (const field of c) {
              if (field?.kind === "identifier" && typeof field.value === "string" && !Object.hasOwn(fields, field.value)) {
                fields[field.value] = get(children(field)[0]);
              }
            }
            t = anonymousType(fields);
          }
        } else if (name === "#record-update") {
          const spreads = c.filter(f => f?.kind === "identifier" && f.value === "#spread");
          if (spreads.length === 1) {
            const base = resolve(get(spreads[0]));
            if (Object.hasOwn(recordSchemas, base) && recordSchemas[base]) t = base;
            else if (isAnonymous(base)) {
              const fields = Object.assign(dict(), anonymousRecords[base]);
              for (const field of c) {
                if (field?.kind === "identifier" && field.value !== "#spread" && typeof field.value === "string") {
                  fields[field.value] = "";
                }
              }
              t = anonymousType(fields);
            }
          }
        } else {
          t = calleeType(s, name);
          // Generic callee signatures are not instantiated here.
          if (t !== "" && !known(t)) t = "";
        }
      } else if (n.kind === "listLiteral") {
        t = "Array";
      }
      types.set(n, t);
    }
    return get(rootNode);
  }

  const stack = [{ node: ast, s: root }];
  const visited = new WeakSet();
  while (stack.length > 0) {
    const item = stack.pop();
    if (item.bind) {
      declare(item.s, item.bind.name, item.bind.type, item.bind.annotated);
      continue;
    }
    const n = item.node;
    if (!n || typeof n !== "object" || visited.has(n)) continue;
    visited.add(n);
    if (SKIP.includes(n.kind)) continue;
    let s = item.s;
    const c = children(n);
    const next = [];
    const push = (list, sc = s) => { for (const child of list) next.push({ node: child, s: sc }); };

    if (FLOWS.includes(n.kind)) {
      const outer = s;
      const flow = { name: flowName(n), node: n, type: declaredReturn(n) };
      if (n.kind === "fnDecl") outer.vars[flow.name] = { type: "", flow: n };
      s = scope(outer, flow);
      for (const child of c) {
        if (child?.kind === "paramDecl") {
          const p = splitBinding(child.value);
          const ref = children(child).find(x => x?.kind === "typeRef");
          const parameterType = p.type || (ref && typeof ref.value === "string" ? ref.value : "");
          declare(s, p.name, parameterType, false, parameterInfo(child).type);
        } else push([child], s);
      }
    } else if (BINDINGS.includes(n.kind)) {
      const b = splitBinding(n.value);
      const init = c.find(x => x && x.kind !== "typeRef");
      const ref = c.find(x => x?.kind === "typeRef");
      const annotation = b.type || (ref && typeof ref.value === "string" ? ref.value : "");
      const type = annotation || (init ? infer(init, s) : "");
      if (!annotation && init?.kind === "matchExpr") checkRecordContext("", init, s, "assignment");
      if (annotation && init) {
        checkRecordContext(annotation, init, s, "assignment");
        const mismatch = refusedAssignment(annotation, init, s);
        if (mismatch) assignmentDiagnostic(n, s, b.name, annotation, mismatch.actual);
      }
      push(c);
      next.push({ bind: { name: b.name, type, annotated: annotation !== "" }, s });
    } else if (n.kind === "assignStmt") {
      const name = typeof n.value === "string" ? n.value : "";
      const b = lookup(s, name);
      const type = c[0] ? infer(c[0], s) : "";
      if (b && c[0]) {
        const expected = b.declaredType || b.initialType || "";
        checkRecordContext(expected, c[0], s, "assignment");
        const mismatch = refusedAssignment(expected, c[0], s);
        if (mismatch) assignmentDiagnostic(n, s, name, expected, mismatch.actual);
      }
      if (b) {
        // A mutable binding keeps a known type only while every assignment agrees.
        if (!b.annotated && (b.type === "" || type === "" || resolve(b.type) !== resolve(type))) b.type = "";
      } else if (name !== "") declare(s, name, type);
      push(c);
    } else if (n.kind === "callExpr") {
      checkCallArguments(n, s);
      if (n.callStyle !== "method" && (n.value === "#record" || n.value === "#record-update") && !checkedRecords.has(n)) {
        checkRecordContext("", n, s, "assignment");
      }
      push(c);
    } else if (n.kind === "memberExpr") {
      const receiver = resolve(infer(c[0], s));
      if (typeof n.value === "string" && Object.hasOwn(recordSchemas, receiver) && recordSchemas[receiver] &&
          !Object.hasOwn(recordSchemas[receiver], n.value)) {
        recordDiagnostic(n, s, "assignment", "Record '" + receiver + "' has no field '" + n.value + "'.");
      } else if (typeof n.value === "string" && isAnonymous(receiver) &&
          !Object.hasOwn(anonymousRecords[receiver], n.value)) {
        const verdict = decideComposite ? decideComposite(-1) : -1;
        if (verdict !== 1 && verdict !== 0) {
          diagnostics.push({
            code: "FUNGI-TYPE-002", name: "TYPE_MISMATCH", severity: "error",
            message: "Anonymous record '" + receiver + "' has no field '" + n.value + "'.",
            location: n.location ?? s.flow?.node.location ?? { file, line: 1, column: 1 },
            suggestedFix: "Use a field that exists in the anonymous record.",
          });
        }
      }
      push(c);
    } else if (n.kind === "returnStmt") {
      if (s.flow && c[0]) {
        const actual = infer(c[0], s);
        const expected = s.flow.type;
        checkRecordContext(expected, c[0], s, "return");
        const literalWidening = (integerLiteral(c[0]) && Object.hasOwn(WIDTHS, resolve(expected))) ||
          (decimalLiteral(c[0]) && resolve(expected) === "Decimal");
        const comparison = literalWidening || handledComposite(expected, c[0]) ? 1 : compareExpression(expected, c[0], actual, s);
        const verdict = decide ? decide(comparison) : comparison;
        // UNKNOWN preserves an unresolved type; only a definite mismatch, or a malformed policy verdict, is refused.
        if (verdict !== 1 && verdict !== 0) {
          diagnostics.push({
            code: "FUNGI-TYPE-008",
            name: "INVALID_RETURN_TYPE",
            severity: "error",
            message: "Flow declares return type '" + expected + "' but this return expression has type '" + actual + "'. Flow: '" + s.flow.name + "'.",
            typeMismatch: { fromType: resolve(actual), toType: resolve(expected), site: "return" },
            location: n.location ?? s.flow.node.location ?? { file, line: 1, column: 1 },
            suggestedFix: "Return a value of type '" + expected + "', or correct the flow return type declaration.",
          });
        }
      }
      push(c);
    } else if (n.kind === "matchExpr") {
      const subject = c[0] ? infer(c[0], s) : "";
      if (c[0]) push([c[0]]);
      for (const arm of c.slice(1)) {
        if (!arm || arm.kind !== "matchArm") { push([arm]); continue; }
        const armScope = scope(s);
        const ac = children(arm);
        if (arm.value !== "__guard__" && ac.length === 2 && ac[0]?.kind === "identifier" && typeof ac[0].value === "string") {
          let payload = "";
          const resolved = resolve(subject);
          const p = parseTypeString(resolved);
          if ((arm.value === "Ok" && p.base === "Result") || (arm.value === "Some" && p.base === "Option")) payload = p.args[0] ?? "";
          else if (arm.value === "Err" && p.base === "Result") payload = p.args[1] ?? "";
          if (UNCERTAIN.includes(payload)) payload = "";
          declare(armScope, ac[0].value, payload);
        }
        visited.add(arm);
        push(ac, armScope);
      }
    } else if (n.kind === "forEachStmt") {
      const loop = scope(s);
      let element = "";
      if (c[0]) {
        const p = parseTypeString(resolve(infer(c[0], s)));
        if (["Array", "List", "Set"].includes(p.base)) element = p.args[0] ?? "";
        push([c[0]]);
      }
      if (UNCERTAIN.includes(element)) element = "";
      declare(loop, typeof n.value === "string" ? n.value : "", element);
      push(c.slice(1), loop);
    } else if (n.kind === "block" || n.kind === "matchArm" || n.kind === "checkArm" || n.kind === "prefilterArm") {
      push(c, scope(s));
    } else {
      push(c);
    }
    for (let i = next.length - 1; i >= 0; i--) stack.push(next[i]);
  }
  // Scan the whole program so ambiguous calls and declarations cannot hide in skipped regions.
  {
    const moduleNames = dict();
    const localNames = new WeakMap();
    const localFunctions = [];
    const pendingAmbiguity = [{ node: ast, owner: undefined }];
    const seenAmbiguity = new WeakSet();
    const refuseAmbiguity = (node, code, name, message, suggestedFix) => {
      // A detected ambiguity is always refused, including when the policy cannot verify it.
      if (decideUnambiguous) decideUnambiguous(-1);
      diagnostics.push({
        code, name, severity: "error", message,
        location: node?.location ?? { file, line: 1, column: 1 },
        suggestedFix,
      });
    };
    const duplicate = (node, name) => refuseAmbiguity(node, "FUNGI-NAME-002", "DUPLICATE_NAME",
      "Flow '" + name + "' is already declared or is ambiguous in this module.",
      "Give each flow a unique name.");
    while (pendingAmbiguity.length > 0) {
      const { node: n, owner: parentOwner } = pendingAmbiguity.pop();
      if (!n || typeof n !== "object" || seenAmbiguity.has(n)) continue;
      seenAmbiguity.add(n);
      let owner = parentOwner;
      const c = children(n);
      if (FLOWS.includes(n.kind)) {
        const name = flowName(n);
        if (n.kind === "fnDecl" && parentOwner !== undefined) {
          if (!localNames.has(parentOwner)) localNames.set(parentOwner, dict());
          const locals = localNames.get(parentOwner);
          if (name !== "") {
            if (Object.hasOwn(locals, name)) duplicate(n, name);
            else locals[name] = true;
            localFunctions.push({ node: n, name });
          }
        } else if (name !== "") {
          if (Object.hasOwn(moduleNames, name)) duplicate(n, name);
          else moduleNames[name] = n;
        }
        owner = n;
        const params = dict();
        for (const param of c) {
          if (param?.kind !== "paramDecl") continue;
          const paramName = parameterInfo(param).name;
          if (paramName === "") continue;
          if (Object.hasOwn(params, paramName)) {
            refuseAmbiguity(param, "FUNGI-NAME-002", "DUPLICATE_NAME",
              "Flow '" + name + "' declares parameter '" + paramName + "' more than once.",
              "Give each parameter a unique name.");
          }
          params[paramName] = true;
        }
      }
      if (n.kind === "callExpr" && typeof n.value === "string" && !n.value.startsWith("#")) {
        let named = false;
        for (let i = n.callStyle === "method" ? 1 : 0; i < c.length; i++) {
          const arg = c[i];
          if (arg?.kind === "identifier" && children(arg).length > 0) {
            named = true;
          } else if (named) {
            refuseAmbiguity(arg, "FUNGI-TYPE-005", "INVALID_ARGUMENT",
              "Call to '" + n.value + "' passes a positional argument after a named argument.",
              "Place all positional arguments before named arguments, or name every argument.");
            break;
          }
        }
      }
      for (let i = c.length - 1; i >= 0; i--) pendingAmbiguity.push({ node: c[i], owner });
    }
    for (const local of localFunctions) {
      if (Object.hasOwn(moduleNames, local.name)) duplicate(local.node, local.name);
    }
    const metadataNames = dict();
    for (const f of Array.isArray(flows) ? flows : []) {
      if (!f || typeof f.name !== "string") continue;
      if (Object.hasOwn(metadataNames, f.name)) {
        // The AST declaration already reports the same duplicate when it is present.
        if (!diagnostics.some(d => d.code === "FUNGI-NAME-002" && d.message === "Flow '" + f.name + "' is already declared or is ambiguous in this module.")) {
          duplicate(undefined, f.name);
        }
      }
      metadataNames[f.name] = true;
    }
  }

  for (const d of diagnostics) {
    d.message = displayType(d.message);
    if (d.typeMismatch) {
      d.typeMismatch.fromType = displayType(d.typeMismatch.fromType);
      d.typeMismatch.toType = displayType(d.typeMismatch.toType);
    }
    if (d.suggestedFix) d.suggestedFix = displayType(d.suggestedFix);
  }
  return diagnostics;
}
