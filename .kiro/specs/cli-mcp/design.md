# Design — cli-mcp

## CLI adapter
- Two `BrowserContext`s (control, haunted), same journey, same seed.
- Per haunted page: a CDP session; the engine's scheduler calls
  `Network.emulateNetworkConditions({ offline, latency, downloadThroughput, uploadThroughput })`
  at each segment boundary (real clock).
- `page.route("**/*")`: the engine decides per request:
  - pre-send / pre-commit → `route.abort("internetdisconnected")` without forwarding.
  - phantom → `await route.fetch()` (server commits) then `route.abort("internetdisconnected")`.
  - deliver → `route.fulfill({ response: await route.fetch() })` after the latency leg.
- Commit point: if the server sets `x-ghost-commit: <ms-since-request-received>` we use it;
  otherwise commit ≈ time response headers arrive (documented as approximate in output).
- Implementation note: CDP `latency` is kept at 0 and latency is applied per leg inside the route
  handler, because the handler needs leg timing to classify phases (CDP latency would double count).
  CDP still applies `offline` and throughput per segment (polled every 50 ms).
- Known limitation (documented): Playwright route interception does not see requests handled by
  a service worker unless `serviceWorkers: "block"` is set; the CLI reports this explicitly.

## MCP server
`@modelcontextprotocol/sdk` stdio server. Tools wrap engine and CLI functions; inputs validated
with zod; outputs are JSON. Registered for Kiro in `.kiro/settings/mcp.json`.

## Correctness properties
1. Phantom route semantics (see requirements).
2. Target safety (see requirements).
