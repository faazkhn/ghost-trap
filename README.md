# 👻 GHOST TRAP

**Catch real-world network ghosts. Discover invisible bugs. Exorcise them permanently.**

Your app works on localhost. Localhost has never been inside a metro tunnel.

GHOST TRAP captures real network experiences on a phone, releases them against your web app
**anchored to the exact moment that hurts** — including the *phantom response*, where the server
says yes and the phone never hears it — and maps exactly where your app breaks, before and after
the fix.

> Kiroween 2026 · Frankenstein · built with Kiro

## Status
🚧 In development (Kiroween 2026 submission period). Nothing below is a claimed result yet.

## The six stages
| Stage | What happens |
|---|---|
| TRAP | Record a real network experience on your phone → `.ghost` specimen |
| CONTAIN | Classify it into the Bestiary by measured behaviour |
| RELEASE | Healthy vs haunted universes, same seed, compared on invariants |
| MUTATE | Split / stretch / shift / fuse / intensify / possess, with full lineage |
| EXORCISE | Shrink to the minimal haunting; map the Haunting Threshold |
| WARD | Exorcism Certificate + regression test, re-verified on every change |

## What's new here (and what isn't)
See [`docs/DIFFERENTIATION.md`](docs/DIFFERENTIATION.md). We build on CellReplay, Mahimahi,
Chaosbringer, Chaos Maker and ReplicaFuzz, and say exactly where we differ.

## How Kiro builds this
See [`docs/KIRO_USAGE.md`](docs/KIRO_USAGE.md) and the [`.kiro/`](.kiro) directory
(steering, five specs with numbered correctness properties, hooks, MCP settings).

## License
Code: MIT. GhostAtlas specimens: CC-BY-4.0.
