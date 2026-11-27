# Design — ghost-format

## Overview
Pure TypeScript package `@ghost-trap/ghost-format`. No DOM, no Node APIs, no clocks, no
randomness. Exports: `GhostSchema`, `parseGhost`, `compileTimeline`, `conditionAt`,
`resample`, `fingerprint`, `classify`, and test arbitraries under `./testing`.

## Data model
```ts
type Provenance =
  | { kind: "captured"; method: "browser-probe/1" }
  | { kind: "synthetic"; generator: string; seed: number }
  | { kind: "mutated"; parents: string[]; operations: MutationOp[]; seed: number };

interface Sample { t: number; rttMs: number | null; downKbps?: number; upKbps?: number; online: boolean }

interface Ghost {
  format: "ghost/1";
  id: string;                     // "gt-0042"
  name: string;                   // "Pune Metro, Swargate underground"
  species?: Species;
  provenance: Provenance;
  capture: {
    durationMs: number;
    connection: "wifi" | "cellular" | "unknown";
    environment: "metro" | "lift" | "basement" | "venue" | "cafe" | "outdoor" | "indoor" | "other";
    location?: string;            // coarse, ≤ 60 chars
    probeIntervalMs: number;      // e.g. 100
    timeoutMs: number;            // probe timeout used during capture
  };
  samples: Sample[];
  license: "CC-BY-4.0";
}

interface Segment { from: number; to: number; latencyMs: number; downKbps: number | null; upKbps: number | null; offline: boolean }
// downKbps/upKbps are null until the first throughput probe (never invent a default).
type Timeline = { durationMs: number; segments: Segment[] };
```

## Compilation algorithm
1. Walk samples in order. A sample is "dark" if `rttMs === null || !online`.
2. Merge consecutive dark samples into one offline segment (bounds are the midpoints of step 4,
   i.e. within half a probe gap of `[t_first, t_next_light)`).
3. Light samples produce latency segments where `latencyMs = rttMs / 2` (one-way estimate,
   documented as an approximation) and throughput carried forward from the latest probe.
4. Segment boundaries are midpoints between sample times; the last segment ends at durationMs.

## Species thresholds (documented in docs/BESTIARY.md)
- tunnel-wraith: longest outage ≥ 3000 ms and outage count ≤ 3
- elevator-banshee: outage count ≥ 4 with median outage ≤ 2000 ms
- stadium-poltergeist: RTT CV ≥ 1.0 and availability ≥ 0.9
- basement-shade: median downKbps ≤ 256 and availability ≥ 0.8
- cafe-revenant: recurring stalls: ≥ 3 RTT spikes ≥ 5× median with no outage
- shapeshifter: matches ≥ 2 rules (hybrid) or none strongly

## Correctness properties
1. **Round trip** — for any valid ghost g, `parseGhost(JSON.stringify(g))` succeeds and equals g.
   Validates: Requirements 1.1, 1.5
2. **Strict privacy** — for any valid ghost with an extra unknown key, parsing fails.
   Validates: Requirements 2.1
3. **Timeline coverage** — for any valid ghost, compiled segments are contiguous,
   non-overlapping, start at 0 and end at durationMs. Validates: Requirements 3.1
4. **Outage fidelity** — every maximal dark run in samples maps to exactly one offline segment
   with matching bounds (± half the probe interval). Validates: Requirements 3.2
5. **conditionAt agrees with linear scan** — for any t in range. Validates: Requirements 3.3
6. **Resample preserves outages** — every outage ≥ stepMs whose neighbouring light gaps are
   ≥ stepMs survives within ± stepMs; no negative values. Validates: Requirements 4.1, 4.2
   (Amended: the original wording is unsatisfiable on a regular grid — a sub-step light gap
   between two outages cannot be represented, so the outages merge.)
7. **Classification is measurement-only** — changing `capture.location` or `name` never changes
   `classify(fingerprint(g))`. Validates: Requirements 5.2, 5.3
