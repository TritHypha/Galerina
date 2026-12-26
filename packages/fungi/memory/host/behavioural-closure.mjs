// Slice 15: bounded behavioural reconciliation. This verifier grants no
// deployment, Step Y or Step Z authority. Sibling repositories are read-only.
import {createHash} from "node:crypto";
import {lstatSync, readFileSync} from "node:fs";
import {join, resolve} from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";
import {isProxy} from "node:util/types";
import {
  LIFECYCLE_REFERENCE, lifecycleVectors, referenceWidth, WIDTH_VALUES, WIDTHS,
  referenceTrit, referenceCopyRelease,
} from "../verification/behavioural-closure-reference.mjs";

export const BEHAVIOURAL_CLOSURE_PINS = Object.freeze({
  closure: Object.freeze({path: "../wasm/behavioural_closure_gate.wasm", size: 1302, sha256: "4a7a710891ca71bc0d02dac99aa64f88b3c5ee4bb7e94da1c5df98aeeeccfcd0"}),
  lifecycle: Object.freeze({path: "../../core/memory-lifecycle/wasm/memory_lifecycle.wasm", size: 2677, sha256: "d8a0afdebe25f6850a7f797048e9286c624a417cc8bb7ebb1c3fa388b85702fb"}),
  owner: Object.freeze({path: "../wasm/owner_policy.wasm", size: 9483, sha256: "1890a99cf1ffaa2c4a5b47ed2ca10c8862f86e9755432b8dab139daa66f96928"}),
  custody: Object.freeze({path: "../wasm/phase3_custody_gates.wasm", size: 2845, sha256: "c4f587897fed1b2c776c0d48167ab0a337f10291e79fbd916891a2bbd0a1efb5"}),
});

export function verifyClosureModule(bytes, pin) {
  try {
    if (!(bytes instanceof Uint8Array) || bytes.length !== pin.size) return Object.freeze({k3: -1});
    const captured = Buffer.from(bytes);
    if (createHash("sha256").update(captured).digest("hex") !== pin.sha256) return Object.freeze({k3: -1});
    const module = new WebAssembly.Module(captured);
    if (WebAssembly.Module.imports(module).length !== 0) return Object.freeze({k3: -1});
    return Object.freeze({k3: 1, gate: new WebAssembly.Instance(module).exports});
  } catch {
    return Object.freeze({k3: -1});
  }
}

export function loadBehaviouralClosureModules() {
  const modules = {};
  for (const [name, pin] of Object.entries(BEHAVIOURAL_CLOSURE_PINS)) {
    try {
      const url = new URL(pin.path, import.meta.url);
      const st = lstatSync(url);
      if (!st.isFile()) return Object.freeze({k3: -1, module: name});
      const loaded = verifyClosureModule(readFileSync(url), pin);
      if (loaded.k3 !== 1) return Object.freeze({k3: -1, module: name});
      modules[name] = loaded.gate;
    } catch {
      return Object.freeze({k3: 0, module: name});
    }
  }
  return Object.freeze({k3: 1, ...modules});
}

const int = v => typeof v === "number" && Number.isInteger(v) && !Object.is(v, -0) && v >= -2147483648 && v <= 2147483647;
const positive = v => int(v) && v > 0;

function snapshot(value, fields) {
  if (!value || typeof value !== "object" || isProxy(value) || Array.isArray(value)) return undefined;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return undefined;
  const keys = Reflect.ownKeys(value);
  if (keys.length !== fields.length) return undefined;
  const out = Object.create(null);
  for (const key of fields) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!d || !Object.hasOwn(d, "value") || !d.enumerable) return undefined;
    out[key] = d.value;
  }
  return out;
}

const typed = Object.getPrototypeOf(Uint8Array.prototype);
const typedTag = Object.getOwnPropertyDescriptor(typed, Symbol.toStringTag).get;
const typedLength = Object.getOwnPropertyDescriptor(typed, "length").get;
const typedBuffer = Object.getOwnPropertyDescriptor(typed, "buffer").get;
const typedOffset = Object.getOwnPropertyDescriptor(typed, "byteOffset").get;

function captureBytes(value) {
  try {
    if (!value || typeof value !== "object" || isProxy(value)) return undefined;
    if (typedTag.call(value) !== "Uint8Array") return undefined;
    const buffer = typedBuffer.call(value);
    if (!(buffer instanceof ArrayBuffer)) return undefined;
    const length = typedLength.call(value);
    if (length < 1 || length > 65536) return undefined;
    return new Uint8Array(buffer, typedOffset.call(value), length).slice();
  } catch {
    return undefined;
  }
}

