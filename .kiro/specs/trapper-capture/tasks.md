# Implementation plan — trapper-capture (do this FIRST: field captures need days 1–2)

- [ ] 1. Probe worker
  - Create `apps/probe-worker` with wrangler; implement `/ping`, `/down`, `/up`, CORS, no-store;
    deploy to the free tier; put the URL in `apps/lab/.env.example`.
  - _Requirements: 1.1, 1.2_

- [x] 2. Capture loop
  - [x] 2.1 `probe.worker.ts` (ping loop, throughput probes, timeouts, online flag).
    - _Requirements: 2.1–2.3, 2.5_
  - [x] 2.2 Wake Lock + background-throttling warning.
    - _Requirements: 2.4_

- [x] 3. Trapper UI
  - [x] 3.1 Live waveform, ghost emergence animation + haptics, record/stop.
    - _Requirements: 3.1, 3.2_
  - [x] 3.2 Save flow: environment + coarse location, trim, IndexedDB, export `.ghost`.
    - _Requirements: 4.1–4.3_
  - [x] 3.3* Property test — **Property 1: Captured specimens validate**
  - [x] 3.4* Property test — **Property 2: Trim invariants**

- [ ] 4. Field work (human task, not code)
  - Capture ≥ 10 specimens in Pune: metro underground stretch, lifts, basement parking, college
    Wi-Fi, a crowded venue; Jio and Airtel where possible. Commit to `ghostatlas/specimens/`
    with `METHODOLOGY.md`. Film at least one capture for the video.
