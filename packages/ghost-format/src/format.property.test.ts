import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { anyGhostArb, ghostArb } from "./testing/arbitraries.js";
import { parseGhost } from "./parse.js";
import { compileTimeline, conditionAt, isDark, outages } from "./timeline.js";
import { resample } from "./resample.js";
import { classify, fingerprint } from "./fingerprint.js";

const RUNS = { numRuns: 200 };

describe("ghost-format properties", () => {
  it("P1 round trip", () => {
    // Feature: ghost-format, Property 1: Round trip — Validates: Requirements 1.1, 1.5
    fc.assert(
      fc.property(anyGhostArb, (g) => {
        const r = parseGhost(JSON.stringify(g));
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.value).toEqual(g);
      }),
      RUNS,
    );
  });

  it("P2 strict privacy", () => {
    // Feature: ghost-format, Property 2: Strict privacy — Validates: Requirements 2.1
    const where = fc.constantFrom("root", "capture", "sample", "provenance");
    const key = fc.stringMatching(/^[a-zA-Z_][a-zA-Z0-9_]{0,12}$/);
    fc.assert(
      fc.property(anyGhostArb, where, key, fc.jsonValue(), (g, w, k, v) => {
        const doc = JSON.parse(JSON.stringify(g));
        const target = w === "root" ? doc : w === "capture" ? doc.capture : w === "sample" ? doc.samples[0] : doc.provenance;
        fc.pre(!(k in target));
        target[k] = v;
        expect(parseGhost(doc).ok).toBe(false);
      }),
      RUNS,
    );
  });

  it("P3 timeline coverage", () => {
    // Feature: ghost-format, Property 3: Timeline coverage — Validates: Requirements 3.1
    fc.assert(
      fc.property(anyGhostArb, (g) => {
        const tl = compileTimeline(g);
        expect(tl.segments[0]!.from).toBe(0);
        expect(tl.segments[tl.segments.length - 1]!.to).toBe(g.capture.durationMs);
        for (let i = 0; i < tl.segments.length; i++) {
          const s = tl.segments[i]!;
          expect(s.to).toBeGreaterThan(s.from);
          if (i > 0) expect(s.from).toBe(tl.segments[i - 1]!.to);
        }
      }),
      RUNS,
    );
  });

  it("P4 outage fidelity", () => {
    // Feature: ghost-format, Property 4: Outage fidelity — Validates: Requirements 3.2
    fc.assert(
      fc.property(anyGhostArb, (g) => {
        const s = g.samples;
        const runs: { start: number; end: number }[] = [];
        for (let i = 0; i < s.length; i++) {
          if (!isDark(s[i]!) || (i > 0 && isDark(s[i - 1]!))) continue;
          let j = i;
          while (j + 1 < s.length && isDark(s[j + 1]!)) j++;
          runs.push({ start: s[i]!.t, end: j + 1 < s.length ? s[j + 1]!.t : g.capture.durationMs });
        }
        const outs = outages(compileTimeline(g));
        expect(outs.length).toBe(runs.length);
        const half = g.capture.probeIntervalMs / 2;
        runs.forEach((run, k) => {
          expect(Math.abs(outs[k]!.from - run.start)).toBeLessThanOrEqual(half);
          expect(Math.abs(outs[k]!.to - run.end)).toBeLessThanOrEqual(half);
        });
      }),
      RUNS,
    );
  });

  it("P5 conditionAt agrees with linear scan", () => {
    // Feature: ghost-format, Property 5: conditionAt agrees with linear scan — Validates: Requirements 3.3
    fc.assert(
      fc.property(anyGhostArb, fc.double({ min: 0, max: 1, noNaN: true, maxExcluded: true }), (g, u) => {
        const tl = compileTimeline(g);
        const t = u * g.capture.durationMs;
        const linear = tl.segments.find((seg) => seg.from <= t && t < seg.to);
        expect(conditionAt(tl, t)).toBe(linear);
      }),
      { numRuns: 1000 },
    );
  });

  it("P6 resample preserves outages", () => {
    // Feature: ghost-format, Property 6: Resample preserves outages — Validates: Requirements 4.1, 4.2
    fc.assert(
      fc.property(anyGhostArb, fc.integer({ min: 10, max: 500 }), (g, step) => {
        const r = resample(g, step);
        expect(parseGhost(r).ok).toBe(true);
        const after = compileTimeline(r);
        for (const seg of after.segments) {
          expect(seg.latencyMs).toBeGreaterThanOrEqual(0);
          if (seg.downKbps !== null) expect(seg.downKbps).toBeGreaterThanOrEqual(0);
          if (seg.upKbps !== null) expect(seg.upKbps).toBeGreaterThanOrEqual(0);
        }
        const outsAfter = outages(after);
        const before = outages(compileTimeline(g));
        before.forEach((o, i) => {
          const gapBefore = i === 0 ? Infinity : o.from - before[i - 1]!.to;
          const gapAfter = i === before.length - 1 ? Infinity : before[i + 1]!.from - o.to;
          if (o.to - o.from < step || gapBefore < step || gapAfter < step) return;
          const match = outsAfter.find((a) => Math.abs(a.from - o.from) <= step && Math.abs(a.to - o.to) <= step);
          expect(match, `outage [${o.from}, ${o.to}) lost at step ${step}`).toBeDefined();
        });
      }),
      RUNS,
    );
  });

  it("P7 classification is measurement-only", () => {
    // Feature: ghost-format, Property 7: Classification is measurement-only — Validates: Requirements 5.2, 5.3
    fc.assert(
      fc.property(anyGhostArb, fc.string({ minLength: 1, maxLength: 60 }), fc.string({ maxLength: 60 }), (g, name, loc) => {
        const relabelled = { ...g, name, capture: { ...g.capture, location: loc } };
        expect(classify(fingerprint(relabelled))).toBe(classify(fingerprint(g)));
      }),
      RUNS,
    );
  });
});
