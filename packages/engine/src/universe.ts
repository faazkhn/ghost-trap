import { compileTimeline, conditionAt, type Ghost, type Timeline } from "@ghost-trap/ghost-format";
import { drainMicrotasks, makeRng, VirtualClock } from "./ports.js";
import {
  NetworkError,
  type AnchorEvent,
  type AnchorSelector,
  type AppAdapter,
  type ClientCtx,
  type ClientHandle,
  type Haunting,
  type Journey,
  type LifecycleRecord,
  type Req,
  type Res,
  type Violation,
  type World,
} from "./types.js";

export interface UniverseOptions {
  seed: number;
  ghosts: Record<string, Ghost>;
  /** Record a state snapshot after every event (lab scrubber). Off for sweeps. */
  snapshots?: boolean;
  recoveryMs?: number;
  /** Anchor log of the control universe; places impairments with negative offsets. */
  controlAnchors?: readonly AnchorEvent[];
  hardLimitMs?: number;
}

export interface InvariantResult {
  id: string;
  description: string;
  eventual: boolean;
  status: "pass" | "fail";
  violation?: Violation;
  firstViolationAt?: number;
}
export interface ImpairmentStatus {
  index: number;
  status: "armed" | "unarmed";
  /** Why an impairment did not count, e.g. "window ended before the run" or "misplaced". */
  reason?: string;
  startMs?: number;
  endMs?: number;
}
export interface Snapshot {
  t: number;
  label: string;
  server: unknown;
  clients: Record<string, unknown>;
  lifecycleCount: number;
}
export interface UniverseResult<S = unknown, C = unknown> {
  /** `unarmed` when nothing failed but part of the haunting never fired: never counted as a pass. */
  verdict: "pass" | "fail" | "unarmed";
  invariants: InvariantResult[];
  failedInvariantIds: string[];
  server: S;
  clients: Record<string, C>;
  lifecycle: LifecycleRecord[];
  anchors: AnchorEvent[];
  impairments: ImpairmentStatus[];
  journeyCompleted: boolean;
  journeyEndedAt?: number;
  endedAt: number;
  firstViolationAt?: number;
  actionErrors: { client: string; action: string; message: string }[];
  snapshots?: Snapshot[];
}

const timelineCache = new WeakMap<Ghost, Timeline>();
export function timelineOf(g: Ghost): Timeline {
  let tl = timelineCache.get(g);
  if (!tl) timelineCache.set(g, (tl = compileTimeline(g)));
  return tl;
}

export function matchesAnchor(sel: AnchorSelector, ev: AnchorEvent): boolean {
  return (
    sel.type === ev.type &&
    (sel.route === undefined || sel.route === ev.route) &&
    (sel.name === undefined || sel.name === ev.name) &&
    (sel.client === undefined || sel.client === ev.client)
  );
}

/** The anchor time of the selector's occurrence in an event log, if it fired. */
export function findAnchor(sel: AnchorSelector, log: readonly AnchorEvent[]): number | undefined {
  let n = 0;
  for (const ev of log) if (matchesAnchor(sel, ev) && ++n === (sel.occurrence ?? 1)) return ev.t;
  return undefined;
}

const clone = <T>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)));

interface Active {
  start: number;
  end: number;
  fromMs: number;
  scale: number;
  tl: Timeline;
  clients?: string[] | undefined;
}
interface InFlight {
  rec: LifecycleRecord;
  handled: boolean;
  reject: (e: Error) => void;
}

