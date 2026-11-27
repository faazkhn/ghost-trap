// replay-engine task 5 checkpoint: a phantom response on POST /orders duplicates the order in the
// vulnerable GhostCart and not in the fixed one. Same for GhostDocs' planted bug.
import { describe, expect, it } from "vitest";
import { outageImpairment, presetHaunting, runUniverses } from "@ghost-trap/engine";
import { ghostcart } from "@ghost-trap/ghostcart";
import { ghostdocs } from "@ghost-trap/ghostdocs";
import { loadSpecimens } from "../src/specimens.js";

const ghosts = loadSpecimens();
const wraith = ghosts["syn-tunnel-wraith"]!;

describe("checkpoint: phantom response on POST /orders", () => {
  const phantom = ghostcart.anchorPresets.find((p) => p.id === "phantom")!;
  const journey = ghostcart.journeys.checkout!;
  const shortOutage = [outageImpairment(wraith, phantom.anchor, phantom.offsetMs, { durationMs: 800 })];

  it("vulnerable: the retry after a phantom response places a second order", async () => {
    const r = await runUniverses(ghostcart.variants.vulnerable, journey, shortOutage, { seed: 1, ghosts });
    expect(r.control.verdict).toBe("pass");
    expect(r.haunted.lifecycle.some((l) => l.outcome === "phantom")).toBe(true);
    expect(r.haunted.server.orders.length).toBe(2);
    expect(r.haunted.failedInvariantIds).toContain("one-order-per-checkout");
    const v = r.haunted.invariants.find((i) => i.id === "one-order-per-checkout")!.violation!;
    expect(v.claim).toContain("Order placed ✓");
    expect(v.evidence).toContain("card charged 2 times");
  });

  it("vulnerable: the lab's default Release (whole tunnel outage, 40 ms after commit) charges twice", async () => {
    const r = await runUniverses(ghostcart.variants.vulnerable, journey, presetHaunting(wraith, phantom), { seed: 1, ghosts });
    expect(r.haunted.clients.shopper!.status).toBe("placed");
    expect(r.haunted.server.charges.length).toBe(2);
    expect(r.haunted.failedInvariantIds).toContain("one-order-per-checkout");
  });

  it("vulnerable: an outage longer than every retry says 'failed' while the card was charged", async () => {
    const long = [outageImpairment(wraith, phantom.anchor, phantom.offsetMs, { durationMs: 8000 })];
    const r = await runUniverses(ghostcart.variants.vulnerable, journey, long, { seed: 1, ghosts });
    expect(r.haunted.clients.shopper!.status).toBe("failed");
    expect(r.haunted.failedInvariantIds).toEqual(["ui-matches-ledger"]);
  });

  it("fixed: the same hauntings leave exactly one order", async () => {
    for (const h of [shortOutage, presetHaunting(wraith, phantom), [outageImpairment(wraith, phantom.anchor, phantom.offsetMs, { durationMs: 8000 })]]) {
      const r = await runUniverses(ghostcart.variants.fixed, journey, h, { seed: 1, ghosts });
      expect(r.haunted.lifecycle.some((l) => l.outcome === "phantom")).toBe(true);
      expect(r.haunted.server.orders.length).toBe(1);
      expect(r.haunted.verdict).toBe("pass");
      expect(r.haunted.clients.shopper!.status).toBe("placed");
    }
  });
});

describe("checkpoint: GhostDocs offline edit", () => {
  const preset = ghostdocs.anchorPresets.find((p) => p.id === "offline-edit")!;
  const journey = ghostdocs.journeys["concurrent-edit"]!;
  const h = presetHaunting(wraith, preset);

  it("vulnerable: reconnecting overwrites Ben's saved edit", async () => {
    const r = await runUniverses(ghostdocs.variants.vulnerable, journey, h, { seed: 3, ghosts });
    expect(r.control.verdict).toBe("pass");
    expect(r.haunted.failedInvariantIds).toEqual(["acknowledged-edits-preserved"]);
  });

  it("fixed: every acknowledged edit survives", async () => {
    const r = await runUniverses(ghostdocs.variants.fixed, journey, h, { seed: 3, ghosts });
    expect(r.haunted.verdict).toBe("pass");
    expect(r.haunted.server.lines.map((l) => l.author).sort()).toEqual(["asha", "asha", "ben"]);
  });
});
