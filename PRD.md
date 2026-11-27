# PRD — GHOST TRAP

**Catch real-world network ghosts. Discover invisible bugs. Exorcise them permanently.**

| | |
|---|---|
| Owner | Faaz (solo) |
| Event | Kiroween 2026 (Devpost) · category: Frankenstein |
| Deadline | Fri Dec 4, 2026, 2:00 PM PT = **Sat Dec 5, 3:30 AM IST** (target: submit Fri Dec 4 evening IST) |
| Companion | `ghost-containment-unit` (Kiro Crew app, separate public repo) |
| Detailed specs | `.kiro/specs/*` (source of truth for acceptance criteria) |

---

## 1. Problem

Developers test on networks that behave better than the real world. Localhost never goes
through a metro tunnel; CI never loses signal mid-payment. DevTools throttling presets are flat
lines, but real networks spike, stall and drop for a second or two, and then come back.

The worst bugs live in those transitions, and they are **correctness** bugs, not slowness:
- the order placed twice because a retry fired after the server had already committed
- the "Saved ✓" edit that never reached the server
- the chat message shown as sent but silently lost
- the offline edit that overwrites a collaborator's newer change on reconnect

They are nearly impossible to reproduce at a desk, so they ship.

## 2. Users

| Persona | Need |
|---|---|
| **Web/mobile-web dev** at an e-commerce, fintech, chat or collaborative product | Reproduce and fix "it broke on the train" bugs; prove the fix |
| **QA / SDET** | Executable regression tests for network-correctness bugs in CI |
| **Teams shipping to emerging markets** (India first) | Test against network conditions their users actually experience |
| **Hackathon judges** (secondary, this week) | Understand the value in 10 seconds and try it with zero install |

## 3. Goals and non-goals

**Goals**
1. Capture real network experiences on a phone as portable, honest `.ghost` specimens.
2. Release them against an app anchored to application events, including the **phantom
   response** (outage after server commit, before the response arrives).
3. Show healthy vs haunted universes side by side, judged by deterministic invariants.
4. Map the app's breaking point (Haunting Threshold) and show it shrinking after a fix.
5. Shrink any failure to a minimal haunting and export a certificate + regression test.
6. Make Kiro central to how the product is built (specs, property tests, hooks, MCP, Crew).

**Non-goals (this week)**
- Packet-level emulation (`tc netem`), native mobile apps, WebRTC.
- Claiming exact reproduction of cellular networks (we claim calibrated, measured approximations).
- Coverage-guided search, OpenTelemetry integration, hosted database.
- Any AI-decided pass/fail.

## 4. Differentiation (one line)
GHOST TRAP turns real-world network experiences into event-anchored failure searches,
including the "server said yes, phone never heard it" phantom response, and maps exactly where
your app breaks, before and after the fix. We build on CellReplay, Mahimahi, Chaosbringer, Chaos
Maker and ReplicaFuzz (see `docs/DIFFERENTIATION.md`) and do not claim their features as new.

## 5. Features and priority

P0 = must ship · P1 = should ship · P2 = cut first (see `docs/PLAN.md` cut list)

| # | Feature | Priority | Spec |
|---|---|---|---|
| F1 | `.ghost` format: strict schema, provenance, timeline compile, resample, fingerprint, Bestiary classification | P0 | ghost-format |
| F2 | Trapper: phone capture PWA + Cloudflare probe worker, ghost-emergence UI, export | P0 | trapper-capture |
| F3 | Engine: request-lifecycle fault model with **phantom response**, event anchors, virtual clock, seeded RNG | P0 | replay-engine |
| F4 | Parallel universes + invariants + divergence | P0 | replay-engine, haunted-lab |
| F5 | HauntBench: GhostCart (P0), GhostDocs (P1), GhostChat (P2), each vulnerable + fixed | P0/P1/P2 | haunted-lab |
| F6 | Laboratory UI: pickers, Release, side-by-side universes, scrubber, Claim vs Evidence | P0 | haunted-lab |
| F7 | Haunting Threshold sweep + heatmap with before/after | P0 | replay-engine, haunted-lab |
| F8 | Shrinker + animated Exorcism Chamber | P0 | replay-engine, haunted-lab |
| F9 | Exorcism Certificate export/import + regression test export | P1 | replay-engine, haunted-lab |
| F10 | Mutations with lineage (split, stretch, shift, possess P1; fuse, intensify P2) | P1/P2 | replay-engine |
| F11 | Bestiary UI with provenance badges (lineage tree P2) | P1 | haunted-lab |
| F12 | CLI for real apps via Playwright (`release`, `ward` P1; `sweep`, `exorcise` P2) | P1/P2 | cli-mcp |
| F13 | MCP server (tools for ghosts, runs, certificates) | P1 | cli-mcp |
| F14 | Ghost Containment Unit (Kiro Crew app, separate repo) | P1 | crew repo |
| F15 | GhostAtlas: ≥ 10 real Pune captures + methodology (CC-BY-4.0) | P0 | trapper-capture |
| F16 | Run against one real open-source app | P2 | cli-mcp |

