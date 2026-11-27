import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { buildSpecimen, trimSpecimen, type RawProbeEvent } from "./capture.js";
import { GhostSchema } from "./schema.js";
import { anyGhostArb } from "./testing/arbitraries.js";

const meta = { id: "gt-test", name: "test", connection: "cellular" as const, environment: "metro" as const, probeIntervalMs: 100, timeoutMs: 1500 };

const weirdNumber = fc.oneof(
  fc.double({ min: -10, max: 60_000 }),
  fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, -0, 0),
);
const rawEventArb: fc.Arbitrary<RawProbeEvent> = fc.oneof(
  fc.record({ kind: fc.constant("ping" as const), t: weirdNumber, rttMs: fc.oneof(fc.constant(null), weirdNumber), online: fc.boolean() }),
  fc.record({ kind: fc.constant("throughput" as const), t: weirdNumber, downKbps: weirdNumber, upKbps: weirdNumber }, { requiredKeys: ["kind", "t"] }),
);

describe("trapper-capture properties", () => {
  it("P1 captured specimens validate", () => {
    // Feature: trapper-capture, Property 1: Captured specimens validate — Validates: Requirements 4.1
    fc.assert(
      fc.property(fc.array(rawEventArb, { maxLength: 200 }), fc.option(weirdNumber, { nil: undefined }), (events, stoppedAtMs) => {
        const r = buildSpecimen(events, { ...meta, ...(stoppedAtMs === undefined ? {} : { stoppedAtMs }) });
        const hasPing = events.some((e) => e.kind === "ping" && Number.isFinite(e.t) && e.t >= 0);
        expect(r.ok).toBe(hasPing);
        if (!r.ok) return;
        expect(GhostSchema.safeParse(r.value).success).toBe(true);
        expect(r.value.provenance.kind).toBe("captured");
        r.value.samples.forEach((s, i) => i > 0 && expect(s.t).toBeGreaterThan(r.value.samples[i - 1]!.t));
      }),
      { numRuns: 500 },
    );
  });

  it("P2 trim invariants", () => {
    // Feature: trapper-capture, Property 2: Trim invariants — Validates: Requirements 4.2
    fc.assert(
      fc.property(anyGhostArb, fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), (g, a, b) => {
        const D = g.capture.durationMs;
        const from = Math.round(Math.min(a, b) * D);
        const to = Math.round(Math.max(a, b) * D);
        const inside = g.samples.filter((s) => s.t >= from && s.t < to);
        const r = trimSpecimen(g, from, to);
        expect(r.ok).toBe(inside.length > 0);
        if (!r.ok) return;
        expect(r.value.capture.durationMs).toBe(to - from);
        expect(r.value.samples.map((s) => ({ ...s, t: s.t + from }))).toEqual(inside);
        expect(r.value.samples[0]!.t).toBeGreaterThanOrEqual(0);
        expect(GhostSchema.safeParse(r.value).success).toBe(true);
      }),
      { numRuns: 300 },
    );
  });
});
