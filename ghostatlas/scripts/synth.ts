// Deterministic generator for the SYNTHETIC seed specimens. These exist so the engine and lab can
// be built before field captures; they are labelled `synthetic` everywhere and are not measurements.
import { writeFileSync } from "node:fs";
import { classify, fingerprint, GhostSchema, type Ghost, type Sample } from "@ghost-trap/ghost-format";
import { makeRng } from "@ghost-trap/engine";

const GENERATOR = "ghostatlas/scripts/synth.ts@1";
interface Spec {
  id: string;
  name: string;
  environment: Ghost["capture"]["environment"];
  seed: number;
  durationMs: number;
  rtt: (t: number, r: () => number) => number;
  outages: [number, number][];
  downKbps: (t: number) => number;
}

function build(s: Spec): Ghost {
  const rng = makeRng(s.seed);
  const samples: Sample[] = [];
  for (let t = 0; t < s.durationMs; t += 100) {
    const dark = s.outages.some(([a, b]) => t >= a && t < b);
    const sample: Sample = dark ? { t, rttMs: null, online: true } : { t, rttMs: Math.round(s.rtt(t, () => rng.next()) * 10) / 10, online: true };
    if (t % 5000 === 0 && !dark) {
      sample.downKbps = Math.round(s.downKbps(t) * (0.8 + 0.4 * rng.next()));
      sample.upKbps = Math.round(sample.downKbps * 0.3);
    }
    samples.push(sample);
  }
  const g: Ghost = {
    format: "ghost/1",
    id: s.id,
    name: s.name,
    provenance: { kind: "synthetic", generator: GENERATOR, seed: s.seed },
    capture: { durationMs: s.durationMs, connection: "cellular", environment: s.environment, probeIntervalMs: 100, timeoutMs: 1500 },
    samples,
    license: "CC-BY-4.0",
  };
  const parsed = GhostSchema.parse(g);
  return { ...parsed, species: classify(fingerprint(parsed)) };
}

const specs: (Spec & { expect: string })[] = [
  {
    id: "syn-tunnel-wraith",
    name: "Synthetic Tunnel Wraith (underground stretch model)",
    environment: "metro",
    seed: 1001,
    durationMs: 30_000,
    // Healthy, then RTT climbs as signal fades, one long inferred outage, slow recovery.
    rtt: (t, r) => (t < 9000 ? 90 + 40 * r() : t < 12_000 ? 250 + 700 * r() : t < 18_000 ? 400 + 500 * r() : 110 + 60 * r()),
    outages: [[12_000, 15_400]],
    downKbps: (t) => (t < 9000 ? 6000 : 900),
    expect: "tunnel-wraith",
  },
  {
    id: "syn-elevator-banshee",
    name: "Synthetic Elevator Banshee (repeated short drops)",
    environment: "lift",
    seed: 2002,
    durationMs: 30_000,
    rtt: (_t, r) => 140 + 120 * r(),
    outages: [[4000, 4900], [8200, 9600], [13_000, 13_700], [18_500, 19_800], [24_000, 24_600]],
    downKbps: () => 3000,
    expect: "elevator-banshee",
  },
  {
    id: "syn-stadium-poltergeist",
    name: "Synthetic Stadium Poltergeist (crowded-cell jitter)",
    environment: "venue",
    seed: 3003,
    durationMs: 30_000,
    rtt: (_t, r) => { const x = r(); return x < 0.12 ? 1500 + 2500 * r() : 80 + 150 * r(); },
    outages: [[20_000, 20_600]],
    downKbps: () => 2000,
    expect: "stadium-poltergeist",
  },
];

for (const s of specs) {
  const g = build(s);
  if (g.species !== s.expect) throw new Error(`${s.id}: classified ${g.species}, expected ${s.expect} — adjust the model`);
  const out = new URL(`../specimens/${s.id}.ghost`, import.meta.url);
  writeFileSync(out, JSON.stringify(g) + "\n");
  const f = fingerprint(g);
  console.log(`${s.id}: ${g.species} · ${g.samples.length} samples · longest outage ${f.longestOutageMs} ms · availability ${f.availability.toFixed(3)}`);
}
