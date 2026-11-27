# GHOST TRAP — what is genuinely ours (and what isn't)

We do NOT claim to have invented: network trace record/replay, browser chaos testing,
property-based fault search, multi-client fuzzing, or failure shrinking. Prior art below.

## Closest prior art (checked Nov 27, 2026)

| Project | What it does | Where it stops |
|---|---|---|
| CellReplay (USENIX NSDI 2025), Mahimahi (MIT, 2015) | Linux-level cellular trace record & replay | No application invariants, no browser/user journeys, no failure search |
| Chaosbringer (mizchi, Playwright) | Fault injection at network / lifecycle / runtime / server layers | Faults are synthetic rules, not real-world traces; no event-anchored search, no breaking-point map |
| Chaos Maker | Seeded fetch / SSE / WebSocket chaos inside browser tests | Synthetic probabilities; no traces, no shrinking to a minimal haunting, no boundary map |
| ReplicaFuzz (alpha, Jul 2026) | Multi-client convergence fuzzing with Playwright + fast-check + ddmin | Schedules of message loss, not real network traces; convergence only |
| Toxiproxy, Molly | Programmable TCP impairments; lineage-driven fault injection for distributed protocols | Not browser/user-journey level |

## Our defensible core (headline these, in this order)

1. **Phantom Response — the ghost strikes after the server said yes.**
   Most tools abort a request (it never reaches the server). The bugs that cost money
   live in the other half: the server *commits* (charges the card, saves the edit),
   then the response dies in the tunnel. The client retries or shows an error, and
   the world forks. GHOST TRAP models an outage relative to the request's lifecycle:
   `pre-send`, `in-flight-before-commit`, `after-commit-before-response` (phantom),
   `after-response`. The phantom phase is a first-class fault.

2. **Event-anchored hauntings.** Real trace segments are aligned to *application
   events* (`request:start`, `server:commit`, `ws:reconnect`, custom `mark()`),
   not wall-clock time. "The worst 1.2 s of the Tunnel Wraith, starting 80 ms after
   `POST /orders` commits." This is what turns a random replay into a search.

3. **The Haunting Threshold — your app's breaking-point map.** A 2-D sweep of
   outage duration × offset-from-anchor, rendered as a heatmap of pass / fail /
   flaky. After a fix, the same sweep shows the safe region growing. Nobody ships
   this view.

4. **Parallel universes.** Same seed, same user actions, same starting state —
   healthy universe vs haunted universe, side by side, compared on semantic
   invariants (not screenshots). "The app says Saved. The evidence disagrees."

5. **Zero-install haunted lab.** The lab runs entirely in the browser on a
   deterministic virtual clock: demo apps, their in-memory server, the fault layer
   and the engine. Judges click Release; nothing to install, nothing to pay for.
   (The Playwright CLI applies the same engine to real apps on localhost.)

6. **Real-world specimens with honest provenance.** `.ghost` files captured on a
   phone in Pune (metro, lifts, basements, college Wi-Fi). Every specimen is
   labelled `captured`, `mutated` (with lineage + seed) or `synthetic`. We never
   call a mutated ghost "real".

7. **Exorcism Certificate.** A portable incident file: ghost + lineage + anchors +
   actions + invariant violated + minimised haunting + verification runs on the
   vulnerable and patched builds + exported regression test.

## Defensible one-line claim

> GHOST TRAP turns real-world network experiences into event-anchored failure
> searches — including the "server said yes, phone never heard it" phantom
> response — and maps exactly where your app breaks, before and after the fix.

## Deliberate scope cuts (7-day solo build)

- HauntBench: 3 apps (GhostCart, GhostDocs, GhostChat), not 7.
- Multi-client only in GhostDocs (2 clients). Not a headline (ReplicaFuzz exists).
- No `tc netem`, no OpenTelemetry, no hosted Postgres atlas (static JSON in repo).
- Search: event-anchored grid sweep + fast-check random + shrink. No coverage-guided search.
- Stretch only: a real, non-planted bug in an open-source app.
