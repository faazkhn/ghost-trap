# 👻 GHOST TRAP

**Catch real-world network ghosts. Discover invisible bugs. Exorcise them permanently.**

Your app works on localhost. Localhost has never been inside a metro tunnel.

GHOST TRAP captures real network experiences on a phone and releases them against your web app,
**anchored to the exact moment that hurts**. That includes the *phantom response*: the server says
yes and the phone never hears it. It then maps exactly where your app breaks, before and after the
fix.

> Kiroween 2026 · Frankenstein · built spec-first from [`.kiro/`](.kiro)

## Try it (zero install)
Hosted lab: **https://ghost-trap.ghost-trap-probe-worker.workers.dev** (free, no account). Or run it locally with `pnpm lab`. Pick GhostCart → **Release** → watch
"Order placed ✓" next to **2 orders · card charged twice** → **Exorcise** → toggle the threshold map
vulnerable/fixed.

## The six stages
| Stage | What happens | Where |
|---|---|---|
| **TRAP** | A phone records application-observed RTT and probe timeouts into a `.ghost` specimen; a ghost emerges on screen when the network turns bad | `apps/lab` → Trap, `apps/probe-worker` |
| **CONTAIN** | Each specimen is classified into the [Bestiary](docs/BESTIARY.md) from measurements only, with provenance always visible | `packages/ghost-format`, lab → Bestiary |
| **RELEASE** | Healthy and haunted universes from the same seed and actions; deterministic invariants decide | `packages/engine` (`runUniverses`), lab → Laboratory |
| **MUTATE** | `split` / `stretch` / `shift` / `fuse` / `intensify` / `possess`, with lineage that re-derives bit for bit | `packages/engine/src/mutations.ts` |
| **EXORCISE** | Shrink a failure to the minimal haunting (same invariant id), then sweep the Haunting Threshold | `shrink.ts`, `sweep.ts`, lab → Chamber |
| **WARD** | An Exorcism Certificate (JSON + printable) and a regression test; `ghost-trap ward` fails CI if the ghost returns | `certificate.ts`, lab → Ward, CLI |

## The phantom response
Every request in the engine goes through explicit lifecycle phases on a virtual clock:

```
outage at send time                   → pre-send               (server untouched)
outage begins in flight, before commit → dropped-before-commit  (server untouched)
outage begins after the server's commit() and before delivery → PHANTOM (server committed, client sees an error)
otherwise                             → delivered
```

App servers call `commit()` at their durability point, so the phantom phase is observable and
deterministic. Hauntings are **anchored to app events** (`request:start`, `server:commit`,
`response:deliver`, custom `mark()`), not to wall-clock time.

