import { outages, type Ghost, type Segment } from "@ghost-trap/ghost-format";
import type { AnchorPreset, AnchorSelector, Haunting, Impairment } from "./types.js";
import { timelineOf } from "./universe.js";

export function longestOutage(g: Ghost): Segment | undefined {
  return outages(timelineOf(g)).reduce<Segment | undefined>((best, o) => (!best || o.to - o.from > best.to - best.from ? o : best), undefined);
}

export interface OutageImpairmentOpts {
  /** Stretch the ghost's longest outage to exactly this many ms (a recorded stretch). */
  durationMs?: number;
  /** Include this much of the ghost's real conditions before and after the outage. */
  padMs?: number;
  clients?: string[];
}

/** "The worst part of a real ghost": its longest inferred outage, starting `offsetMs` after the anchor. */
export function outageImpairment(g: Ghost, anchor: AnchorSelector, offsetMs: number, opts: OutageImpairmentOpts = {}): Impairment {
  const o = longestOutage(g);
  if (!o) throw new Error(`ghost ${g.id} has no inferred outage to release`);
  const len = o.to - o.from;
  const scale = opts.durationMs !== undefined ? opts.durationMs / len : 1;
  const pad = opts.padMs ?? 0;
  const fromMs = Math.max(0, o.from - pad / scale);
  const toMs = Math.min(g.capture.durationMs, o.to + pad / scale);
  const imp: Impairment = {
    ghostId: g.id,
    window: { fromMs, toMs },
    anchor,
    offsetMs: offsetMs - (o.from - fromMs) * scale,
  };
  if (scale !== 1) imp.scale = scale;
  if (opts.clients) imp.clients = opts.clients;
  return imp;
}

/**
 * The Laboratory's Release haunting: the whole ghost playing from journey start, plus its worst
 * outage placed at the preset anchor. Deliberately not minimal: the Exorcism Chamber shrinks it.
 */
export function presetHaunting(g: Ghost, preset: AnchorPreset): Haunting {
  const strike = outageImpairment(g, preset.anchor, preset.offsetMs, { padMs: 1500, ...(preset.clients ? { clients: preset.clients } : {}) });
  // A strike placed before its anchor is timed from the control universe; a background ghost
  // would shift the haunted timeline and misplace it, so such presets release the strike alone.
  if (preset.offsetMs < 0) return [strike];
  const background: Impairment = { ghostId: g.id, window: { fromMs: 0, toMs: g.capture.durationMs }, anchor: { type: "journey:start" }, offsetMs: 0 };
  if (preset.clients) background.clients = preset.clients;
  return [background, strike];
}

/** `possess`: assign every impairment to the given clients only. */
export const possess = (h: Haunting, clients: string[]): Haunting => h.map((i) => ({ ...i, clients: [...clients] }));

/** App-time duration of an impairment window, in ms. */
export const impairmentMs = (i: Impairment) => Math.abs(i.window.toMs - i.window.fromMs) * (i.scale ?? 1);
