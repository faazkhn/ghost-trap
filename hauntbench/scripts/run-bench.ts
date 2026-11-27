// Produces every number GHOST TRAP is allowed to quote: hauntbench/results/*.json.
// Run: pnpm bench   (deterministic for the seed; re-run after any engine or app change)
import { mkdirSync, writeFileSync } from "node:fs";
import { arch, platform } from "node:os";
import type { Ghost, Sample } from "@ghost-trap/ghost-format";
import {
  compareSweeps,
  exorcise,
  makeRng,
  outageImpairment,
  presetHaunting,
  runUniverses,
  sweepThreshold,
  type AppAdapter,
  type BenchApp,
  type Haunting,
  type Journey,
} from "@ghost-trap/engine";
import { BENCH_APPS, loadSpecimens } from "../src/specimens.js";

const SEED = 20261127;
const OUT = new URL("../results/", import.meta.url);
mkdirSync(OUT, { recursive: true });
const write = (name: string, data: unknown) => writeFileSync(new URL(name, OUT), JSON.stringify(data, null, 2) + "\n");

const ghosts = loadSpecimens();
const wraith = ghosts["syn-tunnel-wraith"]!;
const opts = (app: BenchApp) => ({ ghost: wraith, anchor: app.sweepAnchor, seed: SEED, ...(app.sweepClients ? { clients: app.sweepClients } : {}) });

const perf: Record<string, unknown>[] = [];
const sweeps: Record<string, unknown> = {};
const comparisons: Record<string, unknown> = {};
for (const app of BENCH_APPS) {
  const journey = app.journeys[app.defaultJourney]!;
  const t0 = performance.now();
  const vulnerable = await sweepThreshold(app.variants.vulnerable, journey, opts(app));
  const t1 = performance.now();
  const fixed = await sweepThreshold(app.variants.fixed, journey, opts(app));
  const t2 = performance.now();
  sweeps[app.id] = { vulnerable, fixed };
  comparisons[app.id] = compareSweeps(vulnerable, fixed);
  perf.push({ app: app.id, variant: "vulnerable", runs: vulnerable.runs, ms: Math.round(t1 - t0) }, { app: app.id, variant: "fixed", runs: fixed.runs, ms: Math.round(t2 - t1) });
}
write("sweeps.json", { seed: SEED, ghost: wraith.id, ghostProvenance: wraith.provenance.kind, sweeps });
write("threshold-comparison.json", { seed: SEED, ghost: wraith.id, ghostProvenance: wraith.provenance.kind, comparisons });
write("perf.json", {
  note: "Default-grid sweep wall time in Node (virtual clock). The lab measures its own browser time live.",
  node: process.version,
  platform: `${platform()}-${arch()}`,
  seed: SEED,
  sweeps: perf,
});

// Exorcisms: shrink the lab's default Release haunting to the minimal haunting.
const exorcisms: Record<string, unknown> = {};
for (const app of BENCH_APPS) {
  const preset = app.anchorPresets[0]!;
  const original = presetHaunting(wraith, preset);
  const journey = app.journeys[app.defaultJourney]!;
  const u = await runUniverses(app.variants.vulnerable, journey, original, { seed: SEED, ghosts });
  const r = await exorcise(app.variants.vulnerable, journey, original, { seed: SEED, ghosts });
  exorcisms[app.id] = { preset: preset.id, releaseVerdict: u.haunted.verdict, failed: u.haunted.failedInvariantIds, ...r, steps: r.steps.map((s) => s.description) };
}
write("exorcisms.json", { seed: SEED, ghost: wraith.id, ghostProvenance: wraith.provenance.kind, exorcisms });

// Baselines under an equal run budget (one haunted universe per run), vulnerable variants only.
function flatGhost(rttMs: number): Ghost {
  const samples: Sample[] = Array.from({ length: 120 }, (_, i) => ({ t: i * 100, rttMs, online: true }));
  return {
    format: "ghost/1",
    id: `flat-${rttMs}`,
    name: `Static throttle, ${rttMs} ms RTT`,
    provenance: { kind: "synthetic", generator: "hauntbench/run-bench static preset", seed: 0 },
    capture: { durationMs: 12_000, connection: "unknown", environment: "other", probeIntervalMs: 100, timeoutMs: 1500 },
    samples,
    license: "CC-BY-4.0",
  };
}
const presets = [300, 800, 2000].map(flatGhost);
const pool = { ...ghosts, ...Object.fromEntries(presets.map((g) => [g.id, g])) };

