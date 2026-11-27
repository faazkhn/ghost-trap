# GhostCart — HauntBench checkout app

> **Planted bug (deliberate, disclosed).** This is a benchmark app. Its bug was put there on
> purpose so GHOST TRAP has something real to find. It is never presented as a discovery.

| Variant | Behaviour |
|---|---|
| `vulnerable` | `pay()` sends `POST /orders`. On a network error it retries up to 2× (after 2 s, then 4 s) as a **fresh request with no idempotency key**, then reports "Payment failed". The server creates a new order and card charge for every request it receives. |
| `fixed` | One idempotency key per checkout, reused on every retry; the server returns the existing order for a repeated key. The client backs off and keeps confirming ("Connection lost — confirming your payment…") instead of claiming failure. |

Cost model (virtual clock): card charge 90 ms before commit, receipt + email 140 ms after commit,
60 ms one-way baseline latency. The 140 ms after commit is what makes the **phantom response**
window real: the server has said yes, the phone has not heard it yet.

## Invariants
- `one-order-per-checkout` — a checkout creates at most one order and one card charge.
- `ui-matches-ledger` (eventual) — after recovery, "Order placed ✓" means exactly one order, and
  "Payment failed" means zero.

Journey `checkout`: browse → add lamp → add mug → pay. Sweep anchor: `server:commit` of `POST /orders`.
