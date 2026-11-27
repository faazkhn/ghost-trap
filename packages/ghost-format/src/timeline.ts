import type { Ghost, Sample } from "./schema.js";

/** One network condition over [from, to). Throughput is null when it was never measured. */
export interface Segment {
  from: number;
  to: number;
  latencyMs: number;
  downKbps: number | null;
  upKbps: number | null;
  offline: boolean;
}
export interface Timeline {
  durationMs: number;
  segments: Segment[];
}

/** A probe timeout or a browser-offline sample: an "inferred outage", never "packet loss". */
export const isDark = (s: Sample): boolean => s.rttMs === null || !s.online;

/**
 * Sample i owns [midpoint(i-1, i), midpoint(i, i+1)); the first starts at 0, the last ends at
 * durationMs. One-way latency is estimated as rtt / 2 (documented approximation).
 */
export function compileTimeline(g: Ghost): Timeline {
  const s = g.samples;
  const D = g.capture.durationMs;
  const segments: Segment[] = [];
  let down: number | null = null;
  let up: number | null = null;
  for (let i = 0; i < s.length; i++) {
    const cur = s[i]!;
    if (cur.downKbps !== undefined) down = cur.downKbps;
    if (cur.upKbps !== undefined) up = cur.upKbps;
    const from = i === 0 ? 0 : (s[i - 1]!.t + cur.t) / 2;
    const to = i === s.length - 1 ? D : (cur.t + s[i + 1]!.t) / 2;
    const offline = isDark(cur);
    const seg: Segment = { from, to, offline, latencyMs: offline ? 0 : cur.rttMs! / 2, downKbps: down, upKbps: up };
    const prev = segments[segments.length - 1];
    if (
      prev &&
      prev.offline === seg.offline &&
      (seg.offline ||
        (prev.latencyMs === seg.latencyMs && prev.downKbps === seg.downKbps && prev.upKbps === seg.upKbps))
    ) {
      prev.to = to;
    } else {
      segments.push(seg);
    }
  }
  return { durationMs: D, segments };
}

/** The segment covering t, by binary search. Undefined outside [0, durationMs). */
export function conditionAt(tl: Timeline, t: number): Segment | undefined {
  let lo = 0;
  let hi = tl.segments.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const seg = tl.segments[mid]!;
    if (t < seg.from) hi = mid - 1;
    else if (t >= seg.to) lo = mid + 1;
    else return seg;
  }
  return undefined;
}

export const outages = (tl: Timeline): Segment[] => tl.segments.filter((s) => s.offline);
