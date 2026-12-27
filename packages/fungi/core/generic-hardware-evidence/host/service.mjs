// Automatic passive sensor service. Sensor private keys exist only in memory.
import { randomBytes } from "node:crypto";
import { generateSensorKey, signHardwareEvidence } from "./certificates.mjs";
import { loadPolicy } from "./policy.mjs";

const kindCode = kind => kind === "cpu" ? 1 : kind === "gpu" ? 2 : 0;

export function evaluateReading(r, trust, extraAgeMs = 0) {
  const p = loadPolicy();
  const age = r.ageMs + extraAgeMs;
  const values = [r.tempC, r.limitC, r.powerW, r.ratedW, r.clockMHz, r.utilPct, r.throttle, age];
  if (trust === -1) return -1;
  if (!values.every(v => Number.isSafeInteger(v) && v >= -128 && v <= 2147483647)) return 0;
  return p.genericDeviceAdmissionK3(kindCode(r.kind), trust, r.tempC, r.limitC, r.powerW,
    r.ratedW, r.clockMHz, r.utilPct, r.throttle, age);
}

// Injectable composition for the fixed production wrapper and isolated tests.
// The public production entry point does not accept caller-provided trust.
export function createSensorService({ hardware, authority, issuer, now = () => Date.now(),
  monotonic = () => performance.now(), timeoutMs = 1000, onClose }) {
  const devices = [...hardware.devices];
  if (devices.length > 128 || new Set(devices.map(d => d.id)).size !== devices.length) {
    throw new Error("invalid hardware inventory");
  }
  const keys = new Map();
  const holds = new Map();
  let closed = false, busy = false;

  function retire(id) {
    const old = keys.get(id);
    keys.delete(id);
    if (old?.certificate && issuer) issuer.revoke(old.certificate.body.serial);
  }
  function enroll(device) {
    retire(device.id);
    const pair = generateSensorKey();
    let certificate;
    let reason;
    if (issuer) {
      try { certificate = issuer.issue(pair.publicKey, device); }
      catch (e) { reason = String(e?.message || e); }
    } else {
      reason = "no delegated certificate issuer is available";
    }
    const entry = { pair, certificate, reason };
    keys.set(device.id, entry);
    return entry;
  }
  const asynchronous = issuer?.asynchronous === true;
  async function enrollAsync(device) {
    retire(device.id);
    const pair = generateSensorKey();
    let certificate;
    let reason;
    try { certificate = await issuer.issue(pair.publicKey, device); }
    catch (e) { reason = String(e?.message || e); }
    if (closed) throw new Error("sensor service is closed");
    const entry = { pair, certificate, reason };
    keys.set(device.id, entry);
    return entry;
  }
  for (const d of devices) {
    if (asynchronous) {
      keys.set(d.id, { certificate: undefined, reason: "certificate has not been requested" });
    } else enroll(d);
  }

  async function sample(device) {
    const start = monotonic();
    let entry = keys.get(device.id);
    if (!entry) throw new Error("sensor service is closed");
    if (issuer && !asynchronous && (!entry.certificate || now() >= entry.certificate.body.notAfter ||
        authority.verifyCertificate(entry.certificate, { deviceId: device.id, kind: device.kind }) !== 1)) {
      // A locally revoked certificate must not be silently replaced by a new
      // certificate. Renewal is allowed only after normal expiry or when the
      // device never received a certificate.
      if (!entry.certificate || authority.canRenew(entry.certificate)) entry = enroll(device);
    }
    const nonce = randomBytes(32).toString("hex");
    let timer;
    let raw;
    try {
      raw = await Promise.race([
        Promise.resolve().then(() => hardware.read(device.id)),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("sensor read timed out")), timeoutMs); }),
      ]);
    } finally { clearTimeout(timer); }
    if (closed) throw new Error("sensor service is closed");
    if (!raw || raw.deviceId !== device.id || raw.kind !== device.kind ||
        raw.vendor !== device.vendor || raw.model !== device.model || raw.arch !== device.arch) {
      return { deviceId: device.id, kind: device.kind, verdict: -1, reason: "sensor device changed" };
    }
    if (!entry.certificate) {
      return { deviceId: device.id, kind: device.kind, verdict: 0,
        observedVerdict: evaluateReading(raw, 1, Math.ceil(monotonic() - start)),
        reason: entry.reason, reading: Object.freeze({ ...raw }) };
    }
    const envelope = signHardwareEvidence(raw, nonce, entry.pair.privateKey, entry.certificate);
    const expected = { deviceId: device.id, kind: device.kind, nonce };
    const verified = authority.verifyEvidence(envelope, expected);
    if (verified.verdict !== 1) return { deviceId: device.id, kind: device.kind, verdict: verified.verdict, reason: verified.reason };
    const elapsed = Math.ceil(monotonic() - start);
    if (!Number.isSafeInteger(elapsed) || elapsed < 0) throw new Error("invalid monotonic clock");
    return { deviceId: device.id, kind: device.kind,
      verdict: evaluateReading(verified.reading, 1, elapsed),
      reading: verified.reading, start, envelope, expected };
  }

  return Object.freeze({
    devices: Object.freeze(devices),
    errors: hardware.errors ?? Object.freeze([]),
    async read(scope = "cpu") {
      if (!["cpu", "gpu", "combined"].includes(scope)) throw new Error("unknown hardware scope");
      if (closed || busy) return Object.freeze({ verdict: 0, reason: "sensor service closed or busy", devices: [] });
      busy = true;
      try {
        const selected = devices.filter(d => scope === "combined" || d.kind === scope);
        if (!selected.length || (scope === "combined" &&
            (!selected.some(d => d.kind === "cpu") || !selected.some(d => d.kind === "gpu")))) {
          return Object.freeze({ verdict: 0, reason: "required hardware was not discovered", devices: [] });
        }
        // Obtain remote certificates before reading any sensor so that
        // protected-storage latency does not age the sensor evidence.
        if (asynchronous) {
          for (const d of selected) {
            const entry = keys.get(d.id);
            if (!entry) throw new Error("sensor service is closed");
            if (!entry.certificate || now() >= entry.certificate.body.notAfter ||
                authority.verifyCertificate(entry.certificate, { deviceId: d.id, kind: d.kind }) !== 1) {
              if (!entry.certificate || authority.canRenew(entry.certificate)) await enrollAsync(d);
            }
          }
        }
        const results = [];
        for (const d of selected) {
          try { results.push(await sample(d)); }
          catch (e) {
            results.push({ deviceId: d.id, kind: d.kind, verdict: 0, reason: String(e?.message || e) });
            if (e?.message === "sensor read timed out") {
              // Stop using a provider that may still return a late sample.
              close();
            }
          }
          if (closed) break;
        }
        const p = loadPolicy();
        let verdict = closed || results.length !== selected.length ? 0 : 1;
        const output = [];
        for (const result of results) {
          let v = result.verdict;
          // Recheck every earlier sample after all devices have been read.
          if (result.envelope) {
            const again = authority.verifyEvidence(result.envelope, result.expected);
            const elapsed = Math.ceil(monotonic() - result.start);
            v = p.genericCombineK3(v, again.verdict === 1
              ? evaluateReading(again.reading, 1, elapsed) : again.verdict);
          }
          const prior = holds.get(result.deviceId) ?? 0;
          const temp = result.reading?.tempC;
          const safeTemp = Number.isSafeInteger(temp) && temp >= -128 && temp <= 2147483647 ? temp : -128;
          const hold = p.genericHoldK3(kindCode(result.kind), prior, v, safeTemp);
          holds.set(result.deviceId, hold);
          if (hold !== 0 && v === 1) v = 0;
          verdict = p.genericCombineK3(verdict, v);
          const item = { deviceId: result.deviceId, kind: result.kind, verdict: v, hold };
          if (result.reason) item.reason = result.reason;
          if (result.reading) item.reading = result.reading;
          if (result.observedVerdict !== undefined) item.observedVerdict = result.observedVerdict;
          output.push(Object.freeze(item));
        }
        if (closed && verdict === 1) verdict = 0;
        return Object.freeze({ verdict, devices: Object.freeze(output) });
      } catch (e) {
        return Object.freeze({ verdict: 0, reason: String(e?.message || e), devices: [] });
      } finally { busy = false; }
    },
    close,
  });

  function close() {
    if (closed) return;
    closed = true;
    try { for (const id of [...keys.keys()]) retire(id); }
    finally { onClose?.(); }
  }
}
