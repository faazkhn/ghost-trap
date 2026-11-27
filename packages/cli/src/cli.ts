import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Command } from "commander";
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
  type SweepResult,
} from "@ghost-trap/engine";
import { ghostcart } from "@ghost-trap/ghostcart";
import { ghostdocs } from "@ghost-trap/ghostdocs";
import { ghostchat } from "@ghost-trap/ghostchat";
import { CONFIG_TEMPLATE, loadConfig, loadGhosts, pickGhost } from "./config.js";
import { checkTarget } from "./safety.js";

const BENCH: Record<string, BenchApp> = { ghostcart, ghostdocs, ghostchat };
const ATLAS_DIR = fileURLToPath(new URL("../../../ghostatlas/specimens/", import.meta.url));

const benchApp = (id: string): BenchApp => {
  const a = BENCH[id];
  if (!a) throw new Error(`unknown HauntBench app "${id}" (have: ${Object.keys(BENCH).join(", ")})`);
  return a;
};
const variantOf = (v: string) => {
  if (v !== "vulnerable" && v !== "fixed") throw new Error(`--variant must be vulnerable or fixed`);
  return v;
};
const int = (v: string) => {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`not a number: ${v}`);
  return n;
};

function table(rows: string[][]): string {
  const w = rows[0]!.map((_, i) => Math.max(...rows.map((r) => (r[i] ?? "").length)));
  return rows.map((r) => r.map((c, i) => c.padEnd(w[i]!)).join("  ")).join("\n");
}

export function asciiMap(s: SweepResult): string {
  const glyph = { pass: "·", fail: "█", flaky: "▒", unarmed: "?" } as const;
  const lines = [...s.grid.outageMs].reverse().map((o) => `${String(o).padStart(6)} ms │ ${s.grid.offsetMs.map((off) => glyph[s.cells.find((c) => c.outageMs === o && c.offsetMs === off)!.status]).join(" ")}`);
  lines.push(`${" ".repeat(9)}└${"──".repeat(s.grid.offsetMs.length)}`);
  lines.push(`${" ".repeat(11)}offset ${s.grid.offsetMs[0]} … ${s.grid.offsetMs[s.grid.offsetMs.length - 1]} ms from anchor   (· pass  █ fail  ▒ flaky  ? unarmed)`);
  return lines.join("\n");
}

