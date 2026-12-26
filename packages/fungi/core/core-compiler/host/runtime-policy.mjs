// runtime-policy.mjs - Zero-import .fungi/WASM-backed runtime contract enforcement,
// limit/retry/timeout policies, runtime context & manifest verification, governed memory,
// capability host, network SSRF/destination policy, root capability authority, and gate-v3 budget
// kernels (Stage 2 Slice 7).
// Pure zero-trust host adapter: 0 JS regexes, 0 internal Set/Map, 0 legacy TS imports.
import { runtimePolicy, b, withStagedUtf16 } from "./_k3.mjs";

// ---------------------------------------------------------------------------
// Null-prototype ReadonlyMap / ReadonlySet views (0 internal Set/Map)
// ---------------------------------------------------------------------------

function createNullProtoMapView(entries) {
  const table = Object.create(null);
  const keys = [];
  for (let i = 0; i < entries.length; i++) {
    const k = String(entries[i][0]);
    const v = entries[i][1];
    if (!(k in table)) keys.push(k);
    table[k] = v;
  }
  const view = {
    get size() {
      return keys.length;
    },
    has(k) {
      return typeof k === "string" && k in table;
    },
    get(k) {
      return typeof k === "string" && k in table ? table[k] : undefined;
    },
    keys() {
      return keys[Symbol.iterator]();
    },
    values() {
      const vals = [];
      for (let i = 0; i < keys.length; i++) vals.push(table[keys[i]]);
      return vals[Symbol.iterator]();
    },
    entries() {
      const out = [];
      for (let i = 0; i < keys.length; i++) out.push([keys[i], table[keys[i]]]);
      return out[Symbol.iterator]();
    },
    forEach(cb, thisArg) {
      for (let i = 0; i < keys.length; i++) {
        cb.call(thisArg, table[keys[i]], keys[i], view);
      }
    },
    [Symbol.iterator]() {
      return view.entries();
    },
  };
  return Object.freeze(view);
}

function createNullProtoSetView(items) {
  const table = Object.create(null);
  const list = [];
  if (items !== undefined && items !== null) {
    for (const item of items) {
      const k = String(item);
      if (!(k in table)) {
        table[k] = true;
        list.push(k);
      }
    }
  }
  const view = {
    get size() {
      return list.length;
    },
    has(k) {
      return typeof k === "string" && k in table;
    },
    keys() {
      return list[Symbol.iterator]();
    },
    values() {
      return list[Symbol.iterator]();
    },
    entries() {
      const out = [];
      for (let i = 0; i < list.length; i++) out.push([list[i], list[i]]);
      return out[Symbol.iterator]();
    },
    forEach(cb, thisArg) {
      for (let i = 0; i < list.length; i++) {
        cb.call(thisArg, list[i], list[i], view);
      }
    },
    [Symbol.iterator]() {
      return list[Symbol.iterator]();
    },
  };
  return Object.freeze(view);
}

function createMutableNullProtoSet() {
  const table = Object.create(null);
  const list = [];
  const view = {
    add(k) {
      const s = String(k);
      if (!(s in table)) {
        table[s] = true;
        list.push(s);
      }
      return view;
    },
    get size() {
      return list.length;
    },
    has(k) {
      return typeof k === "string" && k in table;
    },
    keys() {
      return list[Symbol.iterator]();
    },
    values() {
      return list[Symbol.iterator]();
    },
    entries() {
      const out = [];
      for (let i = 0; i < list.length; i++) out.push([list[i], list[i]]);
      return out[Symbol.iterator]();
    },
    forEach(cb, thisArg) {
      for (let i = 0; i < list.length; i++) {
        cb.call(thisArg, list[i], list[i], view);
      }
    },
    [Symbol.iterator]() {
      return list[Symbol.iterator]();
    },
  };
  return view;
}

function setHas(s, key) {
  if (s === undefined || s === null) return false;
  if (typeof s.has === "function") return s.has(key);
  return false;
}

// ---------------------------------------------------------------------------
// Zero-regex ASCII character scanning helpers
// ---------------------------------------------------------------------------

function isWsCharCode(c) {
  return c === 32 || c === 9 || c === 10 || c === 13 || c === 11 || c === 12;
}

function isDigitCode(c) {
  return c >= 48 && c <= 57;
}

function isWordCode(c) {
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
}

function isWordOrDotCode(c) {
  return isWordCode(c) || c === 46;
}

function splitWhitespaceTokens(text) {
  const out = [];
  let i = 0;
  const n = text.length;
  while (i < n) {
    while (i < n && isWsCharCode(text.charCodeAt(i))) i++;
    if (i >= n) break;
    const start = i;
    while (i < n && !isWsCharCode(text.charCodeAt(i))) i++;
    out.push(text.slice(start, i));
  }
  return out;
}

function collapseDotWhitespace(text) {
  let out = "";
  let i = 0;
  const n = text.length;
  while (i < n) {
    if (text.charCodeAt(i) === 46) {
      while (out.length > 0 && isWsCharCode(out.charCodeAt(out.length - 1))) {
        out = out.slice(0, out.length - 1);
      }
      out += ".";
      i++;
      while (i < n && isWsCharCode(text.charCodeAt(i))) i++;
    } else {
      out += text[i];
      i++;
    }
  }
  return out;
}

function findContractSection(contractNode, sectionName) {
  const children = contractNode?.children ?? [];
  const blockName = sectionName + ":block";
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (
      (child.kind === "contractSetDecl" || child.kind === "identifier") &&
      (child.value === sectionName || child.value === blockName)
    ) {
      return child;
    }
  }
  return undefined;
}

function stripDeclPrefix(val) {
  return val.startsWith("decl:") ? val.slice(5) : val;
}

function splitNumberAndTrailingUnit(token) {
  let i = 0;
  const n = token.length;
  while (i < n && isDigitCode(token.charCodeAt(i))) i++;
  if (i < n && token.charCodeAt(i) === 46) {
    const dot = i;
    i++;
    const fStart = i;
    while (i < n && isDigitCode(token.charCodeAt(i))) i++;
    if (i === fStart) i = dot;
  }
  return [token.slice(0, i), token.slice(i)];
}

