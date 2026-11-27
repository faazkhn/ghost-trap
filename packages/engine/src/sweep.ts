import type { Ghost } from "@ghost-trap/ghost-format";
import { hash32 } from "./ports.js";
import { outageImpairment } from "./haunting.js";
import { runUniverses } from "./universe.js";
import type { AnchorSelector, AppAdapter, Journey } from "./types.js";

export interface Grid {
  outageMs: number[];
  offsetMs: number[];
}
export const DEFAULT_GRID: Grid = {
  outageMs: [100, 200, 400, 800, 1200, 1600, 2400, 3200, 4800],
  offsetMs: Array.from({ length: 21 }, (_, i) => -400 + i * 100),
};

export type CellStatus = "pass" | "fail" | "flaky" | "unarmed";
export interface Cell {
  outageMs: number;
  offsetMs: number;
  status: CellStatus;
  failures: number;
  unarmed: number;
  repeats: number;
  /** failures / armed runs (repeats − unarmed); 0 when failures is 0 */
  rate: number;
  invariantIds: string[];
}

/**
 * Classify a sweep cell.
 *
 * If any run failed, the cell is judged on its armed runs only: 'fail' when every
 * armed run failed, otherwise 'flaky' (rate = failures / armed runs).  'unarmed'
 * is returned only when no run failed and at least one run was unarmed.
 */
export function classifyCell(failures: number, repeats: number, unarmed = 0): CellStatus {
  if (failures > 0) {
    const armed = repeats - unarmed;
    if (failures >= armed) return "fail";
    return "flaky";
  }
  if (unarmed > 0) return "unarmed";
  return "pass";
}

export interface SweepOptions {
  ghost: Ghost;
  anchor: AnchorSelector;
  seed: number;
  grid?: Grid;
  repeats?: number;
  clients?: string[];
  ghosts?: Record<string, Ghost>;
  onProgress?: (done: number, total: number) => void;
}
export interface SweepResult {
  app: string;
  variant: string;
  journey: string;
  ghostId: string;
  anchor: AnchorSelector;
  grid: Grid;
  repeats: number;
  seed: number;
  cells: Cell[];
  /** Control-universe failures across all runs: non-zero means the app or its invariants are broken. */
  controlFailures: number;
  runs: number;
}

export const cellSeed = (seed: number, outageMs: number, offsetMs: number, repeat: number) => hash32(`cell:${outageMs}:${offsetMs}#${repeat}`, seed);

/** Haunting Threshold: outage duration × offset from the anchor, `repeats` runs per cell. */
export async function sweepThreshold<S, C>(app: AppAdapter<S, C>, journey: Journey, o: SweepOptions): Promise<SweepResult> {
  const grid = o.grid ?? DEFAULT_GRID;
  const repeats = o.repeats ?? 5;
  const ghosts = { ...o.ghosts, [o.ghost.id]: o.ghost };
  const cells: Cell[] = [];
  let controlFailures = 0;
  const total = grid.outageMs.length * grid.offsetMs.length;
  for (const outageMs of grid.outageMs) {
    for (const offsetMs of grid.offsetMs) {
      const imp = outageImpairment(o.ghost, o.anchor, offsetMs, { durationMs: outageMs, ...(o.clients ? { clients: o.clients } : {}) });
      let failures = 0;
      let unarmed = 0;
      const ids = new Set<string>();
      for (let r = 0; r < repeats; r++) {
        const u = await runUniverses(app, journey, [imp], { seed: cellSeed(o.seed, outageMs, offsetMs, r), ghosts });
        if (u.control.verdict === "fail") controlFailures++;
        if (u.haunted.verdict === "fail") failures++;
        if (u.haunted.verdict === "unarmed") unarmed++;
        u.haunted.failedInvariantIds.forEach((id) => ids.add(id));
      }
      const armed = repeats - unarmed;
      cells.push({ outageMs, offsetMs, status: classifyCell(failures, repeats, unarmed), failures, unarmed, repeats, rate: failures > 0 && armed > 0 ? failures / armed : 0, invariantIds: [...ids].sort() });
      o.onProgress?.(cells.length, total);
    }
  }
  return { app: app.name, variant: app.variant, journey: journey.name, ghostId: o.ghost.id, anchor: o.anchor, grid, repeats, seed: o.seed, cells, controlFailures, runs: total * repeats * 2 };
}

export interface SweepComparison {
  /** Cells that were fail/flaky before and pass after: "safe region grew by N cells". */
  grewBy: number;
  stillBroken: number;
  /** Cells that passed before and do not pass after. */
  regressions: number;
  before: Record<CellStatus, number>;
  after: Record<CellStatus, number>;
}

export function compareSweeps(before: SweepResult, after: SweepResult): SweepComparison {
  const count = (r: SweepResult) => {
    const c: Record<CellStatus, number> = { pass: 0, fail: 0, flaky: 0, unarmed: 0 };
    r.cells.forEach((x) => c[x.status]++);
    return c;
  };
  const key = (c: Cell) => `${c.outageMs}:${c.offsetMs}`;
  const afterBy = new Map(after.cells.map((c) => [key(c), c]));
  let grewBy = 0;
  let stillBroken = 0;
  let regressions = 0;
  for (const b of before.cells) {
    const a = afterBy.get(key(b));
    if (!a) continue;
    const broke = (s: CellStatus) => s === "fail" || s === "flaky";
    if (broke(b.status) && a.status === "pass") grewBy++;
    if (broke(b.status) && broke(a.status)) stillBroken++;
    if (b.status === "pass" && a.status !== "pass") regressions++;
  }
  return { grewBy, stillBroken, regressions, before: count(before), after: count(after) };
}
