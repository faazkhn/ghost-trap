# Requirements — haunted-lab (web lab + HauntBench)

## Introduction
The zero-install web lab is how judges experience GHOST TRAP. It runs entirely in the browser on
a deterministic virtual clock, using the pure engine and HauntBench apps. Target: a judge sees a
meaningful failure within 60 seconds of opening the page, with no install, account or API key.

## Requirement 1 — HauntBench apps (vulnerable + fixed)
**User story:** As a judge, I want realistic apps with disclosed, plausible resilience bugs.

#### Acceptance criteria
1. THE repo SHALL include GhostCart (checkout), GhostDocs (2-client collaborative notes) and
   GhostChat (messaging), each with `vulnerable` and `fixed` variants and a README disclosing
   the planted bug.
2. GhostCart-vulnerable SHALL retry `POST /orders` on network error without an idempotency key;
   invariant `one-order-per-checkout` SHALL fail under a phantom response.
3. GhostDocs-vulnerable SHALL resync with last-write-wins full-document replace after reconnect;
   invariant `acknowledged-edits-preserved` SHALL fail when one client is haunted.
4. GhostChat-vulnerable SHALL show optimistic "sent" without durable ack tracking; invariants
   `no-silent-loss` and `no-duplicates` SHALL detect lost or doubled messages.
5. Each app SHALL render a small, realistic UI (not a debug dump) inside a universe pane.

## Requirement 2 — Laboratory: parallel universes
**User story:** As a judge, I want to pick an app and a ghost, press Release, and watch two
universes diverge.

#### Acceptance criteria
1. THE Laboratory SHALL let the user choose app, variant, ghost specimen and anchor preset, then
   Release.
2. THE two universes SHALL render side by side with a shared timeline scrubber showing network
   condition (waveform), lifecycle events (sent / committed / phantom / delivered) and the first
   invariant violation marker.
3. THE haunted pane SHALL show the app's own UI claim (e.g. "Order placed ✓") next to the
   evidence (e.g. "2 orders in database, card charged twice").
4. Replays SHALL be deterministic: Release twice with the same inputs gives identical results.

## Requirement 3 — Exorcism Chamber
**User story:** As a judge, I want to see the minimal haunting and the breaking-point map.

#### Acceptance criteria
1. THE chamber SHALL run `exorcise` and animate the shrink steps (impairments removed, windows
   shortened) with a step counter until the minimal haunting remains.
2. THE chamber SHALL render the Haunting Threshold heatmap and a before/after toggle comparing
   vulnerable vs fixed variants.
3. A sweep of the default grid for one app SHALL complete in under 10 seconds in a modern
   browser (virtual time).

## Requirement 4 — Bestiary
**User story:** As a user, I want to browse specimens like a field guide.

#### Acceptance criteria
1. THE bestiary SHALL list specimens from `ghostatlas/specimens/` with species, provenance badge
   (CAPTURED / MUTATED / SYNTHETIC), key fingerprint stats and a waveform.
2. Mutated specimens SHALL show their lineage tree.

## Requirement 5 — Ward and certificates
**User story:** As a developer, I want to download the evidence.

#### Acceptance criteria
1. THE lab SHALL export an Exorcism Certificate (JSON + printable page) and a regression test
   file for the CLI.
2. Imported certificates SHALL replay in the lab and show the same verdict.

## Requirement 6 — Honesty in the UI
1. Every number shown SHALL come from an actual run in the session or a committed result file.
2. The lab SHALL label itself "deterministic simulation lab" and link to the CLI for real apps.
3. Provenance SHALL be visible wherever a ghost is shown.
