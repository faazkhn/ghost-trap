// Playwright adapter: the same lifecycle model on a real browser and a real clock.
import { chromium, type Browser, type BrowserContext, type Route } from "playwright";
import type { Ghost } from "@ghost-trap/ghost-format";
import type { AnchorEvent, Haunting, Violation } from "@ghost-trap/engine";
import type { GhostTrapConfig } from "./config.js";
import { RealHaunting, type RealClock, type RealRecord, type RouteLike } from "./real-haunting.js";

export const realClock: RealClock = { now: () => performance.now(), sleep: (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms))) };

export interface RealUniverse {
  universe: "control" | "haunted";
  invariants: { id: string; status: "pass" | "fail"; violation?: Violation }[];
  records: RealRecord[];
  anchors: AnchorEvent[];
  impairments: ("armed" | "unarmed")[];
  verdict: "pass" | "fail" | "unarmed";
  journeyError?: string;
}

function routeLike(route: Route): RouteLike {
  return {
    method: () => route.request().method(),
    url: () => route.request().url(),
    async fetch() {
      // No redirect following: the browser must see the 3xx itself, or it renders the target body at the old URL.
      const response = await route.fetch({ maxRedirects: 0 });
      const h = response.headers()["x-ghost-commit"];
      const n = h === undefined ? NaN : Number(h);
      return Number.isFinite(n) && n >= 0 ? { response, commitOffsetMs: n } : { response };
    },
    fulfill: (response) => route.fulfill({ response: response as Awaited<ReturnType<Route["fetch"]>> }),
    abort: () => route.abort("internetdisconnected"),
  };
}

async function runOne(browser: Browser, cfg: GhostTrapConfig, journey: string, haunting: Haunting, ghosts: Record<string, Ghost>, controlAnchors: AnchorEvent[], universe: "control" | "haunted"): Promise<RealUniverse> {
  // Service workers would bypass page.route; block them so every request is seen (documented limitation).
  const ctx: BrowserContext = await browser.newContext({ baseURL: cfg.baseUrl, serviceWorkers: "block" });
  await cfg.reset(ctx.request);
  const page = await ctx.newPage();
  const h = new RealHaunting(haunting, ghosts, realClock, controlAnchors);
  const origin = new URL(cfg.baseUrl).origin;
  // Only the app's own origin is haunted; third-party requests pass through untouched.
  await page.route((u) => u.origin === origin, (route) => void h.handle(routeLike(route)).catch(() => route.abort().catch(() => undefined)));

  // CDP conditions follow the haunting (offline + throughput). Latency is applied per leg in the
  // route handler, which needs leg timing to classify phases; CDP latency stays 0 to avoid double counting.
  // Never CDP packetLoss: it only affects WebRTC.
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  let last = "";
  const poll = setInterval(() => {
    const c = h.condition(realClock.now());
    const kbps = (x: number | null) => (x === null ? -1 : (x * 1000) / 8);
    const next = { offline: c.offline, latency: 0, downloadThroughput: c.offline ? 0 : kbps(c.downKbps), uploadThroughput: c.offline ? 0 : kbps(c.upKbps) };
    const key = JSON.stringify(next);
    if (key !== last) {
      last = key;
      void cdp.send("Network.emulateNetworkConditions", next).catch(() => undefined);
    }
  }, 50);

  let journeyError: string | undefined;
  h.emit("journey:start");
  try {
    await cfg.journeys[journey]!({ page, baseUrl: cfg.baseUrl });
  } catch (e) {
    journeyError = (e as Error).message.split("\n")[0];
  }
  await realClock.sleep(cfg.recoveryMs ?? 8000);
  clearInterval(poll);
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }).catch(() => undefined);

  const invariants: RealUniverse["invariants"] = [];
  for (const inv of cfg.invariants) {
    const v = await inv.check({ page, request: ctx.request, universe });
    invariants.push(v ? { id: inv.id, status: "fail", violation: v } : { id: inv.id, status: "pass" });
  }
  await ctx.close();
  const failed = invariants.some((i) => i.status === "fail");
  const r: RealUniverse = {
    universe,
    invariants,
    records: h.records,
    anchors: h.anchors,
    impairments: h.status,
    verdict: failed ? "fail" : h.status.includes("unarmed") ? "unarmed" : "pass",
  };
  if (journeyError) r.journeyError = journeyError;
  return r;
}

export async function releaseReal(cfg: GhostTrapConfig, journey: string, haunting: Haunting, ghosts: Record<string, Ghost>, opts: { headed?: boolean } = {}) {
  if (!cfg.journeys[journey]) throw new Error(`unknown journey "${journey}" — config has: ${Object.keys(cfg.journeys).join(", ")}`);
  const browser = await chromium.launch({ headless: !opts.headed });
  try {
    const control = await runOne(browser, cfg, journey, [], ghosts, [], "control");
    const haunted = await runOne(browser, cfg, journey, haunting, ghosts, control.anchors, "haunted");
    return { control, haunted };
  } finally {
    await browser.close();
  }
}
