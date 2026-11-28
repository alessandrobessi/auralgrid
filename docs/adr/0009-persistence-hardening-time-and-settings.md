# ADR 0009 — Persistence hardening, time semantics, history, settings, and errors

- Status: Accepted
- Date: 2026-11-27
- Roadmap references: §4.3, §6.1, §6.3, §7.1, §8.4, §9.1, §9.5, M05 (AG-020–AG-024)

## Context

M05 makes training data reliable and inspectable. Several roadmap requirements leave the exact
mechanism open: how active practice time is estimated, how local dates are computed without a
date library, where settings live, and how errors reach the browser and the log. Testing settings
also exposed a framework interaction that blocked every form submission in production.

## Decision

- **Concurrency.** No new locking is needed. Every read-then-write operation already runs in an
  IMMEDIATE transaction, which SQLite serializes across connections and processes, with unique
  constraints as a second line of defence. M05 adds proof instead: multi-connection ("multi-tab")
  integration tests, a seeded 600-step random mix of operations from three connections that
  checks database-wide invariants after every step, and concurrent HTTP requests in browser tests.
  The invariants are: at most one outstanding question per session, and only as its latest
  question; contiguous sequences; no attempt after the session ended; correctness consistent with
  the snapshot; finite sessions never exceed their length; abandoned sessions have no attempts.
- **Local dates.** `src/lib/core/time/zoned.ts` uses only `Intl`. A local day is the half-open
  UTC range `[start of day, start of next day)`. DST days last 23 or 25 hours. If midnight does
  not exist, the day starts at its first existing instant (found by binary search). Date filters
  use the profile timezone (`users.timezone`).
- **Active practice time** is an estimate, separate from response time. It counts time while the
  session page is visible, up to **2 minutes after the last interaction**: pointer, key, play,
  answer, or returning to the page. Each page visit is a _segment_ with a client UUID. The client
  reports the segment's cumulative total, and the server keeps the maximum per segment
  (`session_activity`, migration `0001`). `sessions.active_duration_ms` caches the sum and can be
  rebuilt from that table.
  - **When totals are reported:** with every answer (so the answer that completes a session also
    saves its time), on finish, every 30 s, when the page is hidden, and on `pagehide` (via
    `fetch keepalive`).
  - **Validation:** reports are idempotent, retries are safe, and a segment can never exceed the
    time since the session started. Checkpoints for ended sessions are refused (409), because the
    final one travels with the last answer or with `finish`. Sessions without reports keep `null`
    ("Not measured"). Two tabs open on the same session would each count their visible time; this
    is accepted for a single-user application.
- **History** is a server-loaded page with GET filters (category, status, local from/to dates)
  and offset pagination (20 per page, ordered by `started_at desc, id desc`). Invalid filter
  values are ignored. Counts come from one grouped query over attempts.
- **Session detail** shows every scored answer with explanation, time and replays. It also shows
  the stored configuration and the number of unanswered questions. **Historical replay** plays
  the stored audio snapshot through `PreviewPlayer` and never calls the API, so it cannot create
  an attempt.
- **Settings.** The timezone belongs to the profile (`users.timezone`). Theme, default session
  length, instrument (synth only), and default volume are validated JSON values in
  `user_settings`. An invalid stored value falls back to its default and is logged.
  - **Saving:** settings are saved through a SvelteKit form action. It works without JavaScript
    and saves all fields atomically.
  - **Theme:** the saved theme is rendered into `<html data-theme>` by `transformPageChunk`, so
    the page never flashes the wrong theme.
  - **Scope:** settings affect only new sessions. A session keeps its stored configuration.
- **Same-origin protection for all mutations.** SvelteKit's form CSRF check compares the `Origin`
  header with the server origin. adapter-node assumes `https` unless `ORIGIN` is set, so over
  plain HTTP every form action failed with 403. The hook's host-based check (ADR 0008) now covers
  **all** mutating requests: API calls and form actions.
  - **Requests without `Origin`:** these are refused when the body is a type a cross-site HTML
    form could send (urlencoded, multipart, `text/plain`), matching SvelteKit's rule.
  - **Kit's own check** is disabled with `csrf.trustedOrigins: ['*']`, the Kit 3 replacement for
    `checkOrigin: false`.
  - **Tests:** unit tests and a browser test cover cross-origin refusal.
- **Errors and logs.** `src/lib/server/log.ts` writes one `[auralgrid]` line per event with
  `key=value` context.
  - **Expected failures** (`ServiceError`) keep their safe message and are logged at `info`
    (`warn` for refused cross-origin requests).
  - **Unexpected errors**, in the API and in pages, are logged with their stack and an 8-hex
    reference. The browser receives only a generic message and the reference
    (`error.reference`; `App.Error.reference`).
  - **In the UI:** the training view appends the reference to its retry messages, and the error
    page shows it with "Try again".

## Consequences

- An answer committed on the server but whose response was lost is recovered by retrying with the
  same question ID; the original result is returned (browser-tested).
- Theme rendering reads settings once per HTML response (a primary-key lookup).
- If AuralGrid is ever exposed beyond a trusted network, the origin policy must be reviewed
  together with authentication (ADR 0001).
