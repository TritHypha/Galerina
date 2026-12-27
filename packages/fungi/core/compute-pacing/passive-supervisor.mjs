// Core host adapter. Only the fixed read-only provider supplies observations.
// Use in the main thread. Workers must request slices from their owning host.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { availableParallelism } from 'node:os';
import { isMainThread } from 'node:worker_threads';
import { createSupervisorProvider } from '../generic-hardware-evidence/host/supervisor-provider.mjs';
import { startLiveHardwareEvidenceService } from '../generic-hardware-evidence/host/index.mjs';

const pin = 'b6c472ae9d84032a6aa393fb8dc80929bf4aec3bc5351641397d3d5bd384afc2';
const bytes = readFileSync(new URL('./passive_dispatch_budget.wasm', import.meta.url));
if (createHash('sha256').update(bytes).digest('hex') !== pin) throw Error('passive policy pin');
const module = new WebAssembly.Module(bytes);
if (WebAssembly.Module.imports(module).length) throw Error('passive policy imports');
const policy = new WebAssembly.Instance(module).exports;
const sessionPollMs = 250, sessionLeaseMs = 750;
if (typeof policy.validatePassiveSessionCadenceK3 !== 'function' ||
    policy.validatePassiveSessionCadenceK3(sessionPollMs, sessionLeaseMs) !== 1)
  throw Error('passive session cadence policy');
let idle, stopping, activeCpu = 0, activeGpu = 0, closed = false;
const providers = new Map(), readings = new Map();
const scopeStates = new Map();
const running = new Map();
const transitions = [];
let health = 'UNKNOWN';

function setHealth(next) {
  if (next === health) return;
  health = next;
  transitions.push(Object.freeze({ state: next, monotonicMs: Math.floor(performance.now()) }));
  if (transitions.length > 64) transitions.shift();
}

function setScopeHealth(kind, next) {
  scopeStates.set(kind, next);
  const states = [...scopeStates.values()];
  setHealth(states.includes('DENIED') ? 'DENIED' : states.includes('UNKNOWN') ? 'UNKNOWN' : 'READY');
}

// Read-only operational view. Repeated samples do not flood the event history.
export function passiveStatus() {
  return Object.freeze({ health, activeCpu, activeGpu, closed, scopes: Object.freeze(Object.fromEntries(scopeStates)),
    transitions: Object.freeze([...transitions]) });
}

function scheduleIdleClose() {
  clearTimeout(idle);
  if (closed) return;
  idle = setTimeout(() => {
    if (running.size || readings.size || !providers.size) return;
    const old = [...providers.values()];
    providers.clear();
    scopeStates.clear();
    setHealth('UNKNOWN');
    stopping = Promise.all(old.map(p => p.close())).catch(() => { setHealth('UNKNOWN'); })
      .finally(() => { stopping = undefined; });
  }, 1000);
  idle.unref();
}

async function observe(kind) {
  if (closed || !isMainThread) return { verdict: 0, age: -1 };
  if (stopping) await stopping;
  if (closed) return { verdict: 0, age: -1 };
  clearTimeout(idle);
  if (!readings.has(kind)) {
    if (!providers.has(kind)) {
      // Always use hardware-independent evidence. Missing delegation withholds
      // execution; there is no fallback to the legacy sensor plugin.
      providers.set(kind, createSupervisorProvider(() => startLiveHardwareEvidenceService(), kind));
    }
    const reading = providers.get(kind).read().then(sample => ({
      verdict: sample.ok === true ? sample.verdict : 0,
      load: Number.isSafeInteger(sample.cpu?.utilPct) ? sample.cpu.utilPct : -1,
      age: Number.isFinite(sample.at) ? Math.ceil(performance.now() - sample.at) : -1,
      at: sample.at,
    }), () => ({ verdict: 0, age: -1 })).finally(() => { readings.delete(kind); });
    readings.set(kind, reading);
  }
  const sample = await readings.get(kind);
  if (closed) return { verdict: 0, age: -1 };
  scheduleIdleClose();
  const age = Number.isFinite(sample.at) ? Math.ceil(performance.now() - sample.at) : -1;
  setScopeHealth(kind, age < 0 || age > 1000 || sample.load < 0 || sample.load > 100 ? 'UNKNOWN'
    : sample.verdict === -1 || sample.load > 50 ? 'DENIED'
    : sample.verdict === 1 ? 'READY' : 'UNKNOWN');
  return { verdict: sample.verdict, age, load: sample.load };
}

function decision(sample, cpu, gpu, ms) {
  return policy.admitPassiveDispatchBudgetK3(sample.verdict, sample.age,
    availableParallelism(), sample.load, activeCpu, cpu, activeGpu, gpu, ms);
}

