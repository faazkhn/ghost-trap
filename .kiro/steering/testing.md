---
inclusion: fileMatch
fileMatchPattern: ["**/*.test.ts", "**/*.property.test.ts", "**/test/**"]
---

# Testing conventions

- Unit tests: `*.test.ts`. Property tests: `*.property.test.ts`, using `fast-check`.
- Each property test maps to one numbered correctness property in the relevant
  `.kiro/specs/<spec>/design.md` and starts with:
  `// Feature: <spec-name>, Property <n>: <title> — Validates: Requirements <x.y>`
- Default `numRuns: 200`; engine invariants that are cheap use `numRuns: 1000`.
- Always pass an explicit seed through `fc.assert(..., { seed })` when reproducing a reported
  counterexample, and commit the counterexample as a regular unit test once fixed.
- Keep a log: when a property test finds a real bug during development, append an entry to
  `docs/KIRO_COUNTEREXAMPLES.md` (date, property, shrunk input, root cause, fix commit).
  This file is evidence for the Kiro write-up. Never invent entries.
- Arbitraries for ghosts live in `packages/ghost-format/src/testing/arbitraries.ts` and are
  shared; do not duplicate them per package.
