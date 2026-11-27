// A real (tiny) HTTP GhostCart for the CLI demo and e2e test. Same planted bug as HauntBench
// GhostCart, disclosed: VARIANT=vulnerable retries POST /api/orders without an idempotency key.
import { createServer } from "node:http";

export function start({ port = 0, variant = process.env.VARIANT ?? "vulnerable" } = {}) {
  let orders = [];
  const page = `<!doctype html><meta charset="utf-8"><title>GhostCart (${variant})</title>
<body style="font:16px system-ui;max-width:420px;margin:40px auto">
<h1>GhostCart</h1><p>Brass desk lamp — ₹1,499</p><button id="pay">Pay</button><p id="status" role="status"></p>
<script>
const fixed = ${JSON.stringify(variant === "fixed")};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
document.getElementById("pay").onclick = async () => {
  const s = document.getElementById("status");
  s.textContent = "Processing payment…";
  const key = fixed ? crypto.randomUUID() : undefined;
  for (let attempt = 0; attempt < (fixed ? 10 : 3); attempt++) {
    try {
      const r = await fetch("/api/orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: ["lamp"], key }) });
      const o = await r.json();
      s.textContent = "Order placed ✓ " + o.id;
      return;
    } catch {
      if (fixed) s.textContent = "Connection lost — confirming your payment…";
      await sleep(fixed ? Math.min(500 * 2 ** attempt, 2000) : 2000 * (attempt + 1));
    }
  }
  s.textContent = fixed ? "Still confirming" : "Payment failed — please try again";
};
</script>`;
  const server = createServer((req, res) => {
    const received = performance.now();
    const url = new URL(req.url, "http://x");
    let body = "";
    req.on("data", (c) => { body += c; if (body.length > 10_000) req.destroy(); });
    req.on("end", () => {
      if (req.method === "GET" && url.pathname === "/") return res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page);
      if (req.method === "GET" && url.pathname === "/go-home") return res.writeHead(302, { location: "/" }).end();
      if (req.method === "GET" && url.pathname === "/api/orders") return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(orders));
      if (req.method === "POST" && url.pathname === "/api/reset") { orders = []; return res.writeHead(204).end(); }
      if (req.method === "POST" && url.pathname === "/api/orders") {
        let b;
        try { b = JSON.parse(body); } catch { return res.writeHead(400).end(); }
        const existing = variant === "fixed" && b.key ? orders.find((o) => o.key === b.key) : undefined;
        const order = existing ?? { id: `ord-${orders.length + 1}`, key: b.key, items: b.items };
        if (!existing) orders.push(order); // commit point
        const commit = Math.round(performance.now() - received);
        // Receipt + email after commit: the phantom window.
        return setTimeout(() => res.writeHead(201, { "content-type": "application/json", "x-ghost-commit": String(commit) }).end(JSON.stringify(order)), 150);
      }
      res.writeHead(404).end();
    });
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({ server, port: server.address().port })));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { port } = await start({ port: Number(process.env.PORT ?? 3000) });
  console.log(`GhostCart (${process.env.VARIANT ?? "vulnerable"}) on http://127.0.0.1:${port}`);
}
