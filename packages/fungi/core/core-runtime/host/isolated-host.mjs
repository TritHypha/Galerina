// isolated-host.mjs — zero-legacy host adapter for isolated hard-termination host and authenticated receipts.

import { b, callByteValidator, callTwoRawByteValidator, isNonNegativeInt, isPositiveInt, isSafeI32, wasm } from "./_k3.mjs";

export const TASK_RECEIPT_VERSION = "galerina.runtime.receipt.v1";
export const MIN_RECEIPT_KEY_BYTES = 32;
export const MAX_RECEIPT_KEYS = 16;
export const MAX_RECEIPT_SCOPES = 4_096;
export const MAX_ISOLATED_INPUT_BYTES = 65_536;
export const MAX_ISOLATED_OUTPUT_BYTES = 1_048_576;
export const MAX_ISOLATED_DEADLINE_MS = 600_000;
export const MIN_ISOLATED_HEAP_MB = 16;
export const MAX_ISOLATED_HEAP_MB = 4_096;
export const ISOLATED_KILL_CONFIRM_MS = 5_000;
export const MIN_ISOLATED_NODE_MAJOR = 22;

export const ISOLATED_GUEST_FLAGS = Object.freeze([
  "--permission",
  "--disallow-code-generation-from-strings",
]);

const err = (code, safeMessage) => Object.freeze({ code, safeMessage });
export const ERR_RUNTIME_RECEIPT_SHAPE = err("ERR_RUNTIME_RECEIPT_SHAPE", "Task receipt is not the exact closed contract.");
export const ERR_RUNTIME_RECEIPT_VERSION = err("ERR_RUNTIME_RECEIPT_VERSION", "Task receipt version is not admitted.");
export const ERR_RUNTIME_RECEIPT_KEY = err("ERR_RUNTIME_RECEIPT_KEY", "Task receipt key is not admitted by this verifier.");
export const ERR_RUNTIME_RECEIPT_CAUSE = err("ERR_RUNTIME_RECEIPT_CAUSE", "Task receipt kind and cause do not agree.");
export const ERR_RUNTIME_RECEIPT_MAC = err("ERR_RUNTIME_RECEIPT_MAC", "Task receipt authentication failed.");
export const ERR_RUNTIME_RECEIPT_REPLAY = err("ERR_RUNTIME_RECEIPT_REPLAY", "Task receipt was replayed or arrived out of order.");
export const ERR_RUNTIME_RECEIPT_CAPACITY = err("ERR_RUNTIME_RECEIPT_CAPACITY", "Task receipt scope capacity is exhausted.");
export const ERR_RUNTIME_RECEIPT_HMAC = err("ERR_RUNTIME_RECEIPT_HMAC", "Injected HMAC-SHA256 failed the RFC 4231 self-test.");
export const ERR_RUNTIME_RECEIPT_CONFIG = err("ERR_RUNTIME_RECEIPT_CONFIG", "Task receipt key configuration is invalid.");
export const ERR_RUNTIME_RECEIPT_SEQUENCE_STORE = err("ERR_RUNTIME_RECEIPT_SEQUENCE_STORE", "Task receipt sequence store failed or returned an invalid value.");
export const ERR_RUNTIME_ISOLATED_CONFIG = err("ERR_RUNTIME_ISOLATED_CONFIG", "Isolated host configuration is invalid.");
export const ERR_RUNTIME_ISOLATED_SPEC = err("ERR_RUNTIME_ISOLATED_SPEC", "Isolated task specification is not the exact closed contract.");
export const ERR_RUNTIME_ISOLATED_RECEIPT = err("ERR_RUNTIME_ISOLATED_RECEIPT", "Isolated task outcome could not be receipted.");
export const ERR_RUNTIME_ISOLATED_UNCONFIRMED = err(
  "ERR_RUNTIME_ISOLATED_UNCONFIRMED",
  "Isolated guest exit was not observed after a hard kill; termination is not claimed.",
);

export class RuntimeReceiptError extends Error {
  constructor(metadata) {
    super(metadata.safeMessage);
    this.name = "RuntimeReceiptError";
    this.code = metadata.code;
  }
}

