import { runPassiveWorker } from './passive-worker.mjs';

const runner = new URL('./passive-runtime-runner.mjs', import.meta.url);

// Public compiler execution is performed in a terminable worker owned by the
// main-thread passive supervisor. The worker receives only a structured input
// snapshot and returns its result after exiting.
export async function runPassiveRuntime(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      typeof input.runtimeModuleUrl !== 'string' || !input.runtimeModuleUrl.startsWith('file:') ||
      typeof input.source !== 'string' || typeof input.file !== 'string' ||
      typeof input.flowName !== 'string' || !(input.args instanceof Map) ||
      !input.options || typeof input.options !== 'object' || Array.isArray(input.options))
    throw Error('passive runtime input refused');
  return runPassiveWorker('cpu', runner, input);
}
