import { parentPort, workerData } from 'node:worker_threads';
if (workerData.wait) {
  for (;;) { /* terminated by the owning host */ }
} else {
  setTimeout(() => parentPort.postMessage(workerData.value), workerData.waitMs ?? 0);
}
