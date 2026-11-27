# Design — trapper-capture

- `apps/probe-worker`: Cloudflare Worker (wrangler). Routes as in requirements. `/down` streams
  pseudo-random bytes generated per request (no storage).
- `apps/lab/src/trap/`: route `/trap`, mobile-first. `probe.worker.ts` owns timers and fetches
  (AbortController for timeouts, `cache: "no-store"`, cache-busting query). Posts samples to the
  page; page renders waveform and ghost emergence; on stop builds the specimen via
  `@ghost-trap/ghost-format` and stores it with `idb-keyval`.
- RTT is application-observed (includes TLS reuse, server time); documented in
  `ghostatlas/METHODOLOGY.md` along with probe interval, timeout and known biases (browser timer
  clamping, background throttling, HTTP/2 connection reuse).

## Correctness properties
1. **Captured specimens validate** — for any sequence of raw probe events (arbitrary RTTs,
   timeouts, online flips, out-of-order timer callbacks), `buildSpecimen` output passes
   `GhostSchema` with strictly increasing `t`. Validates: Requirements 4.1
2. **Trim invariants** — for any trim window inside the capture, the trimmed specimen starts at
   t = 0, preserves sample order, and contains exactly the samples inside the window.
   Validates: Requirements 4.2
