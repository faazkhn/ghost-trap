// Small, realistic app UIs rendered inside universe panes (from per-universe snapshots).
import { CATALOG, type CartClient, type CartServer } from "@ghost-trap/ghostcart";
import type { DocsClient, DocsServer } from "@ghost-trap/ghostdocs";
import type { ChatClient, ChatServer } from "@ghost-trap/ghostchat";

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

function CartView({ server, clients }: { server: CartServer; clients: Record<string, CartClient> }) {
  const c = clients.shopper!;
  const statusClass = c.status === "placed" ? "ok" : c.status === "failed" ? "bad" : c.status === "paying" || c.status === "reconnecting" ? "wait" : "";
  return (
    <div>
      <div className="app" aria-label="GhostCart user interface">
        <div className="bar"><span>GhostCart</span><span>🛒 {c.items.length}</span></div>
        {c.items.length === 0 && <div className="muted small">Cart is empty</div>}
        {c.items.map((sku, i) => {
          const p = CATALOG.find((x) => x.sku === sku)!;
          return <div className="line" key={i}><span>{p.name}</span><span>{inr(p.priceInr)}</span></div>;
        })}
        {c.message && <div className={`status ${statusClass}`}>{c.message}</div>}
        {c.toasts.map((t, i) => <span className="toast" key={i}>{t}</span>)}
      </div>
      <div className="ledger" aria-label="Server evidence">
        <div>server ledger — <b>{server.orders.length}</b> order{server.orders.length === 1 ? "" : "s"} · <b>{server.charges.length}</b> card charge{server.charges.length === 1 ? "" : "s"}</div>
        {server.orders.map((o) => <div key={o.id}>{o.id} · {inr(o.totalInr)}{o.idempotencyKey ? ` · key ${o.idempotencyKey.slice(0, 14)}…` : " · no idempotency key"}</div>)}
      </div>
    </div>
  );
}

function DocsView({ server, clients }: { server: DocsServer; clients: Record<string, DocsClient> }) {
  return (
    <div>
      <div className="grid2" style={{ gap: 10 }}>
        {Object.entries(clients).map(([who, c]) => (
          <div className="app" key={who} aria-label={`${who}'s editor`}>
            <div className="bar"><span>{who === "asha" ? "Asha" : "Ben"}</span><span className="small">{c.offline ? "⚠ offline" : "online"}</span></div>
            {c.local.length === 0 && <div className="small" style={{ color: "#777" }}>Empty note</div>}
            {c.local.map((l) => <div className="line" key={l.id}><span>{l.text}</span></div>)}
            {c.status && <div className={`status ${c.status.startsWith("Saved") ? "ok" : c.status.startsWith("Offline") ? "wait" : ""}`}>{c.status}</div>}
          </div>
        ))}
      </div>
      <div className="ledger" aria-label="Server evidence">
        <div>server document — <b>{server.lines.length}</b> line{server.lines.length === 1 ? "" : "s"} · version {server.version}</div>
        {server.lines.map((l) => <div key={l.id}>{l.id} · {l.text}</div>)}
      </div>
    </div>
  );
}

function ChatView({ server, clients }: { server: ChatServer; clients: Record<string, ChatClient> }) {
  return (
    <div>
      <div className="grid2" style={{ gap: 10 }}>
        {Object.entries(clients).map(([who, c]) => (
          <div className="app" key={who} aria-label={`${who}'s chat`}>
            <div className="bar"><span>{who[0]!.toUpperCase() + who.slice(1)}</span><span className="small">{c.status}</span></div>
            {c.thread.length === 0 && <div className="small" style={{ color: "#777" }}>No messages yet</div>}
            {c.thread.map((m) => (
              <div className="line" key={m.clientId}><span>{m.text}</span><span className="small">{m.status === "sent" ? "✓ sent" : m.status === "failed" ? "✕ failed" : "…"}</span></div>
            ))}
          </div>
        ))}
      </div>
      <div className="ledger" aria-label="Server evidence">
        <div>server log: <b>{server.messages.length}</b> message{server.messages.length === 1 ? "" : "s"}</div>
        {server.messages.map((m) => <div key={m.seq}>#{m.seq} · {m.author}: {m.text}{m.clientId ? "" : " · no client id"}</div>)}
      </div>
    </div>
  );
}

// The lab passes snapshot state as unknown; each view knows its app's shape.
export const VIEWS: Record<string, (p: { server: any; clients: Record<string, any> }) => JSX.Element> = {
  ghostcart: CartView,
  ghostdocs: DocsView,
  ghostchat: ChatView,
};
