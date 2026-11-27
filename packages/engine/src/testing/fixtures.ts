// Engine-level test fixtures: a tiny write-ahead "ledger" app and haunting arbitraries.
import fc from "fast-check";
import { anyGhostArb } from "@ghost-trap/ghost-format/testing";
import type { Ghost } from "@ghost-trap/ghost-format";
import type { AnchorSelector, AppAdapter, Haunting, Journey } from "../types.js";

export interface LedgerServer {
  writes: { client: string; n: number }[];
  reads: number;
}
export interface LedgerClient {
  sent: number;
  acked: number;
  errors: number;
}

/** POST /write commits exactly once per handled request; GET /read never commits. Retries on error. */
export function ledgerApp(retries = 2): AppAdapter<LedgerServer, LedgerClient> {
  return {
    name: "ledger",
    variant: `retries-${retries}`,
    baselineLatencyMs: 40,
    createServer: () => {
      const state: LedgerServer = { writes: [], reads: 0 };
      return {
        state,
        costMs: (req) => (req.method === "POST" ? { beforeCommit: 15, afterCommit: 60 } : { beforeCommit: 5, afterCommit: 5 }),
        handle(req, ctx) {
          if (req.method === "GET") {
            state.reads++;
            return { status: 200, body: state.writes.length };
          }
          const b = req.body as { client: string; n: number };
          state.writes.push(b);
          ctx.commit();
          return { status: 201 };
        },
      };
    },
    createClient: () => ({ state: { sent: 0, acked: 0, errors: 0 } }),
    actions: {
      async write(client, ctx) {
        const n = ++client.state.sent;
        for (let attempt = 0; attempt <= retries; attempt++) {
          try {
            await ctx.transport.send({ method: "POST", path: "/write", body: { client: ctx.id, n } });
            client.state.acked++;
            return;
          } catch {
            client.state.errors++;
            await ctx.sleep(300 + ctx.rng.int(200));
          }
        }
      },
      async read(_client, ctx) {
        ctx.mark("before-read");
        await ctx.transport.send({ method: "GET", path: "/read" }).catch(() => undefined);
      },
    },
    invariants: [
      {
        id: "at-most-one-write-per-intent",
        description: "Each client intent is written at most once",
        check: (w) => {
          const seen = new Set<string>();
          for (const x of w.server.writes) {
            const k = `${x.client}#${x.n}`;
            if (seen.has(k)) return { message: `duplicate write ${k}` };
            seen.add(k);
          }
          return null;
        },
      },
    ],
  };
}

export const ledgerJourney: Journey = {
  name: "ledger",
  clients: ["a", "b"],
  steps: [
    { client: "a", action: "write" },
    { client: "b", action: "read", delayMs: 50 },
    { client: "a", action: "write", delayMs: 200 },
    { client: "b", action: "write", delayMs: 100 },
  ],
  recoveryMs: 5000,
};

const anchorArb: fc.Arbitrary<AnchorSelector> = fc.oneof(
  fc.constant<AnchorSelector>({ type: "journey:start" }),
  fc.record({ type: fc.constant("request:start" as const), route: fc.constantFrom("POST /write", "GET /read"), occurrence: fc.integer({ min: 1, max: 3 }) }),
  fc.record({ type: fc.constant("server:commit" as const), occurrence: fc.integer({ min: 1, max: 3 }) }),
  fc.record({ type: fc.constant("response:deliver" as const), occurrence: fc.integer({ min: 1, max: 2 }) }),
  fc.record({ type: fc.constant("mark" as const), name: fc.constantFrom("before-read", "never-fires") }),
);

/** A ghost with at least one inferred outage, plus a haunting over it. */
export const hauntingArb: fc.Arbitrary<{ ghost: Ghost; haunting: Haunting }> = anyGhostArb
  .filter((g) => g.samples.some((s) => s.rttMs === null || !s.online))
  .chain((ghost) =>
    fc
      .array(
        fc.record({
          a: fc.double({ min: 0, max: 1, noNaN: true }),
          b: fc.double({ min: 0, max: 1, noNaN: true }),
          scale: fc.double({ min: 0.2, max: 20, noNaN: true }),
          anchor: anchorArb,
          offsetMs: fc.integer({ min: -1500, max: 2500 }),
          clients: fc.option(fc.subarray(["a", "b"], { minLength: 1 }), { nil: undefined }),
        }),
        { minLength: 1, maxLength: 3 },
      )
      .map((imps) => ({
        ghost,
        haunting: imps.map((x) => ({
          ghostId: ghost.id,
          window: { fromMs: Math.min(x.a, x.b) * ghost.capture.durationMs, toMs: Math.max(x.a, x.b) * ghost.capture.durationMs },
          scale: x.scale,
          anchor: x.anchor,
          offsetMs: x.offsetMs,
          ...(x.clients ? { clients: x.clients } : {}),
        })),
      })),
  );
