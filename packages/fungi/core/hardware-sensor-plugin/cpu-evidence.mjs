import { createConnection } from 'node:net';
import { randomBytes, verify } from 'node:crypto';

// Release-managed, device-specific public keys. No key is enrolled yet.
// Enrollment requires independent provider and device qualification.
const anchors = Object.freeze({});
const profileModel = 'intel-core-i9-9900k';
const pipe = '\\\\.\\pipe\\GalerinaThermalEvidence-v1';

function canonicalBase64(value, limit) {
  if (typeof value !== 'string' || value.length > limit || !/^[A-Za-z0-9+/]+={0,2}$/.test(value))
    throw Error('invalid evidence encoding');
  const bytes = Buffer.from(value, 'base64');
  if (bytes.toString('base64') !== value) throw Error('noncanonical evidence');
  return bytes;
}

// Verification is also exercised with ephemeral test keys. Production always
// supplies the fixed release anchors through readCpuEvidence below.
export function verifyCpuEvidence(frame, nonce, trusted) {
  if (typeof frame !== 'string' || frame.length > 4096 || !/^[0-9a-f]{64}$/.test(nonce))
    throw Error('invalid evidence frame');
  const parts = frame.split('.');
  if (parts.length !== 2) throw Error('invalid evidence frame');
  const body = canonicalBase64(parts[0], 3072), signature = canonicalBase64(parts[1], 96);
  if (signature.length !== 64) throw Error('invalid evidence signature');
  const fields = JSON.parse(body.toString('utf8'));
  if (!Array.isArray(fields) || fields.length !== 10 || JSON.stringify(fields) !== body.toString('utf8'))
    throw Error('invalid evidence fields');
  const [version, keyId, device, model, challenge, temp, power, clock, throttle, age] = fields;
  if (version !== 'galerina-cpu-v1' || typeof keyId !== 'string' || !Object.hasOwn(trusted, keyId))
    throw Error('unknown evidence issuer');
  const anchor = trusted[keyId];
  if (!verify(null, body, anchor.publicKey, signature) || device !== anchor.device ||
      model !== anchor.model || challenge !== nonce) throw Error('evidence identity or challenge');
  if (![temp, power, clock, throttle, age].every(Number.isSafeInteger) || temp < 0 || temp > 120 ||
      power < 0 || power > 500 || clock < 1 || clock > 10000 || ![0, 1].includes(throttle) ||
      age < 0 || age > 1000) throw Error('invalid evidence measurement');
  return [temp, power, clock, throttle, age];
}

// No endpoint or trust material is supplied by callers. One fresh challenge
// is issued per read. Missing enrollment or any transport failure is UNKNOWN.
export async function readCpuEvidence() {
  if (process.platform !== 'win32' || Object.keys(anchors).length === 0) return undefined;
  if (!Object.values(anchors).every(anchor => anchor.model === profileModel)) return undefined;
  const nonce = randomBytes(32).toString('hex');
  return new Promise(resolve => {
    const socket = createConnection(pipe);
    let bytes = Buffer.alloc(0), done = false;
    const finish = value => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      socket.destroy();
      resolve(value);
    };
    const timer = setTimeout(() => finish(undefined), 500);
    socket.once('connect', () => socket.write(nonce + '\n'));
    socket.on('error', () => finish(undefined));
    socket.on('end', () => finish(undefined));
    socket.on('data', chunk => {
      if (bytes.length + chunk.length > 4097) return finish(undefined);
      bytes = Buffer.concat([bytes, chunk]);
      const end = bytes.indexOf(10);
      if (end < 0) return;
      if (end !== bytes.length - 1) return finish(undefined);
      try { finish(verifyCpuEvidence(bytes.subarray(0, end).toString('ascii'), nonce, anchors)); }
      catch { finish(undefined); }
    });
  });
}
