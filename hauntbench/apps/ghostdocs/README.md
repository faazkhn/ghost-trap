# GhostDocs — HauntBench collaborative notes (2 clients)

> **Planted bug (deliberate, disclosed).** This is a benchmark app. Its bug was put there on
> purpose so GHOST TRAP has something real to find. It is never presented as a discovery.

| Variant | Behaviour |
|---|---|
| `vulnerable` | Online edits do `GET /doc` then `PUT /doc` with the whole document. An edit that fails goes into an offline buffer against the client's **stale local copy**; on reconnect the client `PUT`s its whole local document — **last-write-wins**, overwriting edits other people saved meanwhile. |
| `fixed` | Edits are operations with stable ids (`POST /doc/ops`); the server appends ops it has not seen (deduping retries, including after a phantom response), so a reconnect never replaces anyone else's work. |

## Invariants
- `acknowledged-edits-preserved` (eventual) — every edit a user was shown "Saved ✓" for is in the
  document after recovery.
- `no-duplicate-lines` — no edit appears twice.

Journey `concurrent-edit`: Asha edits, Ben edits 1.5 s later, Asha edits again 2 s after her first
save. Hauntings **possess Asha only** (Ben's network is healthy). Sweep anchor: Asha's second edit.
