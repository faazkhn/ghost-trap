/** Injected time. The lab uses VirtualClock; the CLI adapts real time to the same shape. */
export interface Clock {
  now(): number;
  schedule(atMs: number, fn: () => void, label?: string): void;
}

/** Seeded, splittable PRNG. `fork(label)` depends only on the seed and label, never on draws. */
export interface Rng {
  readonly seed: number;
  next(): number;
  int(n: number): number;
  fork(label: string): Rng;
}

export function hash32(s: string, seed = 0): number {
  let h = (2166136261 ^ seed) >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return h >>> 0;
}

/** mulberry32 */
export function makeRng(seed: number): Rng {
  const base = seed >>> 0;
  let a = base;
  return {
    seed: base,
    next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    int(n: number) {
      return Math.floor(this.next() * n);
    },
    fork(label: string) {
      return makeRng(hash32(label, base));
    },
  };
}

interface Scheduled {
  at: number;
  fn: () => void;
  label: string;
}

/** Discrete-event clock: callbacks run in (time, insertion) order. */
export class VirtualClock implements Clock {
  private t = 0;
  // shortcut: sorted array (O(n) insert); universes hold < 1k pending events. Use a heap if that grows.
  private q: Scheduled[] = [];

  now(): number {
    return this.t;
  }

  schedule(atMs: number, fn: () => void, label = ""): void {
    const at = Math.max(atMs, this.t);
    let lo = 0;
    let hi = this.q.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.q[mid]!.at <= at) lo = mid + 1;
      else hi = mid;
    }
    this.q.splice(lo, 0, { at, fn, label });
  }

  peek(): { at: number; label: string } | undefined {
    return this.q[0];
  }

  /** Pop and run the next callback. Returns its label, or undefined when idle. */
  step(): string | undefined {
    const top = this.q.shift();
    if (!top) return undefined;
    this.t = top.at;
    top.fn();
    return top.label;
  }

  /** Run callbacks (draining promise continuations between them) while they are due by `untilMs`. */
  async runUntil(untilMs: number): Promise<void> {
    await drainMicrotasks();
    while (this.q.length && this.q[0]!.at <= untilMs) {
      this.step();
      await drainMicrotasks();
    }
  }

  /** Advance time by `ms`, running everything due. */
  async advance(ms: number): Promise<void> {
    const target = this.t + ms;
    await this.runUntil(target);
    this.t = Math.max(this.t, target);
  }
}

/**
 * Let promise continuations settle between clock events. Client code is plain async/await; each
 * await hop is one microtask, so a fixed, generous drain keeps ordering deterministic.
 * shortcut: fixed depth (256 hops), raise if an app's continuation chains get deeper.
 */
export async function drainMicrotasks(): Promise<void> {
  for (let i = 0; i < 256; i++) await undefined;
}