export const TASK_RECEIPT_CAUSE_KIND = Object.freeze({
  exit_zero: "task_succeeded",
  exit_nonzero: "task_failed",
  output_invalid: "task_failed",
  spawn_failed: "task_failed",
  output_limit_kill: "task_failed",
  deadline_kill: "task_cancelled",
  cancel_kill: "task_cancelled",
});

const CAUSE_TO_CODE = {
  exit_zero: 0,
  exit_nonzero: 1,
  output_invalid: 2,
  spawn_failed: 3,
  output_limit_kill: 4,
  deadline_kill: 5,
  cancel_kill: 6,
};

const KIND_NAMES = ["task_succeeded", "task_failed", "task_cancelled"];

const isIdentifier = (value) => typeof value === "string" && callByteValidator(wasm.tokenValidators, "isAwaitIdentK3", value) === 1;
const isMacHex = (value) => typeof value === "string" && callByteValidator(wasm.tokenValidators, "isSha256HexK3", value) === 1;
const isCause = (value) => typeof value === "string" && Object.prototype.hasOwnProperty.call(CAUSE_TO_CODE, value);

export function createMemoryReceiptSequenceStore() {
  const sequences = new Map();
  return Object.freeze({
    getLastSequence(scopeId) {
      if (!isIdentifier(scopeId)) return undefined;
      return sequences.get(scopeId);
    },
    setLastSequence(scopeId, sequence) {
      if (!isIdentifier(scopeId) || !isPositiveInt(sequence)) throw new RuntimeReceiptError(ERR_RUNTIME_RECEIPT_SEQUENCE_STORE);
      sequences.set(scopeId, sequence);
    },
    scopeCount() {
      return sequences.size;
    },
  });
}

const RECEIPT_FIELDS = ["version", "keyId", "scopeId", "taskId", "kind", "cause", "elapsedMs", "sequence", "mac"];
const BODY_FIELDS = ["scopeId", "taskId", "cause", "elapsedMs"];
const SPEC_FIELDS = ["scopeId", "taskId", "entry", "input", "deadlineMs", "maxOutputBytes", "maxHeapMb"];

function exactData(input, fields) {
  try {
    if (typeof input !== "object" || input === null || Array.isArray(input)) return undefined;
    const proto = Object.getPrototypeOf(input);
    if (proto !== Object.prototype && proto !== null) return undefined;
    const keys = Reflect.ownKeys(input);
    if (keys.length !== fields.length) return undefined;
    const out = Object.create(null);
    for (const field of fields) {
      const descriptor = Object.getOwnPropertyDescriptor(input, field);
      if (descriptor === undefined || !("value" in descriptor) || descriptor.enumerable !== true) return undefined;
      out[field] = descriptor.value;
    }
    return out;
  } catch {
    return undefined;
  }
}

const encoder = new TextEncoder();
const hex = (bytes) => {
  let out = "";
  for (const byte of bytes) out += byte.toString(16).padStart(2, "0");
  return out;
};

function constantTimeEqual(aBytes, bBytes) {
  return callTwoRawByteValidator(wasm.tokenValidators, "constantTimeEqBytesK3", aBytes, bBytes) === 1;
}

const RFC4231_KEY = encoder.encode("Jefe");
const RFC4231_DATA = encoder.encode("what do ya want for nothing?");
const RFC4231_MAC_BYTES = new Uint8Array([
  0x5b, 0xdc, 0xc1, 0x46, 0xbf, 0x60, 0x75, 0x4e,
  0x6a, 0x04, 0x24, 0x26, 0x08, 0x95, 0x75, 0xc7,
  0x5a, 0x00, 0x3f, 0x08, 0x9d, 0x27, 0x39, 0x83,
  0x9d, 0xec, 0x58, 0xb9, 0x64, 0xec, 0x38, 0x43,
]);

function checkedHmac(hmac) {
  if (typeof hmac !== "function") throw new RuntimeReceiptError(ERR_RUNTIME_RECEIPT_HMAC);
  const run = (key, data) => {
    const out = hmac(key, data);
    if (!(out instanceof Uint8Array) || out.byteLength !== 32) throw new RuntimeReceiptError(ERR_RUNTIME_RECEIPT_HMAC);
    return Uint8Array.from(out);
  };
  let probe;
  try {
    probe = run(RFC4231_KEY.slice(), RFC4231_DATA.slice());
  } catch {
    throw new RuntimeReceiptError(ERR_RUNTIME_RECEIPT_HMAC);
  }
  if (!constantTimeEqual(probe, RFC4231_MAC_BYTES)) throw new RuntimeReceiptError(ERR_RUNTIME_RECEIPT_HMAC);
  return run;
}

