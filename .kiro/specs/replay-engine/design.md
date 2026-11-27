# Design — replay-engine

## Architecture
```
            ┌──────────── @ghost-trap/engine (pure) ────────────┐
ghost ──►   │ Timeline ─► Haunting planner ─► Fault scheduler    │
            │     ▲            │ anchors           │ lifecycle    │
mutations ─►│ Lineage          ▼                   ▼              │
            │ Universe runner ◄─ Transport port ◄─ App adapter   │
            │     │                                               │
            │ Invariant runner ─► Threshold sweep ─► Shrinker    │
            │                          └────► Certificate         │
            └─────────────────────────────────────────────────────┘
   Ports implemented by:  lab (virtual clock, in-memory transport)
                          cli (real clock, Playwright page.route)
```

### Ports (dependency injection)
```ts
interface Clock { now(): number; schedule(atMs: number, fn: () => void): void; }
interface Rng { next(): number; fork(label: string): Rng }          // seeded, splittable
interface Transport {                                                // per client
  send(req: Req, hooks: { onCommit(): void }): Promise<Res>;        // engine wraps this
}
interface AppAdapter<S, C> {
  createServer(): ServerHandle<S>;   // exposes handle(req) with an explicit commit() call
  createClient(id: string, transport: Transport): ClientHandle<C>;
  actions: Record<string, (client: ClientHandle<C>, arg?: unknown) => Promise<void>>;
  invariants: Invariant<S, C>[];
  variant: string;                   // "vulnerable" | "fixed" | custom
}
```
The server handler calls `commit()` at its durability point (e.g. after inserting the order).
This explicit commit hook is what makes the phantom phase observable and deterministic.

### Fault scheduler — lifecycle decision (core of the phantom response)
For a request sent at `t0` on a client whose active impairments are known:
```
outage covers t0                        → fail pre-send (server untouched)
outage starts in (t0, tCommit)          → drop before handler (server untouched)
outage starts in [tCommit, tDeliver)    → PHANTOM: server committed, response dropped
otherwise                               → deliver after latency(request) + latency(response)
```
`tCommit` = arrival + handler time until `commit()`; `tDeliver` = response departure + latency.
In the lab, handler time comes from the app's declared cost model on the virtual clock.
In the CLI, the commit point is reported by an optional server header `x-ghost-commit: <ms>`
or, if absent, approximated as response-headers time (documented as approximate).

### Haunting planner
_Implementation note (2026-11-27): an impairment may carry `scale` (a recorded stretch of its window) so sweep cells get exact outage durations without materialising a new ghost file. Negative offsets are placed at the control universe's anchor time + offset, because an anchor cannot be known before it fires; non-negative offsets arm when the haunted universe's own anchor fires. A universe whose haunting has any unarmed impairment and no failure gets verdict `unarmed`, never `pass`._

Impairment = `{ ghostId, window: [fromMs, toMs] within the ghost, anchor: AnchorSelector,
offsetMs, clients?: string[] }`. On anchor fire at time `ta`, schedule the window's segments to
apply from `ta + offsetMs`. Unfired anchors → `unarmed`.

### Universes
`runUniverses` builds two worlds from the same seed (`rng.fork("control")`,
`rng.fork("haunted")` share the action stream), runs the journey, waits for the recovery
deadline, evaluates invariants, and diffs final states into `divergences`.

### Threshold sweep
Grid default: outage ∈ {100, 200, 400, 800, 1200, 1600, 2400, 3200, 4800} ms ×
offset ∈ {-400 … +1600 step 100} ms relative to the anchor. Each cell runs `repeats` (default
5) with `rng.fork(cellKey)`. Outage windows are taken from the ghost's longest outage,
stretched/shrunk to the cell duration (a recorded `stretch` mutation).

### Shrinker
Represent a haunting as an array of impairments; use a fast-check arbitrary with custom
shrinking (remove impairments → shorten windows → move offsets toward 0). Accept a candidate
only if it violates the same invariant id in ≥ 1 of k runs; report final reproduction rate
over N runs (default N = 10).

### Mutations
Implemented as pure functions on `Timeline` + lineage recording. `possess` assigns ghosts per
client. All parameters and the seed are stored; `rederive(lineage)` must equal the stored ghost.

## Correctness properties
1. **Determinism** — same app, journey, haunting and seed ⇒ identical universe results
   (deep-equal). Validates: Requirements 3.1, 6.2
2. **Control universe is clean** — with an empty haunting, lifecycle records contain no
   dropped/failed requests. Validates: Requirements 1.4, 3.1
3. **Pre-send/pre-commit outages never mutate server state** — for any haunting, a request
   classified pre-send or in-flight-before-commit leaves server state unchanged by that request.
   Validates: Requirements 1.1, 1.3
4. **Phantom means committed** — every request classified phantom has had `commit()` called
   exactly once and its response not delivered. Validates: Requirements 1.2
5. **Unarmed is never a pass** — impairments whose anchor never fires are reported unarmed and
   excluded from pass counts. Validates: Requirements 2.3
6. **Mutation lineage re-derives** — `rederive(lineage)` deep-equals the mutated ghost for any
   operation sequence and seed. Validates: Requirements 5.2
7. **Mutations stay in bounds** — no negative latency/throughput; windows within duration.
   Validates: Requirements 5.3
8. **Sweep classification** — _(amended 2026-11-28: cells with failures are never hidden as
   unarmed)_ A cell with at least one failure is classified on its armed runs only (repeats −
   unarmed): `fail` if every armed run failed, otherwise `flaky` with rate = failures / armed
   runs. `unarmed` is returned only when no run failed and at least one run was unarmed. A cell
   where every run passed and none was unarmed is `pass`. Validates: Requirements 6.1
9. **Shrunk failure keeps its identity** — the minimised haunting violates the same invariant
   id and is no larger (impairments, total window ms) than the original.
   Validates: Requirements 7.1, 7.2
10. **Certificate round trip and replay** — certificate JSON round-trips, and replaying it on
    the same variant reproduces the recorded verdict. Validates: Requirements 8.2, 8.3
