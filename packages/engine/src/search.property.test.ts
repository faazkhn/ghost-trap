import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { compileTimeline, GhostSchema, type Ghost, type MutationOp } from "@ghost-trap/ghost-format";
import { anyGhostArb } from "@ghost-trap/ghost-format/testing";
import { mutate, rederive } from "./mutations.js";
import { classifyCell, sweepThreshold } from "./sweep.js";
import { exorcise, sizeOf } from "./shrink.js";
import { buildCertificate, parseCertificate, replayCertificate } from "./certificate.js";
import { runUniverses } from "./universe.js";
import { hash32 } from "./ports.js";
import { hauntingArb, ledgerApp, ledgerJourney } from "./testing/fixtures.js";

const opSpecArb = fc.record({
  kind: fc.constantFrom("split", "stretch", "shift", "fuse", "intensify", "resample"),
  u: fc.double({ min: 0, max: 1, noNaN: true }),
  part: fc.constantFrom(0, 1),
});

/** Apply generated op specs to a root, converting fractions into valid absolute params. */
function chain(root: Ghost, partner: Ghost, specs: { kind: string; u: number; part: number }[], seed: number) {
  const pool: Record<string, Ghost> = { [root.id]: root, [partner.id]: partner };
  const lookup = (id: string) => pool[id];
  let cur = root;
  for (const s of specs) {
    const D = cur.capture.durationMs;
    const op: MutationOp | undefined =
      s.kind === "split" ? (D >= 2 ? { op: "split", params: { atMs: 1 + Math.floor(s.u * (D - 2)), part: s.part } } : undefined)
      : s.kind === "stretch" ? { op: "stretch", params: { factor: 0.5 + s.u * 3 } }
      : s.kind === "shift" ? { op: "shift", params: { ms: Math.round(s.u * D) } }
      : s.kind === "fuse" ? { op: "fuse", params: { with: partner.id } }
      : s.kind === "intensify" ? { op: "intensify", params: { factor: 1 + s.u * 4, spread: s.u } }
      : { op: "resample", params: { stepMs: 10 + Math.round(s.u * 200) } };
    if (!op) continue;
    try {
      cur = mutate(cur, op, { seed, lookup });
    } catch (e) {
      if (e instanceof RangeError) continue; // e.g. a split part with no samples: not a valid mutation
      throw e;
    }
    pool[cur.id] = cur;
  }
  return { cur, lookup };
}

// Chains start from real roots: a generated "mutated" ghost has made-up lineage that cannot re-derive.
const rootArb = anyGhostArb.filter((g) => g.provenance.kind !== "mutated");
const rootsArb = fc.tuple(rootArb, rootArb).filter(([a, b]) => a.id !== b.id);