function checkedKey(input) {
  const values = exactData(input, ["keyId", "key"]);
  if (values === undefined || !isIdentifier(values.keyId)) throw new RuntimeReceiptError(ERR_RUNTIME_RECEIPT_CONFIG);
  const key = values.key;
  if (!(key instanceof Uint8Array) || key.byteLength < MIN_RECEIPT_KEY_BYTES) throw new RuntimeReceiptError(ERR_RUNTIME_RECEIPT_CONFIG);
  return { keyId: values.keyId, key: Uint8Array.from(key) };
}

function checkedSequenceStore(input) {
  if (typeof input !== "object" || input === null) throw new RuntimeReceiptError(ERR_RUNTIME_RECEIPT_CONFIG);
  if (typeof input.getLastSequence !== "function" || typeof input.setLastSequence !== "function" || typeof input.scopeCount !== "function") {
    throw new RuntimeReceiptError(ERR_RUNTIME_RECEIPT_CONFIG);
  }
  return input;
}

function readLastSequence(store, scopeId) {
  let previous;
  try {
    previous = store.getLastSequence(scopeId);
  } catch {
    throw new RuntimeReceiptError(ERR_RUNTIME_RECEIPT_SEQUENCE_STORE);
  }
  if (previous === undefined) return undefined;
  if (!isPositiveInt(previous)) throw new RuntimeReceiptError(ERR_RUNTIME_RECEIPT_SEQUENCE_STORE);
  return previous;
}

function writeLastSequence(store, scopeId, sequence) {
  try {
    store.setLastSequence(scopeId, sequence);
  } catch {
    throw new RuntimeReceiptError(ERR_RUNTIME_RECEIPT_SEQUENCE_STORE);
  }
}

function readScopeCount(store) {
  let size;
  try {
    size = store.scopeCount();
  } catch {
    throw new RuntimeReceiptError(ERR_RUNTIME_RECEIPT_SEQUENCE_STORE);
  }
  if (!isNonNegativeInt(size)) throw new RuntimeReceiptError(ERR_RUNTIME_RECEIPT_SEQUENCE_STORE);
  return size;
}

function canonicalReceiptText(r) {
  return encoder.encode([r.version, r.keyId, r.scopeId, r.taskId, r.kind, r.cause, String(r.elapsedMs), String(r.sequence)].join("\n"));
}

export function createReceiptSigner(options) {
  const values = exactData(options, ["key", "hmacSha256", "sequenceStore"]);
  if (values === undefined) throw new RuntimeReceiptError(ERR_RUNTIME_RECEIPT_CONFIG);
  const { keyId, key } = checkedKey(values.key);
  const hmac = checkedHmac(values.hmacSha256);
  const sequenceStore = checkedSequenceStore(values.sequenceStore);
  return Object.freeze({
    keyId,
    sign(input) {
      const body = exactData(input, BODY_FIELDS);
      if (body === undefined || !isIdentifier(body.scopeId) || !isIdentifier(body.taskId) || !isCause(body.cause) || !isNonNegativeInt(body.elapsedMs)) {
        throw new RuntimeReceiptError(ERR_RUNTIME_RECEIPT_SHAPE);
      }
      const previous = readLastSequence(sequenceStore, body.scopeId);
      if (previous === undefined && readScopeCount(sequenceStore) >= MAX_RECEIPT_SCOPES) throw new RuntimeReceiptError(ERR_RUNTIME_RECEIPT_CAPACITY);
      const sequence = (previous ?? 0) + 1;
      const kindIdx = wasm.lifecycle.receiptCauseToKindCode(CAUSE_TO_CODE[body.cause]);
      const kind = KIND_NAMES[kindIdx];
      const unsigned = {
        version: TASK_RECEIPT_VERSION,
        keyId,
        scopeId: body.scopeId,
        taskId: body.taskId,
        kind,
        cause: body.cause,
        elapsedMs: body.elapsedMs,
        sequence,
      };
      const mac = hex(hmac(key, canonicalReceiptText(unsigned)));
      writeLastSequence(sequenceStore, body.scopeId, sequence);
      return Object.freeze({ ...unsigned, mac });
    },
  });
}