async function strategy(app: AppAdapter<any, any>, journey: Journey, hauntings: Haunting[]) {
  let failingRuns = 0;
  const invariants = new Set<string>();
  for (let i = 0; i < hauntings.length; i++) {
    const u = await runUniverses(app, journey, hauntings[i]!, { seed: makeRng(SEED).fork(`baseline#${i}`).seed, ghosts: pool });
    if (u.haunted.verdict === "fail") failingRuns++;
    u.haunted.failedInvariantIds.forEach((id) => invariants.add(id));
  }
  return { runs: hauntings.length, failingRuns, distinctInvariantsViolated: [...invariants].sort() };
}

const baselines: Record<string, unknown> = {};
for (const app of BENCH_APPS) {
  const journey = app.journeys[app.defaultJourney]!;
  const sweep = (sweeps[app.id] as { vulnerable: { grid: { outageMs: number[]; offsetMs: number[] } } }).vulnerable;
  const cells = sweep.grid.outageMs.flatMap((outageMs) => sweep.grid.offsetMs.map((offsetMs) => ({ outageMs, offsetMs })));
  const budget = cells.length;
  const rng = makeRng(SEED).fork(`random:${app.id}`);
  const clients = app.sweepClients ? { clients: app.sweepClients } : {};
  const jEnd = (await runUniverses(app.variants.vulnerable, journey, [], { seed: SEED, ghosts })).control.journeyEndedAt ?? 10_000;
  baselines[app.id] = {
    budgetRuns: budget,
    happyPath: await strategy(app.variants.vulnerable, journey, Array.from({ length: budget }, () => [])),
    staticThrottle: await strategy(app.variants.vulnerable, journey, Array.from({ length: budget }, (_, i) => [{ ghostId: presets[i % presets.length]!.id, window: { fromMs: 0, toMs: 12_000 }, anchor: { type: "journey:start" as const }, offsetMs: 0, ...clients }])),
    randomFaults: await strategy(app.variants.vulnerable, journey, Array.from({ length: budget }, () => {
      const outageMs = sweep.grid.outageMs[rng.int(sweep.grid.outageMs.length)]!;
      return [outageImpairment(wraith, { type: "journey:start" }, Math.round(rng.next() * jEnd), { durationMs: outageMs, ...clients })];
    })),
    eventAnchored: await strategy(app.variants.vulnerable, journey, cells.map((c) => [outageImpairment(wraith, app.sweepAnchor, c.offsetMs, { durationMs: c.outageMs, ...clients })])),
    notes: {
      staticThrottle: "Flat RTT presets (300 / 800 / 2000 ms), no outages, rotated across the budget.",
      randomFaults: `One outage per run at a uniform random wall-clock time in [0, ${jEnd}] ms (the control journey's length), duration drawn from the sweep grid.`,
      eventAnchored: "The default Haunting Threshold grid, one run per cell, anchored to the app's sweep anchor.",
    },
  };
}
write("baselines.json", { seed: SEED, ghost: wraith.id, ghostProvenance: wraith.provenance.kind, baselines });

for (const [id, c] of Object.entries(comparisons)) console.log(id, JSON.stringify(c));
for (const [id, b] of Object.entries(baselines)) {
  const x = b as Record<string, { failingRuns?: number; runs?: number }>;
  console.log(id, "failing runs / budget:", ["happyPath", "staticThrottle", "randomFaults", "eventAnchored"].map((k) => `${k} ${x[k]!.failingRuns}/${x[k]!.runs}`).join(" · "));
}
for (const [id, e] of Object.entries(exorcisms)) {
  const x = e as { minimal: Haunting; reproduction: unknown; steps: string[]; invariantId: string };
  console.log(id, x.invariantId, JSON.stringify(x.minimal), JSON.stringify(x.reproduction), `${x.steps.length} steps`);
}
console.log("perf", JSON.stringify(perf));
