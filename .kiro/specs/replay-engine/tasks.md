# Implementation plan — replay-engine

- [x] 1. Package and ports
  - [x] 1.1 Create `packages/engine`; define `Clock`, `Rng` (seeded, splittable, e.g. mulberry32 +
    fork by hashing labels), `Transport`, `AppAdapter`, `Invariant` types.
    - _Requirements: 3.1, 4.1_
  - [x] 1.2 `VirtualClock` (priority queue of scheduled callbacks; `runUntilIdle`, `advance`).

- [x] 2. Fault scheduler and lifecycle model
  - [x] 2.1 Wrap a transport with the haunting: compute phase per request using the timeline,
    the server's `commit()` signal and latency legs; emit lifecycle records.
    - _Requirements: 1.1–1.5_
  - [x] 2.2* Property test — **Property 3: Pre-send/pre-commit outages never mutate server state**
  - [x] 2.3* Property test — **Property 4: Phantom means committed**
  - [x] 2.4* Property test — **Property 2: Control universe is clean**

- [x] 3. Anchors and haunting planner
  - [x] 3.1 Anchor event bus (`request:start`, `server:commit`, `response:deliver`, `ws:*`,
    `mark`); selector matching incl. route and occurrence index; unarmed reporting.
    (Implemented: `journey:start`, `request:start`, `server:commit`, `response:deliver`, `mark`.
    **`ws:*` anchors are not implemented yet**: no HauntBench app uses WebSockets; they arrive with
    GhostChat, haunted-lab task 2.3.)
    - _Requirements: 2.1–2.3_
  - [x] 3.2* Property test — **Property 5: Unarmed is never a pass**

- [x] 4. Universes and invariants
  - [x] 4.1 `runUniverses` with shared action stream, recovery deadline, eventual invariants,
    divergence diff.
    - _Requirements: 3.1–3.3, 4.1–4.3_
  - [x] 4.2* Property test — **Property 1: Determinism**

- [x] 5. Checkpoint — build GhostCart (see haunted-lab spec task 2.1) and confirm by hand that a
  phantom response on `POST /orders` duplicates the order in the vulnerable variant and not in
  the fixed one. Record the first real counterexample in `docs/KIRO_COUNTEREXAMPLES.md` only
  if a property test found something during steps 2–4.

- [x] 6. Mutations with lineage
  - [x] 6.1 `split`, `stretch`, `shift`, `fuse`, `intensify`, `possess`; `rederive(lineage)`.
    - _Requirements: 5.1–5.3_
  - [x] 6.2* Property test — **Property 6: Mutation lineage re-derives**
  - [x] 6.3* Property test — **Property 7: Mutations stay in bounds**

- [x] 7. Haunting Threshold sweep
  - [x] 7.1 `sweepThreshold` with default grid, per-cell forked RNG, repeats, before/after diff.
    - _Requirements: 6.1–6.3_
  - [x] 7.2* Property test — **Property 8: Sweep classification**

- [x] 8. Shrinker
  - [x] 8.1 `exorcise(failure)` with custom shrink order and identity check; N-run verification.
    - _Requirements: 7.1–7.3_
  - [x] 8.2* Property test — **Property 9: Shrunk failure keeps its identity**

- [x] 9. Certificates
  - [x] 9.1 `CertificateSchema`, `buildCertificate`, `replayCertificate`.
    - _Requirements: 8.1–8.3_
  - [x] 9.2* Property test — **Property 10: Certificate round trip and replay**
