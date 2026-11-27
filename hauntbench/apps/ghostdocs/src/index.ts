import type { AppAdapter, BenchApp, ClientCtx, ClientHandle, Invariant } from "@ghost-trap/engine";

export interface Line {
  id: string;
  text: string;
  author: string;
}
export interface DocsServer {
  lines: Line[];
  version: number;
}
export interface DocsClient {
  local: Line[];
  /** Line ids this client was told are saved ("Saved ✓"). */
  acked: string[];
  /** Edits made while offline, waiting to sync. */
  buffered: Line[];
  offline: boolean;
  status: string;
  edits: number;
}

const invariants: Invariant<DocsServer, DocsClient>[] = [
  {
    id: "acknowledged-edits-preserved",
    description: "Every edit a user was told is saved is in the document after recovery",
    eventual: true,
    check: (w) => {
      for (const [who, c] of Object.entries(w.clients)) {
        const lost = c.acked.filter((id) => !w.server.lines.some((l) => l.id === id));
        if (lost.length) {
          const text = lost.map((id) => `"${c.local.find((l) => l.id === id)?.text ?? id}"`).join(", ");
          return {
            message: `${lost.length} acknowledged edit(s) by ${who} lost`,
            claim: `${who}: Saved ✓`,
            evidence: `${text} missing from the document (${w.server.lines.length} lines on server)`,
          };
        }
      }
      return null;
    },
  },
  {
    id: "no-duplicate-lines",
    description: "No edit appears twice in the document",
    check: (w) => {
      const ids = w.server.lines.map((l) => l.id);
      const dup = ids.find((id, i) => ids.indexOf(id) !== i);
      return dup ? { message: `line ${dup} duplicated`, evidence: `line ${dup} appears twice` } : null;
    },
  },
];

function variant(kind: "vulnerable" | "fixed"): AppAdapter<DocsServer, DocsClient> {
  const fixed = kind === "fixed";

  const syncLoop = async (c: ClientHandle<DocsClient>, ctx: ClientCtx) => {
    // Retry every second until the buffer drains.
    while (c.state.buffered.length) {
      await ctx.sleep(1000);
      try {
        if (fixed) {
          const res = await ctx.transport.send({ method: "POST", path: "/doc/ops", body: { ops: c.state.buffered } });
          c.state.local = (res.body as DocsServer).lines;
        } else {
          // Planted bug: blind last-write-wins replace with the stale local copy.
          await ctx.transport.send({ method: "PUT", path: "/doc", body: { lines: c.state.local } });
        }
        c.state.acked.push(...c.state.buffered.map((l) => l.id));
        c.state.buffered = [];
        c.state.offline = false;
        c.state.status = "Saved ✓";
      } catch {
        c.state.status = "Offline — changes kept on this device";
      }
    }
  };

  return {
    name: "ghostdocs",
    variant: kind,
    baselineLatencyMs: 30,
    createServer: () => {
      const state: DocsServer = { lines: [], version: 0 };
      return {
        state,
        costMs: (req) => (req.method === "GET" ? { beforeCommit: 5, afterCommit: 5 } : { beforeCommit: 20, afterCommit: 40 }),
        handle(req, ctx) {
          if (req.method === "GET" && req.path === "/doc") return { status: 200, body: { lines: [...state.lines], version: state.version } };
          if (req.method === "PUT" && req.path === "/doc") {
            state.lines = [...(req.body as { lines: Line[] }).lines];
            state.version++;
            ctx.commit();
            return { status: 200, body: { lines: [...state.lines], version: state.version } };
          }
          if (req.method === "POST" && req.path === "/doc/ops") {
            const fresh = (req.body as { ops: Line[] }).ops.filter((op) => !state.lines.some((l) => l.id === op.id));
            if (fresh.length) {
              state.lines.push(...fresh);
              state.version++;
              ctx.commit();
            }
            return { status: 200, body: { lines: [...state.lines], version: state.version } };
          }
          return { status: 404 };
        },
      };
    },
    createClient: () => ({ state: { local: [], acked: [], buffered: [], offline: false, status: "", edits: 0 } }),
    actions: {
      async edit(c, ctx, text) {
        const s = c.state;
        ctx.mark("edit");
        const line: Line = { id: `${ctx.id}-${++s.edits}`, text: String(text), author: ctx.id };
        if (s.offline) {
          s.local.push(line);
          s.buffered.push(line);
          return;
        }
        s.status = "Saving…";
        try {
          if (fixed) {
            const res = await ctx.transport.send({ method: "POST", path: "/doc/ops", body: { ops: [line] } });
            s.local = (res.body as DocsServer).lines;
          } else {
            const res = await ctx.transport.send({ method: "GET", path: "/doc" });
            s.local = [...(res.body as DocsServer).lines, line];
            await ctx.transport.send({ method: "PUT", path: "/doc", body: { lines: s.local } });
          }
          s.acked.push(line.id);
          s.status = "Saved ✓";
        } catch {
          if (!s.local.some((l) => l.id === line.id)) s.local.push(line);
          s.buffered.push(line);
          s.offline = true;
          s.status = "Offline — changes kept on this device";
          void syncLoop(c, ctx);
        }
      },
    },
    invariants,
  };
}

export const ghostdocs: BenchApp<DocsServer, DocsClient> = {
  id: "ghostdocs",
  title: "GhostDocs",
  tagline: "Two people editing one note",
  plantedBug: "Edits made while offline are buffered against the client's stale copy; on reconnect the client PUTs its whole document (last-write-wins), overwriting edits other people saved meanwhile.",
  fix: "Edits are sent as operations with stable ids; the server appends unseen ops (deduping retries), so reconnecting never replaces anyone else's work.",
  variants: { vulnerable: variant("vulnerable"), fixed: variant("fixed") },
  journeys: {
    "concurrent-edit": {
      name: "concurrent-edit",
      clients: ["asha", "ben"],
      steps: [
        { client: "asha", action: "edit", arg: "Agenda: launch checklist" },
        { client: "ben", action: "edit", arg: "Ben: venue booked for Friday", delayMs: 1500 },
        { client: "asha", action: "edit", arg: "Asha: press note drafted", delayMs: 2000 },
      ],
      recoveryMs: 12_000,
    },
  },
  defaultJourney: "concurrent-edit",
  anchorPresets: [
    { id: "offline-edit", label: "as Asha starts her second edit (Asha haunted only)", anchor: { type: "mark", name: "edit", client: "asha", occurrence: 2 }, offsetMs: 0, clients: ["asha"] },
    { id: "before-ben", label: "before Ben saves (Asha haunted only)", anchor: { type: "mark", name: "edit", client: "ben" }, offsetMs: -300, clients: ["asha"] },
  ],
  sweepAnchor: { type: "mark", name: "edit", client: "asha", occurrence: 2 },
  sweepClients: ["asha"],
};
