import { GhostSchema, type Ghost, type GhostError, type Result, type Sample, ENVIRONMENTS } from "./schema.js";
import { zodErrors } from "./parse.js";
import { classify, fingerprint } from "./fingerprint.js";

/** Raw events posted by the Trapper's probe worker. Times are ms since capture start. */
export type RawProbeEvent =
  | { kind: "ping"; t: number; rttMs: number | null; online: boolean }
  | { kind: "throughput"; t: number; downKbps?: number; upKbps?: number };

export interface CaptureMeta {
  id: string;
  name: string;
  connection: "wifi" | "cellular" | "unknown";
  environment: (typeof ENVIRONMENTS)[number];
  location?: string;
  probeIntervalMs: number;
  timeoutMs: number;
  /** When recording stopped; defaults to the last ping + one probe interval. */
  stoppedAtMs?: number;
}

const finiteNonNeg = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0;

/**
 * Raw probe events → a `captured` ghost/1 specimen. Timer callbacks may arrive out of order or
 * with duplicate timestamps; this sorts, rounds to integer ms, drops duplicates and malformed
 * values, and attaches each throughput probe to the next ping sample.
 */
export function buildSpecimen(events: readonly RawProbeEvent[], meta: CaptureMeta): Result<Ghost, GhostError[]> {
  const pings = events
    .filter((e): e is Extract<RawProbeEvent, { kind: "ping" }> => e.kind === "ping" && finiteNonNeg(e.t))
    .map((e, i) => ({ e, i }))
    .sort((a, b) => a.e.t - b.e.t || a.i - b.i);
  const samples: Sample[] = [];
  for (const { e } of pings) {
    const t = Math.round(e.t);
    if (samples.length && samples[samples.length - 1]!.t >= t) continue;
    samples.push({ t, rttMs: finiteNonNeg(e.rttMs) ? e.rttMs : null, online: e.online === true });
  }
  if (samples.length === 0) return { ok: false, errors: [{ path: "samples", message: "no probe samples recorded" }] };
  for (const e of events) {
    if (e.kind !== "throughput" || !finiteNonNeg(e.t)) continue;
    const target = samples.find((s) => s.t >= e.t) ?? samples[samples.length - 1]!;
    if (finiteNonNeg(e.downKbps)) target.downKbps = e.downKbps;
    if (finiteNonNeg(e.upKbps)) target.upKbps = e.upKbps;
  }
  const last = samples[samples.length - 1]!.t;
  const stopped = finiteNonNeg(meta.stoppedAtMs) ? Math.round(meta.stoppedAtMs) : 0;
  const ghost = {
    format: "ghost/1" as const,
    id: meta.id,
    name: meta.name,
    provenance: { kind: "captured" as const, method: "browser-probe/1" as const },
    capture: {
      durationMs: Math.max(stopped, last + Math.max(1, Math.round(meta.probeIntervalMs))),
      connection: meta.connection,
      environment: meta.environment,
      ...(meta.location ? { location: meta.location.trim().slice(0, 60) } : {}),
      probeIntervalMs: meta.probeIntervalMs,
      timeoutMs: meta.timeoutMs,
    },
    samples,
    license: "CC-BY-4.0" as const,
  };
  const r = GhostSchema.safeParse(ghost);
  if (!r.success) return { ok: false, errors: zodErrors(r.error) };
  return { ok: true, value: { ...r.data, species: classify(fingerprint(r.data)) } };
}

/** Keep samples in [fromMs, toMs) and re-base times to the window start. Still `captured` data. */
export function trimSpecimen(g: Ghost, fromMs: number, toMs: number): Result<Ghost, GhostError[]> {
  const from = Math.max(0, Math.round(fromMs));
  const to = Math.min(g.capture.durationMs, Math.round(toMs));
  const samples = g.samples.filter((s) => s.t >= from && s.t < to).map((s) => ({ ...s, t: s.t - from }));
  if (to <= from || samples.length === 0) {
    return { ok: false, errors: [{ path: "samples", message: "trim window contains no samples" }] };
  }
  const trimmed: Ghost = { ...g, capture: { ...g.capture, durationMs: to - from }, samples };
  const r = GhostSchema.safeParse(trimmed);
  if (!r.success) return { ok: false, errors: zodErrors(r.error) };
  return { ok: true, value: { ...r.data, species: classify(fingerprint(r.data)) } };
}
