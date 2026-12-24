import { parentPort, workerData } from 'node:worker_threads';

try {
  if (!parentPort || !workerData || typeof workerData.compilerUrl !== 'string' ||
      typeof workerData.source !== 'string' || typeof workerData.file !== 'string' ||
      typeof workerData.flowName !== 'string' || !(workerData.args instanceof Map))
    throw Error('governed worker input refused');
  const expectedCompiler = new URL('../../../../packages-ts/galerina-core-compiler/dist/runtime.js', import.meta.url).href;
  if (workerData.compilerUrl !== expectedCompiler) throw Error('governed compiler identity refused');
  const compiler = await import(expectedCompiler);
  if (typeof compiler.runCore !== 'function') throw Error('governed runtime unavailable');
  const output = [];
  const result = await compiler.runCore(workerData.source, workerData.file, workerData.flowName,
    workerData.args, { mode: 'dev', outputSink: line => output.push(String(line)) });
  const diagnostics = (Array.isArray(result.diagnostics) ? result.diagnostics : []).map(item => ({
    code: String(item?.code ?? ''), severity: String(item?.severity ?? ''), message: String(item?.message ?? ''),
  }));
  const governanceDiagnostics = (Array.isArray(result.governanceDiagnostics) ? result.governanceDiagnostics : []).map(item => ({
    code: String(item?.code ?? ''), severity: String(item?.severity ?? ''), message: String(item?.message ?? ''),
  }));
  const execution = result.execution === undefined ? undefined : {
    executionTier: String(result.execution.executionTier ?? 'tree'),
    effectsObserved: Array.isArray(result.execution.audit?.effectsObserved)
      ? result.execution.audit.effectsObserved.map(String)
      : Array.isArray(result.execution.effectsObserved) ? result.execution.effectsObserved.map(String) : [],
  };
  parentPort.postMessage({
    ok: result.ok === true,
    ...(result.value === undefined ? {} : { value: result.value }),
    diagnostics,
    governanceDiagnostics,
    ...(execution === undefined ? {} : { execution }),
    output,
  });
} catch (error) {
  parentPort?.postMessage({ ok: false, kind: 'execution', message: error instanceof Error ? error.message : 'governed execution failed' });
}
