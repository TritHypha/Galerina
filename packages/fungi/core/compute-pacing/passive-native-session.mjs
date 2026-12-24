import { runPassiveSlice } from './passive-supervisor.mjs';

// Own the lifetime of a single sequential native worker. The factory stays
// private to the adapter and is invoked only after admission. Closing the
// worker must wait for its process to exit before the slice can be released.
export function passiveNativeSession(openWorker) {
  let worker, busy = false, closed = false;
  async function close() {
    closed = true;
    if (worker) await worker.close();
  }
  async function call(input, max) {
    if (busy || closed) throw Error('passive worker unavailable');
    busy = true;
    let result, stopping;
    try {
      return await runPassiveSlice('cpu', async signal => {
        if (signal.aborted || closed) throw Error('passive worker cancelled');
        worker ??= openWorker();
        const cancel = () => { closed = true; stopping = worker.close(); };
        signal.addEventListener('abort', cancel, { once: true });
        try {
          result = await worker.call(input, max);
          if (signal.aborted || closed) throw Error('passive worker cancelled');
          return result;
        } finally {
          signal.removeEventListener('abort', cancel);
          if (stopping) await stopping;
        }
      });
    } catch (error) {
      result?.data?.fill(0);
      await close();
      throw error;
    } finally { busy = false; }
  }
  return Object.freeze({ call, close });
}
