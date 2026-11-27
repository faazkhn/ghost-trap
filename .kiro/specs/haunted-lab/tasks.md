# Implementation plan — haunted-lab

- [ ] 1. App shell
  - [ ] 1.1 Create `apps/lab` (Vite + React + TS), CSS variables from design-system steering,
    routes `/trap /bestiary /lab /chamber /ward`, engine Web Worker with typed messages.
    - _Requirements: 2.1, 6.2_

- [ ] 2. HauntBench apps
  - [x] 2.1 GhostCart vulnerable + fixed, invariants, journeys, anchor presets, View, README.
    - _Requirements: 1.1, 1.2, 1.5_
  - [x] 2.2 GhostDocs (2 clients, possess one) vulnerable + fixed.
    - _Requirements: 1.3_
  - [ ] 2.3 GhostChat vulnerable + fixed.
    - _Requirements: 1.4_
  - [x] 2.4* Property test — **Property 2: Fixed variants survive the default sweep**

- [ ] 3. Laboratory
  - [ ] 3.1 Pickers (app, variant, ghost, anchor preset), Release, side-by-side universes,
    shared scrubber, lifecycle glyphs, violation marker, Claim vs Evidence strip.
    - _Requirements: 2.1–2.4_
  - [ ] 3.2* Property test — **Property 1: Lab determinism** (engine-level, run in vitest)

- [ ] 4. Exorcism Chamber
  - [ ] 4.1 Shrink animation with step counter and minimal haunting card.
    - _Requirements: 3.1_
  - [ ] 4.2 ThresholdMap with before/after toggle and "safe region grew" summary; record perf.
    - _Requirements: 3.2, 3.3_

- [ ] 5. Bestiary
  - [ ] 5.1 Specimen cards, waveform, provenance badges, lineage tree.
    - _Requirements: 4.1, 4.2_

- [ ] 6. Ward
  - [ ] 6.1 Certificate export (JSON + printable), regression test export, certificate import.
    - _Requirements: 5.1, 5.2_
  - [ ] 6.2* Property test — **Property 3: Certificate import replays**

- [ ] 7. Polish and deploy
  - Reduced-motion support, empty states, a 3-step first-run guide ("Pick an app → Release →
    Exorcise"), deploy to Cloudflare Pages, add URL to README.
  - _Requirements: 6.1–6.3_