function byteUnitCode(unit) {
  const u = unit.toLowerCase();
  if (u === "byte" || u === "bytes") return 1;
  if (u === "kb") return 2;
  if (u === "mb") return 3;
  if (u === "gb") return 4;
  return 0;
}

function toBytes(value, unit) {
  const mult = runtimePolicy.limitUnitMultiplier(byteUnitCode(unit));
  if (mult <= 0) return Math.round(value);
  return Math.round(value * mult);
}

function ratePeriodCodeFromWord(unit) {
  const u = unit.toLowerCase();
  if (u.startsWith("sec")) return 1;
  if (u.startsWith("min")) return 2;
  if (u.startsWith("h")) return 3;
  if (u.startsWith("day")) return 4;
  return 1;
}

function normaliseRateScope(raw) {
  const s = raw ?? "";
  const code = withStagedUtf16(runtimePolicy, s, (len) => runtimePolicy.rateScopeCode(len));
  if (code === 2) return "ip";
  if (code === 3) return "global";
  return "actor";
}

function timeoutUnitCodeFromWord(unit) {
  const u = unit.toLowerCase();
  if (u === "ms") return 1;
  if (u === "second" || u === "seconds") return 2;
  if (u === "minute" || u === "minutes") return 3;
  return 0;
}

function toTimeoutMs(value, unit) {
  const msPerUnit = runtimePolicy.timeoutUnitMs(timeoutUnitCodeFromWord(unit));
  if (msPerUnit <= 0) return undefined;
  return value * msPerUnit;
}

// ---------------------------------------------------------------------------
// 1. Limit Policy (WASM-backed grammar recognition & threshold checks)
// ---------------------------------------------------------------------------

const DEFAULT_LIMIT_CONFIG = {};

export function isRecognizedLimitDecl(decl) {
  if (typeof decl !== "string") return false;
  const trimmed = decl.trim();
  if (trimmed.length === 0 || trimmed.length > 512) return false;
  const kind = withStagedUtf16(runtimePolicy, trimmed, (len) => runtimePolicy.isLimitDeclRecognizedK3(len));
  return kind >= 1 && kind <= 9;
}

export function parseLimitConfig(contractNode) {
  if (contractNode === undefined) {
    return DEFAULT_LIMIT_CONFIG;
  }
  const limitsSection = findContractSection(contractNode, "limits");
  if (limitsSection === undefined) {
    return DEFAULT_LIMIT_CONFIG;
  }

  let maxRequestSizeBytes;
  let maxBatchSize;
  let maxMemoryBytes;
  let maxPromptChars;
  let maxResults;
  let maxQueryLengthChars;
  let maxAmount;
  let maxConcurrentTasks;
  let rate;

  const children = limitsSection.children ?? [];
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (child.kind !== "identifier" || child.value === undefined) continue;
    const raw = stripDeclPrefix(child.value);
    if (raw.length === 0 || raw.length > 512) continue;

    // Match exact anchored grammar via WASM recognizer (no leading/trailing ws, identical to regex ^...$).
    const kind = withStagedUtf16(runtimePolicy, raw, (len) => runtimePolicy.isLimitDeclRecognizedK3(len));
    if (kind === 0) continue;

    const toks = splitWhitespaceTokens(raw.toLowerCase());
    if (kind === 1) {
      // max request size <num> <unit> (or <num><unit>)
      const [numPart, inlineUnit] = splitNumberAndTrailingUnit(toks[3]);
      const unit = inlineUnit.length > 0 ? inlineUnit : toks[4];
      maxRequestSizeBytes = toBytes(parseFloat(numPart), unit);
    } else if (kind === 2) {
      // max batch size <int>
      maxBatchSize = parseInt(toks[3], 10);
    } else if (kind === 3) {
      // max memory <num> <unit> (or <num><unit>)
      const [numPart, inlineUnit] = splitNumberAndTrailingUnit(toks[2]);
      const unit = inlineUnit.length > 0 ? inlineUnit : toks[3];
      maxMemoryBytes = toBytes(parseFloat(numPart), unit);
    } else if (kind === 4) {
      // max prompt <int> [chars?]
      const [numPart] = splitNumberAndTrailingUnit(toks[2]);
      maxPromptChars = parseInt(numPart, 10);
    } else if (kind === 5) {
      // max results <int>
      maxResults = parseInt(toks[2], 10);
    } else if (kind === 6) {
      // max query length <int> [characters?|chars?]
      const [numPart] = splitNumberAndTrailingUnit(toks[3]);
      maxQueryLengthChars = parseInt(numPart, 10);
    } else if (kind === 7) {
      // max amount <num>
      maxAmount = parseFloat(toks[2]);
    } else if (kind === 8) {
      // concurrent_tasks <int> OR concurrent tasks <int>
      const numTok = toks.length === 2 ? toks[1] : toks[2];
      maxConcurrentTasks = parseInt(numTok, 10);
    } else if (kind === 9) {
      // rate <int> per <period> [per <scope>]
      const count = parseInt(toks[1], 10);
      const periodMs = runtimePolicy.ratePeriodMs(ratePeriodCodeFromWord(toks[3]));
      const scope = normaliseRateScope(toks.length >= 6 ? toks[5] : undefined);
      rate = { count, periodMs, scope };
    }
  }

  return {
    ...(maxRequestSizeBytes !== undefined ? { maxRequestSizeBytes } : {}),
    ...(maxBatchSize !== undefined ? { maxBatchSize } : {}),
    ...(maxMemoryBytes !== undefined ? { maxMemoryBytes } : {}),
    ...(maxPromptChars !== undefined ? { maxPromptChars } : {}),
    ...(maxResults !== undefined ? { maxResults } : {}),
    ...(maxQueryLengthChars !== undefined ? { maxQueryLengthChars } : {}),
    ...(maxAmount !== undefined ? { maxAmount } : {}),
    ...(maxConcurrentTasks !== undefined ? { maxConcurrentTasks } : {}),
    ...(rate !== undefined ? { rate } : {}),
  };
}

