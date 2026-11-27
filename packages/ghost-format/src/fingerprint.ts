import type { Ghost, Species } from "./schema.js";
import { compileTimeline, isDark, outages } from "./timeline.js";

export interface Fingerprint {
  durationMs: number;
  medianRttMs: number | null;
  p95RttMs: number | null;
  longestOutageMs: number;
  outageCount: number;
  medianOutageMs: number;
  reconnectCount: number;
  /** Fraction of capture time not inside an inferred outage. */
  availability: number;
  /** Coefficient of variation of application-observed RTT. */
  rttCv: number | null;
  medianDownKbps: number | null;
  /** Runs of consecutive answered probes with RTT >= 5x the median RTT. */
  spikeCount: number;
}

function quantile(sorted: number[], q: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[idx]!;
}
const median = (xs: number[]): number | null => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

export function fingerprint(g: Ghost): Fingerprint {
  const tl = compileTimeline(g);
  const outs = outages(tl);
  const lens = outs.map((o) => o.to - o.from);
  const rtts = g.samples.filter((s) => !isDark(s)).map((s) => s.rttMs!);
  const sortedRtt = [...rtts].sort((a, b) => a - b);
  const med = median(rtts);
  const mean = rtts.length ? rtts.reduce((a, b) => a + b, 0) / rtts.length : 0;
  const sd = rtts.length ? Math.sqrt(rtts.reduce((a, b) => a + (b - mean) ** 2, 0) / rtts.length) : 0;
  let spikeCount = 0;
  let inSpike = false;
  for (const s of g.samples) {
    const spike = !isDark(s) && med !== null && med > 0 && s.rttMs! >= 5 * med;
    if (spike && !inSpike) spikeCount++;
    if (!isDark(s)) inSpike = spike;
  }
  const downs = g.samples.flatMap((s) => (s.downKbps === undefined ? [] : [s.downKbps]));
  return {
    durationMs: g.capture.durationMs,
    medianRttMs: med,
    p95RttMs: quantile(sortedRtt, 0.95),
    longestOutageMs: lens.length ? Math.max(...lens) : 0,
    outageCount: outs.length,
    medianOutageMs: median(lens) ?? 0,
    reconnectCount: outs.filter((o) => o.to < tl.durationMs).length,
    availability: 1 - lens.reduce((a, b) => a + b, 0) / tl.durationMs,
    rttCv: rtts.length >= 2 && mean > 0 ? sd / mean : null,
    medianDownKbps: median(downs),
    spikeCount,
  };
}

/** Species rules, in Bestiary order. Thresholds are documented in docs/BESTIARY.md. */
export const SPECIES_RULES: { species: Exclude<Species, "shapeshifter">; rule: string; test: (f: Fingerprint) => boolean }[] = [
  { species: "tunnel-wraith", rule: "longest outage ≥ 3000 ms and outage count ≤ 3", test: (f) => f.longestOutageMs >= 3000 && f.outageCount <= 3 },
  { species: "elevator-banshee", rule: "outage count ≥ 4 and median outage ≤ 2000 ms", test: (f) => f.outageCount >= 4 && f.medianOutageMs <= 2000 },
  { species: "stadium-poltergeist", rule: "RTT CV ≥ 1.0 and availability ≥ 0.9", test: (f) => f.rttCv !== null && f.rttCv >= 1 && f.availability >= 0.9 },
  { species: "basement-shade", rule: "median down ≤ 256 kbps and availability ≥ 0.8", test: (f) => f.medianDownKbps !== null && f.medianDownKbps <= 256 && f.availability >= 0.8 },
  { species: "cafe-revenant", rule: "≥ 3 RTT spikes ≥ 5× median and no outage", test: (f) => f.spikeCount >= 3 && f.outageCount === 0 },
];

/** Deterministic, measurement-only. Exactly one matching rule wins; zero or several → shapeshifter. */
export function classify(f: Fingerprint): Species {
  const hits = SPECIES_RULES.filter((r) => r.test(f));
  return hits.length === 1 ? hits[0]!.species : "shapeshifter";
}
