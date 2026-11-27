# Implementation plan — ghost-format

- [x] 1. Package setup
  - Create `packages/ghost-format` (tsconfig extends base, vitest, fast-check, zod).
  - _Requirements: 1.1_

- [x] 2. Schema and parser
  - [x] 2.1 Implement `GhostSchema` (strict) and `parseGhost` returning `Result<Ghost, GhostError[]>`.
    - _Requirements: 1.1–1.6, 2.1–2.3_
  - [x] 2.2 Shared arbitraries in `src/testing/arbitraries.ts` (valid ghosts of any provenance,
    realistic dark runs, edge cases: single sample, all dark, no dark).
  - [x] 2.3* Property test — **Property 1: Round trip** — Validates: Requirements 1.1, 1.5
  - [x] 2.4* Property test — **Property 2: Strict privacy** — Validates: Requirements 2.1
  - [x] 2.5 Generate `ghost.schema.json` from zod via a script; commit it.

- [x] 3. Timeline
  - [x] 3.1 `compileTimeline` and `conditionAt` (binary search).
    - _Requirements: 3.1–3.3_
  - [x] 3.2* Property test — **Property 3: Timeline coverage**
  - [x] 3.3* Property test — **Property 4: Outage fidelity**
  - [x] 3.4* Property test — **Property 5: conditionAt agrees with linear scan**

- [x] 4. Resampling
  - [x] 4.1 `resample(ghost, stepMs)`.
    - _Requirements: 4.1, 4.2_
  - [x] 4.2* Property test — **Property 6: Resample preserves outages** (found a spec defect; Requirement 4.1 amended — see docs/KIRO_COUNTEREXAMPLES.md)

- [ ] 5. Fingerprint and Bestiary
  - [ ] 5.1 `fingerprint` and `classify` with thresholds from design.md; write `docs/BESTIARY.md`.
    - _Requirements: 5.1–5.3_
  - [ ] 5.2* Property test — **Property 7: Classification is measurement-only**

- [ ] 6. Seed specimens
  - Add 3 clearly labelled `synthetic` specimens to `ghostatlas/specimens/` (one per common
    species) so the engine and lab can be built before field captures exist.
  - _Requirements: 1.3_
