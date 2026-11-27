# Requirements — cli-mcp (real apps + Kiro integration)

## Introduction
The CLI applies the same engine to a real web app on localhost/staging through Playwright, and
the MCP server lets Kiro (and any MCP client) work with ghosts, runs and certificates.

## Requirement 1 — CLI
1. `ghost-trap init` SHALL scaffold `ghost-trap.config.ts` with a journey (Playwright steps),
   invariants (functions that may call the app's API or read the page), anchors and specimens.
2. `ghost-trap release <ghost> --journey <name>` SHALL run control and haunted universes in two
   isolated browser contexts and print a verdict table.
3. Network conditions SHALL be applied with CDP `Network.emulateNetworkConditions` updated per
   timeline segment (latency, throughput, offline) — never using `packetLoss` for HTTP.
4. Phantom responses SHALL be implemented with `page.route`: forward the request with
   `route.fetch()` (server executes), then `route.abort("internetdisconnected")` instead of
   fulfilling, when the planner says the outage starts after commit.
5. `ghost-trap sweep`, `exorcise` and `ward <certificate>` SHALL mirror the engine functions;
   `ward` exits non-zero when a certificate's failure reappears (CI use).
6. The CLI SHALL only target URLs the user configures; it SHALL refuse non-local hosts unless
   `--i-own-this-target` is passed.

## Requirement 2 — MCP server
1. Tools: `list_ghosts`, `describe_ghost`, `release` (lab or CLI target), `sweep`, `exorcise`,
   `get_certificate`, `ward`.
2. All tool outputs SHALL be JSON with explicit verdicts from deterministic invariants; the MCP
   server SHALL never return a verdict produced by a model.

## Correctness properties
1. **Phantom route semantics** — in the CLI adapter's unit harness (mock server), a phantom
   decision results in exactly one server execution and zero delivered responses.
   Validates: Requirements 1.4
2. **Target safety** — for any URL whose host is not loopback / private / configured, the CLI
   refuses to run without the explicit flag. Validates: Requirements 1.6
