# Kiro sessions — evidence

What Kiro (CLI 3.6.2, headless, `--v3`) did in this repository, taken from Kiro's own session
records (`~/.kiro/sessions/…/messages.jsonl`) and `git log`. Times are UTC.

## Spec task executed by Kiro

| Commit | Spec task | Result |
|---|---|---|
| `542e44c` | haunted-lab **2.3 GhostChat** (vulnerable + fixed, invariants `no-silent-loss`, `no-duplicates`) | `pnpm test:hauntbench` 17/17, typecheck clean in all packages |
| `d190225` | replay-engine **Property 8** amendment: a sweep cell with a failure is never hidden as `unarmed` | engine + HauntBench suites green |
| `d86a783` | Exorcism Certificate for GhostChat produced and warded **through the `ghost-trap` MCP server** | `certificates/ghostchat.cert.json` |

## Agent hooks that fired during Kiro sessions

| Time | Hook | File |
|---|---|---|
| 2026-11-27 13:02:48 | Re-release ghosts when a HauntBench app changes | `.kiro/hooks/ward-hauntbench-on-save.json` |
| 2026-11-27 13:03:58 | Honesty and evidence review | `.kiro/hooks/honesty-review-on-stop.json` |
| 2026-11-27 13:09:38 | Run engine + format property tests on save | `.kiro/hooks/engine-properties-on-save.json` |
| 2026-11-27 13:09:45 | Run engine + format property tests on save | `.kiro/hooks/engine-properties-on-save.json` |
| 2026-11-27 13:09:51 | Run engine + format property tests on save | `.kiro/hooks/engine-properties-on-save.json` |
| 2026-11-27 13:10:08 | Run engine + format property tests on save | `.kiro/hooks/engine-properties-on-save.json` |
| 2026-11-27 13:12:11 | Honesty and evidence review | `.kiro/hooks/honesty-review-on-stop.json` |

## `ghost-trap` MCP tool calls made by Kiro

| Time | Tool |
|---|---|
| 2026-11-27 13:11:13 | `list_ghosts` |
| 2026-11-27 13:11:23 | `exorcise` |
| 2026-11-27 13:11:32 | `exorcise` |
| 2026-11-27 13:11:43 | `get_certificate` |
| 2026-11-27 13:11:51 | `ward` |
| 2026-11-27 13:11:52 | `ward` |

Ward verdicts returned to Kiro for `certificates/ghostchat.cert.json`: fixed variant `vouches: true`
(the ghost does not return); vulnerable variant `returned: true` (it reproduces). Verdicts come from
the deterministic invariants; Kiro reported them verbatim.

## Kiro Crew (Ghost Containment Unit, separate repository)
Installed into Kiro Crew 0.13.1 (`kirocrew app install`, enabled with per-app trust), then one
full night triggered manually from Crew's scheduler:

| Job | Kind | Result |
|---|---|---|
| `hunt-run` | command cron (no LLM) | 100 haunted runs, 59 failing cells, 3 distinct invariant violations |
| `nightly-hunt` | Hunter agent (Kiro, `fs_read` only) | morning report written from the file, verbatim |
| `ward-run` | command cron (no LLM) | 1 certificate re-verified on the fixed build, 0 need attention |
| `nightly-ward` | Warden agent (Kiro, `fs_read` only) | "All clear. No returned ghosts" |
