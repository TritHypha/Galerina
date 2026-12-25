import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WASM_DIR = path.resolve(HERE, "..", "wasm");

function loadWasm(name) {
  const bytes = fs.readFileSync(path.join(WASM_DIR, `${name}.wasm`));
  const mod = new WebAssembly.Module(bytes);
  if (WebAssembly.Module.imports(mod).length !== 0) {
    throw new Error(`${name}.wasm must have 0 imports`);
  }
  return new WebAssembly.Instance(mod).exports;
}

const permissionsWasm = loadWasm("security_permissions");
const redactionWasm = loadWasm("security_redaction");
const cryptoReportWasm = loadWasm("security_crypto_and_report");

export const wasmModules = Object.freeze({
  permissions: permissionsWasm,
  redaction: redactionWasm,
  cryptoReport: cryptoReportWasm,
});

export const MAX_REDACTION_PATTERN_LENGTH = 512;

export const DEFAULT_REDACTION_RULES = [
  {
    name: "bearer-token",
    pattern: "\\bBearer\\s+[A-Za-z0-9._~+\\-/]+=*",
    flags: "gi",
    replacement: "Bearer SecureString(redacted)",
    classification: "token",
  },
  {
    name: "api-key-assignment",
    pattern: "\\b(api[_-]?key|token|secret|password)\\s*[=:]\\s*[^\\s,;]+",
    flags: "gi",
    replacement: "$1=SecureString(redacted)",
    classification: "credential",
  },
  {
    name: "private-key-block",
    pattern:
      "-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\\s\\S]*?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----",
    flags: "g",
    replacement: "SecureString(redacted-private-key)",
    classification: "private-key",
  },
];

export const DEFAULT_PERMISSION_MODEL = {
  grants: [],
  defaultEffect: "deny",
};

export const DEFAULT_CRYPTOGRAPHIC_POLICY = {
  allowedAlgorithms: [
    "aes-256-gcm",
    "chacha20-poly1305",
    "argon2id",
    "ed25519",
    "x25519",
    "sha-256",
    "sha-512",
  ],
  deniedAlgorithms: ["md5", "sha-1", "des", "3des", "rc4", "rsa-pkcs1-v1_5"],
  requireAuthenticatedEncryption: true,
  requirePasswordHashingMemoryCost: true,
  minimumKeyBits: 128,
};

const ACTION_CODES = Object.freeze({
  read: 0,
  write: 1,
  execute: 2,
  network: 3,
  environment: 4,
  native: 5,
  unsafe: 6,
  crypto: 7,
});

const HEADER_CODES = Object.freeze({
  authorization: 1,
  cookie: 2,
  "set-cookie": 3,
  "x-api-key": 4,
});

const FAILURE_MODE_CODES = Object.freeze({
  "fail-closed": 1,
  skip: 2,
  throw: 3,
});

const STATUS_BY_CODE = Object.freeze({
  1: "ok",
  2: "warning",
  3: "error",
  4: "critical",
});

function effectToCode(effect) {
  if (effect === "allow") return 1;
  if (effect === "deny") return -1;
  return 0;
}

function actionToCode(action) {
  return Object.prototype.hasOwnProperty.call(ACTION_CODES, action) ? ACTION_CODES[action] : -1;
}

export function createSecureStringReference(label, options = {}) {
  return {
    kind: "SecureString",
    label,
    classification: options.classification ?? "secret",
    redacted: true,
    ...(options.fingerprint === undefined ? {} : { fingerprint: options.fingerprint }),
  };
}

export function createSecurityDiagnostic(code, severity, safeMessage, options = {}) {
  return {
    code,
    severity,
    safeMessage,
    ...(options.path === undefined ? {} : { path: options.path }),
    ...(options.source === undefined ? {} : { source: options.source }),
    ...(options.suggestedFix === undefined ? {} : { suggestedFix: options.suggestedFix }),
    redacted: true,
  };
}

function isQuantifierBrace(pattern, index) {
  return /^\{\d+(?:,\d*)?\}/.test(pattern.slice(index, index + 24));
}

