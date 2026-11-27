import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { parseGhost, type Ghost } from "@ghost-trap/ghost-format";
import { AnchorSelectorSchema, type AnchorSelector, type Violation } from "@ghost-trap/engine";
import type { APIRequestContext, Page } from "playwright";

export interface JourneyCtx {
  page: Page;
  baseUrl: string;
}
export interface InvariantCtx {
  page: Page;
  /** HTTP client bound to baseUrl, for reading the app's own state as evidence. */
  request: APIRequestContext;
  universe: "control" | "haunted";
}
export interface RealInvariant {
  id: string;
  description: string;
  check(ctx: InvariantCtx): Promise<Violation | null>;
}
export interface GhostTrapConfig {
  name: string;
  baseUrl: string;
  /** Directory of .ghost specimens (default: ./ghostatlas/specimens). */
  specimens?: string;
  journeys: Record<string, (ctx: JourneyCtx) => Promise<void>>;
  invariants: RealInvariant[];
  anchors: Record<string, AnchorSelector>;
  /** Restore server state between universes (control and haunted share one real server). Required. */
  reset: (request: APIRequestContext) => Promise<void>;
  /** Time to let retries and background sync finish after the journey (default 8000 ms). */
  recoveryMs?: number;
  /** Hosts besides loopback/private that you own and allow without --i-own-this-target. */
  allowHosts?: string[];
}

const ConfigSchema = z.object({
  name: z.string().min(1),
  baseUrl: z.url(),
  specimens: z.string().optional(),
  journeys: z.record(z.string(), z.function()),
  invariants: z.array(z.object({ id: z.string().min(1), description: z.string(), check: z.function() })).min(1),
  anchors: z.record(z.string(), AnchorSelectorSchema),
  // Required: control and haunted universes share one real server, so state must be reset between them.
  reset: z.function(),
  recoveryMs: z.number().min(0).max(120_000).optional(),
  allowHosts: z.array(z.string()).optional(),
});

/** Identity helper for typed configs. */
export const defineConfig = (c: GhostTrapConfig): GhostTrapConfig => c;

export async function loadConfig(path = "ghost-trap.config.ts"): Promise<GhostTrapConfig> {
  const abs = resolve(path);
  if (!existsSync(abs)) throw new Error(`config not found: ${abs} (run \`ghost-trap init\`)`);
  const mod = (await import(pathToFileURL(abs).href)) as { default?: unknown };
  const r = ConfigSchema.safeParse(mod.default);
  if (!r.success) throw new Error(`invalid ${path}: ${r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  return mod.default as GhostTrapConfig;
}

export function loadGhosts(dir: string): Record<string, Ghost> {
  const out: Record<string, Ghost> = {};
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".ghost"))) {
    const r = parseGhost(readFileSync(resolve(dir, f), "utf8"));
    if (!r.ok) throw new Error(`${f}: ${r.errors.map((e) => `${e.path} ${e.message}`).join("; ")}`);
    out[r.value.id] = r.value;
  }
  return out;
}

/** Find a ghost by id, or by species name (first match), e.g. "tunnel-wraith". */
export function pickGhost(ghosts: Record<string, Ghost>, key: string): Ghost {
  const g = ghosts[key] ?? Object.values(ghosts).find((x) => x.species === key);
  if (!g) throw new Error(`no ghost "${key}" — available: ${Object.values(ghosts).map((x) => `${x.id} (${x.species ?? "unclassified"})`).join(", ") || "none"}`);
  return g;
}

export const CONFIG_TEMPLATE = `import { defineConfig } from "@ghost-trap/cli";

// GHOST TRAP config. Verdicts come only from these invariant functions.
export default defineConfig({
  name: "my-app",
  baseUrl: "http://localhost:3000",
  specimens: "./ghostatlas/specimens",
  anchors: {
    // "server said yes" moment: the response to this route arriving counts as commit
    // (send an x-ghost-commit: <ms since request received> header for an exact commit point).
    "after-order-commit": { type: "server:commit", route: "POST /api/orders" },
  },
  journeys: {
    async checkout({ page, baseUrl }) {
      await page.goto(baseUrl);
      await page.getByRole("button", { name: "Pay" }).click();
      await page.getByText(/Order placed|Payment failed/).waitFor({ timeout: 20_000 });
    },
  },
  invariants: [
    {
      id: "one-order-per-checkout",
      description: "A checkout creates at most one order",
      async check({ request }) {
        const orders = (await (await request.get("/api/orders")).json()) as unknown[];
        return orders.length > 1 ? { message: \`\${orders.length} orders\`, evidence: \`\${orders.length} orders in database\` } : null;
      },
    },
  ],
  async reset(request) {
    await request.post("/api/reset");
  },
});
`;
