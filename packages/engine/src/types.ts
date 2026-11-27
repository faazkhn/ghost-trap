import { z } from "zod";
import type { Rng } from "./ports.js";

export interface Req {
  method: string;
  path: string;
  body?: unknown;
}
export interface Res {
  status: number;
  body?: unknown;
}

/** What the client sees when the network eats a request. It never learns which phase it was. */
export class NetworkError extends Error {
  constructor() {
    super("network error");
    this.name = "NetworkError";
  }
}

export interface Transport {
  send(req: Req): Promise<Res>;
}

export interface ServerCtx {
  /** Call at the durability point (row inserted, card charged). Makes the phantom phase observable. */
  commit(): void;
  now: number;
  rng: Rng;
}
export interface ServerHandle<S> {
  state: S;
  handle(req: Req, ctx: ServerCtx): Res;
  /** Declared handler cost on the virtual clock. */
  costMs(req: Req): { beforeCommit: number; afterCommit: number };
}

export interface ClientCtx {
  id: string;
  transport: Transport;
  sleep(ms: number): Promise<void>;
  now(): number;
  rng: Rng;
  mark(name: string): void;
}
export interface ClientHandle<C> {
  state: C;
}

export interface Violation {
  message: string;
  /** What the app's own UI claims, e.g. "Order placed ✓". */
  claim?: string;
  /** What the evidence says, e.g. "2 orders in database · card charged twice". */
  evidence?: string;
}
export interface World<S, C> {
  server: S;
  clients: Record<string, C>;
  lifecycle: readonly LifecycleRecord[];
  now: number;
}
export interface Invariant<S, C> {
  id: string;
  description: string;
  /** Checked only after the recovery deadline. */
  eventual?: boolean;
  check(world: World<S, C>): Violation | null;
}

export interface AppAdapter<S = unknown, C = unknown> {
  name: string;
  variant: string;
  /** One-way latency of the healthy network in the lab. */
  baselineLatencyMs: number;
  createServer(rng: Rng): ServerHandle<S>;
  createClient(id: string, ctx: ClientCtx): ClientHandle<C>;
  actions: Record<string, (client: ClientHandle<C>, ctx: ClientCtx, arg?: unknown) => Promise<void>>;
  invariants: Invariant<S, C>[];
}

export const AnchorSelectorSchema = z.strictObject({
  type: z.enum(["journey:start", "request:start", "server:commit", "response:deliver", "mark"]),
  route: z.string().optional(),
  name: z.string().optional(),
  client: z.string().optional(),
  occurrence: z.number().int().positive().optional(),
});
export type AnchorSelector = z.infer<typeof AnchorSelectorSchema>;

export const ImpairmentSchema = z.strictObject({
  ghostId: z.string(),
  /** Window into the ghost's own time. */
  window: z.strictObject({ fromMs: z.number().min(0), toMs: z.number().min(0) }),
  /** Stretch applied to the window (a recorded `stretch`): app duration = (to - from) × scale. */
  scale: z.number().positive().optional(),
  anchor: AnchorSelectorSchema,
  /**
   * Where window.fromMs lands, relative to the anchor. If the window's first outage would start
   * before the anchor, it is placed from the control universe's anchor time; otherwise it arms
   * when the haunted universe's own anchor fires (conditions before that instant are skipped).
   */
  offsetMs: z.number(),
  /** `possess`: only these clients are haunted (default: all). */
  clients: z.array(z.string()).optional(),
});
export type Impairment = z.infer<typeof ImpairmentSchema>;
export type Haunting = Impairment[];

export const JourneySchema = z.strictObject({
  name: z.string(),
  clients: z.array(z.string()).min(1),
  steps: z.array(z.strictObject({ client: z.string(), action: z.string(), arg: z.unknown().optional(), delayMs: z.number().min(0).optional() })),
  recoveryMs: z.number().min(0).optional(),
});
export type Journey = z.infer<typeof JourneySchema>;

export type Outcome = "pending" | "delivered" | "pre-send" | "dropped-before-commit" | "phantom" | "response-lost";
export interface LifecycleRecord {
  id: number;
  client: string;
  route: string;
  sentAt: number;
  committedAt?: number;
  commitCount: number;
  endedAt?: number;
  outcome: Outcome;
}

export interface AnchorEvent {
  type: AnchorSelector["type"];
  t: number;
  route?: string;
  name?: string;
  client?: string;
}

export interface AnchorPreset {
  id: string;
  label: string;
  anchor: AnchorSelector;
  /** Where the ghost's outage begins, relative to the anchor. */
  offsetMs: number;
  /** `possess`: which clients the preset haunts (default: all). */
  clients?: string[];
}

/** A HauntBench app: vulnerable and fixed variants plus what the lab needs to drive it. */
export interface BenchApp<S = any, C = any> {
  id: string;
  title: string;
  tagline: string;
  /** Disclosed, deliberately planted bug (see the app's README). */
  plantedBug: string;
  fix: string;
  variants: { vulnerable: AppAdapter<S, C>; fixed: AppAdapter<S, C> };
  journeys: Record<string, Journey>;
  defaultJourney: string;
  anchorPresets: AnchorPreset[];
  /** Anchor the Haunting Threshold sweep is measured against. */
  sweepAnchor: AnchorSelector;
  sweepClients?: string[];
}
