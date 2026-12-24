import { runPassiveWorker } from './passive-worker.mjs';

const runner = new URL('./passive-wasm-runner.mjs', import.meta.url);
const compilerUrl = new URL('../../../../packages-ts/galerina-core-compiler/dist/index.js', import.meta.url).href;

// Move a pure raw-WASM invocation off the main thread so the owning supervisor
// can renew evidence and terminate the worker when a lease becomes unsafe.
export async function runPassiveWasmInvoke(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      !(input.wasm instanceof Uint8Array) || typeof input.flowName !== 'string' ||
      !Array.isArray(input.args) || !Array.isArray(input.seedStrings) ||
      typeof input.declaredReturn !== 'string') throw Error('passive WASM invocation input refused');
  const bytes = Uint8Array.from(input.wasm);
  const result = await runPassiveWorker('cpu', runner, {
    compilerUrl,
    wasm: bytes,
    flowName: input.flowName,
    args: input.args,
    seedStrings: input.seedStrings,
    declaredReturn: input.declaredReturn,
  }, [bytes.buffer]);
  if (!result || typeof result !== 'object' || typeof result.ok !== 'boolean')
    throw Error('passive WASM worker result refused');
  if (result.ok === true &&
      (!['number', 'bigint'].includes(typeof result.raw) || !['number', 'string', 'bigint'].includes(typeof result.display)))
    throw Error('passive WASM worker value refused');
  if (result.ok === false && !['missing', 'arity', 'execution'].includes(result.kind))
    throw Error('passive WASM worker refusal refused');
  if ((result.kind === 'missing' || result.kind === 'arity') &&
      (!Array.isArray(result.exports) || !result.exports.every(name => typeof name === 'string')))
    throw Error('passive WASM export list refused');
  if (result.kind === 'arity' && (!Number.isSafeInteger(result.expected) || result.expected < 0))
    throw Error('passive WASM arity refused');
  return result;
}
