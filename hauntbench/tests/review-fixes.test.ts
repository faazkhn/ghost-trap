// Regression tests for the final whole-branch review findings (2026-11-27).
import { describe, expect, it } from "vitest";
import { buildCertificate, outageImpairment, presetHaunting, replayCertificate, runUniverses, type Certificate } from "@ghost-trap/engine";
import { ghostcart } from "@ghost-trap/ghostcart";
import { loadSpecimens } from "../src/specimens.js";

const ghosts = loadSpecimens();
const wraith = ghosts["syn-tunnel-wraith"]!;
const journey = ghostcart.journeys.checkout!;
const phantom = ghostcart.anchorPresets[0]!;

async function cert(): Promise<Certificate> {
  const h = [outageImpairment(wraith, phantom.anchor, 0, { durationMs: 800 })];
  return buildCertificate({ app: ghostcart.variants.vulnerable, alsoVerify: [ghostcart.variants.fixed], journey, seed: 1, ghosts: [wraith], original: h, minimal: h, invariantId: "one-order-per-checkout", runs: 3 });
}

describe("review: certificate replay never counts an unarmed haunting as a pass", () => {
  it("anchor that no longer fires → unarmed, not pass (ward must not go green)", async () => {
    const c = await cert();
    const moved = { ...c, haunting: { ...c.haunting, minimal: c.haunting.minimal.map((i) => ({ ...i, anchor: { ...i.anchor, route: "POST /orders/v2" } })) } };
    const r = await replayCertificate(moved, ghostcart.variants.vulnerable);
    expect(r.verdict).toBe("unarmed");
    expect(r.reproduced).toBe(false);
  });
  it("unknown invariant id is rejected", async () => {
    const c = await cert();
    await expect(replayCertificate({ ...c, invariant: { ...c.invariant, id: "one-order-per-checkuot" } }, ghostcart.variants.vulnerable)).rejects.toThrow(/invariant/);
  });
});

describe("review: placement honesty", () => {
  it("a window that ends before the run starts is unarmed, not armed", async () => {
    const h = [outageImpairment(wraith, { type: "journey:start" }, -400, { durationMs: 300 })];
    const r = await runUniverses(ghostcart.variants.vulnerable, journey, h, { seed: 1, ghosts });
    expect(r.haunted.impairments[0]!.status).toBe("unarmed");
    expect(r.haunted.verdict).toBe("unarmed");
  });
  it("control-timed placement is reported unarmed when the haunted universe drifted before the strike", async () => {
    const polter = ghosts["syn-stadium-poltergeist"]!;
    const slow = { ghostId: polter.id, window: { fromMs: 0, toMs: 20_000 }, anchor: { type: "journey:start" as const }, offsetMs: 0 };
    const strike = outageImpairment(wraith, { type: "request:start", route: "POST /orders" }, -200, { durationMs: 400 });
    for (const seed of [1, 2, 3]) {
      const r = await runUniverses(ghostcart.variants.vulnerable, journey, [slow, strike], { seed, ghosts });
      const hitOrders = r.haunted.lifecycle.some((l) => l.route === "POST /orders" && l.outcome !== "delivered");
      // Either the strike really hit POST /orders, or it is honestly reported as not armed.
      expect(hitOrders || r.haunted.impairments[1]!.status === "unarmed").toBe(true);
    }
  });
  it("lab presets with a negative lead strike the anchored request", async () => {
    const pre = ghostcart.anchorPresets.find((p) => p.id === "pre-send")!;
    for (const g of Object.values(ghosts)) {
      const r = await runUniverses(ghostcart.variants.vulnerable, journey, presetHaunting(g, pre), { seed: 1, ghosts });
      expect(r.haunted.lifecycle.find((l) => l.route === "POST /orders")!.outcome).toBe("pre-send");
    }
  });
});
