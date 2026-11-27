import { describe, expect, it } from "vitest";
import { parseGhost } from "./parse.js";
import { compileTimeline, conditionAt, outages } from "./timeline.js";
import { resample } from "./resample.js";
import { classify, fingerprint, type Fingerprint } from "./fingerprint.js";
import type { Ghost } from "./schema.js";

const base = (samples: Ghost["samples"], durationMs: number, probeIntervalMs = 100): Ghost => ({
  format: "ghost/1",
  id: "gt-unit",
  name: "unit",
  provenance: { kind: "synthetic", generator: "unit", seed: 1 },
  capture: { durationMs, connection: "cellular", environment: "metro", probeIntervalMs, timeoutMs: 1500 },
  samples,
  license: "CC-BY-4.0",
});

describe("parseGhost", () => {
  it("returns every failing path, never throws", () => {
    const r = parseGhost({ format: "ghost/1", id: "BAD ID", samples: [{ t: 5, rttMs: 1, online: true }, { t: 5, rttMs: -1, online: true }] });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    const paths = r.errors.map((e) => e.path);
    expect(paths).toEqual(expect.arrayContaining(["id", "name", "provenance", "capture", "license", "samples.1.rttMs"]));
  });
  it("rejects invalid JSON with a typed error", () => {
    const r = parseGhost("{nope");
    expect(r.ok).toBe(false);
  });
  it("rejects non-increasing timestamps", () => {
    const g = base([{ t: 10, rttMs: 20, online: true }, { t: 10, rttMs: 20, online: true }], 100);
    expect(parseGhost(g).ok).toBe(false);
  });
});

describe("timeline", () => {
  it("compiles a dark run into one inferred outage at midpoint bounds", () => {
    const g = base(
      [
        { t: 0, rttMs: 40, online: true },
        { t: 100, rttMs: null, online: true },
        { t: 200, rttMs: null, online: false },
        { t: 300, rttMs: 60, online: true },
      ],
      400,
    );
    const tl = compileTimeline(g);
    expect(outages(tl)).toEqual([{ from: 50, to: 250, offline: true, latencyMs: 0, downKbps: null, upKbps: null }]);
    expect(conditionAt(tl, 0)!.latencyMs).toBe(20);
    expect(conditionAt(tl, 399)!.latencyMs).toBe(30);
    expect(conditionAt(tl, 400)).toBeUndefined();
  });
});

describe("resample", () => {
  // Shrunk counterexample from Property 6 (seed -100284331): two outages separated by a 37.5 ms
  // light gap merge at step 48 ms. Kept as documented behaviour after the spec amendment.
  it("merges outages separated by a sub-step light gap", () => {
    const g = base(
      [
        { t: 0, rttMs: 0, online: false },
        { t: 2, rttMs: null, online: false },
        { t: 40, rttMs: 0, online: false },
        { t: 85, rttMs: 0, online: false },
        { t: 133, rttMs: 0, online: false },
        { t: 176, rttMs: null, online: false },
        { t: 220, rttMs: 0, online: true },
        { t: 251, rttMs: 0, online: false },
        { t: 297, rttMs: 0, online: true },
      ],
      299,
      50,
    );
    expect(outages(compileTimeline(g)).length).toBe(2);
    const r = resample(g, 48);
    expect(outages(compileTimeline(r)).length).toBe(1);
    expect(r.provenance).toEqual({ kind: "mutated", parents: ["gt-unit"], operations: [{ op: "resample", params: { stepMs: 48 } }], seed: 0 });
  });
});

describe("classify", () => {
  const f = (o: Partial<Fingerprint>): Fingerprint => ({
    durationMs: 30_000, medianRttMs: 80, p95RttMs: 200, longestOutageMs: 0, outageCount: 0, medianOutageMs: 0,
    reconnectCount: 0, availability: 1, rttCv: 0.3, medianDownKbps: 5000, spikeCount: 0, ...o,
  });
  it.each([
    [{ longestOutageMs: 3400, outageCount: 1, medianOutageMs: 3400, availability: 0.88 }, "tunnel-wraith"],
    [{ outageCount: 5, medianOutageMs: 900, longestOutageMs: 1500, availability: 0.85 }, "elevator-banshee"],
    [{ rttCv: 1.4 }, "stadium-poltergeist"],
    [{ medianDownKbps: 180 }, "basement-shade"],
    [{ spikeCount: 4 }, "cafe-revenant"],
    [{}, "shapeshifter"],
    [{ longestOutageMs: 3400, outageCount: 1, medianDownKbps: 100, availability: 0.88 }, "shapeshifter"],
  ] as const)("%o → %s", (o, species) => expect(classify(f(o))).toBe(species));

  it("fingerprints availability from inferred outages", () => {
    const g = base([{ t: 0, rttMs: 40, online: true }, { t: 100, rttMs: null, online: true }, { t: 200, rttMs: 40, online: true }], 300);
    const fp = fingerprint(g);
    expect(fp.outageCount).toBe(1);
    expect(fp.longestOutageMs).toBe(100);
    expect(fp.availability).toBeCloseTo(2 / 3);
  });
});
