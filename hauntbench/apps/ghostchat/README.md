# GhostChat — HauntBench messaging app

> **Planted bug (deliberate, disclosed).** This is a benchmark app. Its bug was put there on
> purpose so GHOST TRAP has something real to find. It is never presented as a discovery.

| Variant | Behaviour |
|---|---|
| `vulnerable` | `sendMessage()` pushes an optimistic "sent" entry to the UI thread immediately, before any network round-trip. On a network error it marks that entry "sent" anyway (a lie) and silently drops the retry — the message never reaches the server (**silent loss**). On a phantom response (server committed, response lost), the retry sends a fresh `POST /messages` with no stable `clientId`, so the server stores a second copy (**duplicate**). |
| `fixed` | Every message gets a stable client-generated `clientId` before the first attempt. The client keeps a durable outbox and only marks the UI entry "sent" once the server acks it. Retries always reuse the same `clientId`; the server deduplicates phantom retries and returns the already-stored message. |

Cost model (virtual clock): message stored 15 ms before commit, push notification / fan-out
60 ms after commit, 50 ms one-way baseline latency. The 60 ms after commit is what makes the
**phantom response** window real: the server has committed the message, Alice has not yet
received the response.

## Invariants
- `no-silent-loss` (eventual) — every message the UI shows as "sent ✓" appears on the server
  after recovery.
- `no-duplicates` — no message appears more than once in the server log.

Journey `chat-session`: Alice sends "Hey, are you there?" → Bob replies 1.2 s later →
Alice sends "Great — sending the file now." 1.5 s after that. Hauntings **possess Alice only**.
Sweep anchor: `server:commit` of `POST /messages`.
