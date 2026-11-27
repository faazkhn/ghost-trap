import type { Ghost } from "@ghost-trap/ghost-format";
import type { Certificate, ExorcismResult, Haunting, ReplayResult, ShrinkStep, SweepComparison, SweepResult, UniversesResult } from "@ghost-trap/engine";

/** Typed messages between the page and the engine Web Worker. Everything is structured-cloneable. */
export type Request =
  | { type: "release"; appId: string; variant: "vulnerable" | "fixed"; ghost: Ghost; presetId: string; seed: number }
  | { type: "exorcise"; appId: string; ghost: Ghost; haunting: Haunting; seed: number }
  | { type: "sweep"; appId: string; ghost: Ghost; seed: number }
  | { type: "certificate"; appId: string; ghost: Ghost; original: Haunting; minimal: Haunting; invariantId: string; seed: number; threshold?: Certificate["threshold"] }
  | { type: "replay"; cert: unknown };

export interface ReleaseResult {
  haunting: Haunting;
  result: UniversesResult;
  ms: number;
}
export interface SweepPair {
  vulnerable: SweepResult;
  fixed: SweepResult;
  comparison: SweepComparison;
  ms: { vulnerable: number; fixed: number };
}
export interface ReplayPair {
  cert: Certificate;
  vulnerable: ReplayResult;
  fixed: ReplayResult;
}

export interface ResultMap {
  release: ReleaseResult;
  exorcise: ExorcismResult & { ms: number };
  sweep: SweepPair;
  certificate: Certificate;
  replay: ReplayPair;
}
export type Progress = { kind: "step"; step: ShrinkStep } | { kind: "sweep"; variant: string; done: number; total: number };

export type WorkerOut =
  | { id: number; type: "progress"; progress: Progress }
  | { id: number; type: "done"; value: unknown }
  | { id: number; type: "error"; message: string };