export function createReceiptVerifier(options) {
  const values = exactData(options, ["keys", "hmacSha256", "sequenceStore"]);
  if (values === undefined || !Array.isArray(values.keys) || values.keys.length < 1 || values.keys.length > MAX_RECEIPT_KEYS) {
    throw new RuntimeReceiptError(ERR_RUNTIME_RECEIPT_CONFIG);
  }
  const keys = new Map();
  for (const entry of values.keys) {
    const { keyId, key } = checkedKey(entry);
    if (keys.has(keyId)) throw new RuntimeReceiptError(ERR_RUNTIME_RECEIPT_CONFIG);
    keys.set(keyId, key);
  }
  const hmac = checkedHmac(values.hmacSha256);
  const sequenceStore = checkedSequenceStore(values.sequenceStore);
  const refuse = (error) => Object.freeze({ ok: false, error });
  return Object.freeze({
    verify(input) {
      const r = exactData(input, RECEIPT_FIELDS);
      if (r === undefined) return refuse(ERR_RUNTIME_RECEIPT_SHAPE);
      if (r.version !== TASK_RECEIPT_VERSION) return refuse(ERR_RUNTIME_RECEIPT_VERSION);
      if (
        !isIdentifier(r.keyId) || !isIdentifier(r.scopeId) || !isIdentifier(r.taskId) ||
        !isNonNegativeInt(r.elapsedMs) || !isPositiveInt(r.sequence) ||
        !isMacHex(r.mac) || typeof r.kind !== "string"
      ) {
        return refuse(ERR_RUNTIME_RECEIPT_SHAPE);
      }
      if (!isCause(r.cause)) return refuse(ERR_RUNTIME_RECEIPT_CAUSE);
      const expectedKindIdx = wasm.lifecycle.receiptCauseToKindCode(CAUSE_TO_CODE[r.cause]);
      if (KIND_NAMES[expectedKindIdx] !== r.kind) return refuse(ERR_RUNTIME_RECEIPT_CAUSE);
      const key = keys.get(r.keyId);
      if (key === undefined) return refuse(ERR_RUNTIME_RECEIPT_KEY);
      const receipt = Object.freeze({
        version: TASK_RECEIPT_VERSION,
        keyId: r.keyId,
        scopeId: r.scopeId,
        taskId: r.taskId,
        kind: r.kind,
        cause: r.cause,
        elapsedMs: r.elapsedMs,
        sequence: r.sequence,
        mac: r.mac,
      });
      let expected;
      try {
        expected = hmac(key, canonicalReceiptText(receipt));
      } catch {
        return refuse(ERR_RUNTIME_RECEIPT_MAC);
      }
      const presented = new Uint8Array(32);
      for (let i = 0; i < 32; i += 1) presented[i] = Number.parseInt(r.mac.slice(i * 2, i * 2 + 2), 16);
      if (!constantTimeEqual(expected, presented)) return refuse(ERR_RUNTIME_RECEIPT_MAC);
      let previous;
      try {
        previous = readLastSequence(sequenceStore, receipt.scopeId);
      } catch {
        return refuse(ERR_RUNTIME_RECEIPT_SEQUENCE_STORE);
      }
      let size = 0;
      if (previous === undefined) {
        try {
          size = readScopeCount(sequenceStore);
        } catch {
          return refuse(ERR_RUNTIME_RECEIPT_SEQUENCE_STORE);
        }
      }
      const seqCode = wasm.lifecycle.receiptSequenceReasonCode(
        b(previous !== undefined),
        BigInt(previous ?? 0),
        BigInt(receipt.sequence),
        isSafeI32(size) ? size : MAX_RECEIPT_SCOPES,
        MAX_RECEIPT_SCOPES,
      );
      if (seqCode === 1) return refuse(ERR_RUNTIME_RECEIPT_REPLAY);
      if (seqCode === 2) return refuse(ERR_RUNTIME_RECEIPT_CAPACITY);
      if (seqCode !== 0) return refuse(ERR_RUNTIME_RECEIPT_SHAPE);
      try {
        writeLastSequence(sequenceStore, receipt.scopeId, receipt.sequence);
      } catch {
        return refuse(ERR_RUNTIME_RECEIPT_SEQUENCE_STORE);
      }
      const event = Object.freeze({ kind: receipt.kind, taskId: receipt.taskId, elapsedMs: receipt.elapsedMs });
      return Object.freeze({ ok: true, receipt, event });
    },
  });
}

