import { runPassiveWorker } from './passive-worker.mjs';

const runner = new URL('./passive-governed-runner.mjs', import.meta.url);
const compilerUrl = new URL('../../../../packages-ts/galerina-core-compiler/dist/runtime.js', import.meta.url).href;

// Governed interpreter work is isolated so the owning host can renew the K3
// lease and terminate computation when fresh passive evidence is unavailable.
export async function runPassiveGovernedFlow(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      typeof input.source !== 'string' || typeof input.file !== 'string' ||
      typeof input.flowName !== 'string' || !(input.args instanceof Map))
    throw Error('passive governed input refused');
  const result = await runPassiveWorker('cpu', runner, {
    compilerUrl,
    source: input.source,
    file: input.file,
    flowName: input.flowName,
    args: input.args,
  });
  if (!result || typeof result !== 'object' || typeof result.ok !== 'boolean' ||
      !Array.isArray(result.diagnostics) || !Array.isArray(result.governanceDiagnostics) ||
      !Array.isArray(result.output) || !result.output.every(line => typeof line === 'string'))
    throw Error('passive governed worker result refused');
  if (result.ok === true && (!result.value || typeof result.value !== 'object' ||
      typeof result.value.__tag !== 'string')) throw Error('passive governed value refused');
  if (result.execution !== undefined && (!result.execution || typeof result.execution !== 'object' ||
      !Array.isArray(result.execution.effectsObserved) ||
      !result.execution.effectsObserved.every(effect => typeof effect === 'string')))
    throw Error('passive governed execution record refused');
  return result;
}
