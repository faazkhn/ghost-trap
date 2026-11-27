import { describe, expect, it } from "vitest";
import fc from "fast-check";
import type { Ghost } from "@ghost-trap/ghost-format";
import { outageImpairment } from "@ghost-trap/engine";
import { RealHaunting, type RealClock, type RouteLike } from "./real-haunting.js";
import { checkTarget, isLocalHost } from "./safety.js";

const ghost: Ghost = {
  format: "ghost/1",
  id: "unit-wraith",
  name: "unit",
  provenance: { kind: "synthetic", generator: "unit", seed: 0 },
  capture: { durationMs: 4000, connection: "cellular", environment: "metro", probeIntervalMs: 100, timeoutMs: 1500 },
  samples: Array.from({ length: 40 }, (_, i) => ({ t: i * 100, rttMs: i >= 10 && i < 30 ? null : 120, online: true })),
  license: "CC-BY-4.0",
};

/** Mock server + fake route on a fake clock: counts executions and deliveries per request. */
function harness() {
  let t = 0;
  const clock: RealClock = { now: () => t, sleep: async (ms) => void (t += Math.max(0, ms)) };
  const stats = { executions: 0, delivered: 0, aborted: 0 };
  const route = (serverMs: number, header: boolean): RouteLike & { stats: typeof stats } => {
    const s = { executions: 0, delivered: 0, aborted: 0 };
    return {
      stats: s,
      method: () => "POST",
      url: () => "http://127.0.0.1:3000/api/orders",
      fetch: async () => {
        s.executions++;
        stats.executions++;
        t += serverMs;
        return header ? { response: {}, commitOffsetMs: serverMs / 3 } : { response: {} };
      },
      fulfill: async () => void (s.delivered++, stats.delivered++),
      abort: async () => void (s.aborted++, stats.aborted++),
    };
  };
  return { clock, route, stats, advance: (ms: number) => void (t += ms) };
}

describe("cli-mcp properties", () => {
  it("P1 phantom route semantics", async () => {
    // Feature: cli-mcp, Property 1: Phantom route semantics — Validates: Requirements 1.4
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: -300, max: 600 }),
        fc.integer({ min: 50, max: 3000 }),
        fc.array(fc.record({ gap: fc.integer({ min: 0, max: 1500 }), serverMs: fc.integer({ min: 0, max: 400 }), header: fc.boolean() }), { minLength: 1, maxLength: 5 }),
        fc.integer({ min: 0, max: 200 }),
        async (offsetMs, durationMs, reqs, baseline) => {
          const h = harness();
          const control = [{ type: "server:commit" as const, t: 250 }];
          const haunting = [outageImpairment(ghost, { type: "server:commit", route: "POST /api/orders" }, offsetMs, { durationMs })];
          const rh = new RealHaunting(haunting, { [ghost.id]: ghost }, h.clock, control.map((c) => ({ ...c, route: "POST /api/orders" })), baseline);
          for (const r of reqs) {
            h.advance(r.gap);
            const route = h.route(r.serverMs, r.header);
            const rec = await rh.handle(route);
            if (rec.outcome === "phantom") {
              expect(route.stats.executions).toBe(1);
              expect(route.stats.delivered).toBe(0);
            } else if (rec.outcome === "pre-send" || rec.outcome === "dropped-before-commit") {
              expect(route.stats.executions).toBe(0);
              expect(route.stats.delivered).toBe(0);
            } else {
              expect(route.stats.executions).toBe(1);
              expect(route.stats.delivered).toBe(1);
            }
            expect(route.stats.delivered + route.stats.aborted).toBe(1);
          }
        },
      ),
      { numRuns: 500 },
    );
  });

  it("P2 target safety", () => {
    // Feature: cli-mcp, Property 2: Target safety — Validates: Requirements 1.6
    const octet = fc.integer({ min: 0, max: 255 });
    const publicIp = fc.tuple(octet, octet, octet, octet).filter(([a, b]) => !(a === 127 || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)));
    const publicName = fc.domain().filter((d) => !d.endsWith("localhost") && !/^[\d.]+$/.test(d));
    const host = fc.oneof(publicIp.map((x) => x.join(".")), publicName);
    fc.assert(
      fc.property(host, fc.constantFrom("http", "https"), fc.option(fc.integer({ min: 1, max: 65535 }), { nil: undefined }), (h, proto, port) => {
        const url = `${proto}://${h}${port ? `:${port}` : ""}/`;
        expect(isLocalHost(new URL(url).hostname)).toBe(false);
        expect(checkTarget(url).allowed).toBe(false);
        expect(checkTarget(url, { iOwnThisTarget: true }).allowed).toBe(true);
        expect(checkTarget(url, { allowHosts: [new URL(url).hostname] }).allowed).toBe(true);
      }),
      { numRuns: 1000 },
    );
    for (const ok of ["http://localhost:3000", "http://127.0.0.1", "http://10.1.2.3", "http://172.20.0.1", "http://192.168.1.5", "http://[::1]:8080", "http://app.localhost"]) expect(checkTarget(ok).allowed).toBe(true);
    expect(checkTarget("file:///etc/passwd").allowed).toBe(false);
  });
});
