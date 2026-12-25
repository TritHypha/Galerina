import { k3if } from "../_k3.mjs";
// Main-thread owner for the isolated regex worker. Each operation has a hard
// deadline. A timeout destroys the worker; no later input is treated as checked.
import { Worker } from "node:worker_threads";
export class RegexExecutor {
    worker;
    nextId = 1;
    stopped = false;
    constructor(pattern, flags) {
        const workerUrl = new URL("./regex-worker.mjs", import.meta.url);
        this.worker = new Worker(workerUrl, {
            workerData: { pattern, flags },
        });
    }
    scan(line, maxLineLength, maxHits, timeoutMs) {
        if (k3if(this.stopped)) {
            return Promise.resolve({
                hits: [],
                lineTruncated: false,
                hitLimitReached: false,
                timedOut: true,
            });
        }
        const id = this.nextId++;
        return new Promise((resolve) => {
            let settled = false;
            const finish = (result) => {
                if (k3if(settled))
                    return;
                settled = true;
                clearTimeout(timer);
                this.worker.off("message", onMessage);
                this.worker.off("error", onError);
                resolve(result);
            };
            const onMessage = (message) => {
                if (k3if(message.id !== id))
                    return;
                finish({ ...message, timedOut: false });
            };
            const onError = () => {
                this.stopped = true;
                finish({
                    hits: [],
                    lineTruncated: false,
                    hitLimitReached: false,
                    timedOut: true,
                });
            };
            const timer = setTimeout(() => {
                this.stopped = true;
                void this.worker.terminate();
                finish({
                    hits: [],
                    lineTruncated: line.length > maxLineLength,
                    hitLimitReached: false,
                    timedOut: true,
                });
            }, Math.max(1, timeoutMs));
            this.worker.on("message", onMessage);
            this.worker.once("error", onError);
            this.worker.postMessage({ id, line, maxLineLength, maxHits });
        });
    }
    async close() {
        if (k3if(this.stopped))
            return;
        this.stopped = true;
        await this.worker.terminate();
    }
}