function evalLimitThreshold(kind, actual, limit) {
  const verdict = runtimePolicy.checkLimitThresholdK3(
    b(limit !== undefined),
    b(limit !== undefined && actual > limit),
  );
  if (verdict === -1) {
    return { kind, limit, actual };
  }
  return null;
}

export function checkRequestSize(bytes, config) {
  return evalLimitThreshold("request_size", bytes, config.maxRequestSizeBytes);
}

export function checkBatchSize(count, config) {
  return evalLimitThreshold("batch_size", count, config.maxBatchSize);
}

export function checkResultCount(count, config) {
  return evalLimitThreshold("results", count, config.maxResults);
}

export function checkQueryLength(chars, config) {
  return evalLimitThreshold("query_length", chars, config.maxQueryLengthChars);
}

export function checkAmount(amount, config) {
  return evalLimitThreshold("amount", amount, config.maxAmount);
}

export function checkConcurrentTasks(current, config) {
  return evalLimitThreshold("concurrent_tasks", current, config.maxConcurrentTasks);
}

export function checkRate(observedInWindow, config) {
  return evalLimitThreshold("rate", observedInWindow, config.rate?.count);
}

// ---------------------------------------------------------------------------
// 2. Retry Policy (WASM-backed strategy, bounds & backoff delay kernels)
// ---------------------------------------------------------------------------

export const MAX_RETRY_ATTEMPTS = runtimePolicy.maxRetryAttemptsConst();
export const MAX_RETRY_DELAY_MS = runtimePolicy.maxRetryDelayMsConst();

const DEFAULT_RETRY_CONFIG = {
  maxAttempts: 1,
  strategy: "none",
  delayMs: 0,
};

const DEFAULT_EFFECT_RETRY_POLICY = {
  policies: createNullProtoMapView([]),
};

function isValidEffectName(name) {
  if (name.length === 0 || !isWordCode(name.charCodeAt(0))) return false;
  for (let i = 1; i < name.length; i++) {
    if (!isWordOrDotCode(name.charCodeAt(i))) return false;
  }
  return true;
}

function parseRetryDeclLine(declText) {
  const n = declText.length;
  let i = 0;
  if (n === 0 || !isWordCode(declText.charCodeAt(0))) return null;
  while (i < n && isWordOrDotCode(declText.charCodeAt(i))) i++;
  const effectName = declText.slice(0, i);
  if (!isValidEffectName(effectName)) return null;

  const ws1Start = i;
  while (i < n && isWsCharCode(declText.charCodeAt(i))) i++;
  if (i === ws1Start) return null;

  // "attempts" (case-insensitive)
  if (declText.slice(i, i + 8).toLowerCase() !== "attempts") return null;
  i += 8;

  const ws2Start = i;
  while (i < n && isWsCharCode(declText.charCodeAt(i))) i++;
  if (i === ws2Start) return null;

  const attStart = i;
  while (i < n && isDigitCode(declText.charCodeAt(i))) i++;
  if (i === attStart) return null;
  const maxAttempts = parseInt(declText.slice(attStart, i), 10);

  let strategy = "linear";
  let delayMs = 0;

  // Optional: s+strategys+(none|linear|exponential_backoff)
  const saveStrat = i;
  let wsS = i;
  while (wsS < n && isWsCharCode(declText.charCodeAt(wsS))) wsS++;
  if (wsS > i && declText.slice(wsS, wsS + 8).toLowerCase() === "strategy") {
    let p = wsS + 8;
    const wsAfter = p;
    while (p < n && isWsCharCode(declText.charCodeAt(p))) p++;
    if (p > wsAfter) {
      let sEnd = p;
      while (sEnd < n && isWordCode(declText.charCodeAt(sEnd))) sEnd++;
      const cand = declText.slice(p, sEnd).toLowerCase();
      const sCode = withStagedUtf16(runtimePolicy, cand, (len) => runtimePolicy.retryStrategyCode(len));
      if (sCode === 1) { strategy = "none"; i = sEnd; }
      else if (sCode === 2) { strategy = "linear"; i = sEnd; }
      else if (sCode === 3) { strategy = "exponential_backoff"; i = sEnd; }
      else { i = saveStrat; }
    }
  }

  // Optional: s+delays+(d+(?:.d+)?)s*(ms|seconds?)
  let wsD = i;
  while (wsD < n && isWsCharCode(declText.charCodeAt(wsD))) wsD++;
  if (wsD > i && declText.slice(wsD, wsD + 5).toLowerCase() === "delay") {
    let p = wsD + 5;
    const wsAfter = p;
    while (p < n && isWsCharCode(declText.charCodeAt(p))) p++;
    if (p > wsAfter) {
      const numStart = p;
      while (p < n && isDigitCode(declText.charCodeAt(p))) p++;
      if (p > numStart) {
        if (p < n && declText.charCodeAt(p) === 46) {
          const dot = p;
          p++;
          const fStart = p;
          while (p < n && isDigitCode(declText.charCodeAt(p))) p++;
          if (p === fStart) p = dot;
        }
        const numStr = declText.slice(numStart, p);
        while (p < n && isWsCharCode(declText.charCodeAt(p))) p++;
        const restLower = declText.slice(p).toLowerCase();
        let unit = null;
        if (restLower.startsWith("seconds")) unit = "seconds";
        else if (restLower.startsWith("second")) unit = "second";
        else if (restLower.startsWith("ms")) unit = "ms";
        if (unit !== null) {
          const delayValue = parseFloat(numStr);
          if (!Number.isFinite(delayValue) || delayValue < 0) return null;
          delayMs = unit.startsWith("second") ? delayValue * 1000 : delayValue;
        }
      }
    }
  }

  return { effectName, maxAttempts, strategy, delayMs };
}