// A cooperative slice retains its reservation until the operation settles.
// The operation must honour the signal and use bounded work units. JS cannot
// preempt a blocked event loop or a native call that ignores cancellation.
export async function runPassiveSlice(kind, operation) {
  if (!isMainThread || closed || typeof operation !== 'function') throw Error('passive dispatch unavailable');
  if (kind !== 'cpu' && kind !== 'gpu') throw Error('unknown work kind');
  const cpu = 1, gpu = Number(kind === 'gpu'), ms = gpu ? 20 : 100;
  const sample = await observe(kind);
  if (closed || decision(sample, cpu, gpu, ms) !== 1) throw Error('passive dispatch withheld');
  activeCpu += cpu;
  activeGpu += gpu;
  const controller = new AbortController();
  let finished;
  const completion = new Promise(resolve => { finished = resolve; });
  running.set(controller, completion);
  const start = performance.now();
  const timer = setTimeout(() => controller.abort(), ms);
  function check(sample) {
    return policy.admitPassiveDispatchBudgetK3(sample.verdict, sample.age,
      availableParallelism(), sample.load, activeCpu - cpu, cpu, activeGpu - gpu, gpu, ms) === 1;
  }
  try {
    const result = await operation(controller.signal);
    clearTimeout(timer);
    if (controller.signal.aborted || performance.now() - start > ms) throw Error('passive slice exceeded');
    const end = await observe(kind);
    if (controller.signal.aborted || closed || !check(end))
      throw Error('passive completion withheld');
    return result;
  } finally {
    clearTimeout(timer);
    running.delete(controller);
    activeCpu -= cpu;
    activeGpu -= gpu;
    finished();
    scheduleIdleClose();
  }
}

// A renewable, continuously monitored session for cancellable host operations
// whose lifetime exceeds one compute slice (for example, a child process).
// The 750 ms K3 lease must renew from fresh evidence every 250 ms;
// stale/UNKNOWN/DENY aborts
// the operation. The caller must honor AbortSignal and settle only after its
// worker or process has actually exited. This cannot preempt synchronous JS or
// an uncooperative native call; reservations stay held until settlement.
export async function runPassiveSession(kind, operation) {
  if (!isMainThread || closed || typeof operation !== 'function') throw Error('passive session unavailable');
  if (kind !== 'cpu' && kind !== 'gpu') throw Error('unknown work kind');
  const cpu = 1, gpu = Number(kind === 'gpu'), workSliceMs = gpu ? 20 : 100;
  const initial = await observe(kind);
  if (closed || decision(initial, cpu, gpu, workSliceMs) !== 1) throw Error('passive session withheld');
  activeCpu += cpu;
  activeGpu += gpu;
  const controller = new AbortController();
  let finished, leaseTimer, pollTimer, poll, finishing = false;
  const completion = new Promise(resolve => { finished = resolve; });
  running.set(controller, completion);
  const check = sample => policy.admitPassiveDispatchBudgetK3(sample.verdict, sample.age,
    availableParallelism(), sample.load, activeCpu - cpu, cpu, activeGpu - gpu, gpu, workSliceMs) === 1;
  const renew = () => {
    clearTimeout(leaseTimer);
    leaseTimer = setTimeout(() => controller.abort(), sessionLeaseMs);
  };
  function schedulePoll() {
    if (finishing || controller.signal.aborted) return;
    pollTimer = setTimeout(() => {
      poll = observe(kind).then(sample => {
        if (check(sample)) renew();
        else controller.abort();
      }, () => controller.abort()).finally(() => {
        poll = undefined;
        schedulePoll();
      });
    }, sessionPollMs);
  }
  renew();
  schedulePoll();
  try {
    const result = await operation(controller.signal);
    finishing = true;
    clearTimeout(pollTimer);
    if (poll) await poll;
    clearTimeout(leaseTimer);
    if (controller.signal.aborted) throw Error('passive session cancelled');
    const end = await observe(kind);
    if (closed || !check(end)) throw Error('passive session completion withheld');
    return result;
  } finally {
    finishing = true;
    clearTimeout(pollTimer);
    if (poll) await poll;
    clearTimeout(leaseTimer);
    running.delete(controller);
    activeCpu -= cpu;
    activeGpu -= gpu;
    finished();
    scheduleIdleClose();
  }
}

let shutdown;
export function closePassiveSupervisor() {
  if (shutdown) return shutdown;
  closed = true;
  scopeStates.clear();
  setHealth('CLOSED');
  clearTimeout(idle);
  for (const controller of running.keys()) controller.abort();
  shutdown = (async () => {
    let timer;
    const settled = await Promise.race([
      Promise.all([...running.values()]).then(() => true),
      new Promise(resolve => { timer = setTimeout(() => resolve(false), 1500); }),
    ]);
    clearTimeout(timer);
    await Promise.all([...readings.values()]);
    if (stopping) await stopping;
    const old = [...providers.values()];
    providers.clear();
    await Promise.all(old.map(p => p.close()));
    if (!settled) throw Error('passive worker termination unconfirmed');
  })();
  return shutdown;
}