function identityOf(value) {
  const s = snapshot(value, ["epoch", "allocation", "generation"]);
  if (!s || !positive(s.epoch) || !positive(s.allocation) || !positive(s.generation)) return undefined;
  return s;
}

// Synthetic or caller-owned bytes are copied into private storage. No internal
// buffer is returned. This is logical custody, not a physical erasure claim.
export function createClosureCopyCustody(input) {
  const modules = loadBehaviouralClosureModules();
  if (modules.k3 !== 1) return Object.freeze({k3: modules.k3, reason: "MODULE_REFUSED"});
  return buildCustody(input, modules.closure);
}

function buildCustody(input, gate) {
  try {
    const s = snapshot(input, ["epoch", "allocation", "generation", "bytes", "maxCopyBytes", "maxCopies"]);
    if (!s) return Object.freeze({k3: 0, reason: "INVALID_INPUT"});
    const bound = identityOf({epoch: s.epoch, allocation: s.allocation, generation: s.generation});
    if (!bound || !positive(s.maxCopyBytes) || !positive(s.maxCopies) || s.maxCopies > 1024) {
      return Object.freeze({k3: 0, reason: "INVALID_INPUT"});
    }
    const original = captureBytes(s.bytes);
    if (!original) return Object.freeze({k3: 0, reason: "INVALID_BYTES"});
    const maxCopyBytes = s.maxCopyBytes;
    const maxCopies = s.maxCopies;
    const copies = new Map();
    let active = 1;
    let quarantined = false;
    let usedBytes = 0;
    let outstanding = 0;

    const identify = value => {
      try {
        const observed = identityOf(value);
        if (!observed) return 0;
        return observed.epoch === bound.epoch && observed.allocation === bound.allocation &&
          observed.generation === bound.generation ? 1 : -1;
      } catch {
        return 0;
      }
    };
    const result = (k3, reason, extra = {}) => Object.freeze({k3, reason, ...extra});
    const wipe = bytes => {
      bytes.fill(0);
      return bytes.every(b => b === 0) ? 1 : -1;
    };

    return Object.freeze({
      k3: 1,
      copy(identity) {
        const id = identify(identity);
        const verdict = gate.closureCopyAdmitK3(id, quarantined ? 0 : active, original.length,
          usedBytes, maxCopyBytes, outstanding, maxCopies);
        if (verdict !== 1) return result(verdict === -1 ? -1 : 0, "COPY_REFUSED");
        const token = Object.freeze({});
        copies.set(token, original.slice());
        usedBytes += original.length;
        outstanding += 1;
        return result(1, "COPIED", {token});
      },
      read(identity, token, index) {
        const id = identify(identity);
        if (id !== 1) return result(id, "IDENTITY_REFUSED");
        if (active !== 1 || quarantined) return result(-1, "NOT_ACTIVE");
        const bytes = copies.get(token);
        if (!bytes) return result(-1, "UNKNOWN_COPY");
        if (!int(index) || index < 0 || index >= bytes.length) return result(-1, "INDEX_REFUSED");
        return result(1, "READ", {value: bytes[index]});
      },
      retire(identity, token) {
        const id = identify(identity);
        if (id !== 1) return result(id, "IDENTITY_REFUSED");
        if (active !== 1) return result(-1, "NOT_ACTIVE");
        const bytes = copies.get(token);
        if (!bytes) return result(-1, "UNKNOWN_COPY");
        const zero = wipe(bytes);
        const verdict = gate.closureWipeK3(id, active, zero);
        if (verdict !== 1) {
          quarantined = true;
          return result(verdict === -1 ? -1 : 0, "WIPE_UNVERIFIED");
        }
        copies.delete(token);
        usedBytes -= bytes.length;
        outstanding -= 1;
        return result(1, "COPY_RETIRED");
      },
      release(identity) {
        const id = identify(identity);
        const verdict = gate.closureReleaseK3(id, quarantined ? 0 : active, outstanding);
        if (verdict !== 1) return result(verdict === -1 ? -1 : 0, "RELEASE_REFUSED");
        const wiped = gate.closureWipeK3(id, active, wipe(original));
        if (wiped !== 1) {
          quarantined = true;
          return result(wiped === -1 ? -1 : 0, "WIPE_UNVERIFIED");
        }
        active = 0;
        return result(1, "RELEASED");
      },
      inspect() {
        return Object.freeze({active, quarantined, outstanding, usedBytes});
      },
    });
  } catch {
    return Object.freeze({k3: 0, reason: "INVALID_INPUT"});
  }
}