## Results (real runs, committed in [`hauntbench/results/`](hauntbench/results))
All numbers below come from `pnpm bench` with seed `20261127`. They use the **synthetic**
`syn-tunnel-wraith` specimen. No captured specimen is committed yet. HauntBench bugs are **planted
and disclosed** (see each app's README), not discoveries.

**Haunting Threshold** (default grid: 9 outage durations × 21 offsets, 5 repeats per cell):

| App | Vulnerable (pass / fail / flaky) | Fixed (pass / fail / flaky) | Safe region grew by |
|---|---|---|---|
| GhostCart | 163 / 18 / 8 | 189 / 0 / 0 | 26 cells |
| GhostDocs | 152 / 37 / 0 | 189 / 0 / 0 | 37 cells |
| GhostChat | 58 / 126 / 0 (+ 5 unarmed) | 184 / 0 / 0 (+ 5 unarmed) | 126 cells |

**Exorcism** of the lab's default Release haunting (2 impairments, 36,400 ms of ghost in total):
GhostCart and GhostDocs shrink to **1 impairment, a ~12 ms outage at 0 ms after the anchor**
(`POST /orders` commits; Asha's second edit). GhostChat shrinks to **1 impairment, a ~1,506 ms
outage at 0 ms after `POST /messages` commits** (`no-silent-loss`). Each reproduces the same
invariant violation in **10 / 10** verification runs. "Unarmed" cells are cells where the anchor
never fired; they are never counted as passes.

**Baselines under an equal budget** (189 haunted runs each, vulnerable variants):

| App | Happy path | Static throttling (300/800/2000 ms RTT) | Random outages (wall-clock) | Event-anchored grid |
|---|---|---|---|---|
| GhostCart: failing runs | 0 | 0 | 21 | 23 |
| GhostDocs: failing runs | 0 | 63 | 98 | 37 |
| GhostChat: failing runs | 0 | 0 | 129 | 126 |

Honest reading: on GhostCart and GhostChat, event anchoring and random outages perform about the same. On GhostDocs,
**random outages and static throttling find more failing runs than the event-anchored grid**. The
last-write-wins planted bug also races under plain high latency, and GhostDocs' sweep anchor is
narrow. Each non-happy strategy that found failures found the same invariant. What event anchoring
adds is the *map*, meaning where and why it breaks, plus a minimal, reproducible haunting. It is not
more raw hits.

**Speed:** a default sweep (945 cells×repeats × 2 universes = 1,890 universe runs) takes 163–273 ms
in Node on darwin-arm64 ([`perf.json`](hauntbench/results/perf.json)). The lab shows its own
in-browser timing for each sweep.

## Quick start
Requires Node ≥ 22 and pnpm 9+.

```bash
pnpm install
pnpm --filter @ghost-trap/cli exec playwright install chromium
pnpm test                 # every package + HauntBench sweeps
pnpm lab                  # the haunted lab at http://localhost:5173
pnpm bench                # regenerate hauntbench/results/*.json
pnpm synth                # regenerate the synthetic seed specimens
```

### Deploy (Cloudflare Workers, free tier)
```bash
cd apps/probe-worker && npx wrangler deploy            # probe: /ping /down /up (set LAB_ORIGINS in wrangler.toml)
pnpm -F @ghost-trap/lab build                         # uses apps/lab/.env.production → VITE_PROBE_URL
cd apps/lab && npx wrangler deploy                    # static lab (wrangler.jsonc)
```

### CLI
```bash
pnpm ghost-trap list
pnpm ghost-trap release tunnel-wraith --lab ghostcart                    # deterministic engine
pnpm ghost-trap release tunnel-wraith --lab ghostcart --variant fixed
pnpm ghost-trap sweep --lab ghostdocs                                    # ASCII threshold maps
pnpm ghost-trap exorcise --lab ghostcart --out cart.cert.json            # minimal haunting + certificate
pnpm ghost-trap ward cart.cert.json --variant fixed                      # exit 0: the ghost stays gone
```

### Against a real app (Playwright, real browser, real clock)
```bash
PORT=3123 node packages/cli/examples/ghostcart-http/server.mjs &         # VARIANT=fixed for the fixed build
GHOSTCART_URL=http://127.0.0.1:3123 pnpm ghost-trap release tunnel-wraith \
  --config packages/cli/examples/ghostcart-http/ghost-trap.config.ts --offset 0 --duration 1500
```
`ghost-trap init` scaffolds a `ghost-trap.config.ts` (journeys, anchors, invariants, reset hook).
Phantom responses use `page.route`: the request is forwarded with `route.fetch()` (the server
executes), then aborted with `internetdisconnected`. Offline and throughput follow the timeline via
CDP `Network.emulateNetworkConditions`. **The CLI refuses non-local targets** unless you pass
`--i-own-this-target`.

### MCP
`packages/mcp-server` is a stdio MCP server with seven tools: `list_ghosts`, `describe_ghost`,
`release` (lab or CLI target), `sweep`, `exorcise`, `get_certificate` and `ward`. It is registered for
Kiro in [`.kiro/settings/mcp.json`](.kiro/settings/mcp.json). Every verdict it returns comes from
deterministic invariants.

## Repository
```
packages/ghost-format   .ghost schema (zod, strict), timeline, resample, fingerprint, Bestiary, capture helpers
packages/engine         ports, virtual clock, fault scheduler, anchors, universes, mutations, sweep, shrinker, certificates
packages/cli            ghost-trap CLI + Playwright adapter
packages/mcp-server     MCP tools for Kiro
apps/lab                zero-install lab (Vite + React; engine in a Web Worker) incl. the Trapper
apps/probe-worker       Cloudflare Worker: /ping, /down, /up
hauntbench/apps         GhostCart, GhostDocs, GhostChat (vulnerable + fixed, planted bugs disclosed)
hauntbench/results      committed benchmark outputs
ghostatlas              specimens (CC-BY-4.0) + METHODOLOGY
.kiro                   steering, 5 specs with numbered correctness properties, hooks, MCP settings
```

## Honest limits
- Phone capture measures what the **app** experiences: RTT and probe timeouts. It does not measure
  packet loss. See [METHODOLOGY](ghostatlas/METHODOLOGY.md).
- The lab is a **deterministic simulation**: in-memory servers, declared handler costs, one-way
  latency ≈ RTT / 2. The CLI applies the same model to real apps, with real-clock jitter.
- In the CLI, without an `x-ghost-commit` header, the commit time is approximated as the moment the
  response arrives. Output says so.
- Prior art: CellReplay, Mahimahi, Chaosbringer, Chaos Maker and ReplicaFuzz already do trace
  replay, chaos testing and shrinking. See [DIFFERENTIATION](docs/DIFFERENTIATION.md).
- The live probe runs at https://ghost-trap-probe.ghost-trap-probe-worker.workers.dev (stateless; stores and logs nothing beyond Cloudflare's platform defaults).

## How Kiro is used

- **Specs and steering.** Five specs break the capture, replay, lab and tooling work into tasks with
  24 correctness properties. Steering keeps provenance visible and makes invariant verdicts reproducible.
- **Kiro CLI and hooks.** Kiro implemented GhostChat from the Haunted Lab spec and amended the
  threshold sweep spec for unarmed cells. Save hooks ran the engine and format property suites.
- **Property-based testing.** A shrunk counterexample exposed a window-trimming bug in the replay
  engine. The fix and regression case are recorded with the original seed.
- **MCP.** Kiro used the project's tools to exorcise GhostChat, retrieve the certificate, and ward
  both variants. The fixed build passed and the vulnerable build reproduced the failure.
- **Kiro Crew.** The [Ghost Containment Unit](https://github.com/faazkhn/ghost-containment-unit)
  schedules a nightly hunt and certificate recheck and reports their deterministic results.

See the [specs, steering and hooks](.kiro), [recorded Kiro sessions](docs/KIRO_SESSIONS.md), and
[property-test counterexamples](docs/KIRO_COUNTEREXAMPLES.md).

## License
Code: MIT. GhostAtlas specimens: CC-BY-4.0.
