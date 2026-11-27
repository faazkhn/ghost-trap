# Implementation plan — cli-mcp

- [ ] 1. CLI skeleton (`packages/cli`, bin `ghost-trap`, commander), config loader with zod.
  - _Requirements: 1.1_
- [ ] 2. Playwright adapter: two contexts, CDP condition updates per segment, `page.route`
  pre-send/pre-commit/phantom handling, commit point via `x-ghost-commit` header or
  response-time approximation (documented).
  - _Requirements: 1.2–1.4_
  - [ ] 2.1* Property test — **Property 1: Phantom route semantics**
- [ ] 3. `sweep`, `exorcise`, `ward` commands; `ward` non-zero exit on regression.
  - _Requirements: 1.5_
- [ ] 4. Target safety guard.
  - _Requirements: 1.6_
  - [ ] 4.1* Property test — **Property 2: Target safety**
- [ ] 5. MCP server (`packages/mcp-server`, stdio) with the seven tools; register it in
  `.kiro/settings/mcp.json` for this workspace.
  - _Requirements: 2.1, 2.2_
- [ ] 6. Stretch: run GHOST TRAP against one real open-source web app (e.g. a self-hosted todo or
  chat app) with a written adapter; record honestly whatever is found (including "nothing").
