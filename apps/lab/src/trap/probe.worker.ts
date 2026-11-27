/// <reference lib="webworker" />
// Probe timers live in a dedicated worker to reduce main-thread jitter (trapper-capture Req 2.5).
// Measures APPLICATION-OBSERVED round trips and probe timeouts. It cannot see packet loss.
import type { RawProbeEvent } from "@ghost-trap/ghost-format";

type Msg = { type: "start"; base: string; intervalMs: number; timeoutMs: number } | { type: "stop" };

const scope = self as unknown as DedicatedWorkerGlobalScope;
let timers: ReturnType<typeof setInterval>[] = [];
let t0 = 0;
let n = 0;
let recent: (number | null)[] = [];

const post = (e: RawProbeEvent) => scope.postMessage(e);

async function timed(url: string, init: RequestInit, timeoutMs: number): Promise<number | null> {
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), timeoutMs);
  const start = performance.now();
  try {
    const r = await fetch(url, { ...init, cache: "no-store", signal: ctrl.signal });
    await r.arrayBuffer();
    return r.ok ? performance.now() - start : null;
  } catch {
    return null; // timeout or network error: an inferred outage sample
  } finally {
    clearTimeout(to);
  }
}

function start(base: string, intervalMs: number, timeoutMs: number) {
  stop();
  t0 = performance.now();
  n = 0;
  recent = [];
  timers.push(
    setInterval(() => {
      const t = performance.now() - t0;
      void timed(`${base}/ping?n=${n++}`, {}, timeoutMs).then((rttMs) => {
        recent = [...recent.slice(-2), rttMs];
        post({ kind: "ping", t, rttMs, online: navigator.onLine });
      });
    }, intervalMs),
  );
  timers.push(
    setInterval(async () => {
      if (recent.length === 3 && recent.every((r) => r === null)) return; // skip while the last 3 pings timed out
      const t = performance.now() - t0;
      const downMs = await timed(`${base}/down?bytes=65536&n=${n}`, {}, 5000);
      const upMs = await timed(`${base}/up?n=${n}`, { method: "POST", body: new Uint8Array(32 * 1024) }, 5000);
      post({
        kind: "throughput",
        t,
        ...(downMs ? { downKbps: Math.round((65536 * 8) / downMs) } : {}),
        ...(upMs ? { upKbps: Math.round((32768 * 8) / upMs) } : {}),
      });
    }, 5000),
  );
}

function stop() {
  timers.forEach(clearInterval);
  timers = [];
}

scope.onmessage = (e: MessageEvent<Msg>) => (e.data.type === "start" ? start(e.data.base, e.data.intervalMs, e.data.timeoutMs) : stop());
