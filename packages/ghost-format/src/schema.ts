import { z } from "zod";

export const SPECIES = [
  "tunnel-wraith",
  "elevator-banshee",
  "stadium-poltergeist",
  "basement-shade",
  "cafe-revenant",
  "shapeshifter",
] as const;
export const SpeciesSchema = z.enum(SPECIES);
export type Species = z.infer<typeof SpeciesSchema>;

export const MUTATION_OPS = ["split", "stretch", "shift", "fuse", "intensify", "resample"] as const;
export const MutationOpSchema = z.strictObject({
  op: z.enum(MUTATION_OPS),
  params: z.record(z.string(), z.union([z.number(), z.string()])),
});
export type MutationOp = z.infer<typeof MutationOpSchema>;

const seed = z.number().int().min(0).max(0xffffffff);
const ghostId = z.string().regex(/^[a-z0-9][a-z0-9.~_-]{0,127}$/, "lowercase id, [a-z0-9.~_-]");

export const ProvenanceSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("captured"), method: z.literal("browser-probe/1") }),
  z.strictObject({ kind: z.literal("synthetic"), generator: z.string().min(1).max(120), seed }),
  z.strictObject({
    kind: z.literal("mutated"),
    parents: z.array(ghostId).min(1),
    operations: z.array(MutationOpSchema).min(1),
    seed,
  }),
]);
export type Provenance = z.infer<typeof ProvenanceSchema>;

export const SampleSchema = z.strictObject({
  t: z.number().int().min(0),
  rttMs: z.number().min(0).finite().nullable(),
  downKbps: z.number().min(0).finite().optional(),
  upKbps: z.number().min(0).finite().optional(),
  online: z.boolean(),
});
export type Sample = z.infer<typeof SampleSchema>;

export const ENVIRONMENTS = ["metro", "lift", "basement", "venue", "cafe", "outdoor", "indoor", "other"] as const;

export const CaptureSchema = z.strictObject({
  durationMs: z.number().int().positive(),
  connection: z.enum(["wifi", "cellular", "unknown"]),
  environment: z.enum(ENVIRONMENTS),
  location: z.string().max(60).optional(),
  probeIntervalMs: z.number().int().positive(),
  timeoutMs: z.number().int().positive(),
});

// Strict objects everywhere: an unknown key (e.g. "ip") is a privacy leak, so it fails parsing.
export const GhostSchema = z
  .strictObject({
    format: z.literal("ghost/1"),
    id: ghostId,
    name: z.string().min(1).max(120),
    species: SpeciesSchema.optional(),
    provenance: ProvenanceSchema,
    capture: CaptureSchema,
    samples: z.array(SampleSchema).min(1),
    license: z.literal("CC-BY-4.0"),
  })
  .superRefine((g, ctx) => {
    for (let i = 1; i < g.samples.length; i++) {
      if (g.samples[i]!.t <= g.samples[i - 1]!.t) {
        ctx.addIssue({ code: "custom", path: ["samples", i, "t"], message: "sample timestamps must be strictly increasing" });
      }
    }
    const last = g.samples[g.samples.length - 1];
    if (last && g.capture.durationMs <= last.t) {
      ctx.addIssue({ code: "custom", path: ["capture", "durationMs"], message: "durationMs must exceed the last sample time" });
    }
  });
export type Ghost = z.infer<typeof GhostSchema>;

export interface GhostError {
  path: string;
  message: string;
}
export type Result<T, E> = { ok: true; value: T } | { ok: false; errors: E };