export async function runUniverse<S, C>(
  app: AppAdapter<S, C>,
  journey: Journey,
  haunting: Haunting,
  opts: UniverseOptions,
): Promise<UniverseResult<S, C>> {
  const clock = new VirtualClock();
  const rng = makeRng(opts.seed);
  const netRng = rng.fork("net");
  const serverRng = rng.fork("server");
  const recoveryMs = opts.recoveryMs ?? journey.recoveryMs ?? 10_000;
  const hardLimit = opts.hardLimitMs ?? 120_000;

  const lifecycle: LifecycleRecord[] = [];
  const anchors: AnchorEvent[] = [];
  const inflight = new Set<InFlight>();
  const active: Active[] = [];
  const status: ImpairmentStatus[] = haunting.map((_, index) => ({ index, status: "unarmed" }));
  const counts = haunting.map(() => 0);

  const ghostTl = (id: string): Timeline => {
    const g = opts.ghosts[id];
    if (!g) throw new Error(`haunting references unknown ghost "${id}"`);
    return timelineOf(g);
  };

  /**
   * Where the window's first offline instant lands relative to the anchor. Placement keys off this,
   * not the window start: padding an outage with the ghost's real pre-outage conditions must not
   * turn an "after commit" haunting into one placed from control timing.
   */
  const outageLead = (index: number): number => {
    const imp = haunting[index]!;
    const tl = ghostTl(imp.ghostId);
    const fromMs = Math.min(imp.window.fromMs, imp.window.toMs);
    const toMs = Math.max(imp.window.fromMs, imp.window.toMs);
    const first = tl.segments.find((seg) => seg.offline && seg.to > fromMs && seg.from < toMs);
    return imp.offsetMs + (first ? Math.max(first.from, fromMs) - fromMs : 0) * (imp.scale ?? 1);
  };
  const leads = haunting.map((_, i) => outageLead(i));

  const affects = (clients: string[] | undefined, client: string) => !clients || clients.includes(client);

  /** Network condition for one client at time t: baseline, overridden by active impairments. */
  const condition = (client: string, t: number): { offline: boolean; latencyMs: number } => {
    // Draw first: an early offline return must not desynchronise the RNG from the control universe.
    const jitter = 0.85 + 0.3 * netRng.next();
    let ghostLatency = 0;
    for (const a of active) {
      if (t < a.start || t >= a.end || !affects(a.clients, client)) continue;
      const seg = conditionAt(a.tl, a.fromMs + (t - a.start) / a.scale);
      if (!seg) continue;
      if (seg.offline) return { offline: true, latencyMs: 0 };
      ghostLatency = Math.max(ghostLatency, seg.latencyMs);
    }
    const base = app.baselineLatencyMs * jitter;
    return { offline: false, latencyMs: Math.max(base, ghostLatency) };
  };

  /** An outage begins: every in-flight request of an affected client dies in its current phase. */
  const outageBegins = (clients: string[] | undefined) => {
    for (const f of [...inflight]) {
      if (!affects(clients, f.rec.client)) continue;
      inflight.delete(f);
      f.rec.outcome = !f.handled ? "dropped-before-commit" : f.rec.commitCount > 0 ? "phantom" : "response-lost";
      f.rec.endedAt = clock.now();
      f.reject(new NetworkError());
    }
  };

  const arm = (index: number, anchorAt: number) => {
    const imp = haunting[index]!;
    const tl = ghostTl(imp.ghostId);
    const scale = imp.scale ?? 1;
    const fromMs = Math.min(imp.window.fromMs, imp.window.toMs);
    const toMs = Math.min(Math.max(imp.window.fromMs, imp.window.toMs), tl.durationMs);
    const start = anchorAt + imp.offsetMs;
    const end = start + Math.max(0, toMs - fromMs) * scale;
    if (end <= clock.now()) {
      status[index] = { index, status: "unarmed", reason: "window ended before it could apply" };
      return;
    }
    active.push({ start, end, fromMs, scale, tl, clients: imp.clients });
    status[index] = { index, status: "armed", startMs: start, endMs: end };
    for (const seg of tl.segments) {
      if (!seg.offline || seg.to <= fromMs || seg.from >= toMs) continue;
      const s = start + (Math.max(seg.from, fromMs) - fromMs) * scale;
      const e = start + (Math.min(seg.to, toMs) - fromMs) * scale;
      if (e > clock.now()) clock.schedule(Math.max(s, clock.now()), () => outageBegins(imp.clients), "outage");
    }
  };

  const emit = (ev: Omit<AnchorEvent, "t">) => {
    const full = { ...ev, t: clock.now() } as AnchorEvent;
    anchors.push(full);
    haunting.forEach((imp, i) => {
      if (leads[i]! < 0 || status[i]!.status === "armed" || !matchesAnchor(imp.anchor, full)) return;
      if (++counts[i]! === (imp.anchor.occurrence ?? 1)) arm(i, full.t);
    });
  };

  const server = app.createServer(serverRng);
  let nextReqId = 1;

  const send = (client: string, req: Req): Promise<Res> => {
    const route = `${req.method} ${req.path}`;
    const rec: LifecycleRecord = { id: nextReqId++, client, route, sentAt: clock.now(), commitCount: 0, outcome: "pending" };
    lifecycle.push(rec);
    emit({ type: "request:start", route, client });
    return new Promise<Res>((resolve, reject) => {
      const c0 = condition(client, clock.now());
      if (c0.offline) {
        rec.outcome = "pre-send";
        rec.endedAt = clock.now();
        clock.schedule(clock.now(), () => reject(new NetworkError()), `pre-send ${route}`);
        return;
      }
      const f: InFlight = { rec, handled: false, reject };
      inflight.add(f);
      const cost = server.costMs(req);
      clock.schedule(clock.now() + c0.latencyMs + cost.beforeCommit, () => {
        if (!inflight.has(f)) return;
        f.handled = true;
        let res: Res;
        try {
          res = server.handle(req, {
            now: clock.now(),
            rng: serverRng,
            commit: () => {
              rec.commitCount++;
              rec.committedAt = clock.now();
              emit({ type: "server:commit", route, client });
            },
          });
        } catch (e) {
          res = { status: 500, body: { error: (e as Error).message } };
        }
        clock.schedule(clock.now() + cost.afterCommit, () => {
          if (!inflight.has(f)) return;
          const c1 = condition(client, clock.now());
          clock.schedule(clock.now() + c1.latencyMs, () => {
            if (!inflight.has(f)) return;
            inflight.delete(f);
            rec.outcome = "delivered";
            rec.endedAt = clock.now();
            emit({ type: "response:deliver", route, client });
            resolve(res);
          }, `deliver ${route}`);
        }, `respond ${route}`);
      }, `handle ${route}`);
    });
  };

  const handles: Record<string, ClientHandle<C>> = {};
  const ctxs: Record<string, ClientCtx> = {};
  for (const id of journey.clients) {
    const ctx: ClientCtx = {
      id,
      transport: { send: (req) => send(id, req) },
      sleep: (ms) => new Promise<void>((r) => clock.schedule(clock.now() + ms, r, `sleep ${id}`)),
      now: () => clock.now(),
      rng: rng.fork(`client:${id}`),
      mark: (name) => emit({ type: "mark", name, client: id }),
    };
    ctxs[id] = ctx;
    handles[id] = app.createClient(id, ctx);
  }

  // An outage that starts before its anchor can't wait for the anchor, so use the control timing.
  const strikeAt: (number | undefined)[] = haunting.map(() => undefined);
  haunting.forEach((imp, i) => {
    if (leads[i]! >= 0) return;
    const t = opts.controlAnchors ? findAnchor(imp.anchor, opts.controlAnchors) : undefined;
    if (t === undefined) return;
    strikeAt[i] = t + leads[i]!;
    arm(i, t);
  });
  emit({ type: "journey:start" });

  const actionErrors: UniverseResult["actionErrors"] = [];
  for (const step of journey.steps) {
    if (!app.actions[step.action]) throw new Error(`journey "${journey.name}" uses unknown action "${step.action}"`);
    if (!handles[step.client]) throw new Error(`journey "${journey.name}" uses undeclared client "${step.client}"`);
  }
  let journeyEndedAt: number | undefined;
  void Promise.all(
    journey.clients.map(async (id) => {
      for (const step of journey.steps.filter((s) => s.client === id)) {
        if (step.delayMs) await ctxs[id]!.sleep(step.delayMs);
        try {
          await app.actions[step.action]!(handles[id]!, ctxs[id]!, step.arg);
        } catch (e) {
          actionErrors.push({ client: id, action: step.action, message: (e as Error).message });
        }
      }
    }),
  ).then(() => {
    journeyEndedAt = clock.now();
  });

  const world = (): World<S, C> => ({
    server: server.state,
    clients: Object.fromEntries(journey.clients.map((id) => [id, handles[id]!.state])),
    lifecycle,
    now: clock.now(),
  });
  const check = () => app.invariants.map((inv) => inv.check(world()));
  const violatedSince: (number | undefined)[] = app.invariants.map(() => undefined);
  const track = () =>
    check().forEach((v, i) => {
      if (!v) violatedSince[i] = undefined;
      else if (violatedSince[i] === undefined) violatedSince[i] = clock.now();
    });
  const snapshots: Snapshot[] | undefined = opts.snapshots ? [] : undefined;
  const snap = (label: string) =>
    snapshots?.push({
      t: clock.now(),
      label,
      server: clone(server.state),
      clients: Object.fromEntries(journey.clients.map((id) => [id, clone(handles[id]!.state)])),
      lifecycleCount: lifecycle.length,
    });

  await drainMicrotasks();
  snap("start");
  let atJourneyEnd: (Violation | null)[] | undefined;
  for (;;) {
    if (journeyEndedAt !== undefined && !atJourneyEnd) atJourneyEnd = check();
    const next = clock.peek();
    if (!next) break;
    const deadline = journeyEndedAt !== undefined ? journeyEndedAt + recoveryMs : hardLimit;
    if (next.at > Math.min(deadline, hardLimit)) break;
    const label = clock.step()!;
    await drainMicrotasks();
    track();
    if (!label.startsWith("sleep")) snap(label);
  }
  if (journeyEndedAt !== undefined && !atJourneyEnd) atJourneyEnd = check();

  // Control-timed placement is only valid if this universe matched the control one up to the strike.
  const sig = (e: AnchorEvent) => `${e.type}|${e.route ?? ""}|${e.name ?? ""}|${e.client ?? ""}|${e.t}`;
  strikeAt.forEach((at, i) => {
    if (at === undefined || status[i]!.status !== "armed") return;
    const before = (log: readonly AnchorEvent[]) => log.filter((e) => e.t < at).map(sig).join("\n");
    if (before(anchors) !== before(opts.controlAnchors ?? [])) {
      status[i] = { ...status[i]!, status: "unarmed", reason: "misplaced: this universe diverged from the control one before the strike" };
    }
  });

  const final = check();
  const invariants: InvariantResult[] = app.invariants.map((inv, i) => {
    const v = final[i] ?? (!inv.eventual ? atJourneyEnd?.[i] : null) ?? null;
    const r: InvariantResult = { id: inv.id, description: inv.description, eventual: !!inv.eventual, status: v ? "fail" : "pass" };
    if (v) {
      r.violation = v;
      r.firstViolationAt = violatedSince[i] ?? clock.now();
    }
    return r;
  });
  const failed = invariants.filter((r) => r.status === "fail");
  const firsts = failed.map((r) => r.firstViolationAt!);
  const result: UniverseResult<S, C> = {
    verdict: failed.length ? "fail" : status.some((s) => s.status === "unarmed") ? "unarmed" : "pass",
    invariants,
    failedInvariantIds: failed.map((r) => r.id),
    server: server.state,
    clients: world().clients,
    lifecycle,
    anchors,
    impairments: status,
    journeyCompleted: journeyEndedAt !== undefined,
    endedAt: clock.now(),
    actionErrors,
  };
  if (journeyEndedAt !== undefined) result.journeyEndedAt = journeyEndedAt;
  if (firsts.length) result.firstViolationAt = Math.min(...firsts);
  if (snapshots) result.snapshots = snapshots;
  return result;
}

