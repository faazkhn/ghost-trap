# Counterexamples the property tests found during development

Real bugs found by the property tests written from the correctness properties in
`.kiro/specs/*/design.md`. Only real entries. Never invent one.

| Date | Spec · Property | Shrunk input (seed) | Root cause | Fix (commit) |
|---|---|---|---|---|
| 2026-11-27 | ghost-format · P6 Resample preserves outages | 9 samples, `probeIntervalMs: 50`, `durationMs: 299`: dark run t=0–176, light at t=220, dark at t=251, light at t=297; `stepMs: 48` (seed `-100284331`) | Spec defect, not a code bug: the 37.5 ms light gap between the two outages contains no 48 ms grid point, so a regular-grid resample merges them and the first outage's end moves by 66 ms (> ±48). Requirement 4.1 as written is unsatisfiable on a regular grid. | Requirement 4.1 and Property 6 amended to outages whose neighbouring light gaps are ≥ `stepMs`; shrunk case kept as unit test `merges outages separated by a sub-step light gap` (`5f2ebc7`) |
