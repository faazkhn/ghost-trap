// Shared fast-check arbitraries for ghosts. Other packages import these; do not duplicate them.
import fc from "fast-check";
import { ENVIRONMENTS, MUTATION_OPS, SPECIES, type Ghost, type Provenance, type Sample } from "../schema.js";

export const idArb = fc.stringMatching(/^[a-z0-9][a-z0-9-]{2,20}$/);

export const provenanceArb: fc.Arbitrary<Provenance> = fc.oneof(
  fc.constant<Provenance>({ kind: "captured", method: "browser-probe/1" }),
  fc.record({ kind: fc.constant("synthetic" as const), generator: fc.constantFrom("synth/1", "ghostatlas-synth@1"), seed: fc.nat() }),
  fc.record({
    kind: fc.constant("mutated" as const),
    parents: fc.array(idArb, { minLength: 1, maxLength: 3 }),
    operations: fc.array(
      fc.record({ op: fc.constantFrom(...MUTATION_OPS), params: fc.dictionary(fc.constantFrom("factor", "atMs", "ms", "with"), fc.oneof(fc.integer({ min: 0, max: 5000 }), idArb)) }),
      { minLength: 1, maxLength: 4 },
    ),
    seed: fc.nat(),
  }),
);

export interface SamplesOpts {
  minLength?: number;
  maxLength?: number;
  /** "mixed" (default), "allDark", "noDark" */
  darkness?: "mixed" | "allDark" | "noDark";
}

const rtt = fc.integer({ min: 0, max: 30_000 }).map((x) => x / 10);

const lightSample = fc.record(
  { rttMs: rtt, online: fc.constant(true), downKbps: fc.integer({ min: 0, max: 50_000 }), upKbps: fc.integer({ min: 0, max: 20_000 }) },
  { requiredKeys: ["rttMs", "online"] },
);
const darkSample = fc.oneof(
  fc.record({ rttMs: fc.constant(null), online: fc.boolean() }),
  fc.record({ rttMs: rtt, online: fc.constant(false) }),
);

/**
 * Samples with realistic dark runs: built from alternating light/dark runs, with the first sample
 * within half a probe interval of 0 and gaps in [1, probeIntervalMs] (the capture loop's cadence).
 */
export function ghostArb(opts: SamplesOpts = {}): fc.Arbitrary<Ghost> {
  const { minLength = 1, maxLength = 80, darkness = "mixed" } = opts;
  return fc
    .record({
      probeIntervalMs: fc.constantFrom(50, 100, 200),
      runs: fc.array(fc.record({ dark: fc.boolean(), len: fc.integer({ min: 1, max: 15 }) }), { minLength: 1, maxLength: 10 }),
      seedSamples: fc.array(fc.tuple(lightSample, darkSample), { minLength: maxLength, maxLength }),
      gaps: fc.array(fc.integer({ min: 1, max: 1000 }), { minLength: maxLength, maxLength }),
      t0: fc.integer({ min: 0, max: 1000 }),
      tail: fc.integer({ min: 1, max: 1000 }),
      provenance: provenanceArb,
      id: idArb,
      name: fc.string({ minLength: 1, maxLength: 40 }),
      species: fc.option(fc.constantFrom(...SPECIES), { nil: undefined }),
      connection: fc.constantFrom("wifi" as const, "cellular" as const, "unknown" as const),
      environment: fc.constantFrom(...ENVIRONMENTS),
      location: fc.option(fc.string({ maxLength: 60 }), { nil: undefined }),
    })
    .map((r) => {
      const flags: boolean[] = [];
      for (const run of r.runs) for (let i = 0; i < run.len; i++) flags.push(darkness === "allDark" ? true : darkness === "noDark" ? false : run.dark);
      while (flags.length < minLength) flags.push(darkness === "allDark");
      const n = Math.max(minLength, Math.min(maxLength, flags.length));
      const iv = r.probeIntervalMs;
      const samples: Sample[] = [];
      let t = r.t0 % (Math.floor(iv / 2) + 1);
      for (let i = 0; i < n; i++) {
        if (i > 0) t += 1 + (r.gaps[i]! % iv);
        const [light, dark] = r.seedSamples[i]!;
        samples.push({ t, ...(flags[i] ? dark : light) } as Sample);
      }
      const g: Ghost = {
        format: "ghost/1",
        id: r.id,
        name: r.name,
        provenance: r.provenance,
        capture: {
          durationMs: t + 1 + (r.tail % iv),
          connection: r.connection,
          environment: r.environment,
          probeIntervalMs: iv,
          timeoutMs: 1500,
        },
        samples,
        license: "CC-BY-4.0",
      };
      if (r.species !== undefined) g.species = r.species;
      if (r.location !== undefined) g.capture.location = r.location;
      return g;
    });
}

/** Mixed ghosts plus the edge cases: single sample, all dark, no dark. */
export const anyGhostArb: fc.Arbitrary<Ghost> = fc.oneof(
  { weight: 6, arbitrary: ghostArb() },
  { weight: 1, arbitrary: ghostArb({ maxLength: 1 }) },
  { weight: 1, arbitrary: ghostArb({ darkness: "allDark" }) },
  { weight: 1, arbitrary: ghostArb({ darkness: "noDark" }) },
);
