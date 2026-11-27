---
inclusion: always
---

# Repository structure

```
ghost-trap/
├── packages/
│   ├── ghost-format/   # .ghost schema, parsing, resampling, classification (pure)
│   ├── engine/         # timeline compiler, request-lifecycle fault model, anchors,
│   │                   # mutations, invariant runner, universes, threshold sweep,
│   │                   # shrinker, certificates (pure)
│   ├── cli/            # `ghost-trap` CLI: Playwright adapter for real apps
│   └── mcp-server/     # MCP tools exposing ghosts, runs, certificates to Kiro
├── apps/
│   ├── lab/            # zero-install web lab: Trapper, Bestiary, Laboratory,
│   │                   # Exorcism Chamber, Ward (Vite + React)
│   └── probe-worker/   # Cloudflare Worker for capture probes
├── hauntbench/
│   ├── apps/           # GhostCart, GhostDocs, GhostChat (vulnerable + fixed variants)
│   └── results/        # committed benchmark outputs (real measurements only)
├── ghostatlas/
│   ├── specimens/      # *.ghost files (captured / mutated / synthetic, labelled)
│   └── METHODOLOGY.md
├── docs/
└── .kiro/
```

Rules:
- `hauntbench/apps/*` export `{ createServer, Client, invariants, actions, variant }`
  and run in both the browser lab and Node. Planted bugs are disclosed in each app's README.
- Nothing under `ghostatlas/specimens/` is edited by hand except metadata; captured traces
  are immutable once committed.
- The Kiro Crew app lives in a separate repository: `ghost-containment-unit`.
