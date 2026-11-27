# Design — haunted-lab

## Overview
`apps/lab` — Vite + React SPA, deployable as static files (Cloudflare Pages / GitHub Pages).
Engine runs in a Web Worker so the UI stays smooth during sweeps; the main thread receives
serialisable results and renders. Five routes: `/trap`, `/bestiary`, `/lab`, `/chamber`, `/ward`.

## HauntBench app shape (`hauntbench/apps/<name>`)
```ts
export const app: AppAdapter<ServerState, ClientState> = {
  createServer, createClient, actions, invariants, variant
};
export const journeys: Record<string, JourneyStep[]>;   // e.g. checkout: [addItem, pay]
export const anchorPresets: AnchorPreset[];              // e.g. "after POST /orders commits"
export function View(props: { client: ClientState; server: ServerState }): JSX.Element;
// Implementation note: Views live in apps/lab/src/views so hauntbench apps stay React-free and
// run unchanged in Node (CLI, MCP, vitest).
```
Server handlers are plain async functions over an in-memory store with an explicit `commit()`
call and a declared cost model (handler ms) on the virtual clock.

### Planted bugs (disclosed)
- GhostCart: client `pay()` → `POST /orders`; on error, retries up to 2× with a fresh request
  (no idempotency key). Fixed: idempotency key reused across retries; server dedupes.
- GhostDocs: offline edits buffered; on reconnect `PUT /doc` with full text (last-write-wins).
  Fixed: op-based patch with base version; server rejects stale base, client rebases.
- GhostChat: optimistic "sent" shown on request start; on error message silently dropped from
  retry queue (loss) or retried without client message id (dup). Fixed: client message ids,
  durable outbox, ack-driven state.

## Universes UI
- Two `UniversePane`s render `View` from per-universe snapshots at the scrubbed virtual time
  (engine returns a list of snapshots at each event).
- `Timeline` row: waveform of the active condition, lifecycle glyphs (● sent, ◆ committed,
  ✕ phantom, ✓ delivered), violation marker (red pulse once).
- Claim vs Evidence strip under the haunted pane, generated from the violated invariant's
  `explain(world)` output.

## Chamber
- Shrink animation: list of impairments with strike-through as removed, window bars shortening,
  step counter, final "minimal haunting" card.
- `ThresholdMap`: SVG grid; hover shows cell (outage, offset, rate, n). Toggle vulnerable/fixed;
  a "safe region grew by N cells" summary computed from the two sweeps.

## Performance
Virtual clock + in-memory transport: each universe ≈ microseconds per event. Default sweep
(9 × 21 cells × 5 repeats ≈ 945 runs × 2 universes) must finish < 10 s; measure and record in
`hauntbench/results/perf.json`.

## Correctness properties
1. **Lab determinism** — Release with identical inputs yields identical snapshots and verdicts.
   Validates: Requirements 2.4
2. **Fixed variants survive the default sweep** — for each HauntBench app, the fixed variant has
   0 `fail` cells and 0 `flaky` cells on the default grid with the bundled specimens; the
   vulnerable variant has ≥ 1 `fail` cell. (If this property fails, the fix or the invariant is
   wrong — investigate, never weaken the invariant to pass.) Validates: Requirements 1.2–1.4, 3.2
3. **Certificate import replays** — exported certificates re-import and reproduce the verdict.
   Validates: Requirements 5.2
