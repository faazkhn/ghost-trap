import { describe, expect, it } from "vitest";
import type { Ghost } from "@ghost-trap/ghost-format";
import { runUniverses } from "./universe.js";
import { ledgerApp, ledgerJourney } from "./testing/fixtures.js";
import { makeRng, VirtualClock } from "./ports.js";

/** 1 s healthy, 2 s inferred outage, 1 s healthy. */
const wraith: Ghost = {
  format: "ghost/1",
  id: "unit-wraith",
  name: "unit wraith",
  provenance: { kind: "synthetic", generator: "unit", seed: 0 },
  capture: { durationMs: 4000, connection: "cellular", environment: "metro", probeIntervalMs: 100, timeoutMs: 1500 },
  samples: Array.from({ length: 40 }, (_, i) => ({ t: i * 100, rttMs: i >= 10 && i < 30 ? null : 80, online: true })),
  license: "CC-BY-4.0",
};
const outage = { ghostId: wraith.id, window: { fromMs: 950, toMs: 2950 } };

describe("lifecycle phases", () => {
  it("phantom: an outage right after commit duplicates a retried write", async () => {
    const r = await runUniverses(ledgerApp(), ledgerJourney, [{ ...outage, scale: 0.2, anchor: { type: "server:commit" }, offsetMs: 10 }], { seed: 7, ghosts: { [wraith.id]: wraith } });
    expect(r.control.verdict).toBe("pass");
    expect(r.haunted.lifecycle[0]!.outcome).toBe("phantom");
    expect(r.haunted.verdict).toBe("fail");
    expect(r.haunted.failedInvariantIds).toEqual(["at-most-one-write-per-intent"]);
    expect(r.divergences.length).toBeGreaterThan(0);
  });

  it("pre-send: an outage at request start never reaches the server", async () => {
    const r = await runUniverses(ledgerApp(), ledgerJourney, [{ ...outage, scale: 0.2, anchor: { type: "request:start" }, offsetMs: 0, clients: ["a"] }], { seed: 7, ghosts: { [wraith.id]: wraith } });
    expect(r.haunted.lifecycle[0]!.outcome).toBe("pre-send");
    expect(r.haunted.verdict).toBe("pass");
  });

  it("dropped before commit: outage while the request is in flight", async () => {
    const r = await runUniverses(ledgerApp(), ledgerJourney, [{ ...outage, scale: 0.2, anchor: { type: "request:start" }, offsetMs: 5, clients: ["a"] }], { seed: 7, ghosts: { [wraith.id]: wraith } });
    expect(r.haunted.lifecycle[0]!.outcome).toBe("dropped-before-commit");
    expect(r.haunted.lifecycle[0]!.commitCount).toBe(0);
  });

  it("negative offsets are placed from the control universe's anchor time", async () => {
    const r = await runUniverses(ledgerApp(), ledgerJourney, [{ ...outage, scale: 0.2, anchor: { type: "server:commit" }, offsetMs: -30 }], { seed: 7, ghosts: { [wraith.id]: wraith } });
    const commitAt = r.control.anchors.find((a) => a.type === "server:commit")!.t;
    expect(r.haunted.impairments[0]!.startMs).toBe(commitAt - 30);
  });
});

describe("ports", () => {
  it("forks are independent of draw order", () => {
    const a = makeRng(42);
    const b = makeRng(42);
    b.next();
    expect(a.fork("x").next()).toBe(b.fork("x").next());
    expect(a.fork("x").next()).not.toBe(a.fork("y").next());
  });
  it("virtual clock runs callbacks in time then insertion order", async () => {
    const c = new VirtualClock();
    const seen: string[] = [];
    c.schedule(20, () => seen.push("b"));
    c.schedule(10, () => seen.push("a"));
    c.schedule(20, () => seen.push("c"));
    await c.advance(100);
    expect(seen).toEqual(["a", "b", "c"]);
    expect(c.now()).toBe(100);
  });
});

import { exorcise } from "./shrink.js";
describe("shrinker regression", () => {
  // Shrunk counterexample from replay-engine Property 9 (fast-check seed -825878710): a 20 ms window
  // "shrank" to 110 ms because repeated halvings overshot and inverted the window.
  it("never inverts or grows a window while trimming", async () => {
    const ghost: Ghost = {
      format: "ghost/1", id: "p9-regression", name: "p9",
      provenance: { kind: "synthetic", generator: "unit", seed: 0 },
      capture: { durationMs: 844, connection: "cellular", environment: "other", probeIntervalMs: 100, timeoutMs: 1500 },
      samples: [{"t": 5, "rttMs": 938.6, "online": false}, {"t": 8, "rttMs": null, "online": true}, {"t": 50, "rttMs": null, "online": true}, {"t": 111, "rttMs": 332.7, "online": false}, {"t": 121, "rttMs": 1995.5, "online": false}, {"t": 184, "rttMs": null, "online": true}, {"t": 213, "rttMs": 104, "online": false}, {"t": 219, "rttMs": null, "online": true}, {"t": 250, "rttMs": 2811.4, "online": false}, {"t": 263, "rttMs": null, "online": false}, {"t": 278, "rttMs": null, "online": false}, {"t": 360, "rttMs": 1.4, "online": false}, {"t": 366, "rttMs": 1380.9, "online": false}, {"t": 446, "rttMs": 1022.8, "online": false}, {"t": 509, "rttMs": 24.3, "online": false}, {"t": 572, "rttMs": 2999.7, "online": false}, {"t": 575, "rttMs": 1874.5, "online": false}, {"t": 579, "rttMs": null, "online": true}, {"t": 631, "rttMs": 2509, "online": false}, {"t": 711, "rttMs": null, "online": true}, {"t": 713, "rttMs": 2999.9, "online": false}, {"t": 776, "rttMs": 0.8, "online": false}],
      license: "CC-BY-4.0",
    };
    const haunting = [{ ghostId: ghost.id, window: { fromMs: 4.17e-321, toMs: 4.0306485992968595 }, scale: 4.9619805615128465, anchor: { type: "mark" as const, name: "before-read" }, offsetMs: 2 }];
    const ghosts = { [ghost.id]: ghost };
    const first = await runUniverses(ledgerApp(), ledgerJourney, haunting, { seed: 0, ghosts });
    expect(first.haunted.verdict).toBe("fail");
    const r = await exorcise(ledgerApp(), ledgerJourney, haunting, { seed: 0, ghosts, invariantId: first.haunted.failedInvariantIds[0]!, k: 3, verifyRuns: 3, maxCandidates: 60 });
    for (const imp of r.minimal) expect(imp.window.fromMs).toBeLessThanOrEqual(imp.window.toMs);
    expect(r.size.after.windowMs).toBeLessThanOrEqual(r.size.before.windowMs);
  });
});