export function parseRetryPolicy(contractNode) {
  if (contractNode === undefined) {
    return DEFAULT_EFFECT_RETRY_POLICY;
  }
  const retriesSection = findContractSection(contractNode, "retries");
  if (retriesSection === undefined) {
    return DEFAULT_EFFECT_RETRY_POLICY;
  }

  const entries = [];
  const children = retriesSection.children ?? [];
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (child.kind !== "identifier" || child.value === undefined) continue;
    const declText = collapseDotWhitespace(stripDeclPrefix(child.value));
    const parsed = parseRetryDeclLine(declText);
    if (parsed === null) continue;

    if (!Number.isSafeInteger(parsed.maxAttempts)) continue;
    if (runtimePolicy.retryAttemptsValidK3(parsed.maxAttempts) !== 1) continue;
    if (!Number.isFinite(parsed.delayMs) || parsed.delayMs < 0 || parsed.delayMs > MAX_RETRY_DELAY_MS) continue;
    if (runtimePolicy.retryDelayValidK3(Math.ceil(parsed.delayMs)) !== 1) continue;

    entries.push([parsed.effectName, {
      maxAttempts: parsed.maxAttempts,
      strategy: parsed.strategy,
      delayMs: parsed.delayMs,
    }]);
  }

  return { policies: createNullProtoMapView(entries) };
}

function computeDelay(config, attempt) {
  const base = Number.isFinite(config.delayMs) && config.delayMs > 0 ? config.delayMs : 0;
  if (base <= 0) return 0;
  const sCode = withStagedUtf16(runtimePolicy, config.strategy ?? "none", (len) => runtimePolicy.retryStrategyCode(len));
  if (Number.isInteger(base) && base <= MAX_RETRY_DELAY_MS) {
    return runtimePolicy.computeRetryDelayMs(sCode, base, attempt);
  }
  const raw = sCode === 3 ? base * Math.pow(2, attempt - 1) : (sCode === 1 ? 0 : base);
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return Math.min(raw, MAX_RETRY_DELAY_MS);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withRetry(effectName, policy, fn) {
  const config = policy.policies.get(effectName) ?? DEFAULT_RETRY_CONFIG;
  const rawAttempts = Number.isSafeInteger(config.maxAttempts) ? config.maxAttempts : 1;
  const maxAttempts = runtimePolicy.clampRetryAttempts(rawAttempts);

  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts && config.strategy !== "none" && config.delayMs > 0) {
        const delay = computeDelay(config, attempt);
        await sleep(delay);
      }
    }
  }
  throw lastError;
}

// ---------------------------------------------------------------------------
// 3. Runtime Context & Manifest Verification (WASM-backed K3)
// ---------------------------------------------------------------------------

export function createContext(flowName, opts) {
  return {
    flowName,
    startedAt: Date.now(),
    ...(opts?.traceId !== undefined ? { traceId: opts.traceId } : {}),
    ...(opts?.actor !== undefined ? { actor: opts.actor } : {}),
    ...(opts?.deadlineMs !== undefined ? { deadlineMs: opts.deadlineMs } : {}),
  };
}

export function isExpired(ctx) {
  if (ctx.deadlineMs === undefined) {
    return false;
  }
  return Date.now() > ctx.deadlineMs;
}

export function remainingMs(ctx) {
  if (ctx.deadlineMs === undefined) {
    return undefined;
  }
  return Math.max(0, ctx.deadlineMs - Date.now());
}

export function verifyRuntimeManifestHash(manifest, girHash) {
  void girHash;
  if (manifest === null || manifest === undefined || typeof manifest !== "object") return false;
  const verified = b(manifest.verified === true);
  const flagsMask = typeof manifest.governanceFlagsMask === "number" && Number.isFinite(manifest.governanceFlagsMask)
    ? (manifest.governanceFlagsMask | 0)
    : 0;
  const flowNonEmpty = b(typeof manifest.flow === "string" && manifest.flow.trim().length > 0);
  const effectsCount = Array.isArray(manifest.allowedEffects) ? manifest.allowedEffects.length : 0;
  return runtimePolicy.verifyRuntimeManifestK3(verified, flagsMask, flowNonEmpty, effectsCount) === 1;
}

// ---------------------------------------------------------------------------
// 4. Timeout Policy (WASM-backed unit & deadline K3)
// ---------------------------------------------------------------------------

const DEFAULT_TIMEOUT_CONFIG = {
  cancelOnDeadline: false,
};

function parseTimeValueFromText(text) {
  const n = text.length;
  for (let i = 0; i < n; i++) {
    if (!isDigitCode(text.charCodeAt(i))) continue;
    let p = i;
    while (p < n && isDigitCode(text.charCodeAt(p))) p++;
    if (p < n && text.charCodeAt(p) === 46) {
      const dot = p;
      p++;
      const fStart = p;
      while (p < n && isDigitCode(text.charCodeAt(p))) p++;
      if (p === fStart) p = dot;
    }
    const numStr = text.slice(i, p);
    let uStart = p;
    while (uStart < n && isWsCharCode(text.charCodeAt(uStart))) uStart++;
    const restLower = text.slice(uStart).toLowerCase();
    let unit = null;
    if (restLower.startsWith("minutes")) unit = "minutes";
    else if (restLower.startsWith("minute")) unit = "minute";
    else if (restLower.startsWith("seconds")) unit = "seconds";
    else if (restLower.startsWith("second")) unit = "second";
    else if (restLower.startsWith("ms")) unit = "ms";
    if (unit !== null) {
      return toTimeoutMs(parseFloat(numStr), unit);
    }
  }
  return undefined;
}

function parsePerOpTimeoutDecl(v) {
  const n = v.length;
  let i = 0;
  if (n === 0 || !isWordCode(v.charCodeAt(0))) return null;
  while (i < n && isWordOrDotCode(v.charCodeAt(i))) i++;
  const opName = v.slice(0, i);

  const ws1 = i;
  while (i < n && isWsCharCode(v.charCodeAt(i))) i++;
  if (i === ws1) return null;

  if (v.slice(i, i + 7).toLowerCase() !== "timeout") return null;
  i += 7;

  const ws2 = i;
  while (i < n && isWsCharCode(v.charCodeAt(i))) i++;
  if (i === ws2) return null;

  const numStart = i;
  while (i < n && isDigitCode(v.charCodeAt(i))) i++;
  if (i === numStart) return null;
  if (i < n && v.charCodeAt(i) === 46) {
    const dot = i;
    i++;
    const fStart = i;
    while (i < n && isDigitCode(v.charCodeAt(i))) i++;
    if (i === fStart) i = dot;
  }
  const numStr = v.slice(numStart, i);
  while (i < n && isWsCharCode(v.charCodeAt(i))) i++;
  const unit = v.slice(i).toLowerCase();
  if (unit !== "ms" && unit !== "second" && unit !== "seconds" && unit !== "minute" && unit !== "minutes") {
    return null;
  }
  const ms = toTimeoutMs(parseFloat(numStr), unit);
  if (ms === undefined) return null;
  return [opName, ms];
}

