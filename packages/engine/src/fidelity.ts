// Replay fidelity, measured (honesty.md): release a ghost against a probe app that pings exactly
// like the Trapper, rebuild a specimen from what the probe observed, and compare fingerprints.
import { buildSpecimen, fingerprint, type Fingerprint, type Ghost, type RawProbeEvent } from "@ghost-trap/ghost-format";
import { runUniverse } from "./universe.js";
import type { AppAdapter, Journey } from "./types.js";

export interface FidelityReport {
  captured: Fingerprint;
  replayed: Fingerprint;
  /** The specimen the replayed probe would have recorded (provenance: synthetic, from this replay). */
  replayedGhost: Ghost;
}

export async function measureFidelity(ghost: Ghost, seed = 1): Promise<FidelityReport> {
  const iv = ghost.capture.probeIntervalMs;
  const D = ghost.capture.durationMs;
  const events: RawProbeEvent[] = [];
  const probe: AppAdapter<null, null> = {
    name: "fidelity-probe",
    variant: "probe",
    baselineLatencyMs: 0, // the ghost alone sets latency, so the comparison is about the replay model
    createServer: () => ({ state: null, costMs: () => ({ beforeCommit: 0, afterCommit: 0 }), handle: () => ({ status: 200 }) }),
    createClient: () => ({ state: null }),
    actions: {
      async probe(_c, ctx) {
        while (ctx.now() < D) {
          const t = ctx.now();
          void ctx.transport.send({ method: "GET", path: "/ping" }).then(
            () => events.push({ kind: "ping", t, rttMs: ctx.now() - t, online: true }),
            () => events.push({ kind: "ping", t, rttMs: null, online: true }),
          );
          await ctx.sleep(iv);
        }
      },
    },
    invariants: [],
  };
  const journey: Journey = { name: "probe", clients: ["probe"], steps: [{ client: "probe", action: "probe" }], recoveryMs: ghost.capture.timeoutMs };
  await runUniverse(probe, journey, [{ ghostId: ghost.id, window: { fromMs: 0, toMs: D }, anchor: { type: "journey:start" }, offsetMs: 0 }], { seed, ghosts: { [ghost.id]: ghost }, hardLimitMs: D + 10_000 });
  const r = buildSpecimen(events, { id: `${ghost.id}~replay`.slice(0, 128), name: `${ghost.name} · replayed`.slice(0, 120), connection: ghost.capture.connection, environment: ghost.capture.environment, probeIntervalMs: iv, timeoutMs: ghost.capture.timeoutMs, stoppedAtMs: D });
  if (!r.ok) throw new Error(`fidelity probe recorded nothing: ${r.errors.map((e) => e.message).join("; ")}`);
  const replayedGhost: Ghost = { ...r.value, provenance: { kind: "synthetic", generator: `replay of ${ghost.id} (engine fidelity probe)`.slice(0, 120), seed } };
  return { captured: fingerprint(ghost), replayed: fingerprint(replayedGhost), replayedGhost };
}
