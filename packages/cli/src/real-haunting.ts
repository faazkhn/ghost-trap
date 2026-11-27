// Real-clock counterpart of the engine's fault scheduler, for Playwright route interception.
// Pure apart from the injected clock, so the route semantics are unit-testable without a browser.
import { conditionAt, type Ghost, type Timeline } from "@ghost-trap/ghost-format";
import { findAnchor, matchesAnchor, timelineOf, type AnchorEvent, type Haunting } from "@ghost-trap/engine";

export interface RealClock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

/** The subset of Playwright's Route the scheduler needs. */
export interface RouteLike {
  method(): string;
  url(): string;
  /** Forward to the server; the server executes. Returns response + optional commit offset header. */
  fetch(): Promise<{ commitOffsetMs?: number; response: unknown }>;
  fulfill(response: unknown): Promise<void>;
  abort(): Promise<void>;
}

export type RealOutcome = "delivered" | "pre-send" | "dropped-before-commit" | "phantom";
export interface RealRecord {
  route: string;
  sentAt: number;
  committedAt?: number;
  endedAt: number;
  outcome: RealOutcome;
  /** true when the commit time came from the response arriving, not an x-ghost-commit header. */
  commitApproximate?: boolean;
}

interface Armed {
  start: number;
  end: number;
  fromMs: number;
  scale: number;
  tl: Timeline;
}

export class RealHaunting {
  readonly anchors: AnchorEvent[] = [];
  readonly records: RealRecord[] = [];
  readonly status: ("armed" | "unarmed")[];
  private armed: Armed[] = [];
  private counts: number[];
  private leads: number[];
  readonly t0: number;

  constructor(
    private haunting: Haunting,
    private ghosts: Record<string, Ghost>,
    private clock: RealClock,
    controlAnchors: readonly AnchorEvent[] = [],
    private baselineLatencyMs = 0,
  ) {
    this.t0 = clock.now();
    this.status = haunting.map(() => "unarmed");
    this.counts = haunting.map(() => 0);
    this.leads = haunting.map((imp) => {
      const tl = this.tl(imp.ghostId);
      const from = Math.min(imp.window.fromMs, imp.window.toMs);
      const to = Math.max(imp.window.fromMs, imp.window.toMs);
      const first = tl.segments.find((s) => s.offline && s.to > from && s.from < to);
      return imp.offsetMs + (first ? Math.max(first.from, from) - from : 0) * (imp.scale ?? 1);
    });
    // Outages that begin before their anchor are placed from the control run's anchor times.
    haunting.forEach((imp, i) => {
      if (this.leads[i]! >= 0) return;
      const t = findAnchor(imp.anchor, controlAnchors);
      if (t !== undefined) this.arm(i, this.t0 + t);
    });
  }

  private tl(id: string): Timeline {
    const g = this.ghosts[id];
    if (!g) throw new Error(`haunting references unknown ghost "${id}"`);
    return timelineOf(g);
  }

  private arm(i: number, at: number) {
    const imp = this.haunting[i]!;
    const scale = imp.scale ?? 1;
    const fromMs = Math.min(imp.window.fromMs, imp.window.toMs);
    const toMs = Math.max(imp.window.fromMs, imp.window.toMs);
    const start = at + imp.offsetMs;
    this.armed.push({ start, end: start + (toMs - fromMs) * scale, fromMs, scale, tl: this.tl(imp.ghostId) });
    this.status[i] = "armed";
  }

  /** Fire an anchor; `at` (same clock) lets a commit reported by x-ghost-commit arm at the true commit time. */
  emit(type: AnchorEvent["type"], route?: string, at = this.clock.now()) {
    const t = at;
    const ev: AnchorEvent = { type, t: t - this.t0, ...(route ? { route } : {}) };
    this.anchors.push(ev);
    this.haunting.forEach((imp, i) => {
      if (this.leads[i]! < 0 || this.status[i] === "armed" || !matchesAnchor(imp.anchor, ev)) return;
      if (++this.counts[i]! === (imp.anchor.occurrence ?? 1)) this.arm(i, t);
    });
  }

  /** Network condition at real time t (ms, same clock). */
  condition(t: number): { offline: boolean; latencyMs: number; downKbps: number | null; upKbps: number | null } {
    let latency = this.baselineLatencyMs;
    let down: number | null = null;
    let up: number | null = null;
    for (const a of this.armed) {
      if (t < a.start || t >= a.end) continue;
      const seg = conditionAt(a.tl, a.fromMs + (t - a.start) / a.scale);
      if (!seg) continue;
      if (seg.offline) return { offline: true, latencyMs: 0, downKbps: 0, upKbps: 0 };
      latency = Math.max(latency, seg.latencyMs);
      down = seg.downKbps;
      up = seg.upKbps;
    }
    return { offline: false, latencyMs: latency, downKbps: down, upKbps: up };
  }

  /** Did any outage cover any instant of [a, b]? */
  offlineDuring(a: number, b: number): boolean {
    for (const x of this.armed) {
      if (x.end <= a || x.start > b) continue;
      for (const seg of x.tl.segments) {
        if (!seg.offline) continue;
        const s = x.start + (Math.max(seg.from, x.fromMs) - x.fromMs) * x.scale;
        const e = Math.min(x.end, x.start + (seg.to - x.fromMs) * x.scale);
        if (e > s && s <= b && e > a) return true;
      }
    }
    return false;
  }

  /**
   * Decide one intercepted request, mirroring the engine's lifecycle phases:
   * offline at send → abort without forwarding; outage during the up leg → abort without
   * forwarding; otherwise forward (server executes and commits); outage between commit and
   * delivery → PHANTOM: abort although the server already committed.
   */
  async handle(route: RouteLike): Promise<RealRecord> {
    const key = `${route.method()} ${new URL(route.url()).pathname}`;
    const sentAt = this.clock.now();
    this.emit("request:start", key);
    const done = async (rec: Omit<RealRecord, "route" | "sentAt" | "endedAt">) => {
      const r: RealRecord = { route: key, sentAt: sentAt - this.t0, endedAt: this.clock.now() - this.t0, ...rec };
      this.records.push(r);
      return r;
    };
    const c0 = this.condition(sentAt);
    if (c0.offline) {
      await route.abort();
      return done({ outcome: "pre-send" });
    }
    await this.clock.sleep(c0.latencyMs);
    if (this.offlineDuring(sentAt, this.clock.now())) {
      await route.abort();
      return done({ outcome: "dropped-before-commit" });
    }
    const fetchedAt = this.clock.now();
    const { response, commitOffsetMs } = await route.fetch();
    const commitAt = commitOffsetMs !== undefined ? fetchedAt + commitOffsetMs : this.clock.now();
    const approx = commitOffsetMs === undefined;
    this.emit("server:commit", key, commitAt);
    const c1 = this.condition(this.clock.now());
    if (!c1.offline) await this.clock.sleep(c1.latencyMs);
    if (c1.offline || this.offlineDuring(commitAt, this.clock.now())) {
      await route.abort();
      return done({ outcome: "phantom", committedAt: commitAt - this.t0, ...(approx ? { commitApproximate: true } : {}) });
    }
    await route.fulfill(response);
    this.emit("response:deliver", key);
    return done({ outcome: "delivered", committedAt: commitAt - this.t0, ...(approx ? { commitApproximate: true } : {}) });
  }
}
