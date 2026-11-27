# ADR 0003 — Server-side question generation and scoring

- Status: Accepted (implementation from M03)
- Date: 2026-11-27
- Roadmap references: §2.2, §4, §6.3, §7.1

## Context

Each answered question must be recorded with its full context so that history and statistics
remain interpretable after catalog or generator changes. Answers must be idempotent and must not
be scored twice. The client should not receive the answer key before submission.

## Decision

- The server issues each question, persists it with its answer key, realized root, playback mode,
  audio snapshot, options, and generator/catalog versions, and returns only a public DTO without the
  target or any label that discloses it.
- The server evaluates answers with a pure evaluator, validates that the selection is one of the
  persisted options, and records exactly one scored attempt per question in a transaction.
- Music theory, exercise generation, evaluation, and analytics live in pure TypeScript modules
  under `src/lib/core/` with injected RNG/clock. They import no Svelte, Tone.js, database, or
  browser code and are unit-tested in isolation.
- Server-only code lives under `src/lib/server/` (imported as `#lib/server/...`). SvelteKit refuses
  to bundle modules in a `server/` directory into client code.

## Consequences

- Historical attempts are never re-scored against a changed catalog.
- MIDI note data is necessarily present in the browser for playback. This is an honest training
  tool, not an anti-cheat examination system.
- Interactive operations use JSON endpoints under `/api/v1`; initial page data uses server loads
  that call services directly rather than HTTP.
