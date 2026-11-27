import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { runUniverse, runUniverses } from "./universe.js";
import { hauntingArb, ledgerApp, ledgerJourney } from "./testing/fixtures.js";

const app = ledgerApp();
const RUNS = { numRuns: 200 };

describe("replay-engine properties (lifecycle, anchors, universes)", () => {
  it("P1 determinism", async () => {
    // Feature: replay-engine, Property 1: Determinism — Validates: Requirements 3.1, 6.2
    await fc.assert(
      fc.asyncProperty(hauntingArb, fc.nat(), async ({ ghost, haunting }, seed) => {
        const opts = { seed, ghosts: { [ghost.id]: ghost }, snapshots: true };
        const a = await runUniverses(app, ledgerJourney, haunting, opts);
        const b = await runUniverses(app, ledgerJourney, haunting, opts);
        expect(b).toEqual(a);
      }),
      { numRuns: 100 },
    );
  });

  it("P2 control universe is clean", async () => {
    // Feature: replay-engine, Property 2: Control universe is clean — Validates: Requirements 1.4, 3.1
    await fc.assert(
      fc.asyncProperty(fc.nat(), async (seed) => {
        const r = await runUniverse(app, ledgerJourney, [], { seed, ghosts: {} });
        expect(r.journeyCompleted).toBe(true);
        expect(r.lifecycle.length).toBeGreaterThan(0);
        for (const rec of r.lifecycle) expect(rec.outcome).toBe("delivered");
        expect(r.verdict).toBe("pass");
      }),
      RUNS,
    );
  });

  it("P3 pre-send/pre-commit outages never mutate server state", async () => {
    // Feature: replay-engine, Property 3: Pre-send/pre-commit outages never mutate server state — Validates: Requirements 1.1, 1.3
    await fc.assert(
      fc.asyncProperty(hauntingArb, fc.nat(), async ({ ghost, haunting }, seed) => {
        const { haunted } = await runUniverses(app, ledgerJourney, haunting, { seed, ghosts: { [ghost.id]: ghost } });
        for (const rec of haunted.lifecycle) {
          if (rec.outcome === "pre-send" || rec.outcome === "dropped-before-commit") expect(rec.commitCount).toBe(0);
        }
        // The server mutates only at commit, so its writes are exactly the committed requests.
        const commits = haunted.lifecycle.reduce((n, r) => n + r.commitCount, 0);
        expect(haunted.server.writes.length).toBe(commits);
      }),
      RUNS,
    );
  });

  it("P4 phantom means committed", async () => {
    // Feature: replay-engine, Property 4: Phantom means committed — Validates: Requirements 1.2
    await fc.assert(
      fc.asyncProperty(hauntingArb, fc.nat(), async ({ ghost, haunting }, seed) => {
        const { haunted } = await runUniverses(app, ledgerJourney, haunting, { seed, ghosts: { [ghost.id]: ghost } });
        const delivered = haunted.lifecycle.filter((r) => r.outcome === "delivered").length;
        expect(haunted.anchors.filter((a) => a.type === "response:deliver").length).toBe(delivered);
        for (const rec of haunted.lifecycle.filter((r) => r.outcome === "phantom")) {
          expect(rec.commitCount).toBe(1);
          expect(rec.committedAt).toBeDefined();
          expect(rec.endedAt!).toBeGreaterThanOrEqual(rec.committedAt!);
        }
      }),
      RUNS,
    );
  });

  it("P5 unarmed is never a pass", async () => {
    // Feature: replay-engine, Property 5: Unarmed is never a pass — Validates: Requirements 2.3
    await fc.assert(
      fc.asyncProperty(hauntingArb, fc.nat(), async ({ ghost, haunting }, seed) => {
        const withDud = [...haunting, { ...haunting[0]!, anchor: { type: "mark" as const, name: "never-fires" } }];
        const { haunted } = await runUniverses(app, ledgerJourney, withDud, { seed, ghosts: { [ghost.id]: ghost } });
        expect(haunted.impairments[withDud.length - 1]!.status).toBe("unarmed");
        expect(haunted.verdict).not.toBe("pass");
      }),
      RUNS,
    );
  });
});