export interface Divergence {
  path: string;
  control: unknown;
  haunted: unknown;
}

/** State differences between universes. A divergence is not a failure unless an invariant says so. */
export function diffStates(a: unknown, b: unknown, path = "", out: Divergence[] = [], limit = 50): Divergence[] {
  if (out.length >= limit) return out;
  if (a !== null && b !== null && typeof a === "object" && typeof b === "object" && Array.isArray(a) === Array.isArray(b)) {
    const keys = new Set([...Object.keys(a as object), ...Object.keys(b as object)]);
    for (const k of keys) diffStates((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], path ? `${path}.${k}` : k, out, limit);
    return out;
  }
  if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ path, control: a, haunted: b });
  return out;
}

export interface UniversesResult<S = unknown, C = unknown> {
  seed: number;
  control: UniverseResult<S, C>;
  haunted: UniverseResult<S, C>;
  divergences: Divergence[];
}

/** Control (no haunting) and haunted universes from the same seed, actions and initial state. */
export async function runUniverses<S, C>(
  app: AppAdapter<S, C>,
  journey: Journey,
  haunting: Haunting,
  opts: UniverseOptions,
): Promise<UniversesResult<S, C>> {
  const control = await runUniverse(app, journey, [], opts);
  const haunted = await runUniverse(app, journey, haunting, { ...opts, controlAnchors: control.anchors });
  const divergences = diffStates(
    { server: control.server, clients: control.clients },
    { server: haunted.server, clients: haunted.clients },
  );
  return { seed: opts.seed, control, haunted, divergences };
}
