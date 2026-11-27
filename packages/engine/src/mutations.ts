import { classify, deriveProvenance, fingerprint, isDark, resample, type Ghost, type MutationOp, type Sample } from "@ghost-trap/ghost-format";
import { hash32, makeRng, type Rng } from "./ports.js";

export type GhostLookup = (id: string) => Ghost | undefined;

const num = (op: MutationOp, k: string): number => {
  const v = op.params[k];
  if (typeof v !== "number" || !Number.isFinite(v)) throw new RangeError(`${op.op}: param "${k}" must be a finite number`);
  return v;
};

/** Ensure strictly increasing integer t and a duration past the last sample. */
function normalise(samples: Sample[], durationMs: number): { samples: Sample[]; durationMs: number } {
  const out: Sample[] = [];
  for (const s of [...samples].sort((a, b) => a.t - b.t)) {
    const t = Math.max(0, Math.round(s.t));
    if (out.length && out[out.length - 1]!.t >= t) continue;
    out.push({ ...s, t });
  }
  if (!out.length) throw new RangeError("mutation produced no samples");
  return { samples: out, durationMs: Math.max(Math.round(durationMs), out[out.length - 1]!.t + 1) };
}

/** Apply one operation to the sample data. Lineage is handled by `mutate`/`rederive`. */
function applyOp(g: Ghost, op: MutationOp, rng: Rng, lookup: GhostLookup): Pick<Ghost, "samples" | "capture"> {
  const D = g.capture.durationMs;
  switch (op.op) {
    case "split": {
      const at = Math.round(num(op, "atMs"));
      const part = num(op, "part");
      if (at <= 0 || at >= D) throw new RangeError(`split: atMs must be inside (0, ${D})`);
      const kept = part === 0 ? g.samples.filter((s) => s.t < at) : g.samples.filter((s) => s.t >= at).map((s) => ({ ...s, t: s.t - at }));
      const n = normalise(kept, part === 0 ? at : D - at);
      return { samples: n.samples, capture: { ...g.capture, durationMs: n.durationMs } };
    }
    case "stretch": {
      const f = num(op, "factor");
      if (f < 0.1 || f > 10) throw new RangeError("stretch: factor must be in [0.1, 10]");
      const n = normalise(g.samples.map((s) => ({ ...s, t: s.t * f })), D * f);
      return { samples: n.samples, capture: { ...g.capture, durationMs: n.durationMs } };
    }
    case "shift": {
      // Circular rotation keeps duration and every condition, only moving where they fall.
      const ms = ((Math.round(num(op, "ms")) % D) + D) % D;
      const n = normalise(g.samples.map((s) => ({ ...s, t: (s.t + ms) % D })), D);
      return { samples: n.samples, capture: g.capture };
    }
    case "fuse": {
      const other = lookup(String(op.params.with));
      if (!other) throw new Error(`fuse: unknown ghost "${String(op.params.with)}"`);
      const n = normalise([...g.samples, ...other.samples.map((s) => ({ ...s, t: s.t + D }))], D + other.capture.durationMs);
      return { samples: n.samples, capture: { ...g.capture, durationMs: n.durationMs, probeIntervalMs: Math.max(g.capture.probeIntervalMs, other.capture.probeIntervalMs) } };
    }
    case "intensify": {
      // Multiply observed RTT and, with seeded probability, widen each dark run by one probe.
      const f = num(op, "factor");
      if (f < 1 || f > 20) throw new RangeError("intensify: factor must be in [1, 20]");
      const p = typeof op.params.spread === "number" ? Math.min(1, Math.max(0, op.params.spread)) : 0.5;
      const s = g.samples;
      const samples = s.map((x, i) => {
        const nearDark = !isDark(x) && ((i > 0 && isDark(s[i - 1]!)) || (i + 1 < s.length && isDark(s[i + 1]!)));
        if (nearDark && rng.next() < p) return { ...x, rttMs: null };
        return isDark(x) || x.rttMs === null ? x : { ...x, rttMs: Math.round(x.rttMs * f * 10) / 10 };
      });
      return { samples, capture: g.capture };
    }
    case "resample": {
      const r = resample(g, Math.round(num(op, "stepMs")));
      return { samples: r.samples, capture: r.capture };
    }
  }
}

const mutatedId = (rootId: string, ops: MutationOp[], seed: number) =>
  `${rootId}~m${hash32(JSON.stringify(ops), seed).toString(36)}`.slice(0, 128);

/** Replay an operation list on a root ghost. `mutate` and `rederive` share this, so they cannot drift. */
function applyAll(root: Ghost, parents: string[], ops: MutationOp[], seed: number, lookup: GhostLookup): Ghost {
  let cur: Ghost = root;
  ops.forEach((op, i) => {
    const r = applyOp(cur, op, makeRng(seed).fork(`op${i}`), lookup);
    cur = { ...cur, ...r };
  });
  const { species: _s, ...rest } = cur;
  const out: Ghost = {
    ...rest,
    id: mutatedId(root.id, ops, seed),
    name: `${root.name} · ${ops.map((o) => o.op).join(" + ")}`.slice(0, 120),
    provenance: { kind: "mutated", parents, operations: ops, seed },
  };
  return { ...out, species: classify(fingerprint(out)) };
}

/**
 * Derive a new ghost. The chain keeps its root parents and first seed, so every mutated ghost is
 * re-derivable bit-for-bit from (parents, operations, seed).
 */
export function mutate(g: Ghost, op: MutationOp, opts: { seed?: number; lookup?: GhostLookup } = {}): Ghost {
  const lookup = opts.lookup ?? (() => undefined);
  const prov = deriveProvenance(g, op, g.provenance.kind === "mutated" ? g.provenance.seed : (opts.seed ?? 0) >>> 0);
  if (prov.kind !== "mutated") throw new Error("unreachable");
  const parents = op.op === "fuse" && !prov.parents.includes(String(op.params.with)) ? [...prov.parents, String(op.params.with)] : prov.parents;
  const root = g.provenance.kind === "mutated" ? lookup(prov.parents[0]!) : g;
  if (!root) throw new Error(`mutate: root ghost "${prov.parents[0]}" not found; pass a lookup`);
  return applyAll(root, parents, prov.operations, prov.seed, (id) => (id === g.id ? g : lookup(id)));
}

/** Recompute a mutated ghost from its lineage alone. */
export function rederive(g: Ghost, lookup: GhostLookup): Ghost {
  if (g.provenance.kind !== "mutated") return g;
  const { parents, operations, seed } = g.provenance;
  const root = lookup(parents[0]!);
  if (!root) throw new Error(`rederive: parent "${parents[0]}" not found`);
  return applyAll(root, parents, operations, seed, lookup);
}
