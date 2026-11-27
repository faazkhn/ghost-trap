import type { Ghost } from "@ghost-trap/ghost-format";
import { hash32 } from "./ports.js";
import { impairmentMs } from "./haunting.js";
import { runUniverses } from "./universe.js";
import type { AppAdapter, Haunting, Journey } from "./types.js";

export interface ShrinkStep {
  kind: "remove" | "trim" | "offset";
  description: string;
  haunting: Haunting;
}
export interface HauntingSize {
  impairments: number;
  windowMs: number;
}
export interface ExorcismResult {
  invariantId: string;
  original: Haunting;
  minimal: Haunting;
  steps: ShrinkStep[];
  candidatesTried: number;
  reproduction: { runs: number; failures: number; rate: number };
  size: { before: HauntingSize; after: HauntingSize };
}
export interface ExorcismOptions {
  seed: number;
  ghosts: Record<string, Ghost>;
  /** Invariant to preserve; defaults to the first one the original haunting violates. */
  invariantId?: string;
  /** Candidate accepted if it violates the same invariant in ≥ 1 of k runs. */
  k?: number;
  verifyRuns?: number;
  /** Window and offset resolution in app-time ms. */
  resolutionMs?: number;
  maxCandidates?: number;
  onStep?: (step: ShrinkStep) => void;
}

export const sizeOf = (h: Haunting): HauntingSize => ({ impairments: h.length, windowMs: h.reduce((n, i) => n + impairmentMs(i), 0) });

const runSeed = (seed: number, i: number) => (i === 0 ? seed : hash32(`verify#${i}`, seed));

/**
 * Minimise a failing haunting: remove impairments, then shorten windows, then pull offsets toward
 * 0 — keeping only candidates that violate the SAME invariant id. Deterministic for a seed.
 */
export async function exorcise<S, C>(app: AppAdapter<S, C>, journey: Journey, original: Haunting, o: ExorcismOptions): Promise<ExorcismResult> {
  const k = o.k ?? 3;
  const res = o.resolutionMs ?? 10;
  const maxCandidates = o.maxCandidates ?? 400;
  let tried = 0;

  const violates = async (h: Haunting, id: string | undefined, runs: number): Promise<{ failures: number; id: string | undefined }> => {
    let failures = 0;
    let found = id;
    for (let i = 0; i < runs; i++) {
      const u = await runUniverses(app, journey, h, { seed: runSeed(o.seed, i), ghosts: o.ghosts });
      const hit = found ? u.haunted.failedInvariantIds.includes(found) : u.haunted.failedInvariantIds.length > 0;
      if (hit) {
        found ??= u.haunted.failedInvariantIds[0];
        failures++;
      }
    }
    return { failures, id: found };
  };

  const first = await violates(original, o.invariantId, k);
  if (!first.failures || !first.id) throw new Error("exorcise: the original haunting does not reproduce a failure");
  const invariantId = first.id;
  const accepts = async (h: Haunting) => {
    if (tried >= maxCandidates) return false;
    tried++;
    return (await violates(h, invariantId, k)).failures > 0;
  };

  let cur = original.map((i) => ({ ...i, window: { ...i.window } }));
  const steps: ShrinkStep[] = [];
  const accept = (h: Haunting, kind: ShrinkStep["kind"], description: string) => {
    cur = h;
    const step = { kind, description, haunting: h };
    steps.push(step);
    o.onStep?.(step);
  };

  // 1. Remove impairments.
  for (let i = cur.length - 1; i >= 0 && cur.length > 1; i--) {
    const cand = cur.filter((_, j) => j !== i);
    if (await accepts(cand)) accept(cand, "remove", `removed impairment ${i + 1} (${Math.round(impairmentMs(cur[i]!))} ms of ${cur[i]!.ghostId})`);
  }

  // 2. Shorten each window: halve from the right, then from the left (keeping the rest in place).
  for (let i = 0; i < cur.length; i++) {
    for (const side of ["right", "left"] as const) {
      let cut = (cur[i]!.window.toMs - cur[i]!.window.fromMs) / 2;
      while (cut * (cur[i]!.scale ?? 1) >= res) {
        const imp = cur[i]!;
        const scale = imp.scale ?? 1;
        // Never cut more than half of what is left, or an accepted cut can invert the window.
        cut = Math.min(cut, (imp.window.toMs - imp.window.fromMs) / 2);
        if (cut * scale < res) break;
        const next =
          side === "right"
            ? { ...imp, window: { fromMs: imp.window.fromMs, toMs: imp.window.toMs - cut } }
            : { ...imp, window: { fromMs: imp.window.fromMs + cut, toMs: imp.window.toMs }, offsetMs: imp.offsetMs + cut * scale };
        const cand = cur.map((x, j) => (j === i ? next : x));
        if (await accepts(cand)) accept(cand, "trim", `window ${i + 1} → ${Math.round(impairmentMs(next))} ms (${side} end)`);
        else cut /= 2;
      }
    }
  }

  // 3. Pull offsets toward 0 (binary search on the distance).
  for (let i = 0; i < cur.length; i++) {
    let lo = 0;
    let hi = Math.abs(cur[i]!.offsetMs);
    const sign = Math.sign(cur[i]!.offsetMs);
    while (hi - lo >= res) {
      const mid = Math.round((lo + hi) / 2);
      const cand = cur.map((x, j) => (j === i ? { ...x, offsetMs: sign * mid } : x));
      if (await accepts(cand)) {
        accept(cand, "offset", `offset ${i + 1} → ${sign * mid} ms from anchor`);
        hi = mid;
      } else lo = mid;
    }
    if (lo === 0 && hi !== 0) {
      const cand = cur.map((x, j) => (j === i ? { ...x, offsetMs: 0 } : x));
      if (await accepts(cand)) accept(cand, "offset", `offset ${i + 1} → 0 ms from anchor`);
    }
  }

  const verifyRuns = o.verifyRuns ?? 10;
  const v = await violates(cur, invariantId, verifyRuns);
  return {
    invariantId,
    original,
    minimal: cur,
    steps,
    candidatesTried: tried,
    reproduction: { runs: verifyRuns, failures: v.failures, rate: v.failures / verifyRuns },
    size: { before: sizeOf(original), after: sizeOf(cur) },
  };
}
