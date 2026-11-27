import type { Ghost, MutationOp, Provenance, Sample } from "./schema.js";
import { compileTimeline, conditionAt } from "./timeline.js";

/** Lineage for a ghost derived from `g` by one more operation (roots stay the parents). */
export function deriveProvenance(g: Ghost, op: MutationOp, seed?: number): Provenance {
  if (g.provenance.kind === "mutated") {
    return {
      kind: "mutated",
      parents: g.provenance.parents,
      operations: [...g.provenance.operations, op],
      seed: seed ?? g.provenance.seed,
    };
  }
  return { kind: "mutated", parents: [g.id], operations: [op], seed: seed ?? 0 };
}

/** Re-sample onto a regular grid of `stepMs`. The result is a mutated ghost with lineage. */
export function resample(g: Ghost, stepMs: number): Ghost {
  if (!Number.isInteger(stepMs) || stepMs <= 0) throw new RangeError("stepMs must be a positive integer");
  const tl = compileTimeline(g);
  const samples: Sample[] = [];
  for (let t = 0; t < g.capture.durationMs; t += stepMs) {
    const seg = conditionAt(tl, t)!;
    const s: Sample = seg.offline
      ? { t, rttMs: null, online: false }
      : { t, rttMs: seg.latencyMs * 2, online: true };
    if (seg.downKbps !== null) s.downKbps = seg.downKbps;
    if (seg.upKbps !== null) s.upKbps = seg.upKbps;
    samples.push(s);
  }
  const { species: _drop, ...rest } = g;
  return {
    ...rest,
    id: `${g.id}~r${stepMs}`.slice(0, 128),
    name: `${g.name} · resampled ${stepMs} ms`.slice(0, 120),
    provenance: deriveProvenance(g, { op: "resample", params: { stepMs } }),
    capture: { ...g.capture, probeIntervalMs: stepMs },
    samples,
  };
}
