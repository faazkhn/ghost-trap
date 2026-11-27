---
inclusion: always
---

# Tech stack and conventions

- Language: TypeScript everywhere, `strict: true`, ES2022 modules. Node 22+.
- Monorepo: pnpm workspaces. Packages are `@ghost-trap/<name>`.
- Validation: `zod` for every external input (`.ghost` files, certificates, CLI config).
- Tests: `vitest` + `fast-check` for property-based tests. Every correctness property in a
  spec's design.md gets exactly one property test, tagged with a comment:
  `// Feature: <spec-name>, Property <n>: <title>`.
- Web: Vite + React 18 + TypeScript. Canvas/SVG for waveforms and the threshold heatmap.
  No heavy UI kit; small hand-written components that follow `design-system.md`.
- Browser automation (CLI only): Playwright (`page.route`, CDP `Network.emulateNetworkConditions`).
- Capture probe server: a Cloudflare Worker (free tier) exposing `/ping`, `/down?bytes=`,
  `/up`. Same-origin fallback for local dev.
- MCP: `@modelcontextprotocol/sdk`, stdio transport.
- No LLM may decide whether a test passes. Pass/fail is decided by deterministic invariants.

## Engine purity rule
`@ghost-trap/ghost-format` and `@ghost-trap/engine` are pure, deterministic, environment-free
TypeScript: no DOM, no Node APIs, no `Date.now()`, no `Math.random()`. Time comes from an
injected clock; randomness from an injected seeded PRNG. This is what lets the same engine run
in the browser lab (virtual time) and the Playwright CLI (real time).

## Commands
- `pnpm install`
- `pnpm test` — all packages (vitest, run mode)
- `pnpm -F @ghost-trap/engine test` — engine only
- `pnpm -F @ghost-trap/lab dev` — the web lab
- `pnpm ghost-trap <cmd>` — CLI from the workspace root