export function parseTimeoutConfig(contractNode) {
  if (contractNode === undefined) {
    return DEFAULT_TIMEOUT_CONFIG;
  }
  const timeoutsSection = findContractSection(contractNode, "timeouts");
  if (timeoutsSection === undefined) {
    return DEFAULT_TIMEOUT_CONFIG;
  }

  let deadlineMs;
  const perOpEntries = [];
  const children = timeoutsSection.children ?? [];

  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (child.kind !== "identifier" || child.value === undefined) continue;
    const v = stripDeclPrefix(child.value);

    if (v.startsWith("deadline")) {
      const parsed = parseTimeValueFromText(v);
      if (parsed !== undefined) deadlineMs = parsed;
      continue;
    }

    const opEntry = parsePerOpTimeoutDecl(v);
    if (opEntry !== null) {
      perOpEntries.push(opEntry);
    }
  }

  const perOperationMs = perOpEntries.length > 0 ? createNullProtoMapView(perOpEntries) : undefined;
  return {
    cancelOnDeadline: true,
    ...(deadlineMs !== undefined ? { deadlineMs } : {}),
    ...(perOperationMs !== undefined ? { perOperationMs } : {}),
  };
}

export function checkDeadline(ctx, config) {
  const hasDeadline = b(config.deadlineMs !== undefined || ctx.deadlineMs !== undefined);
  const expired = b(isExpired(ctx));
  return runtimePolicy.deadlineVerdictK3(hasDeadline, expired) === -1 ? "exceeded" : "ok";
}

// ---------------------------------------------------------------------------
// 5. Runtime Enforcement Report
// ---------------------------------------------------------------------------

export function createEnforcementRecord(flowName) {
  return {
    flowName,
    deadlineExceeded: false,
    retries: createNullProtoMapView([]),
    limits: {},
    violations: [],
  };
}

export function recordRetryAttempt(record, effectName, attempt, maxAttempts) {
  const entries = [];
  for (const [k, v] of record.retries) {
    entries.push([k, v]);
  }
  entries.push([effectName, { attemptsUsed: attempt, maxAttempts }]);
  return { ...record, retries: createNullProtoMapView(entries) };
}

function formatViolationMessage(v) {
  return v.kind + ": actual=" + v.actual + " exceeded limit=" + v.limit;
}

function applyViolationToLimits(limits, violation) {
  if (violation.kind === "request_size") {
    return {
      ...limits,
      requestSizeBytes: violation.actual,
      maxRequestSizeBytes: violation.limit,
    };
  }
  if (violation.kind === "batch_size") {
    return {
      ...limits,
      batchSize: violation.actual,
      maxBatchSize: violation.limit,
    };
  }
  return limits;
}

export function recordLimitViolation(record, violation) {
  const message = formatViolationMessage(violation);
  const updatedLimits = applyViolationToLimits(record.limits, violation);
  return {
    ...record,
    limits: updatedLimits,
    violations: [...record.violations, message],
  };
}

