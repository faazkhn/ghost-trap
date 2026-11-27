import type { Progress, Request, ResultMap, WorkerOut } from "./protocol.js";

let worker: Worker | undefined;
let nextId = 1;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void; onProgress?: ((p: Progress) => void) | undefined }>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./engine.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (e: MessageEvent<WorkerOut>) => {
    const m = e.data;
    const p = pending.get(m.id);
    if (!p) return;
    if (m.type === "progress") p.onProgress?.(m.progress);
    else {
      pending.delete(m.id);
      if (m.type === "done") p.resolve(m.value);
      else p.reject(new Error(m.message));
    }
  };
  worker.onerror = (e) => {
    for (const p of pending.values()) p.reject(new Error(e.message || "engine worker crashed"));
    pending.clear();
    worker = undefined;
  };
  return worker;
}

export function call<T extends Request["type"]>(req: Extract<Request, { type: T }>, onProgress?: (p: Progress) => void): Promise<ResultMap[T]> {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject, onProgress });
    getWorker().postMessage({ id, req });
  });
}
