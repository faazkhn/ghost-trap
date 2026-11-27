// Feature: haunted-lab, Property 2: Fixed variants survive the default sweep — Validates: Requirements 1.2–1.4, 3.2
// If this fails, the fix or the invariant is wrong: investigate, never weaken the invariant to pass.
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { DEFAULT_GRID, sweepThreshold } from "@ghost-trap/engine";
import { BENCH_APPS, loadSpecimens } from "../src/specimens.js";

const ghosts = Object.values(loadSpecimens());

describe("HauntBench: default Haunting Threshold sweep", () => {
  for (const app of BENCH_APPS) {
    it(`${app.id}: fixed has 0 fail / 0 flaky cells, vulnerable has ≥ 1 fail cell, for every bundled specimen`, async () => {
      // The property quantifies over specimens and sweep seeds; fast-check picks the seeds.
      await fc.assert(
        fc.asyncProperty(fc.constantFrom(...ghosts), fc.nat(), async (ghost, seed) => {
          const journey = app.journeys[app.defaultJourney]!;
          const o = { ghost, anchor: app.sweepAnchor, seed, grid: DEFAULT_GRID, ...(app.sweepClients ? { clients: app.sweepClients } : {}) };
          const fixed = await sweepThreshold(app.variants.fixed, journey, o);
          const vuln = await sweepThreshold(app.variants.vulnerable, journey, o);
          expect(fixed.controlFailures).toBe(0);
          expect(vuln.controlFailures).toBe(0);
          expect(fixed.cells.filter((c) => c.status === "fail" || c.status === "flaky")).toEqual([]);
          expect(vuln.cells.some((c) => c.status === "fail")).toBe(true);
        }),
        { numRuns: 6 },
      );
    }, 120_000);
  }
});
