import type { AppAdapter, BenchApp, ClientCtx, ClientHandle, Invariant } from "@ghost-trap/engine";

// ── Domain types ──────────────────────────────────────────────────────────────

export interface Message {
  /** Server-assigned sequence number (1-based). */
  seq: number;
  /** Client-generated stable id. Present only in the fixed variant. */
  clientId?: string;
  author: string;
  text: string;
  sentAt: number;
}

export interface ChatServer {
  messages: Message[];
  nextSeq: number;
}

export type SendStatus = "idle" | "sending" | "sent" | "retrying" | "failed";

export interface ChatClient {
  /** Display name. */
  name: string;
  /** Messages the UI shows in the thread (optimistic + acked). */
  thread: { clientId: string; text: string; status: "sending" | "sent" | "failed" }[];
  /** Durable outbox: messages waiting for a server ack. */
  outbox: { clientId: string; text: string; attempts: number }[];
  status: SendStatus;
  messagesSent: number;
}

// ── Invariants ────────────────────────────────────────────────────────────────

const invariants: Invariant<ChatServer, ChatClient>[] = [
  {
    id: "no-silent-loss",
    description: "Every message the UI shows as 'sent' is on the server after recovery",
    eventual: true,
    check: (w) => {
      for (const [who, c] of Object.entries(w.clients)) {
        const sentIds = c.thread.filter((m) => m.status === "sent").map((m) => m.clientId);
        for (const id of sentIds) {
          const onServer = w.server.messages.some(
            (m) => m.clientId === id || (m.author === who && m.text === c.thread.find((t) => t.clientId === id)?.text),
          );
          if (!onServer) {
            const text = c.thread.find((t) => t.clientId === id)?.text ?? id;
            return {
              message: `message shown as 'sent' by ${who} is missing from the server`,
              claim: `${who}: Message sent ✓`,
              evidence: `"${text}" not found in server log (${w.server.messages.length} messages on server)`,
            };
          }
        }
      }
      return null;
    },
  },
  {
    id: "no-duplicates",
    description: "No message appears more than once in the server log",
    check: (w) => {
      // Group by clientId (fixed variant) or by author+text (both variants).
      const byClientId = new Map<string, number>();
      for (const m of w.server.messages) {
        if (m.clientId !== undefined) {
          byClientId.set(m.clientId, (byClientId.get(m.clientId) ?? 0) + 1);
        }
      }
      for (const [id, count] of byClientId) {
        if (count > 1) {
          const m = w.server.messages.find((msg) => msg.clientId === id)!;
          return {
            message: `message "${m.text}" by ${m.author} appears ${count} times in server log`,
            evidence: `clientId ${id} has ${count} entries in the message log`,
          };
        }
      }
      // Also check by author+text for the vulnerable variant (which has no clientId).
      const byAuthorText = new Map<string, number>();
      for (const m of w.server.messages) {
        const key = `${m.author}:${m.text}`;
        byAuthorText.set(key, (byAuthorText.get(key) ?? 0) + 1);
      }
      for (const [key, count] of byAuthorText) {
        if (count > 1) {
          const [author, ...rest] = key.split(":");
          const text = rest.join(":");
          return {
            message: `message "${text}" by ${author} appears ${count} times in server log`,
            evidence: `"${text}" by ${author} has ${count} entries — server received it twice`,
          };
        }
      }
      return null;
    },
  },
];

// ── Server factory ─────────────────────────────────────────────────────────────

function createServer(dedupe: boolean) {
  return () => {
    const state: ChatServer = { messages: [], nextSeq: 1 };
    return {
      state,
      // Storing the message is cheap; the fan-out / push notification is expensive and
      // happens after commit, opening the phantom window.
      costMs: () => ({ beforeCommit: 15, afterCommit: 60 }),
      handle(req: { method: string; path: string; body?: unknown }, ctx: { commit(): void; now: number }) {
        if (req.method === "GET" && req.path === "/messages") {
          return { status: 200, body: { messages: [...state.messages] } };
        }
        if (req.method === "POST" && req.path === "/messages") {
          const b = req.body as { author: string; text: string; clientId?: string };
          if (dedupe && b.clientId) {
            const existing = state.messages.find((m) => m.clientId === b.clientId);
            if (existing) return { status: 200, body: existing };
          }
          const msg: Message = {
            seq: state.nextSeq++,
            author: b.author,
            text: b.text,
            sentAt: ctx.now,
            ...(b.clientId !== undefined ? { clientId: b.clientId } : {}),
          };
          state.messages.push(msg);
          ctx.commit();
          return { status: 201, body: msg };
        }
        return { status: 404 };
      },
    };
  };
}

// ── App variants ───────────────────────────────────────────────────────────────

