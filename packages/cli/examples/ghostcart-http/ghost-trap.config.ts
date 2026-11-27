import { defineConfig } from "../../src/config.js";

// Real-browser config for the example HTTP GhostCart (`node server.mjs`).
export default defineConfig({
  name: "ghostcart-http",
  baseUrl: process.env.GHOSTCART_URL ?? "http://127.0.0.1:3000",
  specimens: new URL("../../../../ghostatlas/specimens", import.meta.url).pathname,
  recoveryMs: Number(process.env.RECOVERY_MS ?? 8000),
  anchors: { "after-order-commit": { type: "server:commit", route: "POST /api/orders" } },
  journeys: {
    async checkout({ page, baseUrl }) {
      await page.goto(baseUrl);
      await page.getByRole("button", { name: "Pay" }).click();
      await page.getByText(/Order placed|Payment failed|Still confirming/).waitFor({ timeout: 30_000 });
    },
  },
  invariants: [
    {
      id: "one-order-per-checkout",
      description: "A checkout creates at most one order",
      async check({ request, page }) {
        const orders = (await (await request.get("/api/orders")).json()) as unknown[];
        if (orders.length <= 1) return null;
        return { message: `${orders.length} orders`, claim: await page.getByRole("status").innerText(), evidence: `${orders.length} orders in database` };
      },
    },
  ],
  async reset(request) {
    await request.post("/api/reset");
  },
});
