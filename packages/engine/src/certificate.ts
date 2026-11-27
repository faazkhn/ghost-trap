import { z } from "zod";
import { GhostSchema, type Ghost } from "@ghost-trap/ghost-format";
import { hash32 } from "./ports.js";
import { runUniverses } from "./universe.js";
import { ImpairmentSchema, JourneySchema, type AppAdapter, type Haunting, type Journey } from "./types.js";

// runs is capped so an imported certificate cannot hang the lab or CI.
const RunsSchema = z.strictObject({ variant: z.string(), runs: z.number().int().positive().max(1000), failures: z.number().int().min(0), unarmed: z.number().int().min(0).optional() });
const CellSchema = z.strictObject({ outageMs: z.number(), offsetMs: z.number(), status: z.enum(["pass", "fail", "flaky", "unarmed"]), rate: z.number() });

export const CERT_SCOPE = "Passed or failed within the recorded test scope only: this journey, these ghosts, this haunting and these seeds on a deterministic simulation. It is not a claim that the app is safe.";

export const CertificateSchema = z.strictObject({
  format: z.literal("ghost-cert/1"),
  id: z.string(),
  app: z.string(),
  /** Variant the failure was recorded on. */
  variant: z.string(),
  journey: JourneySchema,
  seed: z.number().int().min(0),
  /** Source ghosts, embedded so the certificate replays anywhere. */
  ghosts: z.array(GhostSchema).min(1),
  haunting: z.strictObject({ original: z.array(ImpairmentSchema).min(1), minimal: z.array(ImpairmentSchema).min(1) }),
  invariant: z.strictObject({ id: z.string(), description: z.string() }),
  /** The recorded outcome on `variant` under the minimal haunting. */
  verdict: z.enum(["fail", "pass", "unarmed"]),
  verification: z.array(RunsSchema),
  threshold: z.array(z.strictObject({ variant: z.string(), cells: z.array(CellSchema) })).optional(),
  scope: z.string(),
});
export type Certificate = z.infer<typeof CertificateSchema>;

export interface ReplayResult {
  /** `unarmed`: the haunting never (fully) applied, so the run proves nothing — never a pass. */
  verdict: "fail" | "pass" | "unarmed";
  runs: number;
  failures: number;
  unarmed: number;
  /** Same variant as recorded and same verdict. */
  reproduced: boolean;
}

const verifySeed = (seed: number, i: number) => (i === 0 ? seed : hash32(`verify#${i}`, seed));

/** Run the minimal haunting `runs` times; verdict is fail if the recorded invariant broke in any run. */
export async function verifyHaunting<S, C>(app: AppAdapter<S, C>, journey: Journey, haunting: Haunting, seed: number, ghosts: Record<string, Ghost>, invariantId: string, runs: number) {
  if (!app.invariants.some((x) => x.id === invariantId)) throw new Error(`${app.name} has no invariant "${invariantId}"`);
  let failures = 0;
  let unarmed = 0;
  for (let i = 0; i < runs; i++) {
    const u = await runUniverses(app, journey, haunting, { seed: verifySeed(seed, i), ghosts });
    if (u.haunted.failedInvariantIds.includes(invariantId)) failures++;
    else if (u.haunted.impairments.some((x) => x.status === "unarmed")) unarmed++;
  }
  return { variant: app.variant, runs, failures, unarmed };
}

export interface BuildCertificateInput {
  app: AppAdapter<any, any>;
  journey: Journey;
  seed: number;
  ghosts: Ghost[];
  original: Haunting;
  minimal: Haunting;
  invariantId: string;
  /** Other variants (e.g. the patched build) to verify the minimal haunting against. */
  alsoVerify?: AppAdapter<any, any>[];
  runs?: number;
  threshold?: Certificate["threshold"];
}

export async function buildCertificate(i: BuildCertificateInput): Promise<Certificate> {
  const inv = i.app.invariants.find((x) => x.id === i.invariantId);
  if (!inv) throw new Error(`unknown invariant ${i.invariantId}`);
  const ghosts = Object.fromEntries(i.ghosts.map((g) => [g.id, g]));
  const runs = i.runs ?? 10;
  const verification = [];
  for (const app of [i.app, ...(i.alsoVerify ?? [])]) verification.push(await verifyHaunting(app, i.journey, i.minimal, i.seed, ghosts, inv.id, runs));
  const own = verification[0]!;
  const body = { app: i.app.name, variant: i.app.variant, journey: i.journey, seed: i.seed, minimal: i.minimal, invariant: inv.id };
  const cert: Certificate = {
    format: "ghost-cert/1",
    id: `cert-${hash32(JSON.stringify(body)).toString(36)}`,
    app: i.app.name,
    variant: i.app.variant,
    journey: i.journey,
    seed: i.seed,
    ghosts: i.ghosts,
    haunting: { original: i.original, minimal: i.minimal },
    invariant: { id: inv.id, description: inv.description },
    verdict: own.failures > 0 ? "fail" : own.unarmed > 0 ? "unarmed" : "pass",
    verification,
    scope: CERT_SCOPE,
  };
  if (i.threshold) cert.threshold = i.threshold;
  return CertificateSchema.parse(cert);
}

export function parseCertificate(input: unknown): { ok: true; value: Certificate } | { ok: false; errors: string[] } {
  let v = input;
  if (typeof input === "string") {
    try {
      v = JSON.parse(input);
    } catch (e) {
      return { ok: false, errors: [`invalid JSON: ${(e as Error).message}`] };
    }
  }
  const r = CertificateSchema.safeParse(v);
  return r.success ? { ok: true, value: r.data } : { ok: false, errors: r.error.issues.map((x) => `${x.path.join(".") || "$"}: ${x.message}`) };
}

/** Re-run the certificate's minimal haunting against `app`. `ward` fails CI when verdict is "fail". */
export async function replayCertificate<S, C>(cert: Certificate, app: AppAdapter<S, C>, runs?: number): Promise<ReplayResult> {
  const recorded = cert.verification.find((v) => v.variant === cert.variant);
  const n = runs ?? recorded?.runs ?? 10;
  const ghosts = Object.fromEntries(cert.ghosts.map((g) => [g.id, g]));
  const r = await verifyHaunting(app, cert.journey, cert.haunting.minimal, cert.seed, ghosts, cert.invariant.id, n);
  const verdict = r.failures > 0 ? "fail" : r.unarmed > 0 ? "unarmed" : "pass";
  return { verdict, runs: n, failures: r.failures, unarmed: r.unarmed, reproduced: app.variant === cert.variant && verdict === cert.verdict };
}
