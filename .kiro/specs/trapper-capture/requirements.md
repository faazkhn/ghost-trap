# Requirements — trapper-capture (field capture PWA + probe worker)

## Introduction
The Trapper turns a phone into a ghost-hunting device. It records application-observed network
behaviour while the user moves through real places, and saves it as a `captured` `.ghost`
specimen. Days 1–2 of the build depend on this, because the demo needs real captures.

## Requirement 1 — Probe worker
1. THE probe worker SHALL expose `GET /ping` (tiny response, no-store), `GET /down?bytes=N`
   (N ≤ 256 KiB random bytes) and `POST /up` (accept and discard ≤ 256 KiB).
2. THE worker SHALL not log IPs or user agents beyond platform defaults, and SHALL set
   `Cache-Control: no-store` and CORS for the lab origin.

## Requirement 2 — Capture loop
1. WHILE recording THE Trapper SHALL send a `/ping` every `probeIntervalMs` (default 100 ms)
   with a per-probe timeout (default 1500 ms) and record `rttMs` or `null`.
2. WHILE recording THE Trapper SHALL run a throughput probe every 5 s (down 64 KiB, up 32 KiB)
   and record kbps, skipping it while the last 3 pings timed out.
3. THE Trapper SHALL record `navigator.onLine` with each sample and listen to `online`/`offline`
   events.
4. THE Trapper SHALL request a Screen Wake Lock while recording and warn that background tabs
   are throttled by the OS (keep screen on).
5. Probe timers SHALL run in a dedicated Worker to reduce main-thread jitter.

## Requirement 3 — Ghost emergence (the fun)
1. WHEN an inferred outage ≥ 1000 ms or an RTT spike ≥ 5× rolling median occurs THE Trapper
   SHALL show a ghost emerging on screen with a short haptic buzz (if supported).
2. A live waveform SHALL show RTT with outage windows shaded.

## Requirement 4 — Save and label
1. ON stop THE Trapper SHALL build a `ghost/1` specimen with `provenance.kind = captured`,
   compute its fingerprint and species, and let the user add environment and optional coarse
   location (≤ 60 chars), then store it in IndexedDB.
2. THE user SHALL be able to export the `.ghost` file and to trim the start/end before export.
3. THE Trapper SHALL never store IP, precise location, or device identifiers.

## Correctness properties (see design.md)
1. Capture → specimen output always validates against `GhostSchema`.
2. Trimming preserves relative times starting at 0 and keeps samples strictly increasing.