## 6. Key user flows

**Judge (zero install, < 60 s to a failure)**
Open lab → pick GhostCart + "Tunnel Wraith (captured, Pune Metro)" + preset
"after POST /orders commits" → Release → watch "Order placed ✓" twice, evidence: 2 orders,
card charged twice → Exorcise → minimal haunting card → Threshold map, toggle fixed → green.

**Field capture**
Phone → `/trap` → Record → walk into the metro/lift → ghost emerges → Stop → label environment
→ export `.ghost` → commit to `ghostatlas/specimens/`.

**Developer with a real app**
`npx ghost-trap init` → define journey + invariants → `ghost-trap release tunnel-wraith
--journey checkout` → verdict table → `ward cert.json` in CI.

## 7. UX principles
- Paranormal research laboratory, not a Halloween party (`.kiro/steering/design-system.md`).
- The theme is the mechanism: trap, contain, release, mutate, exorcise, ward.
- Provenance is always visible. Uncertainty is amber, never hidden.
- First failure visible within 60 seconds; one primary action per screen.

## 8. Success metrics (all measured, none assumed)
- Lab: time from page load to first visible failure (target < 60 s); default sweep runtime
  (target < 10 s), recorded in `hauntbench/results/perf.json`.
- HauntBench: each vulnerable variant fails ≥ 1 threshold cell; each fixed variant has 0 fail
  and 0 flaky cells on the default grid with bundled specimens.
- Baseline comparison: distinct seeded defects found by (a) happy path, (b) static throttling
  presets, (c) random fault injection, (d) GHOST TRAP event-anchored search, under an equal run
  budget. Publish whatever the result is.
- Field: ≥ 10 captured specimens across ≥ 4 environments.
- Kiro evidence: every correctness property has a passing test; real counterexamples logged.

## 9. Submission checklist (Kiroween rules)
- [ ] Public GitHub repo, OSS license visible in the About section, `.kiro/` committed (not ignored)
- [ ] Separate public Crew app repo under the same account
- [ ] Working hosted lab URL, free access until judging ends
- [ ] Public YouTube video < 3 min, no copyrighted music
- [ ] Devpost text description + Kiro usage write-up (`docs/KIRO_USAGE.md`)
- [ ] Category: Frankenstein; bonus: Student (all members students), Best Kiro Crew App, Best Demo
- [ ] Blog post (third-party platform, mentions Kiroween 2026) + social post starting with `#KiroweenHackathon26`
- [ ] Student details: LinkedIn, student email, year/degree, school

## 10. Risks and mitigations
| Risk | Mitigation |
|---|---|
| Browser capture is approximate | Label as application-observed; publish methodology; show fidelity plot |
| CDP `packetLoss` is WebRTC-only | Never use it for HTTP; model outages as offline windows + route-level faults |
| Prior art (ReplicaFuzz, Chaosbringer, …) | Lead with phantom response, anchors, threshold map; cite prior art openly |
| Time (solo, 7 days) | Strict P0/P1/P2; cut list; field captures on day 2 |
| Judges only watch the video | Loud first 10 seconds; every number on screen is real |
| Insufficient Kiro use (disqualifying) | Execute spec tasks in Kiro; hooks, steering, MCP, Crew all real; document honestly |
