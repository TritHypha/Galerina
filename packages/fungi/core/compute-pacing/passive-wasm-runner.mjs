import { parentPort, workerData } from 'node:worker_threads';

function splitGenericArgs(type) {
  const inner = type.slice(type.indexOf('<') + 1, type.lastIndexOf('>'));
  const parts = [];
  let depth = 0, current = '';
  for (const char of inner) {
    if (char === '<') depth++;
    else if (char === '>') depth--;
    if (char === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }
  if (current.trim() !== '') parts.push(current.trim());
  return parts;
}

function formatResult(raw, declaredType, host) {
  if (typeof raw === 'bigint') {
    const type = String(declaredType).trim();
    return (type === 'UInt64' ? BigInt.asUintN(64, raw) : raw).toString();
  }
  if (typeof raw !== 'number') return raw;
  const type = String(declaredType).trim();
  if (type === 'String') {
    const value = host.readString(raw);
    return value === undefined ? raw : `"${value}"`;
  }
  if (type.startsWith('Result<')) {
    const result = host.readResult(raw);
    if (result === undefined) return raw;
    const [okType = '', errorType = ''] = splitGenericArgs(type);
    return `${result.tag === 'ok' ? 'Ok' : 'Err'}(${formatResult(result.value, result.tag === 'ok' ? okType : errorType, host)})`;
  }
  if (type.startsWith('Option<')) {
    if (raw === -1) return 'None';
    return `Some(${formatResult(raw, splitGenericArgs(type)[0] ?? '', host)})`;
  }
  if (type.startsWith('Array<') || type.startsWith('List<')) {
    const values = host.readArray(raw);
    if (values === undefined) return raw;
    const elementType = splitGenericArgs(type)[0] ?? '';
    return `[${values.map(value => formatResult(value, elementType, host)).join(', ')}]`;
  }
  if (type === '') {
    const values = host.readArray(raw);
    if (values !== undefined) return `[${values.map(value => formatResult(value, '', host)).join(', ')}]`;
    const value = raw > 0 ? host.readString(raw) : undefined;
    if (value !== undefined) return `"${value}"`;
  }
  return raw;
}

try {
  if (!parentPort || !workerData ||
      !(workerData.wasm instanceof Uint8Array) || typeof workerData.flowName !== 'string' ||
      !Array.isArray(workerData.args) || !Array.isArray(workerData.seedStrings) ||
      typeof workerData.declaredReturn !== 'string') throw Error('worker input shape refused');
  const runtimeUrl = new URL('../../../../packages-ts/galerina-core-runtime-wasm/dist/worker-internal.js', import.meta.url).href;
  const runtime = await import(runtimeUrl);
  if (typeof runtime.createHostRuntime !== 'function') throw Error('host runtime unavailable');
  const host = runtime.createHostRuntime();
  for (const entry of workerData.seedStrings) {
    if (!entry || !Number.isSafeInteger(entry.handle) || typeof entry.value !== 'string')
      throw Error('string seed refused');
    host.seedString(entry.handle, entry.value);
  }
  const instantiated = await WebAssembly.instantiate(workerData.wasm, host.imports);
  const memory = instantiated.instance.exports.memory;
  if (memory instanceof WebAssembly.Memory) host.bindMemory(memory);
  const fn = instantiated.instance.exports[workerData.flowName];
  const exports = Object.keys(instantiated.instance.exports).filter(name => name !== 'memory');
  if (typeof fn !== 'function') {
    parentPort.postMessage({ ok: false, kind: 'missing', exports });
  } else if (!Number.isSafeInteger(fn.length) || workerData.args.length !== fn.length) {
    parentPort.postMessage({ ok: false, kind: 'arity', expected: fn.length, exports });
  } else {
    const raw = fn(...workerData.args);
    parentPort.postMessage({ ok: true, raw, display: formatResult(raw, workerData.declaredReturn, host) });
  }
} catch (error) {
  parentPort?.postMessage({ ok: false, kind: 'execution', message: error instanceof Error ? error.message : 'WASM invocation failed' });
}