export function findUnsafeRedactionPattern(pattern) {
  if (redactionWasm.redactionPatternLengthVerdictK3(pattern.length) !== 1) {
    return `pattern length ${pattern.length} exceeds ${MAX_REDACTION_PATTERN_LENGTH}`;
  }
  const groups = [];
  let inClass = false;
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "\\") {
      const next = pattern[i + 1] ?? "";
      if (!inClass && next >= "1" && next <= "9") return "numeric backreference";
      if (!inClass && next === "k" && pattern[i + 2] === "<") return "named backreference";
      i++;
      continue;
    }
    if (inClass) {
      if (ch === "]") inClass = false;
      continue;
    }
    if (ch === "[") {
      inClass = true;
      continue;
    }
    if (ch === "(") {
      groups.push({ quantified: false, alternation: false });
      continue;
    }
    const top = groups[groups.length - 1];
    if (ch === "|") {
      if (top !== undefined) top.alternation = true;
      continue;
    }
    if (ch === "+" || ch === "*" || (ch === "{" && isQuantifierBrace(pattern, i))) {
      if (top !== undefined) top.quantified = true;
      continue;
    }
    if (ch === ")") {
      const closed = groups.pop();
      if (closed === undefined) continue;
      const after = pattern[i + 1] ?? "";
      const repeated = after === "+" || after === "*" || (after === "{" && isQuantifierBrace(pattern, i + 1));
      if (repeated && (closed.quantified || closed.alternation)) {
        return closed.quantified ? "nested quantifier" : "repeated alternation";
      }
      const parent = groups[groups.length - 1];
      if (parent !== undefined) {
        if (closed.quantified || repeated) parent.quantified = true;
        if (closed.alternation) parent.alternation = true;
      }
    }
  }
  return "";
}

function normalizeRegexFlags(flags) {
  const normalized = new Set((flags ?? "g").split(""));
  normalized.add("g");
  return [...normalized].join("");
}