export function formatEnforcementRecord(record) {
  const lines = [
    "flow: " + record.flowName,
    "deadline_exceeded: " + record.deadlineExceeded,
  ];
  if (record.deadlineMs !== undefined) {
    lines.push("deadline_ms: " + record.deadlineMs);
  }
  if (record.retries.size > 0) {
    lines.push("retries:");
    for (const [effect, info] of record.retries) {
      lines.push("  " + effect + ": { attempts_used: " + info.attemptsUsed + ", max_attempts: " + info.maxAttempts + " }");
    }
  }
  const limitsLines = [];
  if (record.limits.requestSizeBytes !== undefined) {
    limitsLines.push("  request_size_bytes: " + record.limits.requestSizeBytes);
  }
  if (record.limits.maxRequestSizeBytes !== undefined) {
    limitsLines.push("  max_request_size_bytes: " + record.limits.maxRequestSizeBytes);
  }
  if (record.limits.batchSize !== undefined) {
    limitsLines.push("  batch_size: " + record.limits.batchSize);
  }
  if (record.limits.maxBatchSize !== undefined) {
    limitsLines.push("  max_batch_size: " + record.limits.maxBatchSize);
  }
  if (limitsLines.length > 0) {
    lines.push("limits:");
    for (let i = 0; i < limitsLines.length; i++) lines.push(limitsLines[i]);
  }
  if (record.violations.length > 0) {
    lines.push("violations:");
    for (let i = 0; i < record.violations.length; i++) {
      lines.push("  - " + record.violations[i]);
    }
  }
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// 6. Contract Enforcer
// ---------------------------------------------------------------------------

export function compileContract(contractNode) {
  return Object.freeze({
    timeoutConfig: parseTimeoutConfig(contractNode),
    retryPolicy: parseRetryPolicy(contractNode),
    limitConfig: parseLimitConfig(contractNode),
  });
}

export function createContractEnforcer(contractNode, flowName, opts) {
  const timeoutConfig = opts?.compiled?.timeoutConfig ?? parseTimeoutConfig(contractNode);
  const retryPolicy = opts?.compiled?.retryPolicy ?? parseRetryPolicy(contractNode);
  const limitConfig = opts?.compiled?.limitConfig ?? parseLimitConfig(contractNode);

  const externalDeadline = opts?.deadlineMs !== undefined;
  const resolvedDeadlineMs =
    opts?.deadlineMs !== undefined
      ? opts.deadlineMs
      : timeoutConfig.deadlineMs !== undefined
        ? Date.now() + timeoutConfig.deadlineMs
        : undefined;

  const effectiveTimeoutConfig = externalDeadline && !timeoutConfig.cancelOnDeadline
    ? { ...timeoutConfig, cancelOnDeadline: true }
    : timeoutConfig;

  const context = createContext(flowName, {
    ...(opts?.traceId !== undefined ? { traceId: opts.traceId } : {}),
    ...(opts?.actor !== undefined ? { actor: opts.actor } : {}),
    ...(resolvedDeadlineMs !== undefined ? { deadlineMs: resolvedDeadlineMs } : {}),
  });

  const cell = {
    record: createEnforcementRecord(flowName),
  };

  return {
    get context() {
      return context;
    },
    get enforcementRecord() {
      return cell.record;
    },
    checkRequestSize(bytes) {
      const violation = checkRequestSize(bytes, limitConfig);
      if (violation !== null) {
        cell.record = recordLimitViolation(cell.record, violation);
        throw new RangeError("[FUNGI-LIMIT] request size " + bytes + " bytes exceeds contract limit " + violation.limit + " bytes");
      }
    },
    checkBatchSize(count) {
      const violation = checkBatchSize(count, limitConfig);
      if (violation !== null) {
        cell.record = recordLimitViolation(cell.record, violation);
        throw new RangeError("[FUNGI-LIMIT] batch size " + count + " exceeds contract limit " + violation.limit);
      }
    },
    checkResultCount(count) {
      const violation = checkResultCount(count, limitConfig);
      if (violation !== null) {
        cell.record = recordLimitViolation(cell.record, violation);
        throw new RangeError("[FUNGI-LIMIT] result count " + count + " exceeds contract limit " + violation.limit);
      }
    },
    checkQueryLength(chars) {
      const violation = checkQueryLength(chars, limitConfig);
      if (violation !== null) {
        cell.record = recordLimitViolation(cell.record, violation);
        throw new RangeError("[FUNGI-LIMIT] query length " + chars + " exceeds contract limit " + violation.limit);
      }
    },
    checkAmount(amount) {
      const violation = checkAmount(amount, limitConfig);
      if (violation !== null) {
        cell.record = recordLimitViolation(cell.record, violation);
        throw new RangeError("[FUNGI-LIMIT] amount " + amount + " exceeds contract limit " + violation.limit);
      }
    },
    checkConcurrentTasks(current) {
      const violation = checkConcurrentTasks(current, limitConfig);
      if (violation !== null) {
        cell.record = recordLimitViolation(cell.record, violation);
        throw new RangeError("[FUNGI-LIMIT] concurrent tasks " + current + " exceeds contract limit " + violation.limit);
      }
    },
    checkRate(observedInWindow) {
      const violation = checkRate(observedInWindow, limitConfig);
      if (violation !== null) {
        cell.record = recordLimitViolation(cell.record, violation);
        throw new RangeError("[FUNGI-LIMIT] rate " + observedInWindow + " exceeds contract limit " + violation.limit);
      }
    },
    checkDeadline() {
      const result = checkDeadline(context, effectiveTimeoutConfig);
      if (result === "exceeded" && effectiveTimeoutConfig.cancelOnDeadline) {
        throw new Error('[FUNGI-TIMEOUT] flow "' + flowName + '" exceeded deadline');
      }
    },
    async withRetry(effectName, fn) {
      return withRetry(effectName, retryPolicy, fn);
    },
    recordRetry(effectName, attempt, max) {
      cell.record = recordRetryAttempt(cell.record, effectName, attempt, max);
    },
  };
}

// ---------------------------------------------------------------------------
// 7. Governed Memory (WASM-backed fail-closed K3 access gate)
// ---------------------------------------------------------------------------

export const FUNGI_RUNTIME_005 = Object.freeze({
  code: "FUNGI-RUNTIME-005",
  name: "UNAUTHORIZED_GOVERNED_VALUE_ACCESS",
  severity: "error",
  message: "Attempt to access a governed value from an unauthorized flow.",
  why: "Protected values may only be accessed by flows with declared access rights.",
  suggestedFix: "Declare the required capability, or use redact() before passing the value.",
});

export function createGovernedMemory() {
  const store = Object.create(null);
  const ids = [];
  let counter = 0;

  function register(ownerFlow, qualifier, baseType) {
    counter += 1;
    const id = "gv-" + counter;
    const tag = {
      id,
      ownerFlow,
      baseType,
      qualifier,
      createdAt: Date.now(),
      accessLog: [],
    };
    store[id] = tag;
    ids.push(id);
    return tag;
  }

  function access(id, accessorFlow) {
    if (!(id in store)) return;
    const tag = store[id];
    store[id] = {
      ...tag,
      accessLog: [...tag.accessLog, accessorFlow],
    };
  }

  function canAccess(id, accessorFlow) {
    const exists = typeof id === "string" && id in store;
    const tag = exists ? store[id] : undefined;
    const accessorNonEmpty = typeof accessorFlow === "string" && accessorFlow.length > 0;
    const ownerMatches = exists && accessorNonEmpty && accessorFlow === tag.ownerFlow;
    return runtimePolicy.governedMemoryAccessK3(b(exists), b(accessorNonEmpty), b(ownerMatches)) === 1;
  }

  function getAll() {
    const out = [];
    for (let i = 0; i < ids.length; i++) out.push(store[ids[i]]);
    return out;
  }

  function getAccessLog(id) {
    return typeof id === "string" && id in store ? store[id].accessLog : [];
  }

  return { register, access, canAccess, getAll, getAccessLog };
}

// ---------------------------------------------------------------------------
// 8. Security Policy & Capability Host (WASM-backed SSRF/allowlist/K3 gate)
// ---------------------------------------------------------------------------

export const ANTI_ABUSE_EFFECTS = Object.freeze({
  ProcessSpawn: "process.spawn",
  NetworkDestination: "network.destination",
  EventSchedule: "event.schedule",
  WorkerSpawn: "worker.spawn",
});

export const PRIVATE_IP_RANGES = Object.freeze([
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "::1/128",
  "fc00::/7",
]);

export const FUNGI_NET_001 = Object.freeze({
  code: "FUNGI-NET-001",
  name: "NETWORK_DESTINATION_DENIED",
  severity: "error",
  message: "Network call target is not in the flow's declared network allowlist.",
  why: "Unrestricted network.outbound allows any internet endpoint to be called, enabling data exfiltration, C2 communication, and fan-out DDoS. Explicit allowlists make abuse detectable and blockable.",
  suggestedFix: 'Add the destination to the contract: contract { network { allow host "api.example.com" } }',
});

export const FUNGI_NET_002 = Object.freeze({
  code: "FUNGI-NET-002",
  name: "PRIVATE_RANGE_ACCESS",
  severity: "error",
  message: "Network call resolved to a private or reserved IP address. This is blocked to prevent SSRF attacks.",
  why: "DNS rebinding can make an allowed hostname resolve to an internal IP. Checking the resolved IP (not just the hostname) prevents attackers from using DNS manipulation to reach internal services.",
  suggestedFix: "Remove the deny private_ranges restriction if internal network access is intentionally required, or add explicit internal service capabilities.",
});

export const FUNGI_ANTI_ABUSE_001 = Object.freeze({
  code: "FUNGI-ANTI-ABUSE-001",
  name: "UNGOVERNES_BACKGROUND_EXECUTION",
  severity: "error",
  message: "Background execution (process.spawn, worker.spawn, event.schedule) requires an explicit effect declaration. Undeclared background execution bypasses governance.",
  why: "Covert background workers can exfiltrate data, communicate with C2 servers, or spawn unbounded compute — all outside the governance contract. Requiring an explicit declaration makes spawn attempts detectable and blockable.",
  suggestedFix: "Declare the required effect in the contract: contract { effects { process.spawn } }",
});

export function parseNetworkDestinationPolicy(networkBlockChildren) {
  const allowedHosts = [];
  let denyWildcard = false;
  let denyPrivateRanges = false;
  for (let i = 0; i < networkBlockChildren.length; i++) {
    const v = networkBlockChildren[i]?.value ?? "";
    if (v.startsWith("decl:allow host ")) {
      allowedHosts.push(v.slice("decl:allow host ".length).trim());
    } else if (v === "decl:deny wildcard") {
      denyWildcard = true;
    } else if (v === "decl:deny private_ranges") {
      denyPrivateRanges = true;
    }
  }
  return { allowedHosts, denyWildcard, denyPrivateRanges };
}

export function isHostAllowed(hostname, policy) {
  const hasAllowlist = policy.allowedHosts.length > 0;
  const inAllowlist = hasAllowlist && policy.allowedHosts.includes(hostname);
  return runtimePolicy.networkHostPolicyK3(b(hasAllowlist), b(inAllowlist), b(policy.denyWildcard === true)) === 1;
}

function looksLikePrivateIp(hostname) {
  if (typeof hostname !== "string" || hostname.length === 0 || hostname.length > 512) return false;
  return withStagedUtf16(runtimePolicy, hostname, (len) => runtimePolicy.isPrivateHostPrefixK3(len) === 1);
}

function extractHostname(url) {
  try {
    return new URL(url).hostname;
  } catch {
    const sepIdx = url.indexOf("://");
    if (sepIdx <= 0) return undefined;
    const hostStart = sepIdx + 3;
    let hostEnd = hostStart;
    while (hostEnd < url.length) {
      const c = url.charCodeAt(hostEnd);
      if (c === 47 || c === 58 || c === 63 || c === 35) break;
      hostEnd++;
    }
    return hostEnd > hostStart ? url.slice(hostStart, hostEnd) : undefined;
  }
}

export function createCapabilityHost(config) {
  const observed = createMutableNullProtoSet();
  const counters = {
    networkCallCount: 0,
    dbCallCount: 0,
  };

  function check(call) {
    const effectDeclared = setHas(config.declaredEffects, call.effect);
    const hasHostGrants = config.grantedEffects !== undefined;
    const effectGranted = hasHostGrants ? setHas(config.grantedEffects, call.effect) : true;

    let deadlineOk = true;
    if (effectDeclared && (!hasHostGrants || effectGranted)) {
      try {
        config.enforcer.checkDeadline();
      } catch {
        deadlineOk = false;
      }
    }

    let hostname;
    let netPolicyAllowed = true;
    let isPrivateIp = false;
    if (effectDeclared && (!hasHostGrants || effectGranted) && deadlineOk && call.effect === "network.outbound") {
      const firstArg = call.args[0];
      const urlStr = firstArg !== undefined && "__tag" in firstArg && firstArg.__tag === "string"
        ? firstArg.value
        : undefined;
      if (urlStr !== undefined) {
        hostname = extractHostname(urlStr);
        if (hostname !== undefined) {
          if (config.networkPolicy !== undefined) {
            netPolicyAllowed = isHostAllowed(hostname, config.networkPolicy);
          }
          if (netPolicyAllowed) {
            isPrivateIp = looksLikePrivateIp(hostname);
          }
        }
      }
    }

    const denyCode = runtimePolicy.capabilityDenyReasonCode(
      b(effectDeclared),
      b(hasHostGrants),
      b(effectGranted),
      b(deadlineOk),
      b(netPolicyAllowed),
      b(isPrivateIp),
    );

    if (denyCode === 0) return { allowed: true };
    if (denyCode === 1) return { allowed: false, reason: "Effect '" + call.effect + "' not declared on this flow" };
    if (denyCode === 2) return { allowed: false, reason: "Effect '" + call.effect + "' is not granted by the host" };
    if (denyCode === 3) return { allowed: false, reason: "Flow deadline exceeded" };
    if (denyCode === 4) {
      return {
        allowed: false,
        reason: FUNGI_NET_001.code + ": " + FUNGI_NET_001.message + ' Host: "' + hostname + '". ' + FUNGI_NET_001.suggestedFix,
      };
    }
    return {
      allowed: false,
      reason: FUNGI_NET_002.code + ": " + FUNGI_NET_002.message + ' Host: "' + hostname + '". ' + FUNGI_NET_002.suggestedFix,
    };
  }

  function trackCallCount(effect) {
    if (effect === "network.outbound" || effect === "email.send") {
      counters.networkCallCount += 1;
      const hasLimit = config.networkCallLimit !== undefined;
      if (runtimePolicy.callCounterGateK3(b(hasLimit), counters.networkCallCount, config.networkCallLimit ?? 0) !== 1) {
        return {
          allowed: false,
          reason: "FUNGI-RUNTIME-006: network call count " + counters.networkCallCount + " exceeds declared limit " + config.networkCallLimit,
        };
      }
    }
    if (effect === "database.read" || effect === "database.write") {
      counters.dbCallCount += 1;
      const hasLimit = config.dbCallLimit !== undefined;
      if (runtimePolicy.callCounterGateK3(b(hasLimit), counters.dbCallCount, config.dbCallLimit ?? 0) !== 1) {
        return {
          allowed: false,
          reason: "FUNGI-RUNTIME-006: database call count " + counters.dbCallCount + " exceeds declared limit " + config.dbCallLimit,
        };
      }
    }
    return undefined;
  }

  async function execute(call, impl) {
    const start = Date.now();
    const checkResult = check(call);
    if (!checkResult.allowed) {
      return {
        value: { __tag: "err", error: { __tag: "string", value: checkResult.reason ?? "Capability denied" } },
        effectObserved: call.effect,
        durationMs: Date.now() - start,
      };
    }
    const countDenial = trackCallCount(call.effect);
    if (countDenial !== undefined) {
      return {
        value: { __tag: "err", error: { __tag: "string", value: countDenial.reason ?? "Rate limit exceeded" } },
        effectObserved: call.effect,
        durationMs: Date.now() - start,
      };
    }
    const value = await config.enforcer.withRetry(call.effect, () => impl(call.args));
    observed.add(call.effect);
    return {
      value,
      effectObserved: call.effect,
      durationMs: Date.now() - start,
    };
  }

  return {
    check,
    execute,
    get observedEffects() {
      return observed;
    },
    get callCounters() {
      return { ...counters };
    },
  };
}

// ---------------------------------------------------------------------------
// 9. Root Capability Provider (Authority Separation)
// ---------------------------------------------------------------------------

export const COMPILER_MINIMUM_CAPABILITIES = createNullProtoSetView([
  "storage.read",
  "storage.write",
  "package.read",
  "manifest.read",
  "report.write",
  "compiler.graph.read",
  "compiler.graph.write",
]);

export function createRootCapabilityProvider() {
  const auditLog = [];

  function audit(domain, capability, resource) {
    auditLog.push({
      domain,
      capability,
      resource,
      timestamp: new Date().toISOString(),
    });
  }

  function createCompilerHost(capabilities) {
    const allowed = createNullProtoSetView(capabilities);
    return {
      domain: "COMPILER",
      allowedCapabilities: allowed,
      check(capability) {
        return allowed.has(capability);
      },
      use(capability, resource) {
        if (!allowed.has(capability)) {
          throw new Error(
            'Compiler capability denied: "' + capability + '" is not in the allowed set. Allowed: ' + [...allowed].join(", "),
          );
        }
        audit("COMPILER", capability, resource);
      },
    };
  }

  function createUserRuntime(declaredEffects) {
    const effects = createNullProtoSetView(declaredEffects);
    return {
      domain: "USER_PROGRAM",
      declaredEffects: effects,
      canUse(effect) {
        return effects.has(effect);
      },
    };
  }

  return {
    createCompilerHost,
    createUserRuntime,
    audit,
    getAuditLog() {
      return auditLog;
    },
  };
}

// ---------------------------------------------------------------------------
// 10. Gate-v3 Budget Composition & Ceiling Gate (WASM-backed K3)
// ---------------------------------------------------------------------------

export const GATE_V3_BUDGET_CEILING_EXCEEDED = Object.freeze({
  code: "GATE-SEM-006",
  name: "GATE_V3_BUDGET_CEILING_EXCEEDED",
  message: "worst-case composed wire budget exceeds the ceiling REQUIRES declares",
});

export function composeWorstCaseBudgets(graph) {
  const indegree = Object.create(null);
  const successors = Object.create(null);
  const nodeIds = [];
  for (let i = 0; i < graph.nodes.length; i++) {
    const id = graph.nodes[i].id;
    indegree[id] = 0;
    successors[id] = [];
    nodeIds.push(id);
  }
  for (let i = 0; i < graph.edges.length; i++) {
    const edge = graph.edges[i];
    const cost = edge.bound?.kind === "budget" ? edge.bound.value : 0;
    successors[edge.from.node].push({ to: edge.to.node, cost });
    indegree[edge.to.node] = (indegree[edge.to.node] ?? 0) + 1;
  }

  const queue = [];
  for (let i = 0; i < nodeIds.length; i++) {
    if (indegree[nodeIds[i]] === 0) queue.push(nodeIds[i]);
  }
  const worst = Object.create(null);
  const worstKeys = [];
  worst["IN"] = 0;
  worstKeys.push("IN");

  let qHead = 0;
  while (qHead < queue.length) {
    const node = queue[qHead++];
    const hasHere = node in worst;
    const here = hasHere ? worst[node] : undefined;
    const succs = successors[node] ?? [];
    for (let i = 0; i < succs.length; i++) {
      const { to, cost } = succs[i];
      if (hasHere) {
        const candidate = here + cost;
        if (!(to in worst)) {
          worst[to] = candidate;
          worstKeys.push(to);
        } else if (candidate > worst[to]) {
          worst[to] = candidate;
        }
      }
      const remaining = indegree[to] - 1;
      indegree[to] = remaining;
      if (remaining === 0) queue.push(to);
    }
  }

  const entries = [];
  for (let i = 0; i < worstKeys.length; i++) {
    entries.push([worstKeys[i], worst[worstKeys[i]]]);
  }
  return createNullProtoMapView(entries);
}

export function checkGateV3BudgetCeiling(worstBudget, ceiling) {
  return runtimePolicy.gateV3BudgetVerdictK3(worstBudget | 0, ceiling | 0) === 1;
}

export function runtimeModeValidK3(mode) {
  if (typeof mode !== "string" || mode.length === 0 || mode.length > 512) return -1;
  const code = withStagedUtf16(runtimePolicy, mode, (len) => runtimePolicy.runtimeModeCode(len));
  return runtimePolicy.runtimeModeValidK3(code);
}