// ── Isolated hard-termination host adapter ────────────────────────────────
const OUTCOME_OF = Object.freeze({
  exit_zero: "succeeded",
  exit_nonzero: "failed",
  output_invalid: "failed",
  spawn_failed: "failed",
  output_limit_kill: "failed",
  deadline_kill: "timed_out",
  cancel_kill: "cancelled",
});

const WINDOWS_ABSOLUTE = /^[A-Za-z]:\\/;

function isSafeEntryPath(value) {
  return typeof value === "string" && callByteValidator(wasm.tokenValidators, "isSafeEntryPathK3", value) === 1;
}

function isSafeExecPath(value) {
  return typeof value === "string" && callByteValidator(wasm.tokenValidators, "isSafeExecPathK3", value) === 1;
}

function directoryOf(entry) {
  const windows = WINDOWS_ABSOLUTE.test(entry);
  const cut = entry.lastIndexOf(windows ? "\\" : "/");
  const dir = entry.slice(0, cut);
  return windows ? (dir.length === 2 ? dir + "\\" : dir) : (dir === "" ? "/" : dir);
}

function utf8Length(text) {
  return encoder.encode(text).byteLength;
}

function admitSpec(input) {
  const v = exactData(input, SPEC_FIELDS);
  if (v === undefined) return undefined;
  if (!isIdentifier(v.scopeId) || !isIdentifier(v.taskId) || !isSafeEntryPath(v.entry)) return undefined;
  if (typeof v.input !== "string") return undefined;
  const inputBytes = utf8Length(v.input);
  if (!isSafeI32(inputBytes) || !isSafeI32(v.deadlineMs) || !isSafeI32(v.maxOutputBytes) || !isSafeI32(v.maxHeapMb)) return undefined;
  const boundsK3 = wasm.lifecycle.isolatedSpecBoundsVerdictK3(
    inputBytes,
    MAX_ISOLATED_INPUT_BYTES,
    v.deadlineMs,
    MAX_ISOLATED_DEADLINE_MS,
    v.maxOutputBytes,
    MAX_ISOLATED_OUTPUT_BYTES,
    v.maxHeapMb,
    MIN_ISOLATED_HEAP_MB,
    MAX_ISOLATED_HEAP_MB,
  );
  if (boundsK3 !== 1) return undefined;
  return Object.freeze({
    scopeId: v.scopeId,
    taskId: v.taskId,
    entry: v.entry,
    input: v.input,
    deadlineMs: v.deadlineMs,
    maxOutputBytes: v.maxOutputBytes,
    maxHeapMb: v.maxHeapMb,
  });
}

export function isolatedGuestArgs(spec) {
  return Object.freeze([
    ...ISOLATED_GUEST_FLAGS,
    `--allow-fs-read=${spec.entry}`,
    `--max-old-space-size=${spec.maxHeapMb}`,
    "--",
    spec.entry,
  ]);
}