function collector(gate) {
  let verdict = 1;
  let checked = 0;
  const mismatches = [];
  return {
    check(label, actual, expected) {
      checked += 1;
      const compared = gate.closureCompareK3(
        int(actual) ? actual : 2,
        int(expected) ? expected : 2,
      );
      verdict = gate.closureCombineK3(verdict, compared);
      if (compared !== 1 && mismatches.length < 20) mismatches.push(Object.freeze({label, actual, expected}));
      return compared;
    },
    done() {
      return Object.freeze({k3: verdict, checked, mismatches: Object.freeze([...mismatches])});
    },
  };
}

export function evaluateLifecycleClosure(modules) {
  const g = modules.closure;
  const rows = [];
  let covered = 0;
  let verdict = 1;
  for (let i = 0; i < LIFECYCLE_REFERENCE.length; i++) {
    const spec = LIFECYCLE_REFERENCE[i];
    const c = collector(g);
    for (const args of lifecycleVectors(i)) {
      const expected = spec.expect(...args);
      for (const source of ["lifecycle", "owner"]) {
        const fn = modules[source]?.[spec.name];
        let actual = 2;
        try {
          if (typeof fn === "function") actual = fn(...args);
        } catch {
          actual = 2;
        }
        c.check(spec.code + ":" + source + ":" + args.join(","), actual, expected);
      }
    }
    const r = c.done();
    const step = g.closureStepK3(covered, spec.id, r.checked);
    verdict = g.closureCombineK3(verdict, g.closureCombineK3(step, r.k3));
    if (step === 1) covered = spec.id;
    rows.push(Object.freeze({id: spec.id, code: spec.code, name: spec.name, ...r}));
  }
  return Object.freeze({k3: verdict, covered, rows: Object.freeze(rows)});
}

export function evaluateWidthClosure(modules) {
  const g = modules.closure;
  const c = collector(g);
  for (const value of WIDTH_VALUES) for (const source of WIDTHS) for (const destination of WIDTHS) {
    for (const evidence of [0, 1]) {
      c.check("width:" + [value, source, destination, evidence].join(","),
        g.closureWidthK3(value, source, destination, evidence),
        referenceWidth(value, source, destination, evidence));
    }
  }
  return c.done();
}

export function evaluateTritClosure(modules) {
  const g = modules.closure;
  const c = collector(g);
  for (let byte = -1; byte <= 256; byte++) {
    const expected = referenceTrit(byte);
    c.check("trit:" + byte, g.closureDecodeTritK3(byte), expected.value);
    c.check("canonical:" + byte, g.closureTritCanonicalK3(byte), expected.canonical);
  }
  return c.done();
}

export function evaluateCustodyClosure(modules) {
  const g = modules.closure;
  const c = collector(g);
  for (const verified of [-1, 0, 1]) for (const borrowers of [0, 1])
  for (const total of [0, 1, 2]) for (const released of [0, 1, 2])
  for (const scrubbed of [0, 1, 2]) for (const unaccounted of [0, 1]) {
    const args = [verified, borrowers, total, released, scrubbed, unaccounted];
    c.check("custody:" + args.join(","), modules.custody.rd1414CopyLedgerReleaseGateK3(...args),
      referenceCopyRelease(...args));
  }

  const identity = {epoch: 1, allocation: 2, generation: 3};
  const source = Uint8Array.from([7, 8, 9]);
  const custody = buildCustody({...identity, bytes: source, maxCopyBytes: 6, maxCopies: 2}, g);
  c.check("custody:create", custody.k3, 1);
  if (custody.k3 !== 1) return c.done();
  source[0] = 99;
  const first = custody.copy(identity);
  const second = custody.copy(identity);
  c.check("custody:first", first.k3, 1);
  c.check("custody:second", second.k3, 1);
  c.check("custody:snapshot", custody.read(identity, first.token, 0).value === 7 ? 1 : -1, 1);
  c.check("custody:limit", custody.copy(identity).k3, -1);
  c.check("custody:stale", custody.copy({...identity, generation: 4}).k3, -1);
  c.check("custody:outstanding", custody.release(identity).k3, -1);
  c.check("custody:retire-first", custody.retire(identity, first.token).k3, 1);
  c.check("custody:retired-read", custody.read(identity, first.token, 0).k3, -1);
  c.check("custody:double-retire", custody.retire(identity, first.token).k3, -1);
  c.check("custody:retire-second", custody.retire(identity, second.token).k3, 1);
  c.check("custody:release", custody.release(identity).k3, 1);
  c.check("custody:after-release", custody.copy(identity).k3, -1);
  return c.done();
}