describe("replay-engine properties (mutations, sweep, shrink, certificates)", () => {
  it("P6 mutation lineage re-derives", () => {
    // Feature: replay-engine, Property 6: Mutation lineage re-derives — Validates: Requirements 5.2
    fc.assert(
      fc.property(rootsArb, fc.array(opSpecArb, { minLength: 1, maxLength: 5 }), fc.nat(), ([root, partner], specs, seed) => {
        const { cur, lookup } = chain(root, partner, specs, seed);
        if (cur.provenance.kind !== "mutated") return;
        expect(rederive(cur, lookup)).toEqual(cur);
      }),
      { numRuns: 200 },
    );
  });

  it("P7 mutations stay in bounds", () => {
    // Feature: replay-engine, Property 7: Mutations stay in bounds — Validates: Requirements 5.3
    fc.assert(
      fc.property(rootsArb, fc.array(opSpecArb, { minLength: 1, maxLength: 5 }), fc.nat(), ([root, partner], specs, seed) => {
        const { cur } = chain(root, partner, specs, seed);
        expect(GhostSchema.safeParse(cur).success).toBe(true);
        const tl = compileTimeline(cur);
        for (const s of tl.segments) {
          expect(s.latencyMs).toBeGreaterThanOrEqual(0);
          expect(s.from).toBeGreaterThanOrEqual(0);
          expect(s.to).toBeLessThanOrEqual(cur.capture.durationMs);
        }
      }),
      { numRuns: 200 },
    );
  });

  it("P8 sweep classification", async () => {
    // Feature: replay-engine, Property 8: Sweep classification — Validates: Requirements 6.1
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 20 }).chain((n) => fc.tuple(fc.constant(n), fc.integer({ min: 0, max: n }))), ([n, f]) => {
        const s = classifyCell(f, n);
        expect(s === "pass").toBe(f === 0);
        expect(s === "fail").toBe(f === n);
        expect(s === "flaky").toBe(f > 0 && f < n);
      }),
      { numRuns: 1000 },
    );
    // And a real sweep's cells agree with their own counts.
    await fc.assert(
      fc.asyncProperty(hauntingArb, fc.nat(), async ({ ghost }, seed) => {
        const r = await sweepThreshold(ledgerApp(), ledgerJourney, { ghost, anchor: { type: "server:commit" }, seed, repeats: 3, grid: { outageMs: [100, 900], offsetMs: [-100, 0, 60] } });
        for (const c of r.cells) {
          expect(c.status).toBe(classifyCell(c.failures, c.repeats, c.unarmed));
          expect(c.rate).toBe(c.failures / c.repeats);
        }
      }),
      { numRuns: 20 },
    );
  });

  it("P9 shrunk failure keeps its identity", async () => {
    // Feature: replay-engine, Property 9: Shrunk failure keeps its identity — Validates: Requirements 7.1, 7.2
    const app = ledgerApp();
    await fc.assert(
      fc.asyncProperty(hauntingArb, fc.nat(), async ({ ghost, haunting }, seed) => {
        const ghosts = { [ghost.id]: ghost };
        const first = await runUniverses(app, ledgerJourney, haunting, { seed, ghosts });
        fc.pre(first.haunted.verdict === "fail");
        const id = first.haunted.failedInvariantIds[0]!;
        const r = await exorcise(app, ledgerJourney, haunting, { seed, ghosts, invariantId: id, k: 3, verifyRuns: 3, maxCandidates: 60 });
        expect(r.invariantId).toBe(id);
        expect(r.reproduction.failures).toBeGreaterThan(0);
        const before = sizeOf(haunting);
        expect(r.size.after.impairments).toBeLessThanOrEqual(before.impairments);
        expect(r.size.after.windowMs).toBeLessThanOrEqual(before.windowMs + 1e-9);
        // Every shrunk window must still be a well-formed window of the ghost.
        for (const imp of r.minimal) {
          expect(imp.window.fromMs).toBeLessThanOrEqual(imp.window.toMs);
          expect(imp.window.fromMs).toBeGreaterThanOrEqual(0);
        }
        let reproduced = false;
        for (let i = 0; i < 3 && !reproduced; i++) {
          const u = await runUniverses(app, ledgerJourney, r.minimal, { seed: i === 0 ? seed : hash32(`verify#${i}`, seed), ghosts });
          reproduced = u.haunted.failedInvariantIds.includes(id);
        }
        expect(reproduced).toBe(true);
      }),
      { numRuns: 25 },
    );
  });

  it("P10 certificate round trip and replay", async () => {
    // Feature: replay-engine, Property 10: Certificate round trip and replay — Validates: Requirements 8.2, 8.3
    const app = ledgerApp();
    await fc.assert(
      fc.asyncProperty(hauntingArb, fc.nat(), async ({ ghost, haunting }, seed) => {
        const ghosts = { [ghost.id]: ghost };
        const u = await runUniverses(app, ledgerJourney, haunting, { seed, ghosts });
        const cert = await buildCertificate({ app, journey: ledgerJourney, seed, ghosts: [ghost], original: haunting, minimal: haunting, invariantId: "at-most-one-write-per-intent", runs: 3 });
        if (u.haunted.verdict === "fail") expect(cert.verdict).toBe("fail");
        const parsed = parseCertificate(JSON.stringify(cert));
        expect(parsed.ok).toBe(true);
        if (!parsed.ok) return;
        expect(parsed.value).toEqual(cert);
        const replay = await replayCertificate(parsed.value, app);
        expect(replay.reproduced).toBe(true);
        expect(replay.verdict).toBe(cert.verdict);
      }),
      { numRuns: 50 },
    );
  });
});