export function createIsolatedHost(config) {
  const c = exactData(config, ["execPath", "nodeMajor", "spawn", "signer", "elapsedMs"]);
  const nodeMajorVal = c !== undefined && isPositiveInt(c.nodeMajor) && isSafeI32(c.nodeMajor) ? c.nodeMajor : 0;
  const cfgK3 = c === undefined ? -1 : wasm.isolatedHost.isolatedHostConfigVerdictK3(
    b(isSafeExecPath(c.execPath)),
    nodeMajorVal,
    b(typeof c.spawn === "function"),
    b(typeof c.signer === "object" && c.signer !== null && typeof c.signer.sign === "function"),
    b(typeof c.elapsedMs === "function"),
  );
  if (cfgK3 !== 1) {
    throw new RuntimeReceiptError(ERR_RUNTIME_ISOLATED_CONFIG);
  }
  const execPath = c.execPath;
  const spawn = c.spawn;
  const signer = c.signer;
  const elapsed = c.elapsedMs;

  return Object.freeze({
    run(input) {
      const spec = admitSpec(input);
      if (spec === undefined) {
        return Object.freeze({
          result: Promise.resolve(Object.freeze({ outcome: "refused", error: ERR_RUNTIME_ISOLATED_SPEC })),
          cancel: () => undefined,
        });
      }

      let resolveResult;
      const result = new Promise((resolve) => { resolveResult = resolve; });
      let settled = false;
      let killCause;
      let child;
      let deadlineTimer;
      let confirmTimer;
      const chunks = [];
      let outputBytes = 0;

      const clearTimers = () => {
        if (deadlineTimer !== undefined) clearTimeout(deadlineTimer);
        if (confirmTimer !== undefined) clearTimeout(confirmTimer);
        deadlineTimer = undefined;
        confirmTimer = undefined;
      };

      const settle = (value) => {
        if (settled) return;
        settled = true;
        clearTimers();
        resolveResult(Object.freeze(value));
      };

      const finish = (cause, output) => {
        if (settled) return;
        let receipt;
        try {
          const at = elapsed();
          if (!isNonNegativeInt(at)) throw new RuntimeReceiptError(ERR_RUNTIME_ISOLATED_RECEIPT);
          receipt = signer.sign({ scopeId: spec.scopeId, taskId: spec.taskId, cause, elapsedMs: at });
        } catch {
          settle({ outcome: "receipt_unavailable", error: ERR_RUNTIME_ISOLATED_RECEIPT });
          return;
        }
        settle(output === undefined ? { outcome: OUTCOME_OF[cause], receipt } : { outcome: OUTCOME_OF[cause], receipt, output });
      };

      const hardKill = (cause) => {
        if (settled || killCause !== undefined || child === undefined) return;
        killCause = cause;
        if (deadlineTimer !== undefined) clearTimeout(deadlineTimer);
        deadlineTimer = undefined;
        try {
          child.kill("SIGKILL");
        } catch {
          // Fall through to confirmation watchdog.
        }
        confirmTimer = setTimeout(() => {
          settle({ outcome: "termination_unconfirmed", error: ERR_RUNTIME_ISOLATED_UNCONFIRMED });
        }, ISOLATED_KILL_CONFIRM_MS);
      };

      try {
        child = spawn(execPath, isolatedGuestArgs(spec), Object.freeze({
          cwd: directoryOf(spec.entry),
          env: Object.freeze({}),
          stdio: Object.freeze(["pipe", "pipe", "ignore"]),
          shell: false,
          windowsHide: true,
          detached: false,
        }));
      } catch {
        child = undefined;
      }
      if (child === undefined || typeof child !== "object" || typeof child.on !== "function" || typeof child.kill !== "function") {
        child = undefined;
        finish("spawn_failed");
        return Object.freeze({ result, cancel: () => undefined });
      }
      const proc = child;

      proc.on("error", () => {
        if (settled) return;
        if (proc.pid === undefined && killCause === undefined) {
          finish("spawn_failed");
          return;
        }
        hardKill(killCause ?? "spawn_failed");
      });
      proc.on("close", (code, signal) => {
        if (settled) return;
        clearTimers();
        if (killCause !== undefined) {
          finish(killCause);
          return;
        }
        if (code !== 0 || signal !== null) {
          finish("exit_nonzero");
          return;
        }
        let text;
        try {
          const joined = new Uint8Array(outputBytes);
          let offset = 0;
          for (const chunk of chunks) {
            joined.set(chunk, offset);
            offset += chunk.byteLength;
          }
          text = new TextDecoder("utf-8", { fatal: true }).decode(joined);
        } catch {
          finish("output_invalid");
          return;
        }
        finish("exit_zero", text);
      });
      proc.stdout?.on("data", (chunk) => {
        if (settled || killCause !== undefined) return;
        if (!(chunk instanceof Uint8Array)) {
          hardKill("output_limit_kill");
          return;
        }
        outputBytes += chunk.byteLength;
        if (outputBytes > spec.maxOutputBytes) {
          hardKill("output_limit_kill");
          return;
        }
        chunks.push(Uint8Array.from(chunk));
      });
      if (proc.stdin !== null && proc.stdin !== undefined) {
        proc.stdin.on("error", () => undefined);
        try {
          proc.stdin.end(spec.input);
        } catch {
          // The close handler decides the outcome.
        }
      }
      deadlineTimer = setTimeout(() => hardKill("deadline_kill"), spec.deadlineMs);

      return Object.freeze({ result, cancel: () => hardKill("cancel_kill") });
    },
  });
}
