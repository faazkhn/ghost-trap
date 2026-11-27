# GhostAtlas methodology (draft — finalise after the probe worker is deployed)

- Measurement: browser-observed RTT to a Cloudflare Worker `/ping` every 100 ms, timeout
  1500 ms; throughput probes every 5 s (64 KiB down / 32 KiB up).
- What it measures: application-observed latency and availability. Not packet loss.
- Known biases: browser timer clamping, OS background throttling (keep screen on), HTTP
  connection reuse, Worker edge location, device radio state.
- Privacy: no IPs, no precise location, no device IDs; relative timestamps only; optional
  coarse location label chosen by the contributor.
- Provenance: every specimen is `captured`, `mutated` (with lineage + seed) or `synthetic`.
- License: CC-BY-4.0, contributed with consent.
