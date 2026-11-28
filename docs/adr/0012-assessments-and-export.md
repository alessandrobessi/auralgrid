# ADR 0012 — Comparable assessments and data export

- Status: Accepted
- Date: 2026-11-28
- Roadmap references: §6.2, §6.3, §9.3, §9.5, M08 (AG-033–AG-036)

## Context

Practice accuracy is not a stable measure of progress, because the user chooses the difficulty.
M08 adds fixed, versioned assessments whose results can be compared week to week, and makes the
data portable. The roadmap leaves several mechanisms open:

- where protocols live and how they stay immutable;
- how a run asks a balanced blueprint in random order;
- how answers are hidden until the end;
- what exports contain.

## Decision

- **Protocols are code, copied to the database.**
  - `src/lib/core/assessments/protocols.ts` defines `interval-foundation-v1`,
    `scale-foundation-v1`, and `chord-foundation-v1` (roadmap §9.3).
  - Each protocol fixes the answer pool (catalog order), playback, tempo (100 BPM), the synth, and
    a register of one octave (C3–B3). Its blueprint gives each target 4–6 roots spread over the
    register.
  - Startup inserts missing protocols into `assessment_protocols` (migration `0002`) and **refuses
    to start** if a stored protocol differs from the code. A changed protocol needs a new ID
    (`…-v2`), so past results are never re-interpreted.
  - Sessions store `assessment_protocol_id`, and runs read the protocol from the database.
- **A run asks each blueprint item exactly once, in random order.** The next item is a random
  pick among the items not asked yet. Asked items are identified by the target and root stored
  with each question, so no extra state is needed and a restart is harmless. Each item is
  generated with its fixed root. The server checks the root and refuses to start runs from an
  invalid protocol configuration.
- **No disclosure before the end (AG-034).**
  - An answer returns a **receipt** (attempt ID, question ID, chosen option), never correctness.
  - The session DTO has `correctCount: null` while the run is active.
  - Restored state returns receipts, never results. A conflicting resubmission returns the
    receipt only. The summary is refused (409) until the run ends.
  - The dashboard, statistics, and exports leave out attempts of running assessments
    (`disclosedAttempts`), because counts of correct answers would leak the score.
  - The client allows one **completed** play per question. A play that is stopped or fails before
    the end can be repeated. A local "played" flag prevents a second listen after a reload.
  - The server refuses answers that report replays.
  - The training view shows "Answered: n" and "Answer saved", never a score, even after the last
    answer. The results page shows the score, the protocol, and the chance level.
- **Lifecycle.** Finishing early marks the run `incomplete`; without answers it is `abandoned`. A
  run in progress can be resumed. Clients cannot create assessments through the practice
  endpoint: validation accepts `mode: assessment` only for protocol configurations.
- **Trend (AG-035).**
  - Only completed runs count, grouped by protocol ID, which includes the version, so versions
    are never mixed.
  - The weekly result is the **first** completed run of each local Monday-first week. Later runs
    that week are listed ("n more this week") but never preferred.
  - The trend is shown separately from practice on Statistics (with a dashed chance line), on
    Train, and on the dashboard.
- **Export (AG-036).**
  - `GET /api/v1/export?format=csv` returns one row per answer. Optional `from`, `to` (local
    dates), and `category` filters are validated, and invalid values return 400.
  - **CSV columns:** stable IDs, UTC timestamp and local date, category, exercise version, mode,
    preset or protocol, target and chosen answer (IDs and labels), correctness, response time,
    replays, root, playback, instrument, tempo, and generator/catalog versions.
  - **CSV format:** RFC 4180 quoting with CRLF line endings, prefixed with a UTF-8 BOM. Text
    starting with `= + - @`, tab, or CR gets an apostrophe, so spreadsheets do not run it as a
    formula. Numbers are never prefixed.
  - `?format=json` returns `{format: 'auralgrid-export', schemaVersion: 1, …}`: profile, settings,
    protocols, and every session with its configuration, questions (options, audio), and answers.
    It also counts the running assessments it left out.
  - Exports run in one read transaction. A test compares every table before and after an export.
    Downloads are `no-store` attachments.

## Consequences

- Changing a protocol means releasing a new version, and its trend starts from zero, as it should.
- An assessment in progress is invisible in statistics until it ends. The run itself appears in
  History and can be resumed.
- The one-play rule relies on the browser. A determined user could bypass it, which is
  acceptable for a single-user training tool. The rule exists for comparability, not for
  security.
- JSON import is not provided (roadmap §6.3). Backup and restore are separate work (M12).