export function runBehaviouralClosure() {
  const modules = loadBehaviouralClosureModules();
  if (modules.k3 !== 1) return Object.freeze({k3: modules.k3, authorityReleased: false, reason: "MODULE_REFUSED"});
  try {
    const lifecycle = evaluateLifecycleClosure(modules);
    const widths = evaluateWidthClosure(modules);
    const trits = evaluateTritClosure(modules);
    const custody = evaluateCustodyClosure(modules);
    const k3 = modules.closure.closureFinishK3(lifecycle.covered, lifecycle.k3, widths.k3, trits.k3, custody.k3);
    return Object.freeze({k3, authorityReleased: false, lifecycle, widths, trits, custody});
  } catch {
    return Object.freeze({k3: 0, authorityReleased: false, reason: "VERIFICATION_FAILED"});
  }
}

const DEFAULT_ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..", "..", "..");
const wire = v => v === 0 ? -128 : v;

export async function runCrossRepositoryClosure(options = {}) {
  const slideRoot = options.slideRoot ?? join(DEFAULT_ROOT, "SLIDE");
  const lythRoot = options.lythRoot ?? join(DEFAULT_ROOT, "lyth-weaver");
  const modules = loadBehaviouralClosureModules();
  if (modules.k3 !== 1) return Object.freeze({k3: modules.k3, authorityReleased: false, reason: "MODULE_REFUSED"});
  let slide, slideWidth, slideBounds, lyth, lythPlanes, lythManifest;
  try {
    const load = (root, path) => import(pathToFileURL(join(root, path)).href);
    slide = await load(slideRoot, "src/k3-wire.mjs");
    slideWidth = await load(slideRoot, "src/int-width-boundary.mjs");
    slideBounds = await load(slideRoot, "src/linear-memory-bounds.mjs");
    lyth = await load(lythRoot, "tools/weaver-lab/k3.ts");
    lythPlanes = await load(lythRoot, "tools/weaver-lab/k3-vector.ts");
    lythManifest = await load(lythRoot, "tools/admission/manifests.ts");
  } catch {
    return Object.freeze({k3: 0, authorityReleased: false, reason: "REFERENCE_UNAVAILABLE"});
  }
  try {
    const g = modules.closure;
    const c = collector(g);
    const equal = (label, a, b) => c.check(label, a === b ? 1 : -1, 1);

    for (let byte = 0; byte < 256; byte++) {
      const expected = referenceTrit(byte);
      const s = slide.decodeK3Byte(byte);
      const l = lyth.decodeK3Byte(byte);
      equal("slide:trit:" + byte, s.ok === true, expected.canonical === 1);
      equal("lyth:trit:" + byte, l.outcome === "K3", expected.canonical === 1);
      if (expected.canonical === 1) {
        equal("slide:trit-value:" + byte, s.trit, wire(g.closureDecodeTritK3(byte)));
        equal("lyth:trit-value:" + byte, l.value, wire(g.closureDecodeTritK3(byte)));
      }
    }

    let int64ProfileDifferences = 0;
    const slideRange = (value, width) => {
      if (![8, 16, 32, 64].includes(width)) return 0;
      const half = 2n ** BigInt(width - 1);
      return BigInt(value) >= -half && BigInt(value) < half ? 1 : -1;
    };
    for (const value of WIDTH_VALUES) for (const source of WIDTHS) for (const destination of WIDTHS) {
      const actual = slideWidth.convertSlideInteger(value, "Int" + source, "Int" + destination);
      const decoded = actual.verdict === -128 ? 0 : actual.verdict;
      const local = g.closureWidthK3(value, source, destination, 1);
      if (source === 64 || destination === 64) {
        // SLIDE has a separate Int64 profile. Galerina's bounded carrier
        // withholds Int64; record and verify this difference explicitly.
        let expected = source === 64 ? -1 : slideRange(value, source);
        if (expected === 1) expected = slideRange(value, destination);
        c.check("slide:int64-profile:" + [value, source, destination].join(","), decoded, expected);
        c.check("closure:int64-profile:" + [value, source, destination].join(","),
          local, referenceWidth(value, source, destination, 1));
        equal("closure:int64-withheld:" + [value, source, destination].join(","), local === 1, false);
        if (decoded !== local) int64ProfileDifferences += 1;
        if (source === 64) {
          const wide = slideWidth.convertSlideInteger(BigInt(value), "Int64", "Int" + destination);
          c.check("slide:int64-bigint:" + [value, destination].join(","),
            wide.verdict === -128 ? 0 : wide.verdict, slideRange(value, destination));
        }
      } else {
        c.check("slide:width:" + [value, source, destination].join(","), decoded, local);
      }
    }

    // Each lifecycle row is composed with live external K3 implementations.
    // This checks transport and composition, not external adoption of M01-M20.
    const rows = [];
    for (let i = 0; i < LIFECYCLE_REFERENCE.length; i++) {
      const spec = LIFECYCLE_REFERENCE[i];
      const values = [...new Set(lifecycleVectors(i).map(args => modules.owner[spec.name](...args)))];
      let row = 1;
      for (const value of values) {
        for (const other of [-1, 0, 1]) {
          const expected = value === -1 || other === -1 ? -1 : value === 1 && other === 1 ? 1 : 0;
          const s = slide.k3FoldAdmission([value, other]);
          const packedA = lythPlanes.packK3ToBitplanes(Int8Array.from([wire(value)]));
          const packedB = lythPlanes.packK3ToBitplanes(Int8Array.from([wire(other)]));
          if (packedA.outcome !== "OK" || packedB.outcome !== "OK") {
            row = -1;
            c.check(spec.code + ":lyth-pack", -1, 1);
            continue;
          }
          const met = lythPlanes.k3BitplaneMeet(packedA.value, packedB.value);
          const unpacked = met.outcome === "OK" ? lythPlanes.unpackK3FromBitplanes(met.value) : {outcome: "REFUSED"};
          const l = unpacked.outcome === "OK" ? unpacked.value[0] : 2;
          const a = c.check(spec.code + ":slide", s, expected);
          const b = c.check(spec.code + ":lyth", l === -128 ? 0 : l, expected);
          row = g.closureCombineK3(row, g.closureCombineK3(a, b));
        }
      }
      rows.push(Object.freeze({code: spec.code, k3: row, scope: "K3 composition only"}));
    }

    const encoded = lythManifest.encodeWorkloadResourceCeiling({
      resources: [{resourceKind: "bytes", ceiling: 65536}],
    });
    if (encoded.outcome !== "OK") throw new Error("Lyth ceiling encoding failed");
    const decoded = lythManifest.decodeWorkloadResourceCeiling(encoded.bytes);
    if (decoded.outcome !== "OK") throw new Error("Lyth ceiling decoding failed");
    const ceiling = decoded.value.resources.find(r => r.resourceKind === "bytes").ceiling;
    equal("lyth:ceiling", ceiling, 65536);
    for (const used of [0, 1, 32768, 65535, 65536]) for (const size of [1, 2, 32768, 65536]) {
      const expected = BigInt(used) + BigInt(size) <= BigInt(ceiling) ? 1 : -1;
      const s = slideBounds.checkLinearCopy({
        indexType: "i32", destination: BigInt(used), source: 0n,
        length: BigInt(size), memoryBytes: BigInt(ceiling),
      });
      const local = g.closureCopyAdmitK3(1, 1, size, used, ceiling, 0, 1);
      c.check("slide:copy:" + used + ":" + size, s.verdict, expected);
      c.check("closure:copy:" + used + ":" + size, local, expected);
      const retained = modules.owner.k3LifeM08Retention(used + size, 1, ceiling, 1, 1);
      c.check("retention:" + used + ":" + size, retained, expected);
    }
    const r = c.done();
    return Object.freeze({
      ...r, authorityReleased: false, rows: Object.freeze(rows),
      fullLifecycleParity: 0,
      int64ProfileDifferences,
    });
  } catch {
    return Object.freeze({k3: -1, authorityReleased: false, reason: "REFERENCE_CHECK_FAILED"});
  }
}
