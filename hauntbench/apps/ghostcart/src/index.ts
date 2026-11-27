import type { AppAdapter, BenchApp, Invariant } from "@ghost-trap/engine";

export interface Product {
  sku: string;
  name: string;
  priceInr: number;
}
export const CATALOG: Product[] = [
  { sku: "lamp", name: "Brass desk lamp", priceInr: 1499 },
  { sku: "mug", name: "Ceramic mug", priceInr: 349 },
  { sku: "notebook", name: "Dot-grid notebook", priceInr: 299 },
];

export interface Order {
  id: string;
  checkoutId: string;
  idempotencyKey?: string;
  items: string[];
  totalInr: number;
}
export interface CartServer {
  orders: Order[];
  charges: { orderId: string; amountInr: number }[];
}
export type CheckoutStatus = "browsing" | "paying" | "reconnecting" | "placed" | "failed";
export interface CartClient {
  checkoutId: string;
  items: string[];
  status: CheckoutStatus;
  message: string;
  orderId?: string;
  attempts: number;
  /** Every confirmation the UI has shown the user. */
  toasts: string[];
}

const total = (items: string[]) => items.reduce((n, sku) => n + (CATALOG.find((p) => p.sku === sku)?.priceInr ?? 0), 0);
const ordersFor = (s: CartServer, checkoutId: string) => s.orders.filter((o) => o.checkoutId === checkoutId);

function createServer(dedupe: boolean) {
  return () => {
    const state: CartServer = { orders: [], charges: [] };
    return {
      state,
      // The card is charged before commit; the receipt + email render after it, so the phantom window is real.
      costMs: () => ({ beforeCommit: 90, afterCommit: 140 }),
      handle(req: { method: string; path: string; body?: unknown }, ctx: { commit(): void }) {
        if (req.method === "GET" && req.path === "/products") return { status: 200, body: CATALOG };
        if (req.method === "POST" && req.path === "/orders") {
          const b = req.body as { checkoutId: string; items: string[]; idempotencyKey?: string };
          if (dedupe && b.idempotencyKey) {
            const existing = state.orders.find((o) => o.idempotencyKey === b.idempotencyKey);
            if (existing) return { status: 200, body: existing };
          }
          const order: Order = { id: `ord-${state.orders.length + 1}`, checkoutId: b.checkoutId, items: b.items, totalInr: total(b.items) };
          if (b.idempotencyKey) order.idempotencyKey = b.idempotencyKey;
          state.orders.push(order);
          state.charges.push({ orderId: order.id, amountInr: order.totalInr });
          ctx.commit();
          return { status: 201, body: order };
        }
        return { status: 404 };
      },
    };
  };
}

const invariants: Invariant<CartServer, CartClient>[] = [
  {
    id: "one-order-per-checkout",
    description: "A checkout creates at most one order and one card charge",
    check: (w) => {
      for (const c of Object.values(w.clients)) {
        const orders = ordersFor(w.server, c.checkoutId);
        if (orders.length > 1) {
          const charged = w.server.charges.filter((ch) => orders.some((o) => o.id === ch.orderId));
          return {
            message: `${orders.length} orders for one checkout`,
            claim: c.toasts.length ? c.toasts.join(" · ") : c.message,
            evidence: `${orders.length} orders in database · card charged ${charged.length} times (₹${charged.reduce((n, ch) => n + ch.amountInr, 0).toLocaleString("en-IN")})`,
          };
        }
      }
      return null;
    },
  },
  {
    id: "ui-matches-ledger",
    description: "After recovery, what the user was told matches the ledger",
    eventual: true,
    check: (w) => {
      for (const c of Object.values(w.clients)) {
        const n = ordersFor(w.server, c.checkoutId).length;
        if (c.status === "failed" && n > 0)
          return { message: "told the payment failed, but it was charged", claim: c.message, evidence: `${n} order${n > 1 ? "s" : ""} in database · card charged` };
        if (c.status === "placed" && n !== 1)
          return { message: `confirmed, but ${n} orders exist`, claim: c.message, evidence: `${n} orders in database` };
      }
      return null;
    },
  },
];