export function validateRedactionRule(rule) {
  const diagnostics = [];
  const nameEmpty = rule.name.trim() === "" ? 1 : 0;
  const hasLeakToken = /\$(?:&|`|')/.test(rule.replacement) ? 1 : 0;
  const unsafeReason = findUnsafeRedactionPattern(rule.pattern);
  const unsafeCode = unsafeReason === "" ? 0 : 1;

  if (nameEmpty === 1) {
    diagnostics.push(
      createSecurityDiagnostic(
        "Galerina_SECURITY_REDACTION_RULE_NAME_EMPTY",
        "error",
        "Redaction rules must have a non-empty name.",
        { path: "redaction.rule.name" },
      ),
    );
  }

  if (hasLeakToken === 1) {
    diagnostics.push(
      createSecurityDiagnostic(
        "Galerina_SECURITY_REDACTION_REPLACEMENT_CAN_LEAK_CONTEXT",
        "error",
        "Redaction replacements must not use full-match, prefix or suffix replacement tokens.",
        { path: `redaction.rules.${rule.name}.replacement` },
      ),
    );
  }

  if (unsafeCode === 1) {
    diagnostics.push(
      createSecurityDiagnostic(
        "Galerina_SECURITY_REDACTION_RULE_UNSAFE_PATTERN",
        "error",
        `Redaction rule pattern was refused before compilation: ${unsafeReason}.`,
        { path: `redaction.rules.${rule.name}.pattern` },
      ),
    );
  }

  let regexInvalid = 0;
  try {
    new RegExp(rule.pattern, normalizeRegexFlags(rule.flags));
  } catch {
    regexInvalid = 1;
    diagnostics.push(
      createSecurityDiagnostic(
        "Galerina_SECURITY_REDACTION_RULE_INVALID",
        "error",
        "Redaction rule pattern or flags are invalid.",
        { path: `redaction.rules.${rule.name}` },
      ),
    );
  }

  const verdict = redactionWasm.redactionRuleVerdictK3(nameEmpty, hasLeakToken, unsafeCode, regexInvalid);
  if (verdict !== 1 && diagnostics.length === 0) {
    diagnostics.push(
      createSecurityDiagnostic(
        "Galerina_SECURITY_REDACTION_RULE_INVALID",
        "error",
        "Redaction rule pattern or flags are invalid.",
        { path: `redaction.rules.${rule.name}` },
      ),
    );
  }

  return diagnostics;
}

function compileRedactionRule(rule, onInvalidRule) {
  const action = redactionWasm.redactionFailureActionCode(FAILURE_MODE_CODES[onInvalidRule] ?? 0);
  try {
    return new RegExp(rule.pattern, normalizeRegexFlags(rule.flags));
  } catch (error) {
    if (action === -2) throw error;
    return action === -1 ? "fail-closed" : undefined;
  }
}

export function redactText(input, rules = DEFAULT_REDACTION_RULES, options = {}) {
  const maxInputLength = options.maxInputLength ?? 1024 * 1024;
  const onInvalidRule = options.onInvalidRule ?? "fail-closed";
  const diagnostics = [];

  if (redactionWasm.redactionInputSizeVerdictK3(input.length, maxInputLength) !== 1) {
    return {
      text: "SecureString(redacted-redaction-input-too-large)",
      matches: [
        {
          ruleName: "redaction-input-too-large",
          classification: "secret",
          count: 1,
        },
      ],
      redacted: true,
      diagnostics: [
        createSecurityDiagnostic(
          "Galerina_SECURITY_REDACTION_INPUT_TOO_LARGE",
          "error",
          "Redaction input exceeded the configured maximum length and was fully redacted.",
          { path: "redaction.input" },
        ),
      ],
    };
  }

  let text = input;
  const matches = [];
  const failureAction = redactionWasm.redactionFailureActionCode(FAILURE_MODE_CODES[onInvalidRule] ?? 0);

  for (const rule of rules) {
    const ruleDiagnostics = validateRedactionRule(rule);
    if (ruleDiagnostics.length > 0) {
      diagnostics.push(...ruleDiagnostics);
      if (ruleDiagnostics.some((d) => d.severity === "error")) {
        if (failureAction === -2) throw new Error("Invalid redaction rule.");
        if (failureAction === -1) {
          return {
            text: "SecureString(redacted-redaction-rule-error)",
            matches: [{ ruleName: rule.name, classification: rule.classification, count: 1 }],
            redacted: true,
            diagnostics,
          };
        }
        continue;
      }
    }

    const regex = compileRedactionRule(rule, onInvalidRule);
    if (regex === "fail-closed") {
      return {
        text: "SecureString(redacted-redaction-rule-error)",
        matches: [{ ruleName: rule.name, classification: rule.classification, count: 1 }],
        redacted: true,
        diagnostics,
      };
    }
    if (regex === undefined) continue;

    const found = text.match(regex);
    if (found === null || found.length === 0) continue;

    matches.push({
      ruleName: rule.name,
      classification: rule.classification,
      count: found.length,
    });
    text = text.replace(regex, rule.replacement);
  }

  return {
    text,
    matches,
    redacted: matches.length > 0,
    ...(diagnostics.length === 0 ? {} : { diagnostics }),
  };
}

export function definePermissionModel(grants = [], defaultEffect = "deny") {
  return { grants, defaultEffect };
}

export function decidePermission(model, action, resource) {
  const matchingGrants = model.grants.filter(
    (item) => item.action === action && (item.resource === resource || item.resource === "*"),
  );
  const explicitDeny = matchingGrants.find((item) => item.effect === "deny" && item.resource === resource);
  const wildcardDeny = matchingGrants.find((item) => item.effect === "deny" && item.resource === "*");
  const explicitAllow = matchingGrants.find((item) => item.effect === "allow" && item.resource === resource);
  const wildcardAllow = matchingGrants.find((item) => item.effect === "allow" && item.resource === "*");

  const rank = permissionsWasm.grantPrecedenceRank(
    explicitDeny ? 1 : 0,
    wildcardDeny ? 1 : 0,
    explicitAllow ? 1 : 0,
    wildcardAllow ? 1 : 0,
  );
  const verdict = permissionsWasm.decidePermissionK3(rank, effectToCode(model.defaultEffect));
  const grant = rank === 1 ? explicitDeny : rank === 2 ? wildcardDeny : rank === 3 ? explicitAllow : rank === 4 ? wildcardAllow : undefined;

  if (grant !== undefined) {
    return {
      action,
      resource,
      allowed: verdict === 1,
      matchedGrant: grant,
      reason: grant.reason ?? `Matched ${grant.effect} grant.`,
    };
  }

  return {
    action,
    resource,
    allowed: verdict === 1,
    reason: `No matching grant; default ${model.defaultEffect}.`,
  };
}

export function validatePermissionModel(model) {
  const diagnostics = [];

  if (permissionsWasm.validateDefaultEffectK3(effectToCode(model.defaultEffect)) === -1) {
    diagnostics.push(
      createSecurityDiagnostic(
        "Galerina_SECURITY_PERMISSION_DEFAULT_ALLOW",
        "critical",
        "Permission models must deny by default unless a higher layer has explicitly justified a permissive compatibility mode.",
        { path: "permissions.defaultEffect" },
      ),
    );
  }

  const seenGrants = new Set();
  model.grants.forEach((grant, index) => {
    const grantKey = `${grant.action}:${grant.resource}:${grant.effect}`;
    const isDup = seenGrants.has(grantKey) ? 1 : 0;
    if (isDup === 1) {
      diagnostics.push(
        createSecurityDiagnostic(
          "Galerina_SECURITY_PERMISSION_DUPLICATE_GRANT",
          "warning",
          "Permission model contains a duplicate grant.",
          { path: `permissions.grants.${index}` },
        ),
      );
    }
    seenGrants.add(grantKey);

    if (grant.resource.trim() === "") {
      diagnostics.push(
        createSecurityDiagnostic(
          "Galerina_SECURITY_PERMISSION_EMPTY_RESOURCE",
          "error",
          "Permission grants must declare a non-empty resource.",
          { path: `permissions.grants.${index}.resource` },
        ),
      );
    }

    const isWildcardAllow = grant.effect === "allow" && grant.resource === "*" ? 1 : 0;
    const sevCode = permissionsWasm.wildcardAllowSeverityCode(isWildcardAllow, actionToCode(grant.action));
    if (sevCode === 4 || sevCode === 2) {
      diagnostics.push(
        createSecurityDiagnostic(
          "Galerina_SECURITY_PERMISSION_WILDCARD_ALLOW",
          sevCode === 4 ? "critical" : "warning",
          "Wildcard allow grants are risky and should be replaced with explicit resources.",
          { path: `permissions.grants.${index}.resource` },
        ),
      );
    }
  });

  return diagnostics;
}

export function createSafeTokenReference(name, scopes = []) {
  return {
    kind: "token",
    name,
    value: createSecureStringReference(name, { classification: "token" }),
    scopes,
  };
}

export function createSafeCookieReference(name, options = {}) {
  return {
    kind: "cookie",
    name,
    value: createSecureStringReference(name, { classification: "cookie" }),
    httpOnly: options.httpOnly ?? true,
    secure: options.secure ?? true,
    sameSite: options.sameSite ?? "lax",
  };
}

function isSensitiveHeaderName(name) {
  const code = HEADER_CODES[name.toLowerCase()] ?? 0;
  return redactionWasm.isSensitiveHeaderK3(code) === 1;
}

export function createSafeHeaderReference(name, value, sensitive = isSensitiveHeaderName(name)) {
  return {
    kind: "header",
    name,
    value: sensitive && typeof value === "string"
      ? createSecureStringReference(name, { classification: "token" })
      : value,
    sensitive,
  };
}

export function validateCryptographicPolicy(policy = DEFAULT_CRYPTOGRAPHIC_POLICY) {
  const diagnostics = [];

  if (cryptoReportWasm.cryptoMinKeyBitsVerdictK3(policy.minimumKeyBits) === -1) {
    diagnostics.push(
      createSecurityDiagnostic(
        "Galerina_SECURITY_CRYPTO_KEY_TOO_SMALL",
        "error",
        "Cryptographic policy requires at least 128-bit keys.",
        { path: "crypto.minimumKeyBits" },
      ),
    );
  }

  for (const algorithm of policy.deniedAlgorithms) {
    if (policy.allowedAlgorithms.includes(algorithm)) {
      diagnostics.push(
        createSecurityDiagnostic(
          "Galerina_SECURITY_WEAK_CRYPTO_ALLOWED",
          "error",
          `Weak cryptographic algorithm "${algorithm}" must not be allowed.`,
          { path: "crypto.allowedAlgorithms" },
        ),
      );
    }
  }

  if (!policy.requireAuthenticatedEncryption) {
    diagnostics.push(
      createSecurityDiagnostic(
        "Galerina_SECURITY_AUTHENTICATED_ENCRYPTION_REQUIRED",
        "warning",
        "Authenticated encryption should be required for encryption policies.",
        { path: "crypto.requireAuthenticatedEncryption" },
      ),
    );
  }

  return diagnostics;
}

export function createSecurityReport(input = {}) {
  const diagnostics = input.diagnostics ?? [];
  const criticalCount = diagnostics.filter((d) => d.severity === "critical").length;
  const errorCount = diagnostics.filter((d) => d.severity === "error").length;
  const warningCount = diagnostics.filter((d) => d.severity === "warning").length;
  const statusCode = cryptoReportWasm.selectSecurityStatusCode(criticalCount, errorCount, warningCount);

  return {
    generatedAt: input.generatedAt ?? new Date().toISOString(),
    diagnostics,
    permissions: input.permissions ?? DEFAULT_PERMISSION_MODEL,
    redactions: input.redactions ?? DEFAULT_REDACTION_RULES,
    redactedSecrets: input.redactedSecrets ?? 0,
    blockedOperations: input.blockedOperations ?? [],
    warnings: diagnostics.filter((d) => d.severity === "warning").map((d) => d.safeMessage),
    status: STATUS_BY_CODE[statusCode] ?? "error",
  };
}
