import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { buildCertificate, exorcise, parseCertificate, presetHaunting, replayCertificate, runUniverses } from "@ghost-trap/engine";
import { APPS, ATLAS } from "./data.js";
import { regressionTest } from "./pages/Ward.js";

const appArb = fc.constantFrom(...APPS);
const ghostArb = fc.constantFrom(...ATLAS.ghosts);

describe("haunted-lab properties", () => {
  it("P1 lab determinism", async () => {
    // Feature: haunted-lab, Property 1: Lab determinism — Validates: Requirements 2.4
    await fc.assert(
      fc.asyncProperty(appArb, ghostArb, fc.constantFrom("vulnerable" as const, "fixed" as const), fc.nat(), fc.nat(5), async (app, ghost, variant, seed, p) => {
        const preset = app.anchorPresets[p % app.anchorPresets.length]!;
        const release = () => runUniverses(app.variants[variant], app.journeys[app.defaultJourney]!, presetHaunting(ghost, preset), { seed, ghosts: { [ghost.id]: ghost }, snapshots: true });
        const a = await release();
        const b = await release();
        expect(b.haunted.snapshots).toEqual(a.haunted.snapshots);
        expect(b.control.snapshots).toEqual(a.control.snapshots);
        expect(b.haunted.invariants).toEqual(a.haunted.invariants);
      }),
      { numRuns: 40 },
    );
  });

  it("P3 certificate import replays", async () => {
    // Feature: haunted-lab, Property 3: Certificate import replays — Validates: Requirements 5.2
    await fc.assert(
      fc.asyncProperty(appArb, ghostArb, fc.integer({ min: 1, max: 50 }), async (app, ghost, seed) => {
        const journey = app.journeys[app.defaultJourney]!;
        const ghosts = { [ghost.id]: ghost };
        const original = presetHaunting(ghost, app.anchorPresets[0]!);
        const u = await runUniverses(app.variants.vulnerable, journey, original, { seed, ghosts });
        fc.pre(u.haunted.verdict === "fail");
        const ex = await exorcise(app.variants.vulnerable, journey, original, { seed, ghosts, maxCandidates: 80 });
        const cert = await buildCertificate({ app: app.variants.vulnerable, alsoVerify: [app.variants.fixed], journey, seed, ghosts: [ghost], original, minimal: ex.minimal, invariantId: ex.invariantId, runs: 5 });
        // Export → import, exactly as the Ward page does.
        const imported = parseCertificate(JSON.parse(JSON.stringify(cert)));
        expect(imported.ok).toBe(true);
        if (!imported.ok) return;
        const again = await replayCertificate(imported.value, app.variants.vulnerable);
        expect(again.reproduced).toBe(true);
        expect(again.verdict).toBe(cert.verdict);
        expect((await replayCertificate(imported.value, app.variants.fixed)).verdict).toBe("pass");
      }),
      { numRuns: 12 },
    );
  }, 120_000);

  it("exports a regression test that names the certificate and the fixed build", async () => {
    const app = APPS[0]!;
    const ghost = ATLAS.ghosts[0]!;
    const h = presetHaunting(ghost, app.anchorPresets[0]!);
    const cert = await buildCertificate({ app: app.variants.vulnerable, journey: app.journeys[app.defaultJourney]!, seed: 1, ghosts: [ghost], original: h, minimal: h, invariantId: app.variants.vulnerable.invariants[0]!.id, runs: 1 });
    const t = regressionTest(cert);
    expect(t).toContain(`${cert.id}.cert.json`);
    expect(t).toContain(`${app.id}.variants.fixed`);
  });
});
