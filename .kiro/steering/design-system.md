---
inclusion: fileMatch
fileMatchPattern: ["apps/lab/**"]
---

# Lab design system — "paranormal research laboratory"

## Palette (CSS variables)
- `--bg: #0f1014` charcoal, `--panel: #171923`, `--line: #2a2d3a`
- `--text: #e6e6ef`, `--muted: #8b8ea3`
- `--spectre: #9b8cff` (violet, primary), `--ectoplasm: #6ee7c8` (green, warded/pass)
- `--omen: #f5b54a` (amber, uncertain/flaky), `--blood: #ff5d6c` (red, confirmed failure)

## Type
System UI sans for UI; JetBrains Mono / ui-monospace for numbers, traces and code.
No novelty horror fonts.

## Motion
Subtle: ghost specimens drift (2–4 px, 6 s ease), waveforms draw left→right, failures pulse
once (not loop). Respect `prefers-reduced-motion`.

## Signature components
- `Waveform` — RTT over time; outage windows shaded as translucent violet "presence".
- `SpecimenCard` — species, provenance badge (CAPTURED / MUTATED / SYNTHETIC), key stats.
- `Universes` — two app panes side by side with a shared timeline scrubber; divergence
  marker appears at the first invariant violation.
- `ThresholdMap` — heatmap, x = offset from anchor (ms), y = outage duration (ms);
  cells green/red/amber; before/after toggle.
- `Certificate` — printable incident page with seed, lineage and verification runs.

## Copy voice
Dry, precise, lightly spooky. "The app says Saved. The evidence disagrees." Never cute.
