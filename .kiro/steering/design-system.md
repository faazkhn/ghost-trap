---
inclusion: fileMatch
fileMatchPattern: ["apps/lab/**"]
---

# Lab design system — "Cozy Spooky"

Changed 2026-11-27 (deliberately, at the owner's request) from the earlier dark "research lab"
look to a cozy Halloween game-UI style. Honesty semantics are unchanged.

## Scene
Night sky (indigo → purple), a soft glowing moon, twinkling stars, drifting fog, rolling hills,
a cobweb in the corner, and a cute hanging ghost and bat in the side margins. All decor is
`aria-hidden`, non-interactive, and hidden on narrow screens where it would collide with content.

## Tokens (CSS variables in `apps/lab/src/styles.css`)
- Sky `--sky-1/2/3`, outline ink `--ink: #150d2b` (every component has a 3px ink outline + a
  hard drop shadow), panels `--panel / --panel-2` purple with a dashed "stitched" inner border.
- Wood `--wood / --wood-2` frames with iron corners for the universes and the dialogue portrait.
- Pumpkin `--pumpkin-1/2/3` for primary actions; gold `--gold` for sparkles, diamonds, progress.
- **Semantics (never decorative):** `--pass` green = warded / pass, `--fail` red = confirmed
  failure, `--flaky` amber = uncertain / flaky / unarmed. Badges always carry text too.

## Type
Griffy (curly orange-gradient display titles), Fredoka (rounded UI labels and buttons, white
with an ink outline on pumpkin), Nunito (body), JetBrains Mono (numbers, traces, code).

## Signature components
- **Pumpkin button** — glossy, ridged, with a stem; one primary action per screen.
- **Inventory-slot nav** — dark slots in a purple tray; the current page glows orange.
- **Ribbon** — purple stitched banner with notched tails (brand subtitle).
- **Universes** — two wooden frames side by side; the haunted one glows violet, red on failure.
- **Dialogue box** — Claim vs Evidence: ghost portrait in a wooden frame, orange name tag
  "The app says", orange corner brackets, a bobbing ▼; evidence tagged with the invariant id.
- **Bat-wing scrubber** — gold fill with a pumpkin handle for virtual time.
- **Stat meter** — round icon + glossy bar (availability).
- `Waveform`, `ThresholdMap`, `Certificate` (parchment, printable) as before.

## Motion and access
Gentle only: ghost drift, dangling decor, twinkle, fog, one failure pulse. Everything stops under
`prefers-reduced-motion`. Text on panels ≥ 4.5:1; 44 px touch targets; gold 3px focus rings.

## Copy voice
Dry, precise, lightly spooky. "The app says Saved. The evidence disagrees." Never cute in a way
that hides a number.