export function buildProgram(): Command {
  const program = new Command("ghost-trap").description("Catch real-world network ghosts. Discover invisible bugs. Exorcise them permanently.").showHelpAfterError();

  program
    .command("init")
    .description("scaffold ghost-trap.config.ts")
    .option("--force", "overwrite an existing config")
    .action((o: { force?: boolean }) => {
      const p = resolve("ghost-trap.config.ts");
      if (existsSync(p) && !o.force) throw new Error(`${p} exists (use --force)`);
      writeFileSync(p, CONFIG_TEMPLATE);
      console.log(`wrote ${p}`);
    });

  program
    .command("list")
    .description("list specimens")
    .option("--specimens <dir>", "specimen directory", ATLAS_DIR)
    .action((o: { specimens: string }) => {
      const rows = Object.values(loadGhosts(o.specimens)).map((g) => [g.id, g.species ?? "-", g.provenance.kind.toUpperCase(), `${(g.capture.durationMs / 1000).toFixed(1)} s`, g.name]);
      console.log(rows.length ? table([["id", "species", "provenance", "duration", "name"], ...rows]) : "no specimens");
    });

  program
    .command("release <ghost>")
    .description("release a ghost against a journey: control vs haunted universes, judged by invariants")
    .option("--journey <name>", "journey name")
    .option("--anchor <name>", "anchor name from the config (real app) or preset id (--lab)")
    .option("--offset <ms>", "outage start relative to the anchor", int, 40)
    .option("--duration <ms>", "stretch the ghost's longest outage to this length", int)
    .option("--config <path>", "config file", "ghost-trap.config.ts")
    .option("--lab <app>", "run against a HauntBench app in the deterministic engine instead of a real browser")
    .option("--variant <v>", "HauntBench variant (with --lab)", "vulnerable")
    .option("--seed <n>", "seed", int, 1)
    .option("--headed", "show the browser")
    .option("--json", "print JSON")
    .option("--i-own-this-target", "allow a non-local baseUrl you own or are authorised to test")
    .action(async (ghostKey: string, o: Record<string, any>) => {
      if (o.lab) {
        const app = benchApp(o.lab);
        const ghosts = loadGhosts(ATLAS_DIR);
        const ghost = pickGhost(ghosts, ghostKey);
        const preset = app.anchorPresets.find((p) => p.id === (o.anchor ?? app.anchorPresets[0]!.id));
        if (!preset) throw new Error(`unknown preset ${o.anchor} (have: ${app.anchorPresets.map((p) => p.id).join(", ")})`);
        const r = await runUniverses(app.variants[variantOf(o.variant)], app.journeys[o.journey ?? app.defaultJourney]!, presetHaunting(ghost, preset), { seed: o.seed, ghosts });
        if (o.json) return console.log(JSON.stringify({ control: r.control.invariants, haunted: r.haunted.invariants, lifecycle: r.haunted.lifecycle }, null, 2));
        console.log(`${app.title} (${o.variant}) · ${ghost.id} [${ghost.provenance.kind}] · ${preset.label} · seed ${o.seed} · deterministic engine\n`);
        console.log(table([["invariant", "control", "haunted"], ...r.control.invariants.map((c, i) => [c.id, c.status, r.haunted.invariants[i]!.status])]));
        for (const v of r.haunted.invariants.filter((x) => x.violation)) console.log(`\n✕ ${v.id}\n  app says: ${v.violation!.claim ?? "-"}\n  evidence: ${v.violation!.evidence ?? v.violation!.message}`);
        return;
      }
      const cfg = await loadConfig(o.config);
      const target = checkTarget(cfg.baseUrl, { iOwnThisTarget: !!o.iOwnThisTarget, ...(cfg.allowHosts ? { allowHosts: cfg.allowHosts } : {}) });
      if (!target.allowed) throw new Error(target.reason);
      const ghosts = loadGhosts(resolve(cfg.specimens ?? "ghostatlas/specimens"));
      const ghost = pickGhost(ghosts, ghostKey);
      const journey = o.journey ?? Object.keys(cfg.journeys)[0]!;
      const anchorName = o.anchor ?? Object.keys(cfg.anchors)[0];
      const anchor = anchorName ? cfg.anchors[anchorName] : undefined;
      if (!anchor) throw new Error(`unknown anchor "${anchorName}" (config has: ${Object.keys(cfg.anchors).join(", ")})`);
      const haunting = [outageImpairment(ghost, anchor, o.offset, o.duration ? { durationMs: o.duration } : {})];
      const { releaseReal } = await import("./adapter.js");
      const r = await releaseReal(cfg, journey, haunting, ghosts, { headed: !!o.headed });
      if (o.json) return console.log(JSON.stringify(r, null, 2));
      console.log(`${cfg.name} · journey ${journey} · ${ghost.id} [${ghost.provenance.kind}] longest outage${o.duration ? ` stretched to ${o.duration} ms` : ""}, ${o.offset} ms after ${anchorName} · real browser, real clock\n`);
      console.log(table([["invariant", "control", "haunted"], ...r.control.invariants.map((c, i) => [c.id, c.status, r.haunted.invariants[i]!.status])]));
      console.log(`\nhaunted requests: ${r.haunted.records.map((x) => `${x.route} ${x.outcome}${x.commitApproximate ? " (commit ≈ response time)" : ""}`).join(" · ") || "none"}`);
      if (r.haunted.impairments.includes("unarmed")) console.log("⚠ the anchor never fired: this run is unarmed and is not a pass");
      for (const v of r.haunted.invariants.filter((x) => x.violation)) console.log(`\n✕ ${v.id}\n  app says: ${v.violation!.claim ?? "-"}\n  evidence: ${v.violation!.evidence ?? v.violation!.message}`);
      if (r.control.verdict === "fail") console.log("\n⚠ the CONTROL universe failed too: the invariant or the reset hook is wrong, not the network.");
    });

  program
    .command("sweep")
    .description("Haunting Threshold map for a HauntBench app (vulnerable vs fixed)")
    .requiredOption("--lab <app>", "HauntBench app")
    .option("--ghost <id>", "ghost id or species", "tunnel-wraith")
    .option("--seed <n>", "seed", int, 1)
    .option("--json", "print JSON")
    .action(async (o: { lab: string; ghost: string; seed: number; json?: boolean }) => {
      const app = benchApp(o.lab);
      const ghost = pickGhost(loadGhosts(ATLAS_DIR), o.ghost);
      const opts = { ghost, anchor: app.sweepAnchor, seed: o.seed, ...(app.sweepClients ? { clients: app.sweepClients } : {}) };
      const journey = app.journeys[app.defaultJourney]!;
      const v = await sweepThreshold(app.variants.vulnerable, journey, opts);
      const f = await sweepThreshold(app.variants.fixed, journey, opts);
      const c = compareSweeps(v, f);
      if (o.json) return console.log(JSON.stringify({ vulnerable: v, fixed: f, comparison: c }, null, 2));
      console.log(`vulnerable\n${asciiMap(v)}\n\nfixed\n${asciiMap(f)}\n\nsafe region grew by ${c.grewBy} cells · regressions ${c.regressions}`);
    });

  program
    .command("exorcise")
    .description("shrink a HauntBench failure to the minimal haunting and write an Exorcism Certificate")
    .requiredOption("--lab <app>", "HauntBench app")
    .option("--ghost <id>", "ghost id or species", "tunnel-wraith")
    .option("--preset <id>", "anchor preset")
    .option("--seed <n>", "seed", int, 1)
    .option("--out <file>", "certificate path")
    .action(async (o: { lab: string; ghost: string; preset?: string; seed: number; out?: string }) => {
      const app = benchApp(o.lab);
      const ghosts = loadGhosts(ATLAS_DIR);
      const ghost = pickGhost(ghosts, o.ghost);
      const preset = app.anchorPresets.find((p) => p.id === (o.preset ?? app.anchorPresets[0]!.id))!;
      const journey = app.journeys[app.defaultJourney]!;
      const original = presetHaunting(ghost, preset);
      const r = await exorcise(app.variants.vulnerable, journey, original, { seed: o.seed, ghosts, onStep: (s) => console.log(`  ${s.kind.padEnd(6)} ${s.description}`) });
      for (const i of r.minimal) console.log(`\nminimal haunting: ${Math.round(impairmentMs(i))} ms outage, ${Math.round(i.offsetMs)} ms after ${i.anchor.type} ${i.anchor.route ?? i.anchor.name ?? ""} · breaks ${r.invariantId} in ${r.reproduction.failures}/${r.reproduction.runs} runs`);
      const cert = await buildCertificate({ app: app.variants.vulnerable, alsoVerify: [app.variants.fixed], journey, seed: o.seed, ghosts: [ghost], original, minimal: r.minimal, invariantId: r.invariantId });
      const out = o.out ?? `${cert.id}.cert.json`;
      writeFileSync(out, JSON.stringify(cert, null, 2));
      console.log(`wrote ${out}`);
    });

  program
    .command("ward <certificate>")
    .description("re-run a certificate's minimal haunting; exits 1 if the ghost returns (CI)")
    .option("--variant <v>", "HauntBench variant to verify", "fixed")
    .action(async (file: string, o: { variant: string }) => {
      const parsed = parseCertificate(readFileSync(file, "utf8"));
      if (!parsed.ok) throw new Error(`invalid certificate: ${parsed.errors.slice(0, 3).join("; ")}`);
      const cert = parsed.value;
      const r = await replayCertificate(cert, benchApp(cert.app).variants[variantOf(o.variant)]);
      console.log(`${cert.id} · ${cert.app} (${o.variant}) · ${cert.invariant.id}: ${r.failures}/${r.runs} runs failed, ${r.unarmed} unarmed → ${r.verdict.toUpperCase()}`);
      console.log(`scope: ${cert.scope}`);
      if (r.verdict === "fail") {
        console.error(`✕ the ghost returned: ${cert.invariant.id} broke again`);
        process.exitCode = 1;
      } else if (r.verdict === "unarmed") {
        // The haunting no longer applies (e.g. the anchored route was renamed): nothing was proven.
        console.error("⚠ unarmed: the certificate's haunting never fully fired against this build, so it cannot vouch for it. Re-record the certificate.");
        process.exitCode = 1;
      }
    });

  return program;
}

export async function main(argv = process.argv) {
  try {
    await buildProgram().parseAsync(argv);
  } catch (e) {
    console.error(`ghost-trap: ${(e as Error).message}`);
    process.exitCode = 2;
  }
}
