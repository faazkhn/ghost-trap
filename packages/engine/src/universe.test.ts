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
