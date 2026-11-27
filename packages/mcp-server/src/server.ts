// GHOST TRAP MCP server: lets Kiro (or any MCP client) list ghosts, release them, sweep, exorcise
// and ward. Every verdict in every output comes from deterministic invariants, never a model.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { fingerprint } from "@ghost-trap/ghost-format";
import {
  buildCertificate,
  compareSweeps,
  exorcise,
  impairmentMs,
  outageImpairment,
  parseCertificate,
  presetHaunting,
  replayCertificate,
  runUniverses,
  sweepThreshold,
  type BenchApp,
} from "@ghost-trap/engine";
import { ghostcart } from "@ghost-trap/ghostcart";
import { ghostdocs } from "@ghost-trap/ghostdocs";
import { ghostchat } from "@ghost-trap/ghostchat";
import { asciiMap, checkTarget, loadConfig, loadGhosts, pickGhost } from "@ghost-trap/cli";

const BENCH: Record<string, BenchApp> = { ghostcart, ghostdocs, ghostchat };
const DEFAULT_SPECIMENS = fileURLToPath(new URL("../../../ghostatlas/specimens/", import.meta.url));
const VERDICT_NOTE = "Verdicts are computed by deterministic invariant functions, not by a model.";

const json = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] });
const fail = (message: string) => ({ content: [{ type: "text" as const, text: message }], isError: true });
const benchApp = (id: string) => {
  const a = BENCH[id];
  if (!a) throw new Error(`unknown HauntBench app "${id}" (have: ${Object.keys(BENCH).join(", ")})`);
  return a;
};
const safe = <A>(fn: (a: A) => Promise<ReturnType<typeof json>>) => async (a: A) => {
  try {
    return await fn(a);
  } catch (e) {
    return fail(`ghost-trap: ${(e as Error).message}`);
  }
};

