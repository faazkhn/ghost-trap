// Real browser, real clock, real HTTP server: the phantom response through Playwright routes.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { outageImpairment } from "@ghost-trap/engine";
import { loadGhosts } from "./config.js";
import { releaseReal } from "./adapter.js";
// @ts-expect-error plain ESM example server, no types
import { start } from "../examples/ghostcart-http/server.mjs";
import exampleConfig from "../examples/ghostcart-http/ghost-trap.config.js";

const ghosts = loadGhosts(new URL("../../../ghostatlas/specimens/", import.meta.url).pathname);
const wraith = ghosts["syn-tunnel-wraith"]!;

async function config(variant: "vulnerable" | "fixed") {
  const { server, port } = (await start({ variant })) as { server: Server; port: number };
  return { server, cfg: { ...exampleConfig, baseUrl: `http://127.0.0.1:${port}`, recoveryMs: 4000 } };
}

describe("adapter routing", () => {
  it("lets the browser follow redirects (the page lands on the redirect target)", async () => {
    const { server, cfg } = await config("vulnerable");
    try {
      let landed = "";
      const r = await releaseReal({ ...cfg, recoveryMs: 0, journeys: { hop: async ({ page, baseUrl }) => { await page.goto(`${baseUrl}/go-home`); landed = new URL(page.url()).pathname; } } }, "hop", [], ghosts);
      expect(r.control.journeyError).toBeUndefined();
      expect(landed).toBe("/");
    } finally {
      server.close();
    }
  }, 60_000);
});

describe.each(["vulnerable", "fixed"] as const)("ghost-trap release on a real browser (%s)", (variant) => {
  let server: Server;
  let cfg: Awaited<ReturnType<typeof config>>["cfg"];
  beforeAll(async () => ({ server, cfg } = await config(variant)));
  afterAll(() => server?.close());

  it("phantom response after POST /api/orders commits", async () => {
    const haunting = [outageImpairment(wraith, cfg.anchors["after-order-commit"]!, 0, { durationMs: 1500 })];
    const r = await releaseReal(cfg, "checkout", haunting, ghosts);
    expect(r.control.verdict).toBe("pass");
    expect(r.haunted.records.some((x) => x.outcome === "phantom" && !x.commitApproximate)).toBe(true);
    expect(r.haunted.verdict).toBe(variant === "vulnerable" ? "fail" : "pass");
  }, 60_000);
});
