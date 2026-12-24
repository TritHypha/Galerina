import { Worker, isMainThread } from 'node:worker_threads';
import { runPassiveSession } from './passive-supervisor.mjs';

// The owning host selects the worker and supplies its input. A result is only
// returned after the worker exits. This controls resources, not execution authority.
export async function runPassiveWorker(kind, entry, data, transferList = []) {
  if (!isMainThread || !(entry instanceof URL) || entry.protocol !== 'file:')
    throw Error('passive worker entry refused');
  if (!Array.isArray(transferList) || transferList.some(item => !(item instanceof ArrayBuffer)) ||
      new Set(transferList).size !== transferList.length) throw Error('passive worker transfer refused');
  return runPassiveSession(kind, signal => new Promise((resolve, reject) => {
    if (signal.aborted) return reject(Error('passive worker cancelled'));
    const worker = new Worker(entry, { workerData: data, transferList });
    let received = false, result, failure, stopping = false;
    function stop(error) {
      if (error && !failure) failure = error;
      if (stopping) return;
      stopping = true;
      // The exit event owns completion even if terminate rejects.
      void worker.terminate().catch(error => { failure ??= error; });
    }
    const cancel = () => stop(Error('passive worker cancelled'));
    signal.addEventListener('abort', cancel, { once: true });
    worker.on('message', value => {
      if (received) return stop(Error('duplicate worker result'));
      received = true;
      result = value;
      stop();
    });
    worker.once('error', error => stop(error));
    worker.once('exit', code => {
      signal.removeEventListener('abort', cancel);
      if (failure || signal.aborted || !received) return reject(failure ?? Error(`worker exited ${code} without a result`));
      resolve(result);
    });
  }));
}
