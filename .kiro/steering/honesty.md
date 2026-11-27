---
inclusion: always
---

# Honesty, measurement and privacy rules (non-negotiable)

These rules exist because judges include cloud, networking and data experts. Every number
GHOST TRAP shows must survive scrutiny.

## Measurement
- Browser probes measure **application-observed** RTT, timeouts and throughput. Never call
  them packet loss. Use the words "probe timeout" and "inferred outage".
- Chrome's CDP `packetLoss` parameter only applies to WebRTC. Do not use it for HTTP and do
  not claim packet-loss replay for HTTP.
- Every specimen carries `provenance.kind`: `captured` | `mutated` | `synthetic`. UI must show
  it. Mutated ghosts keep full lineage (parents, operations, seed).
- Replay fidelity is measured and shown (captured vs replayed RTT/outage plot), never assumed.

## Verification
- Pass/fail is decided only by deterministic invariant functions. AI may suggest invariants
  or fixes; it never decides a verdict.
- A "flaky" result (fails in some but not all repeated runs) is reported as flaky with its
  reproduction rate, never rounded to pass or fail.
- A shrunk counterexample must reproduce the SAME invariant violation (same invariant id)
  as the original; otherwise it is discarded.
- Certificates state their scope: "passed within the recorded test scope", never "safe".

## Numbers in UI, docs and video
- No fabricated, illustrative or "target" metrics anywhere in the product, README, or video.
  If a number is shown, it came from a committed run in `hauntbench/results/`.
- If GHOST TRAP does not beat a baseline, say so and show it.

## Privacy (GhostAtlas)
- Never store IP addresses, precise GPS, payloads, or device identifiers.
- Location is optional and coarse (e.g. "Pune, metro, underground"), chosen by the user.
- Timestamps inside a specimen are relative to capture start.
- Specimens are published under CC-BY-4.0 with the contributor's consent.

## Planted bugs
- HauntBench bugs are deliberately introduced and disclosed in each app's README.
  Never present a planted bug as a discovered one.