function variant(kind: "vulnerable" | "fixed"): AppAdapter<CartServer, CartClient> {
  const fixed = kind === "fixed";
  return {
    name: "ghostcart",
    variant: kind,
    baselineLatencyMs: 60,
    createServer: createServer(fixed),
    createClient: (_id, ctx) => ({
      state: { checkoutId: `chk-${ctx.rng.int(1e9).toString(36)}`, items: [], status: "browsing", message: "", attempts: 0, toasts: [] },
    }),
    actions: {
      async browse(_c, ctx) {
        await ctx.transport.send({ method: "GET", path: "/products" }).catch(() => undefined);
      },
      async addItem(c, _ctx, sku) {
        c.state.items.push(String(sku));
        c.state.message = `${c.state.items.length} item${c.state.items.length > 1 ? "s" : ""} in cart · ₹${total(c.state.items).toLocaleString("en-IN")}`;
      },
      async pay(c, ctx) {
        const s = c.state;
        s.status = "paying";
        s.message = "Processing payment…";
        const body = { checkoutId: s.checkoutId, items: s.items, ...(fixed ? { idempotencyKey: `idem-${s.checkoutId}` } : {}) };
        // Vulnerable: 2 blind retries with a fresh request (no idempotency key), then give up.
        // Fixed: same key on every retry, back off, and keep confirming instead of claiming failure.
        const maxAttempts = fixed ? 12 : 3;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          s.attempts++;
          try {
            const res = await ctx.transport.send({ method: "POST", path: "/orders", body });
            const order = res.body as Order;
            s.status = "placed";
            s.orderId = order.id;
            s.message = `Order placed ✓ · ${order.id}`;
            s.toasts.push("Order placed ✓");
            return;
          } catch {
            if (fixed) {
              s.status = "reconnecting";
              s.message = "Connection lost — confirming your payment…";
            }
            await ctx.sleep(fixed ? Math.min(500 * 2 ** attempt, 2000) : 2000 * (attempt + 1));
          }
        }
        if (fixed) {
          s.message = "Still confirming — you will not be charged twice";
          return;
        }
        s.status = "failed";
        s.message = "Payment failed — please try again";
      },
    },
    invariants,
  };
}

export const ghostcart: BenchApp<CartServer, CartClient> = {
  id: "ghostcart",
  title: "GhostCart",
  tagline: "Checkout: add to cart, pay",
  plantedBug: "On a network error, pay() retries POST /orders up to 2× as a fresh request with no idempotency key; the server creates a new order (and charge) for each.",
  fix: "One idempotency key per checkout, reused on every retry; the server returns the existing order for a repeated key. The client keeps confirming instead of reporting failure.",
  variants: { vulnerable: variant("vulnerable"), fixed: variant("fixed") },
  journeys: {
    checkout: {
      name: "checkout",
      clients: ["shopper"],
      steps: [
        { client: "shopper", action: "browse" },
        { client: "shopper", action: "addItem", arg: "lamp", delayMs: 600 },
        { client: "shopper", action: "addItem", arg: "mug", delayMs: 500 },
        { client: "shopper", action: "pay", delayMs: 800 },
      ],
      recoveryMs: 15_000,
    },
  },
  defaultJourney: "checkout",
  anchorPresets: [
    { id: "phantom", label: "40 ms after POST /orders commits (phantom response)", anchor: { type: "server:commit", route: "POST /orders" }, offsetMs: 40 },
    { id: "in-flight", label: "while POST /orders is in flight, before commit", anchor: { type: "request:start", route: "POST /orders" }, offsetMs: 30 },
    { id: "pre-send", label: "just before POST /orders is sent", anchor: { type: "request:start", route: "POST /orders" }, offsetMs: -200 },
  ],
  sweepAnchor: { type: "server:commit", route: "POST /orders" },
};
