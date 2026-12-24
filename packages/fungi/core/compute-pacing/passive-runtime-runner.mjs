import { parentPort, workerData } from 'node:worker_threads';

try {
  if (!parentPort || !workerData || typeof workerData.runtimeModuleUrl !== 'string' ||
      !workerData.runtimeModuleUrl.startsWith('file:') || typeof workerData.source !== 'string' ||
      typeof workerData.file !== 'string' || typeof workerData.flowName !== 'string' ||
      !(workerData.args instanceof Map) || !workerData.options || typeof workerData.options !== 'object')
    throw Error('passive runtime worker input refused');
  const runtime = await import(workerData.runtimeModuleUrl);
  if (typeof runtime.runCore !== 'function') throw Error('internal runtime entry unavailable');
  const result = await runtime.runCore(
    workerData.source,
    workerData.file,
    workerData.flowName,
    workerData.args,
    workerData.options,
  );
  parentPort.postMessage({ kind: 'runtime-result', result });
} catch (error) {
  parentPort?.postMessage({
    kind: 'runtime-failure',
    message: error instanceof Error ? error.message : 'runtime worker failed',
  });
}
