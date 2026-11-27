# Requirements — replay-engine

## Introduction
The engine releases ghosts against an application and decides — deterministically — whether
the application's invariants survive. It is pure TypeScript with an injected clock and seeded
PRNG so the same code runs in the browser lab (virtual time) and the Playwright CLI (real time).

Glossary:
- **Anchor**: an application event (`request:start`, `server:commit`, `response:deliver`,
  `ws:open`, `ws:message`, or a custom `mark(name)`).
- **Haunting**: a set of impairments, each = (ghost segment window, anchor, offsetMs).
- **Lifecycle phase** of a request: `pre-send`, `in-flight-before-commit`,
  `after-commit-before-response` (**phantom**), `after-response`.
- **Universe**: one execution of a journey (actions + seed + initial state) under a haunting.

## Requirement 1 — Request-lifecycle fault model
**User story:** As a developer, I want outages to hit my requests at precise lifecycle phases,
including after the server has committed, so that I find duplicate-charge and lost-ack bugs.

#### Acceptance criteria
1. WHEN an outage covers the send time THE engine SHALL fail the request before it reaches the
   server (client sees a network error; server state unchanged).
2. WHEN an outage begins after the server's commit point and before the response is delivered
   THE engine SHALL let the server execute and commit, and SHALL drop the response
   (client sees a network error or timeout) — the **phantom response**.
3. WHEN an outage begins in flight before commit THE engine SHALL drop the request before the
   server handler runs.
4. Latency from the active segment SHALL delay both request and response legs.
5. Every request SHALL emit a lifecycle record with its phase outcome, for the timeline UI.

## Requirement 2 — Event-anchored placement
**User story:** As a developer, I want to place the worst part of a real ghost at the worst
moment in my app, not at a random wall-clock time.

#### Acceptance criteria
1. A haunting impairment SHALL reference an anchor selector (event type + optional route or
   mark name + occurrence index) and an `offsetMs` (may be negative).
2. THE engine SHALL activate an impairment when its anchor fires, at anchor time + offsetMs,
   for the impairment's window duration taken from the source ghost.
3. WHEN an anchor never fires THE impairment SHALL be reported as `unarmed`, and the run SHALL
   NOT be counted as a pass for that impairment.

## Requirement 3 — Parallel universes
**User story:** As a developer, I want to see the same journey with and without the ghost.

#### Acceptance criteria
1. `runUniverses(app, journey, haunting, seed)` SHALL execute a control universe (no haunting)
   and a haunted universe with identical seed, actions and initial state.
2. THE result SHALL include, per universe: invariant results, final server state, final client
   state(s), lifecycle records, and the time of the first invariant violation (if any).
3. A difference in state that does not violate an invariant SHALL be reported as a
   "divergence", not as a failure.

## Requirement 4 — Invariants
**User story:** As a developer, I want to state what must stay true in plain functions.

#### Acceptance criteria
1. An invariant SHALL be `{ id, description, check(world) => Violation | null }` where `world`
   contains server state, client states and lifecycle records; invariants SHALL be pure.
2. Invariants SHALL be evaluated at journey end and after a configurable recovery deadline.
3. THE engine SHALL support "eventual" invariants checked only after the recovery deadline.

## Requirement 5 — Mutations with lineage
**User story:** As a developer, I want to derive stronger ghosts from real ones and always know
where a derived ghost came from.

#### Acceptance criteria
1. THE engine SHALL support `split`, `stretch`, `shift`, `fuse`, `intensify`, `possess`
   (per-client assignment) mutations.
2. Every mutated ghost SHALL record parents, ordered operations with parameters, and seed, and
   SHALL be re-derivable bit-for-bit from them.
3. Mutations SHALL never produce negative latency/throughput or windows outside bounds.

## Requirement 6 — Haunting Threshold sweep
**User story:** As a developer, I want a map of where my app breaks.

#### Acceptance criteria
1. `sweepThreshold(app, journey, anchor, grid, repeats)` SHALL run every (outageMs, offsetMs)
   cell `repeats` times and classify it `pass` (0 failures), `fail` (all runs fail) or `flaky`
   (some fail) with the reproduction rate.
2. THE sweep SHALL be deterministic for a given seed.
3. THE result SHALL be comparable across two app variants (vulnerable vs fixed) cell by cell.

## Requirement 7 — Shrinking to the minimal haunting
**User story:** As a developer, I want the smallest haunting that still breaks my app.

#### Acceptance criteria
1. `exorcise(failure)` SHALL minimise the number of impairments, then each window's duration,
   then |offsetMs|, using fast-check shrinking or delta debugging.
2. THE minimised haunting SHALL violate the same invariant id as the original.
3. THE result SHALL record the reproduction rate over N verification runs.

## Requirement 8 — Exorcism Certificate
**User story:** As a developer, I want a portable, executable incident record.

#### Acceptance criteria
1. A certificate SHALL contain: source ghost ids and lineage, haunting (original and
   minimised), journey, seed, invariant violated, app variant id, verification runs on the
   vulnerable and (optionally) patched variants, threshold maps, and a scope statement.
2. `replayCertificate(cert, app)` SHALL reproduce the recorded outcome for the same variant.
3. Certificates SHALL validate against a zod schema and round-trip through JSON.
