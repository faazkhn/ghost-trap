# Demo video (< 3:00, public YouTube, no copyrighted music)

## The first 10 seconds (the loud hook)
Split screen, no title card:
- **Left:** you, phone in hand, Pune Metro going underground. The Trapper's waveform flatlines;
  a ghost rises on screen. Caption: `Tunnel Wraith captured — 3.4 s outage` (real number from
  your capture).
- **Right:** GhostCart. "Order placed ✓". Then a second "Order placed ✓".
  Evidence strip slams in: **2 orders · card charged twice**.
- VO (one line): "The server said yes. The phone never heard it."

## Full timeline
| Time | Beat |
|---|---|
| 0:00–0:10 | Hook (above) |
| 0:10–0:25 | Title: GHOST TRAP. "Your app works on localhost. Localhost has never been in a tunnel." |
| 0:25–0:50 | TRAP + CONTAIN: capture footage, specimen card, Bestiary (provenance badges visible) |
| 0:50–1:20 | RELEASE: universes side by side; lifecycle glyphs; ✕ phantom on POST /orders; divergence |
| 1:20–1:45 | EXORCISE: shrink animation → the real minimal haunting. Current committed output (`hauntbench/results/exorcisms.json`, synthetic ghost): "12 ms outage, 0 ms after POST /orders commits", reproduces 10/10. Re-run with your captured ghost and use that output. |
| 1:45–2:05 | Haunting Threshold map: vulnerable (red band at offsets 0–100 ms after commit) → fixed (all green) toggle; "safe region grew by N cells". The committed run says 26 for GhostCart; use the number the lab shows for the ghost you release. |
| 2:05–2:25 | Kiro: spec with correctness properties, a hook firing, a real counterexample from KIRO_COUNTEREXAMPLES.md |
| 2:25–2:45 | Ghost Containment Unit (Crew app) morning report; GhostAtlas; certificate download |
| 2:45–2:58 | Close: "The real world is full of ghosts. Your users shouldn't be the ones finding them." |

## Rules
- Every number on screen comes from a real run or capture. No illustrative metrics.
- Show the lab URL on screen; judges may only watch the video.
