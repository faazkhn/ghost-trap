# Counterexamples the property tests found during development

Real bugs found by the property tests written from the correctness properties in
`.kiro/specs/*/design.md`. Only real entries. Never invent one.

| Date | Spec · Property | Shrunk input (seed) | Root cause | Fix (commit) |
|---|---|---|---|---|
| 2026-11-27 | ghost-format · P6 Resample preserves outages | 9 samples, `probeIntervalMs: 50`, `durationMs: 299`: dark run t=0–176, light at t=220, dark at t=251, light at t=297; `stepMs: 48` (seed `-100284331`) | Spec defect, not a code bug: the 37.5 ms light gap between the two outages contains no 48 ms grid point, so a regular-grid resample merges them and the first outage's end moves by 66 ms (> ±48). Requirement 4.1 as written is unsatisfiable on a regular grid. | Requirement 4.1 and Property 6 amended to outages whose neighbouring light gaps are ≥ `stepMs`; shrunk case kept as unit test `merges outages separated by a sub-step light gap` (`5f2ebc7`) |
| 2026-11-27 | replay-engine · P9 Shrunk failure keeps its identity | 22-sample ghost, `durationMs: 844`; one impairment, window `[4.17e-321, 4.03]` ms, `scale: 4.96`, anchor `mark:before-read`, `offsetMs: 2`; run seed 0 (fast-check seed `-825878710`) | Code bug in `exorcise`: after an accepted half-cut, the next cut reused the old size, so repeated cuts ran past the other end and inverted the window (20 ms "shrank" to 110 ms). First noticed as an inverted window in `pnpm bench` output; P9's size check then reproduced it | Cap every cut at half the remaining window; regression test `never inverts or grows a window while trimming` (`f51d82c`) |