function variant(kind: "vulnerable" | "fixed"): AppAdapter<ChatServer, ChatClient> {
  const fixed = kind === "fixed";

  return {
    name: "ghostchat",
    variant: kind,
    // Baseline one-way latency: mobile chat on a decent connection.
    baselineLatencyMs: 50,
    createServer: createServer(fixed),
    createClient: (id, ctx) => ({
      state: {
        name: id,
        thread: [],
        outbox: [],
        status: "idle",
        messagesSent: 0,
      },
    }),
    actions: {
      async sendMessage(c: ClientHandle<ChatClient>, ctx: ClientCtx, text: unknown) {
        const s = c.state;
        const clientId = `${ctx.id}-msg-${++s.messagesSent}`;
        const msgText = String(text);

        ctx.mark("send");

        if (fixed) {
          // Fixed: add to durable outbox, then try to drain it.
          s.outbox.push({ clientId, text: msgText, attempts: 0 });
          s.thread.push({ clientId, text: msgText, status: "sending" });
          s.status = "sending";

          await drainOutbox(c, ctx);
        } else {
          // Vulnerable: optimistic "sent" on the UI immediately — before any network round-trip.
          s.thread.push({ clientId, text: msgText, status: "sending" });
          s.status = "sending";

          // Planted bug 1 (loss): on network error, silently drop — the UI already shows "sent"
          // but we never retry, so the message never reaches the server.
          // Planted bug 2 (duplicate): on the phantom path, the first request committed but the
          // response was lost. The retry sends a fresh POST with no clientId, so the server
          // stores it again.
          try {
            // No clientId in the request body — cannot be deduped by the server.
            const res = await ctx.transport.send({ method: "POST", path: "/messages", body: { author: ctx.id, text: msgText } });
            const saved = res.body as Message;
            const entry = s.thread.find((m) => m.clientId === clientId);
            if (entry) entry.status = "sent";
            s.status = "sent";
          } catch {
            // Vulnerable: mark optimistic entry "sent" (lie) and silently drop from outbox.
            // The user sees the message as sent; the server never received or retained it.
            const entry = s.thread.find((m) => m.clientId === clientId);
            if (entry) entry.status = "sent"; // <-- lie: "sent" with no server ack
            s.status = "sent";
          }
        }
      },
    },
    invariants,
  };
}

// ── Fixed-variant outbox drain ─────────────────────────────────────────────────

async function drainOutbox(c: ClientHandle<ChatClient>, ctx: ClientCtx): Promise<void> {
  const s = c.state;
  while (s.outbox.length > 0) {
    const item = s.outbox[0]!;
    try {
      // Stable clientId on every attempt — server dedupes on phantom retries.
      await ctx.transport.send({
        method: "POST",
        path: "/messages",
        body: { author: ctx.id, text: item.text, clientId: item.clientId },
      });
      s.outbox.shift();
      const entry = s.thread.find((m) => m.clientId === item.clientId);
      if (entry) entry.status = "sent";
      s.status = s.outbox.length === 0 ? "sent" : "retrying";
    } catch {
      item.attempts++;
      s.status = "retrying";
      // Back off, then loop to retry the same message.
      await ctx.sleep(Math.min(300 * 2 ** item.attempts, 2000));
    }
  }
}

// ── BenchApp export ────────────────────────────────────────────────────────────

export const ghostchat: BenchApp<ChatServer, ChatClient> = {
  id: "ghostchat",
  title: "GhostChat",
  tagline: "Two people messaging in a shared channel",
  plantedBug:
    "sendMessage() shows an optimistic 'sent' status before the network round-trip. On a network error it marks the message 'sent' anyway (lie) and silently drops the retry — the message never reaches the server (silent loss). On a phantom response (server committed, response lost) the client retries POST /messages with no clientId, so the server stores a second copy (duplicate).",
  fix: "Every message gets a stable client-generated id. The client keeps a durable outbox and only marks a message 'sent' after the server acks it. Retries reuse the same clientId so the server can deduplicate phantom retries.",
  variants: { vulnerable: variant("vulnerable"), fixed: variant("fixed") },
  journeys: {
    "chat-session": {
      name: "chat-session",
      clients: ["alice", "bob"],
      steps: [
        { client: "alice", action: "sendMessage", arg: "Hey, are you there?" },
        { client: "bob", action: "sendMessage", arg: "Yes! Just checking in.", delayMs: 1200 },
        { client: "alice", action: "sendMessage", arg: "Great — sending the file now.", delayMs: 1500 },
      ],
      recoveryMs: 12_000,
    },
  },
  defaultJourney: "chat-session",
  anchorPresets: [
    {
      id: "phantom-send",
      label: "40 ms after POST /messages commits (phantom response — server stored it, Alice never heard back)",
      anchor: { type: "server:commit", route: "POST /messages" },
      offsetMs: 40,
      clients: ["alice"],
    },
    {
      id: "in-flight-send",
      label: "while POST /messages is in flight, before commit (Alice haunted only)",
      anchor: { type: "request:start", route: "POST /messages" },
      offsetMs: 30,
      clients: ["alice"],
    },
    {
      id: "pre-send",
      label: "just before Alice's third message is sent",
      anchor: { type: "mark", name: "send", client: "alice", occurrence: 3 },
      offsetMs: -100,
      clients: ["alice"],
    },
  ],
  sweepAnchor: { type: "server:commit", route: "POST /messages" },
  sweepClients: ["alice"],
};