export function createServer(opts: { specimens?: string } = {}): McpServer {
  const specimens = opts.specimens ?? process.env.GHOST_TRAP_SPECIMENS ?? DEFAULT_SPECIMENS;
  const ghosts = () => loadGhosts(specimens);
  const server = new McpServer({ name: "ghost-trap", version: "0.1.0" });

  server.registerTool(
    "list_ghosts",
    { title: "List ghosts", description: "List .ghost specimens with species and provenance (captured / mutated / synthetic).", inputSchema: {} },
    safe(async () =>
      json(Object.values(ghosts()).map((g) => ({ id: g.id, name: g.name, species: g.species ?? null, provenance: g.provenance.kind, durationMs: g.capture.durationMs, environment: g.capture.environment }))),
    ),
  );

  server.registerTool(
    "describe_ghost",
    { title: "Describe a ghost", description: "Fingerprint (measured stats), species, provenance and lineage of one specimen.", inputSchema: { ghost: z.string().describe("ghost id or species, e.g. syn-tunnel-wraith or tunnel-wraith") } },
    safe(async ({ ghost }: { ghost: string }) => {
      const g = pickGhost(ghosts(), ghost);
      return json({ id: g.id, name: g.name, species: g.species, provenance: g.provenance, capture: g.capture, fingerprint: fingerprint(g), note: "RTT is application-observed; outages are inferred from probe timeouts, not packet loss." });
    }),
  );

  server.registerTool(
    "release",
    {
      title: "Release a ghost",
      description: `Run control and haunted universes. target "lab" uses a HauntBench app in the deterministic engine; target "cli" drives a real local app through Playwright using ghost-trap.config.ts. ${VERDICT_NOTE}`,
      inputSchema: {
        ghost: z.string(),
        target: z.enum(["lab", "cli"]).default("lab"),
        app: z.string().optional().describe("HauntBench app id for target=lab: ghostcart | ghostdocs"),
        variant: z.enum(["vulnerable", "fixed"]).default("vulnerable"),
        preset: z.string().optional().describe("anchor preset id (lab)"),
        config: z.string().optional().describe("path to ghost-trap.config.ts (cli)"),
        journey: z.string().optional(),
        anchor: z.string().optional().describe("anchor name from the config (cli)"),
        offsetMs: z.number().default(40),
        durationMs: z.number().positive().optional(),
        seed: z.number().int().min(0).default(1),
      },
    },
    safe(async (a: { ghost: string; target: "lab" | "cli"; app?: string | undefined; variant: "vulnerable" | "fixed"; preset?: string | undefined; config?: string | undefined; journey?: string | undefined; anchor?: string | undefined; offsetMs: number; durationMs?: number | undefined; seed: number }) => {
      if (a.target === "lab") {
        const app = benchApp(a.app ?? "ghostcart");
        const all = ghosts();
        const g = pickGhost(all, a.ghost);
        const preset = app.anchorPresets.find((p) => p.id === (a.preset ?? app.anchorPresets[0]!.id));
        if (!preset) throw new Error(`unknown preset (have: ${app.anchorPresets.map((p) => p.id).join(", ")})`);
        const r = await runUniverses(app.variants[a.variant], app.journeys[a.journey ?? app.defaultJourney]!, presetHaunting(g, preset), { seed: a.seed, ghosts: all });
        return json({
          target: "lab",
          app: app.id,
          variant: a.variant,
          ghost: { id: g.id, provenance: g.provenance.kind },
          strike: preset.label,
          seed: a.seed,
          verdict: { control: r.control.verdict, haunted: r.haunted.verdict },
          invariants: r.haunted.invariants,
          lifecycle: r.haunted.lifecycle,
          divergences: r.divergences.slice(0, 20),
          note: VERDICT_NOTE,
        });
      }
      const cfg = await loadConfig(a.config ?? "ghost-trap.config.ts");
      const t = checkTarget(cfg.baseUrl, cfg.allowHosts ? { allowHosts: cfg.allowHosts } : {});
      if (!t.allowed) throw new Error(`${t.reason} (the MCP server never passes --i-own-this-target; add the host to allowHosts in your config)`);
      const all = loadGhosts(resolve(cfg.specimens ?? "ghostatlas/specimens"));
      const g = pickGhost(all, a.ghost);
      const anchorName = a.anchor ?? Object.keys(cfg.anchors)[0]!;
      const anchor = cfg.anchors[anchorName];
      if (!anchor) throw new Error(`unknown anchor ${anchorName}`);
      const { releaseReal } = await import("@ghost-trap/cli/adapter");
      const r = await releaseReal(cfg, a.journey ?? Object.keys(cfg.journeys)[0]!, [outageImpairment(g, anchor, a.offsetMs, a.durationMs ? { durationMs: a.durationMs } : {})], all);
      return json({ target: "cli", app: cfg.name, ghost: { id: g.id, provenance: g.provenance.kind }, ...r, note: VERDICT_NOTE });
    }),
  );

  server.registerTool(
    "sweep",
    { title: "Haunting Threshold sweep", description: `Map pass/fail/flaky over outage duration × offset from the anchor, vulnerable vs fixed, for a HauntBench app. ${VERDICT_NOTE}`, inputSchema: { app: z.string().default("ghostcart"), ghost: z.string().default("tunnel-wraith"), seed: z.number().int().min(0).default(1), repeats: z.number().int().min(1).max(20).default(5) } },
    safe(async (a: { app: string; ghost: string; seed: number; repeats: number }) => {
      const app = benchApp(a.app);
      const g = pickGhost(ghosts(), a.ghost);
      const o = { ghost: g, anchor: app.sweepAnchor, seed: a.seed, repeats: a.repeats, ...(app.sweepClients ? { clients: app.sweepClients } : {}) };
      const journey = app.journeys[app.defaultJourney]!;
      const v = await sweepThreshold(app.variants.vulnerable, journey, o);
      const f = await sweepThreshold(app.variants.fixed, journey, o);
      return json({ comparison: compareSweeps(v, f), maps: { vulnerable: asciiMap(v), fixed: asciiMap(f) }, failingCells: v.cells.filter((c) => c.status !== "pass"), note: VERDICT_NOTE });
    }),
  );

  server.registerTool(
    "exorcise",
    { title: "Exorcise", description: "Shrink a HauntBench failure to the minimal haunting that breaks the same invariant, and build an Exorcism Certificate (optionally written to `out`).", inputSchema: { app: z.string().default("ghostcart"), ghost: z.string().default("tunnel-wraith"), preset: z.string().optional(), seed: z.number().int().min(0).default(1), out: z.string().optional() } },
    safe(async (a: { app: string; ghost: string; preset?: string | undefined; seed: number; out?: string | undefined }) => {
      const app = benchApp(a.app);
      const all = ghosts();
      const g = pickGhost(all, a.ghost);
      const preset = app.anchorPresets.find((p) => p.id === (a.preset ?? app.anchorPresets[0]!.id));
      if (!preset) throw new Error("unknown preset");
      const journey = app.journeys[app.defaultJourney]!;
      const original = presetHaunting(g, preset);
      const r = await exorcise(app.variants.vulnerable, journey, original, { seed: a.seed, ghosts: all });
      const cert = await buildCertificate({ app: app.variants.vulnerable, alsoVerify: [app.variants.fixed], journey, seed: a.seed, ghosts: [g], original, minimal: r.minimal, invariantId: r.invariantId });
      if (a.out) writeFileSync(resolve(a.out), JSON.stringify(cert, null, 2));
      return json({
        invariantId: r.invariantId,
        minimal: r.minimal.map((i) => ({ ...i, appMs: Math.round(impairmentMs(i)) })),
        steps: r.steps.map((s) => `${s.kind}: ${s.description}`),
        reproduction: r.reproduction,
        certificate: { id: cert.id, verification: cert.verification, written: a.out ?? null },
        note: VERDICT_NOTE,
      });
    }),
  );

  server.registerTool(
    "get_certificate",
    { title: "Read a certificate", description: "Validate and summarise an Exorcism Certificate file.", inputSchema: { path: z.string() } },
    safe(async ({ path }: { path: string }) => {
      const p = parseCertificate(readFileSync(resolve(path), "utf8"));
      if (!p.ok) throw new Error(`invalid certificate: ${p.errors.slice(0, 5).join("; ")}`);
      const c = p.value;
      return json({ id: c.id, app: c.app, variant: c.variant, invariant: c.invariant, verdict: c.verdict, minimal: c.haunting.minimal, verification: c.verification, ghosts: c.ghosts.map((g) => ({ id: g.id, provenance: g.provenance })), scope: c.scope });
    }),
  );

  server.registerTool(
    "ward",
    { title: "Ward", description: `Re-run a certificate's minimal haunting against a variant. returned=true means the ghost came back; vouches=false with verdict "unarmed" means the haunting no longer applies to this build, so it proves nothing. ${VERDICT_NOTE}`, inputSchema: { path: z.string(), variant: z.enum(["vulnerable", "fixed"]).default("fixed") } },
    safe(async ({ path, variant }: { path: string; variant: "vulnerable" | "fixed" }) => {
      const p = parseCertificate(readFileSync(resolve(path), "utf8"));
      if (!p.ok) throw new Error(`invalid certificate: ${p.errors.slice(0, 5).join("; ")}`);
      const r = await replayCertificate(p.value, benchApp(p.value.app).variants[variant]);
      return json({ certificate: p.value.id, variant, ...r, returned: r.verdict === "fail", vouches: r.verdict === "pass", scope: p.value.scope, note: VERDICT_NOTE });
    }),
  );

  return server;
}

export async function serveStdio() {
  await createServer().connect(new StdioServerTransport());
  console.error("ghost-trap MCP server ready (stdio)");
}
