# Requirements — ghost-format

## Introduction
The `.ghost` format is the portable, open representation of a real-world network experience
("specimen"). It must be honest about how it was measured, safe to publish, and precise enough
to compile into a replay timeline.

## Requirement 1 — Specimen schema
**User story:** As a developer, I want a documented, validated file format for network
specimens, so that I can share, import and replay ghosts without vendor lock-in.

#### Acceptance criteria
1. THE format SHALL be JSON with `format: "ghost/1"` and be validated by a zod schema exported
   as `GhostSchema`, plus a generated JSON Schema at `packages/ghost-format/ghost.schema.json`.
2. A specimen SHALL contain: `id`, `name`, `species` (optional until classified),
   `provenance`, `capture`, `samples`, `license`.
3. WHEN `provenance.kind` is `mutated` THE specimen SHALL include `parents` (ids),
   `operations` (ordered list) and `seed`.
4. Each sample SHALL contain `t` (ms since capture start, integer ≥ 0), `rttMs` (number ≥ 0 or
   `null` meaning probe timeout), optional `downKbps`, optional `upKbps`, and `online` (boolean,
   from the browser's view).
5. WHEN a file fails validation THE parser SHALL return a typed error listing every failing
   path; it SHALL NOT throw untyped exceptions.
6. Sample timestamps SHALL be strictly increasing; the parser SHALL reject otherwise.

## Requirement 2 — Privacy by construction
**User story:** As a contributor, I want my specimens to contain nothing that identifies me.

#### Acceptance criteria
1. THE schema SHALL NOT contain fields for IP address, precise coordinates, device identifiers
   or request payloads; unknown keys SHALL be rejected (strict schema).
2. `capture.location` SHALL be an optional free-text coarse label of at most 60 characters.
3. All times inside a specimen SHALL be relative to capture start.

## Requirement 3 — Timeline compilation
**User story:** As the replay engine, I need a specimen compiled into contiguous condition
segments, so that I can ask "what is the network like at time t?".

#### Acceptance criteria
1. `compileTimeline(ghost)` SHALL produce contiguous, non-overlapping segments covering
   `[0, duration)`, each with `latencyMs`, `downKbps`, `upKbps`, `offline`.
2. A probe timeout run (consecutive `rttMs: null` or `online: false`) SHALL become an
   `offline: true` segment ("inferred outage").
3. `conditionAt(timeline, t)` SHALL return the segment covering `t` in O(log n).

## Requirement 4 — Resampling preserves outages
**User story:** As a developer, I want to resample a trace (e.g. to 100 ms resolution) without
losing the outages that matter.

#### Acceptance criteria
1. `resample(ghost, stepMs)` SHALL preserve every inferred outage whose duration ≥ `stepMs`
   and whose neighbouring light gaps are ≥ `stepMs`, with start/end within ± `stepMs` of the
   original. Outages separated by a light gap shorter than `stepMs` are below the grid's
   resolution and MAY merge (amended 2026-11-27 after a property-test counterexample — see
   docs/KIRO_COUNTEREXAMPLES.md).
2. Resampling SHALL never produce negative latency or throughput.

## Requirement 5 — Behavioural fingerprint and species
**User story:** As a user, I want each ghost classified into a species from its measurements.

#### Acceptance criteria
1. `fingerprint(ghost)` SHALL compute: duration, median and p95 RTT, longest outage, outage
   count, reconnect count, availability (fraction of time online), RTT coefficient of variation.
2. `classify(fingerprint)` SHALL return one of `tunnel-wraith`, `elevator-banshee`,
   `stadium-poltergeist`, `basement-shade`, `cafe-revenant`, or `shapeshifter` (hybrid), using
   documented thresholds in `docs/BESTIARY.md`; classification depends on measurements only,
   never on the location label.
3. Classification SHALL be deterministic.
